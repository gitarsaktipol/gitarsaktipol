-- Live chat: pengunjung chat dari website, admin membalas dari Telegram (Reply) atau Dasbor Admin > Live Chat.
-- - Tabel tertutup untuk pengunjung; mereka hanya lewat RPC live_chat_send / live_chat_fetch dengan token
--   rahasia yang disimpan di perangkatnya. Admin membaca & membalas langsung (RLS is_admin).
-- - Pengiriman ke Telegram: trigger -> pg_net -> Edge Function `live-chat` (token bot hanya ada di secret).

create table public.live_chat_threads (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  token uuid not null unique default gen_random_uuid(),
  name text not null,
  user_id uuid references auth.users(id) on delete cascade,
  email text,
  page text,
  status text not null default 'open' check (status in ('open', 'closed')),
  unread boolean not null default true,
  last_message_at timestamptz not null default now(),
  last_from text not null default 'visitor',
  last_preview text,
  created_at timestamptz not null default now()
);
create index live_chat_threads_last on public.live_chat_threads (last_message_at desc);
create index live_chat_threads_user on public.live_chat_threads (user_id);
create index live_chat_threads_created on public.live_chat_threads (created_at);

create table public.live_chat_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.live_chat_threads(id) on delete cascade,
  sender text not null check (sender in ('visitor', 'admin')),
  body text not null check (char_length(body) between 1 and 4000),
  via text not null default 'web' check (via in ('web', 'telegram')),
  tg_chat_id bigint,
  tg_message_id bigint,
  created_at timestamptz not null default now(),
  unique (tg_chat_id, tg_message_id)
);
create index live_chat_messages_thread on public.live_chat_messages (thread_id, created_at);

-- Kunci internal (trigger -> Edge Function, dan Telegram -> Edge Function). Tanpa policy: hanya server.
create table public.live_chat_config (
  id int primary key default 1 check (id = 1),
  internal_key text not null default encode(extensions.gen_random_bytes(24), 'hex'),
  webhook_secret text not null default encode(extensions.gen_random_bytes(24), 'hex')
);
insert into public.live_chat_config (id) values (1);

alter table public.live_chat_threads enable row level security;
alter table public.live_chat_messages enable row level security;
alter table public.live_chat_config enable row level security;
revoke all on public.live_chat_threads, public.live_chat_messages, public.live_chat_config from anon, authenticated;
grant select, delete on public.live_chat_threads to authenticated;
grant update (status, unread) on public.live_chat_threads to authenticated;
grant select on public.live_chat_messages to authenticated;
grant insert (thread_id, sender, body) on public.live_chat_messages to authenticated;

create policy live_chat_threads_admin_select on public.live_chat_threads for select to authenticated
  using ((select public.is_admin((select auth.uid()))));
create policy live_chat_threads_admin_update on public.live_chat_threads for update to authenticated
  using ((select public.is_admin((select auth.uid())))) with check ((select public.is_admin((select auth.uid()))));
create policy live_chat_threads_admin_delete on public.live_chat_threads for delete to authenticated
  using ((select public.is_admin((select auth.uid()))));
create policy live_chat_messages_admin_select on public.live_chat_messages for select to authenticated
  using ((select public.is_admin((select auth.uid()))));
create policy live_chat_messages_admin_insert on public.live_chat_messages for insert to authenticated
  with check (sender = 'admin' and (select public.is_admin((select auth.uid()))));

create function public.live_chat_after_message() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  update public.live_chat_threads set
    last_message_at = new.created_at, last_from = new.sender, last_preview = left(new.body, 120),
    status = 'open', unread = (new.sender = 'visitor')
  where id = new.thread_id;
  -- Balasan dari Telegram tidak perlu dikirim balik ke Telegram.
  if new.via = 'web' then
    begin
      perform net.http_post(
        url := 'https://addtajuxfoxcaezmkice.supabase.co/functions/v1/live-chat',
        body := jsonb_build_object('kind', 'message', 'id', new.id),
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-live-chat-key',
          (select internal_key from public.live_chat_config where id = 1)),
        timeout_milliseconds := 15000
      );
    exception when others then
      -- Telegram gagal tidak boleh menggagalkan chat; pesannya tetap ada di Dasbor Admin.
      raise warning 'live chat: gagal mengantrikan Telegram (%)', sqlerrm;
    end;
  end if;
  return new;
end $$;
create trigger live_chat_message_after after insert on public.live_chat_messages
  for each row execute function public.live_chat_after_message();

-- Kirim pesan pengunjung. Tanpa p_token = percakapan baru (dibuat bersama pesan pertamanya).
create function public.live_chat_send(p_body text, p_token uuid default null, p_name text default null, p_page text default null)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  t public.live_chat_threads;
  v_body text := left(btrim(coalesce(p_body, ''), E' \t\r\n'), 2000);
  v_name text := left(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), 40);
  v_uid uuid := auth.uid();
  v_code text;
begin
  if v_body = '' then raise exception 'Pesannya masih kosong.'; end if;
  if p_token is not null then
    select * into t from public.live_chat_threads where token = p_token for update;
    if t.id is null then return jsonb_build_object('error', 'not_found'); end if;
    if (select count(*) from public.live_chat_messages where thread_id = t.id and sender = 'visitor'
        and created_at > now() - interval '5 minutes') >= 20 then
      raise exception 'Terlalu banyak pesan. Tunggu beberapa menit ya.';
    end if;
  else
    if v_name = '' then raise exception 'Nama wajib diisi.'; end if;
    -- Rem darurat terhadap spam: paling banyak 30 percakapan baru per 10 menit untuk seluruh situs.
    if (select count(*) from public.live_chat_threads where created_at > now() - interval '10 minutes') >= 30 then
      raise exception 'Live chat sedang ramai. Coba lagi beberapa menit lagi ya.';
    end if;
    loop
      v_code := upper(substr(md5(gen_random_uuid()::text), 1, 5));
      exit when not exists (select 1 from public.live_chat_threads where code = v_code);
    end loop;
    insert into public.live_chat_threads (code, name, user_id, email, page)
    values (v_code, v_name, v_uid, (select u.email from auth.users u where u.id = v_uid),
      nullif(left(btrim(regexp_replace(coalesce(p_page, ''), '\s+', ' ', 'g')), 120), ''))
    returning * into t;
  end if;
  insert into public.live_chat_messages (thread_id, sender, body) values (t.id, 'visitor', v_body);
  return jsonb_build_object('token', t.token, 'name', t.name);
end $$;

create function public.live_chat_fetch(p_token uuid) returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce((
    select jsonb_build_object('status', t.status, 'name', t.name, 'messages', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'sender', m.sender, 'body', m.body, 'created_at', m.created_at) order by m.created_at)
      from (select * from public.live_chat_messages where thread_id = t.id order by created_at desc limit 200) m
    ), '[]'::jsonb))
    from public.live_chat_threads t where t.token = p_token
  ), jsonb_build_object('error', 'not_found'));
$$;

revoke execute on function public.live_chat_after_message() from public, anon, authenticated;
revoke execute on function public.live_chat_send(text, uuid, text, text), public.live_chat_fetch(uuid) from public;
grant execute on function public.live_chat_send(text, uuid, text, text), public.live_chat_fetch(uuid) to anon, authenticated;
