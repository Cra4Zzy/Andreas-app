'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const portal=fs.readFileSync('dist/portal.js','utf8');
const start=portal.indexOf('  function certificateFilename('),end=portal.indexOf('  function mailLabel(',start);
const src=portal.slice(start,end);
const filenames=new Function(src+';return certificateFilename;')();
test('certificate filenames contain participant, course and unique reference',()=>{
 const person={name:'Anna Müller'},record={title:'Gefahrgutunterweisung (ADR 1.3) · Unterweisungsnachweis'};
 assert.equal(filenames(person,record,'AB-077B2B79'),'Anna-Müller_Gefahrgutunterweisung-ADR-1-3-Unterweisungsnachweis_AB-077B2B79.pdf');
 assert.equal(filenames({name:'Max Mustermann'},{title:'Krane · Praxisprüfung'},'AB-12345678'),'Max-Mustermann_Krane-Praxisprüfung_AB-12345678.pdf');
 assert.notEqual(filenames(person,record,'AB-1'),filenames(person,record,'AB-2'));
});
test('filename sanitization protects Windows filenames, preserves Unicode and limits size',()=>{
 const actual=filenames({name:'../Änne Öztürk\\<>'},{title:'Krane · Praxisprüfung'},'AB-99');
 assert.equal(actual,'Änne-Öztürk_Krane-Praxisprüfung_AB-99.pdf');
 assert.equal(filenames(null,null,'AB-99'),'Teilnehmer_Zertifikat_AB-99.pdf');
 assert.ok(Buffer.byteLength(filenames({name:'界'.repeat(120)},{title:'界'.repeat(200)},'AB-99'))<=255);
});
test('all certificate download buttons use the correct record and participant, including stored PDFs',()=>{
 assert.match(portal,/const person=state\.students\.find\(p=>p\.id===record\.student\)/);
 assert.match(portal,/if\(action==='download'\)downloadCertificate\(data,person,record\)/);
 let filename,clicked=false,revoked=false;
 const fakeDoc={createElement:()=>({set href(v){},set download(v){filename=v;},click(){clicked=true;}})};
 const fakeUrl={createObjectURL:()=> 'blob:test',revokeObjectURL:()=>{revoked=true;}};
 const download=new Function('document','URL','setTimeout',src+';return downloadCertificate;')(fakeDoc,fakeUrl,fn=>fn());
 download({pdf:'JVBERi0=',reference:'AB-99'},{name:'Anna Müller'},{title:'Jährliche Unterweisung'});
 assert.equal(filename,'Anna-Müller_Jährliche-Unterweisung_AB-99.pdf');assert.ok(clicked);assert.ok(revoked);
});
