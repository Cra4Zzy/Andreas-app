-- Learning access for manual records. No backfill or new credentials for existing entries.
set local lock_timeout='5s';
do $protect$
begin
 if (select md5(string_agg(prosrc,',' order by proname)) from pg_proc where pronamespace='abbate_private'::regnamespace
     and proname in ('live_session','register_learner','guard_participant_identity')) is distinct from '173423a41d4fd517678c9257701881c2'
 then raise exception 'Recheck identity functions before applying'; end if;
end $protect$;
alter table public.abbate_memberships
  add column login_name text,
  add column start_expires_at timestamptz,
  drop constraint abbate_memberships_registration_source_check,
  add constraint abbate_memberships_registration_source_check check (
   (registration_source='registered' and auth_user_id is not null and auth_user_id=user_id
      and created_by is null and creation_request_id is null and creation_payload_hash is null
      and login_name is null and start_expires_at is null)
   or
   (registration_source='manual' and role='learner'
      and creation_request_id is not null and creation_payload_hash is not null
      and creation_payload_hash ~ '^[0-9a-f]{64}$'
      and ((login_name is null and auth_user_id is null and access_status='pending'
             and access_until is null and start_expires_at is null)
        or (login_name is not null and login_name ~ '^AB-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}$'
             and (auth_user_id is null or auth_user_id=user_id)
             and (auth_user_id is not null or start_expires_at is not null))))
  );
create unique index abbate_login_name_unique on public.abbate_memberships(login_name) where login_name is not null;
revoke update(login_name,start_expires_at) on public.abbate_memberships from anon,authenticated;
comment on column public.abbate_memberships.auth_user_id is 'Same ID as the participant after registration or redemption of a manual starter.';
comment on column public.abbate_memberships.user_id is 'Stable ID, including before and after a manual login is enabled.';
create table abbate_private.learner_starts (
 participant uuid primary key,
 school uuid not null,
 secret_digest text,
 claim_id uuid,
 claim_until timestamptz,
 activated_at timestamptz,
 foreign key(school,participant) references public.abbate_memberships(school_id,user_id) on delete cascade
);
alter table abbate_private.learner_starts enable row level security;
revoke all on abbate_private.learner_starts from public,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION abbate_private.guard_participant_identity()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if tg_op='UPDATE' then
    if (new.school_id,new.user_id,new.registration_source,
        new.creation_request_id,new.creation_payload_hash)
       is distinct from
       (old.school_id,old.user_id,old.registration_source,
        old.creation_request_id,old.creation_payload_hash) then
      raise exception 'Teilnehmeridentität und Herkunft können nicht geändert werden.'
        using errcode='23514';
    end if;
    if old.auth_user_id is distinct from new.auth_user_id and not (
      old.auth_user_id is null and new.auth_user_id is not null and new.auth_user_id=new.user_id
      and new.registration_source='manual' and new.login_name is not null
      and exists(select 1 from abbate_private.learner_starts s
                 where s.participant=new.user_id and s.claim_until>now())
    ) then raise exception 'Invalid login link' using errcode='23514'; end if;
    if old.login_name is not null and old.login_name is distinct from new.login_name then
      raise exception 'Login name is immutable' using errcode='23514';
    end if;
    -- created_by may become NULL through the Auth foreign key when its actor is
    -- deleted. Source and request identity remain attached to the participant.
    return new;
  end if;

  if new.registration_source='registered' then
    if new.auth_user_id is null then new.auth_user_id:=new.user_id; end if;
    -- Reject even a future Auth UUID collision with a manual record in a
    -- different school; existing auth.uid()-based policies stay unambiguous.
    if exists(select 1 from public.abbate_memberships m
      where m.user_id=new.user_id and m.registration_source='manual') then
      raise exception 'Diese Teilnehmer-ID ist bereits ohne Login vergeben.'
        using errcode='23514';
    end if;
  elsif new.registration_source='manual' then
    if new.created_by is null
       or exists(select 1 from auth.users u where u.id=new.user_id)
       or exists(select 1 from public.abbate_memberships m where m.user_id=new.user_id) then
      raise exception 'Ungültige Identität für einen selbst eingetragenen Teilnehmer.'
        using errcode='23514';
    end if;
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION abbate_private.register_learner()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE school uuid; v_origin text; v_company text; v_birth date; v_birth_raw text;
BEGIN
  -- Only Auth Admin can supply the matching, pre-existing participant UUID.
  -- Never copy the internal login address into the contact profile.
  IF lower(new.email) like '%@lernzugang.gabelstaplerfahrschule-andreas.de' THEN
    UPDATE public.abbate_memberships m SET auth_user_id=new.id
      WHERE m.user_id=new.id AND m.registration_source='manual'
        AND m.auth_user_id IS NULL AND m.role='learner' AND m.access_status='active'
        AND lower(new.email)=lower(m.login_name)||'@lernzugang.gabelstaplerfahrschule-andreas.de'
        AND EXISTS(SELECT 1 FROM abbate_private.learner_starts s
                   WHERE s.participant=m.user_id AND s.claim_until>now());
    IF NOT FOUND THEN RAISE EXCEPTION 'Reserved login address' USING ERRCODE='42501'; END IF;
    RETURN new;
  END IF;
  SELECT school_id INTO school FROM abbate_private.registration_settings WHERE singleton;
  IF school IS NULL THEN RAISE EXCEPTION 'App registration is not configured'; END IF;
  v_company:=nullif(btrim(new.raw_user_meta_data->>'company'),'');
  v_origin:=new.raw_user_meta_data->>'participant_origin';
  IF v_origin IS NULL THEN
    -- Compatibility with previously installed versions of the app.
    v_origin:=CASE WHEN v_company IS NULL THEN 'unassigned' ELSE 'company' END;
    v_company:=left(v_company,120);
  ELSE
    IF v_origin NOT IN ('private','company','agency') THEN RAISE EXCEPTION 'Invalid participant origin' USING ERRCODE='22023'; END IF;
    IF v_origin='private' THEN v_company:=NULL;
    ELSIF v_company IS NULL OR char_length(v_company)>120 THEN RAISE EXCEPTION 'Organization name required' USING ERRCODE='22023'; END IF;
  END IF;
  v_birth_raw:=new.raw_user_meta_data->>'birth_date';
  -- Old cached registration forms may omit the field; current forms require it.
  IF v_birth_raw IS NOT NULL THEN
    IF v_birth_raw !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN RAISE EXCEPTION 'Invalid birth date' USING ERRCODE='22023'; END IF;
    v_birth:=v_birth_raw::date;
    IF v_birth<date '1900-01-01' OR v_birth>(now() at time zone 'Europe/Berlin')::date THEN RAISE EXCEPTION 'Invalid birth date' USING ERRCODE='22023'; END IF;
  END IF;
  INSERT INTO public.abbate_memberships(school_id,user_id,role,access_status)
    VALUES(school,new.id,'learner','active');
  INSERT INTO public.abbate_profiles(school_id,user_id,display_name,email,company,participant_origin,birth_date)
    VALUES(school,new.id,left(coalesce(nullif(trim(new.raw_user_meta_data->>'display_name'),''),'Neuer Teilnehmer'),120),new.email,v_company,v_origin,v_birth);
  INSERT INTO abbate_private.account_audit(school_id,actor_id,target_id,action)
    VALUES(school,new.id,new.id,'registered_active');
  RETURN new;
