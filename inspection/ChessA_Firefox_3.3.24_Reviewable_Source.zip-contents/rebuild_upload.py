"""Reproducible, reviewable ChessA 3.3.24 packaging.

Universal is an update for the SAME add-on ID, submitted through the add-on's
existing AMO listing. Android standalone has a distinct ID for a NEW listing.
"""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED, ZipInfo
import argparse, json
parser=argparse.ArgumentParser()
parser.add_argument('--android-standalone',action='store_true')
args=parser.parse_args()
root=Path(__file__).resolve().parent
ext=root/'extension'
manifest=json.loads((ext/'manifest.json').read_text())
assert manifest['version']=='3.3.24'
assert 'nativeMessaging' not in manifest['permissions']
assert 'nativeMessaging' in manifest['optional_permissions']
assert manifest['browser_specific_settings']['gecko_android']['strict_min_version']=='142.0'
# Keep this immutable across all later Android-standalone updates.
ANDROID_STANDALONE_ID='chessa-android-f50ad6e9b92448ed@local.invalid'
if args.android_standalone:
 manifest['browser_specific_settings']['gecko']['id']=ANDROID_STANDALONE_ID
 manifest['name']='ChessA Android'
 manifest['browser_action']['default_title']='ChessA Android'
 # The standalone edition will never request the Windows-only permission.
 manifest.pop('optional_permissions',None)
 filename=f"ChessA_Firefox_Android_Standalone_{manifest['version']}_NEW_ID_AMO.zip"
else:
 filename=f"ChessA_Firefox_Universal_Desktop_Android_{manifest['version']}_UPDATE_EXISTING.zip"
dest=root/'distribution'/filename
dest.parent.mkdir(parents=True,exist_ok=True)
with ZipFile(dest,'w',compression=ZIP_DEFLATED,compresslevel=9) as out:
 for file in sorted(ext.rglob('*')):
  if not file.is_file():continue
  rel=file.relative_to(ext).as_posix()
  data=(json.dumps(manifest,indent=2)+'\n').encode() if rel=='manifest.json' else file.read_bytes()
  zi=ZipInfo(rel,date_time=(2026,11,1,0,0,0))
  zi.compress_type=ZIP_DEFLATED; zi.external_attr=0o644<<16
  out.writestr(zi,data,compress_type=ZIP_DEFLATED,compresslevel=9)
print(dest)
