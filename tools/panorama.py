from pathlib import Path
import struct, re, zlib, hashlib
from collections import defaultdict

def items(path, want=lambda x: True):
    result = {}
    with path.open('rb') as f:
        magic, version, size = struct.unpack('<3I', f.read(12))
        assert magic == 1437209140
        header = 28 if version == 2 else 12
        f.seek(header)
        tree = f.read(size)
    i = 0

    def key():
        nonlocal i
        j = tree.index(0, i)
        s = tree[i:j].decode()
        i = j + 1
        return s
    while (ext := key()):
        while (folder := key()):
            while (name := key()):
                crc, pre, a, o, l, _ = struct.unpack_from('<IHHIIH', tree, i)
                i += 18
                prefix = tree[i:i + pre]
                i += pre
                keypath = folder + '/' + name + '.' + ext
                if not want(keypath):
                    continue
                part = path if a == 32767 else path.with_name(path.name.replace('_dir', f'_{a:03}'))
                with part.open('rb') as f:
                    f.seek(o + (header + size if a == 32767 else 0))
                    v = prefix + f.read(l)
                assert zlib.crc32(v) == crc
                result[keypath] = v
    return result

def blocks(v):
    off, count = struct.unpack_from('<II', v, 8)
    for j in range(count):
        z = 8 + off + j * 12
        tag, s, size = struct.unpack_from('<4sII', v, z)
        yield (tag, v[z + 4 + s:z + 4 + s + size])

