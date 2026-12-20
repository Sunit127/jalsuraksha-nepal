-- Offline location tracking: a phone without signal keeps recording GPS and
-- sends its latest fix once it reconnects (or via background sync). Store
-- when the fix was taken, not when it arrived, and never let a late,
-- older fix overwrite a newer one.

create or replace function public.update_sos_location_recorded(
  p_reference text,
  p_token uuid,
  p_latitude double precision,
  p_longitude double precision,
  p_accuracy_m integer,
  p_recorded_at timestamptz
)
returns public.sos_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sos public.sos_requests;
  v_at timestamptz := least(now(), coalesce(p_recorded_at, now()));
begin
  if p_latitude is null or p_longitude is null
     or p_latitude not between -90 and 90 or p_longitude not between -180 and 180 then
    raise exception 'INVALID: invalid position';
  end if;

  select * into v_sos
  from public.sos_requests
  where reference_code = p_reference and tracking_token = p_token
  for update;

  if not found then
    raise exception 'NOT_FOUND: SOS request not found';
  end if;
  -- Closed SOS keep their last position; an older fix never replaces a newer one.
  if v_sos.status in ('resolved', 'cancelled')
     or (v_sos.location_updated_at is not null and v_at <= v_sos.location_updated_at) then
    return v_sos;
  end if;

  update public.sos_requests
  set latitude = p_latitude,
      longitude = p_longitude,
      location_accuracy_m = case when p_accuracy_m is null then null else least(greatest(p_accuracy_m, 0), 100000) end,
      location_updated_at = v_at
  where id = v_sos.id
  returning * into v_sos;
  return v_sos;
end;
$$;

revoke all on function public.update_sos_location_recorded(text, uuid, double precision, double precision, integer, timestamptz) from public, anon, authenticated;
grant execute on function public.update_sos_location_recorded(text, uuid, double precision, double precision, integer, timestamptz) to service_role;
