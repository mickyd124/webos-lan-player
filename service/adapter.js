'use strict';
var http=require('http'), https=require('https'), URL=require('url');
var video=/\.(mp4|m4v|mkv|mov|avi|webm|ts|m2ts|mpg|mpeg|wmv|flv|3gp|ogv|vob|asf|mxf|m3u8)$/i;
function origin(s){
  var u=URL.parse(String(s||''));
  if(!/^https?:$/.test(u.protocol||'')||!u.hostname||u.auth||u.query||u.hash||(u.pathname&&u.pathname!=='/'))
    throw Error('Enter the HTTP address shown by the sharing server, including its port.');
  return u.protocol+'//'+u.host;
}
function safePath(p){
  var x=String(p||'/').replace(/^\/+|\/+$/g,'');
  if(/(^|\/)\.\.?($|\/)|[\\\x00-\x1f]/.test(x))throw Error('Invalid folder path');
  return '/'+x;
}
function query(s,p){return s+'?path='+encodeURIComponent(p);}
function getText(url,cb){
  var done=false;function finish(e,v){if(!done){done=true;cb(e,v);}}
  var mod=url.indexOf('https:')===0?https:http;
  var opts=URL.parse(url);opts.headers={Accept:'application/xml,application/json,text/plain'};
  var req=mod.get(opts,function(res){
    if(res.statusCode!==200){res.resume();var e=Error('HTTP '+res.statusCode);e.status=res.statusCode;return finish(e);}
    var len=0, parts=[];res.on('data',function(c){len+=c.length;if(len>12*1024*1024){req.destroy();finish(Error('Directory too large'));}else parts.push(c);});
    res.on('end',function(){finish(null,Buffer.concat(parts).toString('utf8'));});
    res.on('error',finish);
  });
  req.setTimeout(6500,function(){req.destroy();finish(Error('Connection timed out'));});req.on('error',finish);
}
function getJSON(url,cb){getText(url,function(e,v){if(e)return cb(e);try{v=JSON.parse(v);}catch(err){return cb(Error('Server did not return a media list'));}cb(null,v);});}
function unescapeXML(v){return String(v||'').replace(/&(amp|lt|gt|quot|apos|#39);/g,function(_,k){return {amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",'#39':"'"}[k];});}
function decode(v){try{return decodeURIComponent(v);}catch(e){return v;}}
function vlcLibrary(xml,base){
  if(!/<MediaContainer(?:\s|>)/.test(xml)||!/<\/MediaContainer>/.test(xml))throw Error('VLC did not return its media library');
  var out=[],seen={};xml=xml.replace(/<!--[\s\S]*?-->/g,'');
  xml.replace(/<Media\s+([^>]*?)\/?\s*>/g,function(_,attrs){
    var a={};attrs.replace(/([A-Za-z][A-Za-z0-9]*)="([^"]*)"/g,function(m,k,v){a[k]=unescapeXML(v);return m;});
    if(!a.pathfile)return _;
    var u=URL.parse(a.pathfile);
    // The XML may advertise an iPhone .local address. Reuse the user's connected origin,
    // but only use the actual download route that VLC advertised for this media.
    if(!/^https?:$/.test(u.protocol||'')||u.auth||!/^\/download\//.test(u.pathname||'')||u.search||u.hash)return _;
    var name=decode(u.pathname.split('/').pop());
    if(name.indexOf('/')>=0)name=name.split('/').pop();
    if(!video.test(name))return _;
    var href=base+u.pathname;
    if(seen[href])return _;seen[href]=true;
    var label=decode(a.title)||name;
    out.push({name:label,path:'/'+name,folder:false,url:href,size:a.size||null,duration:a.duration||null});
    return _;
  });
  return out.sort(function(a,b){return a.name.localeCompare(b.name);});
}
function sameOrigin(base,link){
  var u=URL.resolve(base+'/',link), p=URL.parse(u);
  if(p.protocol+'//'+p.host!==base||p.auth||!/^https?:$/.test(p.protocol))return null;
  return u;
}
function normalise(data,base,path,kind,token,mode){
  var arr=Array.isArray(data)?data:data&&(data.files||data.items||data.entries||data.media||data.videos||data.fileList);
  if(!Array.isArray(arr))throw Error('Unrecognized directory response');
  return arr.map(function(raw){
    var o=typeof raw==='string'?{name:raw}:raw;
    if(!o||typeof o!=='object')return null;
    var n=String(o.name||o.filename||o.fileName||o.title||'').trim();
    if(!n||n==='.'||n==='..'||/[\/\\\x00-\x1f]/.test(n))return null;
    var folder=o.isDirectory===true||o.directory===true||o.isFolder===true||o.type==='directory'||o.type==='folder'||o.type==='dir'||/\/$/.test(o.path||'');
    var p=safePath(path.replace(/\/$/,'')+'/'+n);
    if(folder)return {name:n,path:p,folder:true};
    if(!video.test(n))return null;
    var link=o.url||o.downloadURL||o.downloadUrl||o.href||o.download;
    var url;
    if(kind==='bridge')url=base+query('/stream',p)+'&token='+encodeURIComponent(token);
    else if(typeof link==='string'&&link)url=sameOrigin(base,link);
    else if(mode==='gcd')url=base+query('/download',p);
    else if(mode==='legacy'&&typeof o.path==='string'&&o.path.indexOf('/download/')===0)url=sameOrigin(base,o.path);
    else if(mode==='legacy')url=base+'/download/'+encodeURIComponent(n);
    if(!url)return null;
    return {name:n,path:p,folder:false,url:url,size:o.size||o.fileSize||null};
  }).filter(Boolean).sort(function(a,b){return Number(b.folder)-Number(a.folder)||a.name.localeCompare(b.name);});
}
function list(params,cb){
  var base,path,kind=params.kind,token=String(params.token||'');
  try{base=origin(params.base);path=safePath(params.path);if(kind!=='vlc'&&kind!=='bridge')throw Error('Unknown connection type');if(kind==='bridge'&&!token)throw Error('Enter bridge access token');}catch(e){return cb(e);}
  if(kind==='vlc'){
    function fetchLibrary(allowAuth){
      getText(base+'/libMediaVLC.xml',function(e,body){
        if(e&&e.status===401){
          if(!allowAuth||!params.pin)return cb(Error('VLC requires its passcode. Edit this connection and enter the correct VLC PIN.'));
          if(!/^\d{4,12}$/.test(String(params.pin)))return cb(Error('Enter the VLC numeric passcode.'));
          return getJSON(base+'/public/auth.html?code='+encodeURIComponent(params.pin),function(err,result){
            if(err||!result||result.result!=='ok')return cb(Error('VLC authentication failed. Verify the PIN; do not repeatedly retry.'));
            fetchLibrary(false);
          });
        }
        if(e)return cb(Error('Unable to read VLC: '+e.message+'. Keep Sharing via Wi-Fi enabled.'));
        var list;try{list=vlcLibrary(body,base);}catch(err){return cb(err);}
        cb(null,list);
      });
    }
    return fetchLibrary(true);
  }
  getJSON(base+query('/list',path)+'&token='+encodeURIComponent(token),function(e,data){
    if(e)return cb(Error('Unable to read bridge: '+e.message));
    var items;try{items=normalise(data,base,path,kind,token,'bridge');}catch(err){return cb(err);}
    cb(null,items);
  });
}

module.exports={list:list,normalise:normalise,origin:origin,safePath:safePath,vlcLibrary:vlcLibrary};
