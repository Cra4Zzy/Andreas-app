'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const portal=fs.readFileSync(path.join(__dirname,'../dist/portal.js'),'utf8');
const start=portal.indexOf('  function syncAuthNavigation(){');
const end=portal.indexOf('  function registrationComplete(email){',start);
assert.ok(start>=0&&end>start,'Account-entry functions must be available to execute');
const entryCode=portal.slice(start,end);

// Only the DOM surface used by entry navigation is modelled here. The real
// markup/layout is checked in the browser; these tests exercise state changes,
// retained form nodes, focus and in-flight request guards without a DOM package.
function scene({view='login',me=null,mounted=true,hash='',search=''}={}){
  let entry=null,writes=0,html='',focused=null;
  const scrolls=[];
  function makeEntry(){
    const forms={
      login:{dataset:{},fields:{email:{value:''},password:{value:''}}},
      register:{dataset:{},fields:{
        firstName:{value:''},lastName:{value:''},birthDate:{value:''},
        email:{value:''},password:{value:''},participantOrigin:{value:''},
        company:{value:'',required:false,disabled:true},termsAccepted:{checked:false}
      }}
    };
    const panels=['choice','login','register'].map(mode=>({
      dataset:{authPanel:mode},hidden:mode!=='choice',scrollIntoView:()=>{scrolls.push(mode);},
      title:{
        focus:()=>{focused=mode;},
        scrollIntoView:()=>{scrolls.push(mode);}
      }
    }));
    const buttons=['register','login','choice','register','choice','login']
      .map(mode=>({dataset:{authView:mode},disabled:false}));
    const busyForm=()=>Object.values(forms).find(form=>form.dataset.busy==='true')||null;
    return {
      dataset:{authScreen:'choice'},forms,panels,buttons,
      querySelector(selector){
        if(selector==='form[data-busy="true"]')return busyForm();
        const title=selector.match(/^\[data-auth-panel="(choice|login|register)"\] \[data-auth-title\]$/);
        if(title)return panels.find(panel=>panel.dataset.authPanel===title[1]).title;
        const panel=selector.match(/^\[data-auth-panel="(choice|login|register)"\]$/);
        if(panel)return panels.find(item=>item.dataset.authPanel===panel[1]);
        throw Error('Unsupported entry selector: '+selector);
      },
      querySelectorAll(selector){
        if(selector==='[data-auth-panel]')return panels;
        throw Error('Unsupported entry collection: '+selector);
      }
    };
  }
  if(mounted)entry=makeEntry();
  const root={
    get innerHTML(){return html;},
    set innerHTML(value){html=value;writes++;entry=makeEntry();},
    querySelector(selector){
      if(selector==='[data-auth-entry]')return entry;
      if(selector==='[data-auth-entry] form[data-busy="true"]')
        return entry?.querySelector('form[data-busy="true"]')||null;
      throw Error('Unsupported root selector: '+selector);
    },
    querySelectorAll(selector){
      if(selector==='button[data-auth-view]')return entry?.buttons||[];
      throw Error('Unsupported root collection: '+selector);
    }
  };
  const forbiddenStorage=new Proxy({}, {get(){throw Error('Account-entry navigation must not persist credentials');}});
  const context={
    root,view,state:{me},resendBusy:false,location:{hash,search},
    localStorage:forbiddenStorage,sessionStorage:forbiddenStorage,
    birthDateField:()=>'',participantOriginFields:()=>'',resendControl:()=>''
  };
  vm.createContext(context);
  vm.runInContext(entryCode,context,{filename:'portal-entry-functions.js',timeout:1000});
  return {
    context,get entry(){return entry;},get writes(){return writes;},
    get focused(){return focused;},scrolls,
    visible:()=>entry.panels.filter(panel=>!panel.hidden).map(panel=>panel.dataset.authPanel)
  };
}

test('choosing an entry shows only that panel and moves focus to its heading',()=>{
  const page=scene();
  for(const mode of ['register','choice','login','register']){
    page.context.selectAuthView(mode);
    assert.deepEqual(page.visible(),[mode]);
    assert.equal(page.entry.dataset.authScreen,mode);
    assert.equal(page.focused,mode);
  }
  assert.deepEqual(page.scrolls,['register','choice','login','register']);
  assert.equal(page.writes,0,'Changing the entry must retain the existing form DOM');
});

