"""Locate ChessA extension roots without extracting any supplied archive to disk."""
import hashlib
import io
import json
from pathlib import Path
import stat
import zipfile

def discover(path):
    """Yield (source label, mapping of extension-relative POSIX paths to bytes)."""
    source = Path(path)
    budget = 384 * 1024**2
    count = 0
    seen = set()
    seen_archives = set()
    skip_dirs = {'node_modules', '__macosx', '__pycache__', 'meta-inf', 'test', 'tests',
                 'testing', 'tools', 'builder', 'scripts-tests', 'fixtures', 'coverage',
                 'build-tools', 'benchmarks', 'venv', 'native', 'native_host', 'docs'}
    archives = ('.zip', '.xpi')
    omit = archives + ('.exe', '.dll', '.cmd', '.bat', '.ps1', '.sh', '.tar', '.tgz',
                       '.py', '.pyc', '.cpp', '.cc', '.c', '.h', '.o', '.rs', '.jar',
                       '.7z', '.rar', '.log', '.pdb')
    def include(name, size):
        nonlocal budget, count
        count += 1
        if count > 30000:
            raise ValueError('Too many files in bundle')
        parts = name.split('/')
        if len(name) > 1024 or any(p in ('', '.', '..') or p.endswith((' ', '.'))
                or ':' in p or '\\' in p or '\0' in p for p in parts):
            raise ValueError('Unsafe archive member ' + repr(name))
        if any(p.startswith('.') or p.casefold() in skip_dirs for p in parts):
            return False
        if name.lower().endswith(omit) and not name.lower().endswith(archives):
            return False
        if not 0 <= size <= min(128 * 1024**2, budget):
            raise ValueError('Excessive bundle size at ' + name)
        budget -= size
        return True
    def unpack(data, label, depth):
        token = hashlib.sha256(data).digest()
        if token in seen_archives:
            return
        seen_archives.add(token)
        if depth > 5:
            raise ValueError('Too many nested archives')
        table = {}
        names = set()
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            for info in z.infolist():
                if info.is_dir():
                    continue
                name = info.filename.replace('\\', '/')
                if not include(name, info.file_size):
                    continue
                if stat.S_ISLNK(info.external_attr >> 16) or name.casefold() in names:
                    raise ValueError('Unsafe or duplicate ZIP entry ' + name)
                names.add(name.casefold())
                table[name] = z.read(info)
        yield from scan(table, label, depth)
    def scan(table, label, depth):
        nested = [n for n in table if n.lower().endswith(archives)]
        for n in sorted(nested, key=lambda x: ('source' in x.lower(), x.lower())):
            yield from unpack(table.pop(n), label + '!/' + n, depth + 1)
        roots = [n[:-len('manifest.json')] for n in table
                 if n == 'manifest.json' or n.endswith('/manifest.json')]
        for root in sorted(roots, key=lambda x: ('source' in x.lower(), len(x))):
            try:
                m = json.loads(table[root + 'manifest.json'].decode('utf-8-sig'))
            except (UnicodeError, ValueError):
                continue
            if not isinstance(m, dict) or m.get('version') != '3.3.24' or m.get('manifest_version') not in (2, 3):
                continue
            action = m.get('action') or m.get('browser_action') or {}
            popup = action.get('default_popup', '').lstrip('/')
            if not popup or not m.get('background') or root + popup not in table:
                continue
            title = ''.join(c for c in m.get('name', '').lower() if c.isalnum())
            if 'chessa' not in title and not (title.startswith('msg') and
                    'chessa' in (label + '/' + root + str(m.get('browser_specific_settings'))).lower()):
                continue
            sub = [p for p in roots if p != root and p.startswith(root)]
            files = {n[len(root):]: b for n, b in table.items() if n.startswith(root)
                     and not any(n.startswith(p) for p in sub)
                     and n[len(root):].lower() not in ('package.json', 'package-lock.json', 'makefile', 'requirements.txt')}
            fingerprint = tuple((n, hashlib.sha256(files[n]).digest()) for n in sorted(files))
            location = label + ('!/' + root.rstrip('/') if root else '')
            if fingerprint in seen:
                print('Duplicate ChessA extension skipped:', location)
                continue
            seen.add(fingerprint)
            print('Found ChessA 3.3.24:', location, len(files), 'files')
            yield location, files
    if source.is_symlink():
        raise ValueError('Select the actual bundle rather than a symlink')
    if source.is_dir():
        table = {}
        for f in source.rglob('*'):
            if f.is_symlink() or not f.is_file():
                continue
            name = f.relative_to(source).as_posix()
            if include(name, f.stat().st_size):
                table[name] = f.read_bytes()
        yield from scan(table, source.name, 0)
    else:
        if source.stat().st_size > 160 * 1024**2:
            raise ValueError('Input archive exceeds 160 MiB')
        yield from unpack(source.read_bytes(), source.name, 0)
    if not seen:
        raise ValueError('No ChessA 3.3.24 WebExtension with popup and background found in ' + source.name)
