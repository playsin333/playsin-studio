(function () {
    var records = /*HISTORY_DATA*/[];
    if (!records.length) return;
    var page = $.GetContextPanel();
    var byMinute = {}, byDisplay = {};
    function key(date, hero, outcome) {
        return JSON.stringify([date, String(hero).trim().toLowerCase(), outcome]);
    }
    function remember(index, id, change) {
        index[id] = Object.prototype.hasOwnProperty.call(index, id) ? null : change;
    }
    var probe = $.CreatePanel('Panel', page, 'PlaysinHistoryDate');
    probe.visible = false;
    for (var i = 0; i < records.length; i++) {
        var entry = records[i];
        remember(byMinute, key(Math.floor(entry[0] / 60), entry[1], entry[2]), entry[3]);
        if (typeof probe.SetDialogVariableTime === 'function') {
            probe.SetDialogVariableTime('stamp', entry[0]);
            var date = $.Localize('{T:s:stamp}', probe), time = $.Localize('{T:t:stamp}', probe);
            if (date && time && date.indexOf('{') < 0 && time.indexOf('{') < 0)
                remember(byDisplay, key(date + ' ' + time, entry[1], entry[2]), entry[3]);
        }
    }
    probe.DeleteAsync(0);
    function label(row, cls) {
        var found = row.FindChildrenWithClassTraverse(cls);
        return found.length ? found[0].text : '';
    }
    function update() {
        var table = page.FindChildTraverse('RecentGamesTable');
        if (table) {
            var rows = table.FindChildrenWithClassTraverse('RecentGame');
            var own = page.BHasClass('LocalUser');
            for (var n = 0; n < rows.length; n++) {
                var row = rows[n], output = row.FindChildTraverse('PlaysinMMR');
                if (!output) continue;
                var change = null;
                if (own && !row.BHasClass('Practice') && !row.BHasClass('Abandoned') && !row.BHasClass('NotScored')) {
                    var outcome = row.BHasClass('Won') ? 'win' : row.BHasClass('Lost') ? 'loss' : '';
                    var hero = label(row, 'HeroName');
                    var stamp = $.Localize('{d:timestamp}', row);
                    if (/^[1-9][0-9]{8,10}$/.test(stamp)) {
                        change = byMinute[key(Math.floor(Number(stamp) / 60), hero, outcome)];
                    } else {
                        var display = label(row, 'TimestampDate') + ' ' + label(row, 'TimestampTime');
                        change = byDisplay[key(display, hero, outcome)];
                    }
                }
                var text = typeof change === 'number' ? (change > 0 ? '+' : '') + change + ' MMR' : '';
                if (output.text !== text) output.text = text;
            }
        }
        $.Schedule(1.5, update);
    }
    $.Schedule(0, update);
})();
