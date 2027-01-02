// Edge Function: jembatan live chat website <-> Telegram admin (bot & chat yang sama dengan notify-telegram).
//
// Dipanggil oleh dua pihak (verify_jwt=false, keduanya diperiksa lewat kunci di tabel live_chat_config):
//  1. Trigger database (header x-live-chat-key):
//       {kind:"message", id} -> teruskan pesan itu ke Telegram (isi dibaca dari database)
//       {kind:"setup"}       -> pasang webhook bot ke alamat function ini; berhenti bila bot sudah
//                               dipakai webhook lain, supaya tidak merusak sambungan yang ada
//       {kind:"status"}      -> lihat keadaan webhook
//  2. Telegram (header x-telegram-bot-api-secret-token): admin menekan Reply pada pesan chat ->
//     balasannya disimpan dan muncul di chat pengunjung. Hanya dari TELEGRAM_CHAT_ID.

import { createClient } from "jsr:@supabase/supabase-js@2";

const TOKEN = (Deno.env.get("TELEGRAM_BOT_TOKEN") || "").trim();
const CHAT = (Deno.env.get("TELEGRAM_CHAT_ID") || "").trim();
const SITE_URL = Deno.env.get("SITE_URL") || "https://gitarsakti.com";
const SELF_URL = `${Deno.env.get("SUPABASE_URL")}/functions/v1/live-chat`;
const redact = (m: string) => (TOKEN ? m.split(TOKEN).join("***") : m);
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

async function tg(method: string, body: Record<string, unknown> = {}) {
  const r = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) throw new Error(`Telegram ${method} gagal (${r.status}): ${j.description || ""}`);
  return j.result;
}
const say = (text: string, replyTo?: number) =>
  tg("sendMessage", {
    chat_id: CHAT, text, disable_web_page_preview: true,
    ...(replyTo ? { reply_parameters: { message_id: replyTo, allow_sending_without_reply: true } } : {}),
  });

async function forward(id: string) {
  const { data: m, error } = await db.from("live_chat_messages").select("*, thread:live_chat_threads(*)").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!m || m.via !== "web" || m.tg_message_id) return { skipped: true };
  const t = m.thread;
  const text = m.sender === "visitor"
    ? `💬 Live Chat #${t.code}\nDari: ${t.name}${t.email ? ` (${t.email})` : ""}\n${t.page ? `Mulai dari: ${t.page}\n` : ""}\n${m.body}\n\n↩️ Reply pesan ini untuk membalas.`
    : `✅ Live Chat #${t.code} (${t.name}) dibalas dari Dasbor Admin:\n\n${m.body}`;
  const sent = await say(text);
  const { error: e2 } = await db.from("live_chat_messages").update({ tg_chat_id: sent.chat.id, tg_message_id: sent.message_id }).eq("id", id);
  if (e2) console.error(`live-chat: nomor pesan Telegram gagal dicatat: ${e2.message}`);
  return { sent: true };
}

async function incoming(msg: any) {
  if (!msg?.chat?.id || !CHAT || String(msg.chat.id) !== CHAT) return;
  const reply = msg.reply_to_message;
  if (!reply?.from?.is_bot) {
    // Di grup, obrolan biasa dibiarkan. Di chat pribadi, beri petunjuk.
    if (msg.chat.type === "private" && !String(msg.text || "").startsWith("/")) {
      await say("ℹ️ Untuk membalas pengunjung website, tekan lama (atau geser) pesan Live Chat-nya, pilih Reply, lalu ketik jawaban.", msg.message_id);
    }
    return;
  }
  // Cocokkan lewat nomor pesan Telegram; cadangan: kode #XXXXX di teksnya.
  let threadId: string | null = null;
  const { data: src } = await db.from("live_chat_messages").select("thread_id").eq("tg_chat_id", msg.chat.id).eq("tg_message_id", reply.message_id).maybeSingle();
  threadId = src?.thread_id || null;
  if (!threadId) {
    const code = String(reply.text || "").match(/Live Chat #([0-9A-F]{5})\b/)?.[1];
    if (!code) return; // Reply ke notifikasi lain (pesanan, FerTune): bukan urusan live chat.
    const { data: t } = await db.from("live_chat_threads").select("id").eq("code", code).maybeSingle();
    if (!t) { await say(`⚠️ Live Chat #${code} sudah dihapus, jadi balasannya tidak terkirim.`, msg.message_id); return; }
    threadId = t.id;
  }
  const text = typeof msg.text === "string" ? msg.text.trim() : "";
  if (!text) { await say("⚠️ Belum terkirim. Live chat baru bisa menerima balasan berupa tulisan.", msg.message_id); return; }
  const { error } = await db.from("live_chat_messages").insert({
    thread_id: threadId, sender: "admin", via: "telegram", body: text.slice(0, 4000), tg_chat_id: msg.chat.id, tg_message_id: msg.message_id,
  });
  if (error?.code === "23505") return; // Telegram mengirim ulang update yang sama.
  if (error) {
    console.error(`live-chat: balasan gagal disimpan: ${error.message}`);
    await say("⚠️ Balasan gagal terkirim ke website. Coba Reply sekali lagi.", msg.message_id);
    return;
  }
  // Jempol = balasan sudah sampai di website.
  await tg("setMessageReaction", { chat_id: msg.chat.id, message_id: msg.message_id, reaction: [{ type: "emoji", emoji: "👍" }] }).catch(() => null);
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ ok: false }, 405);
  try {
    const key = req.headers.get("x-live-chat-key");
    const hook = req.headers.get("x-telegram-bot-api-secret-token");
    if (!key && !hook) return json({ ok: false }, 401);
    const { data: cfg } = await db.from("live_chat_config").select("*").eq("id", 1).single();
    if (!cfg || (key ? key !== cfg.internal_key : hook !== cfg.webhook_secret)) return json({ ok: false }, 401);
    const body = await req.json().catch(() => ({}));

    if (!key) {
      try { await incoming(body?.message); } catch (e) { console.error(`live-chat masuk: ${redact((e as Error).message)}`); }
      return json({ ok: true }); // selalu 200 supaya Telegram tidak mengulang terus
    }
    if (!TOKEN || !CHAT) return json({ ok: false, error: "Secret Telegram belum di-set." }, 500);
    if (body.kind === "message") return json({ ok: true, ...(await forward(String(body.id))) });
    if (body.kind === "status" || body.kind === "setup") {
      const info = await tg("getWebhookInfo");
      const other = info.url && info.url !== SELF_URL;
      if (body.kind === "setup" && !other) {
        await tg("setWebhook", { url: SELF_URL, secret_token: cfg.webhook_secret, allowed_updates: ["message"], drop_pending_updates: true });
      }
      const [me, chat, now] = await Promise.all([tg("getMe"), tg("getChat", { chat_id: CHAT }), tg("getWebhookInfo")]);
      return json({
        ok: !other, bot: me.username, chat_type: chat.type, site: SITE_URL,
        webhook: now.url === SELF_URL ? "live-chat" : now.url ? `lain: ${new URL(now.url).host}` : "kosong",
        pending: now.pending_update_count, last_error: now.last_error_message || null,
      });
    }
    return json({ ok: false, error: "kind tidak dikenal" }, 400);
  } catch (e) {
    const msg = redact((e as Error).message);
    console.error(`live-chat: ${msg}`);
    return json({ ok: false, error: msg }, 500);
  }
});
