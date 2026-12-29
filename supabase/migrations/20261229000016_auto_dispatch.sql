-- JalSuraksha Nepal — automatic dispatch
--
-- Does the operator's routine work: sends the nearest available team to each
-- open SOS, most urgent first, and passes a mission on when the team does not
-- accept it in time. Operators keep every manual control and can switch this
-- off (app_settings.auto_dispatch).
--
-- Limits, on purpose:
--  - only teams with a rescue account linked, because nobody else can accept;
--  - only SOS from the last 24 h, and teams within 100 km: anything else needs
--    a person to look at it and stays in the queue;
--  - never demo SOS, which presentation mode drives itself;
--  - never replaces a team an operator chose (assigned_by is set).

insert into public.app_settings (key, value) values ('auto_dispatch', 'true')
on conflict (key) do nothing;

create policy "app_settings: staff set auto dispatch" on public.app_settings
  for update to authenticated
  using (public.is_staff() and key = 'auto_dispatch')
  with check (public.is_staff() and key = 'auto_dispatch' and value in ('true'::jsonb, 'false'::jsonb));

-- Nearest team that can take an SOS, or null. Internal.
create or replace function public._pick_team_for_sos(p_sos public.sos_requests)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_team_id uuid;
begin
  select t.id into v_team_id
  from public.rescue_teams t
  left join public.team_locations l
    on l.team_id = t.id and l.updated_at > now() - interval '30 minutes'
  cross join lateral (
    -- Great-circle distance in km from the live position, else the base.
    select 12742 * asin(least(1, sqrt(
      power(sin(radians(coalesce(l.latitude, t.latitude) - p_sos.latitude) / 2), 2)
      + cos(radians(p_sos.latitude)) * cos(radians(coalesce(l.latitude, t.latitude)))
        * power(sin(radians(coalesce(l.longitude, t.longitude) - p_sos.longitude) / 2), 2)
    ))) as km
  ) d
  where t.status = 'available'
    and d.km <= 100
    and exists (select 1 from public.profiles p where p.rescue_team_id = t.id and p.role = 'rescue')
    -- Not a team that just missed, declined or was taken off this SOS.
    and not exists (
      select 1 from public.rescue_assignments a
      where a.sos_id = p_sos.id and a.rescue_team_id = t.id
        and a.status = 'cancelled' and a.completed_at > now() - interval '30 minutes'
    )
  order by
    -- Teams that recently left a mission unanswered come last.
    exists (
      select 1 from public.rescue_assignments a
      where a.rescue_team_id = t.id and a.status = 'cancelled' and a.accepted_at is null
        and a.completed_at > now() - interval '30 minutes'
        and a.completed_at - a.assigned_at >= interval '5 minutes'
    ),
    d.km
  limit 1
  for update of t skip locked;
  return v_team_id;
end;
$$;

-- One pass over the queue. Returns the SOS that got a team, for notifications.
-- Safe to call at any time and from several servers at once.
create or replace function public.auto_dispatch_sos()
returns table (sos_id uuid, reassigned boolean)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_id uuid;
  v_sos public.sos_requests;
  v_team_id uuid;
  v_call_sign text;
  v_late boolean;
begin
  if not exists (select 1 from public.app_settings where key = 'auto_dispatch' and value = 'true'::jsonb) then
    return;
  end if;
  -- One pass at a time, so two servers never pick for the same SOS.
  perform pg_advisory_xact_lock(hashtext('auto_dispatch_sos'));

  for v_id in
    select s.id
    from public.sos_requests s
    where not s.is_demo
      and s.created_at > now() - interval '24 hours'
      and (
        (s.status in ('received', 'acknowledged') and s.assigned_team_id is null)
        or (s.status = 'assigned' and exists (
          select 1 from public.rescue_assignments a
          where a.sos_id = s.id and a.status = 'assigned' and a.assigned_by is null
            and a.assigned_at <= now() - interval '5 minutes'
        ))
      )
    order by
      case s.effective_priority when 'critical' then 0 when 'high' then 1 when 'moderate' then 2 else 3 end,
      s.created_at
  loop
    -- Skip an SOS somebody is changing right now: the next pass takes it.
    -- Read again under the lock, because it may have changed since the list.
    select * into v_sos from public.sos_requests s where s.id = v_id for update skip locked;
    continue when not found;
    v_late := v_sos.status = 'assigned' and exists (
      select 1 from public.rescue_assignments a
      where a.sos_id = v_id and a.status = 'assigned' and a.assigned_by is null
        and a.assigned_at <= now() - interval '5 minutes'
    );
    continue when not v_late
      and not (v_sos.status in ('received', 'acknowledged') and v_sos.assigned_team_id is null);

    -- With no other team free, a late team keeps the mission: it may still accept.
    v_team_id := public._pick_team_for_sos(v_sos);
    continue when v_team_id is null;

    perform public._close_active_assignment(v_id, 'cancelled');
    insert into public.rescue_assignments (sos_id, rescue_team_id, assigned_by, status, notes)
    values (v_id, v_team_id, null, 'assigned', 'Automatic dispatch');
    update public.rescue_teams t set status = 'assigned' where t.id = v_team_id returning t.call_sign into v_call_sign;
    update public.sos_requests s set assigned_team_id = v_team_id where s.id = v_id;
    perform public._set_sos_status(v_sos, 'assigned', 'system',
      case when v_late
        then format('No answer in 5 minutes — passed to rescue team %s automatically', v_call_sign)
        else format('Rescue team %s assigned automatically', v_call_sign)
      end);

    sos_id := v_id;
    reassigned := v_late;
    return next;
  end loop;
end;
$$;

revoke all on function public._pick_team_for_sos(public.sos_requests) from public, anon, authenticated;
revoke all on function public.auto_dispatch_sos() from public, anon, authenticated;
grant execute on function public.auto_dispatch_sos() to service_role;
