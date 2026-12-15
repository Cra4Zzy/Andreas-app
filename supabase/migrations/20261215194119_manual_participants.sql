-- Add participant records that do not require a login or an e-mail address.
-- Existing participant IDs, profiles, learning access, payments and records remain
-- unchanged. The optional Auth link is explicit; user_id remains the stable ID.
begin;

alter table public.abbate_memberships
  add column auth_user_id uuid,
  add column registration_source text not null default 'registered',
  add column created_by uuid references auth.users(id) on delete set null,
  add column creation_request_id uuid,
  add column creation_payload_hash text;

-- This only fills the new identity column. The existing access audit trigger
-- ignores updates when access_status/access_until have not changed.
update public.abbate_memberships set auth_user_id=user_id;

alter table public.abbate_memberships
  add constraint abbate_memberships_auth_user_id_fkey
    foreign key(auth_user_id) references auth.users(id),
  add constraint abbate_memberships_registration_source_check check (
    (registration_source='registered'
      and auth_user_id is not null and auth_user_id=user_id
      and created_by is null and creation_request_id is null
      and creation_payload_hash is null)
    or
    (registration_source='manual'
      and auth_user_id is null and role='learner'
      and access_status='pending' and access_until is null
      and creation_request_id is not null
      and creation_payload_hash is not null
      and creation_payload_hash ~ '^[0-9a-f]{64}$')
  ),
  add constraint abbate_memberships_creation_request_key
    unique(school_id,creation_request_id);

-- Preserve the existing NO ACTION deletion policy on real Auth accounts.
alter table public.abbate_memberships
  drop constraint abbate_memberships_user_id_fkey;

create index abbate_memberships_auth_user_id_idx
  on public.abbate_memberships(auth_user_id);
create index abbate_memberships_created_by_idx
  on public.abbate_memberships(created_by);

comment on column public.abbate_memberships.user_id is
  'Stable participant identifier. Registered accounts keep their Auth UUID; manual records have a server-generated UUID and no Auth user.';
comment on column public.abbate_memberships.registration_source is
  'Server-owned provenance: registered through Auth or manually entered by a school administrator.';
comment on column public.abbate_memberships.auth_user_id is
  'Nullable login identity. Must equal user_id for registered accounts; manual participants have no login.';

create function abbate_private.guard_participant_identity()
returns trigger
language plpgsql
security definer
set search_path=''
as $function$
begin
  if tg_op='UPDATE' then
    if (new.school_id,new.user_id,new.auth_user_id,new.registration_source,
        new.creation_request_id,new.creation_payload_hash)
       is distinct from
       (old.school_id,old.user_id,old.auth_user_id,old.registration_source,
        old.creation_request_id,old.creation_payload_hash) then
      raise exception 'Teilnehmeridentität und Herkunft können nicht geändert werden.'
        using errcode='23514';
    end if;
    -- created_by may become NULL through the Auth foreign key when its actor is
    -- deleted. Source and request identity remain attached to the participant.
    return new;
  end if;

  if new.registration_source='registered' then
    if new.auth_user_id is null then new.auth_user_id:=new.user_id; end if;
    -- The existing register_learner Auth trigger does not need to be rewritten.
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
revoke all on function abbate_private.guard_participant_identity()
  from public,anon,authenticated,service_role;

create trigger abbate_guard_participant_identity
before insert or update on public.abbate_memberships
for each row execute function abbate_private.guard_participant_identity();

-- Client roles keep their existing SELECT permissions. The new provenance and
-- identity columns cannot be written through the Data API.
revoke insert,delete on public.abbate_memberships from anon,authenticated;
revoke update(auth_user_id,registration_source,created_by,creation_request_id,creation_payload_hash)
  on public.abbate_memberships from anon,authenticated;

create function abbate_private.create_manual_participant(
  p_school uuid,
  p_request_id uuid,
  p_first_name text,
  p_last_name text,
  p_birth_date date,
  p_origin text,
  p_company text default null,
  p_email text default null
)
returns uuid
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_actor uuid:=auth.uid();
  v_first text;
  v_last text;
  v_name text;
  v_company text;
  v_email text;
  v_hash text;
  v_id uuid;
  v_existing public.abbate_memberships%rowtype;
