// Runs in the normal Dota home page. The same Movie panel plays each background.
(function(){
    var page=$.GetContextPanel(), config=/*DS_LIVE_BEGIN*//*LIVE_CONFIG*/null/*DS_LIVE_END*/;
    if(!config)return;
    var active=-1, activeMovie='', lastRule=-1, clockGeneration=0;
    var choices=config.buttons||[], manual=-1, picker, menu, caption, entries=[];
    var dashboard=page;
    while(dashboard.GetParent())dashboard=dashboard.GetParent();
    if(choices.length){
        var saved=dashboard.GetAttributeInt('playsin_manual_background',-1);
        if(saved>=0 && saved<choices.length)manual=saved;
    }
    function button(parent,id,text,click){
        var item=$.CreatePanel('Button',parent,id);
        item.AddClass('PlaysinBackgroundButton');
        var label=$.CreatePanel('Label',item,'');
        label.hittest=false;label.text=text;
        item.SetPanelEvent('onactivate',click);
        return {item:item,label:label};
    }
    function refreshButtons(){
        caption.text=manual<0?'Фон · Авто':'Фон · '+(manual+1);
        for(var i=0;i<entries.length;i++)entries[i].SetHasClass('PlaysinSelected',i===manual+1);
    }
    function choose(index){
        manual=index;
        dashboard.SetAttributeInt('playsin_manual_background',index);
        menu.visible=false;
        refreshButtons();
        update();
        $.Msg('[Playsin Studio] background='+manual+' movie='+activeMovie);
    }
    function createPicker(){
        picker=$.CreatePanel('Panel',page,'PlaysinBackgroundPicker');
        picker.hittest=false;
        caption=button(picker,'PlaysinBackgroundToggle','Фон',function(){menu.visible=!menu.visible;}).label;
        menu=$.CreatePanel('Panel',picker,'PlaysinBackgroundMenu');menu.visible=false;
        entries.push(button(menu,'PlaysinBackgroundAuto','Авто · по правилам',function(){choose(-1);}).item);
        choices.forEach(function(target,index){
            entries.push(button(menu,'PlaysinBackground'+(index+1),(index+1)+'. '+config.scenes[target].title,function(){choose(index);}).item);
        });
        refreshButtons();
    }
    function select(match,minute){
        for(var i=0;i<config.rules.length;i++){
            var r=config.rules[i];
            if(r.hero && (!match || r.hero!==match.hero))continue;
            if(r.outcome!=='any' && (!match || r.outcome!==match.outcome))continue;
            if(r.time){
                var start=r.time.start, end=r.time.end;
                if(!end ? minute!==start : start<end ? minute<start||minute>=end : minute<start&&minute>=end)continue;
            }
            return r;
        }
        return {index:0,target:0};
    }
    function update(){
        var d=new Date();
        var minute=('0'+d.getHours()).slice(-2)+':'+('0'+d.getMinutes()).slice(-2);
        var match=studioLastPlayedMatch();
        var r=select(match,minute), node=page.FindChildTraverse('DotaStudioLobbyMovie');
        if(node && choices.length && !picker)createPicker();
        var movie=manual<0?config.scenes[r.target].movie:config.scenes[choices[manual]].movie;
        if(node && (r.target!==active||r.index!==lastRule||movie!==activeMovie)){
            var old=active, next=config.scenes[r.target];
            if(movie!==activeMovie){
                    // The layout already starts the ordinary background on load.
                    if(activeMovie || movie!=='lobby'){
                        node.SetMovie('file://{resources}/videos/dota_studio/'+movie+'.webm');
                        if(typeof node.Play==='function')node.Play();
                    }
                    activeMovie=movie;
            }
            if(old!==r.target){
                for(var ancestor=page;ancestor;ancestor=ancestor.GetParent()){
                    var previous=ancestor.GetAttributeInt('dota_studio_scene',0);
                    if(previous!==r.target)ancestor.SetHasClass('DotaStudioScene'+previous,false);
                    ancestor.SetHasClass('DotaStudioScene'+r.target,true);
                    ancestor.SetAttributeInt('dota_studio_scene',r.target);
                }
                active=r.target;
                var generation=++clockGeneration;
                studioWidgetClock(page,next.widgets,function(){return clockGeneration===generation;});
            }
            lastRule=r.index;
            page.SetAttributeInt('dota_studio_active_rule',lastRule);
            $.Msg('[Dota Studio] scene='+active+' rule='+lastRule+' movie='+activeMovie+' | '+config.scenes[active].title+' · '+(lastRule?'Правило №'+lastRule:'Обычное лобби'));
        }
        return node ? 1 : 0.1;
    }
    var lastError='';
    function visit(){
        if(!page.IsValid())return;
        var delay=1;
        try{delay=update();lastError='';}
        catch(e){if(lastError!==String(e)){$.Msg('[Dota Studio] '+e);lastError=String(e);}}
        $.Schedule(delay,visit);
    }
    $.Schedule(0,visit);
})();
