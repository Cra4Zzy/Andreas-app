'use strict';
const $ = selector => document.querySelector(selector);
const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Custom training pictograms, drawn on a common 24 × 24 grid.
const COURSE_ICONS = Object.freeze({
  "forklift": "<path d=\"M3 16v-4a2 2 0 0 1 2-2h2V4h5l4 8v4h-2M7 10h5l3 3M18 3v15h4M16 18h2M8 18h2\"/><circle cx=\"5.5\" cy=\"18\" r=\"2.5\"/><circle cx=\"12.5\" cy=\"18\" r=\"2.5\"/>",
  "scissor-lift": "<rect x=\"3\" y=\"3\" width=\"18\" height=\"5\" rx=\"1\"/><path d=\"M9 3v5m6-5v5M5 8l14 8M19 8 5 16M5 16h14a2 2 0 0 1 2 2v1H3v-1a2 2 0 0 1 2-2Z\"/><circle cx=\"6\" cy=\"20\" r=\"1.5\"/><circle cx=\"18\" cy=\"20\" r=\"1.5\"/>",
  "tower-crane": "<path d=\"M7 7v14m4-14v14M4 21h10M7 7l4 5-4 4 4 5M2 7h20L9 2 2 7Zm7-5v5m10 0v7m0 0v2a2 2 0 1 1-2 2\"/>",
  "rigging": "<path d=\"M12 2v2a2.5 2.5 0 1 1-2.5 2.5M12 9 5 17m7-8 7 8\"/><circle cx=\"5\" cy=\"17\" r=\"1.2\"/><circle cx=\"19\" cy=\"17\" r=\"1.2\"/><rect x=\"2\" y=\"18.5\" width=\"20\" height=\"3.5\" rx=\"1\"/>",
  "excavator": "<rect x=\"2\" y=\"17.5\" width=\"13\" height=\"4\" rx=\"2\"/><path d=\"M5 19.5h.1m3.4 0h.1m3.4 0h.1M3 15v-4h4V6h5l3 5v4H3Zm4-4h8m-2-3 5-4 4 9-2 3m-2-1 2 1 2-3v5h-5l-1-2\"/>",
  "cargo-strap": "<path d=\"M3 20V7l3-4h12l3 4v13M3 7h18M2 20h20M8 20v2m8-2v2M10 3v8m4-8v8m-4 5v4m4-4v4\"/><rect x=\"9\" y=\"11\" width=\"6\" height=\"5\" rx=\"1\"/>",
  "rope-access": "<path d=\"M12 2v4m0 13v3M18.4 10.2l-2.5 6.6a5 5 0 0 1-9.4-3.4l2.3-6.1a5 5 0 0 1 8.9-.9\"/><path d=\"M14.6 9.2 17.3 4.9l3.1 2-2.7 4.3zM10 2v3m4 15v2\"/>"
});
const icon = name => Object.prototype.hasOwnProperty.call(COURSE_ICONS,name)
  ? `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${COURSE_ICONS[name]}</svg>`
  : `<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;
const B = globalThis.ABBATE_BACKEND;
const LANGUAGE_STORE = 'abbate-language-v1';
const I18N = globalThis.ABBATE_I18N;
const supportedLanguage = code => I18N.languages.some(language=>language.code===code);
const browserLanguage = (navigator.languages||[navigator.language||'de']).map(value=>String(value).toLowerCase().split('-')[0]).find(supportedLanguage)||'de';
let selectedLanguage = localStorage.getItem(LANGUAGE_STORE)||browserLanguage;
if(!supportedLanguage(selectedLanguage))selectedLanguage='de';
const languageConfig = () => I18N.languages.find(language=>language.code===selectedLanguage)||I18N.languages.find(language=>language.code==='de');
const tr = key => I18N.copy[selectedLanguage]?.[key]||I18N.copy.de[key]||key;
const passLabel=()=>I18N.shellLabels[selectedLanguage]?.[2]||'Schulungspass';
const uid = () => globalThis.crypto?.randomUUID?.() || 'round-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
const dateISO = date => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
const offsetDate = days => { const d = new Date(); d.setDate(d.getDate()+days); return dateISO(d); };
const fmtDate = date => new Date(date+'T12:00:00').toLocaleDateString(languageConfig().locale,{day:'2-digit',month:'2-digit',year:'numeric'});
const endOfDay = date => new Date(date+'T23:59:59.999');
const active = person => globalThis.ABBATE_ACCOUNTS.access(person);
const daysLeft = date => Math.max(0,Math.ceil((endOfDay(date)-new Date())/86400000));
const initials = name => name.split(' ').filter(Boolean).slice(0,2).map(part=>part[0]).join('').toUpperCase();
const isNativeApp = () => globalThis.Capacitor?.isNativePlatform?.() === true || location.protocol === 'tauri:' || location.hostname === 'tauri.localhost' || /\bAbbateAndroid\/\d+\b/.test(navigator.userAgent);
const isAppMode = () => isNativeApp() || window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
// Native desktop/mobile builds already have an app icon and need no web download prompt.

function installPlatform() {
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return 'android';
  if (/iPhone|iPad|iPod/i.test(ua) || (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1)) return 'iphone';
  return /Macintosh|Mac OS X/i.test(ua) ? 'mac' : 'windows';
}
const PRACTICE_BANK=globalThis.ABBATE_PRACTICE_BANK;
if(!PRACTICE_BANK||!Array.isArray(PRACTICE_BANK.questions))throw Error('Question bank not loaded');
// Stable question IDs and numeric answer keys always come from the German
// source. Only the six visible text fields are replaced by static locale packs.
const QUESTION_LOCALES=globalThis.ABBATE_QUESTION_TRANSLATIONS||(globalThis.ABBATE_QUESTION_TRANSLATIONS=Object.create(null));
const questionLocaleRequests=new Map();
async function ensureQuestionLocale(code){
  if(code==='de')return true;
  if(!supportedLanguage(code))return false;
  if(QUESTION_LOCALES[code])return Object.keys(QUESTION_LOCALES[code]).length===PRACTICE_BANK.questions.length;
  if(!questionLocaleRequests.has(code)){
    const promise=new Promise(resolve=>{
      const script=document.createElement('script');
      script.src='./practice-translations/'+code+'.js?v=3';
      script.async=true;
      script.onload=()=>resolve(Boolean(QUESTION_LOCALES[code]&&Object.keys(QUESTION_LOCALES[code]).length===PRACTICE_BANK.questions.length));
      script.onerror=()=>resolve(false);
      document.head.appendChild(script);
    });
    questionLocaleRequests.set(code,promise);
  }
  const available=await questionLocaleRequests.get(code);
  if(!available)questionLocaleRequests.delete(code);
  return available;
}
function localizedQuestion(q){
  if(!q||selectedLanguage==='de')return q;
  const fields=QUESTION_LOCALES[selectedLanguage]?.[q.id];
  if(!Array.isArray(fields)||fields.length!==6||fields.some(t=>typeof t!=='string'||!t.trim()))return q;
  return {...q,title:fields[0],context:fields[1],answers:fields.slice(2,5),why:fields[5]};
}

// Fifty explicitly graded, course-scoped exercises per area. The legacy six demo questions are retired.
const LEGACY_GRADED_QUESTIONS = [
  {id:'check',topic:'grundlagen',title:'Beim Fahrzeugcheck bemerkst du einen sicherheitsrelevanten Mangel. Was machst du?',context:'Du willst gerade mit deiner Arbeit beginnen. Eine Funktion arbeitet nicht zuverlässig.',answers:['Ich arbeite vorsichtig weiter und melde den Mangel später.','Ich benutze das Gerät nicht weiter und melde den Mangel der zuständigen Person.','Ich lasse eine andere Person damit weiterfahren.'],correct:1,why:'Sicherheitsrelevante Mängel müssen gemeldet werden. Ein Fahrzeug mit solchen Mängeln darf nicht weiter eingesetzt werden.'},
  {id:'auftrag',topic:'grundlagen',title:'Wer darf einen Gabelstapler mit Fahrersitz selbstständig führen?',context:'Es geht um den selbstständigen Einsatz im Betrieb.',answers:['Wer volljährig, geeignet und ausgebildet ist, seine Befähigung nachgewiesen hat und schriftlich beauftragt wurde.','Jede Person, die einen Pkw-Führerschein besitzt.','Jede Person, die schon einmal mitgefahren ist.'],correct:0,why:'Ein Pkw-Führerschein allein genügt nicht. Erforderlich sind Eignung, Ausbildung, Befähigungsnachweis und schriftliche Beauftragung.'},
  {id:'traglast',topic:'lasten',title:'Worauf kommt es vor dem Aufnehmen einer Last an?',context:'Du möchtest sicher sein, dass du die Last mit diesem Fahrzeug bewegen darfst.',answers:['Ich schätze das Gewicht und orientiere mich nur an der Fahrzeuggröße.','Ich nehme die Last kurz hoch und beobachte, was passiert.','Ich halte die zulässige Belastung des Fahrzeugs ein.'],correct:2,why:'Flurförderzeuge dürfen nicht überlastet werden. Entscheidend ist die zulässige Belastung.'},
  {id:'unter-last',topic:'lasten',title:'Eine Last ist angehoben. Was gilt für den Bereich darunter?',context:'Eine Person möchte direkt unter der angehobenen Last hindurchgehen.',answers:['Der Bereich darunter bleibt frei; dort darf sich niemand aufhalten.','Ein kurzer Aufenthalt ist in Ordnung, wenn die Last stillsteht.','Der Aufenthalt ist erlaubt, wenn die Person einen Helm trägt.'],correct:0,why:'Unter angehobenen Lasten darf sich niemand aufhalten. Auch ein Helm macht diesen Bereich nicht sicher.'},
  {id:'sicht',topic:'betrieb',title:'Die Last versperrt dir die Sicht auf den Fahrweg. Wie gehst du vor?',context:'Du musst den Fahrweg und mögliche Gefahren zuverlässig erkennen können.',answers:['Ich fahre besonders schnell durch den unübersichtlichen Bereich.','Ich sorge für ausreichende Sicht oder lasse mich nach betrieblicher Vorgabe einweisen.','Ich hupe und fahre ohne freie Sicht weiter.'],correct:1,why:'Du brauchst ausreichende Sicht oder eine sichere Einweisung. Hupen ersetzt beides nicht.'},
  {id:'verlassen',topic:'betrieb',title:'Du verlässt das Fahrzeug. Was ist dabei wichtig?',context:'Dein Arbeitsschritt ist beendet und du steigst aus.',answers:['Der nächste Fahrer wird das Fahrzeug schon sichern.','Es reicht, wenn das Fahrzeug gerade stillsteht.','Ich sichere es gegen unbeabsichtigtes Bewegen und unbefugtes Benutzen.'],correct:2,why:'Vor dem Verlassen muss das Fahrzeug gegen unbeabsichtigtes Bewegen und unbefugtes Benutzen gesichert werden.'},
 ];

const QUESTIONS = [...PRACTICE_BANK.questions];
const TOPICS = [
  {id:'grundlagen',name:'Fahrzeug & Verantwortung',description:'Gut vorbereitet starten: Was du vor dem Einsatz wissen und prüfen solltest.',short:'Dein sicherer Einstieg',icon:'shield',color:''},
  {id:'lasten',name:'Lasten & Grenzen',description:'Lasten richtig einschätzen und die Grenzen des Fahrzeugs beachten.',short:'Mit Überblick bewegen',icon:'file',color:'sand'},
  {id:'betrieb',name:'Sicher im Arbeitsalltag',description:'Sicht, Zusammenarbeit und ein sicher abgestelltes Fahrzeug.',short:'Auf dich und andere achten',icon:'users',color:'blue'}
];
const COURSES=[{"id":"gabelstapler","name":"Gabelstapler","desc":"Fahrbetrieb, Fahrzeugcheck und Lastaufnahme. 50 bewertbare Übungsfragen.","sub":"50 Lernfragen","icon":"forklift","color":"","active":true},{"id":"hebebuehnen","name":"Hebebühnen","desc":"Sicheres Arbeiten mit Hubarbeitsbühnen: Vorbereitung, Standsicherheit und Bedienung.","sub":"Lernmaterial folgt","icon":"scissor-lift","color":"blue","active":false},{"id":"krane","name":"Krane","desc":"Kranbetrieb, Signale, Arbeitsbereich und sichere Lastbewegungen.","sub":"Lernmaterial folgt","icon":"tower-crane","color":"sand","active":false},{"id":"lasten","name":"Anschlagen von Lasten","desc":"Lasten richtig anschlagen, Anschlagmittel beurteilen und sicher kommunizieren.","sub":"Lernmaterial folgt","icon":"rigging","color":"","active":false},{"id":"bagger","name":"Erdbaumaschinen & Bagger","desc":"Bedienung von Erdbaumaschinen, Sicherheitsabstände und Gefahrenbereiche.","sub":"Lernmaterial folgt","icon":"excavator","color":"blue","active":false},{"id":"ladungssicherung","name":"Ladungssicherung","desc":"Ladung sicher verteilen, verstauen und sichern.","sub":"50 Übungsfragen","icon":"cargo-strap","color":"sand","active":true},{"id":"abseilen","name":"Abseilen aus Höhen – Theorie","desc":"Ausrüstung, Vorbereitung und Rettungsplanung sicher verstehen.","sub":"50 Übungsfragen","icon":"rope-access","color":"blue","active":true}].map(course=>({...course,active:true,sub:PRACTICE_BANK.questions.filter(q=>q.course===course.id).length+' Übungsfragen'}));
// Every qualification has its own materials. Never reuse forklift content for cranes or earthmovers.
let activeCourseId='gabelstapler';
const courseQuestions=id=>QUESTIONS.filter(q=>(q.course||'gabelstapler')===id);
const courseLabel=id=>I18N.text(COURSES.find(c=>c.id===id)?.name||'Gabelstapler');
let data={selected:null,students:[],results:[],mastered:{},answered:{},exams:[]};
let run=null, latestResult=null, search='', deferredInstall=null, toastTimer=null, pendingRoute=null;
const student = () => data.students.find(s=>s.id===data.selected)||{id:'guest',name:'Gast',email:'',until:offsetDate(-1),access:'pending'};
const question = id => QUESTIONS.find(q=>q.id===id)||LEGACY_GRADED_QUESTIONS.find(q=>q.id===id);
const topic = id => TOPICS.find(t=>t.id===id);
const mastered = () => (data.mastered[student().id]||[]).filter(id=>QUESTIONS.some(q=>q.id===id));
function answeredQuestions(){
  const valid=new Set(QUESTIONS.map(q=>q.id));
  const seen=new Set((data.answered[student().id]||[]).filter(id=>valid.has(id)));
  // Previous client versions stored the correct-question list and latest 100 rounds.
  for(const id of mastered())seen.add(id);
  for(const r of data.results){
    if(r.student!==student().id||!Array.isArray(r.ids))continue;
    for(const id of r.ids)if(valid.has(id)&&Object.hasOwn(r.answers||{},id)&&Number.isInteger(r.answers[id])&&r.answers[id]>=0&&r.answers[id]<3)seen.add(id);
  }
  return seen;
}
function correctlyAnsweredQuestions(){
  const seen=new Set(mastered());
  // Retain previously confirmed correct answers in saved learning rounds.
  for(const round of data.results){
    if(round.student!==student().id||!Array.isArray(round.ids))continue;
    for(const id of round.ids){
      const q=QUESTIONS.find(item=>item.id===id);
      if(q&&round.answers?.[id]===q.correct)seen.add(id);
    }
  }
  return seen;
}
function courseProgress(courseId,correct=correctlyAnsweredQuestions()){
 const questions=courseQuestions(courseId);
 return {done:questions.filter(q=>correct.has(q.id)).length,total:questions.length};
}
function examReadinessNotice(courseId,{done,total}=courseProgress(courseId)){
 // Readiness measures unique correct questions against the entire course pool.
 // Never round the ratio or use the latest practice round to unlock this hint.
 if(!(total>0&&done*100>=total*80))return '';
 return '<aside class="exam-readiness" aria-label="Prüfungsbereitschaft" data-ready-course="'+esc(courseId)+'"><div class="exam-readiness-copy"><div class="exam-readiness-title">'+icon('check')+'<strong>Du bist prüfungsbereit</strong><span class="exam-readiness-percent">'+Math.floor(done/total*100)+' %</span></div><p class="exam-readiness-detail">'+done+' von '+total+' Fragen richtig beantwortet</p></div><button type="button" class="primary exam-readiness-start" data-action="confirm-exam-course" data-course="'+esc(courseId)+'">Theorieprüfung starten '+icon('arrow')+'</button></aside>';
}
function rememberAnswered(id){
 if(!QUESTIONS.some(q=>q.id===id))return;
 const user=student().id;
 const existing=data.answered[user]||[];
 if(!existing.includes(id))data.answered[user]=[...existing,id];
}
let saveTimer,saveQueue=Promise.resolve(),saveRevision=0,savedRevision=0;
function save(){
  const revision=++saveRevision;
  clearTimeout(saveTimer);
  saveTimer=setTimeout(()=>{
    const payload={results:data.results.slice(-100),mastered:[...mastered()],answered:[...answeredQuestions()]};
    saveQueue=saveQueue.catch(()=>{}).then(()=>B.savePractice(payload)).then(()=>{
      savedRevision=Math.max(savedRevision,revision);
    }).catch(()=>toast('Dein Lernstand ist noch nicht gespeichert. Bitte Verbindung prüfen; bei Wiederverbindung wird erneut gespeichert.'));
  },150);
}
window.addEventListener('online',()=>{if(savedRevision<saveRevision)save();});
function toast(message) { $('#toast').textContent=I18N.text(message); $('#toast').classList.add('show'); clearTimeout(toastTimer); toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),4300); }
function modal(title,content) { $('#modal-content').innerHTML=`<div class="modal-head"><h2>${title}</h2><button class="icon-button" data-action="close" aria-label="Schließen">${icon('close')}</button></div><div class="modal-body">${content}</div>`; I18N.localize($('#modal-content')); if(!$('#modal').open) $('#modal').showModal(); }
function close() { $('#modal').close(); }
let route='start';

const routeMap={start:'Start',lernen:'Lernen',pruefung:'Prüfung',ergebnisse:'Ergebnisse',verwaltung:'Verwaltung',uebung:'Training',ergebnis:'Dein Ergebnis'};
function accessLine() { const s=student(); return `<span class="access-line ${active(s)?'':'expired'}">${icon(active(s)?'check':'lock')}${active(s)?'Zugang aktiv':'Zugang gesperrt'}</span>`; }
function heading(label,title,description='',action='') { return `<div class="page-heading"><div><div class="overline">${icon('book')}${label}</div><h1>${title}</h1>${description?`<p>${description}</p>`:''}</div>${action}</div>`; }
function navigation() {
  const nav=[['start','home',tr('home')],['lernen','book',tr('learn')],['pruefung','file',tr('exam')],['ergebnisse','chart',tr('results')]];
  const current=route==='uebung'?(run?.mode==='learn'?'lernen':'pruefung'):route==='ergebnis'?'ergebnisse':route;
  const progressLabel=selectedLanguage==='de'?'Mein Lernstand':tr('results');
  const progressCurrent=current==='ergebnisse';
  const shortcut=$('#header-progress');
  shortcut.classList.toggle('active',progressCurrent);
  if(progressCurrent)shortcut.setAttribute('aria-current','page');else shortcut.removeAttribute('aria-current');
  shortcut.innerHTML=icon('chart')+'<span>'+esc(progressLabel)+'</span>'+icon('arrow');
  $('#desktop-nav').innerHTML=nav.map(([id,,name])=>`<a href="#${id}" class="${current===id?'active':''}${id==='ergebnisse'?' nav-progress':''}" ${current===id?'aria-current="page"':''}>${id==='ergebnisse'?icon('chart')+esc(progressLabel):name}</a>`).join('')+`<a href="./nachweise.html">${esc(passLabel())}</a>`;
  $('#mobile-nav').innerHTML=nav.map(([id,i,name])=>`<a href="#${id}" class="${current===id?'active':''}" ${current===id?'aria-current="page"':''}>${icon(i)}${name}</a>`).join('')+`<a href="./nachweise.html">${icon('shield')}${esc(passLabel())}</a>`;
  document.documentElement.lang=selectedLanguage;
  $('#language-code').textContent=selectedLanguage.toUpperCase();
  $('#language-button').setAttribute('aria-label',`${tr('change')}: ${languageConfig().name}`);
  $('.brand').setAttribute('aria-label',tr('home'));
  $('.brand small').textContent=I18N.t(11);
  $('#desktop-nav').setAttribute('aria-label',I18N.t(28));
  $('#mobile-nav').setAttribute('aria-label',I18N.t(28));
  $('#profile-button').setAttribute('aria-label',I18N.t(88));
  document.title=I18N.t(19);
  $('#profile-name').textContent=student().name.split(' ')[0]; $('#avatar').textContent=initials(student().name);
}
function languageStatus() {
  if(selectedLanguage==='de')return '';
  return `<aside class="language-status"><span class="language-status-icon" aria-hidden="true">🌐</span><div><strong>${esc(I18N.t(180))}</strong><p>${esc(I18N.t(8))}</p></div><button class="text-link" data-action="language">${esc(tr('change'))}</button></aside>`;
}

// Decorative course artwork is separate from the learning and examination question bank.
function courseArtwork(course, variant) {
  return '<img class="course-artwork course-artwork--'+variant+'" src="./assets/courses/'+esc(course.id)+'.webp" width="1279" height="720" alt="" loading="lazy" decoding="async">';
}
function topicRows() {
  return COURSES.map((course,i) =>
    '<div class="topic-row course-home-row '+(course.active?'course-home-active':'course-home-pending')+'">'+
     '<span class="course-home-number">'+String(i+1).padStart(2,'0')+'</span>'+
     '<span class="topic-symbol course-thumbnail '+course.color+'">'+icon(course.icon)+courseArtwork(course,'thumb')+'</span>'+
     '<span class="course-home-copy"><strong class="topic-title">'+esc(course.name)+'</strong><small>'+courseProgress(course.id).done+' von '+courseProgress(course.id).total+' richtig beantwortet</small></span>'+
     (course.active
      ?'<button type="button" class="course-home-link" data-action="start-learn" data-course="'+esc(course.id)+'" aria-label="'+esc(course.name)+' üben">'+icon('arrow')+'</button>'
      :'<span class="course-home-soon">Bald</span>')+
    '</div>'
  ).join('');
}
function installStrip() { return isAppMode()?'':`<aside class="install-strip"><img src="./icon-192.png?v=9" alt="" width="47" height="47"><div><strong>Mobile Nutzung</strong><p>Der Lernraum kann auf iOS und Android zum Startbildschirm hinzugefügt werden.</p></div><button class="secondary" data-action="install">Installationsanleitung ${icon('arrow')}</button></aside>`; }
function home() {
  const name=esc(student().name.split(' ')[0]), learned=correctlyAnsweredQuestions().size, total=QUESTIONS.length, ok=active(student());
  return heading('Lernübersicht',`Willkommen, ${name}.`,'',accessLine())+languageStatus()+`
  ${ok?homeFilms():''}
  <section class="home-hero"><div class="hero-text"><div class="course-label"><span></span>Gabelstapler · Dein Theorietraining</div><h2>${esc(I18N.t(20))}</h2><p>Übe die theoretischen Grundlagen für den sicheren Umgang mit Gabelstaplern.</p><div class="hero-actions"><button class="primary" data-action="${ok?'start-learn':'access'}" data-course="gabelstapler">${ok?(learned?'Weiterlernen':'Lernrunde starten'):'Zugang ansehen'} ${icon(ok?'arrow':'lock')}</button><a class="text-link" href="#pruefung">Zur Theorieprüfung ${icon('arrow')}</a></div><div class="hero-proof">${icon('clock')}Übungsrunden ohne Zeitlimit.</div><div class="hero-certification">${icon('check')}<span>IHK-zertifizierter Prüfungsbetrieb</span></div></div><div class="hero-photo"><img src="./assets/abbate-stapler-kundenfoto-hq.avif" alt="Originaler gelber Jungheinrich-Gabelstapler der Fahrschule Andreas Abbate" width="1244" height="1265" decoding="async" fetchpriority="high"></div></section>
  <section class="learning-route" aria-label="Dein Lernweg"><a class="route-step" href="#lernen"><span class="route-number">01</span><span><strong>Verstehen</strong><small>Themen in Ruhe durchgehen</small></span>${icon('arrow')}</a><button class="route-step" data-action="start-learn" data-course="gabelstapler"><span class="route-number">02</span><span><strong>Wissen festigen</strong><small>Mit direkter Rückmeldung üben</small></span>${icon('arrow')}</button><a class="route-step" href="#pruefung"><span class="route-number">03</span><span><strong>Bereit werden</strong><small>Den Prüfungsablauf kennenlernen</small></span>${icon('arrow')}</a></section>
  <div class="home-lower"><section><div class="section-topline"><h2>Ausbildungsbereiche</h2><a class="text-link" href="#lernen">Alle Bereiche ${icon('arrow')}</a></div><div class="topic-list">${topicRows()}</div></section><aside class="progress-note"><div class="note-label">${icon('chart')}Lernfortschritt</div><h3>${learned?'Dein Lernstand':'Noch keine Fragen richtig beantwortet'}</h3><p>${learned?`Du hast bereits ${learned} von ${total} Lernfragen richtig beantwortet.`:'Beginne eine Lernrunde. Zu jeder Antwort erhältst du eine Erläuterung.'}</p><div class="progress-meter" role="progressbar" aria-label="Richtig beantwortete Lernfragen" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${learned}"><span style="width:${learned/total*100}%"></span></div><div class="progress-count">${learned} von ${total} Fragen richtig beantwortet</div><a class="text-link" href="#ergebnisse">Deine bisherigen Runden ${icon('arrow')}</a></aside></div>${installStrip()}`;
}

