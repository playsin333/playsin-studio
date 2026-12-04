using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Web.Script.Serialization;

internal static class AnnouncerSounds {
    internal const string Folder = "sounds/vo/announcer_killing_spree/";
    internal static bool IsSound(string path) { return path.StartsWith("sounds/ps/",StringComparison.Ordinal) || path.StartsWith(Folder,StringComparison.Ordinal) || path.StartsWith("sounds/ui/",StringComparison.Ordinal); }
    internal static Dictionary<string,string> Catalog(string assets) {
        var names = new JavaScriptSerializer().Deserialize<Dictionary<string,string>>(
            File.ReadAllText(Path.Combine(assets,"sound-events.json")));
        var result=names.ToDictionary(pair=>(pair.Key.StartsWith("ui/",StringComparison.Ordinal)?"sounds/":Folder)+pair.Key+".vsnd_c",pair=>pair.Value,StringComparer.Ordinal);
        foreach(var hero in Voices(assets))foreach(var stem in hero.Value)
            result.Add("sounds/ps/"+hero.Key+"/"+stem+".vsnd_c",hero.Key+" · "+stem);
        return result;
    }
    internal static Dictionary<string,string[]> Voices(string assets){
        using(var file=File.OpenRead(Path.Combine(assets,"hero-voices.json.gz")))
        using(var gzip=new GZipStream(file,CompressionMode.Decompress))
        using(var reader=new StreamReader(gzip))
            return new JavaScriptSerializer{MaxJsonLength=16000000}.Deserialize<Dictionary<string,string[]>>(reader.ReadToEnd());
    }
    internal static void Validate(byte[] header, byte[] template, long length) {
        var offset = header.Length-40;
        if(offset<0 || length<=header.Length || length>header.Length+44100*4*30)
            throw new InvalidDataException("Недопустимая длительность звука.");
        for(int i=0;i<header.Length;i++){
            if((i>=offset+8&&i<offset+16)||(i>=offset+28&&i<offset+32))continue;
            if(header[i]!=template[i])throw new InvalidDataException("Неизвестное описание звука VSND.");
        }
        uint count=BitConverter.ToUInt32(header,offset+8),size=BitConverter.ToUInt32(header,offset+28);
        if(size!=length-header.Length || (size%4)!=0 || count!=size/4 || BitConverter.ToSingle(header,offset+12)!=(float)(count/44100.0))
            throw new InvalidDataException("Параметры звука не соответствуют длине PCM.");
    }
}
