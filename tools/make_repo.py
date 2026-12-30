#!/usr/bin/env python3
"""Generate the Homebrew catalog and standalone manifest for a GitHub repository."""
import argparse,hashlib,json,shutil
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
p=argparse.ArgumentParser();p.add_argument('--repository',default='mickyd124/webos-lan-player');p.add_argument('--branch',default='main');p.add_argument('--ipk',required=True,type=Path);a=p.parse_args()
info=json.loads((ROOT/'app/appinfo.json').read_text());appid=info['id'];name=f"{appid}_{info['version']}_all.ipk"
dist=ROOT/'dist';dist.mkdir(exist_ok=True);dest=dist/name;shutil.copyfile(a.ipk,dest)
base=f'https://raw.githubusercontent.com/{a.repository}/{a.branch}'
icon=base+'/app/largeIcon.png'
manifest={'id':appid,'version':info['version'],'type':'web','title':info['title'],'appDescription':'Browse and play videos shared by VLC on iOS or a local SMB/NAS bridge.','iconUri':icon,'sourceUrl':f'https://github.com/{a.repository}','rootRequired':False,'ipkUrl':base+'/dist/'+name,'ipkHash':{'sha256':hashlib.sha256(dest.read_bytes()).hexdigest()},'ipkSize':dest.stat().st_size}
mp=dist/(appid+'.manifest.json')
mp.write_text(json.dumps(manifest,indent=2)+'\n')
catalog={'paging':{'page':1,'count':1,'maxPage':1,'itemsTotal':1},'packages':[{'id':appid,'title':info['title'],'iconUri':icon,'manifest':manifest}]}
for file in ('repo.json','apps.json'):(ROOT/file).write_text(json.dumps(catalog,indent=2)+'\n')
print(f'Created {dest.name}, repo.json and apps.json; SHA256 {manifest["ipkHash"]["sha256"]}')
