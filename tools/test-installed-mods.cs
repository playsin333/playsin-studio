using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;

// Observe requested state only. The real background worker and registry are never used.
internal static class LegacyCandy {
    internal static int Stops;
    internal static void Stop(){Stops++;}
}

internal static partial class InstalledModTests {
    const string Off=".playsin-off",Menu="pak02_dir.vpk",Heroes="pak03_dir.vpk",Voice="pak45_dir.vpk";
    const string Sound="sounds/vo/announcer_killing_spree/announcer_1stblood_01.vsnd_c";
    const string Event="soundevents/test.vsndevts_c";
    const string Hero="models/heroes/test/test.vmdl_c";
    const string Text="resource/localization/dota_english.txt";
    const string Candy="panorama/layout/events/dark_carnival/page_dark_carnival_candy_shop.vxml_c";
    const string Script="panorama/scripts/ancient_candy_tracker.vjs_c";
    static string root,game,folder,data,marker;
    static int checks;
    static void Check(bool ok,string why){if(!ok)throw new Exception(why);checks++;}
    static void Reject(Action run,string label){
        try{run();}catch(IOException){checks++;return;}catch(InvalidDataException){checks++;return;}
        throw new Exception("Unexpected acceptance: "+label);
    }
    static string Hash(byte[] bytes){
        using(var sha=SHA256.Create())return BitConverter.ToString(sha.ComputeHash(bytes)).Replace("-","");
    }
    static string FileAt(string name){return Path.Combine(folder,name);}
    static void Put(string name,byte[] bytes){File.WriteAllBytes(FileAt(name),bytes);}
    static void Same(string name,byte[] expected){
        Check(File.Exists(FileAt(name))&&File.ReadAllBytes(FileAt(name)).SequenceEqual(expected),"changed "+name);
    }
    static void Missing(string name){Check(!File.Exists(FileAt(name)),"unexpected "+name);}
    // Each synthetic record gets a separate folder/extension pair and a text or binary payload.
    static byte[] Build(int archive,int preload,params object[] pairs){
        using(var tree=new MemoryStream())
        using(var body=new MemoryStream())
        using(var result=new MemoryStream())
        using(var t=new BinaryWriter(tree))
        using(var f=new BinaryWriter(result)){
            for(int i=0;i<pairs.Length;i+=2){
                string path=(string)pairs[i];
                byte[] bytes=pairs[i+1] as byte[]??Encoding.UTF8.GetBytes((string)pairs[i+1]);
                int slash=path.LastIndexOf('/'),dot=path.LastIndexOf('.');
                t.Write(Encoding.UTF8.GetBytes(path.Substring(dot+1)+"\0"+path.Substring(0,slash)+"\0"+
                    path.Substring(slash+1,dot-slash-1)+"\0"));
                t.Write(~PackInspection.Update(UInt32.MaxValue,bytes,0,bytes.Length));
                t.Write((ushort)preload);t.Write((ushort)archive);t.Write((int)body.Length);
                t.Write(bytes.Length-preload);t.Write(UInt16.MaxValue);t.Write(bytes,0,preload);
                t.Write((ushort)0);
                if(archive==32767)body.Write(bytes,preload,bytes.Length-preload);
            }
            t.Write((byte)0);
            f.Write(0x55aa1234);f.Write(2);f.Write((int)tree.Length);f.Write((int)body.Length);
            f.Write(new byte[12]);f.Write(tree.ToArray());f.Write(body.ToArray());
            return result.ToArray();
        }
    }
    static byte[] Vpk(params string[] pairs){return Build(32767,0,pairs);}
    static void Fixture(string name){
        root=Directory.CreateDirectory(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,name)).FullName;
        game=Path.Combine(root,"fake-game");
        folder=Directory.CreateDirectory(Path.GetDirectoryName(MenuPack.Slot(game))).FullName;
        data=Directory.CreateDirectory(Path.Combine(root,"profile")).FullName;
        marker=Path.Combine(data,"menu-owned.txt");
        string stock=Directory.CreateDirectory(Path.Combine(game,"game","dota")).FullName;
        File.WriteAllBytes(Path.Combine(stock,"pak01_dir.vpk"),Vpk(Text,"synthetic base"));
        Check(MenuPack.Valid(game),"fixture");
    }
    static List<InstalledMod> Scan(){return PackInspection.InstalledMods(game,data);}
    static InstalledMod Row(string name,bool active=true){
        return Scan().Single(x=>x.name==name&&x.enabled==active);
    }
    static bool Never(InstalledMod row){throw new Exception("Unexpected confirmation for "+row.name);}
    static void Toggle(string name,bool active,string hash,Func<InstalledMod,bool> confirm,Action guard=null){
        InstalledModsManager.Toggle(game,data,name,active,hash,guard??(()=>{}),confirm);
    }
    static void Change(string name,bool active,byte[] bytes){
        int prompts=0,guards=0;
        Toggle(name,active,Hash(bytes),row=>{
            Check(row.name==name&&row.enabled==active&&row.hash==Hash(bytes)&&row.blocked==null,"stale preview");
            prompts++;return true;
        },()=>guards++);
        Check(prompts==1&&guards>=2,"confirmation/closed checks");
        Same(active?name+Off:name,bytes);
        Missing(active?name:name+Off);
    }
    static void TestNames(){
        Fixture("names");
        byte[] bytes=Vpk(Text,"reserved");
        foreach(string name in new[]{"pak02.vpk","pak002_dir.vpk","pAk45_DIR.VPK","pak100.vpk"})
            Check(PackInspection.ModName(name),"valid "+name);
        foreach(string name in new[]{"pak00.vpk","pAk01_DIR.VPK","pak00001_dir.vpk","pak2.vpk","pak02_000.vpk",
                "pak01_999.vpk","pak45.vpk.bak","pak45.vpk"+Off,"pak45.vpk\n","pak４５.vpk",
                "sub/pak45.vpk",@"..\pak45.vpk",FileAt(Voice),null,""}){
            Check(!PackInspection.ModName(name),"invalid "+name);
            Reject(()=>Toggle(name,true,Hash(bytes),Never),"invalid name");
        }
        foreach(string name in new[]{"pak00.vpk","pak01_dir.vpk","pak01.vpk"+Off,"pak45_000.vpk","pak2.vpk","other.vpk"})
            Put(name,bytes);
        Check(Scan().Count==0,"reserved VPKs listed");
        Reject(()=>Toggle(Voice,true,Hash(bytes),Never),"unknown slot");
        Same("pak01_dir.vpk",bytes);
        Console.WriteLine("PASS slot names and stock exclusions");
    }
    static void TestOverlaps(){
        Fixture("overlap");
        byte[] voice=Build(32767,2,Sound,"voice"),alt=Vpk(Sound.ToUpperInvariant(),"other",Event,"copy"),
               preview=Vpk(Sound,"voice",Event,"copy");
        Put(Voice,voice);Put("pak12.vpk",alt);Put("pak100_dir.vpk"+Off,preview);
        var rows=Scan();
        Check(rows.Select(r=>r.name).SequenceEqual(new[]{"pak12.vpk",Voice,"pak100_dir.vpk"}),"numeric sort");
        var row=rows[1];
        Check(row.owner=="external"&&row.hash==Hash(voice)&&row.bytes==voice.Length&&row.count==1&&
            row.samples.Contains(Sound)&&row.title=="Озвучка диктора"&&!String.IsNullOrEmpty(row.summary),"announcer metadata");
        Check(rows[0].summary.Contains("События звуков"),"sound events");
        Check(row.overlaps.Count==1&&row.overlaps[0].changed==1&&row.overlaps[0].duplicates==0,"active conflicts");
        var forecast=rows[2].overlaps;
        Check(forecast.Count==2&&forecast.Single(o=>o.name==Voice).duplicates==1,"preload duplicate forecast");
        var both=forecast.Single(o=>o.name=="pak12.vpk");
        Check(both.changed==1&&both.duplicates==1&&both.paths.Any(p=>p.ToLowerInvariant()==Sound),"mixed forecast");
        Toggle(Voice,true,row.hash,x=>false);
        Same(Voice,voice);Missing(Voice+Off);
        Change(Voice,true,voice);
        Check(Row("pak12.vpk").overlaps.Count==0&&Row(Voice,false).overlaps.Count==1,"inactive vs inactive");
        Reject(()=>Toggle(Voice,false,row.hash,x=>{Put("pak14.vpk",voice);return true;}),"new conflict after prompt");
        Same(Voice+Off,voice);Missing(Voice);
        Change(Voice,false,voice);
        Same("pak12.vpk",alt);Same("pak14.vpk",voice);Same("pak100_dir.vpk"+Off,preview);
        Check(LegacyCandy.Stops==0,"external worker");
        Console.WriteLine("PASS external toggle, cancel, forecasts, event files, duplicate and changed paths");
    }
    static void TestReadOnly(){
        Fixture("blocked");
        byte[] good=Vpk(Text,"original"),corrupt=Build(32767,3,Sound,"prefix");
        corrupt[corrupt.Length-1]^=1;
        Put("pak04.vpk",corrupt);
        Put("pak05_dir.vpk",new byte[]{1,2});
        Put("pak06_dir.vpk",Build(2,0,Hero,"missing"));
        Put("pak07_dir.vpk",Build(4,0,Hero,"valid"));Put("pak07_004.vpk",Encoding.UTF8.GetBytes("valid"));
        Put("pak08_dir.vpk",good);Put("pak08_dir.vpk"+Off,Vpk(Hero,"different"));
        Put("pak90_dir.vpk",good);Put("PAK0090.VPK",good);
        var rows=Scan();
        Check(rows.Count==8&&rows.All(r=>!String.IsNullOrEmpty(r.blocked)),"read-only flags");
        Check(Row("pak04.vpk").blocked.Contains("CRC")&&Row("pak06_dir.vpk").blocked.Contains("pak06_002.vpk"),"diagnostics");
        foreach(var row in rows){
            string path=row.name+(row.enabled?"":Off);
            byte[] original=File.ReadAllBytes(FileAt(path));
            Reject(()=>Toggle(row.name,row.enabled,Hash(original),Never),"blocked "+path);
            Same(path,original);
        }
        Same("pak07_004.vpk",Encoding.UTF8.GetBytes("valid"));
        Console.WriteLine("PASS bad CRC, truncated and multi-volume files, occupied names, reserved pak90");
    }
    static void TestRaces(){
        Fixture("race");
        byte[] old=Vpk(Hero,"original"),next=Vpk(Hero,"changed!");
        string hash=Hash(old);
        Put(Voice,old);
        Reject(()=>Toggle(Voice,true,"bad",Never),"invalid digest");
        Reject(()=>Toggle(Voice,true,Hash(next),Never),"stale digest");
        Reject(()=>Toggle(Voice,false,hash,Never),"stale state");
        for(int stop=1;stop<=3;stop++){
            int calls=0;
            Reject(()=>Toggle(Voice,true,hash,x=>true,()=>{
                if(++calls==stop)throw new IOException("synthetic running game");
            }),"running game");
            Check(calls==stop,"missing game check");Same(Voice,old);Missing(Voice+Off);
        }
        using(File.OpenRead(FileAt(Voice)))Reject(()=>Toggle(Voice,true,hash,x=>true),"locked source");
        Reject(()=>Toggle(Voice,true,hash,x=>{Put(Voice,next);return true;}),"changed source");
        Same(Voice,next);Missing(Voice+Off);
        int gate=0;
        Reject(()=>Toggle(Voice,true,Hash(next),x=>true,()=>{
            if(++gate==3)Put(Voice+Off,old);
        }),"destination claimed at commit");
        Same(Voice,next);Same(Voice+Off,old);
        Console.WriteLine("PASS SHA, stale state, file lock, game started before commit and source/destination races");
    }
    static string MenuArchive(string name,byte[] bytes){
        string zip=Path.Combine(root,name+".zip");
        using(var archive=ZipFile.Open(zip,ZipArchiveMode.Create))
        using(var f=archive.CreateEntry("game/dota_russian/"+Menu).Open()){
            f.Write(bytes,0,bytes.Length);
        }
        return zip;
    }
    static bool MenuInstall(string zip,Func<string,bool> confirm,Action<string> onInstalled=null){
        var method=typeof(MenuPack).GetMethod("InstallChecked",BindingFlags.Static|BindingFlags.NonPublic);
        try{return (bool)method.Invoke(null,new object[]{zip,FileAt(Menu),marker,root,"test",false,confirm,(Action)(()=>{}),onInstalled});}
        catch(TargetInvocationException ex){throw ex.InnerException;}
    }
    static void TestMatchFeatures(){
        Fixture("match-features");
        const string layout="panorama/layout/popups/popup_accept_match.vxml_c";
        const string style="panorama/styles/popups/popup_accept_match.vcss_c";
        const string script="panorama/scripts/playsin_auto_accept.vjs_c";
        var notices=new List<string>();
        Action<string> installed=hash=>{
            Check(hash==Hash(File.ReadAllBytes(FileAt(Menu)))&&File.ReadAllLines(marker)[1]==hash,"published hash before commit");
            notices.Add(hash);
        };
        for(int mode=0;mode<4;mode++){
            bool manual=(mode&1)!=0,auto=(mode&2)!=0;
            var resources=new List<string>{Text,"demo"};
            if(manual||auto)resources.AddRange(new[]{layout,"dialog"});
            if(manual)resources.AddRange(new[]{style,"theme"});
            if(auto)resources.AddRange(new[]{script,"auto"});
            var bytes=Vpk(resources.ToArray());
            string zip=MenuArchive("accept-"+mode,bytes);
            var report=PackInspection.Analyze(zip,game,root);
            var modules=(IEnumerable<string>)report.GetType().GetProperty("modules").GetValue(report,null);
            Check(modules.Contains("Принятие матча")==manual&&modules.Contains("Автопринятие")==auto,"accept labels in ZIP, mode "+mode);
            notices.Clear();
            Check(!MenuInstall(zip,s=>false,installed)&&notices.Count==0,"cancelled install sent a hash");
            Check(MenuInstall(zip,s=>true,installed)&&notices.Single()==Hash(bytes),"missing installed hash");
            var row=Row(Menu);
            Check(row.features!=null&&row.features["accept"]==manual&&row.features["autoAccept"]==auto,"managed feature states, mode "+mode);
            Check(!row.features.ContainsKey("candy"),"retired counter listed as editable");
            notices.Clear();
            Check(MenuInstall(zip,s=>true,installed)&&notices.Single()==Hash(bytes),"unchanged package did not return its hash");
            Put("pak52_dir.vpk",bytes);
            Check(Row("pak52_dir.vpk").features==null,"external package treated as an editable project");
            Change(Menu,true,bytes);
            var disabled=Row(Menu,false);
            Check(disabled.features["accept"]==manual&&disabled.features["autoAccept"]==auto,"disabled package lost settings");
            Change(Menu,false,bytes);
        }
        notices.Clear();
        Reject(()=>MenuInstall(MenuArchive("incomplete",Vpk(script,"auto")),s=>true,installed),"autoconfirm without dialog");
        Check(notices.Count==0,"rejected install sent a hash");
        Console.WriteLine("PASS separate match features in diagnostics and managed pak02, committed SHA after install only");
    }
    static void TestManaged(){
        Fixture("studio");
        byte[] candy=Vpk(Candy,"layout",Script,"tracker"),hero=Vpk(Hero,"mixed");
        Put(Menu,candy);Put(Heroes,hero);
        Check(Row(Menu).legacyCounter&&Row(Menu).owner=="external"&&Row(Heroes).owner=="external","ownership from name only");
        Change(Menu,true,candy);Change(Menu,false,candy);
        Check(LegacyCandy.Stops==0,"external candy worker");
        File.WriteAllLines(marker,new[]{FileAt(Menu),Hash(candy)});
        string id=Hash(Encoding.UTF8.GetBytes(FileAt(Heroes).ToUpperInvariant())).Substring(0,20);
        string state=Path.Combine(Directory.CreateDirectory(Path.Combine(data,"HeroMixer",id)).FullName,"state.txt");
        string selection="12"+new string('0',126);
        File.WriteAllLines(state,new[]{FileAt(Heroes),Hash(hero),selection,"-",HeroArchive.Empty});
        var menuMarker=File.ReadAllBytes(marker);var heroMarker=File.ReadAllBytes(state);
        Check(Row(Menu).owner=="studio"&&Row(Heroes).owner=="studio"&&Row(Heroes).title=="Фернандо и Верити","managed title");
        using(MenuPack.LockSlot(marker))Reject(()=>Toggle(Menu,true,Hash(candy),Never),"menu in use");
        using(new HeroMixer(data,game).LockSlot())Reject(()=>Toggle(Heroes,true,Hash(hero),Never),"mixer in use");
        Toggle(Menu,true,Hash(candy),r=>false);
        Check(LegacyCandy.Stops==0,"cancelled candy worker");
        Change(Menu,true,candy);Change(Heroes,true,hero);
        Check(Row(Menu,false).owner=="studio"&&Row(Heroes,false).owner=="studio","ownership lost on disable");
        Check(LegacyCandy.Stops==1,"worker stop");
        var mixer=new HeroMixer(data,game);
        var status=mixer.Inspect();
        Check(status.disabled&&status.occupied&&!status.rollback&&status.selection==selection,"disabled mixer state");
        Reject(()=>mixer.Apply(HeroArchive.Empty,status.hash,false,()=>{},s=>true),"disabled mixer overwrite");
        string zip=MenuArchive("new",Vpk(Text,"replacement"));
        Reject(()=>MenuInstall(zip,s=>{throw new Exception("disabled menu reached confirmation");}),"disabled menu overwrite");
        Same(Menu+Off,candy);Same(Heroes+Off,hero);Missing(Menu);Missing(Heroes);
        Change(Menu,false,candy);Change(Heroes,false,hero);
        Check(LegacyCandy.Stops==1,"no worker operation on re-enable");
        Check(!mixer.Inspect().disabled&&!mixer.Inspect().occupied,"mixer restore");
        Check(File.ReadAllBytes(marker).SequenceEqual(menuMarker)&&File.ReadAllBytes(state).SequenceEqual(heroMarker),"markers changed");
        Check(!MenuInstall(zip,s=>false)&&LegacyCandy.Stops==1,"cancelled replacement of legacy package");
        Same(Menu,candy);
        Check(MenuInstall(zip,s=>true)&&LegacyCandy.Stops==2,"legacy worker not retired on pak02 replacement");
        Same(Menu,Vpk(Text,"replacement"));
        string backup=MenuBackup.Latest(marker);
        MenuBackup.Verify(backup);
        Check(MenuInstall(backup,s=>s!=null&&s.Contains(PackInspection.LegacyCounterWarning))&&LegacyCandy.Stops==2,
            "legacy backup restore must warn without restarting");
        Same(Menu,candy);
        MenuPack.RemoveOwned(FileAt(Menu),marker,()=>{});
        Missing(Menu);
        Check(LegacyCandy.Stops==3,"legacy worker not retired on editor removal");
        Console.WriteLine("PASS managed ownership, disabled slot protection, marker preservation and legacy worker shutdown");
    }
    static int Main(string[] args){
        try{
            var dir=new DirectoryInfo(AppDomain.CurrentDomain.BaseDirectory);
            Check(dir.Parent.Name==".build"&&dir.Name.StartsWith("installed-mods-"),"use test-installed-mods.ps1");
            MenuPack.SkipSteamDiscoveryForTests=true;
            TestNames();TestOverlaps();TestReadOnly();TestRaces();TestMatchFeatures();TestManaged();TestProfiles();TestLibrary();TestModCommands();
            TestPlayPanels();
            Console.WriteLine("PASS "+checks+" checks using only synthetic VPKs and profiles");
            if(args.SequenceEqual(new[]{"--copies"}))TestModCopies();
            return 0;
        }catch(Exception e){Console.Error.WriteLine(e);return 1;}
    }
}
