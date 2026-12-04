using System;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;

// Read just the selected voice line from the locally installed game.
internal static class VoicePreview {
    static bool ReadKey(byte[] tree,ref int cursor,string expected,out bool empty){
        int start=cursor;
        while(cursor<tree.Length && tree[cursor]!=0)cursor++;
        if(cursor==tree.Length)throw new InvalidDataException();
        int length=cursor-start;empty=length==0;cursor++;
        if(expected.Length!=length)return false;
        for(int i=0;i<length;i++)if(tree[start+i]!=expected[i])return false;
        return true;
    }
    static byte[] ReadVoice(string index,string folder,string name){
        if(!File.Exists(index))return null;
        using(var file=File.OpenRead(index))
        using(var reader=new BinaryReader(file)){
            if(reader.ReadUInt32()!=0x55aa1234)return null;
            uint version=reader.ReadUInt32(),size=reader.ReadUInt32();
            if((version!=1&&version!=2)||size>128*1024*1024)return null;
            int header=version==2?28:12;file.Position=header;
            var tree=reader.ReadBytes((int)size);int cursor=0;bool end;
            for(;;){
                bool ext=ReadKey(tree,ref cursor,"vsnd_c",out end);if(end)break;
                for(;;){
                    bool dir=ReadKey(tree,ref cursor,folder,out end);if(end)break;
                    for(;;){
                        bool stem=ReadKey(tree,ref cursor,name,out end);if(end)break;
                        int pos=cursor;if(pos+18>tree.Length)throw new InvalidDataException();
                        int pre=BitConverter.ToUInt16(tree,pos+4),part=BitConverter.ToUInt16(tree,pos+6);
                        uint offset=BitConverter.ToUInt32(tree,pos+8),length=BitConverter.ToUInt32(tree,pos+12);
                        cursor=checked(pos+18+pre);
                        if(!ext||!dir||!stem)continue;
                        if(length>24*1024*1024)throw new InvalidDataException();
                        var bytes=new byte[checked((int)length+pre)];Array.Copy(tree,pos+18,bytes,0,pre);
                        using(var source=File.OpenRead(part==32767?index:index.Replace("_dir.vpk","_"+part.ToString("000")+".vpk"))){
                            source.Position=(part==32767?(long)header+size:0)+offset;
                            for(int n=pre;n<bytes.Length;){int read=source.Read(bytes,n,bytes.Length-n);if(read==0)throw new EndOfStreamException();n+=read;}
                        }
                        int audio=BitConverter.ToInt32(bytes,0);
                        if(audio<16||audio+2>=bytes.Length||bytes[audio]!=255||(bytes[audio+1]&0xe0)!=0xe0)return null;
                        var mp3=new byte[bytes.Length-audio];Array.Copy(bytes,audio,mp3,0,mp3.Length);return mp3;
                    }
                }
            }
        }
        return null;
    }
    internal static byte[] Load(string game,string path){
        if(game==null)return null;
        var match=Regex.Match(path,@"^/voice-preview/([a-z0-9_]+)/([a-z0-9_]+)$");
        if(!match.Success)return null;
        foreach(var dir in new[]{"dota_russian","dota"}){
            var audio=ReadVoice(Path.Combine(game,"game",dir,"pak01_dir.vpk"),"sounds/vo/"+match.Groups[1].Value,match.Groups[2].Value);
            if(audio!=null)return audio;
        }
        return null;
    }
}
