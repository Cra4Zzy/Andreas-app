-- Additive profile field; no backfill or changes to existing certificates.
ALTER TABLE public.abbate_profiles ADD COLUMN IF NOT EXISTS birth_date date;
ALTER TABLE public.abbate_profiles ADD CONSTRAINT abbate_profile_birth_date_range CHECK (birth_date IS NULL OR (birth_date >= date '1900-01-01' AND birth_date <= (now() at time zone 'Europe/Berlin')::date));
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
CREATE OR REPLACE FUNCTION abbate_private.guard_certificate_insert()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 perform 1 from public.abbate_completions c join public.abbate_courses co on co.id=c.course_id and co.school_id=c.school_id
 where c.id=new.completion_id and c.revoked_at is null and (
 (c.kind='exam' and c.outcome='passed') or
 (c.kind='refresher' and c.outcome='attended' and co.title in ('Jährliche Unterweisung · Unterweisungsnachweis', 'Jährliche Unterweisung · Fahr- und Steuerpersonal / Gabelstaplerfahrer · Unterweisungsnachweis', 'Jährliche Unterweisung · Hebebühnen · Unterweisungsnachweis', 'Jährliche Unterweisung · Krane · Unterweisungsnachweis', 'Jährliche Unterweisung · Anschlagen von Lasten · Unterweisungsnachweis', 'Jährliche Unterweisung · Erdbaumaschinen & Bagger · Unterweisungsnachweis', 'Jährliche Unterweisung · Ladungssicherung · Unterweisungsnachweis', 'Jährliche Unterweisung · Abseilen aus Höhen · Unterweisungsnachweis', 'Jährliche Unterweisung · Zusatzausbildung Stufe 2 · Unterweisungsnachweis', 'Jährliche Unterweisung · Fahr- und Steuerpersonal / Gabelstaplerfahrer + Zusatzausbildung Stufe 2 · Unterweisungsnachweis', 'Jährliche Unterweisung · Hebebühnen + Zusatzausbildung Stufe 2 · Unterweisungsnachweis', 'Jährliche Unterweisung · Krane + Zusatzausbildung Stufe 2 · Unterweisungsnachweis', 'Jährliche Unterweisung · Anschlagen von Lasten + Zusatzausbildung Stufe 2 · Unterweisungsnachweis', 'Jährliche Unterweisung · Erdbaumaschinen & Bagger + Zusatzausbildung Stufe 2 · Unterweisungsnachweis', 'Jährliche Unterweisung · Ladungssicherung + Zusatzausbildung Stufe 2 · Unterweisungsnachweis', 'Jährliche Unterweisung · Abseilen aus Höhen + Zusatzausbildung Stufe 2 · Unterweisungsnachweis', 'Gefahrgutunterweisung (ADR 1.3) · Unterweisungsnachweis')))
 for update of c;
 if not found then raise exception 'Completion not eligible'; end if;
 return new;
end; $function$;
CREATE OR REPLACE FUNCTION abbate_private.invalidate_certificate()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if new.revoked_at is not null or not (
 (new.kind='exam' and new.outcome='passed') or
 (new.kind='refresher' and new.outcome='attended' and exists (
 select 1 from public.abbate_courses co where co.id=new.course_id and co.school_id=new.school_id and co.title in ('Jährliche Unterweisung · Unterweisungsnachweis', 'Jährliche Unterweisung · Fahr- und Steuerpersonal / Gabelstaplerfahrer · Unterweisungsnachweis', 'Jährliche Unterweisung · Hebebühnen · Unterweisungsnachweis', 'Jährliche Unterweisung · Krane · Unterweisungsnachweis', 'Jährliche Unterweisung · Anschlagen von Lasten · Unterweisungsnachweis', 'Jährliche Unterweisung · Erdbaumaschinen & Bagger · Unterweisungsnachweis', 'Jährliche Unterweisung · Ladungssicherung · Unterweisungsnachweis', 'Jährliche Unterweisung · Abseilen aus Höhen · Unterweisungsnachweis', 'Jährliche Unterweisung · Zusatzausbildung Stufe 2 · Unterweisungsnachweis', 'Jährliche Unterweisung · Fahr- und Steuerpersonal / Gabelstaplerfahrer + Zusatzausbildung Stufe 2 · Unterweisungsnachweis', 'Jährliche Unterweisung · Hebebühnen + Zusatzausbildung Stufe 2 · Unterweisungsnachweis', 'Jährliche Unterweisung · Krane + Zusatzausbildung Stufe 2 · Unterweisungsnachweis', 'Jährliche Unterweisung · Anschlagen von Lasten + Zusatzausbildung Stufe 2 · Unterweisungsnachweis', 'Jährliche Unterweisung · Erdbaumaschinen & Bagger + Zusatzausbildung Stufe 2 · Unterweisungsnachweis', 'Jährliche Unterweisung · Ladungssicherung + Zusatzausbildung Stufe 2 · Unterweisungsnachweis', 'Jährliche Unterweisung · Abseilen aus Höhen + Zusatzausbildung Stufe 2 · Unterweisungsnachweis', 'Gefahrgutunterweisung (ADR 1.3) · Unterweisungsnachweis')))
 ) or new.kind<>old.kind or new.course_id<>old.course_id or new.completed_at<>old.completed_at or new.participant_id<>old.participant_id then
 update public.abbate_certificates set invalidated_at=now() where completion_id=new.id and invalidated_at is null;
 end if;
 return new;
end; $function$;

