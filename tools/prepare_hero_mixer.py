"""Build Studio's local HeroMixer data from two matching validated hero packs.

Run with Python 3.11+ and the path to game/dota/pak01_dir.vpk. By default only
.build/HeroMixer is populated. --update-references also updates the generated
desktop/HeroMixerPacks.cs after validation. No VPK is written.

heroes.tsv: decimal hero ID, internal name
index.tsv: hero ID, style bits (1 Fernando, 2 Verity), path, length, CRC32,
           comma-separated chunks. ID 0 uses the OR of all selected styles.
Chunks use decimal fields, with offsets relative to their respective files:
  offset:0:size                 copy from the original VPK entry at this path
  offset:stored:size            data.bin slice, raw DEFLATE if stored < size
  offset:stored:size:source     as above, XOR with original bytes at source
CRC32 applies to the complete reconstructed resource, including any preload.
"""
import argparse
import hashlib
import json
import re
import shutil
import struct
import tempfile
import zlib
from collections import Counter
from pathlib import Path

from panorama import items, package


ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / '.build/HeroMixer'
REFERENCES = ROOT / 'desktop/HeroMixerPacks.cs'
FILES = ('heroes.tsv', 'index.tsv', 'data.bin')
STYLES = {1: ('io', 'fernando'), 2: ('verity', 'verity')}
AMBIENT = 'particles/units/heroes/hero_wisp/wisp_ambient_a.vpcf_c'
TIDE_GEAR = {f'models/heroes/tidehunter/tidehunter_{name}.vmdl_c'
             for name in ('anchor', 'belt', 'bracer', 'fish')}
TIDE_FISH = 'models/heroes/tidehunter/tidehunter_fish.vmdl_c'


def check(condition, message):
    if not condition:
        raise ValueError(message)


def load(path):
    return json.loads(path.read_text(encoding='utf-8'))