test('switching entries and returning to the tab preserves typed account details',()=>{
  const page=scene();
  const entry=page.entry,login=entry.forms.login,register=entry.forms.register;
  Object.assign(login.fields.email,{value:'returning@example.test'});
  Object.assign(login.fields.password,{value:'test-password-for-login'});
  const values={firstName:'Anna Maria',lastName:'von Müller',birthDate:'1990-04-03',
    email:'new@example.test',password:'test-password-for-registration',
    participantOrigin:'company',company:'Testbetrieb'};
  for(const [name,value] of Object.entries(values))register.fields[name].value=value;
  Object.assign(register.fields.company,{required:true,disabled:false});
  register.fields.termsAccepted.checked=true;
  const before=JSON.parse(JSON.stringify({login:login.fields,register:register.fields}));

  page.context.selectAuthView('register');
  page.context.selectAuthView('choice');
  page.context.selectAuthView('login');
  page.context.selectAuthView('register');
  // render() calls login() again when the document becomes visible.
  page.context.login();

  assert.equal(page.entry,entry);
  assert.equal(page.entry.forms.login,login);
  assert.equal(page.entry.forms.register,register);
  assert.deepEqual({login:login.fields,register:register.fields},before);
  assert.deepEqual(page.visible(),['register']);
  assert.equal(page.writes,0);
});

test('an in-flight login or registration prevents switching and then releases navigation',()=>{
  for(const mode of ['login','register']){
    const page=scene();
    page.context.selectAuthView(mode);
    const form=page.entry.forms[mode];
    form.dataset.busy='true';
    page.context.syncAuthNavigation();
    assert.ok(page.entry.buttons.every(button=>button.disabled));
    page.context.selectAuthView(mode==='login'?'register':'login');
    assert.deepEqual(page.visible(),[mode]);
    assert.equal(page.focused,mode);

    delete form.dataset.busy;
    page.context.syncAuthNavigation();
    assert.ok(page.entry.buttons.every(button=>!button.disabled));
    page.context.selectAuthView('choice');
    assert.deepEqual(page.visible(),['choice']);
  }
});

test('confirmation resend blocks navigation only while its request is in flight',()=>{
  const page=scene();
  page.context.selectAuthView('login');
  page.context.resendBusy=true;
  page.context.syncAuthNavigation();
  assert.ok(page.entry.buttons.every(button=>button.disabled));
  page.context.selectAuthView('register');
  assert.deepEqual(page.visible(),['login']);

  page.context.resendBusy=false;
  page.context.resendUntil=Date.now()+60000;
  page.context.syncAuthNavigation();
  assert.ok(page.entry.buttons.every(button=>!button.disabled));
  page.context.selectAuthView('register');
  assert.deepEqual(page.visible(),['register'],'The resend cooldown must not trap the user in login');
});

test('entry navigation does not affect signed-in accounts, other views or invalid choices',()=>{
  for(const options of [{me:{id:'existing-account'}},{view:'admin'},{view:'reader'}]){
    const page=scene(options);
    page.context.selectAuthView('register');
    assert.deepEqual(page.visible(),['choice']);
    assert.equal(page.focused,null);
    assert.equal(page.writes,0);
  }
  const page=scene();
  for(const mode of ['unknown',null,undefined,'__proto__'])page.context.selectAuthView(mode);
  assert.deepEqual(page.visible(),['choice']);
  assert.equal(page.focused,null);
  const unmounted=scene({mounted:false});
  assert.doesNotThrow(()=>unmounted.context.selectAuthView('login'));
  assert.equal(unmounted.entry,null);
});

test('entry links select the requested form without changing the route or taking focus',()=>{
  for(const [hash,search,expected] of [
    ['','','choice'],
    ['#registrieren','','register'],
    ['#anmelden','','login'],
    ['','?next=verwaltung','login']
  ]){
    const page=scene({mounted:false,hash,search});
    page.context.login();
    assert.deepEqual(page.visible(),[expected]);
    assert.equal(page.entry.dataset.authScreen,expected);
    assert.deepEqual(page.context.location,{hash,search});
    assert.equal(page.focused,null,'Initial rendering must not steal focus');
    assert.deepEqual(page.scrolls,[]);
    assert.equal(page.writes,1);
  }
});

test('navigation remains safe after a confirmation or recovery screen removes the entry shell',()=>{
  const page=scene({mounted:false});
  page.context.resendBusy=true;
  assert.doesNotThrow(()=>page.context.syncAuthNavigation());
  assert.doesNotThrow(()=>page.context.selectAuthView('login'));
  assert.equal(page.writes,0);
  assert.equal(page.entry,null);
});
