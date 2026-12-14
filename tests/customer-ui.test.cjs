'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

const read=filename=>fs.readFileSync(path.join(__dirname,'..',filename),'utf8');
const customerFiles=[
  'index.html',
  'dist/index.html',
  'dist/konto.html',
  'dist/nachweise.html',
  'dist/verwaltung.html',
  'dist/datenschutz.html',
  'dist/app.js',
  'dist/portal.js'
];

test('customer pages contain no demo or pilot operation banners',()=>{
  for(const file of customerFiles){
    const content=read(file);
    assert.doesNotMatch(content,/Pilotbetrieb|Technischer Pilotbetrieb|Frühere Bedienungsdemo|Die Fragen dienen zur Vorschau|Pilotadresse/i,file);
  }
});

test('customer portal remains accessible to authenticated users',()=>{
  for(const p of ['dist/konto.html','dist/nachweise.html','dist/verwaltung.html']){
    const text=read(p);
    assert.match(text,/id="portal-content"/,p);
    assert.match(text,p==='dist/konto.html'?/portal\.js\?v=30/:/portal\.js\?v=30/,p);
    assert.doesNotMatch(text,/class="portal-preview"/,p);
  }
});

test('legal and account links stay on all customer entry points',()=>{
  assert.match(read('index.html'),/dist\/datenschutz\.html/);
  assert.match(read('dist/konto.html'),/backend-config\.js/);
  assert.match(read('dist/app.js'),/\.\/datenschutz\.html/);
  assert.match(read('dist/datenschutz.html'),/Deine Rechte/);
});

test('mobile website installation is ready without store links',()=>{
  const links=JSON.parse(read('downloads.json'));
  assert.equal(links.ios,'');
  assert.equal(links.android,'');
  const landing=read('index.html');
  assert.match(landing,/data-platform="ios"/);
  assert.match(landing,/data-platform="android"/);
  assert.match(landing,/Zum Home-Bildschirm hinzufügen/);
  assert.match(landing,/Zum Startbildschirm hinzufügen/);
  assert.match(landing,/iOS · Safari/);
  assert.match(landing,/Smartphone &amp; Tablet/);
  assert.match(landing,/Chrome: Menü ⋮ → App installieren/);
  assert.match(landing,/class="pwa-steps"/);
  assert.equal((landing.match(/<details class="install-accordion">/g)||[]).length,2);
  assert.equal((landing.match(/<summary>/g)||[]).length,2);
  assert.equal((landing.match(/Installationsanleitung anzeigen/g)||[]).length,2);
  assert.doesNotMatch(landing,/<details class="install-accordion" open/);
  assert.match(landing,/Einrichtung unter iOS/);
  assert.match(landing,/Einrichtung unter Android/);
  assert.doesNotMatch(landing,/class="pwa-howto"/);
  assert.equal((landing.match(/<strong>Lernraum öffnen<\/strong>/g)||[]).length,2);
  assert.doesNotMatch(landing,/Download über (den App Store|Google Play)/);
  const login=read('dist/konto.html');
  assert.match(login,/rel="manifest"/);
  assert.match(login,/serviceWorker\.register/);
});

test('download cards retain live download logic without redundant update callouts',()=>{
  const landing=read('index.html');
  assert.doesNotMatch(landing,/desktop-live-indicator|desktop-update-overview|data-desktop-live/);
  assert.doesNotMatch(landing,/Aktualisierung der Lerninhalte|Aktualisierte Lerninhalte werden beim nächsten Start geladen/);
  assert.doesNotMatch(landing,/Nutzung im Browser|browser-box/);
  assert.match(landing,/data-download="windows"/);
  assert.match(landing,/data-download="macos"/);
  assert.match(landing,/for \(const platform of \["windows","macos"\]\)/);
  assert.match(landing,/href="#downloads"/);
  assert.match(landing,/Im Browser starten/);
  const pilot=JSON.parse(read('src-tauri/tauri.conf.json'));
  assert.equal(pilot.build.frontendDist,'https://app.gabelstaplerfahrschule-andreas.de/dist/');
  const workflow=read('.github/workflows/desktop-builds.yml');
  assert.match(workflow,/j\.desktopLiveFrontend=/);
  assert.match(workflow,/j\.desktopPreviewVersion=/);
});

