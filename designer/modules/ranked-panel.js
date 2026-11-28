// Attach the toggle to the DOTAPlay that owns Valve's ranked section.
(function(){
    var context=$.GetContextPanel();
    var attempts=0;
    function bind(){
        if(!context.IsValid())return;
        var button=context.FindChildTraverse('PlaysinRankedSettings');
        var label=context.FindChildTraverse('PlaysinRankedSettingsLabel');
        if(!button||!label){if(++attempts<40)$.Schedule(0.25,bind);return;}
        var play=button;
        while(play&&play.paneltype!=='DOTAPlay')play=play.GetParent();
        if(!play)return;
        var dashboard=play.GetParent();
        while(dashboard&&dashboard.paneltype!=='DOTADashboard')dashboard=dashboard.GetParent();
        var section=play.FindChildTraverse('RankedSection'),anchor=null;
        function bounds(panel){
            var p=panel.GetPositionWithinWindow();
            var x=p.x===undefined?p[0]:p.x,y=p.y===undefined?p[1]:p.y;
            return {x:x,y:y,right:x+panel.actuallayoutwidth,bottom:y+panel.actuallayoutheight};
        }
        function overlapsPoster(){
            if(!dashboard.BHasClass('OnHomePage')||section.actuallayoutheight===0)return false;
            if(!anchor||!anchor.IsValid())anchor=dashboard.FindChildTraverse('QuarteroCell')||dashboard.FindChildTraverse('DotaStudioCandyShop');
            if(!anchor)return false;
            // Valve and the studio put the three posters under one parent.
            var group=anchor.GetParent(),box=bounds(section),settings=bounds(button);
            box.bottom=Math.max(box.bottom,settings.bottom);
            for(var i=0;i<group.GetChildCount();i++){
                var card=group.GetChild(i);
                if(card.visible===false)continue;
                if(!(card.BHasClass('FrontpageCell')||card.id==='QuarteroCell'||
                     card.id==='DotaStudioCandyShop'||card.paneltype==='DOTAFrontpageCellDarkCarnival'))continue;
                var r=bounds(card);
                if(r.right>r.x&&r.bottom>r.y&&r.x<box.right&&r.right>box.x&&r.y<box.bottom&&r.bottom>box.y)return true;
            }
            return false;
        }
        function syncDashboard(){
            if(!dashboard||!dashboard.IsValid())return;
            var open=play.BHasClass('PlaysinRankedCompact')&&play.BHasClass('SlideOutVisible')&&
                play.BHasClass('SectionVisible_Ranked')&&play.BHasClass('EligibleForRanked')&&
                !play.BHasClass('LobbyVisible')&&!play.BHasClass('LobbySelectorVisible')&&
                !play.BHasClass('WeekendTourneySetupVisible');
            if(dashboard.BHasClass('PlaysinRankedSummaryOpen')!==open)dashboard.SetHasClass('PlaysinRankedSummaryOpen',open);
            var overlap=open&&overlapsPoster();
            if(play.BHasClass('PlaysinRankedOverPoster')!==overlap)play.SetHasClass('PlaysinRankedOverPoster',overlap);
        }
        function watchNativeState(){
            if(!dashboard||!dashboard.IsValid())return;
            if(!play.IsValid()){
                if(!dashboard.FindChildTraverse('PlaysinRankedSettings'))dashboard.SetHasClass('PlaysinRankedSummaryOpen',false);
                return;
            }
            syncDashboard();
            $.Schedule(dashboard.BHasClass('PlayTabVisible')?0.15:0.4,watchNativeState);
        }
        function setCompact(enabled){
            play.SetHasClass('PlaysinRankedCompact',enabled);
            label.text=enabled?'Настройки':'Свернуть настройки';
            syncDashboard();
        }
        button.SetPanelEvent('onactivate',function(){setCompact(!play.BHasClass('PlaysinRankedCompact'));});
        setCompact(true);
        watchNativeState();
    }
    $.Schedule(0,bind);
})();
