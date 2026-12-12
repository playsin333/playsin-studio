using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Web.Script.Serialization;
using Microsoft.Win32;

// Steam keeps only the last game here. Read the active account's file, never
// enumerate other accounts or return Steam IDs, player names or opponents.
internal static class MatchHistory {
    const int MaxFile = 128 * 1024;
    static uint Active() {
        object value=Registry.GetValue(@"HKEY_CURRENT_USER\Software\Valve\Steam\ActiveProcess","ActiveUser",null);
        return value is int ? unchecked((uint)(int)value) : 0;
    }

    static string Scope(uint account) {
        if(account==0)return "";
        using(var sha=SHA256.Create()){
            byte[] fingerprint=sha.ComputeHash(Encoding.ASCII.GetBytes("Playsin.Journal."+account.ToString(CultureInfo.InvariantCulture)));
            return BitConverter.ToString(fingerprint,0,12).Replace("-","").ToLowerInvariant();
        }
    }
    internal static string CurrentScope() {
        try {return Scope(Active());} catch {return "";}
    }
    internal static string Read(bool test) {
        string scope="",state="offline";
        object match=null;
        try {
            uint account=test ? 0 : Active();
            if(account!=0) {
                scope=Scope(account);
                var steam=Registry.GetValue(@"HKEY_CURRENT_USER\Software\Valve\Steam","SteamPath",null) as string;
                state="empty";
                if(!String.IsNullOrEmpty(steam)){
                    string path=Path.Combine(steam,"userdata",account.ToString(CultureInfo.InvariantCulture),"570","remote","cfg","last_match.dat");
                    if(File.Exists(path)) {
                        using(var source=File.Open(path,FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete)){
                            if(source.Length<12||source.Length>MaxFile)throw new InvalidDataException();
                            using(var input=new BinaryReader(source))match=Parse(input.ReadBytes((int)source.Length),account);
                        }
                        if(match!=null)state="ready";
                    }
                }
                if(Active()!=account){scope="";match=null;state="offline";}
            }
        } catch { state="unavailable";match=null; }
        return new JavaScriptSerializer().Serialize(new {type="matchHistory",scope,state,match});
    }

    // Checked VBKV subset used by last_match.dat. A torn write or an unknown
    // format should leave the existing journal completely untouched.
    sealed class Fields : Dictionary<string,object> {
        internal Fields Child(string key) {
            object obj;
            if(!TryGetValue(key,out obj)||!(obj is Fields))throw new InvalidDataException();
            return (Fields)obj;
        }
        internal ulong Num(string key) {
            object obj;
            if(!TryGetValue(key,out obj)||!(obj is ulong))throw new InvalidDataException();
            return (ulong)obj;
        }
    }
    static string CString(BinaryReader input) {
        var s=new StringBuilder();
        for(int i=0;i<512;i++){
            byte b=input.ReadByte();
            if(b==0)return s.ToString();
            s.Append((char)b);
        }
        throw new InvalidDataException();
    }
    static Fields Table(BinaryReader input,int depth) {
        if(depth>8)throw new InvalidDataException();
        var table=new Fields();
        for(int i=0;i<=256;i++){
            int kind=input.ReadByte();
            if(kind==11)return table;
            string key=CString(input);
            if(table.ContainsKey(key))throw new InvalidDataException();
            switch(kind) {
                case 0: table.Add(key,Table(input,depth+1));break;
                case 1: CString(input);table.Add(key,null);break;
                case 2: table.Add(key,(ulong)input.ReadUInt32());break;
                case 7: table.Add(key,input.ReadUInt64());break;
                default:throw new InvalidDataException();
            }
        }
        throw new InvalidDataException();
    }
    internal static object Parse(byte[] bytes,uint account) {
        if(bytes.Length<12||bytes.Length>MaxFile||account==0||Encoding.ASCII.GetString(bytes,0,4)!="VBKV")throw new InvalidDataException();
        uint crc=0xffffffff;
        for(int i=8;i<bytes.Length;i++) {
            crc^=bytes[i];
            for(int j=0;j<8;j++)crc=(crc>>1)^((crc&1)==0?0:0xedb88320u);
        }
        if(BitConverter.ToUInt32(bytes,4)!=~crc)throw new InvalidDataException();
        Fields root;
        using(var input=new BinaryReader(new MemoryStream(bytes))){
            input.BaseStream.Position=8;
            root=Table(input,0).Child("LastMatch");
            if(input.BaseStream.Position!=bytes.Length)throw new InvalidDataException();
        }
        Fields game=root.Child("match_data");
        if(game.Count==0)return null;
        ulong id=game.Num("match_id"),outcome=game.Num("match_outcome"),lobby=game.Num("lobby_type");
        if(id==0||id!=root.Num("last_match_id")||(outcome!=2&&outcome!=3))return null;
        if(lobby!=0&&lobby!=5&&lobby!=6&&lobby!=7)return null;
        ulong start=game.Num("start_time"),duration=game.Num("duration");
        if(start<1250000000||start>253402000000||duration==0||duration>86400)return null;
        Fields local=null;
        foreach(object value in game.Child("players").Values) {
            Fields row=value as Fields;
            if(row==null||!row.ContainsKey("account_id")||row.Num("account_id")!=account)continue;
            if(local!=null)return null;
            local=row;
        }
        if(local==null)return null;
        ulong team=local.Num("team_number"),slot=local.Num("player_slot"),hero=local.Num("hero_id");
        if(team>1||slot>255||slot/128!=team||hero==0||hero>65535)return null;
        ulong kills=local.Num("kills"),deaths=local.Num("deaths"),assists=local.Num("assists");
        if(kills>9999||deaths>9999||assists>9999)return null;
        return new {matchId=id.ToString(CultureInfo.InvariantCulture),heroId=(int)hero,
            time=(long)(start+duration),ranked=lobby!=0,result=outcome==team+2?"win":"loss",
            score=String.Format(CultureInfo.InvariantCulture,"{0} / {1} / {2}",kills,deaths,assists)};
    }
}
