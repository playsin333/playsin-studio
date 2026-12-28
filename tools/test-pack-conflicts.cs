using System;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using System.Text;
using System.Web.Script.Serialization;

// No real registry, running worker, Steam discovery, user profile or installed mod.
internal static class LegacyCandy {
    internal static void Stop(){throw new InvalidOperationException();}
}

internal static class PackConflictTests {
    const string Entry="game/dota_russian/pak02_dir.vpk";
    const string Sound="sounds/vo/announcer_killing_spree/announcer_1stblood_01.vsnd_c";
    const string Text="resource/localization/dota_english.txt";
    const string Hero="models/heroes/test/test.vmdl_c";
    static string root,game,profile,assets,dest,marker,folder;
    static int checks;
    static void Check(bool ok,string name){if(!ok)throw new Exception(name);checks++;}
    static void Refuses(Action f,string name){
        try{f();}catch(InvalidDataException){checks++;return;}catch(IOException){checks++;return;}
        throw new Exception("Unexpected acceptance: "+name);
    }
    static string Json(object result){return new JavaScriptSerializer().Serialize(result);}
    static byte[] Vpk(string path,byte[] body,int archive=32767,bool preload=false){
        int slash=path.LastIndexOf('/'),dot=path.LastIndexOf('.');
        using(var tree=new MemoryStream())
        using(var writer=new BinaryWriter(tree))
        using(var file=new MemoryStream())
        using(var output=new BinaryWriter(file)){
            writer.Write(Encoding.UTF8.GetBytes(path.Substring(dot+1)+"\0"+path.Substring(0,slash)+"\0"+path.Substring(slash+1,dot-slash-1)+"\0"));
            writer.Write(~PackInspection.Update(UInt32.MaxValue,body,0,body.Length));
            writer.Write((ushort)(preload?body.Length:0));writer.Write((ushort)archive);
            writer.Write(0);writer.Write(preload?0:body.Length);writer.Write(UInt16.MaxValue);
            if(preload)writer.Write(body);
            writer.Write(new byte[3]);
            output.Write(0x55aa1234);output.Write(2);output.Write((int)tree.Length);
            bool inline=!preload&&archive==32767;
            output.Write(inline?body.Length:0);output.Write(new byte[12]);output.Write(tree.ToArray());
            if(inline)output.Write(body);
            return file.ToArray();
        }
    }
    static string Zip(string name,params object[] pairs){
        string path=Path.Combine(root,name+".zip");
        using(var archive=ZipFile.Open(path,ZipArchiveMode.Create)){
            for(int i=0;i<pairs.Length;i+=2){
                byte[] value=(byte[])pairs[i+1];
                using(var output=archive.CreateEntry((string)pairs[i]).Open())output.Write(value,0,value.Length);
            }
        }
        return path;
    }
    static string Put(string name,byte[] data){
        string path=Path.Combine(folder,name);
        File.WriteAllBytes(path,data);
        return path;
    }
    static string Warning(string zip){
        string value=null;bool ran=false;
        PackInspection.WithValidatedEntry(zip,assets,false,dest,(entry,text)=>{ran=true;value=text;});
        Check(ran,"no install callback");
        return value;
    }
    static bool Install(string zip,Func<string,bool> confirm,Action<string> onInstalled=null){
        var method=typeof(MenuPack).GetMethod("InstallChecked",BindingFlags.Static|BindingFlags.NonPublic);
        try{return (bool)method.Invoke(null,new object[]{zip,dest,marker,assets,"test",false,confirm,null,onInstalled});}
        catch(TargetInvocationException ex){throw ex.InnerException;}
    }
    static string Report(string file){return Json(PackInspection.Inspect(file,game,assets,profile));}
    static void Main(){
        MenuPack.SkipSteamDiscoveryForTests=true;
        root=Directory.CreateDirectory(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"fixture")).FullName;
        profile=Directory.CreateDirectory(Path.Combine(root,"data")).FullName;
        assets=Directory.CreateDirectory(Path.Combine(root,"assets")).FullName;
        game=Path.Combine(root,"fake-game");dest=MenuPack.Slot(game);marker=Path.Combine(profile,"menu-owned.txt");
        folder=Directory.CreateDirectory(Path.GetDirectoryName(dest)).FullName;
        string modules=Directory.CreateDirectory(Path.Combine(root,"modules")).FullName;
        File.WriteAllText(Path.Combine(assets,"sound-events.json"),"{\"announcer_1stblood_01\":\"Test\"}");
        using(var zip=new GZipStream(File.Create(Path.Combine(assets,"hero-voices.json.gz")),CompressionMode.Compress))
            zip.Write(Encoding.ASCII.GetBytes("{}"),0,2);
        File.WriteAllBytes(Path.Combine(modules,"announcer-pcm.header"),new byte[40]);
        byte[] sound=new byte[44];sound[8]=1;sound[28]=4;
        BitConverter.GetBytes((float)(1/44100.0)).CopyTo(sound,12);
        byte[] voice=Vpk(Sound,sound),other=Vpk(Sound.ToUpperInvariant(),new byte[]{7});
        byte[] hero=Vpk(Hero,new byte[]{3}),text=Vpk(Text,new byte[]{9});
        string wanted=Zip("studio",Entry,voice),old=Zip("old",Entry,text);
        foreach(string name in new[]{"pAk01_DIR.VPK","pak01.vpk","pak01_000.vpk","pak01_99999.vpk","pak01_nonstandard.vpk","pak01_x_dir.vpk","pak45_000.vpk"})
            Put(name,other);
        Check(Warning(wanted)==null,"stock or volume counted");
        string mixer=Put("pak03_dir.vpk",hero);
        Check(PackInspection.MixerWarning(mixer,new[]{Hero,Sound})==null,"own mixer slot or stock counted");
        string pak45=Put("pak45_dir.vpk",other);
        string warning=Warning(wanted);
        Check(warning!=null&&warning.Contains("pak45_dir.vpk")&&warning.ToLowerInvariant().Contains(Sound)&&!warning.Contains("pak01"),"pak45 not in warning");
        Action<string> unexpected=hash=>{throw new Exception("Hash reported for a cancelled or rejected install");};
        Check(!Install(wanted,msg=>msg==null,unexpected)&&!File.Exists(dest)&&!File.Exists(marker),"cancelled install changed slot");
        string mixed=PackInspection.MixerWarning(mixer,new[]{Hero,Sound.Replace('/','\\')});
        Check(mixed.Contains("pak45")&&!mixed.Contains("pak03")&&!mixed.Contains("pak01"),"path-only mixer report");
        Check(Report(wanted).Contains("\"changed\":1"),"missing different bytes");
        Put("pak45_dir.vpk",Vpk(Sound,sound,32767,true));
        Check(Warning(wanted)==null&&Report(wanted).Contains("\"duplicates\":1"),"preloaded duplicate");
        var wrongSize=Vpk(Sound,sound);
        // Simulate a stale directory entry without touching any installed archive.
        int crcStart=28+Encoding.UTF8.GetByteCount(Sound)+1;
        BitConverter.GetBytes(sound.Length-1).CopyTo(wrongSize,crcStart+12);
        Put("pak45_dir.vpk",wrongSize);
        Check(Report(wanted).Contains("\"changed\":1"),"same checksum field but different length");
        Put("pak45_dir.vpk",other);
        Put("pak02_dir.vpk",text);
        Check(Report(wanted).Contains("\"target\":\"occupied\""),"foreign pak02 without overlap not flagged");
        Refuses(()=>Install(wanted,msg=>true,unexpected),"replace foreign pak02");
        Refuses(()=>MenuPack.RemoveOwned(dest,marker,null),"retire foreign pak02");
        Check(File.ReadAllBytes(dest).SequenceEqual(text),"changed foreign pak02");
        File.Delete(dest);
        Check(Install(old,msg=>true),"fresh owned install");
        string snapshot=File.ReadAllText(marker);
        Check(Report(wanted).Contains("\"target\":\"installed\"")&&Warning(wanted).Contains("Надписи на английском"),"loss of old module not reported");
        Check(Warning(wanted).Contains("Добавятся ресурсы в pak02 — 1. Звуки (1)."),"new resources not reported");
        string edited=Zip("edited",Entry,Vpk(Text,new byte[]{8}));
        string diff=Warning(edited);
        Check(diff.Contains("Изменятся ресурсы в pak02 — 1. Надписи на английском (1).")&&!diff.Contains("исчезнут")&&!diff.Contains("Добавятся"),"changed resource counted twice");
        Check(Warning(old)==null,"current package counted as another mod");
        string committed=null;
        Check(Install(wanted,msg=>msg.Contains("pak45"),hash=>committed=hash),"authorized replacement");
        using(var input=new MemoryStream(voice))
            Check(committed==MenuBackup.Hash(input),"reported hash does not match the authorized package");
        Refuses(()=>ProjectRemoval.PerformChecked(profile,dest,true,false,snapshot),"stale removal");
        Check(File.ReadAllBytes(dest).SequenceEqual(voice),"stale confirmation removed new pack");
        Refuses(()=>ProjectRemoval.Perform(profile,pak45,true,false),"remove pak45");
        Check(PackInspection.InstalledReport(game,profile).Contains("pak45_dir.vpk"),"installed report omits pak45");
        MenuPack.RemoveOwned(dest,marker,null);
        Check(!File.Exists(dest)&&!File.Exists(marker)&&MenuBackup.Latest(marker)!=null,"backup/retirement");
        MenuBackup.Verify(MenuBackup.Latest(marker));
        Check(File.ReadAllBytes(pak45).SequenceEqual(other)&&File.ReadAllBytes(mixer).SequenceEqual(hero),"altered adjacent mods");

