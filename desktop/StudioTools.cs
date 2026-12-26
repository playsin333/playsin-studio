using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;

internal sealed partial class Studio {
    bool savingReport;

    void ReplyTool(object message) {
        if(!IsDisposed&&!Disposing&&!exiting&&view.CoreWebView2!=null)
            view.CoreWebView2.PostWebMessageAsJson(new JavaScriptSerializer().Serialize(message));
    }

    async Task SaveStudioDiagnostics() {
        if(savingReport)return;
        savingReport=true;
        const string command="studioDiagnostics";
        try{
            await Task.Yield();
            using(var dialog=new SaveFileDialog {Filter="Отчёт Studio (*.json)|*.json",DefaultExt="json",
                 FileName="Playsin-Studio-"+Current+"-diagnostics.json",Title="Сохранить обезличенный отчёт",RestoreDirectory=true}){
                if(dialog.ShowDialog(this)!=DialogResult.OK){ReplyTool(new{type=command,result="cancel"});return;}
                string runtime=view.CoreWebView2.Environment.BrowserVersionString;
                string report=await Task.Run(()=>CollectDiagnostics(runtime));
                File.WriteAllText(dialog.FileName,report,new UTF8Encoding(false));
                ReplyTool(new{type=command,result="saved"});
            }
        }catch(Exception){ReplyTool(new{type=command,result="error"});}
        finally{savingReport=false;}
    }

    string CollectDiagnostics(string runtime){
        string dota=null,cs=null;
        try{dota=MenuPack.KnownGame(data);}catch(Exception){}
#if CS2_ENABLED
        if(testReport==null)cs=CsGameDirectory();
#endif
        return StudioDiagnostics.Create(Current,runtime,data,dota,cs,AppDomain.CurrentDomain.BaseDirectory,music!=null);
    }
}

// The report is built from a fixed set of fields. Paths, package names, source data,
// profile identifiers, raw logs, exceptions and account details never enter the JSON.
internal static class StudioDiagnostics {
    static bool Has(string path,string child){return path!=null&&File.Exists(Path.Combine(path,child));}
    static string VersionNumber(string value) {
        return Regex.IsMatch(value??"",@"\A[0-9]{1,6}(?:\.[0-9]{1,6}){1,4}\z")?value:null;
    }
    static string Patch(string game,string file) {
        if(!Has(game,file))return null;
        try{
            foreach(string row in File.ReadLines(Path.Combine(game,file)).Take(128))
                if(row.StartsWith("PatchVersion=",StringComparison.Ordinal))return VersionNumber(row.Substring(13).Trim());
        }catch(Exception){}
        return null;
    }
    static bool Running(string name){
        var processes=Process.GetProcessesByName(name);
        foreach(var p in processes)p.Dispose();
        return processes.Length!=0;
    }
    internal static string Create(Version version,string runtime,string data,string dota,string cs,string install,bool music) {
        string marker=Path.Combine(data,"menu-owned.txt"),slot="unknown";
        bool? backup=null;
        try{if(dota!=null)slot=MenuPack.SlotState(MenuPack.Slot(dota),marker);}
        catch(Exception){slot="unreadable";}
        try{backup=MenuBackup.Latest(marker)!=null;}catch(Exception){}
        var result=new {
            schema=1,studio=version.ToString(),windows=Environment.OSVersion.Version.ToString(),
            webview=VersionNumber(runtime),mediaService=music,
            dota2=new{detected=dota!=null,running=Running("dota2"),version=Patch(dota,@"game\dota\steam.inf"),
                pak02=slot,menuBackup=backup,russianFolder=dota!=null&&Directory.Exists(Path.Combine(dota,@"game\dota_russian"))},
            cs2=new{detected=cs!=null,running=Running("cs2"),version=Patch(cs,@"csgo\steam.inf"),
                workshopTools=Has(cs,@"bin\win64\tools\hammer.dll")&&Has(cs,@"bin\win64\tools\cs2_workshop_manager.dll"),
                studioAddon=Has(cs,@"csgo_addons\playsin_studio_lobby\.playsin-lobby.json"),
                ancientBackup=Has(data,@"CS2\recovery\Ancient.original.vpk"),legacyMarker=Has(data,@"CS2\recovery\session.json"),
                worker=Has(install,@"CS2\worker.py"),python=Has(install,@"CS2\py\python.exe"),
                ffmpeg=Has(install,@"CS2\ffmpeg.exe"),ffprobe=Has(install,@"CS2\ffprobe.exe")}
        };
        return new JavaScriptSerializer().Serialize(result);
    }
}
