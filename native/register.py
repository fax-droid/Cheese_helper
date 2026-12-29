"""Register the local Firefox companion in this Windows user's profile only."""
import os
import sys
import json
from pathlib import Path
import winreg

base = Path(__file__).resolve().parent
key = r'Software\Mozilla\NativeMessagingHosts\local.lichess_engine_bot'
manifest = base / 'local.lichess_engine_bot.json'
backup = base / 'previous-registration.json'

def current():
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, key) as handle:
            return winreg.QueryValueEx(handle, '')[0]
    except FileNotFoundError:
        return None

def register(value):
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, key) as handle:
        if value is None:
            winreg.DeleteValue(handle, '')
        else:
            winreg.SetValueEx(handle, '', 0, winreg.REG_SZ, value)

if '--undo' in sys.argv:
    if current() == str(manifest) and backup.is_file():
        register(json.loads(backup.read_text(encoding='utf-8')))
        print('Previous Firefox native host registration restored.')
    else:
        print('No matching registration to restore.')
    raise SystemExit

import chess
import chess.engine
import host
previous = current()
if previous != str(manifest):
    backup.write_text(json.dumps(previous), encoding='utf-8')
launcher = base / 'run_cheese.bat'
exe = str(Path(sys.executable).absolute()).replace('%', '%%')
launcher.write_text('@echo off\nsetlocal DisableDelayedExpansion\n"' + exe +
                    '" -u "%~dp0host.py"\n', encoding='mbcs')
manifest.write_text(json.dumps(dict(name='local.lichess_engine_bot',
    description='Cheese local UCI companion', path=str(launcher), type='stdio',
    allowed_extensions=['lichess-engine-companion@local.example']), indent=2), encoding='utf-8')
register(str(manifest))
assert current() == str(manifest)
print('Cheese is registered. Keep this folder in place. Restart Firefox.')
