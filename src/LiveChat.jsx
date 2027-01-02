// Live chat untuk pembeli: tombol melayang di kanan bawah -> panel chat. Dimuat malas dari App.jsx.
// Wajib masuk akun (diminta Ferdi): percakapan terikat ke akun, jadi riwayatnya sama di HP dan PC.
// Pesan masuk ke bot Telegram khusus live chat (Edge Function `live-chat`); balasan admin (Reply di
// Telegram atau Dasbor Admin > Live Chat) muncul di sini.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { MessageCircle, X, Send, ChevronLeft, ChevronRight, Mail } from "lucide-react";
import { C, friendlyError, supabase, waLink } from "./App.jsx";

const FONT = "'Manrope',sans-serif";
const SEEN = "gs-livechat-dibaca";
const REOPEN = "gs-livechat-buka"; // buka chat lagi setelah selesai masuk/daftar (berlaku 1 jam)
const BUBBLE = "gs-livechat-sapa";
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set: (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* penyimpanan diblokir: chat tetap jalan selama halaman terbuka */ } },
};
const chatTime = (iso) => {
  const d = new Date(iso);
  const jam = d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
  return d.toDateString() === new Date().toDateString() ? jam : `${d.toLocaleDateString("id-ID", { day: "numeric", month: "short" })} ${jam}`;
};

// Tombol baru tampil kalau bot Telegram-nya sudah tersambung (Dasbor Admin > Live Chat), supaya tidak ada pesan yang luput.
export default function LiveChat(props) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let on = true;
    supabase.rpc("live_chat_ready").then(({ data }) => { if (on && data === true) setReady(true); });
    return () => { on = false; };
  }, []);
  return ready ? <LiveChatWidget {...props} /> : null;
}

