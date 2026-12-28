#if !HERO_MIXER_TESTS
#error The isolated HeroMixer fixture constructor is required.
#endif
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security.Cryptography;

internal static class HeroMixerTests {
    // Independent SHA256 values from the original packs, repacked with
    // tools/panorama.py without the mixer.
    const string Fernando=HeroMixerPacks.Fernando,Verity=HeroMixerPacks.Verity;
    const string Io=HeroMixerPacks.Io,Io2=HeroMixerPacks.Io2,ExceptIo=HeroMixerPacks.ExceptIo;
    const string MixedA=HeroMixerPacks.MixedA,MixedB=HeroMixerPacks.MixedB;
    const string MixedV8="F82BCD0A609C9EC24FA1F0072DC8BB27D2E20ABE531A795A431341A6EF179465";
    const string MixedV9="5FF67912C3D018588C3000B8D88075EBB6BE150A301BCE112E867E8C8D302C75";
    const string MixedV9b="ECE3DB179ACE54C8054F64DE25995F2A893A6A5947592843FC93EC4CC2D2ED8A";
    const string TideFish="models/heroes/tidehunter/tidehunter_fish.vmdl_c";
    const string Wisp="models/heroes/wisp/wisp.vmdl_c";
    const string Ambient="particles/units/heroes/hero_wisp/wisp_ambient_a.vpcf_c";
    static string source,root,data,fixture,slot;
    static readonly string Empty=new string('0',128);
    static readonly Dictionary<string,int> Positions=new Dictionary<string,int>();
    static void Check(bool ok,string why){if(!ok)throw new Exception(why);}
    static string Hash(string file){
        using(var sha=SHA256.Create())
        using(var input=File.OpenRead(file))return BitConverter.ToString(sha.ComputeHash(input)).Replace("-","");
    }
    static void Fails<T>(Action operation,string label) where T:Exception{
        try{operation();}catch(Exception e){if(e is T)return;throw;}
        throw new Exception("Expected failure: "+label);
    }
    static string Select(char all,params string[] overrides){
        char[] v=new string(all,128).ToCharArray();
        foreach(var entry in overrides)v[Positions[entry.Substring(1)]]=entry[0];
        return new string(v);
    }
    static void TestArchive(string name,string selection,string expected,int count){
        string dest=Path.Combine(root,name+".vpk");
        using(var archive=new HeroArchive(selection)){
            var files=new HashSet<string>(archive.Paths,StringComparer.OrdinalIgnoreCase);
            Check(files.Count==count && archive.Paths.Count()==count,name+" path count");
            bool wisp=selection[Positions["wisp"]]!= '0';
            Check(files.Contains(Wisp)==wisp && files.Contains(Ambient)==wisp,name+" Io effect");
            Check(files.Contains("materials/playsin_brood_fish/skin.vmat_c")==selection.Contains('1'),name+" Fernando");
            Check(files.Contains("materials/playsin_verity/smile.vmat_c")==selection.Contains('2'),name+" Verity");
            bool customTide=selection[Positions["tidehunter"]]=='1';
            Check(files.Count(p=>p.Contains("/scales6"))==(customTide?3:0),name+" Tide");
            Check(files.Count(p=>p.StartsWith("materials/models/heroes/tidehunter/")||p.Contains("/anchor9_png_")||
                p.Contains("/fish9_png_"))==(customTide?4:0),name+" Tide equipment");
            Check(files.Contains(TideFish)==customTide,name+" Tide fish grip");
            Check(files.Count(p=>p.StartsWith("models/heroes/tiny/tiny_0"))==(selection[Positions["tiny"]]=='0'?0:4),name+" Tiny");
            Check(files.Contains("models/heroes/chaos_knight/chaos_knight_helmet.vmdl_c")==
                (selection[Positions["chaos_knight"]]!='0'),name+" CK helmet");
            Check(files.Contains("models/heroes/ogre_magi/ogre_magi_hats.vmdl_c")==
                (selection[Positions["ogre_magi"]]!='0'),name+" Ogre hats");
            Check(archive.Build(source,dest)==expected && Hash(dest)==expected,name+" VPK bytes");
        }
        Console.WriteLine("PASS {0} ({1} resources) {2}",name,count,expected);
        File.Delete(dest);
    }
    static void RejectedArchive(string selection){
        Fails<InvalidDataException>(()=>{using(var a=new HeroArchive(selection)){}}, "invalid archive");
    }
    static void TestAllHeroes(string reference){
        string dest=Path.Combine(root,"single.vpk");
        var tested=new HashSet<string>();
        foreach(string row in File.ReadLines(reference)){
            string[] fields=row.Split('\t');
            string style=fields[0],key=fields[3],label=style+key;
            Check((style=="1" && fields[1]==Fernando) || (style=="2" && fields[1]==Verity),label+" reference pack");
            Check(Positions[key]==int.Parse(fields[2]) && tested.Add(label),label+" roster mismatch");
            try{
                using(var archive=new HeroArchive(Select('0',label))){
                    var paths=new HashSet<string>(fields.Skip(5),StringComparer.Ordinal);
                    Check(paths.Count==archive.Paths.Count() && paths.SetEquals(archive.Paths),label+" resource list");
                    Check(archive.Build(source,dest)==fields[4] && Hash(dest)==fields[4],label+" VPK bytes");
                }
            }finally{if(File.Exists(dest))File.Delete(dest);}
            if(tested.Count%32==0)Console.WriteLine("PASS {0}/256 single-hero VPKs",tested.Count);
        }
        Check(tested.Count==256,"Incomplete single-hero coverage");
    }
    static void TestUpdateScope(){
        Check(Positions["tidehunter"]==HeroMixerPacks.TideIndex && Positions["wisp"]==HeroMixerPacks.WispIndex &&
            Positions["tiny"]==HeroMixerPacks.TinyIndex && Positions["bex"]==HeroMixerPacks.BexIndex,"V9c hero indices");
        foreach(string rev in new[]{HeroMixer.RevisionV9,HeroMixer.RevisionV9b}){
            Check(!HeroMixer.NeedsUpdate(null,rev) && !HeroMixer.NeedsUpdate(Empty,rev),"unknown or empty selection");
            foreach(string key in Positions.Keys)foreach(char style in "12"){
                bool changed=key=="tiny" || key=="bex" || (style=='1' && (key=="tidehunter" || key=="wisp"));
                string pick=Select('0',style+key);
                Check(HeroMixer.NeedsUpdate(pick,rev)==changed,"update scope "+style+key);
                Check(!HeroMixer.NeedsUpdate(pick,Fernando+Verity),"already current "+style+key);
            }
        }
        Console.WriteLine("PASS V9 and V9b upgrade offers for all 256 single-hero picks");
    }
    static void TestData(){
        Check(HeroArchive.Available && HeroArchive.Empty==Empty,"resource or count mismatch");
        int last=0;
        foreach(string row in File.ReadAllLines(Path.Combine(HeroArchive.DirectoryPath,"heroes.tsv"))){
            var fields=row.Split('\t');
            int id=int.Parse(fields[0]);
            Check(id>last,"hero ID order");
            Positions.Add(fields[1],Positions.Count);last=id;
        }
        Check(Positions.Count==128,"roster size");
        TestUpdateScope();
        RejectedArchive(Empty);
        RejectedArchive("1");
        RejectedArchive(new string('3',128));
        foreach(string name in new[]{"heroes.tsv","index.tsv","data.bin"}){
            string path=Path.Combine(HeroArchive.DirectoryPath,name);
            long length=new FileInfo(path).Length;
            using(var f=File.Open(path,FileMode.Append))f.WriteByte(42);
            RejectedArchive(Select('1'));
            using(var f=File.OpenWrite(path))f.SetLength(length);
        }
        Console.WriteLine("PASS manifest integrity, empty and invalid selections");
        TestArchive("Wisp",Select('0',"1wisp"),Io,5);
        TestArchive("mixed-A",Select('0',"1wisp","2ogre_magi","1chaos_knight","2tiny","1tidehunter"),MixedA,54);
        TestArchive("mixed-B",Select('0',"2wisp","1ogre_magi","2chaos_knight"),MixedB,25);
        TestArchive("Fernando",Select('1'),Fernando,1439);
        TestArchive("Verity",Select('2'),Verity,1431);
    }

