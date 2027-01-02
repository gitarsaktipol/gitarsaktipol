# Gitar Sakti — Ringkasan Sistem

Baca file ini dulu sebelum mengerjakan apa pun di repo ini. Ditulis Okt 2026 dari pembacaan
kode + pemeriksaan database Supabase asli.

## Pembagian tugas

- Repo ini = **website gitarsakti.com** (toko kursus gitar video + merchandise + panel admin).
- **FerTune** (`/fertune/`) BUKAN dikerjakan di sini — ada sesi Claude sendiri di repo
  `gitarsaktipol/yuner`. Dari repo ini cukup jangan merusak: rewrite `/fertune` di `vercel.json`,
  tabel `fertune_*` di Supabase, Edge Function `delete-account`, menu FerTune di header/dasbor,
  dan Admin > Pengaturan > FerTune.
- Pemilik: **Ferdi** (bukan programmer). Jelaskan perubahan dengan bahasa Indonesia sederhana.
  Dia menguji di HP Android (Chrome) dan PC. Alur: branch fitur → PR kecil ke `main` → **langsung
  merge (squash) tanpa menunggu izin** (diminta Ferdi, 26 Okt 2026), cek sampai tayang di
  gitarsakti.com, lalu kabari.

## Stack & deploy

- React 18 + Vite 5, tanpa router/library state. Dua file utama: **`src/App.jsx`** (±6.500 baris:
  semua halaman pengunjung/pembeli/member + logika data) dan **`src/AdminDashboard.jsx`** (±2.700
  baris: dasbor admin + semua form/modal admin). `AdminDashboard.jsx` dimuat malas (`React.lazy`
  di App.jsx, juga `YoutubeImportModal` untuk editor materi) supaya pengunjung tidak mengunduhnya
  (bundle utama ±680 KB, admin ±510 KB). Komponen/helper bersama di-`export { ... }` di akhir
  App.jsx dan di-import oleh AdminDashboard.jsx — kalau kode admin butuh helper baru dari App.jsx,
  tambahkan namanya ke daftar export itu. recharts hanya dipakai di admin.
  Ikon `lucide-react`, grafik `recharts`, backend `@supabase/supabase-js`.
- Styling inline (`style={{...}}`) + satu blok `<style>` global di akhir komponen `App`.
  Warna lewat Proxy `C` (`LIGHT_THEME`/`DARK_THEME`, disimpan `localStorage gs-theme`) —
  pakai `C.gold`, `C.text`, dst., jangan hardcode warna baru.
- **Vercel** proyek `gitarsaktipol` (team `team_OWEG8vXsYUCxdr6FMdf5Hzlr`). Push/merge ke `main`
  = deploy produksi otomatis. Tidak ada test/lint; cek minimal `npm run build`.
- `vercel.json`: redirect `gitarsaktipol.vercel.app` → `gitarsakti.com`; rewrite `/fertune/*`
  → `https://gitarsaktipol.github.io/yuner/*`; header keamanan (mikrofon hanya untuk `/fertune`).
- Env Vercel (opsional): `VITE_META_PIXEL_ID` (Meta Pixel, `src/main.jsx`),
  `VITE_MODE_PERSIAPAN=1` (banner "sedang penyempurnaan").
- `public/sw.js` minimal (tidak meng-cache apa pun, hanya supaya PWA admin bisa di-install;
  manifest `start_url=/?admin=1`). Tidak perlu menaikkan versi cache seperti di FerTune.
  Dua manifest: admin = `manifest.webmanifest` ("GS Admin"), pengunjung = `manifest-pengunjung.webmanifest`
  ("Gitar Sakti", buka beranda); dipilih `__gsAppIdentity` di `index.html` + effect `role` di App.

## Navigasi (tanpa router)

State `view` di `App` + `go(view, slug)` yang mendorong `history.pushState` (tombol back HP).
View: `home`, `shop`, `product`, `cart`, `checkout`, `paymentconfirm`, `auth`, `resetpassword`,
`about`, `lp`, `privacy`/`terms`/`refund`, `custompage`, `customer`, `learn`, `admin`.

Parameter URL: `?admin=1` (form login admin), `?halaman=<slug>` (landing page iklan),
`?info=privasi|syarat|refund` (halaman legal), `?resetpw=1` (link reset password).

