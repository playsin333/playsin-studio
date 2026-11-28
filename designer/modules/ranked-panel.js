// Only toggle presentation. All matchmaking actions stay on Valve's controls.
(function(){
    var root=$.GetContextPanel();
    $.Schedule(0,function(){
        var content=root.FindChildTraverse('PlaySlideOutContent');
        if(!content||root.FindChildTraverse('PlaysinRankedSettings'))return;
        var button=$.CreatePanel('Button',content,'PlaysinRankedSettings');
        var label=$.CreatePanel('Label',button,'');
        label.hittest=false;
        function showCompact(enabled){
            root.SetHasClass('PlaysinRankedCompact',enabled);
            label.text=enabled?'Настройки':'Свернуть настройки';
        }
        button.SetPanelEvent('onactivate',function(){showCompact(!root.BHasClass('PlaysinRankedCompact'));});
        showCompact(true);
    });
})();