END; $function$;

-- A password reset blocks old sessions immediately, including after a new login is issued.
CREATE OR REPLACE FUNCTION abbate_private.live_session()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select auth.uid() is not null and exists (
   select 1 from auth.sessions s where s.user_id=auth.uid()
     and s.id::text=(auth.jwt()->>'session_id')
     and not exists (select 1 from abbate_private.learner_starts l
           where l.participant=s.user_id and (l.secret_digest is not null or s.created_at<l.activated_at))
     and (s.not_after is null or s.not_after>now())
 );
$function$;

create function abbate_private.protect_login_address() returns trigger
 language plpgsql security definer set search_path='' as $$
begin
 if new.email is distinct from old.email and
    (lower(new.email) like '%@lernzugang.gabelstaplerfahrschule-andreas.de'
     or lower(old.email) like '%@lernzugang.gabelstaplerfahrschule-andreas.de') then
   raise exception 'Reserved login address' using errcode='42501';
 end if;
 return new;
end $$;
revoke all on function abbate_private.protect_login_address() from public,anon,authenticated,service_role;
create trigger abbate_protect_login_address before update of email on auth.users
 for each row execute function abbate_private.protect_login_address();

-- The admin browser generates the random starter locally and sends only a digest.
create function abbate_private.issue_learner_start(p_school uuid,p_target uuid,p_digest text,p_reset boolean)
 returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.abbate_memberships%rowtype; handle text; rnd text; expiry timestamptz:=now()+interval '7 days';
