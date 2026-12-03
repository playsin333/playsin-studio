using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

internal static class StudioUpdates {
    const string Api = "https://api.github.com/repos/playsin333/playsin-studio/releases/latest";
    const string Downloads = "https://github.com/playsin333/playsin-studio/releases/download/";
    const string Executable = "PlaysinStudio.exe";
    const long MaxDownload = 256L * 1024 * 1024;
    internal sealed class Asset {
        public string name {get;set;} public string state {get;set;} public string digest {get;set;}
        public string browser_download_url {get;set;} public long size {get;set;}
    }
    internal sealed class Release {
        public string tag_name {get;set;} public bool draft {get;set;} public bool prerelease {get;set;}
        public Asset[] assets {get;set;}
        public Version Version {
            get {
                Version v;
                if(draft||prerelease||!Regex.IsMatch(tag_name??"", @"^v[0-9]+\.[0-9]+\.[0-9]+$")||!Version.TryParse(tag_name.Substring(1),out v))
                    throw new InvalidDataException("Версия официального релиза не распознана.");
                return v;
            }
        }
        public Asset WindowsPackage() {
            string name="Playsin-Studio-"+Version+"-win-x64.zip";
            var asset=Array.Find(assets??new Asset[0], a=>a!=null && a.name==name && a.state=="uploaded");
            if(asset==null||asset.browser_download_url!=Downloads+tag_name+"/"+name||asset.size<=0||asset.size>MaxDownload||
               !Regex.IsMatch(asset.digest??"", @"^sha256:[0-9a-fA-F]{64}$"))
                throw new InvalidDataException("В релизе отсутствует проверяемый пакет Windows x64.");
            return asset;
        }
    }
    internal static async Task<Release> Latest(HttpClient client) {
        using(var response=await client.GetAsync(Api).ConfigureAwait(false)){
            response.EnsureSuccessStatusCode();
            return new JavaScriptSerializer().Deserialize<Release>(await response.Content.ReadAsStringAsync().ConfigureAwait(false));
        }
    }
    internal static async Task<string> Download(HttpClient client,Release release,string data,IProgress<int> progress,CancellationToken cancel) {
        Asset asset=release.WindowsPackage();
        string root=Path.Combine(data,"Updates"),id=Guid.NewGuid().ToString("N");
        Directory.CreateDirectory(root);
        string file=Path.Combine(root,id+".zip"),stage=Path.Combine(root,id);
        bool complete=false;
        try {
            using(var response=await client.GetAsync(asset.browser_download_url,HttpCompletionOption.ResponseHeadersRead,cancel).ConfigureAwait(false)){
                response.EnsureSuccessStatusCode();
                using(var input=await response.Content.ReadAsStreamAsync().ConfigureAwait(false))
                using(var output=new FileStream(file,FileMode.CreateNew,FileAccess.Write,FileShare.None,81920,true))
                using(var hash=SHA256.Create()){
                    byte[] buffer=new byte[81920];long received=0;int count,last=-1;
                    while((count=await input.ReadAsync(buffer,0,buffer.Length,cancel).ConfigureAwait(false))>0){
                        received+=count;
                        if(received>asset.size)throw new InvalidDataException("Размер обновления не совпадает с релизом.");
                        hash.TransformBlock(buffer,0,count,buffer,0);
                        await output.WriteAsync(buffer,0,count,cancel).ConfigureAwait(false);
                        int percent=(int)(100*received/asset.size);
                        if(percent!=last){if(progress!=null)progress.Report(percent);last=percent;}
                    }
                    hash.TransformFinalBlock(new byte[0],0,0);
                    if(received!=asset.size||!String.Equals("sha256:"+BitConverter.ToString(hash.Hash).Replace("-",""),asset.digest,StringComparison.OrdinalIgnoreCase))
                        throw new InvalidDataException("Не совпала контрольная сумма обновления. Попробуйте ещё раз.");
                }
            }
            await Task.Run(()=>Extract(file,stage,release.Version,cancel),cancel).ConfigureAwait(false);
            complete=true;
            return Path.Combine(stage,Executable);
        } finally {
            if(File.Exists(file))File.Delete(file);
            if(!complete&&Directory.Exists(stage))Directory.Delete(stage,true);
        }
    }
    static void Extract(string file,string stage,Version version,CancellationToken cancel) {
        string prefix=Path.GetFullPath(stage)+Path.DirectorySeparatorChar;
        Directory.CreateDirectory(stage);
        using(var zip=ZipFile.OpenRead(file)){
            long total=0;
            if(zip.Entries.Count>25000)throw new InvalidDataException("Слишком много файлов в обновлении.");
            foreach(var entry in zip.Entries){
                cancel.ThrowIfCancellationRequested();
                string name=entry.FullName.Replace('\\','/');
                if(name.EndsWith("/"))name=name.Substring(0,name.Length-1);
                foreach(var component in name.Split('/'))
                    if(component.Length==0||component.EndsWith(".")||component.EndsWith(" ")||component.IndexOfAny(Path.GetInvalidFileNameChars())>=0)
                        throw new InvalidDataException("Недопустимый путь в ZIP обновления.");
                string dest=Path.GetFullPath(Path.Combine(stage,name));
                if(!dest.StartsWith(prefix,StringComparison.OrdinalIgnoreCase)||entry.Length>512L*1024*1024-total)
                    throw new InvalidDataException("Недопустимое содержимое ZIP обновления.");
                total+=entry.Length;
                if(entry.Name.Length==0){Directory.CreateDirectory(dest);continue;}
                Directory.CreateDirectory(Path.GetDirectoryName(dest));
                entry.ExtractToFile(dest);
            }
        }
        foreach(string name in new[]{Executable,"Microsoft.Web.WebView2.Core.dll","Microsoft.Web.WebView2.WinForms.dll","WebView2Loader.dll","www/customize.html"})
            if(!File.Exists(Path.Combine(stage,name)))throw new InvalidDataException("В обновлении отсутствует "+name+".");
        if(BinaryVersion(Path.Combine(stage,Executable))!=version)
            throw new InvalidDataException("Версия программы в ZIP отличается от версии релиза.");
    }
    static Version BinaryVersion(string path) {
        var v=AssemblyName.GetAssemblyName(path).Version;
        return new Version(v.Major,v.Minor,v.Build);
    }
    static string Pointer(string data){return Path.Combine(data,"Updates","current.txt");}
    internal static string Installed(string data,Version current) {
        try {
            string pointer=Pointer(data);
            if(!File.Exists(pointer))return null;
            string[] lines=File.ReadAllLines(pointer);
            Version v;Guid id;
            if(lines.Length!=2||!Version.TryParse(lines[0],out v)||v<=current||!Guid.TryParseExact(lines[1],"N",out id))return null;
            string exe=Path.Combine(Path.GetDirectoryName(pointer),id.ToString("N"),Executable);
            return File.Exists(exe)&&BinaryVersion(exe)==v?exe:null;
        }catch(IOException){return null;}catch(BadImageFormatException){return null;}catch(UnauthorizedAccessException){return null;}
    }
    internal static void Activate(string data,string exe,Version current) {
        var folder=new DirectoryInfo(Path.GetDirectoryName(Path.GetFullPath(exe)));
        Guid id;
        if(!Guid.TryParseExact(folder.Name,"N",out id)||folder.Parent==null||
           !String.Equals(folder.Parent.FullName,Path.GetDirectoryName(Pointer(data)),StringComparison.OrdinalIgnoreCase))
            throw new IOException("Не найдена папка установленного обновления.");
        if(Installed(data,current)==null)MenuBackup.WriteAtomic(Pointer(data),new[]{current.ToString(),folder.Name});
    }
    internal static void Launch(string exe,string args) {
        using(var child=Process.Start(new ProcessStartInfo(exe,args){UseShellExecute=false,WorkingDirectory=Path.GetDirectoryName(exe)}))
            if(child==null)throw new IOException("Не удалось запустить новую версию Studio.");
    }
}
