"""Synthetic files only. No connections, CS2 process or Steam library writes."""
from pathlib import Path
import tempfile, sys, unittest, json, os
from unittest.mock import patch
sys.path.insert(0,sys.argv.pop(1))
import session, previews, worker, scene
from scene import sha, write_json


class TestSafety(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.data = self.root/'profile'
        self.game = self.root/'fake-game'
        self.processes = {'explorer.exe'}
        self.m = self.reopen()
        m = self.m
        m.target.parent.mkdir(parents=True)
        m.target.write_bytes(b'Verified original example')
        self.original = m.target.read_bytes()
        m.binary.parent.mkdir(parents=True)
        m.binary.write_bytes(b'not executable')
        self.config = m.cs/'gameinfo.gi'
        self.config.write_bytes(b'test configuration')
        self.info = m.cs/'steam.inf'
        self.info.write_text('PatchVersion='+session.VERSION+'\nClientVersion='+session.BUILD)
        self.a, self.b = self.root/'a.vpk', self.root/'b.vpk'
        self.a.write_bytes(b'scene A')
        self.b.write_bytes(b'scene B')
        changes = patch.multiple(session, STOCK=sha(m.target), CONFIG=sha(self.config))
        changes.start()
        self.addCleanup(changes.stop)

    def reopen(self):
        return session.Menu(self.data, self.game, self.processes.copy)

    def install(self, source=None):
        source = source or self.a
        self.m.install(source, sha(source), sha(source))

    def restored(self):
        self.assertEqual(self.m.target.read_bytes(), self.original)
        self.assertFalse(self.m.marker.exists())
        self.assertFalse(list(self.m.target.parent.glob('*.tmp')))

    def test_persistent_after_restart_and_game_exit(self):
        with patch.object(session.sp,'Popen',side_effect=AssertionError('unexpected process')):
            self.install()
            for running in (True,False,True,False):
                if running: self.processes.add('cs2.exe')
                else: self.processes.remove('cs2.exe')
                fresh = self.reopen()
                state = fresh.snapshot()
                self.assertEqual(state['running'],running)
                self.assertTrue(state['ours'] and state['restore'])
                self.assertEqual(state['tag'],sha(self.a))
                self.assertEqual(sha(fresh.target),sha(self.a))
                self.assertEqual(fresh.backup.read_bytes(),self.original)
                self.assertFalse((fresh.cs/'cfg').exists())
            fresh.restore()
            self.restored()

    def test_repeated_replacement_keeps_first_backup(self):
        self.install()
        stamp = self.m.backup.stat().st_mtime_ns
        for source in (self.b,self.a,self.a,self.b):
            self.m = self.reopen()
            self.install(source)
            self.assertEqual(sha(self.m.target),sha(source))
            self.assertEqual(self.m.backup.stat().st_mtime_ns,stamp)
            self.assertEqual(self.m.backup.read_bytes(),self.original)
            self.assertNotIn('previous',self.m.record())
        self.reopen().restore()
        self.reopen().restore()
        self.restored()

    def test_no_steam_or_launcher_dependency(self):
        for names in ({'explorer.exe'}, {'steam.exe','faceit.exe','faceitclient.exe'}):
            self.processes.clear()
            self.processes.update(names)
            self.assertFalse(self.m.snapshot()['reason'])
            self.install()
            self.assertEqual(self.m.snapshot()['tag'],sha(self.a))
            self.m.restore()
            self.restored()

    def test_live_game_blocks_all_writes(self):
        self.processes.add('cs2.exe')
        with self.assertRaises(ValueError): self.install()
        self.restored()
        self.processes.clear()
        self.install()
        self.processes.add('cs2.exe')
        with self.assertRaises(ValueError): self.install(self.b)
        with self.assertRaises(ValueError): self.m.restore()
        self.assertEqual(sha(self.m.target),sha(self.a))

    def test_game_opens_during_swap(self):
        self.install()
        with patch.object(self.m,'listing',side_effect=[{'steam.exe'},{'cs2.exe'}]):
            with self.assertRaises(ValueError): self.install(self.b)
        self.assertEqual(self.reopen().snapshot()['tag'],sha(self.a))
        self.reopen().restore()
        self.restored()

    def test_failed_process_check(self):
        with patch.object(self.m,'listing',side_effect=OSError):
            with self.assertRaises(OSError): self.install()
        self.restored()

    def test_incompatible_build_cannot_install(self):
        self.info.write_text('PatchVersion=unknown')
        with self.assertRaises(ValueError): self.install()
        self.restored()

    def test_invalid_gameinfo_blocks_replacement_allows_manual_restore(self):
        self.install()
        self.config.write_bytes(b'changed')
        with self.assertRaises(ValueError): self.install(self.b)
        self.m.restore()
        self.restored()

    def test_wrong_output_digest(self):
        with self.assertRaises(ValueError): self.m.install(self.a,sha(self.b),sha(self.a))
        self.restored()

    def test_damaged_or_missing_backup(self):
        self.install()
        self.m.backup.write_bytes(b'damaged')
        for _ in range(2):
            self.assertFalse(self.m.snapshot()['restore'])
            with self.assertRaises(ValueError): self.m.restore()
            with self.assertRaises(ValueError): self.install(self.b)
            self.assertEqual(sha(self.m.target),sha(self.a))
            self.m.backup.unlink(missing_ok=True)

    def test_external_change_during_copy(self):
        self.install()
        def changed():
            self.m.target.write_bytes(b'Steam update')
            return {'steam.exe'}
        checks = iter([lambda: {'steam.exe'},changed])
        with patch.object(self.m,'listing',side_effect=lambda: next(checks)()):
            with self.assertRaises(ValueError): self.install(self.b)
        with self.assertRaises(ValueError): self.m.restore()
        self.assertEqual(self.m.target.read_bytes(),b'Steam update')

    def test_unknown_original_preserved(self):
        self.m.target.write_bytes(b'unmanaged')
        with self.assertRaises(ValueError): self.install()
        with self.assertRaises(ValueError): self.m.restore()
        self.assertEqual(self.m.target.read_bytes(),b'unmanaged')
        self.assertFalse(self.m.backup.exists())

    def test_steam_returns_the_original(self):
        self.install()
        self.m.target.write_bytes(self.original)
        self.assertTrue(self.reopen().snapshot()['original'])
        self.install(self.b)
        self.m.restore()
        self.restored()

    def test_crash_before_first_swap(self):
        with patch.object(self.m,'replace',side_effect=PermissionError):
            with self.assertRaises(PermissionError): self.install()
        self.assertTrue(self.reopen().snapshot()['original'])
        self.install(self.b)
        self.m.restore()
        self.restored()

    def test_locked_target_while_swapping(self):
        self.install()
        replace = os.replace
        def lock(src,dst):
            if dst == self.m.target: raise PermissionError()
            replace(src,dst)
        with patch.object(os,'replace',side_effect=lock):
            with self.assertRaises(PermissionError): self.install(self.b)
        self.assertEqual(self.reopen().snapshot()['tag'],sha(self.a))
        self.reopen().restore()
        self.restored()

    def test_crash_after_swap_before_commit(self):
        self.install()
        def interrupted(path,data):
            if 'previous' not in data: raise OSError('disk full')
            write_json(path,data)
        with patch.object(session,'write_json',side_effect=interrupted):
            with self.assertRaises(OSError): self.install(self.b)
        self.assertEqual(self.reopen().snapshot()['tag'],sha(self.b))
        self.reopen().restore()
        self.restored()

    def test_damaged_record(self):
        self.install()
        for value in ('{', json.dumps(dict(custom='x'*64,original=session.STOCK)), '[]'):
            self.m.marker.write_text(value)
            with self.assertRaises(ValueError): self.install(self.b)
            with self.assertRaises(ValueError): self.m.restore()
            self.assertEqual(sha(self.m.target),sha(self.a))

    def test_exclusive_lock(self):
        with session.lock():
            with self.assertRaises(ValueError):
                with session.lock(): self.fail()

    def test_upgrade_from_previous_scene(self):
        self.install()
        write_json(self.m.marker,dict(original=session.STOCK,custom=sha(self.a)))
        self.assertTrue(self.reopen().snapshot()['ours'])
        self.install(self.b)
        self.reopen().restore()
        self.restored()

    def legacy(self,only):
        if not only: self.install()
        cfg = self.m.cs/'cfg'/session.LEGACY_CFG
        cfg.parent.mkdir()
        cfg.write_bytes(b'previous temporary config')
        write_json(self.m.marker,dict(original=session.STOCK, custom='0'*64 if only else sha(self.a),
                                     widgetOnly=only, widgetDigest=sha(cfg)))
        return cfg

    def test_previous_cfg_only(self):
        cfg = self.legacy(True)
        self.assertTrue(self.m.snapshot()['legacy'])
        with self.assertRaises(ValueError): self.install()
        with patch.object(self.m,'replace',side_effect=AssertionError): self.m.restore()
        self.assertFalse(cfg.exists())
        self.restored()

    def test_previous_cfg_and_background(self):
        cfg = self.legacy(False)
        self.m.restore()
        self.assertFalse(cfg.exists())
        self.restored()

    def test_previous_user_edited_cfg_preserved(self):
        cfg = self.legacy(False)
        cfg.write_bytes(b'user edited')
        with self.assertRaises(ValueError): self.m.restore()
        self.assertEqual(cfg.read_bytes(),b'user edited')
        self.assertEqual(self.m.target.read_bytes(),self.original)

    def test_real_worker_cached_install_replace_restore(self):
        cache = self.data/'scenes'
        cache.mkdir()
        with patch.object(session,'Menu',return_value=self.m):
            for source,agent in ((self.a,False),(self.b,True)):
                req = dict(id='paris',agent=agent,caption='Fixture')
                tag = scene.scene_key('paris',scene.options(req))
                (cache/(tag+'.vpk')).write_bytes(source.read_bytes())
                write_json(cache/(tag+'.json'),dict(tag=tag,sha=sha(source)))
                self.assertEqual(worker.manage(self.data,'ready',req)['tag'],tag)
                self.assertTrue(worker.manage(self.data,'install',req)['ours'])
                self.assertEqual(worker.manage(self.data,'status',{})['tag'],tag)
                self.assertEqual(sha(self.m.target),sha(source))
            for op in ('launch','session','launchWidgets','widgetPreview'):
                with self.assertRaises(ValueError): worker.manage(self.data,op,{})
            self.assertTrue(worker.manage(self.data,'restore',{})['original'])
        self.restored()


class TestPreviews(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root=Path(temp.name)
        self.dest=self.root/'visual'
        self.data=self.root/'profile'
        self.dest.mkdir()
        for name in previews.NAMES:
            if name.endswith('.svg'):
                (self.dest/name).write_bytes(f'<svg><title>{name}</title></svg>'.encode())
                continue
            (self.dest/name).write_bytes(b'\x89PNG\r\n\x1a\n'+name.encode()+b'\0\0\0\0IEND\xaeB\x60\x82')
        previews.pack(self.root)
    def test_check_and_repair(self):
        self.assertEqual(previews.inspect(self.root)['files'],len(previews.NAMES))
        self.assertEqual(previews.repair(self.root,self.data)['restored'],0)
        self.assertFalse(self.data.exists())
        target=self.dest/'ak.png'
        original=target.read_bytes()
        damaged=original[:8]+b'broken'+original[-12:]
        target.write_bytes(damaged)
        (self.dest/'map-ancient.png').unlink()
        (self.dest/'personal.png').write_bytes(b'personal')
        result=previews.inspect(self.root)
        self.assertEqual(result['files'],len(previews.NAMES)-2)
        self.assertEqual(previews.repair(self.root,self.data)['restored'],2)
        self.assertEqual(target.read_bytes(),original)
        self.assertEqual(next(self.data.rglob('ak.png')).read_bytes(),damaged)
        self.assertEqual((self.dest/'personal.png').read_bytes(),b'personal')
        self.assertEqual(previews.inspect(self.root)['files'],len(previews.NAMES))
    def test_bad_zip(self):
        (self.root/previews.STORE).write_bytes(b'missing')
        self.assertFalse(previews.inspect(self.root)['canRepair'])
        with self.assertRaises(ValueError):previews.repair(self.root,self.data)
        self.assertFalse(self.data.exists())
    def test_bad_manifest(self):
        index=self.root/previews.INDEX
        payload=json.loads(index.read_bytes())
        payload['files']['../x.png']=payload['files'].pop('ak.png')
        write_json(index,payload)
        self.assertFalse(previews.inspect(self.root)['canRepair'])
        with self.assertRaises(ValueError):previews.repair(self.root,self.data)
        self.assertFalse((self.root/'x.png').exists())

if __name__=='__main__':unittest.main(verbosity=2)
