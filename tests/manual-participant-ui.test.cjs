'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {webcrypto}=require('node:crypto');
const accounts=require('../dist/konten-model.js');

const source=fs.readFileSync('dist/portal.js','utf8');
function section(start,end){
  const first=source.indexOf(start),last=source.indexOf(end,first);
  assert.ok(first>=0&&last>first,'Expected portal section: '+start);
  return source.slice(first,last);
}
const createSource=[
  section('  function validBirthDate(','  function birthDateField('),
  section('  function syncParticipantOrigin(','  function participantOriginData('),
  section('  function participantOriginData(','  function originFilterMarkup('),
  section('  function registrationEmailProblem(','  function registrationEmailServerProblem('),
  section('  function registrationNames(','  function syncAuthNavigation('),
  section('  function participantEntryData(','  function admin()')
].join('\n');
const directorySource=[
  section('  function personStatus(','  function recordCard('),
  section('  function originLabel(','  function filterIssuedCertificates('),
  section('  function matchesAccountStatus(','  let certificateDraft=')
].join('\n');

function scene({role='admin',create,refresh}={}){
  const requests=[],notices=[],focuses=[],listeners={},closeButtons=[{disabled:false},{disabled:false}];
  const error={textContent:'',focus:()=>focuses.push('error')},status={textContent:''};
  const fields={disabled:false},save={disabled:false,textContent:'Teilnehmer speichern',focus:()=>focuses.push('save')};
  const firstName={focus:()=>focuses.push('firstName')};
  const attributes=new Map();
  const form={
    dataset:{},isConnected:true,
    values:{firstName:'  Anna  Maria ',lastName:' Beispiel ',birthDate:'',email:'',participantOrigin:'private',company:''},
    reset(){this.values={firstName:'',lastName:'',birthDate:'',email:'',participantOrigin:'',company:''};},
    reportValidity:()=>true,
    setAttribute:(name,value)=>attributes.set(name,value),
    removeAttribute:name=>attributes.delete(name),
    querySelector(selector){return ({
      '#participant-create-error':error,'[data-participant-create-status]':status,
      '[data-participant-fields]':fields,'[data-participant-create-save]':save,
      '[data-participant-create-discard]':closeButtons[1],
      '[name="firstName"]':firstName
    })[selector]||null;},
    closest:()=>dialog
  };
  const dialog={
    open:false,returnValue:'',attributes:new Map(),
    querySelector:selector=>selector==='#participant-create-form'?form:null,
    querySelectorAll:()=>closeButtons,
    addEventListener:(name,fn)=>listeners[name]=fn,
    setAttribute(name,value){this.attributes.set(name,value);},
    removeAttribute(name){this.attributes.delete(name);},
    showModal(){this.open=true;},
    close(value=''){this.open=false;this.returnValue=value;listeners.close?.();}
  };
  let renderCount=0,refreshCount=0,context;
  const created={id:'manual-1',name:'Anna Maria Beispiel',email:'',birthDate:'',participantOrigin:'private',company:'',
    role:'learner',registrationSource:'manual',hasAccount:false,access:'paused',payment:'open'};
  context={
    state:{me:{id:'staff',role,access:'active'},students:[],completions:[]},
    selected:'previous',search:'previous query',filter:'active',originFilter:'company',view:'admin',
    safe:value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),
    M:{...accounts,today:()=> '2026-12-15'},
    B:{
      async createParticipant(input){requests.push({...input});return create?create(input,requests.length):{id:created.id};},
      message:err=>'Server: '+err.message,
      client:{auth:new Proxy({}, {get(){throw Error('Manual entries must never call Auth.');}})}
    },
    crypto:webcrypto,
    FormData:class{constructor(entry){assert.equal(entry,form);assert.equal(fields.disabled,false);return Object.entries(entry.values);}},
    root:{querySelector:selector=>selector==='#participant-create-dialog'?dialog:selector==='#account-detail'?{focus:()=>focuses.push('detail')}:null},
    async load(){refreshCount++;if(refresh)await refresh(refreshCount);context.state.students=[created];},
    admin:()=>{renderCount++;},notice:message=>notices.push(message),requestAnimationFrame:fn=>fn(),
    canManageRoles:()=>true,paymentPanel:()=>'',paymentBadge:()=>'',
    certificatePanel:()=>'',annualCertificatePanel:()=>'',adrCertificatePanel:()=>'',
    birthDateField:()=>'',participantOriginFields:()=>'',recordCard:()=>'',
    document:{querySelector:()=>null},window:{matchMedia:()=>({matches:false})}
  };
  vm.createContext(context);
  vm.runInContext(createSource+'\n'+directorySource,context,{timeout:1000});
  return {context,form,dialog,fields,save,error,status,attributes,requests,notices,focuses,listeners,closeButtons,
    renders:()=>renderCount,refreshes:()=>refreshCount,created};
}

