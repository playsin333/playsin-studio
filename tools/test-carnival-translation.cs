using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using System.Collections.Generic;

internal static class CarnivalTests {
    static void Check(bool value, string name) {
        if (!value) throw new Exception("Failed: " + name);
    }
    static void Reject(Action action, string name) {
        try { action(); } catch (InvalidDataException) { return; }
        throw new Exception("Accepted " + name);
    }
    static byte[] Text(string value) { return Encoding.UTF8.GetBytes(value); }

    static void Offline() {
        string current = "\uFEFF\"lang\"\r\n{\r\n\t\"new\" \"Новое\"\r\n\t\"official\" \"Текст Valve\"\r\n\t\"same\" \"One {s:a}\"\r\n\t\"mismatch\" \"Value %d\"\r\n}";
        string old = "\t\"official\" \"Старое\"\n\t\"same\" \"Один {s:a}\"\n\t\"mismatch\" \"Значение %s\"\n\t\"gone\" \"Удалено\"";
        int count;
        byte[] output = CarnivalData.Merge(Text(current), Text(old), out count);
        Check(count == 1 && Encoding.UTF8.GetString(output) == current.Replace("One", "Один"), "merge, placeholders and BOM");
        var sample = new Dictionary<string,byte[]> { { "resource/a.txt", output }, { "resource/b.txt", Text("data") } };
        var vpk = CarnivalData.Pack(sample);
        Check(CarnivalData.Read(new MemoryStream(vpk), new[]{"resource/a.txt"}, null).Single().Value.SequenceEqual(output), "round trip");
        vpk[vpk.Length-1] ^= 1;
        Reject(() => CarnivalData.Read(new MemoryStream(vpk), null, null), "corrupt VPK");
        Reject(() => CarnivalData.Source(Text("bad archive")), "changed ZIP");
        Console.WriteLine("Offline: merge, placeholders, VPK CRC and ZIP digest OK");
    }

    static Dictionary<string,string> Values(byte[] bytes) {
        var result = new Dictionary<string,string>(StringComparer.Ordinal);
        foreach (Match pair in Regex.Matches(Encoding.UTF8.GetString(bytes), @"^\s*""([^""]+)""\s+""((?:\\.|[^""\\])*)""", RegexOptions.Multiline))
            result[pair.Groups[1].Value] = pair.Groups[2].Value;
        return result;
    }

    static void Compare(Dictionary<string,byte[]> local, Dictionary<string,byte[]> source, byte[][] packs) {
        var output = new Dictionary<string,byte[]>();
        foreach (var pack in packs.Where(p => p != null))
            foreach (var entry in CarnivalData.Read(new MemoryStream(pack), null, null))
                output.Add(entry.Key, entry.Value);
        Check(output.Keys.All(source.ContainsKey), "no other files in output");
        foreach (var item in local) {
            var original = Values(item.Value);
            var zip = Values(source[item.Key]);
            var built = output.ContainsKey(item.Key) ? Values(output[item.Key]) : original;
            Check(original.Keys.SequenceEqual(built.Keys), "all Valve keys retained");
            foreach (var key in original.Keys) {
                if (Regex.IsMatch(original[key], "[А-Яа-яЁё]") || !zip.ContainsKey(key))
                    Check(original[key] == built[key], "preserve official text " + key);
                if (original[key] != built[key]) Check(zip[key] == built[key], "translated text " + key);
            }
            Console.WriteLine("{0}: keys={1} newer={2} translated={3} written={4}", item.Key, original.Count,
                original.Keys.Except(zip.Keys).Count(), original.Keys.Count(k => original[k] != built[k]), output.ContainsKey(item.Key));
        }
        var extra = source.Keys.Except(local.Keys).ToArray();
        foreach (string path in extra)
            Check(path.StartsWith("resource/subtitles/") && output[path].SequenceEqual(source[path]), "unchanged subtitles");
        Console.WriteLine("New subtitle files={0}. No current Valve keys or Russian values lost.", extra.Length);
    }

