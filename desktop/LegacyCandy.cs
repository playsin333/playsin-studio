using System;
using System.IO;
using System.Threading;
using Microsoft.Win32;

// Earlier releases registered a per-user worker alongside an installed pak02.
// Only retire it when that Studio-owned package is actually removed or disabled.
// No worker is started for restored archives, and the user's ledger is untouched.
internal static class LegacyCandy {
    const string RunKey=@"Software\Microsoft\Windows\CurrentVersion\Run";
    const string Entry="Playsin Candy Counter";
    const string StopName=@"Local\PlaysinStudio.Candy.Stop";
    const string WorkerName=@"Local\PlaysinStudio.Candy.Worker";

    internal static bool OwnedCommand(string command){
        const string suffix="\" --candy-counter";
        if(String.IsNullOrEmpty(command)||command[0]!='"'||!command.EndsWith(suffix,StringComparison.Ordinal))return false;
        int end=command.Length-suffix.Length;
        if(end<=1||command.IndexOf('"',1)!=end)return false;
        string exe=command.Substring(1,end-1);
        return exe.Length>3&&exe[1]==':'&&exe[2]=='\\'&&exe.EndsWith(@"\PlaysinStudio.exe",StringComparison.OrdinalIgnoreCase);
    }

    internal static void Stop(){
        using(var key=Registry.CurrentUser.OpenSubKey(RunKey,true)){
            if(key!=null&&OwnedCommand(key.GetValue(Entry,null,RegistryValueOptions.DoNotExpandEnvironmentNames) as string))
                key.DeleteValue(Entry,false);
        }
        EventWaitHandle stop;
        if(!EventWaitHandle.TryOpenExisting(StopName,out stop))return;
        using(stop){
            Mutex worker;
            if(!Mutex.TryOpenExisting(WorkerName,out worker))return;
            using(worker){
                stop.Set();
                bool finished;
                try{finished=worker.WaitOne(5000);}catch(AbandonedMutexException){finished=true;}
                if(!finished)throw new IOException("Старая служба ещё завершает работу.");
                worker.ReleaseMutex();
            }
        }
    }
}
