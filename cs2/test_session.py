"""Synthetic files only. No CS2 process or Steam library writes. Widget tests use loopback."""
from pathlib import Path
import tempfile, sys, unittest, types
from unittest.mock import patch
sys.path.insert(0,sys.argv.pop(1))
import session, previews
import http.client, json, re, presence, uuid
from scene import sha, check, write_json

class Sim:
    def __init__(self):
        self.temp=tempfile.TemporaryDirectory()
        self.base=Path(self.temp.name)
        self.processes={'steam.exe'}
        self.waited=0
        self.menu=session.Menu(self.base/'profile',self.base/'fake-game',self.names,self.tick)
        menu=self.menu
        menu.target.parent.mkdir(parents=True)
        menu.target.write_bytes(b'Verified original example')
        menu.binary.parent.mkdir(parents=True)
        menu.binary.write_bytes(b'not executable')
        self.config=menu.cs/'gameinfo.gi'
        self.config.write_bytes(b'test configuration')
        (menu.cs/'steam.inf').write_text('PatchVersion='+session.VERSION+'\nClientVersion='+session.BUILD)
        self.file=self.base/'custom.vpk'
        self.file.write_bytes(b'example local scene')
        self.tag=sha(self.file)
        self.launches=0
        self.stock=sha(menu.target)
        self.conf=sha(self.config)
    def tick(self,n):self.waited+=1
    def names(self):return self.processes.copy()
    def launch(self,args,**kw):
        assert args==[str(self.menu.binary),'-insecure','-novid']
        assert kw['cwd']==self.menu.game and self.menu.marker.is_file()
        assert sha(self.menu.target)==self.tag
        assert sha(self.menu.backup)==self.stock
        self.launches+=1
        return types.SimpleNamespace(returncode=0)
    def run(self,**kwargs):self.menu.run(self.file,self.tag,**dict({'launch':self.launch},**kwargs))

