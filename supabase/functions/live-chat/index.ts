// Edge Function: jembatan live chat website <-> bot Telegram khusus live chat.
// Bot ini TERPISAH dari bot laporan pembelian (secret TELEGRAM_BOT_TOKEN); tokennya ada di live_chat_config.
//
// verify_jwt=false; tiap pemanggil diperiksa di sini:
//  1. Trigger database (header x-live-chat-key): {kind:"message", id} -> teruskan pesan ke Telegram.
//     {kind:"release_old"} -> lepas webhook function ini dari bot laporan pembelian.
//  2. Telegram (header x-telegram-bot-api-secret-token): /start <kode> menyambungkan chat admin; Reply pada
//     pesan live chat -> balasan disimpan dan muncul di chat pengunjung.
//  3. Dasbor admin (JWT akun admin): {action:"status"|"connect"|"new_code"|"disconnect"}.

import { createClient } from "jsr:@supabase/supabase-js@2";

const SELF_URL = `${Deno.env.get("SUPABASE_URL")}/functions/v1/live-chat`;
const ORDER_BOT = (Deno.env.get("TELEGRAM_BOT_TOKEN") || "").trim();
const redact = (m: string) => m.replace(/\d{6,}:[A-Za-z0-9_-]{20,}/g, "***");
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const randomHex = (n: number) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, "0")).join("");

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const saveConfig = async (patch: Record<string, unknown>) => {
  const { error } = await db.from("live_chat_config").update(patch).eq("id", 1);
  if (error) throw new Error(error.message);
};

async function tg(token: string, method: string, body: Record<string, unknown> = {}) {
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) throw new Error(`Telegram ${method} gagal (${r.status}): ${j.description || ""}`);
  return j.result;
}
const say = (cfg: any, text: string, replyTo?: number) =>
  tg(cfg.bot_token, "sendMessage", {
    chat_id: cfg.chat_id, text, disable_web_page_preview: true,
    ...(replyTo ? { reply_parameters: { message_id: replyTo, allow_sending_without_reply: true } } : {}),
  });

async function forward(cfg: any, id: string) {
  if (!cfg.bot_token || !cfg.chat_id) return { skipped: "bot belum tersambung" };
  const { data: m, error } = await db.from("live_chat_messages").select("*, thread:live_chat_threads(*)").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!m || m.via !== "web" || m.tg_message_id) return { skipped: true };
  const t = m.thread;
  const text = m.sender === "visitor"
    ? `💬 Live Chat #${t.code}\nDari: ${t.name}${t.email ? ` (${t.email})` : ""}\n${t.page ? `Halaman: ${t.page}\n` : ""}\n${m.body}\n\n↩️ Reply pesan ini untuk membalas.`
    : `✅ Live Chat #${t.code} (${t.name}) dibalas dari Dasbor Admin:\n\n${m.body}`;
  const sent = await say(cfg, text);
  const { error: e2 } = await db.from("live_chat_messages").update({ tg_chat_id: sent.chat.id, tg_message_id: sent.message_id }).eq("id", id);
  if (e2) console.error(`live-chat: nomor pesan Telegram gagal dicatat: ${e2.message}`);
  return { sent: true };
}

