using System;
using System.IO;
using System.Linq;

internal static partial class InstalledModTests {
    static void TestProfiles(){
        Fixture("profiles");
        Action closed=()=>{};
        Func<string,bool> ok=prompt=>true,cancel=prompt=>false,unexpected=prompt=>{throw new Exception("Unexpected prompt: "+prompt);};
        Check(ModProfiles.List(game,data).Count==0,"empty profile list");
        Reject(()=>ModProfiles.Save(game,data,"Пусто",ok),"no packages to save");
        foreach(var name in new[]{null,"  ","../test","x\\y",new string('a',41),"q\nz","name\t"})
            Reject(()=>ModProfiles.Save(game,data,name,ok),"invalid profile name");
        byte[] left=Vpk(Text,"A"),right=Vpk(Text,"B"),third=Vpk(Text,"C"),extra=Vpk(Sound,"unchanged");
        Put(Menu,left);Put(Heroes,right);Put(Voice+Off,third);
        ModProfiles.Save(game,data,"  Для стрима: Дота  ",ok);
        var profile=ModProfiles.List(game,data,Scan()).Single();
        Check(profile.name=="Для стрима: Дота"&&profile.enabled==2&&profile.disabled==1&&profile.blocked==null,"saved states and colon in label");
        Check(ModProfiles.List(Path.Combine(root,"other"),data).Count==0,"cross-game profile");
        string file=Directory.GetFiles(Path.Combine(data,"ModProfiles")).Single();
        var original=File.ReadAllText(file);
        Check(!original.Contains(folder)&&original.Contains(Hash(left)),"digest identity and no game path");
        ModProfiles.Save(game,data,"для стрима: Дота",cancel);
        ModProfiles.Delete(game,data,profile.id,cancel);
        Check(File.ReadAllText(file)==original,"cancelled profile actions");
        Reject(()=>ModProfiles.Delete(game,data,"../foo",unexpected),"invalid delete");
        ModProfiles.Apply(game,data,profile.id,closed,unexpected);
        Change(Menu,true,left);Change(Heroes,true,right);Change(Voice,false,third);
        Put("pak52.vpk",extra);
        ModProfiles.Save(game,data,"Игра",ok);
        var alt=ModProfiles.List(game,data).Single(p=>p.name=="Игра");
        Check(alt.enabled==2&&alt.disabled==2,"second profile");
        string preview=null;
        ModProfiles.Apply(game,data,profile.id,closed,prompt=>{preview=prompt;return false;});
        Check(preview!=null&&preview.Contains(Menu+" / "+Heroes)&&preview.Contains("различий 1")&&
            !preview.Contains(" / "+Voice)&&preview.Contains("вне профиля"),"projected active conflicts");
        Same(Menu+Off,left);Same(Heroes+Off,right);Same(Voice,third);
        Reject(()=>ModProfiles.Apply(game,data,profile.id,()=>{throw new IOException("Game open");},unexpected),"running");
        using(MenuPack.LockSlot(marker))Reject(()=>ModProfiles.Apply(game,data,profile.id,closed,unexpected),"busy menu slot");
        using(new HeroMixer(data,game).LockSlot())Reject(()=>ModProfiles.Apply(game,data,profile.id,closed,unexpected),"busy hero slot");
        using(MenuPack.LockSlot(Path.Combine(data,"installed-mods")))
            Reject(()=>ModProfiles.Apply(game,data,profile.id,closed,unexpected),"manager busy");
        // Holding the last file against rename forces the first two changes to roll back.
        using(var held=File.OpenRead(FileAt(Heroes+Off)))
            Reject(()=>ModProfiles.Apply(game,data,profile.id,closed,ok),"late locked file");
        Same(Menu+Off,left);Same(Heroes+Off,right);Same(Voice,third);
        Missing(Menu);Missing(Heroes);Missing(Voice+Off);
        int checksBeforeMove=0;
        Reject(()=>ModProfiles.Apply(game,data,profile.id,()=>{if(++checksBeforeMove==4)throw new IOException("Late game start");},ok),"late guard");
        Same(Voice,third);Missing(Voice+Off);
        Reject(()=>ModProfiles.Apply(game,data,profile.id,closed,s=>{Put("pak60.vpk",third);return true;}),"new conflict after prompt");
        Same("pak60.vpk",third);Same(Menu+Off,left);
        ModProfiles.Apply(game,data,profile.id,closed,ok);
        Same(Menu,left);Same(Heroes,right);Same(Voice+Off,third);Same("pak52.vpk",extra);Same("pak60.vpk",third);
        File.Delete(FileAt(Heroes));
        Check(ModProfiles.List(game,data).All(p=>p.blocked!=null),"missing identity blocked");
        Reject(()=>ModProfiles.Apply(game,data,alt.id,closed,unexpected),"missing mod");
        Put(Heroes,extra);
        Reject(()=>ModProfiles.Apply(game,data,alt.id,closed,unexpected),"replaced mod");
        Same(Heroes,extra);Same(Menu,left);Same(Voice+Off,third);
        Put(Heroes,right);
        ModProfiles.Save(game,data,"ДЛЯ СТРИМА: ДОТА",ok);
        var updated=ModProfiles.List(game,data).Single(p=>p.name=="ДЛЯ СТРИМА: ДОТА");
        Check(updated.id!=profile.id&&ModProfiles.List(game,data).Count==2,"overwrite by name");
        Reject(()=>ModProfiles.Apply(game,data,profile.id,closed,unexpected),"stale profile");
        ModProfiles.Delete(game,data,updated.id,ok);
        Check(ModProfiles.List(game,data).Single().id==alt.id,"remove settings only");
        Same(Menu,left);Same(Heroes,right);Same(Voice+Off,third);
        var saved=File.ReadAllText(file);
        File.WriteAllText(file,saved.Replace("\"enabled\"","\"no_state\""));
        Reject(()=>ModProfiles.Apply(game,data,alt.id,closed,unexpected),"missing state must not mean disabled");
        var bad=saved.Replace(Menu,"../outside.vpk");
        File.WriteAllText(file,bad);
        Reject(()=>ModProfiles.Apply(game,data,alt.id,closed,unexpected),"malformed profile entry");
        Reject(()=>ModProfiles.Save(game,data,"Safe",ok),"corrupt profile storage");
        Check(bad==File.ReadAllText(file),"corrupt file unchanged");

        Fixture("profile-candy");
        LegacyCandy.Stops=0;
        byte[] candy=Vpk(Candy,"layout",Script,"tracker");
        Put(Menu,candy);Put("pak90_dir.vpk",left);
        File.WriteAllLines(marker,new[]{FileAt(Menu),Hash(candy)});
        ModProfiles.Save(game,data,"Счётчик",ok);
        var single=ModProfiles.List(game,data).Single();
        Check(single.enabled==1,"blocked package excluded");
        Change(Menu,true,candy);
        ModProfiles.Save(game,data,"Выкл",ok);
        var off=ModProfiles.List(game,data).Single(p=>p.name=="Выкл");
        ModProfiles.Apply(game,data,single.id,closed,prompt=>{Check(prompt.Contains(PackInspection.LegacyCounterWarning),"profile compatibility notice");return true;});
        Check(LegacyCandy.Stops==1,"no worker operation on profile re-enable");
        ModProfiles.Apply(game,data,off.id,closed,ok);
        Check(LegacyCandy.Stops==2,"profile legacy worker shutdown");
        Same("pak90_dir.vpk",left);
        LegacyCandy.Stops=0;
        Console.WriteLine("PASS per-game profiles, protected packages, conflict forecasts, cancellation, rollback, stale and damaged profiles");
    }
}
