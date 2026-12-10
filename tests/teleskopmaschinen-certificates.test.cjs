'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const C=require('../dist/certificate-model.js');
const p={id:'test',role:'learner',name:'Musterteilnehmer',email:'test@example.invalid'};
const v={course:'teleskopmaschinen',completedAt:'2026-12-09',notification:'none'};
test('telescopic handler theory and practice are separate staff-confirmed records',()=>{
 const ds=C.prepareSelection(p,{...v,examSelection:'yes',examTheory:'yes',examPractice:'yes'},'2026-12-10');
 assert.deepEqual(ds.map(x=>x.title),['Teleskopmaschinen · Theorieprüfung','Teleskopmaschinen · Praxisprüfung']);
 assert.ok(ds.every(x=>x.kind==='exam'&&x.outcome==='passed'&&x.standard.includes('308-009')));
 assert.throws(()=>C.prepareSelection(p,{...v,examSelection:'yes'},'2026-12-10'));
});
test('annual attendance and optional Stage 2 match database guards',()=>{
 for(const annualStage2 of ['','yes']){
  const d=C.prepare(p,{...v,course:'jaehrliche-unterweisung',field:'teleskopmaschinen',annualStage2},'2026-12-10');
  assert.equal(d.kind,'instruction');assert.equal(d.outcome,'attended');assert.ok(C.annualField(d.title));
  assert.equal(d.field,'Teleskopmaschinen'+(annualStage2?' + Zusatzausbildung Stufe 2':''));
  assert.ok(C.reminders([d],'2027-12-01').some(x=>x.field==='Teleskopmaschinen'));
  assert.equal(fs.readFileSync('backend/teleskopmaschinen-certificates.sql','utf8').split("'"+d.title+"'").length,3);
 }
});