    static void Fixture(string root, byte[] zip, Dictionary<string,byte[]> source) {
        // Exercise the real transaction only on a new fake game in the test directory.
        string game = Path.Combine(root, "fixture"), data = Path.Combine(root, "data");
        string mainDir = Directory.CreateDirectory(Path.Combine(game, "game/dota_russian")).FullName;
        string addonDir = Directory.CreateDirectory(Path.Combine(game, CarnivalData.AddonDir)).FullName;
        Directory.CreateDirectory(Path.Combine(addonDir, "resource"));
        Directory.CreateDirectory(Path.Combine(game, "game/dota"));
        string cache = Directory.CreateDirectory(Path.Combine(data, "CarnivalTranslation")).FullName;
        File.WriteAllBytes(Path.Combine(cache, CarnivalData.ZipHash + ".zip"), zip);
        string main = Path.Combine(mainDir, "pak90_dir.vpk"), addon = Path.Combine(addonDir, "pak01_dir.vpk");
        var baseline = new Dictionary<string,byte[]> { { CarnivalData.Mode, source[CarnivalData.Mode] }, { CarnivalData.Novel, source[CarnivalData.Novel] } };
        File.WriteAllBytes(Path.Combine(game, CarnivalData.Index), CarnivalData.Pack(baseline));
        string key = Values(source[CarnivalData.Addon]).First(e => Regex.IsMatch(e.Value, @"^[А-Яа-яЁё ]+$")).Key;
        File.WriteAllBytes(Path.Combine(addonDir, CarnivalData.Addon), Text("\"" + key + "\" \"Example\""));
        Func<string,string> run = action => CarnivalTranslation.Run(game,data,action).GetAwaiter().GetResult();
        Check(run("status") == "absent", "absent");
        File.WriteAllText(addon, "other");
        Check(run("status") == "occupied" && run("remove") == "occupied" && File.ReadAllText(addon) == "other", "reserved addon");
        File.Delete(addon);
        Check(run("install") == "installed" && File.Exists(main) && File.Exists(addon), "both installed");
        Check(run("status") == "installed" && run("install") == "installed", "rebuild");
        var first = File.ReadAllBytes(main);
        var second = File.ReadAllBytes(addon);
        using (var held = File.OpenRead(addon)) {
            bool failed = false;
            try { run("remove"); } catch (IOException) { failed = true; }
            Check(failed, "locked addon must prevent uninstall");
        }
        Check(File.ReadAllBytes(main).SequenceEqual(first) && File.ReadAllBytes(addon).SequenceEqual(second)
            && run("status") == "installed", "rollback first slot after second slot fails");
        string manifest = Directory.GetFiles(cache, "*.txt").Single();
        string old = File.ReadAllText(manifest).Split(' ')[0] + " oldstamp";
        File.Delete(addon);
        File.WriteAllText(manifest, old);
        Check(run("status") == "stale" && run("install") == "installed", "upgrade from one VPK");
        File.WriteAllText(addon, "changed outside Studio");
        Check(run("status") == "partial" && run("remove") == "occupied", "uninstall during conflict");
        Check(!File.Exists(main) && File.ReadAllText(addon) == "changed outside Studio", "preserve foreign files");
        File.Delete(addon);
        Check(run("install") == "installed" && run("remove") == "absent" && !File.Exists(main) && !File.Exists(addon), "clean uninstall");
        Console.WriteLine("Fixture: install, update, rollback, migration, conflicts and uninstall OK");
    }

    public static void Main(string[] args) {
        Offline();
        if (args.Length < 2) return;
        // Mirror Studio.Main when compiling directly with the legacy Framework csc.
        System.Net.ServicePointManager.SecurityProtocol = System.Net.SecurityProtocolType.Tls12;
        var zip = args[1] == "-download" ? CarnivalTranslation.Download().GetAwaiter().GetResult() : File.ReadAllBytes(args[1]);
        var source = CarnivalData.Source(zip);
        Check(source.Count == 9, "9 texts from the ZIP for Dota 7026");
        Console.WriteLine("Verified BattlePass ZIP for Dota 7026, {0} bytes, SHA256 {1}", zip.Length, CarnivalData.ZipHash);
        Fixture(args[0], zip, source);
        if (args.Length < 3) return;
        // The actual install path is read-only here. Never pass it to Run.
        string game = args[2];
        var packs = CarnivalData.Build(game, zip);
        Compare(CarnivalData.Local(game), source, packs);
        if (args.Length < 4) return;
        string[] paths = { "game/dota_russian/pak90_dir.vpk", CarnivalData.AddonDir + "/pak01_dir.vpk" };
        if (Directory.Exists(args[3])) throw new IOException("Expected a new output directory.");
        for (int i = 0; i < packs.Length; i++) {
            if (packs[i] == null) continue;
            string dest = Path.Combine(args[3], paths[i]);
            Directory.CreateDirectory(Path.GetDirectoryName(dest));
            using (var file = new FileStream(dest, FileMode.CreateNew, FileAccess.Write))
                file.Write(packs[i], 0, packs[i].Length);
            Console.WriteLine("Exported {0} bytes to {1}", packs[i].Length, paths[i]);
        }
    }
}
