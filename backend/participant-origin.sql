-- A participant's organizational affiliation is descriptive, not an access or billing role.
ALTER TABLE public.abbate_profiles ADD COLUMN participant_origin text NOT NULL DEFAULT 'unassigned';
-- Existing employer entries stay searchable. Missing information is not assumed to be private.
UPDATE public.abbate_profiles p SET participant_origin='company'
 WHERE nullif(btrim(p.company),'') IS NOT NULL AND EXISTS (
  SELECT 1 FROM public.abbate_memberships m WHERE m.school_id=p.school_id AND m.user_id=p.user_id AND m.role='learner');
ALTER TABLE public.abbate_profiles ADD CONSTRAINT abbate_profiles_participant_origin_check
 CHECK (participant_origin='unassigned'
    OR (participant_origin='private' AND nullif(btrim(company),'') IS NULL)
    OR (participant_origin IN ('company','agency') AND nullif(btrim(company),'') IS NOT NULL));

CREATE OR REPLACE FUNCTION abbate_private.register_learner() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $function$
DECLARE school uuid; v_origin text; v_company text;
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
  INSERT INTO public.abbate_memberships(school_id,user_id,role,access_status)
    VALUES(school,new.id,'learner','active');
  INSERT INTO public.abbate_profiles(school_id,user_id,display_name,email,company,participant_origin)
    VALUES(school,new.id,left(coalesce(nullif(trim(new.raw_user_meta_data->>'display_name'),''),'Neuer Teilnehmer'),120),new.email,v_company,v_origin);
  INSERT INTO abbate_private.account_audit(school_id,actor_id,target_id,action)
    VALUES(school,new.id,new.id,'registered_active');
  RETURN new;
END; $function$;

-- Editing is authorized exactly like the existing company editor: owner or current school administrator.
CREATE OR REPLACE FUNCTION public.abbate_set_participant_origin(p_target uuid,p_origin text,p_company text)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $function$
DECLARE v_school uuid; v_before text; v_before_origin text;
 v_company text:=nullif(btrim(coalesce(p_company,'')),'');
BEGIN
  IF auth.uid() IS NULL OR NOT abbate_private.live_session() THEN
    RAISE EXCEPTION 'Please sign in again' USING ERRCODE='42501';
  END IF;
  IF p_origin IS NULL OR p_origin NOT IN ('private','company','agency') THEN
    RAISE EXCEPTION 'Invalid participant origin' USING ERRCODE='22023';
  END IF;
  IF p_origin='private' THEN v_company:=NULL;
  ELSIF v_company IS NULL OR char_length(v_company)>120 THEN
    RAISE EXCEPTION 'Organization name required' USING ERRCODE='22023';
  END IF;
  SELECT p.school_id,p.company,p.participant_origin INTO v_school,v_before,v_before_origin
    FROM public.abbate_profiles p
    JOIN public.abbate_memberships m ON m.school_id=p.school_id AND m.user_id=p.user_id
    WHERE p.user_id=p_target AND m.role='learner'
      AND (p.user_id=auth.uid() OR abbate_private.is_admin(p.school_id))
    FOR UPDATE OF p;
  IF NOT FOUND THEN RAISE EXCEPTION 'Learner not found or not authorized' USING ERRCODE='42501'; END IF;
  IF v_before IS DISTINCT FROM v_company OR v_before_origin IS DISTINCT FROM p_origin THEN
    UPDATE public.abbate_profiles SET company=v_company,participant_origin=p_origin
      WHERE school_id=v_school AND user_id=p_target;
    INSERT INTO abbate_private.account_audit(school_id,actor_id,target_id,action,before_value,after_value)
      VALUES(v_school,auth.uid(),p_target,'participant_origin_changed',
        jsonb_build_object('company',v_before,'participant_origin',v_before_origin),
        jsonb_build_object('company',v_company,'participant_origin',p_origin));
  END IF;
  RETURN p_origin;
END; $function$;
REVOKE ALL ON FUNCTION public.abbate_set_participant_origin(uuid,text,text) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.abbate_set_participant_origin(uuid,text,text) TO authenticated;

-- Preserve the older app's optional employer editor without creating inconsistent records.
CREATE OR REPLACE FUNCTION public.abbate_set_participant_company(p_target uuid,p_company text)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $function$
DECLARE v_school uuid; v_before text; v_before_origin text; v_origin text;
 v_company text:=nullif(btrim(coalesce(p_company,'')),'');
BEGIN
  IF auth.uid() IS NULL OR NOT abbate_private.live_session() THEN
    RAISE EXCEPTION 'Please sign in again' USING ERRCODE='42501';
  END IF;
  IF v_company IS NOT NULL AND char_length(v_company)>120 THEN
    RAISE EXCEPTION 'Company name too long' USING ERRCODE='22023';
  END IF;
  SELECT p.school_id,p.company,p.participant_origin INTO v_school,v_before,v_before_origin
    FROM public.abbate_profiles p
    JOIN public.abbate_memberships m ON m.school_id=p.school_id AND m.user_id=p.user_id
    WHERE p.user_id=p_target AND m.role='learner'
      AND (p.user_id=auth.uid() OR abbate_private.is_admin(p.school_id))
    FOR UPDATE OF p;
  IF NOT FOUND THEN RAISE EXCEPTION 'Learner not found or not authorized' USING ERRCODE='42501'; END IF;
  IF v_before IS DISTINCT FROM v_company THEN
    v_origin:=CASE WHEN v_company IS NULL THEN 'unassigned' WHEN v_before_origin='agency' THEN 'agency' ELSE 'company' END;
    UPDATE public.abbate_profiles SET company=v_company,participant_origin=v_origin
      WHERE school_id=v_school AND user_id=p_target;
    INSERT INTO abbate_private.account_audit(school_id,actor_id,target_id,action,before_value,after_value)
      VALUES(v_school,auth.uid(),p_target,'company_changed',
        jsonb_build_object('company',v_before,'participant_origin',v_before_origin),
        jsonb_build_object('company',v_company,'participant_origin',v_origin));
  END IF;
  RETURN v_company;
END; $function$;
REVOKE ALL ON FUNCTION public.abbate_set_participant_company(uuid,text) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.abbate_set_participant_company(uuid,text) TO authenticated;
