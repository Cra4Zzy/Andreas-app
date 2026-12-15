-- Read-only participant name history for active administrators in the same school.
-- The full account audit remains private; only name corrections are returned.
create index if not exists account_audit_participant_name_history_idx
  on abbate_private.account_audit(school_id,target_id,created_at desc,id desc)
  where action='name_changed';

create or replace function public.abbate_admin_participant_name_history(p_school uuid,p_target uuid)
returns table(id bigint,previous_name text,new_name text,changed_at timestamptz,changed_by text)
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not abbate_private.live_session() then
    raise exception 'Please sign in again' using errcode='42501';
  end if;
  if p_school is null or p_target is null or not abbate_private.is_admin(p_school) then
    raise exception 'Administrator access required' using errcode='42501';
  end if;
  if not exists(
    select 1 from public.abbate_memberships m
    join public.abbate_profiles p on p.school_id=m.school_id and p.user_id=m.user_id
    where m.school_id=p_school and m.user_id=p_target and m.role='learner'
  ) then
    raise exception 'Participant does not belong to this school' using errcode='42501';
  end if;

  return query
    select a.id,a.before_value->>'display_name',a.after_value->>'display_name',
      a.created_at,actor.display_name
    from abbate_private.account_audit a
    left join public.abbate_profiles actor
      on actor.school_id=a.school_id and actor.user_id=a.actor_id
    where a.school_id=p_school and a.target_id=p_target and a.action='name_changed'
    order by a.created_at desc,a.id desc;
end;
$$;
revoke all on function public.abbate_admin_participant_name_history(uuid,uuid) from public,anon,authenticated;
grant execute on function public.abbate_admin_participant_name_history(uuid,uuid) to authenticated;
comment on function public.abbate_admin_participant_name_history(uuid,uuid)
  is 'Read-only name corrections for one learner, restricted to live active administrators of the same school. The private audit table is not exposed.';
