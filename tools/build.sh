#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
repo=${1:-mickyd124/webos-lan-player}
mkdir -p build
ares-package app service -o build
ipk=$(python3 -c 'import json;a=json.load(open("app/appinfo.json"));print("build/"+a["id"]+"_"+a["version"]+"_all.ipk")')
python3 tools/make_repo.py --repository "$repo" --ipk "$ipk"
