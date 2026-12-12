// Standalone .NET Framework test. Uses synthetic VBKV and PNG data only.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Text;
using System.Web.Script.Serialization;

internal static class MatchHistoryTest {
    static void Check(bool success) { if(!success)throw new Exception("Match history assertion failed"); }
    static void Key(BinaryWriter writer,byte tag,string name) {
        writer.Write(tag);writer.Write(Encoding.ASCII.GetBytes(name));writer.Write((byte)0);
    }
    static void Number(BinaryWriter writer,string name,uint value) {
        Key(writer,2,name);writer.Write(value);
    }
    static byte[] Fixture(uint team,uint outcome,uint lobby,ulong id) {
        using(var stream=new MemoryStream())
        using(var w=new BinaryWriter(stream)) {
            w.Write(Encoding.ASCII.GetBytes("VBKV"));w.Write(0);
            Key(w,0,"LastMatch");Key(w,7,"last_match_id");w.Write(9988776655UL);
            Key(w,0,"match_data");Key(w,7,"match_id");w.Write(id);
            Number(w,"start_time",1686040000);Number(w,"duration",2000);
            Number(w,"match_outcome",outcome);Number(w,"lobby_type",lobby);
            Key(w,0,"players");Key(w,0,"1");
            Number(w,"account_id",555);Number(w,"hero_id",2);
            Number(w,"team_number",team);Number(w,"player_slot",team*128);
            Number(w,"kills",10);Number(w,"deaths",0);Number(w,"assists",7);
            Key(w,1,"pro_name");w.Write(Encoding.ASCII.GetBytes("NEVER_EXPORT_ME\0"));
            for(int i=0;i<5;i++)w.Write((byte)11);
            var data=stream.ToArray();
            uint crc=0xffffffff;
            for(int i=8;i<data.Length;i++){
                crc^=data[i];
                for(int bit=0;bit<8;bit++)crc=(crc&1)!=0?(crc>>1)^0xedb88320u:crc>>1;
            }
            BitConverter.GetBytes(~crc).CopyTo(data,4);
            return data;
        }
    }
    public static void Main(){
        const ulong id=9988776655UL;
        var json=new JavaScriptSerializer();
        foreach(uint team in new uint[]{0,1})foreach(uint outcome in new uint[]{2,3}){
            var game=Fixture(team,outcome,7,id);
            string value=json.Serialize(MatchHistory.Parse(game,555));
            Check(!value.Contains("NEVER_EXPORT_ME")&&!value.Contains("555"));
            var row=json.Deserialize<Dictionary<string,object>>(value);
            Check((string)row["result"]==(team+2==outcome?"win":"loss"));
            Check((string)row["matchId"]==id.ToString()&&(bool)row["ranked"]);
            Check((string)row["score"]=="10 / 0 / 7"&&(int)row["time"]==1686042000);
            Check(MatchHistory.Parse(game,666)==null);
            game[25]^=1;
            bool rejected=false;
            try{MatchHistory.Parse(game,555);}catch(InvalidDataException){rejected=true;}
            Check(rejected);
        }
        Check(MatchHistory.Parse(Fixture(0,0,0,id),555)==null);
        Check(MatchHistory.Parse(Fixture(1,64,7,id),555)==null);
        Check(MatchHistory.Parse(Fixture(0,2,4,id),555)==null);
        Check(MatchHistory.Parse(Fixture(0,2,0,id+1),555)==null);
        Check(MatchHistory.Read(true).Contains("offline"));
        var cards=new MatchWidgetCache();
        const string path="stats/deadbeef/1.png";
        cards.Receive("deadbeef::not-an-image");Check(cards.Get(path)==null);
        using(var bitmap=new Bitmap(512,160))using(var stream=new MemoryStream()){
            bitmap.Save(stream,ImageFormat.Png);
            cards.Receive("deadbeef::"+Convert.ToBase64String(stream.ToArray()));
            Check(cards.Get(path).Length==stream.Length);
            Check(cards.Get("stats/deadbeef/../../file")==null);
        }
        cards.Receive("clear");Check(cards.Get(path)==null);
        Console.WriteLine("PASS VBKV parser, both teams, account isolation, ignored lobbies, checksum, local PNG cache");
    }
}
