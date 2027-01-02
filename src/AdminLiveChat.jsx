// Dasbor Admin > Live Chat: daftar percakapan dari tombol chat di website + balas dari sini.
// Tampilan seperti WhatsApp Web (diminta Ferdi 2 Jan 2027): daftar di kiri, chat di kanan; di HP chat memenuhi layar.
// Balasan juga bisa lewat Telegram (Reply pada pesan Live Chat); keduanya tercatat di tabel yang sama.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, Check, MessageCircle, RotateCcw, Search, Send, Trash2 } from "lucide-react";
import { C, Card, invokeFn, supabase, toast } from "./App.jsx";

const FONT = "'Manrope',sans-serif";
const jam = (iso) => new Date(iso).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
const hari = (iso) => {
  const d = new Date(iso), kini = new Date(), kemarin = new Date();
  kemarin.setDate(kini.getDate() - 1);
  if (d.toDateString() === kini.toDateString()) return "Hari ini";
  if (d.toDateString() === kemarin.toDateString()) return "Kemarin";
  return d.toLocaleDateString("id-ID", { day: "numeric", month: "long", ...(d.getFullYear() !== kini.getFullYear() ? { year: "numeric" } : {}) });
};
const waktuDaftar = (iso) => (hari(iso) === "Hari ini" ? jam(iso) : hari(iso) === "Kemarin" ? "Kemarin" : new Date(iso).toLocaleDateString("id-ID", { day: "2-digit", month: "2-digit", year: "2-digit" }));
// Warna avatar tetap untuk orang yang sama.
const AVATAR = ["#B8632E", "#4F7A5B", "#5B6CC9", "#A34D6B", "#2F7F8C", "#8A6416"];
function Avatar({ name, size = 46 }) {
  const n = [...name].reduce((a, ch) => a + ch.codePointAt(0), 0);
  return <span aria-hidden="true" style={{ width: size, height: size, borderRadius: "50%", background: AVATAR[n % AVATAR.length], color: "#fff", fontFamily: FONT, fontSize: size * 0.4, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{([...name][0] || "?").toUpperCase()}</span>;
}
function useIsMobile() {
  const q = "(max-width: 860px)";
  const [m, setM] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const on = () => setM(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return m;
}

// Jumlah percakapan yang belum dibaca, untuk angka di menu.
export function useLiveChatUnread() {
  const [n, setN] = useState(0);
  const load = useCallback(async () => {
    const { count, error } = await supabase.from("live_chat_threads").select("id", { count: "exact", head: true }).eq("unread", true);
    if (!error) setN(count || 0);
  }, []);
  useEffect(() => {
    load();
    const id = setInterval(() => { if (document.visibilityState === "visible") load(); }, 20000);
    return () => clearInterval(id);
  }, [load]);
  return [n, load];
}

// Menyambungkan bot Telegram khusus live chat (terpisah dari bot laporan pembelian). Token hanya dikirim ke
// Edge Function `live-chat` dan tidak pernah dikembalikan ke browser.
function TelegramBotCard() {
  const [st, setSt] = useState(null);
  const [failed, setFailed] = useState("");
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [openForm, setOpenForm] = useState(false);
  const [askOff, setAskOff] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const call = useCallback(async (body, quiet) => {
    if (!quiet) setBusy(true);
    const r = await invokeFn("live-chat", body);
    if (!quiet) setBusy(false);
    if (!r.ok) { if (!quiet) setFailed(r.error); return false; }
    setFailed(""); setSt(r.data);
    return true;
  }, []);
  useEffect(() => { call({ action: "status" }); }, [call]);
  // Menunggu Ferdi menekan Start di Telegram: cek sendiri sampai tersambung.
  const waiting = !!st?.link_code;
  useEffect(() => {
    if (!waiting) return undefined;
    const id = setInterval(() => { if (document.visibilityState === "visible") call({ action: "status" }, true); }, 4000);
    return () => clearInterval(id);
  }, [waiting, call]);

  const t = { fontFamily: FONT, fontSize: 13, color: C.text, lineHeight: 1.65 };
  const solid = { display: "inline-flex", alignItems: "center", justifyContent: "center", padding: "11px 16px", borderRadius: 99, border: "none", background: C.gold, color: "#161019", fontFamily: FONT, fontSize: 13, fontWeight: 800, cursor: "pointer", textDecoration: "none" };
  const plain = { ...solid, padding: "8px 12px", fontSize: 12, fontWeight: 700, background: "transparent", color: C.text, border: `1px solid ${C.border}` };
  const err = failed && <p role="alert" style={{ ...t, color: C.ember, margin: "10px 0 0" }}>{failed}</p>;
  if (!st) return <Card style={{ padding: 16, marginBottom: 16 }}><div style={{ ...t, color: C.muted }}>{failed ? "Status Telegram gagal dimuat." : "Memeriksa sambungan Telegram..."}</div>{failed && <button onClick={() => call({ action: "status" })} style={{ ...plain, marginTop: 10 }}>Coba lagi</button>}</Card>;
  const showForm = !st.bot || openForm;
  if (st.connected && !showForm && !expanded) return (
    <button onClick={() => setExpanded(true)} title="Atur bot Telegram" style={{ ...plain, marginBottom: 12, gap: 8, color: C.muted }}><span style={{ width: 8, height: 8, borderRadius: "50%", background: "#2E9E5B" }} /> Telegram tersambung</button>
  );
  return (
    <Card style={{ padding: 16, marginBottom: 16, border: `1px solid ${st.connected ? C.border : C.gold}` }}>
      {st.connected && !showForm && (
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
          <div style={{ ...t, flex: "1 1 200px" }}><b>Telegram tersambung</b><br /><span style={{ color: C.muted }}>Pesan masuk ke @{st.bot}{st.chat ? ` (${st.chat})` : ""}. Tombol chat tampil di website.</span></div>
          <button onClick={() => { setOpenForm(true); setAskOff(false); }} style={plain}>Ganti bot</button>
          <button onClick={() => setAskOff(true)} style={{ ...plain, color: C.ember }}>Putuskan</button>
          <button onClick={() => { setExpanded(false); setAskOff(false); }} style={plain}>Tutup</button>
          {askOff && <div style={{ ...t, flex: "1 1 100%", display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}><span style={{ flex: "1 1 200px" }}>Putuskan bot? Tombol chat di website ikut hilang sampai bot disambungkan lagi.</span><button disabled={busy} onClick={async () => { if (await call({ action: "disconnect" })) setAskOff(false); }} style={{ ...plain, color: C.ember }}>Ya, putuskan</button><button onClick={() => setAskOff(false)} style={plain}>Batal</button></div>}
        </div>
      )}
      {!showForm && waiting && (
        <div style={t}>
          <b>Langkah terakhir</b>
          <p style={{ margin: "6px 0 12px" }}>Buka bot @{st.bot} di Telegram lewat tombol ini, lalu tekan <b>Start</b> (Mulai).</p>
          <a href={`https://t.me/${st.bot}?start=${st.link_code}`} target="_blank" rel="noopener noreferrer" style={solid}>Buka bot di Telegram</a>
          <p style={{ margin: "12px 0 0", fontSize: 12, color: C.muted }}>Halaman ini berubah sendiri setelah tersambung.</p>
        </div>
      )}
      {!showForm && !waiting && !st.connected && <button disabled={busy} onClick={() => call({ action: "new_code" })} style={solid}>Sambungkan @{st.bot}</button>}
      {showForm && (
        <form onSubmit={async (e) => { e.preventDefault(); if (await call({ action: "connect", token })) { setToken(""); setOpenForm(false); } }} style={t}>
          <b>Sambungkan bot Telegram khusus live chat</b>
          <p style={{ margin: "4px 0 8px", color: C.muted }}>Terpisah dari bot laporan pembelian. Tombol chat di website baru tampil setelah ini selesai.</p>
          <ol style={{ margin: "0 0 12px", paddingLeft: 20 }}>
            <li>Buka <a href="https://t.me/BotFather" target="_blank" rel="noopener noreferrer" style={{ color: C.goldLight, fontWeight: 700 }}>@BotFather</a> di Telegram, kirim <b>/newbot</b>.</li>
            <li>Nama bot: <b>Gitar Sakti Live Chat</b>.</li>
            <li>Username bebas asal berakhiran <b>bot</b>, misalnya <b>gitarsakti_livechat_bot</b>.</li>
            <li>Salin token yang diberikan BotFather, tempel di sini.</li>
          </ol>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <input value={token} onChange={(e) => setToken(e.target.value)} placeholder="123456789:AAE..." aria-label="Token bot" autoComplete="off" spellCheck={false} style={{ flex: "1 1 200px", minWidth: 0, boxSizing: "border-box", borderRadius: 12, border: `1px solid ${C.border}`, background: C.surface2, color: C.text, fontSize: 16, padding: "10px 12px", outlineColor: C.gold }} />
            <button type="submit" disabled={busy || !token.trim()} style={{ ...solid, opacity: busy || !token.trim() ? 0.5 : 1 }}>{busy ? "Menyambungkan..." : "Simpan"}</button>
            {openForm && <button type="button" onClick={() => { setOpenForm(false); setFailed(""); }} style={plain}>Batal</button>}
          </div>
        </form>
      )}
      {err}
    </Card>
  );
}

export function AdminLiveChat({ onUnreadChange }) {
  const [threads, setThreads] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [activeId, setActiveId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [askDelete, setAskDelete] = useState(false);
  const [query, setQuery] = useState("");
  const mobile = useIsMobile();
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const activeRef = useRef(null);
  activeRef.current = activeId;
  const active = (threads || []).find((t) => t.id === activeId) || null;

  const loadThreads = useCallback(async () => {
    const { data, error } = await supabase.from("live_chat_threads").select("id, code, name, email, page, status, unread, last_message_at, last_from, last_preview").order("last_message_at", { ascending: false }).limit(200);
    setLoadError(!!error);
    if (!error) setThreads(data || []);
  }, []);
  const loadMessages = useCallback(async (id) => {
    const { data, error } = await supabase.from("live_chat_messages").select("id, sender, body, via, created_at").eq("thread_id", id).order("created_at", { ascending: false }).limit(300);
    if (!error && activeRef.current === id) setMessages((data || []).reverse());
  }, []);

  useEffect(() => {
    const tick = () => { if (document.visibilityState !== "visible") return; loadThreads(); if (activeId) loadMessages(activeId); };
    tick();
    const id = setInterval(tick, 5000);
    return () => clearInterval(id);
  }, [activeId, loadThreads, loadMessages]);

  // Percakapan yang sedang dibuka otomatis dianggap sudah dibaca.
  useEffect(() => {
    if (!active?.unread) return;
    supabase.from("live_chat_threads").update({ unread: false }).eq("id", active.id).then(({ error }) => {
      if (error) return;
      setThreads((ts) => (ts || []).map((t) => (t.id === active.id ? { ...t, unread: false } : t)));
      onUnreadChange?.();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id, active?.unread]);

  useEffect(() => { if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight; }, [messages.length, activeId]);

  const openThread = (id) => {
    if (id === activeId) return;
    // Di HP chat menutupi layar: tombol Back HP kembali ke daftar, bukan keluar dari dasbor.
    if (mobile) { try { window.history.pushState(window.history.state, ""); } catch (e) { /* abaikan */ } }
    setActiveId(id); setMessages([]); setText(""); setAskDelete(false);
  };
  const closeThread = () => { if (mobile) window.history.back(); else setActiveId(null); };
  const fullscreen = mobile && !!active;
  useEffect(() => {
    if (!fullscreen) return undefined;
    const onPop = () => { setActiveId(null); setAskDelete(false); };
    window.addEventListener("popstate", onPop);
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("popstate", onPop); document.body.style.overflow = before; };
  }, [fullscreen]);
  const send = async () => {
    const body = text.trim();
    if (!active || !body || busy) return;
    setBusy(true);
    const { error } = await supabase.from("live_chat_messages").insert({ thread_id: active.id, sender: "admin", body });
    setBusy(false);
    if (error) { toast("Balasan gagal terkirim. Coba lagi.", "error"); return; }
    setText("");
    if (inputRef.current) { inputRef.current.style.height = "auto"; inputRef.current.focus(); }
    loadMessages(active.id); loadThreads();
  };
  const toggleStatus = async () => {
    const status = active.status === "open" ? "closed" : "open";
    const { error } = await supabase.from("live_chat_threads").update({ status }).eq("id", active.id);
    if (error) { toast("Gagal mengubah status.", "error"); return; }
    loadThreads();
  };
  const remove = async () => {
    const { error } = await supabase.from("live_chat_threads").delete().eq("id", active.id);
    if (error) { toast("Gagal menghapus percakapan.", "error"); return; }
    setAskDelete(false); closeThread(); loadThreads(); onUnreadChange?.();
  };

  const iconBtn = (color = C.muted) => ({ width: 38, height: 38, borderRadius: "50%", border: "none", background: "transparent", color, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0 });
  const textBtn = (color = C.text) => ({ padding: "8px 14px", borderRadius: 99, border: `1px solid ${C.border}`, background: C.surface, color, fontFamily: FONT, fontSize: 12.5, fontWeight: 700, cursor: "pointer" });
  const mineBg = `color-mix(in srgb, ${C.gold} 26%, ${C.surface})`;
  const q = query.trim().toLowerCase();
  const shown = (threads || []).filter((t) => !q || `${t.name} ${t.email || ""} ${t.last_preview || ""}`.toLowerCase().includes(q));
  const note = { padding: "36px 20px", textAlign: "center", color: C.muted, fontFamily: FONT, fontSize: 13.5, lineHeight: 1.6 };

  const list = (
    <div style={{ width: mobile ? "100%" : 320, flexShrink: 0, minHeight: 0, display: "flex", flexDirection: "column", borderRight: mobile ? "none" : `1px solid ${C.border}`, background: C.surface }}>
      <div style={{ padding: 10, borderBottom: `1px solid ${C.borderSoft}` }}>
        <label style={{ display: "flex", alignItems: "center", gap: 9, background: C.surface2, borderRadius: 99, padding: "0 14px", color: C.mutedDark }}>
          <Search size={16} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cari nama atau pesan" aria-label="Cari percakapan" style={{ flex: 1, minWidth: 0, border: "none", outline: "none", boxShadow: "none", background: "transparent", color: C.text, fontFamily: FONT, fontSize: mobile ? 16 : 13.5, padding: "10px 0" }} />
        </label>
      </div>
      <div style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
        {!threads ? <div style={note}>{loadError ? "Gagal memuat percakapan. Mencoba lagi otomatis..." : "Memuat percakapan..."}</div>
        : !shown.length ? <div style={note}>{q ? "Tidak ada yang cocok." : "Belum ada percakapan. Chat dari pembeli akan muncul di sini."}</div>
        : shown.map((t) => (
          <button key={t.id} onClick={() => openThread(t.id)} aria-current={t.id === activeId || undefined} style={{ width: "100%", display: "flex", alignItems: "center", gap: 12, padding: "0 14px", border: "none", background: t.id === activeId ? C.surface2 : "transparent", color: C.text, textAlign: "left", cursor: "pointer", fontFamily: FONT }}>
            <Avatar name={t.name} />
            <span style={{ flex: 1, minWidth: 0, padding: "13px 0", borderBottom: `1px solid ${C.borderSoft}` }}>
              <span style={{ display: "flex", gap: 8, alignItems: "baseline" }}>
                <span style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: t.unread ? 800 : 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.name}</span>
                <span style={{ fontSize: 11.5, color: t.unread ? C.goldLight : C.mutedDark, fontWeight: t.unread ? 700 : 500, whiteSpace: "nowrap" }}>{waktuDaftar(t.last_message_at)}</span>
              </span>
              <span style={{ display: "flex", gap: 5, alignItems: "center", marginTop: 3, fontSize: 13, color: t.unread ? C.text : C.muted }}>
                {t.last_from === "admin" && <Check size={14} color={C.mutedDark} style={{ flexShrink: 0 }} />}
                <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.last_preview}</span>
                {t.status === "closed" && <span style={{ fontSize: 11, color: C.mutedDark }}>Selesai</span>}
                {t.unread && <span role="img" aria-label="Belum dibaca" style={{ width: 11, height: 11, borderRadius: "50%", background: C.gold, flexShrink: 0 }} />}
              </span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );

  const chat = active && (
    <div style={{ flex: 1, minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column", background: C.surface }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: mobile ? "8px 6px" : "9px 12px 9px 16px", borderBottom: `1px solid ${C.border}`, flexShrink: 0 }}>
        {mobile && <button onClick={closeThread} aria-label="Kembali ke daftar" style={iconBtn(C.text)}><ArrowLeft size={21} /></button>}
        <Avatar name={active.name} size={40} />
        <div style={{ flex: 1, minWidth: 0, fontFamily: FONT }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: C.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{active.name}</div>
          <div style={{ fontSize: 12, color: C.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{[active.email, active.page && `dari ${active.page}`].filter(Boolean).join(" · ")}</div>
        </div>
        <button onClick={toggleStatus} title={active.status === "open" ? "Tandai selesai" : "Buka lagi"} aria-label={active.status === "open" ? "Tandai selesai" : "Buka lagi"} style={iconBtn()}>{active.status === "open" ? <Check size={19} /> : <RotateCcw size={18} />}</button>
        <button onClick={() => setAskDelete(true)} title="Hapus percakapan" aria-label="Hapus percakapan" style={iconBtn()}><Trash2 size={18} /></button>
      </div>
      {askDelete && (
        <div style={{ padding: "12px 16px", background: C.surface2, borderBottom: `1px solid ${C.border}`, fontFamily: FONT, fontSize: 13, color: C.text, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
          <span style={{ flex: "1 1 200px" }}>Hapus percakapan ini beserta semua pesannya? Tidak bisa dikembalikan.</span>
          <button onClick={remove} style={textBtn(C.ember)}>Ya, hapus</button>
          <button onClick={() => setAskDelete(false)} style={textBtn()}>Batal</button>
        </div>
      )}
      <div ref={listRef} style={{ flex: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", padding: mobile ? "12px 12px 16px" : "16px 6% 20px", backgroundColor: `color-mix(in srgb, ${C.gold} 7%, ${C.surface2})`, backgroundImage: `radial-gradient(${C.gold}22 1px, transparent 1.5px)`, backgroundSize: "22px 22px", display: "flex", flexDirection: "column" }}>
        {messages.map((m, i) => {
          const mine = m.sender === "admin";
          const prev = messages[i - 1];
          const newDay = !prev || hari(prev.created_at) !== hari(m.created_at);
          const first = newDay || prev.sender !== m.sender; // hanya gelembung pertama berekor
          return (
            <React.Fragment key={m.id}>
              {newDay && <div style={{ alignSelf: "center", margin: "10px 0 8px", padding: "5px 12px", borderRadius: 9, background: C.surface, color: C.muted, fontFamily: FONT, fontSize: 11.5, fontWeight: 600, boxShadow: "0 1px 1px rgba(0,0,0,0.12)" }}>{hari(m.created_at)}</div>}
              <div style={{ position: "relative", alignSelf: mine ? "flex-end" : "flex-start", maxWidth: mobile ? "84%" : "68%", marginTop: first ? 8 : 2, padding: "7px 10px 6px", borderRadius: 11, [mine ? "borderTopRightRadius" : "borderTopLeftRadius"]: first ? 0 : 11, background: mine ? mineBg : C.surface, color: C.text, boxShadow: "0 1px 1px rgba(0,0,0,0.14)", fontFamily: FONT, fontSize: 14.5, lineHeight: 1.45, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                {first && <span aria-hidden="true" style={{ position: "absolute", top: 0, [mine ? "right" : "left"]: -8, width: 8, height: 11, background: mine ? mineBg : C.surface, clipPath: mine ? "polygon(0 0, 100% 0, 0 100%)" : "polygon(0 0, 100% 0, 100% 100%)" }} />}
                {m.body}
                <span style={{ float: "right", display: "inline-flex", alignItems: "center", gap: 3, margin: "7px 0 -3px 12px", fontSize: 11, lineHeight: 1.3, color: C.muted, whiteSpace: "nowrap" }}>{mine && m.via === "telegram" ? "Telegram · " : ""}{jam(m.created_at)}{mine && <Check size={13} aria-label="Terkirim" />}</span>
              </div>
            </React.Fragment>
          );
        })}
      </div>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 8, padding: "9px 10px", paddingBottom: mobile ? "calc(9px + env(safe-area-inset-bottom))" : 9, borderTop: `1px solid ${C.borderSoft}`, background: C.surface2, flexShrink: 0 }}>
        <textarea ref={inputRef} value={text} rows={1} maxLength={2000} placeholder="Ketik pesan" aria-label="Tulis balasan"
          onChange={(e) => { setText(e.target.value); e.target.style.height = "auto"; e.target.style.height = `${Math.min(e.target.scrollHeight, 130)}px`; }}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia?.("(pointer: fine)").matches) { e.preventDefault(); send(); } }}
          style={{ flex: 1, minWidth: 0, resize: "none", borderRadius: 23, border: "none", background: C.surface, color: C.text, fontFamily: FONT, fontSize: 16, lineHeight: 1.4, padding: "12px 17px", boxSizing: "border-box", outlineColor: C.gold }} />
        <button onClick={send} disabled={!text.trim() || busy} aria-label="Kirim balasan" style={{ width: 46, height: 46, borderRadius: "50%", border: "none", background: C.gold, color: "#161019", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, cursor: "pointer", opacity: !text.trim() || busy ? 0.5 : 1 }}><Send size={19} /></button>
      </div>
    </div>
  );

  return (
    <div>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-start", justifyContent: "space-between", gap: "4px 12px" }}>
        <h2 style={{ fontFamily: FONT, fontWeight: 800, fontSize: 24, color: C.text, margin: "0 0 12px" }}>Live Chat</h2>
        <TelegramBotCard />
      </div>
      <Card style={{ padding: 0, overflow: "hidden", display: "flex", height: mobile ? "calc(100dvh - 270px)" : "calc(100dvh - 190px)", minHeight: mobile ? 340 : 440 }}>
        {list}
        {!mobile && (chat || (
          <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 12, background: C.surface2, padding: 24 }}>
            <MessageCircle size={44} color={C.gold} strokeWidth={1.4} />
            <div style={{ fontFamily: FONT, fontSize: 14, color: C.muted, textAlign: "center", lineHeight: 1.6 }}>Pilih percakapan di kiri untuk membaca dan membalas.<br />Balasan lewat Telegram juga muncul di sini.</div>
          </div>
        ))}
      </Card>
      {fullscreen && createPortal(<div role="dialog" aria-label={`Chat dengan ${active.name}`} style={{ position: "fixed", inset: 0, zIndex: 400, display: "flex", background: C.surface }}>{chat}</div>, document.body)}
    </div>
  );
}
