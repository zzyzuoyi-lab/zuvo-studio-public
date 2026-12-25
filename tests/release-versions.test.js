import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read=name=>fs.readFileSync(new URL('../'+name,import.meta.url),'utf8');

test('package, desktop launcher, registration, installer and download names agree',()=>{
 const {version}=JSON.parse(read('package.json'));
 assert.match(version,/^\d+\.\d+\.\d+$/);
 const lock=JSON.parse(read('package-lock.json'));
 assert.equal(lock.version,version);
 assert.equal(lock.packages[''].version,version);
 const windows='desktop/windows/';
 const app=read(windows+'App.cs'),nsis=read(windows+'installer.nsi');
 assert.ok(app.includes('AssemblyVersion("'+version+'.0")'));
 assert.ok(app.includes('SetValue("DisplayVersion","'+version+'")'));
 assert.ok(read(windows+'studio.manifest').includes('version="'+version+'.0"'));
 assert.ok(nsis.includes('VIProductVersion '+version+'.0'));
 assert.ok(nsis.includes('VIAddVersionKey "FileVersion" "'+version+'"'));
 assert.ok(nsis.includes('Zuvo Studio   /   '+version+'"'));
 const base='Zuvo-Studio-'+version+'-';
 assert.ok(read(windows+'build.ps1').includes(base+'Setup-x64.exe'));
 for(const ext of ['Setup-x64.exe','Windows-x64.zip','Lite.zip']){
   assert.ok(read('README.md').includes(base+ext));
   assert.ok(read('docs/releases/v'+version+'.md').includes(base+ext));
 }
});
