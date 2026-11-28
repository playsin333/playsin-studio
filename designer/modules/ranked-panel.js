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
        function setCompact(enabled){
            play.SetHasClass('PlaysinRankedCompact',enabled);
            label.text=enabled?'Настройки':'Свернуть настройки';
        }
        button.SetPanelEvent('onactivate',function(){setCompact(!play.BHasClass('PlaysinRankedCompact'));});
        setCompact(true);
    }
    $.Schedule(0,bind);
})();
