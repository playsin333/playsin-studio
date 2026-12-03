// Inspired by Auto Accept Match by MeGaNeKoS (dota2-minify, GPL-3.0).
(function(){
    var popup=$.GetContextPanel(),started=false,cancelled=false;
    function waitForPrompt(){
        if(!popup.IsValid()||started||cancelled)return;
        var button=popup.FindChildTraverse('Button0'),prompt=popup.FindChildTraverse('PopupAcceptDeclineMatchPanel');
        if(!button||!prompt||!button.actuallayoutwidth||popup.BHasClass('Hidden')){
            $.Schedule(0.1,waitForPrompt);return;
        }
        started=true;
        ['Button0','Button1','SearchAgain'].forEach(function(id){
            var control=popup.FindChildTraverse(id);
            if(control)$.RegisterEventHandler('Activated',control,function(){cancelled=true;return false;});
        });
        $.Schedule(/*DELAY*/3,function(){
            if(!cancelled&&popup.IsValid()&&button.IsValid()&&button.enabled&&button.actuallayoutwidth&&
                !popup.BHasClass('Hidden')&&!prompt.BHasClass('Accepted'))
                $.DispatchEvent('Activated',button,'mouse');
        });
    }
    $.Schedule(0,waitForPrompt);
}());
