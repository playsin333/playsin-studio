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
        var anchor, moved=[], wasOpen=false, closeSerial=0, queueWasActive=false;
        function updatePosters(open){
            var home=open && dashboard.BHasClass('OnHomePage');
            if(home && (!anchor || !anchor.IsValid()))
                anchor=dashboard.FindChildTraverse('PlaysinCarnivalCell') ||
                    dashboard.FindChildTraverse('QuarteroCell') || dashboard.FindChildTraverse('DotaStudioCandyShop');
            var group=home && anchor && anchor.GetParent(), next=[];
            if(group && group.IsValid()){
                var scale=dashboard.actualuiscale_x || 1;
                var parentX=group.GetPositionWithinWindow();
                var origin=parentX&&(parentX.x===undefined?parentX[0]:parentX.x);
                if(!isFinite(origin)||origin==null)origin=0;
                var edge=dashboard.actuallayoutwidth-420*scale;
                var side=play.BHasClass('WeekendTourneySetupVisible')?'WeekendTourneySetup':
                    play.BHasClass('LobbySelectorVisible')?'FindLobby':play.BHasClass('LobbyVisible')?'LobbyContent':'';
                var panel=side&&play.FindChildTraverse(side);
                if(panel&&panel.IsValid()&&panel.actuallayoutwidth){
                    var point=panel.GetPositionWithinWindow(),leftEdge=point&&(point.x===undefined?point[0]:point.x);
                    if(leftEdge>0)edge=Math.min(edge,leftEdge-12*scale);
                }
                for(var i=0;i<group.GetChildCount();i++){
                    var card=group.GetChild(i);
                    if(!card || !card.IsValid() || !card.visible || !card.actuallayoutwidth || !isFinite(card.actualxoffset) ||
                       !(card.BHasClass('FrontpageCell') || card.id==='QuarteroCell' ||
                         card.id==='DotaStudioCandyShop' || card.paneltype==='DOTAFrontpageCellDarkCarnival'))continue;
                    if(card.id==='DotaStudioCandyShop'||card.paneltype==='DOTAFrontpageCellDarkCarnival')continue;
                    var left=origin+card.actualxoffset;
                    var shift=Math.min(left, left+card.actuallayoutwidth-edge);
                    if(shift<=0)continue;
                    var entry=moved.filter(function(item){return item.card===card;})[0] ||
                        {card:card,original:card.style.transform};
                    var dx=Math.ceil(shift/scale);
                    if(entry.dx!==dx)card.style.transform='translateX(-'+dx+'px)';
                    entry.dx=dx;
                    next.push(entry);
                }
            }
            moved.forEach(function(entry){
                if(next.indexOf(entry)<0 && entry.card.IsValid())
                    entry.card.style.transform=entry.original || 'none';
            });
            moved=next;
        }
        function setCompact(enabled){
            play.SetHasClass('PlaysinRankedCompact',enabled);
            label.text=enabled?'Показать режимы':'Только звание';
        }
        function syncDashboard(){
            if(!dashboard||!dashboard.IsValid())return;
            var ordinary=
                !play.BHasClass('LobbyVisible')&&!play.BHasClass('LobbySelectorVisible')&&
                !play.BHasClass('WeekendTourneySetupVisible')&&!play.BHasClass('FindMsgInFlight')&&
                !play.BHasClass('FindingMatch')&&!play.BHasClass('InReadyUp')&&!play.BHasClass('MatchDenied');
            play.SetHasClass('PlaysinNativePlay',!ordinary);
            var open=ordinary && play.BHasClass('SlideOutVisible');
            if(open!==wasOpen){
                wasOpen=open;
                var serial=++closeSerial;
                dashboard.SetHasClass('PlaysinPlayClosing',true);
                if(!open)$.Schedule(0.32,function(){
                    if(dashboard.IsValid() && serial===closeSerial)dashboard.RemoveClass('PlaysinPlayClosing');
                });
            }
            var queueActive=play.BHasClass('FindMsgInFlight')||play.BHasClass('FindingMatch');
            if(queueActive!==queueWasActive){
                queueWasActive=queueActive;
                var movie=dashboard.FindChildTraverse('PlaysinDashboardMovie')||dashboard.FindChildTraverse('DotaStudioLobbyMovie');
                if(movie&&movie.IsValid()&&typeof movie.Play==='function')movie.Play();
            }
            var ranked=open&&play.BHasClass('SectionVisible_Ranked')&&play.BHasClass('EligibleForRanked');
            if(!ranked&&play.BHasClass('PlaysinRankedCompact'))setCompact(false);
            var sidePanel=play.BHasClass('LobbyVisible')||play.BHasClass('LobbySelectorVisible')||play.BHasClass('WeekendTourneySetupVisible');
            play.SetHasClass('PlaysinSidePanel',sidePanel);
            updatePosters(play.BHasClass('SlideOutVisible') || sidePanel || dashboard.BHasClass('PlaysinPlayClosing'));
        }
        function watchNativeState(){
            if(!dashboard||!dashboard.IsValid())return;
            if(!play.IsValid()||!button.IsValid()||!label.IsValid()){
                updatePosters(false);
                dashboard.RemoveClass('PlaysinPlayClosing');
                return;
            }
            syncDashboard();
            $.Schedule(0.20,watchNativeState);
        }
        function toggleSummary(){
            if(!play.IsValid()||!button.IsValid()||!label.IsValid())return;
            setCompact(!play.BHasClass('PlaysinRankedCompact'));
            syncDashboard();
        }
        button.SetPanelEvent('onactivate',toggleSummary);
        setCompact(false);
        watchNativeState();
    }
    $.Schedule(0,bind);
})();