test('cached PWA shell uses current app JavaScript and CSS',()=>{
  const html=read('dist/index.html'),worker=read('dist/sw.js');
  const appAsset=html.match(/src="\.\/(app\.js\?v=\d+)"/)?.[1];
  assert.ok(appAsset,'HTML must load versioned app JavaScript');
  assert.ok(worker.includes('"./'+appAsset+'"'),'Service worker must cache the exact app version from HTML');
  assert.match(read('dist/sw.js'),/styles\.css\?v=18/);
  assert.match(read('dist/sw.js'),/practice-bank\.js\?v=1/);
  assert.match(read('dist/index.html'),/practice-expansion\.js\?v=1/);
  assert.match(read('dist/sw.js'),/practice-expansion\.js\?v=1/);
  const experienceAsset=html.match(/href="\.\/(experience\.css\?v=\d+)"/)?.[1];
  assert.ok(experienceAsset,'HTML must load versioned experience CSS');
  assert.ok(worker.includes('"./'+experienceAsset+'"'),'Service worker must cache the exact experience CSS version from HTML');
  assert.match(read('dist/index.html'),/practice-bank\.js\?v=1/);
  assert.match(worker,/const CACHE='abbate-learning-v\d+'/);
  for(const file of ['i18n-ru.js?v=1','i18n-uk.js?v=1','i18n-modern.js?v=6','i18n.js?v=12']){
    assert.ok(html.includes(file),'HTML missing '+file);
    assert.ok(worker.includes(file),'Service worker missing '+file);
  }
});

