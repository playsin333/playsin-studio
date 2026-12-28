// The home page stays loaded while playing. Keep the last completed game on
// DotaDashboard so going back to the menu or recreating this page retains it.
function studioLastPlayedMatch(){
    var dashboard=$.GetContextPanel();
    while(dashboard.GetParent())dashboard=dashboard.GetParent();
    var storedHero=dashboard.GetAttributeString('dota_studio_match_hero','');
    var storedOutcome=dashboard.GetAttributeString('dota_studio_match_outcome','');
    var previous=storedHero && (storedOutcome==='win'||storedOutcome==='loss') ? {hero:storedHero,outcome:storedOutcome} : null;
    try{
        // Game-state numbers changed as Valve added phases. Prefer the build's
        // named enum; in contexts without it a non-neutral winner is mandatory.
        if(typeof DOTA_GameState!=='undefined'&&typeof DOTA_GameState.DOTA_GAMERULES_STATE_POST_GAME==='number'&&
            Game.GetState()!==DOTA_GameState.DOTA_GAMERULES_STATE_POST_GAME){
            // A second game can have exactly the same hero and result.
            if(dashboard.GetAttributeString('playsin_result_seen',''))dashboard.SetAttributeString('playsin_result_seen','');
            return previous;
        }
        var winner=Game.GetGameWinner(),id=Players.GetLocalPlayer();
        if((winner!==2&&winner!==3)||id<0||!Players.IsValidPlayerID(id)||Players.IsSpectator(id)||
            Players.IsLocalPlayerLiveSpectating()||Players.IsLocalPlayerInPerspectiveCamera())return previous;
        var map=Game.GetMapInfo(),file=map&&String(map.map_name||'').toLowerCase();
        if(file!=='maps/dota.vpk'&&file!=='maps/hero_demo_main.vpk')return previous;
        var player=Game.GetLocalPlayerInfo(),team=Players.GetTeam(id);
        if(!player||player.player_id!==id||player.player_team_id!==team||(team!==2&&team!==3))return previous;
        var entity=Players.GetPlayerHeroEntityIndex(id);
        if(entity<0||!Entities.IsValidEntity(entity)||!Entities.IsHero(entity)||Entities.GetPlayerOwnerID(entity)!==id)return previous;
        var hero=String(Entities.GetUnitName(entity)||'');
        if(hero!==player.player_selected_hero||!/^npc_dota_hero_[a-z0-9_]+$/.test(hero))return previous;
        var result={hero:hero.slice('npc_dota_hero_'.length),outcome:team===winner?'win':'loss'};
        if(!previous||result.hero!==previous.hero||result.outcome!==previous.outcome||!dashboard.GetAttributeString('playsin_result_seen','')){
            dashboard.SetAttributeString('dota_studio_match_hero',result.hero);
            dashboard.SetAttributeString('dota_studio_match_outcome',result.outcome);
            dashboard.SetAttributeString('playsin_result_seen','1');
            dashboard.SetAttributeString('playsin_result_id',String(Date.now()));
        }
        return result;
    }catch(e){return previous;}
}
