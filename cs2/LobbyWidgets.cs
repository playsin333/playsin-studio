using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;

// A separate WinForms window. This never attaches to the game or draws in its renderer.
internal sealed partial class Studio {
    readonly Stopwatch csWidgetPreviewTime=Stopwatch.StartNew();
    CsLayer csLayer;
    readonly Timer csLayerTimer=new Timer{Interval=220};
    string csLayerSession;
    BoardOptions csLiveWidgets;
    DateTime csNextRender;
    bool csDrawing;
    Stopwatch csSessionTime;

    sealed class BoardOptions {
        public bool clock{get;set;}
        public bool date{get;set;}
        public bool timer{get;set;}
        public bool track{get;set;}
        public bool live{get;set;}
        public int x{get;set;}
        public int y{get;set;}
        public int scale{get;set;}
        public int opacity{get;set;}
        public string tint{get;set;}
        internal bool Any {get{return clock||date||timer||track;}}
        internal bool Top {get{return clock||date||timer;}}
        internal int Height {get{return (Top?100:0)+(track?104:0)+(Top&&track?10:0);}}
        internal const int Width=386;
        internal static BoardOptions Parse(object input){
            var v=new JavaScriptSerializer().ConvertToType<BoardOptions>(input);
            if(v==null || v.x<0||v.x>100||v.y<0||v.y>100||v.scale<75||v.scale>140||
               v.opacity<30||v.opacity>100||!Regex.IsMatch(v.tint??"",@"\A#[0-9a-fA-F]{6}\z"))
                throw new InvalidDataException("Проверь параметры виджетов.");
            return v;
        }
    }

