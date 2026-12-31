using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Text.RegularExpressions;

// Comparisons inspect indexes only. They never serve as install validation or proof of ownership.
internal static partial class PackInspection {
    static readonly StringComparer IgnoreCase=StringComparer.OrdinalIgnoreCase;
    static readonly Regex SlotName=new Regex(@"^pak[0-9]+(?:_dir)?\.vpk\z",RegexOptions.CultureInvariant|RegexOptions.IgnoreCase);
    static readonly Regex ChunkName=new Regex(@"_[0-9]{3,5}\.vpk\z",RegexOptions.CultureInvariant|RegexOptions.IgnoreCase);
    static bool IsVpk(string path){return path.EndsWith(".vpk",StringComparison.OrdinalIgnoreCase);}
    static string Short(string text){
        return text.Length<=190?text:text.Substring(0,90)+"…"+text.Substring(text.Length-90);
    }
    static string Category(string path){
        if(AnnouncerSounds.IsSound(path)||path.StartsWith("sounds/"))return "Звуки";
        if(path.StartsWith("soundevents/"))return "События звуков";
        if(path.StartsWith(HeroIconPrefix))return "Иконки героев";
        if(path.StartsWith(ItemPrefix))return "Предметы";
        if(path.StartsWith(AbilityPrefix)||path.StartsWith(CheckAbilityAnimations.PersonalPrefix))return "Способности";
        if(path.StartsWith(HeroMovieFolder)||path==PortraitMovie||path==HeroScript)return "Портреты";
        if(path==Layout||path==Movie||path==Widgets||path==LiveScript||LiveMovie.IsMatch(path))return "Лобби";
        if(path.StartsWith("models/"))return "Модели";
        if(path.StartsWith("particles/"))return "Частицы";
        if(path.StartsWith("materials/"))return "Материалы";
        if(path.StartsWith("panorama/layout/hud/")||path.StartsWith("panorama/styles/hud/"))return "HUD";
        foreach(var g in Groups)if(g.Value.Contains(path))return g.Key;
        if(path.StartsWith("panorama/"))return "Интерфейс";
        return "Прочее";
    }
    static string Categories(IEnumerable<string> paths){
        var rows=paths.GroupBy(Category).OrderByDescending(g=>g.Count()).ThenBy(g=>g.Key,StringComparer.Ordinal).ToList();
        return String.Join(", ",rows.Take(5).Select(g=>g.Key+" ("+g.Count()+")"))+(rows.Count>5?"…":"");
    }
    static bool Same(Resource a,Resource b){return a!=null&&a.crc==b.crc&&a.size==b.size;}
    sealed class Hit {
        public string path;
        public bool sameCrc;
    }
    sealed class SlotHits {
        public string name;
        public int changed,duplicates;
        public List<Hit> paths=new List<Hit>();
        public string Summary(){
            string text=name+" — различаются "+changed+", совпадают по CRC и размеру "+duplicates+".";
            var examples=paths.Where(p=>!p.sameCrc).Take(2).Select(p=>Short(p.path));
            return String.Join(Environment.NewLine,new[]{text}.Concat(examples));
        }
    }
    sealed class Comparison {
        public int scanned;
        public List<SlotHits> slots=new List<SlotHits>();
        public List<string> warnings=new List<string>();
        public string target,replacement;
        int budget=600;
        public void CheckOwner(string dest,string data){
            try{
                if(File.Exists(dest)&&(File.GetAttributes(dest)&FileAttributes.ReparsePoint)!=0)target="occupied";
                else target=MenuPack.SlotState(dest,Path.Combine(data,"menu-owned.txt"));
            }catch(Exception e){
                if(!IsFileError(e))throw;
                target="unknown";warnings.Add("Не удалось проверить принадлежность pak02.");
            }
            if(target!="installed")replacement=null;
        }
        public void Replacing(Index old,Dictionary<string,Resource> next){
            var lost=old.files.Keys.Where(p=>!next.ContainsKey(p)).ToList();
            var changed=old.files.Keys.Where(p=>next.ContainsKey(p)&&!Same(next[p],old.files[p])).ToList();
            var added=next.Keys.Where(p=>!old.files.ContainsKey(p)).ToList();
            var details=new List<string>();
            if(lost.Count!=0)details.Add("Из pak02 исчезнут ресурсы прежней сборки — "+lost.Count+". "+Categories(lost)+".");
            if(changed.Count!=0)details.Add("Изменятся ресурсы в pak02 — "+changed.Count+". "+Categories(changed)+".");
            if(added.Count!=0)details.Add("Добавятся ресурсы в pak02 — "+added.Count+". "+Categories(added)+".");
            if(details.Count!=0)replacement=String.Join(Environment.NewLine,details);
        }
        public void Compare(string name,Index other,Dictionary<string,Resource> next){
            scanned++;
            var hit=new SlotHits{name=name};
            // Keep totals exact even for a very large mod. Prioritise different resources in the UI.
            var equal=new List<Hit>();
            int limit=Math.Min(100,budget);
            foreach(var r in other.files.Values){
                Resource now;
                if(!next.TryGetValue(r.path,out now))continue;
                bool same=Same(now,r);
                if(same)hit.duplicates++;else hit.changed++;
                var list=same?equal:hit.paths;
                if(list.Count<limit)list.Add(new Hit{path=Short(r.path),sameCrc=same});
            }
            if(hit.changed+hit.duplicates==0)return;
            hit.paths.AddRange(equal.Take(limit-hit.paths.Count));budget-=hit.paths.Count;
            slots.Add(hit);
        }
        public string InstallWarning(){
            var lines=new List<string>();
            if(replacement!=null)lines.Add(replacement);
            var conflicts=slots.Where(s=>s.changed>0).ToArray();
            if(conflicts.Length>0){
                lines.Add("У других пакетов есть ресурсы с тем же путём и другим содержимым. Результат зависит от порядка загрузки.");
                lines.AddRange(conflicts.Take(3).Select(s=>s.Summary()));
                if(conflicts.Length>3)lines.Add("Ещё пакетов с пересечениями — "+(conflicts.Length-3)+".");
            }
            lines.AddRange(warnings.Take(2));
            if(warnings.Count>2)lines.Add("Других предупреждений — "+(warnings.Count-2)+".");
            return lines.Count==0?null:String.Join(Environment.NewLine,lines);
        }
    }

