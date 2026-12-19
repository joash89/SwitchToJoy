-- Allows staff to move a called (not yet in-game) ticket to a free TV.
create or replace function public.switchtojoy_move_ticket(p_number text,p_booth integer)
returns jsonb language plpgsql as $$
declare
  ticket public.switchtojoy_tickets%rowtype;
begin
  if coalesce(p_number,'') !~ '^G[1-4]-[0-9]+$' then
    return jsonb_build_object('status',400,'body',jsonb_build_object('error','Invalid ticket number'));
  end if;
  if p_booth is null or p_booth not between 1 and 3 then
    return jsonb_build_object('status',400,'body',jsonb_build_object('error','Choose TV 1, 2 or 3'));
  end if;

  update public.switchtojoy_tickets set status='expired'
    where number=p_number and status='called' and called_at<=clock_timestamp()-interval '5 minutes';

  select * into ticket from public.switchtojoy_tickets where number=p_number for update;
  if not found then
    return jsonb_build_object('status',404,'body',jsonb_build_object('error','Ticket not found'));
  end if;
  if ticket.status<>'called' then
    return jsonb_build_object('status',409,'body',jsonb_build_object('error','Only tickets waiting for arrival can change TV'));
  end if;
  if exists(select 1 from public.switchtojoy_tickets where booth=p_booth
      and status in ('called','in-game') and id<>ticket.id) then
    return jsonb_build_object('status',409,'body',jsonb_build_object('error','That TV is already in use'));
  end if;

  begin
    update public.switchtojoy_tickets set booth=p_booth
      where id=ticket.id and status='called' returning * into ticket;
  exception when unique_violation then
    return jsonb_build_object('status',409,'body',jsonb_build_object('error','That TV is already in use'));
  end;
  return jsonb_build_object('status',200,'body',public.switchtojoy_ticket_json(ticket));
end $$;

grant execute on function public.switchtojoy_move_ticket(text,integer) to anon,authenticated;