    static GraphicsPath CsRound(float x,float y,float w,float h,float r){
        var path=new GraphicsPath();
        float d=r*2;
        path.AddArc(x,y,d,d,180,90);path.AddArc(x+w-d,y,d,d,270,90);
        path.AddArc(x+w-d,y+h-d,d,d,0,90);path.AddArc(x,y+h-d,d,d,90,90);path.CloseFigure();
        return path;
    }
    static void CsWord(Graphics g,string value,int size,bool bold,Color color,float x,float y,float w,float h,bool right=false){
        using(var font=new Font("Segoe UI",size,bold?FontStyle.Bold:FontStyle.Regular,GraphicsUnit.Pixel))
        using(var ink=new SolidBrush(color))
        using(var fmt=new StringFormat()){
            fmt.Trimming=StringTrimming.EllipsisCharacter;
            fmt.FormatFlags=StringFormatFlags.NoWrap;
            fmt.LineAlignment=StringAlignment.Center;
            if(right)fmt.Alignment=StringAlignment.Far;
            var text=(value??"").Replace('\r',' ').Replace('\n',' ').Trim();
            if(text.Length>180)text=text.Substring(0,180);
            g.DrawString(text,font,ink,new RectangleF(x,y,w,h),fmt);
        }
    }
    static void CsPanel(Graphics g,int y,int h,int opacity,Color accent){
        int alpha=255*opacity/100;
        using(var path=CsRound(1,y+1,BoardOptions.Width-2,h-2,18))
        using(var fill=new LinearGradientBrush(new Rectangle(0,y,BoardOptions.Width,h),
            Color.FromArgb(alpha,15,23,31),Color.FromArgb(alpha,17,21,26),0f))
        using(var rim=new Pen(Color.FromArgb(52,221,243,255),1.2f)){
            g.FillPath(fill,path);g.DrawPath(rim,path);
        }
    }
    static Bitmap WidgetImage(BoardOptions o,DateTime local,TimeSpan elapsed,MusicBackground.TrackSample track,float factor){
        var image=new Bitmap((int)Math.Ceiling(BoardOptions.Width*factor),(int)Math.Ceiling(o.Height*factor),PixelFormat.Format32bppPArgb);
        var accent=ColorTranslator.FromHtml(o.tint);
        var white=Color.FromArgb(249,250,251);var gray=Color.FromArgb(202,213,225);
        using(var g=Graphics.FromImage(image)){
            g.Clear(Color.Transparent);g.SmoothingMode=SmoothingMode.AntiAlias;g.PixelOffsetMode=PixelOffsetMode.HighQuality;
            g.TextRenderingHint=TextRenderingHint.AntiAliasGridFit;g.InterpolationMode=InterpolationMode.HighQualityBicubic;
            g.ScaleTransform(factor,factor);
            if(o.Top){
                CsPanel(g,0,100,o.opacity,accent);
                var culture=CultureInfo.GetCultureInfo("ru-RU");
                var date=local.ToString(o.timer?"ddd, d MMMM":"dddd, d MMMM",culture);
                date=culture.TextInfo.ToUpper(date.Substring(0,1))+date.Substring(1);
                var title=o.clock?local.ToString("HH:mm",culture):o.date?local.ToString("d MMMM",culture):"В лобби";
                if(o.clock||o.date){
                    CsWord(g,title,o.clock?42:27,true,white,16,o.date?5:21,o.timer?196:352,55);
                    if(o.date)CsWord(g,o.clock?date:culture.TextInfo.ToTitleCase(local.ToString("dddd",culture)),18,false,accent,19,56,o.timer?194:349,31);
                }
                if(o.timer){
                    bool join=o.clock||o.date;
                    if(join)using(var pen=new Pen(Color.FromArgb(53,255,255,255)))g.DrawLine(pen,215,21,215,79);
                    var time=elapsed.ToString(@"hh\:mm\:ss",CultureInfo.InvariantCulture);
                    CsWord(g,"В ЛОББИ",15,true,accent,join?230:19,13,139,27,join);
                    CsWord(g,time,join?26:34,true,white,join?218:16,38,join?154:348,45,join);
                }
            }
            if(o.track){
                int y=o.Top?110:0;
                CsPanel(g,y,104,o.opacity,accent);
                using(var shape=CsRound(16,y+17,70,70,12)){
                    var state=g.Save();
                    g.SetClip(shape);
                    if(track!=null && track.Cover!=null)g.DrawImage(track.Cover,16,y+17,70,70);
                    else{
                        using(var ink=new SolidBrush(Color.FromArgb(36,accent)))g.FillPath(ink,shape);
                        using(var pen=new Pen(accent,4)){
                            pen.StartCap=pen.EndCap=LineCap.Round;
                            var bars=new[]{12,26,38,17,28};
                            for(int i=0;i<5;i++)g.DrawLine(pen,35+i*8,y+52-bars[i]/2,35+i*8,y+52+bars[i]/2);
                        }
                    }
                    g.Restore(state);
                }
                string title=track==null?"Нет воспроизведения":track.Title;
                string artist=track==null?"Запусти музыку в Windows":track.Artist;
                if(string.IsNullOrWhiteSpace(artist))artist="Медиаплеер Windows";
                CsWord(g,track==null?"МУЗЫКА":track.Playing?"СЕЙЧАС ИГРАЕТ":"ПАУЗА",13,true,accent,101,y+9,269,22);
                CsWord(g,title,21,true,white,100,y+29,271,31);
                CsWord(g,artist,17,false,gray,101,y+57,268,25);
                if(track!=null&&track.Progress>0){
                    using(var baseInk=new SolidBrush(Color.FromArgb(48,white)))g.FillRectangle(baseInk,104,y+87,260,3);
                    using(var ink=new SolidBrush(accent))g.FillRectangle(ink,104,y+87,(float)(260*track.Progress),3);
                }
            }
        }
        return image;
    }
    async Task<MusicBackground.TrackSample> WidgetTrack(BoardOptions opts){
        if(!opts.track)return null;
        if(testReport!=null)return new MusicBackground.TrackSample{Title="Лунный хранитель",Artist="Playsin · пример",Playing=true,Progress=.46};
        try{return music==null?null:await music.CsTrack();}catch(Exception){return null;}
    }
    async Task<object> WidgetSample(BoardOptions opts){
        if(!opts.Any)return null;
        using(var sample=await WidgetTrack(opts))
        using(var board=WidgetImage(opts,DateTime.Now,csWidgetPreviewTime.Elapsed,sample,1.35f))
        using(var output=new MemoryStream()){
            board.Save(output,ImageFormat.Png);
            return new{png=Convert.ToBase64String(output.ToArray()),height=opts.Height,width=BoardOptions.Width,hasTrack=sample!=null};
        }
    }
    sealed class PresenceRecord {
        public string nonce{get;set;}
        public bool active{get;set;}
        public long at{get;set;}
    }
    static readonly DateTime CsEpoch=new DateTime(1970,1,1,0,0,0,DateTimeKind.Utc);
    static bool FreshMenu(PresenceRecord state,string nonce,DateTime utc){
        if(state==null||!state.active||state.nonce!=nonce||string.IsNullOrEmpty(nonce))return false;
        long age=(long)(utc-CsEpoch).TotalMilliseconds-state.at;
        return age>=0 && age<3400;
    }
    bool MenuVisible(){
        string file=Path.Combine(CsData,"recovery","presence.json");
        if(!File.Exists(file) || new FileInfo(file).Length>256)return false;
        var state=csSerializer.Deserialize<PresenceRecord>(File.ReadAllText(file));
        return FreshMenu(state,csLayerSession,DateTime.UtcNow);
    }
    void InitCsLayer(){
        csLayerTimer.Tick+=RefreshCsLayer;
        Disposed+=(s,e)=>{StopCsLayer();csLayerTimer.Dispose();};
    }
    void StartCsLayer(BoardOptions opts,object result){
        StopCsLayer();
        var values=result as Dictionary<string,object>;object raw;
        if(testReport!=null || opts==null||!opts.live||!opts.Any||values==null||!values.TryGetValue("widgetSession",out raw))return;
        var key=raw as string;
        if(!Regex.IsMatch(key??"",@"\A[a-f0-9]{32}\z"))return;
        csLayerSession=key;csLiveWidgets=opts;csSessionTime=new Stopwatch();
        csLayer=new CsLayer();csNextRender=DateTime.MinValue;csLayerTimer.Start();
    }
    void StopCsLayer(){
        csLayerTimer.Stop();
        if(csLayer!=null){csLayer.Dispose();csLayer=null;}
        csLayerSession=null;csLiveWidgets=null;
    }
    static bool OtherClientActive(){
        foreach(var name in new[]{"faceitclient","faceitservice","faceit","faceitac"}){
            var running=Process.GetProcessesByName(name);
            foreach(var p in running)p.Dispose();
            if(running.Length>0)return true;
        }
        return false;
    }
    async void RefreshCsLayer(object sender,EventArgs e){
        if(csLayer==null)return;
        try{
            if(!File.Exists(Path.Combine(CsData,"recovery","session.json"))){StopCsLayer();return;}
            Rectangle window;
            if(!CsLayer.ActiveClient(out window)||!MenuVisible()){
                csSessionTime.Stop();
                if(csLayer.Visible)csLayer.Hide();
                csNextRender=DateTime.MinValue;return;
            }
            csSessionTime.Start();
            if(csDrawing||DateTime.UtcNow<csNextRender)return;
            if(OtherClientActive()){StopCsLayer();return;}
            csDrawing=true;
            var opts=csLiveWidgets;
            var surface=csLayer;
            try{
                using(var track=await WidgetTrack(opts)){
                    if(surface!=csLayer||surface.IsDisposed||!MenuVisible()||!CsLayer.ActiveClient(out window))return;
                    float ratio=Math.Min(window.Width/1920f,window.Height/1080f)*opts.scale/100f;
                    using(var board=WidgetImage(opts,DateTime.Now,csSessionTime.Elapsed,track,ratio)){
                        var x=window.Left+window.Width*.16+(window.Width*.79-board.Width)*opts.x*.01;
                        var y=window.Top+window.Height*.085+(window.Height*.855-board.Height)*opts.y*.01;
                        surface.Present(board,(int)Math.Round(x),(int)Math.Round(y));
                    }
                }
                csNextRender=DateTime.UtcNow.AddMilliseconds(920);
            }finally{csDrawing=false;}
        }catch(Exception err){
            Debug.WriteLine(err.GetType().Name);
            if(csSessionTime!=null)csSessionTime.Stop();
            if(csLayer!=null && csLayer.Visible)csLayer.Hide();
        }
    }

