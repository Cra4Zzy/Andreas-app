'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const C=require('../dist/certificate-model.js');
const person={id:'test-person',name:'Test Person',role:'learner',email:'learner@example.com'};
const base={course:'gabelstapler',completedAt:'2026-11-20',notification:'email'};
const prepare=(values,p=person)=>C.prepare(p,{...base,...values},'2026-11-24');
test('participant address remains the default',()=>{const d=prepare({});assert.equal(d.email,person.email);assert.equal(d.alternateRecipient,false);});
test('explicit company recipient applies to this draft only',()=>{const d=prepare({recipientEmail:' office@example.org '});assert.equal(d.email,'office@example.org');assert.equal(d.alternateRecipient,true);assert.equal(person.email,'learner@example.com');});
test('company recipient can be used even if no account address exists',()=>{const d=prepare({recipientEmail:'office@example.org'},{...person,email:''});assert.equal(d.alternateRecipient,true);});
test('invalid and multiple recipients are rejected',()=>{for(const recipientEmail of ['','bad','a@example.org,b@example.org','a@example.org\r\nBcc:b@example.org','<a@example.org>'])assert.throws(()=>prepare({recipientEmail}));});
test('no-mail mode ignores recipient edits',()=>{const d=prepare({notification:'none',recipientEmail:'bad'});assert.equal(d.alternateRecipient,false);assert.equal(d.email,person.email);});

const manualProofs=[
 {course:'gabelstapler'},
 {course:'jaehrliche-unterweisung',field:'gabelstapler'},
 {course:'adr-unterweisung',proofType:'adr'}
];
test('manually entered participants without an email can receive all common PDF drafts without mail',()=>{
 const p={...person,email:'',hasAccount:false,registrationSource:'manual',birthDate:'1990-04-03'};
 for(const proof of manualProofs){
  const d=prepare({...proof,notification:'none'},p);
  assert.equal(d.student,p.id);
  assert.equal(d.email,'');
  assert.equal(d.notification,'none');
  assert.equal(d.alternateRecipient,false);
 }
 assert.equal(p.email,'');
});
test('explicit delivery to a manual contact address does not require a registered account',()=>{
 for(const marker of [{hasAccount:false},{registrationSource:'manual'},{hasAccount:false,registrationSource:'manual'}]){
  const p={...person,...marker,birthDate:'1990-04-03'};
  for(const proof of manualProofs){
   const d=prepare({...proof,notification:'email',recipientEmail:p.email},p);
   assert.equal(d.email,p.email);
   assert.equal(d.notification,'email');
   assert.equal(d.alternateRecipient,true);
  }
  assert.equal(p.email,person.email);
 }
});
test('manual contact details never imply delivery without an explicit email selection',()=>{
 const p={...person,hasAccount:false,registrationSource:'manual',birthDate:'1990-04-03'};
 for(const proof of manualProofs){
  const d=prepare({...proof,notification:'none',recipientEmail:'other@example.org'},p);
  assert.equal(d.notification,'none');
  assert.equal(d.email,p.email);
  assert.equal(d.alternateRecipient,false);
  assert.throws(()=>prepare({...proof,notification:'email',recipientEmail:''},p),/gültige Empfänger-E-Mail/);
 }
});

test('server distinguishes unconfirmed, missing, changed and explicitly approved recipient addresses',async()=>{
 const fs=require('node:fs'),{transformSync}=require('esbuild');
 const src=fs.readFileSync('backend/functions/abbate-certificates/index.ts','utf8');
 const helper=src.slice(src.indexOf('async function resolveMailRecipient('),src.indexOf('const safeMailErrors='));
 const js=transformSync('class Fault extends Error {constructor(message:string,public status=400){super(message)}}\n'+helper+';exports.resolveMailRecipient=resolveMailRecipient;', {loader:'ts',target:'es2022'}).code;
 const api={};new Function('exports',js)(api);
 const resolve=api.resolveMailRecipient,r={participant_id:'p'};
 const client=(user,error=null)=>({auth:{admin:{getUserById:async()=>({data:{user},error})}}});
 const email='learner@example.com';
 await assert.rejects(resolve(client({email,email_confirmed_at:null}),r,email,false),e=>e.status===409&&e.message.includes('noch nicht bestätigt'));
 await assert.rejects(resolve(client({email:null,email_confirmed_at:null}),r,email,false),/fehlt oder ist ungültig/);
 await assert.rejects(resolve(client({email:'changed@example.com',email_confirmed_at:'today'}),r,email,false),/hat sich geändert/);
 await assert.rejects(resolve(client(null,Error('unavailable')),r,email,false),/Teilnehmerkonto konnte nicht geprüft werden/);
 assert.equal(await resolve(client({email,email_confirmed_at:'today'}),r,email,false),email);
 assert.equal(await resolve(client({email,email_confirmed_at:null}),r,email,true),email);
 const manualDraft=prepare({recipientEmail:email},{...person,hasAccount:false,registrationSource:'manual'});
 const withoutAuth={auth:{admin:{getUserById:async()=>{throw Error('Manual participants have no Auth account');}}}};
 assert.equal(await resolve(withoutAuth,r,manualDraft.email,manualDraft.alternateRecipient),email);
});
