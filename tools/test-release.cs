// Run the previous public updater against a local ZIP. Never launch either app.
using System;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Security.Cryptography;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

internal static class ReleaseTest {
    sealed class LocalFile : HttpMessageHandler {
        readonly string url, file;
        internal LocalFile(string expected, string path) { url=expected;file=path; }
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request,CancellationToken cancel){
            if(request.RequestUri.AbsoluteUri!=url || request.Method!=HttpMethod.Get)
                throw new InvalidDataException("Unexpected release URL or method");
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK){
                Content=new StreamContent(File.OpenRead(file))
            });
        }
    }
    static string Hash(string file){
        using(var input=File.OpenRead(file))
        using(var sha=SHA256.Create())
            return BitConverter.ToString(sha.ComputeHash(input)).Replace("-","").ToLowerInvariant();
    }
    static Version VersionOf(string file){
        var v=AssemblyName.GetAssemblyName(file).Version;
        return new Version(v.Major,v.Minor,v.Build);
    }
    static object Invoke(Type owner,string name,params object[] args){
        return owner.GetMethod(name,BindingFlags.Static|BindingFlags.NonPublic).Invoke(null,args);
    }
    static void Check(bool success,string error){if(!success)throw new InvalidDataException(error);}
    public static void Main(string[] args){
        var previous=Path.GetFullPath(args[0]);
        var file=new FileInfo(args[1]);
        var data=Path.GetFullPath(args[2]);
        var prior=VersionOf(previous);
        var updater=Assembly.LoadFrom(previous).GetType("StudioUpdates",true);
        var releaseType=updater.GetNestedType("Release",BindingFlags.NonPublic);
        var version=Version.Parse(file.Name.Substring("Playsin-Studio-".Length,
            file.Name.Length-"Playsin-Studio--win-x64.zip".Length));
        var tag="v"+version;
        Check(version>prior,"New version expected");
        Check(file.Name=="Playsin-Studio-"+version+"-win-x64.zip","Unexpected asset name");
        Check(Directory.GetFileSystemEntries(data).Length==0,"Test profile is not empty");
        string[] retained={"menu-owned.txt","WebView2/editor-data.bin","ModProfiles/sample.json","HeroMixer/choice.txt"};
        foreach(string relative in retained){
            var path=Path.Combine(data,relative);
            Directory.CreateDirectory(Path.GetDirectoryName(path));
            File.WriteAllText(path,"retain "+relative);
        }
        string url="https://github.com/playsin333/playsin-studio/releases/download/"+tag+"/"+file.Name;
        var serializer=new JavaScriptSerializer();
        var digest=Hash(file.FullName);
        var release=serializer.Deserialize(serializer.Serialize(new {
            tag_name=tag,draft=false,prerelease=false,assets=new[]{
                new {name=file.Name,state="uploaded",browser_download_url=url,size=file.Length,digest="sha256:"+digest}
            }
        }),releaseType);
        using(var client=new HttpClient(new LocalFile(url,file.FullName))){
            client.Timeout=TimeSpan.FromMinutes(5);
            var task=(Task<string>)Invoke(updater,"Download",client,release,data,null,CancellationToken.None);
            var executable=task.GetAwaiter().GetResult();
            Check(VersionOf(executable)==version,"Unexpected binary version");
            string folder=Path.GetDirectoryName(executable);
            foreach(string path in new[]{"CS2/worker.py","CS2/py/python.exe","CS2/ffmpeg.exe","CS2/ffprobe.exe","CS2/previews.zip","www/customize.html","licenses/FFmpeg-LICENSE","HeroMixer/heroes.tsv","HeroMixer/index.tsv","HeroMixer/data.bin","docs/RELEASE-"+version+".md"})
                Check(File.Exists(Path.Combine(folder,path)),"Missing "+path);
            Check(Invoke(updater,"Installed",data,prior)==null,"Activated before confirmation");
            Invoke(updater,"Activate",data,executable,version);
            Check((string)Invoke(updater,"Installed",data,prior)==executable,"Old launcher missed update");
            Check(Invoke(updater,"Installed",data,version)==null,"Current version redirected to itself");
            foreach(string relative in retained)
                Check(File.ReadAllText(Path.Combine(data,relative))=="retain "+relative,"Profile changed: "+relative);
            Console.WriteLine("PASS {0} -> {1}, local package, digest, extraction, activation, launcher, retained profile files. SHA-256 {2}",prior,version,digest);
        }
    }
}
