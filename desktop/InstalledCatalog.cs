using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;

internal sealed class InstalledOverlap {
    public string name;
    public int changed,duplicates;
    public string[] paths=new string[0];
}

internal sealed class InstalledMod {
    public string name,title="Пакет Dota 2",owner="external",hash,summary="Каталог недоступен",blocked;
    public string playIssue;
    public bool enabled;
    internal bool legacyCounter;
    internal bool WasManagedCounter {
        get{return enabled&&legacyCounter&&owner=="studio"&&String.Equals(name,"pak02_dir.vpk",StringComparison.OrdinalIgnoreCase);}
    }
    public long bytes;
    public int count;
    public string[] samples=new string[0];
    public Dictionary<string,bool> features;
    public List<InstalledOverlap> overlaps=new List<InstalledOverlap>();
}

internal static partial class PackInspection {
    // The catalog accepts only a bare slot filename. Do not parse the numeric part
    // as an integer, since padding and long runs of digits can hide pak00/pak01.
    internal static bool ModName(string name){
        if(String.IsNullOrEmpty(name)||name.Length>255||name.Any(c=>c>127)||!SlotName.IsMatch(name))return false;
        int end=name.EndsWith("_dir.vpk",StringComparison.OrdinalIgnoreCase)?name.Length-8:name.Length-4;
        if(end<5)return false;
        int first=3;
        while(first<end&&name[first]=='0')first++;
        return first<end-1||(first==end-1&&name[first]>='2');
    }
    static string SlotDigits(string name){
        return name.Substring(3,name.IndexOfAny(new[]{'_','.'})-3).TrimStart('0');
    }
    static bool CatalogFileError(Exception ex){
        return IsFileError(ex)||ex is NotSupportedException||ex is CryptographicException;
    }
    static string CatalogTitle(Index index){
        var paths=index.files.Keys;
        if(paths.All(p=>p.StartsWith(AnnouncerSounds.Folder,StringComparison.OrdinalIgnoreCase)))return "Озвучка диктора";
        if(paths.All(p=>p.StartsWith("sounds/ui/",StringComparison.OrdinalIgnoreCase)))return "Звуки интерфейса";
        if(paths.All(p=>p.StartsWith("sounds/",StringComparison.OrdinalIgnoreCase)||p.StartsWith("soundevents/",StringComparison.OrdinalIgnoreCase)))return "Звуки и озвучка";
        if(index.files.ContainsKey(Layout))return "Оформление лобби";
        if(index.files.ContainsKey(HudLayout))return "Оформление HUD";
        if(paths.Any(p=>p.StartsWith("models/heroes/",StringComparison.OrdinalIgnoreCase)))return "Модели героев";
        if(paths.All(p=>p.StartsWith(ItemPrefix,StringComparison.OrdinalIgnoreCase)))return "Иконки предметов";
        if(paths.All(p=>p.StartsWith(HeroIconPrefix,StringComparison.OrdinalIgnoreCase)))return "Иконки героев";
        var first=Category(paths.First().ToLowerInvariant());
        if(first!="Прочее"&&paths.All(p=>Category(p.ToLowerInvariant())==first))return first;
        return "Пакет Dota 2";
    }
    // Older builds have no local snapshot. Only report unambiguous resources.
    static Dictionary<string,bool> CatalogFeatures(Index index){
        var files=index.files;
        var shared=files.ContainsKey(SharedDashboard)&&files.ContainsKey(HeroLoadoutStyle);
        return new Dictionary<string,bool>{
            {"includeLobby",files.ContainsKey(Layout)},
            {"ownRank",CompleteGroup(index,Groups["Свои ПТС и ранг"])},
            {"statSite",CompleteGroup(index,Groups["Сайт статистики"])},
            {"autoAccept",files.ContainsKey(AutoAccept)},
            {"accept",Groups["Принятие матча"].All(files.ContainsKey)},
            {"compactRanked",files.ContainsKey(RankedPanel)},
            {"dashboardBackground",shared},
            {"eventMapFix",files.ContainsKey(SharedDashboard)&&!shared},
            {"portrait",files.ContainsKey(PortraitMovie)||files.Keys.Any(k=>k.StartsWith(HeroMovieFolder,StringComparison.Ordinal))}
        };
    }
    // A filename alone is never evidence of ownership. Disabled files still refer
    // to the original active path in Studio's ownership records.
    static void CatalogOwnership(InstalledMod row,string game,string data){
        string selection=row.hash=="-"?null:HeroMixer.Known(row.hash);
        if(selection!=null)row.owner="known";
        try{
            if(data!=null&&IgnoreCase.Equals(row.name,"pak02_dir.vpk")){
                string marker=Path.Combine(data,"menu-owned.txt");
                if(File.Exists(marker)){
                    var lines=File.ReadLines(marker).Take(3).ToArray();
                    if(lines.Length>=2&&IgnoreCase.Equals(lines[0],MenuPack.Slot(game))&&lines.Skip(1).Contains(row.hash))
                        row.owner="studio";
                }
            }else if(data!=null&&IgnoreCase.Equals(row.name,"pak03_dir.vpk")){
                string[] state=new HeroMixer(data,game).Read();
                if(state!=null&&(row.hash==state[1]||row.hash==state[3])){
                    selection=state[row.hash==state[1]?2:4];row.owner="studio";
                }
            }else if(data!=null&&IgnoreCase.Equals(row.name,"pak90_dir.vpk")){
                // CarnivalTranslation.Run would create the cache and a lock, even
                // for a status check. Read only the main digest of this game's pair.
                string folder=Path.GetFullPath(Path.Combine(game,"game","dota_russian"));
                string marker;
                using(var id=new MemoryStream(Encoding.UTF8.GetBytes(folder.ToUpperInvariant())))
                    marker=Path.Combine(data,"CarnivalTranslation",MenuBackup.Hash(id)+".txt");
                if(File.Exists(marker)&&File.ReadLines(marker).Any(s=>s==row.hash||s.StartsWith(row.hash+" ",StringComparison.Ordinal))){
                    row.owner="studio";
                    row.title="Русский перевод Балагана безумия";
                }
            }
        }catch(Exception ex){
            // A missing or unreadable local marker does not make an external VPK invalid.
            if(!CatalogFileError(ex)&&!(ex is FormatException))throw;
        }
        if(selection==null)return;
        bool fish=selection.Contains('1'),smile=selection.Contains('2');
        row.title=fish&&smile?"Фернандо и Верити":fish?"Фернандо":smile?"Верити":"Модели героев";
        row.summary=HeroMixer.Describe(selection)+" · "+row.summary;
    }

