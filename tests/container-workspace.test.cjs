'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('dist/container.js','utf8');
const read=f=>fs.readFileSync('dist/'+f,'utf8');

test('Switch is scoped to administration, with a same-tab path back',()=>{
 assert.match(read('portal.js'),/const workspace=state\.me\.role==='admin'\?.*href="\.\/container\.html"/);
 assert.match(source,/href="\.\/verwaltung\.html"/);
 assert.doesNotMatch(source,/localStorage|sessionStorage|abbate_completions|abbate_certificates|abbate_profiles|\.from\([^)]*\)\.delete\(/);
});
async function open(role,allowed=true,accepted=true){
 const calls=[];
 const el={addEventListener(){},close(){},replaceChildren(){},querySelector(){return {querySelector(){return null}}}};
 const identity={role,id:'local',school:'test-school',name:'<Test>'};
 const backend={identity:async()=>identity,isStaff:()=>allowed,termsAccepted:async()=>accepted,
  client:{auth:{onAuthStateChange(){}},from(table){calls.push(table);return {
   select(){return this},eq(k,v){assert.equal(k,'school_id');assert.equal(v,identity.school);return this},
   order(){return this},range(){return Promise.resolve({data:[]})}
  }}}};
 const context={window:el,document:{body:{classList:{add(){},remove(){}}},querySelector(){return el},addEventListener(){}},clearTimeout,setTimeout,ABBATE_BACKEND:backend};
 vm.runInNewContext(source,context);await new Promise(r=>setImmediate(r));return {calls,html:el.innerHTML};
}
test('Direct access with insufficient rights does not query any inspection data',async()=>{
 for(const args of [['learner'],['trainer'],['admin',false],['admin',true,false]]){
  const view=await open(...args);
  assert.deepEqual(view.calls,[]);assert.match(view.html,/Zur Verwaltung und Anmeldung/);
 }
});
test('Empty admin workspace requests only school-specific container data and escapes text',async()=>{
 const {calls,html}=await open('admin');
 assert.equal(new Set(calls).size,8);
 assert.ok(calls.every(t=>t.startsWith('abbate_container_')));
 assert.match(html,/Kunden anlegen/);assert.match(html,/&lt;Test&gt;/);
});

