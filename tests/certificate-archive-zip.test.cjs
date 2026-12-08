'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const portal=fs.readFileSync('dist/portal.js','utf8');
const naming=portal.slice(portal.indexOf('  function certificateFilename('),portal.indexOf('  function downloadCertificate('));
const code=portal.slice(portal.indexOf('  function certificateZip('),portal.indexOf('  let certificateArchiveBusy='));
const {certificateZip,buildCertificateArchive}=new Function(naming+code+'return {certificateZip,buildCertificateArchive};')();
const pdf=Buffer.from('%PDF-1.7\nsynthetic PDF\n');
const rows=[{id:'a',name:'Anna Müller',title:'Jährliche Unterweisung',reference:'AB-1',completedAt:'2026-12-01',issuedAt:'2026-12-01T10:00:00Z'},{id:'b',name:'Max Muster',title:'Gefahrgutunterweisung (ADR 1.3)',reference:'AB-2',completedAt:'2026-12-02',issuedAt:'2026-12-02T10:00:00Z'}];
const response=r=>({pdf:pdf.toString('base64'),reference:r.reference,issuedAt:r.issuedAt});
async function unpack(blob){
 const buf=Buffer.from(await blob.arrayBuffer()),end=buf.length-22;
 assert.equal(buf.readUInt32LE(end),0x06054b50);const total=buf.readUInt16LE(end+10);
 let pos=buf.readUInt32LE(end+16);const out=new Map();
 for(let i=0;i<total;i++){
  assert.equal(buf.readUInt32LE(pos),0x02014b50);assert.equal(buf.readUInt16LE(pos+8),0x0800);
  const size=buf.readUInt32LE(pos+24),n=buf.readUInt16LE(pos+28),offset=buf.readUInt32LE(pos+42);
  const name=buf.subarray(pos+46,pos+46+n).toString('utf8');
  assert.equal(buf.readUInt32LE(offset),0x04034b50);assert.equal(buf.readUInt32LE(offset+18),size);
  assert.equal(buf.readUInt32LE(offset+14),buf.readUInt32LE(pos+16));
  const start=offset+30+buf.readUInt16LE(offset+26);
  out.set(name,buf.subarray(start,start+size));pos+=46+n;
 }
 assert.equal(pos,end);return out;
}
test('ZIP contains all original PDF bytes with Unicode names and complete manifest',async()=>{
 const progress=[];
 const zip=await buildCertificateArchive(rows,async r=>response(r),(n,total)=>progress.push([n,total]),new Date('2026-12-08T12:00:00Z'));
 assert.equal(zip.type,'application/zip');const files=await unpack(zip);
 assert.deepEqual(files.get('Anna-Müller_Jährliche-Unterweisung_AB-1.pdf'),pdf);
 assert.deepEqual(files.get('Max-Muster_Gefahrgutunterweisung-ADR-1-3_AB-2.pdf'),pdf);
 const m=JSON.parse(files.get('Archivuebersicht.json'));assert.equal(m.anzahl,2);
 assert.deepEqual(m.zertifikate.map(x=>x.referenz),['AB-1','AB-2']);assert.deepEqual(progress,[[1,2],[2,2]]);assert.equal(files.size,3);
});
test('failed or changed PDF aborts entire export, not a misleading partial ZIP',async()=>{
 await assert.rejects(()=>buildCertificateArchive(rows,async r=>r.id==='b'?Promise.reject(Error('offline')):response(r)),/offline/);
 await assert.rejects(()=>buildCertificateArchive(rows,async r=>({...response(r),issuedAt:'changed'})),/geändert/);
 await assert.rejects(()=>buildCertificateArchive(rows,async r=>({...response(r),pdf:Buffer.from('bad').toString('base64')})),/Ungültige PDF/);
 await assert.rejects(()=>buildCertificateArchive([],async()=>{}),/Keine gültigen/);
 assert.throws(()=>certificateZip([{name:'../test.pdf',bytes:pdf}]),/Dateiname/);
 assert.throws(()=>certificateZip([{name:'A.pdf',bytes:pdf},{name:'a.pdf',bytes:pdf}]),/Doppelter/);
});
test('bulk export is admin-only, fresh and independent of search filters, and never deletes or emails',()=>{
 const exportCode=portal.slice(portal.indexOf('  async function freshCertificateArchiveRows('),portal.indexOf('  function certificateOverview('));
 assert.match(exportCode,/snapshot\.me\?\.role!=='admin'/);
 assert.match(exportCode,/view!=='admin'\|\|state\.me\?\.role!=='admin'/);
 assert.match(exportCode,/action:'list'/);assert.match(exportCode,/action:'download'/);
 assert.match(exportCode,/key\(current\)!==key\(rows\)/);
 assert.doesNotMatch(exportCode,/filterIssuedCertificates|action:'delete'|action:'mail'|\.delete\(/);
 assert.match(portal,/data-cert-export-all/);
});

test('colliding names are disambiguated even for long multibyte names',async()=>{
 const person='界'.repeat(120),title='界'.repeat(200),reference='AB-1';
 const records=[{...rows[0],id:'11111111-1111-4111-8111-111111111111',name:person,title,reference},{...rows[1],id:'22222222-2222-4222-8222-222222222222',name:person,title,reference}];
 const files=await unpack(await buildCertificateArchive(records,async r=>response(r)));
 const names=[...files.keys()].filter(x=>x.endsWith('.pdf'));
 assert.equal(names.length,2);assert.ok(names.every(x=>Buffer.byteLength(x)<=255));assert.notEqual(names[0],names[1]);
});

test('archive export card keeps icon, dynamic button label and live status accessible',()=>{
 const css=fs.readFileSync('dist/admin-workspace.css','utf8');
 assert.match(portal,/class="cert-export-card" aria-labelledby="cert-export-heading"/);
 assert.match(portal,/data-cert-export-all aria-describedby="cert-export-status" disabled/);
 assert.match(portal,/id="cert-export-status" role="status" aria-live="polite"/);
 assert.match(portal,/querySelector\('\[data-cert-export-label\]'\)\.textContent='Alle '\+rows\.length\+' als ZIP'/);
 assert.match(css,/\.cert-export-card\{display:grid;grid-template-columns:minmax\(0,1fr\) auto/);
 assert.match(css,/@media\(max-width:600px\)/);
});
