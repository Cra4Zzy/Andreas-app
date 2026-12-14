'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const read=p=>fs.readFileSync(p,'utf8');
test('every real app screen loads the approved facade after existing styles',()=>{
 for(const page of ["dist/index.html","dist/konto.html","dist/nachweise.html","dist/verwaltung.html","dist/theorie-katalog.html","dist/pruefung.html"]){
  const html=read(page),links=[...html.matchAll(/<link rel="stylesheet"[^>]+>/g)].map(m=>m[0]);
  assert.ok(links.at(-1)?.includes('abbate-facelift.css?v=2" media="screen"'),page);
 }
});
test('public entry, legal and confirmation screens load the shared public facade',()=>{
 for(const page of ["index.html","dist/agb.html","dist/datenschutz.html","dist/impressum.html","dist/widerruf.html","dist/konto-loeschen.html","dist/confirm-email.html"]){
  assert.ok(read(page).includes('abbate-public-facelift.css?v=1" media="screen"'),page);
 }
 assert.ok(read('dist/confirm-email.html').includes("default-src 'none'; script-src 'self'; style-src 'self'"));
});
test('both facades and the existing locally hosted font are available to the static cache',()=>{
 const sw=read('dist/sw.js');
 for(const asset of ['abbate-facelift.css?v=2','abbate-public-facelift.css?v=1','assets/fonts/inter-variable.woff2'])assert.ok(sw.includes('"./'+asset+'"'));
 assert.ok(fs.statSync('dist/assets/fonts/inter-variable.woff2').size>10000);
 assert.ok(read('dist/abbate-facelift.css').includes('.language-option.active,.portal-language-option.active'));
 assert.ok(read('dist/abbate-public-facelift.css').includes('.hero-panel,.hero-visual{background:var(--green)'));
});

test('all app pages include a synchronized screen-only fallback independent of CSS network loading',()=>{
 const css=read('dist/abbate-facelift.css');
 const expected='<style id="abbate-facelift-fallback" media="screen">\n'+css+'\n</style>';
 for(const page of ["dist/index.html","dist/konto.html","dist/nachweise.html","dist/verwaltung.html","dist/theorie-katalog.html","dist/pruefung.html"])assert.ok(read(page).includes(expected),page);
});
