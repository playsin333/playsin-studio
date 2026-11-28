(function () {
    var assigned = /*DS_HERO_KEYS*/[];
    var root = $.GetContextPanel();
    var movie, last = null, keys = {};
    for (var i = 0; i < assigned.length; i++) keys['npc_dota_hero_' + assigned[i]] = assigned[i];
    function refresh() {
        if (!root || !root.IsValid() || root.id !== 'portraitHUD') return;
        if (!movie) movie = root.FindChildTraverse('DotaStudioHeroMovie');
        if (!movie) { $.Schedule(0.2, refresh); return; }
        var key = null;
        try {
            var unit = Players.GetLocalPlayerPortraitUnit();
            if (unit >= 0 && Entities.IsValidEntity(unit) && Entities.IsHero(unit))
                key = keys[Entities.GetUnitName(unit)] || null;
        } catch (unavailable) { key = null; }
        if (last !== key) {
            movie.SetHasClass('DotaStudioAssigned', false);
            last = null;
            if (key) {
                try {
                    movie.SetMovie('file://{resources}/videos/dota_studio/heroes/' + key + '.webm');
                    if (typeof movie.Play === 'function') movie.Play();
                    movie.SetHasClass('DotaStudioAssigned', true);
                    last = key;
                } catch (unavailable) {}
            } else if (typeof movie.Pause === 'function') {
                movie.Pause();
            }
        }
        $.Schedule(0.15, refresh);
    }
    $.Schedule(0.0, refresh);
})();
