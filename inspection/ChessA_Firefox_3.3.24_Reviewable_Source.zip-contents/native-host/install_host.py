"""Install / check the Firefox Native Messaging helper in a stable per-user path."""
import json
import os
import pathlib
import shutil
import sys

NAME = 'chesspro_uci_bridge'
ADDON = 'chess-pro-firefox-rebuild@local.invalid'
REG_KEY = 'Software\\Mozilla\\NativeMessagingHosts\\' + NAME

def folder():
    return pathlib.Path(os.environ.get('LOCALAPPDATA',str(pathlib.Path.home()/'AppData'/'Local'))) / 'ChessProFirefox' / 'NativeHost'

def create_manifest(directory, python_executable):
    launcher = directory / 'host_launcher.bat'
    # The launcher must not write diagnostics to stdout: it is a binary messaging pipe.
    launcher.write_bytes(('@echo off\r\n"' + str(python_executable) + '" -u "' + str(directory / 'bridge.py') + '"\r\n').encode('utf-8'))
    manifest = directory / (NAME + '.json')
    manifest.write_text(json.dumps({'name': NAME,
        'description': 'Run a selected local UCI chess engine for ChessA Firefox',
        'path': str(launcher), 'type': 'stdio',
        'allowed_extensions': [ADDON]}, indent=2), encoding='utf-8')
    return manifest

def check():
    if os.name != 'nt': raise RuntimeError('This check runs on Windows.')
    import winreg
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, REG_KEY) as key:
            manifest_path = pathlib.Path(winreg.QueryValueEx(key, '')[0])
    except FileNotFoundError as exc:
        raise RuntimeError('Native host is not registered for this Windows user. Run INSTALL_WINDOWS.bat.') from exc
    if not manifest_path.is_file():
        raise RuntimeError('Registered host manifest does not exist: ' + str(manifest_path))
    obj=json.loads(manifest_path.read_text(encoding='utf-8'))
    if obj.get('name') != NAME or ADDON not in obj.get('allowed_extensions',[]):
        raise RuntimeError('Native manifest has a wrong name or Firefox extension ID.')
    launcher=pathlib.Path(obj['path'])
    if not launcher.is_file(): raise RuntimeError('Launcher was moved or deleted: '+str(launcher))
    if not (launcher.parent/'bridge.py').is_file():
        raise RuntimeError('bridge.py was moved or deleted.')
    print('OK — Native host registration: '+str(manifest_path))
    print('OK — Host launcher: '+str(launcher))
    print('Firefox extension ID: '+ADDON)
    print('Now press Test helper in the extension popup. That test confirms Firefox can launch the helper.')
    return manifest_path

def install():
    if os.name != 'nt': raise RuntimeError('This installer runs on Windows.')
    import winreg
    src=pathlib.Path(__file__).resolve().parent
    dst=folder()
    dst.mkdir(parents=True,exist_ok=True)
    # The ZIP can be moved or deleted after installation.
    if (src/'bridge.py').resolve() != (dst/'bridge.py').resolve():
        shutil.copy2(src/'bridge.py',dst/'bridge.py')
    manifest=create_manifest(dst,pathlib.Path(sys.executable).resolve())
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER,REG_KEY) as key:
        winreg.SetValueEx(key,'',0,winreg.REG_SZ,str(manifest))
    print('Installed per-user Firefox native helper in: '+str(dst))
    return check()

if __name__ == '__main__':
    try:
        check() if '--check' in sys.argv else install()
    except Exception as exc:
        print('Native helper error:',exc,file=sys.stderr)
        sys.exit(1)
