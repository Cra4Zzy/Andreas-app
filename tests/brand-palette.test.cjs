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
 assert.match(read('dist/verwaltung.html'),/admin-workspace\.css\?v=27/);
 for(const page of ['verwaltung','konto','nachweise'])assert.match(read('dist/'+page+'.html'),/portal-experience\.css\?v=5/);
 assert.match(read('dist/index.html'),/experience\.css\?v=16/);
 assert.match(read('dist/sw.js'),/"\.\/experience\.css\?v=16"/);
});
test('company text on green header and open payment badge use accessible colors',()=>{
 const css=read('dist/admin-workspace.css');
 assert.match(css,/\.portal-account-heading \.abbate-account-company\{[^}]*color:#e7f5ec/);
 assert.match(css,/\.abbate-payment-badge\.abbate-payment-open\{background:#fde8e8;color:#a61b1b/);
 assert.match(css,/\.abbate-payment-confirmed\{background:#ccebd5;color:#155a36/);
 for(const [a,b] of [['e7f5ec','105c46'],['a61b1b','fde8e8']]){
  const x=luminance(a),y=luminance(b);assert.ok((Math.max(x,y)+.05)/(Math.min(x,y)+.05)>=4.5,a+' on '+b);
 }
});
