using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;

internal sealed class TrashInfo {
    public string id,name,title,hash,blocked;
    public bool enabled,canPurge;
    public long bytes;
}

internal static partial class PackInspection {
    // Third-party VPKs do not need to match the editor's list of exportable assets.
    // Validate the actual data bytes, including preloaded prefixes, before proposing a slot.
    internal static InstalledMod LibraryCandidate(string path,string game,string data,string name,bool enabled,bool install,out string warning){
        var mod=new InstalledMod{name=name,enabled=enabled};
        var index=CatalogIndex(path,mod,new byte[131072]);
        Require(mod.blocked==null,mod.blocked);
        Require(!install||!HasLegacyPostGame(index),PostGameWarning);
        mod.count=index.files.Count;
        mod.title=CatalogTitle(index);
        mod.summary=Categories(index.files.Keys.Select(k=>k.ToLowerInvariant()));
        mod.legacyCounter=HasLegacyCounter(index);
        CatalogOwnership(mod,game,data);
        var report=Scan(MenuPack.Slot(game),index.files,false,path);
        if(mod.legacyCounter)report.warnings.Insert(0,LegacyCounterWarning);
        warning=report.InstallWarning();
        var copies=report.slots.Where(s=>s.duplicates>0).Select(s=>s.name+" ("+s.duplicates+")").ToArray();
        if(copies.Length>0)warning+="\nСовпадают по размеру и CRC ресурсы в "+String.Join(", ",copies.Take(5))+".";
        return mod;
    }
}

internal static class ModLibrary {
    const string Off=InstalledModsManager.Suffix,Trash=".playsin-trash-",Cancelled="Изменения отменены.";
    static readonly StringComparer Equal=StringComparer.OrdinalIgnoreCase;
    static readonly Regex Part=new Regex(@"\Apak0*([0-9]+)(?:_dir|_[0-9]{3,5})?\.vpk(?:\.playsin-off)?\z",RegexOptions.CultureInvariant|RegexOptions.IgnoreCase);

