'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const source=fs.readFileSync(path.join(__dirname,'../dist/app.js'),'utf8');
function section(start,end){
 const a=source.indexOf(start),b=source.indexOf(end,a);
 assert.ok(a>=0&&b>a,'Expected application section: '+start);
 return source.slice(a,b);
}
const progressCode=section('const mastered = ()','let saveTimer,');
const learningCode=section('const courseFilms=','function examStart()');
const resultCode=section('const examReviewLabel=','function results()');
const clickCode=section("document.addEventListener('click',async event=>{",'async function discardRun()');
const ids=(prefix,count)=>Array.from({length:count},(_,i)=>prefix+i);
const questions=(course,prefix,count)=>ids(prefix,count).map((id,i)=>({id,course,correct:i%3}));

function scene({pool=200,mastered=[],answered=[],results=[],latestResult=null}={}){
 const QUESTIONS=[...questions('gabelstapler','g',pool),...questions('krane','k',100)];
 const COURSES=[{id:'gabelstapler',name:'Gabelstapler'},{id:'krane',name:'Krane'}]
  .map(c=>({...c,active:true,desc:'',icon:'file',color:''}));
 const context={
  QUESTIONS,COURSES,navigator:{userAgent:''},
  data:{mastered:{learner:mastered},answered:{learner:answered},results},
  student:()=>({id:'learner'}),
  courseQuestions:id=>QUESTIONS.filter(q=>q.course===id),
  courseLabel:id=>COURSES.find(c=>c.id===id)?.name||'Gabelstapler',
  esc:value=>String(value),icon:name=>'<svg data-icon="'+name+'"></svg>',
  courseArtwork:()=>'',heading:()=>'',accessLine:()=>'',
  PRACTICE_BANK:{courses:{gabelstapler:{url:'#',source:'DGUV'},krane:{url:'#',source:'DGUV'}}},
  ROUND_QUESTION_LIMIT:20,selectedLanguage:'de',QUESTION_LOCALES:{},
  latestResult,wrongQuestionIds:()=>[],reviewCards:()=>'',
  languageConfig:()=>({locale:'de-DE'}),Date
 };
 vm.runInNewContext(progressCode+learningCode+resultCode+
  ';globalThis.ui={homeFilms,courseProgress,examReadinessNotice,learning,learningOverview,resultView,officialExamView};',context);
 return context;
}

test('one correct answer in a perfect one-question round does not qualify an entire course',()=>{
 const ctx=scene({results:[{student:'learner',ids:['g0'],answers:{g0:0},score:1,total:1}]});
 assert.equal(ctx.ui.courseProgress('gabelstapler').done,1);
 assert.equal(ctx.ui.courseProgress('gabelstapler').total,200);
 assert.equal(ctx.ui.examReadinessNotice('gabelstapler'),'');
 assert.match(ctx.ui.learning(),/data-action="start-exam" data-course="gabelstapler"/,
  'readiness is a recommendation, not a new exam access restriction');
});

test('the 80 percent milestone uses exact counts rather than rounded percentages',()=>{
 for(const [pool,done,ready] of [[50,39,false],[50,40,true],[200,159,false],[200,160,true],[201,160,false],[201,161,true],[200,200,true]]){
  const ctx=scene({pool,mastered:ids('g',done)});
  const html=ctx.ui.examReadinessNotice('gabelstapler');
  assert.equal(Boolean(html),ready,done+'/'+pool);
  if(ready){
   assert.match(html,/Du bist prüfungsbereit/);
   assert.ok(html.includes(done+' von '+pool+' Fragen richtig beantwortet'));
  }
 }
 assert.equal(scene({pool:0}).ui.examReadinessNotice('gabelstapler'),'','empty course cannot be ready');
});

test('wrong, duplicate, retired and other learners answers cannot inflate course readiness',()=>{
 const own=ids('g',159);
 const ctx=scene({mastered:[...own,...own,'retired-question'],answered:['g159','g160'],results:[
  {student:'learner',ids:['g0','g159'],answers:{g0:0,g159:2}},
  {student:'someone-else',ids:['g159','g160'],answers:{g159:0,g160:1}},
  {student:'learner',ids:ids('k',100),answers:Object.fromEntries(ids('k',100).map((id,i)=>[id,i%3]))}
 ]});
 assert.equal(ctx.ui.courseProgress('gabelstapler').done,159);
 assert.equal(ctx.ui.examReadinessNotice('gabelstapler'),'');
 assert.match(ctx.ui.examReadinessNotice('krane'),/data-ready-course="krane"/);
});

