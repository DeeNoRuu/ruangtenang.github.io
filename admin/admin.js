(function () {
  "use strict";

  /* Konfigurasi layanan aplikasi: seluruh komunikasi data melewati API PHP lokal. */
  const SUPABASE_CONFIG = window.RUANGTENANG_API || {};

  const ADMIN_DASHBOARD_RPC = "rt_web_admin_dashboard_v1";
  const ADMIN_BOOKING_REVIEW_RPC = "rt_web_admin_check_booking_v1";
  const ADMIN_CONFIRM_BOOKING_RPC = "rt_web_admin_confirm_booking_v1";
  const ADMIN_INVITE_DOCTOR_FUNCTION = "admin-invite-doctor";
  const ADMIN_UPDATE_ZOOM_RPC = "rt_web_admin_update_zoom_link_v1";

  const $ = (id) => document.getElementById(id);
  const loginView = $("login-view");
  const appView = $("app-view");
  const loginForm = $("login-form");
  const loginEmail = $("login-email");
  const loginPassword = $("login-password");
  const loginError = $("login-error");
  const loginSubmit = $("login-submit");
  const workspace = $("workspace");
  const dialog = $("app-dialog");
  const dialogTitle = $("dialog-title");
  const dialogEyebrow = $("dialog-eyebrow");
  const dialogContent = $("dialog-content");
  const toast = $("toast");
  const sidebar = $("sidebar");
  const navOverlay = $("nav-overlay");
  const adminLoadingScreen = $("admin-loading-screen");
  const adminLoadingTitle = $("admin-loading-title");
  const adminLoadingCopy = $("admin-loading-copy");
  const adminLoadingRetry = $("admin-loading-retry");
  let adminLoadingTimer = null;

  function showAdminLoading(title, message) {
    if (!adminLoadingScreen) return;
    adminLoadingScreen.hidden = false;
    adminLoadingScreen.classList.remove("has-error");
    if (adminLoadingTitle) adminLoadingTitle.textContent = title || "Menyiapkan portal admin";
    if (adminLoadingCopy) adminLoadingCopy.textContent = message || "Mohon tunggu sebentar. Kami sedang menyiapkan data layanan.";
    if (adminLoadingRetry) adminLoadingRetry.hidden = true;
    clearTimeout(adminLoadingTimer);
    adminLoadingTimer = window.setTimeout(() => {
      if (!adminLoadingScreen.hidden) {
        adminLoadingScreen.classList.add("has-error");
        if (adminLoadingTitle) adminLoadingTitle.textContent = "Proses membutuhkan waktu lebih lama";
        if (adminLoadingCopy) adminLoadingCopy.textContent = "Silakan periksa koneksi internet, lalu muat ulang halaman untuk mencoba kembali.";
        if (adminLoadingRetry) adminLoadingRetry.hidden = false;
      }
    }, 22000);
  }

  function hideAdminLoading() {
    clearTimeout(adminLoadingTimer);
    adminLoadingTimer = null;
    if (adminLoadingScreen) adminLoadingScreen.hidden = true;
  }

  if (adminLoadingRetry) {
    adminLoadingRetry.addEventListener("click", () => window.location.reload());
  }
  // Tampilkan layar pemuatan saat portal memeriksa apakah sesi admin masih aktif.
  showAdminLoading("Menyiapkan portal admin", "Mohon tunggu sebentar. Kami sedang memeriksa akses administrator.");

  const pageLabels = {
    dashboard: "Dashboard",
    jadwal: "Jadwal konsultasi",
    dokter: "Dokter & Psikolog",
    customer: "Data customer",
    laporan: "Laporan",
    pengaturan: "Pengaturan"
  };

  const topics = {
    cemas: "Cemas dan sulit tenang",
    stres: "Stres kerja atau kuliah",
    keluarga: "Hubungan dan keluarga",
    sedih: "Perasaan sedih berkepanjangan",
    anak: "Konseling anak dan remaja",
    adiksi: "Kecanduan dan pemulihan",
    fisik: "Keluhan fisik terkait stres",
    tidur: "Gangguan tidur dan keluhan saraf",
    perinatal: "Kesehatan mental perinatal",
    lainnya: "Ingin ngobrol dulu"
  };
  // Pilihan spesialisasi mengikuti profil konsultan yang ditampilkan di website Customer.
  const specialtiesByRole = {
    psikolog: [
      "Psikolog Klinis Dewasa",
      "Psikolog Klinis Anak dan Remaja",
      "Psikolog Keluarga dan Pasangan"
    ],
    dokter: [
      "Dokter Spesialis Kedokteran Jiwa",
      "Psikiater Anak dan Remaja",
      "Psikiater Adiksi dan Kecanduan",
      "Psikiater Psikosomatik",
      "Dokter Spesialis Saraf",
      "Psikiater Perempuan dan Perinatal"
    ]
  };
  const packages = {
    tunggal: "Sesi tunggal",
    empat_sesi: "Paket 4 sesi",
    pasangan: "Konseling pasangan"
  };
  const methods = { video: "Video call", telepon: "Telepon", chat: "Chat" };
  const statusLabels = {
    menunggu: "Menunggu",
    terkonfirmasi: "Terkonfirmasi",
    selesai: "Selesai",
    dibatalkan: "Dibatalkan",
    belum_diketahui: "Belum tersedia"
  };
  const paidPaymentStatuses = new Set(["lunas", "paid", "settled", "success", "succeeded", "terbayar", "berhasil"]);
  const paymentStatusLabels = {
    lunas: "Lunas", paid: "Lunas", settled: "Lunas", success: "Lunas", succeeded: "Lunas", terbayar: "Lunas", berhasil: "Lunas",
    menunggu: "Menunggu", pending: "Menunggu", unpaid: "Belum dibayar", belum_bayar: "Belum dibayar",
    gagal: "Gagal", failed: "Gagal", expired: "Kedaluwarsa", refunded: "Dikembalikan",
    belum_diketahui: "Belum tersedia"
  };

  const wibDate = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit"
  });
  const longDate = new Intl.DateTimeFormat("id-ID", {
    timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric"
  });
  const shortDate = new Intl.DateTimeFormat("id-ID", {
    timeZone: "UTC", day: "numeric", month: "short"
  });
  const shortWeekday = new Intl.DateTimeFormat("id-ID", {
    timeZone: "UTC", weekday: "short"
  });
  const monthYear = new Intl.DateTimeFormat("id-ID", {
    timeZone: "UTC", month: "long", year: "numeric"
  });

  let supabaseClient = null;
  let currentUser = null;
  let activePage = "dashboard";
  let bookings = [];
  let doctors = [];
  let customers = [];
  let toastTimer = null;
  let currentSearch = "";

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[char]);
  }

  function icon(name, extra = "") {
    return `<svg class="icon ${extra}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
  }

  function today() { return wibDate.format(new Date()); }
  function dateObj(date) { return new Date(`${date}T00:00:00Z`); }
  function shiftDate(date, days) {
    const d = dateObj(date);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  }
  function displayDate(date, formatter = longDate) {
    if (!date) return "Belum tersedia";
    return formatter.format(dateObj(date));
  }
  function displayTime(time) { return String(time || "").slice(0, 5).replace(":", "."); }
  function initials(name) {
    return String(name || "-").trim().split(/\s+/).filter(Boolean).slice(0, 2)
      .map((part) => Array.from(part)[0].toUpperCase()).join("") || "RT";
  }
  function topicLabel(value) { return topics[value] || value || "Belum tersedia"; }
  function specialtyOptions(role, selected = "") {
    const options = specialtiesByRole[role] || [];
    return `<option value="">Pilih spesialisasi</option>${options.map((item) => `<option value="${escapeHtml(item)}"${item === selected ? " selected" : ""}>${escapeHtml(item)}</option>`).join("")}`;
  }

  function packageLabel(value) { return packages[value] || value || "Belum tersedia"; }
  function methodLabel(value) { return methods[value] || value || "Belum tersedia"; }
  function statusPill(status) {
    const key = statusLabels[status] ? status : "belum_diketahui";
    return `<span class="status status--${key}">${statusLabels[key]}</span>`;
  }
  function normalisePaymentStatus(status) {
    return String(status || "belum_diketahui").trim().toLowerCase().replace(/[ -]+/g, "_");
  }
  function paymentIsValid(status) {
    return paidPaymentStatuses.has(normalisePaymentStatus(status));
  }
  function paymentStatusPill(status) {
    const key = normalisePaymentStatus(status);
    const label = paymentStatusLabels[key] || (key === "belum_diketahui" ? "Belum tersedia" : String(status));
    const variant = paymentIsValid(key) ? "done" : (["gagal", "failed", "expired"].includes(key) ? "cancel" : "waiting");
    return `<span class="status status--${variant}">${escapeHtml(label)}</span>`;
  }
  function formatCurrency(value) {
    if (value === null || value === undefined || value === "") return "Belum tersedia";
    const amount = Number(value);
    return Number.isFinite(amount) ? new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(amount) : escapeHtml(value);
  }
  function isZoomUrl(value) {
    if (!value) return true;
    try {
      const parsed = new URL(value);
      return parsed.protocol === "https:" && (parsed.hostname === "zoom.us" || parsed.hostname.endsWith(".zoom.us"));
    } catch (_) { return false; }
  }
  function timeToMinutes(value) {
    const match = String(value || "").match(/^(\d{1,2}):(\d{2})/);
    return match ? Number(match[1]) * 60 + Number(match[2]) : null;
  }
  function showToast(message, error = false) {
    toast.textContent = message;
    toast.classList.toggle("error", error);
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 3200);
  }
  function setLoginError(message) {
    loginError.textContent = message;
    loginError.hidden = !message;
  }
  function setBusy(button, busy, label) {
    button.disabled = busy;
    if (busy) {
      button.dataset.originalText = button.innerHTML;
      button.textContent = label || "Memproses...";
    } else if (button.dataset.originalText) {
      button.innerHTML = button.dataset.originalText;
      delete button.dataset.originalText;
    }
  }


  function normaliseBooking(row) {
    return {
      kode: row.kode || row.booking_id || row.id || "-",
      tanggal: String(row.tanggal || row.date || "").slice(0, 10),
      jam_mulai: String(row.jam_mulai || row.start_time || "").slice(0, 5),
      jam_selesai: String(row.jam_selesai || row.end_time || "").slice(0, 5),
      konsultan_id: row.konsultan_id || row.doctor_id || "",
      dokter_nama: row.dokter_nama || row.nama_konsultan || row.doctor_name || "Konsultan",
      dokter_peran: row.dokter_peran || row.peran || row.role || "psikolog",
      nama_panggilan: row.nama_panggilan || row.nama_customer || row.customer_name || "Customer",
      customer_telepon: row.customer_telepon || row.no_telepon || row.telepon || row.phone || "",
      topik: row.topik || row.topic || "",
      paket_id: row.paket_id || row.paket || "",
      metode: row.metode || row.method || "",
      status: ({ pending: "menunggu", waiting: "menunggu", confirmed: "terkonfirmasi", completed: "selesai", cancelled: "dibatalkan", canceled: "dibatalkan" })[String(row.status || "").toLowerCase()] || String(row.status || "belum_diketahui").toLowerCase(),
      link_zoom: row.link_zoom || row.zoom_url || row.zoom_link || "",
      payment_status: row.payment_status || row.status_pembayaran || row.payment_state || "belum_diketahui",
      payment_amount: row.payment_amount ?? row.jumlah_pembayaran ?? row.amount ?? null,
      payment_paid_at: row.payment_paid_at || row.paid_at || row.tanggal_pembayaran || null,
      payment_reference: row.payment_reference || row.transaction_ref || row.id_transaksi || "",
      sessions: Array.isArray(row.sessions) ? row.sessions : []
    };
  }

  function normaliseDoctor(row) {
    return {
      id: row.konsultan_id || row.id || row.doctor_id || "",
      nama: row.nama || row.nama_konsultan || row.name || "Konsultan",
      peran: row.peran || row.role || "psikolog",
      spesialisasi: row.spesialisasi || row.specialty || "Belum diisi",
      email: row.email || "",
      aktif: row.aktif !== false && row.active !== false
    };
  }

  function normaliseCustomer(row) {
    return {
      nama: row.nama || row.nama_panggilan || row.name || "Customer",
      telepon: row.telepon || row.no_telepon || row.phone || "",
      email: row.email || ""
    };
  }

  function setIdentity(name, email) {
    const displayName = name || "Administrator";
    $("sidebar-admin-name").textContent = displayName;
    $("topbar-admin-name").textContent = displayName;
    $("sidebar-admin-email").textContent = email || "Admin RuangTenang";
  }

  function enterApp({ user = null } = {}) {
    showAdminLoading("Menyiapkan ruang admin", "Memuat jadwal konsultasi, data konsultan, dan informasi customer.");
    currentUser = user;
    loginView.hidden = true;
    appView.hidden = false;
    const email = user?.email || "";
    const name = user?.user_metadata?.full_name || user?.user_metadata?.name || "Administrator";
    setIdentity(name, email);
    $("topbar-date").textContent = displayDate(today(), new Intl.DateTimeFormat("id-ID", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" }));
    loadAdminData().then(() => {
      renderPage("dashboard");
      hideAdminLoading();
    }).catch(() => {
      renderPage("dashboard");
      hideAdminLoading();
      showToast("Data layanan belum berhasil dimuat. Silakan coba kembali.", true);
    });
  }

  async function leaveApp() {
    if (supabaseClient) {
      const {error} = await supabaseClient.auth.signOut({scope: "local"});
      if (error) { showToast("Belum berhasil keluar. Periksa koneksi dan coba lagi.", true); return; }
    }
    showLogin();
  }

  function showLogin() {
    hideAdminLoading();
    currentUser = null;
    activePage = "dashboard";
    bookings = [];
    doctors = [];
    customers = [];
    appView.hidden = true;
    loginView.hidden = false;
    loginForm.reset();
    setLoginError("");
    closeSidebar();
  }

  function hasAdminRole(user) {
    const metadata = user?.app_metadata || {};
    const roles = Array.isArray(metadata.roles) ? metadata.roles : [];
    return metadata.role === "admin" || metadata.is_admin === true || roles.includes("admin");
  }

  async function getSupabaseClient() {
    if (supabaseClient) return supabaseClient;
    if (!window.supabase?.createClient) throw new Error("Layanan belum siap. Periksa koneksi internet dan coba kembali.");
    const apiBase = SUPABASE_CONFIG.baseUrl;
    if (!apiBase) {
      throw new Error("Layanan belum dapat disiapkan. Silakan hubungi pengelola utama.");
    }
    supabaseClient = window.supabase.createClient(apiBase, null, {
      auth: { storageKey: "ruangtenang-admin-session", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
    supabaseClient.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || (currentUser && session && (session.user.id !== currentUser.id || !hasAdminRole(session.user)))) {
        showLogin();
      }
    });
    return supabaseClient;
  }

  async function loadAdminData() {
    try {
      const client = await getSupabaseClient();
      const { data, error } = await client.rpc(ADMIN_DASHBOARD_RPC);
      if (error) throw error;
      const payload = data || {};
      bookings = Array.isArray(payload.booking) ? payload.booking.map(normaliseBooking)
        : Array.isArray(payload.bookings) ? payload.bookings.map(normaliseBooking) : [];
      doctors = Array.isArray(payload.dokter) ? payload.dokter.map(normaliseDoctor)
        : Array.isArray(payload.doctors) ? payload.doctors.map(normaliseDoctor)
        : Array.isArray(payload.konsultan) ? payload.konsultan.map(normaliseDoctor) : [];
      customers = Array.isArray(payload.customer) ? payload.customer.map(normaliseCustomer)
        : Array.isArray(payload.customers) ? payload.customers.map(normaliseCustomer) : [];
      if (!customers.length && bookings.length) {
        const seen = new Map();
        bookings.forEach((booking) => {
          const key = `${booking.nama_panggilan}|${booking.customer_telepon}`;
          if (!seen.has(key)) seen.set(key, { nama: booking.nama_panggilan, telepon: booking.customer_telepon });
        });
        customers = [...seen.values()];
      }
      if (!doctors.length && bookings.length) {
        const seen = new Map();
        bookings.forEach((booking) => {
          if (!seen.has(booking.konsultan_id)) seen.set(booking.konsultan_id, {
            id: booking.konsultan_id, nama: booking.dokter_nama, peran: booking.dokter_peran, spesialisasi: "", aktif: true
          });
        });
        doctors = [...seen.values()];
      }
      return true;
    } catch (error) {
      bookings = [];
      doctors = [];
      customers = [];
      showToast("Data belum dapat dimuat. Silakan muat ulang halaman atau coba kembali.", true);
      return false;
    }
  }

  function pageHeading(title, description, actions = "") {
    return `<header class="page-heading"><div><h1 tabindex="-1">${title}</h1><p>${description}</p></div>${actions ? `<div class="page-heading-actions">${actions}</div>` : ""}</header>`;
  }
  function noticeBanner() {
    return !bookings.length && !doctors.length
      ? `<div class="notice-banner">${icon("info")}<span>Login admin berhasil, tetapi data belum dapat ditampilkan. Silakan coba muat ulang halaman atau hubungi pengelola utama.</span></div>`
      : "";
  }
  function countStatus(status) { return bookings.filter((item) => item.status === status).length; }
  function countToday() { return bookings.filter((item) => item.tanggal === today()).length; }
  function nextBookings() {
    return bookings.filter((item) => item.tanggal >= today() && item.status !== "dibatalkan")
      .sort((a, b) => `${a.tanggal} ${a.jam_mulai}`.localeCompare(`${b.tanggal} ${b.jam_mulai}`)).slice(0, 5);
  }
  function chartCounts(days = 7) {
    return Array.from({ length: days }, (_, index) => {
      const date = shiftDate(today(), index - (days - 1));
      return { date, label: shortWeekday.format(dateObj(date)), count: bookings.filter((b) => b.tanggal === date).length };
    });
  }
  function renderChart(days = 7) {
    const rows = chartCounts(days);
    const max = Math.max(1, ...rows.map((row) => row.count));
    return `<div class="chart-area" role="img" aria-label="Grafik jumlah jadwal konsultasi per tanggal">${rows.map((row) => {
      const height = row.count ? Math.max(7, (row.count / max) * 100) : 3;
      return `<div class="chart-column"><span class="chart-value">${row.count}</span><div class="chart-bar-wrap"><div class="chart-bar" style="height:${height}%"></div></div><span class="chart-label">${row.label}<br>${dateObj(row.date).getUTCDate()}</span></div>`;
    }).join("")}</div><div class="chart-summary"><div><strong>${rows.reduce((sum, row) => sum + row.count, 0)}</strong><br><span>Konsultasi dalam ${days} hari terakhir</span></div><span>Per tanggal · WIB</span></div>`;
  }
  function renderStatusBreakdown() {
    const total = bookings.length || 1;
    const items = [
      ["Terkonfirmasi", "terkonfirmasi", ""],
      ["Menunggu", "menunggu", "waiting"],
      ["Selesai", "selesai", "done"],
      ["Dibatalkan", "dibatalkan", "cancel"]
    ];
    return `<div class="status-breakdown">${items.map(([label, key, css]) => {
      const count = countStatus(key);
      const percent = Math.round((count / total) * 100);
      return `<div class="status-row"><div class="status-row-top"><span>${label}</span><strong>${count} <small>(${percent}%)</small></strong></div><div class="progress-track"><div class="progress-fill ${css}" style="width:${percent}%"></div></div></div>`;
    }).join("")}</div>`;
  }

  function renderCompactSchedule(list) {
    if (!list.length) return `<div class="empty-state">${icon("calendar")}<strong>Belum ada jadwal</strong><p>Jadwal konsultasi mendatang akan muncul di sini.</p></div>`;
    return `<div class="agenda-list">${list.map((booking) => `<div class="agenda-item"><div class="agenda-time">${displayTime(booking.jam_mulai)}<small class="cell-sub">WIB</small></div><div class="agenda-detail"><strong>${escapeHtml(booking.dokter_nama)} · ${escapeHtml(booking.nama_panggilan)}</strong><small>${displayDate(booking.tanggal, shortDate)} · ${escapeHtml(topicLabel(booking.topik))}</small></div>${statusPill(booking.status)}</div>`).join("")}</div>`;
  }

  function renderDashboard() {
    const totalCustomers = customers.length;
    const totalDoctors = doctors.filter((doctor) => doctor.aktif).length;
    const actions = `<button class="button button-outline" data-action="go" data-page="jadwal">Lihat semua jadwal ${icon("arrow")}</button>`;
    return `${noticeBanner()}${pageHeading("Dashboard", "Pantau aktivitas konsultasi dan layanan RuangTenang.", actions)}
      <section class="stats-grid">
        <article class="stat-card"><div class="stat-top"><span class="stat-label">Total customer</span><span class="stat-icon">${icon("users")}</span></div><strong class="stat-value">${totalCustomers}</strong><small class="stat-foot">Customer teridentifikasi dari data booking</small></article>
        <article class="stat-card"><div class="stat-top"><span class="stat-label">Dokter & psikolog aktif</span><span class="stat-icon green">${icon("stethoscope")}</span></div><strong class="stat-value">${totalDoctors}</strong><small class="stat-foot">Dari ${doctors.length} data konsultan</small></article>
        <article class="stat-card"><div class="stat-top"><span class="stat-label">Total konsultasi</span><span class="stat-icon blue">${icon("calendar-check")}</span></div><strong class="stat-value">${bookings.length}</strong><small class="stat-foot">Seluruh jadwal yang tersedia</small></article>
        <article class="stat-card"><div class="stat-top"><span class="stat-label">Jadwal hari ini</span><span class="stat-icon sun">${icon("clock")}</span></div><strong class="stat-value">${countToday()}</strong><small class="stat-foot">Berdasarkan tanggal WIB</small></article>
      </section>
      <section class="dashboard-grid">
        <article class="card"><div class="card-heading"><div><h2>Statistik jadwal konsultasi</h2><p>Jumlah booking per tanggal dalam 7 hari terakhir</p></div><span class="chart-legend"><i class="legend-dot"></i> Konsultasi</span></div>${renderChart(7)}</article>
        <article class="card"><div class="card-heading"><div><h2>Status konsultasi</h2><p>Distribusi seluruh jadwal</p></div></div>${renderStatusBreakdown()}</article>
      </section>
      <section class="dashboard-lower">
        <article class="card"><div class="card-heading"><div><h2>Jadwal konsultasi mendatang</h2><p>Lima jadwal terdekat yang tidak dibatalkan</p></div><button class="text-button" data-action="go" data-page="jadwal">Lihat semua ${icon("arrow")}</button></div>${renderCompactSchedule(nextBookings())}</article>
        <article class="card"><div class="card-heading"><div><h2>Akses cepat</h2><p>Kelola layanan dari satu tempat</p></div></div><div class="quick-list">
          <button class="quick-item quick-action" data-action="go" data-page="dokter"><span class="quick-icon">${icon("stethoscope")}</span><span><strong>Kelola dokter & psikolog</strong><small>Tambah atau tinjau profil konsultan</small></span></button>
          <button class="quick-item quick-action" data-action="go" data-page="jadwal"><span class="quick-icon">${icon("calendar")}</span><span><strong>Kelola jadwal konsultasi</strong><small>Periksa booking dan tautan Zoom</small></span></button>
          <button class="quick-item quick-action" data-action="go" data-page="laporan"><span class="quick-icon">${icon("chart")}</span><span><strong>Lihat laporan</strong><small>Ringkasan statistik layanan</small></span></button>
        </div></article>
      </section>`;
  }

  function bookingMatches(booking, query) {
    const text = [booking.kode, booking.nama_panggilan, booking.dokter_nama, booking.customer_telepon, topicLabel(booking.topik)].join(" ").toLowerCase();
    return text.includes(query.toLowerCase());
  }
  function renderBookingTable(list) {
    if (!list.length) return `<div class="empty-state">${icon("calendar")}<strong>Jadwal tidak ditemukan</strong><p>Coba ubah kata kunci atau filter yang digunakan.</p></div>`;
    return `<div class="table-wrap"><table class="data-table"><thead><tr><th>Kode booking</th><th>Tanggal & waktu</th><th>Dokter / psikolog</th><th>Customer</th><th>Topik & metode</th><th>Pembayaran</th><th>Status booking</th><th>Zoom</th><th></th></tr></thead><tbody>${list.map((booking) => `<tr>
      <td><strong class="cell-main">${escapeHtml(booking.kode)}</strong></td>
      <td><strong class="cell-main">${displayDate(booking.tanggal, shortDate)}</strong><small class="cell-sub">${displayTime(booking.jam_mulai)}–${displayTime(booking.jam_selesai)} WIB</small></td>
      <td><strong class="cell-main">${escapeHtml(booking.dokter_nama)}</strong><small class="cell-sub">${escapeHtml(booking.dokter_peran === "dokter" ? "Dokter" : "Psikolog")}</small></td>
      <td><strong class="cell-main">${escapeHtml(booking.nama_panggilan)}</strong><small class="cell-sub">${escapeHtml(booking.customer_telepon || "No. telepon tidak tersedia")}</small></td>
      <td><strong class="cell-main">${escapeHtml(topicLabel(booking.topik))}</strong><small class="cell-sub">${escapeHtml(methodLabel(booking.metode))} · ${escapeHtml(packageLabel(booking.paket_id))}</small></td>
      <td>${paymentStatusPill(booking.payment_status)}</td>
      <td>${statusPill(booking.status)}</td>
      <td>${booking.link_zoom && isZoomUrl(booking.link_zoom) ? `<a class="zoom-link" href="${escapeHtml(booking.link_zoom)}" target="_blank" rel="noopener">${icon("video")} Buka Zoom</a>` : `<span class="zoom-missing">${booking.link_zoom ? "Tautan tidak valid" : "Belum diisi"}</span>`}</td>
      <td class="table-action"><button class="icon-button" data-action="booking-detail" data-id="${escapeHtml(booking.kode)}" aria-label="Detail booking">${icon("chevron")}</button></td>
    </tr>`).join("")}</tbody></table></div>`;
  }

  function renderSchedules() {
    const filtered = bookings.filter((booking) => {
      const query = currentSearch.trim();
      const status = $("schedule-status")?.value || "";
      const date = $("schedule-date")?.value || "";
      return (!query || bookingMatches(booking, query)) && (!status || booking.status === status) && (!date || booking.tanggal === date);
    }).sort((a, b) => `${a.tanggal} ${a.jam_mulai}`.localeCompare(`${b.tanggal} ${b.jam_mulai}`));
    const actions = `<button class="button button-outline" data-action="export-bookings">${icon("download")} Ekspor CSV</button>`;
    return `${noticeBanner()}${pageHeading("Jadwal konsultasi", "Periksa pembayaran, ketersediaan jadwal, konfirmasi booking, dan tautan Zoom.", actions)}
      <section class="card"><div class="table-toolbar"><div class="toolbar-left"><label class="search-box">${icon("search")}<input id="schedule-search" type="search" placeholder="Cari dokter, customer, kode booking..." value="${escapeHtml(currentSearch)}"></label></div><div class="toolbar-right"><select id="schedule-status" class="filter-select" aria-label="Filter status"><option value="">Semua status</option><option value="menunggu">Menunggu</option><option value="terkonfirmasi">Terkonfirmasi</option><option value="selesai">Selesai</option><option value="dibatalkan">Dibatalkan</option></select><input id="schedule-date" class="filter-select" type="date" aria-label="Filter tanggal"><button class="button button-outline" id="clear-schedule-filter" type="button">${icon("filter")} Reset</button></div></div><div id="booking-table-content">${renderBookingTable(filtered)}</div></section>`;
  }

  function renderDoctorCards(list) {
    if (!list.length) return `<div class="card empty-state">${icon("stethoscope")}<strong>Belum ada data dokter</strong><p>Tambahkan dokter atau psikolog untuk mulai mengelola konsultan.</p></div>`;
    return `<div class="people-grid">${list.map((doctor) => {
      const count = bookings.filter((booking) => booking.konsultan_id === doctor.id || booking.dokter_nama === doctor.nama).length;
      return `<article class="person-card"><div class="person-card-top"><span class="avatar">${escapeHtml(initials(doctor.nama))}</span>${doctor.aktif ? `<span class="status status--aktif">Aktif</span>` : `<span class="status status--nonaktif">Nonaktif</span>`}</div><h3>${escapeHtml(doctor.nama)}</h3><p class="person-role">${doctor.peran === "dokter" ? "Dokter" : "Psikolog"}</p><p class="person-specialty">${escapeHtml(doctor.spesialisasi || "Spesialisasi belum diisi")}</p><div class="person-card-bottom"><span>${escapeHtml(doctor.id || "ID belum tersedia")}</span><span><strong>${count}</strong> konsultasi</span></div></article>`;
    }).join("")}</div>`;
  }
  function renderDoctors() {
    const query = currentSearch.toLowerCase().trim();
    const list = doctors.filter((doctor) => [doctor.nama, doctor.id, doctor.peran, doctor.spesialisasi, doctor.email].join(" ").toLowerCase().includes(query));
    const actions = `<button class="button button-teal" data-action="add-doctor">${icon("plus")} Tambah dokter</button>`;
    return `${noticeBanner()}${pageHeading("Dokter & Psikolog", "Kelola profil konsultan, spesialisasi, dan status akun yang terhubung dengan portal konsultan.", actions)}
      <section class="card"><div class="table-toolbar"><div><strong class="cell-main">${doctors.length} konsultan terdaftar</strong><small class="cell-sub">${doctors.filter((d) => d.aktif).length} akun aktif</small></div><div class="toolbar-right"><label class="search-box">${icon("search")}<input id="people-search" type="search" placeholder="Cari nama atau spesialisasi..." value="${escapeHtml(currentSearch)}"></label></div></div><div id="doctor-cards">${renderDoctorCards(list)}</div></section>
      <div class="notice-banner" style="margin-top:16px">${icon("info")}<span>Akun konsultan akan disiapkan secara aman oleh pengelola. Admin tidak perlu memasukkan atau menyimpan kata sandi konsultan di halaman ini.</span></div>`;
  }

  function deriveCustomers() {
    const map = new Map();
    const orderedBookings = bookings.slice().sort((a, b) => `${a.tanggal} ${a.jam_mulai}`.localeCompare(`${b.tanggal} ${b.jam_mulai}`));
    orderedBookings.forEach((booking) => {
      const key = `${booking.nama_panggilan}|${booking.customer_telepon}`;
      if (!map.has(key)) map.set(key, { nama: booking.nama_panggilan, telepon: booking.customer_telepon, total: 0, last: booking.tanggal, lastConsultant: booking.dokter_nama, lastBookingAt: `${booking.tanggal} ${booking.jam_mulai}`, doctors: new Set() });
      const item = map.get(key);
      item.total += 1;
      const bookingAt = `${booking.tanggal} ${booking.jam_mulai}`;
      if (bookingAt >= item.lastBookingAt) {
        item.last = booking.tanggal;
        item.lastConsultant = booking.dokter_nama;
        item.lastBookingAt = bookingAt;
      }
      item.doctors.add(booking.dokter_nama);
    });
    customers.forEach((customer) => {
      const key = `${customer.nama}|${customer.telepon}`;
      if (!map.has(key)) map.set(key, { nama: customer.nama, telepon: customer.telepon, total: 0, last: "", lastConsultant: "", lastBookingAt: "", doctors: new Set() });
    });
    return [...map.values()].map((item) => ({ ...item, doctors: [...item.doctors] }));
  }

  function renderCustomers() {
    const list = deriveCustomers().filter((customer) => [customer.nama, customer.telepon, customer.doctors.join(" ")].join(" ").toLowerCase().includes(currentSearch.toLowerCase().trim()));
    return `${noticeBanner()}${pageHeading("Data customer", "Lihat customer yang pernah melakukan booking dan ringkasan riwayat konsultasinya.", `<button class="button button-outline" data-action="export-customers">${icon("download")} Ekspor CSV</button>`)}
      <section class="card"><p class="customer-table-note">Data customer pada tampilan ini dihimpun berdasarkan informasi yang tersedia pada booking. Jika customer belum memiliki akun, identifikasi dilakukan menggunakan nama dan nomor telepon.</p><div class="table-toolbar"><strong class="cell-main">${list.length} customer</strong><label class="search-box">${icon("search")}<input id="people-search" type="search" placeholder="Cari nama atau nomor telepon..." value="${escapeHtml(currentSearch)}"></label></div>
      ${list.length ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>Customer</th><th>Nomor telepon</th><th>Total konsultasi</th><th>Konsultan terakhir</th><th>Konsultasi terakhir</th></tr></thead><tbody>${list.map((customer) => `<tr><td><div class="person-cell"><span class="avatar">${escapeHtml(initials(customer.nama))}</span><span><strong class="cell-main">${escapeHtml(customer.nama)}</strong><small class="cell-sub">Customer RuangTenang</small></span></div></td><td>${escapeHtml(customer.telepon || "Belum tersedia")}</td><td><strong class="cell-main">${customer.total}</strong></td><td>${escapeHtml(customer.lastConsultant || "Belum tersedia")}</td><td>${customer.last ? displayDate(customer.last, shortDate) : "Belum tersedia"}</td></tr>`).join("")}</tbody></table></div>` : `<div class="empty-state">${icon("users")}<strong>Belum ada data customer</strong><p>Customer akan tercatat ketika booking tersedia.</p></div>`}</section>`;
  }

  function renderReports() {
    const total = bookings.length;
    const completion = total ? Math.round((countStatus("selesai") / total) * 100) : 0;
    const active = doctors.filter((doctor) => doctor.aktif).length;
    return `${noticeBanner()}${pageHeading("Laporan", "Ringkasan performa layanan dan aktivitas konsultasi RuangTenang.", `<button class="button button-outline" data-action="export-bookings">${icon("download")} Unduh data konsultasi</button>`)}
      <div class="report-grid"><section class="card"><div class="card-heading"><div><h2>Tren jadwal konsultasi</h2><p>Perbandingan jumlah booking selama 7 hari terakhir</p></div></div>${renderChart(7)}<div style="margin-top:18px">${renderStatusBreakdown()}</div></section>
      <section class="card"><div class="card-heading"><div><h2>Ringkasan layanan</h2><p>Akumulasi data yang tersedia</p></div></div><div class="report-kpis"><div class="report-kpi"><span>Total booking</span><strong>${total}</strong></div><div class="report-kpi"><span>Customer</span><strong>${deriveCustomers().length}</strong></div><div class="report-kpi"><span>Konsultan aktif</span><strong>${active}</strong></div><div class="report-kpi"><span>Sesi selesai</span><strong>${completion}%</strong></div></div><div class="settings-row" style="margin-top:18px"><div><strong>Periode laporan</strong><small>Data yang sedang tersedia di dashboard</small></div><span class="settings-value">${displayDate(shiftDate(today(), -6), shortDate)} – ${displayDate(today(), shortDate)}</span></div><div class="settings-row"><div><strong>Zona waktu</strong><small>Seluruh tanggal dan jam konsultasi</small></div><span class="settings-value">WIB (UTC+7)</span></div></section></div>`;
  }

  function renderSettings() {
    return `${pageHeading("Pengaturan", "Informasi umum dan keamanan portal RuangTenang.")}
      <div class="settings-grid">
        <section class="card"><div class="card-heading"><div><h2>Informasi portal</h2><p>Ringkasan pengaturan layanan</p></div></div>
          <div class="settings-row"><div><strong>Nama layanan</strong><small>Identitas platform</small></div><span class="settings-value">RuangTenang</span></div>
          <div class="settings-row"><div><strong>Status layanan</strong><small>Kesiapan portal</small></div><span class="settings-value">Aktif</span></div>
          <div class="settings-row"><div><strong>Zona waktu</strong><small>Waktu operasional yang ditampilkan</small></div><span class="settings-value">Asia/Jakarta</span></div>
          <div class="settings-row"><div><strong>Data konsultasi</strong><small>Pemesanan dan jadwal</small></div><span class="settings-value">Tersimpan otomatis</span></div>
        </section>
        <section class="card"><div class="card-heading"><div><h2>Keamanan dan privasi</h2><p>Pengelolaan akses pengguna</p></div></div>
          <div class="settings-row"><div><strong>Akses akun</strong><small>Setiap pengguna masuk dengan akun masing-masing</small></div><span class="settings-value">${icon("check")} Aktif</span></div>
          <div class="settings-row"><div><strong>Hak akses</strong><small>Menu disesuaikan dengan peran pengguna</small></div><span class="settings-value">${icon("check")} Terkelola</span></div>
          <div class="settings-row"><div><strong>Privasi konsultasi</strong><small>Informasi digunakan untuk kebutuhan layanan</small></div><span class="settings-value">${icon("check")} Dilindungi</span></div>
          <div class="settings-row"><div><strong>Pengelolaan akun</strong><small>Perubahan akses dilakukan oleh pengelola utama</small></div><span class="settings-value">Terbatas</span></div>
        </section>
      </div>
      <div class="notice-banner" style="margin-top:16px">${icon("info")}<span>Untuk perubahan akun, hak akses, dan pengaturan operasional, silakan hubungi pengelola utama RuangTenang.</span></div>`;
  }

  function renderPage(page) {
    activePage = pageLabels[page] ? page : "dashboard";
    currentSearch = "";
    document.querySelectorAll("[data-view]").forEach((link) => link.classList.toggle("active", link.dataset.view === activePage));
    $("breadcrumb-current").textContent = pageLabels[activePage];
    $("nav-schedule-count").textContent = String(bookings.length);
    const renderers = {
      dashboard: renderDashboard,
      jadwal: renderSchedules,
      dokter: renderDoctors,
      customer: renderCustomers,
      laporan: renderReports,
      pengaturan: renderSettings
    };
    workspace.innerHTML = renderers[activePage]();
    workspace.focus({ preventScroll: true });
    closeSidebar();
  }

  function openDialog(title, content, eyebrow = "RUANGTENANG ADMIN") {
    dialogTitle.textContent = title;
    dialogEyebrow.textContent = eyebrow;
    dialogContent.innerHTML = content;
    if (!dialog.open) dialog.showModal();
  }
  function closeDialog() { if (dialog.open) dialog.close(); }


  function renderBookingDetail(booking, review, reviewError = "") {
    const paymentInfo = `<div class="detail-block"><span>Status pembayaran</span><strong>${paymentStatusPill(booking.payment_status)}</strong></div>
      <div class="detail-block"><span>Nominal pembayaran</span><strong>${formatCurrency(booking.payment_amount)}</strong></div>
      <div class="detail-block"><span>Tanggal pembayaran</span><strong>${booking.payment_paid_at ? escapeHtml(String(booking.payment_paid_at).replace("T", " ").replace(/([+-]\d{2}:?\d{2}|Z)$/, "")) : "Belum tersedia"}</strong></div>
      <div class="detail-block"><span>ID transaksi</span><strong>${escapeHtml(booking.payment_reference || "Belum tersedia")}</strong></div>`;
    let reviewPanel = "";
    if (review) {
      const paymentOk = review.payment_valid === true;
      const scheduleOk = review.schedule_available === true;
      const scheduleLabel = scheduleOk ? "Tidak bentrok" : (review.conflict_booking_code ? "Bentrok" : "Belum tersedia");
      reviewPanel = `<section class="booking-review-panel"><div class="card-heading"><div><h3>Verifikasi sebelum konfirmasi</h3><p>Hasil pemeriksaan pemesanan</p></div></div>
        <div class="review-checks"><div class="review-check"><span>Pembayaran</span>${paymentOk ? `<span class="review-state is-ok">${icon("check")} Valid / lunas</span>` : `<span class="review-state is-no">${icon("info")} Belum valid</span>`}</div>
        <div class="review-check"><span>Ketersediaan jadwal</span>${scheduleOk ? `<span class="review-state is-ok">${icon("check")} ${scheduleLabel}</span>` : `<span class="review-state is-no">${icon("info")} ${scheduleLabel}</span>`}</div></div>
        <p class="review-message">${escapeHtml(review.message || (!paymentOk ? "Minta customer menyelesaikan pembayaran terlebih dahulu." : !scheduleOk ? `Minta customer memilih jadwal baru. Bentrok dengan ${review.conflict_booking_code || "booking lain"}.` : "Pembayaran valid dan jadwal tersedia. Booking dapat dikonfirmasi."))}</p>
        ${booking.status === "menunggu" && review.can_confirm === true ? `<button class="button button-teal" type="button" data-action="confirm-booking" data-id="${escapeHtml(booking.kode)}">${icon("check")} Konfirmasi booking</button>` : ""}
      </section>`;
    } else {
      reviewPanel = `<section class="booking-review-panel"><div class="card-heading"><div><h3>Verifikasi sebelum konfirmasi</h3><p>Belum dapat diverifikasi</p></div><button class="button button-outline" type="button" data-action="refresh-booking-review" data-id="${escapeHtml(booking.kode)}">Coba lagi</button></div><p class="review-message">${escapeHtml(reviewError || "Pemeriksaan pembayaran dan jadwal belum tersedia. Konfirmasi pemesanan dinonaktifkan sampai pemeriksaan selesai.")}</p></section>`;
    }
    const packageSessions = Array.isArray(booking.sessions) ? booking.sessions : [];
    const packageSessionsBlock = packageSessions.length > 1
      ? `<section class="booking-review-panel"><div class="card-heading"><div><h3>Jadwal paket 4 sesi</h3><p>Jadwal yang dipilih customer</p></div></div>
        <div class="package-modal-sessions">${packageSessions.map((session) => {
          const schedule = session.schedule || null;
          const scheduleText = schedule && schedule.date
            ? `${displayDate(schedule.date)} · ${escapeHtml(String(schedule.startTime || schedule.time || "").slice(0, 5))}–${escapeHtml(String(schedule.endTime || "").slice(0, 5))} WIB`
            : "Belum dijadwalkan";
          const sessionStatus = ({
            waiting_payment: "Menunggu pembayaran",
            waiting_admin: "Menunggu konfirmasi admin",
            confirmed: "Terkonfirmasi",
            completed: "Selesai",
            not_scheduled: "Belum dijadwalkan",
            cancelled: "Dibatalkan"
          })[session.status] || session.status || "Belum dijadwalkan";
          return `<div class="modal-detail-row"><span>Sesi ${Number(session.number) || ""}</span><strong>${scheduleText} · ${escapeHtml(sessionStatus)}</strong></div>`;
        }).join("")}</div></section>`
      : "";
    const canManageZoom = booking.payment_status !== "belum_diketahui" && ["terkonfirmasi", "selesai"].includes(booking.status);
    const zoomBlock = booking.link_zoom && isZoomUrl(booking.link_zoom)
      ? `<div class="detail-block full"><span>Link Zoom</span><strong><a class="zoom-link" href="${escapeHtml(booking.link_zoom)}" target="_blank" rel="noopener">${escapeHtml(booking.link_zoom)}</a></strong></div>`
      : `<div class="detail-block full"><span>Link Zoom</span><strong>${booking.link_zoom ? "Tautan tersimpan tidak valid; periksa kembali." : "Belum tersedia"}</strong></div>`;
    const zoomForm = canManageZoom
      ? `<form id="zoom-form" data-kode="${escapeHtml(booking.kode)}"><div class="form-field" style="margin-top:18px"><label for="zoom-url">Kelola tautan Zoom</label><div class="zoom-edit"><input class="form-control" id="zoom-url" name="zoom_url" type="url" placeholder="https://zoom.us/j/..." value="${escapeHtml(booking.link_zoom)}"><button class="button button-teal" type="submit">Simpan link</button></div><small class="form-help">Gunakan tautan HTTPS dari domain Zoom untuk sesi yang sudah dikonfirmasi.</small></div></form>`
      : `<p class="form-help zoom-after-confirm">Tautan Zoom dapat ditambahkan setelah booking berhasil dikonfirmasi.</p>`;
    openDialog(`Booking ${booking.kode}`, `<div class="dialog-grid">
      <div class="detail-block"><span>Tanggal konsultasi</span><strong>${displayDate(booking.tanggal)}</strong></div>
      <div class="detail-block"><span>Waktu konsultasi</span><strong>${displayTime(booking.jam_mulai)}–${displayTime(booking.jam_selesai)} WIB</strong></div>
      <div class="detail-block"><span>Dokter / psikolog</span><strong>${escapeHtml(booking.dokter_nama)}</strong></div>
      <div class="detail-block"><span>Customer</span><strong>${escapeHtml(booking.nama_panggilan)}</strong></div>
      <div class="detail-block"><span>Nomor telepon</span><strong>${escapeHtml(booking.customer_telepon || "Belum tersedia")}</strong></div>
      <div class="detail-block"><span>Status booking</span><strong>${statusPill(booking.status)}</strong></div>
      <div class="detail-block"><span>Topik konsultasi</span><strong>${escapeHtml(topicLabel(booking.topik))}</strong></div>
      <div class="detail-block"><span>Paket / metode</span><strong>${escapeHtml(packageLabel(booking.paket_id))} · ${escapeHtml(methodLabel(booking.metode))}</strong></div>
      ${paymentInfo}${zoomBlock}
    </div>
    ${packageSessionsBlock}
    ${reviewPanel}
    ${zoomForm}
    <div class="dialog-actions"><button class="button button-outline" type="button" data-action="copy-booking" data-id="${escapeHtml(booking.kode)}">${icon("copy")} Salin kode booking</button><button class="button button-teal" type="button" data-action="close-dialog">Tutup</button></div>`);
  }

  async function bookingDetail(kode) {
    const booking = bookings.find((item) => item.kode === kode);
    if (!booking) return;
    openDialog(`Booking ${booking.kode}`, `<div class="empty-state">${icon("clock")}<strong>Memeriksa status pembayaran dan jadwal...</strong><p>Mohon tunggu sebentar.</p></div>`);
    try {
      let review;
      const client = await getSupabaseClient();
      const { data, error } = await client.rpc(ADMIN_BOOKING_REVIEW_RPC, { p_kode: kode });
      if (error) throw error;
      review = data?.review || data;
      renderBookingDetail(booking, review);
    } catch (error) {
      renderBookingDetail(booking, null, "Pemeriksaan belum berhasil dilakukan. Silakan coba kembali.");
    }
  }

  async function confirmBooking(kode, button) {
    const booking = bookings.find((item) => item.kode === kode);
    if (!booking) return;
    setBusy(button, true, "Memverifikasi...");
    try {
      const client = await getSupabaseClient();
      const { data, error } = await client.rpc(ADMIN_CONFIRM_BOOKING_RPC, { p_kode: kode });
      if (error) throw error;
      if (data && data.ok === false) throw new Error("Pemesanan belum dapat dikonfirmasi.");
      await loadAdminData();
      await bookingDetail(kode);
      if (activePage === "jadwal") {
        const table = $("booking-table-content");
        if (table) {
          const query = $("schedule-search")?.value || "";
          const status = $("schedule-status")?.value || "";
          const date = $("schedule-date")?.value || "";
          const filtered = bookings.filter((item) => (!query || bookingMatches(item, query)) && (!status || item.status === status) && (!date || item.tanggal === date)).sort((a, b) => `${a.tanggal} ${a.jam_mulai}`.localeCompare(`${b.tanggal} ${b.jam_mulai}`));
          table.innerHTML = renderBookingTable(filtered);
        }
      }
      showToast("Booking berhasil dikonfirmasi.");
    } catch (error) {
      showToast("Pemesanan belum berhasil dikonfirmasi. Periksa kembali status pembayaran dan jadwal.", true);
      if (button?.isConnected) setBusy(button, false);
    }
  }

  function doctorForm() {
    openDialog("Tambah dokter / psikolog", `<form id="doctor-form"><div class="form-grid">
      <div class="form-field full"><label for="doctor-name">Nama lengkap *</label><input class="form-control" id="doctor-name" name="nama" type="text" placeholder="Contoh: dr. Raka Pratama, Sp.KJ" autocomplete="name" required></div>
      <div class="form-field"><label for="doctor-email">Email akun *</label><input class="form-control" id="doctor-email" name="email" type="email" placeholder="nama@email.com" autocomplete="email" required></div>
      <div class="form-field"><label>Kode konsultan</label><div class="auto-id-control" aria-live="polite"><span class="auto-id-badge">KNS-###</span><span class="auto-id-copy">Dibuat otomatis oleh sistem</span></div><small class="form-help">Kode unik akan diberikan otomatis saat konsultan berhasil disimpan.</small></div>
      <div class="form-field"><label for="doctor-role">Jenis konsultan *</label><select class="form-control" id="doctor-role" name="peran" required><option value="dokter" selected>Dokter</option><option value="psikolog">Psikolog</option></select></div>
      <div class="form-field"><label for="doctor-specialty">Spesialisasi *</label><select class="form-control" id="doctor-specialty" name="spesialisasi" required>${specialtyOptions("dokter")}</select><small class="form-help">Pilihan spesialisasi menyesuaikan jenis konsultan dan profil layanan Customer.</small></div>
      <div class="form-field full"><p class="form-help">Akun login akan disiapkan oleh pengelola. Admin tidak perlu memasukkan atau menyimpan kata sandi konsultan di halaman ini. Kode konsultan tidak perlu diisi manual.</p></div>
    </div><div class="dialog-actions"><button class="button button-outline" type="button" data-action="close-dialog">Batal</button><button class="button button-teal" type="submit">${icon("plus")} Tambahkan konsultan</button></div></form>`);
  }

  async function saveDoctor(form) {
    const formData = new FormData(form);
    const doctor = {
      nama: String(formData.get("nama") || "").trim(),
      email: String(formData.get("email") || "").trim(),
      peran: String(formData.get("peran") || "dokter"),
      spesialisasi: String(formData.get("spesialisasi") || "").trim()
    };
    if (!doctor.nama || !doctor.email || !doctor.peran || !doctor.spesialisasi) return;
    if (!specialtiesByRole[doctor.peran]?.includes(doctor.spesialisasi)) {
      showToast("Pilih spesialisasi yang sesuai dengan jenis konsultan.", true);
      return;
    }
    const submit = form.querySelector('[type="submit"]');
    setBusy(submit, true, "Menyimpan...");
    try {
      let generatedCode = "";
      const client = await getSupabaseClient();
      const { data, error } = await client.functions.invoke(ADMIN_INVITE_DOCTOR_FUNCTION, {
        body: {
          nama: doctor.nama,
          email: doctor.email,
          peran: doctor.peran,
          spesialisasi: doctor.spesialisasi
        }
      });
      if (error) {
        const context = error.context;
        if (context && typeof context.clone === "function") {
          const payload = await context.clone().json().catch(() => null);
          if (payload?.error) throw new Error("Konsultan belum berhasil ditambahkan.");
        }
        throw error;
      }
      generatedCode = data?.konsultan_id || data?.konsultan?.konsultan_id || "";
      if (!generatedCode) throw new Error("Konsultan tersimpan, tetapi kode otomatis belum diterima. Silakan periksa kembali daftar konsultan.");
      const previousDoctors = doctors.slice();
      const refreshed = await loadAdminData();
      if (!refreshed) {
        doctors = [...previousDoctors, { id: generatedCode, nama: doctor.nama, email: doctor.email, peran: doctor.peran, spesialisasi: doctor.spesialisasi, aktif: true }];
      }
      closeDialog();
      renderPage("dokter");
      showToast(`Konsultan berhasil ditambahkan. Kode: ${generatedCode}`);
    } catch (error) {
      showToast("Konsultan belum berhasil ditambahkan. Periksa kembali data dan coba lagi.", true);
      setBusy(submit, false);
    }
  }

  async function saveZoom(form) {
    const kode = form.dataset.kode;
    const input = form.querySelector("[name='zoom_url']");
    const url = input.value.trim();
    if (url && !isZoomUrl(url)) {
      showToast("Link Zoom harus menggunakan alamat HTTPS dari domain zoom.us.", true);
      input.focus();
      return;
    }
    const submit = form.querySelector('[type="submit"]');
    const bookingToUpdate = bookings.find((item) => item.kode === kode);
    if (!bookingToUpdate || !["terkonfirmasi", "selesai"].includes(bookingToUpdate.status)) {
      showToast("Tautan Zoom hanya dapat dikelola setelah booking dikonfirmasi.", true);
      return;
    }
    setBusy(submit, true, "Menyimpan...");
    try {
      const client = await getSupabaseClient();
      const { error } = await client.rpc(ADMIN_UPDATE_ZOOM_RPC, { p_kode: kode, p_zoom_url: url || null });
      if (error) throw error;
      await loadAdminData();
      bookingDetail(kode);
      showToast("Link Zoom berhasil diperbarui.");
    } catch (error) {
      showToast("Tautan Zoom belum berhasil diperbarui. Periksa tautan dan coba lagi.", true);
      setBusy(submit, false);
    }
  }

  function exportCsv(filename, rows) {
    if (!rows.length) { showToast("Tidak ada data untuk diekspor.", true); return; }
    const csv = rows.map((row) => row.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(",")).join("\r\n");
    const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    showToast("File CSV berhasil disiapkan.");
  }

  function exportBookings() {
    exportCsv("ruangtenang-jadwal-konsultasi.csv", [["Kode booking", "Tanggal", "Jam mulai", "Jam selesai", "Dokter/Psikolog", "Customer", "Telepon", "Topik", "Paket", "Metode", "Status pembayaran", "Nominal pembayaran", "Referensi transaksi", "Status booking", "Link Zoom"], ...bookings.map((b) => [b.kode, b.tanggal, b.jam_mulai, b.jam_selesai, b.dokter_nama, b.nama_panggilan, b.customer_telepon, topicLabel(b.topik), packageLabel(b.paket_id), methodLabel(b.metode), paymentStatusLabels[normalisePaymentStatus(b.payment_status)] || b.payment_status, b.payment_amount, b.payment_reference, statusLabels[b.status] || b.status, b.link_zoom])]);
  }
  function exportCustomers() {
    exportCsv("ruangtenang-data-customer.csv", [["Nama customer", "Nomor telepon", "Total konsultasi", "Konsultan", "Konsultasi terakhir"], ...deriveCustomers().map((c) => [c.nama, c.telepon, c.total, c.doctors.join("; "), c.last])]);
  }

  function closeSidebar() {
    sidebar.classList.remove("open");
    navOverlay.hidden = true;
    $("nav-toggle").setAttribute("aria-expanded", "false");
  }
  function openSidebar() {
    sidebar.classList.add("open");
    navOverlay.hidden = false;
    $("nav-toggle").setAttribute("aria-expanded", "true");
  }

  async function handleLogin(event) {
    event.preventDefault();
    setLoginError("");
    setBusy(loginSubmit, true, "Memverifikasi...");
    showAdminLoading("Memeriksa akses administrator", "Mohon tunggu sebentar. Kami sedang menyiapkan ruang admin.");
    try {
      const client = await getSupabaseClient();
      const { data, error } = await client.auth.signInWithPassword({
        email: loginEmail.value.trim(),
        password: loginPassword.value
      });
      if (error) throw error;
      if (!data.user || !hasAdminRole(data.user)) {
        await client.auth.signOut({scope: "local"});
        throw new Error("Akun ini tidak memiliki hak akses administrator RuangTenang.");
      }
      enterApp({ user: data.user });
    } catch (error) {
      hideAdminLoading();
      setLoginError(error.code === "invalid_credentials" ? "Email atau kata sandi tidak sesuai." : "Login belum berhasil. Periksa kembali data akun dan coba lagi.");
    } finally {
      setBusy(loginSubmit, false);
    }
  }

  function handleWorkspaceInput(event) {
    if (event.target.id === "schedule-search") {
      currentSearch = event.target.value;
      const status = $("schedule-status")?.value || "";
      const date = $("schedule-date")?.value || "";
      const filtered = bookings.filter((booking) => (!currentSearch || bookingMatches(booking, currentSearch)) && (!status || booking.status === status) && (!date || booking.tanggal === date)).sort((a, b) => `${a.tanggal} ${a.jam_mulai}`.localeCompare(`${b.tanggal} ${b.jam_mulai}`));
      $("booking-table-content").innerHTML = renderBookingTable(filtered);
    } else if (event.target.id === "people-search") {
      currentSearch = event.target.value;
      if (activePage === "dokter") {
        const list = doctors.filter((doctor) => [doctor.nama, doctor.id, doctor.peran, doctor.spesialisasi, doctor.email].join(" ").toLowerCase().includes(currentSearch.toLowerCase().trim()));
        $("doctor-cards").innerHTML = renderDoctorCards(list);
      } else if (activePage === "customer") {
        const value = currentSearch;
        const cursor = event.target.selectionStart;
        workspace.innerHTML = renderCustomers();
        const input = $("people-search");
        if (input) { input.focus(); input.setSelectionRange(cursor, cursor); }
        currentSearch = value;
      }
    }
  }

  function handleWorkspaceChange(event) {
    if (["schedule-status", "schedule-date"].includes(event.target.id)) {
      const search = $("schedule-search")?.value || "";
      currentSearch = search;
      const status = $("schedule-status")?.value || "";
      const date = $("schedule-date")?.value || "";
      const filtered = bookings.filter((booking) => (!search || bookingMatches(booking, search)) && (!status || booking.status === status) && (!date || booking.tanggal === date)).sort((a, b) => `${a.tanggal} ${a.jam_mulai}`.localeCompare(`${b.tanggal} ${b.jam_mulai}`));
      $("booking-table-content").innerHTML = renderBookingTable(filtered);
    }
  }

  workspace.addEventListener("click", (event) => {
    const target = event.target.closest("[data-action], [data-page]");
    if (!target) return;
    const action = target.dataset.action;
    if (target.dataset.page) { renderPage(target.dataset.page); return; }
    if (action === "go") renderPage(target.dataset.page);
    if (action === "booking-detail") bookingDetail(target.dataset.id);
    if (action === "add-doctor") doctorForm();
    if (action === "close-dialog") closeDialog();
    if (action === "copy-booking") {
      const booking = bookings.find((item) => item.kode === target.dataset.id);
      if (booking && navigator.clipboard?.writeText) navigator.clipboard.writeText(booking.kode).then(() => showToast("Kode booking disalin."));
      else showToast(booking?.kode || "Kode booking tidak ditemukan.");
    }
    if (action === "export-bookings") exportBookings();
    if (action === "export-customers") exportCustomers();
  });
  workspace.addEventListener("input", handleWorkspaceInput);
  workspace.addEventListener("change", handleWorkspaceChange);
  dialogContent.addEventListener("click", (event) => {
    const target = event.target.closest("[data-action]");
    if (!target) return;
    if (target.dataset.action === "confirm-booking") confirmBooking(target.dataset.id, target);
    if (target.dataset.action === "refresh-booking-review") bookingDetail(target.dataset.id);
    if (target.dataset.action === "close-dialog") closeDialog();
    if (target.dataset.action === "copy-booking") {
      const booking = bookings.find((item) => item.kode === target.dataset.id);
      if (booking && navigator.clipboard?.writeText) navigator.clipboard.writeText(booking.kode).then(() => showToast("Kode booking disalin."));
      else showToast(booking?.kode || "Kode booking tidak ditemukan.");
    }
  });
  dialogContent.addEventListener("change", (event) => {
    if (event.target.id === "doctor-role") {
      const specialty = $("doctor-specialty");
      if (specialty) specialty.innerHTML = specialtyOptions(event.target.value);
    }
  });
  dialogContent.addEventListener("submit", (event) => {
    if (event.target.id === "doctor-form") { event.preventDefault(); saveDoctor(event.target); }
    if (event.target.id === "zoom-form") { event.preventDefault(); saveZoom(event.target); }
  });

  document.querySelectorAll(".year").forEach((node) => { node.textContent = new Date().getFullYear(); });
  loginForm.addEventListener("submit", handleLogin);
  $("password-toggle").addEventListener("click", () => {
    const visible = loginPassword.type === "text";
    loginPassword.type = visible ? "password" : "text";
    $("password-toggle").setAttribute("aria-pressed", String(!visible));
    $("password-toggle").setAttribute("aria-label", visible ? "Tampilkan kata sandi" : "Sembunyikan kata sandi");
    $("password-toggle").innerHTML = icon(visible ? "eye" : "eye-off");
  });
  $("logout").addEventListener("click", leaveApp);
  sidebar.addEventListener("click", (event) => {
    const link = event.target.closest("[data-view], [data-page-link]");
    if (!link) return;
    event.preventDefault();
    renderPage(link.dataset.view || "dashboard");
  });
  $("nav-toggle").addEventListener("click", () => sidebar.classList.contains("open") ? closeSidebar() : openSidebar());
  navOverlay.addEventListener("click", closeSidebar);
  $("dialog-close").addEventListener("click", closeDialog);
  dialog.addEventListener("click", (event) => { if (event.target === dialog) closeDialog(); });
  $("notifications").addEventListener("click", () => showToast("Belum ada notifikasi baru."));
  $("clear-schedule-filter")?.addEventListener("click", () => {});
  workspace.addEventListener("click", (event) => {
    if (event.target.closest("#clear-schedule-filter")) {
      currentSearch = "";
      const search = $("schedule-search");
      const status = $("schedule-status");
      const date = $("schedule-date");
      if (search) search.value = "";
      if (status) status.value = "";
      if (date) date.value = "";
      $("booking-table-content").innerHTML = renderBookingTable(bookings.slice().sort((a, b) => `${a.tanggal} ${a.jam_mulai}`.localeCompare(`${b.tanggal} ${b.jam_mulai}`)));
    }
  });

  // Jika sesi admin masih aktif, cek ulang role server-side sebelum membuka portal.
  (async function restoreSession() {
    try {
      if (!window.supabase?.createClient || !SUPABASE_CONFIG.baseUrl) {
        hideAdminLoading();
        return;
      }
      const client = await getSupabaseClient();
      const { data } = await client.auth.getUser();
      const user = data?.user;
      if (user && hasAdminRole(user)) {
        enterApp({ user });
      } else {
        if (user) await client.auth.signOut({scope: "local"});
        hideAdminLoading();
      }
    } catch (_) {
      hideAdminLoading();
    }
  })();
})();
