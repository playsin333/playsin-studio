"""Create a local full Windows ZIP compatible with the 2.1.4 updater. No network."""
import argparse
import hashlib
import io
import json
import re
import zipfile
from pathlib import Path


def check(ok, why):
    if not ok:
        raise ValueError(why)


def verify_sources(root, files):
    """Do not publish old guides, mismatched runtime scripts or stale scene resources."""
    expected = {'docs/' + p.relative_to(root / 'docs').as_posix(): p
                for p in (root / 'docs').rglob('*') if p.is_file()}
    check({n for n in files if n.startswith('docs/')} == expected.keys(),
          'Documentation list differs from sources. Use a fresh release folder.')
    expected.update({'CS2/' + p.name: p for p in (root / 'cs2/engine').glob('*.py')})
    expected.update({'CS2/panorama.py': root / 'tools/panorama.py',
                     'CS2/README.md': root / 'cs2/README.md',
                     'CS2/visual/Paris-Dust-Loop.webm': root / 'designer/assets/milana.webm',
                     'README.md': root / 'README.md', 'LICENSE': root / 'LICENSE',
                     'licenses/Assets.md': root / 'docs/ASSETS.md',
                     'licenses/Code-GPL-3.0.txt': root / 'LICENSE'})
    for name in files:
        if name.startswith(('CS2/visual/', 'CS2/templates/', 'CS2/samples/')):
            expected.setdefault(name, root / 'cs2/resources' / name[4:])
    for name, source in expected.items():
        check(name in files and source.is_file(), 'Missing file or source: ' + name)
        raw = source.read_bytes()
        if name in ('README.md', 'docs/ASSETS.md', 'licenses/Assets.md'):
            # build.ps1 points source-only links to the repository in a Windows package.
            raw = re.sub(rb'\]\((?:\.\./)?((?:desktop|designer|tools)/[^)]+)\)',
                         rb'](https://github.com/playsin333/playsin-studio/blob/main/\1)', raw.removeprefix(b'\xef\xbb\xbf'))
        check(files[name].read_bytes() == raw, 'Rebuild Studio. File differs from source: ' + name)
    previews = json.loads(files['CS2/previews.json'].read_text('utf8'))
    check(hashlib.sha256(files['CS2/previews.zip'].read_bytes()).hexdigest() == previews['archive'],
          'CS2 recovery archive is stale')
    with zipfile.ZipFile(files['CS2/previews.zip']) as archive:
        check(sorted(archive.namelist()) == sorted(previews['files']), 'CS2 preview list mismatch')
        for name, digest in previews['files'].items():
            raw = archive.read(name)
            check(hashlib.sha256(raw).hexdigest() == digest and raw == files['CS2/visual/' + name].read_bytes(),
                  'CS2 preview differs from recovery copy: ' + name)
    print('Verified', len(expected), 'guides, licenses and CS2 files against sources')