    void VerifyWidgetWindow(){
        if(testReport==null)throw new InvalidOperationException();
        var now=DateTime.UtcNow;
        var state=new PresenceRecord{active=true,nonce="test",at=(long)(now-CsEpoch).TotalMilliseconds};
        if(!FreshMenu(state,"test",now)||FreshMenu(state,"other",now)||FreshMenu(state,"test",now.AddMilliseconds(3400))
           ||FreshMenu(state,"test",now.AddMilliseconds(-10)))throw new InvalidDataException("Stale menu state");
        state.active=false;
        if(FreshMenu(state,"test",now))throw new InvalidDataException("Active map");
        using(var surface=new CsLayer()){
            for(int flags=1;flags<16;flags++){
                var opts=new BoardOptions{clock=(flags&1)!=0,date=(flags&2)!=0,timer=(flags&4)!=0,track=(flags&8)!=0,scale=100,opacity=85,tint="#69e4c2"};
                using(var image=WidgetImage(opts,DateTime.Now,TimeSpan.FromMinutes(8),null,1f)){
                    surface.Present(image,SystemInformation.VirtualScreen.Right+64,0,false);
                    if(surface.Visible||image.Height!=opts.Height||image.GetPixel(2,2).A!=0||image.GetPixel(200,20).A<100)
                        throw new InvalidDataException("Widget rendering");
                }
            }
        }
    }

