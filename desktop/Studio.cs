using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Security.Cryptography;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: System.Reflection.AssemblyVersion("2.3.5.0")]
[assembly: System.Reflection.AssemblyInformationalVersion("2.3.5")]
[assembly: System.Reflection.AssemblyProduct("Playsin Studio")]

internal sealed partial class Studio : Form {
    const string Home = "https://studio.local/customize.html";
    static readonly Version Current = new Version("2.3.5");
#if STUDIO_PRIVATE
    const string WindowTitle="Playsin Studio 2.3.5  ·  CS2 Local";
    const string ProfileName="PlaysinStudio-CS2";
    static readonly bool LocalEdition=true;
#else
    const string WindowTitle="Playsin Studio 2.3.5";
    const string ProfileName="DotaStudio";
    static readonly bool LocalEdition=false;
#endif
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern IntPtr FindWindow(string className,string title);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window,out uint processId);
    [DllImport("user32.dll")] static extern bool AllowSetForegroundWindow(uint processId);
    readonly WebView2 view = new WebView2();
    readonly NotifyIcon tray = new NotifyIcon();
    readonly string data;
    readonly string testReport;
    readonly ToolStripMenuItem updates = new ToolStripMenuItem("Проверить обновления");
    bool exiting;
    string sessionFile;
    bool trayTipShown;
    bool activatingUpdate;
    readonly CancellationTokenSource updateLifetime=new CancellationTokenSource();
    static string UserData {get{return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),ProfileName);}}
    ItemInstallDownload itemDownloads;
    MusicBackground music;
    int statusRequest, fontStatusRequest;

    [STAThread] static int Main(string[] args) {
        // An obsolete startup entry must not open the editor.
        if(args.Length==1 && args[0]=="--candy-counter")return 0;
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
        string report = args.Length == 2 && args[0] == "--test-window" ? Path.GetFullPath(args[1]) : null;
        bool activating=!LocalEdition && args.Length==2 && args[0]=="--after-update" && report==null;
        if(activating){
            int pid;
            if(!int.TryParse(args[1],out pid)||pid<=0)return 2;
            try{using(var previous=Process.GetProcessById(pid)){
                if(!previous.WaitForExit(30000)){MessageBox.Show("Предыдущая Studio ещё открыта. Завершите её через трей и повторите обновление.","Playsin Studio");return 2;}
            }}catch(ArgumentException){/* The old version already exited. */}
        }else if(report==null && !LocalEdition){
            string latest=StudioUpdates.Installed(UserData,Current);
            if(latest!=null){
                try{StudioUpdates.Launch(latest,args.Length==1&&args[0]=="--tray"?"--tray":"");return 0;}
                catch(System.ComponentModel.Win32Exception){/* Open this working copy. */}
            }
        }
        // Older versions used a different mutex for every version, but share one IndexedDB.
        if(report==null && !LocalEdition){
            for(int patch=0;patch<=4;patch++){
                Mutex previous;
                if(!Mutex.TryOpenExisting(@"Local\DotaStudio.1.8."+patch,out previous))continue;
                previous.Dispose();
                MessageBox.Show("Открыта Playsin Studio 1.8."+patch+". Выберите «Выход» в её меню в трее, затем откройте новую Studio. Так обе версии не будут одновременно изменять проект.",
                    WindowTitle,MessageBoxButtons.OK,MessageBoxIcon.Information);
                return 2;
            }
        }
        string channel=@"Local\"+ProfileName+(report==null?".Editor":".Tests");
        bool first;
        using(var signal = new EventWaitHandle(false, EventResetMode.AutoReset, report==null?channel+".Show":null))
        using(var instance = new Mutex(true, channel, out first)) {
            if(!first) {
                if(report!=null)return 2;
                IntPtr window=FindWindow(null,WindowTitle);
#if STUDIO_PRIVATE
                if(window==IntPtr.Zero && new[]{""," R2"," R3"," R4"," R5"}.Any(suffix=>FindWindow(null,"Playsin Studio 2.0.2  ·  CS2 Local"+suffix)!=IntPtr.Zero)){
                    MessageBox.Show("Открыта предыдущая сборка CS2 Local. Выбери «Выход» в её меню в трее и снова открой Studio. Твой проект сохранится. Обычную Studio для Dota 2 можно оставить открытой.",WindowTitle,MessageBoxButtons.OK,MessageBoxIcon.Information);
                    return 2;
                }
#endif
                uint pid;
                if(window!=IntPtr.Zero && GetWindowThreadProcessId(window,out pid)!=0)AllowSetForegroundWindow(pid);
                signal.Set();return 0;
            }
            bool startInTray = report==null && args.Length==1 && args[0]=="--tray";
            using(var app = new Studio(report, startInTray)) {
                app.activatingUpdate=activating;
                var windowHandle = app.Handle;
                var wake = ThreadPool.RegisterWaitForSingleObject(signal, (s,t) => { if(app.IsHandleCreated) app.BeginInvoke((Action)app.OpenWindow); }, null, -1, false);
                try {Application.Run(app);} finally {wake.Unregister(null);}
            }
        }
        return Environment.ExitCode;
    }
    Studio(string report, bool startInTray) {
        testReport=report;
        MenuPack.SkipSteamDiscoveryForTests=report!=null;
        data=report==null ? UserData : Path.Combine(Path.GetDirectoryName(report),"test-profile");
        Directory.CreateDirectory(data);
        Text=WindowTitle; Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor=Color.FromArgb(22,23,25); StartPosition=FormStartPosition.CenterScreen; Size=new Size(1450,850); MinimumSize=new Size(900,580);
        if(report!=null){
            Text="Playsin Studio "+Current+" · проверка";
            bool review=Environment.GetEnvironmentVariable("DOTA_STUDIO_REVIEW_WINDOW")=="1";
            ShowInTaskbar=review;
            StartPosition=FormStartPosition.Manual;
            Location=review?Screen.PrimaryScreen.WorkingArea.Location:new Point(SystemInformation.VirtualScreen.Right+64,SystemInformation.VirtualScreen.Top);
            if(review)Shown+=(s,e)=>SendToBack();
        }
        var menu=new ContextMenuStrip{ShowImageMargin=false};
        var renderer=new StudioMenuRenderer();

        menu.Items.Add("Открыть Playsin Studio",null,(s,e)=>OpenWindow());
        menu.Items.Add("Установить оформление Dota из ZIP…",null,(s,e)=>RunFileAction(false));
        menu.Items.Add("Убрать оформление Playsin Studio…",null,(s,e)=>RunFileAction(true));
        if(!LocalEdition)menu.Items.Add(updates); updates.Click+=async(s,e)=>await CheckUpdate();
        menu.Items.Add("О программе",null,(s,e)=>MessageBox.Show(WindowTitle+(LocalEdition?"\nЛичная сборка Dota 2 и CS2. Отдельный профиль.":"\nРедактор оформления и настроек игр.")+"\nИсходники и лицензии — в репозитории и папке licenses.","Playsin Studio"));
        menu.Items.Add("Свернуть в трей",null,(s,e)=>Hide());
        menu.Items.Add("Выход",null,(s,e)=>ExitStudio());
        renderer.Apply(menu);
        tray.Icon=Icon; tray.ContextMenuStrip=menu;tray.Text=LocalEdition?"Playsin Studio · CS2":"Playsin Studio";tray.Visible=report==null;tray.DoubleClick+=(s,e)=>OpenWindow();
        view.DefaultBackgroundColor=StudioMenuRenderer.Surface;
        if(startInTray){WindowState=FormWindowState.Minimized;ShowInTaskbar=false;}
        view.Dock=DockStyle.Fill;Controls.Add(view);Shown+=async(s,e)=>{if(startInTray)Hide();await Boot();};
        FormClosing+=(s,e)=>{if(!exiting && e.CloseReason==CloseReason.UserClosing){e.Cancel=true;Hide();if(!trayTipShown){trayTipShown=true;tray.ShowBalloonTip(1800,"Playsin Studio","Редактор доступен в области уведомлений.",ToolTipIcon.Info);}}};
    }
    // Keep the automated rendering pass away from the user's foreground window.
    protected override bool ShowWithoutActivation { get { return testReport!=null; } }

    [DllImport("dwmapi.dll")]
    static extern int DwmSetWindowAttribute(IntPtr window,int attribute,ref int value,int size);

    protected override void OnHandleCreated(EventArgs e){
        base.OnHandleCreated(e);
        if(SystemInformation.HighContrast)return;
        int enabled=1;
        if(DwmSetWindowAttribute(Handle,20,ref enabled,4)!=0)
            DwmSetWindowAttribute(Handle,19,ref enabled,4);
        // Windows 11 supports explicit caption colors. Windows 10 uses immersive dark mode.
        int caption=ColorTranslator.ToWin32(StudioMenuRenderer.Surface);
        int text=ColorTranslator.ToWin32(StudioMenuRenderer.Ink);
        DwmSetWindowAttribute(Handle,35,ref caption,4);
        DwmSetWindowAttribute(Handle,36,ref text,4);
    }
    async Task VerifyFeatureExports(string folder){
        // Test the same WebView encoder and native validator used for an install.
        // Only ZIPs in the disposable test profile are created.
        var cases=new[]{"includeLobby","ownRank","statSite","accept","autoAccept","confirmationMeme","english","eventMapFix",
            "portrait","quietLobby","backgroundDim","backgroundMono","dashboardBackground","compactRanked","profile","search","play",
            "accept autoAccept","english confirmationMeme","dashboardBackground eventMapFix ownRank",
            "play profile search compactRanked","statSite ownRank accept autoAccept english confirmationMeme portrait quietLobby backgroundDim backgroundMono dashboardBackground compactRanked play search profile"};
        string path=Path.Combine(data,"feature-"+Guid.NewGuid().ToString("N")+".zip");
        await view.ExecuteScriptAsync(@"window.checkExport=async names=>{
            window.exportStatus=null;window.exportData=null;
            try{
                const {makePack}=await import('./pack.js'),{defaultLobbyScene}=await import('./lobby-layers.js');
                const keys=names.split(' '),panels=['profile','search','play'];
                const includeLobby=keys.some(k=>['includeLobby','dashboardBackground','quietLobby','backgroundDim','backgroundMono',...panels].includes(k));
                const settings={includeLobby},panelSkins={};
                for(const key of keys){
                    if(panels.includes(key))panelSkins[key]={transparent:true};
                    else settings[key]=true;
                }
                const movie=await (await fetch('assets/neutral.webm')).blob();
                const blob=await makePack(defaultLobbyScene().cards,includeLobby?movie:null,settings,{panelSkins,portraitMovie:settings.portrait?movie:null});
                const reader=new FileReader();
                reader.onerror=()=>window.exportStatus='Cannot read ZIP';
                reader.onload=()=>{window.exportData=reader.result.split(',')[1];window.exportStatus='ok'};
                reader.readAsDataURL(blob);
            }catch(e){window.exportStatus=String(e)}
        }");
        foreach(string name in cases){
            await view.ExecuteScriptAsync("window.checkExport('"+name+"')");
            string status="null";
            for(int i=0;i<300&&status=="null";i++){
                await Task.Delay(20);
                status=await view.ExecuteScriptAsync("window.exportStatus");
            }
            if(status!="\"ok\"")throw new IOException(name+" export failed: "+status);
            try{
                string encoded=await view.ExecuteScriptAsync("window.exportData");
                File.WriteAllBytes(path,Convert.FromBase64String(encoded.Trim('"')));
                PackInspection.WithValidatedEntry(path,Path.Combine(folder,"assets"),false,entry=>{});
            }catch(Exception e){throw new IOException("Feature ZIP: "+name,e);}
            finally{File.Delete(path);}
        }
        await view.ExecuteScriptAsync("delete window.checkExport;delete window.exportData;delete window.exportStatus");
        File.AppendAllText(testReport+".checks.txt",cases.Length+" feature exports validated\r\n");
    }
    async Task VerifyLocalThemes(){
        await view.ExecuteScriptAsync(@"(async()=>{
          const el=id=>document.getElementById(id);
          const wait=async test=>{for(let i=0;i<260;i++){if(test())return;await new Promise(r=>setTimeout(r,30))}throw Error('timeout '+test+' '+el('themeSaveError').textContent+' '+el('themeStatus').textContent)};
          try{
            const {defaultLobbyScene}=await import('./lobby-layers.js');
            const {encodeProject}=await import('./transfer.js');
            const scenes={normal:defaultLobbyScene(),win:defaultLobbyScene(),loss:defaultLobbyScene()};
            const icon=await (await fetch('assets/studio.png')).blob();
            scenes.normal.mediaWidgets=[{id:crypto.randomUUID(),caption:'Fixture',media:new Blob([icon],{type:'image/png'}),visible:true,x:100,y:100,w:80,h:80}];
            scenes.win.mediaWidgets=scenes.loss.mediaWidgets=scenes.normal.mediaWidgets;
            const file=await encodeProject({features:{},scenes,library:[]},false);
            const files=new DataTransfer();
            files.items.add(new File([file],'Fixture.dotastudio',{type:'application/octet-stream'}));
            el('themeFile').files=files.files;
            el('themeFile').dispatchEvent(new Event('change'));
            await wait(()=>el('themeDialog').open);
            if(!el('themeScenePreview').querySelector('.theme-picture'))throw Error('missing media');
            el('saveIncomingTheme').click();el('themeConfirmSave').click();
            await wait(()=>!el('saveThemeDialog').open&&el('themeCatalog').children.length===1);
            el('themeCatalog').querySelector('.library-star').click();
            await wait(()=>el('themeCatalog').querySelector('.library-star').getAttribute('aria-pressed')==='true');
            el('starLibrary').click();if(el('themeCatalog').firstChild.hidden)throw Error('missing favorite');
            el('themeCatalog').querySelector('.theme-tile').click();await wait(()=>el('themeDialog').open);
            el('closeTheme').click();
            el('themeCatalog').querySelector('.library-star').click();
            await wait(()=>!el('noStars').hidden);
            el('myLibrary').click();
            if(el('themeCatalog').firstChild.hidden)throw Error('missing local theme');
            window.libraryTest='ok';
          }catch(e){window.libraryTest=String(e)}
        })()");
        for(int i=0;i<180&&await view.ExecuteScriptAsync("window.libraryTest||null")=="null";i++)await Task.Delay(100);
        string result=await view.ExecuteScriptAsync("window.libraryTest||window.testStartupError||null");
        if(result!="\"ok\"")throw new IOException("Проверка локальных тем "+result);
    }
    async Task VerifyJournal(){
        // Exercise form submission and file import through their ordinary DOM entry points.
        await view.ExecuteScriptAsync(@"(async()=>{
          const id=k=>document.getElementById(k);
          const change=(el,value)=>{el.value=value;el.dispatchEvent(new Event('change',{bubbles:true}))};
          const check=(value,msg)=>{if(!value)throw Error(msg)};
          const wait=async(predicate,msg)=>{for(let i=0;i<100;i++){if(predicate())return;await new Promise(r=>setTimeout(r,30))}throw Error(msg)};
          try{
            document.querySelector('[data-page=settings]').click();
            change(id('tone'),'ice');if(!id('lessMotion').checked)id('lessMotion').click();
            check(document.body.dataset.tone==='ice'&&document.body.classList.contains('low-motion'),'Настройки вида');
            document.querySelector('[data-page=widgets]').click();id('openMatchJournal').click();
            change(id('matchFilter'),'all');id('openMatchEntry').click();
            const form=id('matchForm'),f=form.elements,today=f.when.value.slice(0,10);
            f.hero.value='Puck';f.when.value=today+'T09:35';f.ranked.value='yes';f.result.value='win';
            f.score.value='7 / 2 / 15';f.items.value='Blink Dagger, Witch Blade';f.before.value='3400';f.after.value='3424';
            check(form.checkValidity(),'Поля формы');form.requestSubmit();
            await wait(()=>!id('matchDialog').open,'Форма сохранения не закрылась');
            const rankedTime=Math.floor(new Date(today+'T09:35').getTime()/1000);
            const ranked={hero:'Puck',time:rankedTime,ranked:true,score:'7 / 2 / 15',result:'win',items:['Blink Dagger','Witch Blade'],mmrBefore:3400,mmrAfter:3424};
            const normal={hero:'Axe',time:rankedTime+3600,ranked:false,score:'4 / 5 / 10',result:'loss',items:['Vanguard']};
            const importRows=async rows=>{
              const transfer=new DataTransfer();
              transfer.items.add(new File([JSON.stringify(rows)],'history.json',{type:'application/json'}));
              const picker=id('matches');picker.files=transfer.files;
              await picker.onchange({target:picker});
              return id('journalStatus').textContent;
            };
            await importRows([normal]);
            const size=id('matchList').querySelectorAll('.log-row').length;
            check((await importRows([ranked])).endsWith(': 0'),'Повторная запись учтена');
            check((await importRows([ranked])).endsWith(': 0')&&id('matchList').querySelectorAll('.log-row').length===size,'Повторный импорт увеличил историю');
            check(id('recentMatch').querySelector('h3').textContent==='Axe'&&!id('recentMatch').textContent.includes('MMR'),'Обычная игра без MMR');
            change(id('matchFilter'),'ranked');
            check(id('recentMatch').querySelector('h3').textContent==='Puck'&&id('recentMatch').textContent.includes('+24 MMR')&&id('recentMatch').textContent.includes('Witch Blade'),'Фильтр и MMR рейтинговой игры');
            window.journalCheck='OK';
          }catch(e){window.journalCheck=e.message}
        })()");
        string result="null";
        for(int i=0;i<140&&result=="null";i++){await Task.Delay(50);result=await view.ExecuteScriptAsync("window.journalCheck||null");}
        if(result!="\"OK\"")throw new IOException("Журнал матчей: "+result);
        var loaded=new TaskCompletionSource<bool>();
        EventHandler<CoreWebView2NavigationCompletedEventArgs> handler=(s,e)=>loaded.TrySetResult(e.IsSuccess);
        view.CoreWebView2.NavigationCompleted+=handler;
        try{
            view.CoreWebView2.Reload();
            if(await Task.WhenAny(loaded.Task,Task.Delay(10000))!=loaded.Task||!loaded.Task.Result)throw new IOException("Страница не перезагрузилась");
        }finally{view.CoreWebView2.NavigationCompleted-=handler;}
        for(int i=0;i<100;i++){if(await view.ExecuteScriptAsync("document.body.dataset.ready==='true'")=="true")break;await Task.Delay(50);}
        var retained=await view.ExecuteScriptAsync(@"(()=>{
          const id=k=>document.getElementById(k);
          document.querySelector('[data-page=widgets]').click();id('openMatchJournal').click();
          return id('matchFilter').value==='ranked'&&id('recentMatch').textContent.includes('Puck')&&
            id('recentMatch').textContent.includes('+24 MMR')&&id('tone').value==='ice'&&
            document.body.dataset.tone==='ice'&&id('lessMotion').checked&&document.body.classList.contains('low-motion')
        })()");
        if(retained!="true")throw new IOException("После перезагрузки потеряны настройки или журнал");
        await Task.Delay(150);
        using(var shot=File.Create(testReport+".journal.png"))await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,shot);
    }
    async Task Boot() {
        try {
            var folder=await Task.Run(()=>StudioInterface.Prepare(data));
            var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(data,"WebView2"),
                new CoreWebView2EnvironmentOptions { ExclusiveUserDataFolderAccess=true });
            await view.EnsureCoreWebView2Async(env);
            try {
                music = new MusicBackground(data);
                await view.CoreWebView2.AddScriptToExecuteOnDocumentCreatedAsync(
                    "if(location.origin==='https://studio.local' && window===top){window.playsinMusicSide=" + new JavaScriptSerializer().Serialize(music.Side) + ";window.playsinMusicAddress=" +
                    new JavaScriptSerializer().Serialize(music.Address) + ";}");
            } catch (Exception e) { Debug.WriteLine(e.GetType().Name); }
            view.CoreWebView2.SetVirtualHostNameToFolderMapping("studio.local",folder,CoreWebView2HostResourceAccessKind.DenyCors);
#if CS2_ENABLED
            InitCs2();
            if(LocalEdition || (testReport!=null && Environment.GetEnvironmentVariable("PLAYSIN_CS2_TEST")=="1"))
                await view.CoreWebView2.AddScriptToExecuteOnDocumentCreatedAsync(
                    "if(location.origin==='https://studio.local' && window===top){window.playsinStartCS=true;window.playsinPrivate="+(LocalEdition?"true":"false")+";}");
#endif
            // Module imports require a JavaScript MIME type on every Windows installation.
            view.CoreWebView2.AddWebResourceRequestedFilter("https://studio.local/*.js",CoreWebView2WebResourceContext.All);
            view.CoreWebView2.WebResourceRequested+=(sender,request)=>{
                var uri=new Uri(request.Request.Uri);
                if(uri.Host!="studio.local"||!uri.AbsolutePath.EndsWith(".js",StringComparison.OrdinalIgnoreCase))return;
                var path=Path.GetFullPath(Path.Combine(folder,Uri.UnescapeDataString(uri.AbsolutePath).TrimStart('/')));
                if(!path.StartsWith(folder+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase)||!File.Exists(path))return;
                request.Response=env.CreateWebResourceResponse(new MemoryStream(File.ReadAllBytes(path)),200,"OK","Content-Type: text/javascript; charset=utf-8\r\nCache-Control: no-cache");
            };
            view.CoreWebView2.AddWebResourceRequestedFilter("https://studio.local/voice-preview/*",CoreWebView2WebResourceContext.All);
            view.CoreWebView2.WebResourceRequested+=async(sender,request)=>{
                var uri=new Uri(request.Request.Uri);
                if(uri.Host!="studio.local" || !uri.AbsolutePath.StartsWith("/voice-preview/",StringComparison.Ordinal))return;
                var deferral=request.GetDeferral();
                try{
                    var audio=await Task.Run(()=>VoicePreview.Load(MenuPack.KnownGame(data),uri.AbsolutePath));
                    request.Response=env.CreateWebResourceResponse(new MemoryStream(audio??new byte[0]),audio==null?404:200,audio==null?"Missing":"OK","Content-Type: audio/mpeg");
                }catch(IOException){request.Response=env.CreateWebResourceResponse(null,404,"Unavailable","");}
                finally{deferral.Complete();}
            };
            view.CoreWebView2.Settings.AreDevToolsEnabled=testReport!=null;
            itemDownloads=new ItemInstallDownload(view.CoreWebView2,data,action=>BeginInvoke(action),zip=>MenuPack.ApplyItems(this,data,zip),zip=>MenuPack.ApplyProject(this,data,zip));
            view.CoreWebView2.NavigationStarting+=(s,e)=>{
                var u=new Uri(e.Uri);
                if(u.Scheme=="https" && u.Host=="studio.local"){
                    if(u.AbsolutePath=="/customize"||u.AbsolutePath=="/background"||u.AbsolutePath=="/"){e.Cancel=true;view.CoreWebView2.Navigate(Home+u.Query);}
                    else if(!File.Exists(Path.Combine(folder,u.AbsolutePath.TrimStart('/'))) && !u.AbsolutePath.EndsWith("customize.html")){e.Cancel=true;MessageBox.Show("Страница отсутствует в локальной сборке.","Playsin Studio");}
                }else e.Cancel=true;
            };
            view.CoreWebView2.NewWindowRequested+=(s,e)=>{e.Handled=true;Uri u;if(Uri.TryCreate(e.Uri,UriKind.Absolute,out u)&&u.Scheme=="https"&&u.Host!="studio.local"&&MessageBox.Show("Открыть сайт "+u.Host+" в браузере?","Playsin Studio",MessageBoxButtons.YesNo)==DialogResult.Yes)OpenUrl(u.AbsoluteUri);};
            view.CoreWebView2.WebMessageReceived+=async(s,e)=>{
                if(e.Source!=Home)return;
                var command=e.TryGetWebMessageAsString();
                if(command.StartsWith("installedMods:",StringComparison.Ordinal)){await RunInstalledMods(command.Substring("installedMods:".Length));return;}
                if(command.StartsWith("heroMixer:",StringComparison.Ordinal)){await RunHeroMixer(command.Substring(10));return;}
                if(command=="studioDiagnostics"){await SaveStudioDiagnostics();return;}
#if CS2_ENABLED
                if(command.StartsWith("cs2:",StringComparison.Ordinal)){await Cs2Receive(command.Substring(4));return;}
#endif
                if(command.StartsWith("gridLoad:",StringComparison.Ordinal)){await GridStudioBackground.Load(view.CoreWebView2,command);return;}
                if(command.StartsWith("gridRelease:",StringComparison.Ordinal)){GridStudioBackground.Release(command.Substring(12));return;}
                if(command.StartsWith("fontInstall:",StringComparison.Ordinal)){await RunFontAction(command.Substring("fontInstall:".Length));return;}
                if(command.StartsWith("matchCard:",StringComparison.Ordinal)){
                    if(music!=null)music.Stats.Receive(command.Substring(10));
                    return;
                }
                if(command=="matchHistory" || command=="musicStatus"){
                    try{
                        string payload;
                        if(command=="matchHistory")payload=await Task.Run(()=>MatchHistory.Read(testReport!=null));
                        else if(music!=null)payload=new JavaScriptSerializer().Serialize(await music.Status());
                        else return;
                        if(!IsDisposed && view.CoreWebView2!=null)view.CoreWebView2.PostWebMessageAsJson(payload);
                    }catch(Exception ex){Debug.WriteLine(ex.GetType().Name);}
                    return;
                }
                if(command=="musicPlacement" || command=="musicSources" || command.StartsWith("musicSource:",StringComparison.Ordinal) || command.StartsWith("musicSide:",StringComparison.Ordinal)){
                    try {
                        if(music==null)throw new IOException();
                        if(command=="musicPlacement" || command.StartsWith("musicSide:",StringComparison.Ordinal)){
                            if(command!="musicPlacement")music.SetSide(command.Substring(10),true);
                            view.CoreWebView2.PostWebMessageAsJson(new JavaScriptSerializer().Serialize(new {type="musicPlacement",side=music.Side}));
                            return;
                        }
                        var state=await music.Sources(command.StartsWith("musicSource:",StringComparison.Ordinal)?command.Substring(12):null);
                        view.CoreWebView2.PostWebMessageAsJson(new JavaScriptSerializer().Serialize(state));
                    }catch(Exception){view.CoreWebView2.PostWebMessageAsJson("{\"type\":\"musicSourcesError\"}");}
                    return;
                }
                if(command=="carnival:status" || command=="carnival:install" || command=="carnival:remove" || command=="carnival:repair"){
                    await RunCarnival(command.Substring(9));
                    return;
                }
                switch(command){
                    case "fontRestore":await RunFontAction(null);break;
                    case "fontStatus":await SendFontStatus();break;
                    case "inspectInstalled":await PackInspection.ShowInstalled(this,data);break;
                    case "inspectPack":await PackInspection.Show(this,data,view.CoreWebView2);break;
                    case "openSoundCloud":if(music!=null)music.OpenSoundCloud();break;
                    case "tray":Hide();break;
                    case "exit":ExitStudio();break;
                    case "statusInstall":await SendInstallStatus();break;
                    case "install":RunFileAction(false);break;
                    case "restore":RunFileAction(true);break;
                    case "restoreBackup":await RunProjectRestore(true);break;
                    case "updates":await CheckUpdate();break;
                }
            };
            if(testReport!=null)await view.CoreWebView2.AddScriptToExecuteOnDocumentCreatedAsync(@"window.addEventListener('error',e=>{window.testStartupError=e.error?.stack||e.message});
                window.addEventListener('unhandledrejection',e=>{window.testStartupError=e.reason?.stack||String(e.reason)})");
            if(testReport==null){
                sessionFile=Path.Combine(data,"editor-session.active");
                try{
                    bool interrupted=File.Exists(sessionFile);
                    File.WriteAllText(sessionFile,DateTime.UtcNow.ToString("o"));
                    if(interrupted)await view.CoreWebView2.AddScriptToExecuteOnDocumentCreatedAsync("window.studioInterrupted=true;");
                    FormClosed+=(sender,eventArgs)=>{
                        try{File.Delete(sessionFile);}catch(IOException){}catch(UnauthorizedAccessException){}
                    };
                }catch(IOException){}catch(UnauthorizedAccessException){}
            }
            view.CoreWebView2.Navigate(Home);
#if CS2_ENABLED
            if(testReport!=null && Environment.GetEnvironmentVariable("PLAYSIN_CS2_TEST")=="1"){
                await VerifyCs2();ExitStudio();return;
            }
#endif
            if(activatingUpdate){
                bool ready=false;
                for(int i=0;i<200 && !ready;i++){
                    await Task.Delay(150);
                    ready=await view.ExecuteScriptAsync("document.body?.dataset.ready==='true'")=="true";
                }
                if(!ready)throw new IOException("Обновлённый интерфейс не открылся. Запустите предыдущую версию через свой ярлык.");
                StudioUpdates.Activate(data,Application.ExecutablePath,Current);
                activatingUpdate=false;
            }
            if(testReport!=null){
                for(int i=0;i<100;i++){await Task.Delay(150);if(await view.ExecuteScriptAsync("document.body.dataset.ready==='true'")=="true")break;}
                if(await view.ExecuteScriptAsync("document.body.dataset.page==='home'")!="true")throw new IOException("Начальный экран не открылся: "+await view.ExecuteScriptAsync("window.testStartupError||'нет сообщения'"));
                await view.ExecuteScriptAsync("document.querySelector('[data-page=mods]').click()");
                for(int i=0;i<100;i++){
                    if(await view.ExecuteScriptAsync("document.getElementById('installedMods').dataset.loaded==='true'")=="true")break;
                    await Task.Delay(150);
                }
                if(await view.ExecuteScriptAsync("!!document.querySelector('#installedMods[data-loaded=true] #modsList > div') && !document.querySelector('#modsNotice.mod-alert')")!="true")
                    throw new IOException("Не получен список установленных модов.");
                await view.ExecuteScriptAsync(@"(async()=>{
                    const q=s=>document.querySelector(s),el=id=>document.getElementById(id);
                    el('modsFeaturesTab').click();
                    if(el('modsFeatures').hidden||!el('modsPackages').hidden||document.querySelectorAll('.mf-row').length!==17)throw Error('Feature list');
                    const change=async key=>{
                        const toggle=el('mf-'+key),before=toggle.checked;
                        if(toggle.disabled)throw Error('Unavailable '+key);
                        toggle.click();
                        for(let i=0;i<100 && el('mf-includeLobby').disabled;i++)await new Promise(ok=>setTimeout(ok,25));
                        if(toggle.checked===before||el('mf-includeLobby').disabled)throw Error('Switch '+key);
                    };
                    for(const key of ['ownRank','statSite','autoAccept','accept','confirmationMeme','english','eventMapFix','quietLobby','backgroundDim','backgroundMono','compactRanked','profile','search','play','dashboardBackground']){
                        await change(key);
                        if(!el(key+'Enabled').checked)throw Error('Catalog out of sync '+key);
                        if(key==='dashboardBackground'&&!el('eventMapFixEnabled').disabled)throw Error('Double-counted map fix');
                        await change(key);
                        if(el(key+'Enabled').checked)throw Error('Switch off '+key);
                    }
                    await change('includeLobby');
                    if(el('composeLobby').checked||!el('mfApply').disabled)throw Error('Empty build');
                    await change('includeLobby');
                    q('.mf-row[data-key=ownRank] button').click();
                    if(document.body.dataset.page!=='features'||el('previewTitle').textContent!=='Свои ПТС и ранг')throw Error('Feature deep link');
                    el('ownRankEnabled').click();
                    q('[data-page=mods]').click();
                    if(!el('mf-ownRank').checked||!q('#composition [data-module=ownRank]'))throw Error('Reverse switch');
                    await change('ownRank');
                    if(q('#composition [data-module=ownRank]'))throw Error('Composition stale');
                    window.featureModTest='ok';
                })().catch(e=>window.featureModTest=String(e))");
                for(int i=0;i<200&&await view.ExecuteScriptAsync("window.featureModTest||null")=="null";i++)await Task.Delay(100);
                if(await view.ExecuteScriptAsync("window.featureModTest")!="\"ok\"")throw new IOException("Фишки сборки: "+await view.ExecuteScriptAsync("window.featureModTest||window.testStartupError"));
                // A synthetic snapshot exercises the native message boundary without writing a game file.
                await view.ExecuteScriptAsync("document.getElementById('mf-statSite').click()");
                for(int i=0;i<100&&await view.ExecuteScriptAsync("document.getElementById('mf-statSite').disabled")=="true";i++)await Task.Delay(25);
                var previousFeatures=new {includeLobby=true,ownRank=true,statSite=false,accept=false,autoAccept=false,
                    confirmationMeme=false,english=false,eventMapFix=false,portrait=false,quietLobby=false,backgroundDim=false,
                    backgroundMono=false,dashboardBackground=false,compactRanked=false,profile=false,search=false,play=false};
                var sample=new {name="pak02_dir.vpk",owner="studio",title="Оформление лобби",hash=new string('A',64),enabled=true,
                    features=previousFeatures,overlaps=new object[0],samples=new string[0]};
                view.CoreWebView2.PostWebMessageAsJson(new JavaScriptSerializer().Serialize(new{type="installedMods",folder="game/dota_russian",mods=new[]{sample}}));
                await Task.Delay(150);
                if(await view.ExecuteScriptAsync(@"(()=>{
                    const box=document.getElementById('mfChanges'),rows=box.querySelectorAll('div>div');
                    box.open=true;
                    return !box.hidden&&rows.length===2&&rows[0].textContent.includes('Сайт статистики')&&
                           rows[1].textContent.includes('Свои ПТС и ранг')&&document.querySelectorAll('.mf-row[data-changed=true]').length===2;
                })()")!="true")throw new IOException("Неверное сравнение фишек проекта и pak02.");
                await Task.Delay(250);
                using(var shot=File.Create(testReport+".mod-features.png"))await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,shot);
                await view.ExecuteScriptAsync("document.getElementById('mfChanges').open=false;document.getElementById('mf-statSite').click(); document.getElementById('modsRefresh').click()");
                for(int i=0;i<100&&await view.ExecuteScriptAsync("document.getElementById('mf-statSite').disabled || !document.getElementById('mfSlot').hidden")=="true";i++)await Task.Delay(25);
                if(await view.ExecuteScriptAsync("!document.getElementById('mf-statSite').checked && document.getElementById('mfSlot').hidden")!="true")
                    throw new IOException("Не удалось обновить список фишек.");
                await view.ExecuteScriptAsync("document.getElementById('modsPackagesTab').click()");
                await view.ExecuteScriptAsync("document.querySelector('[data-page=home]').click()");
                await VerifyFeatureExports(folder);
                if(HeroArchive.Available){
                    await view.ExecuteScriptAsync("document.querySelector('[data-page=mixer]').click()");
                    for(int i=0;i<80;i++){
                        if(await view.ExecuteScriptAsync("!!document.querySelector('#mixBase button:enabled')")=="true")break;
                        await Task.Delay(100);
                    }
                    var result=await view.ExecuteScriptAsync(@"(()=>{
                       const q=s=>document.querySelector(s),all=s=>document.querySelectorAll(s).length;
                       if(all('#mixRoster .mix-row')!==128||q('#mixApply').disabled)return 'Missing hero catalog or native status';
                       q('#mixBase [data-style=""1""]').click();
                       for(const name of ['wisp','ogre_magi'])q('[data-hero='+name+'] button[data-style=""2""]').click();
                       q('#mixFilter').value='exceptions';q('#mixFilter').dispatchEvent(new Event('change'));
                       if(all('.mix-row:not([hidden])')!==2||!q('#mixTotals').textContent.includes('126'))return 'Missing exceptions';
                       q('#mixUndo').click();
                       if(all('.mix-row:not([hidden])')!==1)return 'Undo failed';
                       q('#mixReset').click();
                       q('#mixFilter').value='all';q('#mixFilter').dispatchEvent(new Event('change'));
                       if(!q('#mixTotals').textContent.includes('Оригинал 128'))return 'Reset failed';
                       q('[data-page=home]').click();return 'ok';
                    })()");
                    if(result!="\"ok\"")throw new IOException("Проверка моделей. "+result);
                }
                await view.ExecuteScriptAsync(@"(async()=>{
                    const el=id=>document.getElementById(id);
                    document.querySelector('[data-page=heroes]').click();
                    document.querySelector('#heroSpells [data-key=invoker_ghost_walk]').click();
                    el('skillTextTab').click();if(el('skillTextPane').hidden||!el('skillIconPane').hidden)throw Error('Text tab');
                    if(el('skillName').value!=='Ghost Walk'||!el('skillDescription').value)throw Error('Ghost Walk fields');
                    el('skillIconTab').click();if(el('skillIconPane').hidden||!el('skillTextPane').hidden)throw Error('Icon tab');
                    const variant=Array.from(el('skillVariant').options).find(o=>o.textContent==='Acolyte of the Lost Arts');
                    if(!variant)throw Error('Missing persona');
                    el('skillVariant').value=variant.value;el('skillVariant').onchange({target:el('skillVariant')});
                    if(!el('abilityImage').src.includes('cosmetic-'))throw Error('Persona preview');
                    el('skillName').value='Проверка названия';el('skillDescription').value='Проверка описания';
                    if(!await el('skillApply').beforeProjectApply())throw Error('Saving text');
                    const {makePack}=await import('./pack.js');
                    const {cropPhoto}=await import('./items.js');
                    const {abilityByKey}=await import('./abilities-pack.js');
                    const row=abilityByKey.get(variant.value);
                    const media=await cropPhoto(await (await fetch(abilityByKey.get('invoker_exort').icon)).blob(),row);
                    async function assign(){
                      const picker=el('abilityPhoto'),click=picker.click;
                      picker.click=()=>{};el('pickSkillImage').click();picker.click=click;
                      const transfer=new DataTransfer();transfer.items.add(new File([media],'icon.png',{type:'image/png'}));
                      picker.files=transfer.files;picker.dispatchEvent(new Event('change'));
                      for(let i=0;i<100&&!el('abilityImage').src.startsWith('blob:');i++)await new Promise(r=>setTimeout(r,25));
                      if(!el('abilityImage').src.startsWith('blob:'))throw Error('Icon assignment failed');
                    }
                    await assign();
                    const pick=el('skillVariant');pick.value='';pick.dispatchEvent(new Event('change'));
                    if(el('abilityImage').src.startsWith('blob:'))throw Error('Base icon overwritten');
                    await assign();pick.value=variant.value;pick.dispatchEvent(new Event('change'));
                    if(!el('abilityImage').src.startsWith('blob:'))throw Error('Missing persona icon');
                    const heroImage=await cropPhoto(await (await fetch('assets/abilities/hero-invoker.webp')).blob(),{width:256,height:144});
                    const pack=await makePack([],null,{includeLobby:false},{abilities:[{key:row.key,media},{key:'invoker_ghost_walk',media},{key:'bex_shriek',media}],heroIcons:[{key:'invoker',media:heroImage},{key:'bex',media:heroImage}]});
                    const reader=new FileReader();window.heroIconArchive=await new Promise(resolve=>{reader.onload=()=>resolve(reader.result.split(',')[1]);reader.readAsDataURL(pack)});
                    el('resetAbility').click();
                    for(let i=0;i<100&&el('abilityImage').src.startsWith('blob:');i++)await new Promise(r=>setTimeout(r,25));
                    pick.value='';pick.dispatchEvent(new Event('change'));
                    if(!el('abilityImage').src.startsWith('blob:'))throw Error('Variant reset affected base');
                    el('resetAbility').click();
                    el('skillTextReset').click();window.heroEditorTest='ok';
                })().catch(e=>window.heroEditorTest=String(e))");
                for(int i=0;i<100 && await view.ExecuteScriptAsync("window.heroEditorTest||null")=="null";i++)await Task.Delay(100);
                if(await view.ExecuteScriptAsync("window.heroEditorTest")!="\"ok\"")throw new IOException("Редактор героя: "+await view.ExecuteScriptAsync("window.heroEditorTest"));
                string iconArchive=testReport+".hero-icons.zip";
                File.WriteAllBytes(iconArchive,Convert.FromBase64String((await view.ExecuteScriptAsync("window.heroIconArchive")).Trim('"')));
                PackInspection.WithValidatedEntry(iconArchive,Path.Combine(folder,"assets"),false,null);
                await view.ExecuteScriptAsync("document.getElementById('skillCard').scrollIntoView({block:'center'})");
                await Task.Delay(150);
                using(var shot=File.Create(testReport+".skill-card.png"))await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,shot);
                await view.ExecuteScriptAsync("document.getElementById('skillTextTab').click()");
                await Task.Delay(150);
                using(var shot=File.Create(testReport+".skill-text.png"))await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,shot);
                var catalogueCheck=await view.ExecuteScriptAsync(@"(()=>{
                    const el=id=>document.getElementById(id);
                    document.querySelector('[data-page=labels]').click();
                    const draft=el('labelInput'),sample=el('labelSample'),caption=sample.firstElementChild;
                    draft.value='Гоу';draft.oninput();
                    const shortSize=parseFloat(getComputedStyle(caption).fontSize);
                    draft.value='Ж'.repeat(20);draft.oninput();
                    if(sample.dataset.format!=='play'||parseFloat(getComputedStyle(caption).fontSize)>=shortSize||caption.offsetWidth>sample.clientWidth)return 'button fit';
                    draft.value='Ж'.repeat(120);draft.oninput();
                    if(!sample.classList.contains('over-limit')||!sample.nextElementSibling.textContent)return 'overflow notice';
                    document.querySelector('#labelGroups [data-group=items]').click();
                    const search=el('labelSearch');search.value='догон описание';search.oninput();
                    if(!el('labelList').querySelector('button')||!el('labelPlace').textContent.includes('Dagon'))return 'item';
                    draft.value='Длинное описание '.repeat(22);draft.oninput();
                    if(sample.dataset.format!=='paragraph'||sample.clientHeight<70||sample.scrollWidth>sample.clientWidth+1)return 'description wrap';
                    document.querySelector('#labelGroups [data-group=skills]').click();search.value='meat hook урон';search.oninput();
                    const damage=Array.from(el('labelList').children).find(b=>b.querySelector('strong')?.textContent==='УРОН:');
                    if(!damage)return 'damage';damage.click();el('labelNumber').click();
                    if(!el('labelPlace').textContent.includes('Значения'))return 'number';
                    document.querySelector('[data-page=sounds]').click();el('voiceHero').value='pudge';el('voiceHero').onchange();
                    el('voiceQuery').value='pud_spawn_01';el('voiceQuery').oninput();
                    if(!el('soundCurrent').textContent.includes('pud_spawn_01')||el('soundPlay').disabled)return 'voice';
                    el('voiceHero').value='';el('voiceQuery').value='';el('voiceHero').onchange();
                    search.value='';document.querySelector('#labelGroups [data-group=menu]').click();
                    document.querySelector('[data-page=home]').click();return 'ok';
                })()");
                if(catalogueCheck!="\"ok\"")throw new IOException("Проверка каталогов: "+catalogueCheck);
                for(int i=0;i<60;i++){
                    if(await view.ExecuteScriptAsync("document.getElementById('slotState').dataset.slot==='unknown'")=="true")break;
                    await Task.Delay(100);
                }
                if(await view.ExecuteScriptAsync("document.getElementById('slotState').dataset.slot==='unknown'")!="true")
                    throw new IOException("Проверка запуска без Dota: "+await view.ExecuteScriptAsync("JSON.stringify([document.getElementById('slotState').dataset.state,window.testStartupError])"));
                await view.ExecuteScriptAsync(@"(()=>{
                    const tile=document.getElementById('musicSourceTile'), select=document.getElementById('musicSource');
                    const type=document.getElementById('weAddType');type.value='music';type.dispatchEvent(new Event('change'));
                    if(tile.hidden){window.musicSourceTest='hidden';return;}
                    let stage=0, pinned='';
                    const bridge=window.chrome.webview;
                    const check=e=>{
                        if(e.data.type==='musicSourcesError'){window.musicSourceTest='source error';return;}
                        if(e.data.type!=='musicSources')return;
                        if(stage===0){
                            pinned='@soundcloud';stage=1;select.value=pinned;
                            select.dispatchEvent(new Event('change'));return;
                        }
                        if(stage===1){
                            if(e.data.selected!==pinned||select.value!==pinned){window.musicSourceTest='pin failed';return;}
                            stage=2;select.value='';select.dispatchEvent(new Event('change'));return;
                        }
                        window.musicSourceTest=select.value===''?'ok':'auto failed';
                        bridge.removeEventListener('message',check);
                    };
                    bridge.addEventListener('message',check);
                    document.getElementById('refreshMusicSources').click();
                })()");
                for(int i=0;i<80;i++){if(await view.ExecuteScriptAsync("window.musicSourceTest||null")!="null")break;await Task.Delay(100);}
                if(await view.ExecuteScriptAsync("window.musicSourceTest")!="\"ok\"")throw new IOException("Проверка источника музыки. "+await view.ExecuteScriptAsync("window.musicSourceTest"));
                var labels=await view.ExecuteScriptAsync("Array.from(document.querySelectorAll('.rail-brand small,.version-tile p,.appAbout p'),x=>x.textContent.trim().split(' ')[0]).join(',')");
                if(labels!="\""+Current+","+Current+"\"")throw new IOException("Версия в интерфейсе: "+labels);
                using(var shot=File.Create(testReport+".home.png"))await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,shot);
                await view.ExecuteScriptAsync("document.querySelector('[data-page=features]').click(); document.querySelector('.feature-row [data-carnival-translation]').click()");
                for(int i=0;i<100;i++){
                    if(await view.ExecuteScriptAsync("!document.querySelector('.carnival-translation button:last-of-type').disabled")=="true")break;
                    await Task.Delay(100);
                }
                if(await view.ExecuteScriptAsync("!document.querySelector('.carnival-translation').hidden && !document.querySelector('.carnival-translation button:last-of-type').disabled && !!document.querySelector('.carnival-translation [role=status]').textContent")!="true")
                    throw new IOException("Карточка перевода не получила состояние игры.");
                using(var shot=File.Create(testReport+".translation.png"))await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,shot);
                // Exercise the WebView boundary without applying a package or editing the game.
                view.CoreWebView2.PostWebMessageAsJson(new JavaScriptSerializer().Serialize(new{
                    type="carnivalTranslation",action="status",state="installed",
                    playIssues=new[]{new{name="pak02_dir.vpk",issue="old",repairable=true}}
                }));
                await Task.Delay(250);
                if(await view.ExecuteScriptAsync(@"(()=>{
                    const box=document.querySelector('.carnival-panel'),repair=box.querySelector('button');
                    return !box.hidden&&box.textContent.includes('pak02_dir.vpk')&&repair.offsetWidth>0&&!repair.disabled&&
                        repair.textContent.includes('Восстановить выбор сложности')&&box.scrollWidth<=box.clientWidth+1;
                })()")!="true")throw new IOException("Недоступно восстановление выбора сложности.");
                using(var shot=File.Create(testReport+".play-panel.png"))await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,shot);
                await RunCarnival("status");
                if(await view.ExecuteScriptAsync("!document.querySelector('#weCandy,#candyEnabled,[data-feature=candy],[data-catalog-key=candies]') && !window.playsinCandyAddress")!="true")
                    throw new IOException("В интерфейсе остался устаревший счётчик.");
                await view.ExecuteScriptAsync(@"(()=>{
                    const el=id=>document.getElementById(id);
                    el('findTool').click();el('toolQuery').value='принятие матча';el('toolQuery').dispatchEvent(new Event('input'));
                    el('toolResults').querySelector('button').click();
                })()");
                await Task.Delay(230);
                using(var shot=File.Create(testReport+".accept.png"))await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,shot);
                var prompts=await view.ExecuteScriptAsync(@"(()=>{
                    const el=id=>document.getElementById(id), title=()=>document.querySelector('.accept-title').textContent;
                    el('testAcceptDelay').click();el('sampleRetry').click();
                    if(title()!=='Поиск возобновлён')return false;
                    el('sampleReplay').click();el('sampleRetryAllowed').click();el('sampleDecline').click();
                    if(title()!=='Матч отклонён')return false;
                    el('sampleReplay').click();el('sampleAccept').click();
                    if(title()!=='Матч принят')return false;
                    document.querySelector('[data-page=themes]').click();
                    return !document.querySelector('.starter-themes') && !!el('themeImport') && !!el('starLibrary') && !!el('compareHome');
                })()");
                if(prompts!="true")throw new IOException("Проверка принятия матча и личной коллекции");
                await Task.Delay(220);
                using(var shot=File.Create(testReport+".themes.png"))await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,shot);
                await VerifyLocalThemes();
                await view.ExecuteScriptAsync("document.querySelector('[data-page=home]').click()");
                var bexCheck=await view.ExecuteScriptAsync(@"(()=>{
                    const el=id=>document.getElementById(id);
                    if(document.querySelector('[data-page=heroGrids]'))return 'grids';
                    el('findTool').click();el('toolQuery').value='бэкс';el('toolQuery').dispatchEvent(new Event('input'));
                    el('toolResults').querySelector('button').click();
                    if(el('heroName').textContent!=='Bex & Bogg'||el('skillName').disabled||el('skillDescription').disabled)return 'abilities';
                    return el('heroList').querySelectorAll('button').length;
                })()");
                if(bexCheck!="1")throw new IOException("Поиск Bex & Bogg: "+bexCheck);
                await Task.Delay(250);
                using(var shot=File.Create(testReport+".bex.png"))await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,shot);
                var portraitCheck=await view.ExecuteScriptAsync(@"(()=>{
                    const el=id=>document.getElementById(id);
                    if(!el('heroList').querySelector('img').naturalWidth||!el('abilityImage').naturalWidth)return false;
                    el('heroSearch').value='';el('heroSearch').dispatchEvent(new Event('input'));
                    document.querySelector('.sections [data-page=portrait]').click();
                    el('portraitSearch').value='Бекс';el('portraitSearch').dispatchEvent(new Event('input'));
                    const hero=document.querySelector('#portraitAssignments [data-hero=bex]:not([hidden])');
                    if(!hero)return false;
                    hero.click();return el('portraitSubject').textContent==='Bex & Bogg';
                })()");
                if(portraitCheck!="true")throw new IOException("Портрет или иконки Bex & Bogg");
                await Task.Delay(250);
                using(var shot=File.Create(testReport+".bex-portrait.png"))await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,shot);
                await view.ExecuteScriptAsync(@"(()=>{
                    const el=id=>document.getElementById(id);
                    el('portraitSearch').value='';el('portraitSearch').dispatchEvent(new Event('input'));el('portraitCommon').click();
                    el('homeContinue').click();el('back').click();el('milanaBackground').click();
                })()");
                for(int i=0;i<80;i++){
                    if(await view.ExecuteScriptAsync("document.querySelector('#milanaBackground[aria-pressed=true]')!==null && document.querySelector('#back video')?.readyState>=2")=="true")break;
                    await Task.Delay(95);
                }
                if(await view.ExecuteScriptAsync("!!document.querySelector('#milanaBackground[aria-pressed=true]')&&document.querySelector('#back video')?.videoWidth===1198")!="true")
                    throw new IOException("Загрузка встроенного видео Милана Стар "+await view.ExecuteScriptAsync("JSON.stringify([document.body.dataset.page,document.getElementById('status').textContent,document.getElementById('milanaBackground')?.ariaPressed,document.querySelector('#back video')?.videoWidth])"));
                using(var shot=File.Create(testReport+".milana.png"))await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,shot);
                await view.ExecuteScriptAsync("document.querySelector('.sections [data-page=home]').click()");
                await Task.Delay(450);
                string sceneFit=@"(()=>{
                    const bounds=s=>document.querySelector(s).getBoundingClientRect();
                    const frame=bounds('#homeMirror'),caption=bounds('.home-scene-caption');
                    return frame.width>0 && frame.bottom<=caption.top+1 && Math.abs(frame.width/frame.height-16/9)<0.02 &&
                        ['.music-preview','.play'].every(s=>{
                            const box=bounds('#homeMirror '+s);
                            return box.width>0 && box.right<=frame.right+1 && box.bottom<=frame.bottom+1;
                        });
                })()";
                if(await view.ExecuteScriptAsync(sceneFit)!="true")throw new IOException("Перекрытие превью лобби и подписи");
                using(var shot=File.Create(testReport+".milana-home.png"))await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,shot);
                foreach(var zoom in new[]{1.25,1.5}){
                    Size=zoom==1.25?new Size(1024,680):new Size(900,580);view.ZoomFactor=zoom;
                    await Task.Delay(220);
                    foreach(string section in new[]{"home","themes","features","settings","items","heroes","portrait","sounds","widgets","labels","lobby","mods","mixer"}){
                        if(section=="mixer"&&!HeroArchive.Available)continue;
                        await view.ExecuteScriptAsync("document.querySelector('.sections [data-page="+section+"]').click()");
                        await Task.Delay(65);
                        if(section=="mods"){
                            await view.ExecuteScriptAsync("document.getElementById('modsFeaturesTab').click()");
                            await Task.Delay(100);
                            if(await view.ExecuteScriptAsync("Array.from(document.querySelectorAll('#modsFeatures .mf-row, #modsFeatures .mf-apply')).every(r=>r.clientWidth>0 && r.scrollWidth<=r.clientWidth+1)")!="true")
                                throw new IOException("Обрезаны элементы управления фишками при масштабе "+zoom);
                            await view.ExecuteScriptAsync("document.getElementById('modsPackagesTab').click()");
                        }
                        if(await view.ExecuteScriptAsync("document.documentElement.scrollWidth <= document.documentElement.clientWidth+1")!="true")
                            throw new IOException("Горизонтальная прокрутка: "+section+", "+zoom);
                    }
                    await view.ExecuteScriptAsync("document.querySelector('.sections [data-page=home]').click()");
                    await Task.Delay(140);
                    if(await view.ExecuteScriptAsync(sceneFit)!="true")throw new IOException("Превью лобби при масштабе "+zoom);
                    string suffix=zoom==1.25?"compact":"compact150";
                    using(var shot=File.Create(testReport+"."+suffix+".png"))await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,shot);
                }
                Size=new Size(1420,850);view.ZoomFactor=1;
                await view.ExecuteScriptAsync("document.getElementById('homeContinue').click(); document.getElementById('undo').click()");
                await Task.Delay(250);
                if(await view.ExecuteScriptAsync("!document.querySelector('#milanaBackground[aria-pressed=true]')")!="true")
                    throw new IOException("Отмена встроенного видео");
                foreach(var page in new[]{"settings","fonts","widgets","portrait","items","heroes","labels","sounds","features"}){
                    var shown=await view.ExecuteScriptAsync("(()=>{const b=document.querySelector('[data-page="+page+"]');if(!b)return false;b.click();return document.body.dataset.page==='"
                                                            +page+"';})()");
                    if(shown!="true")throw new IOException("Не открылась страница "+page);

                    await Task.Delay(200);
                    using(var shot=File.Create(testReport+"."+page+".png"))await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,shot);
                    if(page=="heroes"&&Environment.GetEnvironmentVariable("DOTA_STUDIO_REVIEW_WINDOW")=="1")
                        await Task.Delay(18000); // Leave the non-activating window available for a native capture.
                    if(page=="widgets"){
                        await view.ExecuteScriptAsync("document.getElementById('openMatchJournal').click()");
                        await Task.Delay(150);
                        using(var shot=File.Create(testReport+".journal-start.png"))await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,shot);
                    }

                }
                await view.ExecuteScriptAsync(@"window.chrome.webview.addEventListener('message',e=>{
                    if(e.data.type==='installStatus')window.testInstallState=e.data.state;
                    if(e.data.type==='fontStatus')window.testFontState=e.data.state;
                });window.chrome.webview.postMessage('statusInstall');window.chrome.webview.postMessage('fontStatus')");
                for(int i=0;i<100;i++){
                    await Task.Delay(80);
                    if(await view.ExecuteScriptAsync("!!(window.testInstallState&&window.testFontState)")=="true")break;
                }
                if(await view.ExecuteScriptAsync("['available','occupied','installed','unknown','running'].includes(window.testInstallState)")!="true")
                    throw new IOException("Нет состояния установки");
                if(await view.ExecuteScriptAsync("['available','external','installed','changed','unknown','running'].includes(window.testFontState)")!="true")
                    throw new IOException("Нет состояния каталога шрифтов");
                await view.ExecuteScriptAsync(@"(async()=>{try{
                  const q=s=>document.querySelector(s);
                  if(document.body.dataset.page!=='features')throw Error('First screen');
                  q('[data-page=sounds]').click();
                  q('[data-event=announcer_kill_rampage_01]').click();q('#femaleVoice').click();
                  for(let i=0;i<80&&q('#femaleVoice').disabled;i++)await new Promise(ok=>setTimeout(ok,50));
                  if(!q('#soundFileName').textContent.includes('Женская озвучка · Rampage')||q('#soundPlay').disabled)throw Error('Rampage preset failed');
                  q('#femaleVoicePack').click();
                  for(let i=0;i<200&&q('#femaleVoicePack').disabled;i++)await new Promise(ok=>setTimeout(ok,50));
                  const packButtons=[...document.querySelectorAll('#soundEventList [data-event^=announcer_]')];
                  if(packButtons.length!==14||packButtons.some(b=>!b.querySelector('small')))throw Error('Incomplete announcer pack');
                  for(const button of packButtons){
                    q('[data-event='+button.dataset.event+']').click();q('#soundReset').click();
                    while(q('#femaleVoicePack').disabled)await new Promise(ok=>setTimeout(ok,20));
                  }

                  q('[data-page=lobby]').click();
                  if(q('#editMode').getAttribute('aria-pressed')!=='true'||q('.card').disabled)throw Error('Lobby should open in the editor');
                  q('.card').click();
                  if(q('#editMode').getAttribute('aria-pressed')!=='true'||q('.inspect').hidden||!q('#props').textContent.includes('Trove of Terror'))throw Error('Card was not interactive');
                  const music=q('#board [data-layer=music]');music.click();
                  const changed=()=>new Promise(ok=>document.addEventListener('studio-music-change',ok,{once:true}));
                  let ack=changed();[...q('#props').querySelectorAll('button')].find(b=>b.textContent==='Убрать из лобби').click();await ack;
                  if(!music.hidden)throw Error('Disabled music remains on canvas');
                  q('#lobbyEditWidgets').click();q('#weAddType').value='music';q('#weAddType').dispatchEvent(new Event('change'));
                  if(q('#musicSourceTile').hidden || q('#weAdd').disabled)throw Error('Missing music settings');
                  const dock=q('#lobbyWidgetDock').getBoundingClientRect(),board=q('#board').getBoundingClientRect();
                  if(board.right>dock.left+1 && board.bottom>dock.top+1)throw Error('Dock overlaps canvas');
                  ack=changed();q('#weAdd').click();await ack;
                  if(music.hidden || !q('#weAdd').disabled)throw Error('Music add failed');
                  q('#lobbyWidgetDock .lobby-widgets-head button').click();music.click();
                  const left=music.style.left;
                  music.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',shiftKey:true,bubbles:true}));
                  if(left===music.style.left)throw Error('Music widget did not move');
                  [...q('#props').querySelectorAll('button')].find(b=>b.textContent.includes('из настроек')).click();
                  if(left!==music.style.left)throw Error('Music widget reset failed');
                  q('#viewMode').click();
                  if(!q('#board .native-bar .skin-stock')?.naturalWidth || q('#board .mini').textContent!=='Мини-профиль')throw Error('Stock lobby');
                  const bar=q('#board .native-bar');
                  if(Math.abs(bar.clientHeight/bar.clientWidth-76/1919)>.002)throw Error('Navigation proportions');
                  q('[data-page=features]').click();q('#acceptEnabled').checked=false;q('#acceptEnabled').click();
                  q('[data-page=lobby]').click();q('#lobbyEditWidgets').click();
                  q('#weAddType').value='utcClock';q('#weAddType').dispatchEvent(new Event('change'));q('#weAdd').click();
                  const dockWidth=q('#lobbyWidgetDock').clientWidth, inspectorWidth=q('#weTitle').closest('.we-inspector').getBoundingClientRect().width;
                  if(inspectorWidth<dockWidth*.75)throw Error('Widget inspector collapsed');
                  if(!q('#weOverlay [data-widget-key=utcClock]')||!q('#weAdd').disabled)throw Error('Widget add failed');
                  q('#weUndo').click();if(q('#weOverlay [data-widget-key=utcClock]'))throw Error('Widget undo failed');
                  q('#lobbyWidgetDock .lobby-widgets-head button').click();q('[data-page=features]').click();
                  q('#englishEnabled').checked=false;q('#englishEnabled').click();q('[data-page=widgets]').click();q('#openGameWidgets').click();q('[data-catalog-key=clock]').click();q('#widget-clock').checked=false;q('#widget-clock').click();
                  q('[data-page=fonts]').click();q('[data-font=monocraft]').click();
                  if(!q('#fontDownload').href.endsWith('/monocraft/dota-font.zip'))throw Error('Font download');
                  q('[data-page=lobby]').click();
                  q('#editMode').click();q('[data-layer=carnival]').click();
                  [...q('#props').querySelectorAll('button')].find(b=>b.textContent==='По центру').click();
                  const x=+q('#x').value,y=+q('#y').value;
                  if(Math.abs(x-795)>1||Math.abs(y-(1080-484)/2)>1)throw Error('Unexpected center '+x+','+y);
                  const nativeUrl=URL.createObjectURL.bind(URL);
                  URL.createObjectURL=blob=>{
                    if(blob.type==='application/zip'){
                      const reader=new FileReader();reader.onload=()=>window.testArchive=reader.result.split(',')[1];reader.readAsDataURL(blob);
                    }
                    return nativeUrl(blob);
                  };
                  HTMLAnchorElement.prototype.click=function(){};
                  await q('#export').onclick();
                  if(q('#status').textContent!=='Архив подготовлен')throw Error(q('#status').textContent);
                  q('#undo').click();q('#viewMode').click();
                  if(!q('#board .card').disabled||!q('.inspect').hidden)throw Error('Mode switch');
                }catch(e){window.testFailure=e.message}})()");
                string archive="null";
                for(int i=0;i<100;i++){await Task.Delay(100);archive=await view.ExecuteScriptAsync("window.testArchive||null");if(archive!="null")break;}
                if(archive=="null")throw new IOException("Проверка сцены и экспорта: "+await view.ExecuteScriptAsync("window.testFailure"));
                File.WriteAllBytes(testReport+".zip",Convert.FromBase64String(archive.Trim('"')));
                using(var screenshot=File.Create(testReport+".png"))await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,screenshot);
                MenuPack.Verify(testReport+".zip");
                FontPack.Verify(testReport);
                await VerifyJournal();
                if(Environment.GetEnvironmentVariable("PLAYSIN_TEST_GRIDSTUDIO")=="1"){
                    await view.ExecuteScriptAsync(@"(async()=>{
                       try{
                         const q=s=>document.querySelector(s);
                         q('[data-page=lobby]').click();
                         q('#layers button').click();
                         [...q('#props').querySelectorAll('button')].find(b=>b.textContent.includes('Вставить ссылку')).click();
                         q('#gridUrl').value='270';
                         await q('#gridImport').onsubmit({preventDefault(){}});
                         if(q('#gridDialog').open)throw Error(q('#gridMessage').textContent);
                         const video=q('#back video');
                         if(!video.src.startsWith('blob:'))throw Error('Нет видео в сцене');
                         if(!video.videoWidth)await new Promise((ok,fail)=>{video.onloadedmetadata=ok;video.onerror=fail});
                         await q('#sceneRules').onclick();
                         q('#gridBatch').value='270, 233, 270';
                         await q('#gridBatchAdd').onclick();
                         const names=[...q('#backgroundList').querySelectorAll('label')].filter(label=>label.querySelector('input').checked).map(label=>label.textContent);
                         if(names.length!==2||!names[0].includes('GridStudio 270')||!names[1].includes('GridStudio 233'))throw Error(q('#gridBatchStatus').textContent);
                         const key=q('#pickerKey'),hidden=q('#pickerHidden');
                         if(key.value!=='F8'||hidden.checked)throw Error('Начальные настройки кнопки «Фон»');
                         key.value='F9';await key.onchange();
                         hidden.checked=true;await hidden.onchange();
                         q('#sceneRulesDialog').close();await new Promise(ok=>setTimeout(ok,100));
                         const picker=q('#board .picker-preview');
                         if(picker.hidden)throw Error('Picker missing from editor');
                         picker.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',shiftKey:true,bubbles:true}));
                         if(Math.abs(parseFloat(picker.style.left)*19.2-918)>1)throw Error('Picker position');
                         q('#board [data-panel-skin=nav]').click();q('#navTextOnly').click();
                         q('#board [data-layer=profile]').click();q('#flatSearch').click();if(!q('#board').classList.contains('flat-search'))throw Error('Плоский поиск');q('#profileClear').click();
                         if(!q('#board').classList.contains('clear-social'))throw Error('Profile background');
                         q('#board [data-panel-skin=play]').click();q('#playTextOnly').click();
                         if(!q('#board .play').classList.contains('skin-custom'))throw Error('Play text only');
                         const compact=q('#compactRankedLobbySwitch');compact.checked=true;await compact.onchange();
                         if(!q('#compactRankedEnabled').checked)throw Error('Панель «Играть» не включена в сборке');

                         q('#lobbyEditWidgets').click();q('#weAddType').value='lastRanked';q('#weAddType').dispatchEvent(new Event('change'));q('#weAdd').click();
                         q('#lobbyWidgetDock .lobby-widgets-head button').click();await new Promise(ok=>setTimeout(ok,80));
                         const widget=q('#lobbyWidgets [data-widget-key=lastRanked]');widget.click();
                         const size=q('#props select');size.value='0.4';size.dispatchEvent(new Event('change'));
                         if(q('#weSize').value!=='0.4')throw Error('Widget scale');
                         let packed;
                         const click=HTMLAnchorElement.prototype.click;
                         HTMLAnchorElement.prototype.click=function(){if(this.download&&this.href.startsWith('blob:'))packed=fetch(this.href).then(r=>r.arrayBuffer());else click.call(this)};
                         try{await q('#export').onclick()}finally{HTMLAnchorElement.prototype.click=click}
                         if(!packed)throw Error('Нет игрового ZIP: '+q('#status').textContent);
                         const archive=new TextDecoder('latin1').decode(await packed);
                         if(!archive.includes('""pickerKey"":""F9""')||!archive.includes('""pickerHidden"":true'))throw Error('Настройки кнопки не попали в игровой ZIP');
                         if(!archive.includes('#TopBarHome #SimpleDotaLogo{opacity:1;')||!archive.includes('padding-top:0px;')||!archive.includes('PlaysinPageContent')||!archive.includes('TextEntry:focus{border-bottom:1px solid #a8b7be;}')||!archive.includes('#FriendMenu .LeftRailContain')||!archive.includes('#MiniShowcase .ShowcaseData'))throw Error('Нет стилей прозрачности в ZIP');
                         if(!archive.includes('playsin_ranked_panel')||!archive.includes('PlaysinRankedSettings'))throw Error('В ZIP отсутствует оформление панели «Играть»');
                         if(!archive.includes('margin-right:898px')||!archive.includes('background-color:transparent;box-shadow:none;border-color:transparent;'))
                           throw Error('В игровом ZIP нет позиции кнопки или прозрачного фона');
                         window.gridQA=video.videoWidth+'x'+video.videoHeight+' '+video.duration;
                       }catch(e){window.gridQA='ERROR '+e.message}
                    })()");
                    string grid="null";
                    for(int i=0;i<500 && grid=="null";i++){await Task.Delay(200);grid=await view.ExecuteScriptAsync("window.gridQA||null");}
                    File.WriteAllText(testReport+".grid.txt",grid);
                    if(!Regex.IsMatch(grid,@"[1-9]\d*x[1-9]\d*"))throw new IOException("Импорт фона: "+grid);
                }

                await view.ExecuteScriptAsync("window.chrome.webview.postMessage('tray')");
                for(int i=0;i<30&&Visible;i++)await Task.Delay(50);
                if(Visible)throw new IOException("Окно осталось видимым");
                OpenWindow();
                if(!Visible)throw new IOException("Окно не восстановилось");
                var exitTimer=new System.Windows.Forms.Timer{Interval=2500};
                exitTimer.Tick+=(s,e)=>{
                    exitTimer.Stop();
                    Environment.ExitCode=1;File.WriteAllText(testReport,"Команда выхода не получена");ExitStudio();
                };
                FormClosed+=(s,e)=>{
                    exitTimer.Dispose();
                    if(Environment.ExitCode==0)File.WriteAllText(testReport,"font install, switch, backup, restore, conflict, manual match, MMR, filter, idempotent import, persisted settings and journal after reload, navigation, settings, fonts, widgets, search, accept, theme preview, hero icons, sounds, install status, install, reinstall, rollback, occupied slot, scene, properties, undo, export, tray, restore window, exit: OK");
                };
                exitTimer.Start();
                await view.ExecuteScriptAsync("window.chrome.webview.postMessage('exit')");

            }
        }catch(Exception ex){if(testReport!=null)File.WriteAllText(testReport,ex.ToString());else MessageBox.Show(this,ex.Message,"Не удалось открыть Playsin Studio");Environment.ExitCode=1;exiting=true;Close();}
    }
    void ExitStudio(){exiting=true;updateLifetime.Cancel();Close();}
    void OpenWindow(){if(testReport==null)ShowInTaskbar=true;Show();if(WindowState==FormWindowState.Minimized)WindowState=FormWindowState.Normal;if(testReport==null)Activate();}
    static void OpenUrl(string url){Process.Start(new ProcessStartInfo(url){UseShellExecute=true});}
    void UpdateProgress(string title,bool busy){
        updates.Text=title;
        if(!IsDisposed&&view.CoreWebView2!=null)
            view.CoreWebView2.PostWebMessageAsJson(new JavaScriptSerializer().Serialize(new{type="updateProgress",title,busy}));
    }
    async Task CheckUpdate(){
        if(LocalEdition){MessageBox.Show(this,"Это отдельная локальная сборка. Обновления стандартной версии устанавливаются отдельно.",WindowTitle);return;}
        if(!updates.Enabled)return;
        updates.Enabled=false;UpdateProgress("Проверяем обновления…",true);
        try{
            using(var client=new HttpClient{Timeout=TimeSpan.FromSeconds(30)})
            using(var deadline=CancellationTokenSource.CreateLinkedTokenSource(updateLifetime.Token)){
                client.DefaultRequestHeaders.UserAgent.ParseAdd("PlaysinStudio/"+Current);
                var release=await StudioUpdates.Latest(client);
                if(exiting)return;
                if(release.Version<=Current){MessageBox.Show("У вас версия "+Current+". Более свежего официального релиза пока нет.","Playsin Studio");return;}
                var asset=release.WindowsPackage();
                string prompt="Скачать Studio "+release.Version+" ("+Math.Ceiling(asset.size/1048576d)+" МБ) и открыть её с вашим проектом?";
                if(MessageBox.Show(prompt,"Обновить Playsin Studio",MessageBoxButtons.YesNo,MessageBoxIcon.Question)!=DialogResult.Yes)return;
                UpdateProgress("Загрузка обновления…",true);
                var progress=new Progress<int>(p=>{if(!exiting&&!updates.Enabled)UpdateProgress("Обновление Studio · "+p+"%",true);});
                deadline.CancelAfter(TimeSpan.FromMinutes(8));
                string exe=await StudioUpdates.Download(client,release,data,progress,deadline.Token);
                if(exiting)return;
                StudioUpdates.Launch(exe,"--after-update "+Process.GetCurrentProcess().Id);
                ExitStudio();
            }
        }catch(Exception e){
            if(!exiting)MessageBox.Show("Обновление не установлено. "+e.Message,"Обновления Playsin Studio");
        }finally{if(!exiting){UpdateProgress("Проверить обновления",false);updates.Enabled=true;}}
    }
    async Task SendFontStatus(){
        int request=++fontStatusRequest;
        var state=await Task.Run(()=>FontPack.Status(data));
        if(request==fontStatusRequest&&!IsDisposed&&!Disposing&&view.CoreWebView2!=null)
            view.CoreWebView2.PostWebMessageAsJson(new JavaScriptSerializer().Serialize(state));
    }
    async Task RunFontAction(string key){
        try{FontPack.Apply(this,data,key);}catch(Exception e){MessageBox.Show(this,e.Message,"Шрифты Playsin Studio");}
        await SendFontStatus();
    }
    async Task SendInstallStatus(){
        int request=++statusRequest;
        var state=await Task.Run(()=>MenuPack.Describe(data));
        if(request==statusRequest&&!IsDisposed&&!Disposing&&view.CoreWebView2!=null)
            view.CoreWebView2.PostWebMessageAsJson(new JavaScriptSerializer().Serialize(state));
    }
    async void RunFileAction(bool remove){
        if(remove){await RunProjectRestore(false);return;}
        try{MenuPack.Apply(this,data,false);}
        catch(Exception e){MessageBox.Show(this,e.Message,"Оформление меню");}
        await SendInstallStatus();
    }
    bool restoringProject;
    async Task RunProjectRestore(bool backup){
        if(restoringProject)return;
        restoringProject=true;
        string message;
        try{message=backup?MenuPack.RestoreBackup(this,data):ProjectRemoval.Show(this,data);}
        catch(Exception e){message=e.Message;}
        finally{restoringProject=false;}
        if(view.CoreWebView2!=null)view.CoreWebView2.PostWebMessageAsJson(new JavaScriptSerializer().Serialize(new {type="projectRollback",message=message}));
        if(!Visible)tray.ShowBalloonTip(4000,"Playsin Studio",message,ToolTipIcon.Info);
        await SendInstallStatus();await SendFontStatus();
    }
    protected override void Dispose(bool disposing){if(disposing){if(music!=null)music.Dispose();if(itemDownloads!=null)itemDownloads.Dispose();tray.Visible=false;tray.Dispose();}base.Dispose(disposing);}
}

