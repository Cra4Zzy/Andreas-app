'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const html=fs.readFileSync('index.html','utf8');
const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
const source=script.slice(0,script.indexOf('    prioritizeDevice();'));
const {preferredDevice,prioritizeDevice,desktopDownloadURL}=new Function(source+'return {preferredDevice,prioritizeDevice,desktopDownloadURL};')();
test('browser entry is primary and all four device options remain directly accessible',()=>{
 assert.match(html,/<a href="\.\/dist\/" class="btn btn-gold">Im Browser starten/);
 assert.equal((html.match(/<article\b[^>]*data-platform="/g)||[]).length,4);
 for(const platform of ['ios','android','windows','macos'])assert.match(html,new RegExp('data-platform="'+platform+'"'));
 assert.match(html,/href="\.\/dist\/konto\.html">Anmelden/);
 assert.match(html,/href="\.\/dist\/konto-loeschen\.html"/);
 assert.doesNotMatch(html,/<meta[^>]*http-equiv="refresh"|location\.(replace|assign)\(/i);
 assert.match(html,/\.platforms\{grid-template-columns:minmax\(0,1fr\)/);
});
test('device suggestion handles iPad desktop mode, Android, Windows, Mac and unknown devices',()=>{
 assert.equal(preferredDevice('iPhone','iPhone',5),'ios');
 assert.equal(preferredDevice('Macintosh','MacIntel',5),'ios');
 assert.equal(preferredDevice('Android Mobile','Linux',5),'android');
 assert.equal(preferredDevice('','Windows',0),'windows');
 assert.equal(preferredDevice('Macintosh','MacIntel',0),'macos');
 assert.equal(preferredDevice('Linux','Linux',0),'');
});
test('desktop links stay within the official release repository',()=>{
 const links=JSON.parse(fs.readFileSync('downloads.json','utf8'));
 for(const key of ['windows','macos','windowsPreview','macosPreview'])assert.equal(desktopDownloadURL(links[key]),links[key]);
 for(const value of ['javascript:alert(1)','http://github.com/Cra4Zzy/Andreas-app/releases/download/x/a.exe','https://github.com/other/project/releases/download/x/a.exe','https://github.com.evil.example/Cra4Zzy/Andreas-app/releases/download/x/a.exe','https://github.com/Cra4Zzy/Andreas-app/releases/download/x/a.exe?foo=bar',''])assert.equal(desktopDownloadURL(value),'');
});
test('recommended platform is first in DOM order without removing other choices',()=>{
 const cards=['ios','android','windows','macos'].map(id=>({id,dataset:{},hint:{hidden:true},querySelector(){return this.hint;}}));
 const list={prepend(card){cards.splice(cards.indexOf(card),1);cards.unshift(card);}};
 const doc={querySelector(q){return q==='.platforms'?list:cards.find(c=>q==='[data-platform="'+c.id+'"]');}};
 const apply=new Function('navigator','document',source+'return prioritizeDevice;')({userAgent:'Windows',platform:'Win32'},doc);
 apply();assert.deepEqual(cards.map(c=>c.id),['windows','ios','android','macos']);assert.equal(cards[0].dataset.recommended,'true');assert.equal(cards[0].hint.hidden,false);
});
test('desktop release errors leave unavailable links disabled and keep browser fallback',()=>{
 assert.match(script,/if\(!url\)\s*\{[\s\S]*?Download derzeit nicht verfügbar[\s\S]*?continue;/);
 assert.match(script,/if\(!production\) action\.querySelector\("span"\)\.textContent\+=" \(Testversion\)"/);
 assert.match(html,/Bei Installationsproblemen einfach <a href="\.\/dist\/">im Browser starten<\/a>/);
});
