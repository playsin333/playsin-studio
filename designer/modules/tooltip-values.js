(function(){
    var panel=$.GetContextPanel(), all=/*NUMBERS*/{}, lang=$.Language()==='russian'?'ru':'en', values=all[lang]||{};
    function replace(text){
        return text.replace(/~ps(\d+)~((?:(?:<\/?(?:font|b|span)(?:\s[^>]*)?>)|[\d \t.,/%+−–—-])*)/gi,function(_,id,tail){
            if(values[id]===undefined)return tail;
            var written=false;
            var converted=tail.split(/(<[^>]+>)/).map(function(part){
                if(part.charAt(0)==='<')return part;
                if(!written && /\d/.test(part)){written=true;return ' '+values[id];}
                return written?'':part;
            }).join('');
            return written?converted:' '+values[id]+converted;
        });
    }
    function visit(node){
        if(node.paneltype==='Label'){var old=node.text;if(old&&old.indexOf('~ps')>=0){
            var lines=replace(old).split(/\r?\n/).map(function(line){
                var colon=line.indexOf(':');
                if(colon<0)return $.HTMLEscape(line);
                return $.HTMLEscape(line.slice(0,colon+1))+'<font color="#e5c074">'+$.HTMLEscape(line.slice(colon+1))+'</font>';
            });
            node.html=true;node.text=lines.join('<br>');
        }return;}
        for(var i=0;i<node.GetChildCount();i++)visit(node.GetChild(i));
    }
    function tick(){if(!panel.IsValid())return;if(panel.actuallayoutwidth>0)visit(panel);$.Schedule(.18,tick);}
    tick();
})();