const courseFilms=new Map([
  ['gabelstapler',{title:'Der Gabelstapler – einfach umwerfend',page:'stapler-film.html',duration:'12:30',provider:'Vimeo'}],
  ['krane',{title:'Sicherer Kranbetrieb',page:'kran-film.html',duration:'18:08',provider:'YouTube'}]
]);
function homeFilms(){
  const links=COURSES.filter(course=>course.active&&courseFilms.has(course.id))
    .map(course=>courseFilmCard(course.id,courseLabel(course.id))).join('');
  return links?'<section class="home-films" aria-labelledby="home-films-heading"><h2 id="home-films-heading">Lernfilme</h2>'+links+'</section>':'';
}
function courseFilmCard(courseId,shortTitle=''){
  const film=courseFilms.get(courseId);
  if(!film)return '';
  const providerId='film-provider-'+courseId;
  const android=/\bAbbateAndroid\/\d+\b/.test(navigator.userAgent);
  const link='href="./'+film.page+(android?'#app':'#film')+'" '+(android?'':'target="_blank" ')+'rel="noopener noreferrer"';
  if(shortTitle){
    return '<a '+link+' title="'+esc(film.title)+'"><svg aria-hidden="true" viewBox="0 0 36 36"><circle cx="18" cy="18" r="18"/><path d="M15 11.5 25 18l-10 6.5Z"/></svg>'+
      '<span><strong>'+esc(shortTitle)+'</strong><small>'+film.duration+' Min. · '+film.provider+(android?'':' ↗')+'</small></span></a>';
  }
  const content='<svg aria-hidden="true" viewBox="0 0 32 32"><circle cx="16" cy="16" r="14" fill="none" stroke="currentColor" stroke-width="1.6"/><path fill="currentColor" d="M13 10.5 22 16l-9 5.5Z"/></svg>'+
    '<span><strong>'+film.title+'</strong><small>'+(android?'Lernfilm ansehen':'Lernfilm ansehen ↗')+' · '+film.duration+' Min.</small></span>';
  // Keep the film independent of the portal's five-minute inactivity logout.
  return '<div class="forklift-film"><a '+link+' aria-describedby="'+providerId+'">'+content+'</a>'+
    '<small id="'+providerId+'">Beim Öffnen wird eine Verbindung zu '+film.provider+' hergestellt.</small></div>';
}

