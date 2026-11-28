using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;

internal static class CheckAbilityAnimations {
    internal const string Layout="panorama/layout/hud/dota_hud_ability_panel.vxml_c";
    internal const string Style="panorama/styles/hud/dota_hud_ability_panel.vcss_c";
    internal const string PersonalPrefix="panorama/images/dota_studio/personal_abilities/";
    const string Prefix="panorama/images/dota_studio/ability_motion/";
    static readonly Regex Sheet=new Regex("^"+Regex.Escape(Prefix)+"[0-9a-f]{64}_png\\.vtex_c$",RegexOptions.CultureInvariant);
    internal static bool IsKnownPath(string path){
        return path==Layout || path==Style || Sheet.IsMatch(path);
    }
    sealed class Ability{
        public string key {get;set;}
        public string path {get;set;}
    }
    internal static void Validate(IEnumerable<string> paths,string assets){
        var files=new HashSet<string>(paths,StringComparer.Ordinal);
        var sheets=files.Where(k=>Sheet.IsMatch(k)).ToArray();
        bool personal=files.Any(k=>k.StartsWith(PersonalPrefix,StringComparison.Ordinal));
        if(!files.Contains(Layout)&&!files.Contains(Style)&&sheets.Length==0&&!personal)return;
        if(!files.Contains(Layout)||!files.Contains(Style)||(!personal&&sheets.Length==0)||sheets.Length>8)
            throw new InvalidDataException(personal?"Личным иконкам нужны макет и таблица стилей. Проверьте состав и число анимаций.":"Анимации способностей нужны игровой макет, таблица стилей и от одного до восьми листов кадров.");
        if(personal&&files.Any(k=>k.StartsWith("panorama/images/spellicons/",StringComparison.Ordinal)))
            throw new InvalidDataException("Пакет личных иконок содержит глобальную замену способности.");
        var catalogFile=new FileInfo(Path.Combine(assets,"abilities","catalog.json"));
        if(!catalogFile.Exists||catalogFile.Length>4*1024*1024)throw new InvalidDataException("Недоступен локальный каталог способностей.");
        var catalog=new JavaScriptSerializer{MaxJsonLength=4*1024*1024}.Deserialize<List<Ability>>(File.ReadAllText(catalogFile.FullName,Encoding.UTF8));
        if(catalog==null||catalog.Count==0||catalog.Count>10000)throw new InvalidDataException("Некорректный локальный каталог способностей.");
        var allowed=new HashSet<string>(StringComparer.Ordinal);
        using(var sha=SHA256.Create()){
            foreach(var a in catalog){
                if(a==null||String.IsNullOrEmpty(a.key)||!Regex.IsMatch(a.key,"^[a-z0-9_]+$")||a.path!="panorama/images/spellicons/"+a.key+"_png.vtex_c")
                    throw new InvalidDataException("Некорректное имя иконки способности в каталоге.");
                string path=personal?PersonalPrefix+a.key+"_png.vtex_c":a.path;
                if(!files.Contains(path))continue;
                var id=BitConverter.ToString(sha.ComputeHash(Encoding.ASCII.GetBytes(a.key))).Replace("-","").ToLowerInvariant();
                allowed.Add(Prefix+id+"_png.vtex_c");
            }
        }
        if(!sheets.All(allowed.Contains))throw new InvalidDataException("Лист анимации не соответствует основной иконке способности из локального каталога.");
    }
}
