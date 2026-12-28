using System;
using System.IO;
using System.Linq;

internal static partial class InstalledModTests {
    static void TestModCommands(){
        Fixture("bridge");
        var source=Path.Combine(root,"voice.vpk");
        byte[] voice=Vpk(Sound,"local"),hero=Vpk(Hero,"original hero");
        File.WriteAllBytes(source,voice);
        Put(Heroes,hero);
        bool accept=true,running=false;
        Action closed=()=>{if(running)throw new IOException("Game open");};
        Func<string,string> send=command=>InstalledModsManager.Execute(game,data,command,
            command=="install"?source:null,closed,q=>accept,m=>accept);
        Func<string,bool> done=command=>InstalledModsManager.Completed(send(command));
        Reject(()=>send("install:"+source),"no source from WebView");
        Reject(()=>send("purge:..:bad"),"no path via trash id");
        Reject(()=>send("remove:pak03_dir.vpk:invalid:"+Hash(hero)),"no invalid state");
        Check(!InstalledModsManager.Completed(InstalledModsManager.Execute(game,data,"install",null,closed,q=>true,Never)),"cancel file picker");
        accept=false;
        Check(!done("install")&&Scan().Count==1,"cancelled install");
        accept=true;
        const string file="pak04_dir.vpk";
        Check(done("install")&&Row(file).hash==Hash(voice),"native install");
        string profileName="Для стрима: Дота";
        Check(done("profileSave:"+profileName),"save");
        var profile=ModProfiles.List(game,data,Scan()).Single();
        Check(profile.name==profileName&&profile.enabled==2,"reload profile");
        Check(done("toggle:"+file+":1:"+Hash(voice))&&!Row(file,false).enabled,"toggle off");
        Check(done("remove:"+file+":0:"+Hash(voice))&&Scan().Count==1,"remove dormant mod");
        var item=ModLibrary.List(game,data).Single();
        Check(item.canPurge&&!item.enabled&&item.blocked==null,"trash state");
        Check(ModProfiles.List(game,data).Single().blocked!=null,"missing profile entry");
        Reject(()=>send("profileApply:"+profile.id),"missing mod");
        string args=item.id+":"+item.hash;
        running=true;
        Reject(()=>send("restore:"+args),"running restore");
        Reject(()=>send("purge:"+args),"running purge");
        running=false;
        Check(done("restore:"+args)&&!Row(file,false).enabled,"restored inactive");
        Check(done("profileApply:"+profile.id)&&Row(file).enabled,"reactivated");
        Check(done("remove:"+file+":1:"+Hash(voice)),"delete active");
        Reject(()=>send("purge:"+args),"stale receipt");
        item=ModLibrary.List(game,data).Single();
        args=item.id+":"+item.hash;
        accept=false;
        Check(!done("purge:"+args)&&ModLibrary.List(game,data).Count==1,"cancel permanent delete");
        accept=true;
        Check(done("purge:"+args)&&ModLibrary.List(game,data).Count==0,"purge");
        running=true;
        Check(done("profileDelete:"+profile.id)&&ModProfiles.List(game,data).Count==0,"delete profile only");
        Check(File.ReadAllBytes(source).SequenceEqual(voice),"source preserved");
        Same(Heroes,hero);
        Console.WriteLine("PASS UI command routing, isolated VPK > profile > trash > restore > apply > purge");
    }
}