function learning() {
 const correct=correctlyAnsweredQuestions();
 const cards=COURSES.map((course,i)=>{
 const progress=courseProgress(course.id,correct),readiness=examReadinessNotice(course.id,progress);
 return (
 '<article class="qualification-card '+(course.active?'qualification-available':'qualification-upcoming')+'">'+
 '<div class="qualification-visual">'+courseArtwork(course,'hero')+'<div class="qualification-visual-title"><div class="qualification-symbol '+course.color+'">'+icon(course.icon)+'</div><h2>'+esc(course.name)+'</h2></div></div>'+
 '<div class="qualification-top"><span class="qualification-index">0'+(i+1)+' / '+String(COURSES.length).padStart(2,'0')+'</span><span class="qualification-badge '+(course.active?'live':'upcoming')+'">'+(courseQuestions(course.id).length+' Fragen im Pool')+'</span></div>'+
 '<p>'+esc(course.desc)+'</p>'+ 
 '<div class="course-learning-progress"><span>'+progress.done+' von '+progress.total+' Fragen richtig beantwortet</span><div class="course-learning-progress-track" role="progressbar" aria-label="'+esc(course.name)+' richtig beantwortete Fragen" aria-valuemin="0" aria-valuemax="'+progress.total+'" aria-valuenow="'+progress.done+'"><span style="width:'+Math.round(progress.done/Math.max(1,progress.total)*100)+'%"></span></div></div>'+readiness+
 (course.active?courseFilmCard(course.id):'')+
 '<div class="qualification-footer">'+(course.active
  ?'<button class="primary qualification-cta" data-action="start-learn" data-course="'+esc(course.id)+'">'+Math.min(ROUND_QUESTION_LIMIT,courseQuestions(course.id).length)+' Fragen üben '+icon('arrow')+'</button>'+(readiness?'':'<button class="text-link" data-action="start-exam" data-course="'+esc(course.id)+'">Theorieprüfung '+icon('arrow')+'</button>')
  :'<span class="qualification-awaiting">Lernmaterial noch nicht verfügbar</span>')+'</div>'+
 '<p class="form-caption">Fachliche Grundlage: <a href="'+esc(PRACTICE_BANK.courses[course.id].url)+'" target="_blank" rel="noopener noreferrer">'+esc(PRACTICE_BANK.courses[course.id].source)+'</a></p>'+
 '</article>'
 );}).join('');
 return heading('Deine Ausbildung','Was möchtest du lernen?','Wähle deinen Ausbildungsbereich. Alle sieben Bereiche enthalten Übungsfragen. Die fachliche Freigabe durch die Fahrschule steht noch aus.',accessLine())+
 (selectedLanguage==='de'||QUESTION_LOCALES[selectedLanguage]?'':'<p class="form-caption">Übersetzung der Übungsfragen momentan nicht verfügbar; deutsche Texte werden angezeigt.</p>')+
  '<p class="adaptive-learning-note">Deine Auswahl passt sich an: Neue Fragen zuerst, Fehler zeitversetzt wiederholen und sicher beantwortete Fragen in größeren Abständen auffrischen.</p><section class="qualification-grid" aria-label="Ausbildungsbereiche">'+cards+'</section>'+
 '<section class="learning-tip"><img src="./assets/theorie-schulung.webp" alt="Teilnehmer bei einer Theorie-Schulung" loading="lazy" width="1100" height="825"><div><h3>Lernmaterial nach Ausbildungsbereich</h3><p>Die Themen sind nach Ausbildungsbereichen gegliedert. Lernrunden und abgegebene Theorieprüfungen werden getrennt ausgewertet.</p><a class="text-link" href="#pruefung">Zum Theorieprüfung '+icon('arrow')+'</a></div></section>';
}
function examStart() {
  const count=examQuestionCount(activeCourseId);
  return heading('Deine Ausbildung','Theorieprüfung','',accessLine())+
  '<div class="exam-start-layout"><section class="mode-card focus"><span class="mode-icon">'+icon('file')+'</span><h2>Theorieprüfung ablegen</h2><p>Beantworte die Prüfungsfragen ohne Rückmeldung. Die Abgabe wird verbindlich gespeichert und an die Fahrschule übermittelt.</p><div class="mode-features"><span>'+icon('check')+'Antworten vor der Abgabe ändern</span><span>'+icon('check')+'Auswertung nach dem Abschluss</span><span>'+icon('check')+count+' serverseitig ausgewählte Fragen · ohne Zeitlimit</span></div><button class="primary gold" data-action="start-exam" data-course="'+esc(activeCourseId)+'">Theorieprüfung starten '+icon('arrow')+'</button><p class="form-caption">Viel Erfolg bei deiner Theorieprüfung!</p></section></div><p class="exam-disclaimer">Theorieprüfungen werden automatisch ausgewertet. Ab 60 % richtigen Antworten ist die Theorieprüfung bestanden. Die Ergebnisse werden an die Fahrschule übermittelt. Praktische Prüfungen und Unterweisungen bleiben gesondert erforderlich.</p>';
}
const ROUND_QUESTION_LIMIT=20;
const examQuestionCount=course=>course==='gabelstapler'?30:20;
// Existing 20-question forklift attempts remain resumable after the upgrade.
const validExamIds=(ids,course)=>Array.isArray(ids)&&(ids.length===examQuestionCount(course)||(course==='gabelstapler'&&ids.length===20))&&new Set(ids).size===ids.length&&ids.every(id=>question(id)?.course===course);
const DAY_MS=86400000;
// Adaptive spacing based only on the signed-in learner's saved, completed rounds.
// Correct streaks are revisited after 1, 3, 7, 14, 30 and 60 days;
// wrong or unanswered questions become due again on the following day.
// These intervals are a transparent product heuristic, not a validated exam score.
const CORRECT_REVIEW_DAYS=[1,3,7,14,30,60];
function shuffled(items){
  const copy=[...items];
  for(let i=copy.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));
    [copy[i],copy[j]]=[copy[j],copy[i]];
  }
  return copy;
}
function questionLearningState(courseId,now=Date.now()){
  const states=new Map();
  const history=data.results
    .filter(r=>r.student===student().id&&r.course===courseId&&['learn','exam'].includes(r.mode)&&
      Array.isArray(r.ids)&&Number.isFinite(Date.parse(r.at)))
    .slice().sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));
  for(const round of history){
    const at=Date.parse(round.at);
    for(const id of round.ids){
      const q=question(id);
      if(!q||(q.course||'gabelstapler')!==courseId)continue;
      const previous=states.get(id);
      const correct=round.answers?.[id]===q.correct;
      const streak=correct?(previous?.streak||0)+1:0;
      const interval=correct?CORRECT_REVIEW_DAYS[Math.min(streak-1,CORRECT_REVIEW_DAYS.length-1)]:1;
      states.set(id,{streak,correct,attempts:(previous?.attempts||0)+1,
        lastAt:at,dueAt:at+interval*DAY_MS,overdueDays:Math.max(0,(now-at-interval*DAY_MS)/DAY_MS)});
    }
  }
  return states;
}
function selectRoundQuestions(courseId,topicId,now=Date.now()){
  const available=courseQuestions(courseId).filter(q=>!topicId||q.topic===topicId);
  const limit=Math.min(ROUND_QUESTION_LIMIT,available.length);
  if(!limit)return [];
  const states=questionLearningState(courseId,now);
  const previous=data.results.filter(r=>r.student===student().id&&r.course===courseId&&
    ['learn','exam'].includes(r.mode)&&Array.isArray(r.ids))
    .slice().sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))[0];
  const recentlySeen=new Set(previous?.ids||[]);
  // First exhaust unseen questions, then due mistakes, then due correct answers.
  // Questions not yet due are fillers only when needed to reach 20.
  const pools=[[],[],[],[],[]];
  for(const q of shuffled(available)){
    const state=states.get(q.id);
    const group=!state?0:!state.correct?(now>=state.dueAt?1:3):
      (now>=state.dueAt?2:4);
    pools[group].push(q.id);
  }
  // Prefer questions absent from the previous completed round within each category.
  const selected=[];
  for(const pool of pools){
    const fresh=pool.filter(id=>!recentlySeen.has(id));
    const repeated=pool.filter(id=>recentlySeen.has(id));
    for(const id of [...fresh,...repeated]){
      if(selected.length===limit)break;
      selected.push(id);
    }
    if(selected.length===limit)break;
  }
  return shuffled(selected);
}
let startingRun=false;
async function startRun(mode,topicId,courseId) {
  if(courseId&&COURSES.some(c=>c.id===courseId))activeCourseId=courseId;
  if(!active(student())) { access(); return; }
  if(run?.mode==='exam'){close();go('uebung');return;}
  if(run) { modal('Eine Runde läuft noch',`<p>Du kannst deine laufende Runde fortsetzen oder sie beenden und neu anfangen.</p><div class="modal-actions"><button class="primary" data-action="continue-run">Weiterlernen ${icon('arrow')}</button><button class="text-link" data-action="replace-run" data-mode="${mode}" data-topic="${topicId||''}" data-course="${activeCourseId}">Neu beginnen</button></div>`); return; }
  if(startingRun)return;
  if(mode==='exam'){
    if(B.me?.role!=='learner'){toast('Prüfungen sind nur für angemeldete Teilnehmer vorgesehen.');return;}
    if(!confirm('Theorieprüfung verbindlich starten? Du hast einen Versuch pro Kalendertag. Sobald du startest, musst du die Prüfung abschließen. Der Lernbereich ist bis zur Abgabe gesperrt. Deine Ergebnisse werden an die Fahrschule übermittelt.'))return;
    startingRun=true;
    const course=activeCourseId;
    try{
      if(!await checkAccess())return;
      const a=await B.startExam(course,selectedLanguage);
      if(!a?.id||a.course!==course||!validExamIds(a.ids,course))throw Error('Prüfungsfragen nicht verfügbar.');
      // The server is authoritative. The same open attempt is resumed after reload.
      run={mode,course,ids:a.ids,index:0,answers:{},checked:[],at:a.started_at,attemptId:a.id,examLanguage:a.language};
      if(a.language!==selectedLanguage&&supportedLanguage(a.language)){await I18N.load(a.language);await ensureQuestionLocale(a.language);selectedLanguage=a.language;localStorage.setItem(LANGUAGE_STORE,a.language);}
      close();go('uebung');
    }catch(e){toast(String(e?.message).includes('DAILY_EXAM_LIMIT')?'Du hast heute bereits eine Prüfung gestartet. Morgen ist eine neue Prüfung möglich.':String(e?.message).includes('EXAM_IN_PROGRESS')?'Du hast bereits eine laufende Prüfung. Bitte lade die App neu.':'Prüfung konnte nicht gestartet werden. Bitte Verbindung prüfen.');}
    finally{startingRun=false;}
    return;
  }
  run={mode,course:activeCourseId,ids:selectRoundQuestions(activeCourseId,topicId),index:0,answers:{},checked:[],at:new Date().toISOString()};
  close(); go('uebung');
}
// Optional visual context for explicitly mapped questions. No answers or scoring metadata are changed.
const QUIZ_ILLUSTRATIONS = Object.freeze({"g-kurvenfahrt":"./assets/quiz/premium/g-kurvenfahrt.webp","g-lastschwerpunkt":"./assets/quiz/premium/g-lastschwerpunkt.webp","g-personen":"./assets/quiz/premium/g-personen.webp","g2-lagerregal":"./assets/quiz/premium/g2-lagerregal.webp","g2-sichtladung":"./assets/quiz/premium/g2-sichtladung.webp","g-flurpruefung":"./assets/quiz/premium/g-flurpruefung.webp","g-rueckhalt":"./assets/quiz/premium/g-rueckhalt.webp","g-mangelmelden":"./assets/quiz/premium/g-mangelmelden.webp","g-anbaugeraet":"./assets/quiz/premium/g-anbaugeraet.webp","g-gabelabstand":"./assets/quiz/premium/g-gabelabstand.webp","g-schieflast":"./assets/quiz/premium/g-schieflast.webp","g-transporthoehe":"./assets/quiz/premium/g-transporthoehe.webp","g-ladebruecke":"./assets/quiz/premium/g-ladebruecke.webp","g-fussgaenger":"./assets/quiz/premium/g-fussgaenger.webp","g-batterieladen":"./assets/quiz/premium/g-batterieladen.webp","g-neigung":"./assets/quiz/premium/g-neigung.webp","g-gabelabsenken":"./assets/quiz/premium/g-gabelabsenken.webp","g-ladungssicherung":"./assets/quiz/premium/g-ladungssicherung.webp","g-verkehrswege":"./assets/quiz/premium/g-verkehrswege.webp","g-tore":"./assets/quiz/premium/g-tore.webp","g-reifen":"./assets/quiz/premium/g-reifen.webp","g2-rampe":"./assets/quiz/premium/g-neigung.webp","g2-zinke":"./assets/quiz/premium/g-gabelabstand.webp","g2-transportsicherung":"./assets/quiz/premium/g-ladungssicherung.webp","g2-uebergabe":"./assets/quiz/premium/g-flurpruefung.webp","a-neigungswinkel":"./assets/quiz/premium/a-neigungswinkel.webp","l-spreizwinkel":"./assets/quiz/premium/a-neigungswinkel.webp","l2-tragfaehigkeit":"./assets/quiz/premium/lasten-kettengehange.webp","l2-aufhaengung":"./assets/quiz/premium/lasten-kettengehange.webp","a-probehub":"./assets/quiz/premium/lasten-kettengehange.webp","l2-anheben":"./assets/quiz/premium/lasten-kettengehange.webp","a-schwerpunkt":"./assets/quiz/premium/lasten-lastschwerpunkt.webp","l-schwerpunkt":"./assets/quiz/premium/lasten-lastschwerpunkt.webp","l2-einseitig":"./assets/quiz/premium/lasten-lastschwerpunkt.webp","a-kantenschutz":"./assets/quiz/premium/lasten-kantenschutz.webp","l-kantenschutz":"./assets/quiz/premium/lasten-kantenschutz-detail.webp","a-sichtpruefung":"./assets/quiz/premium/lasten-hebe-band-pruefung.webp","l-sichtpruefung":"./assets/quiz/premium/lasten-beschaedigte-anschlagmittel.webp","l2-kettenriss":"./assets/quiz/premium/lasten-beschaedigte-anschlagmittel.webp","l2-fasern":"./assets/quiz/premium/lasten-faserschaden.webp","a-haken":"./assets/quiz/premium/lasten-haken-geschlossen.webp","l2-lasthaken":"./assets/quiz/premium/lasten-haken-geschlossen.webp","l2-schaekel":"./assets/quiz/premium/lasten-anschlagpunkte.webp","l-ablegen":"./assets/quiz/premium/lasten-anschlagpunkte.webp","a-lastweg":"./assets/quiz/premium/lasten-gefahrenbereich.webp","l2-transportweg":"./assets/quiz/premium/lasten-absperrung.webp","a-abstimmung":"./assets/quiz/premium/lasten-absperrung.webp","l-zeichen":"./assets/quiz/premium/lasten-absperrung.webp","l2-einweiserrolle":"./assets/quiz/premium/lasten-absperrung.webp","a-vierstraenge":"./assets/quiz/premium/lasten-vierstraenge.webp","h2-abstuetzplatte":"./assets/quiz/premium/hub-abstuetzung.webp","h-absperren":"./assets/quiz/premium/hub-gefahrenbereich.webp","h2-sicherheitsabstand":"./assets/quiz/premium/hub-gefahrenbereich.webp","h2-absperrpersonal":"./assets/quiz/premium/hub-gefahrenbereich.webp","h-quetschen":"./assets/quiz/premium/hub-quetschgefahr.webp","h-untergrund":"./assets/quiz/premium/hub-untergrund.webp","h-ueberlast":"./assets/quiz/premium/hub-ueberlastung.webp","h-transportstellung":"./assets/quiz/premium/hub-transportstellung.webp","h2-transporthoehe":"./assets/quiz/premium/hub-transportstellung.webp","h-verfahren":"./assets/quiz/premium/hub-transportstellung.webp","h-wind":"./assets/quiz/premium/hub-wind.webp","h-tragfaehigkeit":"./assets/quiz/premium/hub-scherenlast.webp","h2-lastverteilen":"./assets/quiz/premium/hub-scherenlast.webp","h-schraegstellung":"./assets/quiz/premium/hub-neigung.webp","h-sicht":"./assets/quiz/premium/hub-fahrweg.webp","h2-arbeitsvorbereitung":"./assets/quiz/premium/hub-fahrweg.webp","h-strom":"./assets/quiz/premium/hub-freileitung-gefahr.webp","h2-energieleitung":"./assets/quiz/premium/hub-freileitung-gefahr.webp","h2-leitungsnaehe":"./assets/quiz/premium/hub-freileitung-gefahr.webp","h-umgebung":"./assets/quiz/premium/hub-absperrung.webp","h2-aufbaukontakt":"./assets/quiz/premium/hub-halle-quetschen.webp","h-rettung":"./assets/quiz/premium/hub-bodenperson.webp","h2-rettungsperson":"./assets/quiz/premium/hub-bodenperson.webp","h2-funkkommunikation":"./assets/quiz/premium/hub-bodenperson.webp","h-kollision":"./assets/quiz/premium/hub-kran-umgebung.webp","b-schwenkbereich":"./assets/quiz/premium/bagger-schwenk.webp","b2-schwenkradius":"./assets/quiz/premium/bagger-schwenk.webp","b-boeschung":"./assets/quiz/premium/bagger-boeschung.webp","b-graben":"./assets/quiz/premium/bagger-boeschung.webp","b2-feuchtigkeit":"./assets/quiz/premium/bagger-boeschung.webp","b-leitungen":"./assets/quiz/premium/bagger-leitungen.webp","b2-bodenprobe":"./assets/quiz/premium/bagger-leitungen.webp","b2-wasserleitung":"./assets/quiz/premium/bagger-leitungen.webp","b-einstieg":"./assets/quiz/premium/bagger-einstieg.webp","b2-maschinenzugang":"./assets/quiz/premium/bagger-einstieg.webp","b-standsicherheit":"./assets/quiz/premium/bagger-untergrund.webp","b-unterbau":"./assets/quiz/premium/bagger-untergrund.webp","b-verlassen":"./assets/quiz/premium/bagger-parken.webp","b2-parkstellung":"./assets/quiz/premium/bagger-parken.webp","b2-arbeitsunterbrechung":"./assets/quiz/premium/bagger-parken.webp","b-personen":"./assets/quiz/premium/bagger-personen.webp","b2-fremdperson":"./assets/quiz/premium/bagger-personen.webp","b-rueckwaerts":"./assets/quiz/premium/bagger-rueckfahrt.webp","b-einweisen":"./assets/quiz/premium/bagger-absperrung.webp","b-pruefung":"./assets/quiz/premium/bagger-pruefung.webp","b-laufwerk":"./assets/quiz/premium/bagger-pruefung.webp","b-einweiser":"./assets/quiz/premium/bagger-einweiser.webp","b2-verkehrseinweiser":"./assets/quiz/premium/bagger-einweiser.webp","b2-fussgaenger":"./assets/quiz/premium/bagger-fahrweg.webp","b2-ladearbeiten":"./assets/quiz/premium/bagger-lkw.webp","k-stuetzen":"./assets/quiz/premium/kran-abstuetzung.webp","k2-ortswechsel":"./assets/quiz/premium/kran-abstuetzung.webp","k2-schneekante":"./assets/quiz/premium/kran-untergrund.webp","k-personen":"./assets/quiz/premium/kran-gefahrenbereich.webp","k-sperrbereich":"./assets/quiz/premium/kran-gefahrenbereich.webp","k-stopp":"./assets/quiz/premium/kran-gefahrenbereich.webp","k2-betriebsbereich":"./assets/quiz/premium/kran-gefahrenbereich.webp","k2-anfahrbereich":"./assets/quiz/premium/kran-gefahrenbereich.webp","k-wetter":"./assets/quiz/premium/kran-wind.webp","k2-wetterbeobachtung":"./assets/quiz/premium/kran-wind.webp","k-ruck":"./assets/quiz/premium/kran-pendel.webp","k2-pendel":"./assets/quiz/premium/kran-pendel.webp","k-signale":"./assets/quiz/premium/kran-funk.webp","k-sicht":"./assets/quiz/premium/kran-funk.webp","k-signalverlust":"./assets/quiz/premium/kran-funk.webp","k2-mehrereanschlaeger":"./assets/quiz/premium/kran-funk.webp","k2-funkakku":"./assets/quiz/premium/kran-funk.webp","k-lastweg":"./assets/quiz/premium/kran-lastweg.webp","k2-arbeitsplanung":"./assets/quiz/premium/kran-lastweg.webp","k-anzuheben":"./assets/quiz/premium/kran-probehub.webp","k-bremsprobe":"./assets/quiz/premium/kran-probehub.webp","k2-hochheben":"./assets/quiz/premium/kran-schwerpunkt.webp","k2-hakenposition":"./assets/quiz/premium/kran-schwerpunkt.webp","k-zugrichtung":"./assets/quiz/premium/kran-schwerpunkt.webp","k-lastanschlag":"./assets/quiz/premium/kran-pruefung.webp","ls-gewicht":"./assets/quiz/premium/ladung-lastverteilung.webp","ls-lastplan":"./assets/quiz/premium/ladung-lastverteilung.webp","ls-teilentladung":"./assets/quiz/premium/ladung-lastverteilung.webp","ls-schwerpunkt":"./assets/quiz/premium/ladung-schwerpunkt.webp","ls-formschluss":"./assets/quiz/premium/ladung-formschluss.webp","ls-luecke":"./assets/quiz/premium/ladung-formschluss.webp","ls-aufbau":"./assets/quiz/premium/ladung-formschluss.webp","ls-kraftschluss":"./assets/quiz/premium/ladung-niederzurren.webp","ls-anzahl":"./assets/quiz/premium/ladung-niederzurren.webp","ls-stf":"./assets/quiz/premium/ladung-niederzurren.webp","ls-winkel":"./assets/quiz/premium/ladung-niederzurren.webp","ls-pflicht":"./assets/quiz/premium/ladung-niederzurren.webp","ls-kurzstrecke":"./assets/quiz/premium/ladung-niederzurren.webp","ls-direkt":"./assets/quiz/premium/ladung-direktzurren.webp","ls-reibung":"./assets/quiz/premium/ladung-antirutsch.webp","ls-matten":"./assets/quiz/premium/ladung-antirutsch.webp","ls-palette":"./assets/quiz/premium/ladung-antirutsch.webp","ls-fahrer":"./assets/quiz/premium/ladung-antirutsch.webp","ls-kantenschutz":"./assets/quiz/premium/ladung-kantenschutz.webp","ls-empfindlich":"./assets/quiz/premium/ladung-kantenschutz.webp","ls-sichtcheck":"./assets/quiz/premium/ladung-gurtschaden.webp","ls-riss":"./assets/quiz/premium/ladung-gurtschaden.webp","ls-zurrpunkt":"./assets/quiz/premium/ladung-zurrpunkte.webp","ls-haken":"./assets/quiz/premium/ladung-zurrpunkte.webp","ls-rollen":"./assets/quiz/premium/ladung-rollschutz.webp","as-kontrolle":"./assets/quiz/premium/abseilen-sichtpruefung.webp","as-kompatibel":"./assets/quiz/premium/abseilen-sichtpruefung.webp","as-kennzeichnung":"./assets/quiz/premium/abseilen-sichtpruefung.webp","as-pruefung":"./assets/quiz/premium/abseilen-sichtpruefung.webp","as-dokumentation":"./assets/quiz/premium/abseilen-sichtpruefung.webp","as-uebergabe":"./assets/quiz/premium/abseilen-sichtpruefung.webp","as-partner":"./assets/quiz/premium/abseilen-partnercheck.webp","as-sitz":"./assets/quiz/premium/abseilen-partnercheck.webp","as-verstaendnis":"./assets/quiz/premium/abseilen-partnercheck.webp","as-planung":"./assets/quiz/premium/abseilen-notfallset.webp","as-rettungsdienst":"./assets/quiz/premium/abseilen-notfallset.webp","as-zugang":"./assets/quiz/premium/abseilen-notfallset.webp","as-wetter":"./assets/quiz/premium/abseilen-wetter.webp","as-aenderung":"./assets/quiz/premium/abseilen-wetter.webp","as-anschlag":"./assets/quiz/premium/abseilen-anschlagpunkt.webp","as-gelander":"./assets/quiz/premium/abseilen-anschlagpunkt.webp","as-kante":"./assets/quiz/premium/abseilen-kantenschutz.webp","as-schutz":"./assets/quiz/premium/abseilen-kantenschutz.webp","as-absperren":"./assets/quiz/premium/abseilen-gefahrenbereich.webp","as-ziel":"./assets/quiz/premium/abseilen-gefahrenbereich.webp","as-verschluss":"./assets/quiz/premium/abseilen-karabiner.webp","as-kommunikation":"./assets/quiz/premium/abseilen-kommunikation.webp","as-lager":"./assets/quiz/premium/abseilen-seilsack.webp","as-ende":"./assets/quiz/premium/abseilen-seilsack.webp","as-werkzeug":"./assets/quiz/premium/abseilen-werkzeug.webp"});
const QUIZ_ILLUSTRATION_DIMENSIONS = Object.freeze({"g-kurvenfahrt":[587,444],"g-lastschwerpunkt":[882,437],"g-personen":[595,444],"g2-lagerregal":[575,444],"g2-sichtladung":[882,437],"g-flurpruefung":[412,229],"g-rueckhalt":[412,229],"g-mangelmelden":[412,229],"g-anbaugeraet":[412,229],"g-gabelabstand":[412,229],"g-schieflast":[412,229],"g-transporthoehe":[412,229],"g-ladebruecke":[412,229],"g-fussgaenger":[412,230],"g-batterieladen":[412,230],"g-neigung":[412,230],"g-gabelabsenken":[412,230],"g-ladungssicherung":[412,229],"g-verkehrswege":[412,229],"g-tore":[412,229],"g-reifen":[412,229],"g2-rampe":[412,230],"g2-zinke":[412,229],"g2-transportsicherung":[412,229],"g2-uebergabe":[412,229],"a-neigungswinkel":[682,200],"l-spreizwinkel":[682,200],"l2-tragfaehigkeit":[1000,563],"l2-aufhaengung":[1000,563],"a-probehub":[1000,563],"l2-anheben":[1000,563],"a-schwerpunkt":[1000,563],"l-schwerpunkt":[1000,563],"l2-einseitig":[1000,563],"a-kantenschutz":[1000,563],"l-kantenschutz":[1000,563],"a-sichtpruefung":[1000,563],"l-sichtpruefung":[1000,563],"l2-kettenriss":[1000,563],"l2-fasern":[650,650],"a-haken":[650,650],"l2-lasthaken":[650,650],"l2-schaekel":[1000,563],"l-ablegen":[1000,563],"a-lastweg":[1000,563],"l2-transportweg":[1000,563],"a-abstimmung":[1000,563],"l-zeichen":[1000,563],"l2-einweiserrolle":[1000,563],"a-vierstraenge":[1000,563],"h2-abstuetzplatte":[960,720],"h-absperren":[960,720],"h2-sicherheitsabstand":[960,720],"h2-absperrpersonal":[960,720],"h-quetschen":[960,720],"h-untergrund":[960,720],"h-ueberlast":[960,720],"h-transportstellung":[960,720],"h2-transporthoehe":[960,720],"h-verfahren":[960,720],"h-wind":[960,720],"h-tragfaehigkeit":[960,720],"h2-lastverteilen":[960,720],"h-schraegstellung":[960,720],"h-sicht":[960,720],"h2-arbeitsvorbereitung":[960,720],"h-strom":[960,720],"h2-energieleitung":[960,720],"h2-leitungsnaehe":[960,720],"h-umgebung":[960,720],"h2-aufbaukontakt":[960,720],"h-rettung":[960,720],"h2-rettungsperson":[960,720],"h2-funkkommunikation":[960,720],"h-kollision":[960,720],"b-schwenkbereich":[1120,630],"b2-schwenkradius":[1120,630],"b-boeschung":[1120,630],"b-graben":[1120,630],"b2-feuchtigkeit":[1120,630],"b-leitungen":[1120,630],"b2-bodenprobe":[1120,630],"b2-wasserleitung":[1120,630],"b-einstieg":[1120,630],"b2-maschinenzugang":[1120,630],"b-standsicherheit":[1120,630],"b-unterbau":[1120,630],"b-verlassen":[1120,630],"b2-parkstellung":[1120,630],"b2-arbeitsunterbrechung":[1120,630],"b-personen":[1120,630],"b2-fremdperson":[1120,630],"b-rueckwaerts":[1120,630],"b-einweisen":[1120,630],"b-pruefung":[1120,630],"b-laufwerk":[1120,630],"b-einweiser":[1120,630],"b2-verkehrseinweiser":[1120,630],"b2-fussgaenger":[1120,630],"b2-ladearbeiten":[1120,630],"k-stuetzen":[1120,630],"k2-ortswechsel":[1120,630],"k2-schneekante":[1120,630],"k-personen":[1120,630],"k-sperrbereich":[1120,630],"k-stopp":[1120,630],"k2-betriebsbereich":[1120,630],"k2-anfahrbereich":[1120,630],"k-wetter":[1120,630],"k2-wetterbeobachtung":[1120,630],"k-ruck":[1120,630],"k2-pendel":[1120,630],"k-signale":[1120,630],"k-sicht":[1120,630],"k-signalverlust":[1120,630],"k2-mehrereanschlaeger":[1120,630],"k2-funkakku":[1120,630],"k-lastweg":[1120,630],"k2-arbeitsplanung":[1120,630],"k-anzuheben":[1120,630],"k-bremsprobe":[1120,630],"k2-hochheben":[1120,630],"k2-hakenposition":[1120,630],"k-zugrichtung":[1120,630],"k-lastanschlag":[1120,630],"ls-gewicht":[1120,630],"ls-lastplan":[1120,630],"ls-teilentladung":[1120,630],"ls-schwerpunkt":[1120,630],"ls-formschluss":[1120,630],"ls-luecke":[1120,630],"ls-aufbau":[1120,630],"ls-kraftschluss":[1120,630],"ls-anzahl":[1120,630],"ls-stf":[1120,630],"ls-winkel":[1120,630],"ls-pflicht":[1120,630],"ls-kurzstrecke":[1120,630],"ls-direkt":[1120,630],"ls-reibung":[1120,630],"ls-matten":[1120,630],"ls-palette":[1120,630],"ls-fahrer":[1120,630],"ls-kantenschutz":[1120,630],"ls-empfindlich":[1120,630],"ls-sichtcheck":[1120,630],"ls-riss":[1120,630],"ls-zurrpunkt":[1120,630],"ls-haken":[1120,630],"ls-rollen":[1120,630],"as-kontrolle":[1120,630],"as-kompatibel":[1120,630],"as-kennzeichnung":[1120,630],"as-pruefung":[1120,630],"as-dokumentation":[1120,630],"as-uebergabe":[1120,630],"as-partner":[1120,630],"as-sitz":[1120,630],"as-verstaendnis":[1120,630],"as-planung":[1120,630],"as-rettungsdienst":[1120,630],"as-zugang":[1120,630],"as-wetter":[1120,630],"as-aenderung":[1120,630],"as-anschlag":[1120,630],"as-gelander":[1120,630],"as-kante":[1120,630],"as-schutz":[1120,630],"as-absperren":[1120,630],"as-ziel":[1120,630],"as-verschluss":[1120,630],"as-kommunikation":[1120,630],"as-lager":[1120,630],"as-ende":[1120,630],"as-werkzeug":[1120,630]});
const QUIZ_ILLUSTRATION_COURSES = Object.freeze({"a-neigungswinkel":"lasten","l-spreizwinkel":"lasten","l2-tragfaehigkeit":"lasten","l2-aufhaengung":"lasten","a-probehub":"lasten","l2-anheben":"lasten","a-schwerpunkt":"lasten","l-schwerpunkt":"lasten","l2-einseitig":"lasten","a-kantenschutz":"lasten","l-kantenschutz":"lasten","a-sichtpruefung":"lasten","l-sichtpruefung":"lasten","l2-kettenriss":"lasten","l2-fasern":"lasten","a-haken":"lasten","l2-lasthaken":"lasten","l2-schaekel":"lasten","l-ablegen":"lasten","a-lastweg":"lasten","l2-transportweg":"lasten","a-abstimmung":"lasten","l-zeichen":"lasten","l2-einweiserrolle":"lasten","a-vierstraenge":"lasten","h2-abstuetzplatte":"hebebuehnen","h-absperren":"hebebuehnen","h2-sicherheitsabstand":"hebebuehnen","h2-absperrpersonal":"hebebuehnen","h-quetschen":"hebebuehnen","h-untergrund":"hebebuehnen","h-ueberlast":"hebebuehnen","h-transportstellung":"hebebuehnen","h2-transporthoehe":"hebebuehnen","h-verfahren":"hebebuehnen","h-wind":"hebebuehnen","h-tragfaehigkeit":"hebebuehnen","h2-lastverteilen":"hebebuehnen","h-schraegstellung":"hebebuehnen","h-sicht":"hebebuehnen","h2-arbeitsvorbereitung":"hebebuehnen","h-strom":"hebebuehnen","h2-energieleitung":"hebebuehnen","h2-leitungsnaehe":"hebebuehnen","h-umgebung":"hebebuehnen","h2-aufbaukontakt":"hebebuehnen","h-rettung":"hebebuehnen","h2-rettungsperson":"hebebuehnen","h2-funkkommunikation":"hebebuehnen","h-kollision":"hebebuehnen","b-schwenkbereich":"bagger","b2-schwenkradius":"bagger","b-boeschung":"bagger","b-graben":"bagger","b2-feuchtigkeit":"bagger","b-leitungen":"bagger","b2-bodenprobe":"bagger","b2-wasserleitung":"bagger","b-einstieg":"bagger","b2-maschinenzugang":"bagger","b-standsicherheit":"bagger","b-unterbau":"bagger","b-verlassen":"bagger","b2-parkstellung":"bagger","b2-arbeitsunterbrechung":"bagger","b-personen":"bagger","b2-fremdperson":"bagger","b-rueckwaerts":"bagger","b-einweisen":"bagger","b-pruefung":"bagger","b-laufwerk":"bagger","b-einweiser":"bagger","b2-verkehrseinweiser":"bagger","b2-fussgaenger":"bagger","b2-ladearbeiten":"bagger","k-stuetzen":"krane","k2-ortswechsel":"krane","k2-schneekante":"krane","k-personen":"krane","k-sperrbereich":"krane","k-stopp":"krane","k2-betriebsbereich":"krane","k2-anfahrbereich":"krane","k-wetter":"krane","k2-wetterbeobachtung":"krane","k-ruck":"krane","k2-pendel":"krane","k-signale":"krane","k-sicht":"krane","k-signalverlust":"krane","k2-mehrereanschlaeger":"krane","k2-funkakku":"krane","k-lastweg":"krane","k2-arbeitsplanung":"krane","k-anzuheben":"krane","k-bremsprobe":"krane","k2-hochheben":"krane","k2-hakenposition":"krane","k-zugrichtung":"krane","k-lastanschlag":"krane","ls-gewicht":"ladungssicherung","ls-lastplan":"ladungssicherung","ls-teilentladung":"ladungssicherung","ls-schwerpunkt":"ladungssicherung","ls-formschluss":"ladungssicherung","ls-luecke":"ladungssicherung","ls-aufbau":"ladungssicherung","ls-kraftschluss":"ladungssicherung","ls-anzahl":"ladungssicherung","ls-stf":"ladungssicherung","ls-winkel":"ladungssicherung","ls-pflicht":"ladungssicherung","ls-kurzstrecke":"ladungssicherung","ls-direkt":"ladungssicherung","ls-reibung":"ladungssicherung","ls-matten":"ladungssicherung","ls-palette":"ladungssicherung","ls-fahrer":"ladungssicherung","ls-kantenschutz":"ladungssicherung","ls-empfindlich":"ladungssicherung","ls-sichtcheck":"ladungssicherung","ls-riss":"ladungssicherung","ls-zurrpunkt":"ladungssicherung","ls-haken":"ladungssicherung","ls-rollen":"ladungssicherung","as-kontrolle":"abseilen","as-kompatibel":"abseilen","as-kennzeichnung":"abseilen","as-pruefung":"abseilen","as-dokumentation":"abseilen","as-uebergabe":"abseilen","as-partner":"abseilen","as-sitz":"abseilen","as-verstaendnis":"abseilen","as-planung":"abseilen","as-rettungsdienst":"abseilen","as-zugang":"abseilen","as-wetter":"abseilen","as-aenderung":"abseilen","as-anschlag":"abseilen","as-gelander":"abseilen","as-kante":"abseilen","as-schutz":"abseilen","as-absperren":"abseilen","as-ziel":"abseilen","as-verschluss":"abseilen","as-kommunikation":"abseilen","as-lager":"abseilen","as-ende":"abseilen","as-werkzeug":"abseilen"});
// Additional question-specific photos and curated existing training illustrations.
// Annotated solution-oriented additions are visible only after a learning answer is checked.
const QUIZ_ADDITIONAL_ILLUSTRATIONS = Object.freeze({"g2-fahrweg":{"src":"./assets/quiz/premium/g-fahrweg-fluessigkeit.webp","course":"gabelstapler","size":[544,306],"afterAnswer":false,"symbol":true},"g2-hubmast":{"src":"./assets/quiz/premium/g-hydraulik-detail.webp","course":"gabelstapler","size":[544,306],"afterAnswer":false,"symbol":true},"g-parkbremse":{"src":"./assets/quiz/premium/g-gabelabsenken.webp","course":"gabelstapler","size":[412,230],"afterAnswer":false,"symbol":false},"g2-arbeitsende":{"src":"./assets/quiz/premium/g-gabelabsenken.webp","course":"gabelstapler","size":[412,230],"afterAnswer":false,"symbol":false},"g2-fussgaengerstop":{"src":"./assets/quiz/premium/g-fussgaenger.webp","course":"gabelstapler","size":[412,230],"afterAnswer":false,"symbol":false},"g2-betriebsanweisung":{"src":"./assets/quiz/premium/g-verkehrswege.webp","course":"gabelstapler","size":[412,229],"afterAnswer":false,"symbol":false},"g2-lastentnahme":{"src":"./assets/quiz/premium/g2-lagerregal.webp","course":"gabelstapler","size":[575,444],"afterAnswer":false,"symbol":false},"g-diagramm":{"src":"./assets/quiz/premium/g-lastschwerpunkt.webp","course":"gabelstapler","size":[882,437],"afterAnswer":false,"symbol":false},"g2-bremsweg":{"src":"./assets/quiz/premium/g-kurvenfahrt.webp","course":"gabelstapler","size":[587,444],"afterAnswer":false,"symbol":false},"h-notaus":{"src":"./assets/quiz/premium/hub-steuerung-detail.webp","course":"hebebuehnen","size":[544,306],"afterAnswer":false,"symbol":true},"h-defekt":{"src":"./assets/quiz/premium/hub-steuerung-detail.webp","course":"hebebuehnen","size":[544,306],"afterAnswer":false,"symbol":true},"h-notablass":{"src":"./assets/quiz/premium/hub-steuerung-detail.webp","course":"hebebuehnen","size":[544,306],"afterAnswer":false,"symbol":true},"h-stromausfall":{"src":"./assets/quiz/premium/hub-steuerung-detail.webp","course":"hebebuehnen","size":[544,306],"afterAnswer":false,"symbol":true},"h2-neuebedienung":{"src":"./assets/quiz/premium/hub-steuerung-detail.webp","course":"hebebuehnen","size":[544,306],"afterAnswer":false,"symbol":true},"h-werkzeuge":{"src":"./assets/quiz/premium/hub-arbeitskorb-werkzeug.webp","course":"hebebuehnen","size":[544,306],"afterAnswer":false,"symbol":true},"h2-werkzeugabwurf":{"src":"./assets/quiz/premium/hub-arbeitskorb-werkzeug.webp","course":"hebebuehnen","size":[544,306],"afterAnswer":false,"symbol":true},"h-abstuetzung":{"src":"./assets/quiz/premium/hub-abstuetzung.webp","course":"hebebuehnen","size":[960,720],"afterAnswer":true,"symbol":false},"h2-absenkweg":{"src":"./assets/quiz/premium/hub-gefahrenbereich.webp","course":"hebebuehnen","size":[960,720],"afterAnswer":true,"symbol":false},"h-gelaender":{"src":"./assets/quiz/premium/hub-bodenperson.webp","course":"hebebuehnen","size":[960,720],"afterAnswer":true,"symbol":false},"h-einstieg":{"src":"./assets/quiz/premium/hub-transportstellung.webp","course":"hebebuehnen","size":[960,720],"afterAnswer":false,"symbol":false},"k-haken":{"src":"./assets/quiz/premium/kran-haken-detail.webp","course":"krane","size":[544,306],"afterAnswer":false,"symbol":true},"k2-hakengabel":{"src":"./assets/quiz/premium/kran-haken-detail.webp","course":"krane","size":[544,306],"afterAnswer":false,"symbol":true},"k-traglast":{"src":"./assets/quiz/premium/kran-schwerpunkt.webp","course":"krane","size":[1120,630],"afterAnswer":false,"symbol":false},"k2-zugueberlast":{"src":"./assets/quiz/premium/kran-schwerpunkt.webp","course":"krane","size":[1120,630],"afterAnswer":false,"symbol":false},"k2-schwebelast":{"src":"./assets/quiz/premium/kran-schwerpunkt.webp","course":"krane","size":[1120,630],"afterAnswer":false,"symbol":false},"k-absetzen":{"src":"./assets/quiz/premium/lasten-anschlagpunkte.webp","course":"krane","size":[1000,563],"afterAnswer":false,"symbol":false},"k2-anschlagaufnahme":{"src":"./assets/quiz/premium/lasten-anschlagpunkte.webp","course":"krane","size":[1000,563],"afterAnswer":false,"symbol":false},"a-haende":{"src":"./assets/quiz/premium/lasten-anschlagpunkte.webp","course":"lasten","size":[1000,563],"afterAnswer":false,"symbol":false},"l2-abstand":{"src":"./assets/quiz/premium/lasten-anschlagpunkte.webp","course":"lasten","size":[1000,563],"afterAnswer":false,"symbol":false},"k2-absetzflaeche":{"src":"./assets/quiz/premium/lasten-anschlagpunkte.webp","course":"krane","size":[1000,563],"afterAnswer":true,"symbol":false},"k2-mitnahme":{"src":"./assets/quiz/premium/kran-gefahrenbereich.webp","course":"krane","size":[1120,630],"afterAnswer":true,"symbol":false},"a-kennzeichnung":{"src":"./assets/quiz/premium/lasten-etikett-detail.webp","course":"lasten","size":[544,306],"afterAnswer":false,"symbol":true},"l-etikett":{"src":"./assets/quiz/premium/lasten-etikett-detail.webp","course":"lasten","size":[544,306],"afterAnswer":false,"symbol":true},"a-auswahl":{"src":"./assets/quiz/premium/lasten-kantenschutz.webp","course":"lasten","size":[1000,563],"afterAnswer":true,"symbol":false},"l-ketten":{"src":"./assets/quiz/premium/lasten-beschaedigte-anschlagmittel.webp","course":"lasten","size":[1000,563],"afterAnswer":true,"symbol":false},"l2-ausserbetrieb":{"src":"./assets/quiz/premium/lasten-beschaedigte-anschlagmittel.webp","course":"lasten","size":[1000,563],"afterAnswer":true,"symbol":false},"l2-verbindung":{"src":"./assets/quiz/premium/lasten-kettengehange.webp","course":"lasten","size":[1000,563],"afterAnswer":true,"symbol":false},"l2-winkelmesser":{"src":"./assets/quiz/premium/a-neigungswinkel.webp","course":"lasten","size":[682,200],"afterAnswer":true,"symbol":false},"b-wechselgeraet":{"src":"./assets/quiz/premium/bagger-schnellwechsler-detail.webp","course":"bagger","size":[544,306],"afterAnswer":false,"symbol":true},"b-anbaupruefung":{"src":"./assets/quiz/premium/bagger-schnellwechsler-detail.webp","course":"bagger","size":[544,306],"afterAnswer":false,"symbol":true},"b2-kupplung":{"src":"./assets/quiz/premium/bagger-schnellwechsler-detail.webp","course":"bagger","size":[544,306],"afterAnswer":false,"symbol":true},"b-hydraulik":{"src":"./assets/quiz/premium/bagger-pruefung.webp","course":"bagger","size":[1120,630],"afterAnswer":true,"symbol":false},"b2-hydraulikwartung":{"src":"./assets/quiz/premium/bagger-pruefung.webp","course":"bagger","size":[1120,630],"afterAnswer":true,"symbol":false},"b2-kettenverschleiss":{"src":"./assets/quiz/premium/bagger-pruefung.webp","course":"bagger","size":[1120,630],"afterAnswer":true,"symbol":false},"b-arbeitsgeraet":{"src":"./assets/quiz/premium/bagger-personen.webp","course":"bagger","size":[1120,630],"afterAnswer":true,"symbol":false},"b-aushub":{"src":"./assets/quiz/premium/bagger-boeschung.webp","course":"bagger","size":[1120,630],"afterAnswer":true,"symbol":false},"ls-etikett":{"src":"./assets/quiz/premium/ladung-ratsche-etikett.webp","course":"ladungssicherung","size":[544,306],"afterAnswer":false,"symbol":true},"ls-lc":{"src":"./assets/quiz/premium/ladung-ratsche-etikett.webp","course":"ladungssicherung","size":[544,306],"afterAnswer":false,"symbol":true},"ls-ratsche":{"src":"./assets/quiz/premium/ladung-ratsche-etikett.webp","course":"ladungssicherung","size":[544,306],"afterAnswer":false,"symbol":true},"ls-nachspannen":{"src":"./assets/quiz/premium/ladung-ratsche-etikett.webp","course":"ladungssicherung","size":[544,306],"afterAnswer":false,"symbol":true},"ls-schmutz":{"src":"./assets/quiz/premium/ladung-antirutsch.webp","course":"ladungssicherung","size":[1120,630],"afterAnswer":true,"symbol":false},"ls-verdrehung":{"src":"./assets/quiz/premium/ladung-niederzurren.webp","course":"ladungssicherung","size":[1120,630],"afterAnswer":true,"symbol":false},"as-anleitung":{"src":"./assets/quiz/premium/abseilen-ausruestung-detail.webp","course":"abseilen","size":[544,306],"afterAnswer":false,"symbol":true},"as-gurtoese":{"src":"./assets/quiz/premium/abseilen-ausruestung-detail.webp","course":"abseilen","size":[544,306],"afterAnswer":false,"symbol":true},"as-umbau":{"src":"./assets/quiz/premium/abseilen-ausruestung-detail.webp","course":"abseilen","size":[544,306],"afterAnswer":false,"symbol":true},"as-sport":{"src":"./assets/quiz/premium/abseilen-ausruestung-detail.webp","course":"abseilen","size":[544,306],"afterAnswer":false,"symbol":true},"as-wechsel":{"src":"./assets/quiz/premium/abseilen-ausruestung-detail.webp","course":"abseilen","size":[544,306],"afterAnswer":false,"symbol":true},"as-zweck":{"src":"./assets/quiz/premium/abseilen-ausruestung-detail.webp","course":"abseilen","size":[544,306],"afterAnswer":false,"symbol":true},"as-lebensdauer":{"src":"./assets/quiz/premium/abseilen-ausruestung-detail.webp","course":"abseilen","size":[544,306],"afterAnswer":false,"symbol":true},"as-mangel":{"src":"./assets/quiz/premium/abseilen-sichtpruefung.webp","course":"abseilen","size":[1120,630],"afterAnswer":true,"symbol":false},"as-sturz":{"src":"./assets/quiz/premium/abseilen-sichtpruefung.webp","course":"abseilen","size":[1120,630],"afterAnswer":true,"symbol":false},"as-reinigen":{"src":"./assets/quiz/premium/abseilen-sichtpruefung.webp","course":"abseilen","size":[1120,630],"afterAnswer":true,"symbol":false},"as-uebung":{"src":"./assets/quiz/premium/abseilen-partnercheck.webp","course":"abseilen","size":[1120,630],"afterAnswer":true,"symbol":false},"g-einweisung":{"src":"./assets/quiz/premium/g-bedienplatz.webp","course":"gabelstapler","size":[400,296],"afterAnswer":false,"symbol":true},"g2-nothalt":{"src":"./assets/quiz/premium/g-bedienplatz.webp","course":"gabelstapler","size":[400,296],"afterAnswer":false,"symbol":true},"g-bodenbelastung":{"src":"./assets/quiz/premium/g-zwischenebene.webp","course":"gabelstapler","size":[400,296],"afterAnswer":false,"symbol":true},"g2-batterieschaden":{"src":"./assets/quiz/premium/g-batterie-gehaeuse.webp","course":"gabelstapler","size":[400,296],"afterAnswer":true,"symbol":true},"g2-fahrerkabine":{"src":"./assets/quiz/premium/g-pedale-werkzeug.webp","course":"gabelstapler","size":[400,296],"afterAnswer":false,"symbol":true},"g2-rollenlast":{"src":"./assets/quiz/premium/g-rundlast.webp","course":"gabelstapler","size":[400,296],"afterAnswer":false,"symbol":true},"l2-unterlage":{"src":"./assets/quiz/premium/g-rundlast.webp","course":"lasten","size":[400,296],"afterAnswer":true,"symbol":true},"g2-licht":{"src":"./assets/quiz/premium/g-dunkler-fahrweg.webp","course":"gabelstapler","size":[400,296],"afterAnswer":false,"symbol":true},"g2-ueberhang":{"src":"./assets/quiz/premium/g-last-tor.webp","course":"gabelstapler","size":[400,296],"afterAnswer":false,"symbol":true},"g2-wartungsbereich":{"src":"./assets/quiz/premium/g-absperrkegel.webp","course":"gabelstapler","size":[400,296],"afterAnswer":true,"symbol":true},"g2-rueckfahrt":{"src":"./assets/quiz/premium/g-absperrkegel.webp","course":"gabelstapler","size":[400,296],"afterAnswer":true,"symbol":true},"g2-bremsprobe":{"src":"./assets/quiz/premium/g-flurpruefung.webp","course":"gabelstapler","size":[412,229],"afterAnswer":true,"symbol":true},"g2-fahrzeuganhaenger":{"src":"./assets/quiz/premium/g-anhaenger.webp","course":"gabelstapler","size":[400,296],"afterAnswer":false,"symbol":true},"h2-witterung":{"src":"./assets/quiz/premium/hub-wintereinsatz.webp","course":"hebebuehnen","size":[400,296],"afterAnswer":false,"symbol":true},"h-vorpruefung":{"src":"./assets/quiz/premium/hub-wintereinsatz.webp","course":"hebebuehnen","size":[400,296],"afterAnswer":true,"symbol":true},"h-psaga":{"src":"./assets/quiz/premium/hub-abstuetzung.webp","course":"hebebuehnen","size":[960,720],"afterAnswer":true,"symbol":true},"h2-bodenoeffnung":{"src":"./assets/quiz/premium/hub-grubenkante.webp","course":"hebebuehnen","size":[400,296],"afterAnswer":false,"symbol":true},"h2-baugrube":{"src":"./assets/quiz/premium/hub-grubenkante.webp","course":"hebebuehnen","size":[400,296],"afterAnswer":false,"symbol":true},"h2-trittstufe":{"src":"./assets/quiz/premium/hub-kiste-im-korb.webp","course":"hebebuehnen","size":[400,296],"afterAnswer":false,"symbol":true},"h2-korbtor":{"src":"./assets/quiz/premium/hub-transportstellung.webp","course":"hebebuehnen","size":[960,720],"afterAnswer":true,"symbol":true},"h2-ladegeraet":{"src":"./assets/quiz/premium/hub-ladekabel.webp","course":"hebebuehnen","size":[400,296],"afterAnswer":false,"symbol":true},"h2-kabelschlaufe":{"src":"./assets/quiz/premium/hub-ladekabel.webp","course":"hebebuehnen","size":[400,296],"afterAnswer":true,"symbol":true},"k-funktionspruefung":{"src":"./assets/quiz/premium/schema-kran-halle.webp","course":"krane","size":[960,540],"afterAnswer":true,"symbol":true},"k2-bruecke":{"src":"./assets/quiz/premium/schema-kran-halle.webp","course":"krane","size":[960,540],"afterAnswer":true,"symbol":true},"k2-laufkatze":{"src":"./assets/quiz/premium/schema-kran-halle.webp","course":"krane","size":[960,540],"afterAnswer":true,"symbol":true},"k-freileitung":{"src":"./assets/quiz/premium/schema-kran-freileitung.webp","course":"krane","size":[960,540],"afterAnswer":true,"symbol":true},"k-sichern":{"src":"./assets/quiz/premium/kran-haengende-last.webp","course":"krane","size":[400,296],"afterAnswer":true,"symbol":true},"k-schraegzug":{"src":"./assets/quiz/premium/schema-kran-schraegzug.webp","course":"krane","size":[960,540],"afterAnswer":true,"symbol":true},"k-verhakt":{"src":"./assets/quiz/premium/schema-kran-blockierung.webp","course":"krane","size":[960,540],"afterAnswer":true,"symbol":true},"k2-arbeitskorb":{"src":"./assets/quiz/premium/kran-haken-detail.webp","course":"krane","size":[544,306],"afterAnswer":true,"symbol":true},"k2-zweitekrane":{"src":"./assets/quiz/premium/schema-kran-ueberlappung.webp","course":"krane","size":[960,540],"afterAnswer":true,"symbol":true},"k2-schlaffseil":{"src":"./assets/quiz/premium/schema-kran-schlaffseil.webp","course":"krane","size":[960,540],"afterAnswer":true,"symbol":true},"a-knoten":{"src":"./assets/quiz/premium/schema-lasten-knoten.webp","course":"lasten","size":[960,540],"afterAnswer":true,"symbol":true},"l-knoten":{"src":"./assets/quiz/premium/schema-lasten-knoten.webp","course":"lasten","size":[960,540],"afterAnswer":true,"symbol":true},"a-chemikalien":{"src":"./assets/quiz/premium/schema-lasten-chemie.webp","course":"lasten","size":[960,540],"afterAnswer":true,"symbol":true},"l2-reinigung":{"src":"./assets/quiz/premium/schema-lasten-chemie.webp","course":"lasten","size":[960,540],"afterAnswer":true,"symbol":true},"as-chemie":{"src":"./assets/quiz/premium/schema-lasten-chemie.webp","course":"abseilen","size":[960,540],"afterAnswer":true,"symbol":true},"l-drehung":{"src":"./assets/quiz/premium/schema-lasten-drehung.webp","course":"lasten","size":[960,540],"afterAnswer":true,"symbol":true},"l2-lastfuehrung":{"src":"./assets/quiz/premium/schema-lasten-drehung.webp","course":"lasten","size":[960,540],"afterAnswer":true,"symbol":true},"l2-seilbruch":{"src":"./assets/quiz/premium/lasten-drahtseil-detail.webp","course":"lasten","size":[400,296],"afterAnswer":true,"symbol":true},"l2-schweissnaht":{"src":"./assets/quiz/premium/lasten-anschlagpunkte.webp","course":"lasten","size":[1000,563],"afterAnswer":true,"symbol":true},"l2-heisse-last":{"src":"./assets/quiz/premium/schema-lasten-waerme.webp","course":"lasten","size":[960,540],"afterAnswer":true,"symbol":true},"as-heiss":{"src":"./assets/quiz/premium/schema-lasten-waerme.webp","course":"abseilen","size":[960,540],"afterAnswer":true,"symbol":true},"l2-lose-teile":{"src":"./assets/quiz/premium/schema-lasten-werkzeug.webp","course":"lasten","size":[960,540],"afterAnswer":true,"symbol":true},"l2-wind":{"src":"./assets/quiz/premium/kran-wind.webp","course":"lasten","size":[1120,630],"afterAnswer":true,"symbol":true},"b-heben":{"src":"./assets/quiz/premium/schema-bagger-hublast.webp","course":"bagger","size":[960,540],"afterAnswer":true,"symbol":true},"b2-eigenlast":{"src":"./assets/quiz/premium/schema-bagger-hublast.webp","course":"bagger","size":[960,540],"afterAnswer":true,"symbol":true},"b-kabel":{"src":"./assets/quiz/premium/schema-bagger-freileitung.webp","course":"bagger","size":[960,540],"afterAnswer":true,"symbol":true},"b2-oberleitung":{"src":"./assets/quiz/premium/schema-bagger-freileitung.webp","course":"bagger","size":[960,540],"afterAnswer":true,"symbol":true},"b-geraeteart":{"src":"./assets/quiz/premium/bagger-bedienplatz.webp","course":"bagger","size":[400,296],"afterAnswer":true,"symbol":true},"b-ladung":{"src":"./assets/quiz/premium/schema-bagger-radlader.webp","course":"bagger","size":[960,540],"afterAnswer":true,"symbol":true},"b2-schaufelfuellung":{"src":"./assets/quiz/premium/schema-bagger-radlader.webp","course":"bagger","size":[960,540],"afterAnswer":true,"symbol":true},"b2-rollmaterial":{"src":"./assets/quiz/premium/schema-bagger-radlader.webp","course":"bagger","size":[960,540],"afterAnswer":true,"symbol":true},"b2-standplatz":{"src":"./assets/quiz/premium/schema-bagger-hang.webp","course":"bagger","size":[960,540],"afterAnswer":true,"symbol":true},"b2-hangefahrt":{"src":"./assets/quiz/premium/schema-bagger-hang.webp","course":"bagger","size":[960,540],"afterAnswer":true,"symbol":true},"b2-untergrundhohlraum":{"src":"./assets/quiz/premium/schema-bagger-hohlraum.webp","course":"bagger","size":[960,540],"afterAnswer":true,"symbol":true},"b2-fahrweg":{"src":"./assets/quiz/premium/schema-bagger-bruecke.webp","course":"bagger","size":[960,540],"afterAnswer":true,"symbol":true},"b2-baggertransport":{"src":"./assets/quiz/premium/schema-bagger-tieflader.webp","course":"bagger","size":[960,540],"afterAnswer":true,"symbol":true},"ls-einseitig":{"src":"./assets/quiz/premium/schema-ladung-einseitig.webp","course":"ladungssicherung","size":[960,540],"afterAnswer":true,"symbol":true},"ls-plane":{"src":"./assets/quiz/premium/schema-ladung-plane.webp","course":"ladungssicherung","size":[960,540],"afterAnswer":true,"symbol":true},"ls-heben":{"src":"./assets/quiz/premium/ladung-ratschen-detail.webp","course":"ladungssicherung","size":[400,296],"afterAnswer":false,"symbol":true},"ls-knoten":{"src":"./assets/quiz/premium/schema-ladung-lose-mittel.webp","course":"ladungssicherung","size":[960,540],"afterAnswer":true,"symbol":true},"ls-lose":{"src":"./assets/quiz/premium/schema-ladung-lose-mittel.webp","course":"ladungssicherung","size":[960,540],"afterAnswer":true,"symbol":true},"ls-kippen":{"src":"./assets/quiz/premium/schema-ladung-kippen.webp","course":"ladungssicherung","size":[960,540],"afterAnswer":true,"symbol":true},"ls-loesen":{"src":"./assets/quiz/premium/schema-ladung-kippen.webp","course":"ladungssicherung","size":[960,540],"afterAnswer":true,"symbol":true},"ls-verpackung":{"src":"./assets/quiz/premium/schema-ladung-verpackung.webp","course":"ladungssicherung","size":[960,540],"afterAnswer":true,"symbol":true},"ls-kontrolle":{"src":"./assets/quiz/premium/schema-ladung-fahrbewegung.webp","course":"ladungssicherung","size":[960,540],"afterAnswer":true,"symbol":true},"ls-bremsen":{"src":"./assets/quiz/premium/schema-ladung-fahrbewegung.webp","course":"ladungssicherung","size":[960,540],"afterAnswer":true,"symbol":true},"ls-kurve":{"src":"./assets/quiz/premium/schema-ladung-fahrbewegung.webp","course":"ladungssicherung","size":[960,540],"afterAnswer":true,"symbol":true},"ls-tueren":{"src":"./assets/quiz/premium/schema-ladung-tueren.webp","course":"ladungssicherung","size":[960,540],"afterAnswer":true,"symbol":true},"ls-wegrollen":{"src":"./assets/quiz/premium/schema-ladung-wegrollen.webp","course":"ladungssicherung","size":[960,540],"afterAnswer":true,"symbol":true},"ls-sicht":{"src":"./assets/quiz/premium/schema-ladung-sicht.webp","course":"ladungssicherung","size":[960,540],"afterAnswer":true,"symbol":true},"ls-beleuchtung":{"src":"./assets/quiz/premium/schema-ladung-heck.webp","course":"ladungssicherung","size":[960,540],"afterAnswer":true,"symbol":true},"as-seillaenge":{"src":"./assets/quiz/premium/abseilen-seil-und-gurt.webp","course":"abseilen","size":[400,296],"afterAnswer":true,"symbol":true},"as-gewicht":{"src":"./assets/quiz/premium/abseilen-seil-und-gurt.webp","course":"abseilen","size":[400,296],"afterAnswer":true,"symbol":true},"as-pendeln":{"src":"./assets/quiz/premium/schema-abseilen-pendeln.webp","course":"abseilen","size":[960,540],"afterAnswer":true,"symbol":true},"as-zweipersonen":{"src":"./assets/quiz/premium/schema-abseilen-zwei-personen.webp","course":"abseilen","size":[960,540],"afterAnswer":true,"symbol":true},"as-haengen":{"src":"./assets/quiz/premium/abseilen-haengeposition.webp","course":"abseilen","size":[400,296],"afterAnswer":true,"symbol":true}});
function questionIllustration(q,large=false,mode='learn',checked=false){
  if(!q)return '';
  const additional=Object.hasOwn(QUIZ_ADDITIONAL_ILLUSTRATIONS,q.id)?QUIZ_ADDITIONAL_ILLUSTRATIONS[q.id]:null;
  if(additional){
    if(q.course!==additional.course||additional.afterAnswer&&(mode!=='learn'||!checked))return '';
  }else if(!Object.hasOwn(QUIZ_ILLUSTRATIONS,q.id)||q.course!==(QUIZ_ILLUSTRATION_COURSES[q.id]||'gabelstapler'))return '';
  const src=additional?.src||QUIZ_ILLUSTRATIONS[q.id],alt=esc(q.context),preview=esc(I18N.t(10));
  const [width,height]=additional?.size||QUIZ_ILLUSTRATION_DIMENSIONS[q.id];
  const image='<img src="'+src+'" alt="'+alt+'" width="'+width+'" height="'+height+'" decoding="async">';
  const note=additional?.symbol?'<figcaption class="quiz-symbol-note">Symbolbild · keine Bedienungsanleitung</figcaption>':'';
  if(large)return '<figure class="question-illustration-large">'+image+note+'</figure>';
  return '<figure class="question-illustration" style="max-width:'+Math.min(width,680,Math.round(width/height*340))+'px"><button type="button" data-action="quiz-illustration" aria-haspopup="dialog" aria-label="'+preview+': '+alt+'">'+image+'<span class="question-illustration-enlarge" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 4.5 4.5M8 10.5h5M10.5 8v5"/></svg>'+preview+'</span></button>'+note+'</figure>';
}
function quizView() {
  if(!run)return examStart();
  const q=localizedQuestion(question(run.ids[run.index])), t=q.course==='gabelstapler'?topic(q.topic):null, courseName=courseLabel(q.course||run.course), categoryLabel=t?.name||courseName, chosen=run.answers[q.id], checked=run.checked.includes(q.id), correct=chosen===q.correct;
  return `<div class="quiz-shell"><div class="quiz-top"><span class="quiz-mode">${icon(run.mode==='learn'?'book':'file')}${run.training?'Dein Fehlertraining':run.mode==='learn'?'Deine Lernrunde':'Deine Theorieprüfung'}</span>${run.mode==='exam'?'<span class="form-caption">Prüfung läuft · Abgabe erforderlich</span>':'<button class="text-link" data-action="exit-run">Runde beenden '+icon('close')+'</button>'}</div><div class="quiz-progress" style="grid-template-columns:repeat(${run.ids.length},1fr)" aria-label="Frage ${run.index+1} von ${run.ids.length}">${run.ids.map((_,i)=>`<span class="${i<run.index?'done':i===run.index?'current':''}"></span>`).join('')}</div><section class="question-card"><div class="question-meta"><span>${esc(categoryLabel)}</span><span>${run.index+1} / ${run.ids.length}</span></div>${selectedLanguage==='de'||QUESTION_LOCALES[selectedLanguage]?.[q.id]?'':'<p class="question-language-notice" role="note">Übersetzung nicht verfügbar – diese Frage wird auf Deutsch angezeigt.</p>'}<h1>${esc(q.title)}</h1><p class="question-context">${esc(q.context)}</p>${questionIllustration(q,false,run.mode,checked)}<div class="answers" role="group" aria-label="Antwortmöglichkeiten">${q.answers.map((answer,i)=>`<button class="answer ${chosen===i?'selected':''} ${checked&&i===q.correct?'correct':''} ${checked&&i===chosen&&!correct?'incorrect':''}" data-action="answer" data-index="${i}" aria-pressed="${chosen===i}" ${checked?'disabled':''}><span class="answer-letter">${String.fromCharCode(65+i)}</span><span>${esc(answer)}</span>${checked&&i===q.correct?icon('check'):''}</button>`).join('')}</div>${checked?`<div class="feedback ${correct?'':'again'}">${icon(correct?'check':'help')}<div><h3>${correct?'Richtig beantwortet.':'Antwort nicht korrekt.'}</h3><p>${esc(q.why)}</p></div></div>`:''}<div class="quiz-bottom"><button class="secondary" data-action="previous" ${run.index===0?'disabled':''}>Zurück</button>${run.mode==='learn'&&!checked?`<button class="primary" data-action="check-answer" ${chosen===undefined?'disabled':''}>Antwort prüfen ${icon('check')}</button>`:`<button class="primary" data-action="next">${run.index===run.ids.length-1?(run.mode==='exam'?'Prüfung abgeben':'Runde abschließen'):'Nächste Frage'} ${icon('arrow')}</button>`}</div></section><p class="question-note">${run.mode==='learn'?'Eine passende Antwort pro Frage. Nimm dir Zeit für die Erklärung.':'Unbeantwortete Fragen werden als falsch gewertet. Deine Abgabe wird gespeichert.'}</p></div>`;
}
function rememberCorrect(id) { const list=data.mastered[student().id]||[]; if(!list.includes(id))list.push(id); data.mastered[student().id]=list; }
let completingRun=false;
async function completeRun() {
  if(completingRun)return;
  completingRun=true;
  try{
    if(!await checkAccess())return;
    if(!run)return;
    if(!active(student())) { run=null;close();go('start');access();return; }
    if(run.mode==='exam'){
      if(!run.attemptId)throw Error('Prüfungsreferenz fehlt.');
      const result=await B.submitExam(run.attemptId,{...run.answers});
      if(!result?.submitted_at||result.id!==run.attemptId||!Number.isInteger(result.score))throw Error('Keine bestätigte Prüfungsabgabe.');
      data.exams=[result,...data.exams.filter(r=>r.id!==result.id)];
      latestResult={...result,mode:'official-exam'};clearExamDraft();run=null;close();go('ergebnis');return;
    }
    const result={id:uid(),student:student().id,mode:run.mode,course:run.course,ids:[...run.ids],answers:{...run.answers},score:run.ids.filter(id=>run.answers[id]===question(id).correct).length,total:run.ids.length,at:new Date().toISOString()};
    const nextMastered=[...new Set([...mastered(),...run.ids.filter(id=>run.answers[id]===question(id).correct)])];
    const nextAnswered=[...new Set([...answeredQuestions(),...run.ids.filter(id=>Number.isInteger(run.answers[id])&&run.answers[id]>=0&&run.answers[id]<3)])];
    // A completed round is only shown as saved after the server has accepted it.
    await B.savePractice({results:[result],mastered:nextMastered,answered:nextAnswered});
    data.mastered[student().id]=nextMastered;
    data.answered[student().id]=nextAnswered;
    data.results.push(result);
    latestResult=result;run=null;close();go('ergebnis');
  }catch{
    toast('Ergebnis noch nicht gespeichert. Die Runde bleibt erhalten – bitte Verbindung prüfen und erneut abschließen.');
  }finally{completingRun=false;}
}
function wrongQuestionIds(result) {
  return (result.ids||[]).filter(id=>{
    const q=question(id);
    return q && result.answers?.[id]!==q.correct;
  });
}
function startMistakeTraining(result) {
  if(!result)return;
  if(!active(student())){access();return;}
  if(run){toast('Beende zuerst deine laufende Runde.');return;}
  const ids=wrongQuestionIds(result);
  if(!ids.length){toast('In dieser Runde gibt es keine Fehler zum Üben.');return;}
  activeCourseId=COURSES.some(c=>c.id===result.course)?result.course:'gabelstapler';
  run={mode:'learn',training:true,course:activeCourseId,ids,index:0,answers:{},checked:[],at:new Date().toISOString()};
  latestResult=null;
  go('uebung');
}
function reviewCards(result) {
  const ids=wrongQuestionIds(result);
  if(!ids.length)return '<div class="result-clean">'+icon('check')+'<div><strong>Keine Fehler in dieser Runde.</strong><p>Alle Fragen wurden richtig beantwortet.</p></div></div>';
  return '<div class="result-error-list">'+ids.map((id,i)=>{
    const q=localizedQuestion(question(id)),choice=result.answers?.[id];
    const selected=Number.isInteger(choice)&&q.answers?.[choice]!==undefined?esc(q.answers[choice]):'Nicht beantwortet';
    return '<details class="result-error"><summary><span class="result-error-index">'+String(i+1).padStart(2,'0')+'</span><span class="result-error-title">'+esc(q.title)+'</span><span class="result-error-chevron" aria-hidden="true">⌄</span></summary><div class="result-error-detail"><div><small>Deine Antwort</small><p class="result-answer-wrong">'+selected+'</p></div><div><small>Richtige Antwort</small><p class="result-answer-correct">'+esc(q.answers[q.correct])+'</p></div><p class="result-error-explanation">'+esc(q.why)+'</p></div></details>';
  }).join('')+'</div>';
}
const examReviewLabel=r=>({passed:'Bestanden',failed:'Nicht bestanden',pending:'Bewertung durch Fahrschule offen'})[r.review]||'Bewertung offen';
function officialExamView(r){
  const percent=Math.round(r.score/r.total*100);
  const evaluated=r.review==='passed'||r.review==='failed';
  const evaluationCopy=evaluated
    ?'Angezeigt wird die auf dem Server gespeicherte Bewertung. Neue Theorieprüfungen werden automatisch ausgewertet und sind ab 60 % richtigen Antworten bestanden.'
    :'Die Punktzahl wurde auf dem Server berechnet. Für diese Prüfung liegt noch keine abschließende Bewertung vor.';
  return heading(esc(courseLabel(r.course))+' · Theorieprüfung','Prüfung abgegeben','Dein Ergebnis wurde auf dem Server gespeichert und ist für die Fahrschule sichtbar.')+
    '<div class="compact-result"><section class="compact-result-summary"><div class="compact-result-head"><div><span class="overline">Theorieprüfung</span><h2>'+esc(examReviewLabel(r))+'</h2><p>'+esc(evaluationCopy)+'</p></div><div class="compact-result-percent">'+percent+'<span>%</span></div></div><div class="compact-result-meter"><span style="width:'+percent+'%"></span></div><div class="compact-result-stats"><div><strong>'+r.score+'</strong><small>Richtig</small></div><div><strong>'+(r.total-r.score)+'</strong><small>Falsch / offen</small></div><div><strong>'+r.total+'</strong><small>Fragen gesamt</small></div></div><p class="form-caption">Abgegeben: '+esc(new Date(r.submitted_at).toLocaleString(languageConfig().locale))+' · Referenz '+esc(r.id.slice(0,8).toUpperCase())+'</p><a class="primary" href="#lernen">Zurück zum Lernbereich</a></section></div>';
}
function resultView() {
  if(!latestResult)return results();
  if(latestResult.mode==='official-exam')return officialExamView(latestResult);
  const r=latestResult,total=Math.max(0,Number(r.total)||0),score=Math.max(0,Math.min(total,Number(r.score)||0));
  const missed=wrongQuestionIds(r).length,percent=total?Math.round(score/total*100):0;
  return heading(esc(courseLabel(r.course))+' · Auswertung','Dein Ergebnis','Die wichtigsten Zahlen und deine Fehler auf einen Blick.')+
  '<div class="compact-result"><section class="compact-result-summary" aria-label="Ergebnisübersicht">'+
  '<div class="compact-result-head"><div><span class="overline">'+(r.mode==='learn'?'Lernrunde':'Früheres Prüfungstraining (Übung)')+'</span><h2>'+(missed?'Runde abgeschlossen':'Alles richtig beantwortet')+'</h2><p>'+(missed?'Sieh dir deine Fehler an und festige die Antworten im Fehlertraining.':'Starke Runde. Wiederhole die Inhalte später zur Festigung.')+'</p></div><div class="compact-result-percent" aria-label="'+percent+' Prozent richtig">'+percent+'<span>%</span></div></div>'+
  '<div class="compact-result-meter" role="progressbar" aria-label="Richtig beantwortet" aria-valuemin="0" aria-valuemax="'+total+'" aria-valuenow="'+score+'"><span style="width:'+percent+'%"></span></div>'+
  '<div class="compact-result-stats"><div><strong>'+score+'</strong><small>Richtig</small></div><div><strong>'+missed+'</strong><small>Fehler / Offen</small></div><div><strong>'+total+'</strong><small>Fragen gesamt</small></div></div>'+
  '<div class="compact-result-buttons">'+(missed?'<button class="primary" data-action="mistake-training" data-id="'+esc(r.id)+'">Fehlertraining starten '+icon('arrow')+'</button>':'<button class="primary" data-action="start-learn" data-course="'+esc(r.course||'gabelstapler')+'">Neue Lernrunde '+icon('arrow')+'</button>')+
  '<a class="secondary" href="#ergebnisse">Zur Lernhistorie</a></div><p class="form-caption">Übungsergebnis · kein offizieller Prüfungsnachweis.</p></section>'+(r.mode==='learn'?examReadinessNotice(r.course||'gabelstapler'):'')+
  '<section class="compact-result-review" aria-label="Fehlerübersicht"><div class="compact-result-review-heading"><div><span class="overline">Deine Nachbereitung</span><h2>Fehler ansehen <span>('+missed+')</span></h2></div><small>Zum Öffnen antippen</small></div>'+reviewCards(r)+'</section></div>';
}
function learningOverview(list){
  const correct=correctlyAnsweredQuestions(),rounds=list.length;
  const metrics=[['Richtig beantwortete Fragen',correct.size+' / '+QUESTIONS.length],['Lernrunden',rounds]];
  const categories=COURSES.map(course=>{
    const progress=courseProgress(course.id,correct),{done,total}=progress,pct=Math.round(done/Math.max(1,total)*100);
    return '<article class="course-progress-row"><div class="course-progress-top"><strong>'+esc(courseLabel(course.id))+'</strong><span>'+done+' von '+total+' richtig</span></div><div class="course-learning-progress-track" role="progressbar" aria-label="'+esc(courseLabel(course.id))+' richtig beantwortete Fragen" aria-valuemin="0" aria-valuemax="'+total+'" aria-valuenow="'+done+'"><span style="width:'+pct+'%"></span></div>'+examReadinessNotice(course.id,progress)+'</article>';
  }).join('');
  return '<section class="learning-overview" aria-label="Mein Lernstand">'+metrics.map(([label,value])=>'<div><small>'+esc(label)+'</small><strong>'+esc(value)+'</strong></div>').join('')+'</section>'+
  '<section class="course-progress-overview" aria-label="Lernfortschritt nach Ausbildungsbereich"><div class="course-progress-intro"><h2>Dein Fortschritt nach Fachbereich</h2></div>'+categories+'</section>';
}
function results() {
  const list=data.results.filter(r=>r.student===student().id).slice().reverse();
  const header=heading('Lernfortschritt','Mein Lernstand','Deine richtig beantworteten Lernfragen und bisherigen Lernrunden im Überblick.',accessLine())+learningOverview(list);
  if(!list.length)return header+'<section class="empty-state"><span class="topic-symbol">'+icon('chart')+'</span><h2>Noch keine Übungsrunden</h2><p>Nach deiner ersten abgeschlossenen Runde erscheinen hier die kompakte Auswertung, aufklappbare Fehler und das Fehlertraining.</p><button class="primary" data-action="start-learn">Lernrunde starten '+icon('arrow')+'</button></section>';
  return header+'<div class="result-history-intro"><div><span class="overline">Dein Lernverlauf</span><strong>'+list.length+' abgeschlossene '+(list.length===1?'Runde':'Runden')+'</strong></div><span>Fehler anzeigen und gezielt üben</span></div><div class="result-history-list">'+list.map(r=>{
    const total=Number(r.total)||r.ids?.length||3,score=Number(r.score)||0,percentage=total?Math.round(score/total*100):0;
    const legacy=r.mode==='legacy',missed=legacy?0:wrongQuestionIds(r).length;
    const name=legacy?'Frühere Übungsrunde':r.mode==='learn'?'Lernrunde':'Früheres Prüfungstraining (Übung)';
    const stamp=Number.isFinite(Date.parse(r.at))?new Date(r.at).toLocaleString(languageConfig().locale,{dateStyle:'medium',timeStyle:'short'}):'';
    return '<article class="result-history-item"><div class="result-history-top"><div class="result-history-description"><span class="result-history-type">'+esc(courseLabel(r.course))+' · '+name+'</span><h2>'+score+' <span>/ '+total+' richtig</span></h2><p>'+esc(stamp)+'</p></div><div class="result-history-percentage" aria-label="'+percentage+' Prozent richtig">'+percentage+'%</div></div><div class="result-history-meter" role="progressbar" aria-label="Richtig beantwortet" aria-valuemin="0" aria-valuemax="'+total+'" aria-valuenow="'+score+'"><span style="width:'+percentage+'%"></span></div>'+
    (legacy?'<p class="result-history-footnote">Für diese ältere Runde liegt keine detaillierte Fehlerauswertung vor.</p>':
      '<div class="result-history-actions"><span class="result-history-missed">'+(missed?missed+' Fehler / offen':'Alle Fragen richtig')+'</span>'+
      (missed?'<button type="button" class="primary" data-action="mistake-training" data-id="'+esc(r.id)+'">Fehlertraining '+icon('arrow')+'</button>':'')+
      '<button type="button" class="text-link" data-action="review-result" data-id="'+esc(r.id)+'">Komplette Auswertung '+icon('arrow')+'</button></div>'+
      '<details class="result-history-details"><summary>Fehler aufklappen <span>('+missed+')</span><span class="result-history-chevron" aria-hidden="true">⌄</span></summary><div class="result-history-detail-body">'+reviewCards(r)+'</div></details>')+'</article>';
  }).join('')+'</div>';
}
function admin(){if(B.isStaff(B.me)){location.href='./verwaltung.html';return '';}return heading('Verwaltung','Kein Verwaltungszugang.','Dieser Bereich ist nur für berechtigte Mitarbeiter zugänglich.');}
function render() { document.documentElement.classList.toggle('exam-locked',run?.mode==='exam'); navigation();const content=route==='start'?home():route==='lernen'?learning():route==='pruefung'?examStart():route==='ergebnisse'?results():route==='verwaltung'?admin():route==='uebung'?quizView():resultView();$('#main').innerHTML=`<div class="page-enter">${content}</div>`;I18N.localize(document.body);navigation(); }
function go(next) { if(location.hash==='#'+next){route=next;render();window.scrollTo({top:0,behavior:'auto'});}else location.hash=next; }
window.addEventListener('hashchange',()=>{let next=location.hash.slice(1);if(next==='verlauf')next='ergebnisse';if(!Object.hasOwn(routeMap,next))next='start';if(next==='uebung'&&!run)next='pruefung';if(next==='ergebnis'&&!latestResult)next='ergebnisse';if(run?.mode==='exam'&&next!=='uebung'){location.hash='uebung';return;}route=next;render();window.scrollTo({top:0,behavior:'auto'});$('#main').focus({preventScroll:true});});
function profile(){
  const s=student();
  modal('Dein Profil & Zugang',`<div class="profile-summary"><span class="profile-avatar">${esc(initials(s.name))}</span><div><strong>${esc(s.name)}</strong><p>${esc(s.email)}</p></div></div><p>${active(s)?'Dein Zugang ist aktiv.':'Dein Zugang ist gesperrt.'}</p><div class="profile-actions"><button class="secondary" data-action="language">🌐 ${esc(languageConfig().name)}</button><a class="secondary" href="./nachweise.html">${esc(passLabel())}</a><a class="secondary" href="./konto.html#einstellungen">Konto & Datenschutz</a></div><div class="profile-footer">${B.isStaff(B.me)?'<a class="text-link" href="./verwaltung.html">Zur Verwaltung ↗</a>':''}<button class="text-link" data-action="logout">Abmelden</button></div>`);
}
function languagePicker() {
  modal(esc(tr('title')),`<p>${esc(tr('intro'))}</p><label class="language-search"><input id="language-search" type="search" autocomplete="off" aria-label="${esc(tr('title'))}" placeholder="${esc(tr('title'))}"></label><div class="language-grid">${I18N.languages.map(language=>`<button class="language-option ${language.code===selectedLanguage?'active':''}" data-action="set-language" data-language="${language.code}" aria-pressed="${language.code===selectedLanguage}"><span class="language-abbr">${language.code.toUpperCase()}</span><span>${esc(language.name)}</span>${language.code===selectedLanguage?`<small>${esc(tr('selected'))}</small>`:''}</button>`).join('')}</div><div class="language-review-note">${icon('shield')}<span>${esc(I18N.t(8))}</span></div>`);
}
function access() { const s=student();modal('Dein Lernzugang',`<div class="notice ${active(s)?'':'warning'}">${icon(active(s)?'check':'lock')}<span>${active(s)?'Dein Zugang ist aktiv.':'Dein Zugang ist gesperrt.'}</span></div><p>${active(s)?'Du kannst alle freigeschalteten Themen und Übungsrunden nutzen.':'Melde dich bei deiner Fahrschule, wenn du weiterlernen möchtest.'}</p><button class="primary" data-action="close">Verstanden ${icon('check')}</button>`); }
function topicInfo(id) { const t=topic(id);if(!t)return;modal(t.name,`<p>${t.description}</p><p>In dieser Lernrunde beantwortest du ${QUESTIONS.filter(q=>q.topic===id).length} Übungsfragen. Nach jeder Frage erhältst du eine fachliche Erläuterung.</p><button class="primary" data-action="start-learn" data-topic="${id}">Mit diesem Thema starten ${icon('arrow')}</button><p class="form-caption">Diese Übungsfragen helfen beim Lernen. Die verbindlichen Prüfungsinhalte vermittelt deine Fahrschule.</p>`); }
function about(){modal('Über Abbate Lernraum',`<p>Deine Anmeldung, deine Zugangsfreigabe und deine Schulungsnachweise werden sicher über das Konto der Fahrschule verwaltet. Nur berechtigte Mitarbeiter können Schulungen und Prüfungsergebnisse bestätigen.</p><p>Das Theorietraining hilft beim Üben und Verstehen. Lernrunden bleiben Übungen. Neue Theorieprüfungen werden automatisch ausgewertet: Ab 60 % richtigen Antworten sind sie bestanden. Die Ergebnisse werden der Fahrschule übermittelt. Sie ersetzen keine praktische Prüfung oder Unterweisung.</p><p>Für Anmeldung, Freischaltungen und die Synchronisierung deines Lernstands benötigst du eine Internetverbindung.</p><div class="profile-footer"><a class="text-link" href="./datenschutz.html">Datenschutz</a><a class="text-link" href="./konto.html#einstellungen">Konto verwalten</a></div>`);}
// The same compact search works for every language in the shared registry.
document.addEventListener('input',event=>{
  if(event.target.id!=='language-search')return;
  const query=event.target.value.trim().toLocaleLowerCase();
  for(const option of document.querySelectorAll('#modal .language-option')){
    option.hidden=!option.textContent.toLocaleLowerCase().includes(query);
  }
});
// A failed optional image must not block or change an exercise.
document.addEventListener('error',event=>{
  if(event.target?.matches?.('.question-illustration img,.question-illustration-large img'))event.target.closest('figure').hidden=true;
},true);
document.addEventListener('click',async event=>{
  if(run?.mode==='exam'){const a=event.target.closest('a[href]'),action=event.target.closest('[data-action]')?.dataset.action;if(a||(action&&!['answer','previous','next','finish','close','close-modal','quiz-illustration'].includes(action))){event.preventDefault();toast('Bitte schließe zuerst deine Theorieprüfung ab.');return;}}
  const nav=event.target.closest('a[href^="#"]');
  if(nav&&run&&nav.getAttribute('href')!=='#uebung') { event.preventDefault();pendingRoute=nav.getAttribute('href').slice(1);askExit();return; }
  const el=event.target.closest('[data-action]');if(!el||el.disabled)return;
  const action=el.dataset.action;
  if(action==='close'||action==='close-modal')close();
  else if(action==='quiz-illustration'&&run&&route==='uebung'){
    const q=localizedQuestion(question(run.ids[run.index]));
    const illustration=questionIllustration(q,true,run.mode,run.checked.includes(q.id));if(illustration)modal(esc(I18N.t(10)),illustration);
  }
  else if(action==='about')about();
  else if(action==='language')languagePicker();
  else if(action==='set-language'){
    if(run?.mode==='exam'){toast('Die Prüfungssprache kann während der Prüfung nicht geändert werden.');return;}
    const nextLanguage=el.dataset.language;
    if(nextLanguage===selectedLanguage){close();return;}
    close();toast(I18N.t(178));
    try{
      await I18N.load(nextLanguage);
      await ensureQuestionLocale(nextLanguage);
      selectedLanguage=nextLanguage;
      localStorage.setItem(LANGUAGE_STORE,selectedLanguage);
      render();toast(`${languageConfig().name} · ${tr('selected')}`);
    }catch(error){
      console.warn('Language pack could not be loaded',error);
      await I18N.load(selectedLanguage);
      render();toast(I18N.t(179));
    }
  }
  else if(action==='profile')profile();
  else if(action==='access')access();
  else if(action==='admin'){location.href='./verwaltung.html';}
  else if(action==='logout'){await B.client.auth.signOut({scope:'local'});location.replace('./konto.html');}
  else if(action==='topic')topicInfo(el.dataset.topic);
  else if(action==='start-learn')startRun('learn',el.dataset.topic,el.dataset.course);
  else if(action==='start-exam'){modal('Theorieprüfung starten',`<p>Wähle deinen Ausbildungsbereich. Pro Kalendertag ist nur eine Prüfung möglich. Nach dem Start musst du sie abschließen, bevor du wieder lernen kannst.</p><div class="mode-grid">${COURSES.map(c=>'<button class="secondary" data-action="confirm-exam-course" data-course="'+esc(c.id)+'">'+esc(courseLabel(c.id))+'</button>').join('')}</div><p class="form-caption">Viel Erfolg bei deiner Theorieprüfung!</p>`);}
  else if(action==='confirm-exam-course')await startRun('exam',undefined,el.dataset.course);
  else if(action==='continue-run'){close();go('uebung');}
  else if(action==='replace-run'){if(await discardRun())startRun(el.dataset.mode,el.dataset.topic,el.dataset.course);}
  else if(action==='answer'&&run&&!completingRun){const q=question(run.ids[run.index]);if(!run.checked.includes(q.id)){run.answers[q.id]=Number(el.dataset.index);stashExam();const y=window.scrollY;render();window.scrollTo({top:y,behavior:'auto'});document.querySelector(`[data-action="answer"][data-index="${el.dataset.index}"]`)?.focus({preventScroll:true});}}
  else if(action==='check-answer'&&run&&run.mode==='learn'){const q=question(run.ids[run.index]);if(run.answers[q.id]===undefined)return;run.checked.push(q.id);if(run.answers[q.id]===q.correct)rememberCorrect(q.id);rememberAnswered(q.id);save();const y=window.scrollY;render();window.scrollTo({top:y,behavior:'auto'});$('.feedback')?.scrollIntoView({block:'nearest',behavior:'smooth'});}
  else if(action==='previous'&&run){run.index=Math.max(0,run.index-1);stashExam();render();}
  else if(action==='next'&&run){if(!active(student())){run=null;go('start');access();return;}if(run.index<run.ids.length-1){run.index++;stashExam();render();window.scrollTo({top:0,behavior:'auto'});}else if(run.mode==='learn'){completeRun();}else{const missing=run.ids.filter(id=>run.answers[id]===undefined).length;modal('Bereit für deine Auswertung?',`<p>${missing?`${missing} Frage${missing===1?' ist':'n sind'} noch unbeantwortet. Bei dieser Prüfung ${missing===1?'zählt sie':'zählen sie'} als falsch.`:'Du hast alle Fragen beantwortet. Nach der verbindlichen Abgabe wird dein Ergebnis gespeichert und der Fahrschule übermittelt.'}</p><button class="primary" data-action="finish">Prüfung verbindlich abgeben ${icon('check')}</button><div class="modal-actions"><button class="text-link" data-action="close">Antworten noch einmal ansehen</button></div>`);}}
  else if(action==='finish')completeRun();
  else if(action==='exit-run'){pendingRoute='start';askExit();}
  else if(action==='confirm-exit'){if(await discardRun()){close();go(pendingRoute||'start');pendingRoute=null;}}
  else if(action==='mistake-training'){const r=data.results.find(r=>r.id===el.dataset.id&&r.student===student().id);startMistakeTraining(r);}
  else if(action==='review-result'){latestResult=data.results.find(r=>r.id===el.dataset.id);go('ergebnis');}
  else if(action==='install')install();
  else if(action==='install-tab')install(el.dataset.platform);
  else if(action==='native-install'&&deferredInstall){const prompt=deferredInstall;deferredInstall=null;prompt.prompt().then(()=>prompt.userChoice).then(choice=>{close();toast(choice.outcome==='accepted'?'Installation angefordert. Starte anschließend über das App-Symbol.':'Du kannst den Lernbereich weiterhin über den Link öffnen.');}).catch(()=>toast('Nutze zum Hinzufügen das Menü deines Browsers.'));}

});
async function discardRun(){
  if(run?.mode==='exam'||completingRun)return false;
  if(run?.attemptId){try{await B.cancelExam(run.attemptId);}catch{toast('Prüfung konnte noch nicht abgebrochen werden. Bitte Verbindung prüfen.');return false;}}
  run=null;return true;
}
function askExit() { if(run?.mode==='exam'){toast('Bitte schließe zuerst deine Theorieprüfung ab.');return;} modal(run?.mode==='exam'?'Prüfung wirklich abbrechen?':'Die Runde wirklich verlassen?',`<p>${run?.mode==='exam'?'Die Prüfung wird ohne Ergebnis abgebrochen. Du kannst anschließend eine neue Prüfung starten.':'Deine noch nicht abgeschlossene Runde wird beendet. Bereits richtig beantwortete Lernfragen bleiben in deinem Lernstand erhalten.'}</p><button class="primary" data-action="confirm-exit">Runde verlassen</button><div class="modal-actions"><button class="text-link" data-action="close">Doch weiterlernen</button></div>`); }
$('#modal').addEventListener('click',event=>{if(event.target===$('#modal')){const r=$('#modal').getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)close();}});
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();deferredInstall=event;});
window.addEventListener('appinstalled',()=>{deferredInstall=null;close();render();toast('Die App wurde hinzugefügt.');});
if(!isNativeApp()&&'serviceWorker' in navigator&&/^https:/.test(location.protocol))navigator.serviceWorker.register('./sw.js').catch(()=>{});
route=location.hash.slice(1)||'start';if(route==='verlauf')route='ergebnisse';if(!Object.hasOwn(routeMap,route)||route==='uebung'||route==='ergebnis')route='start';
function practicePayload(input){
  const ids=QUESTIONS.map(q=>q.id),source=Array.isArray(input?.results)?input.results:[];
  const results=source.filter(r=>r&&typeof r.id==='string'&&r.id.length<=80&&['learn','exam'].includes(r.mode)&&Array.isArray(r.ids)&&Number.isInteger(r.score)&&Number.isInteger(r.total)&&r.score>=0&&r.total<=ids.length&&r.score<=r.total&&Number.isFinite(Date.parse(r.at))).map(r=>({id:r.id,student:B.me.id,mode:r.mode,course:COURSES.some(c=>c.id===r.course)?r.course:'gabelstapler',ids:r.ids.filter(id=>ids.includes(id)),answers:Object.fromEntries(Object.entries(r.answers||{}).filter(([id,a])=>ids.includes(id)&&Number.isInteger(a)&&a>=0&&a<3)),score:r.score,total:r.total,at:new Date(r.at).toISOString()}));
  return {results:results.slice(-100),mastered:Array.isArray(input?.mastered)?input.mastered.filter(id=>ids.includes(id)):[],answered:Array.isArray(input?.answered)?input.answered.filter(id=>ids.includes(id)):[]};
}
let accessRequest=null;
async function checkAccess(){
  if(accessRequest)return accessRequest;
  const work=(async()=>{
    try{
      const me=await B.identity();
      if(!me){if(!B.idleExpired)location.replace('./konto.html');return false;}
      if(!await B.termsAccepted()){location.replace('./konto.html#bedingungen');return false;}
      if(!active(me)){location.replace('./nachweise.html');return false;}
      data.students=[me];return true;
    }catch{
      // Temporary connectivity problems must not destroy an in-progress exercise.
      if(data.selected){
        toast('Verbindung unterbrochen. Deine laufende Runde bleibt erhalten – wir prüfen den Zugang erneut.');
        return false;
      }
      $('#main').innerHTML='<section class="empty-state"><h1>Keine Serververbindung.</h1><p>Bitte prüfe deine Internetverbindung und lade die Seite erneut.</p><a class="primary" href="./index.html">Erneut verbinden</a><a class="text-link" href="./konto.html">Zur Anmeldung</a></section>';
      document.documentElement.removeAttribute('data-loading');return false;
    }
  })();
  accessRequest=work;
  try{return await work;}finally{if(accessRequest===work)accessRequest=null;}
}
function examDraftKey(){return 'abbate-exam-draft:'+B.me?.id;}
function stashExam(){if(run?.mode!=='exam')return;try{localStorage.setItem(examDraftKey(),JSON.stringify({id:run.attemptId,index:run.index,answers:run.answers}));}catch{}}
function clearExamDraft(){try{localStorage.removeItem(examDraftKey());}catch{}}
async function restoreExam(){
 if(B.me?.role!=='learner')return;
 const a=await B.openExam();if(!a)return;
 if(!validExamIds(a.question_ids,a.course))throw Error('Prüfungsfragen fehlen');
 let draft={};try{draft=JSON.parse(localStorage.getItem(examDraftKey())||'{}');}catch{}
 const same=draft.id===a.id;const answers=Object.fromEntries(Object.entries(same&&draft.answers||{}).filter(([id,v])=>a.question_ids.includes(id)&&Number.isInteger(v)&&v>=0&&v<=2));
 run={mode:'exam',course:a.course,ids:a.question_ids,index:same&&Number.isInteger(draft.index)?Math.max(0,Math.min(a.question_ids.length-1,draft.index)):0,answers,checked:[],at:a.started_at,attemptId:a.id,examLanguage:a.language};
 activeCourseId=a.course;
 if(supportedLanguage(a.language))selectedLanguage=a.language;
 route='uebung';location.hash='uebung';
}
window.addEventListener('abbate:idle-expired',stashExam);
window.addEventListener('beforeunload',e=>{if(run?.mode==='exam'&&!B.idleExpired){stashExam();e.preventDefault();e.returnValue='';}});
async function boot(){
  if(!await checkAccess())return;
  data.selected=B.me.id;
  try{
    const practice=practicePayload(await B.loadPractice());data.results=practice.results;data.mastered={[B.me.id]:practice.mastered};data.answered={[B.me.id]:practice.answered};
    await restoreExam();
    await I18N.load(selectedLanguage);
    await ensureQuestionLocale(selectedLanguage);
    render();document.documentElement.removeAttribute('data-loading');
  }catch{document.documentElement.removeAttribute('data-loading');$('#main').innerHTML='<section class="empty-state"><h1>Dein Lernbereich konnte nicht geladen werden.</h1><a class="primary" href="./index.html">Erneut versuchen</a></section>';}
}
boot();

function install(){
  if (!isNativeApp()) {
    location.assign('../#downloads');
    return;
  }
  modal('App bereits installiert', '<p>Du verwendest Abbate Lernraum bereits als eigenständige App. Du kannst ganz normal weiterlernen.</p><button class="primary" data-action="close">Weiterlernen</button>');
} 

B.client.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT'&&!B.idleExpired)location.replace('./konto.html');});
document.addEventListener('visibilitychange',()=>{if(!document.hidden){checkAccess();if(savedRevision<saveRevision)save();}});
setInterval(()=>{if(!document.hidden)checkAccess();},30000);