    static void Check(bool ok,string reason){if(!ok)throw new IOException(reason);}
    static bool Hex(string value,int length){return value!=null&&value.Length==length&&value.All(Uri.IsHexDigit);}
    static void NoLink(string path){
        Check((File.GetAttributes(path)&FileAttributes.ReparsePoint)==0,"Ссылки на файлы и папки не поддерживаются.");
    }
    static void Regular(string path){
        NoLink(path);
        Check((File.GetAttributes(path)&FileAttributes.Directory)==0,"Укажите файл пакета.");
    }
    static FileStream Gate(string data){
        Directory.CreateDirectory(data);
        NoLink(data);
        return MenuPack.LockSlot(Path.Combine(data,"installed-mods"));
    }
    static string Number(string name){return Part.Match(name).Groups[1].Value;}
    static string Physical(string name,bool enabled){return name+(enabled?"":Off);}
    static bool TrashName(string file,out string name,out bool enabled,out string id){
        enabled=true;name=id=null;
        int split=file.IndexOf(Trash,StringComparison.OrdinalIgnoreCase);
        if(split<0)return false;
        id=file.Substring(split+Trash.Length);
        name=file.Substring(0,split);
        enabled=!name.EndsWith(Off,StringComparison.OrdinalIgnoreCase);
        if(!enabled)name=name.Substring(0,name.Length-Off.Length);
        return Hex(id,32)&&PackInspection.ModName(name)&&Number(name)!="90";
    }
    // Reserve alternate spellings, disabled packages and all numbered parts. An
    // automatic installation should also leave the original trash slots free.
    static HashSet<string> Slots(string folder,bool includeTrash){
        var used=new HashSet<string>();
        foreach(string path in Directory.EnumerateFileSystemEntries(folder)){
            string file=Path.GetFileName(path),original,id;
            bool enabled;
            if(includeTrash&&TrashName(file,out original,out enabled,out id))file=original;
            used.Add(Number(file));
        }
        return used;
    }
    static string ChooseSlot(string folder){
        var used=Slots(folder,true);
        for(int i=4;i<=99;i++){
            if(i==45||i==90||used.Contains(i.ToString(CultureInfo.InvariantCulture)))continue;
            return "pak"+i.ToString("00",CultureInfo.InvariantCulture)+"_dir.vpk";
        }
        throw new IOException("Нет свободного слота для отдельного мода. Проверьте установленные и удалённые пакеты.");
    }
    static void Available(string folder,string name,bool install){
        Check(!Slots(folder,install).Contains(Number(name)),"Слот "+name+" занят. Другие файлы останутся на месте.");
    }
    static string DuplicateMessage(string file){
        return "Такой пакет уже есть в списке модов. Проверьте "+file+".";
    }
    static void NoDuplicate(string folder,InstalledMod candidate){
        foreach(string path in Directory.EnumerateFiles(folder)){
            string file=Path.GetFileName(path);
            if(!PackInspection.ModName(file.EndsWith(Off,StringComparison.OrdinalIgnoreCase)?file.Substring(0,file.Length-Off.Length):file))continue;
            if((File.GetAttributes(path)&FileAttributes.ReparsePoint)!=0||new FileInfo(path).Length!=candidate.bytes)continue;
            using(var f=File.OpenRead(path))Check(MenuBackup.Hash(f)!=candidate.hash,DuplicateMessage(file));
        }
    }
    static void CheckSource(string file,string game){
        Check(!Path.GetDirectoryName(file).StartsWith(Path.GetFullPath(game).TrimEnd('\\')+"\\",StringComparison.OrdinalIgnoreCase)
            && !Equal.Equals(Path.GetDirectoryName(file),Path.GetFullPath(game).TrimEnd('\\')),
            "Выберите исходный VPK вне папки Dota 2.");
        Regular(file);
        for(var dir=new DirectoryInfo(Path.GetDirectoryName(file));dir!=null;dir=dir.Parent)NoLink(dir.FullName);
    }
    static string Describe(InstalledMod mod,string warning){
        return mod.title+" · "+(mod.bytes/1048576d).ToString("N2")+" МиБ · файлов "+mod.count+"\n"+mod.summary+
            (String.IsNullOrEmpty(warning)?"":"\n\n"+warning);
    }
    static void CheckDestination(string game,string data,InstalledMod before,string path,string warning,bool install){
        string folder=InstalledModsManager.Folder(game),updated;
        Available(folder,before.name,install);
        var current=PackInspection.LibraryCandidate(path,game,data,before.name,before.enabled,install,out updated);
        Check(before.hash==current.hash&&before.owner==current.owner&&warning==updated,
            "Изменился пакет или список пересечений. Повторите проверку.");
        NoDuplicate(folder,current);
    }
    internal static string Install(string game,string data,string file,Action requireClosed,Func<string,bool> confirm){
        requireClosed();
        Check(!String.IsNullOrWhiteSpace(file)&&Path.IsPathRooted(file)&&Equal.Equals(Path.GetExtension(file),".vpk"),
            "Выберите одиночный файл с расширением .vpk.");
        file=Path.GetFullPath(file);
        CheckSource(file,game);
        using(Gate(data)){
            string folder=InstalledModsManager.Folder(game),warning;
            string name=ChooseSlot(folder),dest=Path.Combine(folder,name);
            var candidate=PackInspection.LibraryCandidate(file,game,data,name,true,true,out warning);
            NoDuplicate(folder,candidate);
            if(!confirm("Установить сторонний мод?\n"+file+"\n\nКопия будет включена в "+dest+".\n"+
                Describe(candidate,warning)+"\n\nПроверка VPK не гарантирует безопасность содержимого. Устанавливайте моды из доверенных источников."))return Cancelled;
            requireClosed();
            CheckSource(file,game);
            string stage=Path.Combine(InstalledModsManager.Folder(game),Guid.NewGuid().ToString("N")+".tmp");
            string uncommitted=null;
            try{
                using(var input=File.OpenRead(file)){
                    // Pin the reviewed source through the copy, then verify the exact
                    // staged object again under the rename handle. Never replace a VPK.
                    CheckDestination(game,data,candidate,file,warning,true);
                    using(var output=new FileStream(stage,FileMode.CreateNew,FileAccess.ReadWrite,FileShare.None)){
                        try{input.CopyTo(output);output.Flush(true);uncommitted=candidate.hash;}
                        catch(IOException){
                            try{output.Position=0;uncommitted=MenuBackup.Hash(output);}catch(IOException){}
                            throw;
                        }
                    }
                    MenuBackup.RenameChecked(stage,dest,candidate.hash,()=>{
                        requireClosed();Available(InstalledModsManager.Folder(game),name,true);
                        Regular(stage);NoDuplicate(folder,candidate);
                    });
                    uncommitted=null;
                }
            }finally{if(uncommitted!=null)DiscardVerified(stage,uncommitted);}
            return "Мод установлен и включён. Файл в игре — "+name+".";
        }
    }

