const ranks=['По числу ПТС','Рекрут','Страж','Рыцарь','Герой','Легенда','Властелин','Божество','Титан'];
const integer=(n,f,min,max)=>Number.isInteger(n)&&n>=min&&n<=max?n:f;
export function profileOptions(s){
  return {showRankEdit:s.showRankEdit===true,localMmr:s.localMmr===0&&s.explicitZero!==true?null:integer(s.localMmr,null,0,99999),explicitZero:s.localMmr===0&&s.explicitZero===true,localTier:integer(s.localTier,0,0,8),
    localStars:integer(s.localStars,1,1,5),immortalStyle:['auto','inactive','rank8','rank8a','rank8b','rank8c'].includes(s.immortalStyle)?s.immortalStyle:'auto',leaderPlace:integer(s.leaderPlace,0,0,99999),
    site:['Dotabuff','STRATZ','OpenDota'].includes(s.site)?s.site:'Dotabuff',acceptDelay:integer(s.acceptDelay,3,1,20)};
}
export function displayedRank(s){
  return rankFromOptions(profileOptions(s));
}
export function rankFromOptions(v){
  const starts=[0,770,1540,2310,3080,3850,4620,5620];
  if(v.localMmr===null&&!v.localTier)return null;
  const tier=v.localTier||starts.filter(min=>v.localMmr>=min).length;
  const stars=v.localTier?v.localStars:Math.min(5,1+Math.floor((v.localMmr-starts[tier-1])/(tier===7?200:154)));
  const place=tier===8?v.leaderPlace:0;
  const immortal=v.immortalStyle!=='auto'?(v.immortalStyle==='inactive'?'rank8inactive':v.immortalStyle):!place?'rank8inactive':place<=10?'rank8c':place<=100?'rank8b':place<=5000?'rank8a':'rank8';
  return {tier,stars,place,badge:tier===8?immortal:'rank'+tier,title:['По числу ПТС','Рекрут','Страж','Рыцарь','Герой','Легенда','Властелин','Божество','Титан'][tier]};
}
export function featureOptions(area,key,settings,persist){
  const v=profileOptions(settings);
  function field(prop,title,choices,min,max){
    const label=document.createElement('label'),input=document.createElement(choices?'select':'input');
    label.className='profile-option';label.textContent=title;input.id=prop;
    if(choices)for(const [value,name] of choices)input.add(new Option(name,value));
    else {input.type='number';input.min=min;input.max=max;input.step=1;input.required=true}
    if(prop==='localMmr'){input.required=false;input.placeholder='Как в Dota'}
    input.value=prop==='showRankEdit'?Number(v.showRankEdit):(v[prop]??'');input.onchange=async()=>{
      if(!input.checkValidity()){input.reportValidity();return}
      const old=settings[prop],zero=settings.explicitZero,enabled=settings.ownRank;
      settings[prop]=prop==='showRankEdit'?input.value==='1':['site','immortalStyle'].includes(prop)?input.value:input.value===''?null:Number(input.value);
      if(prop==='localMmr')settings.explicitZero=settings[prop]===0;
      if(key==='ownRank')settings.ownRank=true;
      if(!await persist()){settings[prop]=old;settings.explicitZero=zero;settings.ownRank=enabled}
      if(key==='ownRank'&&settings.ownRank!==enabled)document.dispatchEvent(new Event('studio-rank-options-change'));
      if(!input.isConnected)return;
      area.replaceChildren();featureOptions(area,key,settings,persist);
    };
    label.append(input);area.append(label);
  }
  if(key==='statSite'){field('site','Сайт',['Dotabuff','STRATZ','OpenDota'].map(s=>[s,s]));return}
  if(key==='autoAccept'){field('acceptDelay','Задержка, секунд',null,1,20);return}
  field('localMmr','ПТС в истории своего профиля',null,0,99999);
  field('showRankEdit','Кнопка «Изменить ПТС»',[[0,'Скрыта · нажмите на число или MMR'],[1,'Показывать под MMR']]);
  field('localTier','Медаль',ranks.map((s,i)=>[i,s]));
  const rank=displayedRank(v);
  if(rank?.tier===8){
    field('immortalStyle','Вариант Титана',[['auto','По месту'],['inactive','Без таблицы'],['rank8','В таблице'],['rank8a','Топ 5 000'],['rank8b','Топ 100'],['rank8c','Топ 10 / топ 1']]);
    field('leaderPlace','Место в таблице (0 — без места)',null,0,99999);
  }
  else if(v.localTier)field('localStars','Звёзды',[1,2,3,4,5].map(n=>[n,n]));
  if(!rank){
    const text=document.createElement('p');text.textContent='Сейчас используются ПТС и медаль из Dota.';area.append(text);return;
  }
  const sample=document.createElement('div');sample.className='rank-sample';
  const medal=document.createElement('span');medal.className='rank-sample-medal';sample.append(medal);
  for(const name of [rank.badge,...(rank.tier<8?['pip'+rank.stars]:[])]){
    const icon=new Image();icon.src='assets/ranks/'+name+'.webp';icon.alt='';medal.append(icon);
  }
  if(rank.place)medal.append(leaderboardNumber(rank.place));
  const desc=document.createElement('strong');desc.textContent=rank.title+(v.localMmr===null?' · ПТС из Dota':' · '+v.localMmr+' ПТС')+(rank.place?' · № '+rank.place:'');sample.append(desc);area.append(sample);
}


export function leaderboardNumber(place){
  const n=document.createElement('span');n.className='leaderboard-number';
  n.dataset.digits=String(place).length;n.textContent=String(place);return n;
}
