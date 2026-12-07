'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const C=require('../dist/certificate-model.js');
const participant={id:'test',role:'learner',name:'Test Person',email:'test@example.invalid'};
const draft=course=>C.prepare(participant,{course,field:'gabelstapler',completedAt:'2026-11-17',notification:'none'},'2026-11-18');
test('annual instruction is attendance, not an exam',()=>{const x=draft('jaehrliche-unterweisung');assert.equal(x.kind,'instruction');assert.equal(x.outcome,'attended');assert.equal(x.title,'Jährliche Unterweisung · Fahr- und Steuerpersonal / Gabelstaplerfahrer · Unterweisungsnachweis');});
test('existing theory certificate retains semantics',()=>{const x=draft('gabelstapler');assert.equal(x.kind,'exam');assert.equal(x.outcome,'passed');assert.ok(x.title.endsWith(' · Theorieprüfung'));});

test('requires an explicit annual field',()=>assert.throws(()=>C.prepare(participant,{course:'jaehrliche-unterweisung',completedAt:'2026-11-17',notification:'none'},'2026-11-18')));
test('leap date and latest non-revoked reminder per field',()=>{assert.equal(C.nextDue('2024-02-29'),'2025-02-28');const x=draft('jaehrliche-unterweisung');const rows=[{...x,completedAt:'2025-11-17'},{...x,completedAt:'2026-10-01',revokedAt:'2026-10-02'}];assert.equal(C.reminders(rows,'2026-11-18')[0].days,-1);assert.equal(C.reminders([...rows,{...x,completedAt:'2026-11-01'}],'2026-11-18').length,0);});

test('stage 2 can be selected independently or together with every annual field',()=>{
 const v={course:'jaehrliche-unterweisung',completedAt:'2026-11-17',notification:'none',annualStage2:'yes'};
 const only=C.prepare(participant,v,'2026-11-18');
 assert.equal(only.field,'Zusatzausbildung Stufe 2');
 assert.equal(only.title,'Jährliche Unterweisung · Zusatzausbildung Stufe 2 · Unterweisungsnachweis');
 assert.equal(only.kind,'instruction');assert.equal(only.outcome,'attended');
 assert.equal(C.annualField(only.title).id,'zusatzausbildung-stufe-2');
 assert.throws(()=>C.prepare(participant,{...v,field:'invalid'},'2026-11-18'));
 for(const f of C.fields){
  const x=C.prepare(participant,{...v,field:f.id},'2026-11-18');
  assert.equal(x.field,f.label+' + Zusatzausbildung Stufe 2');
  assert.ok(C.annualField(x.title));
  assert.equal(C.prepareSelection(participant,{...v,field:f.id},'2026-11-18').length,1);
 }
 const combined=C.prepare(participant,{...v,field:'gabelstapler'},'2026-11-18');
 const reminders=C.reminders([combined],'2027-11-01');
 assert.equal(reminders.length,2);
 assert.equal(C.prepare(participant,{...v,course:'gabelstapler'},'2026-11-18').kind,'exam');
});
