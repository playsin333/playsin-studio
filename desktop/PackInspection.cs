using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

internal static partial class PackInspection {
    const string EntryName="game/dota_russian/pak02_dir.vpk";
    const string Layout="panorama/layout/dashboard_page_home.vxml_c";
    const string LobbyPositions="panorama/styles/dashboard.vcss_c";
    const string PlayStyle="panorama/styles/play.vcss_c";
    const string PanelNav="panorama/images/dota_studio/panel_nav_png.vtex_c";
    const string PanelPlay="panorama/images/dota_studio/panel_play_png.vtex_c";
    const string RankedPanel="panorama/scripts/playsin_ranked_panel.vjs_c";
    const string AutoAccept="panorama/scripts/playsin_auto_accept.vjs_c";
    const string PlayLayout="panorama/layout/play.vxml_c";
    const string PanelPlayMotion="panorama/images/dota_studio/panel_play_motion_png.vtex_c";
    const string PanelGuild="panorama/images/dota_studio/panel_guild_png.vtex_c";
    const string Movie="panorama/videos/dota_studio/lobby.webm";
    const string Widgets="panorama/scripts/dota_studio_clock.vjs_c";
    const string LiveScript="panorama/scripts/dota_studio_live.vjs_c";
    const string LiveStyle="panorama/styles/dashboard_page_home.vcss_c";
    const int MaxBackgroundButtons=20;
    static readonly Regex LiveMovie=new Regex(@"^panorama/videos/dota_studio/scene_[1-9][0-9]*\.webm$",RegexOptions.CultureInvariant);
    const string HudLayout="panorama/layout/hud/hud_reborn.vxml_c";
    const string HudScaleStyle="panorama/styles/hudstyles.vcss_c";
    const string HudStyle="panorama/styles/hud/hud_reborn.vcss_c";
    const string HudOverlay="panorama/images/dota_studio/hud_strip_png.vtex_c";
    const string PortraitLayout="panorama/layout/hud/dota_hud_portrait.vxml_c";
    const string PortraitStyle="panorama/styles/hud/dota_hud_portrait.vcss_c";
    const string HeroMovieFolder="panorama/videos/dota_studio/heroes/";
    const string HeroScript="panorama/scripts/dota_studio_hero_portrait.vjs_c";
    const string PortraitMovie="panorama/videos/dota_studio/portrait.webm";
    // Keep old archives readable for backups and for removing a managed pak02.
    const string LegacyCounterLabel="Счётчик лавки из старой сборки";
    internal const string LegacyCounterWarning="В пакете есть устаревший счётчик лавки. Эта версия Studio его не запускает. Пересоберите проект, чтобы убрать старые ресурсы.";
    static readonly Dictionary<string,string[]> Groups=new Dictionary<string,string[]>{
        {"Свои ПТС и ранг",new[]{"panorama/layout/friend_menu.vxml_c","panorama/scripts/playsin_own_medal.vjs_c"}},
        {"Сайт статистики",new[]{"panorama/scripts/playsin_stat_site.vjs_c","panorama/layout/showcase/dashboard_page_showcase.vxml_c","panorama/layout/dashboard_page_post_game.vxml_c"}},
        {"Принятие матча",new[]{"panorama/layout/popups/popup_accept_match.vxml_c","panorama/styles/popups/popup_accept_match.vcss_c"}},
        {"Оформление поиска друзей",new[]{"panorama/styles/friend_menu.vcss_c"}},
        {"Прозрачная подложка профиля",new[]{"panorama/styles/showcase/mini_showcase.vcss_c"}},
        {"MMR в истории матчей",new[]{"panorama/scripts/playsin_history_mmr.vjs_c"}},
        {LegacyCounterLabel,new[]{"panorama/scripts/ancient_candy_tracker.vjs_c","panorama/layout/events/dark_carnival/page_dark_carnival_candy_shop.vxml_c"}},
        {"Описания на русском",new[]{"resource/localization/abilities_russian.txt"}},
        {"Описания на английском",new[]{"resource/localization/abilities_english.txt"}},
        {"Числа в подсказках",new[]{"panorama/layout/ability_details.vxml_c","panorama/scripts/playsin_tooltip_values.vjs_c"}},
        {"Надписи на английском",new[]{"resource/localization/dota_english.txt"}},
        {"Надписи и перевод",new[]{"resource/localization/dota_russian.txt","resource/localization/richpresence_russian.txt"}}
    };
    static readonly UTF8Encoding Utf8=new UTF8Encoding(false,true);
    // The pre-Carnival statistics button shipped a layout without DarkCarnivalEventGameContainer.
    // Only flag that specific asset, so other revisions can still be imported.
    const string PostGameWarning="В сборке устарел экран итогов матча. Он вызывает вылет в «Балагане безумия». Пересоберите проект в обновлённой Studio.";
    static bool HasLegacyPostGame(Index index){
        Resource layout;
        return index.files.TryGetValue("panorama/layout/dashboard_page_post_game.vxml_c",out layout)
            && layout.crc==0x82dfd561u && layout.size==199068;
    }

    static readonly uint[] Table=Enumerable.Range(0,256).Select(i=>{
        uint c=(uint)i;
        for(int bit=0;bit<8;bit++)c=(c&1)!=0?0xedb88320u^(c>>1):c>>1;
        return c;
    }).ToArray();

    static void Require(bool ok,string message){
        if(!ok)throw new InvalidDataException(message);
    }
    internal static uint Update(uint crc,byte[] b,int start,int count){
        for(int end=start+count;start<end;start++)crc=Table[(byte)(crc^b[start])]^(crc>>8);
        return crc;
    }

