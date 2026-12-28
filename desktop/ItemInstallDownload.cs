using System;
using System.IO;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.Core;

internal sealed class ItemInstallDownload : IDisposable {
    const string LocalBlob="blob:https://studio.local/";
    static readonly Regex RequestName=new Regex(@"\ADota-Studio-items-install-([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})\.zip\z",RegexOptions.CultureInvariant);
    static readonly Regex ProjectName=new Regex(@"\ADota-Studio-project-install-([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})\.zip\z",RegexOptions.CultureInvariant);
    static readonly Regex TempFile=new Regex(@"\Aitem-[a-f0-9]{32}\.zip(?:\.crdownload)?\z",RegexOptions.CultureInvariant);
    readonly CoreWebView2 view;
    readonly string directory;
    readonly Action<Action> defer;
    readonly Func<string,bool> install;
    readonly Func<string,string> installProject;
    CoreWebView2DownloadOperation operation;
    string path,token;
    bool disposed,finishing,project;

    internal ItemInstallDownload(CoreWebView2 view,string data,Action<Action> defer,Func<string,bool> install){
        this.view=view;this.defer=defer;this.install=install;
        directory=Path.GetFullPath(Path.Combine(data,"Temp","ItemDownloads"));
        // An abnormal exit can leave an unfinished Chromium download. Only sweep this profile's own names.
        if(Directory.Exists(directory)){
            try{
                foreach(string file in Directory.EnumerateFiles(directory)){
                    if(TempFile.IsMatch(Path.GetFileName(file)))TryDelete(file);
                }
            }catch(IOException){}catch(UnauthorizedAccessException){}
        }
        view.DownloadStarting+=Starting;
    }
    internal ItemInstallDownload(CoreWebView2 view,string data,Action<Action> defer,Func<string,bool> install,Func<string,string> installProject)
        :this(view,data,defer,install){this.installProject=installProject;}
    internal static string Token(string page,string uri,string file){return MatchToken(page,uri,file,RequestName);}
    static string MatchToken(string page,string uri,string file,Regex pattern){
        Uri source;
        if(!Uri.TryCreate(page,UriKind.Absolute,out source)||source.GetLeftPart(UriPartial.Path)!="https://studio.local/customize.html"
            ||uri==null||!uri.StartsWith(LocalBlob,StringComparison.Ordinal)||uri.Length==LocalBlob.Length||String.IsNullOrEmpty(file))return null;
        var match=pattern.Match(Path.GetFileName(file));
        return match.Success?match.Groups[1].Value:null;
    }
    void Reply(string id,bool isProject,string state,string message,string hash=null){
        if(disposed)return;
        view.PostWebMessageAsJson(new JavaScriptSerializer().Serialize(new {type=isProject?"projectInstall":"itemInstall",token=id,state=state,ok=state=="installed",message=message,hash=hash}));
    }
    void Starting(object sender,CoreWebView2DownloadStartingEventArgs e){
        var op=e.DownloadOperation;
        string id=Token(view.Source,op.Uri,e.ResultFilePath);
        bool isProject=id==null && installProject!=null;
        if(isProject)id=MatchToken(view.Source,op.Uri,e.ResultFilePath,ProjectName);
        if(id==null||disposed)return;
        e.Handled=true;
        if(operation!=null){
            e.Cancel=true;Reply(id,isProject,"error","Дождитесь завершения текущей установки.");return;
        }
        try{
            Directory.CreateDirectory(directory);
            path=Path.Combine(directory,"item-"+Guid.NewGuid().ToString("N")+".zip");
            e.ResultFilePath=path;
            token=id;project=isProject;operation=op;
            operation.StateChanged+=Changed;
        }catch(Exception ex){
            e.Cancel=true;Reset();Reply(id,isProject,"error","Не удалось подготовить временный файл. "+ex.Message);
        }
    }
    void Changed(object sender,object args){
        if(disposed||operation==null||finishing||operation.State==CoreWebView2DownloadState.InProgress)return;
        finishing=true;
        bool completed=operation.State==CoreWebView2DownloadState.Completed;
        bool cancelled=!completed&&operation.InterruptReason==CoreWebView2DownloadInterruptReason.UserCanceled;
        // A modal confirmation inside the WebView2 event would re-enter the controller.
        defer(()=>Finish(completed,cancelled));
    }
    void Finish(bool completed,bool cancelled){
        if(disposed||operation==null)return;
        bool isProject=project;
        string id=token,state="error",message="Не удалось получить временную сборку.",hash=null;
        try{
            if(cancelled){state="cancelled";message="Установка отменена.";}
            else if(completed){
                if(isProject)hash=installProject(path);
                if(isProject?hash!=null:install(path)){state="installed";message=isProject?"Сборка установлена в pak02. Изменения появятся при запуске Dota 2.":"Иконки предметов установлены в pak02.";}
                else{state="cancelled";message="Установка отменена.";}
            }
        }catch(Exception ex){message=ex.Message;}
        finally{Reset();}
        Reply(id,isProject,state,message,hash);
    }
    static bool TryDelete(string file){
        try{File.Delete(file);return true;}catch(IOException){return false;}catch(UnauthorizedAccessException){return false;}
    }
    static async void Cleanup(string file){
        for(int i=0;i<8;i++){
            bool zip=TryDelete(file),part=TryDelete(file+".crdownload");
            if(zip&&part)return;
            await Task.Delay(100*(i+1)).ConfigureAwait(false);
        }
    }
    void Reset(){
        if(operation!=null){operation.StateChanged-=Changed;operation=null;}
        if(path!=null)Cleanup(path);
        path=null;token=null;finishing=false;
    }
    public void Dispose(){
        if(disposed)return;disposed=true;
        view.DownloadStarting-=Starting;
        if(operation!=null&&operation.State==CoreWebView2DownloadState.InProgress)operation.Cancel();
        Reset();
    }
}