## Peta `src/App.jsx`

- Atas: klien Supabase (publishable key — aman di klien), `invokeFn` (panggil Edge Function
  dengan JWT), `loadSnap` (Midtrans), tema, helper YouTube (`toEmbedUrl`, `toLessonEmbedUrl`),
  `trackEvent` (Pixel), `DEFAULT_SITE_CONTENT`, `LEGACY_PLACEHOLDER_TEXT`.
- Komponen kecil: `PrimaryBtn`, `GhostBtn`, `Card`, `SortableList` (tahan-geser), `toast`,
  `EditableText` (edit langsung di halaman oleh admin), `RichText`/`RichTextEditor`.
- Halaman: `Header`, `Footer`, `LegalPage` (`LEGAL_PAGES`), `HomePage`, `ShopPage`,
  `ProductPage`/`MerchProductPage`/`SoonNotify`, `CartPage`, `CheckoutPage`,
  `PaymentConfirmationPage`, `AuthPage`, `ResetPasswordPage`, `CustomerDashboard`
  (Produk Saya/Ringkasan/Pesanan/Profil), `LearnPage` (+ `LearnCurriculumEditor`),
  `LandingPageTemplate` (tema "gold") & `LandingPageTemplateViolet` (`LP_TEMPLATES`,
  dipilih lewat `extra.template`), `CustomPageView`, `AboutPage`.
  Tema gold: daftar "Apa yang Kamu Dapat" (`extra.bonusItems`) tampil sebagai sampul buku 3D
  (`BookMockup`: label = singkatan nama produk, ikon emoji, `cover` = tulisan sampul, `image` = gambar
  sampul https opsional; diminta Ferdi Okt 2026 supaya terkesan banyak materi). Mode Edit: ketuk buku →
  `BonusIconPicker` (emoji + `clef:treble` = kunci G Bravura lewat `BonusIcon`, juga dipakai tema violet).
- `AdminDashboard` (di `src/AdminDashboard.jsx`; sub): Ringkasan, Produk, Pesanan, Pelanggan, Kupon, Analitik, Landing Page,
  Pengaturan (`settingsSub`: Tampilan, Metode Pembayaran, Pengiriman, Keamanan, Data, FerTune,
  Marketing). Modal: `YoutubeImportModal`, `ProductFormModal`, `QuickProductFormModal`,
  `MerchFormModal`, `CouponFormModal`, `LandingPageFormModal`, `PageFormModal`, `OrderDetailModal`.
- `export default function App()` (±baris 7757): semua state, fetch, mapper baris DB
  (snake_case → camelCase: `mapProductRow`, `mapOrderRow`, ...), dan aksi (addOrder,
  updateOrderStatus, attachPaymentProof, prepareOnline/openSnap, markVideoComplete, CRUD admin).
  Routing render ada di bagian paling bawah (`{view === "..." && ...}`).

## Alur penting

- **Daftar/masuk (Nov 2026)**: tombol "Masuk dengan Google" (provider Google yang sama dengan FerTune; tampil bila
  `/auth/v1/settings` google=true). Setelah daftar → `VerifyEmailScreen` ("Akun kamu sudah dibuat", Buka Gmail, Kirim ulang
  jeda 60 dtk, Ganti email); login dengan email belum terverifikasi juga ke layar ini. Tujuan pembeli disimpan
  `localStorage gs-after-auth` + link verifikasi/Google `?lanjut=<slug>` → setelah masuk produk otomatis ke keranjang
  (`pendingIntent`). Pesan error pembeli lewat `friendlyError`/`authError` (jangan tampilkan teks teknis/Inggris).
- **Browser dalam aplikasi (Instagram/TikTok/Facebook, Des 2026)**: Google menolak login di sana, jadi `isInAppBrowser()` →
  `AuthPage` langsung membuka form Daftar email tanpa tombol Google + `OpenInBrowserCard` ("Buka di Chrome" lewat `intent://` di
  Android, "Salin tautan" di semua HP). Tautannya `?masuk=1&lanjut=<slug>` + UTM/fbclid (penyimpanan browser tidak ikut pindah).
