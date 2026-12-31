using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;

internal static partial class PackInspection {
    // Drop the whole optional Play group so Dota loads matching native XML and CSS.
    // dashboard.vcss_c may also contain the user's positions and navigation style.
    static HashSet<string> PlayGroup(Index index){
        var removed=new HashSet<string>(IgnoreCase){PlayStyle,PlayLayout,PanelPlay,PanelPlayMotion,RankedPanel};
        if(index.files.ContainsKey(RankedPanel)){
            removed.Add("panorama/styles/lobby.vcss_c");
            removed.Add("panorama/styles/lobby_browser.vcss_c");
            if(!index.files.ContainsKey(Layout))removed.Add(LobbyPositions);
        }
        return removed;
    }

    // Only operate on a verified, Studio-owned, single-file VPK. Stream media unchanged
    // and recalculate directory offsets. No paths from inside the VPK are extracted.
    internal static bool StageNativePlay(string source,string destination,string expected){
        using(var file=File.OpenRead(source)){
            Require(file.Length<=512L*1024*1024,"Пакет больше 512 МиБ.");
            Require(MenuBackup.Hash(file)==expected,"Пакет изменился. Проверьте состояние ещё раз.");
            file.Position=0;
            var index=new Index(new Input(file),file.Length,true,true);
            long start=file.Position;
            var buffer=new byte[131072];
            CatalogCrc(file,index,buffer);
            var issue=ReadPlayIssue(file,index);
            Require(issue=="old"||issue=="levels","В пакете не найдена устаревшая панель «Играть».");
            var removed=PlayGroup(index);
            var keep=index.files.Values.Where(r=>!removed.Contains(r.path)).OrderBy(r=>r.offset).ToArray();
            if(keep.Length==0)return false;

            // Keep the extension/folder groups compact even in packages with many icons.
            var order=new List<Resource>();
            using(var tree=new MemoryStream())
            using(var writer=new BinaryWriter(tree)){
                long size=0;
                foreach(var ext in keep.GroupBy(r=>Path.GetExtension(r.path))){
                    writer.Write(Utf8.GetBytes((ext.Key.Length==0?" ":ext.Key.Substring(1))+"\0"));
                    foreach(var dir in ext.GroupBy(r=>r.path.Contains("/")?r.path.Substring(0,r.path.LastIndexOf('/')):" ")){
                        writer.Write(Utf8.GetBytes(dir.Key+"\0"));
                        foreach(var r in dir){
                            order.Add(r);
                            writer.Write(Utf8.GetBytes(Path.GetFileNameWithoutExtension(r.path)+"\0"));
                            writer.Write(r.crc);
                            writer.Write((ushort)(r.size-r.length));
                            writer.Write((ushort)32767);
                            writer.Write((uint)size);
                            writer.Write(r.length);
                            writer.Write(UInt16.MaxValue);
                            if(r.scriptPrefix!=null)writer.Write(r.scriptPrefix);
                            size+=r.length;
                        }
                        writer.Write((byte)0);
                    }
                    writer.Write((byte)0);
                }
                writer.Write((byte)0);
                Require(size+tree.Length+28<=512L*1024*1024,"Слишком большой пакет после восстановления.");
                using(var output=new FileStream(destination,FileMode.CreateNew,FileAccess.ReadWrite,FileShare.None))
                using(var pack=new BinaryWriter(output)){
                    pack.Write(0x55aa1234u);pack.Write(2u);pack.Write((uint)tree.Length);pack.Write((uint)size);
                    pack.Write(new byte[12]);tree.WriteTo(output);
                    foreach(var r in order){
                        long left=r.length;
                        if(left==0)continue;
                        file.Position=start+r.offset;
                        while(left>0){
                            int n=file.Read(buffer,0,(int)Math.Min(left,buffer.Length));
                            if(n==0)throw new EndOfStreamException();
                            output.Write(buffer,0,n);left-=n;
                        }
                    }
                    output.Flush(true);output.Position=0;
                    var check=new Index(new Input(output),output.Length,true);
                    Resource saved;
                    Require(check.files.Count==keep.Length&&keep.All(r=>check.files.TryGetValue(r.path,out saved)&&Same(saved,r)),
                        "При проверке сборки изменились другие ресурсы. Оформление оставлено без изменений.");
                    CatalogCrc(output,check,buffer);
                }
            }
        }
        return true;
    }
}

