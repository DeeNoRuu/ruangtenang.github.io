/* RuangTenang API client: antarmuka kompatibel untuk aplikasi lama, seluruh data lewat PHP. */
(function (global) {
  'use strict';


  function baseUrl() {
    var base = (global.RUANGTENANG_API && global.RUANGTENANG_API.baseUrl) || '/api';
    return String(base).replace(/\/$/, '');
  }

  function makeError(code, message, status) {
    return { code: code || 'REQUEST_FAILED', message: message || 'Permintaan belum berhasil. Silakan coba kembali.', status: status || 0 };
  }

  async function request(path, options) {
    options = options || {};
    var headers = { 'Accept': 'application/json' };
    if (options.body !== undefined && options.body !== null) headers['Content-Type'] = 'application/json';
    if (options.token) headers['Authorization'] = 'Bearer ' + options.token;
    // Beberapa konfigurasi hosting bersama tidak meneruskan header Authorization
    // ke PHP-FPM. Kirim token sesi juga di body sebagai fallback; server tetap
    // memvalidasinya ke layanan autentikasi sebelum mengakses data.
    var requestBody = options.body;
    if (options.token && requestBody && typeof requestBody === 'object' && !Array.isArray(requestBody)) {
      requestBody = Object.assign({}, requestBody, { _access_token: options.token });
    }
    var response;
    try {
      response = await fetch(baseUrl() + '/' + path.replace(/^\//, ''), {
        method: options.method || 'POST',
        headers: headers,
        body: requestBody === undefined || requestBody === null ? undefined : JSON.stringify(requestBody),
        cache: 'no-store',
        credentials: 'same-origin'
      });
    } catch (error) {
      return { data: null, error: makeError('API_UNAVAILABLE', 'Koneksi belum tersedia. Periksa internet lalu coba kembali.') };
    }
    var payload = null;
    try { payload = await response.json(); } catch (error) {}
    if (payload && Object.prototype.hasOwnProperty.call(payload, 'error')) {
      return { data: payload.data === undefined ? null : payload.data, error: payload.error || null };
    }
    if (!response.ok) return { data: null, error: makeError('HTTP_' + response.status, 'Permintaan belum berhasil. Silakan coba kembali.', response.status) };
    return { data: payload, error: null };
  }

  function createClient(_url, _key, options) {
    options = options || {};
    var authOptions = options.auth || {};
    var listeners = new Set();
    var storageKey = authOptions.storageKey || 'rt-api-session';
    var persistSession = authOptions.persistSession !== false;
    var memorySession = null;
    var refreshPromise = null;
    var hashProcessed = false;

    function notify(event, session) {
      listeners.forEach(function (entry) {
        try { entry(event, session || null); } catch (error) { setTimeout(function () { throw error; }, 0); }
      });
    }

    function readSession() {
      if (memorySession) return memorySession;
      if (!persistSession) return null;
      try {
        var raw = global.localStorage.getItem(storageKey);
        if (!raw) return null;
        var parsed = JSON.parse(raw);
        if (parsed && parsed.currentSession) parsed = parsed.currentSession;
        if (!parsed || !parsed.access_token) return null;
        if (!parsed.expires_at && parsed.expires_in) parsed.expires_at = Math.floor(Date.now() / 1000) + Number(parsed.expires_in);
        memorySession = parsed;
        return parsed;
      } catch (error) { return null; }
    }

    function saveSession(session) {
      if (session && session.access_token) {
        if (!session.expires_at && session.expires_in) session.expires_at = Math.floor(Date.now() / 1000) + Number(session.expires_in);
        memorySession = session;
        if (persistSession) {
          try { global.localStorage.setItem(storageKey, JSON.stringify(session)); } catch (error) {}
        }
      } else clearSession();
    }

    function clearSession() {
      memorySession = null;
      if (persistSession) {
        try { global.localStorage.removeItem(storageKey); } catch (error) {}
      }
    }

    async function authRequest(action, payload, token, redirectTo) {
      return request('auth.php', {
        method: 'POST', token: token,
        body: { action: action, payload: payload || {}, redirectTo: redirectTo || undefined }
      });
    }

    async function refreshSession() {
      var current = readSession();
      if (!current || !current.refresh_token) return { session: null, error: makeError('SESSION_MISSING', 'Sesi telah berakhir. Silakan masuk kembali.', 401) };
      if (refreshPromise) return refreshPromise;
      refreshPromise = (async function () {
        var result = await authRequest('refresh', { refresh_token: current.refresh_token });
        if (result.error || !result.data || !result.data.access_token) {
          clearSession();
          notify('SIGNED_OUT', null);
          return { session: null, error: result.error || makeError('SESSION_EXPIRED', 'Sesi telah berakhir. Silakan masuk kembali.', 401) };
        }
        saveSession(result.data);
        notify('TOKEN_REFRESHED', result.data);
        return { session: result.data, error: null };
      })();
      try { return await refreshPromise; } finally { refreshPromise = null; }
    }

    async function currentSession() {
      if (authOptions.detectSessionInUrl && !hashProcessed) {
        hashProcessed = true;
        try {
          var hash = new URLSearchParams((global.location.hash || '').replace(/^#/, ''));
          var accessToken = hash.get('access_token');
          var refreshToken = hash.get('refresh_token');
          if (accessToken && refreshToken) {
            var session = {
              access_token: accessToken,
              refresh_token: refreshToken,
              token_type: hash.get('token_type') || 'bearer',
              expires_in: Number(hash.get('expires_in') || 3600),
              expires_at: Math.floor(Date.now() / 1000) + Number(hash.get('expires_in') || 3600),
              user: null
            };
            saveSession(session);
            notify(hash.get('type') === 'recovery' ? 'PASSWORD_RECOVERY' : 'SIGNED_IN', session);
          }
        } catch (error) {}
      }
      var session = readSession();
      if (!session) return null;
      if (!session.user && session.access_token) {
        var userResult = await authRequest('get_user', {}, session.access_token);
        if (!userResult.error && userResult.data) {
          session.user = userResult.data;
          saveSession(session);
        }
      }
      var expiresAt = Number(session.expires_at || 0);
      if (expiresAt && expiresAt < Math.floor(Date.now() / 1000) + 60) {
        var refreshed = await refreshSession();
        return refreshed.session;
      }
      return session;
    }

    async function bearerToken() {
      var session = await currentSession();
      return session && session.access_token ? session.access_token : '';
    }

    var auth = {
      signInWithPassword: async function (credentials) {
        var result = await authRequest('login', credentials || {});
        if (result.error) return { data: { user: null, session: null }, error: result.error };
        var session = result.data || null;
        if (session && session.access_token) {
          saveSession(session);
          notify('SIGNED_IN', session);
          return { data: { user: session.user || null, session: session }, error: null };
        }
        return { data: { user: session && session.user || null, session: null }, error: null };
      },
      signUp: async function (optionsArg) {
        optionsArg = optionsArg || {};
        var payload = { email: optionsArg.email, password: optionsArg.password, data: optionsArg.options && optionsArg.options.data ? optionsArg.options.data : {} };
        var redirect = optionsArg.options && optionsArg.options.emailRedirectTo;
        var result = await authRequest('signup', payload, '', redirect);
        if (result.error) return { data: { user: null, session: null }, error: result.error };
        var data = result.data || {};
        if (data.session && data.session.access_token) {
          saveSession(data.session);
          notify('SIGNED_IN', data.session);
        }
        return { data: { user: data.user || null, session: data.session || null }, error: null };
      },
      signOut: async function () {
        var token = await bearerToken();
        await authRequest('logout', {}, token);
        clearSession();
        notify('SIGNED_OUT', null);
        return { error: null };
      },
      getSession: async function () {
        var session = await currentSession();
        return { data: { session: session }, error: null };
      },
      getUser: async function () {
        var token = await bearerToken();
        if (!token) return { data: { user: null }, error: makeError('SESSION_MISSING', 'Sesi belum tersedia.', 401) };
        var result = await authRequest('get_user', {}, token);
        if (result.error) {
          if (result.error.status === 401 || result.error.code === '401' || result.error.code === '42501') {
            clearSession();
            notify('SIGNED_OUT', null);
          }
          return { data: { user: null }, error: result.error };
        }
        var session = readSession();
        if (session) { session.user = result.data; saveSession(session); }
        return { data: { user: result.data || null }, error: null };
      },
      updateUser: async function (attributes) {
        var token = await bearerToken();
        if (!token) return { data: { user: null }, error: makeError('SESSION_MISSING', 'Sesi belum tersedia.', 401) };
        var result = await authRequest('update_user', attributes || {}, token);
        if (result.error) return { data: { user: null }, error: result.error };
        var session = readSession();
        if (session) { session.user = result.data; saveSession(session); }
        notify('USER_UPDATED', session);
        return { data: { user: result.data || null }, error: null };
      },
      resetPasswordForEmail: async function (email, optionsArg) {
        optionsArg = optionsArg || {};
        return authRequest('reset_password', { email: email }, '', optionsArg.redirectTo);
      },
      onAuthStateChange: function (callback) {
        if (typeof callback === 'function') listeners.add(callback);
        return { data: { subscription: { unsubscribe: function () { listeners.delete(callback); } } } };
      }
    };

    function rpc(name, args) {
      return (async function () {
        var token = await bearerToken();
        if (!token) return { data: null, error: makeError('SESSION_MISSING', 'Silakan masuk kembali.', 401) };
        return request('rpc.php', { method: 'POST', token: token, body: { name: name, args: args || {} } });
      })();
    }

    function invokeFunction(name, optionsArg) {
      optionsArg = optionsArg || {};
      return (async function () {
        var token = await bearerToken();
        if (!token) return { data: null, error: makeError('SESSION_MISSING', 'Silakan masuk kembali.', 401) };
        return request('function.php', { method: 'POST', token: token, body: { name: name, body: optionsArg.body || {} } });
      })();
    }

    function QueryBuilder(table) {
      this.table = table;
      this.method = 'GET';
      this.query = {};
      this.body = null;
      this.wantRepresentation = false;
      this.singleResult = false;
      this.resolution = '';
    }
    QueryBuilder.prototype.select = function (columns) {
      this.query.select = columns || '*';
      if (this.method !== 'GET') this.wantRepresentation = true;
      return this;
    };
    QueryBuilder.prototype.eq = function (column, value) { this.query[column] = 'eq.' + String(value); return this; };
    QueryBuilder.prototype.order = function (column, optionsArg) {
      optionsArg = optionsArg || {};
      this.query.order = String(column) + '.' + (optionsArg.ascending === false ? 'desc' : 'asc');
      return this;
    };
    QueryBuilder.prototype.limit = function (value) { this.query.limit = String(Number(value)); return this; };
    QueryBuilder.prototype.maybeSingle = function () { this.singleResult = 'maybe'; return this; };
    QueryBuilder.prototype.single = function () { this.singleResult = 'single'; return this; };
    QueryBuilder.prototype.insert = function (value) { this.method = 'POST'; this.body = value; return this; };
    QueryBuilder.prototype.upsert = function (value, optionsArg) {
      optionsArg = optionsArg || {};
      this.method = 'POST'; this.body = value;
      if (optionsArg.onConflict) this.query.on_conflict = optionsArg.onConflict;
      this.resolution = optionsArg.ignoreDuplicates ? 'ignore-duplicates' : 'merge-duplicates';
      return this;
    };
    QueryBuilder.prototype.update = function (value) { this.method = 'PATCH'; this.body = value; return this; };
    QueryBuilder.prototype.delete = function () { this.method = 'DELETE'; this.body = null; return this; };
    QueryBuilder.prototype.execute = async function () {
      var token = await bearerToken();
      if (!token) return { data: null, error: makeError('SESSION_MISSING', 'Silakan masuk kembali.', 401) };
      var result = await request('rest.php', {
        method: 'POST', token: token,
        body: {
          table: this.table, method: this.method, query: this.query, body: this.body,
          returnRepresentation: this.wantRepresentation, resolution: this.resolution,
          single: this.singleResult === 'single'
        }
      });
      if (result.error) return result;
      var data = result.data;
      if (this.singleResult) {
        if (Array.isArray(data)) {
          if (data.length === 0 && this.singleResult === 'maybe') data = null;
          else if (data.length === 1) data = data[0];
          else if (data.length === 0) return { data: null, error: makeError('PGRST116', 'Data tidak ditemukan.', 406) };
          else return { data: null, error: makeError('PGRST116', 'Hasil tidak tunggal.', 406) };
        }
      }
      return { data: data, error: null };
    };
    QueryBuilder.prototype.then = function (resolve, reject) { return this.execute().then(resolve, reject); };
    QueryBuilder.prototype.catch = function (reject) { return this.execute().catch(reject); };
    QueryBuilder.prototype.finally = function (callback) { return this.execute().finally(callback); };

    return {
      auth: auth,
      rpc: rpc,
      from: function (table) { return new QueryBuilder(table); },
      functions: { invoke: invokeFunction }
    };
  }

  global.supabase = { createClient: createClient };
})(window);