        string external=Zip("external","my mod/pak99_dir.vpk",hero);
        Check(Report(external).Contains("\"readOnly\":true")&&Report(external).Contains("pak03_dir.vpk"),"foreign ZIP comparison");
        Check(!Report(mixer).Contains("\"name\":\"pak03_dir.vpk\""),"source compared with itself");
        string multi=Zip("two",Entry,voice,"game/dota_russian/pak45_dir.vpk",other);
        Check(Report(multi).Contains("\"readOnly\":true")&&Report(multi).Contains("Повторов"),"conflicting ZIP members");
        Refuses(()=>Install(multi,msg=>true),"partial install of multi-VPK ZIP");
        Refuses(()=>Install(external,msg=>true),"foreign ZIP install");
        var bad=(byte[])voice.Clone();bad[bad.Length-1]^=1;
        string broken=Zip("corrupt",Entry,bad);
        Refuses(()=>Install(broken,msg=>true,unexpected),"corrupt ZIP accepted");
        string failed=Report(broken);
        Check(failed.Contains("\"problem\":\"CRC")&&failed.Contains("\"state\":\"rejected\""),"invalid CRC disguised as passed");
        string custom=Zip("nonstudio",Entry,hero);
        Check(Report(custom).Contains("\"readOnly\":true"),"foreign resource in a canonical ZIP");
        Refuses(()=>Install(custom,msg=>true),"foreign resource install");
        string ambiguous=Zip("ambiguous",Entry,voice,Entry.Replace('/','\\'),voice);
        Refuses(()=>Report(ambiguous),"duplicate VPK via backslash alias");
        Refuses(()=>Install(ambiguous,msg=>true),"duplicate VPK install");
        string split=Put("pak55_dir.vpk",Vpk(Hero,new byte[]{1,2},13));
        Check(Report(split).Contains("pak55_013.vpk"),"missing volume");
        Put("pak55_013.vpk",new byte[]{1});
        Check(Report(split).Contains("pak55_013.vpk"),"truncated volume");
        Put("pak55_013.vpk",new byte[]{1,2});
        Check(!Report(split).Contains("pak55_013.vpk"),"valid volume marked missing");
        string chunks=Zip("split","mods/pak55_dir.vpk",File.ReadAllBytes(split),"mods/pak55_013.vpk",new byte[]{1,2});
        Check(!Report(chunks).Contains("pak55_013.vpk"),"archive chunk treated as a directory");
        Put("pak98_dir.vpk",new byte[]{1});
        Check(Warning(wanted).Contains("pak98_dir.vpk"),"unreadable package omitted");
        Check(!File.Exists(dest)&&!File.Exists(marker),"read-only inspections installed files");
        Console.WriteLine("PASS "+checks+" isolated VPK/ZIP checks, including pak01, pak02, pak03, pak45 and removal.");
    }
}
