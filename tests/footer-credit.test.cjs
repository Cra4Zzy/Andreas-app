'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const pages=["index.html","dist/index.html","dist/konto.html","dist/nachweise.html","dist/verwaltung.html","dist/theorie-katalog.html","dist/agb.html","dist/datenschutz.html","dist/widerruf.html","dist/konto-loeschen.html","dist/impressum.html","dist/confirm-email.html"];
test('all published pages retain Abbate operator identification and link the approved design credit in the footer',()=>{
 const credit='Konzeption &amp; Design der App: <a href="https://www.kaiser-webdesign.de/" target="_blank" rel="noopener noreferrer">Kaiser Webdesign</a>';
 for(const file of pages){
  const html=fs.readFileSync(file,'utf8');
  const footer=html.match(/<footer[^>]*>[\s\S]*?<\/footer>/)?.[0]||'';
  assert.ok(footer.includes(credit),file);
  assert.equal(footer.split(credit).length,2,file);
  assert.match(footer,/Abbate|Mit Wissen wächst Sicherheit\./,file);
  assert.ok(!html.replace(footer,'').includes(credit),file);
 }
});
 
test('portal footers link directly to the installation page',()=>{
 for(const file of ['dist/konto.html','dist/nachweise.html','dist/verwaltung.html']){
  const html=fs.readFileSync(file,'utf8');
  const footer=html.match(/<footer[^>]*>[\s\S]*?<\/footer>/)?.[0]||'';
  assert.ok(footer.includes("<a class=\"portal-footer-install\" href=\"https://app.gabelstaplerfahrschule-andreas.de/#downloads\">App installieren</a>"),file);
  assert.match(html,/footerinstall=1/);
 }
 assert.match(fs.readFileSync('dist/portal.css','utf8'),/\.portal-legal-footer a\.portal-footer-install/);
});