test('manual creation accepts missing email and birthday, preserves separate normalized names and clears old list filters',async()=>{
  const s=scene();
  s.context.openParticipantCreate({isConnected:true,focus:()=>{}});
  await s.context.saveParticipantCreate(s.form);
  assert.equal(s.requests.length,1);
  assert.deepEqual(s.requests[0],{firstName:'Anna Maria',lastName:'Beispiel',birthDate:'',email:'',participantOrigin:'private',company:'',requestId:s.form.dataset.requestId});
  assert.match(s.requests[0].requestId,/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i);
  assert.equal(s.context.selected,'manual-1');
  assert.equal(s.context.search,'');assert.equal(s.context.filter,'all');assert.equal(s.context.originFilter,'all');
  assert.equal(s.renders(),1);assert.equal(s.dialog.returnValue,'created');
  assert.match(s.notices[0],/Selbst eingetragen/);assert.ok(s.focuses.includes('detail'));
});

test('browsers without crypto.randomUUID still send a valid random UUID v4',()=>{
  const s=scene();s.context.crypto={getRandomValues:bytes=>webcrypto.getRandomValues(bytes)};
  const first=s.context.participantRequestId(),second=s.context.participantRequestId();
  assert.match(first,/^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i);
  assert.notEqual(first,second);
});

test('a pending save blocks duplicate submits, field edits, Cancel and Escape',async()=>{
  let release;
  const s=scene({create:()=>new Promise(resolve=>{release=()=>resolve({id:'manual-1'});})});
  s.context.wireParticipantCreate();s.context.openParticipantCreate({isConnected:true,focus:()=>{}});
  const saving=s.context.saveParticipantCreate(s.form);
  assert.equal(s.form.dataset.busy,'true');assert.equal(s.fields.disabled,true);
  assert.equal(s.save.disabled,true);assert.ok(s.closeButtons.every(button=>button.disabled));
  await s.context.saveParticipantCreate(s.form);assert.equal(s.requests.length,1);
  s.context.closeParticipantCreate();assert.equal(s.dialog.open,true);
  let prevented=false;s.listeners.cancel({preventDefault:()=>{prevented=true;}});assert.equal(prevented,true);
  release();await saving;
  assert.equal(s.requests.length,1);assert.equal(s.form.dataset.busy,undefined);
  assert.equal(s.attributes.has('aria-busy'),false);
});

test('a failed save keeps the entered details and request ID so a retry cannot add a second participant',async()=>{
  const s=scene({create:(_,attempt)=>attempt===1?Promise.reject(Error('network')):{id:'manual-1'}});
  const before=JSON.stringify(s.form.values);
  s.context.openParticipantCreate({isConnected:true,focus:()=>{}});
  await s.context.saveParticipantCreate(s.form);
  const requestId=s.form.dataset.requestId;
  assert.equal(JSON.stringify(s.form.values),before);assert.equal(s.form.dataset.createdId,undefined);
  assert.equal(s.fields.disabled,false);assert.equal(s.save.disabled,false);
  assert.ok(s.closeButtons.every(button=>!button.disabled));assert.match(s.error.textContent,/network/);
  s.context.closeParticipantCreate();s.context.openParticipantCreate({isConnected:true,focus:()=>{}});
  assert.equal(s.form.dataset.requestId,requestId);
  await s.context.saveParticipantCreate(s.form);
  assert.equal(s.requests.length,2);assert.equal(s.requests[1].requestId,s.requests[0].requestId);
  assert.equal(s.context.selected,'manual-1');
});

test('explicitly discarding an unsaved draft clears its fields and starts a fresh request on reopening',async()=>{
  const s=scene({create:()=>Promise.reject(Error('network'))});
  s.context.openParticipantCreate({isConnected:true,focus:()=>{}});
  await s.context.saveParticipantCreate(s.form);
  const previous=s.form.dataset.requestId;
  s.context.closeParticipantCreate(true);
  assert.equal(s.form.dataset.requestId,undefined);assert.equal(s.form.values.firstName,'');
  assert.equal(s.form.values.email,'');assert.equal(s.error.textContent,'');
  s.context.openParticipantCreate({isConnected:true,focus:()=>{}});
  assert.notEqual(s.form.dataset.requestId,previous);
});

test('a saved participant survives a failed refresh; retry only reloads the list',async()=>{
  const s=scene({refresh:attempt=>{if(attempt===1)throw Error('network');}});
  await s.context.saveParticipantCreate(s.form);
  assert.equal(s.requests.length,1);assert.equal(s.form.dataset.createdId,'manual-1');
  assert.equal(s.fields.disabled,true);assert.equal(s.save.textContent,'Teilnehmer anzeigen');
  assert.equal(s.closeButtons[1].textContent,'Schließen');
  assert.match(s.error.textContent,/Teilnehmer ist gespeichert/);
  s.context.closeParticipantCreate(true);
  assert.equal(s.form.dataset.createdId,'manual-1','Closing a saved entry must not pretend to discard it');
  await s.context.saveParticipantCreate(s.form);
  assert.equal(s.requests.length,1);assert.equal(s.refreshes(),2);assert.equal(s.context.selected,'manual-1');
});

