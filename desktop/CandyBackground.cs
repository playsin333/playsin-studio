using System;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Diagnostics;
using System.Threading;
using Microsoft.Win32;

internal static class CandyBackground {
    const string RunKey=@"Software\Microsoft\Windows\CurrentVersion\Run";
    const string Entry="Playsin Candy Counter";
    const string StopName=@"Local\PlaysinStudio.Candy.Stop";
    const string WorkerName=@"Local\PlaysinStudio.Candy.Worker";
    const string ReadyName=@"Local\PlaysinStudio.Candy.Ready";
    internal static string Address(string data) {
        string file=Path.Combine(data,"candy-endpoint.txt");
        if(!File.Exists(file)){
            var reserve=new TcpListener(IPAddress.Loopback,0);
            reserve.Start();
            int port;
            try {port=((IPEndPoint)reserve.LocalEndpoint).Port;} finally {reserve.Stop();}
            MenuBackup.WriteAtomic(file,new[]{port.ToString(System.Globalization.CultureInfo.InvariantCulture),Guid.NewGuid().ToString("N")});
        }
        var config=File.ReadAllLines(file);
        int n;Guid key;
        if(config.Length!=2||!int.TryParse(config[0],out n)||n<1024||n>65535||!Guid.TryParseExact(config[1],"N",out key))
            throw new IOException("Повреждены настройки локального счётчика лавки.");
        return "http://127.0.0.1:"+n+"/"+key.ToString("N")+"/";
    }
    internal static int Run(string data) {
        bool first;
        using(var mutex=new Mutex(true,WorkerName,out first)){
            if(!first)return 0;
            try {
                using(var stop=new EventWaitHandle(false,EventResetMode.ManualReset,StopName))
                using(var ready=new EventWaitHandle(false,EventResetMode.ManualReset,ReadyName))
                using(var server=new MusicBackground(data,true)){
                    ready.Set();stop.WaitOne();ready.Reset();
                }
                return 0;
            }catch(IOException){return 1;}catch(SocketException){return 1;}
            finally {mutex.ReleaseMutex();}
        }
    }
    internal static void Configure(bool enabled) {
        string exe=System.Windows.Forms.Application.ExecutablePath;
        using(var key=Registry.CurrentUser.CreateSubKey(RunKey)){
            if(!enabled){
                key.DeleteValue(Entry,false);
                EventWaitHandle stop;
                if(EventWaitHandle.TryOpenExisting(StopName,out stop))using(stop){
                    Mutex worker;
                    if(Mutex.TryOpenExisting(WorkerName,out worker))using(worker){
                        stop.Set();
                        bool finished;
                        try {finished=worker.WaitOne(5000);}catch(AbandonedMutexException){finished=true;}
                        if(!finished)throw new IOException("Счётчик лавки ещё завершает работу.");
                        worker.ReleaseMutex();
                    }
                }
                return;
            }
            using(var ready=new EventWaitHandle(false,EventResetMode.ManualReset,ReadyName)){
                if(!ready.WaitOne(0)){
                    using(var child=Process.Start(new ProcessStartInfo(exe,"--candy-counter"){UseShellExecute=false,CreateNoWindow=true})){
                        if(!ready.WaitOne(5000))throw new IOException("Сборка установлена, но счётчик лавки не запустился. Повторите применение.");
                    }
                }
                key.SetValue(Entry,"\""+exe+"\" --candy-counter");
            }
        }
    }
}
