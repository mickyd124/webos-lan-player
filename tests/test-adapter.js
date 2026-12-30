'use strict';
var assert=require('assert'),http=require('http'),adapter=require('../service/adapter');
var xml='<?xml version="1.0"?><MediaContainer size="3" identifier="org.videolan.vlc-ios"><!-- <Media title="fake" pathfile="http://phone.local/download/fake.mp4"/> --><Media title="Holiday%20Clip" duration="03:00" size="100 MB" pathfile="http://iphone.local:8080/download/var%2Fmobile%2Fmy%20clip.mp4"/><Media title="Audio" pathfile="http://iphone.local:8080/download/song.mp3"/><Media title="Duplicate" pathfile="http://iphone.local:8080/download/var%2Fmobile%2Fmy%20clip.mp4"/></MediaContainer>';
var records=adapter.vlcLibrary(xml,'http://192.168.1.180:8080');
assert.strictEqual(records.length,1);assert.strictEqual(records[0].name,'Holiday Clip');assert.strictEqual(records[0].url,'http://192.168.1.180:8080/download/var%2Fmobile%2Fmy%20clip.mp4');
assert.throws(function(){adapter.vlcLibrary('<html>login</html>','http://localhost');});
assert.throws(function(){adapter.safePath('/../secret');});
var authed=false, attempts=0;
var server=http.createServer(function(req,res){
  if(req.url==='/public/auth.html?code=1234'){attempts++;authed=true;res.end(JSON.stringify({result:'ok'}));}
  else if(req.url==='/libMediaVLC.xml'){if(!authed){res.statusCode=401;res.end('PIN');}else{res.setHeader('Content-Type','application/xml');res.end(xml);}}
  else if(req.url.indexOf('/list?')===0){res.end(JSON.stringify([{name:'Folder',isDirectory:true},{name:'movie.mkv',size:1234},{name:'notes.txt'}]));}
  else {res.statusCode=404;res.end();}
});
server.listen(0,'127.0.0.1',function(){
  var base='http://127.0.0.1:'+server.address().port;
  adapter.list({kind:'vlc',base:base,path:'/'},function(e){assert(e);assert.strictEqual(attempts,0);
    adapter.list({kind:'vlc',base:base,path:'/',pin:'1234'},function(e,items){assert.ifError(e);assert.strictEqual(items.length,1);assert.strictEqual(attempts,1);
      adapter.list({kind:'bridge',base:base,path:'/',token:'testtoken'},function(e,items){assert.ifError(e);assert.strictEqual(items.length,2);assert(items[0].folder);assert.strictEqual(items[1].url,base+'/stream?path=%2Fmovie.mkv&token=testtoken');server.close();console.log('PASS: VLC XML, PIN challenge, filtering, duplicate removal, SMB listing, safe paths');});
    });
  });
});
