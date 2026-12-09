(async function(){
  'use strict';
  var loadingScreen = document.getElementById('account-loading');
  var loadingTitle = document.getElementById('account-loading-title');
  var loadingCopy = document.getElementById('account-loading-copy');
  var loadingRetry = document.getElementById('account-loading-retry');
  var loadingTimer = window.setTimeout(function () {
    if (loadingScreen && !loadingScreen.hidden) {
      loadingScreen.classList.add('has-error');
      if (loadingTitle) loadingTitle.textContent = 'Akunmu masih disiapkan';
      if (loadingCopy) loadingCopy.textContent = 'Proses ini membutuhkan waktu lebih lama dari biasanya. Silakan coba muat ulang halaman.';
      if (loadingRetry) loadingRetry.hidden = false;
    }
  }, 18000);
  window.__rtCustomerLoadingTimer = loadingTimer;

  function showStartupError(title, message) {
    window.clearTimeout(loadingTimer);
    window.__rtCustomerLoadingTimer = null;
    if (!loadingScreen) return;
    loadingScreen.hidden = false;
    loadingScreen.classList.add('has-error');
    if (loadingTitle) loadingTitle.textContent = title || 'Halaman belum dapat dibuka';
    if (loadingCopy) loadingCopy.textContent = message || 'Silakan coba kembali beberapa saat lagi.';
    if (loadingRetry) loadingRetry.hidden = false;
  }
  if (loadingRetry) loadingRetry.addEventListener('click', function () { window.location.reload(); });

  function friendlyErrorMessage(error, fallback) {
    var code = String(error && error.code || '');
    if (['PGRST202', 'PGRST203', '42883'].indexOf(code) >= 0) {
      return 'Fitur penyimpanan jadwal sesi belum aktif. Admin perlu memasang pembaruan jadwal, lalu muat ulang halaman ini.';
    }
    if (['23P01', '23505'].indexOf(code) >= 0) {
      return 'Jadwal tersebut baru saja dipilih orang lain. Silakan pilih waktu yang berbeda.';
    }
    if (code === '42501') {
      return 'Sesi akunmu perlu diperbarui. Silakan masuk kembali.';
    }
    if (code === 'P0002') {
      return 'Paket konsultasi tidak ditemukan pada akun ini. Muat ulang halaman Paket Saya.';
    }
    if (code === '55000') {
      return 'Paket belum dapat dijadwalkan. Pastikan pembayaran demo sudah berhasil dan sesi tersebut belum memiliki jadwal.';
    }
    return fallback || 'Permintaan belum berhasil. Silakan coba kembali.';
  }

  var Portal = window.RuangTenangPortal;
  if (!Portal) {
    showStartupError('Halaman belum siap', 'Kami belum dapat menyiapkan halaman ini. Silakan muat ulang atau hubungi bantuan RuangTenang.');
    return;
  }

  var config = window.RUANGTENANG_API;
  if (!window.supabase || !window.supabase.createClient || !config || !config.baseUrl) {
    showStartupError('Akun belum dapat dimuat', 'Layanan akun sedang tidak tersedia. Silakan coba kembali beberapa saat lagi.');
    return;
  }

  var supabaseClient;
  try {
    supabaseClient = window.supabase.createClient(config.baseUrl, null, {
      auth: { storageKey: "rt-customer", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
  } catch (error) {
    showStartupError('Akun belum dapat dimuat', 'Terjadi kendala saat menyiapkan akunmu. Silakan muat ulang halaman.');
    return;
  }

  // Dukungan rute booking dari tautan lama /booking.html.
  // Pemesanan tetap diproses di dalam Customer Portal setelah autentikasi.
  var requestedView = new URLSearchParams(window.location.search).get('view');
  var shouldOpenBookingAfterAuth = requestedView === 'booking';

  var sessionResult = await supabaseClient.auth.getUser();
  var authUser = sessionResult.data && sessionResult.data.user;
  if (sessionResult.error) {
    var authCode = String(sessionResult.error.code || '');
    var authStatus = Number(sessionResult.error.status || 0);
    if (authCode === 'SESSION_MISSING' || authCode === 'SESSION_EXPIRED' || authStatus === 401 || authStatus === 403 || authCode === '42501') {
      if (shouldOpenBookingAfterAuth) {
        try { sessionStorage.setItem('rt_after_auth_view', 'booking'); } catch (error) {}
      }
      window.location.replace('index.html#authPanel');
      return;
    }
    showStartupError(
      'Sesi belum dapat diverifikasi',
      'Koneksi akun sedang bermasalah. Sesi login tidak dihapus. Periksa koneksi lalu pilih Coba muat ulang.'
    );
    return;
  }
  if (!authUser) {
    if (shouldOpenBookingAfterAuth) {
      try { sessionStorage.setItem('rt_after_auth_view', 'booking'); } catch (error) {}
    }
    window.location.replace('index.html#authPanel');
    return;
  }

  function portalUrl(relativePath) {
    return new URL(relativePath, window.location.href).href;
  }
  // Admin yang masuk melalui formulir customer tetap boleh membuka Customer Portal.
  // Portal administrator memiliki halaman login dan pemeriksaan hak akses tersendiri.
  var accountType = String((authUser.user_metadata || {}).account_type || '').toLowerCase();
  if (accountType === 'dokter' || accountType === 'psikolog') {
    await supabaseClient.auth.signOut({scope:'local'});
    window.location.replace(portalUrl('konsultan/index.html'));
    return;
  }

  supabaseClient.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT' || (session && session.user.id !== authUser.id)) {
      document.querySelector('.app-shell').hidden = true;
      location.replace('index.html#authPanel');
    }
  });

  function consultantPhotoUrl(profileData, sourceRow) {
    var profile = profileData || {};
    var row = sourceRow || {};
    var remote = String(profile.foto_url || row.foto_url || '').trim();
    if (/^https:\/\//i.test(remote)) {
      try {
        var parsed = new URL(remote);
        if (parsed.hostname && !parsed.username && !parsed.password) return parsed.href;
      } catch (error) {}
    }
    var photoFile = String(profile.foto_awal || row.foto_awal || '').trim();
    if (/^[1-9]\.webp$/i.test(photoFile)) {
      return new URL('assets/konsultan/' + photoFile, window.location.href).href;
    }
    return '';
  }

  var profile = {};
  var profileResult = await supabaseClient
    .from('rt_customer_profiles')
    .select('full_name, phone, birth_date, gender, city')
    .eq('auth_user_id', authUser.id)
    .maybeSingle();
  if (profileResult.data) profile = profileResult.data;

  var metadata = authUser.user_metadata || {};
  var SESSION_KEY = Portal.keys.customerSession;
  var user = {
    id: authUser.id,
    name: profile.full_name || metadata.full_name || metadata.name || authUser.email || 'Customer',
    email: authUser.email || '',
    phone: profile.phone || metadata.phone || '',
    birth: profile.birth_date || '',
    gender: profile.gender || '',
    city: profile.city || ''
  };
  var customerEmail = String(user.email || '').trim().toLowerCase();


  var integrationWarnings = [];
  if (profileResult.error) {
    integrationWarnings.push('Profil belum dapat dimuat. Muat ulang atau hubungi admin.');
  }

  function normalizeBooking(row) {
    var source = row || {};
    var schedule = source.schedule || {};
    var start = schedule.startTime || schedule.start_time || schedule.time || source.jam_mulai || '';
    var end = schedule.endTime || schedule.end_time || source.jam_selesai || '';
    var packageId = source.packageId || source.package_id || source.paket_id || 'single';
    var status = source.status || 'waiting_payment';
    var paymentStatus = source.paymentStatus || source.payment_status || 'pending';
    return {
      id: source.id || source.kode || source.booking_code || '',
      customerEmail: source.customerEmail || source.customer_email || customerEmail,
      customerName: source.customerName || source.customer_name || user.name,
      customerPhone: source.customerPhone || source.customer_phone || user.phone,
      topic: source.topic || source.topik || '',
      packageId: packageId,
      packageName: source.packageName || source.package_name || source.paket_nama || (packageId === 'four' ? 'Paket 4 sesi' : packageId === 'couple' ? 'Konseling pasangan' : 'Sesi tunggal'),
      amount: Number(source.amount || source.payment_amount || 0),
      duration: source.duration || (packageId === 'couple' ? '90 menit' : packageId === 'four' ? '60 menit per sesi' : '60 menit'),
      durationMinutes: Number(source.durationMinutes || source.duration_minutes || (packageId === 'couple' ? 90 : 60)),
      method: source.method || source.metode || 'Video call',
      consultantId: source.consultantId || source.consultant_id || source.konsultan_id || '',
      consultantName: source.consultantName || source.consultant_name || source.dokter_nama || 'Konsultan',
      specialty: source.specialty || source.spesialisasi || '',
      schedule: {
        date: schedule.date || source.tanggal || '',
        time: schedule.time || start,
        startTime: start,
        endTime: end,
        durationMinutes: Number(source.durationMinutes || source.duration_minutes || (packageId === 'couple' ? 90 : 60))
      },
      status: status,
      paymentStatus: paymentStatus,
      paymentReference: source.paymentReference || source.payment_reference || '',
      paymentPaidAt: source.paymentPaidAt || source.payment_paid_at || '',
      paymentId: source.paymentId || source.payment_id || ('RT-PY-' + (source.id || source.kode || '')),
      meetingUrl: source.meetingUrl || source.meeting_url || source.link_zoom || '',
      adminNote: source.adminNote || source.admin_note || '',
      sessions: Array.isArray(source.sessions) ? source.sessions.map(session =>
        Number(session.number) === 1 ? Object.assign({}, session, {
          status: status, meetingUrl: source.meetingUrl || '', adminNote: source.adminNote || ''
        }) : session) : [],
      sessionPlan: source.sessionPlan || source.session_plan || null,
      createdAt: source.createdAt || source.created_at || '',
      updatedAt: source.updatedAt || source.updated_at || ''
    };
  }

  function replaceCustomerCache(key, liveRows) {
    var existing = Portal.list(key).filter(function (item) {
      return String(item.customerEmail || '').trim().toLowerCase() !== customerEmail;
    });
    Portal.write(key, existing.concat(liveRows || []));
  }

  var dashboardResult = await supabaseClient.rpc('rt_web_customer_dashboard_v1');
  var liveBookings = [];
  if (dashboardResult.error) {
    integrationWarnings.push('Jadwal dan pembayaran belum dapat dimuat. Muat ulang atau hubungi admin.');
  } else {
    var rawBookings = dashboardResult.data && (dashboardResult.data.bookings || dashboardResult.data.booking);
    liveBookings = Array.isArray(rawBookings) ? rawBookings.map(normalizeBooking).filter(function (item) { return item.id; }) : [];
  }
  replaceCustomerCache(Portal.keys.bookings, liveBookings);

  var livePayments = liveBookings.map(function (booking) {
    return {
      id: booking.paymentId || ('RT-PY-' + booking.id),
      bookingId: booking.id,
      customerEmail: customerEmail,
      customerName: booking.customerName || user.name,
      serviceTitle: (booking.packageName || 'Konsultasi') + ' · ' + (booking.topic || ''),
      consultantName: booking.consultantName || '',
      date: booking.schedule && booking.schedule.date || '',
      method: String(booking.paymentReference || '').indexOf('DEMO-') === 0 ? 'Simulasi demo' : '—',
      paymentReference: booking.paymentReference || '',
      amount: Number(booking.amount || 0),
      status: booking.paymentStatus || 'pending',
      createdAt: booking.createdAt || ''
    };
  });
  replaceCustomerCache(Portal.keys.payments, livePayments);

  var favoritesResult = await supabaseClient.from('rt_customer_favorites')
    .select('consultant_id, consultant_name, specialty, focus')
    .eq('auth_user_id', authUser.id);
  var liveFavorites = Array.isArray(favoritesResult.data) ? favoritesResult.data.map(function (item) {
    return {
      id: item.consultant_id,
      customerEmail: customerEmail,
      consultantId: item.consultant_id,
      name: item.consultant_name,
      specialty: item.specialty,
      focus: item.focus
    };
  }) : [];
  replaceCustomerCache(Portal.keys.favorites, liveFavorites);
  if (favoritesResult.error) integrationWarnings.push('Daftar favorit belum tersedia. Pastikan tabel rt_customer_favorites dibuat melalui skrip pemasangan.');

  var notificationsResult = await supabaseClient.from('rt_customer_notifications')
    .select('id, title, body, type, is_read, created_at')
    .eq('auth_user_id', authUser.id)
    .order('created_at', { ascending: false });
  var liveNotifications = Array.isArray(notificationsResult.data) ? notificationsResult.data.map(function (item) {
    return {
      id: item.id,
      customerEmail: customerEmail,
      customerName: user.name,
      title: item.title,
      body: item.body,
      type: item.type,
      read: item.is_read,
      createdAt: item.created_at
    };
  }) : [];
  replaceCustomerCache(Portal.keys.notifications, liveNotifications);
  if (notificationsResult.error) integrationWarnings.push('Notifikasi belum tersedia. Pastikan tabel rt_customer_notifications dibuat melalui skrip pemasangan.');

  // Direktori konsultan publik. ID yang digunakan adalah KNS-### dari database,
  function topicIdsFromDatabase(rawTopics) {
    var values = rawTopics;
    if (typeof values === 'string') {
      try { values = JSON.parse(values); } catch (error) { values = [values]; }
    }
    if (!Array.isArray(values)) return [];
    var mapping = {
      'cemas': 'anxiety_stress',
      'stres': 'anxiety_stress',
      'sedih': 'mood_grief',
      'lainnya': 'general_mental_health',
      'adiksi': 'addiction',
      'anak': 'child_adolescent',
      'tidur': 'sleep_neurological',
      'keluarga': 'relationships_family',
      'perinatal': 'perinatal',
      'fisik': 'psychosomatic'
    };
    return Array.from(new Set(values.map(function (value) {
      return mapping[String(value || '').trim().toLowerCase()] || '';
    }).filter(Boolean)));
  }

  var topicBySpecialty = {
    'psikolog klinis dewasa': ['anxiety_stress', 'mood_grief', 'career_life_direction', 'psychological_assessment', 'general_mental_health'],
    'psikolog klinis anak dan remaja': ['child_adolescent', 'psychological_assessment'],
    'psikolog keluarga dan pasangan': ['relationships_family', 'mood_grief', 'general_mental_health'],
    'dokter spesialis kedokteran jiwa': ['anxiety_stress', 'mood_grief', 'general_mental_health'],
    'psikiater anak dan remaja': ['child_adolescent'],
    'psikiater adiksi dan kecanduan': ['addiction'],
    'psikiater psikosomatik': ['psychosomatic', 'anxiety_stress'],
    'dokter spesialis saraf': ['sleep_neurological'],
    'psikiater perempuan dan perinatal': ['perinatal']
  };
  const [directoryV2, published] = await Promise.all([
    supabaseClient.rpc('rt_customer_consultants_v2'),
    supabaseClient.rpc('rt_daftar_profil_publik_v1')
  ]);
  // Fallback sementara ke RPC lama jika migrasi v2 belum dipasang.
  const directory = directoryV2.error
    ? await supabaseClient.rpc('rt_customer_consultants_v1')
    : directoryV2;
  const profiles = new Map((Array.isArray(published.data) ? published.data : []).map(row => [row.konsultan_id, row.profil]));
  var consultantResult = {error: directory.error, data: (directory.data || []).map(row =>
    Object.assign({}, row, {profil: row.profil || profiles.get(row.konsultan_id) || {}}))};
  var liveConsultants = [];
  if (!consultantResult.error && Array.isArray(consultantResult.data)) {
    liveConsultants = consultantResult.data.map(function (row) {
      var publicProfile = row.profil || row.profile || {};
      var name = publicProfile.nama || row.nama_tampil || row.nama || '';
      var specialty = publicProfile.spesialisasi || row.spesialisasi || '';
      var specialtyKey = String(specialty).toLowerCase();
      var focus = publicProfile.menangani || publicProfile.ringkasan || '';
      // Kategori dari public.konsultan menjadi sumber utama; spesialisasi hanya fallback.
      var topicIds = topicIdsFromDatabase(row.topik);
      if (!topicIds.length) topicIds = topicBySpecialty[specialtyKey] || [];
      if (!topicIds.length) {
        var profileText = (specialty + ' ' + focus).toLowerCase();
        topicIds = [];
        if (/anak|remaja|parenting/.test(profileText)) topicIds.push('child_adolescent');
        if (/keluarga|pasangan|hubungan/.test(profileText)) topicIds.push('relationships_family');
        if (/adiksi|kecanduan/.test(profileText)) topicIds.push('addiction');
        if (/psikosomatik/.test(profileText)) topicIds.push('psychosomatic', 'anxiety_stress');
        if (/saraf|tidur|neurolog/.test(profileText)) topicIds.push('sleep_neurological');
        if (/perinatal|hamil|kehamilan|melahirkan/.test(profileText)) topicIds.push('perinatal');
        if (/cemas|kecemasan|stres|depresi|jiwa|psikiater|psikolog/.test(profileText)) topicIds.push('anxiety_stress', 'mood_grief', 'general_mental_health');
        if (!topicIds.length) topicIds.push('general_mental_health');
      }
      return {
        id: String(row.konsultan_id || row.id || ''),
        name: name,
        specialty: specialty,
        focus: focus,
        experience: publicProfile.pengalaman || '',
        photoUrl: consultantPhotoUrl(publicProfile, row),
        initials: String(name || 'Konsultan').trim().split(/\s+/).slice(0, 2).map(function (part) { return part.charAt(0).toUpperCase(); }).join(''),
        topicIds: topicIds,
        active: true,
        bookingEnabled: true
      };
    }).filter(function (item) { return item.id && item.name; });
  }
  Portal.write(Portal.keys.consultants, liveConsultants);
  if (consultantResult.error || !liveConsultants.length) {
    integrationWarnings.push('Direktori konsultan aktif belum tersedia.');
  }

  window.RuangTenangCustomer = {
    client: supabaseClient,
    authUser: authUser,
    user: user,
    dashboardAvailable: !dashboardResult.error,
    refreshSessionData: async function () {
      var result = await supabaseClient.rpc('rt_web_customer_dashboard_v1');
      if (result.error) throw result.error;
      var rows = result.data && (result.data.bookings || result.data.booking);
      var normalized = Array.isArray(rows) ? rows.map(normalizeBooking).filter(function (item) { return item.id; }) : [];
      replaceCustomerCache(Portal.keys.bookings, normalized);
      replaceCustomerCache(Portal.keys.payments, normalized.map(function (booking) {
        return {
          id: booking.paymentId || ('RT-PY-' + booking.id),
          bookingId: booking.id,
          customerEmail: customerEmail,
          customerName: booking.customerName || user.name,
          serviceTitle: (booking.packageName || 'Konsultasi') + ' · ' + (booking.topic || ''),
          consultantName: booking.consultantName || '',
          date: booking.schedule && booking.schedule.date || '',
          method: String(booking.paymentReference || '').indexOf('DEMO-') === 0 ? 'Simulasi demo' : '—',
          paymentReference: booking.paymentReference || '',
          amount: Number(booking.amount || 0),
          status: booking.paymentStatus || 'pending',
          createdAt: booking.createdAt || ''
        };
      }));
      return normalized;
    }
  };

  if (integrationWarnings.length) {
    var notice = document.getElementById('integrationNotice');
    if (notice) {
      notice.hidden = false;
      notice.textContent = integrationWarnings.join(' ');
    }
  }

  var $ = function (selector, root) { return (root || document).querySelector(selector); };
  var $$ = function (selector, root) { return Array.prototype.slice.call((root || document).querySelectorAll(selector)); };
  var currentView = 'dashboard';
  var currentScheduleFilter = 'all';
  var currentHistoryFilter = 'all';
  var currentPaymentFilter = 'all';
  var bookingStep = 1;
  var bookingDraft = null;
  var editingBookingId = null;
  var selectedPackage = 'single';
  var selectedConsultantId = '';
  var favoriteMutations = new Set();
  var selectedTime = '';
  var availabilityChecked = false;
  var pendingPaymentBookingId = null;
  var packageSessionBookingId = null;
  var packageSessionNumber = null;
  var bookingMode = 'new';
  var calendarCursor = new Date();
  calendarCursor.setDate(1);
  var calendarRequestId = 0;
  var calendarRows = {};
  var calendarLoading = false;
  var calendarError = '';

  var PACKAGES = {
    single: { id: 'single', name: 'Sesi tunggal', price: 250000, duration: '60 menit', durationMinutes: 60, sessions: '1 sesi', sessionCount: 1 },
    four: { id: 'four', name: 'Paket 4 sesi', price: 850000, duration: '60 menit per sesi', durationMinutes: 60, sessions: '4 sesi', sessionCount: 4 },
    couple: { id: 'couple', name: 'Konseling pasangan', price: 400000, duration: '90 menit', durationMinutes: 90, sessions: '1 sesi', sessionCount: 1 }
  };

  // Kategori topik menjadi kunci pencocokan kebutuhan customer dengan konsultan.
  // Portal Admin nantinya mengelola topicIds pada setiap profil konsultan.
  var TOPIC_IDS = {
    'Kecemasan dan stres': 'anxiety_stress',
    'Suasana hati dan duka': 'mood_grief',
    'Hubungan dan keluarga': 'relationships_family',
    'Anak dan remaja': 'child_adolescent',
    'Karier dan arah hidup': 'career_life_direction',
    'Asesmen psikologis': 'psychological_assessment',
    'Kesehatan mental umum': 'general_mental_health',
    'Adiksi dan kebiasaan kompulsif': 'addiction',
    'Keluhan psikosomatik': 'psychosomatic',
    'Gangguan tidur dan keluhan saraf': 'sleep_neurological',
    'Kehamilan dan pascamelahirkan': 'perinatal'
  };

  // Daftar awal mengikuti direktori konsultan yang ada pada halaman utama.
  // Portal Admin dapat memperbarui data ini melalui koleksi shared consultants.
  function consultants() { return Portal.list(Portal.keys.consultants); }
  function getConsultant(id) {
    return consultants().find(function (item) { return item.id === id; }) || null;
  }
  function topicIdForLabel(label) { return TOPIC_IDS[label] || ''; }
  function consultantTopicIds(item) {
    if (Array.isArray(item.topicIds)) return item.topicIds;
    if (Array.isArray(item.topics)) return item.topics.map(function (topic) { return TOPIC_IDS[topic] || topic; });
    return [];
  }
  function eligibleConsultantsForTopic(topicLabel) {
    var topicId = topicIdForLabel(topicLabel);
    if (!topicId) return [];
    return consultants().filter(function (item) {
      var active = item.active !== false && item.isActive !== false && item.bookingEnabled !== false && item.status !== 'inactive';
      return active && consultantTopicIds(item).indexOf(topicId) >= 0;
    });
  }
  function allBookings() { return Portal.getBookings(customerEmail); }
  function allPayments() { return Portal.getPayments(customerEmail); }
  function allNotifications() { return Portal.getNotifications(customerEmail).sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); }); }
  function allFavorites() { return Portal.getFavorites(customerEmail); }
  function escapeHTML(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (char) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char];
    });
  }
  function avatarMarkup(item, className) {
    var text = escapeHTML(item.initials || initials(item.name));
    var photo = item.photoUrl ? escapeHTML(item.photoUrl) : '';
    return '<span class="' + className + '"><span class="avatar-initials">' + text + '</span>' +
      (photo ? '<img src="' + photo + '" alt="" loading="lazy" decoding="async">' : '') + '</span>';
  }
  function bindAvatarImages(root) {
    if (!root) return;
    root.querySelectorAll('.consultant-avatar img, .favorite-avatar img').forEach(function (img) {
      img.addEventListener('error', function () { img.remove(); }, { once: true });
    });
  }
  function money(value) { return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(value || 0)); }
  function dateISO(date) {
    var d = date || new Date();
    var y = d.getFullYear(); var m = String(d.getMonth() + 1).padStart(2, '0'); var day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }
  function tomorrowISO() { var d = new Date(); d.setDate(d.getDate() + 1); return dateISO(d); }
  function formatDate(value, options) {
    if (!value) return '-';
    var d = new Date(value + (String(value).length === 10 ? 'T00:00:00' : ''));
    if (Number.isNaN(d.getTime())) return value;
    return new Intl.DateTimeFormat('id-ID', options || { day: 'numeric', month: 'long', year: 'numeric' }).format(d);
  }
  function clockToMinutes(value) {
    var match = String(value || '').match(/^(\d{1,2})[.:](\d{2})$/);
    return match ? Number(match[1]) * 60 + Number(match[2]) : 0;
  }
  function minutesToClock(value) {
    var safe = Math.max(0, Number(value) || 0);
    return String(Math.floor(safe / 60)).padStart(2, '0') + '.' + String(safe % 60).padStart(2, '0');
  }
  function durationMinutesForPackage(packageId) {
    return (PACKAGES[packageId] || PACKAGES.single).durationMinutes || 60;
  }
  function scheduleWithDuration(date, time, durationMinutes) {
    var start = clockToMinutes(time);
    var duration = Number(durationMinutes || 60);
    var end = start + duration;
    return { date: date, time: time, startTime: time, endTime: minutesToClock(end), durationMinutes: duration, label: time + '–' + minutesToClock(end) };
  }
  function scheduleRangeLabel(schedule, durationMinutes) {
    if (!schedule || !schedule.time) return '-';
    var start = schedule.startTime || schedule.time;
    var end = schedule.endTime || minutesToClock(clockToMinutes(start) + Number(schedule.durationMinutes || durationMinutes || 60));
    return start + '–' + end + ' WIB';
  }
  function bookingDurationMinutes(booking) {
    if (booking && booking.durationMinutes) return Number(booking.durationMinutes);
    var parsed = booking && String(booking.duration || '').match(/(\d+)/);
    return parsed ? Number(parsed[1]) : durationMinutesForPackage(booking && booking.packageId);
  }
  function dateTimeLabel(booking) {
    return formatDate(booking.schedule && booking.schedule.date) + (booking.schedule && booking.schedule.time ? ' · ' + scheduleRangeLabel(booking.schedule, bookingDurationMinutes(booking)) : '');
  }
  function initials(name) {
    return String(name || 'Customer').trim().split(/\s+/).slice(0, 2).map(function (part) { return part.charAt(0).toUpperCase(); }).join('');
  }
  function statusLabel(status) {
    return ({ waiting_payment: 'Menunggu pembayaran', waiting_admin: 'Menunggu konfirmasi admin', confirmed: 'Terkonfirmasi', needs_reschedule: 'Perlu pilih jadwal lain', cancelled: 'Dibatalkan', completed: 'Selesai' })[status] || 'Dalam proses';
  }
  function statusClass(status) {
    return ({ waiting_payment: 'status-pending', waiting_admin: 'status-waiting-admin', confirmed: 'status-confirmed', needs_reschedule: 'status-needs-reschedule', cancelled: 'status-cancelled', completed: 'status-completed', paid: 'status-paid', pending: 'status-pending', failed: 'status-failed' })[status] || 'status-pending';
  }
  function activeBooking(booking) { return ['waiting_payment', 'waiting_admin', 'confirmed', 'needs_reschedule'].indexOf(booking.status) >= 0; }
  function sortByDate(list) {
    return list.slice().sort(function (a, b) {
      return String((a.schedule && a.schedule.date) || '').localeCompare(String((b.schedule && b.schedule.date) || ''));
    });
  }

  function setUserText() {
    var first = String(user.name || 'Customer').trim().split(/\s+/)[0];
    ['#sidebarName', '#topbarName', '#miniName'].forEach(function (selector) { var node = $(selector); if (node) node.textContent = user.name || 'Customer'; });
    var welcome = $('#welcomeName'); if (welcome) welcome.textContent = first;
    ['#sidebarAvatar', '#topbarAvatar', '#miniAvatar', '#profileAvatar'].forEach(function (selector) { var node = $(selector); if (node) node.textContent = initials(user.name); });
    var email = $('#miniEmail'); if (email) email.textContent = user.email || '-';
  }

  function updateDateLabels() {
    var today = new Date();
    var label = $('#todayLabel');
    if (label) label.textContent = new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(today).toUpperCase();
    var year = $('#footerYear'); if (year) year.textContent = today.getFullYear();
  }

  function closeSidebar() {
    var sidebar = $('#sidebar'); var backdrop = $('#sidebarBackdrop');
    if (sidebar) sidebar.classList.remove('open');
    if (backdrop) backdrop.classList.remove('show');
  }
  function openSidebar() {
    var sidebar = $('#sidebar'); var backdrop = $('#sidebarBackdrop');
    if (sidebar) sidebar.classList.add('open');
    if (backdrop) backdrop.classList.add('show');
  }
  function showView(view) {
    var target = $('#view-' + view);
    if (!target) return;
    currentView = view;
    $$('.page-view').forEach(function (node) { node.classList.toggle('active', node === target); });
    $$('.nav-item').forEach(function (node) { node.classList.toggle('active', node.dataset.view === view); });
    var titles = { dashboard: 'Dashboard', booking: 'Buat Janji Konsultasi', schedule: 'Jadwal Konsultasi', packages: 'Paket Saya', history: 'Riwayat Konsultasi', favorites: 'Psikolog Favorit', payments: 'Pembayaran', notifications: 'Notifikasi', profile: 'Profil Saya', settings: 'Pengaturan', help: 'Pusat Bantuan' };
    var title = $('#topbarTitle'); if (title) title.textContent = titles[view] || 'Dashboard';
    closeSidebar();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function addNotification(title, body, type) {
    supabaseClient.from('rt_customer_notifications').insert({
      auth_user_id: authUser.id,
      title: title,
      body: body,
      type: type || 'info',
      is_read: false
    }).select('id, title, body, type, is_read, created_at').single().then(function (result) {
      if (result.error || !result.data) {
        console.warn('Notifikasi belum tersimpan.', result.error && result.error.code);
        return;
      }
      Portal.addNotification({
        id: result.data.id,
        customerEmail: customerEmail,
        customerName: user.name,
        title: result.data.title,
        body: result.data.body,
        type: result.data.type,
        read: result.data.is_read,
        createdAt: result.data.created_at
      });
      renderNotifications();
    });
  }

  function updateUnread() {
    var unread = allNotifications().filter(function (item) { return !item.read; }).length;
    var badge = $('#unreadCount'); if (badge) { badge.textContent = unread; badge.hidden = unread === 0; }
    var dot = $('#notificationDot'); if (dot) dot.style.display = unread ? 'block' : 'none';
  }

  function getBookingsForSchedule() {
    return sortByDate(allBookings().filter(function (booking) { return activeBooking(booking); }));
  }
  function expandedScheduledRows(bookings) {
    var rows = [];
    bookings.forEach(function (booking) {
      var entries = schedulesForBooking(booking);
      if (!entries.length) return;
      entries.forEach(function (entry) {
        var session = (booking.sessions || []).find(function (item) { return item.number === entry.sessionNumber; });
        var status = session && session.status && session.status !== 'not_scheduled' ? session.status : booking.status;
        if (status === 'waiting_payment' && booking.paymentStatus === 'paid') status = 'waiting_admin';
        rows.push(Object.assign({}, booking, {
          schedule: entry.schedule,
          durationMinutes: entry.durationMinutes,
          status: status,
          sessionNumber: entry.sessionNumber,
          meetingUrl: (session && session.meetingUrl) || booking.meetingUrl || '',
          adminNote: (session && session.adminNote) || booking.adminNote || ''
        }));
      });
    });
    return rows.sort(function (a, b) { return String(a.schedule.date + a.schedule.time).localeCompare(String(b.schedule.date + b.schedule.time)); });
  }

  function renderDashboard() {
    var bookings = allBookings();
    var payments = allPayments();
    var completed = bookings.reduce(function (sum, item) { return sum + (Array.isArray(item.sessions) ? item.sessions.filter(function (session) { return session.status === 'completed'; }).length : (item.status === 'completed' ? 1 : 0)); }, 0);
    var appointmentRows = expandedScheduledRows(bookings.filter(function (item) { return activeBooking(item); }));
    var upcoming = appointmentRows.filter(function (item) { return ['confirmed', 'waiting_admin', 'needs_reschedule'].indexOf(item.status) >= 0; }).length;
    var waiting = appointmentRows.filter(function (item) { return item.status === 'waiting_admin'; }).length;
    var paid = payments.filter(function (item) { return item.status === 'paid'; }).length;
    $('#statCompleted').textContent = completed;
    $('#statUpcoming').textContent = upcoming;
    $('#statWaiting').textContent = waiting;
    $('#statPaid').textContent = paid;

    var next = expandedScheduledRows(bookings.filter(function (item) { return activeBooking(item); })).filter(function (item) { return item.schedule && item.schedule.date >= dateISO(new Date()); }).sort(function (a, b) { return String(a.schedule.date + a.schedule.time).localeCompare(String(b.schedule.date + b.schedule.time)); })[0];
    var nextWrap = $('#nextAppointment');
    if (nextWrap) {
      if (!next) {
        nextWrap.innerHTML = '<div class="empty-state"><strong>Belum ada jadwal konsultasi</strong>Buat janji untuk memilih konsultan dan waktu konsultasi.</div><button class="primary-button" type="button" data-start-booking>＋ Buat janji konsultasi</button>';
      } else {
        var status = statusLabel(next.status);
        var meeting = next.meetingUrl && /^https:\/\//i.test(next.meetingUrl) ? '<a class="zoom-link-button" href="' + escapeHTML(next.meetingUrl) + '" target="_blank" rel="noopener">Buka tautan Zoom ↗</a>' : (next.method === 'Video call' && next.status === 'confirmed' ? '<div class="data-card-note">Tautan Zoom akan ditampilkan setelah admin/konsultan menambahkannya.</div>' : '');
        nextWrap.innerHTML = '<div class="appointment-card"><div class="appointment-date"><strong>' + escapeHTML(new Date(next.schedule.date + 'T00:00:00').getDate()) + '</strong><span>' + escapeHTML(new Intl.DateTimeFormat('id-ID', { month: 'short' }).format(new Date(next.schedule.date + 'T00:00:00')).toUpperCase()) + '</span><small>' + escapeHTML(new Date(next.schedule.date + 'T00:00:00').getFullYear()) + '</small></div><div class="appointment-info"><div class="appointment-status">● ' + escapeHTML(status) + '</div><h4>' + escapeHTML(next.packageName + ' · ' + next.topic) + '</h4><div class="doctor-line"><div class="avatar doctor-avatar">' + escapeHTML(initials(next.consultantName)) + '</div><div><strong>' + escapeHTML(next.consultantName) + '</strong><span>' + escapeHTML(next.specialty || '') + '</span></div></div><div class="appointment-meta"><span>◷ ' + escapeHTML(scheduleRangeLabel(next.schedule, next.durationMinutes || bookingDurationMinutes(next))) + '</span><span>▣ ' + escapeHTML(next.method) + '</span><span>⌛ ' + escapeHTML((next.durationMinutes || bookingDurationMinutes(next)) + ' menit') + '</span></div>' + meeting + '</div><button class="outline-button" type="button" data-booking-detail="' + escapeHTML(next.id) + '">Detail</button></div>';
      }
    }

    var activity = $('#dashboardActivity');
    if (activity) {
      var recent = allNotifications().slice(0, 3);
      activity.innerHTML = recent.length ? recent.map(function (item) {
        var icon = item.type === 'payment' ? '▤' : item.type === 'schedule' ? '▦' : '♡';
        return '<div class="activity-item"><span class="activity-symbol activity-blue">' + icon + '</span><div><strong>' + escapeHTML(item.title) + '</strong><p>' + escapeHTML(item.body) + '</p><small>' + escapeHTML(formatDate((item.createdAt || '').slice(0, 10))) + '</small></div><span class="activity-tag">' + (item.read ? 'Dibaca' : 'Baru') + '</span></div>';
      }).join('') : '<div class="empty-state">Belum ada aktivitas terbaru.</div>';
    }

    var progress = $('#bookingProgress');
    if (progress) {
      var latest = sortByDate(bookings.filter(function (item) { return activeBooking(item); })).slice(-1)[0];
      if (!latest) progress.innerHTML = '<div class="booking-progress-empty">Status proses pemesanan akan muncul setelah kamu membuat janji konsultasi.</div>';
      else {
        var nodes = [
          { label: 'Pemesanan', done: true },
          { label: 'Pembayaran', done: latest.paymentStatus === 'paid' },
          { label: 'Persetujuan admin', done: latest.status === 'confirmed' || latest.status === 'completed' },
          { label: 'Konsultasi', done: latest.status === 'completed' }
        ];
        progress.innerHTML = '<div class="booking-progress-track">' + nodes.map(function (node, index) { return (index ? '<i class="booking-progress-line"></i>' : '') + '<div class="booking-progress-node ' + (node.done ? 'done' : '') + '"><span>' + (node.done ? '✓' : index + 1) + '</span><small>' + node.label + '</small></div>'; }).join('') + '</div><p class="progress-description">' + escapeHTML(latest.id) + ' · ' + escapeHTML(statusLabel(latest.status)) + '</p>';
      }
    }
    var completeness = [user.name, user.email, user.phone, user.birth, user.city].filter(Boolean).length * 20;
    $('#profileCompletion').textContent = completeness + '%';
    $('#profileCompletionBar').style.width = completeness + '%';
  }

  function renderScheduleList(filter) {
    var list = $('#scheduleList'); if (!list) return;
    var rows = expandedScheduledRows(getBookingsForSchedule()).filter(function (item) { return filter === 'all' || item.status === filter; });
    if (!rows.length) { list.innerHTML = '<div class="empty-state"><strong>Belum ada jadwal pada kategori ini</strong>Jadwal baru akan muncul setelah pemesanan dibuat.</div>'; return; }
    list.innerHTML = rows.map(function (item) {
      var date = new Date(item.schedule.date + 'T00:00:00');
      var actions = '<button class="outline-button" type="button" data-booking-detail="' + escapeHTML(item.id) + '">Detail</button>';
      if (item.status === 'needs_reschedule') actions += '<button class="primary-button" type="button" data-reschedule="' + escapeHTML(item.id) + '">Pilih jadwal lain</button>';
      if (item.status === 'waiting_payment') actions += '<button class="primary-button" type="button" data-resume-payment="' + escapeHTML(item.id) + '">Lanjut bayar</button>';
      var meeting = item.meetingUrl && /^https:\/\//i.test(item.meetingUrl) ? '<a class="zoom-link-button" href="' + escapeHTML(item.meetingUrl) + '" target="_blank" rel="noopener">Buka Zoom ↗</a>' : (item.status === 'confirmed' && item.method === 'Video call' ? '<div class="data-card-note">Tautan Zoom belum tersedia. Periksa kembali mendekati waktu konsultasi.</div>' : '');
      var note = item.adminNote ? '<div class="data-card-note">' + escapeHTML(item.adminNote) + '</div>' : '';
      var sessionLabel = item.sessionNumber ? ' · Sesi ' + item.sessionNumber : '';
      return '<article class="data-card"><div class="appointment-date"><strong>' + date.getDate() + '</strong><span>' + escapeHTML(new Intl.DateTimeFormat('id-ID', { month: 'short' }).format(date).toUpperCase()) + '</span><small>' + date.getFullYear() + '</small></div><div class="data-card-main"><h3>' + escapeHTML(item.packageName + sessionLabel + ' · ' + item.topic) + '</h3><p>' + escapeHTML(item.consultantName) + ' · ' + escapeHTML(item.specialty || '') + '</p><div class="data-card-meta"><span>◷ ' + escapeHTML(scheduleRangeLabel(item.schedule, item.durationMinutes)) + '</span><span>▣ ' + escapeHTML(item.method) + '</span><span>⌛ ' + escapeHTML(item.durationMinutes + ' menit') + '</span></div><small class="muted">Kode: ' + escapeHTML(item.id) + '</small>' + note + meeting + '</div><div class="data-card-actions"><span class="status-pill ' + statusClass(item.status) + '">' + escapeHTML(statusLabel(item.status)) + '</span>' + actions + '</div></article>';
    }).join('');
  }

  function renderHistory(filter) {
    var list = $('#historyList'); if (!list) return;
    var rows = allBookings().filter(function (item) { return filter === 'all' || item.status === filter; }).sort(function (a, b) { return String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt)); });
    if (!rows.length) { list.innerHTML = '<div class="empty-state"><strong>Belum ada riwayat konsultasi</strong>Riwayat pemesanan akan tersimpan di sini.</div>'; return; }
    list.innerHTML = rows.map(function (item) {
      return '<article class="data-card"><div class="activity-symbol ' + (item.status === 'completed' ? 'activity-green' : 'activity-blue') + '">' + (item.status === 'completed' ? '✓' : '◷') + '</div><div class="data-card-main"><h3>' + escapeHTML(item.packageName + ' · ' + item.topic) + '</h3><p>' + escapeHTML(item.consultantName) + '</p><div class="data-card-meta"><span>▦ ' + escapeHTML(dateTimeLabel(item)) + '</span><span>▣ ' + escapeHTML(item.method) + '</span><span>Rp ' + Number(item.amount || 0).toLocaleString('id-ID') + '</span></div><small class="muted">Kode: ' + escapeHTML(item.id) + '</small></div><div class="data-card-actions"><span class="status-pill ' + statusClass(item.status) + '">' + escapeHTML(statusLabel(item.status)) + '</span><button class="outline-button" type="button" data-booking-detail="' + escapeHTML(item.id) + '">Detail</button></div></article>';
    }).join('');
  }

  function ensurePackageSessions(booking) {
    if (!booking || booking.packageId !== 'four') return [];
    if (!Array.isArray(booking.sessions) || !booking.sessions.length) {
      booking.sessions = Array.from({ length: 4 }, function (_, index) {
        return { id: Portal.createId('RT-SS'), number: index + 1, durationMinutes: 60, schedule: index === 0 ? (booking.schedule || null) : null, status: index === 0 ? (booking.paymentStatus === 'paid' ? (booking.status === 'confirmed' ? 'confirmed' : 'waiting_admin') : 'waiting_payment') : 'not_scheduled', meetingUrl: '', adminNote: '', completedAt: '' };
      });
      Portal.saveBooking(booking);
    }
    var scheduled = booking.sessions.filter(function (session) { return !!session.schedule; }).length;
    var completed = booking.sessions.filter(function (session) { return session.status === 'completed'; }).length;
    booking.sessionPlan = { totalSessions: 4, scheduledSessions: scheduled, completedSessions: completed, unscheduledSessions: 4 - scheduled, remainingSessions: 4 - completed };
    return booking.sessions;
  }
  function packageSessionStatusLabel(status) {
    return ({ waiting_payment: 'Menunggu pembayaran', waiting_admin: 'Menunggu konfirmasi admin', confirmed: 'Terkonfirmasi', completed: 'Selesai', not_scheduled: 'Belum dijadwalkan', cancelled: 'Dibatalkan' })[status] || 'Dalam proses';
  }
  function renderPackages() {
    var list = $('#packageList'); if (!list) return;
    var packages = allBookings().filter(function (booking) { return booking.packageId === 'four'; }).sort(function (a, b) { return String(b.createdAt || '').localeCompare(String(a.createdAt || '')); });
    if (!packages.length) {
      list.innerHTML = '<div class="empty-state"><strong>Belum ada paket konsultasi</strong>Jika membeli Paket 4 Sesi, seluruh hak sesi dan jadwalnya akan dikelola di halaman ini.</div>';
      return;
    }
    list.innerHTML = packages.map(function (booking) {
      var sessions = ensurePackageSessions(booking);
      var scheduled = sessions.filter(function (session) { return !!session.schedule; }).length;
      var completed = sessions.filter(function (session) { return session.status === 'completed'; }).length;
      var unscheduled = sessions.filter(function (session) { return !session.schedule && session.status !== 'cancelled'; }).length;
      var sessionCards = sessions.map(function (session) {
        var scheduleText = session.schedule ? formatDate(session.schedule.date) + ' · ' + scheduleRangeLabel(session.schedule, session.durationMinutes || 60) : 'Pilih tanggal dan jam konsultasi';
        var canSchedule = booking.paymentStatus === 'paid' && !session.schedule && session.status === 'not_scheduled' && booking.status !== 'cancelled';
        var link = session.meetingUrl && /^https:\/\//i.test(session.meetingUrl) ? '<a class="zoom-link-button" href="' + escapeHTML(session.meetingUrl) + '" target="_blank" rel="noopener">Buka Zoom ↗</a>' : '';
        var action = canSchedule ? '<button class="outline-button" type="button" data-schedule-package-session="' + escapeHTML(booking.id) + '" data-session-number="' + session.number + '">Jadwalkan sesi</button>' : '';
        return '<div class="package-session-row"><div class="package-session-number">' + session.number + '</div><div class="package-session-copy"><strong>Sesi ' + session.number + '</strong><span>' + escapeHTML(scheduleText) + '</span><small>' + escapeHTML(packageSessionStatusLabel(session.status)) + '</small>' + link + '</div><div class="package-session-action">' + action + '</div></div>';
      }).join('');
      return '<article class="package-card"><div class="package-card-head"><div><span class="section-kicker">PAKET KONSULTASI</span><h3>' + escapeHTML(booking.packageName) + '</h3><p>' + escapeHTML(booking.consultantName) + ' · ' + escapeHTML(booking.topic) + '</p></div><span class="status-pill ' + statusClass(booking.status) + '">' + escapeHTML(statusLabel(booking.status)) + '</span></div><div class="package-metrics"><div><strong>4</strong><span>Total sesi</span></div><div><strong>' + scheduled + '</strong><span>Terjadwal</span></div><div><strong>' + completed + '</strong><span>Selesai</span></div><div><strong>' + unscheduled + '</strong><span>Belum dijadwalkan</span></div></div><div class="package-progress"><span style="width:' + Math.round((completed / 4) * 100) + '%"></span></div><div class="package-session-list">' + sessionCards + '</div><div class="package-card-foot"><span>Transaksi: ' + escapeHTML(booking.id) + '</span><strong>' + (booking.paymentStatus === 'paid' ? 'Pembayaran lunas · ' + money(booking.amount) : 'Pembayaran belum lunas · ' + money(booking.amount)) + '</strong></div></article>';
    }).join('');
  }
  function startPackageSessionBooking(bookingId, sessionNumber) {
    var booking = allBookings().find(function (item) { return item.id === bookingId; });
    var number = Number(sessionNumber);
    if (!booking || booking.packageId !== 'four' || booking.paymentStatus !== 'paid' || number < 2 || number > 4) {
      openModal('Sesi belum dapat dijadwalkan', '<p>Pastikan paket empat sesi sudah berstatus lunas dan sesi yang dipilih masih tersedia.</p>');
      return;
    }
    var sessions = ensurePackageSessions(booking);
    var session = sessions.find(function (item) { return Number(item.number) === number; });
    if (!session || session.schedule || session.status !== 'not_scheduled') {
      openModal('Sesi sudah memiliki jadwal', '<p>Muat ulang halaman Paket Saya untuk melihat jadwal terbaru.</p>');
      return;
    }

    packageSessionBookingId = booking.id;
    packageSessionNumber = number;
    bookingDraft = booking;
    editingBookingId = null;
    selectedPackage = 'four';
    selectedConsultantId = booking.consultantId;
    selectedTime = '';
    availabilityChecked = false;
    $('#bookingTopic').value = booking.topic;
    $('#bookingDate').value = tomorrowISO();
    setCalendarCursorFromValue($('#bookingDate').value);
    var methodChoice = $('input[name="consultMethod"][value="' + booking.method + '"]');
    if (methodChoice) methodChoice.checked = true;
    $$('.method-choice').forEach(function (label) { label.classList.toggle('selected', !!$('input', label).checked); });
    setPackage('four');
    $('#packageSessionNotice').hidden = false;
    $('#packageSessionNotice').innerHTML = '<strong>Menjadwalkan sesi ' + number + ' dari 4</strong><span>Paket sudah dibayar melalui simulasi demo. Pilih tanggal dan jam sesuai keinginanmu. Tidak ada pembayaran tambahan.</span>';
    $('#cancelBookingFlow').hidden = true;
    $$('[data-booking-back="2"]').forEach(function (button) { button.hidden = true; });
    goToBookingStep(3);
    showView('booking');
  }

  async function savePackageSessionSchedule() {
    if (!packageSessionBookingId || !packageSessionNumber || !selectedTime || !availabilityChecked) {
      goToBookingStep(3);
      return;
    }
    var confirmButton = $('#confirmBooking');
    if (confirmButton) { confirmButton.disabled = true; confirmButton.textContent = 'Menyimpan jadwal sesi...'; }
    try {
      var result = await supabaseClient.rpc('rt_web_customer_schedule_package_session_v1', {
        p_kode: packageSessionBookingId,
        p_session_number: packageSessionNumber,
        p_tanggal: $('#bookingDate').value,
        p_jam_mulai: selectedTime.replace('.', ':')
      });
      if (result.error) throw result.error;

      var current = allBookings().find(function (item) { return item.id === packageSessionBookingId; });
      if (current && result.data && Array.isArray(result.data.sessions)) {
        current.sessions = result.data.sessions;
        current.paymentStatus = 'paid';
        current.paymentReference = current.paymentReference || '';
        var scheduled = current.sessions.filter(function (item) { return !!item.schedule; }).length;
        var completed = current.sessions.filter(function (item) { return item.status === 'completed'; }).length;
        current.sessionPlan = { totalSessions: 4, scheduledSessions: scheduled, completedSessions: completed, unscheduledSessions: 4 - scheduled, remainingSessions: 4 - completed };
        Portal.saveBooking(current);
      }

      try {
        await window.RuangTenangCustomer.refreshSessionData();
      } catch (refreshError) {
        var notice = document.getElementById('integrationNotice');
        if (notice) {
          notice.hidden = false;
          notice.textContent = 'Jadwal sesi berhasil disimpan. Muat ulang halaman untuk melihat pembaruan terbaru.';
        }
      }

      var savedId = packageSessionBookingId;
      var savedNumber = packageSessionNumber;
      packageSessionBookingId = null;
      packageSessionNumber = null;
      bookingDraft = null;
      selectedTime = '';
      availabilityChecked = false;
      showView('packages');
      renderAll();
      openModal('Jadwal sesi berhasil disimpan', '<p>Sesi ' + savedNumber + ' dari paket ' + escapeHTML(savedId) + ' berhasil disimpan.</p><p>Slot ini sekarang terkunci dan tidak dapat dipilih customer lain.</p>');
    } catch (error) {
      openModal('Jadwal sesi belum tersimpan', '<p>' + escapeHTML(friendlyErrorMessage(error, 'Jadwal sesi belum berhasil disimpan. Silakan periksa pilihan tanggal dan jam, lalu coba kembali.')) + '</p><p>Jadwal belum dikunci. Silakan coba kembali.</p>');
    } finally {
      if (confirmButton) { confirmButton.disabled = false; confirmButton.textContent = 'Simpan jadwal sesi'; }
    }
  }
  function renderFavorites() {
    var list = $('#favoriteList'); if (!list) return;
    var favorites = allFavorites();
    if (!favorites.length) { list.innerHTML = '<div class="empty-state"><strong>Belum ada konsultan favorit</strong>Simpan konsultan dari pilihan saat membuat janji konsultasi.</div>'; return; }
    list.innerHTML = favorites.map(function (item) {
      var linkedConsultant = getConsultant(item.consultantId || item.id);
      var avatarItem = Object.assign({}, item, {
        initials: initials(item.name),
        photoUrl: item.photoUrl || (linkedConsultant && linkedConsultant.photoUrl) || ''
      });
      return '<article class="favorite-card">' + avatarMarkup(avatarItem, 'favorite-avatar') + '<h3>' + escapeHTML(item.name) + '</h3><p>' + escapeHTML(item.specialty || '') + '</p><p>' + escapeHTML(item.focus || '') + '</p><button class="outline-button" type="button" data-remove-favorite="' + escapeHTML(item.id) + '">Hapus dari favorit</button><button class="text-button favorite-book" type="button" data-book-consultant="' + escapeHTML(item.consultantId) + '">Buat janji dengan konsultan ini →</button></article>';
    }).join('');
    bindAvatarImages(list);
  }

  function renderNotifications() {
    var list = $('#notificationList'); if (!list) return;
    var items = allNotifications();
    if (!items.length) { list.innerHTML = '<div class="empty-state"><strong>Belum ada notifikasi</strong>Pembaruan akun dan pemesanan akan muncul di sini.</div>'; updateUnread(); return; }
    list.innerHTML = items.map(function (item) {
      var icon = item.type === 'payment' ? '✓' : item.type === 'schedule' ? '▦' : '♡';
      return '<article class="notification-item ' + (!item.read ? 'unread' : '') + '"><span class="notification-icon">' + icon + '</span><div class="notification-copy"><strong>' + escapeHTML(item.title) + '</strong><p>' + escapeHTML(item.body) + '</p><small>' + escapeHTML(formatDate((item.createdAt || '').slice(0, 10))) + '</small></div>' + (!item.read ? '<button class="notification-read-button" type="button" data-read-notification="' + escapeHTML(item.id) + '">Tandai dibaca</button>' : '<span class="activity-tag">Dibaca</span>') + '</article>';
    }).join('');
    updateUnread();
  }

  function renderPayments(filter) {
    var body = $('#paymentTableBody'); if (!body) return;
    var payments = allPayments().sort(function (a, b) { return String(b.createdAt || '').localeCompare(String(a.createdAt || '')); });
    var paid = payments.filter(function (item) { return item.status === 'paid'; });
    var pending = payments.filter(function (item) { return item.status === 'pending'; });
    $('#paymentTotalPaid').textContent = money(paid.reduce(function (sum, item) { return sum + Number(item.amount || 0); }, 0));
    $('#paymentCountPaid').textContent = paid.length + ' transaksi';
    $('#paymentTotalPending').textContent = money(pending.reduce(function (sum, item) { return sum + Number(item.amount || 0); }, 0));
    $('#paymentCountPending').textContent = pending.length + ' transaksi';
    var rows = payments.filter(function (item) { return filter === 'all' || item.status === filter; });
    if (!rows.length) { body.innerHTML = '<tr><td colspan="6"><div class="empty-state">Tidak ada transaksi pada status ini.</div></td></tr>'; return; }
    body.innerHTML = rows.map(function (item) {
      var isDemoPayment = String(item.paymentReference || '').indexOf('DEMO-') === 0 || item.method === 'Simulasi demo';
      var label = item.status === 'paid' && isDemoPayment ? 'Lunas · Demo' : (({ paid: 'Berhasil', pending: 'Menunggu', failed: 'Gagal', cancelled: 'Dibatalkan' })[item.status] || item.status);
      return '<tr><td><div class="transaction-name"><strong>' + escapeHTML(item.serviceTitle || 'Konsultasi RuangTenang') + '</strong><small>' + escapeHTML(item.id) + ' · ' + escapeHTML(item.consultantName || '') + '</small></div></td><td>' + escapeHTML(formatDate(item.date)) + '</td><td>' + escapeHTML(item.method || 'QRIS') + '</td><td class="amount-cell">' + money(item.amount) + '</td><td><span class="status-pill ' + statusClass(item.status) + '">' + escapeHTML(label) + '</span></td><td><button class="table-action" type="button" data-payment-detail="' + escapeHTML(item.id) + '">Detail</button></td></tr>';
    }).join('');
  }

  function renderAll() {
    renderDashboard();
    renderScheduleList(currentScheduleFilter);
    renderPackages();
    renderHistory(currentHistoryFilter);
    renderFavorites();
    renderNotifications();
    renderPayments(currentPaymentFilter);
  }

  // ===== BOOKING WIZARD =====
  function getPackage() { return PACKAGES[selectedPackage] || PACKAGES.single; }
  function selectedConsultant() {
    var eligible = eligibleConsultantsForTopic($('#bookingTopic') ? $('#bookingTopic').value : (bookingDraft && bookingDraft.topic));
    return eligible.find(function (item) { return item.id === selectedConsultantId; }) || eligible[0] || null;
  }
  function updateBookingSummary() {
    var pack = getPackage(); var consultant = selectedConsultant();
    var currentSchedule = packageSessionBookingId ? (selectedTime ? scheduleWithDuration($('#bookingDate').value, selectedTime, currentSessionDurationMinutes()) : null) : (bookingDraft && bookingDraft.schedule ? bookingDraft.schedule : (selectedTime ? scheduleWithDuration($('#bookingDate').value, selectedTime, currentSessionDurationMinutes()) : null));
    var rows = [
      ['Topik', bookingDraft && bookingDraft.topic || $('#bookingTopic').value],
      ['Paket', pack.name],
      ['Metode', bookingDraft && bookingDraft.method || ($('input[name="consultMethod"]:checked') || {}).value || 'Video call'],
      ['Konsultan', consultant ? consultant.name : 'Belum tersedia'],
      [packageSessionBookingId ? 'Sesi' : 'Jadwal', packageSessionBookingId ? ('Sesi ' + packageSessionNumber + ' dari 4') : (currentSchedule ? formatDate(currentSchedule.date) + ' · ' + scheduleRangeLabel(currentSchedule, currentSessionDurationMinutes()) : 'Belum dipilih')]
    ];
    var container = $('#liveBookingSummary');
    if (container) container.innerHTML = rows.map(function (row) { return '<div class="live-summary-row"><span>' + escapeHTML(row[0]) + '</span><strong>' + escapeHTML(row[1]) + '</strong></div>'; }).join('');
    var total = $('#liveBookingTotal'); if (total) total.textContent = packageSessionBookingId ? 'Rp0' : money(pack.price);
    var totalLabel = $('.summary-total span'); if (totalLabel) totalLabel.textContent = packageSessionBookingId ? 'Biaya tambahan' : 'Estimasi total';
    var notice = $('#packageSessionNotice'); if (notice) notice.hidden = !packageSessionBookingId;
  }
  function setPackage(packageId) {
    if (!PACKAGES[packageId]) return;
    selectedPackage = packageId;
    $$('.package-choice').forEach(function (button) {
      var active = button.dataset.package === packageId;
      button.classList.toggle('selected', active); button.setAttribute('aria-pressed', String(active));
    });
    updateBookingSummary();
  }
  function renderConsultantChoices() {
    var container = $('#consultantOptions'); if (!container) return;
    var topic = $('#bookingTopic') ? $('#bookingTopic').value : '';
    var eligible = eligibleConsultantsForTopic(topic);
    if (!eligible.some(function (item) { return item.id === selectedConsultantId; })) selectedConsultantId = eligible.length ? eligible[0].id : '';
    if (!eligible.length) {
      container.innerHTML = '<div class="consultant-empty"><strong>Belum ada konsultan yang tersedia untuk topik ini.</strong><span>Silakan pilih topik lain atau hubungi admin RuangTenang untuk mendapatkan bantuan.</span></div>';
      return;
    }
    var topicText = $('#bookingTopic').selectedOptions && $('#bookingTopic').selectedOptions[0] ? $('#bookingTopic').selectedOptions[0].textContent : topic;
    container.innerHTML = '<div class="consultant-match-note"><strong>Konsultan yang sesuai dengan kebutuhanmu</strong><span>Daftar ini difilter berdasarkan topik “' + escapeHTML(topicText) + '”. Konsultan di luar kategori ini tidak ditampilkan.</span></div>' + eligible.map(function (item, index) {
      var selected = item.id === selectedConsultantId;
      var favorite = allFavorites().some(function (saved) { return saved.consultantId === item.id; });
      var badge = index === 0 ? '<em>Sesuai topik</em>' : '';
      return '<div class="consultant-choice-wrap"><button class="consultant-choice ' + (selected ? 'selected' : '') + '" type="button" data-select-consultant="' + escapeHTML(item.id) + '" aria-pressed="' + selected + '">' + avatarMarkup(item, 'consultant-avatar') + '<span class="consultant-choice-copy"><strong>' + escapeHTML(item.name) + '</strong>' + badge + '<span>' + escapeHTML(item.specialty || '') + '</span><small>' + escapeHTML(item.focus || '') + (item.experience ? ' · ' + escapeHTML(item.experience) : '') + '</small></span><span class="consultant-choice-mark">' + (selected ? '✓' : '') + '</span></button><button class="favorite-toggle-button" type="button" data-favorite-consultant="' + escapeHTML(item.id) + '" aria-label="' + (favorite ? 'Hapus dari favorit' : 'Simpan ke favorit') + '">' + (favorite ? '♥' : '♡') + '</button></div>';
    }).join('');
    bindAvatarImages(container);
  }
  function schedulesForBooking(item) {
    if (Array.isArray(item.sessions) && item.sessions.length) {
      return item.sessions.filter(function (session) { return session.schedule && session.schedule.date && session.schedule.time && ['cancelled', 'not_scheduled'].indexOf(session.status) < 0; }).map(function (session) {
        return { schedule: session.schedule, durationMinutes: Number(session.durationMinutes || session.schedule.durationMinutes || bookingDurationMinutes(item)), sessionNumber: session.number };
      });
    }
    return item.schedule && item.schedule.date && item.schedule.time ? [{ schedule: item.schedule, durationMinutes: bookingDurationMinutes(item), sessionNumber: 1 }] : [];
  }
  function slotIsBooked(date, time, consultantId, ignoreId, ignoreSessionNumber) {
    var candidateStart = clockToMinutes(time);
    var candidateEnd = candidateStart + (packageSessionBookingId || editingBookingId ? currentSessionDurationMinutes() : durationMinutesForPackage(selectedPackage));
    return allBookings().some(function (item) {
      if (item.consultantId !== consultantId || item.status === 'cancelled') return false;
      if (item.id === ignoreId && ignoreSessionNumber == null) return false;
      return schedulesForBooking(item).some(function (entry) {
        if (item.id === ignoreId && ignoreSessionNumber != null && entry.sessionNumber === Number(ignoreSessionNumber)) return false;
        if (!entry.schedule || entry.schedule.date !== date) return false;
        var start = clockToMinutes(entry.schedule.startTime || entry.schedule.time);
        var end = clockToMinutes(entry.schedule.endTime || minutesToClock(start + entry.durationMinutes));
        return candidateStart < end && start < candidateEnd;
      });
    });
  }
  function currentSessionDurationMinutes() {
    if (packageSessionBookingId) {
      var packageBooking = allBookings().find(function (item) { return item.id === packageSessionBookingId; });
      return packageBooking ? bookingDurationMinutes(packageBooking) : 60;
    }
    if (editingBookingId) {
      var editing = allBookings().find(function (item) { return item.id === editingBookingId; });
      if (editing) return bookingDurationMinutes(editing);
    }
    return durationMinutesForPackage(selectedPackage);
  }
  function setCalendarCursorFromValue(value) {
    var date = value ? new Date(value + 'T00:00:00') : new Date();
    if (Number.isNaN(date.getTime())) date = new Date();
    calendarCursor = new Date(date.getFullYear(), date.getMonth(), 1);
  }
  function calendarBounds() {
    var min = new Date(); min.setHours(0, 0, 0, 0); min.setDate(min.getDate() + 1);
    var max = new Date(); max.setHours(0, 0, 0, 0); max.setDate(max.getDate() + 90);
    return { min: dateISO(min), max: dateISO(max) };
  }
  function calendarMonthStart(value) { return new Date(value.getFullYear(), value.getMonth(), 1); }
  function calendarMonthKey(value) { return value.getFullYear() * 12 + value.getMonth(); }
  function normalizeCalendarStatus(value) {
    value = String(value || '').toLowerCase();
    if (value === 'available' || value === 'tersedia') return 'available';
    if (value === 'full' || value === 'penuh') return 'full';
    return 'unavailable';
  }
  function renderBookingCalendarGrid() {
    var grid = $('#bookingCalendarDays');
    if (!grid) return;
    var month = calendarMonthStart(calendarCursor);
    var title = $('#bookingCalendarMonth');
    if (title) title.textContent = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(month);
    var bounds = calendarBounds();
    var previous = $('[data-calendar-prev]');
    var next = $('[data-calendar-next]');
    var minMonth = calendarMonthKey(new Date(bounds.min + 'T00:00:00'));
    var maxMonth = calendarMonthKey(new Date(bounds.max + 'T00:00:00'));
    if (previous) previous.disabled = calendarMonthKey(month) <= minMonth;
    if (next) next.disabled = calendarMonthKey(month) >= maxMonth;

    var offset = (month.getDay() + 6) % 7;
    var daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    var html = '';
    for (var blank = 0; blank < offset; blank++) html += '<span class="calendar-empty" aria-hidden="true"></span>';
    var selectedDate = $('#bookingDate') ? $('#bookingDate').value : '';
    for (var day = 1; day <= daysInMonth; day++) {
      var date = new Date(month.getFullYear(), month.getMonth(), day);
      var iso = dateISO(date);
      var inRange = iso >= bounds.min && iso <= bounds.max;
      var info = calendarRows[iso] || null;
      var status = !inRange ? 'unavailable' : (calendarLoading ? 'loading' : (calendarError ? 'error' : normalizeCalendarStatus(info && info.status)));
      var count = Number(info && (info.tersedia != null ? info.tersedia : (info.available_slots != null ? info.available_slots : info.available)) || 0);
      if (status === 'available' && count < 1) status = 'unavailable';
      var disabled = status !== 'available';
      var isSelected = selectedDate === iso;
      var statusText = status === 'available' ? (count + ' slot') : status === 'full' ? 'Penuh' : status === 'loading' ? 'Memuat' : status === 'error' ? '—' : 'Tutup';
      var statusLabel = status === 'available' ? 'tersedia, ' + count + ' slot' : status === 'full' ? 'penuh' : status === 'loading' ? 'sedang diperiksa' : status === 'error' ? 'belum dapat diperiksa' : 'tidak tersedia';
      var classes = 'calendar-day calendar-day--' + (status === 'error' ? 'unavailable' : status);
      if (isSelected && status === 'available') classes += ' calendar-day--selected';
      var aria = day + ' ' + new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(date) + ', ' + statusLabel;
      html += '<button type="button" class="' + classes + '" data-calendar-date="' + iso + '" aria-label="' + escapeHTML(aria) + '" aria-pressed="' + String(isSelected) + '" ' + (disabled ? 'disabled' : '') + '><span class="calendar-day-number">' + day + '</span><small>' + escapeHTML(statusText) + '</small></button>';
    }
    grid.innerHTML = html;

    var selectedNode = $('#bookingSelectedDate');
    if (selectedNode) selectedNode.textContent = selectedDate ? formatDate(selectedDate, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : 'Belum dipilih';
    var statusNode = $('#bookingCalendarStatus');
    if (statusNode) {
      if (!selectedConsultantId) statusNode.textContent = 'Pilih konsultan terlebih dahulu untuk melihat tanggal yang tersedia.';
      else if (calendarLoading) statusNode.textContent = 'Memeriksa jadwal praktik dan sesi yang masih tersedia…';
      else if (calendarError) statusNode.textContent = 'Ketersediaan kalender belum dapat dimuat. Silakan coba kembali.';
      else if (selectedDate && calendarRows[selectedDate]) {
        var selectedStatus = normalizeCalendarStatus(calendarRows[selectedDate].status);
        if (selectedStatus === 'available') statusNode.textContent = 'Tanggal dipilih memiliki ' + Number(calendarRows[selectedDate].tersedia || calendarRows[selectedDate].available_slots || 0) + ' sesi yang masih dapat dipesan.';
        else if (selectedStatus === 'full') statusNode.textContent = 'Tanggal yang dipilih sudah penuh. Silakan pilih tanggal lain.';
        else statusNode.textContent = 'Tidak ada jadwal praktik yang dapat dipesan pada tanggal tersebut.';
      } else statusNode.textContent = 'Ketersediaan mengikuti konsultan, durasi layanan, dan pemesanan yang sudah tersimpan.';
    }
  }
  async function loadBookingCalendar() {
    if (!$('#bookingCalendarDays')) return;
    var request = ++calendarRequestId;
    calendarRows = {};
    calendarError = '';
    calendarLoading = true;
    renderBookingCalendarGrid();
    if (!selectedConsultantId) {
      calendarLoading = false;
      renderBookingCalendarGrid();
      return;
    }
    var month = calendarMonthStart(calendarCursor);
    var duration = currentSessionDurationMinutes();
    var result = await supabaseClient.rpc('rt_web_customer_calendar_v1', {
      p_konsultan: selectedConsultantId,
      p_tahun: month.getFullYear(),
      p_bulan: month.getMonth() + 1,
      p_menit: duration
    });
    if (request !== calendarRequestId) return;
    calendarLoading = false;
    if (result.error || !Array.isArray(result.data)) {
      calendarError = 'load';
      renderBookingCalendarGrid();
      return;
    }
    result.data.forEach(function (row) {
      var date = String(row.tanggal || row.date || '').slice(0, 10);
      if (!date) return;
      calendarRows[date] = {
        status: normalizeCalendarStatus(row.status),
        total_slots: Number(row.total_slots || row.total || 0),
        tersedia: Number(row.tersedia != null ? row.tersedia : (row.available_slots != null ? row.available_slots : row.available || 0))
      };
    });
    renderBookingCalendarGrid();
  }

  var slotRequest = 0;
  async function renderTimeSlots() {
    var dateInput = $('#bookingDate'); var container = $('#timeSlots');
    if (!dateInput || !container) return;
    var date = dateInput.value || tomorrowISO();
    var duration = currentSessionDurationMinutes();
    const request = ++slotRequest;
    selectedTime = '';
    availabilityChecked = false;
    container.textContent = 'Memuat jadwal praktik…';
    const messageNode = $('#availabilityMessage');
    messageNode.textContent = '';
    const {data, error} = await supabaseClient.rpc('rt_web_customer_slots_v1', {
      p_konsultan: selectedConsultantId, p_tanggal: date, p_menit: duration
    });
    if (request !== slotRequest) return;
    if (error || !Array.isArray(data)) {
      container.textContent = 'Jadwal praktik belum bisa dimuat. Periksa koneksi atau hubungi admin.';
      return;
    }
    const times = data.map(time => time.replace(':', '.'));
    var dayInfo = calendarRows[date];
    if (dayInfo) {
      dayInfo.tersedia = times.length;
      dayInfo.status = times.length > 0 ? 'available' : (Number(dayInfo.total_slots || 0) > 0 ? 'full' : 'unavailable');
      renderBookingCalendarGrid();
    }
    var bookedCount = 0;
    container.innerHTML = times.map(function (time) {
      var booked = slotIsBooked(date, time, selectedConsultantId, editingBookingId, editingBookingId ? 1 : null);
      if (booked) bookedCount += 1;
      var selected = selectedTime === time && !booked;
      var range = scheduleRangeLabel(scheduleWithDuration(date, time, duration), duration);
      return '<button class="time-slot ' + (selected ? 'selected' : '') + '" type="button" data-time-slot="' + time + '" ' + (booked ? 'disabled' : '') + '><strong>' + escapeHTML(range.replace(' WIB', '')) + '</strong><small>' + (booked ? 'Tidak tersedia' : duration + ' menit') + '</small></button>';
    }).join('');
    var message = $('#availabilityMessage');
    if (message) {
      message.className = 'availability-message';
      if (bookedCount === times.length) {
        message.innerHTML = 'Belum ada slot tersedia pada tanggal ini. <button class="text-button" type="button" data-next-available-date>Cari tanggal berikutnya →</button>';
      } else {
        message.textContent = 'Setiap pilihan menampilkan jam mulai dan selesai. Pilih tanggal serta rentang waktu yang tersedia.';
      }
    }
    availabilityChecked = false;
  }
  function goToBookingStep(step) {
    bookingStep = step;
    $$('.booking-panel').forEach(function (panel) { panel.hidden = Number(panel.dataset.bookingStep) !== step; });
    $$('.booking-step-indicator').forEach(function (indicator) {
      var n = Number(indicator.dataset.stepIndicator);
      indicator.classList.toggle('active', n === step);
      indicator.classList.toggle('done', n < step);
    });
    if (step === 2) renderConsultantChoices();
    if (step === 3) { loadBookingCalendar(); renderTimeSlots(); }
    if (step === 4) renderReview();
    if (step === 5) renderPaymentStage();
    updateBookingSummary();
    var panel = $('[data-booking-step="' + step + '"]');
    if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function applyBookingIntent() {
    var intent = null;
    try { intent = JSON.parse(sessionStorage.getItem(Portal.keys.bookingIntent) || 'null'); } catch (error) { intent = null; }
    if (!intent) return false;
    try { sessionStorage.removeItem(Portal.keys.bookingIntent); } catch (error) {}
    if (intent.packageName) {
      var match = Object.keys(PACKAGES).find(function (id) { return PACKAGES[id].name.toLowerCase() === String(intent.packageName).toLowerCase() || (id === 'single' && String(intent.packageName).toLowerCase().indexOf('sesi tunggal') === 0); });
      if (match) selectedPackage = match;
    }
    if (intent.consultantName) {
      var consultant = consultants().find(function (item) { return item.name.toLowerCase() === String(intent.consultantName).toLowerCase(); });
      if (consultant) selectedConsultantId = consultant.id;
    }
    return true;
  }
  function startBooking(options) {
    options = options || {};
    editingBookingId = options.rescheduleId || null;
    packageSessionBookingId = null; packageSessionNumber = null; bookingMode = 'new';
    $$('[data-booking-back="2"]').forEach(function (button) { button.hidden = false; });
    bookingDraft = null;
    selectedPackage = options.packageId || selectedPackage || 'single';
    selectedConsultantId = options.consultantId || selectedConsultantId || '';
    selectedTime = ''; availabilityChecked = false;
    if (editingBookingId) {
      var existing = allBookings().find(function (item) { return item.id === editingBookingId; });
      if (existing) {
        selectedPackage = existing.packageId || 'single'; selectedConsultantId = existing.consultantId || '';
        $('#bookingTopic').value = existing.topic || 'Kesehatan mental umum';
        var method = $('input[name="consultMethod"][value="' + existing.method + '"]'); if (method) method.checked = true;
        $('#bookingDate').value = tomorrowISO();
        bookingDraft = Object.assign({}, existing, { schedule: null });
      } else {
        editingBookingId = null;
      }
    }
    if (!editingBookingId) {
      $('#bookingTopic').value = 'Kecemasan dan stres';
      $('#bookingDate').value = tomorrowISO();
    }
    setCalendarCursorFromValue($('#bookingDate').value);
    setPackage(selectedPackage);
    $$('.method-choice').forEach(function (label) { label.classList.toggle('selected', !!$('input', label).checked); });
    $('#paymentStage').hidden = false; $('#paymentResult').hidden = true; $('#backToPayments').hidden = true;
    $('#cancelBookingFlow').hidden = false;
    goToBookingStep(editingBookingId ? 3 : 1);
    showView('booking');
  }
  function renderReview() {
    var pack = getPackage(); var consultant = selectedConsultant();
    var method = ($('input[name="consultMethod"]:checked') || {}).value || (bookingDraft && bookingDraft.method) || 'Video call';
    var schedule = scheduleWithDuration($('#bookingDate').value, selectedTime, currentSessionDurationMinutes());
    if (bookingDraft && bookingDraft.schedule && !packageSessionBookingId && !selectedTime) schedule = bookingDraft.schedule;
    var range = scheduleRangeLabel(schedule, currentSessionDurationMinutes());
    var rows;
    if (packageSessionBookingId) {
      rows = [
        ['Topik konsultasi', bookingDraft.topic], ['Paket', bookingDraft.packageName], ['Nomor sesi', 'Sesi ' + packageSessionNumber + ' dari 4'],
        ['Metode', bookingDraft.method], ['Konsultan', bookingDraft.consultantName], ['Spesialisasi', bookingDraft.specialty],
        ['Tanggal', formatDate(schedule.date)], ['Jam konsultasi', range], ['Pembayaran', 'Sudah termasuk dalam paket']
      ];
    } else {
      rows = [
        ['Topik konsultasi', $('#bookingTopic').value], ['Paket', pack.name], ['Durasi', pack.duration], ['Metode', method],
        ['Konsultan', consultant ? consultant.name : 'Belum tersedia'], ['Spesialisasi', consultant ? consultant.specialty : '-'],
        ['Tanggal', formatDate(schedule.date)], ['Jam konsultasi', range], ['Pembayaran', 'QRIS']
      ];
    }
    var packageNote = !packageSessionBookingId && selectedPackage === 'four' ? '<div class="package-review-note"><strong>Penggunaan paket:</strong> Sesi pertama dijadwalkan sekarang. Setelah simulasi pembayaran Rp850.000 berhasil, tiga sesi berikutnya dapat dijadwalkan sendiri dari menu Paket Saya tanpa pembayaran tambahan.</div>' : '';
    var totalText = packageSessionBookingId ? 'Sudah termasuk dalam pembayaran paket' : money(pack.price);
    $('#bookingReview').innerHTML = '<div class="review-group"><h4>INFORMASI KONSULTASI</h4>' + rows.slice(0, 4).map(function (row) { return '<div class="review-row"><span>' + escapeHTML(row[0]) + '</span><strong>' + escapeHTML(row[1]) + '</strong></div>'; }).join('') + '</div><div class="review-group"><h4>KONSULTAN DAN JADWAL</h4>' + rows.slice(4, 8).map(function (row) { return '<div class="review-row"><span>' + escapeHTML(row[0]) + '</span><strong>' + escapeHTML(row[1]) + '</strong></div>'; }).join('') + '</div><div class="review-group"><h4>DATA CUSTOMER</h4><div class="review-row"><span>Nama</span><strong>' + escapeHTML(user.name) + '</strong></div><div class="review-row"><span>Email</span><strong>' + escapeHTML(user.email) + '</strong></div><div class="review-row"><span>Nomor telepon</span><strong>' + escapeHTML(user.phone || '-') + '</strong></div></div>' + packageNote + '<div class="review-grand-total"><span>' + (packageSessionBookingId ? 'Biaya tambahan' : 'Total pembayaran') + '</span><strong>' + (packageSessionBookingId ? 'Rp0' : money(pack.price)) + '</strong></div>' + (packageSessionBookingId ? '<p class="package-paid-caption">' + escapeHTML(totalText) + '</p>' : '');
    $('#confirmBooking').textContent = packageSessionBookingId ? 'Simpan jadwal sesi' : (editingBookingId ? 'Ajukan jadwal alternatif' : 'Konfirmasi dan lanjut bayar →');
  }
  function buildBookingRecord() {
    var pack = getPackage(); var consultant = selectedConsultant();
    var method = ($('input[name="consultMethod"]:checked') || {}).value || 'Video call';
    var schedule = scheduleWithDuration($('#bookingDate').value, selectedTime, pack.durationMinutes);
    var sessionCount = pack.sessionCount || 1;
    var sessions = Array.from({ length: sessionCount }, function (_, index) {
      return {
        id: Portal.createId('RT-SS'), number: index + 1, durationMinutes: pack.durationMinutes,
        schedule: index === 0 ? schedule : null,
        status: index === 0 ? 'waiting_payment' : 'not_scheduled',
        meetingUrl: '', adminNote: '', completedAt: ''
      };
    });
    return {
      id: Portal.createId('RT-BK'), customerId: 'CUS-' + customerEmail.replace(/[^a-z0-9]/g, '').slice(0, 12), customerEmail: customerEmail,
      customerName: user.name, customerPhone: user.phone || '', topic: $('#bookingTopic').value,
      packageId: pack.id, packageName: pack.name, amount: pack.price, duration: pack.duration, durationMinutes: pack.durationMinutes,
      method: method, consultantId: consultant.id, consultantName: consultant.name, specialty: consultant.specialty,
      schedule: schedule, sessions: sessions,
      sessionPlan: { totalSessions: sessionCount, scheduledSessions: 1, completedSessions: 0, unscheduledSessions: Math.max(0, sessionCount - 1), remainingSessions: sessionCount },
      status: 'waiting_payment', paymentStatus: 'pending', paymentId: '', meetingUrl: '', adminNote: '',
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), source: 'customer_portal'
    };
  }
  function renderPaymentStage() {
    var amount = bookingDraft ? bookingDraft.amount : getPackage().price;
    $('#simulation-status').textContent = '';
    $('#qrisAmount').textContent = money(amount);
    $('#paymentStage').hidden = false; $('#paymentResult').hidden = true; $('#backToPayments').hidden = true;
    $('#cancelBookingFlow').hidden = false;
  }
  function createPaymentRecord(booking, status) {
    var payment = {
      id: booking.paymentId || Portal.createId('RT-PY'), bookingId: booking.id, customerEmail: customerEmail,
      customerName: user.name, serviceTitle: booking.packageName + ' · ' + booking.topic, consultantName: booking.consultantName,
      date: dateISO(new Date()), method: status === 'paid' ? 'Simulasi demo' : '—', paymentReference: booking.paymentReference || '', amount: booking.amount, status: status,
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
    };
    booking.paymentId = payment.id;
    Portal.savePayment(payment);
    return payment;
  }
  async function showSimulation(success) {
    if (!bookingDraft || !bookingDraft.id) {
      openModal('Pemesanan belum ditemukan', '<p>Data pemesanan belum tersedia. Silakan ulangi proses pemesanan.</p>');
      return;
    }

    var resultPanel = $('#paymentResult');
    var paymentStage = $('#paymentStage');
    var cancelButton = $('#cancelBookingFlow');
    var paymentButton = $('#backToPayments');

    if (!success) {
      paymentStage.hidden = true;
      resultPanel.hidden = false;
      resultPanel.innerHTML =
        '<div class="payment-failed-card">' +
          '<div class="payment-result-icon" aria-hidden="true">!</div>' +
          '<h4>Simulasi pembayaran gagal</h4>' +
          '<p>Ini hanya simulasi demo. Tidak ada dana yang diproses.</p>' +
          '<p>Pemesanan <strong>' + escapeHTML(bookingDraft.id) + '</strong> tetap tercatat dan belum dianggap lunas.</p>' +
          '<div class="payment-flow-actions">' +
            '<button type="button" class="primary-button" data-retry-payment>Coba simulasi lagi</button>' +
          '</div>' +
        '</div>';
      $('#simulation-status').textContent = '';
      paymentButton.hidden = true;
      cancelButton.hidden = false;
      return;
    }

    var simulateButton = $('#simulate-paid');
    if (simulateButton) { simulateButton.disabled = true; simulateButton.textContent = 'Menyimpan status demo...'; }
    try {
      // RPC memvalidasi kepemilikan booking dan menyimpan payment_status='paid'
      // dengan referensi DEMO. Tidak ada transaksi uang nyata.
      var paymentResult = await supabaseClient.rpc('rt_web_customer_simulate_payment_v1', {
        p_kode: bookingDraft.id
      });
      if (paymentResult.error) throw paymentResult.error;

      bookingDraft.paymentStatus = 'paid';
      bookingDraft.paymentReference = paymentResult.data && paymentResult.data.payment_reference
        ? paymentResult.data.payment_reference : ('DEMO-' + bookingDraft.id);
      bookingDraft.paymentPaidAt = new Date().toISOString();
      bookingDraft.status = 'waiting_admin';
      bookingDraft.updatedAt = new Date().toISOString();
      Portal.saveBooking(bookingDraft);

      var refreshed = false;
      try {
        await window.RuangTenangCustomer.refreshSessionData();
        refreshed = true;
      } catch (refreshError) {
        var notice = document.getElementById('integrationNotice');
        if (notice) {
          notice.hidden = false;
          notice.textContent = 'Pembayaran simulasi berhasil dicatat. Muat ulang halaman untuk melihat pembaruan terbaru.';
        }
      }

      var serverBooking = allBookings().find(function (item) { return item.id === bookingDraft.id; });
      if (serverBooking) bookingDraft = serverBooking;
      var hasPaymentRow = allPayments().some(function (item) { return item.bookingId === bookingDraft.id; });
      if (!refreshed || !hasPaymentRow) createPaymentRecord(bookingDraft, 'paid');

      paymentStage.hidden = true;
      resultPanel.hidden = false;
      var nextAction = bookingDraft.packageId === 'four'
        ? '<button type="button" class="primary-button" data-view="packages">Atur tiga sesi berikutnya</button>'
        : '<button type="button" class="primary-button" data-view="schedule">Lihat jadwal tersimpan</button>';
      resultPanel.innerHTML =
        '<div class="payment-success-card">' +
          '<div class="payment-result-icon" aria-hidden="true">✓</div>' +
          '<h4>Simulasi pembayaran berhasil</h4>' +
          '<p>Status pembayaran sudah tersimpan sebagai <strong>LUNAS — SIMULASI DEMO</strong>.</p>' +
          '<p>Tidak ada uang yang ditagihkan atau dipindahkan. Ini hanya penyelesaian alur demo RuangTenang.</p>' +
          '<div class="payment-result-code">Kode pemesanan: ' + escapeHTML(bookingDraft.id) + '</div>' +
          '<p><strong>Referensi:</strong> ' + escapeHTML(bookingDraft.paymentReference || ('DEMO-' + bookingDraft.id)) + '</p>' +
          '<p class="payment-safety-note">Catatan: transaksi ini merupakan simulasi. Pesanan tetap menunggu konfirmasi admin untuk pelaksanaan konsultasi.</p>' +
          '<div class="payment-flow-actions">' +
            nextAction +
            '<button type="button" class="outline-button" data-view="dashboard">Selesai</button>' +
          '</div>' +
        '</div>';
      $('#simulation-status').textContent = '';
      cancelButton.hidden = true;
      paymentButton.hidden = false;
      renderAll();
    } catch (error) {
      openModal('Pembayaran demo belum berhasil', '<p>' + escapeHTML(friendlyErrorMessage(error, 'Simulasi pembayaran belum dapat diselesaikan. Silakan coba kembali beberapa saat lagi.')) + '</p><p>Pesanan tetap tersimpan dan belum dianggap lunas.</p><button type="button" class="primary-button modal-done" data-retry-payment>Coba lagi</button>');
    } finally {
      if (simulateButton) { simulateButton.disabled = false; simulateButton.textContent = 'Simulasikan berhasil'; }
    }
  }
  $('#simulate-paid').addEventListener('click', function () { showSimulation(true); });
  $('#simulate-failed').addEventListener('click', function () { showSimulation(false); });

  // ===== EVENT LISTENERS =====
  document.addEventListener('click', function (event) {
    var previousMonth = event.target.closest('[data-calendar-prev]');
    if (previousMonth && !previousMonth.disabled) {
      calendarCursor = new Date(calendarCursor.getFullYear(), calendarCursor.getMonth() - 1, 1);
      loadBookingCalendar();
      return;
    }
    var nextMonth = event.target.closest('[data-calendar-next]');
    if (nextMonth && !nextMonth.disabled) {
      calendarCursor = new Date(calendarCursor.getFullYear(), calendarCursor.getMonth() + 1, 1);
      loadBookingCalendar();
      return;
    }
    var calendarDay = event.target.closest('[data-calendar-date]');
    if (calendarDay && !calendarDay.disabled) {
      $('#bookingDate').value = calendarDay.dataset.calendarDate;
      selectedTime = ''; availabilityChecked = false;
      renderBookingCalendarGrid();
      renderTimeSlots();
      updateBookingSummary();
      return;
    }
    var viewButton = event.target.closest('[data-view]');
    if (viewButton) {
      event.preventDefault();
      var view = viewButton.dataset.view;
      if (view === 'booking') startBooking(); else showView(view);
      return;
    }
    if (event.target.closest('[data-start-booking]')) { event.preventDefault(); startBooking(); return; }
    var bookConsultant = event.target.closest('[data-book-consultant]');
    if (bookConsultant) { var consultantId = bookConsultant.dataset.bookConsultant; startBooking({ consultantId: consultantId }); renderConsultantChoices(); goToBookingStep(2); return; }
    var favoriteConsultant = event.target.closest('[data-favorite-consultant]');
    if (favoriteConsultant) {
      var consultantItem = getConsultant(favoriteConsultant.dataset.favoriteConsultant);
      if (!consultantItem) return;
      var favoriteId = consultantItem.id;

      // Cegah dua permintaan paralel akibat klik ganda.
      if (favoriteMutations.has(favoriteId)) return;
      favoriteMutations.add(favoriteId);
      favoriteConsultant.disabled = true;

      (async function () {
        try {
          // Baca keadaan server terlebih dahulu agar cache browser yang tertinggal
          // tidak menyebabkan INSERT terhadap pasangan favorit yang sudah ada.
          var currentFavorite = await supabaseClient.from('rt_customer_favorites')
            .select('consultant_id')
            .eq('auth_user_id', authUser.id)
            .eq('consultant_id', favoriteId)
            .maybeSingle();

          if (currentFavorite.error) throw currentFavorite.error;

          if (currentFavorite.data) {
            var removeResult = await supabaseClient.from('rt_customer_favorites')
              .delete()
              .eq('auth_user_id', authUser.id)
              .eq('consultant_id', favoriteId);

            if (removeResult.error) throw removeResult.error;
            Portal.removeFavorite(favoriteId);
          } else {
            // DO NOTHING saat pasangan (auth_user_id, consultant_id) sudah ada.
            // Ini aman untuk klik berulang dan tidak memerlukan UPDATE privilege.
            var addResult = await supabaseClient.from('rt_customer_favorites').upsert({
              auth_user_id: authUser.id,
              consultant_id: favoriteId,
              consultant_name: consultantItem.name,
              specialty: consultantItem.specialty || '',
              focus: consultantItem.focus || ''
            }, {
              onConflict: 'auth_user_id,consultant_id',
              ignoreDuplicates: true
            });

            if (addResult.error) throw addResult.error;

            Portal.saveFavorite({
              id: favoriteId,
              customerEmail: customerEmail,
              consultantId: favoriteId,
              name: consultantItem.name,
              specialty: consultantItem.specialty,
              focus: consultantItem.focus,
              photoUrl: consultantItem.photoUrl || ''
            });
          }

          renderConsultantChoices();
          renderFavorites();
        } catch (error) {
          openModal('Favorit belum diperbarui', '<p>' + escapeHTML(friendlyErrorMessage(error, 'Favorit belum berhasil diperbarui. Silakan coba kembali.')) + '</p>');
        } finally {
          favoriteMutations.delete(favoriteId);
          renderConsultantChoices();
        }
      })();
      return;
    }
    var selectConsultant = event.target.closest('[data-select-consultant]');
    if (selectConsultant) {
      var allowed = eligibleConsultantsForTopic($('#bookingTopic').value).some(function (item) { return item.id === selectConsultant.dataset.selectConsultant; });
      if (!allowed) return;
      selectedConsultantId = selectConsultant.dataset.selectConsultant; renderConsultantChoices(); updateBookingSummary(); return;
    }
    var packageSessionButton = event.target.closest('[data-schedule-package-session]');
    if (packageSessionButton) { startPackageSessionBooking(packageSessionButton.dataset.schedulePackageSession, packageSessionButton.dataset.sessionNumber); return; }
    var packageButton = event.target.closest('[data-package]');
    if (packageButton) { setPackage(packageButton.dataset.package); return; }
    var nextDateButton = event.target.closest('[data-next-available-date]');
    if (nextDateButton) {
      var nextDate = new Date($('#bookingDate').value + 'T00:00:00');
      nextDate.setDate(nextDate.getDate() + 1);
      if (dateISO(nextDate) > calendarBounds().max) {
        var lastDateMessage = $('#availabilityMessage');
        if (lastDateMessage) { lastDateMessage.className = 'availability-message'; lastDateMessage.textContent = 'Tidak ada tanggal pemesanan lain dalam rentang 90 hari ke depan. Silakan pilih konsultan atau hubungi admin.'; }
        return;
      }
      $('#bookingDate').value = dateISO(nextDate);
      setCalendarCursorFromValue($('#bookingDate').value);
      selectedTime = ''; loadBookingCalendar(); renderTimeSlots(); updateBookingSummary(); return;
    }
    var timeButton = event.target.closest('[data-time-slot]');
    if (timeButton && !timeButton.disabled) {
      selectedTime = timeButton.dataset.timeSlot; availabilityChecked = false;
      $$('.time-slot').forEach(function (button) { button.classList.toggle('selected', button === timeButton); });
      var msg = $('#availabilityMessage'); if (msg) { var range = scheduleRangeLabel(scheduleWithDuration($('#bookingDate').value, selectedTime, currentSessionDurationMinutes()), currentSessionDurationMinutes()); msg.className = 'availability-message'; msg.textContent = 'Rentang ' + range + ' dipilih. Klik Periksa ketersediaan untuk melanjutkan.'; }
      updateBookingSummary();
      return;
    }
    var back = event.target.closest('[data-booking-back]');
    if (back) { goToBookingStep(Number(back.dataset.bookingBack)); return; }
    var removeFavorite = event.target.closest('[data-remove-favorite]');
    if (removeFavorite) {
      (async function () {
        var consultantId = removeFavorite.dataset.removeFavorite;
        var result = await supabaseClient.from('rt_customer_favorites')
          .delete().eq('auth_user_id', authUser.id).eq('consultant_id', consultantId);
        if (result.error) {
          openModal('Favorit belum dihapus', '<p>Favorit belum berhasil dihapus. Silakan coba kembali.</p>');
          return;
        }
        Portal.removeFavorite(consultantId);
        renderFavorites();
        renderConsultantChoices();
      })();
      return;
    }
    var readNotification = event.target.closest('[data-read-notification]');
    if (readNotification) {
      var notification = Portal.list(Portal.keys.notifications).find(function (item) { return item.id === readNotification.dataset.readNotification; });
      if (notification) {
        (async function () {
          var updateResult = await supabaseClient.from('rt_customer_notifications')
            .update({ is_read: true }).eq('id', notification.id).eq('auth_user_id', authUser.id);
          if (updateResult.error) {
            openModal('Notifikasi belum diperbarui', '<p>Notifikasi belum berhasil diperbarui. Silakan coba kembali.</p>');
            return;
          }
          notification.read = true;
          Portal.upsert(Portal.keys.notifications, notification);
          renderNotifications();
        })();
      }
      return;
    }
    var retry = event.target.closest('[data-retry-payment]');
    if (retry) { closeModal(); $('#paymentStage').hidden = false; $('#paymentResult').hidden = true; return; }
    var cancelPayment = event.target.closest('[data-cancel-payment]');
    if (cancelPayment) { cancelCurrentBooking(); return; }
    if (event.target.closest('#goToBookingStatus')) { var goPackage = bookingDraft && bookingDraft.packageId === 'four'; showView(goPackage ? 'packages' : 'schedule'); renderAll(); return; }
    var detail = event.target.closest('[data-booking-detail]');
    if (detail) { showBookingDetail(detail.dataset.bookingDetail); return; }
    var reschedule = event.target.closest('[data-reschedule]');
    if (reschedule) {
      openModal('Perubahan jadwal', '<p>Permintaan perubahan jadwal perlu diproses melalui kebijakan khusus RuangTenang. Silakan hubungi admin untuk bantuan.</p>');
      return;
    }
    var resumePayment = event.target.closest('[data-resume-payment]');
    if (resumePayment) {
      var savedBooking = allBookings().find(function (item) { return item.id === resumePayment.dataset.resumePayment; });
      if (savedBooking) { bookingDraft = savedBooking; editingBookingId = null; showView('booking'); goToBookingStep(5); }
      return;
    }
    var paymentDetail = event.target.closest('[data-payment-detail]');
    if (paymentDetail) { showPaymentDetail(paymentDetail.dataset.paymentDetail); return; }
  });

  $('#menuToggle') && $('#menuToggle').addEventListener('click', openSidebar);
  $('#sidebarClose') && $('#sidebarClose').addEventListener('click', closeSidebar);
  $('#sidebarBackdrop') && $('#sidebarBackdrop').addEventListener('click', closeSidebar);
  $('#toConsultant') && $('#toConsultant').addEventListener('click', function () {
    if (!$('#bookingTopic').value) { $('#bookingTopic').focus(); return; }
    var checked = $('input[name="consultMethod"]:checked');
    bookingDraft = { topic: $('#bookingTopic').value, method: checked ? checked.value : 'Video call' };
    goToBookingStep(2);
  });
  $('#toSchedule') && $('#toSchedule').addEventListener('click', function () {
    var eligible = eligibleConsultantsForTopic($('#bookingTopic').value);
    if (!eligible.length || !eligible.some(function (item) { return item.id === selectedConsultantId; })) { renderConsultantChoices(); return; }
    goToBookingStep(3);
  });
  $('#bookingTopic') && $('#bookingTopic').addEventListener('change', function () {
    selectedConsultantId = '';
    var eligible = eligibleConsultantsForTopic(this.value);
    if (eligible.length) selectedConsultantId = eligible[0].id;
    renderConsultantChoices(); updateBookingSummary();
  });
  $('#bookingDate') && $('#bookingDate').addEventListener('change', function () { selectedTime = ''; renderBookingCalendarGrid(); renderTimeSlots(); updateBookingSummary(); });
  $('#checkAvailability') && $('#checkAvailability').addEventListener('click', function () {
    var date = $('#bookingDate').value;
    if (!date || !selectedTime) {
      var message = $('#availabilityMessage'); message.className = 'availability-message error'; message.textContent = 'Pilih tanggal dan jam konsultasi terlebih dahulu.'; return;
    }
    if (date < tomorrowISO()) {
      var oldDate = $('#availabilityMessage'); oldDate.className = 'availability-message error'; oldDate.textContent = 'Tanggal konsultasi harus dimulai minimal besok.'; return;
    }
    if (slotIsBooked(date, selectedTime, selectedConsultantId, editingBookingId)) {
      var error = $('#availabilityMessage'); error.className = 'availability-message error'; error.textContent = 'Maaf, slot ini baru saja terisi. Silakan pilih jam lain.'; renderTimeSlots(); return;
    }
    availabilityChecked = true;
    var chosenSchedule = scheduleWithDuration(date, selectedTime, currentSessionDurationMinutes());
    var ok = $('#availabilityMessage'); ok.className = 'availability-message success'; ok.textContent = 'Pilihan jadwal: ' + scheduleRangeLabel(chosenSchedule, currentSessionDurationMinutes()) + '. Ketersediaan akhir diperiksa saat pemesanan disimpan.';
    if (!packageSessionBookingId) {
      bookingDraft = Object.assign(bookingDraft || {}, { topic: $('#bookingTopic').value, method: ($('input[name="consultMethod"]:checked') || {}).value || (bookingDraft && bookingDraft.method) || 'Video call', schedule: chosenSchedule });
    }
    setTimeout(function () { goToBookingStep(4); }, 180);
  });
  function openTermsModal() {
    var modal = $('#termsModal');
    var scroller = $('#termsScroll');
    var agree = $('#termsAgree');
    var proceed = $('#termsContinue');
    var hint = $('#termsScrollHint');
    modal.hidden = false;
    scroller.scrollTop = 0;
    agree.checked = false;
    agree.disabled = scroller.scrollHeight > scroller.clientHeight + 8;
    proceed.disabled = true;
    hint.hidden = !agree.disabled;
    modal.hidden = false;
    document.body.classList.add('modal-open');
  }
  function closeTermsModal() {
    $('#termsModal').hidden = true;
    document.body.classList.remove('modal-open');
  }
  async function continueToPaymentAfterTerms() {
    closeTermsModal();
    var proceedButton = $('#termsContinue');
    if (proceedButton) { proceedButton.disabled = true; proceedButton.textContent = 'Menyimpan pemesanan...'; }
    try {
      bookingDraft = buildBookingRecord();
      var result = await supabaseClient.rpc('rt_web_customer_create_booking_v1', { p_booking: bookingDraft });
      if (result.error) throw result.error;
      var serverRecord = result.data || {};
      bookingDraft.id = serverRecord.id || serverRecord.kode || bookingDraft.id;
      bookingDraft.amount = Number(serverRecord.amount || bookingDraft.amount);
      bookingDraft.status = 'waiting_payment';
      bookingDraft.paymentStatus = 'pending';
      bookingDraft.paymentId = 'RT-PY-' + bookingDraft.id;
      bookingDraft.createdAt = new Date().toISOString();
      bookingDraft.updatedAt = bookingDraft.createdAt;
      Portal.saveBooking(bookingDraft);
      createPaymentRecord(bookingDraft, 'pending');
      try {
        await window.RuangTenangCustomer.refreshSessionData();
      } catch {
        const notice = document.getElementById('integrationNotice');
        notice.hidden = false;
        notice.textContent = 'Pesanan berhasil dicatat. Muat ulang halaman untuk melihat status terbaru.';
      }
      pendingPaymentBookingId = bookingDraft.id;
      goToBookingStep(5);
      renderAll();
    } catch (error) {
      openModal('Pemesanan belum dapat disimpan', '<p>' + escapeHTML(friendlyErrorMessage(error, 'Pemesanan belum berhasil disimpan. Periksa kembali pilihanmu, lalu coba beberapa saat lagi.')) + '</p>');
    } finally {
      if (proceedButton) { proceedButton.disabled = false; proceedButton.textContent = 'Setuju dan lanjut ke pembayaran'; }
    }
  }
  $('#termsScroll') && $('#termsScroll').addEventListener('scroll', function () {
    var reachedBottom = this.scrollTop + this.clientHeight >= this.scrollHeight - 8;
    if (reachedBottom) {
      $('#termsAgree').disabled = false;
      $('#termsScrollHint').hidden = true;
    }
  });
  $('#termsAgree') && $('#termsAgree').addEventListener('change', function () {
    $('#termsContinue').disabled = !this.checked;
  });
  $('#termsContinue') && $('#termsContinue').addEventListener('click', function () {
    if (!$('#termsAgree').checked || $('#termsAgree').disabled) return;
    continueToPaymentAfterTerms();
  });
  ['termsModalClose', 'termsCancel'].forEach(function (id) {
    var button = $('#' + id);
    if (button) button.addEventListener('click', closeTermsModal);
  });

  $('#confirmBooking') && $('#confirmBooking').addEventListener('click', function () {
    if (packageSessionBookingId) {
      if (!selectedTime || !availabilityChecked) { goToBookingStep(3); return; }
      savePackageSessionSchedule(); return;
    }
    if (!bookingDraft || !bookingDraft.schedule || !availabilityChecked && !editingBookingId) {
      if (!editingBookingId) { goToBookingStep(3); return; }
    }
    if (editingBookingId) { openModal('Jadwal pengganti', '<p>Hubungi admin untuk mengubah waktu konsultasi.</p>'); return; }
    if (!selectedConsultant()) { goToBookingStep(2); return; }
    openTermsModal();
  });
  $('#cancelBookingFlow') && $('#cancelBookingFlow').addEventListener('click', cancelCurrentBooking);
  $('#backToPayments') && $('#backToPayments').addEventListener('click', function () { showView('payments'); });
  $('#paymentFilter') && $('#paymentFilter').addEventListener('change', function () { currentPaymentFilter = this.value; renderPayments(currentPaymentFilter); });
  $('#scheduleFilters') && $('#scheduleFilters').addEventListener('click', function (event) {
    var button = event.target.closest('[data-schedule-filter]'); if (!button) return;
    currentScheduleFilter = button.dataset.scheduleFilter;
    $$('[data-schedule-filter]').forEach(function (node) { node.classList.toggle('active', node === button); });
    renderScheduleList(currentScheduleFilter);
  });
  $('#historyFilters') && $('#historyFilters').addEventListener('click', function (event) {
    var button = event.target.closest('[data-history-filter]'); if (!button) return;
    currentHistoryFilter = button.dataset.historyFilter;
    $$('[data-history-filter]').forEach(function (node) { node.classList.toggle('active', node === button); });
    renderHistory(currentHistoryFilter);
  });
  $('#markAllRead') && $('#markAllRead').addEventListener('click', function () {
    (async function () {
      var updateResult = await supabaseClient.from('rt_customer_notifications')
        .update({ is_read: true }).eq('auth_user_id', authUser.id);
      if (updateResult.error) {
        openModal('Notifikasi belum diperbarui', '<p>Notifikasi belum berhasil diperbarui. Silakan coba kembali.</p>');
        return;
      }
      Portal.list(Portal.keys.notifications).forEach(function (item) {
        if (item.customerEmail === customerEmail) { item.read = true; Portal.upsert(Portal.keys.notifications, item); }
      });
      renderNotifications();
    })();
  });
  $('#methodOptions') && $('#methodOptions').addEventListener('change', function () {
    $$('.method-choice').forEach(function (label) { label.classList.toggle('selected', !!$('input', label).checked); });
    updateBookingSummary();
  });
  $('#packageOptions') && $('#packageOptions').addEventListener('click', function (event) {
    var button = event.target.closest('[data-package]'); if (button) setPackage(button.dataset.package);
  });

  async function cancelCurrentBooking() {
    if (!bookingDraft) { showView('dashboard'); return; }
    try {
      var result = await supabaseClient.rpc('rt_web_customer_cancel_booking_v1', { p_kode: bookingDraft.id });
      if (result.error) throw result.error;
      addNotification('Pemesanan dibatalkan', 'Pemesanan ' + bookingDraft.id + ' telah dibatalkan sesuai ketentuan RuangTenang.', 'schedule');
      await window.RuangTenangCustomer.refreshSessionData();
      bookingDraft = null;
      pendingPaymentBookingId = null;
      renderAll();
      showView('schedule');
    } catch (error) {
      openModal('Pemesanan belum dapat dibatalkan', '<p>' + escapeHTML(friendlyErrorMessage(error, 'Permintaan pembatalan belum berhasil. Silakan coba kembali.')) + '</p>');
    }
  }

  // ===== MODAL DETAIL =====
  var modal = $('#detailModal'); var modalTitle = $('#modalTitle'); var modalContent = $('#modalContent');
  function openModal(title, html) {
    if (!modal) return;
    modalTitle.textContent = title; modalContent.innerHTML = html; modal.hidden = false; document.body.style.overflow = 'hidden';
    $('#modalClose').focus();
  }
  function closeModal() { if (modal) modal.hidden = true; document.body.style.overflow = ''; }
  $('#modalClose') && $('#modalClose').addEventListener('click', closeModal);
  $('#modalDone') && $('#modalDone').addEventListener('click', closeModal);
  modal && modal.addEventListener('click', function (event) { if (event.target === modal) closeModal(); });
  document.addEventListener('keydown', function (event) { if (event.key === 'Escape') { closeModal(); closeSidebar(); } });
  function detailRows(rows) {
    return '<div class="modal-detail-list">' + rows.map(function (row) { return '<div class="modal-detail-row"><span>' + escapeHTML(row[0]) + '</span><strong>' + escapeHTML(row[1]) + '</strong></div>'; }).join('') + '</div>';
  }
  function showBookingDetail(id) {
    var item = allBookings().find(function (booking) { return booking.id === id; }); if (!item) return;
    var rows = [['Kode pemesanan', item.id], ['Topik', item.topic], ['Paket', item.packageName], ['Konsultan', item.consultantName], ['Spesialisasi', item.specialty], ['Tanggal sesi pertama', formatDate(item.schedule && item.schedule.date)], ['Jam sesi pertama', scheduleRangeLabel(item.schedule, bookingDurationMinutes(item))], ['Metode', item.method], ['Nominal', money(item.amount)], ['Status pembayaran', item.paymentStatus === 'paid' ? 'Berhasil' : item.paymentStatus === 'failed' ? 'Gagal' : 'Menunggu'], ['Status pemesanan', statusLabel(item.status)]];
    var extra = item.adminNote ? '<div class="data-card-note">Catatan admin: ' + escapeHTML(item.adminNote) + '</div>' : '';
    if (item.packageId === 'four') {
      var sessionRows = ensurePackageSessions(item).map(function (session) { return '<div class="modal-detail-row"><span>Sesi ' + session.number + '</span><strong>' + escapeHTML(session.schedule ? formatDate(session.schedule.date) + ' · ' + scheduleRangeLabel(session.schedule, 60) + ' · ' + packageSessionStatusLabel(session.status) : packageSessionStatusLabel(session.status)) + '</strong></div>'; }).join('');
      extra += '<div class="package-modal-sessions"><h4>Rincian empat sesi</h4>' + sessionRows + '</div>';
    }
    if (item.meetingUrl && /^https:\/\//i.test(item.meetingUrl)) extra += '<a class="zoom-link-button" href="' + escapeHTML(item.meetingUrl) + '" target="_blank" rel="noopener">Buka tautan Zoom ↗</a>';
    else if (item.status === 'confirmed' && item.method === 'Video call') extra += '<div class="payment-info"><span class="payment-info-icon">ⓘ</span><p>Tautan Zoom belum ditambahkan. Admin atau konsultan dapat memasukkannya melalui portal internal.</p></div>';
    openModal('Detail pemesanan', detailRows(rows) + extra);
  }
  function showPaymentDetail(id) {
    var item = allPayments().find(function (payment) { return payment.id === id; }); if (!item) return;
    var isDemoPayment = String(item.paymentReference || '').indexOf('DEMO-') === 0 || item.method === 'Simulasi demo';
    var label = item.status === 'paid' && isDemoPayment ? 'Lunas · Simulasi demo' : (({ paid: 'Berhasil', pending: 'Menunggu pembayaran', failed: 'Gagal', cancelled: 'Dibatalkan' })[item.status] || item.status);
    var html = detailRows([['ID transaksi', item.id], ['Kode pemesanan', item.bookingId || '-'], ['Layanan', item.serviceTitle], ['Konsultan', item.consultantName], ['Tanggal transaksi', formatDate(item.date)], ['Metode', item.method], ['Nominal', money(item.amount)], ['Status', label]]);
    if (isDemoPayment) html += '<div class="payment-info"><span class="payment-info-icon">✓</span><p>Pembayaran ini diselesaikan melalui simulasi demo. Tidak ada dana nyata yang diproses.</p></div>';
    else if (item.status !== 'paid') html += '<div class="qris-placeholder"><div class="qr-art"><span>DEMO</span></div><strong>Mode pembayaran demo</strong><p>Belum ada pembayaran nyata. Gunakan simulasi untuk menguji alur.</p></div>';
    openModal('Detail pembayaran', html);
  }

  // ===== PROFILE & SETTINGS =====
  function fillProfile() {
    ['name', 'email', 'phone', 'birth', 'gender', 'city'].forEach(function (key) {
      var node = $('#profile' + key.charAt(0).toUpperCase() + key.slice(1)); if (node) node.value = user[key] || '';
    });
  }
  $('#profileEmail') && ($('#profileEmail').readOnly = true);
  $('#profileForm') && $('#profileForm').addEventListener('submit', async function (event) {
    event.preventDefault(); if (!this.reportValidity()) return;
    user.name = $('#profileName').value.trim();
    user.phone = $('#profilePhone').value.trim();
    user.birth = $('#profileBirth').value;
    user.gender = $('#profileGender').value;
    user.city = $('#profileCity').value.trim();
    var saveResult = await supabaseClient.from('rt_customer_profiles').upsert({
      auth_user_id: authUser.id,
      full_name: user.name,
      phone: user.phone,
      birth_date: user.birth || null,
      gender: user.gender || null,
      city: user.city || null,
      updated_at: new Date().toISOString()
    }, { onConflict: 'auth_user_id' });
    var message = $('#profileMessage');
    if (saveResult.error) {
      if (message) message.textContent = 'Profil belum berhasil disimpan. Periksa kembali isianmu dan coba lagi.';
      return;
    }
  
    setUserText();
    if (message) message.textContent = 'Perubahan profil berhasil disimpan.';
    renderDashboard();
  });
  var settings = {};
  try { settings = JSON.parse(localStorage.getItem('ruangtenang.v1.customerSettings.' + customerEmail) || '{}'); } catch (error) { settings = {}; }
  ['reminderSetting', 'paymentSetting', 'infoSetting'].forEach(function (id) { var node = $('#' + id); if (node && typeof settings[id] === 'boolean') node.checked = settings[id]; if (node) node.addEventListener('change', function () { settings[id] = node.checked; localStorage.setItem('ruangtenang.v1.customerSettings.' + customerEmail, JSON.stringify(settings)); }); });

  async function logout() {
    const {error} = await supabaseClient.auth.signOut({scope:'local'});
    if (error) { openModal('Belum berhasil keluar', '<p>Periksa koneksi dan coba lagi.</p>'); return; }
    try { sessionStorage.removeItem(SESSION_KEY); sessionStorage.removeItem(Portal.keys.bookingIntent); } catch (error) {}
    window.location.href = 'index.html';
  }
  $('#logoutButton') && $('#logoutButton').addEventListener('click', logout);
  $('#settingsLogout') && $('#settingsLogout').addEventListener('click', logout);

  // ===== INITIALIZATION / CROSS-PORTAL REFRESH =====
  setUserText(); updateDateLabels(); fillProfile();
  var limit = new Date(); limit.setDate(limit.getDate() + 90);
  $('#bookingDate').max = dateISO(limit); $('#bookingDate').min = tomorrowISO(); $('#bookingDate').value = tomorrowISO();
  setCalendarCursorFromValue($('#bookingDate').value);
  setPackage('single'); renderConsultantChoices(); renderAll(); updateBookingSummary();
  window.clearTimeout(loadingTimer);
  window.__rtCustomerLoadingTimer = null;
  document.getElementById('account-loading').hidden = true;
  document.querySelector('.app-shell').hidden = false;
  var hasIntent = applyBookingIntent();
  var pendingPortalView = '';
  try {
    pendingPortalView = sessionStorage.getItem('rt_after_auth_view') || '';
    sessionStorage.removeItem('rt_after_auth_view');
  } catch (error) {}
  if (hasIntent || shouldOpenBookingAfterAuth || pendingPortalView === 'booking') {
    startBooking();
  }
  window.addEventListener('storage', function (event) {
    if (!event.key || [Portal.keys.bookings, Portal.keys.payments, Portal.keys.notifications, Portal.keys.favorites, Portal.keys.consultants].indexOf(event.key) >= 0) renderAll();
  });
  window.addEventListener('ruangtenang:data-change', function (event) {
    if (!event.detail || [Portal.keys.bookings, Portal.keys.payments, Portal.keys.notifications, Portal.keys.favorites, Portal.keys.consultants].indexOf(event.detail.key) >= 0) renderAll();
  });
})().catch(function () {
  window.clearTimeout(window.__rtCustomerLoadingTimer);
  window.__rtCustomerLoadingTimer = null;
  var screen = document.getElementById('account-loading');
  var title = document.getElementById('account-loading-title');
  var copy = document.getElementById('account-loading-copy');
  var retry = document.getElementById('account-loading-retry');
  if (screen) {
    screen.hidden = false;
    screen.classList.add('has-error');
  }
  if (title) title.textContent = 'Akun belum dapat dimuat';
  if (copy) copy.textContent = 'Maaf, terjadi kendala saat menyiapkan akunmu. Silakan coba muat ulang halaman.';
  if (retry) retry.hidden = false;
});