test('validation only requires participant identity and participation type; supplied optional data must be valid',async()=>{
  for(const values of [
    {firstName:'   '},{lastName:''},{participantOrigin:''},{participantOrigin:'company',company:''},
    {birthDate:'2026-02-31'},{birthDate:'2026-12-16'},{email:'broken-address'}
  ]){
    const s=scene();Object.assign(s.form.values,values);
    await s.context.saveParticipantCreate(s.form);
    assert.equal(s.requests.length,0,JSON.stringify(values));
    assert.ok(s.error.textContent);assert.equal(s.fields.disabled,false);
  }
  const s=scene();Object.assign(s.form.values,{participantOrigin:'company',company:'Beispiel GmbH',email:'office@example.test',birthDate:'1990-04-03'});
  s.context.state.students=[{email:'office@example.test',id:'another-person'}];
  await s.context.saveParticipantCreate(s.form);
  assert.equal(s.requests.length,1,'A shared business contact email is allowed');
  assert.equal(s.requests[0].email,'office@example.test');assert.equal(s.requests[0].company,'Beispiel GmbH');
});

test('non-admin users cannot open or submit the creation workflow',async()=>{
  for(const role of ['trainer','learner']){
    const s=scene({role});
    assert.equal(s.context.participantCreateDialog(),'');
    s.context.openParticipantCreate({});assert.equal(s.dialog.open,false);
    await s.context.saveParticipantCreate(s.form);
    assert.equal(s.requests.length,0);assert.match(s.error.textContent,/Administrator/);
  }
});

test('manual entries keep their marker in the list, detail and mobile picker without account controls',()=>{
  const s=scene(),p=s.created;
  s.context.state.students=[p];s.context.selected=p.id;s.context.search='';s.context.filter='all';s.context.originFilter='all';
  assert.match(s.context.peopleList(),/Selbst eingetragen/);assert.match(s.context.peopleList(),/Ohne E-Mail-Adresse/);
  assert.match(s.context.pickerLabel(),/Selbst eingetragen/);assert.doesNotMatch(s.context.pickerLabel(),/Name oder E-Mail/);
  const detail=s.context.detail();
  assert.match(detail,/Selbst eingetragen/);assert.match(detail,/Ohne Lernkonto/);
  assert.doesNotMatch(detail,/id="access-form"|id="role-form"/);
  assert.match(detail,/Teilnehmer endgültig löschen/);assert.match(detail,/id="delete-password"/);
  assert.match(detail,/id="record-form"/);assert.match(detail,/Eintrag speichern/);
  const registered={...p,registrationSource:'registered',hasAccount:true,email:'anna@example.test'};
  s.context.state.students=[registered];
  assert.match(s.context.detail(),/id="access-form"/);assert.match(s.context.detail(),/id="role-form"/);
  assert.match(s.context.detail(),/data-delete-open/);assert.doesNotMatch(s.context.detail(),/Selbst eingetragen/);
});

test('manual participants have their own filter and never inflate active or blocked account counts',()=>{
  const s=scene(),p={...s.created,access:'active'};
  assert.equal(s.context.matchesAccountStatus(p,'all'),true);
  assert.equal(s.context.matchesAccountStatus(p,'manual'),true);
  assert.equal(s.context.matchesAccountStatus(p,'active'),false);
  assert.equal(s.context.matchesAccountStatus(p,'inactive'),false);
  assert.equal(s.context.participantHasAccount({...p,hasAccount:true}),false,'The server-controlled manual source wins over contradictory client data');
  assert.equal(s.context.matchesAccountStatus(p,'payment:open'),true);
  s.context.state.students=[p];s.context.filter='manual';s.context.search='selbst eingetragen';s.context.originFilter='all';
  assert.equal(s.context.people().length,1);
});

test('manual dialog does not require email, birthday, credentials or accepting terms for someone else',()=>{
  const s=scene(),html=s.context.participantCreateDialog();
  const email=html.match(/<input name="email"[^>]*>/)?.[0],birthday=html.match(/<input name="birthDate"[^>]*>/)?.[0];
  assert.ok(email&&birthday);assert.doesNotMatch(email,/required/);assert.doesNotMatch(birthday,/required/);
  assert.doesNotMatch(html,/name="password"|termsAccepted|signUp/);
  assert.match(html,/Selbst eingetragen/);assert.match(html,/keinen eigenen Lernzugang/);
  assert.match(source,/participant-create-form'\)\{event\.preventDefault\(\);await saveParticipantCreate\(form\);return;/);
});
