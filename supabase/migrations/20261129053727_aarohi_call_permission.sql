create table public.aarohi_call_permissions (
  phone text primary key check (phone ~ '^[+][1-9][0-9]{6,14}$'),
  permission text not null check (permission in ('allowed', 'do_not_call')),
  evidence text not null check (char_length(btrim(evidence)) between 1 and 300),
  recorded_by uuid not null,
  recorded_at timestamptz not null default now(),
  revision uuid not null default gen_random_uuid()
);

alter table public.aarohi_call_permissions enable row level security;
revoke all on public.aarohi_call_permissions from public, anon, authenticated;
grant select, insert, update on public.aarohi_call_permissions to authenticated;

create policy aarohi_call_permissions_admin on public.aarohi_call_permissions
for all to authenticated
using ((select auth.uid()) is not null and
  (select auth.jwt()->'app_metadata'->>'campaign_manager_role') = 'admin')
with check ((select auth.uid()) is not null and
  (select auth.jwt()->'app_metadata'->>'campaign_manager_role') = 'admin'
  and recorded_by = (select auth.uid()));

create function public.campaign_call_permission(
  lead_id uuid, expected_phone text default null, expected_revision uuid default null,
  next_permission text default null, permission_evidence text default null
) returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  lead_phone text;
  entry public.aarohi_call_permissions%rowtype;
begin
  if (select auth.uid()) is null or
     (select auth.jwt()->'app_metadata'->>'campaign_manager_role') is distinct from 'admin' then
    raise insufficient_privilege;
  end if;

  if next_permission is null then
    select translate(btrim(phone), ' ()-.', '') into lead_phone
      from public.leads where id = lead_id;
  else
    select translate(btrim(phone), ' ()-.', '') into lead_phone
      from public.leads where id = lead_id for share;
  end if;
  if not found then raise no_data_found; end if;
  if lead_phone is null or lead_phone !~ '^[+][1-9][0-9]{6,14}$' then
    return jsonb_build_object('available', false);
  end if;

  if next_permission is not null then
    if lead_phone is distinct from expected_phone then
      return jsonb_build_object('conflict', true);
    end if;
    if next_permission not in ('allowed', 'do_not_call') or
       coalesce(char_length(btrim(permission_evidence)), 0) not between 1 and 300 then
      raise exception 'Invalid permission or evidence' using errcode = '22023';
    end if;

    if expected_revision is null then
      insert into public.aarohi_call_permissions (phone, permission, evidence, recorded_by)
      values (lead_phone, next_permission, btrim(permission_evidence), auth.uid())
      on conflict (phone) do nothing
      returning * into entry;
    else
      update public.aarohi_call_permissions p
         set permission = next_permission, evidence = btrim(permission_evidence),
             recorded_by = auth.uid(), recorded_at = now(), revision = gen_random_uuid()
       where p.phone = lead_phone and p.revision = expected_revision
      returning * into entry;
    end if;
    if not found then return jsonb_build_object('conflict', true); end if;
  else
    select * into entry from public.aarohi_call_permissions p where p.phone = lead_phone;
  end if;

  return jsonb_build_object('available', true, 'phone', lead_phone,
    'permission', coalesce(entry.permission, 'unconfirmed'), 'evidence', entry.evidence,
    'revision', entry.revision, 'recorded_at', entry.recorded_at);
end;
$$;

revoke all on function public.campaign_call_permission(uuid, text, uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.campaign_call_permission(uuid, text, uuid, text, text)
  to authenticated;
