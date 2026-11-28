const maxBytes = 32 * 1024 * 1024;
const maxPixels = 16 * 1024 * 1024;
const maxFrames = 600;

export async function validateAbilityGif(blob) {
  if (!(blob instanceof Blob) || blob.type !== 'image/gif' || blob.size < 14 || blob.size > maxBytes)
    throw Error('Нужен GIF размером до 32 МБ.');
  const raw = new Uint8Array(await blob.arrayBuffer());
  const signature = String.fromCharCode(...raw.subarray(0,6));
  const header = new DataView(raw.buffer);
  const width = header.getUint16(6,true), height = header.getUint16(8,true);
  if (!['GIF87a','GIF89a'].includes(signature) || raw.at(-1) !== 0x3b)
    throw Error('Файл GIF повреждён или записан не полностью.');
  if (!width || !height || width > 4096 || height > 4096 || width * height > maxPixels)
    throw Error('Размер GIF превышает 4096 пикселей по стороне или 16 Мп.');
  if (typeof ImageDecoder === 'undefined') throw Error('Для открытия GIF нужен актуальный WebView2.');
  const decoder = new ImageDecoder({data:raw,type:'image/gif',preferAnimation:true});
  try {
    await decoder.tracks.ready;
    const frames = decoder.tracks.selectedTrack?.frameCount;
    if (!frames || frames > maxFrames || frames * width * height > 128 * 1024 * 1024)
      throw Error('Для GIF допустимо до 600 кадров и до 128 Мп суммарно.');
    let durationMs = 0;
    for (let i = 0; i < frames; i++) {
      const {image} = await decoder.decode({frameIndex:i});
      durationMs += image.duration >= 20000 ? image.duration / 1000 : 100;
      image.close();
    }
    return {width,height,frames,durationMs};
  } finally {
    decoder.close();
  }
}
