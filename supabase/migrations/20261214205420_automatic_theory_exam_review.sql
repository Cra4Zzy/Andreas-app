-- Grade new theory-exam submissions automatically at 60% of all attempt questions.
-- Unanswered questions remain in the denominator; existing 20-question attempts stay valid.
-- Already submitted results are returned unchanged, including earlier staff assessments.
-- This does not issue a practical qualification, training-pass completion or certificate.
CREATE OR REPLACE FUNCTION abbate_private.exam_submit(p_attempt uuid, p_answers jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a public.abbate_exam_attempts%rowtype; key_data jsonb; scored jsonb; points integer;
begin
 perform pg_advisory_xact_lock(hashtextextended('abbate-exam-day:'||coalesce(auth.uid()::text,''),0));
 select * into a from public.abbate_exam_attempts where id=p_attempt and participant_id=auth.uid() for update;
 if not found or not abbate_private.has_active_access(a.school_id) or not exists(select 1 from public.abbate_memberships m where m.school_id=a.school_id and m.user_id=auth.uid() and m.role='learner') then raise exception 'Exam not available' using errcode='42501'; end if;
 if a.cancelled_at is not null then raise exception 'Exam cancelled'; end if;
 if a.submitted_at is not null then return to_jsonb(a); end if;

 if p_answers is null or jsonb_typeof(p_answers)<>'object' or octet_length(p_answers::text)>10000 then raise exception 'Invalid answers'; end if;
 if exists(select 1 from jsonb_each(p_answers) x where not(x.key=any(a.question_ids)) or jsonb_typeof(x.value)<>'number' or x.value::text not in ('0','1','2')) then raise exception 'Invalid answers'; end if;
 select questions into key_data from abbate_private.exam_keys where attempt_id=a.id;
 if key_data is null or jsonb_array_length(key_data)<>a.total then raise exception 'Exam key missing'; end if;
 select count(*) filter(where p_answers->(q->>'id')=q->'correct'),jsonb_agg(q||jsonb_build_object('selected',p_answers->(q->>'id')) order by ord)
 into points,scored from jsonb_array_elements(key_data) with ordinality as z(q,ord);
 update public.abbate_exam_attempts
 set answers=p_answers,details=scored,score=points,submitted_at=now(),
     review=case when points*100>=a.total*60 then 'passed' else 'failed' end,
     reviewed_at=now(),reviewed_by=null
 where id=a.id returning * into a;
 return to_jsonb(a);
end; $function$;

