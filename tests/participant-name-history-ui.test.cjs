'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const portal=fs.readFileSync('dist/portal.js','utf8'),backend=fs.readFileSync('dist/backend.js','utf8');
const safeSource=portal.slice(portal.indexOf('  const safe=value=>'),portal.indexOf('\n',portal.indexOf('  const safe=value=>')));
const historySource=portal.slice(portal.indexOf('  function nameEditorPanel('),portal.indexOf('  function detail('));
const makeHistory=new Function('env',`
  ${safeSource}
  let state=env.state,selected=env.selected;
  const root=env.root,B=env.backend;
  ${historySource}
  return {nameEditorPanel,nameHistoryEntry,nameHistoryMarkup,loadNameHistory,
    setState(value){state=value;},setSelected(value){selected=value;}};
`);
const admin={id:'admin-a',school:'school-a',role:'admin'};
const change=(overrides={})=>({id:1,previous_name:'Alex Beispiel',new_name:'Alexander Beispiel',changed_at:'2026-12-15T13:40:00Z',changed_by:'Anna Verwaltung',...overrides});
function node(id){return {dataset:{nameHistory:id},innerHTML:'',attributes:{},setAttribute(key,value){this.attributes[key]=value;}};}
function fixture(me=admin){
  const pending=[],env={state:{me},selected:'person-a',target:node('person-a')};
  env.root={querySelector:()=>env.target};
  env.backend={nameHistory(id){return new Promise((resolve,reject)=>pending.push({id,resolve,reject}));}};
  return {...env,env,pending,ui:makeHistory(env)};
}

