"""Fetch pinned engine sources into an isolated work tree. Build three variants per release."""
from pathlib import Path
import os
import subprocess
import sys
import shutil
import hashlib
import json
import tempfile
import platform

BASE = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(BASE / 'native'))
from cheese_players import PROFILES

PINS = {
    "stockfish": "edb0d9db6731067ec50ce619ff372b463bc4dd5d",
    "rodent": "b53ffaf670590932957cb63b7b6d871f6f33b7d8",
    "patricia": "fff43612c6dcb824fc805cdd08c3db4c328a3627",
    "zahak": "72ff8066e2d8348d8d3847fab62c4a6b8344240d",
    "reckless": "0e92358f5acd66e5ac77b1bf558202e47c515435"
}
WORK = BASE / 'work'
WINDOWS = os.name == 'nt'
SUFFIX = '.exe' if WINDOWS else ''
JOBS = str(max(1, min(6, (os.cpu_count() or 2) - 1)))
VARIANTS = {'stockfish': ['sse41','avx2','bmi2'],
            'patricia': ['v2','v3','v3-lto'],
            'reckless': ['x86-64','x86-64-v2','x86-64-v3'],
            'rodent': ['v1','v2','v3'], 'zahak': ['v1','v2','v3']}

def run(cwd, args, **extra):
    print(cwd, *args, flush=True)
    subprocess.run(args,cwd=cwd,check=True,env={**os.environ,**extra},timeout=1200)

def source(key):
    path = WORK / 'source' / key
    path.parent.mkdir(parents=True,exist_ok=True)
    repo, tag = PROFILES[key][4:6]
    if not path.exists():
        run(path.parent,['git','clone','--depth','1','--branch',tag,
                        'https://github.com/'+repo+'.git',key])
    sha = subprocess.check_output(['git','rev-parse','HEAD'],cwd=path,text=True).strip()
    if sha != PINS[key]:
        raise RuntimeError('Unexpected commit for '+key+' '+sha)
    return path

def compile_one(key, variant, dest):
    path = source(key)
    exe = dest / (key+SUFFIX)
    dest.mkdir(exist_ok=True,parents=True)
    if key == 'stockfish':
        arch = {'sse41':'x86-64-sse41-popcnt','avx2':'x86-64-avx2','bmi2':'x86-64-bmi2'}[variant]
        directory = path / 'src'
        make = ['make','COMP='+('mingw' if WINDOWS else 'gcc'),'ARCH='+arch]
        run(directory,make+['clean'])
        run(directory,make+['-j'+JOBS,'build'])
        shutil.copy2(directory/('stockfish'+SUFFIX),exe)
    elif key == 'patricia':
        flags = ['-std=c++20','-O3','-ffast-math','-march=x86-64-'+variant[:2],'-pthread']
        if WINDOWS:
            flags += ['-static']
        if variant.endswith('lto'):
            flags += ['-flto']
        run(path/'engine',['g++',*flags,'src/patricia.cpp','src/fathom/src/tbprobe.c','-o',str(exe)])
    elif key == 'reckless':
        flags = '-C target-cpu='+variant
        run(path,['cargo','build','--release','--no-default-features','--locked'],RUSTFLAGS=flags)
        shutil.copy2(path/'target'/'release'/('reckless'+SUFFIX),exe)
    else:
        env = {'GOARCH':'amd64','GOAMD64':variant}
        if key == 'zahak':
            env['CGO_ENABLED']='0'
            run(path,['go','run','-ldflags','-X main.netPath=default.nn -X main.Version=10.0','netgen/nn.go'],**env)
            run(path,['go','build','-o',str(exe),'./zahak'],**env)
        else:
            run(path,['go','build','-ldflags=-s -w','-o',str(exe),'.'],**env)
            for name in ('nets','books','personalities'):
                if (path/name).is_dir():
                    shutil.copytree(path/name,dest/name,dirs_exist_ok=True)
    return exe

def build(key):
    out = WORK / 'builds' / key
    log = {}
    for variant in VARIANTS[key]:
        try:
            path = compile_one(key,variant,out/variant)
            log[variant] = {'sha256':hashlib.sha256(path.read_bytes()).hexdigest(),'bytes':path.stat().st_size}
        except Exception as e:
            log[variant] = {'error':str(e)}
            print(key,variant,'failed:',e,flush=True)
    report = WORK / 'reports'
    report.mkdir(exist_ok=True,parents=True)
    (report/(key+'-builds.json')).write_text(json.dumps({'commit':PINS[key],'os':platform.platform(),'builds':log},indent=2))
    if any('error' in item for item in log.values()):
        raise RuntimeError('One or more builds failed for '+key)

if __name__ == '__main__':
    failed = []
    for key in sys.argv[1:] or VARIANTS:
        try: build(key)
        except Exception as exc:
            print(exc)
            failed.append(key)
    if failed:
        raise SystemExit('Build failures: '+', '.join(failed))
