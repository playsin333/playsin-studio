(function () {
    var root = $.GetContextPanel();
    var seed = {"start":0,"last":0,"rolls":0,"offers":[],"prior":1234567890};
    var tokens = ["#DOTA_Item_Benevolent_Companion", "#DOTA_Item_Bladeform_Legacy", "#DOTA_Item_Bladeform_Legacy_Bundle", "#DOTA_Item_Blades_of_Voth_Domosh", "#DOTA_Item_Blades_of_Voth_Domosh__Bundle", "#DOTA_Item_Claszian_Apostasy", "#DOTA_Item_Compass_of_the_Rising_Gale", "#DOTA_Item_Compass_of_the_Rising_Gale_Bundle", "#DOTA_Item_Crown_of_the_One_True_King", "#DOTA_Item_Crownfall_The_Devotions_of_Dragonus", "#DOTA_Item_Crownfall_The_Resurrection_of_Shen", "#DOTA_Item_Demon_Eater", "#DOTA_Item_Demon_Eater_Bundle", "#DOTA_Item_Dread_Retribution", "#DOTA_Item_Dread_Retribution_Bundle", "#DOTA_Item_Eminence_of_Ristul", "#DOTA_Item_Feast_of_Abscession", "#DOTA_Item_Feast_of_Abscession_Bundle", "#DOTA_Item_Fiery_Soul_of_the_Slayer", "#DOTA_Item_Flockhearts_Gamble", "#DOTA_Item_Flockhearts_Gamble_Bundle", "#DOTA_Item_Fractal_Horns_of_Inner_Abysm", "#DOTA_Item_Fractal_Horns_of_Inner_Abysm__Bundle", "#DOTA_Item_Frost_Avalanche", "#DOTA_Item_Frost_Avalanche_Bundle", "#DOTA_Item_Great_Sages_Reckoning", "#DOTA_Item_Great_Sages_Reckoning_Bundle", "#DOTA_Item_King_Kringle", "#DOTA_Item_Manifold_Paradox", "#DOTA_Item_Manifold_Paradox_Bundle", "#DOTA_Item_Maw_of_the_Megalodon", "#DOTA_Item_Phantom_Advent", "#DOTA_Item_Phantom_Advent_Bundle", "#DOTA_Item_Planetfall", "#DOTA_Item_Swine_of_the_Sunken_Galley", "#DOTA_Item_Swine_of_the_Sunken_Galley_Bundle", "#DOTA_Item_Tempest_Helm_of_the_Thundergod", "#DOTA_Item_Tempest_Helm_of_the_Thundergod_Bundle", "#DOTA_Item_The_Eminence_of_Ristul_Bundle", "#DOTA_Item_The_Magus_Cypher", "#DOTA_Item_The_Magus_Cypher_Bundle", "#DOTA_Item_The_One_True_King_Bundle", "#DOTA_Item_Voidstorm_Asylum"];
    var arcana = {};
    function normalize(text) { return String(text || '').trim().toLowerCase(); }
    tokens.forEach(function (token) {
        var title = $.Localize(token);
        if (title && title !== token && title.charAt(0) !== '#') arcana[normalize(title)] = title;
    });
    // Keep the same state if the dashboard recreates the shop during a session.
    var dashboard = root;
    while (dashboard.GetParent()) dashboard = dashboard.GetParent();
    var state = dashboard.ancientCandyState || seed;
    dashboard.ancientCandyState = state;
    var session = dashboard.ancientCandyPending || {roll:null};
    dashboard.ancientCandyPending=session;
    var address=/*COUNTER_ADDRESS*/null;
    var capturedPrior=dashboard.ancientCandySeed;
    if(capturedPrior===undefined)capturedPrior=dashboard.ancientCandySeed=seed.prior;
    var inFlight=false, acknowledged=-1, nextTry=0;
    function synchronize(){
        if(!address || !state.start || inFlight || acknowledged===state.rolls || Date.now()<nextTry)return;
        inFlight=true;
        var rolls=state.rolls, nonce=Date.now();
        function read(part,low){
            var image=$.CreatePanel('Image',root,'');
            image.hittest=false;image.style.ignoreParentFlow=true;image.style.opacity='0.01';
            image.style.width='fit-children';image.style.height='fit-children';
            var expires=Date.now()+2000;
            image.SetImage(address+'candy/'+state.start+'/'+rolls+'/'+capturedPrior+'/'+part+'/'+nonce+'/state.png');
            function measure(){
                if(!image.IsValid()){inFlight=false;nextTry=Date.now()+2500;return;}
                var w=image.contentwidth/(image.actualuiscale_x||1),h=image.contentheight/(image.actualuiscale_y||1);
                if(w>=3 && h>=3 && w<=1025 && h<=1025){
                    image.DeleteAsync(0);
                    var value=Math.round(w/4)-1+256*(Math.round(h/4)-1);
                    if(part===0){read(1,value);return;}
                    var total=value*65536+low;
                    inFlight=false;
                    if(total>999999999){nextTry=Date.now()+2500;return;}
                    state.prior=total;acknowledged=rolls;render();
                }else if(Date.now()>expires){
                    image.DeleteAsync(0);inFlight=false;nextTry=Date.now()+2500;
                }else $.Schedule(.05,measure);
            }
            $.Schedule(.05,measure);
        }
        read(0,0);
    }
    var candidate = '';
    var label, boundButton, lastCards=null, published=-1;

    function day(ms) {
        var d = new Date(ms);
        return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000;
    }
    function save() {
        $.Msg('AncientCandyV1 ' + JSON.stringify(state));
    }
    function render() {
        var days = Math.max(0, day(Date.now()) - day(state.last || state.start || Date.now()));
        var total=Math.min(999999999,(state.prior||0)+state.rolls);
        if(total!==published && dashboard.SetAttributeInt){
            dashboard.SetAttributeInt('playsin_candy_count',total);published=total;
        }
        if(label && label.IsValid())label.text = 'Круток: ' + total + '   ·   Дней без арканы: ' + days;
    }
    function rewardName(panel,depth){
        if(!panel || depth>3)return '';
        var value=normalize(panel.text);
        if(value && value.indexOf('reward_name')<0)return value;
        if(!panel.GetChildCount)return '';
        for(var i=0;i<panel.GetChildCount();i++){
            value=rewardName(panel.GetChild(i),depth+1);
            if(value)return value;
        }
        return '';
    }
    function cards() {
        var rows = root.FindChildrenWithClassTraverse('CandyRewardName');
        var names = [];
        for (var i = 0; i < rows.length; i++) {
            var text=rewardName(rows[i],0);
            if(!text)return null;
            names.push(text);
        }
        return names.length ? names : null;
    }
    function observe() {
        if (!root.IsValid()) return;
        if (!label.IsValid() || (boundButton.IsValid && !boundButton.IsValid())) { $.Schedule(0.25,init); return; }
        var names = cards();
        var key = names && JSON.stringify(names);
        var pending=session.roll;
        if (pending && Date.now() > pending.until) pending=session.roll=null;
        if (key && key === candidate && (!pending || names.length === pending.size)) {
            lastCards=names;
            var rolled = pending && pending.before !== key;
            var hits = names.filter(function (name) { return typeof arcana[name] === 'string'; });
            var newHit = hits.some(function (name) { return state.offers.indexOf(name) < 0; });
            if (rolled) { state.rolls++; session.roll=null; }
            if (newHit || (rolled && hits.length)) {
                state.last = Date.now();
                state.lastOffers = hits.map(function(name) { return arcana[name]; });
            }
            if (!state.start || rolled || JSON.stringify(hits) !== JSON.stringify(state.offers)) {
                if (!state.start) state.start = Date.now();
                state.offers = hits;
                save();
            }
            render();
        }
        synchronize();
        candidate = key;
        if (pending || label.actuallayoutwidth > 0) $.Schedule(0.25, observe);
        else $.Schedule(1, observe);
    }
    function init() {
        if (!root.IsValid()) return;
        var button = root.FindChildTraverse('RerollButton');
        label = root.FindChildTraverse('AncientCandyCounter');
        if (!button || !label) { $.Schedule(0.25, init); return; }
        // Observe activation alongside the native handler, which retains ownership of the roll.
        if(boundButton!==button){
            boundButton=button;
            $.RegisterEventHandler('Activated', button, function () {
                // Native activation may already have cleared the labels for loading.
                var names = cards() || lastCards;
                if (names && (!session.roll || Date.now()>session.roll.until)) session.roll = {before: JSON.stringify(names), size: names.length, until: Date.now() + 12000};
                return false;
            });
        }
        render();
        observe();
    }
    $.Schedule(0, init);
}());
