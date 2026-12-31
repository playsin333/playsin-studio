using System;
using System.IO;
using System.Linq;

internal static partial class InstalledModTests {
    // The test runner supplies isolated copies of a lobby, a hero pack and a
    // voice pack. The only ownership record we create belongs to this fixture.
    static void TestModCopies(){
        Fixture("copied-mods");
        var inputs=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"inputs");
        var originals=new[]{Menu,Heroes,Voice}.ToDictionary(n=>n,n=>{
            var source=Path.Combine(inputs,n);
            File.Copy(source,FileAt(n));
            using(var f=File.OpenRead(source))return MenuBackup.Hash(f);
        });
        File.WriteAllLines(marker,new[]{FileAt(Menu),originals[Menu]});
        var mods=Scan();
        Check(mods.Count==3,"missing copied packages");
        foreach(var m in mods){
            Console.WriteLine("{0} {1} {2} entries, {3} overlapping packages",m.name,m.title,m.count,m.overlaps.Count);
            Check(m.enabled&&m.blocked==null&&m.hash==originals[m.name]&&m.count>0,m.name+" blocked: "+m.blocked);
        }
        Check(mods.Single(m=>m.name==Menu).owner=="studio"&&mods.Single(m=>m.name==Voice).owner=="external","ownership");
        bool accept=true;
        Func<string,bool> run=cmd=>InstalledModsManager.Completed(InstalledModsManager.Execute(game,data,cmd,
            cmd=="install"?Path.Combine(inputs,Voice):null,()=>{},s=>accept,m=>accept));
        Check(run("profileSave:Исходный набор"),"save original");
        var profile=ModProfiles.List(game,data,mods).Single();
        Reject(()=>run("install"),"duplicate copied VPK");
        accept=false;
        Check(!run("remove:"+Voice+":1:"+originals[Voice]),"cancel external removal");
        accept=true;
        foreach(var name in new[]{Heroes,Menu})
            Check(run("toggle:"+name+":1:"+originals[name]),"toggle "+name);
        Check(Scan().Single(m=>m.enabled).name==Voice,"only external package active");
        using(var held=File.OpenRead(FileAt(Heroes+Off)))
            Reject(()=>run("profileApply:"+profile.id),"locked second package");
        Check(Scan().Single(m=>m.enabled).name==Voice,"profile rollback");
        Check(run("profileApply:"+profile.id),"restore original selection");
        Check(run("remove:"+Voice+":1:"+originals[Voice]),"move external package to trash");
        var item=ModLibrary.List(game,data).Single();
        Check(item.canPurge&&item.hash==originals[Voice]&&item.blocked==null,"trash receipt");
        Check(ModProfiles.List(game,data).Single().blocked!=null,"missing voice in profile");
        Check(run("install"),"install external copy in free slot");
        const string imported="pak04_dir.vpk";
        var afterInstall=Scan();
        Check(afterInstall.Single(m=>m.name==imported).hash==originals[Voice],"installed bytes");
        var pending=ModLibrary.List(game,data,afterInstall).Single();
        Check(pending.canPurge&&pending.blocked!=null&&pending.blocked.Contains(imported),"duplicate restore warning");
        Reject(()=>run("restore:"+item.id+":"+item.hash),"duplicate restore");
        Check(run("remove:"+imported+":1:"+originals[Voice]),"remove installed copy");
        var duplicate=ModLibrary.List(game,data).Single(m=>m.name==imported);
        Check(run("purge:"+duplicate.id+":"+duplicate.hash),"purge duplicate");
        Check(run("restore:"+item.id+":"+item.hash),"restore original voice");
        var final=Scan();
        Check(final.Count==3&&final.All(m=>m.enabled&&m.hash==originals[m.name]&&m.blocked==null),"round-trip hashes");
        Check(!ModLibrary.List(game,data).Any()&&ModProfiles.List(game,data,final).Single().blocked==null,"final catalog");
        Console.WriteLine("PASS isolated VPK copies, profile rollback, duplicate detection, install, trash, purge and restore");
        var old=final.Single(m=>m.name==Menu);
        if(old.playIssue=="old"||old.playIssue=="levels"){
            Check(MenuPack.CanRepairPlayPanel(game,data,Menu,old.playIssue),"isolated copy eligible");
            Check(Repair(s=>true),"isolated copy repair");
            var backup=MenuBackup.Latest(marker);
            MenuBackup.Verify(backup);
            Check(Path.GetFileNameWithoutExtension(backup)==originals[Menu],"exact original backup");
            var repaired=Scan();
            Check(repaired.Where(m=>m.name!=Menu).Count(m=>m.hash==originals[m.name]&&m.enabled)==2,"adjacent copies changed");
            var current=repaired.SingleOrDefault(m=>m.name==Menu);
            Check(current==null?!File.Exists(marker):current.owner=="studio"&&current.blocked==null&&
                current.playIssue==null&&current.count<old.count&&current.features["includeLobby"]==old.features["includeLobby"],
                "isolated pak02 still overrides the panel or lost the lobby");
            Console.WriteLine("PASS isolated pak02 repair ({0}), {1} -> {2} entries, original backup verified",
                old.playIssue,old.count,current==null?0:current.count);
        }
    }
}
