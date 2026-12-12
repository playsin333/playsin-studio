using System;
using System.Collections.Generic;
using System.Text.RegularExpressions;

// Local, in-memory images only. The game has no API to request journal records
// or choose a Steam account. Never serve the previous user's card after a switch.
internal sealed class MatchWidgetCache {
    static readonly Regex Key=new Regex(@"\A[a-f0-9]{8}\z",RegexOptions.CultureInvariant);
    static readonly Regex Scope=new Regex(@"\A[a-f0-9]{24}\z",RegexOptions.CultureInvariant);
    readonly Dictionary<string,byte[]> cache=new Dictionary<string,byte[]>();
    string account="";
    static int Number(byte[] png,int at) {
        return (png[at]<<24)|(png[at+1]<<16)|(png[at+2]<<8)|png[at+3];
    }
    internal void Receive(string value) {
        if(String.IsNullOrEmpty(value)||value.Length>1024*1024)return;
        if(value=="clear"){lock(cache){cache.Clear();account="";}return;}
        var fields=value.Split(new[]{':'},3);
        if(fields.Length!=3||!Key.IsMatch(fields[0])||(fields[1]!=""&&!Scope.IsMatch(fields[1])))return;
        byte[] png;
        try {png=Convert.FromBase64String(fields[2]);}catch(FormatException){return;}
        if(png.Length<45||Number(png,0)!=unchecked((int)0x89504e47)||Number(png,4)!=0x0d0a1a0a||
           Number(png,8)!=13||Number(png,12)!=0x49484452||Number(png,png.Length-8)!=0x49454e44)return;
        int width=Number(png,16),height=Number(png,20);
        if(width<32||width>1800||height<24||height>1024)return;
        lock(cache){
            if(account!=fields[1]||(!cache.ContainsKey(fields[0])&&cache.Count>=32))cache.Clear();
            account=fields[1];cache[fields[0]]=png;
        }
    }
    internal byte[] Get(string path) {
        string[] fields=path.Split('/');
        if(fields.Length!=3||fields[0]!="stats"||!Key.IsMatch(fields[1])||
           (fields[2]!="0.png"&&fields[2]!="1.png"))return null;
        lock(cache){
            byte[] png;
            if(!cache.TryGetValue(fields[1],out png))return null;
            if(account!=""&&MatchHistory.CurrentScope()!=account)return null;
            return png;
        }
    }
}
