using System;
using System.IO;
using System.Net.Http;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.Core;

internal static class GridStudioBackground {
    static readonly HttpClient Client = new HttpClient(new HttpClientHandler {
        AllowAutoRedirect=false, UseCookies=false
    }) { Timeout=TimeSpan.FromSeconds(90), MaxResponseContentBufferSize=64L*1024*1024 };
    static string TempFile(string key){
        if(!Regex.IsMatch(key,@"^[a-f0-9]{32}$"))throw new ArgumentException();
        return Path.Combine(StudioInterface.Folder,"grid-"+key+".webm");
    }
    internal static void Release(string key){
        if(!Regex.IsMatch(key,@"^[a-f0-9]{32}$"))return;
        try{File.Delete(TempFile(key));}catch(IOException){}
    }
    internal static async Task Load(CoreWebView2 view,string command){
        var m=Regex.Match(command,@"^gridLoad:([a-f0-9]{32}):([1-9][0-9]{0,9})$");
        if(!m.Success)return;
        string key=m.Groups[1].Value,error=null;
        try{
            using(var response=await Client.GetAsync("https://gridstudio.me/api/catalog/backgrounds/"+m.Groups[2].Value+"/video.webm")){
                if(!response.IsSuccessStatusCode)throw new IOException("GridStudio: HTTP "+(int)response.StatusCode);
                var bytes=await response.Content.ReadAsByteArrayAsync();
                if(bytes.Length<4||bytes[0]!=0x1a||bytes[1]!=0x45||bytes[2]!=0xdf||bytes[3]!=0xa3)throw new IOException("Карточка не вернула видео WebM.");
                using(var file=new FileStream(TempFile(key),FileMode.CreateNew,FileAccess.Write,FileShare.None,65536,true))
                    await file.WriteAsync(bytes,0,bytes.Length);
            }
        }catch(Exception e){error=e.Message;Release(key);}
        view.PostWebMessageAsJson(new JavaScriptSerializer().Serialize(new {type="gridBackground",key=key,error=error}));
    }
}