    // Keep trashed VPK bytes on the same volume, outside the game's *.vpk search.
    // A matching per-user receipt is required even if someone copied a name or ID.
    static string Receipt(string data,string id){
        string folder=Path.Combine(data,"ModTrash");
        NoLink(data);NoLink(folder);
        return Path.Combine(folder,id+".txt");
    }
    static string TrashPath(string folder,TrashInfo item){
        return Path.Combine(folder,Physical(item.name,item.enabled)+Trash+item.id);
    }
    static byte[] Record(string folder,TrashInfo item){
        return Encoding.UTF8.GetBytes(String.Join("\n",new[]{"Playsin Studio VPK 1",TrashPath(folder,item),item.hash,item.title}));
    }
    static void VerifyRecord(string folder,string data,TrashInfo item){
        string path=Receipt(data,item.id);
        Regular(path);
        var bytes=Record(folder,item);
        Check(new FileInfo(path).Length==bytes.Length&&File.ReadAllBytes(path).SequenceEqual(bytes),
            "Не совпала запись корзины Studio. Исходный файл сохранён.");
    }
    static void DiscardVerified(string path,string hash){
        try{MenuBackup.RetireFile(path,hash,null,f=>null);}
        catch(IOException){}catch(UnauthorizedAccessException){}
    }
    static void Forget(string folder,string data,TrashInfo item){
        // A stale receipt is harmless. Never retire someone else's replacement file.
        try{
            using(var input=new MemoryStream(Record(folder,item)))
                DiscardVerified(Receipt(data,item.id),MenuBackup.Hash(input));
        }catch(IOException){}catch(UnauthorizedAccessException){}
    }
    internal static string Remove(string game,string data,string name,bool enabled,string expected,Action requireClosed,Func<string,bool> confirm){
        requireClosed();
        Check(PackInspection.ModName(name)&&Number(name)!="90"&&Hex(expected,64),"Некорректный пакет для удаления.");
        string folder=InstalledModsManager.Folder(game);
        using(Gate(data))
        using(InstalledModsManager.SlotLock(name,game,data)){
            var mod=InstalledModsManager.Inspect(game,data,name,enabled,expected);
            var item=new TrashInfo{id=Guid.NewGuid().ToString("N"),name=mod.name,enabled=enabled,hash=expected,title=mod.title};
            string source=Path.Combine(folder,Physical(mod.name,enabled)),dest=TrashPath(folder,item);
            if(!confirm("Удалить мод «"+mod.title+"» из игры?\n"+source+
                (mod.owner=="external"?"\n\nЭто сторонний пакет. Другой менеджер может установить его заново.":"")+
                "\n\nФайл останется в корзине Studio. Его можно вернуть, пока исходный слот свободен."))return Cancelled;
            requireClosed();
            InstalledModsManager.Folder(game);
            var current=InstalledModsManager.Inspect(game,data,name,enabled,expected);
            Check(current.owner==mod.owner,"Состав модов изменился. Обновите список.");
            Directory.CreateDirectory(Path.Combine(data,"ModTrash"));
            byte[] receipt=Record(folder,item);
            using(var f=new FileStream(Receipt(data,item.id),FileMode.CreateNew,FileAccess.Write,FileShare.None)){
                f.Write(receipt,0,receipt.Length);f.Flush(true);
            }
            try{
                MenuBackup.RenameChecked(source,dest,expected,()=>{
                    requireClosed();InstalledModsManager.Folder(game);Regular(source);VerifyRecord(folder,data,item);
                });
            }catch{Forget(folder,data,item);throw;}
            if(current.WasManagedCounter)MenuPack.StopLegacyCounter("Файл перемещён в корзину.");
            return name+" перемещён в корзину Studio.";
        }
    }
    static TrashInfo ReadItem(string folder,string data,string path,HashSet<string> occupied){
        string id,name;bool enabled;
        if(!TrashName(Path.GetFileName(path),out name,out enabled,out id))return null;
        var item=new TrashInfo{id=id,name=name,enabled=enabled,title=name};
        try{
            Regular(path);
            item.bytes=new FileInfo(path).Length;
            string receipt=Receipt(data,id);
            Regular(receipt);
            Check(new FileInfo(receipt).Length<=4096,"Неверная запись корзины.");
            string[] lines=File.ReadAllLines(receipt);
            Check(lines.Length==4&&Hex(lines[2],64),"Неверная запись корзины.");
            item.hash=lines[2];item.title=lines[3];
            VerifyRecord(folder,data,item);
            using(var f=File.OpenRead(path))Check(MenuBackup.Hash(f)==item.hash,"Пакет в корзине изменился.");
            item.canPurge=true;
            if(occupied.Contains(Number(name)))item.blocked="Исходный слот занят. Освободите его перед восстановлением.";
        }catch(Exception ex){
            if(!(ex is IOException||ex is UnauthorizedAccessException||ex is NotSupportedException))throw;
            item.blocked="Не удалось проверить файл и запись корзины. Изменения заблокированы.";
        }
        return item;
    }
    internal static List<TrashInfo> List(string game,string data,List<InstalledMod> mods=null){
        var items=new List<TrashInfo>();
        if(String.IsNullOrEmpty(game))return items;
        string folder=InstalledModsManager.Folder(game);
        var occupied=Slots(folder,false);
        foreach(string path in Directory.EnumerateFiles(folder).OrderBy(p=>p,StringComparer.OrdinalIgnoreCase)){
            var item=ReadItem(folder,data,path,occupied);
            if(item!=null)items.Add(item);
        }
        // A reinstalled copy can be in a different slot, including a disabled
        // one. Mirror Restore's check in the UI using the already scanned hashes.
        if(items.Any(t=>t.canPurge&&t.blocked==null)){
            var installed=(mods??PackInspection.InstalledMods(game,data)).ToLookup(m=>m.hash);
            foreach(var item in items.Where(t=>t.canPurge&&t.blocked==null)){
                var match=installed[item.hash].FirstOrDefault();
                if(match!=null)item.blocked=DuplicateMessage(Physical(match.name,match.enabled));
            }
        }
        return items;
    }
    static TrashInfo Find(string game,string data,string id,string expected){
        Check(Hex(id,32)&&Hex(expected,64),"Некорректная запись корзины.");
        string folder=InstalledModsManager.Folder(game);
        var paths=Directory.EnumerateFiles(folder).Where(p=>p.EndsWith(Trash+id,StringComparison.OrdinalIgnoreCase)).ToArray();
        Check(paths.Length==1,"Запись корзины изменилась. Обновите список.");
        var item=ReadItem(folder,data,paths[0],Slots(folder,false));
        Check(item!=null&&item.canPurge&&item.hash==expected,"Подлинность файла корзины не подтверждена.");
        return item;
    }
    internal static string Restore(string game,string data,string id,string expected,Action requireClosed,Func<string,bool> confirm){
        requireClosed();
        using(Gate(data)){
            var item=Find(game,data,id,expected);
            Check(item.blocked==null,item.blocked);
            using(InstalledModsManager.SlotLock(item.name,game,data)){
                string folder=InstalledModsManager.Folder(game),warning;
                string path=TrashPath(folder,item),dest=Path.Combine(folder,Physical(item.name,item.enabled));
                var mod=PackInspection.LibraryCandidate(path,game,data,item.name,item.enabled,false,out warning);
                Check(mod.hash==expected,"Пакет изменился.");
                NoDuplicate(folder,mod);
                if(!confirm("Вернуть мод из корзины?\n"+dest+"\n\nОн будет "+(item.enabled?"включён":"отключён")+".\n"+Describe(mod,warning)))return Cancelled;
                requireClosed();
                CheckDestination(game,data,mod,path,warning,false);
                MenuBackup.RenameChecked(path,dest,expected,()=>{
                    requireClosed();Available(InstalledModsManager.Folder(game),item.name,false);
                    Regular(path);VerifyRecord(folder,data,item);NoDuplicate(folder,mod);
                });
                Forget(folder,data,item);
                return item.name+" восстановлен и "+(item.enabled?"включён.":"отключён.");
            }
        }
    }
    internal static string Purge(string game,string data,string id,string expected,Action requireClosed,Func<string,bool> confirm){
        requireClosed();
        using(Gate(data)){
            var item=Find(game,data,id,expected);
            string folder=InstalledModsManager.Folder(game),path=TrashPath(folder,item);
            if(!confirm("Удалить «"+item.title+"» из корзины навсегда?\n"+path+
                "\n\nВосстановить этот файл через Studio будет невозможно. Остальные пакеты останутся на месте."))return Cancelled;
            requireClosed();
            InstalledModsManager.Folder(game);
            MenuBackup.RetireFile(path,expected,()=>{
                requireClosed();InstalledModsManager.Folder(game);Regular(path);VerifyRecord(folder,data,item);
            },f=>null);
            Forget(folder,data,item);
            return item.name+" удалён из корзины.";
        }
    }
}
