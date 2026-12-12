using System;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Threading;

internal static class StudioInterface {
    internal static string Folder { get; private set; }
    // A freshly extracted file may still be open in a Windows file scanner.
    // Wait for that handle to close without repeating the entire extraction.
    static void Publish(string staging,string folder) {
        for(int attempt=0;;attempt++){
            try {Directory.Move(staging,folder);return;}
            catch(IOException ex){
                if(File.Exists(Path.Combine(folder,".complete")))return;
                int code=ex.HResult&0xffff;
                if(attempt>=6 || (code!=5 && code!=32 && code!=33))throw;
            }
            catch(UnauthorizedAccessException){
                if(File.Exists(Path.Combine(folder,".complete")))return;
                if(attempt>=6)throw;
            }
            Thread.Sleep(50<<attempt);
        }
    }
    // Publish a complete directory before WebView can request any of its modules.
    internal static string Prepare(string data) {
        var assembly=Assembly.GetExecutingAssembly();
        var parent=Path.Combine(data,"Interface");
        Directory.CreateDirectory(parent);
        var folder=Path.Combine(parent,assembly.ManifestModule.ModuleVersionId.ToString("N"));
        if(File.Exists(Path.Combine(folder,".complete")))return Folder=folder;
        var staging=Path.Combine(parent,"new-"+Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(staging);
        try {
            using(var input=assembly.GetManifestResourceStream("Playsin.Interface.zip"))
            using(var archive=new ZipArchive(input,ZipArchiveMode.Read)){
                foreach(var entry in archive.Entries){
                    var path=Path.GetFullPath(Path.Combine(staging,entry.FullName));
                    if(!path.StartsWith(staging+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))
                        throw new InvalidDataException("Недопустимый путь в ресурсах интерфейса.");
                    if(entry.Name.Length==0){Directory.CreateDirectory(path);continue;}
                    Directory.CreateDirectory(Path.GetDirectoryName(path));
                    entry.ExtractToFile(path);
                }
            }
            File.WriteAllText(Path.Combine(staging,".complete"),"OK");
            Publish(staging,folder);
            return Folder=folder;
        }finally{if(Directory.Exists(staging))Directory.Delete(staging,true);}
    }
}
