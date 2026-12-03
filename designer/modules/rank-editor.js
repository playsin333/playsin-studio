(function(){
    var defaults=/*OPTIONS*/null, resolve=/*RESOLVE*/null;
    var page=$.GetContextPanel(), root=page;
    while(root.GetParent())root=root.GetParent();
    var editor,openButton,lastState=null;
    var names=['По ПТС','Рекрут','Страж','Рыцарь','Герой','Легенда','Властелин','Божество','Титан'];
    function label(parent,text,id){
        var p=$.CreatePanel('Label',parent,id||'');p.text=text;p.hittest=false;return p;
    }
    function button(parent,text,id,action){
        var b=$.CreatePanel('Button',parent,id);b.AddClass('PlaysinRankAction');label(b,text);b.SetPanelEvent('onactivate',action);return b;
    }
    function state(){
        var s=root.GetAttributeString('playsin_rank_session','');
        return s?JSON.parse(s):defaults;
    }
    function draw(options){
        var rank=resolve(options),custom=options.localMmr!==null;
        page.SetHasClass('PlaysinCustomRating',custom);
        page.SetHasClass('PlaysinCustomBadge',!!rank);
        var number=page.FindChildTraverse('PlaysinLocalMMR'),badge=page.FindChildTraverse('PlaysinHistoryBadge');
        number.text=custom?String(options.localMmr).replace(/\B(?=(\d{3})+(?!\d))/g,'\u00a0'):'';
        page.SetHasClass('PlaysinEditHint',options.showRankEdit===true);
        badge.RemoveAndDeleteChildren();
        if(rank){
            var texture=function(asset){
                var p=$.CreatePanel('Image',badge,'');p.style.width='100%';p.style.height='100%';
                p.SetImage('s2r://panorama/images/rank_tier_icons/'+asset+'_psd.vtex');
            };
            texture(rank.badge);if(rank.tier<8)texture('pip'+rank.stars);
            drawLeaderboardPlace(badge,rank.place);
        }
    }
    function close(){
        if(editor){editor.visible=false;editor.DeleteAsync(0);editor=null;}
    }
    function commit(options){
        if(!page.BHasClass('LocalUser')){close();return;}
        root.SetAttributeString('playsin_rank_session',JSON.stringify(options));
        root.SetAttributeString('playsin_rank_medal',JSON.stringify(resolve(options)));
        close();lastState=null;refresh();
    }
    function open(){
        if(editor||!page.BHasClass('LocalUser'))return;
        var draft=state();draft=JSON.parse(JSON.stringify(draft));
        editor=$.CreatePanel('Panel',page,'PlaysinRankEditor');editor.hittest=true;
        label(editor,'ПТС и медаль');label(editor,'В своём профиле до выхода из Dota.').AddClass('PlaysinRankHint');
        function entry(caption,id,value){
            label(editor,caption);var input=$.CreatePanel('TextEntry',editor,id);
            input.text=value===null?'':String(value);return input;
        }
        var mmr=entry('ПТС · пусто для штатного значения','PlaysinRankInput',draft.localMmr);
        function choice(id,options,current,change){
            var b=button(editor,'',id,function(){current=(current+1)%options.length;b.GetChild(0).text=options[current];change(current);});
            b.GetChild(0).text=options[current];return b;
        }
        choice('PlaysinRankHintSwitch',['Кнопка «Изменить ПТС» · скрыта','Кнопка «Изменить ПТС» · под MMR'],draft.showRankEdit?1:0,function(i){draft.showRankEdit=i===1;});
        var stars,place,variant;
        function fields(){var tier=resolve(draft);stars.visible=draft.localTier>0&&draft.localTier<8;place.GetParent().visible=variant.visible=!!(tier&&tier.tier===8);}
        choice('PlaysinRankTier',names.map(function(n){return 'Медаль · '+n;}),draft.localTier,function(i){draft.localTier=i;fields();});
        stars=choice('PlaysinRankStars',['1 звезда','2 звезды','3 звезды','4 звезды','5 звёзд'],draft.localStars-1,function(i){draft.localStars=i+1;});
        var variants=['auto','inactive','rank8','rank8a','rank8b','rank8c'];
        variant=choice('PlaysinRankVariant',['По месту','Без таблицы','В таблице','Топ 5 000','Топ 100','Топ 10'],Math.max(0,variants.indexOf(draft.immortalStyle)),function(i){draft.immortalStyle=variants[i];});
        var leader=$.CreatePanel('Panel',editor,'');leader.style.flowChildren='down';
        label(leader,'Место Титана · пусто без места');
        place=$.CreatePanel('TextEntry',leader,'PlaysinRankPlace');place.text=draft.leaderPlace?String(draft.leaderPlace):'';
        var error=label(editor,'','PlaysinRankError');
        function read(){
            if(!/^\d{0,5}$/.test(mmr.text)||!/^\d{0,5}$/.test(place.text)){error.text='Введите число от 0 до 99999.';return false;}
            draft.localMmr=mmr.text===''?null:Number(mmr.text);draft.leaderPlace=Number(place.text);return true;
        }
        mmr.SetPanelEvent('ontextentrychange',function(){if(read())fields();});
        button(editor,'Применить','PlaysinRankSave',function(){if(read())commit(draft);});
        button(editor,'Вернуть штатные ПТС и медаль','PlaysinRankRestore',function(){
            draft.localMmr=null;draft.localTier=0;draft.leaderPlace=0;commit(draft);
        });
        button(editor,'Закрыть','PlaysinRankCancel',close);fields();mmr.SetFocus();
    }
    function refresh(){
        var own=page.BHasClass('LocalUser'),number=page.FindChildTraverse('PlaysinLocalMMR');
        if(!own||!number){close();lastState=null;return;}
        if(!openButton){
            openButton=page.FindChildTraverse('PlaysinEditRank');
            if(!openButton)return;
            openButton.SetPanelEvent('onactivate',open);
        }
        var options=state(),key=JSON.stringify(options);
        if(key!==lastState){draw(options);lastState=key;}
    }
    function watch(){if(!page.IsValid())return;refresh();$.Schedule(.5,watch);}
    $.Schedule(0,watch);
}());