    // Only check lengths of external volumes. Do not follow links or read their contents.
    static void CheckVolumes(Index index,string name,Func<string,long> length,List<string> warnings){
        var volumes=index.files.Values.Where(r=>r.archive!=32767&&r.length>0).GroupBy(r=>r.archive);
        string stem=Regex.Replace(name,@"(?:_dir)?\.vpk\z","",RegexOptions.IgnoreCase|RegexOptions.CultureInvariant);
        int missing=0;string example=null;
        foreach(var volume in volumes){
            string part=stem+"_"+volume.Key.ToString("000",CultureInfo.InvariantCulture)+".vpk";
            if(length(part)>=volume.Max(r=>(long)r.offset+r.length))continue;
            if(missing++==0)example=part;
        }
        if(missing>0)warnings.Add(Short(name)+" — отсутствует или неполон внешний том "+Short(example)+
            (missing==1?".":" и ещё "+(missing-1)+".")+" Сравнены только записи каталога.");
    }
    static Index ReadIndex(string path,List<string> warnings,bool checkPlay=false){
        Require((File.GetAttributes(path)&FileAttributes.ReparsePoint)==0,"Ссылка пропущена.");
        using(var file=new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.Read,4096,FileOptions.SequentialScan)){
            var index=new Index(new Input(file),file.Length,false);
            if(checkPlay){
                string issue=ReadPlayIssue(file,index);
                if(issue!=null)warnings.Add(PanelWarning(issue));
            }
            if(warnings!=null)CheckVolumes(index,Path.GetFileName(path),part=>{
                var info=new FileInfo(Path.Combine(Path.GetDirectoryName(path),part));
                return info.Exists&&(info.Attributes&FileAttributes.ReparsePoint)==0?info.Length:-1;
            },warnings);
            return index;
        }
    }
    static Comparison Scan(string dest,Dictionary<string,Resource> next,bool replacing,string source,bool pathsOnly=false){
        var result=new Comparison();
        dest=Path.GetFullPath(dest);
        if(source!=null)source=Path.GetFullPath(source);
        string folder=Path.GetDirectoryName(dest);
        try{
            foreach(string path in Directory.GetFiles(folder,"*.vpk").OrderBy(p=>p,IgnoreCase)){
                string name=Path.GetFileName(path);
                if(!SlotName.IsMatch(name)||IgnoreCase.Equals(name,"pak01_dir.vpk")||IgnoreCase.Equals(name,"pak01.vpk")||
                   IgnoreCase.Equals(path,source))continue;
                try{
                    var other=ReadIndex(path,pathsOnly?null:result.warnings);
                    if(replacing&&IgnoreCase.Equals(path,dest))result.Replacing(other,next);
                    else result.Compare(name,other,next);
                }catch(Exception ex){
                    if(!IsFileError(ex))throw;
                    result.warnings.Add(name+" — каталог не проверен. "+(ex is InvalidDataException?Short(ex.Message):"Нет доступа к файлу."));
                }
            }
        }catch(Exception ex){if(!IsFileError(ex))throw;result.warnings.Add("Каталог дополнительных пакетов недоступен.");}
        return result;
    }
    internal static string MixerWarningForFile(string dest,string stage){
        // The freshly built VPK has an index. Match content as well as paths,
        // and keep incomplete-volume warnings even when no conflict was found.
        var index=ReadIndex(stage,new List<string>());
        return Scan(dest,index.files,false,dest).InstallWarning();
    }
    internal static string MixerWarning(string dest,IEnumerable<string> paths){
        var files=new Dictionary<string,Resource>(IgnoreCase);
        foreach(var path in paths)files[path.Replace('\\','/')]=null;
        var overlaps=Scan(dest,files,false,dest,true).slots;
        if(overlaps.Count==0)return null;
        return "Общие пути с другими пакетами в dota_russian. Сравнивались только имена ресурсов."+
            Environment.NewLine+String.Join(Environment.NewLine,overlaps.Take(5).Select(s=>s.name+" — "+s.changed+
                (s.paths.Count==0?"":" ("+s.paths[0].path+")")))+(overlaps.Count>5?Environment.NewLine+"Ещё пакетов — "+(overlaps.Count-5)+".":"");
    }

    // The inspector may show the directory of a foreign mod. It never gives that
    // mod to WithValidatedEntry, including on a failed Studio composition check.
    internal static object Inspect(string source,string game,string assets,string data){
        source=Path.GetFullPath(source);
        var warnings=new List<string>();
        var files=new Dictionary<string,Resource>(IgnoreCase);
        var names=new List<string>();
        string problem=null;
        if(IsVpk(source)){
            var index=ReadIndex(source,warnings,true);
            files=index.files;
            names.Add(Path.GetFileName(source));
        }else{
            using(var file=new FileStream(source,FileMode.Open,FileAccess.Read,FileShare.Read))
            using(var zip=new ZipArchive(file,ZipArchiveMode.Read)){
                var packages=new Dictionary<string,ZipArchiveEntry>(IgnoreCase);
                foreach(var entry in zip.Entries.Where(e=>IsVpk(e.FullName))){
                    string path=entry.FullName.Replace('\\','/');
                    Require(!packages.ContainsKey(path),"В архиве повторяется путь VPK.");
                    packages.Add(path,entry);
                }
                Require(packages.Count>0,"В архиве нет VPK.");
                if(packages.Count==1&&zip.GetEntry(EntryName)!=null){
                    try{return AnalyzeStudio(source,game,assets,data);}
                    catch(InvalidDataException ex){problem=Short(ex.Message);}
                }
                int duplicates=0;
                long totalNames=0;
                foreach(var pair in packages){
                    string path=pair.Key;
                    if(ChunkName.IsMatch(path)&&(packages.ContainsKey(ChunkName.Replace(path,"_dir.vpk"))||
                       packages.ContainsKey(ChunkName.Replace(path,".vpk"))))continue;
                    Require(names.Count<32,"В ZIP больше 32 каталогов VPK. Выберите пакет отдельно.");
                    names.Add(Short(path));
                    using(var input=pair.Value.Open()){
                        var index=new Index(new Input(input),pair.Value.Length,false);
                        CheckVolumes(index,path,part=>packages.ContainsKey(part)?packages[part].Length:-1,warnings);
                        foreach(var r in index.files.Values){
                            totalNames+=r.path.Length;
                            Require(totalNames<=32L*1024*1024&&files.Count<200000,"В архиве слишком много ресурсов. Выберите один VPK.");
                            Resource previous;
                            if(files.TryGetValue(r.path,out previous)){
                                // Ambiguous paths must not be reported as identical to an installed mod.
                                if(previous==null||!Same(previous,r)){files[r.path]=null;duplicates++;}
                            }else files.Add(r.path,r);
                        }
                    }
                }
                if(duplicates>0)warnings.Add("В VPK внутри архива есть разные версии ресурсов с одинаковым путём. Повторов — "+duplicates+".");
            }
        }
        Require(files.Count>0,"В каталоге VPK нет ресурсов.");
        var comparison=game==null?new Comparison():Scan(MenuPack.Slot(game),files,false,source);
        warnings.AddRange(comparison.warnings);
        return new {type="packInspection",state=problem==null?"ok":"rejected",file=Path.GetFileName(source),count=files.Count,readOnly=true,
            problem=problem,packages=names,modules=new[]{Categories(files.Keys)},compared=game!=null,
            scanned=comparison.scanned,slots=comparison.slots,warnings=warnings};
    }
}
