// friend_menu.xml owns the local mini showcase. Other players' showcases have separate roots.
(function(){
    var menu=$.GetContextPanel(),rank=/*MEDAL*/null;
    var root=menu,last=null,original={};while(root.GetParent())root=root.GetParent();
    function bind(){
        if(!menu.IsValid())return;
        var own=menu.FindChildTraverse('MiniShowcase');
        var badge=own&&own.FindChildTraverse('RankTierContainer');
        if(!badge){$.Schedule(.5,bind);return;}
        var overlay=badge.FindChildTraverse('PlaysinOwnBadge');
        var encoded=root.GetAttributeString('playsin_rank_medal',''),selected=encoded?JSON.parse(encoded):rank;
        if(!overlay||encoded!==last){
            if(overlay)overlay.RemoveAndDeleteChildren();else overlay=$.CreatePanel('Panel',badge,'PlaysinOwnBadge');
            overlay.hittest=false;overlay.hittestchildren=false;overlay.style.width='100%';overlay.style.height='100%';
            var nativeParts=['RankTier','RankPips','RankLeaderboard','EliteFX','BackgroundFX','RankTierProgress'];
            nativeParts.forEach(function(id){
                var n=badge.FindChildTraverse(id);if(!n)return;
                if(selected){if(!original[id]||original[id].panel!==n)original[id]={panel:n,opacity:n.style.opacity};n.style.opacity='0';}
                else if(original[id]){n.style.opacity=original[id].opacity||'1';delete original[id];}
            });
            function icon(name){
                var p=$.CreatePanel('Image',overlay,'');p.style.width='100%';p.style.height='100%';
                p.SetImage('s2r://panorama/images/rank_tier_icons/'+name+'_psd.vtex');
            }
            last=encoded;overlay.visible=!!selected;
            if(selected){icon(selected.badge);if(selected.tier<8)icon('pip'+selected.stars);}
            if(selected)drawLeaderboardPlace(overlay,selected.place);
        }
        $.Schedule(2,bind);
    }
    $.Schedule(0,bind);
}());
