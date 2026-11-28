using System;
using System.ComponentModel;
using System.IO;
using System.IO.Compression;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using Microsoft.Win32.SafeHandles;

internal static class MenuBackup {
    const string Entry="game/dota_russian/pak02_dir.vpk";
    static string Folder(string marker){return Path.Combine(Path.GetDirectoryName(marker),"MenuBackup");}
    static string Pointer(string marker){return Path.Combine(Folder(marker),"current.txt");}
    static string Referenced(string marker){
        if(!File.Exists(Pointer(marker)))return null;
        string hash=File.ReadAllText(Pointer(marker)).Trim();
        if(!Regex.IsMatch(hash,@"\A[0-9A-F]{64}\z"))throw new IOException("Повреждена запись о резервной копии.");
        return Path.Combine(Folder(marker),hash+".zip");
    }
    internal static string Latest(string marker){
        string path=Referenced(marker);
        return path!=null&&File.Exists(path)?path:null;
    }
    internal static string Hash(Stream stream){
        using(var sha=SHA256.Create())return BitConverter.ToString(sha.ComputeHash(stream)).Replace("-","");
    }
    internal static void Verify(string path){
        using(var archive=ZipFile.OpenRead(path)){
            var entry=archive.GetEntry(Entry);
            if(entry==null||entry.Length>512L*1024*1024)throw new InvalidDataException("Повреждена резервная копия pak02.");
            using(var input=entry.Open())
                if(Hash(input)!=Path.GetFileNameWithoutExtension(path))throw new InvalidDataException("Контрольная сумма резервной копии не совпала.");
        }
    }
    internal static string Save(string marker,Stream current,string hash){
        Directory.CreateDirectory(Folder(marker));
        string target=Path.Combine(Folder(marker),hash+".zip"),previous=Latest(marker);
        if(!File.Exists(target)){
            string tmp=target+"."+Guid.NewGuid().ToString("N")+".tmp";
            try{
                using(var file=new FileStream(tmp,FileMode.CreateNew,FileAccess.ReadWrite,FileShare.None)){
                    using(var zip=new ZipArchive(file,ZipArchiveMode.Create,true)){
                        using(var output=zip.CreateEntry(Entry,CompressionLevel.NoCompression).Open()){
                            current.Position=0;current.CopyTo(output);
                        }
                    }
                    file.Flush(true);
                }
                File.Move(tmp,target);
            }finally{if(File.Exists(tmp))File.Delete(tmp);}
        }
        Verify(target);
        if(target!=previous){
            WriteAtomic(Pointer(marker),new[]{hash});
            if(previous!=null)try{File.Delete(previous);}catch(IOException){}catch(UnauthorizedAccessException){}
        }
        return target;
    }
    internal static void WriteAtomic(string path,string[] lines){
        string tmp=path+"."+Guid.NewGuid().ToString("N")+".tmp";
        try{
            using(var output=new FileStream(tmp,FileMode.CreateNew,FileAccess.Write,FileShare.None)){
                using(var writer=new StreamWriter(output,new System.Text.UTF8Encoding(false),1024,true))
                    foreach(var line in lines)writer.WriteLine(line);
                output.Flush(true);
            }
            if(File.Exists(path))File.Replace(tmp,path,null);else File.Move(tmp,path);
        }finally{if(File.Exists(tmp))File.Delete(tmp);}
    }
    internal static void RecoverIfFree(string backup,string dest,string expected){
        if(File.Exists(dest)||backup==null)return;
        string tmp=dest+"."+Guid.NewGuid().ToString("N")+".tmp";
        try{
            using(var zip=ZipFile.OpenRead(backup))zip.GetEntry(Entry).ExtractToFile(tmp);
            using(var input=File.OpenRead(tmp))if(Hash(input)!=expected)throw new IOException("Повреждена резервная копия pak02.");
            File.Move(tmp,dest);
        }finally{if(File.Exists(tmp))File.Delete(tmp);}
    }
    // Check and retire the exact file object held by this handle. No concurrent
    // writer or rename is allowed between hashing, backing up and marking it for deletion.
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)]
    static extern SafeFileHandle CreateFile(string name,uint access,uint share,IntPtr security,uint disposition,uint flags,IntPtr template);
    [DllImport("kernel32.dll",SetLastError=true)]
    static extern bool SetFileInformationByHandle(SafeFileHandle file,int informationClass,ref byte data,uint size);
    internal static string Retire(string dest,string marker,string expected,Action beforeDelete){
        if((File.GetAttributes(dest)&FileAttributes.ReparsePoint)!=0)throw new IOException("Файл pak02 является ссылкой.");
        const uint readAndDelete=0x80010000,shareRead=1,openExisting=3,openReparsePoint=0x00200000;
        using(var handle=CreateFile(dest,readAndDelete,shareRead,IntPtr.Zero,openExisting,openReparsePoint,IntPtr.Zero)){
            if(handle.IsInvalid)throw new IOException("Не удалось получить исключительный доступ к pak02.",new Win32Exception(Marshal.GetLastWin32Error()));
            using(var input=new FileStream(handle,FileAccess.Read)){
                if(Hash(input)!=expected)throw new IOException("Файл pak02 изменился. Он сохранён без изменений.");
                string backup=Save(marker,input,expected);
                if(beforeDelete!=null)beforeDelete();
                byte remove=1;
                if(!SetFileInformationByHandle(handle,4,ref remove,1))
                    throw new IOException("Не удалось освободить слот pak02.",new Win32Exception(Marshal.GetLastWin32Error()));
                return backup;
            }
        }
    }
    internal static void ClearFixture(string marker){
        string latest=Latest(marker);
        if(latest!=null){File.Delete(latest);File.Delete(Pointer(marker));Directory.Delete(Folder(marker));}
    }
}