def verify_interface(root, folder):
    """Match the actual local WebView bundle in the EXE to the checked-out sources."""
    designer = root / 'designer'
    sources = {p.relative_to(designer).as_posix(): p for p in designer.rglob('*')
               if p.is_file() and p != designer / 'README.md'}
    sources.update({'cs2/' + p.name: p for p in (root / 'cs2/ui').iterdir() if p.is_file()})
    binary = (folder / 'PlaysinStudio.exe').read_bytes()
    # CreateFromDirectory produces a comment-free ZIP stored before the rest of the PE.
    end = binary.rfind(b'PK\x05\x06')
    check(end >= 0 and binary[end+20:end+22] == b'\0\0', 'Cannot locate the embedded interface')
    with zipfile.ZipFile(io.BytesIO(binary[:end+22])) as bundle:
        entries = [i for i in bundle.infolist() if not i.is_dir()]
        packed = {i.filename.replace('\\', '/'): i for i in entries}
        check(len(entries) == len(packed) and packed.keys() == sources.keys(),
              'Rebuild Studio. Interface files changed: ' + str(sorted(packed.keys() ^ sources.keys())[:6]))
        for name, path in sources.items():
            raw = path.read_bytes()
            if name == 'customize.html':
                raw = raw.decode('utf-8-sig').replace(
                    '</head>', '<link rel="stylesheet" href="cs2/shared.css"></head>').replace(
                    '</body>', '<script type="module" src="cs2/editor.js"></script></body>').encode('utf-8')
            check(bundle.read(packed[name]) == raw, 'Rebuild Studio. Embedded file is stale: ' + name)
    print('Verified', len(sources), 'embedded UI files against sources')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path)
    folder = parser.parse_args().folder.resolve(strict=True)
    root = Path(__file__).resolve().parents[1]
    check(folder.parent == root and folder.name.startswith('release-'), 'Use a fresh release folder in this repository')
    html = (folder / 'www/customize.html').read_text('utf8')
    version = re.search(r'<small>([0-9]+\.[0-9]+\.[0-9]+)</small>', html)[1]
    check('cs2/editor.js' in html and 'id="heroMixer"' in html, 'Expected the complete Dota and CS2 UI')
    verify_interface(root, folder)
    out = root / ('Playsin-Studio-' + version + '-win-x64.zip')
    files = {}
    extras = {'PlaysinStudio.exe', 'README.md', 'LICENSE', 'Microsoft.Web.WebView2.Core.dll',
              'Microsoft.Web.WebView2.WinForms.dll', 'WebView2Loader.dll'}
    for path in folder.rglob('*'):
        name = path.relative_to(folder).as_posix()
        check(not path.is_symlink() and not path.is_junction(), name)
        if path.is_dir() or name.startswith('www/'):
            continue
        check(name in extras or name.startswith(('HeroMixer/', 'CS2/', 'licenses/', 'docs/')), 'Unexpected file ' + name)
        check('__pycache__' not in path.parts and not name.endswith(('.tmp', '.pyc', '.log')), 'Remove test outputs before packaging')
        files[name] = path

    must = extras | {'CS2/py/python.exe', 'CS2/ffmpeg.exe', 'CS2/ffprobe.exe', 'CS2/previews.zip', 'CS2/previews.json',
                     'CS2/worker.py', 'licenses/FFmpeg-LICENSE', 'docs/GUIDE.md', 'docs/RELEASE-' + version + '.md'}
    check(must <= files.keys(), 'Missing files ' + str(must - files.keys()))
    verify_sources(root, files)
    manifest = (root / '.build/HeroMixer/manifest.txt').read_text('ascii').splitlines()
    for i, leaf in enumerate(('heroes.tsv', 'index.tsv', 'data.bin')):
        with files['HeroMixer/' + leaf].open('rb') as f:
            check(hashlib.file_digest(f, 'sha256').hexdigest() == manifest[i], 'Model data mismatch')
    # The program always extracts its embedded interface. A second, loose UI
    # would exceed the old updater limit. Retain the old entry point for users
    # opening the folder directly and for the published updater's file check.
    about = ('<!doctype html><html lang="ru"><meta charset="utf-8"><title>Playsin Studio</title>'
             '<p>Playsin Studio ' + version + '</p><p>Запустите PlaysinStudio.exe из основной папки. '
             'Интерфейс встроен в приложение.</p></html>')
    check(len(files) < 25000 and sum(p.stat().st_size for p in files.values()) + len(about.encode()) <= 512 * 1024**2,
          'Uncompressed archive exceeds 2.1.4 limit')
    with zipfile.ZipFile(out, 'x', compression=zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
        for name, path in sorted(files.items()):
            archive.write(path, name)
        archive.writestr('www/customize.html', about)
    check(out.stat().st_size <= 256 * 1024**2, 'Archive exceeds 2.1.4 limit')
    with zipfile.ZipFile(out) as archive:
        check(archive.testzip() is None, 'Archive CRC failure')
        print(len(archive.infolist()), 'entries,', sum(i.file_size for i in archive.infolist()), 'uncompressed bytes')
    with out.open('rb') as f:
        print(out.name, out.stat().st_size, hashlib.file_digest(f, 'sha256').hexdigest())


if __name__ == '__main__':
    main()
