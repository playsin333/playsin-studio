using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;

internal static partial class InstalledModsManager {
    internal static string Folder(string game){
        if(String.IsNullOrEmpty(game)||!Path.IsPathRooted(game)||!MenuPack.Valid(game))
            throw new IOException("Не найдена папка Dota 2. Проверьте путь к игре.");
        var folder=Path.GetDirectoryName(MenuPack.Slot(Path.GetFullPath(game)));
        foreach(string dir in new[]{game,Path.Combine(game,"game"),folder}){
            if((File.GetAttributes(dir)&FileAttributes.ReparsePoint)!=0)
                throw new IOException("Путь к модам проходит через ссылку. Переключение недоступно.");
        }
        return folder;
    }
    internal static IDisposable SlotLock(string name,string game,string data){
        if(String.Equals(name,"pak02_dir.vpk",StringComparison.OrdinalIgnoreCase))
            return MenuPack.LockSlot(Path.Combine(data,"menu-owned.txt"));
        if(String.Equals(name,"pak03_dir.vpk",StringComparison.OrdinalIgnoreCase))
            return new HeroMixer(data,game).LockSlot();
        return null;
    }
    internal static InstalledMod Inspect(string game,string data,string name,bool enabled,string expected){
        var mod=PackInspection.InstalledMods(game,data).FirstOrDefault(m=>
            m.enabled==enabled && String.Equals(name,m.name,StringComparison.OrdinalIgnoreCase));
        if(mod==null||mod.hash!=expected)throw new IOException("Пакет изменился или перемещён. Обновите список модов.");
        if(!String.IsNullOrEmpty(mod.blocked))throw new IOException(mod.blocked);
        return mod;
    }
    internal static void Toggle(string game,string data,string name,bool enabled,string expected,Action requireClosed,Func<InstalledMod,bool> confirm){
        if(!PackInspection.ModName(name)||String.IsNullOrEmpty(expected)||expected.Length!=64||!expected.All(Uri.IsHexDigit))
            throw new InvalidDataException("Неверное имя или контрольная сумма пакета.");
        requireClosed();
        string folder=Folder(game);
        Directory.CreateDirectory(data);
        using(MenuPack.LockSlot(Path.Combine(data,"installed-mods")))
        using(SlotLock(name,game,data)){
            var mod=Inspect(game,data,name,enabled,expected);
            var overlaps=new JavaScriptSerializer().Serialize(mod.overlaps);
            if(!confirm(mod))return;
            requireClosed();
            Folder(game);
            var current=Inspect(game,data,name,enabled,expected);
            if(current.owner!=mod.owner || (!enabled && overlaps!=new JavaScriptSerializer().Serialize(current.overlaps)))
                throw new IOException("Состав модов изменился. Проверьте пересечения ещё раз.");
            string active=Path.Combine(folder,current.name);
            string source=enabled?active:active+Suffix;
            string target=enabled?active+Suffix:active;
            MenuBackup.RenameChecked(source,target,expected,()=>{
                requireClosed();
                Folder(game);
                if((File.GetAttributes(source)&FileAttributes.ReparsePoint)!=0)
                    throw new IOException("Переключение ссылки запрещено.");
            });
            if(current.WasManagedCounter)MenuPack.StopLegacyCounter("Пакет отключён.");
        }
    }
    const string Cancelled="Изменения отменены.";
    internal static string Execute(string game,string data,string request,string pickedFile,Action requireClosed,Func<string,bool> confirm,Func<InstalledMod,bool> confirmToggle){
        // A selected path can only come from the native file chooser. No command
        // from the page accepts a path to a source, destination, or receipt.
        if(request=="install"){
            if(String.IsNullOrEmpty(pickedFile))return Cancelled;
            return ModLibrary.Install(game,data,pickedFile,requireClosed,confirm);
        }
        const string save="profileSave:";
        if(request.StartsWith(save,StringComparison.Ordinal))
            return ModProfiles.Save(game,data,request.Substring(save.Length),confirm);
        string[] fields=request.Split(':');
        if(fields.Length==3&&fields[0]=="profileMenu")
            return ModProfiles.UpdateMenu(game,data,fields[1],fields[2].Split(','),confirm);
        if(fields.Length==4&&(fields[2]=="0"||fields[2]=="1")){
            bool enabled=fields[2]=="1";
            if(fields[0]=="remove")return ModLibrary.Remove(game,data,fields[1],enabled,fields[3],requireClosed,confirm);
            if(fields[0]=="toggle"){
                bool approved=false;
                Toggle(game,data,fields[1],enabled,fields[3],requireClosed,mod=>approved=confirmToggle(mod));
                return approved?fields[1]+(enabled?" отключён.":" включён."):Cancelled;
            }
        }
        Guid id;
        if(fields.Length>=2&&Guid.TryParseExact(fields[1],"N",out id)){
            if(fields.Length==2){
                if(fields[0]=="profileApply")return ModProfiles.Apply(game,data,fields[1],requireClosed,confirm);
                if(fields[0]=="profileDelete")return ModProfiles.Delete(game,data,fields[1],confirm);
            }
            if(fields.Length==3){
                if(fields[0]=="restore")return ModLibrary.Restore(game,data,fields[1],fields[2],requireClosed,confirm);
                if(fields[0]=="purge")return ModLibrary.Purge(game,data,fields[1],fields[2],requireClosed,confirm);
            }
        }
        throw new InvalidDataException("Неизвестная команда управления модами.");
    }
    internal static bool Completed(string message){return !String.IsNullOrEmpty(message)&&message!=Cancelled;}
}

