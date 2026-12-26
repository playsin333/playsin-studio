using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;

// BattlePass's ready-made ZIP targets Dota 7026. Use its translations only as a
// dictionary. Valve's installed files supply the current keys and Russian text.
internal static class CarnivalData {
    internal const string ZipHash = "099115576EC99CFCE3E8F484410B231F0FE4A81B14542C95DA92C2D9B581CFD2";
    internal const string Mode = "resource/localization/dark_carnival_game_mode_russian.txt";
    internal const string Novel = "resource/localization/novels/darkcarnival_russian.txt";
    internal const string Addon = "resource/addon_russian.txt";
    internal const string AddonDir = "game/dota_addons/dark_carnival";
    internal const string Index = "game/dota/pak01_dir.vpk";
    static readonly string[] Main = {
        Mode, Novel,
        "resource/subtitles/subtitles_event_dark_carnival_axehw_game_russian.txt",
        "resource/subtitles/subtitles_event_dark_carnival_pve_russian.txt",
        "resource/subtitles/subtitles_event_dark_carnival_tinker_game_russian.txt",
        "resource/subtitles/subtitles_event_midway_of_madness_announcer_cogliacci_russian.txt",
        "resource/subtitles/subtitles_event_midway_of_madness_boss_aghanim_russian.txt",
        "resource/subtitles/subtitles_event_midway_of_madness_boss_cogliacci_russian.txt"
    };
    static readonly Regex Pair = new Regex(@"^([ \t]*""([^""\r\n]+)""[ \t]+"")((?:\\.|[^""\\\r\n])*)""", RegexOptions.Multiline);
    static readonly Regex Russian = new Regex("[А-Яа-яЁё]");
    static readonly Regex Placeholder = new Regex(@"%[a-zA-Z0-9_]+%|\{[^}\r\n]*\}|%[sd]\b");
    static readonly UTF8Encoding Utf8 = new UTF8Encoding(false, true);

    static IEnumerable<string> Variables(string value) {
        return Placeholder.Matches(value).Cast<Match>().Select(m => m.Value).OrderBy(s => s, StringComparer.Ordinal);
    }

    internal static byte[] Merge(byte[] original, byte[] translated, out int changes) {
        var dictionary = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (Match pair in Pair.Matches(Utf8.GetString(translated))) {
            var value = pair.Groups[3].Value;
            if (Russian.IsMatch(value)) dictionary[pair.Groups[2].Value] = value;
        }
        int count = 0, matched = 0;
        var text = Pair.Replace(Utf8.GetString(original), pair => {
            var key = pair.Groups[2].Value;
            var value = pair.Groups[3].Value;
            string replacement;
            if (!dictionary.TryGetValue(key, out replacement)) return pair.Value;
            matched++;
            if (Russian.IsMatch(value) || !Variables(value).SequenceEqual(Variables(replacement))) return pair.Value;
            count++;
            return pair.Groups[1].Value + replacement + "\"";
        });
        if (matched == 0) throw new InvalidDataException("Строки BattlePass не совпадают с установленной версией Dota.");
        changes = count;
        return count == 0 ? original : Utf8.GetBytes(text);
    }

    internal static void Verify(byte[] zip) {
        using (var stream = new MemoryStream(zip))
            if (MenuBackup.Hash(stream) != ZipHash)
                throw new InvalidDataException("ZIP BattlePass изменился или повреждён. Для нового архива требуется обновление Studio.");
    }

    static byte[] Entry(ZipArchive zip, string path) {
        var entry = zip.GetEntry(path);
        if (entry == null || entry.Length <= 0 || entry.Length > 2 * 1024 * 1024)
            throw new InvalidDataException("В архиве BattlePass нет ожидаемого файла " + path);
        using (var stream = entry.Open())
        using (var output = new MemoryStream()) {
            stream.CopyTo(output);
            return output.ToArray();
        }
    }

    internal static Dictionary<string, byte[]> Source(byte[] bytes) {
        Verify(bytes);
        using (var zip = new ZipArchive(new MemoryStream(bytes), ZipArchiveMode.Read)) {
            var part = Entry(zip, "game/dota_russian/pak90_000.vpk");
            var texts = Read(new MemoryStream(Entry(zip, "game/dota_russian/pak90_dir.vpk")), Main,
                n => { if (n != 0) throw new InvalidDataException(); return new MemoryStream(part); });
            var addon = Read(new MemoryStream(Entry(zip, AddonDir + "/pak01_dir.vpk")), new[]{Addon}, null);
            if (texts.Count != Main.Length || !addon.ContainsKey(Addon))
                throw new InvalidDataException("Неполный набор файлов перевода BattlePass.");
            texts.Add(Addon, addon[Addon]);
            return texts;
        }
    }

    internal static Dictionary<string, byte[]> Local(string game) {
        string index = Path.Combine(game, Index);
        var texts = Read(File.OpenRead(index), Main, n =>
            File.OpenRead(Path.Combine(Path.GetDirectoryName(index), "pak01_" + n.ToString("000") + ".vpk")));
        string addon = Path.Combine(game, AddonDir, Addon);
        if (!texts.ContainsKey(Mode) || !texts.ContainsKey(Novel) || !File.Exists(addon))
            throw new InvalidDataException("В установленной Dota нет файлов Тёмного карнавала. Проверьте обновления игры и русский язык.");
        texts.Add(Addon, File.ReadAllBytes(addon));
        return texts;
    }

