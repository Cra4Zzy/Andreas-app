-- Explicit certificate resend and audited administrator name corrections.
-- Mail claims are service-role only, and both PDFs are reserved in one transaction.
create table if not exists abbate_private.certificate_revisions (
  id bigint generated always as identity primary key,
  completion_id uuid not null references public.abbate_completions(id) on delete cascade,
  archived_at timestamptz not null default now(),
  original jsonb not null
);
alter table abbate_private.certificate_revisions enable row level security;
revoke all on abbate_private.certificate_revisions from public, anon, authenticated;

create or replace function public.abbate_admin_rename_participant(p_target uuid,p_name text)
returns integer language plpgsql security definer set search_path to '' as $$
declare v_school uuid; v_before text; v_name text; v_count integer:=0;
begin
  if auth.uid() is null or not abbate_private.live_session() then
    raise exception 'Please sign in again' using errcode='42501';
  end if;
  v_name:=btrim(regexp_replace(coalesce(p_name,''),'[[:space:]]+',' ','g'));
  if char_length(v_name)>120 or v_name !~ '^[^ ]+ +[^ ]' or p_name ~ '[[:cntrl:]]' then
    raise exception 'Bitte den echten vollständigen Vor- und Nachnamen eingeben (maximal 120 Zeichen).' using errcode='22023';
  end if;
  select p.school_id,p.display_name into v_school,v_before from public.abbate_profiles p
    join public.abbate_memberships m on m.school_id=p.school_id and m.user_id=p.user_id
    where p.user_id=p_target and m.role='learner' and abbate_private.is_admin(p.school_id)
    for update of p;
  if not found then raise exception 'Administrator access required' using errcode='42501'; end if;
  if v_before=v_name then return 0; end if;
  perform 1 from public.abbate_certificates k join public.abbate_completions c on c.id=k.completion_id
    where c.school_id=v_school and c.participant_id=p_target order by k.completion_id for update of k;
  if exists(select 1 from public.abbate_certificates k join public.abbate_completions c on c.id=k.completion_id
    where c.school_id=v_school and c.participant_id=p_target and k.mail_status='sending'
    and (k.mail_attempted_at is null or k.mail_attempted_at>now()-interval '10 minutes')) then
    raise exception 'Ein Zertifikatsversand läuft noch. Bitte später den Namen ändern.';
  end if;
  update public.abbate_profiles set display_name=v_name where school_id=v_school and user_id=p_target;
  update public.abbate_certificates k set invalidated_at=now()
    from public.abbate_completions c where c.id=k.completion_id and c.school_id=v_school
    and c.participant_id=p_target and k.invalidated_at is null;
  get diagnostics v_count=row_count;
  insert into abbate_private.account_audit(school_id,actor_id,target_id,action,before_value,after_value)
    values(v_school,auth.uid(),p_target,'name_changed',jsonb_build_object('display_name',v_before),
      jsonb_build_object('display_name',v_name,'certificates_invalidated',v_count));
  return v_count;
end $$;
revoke all on function public.abbate_admin_rename_participant(uuid,text) from public,anon,authenticated;
grant execute on function public.abbate_admin_rename_participant(uuid,text) to authenticated;

create or replace function public.abbate_claim_certificate_mail(p_ids uuid[],p_email text,p_actor uuid,p_resend boolean)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_stamp timestamptz:=clock_timestamp(); v_count integer; v_school uuid; v_target uuid; v_rows jsonb;
begin
  if coalesce(cardinality(p_ids),0) not in (1,2) or (select count(distinct x) from unnest(p_ids) x)<>cardinality(p_ids)
    or coalesce(char_length(p_email),0) not between 3 and 254 or p_actor is null then raise exception 'Ungültige Versandanfrage.'; end if;
  perform 1 from public.abbate_completions c where c.id=any(p_ids) order by c.id for update;
  select c.school_id,c.participant_id into v_school,v_target from public.abbate_completions c where c.id=p_ids[1];
  if not found or not exists(select 1 from public.abbate_memberships m where m.school_id=v_school and m.user_id=p_actor and m.role='admin' and m.access_status='active'
    and (m.access_until is null or m.access_until >= (now() at time zone 'Europe/Berlin')::date)) then raise exception 'Administrator access required' using errcode='42501'; end if;
  if (select count(*) from public.abbate_completions c where c.id=any(p_ids) and c.school_id=v_school and c.participant_id=v_target and c.revoked_at is null)<>cardinality(p_ids) then
    raise exception 'Nachweise gehören nicht zur selben Person oder wurden widerrufen.';
  end if;
  perform 1 from public.abbate_certificates k where k.completion_id=any(p_ids) order by k.completion_id for update;
  if (select count(*) from public.abbate_certificates k where k.completion_id=any(p_ids) and k.invalidated_at is null)<>cardinality(p_ids) then
    raise exception 'Ein Zertifikat fehlt oder ist gesperrt. Bitte zuerst neu ausstellen.';
  end if;
  if exists(select 1 from public.abbate_certificates k where k.completion_id=any(p_ids) and k.mail_status='sending' and (k.mail_attempted_at is null or k.mail_attempted_at>v_stamp-interval '10 minutes')) then
    raise exception 'Der Versand läuft bereits. Bitte warten und den Status aktualisieren.';
  end if;
  if not coalesce(p_resend,false) and exists(select 1 from public.abbate_certificates k where k.completion_id=any(p_ids) and k.mail_status<>'not_sent') then
    raise exception 'Mindestens ein Zertifikat wurde schon versendet. Bitte erneuten Versand ausdrücklich bestätigen.';
  end if;
  if exists(select 1 from public.abbate_certificates k where k.completion_id=any(p_ids) and k.mail_status<>'not_sent' and k.mail_attempted_at>v_stamp-interval '60 seconds') then
    raise exception 'Bitte 60 Sekunden zwischen zwei Versandversuchen warten.';
  end if;
  insert into abbate_private.account_audit(school_id,actor_id,target_id,action,before_value,after_value)
    select v_school,p_actor,v_target,'certificate_mail_claim',
      jsonb_build_object('completion_id',k.completion_id,'status',k.mail_status,'attempted_at',k.mail_attempted_at,'accepted_at',k.mail_accepted_at,'recipient',k.mail_recipient,'message_id',k.mail_message_id),
      jsonb_build_object('status','sending','recipient',p_email,'attempted_at',v_stamp,'explicit_resend',coalesce(p_resend,false))
    from public.abbate_certificates k where k.completion_id=any(p_ids);
  update public.abbate_certificates set mail_status='sending',mail_attempted_at=v_stamp,mail_recipient=p_email,mail_accepted_at=null,mail_message_id=null
    where completion_id=any(p_ids) and invalidated_at is null;
  get diagnostics v_count=row_count;
  if v_count<>cardinality(p_ids) then raise exception 'Gemeinsamer Versand konnte nicht reserviert werden.'; end if;
  select jsonb_agg(jsonb_build_object('completion_id',k.completion_id,'pdf_base64',k.pdf_base64)) into v_rows
    from public.abbate_certificates k where k.completion_id=any(p_ids);
  return jsonb_build_object('stamp',v_stamp,'certificates',v_rows);
