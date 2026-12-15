'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const code=fs.readFileSync('dist/backend.js','utf8');
const start=code.indexOf(' async function createParticipant(');
const end=code.indexOf(' async function setRole(',start);
assert.ok(start>=0&&end>start);
const create=new Function('me','client','fail','globalThis',code.slice(start,end)+';return createParticipant;');
const personCode=code.slice(code.indexOf(' const person='),code.indexOf(' let me=null;'));
const person=new Function(personCode+';return person;')();
const participant='22222222-2222-4222-8222-222222222222';
const requestId='33333333-3333-4333-8333-333333333333';
const admin={id:'11111111-1111-4111-8111-111111111111',school:'44444444-4444-4444-8444-444444444444',role:'admin',access:'active'};
const input={firstName:'Anna Maria',lastName:'von Müller',participantOrigin:'private',requestId};
function api(user=admin,response={data:participant,error:null}){
  const calls=[];
  const client={rpc:async(name,args)=>{calls.push({name,args});return response;}};
  Object.defineProperty(client,'auth',{get(){throw Error('Manual creation must never create or switch a login');}});
  return {calls,run:create(user,client,error=>{if(error)throw error;},{ABBATE_ACCOUNTS:{today:()=> '2026-12-15'}})};
}
test('manual participant can be saved without email or date, using the current admin school and no authentication action',async()=>{
  const a=api();
  assert.deepEqual(await a.run({...input,company:'ignored for private participant',school:'untrusted-school'}),{id:participant});
  assert.deepEqual(a.calls,[{name:'abbate_create_manual_participant',args:{
    p_school:admin.school,p_request_id:requestId,p_first_name:'Anna Maria',p_last_name:'von Müller',
    p_birth_date:null,p_origin:'private',p_company:null,p_email:null
  }}]);
});
test('retry keeps the same idempotency key and optional employer contact is not turned into a login',async()=>{
  const a=api();
  const values={...input,firstName:' Anna   Maria ',lastName:' von Müller ',birthDate:'1990-04-03',email:' office@example.test ',participantOrigin:'company',company:' Beispiel   GmbH '};
  const one=await a.run(values),two=await a.run(values);
  assert.deepEqual(one,two);
  assert.equal(a.calls[0].args.p_request_id,a.calls[1].args.p_request_id);
  assert.equal(a.calls[0].args.p_first_name,'Anna Maria');
  assert.equal(a.calls[0].args.p_email,'office@example.test');
  assert.equal(a.calls[0].args.p_company,'Beispiel GmbH');
  assert.equal(a.calls[0].args.p_birth_date,'1990-04-03');
});
test('invalid inputs never reach the mutation endpoint',async()=>{
  for(const patch of [
    {firstName:''},{lastName:''},{firstName:'A'.repeat(120)},
    {firstName:'Anna\nMaria'},{birthDate:'2026-02-31'},{birthDate:'2026-12-16'},
    {birthDate:'1899-01-01'},{birthDate:'2026-2-2'},
    {email:'not-an-email'},{email:'a@example.test\nBcc: other@example.test'},
    {participantOrigin:'unassigned'},{participantOrigin:'company',company:''},
    {participantOrigin:'agency',company:'A'.repeat(121)},{requestId:'new'}
  ]){
    const a=api();
    await assert.rejects(a.run({...input,...patch}),error=>error.code==='PARTICIPANT_INPUT');
    assert.equal(a.calls.length,0,JSON.stringify(patch));
  }
});
test('only an active signed-in administrator may start creation',async()=>{
  for(const user of [null,{...admin,role:'learner'},{...admin,role:'trainer'},{...admin,access:'paused'},{...admin,school:null}]){
    const a=api(user);
    await assert.rejects(a.run(input),/Administrator access required/);
    assert.equal(a.calls.length,0);
  }
});
test('server validation remains actionable and failure never pretends that creation succeeded',async()=>{
  const a=api(admin,{data:null,error:{code:'22023',message:'Bitte die Teilnehmerangaben prüfen.'}});
  await assert.rejects(a.run(input),error=>error.code==='PARTICIPANT_INPUT'&&error.message.includes('Teilnehmerangaben'));
  const b=api(admin,{data:null,error:{code:'42501',message:'Administrator access required'}});
  await assert.rejects(b.run(input),error=>error.code==='42501');
  const c=api(admin,{data:null,error:null});
  await assert.rejects(c.run(input),/no identifier/);
});
test('manual source and absent login survive state mapping, including optional contact email',()=>{
  const member={user_id:participant,school_id:admin.school,role:'learner',access_status:'pending',registration_source:'manual',auth_user_id:null,created_by:admin.id};
  for(const email of [null,'office@example.test']){
    const p=person(member,{display_name:'Anna von Müller',email,registered_at:'2026-12-15T12:00:00Z'});
    assert.equal(p.registrationSource,'manual');
    assert.equal(p.hasAccount,false);
    assert.equal(p.email,email||'');
    assert.equal(p.createdBy,admin.id);
    assert.equal(p.id,participant);
  }
  assert.equal(person({user_id:admin.id,role:'admin'},{}).hasAccount,true,'Older server data keeps registered accounts usable');
  assert.equal(person({user_id:admin.id,role:'admin',registration_source:'registered',auth_user_id:admin.id},{}).registrationSource,'registered');
});
