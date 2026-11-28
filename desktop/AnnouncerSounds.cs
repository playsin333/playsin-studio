using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Web.Script.Serialization;

internal static class AnnouncerSounds {
    internal const string Folder = "sounds/vo/announcer_killing_spree/";
    internal static bool IsSound(string path) { return path.StartsWith(Folder,StringComparison.Ordinal); }
    internal static Dictionary<string,string> Catalog(string assets) {
        var names = new JavaScriptSerializer().Deserialize<Dictionary<string,string>>(
            File.ReadAllText(Path.Combine(assets,"sound-events.json")));
        return names.ToDictionary(pair=>Folder+pair.Key+".vsnd_c",pair=>pair.Value,StringComparer.Ordinal);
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