begin
  if v_actor is null or not abbate_private.live_session()
     or p_school is null or not abbate_private.is_admin(p_school) then
    raise exception 'Administrator access required' using errcode='42501';
  end if;
  if p_request_id is null then
    raise exception 'Anfrage-ID fehlt. Bitte das Formular erneut öffnen.'
      using errcode='22023';
  end if;

  v_first:=regexp_replace(btrim(coalesce(p_first_name,'')),'[[:space:]]+',' ','g');
  v_last:=regexp_replace(btrim(coalesce(p_last_name,'')),'[[:space:]]+',' ','g');
  v_name:=v_first||' '||v_last;
  if v_first='' or v_last='' or char_length(v_name)>120
     or coalesce(p_first_name,'') ~ '[[:cntrl:]]'
     or coalesce(p_last_name,'') ~ '[[:cntrl:]]' then
    raise exception 'Bitte Vor- und Nachname eingeben (zusammen maximal 120 Zeichen).'
      using errcode='22023';
  end if;
  if p_birth_date is not null and
     (p_birth_date<date '1900-01-01'
      or p_birth_date>(now() at time zone 'Europe/Berlin')::date) then
    raise exception 'Bitte ein gültiges Geburtsdatum angeben.' using errcode='22023';
  end if;
  if p_origin is null or p_origin not in ('private','company','agency') then
    raise exception 'Bitte eine Teilnahmeart auswählen.' using errcode='22023';
  end if;
  v_company:=nullif(btrim(p_company),'');
  if p_origin='private' then
    v_company:=null;
  elsif v_company is null or char_length(v_company)>120
        or v_company ~ '[[:cntrl:]]' then
    raise exception 'Bitte den Namen der Firma oder Stelle eingeben (max. 120 Zeichen).'
      using errcode='22023';
  end if;
  v_email:=nullif(btrim(p_email),'');
  if v_email is not null and
     (char_length(v_email)>254
      or v_email !~ '^[^[:space:]@]+@[^[:space:]@.]+(\.[^[:space:]@.]+)+$'
      or v_email ~ '[[:cntrl:]<>,;:"\\]') then
    raise exception 'Bitte eine gültige E-Mail-Adresse eingeben oder das Feld leer lassen.'
      using errcode='22023';
  end if;

  -- Built-in SHA-256 avoids an extension dependency. Keep the original request
  -- fingerprint so a retry never overwrites later profile edits.
  v_hash:=encode(sha256(convert_to(jsonb_build_object(
    'first_name',v_first,'last_name',v_last,'birth_date',p_birth_date,
    'participant_origin',p_origin,'company',v_company,'email',v_email
  )::text,'UTF8')),'hex');

  perform pg_advisory_xact_lock(hashtextextended(
    'abbate-manual-participant:'||p_school::text||':'||p_request_id::text,0));
  select m.* into v_existing from public.abbate_memberships m
    where m.school_id=p_school and m.creation_request_id=p_request_id;
  if found then
    if v_existing.registration_source<>'manual'
       or v_existing.created_by is distinct from v_actor
       or v_existing.creation_payload_hash is distinct from v_hash then
      raise exception 'Diese Anfrage wurde bereits gespeichert. Bitte zuerst die Teilnehmerliste aktualisieren. Für einen neuen Eintrag wähle „Eingaben verwerfen“.'
        using errcode='22023';
    end if;
    return v_existing.user_id;
  end if;

  loop
    v_id:=gen_random_uuid();
    exit when not exists(select 1 from auth.users u where u.id=v_id)
      and not exists(select 1 from public.abbate_memberships m where m.user_id=v_id);
  end loop;
  insert into public.abbate_memberships(
    school_id,user_id,role,access_status,auth_user_id,registration_source,
    created_by,creation_request_id,creation_payload_hash
  ) values(
    p_school,v_id,'learner','pending',null,'manual',
    v_actor,p_request_id,v_hash
  );
  insert into public.abbate_profiles(
    school_id,user_id,display_name,email,company,participant_origin,birth_date
  ) values(
    p_school,v_id,v_name,v_email,v_company,p_origin,p_birth_date
  );
  insert into abbate_private.account_audit(
    school_id,actor_id,target_id,action,after_value
  ) values(
    p_school,v_actor,v_id,'manual_participant_created',
    jsonb_build_object('registration_source','manual','request_id',p_request_id)
  );
  return v_id;
end;
$function$;
revoke all on function abbate_private.create_manual_participant(uuid,uuid,text,text,date,text,text,text)
  from public,anon,authenticated,service_role;
grant usage on schema abbate_private to authenticated;
grant execute on function abbate_private.create_manual_participant(uuid,uuid,text,text,date,text,text,text)
  to authenticated;

create function public.abbate_create_manual_participant(
  p_school uuid,
  p_request_id uuid,
  p_first_name text,
  p_last_name text,
  p_birth_date date,
  p_origin text,
  p_company text default null,
  p_email text default null
)
returns uuid
language sql
security invoker
set search_path=''
as $function$
  select abbate_private.create_manual_participant(
    p_school,p_request_id,p_first_name,p_last_name,p_birth_date,p_origin,p_company,p_email
  );
$function$;
revoke all on function public.abbate_create_manual_participant(uuid,uuid,text,text,date,text,text,text)
  from public,anon,authenticated,service_role;
grant execute on function public.abbate_create_manual_participant(uuid,uuid,text,text,date,text,text,text)
  to authenticated;

notify pgrst, 'reload schema';
commit;
