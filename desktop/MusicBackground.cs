using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Windows.Foundation;
using Windows.Media.Control;
using Windows.Storage.Streams;

// Reads the media session on dashboard requests. A stable track reuses its encoded card.
internal sealed class MusicBackground : IDisposable {
    readonly CandyCounter candy;
    internal readonly MatchWidgetCache Stats=new MatchWidgetCache();
    readonly TcpListener listener;
    readonly string key;
    // The dashboard can request a whole group of statistics and the three
    // music timing markers at once, before the next layout pass.
    readonly SemaphoreSlim readers = new SemaphoreSlim(16);
    readonly SemaphoreSlim rendering = new SemaphoreSlim(1);
    GlobalSystemMediaTransportControlsSessionManager manager;
    string artworkKey;
    Bitmap artwork;
    readonly string sourceFile;
    volatile string selectedSource;
    internal const string SoundCloud = "@soundcloud";
    volatile string[] soundCloudIds = new string[0];
    readonly string placementFile;
    volatile int placement;
    int encodedPlacement = -1;
    byte[] card, compactCard, signal;
    int trackSerial, clockSerial, duration, transport;
    double anchorPosition, anchorRate;
    DateTime anchorTime;
    volatile bool disposed;
    public readonly string Address;

    readonly bool candyOnly;
    public MusicBackground(string directory,bool candyOnly=false) {
        this.candyOnly=candyOnly;
        candy = new CandyCounter(directory);
        sourceFile = Path.Combine(directory, "music-source.txt");
        selectedSource = !candyOnly && File.Exists(sourceFile) ? File.ReadAllText(sourceFile).Trim() : "";
        placementFile = Path.Combine(directory,"music-widget.txt");
        string savedSide = !candyOnly && File.Exists(placementFile) ? File.ReadAllText(placementFile).Trim() : "right";
        SetSide(savedSide=="off"||savedSide=="left"?savedSide:"right", false);
        string file = Path.Combine(directory, candyOnly?"candy-endpoint.txt":"music-background.txt");
        string[] saved = File.Exists(file) ? File.ReadAllLines(file) : new string[0];
        int port = 0;
        Guid token;
        if (saved.Length != 2 || !int.TryParse(saved[0], out port) || port < 1024 || port > 65535 ||
            !Guid.TryParseExact(saved[1], "N", out token)) {
            port = 0;
            token = Guid.NewGuid();
        }
        key = token.ToString("N");
        listener = new TcpListener(IPAddress.Loopback, port);
        listener.ExclusiveAddressUse = true;
        listener.Start(16);
        try {
            port = ((IPEndPoint)listener.LocalEndpoint).Port;
            if (saved.Length != 2 || saved[1] != key || saved[0]!=port.ToString(CultureInfo.InvariantCulture))
                MenuBackup.WriteAtomic(file, new[]{port.ToString(CultureInfo.InvariantCulture), key});
            Address = "http://127.0.0.1:" + port + "/" + key + "/";
            Task.Run((Func<Task>)Listen);
        } catch { listener.Stop(); throw; }
    }

    async Task Listen() {
        while (!disposed) {
            TcpClient client;
            try { client = await listener.AcceptTcpClientAsync(); }
            catch (ObjectDisposedException) { return; }
            catch (SocketException) { return; }
            if (readers.Wait(0)) Serve(client);
            else client.Close();
        }
    }