begin
 if auth.uid() is null or not abbate_private.is_admin(p_school) or p_digest is null
    or p_digest !~ '^[a-f0-9]{64}$' then raise exception 'Administrator required' using errcode='42501'; end if;
 select * into m from public.abbate_memberships where user_id=p_target and school_id=p_school
  and registration_source='manual' and role='learner' for update;
 if not found or p_reset is distinct from (m.login_name is not null) then
   raise exception 'Invalid participant or outdated action' using errcode='42501';
 end if;
 if exists(select from abbate_private.learner_starts where participant=p_target and claim_until>now()) then
   raise exception 'Activation in progress' using errcode='55000';
 end if;
 rnd:=upper(left(replace(gen_random_uuid()::text,'-',''),12));
 handle:=coalesce(m.login_name,'AB-'||left(rnd,4)||'-'||substr(rnd,5,4)||'-'||right(rnd,4));
 insert into abbate_private.learner_starts(participant,school,secret_digest) values(p_target,p_school,p_digest)
  on conflict(participant) do update set secret_digest=excluded.secret_digest,claim_id=null,claim_until=null;
 update public.abbate_memberships set login_name=handle,start_expires_at=expiry,
   access_status=case when p_reset then m.access_status else 'active' end
  where user_id=p_target and school_id=p_school;
 insert into abbate_private.account_audit(school_id,actor_id,target_id,action)
  values(p_school,auth.uid(),p_target,case when p_reset then 'learner_start_reset' else 'learner_start_issued' end);
 return jsonb_build_object('username',handle,'expiresAt',expiry);
end $$;
revoke all on function abbate_private.issue_learner_start(uuid,uuid,text,boolean) from public,anon,authenticated,service_role;
grant execute on function abbate_private.issue_learner_start(uuid,uuid,text,boolean) to authenticated;
create function public.abbate_issue_learner_start(p_school uuid,p_target uuid,p_digest text,p_reset boolean)
 returns jsonb language sql security invoker set search_path='' as $$
 select abbate_private.issue_learner_start(p_school,p_target,p_digest,p_reset);
$$;
revoke all on function public.abbate_issue_learner_start(uuid,uuid,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.abbate_issue_learner_start(uuid,uuid,text,boolean) to authenticated;

-- Lease the starter for a single Auth operation. Only the server can redeem it.
create function abbate_private.redeem_learner_start(p_name text,p_digest text,p_claim uuid,p_step text)
 returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.abbate_memberships%rowtype; ticket abbate_private.learner_starts%rowtype;
begin
 if auth.uid() is not null or coalesce(auth.jwt()->>'role','')<>'service_role' or p_claim is null then
   raise exception 'Service required' using errcode='42501';
 end if;
 select * into m from public.abbate_memberships where login_name=p_name and registration_source='manual'
   and role='learner' and access_status='active' and (access_until is null or access_until>=(now() at time zone 'Europe/Berlin')::date)
   and start_expires_at>now() for update;
 if not found then return null; end if;
 select * into ticket from abbate_private.learner_starts where participant=m.user_id and school=m.school_id for update;
 if not found or p_digest is null or ticket.secret_digest is distinct from p_digest then return null; end if;
 if p_step='claim' then
   if ticket.claim_until>now() then return null; end if;
   update abbate_private.learner_starts set claim_id=p_claim,claim_until=now()+interval '2 minutes' where participant=m.user_id;
   return jsonb_build_object('id',m.user_id,'linked',m.auth_user_id is not null);
 end if;
 if ticket.claim_id is distinct from p_claim then return null; end if;
 if p_step='release' then
   update abbate_private.learner_starts set claim_id=null,claim_until=null where participant=m.user_id;
   return jsonb_build_object('released',true);
 end if;
 if p_step='finish' and ticket.claim_until>now() and m.auth_user_id=m.user_id then
   update abbate_private.learner_starts set secret_digest=null,claim_id=null,claim_until=null,activated_at=clock_timestamp()
    where participant=m.user_id;
   update public.abbate_memberships set start_expires_at=null where school_id=m.school_id and user_id=m.user_id;
   insert into abbate_private.account_audit(school_id,actor_id,target_id,action)
    values(m.school_id,m.user_id,m.user_id,'learner_login_activated');
   return jsonb_build_object('activated',true);
 end if;
 return null;
end $$;
revoke all on function abbate_private.redeem_learner_start(text,text,uuid,text) from public,anon,authenticated,service_role;
grant execute on function abbate_private.redeem_learner_start(text,text,uuid,text) to service_role;
create function public.abbate_redeem_learner_start(p_name text,p_digest text,p_claim uuid,p_step text)
 returns jsonb language sql security invoker set search_path='' as $$
 select abbate_private.redeem_learner_start(p_name,p_digest,p_claim,p_step);
$$;
revoke all on function public.abbate_redeem_learner_start(text,text,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.abbate_redeem_learner_start(text,text,uuid,text) to service_role;
