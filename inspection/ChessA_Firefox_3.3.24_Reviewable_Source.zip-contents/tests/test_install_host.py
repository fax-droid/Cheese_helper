import importlib.util
import json
import pathlib
import tempfile
import unittest

FILE = pathlib.Path(__file__).resolve().parents[1] / 'native-host' / 'install_host.py'
spec = importlib.util.spec_from_file_location('chesspro_host_installer', FILE)
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

class InstallerTests(unittest.TestCase):
    def test_stable_host_manifest_and_exact_extension_id(self):
        with tempfile.TemporaryDirectory() as tmp:
            d=pathlib.Path(tmp)
            manifest=mod.create_manifest(d,pathlib.Path('C:/Program Files/Python/python.exe'))
            m=json.loads(manifest.read_text())
            self.assertEqual(m['name'],'chesspro_uci_bridge')
            self.assertEqual(m['type'],'stdio')
            self.assertIn('chess-pro-firefox-rebuild@local.invalid',m['allowed_extensions'])
            self.assertTrue(pathlib.Path(m['path']).is_file())
            command=(d/'host_launcher.bat').read_text()
            self.assertIn(' -u ',command)
            self.assertIn('bridge.py',command)
            self.assertIn('python.exe',command)

    def test_native_bridge_can_answer_ping_without_engine_exe(self):
        import subprocess, struct, sys
        bridge=FILE.parent / 'bridge.py'
        request=b'{"action":"ping"}'
        data=struct.pack('=I',len(request))+request
        response=subprocess.run([sys.executable,str(bridge)],input=data,capture_output=True,check=True,timeout=8)
        self.assertFalse(response.stderr)
        n=struct.unpack('=I',response.stdout[:4])[0]
        reply=json.loads(response.stdout[4:4+n])
        self.assertTrue(reply['ok'])
        self.assertEqual(reply['bridge'],'chesspro_uci_bridge')

if __name__=='__main__':unittest.main()
