using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Web.Script.Serialization;

internal sealed class ModProfileInfo {
    public string id,name,blocked;
    public int enabled,disabled;
    public string[] files;
    public bool menuUpdate;
}

// Only package identities and switch positions are stored. No VPKs, absolute
// game paths, or editable path fragments from the UI are copied to a profile.
internal static class ModProfiles {
    sealed class Entry {
        public string file,hash;
        public bool? enabled;
    }
    sealed class Profile {
        public string id,name;
        public Entry[] entries;
    }
    static readonly StringComparer Equal=StringComparer.OrdinalIgnoreCase;
    static readonly char[] InvalidNameChars=Path.GetInvalidFileNameChars().Where(c=>c!=':').ToArray();
    const int MaxSize=2*1024*1024;
    const string Menu="pak02_dir.vpk";
    const string Cancelled="Изменения отменены.";
    static string Name(string input){
        string s=(input??"").Trim();
        if(s.Length<1||s.Length>40||input.Any(Char.IsControl)||s.IndexOfAny(InvalidNameChars)>=0)
            throw new InvalidDataException("Введите от 1 до 40 символов без слешей и знаков < > \" | ? *.");
        return s;
    }
    static string Storage(string game,string data){
        var folder=Path.GetFullPath(Path.GetDirectoryName(MenuPack.Slot(game))).ToUpperInvariant();
        using(var path=new MemoryStream(Encoding.UTF8.GetBytes(folder)))
            return Path.Combine(data,"ModProfiles",MenuBackup.Hash(path).Substring(0,32)+".json");
    }
    static void CheckPath(string path){
        try{
            if((File.GetAttributes(path)&FileAttributes.ReparsePoint)!=0)
                throw new IOException("Путь к файлу или папке не должен быть ссылкой.");
        }catch(FileNotFoundException){}catch(DirectoryNotFoundException){}
    }
    static string Contents(string file){
        CheckPath(Path.GetDirectoryName(file));
        CheckPath(file);
        if(!File.Exists(file))return null;
        if(new FileInfo(file).Length>MaxSize)throw new IOException("Файл профилей слишком велик.");
        return File.ReadAllText(file,Encoding.UTF8);
    }
    static List<Profile> Read(string text){
        if(text==null)return new List<Profile>();
        try{
            var all=new JavaScriptSerializer().Deserialize<List<Profile>>(text);
            if(all==null)throw new InvalidDataException();
            var ids=new HashSet<string>(Equal);
            var names=new HashSet<string>(Equal);
            foreach(var p in all){
                Guid id;
                if(p==null || p.id==null || p.id.Length!=32 || !Guid.TryParseExact(p.id,"N",out id) || !ids.Add(p.id) || Name(p.name)!=p.name ||
                   !names.Add(p.name) || p.entries==null || p.entries.Length==0)throw new InvalidDataException();
                var files=new HashSet<string>(Equal);
                foreach(var e in p.entries)
                    if(e==null || !e.enabled.HasValue || !PackInspection.ModName(e.file) || !files.Add(e.file) ||
                       e.hash==null || e.hash.Length!=64 || !e.hash.All(Uri.IsHexDigit))throw new InvalidDataException();
            }
            return all;
        }catch(Exception ex){
            if(!(ex is ArgumentException||ex is InvalidOperationException||ex is InvalidDataException||
                 ex is FormatException||ex is OverflowException||ex is InvalidCastException))throw;
            throw new InvalidDataException("Файл профилей повреждён. Сохранённые данные оставлены без изменений.",ex);
        }
    }
    static void Write(string file,string expected,List<Profile> profiles){
        string text=new JavaScriptSerializer{MaxJsonLength=MaxSize*2}.Serialize(profiles);
        if(Encoding.UTF8.GetByteCount(text)+2>MaxSize)throw new IOException("Недостаточно места в списке профилей. Удалите ненужные профили.");
        if(Contents(file)!=expected)throw new IOException("Список профилей изменился. Обновите его.");
        Directory.CreateDirectory(Path.GetDirectoryName(file));
        MenuBackup.WriteAtomic(file,new[]{text});
    }
    static IDisposable Lock(string data){
        Directory.CreateDirectory(data);
        return MenuPack.LockSlot(Path.Combine(data,"installed-mods"));
    }
    static Profile Find(List<Profile> profiles,string id){
        var p=profiles.FirstOrDefault(x=>Equal.Equals(x.id,id));
        if(p==null)throw new IOException("Профиль изменён или удалён. Обновите список.");
        return p;
    }
    // The slot name alone does not establish ownership. Accept only the
    // verified Studio package from this installation, including a disabled one.
    static InstalledMod StudioMenu(ILookup<string,InstalledMod> lookup){
        var rows=lookup[Menu];
        var m=rows.FirstOrDefault();
        return m!=null&&!rows.Skip(1).Any()&&m.owner=="studio"&&String.IsNullOrEmpty(m.blocked)&&m.hash!=null?m:null;
    }
    static Entry OutdatedMenu(Profile profile,InstalledMod menu){
        return menu==null?null:profile.entries.FirstOrDefault(e=>Equal.Equals(e.file,Menu)&&e.hash!=menu.hash);
    }
    static string Blocked(Profile profile,ILookup<string,InstalledMod> lookup){
        var outdated=OutdatedMenu(profile,StudioMenu(lookup));
        foreach(var e in profile.entries){
            if(e==outdated)continue;
            var rows=lookup[e.file];
            var m=rows.FirstOrDefault();
            if(m==null)return "Нет файла "+e.file+". Верните мод или сохраните профиль заново.";
            if(!String.IsNullOrEmpty(m.blocked)||rows.Skip(1).Any())return "Переключение "+e.file+" недоступно. Проверьте пакет.";
            if(m.hash!=e.hash)return "Файл "+e.file+" изменён. Верните исходную версию или сохраните профиль заново.";
        }
        return outdated==null?null:"Оформление pak02 изменилось. Обновите его в профиле или верните прежнюю сборку.";
    }
    internal static List<ModProfileInfo> List(string game,string data,List<InstalledMod> mods=null){
        if(String.IsNullOrEmpty(game))return new List<ModProfileInfo>();
        var profiles=Read(Contents(Storage(game,data)));
        if(profiles.Count==0)return new List<ModProfileInfo>();
        var lookup=(mods??PackInspection.InstalledMods(game,data)).ToLookup(m=>m.name,Equal);
        var menu=StudioMenu(lookup);
        return profiles.Select(p=>new ModProfileInfo{id=p.id,name=p.name,enabled=p.entries.Count(e=>e.enabled.Value),
            files=p.entries.Select(e=>e.file).ToArray(),menuUpdate=OutdatedMenu(p,menu)!=null,
            disabled=p.entries.Count(e=>!e.enabled.Value),blocked=Blocked(p,lookup)}).ToList();
    }
    internal static string UpdateMenu(string game,string data,string hash,string[] ids,Func<string,bool> confirm){
        InstalledModsManager.Folder(game);
        string file=Storage(game,data);
        using(Lock(data))
        using(InstalledModsManager.SlotLock(Menu,game,data)){
            string before=Contents(file);
            var profiles=Read(before);
            var requested=new HashSet<string>(ids,Equal);
            var chosen=profiles.Where(p=>requested.Contains(p.id)).ToList();
            if(chosen.Count==0||chosen.Count!=ids.Length)
                throw new IOException("Список профилей изменился. Выберите профили ещё раз.");
            var menu=StudioMenu(PackInspection.InstalledMods(game,data).ToLookup(m=>m.name,Equal));
            if(menu==null||menu.hash!=hash||chosen.Any(p=>OutdatedMenu(p,menu)==null))
                throw new IOException("Оформление изменилось или не принадлежит Studio. Обновите список модов.");
            string names=String.Join("\n",chosen.Take(10).Select(p=>"• "+p.name+" — pak02 "+(OutdatedMenu(p,menu).enabled.Value?"включён":"отключён")));
            if(chosen.Count>10)names+="\nЕщё профилей — "+(chosen.Count-10)+".";
            if(!confirm("Использовать текущее оформление Studio в выбранных профилях ("+chosen.Count+")?\n\n"+names+
                "\n\nИзменится только привязка к "+Menu+". Все переключатели, остальные пакеты и файлы игры останутся как есть."))return Cancelled;
            InstalledModsManager.Folder(game);
            var latest=StudioMenu(PackInspection.InstalledMods(game,data).ToLookup(m=>m.name,Equal));
            if(latest==null||latest.hash!=hash)throw new IOException("Пакет оформления изменился. Проверьте список ещё раз.");
            foreach(var p in chosen){
                OutdatedMenu(p,menu).hash=hash;
                p.id=Guid.NewGuid().ToString("N");
            }
            Write(file,before,profiles);
            return "Оформление обновлено в профилях — "+chosen.Count+". Настройки остальных модов сохранены.";
        }
    }
    internal static string Save(string game,string data,string name,Func<string,bool> confirm){
        name=Name(name);
        string file=Storage(game,data);
        using(Lock(data)){
            string before=Contents(file);
            var profiles=Read(before);
            var old=profiles.FirstOrDefault(p=>Equal.Equals(p.name,name));
            var mods=PackInspection.InstalledMods(game,data);
            var entries=mods.Where(m=>String.IsNullOrEmpty(m.blocked)&&m.hash!=null)
                .Select(m=>new Entry{file=m.name,hash=m.hash,enabled=m.enabled}).ToArray();
            if(entries.Length==0)throw new IOException("Нет доступных для переключения модов.");
            int on=entries.Count(e=>e.enabled.Value);
            if(old!=null||entries.Length!=mods.Count){
                string prompt=(old==null?"Сохранить":"Заменить")+" профиль «"+name+"»?\n"+
                    "Включено — "+on+". Отключено — "+(entries.Length-on)+".";
                if(entries.Length!=mods.Count)prompt+="\nПропущено недоступных пакетов — "+(mods.Count-entries.Length)+".";
                if(!confirm(prompt))return Cancelled;
                if(Stamp(mods)!=Stamp(PackInspection.InstalledMods(game,data)))
                    throw new IOException("Состав модов изменился. Обновите список перед сохранением профиля.");
            }
            if(old!=null)profiles.Remove(old);
            // A stale request carrying the previous ID cannot target its replacement.
            profiles.Insert(0,new Profile{id=Guid.NewGuid().ToString("N"),name=name,entries=entries});
            Write(file,before,profiles);
            return "Профиль «"+name+"» сохранён.";
        }
    }
    internal static string Delete(string game,string data,string id,Func<string,bool> confirm){
        string file=Storage(game,data);
        using(Lock(data)){
            string before=Contents(file);
            var profiles=Read(before);
            var profile=Find(profiles,id);
            if(!confirm("Удалить профиль «"+profile.name+"»?\nВсе моды останутся на месте в текущем состоянии."))return Cancelled;
            profiles.Remove(profile);
            Write(file,before,profiles);
            return "Профиль «"+profile.name+"» удалён.";
        }
    }
    static string Stamp(IEnumerable<InstalledMod> mods){
        return new JavaScriptSerializer().Serialize(mods.Select(m=>new{m.name,m.hash,m.enabled,m.owner,m.blocked}));
    }
    static string Outside(Profile profile,List<InstalledMod> mods){
        var included=new HashSet<string>(profile.entries.Select(e=>e.file),Equal);
        var extra=mods.Where(m=>m.enabled&&!included.Contains(m.name)).Select(m=>m.name).ToArray();
        return extra.Length==0?"":"Включены вне профиля ("+extra.Length+") — "+String.Join(", ",extra.Take(6))+(extra.Length>6?"…":".");
    }
    static string Prompt(Profile profile,List<InstalledMod> changes,List<InstalledMod> mods,string folder){
        var lines=new List<string>{"Применить профиль «"+profile.name+"»?",folder,""};
        foreach(bool on in new[]{true,false}){
            var names=changes.Where(m=>m.enabled!=on).Select(m=>m.name).ToArray();
            if(names.Length>0)lines.Add((on?"Включить":"Отключить")+" ("+names.Length+") — "+String.Join(", ",names.Take(6))+(names.Length>6?"…":""));
        }
        if(changes.Any(m=>m.owner=="external"))lines.Add("Среди них есть сторонние пакеты.");
        if(mods.Count>profile.entries.Length){
            lines.Add("Пакеты вне профиля останутся как есть.");
            var extra=Outside(profile,mods);
            if(extra.Length>0)lines.Add(extra);
        }
        if(changes.Any(m=>!m.enabled&&m.legacyCounter))lines.Add(PackInspection.LegacyCounterWarning);
        var overlaps=PackInspection.ProfileOverlaps(changes,folder);
        if(overlaps.Count>0){
            lines.Add("\nПересечения после включения");
            lines.AddRange(overlaps.Take(6));
            if(overlaps.Count>6)lines.Add("Ещё пар — "+(overlaps.Count-6)+".");
        }
        if(mods.Any(m=>m.enabled&&!String.IsNullOrEmpty(m.blocked)))
            lines.Add("Среди активных пакетов есть недоступные для переключения. Проверка пересечений может быть неполной.");
        return String.Join("\n",lines);
    }
    static void Move(string game,string folder,InstalledMod m,bool reverse,Action requireClosed){
        string active=Path.Combine(folder,m.name);
        bool enabled=m.enabled!=reverse;
        string source=enabled?active:active+InstalledModsManager.Suffix;
        string target=enabled?active+InstalledModsManager.Suffix:active;
        MenuBackup.RenameChecked(source,target,m.hash,()=>{
            requireClosed();
            InstalledModsManager.Folder(game);
            CheckPath(source);
        });
    }
    internal static string Apply(string game,string data,string id,Action requireClosed,Func<string,bool> confirm){
        requireClosed();
        string folder=InstalledModsManager.Folder(game);
        using(Lock(data)){
            string file=Storage(game,data),before=Contents(file);
            var profile=Find(Read(before),id);
            var targets=profile.entries.ToDictionary(e=>e.file,e=>e.enabled.Value,Equal);
            using(targets.ContainsKey("pak02_dir.vpk")?InstalledModsManager.SlotLock("pak02_dir.vpk",game,data):null)
            using(targets.ContainsKey("pak03_dir.vpk")?InstalledModsManager.SlotLock("pak03_dir.vpk",game,data):null){
                var mods=PackInspection.InstalledMods(game,data);
                string blocked=Blocked(profile,mods.ToLookup(m=>m.name,Equal));
                if(blocked!=null)throw new IOException(blocked);
                // Disable first so competing variants are never both enabled during a switch.
                var changes=mods.Where(m=>targets.ContainsKey(m.name)&&targets[m.name]!=m.enabled)
                    .OrderByDescending(m=>m.enabled).ToList();
                string extra=Outside(profile,mods);
                if(changes.Count==0)return extra.Length==0?"Моды уже соответствуют профилю «"+profile.name+"».":
                    "В самом профиле «"+profile.name+"» изменений нет. "+extra;
                if(!confirm(Prompt(profile,changes,mods,folder)))return Cancelled;
                requireClosed();
                InstalledModsManager.Folder(game);
                if(Contents(file)!=before||Stamp(mods)!=Stamp(PackInspection.InstalledMods(game,data)))
                    throw new IOException("Состав модов или профиль изменился. Проверьте список ещё раз.");
                var done=new Stack<InstalledMod>();
                try{
                    foreach(var mod in changes){
                        Move(game,folder,mod,false,requireClosed);
                        done.Push(mod);
                    }
                }catch(Exception ex){
                    if(done.Count==0)throw;
                    var failed=new List<string>();
                    foreach(var mod in done){
                        try{Move(game,folder,mod,true,requireClosed);}
                        catch(Exception){failed.Add(mod.name);}
                    }
                    string result=failed.Count==0?"Изменения отменены.":"Откат неполный. Проверьте "+String.Join(", ",failed)+".";
                    throw new IOException("Не удалось применить профиль. "+result+" "+ex.Message,ex);
                }
                if(changes.Any(m=>m.WasManagedCounter))MenuPack.StopLegacyCounter("Профиль применён.");
                return "Профиль «"+profile.name+"» применён. Переключено пакетов — "+changes.Count+"."+(extra.Length>0?" "+extra:"");
            }
        }
    }
}

