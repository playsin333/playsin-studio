using System;
using System.IO;
using System.IO.Compression;
using System.Reflection;

internal static class StudioInterface {
    internal static string Folder { get; private set; }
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
            try{Directory.Move(staging,folder);}
            catch(IOException){if(!File.Exists(Path.Combine(folder,".complete")))throw;}
            return Folder=folder;
        }finally{if(Directory.Exists(staging))Directory.Delete(staging,true);}
    }
}
