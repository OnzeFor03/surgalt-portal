(() => {
  'use strict';

  const CFG = window.SITE_CONFIG || {};
  const SMS = window.SMS_CONFIG || { mode: 'demo', provider: 'none', edgeFunctionUrl: '', resendSeconds: 60 };
  const STORAGE_KEY = 'ttsuzg_training_session_v1';
  const CATEGORIES = ['Бүгд', 'Иргэдэд', 'Аж ахуйн нэгжид', 'Төрийн албан хаагчдад'];

  const sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true }
  });

  const state = {
    phoneSession: loadPhoneSession(),
    adminUser: null,
    isAdmin: false,
    systems: [],
    questions: [],
    loadedData: false,
    // Catalog filters
    search: '',
    category: 'Бүгд',
    watchFilter: 'all', // 'all' | 'unwatched' | 'watched'
    // OTP UI state
    otpStep: 'phone', // 'phone' | 'code'
    otpPhone: '',
    otpName: '',
    otpNameError: '',
    otpPhoneError: '',
    otpEmail: '',
    otpEmailError: '',
    otpDemoCode: '',
    otpError: '',
    otpSuccess: false,
    otpBusy: false,
    otpResendLeft: 0,
    otpTimerId: null,
    // Admin UI state
    adminTab: 'systems', // 'systems' | 'questions'
    adminQFilter: 'all', // 'all' | 'unanswered' | 'answered'
    adminQSystem: 'all'
  };

  const $ = (sel, root = document) => root.querySelector(sel);
  const mainEl = $('#main');
  const modalRoot = $('#modalRoot');
  const toastHost = $('#toastHost');

  // ---------- Helpers ----------
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function loadPhoneSession() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const obj = JSON.parse(raw);
      if (obj && obj.phone && String(obj.name || '').trim().length >= 2 &&
          (obj.session_token || (obj.method === 'email' && obj.user_id))) return obj;
    } catch (_) {}
    return null;
  }

  function savePhoneSession(sess) {
    state.phoneSession = sess;
    try {
      if (sess) localStorage.setItem(STORAGE_KEY, JSON.stringify(sess));
      else localStorage.removeItem(STORAGE_KEY);
    } catch (_) {}
  }

  function formatPhoneInput(val) {
    const d = String(val || '').replace(/\D/g, '').slice(0, 8);
    return d.length > 4 ? d.slice(0, 4) + '-' + d.slice(4) : d;
  }

  function cleanDigits(val) {
    return String(val || '').replace(/\D/g, '');
  }

  function formatDate(iso) {
    if (!iso) return '';
    try {
      const d = new Date(iso);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      const hh = String(d.getHours()).padStart(2, '0');
      const mm = String(d.getMinutes()).padStart(2, '0');
      return y + '.' + m + '.' + day + ' ' + hh + ':' + mm;
    } catch (_) {
      return '';
    }
  }

  let toastTimer = null;
  function toast(msg, type = 'info') {
    clearTimeout(toastTimer);
    toastHost.innerHTML = '';
    const el = document.createElement('div');
    el.className = 'toast' + (type === 'ok' ? ' ok' : type === 'err' ? ' err' : '');
    el.textContent = msg;
    toastHost.appendChild(el);
    toastTimer = setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(6px)';
      el.style.transition = 'opacity .2s, transform .2s';
      setTimeout(() => { if (el.parentNode) el.remove(); }, 220);
    }, 3000);
  }

  function validName(n) {
    return String(n || '').trim().length >= 2;
  }

  const PENDING_KEY = 'ttsuzg_training_email_pending_v1';
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  function maskPhone(d) {
    d = String(d || '').replace(/\D/g, '');
    return d.length === 8 ? d.slice(0, 4) + '-**' + d.slice(6) : d;
  }
  function validEmail(e) {
    return EMAIL_RE.test(String(e || '').trim());
  }
  function roleOf(user) {
    return user && user.app_metadata ? user.app_metadata.role : null;
  }
  function isStaffUser(user) {
    const r = roleOf(user);
    return r === 'admin' || r === 'staff';
  }
  function savePendingProfile(p) {
    try { if (p) localStorage.setItem(PENDING_KEY, JSON.stringify(p)); else localStorage.removeItem(PENDING_KEY); } catch (_) {}
  }
  function loadPendingProfile() {
    try { const o = JSON.parse(localStorage.getItem(PENDING_KEY) || 'null'); return o && typeof o === 'object' ? o : null; } catch (_) { return null; }
  }

  // Build the portal session for a verified email-OTP user from Supabase Auth user + saved profile.
  function emailSessionFromUser(user, hint) {
    if (!user || isStaffUser(user)) return null;
    if (!user.email_confirmed_at && !user.confirmed_at) return null;
    const meta = user.user_metadata || {};
    const pend = loadPendingProfile() || {};
    const sameEmail = pend.email && user.email && pend.email.toLowerCase() === String(user.email).toLowerCase();
    const h = hint || {};
    const name = String(h.name || (sameEmail && pend.name) || meta.full_name || '').trim();
    let phone = String(h.phone || (sameEmail && pend.phone) || meta.phone || '').replace(/\D/g, '');
    if (phone.length !== 8) phone = '';
    if (name.length < 2 || !phone) return { incomplete: true, user };
    return {
      method: 'email',
      user_id: user.id,
      email: user.email || '',
      name: name,
      phone: phone,
      phone_masked: maskPhone(phone),
      verified_at: new Date().toISOString()
    };
  }

  // After email verification (6-digit code or magic-link redirect): persist profile to user_metadata + localStorage.
  async function completeEmailLogin(user, hint) {
    let sess = emailSessionFromUser(user, hint);
    if (!sess) return false;
    if (sess.incomplete) {
      state.otpError = 'Таны бүртгэлийн нэр, утасны дугаар олдсонгүй. Мэдээллээ дахин оруулж баталгаажуулна уу.';
      state.otpStep = 'phone';
      try { await sb.auth.signOut(); } catch (_) {}
      return false;
    }
    const meta = user.user_metadata || {};
    if (meta.full_name !== sess.name || String(meta.phone || '') !== sess.phone) {
      try { await sb.auth.updateUser({ data: { full_name: sess.name, phone: sess.phone } }); } catch (_) {}
    }
    savePhoneSession(sess);
    savePendingProfile(null);
    return true;
  }

  function authErrorMessage(err) {
    const code = (err && (err.code || err.error_code)) || '';
    const msg = String((err && err.message) || err || '');
    if (code === 'over_email_send_rate_limit' || /rate limit/i.test(msg)) {
      return 'Имэйл илгээх хязгаар хэтэрсэн байна. Хэсэг хугацааны дараа дахин оролдоно уу.';
    }
    if (/security purposes|only request this after/i.test(msg)) {
      return 'Хэсэг хугацааны дараа дахин код хүснэ үү.';
    }
    if (code === 'email_address_not_authorized' || /not authorized/i.test(msg)) {
      return 'Энэ имэйл хаяг руу баталгаажуулах имэйл илгээх боломжгүй байна. Өөр имэйл ашиглах эсвэл админд хандана уу.';
    }
    if (code === 'email_address_invalid' || /invalid.*email|email.*invalid/i.test(msg)) {
      return 'Имэйл хаяг буруу байна. Зөв имэйл хаяг оруулна уу.';
    }
    if (/signups not allowed|signup.*disabled/i.test(msg)) {
      return 'Шинэ бүртгэл үүсгэх боломжгүй байна. Админд хандана уу.';
    }
    if (/failed to fetch|network/i.test(msg)) return 'Сүлжээний холболт тасарсан байна. Дахин оролдоно уу.';
    return msg || 'Алдаа гарлаа';
  }

  function hasPortalAccess() {
    return Boolean(state.phoneSession || state.isAdmin);
  }

  function slugify(str) {
    const map = {
      'а':'a','б':'b','в':'v','г':'g','д':'d','е':'e','ё':'yo','ж':'j','з':'z','и':'i','й':'i',
      'к':'k','л':'l','м':'m','н':'n','о':'o','ө':'u','п':'p','р':'r','с':'s','т':'t','у':'u',
      'ү':'u','ф':'f','х':'kh','ц':'ts','ч':'ch','ш':'sh','щ':'sh','ъ':'','ы':'y','ь':'','э':'e','ю':'yu','я':'ya'
    };
    const out = String(str || '').toLowerCase().split('').map(ch => map[ch] !== undefined ? map[ch] : ch).join('')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return out || ('system-' + Date.now().toString(36));
  }

  // ---------- System SVG Icons ----------
  function systemIconSvg(key) {
    const svgs = {
      emongolia: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2L3 7v6c0 5.25 3.84 10.16 9 11 5.16-.84 9-5.75 9-11V7l-9-5z"/><path d="M9 12l2 2 4-4"/></svg>',
      hurdan: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
      ebusiness: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M3 13h18"/></svg>',
      ebarimt: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 3h16v18l-3-2-3 2-2-2-2 2-3-2-3 2V3z"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>',
      gsign: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/><path d="M2 2l7.586 7.586"/><circle cx="11" cy="11" r="2"/></svg>',
      egovmail: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2.5"/><path d="M22 6l-10 7L2 6"/></svg>',
      globe: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8M3.6 15h16.8M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>'
    };
    return svgs[key] || svgs.globe;
  }

  function parseVideoSource(url) {
    const raw = String(url || '').trim();
    if (!raw) return { kind: 'video', src: 'assets/sample-intro.mp4', label: 'Видео' };
    // YouTube watch / short / youtu.be / embed
    const ytMatch = raw.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
    if (ytMatch) {
      return {
        kind: 'iframe',
        src: 'https://www.youtube-nocookie.com/embed/' + ytMatch[1] + '?rel=0&modestbranding=1',
        label: 'YouTube',
        badgeClass: 'tag-yt'
      };
    }
    // Vimeo
    const vmMatch = raw.match(/vimeo\.com\/(?:video\/)?(\d+)/);
    if (vmMatch) {
      return {
        kind: 'iframe',
        src: 'https://player.vimeo.com/video/' + vmMatch[1],
        label: 'Vimeo',
        badgeClass: 'tag-mp4'
      };
    }
    return { kind: 'video', src: raw, label: 'Видео', badgeClass: 'tag-mp4' };
  }

  // ---------- Data Loading ----------
  async function loadPortalData(force = false) {
    if (state.loadedData && !force) return;
    const [sysRes, qRes] = await Promise.all([
      sb.from('training_systems').select('*').order('sort_order', { ascending: true }).order('created_at', { ascending: true }),
      sb.from('training_questions').select('*').order('created_at', { ascending: false })
    ]);
    if (sysRes.error) throw sysRes.error;
    if (qRes.error) throw qRes.error;
    state.systems = sysRes.data || [];
    state.questions = qRes.data || [];
    state.loadedData = true;
    updateHeader();
  }

  async function syncAdminSession() {
    const { data } = await sb.auth.getSession();
    const user = data && data.session ? data.session.user : null;
    const role = user && user.app_metadata ? user.app_metadata.role : null;
    state.adminUser = user;
    state.isAdmin = Boolean(user && (role === 'admin' || role === 'staff'));
    if (user && !state.isAdmin) {
      const same = state.phoneSession && state.phoneSession.method === 'email' && state.phoneSession.user_id === user.id;
      if (!same) {
        const sess = emailSessionFromUser(user);
        if (sess && !sess.incomplete) {
          await completeEmailLogin(user);
        } else if (state.phoneSession && state.phoneSession.method === 'email') {
          savePhoneSession(null);
        }
      }
    } else if (!user && state.phoneSession && state.phoneSession.method === 'email') {
      // email session expired or signed out elsewhere
      savePhoneSession(null);
    }
    updateHeader();
  }

  // ---------- Header & Navigation ----------
  function updateHeader() {
    const navCatalog = $('#navCatalog');
    const navAdmin = $('#navAdmin');
    const navSep = $('#navSep');
    const navUserPill = $('#navUserPill');
    const navAdminLogin = $('#navAdminLogin');
    const navLogout = $('#navLogout');
    const navUnanswered = $('#navUnanswered');

    document.body.classList.toggle('is-gate', !hasPortalAccess());
    const route = parseRoute();
    navCatalog.classList.toggle('on', route.name === 'catalog' || route.name === 'system');
    navAdmin.classList.toggle('on', route.name === 'admin');

    navAdmin.hidden = !state.isAdmin;
    const unanswered = state.questions.filter(q => !q.admin_reply).length;
    if (state.isAdmin && unanswered > 0) {
      navUnanswered.hidden = false;
      navUnanswered.textContent = String(unanswered);
    } else {
      navUnanswered.hidden = true;
    }

    if (hasPortalAccess()) {
      navSep.hidden = false;
      navUserPill.hidden = false;
      navLogout.hidden = false;
      if (state.isAdmin) {
        navUserPill.className = 'user-pill is-admin';
        navUserPill.innerHTML = '<span class="dot">А</span><span>Админ' + (state.phoneSession ? ' <span class="up-ph">· ' + esc(state.phoneSession.phone_masked) + '</span>' : '') + '</span>';
        navAdminLogin.hidden = true;
      } else {
        navUserPill.className = 'user-pill';
        navUserPill.innerHTML = '<span class="dot">' + esc(initialsOf(state.phoneSession.name)) + '</span><span>' + esc(state.phoneSession.name) + ' <span class="up-ph">· ' + esc(state.phoneSession.phone_masked) + '</span></span>';
        navAdminLogin.hidden = false;
      }
    } else {
      navSep.hidden = true;
      navUserPill.hidden = true;
      navLogout.hidden = true;
      navAdminLogin.hidden = false;
    }
  }

  // ---------- Routing ----------
  function parseRoute() {
    const raw = (location.hash || '#/').replace(/^#/, '');
    if (raw.startsWith('/system/')) {
      return { name: 'system', slug: decodeURIComponent(raw.slice('/system/'.length).split('?')[0]) };
    }
    if (raw.startsWith('/admin')) {
      return { name: 'admin' };
    }
    return { name: 'catalog' };
  }

  async function renderRoute() {
    closeMobileNav();
    updateHeader();

    if (!hasPortalAccess()) {
      renderOtpGate();
      return;
    }

    try {
      if (!state.loadedData) {
        mainEl.innerHTML = '<div class="loading-box"><div class="skel skel-hero"></div><div class="skel-grid"><div class="skel skel-card"></div><div class="skel skel-card"></div><div class="skel skel-card"></div></div></div>';
        await loadPortalData();
      }
    } catch (e) {
      mainEl.innerHTML = '<div class="empty-box"><h3>Өгөгдөл ачаалахад алдаа гарлаа</h3><p>' + esc(e.message || e) + '</p></div>';
      return;
    }

    const route = parseRoute();
    if (route.name === 'admin') {
      if (!state.isAdmin) {
        toast('Админ эрхээр нэвтэрнэ үү', 'err');
        openAdminLoginModal();
        location.hash = '#/';
        return;
      }
      renderAdmin();
    } else if (route.name === 'system') {
      renderSystemWatch(route.slug);
    } else {
      renderCatalog();
    }
    updateHeader();
  }

  // ---------- OTP Login Gate ----------
  function startResendTimer(sec) {
    clearInterval(state.otpTimerId);
    state.otpResendLeft = sec;
    state.otpTimerId = setInterval(() => {
      state.otpResendLeft = Math.max(0, state.otpResendLeft - 1);
      const btn = $('#otpResendBtn');
      if (btn) {
        if (state.otpResendLeft > 0) {
          btn.disabled = true;
          btn.textContent = 'Дахин код авах (' + state.otpResendLeft + ' сек)';
        } else {
          btn.disabled = false;
          btn.textContent = 'Шинэ код авах';
        }
      }
      if (state.otpResendLeft <= 0) clearInterval(state.otpTimerId);
    }, 1000);
  }

  // ---------- Email OTP (Supabase Auth built-in mailer) ----------
  function portalRedirectUrl() {
    return window.location.origin + window.location.pathname;
  }

  async function requestEmailOtp(resend) {
    state.otpBusy = true;
    state.otpError = '';
    renderOtpGate();

    const email = String(state.otpEmail || '').trim().toLowerCase();
    const name = String(state.otpName || '').trim().replace(/\s+/g, ' ');
    const phone = cleanDigits(state.otpPhone);
    try {
      const { error } = await sb.auth.signInWithOtp({
        email: email,
        options: {
          shouldCreateUser: true,
          emailRedirectTo: portalRedirectUrl(),
          data: { full_name: name, phone: phone }
        }
      });
      if (error) throw error;
      savePendingProfile({ email: email, name: name, phone: phone, at: Date.now() });
      state.otpEmail = email;
      state.otpName = name;
      state.otpPhone = phone;
      state.otpDemoCode = '';
      state.otpStep = 'code';
      state.otpError = '';
      startResendTimer(SMS.resendSeconds || 60);
      if (resend) toast('Баталгаажуулах имэйлийг дахин илгээлээ', 'ok');
    } catch (e) {
      state.otpError = authErrorMessage(e) || 'Баталгаажуулах имэйл илгээхэд алдаа гарлаа';
    } finally {
      state.otpBusy = false;
      renderOtpGate();
      if (state.otpStep === 'code') {
        const firstBox = $('.otp-digit');
        if (firstBox) firstBox.focus();
      }
    }
  }

  async function finishEmailLogin(user) {
    const okLogin = await completeEmailLogin(user);
    clearInterval(state.otpTimerId);
    state.otpBusy = false;
    if (!okLogin) { renderOtpGate(); return; }
    state.otpSuccess = true;
    state.otpError = '';
    renderOtpGate();
    toast('Амжилттай нэвтэрлээ. Тавтай морилно уу.', 'ok');
    setTimeout(async () => {
      state.otpSuccess = false;
      state.otpStep = 'phone';
      state.otpDemoCode = '';
      await loadPortalData(true);
      renderRoute();
    }, 650);
  }

  function showOtpVerifyError(msg) {
    state.otpError = msg;
    state.otpBusy = false;
    renderOtpGate();
    const boxes = $('#otpBoxes');
    if (boxes) {
      boxes.classList.add('shake');
      setTimeout(() => boxes.classList.remove('shake'), 480);
    }
    const first = $('.otp-digit');
    if (first) first.focus();
  }

  // Verify a pasted confirmation / magic link (the email currently contains a link, not a code).
  async function verifyEmailLink(link) {
    let tokenHash = '', type = '';
    try {
      const u = new URL(link);
      tokenHash = u.searchParams.get('token') || u.searchParams.get('token_hash') || '';
      type = u.searchParams.get('type') || '';
      if (!tokenHash && u.hash) {
        const hp = new URLSearchParams(u.hash.replace(/^#/, ''));
        tokenHash = hp.get('token') || hp.get('token_hash') || '';
        type = type || hp.get('type') || '';
      }
    } catch (_) {}
    if (!tokenHash) {
      showOtpVerifyError('Имэйл дээрх холбоосыг таньж чадсангүй. Имэйл дэх товчийг дарах эсвэл 6 оронтой кодоо оруулна уу.');
      return;
    }
    const types = [type, 'email', 'signup', 'magiclink'].filter((t, i, arr) => t && arr.indexOf(t) === i);
    let lastErr = null;
    for (const t of types) {
      const { data, error } = await sb.auth.verifyOtp({ token_hash: tokenHash, type: t });
      if (!error && data && data.user) { await finishEmailLogin(data.user); return; }
      lastErr = error;
    }
    showOtpVerifyError(/expired|invalid/i.test(String(lastErr && lastErr.message))
      ? 'Холбоосын хугацаа дууссан эсвэл аль хэдийн ашиглагдсан байна. «Шинэ код авах» дарж дахин имэйл авна уу.'
      : authErrorMessage(lastErr));
  }

  async function verifyEmailOtpCode(code) {
    if (state.otpBusy) return;
    if (!validName(state.otpName)) {
      state.otpStep = 'phone';
      state.otpNameError = NAME_ERR;
      state.otpError = '';
      renderOtpGate();
      const n = $('#otpNameInput'); if (n) n.focus();
      return;
    }
    state.otpBusy = true;
    state.otpError = '';
    const submitBtn = $('#otpVerifyBtn');
    if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Шалгаж байна…'; }

    try {
      const email = String(state.otpEmail || '').trim().toLowerCase();
      let result = await sb.auth.verifyOtp({ email: email, token: code, type: 'email' });
      if (result.error) {
        // First-time sign-ups receive a "Confirm signup" email; its code verifies with type 'signup'.
        const second = await sb.auth.verifyOtp({ email: email, token: code, type: 'signup' });
        if (!second.error) result = second;
      }
      if (result.error || !result.data || !result.data.user) {
        const m = String(result.error && result.error.message || '');
        showOtpVerifyError(/expired|invalid/i.test(m)
          ? 'Баталгаажуулах код буруу эсвэл хугацаа дууссан байна. Имэйл дээрх товчийг дарсан бол шууд нэвтэрнэ; эсвэл «Шинэ код авах» дарна уу.'
          : authErrorMessage(result.error));
        return;
      }
      await finishEmailLogin(result.data.user);
    } catch (e) {
      state.otpError = authErrorMessage(e) || 'Шалгахад алдаа гарлаа';
      state.otpBusy = false;
      renderOtpGate();
    }
  }

  const NAME_ERR = 'Овог, нэрээ заавал оруулна уу (дор хаяж 2 тэмдэгт).';
  const PHONE_ERR = '8 оронтой утасны дугаар оруулна уу (жнь: 9911-2233).';
  const EMAIL_ERR = 'Зөв имэйл хаяг оруулна уу (жнь: name@example.com).';

  const SHOWCASE_SYSTEMS = [
    { id: '_em', slug: 'e-mongolia', title: 'E-Mongolia', icon: 'emongolia', duration: '06:40' },
    { id: '_hu', slug: 'hurdan', title: 'ХУРДАН', icon: 'hurdan', duration: '08:15' },
    { id: '_gs', slug: 'gsign', title: 'Тоон гарын үсэг', icon: 'gsign', duration: '06:10' }
  ];

  function renderOtpGate() {
    document.body.classList.add('is-gate');
    const isCode = state.otpStep === 'code';
    const nameErr = state.otpNameError || '';
    const phoneErr = state.otpPhoneError || '';
    const emailErr = state.otpEmailError || '';
    const [dEm, dHu, dGs] = SHOWCASE_SYSTEMS;
    const deckCard = (sys, cls, idx, label) =>
      '<div class="deck-card ' + cls + '">' + thumbHtml(sys, { idx: idx, noDone: true }) +
        '<div class="deck-cap"><b>' + esc(label || sys.title) + '</b><span>' + esc(sys.duration) + '</span></div></div>';
    const mailIcon = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="2.5"/><path d="M22 6l-10 7L2 6"/></svg>';

    mainEl.innerHTML =
      '<div class="auth-shell view-enter">' +
        '<section class="show-col" aria-label="Платформын танилцуулга">' +
          '<div class="show-lockup">' +
            '<img src="assets/emblem.svg" alt="ТЦҮЗГ-ын албан ёсны лого">' +
            '<div><b>' + esc(CFG.orgName || 'Төрийн цахим үйлчилгээний зохицуулалтын газар') + '</b><small>Цахим хөгжил, инновац, харилцаа холбооны яам</small></div>' +
          '</div>' +
          '<div class="show-main">' +
            '<span class="show-eyebrow"><i></i>Видео сургалтын портал</span>' +
            '<h1>Цахим сургалтын <em>нэгдсэн платформ</em></h1>' +
            '<p class="show-sub">Төрийн цахим системүүдэд бүртгүүлэх, ашиглах видео зааврыг үзээд, тодруулах асуултаа шууд үлдээгээрэй.</p>' +
            '<div class="metric-row">' +
              '<span class="metric"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/></svg><b>6</b> систем</span>' +
              '<span class="metric"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="m10 9.5 5 2.5-5 2.5z"/></svg>Видео хичээл</span>' +
              '<span class="metric"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-5.1A8 8 0 1 1 21 12z"/></svg>Шууд асуулт-хариулт</span>' +
            '</div>' +
            '<div class="deck" aria-hidden="true">' +
              deckCard(dHu, 'd2', '02', 'ХУРДАН') +
              '<div class="deck-side">' + deckCard(dEm, 'd1', '01', 'E-Mongolia') + deckCard(dGs, 'd3', '05', 'Тоон гарын үсэг') + '</div>' +
            '</div>' +
          '</div>' +
          '<div class="show-foot">© ' + new Date().getFullYear() + ' ' + esc(CFG.shortName || 'ТЦҮЗГ') + ' · Бүх эрх хуулиар хамгаалагдсан.</div>' +
        '</section>' +

        '<section class="auth-col">' +
        '<div class="auth-card">' +
          '<div class="auth-head">' +
            '<span class="auth-kicker">Нэвтрэх</span>' +
            '<h1>' + (isCode ? 'Имэйлээ шалгана уу' : 'Сургалтын порталд нэвтрэх') + '</h1>' +
            '<p>' + (isCode
              ? '<strong>' + esc(state.otpName) + '</strong>, таны <strong>' + esc(state.otpEmail) + '</strong> имэйл рүү баталгаажуулах линк / 6 оронтой код илгээлээ.'
              : 'Овог, нэр, утасны дугаар болон имэйл хаягаа оруулж баталгаажуулснаар бүх видео сургалт нээгдэнэ.') + '</p>' +
          '</div>' +

          '<div class="auth-steps" aria-hidden="true">' +
            '<span class="' + (!isCode ? 'on' : 'done') + '"><i>' + (isCode ? '✓' : '1') + '</i> Мэдээлэл</span><span class="sep"></span>' +
            '<span class="' + (isCode ? 'on' : '') + '"><i>2</i> Имэйл баталгаажуулах</span>' +
          '</div>' +

          (state.otpError ? '<div class="auth-err" role="alert">' + esc(state.otpError) + '</div>' : '') +
          (state.otpSuccess ? '<div class="auth-ok"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg> Амжилттай баталгаажлаа</div>' : '') +

          (!isCode ? (
            '<form id="otpPhoneForm" novalidate>' +
              '<div class="field">' +
                '<label for="otpNameInput">Овог, нэр <span class="req" aria-hidden="true">*</span></label>' +
                '<input id="otpNameInput" class="input' + (nameErr ? ' is-invalid' : '') + '" type="text" maxlength="60" placeholder="Жнь: Б.Болд" autocomplete="name" value="' + esc(state.otpName) + '" required aria-required="true"' + (nameErr ? ' aria-invalid="true" aria-describedby="otpNameErr"' : '') + '>' +
                (nameErr ? '<span class="field-err" id="otpNameErr" role="alert">' + esc(nameErr) + '</span>' : '') +
              '</div>' +
              '<div class="field">' +
                '<label for="otpPhoneInput">Утасны дугаар <span class="req" aria-hidden="true">*</span></label>' +
                '<div class="phone-wrap' + (phoneErr ? ' is-invalid' : '') + '">' +
                  '<span class="phone-prefix">+976</span>' +
                  '<input id="otpPhoneInput" type="tel" inputmode="numeric" autocomplete="tel" placeholder="9911-2233" maxlength="9" value="' + esc(formatPhoneInput(state.otpPhone)) + '" required aria-required="true"' + (phoneErr ? ' aria-invalid="true" aria-describedby="otpPhoneErr"' : '') + '>' +
                '</div>' +
                (phoneErr
                  ? '<span class="field-err" id="otpPhoneErr" role="alert">' + esc(phoneErr) + '</span>'
                  : '<div class="hint">Асуулт, хариултад таны нэр болон нууцалсан дугаар (9911-**33) харагдана.</div>') +
              '</div>' +
              '<div class="field">' +
                '<label for="otpEmailInput">Имэйл хаяг <span class="req" aria-hidden="true">*</span></label>' +
                '<input id="otpEmailInput" class="input' + (emailErr ? ' is-invalid' : '') + '" type="email" inputmode="email" maxlength="120" placeholder="Жнь: name@example.com" autocomplete="email" autocapitalize="off" spellcheck="false" value="' + esc(state.otpEmail) + '" required aria-required="true"' + (emailErr ? ' aria-invalid="true" aria-describedby="otpEmailErr"' : '') + '>' +
                (emailErr
                  ? '<span class="field-err" id="otpEmailErr" role="alert">' + esc(emailErr) + '</span>'
                  : '<div class="hint">Баталгаажуулах линк / кодыг энэ имэйл хаяг руу илгээнэ.</div>') +
              '</div>' +
              '<button type="submit" class="btn btn-primary btn-block" id="otpSendBtn"' + (state.otpBusy ? ' disabled' : '') + '>' +
                (state.otpBusy ? 'Имэйл илгээж байна…' : 'Баталгаажуулах код авах') +
              '</button>' +
            '</form>'
          ) : (
            '<div class="email-sent-banner" id="emailSentBanner">' +
              '<span class="esb-ico">' + mailIcon + '</span>' +
              '<div class="esb-txt">' +
                '<b>Таны имэйл рүү баталгаажуулах линк / 6 оронтой код илгээлээ</b>' +
                '<span>Имэйл дээрх товчийг дарах эсвэл 6 оронтой кодоо доор оруулна уу. Имэйл харагдахгүй бол «Спам» хавтсаа шалгаарай.</span>' +
              '</div>' +
            '</div>' +
            '<form id="otpCodeForm" novalidate>' +
              '<label class="otp-label" for="otpDigit0">6 оронтой код</label>' +
              '<div class="otp-boxes' + (state.otpSuccess ? ' ok' : '') + '" id="otpBoxes" aria-label="6 оронтой баталгаажуулах код">' +
                [0,1,2,3,4,5].map(i => '<input class="otp-digit" id="otpDigit' + i + '" type="text" inputmode="numeric" maxlength="1" autocomplete="one-time-code" data-idx="' + i + '" aria-label="Код ' + (i+1) + '">').join('') +
              '</div>' +
              '<div class="otp-meta">' +
                '<button type="button" class="link-btn" id="otpBackBtn">← Мэдээлэл засах</button>' +
                '<button type="button" class="link-btn" id="otpResendBtn"' + (state.otpResendLeft > 0 ? ' disabled' : '') + '>' +
                  (state.otpResendLeft > 0 ? 'Дахин илгээх (' + state.otpResendLeft + ' сек)' : 'Дахин имэйл илгээх') +
                '</button>' +
              '</div>' +
              '<button type="submit" class="btn btn-primary btn-block" id="otpVerifyBtn"' + (state.otpBusy ? ' disabled' : '') + '>' +
                (state.otpBusy ? 'Шалгаж байна…' : 'Баталгаажуулж нэвтрэх') +
              '</button>' +
            '</form>' +
            '<details class="link-fallback" id="linkFallback"' + (state.otpLinkOpen ? ' open' : '') + '>' +
              '<summary>Имэйл дэх товч ажиллахгүй байна уу? Холбоосыг хуулж оруулах</summary>' +
              '<form id="otpLinkForm" novalidate>' +
                '<input id="otpLinkInput" class="input" type="url" placeholder="Имэйл дэх «Confirm» холбоосыг хуулж энд буулгана уу" autocomplete="off" spellcheck="false">' +
                '<button type="submit" class="btn btn-soft" id="otpLinkBtn">Холбоосоор баталгаажуулах</button>' +
              '</form>' +
            '</details>'
          )) +

          '<div class="auth-foot">' +
            '<span>Сургалтын админ уу?</span>' +
            '<button type="button" class="link-btn" id="gateAdminBtn">Админ нэвтрэх →</button>' +
          '</div>' +
        '</div>' +
        '<p class="auth-note">Таны мэдээллийг зөвхөн сургалтын асуулт, хариултад ашиглана.</p>' +
        '</section>' +
      '</div>';

    const gateAdminBtn = $('#gateAdminBtn');
    if (gateAdminBtn) gateAdminBtn.addEventListener('click', openAdminLoginModal);

    if (!isCode) {
      const phoneInput = $('#otpPhoneInput');
      const nameInput = $('#otpNameInput');
      const emailInput = $('#otpEmailInput');
      phoneInput.addEventListener('input', () => {
        phoneInput.value = formatPhoneInput(phoneInput.value);
        state.otpPhone = cleanDigits(phoneInput.value);
      });
      nameInput.addEventListener('input', () => { state.otpName = nameInput.value; });
      emailInput.addEventListener('input', () => { state.otpEmail = emailInput.value; });
      $('#otpPhoneForm').addEventListener('submit', e => {
        e.preventDefault();
        const digits = cleanDigits(phoneInput.value);
        state.otpName = nameInput.value.trim().replace(/\s+/g, ' ');
        state.otpEmail = emailInput.value.trim();
        state.otpNameError = validName(state.otpName) ? '' : NAME_ERR;
        state.otpPhoneError = digits.length === 8 ? '' : PHONE_ERR;
        state.otpEmailError = validEmail(state.otpEmail) ? '' : EMAIL_ERR;
        if (state.otpNameError || state.otpPhoneError || state.otpEmailError) {
          state.otpError = '';
          renderOtpGate();
          const f = state.otpNameError ? $('#otpNameInput') : state.otpPhoneError ? $('#otpPhoneInput') : $('#otpEmailInput');
          if (f) f.focus();
          return;
        }
        state.otpPhone = digits;
        requestEmailOtp(false);
      });
    } else {
      const inputs = Array.from(mainEl.querySelectorAll('.otp-digit'));
      const getCode = () => inputs.map(el => el.value).join('');

      inputs.forEach((inp, idx) => {
        inp.addEventListener('input', () => {
          const d = cleanDigits(inp.value);
          inp.value = d.slice(-1);
          inp.classList.toggle('filled', Boolean(inp.value));
          if (inp.value && idx < 5) inputs[idx + 1].focus();
        });
        inp.addEventListener('keydown', e => {
          if (e.key === 'Backspace' && !inp.value && idx > 0) {
            inputs[idx - 1].focus();
            inputs[idx - 1].value = '';
            inputs[idx - 1].classList.remove('filled');
          }
        });
        inp.addEventListener('paste', e => {
          e.preventDefault();
          const raw = (e.clipboardData || window.clipboardData).getData('text') || '';
          if (/^https?:\/\//i.test(raw.trim())) {
            const lf = $('#linkFallback'); if (lf) lf.open = true;
            const li = $('#otpLinkInput'); if (li) { li.value = raw.trim(); li.focus(); }
            return;
          }
          const pasted = cleanDigits(raw).slice(0, 6);
          pasted.split('').forEach((ch, i) => {
            if (inputs[i]) {
              inputs[i].value = ch;
              inputs[i].classList.add('filled');
            }
          });
          if (inputs[Math.min(pasted.length, 5)]) inputs[Math.min(pasted.length, 5)].focus();
        });
      });

      $('#otpBackBtn').addEventListener('click', () => {
        clearInterval(state.otpTimerId);
        state.otpStep = 'phone';
        state.otpError = '';
        state.otpDemoCode = '';
        state.otpLinkOpen = false;
        renderOtpGate();
      });

      $('#otpResendBtn').addEventListener('click', () => {
        if (state.otpResendLeft > 0) return;
        requestEmailOtp(true);
      });

      $('#otpCodeForm').addEventListener('submit', e => {
        e.preventDefault();
        const code = getCode();
        if (code.length !== 6) {
          state.otpError = 'Имэйл дээрх товчийг дарна уу, эсвэл 6 оронтой кодоо бүрэн оруулна уу.';
          renderOtpGate();
          return;
        }
        verifyEmailOtpCode(code);
      });

      const lf = $('#linkFallback');
      if (lf) lf.addEventListener('toggle', () => { state.otpLinkOpen = lf.open; });
      const linkForm = $('#otpLinkForm');
      if (linkForm) linkForm.addEventListener('submit', async e => {
        e.preventDefault();
        if (state.otpBusy) return;
        const v = $('#otpLinkInput').value.trim();
        if (!v) { $('#otpLinkInput').focus(); return; }
        state.otpBusy = true;
        state.otpLinkOpen = true;
        const btn = $('#otpLinkBtn');
        if (btn) { btn.disabled = true; btn.textContent = 'Шалгаж байна…'; }
        try {
          await verifyEmailLink(v);
        } catch (err) {
          showOtpVerifyError(authErrorMessage(err));
        }
      });
    }
  }

  // ---------- v4: Watched progress (local) ----------
  const WATCHED_KEY = 'ttsuzg_training_watched_v1';
  function watchedOwner() {
    if (state.phoneSession && state.phoneSession.phone) return 'p:' + state.phoneSession.phone;
    return state.isAdmin ? 'admin' : 'guest';
  }
  function loadWatchedMap() {
    try { const o = JSON.parse(localStorage.getItem(WATCHED_KEY) || '{}'); return o && typeof o === 'object' ? o : {}; } catch (_) { return {}; }
  }
  function getWatchedSet() {
    const m = loadWatchedMap();
    const arr = m[watchedOwner()];
    return new Set(Array.isArray(arr) ? arr : []);
  }
  function isWatched(id) { return getWatchedSet().has(id); }
  function setWatched(id, on) {
    const m = loadWatchedMap();
    const set = new Set(Array.isArray(m[watchedOwner()]) ? m[watchedOwner()] : []);
    if (on) set.add(id); else set.delete(id);
    m[watchedOwner()] = Array.from(set);
    try { localStorage.setItem(WATCHED_KEY, JSON.stringify(m)); } catch (_) {}
  }

  function relTime(iso) {
    if (!iso) return '';
    const t = new Date(iso).getTime();
    if (!t) return '';
    const diff = Math.max(0, Date.now() - t);
    const min = Math.floor(diff / 60000);
    if (min < 1) return 'Дөнгөж сая';
    if (min < 60) return min + ' минутын өмнө';
    const h = Math.floor(min / 60);
    if (h < 24) return h + ' цагийн өмнө';
    const d = Math.floor(h / 24);
    if (d < 7) return d + ' өдрийн өмнө';
    return formatDate(iso);
  }

  function initialsOf(name) {
    const parts = String(name || '').trim().split(/[\s.]+/).filter(Boolean);
    if (!parts.length) return 'Х';
    const pick = parts.length >= 2 && parts[0].length <= 2 ? parts[1] : parts[0];
    return pick.slice(0, 1).toUpperCase();
  }
  function avatarClass(name) {
    let h = 0; String(name || '').split('').forEach(c => { h = (h * 31 + c.charCodeAt(0)) >>> 0; });
    return 'av' + (h % 4 + 1);
  }

  const TH_THEME = { emongolia: 'th-azure', hurdan: 'th-gold', ebusiness: 'th-indigo', ebarimt: 'th-teal', gsign: 'th-sky', egovmail: 'th-deep' };
  const CHECK_MINI = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"/></svg>';

  function thumbHtml(s, opts) {
    opts = opts || {};
    const theme = TH_THEME[s.icon] || 'th-azure';
    const idx = opts.idx || sysIndex(s);
    const done = !opts.noDone && isWatched(s.id);
    return '<span class="th ' + theme + '">' +
      '<span class="th-ring r1"></span><span class="th-ring r2"></span>' +
      '<span class="th-art">' + systemIconSvg(s.icon) + '</span>' +
      '<span class="th-ico">' + systemIconSvg(s.icon) + '</span>' +
      '<span class="th-idx">' + esc(idx) + '</span>' +
      (done ? '<span class="th-done">' + CHECK_MINI + 'Үзсэн</span>' : '') +
      (opts.hideName ? '' : '<span class="th-name">' + esc(s.title) + '</span>') +
      '<span class="th-play">' + PLAY_SVG + '</span>' +
    '</span>';
  }

  function sysIndex(sys) {
    const active = state.systems.filter(s => s.is_active !== false);
    const i = active.findIndex(s => s.id === sys.id);
    return String(i + 1).padStart(2, '0');
  }

  const PLAY_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z"/></svg>';

  // ---------- Catalog View ----------
  const IC_CLOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
  const IC_CHAT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-5.1A8 8 0 1 1 21 12z"/></svg>';

  function renderCatalog() {
    const activeSystems = state.systems.filter(s => s.is_active !== false);
    const qCounts = {};
    state.questions.forEach(q => { qCounts[q.system_id] = (qCounts[q.system_id] || 0) + 1; });

    const watchedSet = getWatchedSet();
    const watchedCount = activeSystems.filter(s => watchedSet.has(s.id)).length;
    const total = activeSystems.length;
    const pct = total ? Math.round(watchedCount / total * 100) : 0;
    const featured = activeSystems.find(s => !watchedSet.has(s.id)) || activeSystems[0];
    const featWatched = featured ? watchedSet.has(featured.id) : false;
    const started = watchedCount > 0;

    const heroHtml = featured ? (
      '<section class="hero" aria-label="Онцлох сургалт">' +
        '<div class="hero-copy">' +
          '<span class="eyebrow">' + (started && !featWatched ? 'Үргэлжлүүлэн үзэх' : 'Онцлох сургалт') + ' · ' + esc(featured.category) + '</span>' +
          '<h1>' + esc(featured.title) + '</h1>' +
          '<p class="hero-desc">' + esc(featured.description) + '</p>' +
          '<div class="hero-meta">' +
            '<span class="chip">' + IC_CLOCK + esc(featured.duration || '05:00') + '</span>' +
            '<span class="chip">' + IC_CHAT + (qCounts[featured.id] || 0) + ' асуулт</span>' +
            '<span class="chip">Сургалт ' + sysIndex(featured) + ' / ' + String(total).padStart(2, '0') + '</span>' +
          '</div>' +
          '<div class="hero-cta">' +
            '<a class="btn btn-primary btn-lg" href="#/system/' + encodeURIComponent(featured.slug) + '">' + PLAY_SVG.replace('<svg', '<svg width="16" height="16" fill="currentColor"') + (featWatched ? 'Дахин үзэх' : (started ? 'Үргэлжлүүлэх' : 'Үзэж эхлэх')) + '</a>' +
            '<a class="btn btn-soft btn-lg" href="#catalogList">Бүх сургалт</a>' +
          '</div>' +
          '<div class="progress" aria-label="Таны ахиц">' +
            '<div class="progress-top"><span>Үзсэн: <b>' + watchedCount + ' / ' + total + '</b> хичээл</span><span class="pct">' + pct + '%</span></div>' +
            '<div class="progress-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '"><i style="width:' + pct + '%"></i></div>' +
          '</div>' +
        '</div>' +
        '<div class="hero-visual">' +
          '<a class="hero-frame" href="#/system/' + encodeURIComponent(featured.slug) + '" aria-label="' + esc(featured.title) + ' сургалтыг үзэх">' +
            '<span class="hero-badge">★ Онцлох</span>' +
            thumbHtml(featured) +
          '</a>' +
        '</div>' +
      '</section>'
    ) : '';

    const unwatchedCount = total - watchedCount;
    const fbtn = (k, lbl, n) =>
      '<button type="button" role="tab" aria-selected="' + (state.watchFilter === k) + '" class="pill' + (state.watchFilter === k ? ' on' : '') + '" data-wf="' + k + '">' + lbl + '<span class="n">' + n + '</span></button>';

    mainEl.innerHTML =
      '<div class="view-enter">' +
        heroHtml +
        '<div class="section-head" id="catalogList">' +
          '<div><h2>Бүх сургалтууд</h2><p>Системээ сонгож видео зааврыг үзээд, асуултаа үлдээнэ үү.</p></div>' +
          '<div class="section-count">Нийт <b>' + total + '</b> сургалт</div>' +
        '</div>' +
        '<div class="toolbar">' +
          '<div class="search-box">' +
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/></svg>' +
            '<input id="catalogSearch" type="search" placeholder="Систем, түлхүүр үгээр хайх…" value="' + esc(state.search) + '" aria-label="Систем хайх">' +
            '<button type="button" class="search-clear" id="searchClear" aria-label="Хайлт арилгах"' + (state.search ? '' : ' hidden') + '>×</button>' +
          '</div>' +
          '<div class="pills" id="watchPills" role="tablist" aria-label="Үзсэн байдлаар шүүх">' +
            fbtn('all', 'Бүгд', total) + fbtn('unwatched', 'Үзээгүй', unwatchedCount) + fbtn('watched', 'Үзсэн', watchedCount) +
          '</div>' +
          '<div class="tool-count" id="toolCount"></div>' +
        '</div>' +
        '<div class="cat-row" id="catPills" role="tablist" aria-label="Ангилал">' +
          CATEGORIES.map(cat =>
            '<button type="button" role="tab" aria-selected="' + (state.category === cat) + '" class="cat-chip' + (state.category === cat ? ' on' : '') + '" data-cat="' + esc(cat) + '">' + esc(cat) + '</button>'
          ).join('') +
        '</div>' +

        '<div id="sysGridHost"></div>' +
      '</div>';

    const drawGrid = () => {
      const q = state.search.trim().toLowerCase();
      const ws = getWatchedSet();
      const filtered = activeSystems.filter(s => {
        const catOk = state.category === 'Бүгд' || s.category === state.category;
        const textOk = !q || (s.title + ' ' + s.description + ' ' + s.category).toLowerCase().includes(q);
        const wOk = state.watchFilter === 'all' || (state.watchFilter === 'watched' ? ws.has(s.id) : !ws.has(s.id));
        return catOk && textOk && wOk;
      });

      const tc = $('#toolCount');
      if (tc) tc.innerHTML = '<b>' + filtered.length + '</b> сургалт';

      const host = $('#sysGridHost');
      if (!filtered.length) {
        host.innerHTML = '<div class="empty-box"><h3>Тохирох сургалт олдсонгүй</h3><p>Өөр түлхүүр үгээр хайх эсвэл «Бүгд» шүүлтүүрийг сонгоно уу.</p></div>';
        return;
      }

      host.innerHTML = '<div class="sys-grid">' + filtered.map(s => {
        const cnt = qCounts[s.id] || 0;
        return (
          '<button type="button" class="sys-card" data-slug="' + esc(s.slug) + '" aria-label="' + esc(s.title) + ' сургалтыг үзэх">' +
            thumbHtml(s) +
            '<span class="sys-body">' +
              '<span class="sys-cat">' + esc(s.category) + '</span>' +
              '<h3>' + esc(s.title) + '</h3>' +
              '<p>' + esc(s.description) + '</p>' +
              '<span class="sys-foot">' +
                '<span class="sys-meta"><span>' + IC_CLOCK + esc(s.duration || '05:00') + '</span><span class="sep">·</span><span>' + IC_CHAT + 'Асуулт: ' + cnt + '</span></span>' +
                '<span class="sys-play">Үзэх →</span>' +
              '</span>' +
            '</span>' +
          '</button>'
        );
      }).join('') + '</div>';

      host.querySelectorAll('.sys-card').forEach(card => {
        card.addEventListener('click', () => {
          location.hash = '#/system/' + encodeURIComponent(card.dataset.slug);
        });
      });
    };

    drawGrid();

    const searchInput = $('#catalogSearch');
    const clearBtn = $('#searchClear');
    searchInput.addEventListener('input', () => {
      state.search = searchInput.value;
      clearBtn.hidden = !state.search;
      drawGrid();
    });
    clearBtn.addEventListener('click', () => {
      state.search = '';
      searchInput.value = '';
      clearBtn.hidden = true;
      drawGrid();
      searchInput.focus();
    });

    $('#watchPills').querySelectorAll('.pill').forEach(btn => {
      btn.addEventListener('click', () => {
        state.watchFilter = btn.dataset.wf;
        $('#watchPills').querySelectorAll('.pill').forEach(b => {
          b.classList.toggle('on', b === btn);
          b.setAttribute('aria-selected', String(b === btn));
        });
        drawGrid();
      });
    });

    $('#catPills').querySelectorAll('.cat-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        state.category = btn.dataset.cat;
        $('#catPills').querySelectorAll('.cat-chip').forEach(b => {
          b.classList.toggle('on', b === btn);
          b.setAttribute('aria-selected', String(b === btn));
        });
        drawGrid();
      });
    });
  }

  // ---------- Video & Q&A Watch View ----------
  function renderSystemWatch(slug) {
    const sys = state.systems.find(s => s.slug === slug);
    if (!sys) {
      mainEl.innerHTML =
        '<div class="empty-box view-enter">' +
          '<h3>Сургалт олдсонгүй</h3>' +
          '<p>Сонгосон систем устгагдсан эсвэл холбоос буруу байна.</p>' +
          '<div style="margin-top:1rem"><a class="btn btn-soft" href="#/">← Бүх систем рүү буцах</a></div>' +
        '</div>';
      return;
    }

    const vid = parseVideoSource(sys.video_url);
    const steps = Array.isArray(sys.steps) ? sys.steps : [];
    const sysQuestions = state.questions.filter(q => q.system_id === sys.id);
    const activeSystems = state.systems.filter(s => s.is_active !== false);
    const others = activeSystems.filter(s => s.id !== sys.id);
    const done = isWatched(sys.id);

    const playerHtml = vid.kind === 'iframe'
      ? '<iframe src="' + esc(vid.src) + '" title="' + esc(sys.title) + ' видео сургалт" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe>'
      : '<video id="trainingVideo" controls playsinline preload="metadata"' + (/^(\.\/)?assets\/sample-intro\.mp4$/.test(vid.src) ? ' poster="assets/sample-intro-poster.jpg"' : '') + ' src="' + esc(vid.src) + '">Таны хөтөч видео тоглуулахыг дэмжихгүй байна.</video>';

    const whoLabel = state.phoneSession
      ? state.phoneSession.name + ' · ' + state.phoneSession.phone_masked
      : 'ТЦҮЗГ Админ';
    const whoInitial = state.phoneSession ? initialsOf(state.phoneSession.name) : 'А';

    const watchedBtnHtml = (on) =>
      (on ? CHECK_MINI : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8.5 12 2.5 2.5 4.5-5"/></svg>') +
      (on ? ' Үзсэн ✓' : ' Үзсэн гэж тэмдэглэх');

    mainEl.innerHTML =
      '<div class="view-enter">' +
        '<nav class="crumb" aria-label="Замын заалт">' +
          '<a href="#/">← Бүх системүүд</a><span class="sep">/</span><span class="cur">' + esc(sys.title) + '</span>' +
          (state.isAdmin ? '<button type="button" class="btn btn-soft btn-sm" id="watchEditSysBtn" style="margin-left:auto">Систем засах</button>' : '') +
        '</nav>' +

        '<div class="watch-layout">' +
          '<div class="watch-main">' +
            '<div class="theater"><div class="video-stage">' + playerHtml + '</div></div>' +

            '<div class="watch-info">' +
              '<div class="video-kicker">' +
                '<span class="k-idx">Сургалт ' + sysIndex(sys) + '</span><span class="sep">·</span>' +
                '<span>' + esc(sys.category) + '</span><span class="sep">·</span>' +
                '<span>' + IC_CLOCK.replace('<svg', '<svg width="13" height="13" style="vertical-align:-2px"') + ' ' + esc(sys.duration || '05:00') + '</span>' +
              '</div>' +
              '<div class="watch-title-row">' +
                '<h1>' + esc(sys.title) + '</h1>' +
                '<button type="button" class="watched-btn' + (done ? ' is-done' : '') + '" id="watchedToggle" aria-pressed="' + done + '">' + watchedBtnHtml(done) + '</button>' +
              '</div>' +
              '<p class="watch-desc">' + esc(sys.description) + '</p>' +
            '</div>' +

            (steps.length ? (
              '<section class="steps-card">' +
                '<h2>Гол алхмууд <small>' + steps.length + ' алхам</small></h2>' +
                '<ol class="step-list">' + steps.map((st, i) => '<li><span class="step-num">' + (i + 1) + '</span><span>' + esc(st) + '</span></li>').join('') + '</ol>' +
              '</section>'
            ) : '') +

            (others.length ? (
              '<section class="next-strip">' +
                '<div class="next-head"><h2>Бусад хичээлүүд</h2><a href="#/">Бүгдийг харах →</a></div>' +
                '<div class="next-row">' +
                  others.map(s =>
                    '<a class="next-item" href="#/system/' + encodeURIComponent(s.slug) + '">' +
                      thumbHtml(s, { hideName: true }) +
                      '<span class="next-cap"><b>' + esc(s.title) + '</b><small>' + esc(s.category) + ' · ' + esc(s.duration || '05:00') + '</small></span>' +
                    '</a>'
                  ).join('') +
                '</div>' +
              '</section>'
            ) : '') +
          '</div>' +

          '<aside class="qa-panel" id="qaSection" aria-label="Асуулт, хариулт">' +
            '<div class="qa-head">' +
              '<h2>Асуулт, хариулт <span class="qa-count" id="qaCount">' + sysQuestions.length + '</span></h2>' +
              '<span class="qa-note">ТЦҮЗГ хариулна</span>' +
            '</div>' +

            '<form class="qa-form" id="qaForm">' +
              '<div class="qa-compose">' +
                '<label for="qaInput" class="skip">Асуултаа бичнэ үү</label>' +
                '<textarea id="qaInput" class="textarea" rows="3" maxlength="2000" placeholder="Асуултаа бичнэ үү..." required></textarea>' +
              '</div>' +
              '<div class="qa-form-row">' +
                '<div class="qa-as"><span class="qa-avatar ' + avatarClass(whoLabel) + '">' + esc(whoInitial) + '</span><strong>' + esc(whoLabel) + '</strong></div>' +
                '<button type="submit" class="btn btn-primary qa-send" id="qaSubmitBtn" aria-label="Асуулт илгээх" title="Асуулт илгээх"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4z"/></svg></button>' +
              '</div>' +
            '</form>' +

            '<div class="qa-list" id="qaList">' + renderQuestionItems(sysQuestions) + '</div>' +
          '</aside>' +
        '</div>' +
      '</div>';

    const editBtn = $('#watchEditSysBtn');
    if (editBtn) editBtn.addEventListener('click', () => openSystemModal(sys));

    const wBtn = $('#watchedToggle');
    const paintWatched = (on) => {
      wBtn.classList.toggle('is-done', on);
      wBtn.setAttribute('aria-pressed', String(on));
      wBtn.innerHTML = watchedBtnHtml(on);
    };
    wBtn.addEventListener('click', () => {
      const next = !isWatched(sys.id);
      setWatched(sys.id, next);
      paintWatched(next);
      toast(next ? 'Хичээлийг үзсэн гэж тэмдэглэлээ' : 'Тэмдэглэгээг авлаа', 'ok');
    });
    const videoEl = $('#trainingVideo');
    if (videoEl) {
      videoEl.addEventListener('ended', () => {
        if (!isWatched(sys.id)) { setWatched(sys.id, true); paintWatched(true); }
      });
    }

    $('#qaForm').addEventListener('submit', async e => {
      e.preventDefault();
      const ta = $('#qaInput');
      const btn = $('#qaSubmitBtn');
      const text = ta.value.trim();
      if (text.length < 3) {
        toast('Асуултаа дэлгэрэнгүй бичнэ үү (дор хаяж 3 тэмдэгт)', 'err');
        ta.focus();
        return;
      }
      btn.disabled = true;
      try {
        const { data, error } = await sb.rpc('submit_training_question', {
          p_session_token: state.phoneSession && state.phoneSession.session_token ? state.phoneSession.session_token : null,
          p_system_id: sys.id,
          p_asker_name: state.phoneSession ? (state.phoneSession.name || '') : 'ТЦҮЗГ Админ',
          p_question: text
        });
        if (error) throw error;
        state.questions.unshift(data);
        ta.value = '';
        const list = state.questions.filter(q => q.system_id === sys.id);
        $('#qaList').innerHTML = renderQuestionItems(list);
        $('#qaCount').textContent = String(list.length);
        updateHeader();
        toast('Таны асуулт амжилттай бүртгэгдлээ', 'ok');
      } catch (err) {
        toast(err.message || 'Асуулт илгээхэд алдаа гарлаа', 'err');
      } finally {
        btn.disabled = false;
      }
    });
  }

  function renderQuestionItems(items) {
    if (!items.length) {
      return '<div class="empty-box"><h3>Одоогоор асуулт байхгүй байна</h3><p>Энэ системийн талаар анхны асуултыг та асуугаарай.</p></div>';
    }
    return items.map(q => {
      const displayName = q.asker_name ? q.asker_name : 'Хэрэглэгч';
      const initials = initialsOf(displayName);
      return (
        '<article class="qa-item" data-qid="' + esc(q.id) + '">' +
          '<div class="qa-item-head">' +
            '<div class="qa-author">' +
              '<div class="qa-avatar ' + avatarClass(displayName) + '">' + esc(initials) + '</div>' +
              '<div><b>' + esc(displayName) + (q.phone_masked ? ' <span class="ph">· ' + esc(q.phone_masked) + '</span>' : '') + '</b><small title="' + esc(formatDate(q.created_at)) + '">' + esc(relTime(q.created_at)) + '</small></div>' +
            '</div>' +
          '</div>' +
          '<p class="qa-text">' + esc(q.question) + '</p>' +
          (q.admin_reply ? (
            '<div class="qa-reply">' +
              '<div class="qa-reply-head">' +
                '<span class="reply-badge">ТЦҮЗГ Хариу</span>' +
                '<span class="qa-date">' + esc(formatDate(q.replied_at)) + '</span>' +
              '</div>' +
              '<p>' + esc(q.admin_reply) + '</p>' +
            '</div>'
          ) : '') +
        '</article>'
      );
    }).join('');
  }

  // ---------- Admin Panel ----------
  function renderAdmin() {
    const unansweredCount = state.questions.filter(q => !q.admin_reply).length;
    mainEl.innerHTML =
      '<div class="view-enter">' +
        '<div class="admin-head">' +
          '<div>' +
            '<h1 style="font-size:1.55rem;font-weight:780">Удирдлагын хэсэг</h1>' +
            '<p style="margin:.25rem 0 0;color:var(--mut);font-size:.9rem">Сургалтын системүүд, видео линк болон ирсэн асуултуудыг удирдах</p>' +
          '</div>' +
          '<div class="admin-tabs">' +
            '<button type="button" class="admin-tab' + (state.adminTab === 'systems' ? ' on' : '') + '" data-tab="systems">Системүүд (' + state.systems.length + ')</button>' +
            '<button type="button" class="admin-tab' + (state.adminTab === 'questions' ? ' on' : '') + '" data-tab="questions">Ирсэн асуултууд' + (unansweredCount ? ' <span class="nav-badge">' + unansweredCount + '</span>' : '') + '</button>' +
          '</div>' +
        '</div>' +
        '<div id="adminBody"></div>' +
      '</div>';

    mainEl.querySelectorAll('.admin-tab').forEach(btn => {
      btn.addEventListener('click', () => {
        state.adminTab = btn.dataset.tab;
        renderAdmin();
      });
    });

    if (state.adminTab === 'systems') renderAdminSystems();
    else renderAdminQuestions();
  }

  function renderAdminSystems() {
    const host = $('#adminBody');
    host.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:1rem;margin-bottom:1rem;flex-wrap:wrap">' +
        '<span style="font-size:.88rem;color:var(--mut)">YouTube, Vimeo эсвэл шууд MP4 видео линк оруулж засах боломжтой.</span>' +
        '<button type="button" class="btn btn-primary btn-sm" id="addSysBtn">+ Шинэ систем нэмэх</button>' +
      '</div>' +
      '<div class="admin-list">' +
        state.systems.map(s => {
          const vid = parseVideoSource(s.video_url);
          return (
            '<div class="admin-row">' +
              '<div class="admin-row-l">' +
                '<div class="sys-ico ico-' + esc(s.icon || 'globe') + '" style="width:44px;height:44px;border-radius:13px">' + systemIconSvg(s.icon) + '</div>' +
                '<div class="admin-row-info">' +
                  '<h3>' + esc(s.title) + ' <span class="tag tag-aud" style="margin-left:.35rem">' + esc(s.category) + '</span> <span class="tag ' + esc(vid.badgeClass) + '">' + esc(vid.label) + '</span></h3>' +
                  '<p>' + esc(s.video_url) + '</p>' +
                '</div>' +
              '</div>' +
              '<div class="admin-row-act">' +
                '<a class="btn btn-ghost btn-sm" href="#/system/' + esc(encodeURIComponent(s.slug)) + '">Үзэх</a>' +
                '<button type="button" class="btn btn-soft btn-sm" data-edit="' + esc(s.id) + '">Засах</button>' +
                '<button type="button" class="btn btn-danger btn-sm" data-del="' + esc(s.id) + '">Устгах</button>' +
              '</div>' +
            '</div>'
          );
        }).join('') +
      '</div>';

    $('#addSysBtn').addEventListener('click', () => openSystemModal(null));
    host.querySelectorAll('[data-edit]').forEach(btn => {
      btn.addEventListener('click', () => {
        const sys = state.systems.find(x => x.id === btn.dataset.edit);
        if (sys) openSystemModal(sys);
      });
    });
    host.querySelectorAll('[data-del]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const sys = state.systems.find(x => x.id === btn.dataset.del);
        if (!sys || !confirm('«' + sys.title + '» системийг устгах уу? Холбоотой асуултууд хамт устгагдана.')) return;
        const { error } = await sb.from('training_systems').delete().eq('id', sys.id);
        if (error) { toast(error.message, 'err'); return; }
        await loadPortalData(true);
        toast('Систем устгагдлаа', 'ok');
        renderAdmin();
      });
    });
  }

  function renderAdminQuestions() {
    const host = $('#adminBody');
    const sysMap = {};
    state.systems.forEach(s => { sysMap[s.id] = s; });

    const filtered = state.questions.filter(q => {
      if (state.adminQFilter === 'unanswered' && q.admin_reply) return false;
      if (state.adminQFilter === 'answered' && !q.admin_reply) return false;
      if (state.adminQSystem !== 'all' && q.system_id !== state.adminQSystem) return false;
      return true;
    });

    host.innerHTML =
      '<div class="toolbar admin-toolbar">' +
        '<div class="pills">' +
          [['all','Бүгд'],['unanswered','Хариулаагүй'],['answered','Хариулсан']].map(([k,lbl]) =>
            '<button type="button" class="pill' + (state.adminQFilter === k ? ' on' : '') + '" data-qf="' + k + '">' + lbl + '</button>'
          ).join('') +
        '</div>' +
        '<select id="adminQSysSel" class="select" style="width:auto;min-width:210px;padding:.48rem .85rem;border-radius:999px">' +
          '<option value="all">Бүх систем</option>' +
          state.systems.map(s => '<option value="' + esc(s.id) + '"' + (state.adminQSystem === s.id ? ' selected' : '') + '>' + esc(s.title) + '</option>').join('') +
        '</select>' +
      '</div>' +
      (!filtered.length
        ? '<div class="empty-box"><h3>Асуулт олдсонгүй</h3><p>Сонгосон шүүлтүүрт тохирох асуулт алга байна.</p></div>'
        : '<div class="admin-list">' + filtered.map(q => {
            const sys = sysMap[q.system_id];
            return (
              '<div class="admin-q-card" data-aqid="' + esc(q.id) + '">' +
                '<div class="qa-item-head">' +
                  '<div class="qa-author">' +
                    '<div class="qa-avatar">' + esc((q.asker_name || 'Х').slice(0,1).toUpperCase()) + '</div>' +
                    '<div><b>' + esc(q.asker_name || 'Хэрэглэгч') + ' · ' + esc(q.phone_masked) + '</b><small>' + esc(sys ? sys.title : 'Систем') + ' · ' + esc(formatDate(q.created_at)) + '</small></div>' +
                  '</div>' +
                  '<div style="display:flex;gap:.4rem;align-items:center">' +
                    (q.admin_reply ? '<span class="tag tag-mp4">Хариулсан</span>' : '<span class="tag tag-wait">Хариулаагүй</span>') +
                    '<button type="button" class="btn btn-danger btn-sm" data-delq="' + esc(q.id) + '">Устгах</button>' +
                  '</div>' +
                '</div>' +
                '<p class="qa-text" style="margin:.45rem 0 .2rem">' + esc(q.question) + '</p>' +
                '<form class="admin-reply-form" data-rform="' + esc(q.id) + '">' +
                  '<textarea class="textarea" rows="2" placeholder="ТЦҮЗГ-ын албан ёсны хариулт бичих…">' + esc(q.admin_reply || '') + '</textarea>' +
                  '<div style="display:flex;justify-content:flex-end">' +
                    '<button type="submit" class="btn btn-primary btn-sm">' + (q.admin_reply ? 'Хариулт шинэчлэх' : 'Хариулт хадгалах') + '</button>' +
                  '</div>' +
                '</form>' +
              '</div>'
            );
          }).join('') + '</div>'
      );

    host.querySelectorAll('[data-qf]').forEach(btn => {
      btn.addEventListener('click', () => { state.adminQFilter = btn.dataset.qf; renderAdminQuestions(); });
    });
    $('#adminQSysSel').addEventListener('change', e => { state.adminQSystem = e.target.value; renderAdminQuestions(); });

    host.querySelectorAll('[data-rform]').forEach(form => {
      form.addEventListener('submit', async e => {
        e.preventDefault();
        const qid = form.dataset.rform;
        const reply = form.querySelector('textarea').value.trim();
        const btn = form.querySelector('button[type="submit"]');
        if (!reply) { toast('Хариулт бичнэ үү', 'err'); return; }
        btn.disabled = true;
        btn.textContent = 'Хадгалж байна…';
        const { error } = await sb.from('training_questions').update({
          admin_reply: reply,
          replied_at: new Date().toISOString()
        }).eq('id', qid);
        if (error) {
          toast(error.message, 'err');
          btn.disabled = false;
          btn.textContent = 'Хариулт хадгалах';
          return;
        }
        await loadPortalData(true);
        toast('Хариулт амжилттай хадгалагдлаа', 'ok');
        renderAdmin();
      });
    });

    host.querySelectorAll('[data-delq]').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!confirm('Энэ асуултыг устгах уу?')) return;
        const { error } = await sb.from('training_questions').delete().eq('id', btn.dataset.delq);
        if (error) { toast(error.message, 'err'); return; }
        await loadPortalData(true);
        toast('Асуулт устгагдлаа', 'ok');
        renderAdmin();
      });
    });
  }

  // ---------- Modals ----------
  function openModal(html) {
    modalRoot.innerHTML = html;
    modalRoot.hidden = false;
    document.body.classList.add('modal-open');
    modalRoot.addEventListener('click', onBackdropClick);
    const closeBtn = modalRoot.querySelector('[data-close]');
    if (closeBtn) closeBtn.addEventListener('click', closeModal);
  }

  function onBackdropClick(e) {
    if (e.target === modalRoot) closeModal();
  }

  function closeModal() {
    modalRoot.hidden = true;
    modalRoot.innerHTML = '';
    document.body.classList.remove('modal-open');
    modalRoot.removeEventListener('click', onBackdropClick);
  }

  function openAdminLoginModal() {
    openModal(
      '<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="admTitle">' +
        '<div class="modal-head">' +
          '<h2 id="admTitle">Админ нэвтрэх</h2>' +
          '<button type="button" class="modal-close" data-close aria-label="Хаах">×</button>' +
        '</div>' +
        '<div id="admErr" class="auth-err" hidden></div>' +
        '<form id="admLoginForm">' +
          '<div class="field">' +
            '<label for="admUser">Нэвтрэх нэр эсвэл имэйл</label>' +
            '<input id="admUser" class="input" type="text" autocomplete="username" placeholder="admin" required>' +
          '</div>' +
          '<div class="field">' +
            '<label for="admPass">Нууц үг</label>' +
            '<input id="admPass" class="input" type="password" autocomplete="current-password" required>' +
          '</div>' +
          '<div class="modal-foot">' +
            '<button type="button" class="btn btn-ghost" data-close>Болих</button>' +
            '<button type="submit" class="btn btn-primary" id="admSubmit">Нэвтрэх</button>' +
          '</div>' +
        '</form>' +
      '</div>'
    );

    const userInp = $('#admUser');
    userInp.focus();
    $('#admLoginForm').addEventListener('submit', async e => {
      e.preventDefault();
      const raw = userInp.value.trim();
      const email = raw.includes('@') ? raw : (raw + '@' + (CFG.loginDomain || 'file-portal.local'));
      const password = $('#admPass').value;
      const errEl = $('#admErr');
      const btn = $('#admSubmit');
      errEl.hidden = true;
      btn.disabled = true;
      btn.textContent = 'Нэвтэрч байна…';

      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error) {
        errEl.textContent = 'Нэвтрэх нэр эсвэл нууц үг буруу байна.';
        errEl.hidden = false;
        btn.disabled = false;
        btn.textContent = 'Нэвтрэх';
        return;
      }
      const role = data.user && data.user.app_metadata ? data.user.app_metadata.role : null;
      if (role !== 'admin' && role !== 'staff') {
        await sb.auth.signOut();
        errEl.textContent = 'Энэ бүртгэлд админ эрх байхгүй байна.';
        errEl.hidden = false;
        btn.disabled = false;
        btn.textContent = 'Нэвтрэх';
        return;
      }
      await syncAdminSession();
      await loadPortalData(true);
      closeModal();
      toast('Админ эрхээр амжилттай нэвтэрлээ', 'ok');
      location.hash = '#/admin';
      renderRoute();
    });
  }

  // ---------- Video file upload (Admin) ----------
  const VIDEO_BUCKET = 'training-videos';
  const VIDEO_MAX_BYTES = 50 * 1024 * 1024; // 50 MB
  const VIDEO_EXT_MIME = { mp4: 'video/mp4', m4v: 'video/x-m4v', webm: 'video/webm', mov: 'video/quicktime' };

  function linkIcon() {
    return '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.07 0l3-3a5 5 0 0 0-7.07-7.07l-1.5 1.5"/><path d="M14 11a5 5 0 0 0-7.07 0l-3 3a5 5 0 0 0 7.07 7.07l1.5-1.5"/></svg>';
  }
  function uploadIcon(sz) {
    sz = sz || 15;
    return '<svg viewBox="0 0 24 24" width="' + sz + '" height="' + sz + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg>';
  }
  function checkIcon() {
    return '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5L20 7"/></svg>';
  }

  function formatBytes(n) {
    n = Number(n) || 0;
    if (n >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(n >= 10 * 1024 * 1024 ? 1 : 2) + ' MB';
    if (n >= 1024) return Math.round(n / 1024) + ' KB';
    return n + ' B';
  }

  function fileExt(name) {
    const m = String(name || '').toLowerCase().match(/\.([a-z0-9]+)$/);
    return m ? m[1] : '';
  }

  function isStoredVideoUrl(url) {
    return /\/storage\/v1\/object\/public\/training-videos\//.test(String(url || ''));
  }

  function safeVideoName(name) {
    const ext = fileExt(name) || 'mp4';
    let base = String(name || '').replace(/\.[^.]+$/, '');
    base = slugify(base).replace(/[^a-z0-9-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'video';
    return base + '.' + ext;
  }

  function openSystemModal(existing) {
    const isEdit = Boolean(existing);
    const stepsText = existing && Array.isArray(existing.steps) ? existing.steps.join('\n') : '';
    const icons = [
      ['emongolia','E-Mongolia (Бамбай)'],
      ['hurdan','ХУРДАН (Аянга)'],
      ['ebusiness','E-Business (Цүнх)'],
      ['ebarimt','E-Barimt (Баримт)'],
      ['gsign','GSign (Үзэг)'],
      ['egovmail','e-Gov Mail (Шуудан)'],
      ['globe','Ерөнхий систем']
    ];

    openModal(
      '<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="sysModTitle">' +
        '<div class="modal-head">' +
          '<h2 id="sysModTitle">' + (isEdit ? 'Систем засах' : 'Шинэ систем нэмэх') + '</h2>' +
          '<button type="button" class="modal-close" data-close aria-label="Хаах">×</button>' +
        '</div>' +
        '<form id="sysForm">' +
          '<div class="field">' +
            '<label for="sysTitle">Системийн нэр</label>' +
            '<input id="sysTitle" class="input" type="text" required value="' + esc(existing ? existing.title : '') + '" placeholder="Жнь: E-Mongolia">' +
          '</div>' +
          '<div class="form-grid-2">' +
            '<div class="field">' +
              '<label for="sysCat">Ангилал</label>' +
              '<select id="sysCat" class="select">' +
                ['Иргэдэд','Аж ахуйн нэгжид','Төрийн албан хаагчдад'].map(c =>
                  '<option value="' + esc(c) + '"' + (existing && existing.category === c ? ' selected' : '') + '>' + esc(c) + '</option>'
                ).join('') +
              '</select>' +
            '</div>' +
            '<div class="field">' +
              '<label for="sysDur">Хугацаа</label>' +
              '<input id="sysDur" class="input" type="text" value="' + esc(existing ? existing.duration : '05:00') + '" placeholder="06:30">' +
            '</div>' +
          '</div>' +
          '<div class="form-grid-2">' +
            '<div class="field">' +
              '<label for="sysIcon">Дүрс (Icon)</label>' +
              '<select id="sysIcon" class="select">' +
                icons.map(([k, lbl]) => '<option value="' + k + '"' + (existing && existing.icon === k ? ' selected' : '') + '>' + lbl + '</option>').join('') +
              '</select>' +
            '</div>' +
            '<div class="field">' +
              '<label for="sysOrder">Дараалал</label>' +
              '<input id="sysOrder" class="input" type="number" value="' + esc(existing ? existing.sort_order : 100) + '">' +
            '</div>' +
          '</div>' +
          '<div class="field vid-field">' +
            '<label for="sysVideo" id="vidLabel">Видео сургалт</label>' +
            '<div class="vid-seg" role="tablist" aria-label="Видео оруулах арга">' +
              '<button type="button" class="vid-seg-btn on" role="tab" aria-selected="true" data-vmode="url" id="vidTabUrl">' + linkIcon() + 'Холбоос (URL)</button>' +
              '<button type="button" class="vid-seg-btn" role="tab" aria-selected="false" data-vmode="file" id="vidTabFile">' + uploadIcon() + 'Файл хуулах</button>' +
            '</div>' +
            '<div class="vid-pane" id="vidPaneUrl" role="tabpanel" aria-labelledby="vidTabUrl">' +
              '<input id="sysVideo" class="input" type="text" required value="' + esc(existing ? existing.video_url : 'assets/sample-intro.mp4') + '" placeholder="https://www.youtube.com/watch?v=...">' +
              '<div class="hint">YouTube watch, youtu.be, Shorts, Vimeo эсвэл шууд .mp4 холбоос дэмжинэ.</div>' +
            '</div>' +
            '<div class="vid-pane" id="vidPaneFile" role="tabpanel" aria-labelledby="vidTabFile" hidden>' +
              '<div class="vid-drop" id="vidDrop" tabindex="0" role="button" aria-label="Видео файл сонгох эсвэл чирж оруулах">' +
                '<div class="vid-drop-ic">' + uploadIcon(26) + '</div>' +
                '<div class="vid-drop-t">Видео файлаа энд чирж оруулна уу</div>' +
                '<div class="vid-drop-s">эсвэл</div>' +
                '<button type="button" class="btn btn-soft btn-sm" id="vidPickBtn">Файл сонгох</button>' +
                '<div class="vid-drop-f">MP4, WebM, MOV · дээд хэмжээ 50 MB</div>' +
              '</div>' +
              '<input type="file" id="vidFile" accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov" hidden>' +
              '<div class="vid-status" id="vidStatus" hidden></div>' +
              '<div class="vid-err" id="vidErr" role="alert" hidden></div>' +
              '<div class="vid-preview" id="vidPreview" hidden>' +
                '<div class="vid-prev-head">' +
                  '<span class="vid-prev-badge">' + checkIcon() + '<span id="vidPrevLabel">Хуулсан видео</span></span>' +
                  '<span class="vid-prev-meta" id="vidPrevMeta"></span>' +
                '</div>' +
                '<video id="vidPrevVideo" controls playsinline preload="metadata"></video>' +
                '<div class="vid-prev-url" id="vidPrevUrl"></div>' +
                '<div class="vid-prev-actions">' +
                  '<button type="button" class="btn btn-soft btn-sm" id="vidReplaceBtn">Өөр файл сонгох</button>' +
                  '<button type="button" class="btn btn-danger btn-sm" id="vidRemoveBtn">Арилгах</button>' +
                '</div>' +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div class="field">' +
            '<label for="sysDesc">Товч тайлбар</label>' +
            '<textarea id="sysDesc" class="textarea" rows="3" required>' + esc(existing ? existing.description : '') + '</textarea>' +
          '</div>' +
          '<div class="field">' +
            '<label for="sysSteps">Гол алхмууд (мөр бүрт 1 алхам)</label>' +
            '<textarea id="sysSteps" class="textarea" rows="3" placeholder="1-р алхам...&#10;2-р алхам...">' + esc(stepsText) + '</textarea>' +
          '</div>' +
          '<div class="modal-foot">' +
            '<button type="button" class="btn btn-ghost" data-close>Болих</button>' +
            '<button type="submit" class="btn btn-primary" id="sysSaveBtn">' + (isEdit ? 'Хадгалах' : 'Нэмэх') + '</button>' +
          '</div>' +
        '</form>' +
      '</div>'
    );

    // ---- Video source: URL / file upload ----
    const vidUI = {
      mode: 'url',
      uploading: false,
      uploadedUrl: '',
      uploadedPath: '',
      sessionUploads: []   // every file uploaded while this modal is open
    };
    const vidInput = $('#sysVideo');
    const saveBtn = $('#sysSaveBtn');
    const initialUrl = vidInput.value.trim();

    function setSaveState() {
      if (vidUI.uploading) {
        saveBtn.disabled = true;
        saveBtn.textContent = 'Видео хуулж байна…';
      } else {
        saveBtn.disabled = false;
        saveBtn.textContent = isEdit ? 'Хадгалах' : 'Нэмэх';
      }
    }

    function showVidErr(msg) {
      const el = $('#vidErr');
      if (!el) return;
      if (!msg) { el.hidden = true; el.textContent = ''; return; }
      el.textContent = msg;
      el.hidden = false;
    }

    function showVidStatus(html) {
      const el = $('#vidStatus');
      if (!html) { el.hidden = true; el.innerHTML = ''; return; }
      el.innerHTML = html;
      el.hidden = false;
    }

    function showPreview(url, label, meta) {
      $('#vidPrevVideo').src = url;
      $('#vidPrevLabel').textContent = label || 'Хуулсан видео';
      $('#vidPrevMeta').textContent = meta || '';
      $('#vidPrevUrl').textContent = url;
      $('#vidPreview').hidden = false;
      $('#vidDrop').hidden = true;
    }

    function hidePreview() {
      const v = $('#vidPrevVideo');
      try { v.pause(); } catch (_) {}
      v.removeAttribute('src');
      try { v.load(); } catch (_) {}
      $('#vidPreview').hidden = true;
      $('#vidDrop').hidden = false;
    }

    function setVidMode(mode) {
      vidUI.mode = mode;
      const isFile = mode === 'file';
      $('#vidTabUrl').classList.toggle('on', !isFile);
      $('#vidTabFile').classList.toggle('on', isFile);
      $('#vidTabUrl').setAttribute('aria-selected', isFile ? 'false' : 'true');
      $('#vidTabFile').setAttribute('aria-selected', isFile ? 'true' : 'false');
      $('#vidPaneUrl').hidden = isFile;
      $('#vidPaneFile').hidden = !isFile;
      // A hidden required input would block native form validation
      if (isFile) vidInput.removeAttribute('required'); else vidInput.setAttribute('required', '');
      if (isFile && !vidUI.uploading && $('#vidPreview').hidden) {
        const cur = vidInput.value.trim();
        if (cur) showPreview(cur, isStoredVideoUrl(cur) ? 'Хуулсан видео' : 'Одоогийн видео', '');
      }
    }

    $('#vidTabUrl').addEventListener('click', () => setVidMode('url'));
    $('#vidTabFile').addEventListener('click', () => setVidMode('file'));

    // Editing a system whose video was uploaded earlier: open on the file tab with its preview
    if (isEdit && isStoredVideoUrl(initialUrl)) setVidMode('file');

    const fileInput = $('#vidFile');
    const drop = $('#vidDrop');
    const openPicker = () => { if (!vidUI.uploading) fileInput.click(); };
    $('#vidPickBtn').addEventListener('click', e => { e.stopPropagation(); openPicker(); });
    drop.addEventListener('click', openPicker);
    drop.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPicker(); } });
    $('#vidReplaceBtn').addEventListener('click', openPicker);

    ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => {
      e.preventDefault(); e.stopPropagation();
      if (!vidUI.uploading) drop.classList.add('is-drag');
    }));
    ['dragleave', 'dragend'].forEach(ev => drop.addEventListener(ev, e => {
      e.preventDefault(); e.stopPropagation();
      drop.classList.remove('is-drag');
    }));
    drop.addEventListener('drop', e => {
      e.preventDefault(); e.stopPropagation();
      drop.classList.remove('is-drag');
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) handleVideoFile(f);
    });
    // Don't let the browser navigate away if a file is dropped outside the dropzone
    ['dragover', 'drop'].forEach(ev => modalRoot.addEventListener(ev, e => {
      if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) e.preventDefault();
    }));

    fileInput.addEventListener('change', () => {
      const f = fileInput.files && fileInput.files[0];
      fileInput.value = '';
      if (f) handleVideoFile(f);
    });

    $('#vidRemoveBtn').addEventListener('click', () => {
      if (vidUI.uploading) return;
      vidUI.uploadedUrl = '';
      vidUI.uploadedPath = '';
      hidePreview();
      showVidStatus('');
      showVidErr('');
      // Editing: go back to the system's previous video. New system: require a new source.
      vidInput.value = isEdit ? initialUrl : '';
    });

    async function handleVideoFile(file) {
      if (vidUI.uploading) return;
      showVidErr('');
      const ext = fileExt(file.name);
      const mimeOk = ['video/mp4', 'video/webm', 'video/quicktime', 'video/x-m4v'].includes(file.type);
      const extOk = Boolean(VIDEO_EXT_MIME[ext]);
      if (!(extOk && (mimeOk || !file.type || file.type === 'application/octet-stream'))) {
        showVidErr('Зөвхөн MP4, WebM, MOV форматтай видео файл хуулах боломжтой. Сонгосон файл: ' + (file.name || 'тодорхойгүй'));
        return;
      }
      if (file.size > VIDEO_MAX_BYTES) {
        showVidErr('Файлын хэмжээ ' + formatBytes(file.size) + ' байна. 50 MB-аас их хэмжээтэй видео хуулах боломжгүй. Том хэмжээтэй видеог YouTube-д байршуулаад «Холбоос (URL)» хэсэгт холбоосыг нь оруулна уу.');
        return;
      }
      if (!file.size) {
        showVidErr('Сонгосон файл хоосон байна. Өөр файл сонгоно уу.');
        return;
      }

      const contentType = mimeOk ? file.type : VIDEO_EXT_MIME[ext];
      const path = 'systems/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '-' + safeVideoName(file.name);

      vidUI.uploading = true;
      setSaveState();
      showVidStatus(
        '<span class="vid-spin" aria-hidden="true"></span>' +
        '<span class="vid-status-txt"><b>Хуулж байна…</b><small>' + esc(file.name) + ' · ' + formatBytes(file.size) + '</small></span>'
      );
      drop.classList.add('is-busy');

      let uploadErr = null;
      try {
        const { error } = await sb.storage.from(VIDEO_BUCKET).upload(path, file, {
          cacheControl: '3600',
          upsert: false,
          contentType
        });
        uploadErr = error;
      } catch (ex) {
        uploadErr = ex;
      }

      vidUI.uploading = false;
      setSaveState();

      // Modal closed while uploading: discard the orphan upload
      if (!$('#sysForm') || !document.body.contains(drop)) {
        if (!uploadErr) sb.storage.from(VIDEO_BUCKET).remove([path]).catch(() => {});
        return;
      }
      drop.classList.remove('is-busy');
      showVidStatus('');

      if (uploadErr) {
        const m = String(uploadErr.message || uploadErr || '');
        let msg = 'Видео хуулахад алдаа гарлаа: ' + m;
        if (/exceeded|too large|maximum/i.test(m)) msg = 'Файлын хэмжээ 50 MB-аас их байна. Том видеог YouTube-д байршуулаад «Холбоос (URL)» хэсэгт холбоосыг нь оруулна уу.';
        else if (/mime|not supported/i.test(m)) msg = 'Энэ төрлийн файлыг хуулах боломжгүй. MP4, WebM, MOV форматтай видео сонгоно уу.';
        else if (/row-level|unauthorized|403|policy/i.test(m)) msg = 'Видео хуулах эрхгүй байна. Админ эрхээр дахин нэвтэрч оролдоно уу.';
        showVidErr(msg);
        return;
      }

      const { data: pub } = sb.storage.from(VIDEO_BUCKET).getPublicUrl(path);
      const publicUrl = pub && pub.publicUrl ? pub.publicUrl : '';
      if (!publicUrl) {
        showVidErr('Видеоны холбоос үүсгэхэд алдаа гарлаа. Дахин оролдоно уу.');
        return;
      }

      vidUI.sessionUploads.push(path);
      vidUI.uploadedUrl = publicUrl;
      vidUI.uploadedPath = path;
      vidInput.value = publicUrl;
      showPreview(publicUrl, 'Амжилттай хуулагдлаа', file.name + ' · ' + formatBytes(file.size));
      toast('Видео амжилттай хуулагдлаа', 'ok');
    }

    // Delete session uploads that the saved system does not use
    async function cleanupSessionUploads() {
      const saved = vidInput.value.trim();
      const unused = vidUI.sessionUploads.filter(p => !saved.endsWith('/' + p) && !saved.includes('/' + p));
      if (!unused.length) return;
      try { await sb.storage.from(VIDEO_BUCKET).remove(unused); } catch (_) {}
    }

    $('#sysForm').addEventListener('submit', async e => {
      e.preventDefault();
      if (vidUI.uploading) {
        toast('Видео хуулж дуустал түр хүлээнэ үү', 'err');
        return;
      }
      if (!vidInput.value.trim()) {
        if (vidUI.mode === 'file') {
          showVidErr('Видео файлаа хуулна уу эсвэл «Холбоос (URL)» хэсэгт холбоос оруулна уу.');
        } else {
          vidInput.reportValidity();
        }
        return;
      }
      const btn = $('#sysSaveBtn');
      btn.disabled = true;
      btn.textContent = 'Хадгалж байна…';

      const title = $('#sysTitle').value.trim();
      const steps = $('#sysSteps').value.split('\n').map(s => s.trim()).filter(Boolean);
      const payload = {
        title,
        category: $('#sysCat').value,
        duration: $('#sysDur').value.trim() || '05:00',
        icon: $('#sysIcon').value,
        sort_order: parseInt($('#sysOrder').value, 10) || 100,
        video_url: $('#sysVideo').value.trim() || 'assets/sample-intro.mp4',
        description: $('#sysDesc').value.trim(),
        steps,
        updated_at: new Date().toISOString()
      };

      let err;
      if (isEdit) {
        ({ error: err } = await sb.from('training_systems').update(payload).eq('id', existing.id));
      } else {
        payload.slug = slugify(title);
        ({ error: err } = await sb.from('training_systems').insert(payload));
      }

      if (err) {
        toast(err.message, 'err');
        btn.disabled = false;
        btn.textContent = isEdit ? 'Хадгалах' : 'Нэмэх';
        return;
      }

      await cleanupSessionUploads();

      await loadPortalData(true);
      closeModal();
      toast(isEdit ? 'Системийн мэдээлэл шинэчлэгдлээ' : 'Шинэ систем нэмэгдлээ', 'ok');
      renderRoute();
    });
  }

  // ---------- Global Events ----------
  function closeMobileNav() {
    const nav = $('#nav');
    const burger = $('#burger');
    if (nav) nav.classList.remove('open');
    if (burger) burger.setAttribute('aria-expanded', 'false');
  }

  function bindGlobalEvents() {
    $('#year').textContent = String(new Date().getFullYear());

    window.addEventListener('scroll', () => {
      const h = $('#siteHeader');
      if (h) h.classList.toggle('scrolled', window.scrollY > 8);
    }, { passive: true });

    $('#burger').addEventListener('click', () => {
      const nav = $('#nav');
      const open = nav.classList.toggle('open');
      $('#burger').setAttribute('aria-expanded', open ? 'true' : 'false');
    });

    $('#navAdminLogin').addEventListener('click', () => {
      closeMobileNav();
      openAdminLoginModal();
    });

    $('#navLogout').addEventListener('click', async () => {
      closeMobileNav();
      const wasEmail = state.phoneSession && state.phoneSession.method === 'email';
      savePhoneSession(null);
      savePendingProfile(null);
      if (state.isAdmin || wasEmail || state.adminUser) { try { await sb.auth.signOut(); } catch (_) {} }
      state.adminUser = null;
      state.isAdmin = false;
      state.otpStep = 'phone';
      state.otpDemoCode = '';
      state.otpError = '';
      toast('Системээс гарлаа');
      location.hash = '#/';
      renderRoute();
    });

    window.addEventListener('keydown', e => {
      if (e.key === 'Escape' && !modalRoot.hidden) closeModal();
    });

    window.addEventListener('hashchange', renderRoute);
  }

  function consumeAuthRedirectError() {
    const h = location.hash || '';
    const q = location.search || '';
    const src = h.includes('error=') ? h.replace(/^#/, '') : (q.includes('error=') ? q.replace(/^\?/, '') : '');
    if (!src) return;
    const params = new URLSearchParams(src);
    const code = params.get('error_code') || '';
    const desc = params.get('error_description') || '';
    state.otpError = /expired/i.test(code + desc)
      ? 'Баталгаажуулах холбоосын хугацаа дууссан байна. Мэдээллээ оруулаад дахин имэйл авна уу.'
      : 'Имэйлээр баталгаажуулахад алдаа гарлаа. Дахин оролдоно уу.';
    try { history.replaceState(null, '', location.pathname + location.search.replace(/[?&](error|error_code|error_description)=[^&]*/g, '').replace(/^&/, '?') + '#/'); } catch (_) {}
  }

  // ---------- Boot ----------
  async function init() {
    bindGlobalEvents();
    consumeAuthRedirectError();
    await syncAdminSession();
    await renderRoute();
  }

  init();
})();
