'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {transformSync}=require('esbuild');
const read=f=>fs.readFileSync(f,'utf8');
const backend=read('dist/backend.js');
const methods=backend.slice(backend.indexOf(' function loginEmail('),backend.indexOf(' async function reauthenticate('));
const compiled=transformSync(read('supabase/functions/abbate-activate-learner/index.ts'),{loader:'ts'}).code;
test('one-time access uses a digest, a server-selected identity and the permanent password only',async()=>{
 const id=crypto.randomUUID(),school=crypto.randomUUID();
 const username='AB-1A23-5678-90AB';
 let digest,handler,linked=false,lease,updates=0;
 const api=Function('client','me','fail',methods+';return {loginEmail,issueLearnerLogin}')({
  async rpc(name,input){
   assert.equal(name,'abbate_issue_learner_start');assert.equal(input.p_target,id);
   digest=input.p_digest;assert.match(digest,/^[0-9a-f]{64}$/);
   return {data:{username,expiresAt:'2026-12-22'}};
  }
 },{role:'admin',school,access:'active'},err=>{if(err)throw err;});
 const password=crypto.randomUUID();
 const Deno={env:{get:k=>k==='SUPABASE_URL'?'https://test.invalid':'test'},serve:fn=>handler=fn};
 Function('Deno','fetch',compiled)(Deno,async(url,request)=>{
  const body=JSON.parse(request.body);
  if(url.endsWith('/rpc/abbate_redeem_learner_start')){
   if(body.p_digest!==digest||body.p_name!==username)return Response.json(null);
   if(body.p_step==='claim'){lease=body.p_claim;return Response.json({id,linked});}
   assert.equal(body.p_step,'finish');assert.equal(body.p_claim,lease);
   digest=null;linked=true;return Response.json({activated:true});
  }
  assert.equal(body.password,password);
  assert.equal(url,'https://test.invalid/auth/v1/admin/users'+(linked?'/'+id:''));
  if(linked)assert.deepEqual(Object.keys(body),['password']);
  else {assert.equal(body.id,id);assert.equal(body.email,api.loginEmail(username));assert.equal(body.email_confirm,true);}
  updates++;return Response.json({id,email:api.loginEmail(username)});
 });
 const send=async (starter,pass=password)=>handler(new Request('https://test.invalid',{
  method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username,starter,password:pass,id:crypto.randomUUID()})
 }));
 for(const reset of [false,true]){
   const {starter}=await api.issueLearnerLogin(id,reset);
   assert.equal((await send(starter,'short')).status,400);
   const response=await send(starter);
   assert.deepEqual(await response.json(),{code:'activated'});
   assert.equal((await send(starter)).status,400);
 }
 assert.equal(updates,2);
 assert.equal(api.loginEmail('person@example.test'),'person@example.test');
 assert.equal(api.loginEmail(username.toLowerCase()),api.loginEmail(username));
});
