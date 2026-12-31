using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;

internal static partial class InstalledModTests {
    const string PlayCss="panorama/styles/play.vcss_c",PlayXml="panorama/layout/play.vxml_c";
    const string PlayPng="panorama/images/dota_studio/panel_play_png.vtex_c";
    const string PlayGif="panorama/images/dota_studio/panel_play_motion_png.vtex_c";
    const string PlayScript="panorama/scripts/playsin_ranked_panel.vjs_c";
    const string HomeXml="panorama/layout/dashboard_page_home.vxml_c",HomeCss="panorama/styles/dashboard.vcss_c";
    const string LobbyCss="panorama/styles/lobby.vcss_c",BrowserCss="panorama/styles/lobby_browser.vcss_c";

    // Small synthetic Source 2 resources. Zero-filled RED2 + the last word give
    // the known size/CRC pairs from 07e3cf8 and e2e6fd3 without shipping old game files.
    static byte[] LegacyPanel(bool style,bool levels){
        int size=style?(levels?4924:6414):(levels?1487:1262);
        uint tail=style?(levels?0xff47c91au:0xa9e9ed45u):(levels?0xfde22bc5u:0x016a42bau);
        byte[] content=Encoding.ASCII.GetBytes(levels?
            "Season_Dark_Carnival DarkCarnivalPlayContents DarkCarnivalDifficultyButton CustomGameDifficulty1":
            "Season_Dark_Carnival #CustomGamesSectionContent { background-image: url(events/aghanim/aghs_ink_png.vtex); }");
        using(var stream=new MemoryStream())
        using(var writer=new BinaryWriter(stream)){
            writer.Write(40+size+content.Length);writer.Write((ushort)12);writer.Write((ushort)3);
            writer.Write(8);writer.Write(2);
            writer.Write(Encoding.ASCII.GetBytes("RED2"));writer.Write(20);writer.Write(size);
            writer.Write(Encoding.ASCII.GetBytes(style?"DATA":"LaCo"));writer.Write(8+size);writer.Write(content.Length);
            writer.Write(new byte[size-4]);writer.Write(tail);writer.Write(content);
            return stream.ToArray();
        }
    }
    static void OwnPanel(byte[] bytes){
        Put(Menu,bytes);
        File.WriteAllLines(marker,new[]{FileAt(Menu),Hash(bytes)});
    }
    static bool Repair(Func<string,bool> confirm,Action guard=null){
        return MenuPack.RepairPlayPanel(game,data,guard??(()=>{}),confirm);
    }
    static void CheckPanelDetection(){
        Fixture("panel-detection");
        foreach(bool levels in new[]{false,true}){
            string issue=levels?"levels":"old";
            foreach(bool style in new[]{true,false}){
                string key=style?PlayCss:PlayXml;
                var panel=LegacyPanel(style,levels);
                foreach(int preload in new[]{0,25,panel.Length}){
                    Put(Menu,Build(32767,preload,key,panel));
                    Check(PackInspection.PlayIssue(FileAt(Menu))==issue&&Row(Menu).playIssue==issue,"panel signature "+key+" / "+preload);
                }
            }
        }
        var modules=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"..","..","designer","modules");
        var css=File.ReadAllBytes(Path.Combine(modules,"panel-play.vcss_c"));
        foreach(var name in new[]{"ranked-play","ranked-play-motion","panel-play-motion"}){
            var xml=File.ReadAllBytes(Path.Combine(modules,name+".vxml_c"));
            OwnPanel(Build(32767,0,PlayCss,css,PlayXml,xml,PlayScript,"ranked"));
            Check(PackInspection.PlayIssue(FileAt(Menu))==null&&Row(Menu).playIssue==null,"current panel "+name);
            Reject(()=>Repair(s=>true),"repair current panel");
        }
        string zip=MenuArchive("current",File.ReadAllBytes(FileAt(Menu)));
        PackInspection.WithValidatedEntry(zip,root,false,entry=>{});
        byte[] old=Build(32767,0,PlayCss,LegacyPanel(true,false),PlayPng,"skin",HomeXml,"home");
        byte[] levelsOnly=Build(32767,0,PlayXml,LegacyPanel(false,true));
        Put(Voice,levelsOnly);Put("pak09_dir.vpk"+Off,old);Put("pak01_dir.vpk",old);Put("pak05_000.vpk",old);
        Put("pak08_dir.vpk",Vpk(PlayCss,"unknown mod"));Put("pak90_dir.vpk",Vpk(Text,"русский"));
        var issues=PackInspection.PlayIssues(game);
        Check(issues.Count==2&&issues[Voice]=="levels"&&issues["pak08_dir.vpk"]=="unknown","active mod diagnosis");
        Check(Row("pak09_dir.vpk",false).playIssue=="old","disabled mod report");
        OwnPanel(Vpk(PlayCss,"unknown mod"));
        Reject(()=>Repair(s=>true),"repair unknown mod");
        Same(Menu,Vpk(PlayCss,"unknown mod"));
        byte[] corrupt=(byte[])levelsOnly.Clone();corrupt[corrupt.Length-1]^=1;Put(Voice,corrupt);
        Reject(()=>PackInspection.PlayIssue(FileAt(Voice)),"bad panel CRC");
        Check(Row(Voice).blocked!=null,"bad CRC mod still blocked");
        Console.WriteLine("PASS old and current Play layouts, CSS-only mods, preloads, CRC and active package selection");
    }
    static void CheckPanelRepair(){
        Fixture("panel-repair");
        byte[] old=Build(32767,3,HomeXml,"keep lobby",PlayCss,LegacyPanel(true,false),PlayPng,"custom button",Text,"текст");
        string zip=MenuArchive("old",old);
        var report=PackInspection.Analyze(zip,game,root);
        var warnings=(IEnumerable<string>)report.GetType().GetProperty("warnings").GetValue(report,null);
        Check(warnings.Contains(PackInspection.PanelWarning("old")),"missing legacy ZIP warning");
        Reject(()=>MenuInstall(zip,s=>true),"install old ZIP");
        Missing(Menu);
        Put(Menu,old);
        Check(!MenuPack.CanRepairPlayPanel(game,data,Menu,"old"),"offered to repair a foreign pak02");
        Reject(()=>Repair(s=>true),"unowned pak02");
        File.WriteAllLines(marker,new[]{FileAt(Menu),Hash(Vpk(Text,"different"))});
        Reject(()=>Repair(s=>true),"stale ownership");
        File.WriteAllLines(marker,new[]{FileAt(Voice),Hash(old)});
        Reject(()=>Repair(s=>true),"marker for another slot");
        Same(Menu,old);
        OwnPanel(old);
        Check(MenuPack.CanRepairPlayPanel(game,data,Menu,"old")&&!MenuPack.CanRepairPlayPanel(game,data,Voice,"old")&&
            !MenuPack.CanRepairPlayPanel(game,data,Menu,"unknown"),"repair eligibility");
        Check(PackInspection.InstalledReport(game,data).Contains(PackInspection.PanelWarning("old")),"installed diagnosis");
        using(MenuPack.LockSlot(marker))Reject(()=>Repair(s=>true),"busy slot");
        Change(Menu,true,old);
        Reject(()=>Repair(s=>true),"disabled menu");
        Missing(Menu);Same(Menu+Off,old);
        Change(Menu,false,old);
        bool asked=false;
        Check(!Repair(s=>{asked=true;return false;})&&asked,"cancelled repair");
        Same(Menu,old);
        Check(MenuBackup.Latest(marker)==null&&MenuPack.SlotState(FileAt(Menu),marker)=="installed","cancel changed backup or marker");
        Reject(()=>Repair(s=>true,()=>{throw new IOException("Game running");}),"open game");
        bool accepted=false;
        Reject(()=>Repair(s=>{accepted=true;return true;},()=>{if(accepted)throw new IOException("Game started");}),"late game start");
        Same(Menu,old);
        var foreign=Vpk(Text,"new owner");
        Reject(()=>Repair(s=>{Put(Menu,foreign);return true;}),"slot changed during confirmation");
        Same(Menu,foreign);
        OwnPanel(old);
        using(File.OpenRead(FileAt(Menu)))Reject(()=>Repair(s=>true),"locked pak02");
        Same(Menu,old);
        Check(MenuPack.SlotState(FileAt(Menu),marker)=="installed","lost ownership after failed repair");
        bool retired=false;
        Reject(()=>Repair(s=>true,()=>{
            if(!retired&&!File.Exists(FileAt(Menu))){retired=true;throw new IOException("Interrupted before publish");}
        }),"interrupted replacement");
        Check(retired&&MenuPack.SlotState(FileAt(Menu),marker)=="installed","missing automatic recovery after interruption");
        Same(Menu,old);

        const string ru="pak90_dir.vpk";
        byte[] translation=Vpk(Text,"перевод"),other=Vpk(Sound,"unchanged");
        Put(ru,translation);Put(Voice,other);
        var addon=Directory.CreateDirectory(Path.Combine(game,CarnivalData.AddonDir)).FullName;
        var addonFile=Path.Combine(addon,"pak01_dir.vpk");
        File.WriteAllBytes(addonFile,translation);
        Check(Repair(s=>true),"repair CSS-only package");
        var row=Row(Menu);
        Check(row.blocked==null&&row.owner=="studio"&&row.playIssue==null&&row.count==2&&row.samples.Contains(HomeXml)&&row.samples.Contains(Text),"repair removed unrelated resources");
        using(var file=File.OpenRead(FileAt(Menu))){
            var translated=CarnivalData.Read(file,new[]{Text},null)[Text];
            Check(Encoding.UTF8.GetString(translated)=="текст","preserved bytes");
        }
        Same(ru,translation);Same(Voice,other);
        Check(File.ReadAllBytes(addonFile).SequenceEqual(translation),"addon modified");
        Check(!Directory.EnumerateFiles(folder,"*.tmp").Any(),"uncommitted play repair file");
        string backup=MenuBackup.Latest(marker);
        MenuBackup.Verify(backup);
        Check(Path.GetFileNameWithoutExtension(backup)==Hash(old),"wrong original backup");
        Reject(()=>MenuInstall(zip,s=>true),"regular old ZIP allowed after backup");
        Check(MenuInstall(backup,s=>s!=null&&s.Contains(PackInspection.PanelWarning("old"))),"verified backup restore warning");
        Same(Menu,old);

        // A persistent game lock after retirement must not cause another write inside Dota.
        string warning=null;
        try{Repair(s=>true,()=>{if(!File.Exists(FileAt(Menu)))throw new IOException("Game still running");});}
        catch(IOException ex){warning=ex.Message;}
        Check(warning!=null&&warning.IndexOf("резервн",StringComparison.OrdinalIgnoreCase)>=0,"explain manual recovery");
        Missing(Menu);
        backup=MenuBackup.Latest(marker);
        MenuBackup.Verify(backup);
        Check(MenuInstall(backup,s=>true),"manual restore after game closes");
        Same(Menu,old);
        Console.WriteLine("PASS old Play ZIP rejection, closed game, ownership, cancellation, translation preservation and verified rollback");
    }
    static void CheckRankedRepair(){
        Fixture("panel-ranked");
        var ranked=new object[]{PlayCss,LegacyPanel(true,true),PlayXml,LegacyPanel(false,true),PlayScript,"ranked",
            LobbyCss,"lobby",BrowserCss,"browser",HomeCss,"dashboard"};
        byte[] animated=Build(32767,0,ranked.Concat(new object[]{PlayGif,"gif",HomeXml,"home",Text,"preserved"}).ToArray());
        OwnPanel(animated);
        Check(Repair(s=>true),"repair animated package");
        var row=Row(Menu);
        Check(row.count==3&&row.blocked==null&&row.playIssue==null&&row.owner=="studio"&&!row.features["compactRanked"]&&
            row.samples.Contains(HomeXml)&&row.samples.Contains(HomeCss)&&row.samples.Contains(Text),"ranked leftovers or missing lobby");
        PackInspection.WithValidatedEntry(MenuArchive("after",File.ReadAllBytes(FileAt(Menu))),root,false,entry=>{});
        byte[] only=Build(32767,0,ranked);
        Reject(()=>MenuInstall(MenuArchive("without-levels",only),s=>true),"install ZIP without level picker");
        OwnPanel(only);
        Check(Repair(s=>true),"empty package repair");
        Missing(Menu);
        Check(!File.Exists(marker)&&Path.GetFileNameWithoutExtension(MenuBackup.Latest(marker))==Hash(only),"retire empty package and keep backup");
        MenuBackup.Verify(MenuBackup.Latest(marker));
        Console.WriteLine("PASS animated and ranked-only Play recovery, valid remaining resources and empty package retirement");
    }
    static void TestPlayPanels(){
        CheckPanelDetection();CheckPanelRepair();CheckRankedRepair();
    }
}