- **Tab awal layar masuk (27 Des 2026, diminta Ferdi)**: menekan beli di browser yang belum pernah masuk → "Daftar" + nama kelas yang
  mau dibeli; browser yang pernah masuk (`localStorage gs-pernah-masuk`) → "Masuk". Tombol header Masuk/Daftar membuka tabnya masing-masing.
- `npm run build` TIDAK menangkap komponen yang terhapus (kejadian: `VerifyEmailScreen` hilang di #64, daftar email jadi layar
  kosong sampai 27 Des 2026). Setelah mengubah halaman masuk, coba daftar + masuk sampai selesai di browser.
- **Login**: Supabase Auth email+password. Minimal kata sandi `MIN_PASSWORD` = 8 (daftar, reset,
  ganti kata sandi admin; akun lama yang lebih pendek tetap bisa masuk). Trigger DB `handle_new_user()` membuat baris `profiles`.
  `role` = `customer` | `admin` (kolom `role` TIDAK bisa diubah klien; hanya `name, phone, address`).
  Akun admin tidak bisa belanja.
- **Beli**: keranjang (digital qty 1, fisik per varian/stok) → kupon (`validate_coupon` RPC)
  → `orders.insert` dengan `payment:"Pending"`. **Harga/diskon/total dihitung ulang di DB**
  (trigger `orders_before_insert`); `orders_block_unavailable` menolak produk draft/soon.
  Kuota kupon & slot harga pendiri menghitung pesanan PAID + Pending ≤24 jam (`coupon_reserved_count`,
  baris produk/kupon dikunci FOR UPDATE).
  **Harga pendiri = SATU sumber di server** (migrasi 20261112000001, 12 Nov 2026, disetujui Ferdi): pengaturan di
  `products.pricing_tiers` {founderPrice, founderSlots, endsAt} (BUKAN lagi `landing_pages.extra.promo`; form promo LP
  di admin menyimpan ke produk). `founder_promo_state(produk)` menghitung; `product_pricing()` (anon boleh) dibaca App
  → `shopProducts` (p.price = yang ditagih, p.listPrice = normal, p.founder = {slots,left,...}) untuk SEMUA halaman
  pembeli; admin tetap memakai `products` asli. Berlaku untuk semua pembeli dari semua pintu (tanpa tanda LP). Slot =
  `sold` + Pending ≤24 jam berharga pendiri (item `founder:true`). Berakhir saat slot habis ATAU `endsAt` lewat (kosong
  = slot saja). Kupon TIDAK bisa digabung (validate_coupon menerima `p_product_ids`). Harga server > harga yang dikirim
  browser → error `GS001` → dialog "Harga pendiri sudah habis" di checkout, pembeli harus setuju dulu. Tampilan seragam:
  `FounderNote` ("Harga N Pembeli Pertama"; angka sisa slot sengaja disembunyikan dari pembeli, diminta Ferdi 27 Des 2026), `cartSummary` (Subtotal normal / "Diskon N Pembeli Pertama" / Total).
  Istilah untuk pembeli = "N Pembeli Pertama" (N = founderSlots), BUKAN "harga pendiri" (diganti 13 Nov 2026, migrasi
  20261113000001 untuk pesan kupon/GS001); nama internal di kode/DB tetap founder.
  Teks FAQ/ajakan di landing page yang menyebut Rp247.000 ditulis Ferdi sendiri — tidak ikut hilang otomatis.
  Constraint kupon: nilai >0, persen ≤100. Terjual/stok/`used`
  kupon ditambah sekali per pesanan lewat `order_count_stats` (kolom `orders.stats_counted`), dipanggil
  `admin_update_order_status` & `system_mark_order_paid` (migrasi 20261103000001, audit 3 Nov 2026).
- **Email otomatis** (`send-order-email`, Resend; templat `template.ts` = kerangka bersama `frameTop`/`frameBottom`,
  600 px, garis emas 12 px, HTML + teks polos; pratinjau `node --experimental-strip-types scripts/preview-order-email.mjs <folder>`;
  kata-kata disetujui Ferdi Nov 2026, jangan diubah tanpa izin): `created`, `proof_uploaded`, `paid`, `shipped`, dan
  `welcome` = "Selamat Datang" sekali per akun pelanggan baru (dibuat ≥5 Nov 2026), dipicu `useEffect` di App saat
  profil dimuat; sekali dijamin kolom `profiles.welcome_email_at` (diisi atomik oleh function). Email daftar/reset
  kata sandi = templat Supabase Auth (Dashboard), bukan dari repo.