def unpack_lz4(src):
    out = bytearray()
    p = 0

    def length(n):
        nonlocal p
        if n == 15:
            while True:
                z = src[p]
                p += 1
                n += z
                if z < 255:
                    break
        return n
    while p < len(src):
        t = src[p]
        p += 1
        n = length(t >> 4)
        out.extend(src[p:p + n])
        p += n
        if p >= len(src):
            break
        d = int.from_bytes(src[p:p + 2], 'little')
        p += 2
        n = length(t & 15) + 4
        if not d or d > len(out):
            raise ValueError('distance')
        v = out[-d:]
        out.extend((v * ((n + d - 1) // d))[:n])
    return bytes(out)
from itertools import count
from dataclasses import dataclass

@dataclass
class Atom:
    tag: int
    val: object
    flag: int = 0

def readkv(b):
    assert b[:4] == b'\x043VK' and struct.unpack_from('<I', b, 20)[0] in (0, 1)
    raw = unpack_lz4(b[72:]) if b[20] else b[72:]
    n1, n4, n8, ns = struct.unpack_from('<4I', b, 28)
    assert not n8 and (not any(b[56:72]))
    a = iter(raw[:n1])
    start = n1 + 3 & ~3
    values = iter(struct.unpack_from(f'<{n4}I', raw, start))
    pos = start + 4 * n4 + 7 & ~7
    strings = []
    for _ in range(next(values)):
        end = raw.index(0, pos)
        strings.append(raw[pos:end].decode())
        pos = end + 1
    types = iter(raw[pos:-4])

    def tag():
        t = next(types)
        return (t & 63, next(types)) if t & 128 else (t, 0)

    def string(k):
        return '' if k == 4294967295 else strings[k]

    def read(t, flag):
        if t == 9:
            d = {}
            for _ in range(next(values)):
                k = string(next(values))
                d[k] = read(*tag())
            return d
        if t == 8:
            return [read(*tag()) for _ in range(next(values))]
        if t in (10, 24):
            n = next(a) if t == 24 else next(values)
            typ = tag()
            return [read(*typ) for _ in range(n)]
        if t == 6:
            return Atom(t, string(next(values)), flag)
        if t in (11, 12):
            return Atom(t, next(values), flag)
        if t in (13, 14, 15, 16, 26, 27):
            return Atom(t, None, flag)
        if t == 23:
            return Atom(t, next(a), flag)
        raise ValueError(t)
    root = read(*tag())
    assert list(values) == list(types) == list(a) == []
    return root

def writekv(root, template):
    strings = {}
    ones = bytearray()
    words = []
    types = bytearray()
    counts = [0, 0]

    def string(s):
        return strings.setdefault(s, len(strings))

    def visit(x):
        if isinstance(x, dict):
            types.append(9)
            counts[0] += 1
            words.append(len(x))
            for k, v in x.items():
                words.append(string(k))
                visit(v)
        elif isinstance(x, list):
            types.append(8)
            counts[1] += 1
            words.append(len(x))
            for v in x:
                visit(v)
        else:
            types.append(x.tag | (128 if x.flag else 0))
            if x.flag:
                types.append(x.flag)
            if x.tag == 6:
                words.append(string(x.val))
            elif x.tag in (11, 12):
                words.append(x.val)
            elif x.tag == 23:
                ones.append(x.val)
            else:
                assert x.tag in (13, 14, 15, 16, 26, 27)
    visit(root)
    words = [len(strings)] + words
    buf = bytes(ones)
    buf += bytes(-len(buf) % 4)
    buf += struct.pack(f'<{len(words)}I', *words)
    buf += bytes(-len(buf) % 8)
    tail = b''.join((s.encode() + b'\x00' for s in strings)) + types
    buf += tail + struct.pack('<I', 4293844224)
    header = template[:20] + struct.pack('<7I', 0, 0, len(ones), len(words), 0, len(tail), counts[0] | counts[1] << 16) + struct.pack('<6I', len(buf), len(buf), 0, 0, 0, 0)
    result = header + buf
    assert readkv(result) == root
    return result

def replace_laco(v, new):
    header = bytearray(v[:16])
    table = bytearray()
    body = bytearray()
    chunklist = list(blocks(v))
    base = 16 + 12 * len(chunklist)
    for j, (tag, old) in enumerate(chunklist):
        body += bytes(-(base + len(body)) % 16)
        start = base + len(body)
        data = new if tag == b'LaCo' else old
        table += struct.pack('<4sII', tag, start - (20 + 12 * j), len(data))
        body += data
    struct.pack_into('<I', header, 0, base + len(body))
    return bytes(header + table + body)

def package(contents):
    groups = defaultdict(lambda: defaultdict(list))
    for path, blob in contents.items():
        name = Path(path)
        groups[name.suffix[1:]][name.parent.as_posix()].append((name.stem, blob))
    body = bytearray()
    tree = bytearray()
    for ext, folders in sorted(groups.items()):
        tree += ext.encode() + b'\x00'
        for folder, records in sorted(folders.items()):
            tree += folder.encode() + b'\x00'
            for name, blob in sorted(records):
                body += bytes(-len(body) % 4)
                tree += name.encode() + b'\x00' + struct.pack('<IHHIIH', zlib.crc32(blob), 0, 32767, len(body), len(blob), 65535)
                body += blob
            tree += b'\x00'
        tree += b'\x00'
    tree += b'\x00'
    h = struct.pack('<7I', 1437209140, 2, len(tree), len(body), 0, 48, 0)
    prefix = h + tree + body + hashlib.md5(tree).digest() + hashlib.md5(b'').digest()
    return prefix + hashlib.md5(prefix).digest()

def value(s):
    return Atom(6, s)

def attribute(k, v):
    return {'eType': value('PANEL_ATTRIBUTE'), 'name': value(k), 'child': {'eType': value('PANEL_ATTRIBUTE_VALUE'), 'name': value(v)}}
def background_tree(b):
    def u(i): return struct.unpack_from('<I',b,i)[0]
    assert b[:4]==b'\x053VK' and u(20)==1 and u(100)==0 and u(92)==0
    first=unpack_lz4(b[120:120+u(76)])
    second=unpack_lz4(b[120+u(76):])
    def words(buf): return iter(x[0] for x in struct.iter_unpack('<I',buf))
    aux=words(first[(u(28)+3)&~3:])
    ns=next(aux)
    ss=[s.decode() for s in first[:u(28)].split(b'\0')[:ns]]
    end=4*u(108)
    sizes=words(second[:end])
    bytes1=iter(second[end:end+u(88)])
    off=(end+u(88)+3)&~3
    main=words(second[off:off+4*u(96)])
    typ=iter(second[off+4*u(96):-4])
    def read(t,lane):
        if t==9:
            d={}
            for _ in range(next(sizes)):
                key=ss[next(main)]
                d[key]=read(next(typ),main)
            return d
        if t==8:return [read(next(typ),main) for _ in range(next(main))]
        if t in (10,24,25):
            length=next(main) if t==10 else next(bytes1)
            element=next(typ)
            return [read(element,aux if t==25 else main) for _ in range(length)]
        if t==6:
            i=next(main)
            return value('' if i==0xffffffff else ss[i])
        if t in (11,12):return Atom(t,next(lane))
        if t==23:return Atom(t,next(bytes1))
        if t in (13,14,15,16,26,27):return Atom(t,None)
        raise ValueError(t)
    tree=read(next(typ),main)
    assert not any(list(i) for i in (typ,main,sizes,bytes1,aux))
    return tree

def walk(n):
    yield n
    for c in n.get('vecChildren',[]):yield from walk(c)
def name(n):return n.get('name',value('')).val
def attrs(n):
    return {name(a):a['child'] for a in n.get('vecChildren',[]) if a['eType']==value('PANEL_ATTRIBUTE')}
def pid(n):return name(attrs(n).get('id',{}))
def style(n,s):attrs(n)['style']['name']=value(s)