internal sealed class StudioMenuRenderer : ToolStripRenderer {
    internal static readonly Color Surface=Color.FromArgb(23,25,29);
    internal static readonly Color Ink=Color.FromArgb(239,240,242);
    static readonly Color Hover=Color.FromArgb(48,52,59);
    static readonly Color Pressed=Color.FromArgb(63,67,74);
    static readonly Color Edge=Color.FromArgb(69,73,81);
    static readonly Color Muted=Color.FromArgb(149,153,161);

    internal void Apply(ToolStrip strip){
        if(SystemInformation.HighContrast){
            strip.RenderMode=ToolStripRenderMode.System;
            strip.BackColor=SystemColors.Menu;
            strip.ForeColor=SystemColors.MenuText;
            return;
        }
        strip.Renderer=this;
        strip.BackColor=Surface;
        strip.ForeColor=Ink;
        if(strip is ToolStripDropDown){
            strip.Padding=new Padding(4);
            foreach(ToolStripItem item in strip.Items)
                item.Padding=new Padding(8,5,12,5);
        }
    }
    protected override void OnRenderToolStripBackground(ToolStripRenderEventArgs e){
        e.Graphics.Clear(Surface);
    }
    protected override void OnRenderToolStripBorder(ToolStripRenderEventArgs e){
        if(!(e.ToolStrip is ToolStripDropDown))return;
        using(var pen=new Pen(Edge))
            e.Graphics.DrawRectangle(pen,0,0,e.ToolStrip.Width-1,e.ToolStrip.Height-1);
    }
    protected override void OnRenderMenuItemBackground(ToolStripItemRenderEventArgs e){
        if(!e.Item.Enabled||(!e.Item.Selected&&!e.Item.Pressed))return;
        using(var brush=new SolidBrush(e.Item.Pressed?Pressed:Hover))
            e.Graphics.FillRectangle(brush,new Rectangle(Point.Empty,e.Item.Size));
    }
    protected override void OnRenderItemText(ToolStripItemTextRenderEventArgs e){
        e.TextColor=e.Item.Enabled?Ink:Muted;
        base.OnRenderItemText(e);
    }
    protected override void OnRenderArrow(ToolStripArrowRenderEventArgs e){
        e.ArrowColor=e.Item.Enabled?Ink:Muted;
        base.OnRenderArrow(e);
    }
}

