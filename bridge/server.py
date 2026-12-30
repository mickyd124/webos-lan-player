#!/usr/bin/env python3
"""Read-only, token-protected SMB2/3 (or local directory) to HTTP video bridge."""
import argparse, getpass, hmac, json, mimetypes, os, re, secrets
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit, parse_qs
from stat import S_ISDIR, S_ISREG
VIDEO=re.compile(r'\.(mp4|m4v|mkv|mov|avi|webm|ts|m2ts|mpg|mpeg|wmv|flv|3gp|ogv|vob|asf|mxf)$',re.I)
TYPE={'.mkv':'video/x-matroska','.mp4':'video/mp4','.m4v':'video/mp4','.mov':'video/quicktime','.ts':'video/mp2t','.m2ts':'video/mp2t','.avi':'video/x-msvideo'}
def parts(path):
    if '\\' in path or '\x00' in path or ':' in path:
        raise ValueError('Invalid path')
    p=path.strip('/').split('/') if path.strip('/') else []
    if any(x in ('','.','..') or any(ord(c)<32 for c in x) for x in p):
        raise ValueError('Invalid path')
    return p
def parse_range(header,size):
    if not header:return 0,size-1,False
    m=re.fullmatch(r'bytes=(\d*)-(\d*)',header)
    if not m or not size or not (m[1] or m[2]):raise ValueError('Invalid range')
    if not m[1]:
        n=int(m[2])
        if n<=0:raise ValueError('Invalid range')
        return max(0,size-n),size-1,True
    start=int(m[1]);end=min(int(m[2]),size-1) if m[2] else size-1
    if start>=size or end<start:raise ValueError('Invalid range')
    return start,end,True
class Local:
    def __init__(self,root):self.root=Path(root).resolve(strict=True)
    def resolve(self,p):
        q=self.root.joinpath(*parts(p)).resolve(strict=True)
        q.relative_to(self.root)
        return q
    def list(self,p):
        for q in self.resolve(p).iterdir():
            if q.is_symlink():continue
            s=q.stat()
            if q.is_dir() or q.is_file():yield q.name,S_ISDIR(s.st_mode),s.st_size
    def stat(self,p):return self.resolve(p).stat()
    def open(self,p):return self.resolve(p).open('rb')
class SMB:
    def __init__(self,uri,user,password):
        import smbclient
        u=urlsplit(uri)
        root=parts(u.path)
        if u.scheme!='smb' or not u.hostname or u.username or u.password or u.query or u.fragment or not root:
            raise ValueError('Use smb://server/share[/folder]')
        self.smb=smbclient
        smbclient.register_session(u.hostname,username=user or None,password=password or None,port=u.port or 445,connection_timeout=12)
        self.root='\\\\'+u.hostname+'\\'+'\\'.join(root)
        self.port=u.port or 445
    def resolve(self,p):return self.root+('\\'+'\\'.join(parts(p)) if parts(p) else '')
    def list(self,p):
        for q in self.smb.scandir(self.resolve(p),port=self.port):
            if q.is_symlink():continue
            s=q.stat(follow_symlinks=False)
            if q.is_dir(follow_symlinks=False) or q.is_file(follow_symlinks=False):yield q.name,S_ISDIR(s.st_mode),s.st_size
    def stat(self,p):return self.smb.stat(self.resolve(p),port=self.port,follow_symlinks=False)
    def open(self,p):return self.smb.open_file(self.resolve(p),mode='rb',port=self.port)
class Handler(BaseHTTPRequestHandler):
    protocol_version='HTTP/1.1'
    def log_message(self,*args):pass # Never log token or file names
    def common(self,status,typ,length):
        self.send_response(status);self.send_header('Content-Type',typ);self.send_header('Content-Length',str(length))
        self.send_header('Cache-Control','no-store');self.send_header('Access-Control-Allow-Origin','*')
        self.send_header('X-Content-Type-Options','nosniff')
    def json(self,status,data,head=False):
        b=json.dumps(data,ensure_ascii=False).encode();self.common(status,'application/json; charset=utf-8',len(b));self.end_headers()
        if not head:self.wfile.write(b)
    def do_GET(self):self.handle_request(False)
    def do_HEAD(self):self.handle_request(True)
    def handle_request(self,head):
        self.connection.settimeout(35)
        u=urlsplit(self.path);q=parse_qs(u.query)
        token=q.get('token',[''])[0]
        if not hmac.compare_digest(token,self.server.token):return self.json(401,{'error':'Invalid token'},head)
        p=q.get('path',['/'])[0]; backend=self.server.backend
        try:
            parts(p)
            if u.path=='/list':
                data=[]
                for name,folder,size in backend.list(p):
                    if name.startswith('.') or not (folder or VIDEO.search(name)):continue
                    child=p.rstrip('/')+'/'+name
                    data.append({'name':name,'path':child,'folder':folder,'isDirectory':folder,'size':size if not folder else None})
                return self.json(200,sorted(data,key=lambda x:(not x['folder'],x['name'].casefold())),head)
            if u.path!='/stream' or not VIDEO.search(p):return self.json(404,{'error':'Not found'},head)
            st=backend.stat(p)
            if not S_ISREG(st.st_mode):return self.json(404,{'error':'Not a regular file'},head)
            size=st.st_size
            try:start,end,partial=parse_range(self.headers.get('Range'),size)
            except ValueError:
                self.common(416,'text/plain',0);self.send_header('Content-Range',f'bytes */{size}');self.end_headers();return
            count=max(0,end-start+1)
            typ=TYPE.get(Path(p).suffix.lower(),mimetypes.guess_type(p)[0] or 'application/octet-stream')
            with backend.open(p) as f:
                if count:f.seek(start)
                self.common(206 if partial else 200,typ,count)
                self.send_header('Accept-Ranges','bytes')
                if partial:self.send_header('Content-Range',f'bytes {start}-{end}/{size}')
                self.end_headers()
                if head:return
                try:
                    while count:
                        b=f.read(min(256*1024,count))
                        if not b:break
                        self.wfile.write(b);count-=len(b)
                    if count:self.close_connection=True
                except (OSError,BrokenPipeError,ConnectionResetError):self.close_connection=True
        except (BrokenPipeError,ConnectionResetError,TimeoutError):self.close_connection=True
        except Exception:
            try:self.json(400,{'error':'Cannot read share or invalid path'},head)
            except OSError:self.close_connection=True
def main():
    p=argparse.ArgumentParser(description=__doc__);g=p.add_mutually_exclusive_group(required=True);g.add_argument('--smb');g.add_argument('--local')
    p.add_argument('--user',default='');p.add_argument('--bind',default='127.0.0.1');p.add_argument('--port',type=int,default=8765);p.add_argument('--token',default=os.getenv('LANPLAYER_TOKEN'))
    a=p.parse_args();token=a.token or secrets.token_urlsafe(24)
    if len(token)<16:p.error('Token must contain at least 16 characters')
    password=os.getenv('SMB_PASSWORD')
    if a.smb and password is None and a.user:password=getpass.getpass('SMB password: ')
    backend=SMB(a.smb,a.user,password) if a.smb else Local(a.local)
    server=ThreadingHTTPServer((a.bind,a.port),Handler);server.token=token;server.backend=backend
    print(f'Listening on {a.bind}:{a.port}\nBridge token: {token}\nUse only on a trusted LAN. Do not forward this port.',flush=True)
    try:server.serve_forever()
    except KeyboardInterrupt:pass
    finally:server.server_close()
if __name__=='__main__':main()
