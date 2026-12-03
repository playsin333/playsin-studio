export function gridId(value){
    let id=value.trim();
    if(!/^[1-9]\d{0,9}$/.test(id)){
      const url=new URL(id);
      if(url.origin!=='https://gridstudio.me'||!/^\/customize\/?$/.test(url.pathname))throw Error();
      id=url.searchParams.get('background');
      if(!/^[1-9]\d{0,9}$/.test(id))throw Error();
    }
    return id;
}

export async function gridFile(id,signal){
    const host=window.chrome?.webview;
    if(!host)throw Error('Импорт из мастерской доступен в приложении для Windows.');
    const key=crypto.randomUUID().replaceAll('-','');
    const blob=await new Promise((resolve,reject)=>{
      async function receive(event){
        if(event.data?.type!=='gridBackground'||event.data.key!==key)return;
        host.removeEventListener('message',receive);
        try{
          if(signal?.aborted)throw Error('Отменено');
          if(event.data.error)throw Error(event.data.error);
          const response=await fetch('grid-'+key+'.webm',{signal});
          if(!response.ok)throw Error('Не удалось прочитать загруженное видео.');
          resolve(await response.blob());
        }catch(error){reject(error)}finally{host.postMessage('gridRelease:'+key)}
      }
      host.addEventListener('message',receive);host.postMessage('gridLoad:'+key+':'+id);
    });
    return new File([blob],'GridStudio '+id+'.webm',{type:'video/webm'});
}

export async function importBackgroundLink(input,signal){
  let grid;
  try{grid=gridId(input)}catch{}
  if(grid)return gridFile(grid,signal);
  let url;
  try{url=new URL(input)}catch{throw Error('Введите прямую HTTPS-ссылку или номер GridStudio.')}
  if(url.protocol!=='https:'||url.username||url.password)throw Error('Поддерживаются HTTPS-ссылки без данных входа.');
  if(/(^|\.)pinterest\.[a-z.]+$/.test(url.hostname)||url.hostname==='pin.it')
    throw Error('Это страница пина. Откройте оригинал и скопируйте адрес изображения i.pinimg.com или выберите сохранённый файл.');
  let response;
  try{response=await fetch(url,{signal,credentials:'omit',referrerPolicy:'no-referrer'})}
  catch{throw Error('Сайт не разрешил загрузку или недоступен. Сохраните файл и нажмите «Выбрать файл».')}
  const type=(response.headers.get('content-type')||'').split(';')[0];
  if(!response.ok||!['image/png','image/jpeg','image/webp','image/gif','video/webm','video/mp4'].includes(type))throw Error('По ссылке нужен файл PNG, JPG, WebP, GIF, MP4 или WebM.');
  const limit=128*1024*1024,reader=response.body.getReader(),chunks=[];
  let size=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;
    size+=value.length;if(size>limit){await reader.cancel();throw Error('Файл больше 128 МиБ.')}chunks.push(value);
  }}finally{reader.releaseLock()}
  return new File(chunks,url.pathname.split('/').pop()||'Фон',{type});
}