CREATE OR REPLACE FUNCTION abbate_private.set_birth_date(p_school uuid,p_target uuid,p_birth_date date)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE v_before date; v_count integer:=0;
BEGIN
  IF auth.uid() IS NULL OR NOT abbate_private.live_session() THEN RAISE EXCEPTION 'Please sign in again' USING ERRCODE='42501'; END IF;
  IF p_birth_date IS NULL OR p_birth_date<date '1900-01-01' OR p_birth_date>(now() at time zone 'Europe/Berlin')::date THEN RAISE EXCEPTION 'Ungültiges Geburtsdatum.' USING ERRCODE='22023'; END IF;
  SELECT p.birth_date INTO v_before FROM public.abbate_profiles p JOIN public.abbate_memberships m ON m.school_id=p.school_id AND m.user_id=p.user_id
    WHERE p.school_id=p_school AND p.user_id=p_target AND m.role='learner' AND (abbate_private.is_admin(p_school) OR (p_target=auth.uid() AND p.birth_date IS NULL)) FOR UPDATE OF p;
  IF NOT FOUND THEN RAISE EXCEPTION 'Keine Berechtigung. Bitte für Korrekturen an die Fahrschule wenden.' USING ERRCODE='42501'; END IF;
  IF v_before IS NOT DISTINCT FROM p_birth_date THEN RETURN 0; END IF;
  PERFORM 1 FROM public.abbate_certificates k JOIN public.abbate_completions c ON c.id=k.completion_id JOIN public.abbate_courses co ON co.id=c.course_id AND co.school_id=c.school_id
    WHERE c.school_id=p_school AND c.participant_id=p_target AND co.title='Gefahrgutunterweisung (ADR 1.3) · Unterweisungsnachweis' ORDER BY k.completion_id FOR UPDATE OF k;
  IF EXISTS(SELECT 1 FROM public.abbate_certificates k JOIN public.abbate_completions c ON c.id=k.completion_id JOIN public.abbate_courses co ON co.id=c.course_id AND co.school_id=c.school_id WHERE c.school_id=p_school AND c.participant_id=p_target AND co.title='Gefahrgutunterweisung (ADR 1.3) · Unterweisungsnachweis' AND k.mail_status='sending' AND (k.mail_attempted_at IS NULL OR k.mail_attempted_at>now()-interval '10 minutes')) THEN RAISE EXCEPTION 'Ein Zertifikatsversand läuft noch. Bitte später ändern.'; END IF;
  UPDATE public.abbate_profiles SET birth_date=p_birth_date WHERE school_id=p_school AND user_id=p_target;
  UPDATE public.abbate_certificates k SET invalidated_at=now() FROM public.abbate_completions c JOIN public.abbate_courses co ON co.id=c.course_id AND co.school_id=c.school_id WHERE k.completion_id=c.id AND c.school_id=p_school AND c.participant_id=p_target AND co.title='Gefahrgutunterweisung (ADR 1.3) · Unterweisungsnachweis' AND k.invalidated_at IS NULL;
  GET DIAGNOSTICS v_count=ROW_COUNT;
  INSERT INTO abbate_private.account_audit(school_id,actor_id,target_id,action,after_value) VALUES(p_school,auth.uid(),p_target,'birth_date_changed',jsonb_build_object('certificates_invalidated',v_count));
  RETURN v_count;
END; $function$;
REVOKE ALL ON FUNCTION abbate_private.set_birth_date(uuid,uuid,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION abbate_private.set_birth_date(uuid,uuid,date) TO authenticated;
CREATE OR REPLACE FUNCTION public.abbate_set_birth_date(p_school uuid,p_target uuid,p_birth_date date)
RETURNS integer LANGUAGE sql SECURITY INVOKER SET search_path TO '' AS $function$
 SELECT abbate_private.set_birth_date(p_school,p_target,p_birth_date);
$function$;
REVOKE ALL ON FUNCTION public.abbate_set_birth_date(uuid,uuid,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.abbate_set_birth_date(uuid,uuid,date) TO authenticated;

CREATE OR REPLACE FUNCTION public.abbate_save_adr_certificate_pdf(p_id uuid,p_actor uuid,p_name text,p_course uuid,p_date date,p_kind text,p_outcome text,p_pdf text,p_invalidated timestamptz,p_birth_date date)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $function$
DECLARE v_birth date;
BEGIN
  SELECT p.birth_date INTO v_birth FROM public.abbate_profiles p JOIN public.abbate_completions c ON c.school_id=p.school_id AND c.participant_id=p.user_id JOIN public.abbate_courses co ON co.id=c.course_id AND co.school_id=c.school_id
    WHERE c.id=p_id AND c.kind='refresher' AND c.outcome='attended' AND co.title='Gefahrgutunterweisung (ADR 1.3) · Unterweisungsnachweis' FOR UPDATE OF p;
  IF NOT FOUND OR v_birth IS NULL OR v_birth IS DISTINCT FROM p_birth_date OR v_birth>p_date THEN RAISE EXCEPTION 'Geburtsdatum im Teilnehmerprofil fehlt oder wurde geändert. Bitte neu laden.'; END IF;
  PERFORM public.abbate_save_certificate_pdf(p_id,p_actor,p_name,p_course,p_date,p_kind,p_outcome,p_pdf,p_invalidated);
END; $function$;
REVOKE ALL ON FUNCTION public.abbate_save_adr_certificate_pdf(uuid,uuid,text,uuid,date,text,text,text,timestamptz,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.abbate_save_adr_certificate_pdf(uuid,uuid,text,uuid,date,text,text,text,timestamptz,date) TO service_role;