test('course cards and progress show the ready hint only for the qualifying course',()=>{
 const ctx=scene({mastered:ids('k',80)});
 for(const html of [ctx.ui.learning(),ctx.ui.learningOverview([])]){
  assert.match(html,/data-ready-course="krane"/);
  assert.doesNotMatch(html,/data-ready-course="gabelstapler"/);
  assert.match(html,/data-action="confirm-exam-course" data-course="krane"/);
  assert.match(html,/80 von 100 Fragen richtig beantwortet/);
 }
});

test('the learning-round result uses saved full-course progress, not the round percentage',()=>{
 const round={id:'round',mode:'learn',course:'gabelstapler',score:1,total:1,ids:['g0'],answers:{g0:0}};
 const ctx=scene({mastered:['g0'],latestResult:round});
 assert.doesNotMatch(ctx.ui.resultView(),/data-ready-course=/);
 ctx.data.mastered.learner=ids('g',160);
 assert.match(ctx.ui.resultView(),/160 von 200 Fragen richtig beantwortet/);
 assert.match(ctx.ui.resultView(),/data-ready-course="gabelstapler"/);
 ctx.latestResult={...round,mode:'exam'};
 assert.doesNotMatch(ctx.ui.resultView(),/data-ready-course=/,'legacy practice results receive no new exam hint');
});

test('the ready CTA reaches the existing course-specific action and respects the running-exam lock',async()=>{
 const ctx=scene({mastered:ids('k',80)}),calls=[],notices=[];
 let click,prevented=false;
 Object.assign(ctx,{
  run:null,document:{addEventListener:(type,handler)=>{if(type==='click')click=handler;}},
  startRun:async(...args)=>{calls.push(args);},toast:message=>notices.push(message)
 });
 vm.runInNewContext(clickCode,ctx);
 const markup=ctx.ui.examReadinessNotice('krane');
 const [,action,course]=markup.match(/data-action="([^"]+)" data-course="([^"]+)"/);
 const button={dataset:{action,course},disabled:false};
 const event={target:{closest:selector=>selector==='[data-action]'?button:null},preventDefault:()=>{prevented=true;}};
 await click(event);
 assert.deepEqual(calls,[['exam',undefined,'krane']]);
 calls.length=0;ctx.run={mode:'exam'};
 await click(event);
 assert.equal(calls.length,0);
 assert.equal(prevented,true);
 assert.match(notices[0],/zuerst deine Theorieprüfung/);
});

test('official results show server decisions even if a historical score suggests a different outcome',()=>{
 const ctx=scene();
 const base={id:'exam-1234',course:'gabelstapler',submitted_at:'2026-12-14T12:00:00Z',total:20};
 assert.match(ctx.ui.officialExamView({...base,score:20,review:'failed'}),/<h2>Nicht bestanden<\/h2>/);
 assert.match(ctx.ui.officialExamView({...base,score:1,review:'passed'}),/<h2>Bestanden<\/h2>/);
 const pending=ctx.ui.officialExamView({...base,score:20,review:'pending'});
 assert.match(pending,/<h2>Bewertung durch Fahrschule offen<\/h2>/);
 assert.match(pending,/noch keine abschließende Bewertung/);
 assert.doesNotMatch(pending,/als bestanden|<h2>Bestanden<\/h2>/);
});