    async void Serve(TcpClient client) {
        try {
            using (client)
            using (var deadline = new Timer(o => client.Close(), null, 8000, Timeout.Infinite))
            using (NetworkStream socket = client.GetStream()) {
                byte[] header = new byte[4096];
                int used = 0;
                string request = "";
                while (used < header.Length && !request.Contains("\r\n\r\n")) {
                    int count = await socket.ReadAsync(header, used, header.Length - used);
                    if (count == 0) return;
                    used += count;
                    request = Encoding.ASCII.GetString(header, 0, used);
                }
                string[] lines = request.Split(new[]{"\r\n"}, StringSplitOptions.None);
                string authority = new Uri(Address).Authority;
                if (!request.Contains("\r\n\r\n") || !Array.Exists(lines, l => l.Equals("Host: " + authority, StringComparison.OrdinalIgnoreCase)) ||
                    Array.Exists(lines, l => l.StartsWith("Origin:", StringComparison.OrdinalIgnoreCase) || l.StartsWith("Sec-Fetch-Site: cross-site", StringComparison.OrdinalIgnoreCase))) return;
                string[] target = lines[0].Split(' ');
                string prefix = "/" + key + "/";
                if (target.Length != 3 || target[0] != "GET" || !target[1].StartsWith(prefix, StringComparison.Ordinal)) return;
                string path = target[1].Substring(prefix.Length);
                if(candyOnly && !path.StartsWith("candy/",StringComparison.Ordinal))return;
                // Panorama may reuse a previous texture even on a fresh panel.
                // Accept the per-read timestamp used to refresh image URLs.
                int version=path.IndexOf("?v=",StringComparison.Ordinal);
                if(version>=0) {
                    long stamp;
                    if(!long.TryParse(path.Substring(version+3),NumberStyles.None,CultureInfo.InvariantCulture,out stamp))return;
                    path=path.Substring(0,version);
                }
                byte[] png;
                if(path.StartsWith("stats/",StringComparison.Ordinal))png=Stats.Get(path);
                else if(path.StartsWith("candy/",StringComparison.Ordinal))png=Number(candy.ReadPart(path));
                else {
                    if (!await rendering.WaitAsync(1000)) return;
                    try {
                        switch (path) {
                        case "state0.png": case "state1.png": await Refresh(); png = signal; break;
                        case "widget0.png": case "widget1.png": png = compactCard; break;
                        case "card0.png": case "card1.png": png = card; break;
                        case "position0.png": case "position1.png": png = Number(Position()); break;
                        case "duration0.png": case "duration1.png": png = Number(duration); break;
                        case "mode0.png": case "mode1.png": png = Marker(transport, artwork == null ? 0 : 1); break;
                        // Older installed projects can still request the original card.
                        case "0.png": case "1.png": await Refresh(); png = Draw(title, artist, artwork, Position(), duration); break;
                        default:return;
                        }
                    } finally { rendering.Release(); }
                }
                if (png == null) return;
                byte[] response = Encoding.ASCII.GetBytes("HTTP/1.1 200 OK\r\nContent-Type: image/png\r\nCache-Control: no-store\r\nConnection: close\r\nContent-Length: " + png.Length + "\r\n\r\n");
                await socket.WriteAsync(response, 0, response.Length);
                await socket.WriteAsync(png, 0, png.Length);
            }
        } catch (Exception e) { System.Diagnostics.Debug.WriteLine(e.GetType().Name); }
        finally { readers.Release(); }
    }

    static async Task<T> Read<T>(IAsyncOperation<T> operation) {
        var result = new TaskCompletionSource<T>(TaskCreationOptions.RunContinuationsAsynchronously);
        operation.Completed = (op, status) => {
            try { result.TrySetResult(op.GetResults()); }
            catch (Exception e) { result.TrySetException(e); }
            finally { op.Close(); }
        };
        // An unresponsive player must not hold the music gate indefinitely.
        if(await Task.WhenAny(result.Task,Task.Delay(3000)).ConfigureAwait(false)!=result.Task) {
            operation.Cancel();
            throw new TimeoutException();
        }
        return await result.Task.ConfigureAwait(false);
    }

