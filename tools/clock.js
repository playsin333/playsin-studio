function studioWidgetClock(page,config,current){
    if(!config || !config.items)return;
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
