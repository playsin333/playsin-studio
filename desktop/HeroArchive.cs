using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

// Local cosmetic deltas. Only the small catalog travels with Studio. The original
// model bytes are read by logical resource path from this machine's Dota install.
internal sealed class HeroArchive : IDisposable {
    const string Manifest="Playsin.HeroMixer.txt";
    const uint Signature=0x55aa1234;
    internal const int Count=128;
    internal static readonly string Empty=new string('0',Count);
    internal static bool Available {get{return Assembly.GetExecutingAssembly().GetManifestResourceInfo(Manifest)!=null;}}
    static readonly Encoding Utf8=new UTF8Encoding(false,true);
    static void Check(bool ok,string message){
        if(!ok)throw new InvalidDataException(message);
    }
    sealed class Entry {
        public string Path,Ext,Folder,Stem;
        public int Length;
        public uint CRC;
        public int[][] Chunks;
    }
    sealed class Reference {
        public byte[] Preload;
        public long Offset;
        public int Volume,Length;
    }
    readonly List<Entry> entries=new List<Entry>();
    readonly Dictionary<string,Reference> originals=new Dictionary<string,Reference>(StringComparer.Ordinal);
    readonly FileStream data;
    internal IEnumerable<string> Paths {get{return entries.Select(x=>x.Path);}}
    internal static string DirectoryPath {get{return Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"HeroMixer");}}
    internal static void Validate(string value){
        Check(value!=null && value.Length==Count && value.All(c=>c>='0'&&c<='2'),"Неверный список героев.");
    }
    static string[] ManifestLines(){
        using(var stream=Assembly.GetExecutingAssembly().GetManifestResourceStream(Manifest)){
            Check(stream!=null,"Для этой сборки нет набора моделей. Откройте полную версию Studio.");
            using(var f=new StreamReader(stream,Utf8))return new[]{f.ReadLine(),f.ReadLine(),f.ReadLine()};
        }
    }
    static FileStream Open(string name,string expected){
        string path=Path.Combine(DirectoryPath,name);
        if(!File.Exists(path))throw new IOException("Отсутствует HeroMixer\\"+name+". Распакуйте весь архив Studio.");
        var file=File.OpenRead(path);
        try{
            Check(String.Equals(MenuBackup.Hash(file),expected,StringComparison.OrdinalIgnoreCase),
                "Файл HeroMixer\\"+name+" отличается от комплекта Studio. Распакуйте архив заново.");
            file.Position=0;return file;
        }catch{file.Dispose();throw;}
    }
    internal HeroArchive(string selection){
        Validate(selection);
        var hashes=ManifestLines();
        var ids=new List<int>();
        using(var reader=new StreamReader(Open("heroes.tsv",hashes[0]),Utf8)){
            string line;
            while((line=reader.ReadLine())!=null)ids.Add(Number(line.Split('\t')[0]));
        }
        ids.Sort();
        Check(ids.Count==Count && ids.Distinct().Count()==Count && ids.First()>0,"Неверный каталог героев.");
        // The wire order is increasing hero ID, irrespective of the UI sort order.
        var byHero=new Dictionary<int,int>();
        int both=0;
        for(int i=0;i<ids.Count;i++){int style=selection[i]-'0';byHero.Add(ids[i],style);both|=style;}
        byHero[0]=both;
        var seen=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        using(var reader=new StreamReader(Open("index.tsv",hashes[1]),Utf8)){
            string line;
            while((line=reader.ReadLine())!=null){
                var row=line.Split('\t');
                Check(row.Length==6,"Повреждён индекс модов.");
                int mask=Number(row[1]);
                if((byHero[Number(row[0])]&mask)==0)continue;
                string path=row[2];
                int slash=path.LastIndexOf('/'),dot=path.LastIndexOf('.');
                Check(slash>0 && dot>slash+1 && seen.Add(path) && !path.Contains("..") &&
                    (path.StartsWith("models/",StringComparison.Ordinal) || path.StartsWith("materials/",StringComparison.Ordinal) ||
                     path=="particles/units/heroes/hero_wisp/wisp_ambient_a.vpcf_c"),"Некорректный ресурс в наборе героев.");
                var e=new Entry{ Path=path,Ext=path.Substring(dot+1),Folder=path.Substring(0,slash),
                    Stem=path.Substring(slash+1,dot-slash-1),Length=Number(row[3]),
                    CRC=uint.Parse(row[4],CultureInfo.InvariantCulture),
                    Chunks=row[5].Split(',').Select(chunk=>chunk.Split(':').Select(Number).ToArray()).ToArray() };
                Check(e.Length>0 && e.Length<=64*1024*1024 && e.Chunks.All(a=>a.Length==3 || a.Length==4) &&
                    e.Chunks.Sum(a=>a[2])==e.Length,"Неверный объём данных для "+path);
                if(e.Chunks.Any(c=>c[1]==0 || c.Length==4))originals.Add(path,null);
                entries.Add(e);
            }
        }
        Check(entries.Count>0 && entries.Sum(e=>(long)e.Length)<512L*1024*1024,"Нет выбранных моделей или превышен лимит пакета.");
        data=Open("data.bin",hashes[2]);
    }
    static int Number(string s){return int.Parse(s,NumberStyles.None,CultureInfo.InvariantCulture);}
    public void Dispose(){data.Dispose();}

    static string Key(byte[] tree,ref int pos){
        int begin=pos,end=Array.IndexOf(tree,(byte)0,begin);
        Check(end>=0,"Повреждён каталог ресурсов Dota.");
        pos=end+1;return Utf8.GetString(tree,begin,end-begin);
    }
    static void Fill(Stream file,byte[] bytes,int start,int length){
        while(length>0){
            int n=file.Read(bytes,start,length);
            if(n<=0)throw new EndOfStreamException("Не хватает данных модели. Проверьте комплект и файлы Dota.");
            start+=n;length-=n;
        }
    }
    // Parse only the directory of pak01. Keep no full models between iterations.
    void ReadOriginals(string index){
        if(originals.Count==0)return;
        byte[] tree;int header;
        using(var f=new BinaryReader(File.OpenRead(index))){
            Check(f.ReadUInt32()==Signature,"Не найден каталог Dota.");
            uint v=f.ReadUInt32(),size=f.ReadUInt32();header=v==2?28:12;
            Check((v==1||v==2) && size<=128*1024*1024 && size+header<=f.BaseStream.Length,"Не удалось прочитать каталог Dota.");
            f.BaseStream.Position=header;tree=f.ReadBytes((int)size);
        }
        int p=0,remaining=originals.Count;
        string ext,dir,name;
        while((ext=Key(tree,ref p)).Length>0){
            bool wanted=ext=="vmdl_c"||ext=="vpcf_c";
            while((dir=Key(tree,ref p)).Length>0){
                while((name=Key(tree,ref p)).Length>0){
                    Check(p+18<=tree.Length && BitConverter.ToUInt16(tree,p+16)==65535,"Повреждена запись каталога Dota.");
                    int start=p,pre=BitConverter.ToUInt16(tree,p+4);
                    p+=18+pre;Check(p<=tree.Length,"Повреждён заголовок модели Dota.");
                    if(!wanted)continue;
                    string path=dir+"/"+name+"."+ext;
                    if(!originals.ContainsKey(path))continue;
                    int volume=BitConverter.ToUInt16(tree,start+6);
                    var item=new Reference{Volume=volume,Length=checked((int)BitConverter.ToUInt32(tree,start+12)),
                        Offset=(long)BitConverter.ToUInt32(tree,start+8)+(volume==32767?header+tree.Length:0),Preload=new byte[pre]};
                    Check(item.Length<=64*1024*1024 && originals[path]==null,"Некорректная запись модели "+path);
                    Buffer.BlockCopy(tree,start+18,item.Preload,0,pre);originals[path]=item;
                    if(--remaining==0)return;
                }
            }
        }
        throw new InvalidDataException("После обновления Dota отсутствует ресурс "+originals.First(x=>x.Value==null).Key+". Нужен обновлённый набор.");
    }
    byte[] Decode(Entry entry,string index){
        byte[] output=new byte[entry.Length],baseBytes=null;
        Reference source;
        if(originals.TryGetValue(entry.Path,out source)){
            baseBytes=new byte[source.Length+source.Preload.Length];
            Buffer.BlockCopy(source.Preload,0,baseBytes,0,source.Preload.Length);
            if(source.Length>0){
                string file=source.Volume==32767?index:Path.Combine(Path.GetDirectoryName(index),"pak01_"+source.Volume.ToString("000",CultureInfo.InvariantCulture)+".vpk");
                using(var f=File.OpenRead(file)){f.Position=source.Offset;Fill(f,baseBytes,source.Preload.Length,source.Length);}
            }
        }
        int pos=0;
        foreach(int[] c in entry.Chunks){
            int offset=c[0],stored=c[1],size=c[2];
            if(stored==0||c.Length==4){
                int first=stored==0?offset:c[3];
                if(baseBytes==null || first>baseBytes.Length-size)throw Outdated(entry.Path);
                if(stored==0)Buffer.BlockCopy(baseBytes,first,output,pos,size);
            }
            if(stored!=0){
                Check(stored<=size && offset<=data.Length-stored,"Повреждены данные набора.");
                data.Position=offset;
                if(stored==size)Fill(data,output,pos,size);
                else{
                    var compressed=new byte[stored];Fill(data,compressed,0,stored);
                    using(var z=new DeflateStream(new MemoryStream(compressed),CompressionMode.Decompress)){
                        Fill(z,output,pos,size);Check(z.ReadByte()==-1,"Лишние данные в записи модели.");
                    }
                }
                if(c.Length==4)for(int j=0;j<size;j++)output[pos+j]^=baseBytes[c[3]+j];
            }
            pos+=size;
        }
        if(~PackInspection.Update(UInt32.MaxValue,output,0,output.Length)!=entry.CRC)throw Outdated(entry.Path);
        return output;
    }
    static Exception Outdated(string path){
        return new InvalidDataException("Модель отличается от версии набора. Возможно, Dota обновилась. Пакет не установлен. Файл "+path);
    }
    static void Name(BinaryWriter w,string s){w.Write(Utf8.GetBytes(s));w.Write((byte)0);}
    static int Padded(int length){return (length+3)&~3;}
    // Sort by extension, folder and stem to reproduce the two reference VPKs exactly.
    internal string Build(string game,string temp){
        string index=Path.Combine(game,"game","dota","pak01_dir.vpk");
        ReadOriginals(index);
        var ordered=entries.OrderBy(e=>e.Ext,StringComparer.Ordinal).ThenBy(e=>e.Folder,StringComparer.Ordinal)
            .ThenBy(e=>e.Stem,StringComparer.Ordinal).ToList();
        int body=0;
        byte[] tree;
        using(var buf=new MemoryStream())
        using(var writer=new BinaryWriter(buf)){
            foreach(var formats in ordered.GroupBy(e=>e.Ext)){
                Name(writer,formats.Key);
                foreach(var folder in formats.GroupBy(e=>e.Folder)){
                    Name(writer,folder.Key);
                    foreach(var e in folder){
                        body=Padded(body);Name(writer,e.Stem);writer.Write(e.CRC);writer.Write((ushort)0);
                        writer.Write((ushort)32767);writer.Write(body);writer.Write(e.Length);writer.Write((ushort)65535);
                        body=checked(body+e.Length);
                    }
                    writer.Write((byte)0);
                }
                writer.Write((byte)0);
            }
            writer.Write((byte)0);tree=buf.ToArray();
        }
        using(var output=new FileStream(temp,FileMode.CreateNew,FileAccess.ReadWrite,FileShare.None,131072))
        using(var w=new BinaryWriter(output))
        using(var md5=MD5.Create()){
            w.Write(Signature);w.Write(2);w.Write(tree.Length);w.Write(body);w.Write(0);w.Write(48);w.Write(0);w.Write(tree);
            int at=0;
            foreach(var e in ordered){
                while((at&3)!=0){w.Write((byte)0);at++;}
                w.Write(Decode(e,index));at+=e.Length;
            }
            Check(at==body,"Не совпадает размер пакета моделей.");
            w.Write(md5.ComputeHash(tree));w.Write(md5.ComputeHash(new byte[0]));
            w.Flush();output.Position=0;var footer=md5.ComputeHash(output);
            w.Write(footer);w.Flush();output.Flush(true);output.Position=0;
            return MenuBackup.Hash(output);
        }
    }
}
