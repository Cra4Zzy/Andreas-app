-- Rate-limited, self-addressed SMTP diagnostic. No examination record is created.
create or replace function public.abbate_claim_test_mail(p_school uuid)
returns void language plpgsql security definer set search_path to '' as $$
declare v_actor uuid:=auth.uid();
begin
  if v_actor is null or not abbate_private.live_session() or not abbate_private.is_admin(p_school)
    or not exists(select 1 from auth.users u where u.id=v_actor and u.email_confirmed_at is not null and u.email is not null)
    then raise exception 'Administrator access required' using errcode='42501'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('abbate-test-mail:'||v_actor::text,0));
  if exists(select 1 from abbate_private.account_audit a where a.actor_id=v_actor and a.action='certificate_test_mail'
    and a.created_at>now()-interval '2 minutes') then
    raise exception 'Bitte zwei Minuten zwischen Testmails warten.' using errcode='22023';
  end if;
  insert into abbate_private.account_audit(school_id,actor_id,target_id,action,after_value)
    values(p_school,v_actor,v_actor,'certificate_test_mail',jsonb_build_object('type','synthetic_forklift_sample','recipient','own_confirmed_account'));
end $$;
revoke all on function public.abbate_claim_test_mail(uuid) from public,anon,authenticated;
grant execute on function public.abbate_claim_test_mail(uuid) to authenticated;
