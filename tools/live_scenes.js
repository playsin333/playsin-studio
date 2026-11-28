// Runs in the normal Dota home page. The same Movie panel plays each background.
(function(){
    var page=$.GetContextPanel(), config=/*DS_LIVE_BEGIN*//*LIVE_CONFIG*/null/*DS_LIVE_END*/;
    if(!config)return;
    var active=-1, activeMovie='', lastRule=-1, clockGeneration=0;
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
        if(node && (r.target!==active||r.index!==lastRule)){
            var old=active, next=config.scenes[r.target];
            if(old!==r.target){
                if(next.movie!==activeMovie){
                    // The layout already starts the ordinary background on load.
                    if(activeMovie || next.movie!=='lobby'){
                        node.SetMovie('file://{resources}/videos/dota_studio/'+next.movie+'.webm');
                        if(typeof node.Play==='function')node.Play();
                    }
                    activeMovie=next.movie;
                }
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