internal sealed partial class Studio {
    bool installedModsBusy;
    string lastModsGame;
    bool ConfirmMod(string game,InstalledMod mod){
        string action=mod.enabled?"Отключить":"Включить";
        string text=action+" «"+mod.title+"»?\n"+Path.Combine(Path.GetDirectoryName(MenuPack.Slot(game)),mod.name)+"\n\n";
        if(mod.owner=="external")text+="Это сторонний пакет. Другой менеджер может изменить его состояние.\n\n";
        text+=mod.enabled?"Файл останется в этой папке с окончанием "+InstalledModsManager.Suffix+". Его можно будет включить обратно.":"Файл вернётся под исходным именем.";
        if(!mod.enabled){
            if(mod.legacyCounter)text+="\n\n"+PackInspection.LegacyCounterWarning;
            var hits=mod.overlaps.Where(o=>o.changed>0).ToArray();
            if(hits.Length>0)text+="\n\nРазные версии одних и тех же ресурсов найдены в пакетах\n"+
                String.Join("\n",hits.Take(6).Select(o=>o.name+"  ·  "+o.changed))+(hits.Length>6?"\nИ ещё "+(hits.Length-6):"");
            if(mod.overlaps.Any(o=>o.duplicates>0))text+="\nЕсть также совпадающие копии ресурсов.";
        }
        return !IsDisposed && MessageBox.Show(this,text,"Мои моды",MessageBoxButtons.YesNo,
            MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)==DialogResult.Yes;
    }
    string PickMod(){
        MenuPack.RequireClosed();
        using(var dialog=new OpenFileDialog{
            Filter="Пакет Dota 2 (*.vpk)|*.vpk",Title="Выберите сторонний VPK",
            Multiselect=false,CheckFileExists=true,CheckPathExists=true,RestoreDirectory=true,
            DereferenceLinks=false,ValidateNames=true
        })return dialog.ShowDialog(this)==DialogResult.OK?dialog.FileName:null;
    }
    async Task RunInstalledMods(string request){
        if(installedModsBusy)return;
        installedModsBusy=true;
        string folder=null,message=null,error=null;
        bool running=false,success=false;
        var mods=new List<InstalledMod>();
        var profiles=new List<ModProfileInfo>();
        var trash=new List<TrashInfo>();
        bool locate=request=="locate",install=request=="install";
        bool change=!(locate||request=="status"||request=="folder");
        try{
            string game=locate||install?MenuPack.FindGame(this,data):MenuPack.KnownGame(data);
            if(game!=null){
                folder=Path.GetDirectoryName(MenuPack.Slot(game));
                try{
                    if(change){
                        if(!install&&!String.Equals(lastModsGame,game,StringComparison.OrdinalIgnoreCase))
                            throw new IOException("Изменилась папка игры. Проверьте обновлённый список модов.");
                        string file=install?PickMod():null;
                        bool purge=request.StartsWith("purge:",StringComparison.Ordinal);
                        Func<string,bool> confirm=text=>(bool)Invoke(new Func<bool>(()=>!IsDisposed&&!Disposing&&
                            MessageBox.Show(this,text,purge?"Удаление без возможности восстановления":"Мои моды",
                                MessageBoxButtons.YesNo,purge?MessageBoxIcon.Warning:MessageBoxIcon.Question,
                                MessageBoxDefaultButton.Button2)==DialogResult.Yes));
                        message=await Task.Run(()=>InstalledModsManager.Execute(game,data,request,file,MenuPack.RequireClosed,confirm,
                            mod=>(bool)Invoke(new Func<bool>(()=>ConfirmMod(game,mod)))));
                        success=InstalledModsManager.Completed(message);
                    }else if(request=="folder"){
                        Process.Start(new ProcessStartInfo("explorer.exe","\""+folder+"\""){UseShellExecute=false});
                    }
                }catch(Exception ex){error=ex.Message;}
                mods=await Task.Run(()=>PackInspection.InstalledMods(game,data));
                try{trash=await Task.Run(()=>ModLibrary.List(game,data,mods));}
                catch(Exception ex){error=(error==null?"":error+" ")+"Корзина недоступна. "+ex.Message;}
                try{profiles=await Task.Run(()=>ModProfiles.List(game,data,mods));}
                catch(Exception ex){error=(error==null?"":error+" ")+"Профили недоступны. "+ex.Message;}
            }else if(locate||install)message="Выбор папки отменён.";
            else if(change)error="Папка Dota 2 недоступна. Проверьте путь к игре.";
            lastModsGame=game;
            try{MenuPack.RequireClosed();}catch(IOException){running=true;}
            if(change||locate)await SendInstallStatus();
        }catch(Exception ex){error=ex.Message;lastModsGame=null;}
        finally{installedModsBusy=false;}
        if(!IsDisposed&&!Disposing&&view.CoreWebView2!=null){
            var serializer=new JavaScriptSerializer{MaxJsonLength=16*1024*1024};
            string payload;
            try{payload=serializer.Serialize(new{type="installedMods",mods,profiles,trash,folder,running,message,error,success});}
            catch(InvalidOperationException){payload=serializer.Serialize(new{type="installedMods",mods=new object[0],profiles=new object[0],trash=new object[0],success=false,error="Слишком много пересечений для показа. Проверьте папку модов."});}
            view.CoreWebView2.PostWebMessageAsJson(payload);
        }
    }
}
