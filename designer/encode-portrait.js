import {normalisePortrait} from './portrait.js';
import {encodeMovie} from './encode-loop.js';

export async function encodePortrait(record,onProgress){
  const p=normalisePortrait(record);
  if(!p)throw Error('Выберите файл для портрета героя.');
  return encodeMovie(p.media,{width:636,height:580,bitrate:1400000,loop:p.loop,crop:p,portrait:true},onProgress);
}