    internal static byte[][] Build(string game, byte[] zip) {
        var source = Source(zip);
        var local = Local(game);
        var main = new Dictionary<string, byte[]>();
        var addon = new Dictionary<string, byte[]>();
        foreach (var item in source) {
            byte[] original;
            byte[] output = item.Value;
            if (local.TryGetValue(item.Key, out original)) {
                int changes;
                output = Merge(original, item.Value, out changes);
                if (changes == 0) continue;
            }
            (item.Key == Addon ? addon : main).Add(item.Key, output);
        }
        if (main.Count == 0 && addon.Count == 0)
            throw new InvalidDataException("Все найденные строки переведены в вашей версии Dota.");
        return new[]{Pack(main), Pack(addon)};
    }

    static uint Crc(byte[] bytes) {
        uint crc = UInt32.MaxValue;
        foreach (byte value in bytes) {
            crc ^= value;
            for (int bit = 0; bit < 8; bit++) crc = (crc >> 1) ^ ((crc & 1) == 1 ? 0xedb88320u : 0u);
        }
        return ~crc;
    }

    static string Key(byte[] tree, ref int pos, bool read) {
        int start = pos, end = Array.IndexOf(tree, (byte)0, start);
        if (end < 0) throw new InvalidDataException();
        pos = end + 1;
        if (end == start) return null;
        return read ? Encoding.ASCII.GetString(tree, start, end-start) : "";
    }

    // Only the requested .txt entries are opened. Valve and BattlePass use
    // both external chunks (v2) and inline data (v1), with optional preload.
    internal static Dictionary<string, byte[]> Read(Stream input, string[] paths, Func<int, Stream> openPart) {
        var result = new Dictionary<string, byte[]>();
        using (var reader = new BinaryReader(input)) {
            if (reader.ReadUInt32() != 0x55aa1234u) throw new InvalidDataException("Некорректный VPK.");
            uint version = reader.ReadUInt32(), size = reader.ReadUInt32();
            if ((version != 1 && version != 2) || size > 128*1024*1024) throw new InvalidDataException();
            int header = version == 2 ? 28 : 12;
            input.Position = header;
            byte[] tree = reader.ReadBytes((int)size);
            if (tree.Length != size) throw new EndOfStreamException();
            int pos = 0;
            string ext, dir, stem;
            while ((ext = Key(tree, ref pos, true)) != null)
                while ((dir = Key(tree, ref pos, ext == "txt")) != null)
                    while ((stem = Key(tree, ref pos, ext == "txt")) != null) {
                        int start = pos;
                        if (pos + 18 > tree.Length || BitConverter.ToUInt16(tree, pos+16) != 65535) throw new InvalidDataException();
                        int preload = BitConverter.ToUInt16(tree, pos+4), index = BitConverter.ToUInt16(tree, pos+6);
                        pos += 18 + preload;
                        if (pos > tree.Length) throw new InvalidDataException();
                        if (ext != "txt") continue;
                        string path = dir + "/" + stem + ".txt";
                        if (paths != null && !paths.Contains(path)) continue;
                        uint offset = BitConverter.ToUInt32(tree, start+8), length = BitConverter.ToUInt32(tree, start+12);
                        if (length > 8*1024*1024) throw new InvalidDataException();
                        byte[] bytes = new byte[preload + (int)length];
                        Array.Copy(tree, start+18, bytes, 0, preload);
                        bool external = index != 32767;
                        if (external && openPart == null) throw new InvalidDataException();
                        using (Stream part = external ? openPart(index) : null) {
                            var stream = part ?? input;
                            stream.Position = (external ? 0L : header + (long)size) + offset;
                            for (int n = preload; n < bytes.Length;) {
                                int chunk = stream.Read(bytes, n, bytes.Length - n);
                                if (chunk == 0) throw new EndOfStreamException();
                                n += chunk;
                            }
                        }
                        if (Crc(bytes) != BitConverter.ToUInt32(tree, start))
                            throw new InvalidDataException("Повреждён текст Dota или BattlePass " + path);
                        result.Add(path, bytes);
                    }
        }
        return result;
    }

    // Group stems under each folder once, including all six subtitle files.
    internal static byte[] Pack(Dictionary<string, byte[]> texts) {
        if (texts.Count == 0) return null;
        using (var tree = new MemoryStream())
        using (var data = new MemoryStream())
        using (var writer = new BinaryWriter(tree)) {
            writer.Write(Encoding.ASCII.GetBytes("txt\0"));
            foreach (var group in texts.GroupBy(t => t.Key.Substring(0, t.Key.LastIndexOf('/')))) {
                writer.Write(Encoding.ASCII.GetBytes(group.Key + "\0"));
                foreach (var item in group) {
                    var bytes = item.Value;
                    writer.Write(Encoding.ASCII.GetBytes(Path.GetFileNameWithoutExtension(item.Key) + "\0"));
                    writer.Write(Crc(bytes)); writer.Write((ushort)0); writer.Write((ushort)32767);
                    writer.Write((uint)data.Length); writer.Write((uint)bytes.Length); writer.Write((ushort)65535);
                    data.Write(bytes, 0, bytes.Length);
                }
                writer.Write((byte)0);
            }
            writer.Write((ushort)0);
            using (var file = new MemoryStream())
            using (var pack = new BinaryWriter(file)) {
                pack.Write(0x55aa1234u); pack.Write(1u); pack.Write((uint)tree.Length);
                tree.WriteTo(file); data.WriteTo(file);
                return file.ToArray();
            }
        }
    }
}
