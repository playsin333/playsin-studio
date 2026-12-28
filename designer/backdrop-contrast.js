// Match foreground ink to the actual lobby movie, without putting a panel behind the table.
export async function backdropContrast(movie,scope=''){
  const empty={profile:'',play:''};
  if(!movie||typeof HTMLVideoElement==='undefined')return empty;
  const video=document.createElement('video'),url=URL.createObjectURL(movie);
  video.muted=true;video.preload='auto';
  try{
    const ready=await new Promise(resolve=>{
      const timer=setTimeout(()=>resolve(false),1800);
      video.onloadeddata=()=>{clearTimeout(timer);resolve(true)};
      video.onerror=()=>{clearTimeout(timer);resolve(false)};
      video.src=url;
    });
    if(!ready)return empty;
    const canvas=document.createElement('canvas');canvas.width=80;canvas.height=45;
    const ctx=canvas.getContext('2d');ctx.drawImage(video,0,0,80,45);
    const pixels=ctx.getImageData(0,0,80,45).data;
    function light(x,yMin,yMax){
      const samples=[];
      for(let y=yMin;y<=yMax;y++)for(let dx=-2;dx<=2;dx++){
        const i=(y*80+x+dx)*4;samples.push(.213*pixels[i]+.715*pixels[i+1]+.072*pixels[i+2]);
      }
      samples.sort((a,b)=>a-b);return samples[Math.floor(samples.length/2)]>145;
    }
    const root=scope+'DOTAProfileHeroStatsPage #ProfileInteractable ';
    const ink='{color:#19212a;text-shadow:0px 1px 1px #ffffff55;}';
    let rules='';
    for(const [x,classes] of [[17,['HeroName']],[37,['TimestampDate','TimestampTime']],[50,['DurationColumn']],[61,['GameTypeColumn']]]){
      if(light(x,13,35))for(const cls of classes)rules+=root+'#RecentGamesTable .RecentGame Label.'+cls+ink;
    }
    if(light(55,8,11))for(const id of ['PlaysinRankEditHint'])
      rules+=root+'#'+id+ink;
    if(light(64,8,11))rules+=root+'#RankConfidenceProgressBarLabel'+ink;
    for(const [x,cls] of [[17,'HeroNameRecentGamesColumn'],[27,'ResultColumn'],[37,'TimestampColumn'],[50,'DurationColumn'],[61,'GameTypeColumn']])
      if(light(x,10,12))rules+=root+'Label.SimpleStatColumnHeader.'+cls+ink;
    let play='';
    const drawer=scope+'DOTAPlay #PlaySlideOutContent ';
    const zones=[[8,15,['#WeekendTourneyButton','#LobbiesSection','#PracticeBotsSection']],
      [16,28,['#RankedSection','#RankNameContainer','#RankedRolesContainer','#RoleTokensPanel']],
      [29,40,['#GameModeSection','#NewPlayerGameModeSection','#RegionLanguageSection']]];
    for(const [top,bottom,ids] of zones){
      if(!light(72,top,bottom))continue;
      for(const id of ids)play+=drawer+id+' Label,'+drawer+id+' .GameStyle:enabled Label,'+drawer+id+' .GameStyle:enabled:selected Label'+ink;
    }
    return {profile:rules,play};
  }catch{return empty}
  finally{video.onloadeddata=video.onerror=null;video.removeAttribute('src');video.load();URL.revokeObjectURL(url)}
}

export function desaturation(settings){
  const percent=settings.backgroundDesaturation;
  return Number.isInteger(percent) ? Math.min(100,Math.max(0,percent)) : 100;
}
export function saturation(settings){
  return settings.backgroundMono ? (100-desaturation(settings))/100 : 1;
}
export function brightness(settings){
  const percent=settings.backgroundBrightness;
  return Number.isInteger(percent)?Math.min(100,Math.max(0,percent)):62;
}
