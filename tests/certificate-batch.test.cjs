'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const C=require('../dist/certificate-model.js');
const person={id:'synthetic',role:'learner',name:'Test Person',email:''};
const shared={completedAt:'2026-12-01',notification:'none'};
const forklift={course:'gabelstapler',examSelection:'yes',examPractice:'yes',practiceNote:'Nur unter Aufsicht fahren.'};
const crane={course:'krane',examSelection:'yes',examTheory:'yes'};
const batch=(parts,extra={})=>C.prepareBatch(person,{...shared,...extra},parts,shared.completedAt);
test('one entry produces separate proofs with independent printed notes and delivery',()=>{
  const drafts=batch([forklift,crane],{notification:'email',recipientEmail:'office@example.invalid'});
  assert.deepEqual(drafts.map(d=>[d.title,d.certificateNote]),[
    ['Fahr- und Steuerpersonal / Gabelstaplerfahrer · Praxisprüfung','Nur unter Aufsicht fahren.'],
    ['Krane · Theorieprüfung',undefined]
  ]);
  assert.ok(drafts.every(d=>d.student===person.id&&d.completedAt===shared.completedAt&&d.email==='office@example.invalid'&&d.alternateRecipient));
  assert.deepEqual(C.deliveryGroups(drafts).map(g=>g.length),[1,1]);
});
test('both exams use separate notes and only the same subject shares a message',()=>{
  const drafts=batch([{...forklift,examTheory:'yes',certificateNote:'Theorie'},{...crane,examPractice:'yes'}]);
  assert.deepEqual(drafts.map(d=>d.certificateNote),['Theorie',forklift.practiceNote,undefined,undefined]);
  assert.deepEqual(C.deliveryGroups(drafts).map(g=>g.map(d=>d.course)),[['gabelstapler','gabelstapler'],['krane','krane']]);
});
test('duplicate proofs, missing results and invalid additions fail the whole preparation',()=>{
  assert.throws(()=>batch([crane,crane]),/doppelt/);
  assert.throws(()=>batch([crane,{...forklift,examPractice:''}]),/mindestens/);
  for(const certificateNote of ['a'.repeat(121),'a\nb','x\u202ey',{}])assert.throws(()=>batch([forklift,{...crane,certificateNote}]),/Zusatz/);
  assert.equal(batch([{...crane,practiceNote:'Invisible',certificateNote:'  '}])[0].certificateNote,undefined);
});
test('annual fields and Stage 2 have independent content, templates retain their own checks',()=>{
  const annual={course:'jaehrliche-unterweisung',field:'krane',annualStage2:'yes',certificateNote:'Halle A'};
  const ds=batch([annual,{course:annual.course,field:'gabelstapler'}]);
  assert.deepEqual(ds.map(d=>d.kind),['instruction','instruction']);
  assert.match(ds[0].title,/Stufe 2/);
  assert.doesNotMatch(ds[1].title,/Stufe 2/);
  assert.equal(ds[1].certificateNote,undefined);
  assert.throws(()=>batch([forklift,{course:'brandschutzhelfer',proofType:'fire'}]));
});
test('preflight refuses an already issued PDF before adding a record and reuses an existing unissued pass',async()=>{
  const src=require('node:fs').readFileSync('dist/portal.js','utf8');
  const drafts=batch([forklift,crane]),me={id:'a',school:'s',role:'admin'};
  const snapshot={students:[person],completions:[{...drafts[1],id:'existing'}],me};
  const certificates=[{completion_id:'existing',invalidated_at:null}];
  const plan=new Function('B','M','state','certCall','uuid','certRecords',src.slice(src.indexOf('  async function planCertificates('),src.indexOf('  function certificateOptions('))+';return planCertificates;')(
    {state:async()=>snapshot},require('../dist/konten-model.js'),snapshot,async()=>({certificates}),()=> 'synthetic',new Map());
  await assert.rejects(plan(drafts,true),/bereits ausgestellt/);
  certificates.length=0;
  assert.deepEqual((await plan(drafts,true)).map(p=>p.existing?.id),[undefined,'existing']);
  await assert.rejects(plan(drafts,false),/bereits im Schulungspass/);
  assert.equal(snapshot.completions.length,1);
});
