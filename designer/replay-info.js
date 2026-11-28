const MAX_INFO = 1024 * 1024;
const invalid = () => new Error('Не удалось прочитать метаданные повтора Source 2. Файл может быть неполным или другого формата.');

class Reader {
  constructor(bytes) { this.bytes = bytes; this.pos = 0; }
  take(size) {
    if (!Number.isSafeInteger(size) || size < 0 || size > this.bytes.length - this.pos) throw invalid();
    const part = this.bytes.subarray(this.pos, this.pos + size);
    this.pos += size;
    return part;
  }
  varint() {
    let value = 0n;
    for (let shift = 0n; shift <= 63n; shift += 7n) {
      const byte = this.take(1)[0];
      if (shift === 63n && byte > 1) throw invalid();
      value |= BigInt(byte & 127) << shift;
      if (!(byte & 128)) return value;
    }
    throw invalid();
  }
  little(size) {
    return this.take(size).reduceRight((n, byte) => n * 256 + byte, 0);
  }
}

function unsnappy(bytes) {
  const input = new Reader(bytes), size = Number(input.varint());
  if (size > MAX_INFO) throw invalid();
  const output = new Uint8Array(size);
  let pos = 0;
  while (input.pos < bytes.length) {
    const tag = input.little(1), mode = tag & 3;
    if (!mode) {
      const lengthCode = tag >>> 2;
      const length = 1 + (lengthCode < 60 ? lengthCode : input.little(lengthCode - 59));
      if (length > size - pos) throw invalid();
      output.set(input.take(length), pos);
      pos += length;
    } else {
      const length = mode === 1 ? 4 + ((tag >>> 2) & 7) : 1 + (tag >>> 2);
      const back = mode === 1 ? ((tag & 224) << 3) + input.little(1) : input.little(mode === 2 ? 2 : 4);
      if (!back || back > pos || length > size - pos) throw invalid();
      for (let i = 0; i < length; i++, pos++) output[pos] = output[pos - back];
    }
  }
  if (pos !== size) throw invalid();
  return output;
}

function* fields(bytes) {
  const input = new Reader(bytes);
  let count = 0;
  while (input.pos < bytes.length) {
    const tag = Number(input.varint()), wire = tag % 8, key = Math.floor(tag / 8);
    if (!key || key > 536870911 || ++count > 16000) throw invalid();
    if (wire === 0) yield [key, wire, input.varint()];
    else if (wire === 2) yield [key, wire, input.take(Number(input.varint()))];
    else if (wire === 1 || wire === 5) yield [key, wire, input.take(wire === 1 ? 8 : 4)];
    else throw invalid();
  }
}

function nested(bytes, key) {
  for (const [number, wire, value] of fields(bytes)) if (number === key && wire === 2) return value;
  throw invalid();
}

function participant(bytes) {
  let hero, team;
  for (const [key, wire, value] of fields(bytes)) {
    if (key === 1 && wire === 2 && value.length <= 80) {
      const token = new TextDecoder().decode(value).match(/^npc_dota_hero_([a-z0-9_]{1,60})$/);
      if (token) hero = token[1];
    }
    if (key === 5 && wire === 0 && (value === 2n || value === 3n)) team = Number(value);
  }
  return hero && team ? { hero, team } : null;
}

export async function readReplay(file) {
  async function slice(start, size) {
    if (start < 0 || size < 0 || start + size > file.size) throw invalid();
    return new Uint8Array(await file.slice(start, start + size).arrayBuffer());
  }
  const header = await slice(0, 16);
  if (new TextDecoder().decode(header.subarray(0, 8)) !== 'PBDEMS2\0') throw invalid();
  const offset = new DataView(header.buffer).getUint32(8, true);
  if (offset < 16 || offset >= file.size) throw invalid();
  const cmd = new Reader(await slice(offset, Math.min(30, file.size - offset)));
  const type = cmd.varint();
  if (type !== 2n && type !== 66n) throw invalid();
  cmd.varint(); // Tick at the end of the recording.
  const length = Number(cmd.varint());
  if (!length || length > MAX_INFO) throw invalid();
  const body = await slice(offset + cmd.pos, length);
  const info = type === 66n ? unsnappy(body) : body;
  const replay = { players: [] };
  for (const [key, wire, value] of fields(info)) {
    if (key === 1 && wire === 5) {
      const duration = new DataView(value.buffer, value.byteOffset, 4).getFloat32(0, true);
      if (Number.isFinite(duration) && duration > 0 && duration < 604800) replay.recordingSeconds = Math.floor(duration);
    }
  }
  for (const [key, wire, value] of fields(nested(nested(info, 4), 4))) {
    if (key === 1 && wire === 0 && value > 0n) replay.matchId = String(value);
    if (key === 3 && wire === 0 && (value === 2n || value === 3n)) replay.winner = Number(value);
    if (key === 4 && wire === 2) {
      const player = participant(value);
      if (player) replay.players.push(player);
      if (replay.players.length > 64) throw invalid();
    }
  }
  if (!replay.players.length) throw invalid();
  return replay;
}