- **Bayar manual**: foto besar dikecilkan di browser (`prepareProofImage`) → upload bukti ke bucket privat `payment-proofs` (`<uid>/<orderId>-<ts>.ext`,
  maks 5 MB) → RPC `attach_payment_proof` → email + Telegram admin → admin "Verifikasi"
  (RPC `admin_update_order_status`) → email "paid".
- **Saklar metode bayar**: tombol aktif/nonaktif di Admin › Pengaturan › Metode Pembayaran (`payment_methods.enabled`).
  Nonaktif = hilang dari checkout DAN ditolak `orders_before_insert`. Midtrans DIMATIKAN 12 Nov 2026 (masih sandbox);
  nyalakan lagi lewat tombol itu setelah Midtrans produksi aktif (isi Client Key produksi + env production dulu).
- **Akun review** (13 Nov 2026, peninjau Midtrans): tabel `review_accounts` (email; diatur di Admin › Pengaturan › Metode Pembayaran,
  kartu "Akun review") + `payment_methods.review_only` (centang "Tetap tampil untuk akun review" pada metode NONAKTIF) → metode itu
  hanya terlihat (RLS `is_review_account`) & diterima (`orders_before_insert`, `midtrans-create-transaction`) untuk akun review.
  `orders.is_review` (diisi trigger): tidak menambah terjual/stok/kupon, tidak memakan slot Pembeli Pertama, boleh beli ulang produk
  yang sama. Midtrans sandbox tidak masuk FerCash. Hapus email review setelah Midtrans produksi aktif.
- **Bayar Midtrans (Snap)**: `payment_methods.type='midtrans'` (Client Key + env di tabel;
  Server Key HANYA di secret). `midtrans-create-transaction` buat token dari data DB →
  popup → `midtrans-webhook` (verify_jwt=false; cek signature SHA512, cek ulang status ke API,
  nominal harus sama) → RPC `system_mark_order_paid` (khusus service_role) → email + Telegram.
- **Belajar**: `curriculum_videos` (RLS: hanya pembeli/admin; baris bab = `duration === "__section__"`).
  Progres di `video_progress` (pakai `video_id`, bukan urutan). Video terakhir dibuka disimpan di
  `localStorage gs-last-<uid>` (kartu "Lanjutkan Belajar"). Admin menyimpan kurikulum lewat RPC
  `admin_save_curriculum` (update di tempat — JANGAN ganti jadi hapus+insert, progres member hilang).
- **Halaman belajar** (`LearnPage`): urutan kolom kiri = judul/durasi → tombol ◀ + "Selesai & Lanjut"
  (di ATAS video, diminta Ferdi Okt 2026) → kartu selamat (bila semua selesai) → video →
  `VideoDescription` → `VideoTips` ("Petunjuk Latihan", kolom `curriculum_videos.tips` berisi HTML
  yang disaring `sanitizeTipsHtml` (DOMPurify, tag format sederhana saja, img hanya https); teks lama
  non-HTML diubah lewat `legacyTipsToHtml`; tampil di `.gs-rich`. Admin Mode Edit: `TipsEditor` di
  AdminDashboard.jsx (lazy) = editor seperti Word: tempel Word/Google Docs dirapikan `cleanPastedHtml`
  (daftar `mso-list` → ol/ul bertingkat, font/warna dibuang), gambar lewat tombol/tempel/seret →
  `uploadTipsImage` ke `product-images/lessons/`; kosong = tidak tampil ke member) →
  kartu "Berikutnya". `admin_save_curriculum` hanya mengubah `tips` bila item membawa kunci `tips`.
  Editor materi (Mode Edit, `LearnCurriculumEditor`): klik kartu bab = lipat/buka; klik kartu video =
  pilih (tampil di kiri) + buka detail (satu saja); tombol "+ Video" & "Hapus" di baris bawah kartu;
  video dalam bab menjorok + garis emas. Di PC
  panel ini `.gs-learn-side` (sticky, gulungan sendiri; HP ≤860 px biasa) dan kartu aktif
  (`data-active-video`) otomatis dibawa ke area terlihat. `SortableList` mendukung wadah bergulung
  (`findScrollParent`) dan menelan klik setelah tahan-geser.