    // The ZIP entry is non-seekable. Process it in order without unpacking to disk.
    sealed class Input {
        readonly Stream stream;
        readonly byte[] buffer=new byte[65536];
        public uint crc=0xffffffffu;
        public Input(Stream s){stream=s;}
        void Read(byte[] b,int count){
            for(int at=0;at<count;){
                int n=stream.Read(b,at,count-at);
                Require(n>0,"Пакет оборван до конца ресурса.");
                crc=Update(crc,b,at,n);at+=n;
            }
        }
        public byte[] Bytes(int count){byte[] b=new byte[count];Read(b,count);return b;}
        public void ReadBody(long length,Action<byte[],int> consume){
            while(length>0){
                int n=(int)Math.Min(length,buffer.Length);Read(buffer,n);
                if(consume!=null)consume(buffer,n);
                length-=n;
            }
        }
    }
    sealed class Resource {
        public string path;
        public uint crc,offset,length,preloadCrc;
        public int archive;
        public long size;
        public byte[] scriptPrefix;
    }
    sealed class Index {
        readonly byte[] tree;
        int cursor;
        public int backgroundButtons;
        public string playIssue;
        public readonly Dictionary<string,Resource> files=new Dictionary<string,Resource>(StringComparer.OrdinalIgnoreCase);
        public readonly long dataLength,tail;
        public Index(Input input,long fileLength,bool inspectBody,bool retainPrefixes=false){
            byte[] h=input.Bytes(12);
            uint version=BitConverter.ToUInt32(h,4),treeLength=BitConverter.ToUInt32(h,8);
            Require(BitConverter.ToUInt32(h,0)==0x55aa1234&&(version==1||version==2),"Формат VPK не поддерживается.");
            long header=version==1?12:28;
            Require(treeLength>0&&treeLength<=64L*1024*1024&&treeLength<=fileLength-header,"Повреждён размер дерева VPK.");
            if(version==2){
                byte[] s=input.Bytes(16);
                dataLength=BitConverter.ToUInt32(s,0);
                tail=(long)BitConverter.ToUInt32(s,4)+BitConverter.ToUInt32(s,8)+BitConverter.ToUInt32(s,12);
                Require(header+treeLength+dataLength+tail==fileLength,"Размеры секций VPK расходятся с длиной файла.");
            }else dataLength=fileLength-header-treeLength;
            tree=input.Bytes((int)treeLength);
            string ext,folder,stem;
            long totalNames=0;
            while((ext=Key()).Length>0){
                while((folder=Key()).Length>0){
                    while((stem=Key()).Length>0){
                        Require(cursor+18<=tree.Length&&files.Count<200000,"Повреждена запись каталога VPK.");
                        string path=(folder==" "?"":folder+"/")+stem+(ext==" "?"":"."+ext);
                        totalNames+=path.Length;
                        Require(totalNames<=32L*1024*1024,"Слишком большой список путей VPK.");
                        Require(!path.Contains("\\")&&!path.Contains(":")&&path.Split('/').All(k=>k.Length>0&&k!="."&&k!="..")&&!path.Any(char.IsControl),"Недопустимое имя ресурса VPK.");
                        Require(!files.ContainsKey(path),"В VPK повторяется путь "+path);
                        var f=new Resource{path=path,crc=BitConverter.ToUInt32(tree,cursor),
                            archive=BitConverter.ToUInt16(tree,cursor+6),offset=BitConverter.ToUInt32(tree,cursor+8),length=BitConverter.ToUInt32(tree,cursor+12)};
                        int prefix=BitConverter.ToUInt16(tree,cursor+4);
                        f.size=(long)f.length+prefix;
                        Require(BitConverter.ToUInt16(tree,cursor+16)==65535,"Повреждён разделитель записи VPK.");
                        cursor+=18;
                        Require(cursor+prefix<=tree.Length,"Выход предварительных данных за границу каталога.");
                        if(inspectBody){
                            Require(f.archive==32767||f.length==0,"ZIP ссылается на внешний том VPK.");
                            f.preloadCrc=Update(0xffffffffu,tree,cursor,prefix);
                        }
                        if(prefix>0&&(IsPlayResource(path)||(inspectBody&&
                            (retainPrefixes||path==Widgets||path==LiveScript||AnnouncerSounds.IsSound(path))))){
                            f.scriptPrefix=new byte[prefix];Buffer.BlockCopy(tree,cursor,f.scriptPrefix,0,prefix);
                        }
                        if(f.archive==32767)Require((long)f.offset+f.length<=dataLength,"Смещение ресурса выходит за границу VPK.");
                        files.Add(path,f);cursor+=prefix;
                    }
                }
            }
            Require(cursor==tree.Length,"После каталога VPK обнаружены лишние данные.");
            tree=null; // Only the parsed entries are needed for the remainder of the scan.
        }
        string Key(){
            int end=Array.IndexOf(tree,(byte)0,cursor,Math.Min(4097,tree.Length-cursor));
            Require(end>=cursor,"Незавершённое имя в каталоге VPK.");
            string value=Utf8.GetString(tree,cursor,end-cursor);cursor=end+1;return value;
        }
    }

    // .NET Framework's ZipArchiveEntry does not expose the expected CRC from the central directory.
    static uint ExpectedZipCrc(Stream file){
        int size=(int)Math.Min(65557L,file.Length);file.Seek(-size,SeekOrigin.End);
        using(var reader=new BinaryReader(file,Encoding.UTF8,true)){
            byte[] end=reader.ReadBytes(size);
            int at=size-22;
            while(at>=0&&(BitConverter.ToUInt32(end,at)!=0x06054b50||at+22+BitConverter.ToUInt16(end,at+20)!=size))at--;
            Require(at>=0,"Не найден конец ZIP.");
            Require(BitConverter.ToUInt32(end,at+4)==0,"Многотомный ZIP не поддерживается.");
            int count=BitConverter.ToUInt16(end,at+10);
            uint start=BitConverter.ToUInt32(end,at+16),length=BitConverter.ToUInt32(end,at+12);
            Require((long)start+length<=file.Length-size+at&&count>0&&count<65535,"Повреждён каталог ZIP.");
            file.Position=start;uint? found=null;
            for(int i=0;i<count;i++){
                byte[] h=reader.ReadBytes(46);
                Require(h.Length==46&&BitConverter.ToUInt32(h,0)==0x02014b50,"Повреждена запись каталога ZIP.");
                int nameLength=BitConverter.ToUInt16(h,28);
                byte[] name=reader.ReadBytes(nameLength);
                if(Encoding.ASCII.GetString(name)==EntryName){
                    Require(!found.HasValue,"ZIP содержит несколько пакетов pak02.");
                    found=BitConverter.ToUInt32(h,16);
                }
                file.Seek(BitConverter.ToUInt16(h,30)+BitConverter.ToUInt16(h,32),SeekOrigin.Current);
                Require(file.Position<=(long)start+length,"Данные за пределами каталога ZIP.");
            }
            Require(found.HasValue,"В архиве отсутствует game/dota_russian/pak02_dir.vpk.");
            return found.Value;
        }
    }

