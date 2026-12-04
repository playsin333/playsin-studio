"""Collect cosmetic ability icon redirects and hero equipment from Valve's items_game."""
import argparse,json,re,subprocess,tempfile
from pathlib import Path
from PIL import Image
from panorama import items

def prepare(game,viewer):
    dest=Path(__file__).resolve().parents[1]/'designer/assets/abilities'
    catalog=[r for r in json.loads((dest/'catalog.json').read_text('utf8')) if not r.get('cosmetic')]
    heroes=json.loads((dest/'heroes.json').read_text('utf8'))
    base={(h['key'],a):r for h in heroes for r in catalog if r['key'] in h['abilities'] for a in r['uses']}
    hero_names={h['key']:h['title'] for h in heroes}
    prefix='panorama/images/spellicons/'
    names=set()
    def want(path):
        if path.startswith(prefix):names.add(path)
        return path in ('scripts/items/items_game.txt','resource/localization/items_english.txt')
    data=items(game,want)
    src=data['scripts/items/items_game.txt'].decode('utf-8-sig').replace('\r','')
    trans=dict(re.findall(r'^[ \t]*"([^"]+)"[ \t]+"([^"\n]+)"',data['resource/localization/items_english.txt'].decode('utf-8-sig'),re.M))
    rows={};equipment={};bindings={};missing=set();unbound={}
    for m in re.finditer(r'^\t\t"(\d+)"\s*\n\t\t\{\n(.*?)^\t\t\}',src,re.M|re.S):
        item,block=m.groups()
        props=dict(re.findall(r'^\t\t\t"(\w+)"[ \t]+"([^"\n]*)"',block,re.M))
        owner=re.search(r'"used_by_heroes"\s*\{([^{}]*)\}',block)
        if not owner:continue
        owners=set(re.findall(r'"npc_dota_hero_(\w+)"',owner[1]))&hero_names.keys()
        if not owners:continue
        title=trans.get(props.get('item_name','').lstrip('#'),props.get('name',item))
        slot=props.get('item_slot','');persona=slot=='persona_selector' or '_persona_' in slot
        immortal=props.get('item_rarity')=='immortal'
        kinds=set();linked=set()
        for mod in re.finditer(r'"asset_modifier\d*"\s*\{([^{}]+)\}',block):
            fields=dict(re.findall(r'"(\w+)"\s+"([^"\n]*)"',mod[1]))
            kind=fields.get('type','');asset=fields.get('asset','');replacement=fields.get('modifier','')
            if kind:kinds.add(kind)
            if kind!='ability_icon':continue
            texture=replacement.lower();path=prefix+texture+'_png.vtex_c'
            for hero in owners:
                spell=base.get((hero,asset))
                if spell:linked.add(spell['key'])
                if path not in names:missing.add((hero,path));continue
                key='cosmetic_'+texture.replace('/','__')
                if spell and texture==spell['key']:continue
                existing=next((x for x in catalog if x['path']==path),None)
                if existing:key=existing['key']
                else:
                    if key not in rows:
                        rows[key]=dict(key=key,title=(spell['title'] if spell else asset)+' · '+title,heroKey=hero,hero=hero_names[hero],path=path,icon='assets/abilities/cosmetic-'+str(len(rows))+'.webp',aliases=[],uses=[asset],cosmetic=True)
                    if asset not in rows[key]['uses']:rows[key]['uses'].append(asset)
                links=bindings.setdefault(hero,{}).setdefault(spell['key'],[]) if spell else unbound.setdefault(hero,[])
                entry={'key':key,'item':item,'title':title,'ability':asset}
                if entry not in links:links.append(entry)
        if persona or (immortal and kinds):
            for hero in owners:equipment.setdefault(hero,[]).append(dict(id=item,title=title,kind='Личность' if slot=='persona_selector' else 'Предмет личности' if persona else 'Immortal',types=sorted(kinds),abilities=sorted(linked)))
    art={r['path']:r for r in rows.values()}
    with tempfile.TemporaryDirectory() as tmp:
        tmp=Path(tmp);srcdir=tmp/'in';srcdir.mkdir();out=tmp/'out'
        for path,raw in items(game,art.__contains__).items():
            (srcdir/(Path(art[path]['icon']).stem+'.vtex_c')).write_bytes(raw)
        subprocess.run([str(viewer),'-i',str(srcdir),'--recursive','-e','vtex_c','-o',str(out),'--threads','4','-q'],check=True,stdout=subprocess.DEVNULL)
        for row in rows.values():
            with Image.open(out/(Path(row['icon']).stem+'.png')) as im:
                row['width'],row['height']=im.size
                im.convert('RGBA').save(dest/Path(row['icon']).name,'WEBP',quality=83)
    for name,obj in [('catalog',catalog+list(rows.values())),('cosmetics',{'equipment':equipment,'bindings':bindings,'unbound':unbound})]:
        (dest/(name+'.json')).write_text(json.dumps(obj,ensure_ascii=False,separators=(',',':'))+'\n','utf8')
    print(len(rows),'textures;',sum(len(x) for x in equipment.values()),'equipment entries;',len(missing),'unmatched references')
    print(sorted(missing)[:20])
if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('game',type=Path);parser.add_argument('viewer',type=Path)
    args=parser.parse_args();prepare(args.game,args.viewer)
