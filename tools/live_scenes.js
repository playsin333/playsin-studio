// Runs in the normal Dota home page. The same Movie panel plays each background.
(function(){
    var page=$.GetContextPanel(), config=/*DS_LIVE_BEGIN*//*LIVE_CONFIG*/null/*DS_LIVE_END*/;
    if(!config)return;
    var active=-1, activeMovie='', lastRule=-1, clockGeneration=0;
    var choices=config.buttons||[], manual=-1, picker, toggle, caption, overlay, backdrop, menu;
    var rows=[], menuOpen=false;
    var dashboard=page;
    while(dashboard.GetParent())dashboard=dashboard.GetParent();
    if(choices.length){
        var saved=dashboard.GetAttributeInt('playsin_manual_background',-1);
        if(saved>=0 && saved<choices.length)manual=saved;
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
        var height=rows.length*32, width=248;
        var available=overlay.actuallayoutheight/sy, below=y+toggle.actuallayoutheight/sy;
        var top=below+height<=available?below:Math.max(0,y-height);
        var left=Math.max(0,Math.min(x,overlay.actuallayoutwidth/sx-width));
        menu.style.position=Math.round(left)+'px '+Math.round(top)+'px 0px';
    }
    function toggleMenu(){
        if(menuOpen){closeMenu(true);return;}
        positionMenu();
        menuOpen=true;
        overlay.hittestchildren=true;
        backdrop.visible=true;menu.visible=true;
        toggle.SetHasClass('PlaysinPickerOpen',true);
        rows.forEach(function(row,index){row.SetHasClass('PlaysinSelected',index===manual+1);});
        rows[manual+1].SetFocus();
    }
    function choose(index){
        if(!menuOpen)return;
        manual=index;
        dashboard.SetAttributeInt('playsin_manual_background',manual);
        caption.text=index<0?'Фон · Авто':'Фон · '+(index+1);
        closeMenu(true);
        $.Msg('[Playsin Studio] background='+manual+(manual>=0?' movie='+config.scenes[choices[manual]].movie:' auto'));
        update();
    }
    function addChoice(index,title){
        var row=$.CreatePanel('Button',menu,'PlaysinOption'+(index+1));
        row.AddClass('PlaysinBackgroundOption');
        row.style.width='100%';row.style.height='32px';
        row.hittest=true;row.hittestchildren=false;
        row.SetAcceptsFocus(true);
        var label=$.CreatePanel('Label',row,'');
        label.text=title;label.hittest=false;
        label.style.marginLeft='10px';label.style.verticalAlign='center';
        label.style.color='#e4e6ef';label.style.fontSize='17px';
        row.SetPanelEvent('onactivate',function(){choose(index);});
        var ordinal=index+1;
        row.SetPanelEvent('onmoveup',function(){rows[(ordinal+rows.length-1)%rows.length].SetFocus();});
        row.SetPanelEvent('onmovedown',function(){rows[(ordinal+1)%rows.length].SetFocus();});
        row.SetPanelEvent('oncancel',function(){closeMenu(true);});
        row.SetPanelEvent('onblur',function(){
            // Focus is between rows while Panorama delivers InputFocusLost.
            // Let the next row or an external control receive it first.
            $.Schedule(0,function(){
                if(menuOpen && menu.IsValid() && !menu.BHasDescendantKeyFocus())closeMenu(false);
            });
        });
        rows.push(row);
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
        caption.text=manual<0?'Фон · Авто':'Фон · '+(manual+1);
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
        menu.hittest=false;menu.hittestchildren=true;
        addChoice(-1,'Авто · по правилам');
        choices.forEach(function(target,index){
            addChoice(index,(index+1)+'. '+config.scenes[target].title);
        });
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
    function update(){
        var d=new Date();
        var minute=('0'+d.getHours()).slice(-2)+':'+('0'+d.getMinutes()).slice(-2);
        var match=studioLastPlayedMatch();
        var r=select(match,minute), node=config.dashboardBackground?dashboard.FindChildTraverse('PlaysinDashboardMovie'):page.FindChildTraverse('DotaStudioLobbyMovie');
        if(node && choices.length && !picker)createPicker();
        if(menuOpen){
            if(!page.BHasClass('PageVisible'))closeMenu();
            else positionMenu();
        }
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