    static string CheckBodies(Input input,Index index,uint zipCrc,string assets){
        long position=0;string script=null;byte[] soundTemplate=null;
        foreach(var f in index.files.Values.OrderBy(e=>e.offset).ThenBy(e=>e.length)){
            if(f.length>0){
                Require(f.offset>=position,"Перекрываются ресурсы пакета.");
                input.ReadBody(f.offset-position,null);position=(long)f.offset+f.length;
            }
            uint crc=f.preloadCrc;
            bool readScript=f.path==Widgets&&f.length<256*1024;
            if(f.path==LiveScript){
                Require(f.length<=5*1024*1024,"Сценарий смены фона слишком велик.");
                readScript=true;
            }
            byte[] header=null;int copied=0;
            if(AnnouncerSounds.IsSound(f.path)){
                if(soundTemplate==null)soundTemplate=File.ReadAllBytes(Path.Combine(assets,"..","modules","announcer-pcm.header"));
                header=new byte[soundTemplate.Length];
                if(f.scriptPrefix!=null){copied=Math.Min(header.Length,f.scriptPrefix.Length);Array.Copy(f.scriptPrefix,header,copied);}
            }
            bool panel=IsPlayResource(f.path);
            if(panel&&f.size>MaxPanelSize)index.playIssue=MergePlayIssue(index.playIssue,"unknown");
            using(var content=readScript||(panel&&f.size<=MaxPanelSize)?new MemoryStream():null){
                if(content!=null&&f.scriptPrefix!=null)content.Write(f.scriptPrefix,0,f.scriptPrefix.Length);
                input.ReadBody(f.length,(b,n)=>{
                    crc=Update(crc,b,0,n);if(content!=null)content.Write(b,0,n);
                    if(header!=null&&copied<header.Length){
                        int take=Math.Min(n,header.Length-copied);Buffer.BlockCopy(b,0,header,copied,take);copied+=take;
                    }
                });
                if(header!=null)AnnouncerSounds.Validate(header,soundTemplate,(long)f.length+(f.scriptPrefix==null?0:f.scriptPrefix.Length));
                Require((crc^0xffffffffu)==f.crc,"CRC не совпадает у ресурса "+f.path);
                if(panel&&content!=null){
                    index.playIssue=MergePlayIssue(index.playIssue,ClassifyPlayPanel(f.path,content.ToArray()));
                }else if(content!=null){
                    string source=Encoding.UTF8.GetString(content.ToArray());
                    if(f.path==LiveScript)CheckLiveMovies(index,source);
                    else script=source;
                }
            }
        }
        input.ReadBody(index.dataLength-position+index.tail,null);
        Require((input.crc^0xffffffffu)==zipCrc,"CRC пакета расходится с каталогом ZIP.");
        return script;
    }
    sealed class LiveConfig {
        public int[] buttons {get;set;}
        public LiveScene[] scenes {get;set;}
        public LiveRule[] rules {get;set;}
    }
    sealed class LiveScene {public string movie {get;set;}}
    sealed class LiveRule {public int target {get;set;}}
    static void CheckLiveMovies(Index index,string source){
        const string left="/*DS_LIVE_BEGIN*/",right="/*DS_LIVE_END*/";
        int a=source.IndexOf(left,StringComparison.Ordinal);
        int b=source.LastIndexOf(right,StringComparison.Ordinal);
        Require(a>=0&&b>a+left.Length,"В пакете отсутствует описание живых сцен.");
        var serializer=new JavaScriptSerializer{MaxJsonLength=4*1024*1024};
        var config=serializer.Deserialize<LiveConfig>(source.Substring(a+left.Length,b-a-left.Length));
        Require(config!=null&&config.scenes!=null&&config.scenes.Length>0&&config.scenes[0]!=null&&config.scenes[0].movie=="lobby"&&config.rules!=null,"Не задана обычная сцена.");
        var movies=new HashSet<string>(StringComparer.Ordinal);
        // Rule targets and the default scene need not appear in the picker.
        if(config.buttons!=null){
            Require(config.buttons.Length<=MaxBackgroundButtons,"В меню Dota можно выбрать до "+MaxBackgroundButtons+" фонов.");
            Require(config.buttons.Distinct().Count()==config.buttons.Length&&config.buttons.All(i=>i>=0&&i<config.scenes.Length),"Список кнопок фона повреждён.");
            index.backgroundButtons=config.buttons.Length;
        }
        foreach(var scene in config.scenes){
            Require(scene!=null&&scene.movie!=null,"Не задан фон сцены.");
            string path="panorama/videos/dota_studio/"+scene.movie+".webm";
            Require((path==Movie||LiveMovie.IsMatch(path))&&index.files.ContainsKey(path),"В пакете отсутствует фон сцены.");
            movies.Add(path);
        }
        Require(config.rules.All(r=>r!=null&&r.target>=0&&r.target<config.scenes.Length),"Правило ссылается на отсутствующую сцену.");
        Require(index.files.Keys.Where(p=>LiveMovie.IsMatch(p)).All(movies.Contains),"В пакете есть лишний фон.");
    }
    static string IdentifyMovie(Index index,string assets){
        if(index.files.ContainsKey(LiveScript))return "Автосмена в Dota · видеофайлов: "+(1+index.files.Keys.Count(p=>LiveMovie.IsMatch(p)))
            +(index.backgroundButtons>0?" · фонов в меню: "+index.backgroundButtons:"");
        if(!index.files.ContainsKey(Layout))return "Фон лобби в пакет не входит";
        Resource movie;if(!index.files.TryGetValue(Movie,out movie))return "Без видеофона";
        var presets=new Dictionary<string,string>{{"neutral","Графит"},{"torii","Тории"},{"aurora","Полярная ночь"},{"sunset","Медный закат"},{"tide","Лунный хранитель"},{"cinder","Пепельная корона"},{"milana","Милана Стар (с видосов)"}};
        foreach(var p in presets){
            var f=new FileInfo(Path.Combine(assets,p.Key+".webm"));
            if(!f.Exists||f.Length!=movie.size)continue;
            using(var source=f.OpenRead()){
                var input=new Input(source);input.ReadBody(source.Length,null);
                if((input.crc^0xffffffffu)==movie.crc)return p.Value;
            }
        }
        return "Пользовательское видео";
    }
    static bool CompleteGroup(Index index,string[] paths){
        if(paths[0]=="resource/localization/dota_russian.txt")return index.files.ContainsKey(paths[0]);
        if(paths==Groups["Принятие матча"]&&index.files.ContainsKey(AutoAccept))return index.files.ContainsKey(paths[0]);
        return paths.All(index.files.ContainsKey);
    }
    static IEnumerable<string> WidgetNames(string script){
        const string marker="var config=";
        int start=script.IndexOf(marker,StringComparison.Ordinal);
        if(start<0)return new[]{script.Contains("StudioLocalClock")?"Часы":"Панель виджетов"};
        start+=marker.Length;
        int depth=0;
        bool quoted=false,escaped=false;
        for(int i=start;i<Math.Min(script.Length,start+16384);i++){
            char c=script[i];
            if(quoted){
                if(escaped)escaped=false;
                else if(c=='\\')escaped=true;
                else if(c=='"')quoted=false;
                continue;
            }
            if(c=='"'){quoted=true;continue;}
            if(c=='{'){depth++;continue;}
            if(c!='}'||--depth!=0)continue;
            var names=new Dictionary<string,string>{
                {"todayBalance","Итоги дня"},{"todayHero","Герой дня"},{"resultStreak","Серия исходов"},
                {"clock","Часы"},{"utcClock","Часы UTC"},{"date","Дата"},{"timer","Таймер лобби"},
                {"signature","Подпись"},{"lastFive","Пять исходов"},{"lastRanked","Последний матч"},
                {"week","За неделю"},{"candies",LegacyCounterLabel},{"patch","Обновление 7.42"},{"shop","Лавка из старой сборки"}
            };
            var config=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(script.Substring(start,i-start+1));
            var enabled=new List<string>();
            object items;
            if(config.TryGetValue("items",out items)&&items is System.Collections.IEnumerable){
                foreach(var item in (System.Collections.IEnumerable)items){
                    var fields=item as Dictionary<string,object>;
                    object key;string name;
                    if(fields!=null&&fields.TryGetValue("key",out key)&&key is string&&names.TryGetValue((string)key,out name)&&!enabled.Contains(name))enabled.Add(name);
                }
            }else{
                foreach(var pair in names){
                    object on;
                    if(config.TryGetValue(pair.Key,out on)&&Object.Equals(on,true))enabled.Add(pair.Value);
                }
            }
            return enabled.Count>0?enabled.ToArray():new[]{"Панель виджетов"};
        }
        return new[]{"Панель виджетов"};
    }
    static bool HasLegacyCounter(Index index){return CompleteGroup(index,Groups[LegacyCounterLabel]);}
    internal static bool HasLegacyCounter(string path){
        using(var stream=File.OpenRead(path)){
            var index=new Index(new Input(stream),stream.Length,false);
            return HasLegacyCounter(index);
        }
    }
    static List<string> Modules(Index index,string script,string assets){
        var modules=new List<string>();
        if(index.files.ContainsKey(Layout))modules.Add("Лобби");
        if(index.files.ContainsKey(SharedDashboard))modules.Add(IsEventMapFix(index,assets)?"Исправление карты события":"Общий фон вкладок");
        if(index.files.ContainsKey(LiveScript))modules.Add("Автосмена сцен в игре");
        if(index.files.ContainsKey(Layout)&&index.files.ContainsKey(LobbyPositions)&&!index.files.ContainsKey(PanelNav)&&!index.files.ContainsKey(PanelGuild))modules.Add("Положение панелей лобби");
        if(index.files.ContainsKey(PanelNav))modules.Add("Фон верхней навигации");
        if(index.files.ContainsKey(RankedPanel))modules.Add("Панель «Играть»");
        if(index.files.ContainsKey(PanelPlay))modules.Add("Фон кнопки «Играть»");
        if(index.files.ContainsKey(PanelPlayMotion))modules.Add("GIF кнопки «Играть»");
        if(index.files.ContainsKey(PanelGuild))modules.Add("Фон гильдии");
        if(index.files.ContainsKey(AutoAccept))modules.Add("Автопринятие");
        foreach(var g in Groups){
            if(g.Key=="Принятие матча"&&index.files.ContainsKey(AutoAccept)&&!index.files.ContainsKey(g.Value[1]))continue;
            int count=g.Value.Count(index.files.ContainsKey);
            if(count>0)modules.Add(g.Key+(!CompleteGroup(index,g.Value)?" (неполный набор)":""));
        }
        if(index.files.ContainsKey(CheckAbilityAnimations.Layout))modules.Add(index.files.Keys.Any(k=>k.StartsWith(CheckAbilityAnimations.PersonalPrefix,StringComparison.Ordinal))?"Иконки своего героя в HUD":"Анимация способностей");
        if(index.files.ContainsKey(PortraitMovie))modules.Add("Портрет героя");
        int heroCount=index.files.Keys.Count(k=>k.StartsWith(HeroMovieFolder,StringComparison.Ordinal));
        if(heroCount>0)modules.Add("Индивидуальные портреты ("+heroCount+")");
        if(index.files.ContainsKey(Widgets)){
            try{modules.AddRange(WidgetNames(script??""));}
            catch(ArgumentException){modules.Add("Панель виджетов");}
            catch(InvalidOperationException){modules.Add("Панель виджетов");}
        }
        return modules;
    }
    sealed class Item {
        public string path {get;set;}
        public string key {get;set;}
        public string title {get;set;}
    }
    sealed class CheckedPackage {
        public Index index;
        public string script;
        public string frame;
        public Item[] items;
        public Item[] abilities,heroIcons;
    }
    const string ItemPrefix="panorama/images/items/";
    const string HeroIconPrefix="panorama/images/heroes/";
    static Dictionary<string,Item> HeroIconCatalog(string assets){
        var rows=new JavaScriptSerializer().Deserialize<List<Item>>(File.ReadAllText(Path.Combine(assets,"abilities","heroes.json")));
        var icons=new Dictionary<string,Item>(StringComparer.Ordinal);
        foreach(var row in rows){
            Require(Regex.IsMatch(row.key,@"\A[a-z0-9_]+\z"),"Ошибка каталога героев.");
            row.path=HeroIconPrefix+"npc_dota_hero_"+row.key+"_png.vtex_c";
            icons.Add(row.path,row);
        }
        return icons;
    }
    const string AbilityPrefix="panorama/images/spellicons/";
    static Dictionary<string,Item> IconCatalog(string assets,string kind,string prefix){
        var json=Path.Combine(assets,kind,"catalog.json");
        Require(File.Exists(json),"Для проверки иконок нужен локальный каталог Playsin Studio.");
        Require(new FileInfo(json).Length<=4*1024*1024,"Локальный каталог иконок слишком велик.");
        var serializer=new JavaScriptSerializer{MaxJsonLength=4*1024*1024};
        var rows=serializer.Deserialize<List<Item>>(File.ReadAllText(json,Utf8));
        var paths=new Dictionary<string,Item>(StringComparer.Ordinal);
        var keys=new HashSet<string>(StringComparer.Ordinal);
        Require(rows!=null&&rows.Count>0&&rows.Count<=10000,"Каталог иконок повреждён.");
        foreach(var row in rows){
            Require(row!=null&&row.path!=null&&row.path.StartsWith(prefix,StringComparison.Ordinal)&&row.path.EndsWith(".vtex_c",StringComparison.Ordinal)
                &&!String.IsNullOrWhiteSpace(row.key)&&!String.IsNullOrWhiteSpace(row.title)&&!paths.ContainsKey(row.path)&&keys.Add(row.key),"Некорректная запись каталога иконок.");
            paths.Add(row.path,row);
        }
        return paths;
    }
    static string CheckFrame(Index index,string assets){
        Resource scaleStyle;
        string scale=null;
        if(index.files.TryGetValue(HudScaleStyle,out scaleStyle)){
            var catalogPath=Path.Combine(assets,"..","modules","hud-scale-manifest.json");
            var variants=new JavaScriptSerializer().Deserialize<Dictionary<string,uint>>(File.ReadAllText(catalogPath));
            scale=variants.Where(pair=>pair.Value==scaleStyle.crc).Select(pair=>pair.Key+"%").SingleOrDefault();
            Require(scale!=null,"Неизвестный масштаб HUD.");
        }
        Resource layout,style;
        bool hasLayout=index.files.TryGetValue(HudLayout,out layout);
        bool hasStyle=index.files.TryGetValue(HudStyle,out style);
        bool overlay=index.files.ContainsKey(HudOverlay);
        var portrait=CheckPortraitFrame(index,assets);
        if(!hasLayout&&!hasStyle&&!overlay)return scale==null?portrait:(portrait??"Штатный")+" · "+scale;
        Require(hasLayout&&hasStyle,"Неполный набор ресурсов полной рамки HUD.");
        string catalog=Path.Combine(assets,"..","modules","hud-full-manifest.json");
        var frames=new JavaScriptSerializer().Deserialize<Dictionary<string,uint[]>>(File.ReadAllText(catalog));
        var names=new Dictionary<string,string>{{"mono","Монохром"},{"forge","Латунь"},{"glacier","Ледник"},{"jade","Нефрит"},{"custom","Своя рамка"}};
        foreach(var frame in frames){
            Require(names.ContainsKey(frame.Key)&&frame.Value!=null&&frame.Value.Length==2,"Повреждён каталог полных рамок.");
            if(layout.crc!=frame.Value[0]||style.crc!=frame.Value[1])continue;
            bool custom=frame.Key=="custom";
            Require(overlay==custom,"Набор текстур не соответствует выбранной рамке HUD.");
            Require(custom?portrait==null:portrait==names[frame.Key],"Верхние слои HUD и портрет взяты из разных вариантов.");
            return names[frame.Key]+(scale==null?"":" · "+scale);
        }
        throw new InvalidDataException("Неизвестная пара ресурсов полной рамки HUD.");
    }
    static string CheckPortraitFrame(Index index,string assets){
        bool movie=index.files.ContainsKey(PortraitMovie);
        Resource xml,css;
        bool hasXml=index.files.TryGetValue(PortraitLayout,out xml);
        bool hasCss=index.files.TryGetValue(PortraitStyle,out css);
        var heroFiles=index.files.Keys.Where(k=>k.StartsWith(HeroMovieFolder,StringComparison.Ordinal)).ToArray();
        bool hasScript=index.files.ContainsKey(HeroScript);
        if(hasScript||heroFiles.Length>0||hasXml&&hasCss){
            string manifestPath=Path.Combine(assets,"..","modules","hero-portrait-manifest.json");
            if(hasScript||heroFiles.Length>0||File.Exists(manifestPath)){
                var json=new JavaScriptSerializer();
                var variants=json.Deserialize<Dictionary<string,uint[]>>(File.ReadAllText(manifestPath));
                var matches=variants.Where(v=>hasXml&&hasCss&&v.Value[0]==xml.crc&&v.Value[1]==css.crc).Select(v=>v.Key).ToArray();
                bool part=variants.Any(v=>(hasXml&&v.Value[0]==xml.crc)||(hasCss&&v.Value[1]==css.crc));
                if(part||hasScript||heroFiles.Length>0){
                    Require(matches.Length==1&&hasScript&&heroFiles.Length>0,"Неполный набор индивидуальных портретов.");
                    string variant=matches[0];
                    Require(variant.EndsWith("-common",StringComparison.Ordinal)==movie,"Общий портрет не соответствует назначенному комплекту.");
                    var heroes=json.Deserialize<List<Item>>(File.ReadAllText(Path.Combine(assets,"abilities","heroes.json")));
                    var expected=new HashSet<string>(heroes.Select(h=>HeroMovieFolder+h.key+".webm"),StringComparer.Ordinal);
                    Require(heroFiles.All(expected.Contains),"В VPK есть портрет неизвестного героя.");
                    var keys=heroFiles.Select(path=>Path.GetFileNameWithoutExtension(path)).OrderBy(key=>key,StringComparer.Ordinal).ToArray();
                    var script=File.ReadAllBytes(Path.Combine(assets,"..","modules","hero-portrait.vjs_c"));
                    const string marker="/*DS_HERO_KEYS*/";
                    int start=Encoding.ASCII.GetString(script).IndexOf(marker,StringComparison.Ordinal)+marker.Length;
                    var config=Encoding.ASCII.GetBytes(json.Serialize(keys).PadRight(4096));
                    Require(start>=marker.Length&&start+4096<=script.Length&&config.Length==4096,"Повреждён шаблон портретов.");
                    Buffer.BlockCopy(config,0,script,start,4096);
                    Require(index.files[HeroScript].crc==~Update(UInt32.MaxValue,script,0,script.Length),"Список героев в сценарии не соответствует видео в VPK.");
                    return variant.StartsWith("mono")?"Монохром":variant.StartsWith("forge")?"Латунь":variant.StartsWith("jade")?"Нефрит":variant.StartsWith("glacier")?"Ледник":null;
                }
            }
        }
        if(!hasXml&&!hasCss&&!movie)return null;
        Require(hasXml&&hasCss,"Неполный набор ресурсов рамки HUD или портрета героя.");
        string manifest=Path.Combine(assets,"..","modules","hud-manifest.json");
        if(File.Exists(manifest)){
            var names=new Dictionary<string,string>{{"mono","Монохром"},{"forge","Латунь"},{"glacier","Ледник"},{"jade","Нефрит"}};
            var variants=new JavaScriptSerializer().Deserialize<Dictionary<string,Dictionary<string,uint[]>>>(File.ReadAllText(manifest));
            bool usesFramePart=false;
            foreach(var variant in variants){
                foreach(var mode in variant.Value){
                    uint[] pair=mode.Value;
                    Require(pair!=null&&pair.Length==2&&names.ContainsKey(variant.Key),"Повреждён каталог рамок HUD.");
                    bool sameLayout=xml.crc==pair[0],sameStyle=css.crc==pair[1];
                    if(sameLayout&&sameStyle&&(mode.Key=="movie")==movie)return names[variant.Key];
                    usesFramePart|=sameLayout||sameStyle;
                }
            }
            Require(!usesFramePart,"Ресурсы рамки HUD и портрета взяты из разных вариантов.");
        }
        Require(movie,"Неизвестный вариант рамки HUD или отсутствует видео портрета.");
        return null; // Classic portrait-only packages contain layout, stylesheet and movie.
    }
    const string SharedDashboard="panorama/layout/dashboard.vxml_c";
    const string HeroLoadoutStyle="panorama/styles/hero_loadout_background_images.vcss_c";
    const string ProfileTabsStyle="panorama/styles/dashboard_page_profile_stats_shared.vcss_c";
    const string CarnivalStyle="panorama/styles/events/dark_carnival/dark_carnival_shared.vcss_c";
    static bool IsEventMapFix(Index index,string assets){
        if(!index.files.ContainsKey(SharedDashboard))return false;
        var resource=index.files[SharedDashboard];
        byte[] stock=File.ReadAllBytes(Path.Combine(assets,"..","modules","event-map-dashboard.vxml_c"));
        return resource.size==stock.Length && resource.crc==(Update(0xffffffffu,stock,0,stock.Length)^0xffffffffu);
    }
    static Item[] CheckComposition(Index index,string assets){
        var known=new HashSet<string>(Groups.Values.SelectMany(paths=>paths),StringComparer.Ordinal){Layout,Movie,Widgets,LobbyPositions,PortraitLayout,PortraitStyle,PortraitMovie,HudLayout,HudStyle,HudOverlay,HudScaleStyle};
        if(index.files.ContainsKey(SharedDashboard)){
            known.Add(SharedDashboard);
            if(!IsEventMapFix(index,assets)){
                Require(index.files.ContainsKey(Layout)&&index.files.ContainsKey(Movie)&&index.files.ContainsKey(LobbyPositions),"Для общего фона вкладок нужны лобби, ролик и стиль панели.");
                known.Add(HeroLoadoutStyle);
                known.Add(ProfileTabsStyle);
                known.Add(CarnivalStyle);
            }
        }
        if(index.files.ContainsKey(RankedPanel))known.UnionWith(new[]{"panorama/styles/lobby.vcss_c","panorama/styles/lobby_browser.vcss_c"});
        known.Add(AutoAccept);
        const string profileHistory="panorama/layout/dashboard_page_profile_hero_stats.vxml_c";
        const string rankEditor="panorama/scripts/playsin_rank_editor.vjs_c";
        bool legacyHistory=CompleteGroup(index,Groups["MMR в истории матчей"]);
        bool hasEditor=index.files.ContainsKey(rankEditor);
        Require(index.files.ContainsKey(profileHistory)==(hasEditor||legacyHistory),"Неполный комплект ресурсов истории профиля.");
        if(hasEditor)Require(CompleteGroup(index,Groups["Свои ПТС и ранг"]),"Нет ресурсов редактора своего рейтинга.");
        known.Add(profileHistory);
        known.Add(rankEditor);
        const string battlePage="panorama/layout/dashboard_page_profile_battle_stats.vxml_c";
        const string battleScript="panorama/scripts/playsin_history_battle.vjs_c";
        if(index.files.ContainsKey(battlePage)||index.files.ContainsKey(battleScript)){
            Require(index.files.ContainsKey(battlePage)&&index.files.ContainsKey(battleScript)&&CompleteGroup(index,Groups["MMR в истории матчей"]),"Неполный набор для чтения боевой статистики.");
            known.Add(battlePage);known.Add(battleScript);
        }
        if(CompleteGroup(index,Groups["Свои ПТС и ранг"]))known.Add(ProfileTabsStyle);
        known.Add("panorama/images/dota_studio/home_logo_png.vtex_c");
        if(index.files.ContainsKey(AutoAccept))Require(index.files.ContainsKey(Groups["Принятие матча"][0]),"Нет окна автопринятия.");
        known.UnionWith(new[]{RankedPanel,PlayStyle,PanelNav,PanelPlay,PanelGuild,PlayLayout,PanelPlayMotion});
        bool live=index.files.ContainsKey(LiveScript);
        Require(live==index.files.ContainsKey(LiveStyle)&&(!live||(index.files.ContainsKey(Layout)&&index.files.ContainsKey(Movie)&&!index.files.ContainsKey(Widgets))),"Неполный набор для автоматической смены сцен.");
        if(live){
            known.Add(LiveScript);known.Add(LiveStyle);
            known.UnionWith(index.files.Keys.Where(p=>LiveMovie.IsMatch(p)));
        }
        Require(index.files.Count>0,"В пакете нет ресурсов.");
        bool ranked=index.files.ContainsKey(RankedPanel);
        bool staticPlay=index.files.ContainsKey(PanelPlay),animatedPlay=index.files.ContainsKey(PanelPlayMotion);
        Require(!(staticPlay&&animatedPlay)&&(staticPlay||animatedPlay||ranked)==index.files.ContainsKey(PlayStyle),"Для фона кнопки «Играть» нужны одна текстура и соответствующий стиль.");
        Require((animatedPlay||ranked)==index.files.ContainsKey(PlayLayout),"Для GIF кнопки «Играть» требуется игровой слой анимации.");
        Require(!(staticPlay||animatedPlay)||index.files.ContainsKey(Layout),"Для оформления кнопки требуется лобби.");
        Require((!index.files.ContainsKey(PanelNav)&&!index.files.ContainsKey(PanelGuild))||index.files.ContainsKey(LobbyPositions),"Для оформления гильдии и навигации требуется стиль главного меню.");
        CheckAbilityAnimations.Validate(index.files.Keys,assets);
        Dictionary<string,Item> itemsCatalog=null,abilitiesCatalog=null,heroIconCatalog=null;
        Dictionary<string,string> soundCatalog=null;
        var voiceHeroes=new HashSet<string>(index.files.Keys.Where(p=>p.StartsWith("sounds/ps/",StringComparison.Ordinal)).Select(p=>p.Split('/')[2]));
        foreach(var hero in voiceHeroes){
            var ev="soundevents/voscripts/game_sounds_vo_"+hero+".vsndevts_c";
            Require(index.files.ContainsKey(ev),"Отсутствует таблица реплик героя.");known.Add(ev);
        }
        var items=new List<Item>();
        foreach(var path in index.files.Keys){
            if(AnnouncerSounds.IsSound(path)){
                if(soundCatalog==null)soundCatalog=AnnouncerSounds.Catalog(assets);
                Require(soundCatalog.ContainsKey(path),"Звуковое событие отсутствует в каталоге.");continue;
            }
            if(Regex.IsMatch(path,@"^panorama/images/dota_studio/widget_[0-9]+_[0-9]+_[0-9]+\.vtex_c$")&&(live||index.files.ContainsKey(Widgets)))continue;
            if(known.Contains(path)||path==HeroScript||path.StartsWith(HeroMovieFolder,StringComparison.Ordinal)||CheckAbilityAnimations.IsKnownPath(path))continue;
            Dictionary<string,Item> catalog;
            if(path.StartsWith(ItemPrefix,StringComparison.Ordinal)){
                catalog=itemsCatalog??(itemsCatalog=IconCatalog(assets,"items",ItemPrefix));
            }else if(path.StartsWith(CheckAbilityAnimations.PersonalPrefix,StringComparison.Ordinal)){
                catalog=abilitiesCatalog??(abilitiesCatalog=IconCatalog(assets,"abilities",AbilityPrefix));
                Item personal;
                Require(catalog.TryGetValue(AbilityPrefix+path.Substring(CheckAbilityAnimations.PersonalPrefix.Length),out personal),"Личная иконка отсутствует в каталоге способностей.");
                items.Add(new Item{path=path,key=personal.key,title=personal.title});
                continue;
            }else if(path.StartsWith(HeroIconPrefix,StringComparison.Ordinal)){
                catalog=heroIconCatalog??(heroIconCatalog=HeroIconCatalog(assets));
            }else if(path.StartsWith(AbilityPrefix,StringComparison.Ordinal)){
                catalog=abilitiesCatalog??(abilitiesCatalog=IconCatalog(assets,"abilities",AbilityPrefix));
            }else throw new InvalidDataException("Неизвестный ресурс в пакете: "+path);
            Item row;
            Require(catalog.TryGetValue(path,out row),"Путь иконки отсутствует в каталоге: "+path);
            items.Add(row);
        }
        Require(!index.files.ContainsKey("panorama/styles/showcase/mini_showcase.vcss_c")||index.files.ContainsKey("panorama/styles/friend_menu.vcss_c"),"Для прозрачного профиля требуется стиль друзей.");
        if(!index.files.ContainsKey(Layout)){
            Require(!index.files.ContainsKey(Movie)&&!index.files.ContainsKey(Widgets),"Для фона и виджетов требуется ресурс лобби.");
            Require(ranked||!index.files.ContainsKey(LobbyPositions),"Для стиля главного меню требуется лобби или панель «Играть».");
        }
        foreach(var g in Groups){
            Require(!g.Value.Any(index.files.ContainsKey)||CompleteGroup(index,g.Value),"В пакете неполный набор ресурсов: "+g.Key+".");
        }
        return items.OrderBy(i=>i.title,StringComparer.OrdinalIgnoreCase).ThenBy(i=>i.key,StringComparer.Ordinal).ToArray();
    }
    // Keep a single read-only file handle from validation through the optional install callback.
    static CheckedPackage ReadPackage(string zip,string assets,bool itemsOnly,Action<ZipArchiveEntry,Index> validated,string backupMarker=null){
        using(var file=new FileStream(zip,FileMode.Open,FileAccess.Read,FileShare.Read)){
            uint crc=ExpectedZipCrc(file);file.Position=0;
            using(var archive=new ZipArchive(file,ZipArchiveMode.Read)){
                var entry=archive.GetEntry(EntryName);
                Require(entry!=null&&entry.Length>=28,"В ZIP нет полного файла pak02_dir.vpk.");
                Require(entry.Length<=512L*1024*1024,"Размер VPK больше 512 МиБ. Укоротите ролики или исключите часть фонов и пересоберите пакет.");
                Require(archive.Entries.Count(e=>IsVpk(e.FullName))==1,"В ZIP несколько VPK. Чтобы не потерять часть сборки, применяйте ZIP с одним pak02.");
                var result=new CheckedPackage();
                using(var stream=entry.Open()){
                    var input=new Input(stream);
                    result.index=new Index(input,entry.Length,true);
                    var icons=CheckComposition(result.index,assets);
                    result.items=icons.Where(row=>row.path.StartsWith(ItemPrefix,StringComparison.Ordinal)).ToArray();
                    result.heroIcons=icons.Where(row=>row.path.StartsWith(HeroIconPrefix,StringComparison.Ordinal)).ToArray();
                    result.abilities=icons.Where(row=>row.path.StartsWith(AbilityPrefix,StringComparison.Ordinal)||row.path.StartsWith(CheckAbilityAnimations.PersonalPrefix,StringComparison.Ordinal)).ToArray();
                    result.frame=CheckFrame(result.index,assets);
                    Require(!itemsOnly||(result.items.Length>0&&result.items.Length==result.index.files.Count),"Для прямого применения выберите пакет только с иконками предметов.");
                    result.script=CheckBodies(input,result.index,crc,assets);
                    Require(stream.ReadByte()==-1,"Обнаружены лишние данные после VPK.");
                }
                if(validated!=null){
                    Require(!HasLegacyPostGame(result.index),PostGameWarning);
                    string issue=result.index.playIssue;
                    if(issue=="old"||issue=="levels"){
                        // Permit only an explicit rollback to Studio's verified backup.
                        Require(backupMarker!=null&&IgnoreCase.Equals(Path.GetFullPath(zip),MenuBackup.Latest(backupMarker)),PanelWarning(issue));
                        MenuBackup.Verify(zip);
                    }
                    validated(entry,result.index);
                }
                return result;
            }
        }
    }
    internal static void WithValidatedEntry(string zip,string assets,bool itemsOnly,Action<ZipArchiveEntry> install){
        ReadPackage(zip,assets,itemsOnly,install==null?null:new Action<ZipArchiveEntry,Index>((entry,index)=>install(entry)));
    }
    internal static void WithValidatedEntry(string zip,string assets,bool itemsOnly,string dest,Action<ZipArchiveEntry,string> install,string backupMarker=null){
        ReadPackage(zip,assets,itemsOnly,(entry,index)=>{
            var report=Scan(dest,index.files,true,null);
            if(HasLegacyCounter(index))report.warnings.Insert(0,LegacyCounterWarning);
            if(index.playIssue!=null)report.warnings.Insert(0,PanelWarning(index.playIssue));
            install(entry,report.InstallWarning());
        },backupMarker);
    }
    internal static object Analyze(string zip,string game,string assets){
        return AnalyzeStudio(zip,game,assets,null);
    }
    static object AnalyzeStudio(string zip,string game,string assets,string data){
        var package=ReadPackage(zip,assets,false,null);
        var index=package.index;
        var report=game==null?new Comparison():Scan(MenuPack.Slot(game),index.files,true,null);
        if(HasLegacyPostGame(index))report.warnings.Add(PostGameWarning);
        if(HasLegacyCounter(index))report.warnings.Add(LegacyCounterWarning);
        if(index.playIssue!=null)report.warnings.Add(PanelWarning(index.playIssue));
        if(game!=null&&data!=null)report.CheckOwner(MenuPack.Slot(game),data);
        var modules=Modules(index,package.script,assets);
        if(package.frame!=null)modules.Add("Рамка HUD · "+package.frame);
        if(package.heroIcons.Length>0)modules.Add("Иконки героев ("+package.heroIcons.Length+"): "+String.Join(", ",package.heroIcons.Select(i=>i.title)));
        if(package.abilities.Length>0)modules.Add("Способности ("+package.abilities.Length+"): "+String.Join(", ",package.abilities.Select(i=>i.title)));
        var soundPaths=index.files.Keys.Where(AnnouncerSounds.IsSound).ToArray();
        if(soundPaths.Length>0){
            var titles=AnnouncerSounds.Catalog(assets);
            modules.Add("Звуки ("+soundPaths.Length+") · "+String.Join(", ",soundPaths.Select(path=>titles[path])));
        }
        if(package.items.Length>0){
            var repeated=new HashSet<string>(package.items.GroupBy(i=>i.title,StringComparer.OrdinalIgnoreCase).Where(g=>g.Count()>1).Select(g=>g.Key),StringComparer.OrdinalIgnoreCase);
            var names=package.items.Select(i=>repeated.Contains(i.title)?i.title+" ["+i.key+"]":i.title);
            modules.Add("Предметы ("+package.items.Length+"): "+String.Join(", ",names));
        }
        return new {type="packInspection",state="ok",file=Path.GetFileName(zip),count=index.files.Count,theme=IdentifyMovie(index,assets),
            modules=modules,items=package.items,abilities=package.abilities,heroIcons=package.heroIcons,compared=game!=null,
            scanned=report.scanned,slots=report.slots,warnings=report.warnings,target=report.target,replacement=report.replacement};
    }
    internal static string InstalledReport(string game,string data){
        string path=MenuPack.Slot(game);
        if(InstalledModsManager.Disabled(path))return File.Exists(path)?"Обнаружены две версии pak02. Проверьте раздел «Мои моды».":"Пакет pak02 отключён. Включите его в разделе «Мои моды».";
        if(!File.Exists(path))return "Файл не найден: "+path;
        if((File.GetAttributes(path)&FileAttributes.ReparsePoint)!=0)return "Файл pak02 является ссылкой. Сравнение пропущено.";
        var lines=new List<string>{path};
        var state=MenuPack.SlotState(path,Path.Combine(data,"menu-owned.txt"));
        lines.Add(state=="installed"?"Контрольная сумма совпадает с последней установкой студии.":"Файл отличается от последней установки студии или установлен вручную.");
        using(var file=File.OpenRead(path)){
            var index=new Index(new Input(file),file.Length,false);
            string issue=ReadPlayIssue(file,index);
            if(issue!=null)lines.Add(PanelWarning(issue));
            lines.Add("Размер: "+(file.Length/1024.0).ToString("N0")+" КиБ. Ресурсов: "+index.files.Count+". Разметка лобби: "+(index.files.ContainsKey(Layout)?"есть":"отсутствует")+". Видеофон лобби: "+(index.files.ContainsKey(Movie)?"есть":"отсутствует")+".");
            bool eventFix=index.files.ContainsKey(SharedDashboard)&&IsEventMapFix(index,Path.Combine(StudioInterface.Folder,"assets"));
            if(eventFix)lines.Add("Исправление карты события включено.");
            lines.Add("Общий фон вкладок: "+(index.files.ContainsKey(SharedDashboard)&&!eventFix?"есть":"выключен")+
                ". Фон за героем: "+(index.files.ContainsKey("panorama/styles/hero_loadout_background_images.vcss_c")?"есть":"штатный")+
                ". Панель «Играть»: "+(index.files.ContainsKey(PlayStyle)||index.files.ContainsKey(PlayLayout)?"изменена":"штатная")+".");
            var report=Scan(path,index.files,false,path);
            foreach(var slot in report.slots)lines.Add(slot.Summary());
            lines.AddRange(report.warnings);
            if(report.slots.Count==0&&report.warnings.Count==0)lines.Add("Пересечений с другими пакетами в dota_russian нет. Проверено пакетов — "+report.scanned+".");
        }
        var manifest=Path.GetFullPath(Path.Combine(game,"..","..","appmanifest_570.acf"));
        if(File.Exists(manifest)){
            var matches=Regex.Matches(File.ReadAllText(manifest),"\"language\"\\s+\"([^\"]+)\"");
            var languages=matches.Cast<Match>().Select(m=>m.Groups[1].Value).Distinct().ToArray();
            if(languages.Length>0)lines.Add("Язык в манифесте Steam: "+String.Join(", ",languages)+".");
        }
        string boot=Path.Combine(game,"game","dota","cfg","boot.vcfg");
        if(File.Exists(boot)){
            string config=File.ReadAllText(boot);
            var audio=Regex.Match(config,@"(?im)^\s*""AudioLanguage""\s+""([a-z_]+)""");
            var ui=Regex.Match(config,@"(?im)^\s*""UILanguage""\s+""([a-z_]+)""");
            if(ui.Success)lines.Add("Язык интерфейса в boot.vcfg: "+ui.Groups[1].Value+".");
            if(audio.Success){
                string language=audio.Groups[1].Value;
                lines.Add("Язык аудиоресурсов в boot.vcfg: "+language+"."+
                    (language.Equals("russian",StringComparison.OrdinalIgnoreCase)?"":" Для пакета в dota_russian проверьте выбор русской озвучки в настройках Доты."));
            }
        }
        lines.Add("Пакет лежит в каталоге аудиоресурсов dota_russian. Если вид остался штатным, сверьте папку игры, язык озвучки и параметры запуска в Steam. Перезапустите Доту после изменения настроек.");
        return String.Join(Environment.NewLine+Environment.NewLine,lines);
    }
    internal static async Task ShowInstalled(IWin32Window owner,string data){
        try{
            string game=MenuPack.FindGame(owner,data);if(game==null)return;
            string report=await Task.Run(()=>InstalledReport(game,data));
            MessageBox.Show(owner,report,"Проверка установленного pak02");
        }catch(Exception e){MessageBox.Show(owner,e.Message,"Проверка установленного pak02");}
    }
    static bool IsFileError(Exception ex){
        return ex is IOException||ex is UnauthorizedAccessException||ex is InvalidDataException||ex is ArgumentException||ex is System.Security.SecurityException;
    }
    static void Send(CoreWebView2 view,object message){
        view.PostWebMessageAsJson(new JavaScriptSerializer().Serialize(message));
    }
    static bool examining;
    internal static async Task Show(IWin32Window owner,string data,CoreWebView2 view){
        if(examining)return;examining=true;
        try{
            string zip;
            using(var pick=new OpenFileDialog{Title="Проверить пакет и пересечения",Filter="Пакеты Dota (*.zip, *.vpk)|*.zip;*.vpk"}){
                if(pick.ShowDialog(owner)!=DialogResult.OK)return;
                zip=pick.FileName;
            }
            string game=MenuPack.FindGame(owner,data);
            Send(view,new {type="packInspection",state="busy"});
            var result=await Task.Run(()=>Inspect(zip,game,Path.Combine(StudioInterface.Folder,"assets"),data));
            Send(view,result);
        }catch(Exception ex){Send(view,new {type="packInspection",state="error",detail=ex.Message});}
        finally{examining=false;}
    }
}
