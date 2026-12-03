// Stat Site Buttons by Egezenn, based on yujin sharingan's Dotabuff in Profiles (GPL-3.0).
(function(){
    var site=/*SITE*/"Dotabuff",root=$.GetContextPanel();
    var domains={Dotabuff:'www.dotabuff.com',STRATZ:'stratz.com',OpenDota:'www.opendota.com'};
    function mount(){
        if(!root.IsValid())return;
        var friend=root.FindChildTraverse('FriendsID'),group=root.FindChildTraverse('MatchIDContainer');
        var id=friend||(group&&group.FindChildTraverse('MatchID'));
        if(!id){$.Schedule(0.5,mount);return;}
        var button=$.CreatePanel('Button',id.GetParent(),'PlaysinStatButton');
        button.style.width='fit-children';button.style.height='26px';button.style.padding='2px 8px';
        button.style.backgroundColor='#26323ee6';button.style.verticalAlign='center';
        var label=$.CreatePanel('Label',button,'');label.text=site;label.hittest=false;label.style.fontSize='15px';label.style.color='#dce6ed';
        button.SetPanelEvent('onactivate',function(){
            var current=String(id.text||'').trim();
            if(/^[1-9][0-9]{0,18}$/.test(current))
                $.DispatchEvent('ExternalBrowserGoToURL','https://'+domains[site]+(friend?'/players/':'/matches/')+current);
        });
    }
    $.Schedule(0,mount);
}());
