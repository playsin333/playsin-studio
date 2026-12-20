"""Verify the shipped player presets against the actual Windows app exports."""
from pathlib import Path
import json,re,sys,zipfile
source=Path(__file__).parent/'ui/profiles.js'
players=json.loads(source.read_text('utf8').split('export const players=')[1].strip().rstrip(';'))
folder,output=map(Path,sys.argv[1:3])
sets={}
def parse(file):
    rows={}
    for line in file.read_text('ascii').splitlines():
        m=re.fullmatch(r'(\w+) "(-?[0-9.]+)"',line)
        assert m and m[1] not in rows
        rows[m[1]]=float(m[2])
    return rows
for cfg in folder.glob('playsin_*.cfg'):
    if cfg.name.endswith('_undo.cfg'):continue
    values=parse(cfg)
    if not {"cl_crosshair_screen_height","sensitivity","viewmodel_fov"}<=values.keys():continue
    reverse=parse(cfg.with_name(cfg.stem+'_undo.cfg'))
    assert reverse and set(reverse)<=set(values)
    sets[cfg]=values
assert len(players)==102 and len({p['id'] for p in players})==len(players)
assert [p.get('rank') for p in players[:20]]==list(range(1,21))
assert sum('teamRank' in p for p in players)==97
assert len(sets)==len(players),len(sets)
dest=output/'CFG'
dest.mkdir(exist_ok=True,parents=True)
index=['Playsin Studio · CS2 · 20.12.2026 UTC','',
       'В приложении открой «Про-игроки», выбери профиль и отметь нужные группы. Кнопка «В папку CS2» сохранит отдельный файл и скопирует команду для консоли. В приложении также есть обратная команда для значений, найденных в профиле.',
       '',
       'Если пользуешься только архивом, сначала сохрани свои параметры. Положи один выбранный .cfg в папку game\\csgo\\cfg. Для одного прицела donk выполни в консоли exec playsin_donk_aim. Для расширенного набора выполни exec playsin_donk_full.',
       '',
       'Файл aim содержит 17 параметров прицела. В full добавлены доступные параметры оружия, HUD, радара, мыши, лимита FPS и контраста игроков. Значения вне диапазона Studio и пропуски в источнике исключены. Настройки монитора, DPI, клавиши и autoexec не меняются. Видео настраивается отдельно. Файлы отката в этом архиве отсутствуют, они зависят от личных настроек.',
       '',
       'Это собранные в Studio конфиги по открытым данным ProSettings. Дата в списке относится к странице игрока. Настройки могут измениться в следующем матче.',
       '',
       'Личный топ-20 за 2025 год     https://www.hltv.org/players/top20/2025',
       'Составы топ-20 на 14.12.2026  https://www.hltv.org/ranking/teams/2026/december/14',
       'Указано место игрока в личном рейтинге. Команда относится к недельному рейтингу. Один игрок встречается в списке один раз. В конце списка оставлены дополнительные профили s1mple и kyousuke.',
       '']
files=[]
for p in players:
    aim=p['aim']
    keys='cl_crosshair_length cl_crosshair_thickness cl_crosshair_gap cl_crosshaircolor_r cl_crosshaircolor_g cl_crosshaircolor_b cl_crosshaircolor_a cl_crosshair_drawoutline cl_crosshairoutline_a cl_crosshair_screen_height'.split()
    info=dict(zip(keys,aim))
    info.update(dict(zip(['sensitivity','zoom_sensitivity_ratio'],p['mouse'])))
    info.update(dict(zip(['viewmodel_fov','viewmodel_offset_x','viewmodel_offset_y','viewmodel_offset_z'],p['camera'])))
    info.update(dict(zip(['cl_hud_color','hud_scaling','cl_hud_radar_scale','cl_radar_scale','cl_radar_always_centered','cl_radar_rotate','cl_radar_square_with_scoreboard'],p['hud'])))
    info.update(fps_max=p['fps'],r_player_visibility_mode=p['contrast'])
    info.update(dict(zip('cl_crosshairstyle cl_crosshairdot cl_crosshair_t cl_crosshair_recoil cl_crosshairoutline_r cl_crosshairoutline_g cl_crosshairoutline_b'.split(),p['shape'])))
    info={k:v for k,v in info.items() if v is not None}
    assert all(type(v) in (float,int) for v in info.values())
    matches=[cfg for cfg,v in sets.items() if v==info]
    assert len(matches)==1,p['name']
    name=p['id']
    assert re.fullmatch('[a-z0-9]+',name)
    raw=matches[0].read_bytes()
    for part in ('aim','full'):
        file=dest/f'playsin_{name}_{part}.cfg'
        file.write_bytes(raw if part=='full' else b''.join(l for l in raw.splitlines(True) if l.startswith(b'cl_crosshair')))
        parsed=parse(file)
        assert parsed=={k:v for k,v in info.items() if part=='full' or k.startswith('cl_crosshair')}
        assert len(parsed)==(17 if part=='aim' else len(info))
        files.append(file)
    rank=f"№{p['rank']} " if 'rank' in p else ''
    team=(' · '+p['team']) if 'team' in p else ''
    index.append(f"{rank}{p['name']}{team} · {p['date']} · {p['dpi']} DPI · {p['res']} · {len(info)} команд · playsin_{name} · {p['source']}")
guide=dest/'README.txt'
guide.write_text('\n'.join(index)+'\n',encoding='utf-8-sig')
files.append(guide)
archive=output/f'Playsin-CS2-{len(players)}-profiles.zip'
with zipfile.ZipFile(archive,'w',compression=zipfile.ZIP_DEFLATED) as z:
    for f in files:z.write(f,f.name)
with zipfile.ZipFile(archive) as z:
    assert z.testzip() is None and len(z.namelist())==len(files)==len(players)*2+1
    assert all(z.read(f.name)==f.read_bytes() for f in files)
print('Verified',len(players),'player profiles and rollback keys.',len(files)-1,'individual configs and guide in archive.',archive.stat().st_size)
