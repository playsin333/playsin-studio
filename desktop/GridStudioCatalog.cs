using System;
using System.IO;
using System.Net.Http;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.Core;

internal static class GridStudioCatalog {
    static readonly HttpClient Client = new HttpClient(new HttpClientHandler {
        AllowAutoRedirect=false, UseCookies=false, AutomaticDecompression=System.Net.DecompressionMethods.GZip | System.Net.DecompressionMethods.Deflate
    }) { BaseAddress=new Uri("https://gridstudio.me/api/catalog/"), Timeout=TimeSpan.FromSeconds(30), MaxResponseContentBufferSize=12*1024*1024 };
    static readonly Regex Listing = new Regex(@"^list:([0-9]{1,5}):(popular|week|new|downloads|categories|categories-asc):([^\r\n]{0,2048})$");
    internal static async Task<string> Fetch(string request){
        var match=Listing.Match(request);
        string path;
        if(match.Success){
            string query=Uri.UnescapeDataString(match.Groups[3].Value);
            if(query.Length>200)throw new ArgumentException("Поисковая строка длиннее 200 символов.");
            path="works?page="+match.Groups[1].Value+"&sort="+match.Groups[2].Value+"&q="+Uri.EscapeDataString(query);
        }else{
            Guid id;
            if(!request.StartsWith("card:",StringComparison.Ordinal)||!Guid.TryParseExact(request.Substring(5),"D",out id))
                throw new ArgumentException("Неверный номер сетки.");
            path="works/"+id.ToString("D");
        }
        using(var response=await Client.GetAsync(path)){
            if((int)response.StatusCode==404)throw new IOException("Сетка больше не доступна в мастерской.");
            if((int)response.StatusCode==429)throw new IOException("GridStudio просит повторить запрос позже.");
            if(!response.IsSuccessStatusCode)throw new IOException("Мастерская GridStudio вернула HTTP "+(int)response.StatusCode+".");
            if(response.Content.Headers.ContentType==null||response.Content.Headers.ContentType.MediaType!="application/json")
                throw new IOException("Мастерская вернула неизвестный формат.");
            return await response.Content.ReadAsStringAsync();
        }
    }
    internal static async Task Load(CoreWebView2 view,string command){
        var parts=command.Split(new[]{':'},3);
        if(parts.Length!=3||!Regex.IsMatch(parts[1],@"^[0-9a-f]{32}$"))return;
        string json=null,error=null;
        try{json=await Fetch(parts[2]);}
        catch(TaskCanceledException){error="Мастерская не ответила вовремя. Повторите запрос.";}
        catch(HttpRequestException){error="Не удалось подключиться к мастерской GridStudio.";}
        catch(IOException e){error=e.Message;}
        catch(ArgumentException e){error=e.Message;}
        var serializer=new JavaScriptSerializer {MaxJsonLength=32*1024*1024};
        view.PostWebMessageAsJson(serializer.Serialize(new {type="gridCatalog",key=parts[1],json=json,error=error}));
    }
}
