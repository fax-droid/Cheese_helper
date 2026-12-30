const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');

test('ChessA is the visible Firefox identity',()=>{
 const manifest=JSON.parse(fs.readFileSync(path.join(root,'extension','manifest.json'),'utf8'));
 const popup=fs.readFileSync(path.join(root,'extension','popup.html'),'utf8');
 assert.equal(manifest.name,'ChessA');
 assert.equal(manifest.browser_action.default_title,'ChessA');
 assert.equal(manifest.version,'3.3.24');
 assert.match(popup,/<h1>ChessA<\/h1>/);
 assert.match(popup,/aria-label=\"Enable ChessA\"/);
 assert.doesNotMatch(popup,/<h1>Chess Pro<\/h1>/);
});

test('rebrand preserves compatibility identifiers',()=>{
 const manifest=JSON.parse(fs.readFileSync(path.join(root,'extension','manifest.json'),'utf8'));
 const installer=fs.readFileSync(path.join(root,'native-host','install_host.py'),'utf8');
 assert.equal(manifest.browser_specific_settings.gecko.id,'chess-pro-firefox-rebuild@local.invalid');
 assert.match(installer,/NAME = 'chesspro_uci_bridge'/);
 assert.match(installer,/ADDON = 'chess-pro-firefox-rebuild@local\.invalid'/);
 assert.match(installer,/ChessA Firefox/);
});

test('Universal manifest preserves original ID and requests nativeMessaging only optionally',()=>{
 const manifest=JSON.parse(fs.readFileSync(path.join(root,'extension','manifest.json'),'utf8'));
 const popup=fs.readFileSync(path.join(root,'extension','popup.js'),'utf8');
 assert.equal(manifest.browser_specific_settings.gecko_android.strict_min_version,'142.0');
 assert.ok(!manifest.permissions.includes('nativeMessaging'));
 assert.ok(manifest.optional_permissions.includes('nativeMessaging'));
 assert.match(popup,/permissions\.request\(\{permissions:\['nativeMessaging'\]\}\)/);
});

test('Android standalone builder has a separate persistent ID',()=>{
 const src=fs.readFileSync(path.join(root,'rebuild_upload.py'),'utf8');
 assert.match(src,/--android-standalone/);
 assert.match(src,/ANDROID_STANDALONE_ID/);
 assert.match(src,/gecko_android/);
});