    static HeroMixer Mixer(){
        return new HeroMixer(data,source,fixture);
    }
    static void State(string selection,string hash,bool undo){
        var state=Mixer().Inspect();
        Check(state.selection==selection && state.hash==hash && !state.occupied,"installed state");
        Check(state.rollback==undo,"unexpected undo state for "+hash);
        Check(hash=="-"?!File.Exists(slot):Hash(slot)==hash,"file differs from expected state");
        Check(!Directory.EnumerateFiles(fixture,"*.tmp*").Any(),"uncommitted package");
    }
    static bool Never(string prompt){throw new Exception("Unexpected confirmation");}
    static void Apply(string desired,string previous,bool undo=false){
        int checks=0,questions=0;
        Mixer().Apply(desired,previous,undo,()=>checks++,s=>{questions++;return true;});
        Check(questions==1 && checks>=2,"missing close check or confirmation");
    }
    static void TestMixer(){
        string one=Select('0',"1wisp"),other=Select('0',"2wisp"),rest=Select('1',"0wisp");
        State(Empty,"-",false);
        Fails<IOException>(()=>Mixer().Apply(one,"-",false,()=>{throw new IOException("running");},Never),"running game");
        Fails<IOException>(()=>Mixer().Apply(one,"-",true,()=>{},Never),"undo without history");
        // A different, valid Io package in a neighbouring local test slot.
        string neighbour=Path.Combine(fixture,"pak02_dir.vpk");
        using(var pack=new HeroArchive(other))Check(pack.Build(source,neighbour)==Io2,"neighbour");
        bool warned=false;
        Mixer().Apply(one,"-",false,()=>{},s=>{warned=s.Contains("pak02_dir.vpk");return false;});
        Check(warned,"missing conflicting path warning");
        State(Empty,"-",false);
        int calls=0;
        Fails<IOException>(()=>Mixer().Apply(one,"-",false,()=>{
            if(++calls==2)throw new IOException("game started at confirmation");
        },s=>true),"game started at confirmation");
        Check(calls==2,"post-confirmation gate");
        State(Empty,"-",false);

        // Simulate another writer claiming the slot between preview and commit.
        Fails<IOException>(()=>Mixer().Apply(one,"-",false,()=>{},s=>{
            File.WriteAllText(slot,"foreign package");return true;
        }),"slot race");
        var foreign=Mixer().Inspect();
        Check(foreign.occupied && !foreign.rollback && foreign.selection==null,"foreign ownership");
        Fails<IOException>(()=>Mixer().Apply(one,foreign.hash,false,()=>{},Never),"foreign package");
        Check(File.ReadAllText(slot)=="foreign package","foreign file overwritten");
        File.Delete(slot);
        Console.WriteLine("PASS cancellation, slot race, foreign mod, neighbouring VPK and game guards");

        Apply(one,"-");
        State(one,Io,true);
        Mixer().Apply(one,Io,false,()=>{},Never);
        Fails<IOException>(()=>Mixer().Apply(Empty,"-",false,()=>{},Never),"stale selection");
        using(var locked=File.OpenRead(slot)){
            Fails<IOException>(()=>Mixer().Apply(Empty,Io,false,()=>{},s=>true),"busy slot");
        }
        State(one,Io,true);
        Apply(rest,Io);
        State(rest,ExceptIo,true);
        Apply(Empty,ExceptIo);
        State(Empty,"-",true);
        Apply(Empty,"-",true);
        State(rest,ExceptIo,true);
        Check(Hash(neighbour)==Io2,"neighbouring VPK changed");
        Console.WriteLine("PASS empty -> Io -> all except Io -> remove -> undo, stale and locked slot");
    }
    static void TestInterruptedSwap(){
        string one=Select('0',"1wisp"),other=Select('0',"2wisp");
        Apply(one,"-");
        Apply(other,Io);
        State(other,Io2,true);
        int gates=0;
        Fails<IOException>(()=>Mixer().Apply(Empty,Io2,false,()=>{
            if(++gates==3)throw new IOException("game started before retirement");
        },s=>true),"late game guard");
        Check(gates==3,"retirement check");
        State(other,Io2,true);
        Apply(Empty,Io2,true);
        State(one,Io,true);
        Console.WriteLine("PASS late game guard preserves both installed package and previous undo");
    }
    static void BeginFixture(string name){
        data=Directory.CreateDirectory(Path.Combine(root,name)).FullName;
        fixture=Directory.CreateDirectory(Path.Combine(data,"slot")).FullName;
        slot=Path.Combine(fixture,"pak03_dir.vpk");
        Check(!Directory.EnumerateFileSystemEntries(fixture).Any(),"fixture must start empty");
    }
    static void TestUpgrade(string name,string pack,string pick,string previous,string current,bool mixed,string version="V8",bool stable=false){
        BeginFixture(version+"-"+name);
        Check(Hash(pack)==previous,name+" "+version+" fixture");
        File.Copy(pack,slot);
        if(mixed){
            Check(Mixer().Inspect().occupied,"unknown mixed package without marker must be left alone");
            string id;
            using(var path=new MemoryStream(System.Text.Encoding.UTF8.GetBytes(slot.ToUpperInvariant())))
                id=MenuBackup.Hash(path).Substring(0,20);
            string folder=Directory.CreateDirectory(Path.Combine(data,"HeroMixer",id)).FullName;
            string[] lines={slot,previous,pick,"-",Empty};
            if(version!="V8"){
                string rev=version=="V9b"?HeroMixer.RevisionV9b:HeroMixer.RevisionV9;
                lines=lines.Concat(new[]{rev,rev}).ToArray();
            }
            File.WriteAllLines(Path.Combine(folder,"state.txt"),lines);
        }
        State(pick,previous,mixed);
        if(stable){
            Check(previous==current,name+" expected an unchanged fixture");
            Check(!Mixer().Inspect().updateAvailable,name+" unrelated update offered");
            string candidate=Path.Combine(data,"unchanged.vpk");
            using(var archive=new HeroArchive(pick))
                Check(archive.Build(source,candidate)==previous,name+" unrelated package changed");
            Mixer().Apply(pick,previous,false,()=>{},Never);
            State(pick,previous,mixed);
            if(mixed){
                Apply(Empty,previous,true);
                State(Empty,"-",true);
                Apply(Empty,"-",true);
                State(pick,previous,true);
                Check(!Mixer().Inspect().updateAvailable,name+" unrelated update offered after undo");
            }
            Console.WriteLine("PASS {0} {1} unchanged, no update or unwanted replacement",name,version);
            return;
        }
        Check(previous!=current,name+" expected an updated fixture");
        Check(Mixer().Inspect().updateAvailable,name+" upgrade not offered");
        Apply(pick,previous);
        State(pick,current,true);
        Check(!Mixer().Inspect().updateAvailable,name+" still offered after update");
        Apply(Empty,current,true);
        State(pick,previous,true);
        Check(Mixer().Inspect().updateAvailable,name+" upgrade lost after undo");
        Apply(Empty,previous,true);
        State(pick,current,true);
        Check(!Mixer().Inspect().updateAvailable,name+" update offered after redo");
        Console.WriteLine("PASS {0} {1} -> V9c -> {1} -> V9c with an unchanged recipe",name,version);
    }
    static int Main(string[] args){
        try{
            var dir=new DirectoryInfo(AppDomain.CurrentDomain.BaseDirectory);
            Check(dir.Parent.Name==".build" && dir.Name.StartsWith("hero-mixer-tests-"),"use test-hero-mixer.ps1");
            root=dir.FullName;source=Path.GetFullPath(args[0]);
            TestData();
            if(args.Length>1)TestAllHeroes(args[1]);
            BeginFixture("apply");
            TestMixer();
            BeginFixture("interrupt");
            TestInterruptedSwap();
            if(args.Length>2){
                TestUpgrade("Fernando",Path.Combine(args[2],"io","pak03_dir.vpk"),Select('1'),HeroMixer.FernandoV8,Fernando,false);
                TestUpgrade("Verity",Path.Combine(args[2],"verity","pak03_dir.vpk"),Select('2'),HeroMixer.VerityV8,Verity,false);
                TestUpgrade("mixed",Path.Combine(root,"v8-mixed.vpk"),Select('0',"2wisp","1ogre_magi","2chaos_knight"),MixedV8,MixedB,true);
            }
            for(int n=3;n<args.Length;n++){
                bool v9b=n==4;
                string version=v9b?"V9b":"V9",prefix=version.ToLowerInvariant()+"-";
                TestUpgrade("Fernando",Path.Combine(args[n],"io","pak03_dir.vpk"),Select('1'),
                    v9b?HeroMixer.FernandoV9b:HeroMixer.FernandoV9,Fernando,false,version);
                string verity=Path.Combine(args[n],"verity","pak03_dir.vpk");
                if(v9b)Check(Hash(verity)==HeroMixer.VerityV9,"V9b Verity differs from V9");
                else TestUpgrade("Verity",verity,Select('2'),HeroMixer.VerityV9,Verity,false,version);
                TestUpgrade("mixed",Path.Combine(root,prefix+"fernando.vpk"),
                    Select('0',"1wisp","2ogre_magi","1chaos_knight","2tiny","1tidehunter"),
                    v9b?MixedV9b:MixedV9,MixedA,true,version);
                foreach(string kind in new[]{"stock","verity"}){
                    string pack=Path.Combine(root,prefix+kind+".vpk");
                    string pick=Select('0',"2wisp","1ogre_magi","2chaos_knight",kind=="stock"?"0tidehunter":"2tidehunter");
                    string unchanged=Hash(pack);
                    TestUpgrade("mixed-"+kind,pack,pick,unchanged,unchanged,true,version,true);
                }
            }
            return 0;
        }catch(Exception e){Console.Error.WriteLine(e);return 1;}
    }
}