test('name history renders escaped names, actor and a Berlin timestamp without HTML injection',()=>{
  const {ui}=fixture();
  const html=ui.nameHistoryMarkup([change({previous_name:'<img src=x onerror=alert(1)>',new_name:'Alex & "Beispiel"',changed_by:"<script>Anna O'Neil</script>"})]);
  assert.match(html,/&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(html,/Alex &amp; &quot;Beispiel&quot;/);
  assert.match(html,/&lt;script&gt;Anna O&#39;Neil&lt;\/script&gt;/);
  assert.doesNotMatch(html,/<img|<script/);
  assert.match(html,/<time datetime="2026-12-15T13:40:00\.000Z">15\.12\.2026, 14:40 Uhr<\/time>/);
  assert.match(html,/Bisheriger Name/);assert.match(html,/Geändert in/);
  const editor=ui.nameEditorPanel({id:'person-"<a>',name:'Alex "<b>"'});
  assert.match(editor,/data-name-history="person-&quot;&lt;a&gt;"/);
  assert.match(editor,/value="Alex &quot;&lt;b&gt;&quot;"/);
});

test('the most recent change is visible, older changes collapse, and missing metadata stays explicit',()=>{
  const {ui}=fixture();
  const html=ui.nameHistoryMarkup([change({new_name:'Aktueller Name'}),change({id:0,new_name:'Früherer Name'})]);
  assert.match(html,/2 Änderungen/);
  assert.ok(html.indexOf('Aktueller Name')<html.indexOf('<details'));
  assert.ok(html.indexOf('Früherer Name')>html.indexOf('<details'));
  assert.match(html,/<details class="abbate-name-history-older"><summary>Frühere Änderungen anzeigen \(1\)/);
  assert.doesNotMatch(html,/<details[^>]+\bopen\b/);
  const single=ui.nameHistoryMarkup([change({changed_by:null,changed_at:null})]);
  assert.match(single,/1 Änderung/);assert.doesNotMatch(single,/<details/);
  assert.match(single,/Datum nicht verfügbar/);
  assert.match(single,/Administratorkonto nicht mehr verfügbar/);
  assert.doesNotMatch(single,/Invalid Date|null/);
});

test('history loading distinguishes an empty successful result from a retryable failure',async()=>{
  const f=fixture(),first=f.ui.loadNameHistory();
  assert.equal(f.pending[0].id,'person-a');
  assert.equal(f.target.attributes['aria-busy'],'true');
  assert.match(f.target.innerHTML,/wird geladen/);
  f.pending[0].reject(Error('temporary failure'));await first;
  assert.match(f.target.innerHTML,/konnte nicht geladen werden/);
  assert.match(f.target.innerHTML,/data-name-history-retry/);
  assert.doesNotMatch(f.target.innerHTML,/keine Namensänderung/);
  assert.equal(f.target.attributes['aria-busy'],'false');
  const retry=f.ui.loadNameHistory();
  assert.doesNotMatch(f.target.innerHTML,/konnte nicht geladen werden/);
  f.pending[1].resolve([]);await retry;
  assert.match(f.target.innerHTML,/Bisher keine Namensänderung protokolliert/);
  assert.doesNotMatch(f.target.innerHTML,/data-name-history-retry/);
  assert.equal(f.target.attributes['aria-busy'],'false');
});

test('late responses cannot display another participant’s name history',async()=>{
  const f=fixture(),first=f.ui.loadNameHistory(),oldTarget=f.target;
  f.env.target=node('person-b');f.ui.setSelected('person-b');
  const second=f.ui.loadNameHistory();
  f.pending[1].resolve([change({new_name:'Zweiter Teilnehmer'})]);await second;
  f.pending[0].resolve([change({new_name:'Erster Teilnehmer'})]);await first;
  assert.match(f.env.target.innerHTML,/Zweiter Teilnehmer/);
  assert.doesNotMatch(f.env.target.innerHTML,/Erster Teilnehmer/);
  assert.doesNotMatch(oldTarget.innerHTML,/Erster Teilnehmer/);
  assert.equal(f.env.target.attributes['aria-busy'],'false');
});

test('an earlier failure cannot replace a newer result for the same participant',async()=>{
  const f=fixture(),first=f.ui.loadNameHistory(),second=f.ui.loadNameHistory();
  f.pending[1].resolve([change({new_name:'Neuester Name'})]);await second;
  f.pending[0].reject(Error('stale failed request'));await first;
  assert.match(f.target.innerHTML,/Neuester Name/);
  assert.doesNotMatch(f.target.innerHTML,/konnte nicht geladen werden/);
  assert.equal(f.target.attributes['aria-busy'],'false');
});

test('history is not rendered after a page replacement, sign-out or changed admin scope',async()=>{
  for(const leave of [
    f=>{f.env.target=node('person-a');},
    f=>{f.env.target=null;},
    f=>f.ui.setSelected('person-b'),
    f=>f.ui.setState({me:null}),
    f=>f.ui.setState({me:{...admin,id:'admin-b'}}),
    f=>f.ui.setState({me:{...admin,school:'school-b'}}),
    f=>f.ui.setState({me:{...admin,role:'trainer'}})
  ]){
    const f=fixture(),request=f.ui.loadNameHistory(),original=f.target;
    leave(f);f.pending[0].resolve([change({new_name:'Vertraulicher Name'})]);await request;
    assert.doesNotMatch(original.innerHTML,/Vertraulicher Name/);
    if(f.env.target)assert.doesNotMatch(f.env.target.innerHTML,/Vertraulicher Name/);
  }
});

test('non-admin users do not receive a name editor or trigger history requests',async()=>{
  for(const me of [null,{...admin,role:'learner'},{...admin,role:'trainer'}]){
    const f=fixture(me);
    assert.equal(f.ui.nameEditorPanel({id:'person-a',name:'Alex Beispiel'}),'');
    await f.ui.loadNameHistory();assert.equal(f.pending.length,0);
  }
});

test('the backend adapter scopes history to the signed-in school and preserves RPC errors',async()=>{
  const source=backend.slice(backend.indexOf(' async function nameHistory('),backend.indexOf(' async function setCompany('));
  const pages=backend.slice(backend.indexOf(' async function allPages('),backend.indexOf(' async function state('));
  const get=new Function('me','client','fail',pages+source+'return nameHistory;');
  const calls=[],ranges=[],orders=[],rows=Array.from({length:205},(_,i)=>change({id:205-i}));
  const client={rpc(...args){calls.push(args);return {
    order(...order){orders.push(order);return this;},
    async range(start,end){ranges.push([start,end]);return {data:rows.slice(start,end+1),error:null};}
  };}};
  const fail=error=>{if(error)throw error;};
  assert.deepEqual(await get(admin,client,fail)('person-a'),rows);
  assert.equal(calls.length,2);
  for(const call of calls)assert.deepEqual(call,['abbate_admin_participant_name_history',{p_school:'school-a',p_target:'person-a'}]);
  assert.deepEqual(ranges,[[0,199],[200,399]]);
  assert.deepEqual(orders.slice(0,2),[['changed_at',{ascending:false}],['id',{ascending:false}]]);
  for(const me of [null,{...admin,school:null},{...admin,role:'learner'},{...admin,role:'trainer'}]){
    await assert.rejects(get(me,client,fail)('person-a'),/Administrator access required/);
  }
  assert.equal(calls.length,2);
  const denied=Error('access denied');
  const errorClient={rpc(){return {order(){return this;},range:async()=>({data:null,error:denied})};}};
  await assert.rejects(get(admin,errorClient,fail)('person-a'),error=>error===denied);
});

test('successful name correction reloads state and re-renders the admin view and history',async()=>{
  const source=portal.slice(portal.indexOf("      if(form.id==='admin-name-form'){"),portal.indexOf("      else if(form.id==='admin-birth-date-form')"));
  const AsyncFunction=Object.getPrototypeOf(async()=>{}).constructor;
  const submit=new AsyncFunction('form','values','state','selected','B','confirm','load','admin','notice',source);
  const steps=[],snapshot={me:admin,students:[{id:'person-a',name:'Alex Beispiel',role:'learner'}]};
  await submit({id:'admin-name-form'},{fullName:'Alexander Beispiel'},snapshot,'person-a',
    {async setName(id,name){steps.push(['save',id,name]);return 0;}},()=>true,
    async()=>steps.push(['reload']),()=>steps.push(['render']),message=>steps.push(['notice',message]));
  assert.deepEqual(steps.slice(0,3),[['save','person-a','Alexander Beispiel'],['reload'],['render']]);
  assert.match(steps[3][1],/Namensverlauf/);
  const detail=portal.slice(portal.indexOf('  function renderDetail('),portal.indexOf('  function annualOverview('));
  const adminView=portal.slice(portal.indexOf('  function admin(){'),portal.indexOf('  function failure('));
  assert.match(detail,/void loadNameHistory\(\)/);
  assert.match(adminView,/void loadNameHistory\(\)/);
  const retryStart=portal.indexOf("    if(event.target.closest('[data-name-history-retry]'))");
  const onRetry=new AsyncFunction('event','loadNameHistory',portal.slice(retryStart,portal.indexOf('\n',retryStart)));
  let reloads=0;
  await onRetry({target:{closest:selector=>selector==='[data-name-history-retry]'?{}:null}},async()=>reloads++);
  assert.equal(reloads,1);
});
