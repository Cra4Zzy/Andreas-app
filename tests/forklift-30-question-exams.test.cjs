'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const app=fs.readFileSync('dist/app.js','utf8'),sql=fs.readFileSync('backend/forklift-30-question-exams.sql','utf8');
test('forklift exam uses 30 questions but supports existing 20-question attempts',()=>{
 const helper=app.slice(app.indexOf('const examQuestionCount='),app.indexOf('const DAY_MS='));
 const api=new Function('question',helper+';return {examQuestionCount,validExamIds};')(id=>({course:id.startsWith('g')?'gabelstapler':'krane'}));
 const ids=(n,prefix)=>Array.from({length:n},(_,i)=>prefix+i);
 assert.equal(api.examQuestionCount('gabelstapler'),30);assert.equal(api.examQuestionCount('krane'),20);
 assert.equal(api.validExamIds(ids(30,'g'),'gabelstapler'),true);assert.equal(api.validExamIds(ids(20,'g'),'gabelstapler'),true);
 assert.equal(api.validExamIds(ids(30,'k'),'krane'),false);assert.equal(api.validExamIds(ids(20,'k'),'krane'),true);
 assert.equal(api.validExamIds(Array(30).fill('g1'),'gabelstapler'),false);assert.equal(api.validExamIds(ids(30,'k'),'gabelstapler'),false);
 assert.match(app,/Math\.min\(a\.question_ids\.length-1,draft\.index\)/);
 assert.match(sql,/limit question_count/);assert.match(sql,/jsonb_array_length\(key_data\)<>a\.total/);assert.match(sql,/score BETWEEN 0 AND total/);assert.match(sql,/cardinality\(question_ids\)=total/);
});
