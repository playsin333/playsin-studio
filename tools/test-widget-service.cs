// Compile with test-widget-service.ps1. No registry writes or game files.
using System;
using System.Drawing;
using System.IO;
using System.Net;

internal static class WidgetServiceTests {
    static void Check(bool success,string what){
        if(!success)throw new InvalidOperationException(what);
    }
    static byte[] Get(string address){
        using(var client=new WebClient()){client.Proxy=null;return client.DownloadData(address);}
    }
    static void Main(string[] args){
        string folder=args[0],file=Path.Combine(folder,"candy-42.json");
        File.WriteAllText(file,"saved ledger");
        string command="\"C:\\Folder name\\PlaysinStudio.exe\" --candy-counter";
        Check(LegacyCandy.OwnedCommand(command),"legacy startup entry");
        foreach(string other in new[]{null,"",command+" --another",command.Replace("PlaysinStudio","Other"),command.Replace("--candy-counter","--tray"),"\"Other\" "+command})
            Check(!LegacyCandy.OwnedCommand(other),"foreign startup entry");
        string address;
        using(var service=new MusicBackground(folder)){
            address=service.Address;
            try{Get(address+"candy/count/0/1/state.png");throw new Exception("retired endpoint returned data");}
            catch(WebException){}
            Check(service.Side=="right","initial placement");
            service.SetSide("left",true);
            var png=Get(address+"duration0.png?v=12345");
            using(var data=new MemoryStream(png))
            using(var image=new Bitmap(data))Check(image.Width==4&&image.Height==4,"empty marker");
            byte[] card=MusicBackground.Draw("Track","Artist",null,25,100);
            service.Stats.Receive("abcdef01::"+Convert.ToBase64String(card));
            Check(Get(address+"stats/abcdef01/1.png?v=12345").Length==card.Length,"live stats");
        }
        using(var service=new MusicBackground(folder)){
            Check(service.Side=="left"&&service.Address==address,"resume after restart");
        }
        Check(File.ReadAllText(file)=="saved ledger"&&!File.Exists(Path.Combine(folder,"candy-endpoint.txt")),"legacy files changed");
        Console.WriteLine("PASS retired endpoint, preserved ledger, startup entry recognition, PNG status, stats and restart");
    }
}
