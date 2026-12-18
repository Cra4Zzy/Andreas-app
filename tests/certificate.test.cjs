'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const C=require('../dist/certificate-model.js');
const p={id:'participant-1',role:'learner',name:'Max Mustermann',email:'max@example.test'};
const v={course:'gabelstapler',completedAt:'2026-11-17',notification:'none'};
test('certificate preview uses selected participant, date and confirmed forklift standard',()=>{const d=C.prepare(p,v,'2026-11-17');assert.equal(d.name,p.name);assert.equal(d.email,p.email);assert.equal(d.student,p.id);assert.equal(d.completedAt,v.completedAt);assert.equal(d.outcome,'passed');assert.equal(d.kind,'exam');assert.match(d.standard,/308-001/);assert.equal(C.fields.length,8);assert.equal(C.courses.length,9);assert.match(C.prepare(p,{...v,course:'krane'},'2026-11-17').standard,/309-003/);});
test('certificate rejects invalid recipients, unknown courses and impossible dates',()=>{for(const x of [{...v,course:'unknown'},{...v,completedAt:'2026-02-30'},{...v,completedAt:'2026-11-18'},{...v,notification:'unknown'}])assert.throws(()=>C.prepare(p,x,'2026-11-17'));assert.throws(()=>C.prepare({...p,role:'admin'},v,'2026-11-17'));assert.throws(()=>C.prepare({...p,email:''},{...v,notification:'email'},'2026-11-17'));});
test('unsigned certificate preview is not sent and saving needs explicit confirmation',()=>{const s=fs.readFileSync('dist/portal.js','utf8');assert.match(s,/Noch nicht ausgestellt/);assert.match(s,/certificateConfirmed!=='yes'/);assert.match(s,/Keine E-Mail versendet\.|keine E-Mail versendet\./);assert.match(s,/certificateDraft!==JSON.stringify\(draft\)/);assert.match(s,/Nur Nachweis speichern/);});

test('certificate integration uses server-issued PDFs and explicit mail confirmation',()=>{const p=fs.readFileSync('dist/portal.js','utf8');assert.match(p,/functions\.invoke\('abbate-certificates'/);assert.match(p,/data-cert-download/);assert.match(p,/action:'issue',completionId:id,confirmed:true/);assert.match(p,/action:'mail',completionId:id,confirmed:true,email:draft.email/);assert.match(p,/signature-form/);});

test('signed preview uses server PDF and is marked as draft before issuance',()=>{const p=fs.readFileSync('dist/portal.js','utf8'),e=fs.readFileSync('backend/functions/abbate-certificates/index.ts','utf8');assert.match(p,/action:'preview'/);assert.match(p,/data\?\.draft!==true/);assert.match(e,/action==="preview"/);assert.match(e,/PDF-Vorschau · Noch nicht ausgestellt/);assert.match(e,/await sig\.arrayBuffer\(\),true/);});

test('all eight certificate categories use verified subject references in frontend and server PDF',()=>{
 const expected={gabelstapler:'308-001',hebebuehnen:'308-008',krane:'309-003',lasten:'109-017',bagger:'301-005',ladungssicherung:'114-615',abseilen:'112-198',teleskopmaschinen:'308-009'};
 const edge=fs.readFileSync('backend/functions/abbate-certificates/index.ts','utf8');
 const server=JSON.parse(edge.match(/const courses:Record<string,string>=(\{[^\n]+\});/)[1]);
 assert.equal(Object.keys(server).length,8);
 for(const course of C.fields){
  assert.ok(course.standard.includes(expected[course.id]),course.id);
  assert.equal(server[course.label],course.standard);
  assert.equal(C.prepare(p,{...v,course:course.id},'2026-11-17').standard,course.standard);
 }
 assert.match(C.courses.find(c=>c.id==='bagger').standard,/Hydraulikbagger und Radlader/);
 assert.match(C.courses.find(c=>c.id==='abseilen').standard,/112-199/);
 assert.match(edge,/courses\[label\];\s*if\(standard\)put\(standard,453-shift,11\.4,body,50,538,muted\)/);
 assert.match(edge,/Nachweis der bestandenen theoretischen Teilprüfung/);
 assert.doesNotMatch(edge,/Nur Theorieprüfung · Kein eigenständiger Fahrausweis/);
});

test('certificate preview is compact and opens only when explicitly tapped',()=>{
 const p=fs.readFileSync('dist/portal.js','utf8'),c=fs.readFileSync('dist/admin-workspace.css','utf8');
 const show=p.slice(p.indexOf('async function showCertificate('),p.indexOf('function renderDetail('));
 assert.match(show,/type="button" class="admin-preview-thumbnail" data-cert-viewer-open/);
 assert.match(show,/querySelector\('\[data-cert-viewer-open\]'\)\.hidden=false/);
 assert.doesNotMatch(show,/openCertificateViewer\(/);
 assert.match(p,/const viewerOpen=event\.target\.closest\('\[data-cert-viewer-open\]'\)/);
 assert.match(c,/max-width:290px/);
 assert.doesNotMatch(p,/data-cert-zoom|setCertificateZoom/);
});
test('lightbox shows the complete PDF with single X and cannot open a stale draft',()=>{
 const p=fs.readFileSync('dist/portal.js','utf8'),c=fs.readFileSync('dist/admin-workspace.css','utf8');
 assert.match(p,/if\(!certificatePreviewReady\|\|!target\?\.isConnected\)return/);
 assert.match(p,/ctx\.drawImage\(source,0,0\)/);assert.match(p,/dialog\.showModal\(\)/);
 assert.match(p,/data-cert-viewer-close aria-label="Vorschau schließen"/);
 assert.match(p,/dialog\?\.close\(\);trigger\?\.focus/);
 assert.match(p,/viewer\?\.open\)viewer\.close\(\)/);
 assert.match(c,/height:92dvh/);assert.match(c,/object-fit:contain/);
 assert.doesNotMatch(p,/Zurück zur Ausstellung|250 %|175 %/);
});

test('mobile reading view reflows authentic PDF text and artwork without distorting the original',()=>{
 const p=fs.readFileSync('dist/portal.js','utf8'),c=fs.readFileSync('dist/admin-workspace.css','utf8');
 assert.match(p,/certificateText\(await page\.getTextContent\(\)\)/);
 assert.match(p,/node\.textContent=info\[node\.dataset\.pdfText\]/);
 assert.match(p,/cropCertificateArt\(source,paper\.querySelector\('\[data-pdf-signature\]'\),522,102,156,55\)/);
 assert.match(p,/data-cert-viewer-mode/);
 assert.match(c,/\.admin-viewer-original \.admin-pdf-canvas\{[^}]*object-fit:contain/);
 assert.match(c,/\.admin-paper-frame\{[^}]*justify-content:space-between/);
 assert.match(c,/\.admin-viewer-page\{[^}]*overflow:auto/);
 assert.doesNotMatch(c,/object-fit:fill/);
});