internal static partial class MenuPack {
    static string Hash(string path){using(var sha=SHA256.Create())using(var f=File.OpenRead(path))return BitConverter.ToString(sha.ComputeHash(f)).Replace("-","");}
    internal static bool SkipSteamDiscoveryForTests;
    static string SteamGame() {
        if(SkipSteamDiscoveryForTests)return null;
        var root=Registry.GetValue(@"HKEY_CURRENT_USER\Software\Valve\Steam","SteamPath",null) as string;
        if(root!=null){
            var libs=new System.Collections.Generic.List<string>{root};
            var cfg=Path.Combine(root,"steamapps","libraryfolders.vdf");
            if(File.Exists(cfg))foreach(Match match in Regex.Matches(File.ReadAllText(cfg),"\"path\"\\s+\"([^\"]+)\""))libs.Add(match.Groups[1].Value.Replace(@"\\",@"\"));
            foreach(var lib in libs){var dir=Path.Combine(lib,"steamapps","common","dota 2 beta");if(Valid(dir))return dir;}
        }
        return null;
    }
    internal static string KnownGame(string data){
        string marker=Path.Combine(data,"menu-owned.txt");
        if(File.Exists(marker)){
            string dest=File.ReadLines(marker).FirstOrDefault();
            if(!String.IsNullOrWhiteSpace(dest)&&Path.IsPathRooted(dest)){
                var parent=new FileInfo(dest).Directory;
                if(parent!=null&&parent.Parent!=null&&parent.Parent.Parent!=null){
                    string game=parent.Parent.Parent.FullName;
                    if(Valid(game)&&String.Equals(dest,Slot(game),StringComparison.OrdinalIgnoreCase))return game;
                }
            }
        }
        string saved=Path.Combine(data,"game-folder.txt");
        if(File.Exists(saved)){
            string game=File.ReadAllText(saved).Trim();
            if(Path.IsPathRooted(game)&&Valid(game))return game;
        }
        return SteamGame();
    }
    internal static string Slot(string game){return Path.Combine(game,"game","dota_russian","pak02_dir.vpk");}
    internal static string FindGame(IWin32Window owner,string data){
        string game=KnownGame(data);
        if(game!=null)return game;
        using(var pick=new FolderBrowserDialog{Description="Выберите папку dota 2 beta",ShowNewFolderButton=false}){
            if(pick.ShowDialog(owner)!=DialogResult.OK)return null;
            if(!Valid(pick.SelectedPath))throw new IOException("В выбранной папке нет базового пакета Dota 2 или каталога game/dota_russian.");
            MenuBackup.WriteAtomic(Path.Combine(data,"game-folder.txt"),new[]{pick.SelectedPath});
            return pick.SelectedPath;
        }
    }
    internal static bool Valid(string dir){return File.Exists(Path.Combine(dir,"game","dota","pak01_dir.vpk"))&&Directory.Exists(Path.Combine(dir,"game","dota_russian"));}
    internal static string SlotState(string dest,string marker){
        if(InstalledModsManager.Disabled(dest))return "disabled";
        if(!File.Exists(dest))return "available";
        var owned=File.Exists(marker)?File.ReadAllLines(marker):new string[0];
        string current=Hash(dest);
        bool ours=owned.Length>=2 && String.Equals(owned[0],dest,StringComparison.OrdinalIgnoreCase) && (owned[1]==current||(owned.Length>=3&&owned[2]==current));
        return ours?"installed":"occupied";
    }
    internal static object Describe(string data){
        string dir=null,slot="unknown",packageName=null;
        try{
            dir=KnownGame(data);
            if(dir!=null){
                var marker=Path.Combine(data,"menu-owned.txt");
                slot=SlotState(Slot(dir),marker);
                if(slot=="installed"){
                    var lines=File.ReadAllLines(marker);
                    if(lines.Length==4&&lines[3].StartsWith("zip:")&&Hash(Slot(dir))==lines[2])packageName=lines[3].Substring(4);
                }
            }
        }catch(Exception e){
            if(!(e is IOException||e is UnauthorizedAccessException||e is ArgumentException||e is NotSupportedException||e is System.Security.SecurityException))throw;
        }
        string state=Process.GetProcessesByName("dota2").Length>0?"running":slot;
        bool backup=false;try{backup=MenuBackup.Latest(Path.Combine(data,"menu-owned.txt"))!=null;}catch(IOException){}
        return new {type="installStatus",state=state,slot=slot,game=dir,packageName=packageName,hasBackup=backup};
    }
    static string OwnedOrFree(string dest,string marker){
        InstalledModsManager.RequireActiveSlot(dest);
        if(!File.Exists(dest))return null;
        string current=Hash(dest);
        string[] lines=File.Exists(marker)?File.ReadAllLines(marker):new string[0];
        if(lines.Length<2||!String.Equals(lines[0],dest,StringComparison.OrdinalIgnoreCase)||
           !lines.Skip(1).Take(2).Contains(current))
            throw new IOException("Слот pak02 занят другим или изменённым файлом. Его содержимое сохранено.");
        return current;
    }
    internal static FileStream LockSlot(string marker){
        try{return new FileStream(marker+".lock",FileMode.OpenOrCreate,FileAccess.ReadWrite,FileShare.None,1,FileOptions.DeleteOnClose);}
        catch(IOException e){throw new IOException("Слот уже изменяется в другом окне студии.",e);}
    }
    static void CheckOwner(string dest,string marker){
        InstalledModsManager.RequireActiveSlot(dest);
        if(SlotState(dest,marker)=="occupied")throw new IOException("Слот pak02 занят другим оформлением. Его файл сохранён.");
    }
    static void Remove(string dest,string marker){RemoveOwned(dest,marker,null);}
    internal static void RemoveOwned(string dest,string marker,Action checkGame){
        using(LockSlot(marker)){
            if(checkGame!=null)checkGame();
            string hash=OwnedOrFree(dest,marker);
            if(hash==null)throw new IOException("В слоте pak02 нет установленной сборки студии.");
            bool hadCounter=checkGame!=null && PackInspection.HasLegacyCounter(dest);
            MenuBackup.Retire(dest,marker,hash,()=>{if(checkGame!=null)checkGame();InstalledModsManager.RequireActiveSlot(dest);});
            File.Delete(marker);
            if(hadCounter)StopLegacyCounter("Пакет удалён. Резервная копия сохранена.");
        }
    }
    static string Assets{get{return Path.Combine(StudioInterface.Folder,"assets");}}
    internal static void RequireClosed(){
        var running=Process.GetProcessesByName("dota2");
        try{if(running.Length>0)throw new IOException("Закройте Dota 2 перед изменением оформления.");}
        finally{foreach(var process in running)process.Dispose();}
    }
    internal static void StopLegacyCounter(string result){
        try{LegacyCandy.Stop();}
        catch(Exception ex){throw new IOException(result+" Не удалось отключить старую службу счётчика. "+ex.Message,ex);}
    }
    static void Install(string zip,string dest,string marker,string assets){
        InstallChecked(zip,dest,marker,assets,Path.GetFileName(zip),false,null,null);
    }
    static bool InstallChecked(string zip,string dest,string marker,string assets,string label,bool itemsOnly,Func<string,bool> confirm,Action checkGame,Action<string> onInstalled=null){
        using(LockSlot(marker)){
        if(checkGame!=null)checkGame();
        string initialHash=OwnedOrFree(dest,marker);
        bool hadCounter=initialHash!=null && checkGame!=null && PackInspection.HasLegacyCounter(dest);
        string installedHash=null;
        PackInspection.WithValidatedEntry(zip,assets,itemsOnly,dest,(entry,warning)=>{
            if(checkGame!=null)checkGame();
            if(confirm!=null&&!confirm(warning))return;
            if(checkGame!=null)checkGame();
            string tmp=dest+"."+Guid.NewGuid().ToString("N")+".tmp";
            try{
                entry.ExtractToFile(tmp);
                installedHash=CommitMenu(tmp,dest,marker,initialHash,label,checkGame);
            }finally{if(File.Exists(tmp))File.Delete(tmp);}
        },marker);
        if(installedHash!=null && hadCounter)StopLegacyCounter("Пакет установлен.");
        if(installedHash!=null && onInstalled!=null)onInstalled(installedHash);
        return installedHash!=null;
        }
    }
    // Both ZIP installation and panel repair commit a staged file under the same slot lock.
    static string CommitMenu(string tmp,string dest,string marker,string initialHash,string label,Action checkGame){
        string next=Hash(tmp);
        if(checkGame!=null)checkGame();
        if(OwnedOrFree(dest,marker)!=initialHash)throw new IOException("Содержимое слота изменилось во время сборки.");
        string[] settled={dest,next,next,"zip:"+label};
        if(next!=initialHash){
            // On a free slot only an exclusive move may publish the file. A new foreign
            // destination is never replaced. A crash leaves either hash identifiable.
            MenuBackup.WriteAtomic(marker,new[]{dest,initialHash??next,next,"zip:"+label});
            string backup=null;
            if(initialHash!=null)backup=MenuBackup.Retire(dest,marker,initialHash,()=>{
                if(checkGame!=null)checkGame();
                InstalledModsManager.RequireActiveSlot(dest);
            });
            try{
                if(checkGame!=null)checkGame();
                InstalledModsManager.RequireActiveSlot(dest);
                File.Move(tmp,dest);
            }catch(Exception failure){
                if(backup!=null){
                    try{
                        if(checkGame!=null)checkGame();
                        MenuBackup.RecoverIfFree(backup,dest,initialHash);
                    }catch(Exception recovery){
                        throw new IOException("Оформление не установлено. "+recovery.Message+
                            " Закройте игру и выберите «Настройки → Dota 2 → Вернуть пакет из резервной копии…».",failure);
                    }
                }
                throw;
            }
        }
        MenuBackup.WriteAtomic(marker,settled);
        return next;
    }
    static bool ConfirmInstall(IWin32Window owner,string dir,string dest,bool itemsOnly,string warning){
        string effect=File.Exists(dest)?"Новый ZIP целиком заменит предыдущий пакет студии в слоте pak02.":"Сборка займёт свободный слот pak02.";
        string request=itemsOnly?"Применить выбранные иконки предметов?":"Применить оформление?";
        return MessageBox.Show(owner,request+"\n"+dir+"\n\n"+effect+(String.IsNullOrEmpty(warning)?"":"\n\n"+warning),"Playsin Studio",MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)==DialogResult.Yes;
    }
    internal static bool ApplyItems(IWin32Window owner,string data,string zip){
        RequireClosed();
        var dir=FindGame(owner,data);if(dir==null)return false;
        string dest=Slot(dir);
        return InstallChecked(zip,dest,Path.Combine(data,"menu-owned.txt"),Assets,"Иконки предметов",true,warning=>ConfirmInstall(owner,dir,dest,true,warning),RequireClosed);
    }
    internal static string ApplyProject(IWin32Window owner,string data,string zip){
        RequireClosed();
        string game=FindGame(owner,data);if(game==null)return null;
        string dest=Slot(game),installedHash=null;
        InstallChecked(zip,dest,Path.Combine(data,"menu-owned.txt"),Assets,"Текущий проект",false,
            warning=>(!File.Exists(dest)&&String.IsNullOrEmpty(warning))||ConfirmInstall(owner,game,dest,false,warning),RequireClosed,
            hash=>installedHash=hash);
        return installedHash;
    }
    internal static string RestoreBackup(IWin32Window owner,string data){
        RequireClosed();
        string marker=Path.Combine(data,"menu-owned.txt"),backup=MenuBackup.Latest(marker);
        if(backup==null)throw new IOException("Резервная копия пакета пока не создана.");
        // Pin the archive against external writes and renames across both its ownership
        // digest check and PackInspection's read-only validation/install callback.
        using(var held=new FileStream(backup,FileMode.Open,FileAccess.Read,FileShare.Read)){
        MenuBackup.Verify(backup);
        string dir=FindGame(owner,data);if(dir==null)return "Восстановление отменено.";
        string dest=Slot(dir);
        bool done=InstallChecked(backup,dest,marker,Assets,"Из резервной копии",false,
            warning=>MessageBox.Show(owner,"Вернуть сохранённую сборку в pak02?"+Environment.NewLine+dir+
                (File.Exists(dest)?Environment.NewLine+"Текущая сборка будет сохранена в резервной копии.":"")+(String.IsNullOrEmpty(warning)?"":"\n\n"+warning),
                "Playsin Studio",MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)==DialogResult.Yes,RequireClosed);
        return done?"Сборка восстановлена из резервной копии.":"Восстановление отменено.";
        }
    }
    internal static void Verify(string archive){
        var folder=Path.Combine(Path.GetDirectoryName(archive),Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(folder);
        var dest=Path.Combine(folder,"pak02_dir.vpk");var marker=Path.Combine(folder,"owner");
        if(SlotState(dest,marker)!="available")throw new IOException("Проверка свободного слота");
        Install(archive,dest,marker,Assets);
        if(SlotState(dest,marker)!="installed")throw new IOException("Проверка установленной сборки");
        Install(archive,dest,marker,Assets);Remove(dest,marker);
        if(File.Exists(dest)||File.Exists(marker))throw new IOException("Rollback failed");
        File.WriteAllText(dest,"foreign");
        if(SlotState(dest,marker)!="occupied")throw new IOException("Проверка занятого слота");
        try{Install(archive,dest,marker,Assets);}catch(IOException){if(File.ReadAllText(dest)=="foreign"){File.Delete(dest);MenuBackup.ClearFixture(marker);Directory.Delete(folder);return;}}
        throw new IOException("Foreign VPK guard failed");
    }
    public static void Apply(IWin32Window owner,string data,bool remove){
        RequireClosed();
        var dir=FindGame(owner,data);if(dir==null)return;
        var dest=Slot(dir);
        var marker=Path.Combine(data,"menu-owned.txt");
        CheckOwner(dest,marker);
        if(remove){
            if(!File.Exists(dest)){MessageBox.Show("В этой папке нет установленного пакета Playsin Studio.");return;}
            if(MessageBox.Show(owner,"Убрать весь игровой пакет Playsin Studio из слота pak02?","Playsin Studio",MessageBoxButtons.YesNo)!=DialogResult.Yes)return;
            RemoveOwned(dest,marker,RequireClosed);return;
        }
        using(var pick=new OpenFileDialog{Filter="Архив оформления (*.zip)|*.zip",Title="Выберите ZIP, собранный в редакторе"}) {
            if(pick.ShowDialog(owner)!=DialogResult.OK)return;
            if(!InstallChecked(pick.FileName,dest,marker,Assets,Path.GetFileName(pick.FileName),false,warning=>ConfirmInstall(owner,dir,dest,false,warning),RequireClosed))return;
            MessageBox.Show(owner,"Оформление установлено. Запустите Dota 2 из Steam.","Playsin Studio");
        }
    }
}




internal static class FontPack {
    const string Resource="game/dota/panorama/fonts/radiance-regular.otf";
    const string Missing="-";
    static readonly string[] Keys={"badscript","caveat","comfortaa","commissioner","exo2","jetbrainsmono","jura","literata","lora","manrope","monocraft","play","pressstart2p","ptsans","rubikglitch","rubikmonoone","russoone","unbounded","vollkorn"};

    // The transition is persisted before the game's single-file atomic swap. Either side
    // remains identifiable after an interrupted install, family switch, or restoration.
    sealed class Transition {
        public string game{get;set;}
        public string original{get;set;}
        public string beforeHash{get;set;}
        public string beforeKey{get;set;}
        public string afterHash{get;set;}
        public string afterKey{get;set;}
    }
    internal sealed class Info {
        public string type{get{return "fontStatus";}}
        public string state{get;set;}
        public string currentKey{get;set;}
    }
    static Info State(string state,string key=null){return new Info{state=state,currentKey=key};}
    static string Target(string game){return Path.Combine(game,Resource.Replace('/',Path.DirectorySeparatorChar));}
    static string Marker(string data){return Path.Combine(data,"font-owned.json");}
    static string Backup(string data,string hash){return Path.Combine(data,"font-original-"+hash+".bak");}
    static string Hash(string path){
        if(!File.Exists(path))return Missing;
        using(var h=SHA256.Create())using(var file=File.OpenRead(path))return BitConverter.ToString(h.ComputeHash(file)).Replace("-","");
    }
    static void ReplaceOrMove(string staged,string target){
        if(File.Exists(target))File.Replace(staged,target,null);else File.Move(staged,target);
    }
    static bool ValidHash(string value){return value==Missing||Regex.IsMatch(value??"", "^[0-9A-F]{64}$");}
    static Transition Load(string data){
        if(!File.Exists(Marker(data)))return null;
        var t=new JavaScriptSerializer().Deserialize<Transition>(File.ReadAllText(Marker(data)));
        if(t==null||!Path.IsPathRooted(t.game??"")||!ValidHash(t.original)||!ValidHash(t.beforeHash)||!ValidHash(t.afterHash)
           ||(t.beforeKey!=null&&!Keys.Contains(t.beforeKey))||(t.afterKey!=null&&!Keys.Contains(t.afterKey))
           ||(t.beforeKey==null&&t.beforeHash!=t.original)||(t.afterKey==null&&t.afterHash!=t.original))
            throw new InvalidDataException("Повреждена запись о предыдущей установке шрифта.");
        return t;
    }
    static void Save(string data,Transition t){
        var tmp=Marker(data)+"."+Guid.NewGuid().ToString("N")+".tmp";
        try{File.WriteAllText(tmp,new JavaScriptSerializer().Serialize(t));ReplaceOrMove(tmp,Marker(data));}
        finally{if(File.Exists(tmp))File.Delete(tmp);}
    }
    static Info Inspect(string data,string game,Transition t,string hash){
        if(t==null)return State(hash==Missing?"available":"external");
        if(!String.Equals(t.game,game,StringComparison.OrdinalIgnoreCase)||
          (t.original!=Missing&&Hash(Backup(data,t.original))!=t.original))return State("changed");
        string key;
        if(hash==t.afterHash)key=t.afterKey;
        else if(hash==t.beforeHash)key=t.beforeKey;
        else return State("changed");
        return key!=null?State("installed",key):State(hash==Missing?"available":"external");
    }
    static string Locate(string data,Transition t){
        return t==null?MenuPack.KnownGame(data):MenuPack.Valid(t.game)?t.game:null;
    }
    static bool Running(){
        var processes=Process.GetProcessesByName("dota2");
        try{return processes.Length>0;}finally{foreach(var p in processes)p.Dispose();}
    }
    internal static Info Status(string data){
        if(Running())return State("running");
        try{
            var t=Load(data);var game=Locate(data,t);
            if(game==null)return State(t==null?"unknown":"changed");
            return Inspect(data,game,t,Hash(Target(game)));
        }catch(InvalidDataException){return State("changed");}
        catch(IOException){return State("changed");}
        catch(UnauthorizedAccessException){return State("changed");}
        catch(ArgumentException){return State("changed");}
        catch(InvalidOperationException){return State("changed");}
        catch(System.Security.SecurityException){return State("unknown");}
    }
    static void Extract(string catalog,string key,string staged){
        if(!Keys.Contains(key))throw new InvalidDataException("Неизвестный шрифт каталога.");
        using(var zip=ZipFile.OpenRead(Path.Combine(catalog,key,"dota-font.zip"))){
            var entry=zip.Entries.SingleOrDefault(e=>e.FullName==Resource);
            if(entry==null||entry.Length<12||entry.Length>8*1024*1024)throw new InvalidDataException("Нет поддерживаемого шрифта Radiance.");
            entry.ExtractToFile(staged);
        }
        using(var stream=new BinaryReader(File.OpenRead(staged))){
            uint signature=stream.ReadUInt32();
            if(signature!=0x00000100&&signature!=0x4f54544f)throw new InvalidDataException("Неверный формат файла шрифта.");
        }
    }
    static void ProtectOriginal(string data,string dest,string hash){
        if(hash==Missing)return;
        string bak=Backup(data,hash);
        if(!File.Exists(bak)){
            string tmp=bak+"."+Guid.NewGuid().ToString("N")+".tmp";
            try{
                File.Copy(dest,tmp);
                if(Hash(tmp)!=hash)throw new IOException("Прежний шрифт изменился во время копирования.");
                File.Move(tmp,bak);
            }finally{if(File.Exists(tmp))File.Delete(tmp);}
        }
        if(Hash(bak)!=hash)throw new InvalidDataException("Контрольная сумма резервной копии не совпала.");
    }
    static void Change(string data,string game,string catalog,string key,string expected,bool requireClosed){
        string dest=Target(game),hash=Hash(dest);
        if(hash!=expected)throw new IOException("Шрифт изменился после открытия диалога. Повторите проверку.");
        var t=Load(data);
        var info=Inspect(data,game,t,hash);
        if(info.state=="changed"||(key==null&&info.state!="installed"))
            throw new IOException("Файл изменён или отсутствует проверенная копия. Изменения остановлены.");
        if(key!=null&&key==info.currentKey)return;
        if(requireClosed&&Running())throw new IOException("Закройте Dota 2 перед заменой шрифта.");
        if(File.Exists(dest)&&(File.GetAttributes(dest)&FileAttributes.ReparsePoint)!=0)
            throw new IOException("Файл шрифта является ссылкой. Выберите обычный файл.");
        string original=info.state=="installed"?t.original:hash;
        Directory.CreateDirectory(Path.GetDirectoryName(dest));
        string staged=dest+"."+Guid.NewGuid().ToString("N")+".tmp";
        try{
            if(key!=null){
                Extract(catalog,key,staged);
                if(info.state!="installed")ProtectOriginal(data,dest,original);
            }else if(original!=Missing){
                File.Copy(Backup(data,original),staged);
                if(Hash(staged)!=original)throw new InvalidDataException("Не удалось проверить восстановленный шрифт.");
            }
            string next=Hash(staged);
            if(Hash(dest)!=hash||(requireClosed&&Running()))throw new IOException("Состояние игры изменилось. Повторите операцию.");
            var transition=new Transition{game=game,original=original,beforeHash=hash,beforeKey=info.currentKey,afterHash=next,afterKey=key};
            Save(data,transition);
            if(next==Missing)File.Delete(dest);else ReplaceOrMove(staged,dest);
            if(Hash(dest)!=next)throw new IOException("Шрифт изменился после замены. Сохранена запись восстановления.");
            if(key==null){
                File.Delete(Marker(data));
                if(original!=Missing)File.Delete(Backup(data,original));
            }else{
                transition.beforeHash=next;transition.beforeKey=key;Save(data,transition);
            }
        }finally{if(File.Exists(staged))File.Delete(staged);}
    }
    internal static void Apply(IWin32Window owner,string data,string key){
        if(key!=null&&!Keys.Contains(key))throw new InvalidDataException("Неизвестный шрифт каталога.");
        if(Running())throw new IOException("Закройте Dota 2 перед изменением шрифта.");
        var t=Load(data);var game=Locate(data,t);
        if(t!=null&&game==null)throw new IOException("Папка прежней установки недоступна.");
        if(game==null)game=MenuPack.FindGame(owner,data);
        if(game==null)return;
        string expected=Hash(Target(game));var info=Inspect(data,game,t,expected);
        if(info.state=="changed")throw new IOException("Файл или резервная копия изменились. Операция остановлена.");
        if(key==null&&info.state!="installed")throw new IOException("Установленный студией шрифт не найден.");
        string prompt=key==null?"Восстановить прежний шрифт?":info.state=="external"?
            "Сохранить резервную копию существующего Radiance и установить выбранный шрифт?":"Установить выбранный шрифт в Dota 2?";
        if(MessageBox.Show(owner,prompt+"\n"+Target(game),"Шрифты Playsin Studio",MessageBoxButtons.YesNo,MessageBoxIcon.Question)!=DialogResult.Yes)return;
        Change(data,game,Path.Combine(StudioInterface.Folder,"fonts"),key,expected,true);
    }
    internal static void RestoreOwned(string data){
        MenuPack.RequireClosed();
        var t=Load(data);var game=Locate(data,t);
        if(t==null||game==null)throw new IOException("Установленный студией шрифт не найден.");
        string expected=Hash(Target(game));
        if(Inspect(data,game,t,expected).state!="installed")throw new IOException("Шрифт или его резервная копия изменились.");
        Change(data,game,null,null,expected,true);
    }
    internal static void Verify(string report){
        var temp=Path.Combine(Path.GetDirectoryName(report),"font-test-"+Guid.NewGuid().ToString("N"));
        var data=Path.Combine(temp,"profile");var game=Path.Combine(temp,"game-root");
        var catalog=Path.Combine(StudioInterface.Folder,"fonts");
        Directory.CreateDirectory(data);string dest=Target(game);Directory.CreateDirectory(Path.GetDirectoryName(dest));
        string sample=Path.Combine(temp,"font-sample.otf");
        foreach(var family in Keys){Extract(catalog,family,sample);File.Delete(sample);}
        File.WriteAllText(dest,"pre-existing font");string original=Hash(dest);
        Change(data,game,catalog,"play",original,false);string first=Hash(dest);
        Change(data,game,catalog,"jura",first,false);string second=Hash(dest);
        if(first==second||Inspect(data,game,Load(data),second).currentKey!="jura")throw new IOException("Смена шрифта");
        Change(data,game,catalog,null,second,false);
        if(Hash(dest)!=original||File.Exists(Marker(data)))throw new IOException("Восстановление прежнего шрифта");
        File.Delete(dest);Change(data,game,catalog,"play",Missing,false);Change(data,game,catalog,null,first,false);
        if(File.Exists(dest))throw new IOException("Откат свежей установки");
        Change(data,game,catalog,"jura",Missing,false);File.WriteAllText(dest,"changed externally");
        var foreign=Hash(dest);
        foreach(var key in new string[]{"play",null}){
            bool refused=false;
            try{Change(data,game,catalog,key,foreign,false);}catch(IOException){refused=true;}
            if(!refused||Hash(dest)!=foreign)throw new IOException("Защита изменённого шрифта");
        }
        File.Delete(dest);File.Delete(Marker(data));Directory.Delete(data);
        for(var dir=new DirectoryInfo(Path.GetDirectoryName(dest));dir!=null;dir=dir.Parent){
            Directory.Delete(dir.FullName);if(dir.FullName==temp)break;
        }
    }
}