    string title, artist;
    // AppsFolder gives installed web apps their own AUMID, independent of Chrome tabs.
    static string[] FindSoundCloud() {
        var ids = new System.Collections.Generic.List<string>();
        try {
            var shellType = Type.GetTypeFromProgID("Shell.Application");
            dynamic shell = Activator.CreateInstance(shellType);
            dynamic folder = shell.NameSpace("shell:AppsFolder");
            foreach (dynamic app in folder.Items()) {
                if (!String.Equals((string)app.Name,"SoundCloud",StringComparison.OrdinalIgnoreCase)) continue;
                string id = app.ExtendedProperty("System.AppUserModel.ID") as string;
                if (!String.IsNullOrEmpty(id)) ids.Add(id);
            }
        } catch (Exception e) { System.Diagnostics.Debug.WriteLine(e.GetType().Name); }
        return ids.Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
    }
    public void OpenSoundCloud() {
        var id=soundCloudIds.FirstOrDefault();
        if(id!=null)System.Diagnostics.Process.Start("explorer.exe","shell:AppsFolder\\"+id);
    }
    public string Side { get { return placement==1?"right":placement==2?"left":"off"; } }
    public void SetSide(string side, bool save) {
        if (side!="right" && side!="left" && side!="off") return;
        if (save) File.WriteAllText(placementFile,side);
        placement = side=="right" ? 1 : side=="left" ? 2 : 0;
    }
    public async Task<object> Sources(string choice) {
        var sessions = await Read(GlobalSystemMediaTransportControlsSessionManager.RequestAsync());
        soundCloudIds = await Task.Run((Func<string[]>)FindSoundCloud);
        var ids = sessions.GetSessions().Select(s => s.SourceAppUserModelId).Distinct().OrderBy(id => id).ToList();
        if (choice != null && (choice == "" || choice == SoundCloud || ids.Contains(choice) || choice == selectedSource)) {
            File.WriteAllText(sourceFile, choice);
            selectedSource = choice;
        }
        return new { type = "musicSources", sources = ids.Except(soundCloudIds).ToArray(), selected = soundCloudIds.Contains(selectedSource) ? SoundCloud : selectedSource, soundCloudInstalled = soundCloudIds.Length>0, side = placement==1?"right":placement==2?"left":"off" };
    }
    public async Task<object> Status() {
        if(!await rendering.WaitAsync(1000))return new {type="musicStatus",state="busy"};
        try {
            if(disposed || candyOnly)return new {type="musicStatus",state="offline"};
            await Refresh();
            if(title==null)return new {type="musicStatus",state=manager==null?"error":"idle"};
            return new {type="musicStatus",state=transport>0?"playing":"paused",title,artist};
        } finally { rendering.Release(); }
    }

#if CS2_ENABLED
    internal sealed class TrackSample : IDisposable {
        internal string Title, Artist;
        internal bool Playing;
        internal Bitmap Cover;
        internal double Progress;
        public void Dispose(){if(Cover!=null)Cover.Dispose();}
    }
    // Keep the album art and metadata in memory, separate from the game's local signals.
    internal async Task<TrackSample> CsTrack(){
        if(!await rendering.WaitAsync(800))return null;
        try{
            if(disposed||candyOnly)return null;
            await Refresh();
            if(string.IsNullOrEmpty(title)||disposed)return null;
            return new TrackSample{Title=title,Artist=artist,Playing=transport>0,
                Cover=artwork==null?null:new Bitmap(artwork,136,136),
                Progress=duration>0?Math.Min(1,Math.Max(0,Position()/duration)):0};
        }finally{rendering.Release();}
    }
#endif

    static bool IsPlaying(GlobalSystemMediaTransportControlsSession session) {
        if(session==null)return false;
        try {
            var info=session.GetPlaybackInfo();
            return info!=null && info.PlaybackStatus==GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing;
        } catch(Exception){return false;} // A player can exit while the list is being read.
    }

