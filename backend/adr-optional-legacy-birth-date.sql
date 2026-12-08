-- Allow a missing date on legacy ADR records, but still match the exact current profile (including NULL).
CREATE OR REPLACE FUNCTION public.abbate_save_adr_certificate_pdf(p_id uuid,p_actor uuid,p_name text,p_course uuid,p_date date,p_kind text,p_outcome text,p_pdf text,p_invalidated timestamptz,p_birth_date date)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $function$
DECLARE v_birth date;
BEGIN
  SELECT p.birth_date INTO v_birth FROM public.abbate_profiles p JOIN public.abbate_completions c ON c.school_id=p.school_id AND c.participant_id=p.user_id JOIN public.abbate_courses co ON co.id=c.course_id AND co.school_id=c.school_id
    WHERE c.id=p_id AND c.kind='refresher' AND c.outcome='attended' AND co.title='Gefahrgutunterweisung (ADR 1.3) · Unterweisungsnachweis' FOR UPDATE OF p;
  IF NOT FOUND OR v_birth IS DISTINCT FROM p_birth_date OR v_birth>p_date THEN RAISE EXCEPTION 'Geburtsdatum im Teilnehmerprofil fehlt oder wurde geändert. Bitte neu laden.'; END IF;
  PERFORM public.abbate_save_certificate_pdf(p_id,p_actor,p_name,p_course,p_date,p_kind,p_outcome,p_pdf,p_invalidated);
END; $function$;
REVOKE ALL ON FUNCTION public.abbate_save_adr_certificate_pdf(uuid,uuid,text,uuid,date,text,text,text,timestamptz,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.abbate_save_adr_certificate_pdf(uuid,uuid,text,uuid,date,text,text,text,timestamptz,date) TO service_role;
