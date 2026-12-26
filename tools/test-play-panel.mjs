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
const card = new Panel('CustomLayoutPanel', 'TroveOfTerrorCell', posters);
card.SetHasClass('FrontpageCell', true);
const tall = new Panel('CustomLayoutPanel', 'PlaysinCarnivalCell', posters);
tall.SetHasClass('FrontpageCell', true);
tall.visible = true;
tall.actualxoffset = 1550;
tall.setBounds(1550, 99, 330, 484);
const carnival = new Panel('Button','DotaStudioCandyShop',posters);
carnival.visible=true;
carnival.actualxoffset=1550;
carnival.setBounds(1550,150,330,220);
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
    const next = timers.splice(0);
    next.forEach(callback => callback());
}
dashboard.actuallayoutwidth = 1920;
dashboard.actualuiscale_x = 1;
posters.setBounds(0, 0, 1920, 1080);
card.actualxoffset = 1550;
outside.actualxoffset = 80;
outside.visible = card.visible = true;
dashboard.RemoveClass = name => dashboard.SetHasClass(name, false);
// The 7052 layout has no old candy shop anchor.
carnival.valid = false;
tick();
play.SetHasClass('SectionVisible_Ranked', true);
play.SetHasClass('EligibleForRanked', true);
play.SetHasClass('SlideOutVisible', true);
tick();
assert.equal(card.style.transform, 'translateX(-380px)');
assert.equal(tall.style.transform, 'translateX(-380px)');
assert.equal(card.style.opacity, '0.85');
assert.equal(carnival.visible,true);
assert.equal(carnival.style.transform,undefined);
assert.equal(outside.style.transform, undefined);
assert.equal(card.hittestchildren, true);
button.onactivate();
assert.equal(play.BHasClass('PlaysinRankedCompact'), true);
assert.equal(label.text, 'Показать режимы');
card.visible = false;
tick();
assert.equal(card.style.transform, 'none');
assert.equal(card.visible, false);
card.visible = true;
tick();
assert.equal(card.style.transform, 'translateX(-380px)');
for (const state of ['LobbyVisible', 'LobbySelectorVisible', 'WeekendTourneySetupVisible',
    'FindMsgInFlight', 'FindingMatch', 'InReadyUp', 'MatchDenied']) {
    play.SetHasClass(state, true);
    tick();
    assert.equal(play.BHasClass('PlaysinNativePlay'), true);
    assert.equal(play.BHasClass('PlaysinRankedCompact'), false);
    tick();
    assert.equal(card.style.transform,'translateX(-380px)');
    assert.equal(carnival.visible,true);
    assert.equal(carnival.style.transform,undefined);
    assert.equal(play.BHasClass('PlaysinSidePanel'),['LobbyVisible','LobbySelectorVisible','WeekendTourneySetupVisible'].includes(state));
    play.SetHasClass(state, false);
    tick();
    assert.equal(play.BHasClass('PlaysinNativePlay'), false);
}
play.SetHasClass('SlideOutVisible', false);
tick();
tick();
assert.equal(card.style.transform, 'none');
assert.equal(dashboard.BHasClass('PlaysinPlayClosing'), false);
assert.equal(tall.style.transform,'none');
// An earlier lobby can still use the original anchor.
tall.valid = false;
carnival.valid = true;
play.SetHasClass('SlideOutVisible',true);
tick();
assert.equal(card.style.transform,'translateX(-380px)');
card.actualxoffset=undefined;
tick();
assert.equal(card.style.transform,'none');
card.actualxoffset=1550;
tick();
assert.equal(card.style.transform,'translateX(-380px)');
play.valid = false;
tick();
assert.equal(card.style.transform,'none');
assert.equal(timers.length, 0);
console.log('Play drawer, poster placement, native transitions and teardown passed.');