    // Verify actual stored bytes, including preloaded prefixes. This check is
    // independent of Studio's ZIP allowlist; ordinary third-party mods are valid.
    static void CatalogCrc(FileStream file,Index index,byte[] buffer){
        long start=file.Position;
        Resource previous=null;
        foreach(var r in index.files.Values.OrderBy(r=>r.offset).ThenBy(r=>r.length)){
            uint crc=r.size==r.length?UInt32.MaxValue:r.preloadCrc;
            if(previous!=null&&r.offset==previous.offset&&r.length==previous.length&&r.preloadCrc==previous.preloadCrc){
                crc=~previous.crc;
            }else if(r.length!=0){
                if(file.Position!=start+r.offset)file.Position=start+r.offset;
                long left=r.length;
                while(left>0){
                    int n=file.Read(buffer,0,(int)Math.Min(buffer.Length,left));
                    Require(n>0,"Файл VPK оборван.");
                    crc=Update(crc,buffer,0,n);left-=n;
                }
            }
            if(~crc!=r.crc)throw new InvalidDataException("Не совпадает CRC ресурса "+Short(r.path)+".");
            previous=r;
        }
    }
    static Index CatalogIndex(string path,InstalledMod row,byte[] buffer){
        Require((File.GetAttributes(path)&FileAttributes.ReparsePoint)==0,"Ссылка на пакет. Переключение недоступно.");
        using(var file=new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.Read,131072,FileOptions.SequentialScan)){
            row.bytes=file.Length;
            row.hash=MenuBackup.Hash(file);file.Position=0;
            var index=new Index(new Input(file),file.Length,false);
            Require(index.files.Count!=0,"В VPK нет ресурсов.");
            if(index.files.Values.Any(f=>f.archive!=32767&&f.length>0)){
                var issues=new List<string>();
                CheckVolumes(index,row.name,part=>{
                    var info=new FileInfo(Path.Combine(Path.GetDirectoryName(path),part));
                    return info.Exists&&(info.Attributes&FileAttributes.ReparsePoint)==0?info.Length:-1;
                },issues);
                row.blocked=issues.FirstOrDefault()??"Многотомный VPK. Переключение одного файла из комплекта недоступно.";
            }else{
                // Read prefix CRCs only once we know there are no external volumes.
                if(index.files.Values.Any(f=>f.size!=f.length)){
                    file.Position=0;
                    index=new Index(new Input(file),file.Length,true);
                }
                // Preserve the readable directory for diagnostics, even if an
                // entry's bytes are damaged. The manager must not move this file.
                try{CatalogCrc(file,index,buffer);}
                catch(InvalidDataException ex){row.blocked=Short(ex.Message);}
            }
            if(row.blocked==null)row.playIssue=ReadPlayIssue(file,index);
            return index;
        }
    }
    static void CatalogOverlap(InstalledMod a,Index left,InstalledMod b,Index right,ref int budget){
        if((!a.enabled&&!b.enabled)||IgnoreCase.Equals(a.name,b.name))return;
        if(left.files.Count>right.files.Count){var swap=left;left=right;right=swap;}
        int changed=0,duplicates=0;
        var examples=new List<string>();
        int limit=Math.Min(4,budget/(a.enabled&&b.enabled?2:1));
        foreach(var r in left.files.Values){
            Resource other;
            if(!right.files.TryGetValue(r.path,out other))continue;
            bool same=Same(r,other);
            if(same)duplicates++;
            else{
                if(changed==0)examples.Clear();
                changed++;
            }
            if(examples.Count<limit&&(!same||changed==0))examples.Add(Short(r.path));
        }
        if(changed+duplicates==0)return;
        string[] paths=examples.ToArray();
        if(b.enabled)a.overlaps.Add(new InstalledOverlap{name=b.name,changed=changed,duplicates=duplicates,paths=paths});
        if(a.enabled)b.overlaps.Add(new InstalledOverlap{name=a.name,changed=changed,duplicates=duplicates,paths=paths});
        budget-=paths.Length*(a.enabled&&b.enabled?2:1);
    }
    internal static List<InstalledMod> InstalledMods(string game,string data){
        var rows=new List<InstalledMod>();
        if(String.IsNullOrWhiteSpace(game))return rows;
        string folder=Path.GetDirectoryName(MenuPack.Slot(game));
        if(!Directory.Exists(folder))return rows;
        var entries=Directory.GetFileSystemEntries(folder);
        var occupied=new HashSet<string>(entries,IgnoreCase);
        var indexes=new Dictionary<InstalledMod,Index>();
        var buffer=new byte[131072];
        int sampleBudget=1100;
        foreach(var path in entries.OrderBy(p=>p,IgnoreCase).ThenBy(p=>p,StringComparer.Ordinal)){
            string name=Path.GetFileName(path);
            bool enabled=!name.EndsWith(InstalledModsManager.Suffix,StringComparison.OrdinalIgnoreCase);
            if(!enabled)name=name.Substring(0,name.Length-InstalledModsManager.Suffix.Length);
            if(!ModName(name))continue;
            var row=new InstalledMod{name=name,enabled=enabled};
            try{
                var flags=File.GetAttributes(path);
                if((flags&FileAttributes.Directory)!=0&&(flags&FileAttributes.ReparsePoint)==0)continue;
                var index=CatalogIndex(path,row,buffer);
                indexes.Add(row,index);
                row.count=index.files.Count;
                row.legacyCounter=HasLegacyCounter(index);
                row.title=CatalogTitle(index);
                row.summary=Categories(index.files.Keys.Select(k=>k.ToLowerInvariant()));
                row.samples=index.files.Keys.Take(Math.Min(15,sampleBudget)).Select(Short).ToArray();
                sampleBudget-=row.samples.Length;
                CatalogOwnership(row,game,data);
                if(row.owner=="studio"&&IgnoreCase.Equals(name,"pak02_dir.vpk"))row.features=CatalogFeatures(index);
                if(row.legacyCounter)row.summary+=" · "+LegacyCounterWarning;
            }catch(Exception ex){
                if(!CatalogFileError(ex))throw;
                row.blocked=ex is InvalidDataException?Short(ex.Message):"Не удалось прочитать VPK. Проверьте права доступа и закройте программы, занявшие файл.";
            }
            if(occupied.Contains(Path.Combine(folder,enabled?name+InstalledModsManager.Suffix:name)))
                row.blocked="Имя назначения уже занято. Сохраните оба файла и разрешите конфликт имён.";
            if(SlotDigits(name)=="90"){
                const string reason="Слот pak90 связан с переводом «Тёмного карнавала». Откройте «Фишки» → «Русский перевод Балагана безумия» → «Проверить состояние».";
                row.blocked=row.blocked==null?reason:row.blocked+" "+reason;
            }
            rows.Add(row);
        }
        var sorted=rows.OrderBy(r=>SlotDigits(r.name).Length).ThenBy(r=>SlotDigits(r.name),StringComparer.Ordinal)
            .ThenBy(r=>r.name,IgnoreCase).ThenByDescending(r=>r.enabled).ThenBy(r=>r.name,StringComparer.Ordinal).ToList();
        // Keep counts for every pair, but bound the total example payload sent to WebView.
        int overlapBudget=1200;
        for(int i=0;i<sorted.Count;i++){
            Index left;
            if(!indexes.TryGetValue(sorted[i],out left))continue;
            for(int j=i+1;j<sorted.Count;j++){
                Index right;
                if(indexes.TryGetValue(sorted[j],out right))
                    CatalogOverlap(sorted[i],left,sorted[j],right,ref overlapBudget);
            }
        }
        return sorted;
    }
}