internal static partial class PackInspection {
    // The catalog already compares disabled mods to active ones. A batch can
    // also activate two previously disabled packages that collide with each other.
    internal static List<string> ProfileOverlaps(List<InstalledMod> changes,string folder){
        var off=new HashSet<string>(changes.Where(m=>m.enabled).Select(m=>m.name),IgnoreCase);
        var on=changes.Where(m=>!m.enabled).Select(m=>new InstalledMod{
            name=m.name,enabled=true,overlaps=m.overlaps.Where(o=>!off.Contains(o.name)).ToList()
        }).ToList();
        if(on.Count>1){
            var indexes=on.Select(m=>ReadIndex(Path.Combine(folder,m.name+InstalledModsManager.Suffix),null)).ToArray();
            int budget=0;
            for(int i=0;i<on.Count;i++)
                for(int j=i+1;j<on.Count;j++)CatalogOverlap(on[i],indexes[i],on[j],indexes[j],ref budget);
        }
        var seen=new HashSet<string>(IgnoreCase);
        var warnings=new List<string>();
        var copies=new List<string>();
        foreach(var mod in on){
            foreach(var other in mod.overlaps.OrderByDescending(o=>o.changed)){
                if(seen.Contains(other.name))continue;
                (other.changed>0?warnings:copies).Add(mod.name+" / "+other.name+" — различий "+other.changed+", совпадений "+other.duplicates+".");
            }
            seen.Add(mod.name);
        }
        warnings.AddRange(copies);
        return warnings;
    }
}
