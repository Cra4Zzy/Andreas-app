'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const read=p=>fs.readFileSync(p,'utf8');
function luminance(hex){const [r,g,b]=hex.match(/../g).map(x=>parseInt(x,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return r*.2126+g*.7152+b*.0722;}
test('refreshed brand colors meet normal-text WCAG AA contrast in key UI pairings',()=>{
 for(const [a,b] of [['ffffff','105c46'],['153c30','fff0c5'],['153c30','dcefe1'],['36594b','f0f7f2'],['155a36','ccebd5'],['523500','f5c34c']]){
  const x=luminance(a),y=luminance(b);assert.ok((Math.max(x,y)+.05)/(Math.min(x,y)+.05)>=4.5,a+' on '+b);
 }
 const admin=read('dist/admin-workspace.css'),portal=read('dist/portal-experience.css'),learning=read('dist/experience.css');
 assert.match(admin,/--ad-green:#105c46/);assert.match(admin,/\.cert-section-toggle\{background:#fff0c5/);
 assert.match(portal,/\.portal-body \.primary\{[^}]*background:#105c46/);
 assert.match(learning,/\.primary\{[^}]*background:#105c46/);
});
test('refreshed styles are versioned for browser and service worker updates',()=>{
 assert.match(read('dist/verwaltung.html'),/admin-workspace\.css\?v=26/);
 for(const page of ['verwaltung','konto','nachweise'])assert.match(read('dist/'+page+'.html'),/portal-experience\.css\?v=5/);
 assert.match(read('dist/index.html'),/experience\.css\?v=16/);
 assert.match(read('dist/sw.js'),/"\.\/experience\.css\?v=16"/);
});