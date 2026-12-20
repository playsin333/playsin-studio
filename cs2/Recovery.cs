using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;

internal sealed partial class Studio {
    // A restore point is a typed copy of the supported numeric settings, never executable text.
    // The full content digest is checked again right before loading. The account ID stays local.
    sealed class CsSnapshot {
        public int format{get;set;}
        public string profile{get;set;}
        public long utc{get;set;}
        public Dictionary<string,object> cfg{get;set;}
        public Dictionary<string,int> video{get;set;}
    }
    string Copies {get{return Path.Combine(CsData,"copies");}}
    string ProfileTag(){return CsDigest(VideoPath());}
    static Dictionary<string,int> SnapshotVideo(string file){
        if(!File.Exists(file) || new FileInfo(file).Length>65536)return new Dictionary<string,int>();
        var source=ReadVideo(StrictUTF8.GetString(File.ReadAllBytes(file)));
        return source.Where(p=>VideoKeys.ContainsKey(p.Key)&&VideoKeys[p.Key].Contains(p.Value))
                     .ToDictionary(p=>p.Key,p=>p.Value);
    }
    CsSnapshot ReadCopy(string key){
        if(key==null||!Regex.IsMatch(key,@"\A[0-9a-f]{64}\z"))throw new IOException("Неизвестная копия.");
        string file=Path.Combine(Copies,key+".json");
        if(!File.Exists(file)||new FileInfo(file).Length>65536||(File.GetAttributes(file)&FileAttributes.ReparsePoint)!=0)
            throw new IOException("Копия настроек недоступна.");
        var bytes=File.ReadAllBytes(file);
        if(CsDigest(bytes)!=key)throw new IOException("Содержимое копии изменилось.");
        var result=new JavaScriptSerializer().Deserialize<CsSnapshot>(StrictUTF8.GetString(bytes));
        if(result==null || result.format!=1 || result.cfg==null||result.video==null||result.profile==null||
                result.utc<=0||result.utc>DateTime.MaxValue.Ticks||
                result.video.Any(p=>!VideoKeys.ContainsKey(p.Key)||!VideoKeys[p.Key].Contains(p.Value)))
            throw new IOException("Неизвестный формат копии.");
        CsConfig(result.cfg);
        return result;
    }
    object CopyList(){
        var rows=new List<object>();
        var skipped=0;
        var tag=ProfileTag();
        if(Directory.Exists(Copies))foreach(string file in Directory.EnumerateFiles(Copies,"*.json").OrderByDescending(File.GetLastWriteTimeUtc)){
            string key=Path.GetFileNameWithoutExtension(file);
            try{
                var saved=ReadCopy(key);
                if(tag!=saved.profile)continue;
                rows.Add(new{key,stamp=new DateTime(saved.utc,DateTimeKind.Utc).ToLocalTime().ToString("dd.MM.yyyy  HH:mm:ss",CultureInfo.InvariantCulture),
                    count=saved.cfg.Count,graphics=saved.video.Count});
            }catch(Exception e){
                if(!(e is IOException||e is ArgumentException||e is FormatException||e is OverflowException||
                     e is InvalidOperationException||e is UnauthorizedAccessException||e is InvalidDataException))throw;
                skipped++;
            }
        }
        string map;
        return new{rows,skipped,detected=CsValues(out map).Count};
    }
    object CreateCopy(){
        string tag=ProfileTag(),map;
        var cfg=CsValues(out map);
        if(cfg.Count==0)throw new IOException("В профиле CS2 пока нет доступных значений для копии.");
        var entry=new CsSnapshot{format=1,profile=tag,utc=DateTime.UtcNow.Ticks,cfg=cfg,video=SnapshotVideo(VideoPath())};
        if(tag!=ProfileTag())throw new IOException("Активный профиль изменился. Обнови проверку.");
        var bytes=Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(entry));
        var key=CsDigest(bytes);
        Directory.CreateDirectory(Copies);
        WriteStudioFile(Path.Combine(Copies,key+".json"),bytes,false);
        ReadCopy(key);
        return CopyList();
    }
    object InspectCopy(string key){
        var copy=ReadCopy(key);
        if(copy.profile!=ProfileTag())throw new IOException("Открой тот профиль CS2, в котором сделана копия.");
        var video=SnapshotVideo(VideoPath());
        string ignored;
        var values=CsValues(out ignored);
        var changed=new List<object>();
        foreach(var p in copy.cfg.OrderBy(p=>p.Key)){
            object n;
            if(!values.TryGetValue(p.Key,out n)||Convert.ToDecimal(n,CultureInfo.InvariantCulture)!=Convert.ToDecimal(p.Value,CultureInfo.InvariantCulture))
                changed.Add(new{name=p.Key,current=n,saved=p.Value});
        }
        var graphics=copy.video.Where(p=>video.ContainsKey(p.Key)&&video[p.Key]!=p.Value)
            .Select(p=>new{name=p.Key,current=video[p.Key],saved=p.Value}).ToList();
        return new{cfg=copy.cfg,changes=changed.Count,changed,graphics=graphics.Count,videoDiff=graphics,
            count=copy.video.Count,absent=copy.video.Keys.Count(keyName=>!video.ContainsKey(keyName))};
    }
    object RestoreCopyVideo(Dictionary<string,object> input){
        var item=ReadCopy(input["key"] as string);
        if(item.profile!=ProfileTag())throw new IOException("Профиль CS2 изменился. Вернись в нужный профиль перед откатом.");
        var request=new Dictionary<string,object>{
          {"values",item.video.ToDictionary(p=>p.Key,p=>(object)p.Value)},{"token",input["token"]}};
        return ChangeVideo(false,request);
    }
}
