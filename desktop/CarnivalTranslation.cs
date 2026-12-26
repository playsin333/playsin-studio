using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Text;
using System.Threading.Tasks;

internal static class CarnivalTranslation {
    internal const string Guide = "https://battlepass.ru/dota2/temnyy-karnaval/russkiy-perevod";
    internal const string Archive = Guide + "/dota-carnival-ru-pak.zip";
    const string Empty = "-";

    static string Hash(string path) {
        if (!File.Exists(path)) return Empty;
        using (var stream = File.OpenRead(path)) return MenuBackup.Hash(stream);
    }

    static string Stamp(string game) {
        var index = new FileInfo(Path.Combine(game, CarnivalData.Index));
        var addon = new FileInfo(Path.Combine(game, CarnivalData.AddonDir, CarnivalData.Addon));
        return index.Length + "-" + index.LastWriteTimeUtc.Ticks + "-" +
            (addon.Exists ? addon.Length + "-" + addon.LastWriteTimeUtc.Ticks : Empty) + "-" + CarnivalData.ZipHash;
    }

    internal static async Task<byte[]> Download() {
        using (var client = new HttpClient(new HttpClientHandler { UseCookies = false })) {
            client.Timeout = TimeSpan.FromSeconds(45);
            client.MaxResponseContentBufferSize = 1024 * 1024;
            byte[] zip;
            try { zip = await client.GetByteArrayAsync(Archive).ConfigureAwait(false); }
            catch (TaskCanceledException ex) { throw new IOException("BattlePass не ответил за 45 секунд. Повторите попытку.", ex); }
            catch (HttpRequestException ex) { throw new IOException("Не удалось скачать ZIP BattlePass. Проверьте подключение и повторите попытку.", ex); }
            CarnivalData.Verify(zip);
            return zip;
        }
    }

    static async Task<byte[]> Cached(string cache) {
        string path = Path.Combine(cache, CarnivalData.ZipHash + ".zip");
        if (File.Exists(path) && Hash(path) == CarnivalData.ZipHash) return File.ReadAllBytes(path);
        var zip = await Download().ConfigureAwait(false);
        string temp = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try {
            File.WriteAllBytes(temp, zip);
            if (File.Exists(path)) File.Replace(temp, path, null); else File.Move(temp, path);
        } finally { File.Delete(temp); }
        return zip;
    }

    static void ClosedGame() {
        var games = Process.GetProcessesByName("dota2");
        foreach (var process in games) process.Dispose();
        if (games.Length > 0) throw new IOException("Сначала закройте Dota 2.");
    }

    // Existing Studio versions track the main hash and game stamp. A third
    // field now records the separate addon. Never claim an untracked package.
    sealed class Slot {
        internal readonly string PathName, Before;
        internal readonly bool Owned, Conflict;
        readonly string temp, backup;
        bool applied;
        internal Slot(string path, int field, string[] records) {
            PathName = path;
            Before = Hash(path);
            Owned = Before != Empty && records.Any(record => record.Split(' ').ElementAtOrDefault(field) == Before);
            string dir = Path.GetDirectoryName(path);
            Conflict = (Before != Empty && !Owned) || Directory.Exists(path) ||
                (Directory.Exists(dir) && (File.Exists(Path.Combine(dir, "dc_ru_battlepass.txt")) ||
                    Directory.EnumerateFiles(dir, Path.GetFileName(path).Substring(0, 6) + "*.vpk")
                        .Any(file => !String.Equals(Path.GetFileName(file), Path.GetFileName(path), StringComparison.OrdinalIgnoreCase))));
            temp = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
            backup = temp + ".old";
        }
        internal string Stage(byte[] bytes) {
            if (bytes == null) return Empty;
            File.WriteAllBytes(temp, bytes);
            return Hash(temp);
        }
        internal void Apply() {
            if (Hash(PathName) != Before) throw new IOException("Пакет перевода изменился. Повторите проверку.");
            if (File.Exists(temp)) {
                if (Owned) File.Replace(temp, PathName, backup); else File.Move(temp, PathName);
            } else if (Owned) File.Move(PathName, backup);
            else return;
            applied = true;
        }
        internal void Undo() {
            if (!applied) return;
            if (!Owned) File.Move(PathName, temp);
            else if (!File.Exists(PathName)) File.Move(backup, PathName);
            else File.Replace(backup, PathName, null);
        }
        internal void Clean(bool done) {
            File.Delete(temp);
            if (done) File.Delete(backup);
        }
    }

    internal static async Task<string> Run(string game, string data, string action) {
        string dir = Path.Combine(game, "game/dota_russian");
        string cache = Directory.CreateDirectory(Path.Combine(data, "CarnivalTranslation")).FullName;
        string manifest;
        using (var id = new MemoryStream(Encoding.UTF8.GetBytes(Path.GetFullPath(dir).ToUpperInvariant())))
            manifest = Path.Combine(cache, MenuBackup.Hash(id) + ".txt");
        using (var guard = new FileStream(manifest + ".lock", FileMode.OpenOrCreate, FileAccess.Write, FileShare.None)) {
            var previous = File.Exists(manifest) ? File.ReadAllLines(manifest) : new string[0];
            string stamp = Stamp(game);
            var main = new Slot(Path.Combine(dir, "pak90_dir.vpk"), 0, previous);
            var addon = new Slot(Path.Combine(game, CarnivalData.AddonDir, "pak01_dir.vpk"), 2, previous);
            bool conflict = main.Conflict || addon.Conflict, owns = main.Owned || addon.Owned;
            if (action == "status") {
                if (conflict) return owns ? "partial" : "occupied";
                if (!owns) return "absent";
                return previous.Contains(main.Before + " " + stamp + " " + addon.Before) ? "installed" : "stale";
            }
            bool remove = action == "remove";
            if (!remove && action != "install") throw new ArgumentException("Неизвестная команда.");
            if (conflict && !remove) throw new IOException("Пакет pak90 или пакет события pak01 занят. Studio сохранила его файлы.");
            ClosedGame();
            var packs = remove ? new byte[2][] : CarnivalData.Build(game, await Cached(cache).ConfigureAwait(false));
            bool done = false;
            try {
                string next = main.Stage(packs[0]) + " " + stamp + " " + addon.Stage(packs[1]);
                ClosedGame();
                if (Stamp(game) != stamp || (!remove && (new Slot(main.PathName, 0, previous).Conflict ||
                        new Slot(addon.PathName, 2, previous).Conflict)))
                    throw new IOException("Файлы игры изменились во время сборки. Проверьте состояние и повторите.");
                if (!remove) MenuBackup.WriteAtomic(manifest, previous.Concat(new[]{next}).Distinct().ToArray());
                try {
                    main.Apply();
                    addon.Apply();
                    if (remove) File.Delete(manifest); else MenuBackup.WriteAtomic(manifest, new[]{next});
                    done = true;
                } catch {
                    try { addon.Undo(); } finally { main.Undo(); }
                    throw;
                }
                return remove ? (conflict ? "occupied" : "absent") : "installed";
            } finally {
                main.Clean(done);
                addon.Clean(done);
            }
        }
    }
}
