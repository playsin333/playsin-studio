import {players} from './profiles.js';

export const leaders=players.filter(p=>p.rank<=10).sort((a,b)=>a.rank-b.rank);
export const ranked=players.filter(p=>p.rank).sort((a,b)=>a.rank-b.rank);
export const clubs=[...new Map(players.filter(p=>p.team).map(p=>[p.teamRank,p.team]))].sort(([a],[b])=>a-b);
export const fullRoster=players.filter(p=>p.teamRank).sort((a,b)=>a.teamRank-b.teamRank);
export const individualSource='https://www.hltv.org/players/top20/2025';
export const clubSource='https://www.hltv.org/ranking/teams/2026/december/14';
const oldIds=['ropz','zywoo','donk','m0nesy','niko','s1mple','sh1ro','b1t','kyousuke','frozen','w0nderful','xantares'];
export function savedPlayer(id,oldIndex){
  // R1/R2 stored an array position. Persist the slug before changing sort order.
  const key=id||(oldIndex!=null?oldIds[oldIndex]:'');
  return players.find(p=>p.id===key)||leaders[0];
}
export const pair=(keys,values)=>Object.fromEntries(keys.flatMap((k,i)=>Number.isFinite(values[i])?[[k,values[i]]]:[]));
export function fromPlayer(p){
  return {
    aim:pair(['cl_crosshair_length','cl_crosshair_thickness','cl_crosshair_gap','cl_crosshaircolor_r','cl_crosshaircolor_g','cl_crosshaircolor_b',
      'cl_crosshaircolor_a','cl_crosshair_drawoutline','cl_crosshairoutline_a','cl_crosshair_screen_height','cl_crosshairstyle','cl_crosshairdot',
      'cl_crosshair_t','cl_crosshair_recoil','cl_crosshairoutline_r','cl_crosshairoutline_g','cl_crosshairoutline_b'],[...p.aim,...p.shape]),
    mouse:pair(['sensitivity','zoom_sensitivity_ratio'],p.mouse),
    camera:pair(['viewmodel_fov','viewmodel_offset_x','viewmodel_offset_y','viewmodel_offset_z'],p.camera),
    hud:pair(['cl_hud_color','hud_scaling','cl_hud_radar_scale','cl_radar_scale','cl_radar_always_centered','cl_radar_rotate','cl_radar_square_with_scoreboard'],p.hud),
    fps:pair(['fps_max','r_player_visibility_mode'],[p.fps,p.contrast])
  };
}
export function lookup({mode='all',team='',query='',stars=new Set()}={}){
  const pool=mode==='ranking'?ranked:mode==='teams'?fullRoster:players;
  const terms=query.trim().toLowerCase().split(/\s+/);
  return pool.filter(p=>{
    if(mode==='stars'&&!stars.has(p.id))return false;
    if(mode==='teams'&&team&&p.teamRank!==Number(team))return false;
    const search=[p.name,p.id,p.team,p.source.split('/').at(-2),p.rank?'#'+p.rank:'',p.team==='Natus Vincere'?'navi na vi':'',p.team==='Ninjas in Pyjamas'?'nip':''].join(' ').toLowerCase();
    return terms.every(t=>search.includes(t));
  });
}
