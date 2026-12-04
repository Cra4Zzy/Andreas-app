'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const app=fs.readFileSync('dist/app.js','utf8'),sw=fs.readFileSync('dist/sw.js','utf8'),html=fs.readFileSync('dist/index.html','utf8'),css=fs.readFileSync('dist/experience.css','utf8');
const ids=['gabelstapler','hebebuehnen','krane','lasten','bagger','ladungssicherung','abseilen'];
test('all seven course artworks are actual optimized WebP files, cached in the static shell',()=>{
 let total=0;
 for(const id of ids){
  const path='dist/assets/courses/'+id+'.webp',bytes=fs.readFileSync(path);
  assert.equal(bytes.toString('ascii',0,4),'RIFF');assert.equal(bytes.toString('ascii',8,12),'WEBP');
  assert.ok(bytes.length>10000&&bytes.length<150000,id);total+=bytes.length;
  assert.ok(sw.includes('"./assets/courses/'+id+'.webp"'));
 }
 assert.ok(total<600000,'all artwork must stay under 600 KB');
 for(const file of ['app.js','experience.css']){
  const version=html.match(new RegExp(file.replace('.','\\.')+'\\?v=\\d+'))[0];
  assert.ok(sw.includes('"./'+version+'"'));
 }
});
test('course artwork is decorative, lazy-loaded and uses fixed intrinsic sizing',()=>{
 const source=app.slice(app.indexOf('function courseArtwork('),app.indexOf('function topicRows()'));
 const artwork=new Function('esc',source+';return courseArtwork;')(String);
 for(const id of ids){
  const img=artwork({id},'hero');
  assert.ok(img.includes('./assets/courses/'+id+'.webp'));assert.match(img,/width="1279" height="720" alt="" loading="lazy" decoding="async"/);
 }
 assert.match(app,/courseArtwork\(course,'thumb'\)/);assert.match(app,/courseArtwork\(course,'hero'\)/);
 assert.match(css,/\.qualification-visual\{/);assert.match(css,/\.course-thumbnail \.course-artwork\{/);
});
test('course cards preserve existing learning and exam actions and do not add decorative pictures to question rendering',()=>{
 const learning=app.slice(app.indexOf('function learning() {'),app.indexOf('function examStart() {'));
 assert.match(learning,/data-action="start-learn"/);assert.match(learning,/data-action="start-exam"/);
 assert.match(learning,/course-learning-progress/);
 const quiz=app.slice(app.indexOf('function questionIllustration('),app.indexOf('function install()'));
 assert.doesNotMatch(quiz,/courseArtwork\(/);
 assert.match(app,/const examQuestionCount=course=>course==='gabelstapler'\?30:20/);
});
