using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;

internal static partial class PackInspection {
    const int MaxPanelSize=4*1024*1024;
    static bool IsPlayResource(string path){
        return IgnoreCase.Equals(path,PlayStyle)||IgnoreCase.Equals(path,PlayLayout);
    }
    internal static string PanelWarning(string issue){
        switch(issue){
            case "old":return "В старой панели «Играть» могут пропасть кнопки сложности «Балагана безумия». Пересоберите оформление в обновлённой Studio.";
            case "levels":return "В старой панели «Играть» нет выбора уровня «Безумия». Пересоберите оформление в обновлённой Studio.";
            case "unknown":return "Пакет меняет панель «Играть». Совместимость с выбором сложности «Балагана безумия» не проверена.";
            default:return null;
        }
    }
    static string MergePlayIssue(string a,string b){
        if(a=="old"||b=="old")return "old";
        if(a=="levels"||b=="levels")return "levels";
        return a??b;
    }

    // Skin colour and GIF parameters change a resource's CRC, but Studio retains
    // Valve's compiled RED2 block. Only reject specific obsolete template revisions.
    static string ClassifyPlayPanel(string path,byte[] bytes){
        if(bytes.Length<16||BitConverter.ToUInt32(bytes,0)!=bytes.Length)return "unknown";
        long start=8L+BitConverter.ToUInt32(bytes,8);
        uint count=BitConverter.ToUInt32(bytes,12);
        if(start<16||count>80||start+12L*count>bytes.Length)return "unknown";
        bool style=IgnoreCase.Equals(path,PlayStyle);
        int meta=-1,metaSize=0,body=-1,bodySize=0;
        for(int i=0;i<count;i++){
            int at=(int)start+12*i;
            string tag=Encoding.ASCII.GetString(bytes,at,4);
            long pos=at+4L+BitConverter.ToUInt32(bytes,at+4),size=BitConverter.ToUInt32(bytes,at+8);
            if(pos<start+12L*count||pos+size>bytes.Length)return "unknown";
            if(tag=="RED2"){
                if(meta!=-1)return "unknown";
                meta=(int)pos;metaSize=(int)size;
            }else if(tag==(style?"DATA":"LaCo")){
                if(body!=-1)return "unknown";
                body=(int)pos;bodySize=(int)size;
            }
        }
        if(meta<0||body<0||bodySize==0)return "unknown";
        uint crc=~Update(UInt32.MaxValue,bytes,meta,metaSize);
        // Before 1.7 the entire section was missing. The next revision has the
        // five ordinary difficulties, but predates the infinite-level picker.
        if(style){
            if(metaSize==6414&&crc==0x092c24feu)return "old";
            if(metaSize==4924&&crc==0x69c3da46u)return "levels";
            if(metaSize!=4922||crc!=0x6feb225fu)return "unknown";
        }else{
            if(metaSize==1262&&crc==0x0e4a2335u)return "old";
            if(metaSize==1487&&crc==0x66750341u)return "levels";
            if(metaSize!=1511||crc!=0x95cb50d4u)return "unknown";
        }
        string text=Encoding.ASCII.GetString(bytes,body,bodySize);
        return text.Contains("DarkCarnivalDifficultyButton")&&text.Contains("InsanityPickerDropdown")&&
            text.Contains(style?"#CustomGameDifficultyInfinite":"DOTAPlayMenuShowInsanityPicker()")?null:"unknown";
    }

    // File-backed scans seek directly to the two resources. ZIPs collect the same
    // bytes in CheckBodies, where a second pass over the stream is not possible.
    static string ReadPlayIssue(Stream file,Index index){
        string issue=null;
        long start=file.Length-index.dataLength-index.tail;
        foreach(string path in new[]{PlayStyle,PlayLayout}){
            Resource f;
            if(!index.files.TryGetValue(path,out f))continue;
            if(f.size>MaxPanelSize||(f.archive!=32767&&f.length>0)){
                issue=MergePlayIssue(issue,"unknown");
                continue;
            }
            var bytes=new byte[(int)f.size];
            int done=0;
            if(f.scriptPrefix!=null){
                done=f.scriptPrefix.Length;
                Buffer.BlockCopy(f.scriptPrefix,0,bytes,0,done);
            }
            if(f.length!=0)file.Position=start+f.offset;
            while(done<bytes.Length){
                int n=file.Read(bytes,done,bytes.Length-done);
                Require(n>0,"Оборван ресурс панели «Играть».");
                done+=n;
            }
            Require(~Update(UInt32.MaxValue,bytes,0,bytes.Length)==f.crc,"Не совпадает CRC ресурса "+path+".");
            issue=MergePlayIssue(issue,ClassifyPlayPanel(path,bytes));
        }
        return issue;
    }
    internal static string PlayIssue(string path,bool forRepair=false){
        Require((File.GetAttributes(path)&FileAttributes.ReparsePoint)==0,"Ссылка на пакет пропущена.");
        using(var file=File.OpenRead(path)){
            var index=new Index(new Input(file),file.Length,false);
            // Studio already blocks rollback to the crash-prone post-game layout.
            if(forRepair)Require(!HasLegacyPostGame(index),PostGameWarning+
                " Откройте сохранённый проект и нажмите «Применить в Dota», чтобы обновить оба экрана.");
            return ReadPlayIssue(file,index);
        }
    }
    internal static Dictionary<string,string> PlayIssues(string game){
        var result=new Dictionary<string,string>(IgnoreCase);
        if(String.IsNullOrWhiteSpace(game))return result;
        try{
            string dir=Path.GetDirectoryName(MenuPack.Slot(game));
            if(!Directory.Exists(dir)||(File.GetAttributes(dir)&FileAttributes.ReparsePoint)!=0)return result;
            foreach(string path in Directory.GetFiles(dir,"*.vpk").OrderBy(p=>p,IgnoreCase)){
                string name=Path.GetFileName(path);
                if(!ModName(name))continue;
                try{
                    string issue=PlayIssue(path);
                    if(issue!=null)result[name]=issue;
                }catch(Exception ex){
                    // A locked, damaged or linked third-party mod must not stop
                    // the translation or hide problems in the remaining packages.
                    if(!CatalogFileError(ex))throw;
                }
            }
        }catch(Exception ex){if(!CatalogFileError(ex))throw;}
        return result;
    }
}
