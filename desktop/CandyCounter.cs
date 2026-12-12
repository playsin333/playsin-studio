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
    static string ActiveFile(string directory) {
        object active=Registry.GetValue(@"HKEY_CURRENT_USER\Software\Valve\Steam\ActiveProcess","ActiveUser",null);
        if(!(active is int) || (int)active==0)return null;
        return Path.Combine(directory,"candy-"+unchecked((uint)(int)active).ToString(CultureInfo.InvariantCulture)+".json");
    }
    static History Load(string file) {
        if(!File.Exists(file))return new History{Sessions=new Dictionary<string,int>()};
        // The worker replaces its history atomically. Allow an update during a read.
        using(var input=new FileStream(file,FileMode.Open,FileAccess.Read,FileShare.Read|FileShare.Delete))
        using(var reader=new StreamReader(input)){
            var state=new JavaScriptSerializer().Deserialize<History>(reader.ReadToEnd());
            if(state==null || state.Sessions==null || state.Total<0 || state.Total>999999999)
                throw new InvalidDataException("Проверьте историю лавки.");
            return state;
        }
    }
    // Send only the active account's count, never its Steam ID or other sessions.
    internal static object Status(string directory) {
        try {
            string file=ActiveFile(directory);
            if(file==null)return new {type="candyStatus",state="offline"};
            return new {type="candyStatus",state="ready",total=Load(file).Total};
        } catch(Exception e) {
            System.Diagnostics.Debug.WriteLine(e.GetType().Name);
            return new {type="candyStatus",state="error"};
        }
    }

    // A retry submits the same session maximum, so a reconnect cannot credit
    // a successful roll twice. The server alone chooses the account file.
    internal int ReadPart(string path) {
        string file=ActiveFile(folder);
        if(file==null)throw new IOException("Steam account unavailable");
        return ReadPart(path,file);
    }
    internal static int ReadPart(string path,string file) {
        string[] fields=path.Split('/');
        long session;
        int rolls,seed,part;
        if(fields.Length==5 && fields[0]=="candy" && fields[1]=="count" &&
           (fields[2]=="0" || fields[2]=="1") && fields[4]=="state.png"){
            int total=(int)Load(file).Total;
            return fields[2]=="0"?total&65535:total>>16;
        }
        if(fields.Length!=7 || fields[0]!="candy" ||
           !long.TryParse(fields[1],out session) || session<1 ||
           !int.TryParse(fields[2],out rolls) || rolls<0 || rolls>999999999 ||
           !int.TryParse(fields[3],out seed) || seed<0 || seed>999999999 ||
           !int.TryParse(fields[4],out part) || (part!=0 && part!=1) ||
           fields[6]!="state.png")throw new InvalidDataException();
        // Both the legacy music endpoint and the separate counter can receive updates.
        using(var mutex=new System.Threading.Mutex(false,@"Local\PlaysinStudio.Candy.History")){
            try {if(!mutex.WaitOne(3000))throw new IOException("История лавки занята.");}
            catch(System.Threading.AbandonedMutexException){}
            try {return Update(file,fields[1],rolls,seed,part);}
            finally {mutex.ReleaseMutex();}
        }
    }
    static int Update(string file,string session,int rolls,int seed,int part){
        var state=Load(file);
        int previous;
        state.Sessions.TryGetValue(session,out previous);
        long total=Math.Min(999999999L,Math.Max(state.Total-previous,seed)+Math.Max(previous,rolls));
        if(total!=state.Total || rolls>previous){
            state.Total=total;state.Sessions[session]=Math.Max(rolls,previous);
            MenuBackup.WriteAtomic(file,new[]{new JavaScriptSerializer().Serialize(state)});
        }
        int prior=(int)Math.Max(0,total-Math.Max(previous,rolls));
        return part==0?prior&65535:prior>>16;
    }
}