end $$;
revoke all on function public.abbate_claim_certificate_mail(uuid[],text,uuid,boolean) from public,anon,authenticated;
grant execute on function public.abbate_claim_certificate_mail(uuid[],text,uuid,boolean) to service_role;

-- New issuance and deliberate replacement of an invalidated PDF are atomic.
-- Keep the old binary and mail metadata, and do not alter the examination record.
create or replace function public.abbate_save_certificate_pdf(p_id uuid,p_actor uuid,p_name text,p_course uuid,p_date date,p_kind text,p_outcome text,p_pdf text,p_invalidated timestamptz)
returns void language plpgsql security definer set search_path to '' as $$
declare v_school uuid; v_target uuid; v_current text; v_old public.abbate_certificates%rowtype;
begin
  select school_id,participant_id into v_school,v_target from public.abbate_completions where id=p_id;
  if not found or not exists(select 1 from public.abbate_memberships m where m.school_id=v_school and m.user_id=p_actor and m.role='admin' and m.access_status='active'
    and (m.access_until is null or m.access_until >= (now() at time zone 'Europe/Berlin')::date)) then raise exception 'Administrator access required' using errcode='42501'; end if;
  select display_name into v_current from public.abbate_profiles where school_id=v_school and user_id=v_target for update;
  if not found or v_current is distinct from p_name then raise exception 'Teilnehmername wurde geändert. Bitte Vorschau neu laden.'; end if;
  perform 1 from public.abbate_completions where id=p_id and school_id=v_school and participant_id=v_target and course_id=p_course and completed_at=p_date
    and kind=p_kind and outcome=p_outcome and revoked_at is null for update;
  if not found then raise exception 'Prüfungsdaten wurden geändert. Bitte Vorschau neu laden.'; end if;
  select * into v_old from public.abbate_certificates where completion_id=p_id for update;
  if found then
    if v_old.invalidated_at is null or p_invalidated is null or v_old.invalidated_at is distinct from p_invalidated then raise exception 'Zertifikat wurde zwischenzeitlich geändert. Bitte neu laden.'; end if;
    if v_old.mail_status='sending' and (v_old.mail_attempted_at is null or v_old.mail_attempted_at>now()-interval '10 minutes') then raise exception 'Ein Zertifikatsversand läuft noch. Bitte später neu ausstellen.'; end if;
    insert into abbate_private.certificate_revisions(completion_id,original) values(p_id,to_jsonb(v_old));
    update public.abbate_certificates set pdf_base64=p_pdf,issued_at=now(),issued_by=p_actor,invalidated_at=null,mail_status='not_sent',
      mail_attempted_at=null,mail_accepted_at=null,mail_recipient=null,mail_message_id=null where completion_id=p_id;
    insert into abbate_private.account_audit(school_id,actor_id,target_id,action,before_value,after_value)
      values(v_school,p_actor,v_target,'certificate_reissued',jsonb_build_object('completion_id',p_id,'previous_issued_at',v_old.issued_at),jsonb_build_object('name',v_current));
  else
    if p_invalidated is not null then raise exception 'Zertifikat wurde zwischenzeitlich geändert. Bitte neu laden.'; end if;
    insert into public.abbate_certificates(completion_id,issued_by,pdf_base64) values(p_id,p_actor,p_pdf);
  end if;
end $$;
revoke all on function public.abbate_save_certificate_pdf(uuid,uuid,text,uuid,date,text,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.abbate_save_certificate_pdf(uuid,uuid,text,uuid,date,text,text,text,timestamptz) to service_role;
