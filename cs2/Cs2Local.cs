using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

// CS2 bridge shared by the public editor and isolated development builds.
internal sealed partial class Studio {
    readonly JavaScriptSerializer csSerializer = new JavaScriptSerializer();
    string CsRoot {get{return Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"CS2");}}
    string CsData {get{return Path.Combine(data,"CS2");}}
    bool csBusy, csFull;
    FileInfo csImportSource;
    FormWindowState csPrevState;
    Rectangle csPrevious;

    void InitCs2(){
        string media=Path.Combine(CsData,"media");
        Directory.CreateDirectory(media);
        if(testReport!=null){
            var video=Path.Combine(LatestCfgPath(),"cs2_video.txt");
            Directory.CreateDirectory(Path.GetDirectoryName(VideoPath()));
            if(File.Exists(video))File.Copy(video,VideoPath(),true);
            File.WriteAllText(Path.Combine(data,"fake-cfg","cs2_machine_convars.vcfg"),
                "\"ui_mainmenu_bkgnd_movie_C2AEBB5E$13\" \"de_ancient\"\r\n");
        }
        if(!File.Exists(Path.Combine(CsRoot,"worker.py")))
            throw new IOException("Рядом с PlaysinStudio.exe нужна папка CS2 из архива Studio.");
        var web=view.CoreWebView2;
        web.SetVirtualHostNameToFolderMapping("cs2-studio.local",Path.Combine(CsRoot,"visual"),CoreWebView2HostResourceAccessKind.DenyCors);
        web.SetVirtualHostNameToFolderMapping("cs2-media.local",media,CoreWebView2HostResourceAccessKind.DenyCors);
        web.ContainsFullScreenElementChanged+=(s,e)=>{
            if(testReport!=null)return;
            if(web.ContainsFullScreenElement && !csFull){
                csFull=true;csPrevState=WindowState;csPrevious=WindowState==FormWindowState.Normal?Bounds:RestoreBounds;
                var screen=Screen.FromControl(this);
                WindowState=FormWindowState.Normal;
                FormBorderStyle=FormBorderStyle.None;
                Bounds=screen.Bounds;
            }else if(!web.ContainsFullScreenElement && csFull){
                csFull=false;
                FormBorderStyle=FormBorderStyle.Sizable;
                Bounds=csPrevious;WindowState=csPrevState;
            }
        };
    }

    void CsPost(int id, string kind, object value){
        if(!IsDisposed && !Disposing && view.CoreWebView2!=null)
            view.CoreWebView2.PostWebMessageAsJson(csSerializer.Serialize(new{type="cs2",id,kind,value}));
    }

    object CsWorker(int id,string action,string request){
        var json=new JavaScriptSerializer();
        var args="-I -B \""+Path.Combine(CsRoot,"worker.py")+"\" "+action+" \""+CsData+"\"";
        var start=new ProcessStartInfo(Path.Combine(CsRoot,"py","python.exe"),args){
            UseShellExecute=false,CreateNoWindow=true,WorkingDirectory=CsRoot,
            RedirectStandardInput=true,RedirectStandardOutput=true,RedirectStandardError=true,
            StandardOutputEncoding=Encoding.UTF8,StandardErrorEncoding=Encoding.UTF8
        };
        start.EnvironmentVariables["PLAYSIN_CS2_GAME"]=CsGameDirectory()??"";
        if(testReport!=null)start.EnvironmentVariables["PLAYSIN_CS2_PROFILE"]=Path.Combine(data,"fake-cfg");
        else {
            // Do not guess which Steam account should receive a change on shared computers.
            start.EnvironmentVariables.Remove("PLAYSIN_CS2_PROFILE");
            try{
                var users=Path.Combine(SteamDirectory(),"userdata");
                var folders=Directory.GetDirectories(users).Select(dir=>Path.Combine(dir,@"730\local\cfg"))
                    .Where(dir=>File.Exists(Path.Combine(dir,"cs2_machine_convars.vcfg"))).Take(2).ToArray();
                if(folders.Length==1)start.EnvironmentVariables["PLAYSIN_CS2_PROFILE"]=folders[0];
            }catch(IOException){}catch(UnauthorizedAccessException){}
        }
        using(var p=Process.Start(start)){
            var diagnostic=p.StandardError.ReadToEndAsync();
            var bytes=Encoding.UTF8.GetBytes(request);
            p.StandardInput.BaseStream.Write(bytes,0,bytes.Length);
            p.StandardInput.Close();
            object result=null;string error=null,line;
            while((line=p.StandardOutput.ReadLine())!=null){
                var message=json.Deserialize<Dictionary<string,object>>(line);
                string type=message["type"] as string;
                if(type=="result")result=message["value"];
                if(type=="error")error=message["message"] as string;
                if(type=="progress" && !IsDisposed && IsHandleCreated){
                    var progress=message;
                    try{BeginInvoke((Action)(()=>CsPost(id,"progress",progress)));}
                    catch(InvalidOperationException){}
                }
            }
            p.WaitForExit();
            if(error!=null)throw new IOException(error);
            if(p.ExitCode!=0 || result==null){
                Debug.WriteLine(diagnostic.Result);
                throw new IOException("Ошибка модуля CS2. Проверь файлы рядом с приложением.");
            }
            return result;
        }
    }

    // Only numeric settings from the installed game's own UI are accepted. No console scripts or binds.
    static readonly Dictionary<string,decimal[]> CsVars=BuildCsVars();
    static Dictionary<string,decimal[]> BuildCsVars(){
        var vars=new Dictionary<string,decimal[]>{
        {"cl_crosshairstyle",new decimal[]{0,9,1}},{"cl_crosshair_recoil",new decimal[]{0,1,1}},
        {"cl_crosshair_screen_height",new decimal[]{240,8640,1}},
        {"cl_crosshair_dynamic_spread_limit",new decimal[]{0,255,1}},
        {"cl_crosshair_dynamic_splitdist",new decimal[]{0,127,1}},
        {"cl_crosshair_dynamic_splitalpha_innermod",new decimal[]{0,1}},
        {"cl_crosshair_dynamic_splitalpha_outermod",new decimal[]{.3m,1}},
        {"cl_crosshair_dynamic_maxdist_splitratio",new decimal[]{0,1}},
        {"cl_crosshairoutline_r",new decimal[]{0,255,1}},{"cl_crosshairoutline_g",new decimal[]{0,255,1}},
        {"cl_crosshairoutline_b",new decimal[]{0,255,1}},{"cl_crosshairoutline_a",new decimal[]{0,255,1}},
        {"cl_crosshair_sniper_width",new decimal[]{1,6,1}},
        {"cl_ironsight_dot_scale",new decimal[]{.1m,2}},{"cl_ironsight_usecrosshaircolor",new decimal[]{0,1,1}},
        {"cl_radar_square_with_scoreboard",new decimal[]{0,1,1}},
        {"cl_radar_scale_alternate",new decimal[]{.25m,1}},{"cl_radar_scale_dynamic",new decimal[]{0,1,1}},
        {"cl_hud_radar_blur_background",new decimal[]{0,1,1}},{"cl_hud_radar_map_additive",new decimal[]{0,1,1}},
        {"fps_max",new decimal[]{0,1000,1}},{"fps_max_ui",new decimal[]{0,1000,1}},
        {"r_fullscreen_gamma",new decimal[]{1,4}},{"r_player_visibility_mode",new decimal[]{0,1,1}},
        {"cl_allow_animated_avatars",new decimal[]{0,1,1}},{"r_drawtracers_firstperson",new decimal[]{0,1,1}},
        {"sensitivity",new decimal[]{.1m,8}},{"zoom_sensitivity_ratio",new decimal[]{.1m,3}},
        {"viewmodel_fov",new decimal[]{54,68}},{"viewmodel_offset_x",new decimal[]{-2.5m,2.5m}},
        {"viewmodel_offset_y",new decimal[]{-2,2}},{"viewmodel_offset_z",new decimal[]{-2,2}},
        {"cl_grenadecrosshair_flash",new decimal[]{0,1,1}},{"cl_grenadecrosshair_explosive",new decimal[]{0,1,1}},
        {"cl_grenadecrosshair_smoke",new decimal[]{0,1,1}},{"cl_grenadecrosshair_fire",new decimal[]{0,1,1}},
        {"cl_grenadecrosshair_decoy",new decimal[]{0,1,1}},{"cl_grenadecrosshair_keepusercrosshair",new decimal[]{0,1,1}},
        {"cl_crosshair_length",new decimal[]{0,255,1}},{"cl_crosshair_thickness",new decimal[]{0,32,1}},
        {"cl_crosshair_gap",new decimal[]{-10,128,1}},{"cl_crosshairdot",new decimal[]{0,1,1}},
        {"cl_crosshair_t",new decimal[]{0,1,1}},{"cl_crosshair_drawoutline",new decimal[]{0,2,1}},
        {"cl_crosshaircolor_r",new decimal[]{0,255,1}},{"cl_crosshaircolor_g",new decimal[]{0,255,1}},
        {"cl_crosshaircolor_b",new decimal[]{0,255,1}},{"cl_crosshaircolor_a",new decimal[]{0,255,1}},
        {"cl_hud_color",new decimal[]{0,12,1}},{"hud_scaling",new decimal[]{.9m,1.1m}},
        {"cl_radar_scale",new decimal[]{.25m,1}},{"cl_hud_radar_scale",new decimal[]{.8m,1.3m}},
        {"cl_hud_radar_background_alpha",new decimal[]{0,1}},{"cl_radar_rotate",new decimal[]{0,1,1}},
        {"cl_radar_always_centered",new decimal[]{0,1,1}},{"cl_radar_square_always",new decimal[]{0,1,1}},
        {"cl_prefer_lefthanded",new decimal[]{0,1,1}},{"cl_showloadout",new decimal[]{0,1,1}},
        {"cl_hud_telemetry_frametime_show",new decimal[]{0,2,1}},{"cl_hud_telemetry_ping_show",new decimal[]{0,2,1}},
        {"cl_teamcounter_playercount_instead_of_avatars",new decimal[]{0,1,1}},
        {"cl_hud_telemetry_net_misdelivery_show",new decimal[]{0,2,1}},
        {"cl_hud_telemetry_net_detailed",new decimal[]{0,2,1}},
        {"snd_headphone_eq",new decimal[]{0,2,1}},
        {"snd_mute_losefocus",new decimal[]{0,1,1}},
        {"snd_steamaudio_enable_perspective_correction",new decimal[]{0,1,1}},
        {"snd_mute_mvp_music_live_players",new decimal[]{0,1,1}}
        };
        foreach(string name in new[]{"volume","snd_voipvolume","snd_musicvolume","snd_menumap_volume","snd_spatialize_lerp"})
            vars.Add(name,new decimal[]{0,1});
        foreach(string eq in new[]{"competitive","casual","arms_race","deathmatch"})
            vars.Add("snd_eq_"+eq,new decimal[]{-1,2,1});
        foreach(string mode in new[]{"","_casual","_armsrace","_deathmatch","_rush"})
            foreach(string cue in new[]{"menumusic","roundstart","roundaction","roundend","mvp","mapobjective","tensecondwarning","deathcamera"})
                vars.Add("snd_"+cue+"_volume"+mode,new decimal[]{0,1});
        return vars;
    }
    static bool ValidNumber(string key,decimal n){
        if((key=="fps_max"||key=="fps_max_ui") && n!=0 && n<64)return false;
        decimal[] limits;
        return CsVars.TryGetValue(key,out limits) && n>=limits[0] && n<=limits[1] &&
            (limits.Length==2 || decimal.Truncate(n)==n);
    }
    static string CsConfig(Dictionary<string,object> values){
        if(values.Count==0)throw new InvalidDataException("Выбери хотя бы одну настройку.");
        var lines=new List<string>();
        foreach(var pair in values){
            decimal n;
            if(!decimal.TryParse(Convert.ToString(pair.Value,CultureInfo.InvariantCulture),NumberStyles.AllowDecimalPoint|NumberStyles.AllowLeadingSign,
                CultureInfo.InvariantCulture,out n)||!ValidNumber(pair.Key,n))throw new InvalidDataException("Недопустимый параметр CFG.");
            lines.Add(pair.Key+" \""+n.ToString("0.######",CultureInfo.InvariantCulture)+"\"");
        }
        return string.Join("\r\n",lines)+"\r\n";
    }
    Dictionary<string,object> CsValues(out string selected){
        // All matching is local. Never return account IDs, paths, or unrelated console values.
        var result=new Dictionary<string,object>();
        selected="";
        var folder=LatestCfgPath();
        if(!string.IsNullOrEmpty(folder)){
                foreach(string file in new[]{"cs2_machine_convars.vcfg","cs2_user_convars_0_slot0.vcfg"}){
                    var path=Path.Combine(folder,file);
                    if(!File.Exists(path) || new FileInfo(path).Length>4000000)continue;
                    foreach(string line in File.ReadLines(path)){
                        var match=Regex.Match(line,@"^\s*""([a-zA-Z0-9_]+)(?:\$\d+)?""\s+""([a-zA-Z0-9_.-]+)""");
                        if(!match.Success)continue;
                        var key=match.Groups[1].Value;
                        var raw=match.Groups[2].Value;
                        if(Regex.IsMatch(key,@"^ui_mainmenu_bkgnd_movie(?:_[A-F0-9]+)?$"))selected=raw;
                        if(!CsVars.ContainsKey(key))continue;
                        decimal n;
                        if(raw=="true")raw="1";
                        if(raw=="false")raw="0";
                        if(decimal.TryParse(raw,NumberStyles.Float,CultureInfo.InvariantCulture,out n)&&ValidNumber(key,n))
                            result[key]=n;
                    }
                }
        }
        return result;
    }
    object CsReadSettings(){
        string selected;
        var result=CsValues(out selected);
        return new{values=result,background=selected};
    }

    async Task Cs2Receive(string body){
        int id=0;bool locked=false;
        try{
            if(body.Length>12000)throw new InvalidDataException("Слишком большой запрос.");
            var packet=csSerializer.Deserialize<Dictionary<string,object>>(body);
            id=Convert.ToInt32(packet["id"]);
            var command=(string)packet["command"];
            var value=packet["value"] as Dictionary<string,object>??new Dictionary<string,object>();
            if(command=="settings"){CsPost(id,"ok",await Task.Run(()=>CsReadSettings()));return;}
            if(command=="copies"){CsPost(id,"ok",await Task.Run(()=>CopyList()));return;}
            if(command=="copyCreate"){CsPost(id,"ok",await Task.Run(()=>CreateCopy()));return;}
            if(command=="copyRead"){CsPost(id,"ok",await Task.Run(()=>InspectCopy(value["key"] as string)));return;}
            if(command=="copyGraphics"){CsPost(id,"ok",RestoreCopyVideo(value));return;}
            if(command=="video"){CsPost(id,"ok",await Task.Run(()=>VideoStatus()));return;}
            if(command=="videoSave" || command=="videoUndo"){
                CsPost(id,"ok",ChangeVideo(command=="videoUndo",value));return;
            }
            if(command=="quick"){CsPost(id,"ok",InstallCsConfig(value));return;}
            if(command=="execCopy"){
                var cmd=value["cmd"] as string;
                if(cmd==null||!Regex.IsMatch(cmd,@"\Aexec playsin_[a-f0-9]{10}(_undo)?\z"))throw new InvalidDataException("Неизвестный CFG.");
                if(testReport==null)Clipboard.SetText(cmd);
                CsPost(id,"ok",true);return;
            }
            if(command=="cfg" || command=="copy"){
                string cfg=CsConfig(value);
                if(testReport!=null){
                    File.WriteAllText(testReport+".cfg",cfg,Encoding.ASCII);
                }else if(command=="copy"){
                    Clipboard.SetText(cfg.Trim().Replace("\r\n","; "));
                }else{
                    using(var d=new SaveFileDialog{Title="Сохранить настройки CS2",FileName="playsin.cfg",DefaultExt="cfg",
                              Filter="Конфигурация CS2 (*.cfg)|*.cfg",OverwritePrompt=true,AddExtension=true}){
                        if(d.ShowDialog(this)!=DialogResult.OK){CsPost(id,"ok",null);return;}
                        if(!string.Equals(Path.GetExtension(d.FileName),".cfg",StringComparison.OrdinalIgnoreCase))
                            throw new IOException("Выбери расширение .cfg");
                        File.WriteAllText(d.FileName,cfg,Encoding.ASCII);
                    }
                }
                CsPost(id,"ok",true);return;
            }
            if(!new[]{"status","audit","repairAssets","list","stockPreview","chooseMedia","previewMedia","cancelMedia","import","exportMovie","workshop","restore","stockScene"}.Contains(command))
                throw new InvalidDataException("Неизвестная команда CS2.");
            if(new[]{"chooseMedia","previewMedia","cancelMedia","import","exportMovie","workshop","stockScene","restore","repairAssets"}.Contains(command)){
                if(csBusy)throw new InvalidOperationException("Сначала дождись завершения текущей операции.");
                csBusy=locked=true;
            }
            if(command=="cancelMedia"){csImportSource=null;CsPost(id,"ok",true);return;}
            if(command=="chooseMedia"){
                csImportSource=null;
                if(testReport!=null)csImportSource=new FileInfo(Path.Combine(CsRoot,@"visual\Paris-Dust-Loop.webm"));
                else using(var dialog=new OpenFileDialog{Title="Выбери фон CS2",CheckFileExists=true,Multiselect=false,
                     Filter="Фон CS2|*.webm;*.mp4;*.gif;*.jpg;*.jpeg;*.png;*.webp|Видео|*.webm;*.mp4;*.gif|Изображения|*.png;*.jpg;*.jpeg;*.webp"}){
                    if(dialog.ShowDialog(this)!=DialogResult.OK){CsPost(id,"ok",null);return;}
                    csImportSource=new FileInfo(dialog.FileName);
                }
                csImportSource.Refresh();
                value=new Dictionary<string,object>{{"path",csImportSource.FullName}};
            }
            if(command=="previewMedia"||command=="import"){
                if(csImportSource==null||(testReport!=null&&command=="import"))throw new IOException("Сначала выбери файл фона.");
                var file=new FileInfo(csImportSource.FullName);
                if(!file.Exists||file.Length!=csImportSource.Length||file.LastWriteTimeUtc!=csImportSource.LastWriteTimeUtc)
                    throw new IOException("Файл изменился. Выбери его заново.");
                value=new Dictionary<string,object>{{"path",file.FullName},{"startMs",value["startMs"]}};
            }
            if(command=="repairAssets"){
                if(testReport!=null)throw new IOException("Запись в комплект приложения отключена в тестовом окне.");
                if(MessageBox.Show(this,"Вернуть отсутствующие и повреждённые изображения из комплекта Studio? Старые файлы останутся в папке восстановления Studio. Игра и личные фоны сохранятся.",
                    "Предпросмотр CS2",MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)!=DialogResult.Yes){
                    CsPost(id,"ok",null);return;
                }
            }
            if(command=="exportMovie"){
                if(testReport!=null)value["output"]=testReport+".mp4";
                else using(var dialog=new SaveFileDialog{Title="Сохранить видео без интерфейса",FileName="Playsin.mp4",
                         Filter="Видео MP4 (*.mp4)|*.mp4",OverwritePrompt=true,AddExtension=true}){
                    if(dialog.ShowDialog(this)!=DialogResult.OK){CsPost(id,"ok",null);return;}
                    if(!string.Equals(Path.GetExtension(dialog.FileName),".mp4",StringComparison.OrdinalIgnoreCase))
                        throw new IOException("Выбери расширение .mp4");
                    value["output"]=dialog.FileName;
                }
            }
            if(command=="workshop"){
                if(testReport!=null)throw new IOException("Запуск игры отключён в тестовом окне.");
                RequireClosed();
                if(!File.Exists(Path.Combine(SteamDirectory(),"steam.exe")))throw new IOException("Открой Steam и повтори запуск.");
            }
            if(command=="stockScene"){
                if(testReport!=null)throw new IOException("Настройки игры отключены в тестовом окне.");
                RequireClosed();
            }
            if(command=="restore"){
                if(testReport!=null)throw new InvalidOperationException("Замена файлов игры отключена в тестовом окне.");
                var text="Вернуть оригинальную сцену «Ancient · день»?\n\nТвои фоны и настройки останутся в Studio.";
                if(MessageBox.Show(this,text,"Фон CS2",MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)!=DialogResult.Yes){
                    CsPost(id,"ok",null);return;
                }
            }
            string request=csSerializer.Serialize(value);
            var result=await Task.Run(()=>CsWorker(id,command,request));
            if(command=="import")csImportSource=null;
            if(command=="workshop"){
                var report=result as Dictionary<string,object>;
                if(report==null || !object.Equals(report["addon"],"playsin_studio_lobby") || !object.Equals(report["ready"],true))
                    throw new IOException("Не удалось проверить аддон Studio.");
                RequireClosed();
                // Fixed launch arguments only. Never change the user's Steam launch options.
                using(var launcher=Process.Start(new ProcessStartInfo(Path.Combine(SteamDirectory(),"steam.exe"),
                    "-applaunch 730 -tools -addon playsin_studio_lobby"){UseShellExecute=false,WorkingDirectory=SteamDirectory()})){
                    if(launcher==null)throw new IOException("Не удалось запустить Workshop Tools через Steam.");
                }
            }
            CsPost(id,"ok",result);
        }catch(Exception e){CsPost(id,"error",e.Message);}
        finally{if(locked)csBusy=false;}
    }

    async Task CsWait(string expr){
        for(int i=0;i<180;i++){
            string result=await view.ExecuteScriptAsync("Boolean("+expr+")?'ready':document.querySelector('#startupStatus button')?'failed':'waiting'");
            if(result=="\"ready\"")return;
            if(result=="\"failed\"")break;
            await Task.Delay(150);
        }
        await CsCapture("failure");
        throw new IOException("Проверка CS2: "+expr+" / "+await view.ExecuteScriptAsync("[window.testStartupError,document.querySelector('#startupStatus')?.innerText,window.cs2TestReady,document.body.dataset.ready,document.body.dataset.page,document.querySelector('#feedback')?.textContent,document.querySelector('#cs2-root')?.shadowRoot?.querySelector('#stageTitle')?.textContent]"));
    }
    async Task CsCapture(string name){
        await Task.Delay(460);
        using(var output=File.Create(testReport+"."+name+".png"))
            await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,output);
    }
    async Task VerifySightPixels(string capture,string selector,int size){
        // A zero-size SVG can have valid path bounds but still paint nothing in WebView2.
        var expr="(()=>{const r=cs('"+selector+"').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2,innerWidth,innerHeight]})()";
        var location=csSerializer.Deserialize<double[]>(await view.ExecuteScriptAsync(expr));
        using(var image=new Bitmap(testReport+"."+capture+".png")){
            int x=(int)Math.Round(location[0]*image.Width/location[2]);
            int y=(int)Math.Round(location[1]*image.Height/location[3]);
            int left=image.Width,right=-1,top=image.Height,bottom=-1;
            int radius=size/2+3;
            for(int j=y-radius;j<=y+radius;j++)for(int i=x-radius;i<=x+radius;i++){
                var pixel=image.GetPixel(i,j);
                if(pixel.R<170||pixel.G<180||pixel.B>132)continue;
                left=Math.Min(i,left);right=Math.Max(i,right);
                top=Math.Min(j,top);bottom=Math.Max(j,bottom);
            }
            if(right-left+1!=size||bottom-top+1!=size)
                throw new IOException("Unexpected visible crosshair size in "+capture+" ("+selector+"). Expected "+size+", found "+(right-left+1)+" x "+(bottom-top+1));
        }
    }
    const string CsControlTests="window.pickCs=(id,v)=>{const a=cs(id);a.value=v;a.dispatchEvent(new Event('change',{bubbles:true}))};window.valCs=(id,v)=>{const a=cs(id);a.value=v;a.dispatchEvent(new Event('input',{bubbles:true}))};window.keyCs=(id,key)=>cs(id).dispatchEvent(new KeyboardEvent('keydown',{key,code:key,composed:true,bubbles:true,cancelable:true}));window.openCs=id=>cs(id).dispatchEvent(new PointerEvent('pointerdown',{button:0,bubbles:true,composed:true,cancelable:true}));";
    const string StudioTestSelectors="window.cs=s=>document.querySelector('#cs2-root').shadowRoot.querySelector(s)||document.querySelector('#cs2-preferences').shadowRoot.querySelector(s)||document.querySelector(s); window.hit=s=>cs(s).click();";
    const string StudioShellTests=@"window.askStudio=(text,hotkey=true)=>{
        if(hotkey)cs('#findTool').dispatchEvent(new KeyboardEvent('keydown',{key:'k',code:'KeyK',ctrlKey:true,bubbles:true,cancelable:true,composed:true}));
        else hit('#findTool');
        const q=cs('#toolQuery');q.value=text;q.dispatchEvent(new Event('input',{bubbles:true}));
    };
    window.shellFits=()=>{
        let rail=cs('.sections'),footer=[...rail.querySelectorAll('.rail-socials a,button[data-page=settings],#findTool')];
        return footer.length===5&&footer.every(b=>{
            const r=b.getBoundingClientRect();
            return r.width>0&&r.top>=0&&r.bottom<=innerHeight+1&&r.right<=rail.getBoundingClientRect().right+1;
        })&&rail.querySelectorAll('[aria-current=page]').length===1;
    };
    window.prefsFit=()=>shellFits()&&cs('#featurePage').scrollWidth<=cs('#featurePage').clientWidth+1&&
        [...document.querySelectorAll('.appCard,#dotaPrefs .settings-tile')].filter(el=>el.offsetWidth).every(el=>el.scrollWidth<=el.clientWidth+1);";
    async Task VerifyStudioSearch(){
        await view.ExecuteScriptAsync("cs('#feedback').hidden=true;hit('[data-section=lobby]');hit('#sourceTab');askStudio('радар')");
        await CsWait("cs('#toolFinder').open&&document.activeElement===cs('#toolQuery')&&cs('#toolResults .picked')?.textContent.includes('HUD и радар')&&cs('#toolResults').children.length>=2");
        await CsCapture("search");
        await view.ExecuteScriptAsync("keyCs('#toolQuery','ArrowDown')");
        await CsWait("cs('#toolQuery').getAttribute('aria-activedescendant')===cs('#toolResults .picked').id&&cs('#toolResults .picked').textContent.includes('Форма радара')");
        await view.ExecuteScriptAsync("keyCs('#toolQuery','Escape')");
        await CsWait("!cs('#toolFinder').open&&cs('[data-section=lobby]').hasAttribute('aria-current')");
        await view.ExecuteScriptAsync("askStudio('донк',false)");
        await CsWait("cs('#toolResults .picked')?.textContent.includes('donk')");
        await CsCapture("searchplayer");
        await view.ExecuteScriptAsync("keyCs('#toolQuery','Enter')");
        await CsWait("cs('[data-section=pros]').hasAttribute('aria-current') && cs('[data-pro=donk]')?.getAttribute('aria-pressed')==='true' && !cs('#toolFinder').open");
        await view.ExecuteScriptAsync("askStudio('мои темы');keyCs('#toolQuery','Enter')");
        await CsWait("document.body.dataset.studioGame==='dota' && document.body.dataset.page==='themes' && cs('#cs2-root').hidden && shellFits()");
        await view.ExecuteScriptAsync("askStudio('форма радара');keyCs('#toolQuery','Enter')");
        await CsWait("!cs('#cs2-root').hidden && cs('[data-section=hud]').hasAttribute('aria-current') && cs('#cs2-root').shadowRoot.activeElement?.id.startsWith('cl_radar_square')");
        await view.ExecuteScriptAsync("askStudio('история cfg');keyCs('#toolQuery','Enter')");
        await CsWait("cs('#cfgHistory').offsetWidth>0 && cs('[data-prefs-tab=cs2]').getAttribute('aria-pressed')==='true'");
        await view.ExecuteScriptAsync("hit('#backPrefs');hit('[data-section=lobby]');hit('#safety')");
        await CsWait("cs('#tryGuide').offsetWidth>0 && cs('#cs2-preferences').shadowRoot.activeElement?.id==='tryGuide'");
        await view.ExecuteScriptAsync("hit('#toDota');hit('.sections [data-page=home]');hit('#homeInstallation')");
        await CsWait("cs('#dotaPrefs').offsetWidth>0&&cs('#dotaPages').offsetWidth>0&&prefsFit()");
        await view.ExecuteScriptAsync("hit('.sections [data-page=home]')");
    }
    const string StudioLobbyTests=@"window.lobbyFits=()=>{
          const frame=cs('#visual').getBoundingClientRect(), near=(a,b)=>Math.abs(a-b)<.12;
          const placed=(s,x,y,w,h)=>{
            const el=cs(s),r=el.getBoundingClientRect();
            return el.hidden||(near(r.left-frame.left,frame.width*x/1920)&&near(r.top-frame.top,frame.height*y/1080)&&
                   near(r.width,frame.width*w/1920)&&near(r.height,frame.height*h/1080));
          };
          return near(frame.width/frame.height,16/9)&&
            placed('.chrome.top',0,0,1856,64)&&placed('#cardsLayer',16,78,256,986)&&
            placed('.chrome.friends',1856,0,64,1080)&&placed('.gameOptions',1784,1024,32,32)&&
            placed('#model',720,120,400,840)&&cs('.friends').querySelectorAll('.friendAvatar').length===11&&
            !cs('.missionTile')&&!cs('.passTile')&&!cs('.shopTile')&&
            [...cs('#visual').querySelectorAll('img.chrome,.chrome img')].every(i=>i.complete&&i.naturalWidth>0);
        };";
    // Exercise the same live layers at native size, independent of the test monitor and DPI.
    async Task CaptureMenu(string label){
        var dock=view.Dock;
        var size=view.Size;
        try{
            view.Dock=DockStyle.None;
            view.Size=new Size(1920,1080);
            await view.ExecuteScriptAsync("cs('#cs2-root').style.setProperty('inset','0');cs('#screen').style.cssText='position:fixed;inset:0;width:100vw;height:100vh;z-index:5000'");
            await CsWait("window.lobbyFits()&&Math.abs(cs('#visual').getBoundingClientRect().width-innerWidth)<1&&[.384,.665].every(x=>cs('#cs2-root').shadowRoot.elementFromPoint(innerWidth*x,innerHeight*.838)?.closest('#screen'))");
            await CsCapture(label);
            await view.ExecuteScriptAsync("cs('#screen').style.cssText='';cs('#cs2-root').style.removeProperty('inset')");
        }finally{
            view.Size=size;view.Dock=dock;
        }
        await Task.Delay(170);
    }

    async Task VerifyCs2(){
        await CsWait("window.cs2TestReady && document.body.dataset.ready==='true'");
        await view.ExecuteScriptAsync(StudioTestSelectors+StudioShellTests);
        await CsWait("cs('#video').videoWidth>0 && cs('#video').readyState>=2 && cs('#build').dataset.ready==='true'");
        await CsWait("cs('#video').currentTime>0 && cs('#video').readyState>=2");
        await CsWait("cs('#library').children.length===2&&cs('#count').textContent==='2'&&cs('#lobbyInfo').offsetHeight>0&&cs('#csPages').offsetHeight>0&&!document.querySelector('[data-section=check]')");
        await CsWait("document.querySelectorAll('.sections').length===1 && document.querySelectorAll('.rail-socials a').length===3 && cs('#findTool').offsetWidth>0");
        await CsWait("shellFits()");
        await CsWait("cs('#lobbyInfo').getBoundingClientRect().bottom<=innerHeight+1 && cs('#safety').getBoundingClientRect().bottom<=innerHeight+1");
        await view.ExecuteScriptAsync(StudioLobbyTests);
        await CsWait("lobbyFits() && cs('#cardsLayer').naturalWidth===256 && cs('.chrome.top').naturalWidth===1856 && cs('#model img').naturalHeight===840 && !cs('#build').disabled");
        await CsWait("cs('#movieQuality').value==='workshop' && cs('#lobbyInfo').textContent.includes('FACEIT')");
        await CsCapture("lobby");
        await CaptureMenu("paris-menu");
        await view.ExecuteScriptAsync("hit('.choice:first-child .favoriteMedia');hit('#onlyStars')");
        await CsWait("cs('#library').children.length===1 && cs('.favoriteMedia').getAttribute('aria-pressed')==='true'");
        await view.ExecuteScriptAsync("hit('#onlyStars');hit('.choice:first-child .favoriteMedia');hit('#import')");
        await CsWait("cs('#clipPicker').open && !cs('#clipAccept').disabled && cs('#clipMovie').readyState>=2 && cs('#clipMovie').videoWidth===480");
        await view.ExecuteScriptAsync("hit('#clipForward')");
        await CsWait("cs('#clipStart').value==='1000' && !cs('#clipAccept').disabled && cs('#clipMovie').readyState>=2");
        await CsCapture("clip");
        await view.ExecuteScriptAsync("hit('#clipCancel')");
        await CsWait("!cs('#clipPicker').open && !cs('#import').disabled && cs('#library').children.length===2 && cs('#saved').textContent.includes('в Studio')");
        await view.ExecuteScriptAsync("hit('#gameTab')");
        await CsWait("!cs('#gamePane').hidden && cs('#movieQuality').hidden && cs('#build').textContent.includes('сцену')");
        await CsWait("!cs('#stockMap').options.length || (cs('#stockImage').complete && cs('#stockImage').naturalWidth>0) || cs('#stockLabel').textContent.includes('нет снимка')");
        if(await view.ExecuteScriptAsync("!!cs('#stockMap').querySelector('[value=de_mirage]')")=="true"){
            await view.ExecuteScriptAsync("cs('#stockMap').value='de_mirage';cs('#stockMap').dispatchEvent(new Event('change'))");
            await CsWait("!cs('#stockImage').hidden && cs('#stockLabel').textContent.includes('Mirage') && cs('#stockImage').naturalWidth===1280");
        }
        await CsCapture("stock");
        await view.ExecuteScriptAsync("hit('#sourceTab');cs('#movieQuality').value='540';cs('#movieQuality').dispatchEvent(new Event('change'));if(cs('#build').textContent.includes('MP4'))hit('#build')");
        await CsWait("!cs('#build').disabled && cs('#feedback').textContent.includes('960×540')");
        await view.ExecuteScriptAsync("cs('#movieQuality').value='workshop';cs('#movieQuality').dispatchEvent(new Event('change'))");
        if(!File.Exists(testReport+".mp4"))throw new IOException("Нет тестового MP4");
        await view.ExecuteScriptAsync("cs('#feedback').hidden=true");
        await CsWait("!cs('[data-section=widgets]') && !cs('#widgetPanel') && cs('#removeBackground')?.hidden && !cs('#sources').hidden && cs('#safety').textContent.includes('мастерская') && cs('#movieQuality').value==='workshop' && (cs('#build').textContent.includes('мастерской')||cs('#build').textContent.includes('Как запустить'))");
        await view.ExecuteScriptAsync("hit('#frameTab');hit('#mirror');cs('#caption').value='Париж · 100% Playsin';cs('#caption').dispatchEvent(new Event('input',{bubbles:true}));cs('#zoom').value=115;cs('#zoom').dispatchEvent(new Event('input',{bubbles:true}))");
        await CsWait("cs('#previewCaption').textContent.includes('Париж')&&cs('#video').style.transform.includes('scale')&&cs('#mirror').checked");
        await CsCapture("framing");
        await view.ExecuteScriptAsync("hit('#resetFrame');hit('#sourceTab')");
        await CsWait("cs('#build').dataset.ready==='true' && !cs('#mirror').checked && !cs('#previewCaption').textContent");
        await view.ExecuteScriptAsync("hit('#play');hit('.choice:nth-child(2)')");
        await CsWait("cs('#video').readyState>=2 && cs('#video').currentSrc.includes('cs2-media.local') && cs('#video').currentTime>0 && cs('#video').videoWidth===1600");
        await CsWait("lobbyFits() && !cs('#build').disabled");
        await CsCapture("second");
        await CaptureMenu("pinterest-menu");
        await CsWait("cs('.choice:nth-child(2)').textContent.includes('Pinterest')&&!cs('#library').textContent.includes('Discord')");
        await view.ExecuteScriptAsync("hit('#undo');hit('#redo');hit('.choice:first-child')");
        await CsWait("cs('#video').readyState>=2 && cs('#video').currentSrc.includes('Paris-Dust-Loop') && cs('#build').dataset.ready==='true'");
        await view.ExecuteScriptAsync("hit('#agent')");
        await CsWait("!cs('#model').hidden && !cs('#cardsLayer').hidden && lobbyFits() && cs('#build').dataset.ready==='true'");
        await CsCapture("agent-cards");
        await CaptureMenu("agent-menu");
        await view.ExecuteScriptAsync("hit('#cards')");
        await CsWait("!cs('#model').hidden && cs('#cardsLayer').hidden && cs('#build').dataset.ready==='true'");
        await CsWait("lobbyFits()");
        await CsCapture("agent");
        await CaptureMenu("agent-only-menu");
        await view.ExecuteScriptAsync("hit('#agent');hit('#cards');hit('#colorsTab');cs('#light').value='9';cs('#light').dispatchEvent(new Event('input',{bubbles:true}))");
        await CsWait("cs('#light').value==='9' && cs('#build').dataset.ready==='true'");
        await CsCapture("colors");
        await view.ExecuteScriptAsync("hit('#resetColor');hit('#linear')");
        await CsWait("cs('#linear').checked && cs('#strength').value==='0' && cs('#build').dataset.ready==='true'");
        await CsCapture("linear");
        await view.ExecuteScriptAsync("hit('#agent')");
        await CsWait("cs('#linear').checked && cs('#agent').checked && cs('#build').dataset.ready==='true'");
        await view.ExecuteScriptAsync("hit('#agent');hit('#resetColor');hit('[data-section=aim]')");
        await CsWait("!cs('#configPage').hidden");
        await view.ExecuteScriptAsync("hit('#cl_crosshairdot');cs('#cl_crosshair_length').value=6;cs('#cl_crosshair_length').dispatchEvent(new Event('input',{bubbles:true}))");
        await CsWait("(()=>{const a=cs('.simBody').getBoundingClientRect(),b=cs('#reticle').getBoundingClientRect();return Math.abs(b.x-a.x-a.width/2)<1 && Math.abs(b.y-a.y-a.height/2)<1})()");
        await CsCapture("aim");
        await view.ExecuteScriptAsync("hit('#saveCfg')");
        await CsWait("cs('#feedback').textContent.includes('CFG')");
        if(!File.ReadAllText(testReport+".cfg").Contains("cl_crosshair_length \"6\""))throw new IOException("CFG не содержит выбранную длину.");
        await view.ExecuteScriptAsync("hit('#rollback');cs('#feedback').hidden=true");
        await CsWait("cs('#code').textContent.includes('cl_crosshair_length')&&!cs('#code').textContent.includes('cl_crosshair_length \"6\"')");
        await view.ExecuteScriptAsync("hit('[data-section=hud]')");
        await CsWait("cs('.radarMap')?.naturalWidth===1024&&cs('.scene-bg')?.naturalWidth===2560&&cs('.gunShot')?.naturalWidth>0");
        await CsWait("cs('#radar').dataset.shape==='circle'&&cs('.weaponFrame').dataset.model==='classic'&&cs('.topTeam').querySelectorAll('img').length===5&&cs('#saveCfg').disabled");
        await CsCapture("hud");
        await CsWait("[...cs('.matchHUD').querySelectorAll('img')].every(i=>i.naturalWidth>0)&&cs('.weaponFrame').width===1600");
        await view.ExecuteScriptAsync("window.zoomFrame=on=>{cs('#sim').closest('.left').style.zIndex=on?'200':'';cs('#fields').style.visibility=on?'hidden':'';cs('.livePlate').style.cssText=on?'position:fixed;inset:0 auto auto 0;width:min(100vw,177.7777vh);max-height:100vh;z-index:10000':' '};zoomFrame(true)");
        await CsCapture("hudwide");
        await view.ExecuteScriptAsync("zoomFrame(false);hit('.hudColors [data-index=\"3\"]')");
        await CsWait("cs('#cl_hud_color').value==='3'&&cs('.hudColors [data-index=\"3\"]').getAttribute('aria-pressed')==='true'&&cs('#tintColor').getAttribute('flood-color')==='#7cc7fc'");
        await CsCapture("hudblue");
        await view.ExecuteScriptAsync("hit('.hudColors [data-index=\"0\"]')");
        await view.ExecuteScriptAsync(CsControlTests+"hit('#altRadar')");
        await CsWait("cs('#radar').dataset.shape==='circle'&&cs('#altRadar').getAttribute('aria-pressed')==='true'&&cs('.scoreShade').hidden&&cs('#saveCfg').disabled");
        await CsCapture("zoom");
        await view.ExecuteScriptAsync("hit('#altRadar');hit('#showBoard')");
        await CsWait("!cs('.scoreShade').hidden&&cs('#radar').dataset.shape==='square'&&cs('#saveCfg').disabled");
        await CsCapture("score");
        await view.ExecuteScriptAsync("hit('#shapeNote')");
        await CsWait("cs('#shapeNote').getRootNode().activeElement===cs('#cl_radar_square_with_scoreboard')&&cs('#saveCfg').disabled&&cs('#shapeNote').offsetWidth>0");
        await view.ExecuteScriptAsync("hit('#cl_radar_square_with_scoreboard')");
        await CsWait("!cs('.scoreShade').hidden&&cs('#radar').dataset.shape==='circle' && cs('#code').textContent.includes('cl_radar_square_with_scoreboard')");
        await CsCapture("scoreround");
        await view.ExecuteScriptAsync("keyCs('#showBoard','Escape')");
        await CsWait("cs('.scoreShade').hidden&&cs('#shapeNote').hidden&&cs('#radar').dataset.shape==='circle'");
        await view.ExecuteScriptAsync("hit('#showBoard')");
        await CsWait("!cs('.scoreShade').hidden&&cs('#radar').dataset.shape==='circle'");
        await view.ExecuteScriptAsync("hit('#cl_radar_square_with_scoreboard');hit('#showBoard');hit('#cl_radar_square_always');hit('#cl_teamcounter_playercount_instead_of_avatars');pickCs('#plateMap','ancient');pickCs('#plateModel','classic')");
        await CsWait("cs('#cl_radar_square_with_scoreboard').disabled && cs('#radar').dataset.shape==='square'&&cs('.radarMap').src.endsWith('ancient.png') && cs('.radarMap').naturalWidth===1024 && cs('.gunShot').naturalWidth===1600");
        await CsCapture("hudsquare");
        await view.ExecuteScriptAsync("hit('#cl_radar_square_always');hit('#cl_teamcounter_playercount_instead_of_avatars');pickCs('#plateMap','dust2');openCs('#plateMap')");
        await CsWait("cs('#csOptions')?.querySelectorAll('[role=option]').length===7&&cs('#csOptions [aria-selected=true]').textContent==='Dust II'");
        await CsCapture("menu");
        await view.ExecuteScriptAsync("keyCs('#plateMap','Home');keyCs('#plateMap','Enter')");
        await CsWait("cs('#plateMap').value==='mirage'&&!cs('#csOptions')&&cs('#saveCfg').disabled");
        await view.ExecuteScriptAsync("openCs('#plateMap');keyCs('#plateMap','End');keyCs('#plateMap','Escape')");
        await CsWait("cs('#plateMap').value==='mirage'&&!cs('#csOptions')");
        foreach(string plate in new[]{"dust2","nuke","cache","inferno","anubis","mirage"}){
            await view.ExecuteScriptAsync("pickCs('#plateMap','"+plate+"')");
            await CsWait("cs('.scene-bg').src.endsWith('map-"+plate+".png') && cs('.radarMap').src.endsWith('"+plate+".png') && cs('.scene-bg').complete && cs('.radarMap').complete && cs('.radarMap').naturalWidth===1024 && cs('.scene-bg').naturalWidth===2560");
        }
        await view.ExecuteScriptAsync("pickCs('#plateModel','off')");
        await CsWait("cs('.viewmodel').hidden");
        await view.ExecuteScriptAsync("pickCs('#plateMap','mirage');pickCs('#plateModel','ak')");
        await view.ExecuteScriptAsync("hit('[data-section=sound]')");
        await CsWait("cs('#mixMode')?.options.length===5&&cs('.cueList').children.length===8&&cs('#saveCfg').disabled");
        await CsCapture("sound");
        await view.ExecuteScriptAsync("valCs('#snd_musicvolume',50);hit('[data-mix-preset=warning]')");
        await CsWait("cs('#code').textContent.includes('snd_musicvolume \"0.25\"')&&cs('#code').textContent.includes('snd_tensecondwarning_volume \"0.0625\"') && !cs('#soundCheck').disabled");
        await CsCapture("mixer");
        await view.ExecuteScriptAsync(@"(()=>{
          const Offline=window.OfflineAudioContext;if(!Offline)return;
          const original=window.AudioContext;
          window.AudioContext=class extends Offline{
            constructor(){super(1,36000,48000);window.probeAudio=this}
            resume(){return Promise.resolve()}
            suspend(){return Promise.resolve()}
          };
          try{
            if(window.AudioContext===original)return;
            hit('#soundCheck');
            queueMicrotask(()=>{window.probeAudio.startRendering().then(buf=>{
              window.testCue=buf.getChannelData(0).reduce((max,x)=>Math.max(max,Math.abs(x)),0);
            })});
          }finally{window.AudioContext=original}
        })()");
        await CsWait("window.testCue>0.00005&&window.testCue<0.17");
        await view.ExecuteScriptAsync("hit('[data-mute=snd_tensecondwarning_volume]')");
        await CsWait("cs('#soundCheck').disabled&&cs('#snd_tensecondwarning_volumeValue').textContent==='0%'");
        await view.ExecuteScriptAsync("hit('[data-mute=snd_tensecondwarning_volume]');pickCs('#mixMode','3');valCs('#snd_roundaction_volume_deathmatch',33)");
        await CsWait("cs('#code').textContent.includes('snd_roundaction_volume_deathmatch \"0.1089\"') && cs('#code').textContent.includes('snd_tensecondwarning_volume \"0.0625\"')");
        await view.ExecuteScriptAsync("hit('#saveCfg')");
        await CsWait("cs('#feedback').textContent.includes('CFG')&&!cs('#feedback').hidden");
        if(!File.ReadAllText(testReport+".cfg").Contains("snd_roundaction_volume_deathmatch \"0.1089\""))throw new IOException("Неверная громкость в CFG");
        await view.ExecuteScriptAsync("hit('#rollback')");
        await CsWait("cs('#rollback').textContent.includes('изменения')&&!cs('#code').textContent.includes('0.1089')");
        await view.ExecuteScriptAsync("hit('#readCfg')");
        await CsWait("cs('#saveCfg').disabled&&cs('#snd_roundaction_volume_deathmatch')!==null");
        await view.ExecuteScriptAsync("cs('#feedback').hidden=true");

        await view.ExecuteScriptAsync("hit('[data-section=pros]');hit('[data-pro=donk]')");
        await CsWait("cs('#code').textContent.includes('cl_crosshaircolor_r \"255\"') && cs('#code').textContent.includes('cl_crosshair_screen_height \"960\"')");
        await CsWait("cs('.roster').children.length===10 && cs('.roster').firstElementChild.dataset.pro==='zywoo' && cs('.roster').lastElementChild.dataset.pro==='spinx'");
        await CsWait("cs('#pack_hud').closest('label').textContent.includes('Розовый') && cs('#pack_fps').closest('label').textContent.includes('600 FPS')");
        await CsCapture("pros");
        await VerifySightPixels("pros","[data-pro=donk] .sightSample",6);
        await VerifySightPixels("pros",".proIdentity .sightSample",6);
        await view.ExecuteScriptAsync("hit('#openCatalog');window.proCount=()=>cs('#listResults').querySelectorAll('[data-player]').length");
        await CsWait("cs('.playerLibrary').open && proCount()===102 && !cs('[data-player=s1mple]').disabled");
        await CsCapture("catalog");
        await view.ExecuteScriptAsync("hit('[data-list=ranking]')");
        await CsWait("proCount()===20 && cs('[data-player=b1t]') && !cs('[data-player=s1mple]')");
        await CsCapture("top20");
        await view.ExecuteScriptAsync("hit('[data-pin=xantares]');hit('[data-list=stars]')");
        await CsWait("proCount()===1 && cs('[data-pin=xantares]').getAttribute('aria-pressed')==='true'");
        await view.ExecuteScriptAsync("hit('[data-list=teams]')");
        await CsWait("proCount()===97 && cs('#teamFilter').options.length===21 && cs('#listResults').querySelectorAll('section').length===20");
        await CsCapture("teams");
        await view.ExecuteScriptAsync("pickCs('#teamFilter','12')");
        await CsWait("proCount()===3 && cs('[data-player=m0nesy]') && cs('[data-player=teses]')");
        await view.ExecuteScriptAsync("hit('[data-list=all]');window.findPlayerInStudio=s=>{cs('#findPlayer').value=s;cs('#findPlayer').dispatchEvent(new Event('input',{bubbles:true}))};findPlayerInStudio('invalid nickname')");
        await CsWait("proCount()===0 && cs('[data-reset]')");
        await view.ExecuteScriptAsync("hit('[data-reset]');findPlayerInStudio('nAvI')");
        await CsWait("proCount()===5 && cs('[data-player=b1t]')");
        await view.ExecuteScriptAsync("findPlayerInStudio('bElChOnOkK');hit('[data-player=belchonokk]')");
        await CsWait("cs('#pack_hud').disabled && cs('#openPicture').disabled && !cs('#code').textContent.includes('null')");
        await view.ExecuteScriptAsync("hit('[data-pro=donk]');hit('#allPro')");
        await CsWait("cs('#code').textContent.includes('sensitivity \"1.25\"') && cs('#code').textContent.includes('cl_hud_color \"11\"')");
        for(int p=0;p<102;p++){
            await view.ExecuteScriptAsync("hit('#openCatalog');cs('#listResults').querySelectorAll('[data-player]')["+p+"].click();hit('#quickCfg')");
            await CsWait("!cs('#installedCfg').hidden && cs('#installedCfg').textContent.includes('exec playsin_')");
        }
        await view.ExecuteScriptAsync("hit('[data-pro=zywoo]');hit('#openAim')");
        await CsWait("cs('#aimColor').value==='#daea7b' && cs('#cl_crosshair_thickness').value==='2' && cs('#aimZoom').value==='1'");
        await view.ExecuteScriptAsync("window.sightWidth=()=>Math.round(cs('#reticle svg g').getBoundingClientRect().width*devicePixelRatio);window.sightCode=cs('#code').textContent;cs('#feedback').hidden=true");
        await CsWait("sightWidth()===8 && cs('.roster').children.length===10");
        await CsWait("sightCode.split('\\n').length===17 && [...cs('.roster').querySelectorAll('.quickName')].every(b=>b.scrollWidth<=b.clientWidth)");
        await CsCapture("aimplayer");
        await view.ExecuteScriptAsync("hit('[data-bg=dark]')");
        await CsCapture("aimdark");
        await VerifySightPixels("aimdark","#reticle",8);
        await view.ExecuteScriptAsync("pickCs('#aimZoom','4')");
        await CsWait("sightWidth()===32 && cs('#code').textContent===sightCode");
        await CsCapture("aimzoom");
        await VerifySightPixels("aimzoom","#reticle",32);
        await view.ExecuteScriptAsync("hit('[data-bg=map]');pickCs('#aimZoom','0')");
        await CsWait("sightWidth()<=8 && cs('#code').textContent===sightCode");
        await view.ExecuteScriptAsync("pickCs('#aimZoom','1');hit('#openCatalog');hit('[data-list=stars]');hit('[data-player=xantares]')");
        await CsWait("cs('#currentSight').textContent.includes('XANTARES') && !cs('.roster [aria-pressed=true]')");
        await view.ExecuteScriptAsync("hit('[data-pro=zywoo]')");
        await CsWait("sightWidth()===8 && cs('#code').textContent===sightCode");
        await view.ExecuteScriptAsync("window.testShape=v=>{const el=cs('#cl_crosshairstyle');el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}))};testShape(8)");
        await CsWait("cs('#cl_crosshair_length').closest('label').hidden && !cs('#cl_crosshair_gap').closest('label').hidden && cs('#reticle rect').hasAttribute('stroke')");
        await view.ExecuteScriptAsync("testShape(6)");
        await CsWait("cs('#cl_crosshair_gap').closest('label').hidden && cs('#cl_crosshairdot').closest('label').hidden && cs('#reticle svg').querySelectorAll('rect').length===1");
        await view.ExecuteScriptAsync("testShape(2)");
        await CsWait("cs('#cl_crosshair_gap').min==='-10' && !cs('#cl_crosshair_dynamic_splitdist').closest('label').hidden");
        await view.ExecuteScriptAsync("hit('[data-pro=frozen]')");
        await CsWait("cs('#cl_crosshair_gap').min==='0' && !cs('#outlineColor').closest('label').hidden && cs('#cl_crosshair_drawoutline').value==='2'");
        await view.ExecuteScriptAsync("hit('[data-pro=flamez]')");
        await CsWait("cs('#cl_crosshairdot').checked && cs('#cl_crosshairstyle').value==='5'");
        await view.ExecuteScriptAsync("hit('[data-pro=zywoo]');hit('[data-section=camera]');hit('[data-hand=\"1\"]')");
        await CsWait("cs('.gunShot').naturalWidth>0 && cs('.scene-bg').naturalWidth===2560");
        await view.ExecuteScriptAsync("cs('#feedback').hidden=true");
        await CsCapture("camera");
        await view.ExecuteScriptAsync("zoomFrame(true)");
        await CsCapture("akwide");
        await view.ExecuteScriptAsync("zoomFrame(false)");
        await view.ExecuteScriptAsync("pickCs('#plateModel','classic');pickCs('#plateMap','dust2');hit('#cl_prefer_lefthanded');hit('[data-hand=\"2\"]')");
        await CsWait("cs('.viewmodel').style.transform.includes('-1') && cs('.gunShot').naturalWidth===1600 && cs('.scene-bg').naturalWidth===2560");
        await CsCapture("left");
        await view.ExecuteScriptAsync("pickCs('#plateModel','ak');pickCs('#plateMap','mirage');hit('#cl_prefer_lefthanded')");
        await view.ExecuteScriptAsync("hit('[data-section=pros]');hit('[data-pro=donk]');hit('#openPicture')");
        await CsWait("cs('#fps_max').value==='600' && cs('#v_msaa_samples').value==='8'");
        await view.ExecuteScriptAsync("hit('[data-section=pros]');hit('#openCatalog');findPlayerInStudio('sypH0');cs('#findPlayer').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',bubbles:true,composed:true,cancelable:true}))");
        await CsWait("cs('.proIdentity h2').textContent==='syph0' && cs('#pack_fps').disabled && !cs('#openPicture').disabled");
        await view.ExecuteScriptAsync("hit('#openPicture')");
        await CsWait("cs('#v_msaa_samples').value==='8' && !cs('#code').textContent.includes('fps_max ') && !cs('#code').textContent.includes('r_player_visibility_mode ')");
        await view.ExecuteScriptAsync("hit('[data-section=pros]');hit('#openCatalog');hit('[data-player=fallen]');hit('#openPicture')");
        await CsWait("!cs('#v_msaa_samples [value=cmaa]') || cs('#v_msaa_samples').value==='cmaa'");
        await view.ExecuteScriptAsync("hit('[data-section=pros]');hit('[data-pro=zywoo]');hit('#openPicture')");
        await CsWait("cs('#v_msaa_samples')?.value==='4' && !cs('#savePic').disabled");
        await CsCapture("video");
        var startVideo=File.ReadAllBytes(VideoPath());
        await view.ExecuteScriptAsync("hit('#savePic')");
        await CsWait("!cs('#undoPic').disabled");
        if(File.ReadAllBytes(VideoPath()).SequenceEqual(startVideo))throw new IOException("Видео не изменилось в тестовом профиле.");
        await view.ExecuteScriptAsync("hit('#undoPic')");
        await CsWait("cs('#undoPic').disabled && !cs('#v_msaa_samples').disabled && cs('#feedback').textContent.includes('восстановлены')");
        if(!File.ReadAllBytes(VideoPath()).SequenceEqual(startVideo))throw new IOException("Откат видео не совпал с исходным файлом.");
        await view.ExecuteScriptAsync("hit('[data-mode=\"3\"]')");
        await CsWait("cs('#fps_max_ui').value==='64' && cs('#savePic').disabled");
        await CsCapture("quiet");
        await view.ExecuteScriptAsync("hit('.sections [data-page=settings]');cs('#feedback').hidden=true");
        await CsWait("!cs('#applicationPrefs').hidden&&cs('#applicationPrefs').offsetWidth>0&&cs('#cs2-root').hidden&&cs('#csPages').offsetWidth>0");
        await CsWait("prefsFit()&&cs('[data-tint=graphite]').getAttribute('aria-pressed')==='true'");
        await CsWait("cs('#toneLabel').textContent==='Чёрно-белая' && getComputedStyle(document.body).getPropertyValue('--accent').trim()==='#f5f5f5' && getComputedStyle(cs('#cs2-root')).getPropertyValue('--bg').trim()==='#101010'");
        await CsCapture("general");
        await view.ExecuteScriptAsync("hit('[data-tint=mint]')");
        await CsWait("document.body.dataset.tone==='mint' && cs('#toneLabel').textContent==='Мята' && getComputedStyle(document.body).getPropertyValue('--accent').trim()==='#66e4bc'");
        await view.ExecuteScriptAsync("hit('[data-tint=graphite]')");
        await CsWait("document.body.dataset.tone==='graphite' && cs('#toneLabel').textContent==='Чёрно-белая'");
        await view.ExecuteScriptAsync("hit('[data-prefs-tab=dota]')");
        await CsWait("cs('#dotaPrefs').offsetWidth>0&&cs('#installPath').offsetWidth>0");
        await CsCapture("dotaprefs");
        await view.ExecuteScriptAsync("hit('[data-prefs-tab=cs2]')");
        await CsWait("!cs('#prefsPage').hidden&&cs('#prefsPage').offsetWidth>0&&cs('#prefMap').value==='mirage'");
        await CsCapture("prefs");
        await view.ExecuteScriptAsync("openCs('#prefMap')");
        await CsWait("cs('#csOptions')?.offsetWidth>0");
        await view.ExecuteScriptAsync("hit('[data-prefs-tab=general]');hit('#lessMotion');hit('[data-start=cs2]')");
        await CsWait("!cs('#csOptions')&&document.body.classList.contains('low-motion')&&JSON.parse(localStorage['studio.application.v1']).startPage==='cs2'&&getComputedStyle(cs('#build')).transitionDuration==='0s'");
        await view.ExecuteScriptAsync("hit('#lessMotion');hit('[data-start=last]')");
        await CsWait("!document.body.classList.contains('low-motion')&&JSON.parse(localStorage['studio.application.v1']).startPage==='last'");
        await view.ExecuteScriptAsync("hit('[data-section=lobby]');window.dispatchEvent(new Event('blur'))");
        await CsWait("cs('#video').paused && cs('#savePower').checked");
        await view.ExecuteScriptAsync("hit('.sections [data-page=settings]');hit('#compactUI');hit('[data-tint=ice]');hit('[data-prefs-tab=cs2]');hit('#savePower');pickCs('#playRate','slow');hit('[data-section=lobby]')");
        await CsWait("!cs('#savePower').checked && cs('#playRate').value==='slow'");
        await CsWait("cs('#video').paused && document.body.classList.contains('icons-only')&&document.body.dataset.tone==='ice'");
        await view.ExecuteScriptAsync("window.testAt=cs('#video').currentTime");
        await CsWait("Math.abs(cs('#video').currentTime-window.testAt)>.55 && cs('#video').paused");
        await CsWait("getComputedStyle(cs('#build')).backgroundColor==='rgb(135, 202, 255)' && getComputedStyle(cs('[data-section=lobby]')).color==='rgb(135, 202, 255)' && shellFits()");
        await CsCapture("eco");
        await view.ExecuteScriptAsync("hit('#play');window.testAt=cs('#video').currentTime");
        await Task.Delay(1300);
        await CsWait("Math.abs(cs('#video').currentTime-window.testAt)<.25 && cs('#video').paused");
        await view.ExecuteScriptAsync("hit('#toDota')");
        await CsWait("cs('#dotaPages').offsetWidth>0 && getComputedStyle(cs('.sections [data-page=home]')).color==='rgb(135, 202, 255)' && shellFits()");
        await CsWait("[...document.querySelectorAll('#homeActions .nav-symbol')].every(icon=>getComputedStyle(icon).color==='rgb(135, 202, 255)')");
        await CsCapture("dotaice");
        await view.ExecuteScriptAsync("hit('.sections [data-page=settings]')");
        await CsWait("cs('#applicationPrefs').offsetWidth>0&&cs('#compactUI').checked&&cs('[data-tint=ice]').getAttribute('aria-pressed')==='true'&&prefsFit()");
        await CsCapture("generalice");
        await view.ExecuteScriptAsync("hit('#toCs2');hit('.sections [data-page=settings]');hit('#compactUI');hit('[data-tint=graphite]');hit('[data-prefs-tab=cs2]');hit('#resetPrefs');hit('#openChecks');cs('#feedback').hidden=true");
        await CsWait("cs('#gameVersion').textContent.includes('1.42')");
        await CsWait("cs('#auditItems').children.length===4 && !cs('#auditItems .bad')");
        await CsCapture("check");
        await view.ExecuteScriptAsync("hit('[data-panel=copies]');");
        await CsWait("!cs('#createCopy').disabled");
        await view.ExecuteScriptAsync("hit('#createCopy')");
        await CsWait("cs('.copyRow') && !cs('#copyQuick').disabled");
        await view.ExecuteScriptAsync("cs('#feedback').hidden=true");
        await CsCapture("copies");
        var copyKey=Path.GetFileNameWithoutExtension(Directory.GetFiles(Copies,"*.json").Single());
        var copy=ReadCopy(copyKey);
        string field="mat_vsync";
        var token=CsDigest(VideoPath()+CsDigest(startVideo));
        ChangeVideo(false,new Dictionary<string,object>{{"token",token},{"values",new Dictionary<string,object>{{field,1-copy.video[field]}}}});
        bool rejected=false;
        try{RestoreCopyVideo(new Dictionary<string,object>{{"key",copyKey},{"token",token}});}catch(IOException){rejected=true;}
        if(!rejected)throw new IOException("Недействительный идентификатор видео был принят.");
        await view.ExecuteScriptAsync("hit('.copyRow')");
        await CsWait("!cs('#copyVideo').disabled && !cs('#changedSettings').hidden && cs('#changedRows').textContent.includes('mat_vsync')");
        await CsCapture("diff");
        await view.ExecuteScriptAsync("hit('#copyVideo')");
        await CsWait("cs('#copyVideo').disabled && cs('#changedSettings').hidden && !cs('#copyFile').disabled && cs('#feedback').textContent.includes('восстановлены')");
        if(!File.ReadAllBytes(VideoPath()).SequenceEqual(startVideo))throw new IOException("Восстановление графики по копии изменило содержимое файла.");
        File.WriteAllText(Path.Combine(Copies,new string('0',64)+".json"),"{}");
        await view.ExecuteScriptAsync("hit('[data-panel=copies]')");
        await CsWait("!cs('#badCopies').hidden && !cs('#copyFile').disabled && cs('#copyDiff').textContent.includes('0 из')");
        await view.ExecuteScriptAsync("hit('#copyFile')");
        await CsWait("cs('#feedback').textContent.includes('Файл CFG сохранён')");
        if(!File.ReadAllText(testReport+".cfg").Contains("sensitivity"))throw new IOException("Снимок без чувствительности.");
        await view.ExecuteScriptAsync("hit('[data-panel=cfg]');cs('#feedback').hidden=true");
        await CsWait("!cs('#cfgHistory').hidden && cs('#recentFiles').children.length===5");
        await CsCapture("history");
        await view.ExecuteScriptAsync("hit('#recentFiles button')");
        await CsWait("cs('#feedback').textContent.includes('скопирована')");
        await VerifyStudioSearch();
        await view.ExecuteScriptAsync("hit('#toCs2');hit('[data-section=lobby]');hit('#sourceTab');hit('#toDota')");
        await CsWait("document.querySelector('#cs2-root').hidden && !document.querySelector('.sections').inert");
        await CsWait("(()=>{const b=document.querySelector('#toCs2'),r=b.getBoundingClientRect();return r.width>30 && document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===b})()");
        await CsCapture("dota");
        await view.ExecuteScriptAsync("document.querySelector('[data-page=themes]').click()");
        await CsWait("document.querySelector('#starLibrary') && document.querySelector('#myLibrary')");
        await CsCapture("themes");
        await view.ExecuteScriptAsync("document.querySelector('#starLibrary').click()");
        await CsWait("document.querySelector('#starLibrary').getAttribute('aria-pressed')==='true'");
        await view.ExecuteScriptAsync("document.querySelector('#myLibrary').click()");
        await CsWait("document.querySelector('#myLibrary').getAttribute('aria-pressed')==='true'");
        await view.ExecuteScriptAsync("document.querySelector('[data-page=home]').click();document.querySelector('#compareHome').click()");
        await CsWait("document.querySelector('#compareDialog').open && document.querySelectorAll('.compare-shot .theme-back').length===2");
        await CsCapture("compare");
        await view.ExecuteScriptAsync("document.querySelector('#compareClose').click()");
        await view.ExecuteScriptAsync(StudioTestSelectors+StudioShellTests+StudioLobbyTests+"document.querySelector('#toCs2').click()");
        await CsWait("!document.querySelector('#cs2-root').hidden");
        Size=new Size(1000,655);
        await CsWait("cs('#build').dataset.ready==='true' && shellFits()");
        await CsWait("lobbyFits()");
        await CsCapture("small");
        await CsWait("cs('.sections').scrollWidth<=cs('.sections').clientWidth && cs('[data-section=camera] span').getBoundingClientRect().right<=cs('[data-section=camera]').getBoundingClientRect().right");
        await view.ExecuteScriptAsync("hit('[data-section=hud]')");
        await CsWait("cs('.scene-bg').naturalWidth===2560 && cs('.radarMap').naturalWidth===1024 && cs('#reticle svg g')");
        await CsWait("cs('#altRadar span').offsetWidth>0 && cs('.plateFoot').scrollWidth<=cs('.plateFoot').clientWidth");
        await CsWait("(()=>{const active=cs('#csPages [aria-current=page]').getBoundingClientRect(),box=cs('#csPages').getBoundingClientRect();return active.top>=box.top-1 && active.bottom<=box.bottom+1 && shellFits()})()");
        await CsCapture("smallhud");
        await view.ExecuteScriptAsync(CsControlTests+"openCs('#plateModel')");
        await CsWait("cs('#csOptions').getBoundingClientRect().left>=0&&cs('#csOptions').getBoundingClientRect().right<=innerWidth");
        await CsCapture("smallmenu");
        await view.ExecuteScriptAsync("keyCs('#plateModel','Escape')");
        await view.ExecuteScriptAsync("hit('#showBoard')");
        await CsWait("cs('#shapeNote').offsetWidth>0&&cs('.plateFoot').scrollWidth<=cs('.plateFoot').clientWidth");
        await CsCapture("smallscore");
        await view.ExecuteScriptAsync("hit('[data-section=sound]')");
        await CsCapture("smallsound");
        await view.ExecuteScriptAsync("hit('[data-section=pros]')");
        await CsCapture("smallpros");
        await view.ExecuteScriptAsync("hit('#openCatalog');hit('[data-list=teams]')");
        await CsWait("cs('#listResults').querySelectorAll('[data-player]').length===97 && cs('#listResults').scrollWidth<=cs('#listResults').clientWidth");
        await CsCapture("smallteams");
        await view.ExecuteScriptAsync("hit('#closeCatalog');hit('[data-section=aim]')");
        await CsWait("cs('#aimZoom').value==='1' && cs('.roster').scrollWidth<=cs('.roster').clientWidth && cs('.roster').offsetHeight<=115");
        await CsWait("[...cs('.roster').querySelectorAll('.quickName')].every(b=>b.scrollWidth<=b.clientWidth)");
        await CsCapture("smallaim");
        await view.ExecuteScriptAsync("hit('[data-section=video]')");
        await CsCapture("smallvideo");
        await view.ExecuteScriptAsync("hit('.sections [data-page=settings]')");
        await CsWait("cs('#applicationPrefs').offsetWidth>0&&prefsFit()");
        await CsCapture("smallgeneral");
        await view.ExecuteScriptAsync("hit('[data-prefs-tab=dota]')");
        await CsWait("cs('#dotaPrefs').offsetWidth>0&&prefsFit()");
        await CsCapture("smalldotaprefs");
        await view.ExecuteScriptAsync("hit('[data-prefs-tab=cs2]')");
        await CsWait("cs('#prefsPage').offsetWidth>0&&prefsFit()&&cs('#prefsPage').scrollWidth<=cs('#prefsPage').clientWidth+1");
        await CsCapture("smallprefs");
        await view.ExecuteScriptAsync("askStudio('')");
        await CsWait("cs('#toolFinder').open&&cs('#toolResults').children.length===8 && !cs('#toolResults').textContent.includes('Виджеты')");
        await CsCapture("smallsearch");
        await view.ExecuteScriptAsync("keyCs('#toolQuery','Escape');hit('[data-prefs-tab=general]');hit('[data-tint=violet]');hit('#lessMotion');hit('[data-start=cs2]')");
        await view.ExecuteScriptAsync("hit('[data-section=lobby]')");
        await view.ExecuteScriptAsync("hit('#agent');hit('#toDota')");
        await CsWait("localStorage['studio.game']==='dota'");
        view.CoreWebView2.Reload();
        await CsWait("window.cs2TestReady && document.querySelector('#cs2-root')?.shadowRoot?.querySelector('#agent')?.checked");
        await CsWait("!window.testStartupError && document.body.dataset.ready==='true' && document.body.dataset.studioGame==='cs2' && document.body.dataset.tone==='violet' && document.body.classList.contains('low-motion')");
        // A prior Local build keeps its original preferences and the seeded sample on disk.
        // Only our disposable WebView test profile is edited here.
        await view.ExecuteScriptAsync(@"
            localStorage.removeItem('studio.application.v1');
            localStorage.removeItem('cs2.preview.r5');
            localStorage['studio.game']='cs2';
            localStorage['cs2.interface.r2']=JSON.stringify({tint:'blue',startPage:'dota',compactUI:true,playRate:'still',savePower:false});
            localStorage['cs2.lobby.v4']=JSON.stringify({id:'8bf75b69049950da1a8bf761c95648ebd547ca5def3cd16db49e1a11c828489c'});
        ");
        view.CoreWebView2.Reload();
        await CsWait("window.cs2TestReady&&document.body.dataset.ready==='true'&&document.body.dataset.studioGame==='dota'&&document.body.dataset.tone==='ice'&&document.body.classList.contains('icons-only')&&!window.testStartupError");
        await view.ExecuteScriptAsync(StudioTestSelectors+StudioShellTests+"hit('.sections [data-page=settings]')");
        await CsWait("cs('#compactUI').checked&&cs('[data-start=dota]').getAttribute('aria-pressed')==='true'&&prefsFit()");
        await view.ExecuteScriptAsync("hit('[data-prefs-tab=cs2]')");
        await CsWait("cs('#playRate').value==='still'&&!cs('#savePower').checked");
        await view.ExecuteScriptAsync("hit('#savePower');hit('#toCs2')");
        await CsWait("cs('#video').paused&&cs('#library').children.length===2&&cs('.choice:first-child').getAttribute('aria-pressed')==='true'&&shellFits()");
        await CsWait("JSON.parse(localStorage['cs2.preview.r5']).savePower&&!JSON.parse(localStorage['cs2.interface.r2']).savePower&&JSON.parse(localStorage['studio.application.v1']).tone==='ice'");
        File.WriteAllText(testReport,"OK. Isolated CS2 local profile. 2 included backgrounds, Workshop Tools mode selector, stock scene selector and MP4 export, captured lobby layers at three sizes, tiles, character, text, framing, filters, 102 player exports, 10 quick picks, both rankings, player search and favorites, native pixel reticle and zoom, CFG history, video backup and byte-exact rollback, game switch, local library favorites, clip preview and side-by-side Dota comparison, 7 maps and radars, both in-game weapon frames, player counter, independent radar zoom and scoreboard, keyboard popup navigation, mixer gain and mute, separate mode CFG, offline audio signal, options, snapshot diff and byte-exact restore, damaged snapshot, stale video rejection, narrow layout, compact and 1 fps, manual recovery, no CS2 overlay, global search and shortcuts, shared accent, compact navigation, preferences, reduced motion, launch-page persistence, R4 settings migration and background fallback. No game launched.");
    }
}
