// Dasbor Admin > Live Chat: daftar percakapan dari tombol chat di website + balas dari sini.
// Balasan juga bisa lewat Telegram (Reply pada pesan Live Chat); keduanya tercatat di tabel yang sama.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, MessageCircle, RotateCcw, Send, Trash2 } from "lucide-react";
import { C, Card, supabase, toast } from "./App.jsx";

const FONT = "'Manrope',sans-serif";
const waktu = (iso) => {
  const d = new Date(iso);
  const jam = d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
  return d.toDateString() === new Date().toDateString() ? jam : `${d.toLocaleDateString("id-ID", { day: "numeric", month: "short" })} ${jam}`;
};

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

export function AdminLiveChat({ onUnreadChange }) {
  const [threads, setThreads] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [activeId, setActiveId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [askDelete, setAskDelete] = useState(false);
  const listRef = useRef(null);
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

  const openThread = (id) => { setActiveId(id); setMessages([]); setText(""); setAskDelete(false); };
  const send = async () => {
    const body = text.trim();
    if (!active || !body || busy) return;
    setBusy(true);
    const { error } = await supabase.from("live_chat_messages").insert({ thread_id: active.id, sender: "admin", body });
    setBusy(false);
    if (error) { toast("Balasan gagal terkirim. Coba lagi.", "error"); return; }
    setText("");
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
    setActiveId(null); setAskDelete(false); loadThreads(); onUnreadChange?.();
  };

  const btn = (color = C.text) => ({ display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 12px", borderRadius: 99, border: `1px solid ${C.border}`, background: "transparent", color, fontFamily: FONT, fontSize: 12, fontWeight: 700, cursor: "pointer" });

  return (
    <div>
      <h2 style={{ fontFamily: FONT, fontWeight: 800, fontSize: 24, color: C.text, margin: "0 0 4px" }}>Live Chat</h2>
      <p style={{ fontFamily: FONT, fontSize: 13, color: C.muted, lineHeight: 1.6, margin: "0 0 18px" }}>Pesan dari tombol chat di website. Balas dari sini, atau tekan Reply pada pesannya di Telegram.</p>
      {loadError && !threads ? <Card style={{ padding: 24, color: C.muted, fontFamily: FONT, fontSize: 13 }}>Gagal memuat percakapan. Mencoba lagi otomatis...</Card>
      : !threads ? <Card style={{ padding: 24, color: C.muted, fontFamily: FONT, fontSize: 13 }}>Memuat percakapan...</Card>
      : !active ? (
        threads.length === 0 ? (
          <Card style={{ padding: 32, textAlign: "center", fontFamily: FONT, color: C.muted, fontSize: 13.5 }}>
            <MessageCircle size={28} color={C.mutedDark} style={{ marginBottom: 10 }} />
            <div>Belum ada percakapan.</div>
          </Card>
        ) : (
          <Card style={{ padding: 0, overflow: "hidden" }}>
            {threads.map((t, i) => (
              <button key={t.id} onClick={() => openThread(t.id)} style={{ width: "100%", display: "flex", alignItems: "center", gap: 12, padding: "13px 16px", border: "none", borderTop: i ? `1px solid ${C.borderSoft}` : "none", background: t.unread ? `${C.gold}12` : "transparent", color: C.text, textAlign: "left", cursor: "pointer", fontFamily: FONT }}>
                <span style={{ width: 38, height: 38, borderRadius: "50%", background: C.surface2, border: `1px solid ${C.border}`, color: C.gold, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{t.name.slice(0, 1).toUpperCase()}</span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: "flex", gap: 8, alignItems: "baseline" }}>
                    <span style={{ fontSize: 14, fontWeight: t.unread ? 800 : 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.name}</span>
                    <span style={{ fontSize: 11, color: C.mutedDark }}>#{t.code}</span>
                    <span style={{ marginLeft: "auto", fontSize: 11, color: C.mutedDark, whiteSpace: "nowrap" }}>{waktu(t.last_message_at)}</span>
                  </span>
                  <span style={{ display: "block", fontSize: 12.5, color: C.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", marginTop: 2 }}>{t.last_from === "admin" ? "Kamu: " : ""}{t.last_preview}{t.status === "closed" ? " (selesai)" : ""}</span>
                </span>
                {t.unread && <span aria-label="Belum dibaca" style={{ width: 10, height: 10, borderRadius: "50%", background: C.ember, flexShrink: 0 }} />}
              </button>
            ))}
          </Card>
        )
      ) : (
        <Card style={{ padding: 0, overflow: "hidden", display: "flex", flexDirection: "column", height: "min(640px, calc(100dvh - 150px))", minHeight: 380 }}>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, padding: "12px 14px", borderBottom: `1px solid ${C.borderSoft}` }}>
            <button onClick={() => openThread(null)} aria-label="Kembali ke daftar" style={{ ...btn(), padding: 8 }}><ArrowLeft size={15} /></button>
            <div style={{ flex: "1 1 110px", minWidth: 0, fontFamily: FONT }}>
              <div style={{ fontSize: 14, fontWeight: 800, color: C.text }}>{active.name} <span style={{ fontSize: 11, color: C.mutedDark, fontWeight: 500 }}>#{active.code}</span></div>
              <div style={{ fontSize: 11.5, color: C.muted, overflowWrap: "anywhere" }}>{[active.email || "Belum masuk akun", active.page && `mulai dari ${active.page}`].filter(Boolean).join(" · ")}</div>
            </div>
            <button onClick={toggleStatus} style={btn()}>{active.status === "open" ? <><Check size={13} /> Selesai</> : <><RotateCcw size={13} /> Buka lagi</>}</button>
            <button onClick={() => setAskDelete(true)} aria-label="Hapus percakapan" style={btn(C.ember)}><Trash2 size={13} /></button>
          </div>
          {askDelete && (
            <div style={{ padding: "12px 14px", background: C.surface2, borderBottom: `1px solid ${C.borderSoft}`, fontFamily: FONT, fontSize: 12.5, color: C.text, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
              <span style={{ flex: "1 1 200px" }}>Hapus percakapan ini beserta semua pesannya? Tidak bisa dikembalikan.</span>
              <button onClick={remove} style={btn(C.ember)}>Ya, hapus</button>
              <button onClick={() => setAskDelete(false)} style={btn()}>Batal</button>
            </div>
          )}
          <div ref={listRef} style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: 14, background: C.surface2, display: "flex", flexDirection: "column", gap: 8 }}>
            {messages.map((m) => {
              const mine = m.sender === "admin";
              return (
                <div key={m.id} style={{ display: "flex", justifyContent: mine ? "flex-end" : "flex-start" }}>
                  <div style={{ maxWidth: "80%", padding: "9px 12px", borderRadius: 14, background: mine ? C.gold : C.surface, color: mine ? "#161019" : C.text, border: mine ? "none" : `1px solid ${C.border}`, fontFamily: FONT, fontSize: 13.5, lineHeight: 1.5, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                    {m.body}
                    <div style={{ fontSize: 10.5, opacity: 0.7, textAlign: "right", marginTop: 3 }}>{mine && m.via === "telegram" ? "lewat Telegram · " : ""}{waktu(m.created_at)}</div>
                  </div>
                </div>
              );
            })}
          </div>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 8, padding: 10, borderTop: `1px solid ${C.borderSoft}` }}>
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={2000} placeholder={`Balas ${active.name}...`} aria-label="Tulis balasan"
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia?.("(pointer: fine)").matches) { e.preventDefault(); send(); } }}
              style={{ flex: 1, resize: "none", borderRadius: 12, border: `1px solid ${C.border}`, background: C.surface2, color: C.text, fontFamily: FONT, fontSize: 16, padding: "10px 12px", boxSizing: "border-box", outlineColor: C.gold }} />
            <button onClick={send} disabled={!text.trim() || busy} aria-label="Kirim balasan" style={{ width: 46, height: 46, borderRadius: "50%", border: "none", background: C.gold, color: "#161019", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", opacity: !text.trim() || busy ? 0.45 : 1 }}><Send size={17} /></button>
          </div>
        </Card>
      )}
    </div>
  );
}
