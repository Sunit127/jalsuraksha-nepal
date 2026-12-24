-- JalSuraksha Nepal — rescue teams see every open SOS
--
-- Approved rescue members (role 'rescue' and linked to a team, both set by an
-- administrator) can see all open SOS requests, not only the ones assigned to
-- their team. Dispatch stays with operators.
--
-- This is a function rather than a wider RLS policy on purpose: a policy would
-- expose whole rows, including tracking_token, which lets its holder cancel
-- the SOS or move its position. Closed requests are never returned.

create or replace function public.open_sos_for_rescue()
returns table (
  id uuid,
  reference_code text,
  phone text,
  latitude double precision,
  longitude double precision,
  location_accuracy_m integer,
  location_name text,
  location_updated_at timestamptz,
  people_count integer,
  children_count integer,
  elderly_count integer,
  injured boolean,
  situation public.sos_situation,
  description text,
  photo_path text,
  effective_priority public.priority_level,
  status public.sos_status,
  assigned_team_id uuid,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    s.id, s.reference_code, s.phone, s.latitude, s.longitude, s.location_accuracy_m,
    s.location_name, s.location_updated_at, s.people_count, s.children_count,
    s.elderly_count, s.injured, s.situation, s.description, s.photo_path,
    s.effective_priority, s.status, s.assigned_team_id, s.created_at
  from public.sos_requests s
  where s.status not in ('resolved', 'cancelled')
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid())
        and (p.role in ('operator', 'admin') or (p.role = 'rescue' and p.rescue_team_id is not null))
    )
  order by s.created_at desc
  limit 300;
$$;

revoke all on function public.open_sos_for_rescue() from public, anon;
grant execute on function public.open_sos_for_rescue() to authenticated;