def digest(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def lines(path, values):
    path.write_text(''.join(f'{line}\n' for line in values), encoding='utf-8', newline='\n')


def read_packs(folder, heroes):
    """Derive ownership from the pack manifests, including alternate forms."""
    manifest = load(folder / 'io/build.json')
    version = manifest['version']
    v9c = version == 9 and manifest.get('revision') == '9c'
    check(type(version) is int and version in (8, 9), f'Unsupported hero pack version {version}')
    wear = {name: heroes[row['hero']] for name, row in load(folder / 'wearables.json').items()}
    packs, owners, expected = {}, {}, {}
    for bit, (subdir, style) in STYLES.items():
        src = folder / subdir
        meta = load(src / 'build.json')
        vpk = src / 'pak03_dir.vpk'
        check((meta['version'], meta['style'], meta['ambient_override']) == (version, style, AMBIENT),
              f'Expected {style} V{version} at {src}')
        expected[bit] = meta['compiled'].lower()
        check(digest(vpk) == expected[bit], f'VPK differs from {src / "build.json"}')
        packs[bit] = data = items(vpk)
        models = {row['path']: heroes[row['hero']] for row in load(src / 'models.json').values()}
        check(len(models) == 138 and set(models.values()) == set(heroes.values()), 'Invalid roster')
        check(not models.keys() & wear.keys() and len(wear) == 1289, 'Invalid wearable manifest')
        check((meta.get('revision') == '9c') == v9c, 'Mismatched V9c packs')
        # V9c keeps the stock fish mesh but changes its grip in Fernando only.
        gear = {TIDE_FISH} if v9c and bit == 1 else set()
        check(set(meta['native_gear']) == TIDE_GEAR and TIDE_GEAR & data.keys() == gear,
              'Unexpected stock Tidehunter replacements')
        bound = {**models, **wear, AMBIENT: heroes['wisp']}
        if TIDE_FISH in gear:
            check(b'materials/models/heroes/tidehunter/fish.vmat' in data[TIDE_FISH],
                  'Missing Tidehunter fish material reference')
            bound[TIDE_FISH] = heroes['tidehunter']
        if version == 9:
            skin = 'pearl9' if bit == 1 else 'porcelain9'
            check(sum(f'/{skin}_png_' in p for p in data) == 1, f'Missing {skin} texture')
            # Gear materials also apply to models inherited from the game.
            if bit == 1:
                for part in ('anchor', 'fish'):
                    mat = f'materials/models/heroes/tidehunter/{part}.vmat_c'
                    texture = [p for p in data if p.startswith(f'materials/playsin_brood_fish/{part}9_png_')
                               and p.endswith('.vtex_c')]
                    check(mat in data and len(texture) == 1 and texture[0][:-2].encode('ascii') in data[mat],
                          f'Invalid Tidehunter {part} material or texture reference')
                    bound[mat] = heroes['tidehunter']
        # A material used by every hero is global. The scales material and
        # its textures are unique to Fernando's Tidehunter. Check actual refs.
        parents = models
        for suffix in ('.vmat_c', '.vtex_c'):
            if suffix == '.vtex_c':
                parents = {p: owner for p, owner in bound.items() if p.endswith('.vmat_c')}
            for name in data:
                if not name.startswith('materials/playsin_') or not name.endswith(suffix):
                    continue
                ref = name[:-2].encode('ascii')
                users = {owner for p, owner in parents.items() if ref in data[p]}
                # Tide's gear shares the neutral normal used by the head
                # material. A global parent already covers every selection.
                if 0 in users or users == set(heroes.values()):
                    users = {0}
                check(len(users) == 1, f'Unresolved ownership for {name}: {users}')
                bound[name] = users.pop()
        check(bound.keys() == data.keys(), f'Unmapped paths: {bound.keys() ^ data.keys()}')
        for name, owner in bound.items():
            check(re.fullmatch(r'[a-z0-9_./-]+', name) and '..' not in name and not name.startswith('/'),
                  f'Invalid resource path {name}')
            check(owners.setdefault(name, owner) == owner, f'Conflicting owner for {name}')
    check(all(packs[1][k] == packs[2][k] for k in (*wear, AMBIENT)), 'Shared resources differ')
    return packs, owners, expected, version


def repack(packs, owners, choices):
    used = set(choices.values())
    return package({p: blob for bit, pack in packs.items() if bit in used for p, blob in pack.items()
                    if not owners[p] or choices.get(owners[p]) == bit})


def reference_source(heroes, packs, owners, expected, version):
    """Derive test VPK hashes directly from originals, independent of Studio's delta data."""
    def subset(choices):
        return hashlib.sha256(repack(packs, owners, choices)).hexdigest().upper()

    io = heroes['wisp']
    # Gate the scoped upgrade on both the ownership and bytes of everything
    # outside the V9c edits, including shared materials and textures.
    def others(bit, *keys):
        edited = {heroes[key] for key in keys}
        result = hashlib.sha256()
        for path, data in sorted(packs[bit].items()):
            if owners[path] not in edited:
                result.update(struct.pack('<I', owners[path]))
                result.update(path.encode('ascii') + b'\0')
                result.update(hashlib.sha256(data).digest())
        return result.hexdigest().upper()

    positions = sorted(heroes.values())
    indices = {'Tide': 'tidehunter', 'Wisp': 'wisp', 'Tiny': 'tiny', 'Bex': 'bex'}
    fernando = others(1, *indices.values())
    verity = others(2, 'tiny', 'bex')
    cases = {
        'Io': {io: 1}, 'Io2': {io: 2},
        'ExceptIo': {n: 1 for n in heroes.values() if n != io},
        'MixedA': {io: 1, heroes['ogre_magi']: 2, heroes['chaos_knight']: 1,
                   heroes['tiny']: 2, heroes['tidehunter']: 1},
        'MixedB': {io: 2, heroes['ogre_magi']: 1, heroes['chaos_knight']: 2},
    }
    return '\n'.join([
        '// Generated by tools/prepare_hero_mixer.py from verified source VPKs.',
        'internal static class HeroMixerPacks {',
        f'    internal const int Version={version};',
        *(f'    internal const int {key}Index={positions.index(heroes[name])};' for key, name in indices.items()),
        f'    internal const string FernandoOthers="{fernando}";',
        f'    internal const string VerityOthers="{verity}";',
        f'    internal const string Fernando="{expected[1].upper()}";',
        f'    internal const string Verity="{expected[2].upper()}";',
        '#if HERO_MIXER_TESTS',
        *(f'    internal const string {key}="{subset(selection)}";' for key, selection in cases.items()),
        '#endif', '}', ''
    ])


def sections(data):
    """Match Source 2 blocks by type and occurrence, independent of file layout."""
    offset, count = struct.unpack_from('<II', data, 8)
    seen = Counter()
    starts = [(0, None)]
    for i in range(count):
        pos = 8 + offset + i * 12
        tag, rel, size = struct.unpack_from('<4sII', data, pos)
        start = pos + 4 + rel
        check(start + size <= len(data), 'Block outside resource')
        seen[tag] += 1
        if size:
            starts.append((start, (tag, seen[tag])))
    starts.sort()
    for (start, tag), (end, _) in zip(starts, starts[1:] + [(len(data), None)]):
        yield tag, start, end


def xor(a, b):
    check(len(a) == len(b), 'Truncated source range')
    return (int.from_bytes(a, 'little') ^ int.from_bytes(b, 'little')).to_bytes(len(a), 'little')


def compress(raw):
    packed = zlib.compress(raw, 9, -15)
    return packed if len(packed) < len(raw) else raw


class Store:
    def __init__(self, stream):
        self.stream = stream
        self.offsets = {}

    def literal(self, data, base=b'', start=0):
        packed = compress(data)
        extra = ''
        if base:
            delta = compress(xor(data, base))
            if len(delta) < len(packed):
                packed = delta
                extra = f':{start}'
        if packed not in self.offsets:
            self.offsets[packed] = self.stream.tell()
            self.stream.write(packed)
        return f'{self.offsets[packed]}:{len(packed)}:{len(data)}{extra}'

    def encode(self, data, stock):
        if stock is None:
            return self.literal(data)
        source = {tag: (lo, hi) for tag, lo, hi in sections(stock)}
        chunks = []
        copy_at = copy_len = 0
        for tag, start, end in sections(data):
            lo, hi = source.get(tag, (0, 0))
            n = min(end - start, hi - lo)
            same = n and data[start:start+n] == stock[lo:lo+n]
            if copy_len and (not same or copy_at + copy_len != lo):
                chunks.append(f'{copy_at}:0:{copy_len}')
                copy_len = 0
            if same:
                if not copy_len:
                    copy_at = lo
                copy_len += n
            elif n:
                chunks.append(self.literal(data[start:start+n], stock[lo:lo+n], lo))
            if start + n < end:
                if copy_len:
                    chunks.append(f'{copy_at}:0:{copy_len}')
                    copy_len = 0
                chunks.append(self.literal(data[start+n:end]))
        if copy_len:
            chunks.append(f'{copy_at}:0:{copy_len}')
        return ','.join(chunks)


def write_store(dest, heroes, packs, owners, stock):
    lines(dest / FILES[0], (f'{i}\t{k}' for i, k in sorted((i, k) for k, i in heroes.items())))
    rows = []
    with (dest / FILES[2]).open('wb') as stream:
        store = Store(stream)
        for name, owner in sorted(owners.items()):
            variants = {}
            for bit, pack in packs.items():
                if name in pack:
                    variants[pack[name]] = variants.get(pack[name], 0) | bit
            for data, mask in variants.items():
                chunks = store.encode(data, stock.get(name))
                rows.append(f'{owner}\t{mask}\t{name}\t{len(data)}\t{zlib.crc32(data)}\t{chunks}')
    lines(dest / FILES[1], rows)
    lines(dest / 'manifest.txt', (digest(dest / f) for f in FILES))


def decode(specs, blob, stock):
    result = bytearray()
    for spec in specs.split(','):
        offset, stored, size, *base = map(int, spec.split(':'))
        if stored == 0:
            data = stock[offset:offset+size]
        else:
            data = blob[offset:offset+stored]
            if stored < size:
                data = zlib.decompress(data, -15)
            if base:
                data = xor(data, stock[base[0]:base[0]+size])
        check(len(data) == size, f'Invalid chunk {spec}')
        result.extend(data)
    return bytes(result)


def verify(dest, heroes, packs, owners, expected, stock, version):
    hashes = (dest / 'manifest.txt').read_text('ascii').splitlines()
    check(hashes == [digest(dest / f) for f in FILES], 'Manifest mismatch')
    ids = {k: int(i) for i, k in (s.split('\t') for s in (dest / FILES[0]).read_text().splitlines())}
    check(ids == heroes, 'Roster mismatch')
    blob = (dest / FILES[2]).read_bytes()
    rows = []
    for line in (dest / FILES[1]).read_text().splitlines():
        owner, mask, path, length, crc, specs = line.split('\t')
        if path in stock:
            parts = (c.split(':') for c in specs.split(','))
            check(any(c[1] == '0' or len(c) == 4 for c in parts), f'No source delta: {path}')
        resource = decode(specs, blob, stock.get(path))
        check(len(resource) == int(length) and zlib.crc32(resource) == int(crc), path)
        check(int(owner) == owners[path] and int(mask) in (1, 2, 3), path)
        # Retain a reference to the identical original instead of a second
        # copy of every decoded resource during the selection tests.
        original = packs[2 if mask == '2' else 1][path]
        check(resource == original, f'Delta mismatch: {path}')
        rows.append((int(owner), int(mask), path, original))

    def select(choices):
        selected = {}
        active = 0
        for choice in choices.values():
            active |= choice
        for owner, mask, path, value in rows:
            if mask & (choices.get(owner, 0) if owner else active):
                check(path not in selected, f'Conflicting resource: {path}')
                selected[path] = value
        return selected

    check(not select({}), 'Empty selection must not emit resources')
    for bit in STYLES:
        all_heroes = select(dict.fromkeys(ids.values(), bit))
        check(all_heroes == packs[bit], f'Full resource mismatch: {bit}')
        check(hashlib.sha256(package(all_heroes)).hexdigest() == expected[bit], f'VPK mismatch: {bit}')
        print(f'Style {bit}: {len(all_heroes)} resources, identical VPK SHA256 {expected[bit]}')
        for hero in ids.values():
            one = select({hero: bit})
            check(one == {k: v for k, v in packs[bit].items() if owners[k] in (0, hero)}, hero)
            check((AMBIENT in one) == (hero == ids['wisp']), 'Misplaced Io effect')
            check(any('/scales6' in p for p in one) == (hero == ids['tidehunter'] and bit == 1),
                  'Misplaced Tidehunter material')
            gear = [p for p in one if p.startswith('materials/models/heroes/tidehunter/')
                    or '/anchor9_png_' in p or '/fish9_png_' in p]
            check(len(gear) == (4 if version == 9 and bit == 1 and hero == ids['tidehunter'] else 0),
                  'Misplaced Tidehunter equipment materials')
            fish = {TIDE_FISH} if bit == 1 and hero == ids['tidehunter'] and TIDE_FISH in packs[1] else set()
            check(TIDE_GEAR & one.keys() == fish, 'Misplaced Tidehunter equipment model')
    for shift in range(3):
        choices = {i: (i + shift) % 3 for i in ids.values()}
        mixed = select(choices)
        wanted = {k: v for bit, pack in packs.items() for k, v in pack.items()
                  if not owners[k] or choices[owners[k]] == bit}
        check(mixed == wanted, f'Mixed selection mismatch {shift}')
    print(f'{len(rows)} rows, {len(ids)} heroes, 256 single-hero and 3 mixed selections verified')
    print(', '.join(f'{f} {(dest / f).stat().st_size:,} bytes' for f in FILES))


def commit_store(dest, references):
    """Keep the original data and generated C# together if replacing a file fails."""
    updates = [(dest / name, OUT / name) for name in (*FILES, 'manifest.txt')]
    if references:
        source = dest / REFERENCES.name
        source.write_text(references, encoding='ascii', newline='\n')
        updates.append((source, REFERENCES))
    backups = {}
    for _, target in updates:
        check(target.resolve() == target, f'Unexpected redirected output {target}')
        if target.exists():
            saved = dest / (target.name + '.old')
            shutil.copyfile(target, saved)
            backups[target] = saved
    done = []
    try:
        for staged, target in updates:
            staged.replace(target)
            done.append(target)
    except BaseException:
        for target in reversed(done):
            if target in backups:
                backups[target].replace(target)
            else:
                target.unlink()
        raise


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('game', type=Path, help='Local game/dota/pak01_dir.vpk')
    parser.add_argument('--packs', type=Path, default=ROOT.parent / 'outputs/fernando-mod')
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--verify-only', action='store_true')
    mode.add_argument('--update-references', action='store_true',
                      help='Import verified V9c data and update desktop/HeroMixerPacks.cs')
    args = parser.parse_args()
    heroes = {h['key']: h['id'] for h in load(ROOT / 'designer/assets/abilities/heroes.json')}
    check(len(heroes) == len(set(heroes.values())) == 128 and min(heroes.values()) > 0, 'Invalid heroes')
    packs, owners, expected, version = read_packs(args.packs, heroes)
    references = reference_source(heroes, packs, owners, expected, version)
    if args.update_references:
        check(version == 9 and TIDE_FISH in packs[1], 'Reference updates require V9c packs')
    else:
        check(REFERENCES.read_text('ascii').splitlines() == references.splitlines(),
              'Packs differ from the checked-in references. Use --update-references to import V9c.')
    required = {name for name in owners if not name.startswith('materials/')}
    stock = items(args.game, required.__contains__)
    check(required == stock.keys(), f'Missing game resources: {required - stock.keys()}')
    check(all(pack[p] != stock[p] for p in required for pack in packs.values() if p in pack),
          'Unexpected stock duplicates')
    if args.verify_only:
        verify(OUT, heroes, packs, owners, expected, stock, version)
        return
    check(OUT.resolve() == OUT, 'Use a local .build/HeroMixer directory')
    OUT.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=OUT) as tmp:
        dest = Path(tmp)
        write_store(dest, heroes, packs, owners, stock)
        verify(dest, heroes, packs, owners, expected, stock, version)
        commit_store(dest, references if args.update_references else None)


if __name__ == '__main__':
    main()
