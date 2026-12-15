'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {PGlite}=require('@electric-sql/pglite');

test('participant name history is read-only, scoped to one learner and protected by live administrator access',async t=>{
  const db=new PGlite();
  const school='10000000-0000-0000-0000-000000000001';
  const otherSchool='10000000-0000-0000-0000-000000000002';
  const admin='20000000-0000-0000-0000-000000000001';
  const learner='20000000-0000-0000-0000-000000000002';
  const secondLearner='20000000-0000-0000-0000-000000000003';
  const trainer='20000000-0000-0000-0000-000000000004';
  const otherAdmin='20000000-0000-0000-0000-000000000005';
  const otherLearner='20000000-0000-0000-0000-000000000006';
  const missing='20000000-0000-0000-0000-000000000099';
  const sid=id=>id.replace('20000000','30000000');
  const as=async (id,session=sid(id))=>{
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",
      [id,JSON.stringify({session_id:session})]);
    await db.exec('set role authenticated');
  };
  const history=(target=learner,scope=school)=>db.query(
    'select * from public.abbate_admin_participant_name_history($1,$2)',[scope,target]);
  const denied=work=>assert.rejects(work,error=>error.code==='42501');
  const addEvent=async ({target=learner,scope=school,actor=admin,action='name_changed',before,after,at})=>{
    const result=await db.query(`insert into abbate_private.account_audit
      (school_id,actor_id,target_id,action,before_value,after_value,created_at)
      values($1,$2,$3,$4,$5,$6,$7) returning id`,
      [scope,actor,target,action,JSON.stringify(before),JSON.stringify(after),at]);
    return result.rows[0].id;
  };
  try{
    await db.exec(`create schema auth;
      create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}');
      create table auth.sessions(id uuid primary key,user_id uuid references auth.users on delete cascade,
        created_at timestamptz default now(),not_after timestamptz);
      create role anon;create role authenticated;create role service_role bypassrls;
      grant usage on schema auth to authenticated;
      create function auth.uid() returns uuid language sql stable
        as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      create function auth.jwt() returns jsonb language sql stable
        as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
      grant execute on function auth.uid(),auth.jwt() to authenticated;`);
    for(const file of ['backend/schema.sql','backend/accounts.sql','backend/live.sql',
      'backend/participant-name-history.sql'])await db.exec(readFileSync(file,'utf8'));
    await db.query('insert into public.abbate_schools(id,name) values($1,$2),($3,$4)',
      [school,'First school',otherSchool,'Second school']);
    await db.query('insert into abbate_private.registration_settings(singleton,school_id) values(true,$1)',[school]);
    for(const [id,name,role,scope] of [
      [admin,'Anna Administrator','admin',school],
      [learner,'Lea Neu','learner',school],
      [secondLearner,'Zweiter Teilnehmer','learner',school],
      [trainer,'Tina Trainer','trainer',school],
      [otherAdmin,'Andere Administration','admin',otherSchool],
      [otherLearner,'Anderer Teilnehmer','learner',otherSchool]
    ]){
      await db.query('update abbate_private.registration_settings set school_id=$1',[scope]);
      await db.query('insert into auth.users(id,email,raw_user_meta_data) values($1,$2,$3)',
        [id,id+'@example.test',JSON.stringify({display_name:name})]);
      await db.query("update public.abbate_memberships set role=$1,access_status='active' where school_id=$2 and user_id=$3",
        [role,scope,id]);
      await db.query('insert into auth.sessions(id,user_id) values($1,$2)',[sid(id),id]);
    }
    // One actor has different school profiles: the history must not leak the other school name.
    await db.query("insert into public.abbate_memberships(school_id,user_id,role,access_status) values($1,$2,'learner','active')",
      [otherSchool,admin]);
    await db.query('insert into public.abbate_profiles(school_id,user_id,display_name) values($1,$2,$3)',
      [otherSchool,admin,'Name from another school']);

    const earlier='2026-01-01T10:00:00.000Z',sameTime='2026-02-01T10:30:00.000Z';
    const first=await addEvent({before:{display_name:'Lea Alt'},after:{display_name:'Lea Zwischen',certificates_invalidated:2},at:earlier});
    const second=await addEvent({before:{display_name:'Lea Zwischen'},after:{display_name:'Lea Neu'},at:sameTime});
    const latest=await addEvent({actor:null,before:{display_name:'Lea Neu'},after:{display_name:'Lea Aktuell'},at:sameTime});
    await addEvent({action:'access_changed',before:{display_name:'Not a name correction'},after:{status:'active'},at:sameTime});
    await addEvent({target:secondLearner,before:{display_name:'Other learner before'},after:{display_name:'Other learner after'},at:sameTime});
    await addEvent({scope:otherSchool,target:learner,actor:otherAdmin,before:{display_name:'Other school before'},after:{display_name:'Other school after'},at:sameTime});

    await t.test('administrator receives only the selected learner name changes, with stable newest-first ordering',async()=>{
      await as(admin);
      const {rows}=await history();
      assert.equal(rows.length,3);
      assert.deepEqual(rows.map(row=>String(row.id)),[latest,second,first].map(String));
      assert.deepEqual(rows.map(row=>[row.previous_name,row.new_name,row.changed_by]),[
        ['Lea Neu','Lea Aktuell',null],
        ['Lea Zwischen','Lea Neu','Anna Administrator'],
        ['Lea Alt','Lea Zwischen','Anna Administrator']
      ]);
      assert.equal(new Date(rows[0].changed_at).toISOString(),sameTime);
      assert.deepEqual(Object.keys(rows[0]).sort(),['id','previous_name','new_name','changed_at','changed_by'].sort());
    });

    await t.test('a learner without recorded name changes returns an empty history',async()=>{
      await as(otherAdmin);
      assert.deepEqual((await history(otherLearner,otherSchool)).rows,[]);
    });

    await t.test('learners, trainers and administrators of a different school are denied',async()=>{
      for(const id of [learner,trainer,otherAdmin]){
        await as(id);
        await denied(history());
      }
      await as(admin);
      await denied(history(otherLearner,otherSchool));
      await denied(history(otherLearner));
      await denied(history(admin));
      await denied(history(missing));
      await denied(history(null));
      await denied(history(learner,null));
    });

    await t.test('anonymous calls and an authenticated role without identity are denied',async()=>{
      await as('','');
      await denied(history());
      await db.exec('reset role;set role anon');
      await denied(history());
    });

    await t.test('paused or expired administrator access is denied',async()=>{
      await db.exec('reset role');
      await db.query("update public.abbate_memberships set access_status='paused' where school_id=$1 and user_id=$2",[school,admin]);
      await as(admin);
      await denied(history());
      await db.exec('reset role');
      await db.query("update public.abbate_memberships set access_status='active',access_until='2000-01-01' where school_id=$1 and user_id=$2",[school,admin]);
      await as(admin);
      await denied(history());
      await db.exec('reset role');
      await db.query('update public.abbate_memberships set access_until=null where school_id=$1 and user_id=$2',[school,admin]);
    });

    await t.test('expired, revoked or mismatched sessions cannot expose the history',async()=>{
      await db.exec('reset role');
      await db.query("update auth.sessions set not_after=now()-interval '1 minute' where id=$1",[sid(admin)]);
      await as(admin);
      await denied(history());
      await db.exec('reset role');
      await db.query('update auth.sessions set not_after=null where id=$1',[sid(admin)]);
      await as(admin,sid(learner));
      await denied(history());
      await db.exec('reset role');
      await db.query('delete from auth.sessions where id=$1',[sid(admin)]);
      await as(admin);
      await denied(history());
      await db.exec('reset role');
      await db.query('insert into auth.sessions(id,user_id) values($1,$2)',[sid(admin),admin]);
    });

    await t.test('the full private audit remains unreadable and unmodifiable even to app administrators',async()=>{
      await as(admin);
      await denied(db.query('select * from abbate_private.account_audit'));
      await denied(db.query("insert into abbate_private.account_audit(school_id,target_id,action) values($1,$2,'name_changed')",[school,learner]));
      await denied(db.query('update abbate_private.account_audit set before_value=null'));
      await denied(db.query('delete from abbate_private.account_audit'));
      assert.equal((await history()).rows.length,3);
    });

    await t.test('all recorded name changes are returned without an arbitrary history limit',async()=>{
      await db.exec('reset role');
      await db.query(`insert into abbate_private.account_audit
        (school_id,actor_id,target_id,action,before_value,after_value,created_at)
        select $1::uuid,$2::uuid,$3::uuid,'name_changed',
          jsonb_build_object('display_name','Previous '||n),
          jsonb_build_object('display_name','Updated '||n),
          '2026-03-01T12:00:00Z'::timestamptz from generate_series(1,205) n`,[school,admin,learner]);
      await as(admin);
      const {rows}=await history();
      assert.equal(rows.length,208);
      assert.equal(rows[0].new_name,'Updated 205');
      assert.equal(rows[204].new_name,'Updated 1');
      assert.equal(rows[207].previous_name,'Lea Alt');
    });
  }finally{await db.close();}
});
