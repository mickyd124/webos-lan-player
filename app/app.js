(function(){
'use strict';
var $=function(id){return document.getElementById(id);};
var sources=[],selected=null,items=[],path='/',editing=null,seq=0,activeBridge=null,priorFocus=null,pins={};
try{sources=JSON.parse(localStorage.getItem('lan-sources')||'[]');if(!Array.isArray(sources))sources=[];}catch(e){sources=[];}
function persist(){try{localStorage.setItem('lan-sources',JSON.stringify(sources));}catch(e){$('message').textContent='Could not save connections on this TV.';}}
function el(tag,cls,txt){var n=document.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=txt;return n;}
function status(s){$('message').textContent=s;}
function beforeChange(){seq++;items=[];renderFiles();}
function renderSources(){
  var box=$('sources');box.textContent='';
  sources.forEach(function(s){
    var card=el('div','source'+(selected&&selected.id===s.id?' selected':''));
    var b=el('button','',s.name);b.onclick=function(){connect(s);};card.appendChild(b);
    card.appendChild(el('small','',s.kind==='vlc'?'VLC Wi-Fi · '+s.base:'SMB bridge · '+s.base));
    var edit=el('button','mini','Edit');edit.onclick=function(){openEditor(s);};
    var remove=el('button','mini','Remove');remove.onclick=function(){
      if(!confirm('Remove '+s.name+'?'))return;
      sources=sources.filter(function(x){return x.id!==s.id;});if(selected&&selected.id===s.id){selected=null;beforeChange();$('heading').textContent='Your videos';$('connection').textContent='Not connected';$('breadcrumb').textContent='NETWORK LIBRARY';status('Add or select a connection.');$('up').disabled=$('refresh').disabled=true;}
      persist();renderSources();$('add').focus();
    };card.appendChild(edit);card.appendChild(remove);box.appendChild(card);
  });
}
function request(p,cb){
  if(window.PalmServiceBridge){
    try{var b=new PalmServiceBridge();activeBridge=b;b.onservicecallback=function(response){try{var a=JSON.parse(response);cb(a.returnValue===false?Error(a.errorText||'Service error'):null,a.items);}catch(e){cb(e);}};b.call('luna://com.mickyd124.lanplayer.service/list',JSON.stringify(p));return;}catch(e){cb(e);return;}
  }
  if(p.kind!=='bridge'){cb(Error('Direct VLC needs the installed webOS JavaScript service.'));return;}
  var x=new XMLHttpRequest();x.open('GET',p.base+'/list?path='+encodeURIComponent(p.path)+'&token='+encodeURIComponent(p.token));x.timeout=9000;
  x.onload=function(){try{if(x.status!==200)throw Error('HTTP '+x.status);var arr=JSON.parse(x.responseText);cb(null,arr.map(function(i){i.url=p.base+'/stream?path='+encodeURIComponent(i.path)+'&token='+encodeURIComponent(p.token);return i;}));}catch(e){cb(e);}};x.onerror=x.ontimeout=function(){cb(Error('Cannot reach bridge'));};x.send();
}
function connect(s){selected=s;path='/';$('search').value='';renderSources();load();}
function load(){
  if(!selected)return;
  var id=++seq;items=[];renderFiles();$('heading').textContent=selected.name;$('connection').textContent='Connecting…';$('breadcrumb').textContent=path;$('up').disabled=path==='/';$('refresh').disabled=false;
  status('Loading videos…');request({kind:selected.kind,base:selected.base,path:path,token:selected.token||'',pin:pins[selected.id]||''},function(err,result){if(id!==seq)return;if(err){$('connection').textContent='Offline';status(err.message);return;}if(!Array.isArray(result)){status('Invalid directory response.');return;}items=result;$('connection').textContent='Connected';renderFiles();});
}
function renderFiles(){
  var list=$('files');list.textContent='';var q=$('search').value.toLowerCase(), found=items.filter(function(i){return i.name.toLowerCase().indexOf(q)>=0;});
  if(selected&&$('connection').textContent==='Connected')status(found.length?found.length+' item'+(found.length===1?'':'s'):'No videos or folders found.');
  found.forEach(function(i){
    var b=el('button','tile'+(i.folder?' folder':''));b.appendChild(el('span','thumb',i.folder?'▰':'▶'));b.appendChild(el('span','filename',i.name));
    b.onclick=function(){if(i.folder){path=i.path;$('search').value='';load();}else play(i);};list.appendChild(b);
  });
}
function openEditor(s){editing=s;$('formTitle').textContent=s?'Edit connection':'Add connection';$('name').value=s?s.name:'';$('kind').value=s?s.kind:'vlc';$('base').value=s?s.base:'';$('token').value=s?s.token||'':'';$('pin').value=s?pins[s.id]||'':'';updateKind();priorFocus=document.activeElement;$('editor').hidden=false;$('name').focus();}
function closeEditor(){$('editor').hidden=true;if(priorFocus&&document.contains(priorFocus))priorFocus.focus();else $('add').focus();}
function updateKind(){var bridge=$('kind').value==='bridge';$('tokenLabel').hidden=!bridge;$('pinLabel').hidden=bridge;$('token').required=bridge;$('help').textContent=bridge?'Start the included bridge on your PC or NAS and enter its HTTP address and token.':'Turn on Sharing via Wi-Fi in VLC and enter its displayed address.';}
$('add').onclick=function(){openEditor(null);};$('cancel').onclick=closeEditor;$('kind').onchange=updateKind;
$('form').onsubmit=function(e){e.preventDefault();var base=$('base').value.trim();if(!/^https?:\/\//i.test(base))base='http://'+base;base=base.replace(/\/$/,'');if(!/^https?:\/\/[^\s\/@?#]+(?::\d+)?$/i.test(base)){ $('help').textContent='Enter the server HTTP address and port only.';return;}var s={id:editing?editing.id:String(Date.now()),name:$('name').value.trim(),kind:$('kind').value,base:base,token:$('kind').value==='bridge'?$('token').value.trim():''};if(editing)sources=sources.map(function(x){return x.id===editing.id?s:x;});else sources.push(s);if(s.kind==='vlc')pins[s.id]=$('pin').value.trim();else delete pins[s.id];persist();closeEditor();connect(s);$('refresh').focus();};
$('up').onclick=function(){path=path.replace(/\/[^/]+\/?$/,'')||'/';load();};$('refresh').onclick=load;$('search').oninput=renderFiles;
var video=$('video');
function play(i){priorFocus=document.activeElement;$('playTitle').textContent=i.name;$('playError').textContent='';$('player').hidden=false;video.src=i.url;video.load();try{var p=video.play();if(p&&p.catch)p.catch(function(){$('playState').textContent='Press Play to start';});}catch(e){}$('closePlayer').focus();}
function stop(){video.pause();video.removeAttribute('src');video.load();$('player').hidden=true;$('playState').textContent='';if(priorFocus&&document.contains(priorFocus))priorFocus.focus();}
$('closePlayer').onclick=stop;$('toggle').onclick=function(){if(video.paused){var p=video.play();if(p&&p.catch)p.catch(function(){});}else video.pause();};
function seek(delta){try{video.currentTime=Math.max(0,Math.min(isFinite(video.duration)?video.duration:Infinity,video.currentTime+delta));}catch(e){}}
$('rewind').onclick=function(){seek(-10);};$('forward').onclick=function(){seek(10);};video.onwaiting=function(){$('playState').textContent='Buffering…';};video.onplaying=function(){$('playState').textContent='Playing';};video.onpause=function(){$('playState').textContent='Paused';};video.onerror=function(){if(!$('player').hidden&&video.getAttribute('src'))$('playError').textContent='Cannot play this stream. Verify sharing is active and try an MP4 (H.264 / AAC). TV codec support and seeking vary.';};
function spatial(key){var cur=document.activeElement;if(!cur||cur.tagName==='INPUT'||cur.tagName==='SELECT'||cur===video)return;var r=cur.getBoundingClientRect(),x=(r.left+r.right)/2,y=(r.top+r.bottom)/2,best=null,bestScore=Infinity;var sel=!$('editor').hidden?'#editor button,#editor input,#editor select':!$('player').hidden?'#player button,#video':'button,input,select';Array.prototype.forEach.call(document.querySelectorAll(sel),function(n){if(n===cur||n.disabled||!n.offsetWidth||!n.offsetHeight)return;var a=n.getBoundingClientRect(),dx=(a.left+a.right)/2-x,dy=(a.top+a.bottom)/2-y;var along=key===37?-dx:key===39?dx:key===38?-dy:dy,across=(key===37||key===39)?Math.abs(dy):Math.abs(dx);if(along>4){var score=along+2.8*across;if(score<bestScore){best=n;bestScore=score;}}});if(best)best.focus();}
document.addEventListener('keydown',function(e){var k=e.keyCode;if(k===461||k===27||k===10009){if(!$('player').hidden){e.preventDefault();stop();}else if(!$('editor').hidden){e.preventDefault();closeEditor();}else if(selected&&path!=='/'){e.preventDefault();$('up').click();}return;}if(k>=37&&k<=40&&document.activeElement.tagName!=='INPUT'&&document.activeElement.tagName!=='SELECT'&&document.activeElement!==video){e.preventDefault();spatial(k);}if(!$('player').hidden){if(k===415){e.preventDefault();$('toggle').click();}if(k===19){e.preventDefault();video.pause();}if(k===412){seek(-10);e.preventDefault();}if(k===417){seek(10);e.preventDefault();}}});
renderSources();$('add').focus();if(sources.length===1)connect(sources[0]);
}());
