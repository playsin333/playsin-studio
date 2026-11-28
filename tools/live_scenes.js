// Runs in the normal Dota home page. The same Movie panel plays each background.
(function(){
    var page=$.GetContextPanel(), config=/*DS_LIVE_BEGIN*//*LIVE_CONFIG*/null/*DS_LIVE_END*/;
    if(!config)return;
    var active=-1, activeMovie='', lastRule=-1, clockGeneration=0;
    var choices=config.buttons||[], manual=-1, picker, toggle;
    var dashboard=page;
    while(dashboard.GetParent())dashboard=dashboard.GetParent();
    if(choices.length){
        var saved=dashboard.GetAttributeInt('playsin_manual_background',-1);
        if(saved>=0 && saved<choices.length)manual=saved;
    }
    function selectedIndex(){
        var selected=toggle.GetSelected();
        var match=selected && /^PlaysinOption(\d+)$/.exec(selected.id);
        if(!match)return null;
        var index=Number(match[1])-1;
        return index>=-1 && index<choices.length?index:null;
    }
    function setChoice(index){
        if(index===null || manual===index)return false;
        manual=index;
        dashboard.SetAttributeInt('playsin_manual_background',manual);
        $.Msg('[Playsin Studio] background='+manual+(manual>=0?' movie='+config.scenes[choices[manual]].movie:' auto'));
        return true;
    }
    function addChoice(index,title){
        var option=$.CreatePanel('Button',toggle,'PlaysinOption'+(index+1));
        option.AddClass('PlaysinBackgroundOption');
        var shortLabel=$.CreatePanel('Label',option,'');
        shortLabel.AddClass('PlaysinPickerShort');
        shortLabel.text=index<0?'Фон · Авто':'Фон · '+(index+1);
        var longLabel=$.CreatePanel('Label',option,'');
        longLabel.AddClass('PlaysinPickerLong');
        longLabel.text=title;
        // The popup hit-tests its full row, including both labels. A plain
        // Panel responds to a scripted Activated but need not activate on a click.
        shortLabel.hittest=false;longLabel.hittest=false;
        toggle.AddOption(option);
        option.hittest=true;option.hittestchildren=false;
        option.SetPanelEvent('onactivate',function(){
            if(!toggle.BHasClass('DropDownMenuVisible'))return;
            setChoice(index);
            toggle.SetSelectedIndex(index+1);
            if(toggle.BHasClass('DropDownMenuVisible'))
                $.DispatchEvent('Cancelled',toggle.AccessDropDownMenu(),'mouse');
            update();
        });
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
        // A stock DropDown dismisses on outside clicks and has its own focus handling.
        toggle=$.CreatePanel('DropDown',picker,'PlaysinBackgroundToggle');
        toggle.SetHasClass('PlaysinPickerHidden',config.pickerHidden===true);
        addChoice(-1,'Авто · по правилам');
        choices.forEach(function(target,index){
            addChoice(index,(index+1)+'. '+config.scenes[target].title);
        });
        toggle.SetSelectedIndex(manual+1);
        toggle.SetPanelEvent('oninputsubmit',function(){
            if(setChoice(selectedIndex()))update();
        });
        var key=config.pickerKey===undefined?'F8':config.pickerKey;
        if(!/^(F(?:[1-9]|1[0-2])|[A-Z0-9])$/.test(key))return;
        try{
            // Same namespace and key spelling as Valve's panorama/dota_keybinds.cfg.
            $.RegisterKeyBind('dota_dashboard','key_'+key.toLowerCase(),function(){
                if(!page.IsValid()||!page.BHasClass('PageVisible')||editingText(dashboard))return;
                if(toggle.BHasClass('DropDownMenuVisible')){
                    $.DispatchEvent('Cancelled',toggle.AccessDropDownMenu(),'keyboard');
                    toggle.SetFocus();
                }else $.DispatchEvent('Activated',toggle,'keyboard');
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
        // Native keyboard/controller selection can be committed before or
        // after oninputsubmit, depending on the active input device.
        if(toggle&&!toggle.BHasClass('DropDownMenuVisible'))setChoice(selectedIndex());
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
