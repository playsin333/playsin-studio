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
        string expected=File.Exists(marker)?File.ReadAllText(marker):null;
        string slot=dest==null?"unknown":MenuPack.SlotState(dest,marker);
        bool hasPack=slot=="installed",hasFont=font.state=="installed";
        if(slot=="disabled"&&!hasFont)return "Пакет pak02 отключён. Сначала включите его в разделе «Мои моды».";
        if(!hasPack&&!hasFont)
            return slot=="occupied"||font.state=="changed"?"Проверенных файлов студии для отката нет. Изменённые файлы сохранены.":"Оформление Playsin Studio для удаления не найдено.";
        using(var dialog=new Form{Text="Убрать оформление из Dota",FormBorderStyle=FormBorderStyle.FixedDialog,
            BackColor=Color.FromArgb(32,35,36),ForeColor=Color.WhiteSmoke,Font=SystemFonts.MessageBoxFont,
            AutoSize=true,AutoSizeMode=AutoSizeMode.GrowAndShrink,MinimizeBox=false,MaximizeBox=false,
            ShowInTaskbar=false,StartPosition=FormStartPosition.CenterParent}){
            var rows=new TableLayoutPanel{AutoSize=true,ColumnCount=1,Padding=new Padding(16),Dock=DockStyle.Fill};
            var pack=new CheckBox{AutoSize=true,Checked=hasPack,Enabled=hasPack,Text=hasPack?"Убрать пакет студии pak02":"Пакет студии не установлен"};
            var face=new CheckBox{AutoSize=true,Checked=hasFont,Enabled=hasFont,Text=hasFont?"Вернуть прежний шрифт (сейчас "+font.currentKey+")":"Шрифт студии не установлен"};
            if(slot=="disabled")pack.Text="Пакет pak02 отключён и останется на диске";
            if(slot=="occupied")pack.Text="Слот pak02 занят другим или изменённым файлом";
            if(font.state=="changed")face.Text="Файл шрифта или его резервная копия изменились";
            rows.Controls.Add(new Label{Text="Какие изменения вернуть?",AutoSize=true,Margin=new Padding(3,1,3,10)});
            rows.Controls.Add(pack);rows.Controls.Add(face);
            var hint=new Label{AutoSize=true,MaximumSize=new Size(390,0),Margin=new Padding(3,8,3,10),
                Text=(hasPack?"При удалении pak02 студия сохранит его резервную копию. ":"")+"Другие пакеты, в том числе pak03 и pak45, и настройки проекта останутся на месте."};
            rows.Controls.Add(hint);
            var buttons=new FlowLayoutPanel{AutoSize=true,FlowDirection=FlowDirection.RightToLeft,Dock=DockStyle.Fill};
            var cancel=new Button{Text="Отмена",AutoSize=true,DialogResult=DialogResult.Cancel};
            var apply=new Button{Text="Убрать выбранное",AutoSize=true,DialogResult=DialogResult.OK};
            foreach(var b in new[]{cancel,apply}){b.FlatStyle=FlatStyle.Flat;b.BackColor=Color.FromArgb(48,53,54);buttons.Controls.Add(b);}
            EventHandler selection=(s,e)=>apply.Enabled=pack.Checked||face.Checked;
            pack.CheckedChanged+=selection;face.CheckedChanged+=selection;
            rows.Controls.Add(buttons);dialog.Controls.Add(rows);dialog.CancelButton=cancel;dialog.AcceptButton=cancel;
            if(dialog.ShowDialog(owner)!=DialogResult.OK)return "Откат отменён.";
            return PerformChecked(data,dest,pack.Checked,face.Checked,expected);
        }
    }
    internal static string Perform(string data,string dest,bool pack,bool font){
        string marker=Path.Combine(data,"menu-owned.txt");
        return PerformChecked(data,dest,pack,font,pack&&File.Exists(marker)?File.ReadAllText(marker):null);
    }
    internal static string PerformChecked(string data,string dest,bool pack,bool font,string expected){
        MenuPack.RequireClosed();
        if(pack){
            string marker=Path.Combine(data,"menu-owned.txt");
            if(!String.Equals(Path.GetFileName(dest),"pak02_dir.vpk",StringComparison.OrdinalIgnoreCase))
                throw new IOException("Снять оформление можно только из слота pak02.");
            // Recheck inside the slot lock. Another Studio window may have installed
            // a new, legitimately owned package while this dialog was open.
            MenuPack.RemoveOwned(dest,marker,()=>{
                MenuPack.RequireClosed();
                if(expected==null||!File.Exists(marker)||File.ReadAllText(marker)!=expected)
                    throw new IOException("Установка pak02 изменилась после открытия окна. Проверьте пакет ещё раз.");
            });
        }
        if(font){
            try{FontPack.RestoreOwned(data);}
            catch(Exception e){if(!pack)throw;return "Пакет убран и сохранён в резервной копии. Шрифт остался установлен: "+e.Message;}
        }
        if(pack)return "Пакет студии убран из Dota. Резервная копия доступна в настройках."+(font?" Прежний шрифт восстановлен.":"");
        return font?"Прежний шрифт восстановлен.":"Ничего не выбрано.";
    }
}