async function incoming(cfg: any, msg: any) {
  if (!msg?.chat?.id || !cfg.bot_token) return;
  const raw = typeof msg.text === "string" ? msg.text.trim() : "";
  // Menyambungkan hanya dengan kode sekali pakai dari dasbor admin, supaya orang lain tidak bisa membajak.
  if (raw.startsWith("/start")) {
    if (cfg.link_code && raw.split(/\s+/)[1] === cfg.link_code) {
      const title = msg.chat.title || [msg.chat.first_name, msg.chat.last_name].filter(Boolean).join(" ") || null;
      await saveConfig({ chat_id: msg.chat.id, chat_title: title, link_code: null });
      await say({ ...cfg, chat_id: msg.chat.id }, "✅ Tersambung! Pesan dari live chat gitarsakti.com akan masuk ke sini.\n\nUntuk membalas: tekan lama (atau geser) pesannya, pilih Reply, lalu ketik jawaban. Tanda 👍 berarti balasanmu sudah sampai di website.");
    }
    return;
  }
  if (!cfg.chat_id || String(msg.chat.id) !== String(cfg.chat_id)) return;
  const reply = msg.reply_to_message;
  if (!reply?.from?.is_bot) {
    // Di grup, obrolan biasa dibiarkan. Di chat pribadi, beri petunjuk.
    if (msg.chat.type === "private") await say(cfg, "ℹ️ Untuk membalas pengunjung, tekan lama (atau geser) pesannya, pilih Reply, lalu ketik jawaban.", msg.message_id);
    return;
  }
  // Cocokkan lewat nomor pesan Telegram; cadangan: kode #XXXXX di teksnya.
  const { data: src } = await db.from("live_chat_messages").select("thread_id").eq("tg_chat_id", msg.chat.id).eq("tg_message_id", reply.message_id).maybeSingle();
  let threadId: string | null = src?.thread_id || null;
  if (!threadId) {
    const code = String(reply.text || "").match(/Live Chat #([0-9A-F]{5})\b/)?.[1];
    if (!code) return;
    const { data: t } = await db.from("live_chat_threads").select("id").eq("code", code).maybeSingle();
    if (!t) { await say(cfg, `⚠️ Live Chat #${code} sudah dihapus, jadi balasannya tidak terkirim.`, msg.message_id); return; }
    threadId = t.id;
  }
  if (!raw) { await say(cfg, "⚠️ Belum terkirim. Live chat baru bisa menerima balasan berupa tulisan.", msg.message_id); return; }
  const { error } = await db.from("live_chat_messages").insert({
    thread_id: threadId, sender: "admin", via: "telegram", body: raw.slice(0, 4000), tg_chat_id: msg.chat.id, tg_message_id: msg.message_id,
  });
  if (error?.code === "23505") return; // Telegram mengirim ulang update yang sama.
  if (error) {
    console.error(`live-chat: balasan gagal disimpan: ${error.message}`);
    await say(cfg, "⚠️ Balasan gagal terkirim ke website. Coba Reply sekali lagi.", msg.message_id);
    return;
  }
  // Jempol = balasan sudah sampai di website.
  await tg(cfg.bot_token, "setMessageReaction", { chat_id: msg.chat.id, message_id: msg.message_id, reaction: [{ type: "emoji", emoji: "👍" }] }).catch(() => null);
}

const view = (c: any) => ({ ok: true, bot: c.bot_username, connected: !!(c.bot_token && c.chat_id), chat: c.chat_title, link_code: c.link_code });

async function admin(cfg: any, body: any) {
  if (body.action === "status") return json(view(cfg));
  if (body.action === "connect") {
    const token = String(body.token || "").trim();
    if (!/^\d+:[\w-]{30,}$/.test(token)) return json({ ok: false, error: "Token tidak lengkap. Salin lagi seluruh token dari BotFather." });
    if (token === ORDER_BOT) return json({ ok: false, error: "Itu token bot laporan pembelian. Buat bot baru khusus live chat di BotFather." });
    let me: any;
    try { me = await tg(token, "getMe"); } catch (_e) { return json({ ok: false, error: "Token ditolak Telegram. Salin lagi dari BotFather." }); }
    const webhook_secret = randomHex(24);
    await tg(token, "setWebhook", { url: SELF_URL, secret_token: webhook_secret, allowed_updates: ["message"], drop_pending_updates: true });
    if (cfg.bot_token && cfg.bot_token !== token) await tg(cfg.bot_token, "deleteWebhook").catch(() => null);
    // Nomor pesan hanya unik per bot: kosongkan catatan dari bot sebelumnya (Reply lama tetap dikenali dari kodenya).
    await db.from("live_chat_messages").update({ tg_chat_id: null, tg_message_id: null }).not("tg_message_id", "is", null);
    const patch = { bot_token: token, bot_username: me.username, webhook_secret, chat_id: null, chat_title: null, link_code: randomHex(12) };
    await saveConfig(patch);
    return json(view(patch));
  }
  if (body.action === "new_code" && cfg.bot_token) {
    const link_code = randomHex(12);
    await saveConfig({ link_code });
    return json(view({ ...cfg, link_code }));
  }
  if (body.action === "disconnect") {
    if (cfg.bot_token) await tg(cfg.bot_token, "deleteWebhook").catch(() => null);
    const patch = { bot_token: null, bot_username: null, chat_id: null, chat_title: null, link_code: null };
    await saveConfig(patch);
    return json(view(patch));
  }
  return json({ ok: false, error: "Perintah tidak dikenal." }, 400);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false }, 405);
  try {
    const key = req.headers.get("x-live-chat-key");
    const hook = req.headers.get("x-telegram-bot-api-secret-token");
    const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    if (!key && !hook) {
      const { data } = jwt ? await db.auth.getUser(jwt) : { data: null };
      const uid = data?.user?.id;
      const { data: prof } = uid ? await db.from("profiles").select("role").eq("id", uid).maybeSingle() : { data: null };
      if (prof?.role !== "admin") return json({ ok: false, error: "Khusus admin." }, 403);
    }
    const { data: cfg } = await db.from("live_chat_config").select("*").eq("id", 1).single();
    if (!cfg || (key && key !== cfg.internal_key) || (!key && hook && hook !== cfg.webhook_secret)) return json({ ok: false }, 401);
    const body = await req.json().catch(() => ({}));
    if (key) {
      if (body.kind === "message") return json({ ok: true, ...(await forward(cfg, String(body.id))) });
      if (body.kind === "release_old" && ORDER_BOT) {
        const info = await tg(ORDER_BOT, "getWebhookInfo");
        if (info.url === SELF_URL) await tg(ORDER_BOT, "deleteWebhook");
        return json({ ok: true, webhook: (await tg(ORDER_BOT, "getWebhookInfo")).url || "kosong" });
      }
      return json({ ok: false }, 400);
    }
    if (hook) {
      try { await incoming(cfg, body?.message); } catch (e) { console.error(`live-chat masuk: ${redact((e as Error).message)}`); }
      return json({ ok: true }); // selalu 200 supaya Telegram tidak mengulang terus
    }
    return await admin(cfg, body);
  } catch (e) {
    console.error(`live-chat: ${redact((e as Error).message)}`);
    return json({ ok: false, error: "Gagal menghubungi Telegram. Coba lagi sebentar lagi." }, 500);
  }
});