test('homepage hero identifies the certified examination provider',()=>{
  assert.match(read('dist/app.js'),/class="hero-certification"[^>]*>[^<]*.*IHK-zertifizierter Prüfungsbetrieb/);
  assert.match(read('dist/experience.css'),/\.hero-certification\s*\{/);
});

test('learning UI stays focused and identifies recorded theory examination honestly',()=>{
  assert.doesNotMatch(read('dist/index.html'),/id="download-banner"/);
  assert.doesNotMatch(read('dist/index.html'),/download-banner\.css/);
  assert.match(read('dist/app.js'),/Theorieprüfungen werden automatisch ausgewertet\. Ab 60 % richtigen Antworten ist die Theorieprüfung bestanden\. Die Ergebnisse werden an die Fahrschule übermittelt\./);
  assert.match(read('dist/styles.css'),/\.exam-disclaimer/);
});


test('server-side desktop web updates verify release revisions and protect in-progress sessions',()=>{
  const manager=read('dist/frontend-updates.js');
  const pipeline=read('.github/workflows/deploy-allinkl.yml');
  assert.match(manager,/build-info\.json/);
  assert.match(manager,/cache:'no-store'/);
  assert.match(manager,/abbate-update-tried/);
  assert.match(manager,/unsafe/);
  assert.match(manager,/access_token/);
  assert.match(pipeline,/website\/dist\/build-info\.json/);
  assert.match(pipeline,/meta name="abbate-build"/);
  assert.match(pipeline,/frontend-updates\.js/);
  assert.match(pipeline,/--transfer-all/);
  assert.doesNotMatch(pipeline,/--only-newer/);
  assert.match(pipeline,/Verify real HTTPS publication/);
  assert.doesNotThrow(()=>new (require('node:vm').Script)(manager));
});

test('exam disclaimer identifies automatic grading, school notification and separate practical qualifications',()=>{
  const app=read('dist/app.js');
  const disclaimer=app.match(/<p class="exam-disclaimer">([^<]+)<\/p>/);
  assert.equal(disclaimer?.[1],"Theorieprüfungen werden automatisch ausgewertet. Ab 60 % richtigen Antworten ist die Theorieprüfung bestanden. Die Ergebnisse werden an die Fahrschule übermittelt. Praktische Prüfungen und Unterweisungen bleiben gesondert erforderlich.");
  const context={};
  require('node:vm').runInNewContext(read('dist/i18n-modern.js'),context);
  const translated=context.ABBATE_I18N_MODERN[disclaimer[1]];
  assert.equal(Object.keys(translated).length,25);
  assert.ok(Object.values(translated).every(value=>typeof value==='string'&&value.length>0));
});

test('Android has a customer-friendly direct download and the deployment verifies its bytes',()=>{
  const landing=read('index.html'), pipeline=read('.github/workflows/deploy-allinkl.yml');
  assert.match(landing,/href="https:\/\/app\.gabelstaplerfahrschule-andreas\.de\/downloads\/Abbate-Lernraum-Android\.apk"/);
  const android=landing.match(/<article\b[^>]*data-platform="android"[\s\S]*?<\/article>/)?.[0];
  assert.ok(android);
  assert.match(android,/<strong>Android-App herunterladen<\/strong><\/span>/);
  assert.doesNotMatch(android,/Testversion|Live-Updates|Android 7|>\s*[^<]*\bAPK\b[^<]*</i);
  assert.match(pipeline,/apksigner/);
  assert.match(pipeline,/android-live\.json/);
  assert.match(pipeline,/assembleDebug/);
  assert.match(pipeline,/assembleRelease/);
  assert.match(pipeline,/cmp -s website\/downloads\/Abbate-Lernraum-Android\.apk live-android\.apk/);
});

test('Android uses first-party HTTPS live frontend with no native JS bridge',()=>{
  const activity=read('android/app/src/main/java/de/abbate/lernraum/preview/MainActivity.java');
  assert.match(activity,/app\.gabelstaplerfahrschule-andreas\.de/);
  assert.match(activity,/web\.loadUrl\(HOME\)/);
  assert.match(activity,/LOAD_NO_CACHE/);
  assert.match(activity,/MIXED_CONTENT_NEVER_ALLOW/);
  assert.match(activity,/setAllowFileAccess\(false\)/);
  assert.match(activity,/handler\.cancel\(\)/);
  assert.doesNotMatch(activity,/addJavascriptInterface|extends BridgeActivity|handler\.proceed/);
  assert.match(read('dist/app.js'),/AbbateAndroid/);
  assert.match(read('android/app/build.gradle'),/versionCode 2/);
  assert.match(read('dist/frontend-updates.js'),/#uebung/);
});

test('exam navigation shows only the theory exam, while learning keeps adaptive practice',()=>{
  const app=read('dist/app.js');
  const source=app.slice(app.indexOf('function examStart() {'),app.indexOf('const ROUND_QUESTION_LIMIT=20;'));
  const helpers=app.slice(app.indexOf('const examQuestionCount='),app.indexOf('const DAY_MS='));
  const render=new Function('activeCourseId','heading','accessLine','icon','esc',helpers+'\n'+source+';return examStart();');
  const exam=render('gabelstapler',(label,title,desc)=>title+desc,()=>'',()=>'',s=>s);
  assert.match(render('abseilen',(label,title,desc)=>title+desc,()=>'',()=>'',s=>s),/20 serverseitig ausgewählte Fragen/);
  assert.equal((exam.match(/class="mode-card focus"/g)||[]).length,1);
  assert.match(exam,/data-action="start-exam"/);
  assert.match(exam,/30 serverseitig ausgewählte Fragen/);
  assert.doesNotMatch(exam,/data-action="start-learn"|Mit Rückmeldung üben|adaptive-learning-note|Lernrunde starten|Wähle zwischen/);
  const learn=app.slice(app.indexOf('function learning() {'),app.indexOf('function examStart() {'));
  assert.match(learn,/data-action="start-learn"/);
  assert.match(learn,/adaptive-learning-note/);
  assert.match(app,/action==='confirm-exam-course'\)await startRun\('exam'/);
  assert.match(read('dist/experience.css'),/\.exam-start-layout \.mode-card\{min-height:0\}/);
});

test('web assets are verified before the large Android download and transient failures preserve the installer',()=>{
  const pipeline=read('.github/workflows/deploy-allinkl.yml');
  assert.match(pipeline,/--max-time 300/);
  assert.match(pipeline,/status=\$\(curl -sSL/);
  assert.match(pipeline,/404\) existing_version=0/);
  assert.match(pipeline,/existing installer not replaced/);
  assert.match(pipeline,/if \[ "\$existing_version" = 2 \]; then/);
  assert.ok(pipeline.indexOf('Web pages and all release images verified')<pipeline.indexOf('Verify published Android installer over HTTPS'));
  assert.match(pipeline,/cmp -s website\/downloads\/Abbate-Lernraum-Android\.apk live-android\.apk/);
});

