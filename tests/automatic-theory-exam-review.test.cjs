'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {PGlite}=require('@electric-sql/pglite');

const sql=name=>fs.readFileSync(path.join('backend',name+'.sql'),'utf8');
const bank=new Map(JSON.parse(sql('theory-exams').split('$exam_bank$')[1]).map(question=>[question.id,question]));

test('automatic theory-exam grading persists the 60% result without changing prior submissions',async t=>{
  const db=new PGlite();
  const school='10000000-0000-0000-0000-000000000001';
  let sequence=0;
  const sessionId=id=>id.replace('20000000','30000000');
  const as=async id=>db.exec(`reset role;set role authenticated;set request.jwt.claim.sub='${id}';set request.jwt.claims='{"session_id":"${sessionId(id)}"}';`);
  const value=async(query,params=[])=>(await db.query(query,params)).rows[0].result;
  async function account(role='learner'){
    const id='20000000-0000-0000-0000-'+String(++sequence).padStart(12,'0');
    await db.exec('reset role');
    await db.query('insert into auth.users(id,email) values($1,$2)',[id,id+'@example.invalid']);
    await db.query('insert into auth.sessions(id,user_id) values($1,$2)',[sessionId(id),id]);
    await db.query("update public.abbate_memberships set role=$1,access_status='active',access_until='2099-01-01' where user_id=$2",[role,id]);
    return id;
  }
  async function start(owner,course){
    await as(owner);
    return value('select public.abbate_exam_start($1,$2,$3) as result',[school,course,'de']);
  }
  function answers(attempt,correct,leaveUnanswered=false){
    return Object.fromEntries(attempt.ids.flatMap((id,index)=>
      index<correct?[[id,bank.get(id).correct]]:
        leaveUnanswered?[]:[[id,(bank.get(id).correct+1)%3]]));
  }
  const submit=(attempt,response)=>value('select public.abbate_exam_submit($1,$2::jsonb) as result',[attempt.id,JSON.stringify(response)]);
  const stored=id=>value('select to_jsonb(a) as result from public.abbate_exam_attempts a where id=$1',[id]);

  try{
    await db.exec(`
      create schema auth;
      create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}');
      create table auth.sessions(id uuid primary key,user_id uuid references auth.users on delete cascade,created_at timestamptz default now(),not_after timestamptz);
      create role anon;create role authenticated;create role service_role bypassrls;
      grant usage on schema auth to authenticated;
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
      grant execute on function auth.uid(),auth.jwt() to authenticated;
    `);
    for(const name of ['schema','accounts','live','theory-exams','guest-theory-exams','account-only-theory-exams','mandatory-exam-completion'])await db.exec(sql(name));
    await db.query('insert into public.abbate_schools values($1,$2)',[school,'Synthetic test school']);
    await db.query('insert into abbate_private.registration_settings values(true,$1)',[school]);
    const admin=await account('admin');

    // Historical records are created with the real old RPC before replacing it.
    const openOwner=await account(),openTwenty=await start(openOwner,'gabelstapler');
    assert.equal(openTwenty.ids.length,20);
    const pendingOwner=await account(),pendingAttempt=await start(pendingOwner,'krane');
    const oldPending=await submit(pendingAttempt,answers(pendingAttempt,20));
    assert.equal(oldPending.review,'pending');
    const reviewedOwner=await account(),reviewedAttempt=await start(reviewedOwner,'hebebuehnen');
    await submit(reviewedAttempt,answers(reviewedAttempt,14));
    await as(admin);
    const oldReviewed=await value("select public.abbate_exam_review($1,'failed') as result",[reviewedAttempt.id]);
    assert.equal(oldReviewed.reviewed_by,admin);

    await db.exec('reset role');
    await db.exec(sql('forklift-30-question-exams'));
    await db.exec(sql('automatic-theory-exam-review'));

    const graded=[];
    for(const example of [
      {course:'krane',total:20,correct:11,expected:'failed',unanswered:false},
      {course:'krane',total:20,correct:12,expected:'passed',unanswered:true},
      {course:'gabelstapler',total:30,correct:17,expected:'failed',unanswered:true},
      {course:'gabelstapler',total:30,correct:18,expected:'passed',unanswered:false},
      {course:'abseilen',total:20,correct:0,expected:'failed',unanswered:true}
    ]){
      await t.test(`${example.correct}/${example.total} is ${example.expected}${example.unanswered?' with unanswered questions':''}`,async()=>{
        const owner=await account(),attempt=await start(owner,example.course);
        assert.equal(attempt.ids.length,example.total);
        const result=await submit(attempt,answers(attempt,example.correct,example.unanswered));
        assert.equal(result.score,example.correct);
        assert.equal(result.total,example.total);
        assert.equal(result.review,example.expected);
        assert.ok(result.submitted_at);
        assert.equal(result.reviewed_at,result.submitted_at);
        assert.equal(result.reviewed_by,null,'Automatic scoring must not impersonate a human reviewer');
        assert.equal(result.details.length,example.total);
        assert.equal(result.details.filter(detail=>detail.selected===null).length,example.unanswered?example.total-example.correct:0);
        assert.deepEqual(await stored(result.id),result);
        graded.push({owner,attempt,result});
      });
    }

    await t.test('an open historical 20-question forklift exam keeps its own denominator',async()=>{
      await as(openOwner);
      const resumed=await start(openOwner,'gabelstapler');
      assert.equal(resumed.id,openTwenty.id);
      assert.equal(resumed.ids.length,20);
      const result=await submit(openTwenty,answers(openTwenty,12,true));
      assert.equal(result.total,20);
      assert.equal(result.score,12);
      assert.equal(result.review,'passed');
    });

    await t.test('retries cannot re-score automatic results or historic pending/manual assessments',async()=>{
      for(const {owner,attempt,result} of graded){
        await as(owner);
        assert.deepEqual(await submit(attempt,answers(attempt,attempt.ids.length)),result);
        assert.deepEqual(await submit(attempt,{}),result);
      }
      for(const [owner,attempt,result] of [[pendingOwner,pendingAttempt,oldPending],[reviewedOwner,reviewedAttempt,oldReviewed]]){
        await as(owner);
        assert.deepEqual(await stored(attempt.id),result,'Applying the migration must not backfill old submissions');
        assert.deepEqual(await submit(attempt,null),result,'The existing submission wins before new-answer validation');
      }
    });

    await t.test('the staff results archive reads automatic grades without a manual review',async()=>{
      await as(admin);
      const archive=(await db.query('select id,score,total,review,reviewed_at from public.abbate_exam_attempts where school_id=$1 and submitted_at is not null',[school])).rows;
      for(const {result} of graded){
        const row=archive.find(item=>item.id===result.id);
        assert.ok(row,'The submitted attempt must appear in the staff archive');
        assert.equal(row.review,result.review);
        assert.equal(row.score,result.score);
        assert.equal(row.total,result.total);
        assert.ok(row.reviewed_at);
      }
    });

    await t.test('ownership, direct-write protection and one-exam-per-day rules still apply',async()=>{
      const outsider=await account();
      await as(outsider);
      await assert.rejects(submit(graded[0].attempt,{}),/not available/i);
      assert.equal((await db.query('select id from public.abbate_exam_attempts')).rows.length,0);
      await assert.rejects(db.exec("update public.abbate_exam_attempts set review='passed'"),/permission denied/i);
      await as(graded[0].owner);
      await assert.rejects(value("select public.abbate_exam_start($1,'krane','de') as result",[school]),/DAILY_EXAM_LIMIT/);
      await db.exec('reset role;set role anon');
      await assert.rejects(submit(graded[0].attempt,{}),/permission denied/i);
    });

    await t.test('automatic grading creates no qualifications or fabricated staff audit entries',async()=>{
      await db.exec('reset role');
      assert.equal((await db.query('select count(*)::int as count from public.abbate_completions')).rows[0].count,0);
      const reviews=(await db.query('select reviewer from abbate_private.exam_reviews')).rows;
      assert.deepEqual(reviews,[{reviewer:admin}],'Only the historical human assessment belongs in the staff audit');
    });
  }finally{
    await db.close();
  }
});
