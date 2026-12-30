import sys, tempfile, threading, unittest
from pathlib import Path
from urllib.request import urlopen, Request
from urllib.error import HTTPError
from urllib.parse import urlencode
import json
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'bridge'))
from server import Handler, Local, ThreadingHTTPServer, parts, parse_range
class BridgeTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        root=Path(self.tmp.name)
        (root/'video.mp4').write_bytes(b'0123456789')
        (root/'notes.txt').write_text('not a video')
        (root/'folder').mkdir()
        self.server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
        self.server.backend=Local(root)
        self.server.token='test-token-123456'
        self.thread=threading.Thread(target=self.server.serve_forever,daemon=True);self.thread.start()
        self.url=f'http://127.0.0.1:{self.server.server_port}'
    def tearDown(self):
        self.server.shutdown();self.server.server_close();self.tmp.cleanup()
    def req(self,route,path='/',token='test-token-123456',headers=None,method='GET'):
        return urlopen(Request(self.url+route+'?'+urlencode({'path':path,'token':token}),headers=headers or {},method=method),timeout=5)
    def test_listing(self):
        with self.req('/list') as r:
            data=json.load(r);self.assertEqual([x['name'] for x in data],['folder','video.mp4'])
    def test_range(self):
        with self.req('/stream','/video.mp4',headers={'Range':'bytes=2-5'}) as r:
            self.assertEqual(r.status,206);self.assertEqual(r.headers['Content-Range'],'bytes 2-5/10');self.assertEqual(r.read(),b'2345')
        with self.req('/stream','/video.mp4',headers={'Range':'bytes=-3'}) as r:self.assertEqual(r.read(),b'789')
        with self.req('/stream','/video.mp4',method='HEAD') as r:self.assertEqual(r.headers['Content-Length'],'10');self.assertEqual(r.read(),b'')
        with self.assertRaises(HTTPError) as e:self.req('/stream','/video.mp4',headers={'Range':'bytes=20-'})
        self.assertEqual(e.exception.code,416)
    def test_restrictions(self):
        with self.assertRaises(HTTPError) as e:self.req('/list',token='wrong')
        self.assertEqual(e.exception.code,401)
        with self.assertRaises(HTTPError):self.req('/list','/../')
        with self.assertRaises(HTTPError):self.req('/stream','/notes.txt')
        with self.assertRaises(ValueError):parts('/folder/../')
        self.assertEqual(parse_range('bytes=0-',10),(0,9,True))
if __name__=='__main__':unittest.main()
