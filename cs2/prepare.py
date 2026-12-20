"""Assemble the public, self-contained Windows CS2 runtime from a strict file list."""
from pathlib import Path
import sys, shutil, hashlib, zipfile

out = Path(sys.argv[1]).resolve()
ffmpeg = Path(sys.argv[2]).resolve()
source = Path(sys.argv[3]).resolve()
root = Path(__file__).resolve().parents[1]
resources = root / 'cs2' / 'resources'
sys.path.insert(0, str(root / 'cs2' / 'engine'))
sys.path.insert(0, str(root / 'tools'))
import scene, previews

def copy_files(folder, names):
    dest = out / folder
    dest.mkdir(exist_ok=True, parents=True)
    for name in names:
        shutil.copy2(resources / folder / name, dest / name)

for name, checksum in scene.TEMPLATES.items():
    if scene.sha(resources / 'templates' / name) != checksum:
        raise ValueError('Different scene template: ' + name)
copy_files('templates', list(scene.TEMPLATES) + ['paris.sha256'])
copy_files('visual', previews.NAMES)
sample = 'a9f1de8f0cf3de923dd6d7691b21c02f300638ab713328106f98e0d0ec2b575b'
copy_files('samples', [sample + '.json', sample + '.mp4'])
movie = root / 'designer' / 'assets' / 'milana.webm'
if scene.sha(movie) != (out / 'templates' / 'paris.sha256').read_text('ascii').strip():
    raise ValueError('Unexpected Paris Dust Loop')
shutil.copy2(movie, out / 'visual' / scene.MOVIE)
for module in ['session', 'scene', 'worker', 'presence', 'previews']:
    shutil.copy2(root / 'cs2' / 'engine' / (module + '.py'), out)
shutil.copy2(root / 'tools' / 'panorama.py', out)
previews.pack(out)

if scene.sha(ffmpeg) != 'b9bbbb3acece000cbeec994f856649354e52c773807841e78908374b24d658fd':
    raise ValueError('Expected the Gyan FFmpeg 9.1 essentials ZIP. See cs2/README.md')
lic = out.parent / 'licenses'
lic.mkdir(exist_ok=True, parents=True)
with zipfile.ZipFile(ffmpeg) as z:
    for name in ['bin/ffmpeg.exe', 'bin/ffprobe.exe', 'README.txt', 'LICENSE']:
        target = out / Path(name).name if name.startswith('bin/') else lic / ('FFmpeg-' + name)
        with z.open('ffmpeg-9.1-essentials_build/' + name) as f, target.open('wb') as dest:
            shutil.copyfileobj(f, dest, length=1024 * 1024)

# Package only the standard runtime and the three required extensions.
runtime = out / 'py'
runtime.mkdir(exist_ok=True)
py = Path(sys.base_prefix)
assert sys.version_info[:2] == (3,12)
for file in ('python.exe','python312.dll','python3.dll','vcruntime140.dll','vcruntime140_1.dll','LICENSE.txt'):
    shutil.copy2(py / file, runtime / file)
(runtime / 'python312._pth').write_text('python312.zip\n.\nDLLs\n..\\deps\n',encoding='ascii')
d = runtime / 'DLLs'
d.mkdir(exist_ok=True)
for x in (py / 'DLLs').iterdir():
    if x.suffix in ('.pyd','.dll') and not x.name.startswith(('tcl', 'tk8', '_tkinter', '_test')):
        shutil.copy2(x, d / x.name)
with zipfile.ZipFile(runtime / 'python312.zip', 'w', compression=zipfile.ZIP_DEFLATED) as z:
    for x in (py / 'Lib').rglob('*.py'):
        rel = x.relative_to(py / 'Lib')
        if rel.parts[0] not in ('site-packages','test','idlelib','ensurepip','tkinter','turtledemo','venv','lib2to3','unittest','pydoc_data'):
            z.write(x, rel.as_posix())
deps = out / 'deps'
deps.mkdir(exist_ok=True)
site = py / 'Lib' / 'site-packages'
for package, version in [('ispc_texcomp', '1.0.1'), ('lz4', '4.4.5'), ('numpy', '2.5.4')]:
    directory = source if (source / package).is_dir() else site
    metadata = package + '-' + version + '.dist-info'
    for name in [package, metadata] + (['numpy.libs'] if package == 'numpy' else []):
        shutil.copytree(directory / name, deps / name, dirs_exist_ok=True,
                        ignore=shutil.ignore_patterns('*.pyc', '__pycache__', 'tests', '*.pyi', 'direct_url.json'))
print('CS2 runtime ready. Media and scene caches are generated in the user profile.')
