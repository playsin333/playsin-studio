"""Exercise the source engine with the bundled codecs and disposable synthetic media."""
import base64, json, subprocess, sys, tempfile, unittest
from pathlib import Path

root = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(root/'cs2/engine'), str(root/'tools')]
import scene, worker

runtime = Path(sys.argv.pop(1)).resolve()
ffmpeg = runtime/'ffmpeg.exe'
worker.FFMPEG = ffmpeg


class ClipTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.data = Path(tmp.name)
        self.media = self.data/'media'
        self.media.mkdir()

    def make(self, filename, source, *extra):
        path = self.data/filename
        subprocess.run([str(ffmpeg), '-v', 'error', '-nostdin', '-f', 'lavfi', '-i', source,
                        *extra, str(path)], check=True)
        return path

    def test_select_and_reimport(self):
        path = self.make('длинный ролик.mp4', 'color=black:s=320x180:r=25:d=2[a];'
                         'color=white:s=320x180:r=25:d=10[b];[a][b]concat=n=2:v=1:a=0', '-c:v', 'libx264')
        req = dict(path=str(path), startMs=0)
        probe = worker.manage(self.data, 'chooseMedia', req)
        self.assertEqual(probe['limitMs'], 4000)
        before = worker.manage(self.data, 'previewMedia', req)
        self.assertEqual(before['darkMs'], 2000)
        self.assertEqual(base64.b64decode(before['video'])[4:8], b'ftyp')
        self.assertFalse(list(self.media.iterdir()))
        a = worker.manage(self.data, 'import', req)
        self.assertEqual(a['id'], scene.sha(path))
        old = self.media / (a['id'] + '.json')
        record = json.loads(old.read_text('utf8'))
        del record['startMs'], record['durationMs']
        scene.write_json(old, record)
        self.assertEqual(scene.describe(self.media, a['id'])['startMs'], 0)
        req['startMs'] = probe['limitMs']
        self.assertEqual(worker.manage(self.data, 'previewMedia', req)['darkMs'], 0)
        b = worker.manage(self.data, 'import', req)
        self.assertNotEqual(a['id'], b['id'])
        self.assertEqual(b['startMs'], 4000)
        target = self.media / b['file']
        self.assertEqual(scene.dark_intro(target, ffmpeg), 0)
        for case in ('missing', 'damaged', 'metadata'):
            if case == 'missing':
                target.unlink()
            elif case == 'damaged':
                target.write_bytes(b'broken')
            else:
                target.with_suffix('.json').write_text('{')
            self.assertEqual(worker.manage(self.data, 'import', req), b)
            self.assertEqual(scene.source_for(self.media, b['id']), (target, False))
        self.assertEqual(scene.dark_intro(self.media/a['file'], ffmpeg), 2000)
        for invalid in (-40, 4040, 0.1, True, 51):
            with self.assertRaises(ValueError):
                worker.manage(self.data, 'previewMedia', dict(req, startMs=invalid))

    def test_short_gif_and_still(self):
        path = self.make('short.gif', 'color=black:s=160x90:r=25:d=1[a];'
                         'color=white:s=160x90:r=25:d=1[b];[a][b]concat=n=2:v=1:a=0')
        self.assertEqual(scene.preview_clip(path, 1000, ffmpeg)['darkMs'], 0)
        clip = scene.import_file(self.media, path, ffmpeg, 1000)
        self.assertEqual(scene.dark_intro(self.media/clip['file'], ffmpeg), 0)
        image = self.make('фото.png', 'color=blue:s=320x180', '-frames:v', '1')
        photo = scene.import_file(self.media, image, ffmpeg)
        self.assertTrue(photo['still'])
        self.assertEqual(scene.source_for(self.media, photo['id']), (self.media/photo['file'], True))

    def test_webm(self):
        path = self.make('web.webm', 'color=black:s=160x90:r=24:d=9', '-c:v', 'libvpx-vp9')
        probe = scene.inspect_source(path, ffmpeg)
        self.assertEqual(scene.preview_clip(path, scene.clip_limit(probe), ffmpeg)['darkMs'], 8000)

    def test_webm_without_duration(self):
        path = self.make('live.webm', 'color=white:s=160x90:r=25:d=12', '-c:v', 'libvpx-vp9', '-live', '1')
        self.assertEqual(scene.clip_limit(scene.inspect_source(path, ffmpeg)), 4000)
        self.assertEqual(scene.preview_clip(path, 4000, ffmpeg)['darkMs'], 0)


if __name__ == '__main__':
    unittest.main()