- **SEO**: `index.html` punya JSON-LD `WebSite` + `EducationalOrganization` (alternateName
  "Gitarsakti", logo, alamat Blitar, sameAs YouTube) dan `<noscript>` berisi nama merek. Judul:
  "Gitar Sakti (Gitarsakti) — ...". Google Search Console (properti Domain) terverifikasi via TXT di
  Cloudflare (JANGAN dihapus); sitemap dikirim sebagai URL lengkap. DNS: Cloudflare (registrar Rumahweb).
- **Realtime**: channel `orders-sync` memuat ulang pesanan; materi dimuat ulang saat produk
  dimiliki berubah (`ownedKey`).
- Status produk: `published` | `draft` | `archived` (produk yang sudah dibeli tidak dihapus,
  diarsipkan) | `soon` (Segera Hadir + daftar tunggu `product_waitlist`).

- **FerTune Premium dijual di toko (Nov 2026, diputuskan Ferdi)**: produk digital dengan `products.fertune_days` (30/365; `fertuneDays` di klien) =
  paket SEKALI BAYAR (Midtrans/transfer tidak bisa langganan otomatis). Tidak pernah "dimiliki" (`fertuneIds` dikeluarkan dari `ownedIds`) dan
  boleh dibeli berulang (trigger `orders_before_insert` melewati cek "sudah memiliki" untuk produk ini; pesanan Pending tetap memblokir dobel).
  Pesanan lunas → `order_count_stats` memanggil `fertune_extend_grant` (masa Premium akun di `fertune_grants` ditambah N hari dari yang
  lebih akhir antara sekarang/masa berjalan) + mencatat `fertune_purchases` (source `web`). Langganan Google Play yang dibeli sambil masuk akun
  ikut ke akun lewat `fertune_play_grant` (dipanggil `fertune-play-verify`; satu langganan = satu akun, tabel `fertune_play_links`).
  Tampilan: `FertuneProductInfo` (kotak harga perkenalan + masa aktif di halaman produk), `FertuneStatusCard` (Produk Saya), `useFertuneGrant`.
  Tautan langsung produk: `?produk=<slug>` (dipakai tombol beli di FerTune web). Harga perkenalan Rp45.000/350.000 sampai 31 Mar 2027
  (`FERTUNE_PROMO_TEXT`, hilang sendiri sesudahnya; harga normal Rp99.000/999.000 — NAIKKAN harga produk & `old_price` saat itu).
  Mengubah `fertune_days`/produk FerTune: lewat SQL (form admin tidak punya isian ini). Email "paid" masih berbunyi "Kelas video sudah bisa
  diakses" juga untuk pesanan FerTune (kata-kata email belum diubah; butuh izin Ferdi).

- **Notifikasi pesanan admin (28 Des 2026, diminta Ferdi)**: angka di ikon profil header (`orderAlertCount` = bukti perlu dicek + perlu
  dikirim + pesanan belum dilihat) + jendela melayang `AdminOrderNotice` ("Pesanan baru dari ..."; beberapa pesanan digabung satu jendela).
  Diketuk → `openAdminOrders` (Pesanan, tab yang sesuai). "Sudah dilihat/ditutup" disimpan per perangkat di `localStorage gs-admin-pesanan`.
  Datanya dari `orders` (RLS: hanya admin melihat pesanan orang lain).

- **Live chat (2 Jan 2027, diminta Ferdi, meniru chat konseling di website-gereja)**: tombol melayang `src/LiveChat.jsx` (lazy; semua halaman
  kecuali admin) → RPC `live_chat_send`/`live_chat_fetch` (WAJIB masuk akun, diminta Ferdi; satu percakapan per akun, cek
  balasan tiap 4 dtk saat terbuka/30 dtk saat tertutup) → tabel `live_chat_threads`/`live_chat_messages` → trigger pg_net → Edge Function
  `live-chat` (verify_jwt=false, kunci di `live_chat_config`) → bot Telegram KHUSUS live chat, terpisah dari bot laporan pembelian
  @gitarsaktiadmin_bot (diminta Ferdi). Token bot ditempel Ferdi di Admin › Live Chat (`TelegramBotCard`) → disimpan di `live_chat_config`
  (tanpa policy, hanya service_role) → tekan Start lewat tautan berkode sekali pakai. Selama bot belum tersambung (`live_chat_ready()` = false)
  tombol chat tidak tampil di website. Ferdi menekan **Reply** pada pesannya → webhook → muncul di chat pengunjung (👍 = sampai).
  Admin: `src/AdminLiveChat.jsx` = tempat utama membalas saat chat banyak (Telegram cadangan saat Ferdi tidak bawa laptop), bergaya
  WhatsApp Web: daftar kiri + chat kanan; di HP chat layar penuh (portal) dan tombol Back HP kembali ke daftar. Balasan baru teks saja.