internal static partial class MenuPack {
    static void CheckPlaySlot(string game,string dest){
        InstalledModsManager.Folder(game);
        InstalledModsManager.RequireActiveSlot(dest);
        if(File.Exists(dest)&&(File.GetAttributes(dest)&FileAttributes.ReparsePoint)!=0)
            throw new IOException("Файл pak02 является ссылкой. Автоматическое исправление недоступно.");
    }
    internal static bool CanRepairPlayPanel(string game,string data,string name,string issue){
        if(!String.Equals(name,"pak02_dir.vpk",StringComparison.OrdinalIgnoreCase)||(issue!="old"&&issue!="levels"))return false;
        try{
            string dest=Slot(game);
            CheckPlaySlot(game,dest);
            return SlotState(dest,Path.Combine(data,"menu-owned.txt"))=="installed";
        }catch(IOException){return false;}
        catch(UnauthorizedAccessException){return false;}
    }
    internal static bool RepairPlayPanel(string game,string data,Action requireClosed,Func<string,bool> confirm){
        string marker=Path.Combine(data,"menu-owned.txt"),dest=Slot(game);
        Action guard=()=>{requireClosed();CheckPlaySlot(game,dest);};
        guard();
        using(LockSlot(Path.Combine(data,"installed-mods")))
        using(LockSlot(marker)){
            string current=OwnedOrFree(dest,marker);
            if(current==null)throw new IOException("Пакет Studio не найден. Проверьте состояние ещё раз.");
            string issue=PackInspection.PlayIssue(dest,true);
            if(issue!="old"&&issue!="levels")throw new IOException("Устаревшая панель «Играть» не найдена. Проверьте состояние ещё раз.");
            if(!confirm("Вернуть стандартную панель «Играть» в Dota 2?\n"+dest+
                "\n\nВ игре отключатся оформление кнопки, её анимация и прозрачная панель. Остальное оформление, перевод и проект сохранятся."+
                "\n\nStudio сохранит текущий pak02 вместо предыдущей резервной копии. Профили с этим пакетом потребуется обновить в «Моих модах»."))return false;
            guard();
            string tmp=dest+"."+Guid.NewGuid().ToString("N")+".tmp";
            try{
                if(PackInspection.StageNativePlay(dest,tmp,current)){
                    CommitMenu(tmp,dest,marker,current,"Штатная панель «Играть»",guard);
                }else{
                    // A panel-only installation needs no empty replacement archive.
                    guard();
                    if(OwnedOrFree(dest,marker)!=current)throw new IOException("Пакет изменился во время проверки.");
                    MenuBackup.Retire(dest,marker,current,guard);
                    File.Delete(marker);
                }
                return true;
            }finally{if(File.Exists(tmp))File.Delete(tmp);}
        }
    }
}

internal sealed partial class Studio {
    async Task RunCarnival(string action){
        string game=null,state=null,error=null,notice=null;
        object playIssues=null;
        bool repaired=false;
        try{
            game=action=="status"?MenuPack.KnownGame(data):MenuPack.FindGame(this,data);
            if(game==null)state="unknown";
            else{
                if(action=="repair"){
                    Func<string,bool> confirm=text=>(bool)Invoke(new Func<bool>(()=>!IsDisposed&&!Disposing&&
                        MessageBox.Show(this,text,"Балаган безумия",MessageBoxButtons.YesNo,
                            MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)==DialogResult.Yes));
                    repaired=await Task.Run(()=>MenuPack.RepairPlayPanel(game,data,MenuPack.RequireClosed,confirm));
                    if(repaired)notice="Старая панель «Играть» убрана из оформления. Резервная копия сохранена. Запустите Dota 2 и проверьте выбор сложности.";
                }
                state=await Task.Run(()=>CarnivalTranslation.Run(game,data,action=="repair"?"status":action));
            }
        }catch(Exception ex){error=ex.Message;}
        if(game!=null){
            try{
                playIssues=await Task.Run(()=>PackInspection.PlayIssues(game).Select(p=>new{
                    name=p.Key,issue=p.Value,repairable=MenuPack.CanRepairPlayPanel(game,data,p.Key,p.Value)
                }).ToArray());
            }catch(Exception ex){
                if(error==null)error="Не удалось проверить панель «Играть». "+ex.Message;
            }
        }
        if(IsDisposed||Disposing||view.CoreWebView2==null)return;
        view.CoreWebView2.PostWebMessageAsJson(new JavaScriptSerializer().Serialize(new{type="carnivalTranslation",action,state,error,notice,playIssues}));
        if(repaired)await SendInstallStatus();
    }
}
