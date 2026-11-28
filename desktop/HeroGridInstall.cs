using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;
using Microsoft.Web.WebView2.Core;

internal static class HeroGridInstall {
    const int Limit=16*1024*1024;
    static JavaScriptSerializer Json(){return new JavaScriptSerializer{MaxJsonLength=Limit};}
    static void Require(bool value,string message){if(!value)throw new InvalidDataException(message);}
    static object Field(IDictionary<string,object> obj,string key){
        object value;
        Require(obj!=null&&obj.TryGetValue(key,out value),"В сетке отсутствует поле "+key);
        return obj[key];
    }
    static object[] ArrayField(IDictionary<string,object> obj,string key){
        var items=Field(obj,key) as object[];Require(items!=null,"Ожидался список "+key);return items;
    }
    static double Number(object value){
        Require(value is int||value is long||value is double||value is decimal,"Некорректное число в сетке.");
        var n=Convert.ToDouble(value,CultureInfo.InvariantCulture);
        Require(!double.IsNaN(n)&&!double.IsInfinity(n),"Некорректное число в сетке.");return n;
    }
    static string Name(IDictionary<string,object> obj,string key){
        var s=Field(obj,key) as string;Require(s!=null&&s.Length<=4096,"Некорректная подпись в сетке.");return s;
    }
    internal static IDictionary<string,object> Parse(string message){
        var config=Field(Json().DeserializeObject(message) as IDictionary<string,object>,"config") as IDictionary<string,object>;
        Require(!String.IsNullOrWhiteSpace(Name(config,"config_name")),"У сетки нет названия.");
        var groups=ArrayField(config,"categories");Require(groups.Length>0&&groups.Length<=24000,"Некорректное количество групп.");
        foreach(var entry in groups){
            var group=entry as IDictionary<string,object>;Name(group,"category_name");
            foreach(var key in new[]{"x_position","y_position","width","height"})Number(Field(group,key));
            foreach(var id in ArrayField(group,"hero_ids")){var n=Number(id);Require(n>=0&&n==Math.Truncate(n)&&n<=65535,"Некорректный номер героя.");}
        }
        return config;
    }
    internal static string Merge(string file,string backupDir,IDictionary<string,object> config){
        var json=Json();bool exists=File.Exists(file);
        if(exists)Require(new FileInfo(file).Length<=Limit,"Файл сеток слишком велик для безопасного добавления.");
        var original=exists?File.ReadAllBytes(file):null;
        var root=exists?json.DeserializeObject(new UTF8Encoding(false,true).GetString(original).TrimStart('\uFEFF')) as IDictionary<string,object>:new Dictionary<string,object>{{"version",3},{"configs",new object[0]}};
        Require(Number(Field(root,"version"))==3,"Неизвестная версия файла сеток. Файл сохранён без изменений.");
        var configs=ArrayField(root,"configs").ToList();
        var names=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach(var item in configs){
            var current=item as IDictionary<string,object>;names.Add(Name(current,"config_name"));
            string currentName=Name(current,"config_name"), requested=Name(config,"config_name");
            if((currentName==requested||Regex.IsMatch(currentName,"^"+Regex.Escape(requested)+@" \(\d+\)$"))&&
                json.Serialize(Field(current,"categories"))==json.Serialize(Field(config,"categories")))return "Эта сетка уже есть в Доте.";
        }
        var title=Name(config,"config_name");var added=new Dictionary<string,object>(config);
        for(int suffix=2;names.Contains((string)added["config_name"]);suffix++)added["config_name"]=title+" ("+suffix+")";
        configs.Add(added);root["configs"]=configs;
        string payload=json.Serialize(root);Require(Encoding.UTF8.GetByteCount(payload)<=Limit,"Общий файл сеток превышает 16 МиБ.");
        Directory.CreateDirectory(Path.GetDirectoryName(file));var temp=file+"."+Guid.NewGuid().ToString("N")+".tmp";
        try{
            File.WriteAllText(temp,payload,new UTF8Encoding(false));
            if(exists){
                Directory.CreateDirectory(backupDir);
                Require(File.ReadAllBytes(file).SequenceEqual(original),"Сетки изменились. Откройте раздел ещё раз.");
                var backup=Path.Combine(backupDir,Guid.NewGuid().ToString("N")+".json");
                File.WriteAllBytes(backup,original);
                File.Replace(temp,file,null);
            }else File.Move(temp,file);
        }finally{if(File.Exists(temp))File.Delete(temp);}
        return "Добавлена сетка «"+added["config_name"]+"». В Доте откройте «Герои → Сортировка».";
    }
    static string SelectAccount(IWin32Window parent){
        var steam=Registry.GetValue(@"HKEY_CURRENT_USER\Software\Valve\Steam","SteamPath",null) as string;
        if(String.IsNullOrWhiteSpace(steam))steam=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),"Steam");
        var users=Path.Combine(steam,"userdata");
        var dirs=Directory.Exists(users)?Directory.GetDirectories(users).Where(d=>Regex.IsMatch(Path.GetFileName(d),@"^\d+$")&&Directory.Exists(Path.Combine(d,"570"))).OrderBy(d=>d).ToArray():new string[0];
        Require(dirs.Length>0,"Сначала откройте Доту в нужном аккаунте Steam. Сетку также можно скачать в JSON.");
        using(var dlg=new Form{Text="Добавить сетку героев",ClientSize=new Size(423,150),StartPosition=FormStartPosition.CenterParent,FormBorderStyle=FormBorderStyle.FixedDialog,MaximizeBox=false,MinimizeBox=false}){
            var label=new Label{Text="Выберите аккаунт Steam по его ID друга",Left=16,Top=17,AutoSize=true};
            var list=new ComboBox{Left=16,Top=45,Width=390,DropDownStyle=ComboBoxStyle.DropDownList};
            list.Items.AddRange(dirs.Select(d=>Path.GetFileName(d)).ToArray());if(dirs.Length==1)list.SelectedIndex=0;
            var ok=new Button{Text="Добавить",Left=220,Top=96,Width=90,DialogResult=DialogResult.OK,Enabled=list.SelectedIndex>=0};
            list.SelectedIndexChanged+=(s,e)=>ok.Enabled=list.SelectedIndex>=0;
            var cancel=new Button{Text="Отмена",Left=318,Top=96,Width=88,DialogResult=DialogResult.Cancel};
            dlg.Controls.AddRange(new Control[]{label,list,ok,cancel});dlg.AcceptButton=ok;dlg.CancelButton=cancel;
            return dlg.ShowDialog(parent)==DialogResult.OK?dirs[list.SelectedIndex]:null;
        }
    }
    internal static void Install(IWin32Window parent,CoreWebView2 view,string data,string message){
        string result;bool ok=false;
        try{
            var config=Parse(message);var dir=SelectAccount(parent);
            if(dir==null)result="Установка отменена.";
            else{
                var running=Process.GetProcessesByName("dota2");try{Require(running.Length==0,"Закройте Доту перед добавлением сетки.");}finally{foreach(var p in running)p.Dispose();}
                result=Merge(Path.Combine(dir,"570","remote","cfg","hero_grid_config.json"),Path.Combine(data,"GridBackups",Path.GetFileName(dir)),config);ok=true;
            }
        }catch(Exception ex){result=ex.Message;}
        view.PostWebMessageAsJson(Json().Serialize(new {type="heroGridInstalled",message=result,ok=ok}));
    }
}
