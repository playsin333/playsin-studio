function studioWidgetClock(page,config,current){
    if(!config || !config.items)return;
    var dashboard=page;
    while(dashboard.GetParent())dashboard=dashboard.GetParent();
    if(!dashboard.DotaStudioLobbyStarted)dashboard.DotaStudioLobbyStarted=Date.now();
    var cardItem=null;
    config.items.forEach(function(item){if(item.key==='lastRanked')cardItem=item;});
    var toggle=page.FindChildTraverse('PlaysinMatchToggle');
    if(!cardItem && toggle)toggle.visible=false;
    function setupMatchToggle(){
        var card=page.FindChildTraverse('StudioWidget_lastRanked');
        if(!card)return false;
        if(!toggle){
            toggle=$.CreatePanel('Button',page.FindChildTraverse('PlaysinPageContent')||page,'PlaysinMatchToggle');
            toggle.style.width='28px';toggle.style.height='28px';
            toggle.style.backgroundColor='#202631ef';
            var glyph=$.CreatePanel('Label',toggle,'PlaysinMatchToggleText');
            glyph.hittest=false;glyph.style.horizontalAlign='center';glyph.style.verticalAlign='center';
            glyph.style.fontSize='20px';glyph.style.color='#eef1f4';
        }
        var caption=toggle.FindChildTraverse('PlaysinMatchToggleText');
        function paint(){
            var hidden=dashboard.GetAttributeInt('playsin_match_hidden',0)===1;
            card.style.opacity=hidden?'0':'1';caption.text=hidden?'+':'−';
        }
        toggle.style.x=cardItem.toggleX+'px';toggle.style.y=cardItem.toggleY+'px';toggle.visible=true;
        toggle.SetPanelEvent('onactivate',function(){
            dashboard.SetAttributeInt('playsin_match_hidden',dashboard.GetAttributeInt('playsin_match_hidden',0)?0:1);
            paint();
        });
        toggle.SetPanelEvent('onmouseover',function(){
            $.DispatchEvent('UIShowTextTooltip',toggle,dashboard.GetAttributeInt('playsin_match_hidden',0)?'Показать последний матч':'Скрыть последний матч');
        });
        toggle.SetPanelEvent('onmouseout',function(){$.DispatchEvent('UIHideTextTooltip',toggle);});
        paint();return true;
    }
    var toggleReady=!cardItem;
    var started=dashboard.DotaStudioLobbyStarted;
    var months=['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'];
    function pad(n){return n<10?'0'+n:String(n);}
    function tick(){
        if(!page.IsValid() || (current && !current()))return;
        var d=new Date(),ready=true,needsClock=false;
        if(!toggleReady){toggleReady=setupMatchToggle();if(!toggleReady)ready=false;}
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
