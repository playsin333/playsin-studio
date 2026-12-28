// Runs in the normal Dota home page. The same Movie panel plays each background.
(function(){
    var page=$.GetContextPanel(), config=/*DS_LIVE_BEGIN*//*LIVE_CONFIG*/null/*DS_LIVE_END*/;
    if(!config)return;
    var active=-1, activeMovie='', lastRule=-1, clockGeneration=0;
    var choices=(config.buttons||[]).slice(0,20), manual=-1, picker, toggle, caption, overlay, backdrop, menu;
    var rows=[], menuOpen=false;
    var musicAddress=config.musicAddress, musicChoice=-2, musicLayer, musicImage, musicHint;
    var hasMusic=!!musicAddress && config.musicBackground!==false;
    var dashboard=page;
    while(dashboard.GetParent())dashboard=dashboard.GetParent();
    // Slots change when scenes are removed or reordered. Persist the scene key
    // on the dashboard (one Dota session), not the visible button number.
    var manualAttr='playsin_background_key', cycleAttr='playsin_background_cycle';
    var keys=choices.map(function(target){return config.scenes[target].key||'target:'+target;});
    function saveManual(){
        dashboard.SetAttributeString(manualAttr,manual===musicChoice?'music':manual<0?'auto':keys[manual]);
    }
    if(choices.length){
        var saved=dashboard.GetAttributeString(manualAttr,'');
        if(saved){
            manual=saved==='music'&&hasMusic?musicChoice:keys.indexOf(saved);
            if(manual===-1 && saved!=='auto')saveManual();
        }else{
            // Older clients reserved index 8 for music, never for a ninth video.
            var legacy=dashboard.GetAttributeInt('playsin_manual_background',-1);
            if(legacy>=0 && legacy<8 && legacy<choices.length)manual=legacy;
            else if(legacy===8 && hasMusic)manual=musicChoice;
            if(legacy>=0)saveManual();
        }
    }else if(dashboard.GetAttributeString && dashboard.GetAttributeString(manualAttr,''))saveManual();

    // The pack can reuse a single movie across multiple scenes. Rotate through
    // distinct movies, but keep every scene independently selectable by hand.
    function duration(value){
        return typeof value==='number' && value>=1 && value<=86400 && Math.floor(value)===value?value*1000:0;
    }
    var afterClip=config.afterClip===true;
    var interval=afterClip?5000:duration(config.rotationSeconds)||([5,10,15,30].indexOf(config.rotationMinutes)>=0?config.rotationMinutes*60000:0);
    var shuffle=config.shuffleBackgrounds===true, randomStart=config.randomOnStart===true;
    var movies=[], spans=[], loops=[], cycle=null, cycleId, fadeMs=260;
    var displayed='',startedAt=0,pausedAt=0,pendingMovie='';
    if(config.dashboardBackground){
        displayed=dashboard.GetAttributeString('playsin_dashboard_movie','');
        startedAt=Number(dashboard.GetAttributeString('playsin_dashboard_started','0'));
    }
    if(choices.length && (interval||randomStart)){
        choices.forEach(function(target){
            var scene=config.scenes[target],movie=scene.movie;
            if(movies.indexOf(movie)>=0)return;
            movies.push(movie);
            var own=duration((config.backgroundDurations||{})[scene.key]);
            var clip=scene.clipMs>0 && isFinite(scene.clipMs)?scene.clipMs:0;
            spans.push(own||(afterClip&&clip?clip:interval));
            loops.push((afterClip?!own:config.finishLoop)?clip:0);
        });
        cycleId=JSON.stringify([keys,movies,spans,loops,interval,randomStart,shuffle,!!config.visibleOnly]);
        var snapshot=dashboard.GetAttributeString(cycleAttr,'');
        if(snapshot){
            try{
                var restored=JSON.parse(snapshot);
                if(restored.id===cycleId && movies.indexOf(restored.movie)>=0 && isFinite(restored.due) &&
                    Array.isArray(restored.left) && restored.left.every(function(movie,i,list){
                        return movie!==restored.movie && movies.indexOf(movie)>=0 && list.indexOf(movie)===i;
                    }))cycle=restored;
            }catch(e){/* A stale dashboard attribute must not block the home page. */}
        }
    }
    function nextMovie(){
        if(!cycle){
            var first=randomStart?Math.floor(Math.random()*movies.length):0;
            cycle={id:cycleId,movie:movies[first],left:shuffle?movies.slice():[]};
            cycle.left.splice(first,1);
        }else if(!shuffle){
            cycle.movie=movies[(movies.indexOf(cycle.movie)+1)%movies.length];
        }else{
            // Refill only after a full pass. Exclude the last draw from the
            // first pick of the new pass without dropping it from that pass.
            if(!cycle.left.length)cycle.left=movies.slice();
            var skip=cycle.left.indexOf(cycle.movie);
            var index=Math.floor(Math.random()*(cycle.left.length-(skip>=0?1:0)));
            if(skip>=0 && index>=skip)index++;
            cycle.movie=cycle.left.splice(index,1)[0];
        }
    }
    function timeForMovie(){
        return spans[movies.indexOf(cycle.movie)]||interval;
    }
    function persistCycle(){
        dashboard.SetAttributeString(cycleAttr,JSON.stringify(cycle));
    }
    // Keep the requested display time separate from the extra wait for a
    // loop boundary. The shared player continues while other tabs are visible.
    function deadline(now,remaining){
        var clip=loops[movies.indexOf(cycle.movie)];
        var start=displayed===cycle.movie && startedAt && startedAt<=now?startedAt:now;
        if(pausedAt && displayed===cycle.movie)start+=now-pausedAt;
        cycle.target=now+remaining;
        cycle.due=clip?start+Math.ceil((cycle.target-start)/clip)*clip:cycle.target;
        persistCycle();
    }
    function rememberStart(time){
        startedAt=time;
        if(config.dashboardBackground)dashboard.SetAttributeString('playsin_dashboard_started',String(time));
    }
    function currentMovie(rule){
        var automatic=manual===-1 && !rule.index && movies.length;
        if(!automatic){
            if(cycle && (cycle.due||cycle.remaining!==undefined)){
                cycle.due=0;delete cycle.remaining;delete cycle.target;
                persistCycle();
            }
            if(manual===musicChoice)return activeMovie||'lobby';
            return config.scenes[manual>=0?choices[manual]:rule.target].movie;
        }
        var now=Date.now(), timed=interval && movies.length>1;
        if(!cycle){
            nextMovie();
            if(timed)deadline(now,timeForMovie());
            else{cycle.due=0;persistCycle();}
        }
        if(timed){
            var delay=timeForMovie();
            if(config.visibleOnly&&!page.BHasClass('PageVisible')){
                if(cycle.remaining===undefined){
                    cycle.remaining=cycle.due?Math.min(delay,Math.max(0,(cycle.target||cycle.due)-now)):delay;
                    cycle.due=0;persistCycle();
                }
                return cycle.movie;
            }
            if(cycle.remaining!==undefined){
                var remaining=Math.min(delay,Math.max(0,Number(cycle.remaining)||0));
                delete cycle.remaining;deadline(now,remaining);
            }
            var fadeAllowance=config.fadeBackground&&(afterClip||config.finishLoop)?fadeMs:0;
            if(pendingMovie===cycle.movie&&cycle.due)return cycle.movie;
            if(!cycle.due || now>=cycle.due || (cycle.target||cycle.due)>now+delay+fadeAllowance){
                if(cycle.due && now>=cycle.due)nextMovie();
                deadline(now,timeForMovie());
            }
        }
        return cycle.movie;
    }
    var hold=duration(config.sceneHoldSeconds),holdUntil=0;
    function recentMatch(match){
        if(!hold || !match)return match;
        var id=dashboard.GetAttributeString('playsin_result_id','')+'|'+match.hero+'|'+match.outcome;
        var now=Date.now();
        if(dashboard.GetAttributeString('playsin_hold_id','')!==id){
            // Start when the player first sees the lobby after the result.
            if(!page.BHasClass('PageVisible'))return match;
            dashboard.SetAttributeString('playsin_hold_id',id);
            dashboard.SetAttributeString('playsin_hold_from',String(now));
        }
        holdUntil=Number(dashboard.GetAttributeString('playsin_hold_from','0'))+hold;
        return now<holdUntil?match:null;
    }
    function timeLeft(until){
        var value=Math.max(0,Math.ceil((until-Date.now())/1000));
        var hours=Math.floor(value/3600),minutes=Math.floor(value/60)%60;
        return (hours?hours+':':'')+('0'+minutes).slice(-2)+':'+('0'+value%60).slice(-2);
    }
    function autoText(rule){
        if(manual!==-1)return 'Авто · возобновить';
        if(rule.index){
            if(hold&&(rule.hero||rule.outcome!=='any')&&holdUntil>Date.now())return 'После матча · '+timeLeft(holdUntil);
            return 'Авто · правило №'+rule.index;
        }
        if(interval&&movies.length<2)return 'Авто · нужен второй фон';
        if(cycle && cycle.due)return 'Следующий через '+timeLeft(cycle.due);
        return randomStart?'Авто · случайный старт':'Авто · по правилам';
    }
    function captionText(){
        if(manual===musicChoice)return 'Музыка';
        if(manual>=0)return 'Фон · '+(manual+1);
        if(cycle && lastRule===0){
            for(var i=0;i<choices.length;i++)if(config.scenes[choices[i]].movie===cycle.movie)return 'Авто · '+(i+1);
        }
        return 'Фон · Авто';
    }
    function closeMenu(restoreFocus){
        menuOpen=false;
        overlay.hittestchildren=false;
        backdrop.visible=false;menu.visible=false;
        toggle.SetHasClass('PlaysinPickerOpen',false);
        if(restoreFocus)toggle.SetFocus();
    }
    function positionMenu(){
        // Panorama returns window coordinates in display pixels, but CSS uses
        // logical pixels. Use the rendered toggle even for right/bottom anchors.
        var anchor=toggle.GetPositionWithinWindow(), origin=overlay.GetPositionWithinWindow();
        var sx=overlay.actualuiscale_x||1, sy=overlay.actualuiscale_y||1;
        var x=((anchor.x===undefined?anchor[0]:anchor.x)-(origin.x===undefined?origin[0]:origin.x))/sx;
        var y=((anchor.y===undefined?anchor[1]:anchor.y)-(origin.y===undefined?origin[1]:origin.y))/sy;
        var width=248;
        var available=overlay.actuallayoutheight/sy, below=y+toggle.actuallayoutheight/sy;
        var room=Math.max(y,available-below);
        var height=Math.min(rows.length,8,Math.max(1,Math.floor(room/32)))*32;
        var top=below+height<=available?below:Math.max(0,y-height);
        var left=Math.max(0,Math.min(x,overlay.actuallayoutwidth/sx-width));
        menu.style.height=height+'px';
        menu.style.position=Math.round(left)+'px '+Math.round(top)+'px 0px';
    }
    function focusRow(index){
        var row=rows[index];
        row.SetFocus();
        if(typeof row.ScrollParentToMakePanelFit==='function')row.ScrollParentToMakePanelFit(0,false);
    }
    function toggleMenu(){
        if(menuOpen){closeMenu(true);return;}
        positionMenu();
        menuOpen=true;
        overlay.hittestchildren=true;
        backdrop.visible=true;menu.visible=true;
        toggle.SetHasClass('PlaysinPickerOpen',true);
        var selected=manual===musicChoice?rows.length-1:manual+1;
        rows.forEach(function(row,index){row.SetHasClass('PlaysinSelected',index===selected);});
        focusRow(selected);
    }
    function choose(index){
        if(!menuOpen)return;
        manual=index;
        saveManual();
        closeMenu(true);
        $.Msg('[Playsin Studio] background='+manual+(manual===musicChoice?' music':manual>=0?' movie='+config.scenes[choices[manual]].movie:' auto'));
        update();
    }
    var autoLabel;
    function addChoice(index,title){
        var row=$.CreatePanel('Button',menu,index===musicChoice?'PlaysinOptionMusic':'PlaysinOption'+(index+1));
        row.AddClass('PlaysinBackgroundOption');
        row.style.width='100%';row.style.height='32px';
        row.hittest=true;row.hittestchildren=false;
        row.SetAcceptsFocus(true);
        var label=$.CreatePanel('Label',row,'');
        label.text=title;label.hittest=false;
        label.style.marginLeft='10px';label.style.verticalAlign='center';
        label.style.maxWidth='214px';label.style.whiteSpace='nowrap';label.style.textOverflow='ellipsis';
        label.style.color='#e4e6ef';label.style.fontSize='17px';
        row.SetPanelEvent('onactivate',function(){choose(index);});
        var ordinal=rows.length;
        row.SetPanelEvent('onmoveup',function(){focusRow((ordinal+rows.length-1)%rows.length);});
        row.SetPanelEvent('onmovedown',function(){focusRow((ordinal+1)%rows.length);});
        row.SetPanelEvent('oncancel',function(){closeMenu(true);});
        row.SetPanelEvent('onblur',function(){
            // Focus is between rows while Panorama delivers InputFocusLost.
            // Let the next row or an external control receive it first.
            $.Schedule(0,function(){
                if(menuOpen && menu.IsValid() && !menu.BHasDescendantKeyFocus())closeMenu(false);
            });
        });
        rows.push(row);
        if(index===-1)autoLabel=label;
    }
    function editingText(panel){
        while(panel){
            if(/TextEntry|SearchBox/i.test(panel.paneltype))return true;
            if(!panel.BHasDescendantKeyFocus())return false;
            var next=null;
            for(var i=0;i<panel.GetChildCount();i++){
                var child=panel.GetChild(i);
                if(child.BHasKeyFocus()||child.BHasDescendantKeyFocus()){next=child;break;}
            }
            panel=next;
        }
        return false;
    }
    function createPicker(){
        picker=$.CreatePanel('Panel',page.FindChildTraverse('PlaysinPageContent')||page,'PlaysinBackgroundPicker');
        picker.hittest=false;picker.hittestchildren=true;
        toggle=$.CreatePanel('Button',picker,'PlaysinBackgroundToggle');
        toggle.hittest=true;toggle.hittestchildren=false;
        toggle.SetHasClass('PlaysinPickerHidden',config.pickerHidden===true);
        caption=$.CreatePanel('Label',toggle,'');
        caption.AddClass('PlaysinPickerShort');caption.hittest=false;
        caption.text=captionText();
        toggle.SetPanelEvent('onactivate',toggleMenu);

        // Keep rows in the home page's input tree, above its stock promotional
        // cards. A native DropDown's popup can dismiss without activating a row.
        overlay=$.CreatePanel('Panel',page,'PlaysinPickerOverlay');
        overlay.style.width='100%';overlay.style.height='100%';
        overlay.style.ignoreParentFlow=true;overlay.style.zIndex='10000';
        overlay.hittest=false;
        backdrop=$.CreatePanel('Button',overlay,'PlaysinPickerDismiss');
        backdrop.style.width='100%';backdrop.style.height='100%';
        backdrop.style.backgroundColor='#00000000';
        backdrop.SetPanelEvent('onactivate',function(){closeMenu(false);});
        menu=$.CreatePanel('Panel',overlay,'PlaysinBackgroundMenu');
        menu.style.width='248px';menu.style.flowChildren='down';
        menu.style.zIndex='1';menu.style.backgroundColor='#202631fa';
        menu.style.overflow='squish scroll';
        menu.hittest=true;menu.hittestchildren=true;
        addChoice(-1,'Авто');
        choices.forEach(function(target,index){
            addChoice(index,(index+1)+'. '+config.scenes[target].title);
        });
        if(hasMusic)addChoice(musicChoice,'Сейчас играет');
        closeMenu();
        var key=config.pickerKey===undefined?'F8':config.pickerKey;
        if(!/^(F(?:[1-9]|1[0-2])|[A-Z0-9])$/.test(key))return;
        try{
            // Same namespace and key spelling as Valve's panorama/dota_keybinds.cfg.
            $.RegisterKeyBind('dota_dashboard','key_'+key.toLowerCase(),function(){
                if(!page.IsValid()||!page.BHasClass('PageVisible')||editingText(dashboard))return;
                toggleMenu();
            });
        }catch(e){$.Msg('[Playsin Studio] picker key '+key+': '+e);}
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
    var previousWidth, musicCard, timeline, fill, elapsed, endTime;
    var generation=0, track=-1, clock=-1, sample=0, length=0, speed=0, anchor=0, stamp=0;
    function clockText(seconds){
        var s=Math.max(0,Math.floor(seconds));
        return Math.floor(s/60)+':'+('0'+s%60).slice(-2);
    }
    function musicTick(g){
        if(g!==generation||!page.IsValid()||!running)return;
        if(!page.BHasClass('PageVisible')){showMusic(musicNode,false,false);return;}
        if(length){
            var position=Math.min(length,anchor+(Date.now()-stamp)*speed/1000);
            var width=(100*position/length)+'%';
            if(width!==previousWidth){(full?fill:compactFill).style.width=width;previousWidth=width;}
            var text=clockText(position);
            var label=full?elapsed:compactElapsed;
            if(label.text!==text)label.text=text;
        }
        $.Schedule(length && speed ? .033 : .12,function(){musicTick(g);});
    }
    // Use the Image panel's intrinsic size as a small loopback status message.
    // A fresh panel prevents a previous image size from satisfying a new read.
    function readImageSize(url,current,done){
        var probe=$.CreatePanel('Image',page,'');
        probe.hittest=false;probe.style.width='fit-children';probe.style.height='fit-children';
        probe.style.opacity='0.01';probe.style.ignoreParentFlow=true;
        var deadline=Date.now()+1500;
        probe.SetImage(url);
        function measure(){
            if(!probe.IsValid())return;
            if(!page.IsValid()||!current()){probe.DeleteAsync(0);return;}
            var w=probe.contentwidth/(probe.actualuiscale_x||1);
            var h=probe.contentheight/(probe.actualuiscale_y||1);
            if(w>=3 && h>=3 && w<=1025 && h<=1025){
                probe.DeleteAsync(0);done([Math.round(w/4)-1,Math.round(h/4)-1]);return;
            }
            if(Date.now()>=deadline){probe.DeleteAsync(0);done(null);return;}
            $.Schedule(.05,measure);
        }
        $.Schedule(.05,measure);
    }
    function pollMusic(g){
        if(g!==generation||!page.IsValid())return;
        var slot=sample++%2, version='?v='+Date.now();
        function readMarker(kind,done){
            readImageSize(musicAddress+kind+slot+'.png'+version,function(){return g===generation;},done);
        }
        function again(){if(g===generation)$.Schedule(.75,function(){pollMusic(g);});}
        function clear(message){
            track=clock=-1;length=0;timeline.visible=false;musicImage.visible=false;dock.visible=false;
            musicHint.text=message||'Включите музыку в выбранном плеере';musicHint.visible=full;
        }
        readMarker('state',function(state){
            if(!state){clear('Откройте Playsin Studio и оставьте её в трее');again();return;}
            placeDock(state[0]%3);
            state[0]=Math.floor(state[0]/3);
            if(!state[0]||(!full&&!side)){clear();again();return;}
            if(track===state[0]&&clock===state[1]){again();return;}
            var remaining=3,parts={};
            ['duration','mode','position'].forEach(function(kind){
                readMarker(kind,function(value){
                    parts[kind]=value;
                    if(--remaining)return;
                    if(!parts.duration||!parts.mode||!parts.position){clear();again();return;}
                    if(track!==state[0]){
                        (full?musicImage:compactImage).SetImage(musicAddress+(full?'card':'widget')+(cardSlot++%2)+'.png'+version);
                    }
                    musicHint.visible=false;musicImage.visible=full;dock.visible=!full;
                    track=state[0];clock=state[1];speed=parts.mode[0]/16;
                    length=parts.duration[0]+256*parts.duration[1];
                    anchor=parts.position[0]+256*parts.position[1];stamp=Date.now();
                    timeline.style.marginTop=(parts.mode[1]?395:246)+'px';
                    timeline.visible=full&&length>0;compactTimeline.visible=!full&&length>0;endTime.text=clockText(length);previousWidth=null;
                    again();
                });
            });
        });
    }
    var musicNode,cardSlot=0,dock,compactImage,compactTimeline,compactFill,compactElapsed;
    var running=false,full=false,side=0;
    var dockScene=-2;
    function placeDock(next){
        if(side===next && dockScene===active)return;
        side=next;dockScene=active;
        var pos=(config.scenes[active]||{}).musicPosition;
        if(pos && isFinite(pos.x) && isFinite(pos.y)){
            var x=Math.max(0,Math.min(1580,pos.x)),y=Math.max(0,Math.min(964,pos.y));
            // Anchor to the nearer edge on wide or narrow dashboards.
            dock.style.horizontalAlign=x>790?'right':'left';dock.style.verticalAlign=y>482?'bottom':'top';
            dock.style.margin=(y>482?0:y)+'px '+(x>790?1580-x:0)+'px '+(y>482?964-y:0)+'px '+(x>790?0:x)+'px';
        }else{
            dock.style.horizontalAlign=next===2?'left':'right';dock.style.verticalAlign='bottom';
            dock.style.margin='0px 24px 126px 24px';
        }
    }
    function showMusic(node,visible,fullscreen){
        if(visible && !musicLayer){
            var first=page.GetChild(0);
            musicLayer=$.CreatePanel('Panel',page,'PlaysinMusicBackground');
            musicLayer.style.width='100%';musicLayer.style.height='100%';
            musicLayer.style.backgroundColor='#000000';musicLayer.style.ignoreParentFlow=true;
            musicLayer.hittest=false;musicLayer.hittestchildren=false;
            if(node.GetParent()===page)page.MoveChildAfter(musicLayer,node);
            else if(first)page.MoveChildBefore(musicLayer,first);
            musicCard=$.CreatePanel('Panel',musicLayer,'');
            musicCard.style.width='640px';musicCard.style.height='448px';
            musicCard.style.horizontalAlign='center';musicCard.style.verticalAlign='center';
            musicImage=$.CreatePanel('Image',musicCard,'PlaysinMusicCard');
            musicImage.style.width='100%';musicImage.style.height='100%';
            musicHint=$.CreatePanel('Label',musicCard,'PlaysinMusicHint');
            musicHint.style.horizontalAlign='center';musicHint.style.verticalAlign='center';
            musicHint.style.fontSize='22px';musicHint.style.color='#c0c6ce';musicHint.visible=false;
            timeline=$.CreatePanel('Panel',musicCard,'PlaysinTimeline');
            timeline.style.width='340px';timeline.style.height='43px';timeline.style.horizontalAlign='center';
            var rail=$.CreatePanel('Panel',timeline,'');
            rail.style.width='100%';rail.style.height='3px';rail.style.backgroundColor='#696969';
            fill=$.CreatePanel('Panel',rail,'PlaysinProgress');
            fill.style.height='100%';fill.style.backgroundColor='#ffffff';
            elapsed=$.CreatePanel('Label',timeline,'PlaysinElapsed');endTime=$.CreatePanel('Label',timeline,'');
            endTime.style.horizontalAlign='right';
            [elapsed,endTime].forEach(function(label){label.style.marginTop='8px';label.style.fontSize='15px';label.style.color='#c0c0c0';});
            dock=$.CreatePanel('Panel',page,'PlaysinMusicWidget');
            dock.hittest=false;dock.hittestchildren=false;dock.style.ignoreParentFlow=true;
            dock.style.width='340px';dock.style.height='116px';dock.style.verticalAlign='bottom';
            dock.style.margin='0px 24px 126px 24px';dock.style.backgroundColor='#13161a';
            dock.style.borderRadius='6px';dock.visible=false;
            compactImage=$.CreatePanel('Image',dock,'');
            compactImage.style.width='340px';compactImage.style.height='92px';
            compactTimeline=$.CreatePanel('Panel',dock,'');
            compactTimeline.style.margin='85px 12px 0px 12px';compactTimeline.style.width='316px';compactTimeline.style.height='30px';
            var smallRail=$.CreatePanel('Panel',compactTimeline,'');
            smallRail.style.width='100%';smallRail.style.height='2px';smallRail.style.backgroundColor='#50565d';
            compactFill=$.CreatePanel('Panel',smallRail,'');
            compactFill.style.height='100%';compactFill.style.backgroundColor='#f4f4f4';
            compactElapsed=$.CreatePanel('Label',compactTimeline,'');
            compactElapsed.style.marginTop='4px';compactElapsed.style.fontSize='14px';compactElapsed.style.color='#c0c6ce';
            musicLayer.visible=false;
        }
        var nextFull=visible&&fullscreen;
        if(!musicLayer || (running===visible && full===nextFull))return;
        if(full!==nextFull){
            if(nextFull && typeof node.Pause==='function'){node.Pause();pausedAt=Date.now();}
            if(full && typeof node.Play==='function'){
                node.Play();
                if(pausedAt){rememberStart(startedAt+Date.now()-pausedAt);pausedAt=0;}
            }
            for(var owner=page;owner;owner=owner.GetParent())owner.SetHasClass('PlaysinMusicHome',nextFull);
        }
        running=visible;full=nextFull;musicNode=node;generation++;
        musicLayer.visible=full;dock.visible=false;
        if(visible){
            track=clock=-1;length=0;timeline.visible=false;musicImage.visible=false;musicHint.visible=false;
            pollMusic(generation);musicTick(generation);
        }
    }
    // Keep the existing player and fade only its brightness. Never replace
    // the movie from a stale callback after a rapid manual change.
    var transition=0;
    function changeMovie(node,movie){
        var ticket=++transition;
        pendingMovie='';
        var canFade=config.fadeBackground && typeof node.SetHasClass==='function';
        function swap(){
            if(ticket!==transition)return;
            var faded=pendingMovie===movie;
            pendingMovie='';
            if(node.IsValid&&!node.IsValid())return;
            try{
                if(!page.IsValid())return;
                var prior=displayed;
                if(prior || movie!=='lobby'){
                    if(prior!==movie)node.SetMovie('file://{resources}/videos/dota_studio/'+movie+'.webm');
                    if(typeof node.Play==='function')node.Play();
                }
                displayed=movie;
                if(movies.length && (prior!==movie||!startedAt)){
                    pausedAt=0;
                    var now=Date.now();
                    rememberStart(now);
                    if(cycle && movie===cycle.movie && cycle.due && loops[movies.indexOf(movie)]){
                        // Anchor at the actual swap, even when the fade callback
                        // was late. A recreated local player starts a fresh loop.
                        deadline(now,faded?timeForMovie():Math.max(0,(cycle.target||cycle.due)-now));
                    }
                }
                if(config.dashboardBackground)dashboard.SetAttributeString('playsin_dashboard_movie',movie);
                for(var owner=page;owner;owner=owner.GetParent()){
                    if(!activeMovie)owner.SetHasClass('PlaysinMusicHome',false);
                    if(config.backdropContrast){
                        if(prior)owner.SetHasClass('PlaysinBackdrop_'+prior,false);
                        owner.SetHasClass('PlaysinBackdrop_'+movie,true);
                    }
                }
            }finally{
                if(canFade)node.SetHasClass('PlaysinFadeOut',false);
            }
        }
        if(canFade&&activeMovie&&movie!==displayed&&!full&&page.BHasClass('PageVisible')){
            // Count a complete loop from the swap itself. A clip shorter than
            // the fade-out must not be superseded before the player sees it.
            if((afterClip||config.finishLoop)&&cycle&&cycle.due&&movie===cycle.movie){
                cycle.due+=fadeMs;cycle.target+=fadeMs;persistCycle();
            }
            pendingMovie=movie;
            node.SetHasClass('PlaysinFadeOut',true);
            $.Schedule(fadeMs/1000,swap);
        }else swap();
    }
    function update(){
        var d=new Date();
        var minute=('0'+d.getHours()).slice(-2)+':'+('0'+d.getMinutes()).slice(-2);
        var match=recentMatch(studioLastPlayedMatch());
        var r=select(match,minute), node=config.dashboardBackground?dashboard.FindChildTraverse('PlaysinDashboardMovie'):page.FindChildTraverse('DotaStudioLobbyMovie');
        if(node && choices.length && !picker)createPicker();
        if(menuOpen){
            if(!page.BHasClass('PageVisible'))closeMenu();
            else positionMenu();
        }
        if(!node)return 0.1;
        var movie=currentMovie(r);
        if(r.target!==active||r.index!==lastRule||movie!==activeMovie){
            var old=active, next=config.scenes[r.target];
            if(movie!==activeMovie){
                changeMovie(node,movie);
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
        if(caption){
            var title=captionText();
            if(caption.text!==title)caption.text=title;
            var hint=autoText(r);
            if(autoLabel.text!==hint)autoLabel.text=hint;
        }
        if(musicAddress){
            if(manual===musicChoice&&displayed!==activeMovie){
                transition++;activeMovie=displayed;pendingMovie='';
                if(config.fadeBackground&&node.SetHasClass)node.SetHasClass('PlaysinFadeOut',false);
            }
            showMusic(node,page.BHasClass('PageVisible'),manual===musicChoice);
        }
        if(cycle&&cycle.due)return Math.max(.02,Math.min(1,(cycle.due-Date.now())/1000));
        return 1;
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