- **Meta Pixel** (aktif hanya bila `VITE_META_PIXEL_ID` diisi; `trackEvent(name, params, opts)`). AKTIF sejak 26 Okt 2026:
  "Pixel Gitar Sakti" ID `1242830257352137` (portofolio bisnis Meta "Gitar Sakti"), env Vercel production+preview,
  diuji lewat Uji Peristiwa (PageView/ViewContent masuk). Domain diverifikasi Meta lewat
  `<meta name="facebook-domain-verification">` di `index.html` (JANGAN dihapus). Event:
  PageView (awal di main.jsx + tiap ganti `view`), ViewContent (halaman produk & landing page),
  AddToCart, InitiateCheckout, CompleteRegistration (daftar), Purchase (dikirim dari browser pembeli
  saat pesanannya terlihat PAID; sekali per pesanan via `localStorage gs-px-purchase`, hanya pesanan
  ≤14 hari; `eventID: purchase-<orderId>` untuk dedup bila nanti ada Conversions API server).
- **Sumber pembeli** (`captureAttribution`/`readAttribution`, `localStorage gs-attrib`, 30 hari):
  UTM/fbclid/gclid (klik iklan baru menimpa) atau host perujuk (hanya bila belum ada catatan) →
  kolom `orders.attribution` (jsonb, maks 2000 byte) → tampil "Sumber" di detail pesanan admin.

## Supabase (`addtajuxfoxcaezmkice`, region ap-southeast-1) — DATA PELANGGAN ASLI

Tabel `public` (semua RLS aktif): `profiles`, `products`, `curriculum_videos`, `orders`, `coupons`,
`testimonials`, `bank_info`, `site_content` (JSON konten situs, id=1), `custom_pages`,
`site_visits`, `landing_pages` (`extra` jsonb = teks edit-inline), `video_progress`,
`payment_methods`, `product_waitlist`, `fertune_scores`/`fertune_feedback`/`fertune_purchases`/`fertune_grants`
(milik FerTune; `fertune_grants` = Premium FerTune lewat akun per email, mis. akun uji peninjau Google).