test('readiness and automatic-result copy resolve through the existing language engine in every language',async()=>{
 const context={};
 for(const name of ['i18n-packs.js','i18n-ru.js','i18n-uk.js','i18n-modern.js','i18n.js']){
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../dist',name),'utf8'),context);
 }
 const i18n=context.ABBATE_I18N;
 const visibleCopy=[
  'Du bist prüfungsbereit','Prüfungsbereitschaft','Theorieprüfung starten',
  'Theorieprüfungen werden automatisch ausgewertet. Ab 60 % richtigen Antworten ist die Theorieprüfung bestanden. Die Ergebnisse werden an die Fahrschule übermittelt. Praktische Prüfungen und Unterweisungen bleiben gesondert erforderlich.',
  'Angezeigt wird die auf dem Server gespeicherte Bewertung. Neue Theorieprüfungen werden automatisch ausgewertet und sind ab 60 % richtigen Antworten bestanden.',
  'Die Punktzahl wurde auf dem Server berechnet. Für diese Prüfung liegt noch keine abschließende Bewertung vor.',
  'Das Theorietraining hilft beim Üben und Verstehen. Lernrunden bleiben Übungen. Neue Theorieprüfungen werden automatisch ausgewertet: Ab 60 % richtigen Antworten sind sie bestanden. Die Ergebnisse werden der Fahrschule übermittelt. Sie ersetzen keine praktische Prüfung oder Unterweisung.'
 ];
 for(const {code} of i18n.languages.filter(l=>l.code!=='de')){
  await i18n.load(code);
  for(const copy of visibleCopy){
   const translated=i18n.text(copy);
   assert.ok(translated.trim());
   assert.notEqual(translated,copy,code+': '+copy);
   if(copy.includes('60 %'))assert.match(translated,/60/,'pass threshold survives translation');
  }
  const counts=i18n.text('40 von 50 Fragen richtig beantwortet');
  assert.notEqual(counts,'40 von 50 Fragen richtig beantwortet',code+' progress-template translation');
  assert.match(counts,/40/);assert.match(counts,/50/);
 }
});

test('forklift film loads only on demand and stays in the Android viewer',()=>{
 const ctx=scene();
 const html=ctx.ui.learning();
 assert.equal((html.match(/class="forklift-film"/g)||[]).length,2);
 assert.match(html.split('</article>')[0],/href="\.\/stapler-film\.html#film"/);
 assert.doesNotMatch(html,/<iframe|player\.vimeo\.com/);
 ctx.navigator.userAgent='Android AbbateAndroid/2';
 const player='https://player.vimeo.com/video/864355565?h=d3ca235684';
 const link=ctx.ui.learning().match(/class="forklift-film"><a [^>]+>/)[0];
 assert.match(link,/href="\.\/stapler-film\.html#app"/);
 assert.doesNotMatch(link,/target=|vimeo\.com/);
 assert.ok(fs.readFileSync(path.join(__dirname,'../dist/stapler-film.html'),'utf8').includes('src="'+player+'"'));
});

test('crane card opens the official Carl Stahl embed on demand in the same Android view',()=>{
 const ctx=scene(),html=ctx.ui.learning();
 assert.doesNotMatch(html,/<iframe|youtube-nocookie|youtu[.]be|[.]mp4/i);
 const cards=html.split('</article>');
 assert.doesNotMatch(cards[0],/kran-film/);
 assert.match(cards[1],/href="[.]\/kran-film[.]html#film"/);
 assert.match(cards[1],/Sicherer Kranbetrieb/);
 assert.match(cards[1],/YouTube/);
 ctx.navigator.userAgent='Android AbbateAndroid/2';
 const link=ctx.ui.learning().split('</article>')[1].match(/class="forklift-film"><a [^>]+>/)[0];
 assert.match(link,/href="[.]\/kran-film[.]html#app"/);
 assert.doesNotMatch(link,/target=|youtube/i);
 const page=fs.readFileSync(path.join(__dirname,'../dist/kran-film.html'),'utf8');
 assert.ok(page.includes('src="https://www.youtube-nocookie.com/embed/99Kt5K9p3cA?playsinline=1'));
 assert.ok(page.includes('referrerpolicy="strict-origin-when-cross-origin"'));
});

test('start page links to each available film without loading external players',()=>{
 const ctx=scene(),html=ctx.ui.homeFilms();
 assert.match(html,/Lernfilme/);
 for(const name of ['kran','stapler'])assert.ok(html.includes(name+'-film.html#film'));
 assert.doesNotMatch(html,/<iframe|https:/);
 ctx.navigator.userAgent='Android AbbateAndroid/2';
 const mobile=ctx.ui.homeFilms();
 assert.equal((mobile.match(/-film.html#app/g)||[]).length,2);
 assert.doesNotMatch(mobile,/target=/);
 ctx.COURSES[0].active=false;
 assert.doesNotMatch(ctx.ui.homeFilms(),/stapler-film/);
});
