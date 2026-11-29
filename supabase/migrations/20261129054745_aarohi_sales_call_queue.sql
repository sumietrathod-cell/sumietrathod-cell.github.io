create function public.campaign_sales_call_queue(p_offset integer default 0)
returns table (
  id uuid, name text, company text, country text, follow_up_on date
)
language plpgsql stable security invoker set search_path = ''
as $$
begin
  if (select auth.uid()) is null or
     (select auth.jwt()->'app_metadata'->>'campaign_manager_role') is distinct from 'admin' then
    raise insufficient_privilege;
  end if;
  if p_offset is null or p_offset < 0 then
    raise exception 'Invalid page offset' using errcode = '22023';
  end if;
  return query
    select l.id, l.name, l.company, l.country, l.follow_up_on
    from public.leads l
    inner join public.aarohi_call_permissions p on p.phone = translate(btrim(l.phone), ' ()-.', '')
    where p.permission = 'allowed'
      and lower(btrim(coalesce(l.status, ''))) not in ('won', 'lost', 'closed')
      and (l.follow_up_on is null or l.follow_up_on <= (now() at time zone 'Asia/Kolkata')::date)
    order by l.follow_up_on asc nulls last, l.id
    limit 26 offset p_offset;
end;
$$;

revoke all on function public.campaign_sales_call_queue(integer) from public, anon, authenticated;
grant execute on function public.campaign_sales_call_queue(integer) to authenticated;
