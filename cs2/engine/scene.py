"""Bake an eight-second, 25-fps menu scene from local media. No game I/O."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import base64, hashlib, json, math, os, re, shutil, struct, subprocess as sp, sys, tempfile, uuid

ROOT = Path(__file__).resolve().parent
TEMPLATES = {
    'agent.vpk': '4072684ea0db004ac1437357db3860663b9bffaaca5d928c1e9047a22df5be67',
    'clean.vpk': '77bb61c0147ff9bd2ebc382b6efc6631f4aaa2eed38f9f6495eb1f52c0f2b5ad',
    'linear-agent.vpk': '09aba140d314aca1479f3fec221e703cb9f18f329f811e8f80347bad49529734',
    'linear-clean.vpk': '3b370dc3ff2744a4bd087e91f3e1055d1edba98c5f4f58e9a484b8d8caa5c1f3',
}
sys.path[:0] = [str(ROOT), str(ROOT / 'deps')]
from panorama import items, package

FRAME_COUNT = 200
SIZE = 8192
MOVIE = 'Paris-Dust-Loop.webm'
SOURCE = 'paris'
FORMAT = 'studio-cs2.4'
DEFAULTS = dict(agent=False, strength=100, light=0, saturation=100, contrast=100)
FRAMING = dict(zoom=(100,160), panX=(0,100), panY=(0,100), titleX=(0,100),titleY=(0,100),fontSize=(22,58))
LIMITS = dict(strength=(0, 100), light=(-25, 25), saturation=(0, 150), contrast=(75, 135))
EXTENSIONS = {'.mp4', '.webm', '.gif', '.jpg', '.jpeg', '.png', '.webp'}
DEMUXERS = 'matroska,webm,mov,mp4,m4a,3gp,3g2,mj2,gif,image2,png_pipe,jpeg_pipe,webp_pipe,apng'
NAME = 'de_ancient_vanity.vpk'


def check(ok, text):
    if not ok:
        raise ValueError(text)


def sha(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def emit(**info):
    print(json.dumps(info, ensure_ascii=True, separators=(',', ':')), flush=True)


def write_json(path, data):
    tmp = path.with_suffix('.' + uuid.uuid4().hex + '.tmp')
    try:
        tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding='utf8')
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)


def options(data):
    result = DEFAULTS.copy()
    for key, (lo, hi) in LIMITS.items():
        n = data.get(key, result[key])
        check(type(n) is int and lo <= n <= hi, 'Значение коррекции вне диапазона.')
        result[key] = n
    check(type(data.get('agent', False)) is bool, 'Неверное значение для агента.')
    result['agent'] = data.get('agent', False)
    if data.get('linear') is True:
        result['linear'] = True
    for k,(lo,hi) in FRAMING.items():
        if k in data:
            check(type(data[k]) is int and lo<=data[k]<=hi,'Положение за границами кадра.')
    if data.get('zoom',100)>100:
        result.update(zoom=data['zoom'],panX=data.get('panX',50),panY=data.get('panY',50))
    if data.get('mirror') is True:
        result['mirror']=True
    if data.get('caption'):
        title=data['caption']
        check(isinstance(title,str) and len(title)<=24 and title.isprintable(),'Подпись должна быть одной строкой до 24 символов.')
        color=data.get('fontColor','#ffffff')
        check(isinstance(color,str) and re.fullmatch('#[a-fA-F0-9]{6}',color),'Неверный цвет надписи.')
        result.update(caption=title,titleX=data.get('titleX',50),titleY=data.get('titleY',78),
                      fontSize=data.get('fontSize',40),fontColor=color.lower())
    return result


def input_options():
    return ['-v', 'error', '-protocol_whitelist', 'file,pipe', '-format_whitelist', DEMUXERS,
            '-max_pixels', '40000000']


def inspect_source(source, ffmpeg):
    check(source.is_file() and source.suffix.lower() in EXTENSIONS, 'Выбери MP4, WebM, GIF, JPG, PNG или WebP.')
    check(0 < source.stat().st_size <= 512 * 1024**2, 'Размер файла должен быть от 1 байта до 512 МБ.')
    inputs = input_options()
    probe = sp.run([str(ffmpeg.with_name('ffprobe.exe')), *inputs, '-select_streams', 'v:0',
                    '-show_entries', 'stream=width,height,codec_name,duration:format=duration',
                    '-of', 'json', str(source)], capture_output=True, timeout=16)
    check(probe.returncode == 0, 'Не удалось прочитать файл. Проверь формат или попробуй другой ролик.')
    info = json.loads(probe.stdout)
    check(info.get('streams'), 'Файл не содержит изображения или видео.')
    track = info['streams'][0]
    width, height = track.get('width', 0), track.get('height', 0)
    check(0 < width * height <= 40000000 and max(width, height) <= 12000, 'Слишком большое разрешение.')
    static = source.suffix.lower() in {'.png', '.jpg', '.jpeg', '.webp'}
    duration = 0
    if not static:
        for section in (track, info.get('format', {})):
            try:
                seconds = float(section['duration'])
                if math.isfinite(seconds) and 0 < seconds < 2**31:
                    duration = round(seconds * 1000)
                    break
            except (TypeError, ValueError, KeyError):
                pass
        # MediaRecorder and live WebM files can omit duration. Read packet
        # timestamps without decoding the entire recording or creating a copy.
        if not duration:
            try:
                scan = sp.run([str(ffmpeg), '-nostdin', *inputs, '-nostats', '-progress', 'pipe:1',
                               '-i', str(source), '-map', '0:v:0', '-c', 'copy', '-f', 'null', '-'],
                              capture_output=True, timeout=16)
                end = re.findall(rb'(?m)^out_time_us=(\d+)\r?$', scan.stdout)
                if scan.returncode == 0 and end:
                    duration = int(end[-1]) // 1000
            except sp.TimeoutExpired:
                pass
    return dict(name=source.name, width=width, height=height, still=static, durationMs=duration)


def clip_limit(info):
    duration = info['durationMs']
    if info['still'] or not duration:
        return 0
    # A short source repeats. Its start can be moved anywhere in the first loop.
    return max(0, duration - (8000 if duration > 8000 else 40)) // 40 * 40


def check_start(info, start):
    check(type(start) is int and 0 <= start <= clip_limit(info) and start % 40 == 0,
          'Выбери начало фрагмента внутри ролика.')


def encode_source(source, info, start, ffmpeg, dest, preview=False):
    check_start(info, start)
    static = info['still']
    size = '480:270' if preview else '1600:900'
    filters = "crop='min(iw,ih*16/9)':'min(ih,iw*9/16)',scale=" + size + ":flags=lanczos,setsar=1"
    args = [str(ffmpeg), '-nostdin', *input_options(), '-threads', '4']
    repeat = not static and info['durationMs'] <= 8000
    if repeat:
        args += ['-stream_loop', '-1']
    elif start and source.suffix.lower() != '.gif':
        args += ['-ss', f'{start/1000:.3f}']
    args += ['-i', str(source), '-map', '0:v:0', '-sn', '-an', '-dn', '-map_metadata', '-1']
    if static:
        args += ['-vf', filters + ',format=rgb24', '-frames:v', '1', '-update', '1']
    else:
        # GIF seeking and looping inputs use frame trimming instead of demuxer seeking.
        trim = f'trim=start_frame={start//40},setpts=PTS-STARTPTS,' if start and (repeat or source.suffix.lower()=='.gif') else ''
        args += ['-vf', 'fps=25,' + trim + filters + ',format=yuv420p,tpad=stop_mode=clone:stop=2',
                 '-frames:v', str(FRAME_COUNT), '-c:v', 'libx264', '-threads', '5', '-preset', 'veryfast',
                 '-crf', '22' if preview else '12', '-movflags', '+faststart']
        if preview:
            args += ['-maxrate', '580k', '-bufsize', '580k']
    run = sp.run([*args, str(dest)], capture_output=True, timeout=60 if preview else 180)
    check(run.returncode == 0 and dest.is_file() and dest.stat().st_size > 0,
          'Не получилось подготовить фон. Попробуй другое изображение или видео.')
    if not static:
        frames = sp.run([str(ffmpeg.with_name('ffprobe.exe')), '-v', 'error', '-select_streams', 'v:0',
                         '-show_entries', 'stream=nb_frames', '-of', 'csv=p=0', str(dest)],
                        capture_output=True, timeout=10)
        check(frames.stdout.strip() == b'200', 'Не получилось замкнуть ролик на 8 секунд. Выбери другое начало.')


def dark_intro(clip, ffmpeg):
    # Measure mean luma on the actual 16:9 crop. Ignore single flashes during a fade.
    sample = sp.run([str(ffmpeg), '-nostdin', '-v', 'error', '-i', str(clip), '-an',
                     '-vf', 'scale=32:18:flags=area,format=gray', '-frames:v', str(FRAME_COUNT),
                     '-f', 'rawvideo', '-'], capture_output=True, timeout=15)
    pixels = 32 * 18
    if sample.returncode or len(sample.stdout) != pixels * FRAME_COUNT:
        return None
    light = [sum(sample.stdout[i:i+pixels]) > 22 * pixels for i in range(0, len(sample.stdout), pixels)]
    first = next((i for i in range(len(light)-2) if all(light[i:i+3])), FRAME_COUNT)
    return first * 40 if first >= 5 else 0


def preview_clip(source, start, ffmpeg):
    info = inspect_source(source, ffmpeg)
    check(not info['still'], 'Для фото выбор фрагмента не нужен.')
    with tempfile.TemporaryDirectory(prefix='studio-clip-') as tmp:
        clip = Path(tmp) / 'preview.mp4'
        encode_source(source, info, start, ffmpeg, clip, preview=True)
        check(clip.stat().st_size <= 1200000, 'Выбери другой фрагмент для предпросмотра.')
        return dict(video=base64.b64encode(clip.read_bytes()).decode('ascii'), darkMs=dark_intro(clip, ffmpeg))


def import_file(media, source, ffmpeg, start=0):
    info = inspect_source(source, ffmpeg)
    check_start(info, start)
    # Preserve IDs in projects made before the clip picker. Other cuts coexist.
    original = sha(source)
    token = hashlib.sha256(f'{original}:clip:{start}'.encode('ascii')).hexdigest() if start else original
    entry = media / (token + '.json')
    if entry.is_file():
        try:
            source_for(media, token)
            return describe(media, token)
        except (ValueError, KeyError, TypeError, OSError):
            pass  # Rebuild a missing or damaged derivative from the selected source.
    ext = '.png' if info['still'] else '.mp4'
    output = media / (token + ext)
    temp = media / ('working-' + uuid.uuid4().hex + ext)
    try:
        encode_source(source, info, start, ffmpeg, temp)
        check(sha(source) == original, 'Исходный файл изменился. Выбери его заново.')
        os.replace(temp, output)
        write_json(entry, dict(info, startMs=start, sha=sha(output)))
        return describe(media, token)
    finally:
        temp.unlink(missing_ok=True)


def describe(media, key):
    if key == SOURCE:
        return dict(id=key, name=MOVIE, width=1198, height=674, still=False, file=MOVIE)
    check(isinstance(key, str) and re.fullmatch('[a-f0-9]{64}', key), 'Неверный идентификатор фона.')
    record = json.loads((media / (key + '.json')).read_text(encoding='utf8'))
    file = key + ('.png' if record['still'] else '.mp4')
    check((media / file).is_file(), 'Нет файла фона. Выбери его заново.')
    return dict(id=key, file=file, startMs=record.get('startMs', 0),
                **{k: record[k] for k in ('name', 'width', 'height', 'still')})


def source_for(media, key):
    desc = describe(media, key)
    if key == SOURCE:
        path = ROOT / 'visual' / MOVIE
        expected = (ROOT / 'templates' / 'paris.sha256').read_text(encoding='ascii').strip()
    else:
        path = media / desc['file']
        expected = json.loads((media / (key + '.json')).read_text(encoding='utf8'))['sha']
    check(sha(path) == expected, 'Файл изменился после импорта. Выбери фон заново.')
    return path, desc['still']


def lookup(opt):
    # Approximate inverse of the locally measured tone response. No modification
    # of game shaders. Keep whites smooth and don't crush the whole shadow range.
    points = [(0, 0), (15, 2), (25, 6), (36, 20), (50, 50), (64, 77),
              (90, 116), (125, 162), (165, 208), (195, 234), (225, 248), (255, 255)]
    out = []
    for x in range(256):
        (lo, a), (hi, b) = next((p, q) for p, q in zip(points, points[1:]) if p[0] <= x <= q[0])
        value = x + (a + (b - a) * (x - lo) / (hi - lo) - x) * opt['strength'] / 100
        value = ((value - 127.5) * opt['contrast'] / 100 + 127.5) * 2 ** (opt['light'] / 50)
        out.append(max(0, min(255, int(value + 0.5))))
    return out


def filter_chain(opt, working=None, resolution=(1626,808)):
    # Interpolate monotonic control points before converting to RGBA.
    lut = lookup(opt)
    points = [0, 15, 25, 36, 50, 64, 90, 125, 165, 195, 225, 255]
    # Explicit clipping shoulders preserve the adjustable black and white points.
    for i in range(1, 256):
        if (lut[i - 1] == 0 < lut[i]) or (lut[i - 1] < 255 == lut[i]):
            if min(abs(i - x) for x in points) >= 4:
                points.append(i)
    pairs = ' '.join(f'{x/255:.8f}/{lut[x]/255:.8f}' for x in sorted(set(points)))
    sat = opt['saturation'] / 100 * (1 + opt['strength'] * .0018)
    coeffs = {}
    for symbol in 'rgb':
        for channel, weight in zip('rgb', (0.2126, 0.7152, 0.0722)):
            coeffs[symbol + channel] = ((sat if channel == symbol else 0) + (1-sat)*weight)
    mixer = ':'.join(f'{k}={v:.8f}' for k,v in coeffs.items())
    chain=[]
    if opt.get('mirror'):
        chain.append('hflip')
    if opt.get('zoom'):
        z=opt['zoom']/100
        chain.append(f"crop=iw/{z}:ih/{z}:(iw-ow)*{opt['panX']}/100:(ih-oh)*{opt['panY']}/100")
    if opt.get('caption'):
        if working is not None:
            (working/'caption.txt').write_text(opt['caption'],encoding='utf-8')
            shutil.copyfile(Path(os.environ['SystemRoot'])/'Fonts/segoeuib.ttf',working/'caption.ttf')
        chain += ['scale=1600:900:flags=lanczos','format=rgb24',
                  "drawtext=fontfile=caption.ttf:textfile=caption.txt:expansion=none:fix_bounds=1:"
                  f"fontcolor=0x{opt['fontColor'][1:]}:fontsize={opt['fontSize']}:"
                  f"x=38+(w-text_w-76)*{opt['titleX']}/100:y=30+(h-text_h-60)*{opt['titleY']}/100:"
                  "shadowx=1:shadowy=3:shadowcolor=black@0.75"]
    chain.append(f"scale={resolution[0]}:{resolution[1]}:flags=lanczos,format=rgb24,curves=interp=pchip:all='{pairs}',colorchannelmixer={mixer},format=rgba")
    return ','.join(chain)


def export_movie(media, key, opt, ffmpeg, dest, height):
    """Only save MP4 to a destination selected in the native save dialog."""
    check(type(height) is int and height in (540, 720, 1080), 'Выбери качество видео.')
    check(dest.is_absolute() and dest.suffix.lower() == '.mp4' and dest.parent.is_dir(),
          'Выбери папку и имя файла MP4.')
    target = dest.resolve()
    check(not dest.is_symlink() and not target.is_relative_to(media.parent.resolve())
          and not target.is_relative_to(ROOT.resolve()), 'Выбери папку вне рабочих файлов Studio.')
    source, still = source_for(media, key)
    width = height * 16 // 9
    with tempfile.TemporaryDirectory(dir=dest.parent, prefix='playsin-') as tmp:
        work = Path(tmp).resolve()
        output = work / 'clip.mp4'
        chain = filter_chain(opt, work, (width, height))
        args = [str(ffmpeg), '-nostdin', '-v', 'error', '-protocol_whitelist', 'file,pipe',
                '-threads', '4', '-filter_threads', '4']
        if still:
            args += ['-loop', '1', '-framerate', '25']
        else:
            args += ['-stream_loop', '-1']
        args += ['-i', str(source.resolve()), '-map', '0:v:0', '-sn', '-an', '-dn', '-map_metadata', '-1',
                 '-vf', 'fps=25,' + chain + ',setsar=1,format=yuv420p', '-frames:v', str(FRAME_COUNT),
                 '-c:v', 'libx264', '-threads', '4', '-preset', 'veryfast', '-crf', '17',
                 '-movflags', '+faststart', str(output)]
        run = sp.run(args, cwd=work, capture_output=True, timeout=240)
        check(run.returncode == 0, 'Не удалось создать видео. Проверь свободное место и доступ к папке.')
        result = sp.run([str(ffmpeg.with_name('ffprobe.exe')), '-v', 'error', '-select_streams', 'v:0',
                         '-show_entries', 'stream=width,height,nb_frames', '-of', 'csv=p=0', str(output)],
                        capture_output=True, timeout=15)
        check(result.stdout.strip() == f'{width},{height},{FRAME_COUNT}'.encode(), 'Проверка MP4 не прошла.')
        os.replace(output, dest)
    return dict(height=height, width=width, frames=FRAME_COUNT)


def render(source, still, opt, ffmpeg, working, progress):
    import numpy as np, ispc_texcomp as tex, lz4.block as lz
    # 4 maps, 10 columns and 20 rows; 3px replicated border per tile for mip-free sampling.
    # Stream one strip of tiles at a time instead of holding a 1 GiB atlas in memory.
    def compress(raw, height):
        codec = tex.BC7EncSettings.from_profile('veryfast')
        return tex.compress_blocks_bc7(tex.RGBASurface(raw, SIZE, height), codec)
    ycuts = [round(i * SIZE / 20) for i in range(21)]
    xcuts = [round(i * SIZE / 10) for i in range(11)]
    stride = 1626 * 4
    args = [str(ffmpeg), '-v', 'error', '-nostdin', '-protocol_whitelist', 'file,pipe',
            '-threads', '4', '-i', str(source.resolve()), '-an', '-filter_threads', '4', '-vf', filter_chain(opt, working),
            '-frames:v', '1' if still else str(FRAME_COUNT), '-pix_fmt', 'rgba', '-f', 'rawvideo', '-']
    out = [bytearray() for _ in range(4)]
    last = None
    with ThreadPoolExecutor(max_workers=min(4, os.cpu_count() or 1)) as pool, \
            (working / 'ffmpeg.log').open('wb') as log, sp.Popen(args, stdout=sp.PIPE, stderr=log,cwd=working) as p:
        try:
            carry = [None] * 4
            for row in range(20):
                frames = []
                for col in range(10):
                    if not still or last is None:
                        raw = p.stdout.read(stride*808)
                        check(len(raw) == stride*808, 'Ошибка декодирования фона. Нужен полный цикл из 200 кадров.')
                        last = np.frombuffer(raw, np.uint8).reshape(808, 1626, 4)
                    frames.append(last)
                height = ycuts[row+1] - ycuts[row]
                # Padding the last pixel by at most one texel avoids per-frame blur.
                yy = np.clip(np.arange(height) - 3, 0, 403)
                jobs = []
                for q in range(4):
                    strip = np.empty((height, SIZE, 4), np.uint8)
                    sy, sx = (q // 2) * 404, (q % 2) * 813
                    for col, frame in enumerate(frames):
                        left, right = xcuts[col:col+2]
                        patch = strip[:,left:right]
                        patch[:,3:816] = frame[sy + yy, sx:sx + 813]
                        patch[:,:3] = patch[:,3:4]
                        patch[:,816:] = patch[:,815:816]
                    if carry[q] is not None:
                        strip = np.concatenate((carry[q], strip), axis=0)
                    end = len(strip) // 4 * 4
                    carry[q] = strip[end:].copy() if end < len(strip) else None
                    jobs.append(pool.submit(compress, strip[:end].tobytes(), end))
                for q, job in enumerate(jobs):
                    out[q].extend(job.result())
                progress(5 + (row+1) * 4, 'Кодирование текстур', (row+1)*10)
            check(p.wait(timeout=20) == 0 and all(x is None for x in carry), 'Ошибка сборки текстуры.')
        finally:
            if p.poll() is None:
                p.kill()
    textures = []
    for q, bc in enumerate(out):
        check(len(bc) == SIZE * SIZE, 'Неверный размер BC7.')
        packed = lz.compress(bc, store_size=False)
        check(lz.decompress(packed, uncompressed_size=len(bc)) == bc, 'Ошибка проверки LZ4.')
        textures.append(packed)
        out[q] = None
        progress(86 + q * 2, 'Проверка текстур', FRAME_COUNT)
    return textures


def make_map(textures, agent, dest, linear=False):
    template = ROOT / 'templates' / (('linear-' if linear else '') + ('agent.vpk' if agent else 'clean.vpk'))
    check(sha(template) == TEMPLATES[template.name], 'Шаблон сцены изменён. Верни папку CS2 из архива Studio.')
    files = items(template)
    found = set()
    for k, header in files.items():
        if not k.endswith('.vtex_c'):
            continue
        q = int(re.search(r'/panel([0-3])_', k)[1])
        found.add(q)
        header = bytearray(header)
        check(len(header) == struct.unpack_from('<I', header)[0], 'Повреждён заголовок текстуры.')
        start = len(header) - 1280
        check(struct.unpack_from('<HHHBB', header, start + 20) == (SIZE, SIZE, 1, 20, 1), 'Неверный формат шаблона.')
        struct.pack_into('<II', header, start + 1236, 1, len(textures[q]))
        files[k] = header + textures[q]
    check(len(found) == 4, 'В шаблоне нет четырёх панелей.')
    raw = package(files)
    _, _, n, size, _, _, _ = struct.unpack_from('<7I', raw)
    tree = raw[28:28+n]
    body = memoryview(raw)[28+n:28+n+size]
    digest = lambda x: hashlib.md5(x).digest()  # VPK v2 chunk checksums
    chunks = bytearray()
    for i in range(0, size, 1048576):
        piece = body[i:i + 1048576]
        chunks += struct.pack('<HHII', 32767, 0, i, len(piece)) + digest(piece)
    head = struct.pack('<7I', 1437209140, 2, n, size, len(chunks), 48, 0)
    total = hashlib.md5()
    with dest.open('wb') as f:
        for b in (head, tree, body, chunks, digest(tree), digest(chunks)):
            f.write(b)
            total.update(b)
        f.write(total.digest())
    check(items(dest) == files, 'Проверка содержимого VPK не прошла.')


def scene_key(key, opt):
    payload = json.dumps([FORMAT, key, opt], sort_keys=True).encode()
    return hashlib.sha256(payload).hexdigest()


def prepared(folder, tag):
    dest = folder / (tag + '.vpk')
    record = folder / (tag + '.json')
    if dest.exists() and record.exists():
        obj = json.loads(record.read_text(encoding='utf8'))
        if obj.get('tag') == tag and obj.get('sha') == sha(dest):
            return dest
    return None


def build(data, key, opt, ffmpeg, progress, prewarm=False):
    tag = scene_key(key, opt)
    cached = data / 'scenes'
    cached.mkdir(exist_ok=True, parents=True)
    for folder in (ROOT / 'ready', cached):
        result = prepared(folder, tag)
        if result:
            return result
    source, still = source_for(data / 'media', key)
    folder = ROOT / 'ready' if prewarm else cached
    folder.mkdir(exist_ok=True, parents=True)
    check(shutil.disk_usage(folder).free > 1300 * 1024**2, 'Для сборки нужно 1,3 ГБ свободного места.')
    dest = folder / (tag + '.vpk')
    with tempfile.TemporaryDirectory(dir=folder, prefix='bake-') as tmp:
        work = Path(tmp)
        textures = render(source, still, opt, ffmpeg, work, progress)
        progress(94, 'Сборка сцены', FRAME_COUNT)
        make_map(textures, opt['agent'], work / NAME, opt.get('linear',False))
        os.replace(work / NAME, dest)
    write_json(folder / (tag + '.json'), dict(tag=tag, sha=sha(dest), source=key, **opt))
    if prewarm:
        alt = dict(opt, agent=not opt['agent'])
        alt_tag = scene_key(key, alt)
        alt_path = folder / (alt_tag + '.vpk')
        make_map(textures, alt['agent'], alt_path, opt.get('linear',False))
        write_json(folder / (alt_tag + '.json'), dict(tag=alt_tag, sha=sha(alt_path), source=key, **alt))
    # Limit storage. Only older files created and recorded by this worker are removed.
    if not prewarm:
        for entry in sorted(cached.glob('*.json'), key=lambda p:p.stat().st_mtime, reverse=True)[3:]:
            if re.fullmatch('[0-9a-f]{64}', entry.stem) and entry.stem != tag:
                try:
                    if prepared(cached, entry.stem):
                        entry.with_suffix('.vpk').unlink()
                        entry.unlink()
                except (ValueError, OSError):
                    pass
    return dest
