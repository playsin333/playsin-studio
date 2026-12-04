"""Build searchable tooltip metadata and voice event templates from an installed Dota VPK."""
import gzip,json,re,struct,sys
from pathlib import Path
from panorama import items,blocks,unpack_lz4,background_tree,writekv,replace_laco,value

root=Path(__file__).resolve().parents[1]/'designer'
vpk=Path(sys.argv[1])
def catalog(group,file):return json.loads((root/'assets'/group/(file+'.json')).read_text('utf8'))
def compressed(path,data):
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_bytes(gzip.compress(data,mtime=0))
def write_json(path,obj):compressed(path,json.dumps(obj,ensure_ascii=False,separators=(',',':')).encode())
heroes={row['key']:row['title'] for row in catalog('abilities','heroes')}
objects={}
for group,rows in [('items',catalog('items','catalog')),('skills',catalog('abilities','catalog'))]:
    for row in rows:
        names=[row['title'],row.get('hero',''),*row.get('aliases',[])]
        for key in row['uses']:
            objects.setdefault(key,(group,' · '.join(filter(None,names[:2])),' '.join(names[2:])))
resources=items(vpk,lambda k:k in {f'resource/localization/{table}_{lang}.txt' for table in ('abilities','dota') for lang in ('english','russian')})
line=re.compile(r'^[ \t]*"([^"\r\n]+)"[ \t]+"((?:\\.|[^"\\\r\n])*)"',re.M)
rows=[]
for table in ['abilities','dota']:
    dictionaries=[]
    for lang in ('russian','english'):
        data=resources[f'resource/localization/{table}_{lang}.txt']
        if table=='abilities':compressed(root/'modules'/('abilities-'+lang+'.txt.gz'),data)
        dictionaries.append(dict(line.findall(data.decode('utf-8-sig'))))
    ru,en=dictionaries
    for token,text in ru.items():
        if token not in en:continue
        low=token.lower()
        if table=='abilities':
            if not low.startswith('dota_tooltip_ability_'):continue
            base=low[len('dota_tooltip_ability_'):];key=base
            while key not in objects and '_' in key:key=key.rsplit('_',1)[0]
            if key not in objects:continue
            group,who,alias=objects[key];suffix=base[len(key):].strip('_')
            kind=('Название' if not suffix else 'Описание' if suffix in ('description','abilitydraft_description') else 'История' if suffix=='lore' else 'Примечание' if suffix.startswith('note') else 'Aghanim' if 'shard' in suffix or 'scepter' in suffix else 'Параметр')
            stat=kind=='Параметр' and (text.rstrip().endswith(':') or en[token].rstrip().endswith(':'))
        else:
            if low.startswith(('dota_tooltip_ability_','dota_tooltip_damage','dota_tooltip_targeting','dota_tooltip_pierces','dota_tooltip_dispellable')) and len(low)<78 and not low.startswith('dota_tooltip_ability_item_'):
                if low.startswith('dota_tooltip_ability_') and not token.startswith('DOTA_ToolTip_Ability_'):continue
                group,who,kind='types','Общая подпись всех подсказок','Тип и свойства'
            elif ('attribute' in low or 'herogrid' in low) and len(text)<=64:
                group,who,kind='attributes','Атрибуты и сетки героев','Подпись'
            elif low.startswith(('dota_mainmenu_','dota_play_','dota_accept_match_')) and len(text)<160:
                group,who,kind='menu','Меню и поиск','Подпись'
            else:continue
            stat=False;alias=''
        rows.append(dict(id=token,ru=text,en=en[token],group=group,place=who,kind=kind,alias=alias,table=table,stat=stat))
write_json(root/'assets/tooltip-catalog.json.gz',rows)
soundkeys=set()
items(vpk,lambda k:soundkeys.add(k) if k.startswith('sounds/vo/') and k.endswith('.vsnd_c') else False)
paths={f'soundevents/voscripts/game_sounds_vo_{h}.vsndevts_c':h for h in heroes}
events=items(vpk,paths.__contains__); voices={}
for path,b in events.items():
    hero=paths[path];d=dict(blocks(b))[b'DATA']
    if d[:4]!=b'\x053VK' or struct.unpack_from('<I',d,20)[0]!=1:continue
    u=lambda i:struct.unpack_from('<I',d,i)[0]
    first=unpack_lz4(d[120:120+u(76)]);assert len(first)==u(72)
    voice=[s.decode()[len('sounds/vo/'):-5] for s in first[:u(28)].split(b'\0') if s.startswith(('sounds/vo/'+hero+'/').encode()) and s.endswith(b'.vsnd') and s.decode()+'_c' in soundkeys]
    if not voice:continue
    voices[hero]=sorted(set(x.split('/')[1] for x in voice))
    compressed(root/'modules/voices'/(hero+'.bin.gz'),b)
write_json(root/'assets/hero-voices.json.gz',voices)
# The standard tooltip is reused throughout the dashboard and in matches.
path='panorama/layout/ability_details.vxml_c'
layout=items(vpk,lambda k:k==path)[path];chunk=dict(blocks(layout))[b'LaCo'];tree=background_tree(chunk)
tree['m_AST']['m_pRoot']['vecChildren'].insert(0,{'eType':value('SCRIPTS'),'vecChildren':[{'eType':value('INCLUDE'),'child':{'eType':value('REFERENCE_COMPILED'),'name':value('panorama/scripts/playsin_tooltip_values.vjs')}}]})
(root/'modules/tooltip-values.vxml_c').write_bytes(replace_laco(layout,writekv(tree,b'\x043VK'+chunk[4:20])))
print('Labels',len(rows),'voice files',sum(map(len,voices.values())),'heroes',len(voices))
