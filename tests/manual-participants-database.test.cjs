'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync,readdirSync}=require('node:fs');
const {PGlite}=require('@electric-sql/pglite');

const migrationName=readdirSync('supabase/migrations')
  .find(name=>name.endsWith('_manual_participants.sql'));
assert.ok(migrationName,'The manual-participant migration must be tracked.');
const migration=readFileSync('supabase/migrations/'+migrationName,'utf8');
assert.equal(migration,readFileSync('backend/manual-participants.sql','utf8'));

test('manual participants remain separate from Auth and preserve existing accounts and records',async t=>{
  const db=new PGlite();
  const school='10000000-0000-0000-0000-000000000001';
  const otherSchool='10000000-0000-0000-0000-000000000002';
  const admin='20000000-0000-0000-0000-000000000001';
  const learner='20000000-0000-0000-0000-000000000002';
  const trainer='20000000-0000-0000-0000-000000000003';
  const otherAdmin='20000000-0000-0000-0000-000000000004';
  const secondAdmin='20000000-0000-0000-0000-000000000005';
  const otherLearner='20000000-0000-0000-0000-000000000006';
  const fresh='20000000-0000-0000-0000-000000000007';
  const course='40000000-0000-0000-0000-000000000001';
  const existingCompletion='50000000-0000-0000-0000-000000000001';
  const sid=id=>id.replace('20000000','30000000');
  let sequence=0;
  const request=()=>'60000000-0000-0000-0000-'+String(++sequence).padStart(12,'0');
  const owner=async()=>{
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub','',false),set_config('request.jwt.claims','{}',false)");
  };
  const as=async(id,session=id?sid(id):'')=>{
    await owner();
    await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",
      [id,JSON.stringify({session_id:session})]);
    await db.exec('set role authenticated');
  };
  const invoke=async(values={})=>{
    const result=await db.query(
      'select public.abbate_create_manual_participant($1,$2,$3,$4,$5,$6,$7,$8) as id',
      [values.school===undefined?school:values.school,
        values.request===undefined?request():values.request,
        values.first===undefined?'Anna':values.first,
        values.last===undefined?'O’Neil':values.last,
        values.birth===undefined?null:values.birth,
        values.origin===undefined?'private':values.origin,
        values.company===undefined?null:values.company,
        values.email===undefined?null:values.email]);
    return result.rows[0].id;
  };
  const denied=work=>assert.rejects(work,error=>error.code==='42501');
  const invalid=work=>assert.rejects(work,error=>error.code==='22023');
  const count=async table=>Number((await db.query('select count(*) as count from '+table)).rows[0].count);
  const snapshot=async()=>{
    await owner();
    const result={};
    for(const [table,query] of [
      ['auth','select * from auth.users order by id'],
      ['sessions','select * from auth.sessions order by id'],
      ['memberships',`select school_id,user_id,role,access_status,access_until,
        payment_status,payment_reported_at,payment_confirmed_at,payment_confirmed_by
        from public.abbate_memberships order by school_id,user_id`],
      ['profiles','select * from public.abbate_profiles order by school_id,user_id'],
      ['completions','select * from public.abbate_completions order by id'],
      ['certificates','select * from public.abbate_certificates order by completion_id'],
      ['practice','select * from public.abbate_practice order by user_id'],
      ['terms','select * from abbate_private.terms_acceptances order by user_id,terms_version'],
      ['audit','select * from abbate_private.account_audit order by id']
    ])result[table]=(await db.query(query)).rows;
    return result;
  };
  const updateGrants=async()=>(
    await db.query(`select column_name,privilege_type
      from information_schema.column_privileges
      where grantee='authenticated' and table_schema='public'
        and table_name='abbate_memberships' and privilege_type='UPDATE'
      order by column_name`)
  ).rows;
  const identityDefinitions=async()=>(await db.query(`select p.oid::regprocedure::text as signature,
      pg_get_functiondef(p.oid) as definition
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='abbate_private'
      and p.proname in ('register_learner','capture_signup_terms','live_session',
        'has_active_access','is_admin','is_staff','audit_account_change','delete_account')
    order by signature`)).rows;
  let manualId,manualRequest;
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
    for(const file of [
      'backend/schema.sql','backend/accounts.sql','backend/live.sql',
      'supabase/migrations/20261102234000_terms_acceptances.sql',
      'supabase/migrations/20261123211000_participant_payment_confirmation.sql',
      'supabase/migrations/20261123223000_participant_company_profile.sql',
      'backend/participant-origin.sql'
    ])await db.exec(readFileSync(file,'utf8'));
    await db.exec(`alter table public.abbate_profiles add column birth_date date;
      alter table public.abbate_profiles add constraint abbate_profile_birth_date_range
        check(birth_date is null or (birth_date>=date '1900-01-01'
          and birth_date<=(now() at time zone 'Europe/Berlin')::date));
      create table public.abbate_certificates(
        completion_id uuid primary key references public.abbate_completions(id) on delete cascade,
        pdf_base64 text not null,issued_at timestamptz not null default now(),
        invalidated_at timestamptz,mail_status text not null default 'not_sent'
      );`);
    // Use the actual pre-change production function bodies, not an outdated
    // registration template. These functions must survive the migration intact.
    await db.exec(readFileSync('tests/fixtures/manual-participants-live-identity.sql','utf8'));
    await db.query('insert into public.abbate_schools values($1,$2),($3,$4)',
      [school,'First school',otherSchool,'Second school']);
    await db.query('insert into abbate_private.registration_settings values(true,$1)',[school]);
    for(const [id,name,role,scope] of [
      [admin,'Primary Administrator','admin',school],
      [learner,'Existing Learner','learner',school],
      [trainer,'Existing Trainer','trainer',school],
      [otherAdmin,'Other Administrator','admin',otherSchool],
      [secondAdmin,'Second Administrator','admin',school],
      [otherLearner,'Other Learner','learner',otherSchool]
    ]){
      await db.query('update abbate_private.registration_settings set school_id=$1',[scope]);
      await db.query('insert into auth.users(id,email,raw_user_meta_data) values($1,$2,$3)',
        [id,id+'@example.test',JSON.stringify({
          display_name:name,birth_date:'1985-06-07',participant_origin:'company',
          company:'Existing Company',abbate_terms_version:'2026-11-28',abbate_terms_accepted:true
        })]);
      await db.query("update public.abbate_memberships set role=$1,access_status='active' where user_id=$2",
        [role,id]);
      await db.query('insert into auth.sessions(id,user_id) values($1,$2)',[sid(id),id]);
    }
    await db.query('update abbate_private.registration_settings set school_id=$1',[school]);
    await db.query(`update public.abbate_memberships
      set access_status='paused',access_until='2026-01-01',payment_status='confirmed',
        payment_confirmed_at='2026-01-01T10:00:00Z',payment_confirmed_by=$1
      where user_id=$2`,[admin,learner]);
    await db.query('insert into public.abbate_courses(id,school_id,title,version) values($1,$2,$3,$4)',
      [course,school,'Existing completed training','1']);
    await db.query(`insert into public.abbate_completions
      (id,school_id,participant_id,course_id,course_version,kind,outcome,completed_at,issued_by,reference)
      values($1,$2,$3,$4,'1','exam','passed','2026-01-01',$5,'EXISTING-RECORD')`,
      [existingCompletion,school,learner,course,admin]);
    await db.query(`insert into public.abbate_certificates(completion_id,pdf_base64,mail_status)
      values($1,'ZXhpc3Rpbmctc3ludGhldGljLXBkZi1ieXRlcw==','accepted')`,[existingCompletion]);
    await db.query('insert into public.abbate_practice(user_id) values($1)',[learner]);
    const before=await snapshot(),beforeGrants=await updateGrants(),beforeFunctions=await identityDefinitions();
    await db.exec(migration);

    await t.test('migration only adds identity metadata and leaves existing records and grants unchanged',async()=>{
      assert.deepEqual(await snapshot(),before);
      assert.deepEqual(await updateGrants(),beforeGrants);
      assert.deepEqual(beforeGrants.map(row=>row.column_name),['access_status','access_until']);
      assert.deepEqual(await identityDefinitions(),beforeFunctions);
      const links=(await db.query(`select user_id,auth_user_id,registration_source,created_by,
        creation_request_id,creation_payload_hash from public.abbate_memberships`)).rows;
      assert.equal(links.length,6);
      for(const row of links){
        assert.equal(row.auth_user_id,row.user_id);
        assert.equal(row.registration_source,'registered');
        assert.equal(row.created_by,null);
        assert.equal(row.creation_request_id,null);
        assert.equal(row.creation_payload_hash,null);
      }
      const fk=(await db.query(`select pg_get_constraintdef(oid) as definition
        from pg_constraint where conname='abbate_memberships_auth_user_id_fkey'`)).rows[0];
      assert.equal(fk.definition,'FOREIGN KEY (auth_user_id) REFERENCES auth.users(id)');
      const privileges=(await db.query(`select
        has_column_privilege('authenticated','public.abbate_memberships','access_status','UPDATE') as status,
        has_column_privilege('authenticated','public.abbate_memberships','access_until','UPDATE') as expiry,
        has_column_privilege('authenticated','public.abbate_memberships','registration_source','UPDATE') as source`)).rows[0];
      assert.deepEqual(privileges,{status:true,expiry:true,source:false});
    });

    await t.test('active admin creates a visible manual learner without e-mail, Auth identity or learner consent',async()=>{
      manualRequest=request();
      await as(admin);
      manualId=await invoke({request:manualRequest,first:' Anna ',last:' O’Neil ',company:'Ignored for private'});
      assert.match(manualId,/^[0-9a-f-]{36}$/);
      assert.notEqual(manualId,manualRequest);
      const person=(await db.query(`select m.role,m.auth_user_id,m.registration_source,m.created_by,
        m.access_status,m.access_until,m.payment_status,p.display_name,p.email,p.company,
        p.participant_origin,p.birth_date
        from public.abbate_memberships m join public.abbate_profiles p
          using(school_id,user_id) where m.school_id=$1 and m.user_id=$2`,[school,manualId])).rows[0];
      assert.deepEqual(person,{
        role:'learner',auth_user_id:null,registration_source:'manual',created_by:admin,
        access_status:'pending',access_until:null,payment_status:'open',
        display_name:'Anna O’Neil',email:null,company:null,participant_origin:'private',birth_date:null
      });
      await owner();
      assert.equal((await db.query('select * from auth.users where id=$1',[manualId])).rows.length,0);
      const audit=(await db.query(`select actor_id,target_id,action,after_value
        from abbate_private.account_audit where target_id=$1`,[manualId])).rows;
      assert.deepEqual(audit,[{
        actor_id:admin,target_id:manualId,action:'manual_participant_created',
        after_value:{registration_source:'manual',request_id:manualRequest}
      }]);
      const after=await snapshot();
      for(const table of ['auth','sessions','completions','certificates','practice','terms'])
        assert.deepEqual(after[table],before[table]);
      assert.deepEqual(after.profiles.filter(row=>row.user_id!==manualId),before.profiles);
      assert.deepEqual(after.memberships.filter(row=>row.user_id!==manualId),before.memberships);
    });

    await t.test('same request retries once, without overwriting later profile edits',async()=>{
      await as(admin);
      assert.equal(await invoke({request:manualRequest}),manualId);
      await owner();
      const beforeCount=await count('public.abbate_memberships');
      await db.query('update public.abbate_profiles set display_name=$1 where user_id=$2',
        ['Later corrected participant name',manualId]);
      await as(admin);
      assert.equal(await invoke({request:manualRequest,first:' Anna ',last:' O’Neil '}),manualId);
      await invalid(invoke({request:manualRequest,first:'Different'}));
      await as(secondAdmin);await invalid(invoke({request:manualRequest}));
      await owner();
      assert.equal(await count('public.abbate_memberships'),beforeCount);
      assert.equal((await db.query('select display_name from public.abbate_profiles where user_id=$1',
        [manualId])).rows[0].display_name,'Later corrected participant name');
      assert.equal(Number((await db.query(`select count(*) as count from abbate_private.account_audit
        where target_id=$1 and action='manual_participant_created'`,[manualId])).rows[0].count),1);
    });

    await t.test('different participants may share a company contact address and a name',async()=>{
      await as(admin);
      const values={first:'Max',last:'Mustermann',origin:'company',company:'Gemeinsame Firma',
        email:' kontakt@example.test ',birth:'1990-02-03'};
      const one=await invoke(values),two=await invoke(values);
      assert.notEqual(one,two);
      const rows=(await db.query(`select display_name,email,company,birth_date::text
        from public.abbate_profiles where user_id in ($1,$2)`,[one,two])).rows;
      assert.equal(rows.length,2);
      for(const row of rows)assert.deepEqual(row,{
        display_name:'Max Mustermann',email:'kontakt@example.test',
        company:'Gemeinsame Firma',birth_date:'1990-02-03'
      });
    });

    await t.test('anonymous callers, learners, trainers and admins of another school cannot create',async()=>{
      for(const id of ['',learner,trainer,otherAdmin]){
        await as(id);await denied(invoke());
      }
      await owner();await db.exec('set role anon');await denied(invoke());
      await as(admin);
      await denied(invoke({school:otherSchool}));
      await denied(invoke({school:null}));
      await denied(invoke({school:'10000000-0000-0000-0000-000000000099'}));
    });

    await t.test('paused, expired, revoked and mismatched administrator sessions are rejected',async()=>{
      await owner();
      await db.query("update public.abbate_memberships set access_status='paused' where user_id=$1",[admin]);
      await as(admin);await denied(invoke());
      await owner();
      await db.query("update public.abbate_memberships set access_status='active',access_until='2000-01-01' where user_id=$1",[admin]);
      await as(admin);await denied(invoke());
      await owner();
      await db.query('update public.abbate_memberships set access_until=null where user_id=$1',[admin]);
      await db.query("update auth.sessions set not_after=now()-interval '1 minute' where id=$1",[sid(admin)]);
      await as(admin);await denied(invoke());
      await owner();await db.query('update auth.sessions set not_after=null where id=$1',[sid(admin)]);
      await as(admin,sid(learner));await denied(invoke());
      await owner();await db.query('delete from auth.sessions where id=$1',[sid(admin)]);
      await as(admin);await denied(invoke());
      await owner();await db.query('insert into auth.sessions(id,user_id) values($1,$2)',[sid(admin),admin]);
    });

    await t.test('staff visibility stays scoped and clients cannot forge provenance or insert rows directly',async()=>{
      await as(trainer);
      assert.equal((await db.query('select * from public.abbate_profiles where user_id=$1',[manualId])).rows.length,1);
      for(const id of [learner,otherAdmin]){
        await as(id);
        assert.equal((await db.query('select * from public.abbate_profiles where user_id=$1',[manualId])).rows.length,0);
        assert.equal((await db.query('select * from public.abbate_memberships where user_id=$1',[manualId])).rows.length,0);
      }
      await as(admin);
      for(const statement of [
        "update public.abbate_memberships set registration_source='registered' where user_id=$1",
        'update public.abbate_memberships set created_by=null where user_id=$1',
        'update public.abbate_memberships set auth_user_id=user_id where user_id=$1',
        'update public.abbate_memberships set creation_request_id=null where user_id=$1'
      ])await denied(db.query(statement,[manualId]));
      await denied(db.query(`insert into public.abbate_memberships(school_id,user_id,role)
        values($1,$2,'learner')`,[school,request()]));
      await denied(db.query(`insert into public.abbate_profiles(school_id,user_id,display_name)
        values($1,$2,'Forged participant')`,[school,request()]));
      await denied(db.query('select * from abbate_private.account_audit'));
    });

    await t.test('invalid inputs are rejected before creating any membership, profile or audit entry',async()=>{
      await owner();
      const counts=[await count('public.abbate_memberships'),await count('public.abbate_profiles'),
        await count('abbate_private.account_audit')];
      await as(admin);
      for(const values of [
        {request:null},{first:''},{first:null},{last:''},{last:null},
        {first:'A'.repeat(120),last:'B'},{first:'Name\nInjected'},
        {birth:'1899-12-31'},{birth:'2999-01-01'},
        {origin:null},{origin:'unknown'},{origin:'company',company:''},
        {origin:'agency',company:null},{origin:'company',company:'X'.repeat(121)},
        {origin:'company',company:'Bad\nOrganization'},
        {email:'invalid-address'},{email:'a@@example.test'},{email:'a@example'},
        {email:'a@example.test\r\nBcc: other@example.test'},
        {email:'a'.repeat(250)+'@example.test'}
      ])await invalid(invoke(values));
      await owner();
      assert.deepEqual([await count('public.abbate_memberships'),await count('public.abbate_profiles'),
        await count('abbate_private.account_audit')],counts);
    });

    await t.test('a downstream profile failure rolls back the complete manual creation',async()=>{
      await owner();
      const counts=[await count('public.abbate_memberships'),await count('public.abbate_profiles'),
        await count('abbate_private.account_audit')];
      await db.exec(`create function public.reject_profile_for_atomicity_test() returns trigger
        language plpgsql as $$begin
          if new.display_name='Atomic Failure' then raise exception 'Synthetic profile failure'; end if;
          return new;end;$$;
        create trigger reject_profile_for_atomicity_test before insert on public.abbate_profiles
          for each row execute function public.reject_profile_for_atomicity_test();`);
      await as(admin);
      await assert.rejects(invoke({first:'Atomic',last:'Failure'}),/Synthetic profile failure/);
      await owner();
      await db.exec(`drop trigger reject_profile_for_atomicity_test on public.abbate_profiles;
        drop function public.reject_profile_for_atomicity_test();`);
      assert.deepEqual([await count('public.abbate_memberships'),await count('public.abbate_profiles'),
        await count('abbate_private.account_audit')],counts);
    });

    await t.test('identity invariants prevent manual promotion, activation and accidental Auth linking',async()=>{
      await owner();
      for(const query of [
        "update public.abbate_memberships set role='admin' where user_id=$1",
        "update public.abbate_memberships set access_status='active' where user_id=$1",
        'update public.abbate_memberships set auth_user_id=$2 where user_id=$1',
        "update public.abbate_memberships set registration_source='registered' where user_id=$1"
      ])await assert.rejects(db.query(query,query.includes('$2')?[manualId,learner]:[manualId]),
        error=>error.code==='23514');
      await assert.rejects(db.query('update public.abbate_memberships set auth_user_id=null where user_id=$1',
        [learner]),error=>error.code==='23514');
      await as(admin);
      await assert.rejects(db.query("select * from public.abbate_manage_access($1,$2,'activate')",
        [school,manualId]),error=>error.code==='23514');
    });

    await t.test('ordinary Auth signup still creates a registered account and ignores forged source metadata',async()=>{
      await owner();
      await db.query('insert into auth.users(id,email,raw_user_meta_data) values($1,$2,$3)',
        [fresh,'fresh@example.test',JSON.stringify({
          display_name:'Fresh Registered Learner',birth_date:'1995-02-03',
          participant_origin:'agency',company:'Example Agency',
          abbate_terms_version:'2026-11-28',abbate_terms_accepted:true,
          registration_source:'manual',created_by:admin,creation_request_id:manualRequest
        })]);
      const row=(await db.query(`select m.user_id,m.auth_user_id,m.registration_source,
        m.created_by,m.creation_request_id,m.role,m.access_status,p.display_name,
        p.email,p.company,p.participant_origin,p.birth_date::text
        from public.abbate_memberships m join public.abbate_profiles p
          using(school_id,user_id) where m.user_id=$1`,[fresh])).rows[0];
      assert.deepEqual(row,{
        user_id:fresh,auth_user_id:fresh,registration_source:'registered',
        created_by:null,creation_request_id:null,role:'learner',access_status:'active',
        display_name:'Fresh Registered Learner',email:'fresh@example.test',
        company:'Example Agency',participant_origin:'agency',birth_date:'1995-02-03'
      });
      assert.equal((await db.query('select * from abbate_private.terms_acceptances where user_id=$1',
        [fresh])).rows.length,1);
      // Even if a privileged Auth creator supplied a manual participant UUID,
      // the original manual record must not become a login identity.
      await assert.rejects(db.query('insert into auth.users(id,email) values($1,$2)',
        [manualId,'collision@example.test']),error=>error.code==='23514');
      assert.equal((await db.query('select * from auth.users where id=$1',[manualId])).rows.length,0);
    });

    await t.test('staff may record a completion for the manual participant without an Auth account',async()=>{
      await as(admin);
      const result=await db.query(`select public.abbate_record_completion(
        $1,$2,'Synthetic recorded training','training','attended','2026-01-01') as id`,
        [school,manualId]);
      const record=(await db.query('select participant_id,issued_by from public.abbate_completions where id=$1',
        [result.rows[0].id])).rows[0];
      assert.deepEqual(record,{participant_id:manualId,issued_by:admin});
      await owner();
      assert.equal((await db.query('select * from auth.users where id=$1',[manualId])).rows.length,0);
      assert.deepEqual((await db.query('select * from public.abbate_certificates order by completion_id')).rows,
        before.certificates);
    });

    await t.test('existing deletion can remove a manual record without affecting registered participants',async()=>{
      await as(admin);
      const disposable=await invoke({first:'Disposable',last:'Manual'});
      await db.query('select public.abbate_delete_account($1)',[disposable]);
      await owner();
      assert.equal((await db.query('select * from public.abbate_memberships where user_id=$1',[disposable])).rows.length,0);
      assert.equal((await db.query('select * from public.abbate_profiles where user_id=$1',[disposable])).rows.length,0);
      assert.equal((await db.query('select * from auth.users where id=$1',[learner])).rows.length,1);
      assert.deepEqual((await db.query('select * from public.abbate_certificates order by completion_id')).rows,
        before.certificates);
    });
    await t.test('optional login preserves the manual identity and records, requires a valid starter and closes old sessions',async()=>{
      await owner();
      await db.exec("grant usage on schema auth to service_role");
      await db.exec(readFileSync('supabase/migrations/'+readdirSync('supabase/migrations').find(x=>x.endsWith('_manual_learner_login.sql')),'utf8'));
      const profile=async()=> (await db.query('select * from public.abbate_profiles where user_id=$1',[manualId])).rows;
      const previous=await profile(),digest='a'.repeat(64),next='c'.repeat(64),nonce=request();
      const issue=async(id=manualId,reset=false,hash=digest)=>(await db.query(
        'select public.abbate_issue_learner_start($1,$2,$3,$4) as info',[school,id,hash,reset])).rows[0].info;
      const service=async()=>{
        await owner();
        await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({role:'service_role'})]);
        await db.exec('set role service_role');
      };
      for(const actor of [otherAdmin,learner,trainer]){await as(actor);await denied(issue());}
      await as(admin);await denied(issue(learner));
      const {username}=await issue();
      assert.match(username,/^AB-([A-F0-9]{4}-){2}[A-F0-9]{4}$/);
      await denied(issue());
      const redeem=async(step,hash=digest,claim=nonce)=>(await db.query(
        'select public.abbate_redeem_learner_start($1,$2,$3,$4) as result',[username,hash,claim,step])).rows[0].result;
      await denied(redeem('claim'));
      const alias=username.toLowerCase()+'@lernzugang.gabelstaplerfahrschule-andreas.de';
      await owner();
      await denied(db.query('insert into auth.users(id,email) values($1,$2)',[manualId,alias]));
      await service();
      assert.equal(await redeem('claim',next),null);
      assert.deepEqual(await redeem('claim'),{id:manualId,linked:false});
      assert.equal(await redeem('claim'),null);
      assert.equal(await redeem('finish'),null);
      await owner();
      await db.query('insert into auth.users(id,email) values($1,$2)',[manualId,alias]);
      assert.deepEqual(await profile(),previous);
      assert.equal((await db.query('select registration_source from public.abbate_memberships where user_id=$1',[manualId])).rows[0].registration_source,'manual');
      await service();assert.equal(await redeem('finish',digest,request()),null);
      assert.deepEqual(await redeem('finish'),{activated:true});
      assert.equal(await redeem('claim'),null);
      const oldSession=request(),newSession=request();
      const session=async id=>{await owner();await db.query('insert into auth.sessions(id,user_id) values($1,$2)',[id,manualId]);await as(manualId,id);};
      const active=async()=> (await db.query('select abbate_private.has_active_access($1) as active',[school])).rows[0].active;
      await session(oldSession);assert.equal(await active(),true);
      assert.ok((await db.query('select id from public.abbate_completions where participant_id=$1',[manualId])).rows.length);
      await as(admin);assert.equal((await issue(manualId,true,next)).username,username);
      await as(manualId,oldSession);assert.equal(await active(),false);
      await service();assert.equal(await redeem('claim'),null);
      assert.deepEqual(await redeem('claim',next),{id:manualId,linked:true});
      assert.deepEqual(await redeem('finish',next),{activated:true});
      await as(manualId,oldSession);assert.equal(await active(),false);
      await session(newSession);assert.equal(await active(),true);
      await owner();assert.deepEqual(await profile(),previous);
      await db.query('insert into auth.users(id,email) values($1,$2)',[request(),'normal@example.test']);
    });
  }finally{
    await db.close();
  }
});
