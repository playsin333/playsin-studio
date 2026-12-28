using System.IO;

// Keep slot safety available to backup and recovery without loading the editor.
internal static partial class InstalledModsManager {
    internal const string Suffix=".playsin-off";
    internal static bool Disabled(string path){
        try{File.GetAttributes(path+Suffix);return true;}
        catch(FileNotFoundException){return false;}
        catch(DirectoryNotFoundException){return false;}
    }
    internal static void RequireActiveSlot(string path){
        if(Disabled(path))throw new IOException("Слот "+Path.GetFileName(path)+" занят отключённым модом. Откройте «Мои моды» и включите его.");
    }
}
