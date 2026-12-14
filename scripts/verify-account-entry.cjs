const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const out=require('node:path').join(process.cwd(),'artifacts','entry-preview');
fs.mkdirSync(out,{recursive:true});
const base='http://127.0.0.1:8765/dist/konto.html';
const backend=`
window.__authCalls=[];
window.ABBATE_BACKEND={
 client:{auth:{
  onAuthStateChange:fn=>{window.__authEvent=fn},
  getSession:async()=>({data:{session:null}}),
  getUser:async()=>({data:{user:null}}),
  signInWithPassword:async data=>{window.__authCalls.push({method:'login',data});return {error:{message:'Test: E-Mail oder Passwort stimmt nicht.'}}},
  signUp:async data=>{window.__authCalls.push({method:'signup',data});return await new Promise(resolve=>window.__finishSignup=()=>resolve({data:{session:null},error:null}))},
  resend:async data=>{window.__authCalls.push({method:'resend',data});return {error:null}},
  resetPasswordForEmail:async(email,options)=>{window.__authCalls.push({method:'reset',email,options});return {error:null}}
 }},
 state:async()=>({me:window.__mockUser||null,students:[],completions:[]}),
 termsAccepted:async()=>true,
 isStaff:p=>!!p&&p.role==='admin',
 message:e=>e.message||'Testfehler'
};`;
async function setup(browser,viewport={width:1440,height:1000}){
 const context=await browser.newContext({viewport,deviceScaleFactor:1,locale:'de-DE'});
 const errors=[];
 await context.route('**/*',async route=>{
  const u=new URL(route.request().url());
  if(u.origin!=='http://127.0.0.1:8765'){await route.abort();return;}
  if(u.pathname==='/dist/backend.js'){await route.fulfill({contentType:'application/javascript',body:backend});return;}
  if(u.pathname==='/dist/vendor/supabase.js'){await route.fulfill({contentType:'application/javascript',body:''});return;}
  if(u.pathname.endsWith('.webmanifest')){await route.fulfill({contentType:'application/manifest+json',body:'{}'});return;}
  await route.continue();
 });
 const page=await context.newPage();
 page.on('pageerror',e=>errors.push(String(e)));
 await page.goto(base);
 await page.locator('[data-auth-panel="choice"]').waitFor({state:'visible'});
 await page.evaluate(()=>document.fonts.ready);
 return {context,page,errors};
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox']});
 const scene=await setup(browser);
 const {page}=scene;
 assert.equal(await page.locator('#login-form').isVisible(),false);
 assert.equal(await page.locator('#register-form').isVisible(),false);
 assert.equal(await page.locator('.portal-primary-nav').isVisible(),false);
 await page.screenshot({path:out+'/desktop.png',fullPage:true});
 const viewports=[];
 for(const viewport of [{width:390,height:844},{width:360,height:640},{width:320,height:740}]){
  await page.setViewportSize(viewport);
  const boxes=await page.locator('[data-auth-panel="choice"] .portal-auth-choice-button').evaluateAll(elements=>elements.map(e=>{const r=e.getBoundingClientRect();return {bottom:r.bottom,height:r.height}}));
  const scroll=await page.evaluate(()=>({width:document.documentElement.scrollWidth,client:document.documentElement.clientWidth}));
  assert.equal(scroll.width,scroll.client,'Horizontal overflow at '+viewport.width);
  for(const box of boxes){assert.ok(box.height>=44,'Touch target too small');assert.ok(box.bottom<=viewport.height,'Choice below viewport: '+JSON.stringify({viewport,box}));}
  viewports.push({viewport,buttons:boxes});
  if(viewport.width===390)await page.screenshot({path:out+'/mobile.png',fullPage:true});
 }
 await page.setViewportSize({width:390,height:844});
 await page.locator('[data-auth-panel="choice"] [data-auth-view="register"]').click();
 assert.equal(await page.locator('#register-form').isVisible(),true);
 assert.equal(await page.locator('#login-form').isVisible(),false);
 await page.locator('#register-form [name="firstName"]').fill('Anna');
 await page.locator('#register-form [name="lastName"]').fill('Beispiel');
 await page.locator('#register-form [name="birthDate"]').fill('1995-06-15');
 await page.locator('#register-form [name="participantOrigin"][value="company"]').check();
 await page.locator('#register-form [name="company"]').fill('Testfirma');
 await page.locator('#register-form [name="email"]').fill('anna@example.invalid');
 await page.locator('#register-form [name="password"]').fill('SamplePassword123!');
 await page.locator('#register-form [name="termsAccepted"]').check();
 await page.evaluate(()=>{window.__registerNode=document.querySelector('#register-form')});
 await page.locator('[data-auth-panel="register"] [data-auth-view="login"]').click();
 await page.locator('#login-form [name="email"]').fill('old@example.invalid');
 await page.locator('#login-form [name="password"]').fill('OtherPassword123!');
 await page.locator('[data-auth-panel="login"] [data-auth-view="register"]').click();
 assert.equal(await page.evaluate(()=>window.__registerNode===document.querySelector('#register-form')),true);
 assert.equal(await page.locator('#register-form [name="company"]').inputValue(),'Testfirma');
 assert.equal(await page.locator('#register-form [name="password"]').inputValue(),'SamplePassword123!');
 assert.equal(await page.locator('#register-form [name="termsAccepted"]').isChecked(),true);
 await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
 await page.waitForFunction(()=>!document.querySelector('#portal-content').hasAttribute('aria-busy'));
 assert.equal(await page.evaluate(()=>window.__registerNode===document.querySelector('#register-form')),true);
 assert.equal(await page.locator('.portal-auth-entry').getAttribute('data-auth-screen'),'register');
 await page.locator('#portal-language').click();
 await page.locator('#portal-language-grid [data-code="en"]').click();
 await page.waitForFunction(()=>document.querySelector('#auth-register-title').textContent==='Create a new account');
 assert.equal(await page.locator('#register-form [name="firstName"]').inputValue(),'Anna');
 await page.locator('[data-auth-panel="register"] [data-auth-view="choice"]').click();
 await page.screenshot({path:out+'/mobile-english.png',fullPage:true});
 assert.deepEqual(await page.evaluate(()=>window.__authCalls),[],'Navigation called auth backend');
 const locales=[];
 for(const language of ['ru','uk','el','de']){
  await page.locator('#portal-language').click();
  await page.locator('#portal-language-grid [data-code="'+language+'"]').click();
  await page.waitForFunction(code=>document.documentElement.lang===code,language);
  const size=await page.evaluate(()=>({width:document.documentElement.scrollWidth,client:document.documentElement.clientWidth,heading:document.querySelector('#auth-choice-title').textContent}));
  assert.equal(size.width,size.client,'Translated layout overflow: '+language);
  locales.push({language,...size});
 }
 await page.locator('[data-auth-panel="choice"] [data-auth-view="register"]').click();
 await page.locator('#register-form button[type="submit"]').click();
 await page.waitForFunction(()=>!!window.__finishSignup);
 assert.equal(await page.locator('[data-auth-panel="register"] [data-auth-view="choice"]').isDisabled(),true);
 await page.evaluate(()=>window.__finishSignup());
 await page.locator('#registration-complete-title').waitFor({state:'visible'});
 assert.equal(await page.locator('#login-form').count(),0,'Hidden login form blocks resend');
 await page.locator('[data-resend-confirmation]').click();
 await page.waitForFunction(()=>window.__authCalls.length===2);
 const calls=await page.evaluate(()=>window.__authCalls);
 assert.equal(calls[0].method,'signup');assert.equal(calls[0].data.options.data.company,'Testfirma');
 assert.equal(calls[0].data.options.data.first_name,'Anna');assert.equal(calls[0].data.options.data.participant_origin,'company');
 assert.equal(calls[1].method,'resend');assert.equal(calls[1].data.email,'anna@example.invalid');
 assert.equal(await page.locator('[data-resend-confirmation]').isDisabled(),true);
 assert.deepEqual(scene.errors,[]);
 const login=await setup(browser);
 await login.page.locator('[data-auth-panel="choice"] [data-auth-view="login"]').click();
 await login.page.locator('#login-form [name="email"]').fill('old@example.invalid');
 await login.page.locator('#login-form [name="password"]').fill('OtherPassword123!');
 await login.page.locator('#login-form button[type="submit"]').click();
 await login.page.locator('#login-form .portal-error').waitFor({state:'visible'});
 assert.equal(await login.page.evaluate(()=>window.__authCalls[0].method),'login');
 assert.equal(await login.page.evaluate(()=>window.__authCalls.length),1);
 await login.page.screenshot({path:out+'/login.png',fullPage:true});
 for(const [suffix,visible] of [['#registrieren','#register-form'],['#anmelden','#login-form'],['?next=verwaltung','#login-form'],['#passwort','#recovery-form']]){
  await login.page.goto('about:blank');
  await login.page.goto(base+suffix);
  await login.page.locator(visible).waitFor({state:'visible'});
 }
 assert.deepEqual(login.errors,[]);
 console.log(JSON.stringify({ok:true,viewports,locales,checks:['entry choices','no hidden-form focus','touch targets','no horizontal overflow','form values retained','tab return retained','language change retained','navigation makes no auth calls','busy navigation blocked','signup unchanged','confirmation resend correct address','login unchanged','registration/login/admin/recovery deep links'],screenshots:out},null,2));
 await browser.close();
})().catch(error=>{console.error(error);process.exit(1)});
