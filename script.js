(function () {
  'use strict';

  // ===== PENGATURAN WEBSITE =====
  var WA_NUMBER = '6282135888462';
  var BRAND = 'RuangTenang';
  var API_KONSULTAN = '/api/quick-service.php';

  function waLink(text) {
    return 'https://wa.me/' + WA_NUMBER + '?text=' + encodeURIComponent(text);
  }

  // ===== FOOTER DAN WHATSAPP =====
  var year = document.getElementById('year');
  if (year) year.textContent = new Date().getFullYear();

  var waFloat = document.getElementById('waFloat');
  if (waFloat) {
    waFloat.href = waLink(
      'Halo ' + BRAND + ', saya ingin bertanya tentang konsultasi psikolog online.'
    );
  }

  // ===== HEADER DAN MENU MOBILE =====
  var header = document.getElementById('header');
  var burger = document.getElementById('burger');
  var nav = document.getElementById('nav');

  function onScroll() {
    if (header) header.classList.toggle('scrolled', window.scrollY > 10);
  }

  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  function setMenu(open) {
    if (!nav || !burger) return;
    nav.classList.toggle('open', open);
    burger.setAttribute('aria-expanded', String(open));
    burger.setAttribute('aria-label', open ? 'Tutup menu' : 'Buka menu');
  }

  if (burger && nav) {
    burger.addEventListener('click', function () {
      setMenu(burger.getAttribute('aria-expanded') !== 'true');
    });

    nav.addEventListener('click', function (event) {
      if (event.target.closest('a')) setMenu(false);
    });
  }

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') setMenu(false);
  });

  // ===== SUPABASE AUTH CUSTOMER =====
  var supabaseConfig = window.RUANGTENANG_API;
  var supabaseClient = null;
  var authPanel = document.getElementById('authPanel');
  var loginForm = document.getElementById('loginForm');
  var registerForm = document.getElementById('registerForm');
  var recoveryForm = document.getElementById('recoveryForm');
  var authStatus = document.getElementById('authStatus');
  var authSuccess = document.getElementById('authSuccess');
  var authWelcome = document.getElementById('authWelcome');
  var authTabsContainer = document.getElementById('authTabs');
  var loginSwitchNote = document.getElementById('loginSwitchNote');
  var registerSwitchNote = document.getElementById('registerSwitchNote');
  var authTabs = document.querySelectorAll('.auth-tab[data-auth-mode]');
  var authBusy = false;
  var isRecoveryFlow = /type=(recovery|invite)/i.test(window.location.hash || '') ||
    new URLSearchParams(window.location.search).get('type') === 'recovery';

  function showAuthMessage(message, isError) {
    if (!authStatus) return;
    authStatus.textContent = message;
    authStatus.hidden = false;
    authStatus.classList.toggle('is-error', Boolean(isError));
    authStatus.classList.toggle('is-success', !isError);
  }

  function setAuthMode(mode) {
    var isRecovery = mode === 'recovery';
    var isLogin = mode === 'login';
    if (!loginForm || !registerForm) return;
    loginForm.hidden = !isLogin;
    registerForm.hidden = isLogin || isRecovery;
    if (recoveryForm) recoveryForm.hidden = !isRecovery;
    if (authSuccess) authSuccess.hidden = true;
    if (authTabsContainer) authTabsContainer.hidden = isRecovery;
    authTabs.forEach(function (tab) {
      var active = !isRecovery && tab.dataset.authMode === mode;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
      tab.setAttribute('tabindex', active ? '0' : '-1');
    });
    if (loginSwitchNote) loginSwitchNote.hidden = !isLogin;
    if (registerSwitchNote) registerSwitchNote.hidden = isLogin || isRecovery;
    if (authStatus) authStatus.hidden = true;
  }

  function portalUrl(relativePath) {
    return new URL(relativePath, window.location.href).href;
  }

  async function continueToPortal(user) {
    if (!user) return;
    // Login dari halaman publik selalu membuka Customer Portal.
    // Hak admin tetap diverifikasi secara terpisah di /admin/index.html.
    var metadata = user.user_metadata || {};
    var accountType = String(metadata.account_type || user.app_metadata && user.app_metadata.account_type || '').toLowerCase();
    if (accountType === 'dokter' || accountType === 'psikolog') {
      await supabaseClient.auth.signOut({scope:'local'});
      window.location.replace(portalUrl('konsultan/index.html'));
      return;
    }
    window.location.replace('customer-dashboard.html');
  }

  function setAuthBusy(busy, button) {
    authBusy = busy;
    if (button) {
      button.disabled = busy;
      button.dataset.originalText = button.dataset.originalText || button.textContent;
      button.textContent = busy ? 'Memproses...' : button.dataset.originalText;
    }
    if (loginForm) loginForm.setAttribute('aria-busy', String(busy));
    if (registerForm) registerForm.setAttribute('aria-busy', String(busy));
  }

  document.querySelectorAll('[data-auth-mode]').forEach(function (button) {
    button.addEventListener('click', function () {
      setAuthMode(button.dataset.authMode);
    });
  });

  document.querySelectorAll('[data-toggle-password]').forEach(function (button) {
    button.addEventListener('click', function () {
      var input = document.getElementById(button.dataset.togglePassword);
      if (!input) return;
      var show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      button.textContent = show ? 'Sembunyikan' : 'Lihat';
      button.setAttribute('aria-label', show ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi');
    });
  });

  if (loginForm) {
    loginForm.addEventListener('submit', async function (event) {
      event.preventDefault();
      if (authBusy || !supabaseClient || !loginForm.reportValidity()) return;
      var identifier = document.getElementById('loginIdentifier');
      var password = document.getElementById('loginPassword');
      var button = loginForm.querySelector('button[type="submit"]');
      setAuthBusy(true, button);
      try {
        var result = await supabaseClient.auth.signInWithPassword({
          email: String(identifier.value || '').trim().toLowerCase(),
          password: password.value
        });
        if (result.error) throw result.error;
        password.value = '';
        continueToPortal(result.data.user);
      } catch (error) {
        var message = 'Login gagal. Periksa email dan kata sandi, lalu coba kembali.';
        if (error && (error.code === 'email_not_confirmed' || error.message && /email not confirmed/i.test(error.message))) {
          message = 'Email belum diverifikasi. Periksa kotak masuk email terlebih dahulu.';
        } else if (error && (error.code === 'invalid_credentials' || error.code === 'invalid_grant' || error.message && /invalid login credentials/i.test(error.message))) {
          message = 'Email atau kata sandi tidak sesuai.';
        }
        showAuthMessage(message, true);
        if (password) password.focus();
      } finally {
        setAuthBusy(false, button);
      }
    });
  }

  if (registerForm) {
    registerForm.addEventListener('submit', async function (event) {
      event.preventDefault();
      if (authBusy || !supabaseClient || !registerForm.reportValidity()) return;
      var name = document.getElementById('registerName').value.trim();
      var email = document.getElementById('registerEmail').value.trim().toLowerCase();
      var phone = document.getElementById('registerPhone').value.trim();
      var password = document.getElementById('registerPassword').value;
      var confirmation = document.getElementById('registerPasswordConfirm').value;
      if (password !== confirmation) {
        showAuthMessage('Konfirmasi kata sandi belum sama. Periksa kembali kedua kolom kata sandi.', true);
        document.getElementById('registerPasswordConfirm').focus();
        return;
      }
      var button = registerForm.querySelector('button[type="submit"]');
      setAuthBusy(true, button);
      try {
        var result = await supabaseClient.auth.signUp({
          email: email,
          password: password,
          options: {
            data: { full_name: name, phone: phone, account_type: 'customer' },
            emailRedirectTo: window.location.href.split('#')[0]
          }
        });
        if (result.error) throw result.error;
        registerForm.reset();
        if (result.data.session && result.data.user) {
          continueToPortal(result.data.user);
        } else {
          setAuthMode('login');
          var loginIdentifier = document.getElementById('loginIdentifier');
          if (loginIdentifier) loginIdentifier.value = email;
          showAuthMessage('Pendaftaran berhasil. Silakan periksa email untuk melakukan verifikasi akun sebelum masuk.', false);
        }
      } catch (error) {
        var message = 'Pendaftaran belum berhasil. Periksa kembali data yang dimasukkan, lalu coba lagi.';
        if (error && (error.code === 'user_already_exists' || /already registered|already been registered|user already exists/i.test(error.message || ''))) {
          message = 'Email sudah terdaftar. Silakan masuk menggunakan akun tersebut.';
        }
        showAuthMessage(message, true);
      } finally {
        setAuthBusy(false, button);
      }
    });
  }

  if (recoveryForm) {
    recoveryForm.addEventListener('submit', async function (event) {
      event.preventDefault();
      if (authBusy || !supabaseClient || !recoveryForm.reportValidity()) return;
      var password = document.getElementById('recoveryPassword').value;
      var confirmation = document.getElementById('recoveryPasswordConfirm').value;
      if (password !== confirmation) {
        showAuthMessage('Konfirmasi kata sandi belum sama.', true);
        document.getElementById('recoveryPasswordConfirm').focus();
        return;
      }
      var button = recoveryForm.querySelector('button[type="submit"]');
      setAuthBusy(true, button);
      try {
        var result = await supabaseClient.auth.updateUser({ password: password });
        if (result.error) throw result.error;
        recoveryForm.reset();
        await supabaseClient.auth.signOut();
        if (window.history && window.history.replaceState) {
          window.history.replaceState(null, document.title, window.location.pathname + window.location.search);
        }
        setAuthMode('login');
        showAuthMessage('Kata sandi berhasil diperbarui. Silakan masuk menggunakan kata sandi baru.', false);
      } catch (error) {
        showAuthMessage('Kata sandi belum dapat diperbarui. Silakan coba kembali.', true);
      } finally {
        setAuthBusy(false, button);
      }
    });
  }

  var forgotButton = document.querySelector('[data-auth-forgot]');
  if (forgotButton) {
    forgotButton.addEventListener('click', async function () {
      if (!supabaseClient) {
        showAuthMessage('Layanan akun belum tersedia. Silakan muat ulang halaman.', true);
        return;
      }
      var email = String((document.getElementById('loginIdentifier') || {}).value || '').trim().toLowerCase();
      if (!email || email.indexOf('@') < 1) {
        showAuthMessage('Masukkan email akun terlebih dahulu, kemudian pilih Lupa kata sandi.', true);
        return;
      }
      try {
        var result = await supabaseClient.auth.resetPasswordForEmail(email, {
          redirectTo: window.location.href.split('#')[0]
        });
        if (result.error) throw result.error;
        showAuthMessage('Jika email terdaftar, tautan pemulihan kata sandi akan dikirim ke kotak masuk.', false);
      } catch (error) {
        showAuthMessage('Permintaan pemulihan kata sandi belum berhasil. Silakan coba kembali.', true);
      }
    });
  }

  if (authSuccess) authSuccess.hidden = true;

  if (!window.supabase || !window.supabase.createClient || !supabaseConfig || !supabaseConfig.baseUrl) {
    showAuthMessage('Layanan akun belum siap. Periksa koneksi internet lalu coba kembali.', true);
  } else {
    try {
      supabaseClient = window.supabase.createClient(supabaseConfig.baseUrl, null, {
        auth: { storageKey: "rt-customer", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
      });
      supabaseClient.auth.onAuthStateChange(function (event) {
        if (event === 'PASSWORD_RECOVERY') {
          isRecoveryFlow = true;
          setAuthMode('recovery');
          showAuthMessage('Silakan buat kata sandi baru untuk akun Anda.', false);
        }
      });
      supabaseClient.auth.getSession().then(function (result) {
        if (isRecoveryFlow) {
          setAuthMode('recovery');
          showAuthMessage('Silakan buat kata sandi baru untuk akun Anda.', false);
          return;
        }
        if (result.data && result.data.session && result.data.session.user) {
          continueToPortal(result.data.session.user);
        }
      }).catch(function () {
        showAuthMessage('Sesi akun belum dapat diperiksa. Silakan masuk kembali.', true);
      });
    } catch (error) {
      showAuthMessage('Layanan akun belum dapat disiapkan. Silakan hubungi bantuan RuangTenang.', true);
    }
  }

  // ===== ARAHKAN CTA KE PANEL AKUN =====
  function saveBookingIntent(partial) {
    try {
      var previous = JSON.parse(sessionStorage.getItem('ruangtenangBookingIntent') || '{}');
      sessionStorage.setItem('ruangtenangBookingIntent', JSON.stringify(Object.assign({}, previous, partial, { updatedAt: new Date().toISOString() })));
    } catch (error) {
      // Pemilihan tetap dapat dilakukan walau penyimpanan sesi browser tidak tersedia.
    }
  }

  function focusAuth(message) {
    if (!authPanel) return;
    authPanel.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (message) showAuthMessage(message, false);
  }

  document.querySelectorAll('[data-paket]').forEach(function (button) {
    button.addEventListener('click', function () {
      saveBookingIntent({ packageName: button.dataset.paket });
      focusAuth('Pilihan paket tersimpan. Silakan masuk atau buat akun untuk melanjutkan pemesanan.');
    });
  });

  // ===== DATA PROFIL KONSULTAN =====
  var team = document.querySelector('.team');
  var direktoriKonsultan = [];
  var profilPublik = new Map();
  var kartuAwal = new Map();
  var kartuTerbit = new Map();
  var kartuTambahan = document.getElementById('kartu-konsultan');
  var profileFrame = null;

  function kunciNama(value) {
    return (value || '').trim().toLowerCase();
  }

  if (team) {
    kartuAwal = new Map(Array.from(team.querySelectorAll('.pro'), function (card) {
      var button = card.querySelector('[data-ahli]');
      return [kunciNama(button ? button.dataset.ahli : ''), card];
    }));
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(value, max));
  }

  function positionProfile(card) {
    if (!card || !header) return;
    var pop = card.querySelector('.pop');
    if (!pop) return;

    var rect = card.getBoundingClientRect();
    var viewport = document.documentElement;
    var gap = 8;
    var margin = 12;
    var viewportTop = header.getBoundingClientRect().bottom + margin;
    var viewportBottom = viewport.clientHeight - margin;
    var right = viewport.clientWidth - margin - rect.right - gap;
    var left = rect.left - gap - margin;
    var sideSpace = Math.floor(Math.max(right, left));
    var preferredWidth = Math.min(320, Math.floor(viewport.clientWidth * 0.88));
    var fitsBeside = sideSpace >= 248;
    var width = fitsBeside ? Math.min(preferredWidth, sideSpace) : preferredWidth;

    pop.style.setProperty('--pop-width', width + 'px');
    var height = pop.offsetHeight;
    var centerX = rect.left + rect.width / 2;
    var centerY = rect.top + rect.height / 2;
    var side, x, y, arrow;

    if (fitsBeside) {
      side = right >= left ? 'right' : 'left';
      x = side === 'right' ? rect.right + gap : rect.left - width - gap;
      y = centerY - height / 2;
      if (rect.bottom > viewportTop && rect.top < viewportBottom) {
        y = clamp(y, viewportTop, viewportBottom - height);
      }
      arrow = clamp(centerY - y, 14, height - 14);
    } else {
      var below = viewportBottom - rect.bottom - gap;
      var above = rect.top - gap - viewportTop;
      side = below >= height || below >= above ? 'below' : 'above';
      x = clamp(centerX - width / 2, margin, viewport.clientWidth - width - margin);
      y = side === 'below' ? rect.bottom + gap : rect.top - height - gap;
      arrow = clamp(centerX - x, 14, width - 14);
    }

    pop.dataset.side = side;
    pop.style.setProperty('--pop-left', (x - rect.left - card.clientLeft) + 'px');
    pop.style.setProperty('--pop-top', (y - rect.top - card.clientTop) + 'px');
    pop.style.setProperty('--pop-arrow', arrow + 'px');
  }

  function pasangInteraksiProfil(card) {
    function showProfile() {
      card.classList.remove('pop-dismissed');
      positionProfile(card);
    }
    card.addEventListener('pointerenter', showProfile);
    card.addEventListener('focusin', showProfile);
    card.addEventListener('click', function (event) {
      if (window.matchMedia('(hover: none)').matches && !event.target.closest('button, .pop')) {
        card.focus({ preventScroll: true });
        showProfile();
      }
    });
  }

  function refreshProfiles() {
    if (!team || profileFrame) return;
    profileFrame = requestAnimationFrame(function () {
      profileFrame = null;
      team.querySelectorAll('.pro:hover, .pro:focus-within').forEach(positionProfile);
    });
  }

  function tampilkanProfilPublik() {
    if (!team || !kartuTambahan) return;
    var used = new Set();

    direktoriKonsultan.forEach(function (person) {
      var row = profilPublik.get(person.id) || {profil: {nama: person.nama}};

      var card = kartuTerbit.get(person.id)
        || kartuAwal.get(kunciNama(person.nama))
        || kartuAwal.get(kunciNama(row.nama_kartu));

      if (card && used.has(card)) return;

      if (!card) {
        card = kartuTambahan.content.firstElementChild.cloneNode(true);
        var tooltipId = 'profil-ahli-database-' + (team.childElementCount + 1);
        var pop = card.querySelector('.pop');
        if (pop) pop.id = tooltipId;
        card.setAttribute('aria-describedby', tooltipId);
        team.append(card);
        pasangInteraksiProfil(card);
      }

      used.add(card);
      kartuTerbit.set(person.id, card);
      var button = card.querySelector('[data-ahli]');
      if (button) {
        button.dataset.ahli = person.nama;
        button.dataset.konsultanId = person.id;
        button.disabled = false;
      }

      card.querySelectorAll('[data-profil]').forEach(function (element) {
        var field = element.dataset.profil;
        var value = row.profil[field];
        element.textContent = value || (element.tagName === 'DD' ? 'Belum diisi' : '');
      });

      var fallback = card.querySelector('.pro-initials');
      var photo = card.querySelector('img');
      if (fallback) {
        fallback.textContent = String(row.profil.nama || person.nama).split(/\s+/)
          .filter(Boolean).slice(0, 2)
          .map(function (word) { return Array.from(word)[0].toUpperCase(); }).join('');
      }
      if (photo && fallback && window.RuangTenangProfil) {
        window.RuangTenangProfil.applyPhoto(photo, fallback, {
          foto_url: row.profil.foto_url,
          foto_awal: row.profil.foto_awal || photo.dataset.fotoAwal
        });
      }
    });
    var status = document.getElementById('directory-state');
    if (status) { status.hidden = used.size > 0; status.textContent = 'Belum ada konsultan yang tersedia.'; }
    refreshProfiles();
  }

  async function muatDirektoriKonsultan() {
    try {
      var response = await fetch(API_KONSULTAN, {
        method: 'GET',
        cache: 'no-store',
        headers: { Accept: 'application/json' }
      });
      var json = await response.json();
      if (!response.ok || !json || json.success !== true) {
        throw new Error((json && (json.message || json.detail)) || 'Data konsultan tidak tersedia.');
      }
      direktoriKonsultan = (Array.isArray(json.data) ? json.data : []).map(function (item) {
        return {
          id: String(item.id || ''),
          nama: String(item.nama_tampil || item.nama || '')
        };
      }).filter(function (item) { return item.id && item.nama; });
      tampilkanProfilPublik();
    } catch (error) {
      var state = document.getElementById('directory-state');
      if (state) state.textContent = 'Daftar konsultan belum dapat dimuat. Muat ulang untuk mencoba lagi.';
      console.warn('Direktori konsultan belum dapat dimuat.', error);
    }
  }

  async function muatProfilPublik() {
    var config = window.RUANGTENANG_API;
    if (!config || !config.baseUrl) return;
    try {
      var response = await fetch(config.baseUrl + '/public-rpc.php', {
        method: 'POST', cache: 'no-store',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ name: 'rt_daftar_profil_publik_v1' })
      });
      if (!response.ok) return;
      var envelope = await response.json();
      if (envelope && envelope.error) return;
      var rows = envelope && envelope.data;
      if (!Array.isArray(rows)) return;
      profilPublik = new Map(rows.filter(function (row) {
        return typeof row.konsultan_id === 'string' && row.profil && typeof row.profil.nama === 'string';
      }).map(function (row) {
        return [row.konsultan_id, row];
      }));
      tampilkanProfilPublik();
    } catch (error) {
      console.warn('Profil terbaru belum dapat dimuat.', error);
    }
  }

  if (team) {
    team.querySelectorAll('.pro').forEach(pasangInteraksiProfil);

    team.addEventListener('click', function (event) {
      var button = event.target.closest('button[data-ahli]');
      if (!button || button.disabled) return;
      saveBookingIntent({ consultantName: button.dataset.ahli });
      focusAuth('Pilihan konsultan tersimpan. Silakan masuk atau buat akun untuk melanjutkan pemesanan.');
    });

    document.addEventListener('keydown', function (event) {
      if (event.key !== 'Escape') return;
      team.querySelectorAll('.pro:hover, .pro:focus-within').forEach(function (card) {
        card.classList.add('pop-dismissed');
      });
    });

    window.addEventListener('resize', refreshProfiles);
    window.addEventListener('scroll', refreshProfiles, { passive: true });
    muatDirektoriKonsultan();
    muatProfilPublik();
  }

  // ===== FAQ ACCORDION =====
  var faqItems = document.querySelectorAll('.faq-item');
  faqItems.forEach(function (item) {
    var question = item.querySelector('.faq-q');
    if (!question) return;
    question.addEventListener('click', function () {
      var willOpen = !item.classList.contains('open');
      faqItems.forEach(function (other) {
        other.classList.remove('open');
        var otherQuestion = other.querySelector('.faq-q');
        if (otherQuestion) otherQuestion.setAttribute('aria-expanded', 'false');
      });
      if (willOpen) {
        item.classList.add('open');
        question.setAttribute('aria-expanded', 'true');
      }
    });
  });

  // Default state: login tab is active.
  setAuthMode(isRecoveryFlow ? 'recovery' : 'login');
  if (isRecoveryFlow) showAuthMessage('Silakan buat kata sandi baru untuk akun Anda.', false);
  if (!supabaseClient) {
    showAuthMessage('Layanan akun belum siap. Silakan muat ulang halaman atau hubungi bantuan RuangTenang.', true);
  }
})();
