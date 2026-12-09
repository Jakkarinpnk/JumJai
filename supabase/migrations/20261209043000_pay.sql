-- จ่ายหนึ่งรอบ: บันทึกประวัติ + เลื่อนรอบ ในธุรกรรมเดียว
-- คืน false ถ้ารอบนี้จ่ายไปแล้ว (กดซ้ำจะไม่เลื่อนรอบซ้ำ)
create or replace function public.pay_subscription(p_id uuid, p_due date, p_next date)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_price    numeric(12,2);
  v_currency text;
begin
  -- ล็อกแถวไว้ กันกดพร้อมกันสองที่
  select price, currency into v_price, v_currency
  from public.subscriptions
  where id = p_id and next_due_date = p_due and is_active
  for update;

  if not found then
    return false;
  end if;

  insert into public.payments (subscription_id, due_date, price, currency)
  values (p_id, p_due, v_price, v_currency)
  on conflict (subscription_id, due_date) do nothing;

  update public.subscriptions set next_due_date = p_next where id = p_id;
  return true;
end;
$$;

revoke all on function public.pay_subscription(uuid, date, date) from public, anon, authenticated;
grant execute on function public.pay_subscription(uuid, date, date) to service_role;
