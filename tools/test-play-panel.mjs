import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

// Run the shipped Panorama script with a panel tree and a manually stepped scheduler.
const script = await readFile(new URL('../designer/modules/ranked-panel.js', import.meta.url), 'utf8');
class Panel {
    constructor(type, id, parent) {
        this.paneltype = type;
        this.id = id;
        this.parent = parent;
        this.children = [];
        this.classes = new Set();
        this.valid = true;
        this.style = { opacity: '' };
        if (parent) parent.children.push(this);
    }
    IsValid() { return this.valid; }
    GetParent() { return this.parent; }
    GetChildCount() { return this.children.length; }
    GetChild(index) { return this.children[index]; }
    FindChildTraverse(id) {
        for (const child of this.children) {
            if (!child.IsValid()) continue;
            if (child.id === id) return child;
            const found = child.FindChildTraverse(id);
            if (found) return found;
        }
        return null;
    }
    BHasClass(name) { return this.classes.has(name); }
    SetHasClass(name, enabled) {
        if (enabled) this.classes.add(name);
        else this.classes.delete(name);
    }
    SetPanelEvent(event, callback) { this[event] = callback; }
    GetPositionWithinWindow() { return { x: this.x, y: this.y }; }
    setBounds(x, y, width, height) {
        Object.assign(this, { x, y, actuallayoutwidth: width, actuallayoutheight: height });
    }
}

const dashboard = new Panel('DOTADashboard', 'Dashboard');
const play = new Panel('DOTAPlay', 'Play', dashboard);
const content = new Panel('Panel', 'PlaySlideOutContent', play);
const section = new Panel('Panel', 'RankedSection', play);
const button = new Panel('Button', 'PlaysinRankedSettings', play);
const label = new Panel('Label', 'PlaysinRankedSettingsLabel', button);
const posters = new Panel('Panel', 'Posters', dashboard);
const card = new Panel('Panel', 'QuarteroCell', posters);
const outside = new Panel('DOTAFrontpageCellDarkCarnival', 'OtherCard', posters);
content.setBounds(1510, 100, 380, 930);
outside.setBounds(80, 120, 330, 220);
card.style.opacity = '0.85';
card.hittest = false;
card.hittestchildren = true;
section.setBounds(1550, 476, 330, 103);
button.setBounds(1660, 579, 110, 24);
card.setBounds(1550, 585, 330, 220); // Touches only the settings row.
dashboard.SetHasClass('OnHomePage', true);
const timers = [];
vm.runInNewContext(script, {
    $: { GetContextPanel: () => play, Schedule: (_, callback) => timers.push(callback) },
});
function tick() {
    assert.equal(timers.length, 1, 'one pending Panorama callback');
    timers.shift()();
}
function check(glass, compact = false, overlap = false, context = '') {
    assert.equal(play.BHasClass('PlaysinPlayGlass'), glass, 'drawer ' + context);
    assert.equal(dashboard.BHasClass('PlaysinPlayGlassOpen'), glass, 'dashboard ' + context);
    assert.equal(play.BHasClass('PlaysinRankedCompact'), compact, 'rank ' + context);
    assert.equal(play.BHasClass('PlaysinRankedOverPoster'), overlap, 'poster ' + context);
    assert.equal(label.text, compact ? 'Показать режимы' : 'Только звание', 'action ' + context);
}

tick();
check(false);
play.SetHasClass('SectionVisible_Ranked', true);
play.SetHasClass('EligibleForRanked', true);
play.SetHasClass('SlideOutVisible', true);
dashboard.SetHasClass('PlayTabVisible', true);
tick();
check(true);
assert.equal(card.style.opacity, '0');
assert.equal(outside.style.opacity, '');
assert.equal(card.hittestchildren, false);
button.onactivate();
check(true, true, true);
assert.equal(card.style.opacity, '0.85');
assert.equal(card.hittest, false);
assert.equal(card.hittestchildren, true);
card.style.opacity = null;
card.visible = false;
tick();
check(true, true, false);
card.visible = true;
tick();
check(true, true, true);
button.onactivate();
check(true);

button.onactivate();
play.SetHasClass('SlideOutVisible', false);
tick();
check(false);
play.SetHasClass('SlideOutVisible', true);
tick();
check(true);
button.onactivate();
play.SetHasClass('SectionVisible_Ranked', false);
play.SetHasClass('SectionVisible_Normal', true);
tick();
check(true);
play.SetHasClass('SectionVisible_Normal', false);
play.SetHasClass('SectionVisible_PracticeBots', true);
tick();
check(true);
play.SetHasClass('SectionVisible_PracticeBots', false);
play.SetHasClass('SectionVisible_Ranked', true);
tick();
check(true);

for (const state of ['LobbyVisible', 'LobbySelectorVisible', 'WeekendTourneySetupVisible',
    'FindMsgInFlight', 'FindingMatch', 'InReadyUp', 'MatchDenied']) {
    button.onactivate();
    play.SetHasClass(state, true);
    tick();
    check(false, false, false, state);
    play.SetHasClass(state, false);
    tick();
    check(true, false, false, state + ' cleared');
}
play.valid = false;
tick();
assert.equal(dashboard.BHasClass('PlaysinPlayGlassOpen'), false, 'destroyed drawer');
assert.equal(card.style.opacity, '1');
assert.equal(card.hittestchildren, true);
assert.equal(timers.length, 0, 'watcher stopped');
console.log('Play drawer passed: full view, rank toggle, posters, native transitions and teardown.');
