-- Existing identity functions read from the live schema on 2026-12-15.
-- Isolated regression fixture only; this file is never deployed.
-- There are no participant records, credentials or user sessions in this fixture.

CREATE OR REPLACE FUNCTION abbate_private.live_session()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select auth.uid() is not null and exists (
   select 1 from auth.sessions s where s.user_id=auth.uid()
     and s.id::text=(auth.jwt()->>'session_id')
     and (s.not_after is null or s.not_after>now())
 );
$function$;

CREATE OR REPLACE FUNCTION abbate_private.has_active_access(school uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select abbate_private.live_session() and exists(select 1 from public.abbate_memberships m
 where m.school_id=school and m.user_id=auth.uid() and m.access_status='active'
 and (m.access_until is null or m.access_until>=(now() at time zone 'Europe/Berlin')::date));
$function$;

CREATE OR REPLACE FUNCTION abbate_private.is_admin(school uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select abbate_private.has_active_access(school) and exists(select 1 from public.abbate_memberships m
 where m.school_id=school and m.user_id=auth.uid() and m.role='admin');
$function$;

CREATE OR REPLACE FUNCTION abbate_private.is_staff(school uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select abbate_private.has_active_access(school) and exists(select 1 from public.abbate_memberships m
 where m.school_id=school and m.user_id=auth.uid() and m.role in ('trainer','admin'));
$function$;

CREATE OR REPLACE FUNCTION abbate_private.audit_account_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if tg_table_name='abbate_memberships' then
    if (old.access_status,old.access_until) is distinct from (new.access_status,new.access_until) then
      insert into abbate_private.account_audit(school_id,actor_id,target_id,action,before_value,after_value)
      values(new.school_id,auth.uid(),new.user_id,'access_changed',
        jsonb_build_object('status',old.access_status,'until',old.access_until),
        jsonb_build_object('status',new.access_status,'until',new.access_until));
    end if;
  else
    if (old.outcome,old.revoked_at) is distinct from (new.outcome,new.revoked_at) then
      insert into abbate_private.account_audit(school_id,actor_id,target_id,action,before_value,after_value)
      values(new.school_id,auth.uid(),new.participant_id,'result_changed',
        jsonb_build_object('record',old.id,'outcome',old.outcome,'revoked_at',old.revoked_at),
        jsonb_build_object('record',new.id,'outcome',new.outcome,'revoked_at',new.revoked_at));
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

CREATE OR REPLACE FUNCTION abbate_private.capture_signup_terms()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.raw_user_meta_data->>'abbate_terms_version' in ('2026-11-02','2026-11-28')
     and new.raw_user_meta_data->>'abbate_terms_accepted'='true' then
    insert into abbate_private.terms_acceptances(user_id,terms_version,source)
    values(new.id,new.raw_user_meta_data->>'abbate_terms_version','signup')
    on conflict (user_id,terms_version) do nothing;
  end if;
  return new;
end
$function$;

CREATE OR REPLACE FUNCTION abbate_private.delete_account(target uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare school uuid;
begin
 if not abbate_private.live_session() or not exists(select 1 from auth.sessions s
 where s.id::text=(auth.jwt()->>'session_id') and s.user_id=auth.uid() and s.created_at>now()-interval '10 minutes')
 then raise exception 'Please sign in again before deleting an account' using errcode='42501'; end if;
 if not exists(select 1 from public.abbate_memberships where user_id=target)
 or exists(select 1 from public.abbate_memberships where user_id=target and role<>'learner')
 then raise exception 'Only learner accounts can be deleted here' using errcode='42501'; end if;
 if target<>auth.uid() and exists(select 1 from public.abbate_memberships m
 where m.user_id=target and not abbate_private.is_admin(m.school_id))
 then raise exception 'Administrator access required for every target school' using errcode='42501'; end if;
 -- Remove all dependent personal records before deleting the Auth identity.
 delete from abbate_private.share_items where owner_id=target or completion_id in
 (select id from public.abbate_completions where participant_id=target);
 delete from abbate_private.shares where owner_id=target;
 delete from public.abbate_completions where participant_id=target;
 delete from public.abbate_profiles where user_id=target;
 delete from public.abbate_memberships where user_id=target;
 delete from public.abbate_practice where user_id=target;
 delete from abbate_private.account_audit where target_id=target;
 update abbate_private.account_audit set actor_id=null where actor_id=target;
 delete from auth.users where id=target;
end;
$function$;

CREATE OR REPLACE FUNCTION abbate_private.participant_creation_school()
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_school uuid;
begin
  select school_id into v_school from abbate_private.registration_settings where singleton;
  if v_school is null or auth.uid() is null or not abbate_private.is_admin(v_school) then
    raise exception 'Administrator access required' using errcode='42501';
  end if;
  return v_school;
end;
$function$;

CREATE OR REPLACE FUNCTION public.abbate_participant_creation_school()
 RETURNS uuid
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select abbate_private.participant_creation_school();
$function$;

CREATE OR REPLACE FUNCTION public.abbate_manage_access(p_school uuid, p_participant uuid, p_action text)
 RETURNS TABLE(access_status text, access_until date)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 v_before public.abbate_memberships%rowtype;
 v_status text;
begin
 if auth.uid() is null or not abbate_private.live_session()
    or not abbate_private.is_admin(p_school) then
   raise exception 'Administrator access required' using errcode='42501';
 end if;
 if p_action is null or p_action not in ('activate','extend','resume','pause') then
   raise exception 'Unsupported access action' using errcode='22023';
 end if;
 select m.* into v_before from public.abbate_memberships m
 where m.school_id=p_school and m.user_id=p_participant and m.role='learner' for update;
 if not found then raise exception 'Learner not found' using errcode='P0002'; end if;
 -- Older clients may still send extend: do not silently unlock a paused user.
 if p_action='extend' then
   v_status := v_before.access_status;
 elsif p_action='pause' then
   v_status := 'paused';
 else
   v_status := 'active';
 end if;
 update public.abbate_memberships m set access_status=v_status,access_until=null
 where m.school_id=p_school and m.user_id=p_participant and m.role='learner';
 return query select v_status,null::date;
end
$function$;
