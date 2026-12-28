(() => {
  'use strict';

  const CFG = window.SITE_CONFIG || {};
  const SMS = window.SMS_CONFIG || { mode: 'email', provider: 'supabase', resendSeconds: 60 };
  const STORAGE_KEY = 'ttsuzg_training_session_v1';
  const PENDING_KEY = 'ttsuzg_pending_profile_v1';
  const LEARNER_TOKEN_KEY = 'ttsuzg_learner_token_v1';
  const VIDEO_BUCKET = 'training-videos';
  const VIDEO_MAX_BYTES = 50 * 1024 * 1024;
  const VIDEO_EXT_MIME = { mp4: 'video/mp4', m4v: 'video/x-m4v', webm: 'video/webm', mov: 'video/quicktime' };
  const PDF_MAX_BYTES = 25 * 1024 * 1024;
  const RESUME_KEY_PREFIX = 'ttsuzg_resume_v1_';
  const CATEGORY_PRESETS = [
    'E-Mongolia',
    'Тоон гарын үсэг',
    'Кибер аюулгүй байдал',
    'Төрийн цахим үйлчилгээ',
    'ХУРДАН',
    'Ерөнхий'
  ];

  const sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true }
  });

  const state = {
    authUser: null,
    learnerToken: loadLearnerToken(),
    learnerNotes: [],
    phoneSession: loadPhoneSession(),
    loginNotFound: false,
    adminUser: null,
    isAdmin: false,
    systems: [],
    questions: [],
    activityMap: {}, // system_id -> { spent_ms, watched_pct, last_position, completed_at, updated_at }
    loadedData: false,
    // Catalog
    search: '',
    category: 'Бүгд',
    // Gate / OTP
    gateTab: 'login', // 'login' | 'register'
    otpStep: 'form',  // 'form' | 'code'
    otpName: '',
    otpPhone: '',
    otpEmail: '',
    otpConsent: true,
    otpError: '',
    otpNameError: '',
    otpPhoneError: '',
    otpEmailError: '',
    otpBusy: false,
    otpResendLeft: 0,
    otpTimerId: null,
    // Admin
    adminTab: 'systems', // 'systems' | 'questions' | 'report'
    adminQFilter: 'all',
    adminQSystem: 'all',
    reportPreset: '30d', // '7d' | '30d' | 'all' | 'custom'
    reportFrom: ubDateStr(-29),
    reportUntil: ubDateStr(0),
    // Route cleanup
    cleanup: () => {},
    routeVersion: 0
  };

  const $ = (sel, root = document) => root.querySelector(sel);
  const mainEl = $('#main');
  const navEl = $('#nav');
  const modalRoot = $('#modalRoot');
  const toastHost = $('#toastHost');

  // ---------- Helpers ----------
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function ubNowMs() {
    return Date.now() + 8 * 3600 * 1000;
  }

  function ubDateStr(offsetDays = 0) {
    return new Date(ubNowMs() + offsetDays * 86400000).toISOString().slice(0, 10);
  }

  function formatUbDateTime(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    return new Date(d.getTime() + 8 * 3600 * 1000).toISOString().slice(0, 16).replace('T', ' ');
  }

  function formatDurationMs(ms) {
    const n = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
    const h = Math.floor(n / 3600);
    const m = Math.floor(n / 60) % 60;
    const s = n % 60;
    return h + ' цаг ' + m + ' мин ' + s + ' сек';
  }

  function formatTimestamp(sec) {
    const total = Math.max(0, Math.floor(Number(sec) || 0));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const mm = String(m).padStart(2, '0');
    const ss = String(s).padStart(2, '0');
    return h > 0 ? (h + ':' + mm + ':' + ss) : (mm + ':' + ss);
  }

  function formatCompactDurationMs(ms) {
    const totalSec = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
    if (totalSec === 0) return '0 мин';
    if (totalSec < 60) return '< 1 мин';
    const totalMin = Math.floor(totalSec / 60);
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    if (h > 0) return m > 0 ? (h + ' ц ' + m + ' мин') : (h + ' ц');
    return totalMin + ' мин';
  }

  function extractFilenameFromUrl(url) {
    try {
      const u = new URL(url, location.href);
      const raw = decodeURIComponent(u.pathname.split('/').pop() || '');
      return raw.replace(/^\d+-[a-z0-9]+-/i, '') || 'Хичээлийн гарын авлага.pdf';
    } catch (_) {
      return 'Хичээлийн гарын авлага.pdf';
    }
  }

  function resumeOwnerKey() {
    const email = (state.phoneSession && state.phoneSession.email) || (state.authUser && state.authUser.email) || '';
    const uid = (state.phoneSession && state.phoneSession.user_id) || (state.authUser && state.authUser.id) || 'anon';
    return (email || uid).toLowerCase();
  }

  function loadLocalResume(sysId) {
    if (!sysId) return null;
    try {
      const raw = localStorage.getItem(RESUME_KEY_PREFIX + resumeOwnerKey() + '::' + sysId);
      if (!raw) return null;
      const obj = JSON.parse(raw);
      if (!obj || typeof obj !== 'object') return null;
      return {
        pos: Math.max(0, Math.floor(Number(obj.pos) || 0)),
        dur: Math.max(0, Math.floor(Number(obj.dur) || 0)),
        at: Number(obj.at) || 0
      };
    } catch (_) { return null; }
  }

  function saveLocalResume(sysId, posSec, durSec) {
    if (!sysId) return;
    try {
      localStorage.setItem(RESUME_KEY_PREFIX + resumeOwnerKey() + '::' + sysId, JSON.stringify({
        pos: Math.max(0, Math.floor(Number(posSec) || 0)),
        dur: Math.max(0, Math.floor(Number(durSec) || 0)),
        at: Date.now()
      }));
    } catch (_) {}
  }

  function getLessonResumeInfo(sysId, act) {
    const local = loadLocalResume(sysId);
    const dbPos = act ? Math.max(0, Math.floor(Number(act.last_position_seconds) || Number(act.last_position) || 0)) : 0;
    const dbDur = act ? Math.max(0, Math.floor(Number(act.duration_seconds) || 0)) : 0;
    const dbAt = act ? (new Date(act.last_watched_at || act.updated_at || 0).getTime() || 0) : 0;
    if (local && (local.at > dbAt || (dbPos === 0 && local.pos > 0))) {
      return { pos: local.pos, dur: Math.max(dbDur, local.dur), at: local.at };
    }
    return { pos: dbPos, dur: Math.max(dbDur, local ? local.dur : 0), at: dbAt };
  }

  function isLessonCompleted(act) {
    if (!act) return false;
    return Boolean(act.completed || act.completed_at || (Number(act.watched_pct) || 0) >= 85);
  }

  function getLessonPct(sysId, act) {
    if (isLessonCompleted(act)) return 100;
    const info = getLessonResumeInfo(sysId, act);
    const rawPct = act ? (Number(act.watched_pct) || 0) : 0;
    const calcPct = info.dur > 0 ? Math.round((info.pos / info.dur) * 100) : 0;
    return Math.min(100, Math.max(0, Math.round(Math.max(rawPct, calcPct))));
  }

  function cleanDigits(val) {
    return String(val || '').replace(/\D+/g, '').slice(0, 8);
  }

  function validName(n) {
    const s = String(n || '').trim().replace(/\s+/g, ' ');
    return s.length >= 2 && s.length <= 80;
  }

  function validEmail(e) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(e || '').trim());
  }

  function maskPhone(d) {
    const s = cleanDigits(d);
    if (s.length < 4) return s;
    return s.slice(0, 2) + '****' + s.slice(-2);
  }

  function slugify(str) {
    const map = {
      а:'a',б:'b',в:'v',г:'g',д:'d',е:'e',ё:'yo',ж:'j',з:'z',и:'i',й:'i',к:'k',л:'l',м:'m',
      н:'n',о:'o',ө:'u',п:'p',р:'r',с:'s',т:'t',у:'u',ү:'u',ф:'f',х:'kh',ц:'ts',ч:'ch',
      ш:'sh',щ:'sh',ъ:'',ы:'y',ь:'',э:'e',ю:'yu',я:'ya'
    };
    return String(str || '').toLowerCase()
      .split('').map(c => (c in map ? map[c] : c)).join('')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || ('sys-' + Date.now().toString(36));
  }

  function toast(msg, type = 'info') {
    const el = document.createElement('div');
    el.className = 'toast ' + (type === 'ok' ? 'ok' : type === 'err' ? 'err' : '');
    el.textContent = msg;
    toastHost.appendChild(el);
    setTimeout(() => el.remove(), 3600);
  }

  function loadLearnerToken() {
    try { return localStorage.getItem(LEARNER_TOKEN_KEY) || ''; } catch (_) { return ''; }
  }

  function saveLearnerToken(token) {
    state.learnerToken = token || '';
    try {
      if (token) localStorage.setItem(LEARNER_TOKEN_KEY, token);
      else localStorage.removeItem(LEARNER_TOKEN_KEY);
    } catch (_) {}
  }

  function hasLearnerToken() {
    return Boolean(state.learnerToken);
  }

  function learnerIdentity() {
    if (hasLearnerToken() && state.phoneSession && state.phoneSession.user_id) return state.phoneSession.user_id;
    if (state.authUser && state.authUser.id && !state.isAdmin) return state.authUser.id;
    if (state.authUser && state.authUser.id) return state.authUser.id;
    return '';
  }

  let loadDepth = 0;
  function setTopLoading(on) {
    loadDepth += on ? 1 : -1;
    if (loadDepth < 0) loadDepth = 0;
    document.body.classList.toggle('is-loading', loadDepth > 0);
  }

  function spinnerHtml() {
    return '<span class="btn-spinner" aria-hidden="true"></span>';
  }

  function busyLabel(busy, idle, loading) {
    return busy ? (spinnerHtml() + '<span>' + loading + '</span>') : idle;
  }

  function setBtnBusy(btn, busy, loadingText) {
    if (!btn) return;
    if (busy) {
      if (!btn.dataset.idleHtml) btn.dataset.idleHtml = btn.innerHTML;
      btn.disabled = true;
      btn.innerHTML = spinnerHtml() + '<span>' + loadingText + '</span>';
    } else {
      btn.disabled = false;
      if (btn.dataset.idleHtml) {
        btn.innerHTML = btn.dataset.idleHtml;
        delete btn.dataset.idleHtml;
      }
    }
  }

  function bootLoaderHtml() {
    return '<div class="boot-loader" role="status" aria-live="polite" aria-busy="true">' +
      '<div class="boot-ring" aria-hidden="true"><img src="assets/emblem.svg" width="54" height="54" alt=""></div>' +
      '<p>Сургалтын порталыг ачаалж байна…</p>' +
      '<div class="boot-skel" aria-hidden="true"><span></span><span></span><span></span></div>' +
    '</div>';
  }

  function loadPhoneSession() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const obj = JSON.parse(raw);
      if (obj && obj.expires_at && Date.parse(obj.expires_at) < Date.now()) {
        localStorage.removeItem(STORAGE_KEY);
        return null;
      }
      return obj;
    } catch (_) {
      return null;
    }
  }

  function savePhoneSession(sess) {
    state.phoneSession = sess;
    try {
      if (sess) localStorage.setItem(STORAGE_KEY, JSON.stringify(sess));
      else localStorage.removeItem(STORAGE_KEY);
    } catch (_) {}
  }

  function savePendingProfile(p) {
    try {
      if (p) localStorage.setItem(PENDING_KEY, JSON.stringify(p));
      else localStorage.removeItem(PENDING_KEY);
    } catch (_) {}
  }

  function loadPendingProfile() {
    try {
      const raw = localStorage.getItem(PENDING_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function roleOf(user) {
    return (user && user.app_metadata && user.app_metadata.role) || '';
  }

  function isStaffUser(user) {
    const r = roleOf(user);
    return r === 'admin' || r === 'staff';
  }

  function hasPortalAccess() {
    return Boolean(state.isAdmin || state.phoneSession);
  }

  function authErrorMessage(err) {
    const m = String((err && err.message) || err || '');
    if (/rate limit|too many|security purposes|over_email_send_rate_limit/i.test(m)) {
      return 'Хэт олон хүсэлт илгээгдлээ. 60 секунд хүлээгээд дахин оролдоно уу.';
    }
    if (/invalid.*otp|token.*expired|otp_expired|token has expired|invalid token/i.test(m)) {
      return 'Баталгаажуулах код буруу эсвэл хугацаа нь дууссан байна. Шинэ код аваад дахин оролдоно уу.';
    }
    if (/invalid email/i.test(m)) return 'Имэйл хаягаа зөв оруулна уу.';
    if (/network|fetch|503|failed to fetch/i.test(m)) return 'Сүлжээний холболт түр саатлаа. Хэдэн секундийн дараа дахин оролдоно уу.';
    return m || 'Алдаа гарлаа. Дахин оролдоно уу.';
  }

  function parseVideoSource(url) {
    const raw = String(url || '').trim();
    if (!raw) return { kind: 'none', src: '' };
    const ytMatch = raw.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
    if (ytMatch) {
      return {
        kind: 'youtube',
        id: ytMatch[1],
        src: 'https://www.youtube-nocookie.com/embed/' + ytMatch[1] + '?rel=0&modestbranding=1'
      };
    }
    return { kind: 'video', src: raw };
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

  // ---------- Learner profile upsert & session sync ----------
  async function upsertLearnerProfile(user, profile) {
    if (!user || !user.id || isStaffUser(user)) return;
    try {
      await sb.from('training_learners').upsert({
        user_id: user.id,
        email: (profile.email || user.email || '').trim().toLowerCase(),
        full_name: (profile.name || '').trim(),
        phone: cleanDigits(profile.phone || ''),
        last_login_at: new Date().toISOString()
      }, { onConflict: 'user_id' });
    } catch (_) {}
  }

  function emailSessionFromUser(user, hint) {
    const meta = (user && user.user_metadata) || {};
    const pending = loadPendingProfile() || {};
    const prev = state.phoneSession || {};
    const name = String((hint && hint.name) || state.otpName || pending.name || meta.full_name || prev.name || '').trim().replace(/\s+/g, ' ');
    const phone = cleanDigits((hint && hint.phone) || state.otpPhone || pending.phone || meta.phone || prev.phone || '');
    const email = String((user && user.email) || (hint && hint.email) || state.otpEmail || pending.email || prev.email || '').trim().toLowerCase();
    return {
      mode: 'email',
      user_id: user.id,
      name: name || email.split('@')[0] || 'Суралцагч',
      phone: phone,
      phone_masked: phone ? maskPhone(phone) : email,
      email: email,
      expires_at: new Date(Date.now() + 30 * 86400 * 1000).toISOString()
    };
  }

  async function completeEmailLogin(user, hint) {
    if (!user) return false;
    state.authUser = user;
    if (isStaffUser(user)) {
      state.adminUser = user;
      state.isAdmin = true;
      updateHeader();
      return true;
    }
    const sess = emailSessionFromUser(user, hint);
    savePhoneSession(sess);
    savePendingProfile(null);
    try {
      await sb.auth.updateUser({ data: { full_name: sess.name, phone: sess.phone } });
    } catch (_) {}
    await upsertLearnerProfile(user, sess);
    try {
      const issued = await sb.rpc('learner_login_by_email', { p_email: sess.email });
      if (issued.data && issued.data.ok && issued.data.token) {
        saveLearnerToken(issued.data.token);
        sess.mode = 'learner-token';
        sess.user_id = user.id;
        savePhoneSession(sess);
      }
    } catch (_) {}
    updateHeader();
    return true;
  }

  function applyLearnerProfile(token, learner, activity, notes) {
    saveLearnerToken(token);
    const name = String((learner && learner.full_name) || '').trim();
    const email = String((learner && learner.email) || '').trim().toLowerCase();
    const phone = cleanDigits((learner && learner.phone) || '');
    savePhoneSession({
      mode: 'learner-token',
      user_id: learner.user_id,
      name: name || (email ? email.split('@')[0] : 'Суралцагч'),
      phone: phone,
      phone_masked: phone ? maskPhone(phone) : email,
      email: email,
      expires_at: new Date(Date.now() + 30 * 86400 * 1000).toISOString()
    });
    state.activityMap = {};
    (activity || []).forEach(row => { if (row && row.system_id) state.activityMap[row.system_id] = row; });
    state.learnerNotes = Array.isArray(notes) ? notes : [];
  }

  async function refreshLearnerBootstrap() {
    if (!state.learnerToken) return false;
    const { data, error } = await sb.rpc('learner_session_bootstrap', { p_token: state.learnerToken });
    if (error || !data || !data.ok) {
      saveLearnerToken('');
      if (state.phoneSession && state.phoneSession.mode === 'learner-token') savePhoneSession(null);
      state.learnerNotes = [];
      return false;
    }
    applyLearnerProfile(state.learnerToken, data.learner || {}, data.activity || [], data.notes || []);
    return true;
  }

  async function restoreLearnerToken() {
    if (!state.learnerToken) return false;
    return refreshLearnerBootstrap();
  }

  async function loginLearnerByEmail(email) {
    const { data, error } = await sb.rpc('learner_login_by_email', { p_email: email });
    if (error) throw error;
    if (!data || !data.ok) return data || { ok: false, reason: 'not_found' };
    const boot = await sb.rpc('learner_session_bootstrap', { p_token: data.token });
    const payload = boot.data && boot.data.ok ? boot.data : { learner: data.learner, activity: [], notes: [] };
    applyLearnerProfile(data.token, payload.learner || data.learner || {}, payload.activity || [], payload.notes || []);
    return data;
  }

  async function syncAuthSession() {
    const { data } = await sb.auth.getSession();
    const user = data && data.session ? data.session.user : null;
    state.authUser = user;
    if (user && isStaffUser(user)) {
      state.adminUser = user;
      state.isAdmin = true;
    } else if (user) {
      state.adminUser = null;
      state.isAdmin = false;
      const sess = emailSessionFromUser(user);
      savePhoneSession(sess);
      upsertLearnerProfile(user, sess);
    } else {
      state.adminUser = null;
      state.isAdmin = false;
      if (state.learnerToken) {
        await restoreLearnerToken();
      } else if (state.phoneSession && (state.phoneSession.mode === 'email' || state.phoneSession.mode === 'learner-token')) {
        savePhoneSession(null);
      }
    }
    updateHeader();
  }

  // ---------- Data loading ----------
  async function loadPortalData(force = false) {
    if (state.loadedData && !force) return;
    const reqs = [
      sb.from('training_systems').select('*').order('sort_order', { ascending: true }).order('created_at', { ascending: true }),
      sb.from('training_questions').select('*').order('created_at', { ascending: false })
    ];
    if (!hasLearnerToken() && state.authUser && state.authUser.id && !state.isAdmin) {
      reqs.push(sb.from('training_activity').select('*').eq('user_id', state.authUser.id));
    }
    const [sysRes, qRes, actRes] = await Promise.all(reqs);
    if (sysRes.error) throw sysRes.error;
    if (qRes.error) throw qRes.error;
    state.systems = sysRes.data || [];
    state.questions = qRes.data || [];
    if (hasLearnerToken()) {
      await refreshLearnerBootstrap();
    } else {
      state.activityMap = {};
      if (actRes && !actRes.error && Array.isArray(actRes.data)) {
        for (const row of actRes.data) state.activityMap[row.system_id] = row;
      }
    }
    state.loadedData = true;
    updateHeader();
  }

  // ---------- Header ----------
  function updateHeader() {
    const route = parseRoute();
    const unanswered = state.questions.filter(q => !q.admin_reply).length;
    if (!hasPortalAccess()) {
      navEl.innerHTML =
        '<span class="nav-label">Видео зааврын сан</span>' +
        '<button type="button" class="alt" id="btnNavAdminLogin">Админ</button>';
      $('#btnNavAdminLogin', navEl).onclick = openAdminLoginModal;
      return;
    }

    const homeCls = route.name === 'catalog' || route.name === 'system' ? '' : 'alt';
    const adminCls = route.name === 'admin' ? '' : 'alt';
    let html = '<button type="button" class="' + homeCls + '" id="btnNavHome">Хичээлүүд</button>';
    if (state.isAdmin) {
      html += '<button type="button" class="' + adminCls + '" id="btnNavAdmin">Удирдлага' +
        (unanswered ? ' <span class="nav-badge">' + unanswered + '</span>' : '') +
        '</button>';
    }
    html += '<button type="button" class="alt" id="btnNavLogout">Гарах</button>';
    navEl.innerHTML = html;

    $('#btnNavHome', navEl).onclick = () => { location.hash = '#/'; };
    if (state.isAdmin) {
      $('#btnNavAdmin', navEl).onclick = () => { location.hash = '#/admin'; };
    }
    $('#btnNavLogout', navEl).onclick = async () => {
      runCleanup();
      const token = state.learnerToken;
      saveLearnerToken('');
      savePhoneSession(null);
      savePendingProfile(null);
      state.isAdmin = false;
      state.adminUser = null;
      state.authUser = null;
      state.activityMap = {};
      state.learnerNotes = [];
      state.loadedData = false;
      if (token) {
        try { await sb.rpc('learner_logout', { p_token: token }); } catch (_) {}
      }
      try { await sb.auth.signOut(); } catch (_) {}
      updateHeader();
      location.hash = '#/';
      renderRoute();
      toast('Системээс гарлаа', 'ok');
    };
  }

  // ---------- Router ----------
  function runCleanup() {
    try { state.cleanup(); } catch (_) {}
    state.cleanup = () => {};
  }

  function parseRoute() {
    const h = (location.hash || '#/').replace(/^#/, '');
    if (h === '/admin' || h.startsWith('/admin/')) return { name: 'admin' };
    const m = h.match(/^\/system\/([^/?#]+)/);
    if (m) return { name: 'system', slug: decodeURIComponent(m[1]) };
    return { name: 'catalog' };
  }

  async function renderRoute() {
    runCleanup();
    state.routeVersion++;
    setTopLoading(true);
    try {
      await renderRouteInner();
    } finally {
      setTopLoading(false);
    }
  }

  async function renderRouteInner() {
    const route = parseRoute();
    updateHeader();
    window.scrollTo(0, 0);

    if (route.name === 'admin') {
      if (!state.isAdmin) {
        if (!hasPortalAccess()) renderOtpGate();
        else renderCatalog();
        openAdminLoginModal();
        return;
      }
      try {
        await loadPortalData(false);
        renderAdmin();
      } catch (e) {
        renderError(e.message || 'Өгөгдөл ачаалахад алдаа гарлаа');
      }
      return;
    }

    if (!hasPortalAccess()) {
      renderOtpGate();
      return;
    }

    try {
      await loadPortalData(false);
      if (route.name === 'system') renderSystemWatch(route.slug);
      else renderCatalog();
    } catch (e) {
      renderError(e.message || 'Өгөгдөл ачаалахад алдаа гарлаа');
    }
  }

  function renderError(msg) {
    mainEl.innerHTML =
      '<div class="box empty-box">' +
        '<div class="k">Алдаа</div>' +
        '<h2>Мэдээлэл ачаалж чадсангүй</h2>' +
        '<p>' + esc(msg) + '</p>' +
        '<button type="button" id="btnRetry">Дахин оролдох</button>' +
      '</div>';
    $('#btnRetry', mainEl).onclick = () => { state.loadedData = false; renderRoute(); };
  }

  // ---------- Gate / Email OTP ----------
  function startResendTimer(sec) {
    clearInterval(state.otpTimerId);
    state.otpResendLeft = sec;
    state.otpTimerId = setInterval(() => {
      state.otpResendLeft--;
      const btn = $('#btnOtpResend');
      if (btn) {
        if (state.otpResendLeft > 0) {
          btn.disabled = true;
          btn.textContent = 'Шинэ код авах (' + state.otpResendLeft + 'с)';
        } else {
          btn.disabled = false;
          btn.textContent = 'Шинэ код авах';
        }
      }
      if (state.otpResendLeft <= 0) clearInterval(state.otpTimerId);
    }, 1000);
  }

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
      savePendingProfile({ email, name, phone, at: Date.now() });
      state.otpEmail = email;
      state.otpName = name;
      state.otpPhone = phone;
      state.otpStep = 'code';
      state.otpError = '';
      startResendTimer(SMS.resendSeconds || 60);
      toast(resend ? 'Баталгаажуулах кодыг дахин илгээлээ' : '6 оронтой баталгаажуулах кодыг имэйл рүү илгээлээ', 'ok');
    } catch (e) {
      state.otpError = authErrorMessage(e);
    } finally {
      state.otpBusy = false;
      renderOtpGate();
      if (state.otpStep === 'code') {
        const first = $('.otp-digit', mainEl);
        if (first) first.focus();
      }
    }
  }

  async function verifyEmailOtpCode(code) {
    const clean = String(code || '').replace(/\D+/g, '').slice(0, 6);
    if (clean.length !== 6) {
      state.otpError = '6 оронтой кодоо бүрэн оруулна уу.';
      renderOtpGate();
      return;
    }
    state.otpBusy = true;
    state.otpError = '';
    renderOtpGate();

    const email = String(state.otpEmail || '').trim().toLowerCase();
    try {
      let result = await sb.auth.verifyOtp({ email, token: clean, type: 'email' });
      if (result.error) {
        const second = await sb.auth.verifyOtp({ email, token: clean, type: 'signup' });
        if (!second.error) result = second;
      }
      if (result.error) throw result.error;
      const user = result.data && result.data.user;
      if (!user) throw new Error('Хэрэглэгчийн мэдээлэл баталгаажсангүй.');

      clearInterval(state.otpTimerId);
      await completeEmailLogin(user, { name: state.otpName, phone: state.otpPhone, email });
      state.otpStep = 'form';
      state.otpBusy = false;
      toast('Амжилттай нэвтэрлээ. Тавтай морилно уу.', 'ok');
      await loadPortalData(true);
      renderRoute();
    } catch (e) {
      state.otpBusy = false;
      state.otpError = authErrorMessage(e);
      renderOtpGate();
      const first = $('.otp-digit', mainEl);
      if (first) first.focus();
    }
  }

  function gateIllustrationSvg() {
    return '<svg viewBox="0 0 540 270" aria-hidden="true">' +
      '<defs>' +
        '<linearGradient id="gBlue" x2="1" y2="1"><stop stop-color="#234e93"/><stop offset="1" stop-color="#071c40"/></linearGradient>' +
        '<linearGradient id="gWhite" x2=".8" y2=".8"><stop stop-color="white"/><stop offset="1" stop-color="#c8d9f2"/></linearGradient>' +
        '<g id="gPillar"><path fill="url(#gWhite)" d="M0 0h24v84H0z"/><path fill="#90abd0" d="M18 0h6v84h-6z"/><path fill="white" d="M-4 0h32v7H-4zm0 78h32v6H-4z"/></g>' +
      '</defs>' +
      '<ellipse cx="253" cy="239" rx="229" ry="16" fill="#dce7f5"/>' +
      '<g transform="translate(27 20) rotate(-5 180 100)">' +
        '<rect width="340" height="204" rx="19" fill="url(#gBlue)"/>' +
        '<path d="M24 181H314" stroke="#7089ac" stroke-width="4"/>' +
        '<path d="M24 181H138" stroke="#f2bd44" stroke-width="4"/>' +
        '<circle cx="138" cy="181" r="6" fill="#f9cf60"/>' +
        '<circle cx="125" cy="90" r="47" stroke="#a5bfed" stroke-width="2" fill="#ffffff12"/>' +
        '<path d="M113 68L149 90 113 112Z" fill="white"/>' +
      '</g>' +
      '<g transform="translate(253 62)">' +
        '<path d="M7 55L122 0 237 55v14H7Z" fill="url(#gWhite)"/>' +
        '<path d="M32 49L122 8 212 49Z" fill="#b6ccea"/>' +
        '<circle cx="122" cy="33" r="10" fill="#d6a628"/>' +
        '<path fill="#6987b6" d="M21 69h202v83H21z"/>' +
        '<use href="#gPillar" x="22" y="69"/><use href="#gPillar" x="66" y="69"/><use href="#gPillar" x="110" y="69"/><use href="#gPillar" x="154" y="69"/><use href="#gPillar" x="198" y="69"/>' +
        '<path fill="url(#gWhite)" d="M8 153H236v12H8zM0 166h244v12H0Z"/>' +
      '</g>' +
    '</svg>';
  }

  function renderOtpGate() {
    document.body.classList.add('is-gate');
    const isReg = state.gateTab === 'register';
    const isCode = isReg && state.otpStep === 'code';

    let authHtml =
      '<div class="tabs">' +
        '<button type="button" id="tabLogin" class="' + (!isReg ? 'on' : '') + '">Нэвтрэх</button>' +
        '<button type="button" id="tabReg" class="' + (isReg ? 'on' : '') + '">Бүртгүүлэх</button>' +
      '</div>';

    if (!isReg) {
      authHtml +=
        '<h2>Сургалтдаа нэвтрэх</h2>' +
        '<p>Бүртгэлтэй имэйлээ оруулаад шууд нэвтэрнэ үү (код шаардлагагүй)</p>' +
        '<form id="loginEmailForm" novalidate>' +
          '<label class="field-label">Имэйл хаяг <span class="req">*</span>' +
            '<span class="input-icon"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/></svg><input id="inpLoginEmail" type="email" name="email" autocomplete="email" placeholder="name@example.com" required value="' + esc(state.otpEmail) + '"></span>' +
            (state.otpEmailError ? '<span class="field-err">' + esc(state.otpEmailError) + '</span>' : '') +
          '</label>' +
          '<button type="submit" class="btn-full" id="btnEmailLogin" ' + (state.otpBusy ? 'disabled' : '') + '>' +
            busyLabel(state.otpBusy, 'Нэвтрэх', 'Шалгаж байна...') +
          '</button>' +
        '</form>' +
        (state.otpError ? '<div role="alert" class="msg-err">' + esc(state.otpError) + '</div>' : '') +
        (state.loginNotFound
          ? '<button type="button" class="alt btn-full" id="btnGoRegister" style="margin-top:12px">Бүртгүүлэх рүү очих</button>'
          : '');
    } else if (!isCode) {
      authHtml +=
        '<h2>Бүртгэл үүсгэх</h2>' +
        '<p>Анх удаа бүртгүүлэхэд имэйл рүү 1 удаа 6 оронтой код илгээнэ</p>' +
        '<form id="otpRequestForm" novalidate>' +
          '<label class="field-label">Овог, нэр <span class="req">*</span>' +
            '<input id="inpOtpName" type="text" name="name" autocomplete="name" placeholder="Жишээ: Бат-Эрдэнэ Болд" required value="' + esc(state.otpName) + '">' +
            (state.otpNameError ? '<span class="field-err">' + esc(state.otpNameError) + '</span>' : '') +
          '</label>' +
          '<label class="field-label">Утасны дугаар <span class="req">*</span>' +
            '<input id="inpOtpPhone" type="tel" name="phone" inputmode="numeric" maxlength="8" autocomplete="tel" placeholder="99112233" required value="' + esc(state.otpPhone) + '">' +
            (state.otpPhoneError ? '<span class="field-err">' + esc(state.otpPhoneError) + '</span>' : '') +
          '</label>' +
          '<label class="field-label">Имэйл хаяг <span class="req">*</span>' +
            '<span class="input-icon"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/></svg><input id="inpOtpEmail" type="email" name="email" autocomplete="email" placeholder="name@example.com" required value="' + esc(state.otpEmail) + '"></span>' +
            (state.otpEmailError ? '<span class="field-err">' + esc(state.otpEmailError) + '</span>' : '') +
          '</label>' +
          '<label class="check-label"><input id="inpOtpConsent" type="checkbox"' + (state.otpConsent ? ' checked' : '') + ' required> <span>Бүртгэлийн мэдээлэл, үзсэн хичээл болон хугацааг сургалтын тайланд ашиглахыг зөвшөөрч байна.</span></label>' +
          '<button type="submit" class="btn-full" ' + (state.otpBusy ? 'disabled' : '') + '>' +
            busyLabel(state.otpBusy, 'Баталгаажуулах код авах', 'Код илгээж байна...') +
          '</button>' +
        '</form>' +
        (state.otpError ? '<div role="alert" class="msg-err">' + esc(state.otpError) + '</div>' : '') +
        '<p class="hint">Баталгаажсаны дараа дараагийн удаа зөвхөн бүртгэлтэй имэйлээрээ, кодгүйгээр нэвтэрнэ.</p>';
    } else {
      authHtml +=
        '<h2>Кодоо оруулна уу</h2>' +
        '<p><strong>' + esc(state.otpEmail) + '</strong> хаягт ирсэн 6 оронтой баталгаажуулах кодоо оруулна уу.</p>' +
        '<form id="otpVerifyForm" novalidate>' +
          '<div class="otp-boxes" aria-label="6 оронтой баталгаажуулах код">' +
            [0, 1, 2, 3, 4, 5].map(i =>
              '<input type="text" class="otp-digit" inputmode="numeric" pattern="[0-9]*" maxlength="1" autocomplete="' + (i === 0 ? 'one-time-code' : 'off') + '" aria-label="Код ' + (i + 1) + '">'
            ).join('') +
          '</div>' +
          '<button type="submit" class="btn-full" ' + (state.otpBusy ? 'disabled' : '') + '>' +
            busyLabel(state.otpBusy, 'Баталгаажуулах', 'Баталгаажуулж байна...') +
          '</button>' +
        '</form>' +
        (state.otpError ? '<div role="alert" class="msg-err">' + esc(state.otpError) + '</div>' : '') +
        '<div class="otp-actions">' +
          '<button type="button" class="alt" id="btnOtpResend" ' + (state.otpResendLeft > 0 || state.otpBusy ? 'disabled' : '') + '>' +
            (state.otpResendLeft > 0 ? 'Шинэ код авах (' + state.otpResendLeft + 'с)' : 'Шинэ код авах') +
          '</button>' +
          '<button type="button" class="alt" id="btnOtpBack">Буцах</button>' +
        '</div>';
    }

    const ico = (d) => '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
    const features = [
      [ico('<path d="M12 3 4.5 6v5.2c0 4.6 3.1 8.4 7.5 9.8 4.4-1.4 7.5-5.2 7.5-9.8V6L12 3z"/><path d="m9 12 2.1 2.1L15.2 10"/>'), 'Албан ёсны нэгдсэн сан', 'ТЦҮЗГ-аас баталгаажуулсан алхамчилсан заавар', 'Албан ёсны сан'],
      [ico('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/>'), 'Нэг удаагийн имэйл баталгаажуулалт', 'Анх бүртгүүлсний дараа имэйлээрээ шууд нэвтэрнэ', '1 удаагийн код'],
      [ico('<path d="M6 3.5h8.5L19 8v12.5H6z"/><path d="M14.5 3.5V8H19"/><path d="M9 12.5h6M9 16h4"/>'), 'Явц ба тэмдэглэлийн бүртгэл', 'Үзсэн хугацаа, хувийн тэмдэглэл автоматаар хадгалагдана', 'Явц хадгалагдана']
    ];

    mainEl.innerHTML =
      '<div class="gate">' +
        '<div class="gate-frame">' +
          '<section class="gov-panel" aria-labelledby="gateTitle">' +
            '<div class="gov-pattern" aria-hidden="true"></div>' +
            '<img class="gov-hero-bg" src="hero-gov-network.webp" width="1200" height="900" alt="" aria-hidden="true" decoding="async">' +
            '<div class="gov-hero-scrim" aria-hidden="true"></div>' +
            '<div class="gov-corner gov-corner-tr" aria-hidden="true"></div>' +
            '<div class="gov-corner gov-corner-bl" aria-hidden="true"></div>' +
            '<div class="gov-content">' +
              '<p class="gov-eyebrow gov-eyebrow-desk"><span class="gov-bar" aria-hidden="true"></span><span>Монгол Улсын Засгийн газар · ТЦҮЗГ</span></p>' +
              '<p class="gov-eyebrow gov-eyebrow-mob"><span class="gov-bar" aria-hidden="true"></span><span>ТЦҮЗГ · Цахим сургалт</span></p>' +
              '<h1 id="gateTitle">Төрийн цахим үйлчилгээний видео заавар</h1>' +
              '<p class="gov-desc">Төрийн цахим үйлчилгээг ашиглах алхамчилсан видео заавар, сургалтын нэгдсэн систем.</p>' +
              '<div class="gov-divider" aria-hidden="true"></div>' +
              '<ul class="gov-features">' +
                features.map(f => '<li><span class="gov-feat-ico" aria-hidden="true">' + f[0] + '</span><span class="gov-feat-txt"><strong>' + f[1] + '</strong><span>' + f[2] + '</span></span></li>').join('') +
              '</ul>' +
            '</div>' +
            '<div class="gov-strip"><span>surgalt.khurdan.mn</span><span class="gov-dot" aria-hidden="true"></span><span>Албан ёсны сургалтын портал</span></div>' +
          '</section>' +
          '<section class="box auth-card" id="authBox">' + authHtml +
            '<p class="auth-foot"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/></svg><span>Имэйлээ зөвхөн сургалтын бүртгэл, явцын тайланд ашиглана.</span></p>' +
          '</section>' +
        '</div>' +
        '<ul class="trust-strip" aria-label="Порталын давуу тал">' +
          features.map(f => '<li><span class="trust-icon" aria-hidden="true">' + f[0] + '</span><span>' + f[3] + '</span></li>').join('') +
        '</ul>' +
      '</div>';

    $('#tabLogin', mainEl).onclick = () => {
      state.gateTab = 'login';
      state.otpStep = 'form';
      state.otpError = '';
      state.loginNotFound = false;
      renderOtpGate();
    };
    $('#tabReg', mainEl).onclick = () => {
      state.gateTab = 'register';
      state.otpStep = 'form';
      state.otpError = '';
      state.loginNotFound = false;
      renderOtpGate();
    };

    if (!isReg) {
      const form = $('#loginEmailForm', mainEl);
      form.onsubmit = async e => {
        e.preventDefault();
        state.otpEmail = $('#inpLoginEmail', mainEl).value.trim().toLowerCase();
        state.otpEmailError = validEmail(state.otpEmail) ? '' : 'Зөв имэйл хаяг оруулна уу.';
        state.otpError = '';
        state.loginNotFound = false;
        if (state.otpEmailError) {
          renderOtpGate();
          return;
        }
        state.otpBusy = true;
        renderOtpGate();
        setTopLoading(true);
        try {
          const res = await loginLearnerByEmail(state.otpEmail);
          if (!res || !res.ok) {
            state.loginNotFound = true;
            state.otpError = 'Энэ имэйл бүртгэлгүй байна — эхлээд «Бүртгүүлэх» хэсгээр 1 удаа кодоор баталгаажуулаарай.';
            return;
          }
          state.loadedData = false;
          toast('Амжилттай нэвтэрлээ. Тавтай морилно уу.', 'ok');
          await loadPortalData(true);
          renderRoute();
        } catch (err) {
          state.otpError = authErrorMessage(err);
        } finally {
          state.otpBusy = false;
          setTopLoading(false);
          if (!hasPortalAccess()) renderOtpGate();
        }
      };
      const goReg = $('#btnGoRegister', mainEl);
      if (goReg) {
        goReg.onclick = () => {
          state.gateTab = 'register';
          state.otpStep = 'form';
          state.otpError = '';
          state.loginNotFound = false;
          renderOtpGate();
          const emailInput = $('#inpOtpEmail', mainEl);
          if (emailInput) emailInput.focus();
        };
      }
      return;
    }

    if (!isCode) {
      const form = $('#otpRequestForm', mainEl);
      const phoneInput = $('#inpOtpPhone', mainEl);
      phoneInput.addEventListener('input', () => {
        phoneInput.value = cleanDigits(phoneInput.value);
      });
      form.onsubmit = async e => {
        e.preventDefault();
        state.otpName = $('#inpOtpName', mainEl).value.trim();
        state.otpPhone = cleanDigits($('#inpOtpPhone', mainEl).value);
        state.otpEmail = $('#inpOtpEmail', mainEl).value.trim().toLowerCase();
        const consentEl = $('#inpOtpConsent', mainEl);
        state.otpConsent = consentEl ? consentEl.checked : true;

        state.otpNameError = validName(state.otpName) ? '' : 'Овог, нэрээ бүрэн оруулна уу (2–80 тэмдэгт).';
        state.otpPhoneError = state.otpPhone.length === 8 ? '' : '8 оронтой утасны дугаар оруулна уу.';
        state.otpEmailError = validEmail(state.otpEmail) ? '' : 'Зөв имэйл хаяг оруулна уу.';
        state.otpError = !state.otpConsent ? 'Үйлчилгээний нөхцөлийг зөвшөөрнө үү.' : '';

        if (state.otpNameError || state.otpPhoneError || state.otpEmailError || state.otpError) {
          renderOtpGate();
          return;
        }

        state.otpBusy = true;
        renderOtpGate();
        setTopLoading(true);
        try {
          const existing = await sb.rpc('learner_login_by_email', { p_email: state.otpEmail });
          if (existing.error) throw existing.error;
          if (existing.data && existing.data.ok) {
            const boot = await sb.rpc('learner_session_bootstrap', { p_token: existing.data.token });
            const payload = boot.data && boot.data.ok ? boot.data : { learner: existing.data.learner, activity: [], notes: [] };
            applyLearnerProfile(existing.data.token, payload.learner || existing.data.learner || {}, payload.activity || [], payload.notes || []);
            state.otpBusy = false;
            state.loadedData = false;
            toast('Энэ имэйл аль хэдийн бүртгэлтэй тул шууд нэвтрүүллээ.', 'ok');
            await loadPortalData(true);
            renderRoute();
            return;
          }
        } catch (err) {
          state.otpBusy = false;
          state.otpError = authErrorMessage(err);
          setTopLoading(false);
          renderOtpGate();
          return;
        }
        setTopLoading(false);
        state.otpBusy = false;
        await requestEmailOtp(false);
      };
    } else {
      const digits = Array.from(mainEl.querySelectorAll('.otp-digit'));
      const readCode = () => digits.map(d => d.value).join('');

      digits.forEach((inp, idx) => {
        inp.addEventListener('input', () => {
          const v = inp.value.replace(/\D+/g, '');
          if (v.length > 1) {
            v.slice(0, 6).split('').forEach((ch, j) => {
              if (digits[j]) digits[j].value = ch;
            });
            const next = digits[Math.min(v.length, 5)];
            if (next) next.focus();
          } else {
            inp.value = v;
            if (v && digits[idx + 1]) digits[idx + 1].focus();
          }
          if (readCode().length === 6 && !state.otpBusy) {
            verifyEmailOtpCode(readCode());
          }
        });
        inp.addEventListener('keydown', e => {
          if (e.key === 'Backspace' && !inp.value && digits[idx - 1]) {
            digits[idx - 1].focus();
          }
        });
        inp.addEventListener('paste', e => {
          const pasted = (e.clipboardData || window.clipboardData).getData('text').replace(/\D+/g, '');
          if (pasted) {
            e.preventDefault();
            pasted.slice(0, 6).split('').forEach((ch, j) => {
              if (digits[j]) digits[j].value = ch;
            });
            if (readCode().length === 6 && !state.otpBusy) {
              verifyEmailOtpCode(readCode());
            }
          }
        });
      });

      $('#otpVerifyForm', mainEl).onsubmit = e => {
        e.preventDefault();
        verifyEmailOtpCode(readCode());
      };
      $('#btnOtpResend', mainEl).onclick = () => {
        if (state.otpResendLeft <= 0 && !state.otpBusy) requestEmailOtp(true);
      };
      $('#btnOtpBack', mainEl).onclick = () => {
        clearInterval(state.otpTimerId);
        state.otpStep = 'form';
        state.otpError = '';
        renderOtpGate();
      };
    }
  }

  // ---------- Catalog ----------
  function renderCatalog() {
    document.body.classList.remove('is-gate');
    const activeSystems = state.systems.filter(s => s.is_active !== false);
    const learnerName = state.isAdmin
      ? 'ТЦҮЗГ АДМИН'
      : ((state.phoneSession && state.phoneSession.name) || 'Суралцагч');

    if (activeSystems.length === 0) {
      mainEl.innerHTML =
        '<div class="k">' + esc(learnerName) + '</div>' +
        '<h1>Видео хичээлүүд</h1>' +
        '<div class="box empty-box">' +
          '<div class="k">Хичээлийн сан</div>' +
          '<h2>Одоогоор видео хичээл нэмэгдээгүй байна</h2>' +
          '<p>Сургалтын админ шинэ видео зааврууд оруулмагц энд систем тус бүрээр жагсаалтаар харагдана.</p>' +
          (state.isAdmin
            ? '<button type="button" id="btnEmptyAdd">Админ хэсгээс хичээл нэмэх</button>'
            : '') +
        '</div>';
      const btnAdd = $('#btnEmptyAdd', mainEl);
      if (btnAdd) btnAdd.onclick = () => { location.hash = '#/admin'; };
      return;
    }

    // Overall progress calculations
    const totalLessons = activeSystems.length;
    let completedCount = 0;
    let inProgressCount = 0;
    let totalSpentMs = 0;
    const startedList = [];

    for (const s of activeSystems) {
      const act = state.activityMap[s.id] || null;
      const done = isLessonCompleted(act);
      const pct = getLessonPct(s.id, act);
      const resume = getLessonResumeInfo(s.id, act);
      const spent = act ? (Number(act.spent_ms) || 0) : 0;
      totalSpentMs += spent;
      if (done) {
        completedCount++;
      } else if (pct > 0 || resume.pos > 0 || spent > 0) {
        inProgressCount++;
      }
      if (done || pct > 0 || resume.pos > 5 || spent > 0) {
        startedList.push({ sys: s, act, done, pct, resume });
      }
    }
    const overallPct = Math.round((completedCount / totalLessons) * 100);

    // Continue Watching pick: most recently watched unfinished lesson; else most recently watched
    startedList.sort((a, b) => (b.resume.at || 0) - (a.resume.at || 0));
    const continueItem = startedList.find(x => !x.done) || startedList[0] || null;

    // Categories with counts
    const catCounts = new Map();
    for (const s of activeSystems) {
      const c = (s.category || 'Ерөнхий').trim() || 'Ерөнхий';
      catCounts.set(c, (catCounts.get(c) || 0) + 1);
    }
    const cats = [{ name: 'Бүгд', count: totalLessons }];
    for (const [name, count] of catCounts.entries()) {
      cats.push({ name, count });
    }
    if (state.category !== 'Бүгд' && !catCounts.has(state.category)) {
      state.category = 'Бүгд';
    }

    // Build Overall Progress Dashboard HTML
    const progressDashHtml =
      '<section class="progress-dash" aria-label="Нийт явцын самбар">' +
        '<div class="progress-dash-top">' +
          '<div>' +
            '<div class="progress-dash-eyebrow">НИЙТ ЯВЦЫН САМБАР</div>' +
            '<h2 class="progress-dash-title">Сургалтын гүйцэтгэл</h2>' +
          '</div>' +
          '<div class="progress-dash-pct">' + overallPct + '<span>%</span></div>' +
        '</div>' +
        '<div class="progress-dash-bar" role="progressbar" aria-valuenow="' + overallPct + '" aria-valuemin="0" aria-valuemax="100">' +
          '<span style="width:' + overallPct + '%"></span>' +
        '</div>' +
        '<div class="progress-dash-stats">' +
          '<div class="pstat">' +
            '<span class="pstat-label">Дуусгасан хичээл</span>' +
            '<strong class="pstat-val">' + completedCount + ' / ' + totalLessons + '</strong>' +
          '</div>' +
          '<div class="pstat">' +
            '<span class="pstat-label">Нийт үзсэн хугацаа</span>' +
            '<strong class="pstat-val">' + esc(formatCompactDurationMs(totalSpentMs)) + '</strong>' +
          '</div>' +
          '<div class="pstat">' +
            '<span class="pstat-label">Үзэж байгаа</span>' +
            '<strong class="pstat-val">' + inProgressCount + ' хичээл</strong>' +
          '</div>' +
        '</div>' +
      '</section>';

    // Build Continue Watching Banner HTML
    let continueHtml = '';
    if (continueItem) {
      const cs = continueItem.sys;
      const cPos = continueItem.resume.pos;
      const cDone = continueItem.done;
      const cPct = continueItem.pct;
      const hasResumeTs = !cDone && cPos > 5;
      const subLabel = hasResumeTs
        ? (formatTimestamp(cPos) + '-оос үргэлжлүүлэх · ' + cPct + '% үзсэн')
        : (cDone ? 'Дууссан хичээл · Дахин үзэх боломжтой' : (cPct + '% үзсэн'));
      const ctaLabel = hasResumeTs
        ? (formatTimestamp(cPos) + '-оос үргэлжлүүлэх')
        : (cDone ? 'Дахин үзэх' : 'Үргэлжлүүлэн үзэх');

      continueHtml =
        '<section class="continue-card" aria-label="Үргэлжлүүлэн үзэх">' +
          '<div class="continue-card-body">' +
            '<div class="continue-eyebrow">' +
              '<span class="continue-dot" aria-hidden="true"></span>' +
              '<span>ҮРГЭЛЖЛҮҮЛЭН ҮЗЭХ</span>' +
              '<span class="cat-badge">' + esc(cs.category || 'Ерөнхий') + '</span>' +
            '</div>' +
            '<h3 class="continue-title">' + esc(cs.title) + '</h3>' +
            '<div class="continue-meta">' + esc(subLabel) + '</div>' +
            '<div class="continue-prog" aria-hidden="true"><span style="width:' + cPct + '%"></span></div>' +
          '</div>' +
          '<div class="continue-card-act">' +
            '<button type="button" class="btn-continue" data-open-slug="' + esc(cs.slug) + '">' +
              '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>' +
              '<span>' + esc(ctaLabel) + '</span>' +
            '</button>' +
          '</div>' +
        '</section>';
    }

    mainEl.innerHTML =
      '<div class="k">' + esc(learnerName) + '</div>' +
      '<h1>Видео хичээлүүд</h1>' +
      '<div class="dash-stack">' +
        progressDashHtml +
        continueHtml +
      '</div>' +
      '<div class="catalog-controls">' +
        '<div class="search-wrap">' +
          '<svg class="search-ico" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>' +
          '<input id="catalogSearch" type="text" placeholder="Хичээл хайх..." aria-label="Хичээл хайх" value="' + esc(state.search) + '">' +
          '<button type="button" id="btnClearSearch" class="search-clear" aria-label="Хайлт цэвэрлэх"' + (state.search ? '' : ' hidden') + '>×</button>' +
        '</div>' +
        '<div class="filter-pills" id="catPills" role="tablist" aria-label="Ангиллаар шүүх">' +
          cats.map(c =>
            '<button type="button" class="pill-btn ' + (state.category === c.name ? 'on' : '') + '" data-cat="' + esc(c.name) + '">' +
              '<span>' + esc(c.name) + '</span>' +
              '<span class="chip-count">' + c.count + '</span>' +
            '</button>'
          ).join('') +
        '</div>' +
      '</div>' +
      '<div id="catalogGridWrap"></div>';

    // Wire continue button
    mainEl.querySelectorAll('.continue-card [data-open-slug]').forEach(btn => {
      btn.onclick = () => { location.hash = '#/system/' + encodeURIComponent(btn.dataset.openSlug); };
    });

    const searchInput = $('#catalogSearch', mainEl);
    const clearBtn = $('#btnClearSearch', mainEl);
    const pills = $('#catPills', mainEl);

    const syncFilterUi = () => {
      if (searchInput && searchInput.value !== state.search) searchInput.value = state.search;
      if (clearBtn) clearBtn.hidden = !state.search;
      if (pills) {
        pills.querySelectorAll('[data-cat]').forEach(b => b.classList.toggle('on', b.dataset.cat === state.category));
      }
    };

    const renderCards = () => {
      const q = state.search.trim().toLowerCase();
      const filtered = activeSystems.filter(s => {
        const sCat = (s.category || 'Ерөнхий').trim() || 'Ерөнхий';
        if (state.category !== 'Бүгд' && sCat !== state.category) return false;
        if (!q) return true;
        const hay = [s.title, sCat, s.description, s.slug].join(' ').toLowerCase();
        return hay.includes(q);
      });

      const wrap = $('#catalogGridWrap', mainEl);
      if (!filtered.length) {
        wrap.innerHTML =
          '<div class="box empty-box">' +
            '<div class="k">Хайлтын үр дүн</div>' +
            '<h2>Тохирох хичээл олдсонгүй</h2>' +
            '<p>Хайлтын түлхүүр үг эсвэл сонгосон ангиллаа өөрчлөөд дахин оролдоно уу.</p>' +
            '<button type="button" class="alt" id="btnResetFilter">Шүүлтүүр цэвэрлэх</button>' +
          '</div>';
        const resetBtn = $('#btnResetFilter', wrap);
        if (resetBtn) {
          resetBtn.onclick = () => {
            state.search = '';
            state.category = 'Бүгд';
            syncFilterUi();
            renderCards();
            if (searchInput) searchInput.focus();
          };
        }
        return;
      }

      wrap.innerHTML = '<div class="grid">' + filtered.map(s => {
        const act = state.activityMap[s.id] || null;
        const pct = getLessonPct(s.id, act);
        const done = isLessonCompleted(act);
        const resume = getLessonResumeInfo(s.id, act);
        const sCat = (s.category || 'Ерөнхий').trim() || 'Ерөнхий';
        const hasPdf = Boolean(s.guide_pdf_url);

        let statusBadge = '<span class="badge-new">Шинэ</span>';
        if (done) statusBadge = '<span class="badge-done">Дууссан ✓</span>';
        else if (pct > 0 || resume.pos > 5) statusBadge = '<span class="badge-prog">Үзэж байгаа · ' + pct + '%</span>';

        const btnLabel = done
          ? 'Дахин үзэх'
          : (resume.pos > 5 ? (formatTimestamp(resume.pos) + '-оос үргэлжлүүлэх') : (pct > 0 ? 'Үргэлжлүүлэх' : 'Хичээл үзэх'));

        return '<article class="box lesson-card">' +
          '<div class="card-top-row">' +
            '<span class="cat-badge">' + esc(sCat) + '</span>' +
            statusBadge +
          '</div>' +
          '<h3>' + esc(s.title) + '</h3>' +
          '<p>' + esc(s.description || 'Энэ системийн алхамчилсан видео заавар.') + '</p>' +
          '<div class="card-meta">' +
            '<span class="card-dur">' + esc(s.duration || 'Видео') + '</span>' +
            (hasPdf
              ? '<span class="pdf-pill"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>PDF гарын авлага</span>'
              : '') +
          '</div>' +
          '<div class="card-prog' + (done ? ' is-done' : '') + '" aria-hidden="true"><span style="width:' + pct + '%"></span></div>' +
          '<button type="button" data-open-slug="' + esc(s.slug) + '">' + esc(btnLabel) + '</button>' +
        '</article>';
      }).join('') + '</div>';

      wrap.querySelectorAll('[data-open-slug]').forEach(btn => {
        btn.onclick = () => { location.hash = '#/system/' + encodeURIComponent(btn.dataset.openSlug); };
      });
    };

    if (searchInput) {
      searchInput.addEventListener('input', () => {
        state.search = searchInput.value;
        if (clearBtn) clearBtn.hidden = !state.search;
        renderCards();
      });
    }
    if (clearBtn) {
      clearBtn.onclick = () => {
        state.search = '';
        syncFilterUi();
        renderCards();
        if (searchInput) searchInput.focus();
      };
    }
    if (pills) {
      pills.querySelectorAll('[data-cat]').forEach(btn => {
        btn.onclick = () => {
          state.category = btn.dataset.cat;
          syncFilterUi();
          renderCards();
        };
      });
    }

    renderCards();
  }

  // ---------- Lesson Watch View (Video + Tracking + Notes + Q&A) ----------
  function renderSystemWatch(slug) {
    document.body.classList.remove('is-gate');
    const sys = state.systems.find(s => s.slug === slug);
    if (!sys) {
      mainEl.innerHTML =
        '<div class="box empty-box">' +
          '<div class="k">Олдсонгүй</div>' +
          '<h2>Энэ хичээл олдсонгүй</h2>' +
          '<p>Хичээл устгагдсан эсвэл холбоос буруу байж магадгүй.</p>' +
          '<button type="button" id="btnBackCat">Хичээлүүд рүү буцах</button>' +
        '</div>';
      $('#btnBackCat', mainEl).onclick = () => { location.hash = '#/'; };
      return;
    }

    const myVersion = state.routeVersion;
    const vid = parseVideoSource(sys.video_url);
    const act = state.activityMap[sys.id] || {
      spent_ms: 0, watched_pct: 0, last_position: 0, last_position_seconds: 0,
      duration_seconds: 0, completed: false, completed_at: null
    };
    const resumeInfo = getLessonResumeInfo(sys.id, act);
    const initialDone = isLessonCompleted(act);
    const initialPct = getLessonPct(sys.id, act);
    const steps = Array.isArray(sys.steps) ? sys.steps.filter(Boolean) : [];
    const sysQuestions = state.questions.filter(q => q.system_id === sys.id);
    const pdfUrl = (sys.guide_pdf_url || '').trim();
    const pdfName = (sys.guide_pdf_name || '').trim() || (pdfUrl ? extractFilenameFromUrl(pdfUrl) : '');

    let playerHtml = '<div class="video-empty">Видео холбоос хараахан оруулаагүй байна.</div>';
    if (vid.kind === 'youtube') {
      playerHtml = '<div class="yt-wrap"><iframe src="' + esc(vid.src) + '" title="' + esc(sys.title) + '" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe></div>';
    } else if (vid.kind === 'video') {
      playerHtml = '<video id="lessonVideo" controls playsinline preload="metadata" src="' + esc(vid.src) + '"></video>';
    }

    const shouldShowResumeInit = vid.kind === 'video' && resumeInfo.pos > 5 && (!resumeInfo.dur || resumeInfo.pos < resumeInfo.dur - 5);

    const resumeBannerHtml = vid.kind === 'video'
      ? '<div id="resumeBanner" class="resume-banner"' + (shouldShowResumeInit ? '' : ' hidden') + '>' +
          '<div class="resume-banner-text">' +
            '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>' +
            '<span>Өмнө зогссон <strong id="resumeTsLabel">' + esc(formatTimestamp(resumeInfo.pos)) + '</strong>-оос үргэлжлүүллээ</span>' +
          '</div>' +
          '<button type="button" class="alt btn-sm" id="btnRestartVideo">Эхнээс нь үзэх</button>' +
        '</div>'
      : '';

    const pdfCardHtml = pdfUrl
      ? '<div class="pdf-guide-card">' +
          '<div class="pdf-guide-left">' +
            '<div class="pdf-guide-ico" aria-hidden="true">' +
              '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>' +
            '</div>' +
            '<div class="pdf-guide-info">' +
              '<div class="pdf-guide-eyebrow">PDF ГАРЫН АВЛАГА</div>' +
              '<div class="pdf-guide-name">' + esc(pdfName) + '</div>' +
            '</div>' +
          '</div>' +
          '<div class="pdf-guide-actions">' +
            '<a class="pdf-btn-primary" href="' + esc(pdfUrl) + '" target="_blank" rel="noopener noreferrer" download="' + esc(pdfName) + '">' +
              '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>' +
              '<span>PDF татах</span>' +
            '</a>' +
            '<a class="pdf-btn-sec" href="' + esc(pdfUrl) + '" target="_blank" rel="noopener noreferrer">Шинэ цонхоор нээх</a>' +
          '</div>' +
        '</div>'
      : '';

    mainEl.innerHTML =
      '<a class="back-link" href="#/">← Бүх хичээл</a>' +
      '<div class="lesson-head">' +
        '<div class="k">' + esc(sys.category || 'Ерөнхий') + '</div>' +
        '<h2>' + esc(sys.title) + '</h2>' +
        '<div class="lesson-stats">' +
          '<span id="watchStatText">' + esc(sys.duration || 'Видео') + ' · ' + initialPct + '% үзсэн · ' + esc(formatDurationMs(act.spent_ms || 0)) + '</span>' +
          (initialDone ? '<span class="badge-done" id="doneBadge">Дууссан ✓</span>' : '<span class="badge-done" id="doneBadge" hidden>Дууссан ✓</span>') +
          (vid.kind === 'youtube'
            ? '<button type="button" class="alt btn-sm" id="btnMarkComplete">' + (initialDone ? 'Дууссан ✓' : 'Үзсэн гэж тэмдэглэх') + '</button>'
            : '') +
        '</div>' +
      '</div>' +
      '<div class="video-shell">' + playerHtml + '</div>' +
      resumeBannerHtml +
      pdfCardHtml +
      '<div class="box">' +
        (sys.description ? '<p>' + esc(sys.description) + '</p>' : '') +
        (steps.length
          ? '<h3>Алхам бүрээр</h3><ol class="steps-list">' + steps.map(st => '<li>' + esc(st) + '</li>').join('') + '</ol>'
          : '') +
        '<h3>Миний тэмдэглэл</h3>' +
        '<form id="noteForm">' +
          '<textarea id="noteInput" maxlength="2000" placeholder="Тэмдэглэл бичих…" required></textarea>' +
          '<button type="submit" class="btn-full" id="btnSaveNote">Тэмдэглэл хадгалах</button>' +
        '</form>' +
        '<div id="noteErr" class="msg-err" role="alert"></div>' +
        '<div id="notesList" class="note-list"><small>Тэмдэглэл ачаалж байна…</small></div>' +
      '</div>' +
      '<div class="box">' +
        '<h3>Асуулт, хариулт</h3>' +
        '<p>Энэ хичээлтэй холбоотой тодруулах зүйл байвал асуултаа үлдээгээрэй. ТЦҮЗГ-ын мэргэжилтэн хариулна.</p>' +
        '<form id="qaForm">' +
          '<textarea id="qaInput" maxlength="1000" placeholder="Асуултаа энд бичнэ үү…" required></textarea>' +
          '<button type="submit" class="btn-full" id="btnAskQ">Асуулт илгээх</button>' +
        '</form>' +
        '<div id="qaList" class="qa-list">' + renderQuestionItems(sysQuestions) + '</div>' +
      '</div>';

    // ----- Watch-time tracking & auto-resume -----
    let localSpentMs = Number(act.spent_ms) || 0;
    let localPct = initialPct;
    let localDone = initialDone;
    let lastSyncedPosSec = resumeInfo.pos;

    const refreshStatUi = () => {
      const el = $('#watchStatText', mainEl);
      if (el) el.textContent = (sys.duration || 'Видео') + ' · ' + localPct + '% үзсэн · ' + formatDurationMs(localSpentMs);
      const badge = $('#doneBadge', mainEl);
      if (badge) badge.hidden = !localDone;
      const btnDone = $('#btnMarkComplete', mainEl);
      if (btnDone && localDone) btnDone.textContent = 'Дууссан ✓';
    };

    const sendHeartbeat = async (deltaMs, pct, pos, completed, durSec, forceSync = false) => {
      const posSec = Math.max(0, Math.round(Number(pos) || 0));
      const safeDur = Math.max(0, Math.round(Number(durSec) || resumeInfo.dur || 0));
      saveLocalResume(sys.id, posSec, safeDur);

      if (!learnerIdentity() && !hasLearnerToken()) return;
      const safeDelta = Math.max(0, Math.min(Math.round(deltaMs || 0), 60000));
      const calcPct = safeDur > 0 ? Math.min(100, Math.round((posSec / safeDur) * 100)) : 0;
      const safePct = Math.max(localPct, Math.min(100, Math.round(Math.max(pct || 0, calcPct))));
      const done = Boolean(localDone || completed || safePct >= 85 || (safeDur > 0 && posSec >= Math.round(safeDur * 0.85)));
      const posChanged = Math.abs(posSec - lastSyncedPosSec) >= 2;
      if (!forceSync && safeDelta <= 0 && safePct === localPct && done === localDone && !posChanged) return;

      localSpentMs += safeDelta;
      localPct = done ? 100 : safePct;
      localDone = done;
      lastSyncedPosSec = posSec;

      const nowIso = new Date().toISOString();
      state.activityMap[sys.id] = {
        user_id: learnerIdentity() || null,
        system_id: sys.id,
        spent_ms: localSpentMs,
        watched_seconds: Math.floor(localSpentMs / 1000),
        watched_pct: localPct,
        last_position: posSec,
        last_position_seconds: posSec,
        duration_seconds: safeDur,
        completed: done,
        completed_at: done ? (act.completed_at || nowIso) : null,
        updated_at: nowIso,
        last_watched_at: nowIso
      };
      refreshStatUi();

      try {
        if (hasLearnerToken()) {
          await sb.rpc('learner_record_watch', {
            p_token: state.learnerToken,
            p_system_id: sys.id,
            p_delta_ms: safeDelta,
            p_watched_pct: localPct,
            p_last_position: posSec,
            p_completed: done,
            p_position_seconds: posSec,
            p_duration_seconds: safeDur
          });
        } else {
          await sb.rpc('record_training_watch', {
            p_system_id: sys.id,
            p_delta_ms: safeDelta,
            p_watched_pct: localPct,
            p_last_position: posSec,
            p_completed: done,
            p_position_seconds: posSec,
            p_duration_seconds: safeDur
          });
        }
      } catch (_) {}
    };

    const cleanups = [];

    if (vid.kind === 'video') {
      const video = $('#lessonVideo', mainEl);
      const resumeBanner = $('#resumeBanner', mainEl);
      const resumeTsLabel = $('#resumeTsLabel', mainEl);
      const btnRestart = $('#btnRestartVideo', mainEl);
      let playStartAt = 0;
      let timerId = null;
      let lastTimeUpdateSync = 0;
      let didAutoSeek = false;

      const flushVideo = (isEnded = false, forceSync = false) => {
        const now = performance.now();
        const delta = playStartAt ? (now - playStartAt) : 0;
        if (playStartAt) playStartAt = now;
        const dur = Number(video.duration) || resumeInfo.dur || 0;
        const cur = isEnded && dur > 0 ? dur : (Number(video.currentTime) || 0);
        const pct = isEnded ? 100 : (dur > 0 ? Math.round((cur / dur) * 100) : localPct);
        sendHeartbeat(delta, pct, cur, isEnded, dur, forceSync);
      };

      const applyAutoResume = () => {
        if (didAutoSeek) return;
        const savedPos = resumeInfo.pos;
        const dur = Number(video.duration) || 0;
        if (savedPos > 5 && (!dur || savedPos < dur - 5)) {
          didAutoSeek = true;
          try { video.currentTime = savedPos; } catch (_) {}
          if (resumeTsLabel) resumeTsLabel.textContent = formatTimestamp(savedPos);
          if (resumeBanner) resumeBanner.hidden = false;
        } else if (resumeBanner) {
          resumeBanner.hidden = true;
        }
      };

      video.addEventListener('loadedmetadata', applyAutoResume);
      if (video.readyState >= 1) applyAutoResume();

      if (btnRestart) {
        btnRestart.onclick = () => {
          didAutoSeek = true;
          try { video.currentTime = 0; } catch (_) {}
          if (resumeBanner) resumeBanner.hidden = true;
          const dur = Number(video.duration) || resumeInfo.dur || 0;
          sendHeartbeat(0, localPct, 0, localDone, dur, true);
          video.play().catch(() => {});
        };
      }

      video.addEventListener('playing', () => {
        playStartAt = performance.now();
        clearInterval(timerId);
        timerId = setInterval(() => {
          if (!video.paused && !video.ended) flushVideo(false);
        }, 10000);
      });

      video.addEventListener('timeupdate', () => {
        const now = performance.now();
        if (!video.paused && now - lastTimeUpdateSync >= 10000) {
          lastTimeUpdateSync = now;
          flushVideo(false);
        }
      });

      video.addEventListener('pause', () => {
        flushVideo(false, true);
        playStartAt = 0;
        clearInterval(timerId);
      });

      video.addEventListener('ended', () => {
        flushVideo(true, true);
        playStartAt = 0;
        clearInterval(timerId);
      });

      const onHide = () => {
        if (Number(video.currentTime) > 0 || !video.paused) flushVideo(false, true);
        playStartAt = 0;
      };
      const onVis = () => {
        if (document.visibilityState === 'hidden') onHide();
      };
      window.addEventListener('pagehide', onHide);
      window.addEventListener('beforeunload', onHide);
      document.addEventListener('visibilitychange', onVis);
      cleanups.push(() => {
        clearInterval(timerId);
        onHide();
        window.removeEventListener('pagehide', onHide);
        window.removeEventListener('beforeunload', onHide);
        document.removeEventListener('visibilitychange', onVis);
      });
    } else if (vid.kind === 'youtube') {
      let lastTick = performance.now();
      const flushYt = () => {
        const now = performance.now();
        if (document.visibilityState === 'visible') {
          const delta = now - lastTick;
          if (delta >= 2000) sendHeartbeat(delta, Math.max(localPct, 10), 0, false, 0);
        }
        lastTick = now;
      };
      const timerId = setInterval(flushYt, 10000);
      const onVis = () => { lastTick = performance.now(); };
      document.addEventListener('visibilitychange', onVis);
      window.addEventListener('pagehide', flushYt);
      cleanups.push(() => {
        clearInterval(timerId);
        flushYt();
        document.removeEventListener('visibilitychange', onVis);
        window.removeEventListener('pagehide', flushYt);
      });

      const btnMark = $('#btnMarkComplete', mainEl);
      if (btnMark) {
        btnMark.onclick = async () => {
          await sendHeartbeat(0, 100, 0, true, 0, true);
          toast('Хичээлийг үзсэн гэж тэмдэглэлээ', 'ok');
        };
      }
    }

    state.cleanup = () => cleanups.forEach(fn => fn());

    // ----- Personal Notes -----
    async function loadNotes() {
      const host = $('#notesList', mainEl);
      if (!host) return;
      if (!hasLearnerToken() && (!state.authUser || !state.authUser.id)) {
        host.innerHTML = '<small>Тэмдэглэл хадгалахын тулд нэвтэрнэ үү.</small>';
        return;
      }
      let rows = [];
      if (hasLearnerToken()) {
        const okBoot = await refreshLearnerBootstrap();
        if (myVersion !== state.routeVersion || !host.isConnected) return;
        if (!okBoot) {
          host.innerHTML = '<div class="msg-err">Нэвтрэх хугацаа дууссан байна. Дахин нэвтэрнэ үү.</div>';
          return;
        }
        rows = (state.learnerNotes || []).filter(n => n.system_id === sys.id);
      } else {
        const { data, error } = await sb
          .from('training_notes')
          .select('id, body, created_at, system_id')
          .eq('user_id', state.authUser.id)
          .eq('system_id', sys.id)
          .order('created_at', { ascending: false });

        if (myVersion !== state.routeVersion || !host.isConnected) return;
        if (error) {
          host.innerHTML = '<div class="msg-err">' + esc(error.message) + '</div>';
          return;
        }
        rows = data || [];
      }
      if (!rows.length) {
        host.innerHTML = '<small>Одоогоор тэмдэглэл байхгүй байна.</small>';
        return;
      }
      host.innerHTML = rows.map(n =>
        '<div class="line note-item">' +
          '<div class="note-body">' + esc(n.body) + '<span class="note-time">' + esc(formatUbDateTime(n.created_at)) + '</span></div>' +
          '<button type="button" class="alt btn-sm" data-del-note="' + esc(n.id) + '">Устгах</button>' +
        '</div>'
      ).join('');

      host.querySelectorAll('[data-del-note]').forEach(btn => {
        btn.onclick = async () => {
          btn.disabled = true;
          let delErr = null;
          if (hasLearnerToken()) {
            const delRes = await sb.rpc('learner_delete_note', { p_token: state.learnerToken, p_note_id: btn.dataset.delNote });
            if (delRes.error || !delRes.data || !delRes.data.ok) delErr = delRes.error || { message: 'Устгаж чадсангүй' };
          } else {
            ({ error: delErr } = await sb.from('training_notes').delete().eq('id', btn.dataset.delNote));
          }
          if (delErr) {
            toast('Тэмдэглэл устгахад алдаа гарлаа: ' + delErr.message, 'err');
            btn.disabled = false;
            return;
          }
          toast('Тэмдэглэл устгагдлаа', 'ok');
          loadNotes();
        };
      });
    }

    $('#noteForm', mainEl).onsubmit = async e => {
      e.preventDefault();
      const ta = $('#noteInput', mainEl);
      const errEl = $('#noteErr', mainEl);
      const btn = $('#btnSaveNote', mainEl);
      const body = ta.value.trim();
      errEl.textContent = '';
      if (!body) return;
      if (!hasLearnerToken() && (!state.authUser || !state.authUser.id)) {
        errEl.textContent = 'Тэмдэглэл хадгалахын тулд дахин нэвтэрнэ үү.';
        return;
      }
      setBtnBusy(btn, true, 'Хадгалж байна...');
      let error = null;
      if (hasLearnerToken()) {
        const addRes = await sb.rpc('learner_add_note', { p_token: state.learnerToken, p_system_id: sys.id, p_body: body });
        if (addRes.error || !addRes.data || !addRes.data.ok) error = addRes.error || { message: 'Тэмдэглэл хадгалж чадсангүй' };
      } else {
        ({ error } = await sb.from('training_notes').insert({
          user_id: state.authUser.id,
          system_id: sys.id,
          body
        }));
      }
      setBtnBusy(btn, false);
      if (error) {
        errEl.textContent = error.message;
        return;
      }
      ta.value = '';
      toast('Тэмдэглэл хадгалагдлаа', 'ok');
      loadNotes();
    };

    loadNotes();

    // ----- Q&A submit -----
    $('#qaForm', mainEl).onsubmit = async e => {
      e.preventDefault();
      const ta = $('#qaInput', mainEl);
      const btn = $('#btnAskQ', mainEl);
      const question = ta.value.trim();
      if (question.length < 3) {
        toast('Асуултаа дэлгэрэнгүй бичнэ үү', 'err');
        return;
      }
      setBtnBusy(btn, true, 'Илгээж байна...');
      try {
        if (hasLearnerToken() && !state.isAdmin) {
          const qRes = await sb.rpc('learner_submit_question', {
            p_token: state.learnerToken,
            p_system_id: sys.id,
            p_question: question
          });
          if (qRes.error) throw qRes.error;
          if (!qRes.data || !qRes.data.ok) throw new Error('Асуулт илгээхэд алдаа гарлаа');
        } else {
          const { error } = await sb.rpc('submit_training_question', {
            p_session_token: state.phoneSession && state.phoneSession.session_token ? state.phoneSession.session_token : null,
            p_system_id: sys.id,
            p_asker_name: state.phoneSession ? (state.phoneSession.name || '') : 'ТЦҮЗГ Админ',
            p_question: question
          });
          if (error) throw error;
        }
        ta.value = '';
        await loadPortalData(true);
        const fresh = state.questions.filter(q => q.system_id === sys.id);
        $('#qaList', mainEl).innerHTML = renderQuestionItems(fresh);
        toast('Асуулт амжилттай илгээгдлээ', 'ok');
      } catch (err) {
        toast(err.message || 'Асуулт илгээхэд алдаа гарлаа', 'err');
      } finally {
        setBtnBusy(btn, false);
      }
    };
  }

  function renderQuestionItems(items) {
    if (!items || !items.length) {
      return '<small>Энэ хичээл дээр одоогоор асуулт алга байна.</small>';
    }
    return items.map(q =>
      '<div class="qa-item">' +
        '<div class="qa-meta">' +
          '<span class="qa-author">' + esc(q.asker_name || 'Суралцагч') + '</span>' +
          '<small>' + esc(formatUbDateTime(q.created_at)) + '</small>' +
        '</div>' +
        '<p class="qa-text">' + esc(q.question) + '</p>' +
        (q.admin_reply
          ? '<div class="qa-reply">' +
              '<div class="qa-reply-head">ТЦҮЗГ-ын хариулт · ' + esc(formatUbDateTime(q.replied_at)) + '</div>' +
              '<p>' + esc(q.admin_reply) + '</p>' +
            '</div>'
          : '') +
      '</div>'
    ).join('');
  }

  // ---------- Admin Panel ----------
  function renderAdmin() {
    document.body.classList.remove('is-gate');
    const unanswered = state.questions.filter(q => !q.admin_reply).length;
    mainEl.innerHTML =
      '<div class="admin-head">' +
        '<div class="k">Админ</div>' +
        '<h1>Удирдлагын самбар</h1>' +
      '</div>' +
      '<div class="tabs admin-tabs">' +
        '<button type="button" id="admTabSys" class="' + (state.adminTab === 'systems' ? 'on' : '') + '">Сургалтууд (' + state.systems.length + ')</button>' +
        '<button type="button" id="admTabQ" class="' + (state.adminTab === 'questions' ? 'on' : '') + '">Асуулт, хариулт' + (unanswered ? ' (' + unanswered + ')' : '') + '</button>' +
        '<button type="button" id="admTabRep" class="' + (state.adminTab === 'report' ? 'on' : '') + '">Сургалтын тайлан</button>' +
      '</div>' +
      '<div id="adminTabHost"></div>';

    $('#admTabSys', mainEl).onclick = () => { state.adminTab = 'systems'; renderAdmin(); };
    $('#admTabQ', mainEl).onclick = () => { state.adminTab = 'questions'; renderAdmin(); };
    $('#admTabRep', mainEl).onclick = () => { state.adminTab = 'report'; renderAdmin(); };

    if (state.adminTab === 'systems') renderAdminSystems();
    else if (state.adminTab === 'questions') renderAdminQuestions();
    else renderAdminReport();
  }

  function renderAdminSystems() {
    const host = $('#adminTabHost', mainEl);
    let html =
      '<div class="line" style="margin-bottom:18px">' +
        '<p style="margin:0">Нийт <strong>' + state.systems.length + '</strong> хичээл бүртгэлтэй байна.</p>' +
        '<button type="button" id="btnAddSys">+ Шинэ хичээл нэмэх</button>' +
      '</div>';

    if (!state.systems.length) {
      html +=
        '<div class="box empty-box">' +
          '<div class="k">Хичээл байхгүй</div>' +
          '<h2>Шинэ видео хичээл нэмнэ үү</h2>' +
          '<p>YouTube холбоос, MP4 холбоос эсвэл компьютерээсээ видео файл шууд хуулж нэмэх боломжтой.</p>' +
          '<button type="button" id="btnAddSysEmpty">+ Шинэ хичээл нэмэх</button>' +
        '</div>';
    } else {
      html +=
        '<div class="scroll"><table>' +
          '<tr><th>Дараалал</th><th>Хичээлийн нэр</th><th>Ангилал</th><th>Хугацаа</th><th>Төлөв</th><th>Үйлдэл</th></tr>' +
          state.systems.map(s =>
            '<tr>' +
              '<td>' + esc(s.sort_order ?? 0) + '</td>' +
              '<td class="td-wrap"><strong>' + esc(s.title) + '</strong>' + (s.guide_pdf_url ? ' <span class="pdf-pill pdf-pill-sm">PDF</span>' : '') + '<br><small>' + esc(s.slug) + '</small></td>' +
              '<td><span class="cat-badge">' + esc(s.category || 'Ерөнхий') + '</span></td>' +
              '<td>' + esc(s.duration || '—') + '</td>' +
              '<td>' + (s.is_active !== false ? '<span class="badge-done">Идэвхтэй</span>' : '<span class="badge-pending">Нуусан</span>') + '</td>' +
              '<td><div class="row-actions">' +
                '<button type="button" class="alt btn-sm" data-view-sys="' + esc(s.slug) + '">Үзэх</button>' +
                '<button type="button" class="alt btn-sm" data-edit-sys="' + esc(s.id) + '">Засах</button>' +
                '<button type="button" class="btn-danger btn-sm" data-del-sys="' + esc(s.id) + '">Устгах</button>' +
              '</div></td>' +
            '</tr>'
          ).join('') +
        '</table></div>';
    }

    host.innerHTML = html;

    $('#btnAddSys', host).onclick = () => openSystemModal(null);
    const emptyBtn = $('#btnAddSysEmpty', host);
    if (emptyBtn) emptyBtn.onclick = () => openSystemModal(null);

    host.querySelectorAll('[data-view-sys]').forEach(b => {
      b.onclick = () => { location.hash = '#/system/' + encodeURIComponent(b.dataset.viewSys); };
    });
    host.querySelectorAll('[data-edit-sys]').forEach(b => {
      b.onclick = () => {
        const sys = state.systems.find(x => x.id === b.dataset.editSys);
        if (sys) openSystemModal(sys);
      };
    });
    host.querySelectorAll('[data-del-sys]').forEach(b => {
      b.onclick = async () => {
        const sys = state.systems.find(x => x.id === b.dataset.delSys);
        if (!sys) return;
        if (!confirm('«' + sys.title + '» хичээлийг устгах уу?')) return;
        const { error } = await sb.from('training_systems').delete().eq('id', sys.id);
        if (error) { toast(error.message, 'err'); return; }
        await loadPortalData(true);
        toast('Хичээл устгагдлаа', 'ok');
        renderAdmin();
      };
    });
  }

  function renderAdminQuestions() {
    const host = $('#adminTabHost', mainEl);
    const filtered = state.questions.filter(q => {
      if (state.adminQFilter === 'unanswered' && q.admin_reply) return false;
      if (state.adminQFilter === 'answered' && !q.admin_reply) return false;
      if (state.adminQSystem !== 'all' && q.system_id !== state.adminQSystem) return false;
      return true;
    });

    const sysMap = Object.fromEntries(state.systems.map(s => [s.id, s.title]));

    host.innerHTML =
      '<div class="line" style="margin-bottom:18px">' +
        '<div class="filter-pills" style="margin:0">' +
          [['all', 'Бүгд'], ['unanswered', 'Хариулаагүй'], ['answered', 'Хариулсан']].map(([k, lbl]) =>
            '<button type="button" class="pill-btn ' + (state.adminQFilter === k ? 'on' : '') + '" data-qf="' + k + '">' + lbl + '</button>'
          ).join('') +
        '</div>' +
        '<select id="admQSys" aria-label="Хичээлээр шүүх">' +
          '<option value="all">Бүх хичээл</option>' +
          state.systems.map(s =>
            '<option value="' + esc(s.id) + '"' + (state.adminQSystem === s.id ? ' selected' : '') + '>' + esc(s.title) + '</option>'
          ).join('') +
        '</select>' +
      '</div>' +
      (filtered.length
        ? filtered.map(q =>
            '<div class="box admin-q-card">' +
              '<div class="qa-meta">' +
                '<div><strong>' + esc(q.asker_name || 'Суралцагч') + '</strong> · <small>' + esc(sysMap[q.system_id] || 'Хичээл') + '</small></div>' +
                '<div class="row-actions">' +
                  '<small>' + esc(formatUbDateTime(q.created_at)) + '</small>' +
                  (q.admin_reply ? '<span class="badge-done">Хариулсан</span>' : '<span class="badge-pending">Хүлээгдэж буй</span>') +
                  '<button type="button" class="btn-danger btn-sm" data-delq="' + esc(q.id) + '">Устгах</button>' +
                '</div>' +
              '</div>' +
              '<p class="qa-text">' + esc(q.question) + '</p>' +
              '<div class="admin-q-reply-form">' +
                '<textarea data-reply-for="' + esc(q.id) + '" placeholder="Албан ёсны хариултаа бичнэ үү…">' + esc(q.admin_reply || '') + '</textarea>' +
                '<button type="button" data-save-reply="' + esc(q.id) + '">Хариулт хадгалах</button>' +
              '</div>' +
            '</div>'
          ).join('')
        : '<div class="box empty-box"><div class="k">Асуулт, хариулт</div><h2>Асуулт олдсонгүй</h2><p>Энэ шүүлтүүрт тохирох асуулт одоогоор алга байна.</p></div>');

    host.querySelectorAll('[data-qf]').forEach(btn => {
      btn.onclick = () => { state.adminQFilter = btn.dataset.qf; renderAdminQuestions(); };
    });
    const sel = $('#admQSys', host);
    if (sel) sel.onchange = () => { state.adminQSystem = sel.value; renderAdminQuestions(); };

    host.querySelectorAll('[data-save-reply]').forEach(btn => {
      btn.onclick = async () => {
        const qid = btn.dataset.saveReply;
        const ta = host.querySelector('[data-reply-for="' + qid + '"]');
        const reply = (ta ? ta.value : '').trim();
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
        toast('Хариулт хадгалагдлаа', 'ok');
        renderAdmin();
      };
    });

    host.querySelectorAll('[data-delq]').forEach(btn => {
      btn.onclick = async () => {
        if (!confirm('Энэ асуултыг устгах уу?')) return;
        const { error } = await sb.from('training_questions').delete().eq('id', btn.dataset.delq);
        if (error) { toast(error.message, 'err'); return; }
        await loadPortalData(true);
        toast('Асуулт устгагдлаа', 'ok');
        renderAdmin();
      };
    });
  }

  // ---------- Admin Training Report + CSV ----------
  function renderAdminReport() {
    const host = $('#adminTabHost', mainEl);
    const myVersion = state.routeVersion;

    host.innerHTML =
      '<div class="report-presets">' +
        [['7d', 'Сүүлийн 7 хоног'], ['30d', 'Сүүлийн 30 хоног'], ['all', 'Бүх хугацаа']].map(([k, lbl]) =>
          '<button type="button" class="pill-btn ' + (state.reportPreset === k ? 'on' : '') + '" data-preset="' + k + '">' + lbl + '</button>'
        ).join('') +
      '</div>' +
      '<div class="report-controls">' +
        '<label>Эхлэх огноо<input type="date" id="repFrom" value="' + esc(state.reportFrom) + '"></label>' +
        '<label>Дуусах огноо<input type="date" id="repUntil" value="' + esc(state.reportUntil) + '"></label>' +
        '<button type="button" id="btnRepFilter">Шүүх</button>' +
        '<button type="button" class="alt" id="btnRepCsv" disabled>CSV татах</button>' +
      '</div>' +
      '<small>Улаанбаатарын цагаар (UTC+8) тооцно. Бүртгэлийн тоог сонгосон хугацааны эцсээр харуулна.</small>' +
      '<div id="repResult" style="margin-top:18px"><small>Тайлан бэлтгэж байна…</small></div>';

    const fromEl = $('#repFrom', host);
    const untilEl = $('#repUntil', host);
    const csvBtn = $('#btnRepCsv', host);
    const resultEl = $('#repResult', host);

    host.querySelectorAll('[data-preset]').forEach(btn => {
      btn.onclick = () => {
        const p = btn.dataset.preset;
        state.reportPreset = p;
        if (p === '7d') { state.reportFrom = ubDateStr(-6); state.reportUntil = ubDateStr(0); }
        else if (p === '30d') { state.reportFrom = ubDateStr(-29); state.reportUntil = ubDateStr(0); }
        else { state.reportFrom = ''; state.reportUntil = ''; }
        fromEl.value = state.reportFrom;
        untilEl.value = state.reportUntil;
        host.querySelectorAll('[data-preset]').forEach(b => b.classList.toggle('on', b === btn));
        loadReport();
      };
    });

    const loadReport = async () => {
      const fromDay = fromEl.value || '';
      const untilDay = untilEl.value || '';
      state.reportFrom = fromDay;
      state.reportUntil = untilDay;
      if (fromDay && untilDay && fromDay > untilDay) {
        resultEl.innerHTML = '<div class="msg-err">Огнооны дарааллыг шалгана уу (эхлэх огноо дуусах огнооноос өмнө байх ёстой).</div>';
        csvBtn.disabled = true;
        return;
      }

      csvBtn.disabled = true;
      resultEl.innerHTML = '<small>Тайлан бэлтгэж байна…</small>';

      try {
        const dailyQuery = sb.from('training_daily_watch').select('user_id, system_id, watch_day, spent_ms');
        if (fromDay) dailyQuery.gte('watch_day', fromDay);
        if (untilDay) dailyQuery.lte('watch_day', untilDay);

        const [learnersRes, actRes, dailyRes] = await Promise.all([
          sb.from('training_learners').select('*').order('created_at', { ascending: false }),
          sb.from('training_activity').select('*'),
          dailyQuery
        ]);

        if (myVersion !== state.routeVersion || !resultEl.isConnected) return;
        if (learnersRes.error) throw learnersRes.error;
        if (actRes.error) throw actRes.error;
        if (dailyRes.error) throw dailyRes.error;

        const learners = learnersRes.data || [];
        const activities = actRes.data || [];
        const dailies = dailyRes.data || [];
        const sysMap = Object.fromEntries(state.systems.map(s => [s.id, s.title]));

        const rangeSpent = new Map();
        for (const d of dailies) {
          const key = d.user_id + '|' + d.system_id;
          rangeSpent.set(key, (rangeSpent.get(key) || 0) + (Number(d.spent_ms) || 0));
        }

        const fromUtcMs = fromDay ? (Date.parse(fromDay + 'T00:00:00Z') - 8 * 3600 * 1000) : 0;
        const untilUtcMs = untilDay ? (Date.parse(untilDay + 'T23:59:59.999Z') - 8 * 3600 * 1000) : Number.MAX_SAFE_INTEGER;

        const eligibleLearners = learners.filter(l => {
          const c = l.created_at ? Date.parse(l.created_at) : 0;
          return c <= untilUtcMs;
        });

        const newLearnersCount = eligibleLearners.filter(l => {
          const c = l.created_at ? Date.parse(l.created_at) : 0;
          return c >= fromUtcMs && c <= untilUtcMs;
        }).length;

        const actByUser = new Map();
        for (const a of activities) {
          if (!actByUser.has(a.user_id)) actByUser.set(a.user_id, []);
          actByUser.get(a.user_id).push(a);
        }

        const rows = [];
        for (const l of eligibleLearners) {
          const uActs = actByUser.get(l.user_id) || [];
          if (!uActs.length) {
            rows.push({
              user_id: l.user_id,
              name: l.full_name || '—',
              phone: l.phone || '—',
              email: l.email || '—',
              created_at: l.created_at,
              last_login_at: l.last_login_at,
              system_id: null,
              lesson: '—',
              spent_ms: 0,
              watched_pct: 0,
              updated_at: null,
              completed_at: null
            });
          } else {
            for (const a of uActs) {
              const key = l.user_id + '|' + a.system_id;
              const spent = (fromDay || untilDay) ? (rangeSpent.get(key) || 0) : (Number(a.spent_ms) || 0);
              rows.push({
                user_id: l.user_id,
                name: l.full_name || '—',
                phone: l.phone || '—',
                email: l.email || '—',
                created_at: l.created_at,
                last_login_at: l.last_login_at,
                system_id: a.system_id,
                lesson: sysMap[a.system_id] || 'Устсан хичээл',
                spent_ms: spent,
                watched_pct: Number(a.watched_pct) || 0,
                updated_at: a.updated_at,
                completed_at: a.completed_at
              });
            }
          }
        }

        const watchedUsers = new Set(rows.filter(r => r.spent_ms > 0).map(r => r.user_id)).size;
        const totalSpent = rows.reduce((s, r) => s + (r.spent_ms || 0), 0);
        const watchedLessonTypes = new Set(rows.filter(r => r.spent_ms > 0 && r.system_id).map(r => r.system_id)).size;
        const completedCount = rows.filter(r => {
          if (!r.completed_at) return false;
          const t = Date.parse(r.completed_at);
          return t >= fromUtcMs && t <= untilUtcMs;
        }).length;

        const kpis = [
          ['Нийт бүртгэл', eligibleLearners.length],
          ['Шинэ бүртгэл', newLearnersCount],
          ['Хичээл үзсэн хүн', watchedUsers],
          ['Нийт үзсэн хугацаа', formatDurationMs(totalSpent)],
          ['Үзсэн хичээлийн төрөл', watchedLessonTypes],
          ['Дуусгасан хичээл', completedCount]
        ];

        const headers = ['Нэр', 'Утас', 'Имэйл', 'Бүртгүүлсэн', 'Сүүлд нэвтэрсэн', 'Хичээл', 'Үзсэн хугацаа', 'Хувь', 'Сүүлд үзсэн', 'Дуусгасан огноо'];
        const csvTable = [
          headers,
          ...rows.map(r => [
            r.name,
            r.phone,
            r.email,
            formatUbDateTime(r.created_at),
            formatUbDateTime(r.last_login_at),
            r.lesson,
            formatDurationMs(r.spent_ms),
            r.system_id ? (r.watched_pct + '%') : '—',
            formatUbDateTime(r.updated_at),
            formatUbDateTime(r.completed_at)
          ])
        ];

        resultEl.innerHTML =
          '<div class="kpi-grid">' +
            kpis.map(([k, v]) => '<div class="box"><small>' + esc(k) + '</small><h2>' + esc(v) + '</h2></div>').join('') +
          '</div>' +
          (rows.length
            ? '<div class="scroll"><table>' +
                '<tr>' + headers.map(h => '<th>' + esc(h) + '</th>').join('') + '</tr>' +
                rows.map(r =>
                  '<tr>' +
                    '<td><strong>' + esc(r.name) + '</strong></td>' +
                    '<td>' + esc(r.phone) + '</td>' +
                    '<td>' + esc(r.email) + '</td>' +
                    '<td>' + esc(formatUbDateTime(r.created_at)) + '</td>' +
                    '<td>' + esc(formatUbDateTime(r.last_login_at)) + '</td>' +
                    '<td>' + esc(r.lesson) + '</td>' +
                    '<td>' + esc(formatDurationMs(r.spent_ms)) + '</td>' +
                    '<td>' + (r.system_id ? esc(r.watched_pct + '%') : '—') + '</td>' +
                    '<td>' + esc(formatUbDateTime(r.updated_at)) + '</td>' +
                    '<td>' + esc(formatUbDateTime(r.completed_at)) + '</td>' +
                  '</tr>'
                ).join('') +
              '</table></div>'
            : '<div class="box empty-box"><div class="k">Тайлан</div><h2>Одоогоор бүртгэл алга байна</h2><p>Суралцагчид нэвтэрч хичээл үзэж эхлэхэд дэлгэрэнгүй тайлан энд харагдана.</p></div>');

        csvBtn.disabled = false;
        csvBtn.onclick = () => {
          const csvBody = '\ufeff' + csvTable.map(row =>
            row.map(cell => '"' + String(cell ?? '').replace(/^[=+@-]/, "'$&").replaceAll('"', '""') + '"').join(',')
          ).join('\r\n');
          const blob = new Blob([csvBody], { type: 'text/csv;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.download = 'surgalt-tailan-' + ubDateStr(0) + '.csv';
          a.href = url;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 2000);
          toast('CSV тайлан татагдлаа', 'ok');
        };
      } catch (e) {
        resultEl.innerHTML = '<div class="msg-err">' + esc(e.message || 'Тайлан ачаалахад алдаа гарлаа') + '</div>';
      }
    };

    $('#btnRepFilter', host).onclick = async () => {
      const btn = $('#btnRepFilter', host);
      state.reportPreset = 'custom';
      host.querySelectorAll('[data-preset]').forEach(b => b.classList.remove('on'));
      setBtnBusy(btn, true, 'Шүүж байна...');
      setTopLoading(true);
      try { await loadReport(); }
      finally { setBtnBusy(btn, false); setTopLoading(false); }
    };
    loadReport();
  }

  // ---------- Modals ----------
  let modalCleanup = null;

  function openModal(html, onClose) {
    modalCleanup = onClose || null;
    modalRoot.innerHTML = html;
    modalRoot.hidden = false;
    document.body.style.overflow = 'hidden';
    modalRoot.onclick = e => {
      if (e.target === modalRoot || e.target.closest('[data-close]')) closeModal();
    };
  }

  function closeModal() {
    if (modalCleanup) {
      const fn = modalCleanup;
      modalCleanup = null;
      try { fn(); } catch (_) {}
    }
    modalRoot.hidden = true;
    modalRoot.innerHTML = '';
    document.body.style.overflow = '';
  }

  function openAdminLoginModal() {
    openModal(
      '<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="admModTitle">' +
        '<div class="modal-head">' +
          '<h2 id="admModTitle">Админ нэвтрэх</h2>' +
          '<button type="button" class="modal-close" data-close aria-label="Хаах">×</button>' +
        '</div>' +
        '<form id="admLoginForm">' +
          '<label class="field-label">Нэвтрэх нэр эсвэл имэйл' +
            '<input id="admEmail" type="text" autocomplete="username" placeholder="Жишээ: team" required>' +
          '</label>' +
          '<label class="field-label">Нууц үг' +
            '<input id="admPass" type="password" autocomplete="current-password" required>' +
          '</label>' +
          '<div id="admLoginErr" class="msg-err" role="alert"></div>' +
          '<div class="modal-actions">' +
            '<button type="button" class="alt" data-close>Болих</button>' +
            '<button type="submit" id="btnAdmSubmit">Нэвтрэх</button>' +
          '</div>' +
        '</form>' +
      '</div>'
    );

    const emailEl = $('#admEmail', modalRoot);
    if (emailEl) emailEl.focus();

    $('#admLoginForm', modalRoot).onsubmit = async e => {
      e.preventDefault();
      const rawUser = $('#admEmail', modalRoot).value.trim();
      const password = $('#admPass', modalRoot).value;
      const errEl = $('#admLoginErr', modalRoot);
      const btn = $('#btnAdmSubmit', modalRoot);
      errEl.textContent = '';

      const domain = CFG.loginDomain || 'file-portal.local';
      const email = rawUser.includes('@') ? rawUser : (rawUser + '@' + domain);
      setBtnBusy(btn, true, 'Шалгаж байна...');

      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error || !data || !data.user) {
        errEl.textContent = 'Нэвтрэх нэр эсвэл нууц үг буруу байна.';
        setBtnBusy(btn, false);
        return;
      }
      if (!isStaffUser(data.user)) {
        await sb.auth.signOut();
        errEl.textContent = 'Энэ бүртгэл админ эрхгүй байна.';
        setBtnBusy(btn, false);
        return;
      }

      state.authUser = data.user;
      state.adminUser = data.user;
      state.isAdmin = true;
      await loadPortalData(true);
      closeModal();
      toast('Админ эрхээр амжилттай нэвтэрлээ', 'ok');
      location.hash = '#/admin';
      renderRoute();
    };
  }

  function openSystemModal(existing) {
    const isEdit = Boolean(existing);
    const stepsText = existing && Array.isArray(existing.steps) ? existing.steps.join('\n') : '';
    const initialUrl = existing ? (existing.video_url || '') : '';
    const startUpload = isStoredVideoUrl(initialUrl);

    const vidUI = {
      mode: startUpload ? 'upload' : 'url',
      uploading: false,
      sessionUploads: []
    };

    const cleanupOrphans = async (savedVideoUrl, savedPdfUrl) => {
      const keep = [savedVideoUrl, savedPdfUrl].filter(Boolean);
      const unused = vidUI.sessionUploads.filter(p => !keep.some(u => u.endsWith('/' + p) || u.includes('/' + p)));
      if (!unused.length) return;
      try { await sb.storage.from(VIDEO_BUCKET).remove(unused); } catch (_) {}
    };

    openModal(
      '<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="sysModTitle">' +
        '<div class="modal-head">' +
          '<h2 id="sysModTitle">' + (isEdit ? 'Хичээл засах' : 'Шинэ хичээл нэмэх') + '</h2>' +
          '<button type="button" class="modal-close" data-close aria-label="Хаах">×</button>' +
        '</div>' +
        '<form id="sysForm">' +
          '<label class="field-label">Хичээлийн нэр <span class="req">*</span>' +
            '<input id="sysTitle" type="text" required value="' + esc(existing ? existing.title : '') + '" placeholder="Жнь: E-Mongolia — Лавлагаа авах">' +
          '</label>' +
          '<div class="form-grid-2">' +
            '<label class="field-label">Ангилал' +
              '<input id="sysCat" type="text" list="sysCatList" value="' + esc(existing ? (existing.category || 'Ерөнхий') : 'Ерөнхий') + '" placeholder="Жнь: E-Mongolia">' +
              '<datalist id="sysCatList">' +
                Array.from(new Set([...CATEGORY_PRESETS, ...state.systems.map(x => x.category).filter(Boolean)])).map(c =>
                  '<option value="' + esc(c) + '"></option>'
                ).join('') +
              '</datalist>' +
            '</label>' +
            '<label class="field-label">Хугацаа' +
              '<input id="sysDur" type="text" value="' + esc(existing ? (existing.duration || '') : '') + '" placeholder="Жнь: 03:45">' +
            '</label>' +
          '</div>' +
          '<div class="form-grid-2">' +
            '<label class="field-label">Дараалал' +
              '<input id="sysOrder" type="number" value="' + esc(existing ? (existing.sort_order ?? 0) : (state.systems.length + 1)) + '">' +
            '</label>' +
            '<label class="field-label">Төлөв' +
              '<select id="sysActive">' +
                '<option value="true"' + (!existing || existing.is_active !== false ? ' selected' : '') + '>Идэвхтэй</option>' +
                '<option value="false"' + (existing && existing.is_active === false ? ' selected' : '') + '>Нуусан</option>' +
              '</select>' +
            '</label>' +
          '</div>' +
          '<label class="field-label">Товч тайлбар' +
            '<textarea id="sysDesc" rows="2" placeholder="Энэ видео хичээлээр юу сурах вэ?">' + esc(existing ? (existing.description || '') : '') + '</textarea>' +
          '</label>' +
          '<label class="field-label">Алхам бүрээр (мөр бүрт нэг алхам)' +
            '<textarea id="sysSteps" rows="3" placeholder="1-р алхам&#10;2-р алхам">' + esc(stepsText) + '</textarea>' +
          '</label>' +
          '<div style="margin:16px 0">' +
            '<strong style="display:block;font-size:14px;margin-bottom:8px">Видео эх сурвалж</strong>' +
            '<div class="tabs vid-mode-tabs">' +
              '<button type="button" id="vidTabUrl" class="' + (vidUI.mode === 'url' ? 'on' : '') + '">Холбоос (YouTube / MP4)</button>' +
              '<button type="button" id="vidTabUpload" class="' + (vidUI.mode === 'upload' ? 'on' : '') + '">Файл хуулах (50 MB хүртэл)</button>' +
            '</div>' +
            '<div id="vidUrlPane" ' + (vidUI.mode === 'url' ? '' : 'hidden') + '>' +
              '<input id="sysVideoUrl" type="url" placeholder="https://youtu.be/... эсвэл https://.../video.mp4" value="' + esc(initialUrl) + '" style="width:100%">' +
            '</div>' +
            '<div id="vidUploadPane" ' + (vidUI.mode === 'upload' ? '' : 'hidden') + '>' +
              '<input id="vidFileInput" type="file" accept="video/mp4,video/webm,video/quicktime,.mp4,.m4v,.webm,.mov" hidden>' +
              '<div class="vid-drop" id="vidDrop" tabindex="0" role="button">' +
                '<strong>Видео файл сонгох эсвэл энд чирж тавих</strong>' +
                '<p>MP4, WebM, MOV · дээд хэмжээ 50 MB</p>' +
              '</div>' +
              '<div id="vidStatus" class="vid-status" hidden></div>' +
              '<div id="vidPreview" class="vid-preview" hidden></div>' +
            '</div>' +
            '<div id="vidErr" class="msg-err" role="alert"></div>' +
          '</div>' +
          '<div class="pdf-admin-box">' +
            '<strong style="display:block;font-size:14px;margin-bottom:8px">PDF гарын авлага (сонголтоор)</strong>' +
            '<input id="pdfFileInput" type="file" accept="application/pdf,.pdf" hidden>' +
            '<div class="pdf-admin-row">' +
              '<button type="button" class="alt btn-sm" id="btnUploadPdf">PDF файл хуулах (25 MB хүртэл)</button>' +
              '<button type="button" class="btn-danger btn-sm" id="btnClearPdf"' + (existing && existing.guide_pdf_url ? '' : ' hidden') + '>Устгах</button>' +
            '</div>' +
            '<div id="pdfStatus" class="vid-status" hidden></div>' +
            '<div id="pdfAttached" class="pdf-attached"' + (existing && existing.guide_pdf_url ? '' : ' hidden') + '>' +
              '<span>Хавсаргасан: <strong id="pdfAttachedName">' + esc(existing ? (existing.guide_pdf_name || (existing.guide_pdf_url ? extractFilenameFromUrl(existing.guide_pdf_url) : '')) : '') + '</strong></span>' +
            '</div>' +
            '<div class="form-grid-2" style="margin-top:10px">' +
              '<label class="field-label" style="margin:0">PDF холбоос (эсвэл шууд хуулна)' +
                '<input id="sysPdfUrl" type="url" value="' + esc(existing ? (existing.guide_pdf_url || '') : '') + '" placeholder="https://.../guide.pdf">' +
              '</label>' +
              '<label class="field-label" style="margin:0">Файлын харагдах нэр' +
                '<input id="sysPdfName" type="text" value="' + esc(existing ? (existing.guide_pdf_name || '') : '') + '" placeholder="Жнь: E-Mongolia заавар.pdf">' +
              '</label>' +
            '</div>' +
            '<div id="pdfErr" class="msg-err" role="alert"></div>' +
          '</div>' +
          '<div class="modal-actions">' +
            '<button type="button" class="alt" data-close>Болих</button>' +
            '<button type="submit" id="btnSysSave">' + (isEdit ? 'Хадгалах' : 'Нэмэх') + '</button>' +
          '</div>' +
        '</form>' +
      '</div>',
      () => cleanupOrphans('')
    );

    const urlPane = $('#vidUrlPane', modalRoot);
    const upPane = $('#vidUploadPane', modalRoot);
    const tabUrl = $('#vidTabUrl', modalRoot);
    const tabUp = $('#vidTabUpload', modalRoot);
    const urlInput = $('#sysVideoUrl', modalRoot);
    const fileInput = $('#vidFileInput', modalRoot);
    const drop = $('#vidDrop', modalRoot);
    const statusEl = $('#vidStatus', modalRoot);
    const prevEl = $('#vidPreview', modalRoot);
    const errEl = $('#vidErr', modalRoot);
    const saveBtn = $('#btnSysSave', modalRoot);

    const showPreview = (url, label) => {
      prevEl.hidden = false;
      prevEl.innerHTML =
        '<div class="line"><small><strong>' + esc(label) + '</strong></small>' +
        '<button type="button" class="alt btn-sm" id="btnClearVid">Өөр файл сонгох</button></div>' +
        '<video controls playsinline preload="metadata" src="' + esc(url) + '"></video>';
      $('#btnClearVid', prevEl).onclick = () => {
        prevEl.hidden = true;
        prevEl.innerHTML = '';
        urlInput.value = isEdit ? initialUrl : '';
      };
    };

    if (startUpload && initialUrl) {
      showPreview(initialUrl, 'Одоо хадгалагдсан видео');
    }

    const setMode = mode => {
      vidUI.mode = mode;
      tabUrl.classList.toggle('on', mode === 'url');
      tabUp.classList.toggle('on', mode === 'upload');
      urlPane.hidden = mode !== 'url';
      upPane.hidden = mode !== 'upload';
      errEl.textContent = '';
    };
    tabUrl.onclick = () => setMode('url');
    tabUp.onclick = () => setMode('upload');

    const handleFile = async file => {
      if (!file || vidUI.uploading) return;
      errEl.textContent = '';
      const ext = fileExt(file.name);
      const mimeOk = ['video/mp4', 'video/webm', 'video/quicktime', 'video/x-m4v'].includes(file.type);
      if (!VIDEO_EXT_MIME[ext]) {
        errEl.textContent = 'Зөвхөн MP4, WebM, MOV форматтай видео файл хуулах боломжтой.';
        return;
      }
      if (file.size > VIDEO_MAX_BYTES) {
        errEl.textContent = 'Файлын хэмжээ ' + formatBytes(file.size) + ' байна. 50 MB-аас их видеог YouTube-д байршуулаад холбоосыг нь оруулна уу.';
        return;
      }
      const contentType = mimeOk ? file.type : VIDEO_EXT_MIME[ext];
      const path = 'systems/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '-' + safeVideoName(file.name);

      vidUI.uploading = true;
      saveBtn.disabled = true;
      drop.classList.add('is-busy');
      statusEl.hidden = false;
      statusEl.innerHTML = '<span class="vid-spin"></span><span>Хуулж байна… ' + esc(file.name) + ' (' + formatBytes(file.size) + ')</span>';

      const { error } = await sb.storage.from(VIDEO_BUCKET).upload(path, file, {
        cacheControl: '3600',
        upsert: false,
        contentType
      });

      vidUI.uploading = false;
      saveBtn.disabled = false;
      drop.classList.remove('is-busy');
      statusEl.hidden = true;

      if (!$('#sysForm', modalRoot)) {
        if (!error) sb.storage.from(VIDEO_BUCKET).remove([path]).catch(() => {});
        return;
      }
      if (error) {
        errEl.textContent = 'Видео хуулахад алдаа гарлаа: ' + error.message;
        return;
      }
      const { data: pub } = sb.storage.from(VIDEO_BUCKET).getPublicUrl(path);
      const publicUrl = pub && pub.publicUrl ? pub.publicUrl : '';
      vidUI.sessionUploads.push(path);
      urlInput.value = publicUrl;
      showPreview(publicUrl, 'Амжилттай хуулагдлаа · ' + file.name);
      toast('Видео амжилттай хуулагдлаа', 'ok');
    };

    drop.onclick = () => fileInput.click();
    drop.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); } };
    drop.ondragover = e => { e.preventDefault(); drop.classList.add('is-over'); };
    drop.ondragleave = () => drop.classList.remove('is-over');
    drop.ondrop = e => {
      e.preventDefault();
      drop.classList.remove('is-over');
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) handleFile(f);
    };
    fileInput.onchange = () => {
      const f = fileInput.files && fileInput.files[0];
      if (f) handleFile(f);
      fileInput.value = '';
    };

    // PDF Guide upload wiring
    const pdfFileInput = $('#pdfFileInput', modalRoot);
    const btnUploadPdf = $('#btnUploadPdf', modalRoot);
    const btnClearPdf = $('#btnClearPdf', modalRoot);
    const pdfStatus = $('#pdfStatus', modalRoot);
    const pdfAttached = $('#pdfAttached', modalRoot);
    const pdfAttachedName = $('#pdfAttachedName', modalRoot);
    const pdfUrlInput = $('#sysPdfUrl', modalRoot);
    const pdfNameInput = $('#sysPdfName', modalRoot);
    const pdfErrEl = $('#pdfErr', modalRoot);

    const syncPdfUi = () => {
      const u = pdfUrlInput.value.trim();
      const n = pdfNameInput.value.trim() || (u ? extractFilenameFromUrl(u) : '');
      btnClearPdf.hidden = !u;
      pdfAttached.hidden = !u;
      if (pdfAttachedName) pdfAttachedName.textContent = n;
    };

    pdfUrlInput.addEventListener('input', syncPdfUi);
    pdfNameInput.addEventListener('input', syncPdfUi);
    btnUploadPdf.onclick = () => pdfFileInput.click();
    btnClearPdf.onclick = () => {
      pdfUrlInput.value = '';
      pdfNameInput.value = '';
      pdfErrEl.textContent = '';
      syncPdfUi();
    };

    pdfFileInput.onchange = async () => {
      const f = pdfFileInput.files && pdfFileInput.files[0];
      pdfFileInput.value = '';
      if (!f || vidUI.uploading) return;
      pdfErrEl.textContent = '';
      const ext = fileExt(f.name);
      if (ext !== 'pdf' && f.type !== 'application/pdf') {
        pdfErrEl.textContent = 'Зөвхөн .pdf форматтай файл хуулах боломжтой.';
        return;
      }
      if (f.size > PDF_MAX_BYTES) {
        pdfErrEl.textContent = 'PDF файлын хэмжээ ' + formatBytes(f.size) + ' байна. 25 MB хүртэлх файл хуулна уу.';
        return;
      }
      const path = 'guides/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '-' + safeVideoName(f.name).replace(/\.[^.]+$/, '') + '.pdf';
      vidUI.uploading = true;
      saveBtn.disabled = true;
      btnUploadPdf.disabled = true;
      pdfStatus.hidden = false;
      pdfStatus.innerHTML = '<span class="vid-spin"></span><span>PDF хуулж байна… ' + esc(f.name) + ' (' + formatBytes(f.size) + ')</span>';

      const { error } = await sb.storage.from(VIDEO_BUCKET).upload(path, f, {
        cacheControl: '3600',
        upsert: false,
        contentType: 'application/pdf'
      });

      vidUI.uploading = false;
      saveBtn.disabled = false;
      btnUploadPdf.disabled = false;
      pdfStatus.hidden = true;

      if (!$('#sysForm', modalRoot)) {
        if (!error) sb.storage.from(VIDEO_BUCKET).remove([path]).catch(() => {});
        return;
      }
      if (error) {
        pdfErrEl.textContent = 'PDF хуулахад алдаа гарлаа: ' + error.message;
        return;
      }
      const { data: pub } = sb.storage.from(VIDEO_BUCKET).getPublicUrl(path);
      const publicUrl = pub && pub.publicUrl ? pub.publicUrl : '';
      vidUI.sessionUploads.push(path);
      pdfUrlInput.value = publicUrl;
      pdfNameInput.value = f.name;
      syncPdfUi();
      toast('PDF гарын авлага амжилттай хуулагдлаа', 'ok');
    };

    $('#sysForm', modalRoot).onsubmit = async e => {
      e.preventDefault();
      if (vidUI.uploading) { toast('Файл хуулж дуустал түр хүлээнэ үү', 'err'); return; }
      const title = $('#sysTitle', modalRoot).value.trim();
      if (!title) return;
      const steps = $('#sysSteps', modalRoot).value.split('\n').map(s => s.trim()).filter(Boolean);
      const videoUrl = urlInput.value.trim();
      const pdfUrl = pdfUrlInput.value.trim();
      const pdfName = pdfNameInput.value.trim() || (pdfUrl ? extractFilenameFromUrl(pdfUrl) : '');
      const catVal = ($('#sysCat', modalRoot).value || '').trim() || 'Ерөнхий';

      const payload = {
        title,
        slug: isEdit ? existing.slug : slugify(title),
        category: catVal,
        duration: $('#sysDur', modalRoot).value.trim() || 'Видео',
        sort_order: Number($('#sysOrder', modalRoot).value) || 0,
        is_active: $('#sysActive', modalRoot).value === 'true',
        description: $('#sysDesc', modalRoot).value.trim(),
        steps,
        video_url: videoUrl,
        guide_pdf_url: pdfUrl || null,
        guide_pdf_name: pdfUrl ? pdfName : null,
        icon: isEdit ? (existing.icon || 'globe') : 'globe',
        updated_at: new Date().toISOString()
      };

      setBtnBusy(saveBtn, true, 'Хадгалж байна...');
      let err;
      if (isEdit) {
        ({ error: err } = await sb.from('training_systems').update(payload).eq('id', existing.id));
      } else {
        ({ error: err } = await sb.from('training_systems').insert(payload));
      }
      if (err) {
        errEl.textContent = err.message;
        setBtnBusy(saveBtn, false);
        return;
      }

      await cleanupOrphans(videoUrl, pdfUrl);
      modalCleanup = null;
      await loadPortalData(true);
      closeModal();
      toast(isEdit ? 'Хичээл шинэчлэгдлээ' : 'Шинэ хичээл нэмэгдлээ', 'ok');
      renderAdmin();
    };
  }

  // ---------- Init ----------
  async function init() {
    const yearEl = $('#year');
    if (yearEl) yearEl.textContent = String(new Date().getFullYear());

    window.addEventListener('hashchange', renderRoute);
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && !modalRoot.hidden) closeModal();
    });

    sb.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' && session && session.user) {
        completeEmailLogin(session.user);
      }
    });

    mainEl.innerHTML = bootLoaderHtml();
    setTopLoading(true);
    try {
      await syncAuthSession();
      await renderRoute();
    } finally {
      setTopLoading(false);
    }
  }

  init();
})();