    // Panorama can load loopback images. Their intrinsic size carries two integers.
    // Four-pixel spacing survives UI scaling and display-pixel rounding.
    static byte[] Marker(int x, int y) {
        using (var image = new Bitmap(4 * (1+x), 4 * (1+y), PixelFormat.Format1bppIndexed))
        using (var output = new MemoryStream()) {
            image.Save(output, ImageFormat.Png);
            return output.ToArray();
        }
    }
    static byte[] Number(double seconds) {
        int n = (int)Math.Max(0, Math.Min(65535, Math.Round(seconds)));
        return Marker(n % 256, n / 256);
    }
    double Position() { return anchorPosition + (DateTime.UtcNow-anchorTime).TotalSeconds*anchorRate; }
    async Task Refresh() {
        try {
            if (manager == null) manager = await Read(GlobalSystemMediaTransportControlsSessionManager.RequestAsync());
            string selected = selectedSource;
            var session = manager.GetCurrentSession();
            var known = soundCloudIds;
            Func<GlobalSystemMediaTransportControlsSession,bool> matches = s => selected.Length==0 ||
                (selected==SoundCloud ? known.Contains(s.SourceAppUserModelId) : s.SourceAppUserModelId==selected);
            if(session!=null && !matches(session))session=null;
            // Windows can keep a paused browser tab as "current" while another
            // player is audible. Never fall back outside an explicitly pinned app.
            if(!IsPlaying(session)) {
                var candidates=manager.GetSessions().Where(matches).ToArray();
                session=candidates.FirstOrDefault(IsPlaying) ?? session ?? candidates.FirstOrDefault();
            }
            if (session != null) {
                var playback = session.GetPlaybackInfo();
                bool playing = playback != null && playback.PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing;
                if (playing || (playback != null && playback.PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Paused)) {
                    var media = await Read(session.TryGetMediaPropertiesAsync());
                    if (media != null && !string.IsNullOrWhiteSpace(media.Title)) {
                        string identity = session.SourceAppUserModelId + "\n" + media.AlbumTitle + "\n" + media.Artist + "\n" + media.Title;
                        bool changed = artworkKey != identity || (artwork == null && media.Thumbnail != null && DateTime.UtcNow >= retryArt);
                        if (changed) {
                            ClearArt(); artworkKey = identity;
                            if (media.Thumbnail != null) {
                                retryArt = DateTime.UtcNow.AddSeconds(30);
                                try { artwork = await LoadCover(media.Thumbnail); } catch (Exception) { }
                            }
                            title = media.Title; artist = media.Artist;
                            card = Draw(title, artist, artwork, 0, 0);
                            compactCard = DrawCompact(title,artist,artwork);
                            trackSerial = trackSerial % 63 + 1;
                        }
                        var time = session.GetTimelineProperties();
                        double rate = playing ? (playback.PlaybackRate ?? 1) : 0;
                        int mode = (int)Math.Round(Math.Min(8,Math.Max(0,rate))*16);
                        int length = time == null ? 0 : (int)Math.Max(0,(time.EndTime-time.StartTime).TotalSeconds);
                        if (length > 65535) length = 0;
                        double seconds = time == null ? 0 : (time.Position-time.StartTime).TotalSeconds;
                        if (time != null && playing && time.LastUpdatedTime.Year > 2000)
                            seconds += Math.Max(0,(DateTimeOffset.UtcNow-time.LastUpdatedTime).TotalSeconds)*rate;
                        seconds = Math.Max(0, Math.Min(length, seconds));
                        if (changed || length != duration || mode != transport || (length > 0 && Math.Abs(Math.Min(length,Position())-seconds)>1.25)) {
                            duration = length; transport = mode;
                            anchorTime = DateTime.UtcNow; anchorRate = mode/16.0; anchorPosition = seconds;
                            clockSerial = clockSerial % 63 + 1;
                            encodedPlacement = -1;
                        }
                        UpdateSignal(trackSerial,clockSerial);
                        return;
                    }
                }
            }
        } catch (Exception e) { manager = null; System.Diagnostics.Debug.WriteLine(e.GetType().Name); }
        if (title != null || signal == null) {
            ClearArt(); title = artist = null; duration = transport = 0;
            anchorRate = anchorPosition = 0; card = compactCard = null; encodedPlacement = -1;
        }
        UpdateSignal(0,0);
    }
    void UpdateSignal(int track,int clock) {
        int side=placement;
        if(encodedPlacement==side)return;
        // Encode the side alongside the track revision so the status image always fits a narrow viewport.
        signal=Marker(track*3+side,clock);
        encodedPlacement=side;
    }
    static byte[] DrawCompact(string title,string artist,Image art) {
        using(var frame=new Bitmap(340,92))
        using(var g=Graphics.FromImage(frame))
        using(var output=new MemoryStream())
        using(var heading=new Font("Segoe UI",19,FontStyle.Bold,GraphicsUnit.Pixel))
        using(var sub=new Font("Segoe UI",15,FontStyle.Regular,GraphicsUnit.Pixel))
        using(var format=new StringFormat{Trimming=StringTrimming.EllipsisCharacter,FormatFlags=StringFormatFlags.NoWrap}) {
            g.Clear(Color.FromArgb(19,22,26));
            g.TextRenderingHint=TextRenderingHint.AntiAliasGridFit;
            int x=14;
            if(art!=null){g.DrawImage(art,10,10,68,68);x=88;}
            g.DrawString(title,heading,Brushes.White,new RectangleF(x,13,328-x,30),format);
            g.DrawString(artist,sub,Brushes.Silver,new RectangleF(x,45,328-x,27),format);
            frame.Save(output,ImageFormat.Png);return output.ToArray();
        }
    }
    DateTime retryArt;
    void ClearArt() { if (artwork != null) artwork.Dispose(); artwork = null; artworkKey = null; }