    sealed class CsLayer:Form {
        // A normal non-activating, click-through layered window, owned by Studio.
        internal CsLayer(){
            FormBorderStyle=FormBorderStyle.None;ShowInTaskbar=false;TopMost=true;StartPosition=FormStartPosition.Manual;
            AutoScaleMode=AutoScaleMode.None;
        }
        protected override bool ShowWithoutActivation {get{return true;}}
        protected override CreateParams CreateParams{
            get{var p=base.CreateParams;p.ExStyle|=0x80000|0x20|0x80|0x08000000;return p;}
        }
        [StructLayout(LayoutKind.Sequential)]struct Box {public int left,top,right,bottom;}
        [StructLayout(LayoutKind.Sequential,Pack=1)]struct Alpha{public byte op,flags,amount,mode;}
        [DllImport("user32.dll")]static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")]static extern bool GetClientRect(IntPtr h,out Box r);
        [DllImport("user32.dll")]static extern bool ClientToScreen(IntPtr h,ref Point p);
        [DllImport("user32.dll")]static extern bool IsIconic(IntPtr h);
        [DllImport("user32.dll")]static extern IntPtr GetDC(IntPtr h);
        [DllImport("user32.dll")]static extern int ReleaseDC(IntPtr h,IntPtr dc);
        [DllImport("gdi32.dll")]static extern IntPtr CreateCompatibleDC(IntPtr dc);
        [DllImport("gdi32.dll")]static extern IntPtr SelectObject(IntPtr dc,IntPtr obj);
        [DllImport("gdi32.dll")]static extern bool DeleteObject(IntPtr obj);
        [DllImport("gdi32.dll")]static extern bool DeleteDC(IntPtr dc);
        [DllImport("user32.dll",SetLastError=true)]
        static extern bool UpdateLayeredWindow(IntPtr h,IntPtr dc,ref Point target,ref Size size,IntPtr context,ref Point origin,int color,ref Alpha blend,int flags);
        internal static bool ActiveClient(out Rectangle client){
            client=Rectangle.Empty;
            var hwnd=GetForegroundWindow();uint pid;Box rect;Point pos=Point.Empty;
            if(hwnd==IntPtr.Zero||IsIconic(hwnd)||GetWindowThreadProcessId(hwnd,out pid)==0||pid==0)return false;
            using(var app=Process.GetProcessById((int)pid)){
                if(!string.Equals(app.ProcessName,"cs2",StringComparison.OrdinalIgnoreCase))return false;
            }
            if(!GetClientRect(hwnd,out rect)||!ClientToScreen(hwnd,ref pos)||rect.right<640||rect.bottom<360||
               rect.right>16384||rect.bottom>8640)return false;
            client=new Rectangle(pos.X,pos.Y,rect.right,rect.bottom);
            return true;
        }
        internal void Present(Bitmap image,int x,int y,bool show=true){
            Point target=new Point(x,y),origin=Point.Empty;
            var size=image.Size;
            var blend=new Alpha{amount=255,mode=1};
            var dc=GetDC(IntPtr.Zero);
            IntPtr mem=IntPtr.Zero,bitmap=IntPtr.Zero,old=IntPtr.Zero;
            try{
                mem=CreateCompatibleDC(dc);bitmap=image.GetHbitmap(Color.FromArgb(0));old=SelectObject(mem,bitmap);
                if(!UpdateLayeredWindow(Handle,dc,ref target,ref size,mem,ref origin,0,ref blend,2))
                    throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());
            }finally{
                if(old!=IntPtr.Zero)SelectObject(mem,old);
                if(bitmap!=IntPtr.Zero)DeleteObject(bitmap);
                if(mem!=IntPtr.Zero)DeleteDC(mem);
                if(dc!=IntPtr.Zero)ReleaseDC(IntPtr.Zero,dc);
            }
            if(show&&!Visible)Show();
        }
    }
}
