(function () {
  "use strict";

  const roleLabels = { dokter: "Dokter", psikolog: "Psikolog" };
  const bookingRpc = "rt_portal_jadwal_web_v1";
  const { fields: profileFields, httpsPhoto, applyPhoto } = window.RuangTenangProfil;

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
  const packages = {
    tunggal: { label: "Sesi tunggal" },
    empat_sesi: { label: "Paket 4 sesi" },
    pasangan: { label: "Konseling pasangan" }
  };
  const statuses = {
    menunggu: "Menunggu",
    terkonfirmasi: "Terkonfirmasi",
    selesai: "Selesai",
    dibatalkan: "Dibatalkan",
    belum_diketahui: "Belum tersedia"
  };
  const pages = {
    ringkasan: "Ringkasan",
    jadwal: "Jadwal konsultasi",
    profil: "Profil saya"
  };

  const byId = (id) => document.getElementById(id);
  const loginView = byId("login-view");
  const appView = byId("app-view");
  const loginForm = byId("login-form");
  const emailInput = byId("login-email");
  const passwordInput = byId("login-password");
  const passwordToggle = byId("password-toggle");
  const loginError = byId("login-error");
  const workspace = byId("workspace");
  const dialog = byId("portal-dialog");
  const dialogContent = byId("dialog-content");
  const dialogClose = byId("dialog-close");
  const navToggle = byId("nav-toggle");
  const navOverlay = byId("nav-overlay");
  const sidebar = byId("sidebar");
  const mobile = window.matchMedia("(max-width: 900px)");
  const notifications = byId("notifications");
  const toast = byId("toast");
  const loginSubmit = byId("login-submit");
  const adminLoginSubmit = byId("admin-login-submit");
  const logout = byId("logout");
  let supabaseClient;

  const wibDate = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit"
  });
  const fullDate = new Intl.DateTimeFormat("id-ID", {
    timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric"
  });
  const shortDate = new Intl.DateTimeFormat("id-ID", {
    timeZone: "UTC", day: "numeric", month: "short"
  });
  const shortWeekday = new Intl.DateTimeFormat("id-ID", { timeZone: "UTC", weekday: "short" });
  const dateWithYear = new Intl.DateTimeFormat("id-ID", {
    timeZone: "UTC", day: "numeric", month: "short", year: "numeric"
  });

  let profile;
  let bookings = [];
  let activePage = "ringkasan";
  let scheduleFilter = { query: "", status: "", date: "" };
  let dialogTrigger;
  let toastTimer;

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (character) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[character]);
  }

  function dayAsDate(date) {
    return new Date(`${date}T00:00:00Z`);
  }

  function shiftDate(date, days) {
    const result = dayAsDate(date);
    result.setUTCDate(result.getUTCDate() + days);
    return result.toISOString().slice(0, 10);
  }

  function today() {
    return wibDate.format(new Date());
  }

  function displayDate(date, formatter = dateWithYear) {
    return formatter.format(dayAsDate(date));
  }

  function displayTime(time) {
    return time.replace(":", ".");
  }

  function bookingTime(booking) {
    const start = displayTime(booking.jam_mulai);
    const finish = booking.jam_selesai ? `–${displayTime(booking.jam_selesai)}` : "";
    return `${start}${finish} WIB`;
  }

  function topicLabel(value) {
    return Object.hasOwn(topics, value) ? topics[value] : (value || "Belum tersedia");
  }

  function packageLabel(value) {
    return Object.hasOwn(packages, value) ? packages[value].label : (value || "Belum tersedia");
  }

  function icon(name, extraClass = "") {
    return `<svg class="icon ${extraClass}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
  }

  function initials(name) {
    return name.split(/\s+/).filter(Boolean).slice(0, 2)
      .map((word) => Array.from(word)[0].toUpperCase()).join("");
  }

  function avatar(name) {
    return `<span class="avatar" aria-hidden="true">${escapeHtml(initials(name))}</span>`;
  }

  function clientCell(name, subtitle) {
    return `<div class="client-cell">
      ${avatar(name)}
      <span><strong class="cell-main client-name">${escapeHtml(name)}</strong>
      <small class="cell-sub">${escapeHtml(subtitle)}</small></span>
    </div>`;
  }

  function statusPill(status) {
    return `<span class="status status--${status}">${statuses[status]}</span>`;
  }

  function emptyState(imageName, title, description = "") {
    return `<div class="empty-state">
      <span class="stat-icon">${icon(imageName)}</span>
      <strong>${title}</strong>
      ${description ? `<p>${description}</p>` : ""}
    </div>`;
  }

  function pageHeading(title, description) {
    return `<header class="page-heading"><h1 tabindex="-1">${title}</h1><p>${description}</p></header>`;
  }

  function statTile(label, count, iconName, color, view, filter = "") {
    return `<button type="button" class="stat-tile${color ? ` stat-tile--${color}` : ""}" data-jump="${view}" data-filter="${filter}">
      <span class="stat-icon ${color ? `stat-icon--${color}` : ""}">${icon(iconName)}</span>
      <span><span class="stat-label">${label}</span><strong class="stat-count">${count}</strong></span>
      <span class="stat-arrow">${icon("arrow")}</span>
    </button>`;
  }

  function sessionTable(sessions, compact = false) {
    const rows = sessions.map((session) => {
      const topic = topicLabel(session.topik);
      const label = `Detail ${session.kode} untuk ${session.nama_panggilan}`;
      if (compact) {
        return `<tr>
          <td class="cell-time"><strong class="cell-main time-cell">${displayTime(session.jam_mulai)}</strong><small class="cell-sub">WIB</small></td>
          <td class="cell-client">${clientCell(session.nama_panggilan, topic)}</td>
          <td class="cell-status">${statusPill(session.status)}</td>
          <td class="table-action">
            <button type="button" class="icon-button" data-action="session" data-id="${escapeHtml(session.kode)}" aria-label="${escapeHtml(label)}">${icon("chevron")}</button>
          </td>
        </tr>`;
      }
      return `<tr>
        <td class="cell-client">${clientCell(session.nama_panggilan, session.kode)}</td>
        <td class="cell-time"><strong class="cell-main">${displayDate(session.tanggal)}</strong><small class="cell-sub time-cell">${bookingTime(session)}</small></td>
        <td data-label="Topik"><span class="cell-main">${escapeHtml(topic)}</span><small class="cell-sub">${escapeHtml(packageLabel(session.paket_id))}</small></td>
        <td data-label="Status">${statusPill(session.status)}</td>
        <td class="table-action"><button type="button" class="text-button" data-action="session" data-id="${escapeHtml(session.kode)}" aria-label="${escapeHtml(label)}">Detail ${icon("chevron")}</button></td>
      </tr>`;
    }).join("");

    const headings = compact
      ? "<th scope=\"col\">Waktu</th><th scope=\"col\">Klien</th><th scope=\"col\">Status</th>"
      : "<th scope=\"col\">Klien</th><th scope=\"col\">Tanggal &amp; waktu</th><th scope=\"col\">Topik &amp; paket</th><th scope=\"col\">Status</th>";
    return `<div class="table-wrap">
      <table class="data-table ${compact ? "agenda-table" : "full-table"}">
        <caption class="sr-only">${compact ? "Jadwal hari ini" : "Daftar sesi konsultasi"}</caption>
        <thead><tr>${headings}<th scope="col" class="table-action"><span class="sr-only">Aksi</span></th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
  }

  function nextSessionCard(nextSession) {
    const heading = `<p class="next-heading">${icon("clock")} Sesi berikutnya</p>`;
    if (!nextSession) {
      return `<div class="next-session">${heading}<p class="next-empty">Belum ada sesi mendatang yang terkonfirmasi.</p></div>`;
    }

    const name = nextSession.nama_panggilan;
    const dateLabel = nextSession.tanggal === today() ? "Hari ini" : displayDate(nextSession.tanggal, shortDate);
    return `<div class="next-session">
      ${heading}
      <div class="next-person">
        ${avatar(name)}
        <span><strong>${escapeHtml(name)}</strong><small>${dateLabel} · ${displayTime(nextSession.jam_mulai)} WIB</small></span>
      </div>
      <button type="button" class="text-button" data-action="session" data-id="${escapeHtml(nextSession.kode)}">Detail sesi ${icon("arrow")}</button>
    </div>`;
  }

  function weekAgenda(currentDate) {
    const lastDate = shiftDate(currentDate, 6);
    const counts = new Map();
    for (const booking of bookings) {
      counts.set(booking.tanggal, (counts.get(booking.tanggal) || 0) + 1);
    }
    const days = Array.from({ length: 7 }, (_, offset) => {
      const date = shiftDate(currentDate, offset);
      const count = counts.get(date) || 0;
      return `<button type="button" class="week-day" data-jump="jadwal" data-date="${date}"${offset === 0 ? ' aria-current="date"' : ""}
        aria-label="Lihat jadwal ${displayDate(date, fullDate)}, ${count} sesi">
        <span class="week-day-name">${displayDate(date, shortWeekday)}</span>
        <time datetime="${date}">${dayAsDate(date).getUTCDate()}</time>
        <span class="week-count${count ? " week-count--has-sessions" : ""}">${count} sesi</span>
      </button>`;
    }).join("");
    return `<section class="panel week-agenda" aria-labelledby="week-title">
      <div class="panel-heading">
        <h2 id="week-title">${icon("calendar")} 7 hari ke depan</h2>
        <span class="week-range">${displayDate(currentDate, shortDate)} – ${displayDate(lastDate, shortDate)}</span>
      </div>
      <div class="week-days">${days}</div>
    </section>`;
  }

  function overviewPage() {
    const currentDate = today();
    const todaysBookings = bookings.filter((booking) => booking.tanggal === currentDate);
    const requests = bookings.filter((booking) => booking.status === "menunggu");
    const completed = bookings.filter((booking) => booking.status === "selesai").length;
    const now = Date.now();
    const nextSession = bookings.find((booking) =>
      booking.status === "terkonfirmasi" && Date.parse(`${booking.tanggal}T${booking.jam_mulai}:00+07:00`) > now
    );

    const requestRows = requests.slice(0, 3).map((booking) => {
      const name = booking.nama_panggilan;
      return `<li class="request-item">
        ${avatar(name)}
        <span><strong>${escapeHtml(name)}</strong><small>${displayDate(booking.tanggal, shortDate)} · ${displayTime(booking.jam_mulai)} WIB</small></span>
        <button type="button" class="text-button" data-action="session" data-id="${escapeHtml(booking.kode)}" aria-label="Tinjau permintaan ${escapeHtml(name)}">Tinjau ${icon("chevron")}</button>
      </li>`;
    }).join("");

    return `<section class="welcome" aria-labelledby="dashboard-title">
      <div class="welcome-copy">
        <time class="welcome-date" datetime="${currentDate}">${icon("calendar")} ${displayDate(currentDate, fullDate)}</time>
        <h1 id="dashboard-title" tabindex="-1">Halo, ${escapeHtml(profile.name)}!</h1>
        <p>Lihat jadwal praktik dan permintaan konsultasi Anda.</p>
        <button type="button" class="button button-sun" data-jump="jadwal">Lihat jadwal ${icon("arrow")}</button>
      </div>
      <div class="welcome-art" aria-hidden="true"></div>
      ${nextSessionCard(nextSession)}
    </section>
    <section class="stat-grid" aria-label="Ringkasan konsultasi">
      ${statTile("Sesi hari ini", todaysBookings.length, "calendar", "", "jadwal", "today")}
      ${statTile("Menunggu konfirmasi", requests.length, "clock", "sun", "jadwal", "menunggu")}
      ${statTile("Sesi selesai", completed, "check-circle", "green", "jadwal", "selesai")}
      ${statTile("Total booking", bookings.length, "file", "blue", "jadwal")}
    </section>
    ${weekAgenda(currentDate)}
    <div class="overview-grid">
      <section class="panel" aria-labelledby="agenda-title">
        <div class="panel-heading">
          <h2 id="agenda-title">${icon("clock")} Agenda hari ini</h2>
          <button type="button" class="text-button" data-jump="jadwal" data-filter="today">Lihat agenda ${icon("arrow")}</button>
        </div>
        ${todaysBookings.length ? sessionTable(todaysBookings, true) : emptyState("calendar", "Belum ada sesi hari ini.", "Buka jadwal untuk melihat sesi di tanggal lain.")}
      </section>
      <section class="panel" aria-labelledby="requests-title">
        <div class="panel-heading">
          <h2 id="requests-title">${icon("message")} Permintaan baru</h2>
          <span class="panel-count" aria-label="${requests.length} permintaan">${requests.length}</span>
        </div>
        ${requests.length ? `<ul class="request-list">${requestRows}</ul>` : emptyState("check-circle", "Semua permintaan sudah ditinjau.")}
        ${requests.length > 3 ? '<div class="panel-heading"><button type="button" class="text-button" data-jump="jadwal" data-filter="menunggu">Lihat semua permintaan</button></div>' : ""}
      </section>
    </div>`;
  }

  function schedulePage() {
    const options = Object.entries(statuses).map(([key, name]) =>
      `<option value="${key}" ${key === scheduleFilter.status ? "selected" : ""}>${name}</option>`
    ).join("");

    return `${pageHeading("Jadwal konsultasi", "Booking yang ditugaskan untuk Anda dalam rentang 90 hari ke belakang dan ke depan.")}
    <section class="panel" aria-label="Daftar jadwal konsultasi">
      <div class="panel-heading">
        <h2>Daftar booking</h2>
        <button class="button button-outline schedule-refresh" type="button" data-action="refresh">Muat ulang</button>
      </div>
      <div class="filters">
        <label class="filter-field filter-field--search">
          <span class="field-label">Cari sesi</span>
          <span class="input-shell">${icon("search", "input-leading")}
            <input id="schedule-search" type="search" placeholder="Nama klien, kode, atau topik" value="${escapeHtml(scheduleFilter.query)}">
          </span>
        </label>
        <label class="filter-field"><span class="field-label">Tanggal</span>
          <input id="schedule-date" type="date" value="${escapeHtml(scheduleFilter.date)}">
        </label>
        <label class="filter-field"><span class="field-label">Status</span>
          <select id="schedule-status"><option value="">Semua status</option>${options}</select>
        </label>
        <button type="button" class="button button-outline" data-action="reset-filters">Reset filter</button>
      </div>
      <p id="schedule-count" class="results-summary" aria-live="polite"></p>
      <div id="schedule-results"></div>
    </section>`;
  }

  function updateScheduleResults() {
    const query = scheduleFilter.query.trim().toLowerCase();
    const results = bookings.filter((booking) => {
      const searchable = `${booking.nama_panggilan} ${booking.kode} ${topicLabel(booking.topik)}`.toLowerCase();
      return (!query || searchable.includes(query)) &&
        (!scheduleFilter.status || booking.status === scheduleFilter.status) &&
        (!scheduleFilter.date || booking.tanggal === scheduleFilter.date);
    });
    byId("schedule-count").innerHTML = `<strong>${results.length}</strong> sesi`;
    byId("schedule-results").innerHTML = results.length
      ? sessionTable(results)
      : emptyState("search", "Sesi tidak ditemukan.", "Ubah tanggal, status, atau kata kunci.");
  }

  function profilePage() {
    const data = profile.details?.profil;
    const fields = profileFields
      .filter(({ key }) => !["nama", "spesialisasi", "foto_url"].includes(key))
      .map(({ key, label }) => `<div${key === "ringkasan" ? ' class="profile-wide"' : ""}>
        <dt>${label}</dt><dd>${escapeHtml(data?.[key] || "Belum diisi")}</dd>
      </div>`).join("");
    const loading = profile.loading;
    return `${pageHeading("Profil saya", "Kelola informasi yang tampil di halaman pelanggan.")}
    <section class="panel profile-card" aria-labelledby="profile-name">
      <header>
        ${profilePortrait()}
        <div class="profile-name"><h2 id="profile-name">${escapeHtml(data?.nama || profile.name)}</h2>
          <p>${escapeHtml(data ? data.spesialisasi || "Belum diisi" : profile.specialty)}</p>
        </div>
        <button class="button button-teal profile-edit" type="button"
          data-action="${data ? "edit-profile" : "reload-profile"}"${loading ? " disabled" : ""}>
          ${loading ? "Memuat profil…" : data ? "Edit profil" : "Muat ulang profil"}
        </button>
      </header>
      <dl class="details-grid profile-details">
        ${fields}
      </dl>
      ${profile.error ? '<p class="form-error" role="alert">Profil publik gagal dimuat. Coba muat ulang profil.</p>' : ""}
      <section class="profile-account" aria-labelledby="profile-account-title">
        <h3 id="profile-account-title">Informasi akun</h3>
        <dl class="details-grid">
          <div><dt>Peran</dt><dd>${profile.role}</dd></div>
          <div><dt>Email</dt><dd>${escapeHtml(profile.email)}</dd></div>
        </dl>
      </section>
    </section>`;
  }

  function profilePortrait() {
    return `<div class="profile-portrait">
      <img id="profile-photo" alt="" referrerpolicy="no-referrer" hidden>
      <span id="profile-initials" class="avatar" aria-hidden="true">${escapeHtml(initials(profile.details?.profil.nama || profile.name))}</span>
    </div>`;
  }

  function renderProfile() {
    const focusHeading = document.activeElement === workspace.querySelector("h1");
    workspace.innerHTML = profilePage();
    if (focusHeading) workspace.querySelector("h1").focus({ preventScroll: true });
    applyPhoto(byId("profile-photo"), byId("profile-initials"), profile.details?.profil || {});
  }

  async function loadProfessionalProfile() {
    const account = profile;
    if (!account) return;
    if (account.loading) {
      if (activePage === "profil") renderProfile();
      return;
    }
    account.loading = true;
    account.error = false;
    if (activePage === "profil") renderProfile();
    try {
      const { data, error } = await supabaseClient.rpc("rt_profil_saya_v1");
      if (error || !data?.profil || !Number.isInteger(data.versi)) throw error || new Error("Profil tidak tersedia.");
      if (profile !== account) return;
      account.details = data;
      renderIdentity();
    } catch {
      account.error = true;
    } finally {
      account.loading = false;
      if (profile === account && activePage === "profil") renderProfile();
    }
  }

  function openProfileEditor(_id, trigger) {
    const details = profile.details;
    if (!details || profile.loading) return;
    const controls = profileFields.map(({ key, label, type, max, required, multiline }) => {
      const attributes = `id="edit-${key}" name="${key}" maxlength="${max}"${required ? " required" : ""}`;
      const value = escapeHtml(details.profil[key] ?? "");
      const input = multiline
        ? `<textarea ${attributes} rows="3">
${value}</textarea>`
        : `<input type="${type || "text"}" ${attributes} value="${value}"${key === "nama" ? " data-initial-focus" : ""}>`;
      return `<div class="field${multiline || type === "url" ? " profile-wide" : ""}">
        <label for="edit-${key}">${label}</label>${input}
      </div>`;
    }).join("");

    openDialog("Edit profil", `
      <p class="dialog-hint">Informasi ini tampil di halaman pelanggan. Jadwal praktik di sini berupa keterangan profil. Slot pemesanan dikelola melalui jadwal layanan.</p>
      <form id="profile-form" data-version="${details.versi}">
        <div class="profile-form-fields">${controls}</div>
        <p class="form-error" id="profile-form-error" role="alert" hidden></p>
        <div class="dialog-actions">
          <button class="button button-outline" type="button" data-action="cancel-profile">Batal</button>
          <button class="button button-teal" type="submit">Simpan profil</button>
        </div>
      </form>`, trigger);
  }

  async function saveProfessionalProfile(event) {
    const form = event.target;
    if (form.id !== "profile-form") return;
    event.preventDefault();
    const button = form.querySelector('button[type="submit"]');
    if (!profile || button.disabled) return;

    const account = profile;
    const message = byId("profile-form-error");
    const draft = Object.fromEntries(profileFields.map(({ key }) => [key, form.elements.namedItem(key).value.trim()]));
    const photo = httpsPhoto(draft.foto_url);
    const maxPhotoLength = profileFields.find(({ key }) => key === "foto_url").max;
    if (!draft.nama || (draft.foto_url && (!photo || photo.length > maxPhotoLength))) {
      message.textContent = draft.nama ? "Masukkan tautan foto HTTPS yang valid." : "Isi nama tampil.";
      message.hidden = false;
      form.elements.namedItem(draft.nama ? "foto_url" : "nama").focus();
      return;
    }

    draft.foto_url = photo;
    const cancel = form.querySelector('[data-action="cancel-profile"]');
    message.hidden = true;
    form.setAttribute("aria-busy", "true");
    button.disabled = cancel.disabled = dialogClose.disabled = true;
    button.textContent = "Menyimpan…";
    try {
      const { data, error } = await supabaseClient.rpc("rt_simpan_profil_saya_v1", {
        p_profil: draft, p_versi: Number(form.dataset.version)
      });
      if (error || !data?.profil || !Number.isInteger(data.versi)) throw error || new Error("Profil tidak tersedia.");
      if (profile !== account) return;
      account.details = data;
      account.error = false;
      renderIdentity();
      if (form.isConnected && dialog.open) dialog.close();
      if (activePage === "profil") {
        renderProfile();
        workspace.querySelector(".profile-edit").focus({ preventScroll: true });
      }
      showToast("Profil tersimpan.");
    } catch (error) {
      if (form.isConnected && profile === account) {
        message.textContent = error.code === "40001"
          ? "Profil berubah di sesi lain. Salin isian ini, tutup formulir, lalu pilih kembali Profil saya untuk memuat data terbaru."
          : error.code === "42501"
            ? "Akses untuk menyimpan profil berakhir. Masuk kembali atau hubungi admin."
            : "Profil gagal disimpan. Periksa isian lalu coba lagi.";
        message.hidden = false;
      }
    } finally {
      button.disabled = cancel.disabled = dialogClose.disabled = false;
      button.textContent = "Simpan profil";
      form.removeAttribute("aria-busy");
    }
  }

  function showPage(page, focus = false) {
    activePage = page;
    byId("breadcrumb-current").textContent = pages[page];
    sidebar.querySelectorAll("[data-view]").forEach((link) => {
      if (link.dataset.view === page) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });

    const pageContent = {
      ringkasan: overviewPage,
      jadwal: schedulePage
    };
    if (page === "profil") {
      void loadProfessionalProfile();
    } else {
      workspace.innerHTML = pageContent[page]();
    }
    if (page === "jadwal") updateScheduleResults();
    updateNotifications();

    if (focus) {
      window.scrollTo(0, 0);
      workspace.querySelector("h1").focus({ preventScroll: true });
    }
  }

  function updateNotifications() {
    const count = bookings.filter((booking) => booking.status === "menunggu").length;
    notifications.querySelector(".notification-dot").hidden = count === 0;
    notifications.setAttribute("aria-label", `Lihat permintaan baru, ${count} menunggu`);
  }

  function readPage() {
    const name = location.hash.slice(1);
    return Object.hasOwn(pages, name) ? name : "ringkasan";
  }

  function navigate(page, filter = "", date = "") {
    if (!profile || !Object.hasOwn(pages, page)) return;
    if (page === "jadwal") {
      scheduleFilter = {
        query: "",
        date: filter === "today" ? today() : date,
        status: Object.hasOwn(statuses, filter) ? filter : ""
      };
    }
    if (location.hash !== `#${page}`) history.pushState(null, "", `#${page}`);
    setNavigation(false);
    showPage(page, true);
  }

  function setNavigation(open, returnFocus = false) {
    const visible = open && mobile.matches;
    sidebar.classList.toggle("is-open", visible);
    navOverlay.hidden = !visible;
    appView.querySelector(".app-body").inert = visible;
    navToggle.setAttribute("aria-expanded", String(visible));
    navToggle.setAttribute("aria-label", visible ? "Tutup navigasi" : "Buka navigasi");
    if (visible) sidebar.querySelector("[aria-current=page]")?.focus();
    if (!visible && returnFocus && mobile.matches) navToggle.focus();
  }

  function showToast(message) {
    clearTimeout(toastTimer);
    toast.textContent = message;
    toast.classList.toggle("is-visible", Boolean(message));
    if (message) toastTimer = setTimeout(() => showToast(""), 3600);
  }

  function openDialog(title, content, trigger) {
    byId("dialog-title").textContent = title;
    dialogContent.innerHTML = content;
    if (!dialog.open) {
      dialogTrigger = trigger;
      dialog.showModal();
    }
    const initialFocus = dialogContent.querySelector("[data-initial-focus]") || dialogClose;
    initialFocus.focus();
  }

  function openSession(code, trigger) {
    const booking = bookings.find((item) => item.kode === code);
    if (!booking) return;
    openDialog("Detail konsultasi", `
      ${clientCell(booking.nama_panggilan, booking.kode)}
      <dl class="details-grid">
        <div><dt>Tanggal dan waktu</dt><dd>${displayDate(booking.tanggal, fullDate)}<span class="cell-sub">${bookingTime(booking)}</span></dd></div>
        <div><dt>Status</dt><dd>${statusPill(booking.status)}</dd></div>
        <div><dt>Topik konsultasi</dt><dd>${escapeHtml(topicLabel(booking.topik))}</dd></div>
        <div><dt>Paket</dt><dd>${escapeHtml(packageLabel(booking.paket_id))}</dd></div>
      </dl>
      ${Array.isArray(booking.sessions) && booking.sessions.length > 1 ? `<section class="booking-review-panel"><h3>Jadwal paket 4 sesi</h3>${booking.sessions.map((session) => {
        const schedule = session.schedule || null;
        const scheduleText = schedule && schedule.date
          ? `${displayDate(schedule.date, fullDate)} · ${displayTime(String(schedule.startTime || schedule.time || "").slice(0, 5))}–${displayTime(String(schedule.endTime || "").slice(0, 5))} WIB`
          : "Belum dijadwalkan";
        const statusText = ({ waiting_payment: "Menunggu pembayaran", waiting_admin: "Menunggu konfirmasi admin", confirmed: "Terkonfirmasi", completed: "Selesai", not_scheduled: "Belum dijadwalkan", cancelled: "Dibatalkan" })[session.status] || session.status || "";
        return `<p><strong>Sesi ${Number(session.number) || ""}:</strong> ${escapeHtml(scheduleText)} · ${escapeHtml(statusText)}</p>`;
      }).join("")}</section>` : ""}`, trigger);
  }

  function reportLoginError(message) {
    loginError.textContent = message;
    loginError.hidden = false;
  }

  function hasAdminRole(user) {
    const metadata = user?.app_metadata || {};
    const roles = Array.isArray(metadata.roles) ? metadata.roles : [];
    return metadata.role === "admin" || metadata.is_admin === true || roles.includes("admin");
  }

  function setLoginButtonsDisabled(disabled) {
    loginSubmit.disabled = disabled;
    if (adminLoginSubmit) adminLoginSubmit.disabled = disabled;
  }

  async function loadSchedule() {
    const { data, error } = await supabaseClient.rpc(bookingRpc);
    if (error) throw error;
    if (!Object.hasOwn(roleLabels, data?.profil?.peran) || !Array.isArray(data?.booking)) {
      throw new Error("Format jadwal tidak valid.");
    }
    return data;
  }

  function showPortal(data, email) {
    const { profil, booking } = data;
    profile = {
      name: profil.nama,
      specialty: profil.spesialisasi || roleLabels[profil.peran],
      role: roleLabels[profil.peran],
      email
    };
    bookings = booking;
    loginView.hidden = true;
    appView.hidden = false;
    renderIdentity();
    showPage(readPage(), true);
  }

  function renderIdentity() {
    const name = profile.details?.profil.nama || profile.name;
    const identity = `<span><strong>${escapeHtml(name)}</strong><small>${profile.role}</small></span>`;
    byId("sidebar-identity").innerHTML = `${avatar(name)}${identity}`;
    byId("topbar-profile").innerHTML = `${avatar(name)}${identity}${icon("down")}`;
  }

  function showLogin() {
    setNavigation(false);
    if (dialog.open) dialog.close();
    profile = undefined;
    bookings = [];
    scheduleFilter = { query: "", status: "", date: "" };
    showToast("");
    workspace.replaceChildren();
    byId("sidebar-identity").replaceChildren();
    byId("topbar-profile").replaceChildren();
    dialogContent.replaceChildren();
    appView.hidden = true;
    loginView.hidden = false;
    loginForm.reset();
    loginError.hidden = true;
    setPasswordVisible(false);
    history.replaceState(null, "", location.href.split("#")[0]);
    window.scrollTo(0, 0);
    byId("login-title").focus({ preventScroll: true });
  }

  async function endSession() {
    showLogin();
    setLoginButtonsDisabled(true);
    try {
      const { error } = await supabaseClient.auth.signOut({ scope: "local" });
      if (error) throw error;
    } catch {
      reportLoginError("Sesi belum dapat ditutup. Silakan coba kembali.");
    } finally {
      setLoginButtonsDisabled(false);
    }
  }

  async function refreshSchedule(button) {
    const currentProfile = profile;
    button.disabled = true;
    try {
      const data = await loadSchedule();
      if (profile !== currentProfile) return;
      bookings = data.booking;
      showPage(activePage, true);
      showToast("Jadwal diperbarui.");
    } catch (error) {
      if (profile !== currentProfile) return;
      if (error.code === "42501" || error.code === "PGRST301") {
        await endSession();
        reportLoginError("Akses portal berakhir. Silakan masuk kembali atau hubungi admin.");
      } else {
        showToast("Jadwal gagal diperbarui. Coba lagi.");
      }
    } finally {
      button.disabled = false;
    }
  }

  function setPasswordVisible(visible) {
    passwordInput.type = visible ? "text" : "password";
    passwordToggle.setAttribute("aria-pressed", String(visible));
    passwordToggle.setAttribute("aria-label", visible ? "Sembunyikan kata sandi" : "Tampilkan kata sandi");
    passwordToggle.innerHTML = icon(visible ? "eye-off" : "eye");
  }

  loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!supabaseClient || loginSubmit.disabled) return;
    const portalTarget = event.submitter?.dataset?.portal === "admin" ? "admin" : "konsultan";
    setLoginButtonsDisabled(true);
    loginForm.setAttribute("aria-busy", "true");
    loginError.hidden = true;
    let authenticated = false;
    let adminClient = null;
    try {
      if (portalTarget === "admin") {
        const config = window.RUANGTENANG_API;
        adminClient = window.supabase.createClient(config.baseUrl, null, {
          auth: { storageKey: "ruangtenang-admin-session", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
        });
        const { data, error } = await adminClient.auth.signInWithPassword({
          email: emailInput.value.trim(),
          password: passwordInput.value
        });
        if (error) throw error;
        authenticated = true;
        if (!hasAdminRole(data?.user)) {
          throw { code: "NO_ADMIN_ROLE" };
        }
        passwordInput.value = "";
        window.location.href = "../admin/index.html";
        return;
      }

      const { data, error } = await supabaseClient.auth.signInWithPassword({
        email: emailInput.value.trim(),
        password: passwordInput.value
      });
      if (error) throw error;
      authenticated = true;
      passwordInput.value = "";
      const result = await loadSchedule();
      showPortal(result, data.user.email || emailInput.value.trim());
    } catch (error) {
      if (portalTarget === "admin" && authenticated && adminClient) {
        await adminClient.auth.signOut({ scope: "local" }).catch(() => {});
      }
      if (portalTarget === "konsultan" && authenticated) {
        await supabaseClient.auth.signOut({ scope: "local" }).catch(() => {});
      }
      let message = "Gagal terhubung ke portal. Coba lagi atau hubungi admin.";
      if (error.code === "invalid_credentials") message = "Email atau kata sandi tidak sesuai.";
      if (portalTarget === "admin" && error.code === "NO_ADMIN_ROLE") message = "Akun ini belum memiliki akses admin. Gunakan tombol Konsultan jika Anda masuk sebagai konsultan.";
      if (portalTarget === "admin" && error.code === "42501") message = "Akun ini belum memiliki akses admin. Hubungi pengelola RuangTenang.";
      if (portalTarget === "konsultan" && error.code === "42501") message = "Akun ini belum memiliki akses konsultan. Hubungi admin.";
      if (portalTarget === "konsultan" && (error.code === "PGRST202" || error.code === "42883")) message = "Koneksi jadwal belum disiapkan. Hubungi admin.";
      reportLoginError(message);
    } finally {
      loginForm.removeAttribute("aria-busy");
      setLoginButtonsDisabled(false);
    }
  });

  loginForm.addEventListener("input", () => { loginError.hidden = true; });
  passwordToggle.addEventListener("click", () => setPasswordVisible(passwordInput.type === "password"));
  logout.addEventListener("click", endSession);
  navToggle.addEventListener("click", () => setNavigation(!sidebar.classList.contains("is-open"), true));
  navOverlay.addEventListener("click", () => setNavigation(false, true));
  mobile.addEventListener("change", () => setNavigation(false));
  notifications.addEventListener("click", () => navigate("jadwal", "menunggu"));
  byId("topbar-profile").addEventListener("click", (event) => {
    event.preventDefault();
    navigate("profil");
  });
  appView.querySelector(".skip-link").addEventListener("click", (event) => {
    event.preventDefault();
    workspace.focus();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && sidebar.classList.contains("is-open")) setNavigation(false, true);
  });

  sidebar.addEventListener("click", (event) => {
    const link = event.target.closest('a[href^="#"]');
    if (!link) return;
    event.preventDefault();
    navigate(link.dataset.view || "ringkasan");
  });

  window.addEventListener("hashchange", () => {
    if (!profile) return;
    if (dialog.open) dialog.close();
    setNavigation(false);
    showPage(readPage(), true);
  });

  workspace.addEventListener("input", (event) => {
    if (event.target.id === "schedule-search") {
      scheduleFilter.query = event.target.value;
      updateScheduleResults();
    }
  });

  workspace.addEventListener("change", (event) => {
    const fields = { "schedule-date": "date", "schedule-status": "status" };
    const filter = fields[event.target.id];
    if (!filter) return;
    scheduleFilter[filter] = event.target.value;
    updateScheduleResults();
  });

  const actions = {
    session: openSession,
    "edit-profile": openProfileEditor,
    "reload-profile": () => loadProfessionalProfile(),
    "cancel-profile": () => dialog.close(),
    refresh: (_id, button) => refreshSchedule(button),
    "reset-filters": () => {
      scheduleFilter = { query: "", status: "", date: "" };
      byId("schedule-search").value = "";
      byId("schedule-date").value = "";
      byId("schedule-status").value = "";
      updateScheduleResults();
    }
  };

  function handleAction(event) {
    if (!profile) return;
    const button = event.target.closest("button[data-action], button[data-jump]");
    if (!button) return;
    if (button.dataset.jump) navigate(button.dataset.jump, button.dataset.filter, button.dataset.date);
    else actions[button.dataset.action]?.(button.dataset.id, button);
  }

  workspace.addEventListener("click", handleAction);
  dialogContent.addEventListener("click", handleAction);
  dialogContent.addEventListener("submit", saveProfessionalProfile);
  dialog.addEventListener("cancel", (event) => {
    if (dialogClose.disabled) event.preventDefault();
  });
  dialogClose.addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => {
    const target = dialogTrigger?.isConnected ? dialogTrigger : workspace.querySelector("h1");
    dialogTrigger = undefined;
    if (profile) target?.focus({ preventScroll: true });
  });

  document.querySelectorAll(".year").forEach((element) => {
    element.textContent = today().slice(0, 4);
  });

  const config = window.RUANGTENANG_API;
  if (!config?.baseUrl) {
    reportLoginError("Portal belum dikonfigurasi. Hubungi admin.");
    return;
  }
  if (!window.supabase?.createClient) {
    reportLoginError("Layanan login gagal dimuat. Muat ulang halaman.");
    return;
  }

  try {
    supabaseClient = window.supabase.createClient(config.baseUrl, null, {
      auth: { persistSession: false, autoRefreshToken: true, detectSessionInUrl: false }
    });
    supabaseClient.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT" && profile) {
        showLogin();
        reportLoginError("Sesi berakhir. Silakan masuk kembali.");
      }
    });
    setLoginButtonsDisabled(false);
  } catch {
    reportLoginError("Layanan login belum siap. Silakan coba kembali atau hubungi pengelola RuangTenang.");
  }
})();
