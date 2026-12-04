using System;
using System.IO;
using System.Collections.Generic;
using System.Globalization;
using System.Web.Script.Serialization;
using Microsoft.Win32;

internal sealed class CandyCounter {
    readonly string folder;
    internal CandyCounter(string directory) { folder = directory; }
    public sealed class History {
        public long Total { get; set; }
        public Dictionary<string,int> Sessions { get; set; }
    }

    // The loopback server serializes these requests. A retry submits the same
    // session maximum, so a reconnect cannot credit a successful roll twice.
    internal int ReadPart(string path) {
        string[] fields=path.Split('/');
        long session;
        int rolls,seed,part;
        if(fields.Length!=7 || fields[0]!="candy" ||
           !long.TryParse(fields[1],out session) || session<1 ||
           !int.TryParse(fields[2],out rolls) || rolls<0 || rolls>999999999 ||
           !int.TryParse(fields[3],out seed) || seed<0 || seed>999999999 ||
           !int.TryParse(fields[4],out part) || (part!=0 && part!=1) ||
           fields[6]!="state.png")throw new InvalidDataException();
        object active=Registry.GetValue(@"HKEY_CURRENT_USER\Software\Valve\Steam\ActiveProcess","ActiveUser",null);
        if(!(active is int) || (int)active==0)throw new IOException("Steam account unavailable");
        string file=Path.Combine(folder,"candy-"+unchecked((uint)(int)active).ToString(CultureInfo.InvariantCulture)+".json");
        // Both the legacy music endpoint and the separate counter can receive updates.
        using(var mutex=new System.Threading.Mutex(false,@"Local\PlaysinStudio.Candy.History")){
            try {if(!mutex.WaitOne(3000))throw new IOException("История лавки занята.");}
            catch(System.Threading.AbandonedMutexException){}
            try {return Update(file,fields[1],rolls,seed,part);}
            finally {mutex.ReleaseMutex();}
        }
    }
    static int Update(string file,string session,int rolls,int seed,int part){
        var json=new JavaScriptSerializer();
        var state=File.Exists(file)?json.Deserialize<History>(File.ReadAllText(file)):new History{Sessions=new Dictionary<string,int>()};
        int previous;
        state.Sessions.TryGetValue(session,out previous);
        long total=Math.Min(999999999L,Math.Max(state.Total-previous,seed)+Math.Max(previous,rolls));
        if(total!=state.Total || rolls>previous){
            state.Total=total;state.Sessions[session]=Math.Max(rolls,previous);
            string temp=file+".tmp";
            File.WriteAllText(temp,json.Serialize(state));
            if(File.Exists(file))File.Replace(temp,file,null);else File.Move(temp,file);
        }
        int prior=(int)Math.Max(0,total-Math.Max(previous,rolls));
        return part==0?prior&65535:prior>>16;
    }
}
