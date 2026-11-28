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
        var content=play.FindChildTraverse('PlaySlideOutContent'),hiddenPosters=[];
        function bounds(panel){
            var p=panel.GetPositionWithinWindow();
            var x=p.x===undefined?p[0]:p.x,y=p.y===undefined?p[1]:p.y;
            return {x:x,y:y,right:x+panel.actuallayoutwidth,bottom:y+panel.actuallayoutheight};
        }
        function restorePoster(entry){
            if(!entry.card.IsValid())return;
            // Panorama returns null for stock opacity. Assigning null leaves the last rendered value.
            entry.card.style.opacity=entry.opacity==null||entry.opacity===''?'1':entry.opacity;
            entry.card.hittest=entry.hit;
            entry.card.hittestchildren=entry.children;
        }
        function overlappingCards(area,compact){
            if(!area||!area.actuallayoutheight||!dashboard.BHasClass('OnHomePage'))return [];
            if(!anchor||!anchor.IsValid())anchor=dashboard.FindChildTraverse('QuarteroCell')||dashboard.FindChildTraverse('DotaStudioCandyShop');
            if(!anchor)return [];
            var group=anchor.GetParent(),box=bounds(area),cards=[];
            if(compact)box.bottom=Math.max(box.bottom,bounds(button).bottom);
            for(var i=0;i<group.GetChildCount();i++){
                var card=group.GetChild(i);
                if(card.visible===false)continue;
                if(!(card.BHasClass('FrontpageCell')||card.id==='QuarteroCell'||
                     card.id==='DotaStudioCandyShop'||card.paneltype==='DOTAFrontpageCellDarkCarnival'))continue;
                var r=bounds(card);
                if(r.right>r.x&&r.bottom>r.y&&r.x<box.right&&r.right>box.x&&r.y<box.bottom&&r.bottom>box.y)cards.push(card);
            }
            return cards;
        }
        function updatePosters(open,compact){
            if(!open&&!hiddenPosters.length)return false;
            var hits=open?overlappingCards(compact?section:content,compact):[];
            var covered=compact?[]:hits;
            for(var n=hiddenPosters.length-1;n>=0;n--){
                if(covered.indexOf(hiddenPosters[n].card)>=0)continue;
                restorePoster(hiddenPosters[n]);
                hiddenPosters.splice(n,1);
            }
            covered.forEach(function(card){
                if(hiddenPosters.some(function(entry){return entry.card===card;}))return;
                hiddenPosters.push({card:card,opacity:card.style.opacity,hit:card.hittest,children:card.hittestchildren});
                card.style.opacity='0';
                card.hittest=false;
                card.hittestchildren=false;
            });
            return compact&&hits.length>0;
        }
        function setCompact(enabled){
            play.SetHasClass('PlaysinRankedCompact',enabled);
            label.text=enabled?'Показать режимы':'Только звание';
        }
        function syncDashboard(){
            if(!dashboard||!dashboard.IsValid())return;
            var open=play.BHasClass('SlideOutVisible')&&
                !play.BHasClass('LobbyVisible')&&!play.BHasClass('LobbySelectorVisible')&&
                !play.BHasClass('WeekendTourneySetupVisible')&&!play.BHasClass('FindMsgInFlight')&&
                !play.BHasClass('FindingMatch')&&!play.BHasClass('InReadyUp')&&!play.BHasClass('MatchDenied');
            if(play.BHasClass('PlaysinPlayGlass')!==open)play.SetHasClass('PlaysinPlayGlass',open);
            if(dashboard.BHasClass('PlaysinPlayGlassOpen')!==open)dashboard.SetHasClass('PlaysinPlayGlassOpen',open);
            var ranked=open&&play.BHasClass('SectionVisible_Ranked')&&play.BHasClass('EligibleForRanked');
            if(!ranked&&play.BHasClass('PlaysinRankedCompact'))setCompact(false);
            var overlap=updatePosters(open,ranked&&play.BHasClass('PlaysinRankedCompact'));
            if(play.BHasClass('PlaysinRankedOverPoster')!==overlap)play.SetHasClass('PlaysinRankedOverPoster',overlap);
        }
        function watchNativeState(){
            if(!dashboard||!dashboard.IsValid())return;
            if(!play.IsValid()){
                hiddenPosters.forEach(restorePoster);
                if(!dashboard.FindChildTraverse('PlaysinRankedSettings'))dashboard.SetHasClass('PlaysinPlayGlassOpen',false);
                return;
            }
            syncDashboard();
            $.Schedule(dashboard.BHasClass('PlayTabVisible')?0.15:0.4,watchNativeState);
        }
        function toggleSummary(){
            setCompact(!play.BHasClass('PlaysinRankedCompact'));
            syncDashboard();
        }
        button.SetPanelEvent('onactivate',toggleSummary);
        setCompact(false);
        watchNativeState();
    }
    $.Schedule(0,bind);
})();
