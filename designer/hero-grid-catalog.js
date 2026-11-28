const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const sorts=new Set(['popular','week','downloads','new','categories','categories-asc']);
const pageSize=12;

function request(command){
  const host=globalThis.chrome?.webview;
  if(!host)throw Error('Каталог GridStudio доступен в приложении для Windows.');
  const key=crypto.randomUUID().replaceAll('-','');
  return new Promise((resolve,reject)=>{
    const finish=()=>{clearTimeout(timer);host.removeEventListener('message',receive)};
    function receive(event){
      if(event.data?.type!=='gridCatalog'||event.data.key!==key)return;
      finish();
      if(event.data.error){reject(Error(event.data.error));return}
      try{resolve(JSON.parse(event.data.json))}catch{reject(Error('Не удалось прочитать ответ мастерской.'))}
    }
    const timer=setTimeout(()=>{finish();reject(Error('Мастерская не ответила вовремя.'))},35000);
    host.addEventListener('message',receive);
    try{host.postMessage('gridCatalog:'+key+':'+command)}catch(error){finish();reject(error)}
  });
}
function item(raw){
  if(!uuid.test(raw?.id)||typeof raw.title!=='string')throw Error('Не удалось прочитать карточку мастерской.');
  const text=value=>typeof value==='string'?value.trim():'';
  const count=value=>Number.isSafeInteger(value)&&value>=0?value:0;
  const stats=raw.stats||{};
  return {id:raw.id,title:raw.title,author:text(raw.creator?.name)||text(raw.author)||'Автор не указан',
    credit:text(raw.credit),tags:Array.isArray(raw.tags)?raw.tags.filter(t=>typeof t==='string'):[],
    stats:{categories:count(stats.categories),heroes:count(stats.heroes),symbols:count(stats.symbols)},
    likes:count(raw.likes),downloads:count(raw.downloads),sourceUrl:'https://gridstudio.me/workshop?id='+raw.id};
}
export async function listHeroGrids({page=0,query='',sort='popular'}={}){
  if(!Number.isInteger(page)||page<0||page>99999||!sorts.has(sort)||typeof query!=='string'||query.length>200)
    throw Error('Недопустимые параметры поиска сеток.');
  const data=await request('list:'+page+':'+sort+':'+encodeURIComponent(query.trim()));
  if(!Array.isArray(data?.items)||!Number.isSafeInteger(data.total)||data.total<0||data.page!==page)
    throw Error('Не удалось прочитать список сеток.');
  const items=data.items.map(item);
  return {items,page,total:data.total,hasMore:items.length>0&&(page+1)*pageSize<data.total};
}
export async function getHeroGrid(id){
  if(!uuid.test(id))throw Error('Неверный номер сетки.');
  const raw=await request('card:'+id);
  if(raw?.id!==id||raw.grid?.version!==3||!Array.isArray(raw.grid.configs)||!raw.grid.configs.length||
     !raw.grid.configs.every(c=>typeof c?.config_name==='string'&&Array.isArray(c.categories)))
    throw Error('Не удалось прочитать файл сетки Доты.');
  return {...item(raw),config:raw.grid.configs[0],configs:raw.grid.configs};
}
