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