    static async Task<Bitmap> LoadCover(IRandomAccessStreamReference reference) {
        using (var stream = await Read(reference.OpenReadAsync())) {
            if (stream.Size == 0 || stream.Size > 8 * 1024 * 1024) return null;
            using (var reader = new DataReader(stream.GetInputStreamAt(0))) {
                byte[] data = new byte[await Read(reader.LoadAsync((uint)stream.Size))];
                reader.ReadBytes(data);
                using (var input = new MemoryStream(data))
                using (var original = Image.FromStream(input)) {
                    int side = Math.Min(original.Width, original.Height);
                    var cover = new Bitmap(300,300);
                    using (var g = Graphics.FromImage(cover)) {
                        g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                        g.DrawImage(original, new Rectangle(0,0,300,300), new Rectangle((original.Width-side)/2,(original.Height-side)/2,side,side),GraphicsUnit.Pixel);
                    }
                    return cover;
                }
            }
        }
    }
    static string Clock(double seconds) {
        int s = (int)seconds;
        return (s/60).ToString(CultureInfo.InvariantCulture) + ":" + (s%60).ToString("00");
    }
    internal static byte[] Draw(string title, string artist, Image cover, double position, double duration) {
        using (var frame = new Bitmap(title == null ? 1 : 640, title == null ? 1 : 448))
        using (var g = Graphics.FromImage(frame))
        using (var png = new MemoryStream()) {
            g.Clear(Color.Black);
            if (title != null) {
                g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
                using (var center = new StringFormat {Alignment=StringAlignment.Center,Trimming=StringTrimming.EllipsisCharacter,FormatFlags=StringFormatFlags.NoWrap})
                using (var heading = new Font("Segoe UI", 26, FontStyle.Bold, GraphicsUnit.Pixel))
                using (var sub = new Font("Segoe UI", 19, FontStyle.Regular, GraphicsUnit.Pixel))
                using (var small = new Font("Segoe UI", 15, FontStyle.Regular, GraphicsUnit.Pixel)) {
                    if (cover != null) g.DrawImage(cover,170,0,300,300);
                    int y = cover == null ? 165 : 314;
                    g.DrawString(title,heading,Brushes.White,new RectangleF(8,y,624,38),center);
                    g.DrawString(artist,sub,Brushes.Silver,new RectangleF(8,y+40,624,29),center);
                    if (duration > 0 && duration < 31*24*3600) {
                        position=Math.Max(0,Math.Min(duration,position));
                        g.FillRectangle(Brushes.DimGray,150,y+81,340,3);
                        g.FillRectangle(Brushes.White,150,y+81,(int)Math.Round(340*position/duration),3);
                        g.DrawString(Clock(position),small,Brushes.Silver,148,y+90);
                        string end=Clock(duration);
                        g.DrawString(end,small,Brushes.Silver,492-g.MeasureString(end,small).Width,y+90);
                    }
                }
            }
            frame.Save(png,ImageFormat.Png);
            return png.ToArray();
        }
    }
    public void Dispose() { disposed=true; listener.Stop(); }
}
