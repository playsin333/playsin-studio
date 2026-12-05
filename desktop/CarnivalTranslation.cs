using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Threading.Tasks;

internal static class CarnivalTranslation {
    internal const string Guide = "https://battlepass.ru/dota2/temnyy-karnaval/russkiy-perevod";
    const string ScriptHash = "C1BE8273BA9E39B7C47DE4755FC78F08489642CC29A9DE15C936AE604A466A5F";
    const string Slot = "pak90_dir.vpk";
    static string Hash(string path) {
        using (var stream = File.OpenRead(path)) return MenuBackup.Hash(stream);
    }

    static string Stamp(string game) {
        var index = new FileInfo(Path.Combine(game, "game/dota/pak01_dir.vpk"));
        return index.Length + "-" + index.LastWriteTimeUtc.Ticks;
    }

    static string State(string dir, string manifest, string stamp) {
        if (Directory.EnumerateFiles(dir, "pak90_*.vpk").Any(f => !Path.GetFileName(f).Equals(Slot, StringComparison.OrdinalIgnoreCase))
            || File.Exists(Path.Combine(dir, "dc_ru_battlepass.txt"))) return "occupied";
        string target = Path.Combine(dir, Slot);
        if (!File.Exists(target)) return "absent";
        if (!File.Exists(manifest)) return "occupied";
        string hash = Hash(target);
        foreach (string entry in File.ReadAllLines(manifest)) {
            var fields = entry.Split(' ');
            if (fields.Length == 2 && fields[0] == hash) return fields[1] == stamp ? "installed" : "stale";
        }
        return "occupied";
    }

    static async Task<string> Script(string cache) {
        string path = Path.Combine(cache, ScriptHash + ".ps1");
        if (File.Exists(path) && Hash(path) == ScriptHash) return path;
        using (var client = new HttpClient(new HttpClientHandler { CookieContainer = new CookieContainer() })) {
            client.Timeout = TimeSpan.FromSeconds(45);
            client.MaxResponseContentBufferSize = 1024 * 1024;
            var bytes = await client.GetByteArrayAsync(Guide + "/dota-carnival-ru.ps1").ConfigureAwait(false);
            using (var stream = new MemoryStream(bytes))
                if (MenuBackup.Hash(stream) != ScriptHash) throw new IOException("Файл BattlePass изменился. Для установки нужна новая версия Studio.");
            File.WriteAllBytes(path, bytes);
        }
        return path;
    }

    // One embedded-data VPK lets Windows replace the entire translation atomically.
    static void WritePack(string stage, string output) {
        string[] paths = { "resource/localization/dark_carnival_game_mode_russian.txt",
                           "resource/subtitles/subtitles_event_dark_carnival_pve_russian.txt" };
        using (var tree = new MemoryStream())
        using (var data = new MemoryStream())
        using (var writer = new BinaryWriter(tree)) {
            writer.Write(Encoding.ASCII.GetBytes("txt\0"));
            foreach (string path in paths) {
                byte[] bytes = File.ReadAllBytes(Path.Combine(stage, path));
                if (bytes.Length == 0) throw new IOException("Пустой файл перевода.");
                uint crc = UInt32.MaxValue;
                foreach (byte value in bytes) {
                    crc ^= value;
                    for (int bit = 0; bit < 8; bit++) crc = (crc >> 1) ^ ((crc & 1) == 1 ? 0xedb88320u : 0u);
                }
                writer.Write(Encoding.ASCII.GetBytes(path.Substring(0, path.LastIndexOf('/')) + "\0" + Path.GetFileNameWithoutExtension(path) + "\0"));
                writer.Write(~crc); writer.Write((ushort)0); writer.Write((ushort)32767);
                writer.Write((uint)data.Length); writer.Write((uint)bytes.Length); writer.Write((ushort)65535);
                writer.Write((byte)0);
                data.Write(bytes, 0, bytes.Length);
            }
            writer.Write((ushort)0);
            using (var file = new FileStream(output, FileMode.CreateNew, FileAccess.Write, FileShare.None))
            using (var pack = new BinaryWriter(file)) {
                pack.Write(0x55aa1234u); pack.Write(1u); pack.Write((uint)tree.Length);
                tree.WriteTo(file); data.WriteTo(file); file.Flush(true);
            }
        }
    }

    static void ClosedGame() {
        var games = Process.GetProcessesByName("dota2");
        foreach (var process in games) process.Dispose();
        if (games.Length > 0) throw new IOException("Сначала закройте Dota 2.");
    }

    internal static async Task<string> Run(string game, string data, string action) {
        string dir = Path.Combine(game, "game/dota_russian");
        string cache = Directory.CreateDirectory(Path.Combine(data, "CarnivalTranslation")).FullName;
        string manifest;
        using (var id = new MemoryStream(Encoding.UTF8.GetBytes(Path.GetFullPath(dir).ToUpperInvariant())))
            manifest = Path.Combine(cache, MenuBackup.Hash(id) + ".txt");
        using (var guard = new FileStream(manifest + ".lock", FileMode.OpenOrCreate, FileAccess.Write, FileShare.None)) {
            string stamp = Stamp(game), state = State(dir, manifest, stamp);
            if (action == "status") return state;
            if (state == "occupied") throw new IOException("Слот pak90 занят другим пакетом. Studio сохранила его файлы.");
            ClosedGame();
            string target = Path.Combine(dir, Slot);
            if (action == "remove") {
                if (state != "absent") File.Delete(target);
                File.Delete(manifest);
                return "absent";
            }
            if (action != "install") throw new ArgumentException("Неизвестная команда.");
            string script = await Script(cache).ConfigureAwait(false);
            string stage = Directory.CreateDirectory(Path.Combine(cache, Guid.NewGuid().ToString("N"))).FullName;
            string temp = Path.Combine(dir, "studio-" + Guid.NewGuid().ToString("N") + ".tmp");
            try {
                string shell = Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe");
                var start = new ProcessStartInfo(shell, "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File \"" + script +
                    "\" -NoPause -DotaPath \"" + game + "\" -OutDir \"" + stage + "\"") { UseShellExecute = false, CreateNoWindow = true };
                using (var process = Process.Start(start)) {
                    if (!process.WaitForExit(120000)) { process.Kill(); process.WaitForExit(); throw new IOException("Сборка перевода превысила две минуты."); }
                    if (process.ExitCode != 0) throw new IOException("BattlePass не смог собрать перевод из файлов этой версии Dota.");
                }
                WritePack(stage, temp);
                ClosedGame();
                if (Stamp(game) != stamp || State(dir, manifest, stamp) != state)
                    throw new IOException("Файлы игры изменились во время сборки. Проверьте состояние и повторите.");
                string next = Hash(temp) + " " + stamp;
                var previous = File.Exists(manifest) ? File.ReadAllLines(manifest) : new string[0];
                MenuBackup.WriteAtomic(manifest, previous.Concat(new[]{next}).Distinct().ToArray());
                if (state == "absent") File.Move(temp, target); else File.Replace(temp, target, null);
                MenuBackup.WriteAtomic(manifest, new[]{next});
                return "installed";
            } finally {
                File.Delete(temp);
                Directory.Delete(stage, true);
            }
        }
    }
}
