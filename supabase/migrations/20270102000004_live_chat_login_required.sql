-- Live chat wajib masuk akun (diminta Ferdi, 2 Jan 2027). Percakapan terikat ke akun (satu per akun), bukan
-- token di perangkat, jadi riwayatnya ikut ke HP/PC mana pun tempat pembeli masuk.
drop trigger live_chat_message_before on public.live_chat_messages;
drop function public.live_chat_attach_account();
drop function public.live_chat_send(text, uuid, text, text);
drop function public.live_chat_fetch(uuid);
delete from public.live_chat_threads where user_id is null; -- hanya percakapan uji sebelum tayang
alter table public.live_chat_threads drop column token;
alter table public.live_chat_threads alter column user_id set not null;
drop index public.live_chat_threads_user;
alter table public.live_chat_threads add constraint live_chat_threads_user_unique unique (user_id);

create function public.live_chat_send(p_body text, p_page text default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_name text;
  v_thread uuid;
  v_body text := left(btrim(coalesce(p_body, ''), E' \t\r\n'), 2000);
  v_page text := nullif(left(btrim(regexp_replace(coalesce(p_page, ''), '\s+', ' ', 'g')), 120), '');
begin
  if v_uid is null then raise exception 'Masuk dulu ke akunmu untuk memakai live chat.'; end if;
  if v_body = '' then raise exception 'Pesannya masih kosong.'; end if;
  select u.email, left(coalesce(nullif(btrim(regexp_replace(coalesce(p.name, ''), '\s+', ' ', 'g')), ''), split_part(u.email, '@', 1), 'Pembeli'), 60)
    into v_email, v_name
    from auth.users u left join public.profiles p on p.id = u.id where u.id = v_uid;
  loop
    begin
      insert into public.live_chat_threads (code, name, user_id, email, page)
      values (upper(substr(md5(gen_random_uuid()::text), 1, 5)), v_name, v_uid, v_email, v_page)
      on conflict (user_id) do update set name = excluded.name, email = excluded.email, page = coalesce(excluded.page, public.live_chat_threads.page)
      returning id into v_thread;
      exit;
    exception when unique_violation then null; -- kode kebetulan sama: coba kode lain
    end;
  end loop;
  if (select count(*) from public.live_chat_messages where thread_id = v_thread and sender = 'visitor'
      and created_at > now() - interval '5 minutes') >= 20 then
    raise exception 'Terlalu banyak pesan. Tunggu beberapa menit ya.';
  end if;
  insert into public.live_chat_messages (thread_id, sender, body) values (v_thread, 'visitor', v_body);
  return jsonb_build_object('ok', true);
end $$;

create function public.live_chat_fetch() returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('status', t.status, 'messages', coalesce((
    select jsonb_agg(jsonb_build_object('id', m.id, 'sender', m.sender, 'body', m.body, 'created_at', m.created_at) order by m.created_at)
    from (select * from public.live_chat_messages where thread_id = t.id order by created_at desc limit 200) m
  ), '[]'::jsonb))
  from public.live_chat_threads t where t.user_id = (select auth.uid());
$$;
revoke execute on function public.live_chat_send(text, text), public.live_chat_fetch() from public, anon;
grant execute on function public.live_chat_send(text, text), public.live_chat_fetch() to authenticated;
