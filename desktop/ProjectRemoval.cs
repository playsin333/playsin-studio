using System;
using System.Drawing;
using System.IO;
using System.Windows.Forms;

internal static class ProjectRemoval {
    internal static string Show(IWin32Window owner,string data){
        MenuPack.RequireClosed();
        string game=MenuPack.KnownGame(data),marker=Path.Combine(data,"menu-owned.txt");
        string dest=game==null?null:MenuPack.Slot(game);
        var font=FontPack.Status(data);
        string slot=dest==null?"unknown":MenuPack.SlotState(dest,marker);
        bool hasPack=slot=="installed",hasFont=font.state=="installed";
        if(!hasPack&&!hasFont)
            return slot=="occupied"||font.state=="changed"?"Проверенных файлов студии для отката нет. Изменённые файлы сохранены.":"Оформление Playsin Studio для удаления не найдено.";
        using(var dialog=new Form{Text="Убрать оформление из Dota",FormBorderStyle=FormBorderStyle.FixedDialog,
            BackColor=Color.FromArgb(32,35,36),ForeColor=Color.WhiteSmoke,Font=SystemFonts.MessageBoxFont,
            AutoSize=true,AutoSizeMode=AutoSizeMode.GrowAndShrink,MinimizeBox=false,MaximizeBox=false,
            ShowInTaskbar=false,StartPosition=FormStartPosition.CenterParent}){
            var rows=new TableLayoutPanel{AutoSize=true,ColumnCount=1,Padding=new Padding(16),Dock=DockStyle.Fill};
            var pack=new CheckBox{AutoSize=true,Checked=hasPack,Enabled=hasPack,Text=hasPack?"Убрать пакет студии pak02":"Пакет студии не установлен"};
            var face=new CheckBox{AutoSize=true,Checked=hasFont,Enabled=hasFont,Text=hasFont?"Вернуть прежний шрифт (сейчас "+font.currentKey+")":"Шрифт студии не установлен"};
            if(slot=="occupied")pack.Text="Слот pak02 занят другим или изменённым файлом";
            if(font.state=="changed")face.Text="Файл шрифта или его резервная копия изменились";
            rows.Controls.Add(new Label{Text="Какие изменения вернуть?",AutoSize=true,Margin=new Padding(3,1,3,10)});
            rows.Controls.Add(pack);rows.Controls.Add(face);
            var hint=new Label{AutoSize=true,MaximumSize=new Size(370,0),Margin=new Padding(3,8,3,10),Text="Пакет сохраняется в резервную копию студии. Настройки проекта остаются доступными."};
            rows.Controls.Add(hint);
            var buttons=new FlowLayoutPanel{AutoSize=true,FlowDirection=FlowDirection.RightToLeft,Dock=DockStyle.Fill};
            var cancel=new Button{Text="Отмена",AutoSize=true,DialogResult=DialogResult.Cancel};
            var apply=new Button{Text="Убрать выбранное",AutoSize=true,DialogResult=DialogResult.OK};
            foreach(var b in new[]{cancel,apply}){b.FlatStyle=FlatStyle.Flat;b.BackColor=Color.FromArgb(48,53,54);buttons.Controls.Add(b);}
            EventHandler selection=(s,e)=>apply.Enabled=pack.Checked||face.Checked;
            pack.CheckedChanged+=selection;face.CheckedChanged+=selection;
            rows.Controls.Add(buttons);dialog.Controls.Add(rows);dialog.CancelButton=cancel;dialog.AcceptButton=cancel;
            if(dialog.ShowDialog(owner)!=DialogResult.OK)return "Откат отменён.";
            return Perform(data,dest,pack.Checked,face.Checked);
        }
    }
    internal static string Perform(string data,string dest,bool pack,bool font){
        MenuPack.RequireClosed();
        if(pack)MenuPack.RemoveOwned(dest,Path.Combine(data,"menu-owned.txt"),MenuPack.RequireClosed);
        if(font){
            try{FontPack.RestoreOwned(data);}
            catch(Exception e){if(!pack)throw;return "Пакет убран и сохранён в резервной копии. Шрифт остался установлен: "+e.Message;}
        }
        if(pack)return "Пакет студии убран из Dota. Резервная копия доступна в настройках."+(font?" Прежний шрифт восстановлен.":"");
        return font?"Прежний шрифт восстановлен.":"Ничего не выбрано.";
    }
}
