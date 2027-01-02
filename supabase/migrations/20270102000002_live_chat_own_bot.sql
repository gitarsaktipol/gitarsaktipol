-- Live chat memakai bot Telegram sendiri, terpisah dari bot laporan pembelian (diminta Ferdi, 2 Jan 2027).
-- Token bot ditempel admin di Dasbor Admin > Live Chat, disimpan di live_chat_config (tanpa policy: hanya
-- Edge Function `live-chat` yang bisa membacanya; tidak pernah dikirim kembali ke browser).
alter table public.live_chat_config
  add column bot_token text,
  add column bot_username text,
  add column chat_id bigint,
  add column chat_title text,
  add column link_code text;

-- Tombol chat di website baru tampil setelah bot tersambung, supaya tidak ada pesan yang luput.
create function public.live_chat_ready() returns boolean
language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.live_chat_config where id = 1 and bot_token is not null and chat_id is not null);
$$;
revoke execute on function public.live_chat_ready() from public;
grant execute on function public.live_chat_ready() to anon, authenticated;
