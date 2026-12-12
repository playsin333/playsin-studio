// Compile with test-widget-service.ps1. No registry writes or game files.
using System;
using System.Drawing;
using System.IO;
using System.Net;

internal static class WidgetServiceTests {
    static void Check(bool success,string what){
        if(!success)throw new InvalidOperationException(what);
    }
    static int Part(string file,string key){
        return CandyCounter.ReadPart("candy/"+key+"/1/state.png",file);
    }
    static int Count(string file){
        return Part(file,"count/0")+(Part(file,"count/1")<<16);
    }
    static byte[] Get(string address){
        using(var client=new WebClient()){client.Proxy=null;return client.DownloadData(address);}
    }
    static void Main(string[] args){
        string folder=args[0],file=Path.Combine(folder,"fixture.json");
        Check(Count(file)==0&&!File.Exists(file),"a lobby read must not create history");
        Part(file,"1/1/70000/0");Part(file,"1/1/70000/1");
        Check(Count(file)==70001,"read retry and both halves");
        Part(file,"1/3/70000/1");Part(file,"1/2/70000/1");
        Check(Count(file)==70003,"out of order");
        Part(file,"2/1/70000/1");
        Check(Count(file)==70004,"new session");
        Part(file,"3/2/70004/0");
        Check(Count(file)==70006,"log imported from same sessions");
        File.WriteAllText(file,"broken");
        try { Part(file,"3/2/70004/0");throw new Exception("accepted corrupt ledger"); }
        catch(ArgumentException){} catch(InvalidDataException){}
        Check(File.ReadAllText(file)=="broken","damaged file must not be overwritten");
        File.WriteAllText(Path.Combine(folder,"candy-endpoint.txt"),"incomplete");
        string candy=CandyBackground.Address(folder);
        Check(candy==CandyBackground.Address(folder),"counter address must persist");
        string address;
        using(var worker=new MusicBackground(folder,true))
        using(var service=new MusicBackground(folder)){
            address=service.Address;
            Check(worker.Address==candy && address!=candy,"independent endpoints");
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
        Console.WriteLine("PASS candy ledger, account seed, retry, corruption, endpoints, PNG status, stats and restart");
    }
}
