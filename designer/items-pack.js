// The catalogue and stock PNG-in-VTEX header come from prepare_items.py.
async function localFile(path) {
  const response = await fetch(new URL(path, import.meta.url), {mode: 'same-origin'});
  if (!response.ok) throw Error('Не удалось прочитать файлы предметов. Распакуйте приложение целиком.');
  return response;
}

export const itemCatalog = await (await localFile('./assets/items/catalog.json')).json();
const known = new Map(itemCatalog.map(item => [item.key, item]));
let template;

async function getTemplate() {
  if (template) return template;
  const bytes = new Uint8Array(await (await localFile('./modules/items-png.header')).arrayBuffer());
  const fields = new DataView(bytes.buffer);
  const dataOffset = bytes.length - 1076;
  if (bytes.length < 1120 || fields.getUint32(0, true) !== bytes.length ||
      fields.getUint16(4, true) !== 12 || fields.getUint16(dataOffset, true) !== 1 ||
      bytes[dataOffset + 26] !== 16 || fields.getUint32(dataOffset + 48, true) !== 1024) {
    throw Error('Повреждён игровой шаблон иконки.');
  }
  template = {bytes, dataOffset};
  return template;
}

// Valve's Panorama fallback is a 1024-byte BC3 image. Keep a coarse thumbnail
// made from this replacement so even a fallback never contains the stock icon.
function writeFallback(fields, start, thumbnail) {
  for (let i = 0; i < 64; i++) {
    const p = i * 4;
    const block = start + i * 16;
    const rgb565 = ((thumbnail[p] >> 3) << 11) | ((thumbnail[p + 1] >> 2) << 5) | (thumbnail[p + 2] >> 3);
    fields.setUint8(block, thumbnail[p + 3]);
    fields.setUint8(block + 1, thumbnail[p + 3]);
    fields.setUint32(block + 2, 0, true);
    fields.setUint16(block + 6, 0, true);
    fields.setUint16(block + 8, rgb565, true);
    fields.setUint16(block + 10, rgb565, true);
    fields.setUint32(block + 12, 0, true);
  }
}

async function fromPng(item, media, base, limit = 2 * 1024 * 1024) {
  if (!(media instanceof Blob) || media.type !== 'image/png' || !media.size || media.size > limit) {
    throw Error('Для иконки нужен подготовленный PNG.');
  }
  const png = new Uint8Array(await media.arrayBuffer());
  const source = new DataView(png.buffer);
  if (png.length < 33 || source.getUint32(0) !== 0x89504e47 || source.getUint32(4) !== 0x0d0a1a0a ||
      source.getUint32(12) !== 0x49484452 || source.getUint32(16) !== item.width || source.getUint32(20) !== item.height) {
    throw Error('Размер PNG не совпадает с выбранной иконкой.');
  }
  const bitmap = await createImageBitmap(media);
  let samples;
  try {
    const context = new OffscreenCanvas(8, 8).getContext('2d', {willReadFrequently:true});
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, 8, 8);
    samples = context.getImageData(0, 0, 8, 8).data;
  } finally {
    bitmap.close();
  }
  const bytes = new Uint8Array(base.bytes.length + png.length);
  bytes.set(base.bytes);
  bytes.set(png, base.bytes.length);
  const fields = new DataView(bytes.buffer);
  const d = base.dataOffset;
  fields.setUint16(d + 20, item.width, true);
  fields.setUint16(d + 22, item.height, true);
  for (let channel = 0; channel < 4; channel++) {
    let sum = 0;
    for (let i = channel; i < samples.length; i += 4) sum += samples[i];
    fields.setFloat32(d + 4 + channel * 4, sum / (64 * 255), true);
  }
  writeFallback(fields, d + 52, samples);
  return bytes;
}

export async function pngTexture(media, width, height) {
  return fromPng({width, height}, media, await getTemplate(), 32 * 1024 * 1024);
}

export function itemResources(selection) {
  return catalogueIconResources(selection, known);
}

export async function catalogueIconResources(selection, catalogue) {
  if (!Array.isArray(selection)) throw Error('Не удалось прочитать выбранные иконки.');
  if (!selection.length) return [];
  const base = await getTemplate();
  const seen = new Set(), resources = [];
  for (const entry of selection) {
    const item = catalogue.get(entry?.key);
    if (!item || seen.has(item.key)) throw Error('В сборке есть неизвестная или повторяющаяся иконка.');
    const data = await fromPng(item, entry.media, base);
    resources.push({path:item.path, data});
    seen.add(item.key);
  }
  return resources;
}
