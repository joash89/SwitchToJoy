-- Switch To Joy: run this entire file in the Supabase SQL Editor.
-- Re-running preserves the existing queue.
create table if not exists public.switchtojoy_state (
  id smallint primary key check (id = 1),
  state jsonb not null
);

create or replace function public.switchtojoy_empty()
returns jsonb language sql as $$
  select jsonb_build_object('queues', jsonb_agg(
    jsonb_build_object('name', name, 'next', 1, 'tickets', '[]'::jsonb)
    order by ord))
  from unnest(array['Mario Kart','Sports','Pico Park','Rabbids'])
    with ordinality as g(name, ord);
$$;

insert into public.switchtojoy_state(id, state)
values (1, public.switchtojoy_empty()) on conflict (id) do nothing;

-- Fixed gift vouchers are retained when the game queues are reset.
create table if not exists public.switchtojoy_gifts (
  code text primary key default ('GIFT-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12))),
  ticket_number text not null,
  ticket_created text not null,
  player_number int not null,
  issued_at timestamptz not null default now(),
  redeemed_at timestamptz,
  unique (ticket_number, ticket_created, player_number)
);

create or replace function public.switchtojoy_issue_gifts(t jsonb)
returns void language sql as $$
  insert into public.switchtojoy_gifts(ticket_number,ticket_created,player_number)
  select t->>'number', t->>'created', player
  from generate_series(1, (t->>'pax')::int) player
  where t->>'status'='completed'
  on conflict (ticket_number,ticket_created,player_number) do nothing;
$$;

-- Include previously completed tickets when upgrading the existing database.
select public.switchtojoy_issue_gifts(t)
from public.switchtojoy_state s,
lateral jsonb_array_elements(s.state->'queues') q,
lateral jsonb_array_elements(q->'tickets') t
where t->>'status'='completed';

create or replace function public.switchtojoy_snapshot(s jsonb)
returns jsonb language plpgsql as $$
declare q jsonb; result jsonb := '[]'; called jsonb;
begin
  for q in select value from jsonb_array_elements(s->'queues') loop
    select coalesce(jsonb_agg(jsonb_build_object(
      'number', t->>'number', 'booth', t->'booth')), '[]'::jsonb)
      into called from jsonb_array_elements(q->'tickets') t
      where t->>'status' = 'called';
    result := result || jsonb_build_array(jsonb_build_object(
      'name', q->>'name', 'now', called->0->>'number', 'called', called,
      'waiting', (select count(*) from jsonb_array_elements(q->'tickets') t where t->>'status'='waiting'),
      'earnedCoupons', (select coalesce(sum((t->>'total')::int),0) from jsonb_array_elements(q->'tickets') t where t->>'status'='completed'),
      'completedPax', (select coalesce(sum((t->>'pax')::int),0) from jsonb_array_elements(q->'tickets') t where t->>'status'='completed'),
      'issued', jsonb_array_length(q->'tickets'),
      'completed', (select count(*) from jsonb_array_elements(q->'tickets') t where t->>'status'='completed'),
      'noShows', (select count(*) from jsonb_array_elements(q->'tickets') t where t->>'status' in ('no-show','expired')),
      'canceled', (select count(*) from jsonb_array_elements(q->'tickets') t where t->>'status'='canceled')
    ));
  end loop;
  return result;
end $$;

create or replace function public.switchtojoy_view(q jsonb, t jsonb)
returns jsonb language plpgsql as $$
declare ahead int := 0; item jsonb;
begin
  if t->>'status' = 'waiting' then
    select count(*)::int into ahead from (
      select value as x, ord from jsonb_array_elements(q->'tickets') with ordinality a(value,ord)
    ) z where x->>'status'='called' or
      (x->>'status'='waiting' and ord < (
        select ord from jsonb_array_elements(q->'tickets') with ordinality b(value,ord)
        where value->>'number'=t->>'number' limit 1));
  end if;
  return t || jsonb_build_object('groupsAhead',ahead,'gifts',
    (select coalesce(jsonb_agg(jsonb_build_object('code',g.code,'player',g.player_number,
      'redeemedAt',g.redeemed_at) order by g.player_number),'[]'::jsonb)
     from public.switchtojoy_gifts g where g.ticket_number=t->>'number' and g.ticket_created=t->>'created'));
end $$;

create or replace function public.switchtojoy_action(p_action text, p_payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql as $$
declare
  s jsonb; original_state jsonb; q jsonb; t jsonb; item jsonb; result jsonb;
  gi int; ti int; n int; pax int; booth int; number text; stamp text;
  r record; v record; found_ticket boolean := false;
  gift public.switchtojoy_gifts%rowtype;
begin
  -- Serialize changes so simultaneous ticket requests get distinct numbers.
  select state into s from public.switchtojoy_state where id=1 for update;
  if s is null then return jsonb_build_object('status',503,'body',jsonb_build_object('error','Queue unavailable')); end if;
  original_state := s;
  stamp := to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  -- The five-minute window starts only when staff calls a ticket.
  for r in select value, ordinality from jsonb_array_elements(s->'queues') with ordinality loop
    for v in select value, ordinality from jsonb_array_elements(r.value->'tickets') with ordinality loop
      if v.value->>'status'='called' and (v.value->>'calledAt')::timestamptz <= clock_timestamp() - interval '5 minutes' then
        s := jsonb_set(s,array['queues',(r.ordinality-1)::text,'tickets',(v.ordinality-1)::text,'status'],'"expired"');
      end if;
    end loop;
  end loop;
  if s is distinct from original_state then
    update public.switchtojoy_state set state=s where id=1;
  end if;
  if p_action='gift_summary' then
    return jsonb_build_object('status',200,'body',(
      select jsonb_build_object('issued',count(*),'redeemed',count(redeemed_at),
        'available',count(*)-count(redeemed_at)) from public.switchtojoy_gifts));
  end if;
  if p_action in ('gift_check','gift_redeem') then
    select * into gift from public.switchtojoy_gifts
      where code=upper(trim(p_payload->>'code')) for update;
    if not found then
      return jsonb_build_object('status',404,'body',jsonb_build_object('error','Gift voucher not found'));
    end if;
    if p_action='gift_redeem' then
      if gift.redeemed_at is not null then
        return jsonb_build_object('status',409,'body',jsonb_build_object('error','This voucher has already been redeemed'));
      end if;
      update public.switchtojoy_gifts set redeemed_at=clock_timestamp()
        where code=gift.code returning * into gift;
    end if;
    return jsonb_build_object('status',200,'body',jsonb_build_object(
      'code',gift.code,'ticket',gift.ticket_number,'player',gift.player_number,
      'redeemedAt',gift.redeemed_at));
  end if;
  if p_action='snapshot' then
    return jsonb_build_object('status',200,'body',public.switchtojoy_snapshot(s));
  end if;
  if p_action='reset' then
    if p_payload->>'password' is distinct from '123456' then
      return jsonb_build_object('status',403,'body',jsonb_build_object('error','Incorrect reset password'));
    end if;
    update public.switchtojoy_state set state=public.switchtojoy_empty() where id=1;
    return jsonb_build_object('status',200,'body',jsonb_build_object('ok',true));
  end if;
  if p_action in ('ticket','cancel') then
    number := p_payload->>'number';
    if number !~ '^G[1-4]-[0-9]+$' or number is null then
      return jsonb_build_object('status',404,'body',jsonb_build_object('error','Ticket not found'));
    end if;
    gi := substring(number from 2 for 1)::int - 1;
    q := s->'queues'->gi;
    for v in select value, ordinality from jsonb_array_elements(q->'tickets') with ordinality loop
      if v.value->>'number'=number and
        (p_payload->>'created' is null or v.value->>'created'=p_payload->>'created') then
        t := v.value; ti := v.ordinality-1; found_ticket := true; exit;
      end if;
    end loop;
    if not found_ticket then return jsonb_build_object('status',404,'body',jsonb_build_object('error','Ticket not found')); end if;
    if p_action='ticket' then return jsonb_build_object('status',200,'body',public.switchtojoy_view(q,t)); end if;
    if t->>'status'='canceled' then return jsonb_build_object('status',200,'body',t); end if;
    if t->>'status' not in ('waiting','called') then
      return jsonb_build_object('status',409,'body',jsonb_build_object('error','Ticket can no longer be canceled'));
    end if;
    t := jsonb_set(t,'{status}','"canceled"');
    s := jsonb_set(s,array['queues',gi::text,'tickets',ti::text],t);
    update public.switchtojoy_state set state=s where id=1;
    return jsonb_build_object('status',200,'body',t);
  end if;
  if coalesce(p_payload->>'game','') !~ '^[0-3]$' then
    return jsonb_build_object('status',400,'body',jsonb_build_object('error','Choose a game'));
  end if;
  gi := (p_payload->>'game')::int;
  q := s->'queues'->gi;
  if p_action='issue' then
    if coalesce(p_payload->>'pax','') !~ '^[1-4]$' then
      return jsonb_build_object('status',400,'body',jsonb_build_object('error','Pax must be 1–4'));
    end if;
    pax := (p_payload->>'pax')::int; n := (q->>'next')::int;
    number := 'G'||(gi+1)||'-'||lpad(n::text,greatest(3,length(n::text)),'0');
    t := jsonb_build_object('number',number,'pax',pax,'total',pax*5,'status','waiting','created',stamp);
    q := jsonb_set(q,'{next}',to_jsonb(n+1));
    q := jsonb_set(q,'{tickets}',(q->'tickets') || jsonb_build_array(t));
    s := jsonb_set(s,array['queues',gi::text],q);
    update public.switchtojoy_state set state=s where id=1;
    return jsonb_build_object('status',201,'body',public.switchtojoy_view(q,t));
  elsif p_action='next' then
    if coalesce(p_payload->>'booth','') !~ '^[1-3]$' then
      return jsonb_build_object('status',400,'body',jsonb_build_object('error','Choose TV 1, 2 or 3'));
    end if;
    booth := (p_payload->>'booth')::int;
    if exists(select 1 from jsonb_array_elements(s->'queues') a,
      lateral jsonb_array_elements(a->'tickets') b
      where b->>'status'='called' and b->>'booth'=booth::text) then
      return jsonb_build_object('status',409,'body',jsonb_build_object('error','That TV is already in use'));
    end if;
    select value, ordinality into t, ti from jsonb_array_elements(q->'tickets') with ordinality
      where value->>'status'='waiting' order by ordinality limit 1;
    if t is null then return jsonb_build_object('status',200,'body',jsonb_build_object('now',null,'booth',null)); end if;
    t := t || jsonb_build_object('status','called','booth',booth,'calledAt',stamp);
    s := jsonb_set(s,array['queues',gi::text,'tickets',(ti-1)::text],t);
    update public.switchtojoy_state set state=s where id=1;
    return jsonb_build_object('status',200,'body',jsonb_build_object('now',t->>'number','booth',booth));
  elsif p_action='resolve' then
    if coalesce(p_payload->>'outcome','') not in ('completed','no-show') then
      return jsonb_build_object('status',400,'body',jsonb_build_object('error','Choose an outcome'));
    end if;
    for v in select value, ordinality from jsonb_array_elements(q->'tickets') with ordinality loop
      if v.value->>'number'=p_payload->>'number' and v.value->>'status'='called' then
        t := jsonb_set(v.value,'{status}',to_jsonb(p_payload->>'outcome'));
        if t->>'status'='completed' then perform public.switchtojoy_issue_gifts(t); end if;
        s := jsonb_set(s,array['queues',gi::text,'tickets',(v.ordinality-1)::text],t);
        update public.switchtojoy_state set state=s where id=1;
        return jsonb_build_object('status',200,'body',jsonb_build_object('ok',true));
      end if;
    end loop;
    return jsonb_build_object('status',409,'body',jsonb_build_object('error','This ticket is no longer called'));
  end if;
  return jsonb_build_object('status',400,'body',jsonb_build_object('error','Unknown action'));
end $$;

-- Publish queue changes for live updates when Realtime is available.
do $$
begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime')
     and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime'
       and schemaname='public' and tablename='switchtojoy_state') then
    alter publication supabase_realtime add table public.switchtojoy_state;
  end if;
end $$;