function LiveChatWidget({ uid, accountName, pageLabel, whatsapp, email, greet, onAuth }) {
  const [open, setOpen] = useState(false);
  const [screen, setScreen] = useState("menu"); // menu | chat
  const [messages, setMessages] = useState([]);
  const [closed, setClosed] = useState(false);
  const [seen, setSeen] = useState(() => store.get(SEEN));
  const [bubble, setBubble] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const uidRef = useRef(uid);
  uidRef.current = uid;

  const refresh = useCallback(async () => {
    const forUid = uidRef.current;
    const { data, error: e } = await supabase.rpc("live_chat_fetch");
    if (e || uidRef.current !== forUid) return; // galat jaringan, atau akun sudah berganti
    setMessages(data?.messages || []);
    setClosed(data?.status === "closed");
  }, []);

  useEffect(() => {
    setMessages([]); setClosed(false);
    if (!uid) { setScreen("menu"); return; }
    const at = Number(store.get(REOPEN)) || 0;
    if (!at) return;
    store.set(REOPEN, null);
    if (Date.now() - at < 3600000) { setScreen("chat"); setOpen(true); }
  }, [uid]);

  const chatOpen = open && screen === "chat";
  // Chat terbuka: cek balasan tiap 4 detik. Tertutup: tiap 30 detik, untuk angka di tombol.
  useEffect(() => {
    if (!uid) return undefined;
    refresh();
    const tick = () => { if (document.visibilityState === "visible") refresh(); };
    const id = setInterval(tick, chatOpen ? 4000 : 30000);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", tick); };
  }, [uid, chatOpen, refresh]);

  const adminMsgs = messages.filter((m) => m.sender === "admin");
  const lastAdmin = adminMsgs[adminMsgs.length - 1]?.id || null;
  const seenIdx = adminMsgs.findIndex((m) => m.id === seen);
  const unread = adminMsgs.length - 1 - seenIdx; // belum ada yang dilihat -> semuanya
  useEffect(() => {
    if (chatOpen && lastAdmin && lastAdmin !== seen) { store.set(SEEN, lastAdmin); setSeen(lastAdmin); }
  }, [chatOpen, lastAdmin, seen]);
  useEffect(() => {
    if (chatOpen && listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [chatOpen, messages.length]);

  // Balon sapaan: sekali per kunjungan, hanya di halaman jualan, sebentar saja.
  useEffect(() => {
    if (!greet) return undefined;
    try { if (sessionStorage.getItem(BUBBLE)) return undefined; } catch (e) { return undefined; }
    const show = setTimeout(() => { setBubble(true); try { sessionStorage.setItem(BUBBLE, "1"); } catch (e) { /* abaikan */ } }, 6000);
    const hide = setTimeout(() => setBubble(false), 14000);
    return () => { clearTimeout(show); clearTimeout(hide); setBubble(false); };
  }, [greet]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const openPanel = () => { setBubble(false); setError(""); setScreen(uid && messages.length ? "chat" : "menu"); setOpen(true); };
  const visitorName = (accountName || "").trim();
  const goAuth = (mode) => { store.set(REOPEN, String(Date.now())); setOpen(false); onAuth(mode); };

  const send = async () => {
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true); setError("");
    const { error: e } = await supabase.rpc("live_chat_send", { p_body: body, p_page: pageLabel || null });
    setBusy(false);
    if (e) { setError(friendlyError(e, "Pesan gagal terkirim. Coba lagi ya.")); return; }
    setText("");
    if (inputRef.current) { inputRef.current.style.height = "auto"; inputRef.current.focus(); }
    refresh();
  };

  const row = { width: "100%", boxSizing: "border-box", display: "flex", alignItems: "center", gap: 12, padding: "11px 12px", borderRadius: 14, border: `1px solid ${C.border}`, background: C.surface, color: C.text, textAlign: "left", textDecoration: "none", cursor: "pointer", fontFamily: FONT };
  const MenuRow = ({ icon, bg, title, sub, strong, badge, ...p }) => {
    const Tag = p.href ? "a" : "button";
    return (
      <Tag {...p} style={{ ...row, ...(strong ? { border: `1.5px solid ${C.gold}`, background: `${C.gold}14` } : {}) }}>
        <span style={{ width: 38, height: 38, borderRadius: 11, background: bg, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{icon}</span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: "block", fontSize: 14, fontWeight: 700 }}>{title}</span>
          <span style={{ display: "block", fontSize: 12, color: C.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{sub}</span>
        </span>
        {badge > 0 ? <span style={{ minWidth: 20, height: 20, borderRadius: 99, background: C.ember, color: "#fff", fontSize: 11, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center" }}>{badge}</span> : <ChevronRight size={16} color={C.mutedDark} />}
      </Tag>
    );
  };
  const headBtn = { width: 34, height: 34, borderRadius: "50%", border: "none", background: "rgba(255,255,255,0.14)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0 };
  const smallBtn = (solid) => ({ flex: 1, padding: "12px 0", borderRadius: 99, border: solid ? "none" : `1px solid ${C.border}`, background: solid ? C.btnPrimaryBg : "transparent", color: solid ? C.btnPrimaryText : C.text, fontFamily: FONT, fontSize: 13.5, fontWeight: 700, cursor: "pointer" });
  // 16px: di bawah itu iPhone memperbesar layar saat kolom diketuk.
  const field = { width: "100%", boxSizing: "border-box", borderRadius: 14, border: `1px solid ${C.border}`, background: C.surface2, color: C.text, fontFamily: FONT, fontSize: 16, padding: "11px 13px", outlineColor: C.gold };
  const bubbleFor = (mine) => ({ maxWidth: "82%", padding: "9px 12px", borderRadius: 16, [mine ? "borderBottomRightRadius" : "borderBottomLeftRadius"]: 5, background: mine ? C.gold : C.surface, color: mine ? "#161019" : C.text, border: mine ? "none" : `1px solid ${C.border}`, fontSize: 14, lineHeight: 1.5, whiteSpace: "pre-wrap", overflowWrap: "anywhere" });
  return (
    <div className="gs-livechat" style={{ fontFamily: FONT }}>
      {open && (
        <div role="dialog" aria-label="Live chat Gitar Sakti" className="gs-livechat-panel" style={{ background: C.surface, border: `1px solid ${C.border}`, color: C.text }}>
          <div style={{ background: "linear-gradient(135deg,#2a2118,#16120e)", color: "#fff", padding: screen === "chat" ? "12px 14px" : "18px 18px 20px", display: "flex", alignItems: screen === "chat" ? "center" : "flex-start", gap: 10, flexShrink: 0 }}>
            {screen === "chat" && <button onClick={() => { setScreen("menu"); }} aria-label="Kembali" style={headBtn}><ChevronLeft size={19} /></button>}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 800, fontSize: screen === "chat" ? 15 : 18 }}>{screen === "chat" ? "Chat Gitar Sakti" : "Ada yang mau ditanyakan?"}</div>
              <div style={{ fontSize: screen === "chat" ? 11.5 : 13, opacity: 0.8, marginTop: 2, lineHeight: 1.45, overflow: "hidden", textOverflow: "ellipsis" }}>
                {screen === "chat" ? (uid ? visitorName || "Dibalas langsung oleh admin" : "Masuk akun dulu") : "Soal kelas, pembayaran, atau latihan gitar. Tulis saja, nanti dibalas di sini."}
              </div>
            </div>
            <button onClick={() => setOpen(false)} aria-label="Tutup chat" style={headBtn}><X size={18} /></button>
          </div>

          {screen === "menu" ? (
            <div style={{ padding: 12, display: "flex", flexDirection: "column", gap: 8, overflowY: "auto" }}>
              {MenuRow({ strong: true, icon: <MessageCircle size={19} />, bg: C.gold, badge: unread, title: messages.length ? "Lanjutkan Chat" : "Chat di Website", sub: unread > 0 ? "Ada balasan baru untuk kamu" : uid ? "Dibalas langsung oleh admin" : "Masuk akun dulu, lalu langsung chat", onClick: () => setScreen("chat") })}
              {whatsapp && MenuRow({ icon: <MessageCircle size={19} />, bg: "#1FA855", title: "Chat WhatsApp", sub: whatsapp, href: waLink(whatsapp, "Halo Gitar Sakti, saya mau tanya..."), target: "_blank", rel: "noopener noreferrer" })}
              {email && MenuRow({ icon: <Mail size={18} />, bg: "#5B6CC9", title: "Kirim Email", sub: email, href: `mailto:${email}` })}
            </div>
          ) : !uid ? (
            <div style={{ padding: 18, display: "flex", flexDirection: "column", gap: 12 }}>
              <p style={{ margin: 0, fontSize: 14, lineHeight: 1.55 }}>Masuk ke akunmu dulu, ya. Setelah masuk, chat ini terbuka lagi dan balasannya tersimpan di akunmu.</p>
              <div style={{ display: "flex", gap: 8 }}>
                <button onClick={() => goAuth("login")} style={smallBtn(true)}>Masuk</button>
                <button onClick={() => goAuth("register")} style={smallBtn(false)}>Daftar</button>
              </div>
            </div>
          ) : (
            <>
              <div ref={listRef} aria-live="polite" style={{ flex: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", padding: 12, background: C.surface2, display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ display: "flex" }}><div style={bubbleFor(false)}>Halo{visitorName ? ` ${visitorName}` : ""}! Silakan tulis pertanyaanmu. Pesanmu langsung masuk ke admin Gitar Sakti dan dibalas di sini.</div></div>
                {messages.map((m) => {
                  const mine = m.sender === "visitor";
                  return (
                    <div key={m.id} style={{ display: "flex", justifyContent: mine ? "flex-end" : "flex-start" }}>
                      <div style={bubbleFor(mine)}>
                        {!mine && <div style={{ fontSize: 11, fontWeight: 800, color: C.goldLight, marginBottom: 2 }}>Gitar Sakti</div>}
                        {m.body}
                        <div style={{ fontSize: 10.5, opacity: 0.7, textAlign: "right", marginTop: 3 }}>{chatTime(m.created_at)}</div>
                      </div>
                    </div>
                  );
                })}
                {messages.length > 0 && messages[messages.length - 1].sender === "visitor" && !closed && (
                  <p style={{ margin: "4px 0 0", fontSize: 11.5, color: C.muted, textAlign: "center", lineHeight: 1.5 }}>✓ Terkirim. Halaman ini boleh ditutup. Balasannya tersimpan di akunmu, lihat lagi lewat tombol chat ini.</p>
                )}
                {closed && <p style={{ margin: "4px 0 0", fontSize: 11.5, color: C.muted, textAlign: "center" }}>Percakapan ini sudah ditandai selesai. Kirim pesan untuk membukanya lagi.</p>}
              </div>
              {error && <p role="alert" style={{ margin: 0, padding: "8px 14px 0", fontSize: 12.5, color: C.ember }}>{error}</p>}
              <div style={{ padding: 10, display: "flex", alignItems: "flex-end", gap: 8, borderTop: `1px solid ${C.borderSoft}`, flexShrink: 0 }}>
                <textarea ref={inputRef} rows={1} value={text} maxLength={2000} placeholder="Tulis pesan..." aria-label="Tulis pesan"
                  onChange={(e) => { setText(e.target.value); e.target.style.height = "auto"; e.target.style.height = `${Math.min(e.target.scrollHeight + 2, 120)}px`; }}
                  onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia?.("(pointer: fine)").matches) { e.preventDefault(); send(); } }}
                  style={{ ...field, flex: 1, resize: "none", lineHeight: 1.4 }} />
                <button onClick={send} disabled={!text.trim() || busy} aria-label="Kirim pesan" style={{ width: 46, height: 46, borderRadius: "50%", border: "none", background: C.gold, color: "#161019", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, cursor: "pointer", opacity: !text.trim() || busy ? 0.45 : 1 }}><Send size={18} /></button>
              </div>
            </>
          )}
        </div>
      )}

      <div className={`gs-livechat-fab${open ? " is-open" : ""}`}>
        {!open && (unread > 0 || bubble) && (
          <button onClick={openPanel} className="gs-livechat-bubble" style={{ background: C.surface, color: C.text, border: `1px solid ${C.border}`, fontFamily: FONT }}>
            {unread > 0 ? <><b>Ada balasan baru</b> untuk chat kamu</> : <><b>Masih ragu?</b> Tanya dulu di sini</>}
          </button>
        )}
        <button onClick={() => (open ? setOpen(false) : openPanel())} aria-label={open ? "Tutup live chat" : unread > 0 ? `Live chat, ${unread} balasan baru` : "Buka live chat"} aria-expanded={open} className="gs-livechat-btn" style={{ background: C.gold, color: "#161019" }}>
          {open ? <X size={24} /> : <MessageCircle size={26} />}
          {!open && unread > 0 && <span style={{ position: "absolute", top: -3, right: -3, minWidth: 21, height: 21, boxSizing: "border-box", padding: "0 5px", borderRadius: 99, background: C.ember, color: "#fff", fontSize: 11.5, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center", border: `2px solid ${C.bg}` }}>{unread}</span>}
        </button>
      </div>
    </div>
  );
}
