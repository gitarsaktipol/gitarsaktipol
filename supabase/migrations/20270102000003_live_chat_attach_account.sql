-- Chat yang dimulai sebelum masuk akun: begitu pengunjung masuk dan menulis lagi, akunnya ikut tercatat.
create function public.live_chat_attach_account() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if new.sender = 'visitor' and auth.uid() is not null then
    update public.live_chat_threads t set user_id = u.id, email = u.email
    from auth.users u where t.id = new.thread_id and t.user_id is null and u.id = auth.uid();
  end if;
  return new;
end $$;
revoke execute on function public.live_chat_attach_account() from public, anon, authenticated;
create trigger live_chat_message_before before insert on public.live_chat_messages
  for each row execute function public.live_chat_attach_account();
