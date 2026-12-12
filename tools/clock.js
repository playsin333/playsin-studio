function studioWidgetClock(page,config,current){
    if(!config || !config.items)return;
    // Keep the installed labels as a fallback. Only hide them after a local
    // image has loaded, and restore them when switching scenes or losing Studio.
    if(page.PlaysinStopMatchCards)page.PlaysinStopMatchCards();
    var pending=[],stopped=false;
    function alive(){return !stopped && page.IsValid() && (!current||current());}
    function discard(image){if(image && image.IsValid()){image.visible=false;image.DeleteAsync(0);}}
    page.PlaysinStopMatchCards=function(){
        stopped=true;
        pending.forEach(function(stop){stop();});
        pending=[];
    };
    function watch(item,index){
        if(!item.statsCard || !/^[a-f0-9]{8}$/.test(item.statsCard))return;
        var image,probe,slot=0;
        function native(visible){
            var label=page.FindChildTraverse('StudioWidgetText_'+item.key);
            if(label && label.IsValid())label.style.opacity=visible?'1':'0';
            if(item.key!=='lastRanked')return;
            ['portrait','hero','result','score','mmr','item1','item2','item3','item4','item5','item6'].forEach(function(key){
                var part=page.FindChildTraverse('StudioMatchPart_'+key);
                if(part && part.IsValid())part.style.opacity=visible?'1':'0';
            });
        }
        function restore(){
            discard(image);discard(probe);image=probe=null;
            if(page.IsValid())native(true);
        }
        pending.push(restore);
        function poll(){
            if(!alive())return;
            var box=page.FindChildTraverse('StudioWidget_'+item.key);
            if(!box||!box.IsValid()||(page.BHasClass&&!page.BHasClass('PageVisible'))){
                $.Schedule(3,poll);return;
            }
            function failure(){
                restore();
                if(alive())$.Schedule(15,poll);
            }
            var checks=0;
            function measure(){
                if(!alive())return;
                if(!probe||!probe.IsValid()){failure();return;}
                var w=probe.contentwidth/(probe.actualuiscale_x||1),h=probe.contentheight/(probe.actualuiscale_y||1);
                if(w>=160&&h>=48&&w>h*0.45){
                    probe.style.width='100%';probe.style.height='100%';probe.style.opacity='1';
                    native(false);
                    discard(image);image=probe;probe=null;
                    $.Schedule(10,poll);
                }else if(++checks>=12)failure();
                else $.Schedule(0.15,measure);
            }
            try{
                probe=$.CreatePanel('Image',box,'');
                probe.hittest=false;probe.style.ignoreParentFlow=true;probe.style.opacity='0.01';
                probe.style.width='fit-children';probe.style.height='fit-children';
                probe.SetImage(config.statsAddress+'stats/'+item.statsCard+'/'+(slot++%2)+'.png?v='+Date.now());
                $.Schedule(0.15,measure);
            }catch(e){failure();}
        }
        // Stagger reads to share the loopback connection with the music widget.
        $.Schedule(0.2+index*0.23,poll);
    }
    if(/^http:\/\/127\.0\.0\.1:\d{1,5}\/[a-f0-9]{32}\/$/.test(config.statsAddress||''))config.items.forEach(watch);
    var mediaHost=page.FindChildTraverse('PlaysinMediaWidgets');
    if(mediaHost){mediaHost.visible=false;mediaHost.RemoveAndDeleteChildren();}
    if(config.media&&config.media.length){
        mediaHost=mediaHost||$.CreatePanel('Panel',page.FindChildTraverse('PlaysinPageContent')||page,'PlaysinMediaWidgets');
        mediaHost.visible=true;mediaHost.hittest=false;mediaHost.hittestchildren=false;mediaHost.style.width='100%';mediaHost.style.height='100%';
        config.media.forEach(function(w){
            var box=$.CreatePanel('Panel',mediaHost,'');
            box.style.x=w.x+'px';box.style.y=w.y+'px';box.style.width=w.w+'px';box.style.height=w.h+'px';
            var image=$.CreatePanel('Image',box,'');image.style.width='100%';image.style.height='100%';
            if(w.caption){
                image.style.marginBottom='22px';
                var caption=$.CreatePanel('Label',box,'');caption.text=w.caption;caption.style.fontSize='19px';
                caption.style.color='white';caption.style.horizontalAlign='center';caption.style.verticalAlign='bottom';
            }
            function frame(i){
                if(!image.IsValid()||(current&&!current()))return;
                image.SetImage('s2r://panorama/images/dota_studio/'+w.frames[i]+'.vtex');
                if(w.frames.length>1)$.Schedule(w.times[i]/1000,function(){frame((i+1)%w.frames.length);});
            }
            frame(0);
        });
    }
    var dashboard=page;
    while(dashboard.GetParent())dashboard=dashboard.GetParent();
    if(!dashboard.DotaStudioLobbyStarted)dashboard.DotaStudioLobbyStarted=Date.now();
    var started=dashboard.DotaStudioLobbyStarted;
    var months=['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'];
    function pad(n){return n<10?'0'+n:String(n);}
    function tick(){
        if(!page.IsValid() || (current && !current()))return;
        var d=new Date(),ready=true,needsClock=false;
        config.items.forEach(function(item){
            var label=page.FindChildTraverse('StudioWidgetText_'+item.key);
            if(!label || !label.IsValid()){ready=false;return;}
            var value=item.text || '';
            switch(item.key){
            case 'clock':value=pad(d.getHours())+':'+pad(d.getMinutes());needsClock=true;break;
            case 'utcClock':value='UTC  '+pad(d.getUTCHours())+':'+pad(d.getUTCMinutes());needsClock=true;break;
            case 'date':value=item.longDate?d.getDate()+' '+months[d.getMonth()]:pad(d.getDate())+'.'+pad(d.getMonth()+1)+'.'+d.getFullYear();needsClock=true;break;
            case 'timer':
                var sec=Math.max(0,Math.floor((Date.now()-started)/1000));
                value='В лобби  '+pad(Math.floor(sec/3600))+':'+pad(Math.floor(sec/60)%60)+':'+pad(sec%60);
                needsClock=true;break;
            }
            if(item.key==='lastRanked' && item.parts){
                Object.keys(item.parts).forEach(function(key){
                    var part=page.FindChildTraverse('StudioMatchPart_'+key);
                    if(!part || !part.IsValid()){ready=false;return;}
                    if(part.text!==item.parts[key])part.text=item.parts[key];
                });
            }
            if(label.text!==value)label.text=value;
        });
        if(!ready||needsClock)$.Schedule(ready?1:0.25,tick);
    }
    tick();
}
var config=/*CONFIG_SLOT*/null;
studioWidgetClock($.GetContextPanel(),config);