RPC: `validate_coupon`, `attach_payment_proof`, `cancel_my_order`, `admin_update_order_status`,
`admin_update_fulfillment`, `admin_save_curriculum`, `admin_reorder_products`,
`admin_reorder_payment_methods`, `increment_lp_visit/click`, `is_admin`,
`system_mark_order_paid`/`system_fail_order` (service_role), `submit_fertune_feedback`.
Fungsi `admin_*` memeriksa admin di dalamnya (peringatan advisor "SECURITY DEFINER bisa
dipanggil" untuk fungsi ini memang disengaja).

Edge Functions (`supabase/functions/`): `send-order-email` (Resend), `notify-telegram`,
`youtube-import` (+`lib.ts`), `midtrans-create-transaction`, `midtrans-webhook`, `delete-account`,
`live-chat` (jembatan chat website ↔ Telegram),
`fertune-play-verify` (verify_jwt=false; cek token langganan Premium FerTune ke Google Play Developer API, acknowledge,
catat ke `fertune_purchases` per nomor pesanan; dipanggil aplikasi FerTune, Nov 2026).
Secrets: `SITE_URL`, `RESEND_API_KEY`, `FROM_EMAIL`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`,
`YOUTUBE_API_KEY`, `MIDTRANS_SERVER_KEY_SANDBOX`, `MIDTRANS_SERVER_KEY_PRODUCTION`,
`GOOGLE_PLAY_SERVICE_ACCOUNT` (isi JSON kunci akun layanan Google Cloud untuk FerTune; SUDAH diisi 10 Nov 2026, diuji tersambung).
Deploy function lewat MCP Supabase / CLI setelah diubah di repo (repo dan versi live bisa beda).

Migrasi: `supabase/migrations/`. Catatan: skema dasar (tabel & policy awal) TIDAK ada di repo;
migrasi `fertune_scores` ada di DB tapi tidak di repo; `product_status_soon` & `product_waitlist`
diterapkan lewat SQL langsung (tidak tercatat di daftar migrasi DB, tapi isinya sudah aktif).
Untuk perubahan DB baru: tulis file migrasi di repo DAN terapkan dengan `apply_migration`.

## Aturan agar tidak merusak

1. Jangan pernah menaruh service role key / Server Key Midtrans / token bot di kode atau repo.
2. Harga, kupon, status bayar selalu divalidasi di DB/Edge Function, bukan di browser.
3. Jangan hapus+buat ulang `curriculum_videos` (progres member terikat `video_id`).
4. Hati-hati dengan data asli (orders/profiles). Uji query baca dulu; perubahan data minta izin Ferdi.
5. Jangan sentuh hal FerTune kecuali diminta (lihat "Pembagian tugas").
6. Teks klaim/testimoni harus asli (dulu ada data fiktif yang sudah dihapus — jangan dikembalikan).

## Sisa pekerjaan yang diketahui (Okt 2026)

- Edge Function uji `yt-probe` dan `yt-temp-sos` masih aktif di Supabase → sebaiknya dihapus
  (tidak ada di repo). Keduanya sudah berupa stub (jawab 410), jadi tidak berbahaya; hapus lewat
  Dashboard (tools MCP tidak punya aksi hapus function).
- Supabase Auth: "Leaked password protection" masih mati (advisor; butuh paket Pro).
- Supabase Auth: minimal panjang kata sandi di server masih bawaan (6); samakan ke 8 di
  Authentication → Policies/Password bila ingin ditegakkan juga dari FerTune.
- MCP Supabase `apply_migration`/`execute_sql` yang berisi `delete` butuh persetujuan pengguna dan
  time out (60 dtk) bila tidak disetujui — berikan SQL-nya ke Ferdi untuk dijalankan di SQL Editor.
- Uji komponen di luar App (halaman uji Vite sementara): gaya global ada di blok `<style>` App —
  tanpa `.gs-ripple{position:absolute;pointer-events:none}` riak tombol menutupi tombol.
- Meta: Conversions API (server) belum ada — butuh access token dari Ferdi.
- Akses MCP Vercel: jangan isi `teamId` di `list_deployments` (akun pribadi; 403). Log runtime
  Vercel (`get_runtime_errors`) ditolak 403 — tidak penting karena tidak ada serverless di Vercel.
- Detail lain: `ROADMAP-LAUNCH.md` dan `LAPORAN-AUDIT.md`.

## Masuk dengan Google (Nov 2026)

Tombol resmi Google (Google Identity Services) + `supabase.auth.signInWithIdToken` (komponen `GoogleSignInButton`), supaya layar pilih akun Google menulis "gitarsakti.com", bukan alamat Supabase. OAuth client: `493955072584-6oiv...` (proyek Google Cloud **FerTune**, akun ferdiancrestianto@gmail.com); Authorized JavaScript origins: gitarsakti.com, www.gitarsakti.com, fertune.gitarsakti.com. Kalau skrip Google gagal → tombol lama `signInWithOAuth`. `use_fedcm_for_button` harus tetap `false` (2 Jan 2027): di mode penyamaran FedCM gagal diam-diam dan pilihan akun tidak muncul. Hanya SATU tombol Google yang tampil (Ferdi bingung melihat dua, 2 Jan 2027); jendelanya menampilkan semua akun di HP, juga saat tombolnya bertuliskan "Lanjutkan sebagai ...". Cadangan "Pilihan akun Google tidak muncul? Ketuk di sini" (`signInWithOAuth` + `prompt=select_account`, menampilkan alamat supabase.co) hanya muncul kalau jendela Google tidak terbuka dalam 3 detik atau tombol sudah ditekan dua kali.
