using System;
using System.IO;
using System.Linq;
using System.Text;

internal static partial class InstalledModTests {
    static void TestLibrary(){
        Action closed=()=>{};
        Func<string,bool> yes=text=>true,no=text=>false,unexpected=text=>{throw new Exception("Unexpected confirmation "+text);};
        const string first="pak04_dir.vpk",fourth="pak07_dir.vpk";
        Fixture("library");
        LegacyCandy.Stops=0;
        byte[] voice=Build(32767,2,Sound,"testing"),alt=Vpk(Sound,"different"),hero=Vpk(Hero,"hero");
        var hash=Hash(voice);
        string source=Path.Combine(root,"third-party.VPK");
        File.WriteAllBytes(source,voice);
        Func<Func<string,bool>,string> install=confirm=>ModLibrary.Install(game,data,source,closed,confirm);
        Reject(()=>ModLibrary.Install(game,data,source+".zip",closed,unexpected),"foreign extension");
        Reject(()=>ModLibrary.Install(game,data,Path.Combine(game,"game","dota","pak01_dir.vpk"),closed,unexpected),"stock file");
        using(MenuPack.LockSlot(Path.Combine(data,"installed-mods")))Reject(()=>install(unexpected),"other instance");
        foreach(byte[] invalid in new[]{new byte[28],Build(1,0,Sound,"chunk"),voice.Concat(new byte[]{1}).ToArray()}){
            File.WriteAllBytes(source,invalid);Reject(()=>install(unexpected),"invalid package");
        }
        byte[] corrupt=(byte[])voice.Clone();corrupt[corrupt.Length-1]^=1;
        File.WriteAllBytes(source,corrupt);
        Reject(()=>install(unexpected),"bad CRC");
        File.WriteAllBytes(source,voice);
        Check(install(no)=="Изменения отменены.","install cancellation");
        Reject(()=>install(s=>{File.WriteAllBytes(source,hero);return true;}),"source replaced after prompt");
        Missing(first);
        File.WriteAllBytes(source,voice);
        Reject(()=>install(s=>{Put(first+Off,alt);return true;}),"occupied after prompt");
        Same(first+Off,alt);Missing(first);
        Put("pak005.vpk",alt);Put("pak06_000.vpk",alt);
        int guards=0;
        Reject(()=>ModLibrary.Install(game,data,source,()=>{if(++guards==3)throw new IOException("Dota appeared");},yes),"late game start");
        Missing(fourth);Check(!Directory.EnumerateFiles(folder,"*.tmp").Any(),"uncommitted stage");
        Check(install(s=>{
            Check(s.Contains("pak005.vpk")&&s.Contains(fourth)&&s.Contains("Озвучка диктора"),"slot and conflict preview");
            return true;
        }).Contains(fourth),"installed into reserved slot");
        Same(fourth,voice);
        Check(File.ReadAllBytes(source).SequenceEqual(voice),"source altered");
        Reject(()=>install(unexpected),"duplicate active package");
        Change(fourth,true,voice);
        Reject(()=>install(unexpected),"duplicate disabled package");
        Reject(()=>ModLibrary.Remove(game,data,"pak0090_dir.vpk",false,hash,closed,unexpected),"reserved translation");
        Reject(()=>ModLibrary.Remove(game,data,"pak01_dir.vpk",true,hash,closed,unexpected),"stock protection");
        Reject(()=>ModLibrary.Remove(game,data,fourth,true,hash,closed,unexpected),"stale enabled");
        Reject(()=>ModLibrary.Remove(game,data,fourth,false,Hash(alt),closed,unexpected),"stale hash");
        ModLibrary.Remove(game,data,fourth,false,hash,closed,s=>{
            Check(s.Contains("сторонний пакет")&&s.Contains(fourth+Off),"external removal notice");
            return false;
        });
        Same(fourth+Off,voice);
        Check(ModLibrary.List(game,data).Count==0,"trash after cancellation");
        ModLibrary.Remove(game,data,fourth,false,hash,closed,yes);
        Missing(fourth);Missing(fourth+Off);
        var item=ModLibrary.List(game,data).Single();
        Check(item.canPurge&&!item.enabled&&item.hash==hash&&item.name==fourth&&item.bytes==voice.Length&&item.blocked==null,"trash disabled record");
        string trash=Directory.EnumerateFiles(folder,"*"+item.id).Single();
        Check(File.ReadAllBytes(trash).SequenceEqual(voice),"trash payload changed");
        Put("pak10_dir.vpk"+Off,voice);
        var duplicate=ModLibrary.List(game,data,Scan()).Single();
        Check(duplicate.canPurge&&duplicate.blocked!=null&&duplicate.blocked.Contains("pak10_dir.vpk"+Off),"disabled duplicate notice");
        Reject(()=>ModLibrary.Restore(game,data,item.id,hash,closed,unexpected),"duplicate before restore");
        Same("pak10_dir.vpk"+Off,voice);
        File.Delete(FileAt("pak10_dir.vpk"+Off));
        Check(ModLibrary.List(game,data).Single().blocked==null,"restore not re-enabled");
        Reject(()=>ModLibrary.Restore(game,data,"../"+item.id,hash,closed,unexpected),"unexpected id");
        Reject(()=>ModLibrary.Purge(game,data,item.id,Hash(hero),closed,unexpected),"stale purge hash");
        ModLibrary.Restore(game,data,item.id,hash,closed,no);
        Missing(fourth+Off);
        ModLibrary.Restore(game,data,item.id,hash,closed,yes);
        Same(fourth+Off,voice);
        Check(ModLibrary.List(game,data).Count==0&&!File.Exists(trash),"orphan restored item");
        ModLibrary.Remove(game,data,fourth,false,hash,closed,yes);
        item=ModLibrary.List(game,data).Single();
        Reject(()=>ModLibrary.Restore(game,data,item.id,hash,closed,s=>{Put(fourth,hero);return true;}),"restore destination collision");
        Same(fourth,hero);Missing(fourth+Off);
        var occupied=ModLibrary.List(game,data).Single();
        Check(occupied.blocked!=null&&occupied.canPurge,"occupied slot prevents restore only");
        Reject(()=>ModLibrary.Restore(game,data,item.id,hash,closed,unexpected),"already occupied");
        ModLibrary.Purge(game,data,item.id,hash,closed,no);
        Check(ModLibrary.List(game,data).Count==1,"purge cancelled");
        ModLibrary.Purge(game,data,item.id,hash,closed,s=>{Check(s.Contains("навсегда"),"no permanent delete warning");return true;});
        Same(fourth,hero);
        Check(ModLibrary.List(game,data).Count==0,"purge left trash item");
        Reject(()=>ModLibrary.Purge(game,data,item.id,hash,closed,unexpected),"untracked id");

        Fixture("trash-tamper");
        Put(Voice,voice);
        Reject(()=>ModLibrary.Remove(game,data,Voice,true,hash,closed,s=>{Put(Voice,alt);return true;}),"source changed during remove");
        Same(Voice,alt);
        Put(Voice,voice);
        guards=0;
        Reject(()=>ModLibrary.Remove(game,data,Voice,true,hash,()=>{if(++guards==3)throw new IOException("game");},yes),"late game at remove");
        Same(Voice,voice);
        ModLibrary.Remove(game,data,Voice,true,hash,closed,yes);
        item=ModLibrary.List(game,data).Single();
        trash=Directory.EnumerateFiles(folder,"*"+item.id).Single();
        Reject(()=>ModLibrary.Purge(game,data,item.id,hash,closed,s=>{File.WriteAllBytes(trash,alt);return true;}),"changed purge payload");
        Check(!ModLibrary.List(game,data).Single().canPurge,"tampered item allowed");
        Reject(()=>ModLibrary.Restore(game,data,item.id,hash,closed,unexpected),"tampered restore");
        File.WriteAllBytes(trash,voice);
        var receipt=Path.Combine(data,"ModTrash",item.id+".txt");
        File.WriteAllText(receipt,"corrupt");
        Reject(()=>ModLibrary.Purge(game,data,item.id,hash,closed,unexpected),"forged receipt");
        Check(File.ReadAllBytes(trash).SequenceEqual(voice),"unverified file removed");
        Check(LegacyCandy.Stops==0,"external worker affected");

        Fixture("trash-ownership");
        byte[] candy=Vpk(Candy,"layout",Script,"tracker");
        Put(Menu,candy);File.WriteAllLines(marker,new[]{FileAt(Menu),Hash(candy)});
        Put(Heroes,hero);
        string key=Hash(Encoding.UTF8.GetBytes(FileAt(Heroes).ToUpperInvariant())).Substring(0,20);
        string state=Path.Combine(Directory.CreateDirectory(Path.Combine(data,"HeroMixer",key)).FullName,"state.txt");
        File.WriteAllLines(state,new[]{FileAt(Heroes),Hash(hero),new string('1',128),"-",HeroArchive.Empty});
        foreach(string name in new[]{Menu,Heroes}){
            var before=Row(name);
            using(InstalledModsManager.SlotLock(name,game,data))
                Reject(()=>ModLibrary.Remove(game,data,name,true,before.hash,closed,unexpected),"owned editor lock");
            ModLibrary.Remove(game,data,name,true,before.hash,closed,yes);Missing(name);
            item=ModLibrary.List(game,data).Single();
            Check(item.enabled&&item.title==before.title,"title or enabled lost");
            ModLibrary.Restore(game,data,item.id,before.hash,closed,yes);
            var after=Row(name);
            Check(after.hash==before.hash&&after.owner=="studio"&&after.title==before.title,"ownership not preserved");
        }
        Check(LegacyCandy.Stops==1,"retire the worker only on removal");

        Fixture("library-slot-limit");
        source=Path.Combine(root,"mod.vpk");
        File.WriteAllBytes(source,hero);
        for(int i=4;i<=99;i++)if(i!=45&&i!=90)Put("pak"+i.ToString("00")+"_dir.vpk"+Off,alt);
        Reject(()=>install(unexpected),"reserved slots assigned");
        Missing(Voice);Missing("pak90_dir.vpk");
        Console.WriteLine("PASS third-party installs, free slots, collisions, trash, restore, purge and ownership");
    }
}