class TestSafety(unittest.TestCase):
    def setUp(self):
        self.f=Sim()
        self.m=self.f.menu
        changes=patch.multiple(session, STOCK=self.f.stock, CONFIG=self.f.conf)
        changes.start()
        self.addCleanup(changes.stop)
        self.addCleanup(self.f.temp.cleanup)
    def original(self):
        self.assertEqual(sha(self.m.target),self.f.stock)
        self.assertFalse(self.m.marker.exists())
        self.assertFalse(list(self.m.target.parent.glob('*.tmp')))
    def test_good_session(self):
        self.f.run()
        self.assertEqual(self.f.launches,1)
        self.assertEqual(self.f.waited,4)
        self.original()
    def test_game_running(self):
        self.f.processes.add('cs2.exe')
        with self.assertRaises(ValueError):self.f.run()
        self.assertEqual(self.f.launches,0);self.original()
    def test_faceit_running(self):
        self.f.processes.add('faceitclient.exe')
        with self.assertRaises(ValueError):self.f.run()
        self.assertEqual(self.f.launches,0);self.original()
    def test_no_steam(self):
        self.f.processes.clear()
        with self.assertRaises(ValueError):self.f.run()
        self.original()
    def test_faceit_started_during_copy(self):
        count=0
        def start_late():
            nonlocal count
            count+=1
            if count>=2:self.f.processes.add('faceit.exe')
            return self.f.names()
        self.m.listing=start_late
        with self.assertRaises(ValueError):self.f.run()
        self.original()
    def test_no_readable_process_list(self):
        def fail():raise OSError('task list unavailable')
        self.m.listing=fail
        with self.assertRaises(OSError):self.f.run()
        self.original()
    def test_new_build(self):
        (self.m.cs/'steam.inf').write_text('PatchVersion=1.99\nClientVersion=0')
        with self.assertRaises(ValueError):self.f.run()
        self.original()
    def test_changed_gameinfo(self):
        self.f.config.write_bytes(b'different')
        with self.assertRaises(ValueError):self.f.run()
        self.original()
    def test_corrupted_output(self):
        self.f.file.write_bytes(b'incorrect')
        with self.assertRaises(ValueError):self.f.run()
        self.original()
    def test_damaged_backup(self):
        self.m.backup.write_bytes(b'incorrect')
        with self.assertRaises(ValueError):self.f.run()
        self.original()
    def test_damaged_original(self):
        self.m.target.write_bytes(b'unknown')
        with self.assertRaises(ValueError):self.f.run()
        with self.assertRaises(ValueError):self.m.restore()
        self.assertEqual(self.m.target.read_bytes(),b'unknown')
    def test_fail_to_start(self):
        def fail(*args,**kw):raise OSError('fake start failed')
        with self.assertRaises(OSError):self.f.run(launch=fail)
        self.original()
    def test_nonzero_exit(self):
        with self.assertRaises(ValueError):self.f.run(launch=lambda *a,**kw:types.SimpleNamespace(returncode=13))
        self.original()
    def test_handoff(self):
        def late_exit(t):
            self.f.tick(t)
            if self.f.waited==2:self.f.processes.add('cs2.exe')
            if self.f.waited==11:self.f.processes.remove('cs2.exe')
        self.m.wait=late_exit
        self.f.run()
        self.assertEqual(self.f.waited,14);self.original()
    def test_power_loss(self):
        self.m.install(self.f.file,self.f.tag)
        self.assertTrue(self.m.snapshot()['ours'])
        with self.assertRaises(ValueError):self.f.run()
        self.f.processes.add('cs2.exe')
        with self.assertRaises(ValueError):self.m.restore()
        self.f.processes.remove('cs2.exe')
        self.m.restore();self.m.restore();self.original()
    def test_update_during_session(self):
        def update(*a,**kw):
            self.m.target.write_bytes(b'NEW STEAM VERSION')
            return types.SimpleNamespace(returncode=0)
        with self.assertRaises(ValueError):self.f.run(launch=update)
        self.assertEqual(self.m.target.read_bytes(),b'NEW STEAM VERSION')
    def test_marker_before_copy(self):
        write_json(self.m.marker,dict(original=self.f.stock,custom=self.f.tag))
        self.m.restore();self.original()
    def test_locked_file(self):
        actual=self.m.restore
        calls=[]
        def locked():
            calls.append(1)
            if len(calls)<3:raise PermissionError('occupied')
            actual()
        self.m.restore=locked
        self.f.run();self.original()
        self.assertEqual(len(calls),3)
    def test_two_instances(self):
        with session.lock():
            with self.assertRaises(ValueError):
                with session.lock():pass
    def test_log_io_failure(self):
        def fail(*a):raise OSError('no disk space')
        try:self.f.run(info=fail)
        except OSError:pass
        self.original()
    def test_widget_channel(self):
        cfg=self.m.cs/'cfg'/presence.FILENAME
        cfg.parent.mkdir()
        state=self.m.state/'presence.json'
        ticket=uuid.uuid4().hex
        def fake_game(args,**kw):
            self.assertEqual(args[1:],['-insecure','-novid','-windowed','-noborder'])
            self.assertTrue(self.m.snapshot()['widgets'])
            text=cfg.read_text('ascii')
            port=int(re.search(r'127\.0\.0\.1:(\d+)/menu',text)[1])
            token=re.search(r'"token" "([a-f0-9]+)"',text)[1]
            def post(msg):
                conn=http.client.HTTPConnection('127.0.0.1',port=port,timeout=2)
                try:
                    conn.request('POST','/menu',json.dumps(msg))
                    return conn.getresponse().status
                finally:conn.close()
            message=dict(provider=dict(appid=730),player=dict(activity='menu',name='never logged'))
            self.assertEqual(post(message),403);self.assertFalse(state.exists())
            message['auth']=dict(token=token)
            self.assertEqual(post(message),200)
            meta=json.loads(state.read_text())
            self.assertEqual(set(meta),{'nonce','active','at'})
            self.assertTrue(meta['active']);self.assertEqual(meta['nonce'],ticket)
            self.assertEqual(post(dict(message,map=dict(name='any'))),200)
            self.assertFalse(json.loads(state.read_text())['active'])
            self.assertEqual(post(dict(message,player=dict(activity='playing'))),200)
            self.assertFalse(json.loads(state.read_text())['active'])
            return types.SimpleNamespace(returncode=0)
        self.f.run(launch=fake_game,widgets=ticket)
        self.original();self.assertFalse(cfg.exists());self.assertFalse(state.exists())
    def test_widget_only(self):
        cfg=self.m.cs/'cfg'/presence.FILENAME
        cfg.parent.mkdir()
        def fake_game(args,**kw):
            self.assertEqual(args[1:],['-insecure','-novid','-windowed','-noborder'])
            self.assertTrue(cfg.exists())
            self.assertTrue(self.m.snapshot()['widgetOnly'])
            self.assertTrue(self.m.snapshot()['original'])
            self.assertFalse(self.m.backup.exists())
            return types.SimpleNamespace(returncode=0)
        with patch.object(self.m, 'install', side_effect=AssertionError('unexpected install')), patch.object(self.m, 'replace', side_effect=AssertionError('unexpected replacement')):
            self.m.run(None,None,launch=fake_game,widget_only=True,widgets=uuid.uuid4().hex)
        self.original();self.assertFalse(cfg.exists());self.assertFalse(self.m.backup.exists())
    def test_widget_only_incomplete_request(self):
        with self.assertRaises(ValueError):self.m.run(None,None,launch=self.f.launch,widget_only=True)
        with self.assertRaises(ValueError):self.f.run(widgets=uuid.uuid4().hex,widget_only=True)
        self.assertEqual(self.f.launches,0);self.original()
    def test_widget_only_crash(self):
        cfg=self.m.cs/'cfg'/presence.FILENAME
        cfg.parent.mkdir()
        write_json(self.m.marker,dict(original=self.f.stock,custom='0'*64,widgetOnly=True))
        with presence.MenuSignal(self.m,uuid.uuid4().hex):self.assertTrue(cfg.is_file())
        self.f.processes.add('cs2.exe')
        with self.assertRaises(ValueError):self.m.restore()
        self.assertTrue(cfg.exists())
        self.f.processes.remove('cs2.exe')
        self.m.target.write_bytes(b'update after reboot')
        self.m.restore();self.assertFalse(cfg.exists())
        self.assertEqual(self.m.target.read_bytes(),b'update after reboot')
        self.assertFalse(self.m.marker.exists());self.assertFalse(self.m.backup.exists())
    def test_widget_only_blocked(self):
        self.f.processes.add('faceitservice.exe')
        with self.assertRaises(ValueError):self.m.run(None,None,launch=self.f.launch,widgets=uuid.uuid4().hex,widget_only=True)
        self.assertEqual(self.f.launches,0);self.original()
        self.assertFalse(self.m.backup.exists())
    def test_widget_no_implicit_cfg(self):
        cfg=self.m.cs/'cfg'/presence.FILENAME
        cfg.parent.mkdir()
        with patch.object(presence, 'Loopback', side_effect=AssertionError('unexpected listener')):
            self.f.run()
        self.assertFalse(cfg.exists());self.original()
    def test_widget_broken_backup(self):
        cfg=self.m.cs/'cfg'/presence.FILENAME
        cfg.parent.mkdir()
        self.m.install(self.f.file,self.f.tag)
        with presence.MenuSignal(self.m,uuid.uuid4().hex):self.assertTrue(cfg.is_file())
        self.m.backup.write_bytes(b'bad')
        with self.assertRaises(ValueError):self.m.restore()
        self.assertFalse(cfg.exists())
        self.assertTrue(self.m.marker.exists())
        self.assertEqual(sha(self.m.target),self.f.tag)
    def test_widget_conflicting_cfg(self):
        cfg=self.m.cs/'cfg'/presence.FILENAME
        cfg.parent.mkdir();cfg.write_bytes(b'other profile')
        with self.assertRaises(ValueError):self.f.run(widgets=uuid.uuid4().hex)
        self.assertEqual(cfg.read_bytes(),b'other profile')
        self.original()
    def test_widget_power_loss(self):
        cfg=self.m.cs/'cfg'/presence.FILENAME
        cfg.parent.mkdir()
        self.m.install(self.f.file,self.f.tag)
        with presence.MenuSignal(self.m,uuid.uuid4().hex):self.assertTrue(cfg.is_file())
        self.m.restore();self.assertFalse(cfg.exists());self.original()
    def test_widget_modified_by_user(self):
        cfg=self.m.cs/'cfg'/presence.FILENAME
        cfg.parent.mkdir()
        def edit(*a,**kw):
            cfg.write_bytes(b'outside edit')
            return types.SimpleNamespace(returncode=0)
        with self.assertRaises(ValueError):self.f.run(launch=edit,widgets=uuid.uuid4().hex)
        self.assertEqual(sha(self.m.target),self.f.stock)
        self.assertEqual(cfg.read_bytes(),b'outside edit')
    def test_widget_missing_activity(self):
        self.assertFalse(presence.is_menu({}))
        self.assertFalse(presence.is_menu(dict(provider=dict(appid=730),player=dict(activity='menu'),map={})))
        self.assertFalse(presence.is_menu(dict(provider=dict(appid=730),player={})))
        self.assertFalse(presence.is_menu(dict(provider=dict(appid=730),player=dict(activity='textinput'))))
        self.assertFalse(presence.is_menu(dict(provider=dict(appid=570),player=dict(activity='menu'))))
    def test_widget_failed_launch(self):
        cfg=self.m.cs/'cfg'/presence.FILENAME
        cfg.parent.mkdir()
        def fail(*a,**kw):raise OSError()
        with self.assertRaises(OSError):self.f.run(launch=fail,widgets=uuid.uuid4().hex)
        self.assertFalse(cfg.exists());self.original()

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
