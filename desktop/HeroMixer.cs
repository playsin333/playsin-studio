using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;

// The model slot is independent of the menu (pak02), translations and sounds.
// Ownership is tied to both the full game path and exact bytes of the last install.
internal sealed class HeroMixer {
    internal const string FernandoV8="FCE2B078B7417CC8D6EE1FF0CDF8E4DDF43ABAA5DDA1113530F43CC8A1DC917B";
    internal const string VerityV8="EFA345919021D45DB6C75E73269C6AAB3E711FA6C78705BE0F353EEE16BCAAA3";
    internal const string FernandoV9="DA1BB94BFFF92CC0DD11ACF6340633DEE0A8F3C97C89A3DCBD4AC1BB906B4C2F";
    internal const string FernandoV9b="A969B3FF6141256F26C6604D66BFB3D979C5FF9FA4F556B07738C0ED2F5BCB74";
    internal const string VerityV9="5EA71B50050B69195FE24853BB5F0905646A9074541367055E146E4A652F1795";
    internal const string RevisionV9=FernandoV9+VerityV9;
    internal const string RevisionV9b=FernandoV9b+VerityV9;
    // Both earlier revisions agree outside the four V9c edits. If anything
    // else changes, a full refresh is safer than silently skipping users.
    static readonly bool ScopedV9=HeroMixerPacks.FernandoOthers=="9F138E68CB6D3F6BE854E797FFB9CF89C054D5BD8BC5FA1F261D4A6B44AFAF45" &&
        HeroMixerPacks.VerityOthers=="E9867E363E0177E56597F615DBFDDFADE1E9586B461A9F155CFE21D90665B415";
    // Keep an exact pair for mixed selections, including local revisions of one style.
    const string Current=HeroMixerPacks.Fernando+HeroMixerPacks.Verity;
    const string Previous=FernandoV8+VerityV8;
    readonly string folder,marker,game,slot;
    internal sealed class State {
        public string hash,selection;
        public bool rollback,occupied,disabled,updateAvailable;
        internal string revision;
    }
    #if HERO_MIXER_TESTS
    internal HeroMixer(string data,string game,string fixtureDirectory=null){
        if(fixtureDirectory!=null && (!Path.GetFullPath(fixtureDirectory).StartsWith(Path.GetFullPath(data)+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase)
            || (File.GetAttributes(fixtureDirectory)&FileAttributes.ReparsePoint)!=0))throw new IOException("Use a local fixture directory");
        this.game=Path.GetFullPath(game);
        slot=Path.Combine(fixtureDirectory??Path.Combine(this.game,"game","dota_russian"),"pak03_dir.vpk");
#else
    internal HeroMixer(string data,string game){
        this.game=Path.GetFullPath(game);
        slot=Path.Combine(this.game,"game","dota_russian","pak03_dir.vpk");
#endif
        string id;
        using(var path=new MemoryStream(Encoding.UTF8.GetBytes(slot.ToUpperInvariant())))id=MenuBackup.Hash(path).Substring(0,20);
        folder=Path.Combine(data,"HeroMixer",id);
        marker=Path.Combine(folder,"state.txt");

    }
    static string Hash(string file){
        if(!File.Exists(file))return "-";
        if((File.GetAttributes(file)&FileAttributes.ReparsePoint)!=0)throw new IOException("Ссылку на пакет нельзя заменить.");
        using(var f=File.OpenRead(file))return MenuBackup.Hash(f);
    }
    internal static string Known(string digest){
        if(digest=="-")return HeroArchive.Empty;
        if(digest==HeroMixerPacks.Fernando||digest==FernandoV8||digest==FernandoV9||digest==FernandoV9b)return new string('1',HeroArchive.Count);
        if(digest==HeroMixerPacks.Verity||digest==VerityV8||digest==VerityV9)return new string('2',HeroArchive.Count);
        return null;
    }
    static string Revision(string hash,string[] lines,int index){
        if(hash=="-" || hash==HeroMixerPacks.Fernando || hash==HeroMixerPacks.Verity)return Current;
        if(hash==FernandoV9b)return RevisionV9b;
        if(hash==FernandoV9 || hash==VerityV9)return RevisionV9;
        if(hash==FernandoV8 || hash==VerityV8 || lines==null || lines.Length==5)return Previous;
        return lines[index];
    }
    internal static bool NeedsUpdate(string selection,string revision){
        if(selection==null || selection==HeroArchive.Empty || revision==Current)return false;
        if(!ScopedV9 || (revision!=RevisionV9 && revision!=RevisionV9b))return true;
        return selection[HeroMixerPacks.TinyIndex]!='0' || selection[HeroMixerPacks.BexIndex]!='0' ||
            selection[HeroMixerPacks.WispIndex]=='1' || selection[HeroMixerPacks.TideIndex]=='1';
    }
    string Snapshot(string hash){
        if(hash.Length!=64||!hash.All(c=>Uri.IsHexDigit(c)))throw new InvalidDataException("Неверное имя резервной копии.");
        return Path.Combine(folder,hash+".vpk");
    }
    void Discard(string digest){
        if(digest=="-")return;
        try{
            string path=Snapshot(digest);
            if(Hash(path)==digest)File.Delete(path);
        }catch(IOException){}catch(UnauthorizedAccessException){}
    }
    internal string[] Read(){
        var lines=File.Exists(marker)?File.ReadAllLines(marker):null;
        // V8 states have five lines. New states also remember the revision of each
        // side of the swap, so undo can restore an older build of the same recipe.
        if(lines==null || (lines.Length!=5 && lines.Length!=7) ||
            !String.Equals(lines[0],slot,StringComparison.OrdinalIgnoreCase))return null;
        if(lines.Skip(5).Any(s=>s.Length!=128 || !s.All(Uri.IsHexDigit)))return null;
        HeroArchive.Validate(lines[2]);HeroArchive.Validate(lines[4]);
        return lines;
    }
    internal State Inspect(){
        bool disabled=InstalledModsManager.Disabled(slot);
        string hash=Hash(disabled?slot+InstalledModsManager.Suffix:slot),selection=Known(hash);
        string[] lines=Read();
        bool undo=false;
        if(lines!=null){
            if(hash==lines[1]){
                selection=lines[2];
                undo=lines[3]!=hash && (lines[3]=="-" || File.Exists(Snapshot(lines[3])));
            }else if(hash==lines[3]){
                // Either the swap did not start or the previous set was restored.
                selection=lines[4];
            }else if(hash=="-" && lines[3]!="-"){
                undo=File.Exists(Snapshot(lines[3]));
            }
        }
        string revision=Revision(hash,lines,lines!=null&&hash==lines[3]?6:5);
        bool update=hash!="-" && NeedsUpdate(selection,revision);
        return new State{hash=hash,selection=selection,occupied=disabled||selection==null,disabled=disabled,
            rollback=!disabled&&undo,revision=revision,updateAvailable=update};
    }
    internal static string Describe(string s){
        int fish=s.Count(c=>c=='1'),smile=s.Count(c=>c=='2');
        return "Фернандо "+fish+"   ·   Верити "+smile+"   ·   Оригинал "+(HeroArchive.Count-fish-smile);
    }
    string Backup(Stream current,string expected){
        string original=Snapshot(expected);
        if(Hash(original)==expected)return original;
        // Keep the staging path shorter than the final SHA-256 filename, even
        // when the profile is nested. Both paths remain on the same volume.
        string tmp=Path.Combine(folder,Guid.NewGuid().ToString("N")+".tmp");
        try{
            using(var output=new FileStream(tmp,FileMode.CreateNew,FileAccess.Write,FileShare.None)){
                current.Position=0;current.CopyTo(output);output.Flush(true);
            }
            if(Hash(tmp)!=expected)throw new IOException("Не удалось проверить резервную копию моделей.");
            if(File.Exists(original))throw new IOException("Предыдущая копия изменена, перезапись отменена.");
            File.Move(tmp,original);
            return original;
        }finally{if(File.Exists(tmp))File.Delete(tmp);}
    }
    static void CopyChecked(string path,string target,string digest){
        File.Copy(path,target,false);
        if(Hash(target)!=digest)throw new IOException("Копия пакета моделей повреждена. Замена отменена.");
    }
    internal FileStream LockSlot(){
        Directory.CreateDirectory(folder);
        return MenuPack.LockSlot(marker);
    }
    internal string Apply(string desired,string expected,bool undo,Action requireClosed,Func<string,bool> confirm){
        using(LockSlot()){
            requireClosed();
            InstalledModsManager.RequireActiveSlot(slot);
            var before=Inspect();
            if(before.occupied)throw new IOException("В pak03 установлен другой мод. Его файл сохранён. Освободите слот в программе, которая его заняла.");
            if(before.hash!=expected)throw new IOException("Состав моделей уже изменился. Обновите список и повторите.");
            string[] old=Read();
            if(undo){
                if(!before.rollback || old==null)throw new IOException("Нет сохранённого варианта для возврата.");
                desired=old[4];
            }
            HeroArchive.Validate(desired);
            if(!undo && desired==before.selection && !before.updateAvailable)return "Этот набор уже установлен.";
            string stage=slot+"."+Guid.NewGuid().ToString("N")+".tmp";
            string next="-",warning=null;
            try{
                if(desired!=HeroArchive.Empty){
                    if(undo){
                        next=old[3];CopyChecked(Snapshot(next),stage,next);
                        warning=PackInspection.MixerWarningForFile(slot,stage);
                    }else{
                        using(var pack=new HeroArchive(desired)){
                            // Only compare against other slots after verifying the selected resources.
                            next=pack.Build(game,stage);
                            if((desired.All(c=>c=='1') && next!=HeroMixerPacks.Fernando) ||
                               (desired.All(c=>c=='2') && next!=HeroMixerPacks.Verity))
                                throw new InvalidDataException("Версия моделей отличается от комплекта Studio. Распакуйте приложение заново.");
                            warning=PackInspection.MixerWarningForFile(slot,stage);
                        }
                    }
                }
                // Some custom selections may be byte-identical across revisions.
                // Preserve both the live file and its existing undo in this case.
                if(next==before.hash){
                    if(!undo && old!=null && before.updateAvailable){
                        requireClosed();
                        InstalledModsManager.RequireActiveSlot(slot);
                        if(Hash(slot)!=before.hash)throw new IOException("Файл pak03 изменился. Обновите список.");
                        string[] same={old[0],old[1],old[2],old[3],old[4],Revision(old[1],old,5),Revision(old[3],old,6)};
                        same[old[1]==next?5:6]=Current;
                        MenuBackup.WriteAtomic(marker,same);
                    }
                    return "Этот набор уже установлен.";
                }
                string title=undo?"Вернуть предыдущие модели?":next=="-"?"Убрать модели из pak03?":
                    desired==before.selection?"Обновить модели, сохранив выбор героев?":"Применить модели героев?";
                if(!confirm(title+"\n"+game+"\n\n"+Describe(desired)+"\nОформление меню в pak02 останется на месте."+
                   (String.IsNullOrEmpty(warning)?"":"\n\n"+warning)))return "Изменения отменены.";
                requireClosed();
                if(next!="-" && Hash(stage)!=next)throw new IOException("Подготовленный файл изменился.");
                InstalledModsManager.RequireActiveSlot(slot);
                if(Hash(slot)!=before.hash)throw new IOException("Файл pak03 изменился. Замена отменена.");
                // Persist both possible owners before committing. When the destination
                // is vacant, File.Move never overwrites a file added by another tool.
                string[] pending={slot,next,desired,before.hash,before.selection,
                    undo?Revision(next,old,6):Current,before.revision};
                try{
                    if(before.hash!="-"){
                        MenuBackup.RetireFile(slot,before.hash,()=>{requireClosed();InstalledModsManager.RequireActiveSlot(slot);},input=>{
                            string copy=Backup(input,before.hash);
                            MenuBackup.WriteAtomic(marker,pending);return copy;
                        });
                    }else MenuBackup.WriteAtomic(marker,pending);
                    if(next!="-"){requireClosed();InstalledModsManager.RequireActiveSlot(slot);File.Move(stage,slot);}
                }catch{
                    if(before.hash!="-" && !File.Exists(slot) && !InstalledModsManager.Disabled(slot)){
                        requireClosed();
                        string recovery=stage+".restore";
                        try{
                            CopyChecked(Snapshot(before.hash),recovery,before.hash);InstalledModsManager.RequireActiveSlot(slot);File.Move(recovery,slot);
                        }finally{if(File.Exists(recovery))File.Delete(recovery);}
                    }
                    if(Hash(slot)==before.hash){
                        if(old!=null)MenuBackup.WriteAtomic(marker,old);
                        else if(File.Exists(marker))File.Delete(marker);
                        if(old==null || before.hash!=old[3])Discard(before.hash);
                    }
                    throw;
                }
                if(Hash(slot)!=next)throw new IOException("Содержимое pak03 изменилось после записи. Сверьте установленные моды.");
                if(old!=null && old[3]!=before.hash)Discard(old[3]);
                return next=="-"?"Набор снят. Игра использует обычные модели.":"Набор применён. Изменения появятся при запуске Dota.";
            }finally{if(File.Exists(stage))File.Delete(stage);}
        }
    }
}

internal sealed partial class Studio {
    bool mixerBusy;
    async Task RunHeroMixer(string request){
        if(mixerBusy)return;
        mixerBusy=true;
        bool success=false;
        HeroMixer.State state=null;
        string message=null,error=null;
        bool running=false;
        try{
            bool read=request=="status";
            string folder=read?MenuPack.KnownGame(data):MenuPack.FindGame(this,data);
            if(folder!=null){
                var mixer=new HeroMixer(data,folder);
                try{
                    if(!read && request!="locate"){
                        string[] fields=request.Split(':');
                        if(fields.Length!=3 || (fields[0]!="apply"&&fields[0]!="undo"))throw new InvalidDataException("Неизвестная команда.");
                        Func<string,bool> confirm=text=>(bool)Invoke(new Func<bool>(()=>!IsDisposed &&
                            MessageBox.Show(this,text,"Модели героев",MessageBoxButtons.YesNo,MessageBoxIcon.Question,
                                MessageBoxDefaultButton.Button2)==DialogResult.Yes));
                        message=await Task.Run(()=>mixer.Apply(fields[2],fields[1],fields[0]=="undo",MenuPack.RequireClosed,confirm));
                        success=message!="Изменения отменены.";
                    }
                }catch(Exception ex){error=ex.Message;}
                state=await Task.Run(()=>mixer.Inspect());
            }else if(!read)message="Выбор папки отменён.";
            try{MenuPack.RequireClosed();}catch(IOException){running=true;}
        }catch(Exception ex){error=ex.Message;}
        finally{mixerBusy=false;}
        if(!IsDisposed && view.CoreWebView2!=null)
            view.CoreWebView2.PostWebMessageAsJson(new JavaScriptSerializer().Serialize(new{
                type="heroMixer",available=HeroArchive.Available,state,success,running,message,error
            }));
    }
}
