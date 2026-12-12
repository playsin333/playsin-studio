// Inspired by Auto Accept Match by MeGaNeKoS (dota2-minify, GPL-3.0).
(function(){
    var popup=$.GetContextPanel(), attempts=0, cancelled=false;
    function valid(panel){return !!panel && panel.IsValid();}
    function visible(panel){
        return valid(panel) && panel.visible!==false && !panel.BHasClass('Hidden');
    }
    function waitForPrompt(){
        if(!valid(popup)||cancelled)return;
        var button=popup.FindChildTraverse('Button0');
        var prompt=popup.FindChildTraverse('PopupAcceptDeclineMatchPanel');
        function ready(){
            return visible(popup) && visible(prompt) && visible(button) &&
                button.enabled && button.actuallayoutwidth>0 && !prompt.BHasClass('Accepted') &&
                popup.FindChildTraverse('Button0')===button &&
                popup.FindChildTraverse('PopupAcceptDeclineMatchPanel')===prompt;
        }
        if(!ready()){
            if(++attempts<100)$.Schedule(0.1,waitForPrompt);
            return;
        }
        ['Button0','Button1','SearchAgain'].forEach(function(id){
            var control=popup.FindChildTraverse(id);
            if(valid(control))$.RegisterEventHandler('Activated',control,function(){cancelled=true;return false;});
        });
        // A popup can close or be recycled during the delay. Never reuse that countdown.
        var remaining=/*DELAY*/3;
        function tick(){
            if(cancelled || !ready())return;
            if(remaining<=0){
                cancelled=true;
                $.DispatchEvent('Activated',button,'mouse');
                return;
            }
            var step=Math.min(0.2,remaining);
            remaining=Math.max(0,Math.round((remaining-step)*1000)/1000);
            $.Schedule(step,tick);
        }
        tick();
    }
    $.Schedule(0,waitForPrompt);
}());
