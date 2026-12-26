using System;
using System.IO;

internal static class StudioToolTests {
    static void Check(bool value,string label){if(!value)throw new Exception(label);}
    static void Main(string[] args){
        string path=args[0];
        string dota=Path.Combine(path,"User_Name_123"),cs=Path.Combine(path,"SteamID_ShouldNotAppear");
        Directory.CreateDirectory(Path.Combine(dota,@"game\dota"));
        Directory.CreateDirectory(Path.Combine(dota,@"game\dota_russian"));
        Directory.CreateDirectory(Path.Combine(cs,"csgo"));
        File.WriteAllText(Path.Combine(dota,@"game\dota\steam.inf"),"PatchVersion=1.2.3\nName=PrivateUser\n");
        File.WriteAllText(Path.Combine(cs,@"csgo\steam.inf"),"PatchVersion=C:\\PrivatePath\n");
        File.WriteAllText(MenuPack.Slot(dota),"payload");
        File.WriteAllText(Path.Combine(path,"menu-owned.txt"),"zip:PrivateName\n");
        var report=StudioDiagnostics.Create(new Version(2,1,4),"123.0.12.3",path,dota,cs,path,true);
        Check(report.Contains("1.2.3")&&report.Contains("occupied")&&report.Contains("123.0.12.3"),"missing diagnostics");
        foreach(var word in new[]{"Private","User_Name","SteamID","payload",path})
            Check(!report.Contains(word),"private fields in diagnostics");
        Console.WriteLine("PASS redacted Dota/CS2 report.");
    }
}
