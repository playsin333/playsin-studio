using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Windows.Forms;

internal sealed partial class Studio {
    // Enum values confirmed against CS2 1.42.0.2. No display, monitor,
    // power, registry or driver changes are made from this panel.
    static readonly Dictionary<string,int[]> VideoKeys=new Dictionary<string,int[]>{
        {"mat_vsync",new[]{0,1}},{"msaa_samples",new[]{0,2,4,8}},
        {"r_csgo_cmaa_enable",new[]{0,1}},{"videocfg_shadow_quality",new[]{0,1,2,3}},
        {"videocfg_dynamic_shadows",new[]{0,1}},{"videocfg_texture_detail",new[]{0,1,2}},
        {"r_texturefilteringquality",new[]{0,1,2,3,4,5}},{"shaderquality",new[]{0,1}},
        {"videocfg_particle_detail",new[]{0,1,2,3}},{"videocfg_ao_detail",new[]{0,2,3}},
        {"videocfg_hdr_detail",new[]{-1,3}},{"videocfg_fsr_detail",new[]{0,1,2,3,4}},
        {"videocfg_parallax_detail",new[]{0,1}}
    };
    static string CsDigest(byte[] bytes){
        using(var hash=SHA256.Create())return BitConverter.ToString(hash.ComputeHash(bytes)).Replace("-","").ToLowerInvariant();
    }
    static string CsDigest(string text){return CsDigest(Encoding.UTF8.GetBytes(text));}
    static string SteamDirectory(){
        try{
            var steam=Microsoft.Win32.Registry.GetValue(@"HKEY_CURRENT_USER\Software\Valve\Steam","SteamPath",null) as string;
            if(!String.IsNullOrWhiteSpace(steam) && Path.IsPathRooted(steam) && Directory.Exists(steam))return Path.GetFullPath(steam);
        }catch(Exception e){System.Diagnostics.Debug.WriteLine(e.GetType().Name);}
        return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),"Steam");
    }
    static string CsGameDirectory(){
        string root=SteamDirectory();
        var libs=new List<string>{root};
        try{
            string cfg=Path.Combine(root,"steamapps","libraryfolders.vdf");
            if(File.Exists(cfg))foreach(Match m in Regex.Matches(File.ReadAllText(cfg),"\"path\"\\s+\"([^\"]+)\"")){
                string lib=m.Groups[1].Value.Replace(@"\\",@"\");
                if(Regex.IsMatch(lib,@"^[A-Za-z]:[\\/]"))libs.Add(lib);
            }
            foreach(string lib in libs.Distinct(StringComparer.OrdinalIgnoreCase)){
                var game=Path.GetFullPath(Path.Combine(lib,@"steamapps\common\Counter-Strike Global Offensive\game"));
                if(File.Exists(Path.Combine(game,@"bin\win64\cs2.exe")) && File.Exists(Path.Combine(game,@"csgo\gameinfo.gi")))return game;
            }
        }catch(Exception e){System.Diagnostics.Debug.WriteLine(e.GetType().Name);}
        return null;
    }
    static string LatestCfgPath(){
        var users=Path.Combine(SteamDirectory(),"userdata");
        if(!Directory.Exists(users))return "";
        return Directory.EnumerateDirectories(users).Select(dir=>Path.Combine(dir,@"730\local\cfg"))
           .Where(dir=>File.Exists(Path.Combine(dir,"cs2_machine_convars.vcfg")))
           .OrderByDescending(dir=>File.GetLastWriteTimeUtc(Path.Combine(dir,"cs2_machine_convars.vcfg"))).FirstOrDefault()??"";
    }
    string VideoPath(){
        if(testReport!=null)return Path.Combine(data,"fake-cfg","cs2_video.txt");
        var folder=LatestCfgPath();
        if(folder.Length==0)return "";
        return Path.Combine(folder,"cs2_video.txt");
    }
    string VideoBackup(string path){
        return Path.Combine(CsData,"video-"+CsDigest(path).Substring(0,20)+".json");
    }
    static readonly Regex VideoRow=new Regex(@"(?m)^([ \t]*""setting\.([a-z0-9_]+)""[ \t]+"")(-?[0-9]+)(""[ \t]*\r?$)",RegexOptions.CultureInvariant);
    static Dictionary<string,int> ReadVideo(string text){
        var result=new Dictionary<string,int>();
        foreach(Match m in VideoRow.Matches(text)){
            var k=m.Groups[2].Value;
            if(!VideoKeys.ContainsKey(k)&&!new[]{"defaultres","defaultresheight","refreshrate_numerator","refreshrate_denominator","fullscreen"}.Contains(k))continue;
            int value;
            if(!int.TryParse(m.Groups[3].Value,out value))continue;
            if(result.ContainsKey(k))throw new IOException("Повторяющийся параметр cs2_video.txt. Изменения остановлены.");
            result[k]=value;
        }
        return result;
    }
    static readonly UTF8Encoding StrictUTF8=new UTF8Encoding(false,true);
    sealed class VideoChange {
        public Dictionary<string,int> before{get;set;}
        public Dictionary<string,int> after{get;set;}
        public string profile{get;set;}
        public string sourceHash{get;set;}
    }
    VideoChange LastVideo(string path){
        var record=VideoBackup(path);
        if(!File.Exists(record))return null;
        var change=csSerializer.Deserialize<VideoChange>(File.ReadAllText(record));
        if(change==null||change.profile!=CsDigest(path)||change.before==null||change.after==null||
                change.before.Count!=change.after.Count||change.before.Any(k=>!VideoKeys.ContainsKey(k.Key)||
                !VideoKeys[k.Key].Contains(k.Value)||!change.after.ContainsKey(k.Key)||!VideoKeys[k.Key].Contains(change.after[k.Key])))
            throw new IOException("Не удалось проверить резервную запись видео. Настройки не изменены.");
        return change;
    }
    object VideoStatus(){
        var file=VideoPath();
        if(!File.Exists(file) || new FileInfo(file).Length>65536)return new {available=false};
        var bytes=File.ReadAllBytes(file);
        var settings=ReadVideo(StrictUTF8.GetString(bytes));
        var rec=LastVideo(file);
        bool has=rec!=null&&rec.after.Count>0;
        bool undo=has&&rec.after.All(k=>settings.ContainsKey(k.Key)&&settings[k.Key]==k.Value);
        bool already=has&&rec.before.All(k=>settings.ContainsKey(k.Key)&&settings[k.Key]==k.Value);
        return new{available=true,values=settings,token=CsDigest(file+CsDigest(bytes)),undo,conflict=has&&!undo&&!already};
    }
    static void WriteStudioFile(string target,byte[] content,bool replace){
        string tmp=target+"."+Guid.NewGuid().ToString("N")+".tmp";
        try{
            using(var f=new FileStream(tmp,FileMode.CreateNew,FileAccess.Write,FileShare.None)){
                f.Write(content,0,content.Length);f.Flush(true);
            }
            if(!File.ReadAllBytes(tmp).SequenceEqual(content))throw new IOException("Ошибка записи копии.");
            if(replace && File.Exists(target))File.Replace(tmp,target,null);else File.Move(tmp,target);
        }finally{if(File.Exists(tmp))File.Delete(tmp);}
    }
    void RequireClosed(){
        if(testReport!=null)return;
        foreach(var p in Process.GetProcessesByName("cs2")){
            p.Dispose();throw new IOException("Для сохранения закрой CS2.");
        }
    }
    object ChangeVideo(bool undo,Dictionary<string,object> payload){
        RequireClosed();
        var file=VideoPath();
        if(!File.Exists(file)||new FileInfo(file).Length>65536||(File.GetAttributes(file)&FileAttributes.ReparsePoint)!=0)
            throw new IOException("Не найден обычный файл cs2_video.txt.");
        var bytes=File.ReadAllBytes(file);
        var source=StrictUTF8.GetString(bytes);
        var current=ReadVideo(source);
        if(!payload.ContainsKey("token") || !string.Equals(payload["token"] as string,CsDigest(file+CsDigest(bytes))))
            throw new IOException("Видеонастройки изменились. Обнови данные из CS2.");
        var old=LastVideo(file);
        var requested=new Dictionary<string,int>();
        if(undo){
            if(old==null||!old.after.All(pair=>current.ContainsKey(pair.Key)&&current[pair.Key]==pair.Value))
                throw new IOException("Параметры изменились после записи Studio. Откат не выполнен.");
            requested=old.before;
        }else{
            foreach(var pair in (Dictionary<string,object>)payload["values"]){
                int v;
                if(!VideoKeys.ContainsKey(pair.Key)||!int.TryParse(Convert.ToString(pair.Value,CultureInfo.InvariantCulture),out v)||
                    !VideoKeys[pair.Key].Contains(v)||!current.ContainsKey(pair.Key)||!VideoKeys[pair.Key].Contains(current[pair.Key]))
                    throw new IOException("Параметр недоступен в текущей конфигурации.");
                if(current[pair.Key]!=v)requested[pair.Key]=v;
            }
        }
        if(requested.Count==0)return VideoStatus();
        var updated=VideoRow.Replace(source,m=>{
            int v;
            return requested.TryGetValue(m.Groups[2].Value,out v)?m.Groups[1].Value+v.ToString(CultureInfo.InvariantCulture)+m.Groups[4].Value:m.Value;
        });
        var parsed=ReadVideo(updated);
        if(requested.Any(k=>parsed[k.Key]!=k.Value)||current.Any(k=>!requested.ContainsKey(k.Key)&&parsed[k.Key]!=k.Value))
            throw new IOException("Ошибка сверки настроек.");
        if(parsed.ContainsKey("msaa_samples")&&parsed.ContainsKey("r_csgo_cmaa_enable")&&parsed["msaa_samples"]!=0&&parsed["r_csgo_cmaa_enable"]!=0)
            throw new IOException("Выбери один режим сглаживания.");
        var intro=undo?"Вернуть последние изменения видео?":"Сохранить параметры видео в последнем профиле CS2?";
        var changes=string.Join("\n",requested.Select(pair=>pair.Key+"    "+current[pair.Key]+" → "+pair.Value));
        if(testReport==null && MessageBox.Show(this,intro+"\n\n"+file+"\n\n"+changes+"\n\nРазрешение и частота монитора сохранятся. Копия файла останется в профиле Studio.",
            WindowTitle,MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)!=DialogResult.Yes)return null;
        RequireClosed();
        if(VideoPath()!=file||!File.ReadAllBytes(file).SequenceEqual(bytes))throw new IOException("Профиль обновился. Изменения остановлены.");
        var backupDir=Path.Combine(CsData,"video-backups");Directory.CreateDirectory(backupDir);
        var full=Path.Combine(backupDir,CsDigest(bytes)+".txt");
        if(!File.Exists(full))WriteStudioFile(full,bytes,false);
        if(!File.ReadAllBytes(full).SequenceEqual(bytes))throw new IOException("Ошибка проверки исходного файла.");
        string record=VideoBackup(file);
        var latest=new VideoChange{profile=CsDigest(file),sourceHash=CsDigest(bytes),before=requested.ToDictionary(p=>p.Key,p=>current[p.Key]),after=requested};
        var changeBytes=Encoding.UTF8.GetBytes(csSerializer.Serialize(latest));
        byte[] previous=File.Exists(record)?File.ReadAllBytes(record):null;
        if(!undo)WriteStudioFile(record,changeBytes,true);
        try{
            RequireClosed();
            if(!File.ReadAllBytes(file).SequenceEqual(bytes))throw new IOException("Файл изменился. Обнови данные.");
            WriteStudioFile(file,StrictUTF8.GetBytes(updated),true);
        }catch{
            if(!undo){
                if(previous!=null)WriteStudioFile(record,previous,true);else if(File.Exists(record))File.Delete(record);
            }
            throw;
        }
        if(undo && File.Exists(record))File.Delete(record);
        if(!File.ReadAllBytes(file).SequenceEqual(StrictUTF8.GetBytes(updated)))throw new IOException("После записи файл изменился. Копия есть в профиле Studio.");
        return VideoStatus();
    }

    object InstallCsConfig(Dictionary<string,object> values){
        string cfg=CsConfig(values);
        string selected;
        var loaded=CsValues(out selected);
        var restore=values.Keys.Where(k=>loaded.ContainsKey(k)).ToDictionary(k=>k,k=>loaded[k]);
        string original=restore.Count>0?CsConfig(restore):"";
        var stem="playsin_"+CsDigest(cfg+"|"+original).Substring(0,10);
        string game=CsGameDirectory();
        var folder=testReport!=null ? Path.Combine(data,"fake-cfg") : game==null ? null : Path.Combine(game,"csgo","cfg");
        if(!Directory.Exists(folder))throw new IOException("Папка cfg игры не найдена. Используй «Сохранить CFG».");
        if(testReport==null && MessageBox.Show(this,"Сохранить отдельный "+stem+".cfg в папке CS2 и скопировать команду запуска в буфер?\n\n"+
            "Команд в профиле — "+values.Count+". Исходных значений для отката — "+restore.Count+".\n\nСвой autoexec.cfg и клавиши останутся без изменений.",
            WindowTitle,MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)!=DialogResult.Yes)return null;
        var files=new Dictionary<string,string>{{stem,cfg}};
        if(original.Length>0)files.Add(stem+"_undo",original);
        foreach(var pair in files){
            var path=Path.Combine(folder,pair.Key+".cfg");
            if(File.Exists(path)&&!File.ReadAllBytes(path).SequenceEqual(Encoding.ASCII.GetBytes(pair.Value)))
                throw new IOException("В папке уже есть другой файл с таким именем. Используй «Сохранить CFG».");
        }
        foreach(var pair in files){
            var path=Path.Combine(folder,pair.Key+".cfg");
            if(!File.Exists(path))WriteStudioFile(path,Encoding.ASCII.GetBytes(pair.Value),false);
        }
        if(testReport==null)Clipboard.SetText("exec "+stem);
        return new{cmd="exec "+stem,undo=original.Length>0?"exec "+stem+"_undo":"",count=values.Count,known=restore.Count};
    }
}
