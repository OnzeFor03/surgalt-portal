(() => {
  'use strict';

  const CFG = window.SITE_CONFIG || {};
  const SMS = window.SMS_CONFIG || { mode: 'email', provider: 'supabase', resendSeconds: 60 };
  const STORAGE_KEY = 'ttsuzg_training_session_v1';
  const PENDING_KEY = 'ttsuzg_pending_profile_v1';
  const LEARNER_TOKEN_KEY = 'ttsuzg_learner_token_v1';
  const RESUME_KEY_PREFIX = 'ttsuzg_resume_v1_';
  const STEPS_KEY_PREFIX = 'ttsuzg_steps_v1_';
  let svgUid = 0;
  const VIDEO_BUCKET = 'training-videos';
  const VIDEO_MAX_BYTES = 50 * 1024 * 1024;
  const PDF_MAX_BYTES = 25 * 1024 * 1024;
  const IMG_MAX_BYTES = 5 * 1024 * 1024;
  const VIDEO_EXT_MIME = { mp4: 'video/mp4', m4v: 'video/x-m4v', webm: 'video/webm', mov: 'video/quicktime' };
  const IMG_EXT_MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
  const CATEGORY_PRESETS = ['E-Mongolia', 'Тоон гарын үсэг', 'Кибер аюулгүй байдал', 'Төрийн цахим үйлчилгээ', 'ХУРДАН', 'Ерөнхий'];
  const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2];

  const sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true }
  });

  const $ = (sel, root = document) => root.querySelector(sel);
  const mainEl = $('#main');
  const headerEl = $('#siteHeader');
  const footerEl = $('#siteFooter');
  const topNavEl = $('#topNav');
  const topRightEl = $('#topRight');
  const topLoadEl = $('#topLoad');
  const modalRoot = $('#modalRoot');
  const toastHost = $('#toastHost');
  const yearEl = $('#year');
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());

  const ICO = {
    play: '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.14v13.72a1 1 0 0 0 1.5.86l11.25-6.86a1 1 0 0 0 0-1.72L9.5 4.28A1 1 0 0 0 8 5.14z"/></svg>',
    playSm: '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.14v13.72a1 1 0 0 0 1.5.86l11.25-6.86a1 1 0 0 0 0-1.72L9.5 4.28A1 1 0 0 0 8 5.14z"/></svg>',
    search: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>',
    pdf: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>',
    download: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
    external: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>',
    chevronDown: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>',
    check: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>',
    clock: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
    shield: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
    resume: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="5 3 19 12 5 21 5 3"/></svg>',
    book: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
    plus: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',
    logout: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>',
    trash: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>'
  };

  const state = {
    authUser: null,
    learnerToken: loadLearnerToken(),
    learnerNotes: [],
    myRatings: {},
    ratingSummaries: {},
    adminRatings: null,
    ratingPrompted: {},
    phoneSession: loadPhoneSession(),
    loginNotFound: false,
    adminUser: null,
    isAdmin: false,
    systems: [],
    questions: [],
    activityMap: {},
    loadedData: false,
    search: '',
    category: 'Бүгд',
    sort: 'order',
    gateTab: 'login',
    otpStep: 'form',
    otpName: '',
    otpPhone: '',
    otpEmail: '',
    otpError: '',
    otpNameError: '',
    otpPhoneError: '',
    otpEmailError: '',
    otpBusy: false,
    otpResendLeft: 0,
    otpTimerId: null,
    lessonDetailTab: 'overview',
    lessonSideTab: 'notes',
    playbackRate: 1,
    adminTab: 'systems',
    adminQFilter: 'all',
    reportPreset: '30d',
    reportFrom: '',
    reportUntil: '',
    reportSearch: '',
    routeVersion: 0,
    cleanups: [],
    modalOnClose: null,
    authHeroEntered: false,
    lastView: '',
    celebratedLessons: {}
  };

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function ubDateStr(offsetDays = 0) {
    const d = new Date(Date.now() + 8 * 3600 * 1000 + offsetDays * 86400 * 1000);
    return d.toISOString().slice(0, 10);
  }
  state.reportFrom = ubDateStr(-29);
  state.reportUntil = ubDateStr(0);

  function formatUbDateTime(iso) {
    if (!iso) return '';
    const d = new Date(Date.parse(iso) + 8 * 3600 * 1000);
    if (isNaN(d.getTime())) return '';
    const pad = n => String(n).padStart(2, '0');
    return d.getUTCFullYear() + '.' + pad(d.getUTCMonth() + 1) + '.' + pad(d.getUTCDate()) + ' ' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes());
  }

  function formatTimestamp(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    const pad = n => String(n).padStart(2, '0');
    return h > 0 ? (h + ':' + pad(m) + ':' + pad(r)) : (pad(m) + ':' + pad(r));
  }

  function formatCompactDurationMs(ms) {
    const totalSec = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
    if (totalSec < 60) return totalSec + ' сек';
    const totalMin = Math.floor(totalSec / 60);
    const remSec = totalSec % 60;
    if (totalMin < 60) return remSec > 0 ? (totalMin + ' мин ' + remSec + ' сек') : (totalMin + ' мин');
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    return m > 0 ? (h + ' цаг ' + m + ' мин') : (h + ' цаг');
  }

  function formatShortMinutesMs(ms) {
    const totalSec = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
    if (totalSec < 60) return totalSec === 0 ? '0 мин' : (totalSec + ' сек');
    const min = Math.round(totalSec / 60);
    if (min < 60) return min + ' мин';
    const h = Math.floor(min / 60);
    const m = min % 60;
    return m > 0 ? (h + 'ц ' + m + 'м') : (h + ' цаг');
  }

  function parseDurationLabelToSec(label) {
    const s = String(label || '').trim();
    const parts = s.split(':').map(n => parseInt(n, 10));
    if (parts.some(isNaN)) return 0;
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    return 0;
  }

  function extractFilenameFromUrl(url) {
    if (!url) return 'Гарын авлага.pdf';
    try {
      const clean = String(url).split('?')[0];
      const seg = decodeURIComponent(clean.split('/').pop() || '');
      return seg || 'Гарын авлага.pdf';
    } catch (_) { return 'Гарын авлага.pdf'; }
  }

  function cleanDigits(val) { return String(val || '').replace(/\D+/g, '').slice(0, 8); }
  function validName(n) { return String(n || '').trim().length >= 2; }
  function validEmail(e) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(e || '').trim()); }
  function maskPhone(d) { return d.length === 8 ? (d.slice(0, 4) + '-**' + d.slice(6, 8)) : d; }
  function slugify(str) {
    const map = {
      'а':'a','б':'b','в':'v','г':'g','д':'d','е':'e','ё':'yo','ж':'j','з':'z','и':'i','й':'i',
      'к':'k','л':'l','м':'m','н':'n','о':'o','ө':'u','п':'p','р':'r','с':'s','т':'t','у':'u',
      'ү':'u','ф':'f','х':'kh','ц':'ts','ч':'ch','ш':'sh','щ':'sh','ъ':'','ы':'y','ь':'','э':'e','ю':'yu','я':'ya'
    };
    const out = String(str || '').toLowerCase()
      .split('').map(ch => map[ch] !== undefined ? map[ch] : ch).join('')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
    return out || ('lesson-' + Date.now().toString(36));
  }

  function initialsOf(name) {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return 'С';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }

  function categoryVisual(cat) {
    const key = String(cat || 'Ерөнхий');
    if (/e-mongolia/i.test(key)) return { kind: 'emongolia', glow: 'rgba(31, 122, 87, 0.30)', code: 'E-MONGOLIA' };
    if (/тоон|гарын үсэг/i.test(key)) return { kind: 'pki', glow: 'rgba(198, 138, 43, 0.30)', code: 'PKI · SIGN' };
    if (/кибер|аюулгүй/i.test(key)) return { kind: 'cyber', glow: 'rgba(21, 82, 59, 0.32)', code: 'SEC-OPS' };
    if (/хурдан|khurdan/i.test(key)) return { kind: 'khurdan', glow: 'rgba(184, 106, 69, 0.28)', code: 'KHURDAN' };
    return { kind: 'gov', glow: 'rgba(74, 90, 82, 0.28)', code: 'GOV-EDU' };
  }

  function renderAuthNetworkSvg() {
    return (
      '<svg class="auth-showcase-svg" viewBox="0 0 640 820" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' +
        '<defs>' +
          '<linearGradient id="pulseGold" x1="0%" y1="0%" x2="100%" y2="0%">' +
            '<stop offset="0%" stop-color="#C4963B" stop-opacity="0"/>' +
            '<stop offset="50%" stop-color="#DEB862" stop-opacity="0.95"/>' +
            '<stop offset="100%" stop-color="#F8F1E0" stop-opacity="0"/>' +
          '</linearGradient>' +
          '<linearGradient id="pulseBlue" x1="0%" y1="0%" x2="100%" y2="0%">' +
            '<stop offset="0%" stop-color="#C9D6AE" stop-opacity="0"/>' +
            '<stop offset="50%" stop-color="#E4D3A4" stop-opacity="0.9"/>' +
            '<stop offset="100%" stop-color="#F6F2E8" stop-opacity="0"/>' +
          '</linearGradient>' +
        '</defs>' +
        '<path class="net-path-base" d="M -30 140 C 120 90, 260 220, 440 160 S 600 90, 680 150"/>' +
        '<path class="net-pulse-gold" d="M -30 140 C 120 90, 260 220, 440 160 S 600 90, 680 150"/>' +
        '<path class="net-path-base" d="M -40 420 C 140 350, 280 480, 460 390 S 590 320, 680 380"/>' +
        '<path class="net-pulse-blue" d="M -40 420 C 140 350, 280 480, 460 390 S 590 320, 680 380"/>' +
        '<path class="net-path-base" d="M 60 -20 C 160 180, 320 260, 410 470 S 540 690, 650 840"/>' +
        '<path class="net-pulse-gold net-pulse-delay" d="M 60 -20 C 160 180, 320 260, 410 470 S 540 690, 650 840"/>' +
        '<path class="net-path-base" d="M -20 680 C 150 610, 310 660, 490 570 S 610 510, 670 540"/>' +
        '<path class="net-pulse-blue net-pulse-delay" d="M -20 680 C 150 610, 310 660, 490 570 S 610 510, 670 540"/>' +
        '<g>' +
          '<circle class="net-node" cx="156" cy="148" r="3" fill="#DEB862"/>' +
          '<circle cx="156" cy="148" r="8" fill="none" stroke="rgba(222,184,98,0.26)" stroke-width="1"/>' +
          '<circle class="net-node net-node-d2" cx="440" cy="160" r="2.8" fill="#E4D3A4"/>' +
          '<circle cx="440" cy="160" r="7.5" fill="none" stroke="rgba(228,211,164,0.26)" stroke-width="1"/>' +
          '<circle class="net-node net-node-d3" cx="352" cy="422" r="3" fill="#E4D3A4"/>' +
          '<circle cx="352" cy="422" r="9" fill="none" stroke="rgba(228,211,164,0.22)" stroke-width="1"/>' +
          '<circle class="net-node" cx="490" cy="570" r="2.8" fill="#DEB862"/>' +
          '<circle cx="490" cy="570" r="8" fill="none" stroke="rgba(222,184,98,0.22)" stroke-width="1"/>' +
        '</g>' +
      '</svg>'
    );
  }

  // v18 — Olive / Cream / Midnight Navy / Brushed Gold editorial thumbnails
  function renderCategoryThumbSvg(category, opts = {}) {
    const vis = categoryVisual(category);
    const id = 'th' + (++svgUid);
    const mono = opts.mini ? '' : '<text x="16" y="164" fill="rgba(246,242,232,0.42)" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="9.5" font-weight="600" letter-spacing="1.4">' + esc(vis.code) + '</text>';
    const grain = '<g stroke="rgba(246,242,232,0.055)" stroke-width="1">' +
      '<line x1="0" y1="45" x2="320" y2="45"/><line x1="0" y1="90" x2="320" y2="90"/><line x1="0" y1="135" x2="320" y2="135"/>' +
      '<line x1="80" y1="0" x2="80" y2="180"/><line x1="160" y1="0" x2="160" y2="180"/><line x1="240" y1="0" x2="240" y2="180"/>' +
    '</g>';
    const open = '<div class="thumb-svg-wrap"><svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" aria-hidden="true">';

    if (vis.kind === 'emongolia') {
      return open +
        '<defs>' +
          '<linearGradient id="' + id + 'bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#2F3A22"/><stop offset="100%" stop-color="#56663C"/></linearGradient>' +
          '<radialGradient id="' + id + 'gl" cx="74%" cy="24%" r="58%"><stop offset="0%" stop-color="#D8AE55" stop-opacity="0.30"/><stop offset="100%" stop-color="#D8AE55" stop-opacity="0"/></radialGradient>' +
        '</defs>' +
        '<rect width="320" height="180" fill="url(#' + id + 'bg)"/>' +
        '<rect width="320" height="180" fill="url(#' + id + 'gl)"/>' + grain +
        '<rect x="78" y="34" width="164" height="106" rx="9" fill="rgba(14,18,12,0.50)" stroke="rgba(222,226,206,0.30)" stroke-width="1"/>' +
        '<line x1="78" y1="52" x2="242" y2="52" stroke="rgba(222,226,206,0.22)" stroke-width="1"/>' +
        '<circle cx="90" cy="43" r="2.2" fill="#DEB862"/><circle cx="99" cy="43" r="2.2" fill="rgba(246,242,232,0.30)"/><circle cx="108" cy="43" r="2.2" fill="rgba(246,242,232,0.18)"/>' +
        '<rect x="92" y="64" width="52" height="62" rx="5" fill="rgba(201,214,174,0.12)" stroke="rgba(201,214,174,0.42)" stroke-width="1"/>' +
        '<circle cx="118" cy="84" r="9" fill="none" stroke="#DCE4C8" stroke-width="1.5"/>' +
        '<path d="M104 114c2-9 26-9 28 0" fill="none" stroke="#DCE4C8" stroke-width="1.5" stroke-linecap="round"/>' +
        '<rect x="156" y="68" width="72" height="7" rx="3.5" fill="rgba(246,242,232,0.34)"/>' +
        '<rect x="156" y="83" width="54" height="5" rx="2.5" fill="rgba(201,214,174,0.34)"/>' +
        '<rect x="156" y="96" width="66" height="5" rx="2.5" fill="rgba(246,242,232,0.16)"/>' +
        '<rect x="156" y="112" width="44" height="14" rx="4" fill="rgba(196,150,59,0.34)" stroke="rgba(222,184,98,0.55)" stroke-width="1"/>' +
        '<circle cx="250" cy="42" r="14" fill="rgba(222,184,98,0.14)" stroke="rgba(222,184,98,0.50)" stroke-width="1"/>' +
        '<path d="M245 42l3.5 3.5 6.5-7" fill="none" stroke="#DEB862" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>' +
        mono +
      '</svg></div>';
    }

    if (vis.kind === 'pki') {
      return open +
        '<defs>' +
          '<linearGradient id="' + id + 'bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#141E2E"/><stop offset="100%" stop-color="#263B5A"/></linearGradient>' +
          '<radialGradient id="' + id + 'gl" cx="50%" cy="50%" r="54%"><stop offset="0%" stop-color="#C4963B" stop-opacity="0.34"/><stop offset="100%" stop-color="#C4963B" stop-opacity="0"/></radialGradient>' +
        '</defs>' +
        '<rect width="320" height="180" fill="url(#' + id + 'bg)"/>' +
        '<rect width="320" height="180" fill="url(#' + id + 'gl)"/>' +
        '<circle cx="160" cy="90" r="66" fill="none" stroke="rgba(236,214,166,0.16)" stroke-width="1" stroke-dasharray="4 5"/>' +
        '<circle cx="160" cy="90" r="46" fill="none" stroke="rgba(236,214,166,0.26)" stroke-width="1"/>' +
        '<circle cx="160" cy="90" r="28" fill="rgba(196,150,59,0.16)" stroke="rgba(240,214,150,0.42)" stroke-width="1.2"/>' +
        '<g stroke="#F1DCA8" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round">' +
          '<circle cx="144" cy="90" r="10"/>' +
          '<line x1="154" y1="90" x2="186" y2="90"/>' +
          '<line x1="176" y1="90" x2="176" y2="98"/>' +
          '<line x1="184" y1="90" x2="184" y2="96"/>' +
        '</g>' +
        '<circle cx="222" cy="54" r="13" fill="rgba(201,214,174,0.14)" stroke="rgba(201,214,174,0.55)" stroke-width="1"/>' +
        '<path d="M217 54l3.5 3.5 6.5-7" fill="none" stroke="#C9D6AE" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<line x1="40" y1="90" x2="94" y2="90" stroke="rgba(236,214,166,0.18)" stroke-width="1"/>' +
        '<line x1="226" y1="90" x2="280" y2="90" stroke="rgba(236,214,166,0.18)" stroke-width="1"/>' +
        mono +
      '</svg></div>';
    }

    if (vis.kind === 'cyber') {
      return open +
        '<defs>' +
          '<linearGradient id="' + id + 'bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#1B2638"/><stop offset="100%" stop-color="#34445C"/></linearGradient>' +
          '<radialGradient id="' + id + 'gl" cx="50%" cy="48%" r="55%"><stop offset="0%" stop-color="#8FA568" stop-opacity="0.26"/><stop offset="100%" stop-color="#8FA568" stop-opacity="0"/></radialGradient>' +
        '</defs>' +
        '<rect width="320" height="180" fill="url(#' + id + 'bg)"/>' +
        '<rect width="320" height="180" fill="url(#' + id + 'gl)"/>' +
        '<g stroke="rgba(201,214,174,0.09)" stroke-width="1" fill="none">' +
          '<path d="M0 30 L320 150"/><path d="M0 150 L320 30"/>' +
          '<circle cx="160" cy="90" r="68"/><circle cx="160" cy="90" r="48" stroke-dasharray="3 6"/>' +
        '</g>' +
        '<path d="M160 40 L200 56 V92 C200 118 182 136 160 144 C138 136 120 118 120 92 V56 Z" fill="rgba(201,214,174,0.12)" stroke="rgba(201,214,174,0.62)" stroke-width="1.5"/>' +
        '<rect x="148" y="84" width="24" height="20" rx="4" fill="rgba(14,18,12,0.70)" stroke="#DEB862" stroke-width="1.5"/>' +
        '<path d="M153 84v-6a7 7 0 0 1 14 0v6" fill="none" stroke="#DEB862" stroke-width="1.5"/>' +
        '<circle cx="160" cy="94" r="2.2" fill="#DEB862"/>' +
        '<circle cx="88" cy="60" r="3" fill="#C9D6AE" opacity="0.7"/><circle cx="236" cy="118" r="3" fill="#DEB862" opacity="0.7"/>' +
        mono +
      '</svg></div>';
    }

    if (vis.kind === 'khurdan') {
      return open +
        '<defs>' +
          '<linearGradient id="' + id + 'bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#33301F"/><stop offset="100%" stop-color="#6A5A33"/></linearGradient>' +
          '<radialGradient id="' + id + 'gl" cx="65%" cy="40%" r="55%"><stop offset="0%" stop-color="#D8AE55" stop-opacity="0.32"/><stop offset="100%" stop-color="#D8AE55" stop-opacity="0"/></radialGradient>' +
        '</defs>' +
        '<rect width="320" height="180" fill="url(#' + id + 'bg)"/>' +
        '<rect width="320" height="180" fill="url(#' + id + 'gl)"/>' +
        '<g fill="none" stroke-linecap="round">' +
          '<path d="M24 128 C96 128, 118 54, 210 54 L296 54" stroke="rgba(222,184,98,0.55)" stroke-width="2"/>' +
          '<path d="M24 142 C110 142, 134 78, 224 78 L296 78" stroke="rgba(201,214,174,0.38)" stroke-width="1.5"/>' +
          '<path d="M24 108 C88 108, 110 102, 296 102" stroke="rgba(246,242,232,0.14)" stroke-width="1"/>' +
        '</g>' +
        '<circle cx="136" cy="92" r="6" fill="#33301F" stroke="#DEB862" stroke-width="2"/>' +
        '<circle cx="210" cy="54" r="5" fill="#DEB862"/>' +
        '<circle cx="224" cy="78" r="4" fill="#C9D6AE"/>' +
        mono +
      '</svg></div>';
    }

    return open +
      '<defs>' +
        '<linearGradient id="' + id + 'bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#1A2419"/><stop offset="100%" stop-color="#243349"/></linearGradient>' +
        '<radialGradient id="' + id + 'gl" cx="35%" cy="30%" r="60%"><stop offset="0%" stop-color="#C9D6AE" stop-opacity="0.22"/><stop offset="100%" stop-color="#C9D6AE" stop-opacity="0"/></radialGradient>' +
      '</defs>' +
      '<rect width="320" height="180" fill="url(#' + id + 'bg)"/>' +
      '<rect width="320" height="180" fill="url(#' + id + 'gl)"/>' +
      '<g stroke="rgba(246,242,232,0.06)" stroke-width="1">' +
        '<line x1="0" y1="60" x2="320" y2="60"/><line x1="0" y1="120" x2="320" y2="120"/>' +
        '<line x1="106" y1="0" x2="106" y2="180"/><line x1="214" y1="0" x2="214" y2="180"/>' +
      '</g>' +
      '<rect x="106" y="42" width="108" height="96" rx="9" fill="rgba(14,18,12,0.48)" stroke="rgba(222,226,206,0.30)" stroke-width="1"/>' +
      '<rect x="122" y="58" width="52" height="6" rx="3" fill="rgba(246,242,232,0.32)"/>' +
      '<rect x="122" y="72" width="76" height="5" rx="2.5" fill="rgba(201,214,174,0.30)"/>' +
      '<rect x="122" y="84" width="64" height="5" rx="2.5" fill="rgba(246,242,232,0.16)"/>' +
      '<rect x="122" y="102" width="76" height="20" rx="5" fill="rgba(196,150,59,0.26)" stroke="rgba(222,184,98,0.42)" stroke-width="1"/>' +
      mono +
    '</svg></div>';
  }

  function renderEmptyStateSvg(isFiltered) {
    if (isFiltered) {
      return '<svg class="empty-illus" width="84" height="64" viewBox="0 0 84 64" fill="none" aria-hidden="true">' +
        '<rect class="ei-soft" x="10" y="10" width="52" height="38" rx="6" stroke-width="1.2"/>' +
        '<line class="ei-line" x1="20" y1="22" x2="48" y2="22" stroke-width="2" stroke-linecap="round"/>' +
        '<line class="ei-line2" x1="20" y1="30" x2="38" y2="30" stroke-width="2" stroke-linecap="round"/>' +
        '<circle class="ei-card" cx="58" cy="40" r="13" stroke-width="1.5"/>' +
        '<line class="ei-ink" x1="67.5" y1="49.5" x2="75" y2="57" stroke-width="2" stroke-linecap="round"/>' +
        '<line class="ei-muted" x1="54" y1="36" x2="62" y2="44" stroke-width="1.5" stroke-linecap="round"/>' +
        '<line class="ei-muted" x1="62" y1="36" x2="54" y2="44" stroke-width="1.5" stroke-linecap="round"/>' +
      '</svg>';
    }
    return '<svg class="empty-illus" width="88" height="66" viewBox="0 0 88 66" fill="none" aria-hidden="true">' +
      '<rect class="ei-soft" x="12" y="12" width="64" height="42" rx="7" stroke-width="1.2"/>' +
      '<rect class="ei-card" x="20" y="20" width="48" height="26" rx="4" stroke-width="1"/>' +
      '<circle class="ei-accent-soft" cx="44" cy="33" r="9" stroke-width="1.2"/>' +
      '<path class="ei-accent" d="M42 29.5l6 3.5-6 3.5v-7z"/>' +
      '<line class="ei-line2" x1="24" y1="60" x2="64" y2="60" stroke-width="2" stroke-linecap="round"/>' +
    '</svg>';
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
  function safeStorageName(name, fallbackExt) {
    const ext = fileExt(name) || fallbackExt;
    const base = String(name || 'file').replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 40) || 'file';
    return Date.now() + '-' + Math.random().toString(36).slice(2, 7) + '-' + base + '.' + ext;
  }

  function parseVideoSource(url) {
    const raw = String(url || '').trim();
    if (!raw) return { kind: 'none', src: '' };
    const yt = raw.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
    if (yt) {
      return { kind: 'youtube', id: yt[1], src: 'https://www.youtube-nocookie.com/embed/' + yt[1] + '?rel=0&modestbranding=1' };
    }
    return { kind: 'video', src: raw };
  }

  function setTopLoading(on) { if (topLoadEl) topLoadEl.classList.toggle('on', Boolean(on)); }

  function toast(msg, type = 'info') {
    if (!toastHost) return;
    const el = document.createElement('div');
    el.className = 'toast ' + type;
    el.textContent = msg;
    toastHost.appendChild(el);
    setTimeout(() => {
      el.classList.add('leaving');
      setTimeout(() => el.remove(), 240);
    }, 3500);
  }

  // ====== v21 — Shared Site-wide Motion Engine ======
  function prefersReducedMotion() {
    return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function isFinePointer() {
    return Boolean(window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches);
  }

  function animateCountUp(el, target, opts = {}) {
    if (!el) return;
    const end = Number(target) || 0;
    const decimals = opts.decimals || 0;
    const prefix = opts.prefix || '';
    const suffix = opts.suffix || '';
    const format = opts.format || (v => decimals > 0 ? v.toFixed(decimals) : String(Math.round(v)));
    if (prefersReducedMotion() || end === 0) {
      el.textContent = prefix + format(end) + suffix;
      return;
    }
    const dur = opts.duration || 620;
    const t0 = performance.now();
    const tick = now => {
      if (!el.isConnected) return;
      const p = Math.min(1, (now - t0) / dur);
      const eased = p === 1 ? 1 : 1 - Math.pow(2, -10 * p);
      el.textContent = prefix + format(end * eased) + suffix;
      if (p < 1) requestAnimationFrame(tick);
      else el.textContent = prefix + format(end) + suffix;
    };
    el.textContent = prefix + format(0) + suffix;
    requestAnimationFrame(tick);
  }

  function spawnSparkleBurst(anchorEl, opts = {}) {
    if (!anchorEl || prefersReducedMotion()) return;
    const r = anchorEl.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const layer = document.createElement('div');
    layer.className = 'sparkle-layer';
    layer.style.left = cx + 'px';
    layer.style.top = cy + 'px';
    const colors = opts.palette === 'gold'
      ? ['#C68A2B', '#E3AE52', '#F5D080', '#D99B26']
      : ['#4B5936', '#C68A2B', '#253D5B', '#8FA36F', '#E3AE52'];
    const count = opts.count || 16;
    for (let i = 0; i < count; i++) {
      const dot = document.createElement('span');
      dot.className = 'sparkle-dot' + (i % 3 === 0 ? ' is-star' : '');
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const dist = (opts.spread || 46) * (0.55 + Math.random() * 0.65);
      const size = 4 + Math.random() * 4;
      dot.style.width = size + 'px';
      dot.style.height = size + 'px';
      dot.style.background = colors[i % colors.length];
      dot.style.setProperty('--dx', (Math.cos(angle) * dist).toFixed(1) + 'px');
      dot.style.setProperty('--dy', (Math.sin(angle) * dist - 14).toFixed(1) + 'px');
      dot.style.setProperty('--rot', ((Math.random() - 0.5) * 260).toFixed(0) + 'deg');
      dot.style.setProperty('--sp-dur', (540 + Math.random() * 240).toFixed(0) + 'ms');
      layer.appendChild(dot);
    }
    document.body.appendChild(layer);
    setTimeout(() => layer.remove(), 860);
  }

  function pulseButtonFeedback(btn) {
    if (!btn || prefersReducedMotion()) return;
    btn.classList.remove('is-feedback');
    void btn.offsetWidth;
    btn.classList.add('is-feedback');
    setTimeout(() => btn.classList.remove('is-feedback'), 460);
  }

  function initLiquidIndicator(container, itemSelector, opts = {}) {
    if (!container) return null;
    const mode = opts.mode || 'pill';
    const variant = opts.variant || 'accent';
    const items = Array.from(container.querySelectorAll(itemSelector));
    if (!items.length) return null;
    container.classList.add('has-liquid', mode === 'underline' ? 'liquid-underline-mode' : 'liquid-pill-mode');
    items.forEach(it => it.classList.add('liquid-item'));

    let ind = container.querySelector(':scope > .liquid-indicator');
    if (!ind) {
      ind = document.createElement('span');
      ind.className = 'liquid-indicator variant-' + variant;
      ind.setAttribute('aria-hidden', 'true');
      const rip = document.createElement('span');
      rip.className = 'liquid-ripple';
      ind.appendChild(rip);
      container.insertBefore(ind, container.firstChild);
    }
    const ripple = ind.querySelector('.liquid-ripple');
    let curGeom = null;
    let rafId = 0;

    const measure = el => {
      if (!el) return null;
      const cr = container.getBoundingClientRect();
      const er = el.getBoundingClientRect();
      const left = er.left - cr.left + container.scrollLeft;
      const top = er.top - cr.top + container.scrollTop;
      if (mode === 'underline') {
        const h = opts.underlineHeight || 2.5;
        return { x: left + 6, y: top + er.height - h, w: Math.max(12, er.width - 12), h };
      }
      return { x: left, y: top, w: er.width, h: er.height };
    };

    const applyGeom = (g, sx = 1, sy = 1) => {
      ind.style.left = g.x.toFixed(1) + 'px';
      ind.style.top = g.y.toFixed(1) + 'px';
      ind.style.width = g.w.toFixed(1) + 'px';
      ind.style.height = g.h.toFixed(1) + 'px';
      ind.style.transform = (sx === 1 && sy === 1) ? '' : ('scale(' + sx.toFixed(4) + ',' + sy.toFixed(4) + ')');
    };

    const moveTo = (targetEl, animate = true) => {
      const next = measure(targetEl);
      if (!next || next.w <= 0) return;
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      if (!animate || !curGeom || prefersReducedMotion() || (Math.abs(next.x - curGeom.x) < 1 && Math.abs(next.w - curGeom.w) < 1)) {
        curGeom = next;
        applyGeom(next, 1, 1);
        return;
      }
      const from = { ...curGeom };
      const t0 = performance.now();
      const dur = mode === 'underline' ? 480 : 540;
      const easeSpring = authBezier(0.22, 1.18, 0.36, 1);
      const easeOut = authBezier(0.16, 1, 0.3, 1);
      if (ripple) {
        ripple.style.transition = 'none';
        ripple.style.opacity = '0.9';
        ripple.style.transform = 'translate(-50%,-50%) scale(0.35)';
      }
      const step = now => {
        if (!ind.isConnected) return;
        const p = Math.min(1, (now - t0) / dur);
        const k = easeSpring(p);
        const kw = easeOut(p);
        const x = from.x + (next.x - from.x) * k;
        const y = from.y + (next.y - from.y) * k;
        const w = from.w + (next.w - from.w) * kw;
        const h = from.h + (next.h - from.h) * kw;
        const stretch = Math.sin(p * Math.PI);
        const sx = 1 + stretch * (mode === 'underline' ? 0.22 : 0.14);
        const sy = 1 - stretch * (mode === 'underline' ? -0.18 : 0.08);
        curGeom = { x, y, w, h };
        applyGeom(curGeom, p < 1 ? sx : 1, p < 1 ? sy : 1);
        if (ripple) {
          ripple.style.opacity = String(Math.max(0, 0.85 * (1 - p)));
          ripple.style.transform = 'translate(-50%,-50%) scale(' + (0.35 + p * 1.15).toFixed(3) + ')';
        }
        if (p < 1) rafId = requestAnimationFrame(step);
        else { curGeom = next; applyGeom(next, 1, 1); rafId = 0; }
      };
      rafId = requestAnimationFrame(step);
    };

    const active = container.querySelector(itemSelector + '.active') || items[0];
    requestAnimationFrame(() => moveTo(active, false));
    const onResize = () => {
      if (!container.isConnected) return;
      const cur = container.querySelector(itemSelector + '.active') || items[0];
      moveTo(cur, false);
    };
    window.addEventListener('resize', onResize, { passive: true });
    state.cleanups.push(() => {
      window.removeEventListener('resize', onResize);
      if (rafId) cancelAnimationFrame(rafId);
    });
    container._liquidMoveTo = moveTo;
    return { moveTo };
  }

  function bindCardTilt(root) {
    if (!root || prefersReducedMotion()) return;
    root.querySelectorAll('.lesson-card').forEach(card => {
      if (card._tiltBound) return;
      card._tiltBound = true;
      let rect = null;
      let raf = 0;
      let lx = 0, ly = 0;
      card.addEventListener('pointerenter', e => { if (e.pointerType && e.pointerType !== 'mouse') return; rect = card.getBoundingClientRect(); card.classList.add('is-tilting'); }, { passive: true });
      card.addEventListener('pointermove', e => {
        if (e.pointerType && e.pointerType !== 'mouse') return;
        if (!rect) rect = card.getBoundingClientRect();
        lx = e.clientX - rect.left;
        ly = e.clientY - rect.top;
        if (raf) return;
        raf = requestAnimationFrame(() => {
          raf = 0;
          if (!rect || !rect.width || !rect.height) return;
          const nx = (lx / rect.width) - 0.5;
          const ny = (ly / rect.height) - 0.5;
          card.style.setProperty('--mx', lx.toFixed(0) + 'px');
          card.style.setProperty('--my', ly.toFixed(0) + 'px');
          card.style.setProperty('--tilt-x', (-ny * 3.4).toFixed(2) + 'deg');
          card.style.setProperty('--tilt-y', (nx * 4.0).toFixed(2) + 'deg');
          card.style.setProperty('--px', (-nx * 4.5).toFixed(1) + 'px');
          card.style.setProperty('--py', (-ny * 3.5).toFixed(1) + 'px');
        });
      }, { passive: true });
      card.addEventListener('pointerleave', () => {
        rect = null;
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        card.classList.remove('is-tilting');
        card.style.removeProperty('--tilt-x');
        card.style.removeProperty('--tilt-y');
        card.style.removeProperty('--px');
        card.style.removeProperty('--py');
      }, { passive: true });
    });
  }

  function initScrollReveal(root) {
    if (!root) return;
    const els = Array.from(root.querySelectorAll('.scroll-reveal'));
    if (!els.length) return;
    if (prefersReducedMotion() || typeof IntersectionObserver === 'undefined') {
      els.forEach(el => el.classList.add('is-revealed'));
      return;
    }
    const io = new IntersectionObserver(entries => {
      entries.forEach(en => {
        if (en.isIntersecting) {
          en.target.classList.add('is-revealed');
          io.unobserve(en.target);
        }
      });
    }, { threshold: 0.08 });
    els.forEach(el => io.observe(el));
    state.cleanups.push(() => io.disconnect());
  }

  function staggerTableRows(container) {
    if (!container) return;
    container.querySelectorAll('.data-table tbody tr').forEach((tr, i) => {
      tr.style.setProperty('--row-i', String(i));
    });
  }

  function animateDistBars(container) {
    if (!container) return;
    const bars = Array.from(container.querySelectorAll('.dist-fill'));
    bars.forEach((b, i) => b.style.setProperty('--bar-i', String(i % 5)));
    requestAnimationFrame(() => requestAnimationFrame(() => {
      bars.forEach(b => { if (b.isConnected) b.classList.add('is-grown'); });
    }));
  }

  function triggerPaneSlide(pane, dir) {
    if (!pane || prefersReducedMotion()) return;
    pane.classList.remove('pane-slide-right', 'pane-slide-left');
    void pane.offsetWidth;
    pane.classList.add(dir >= 0 ? 'pane-slide-right' : 'pane-slide-left');
  }

  function bindHeroParallax(showcaseEl) {
    if (!showcaseEl || prefersReducedMotion()) return;
    let rect = null;
    let raf = 0;
    let lx = 0, ly = 0;
    const onEnter = e => { if (e.pointerType && e.pointerType !== 'mouse') return; rect = showcaseEl.getBoundingClientRect(); showcaseEl.classList.add('is-parallax'); };
    const onMove = e => {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      if (!rect) rect = showcaseEl.getBoundingClientRect();
      lx = e.clientX - rect.left;
      ly = e.clientY - rect.top;
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        if (!rect || !rect.width || !rect.height) return;
        const nx = (lx / rect.width) - 0.5;
        const ny = (ly / rect.height) - 0.5;
        showcaseEl.style.setProperty('--hero-px', (-nx * 14).toFixed(1) + 'px');
        showcaseEl.style.setProperty('--hero-py', (-ny * 10).toFixed(1) + 'px');
      });
    };
    const onLeave = () => {
      rect = null;
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      showcaseEl.classList.remove('is-parallax');
      showcaseEl.style.setProperty('--hero-px', '0px');
      showcaseEl.style.setProperty('--hero-py', '0px');
    };
    showcaseEl.addEventListener('pointerenter', onEnter, { passive: true });
    showcaseEl.addEventListener('pointermove', onMove, { passive: true });
    showcaseEl.addEventListener('pointerleave', onLeave, { passive: true });
    state.cleanups.push(() => {
      if (raf) cancelAnimationFrame(raf);
      showcaseEl.removeEventListener('pointerenter', onEnter);
      showcaseEl.removeEventListener('pointermove', onMove);
      showcaseEl.removeEventListener('pointerleave', onLeave);
    });
  }

  function runRouteTransition(doSwap, dir) {
    const canVt = typeof document.startViewTransition === 'function' && !prefersReducedMotion() && !document.documentElement.classList.contains('vt-theme-reveal');
    if (canVt && state.hasRenderedOnce) {
      const root = document.documentElement;
      if (dir === 'forward') root.classList.add('vt-dir-forward');
      else if (dir === 'back') root.classList.add('vt-dir-back');
      const vt = document.startViewTransition(() => { doSwap(); });
      vt.finished.finally(() => {
        root.classList.remove('vt-dir-forward', 'vt-dir-back');
        document.querySelectorAll('[data-vt-hero]').forEach(el => {
          el.style.viewTransitionName = '';
          el.removeAttribute('data-vt-hero');
        });
        state.transitionSlug = null;
      });
      return;
    }
    doSwap();
    state.transitionSlug = null;
    const wrap = $('.page-wrap', mainEl);
    if (wrap && state.hasRenderedOnce && !prefersReducedMotion()) {
      wrap.classList.add('page-enter');
    }
  }

  function setBtnBusy(btn, busy, loadingText) {
    if (!btn) return;
    if (busy) {
      if (!btn.dataset.origHtml) btn.dataset.origHtml = btn.innerHTML;
      btn.disabled = true;
      btn.innerHTML = '<span class="spinner"></span>' + esc(loadingText || 'Ачаалж байна…');
    } else {
      btn.disabled = false;
      if (btn.dataset.origHtml) { btn.innerHTML = btn.dataset.origHtml; delete btn.dataset.origHtml; }
    }
  }

  function loadLearnerToken() { try { return localStorage.getItem(LEARNER_TOKEN_KEY) || ''; } catch (_) { return ''; } }
  function saveLearnerToken(token) {
    state.learnerToken = token || '';
    try { if (token) localStorage.setItem(LEARNER_TOKEN_KEY, token); else localStorage.removeItem(LEARNER_TOKEN_KEY); } catch (_) {}
  }
  function loadPhoneSession() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const obj = JSON.parse(raw);
      if (obj && obj.expires_at && Date.parse(obj.expires_at) < Date.now()) { localStorage.removeItem(STORAGE_KEY); return null; }
      return obj;
    } catch (_) { return null; }
  }
  function savePhoneSession(sess) {
    state.phoneSession = sess || null;
    try { if (sess) localStorage.setItem(STORAGE_KEY, JSON.stringify(sess)); else localStorage.removeItem(STORAGE_KEY); } catch (_) {}
  }
  function savePendingProfile(p) {
    try { if (p) localStorage.setItem(PENDING_KEY, JSON.stringify(p)); else localStorage.removeItem(PENDING_KEY); } catch (_) {}
  }
  function loadPendingProfile() { try { return JSON.parse(localStorage.getItem(PENDING_KEY) || 'null'); } catch (_) { return null; } }

  function resumeOwnerKey() {
    if (state.phoneSession && state.phoneSession.user_id) return state.phoneSession.user_id;
    if (state.authUser && state.authUser.id) return state.authUser.id;
    return 'guest';
  }
  function loadLocalResume(sysId) {
    try {
      const raw = localStorage.getItem(RESUME_KEY_PREFIX + resumeOwnerKey());
      const map = raw ? JSON.parse(raw) : {};
      return map[sysId] || null;
    } catch (_) { return null; }
  }
  function saveLocalResume(sysId, posSec, durSec) {
    try {
      const key = RESUME_KEY_PREFIX + resumeOwnerKey();
      const raw = localStorage.getItem(key);
      const map = raw ? JSON.parse(raw) : {};
      map[sysId] = { pos: Math.max(0, Math.floor(posSec || 0)), dur: Math.max(0, Math.floor(durSec || 0)), at: Date.now() };
      localStorage.setItem(key, JSON.stringify(map));
    } catch (_) {}
  }

  function loadCheckedSteps(sysId) {
    try {
      const raw = JSON.parse(localStorage.getItem(STEPS_KEY_PREFIX + resumeOwnerKey() + '_' + sysId) || '[]');
      return new Set(Array.isArray(raw) ? raw.map(Number).filter(Number.isInteger) : []);
    } catch (_) { return new Set(); }
  }
  function saveCheckedSteps(sysId, set) {
    try {
      localStorage.setItem(STEPS_KEY_PREFIX + resumeOwnerKey() + '_' + sysId, JSON.stringify(Array.from(set).sort((a, b) => a - b)));
    } catch (_) {}
  }

  function getLessonResumeInfo(sysId, act) {
    const a = act || state.activityMap[sysId] || null;
    const loc = loadLocalResume(sysId);
    const dbPos = a ? Math.max(0, Math.floor(Number(a.last_position_seconds || a.last_position || 0))) : 0;
    const dbDur = a ? Math.max(0, Math.floor(Number(a.duration_seconds || 0))) : 0;
    const dbAt = a && a.updated_at ? Date.parse(a.updated_at) : 0;
    const useLoc = loc && (!dbAt || (loc.at || 0) > dbAt);
    const pos = useLoc ? (loc.pos || 0) : dbPos;
    const dur = Math.max(dbDur, loc ? (loc.dur || 0) : 0);
    return { pos, dur, updatedAt: Math.max(dbAt, loc ? (loc.at || 0) : 0) };
  }
  function isLessonCompleted(act) {
    if (!act) return false;
    return Boolean(act.completed || act.completed_at || Number(act.watched_pct || 0) >= 85);
  }
  function getLessonPct(sysId, act) {
    const a = act || state.activityMap[sysId];
    if (isLessonCompleted(a)) return 100;
    const fromDb = a ? Math.max(0, Math.min(100, Number(a.watched_pct || 0))) : 0;
    const info = getLessonResumeInfo(sysId, a);
    const fromPos = info.dur > 0 ? Math.min(100, Math.round((info.pos / info.dur) * 100)) : 0;
    return Math.max(fromDb, fromPos);
  }

  function roleOf(user) {
    if (!user) return '';
    return String((user.app_metadata && user.app_metadata.role) || '').toLowerCase();
  }
  function isStaffUser(user) { const r = roleOf(user); return r === 'admin' || r === 'staff'; }
  function hasPortalAccess() { return Boolean(state.isAdmin || state.phoneSession); }
  function authErrorMessage(err) {
    const m = String((err && err.message) || err || '');
    if (/rate limit|too many|security purposes|over_email_send_rate_limit/i.test(m)) return 'Хэт олон хүсэлт илгээгдлээ. 60 секунд хүлээгээд дахин оролдоно уу.';
    if (/invalid.*otp|token.*expired|otp_expired|token has expired|invalid token/i.test(m)) return 'Баталгаажуулах код буруу эсвэл хугацаа нь дууссан байна.';
    if (/invalid email/i.test(m)) return 'Имэйл хаягаа зөв оруулна уу.';
    if (/network|fetch|503|failed to fetch/i.test(m)) return 'Сүлжээний холболт түр саатлаа. Дахин оролдоно уу.';
    return m || 'Алдаа гарлаа. Дахин оролдоно уу.';
  }

  async function upsertLearnerProfile(user, profile) {
    if (!user) return;
    const email = String((profile && profile.email) || user.email || '').trim().toLowerCase();
    const fullName = String((profile && profile.name) || (user.user_metadata && user.user_metadata.full_name) || '').trim();
    const phone = cleanDigits((profile && profile.phone) || (user.user_metadata && user.user_metadata.phone) || '');
    try {
      await sb.from('training_learners').upsert({
        user_id: user.id, email: email || null, full_name: fullName || null, phone: phone || null, last_login_at: new Date().toISOString()
      }, { onConflict: 'user_id' });
    } catch (_) {}
  }

  function applyRatingSummaries(list) {
    state.ratingSummaries = {};
    (Array.isArray(list) ? list : []).forEach(r => {
      if (r && r.system_id) state.ratingSummaries[r.system_id] = { avg_rating: Number(r.avg_rating) || 0, rating_count: Number(r.rating_count) || 0 };
    });
  }
  function applyMyRatings(list) {
    state.myRatings = {};
    (Array.isArray(list) ? list : []).forEach(r => { if (r && r.system_id) state.myRatings[r.system_id] = r; });
  }
  async function loadRatingSummaries() {
    try {
      const { data, error } = await sb.rpc('get_training_rating_summaries');
      if (!error) applyRatingSummaries(data || []);
    } catch (_) {}
  }
  function getRatingSummary(sysId) {
    const s = state.ratingSummaries[sysId];
    return s && s.rating_count > 0 ? s : null;
  }
  function fmtAvg(n) { return (Math.round((Number(n) || 0) * 10) / 10).toFixed(1); }

  const RATING_LABELS = ['', 'Хангалтгүй', 'Сайжруулах хэрэгтэй', 'Дундаж', 'Сайн', 'Маш сайн'];
  const STAR_PATH = 'M12 2.6l2.86 5.8 6.4.93-4.63 4.51 1.09 6.37L12 17.2l-5.72 3.01 1.09-6.37L2.74 9.33l6.4-.93L12 2.6z';
  function starIcon(size = 14, cls = '') {
    return '<svg class="star-ico ' + cls + '" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" aria-hidden="true"><path d="' + STAR_PATH + '"/></svg>';
  }
  function starsRowHtml(value, size = 12) {
    const v = Math.round(Number(value) || 0);
    let h = '<span class="stars-row" aria-hidden="true">';
    for (let i = 1; i <= 5; i++) h += starIcon(size, i <= v ? 'on' : '');
    return h + '</span>';
  }

  function applyLearnerProfile(token, learner, activity, notes, myRatings, summaries) {
    saveLearnerToken(token);
    const name = String((learner && learner.full_name) || '').trim();
    const email = String((learner && learner.email) || '').trim().toLowerCase();
    const phone = cleanDigits((learner && learner.phone) || '');
    savePhoneSession({
      mode: 'learner-token', user_id: learner.user_id,
      name: name || (email ? email.split('@')[0] : 'Суралцагч'),
      phone, phone_masked: phone ? maskPhone(phone) : email, email,
      expires_at: new Date(Date.now() + 30 * 86400 * 1000).toISOString()
    });
    state.activityMap = {};
    (activity || []).forEach(row => { if (row && row.system_id) state.activityMap[row.system_id] = row; });
    state.learnerNotes = Array.isArray(notes) ? notes : [];
    if (myRatings !== undefined) applyMyRatings(myRatings);
    if (summaries !== undefined) applyRatingSummaries(summaries);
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
    applyLearnerProfile(state.learnerToken, data.learner || {}, data.activity || [], data.notes || [], data.my_ratings || [], data.rating_summaries || []);
    return true;
  }

  async function completeEmailLogin(user, hint) {
    if (!user) return false;
    state.authUser = user;
    if (isStaffUser(user)) { state.adminUser = user; state.isAdmin = true; updateHeader(); return true; }
    const pending = loadPendingProfile();
    const email = String((hint && hint.email) || user.email || (pending && pending.email) || '').trim().toLowerCase();
    const name = String((hint && hint.name) || (pending && pending.name) || (user.user_metadata && user.user_metadata.full_name) || '').trim();
    const phone = cleanDigits((hint && hint.phone) || (pending && pending.phone) || (user.user_metadata && user.user_metadata.phone) || '');
    await upsertLearnerProfile(user, { email, name, phone });
    savePendingProfile(null);
    const sess = {
      mode: 'supabase-email', user_id: user.id,
      name: name || (email ? email.split('@')[0] : 'Суралцагч'),
      phone, phone_masked: phone ? maskPhone(phone) : email, email,
      expires_at: new Date(Date.now() + 30 * 86400 * 1000).toISOString()
    };
    savePhoneSession(sess);
    try {
      const issued = await sb.rpc('learner_login_by_email', { p_email: email });
      if (issued.data && issued.data.ok && issued.data.token) {
        saveLearnerToken(issued.data.token);
        sess.mode = 'learner-token';
        savePhoneSession(sess);
      }
    } catch (_) {}
    updateHeader();
    return true;
  }

  async function loginLearnerByEmail(email) {
    const { data, error } = await sb.rpc('learner_login_by_email', { p_email: email });
    if (error) throw error;
    if (!data || !data.ok) return data || { ok: false, reason: 'not_found' };
    const boot = await sb.rpc('learner_session_bootstrap', { p_token: data.token });
    const payload = boot.data && boot.data.ok ? boot.data : { learner: data.learner, activity: [], notes: [] };
    applyLearnerProfile(data.token, payload.learner || data.learner, payload.activity || [], payload.notes || [], payload.my_ratings || [], payload.rating_summaries || []);
    return { ok: true };
  }

  async function syncAuthSession() {
    try {
      const { data } = await sb.auth.getSession();
      const user = data && data.session ? data.session.user : null;
      state.authUser = user;
      if (user && isStaffUser(user)) { state.adminUser = user; state.isAdmin = true; }
      else { state.adminUser = null; state.isAdmin = false; if (user) await completeEmailLogin(user); }
    } catch (_) {}
    if (!state.isAdmin && state.learnerToken) await refreshLearnerBootstrap();
  }

  async function loadPortalData(force = false) {
    if (state.loadedData && !force) return;
    setTopLoading(true);
    try {
      const [sysRes, qRes] = await Promise.all([
        sb.from('training_systems').select('*').order('sort_order', { ascending: true }).order('created_at', { ascending: true }),
        sb.from('training_questions').select('*').order('created_at', { ascending: false })
      ]);
      if (sysRes.error) throw sysRes.error;
      if (qRes.error) throw qRes.error;
      state.systems = sysRes.data || [];
      state.questions = qRes.data || [];
      let bootstrapped = false;
      if (state.learnerToken) {
        bootstrapped = await refreshLearnerBootstrap();
      }
      if (!bootstrapped && state.authUser && !state.isAdmin) {
        const [actRes, noteRes] = await Promise.all([
          sb.from('training_activity').select('*').eq('user_id', state.authUser.id),
          sb.from('training_notes').select('*').eq('user_id', state.authUser.id).order('created_at', { ascending: false })
        ]);
        state.activityMap = {};
        ((actRes && actRes.data) || []).forEach(r => { state.activityMap[r.system_id] = r; });
        state.learnerNotes = (noteRes && noteRes.data) || [];
        try {
          const myRes = await sb.from('training_ratings').select('*').eq('user_id', state.authUser.id);
          applyMyRatings((myRes && myRes.data) || []);
        } catch (_) {}
        await loadRatingSummaries();
      } else {
        if (state.isAdmin) state.myRatings = {};
        await loadRatingSummaries();
      }
      state.loadedData = true;
    } finally {
      setTopLoading(false);
    }
  }

  async function doLogout() {
    try { if (state.learnerToken) await sb.rpc('learner_logout', { p_token: state.learnerToken }); } catch (_) {}
    try { await sb.auth.signOut(); } catch (_) {}
    saveLearnerToken('');
    savePhoneSession(null);
    state.authUser = null; state.adminUser = null; state.isAdmin = false;
    state.activityMap = {}; state.learnerNotes = []; state.myRatings = {}; state.ratingSummaries = {}; state.adminRatings = null; state.loadedData = false;
    state.otpStep = 'form'; state.otpError = '';
    location.hash = '#/';
    renderRoute();
    toast('Амжилттай гарлаа', 'info');
  }

  function updateHeader(route) {
    const authed = hasPortalAccess();
    const isAdminRoute = route && route.view === 'admin';
    const showChrome = authed || isAdminRoute;
    document.body.classList.toggle('is-auth-page', !showChrome);
    if (headerEl) headerEl.hidden = !showChrome;
    if (footerEl) footerEl.hidden = !showChrome;
    if (!showChrome) return;
    const r = route || parseRoute();
    if (topNavEl) {
      let navHtml = '<a class="nav-link ' + (r.view === 'catalog' || r.view === 'lesson' ? 'active' : '') + '" href="#/">Хичээлүүд</a>';
      if (state.isAdmin) navHtml += '<a class="nav-link ' + (r.view === 'admin' ? 'active' : '') + '" href="#/admin">Удирдлага</a>';
      topNavEl.innerHTML = navHtml;
      if (state.isAdmin) {
        initLiquidIndicator(topNavEl, '.nav-link', { variant: 'underline', mode: 'underline' });
      }
    }
    if (topRightEl) {
      if (state.isAdmin || state.phoneSession) {
        const displayName = state.isAdmin
          ? (state.adminUser && state.adminUser.email ? state.adminUser.email.split('@')[0] : 'Админ')
          : (state.phoneSession.name || 'Суралцагч');
        const subText = state.isAdmin
          ? (state.adminUser ? state.adminUser.email : 'Админ эрх')
          : (state.phoneSession.email || state.phoneSession.phone_masked || '');
        topRightEl.innerHTML =
          '<div class="profile-wrap">' +
            '<button type="button" class="profile-btn" id="btnProfileMenu" aria-haspopup="menu" aria-expanded="false">' +
              '<span class="avatar-dot">' + esc(initialsOf(displayName)) + '</span>' +
              '<span class="profile-name">' + esc(displayName) + '</span>' + ICO.chevronDown +
            '</button>' +
            '<div class="profile-menu" id="profileMenu" role="menu" hidden>' +
              '<div class="profile-menu-head"><div class="profile-menu-name">' + esc(displayName) + '</div><div class="profile-menu-sub">' + esc(subText) + '</div></div>' +
              (state.isAdmin ? '<a class="profile-menu-item" href="#/admin" role="menuitem">Удирдлагын самбар</a>' : '') +
              '<button type="button" class="profile-menu-item danger" id="btnLogout" role="menuitem">' + ICO.logout + ' Гарах</button>' +
            '</div>' +
          '</div>';
        const btn = $('#btnProfileMenu', topRightEl);
        const menu = $('#profileMenu', topRightEl);
        if (btn && menu) {
          let closeMenuTimer = 0;
          const closeProfileMenu = () => {
            if (menu.hidden || menu.classList.contains('is-closing')) return;
            btn.setAttribute('aria-expanded', 'false');
            if (prefersReducedMotion()) { menu.hidden = true; return; }
            menu.classList.add('is-closing');
            closeMenuTimer = setTimeout(() => {
              closeMenuTimer = 0;
              menu.classList.remove('is-closing');
              menu.hidden = true;
            }, 165);
          };
          const openProfileMenu = () => {
            if (closeMenuTimer) { clearTimeout(closeMenuTimer); closeMenuTimer = 0; }
            menu.classList.remove('is-closing');
            menu.hidden = false;
            btn.setAttribute('aria-expanded', 'true');
          };
          btn.onclick = e => { e.stopPropagation(); if (menu.hidden || menu.classList.contains('is-closing')) openProfileMenu(); else closeProfileMenu(); };
          const onDocClick = e => { if (!menu.hidden && !topRightEl.contains(e.target)) closeProfileMenu(); };
          const onEsc = e => { if (e.key === 'Escape' && !menu.hidden) { closeProfileMenu(); btn.focus(); } };
          document.addEventListener('click', onDocClick);
          document.addEventListener('keydown', onEsc);
          state.cleanups.push(() => { if (closeMenuTimer) clearTimeout(closeMenuTimer); document.removeEventListener('click', onDocClick); document.removeEventListener('keydown', onEsc); });
        }
        const outBtn = $('#btnLogout', topRightEl);
        if (outBtn) outBtn.onclick = doLogout;
      } else {
        topRightEl.innerHTML = '<button type="button" class="btn btn-secondary btn-sm" id="btnTopAdminLogin">Нэвтрэх</button>';
        const b = $('#btnTopAdminLogin', topRightEl);
        if (b) b.onclick = openAdminLoginModal;
      }
    }
  }

  function runCleanup() {
    while (state.cleanups.length) { const fn = state.cleanups.pop(); try { fn(); } catch (_) {} }
  }

  function parseRoute() {
    const raw = (location.hash || '#/').replace(/^#/, '');
    const [pathPart, queryPart] = raw.split('?');
    const path = (pathPart || '/').replace(/\/+$/, '') || '/';
    const params = new URLSearchParams(queryPart || '');
    if (path === '/admin') return { view: 'admin', params };
    const m = path.match(/^\/(?:lesson|system)\/([^/]+)$/);
    if (m) return { view: 'lesson', slug: decodeURIComponent(m[1]), params };
    return { view: 'catalog', params };
  }

  function syncCatalogHash() {
    const p = new URLSearchParams();
    if (state.search.trim()) p.set('q', state.search.trim());
    if (state.category && state.category !== 'Бүгд') p.set('cat', state.category);
    if (state.sort && state.sort !== 'order') p.set('sort', state.sort);
    const qs = p.toString();
    const target = qs ? '#/?' + qs : '#/';
    if (location.hash !== target) history.replaceState(null, '', target);
  }

  async function renderRoute() {
    state.routeVersion++;
    const myVer = state.routeVersion;
    runCleanup();
    const route = parseRoute();
    if (route.view === 'admin') {
      updateHeader(route);
      if (!state.isAdmin) { runRouteTransition(() => renderAdminGate()); state.hasRenderedOnce = true; return; }
      if (!state.loadedData) {
        renderSkeletonCatalog();
        try { await loadPortalData(true); } catch (e) { renderError(e.message); return; }
        if (myVer !== state.routeVersion) return;
      }
      runRouteTransition(() => renderAdmin());
      state.hasRenderedOnce = true;
      return;
    }
    if (!hasPortalAccess()) { updateHeader(route); runRouteTransition(() => renderAuthGate()); state.hasRenderedOnce = true; return; }
    updateHeader(route);
    if (!state.loadedData) {
      renderSkeletonCatalog();
      try { await loadPortalData(false); } catch (e) { renderError(e.message); return; }
      if (myVer !== state.routeVersion) return;
      updateHeader(route);
    }
    if (route.view === 'lesson') {
      const dir = state.lastView === 'catalog' ? 'forward' : '';
      state.lastView = 'lesson';
      runRouteTransition(() => renderLessonWorkspace(route.slug), dir);
      state.hasRenderedOnce = true;
    } else {
      if (route.params.has('q')) state.search = route.params.get('q') || '';
      if (route.params.has('cat')) state.category = route.params.get('cat') || 'Бүгд';
      if (route.params.has('sort')) state.sort = route.params.get('sort') || 'order';
      const dir = state.lastView === 'lesson' ? 'back' : '';
      state.lastView = 'catalog';
      runRouteTransition(() => renderCatalog(), dir);
      state.hasRenderedOnce = true;
    }
  }

  function renderSkeletonCatalog() {
    mainEl.innerHTML =
      '<div class="skel-page" role="status" aria-busy="true"><div class="skel-bar" style="width:220px;height:28px;margin-bottom:18px;border-radius:8px"></div>' +
      '<div class="skel-overview"><div class="skel-ov-block"></div><div class="skel-ov-block"></div><div class="skel-ov-block"></div></div>' +
      '<div class="skel-grid">' +
      [0,1,2].map(() => '<div class="skel-card"><div class="skel-thumb"></div><div class="skel-body"><div class="skel-bar" style="width:38%;height:12px"></div><div class="skel-bar" style="width:86%;height:16px"></div><div class="skel-bar" style="width:66%;height:13px"></div></div></div>').join('') +
      '</div></div>';
  }

  function renderError(msg) {
    mainEl.innerHTML =
      '<div class="page-wrap"><div class="empty-box"><h3>Өгөгдөл ачаалж чадсангүй</h3><p>' + esc(msg || 'Сүлжээний алдаа гарлаа.') + '</p><button type="button" class="btn btn-primary" id="btnRetryLoad">Дахин оролдох</button></div></div>';
    const b = $('#btnRetryLoad', mainEl);
    if (b) b.onclick = () => { state.loadedData = false; renderRoute(); };
  }

  function startResendTimer(sec) {
    clearInterval(state.otpTimerId);
    state.otpResendLeft = sec;
    state.otpTimerId = setInterval(() => {
      state.otpResendLeft--;
      const btn = $('#btnResendOtp', mainEl);
      if (state.otpResendLeft <= 0) {
        clearInterval(state.otpTimerId); state.otpResendLeft = 0;
        if (btn) { btn.disabled = false; btn.textContent = 'Код дахин авах'; }
      } else if (btn) {
        btn.disabled = true; btn.textContent = 'Дахин авах (' + state.otpResendLeft + 'с)';
      }
    }, 1000);
  }

  function portalRedirectUrl() { return location.origin + location.pathname; }

  async function requestEmailOtp(resend) {
    const email = String(state.otpEmail || '').trim().toLowerCase();
    const name = String(state.otpName || '').trim();
    const phone = cleanDigits(state.otpPhone || '');
    state.otpNameError = ''; state.otpPhoneError = ''; state.otpEmailError = ''; state.otpError = '';
    if (!validName(name)) state.otpNameError = 'Овог, нэрээ оруулна уу (дор хаяж 2 үсэг).';
    if (phone.length !== 8) state.otpPhoneError = '8 оронтой утасны дугаар оруулна уу.';
    if (!validEmail(email)) state.otpEmailError = 'Зөв имэйл хаяг оруулна уу.';
    if (state.otpNameError || state.otpPhoneError || state.otpEmailError) { renderAuthGate(); return; }
    state.otpBusy = true; renderAuthGate();
    try {
      const { error } = await sb.auth.signInWithOtp({
        email, options: { shouldCreateUser: true, emailRedirectTo: portalRedirectUrl(), data: { full_name: name, phone } }
      });
      if (error) throw error;
      savePendingProfile({ email, name, phone, at: Date.now() });
      state.otpStep = 'code';
      startResendTimer(SMS.resendSeconds || 60);
      toast(resend ? 'Баталгаажуулах кодыг дахин илгээлээ' : '6 оронтой кодыг имэйл рүү илгээлээ', 'ok');
    } catch (e) { state.otpError = authErrorMessage(e); }
    finally {
      state.otpBusy = false; renderAuthGate();
      if (state.otpStep === 'code') { const first = $('.otp-digit', mainEl); if (first) first.focus(); }
    }
  }

  async function verifyEmailOtpCode(code) {
    const clean = String(code || '').replace(/\D+/g, '').slice(0, 6);
    if (clean.length !== 6) { state.otpError = '6 оронтой кодоо бүрэн оруулна уу.'; renderAuthGate(); return; }
    state.otpBusy = true; state.otpError = ''; renderAuthGate();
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
      state.otpStep = 'form'; state.otpBusy = false; state.loadedData = false;
      toast('Амжилттай бүртгэгдэж нэвтэрлээ', 'ok');
      renderRoute();
    } catch (e) {
      state.otpBusy = false; state.otpError = authErrorMessage(e); renderAuthGate();
    }
  }

  // ---- v20: liquid transition for the login / register switcher ----
  let authLiquidObserver = null;
  let authLiquidCurrent = null;

  function authBezier(x1, y1, x2, y2) {
    const calc = (t, a, b) => 3 * (1 - t) * (1 - t) * t * a + 3 * (1 - t) * t * t * b + t * t * t;
    return x => {
      if (x <= 0) return 0;
      if (x >= 1) return 1;
      let lo = 0, hi = 1;
      for (let i = 0; i < 18; i++) {
        const mid = (lo + hi) / 2;
        if (calc(mid, x1, x2) < x) lo = mid; else hi = mid;
      }
      return calc((lo + hi) / 2, y1, y2);
    };
  }
  const authLeadEase = authBezier(.25, .85, .35, 1);
  const authTrailEase = authBezier(.34, 1.35, .64, 1);
  const authSoftEase = authBezier(.22, .8, .3, 1);

  function authIndicatorGeometry(seg, btn) {
    const s = seg.getBoundingClientRect();
    const b = btn.getBoundingClientRect();
    const cs = getComputedStyle(seg);
    const bl = parseFloat(cs.borderLeftWidth) || 0;
    const br = parseFloat(cs.borderRightWidth) || 0;
    const bt = parseFloat(cs.borderTopWidth) || 0;
    return {
      left: b.left - s.left - bl,
      right: s.right - b.right - br,
      top: b.top - s.top - bt,
      height: b.height
    };
  }

  function sanitizeAuthGhost(source) {
    const clone = source.cloneNode(true);
    clone.querySelectorAll('.auth-swap-ghost').forEach(el => el.remove());
    const sourceInputs = Array.from(source.querySelectorAll('input')).filter(el => !el.closest('.auth-swap-ghost'));
    const clonedInputs = Array.from(clone.querySelectorAll('input'));
    sourceInputs.forEach((inp, i) => { if (clonedInputs[i]) clonedInputs[i].value = inp.value; });
    [clone, ...clone.querySelectorAll('*')].forEach(el => {
      ['id', 'for', 'name', 'autofocus'].forEach(attr => el.removeAttribute(attr));
    });
    return clone;
  }

  function captureAuthTabs() {
    const card = mainEl.querySelector('.auth-card');
    const stage = card && card.querySelector('.auth-form-stage');
    const seg = stage && stage.querySelector('.seg-control');
    const indicator = seg && seg.querySelector('.auth-seg-indicator');
    const body = stage && stage.querySelector('.auth-swap-body');
    const head = stage && stage.querySelector('.auth-box-head');
    if (!card || !indicator || !body || !head) return null;
    const active = seg.querySelector('.seg-btn.active');
    const cs = getComputedStyle(indicator);
    const focused = document.activeElement;

    function snapshot(container) {
      const base = container.getBoundingClientRect();
      return Array.from(container.children).filter(el => !el.classList.contains('auth-swap-ghost')).map(el => {
        const r = el.getBoundingClientRect();
        const st = getComputedStyle(el);
        return {
          node: sanitizeAuthGhost(el),
          left: r.left - base.left,
          top: r.top - base.top,
          width: r.width,
          height: r.height,
          opacity: parseFloat(st.opacity)
        };
      });
    }

    const previous = {
      tab: active ? active.dataset.tab : '',
      focusedTab: focused && seg.contains(focused) && focused.classList.contains('seg-btn'),
      cardHeight: card.getBoundingClientRect().height,
      headHeight: head.getBoundingClientRect().height,
      bodyHeight: body.getBoundingClientRect().height,
      geometry: {
        left: parseFloat(cs.left),
        right: parseFloat(cs.right),
        top: parseFloat(cs.top),
        height: parseFloat(cs.height)
      },
      colors: Array.from(seg.querySelectorAll('.seg-btn')).map(btn => getComputedStyle(btn).color),
      headGhosts: snapshot(head),
      bodyGhosts: snapshot(body)
    };
    const m = new DOMMatrixReadOnly(cs.transform === 'none' ? undefined : cs.transform);
    previous.scaleY = m.d || 1;
    return previous;
  }

  function setupAuthTabs(previous) {
    if (authLiquidObserver) { authLiquidObserver.disconnect(); authLiquidObserver = null; }
    if (authLiquidCurrent) {
      authLiquidCurrent.animations.forEach(a => { try { a.cancel(); } catch (_) {} });
      authLiquidCurrent = null;
    }
    const card = mainEl.querySelector('.auth-card');
    const stage = card && card.querySelector('.auth-form-stage');
    const seg = stage && stage.querySelector('.seg-control');
    if (!seg) return;

    const tabs = Array.from(seg.querySelectorAll('.seg-btn'));
    const active = tabs.find(t => t.classList.contains('active')) || tabs[0];
    const head = stage.querySelector('.auth-box-head');
    const body = document.createElement('div');
    body.className = 'auth-swap-body';
    seg.after(body);
    while (body.nextSibling) body.appendChild(body.nextSibling);

    const indicator = document.createElement('span');
    indicator.className = 'auth-seg-indicator';
    indicator.setAttribute('aria-hidden', 'true');
    const ripple = document.createElement('span');
    ripple.className = 'auth-seg-ripple';
    indicator.appendChild(ripple);
    seg.appendChild(indicator);
    seg.classList.add('auth-liquid');

    const changed = Boolean(previous && previous.tab && previous.tab !== active.dataset.tab);
    if (changed) {
      card.classList.add('auth-liquid-switch');
      stage.classList.add('auth-liquid-switch');
    }
    if (previous && previous.focusedTab) active.focus({ preventScroll: true });

    function setGeometry(g) {
      indicator.style.left = g.left + 'px';
      indicator.style.right = g.right + 'px';
      indicator.style.top = g.top + 'px';
      indicator.style.height = g.height + 'px';
    }
    let target = authIndicatorGeometry(seg, active);
    setGeometry(target);
    let lastWidth = seg.getBoundingClientRect().width;

    const controller = { animations: [], ghosts: [], running: false };
    authLiquidCurrent = controller;
    controller.stop = () => {
      controller.running = false;
      controller.animations.forEach(a => { try { a.cancel(); } catch (_) {} });
      controller.animations = [];
      controller.ghosts.forEach(g => g.remove());
      controller.ghosts = [];
      card.classList.remove('auth-swapping');
    };
    controller.sync = () => {
      if (!seg.isConnected) return;
      target = authIndicatorGeometry(seg, active);
      lastWidth = seg.getBoundingClientRect().width;
      setGeometry(target);
    };

    tabs.forEach((tab, index) => {
      tab.addEventListener('keydown', e => {
        let next = -1;
        if (e.key === 'ArrowRight') next = (index + 1) % tabs.length;
        else if (e.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
        else if (e.key === 'Home') next = 0;
        else if (e.key === 'End') next = tabs.length - 1;
        if (next < 0) return;
        e.preventDefault();
        if (tabs[next] !== active) tabs[next].click();
        else tabs[next].focus({ preventScroll: true });
      });
    });

    if (window.ResizeObserver) {
      authLiquidObserver = new ResizeObserver(() => {
        if (!seg.isConnected) return;
        const width = seg.getBoundingClientRect().width;
        if (Math.abs(width - lastWidth) < .5) {
          if (!controller.running) controller.sync();
          return;
        }
        if (controller.running) controller.stop();
        controller.sync();
      });
      authLiquidObserver.observe(seg);
    }

    if (!changed || typeof indicator.animate !== 'function') return;

    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const direction = active.dataset.tab === 'register' ? 1 : -1;
    const duration = 560;
    const run = (el, frames, options) => {
      const a = el.animate(frames, options);
      controller.animations.push(a);
      return a;
    };
    controller.running = true;
    card.classList.add('auth-swapping');

    const newCardHeight = card.getBoundingClientRect().height;
    const newHeadHeight = head.getBoundingClientRect().height;
    const newBodyHeight = body.getBoundingClientRect().height;
    const incomingHead = Array.from(head.children);
    const incomingBody = Array.from(body.children);

    function addGhost(container, items) {
      const layer = document.createElement('div');
      layer.className = 'auth-swap-ghost';
      layer.setAttribute('aria-hidden', 'true');
      layer.inert = true;
      items.forEach(item => {
        const holder = document.createElement('div');
        holder.className = 'auth-swap-ghost-item';
        holder.style.left = item.left + 'px';
        holder.style.top = item.top + 'px';
        holder.style.width = item.width + 'px';
        holder.style.height = item.height + 'px';
        holder.style.opacity = String(item.opacity);
        const node = item.node;
        node.style.margin = '0';
        node.style.transform = 'none';
        node.style.opacity = '1';
        node.style.animation = 'none';
        holder.appendChild(node);
        layer.appendChild(holder);
      });
      container.appendChild(layer);
      controller.ghosts.push(layer);
      return layer;
    }

    if (reduced) {
      incomingHead.concat(incomingBody).forEach(el => run(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 140, easing: 'ease-out' }));
    } else {
      const from = previous.geometry;
      const valid = [from.left, from.right, from.top, from.height].every(Number.isFinite);
      const start = valid ? from : target;
      const lerp = (a, b, t) => a + (b - a) * t;
      const frames = [];
      const maxInset = seg.clientWidth;
      for (let i = 0; i <= 56; i++) {
        const p = i / 56;
        const time = p * duration;
        const lead = authLeadEase(time / 350);
        const trail = authTrailEase((time - 105) / (duration - 105));
        let leftP = direction > 0 ? trail : lead;
        let rightP = direction > 0 ? lead : trail;
        if (i === 56) { leftP = 1; rightP = 1; }
        let left = lerp(start.left, target.left, leftP);
        let right = lerp(start.right, target.right, rightP);
        left = Math.max(1, Math.min(maxInset - 20, left));
        right = Math.max(1, Math.min(maxInset - left - 16, right));

        // Stretch thins the droplet; a gentle rebound follows as it settles.
        let squash;
        if (p < .68) squash = Math.sin(Math.PI * (p / .68)) * .14;
        else squash = -Math.sin(Math.PI * ((p - .68) / .32)) * .035;
        const scaleY = p === 0 ? previous.scaleY : (1 - squash) + (previous.scaleY - 1) * Math.max(0, 1 - p / .2);
        frames.push({
          offset: p,
          left: left.toFixed(2) + 'px',
          right: right.toFixed(2) + 'px',
          top: target.top + 'px',
          height: target.height + 'px',
          transform: 'scaleY(' + (i === 56 ? 1 : scaleY).toFixed(4) + ')'
        });
      }
      run(indicator, frames, { duration, easing: 'linear' });
      run(ripple, [
        { offset: 0, opacity: 0, transform: 'translate(-50%, -50%) scale(.15)' },
        { offset: .48, opacity: 0, transform: 'translate(-50%, -50%) scale(.15)' },
        { offset: .60, opacity: .65, transform: 'translate(-50%, -50%) scale(.4)' },
        { offset: 1, opacity: 0, transform: 'translate(-50%, -50%) scale(1.5)' }
      ], { duration, easing: 'ease-out' });

      tabs.forEach((tab, i) => {
        const endColor = getComputedStyle(tab).color;
        if (previous.colors[i]) run(tab, [{ color: previous.colors[i] }, { color: endColor }], { duration: 380, easing: 'ease' });
      });

      const heightFrames = (a, b) => {
        const out = [];
        for (let i = 0; i <= 28; i++) {
          const p = i / 28;
          out.push({ offset: p, height: lerp(a, b, authSoftEase(p)).toFixed(2) + 'px' });
        }
        out[28].height = b + 'px';
        return out;
      };
      run(card, heightFrames(previous.cardHeight, newCardHeight), { duration: 480, easing: 'linear' });
      if (Math.abs(previous.headHeight - newHeadHeight) > .5) {
        run(head, heightFrames(previous.headHeight, newHeadHeight), { duration: 480, easing: 'linear' });
      }
      run(body, heightFrames(previous.bodyHeight, newBodyHeight), { duration: 480, easing: 'linear' });

      const headGhost = addGhost(head, previous.headGhosts);
      const bodyGhost = addGhost(body, previous.bodyGhosts);
      [headGhost, bodyGhost].forEach(g => {
        const a = run(g, [
          { opacity: 1, transform: 'translateX(0)' },
          { opacity: 0, transform: 'translateX(' + (-direction * 12) + 'px)' }
        ], { duration: 120, easing: 'ease-out', fill: 'forwards' });
        a.onfinish = () => g.remove();
      });
      incomingHead.concat(incomingBody).forEach(el => {
        run(el, [
          { opacity: 0, transform: 'translateX(' + (direction * 16) + 'px)' },
          { opacity: 1, transform: 'translateX(0)' }
        ], { duration: 380, delay: 115, easing: 'cubic-bezier(.22,.8,.3,1)', fill: 'backwards' });
      });
    }

    const own = controller.animations.slice();
    Promise.all(own.map(a => a.finished)).then(() => {
      if (authLiquidCurrent !== controller || !controller.running) return;
      controller.stop();
    }).catch(() => {});
  }

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      if (authLiquidCurrent && !authLiquidCurrent.running) authLiquidCurrent.sync();
    });
  }
  window.addEventListener('resize', () => {
    if (!authLiquidCurrent) return;
    if (authLiquidCurrent.running) authLiquidCurrent.stop();
    authLiquidCurrent.sync();
  });

  function renderAuthGate() {
    const isCode = state.otpStep === 'code';
    const isLogin = state.gateTab === 'login' && !isCode;
    const showcaseHtml =
      '<aside class="auth-showcase" aria-label="Платформын танилцуулга">' +
        '<div class="auth-showcase-bg" aria-hidden="true"></div>' +
        '<div class="auth-showcase-grid" aria-hidden="true"></div>' +
        renderAuthNetworkSvg() +
        '<div class="auth-showcase-top"><div class="auth-org-badge"><img src="assets/emblem.svg" width="32" height="32" alt="ТЦҮЗГ"><span>Төрийн цахим үйлчилгээний<br>зохицуулалтын газар</span></div></div>' +
        '<div class="auth-showcase-mid">' +
          '<div class="auth-kicker"><span class="auth-kicker-dot"></span>Цахимаар нэн тэргүүнд · Сургалтын сан</div>' +
          '<h1 class="auth-headline">Цахим ур чадварын видео сургалтын платформ</h1>' +
          '<p class="auth-sub">Төрийн цахим системүүдийг ашиглах алхамчилсан видео заавар, PDF гарын авлага болон мэргэжилтний шууд зөвлөгөө нэг дор.</p>' +
          '<div class="auth-features">' +
            '<div class="auth-feat-row"><div class="auth-feat-ico">' + ICO.shield + '</div><div><div class="auth-feat-title">1 удаагийн баталгаажуулалт</div><div class="auth-feat-desc">Эхний удаа имэйл кодоор баталгаажуулаад дараа нь зөвхөн имэйлээрээ шууд нэвтэрнэ.</div></div></div>' +
            '<div class="auth-feat-row"><div class="auth-feat-ico">' + ICO.resume + '</div><div><div class="auth-feat-title">Зогссон секундээсээ үргэлжлүүлэх</div><div class="auth-feat-desc">Хичээл бүрийн үзсэн явц автоматаар хадгалагдаж, дараа ороход яг тэр мөчөөс эхэлнэ.</div></div></div>' +
            '<div class="auth-feat-row"><div class="auth-feat-ico">' + ICO.book + '</div><div><div class="auth-feat-title">PDF гарын авлага ба цагтай тэмдэглэл</div><div class="auth-feat-desc">Видеоны тодорхой секунд дээр тэмдэглэл хөтөлж, татаж авах PDF заавар ашиглана.</div></div></div>' +
          '</div>' +
        '</div>' +
        '<div class="auth-showcase-foot"><span>© ' + new Date().getFullYear() + ' ТЦҮЗГ</span><span class="tnum">surgalt.khurdan.mn</span></div>' +
      '</aside>';

    let formHtml = '';
    if (isCode) {
      formHtml =
        '<div class="auth-box-head"><h2 class="auth-box-title">Имэйл баталгаажуулах</h2><p class="auth-box-desc"><strong>' + esc(state.otpEmail) + '</strong> хаяг руу илгээсэн 6 оронтой кодыг оруулна уу.</p></div>' +
        (state.otpError ? '<div class="alert-err" role="alert">' + esc(state.otpError) + '</div>' : '') +
        '<form id="otpVerifyForm" novalidate><div class="otp-grid" id="otpGrid">' +
          [0,1,2,3,4,5].map(i => '<input type="text" inputmode="numeric" pattern="[0-9]*" maxlength="1" class="otp-digit" data-idx="' + i + '" aria-label="Код ' + (i+1) + '">').join('') +
        '</div><button type="submit" class="btn btn-primary btn-lg btn-block" id="btnVerifyOtp"' + (state.otpBusy ? ' disabled' : '') + '>' +
          (state.otpBusy ? '<span class="spinner"></span>Шалгаж байна…' : 'Баталгаажуулж нэвтрэх') +
        '</button><div class="otp-meta-row"><button type="button" class="link-btn" id="btnBackOtp">← Мэдээлэл засах</button>' +
          '<button type="button" class="link-btn" id="btnResendOtp"' + (state.otpResendLeft > 0 ? ' disabled' : '') + '>' +
            (state.otpResendLeft > 0 ? ('Дахин авах (' + state.otpResendLeft + 'с)') : 'Код дахин авах') +
          '</button></div></form>';
    } else if (isLogin) {
      formHtml =
        '<div class="auth-box-head"><h2 class="auth-box-title">Платформд нэвтрэх</h2><p class="auth-box-desc">Бүртгэлтэй имэйл хаягаа оруулаад сургалтаа үргэлжлүүлнэ үү.</p></div>' +
        '<div class="seg-control" role="tablist"><button type="button" class="seg-btn active" data-tab="login" role="tab" aria-selected="true">Нэвтрэх</button><button type="button" class="seg-btn" data-tab="register" role="tab" aria-selected="false">Бүртгүүлэх</button></div>' +
        (state.otpError ? '<div class="alert-err" role="alert">' + esc(state.otpError) + '</div>' : '') +
        (state.loginNotFound ? '<div class="alert-info">Энэ имэйлээр бүртгэл олдсонгүй. <button type="button" class="link-btn" id="btnSwitchReg">Шинээр бүртгүүлэх →</button></div>' : '') +
        '<form id="loginEmailForm" novalidate><div class="field"><label class="field-label" for="authEmail">Имэйл хаяг</label>' +
          '<input id="authEmail" type="email" autocomplete="email" class="input' + (state.otpEmailError ? ' is-err' : '') + '" value="' + esc(state.otpEmail) + '" placeholder="name@example.com" required>' +
          (state.otpEmailError ? '<span class="field-err">' + esc(state.otpEmailError) + '</span>' : '') +
        '</div><button type="submit" class="btn btn-primary btn-lg btn-block" id="btnLoginSubmit"' + (state.otpBusy ? ' disabled' : '') + '>' +
          (state.otpBusy ? '<span class="spinner"></span>Нэвтэрч байна…' : 'Нэвтрэх') +
        '</button></form>';
    } else {
      formHtml =
        '<div class="auth-box-head"><h2 class="auth-box-title">Шинэ бүртгэл үүсгэх</h2><p class="auth-box-desc">Эхний удаа имэйлээр баталгаажуулаад бүх хичээлд нэвтэрнэ.</p></div>' +
        '<div class="seg-control" role="tablist"><button type="button" class="seg-btn" data-tab="login" role="tab" aria-selected="false">Нэвтрэх</button><button type="button" class="seg-btn active" data-tab="register" role="tab" aria-selected="true">Бүртгүүлэх</button></div>' +
        (state.otpError ? '<div class="alert-err" role="alert">' + esc(state.otpError) + '</div>' : '') +
        '<form id="regOtpForm" novalidate>' +
          '<div class="field"><label class="field-label" for="regName">Овог, нэр <span class="field-req">*</span></label><input id="regName" type="text" autocomplete="name" class="input' + (state.otpNameError ? ' is-err' : '') + '" value="' + esc(state.otpName) + '" placeholder="Жнь: Б. Болд" required>' + (state.otpNameError ? '<span class="field-err">' + esc(state.otpNameError) + '</span>' : '') + '</div>' +
          '<div class="field"><label class="field-label" for="regPhone">Утасны дугаар <span class="field-req">*</span></label><input id="regPhone" type="tel" inputmode="numeric" maxlength="8" class="input' + (state.otpPhoneError ? ' is-err' : '') + '" value="' + esc(state.otpPhone) + '" placeholder="88001122" required>' + (state.otpPhoneError ? '<span class="field-err">' + esc(state.otpPhoneError) + '</span>' : '') + '</div>' +
          '<div class="field"><label class="field-label" for="regEmail">Имэйл хаяг <span class="field-req">*</span></label><input id="regEmail" type="email" autocomplete="email" class="input' + (state.otpEmailError ? ' is-err' : '') + '" value="' + esc(state.otpEmail) + '" placeholder="name@example.com" required>' + (state.otpEmailError ? '<span class="field-err">' + esc(state.otpEmailError) + '</span>' : '') + '</div>' +
          '<button type="submit" class="btn btn-primary btn-lg btn-block" id="btnSendOtp"' + (state.otpBusy ? ' disabled' : '') + '>' +
            (state.otpBusy ? '<span class="spinner"></span>Код илгээж байна…' : 'Баталгаажуулах код авах') +
          '</button></form>';
    }

    const previousAuthTabs = captureAuthTabs();
    mainEl.innerHTML =
      '<div class="auth-split">' + showcaseHtml +
        '<section class="auth-panel">' +
          themeToggleHtml('theme-toggle-auth') +
          '<div class="auth-mobile-brand"><img src="assets/emblem.svg" width="28" height="28" alt="ТЦҮЗГ"><span>Төрийн цахим үйлчилгээний зохицуулалтын газар&nbsp;· Сургалтын сан</span></div>' +
          '<div class="auth-mobile-intro"><div class="auth-mobile-intro-kicker">Цахимаар нэн тэргүүнд</div><p class="auth-mobile-intro-title">Цахим ур чадварын видео сургалтын платформ</p></div>' +
          '<div class="auth-box"><div class="auth-card"><div class="auth-form-stage">' + formHtml + '</div>' +
            '<div class="auth-footer-row"><span class="auth-footer-org"><img class="auth-footer-emblem" src="assets/emblem.svg" width="19" height="19" alt="" aria-hidden="true"><span>ТЦҮЗГ · Цахим сургалт</span></span><button type="button" class="auth-staff-link" id="btnStaffGate">Админ нэвтрэх →</button></div>' +
          '</div></div>' +
        '</section>' +
      '</div>';

    mainEl.querySelectorAll('.seg-btn').forEach(btn => {
      btn.onclick = () => {
        state.gateTab = btn.dataset.tab;
        state.otpError = ''; state.otpEmailError = ''; state.otpNameError = ''; state.otpPhoneError = ''; state.loginNotFound = false;
        renderAuthGate();
      };
    });
    const swReg = $('#btnSwitchReg', mainEl);
    if (swReg) swReg.onclick = () => { state.gateTab = 'register'; state.loginNotFound = false; state.otpError = ''; renderAuthGate(); };
    const staffBtn = $('#btnStaffGate', mainEl);
    if (staffBtn) staffBtn.onclick = openAdminLoginModal;

    const loginForm = $('#loginEmailForm', mainEl);
    if (loginForm) {
      loginForm.onsubmit = async e => {
        e.preventDefault();
        const email = ($('#authEmail', mainEl).value || '').trim().toLowerCase();
        state.otpEmail = email; state.otpEmailError = ''; state.otpError = ''; state.loginNotFound = false;
        if (!validEmail(email)) { state.otpEmailError = 'Зөв имэйл хаяг оруулна уу.'; renderAuthGate(); return; }
        state.otpBusy = true; renderAuthGate();
        try {
          const res = await loginLearnerByEmail(email);
          state.otpBusy = false;
          if (!res || !res.ok) { state.loginNotFound = true; renderAuthGate(); return; }
          state.loadedData = false;
          toast('Тавтай морил!', 'ok');
          renderRoute();
        } catch (err) { state.otpBusy = false; state.otpError = authErrorMessage(err); renderAuthGate(); }
      };
    }

    const regForm = $('#regOtpForm', mainEl);
    if (regForm) {
      regForm.onsubmit = e => {
        e.preventDefault();
        state.otpName = ($('#regName', mainEl).value || '').trim();
        state.otpPhone = cleanDigits($('#regPhone', mainEl).value || '');
        state.otpEmail = ($('#regEmail', mainEl).value || '').trim().toLowerCase();
        requestEmailOtp(false);
      };
    }

    const otpForm = $('#otpVerifyForm', mainEl);
    if (otpForm) {
      const digits = Array.from(mainEl.querySelectorAll('.otp-digit'));
      digits.forEach((inp, idx) => {
        inp.oninput = () => {
          const v = inp.value.replace(/\D+/g, '');
          if (v.length > 1) {
            v.slice(0, 6).split('').forEach((ch, k) => { if (digits[k]) digits[k].value = ch; });
            if (digits[Math.min(5, v.length)]) digits[Math.min(5, v.length)].focus();
          } else {
            inp.value = v;
            if (v && digits[idx + 1]) digits[idx + 1].focus();
          }
          const full = digits.map(d => d.value).join('');
          if (full.length === 6) verifyEmailOtpCode(full);
        };
        inp.onkeydown = e => { if (e.key === 'Backspace' && !inp.value && digits[idx - 1]) digits[idx - 1].focus(); };
        inp.onpaste = e => {
          const txt = (e.clipboardData || window.clipboardData).getData('text').replace(/\D+/g, '').slice(0, 6);
          if (txt) { e.preventDefault(); txt.split('').forEach((ch, k) => { if (digits[k]) digits[k].value = ch; }); if (txt.length === 6) verifyEmailOtpCode(txt); }
        };
      });
      otpForm.onsubmit = e => { e.preventDefault(); verifyEmailOtpCode(digits.map(d => d.value).join('')); };
      const backBtn = $('#btnBackOtp', mainEl);
      if (backBtn) backBtn.onclick = () => { clearInterval(state.otpTimerId); state.otpStep = 'form'; state.otpError = ''; renderAuthGate(); };
      const resendBtn = $('#btnResendOtp', mainEl);
      if (resendBtn) resendBtn.onclick = () => requestEmailOtp(true);
    }
    const splitEl = mainEl.querySelector('.auth-split');
    if (previousAuthTabs && splitEl) splitEl.classList.add('auth-mobile-rerender');
    if (splitEl && !state.authHeroEntered && !previousAuthTabs && !prefersReducedMotion()) {
      splitEl.classList.add('auth-hero-enter');
      state.authHeroEntered = true;
    }
    if (isCode) {
      const stage = $('.auth-form-stage', mainEl);
      if (stage) stage.classList.add('otp-step-enter');
      const digits = Array.from(mainEl.querySelectorAll('.otp-digit'));
      digits.forEach(d => {
        d.addEventListener('input', () => {
          d.classList.toggle('is-filled', Boolean(d.value));
        });
      });
      if (state.otpError) {
        const otpRow = $('.otp-inputs', mainEl);
        if (otpRow) otpRow.classList.add('is-shake');
      }
    } else if (state.otpError || state.otpEmailError || state.otpNameError || state.otpPhoneError) {
      const firstErrField = $('.field-err', mainEl) || $('.alert-err:not([hidden])', mainEl);
      if (firstErrField && firstErrField.parentElement) firstErrField.parentElement.classList.add('is-shake');
    }
    bindHeroParallax($('.auth-showcase', mainEl));
    if (window.V24Kit && !previousAuthTabs) window.V24Kit.applyKineticHeadlines(mainEl);
    setupAuthTabs(previousAuthTabs);
  }

  function renderThumbHtml(sys, opts = {}) {
    const hasPoster = Boolean(sys.poster_url && String(sys.poster_url).trim());
    const media = hasPoster
      ? '<img src="' + esc(sys.poster_url) + '" alt="' + esc(sys.title) + '" loading="lazy">'
      : renderCategoryThumbSvg(sys.category, opts);
    if (opts.mini) return media;
    const pct = opts.pct || 0;
    const done = Boolean(opts.done);
    return media +
      '<div class="thumb-play" aria-hidden="true">' + ICO.play + '</div>' +
      (sys.category ? '<span class="thumb-cat">' + esc(sys.category) + '</span>' : '') +
      (sys.duration ? '<span class="thumb-dur tnum">' + esc(sys.duration) + '</span>' : '') +
      (pct > 0 ? '<div class="thumb-prog"><div class="thumb-prog-fill' + (done ? ' done' : '') + '" style="width:' + Math.min(100, pct) + '%"></div></div>' : '');
  }

  function ratingPillHtml(sysId) {
    const s = getRatingSummary(sysId);
    if (!s) return '';
    return '<span class="rating-pill tnum" title="Дундаж үнэлгээ · ' + s.rating_count + ' үнэлгээ">' + starIcon(11, 'on') + fmtAvg(s.avg_rating) + '</span>';
  }
  function lessonRatingMetaHtml(sysId) {
    const s = getRatingSummary(sysId);
    if (!s) return '';
    return '<span class="meta-sep">·</span><span class="lesson-rating-meta tnum" title="Дундаж үнэлгээ">' + starIcon(13, 'on') + '<b>' + fmtAvg(s.avg_rating) + '</b><span class="rating-count">(' + s.rating_count + ')</span></span>';
  }

  function renderCatalog() {
    const activeSystems = state.systems.filter(s => s.is_active !== false);
    const totalCount = activeSystems.length;
    let doneCount = 0, totalSpentMs = 0, resumeCandidate = null;
    for (const s of activeSystems) {
      const act = state.activityMap[s.id];
      const done = isLessonCompleted(act);
      const pct = getLessonPct(s.id, act);
      if (done) doneCount++;
      if (act && act.spent_ms) totalSpentMs += Number(act.spent_ms) || 0;
      const info = getLessonResumeInfo(s.id, act);
      if (!done && (info.pos > 0 || pct > 0)) {
        if (!resumeCandidate || info.updatedAt > resumeCandidate.updatedAt) {
          resumeCandidate = { sys: s, pos: info.pos, dur: info.dur || parseDurationLabelToSec(s.duration), pct, updatedAt: info.updatedAt };
        }
      }
    }
    const overallPct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

    const catCounts = new Map();
    for (const s of activeSystems) { const c = (s.category || 'Ерөнхий').trim(); catCounts.set(c, (catCounts.get(c) || 0) + 1); }
    const categories = ['Бүгд', ...Array.from(catCounts.keys())];
    if (!categories.includes(state.category)) state.category = 'Бүгд';

    const q = state.search.trim().toLowerCase();
    let filtered = activeSystems.filter(s => {
      if (state.category !== 'Бүгд' && (s.category || 'Ерөнхий').trim() !== state.category) return false;
      if (!q) return true;
      const hay = [s.title, s.category, s.description, ...(Array.isArray(s.steps) ? s.steps : [])].join(' ').toLowerCase();
      return hay.includes(q);
    });
    if (state.sort === 'unfinished') {
      filtered = [...filtered].sort((a, b) => {
        const da = isLessonCompleted(state.activityMap[a.id]) ? 1 : 0;
        const db = isLessonCompleted(state.activityMap[b.id]) ? 1 : 0;
        return da !== db ? (da - db) : ((a.sort_order ?? 0) - (b.sort_order ?? 0));
      });
    } else if (state.sort === 'newest') {
      filtered = [...filtered].sort((a, b) => Date.parse(b.created_at || 0) - Date.parse(a.created_at || 0));
    }

    const ringR = 23;
    const ringC = +(2 * Math.PI * ringR).toFixed(2);
    const ringTarget = +(ringC * (1 - overallPct / 100)).toFixed(2);
    const allDone = totalCount > 0 && doneCount === totalCount;

    let overviewRightHtml = '';
    if (resumeCandidate) {
      overviewRightHtml =
        '<div class="overview-action is-clickable" id="continueBar" role="button" tabindex="0" data-slug="' + esc(resumeCandidate.sys.slug) + '">' +
          '<div class="continue-thumb">' + renderThumbHtml(resumeCandidate.sys, { mini: true }) + '</div>' +
          '<div class="continue-info">' +
            '<div class="continue-kicker">Үргэлжлүүлэн үзэх</div>' +
            '<div class="continue-title">' + esc(resumeCandidate.sys.title) + '</div>' +
            '<div class="continue-meta tnum"><span>' + formatTimestamp(resumeCandidate.pos) + (resumeCandidate.dur > 0 ? ' / ' + formatTimestamp(resumeCandidate.dur) : '') + ' · ' + resumeCandidate.pct + '%</span>' +
              '<div class="progress-track"><div class="progress-fill" style="width:' + resumeCandidate.pct + '%"></div></div></div>' +
          '</div>' +
          '<div class="continue-cta"><span class="btn btn-primary btn-sm">Үргэлжлүүлэх →</span></div>' +
        '</div>';
    } else if (allDone) {
      overviewRightHtml =
        '<div class="overview-action is-complete">' +
          '<div class="complete-badge-ico" aria-hidden="true">' +
            '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path class="complete-check-path" d="M5 13l4 4L19 7"/></svg>' +
          '</div>' +
          '<div class="continue-info">' +
            '<div class="continue-kicker done">Бүрэн гүйцэтгэсэн</div>' +
            '<div class="continue-title">Бүх хичээлийг амжилттай дуусгалаа</div>' +
            '<div class="continue-meta tnum"><span>Нийт ' + totalCount + ' хичээл · ' + formatShortMinutesMs(totalSpentMs) + ' суралцсан</span></div>' +
          '</div>' +
        '</div>';
    } else if (totalCount > 0) {
      const firstSys = activeSystems[0];
      overviewRightHtml =
        '<div class="overview-action is-clickable" id="continueBar" role="button" tabindex="0" data-slug="' + esc(firstSys.slug) + '">' +
          '<div class="continue-thumb">' + renderThumbHtml(firstSys, { mini: true }) + '</div>' +
          '<div class="continue-info">' +
            '<div class="continue-kicker">Эхний хичээлээ эхлүүлэх</div>' +
            '<div class="continue-title">' + esc(firstSys.title) + '</div>' +
            '<div class="continue-meta tnum"><span>' + esc(firstSys.category || 'Ерөнхий') + (firstSys.duration ? ' · ' + esc(firstSys.duration) : '') + '</span></div>' +
          '</div>' +
          '<div class="continue-cta"><span class="btn btn-primary btn-sm">Эхлүүлэх →</span></div>' +
        '</div>';
    } else {
      overviewRightHtml =
        '<div class="overview-action">' +
          '<div class="continue-info">' +
            '<div class="continue-kicker">Сургалтын төлөв</div>' +
            '<div class="continue-title">Шинэ хичээлүүд удахгүй нэмэгдэнэ</div>' +
            '<div class="continue-meta"><span>ТЦҮЗГ-ын видео сургалтын сан бэлтгэгдэж байна.</span></div>' +
          '</div>' +
        '</div>';
    }

    const overviewBandHtml =
      '<section class="overview-band" aria-label="Сургалтын явцын самбар">' +
        '<div class="overview-progress">' +
          '<div class="progress-ring-wrap">' +
            '<svg class="progress-ring-svg" viewBox="0 0 56 56" aria-hidden="true">' +
              '<circle class="progress-ring-track" cx="28" cy="28" r="' + ringR + '"/>' +
              '<circle class="progress-ring-fill' + (allDone ? ' done' : '') + '" id="catalogProgressRing" cx="28" cy="28" r="' + ringR + '" stroke-dasharray="' + ringC + '" stroke-dashoffset="' + ringC + '" data-target-offset="' + ringTarget + '"/>' +
            '</svg>' +
            '<span class="progress-ring-val tnum" id="catalogPctVal">' + overallPct + '%</span>' +
          '</div>' +
          '<div class="overview-progress-text">' +
            '<div class="overview-label">Сургалтын явц</div>' +
            '<div class="overview-headline tnum"><span id="catalogDoneVal">' + doneCount + '</span> / ' + totalCount + ' хичээл дууссан</div>' +
            '<div class="overview-sub tnum">Нийт ' + formatShortMinutesMs(totalSpentMs) + ' үзсэн</div>' +
          '</div>' +
        '</div>' +
        overviewRightHtml +
        '<div class="overview-stats' + (allDone ? ' is-complete' : '') + '">' +
          '<div class="overview-stats-top"><span class="overview-label">Дууссан хичээл</span>' +
            '<span class="overview-stats-ico" aria-hidden="true"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 13l4 4L19 7"/></svg></span></div>' +
          '<div class="overview-stats-val tnum"><span id="catalogStatsDoneVal">' + doneCount + '</span><span class="overview-stats-den"> / ' + totalCount + '</span></div>' +
          '<div class="overview-stats-bar" aria-hidden="true"><span id="catalogStatsBarFill"></span></div>' +
          '<div class="overview-sub tnum">' + (totalCount === 0 ? 'Хичээл хүлээгдэж байна' : (allDone ? 'Бүх хичээл дууссан' : ('Үлдсэн ' + Math.max(0, totalCount - doneCount) + ' хичээл · ' + formatShortMinutesMs(totalSpentMs)))) + '</div>' +
        '</div>' +
      '</section>';

    const getFilteredSystems = () => {
      const q2 = state.search.trim().toLowerCase();
      let list = activeSystems.filter(s => {
        if (state.category !== 'Бүгд' && (s.category || 'Ерөнхий').trim() !== state.category) return false;
        if (!q2) return true;
        const hay = [s.title, s.category, s.description, ...(Array.isArray(s.steps) ? s.steps : [])].join(' ').toLowerCase();
        return hay.includes(q2);
      });
      if (state.sort === 'unfinished') {
        list = [...list].sort((a, b) => {
          const da = isLessonCompleted(state.activityMap[a.id]) ? 1 : 0;
          const db = isLessonCompleted(state.activityMap[b.id]) ? 1 : 0;
          return da !== db ? (da - db) : ((a.sort_order ?? 0) - (b.sort_order ?? 0));
        });
      } else if (state.sort === 'newest') {
        list = [...list].sort((a, b) => Date.parse(b.created_at || 0) - Date.parse(a.created_at || 0));
      }
      return list;
    };

    const buildGridHtml = (list, isFlip = false) => list.length
      ? '<div class="lesson-grid">' + list.map((s, idx) => {
          const act = state.activityMap[s.id];
          const done = isLessonCompleted(act);
          const pct = getLessonPct(s.id, act);
          const statusCls = done ? 'done' : (pct > 0 ? 'prog' : '');
          const statusTxt = done ? 'Дууссан' : (pct > 0 ? (pct + '% үзсэн') : 'Шинэ');
          const hasPdf = Boolean(s.guide_pdf_url);
          const staggerMs = Math.min(idx * 42, 260);
          return '<article class="lesson-card' + (isFlip ? ' flip-ready' : '') + '" style="--stagger:' + staggerMs + 'ms" tabindex="0" role="link" data-slug="' + esc(s.slug) + '">' +
            '<div class="lesson-thumb"' + (state.transitionSlug === s.slug ? ' data-vt-hero="1" style="view-transition-name:lesson-hero"' : '') + '>' + renderThumbHtml(s, { pct, done }) + '</div>' +
            '<div class="lesson-body">' +
              '<div class="lesson-status-row"><span class="status-dot-label ' + statusCls + ' tnum"><span class="status-dot"></span>' + statusTxt + '</span></div>' +
              '<h2 class="lesson-card-title">' + esc(s.title) + '</h2>' +
              '<p class="lesson-card-desc">' + esc(s.description || 'Алхамчилсан видео заавар') + '</p>' +
              '<div class="lesson-card-foot"><span class="card-foot-left">' + (done ? '<span class="cert-chip">Гэрчилгээтэй</span>' : '') + (hasPdf ? '<span class="pdf-chip">' + ICO.pdf + ' PDF гарын авлага</span>' : '') + ratingPillHtml(s.id) + '</span><span class="card-cue">Үзэх →</span></div>' +
            '</div>' +
          '</article>';
        }).join('') + '</div>'
      : '<div class="empty-box">' + renderEmptyStateSvg(totalCount > 0) + '<h3>' + (totalCount === 0 ? 'Одоогоор хичээл нэмэгдээгүй байна' : 'Хайлтад тохирох хичээл олдсонгүй') + '</h3><p>' + (totalCount === 0 ? 'Удахгүй шинэ видео сургалтууд байрших болно.' : 'Өөр түлхүүр үг эсвэл ангилал сонгож үзнэ үү.') + '</p>' + (totalCount > 0 ? '<button type="button" class="btn btn-secondary" id="btnResetFilters">Шүүлтүүр цэвэрлэх</button>' : '') + '</div>';

    const newestSorted = [...activeSystems].sort((a, b) => Date.parse(b.created_at || 0) - Date.parse(a.created_at || 0));
    const featuredSys = newestSorted.find(s => !resumeCandidate || s.id !== resumeCandidate.sys.id) || newestSorted[0] || null;
    let featuredHtml = '';
    if (featuredSys) {
      const fAct = state.activityMap[featuredSys.id];
      const fDone = isLessonCompleted(fAct);
      const fPct = getLessonPct(featuredSys.id, fAct);
      const fSrc = parseVideoSource(featuredSys.video_url);
      const fStepsCnt = Array.isArray(featuredSys.steps) ? featuredSys.steps.length : 0;
      const fHasPdf = Boolean(featuredSys.guide_pdf_url);
      featuredHtml =
        '<section class="featured-bento" id="featuredLessonCard" role="link" tabindex="0" data-slug="' + esc(featuredSys.slug) + '" aria-label="Онцлох хичээл: ' + esc(featuredSys.title) + '">' +
          '<div class="featured-media"' + (state.transitionSlug === featuredSys.slug ? ' data-vt-hero="1" style="view-transition-name:lesson-hero"' : '') + '>' +
            '<span class="featured-pill"><span class="featured-pill-dot"></span>Онцлох хичээл</span>' +
            renderThumbHtml(featuredSys, { pct: fPct, done: fDone }) +
            (fSrc.kind === 'video' ? '<video class="featured-preview-video" muted loop playsinline preload="none" data-preview-src="' + esc(fSrc.src) + '"></video>' : '') +
          '</div>' +
          '<div class="featured-body">' +
            '<div class="featured-cat">' + esc(featuredSys.category || 'Ерөнхий') + (featuredSys.duration ? ' · ' + esc(featuredSys.duration) : '') + '</div>' +
            '<h2 class="featured-title">' + esc(featuredSys.title) + '</h2>' +
            '<p class="featured-desc">' + esc(featuredSys.description || 'Алхамчилсан видео заавар болон практик зөвлөмж.') + '</p>' +
            '<div class="featured-meta tnum">' +
              (fStepsCnt ? '<span>' + fStepsCnt + ' алхам</span>' : '') +
              (fHasPdf ? '<span class="pdf-chip">' + ICO.pdf + ' PDF гарын авлага</span>' : '') +
              (fDone ? '<span class="cert-chip">Гэрчилгээтэй</span>' : '') +
              ratingPillHtml(featuredSys.id) +
            '</div>' +
            '<div class="featured-cta-row"><span class="btn btn-primary btn-sm">' + ICO.playSm + ' Хичээл үзэх</span></div>' +
          '</div>' +
        '</section>';
    }

    mainEl.innerHTML =
      '<div class="page-wrap">' +
        '<div class="catalog-head">' +
          '<div class="catalog-title-group"><h1 class="catalog-title">Сургалтын сан</h1><span class="catalog-count tnum">' + totalCount + ' хичээл</span></div>' +
        '</div>' +
        overviewBandHtml +
        featuredHtml +
        '<div class="filter-toolbar">' +
          '<div class="cat-tabs" id="catTabs" role="tablist" aria-label="Ангилал">' +
            categories.map(c => {
              const cnt = c === 'Бүгд' ? totalCount : (catCounts.get(c) || 0);
              return '<button type="button" class="cat-pill' + (state.category === c ? ' active' : '') + '" data-cat="' + esc(c) + '">' + esc(c) + ' <span class="cat-pill-cnt">' + cnt + '</span></button>';
            }).join('') +
          '</div>' +
          '<div class="filter-controls">' +
            '<div class="search-wrap" id="searchWrap">' + ICO.search + '<input type="search" class="search-input" id="catSearch" placeholder="Хичээл хайх…" value="' + esc(state.search) + '" aria-label="Хичээл хайх">' +
              '<button type="button" class="search-clear" id="btnClearSearch" aria-label="Цэвэрлэх"' + (state.search ? '' : ' hidden') + '>×</button>' +
              '<span class="search-kbd" id="searchKbd"' + (state.search ? ' hidden' : '') + '>/</span>' +
            '</div>' +
            '<select class="sort-select" id="catSort" aria-label="Эрэмбэлэх">' +
              '<option value="order"' + (state.sort === 'order' ? ' selected' : '') + '>Дарааллаар</option>' +
              '<option value="unfinished"' + (state.sort === 'unfinished' ? ' selected' : '') + '>Дуусаагүй нь эхэнд</option>' +
              '<option value="newest"' + (state.sort === 'newest' ? ' selected' : '') + '>Шинээр нэмэгдсэн</option>' +
            '</select>' +
          '</div>' +
        '</div>' +
        '<div id="catalogGridSlot">' + buildGridHtml(filtered, false) + '</div>' +
      '</div>';

    const ringEl = $('#catalogProgressRing', mainEl);
    const barFill = $('#catalogStatsBarFill', mainEl);
    if (ringEl || barFill) {
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (ringEl && ringEl.isConnected) ringEl.style.strokeDashoffset = ringEl.dataset.targetOffset;
        if (barFill && barFill.isConnected) barFill.style.transform = 'scaleX(' + (overallPct / 100).toFixed(4) + ')';
      }));
    }
    animateCountUp($('#catalogPctVal', mainEl), overallPct, { suffix: '%', duration: 680 });
    animateCountUp($('#catalogDoneVal', mainEl), doneCount, { duration: 540 });
    animateCountUp($('#catalogStatsDoneVal', mainEl), doneCount, { duration: 540 });

    const openLessonFromEl = (slug, thumbEl) => {
      state.transitionSlug = slug;
      if (thumbEl && typeof document.startViewTransition === 'function' && !prefersReducedMotion()) {
        thumbEl.style.viewTransitionName = 'lesson-hero';
        thumbEl.setAttribute('data-vt-hero', '1');
      }
      location.hash = '#/lesson/' + encodeURIComponent(slug);
    };

    if (window.V24Kit) window.V24Kit.applyKineticHeadlines(mainEl);
    const featCard = $('#featuredLessonCard', mainEl);
    if (featCard) {
      const goFeat = () => openLessonFromEl(featCard.dataset.slug, $('.featured-media', featCard));
      featCard.onclick = goFeat;
      featCard.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); goFeat(); } };
      const pVid = $('.featured-preview-video', featCard);
      if (pVid) {
        featCard.addEventListener('pointerenter', e => {
          if ((e.pointerType && e.pointerType !== 'mouse') || prefersReducedMotion()) return;
          if (!pVid.getAttribute('src') && pVid.dataset.previewSrc) pVid.src = pVid.dataset.previewSrc;
          featCard.classList.add('is-previewing');
          pVid.play().catch(() => {});
        }, { passive: true });
        featCard.addEventListener('pointerleave', () => {
          featCard.classList.remove('is-previewing');
          try { pVid.pause(); pVid.currentTime = 0; } catch (_) {}
        }, { passive: true });
      }
    }
    const contBar = $('#continueBar', mainEl);
    if (contBar) {
      const go = () => openLessonFromEl(contBar.dataset.slug, $('.continue-thumb', contBar));
      contBar.onclick = go;
      contBar.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } };
    }

    const gridSlot = $('#catalogGridSlot', mainEl);
    const bindCards = () => {
      if (!gridSlot) return;
      gridSlot.querySelectorAll('.lesson-card').forEach(card => {
        const go = () => openLessonFromEl(card.dataset.slug, $('.lesson-thumb', card));
        card.onclick = go;
        card.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } };
      });
      bindCardTilt(gridSlot);
      const resetBtn = $('#btnResetFilters', gridSlot);
      if (resetBtn) resetBtn.onclick = () => {
        state.search = ''; state.category = 'Бүгд'; state.sort = 'order';
        if (searchEl) searchEl.value = '';
        if (sortEl) sortEl.value = 'order';
        syncSearchAffordance();
        syncCatPills(true);
        syncCatalogHash();
        updateGridWithFlip();
      };
    };

    const updateGridWithFlip = () => {
      if (!gridSlot) return;
      const prevRects = new Map();
      gridSlot.querySelectorAll('.lesson-card[data-slug]').forEach(c => {
        prevRects.set(c.dataset.slug, c.getBoundingClientRect());
      });
      const nextList = getFilteredSystems();
      const cntBadge = $('.catalog-count', mainEl);
      if (cntBadge) {
        const label = nextList.length === totalCount ? (totalCount + ' хичээл') : (nextList.length + ' / ' + totalCount + ' хичээл');
        if (cntBadge.textContent !== label) {
          cntBadge.textContent = label;
          cntBadge.classList.remove('is-bumped');
          void cntBadge.offsetWidth;
          cntBadge.classList.add('is-bumped');
        }
      }
      gridSlot.innerHTML = buildGridHtml(nextList, true);
      bindCards();
      if (prefersReducedMotion()) return;
      let enterIdx = 0;
      gridSlot.querySelectorAll('.lesson-card[data-slug]').forEach(card => {
        const prev = prevRects.get(card.dataset.slug);
        if (prev) {
          const cur = card.getBoundingClientRect();
          const dx = prev.left - cur.left;
          const dy = prev.top - cur.top;
          if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
            card.style.transition = 'none';
            card.style.transform = 'translate3d(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px,0)';
            requestAnimationFrame(() => {
              card.style.transition = 'transform 360ms var(--ease-out), box-shadow 280ms var(--ease-out), border-color 240ms ease';
              card.style.transform = '';
              setTimeout(() => { card.style.transition = ''; }, 380);
            });
          }
        } else {
          card.style.setProperty('--stagger', Math.min(enterIdx++ * 36, 220) + 'ms');
          card.classList.add('card-entering');
        }
      });
    };

    const catTabs = $('#catTabs', mainEl);
    const catLiquid = initLiquidIndicator(catTabs, '.cat-pill', { variant: 'accent', mode: 'pill' });
    const syncCatPills = (animate) => {
      let activeBtn = null;
      mainEl.querySelectorAll('.cat-pill').forEach(b => {
        const isAct = b.dataset.cat === state.category;
        b.classList.toggle('active', isAct);
        if (isAct) activeBtn = b;
      });
      if (catLiquid && activeBtn) catLiquid.moveTo(activeBtn, animate);
    };
    mainEl.querySelectorAll('.cat-pill').forEach(btn => {
      btn.onclick = () => {
        if (state.category === btn.dataset.cat) return;
        state.category = btn.dataset.cat;
        syncCatPills(true);
        syncCatalogHash();
        updateGridWithFlip();
      };
    });

    const sortEl = $('#catSort', mainEl);
    if (sortEl) sortEl.onchange = () => { state.sort = sortEl.value; syncCatalogHash(); updateGridWithFlip(); };
    const searchEl = $('#catSearch', mainEl);
    const clearBtn = $('#btnClearSearch', mainEl);
    const kbdEl = $('#searchKbd', mainEl);
    const syncSearchAffordance = () => {
      const hasVal = Boolean(state.search);
      if (clearBtn) clearBtn.hidden = !hasVal;
      if (kbdEl) kbdEl.hidden = hasVal;
    };
    if (searchEl) {
      let timer = null;
      searchEl.oninput = () => {
        clearTimeout(timer);
        const val = searchEl.value;
        timer = setTimeout(() => {
          state.search = val;
          syncSearchAffordance();
          syncCatalogHash();
          updateGridWithFlip();
        }, 160);
      };
    }
    if (clearBtn) clearBtn.onclick = () => {
      state.search = '';
      if (searchEl) { searchEl.value = ''; searchEl.focus(); }
      syncSearchAffordance();
      syncCatalogHash();
      updateGridWithFlip();
    };
    bindCards();

    const onKey = e => {
      if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes((document.activeElement && document.activeElement.tagName) || '')) {
        const inp = $('#catSearch', mainEl);
        if (inp) { e.preventDefault(); inp.focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    state.cleanups.push(() => document.removeEventListener('keydown', onKey));
  }


  function ratingStarsHtml(selected, attr) {
    let h = '';
    for (let i = 1; i <= 5; i++) {
      h += '<button type="button" class="rate-star' + (i <= selected ? ' on' : '') + '" ' + attr + '="' + i + '" role="radio" aria-checked="' + (i === selected ? 'true' : 'false') + '" aria-label="' + i + ' од — ' + RATING_LABELS[i] + '" tabindex="' + ((selected ? i === selected : i === 1) ? '0' : '-1') + '">' +
        '<svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true"><path d="' + STAR_PATH + '"/></svg></button>';
    }
    return h;
  }
  function ratingLabelText(v, saved) {
    if (!v) return 'Одоо дарж үнэлнэ үү';
    return v + ' — ' + RATING_LABELS[v] + (saved ? ' · Таны үнэлгээ' : '');
  }

  function renderRatingCardHtml(sysId) {
    const mine = state.myRatings[sysId] || null;
    const sel = mine ? Number(mine.rating) || 0 : 0;
    const sum = getRatingSummary(sysId);
    return '<section class="rating-card" id="ratingCard" aria-labelledby="ratingCardTitle">' +
      '<div class="rating-card-head">' +
        '<div><h3 class="rating-card-title" id="ratingCardTitle">Энэ хичээлийг үнэлэх</h3>' +
        '<p class="rating-card-sub">Таны үнэлгээ сургалтын чанарыг сайжруулахад тусална.</p></div>' +
        '<span class="rating-card-avg tnum" id="ratingCardAvg">' + (sum ? starIcon(13, 'on') + '<b>' + fmtAvg(sum.avg_rating) + '</b><span class="rating-count">(' + sum.rating_count + ')</span>' : '<span class="rating-count">Одоогоор үнэлгээгүй</span>') + '</span>' +
      '</div>' +
      '<div class="rating-stars-row">' +
        '<div class="rate-stars" id="rateStars" role="radiogroup" aria-label="5 одтой үнэлгээ" data-selected="' + sel + '">' + ratingStarsHtml(sel, 'data-rate') + '</div>' +
        '<span class="rate-label tnum' + (sel ? ' has-val' : '') + '" id="rateLabel" aria-live="polite">' + esc(ratingLabelText(sel, Boolean(mine))) + '</span>' +
      '</div>' +
      '<div class="rating-comment">' +
        '<textarea id="ratingComment" class="textarea" rows="2" maxlength="2000" placeholder="Санал хүсэлтээ бичих (заавал биш)…">' + esc(mine && mine.comment ? mine.comment : '') + '</textarea>' +
        '<div class="rating-comment-foot"><span class="field-hint" id="ratingSavedHint">' + (mine ? 'Та өмнө нь үнэлсэн. Хүсвэл шинэчилж болно.' : '') + '</span>' +
        '<button type="button" class="btn btn-primary btn-sm" id="btnSubmitRating"' + (sel ? '' : ' disabled') + '>' + (mine ? 'Үнэлгээ шинэчлэх' : 'Үнэлгээ илгээх') + '</button></div>' +
      '</div>' +
    '</section>';
  }

  function refreshRatingDisplays(sysId) {
    const slot = $('#lessonRatingMetaSlot', mainEl);
    if (slot) slot.innerHTML = lessonRatingMetaHtml(sysId);
    const avg = $('#ratingCardAvg', mainEl);
    if (avg) {
      const sum = getRatingSummary(sysId);
      avg.innerHTML = sum ? starIcon(13, 'on') + '<b>' + fmtAvg(sum.avg_rating) + '</b><span class="rating-count">(' + sum.rating_count + ')</span>' : '<span class="rating-count">Одоогоор үнэлгээгүй</span>';
    }
  }

  function paintStars(container, value, attr) {
    if (!container) return;
    container.querySelectorAll('[' + attr + ']').forEach(b => {
      const i = Number(b.getAttribute(attr));
      b.classList.toggle('on', i <= value);
      if (attr === 'data-rate') {
        b.setAttribute('aria-checked', i === Number(container.dataset.selected) ? 'true' : 'false');
        b.tabIndex = (Number(container.dataset.selected) ? i === Number(container.dataset.selected) : i === 1) ? 0 : -1;
      }
    });
  }

  function bindRatingCard(sys) {
    const group = $('#rateStars', mainEl);
    if (!group) return;
    const label = $('#rateLabel', mainEl);
    const btn = $('#btnSubmitRating', mainEl);
    const commentEl = $('#ratingComment', mainEl);
    const waveStars = (container, upto, attr) => {
      if (!container || prefersReducedMotion()) return;
      container.querySelectorAll('[' + attr + ']').forEach(s => {
        const i = Number(s.getAttribute(attr));
        s.style.setProperty('--star-i', String(Math.max(0, i - 1)));
        s.classList.remove('wave');
        if (i <= upto) { void s.offsetWidth; s.classList.add('wave'); }
      });
    };
    const setSelected = (v, pop) => {
      group.dataset.selected = String(v);
      paintStars(group, v, 'data-rate');
      if (label) { label.textContent = ratingLabelText(v, false); label.classList.toggle('has-val', v > 0); }
      if (btn) btn.disabled = !(v >= 1);
      if (pop) {
        waveStars(group, v, 'data-rate');
        const b = group.querySelector('[data-rate="' + v + '"]');
        if (b) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
      }
    };
    group.querySelectorAll('[data-rate]').forEach(b => {
      const v = Number(b.dataset.rate);
      b.onmouseenter = () => { paintStars(group, v, 'data-rate'); waveStars(group, v, 'data-rate'); if (label) { label.textContent = ratingLabelText(v, false); label.classList.add('has-val'); } };
      b.onclick = () => setSelected(v, true);
      b.onkeydown = e => {
        const cur = Number(group.dataset.selected) || 0;
        let next = null;
        if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = Math.min(5, (cur || 0) + 1);
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = Math.max(1, (cur || 1) - 1);
        if (next) { e.preventDefault(); setSelected(next, true); const nb = group.querySelector('[data-rate="' + next + '"]'); if (nb) nb.focus(); }
      };
    });
    group.onmouseleave = () => {
      const sel = Number(group.dataset.selected) || 0;
      paintStars(group, sel, 'data-rate');
      if (label) { label.textContent = ratingLabelText(sel, Boolean(state.myRatings[sys.id]) && sel === Number(state.myRatings[sys.id].rating)); label.classList.toggle('has-val', sel > 0); }
    };

    const openCard = (preselect) => {
      state.lessonDetailTab = 'overview';
      let ovBtn = null;
      mainEl.querySelectorAll('.detail-tab').forEach(b => {
        const isOv = b.dataset.dtab === 'overview';
        b.classList.toggle('active', isOv);
        if (isOv) ovBtn = b;
      });
      const dt = $('.detail-tabs', mainEl);
      if (dt && dt._liquidMoveTo && ovBtn) dt._liquidMoveTo(ovBtn, true);
      const po = $('#paneOverview', mainEl); if (po) po.hidden = false;
      const pp = $('#panePdf', mainEl); if (pp) pp.hidden = true;
      const pq = $('#paneQa', mainEl); if (pq) pq.hidden = true;
      if (preselect) setSelected(preselect, true);
      const card = $('#ratingCard', mainEl);
      if (card) {
        card.scrollIntoView({ behavior: 'smooth', block: 'center' });
        card.classList.remove('highlight'); void card.offsetWidth; card.classList.add('highlight');
        setTimeout(() => card.classList.remove('highlight'), 1800);
      }
    };
    bindRatingCard.openCard = openCard;

    if (btn) btn.onclick = async () => {
      const v = Number(group.dataset.selected) || 0;
      if (v < 1 || v > 5) { toast('Эхлээд 1–5 одоор үнэлнэ үү', 'err'); return; }
      const comment = (commentEl ? commentEl.value : '').trim();
      const prevMine = state.myRatings[sys.id] ? { ...state.myRatings[sys.id] } : null;
      const prevSum = state.ratingSummaries[sys.id] ? { ...state.ratingSummaries[sys.id] } : null;
      // optimistic update
      const base = prevSum || { avg_rating: 0, rating_count: 0 };
      let nCount = base.rating_count, nAvg;
      if (prevMine) {
        nAvg = nCount > 0 ? ((base.avg_rating * nCount) - (Number(prevMine.rating) || 0) + v) / nCount : v;
      } else {
        nCount = base.rating_count + 1;
        nAvg = ((base.avg_rating * base.rating_count) + v) / nCount;
      }
      state.ratingSummaries[sys.id] = { avg_rating: Math.round(nAvg * 100) / 100, rating_count: nCount };
      state.myRatings[sys.id] = { ...(prevMine || {}), system_id: sys.id, rating: v, comment: comment || null };
      refreshRatingDisplays(sys.id);
      setBtnBusy(btn, true, 'Хадгалж байна…');
      try {
        let saved = null, summary = null;
        if (state.learnerToken) {
          const { data, error } = await sb.rpc('learner_submit_rating', { p_token: state.learnerToken, p_system_id: sys.id, p_rating: v, p_comment: comment || null });
          if (error || !data || !data.ok) throw error || new Error((data && data.reason) || 'rating_failed');
          saved = data.rating; summary = data.summary;
        } else if (state.authUser) {
          const sess = state.phoneSession || {};
          const { data, error } = await sb.from('training_ratings').upsert({
            system_id: sys.id, user_id: state.authUser.id, rating: v, comment: comment || null,
            learner_name: state.isAdmin ? 'Админ' : (sess.name || null), learner_email: sess.email || state.authUser.email || null,
            updated_at: new Date().toISOString()
          }, { onConflict: 'system_id,user_id' }).select('*').single();
          if (error) throw error;
          saved = data;
          await loadRatingSummaries();
        } else {
          throw new Error('no_identity');
        }
        if (saved) state.myRatings[sys.id] = saved;
        if (summary && summary.system_id) state.ratingSummaries[sys.id] = { avg_rating: Number(summary.avg_rating) || 0, rating_count: Number(summary.rating_count) || 0 };
        refreshRatingDisplays(sys.id);
        btn.dataset.origHtml = 'Үнэлгээ шинэчлэх';
        btn.textContent = 'Үнэлгээ шинэчлэх';
        if (label) label.textContent = ratingLabelText(v, true);
        const hint = $('#ratingSavedHint', mainEl); if (hint) hint.textContent = 'Та өмнө нь үнэлсэн. Хүсвэл шинэчилж болно.';
        const prompt = $('#ratingPrompt', mainEl); if (prompt) dismissRatingPrompt(prompt);
        spawnSparkleBurst(group, { palette: 'gold', count: 16, spread: 48 });
        toast('Үнэлгээ хадгалагдлаа — баярлалаа!', 'ok');
      } catch (_) {
        if (prevMine) state.myRatings[sys.id] = prevMine; else delete state.myRatings[sys.id];
        if (prevSum) state.ratingSummaries[sys.id] = prevSum; else delete state.ratingSummaries[sys.id];
        refreshRatingDisplays(sys.id);
        toast('Үнэлгээ хадгалахад алдаа гарлаа', 'err');
      } finally {
        setBtnBusy(btn, false);
      }
    };
  }

  function dismissRatingPrompt(el) {
    if (!el || el.classList.contains('leaving')) return;
    el.classList.add('leaving');
    setTimeout(() => { if (el.parentNode) el.parentNode.innerHTML = ''; }, 220);
  }

  function showRatingPrompt(sys) {
    if (state.myRatings[sys.id] || state.ratingPrompted[sys.id]) return;
    const slot = $('#ratingPromptSlot', mainEl);
    if (!slot || slot.querySelector('#ratingPrompt')) return;
    state.ratingPrompted[sys.id] = true;
    slot.innerHTML = '<div class="rating-prompt" id="ratingPrompt" role="status">' +
      '<span class="rating-prompt-ico">' + starIcon(16, 'on') + '</span>' +
      '<span class="rating-prompt-text">Хичээл дууслаа — та 5 одоор үнэлгээ үлдээнэ үү</span>' +
      '<span class="prompt-stars" id="promptStars" role="radiogroup" aria-label="Хурдан үнэлгээ">' +
        [1, 2, 3, 4, 5].map(i => '<button type="button" class="prompt-star" data-prompt-rate="' + i + '" aria-label="' + i + ' од — ' + RATING_LABELS[i] + '"><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="' + STAR_PATH + '"/></svg></button>').join('') +
      '</span>' +
      '<button type="button" class="rating-prompt-close" id="btnDismissRatingPrompt" aria-label="Хаах">×</button>' +
    '</div>';
    const ps = $('#promptStars', slot);
    ps.querySelectorAll('[data-prompt-rate]').forEach(b => {
      const v = Number(b.dataset.promptRate);
      b.onmouseenter = () => {
        paintStars(ps, v, 'data-prompt-rate');
        if (!prefersReducedMotion()) {
          ps.querySelectorAll('[data-prompt-rate]').forEach(st => {
            const idx = Number(st.dataset.promptRate);
            st.style.setProperty('--star-i', String(Math.max(0, idx - 1)));
            st.classList.remove('wave');
            if (idx <= v) { void st.offsetWidth; st.classList.add('wave'); }
          });
        }
      };
      b.onclick = () => {
        paintStars(ps, v, 'data-prompt-rate');
        b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop');
        if (bindRatingCard.openCard) bindRatingCard.openCard(v);
      };
    });
    ps.onmouseleave = () => paintStars(ps, 0, 'data-prompt-rate');
    $('#btnDismissRatingPrompt', slot).onclick = () => dismissRatingPrompt($('#ratingPrompt', slot));
  }

  function renderLessonWorkspace(slug) {
    const activeSystems = state.systems.filter(s => s.is_active !== false);
    const sys = state.systems.find(s => s.slug === slug);
    if (!sys) {
      mainEl.innerHTML = '<div class="page-wrap"><div class="empty-box"><h3>Хичээл олдсонгүй</h3><p>Энэ хичээл устгагдсан эсвэл холбоос буруу байна.</p><a class="btn btn-primary" href="#/">Хичээлийн сан руу буцах</a></div></div>';
      return;
    }
    const idx = activeSystems.findIndex(s => s.id === sys.id);
    const prevSys = idx > 0 ? activeSystems[idx - 1] : null;
    const nextSys = idx >= 0 && idx < activeSystems.length - 1 ? activeSystems[idx + 1] : null;
    const vsrc = parseVideoSource(sys.video_url);
    const act = state.activityMap[sys.id] || null;
    const resumeInfo = getLessonResumeInfo(sys.id, act);
    const pct = getLessonPct(sys.id, act);
    const spentMs = act ? (Number(act.spent_ms) || 0) : 0;
    const steps = Array.isArray(sys.steps) ? sys.steps.filter(Boolean) : [];
    const lessonQuestions = state.questions.filter(q => q.system_id === sys.id);
    const lessonNotes = state.learnerNotes.filter(n => n.system_id === sys.id);
    const hasPdf = Boolean(sys.guide_pdf_url);
    const pdfName = sys.guide_pdf_name || extractFilenameFromUrl(sys.guide_pdf_url);
    const shouldResume = vsrc.kind === 'video' && resumeInfo.pos >= 5 && (!resumeInfo.dur || resumeInfo.pos < resumeInfo.dur - 4);

    let stageHtml = '<div class="video-empty">Видео холбоос оруулаагүй байна.</div>';
    if (vsrc.kind === 'video') {
      stageHtml = '<video id="lessonVideo" controls playsinline preload="metadata"' + (sys.poster_url ? ' poster="' + esc(sys.poster_url) + '"' : '') + ' src="' + esc(vsrc.src) + '"></video>';
    } else if (vsrc.kind === 'youtube') {
      stageHtml = '<iframe src="' + esc(vsrc.src) + '" title="' + esc(sys.title) + '" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>';
    }

    const checkedSteps = loadCheckedSteps(sys.id);
    const checkedStepsCount = steps.reduce((acc, _, i) => acc + (checkedSteps.has(i) ? 1 : 0), 0);
    const stepsPct = steps.length ? Math.round((checkedStepsCount / steps.length) * 100) : 0;
    const overviewHtml =
      '<p class="overview-desc">' + esc(sys.description || 'Энэ хичээлээр системийг ашиглах үндсэн алхмуудыг үзнэ.') + '</p>' +
      (steps.length
        ? '<div class="steps-card"><div class="steps-card-head"><span class="steps-card-title">Хичээлийн алхмууд</span>' +
            '<span class="steps-card-meta tnum"><span id="stepsDoneLabel">' + checkedStepsCount + ' / ' + steps.length + ' гүйцэтгэсэн</span>' +
            '<span class="steps-prog-bar"><span class="steps-prog-fill" id="stepsProgFill" style="width:' + stepsPct + '%"></span></span></span></div>' +
            steps.map((st, i) => {
              const isCk = checkedSteps.has(i);
              return '<button type="button" class="step-row' + (isCk ? ' is-checked' : '') + '" data-step-idx="' + i + '" aria-pressed="' + (isCk ? 'true' : 'false') + '">' +
                '<span class="step-num"><span class="step-num-txt">' + String(i + 1).padStart(2, '0') + '</span>' +
                '<svg class="step-check-svg" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8.5l3.5 3.5L13 5"/></svg></span>' +
                '<div class="step-text">' + esc(st) + '</div></button>';
            }).join('') +
          '</div>'
        : '') +
      renderRatingCardHtml(sys.id);

    const pdfHtml = hasPdf
      ? '<div class="pdf-card"><div class="pdf-card-left"><div class="pdf-icon-box">' + ICO.pdf + '</div><div><div class="pdf-name">' + esc(pdfName) + '</div><div class="pdf-sub">PDF гарын авлага · Хэвлэх болон хадгалахад бэлэн</div></div></div>' +
          '<div class="pdf-actions"><a class="btn btn-primary btn-sm" href="' + esc(sys.guide_pdf_url) + '" download="' + esc(pdfName) + '" target="_blank" rel="noopener">' + ICO.download + ' PDF татах</a>' +
          '<a class="btn btn-secondary btn-sm" href="' + esc(sys.guide_pdf_url) + '" target="_blank" rel="noopener">' + ICO.external + ' Шинэ цонхоор</a></div></div>'
      : '<div class="empty-box"><h3>PDF гарын авлага хавсаргаагүй байна</h3><p>Энэ хичээлд нэмэлт хэвлэмэл гарын авлага одоогоор байхгүй.</p></div>';

    const qaHtml =
      '<div class="qa-composer"><textarea id="qaInput" class="textarea" rows="2" placeholder="Энэ хичээлтэй холбоотой асуултаа бичнэ үү…"></textarea>' +
        '<div class="qa-composer-foot"><span class="field-hint">Мэргэжилтэн хариу бичмэгц энд харагдана.</span><button type="button" class="btn btn-primary btn-sm" id="btnAskSubmit">Асуулт илгээх</button></div></div>' +
      '<div class="qa-list" id="qaList">' + renderQaItemsHtml(lessonQuestions) + '</div>';

    mainEl.innerHTML =
      '<div class="page-wrap">' +
        '<div class="lesson-nav-bar">' +
          '<nav class="breadcrumb" aria-label="Байршил"><a href="#/" id="btnBreadcrumbCatalog">Хичээлүүд</a><span>/</span><span>' + esc(sys.category || 'Ерөнхий') + '</span><span>/</span><span class="breadcrumb-cur">' + esc(sys.title) + '</span></nav>' +
          '<div class="lesson-prev-next">' +
            (prevSys ? '<a class="btn btn-secondary btn-sm" href="#/lesson/' + esc(encodeURIComponent(prevSys.slug)) + '">← Өмнөх</a>' : '') +
            (nextSys ? '<a class="btn btn-secondary btn-sm" href="#/lesson/' + esc(encodeURIComponent(nextSys.slug)) + '">Дараах →</a>' : '') +
          '</div>' +
        '</div>' +
        '<div class="lesson-workspace">' +
          '<div class="lesson-main-col">' +
            '<div class="video-stage"' + (state.transitionSlug === sys.slug ? ' data-vt-hero="1" style="view-transition-name:lesson-hero"' : '') + '>' + stageHtml + '</div>' +
            (vsrc.kind === 'video'
              ? '<div class="player-bar">' +
                  '<div class="speed-group" role="group" aria-label="Тоглуулах хурд"><span class="speed-label">Хурд</span>' +
                    SPEED_OPTIONS.map(sp => '<button type="button" class="speed-pill' + (state.playbackRate === sp ? ' active' : '') + '" data-speed="' + sp + '">' + sp + 'x</button>').join('') +
                  '</div>' +
                  '<div id="resumeSlot">' + (shouldResume ? '<span class="resume-pill tnum">' + formatTimestamp(resumeInfo.pos) + '-оос үргэлжлүүллээ <button type="button" id="btnRestartVideo">Эхнээс нь</button></span>' : '') + '</div>' +
                  '<div class="kbd-hint"><kbd>Space</kbd> · <kbd>←</kbd>/<kbd>→</kbd> ±5с · <kbd>M</kbd> · <kbd>F</kbd></div>' +
                '</div>'
              : '') +
            '<div id="celebrationSlot"></div><div id="ratingPromptSlot"></div>' +
            '<div class="lesson-head-row"><div>' +
              '<h1 class="lesson-main-title">' + esc(sys.title) + '</h1>' +
              '<div class="lesson-meta-line tnum"><span>' + esc(sys.category || 'Ерөнхий') + '</span>' +
                (sys.duration ? '<span class="meta-sep">·</span><span>' + esc(sys.duration) + '</span>' : '') +
                '<span class="meta-sep">·</span><span id="lessonPctStat">' + pct + '% үзсэн</span>' +
                (spentMs > 0 ? '<span class="meta-sep">·</span><span id="lessonSpentStat">' + formatCompactDurationMs(spentMs) + '</span>' : '') +
                '<span id="lessonRatingMetaSlot" style="display:contents">' + lessonRatingMetaHtml(sys.id) + '</span>' +
              '</div></div>' +
              '<div class="lesson-head-actions">' +
                '<button type="button" class="btn btn-gold btn-sm" id="btnDownloadCert"' + (isLessonCompleted(act) ? '' : ' hidden') + '>' + ICO.download + ' Гэрчилгээ татах</button>' +
                (hasPdf ? '<a class="btn btn-secondary btn-sm" href="' + esc(sys.guide_pdf_url) + '" download="' + esc(pdfName) + '" target="_blank" rel="noopener">' + ICO.download + ' PDF татах</a>' : '') +
              '</div>' +
            '</div>' +
            '<div class="detail-tabs" role="tablist">' +
              '<button type="button" class="detail-tab' + (state.lessonDetailTab === 'overview' ? ' active' : '') + '" data-dtab="overview">Тойм ба алхам</button>' +
              '<button type="button" class="detail-tab' + (state.lessonDetailTab === 'pdf' ? ' active' : '') + '" data-dtab="pdf">Гарын авлага (PDF)' + (hasPdf ? ' <span class="tab-badge">1</span>' : '') + '</button>' +
              '<button type="button" class="detail-tab' + (state.lessonDetailTab === 'qa' ? ' active' : '') + '" data-dtab="qa">Асуулт, хариулт <span class="tab-badge tnum" id="qaCountBadge">' + lessonQuestions.length + '</span></button>' +
            '</div>' +
            '<div class="detail-pane" id="paneOverview"' + (state.lessonDetailTab === 'overview' ? '' : ' hidden') + '>' + overviewHtml + '</div>' +
            '<div class="detail-pane" id="panePdf"' + (state.lessonDetailTab === 'pdf' ? '' : ' hidden') + '>' + pdfHtml + '</div>' +
            '<div class="detail-pane" id="paneQa"' + (state.lessonDetailTab === 'qa' ? '' : ' hidden') + '>' + qaHtml + '</div>' +
          '</div>' +
          '<aside class="lesson-sidebar" aria-label="Тэмдэглэл ба хичээлийн жагсаалт">' +
            '<div class="sidebar-tabs" role="tablist">' +
              '<button type="button" class="sidebar-tab' + (state.lessonSideTab === 'notes' ? ' active' : '') + '" data-stab="notes">Тэмдэглэл <span class="tab-badge tnum" id="noteCountBadge">' + lessonNotes.length + '</span></button>' +
              '<button type="button" class="sidebar-tab' + (state.lessonSideTab === 'playlist' ? ' active' : '') + '" data-stab="playlist">Жагсаалт <span class="tab-badge tnum">' + activeSystems.length + '</span></button>' +
            '</div>' +
            '<div class="side-pane" id="sideNotesPane"' + (state.lessonSideTab === 'notes' ? '' : ' hidden') + '>' +
              '<div class="note-composer"><div class="note-composer-top">' +
                '<button type="button" class="ts-toggle-chip tnum" id="btnNoteTsToggle" title="Видеоны цагийг хавсаргах эсэх">' + ICO.clock + ' <span id="liveTsLabel">@ ' + formatTimestamp(resumeInfo.pos) + '</span></button>' +
                '<span class="field-hint">Хувийн тэмдэглэл</span></div>' +
                '<textarea id="noteInput" class="textarea" rows="2" placeholder="Чухал хэсгээ тэмдэглэж авна уу…"></textarea>' +
                '<div class="note-composer-foot"><span>Ctrl+Enter хадгалах</span><button type="button" class="btn btn-primary btn-sm" id="btnSaveNote">Хадгалах</button></div>' +
              '</div>' +
              '<div class="notes-list" id="notesList"></div>' +
            '</div>' +
            '<div class="side-pane" id="sidePlaylistPane"' + (state.lessonSideTab === 'playlist' ? '' : ' hidden') + '>' +
              '<div class="playlist-list">' +
                activeSystems.map((item, i) => {
                  const a = state.activityMap[item.id];
                  const d = isLessonCompleted(a);
                  const p = getLessonPct(item.id, a);
                  const cur = item.id === sys.id;
                  return '<a class="playlist-row' + (cur ? ' active' : '') + '" href="#/lesson/' + esc(encodeURIComponent(item.slug)) + '">' +
                    '<span class="playlist-idx ' + (d ? 'done' : (p > 0 ? 'prog' : '')) + '">' + (d ? ICO.check : String(i + 1)) + '</span>' +
                    '<div class="playlist-info"><div class="playlist-title">' + esc(item.title) + '</div>' +
                      '<div class="playlist-sub tnum"><span>' + esc(item.category || 'Ерөнхий') + '</span>' +
                        (item.duration ? '<span>·</span><span>' + esc(item.duration) + '</span>' : '') +
                        (p > 0 && !d ? '<span>·</span><span>' + p + '%</span>' : '') +
                      '</div></div></a>';
                }).join('') +
              '</div>' +
            '</div>' +
          '</aside>' +
        '</div>' +
      '</div>';

    const detailTabsEl = $('.detail-tabs', mainEl);
    const detailLiquid = initLiquidIndicator(detailTabsEl, '.detail-tab', { variant: 'underline', mode: 'underline', underlineHeight: 3 });
    const detailOrder = ['overview', 'pdf', 'qa'];
    mainEl.querySelectorAll('.detail-tab').forEach(btn => {
      btn.onclick = () => {
        const prevIdx = detailOrder.indexOf(state.lessonDetailTab);
        const nextIdx = detailOrder.indexOf(btn.dataset.dtab);
        state.lessonDetailTab = btn.dataset.dtab;
        mainEl.querySelectorAll('.detail-tab').forEach(b => b.classList.toggle('active', b === btn));
        if (detailLiquid) detailLiquid.moveTo(btn, true);
        const pO = $('#paneOverview', mainEl), pP = $('#panePdf', mainEl), pQ = $('#paneQa', mainEl);
        pO.hidden = state.lessonDetailTab !== 'overview';
        pP.hidden = state.lessonDetailTab !== 'pdf';
        pQ.hidden = state.lessonDetailTab !== 'qa';
        const activePane = state.lessonDetailTab === 'overview' ? pO : (state.lessonDetailTab === 'pdf' ? pP : pQ);
        triggerPaneSlide(activePane, nextIdx - prevIdx);
      };
    });
    const sideTabsEl = $('.sidebar-tabs', mainEl);
    const sideLiquid = initLiquidIndicator(sideTabsEl, '.sidebar-tab', { variant: 'surface', mode: 'pill' });
    const sideOrder = ['notes', 'playlist'];
    mainEl.querySelectorAll('.sidebar-tab').forEach(btn => {
      btn.onclick = () => {
        const prevIdx = sideOrder.indexOf(state.lessonSideTab);
        const nextIdx = sideOrder.indexOf(btn.dataset.stab);
        state.lessonSideTab = btn.dataset.stab;
        mainEl.querySelectorAll('.sidebar-tab').forEach(b => b.classList.toggle('active', b === btn));
        if (sideLiquid) sideLiquid.moveTo(btn, true);
        const pN = $('#sideNotesPane', mainEl), pPl = $('#sidePlaylistPane', mainEl);
        pN.hidden = state.lessonSideTab !== 'notes';
        pPl.hidden = state.lessonSideTab !== 'playlist';
        triggerPaneSlide(state.lessonSideTab === 'notes' ? pN : pPl, nextIdx - prevIdx);
      };
    });
    const ratingCardEl = $('#ratingCard', mainEl);
    if (ratingCardEl) ratingCardEl.classList.add('scroll-reveal');
    initScrollReveal(mainEl);

    bindRatingCard.openCard = null;
    bindRatingCard(sys);

    mainEl.querySelectorAll('.step-row[data-step-idx]').forEach(btn => {
      btn.onclick = () => {
        const idxVal = Number(btn.dataset.stepIdx);
        if (checkedSteps.has(idxVal)) checkedSteps.delete(idxVal);
        else checkedSteps.add(idxVal);
        saveCheckedSteps(sys.id, checkedSteps);
        const nowCk = checkedSteps.has(idxVal);
        btn.classList.toggle('is-checked', nowCk);
        btn.setAttribute('aria-pressed', nowCk ? 'true' : 'false');
        const doneCnt = steps.reduce((acc, _, i) => acc + (checkedSteps.has(i) ? 1 : 0), 0);
        const lbl = $('#stepsDoneLabel', mainEl);
        const bar = $('#stepsProgFill', mainEl);
        if (lbl) lbl.textContent = doneCnt + ' / ' + steps.length + ' гүйцэтгэсэн';
        if (bar) bar.style.width = (steps.length ? Math.round((doneCnt / steps.length) * 100) : 0) + '%';
        if (nowCk && steps.length > 0 && doneCnt === steps.length) {
          spawnSparkleBurst(btn, { palette: 'celebrate', count: 18, spread: 56 });
        }
      };
    });

    const backLink = $('#btnBreadcrumbCatalog', mainEl);
    if (backLink) {
      backLink.addEventListener('click', () => {
        const stageEl = $('.video-stage', mainEl);
        if (stageEl && typeof document.startViewTransition === 'function' && !prefersReducedMotion()) {
          stageEl.style.viewTransitionName = 'lesson-hero';
          stageEl.setAttribute('data-vt-hero', '1');
          state.transitionSlug = sys.slug;
        }
      });
    }
    const videoEl = $('#lessonVideo', mainEl);
    let includeTs = vsrc.kind === 'video';
    let currentSec = resumeInfo.pos || 0;
    const tsToggleBtn = $('#btnNoteTsToggle', mainEl);
    const liveTsLabel = $('#liveTsLabel', mainEl);
    if (!includeTs && tsToggleBtn) tsToggleBtn.classList.add('off');
    if (tsToggleBtn) tsToggleBtn.onclick = () => { includeTs = !includeTs; tsToggleBtn.classList.toggle('off', !includeTs); };

    function seekVideoTo(sec) {
      if (!videoEl) return;
      const target = Math.max(0, Number(sec) || 0);
      const applySeek = () => {
        try { videoEl.currentTime = target; currentSec = Math.floor(target); if (liveTsLabel) liveTsLabel.textContent = '@ ' + formatTimestamp(currentSec); } catch (_) {}
      };
      if (videoEl.readyState >= 1) applySeek();
      else videoEl.addEventListener('loadedmetadata', applySeek, { once: true });
    }

    if (window.V24Kit) window.V24Kit.applyKineticHeadlines(mainEl);
    const learnerDisplayName = state.isAdmin
      ? (state.adminUser && state.adminUser.email ? state.adminUser.email.split('@')[0] : 'Админ')
      : ((state.phoneSession && state.phoneSession.name) || (state.authUser && state.authUser.user_metadata && state.authUser.user_metadata.full_name) || 'Суралцагч');
    const getCertInfo = () => ({
      learnerName: learnerDisplayName,
      lessonTitle: sys.title,
      lessonId: sys.id,
      dateStr: ubDateStr(0).replace(/-/g, '.')
    });
    const triggerCertDownload = async (codeOverride) => {
      if (!window.V24Kit) return;
      const info = getCertInfo();
      if (codeOverride) info.certCode = codeOverride;
      const code = await window.V24Kit.downloadCertificatePdf(info);
      toast('Гэрчилгээ татагдлаа (' + code + ')', 'ok');
    };
    const certHeadBtn = $('#btnDownloadCert', mainEl);
    if (certHeadBtn) {
      certHeadBtn.onclick = async () => {
        certHeadBtn.disabled = true;
        try { await triggerCertDownload(); } finally { certHeadBtn.disabled = false; }
      };
    }
    const triggerCompletionCelebration = () => {
      if (certHeadBtn) certHeadBtn.hidden = false;
      if (state.celebratedLessons[sys.id]) return;
      state.celebratedLessons[sys.id] = true;
      if (window.V24Kit) {
        window.V24Kit.showCompletionCelebration($('#celebrationSlot', mainEl), getCertInfo(), triggerCertDownload);
      }
    };

    if (videoEl) {
      videoEl.playbackRate = state.playbackRate;
      const customPlayer = window.V24Kit ? window.V24Kit.initCustomVideoPlayer({
        stageEl: $('.video-stage', mainEl),
        videoEl,
        steps,
        posterUrl: sys.poster_url,
        title: sys.title,
        getPlaybackRate: () => state.playbackRate,
        onSpeedChange: sp => {
          state.playbackRate = sp;
          let targetPill = null;
          mainEl.querySelectorAll('.speed-pill').forEach(p => {
            const match = Number(p.dataset.speed) === sp;
            p.classList.toggle('active', match);
            if (match) targetPill = p;
          });
          if (speedLiquid && targetPill) speedLiquid.moveTo(targetPill, true);
        },
        registerCleanup: fn => state.cleanups.push(fn)
      }) : null;
      const speedGroupEl = $('.speed-group', mainEl);
      const speedLiquid = initLiquidIndicator(speedGroupEl, '.speed-pill', { variant: 'speed', mode: 'pill' });
      mainEl.querySelectorAll('.speed-pill').forEach(pill => {
        pill.onclick = () => {
          const sp = Number(pill.dataset.speed) || 1;
          state.playbackRate = sp; videoEl.playbackRate = sp;
          if (customPlayer) customPlayer.syncSpeed(sp);
          mainEl.querySelectorAll('.speed-pill').forEach(p => p.classList.toggle('active', p === pill));
          if (speedLiquid) speedLiquid.moveTo(pill, true);
        };
      });
      if (shouldResume) {
        const doResume = () => { if (videoEl.duration && resumeInfo.pos < videoEl.duration - 3) videoEl.currentTime = resumeInfo.pos; };
        if (videoEl.readyState >= 1) doResume(); else videoEl.addEventListener('loadedmetadata', doResume, { once: true });
      }
      const restartBtn = $('#btnRestartVideo', mainEl);
      if (restartBtn) {
        restartBtn.onclick = () => {
          videoEl.currentTime = 0; saveLocalResume(sys.id, 0, videoEl.duration || 0);
          const slot = $('#resumeSlot', mainEl); if (slot) slot.innerHTML = '';
          videoEl.play().catch(() => {});
        };
      }

      let playingSince = null, accMs = 0, maxPct = pct;
      const flushWatch = async (forceDone = false) => {
        const now = Date.now();
        if (playingSince) { accMs += Math.min(60000, now - playingSince); playingSince = videoEl.paused ? null : now; }
        const pos = Math.floor(videoEl.currentTime || 0);
        const dur = Math.floor(videoEl.duration || resumeInfo.dur || 0);
        saveLocalResume(sys.id, pos, dur);
        const curPct = dur > 0 ? Math.min(100, Math.round((pos / dur) * 100)) : maxPct;
        maxPct = Math.max(maxPct, curPct, forceDone ? 100 : 0);
        const delta = Math.floor(accMs); accMs = 0;
        const pctEl = $('#lessonPctStat', mainEl); if (pctEl) pctEl.textContent = maxPct + '% үзсэн';
        if (!delta && pos === 0 && !forceDone) return;
        try {
          if (state.learnerToken) {
            await sb.rpc('learner_record_watch', {
              p_token: state.learnerToken, p_system_id: sys.id, p_delta_ms: delta, p_watched_pct: maxPct,
              p_last_position: pos, p_completed: forceDone || maxPct >= 85, p_position_seconds: pos, p_duration_seconds: dur
            });
          } else if (state.authUser && !state.isAdmin) {
            await sb.rpc('record_training_watch', {
              p_system_id: sys.id, p_delta_ms: delta, p_watched_pct: maxPct,
              p_last_position: pos, p_completed: forceDone || maxPct >= 85, p_position_seconds: pos, p_duration_seconds: dur
            });
          }
          const prev = state.activityMap[sys.id] || { system_id: sys.id, spent_ms: 0, watched_pct: 0 };
          state.activityMap[sys.id] = {
            ...prev, spent_ms: (Number(prev.spent_ms) || 0) + delta, watched_pct: Math.max(Number(prev.watched_pct) || 0, maxPct),
            last_position: pos, last_position_seconds: pos, duration_seconds: Math.max(Number(prev.duration_seconds) || 0, dur),
            completed: Boolean(prev.completed || forceDone || maxPct >= 85), updated_at: new Date().toISOString()
          };
        } catch (_) {}
      };
      videoEl.addEventListener('play', () => { playingSince = Date.now(); });
      videoEl.addEventListener('pause', () => { flushWatch(false); });
      videoEl.addEventListener('ended', () => { flushWatch(true); triggerCompletionCelebration(); showRatingPrompt(sys); });
      videoEl.addEventListener('timeupdate', () => {
        const s = Math.floor(videoEl.currentTime || 0);
        if (s !== currentSec) { currentSec = s; if (liveTsLabel) liveTsLabel.textContent = '@ ' + formatTimestamp(currentSec); }
        const d = videoEl.duration || 0;
        if (d > 0 && (videoEl.currentTime / d) >= 0.85) triggerCompletionCelebration();
        if (d > 0 && (videoEl.currentTime / d) >= 0.9) showRatingPrompt(sys);
      });
      const tickId = setInterval(() => { if (!videoEl.paused) flushWatch(false); }, 15000);
      state.cleanups.push(() => { clearInterval(tickId); flushWatch(false); });

      const onLessonKey = e => {
        const tag = (document.activeElement && document.activeElement.tagName) || '';
        if (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(tag) || e.metaKey || e.ctrlKey || e.altKey) return;
        if (e.code === 'Space') { e.preventDefault(); if (videoEl.paused) { videoEl.play().catch(() => {}); if (customPlayer) customPlayer.showFeedback('Тоглуулж байна'); } else { videoEl.pause(); if (customPlayer) customPlayer.showFeedback('Түр зогсоолоо'); } }
        else if (e.key === 'ArrowLeft') { e.preventDefault(); videoEl.currentTime = Math.max(0, (videoEl.currentTime || 0) - 5); if (customPlayer) customPlayer.showFeedback('−5 сек'); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); videoEl.currentTime = Math.min(videoEl.duration || Infinity, (videoEl.currentTime || 0) + 5); if (customPlayer) customPlayer.showFeedback('+5 сек'); }
        else if (e.key === 'j' || e.key === 'J') { e.preventDefault(); videoEl.currentTime = Math.max(0, (videoEl.currentTime || 0) - 10); if (customPlayer) customPlayer.showFeedback('−10 сек'); }
        else if (e.key === 'l' || e.key === 'L') { e.preventDefault(); videoEl.currentTime = Math.min(videoEl.duration || Infinity, (videoEl.currentTime || 0) + 10); if (customPlayer) customPlayer.showFeedback('+10 сек'); }
        else if (e.key === 'm' || e.key === 'M') { e.preventDefault(); videoEl.muted = !videoEl.muted; if (customPlayer) customPlayer.showFeedback(videoEl.muted ? 'Дуу хаалаа' : 'Дуу нээлээ'); }
        else if (e.key === 'f' || e.key === 'F') {
          e.preventDefault();
          if (customPlayer) customPlayer.toggleFullscreen();
          else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
          else if (videoEl.requestFullscreen) videoEl.requestFullscreen().catch(() => {});
        }
      };
      document.addEventListener('keydown', onLessonKey);
      state.cleanups.push(() => document.removeEventListener('keydown', onLessonKey));
    }

    const notesListEl = $('#notesList', mainEl);
    const noteCountBadge = $('#noteCountBadge', mainEl);
    function renderNotesList(newestId = null) {
      const items = state.learnerNotes.filter(n => n.system_id === sys.id);
      if (noteCountBadge) noteCountBadge.textContent = String(items.length);
      if (!notesListEl) return;
      if (!items.length) {
        notesListEl.innerHTML = '<div class="sidebar-empty">Одоогоор тэмдэглэл алга. Видеоны чухал мөчийг дээр бичиж хадгалаарай.</div>';
        return;
      }
      notesListEl.innerHTML = items.map(n => {
        const hasTs = n.timestamp_seconds !== null && n.timestamp_seconds !== undefined && Number(n.timestamp_seconds) >= 0;
        return '<div class="note-row' + (newestId && n.id === newestId ? ' is-new' : '') + '" data-note-id="' + esc(n.id) + '"><div class="note-row-top">' +
          (hasTs ? '<button type="button" class="note-ts-btn tnum" data-seek-sec="' + Number(n.timestamp_seconds) + '" title="Энэ секунд руу очих">' + ICO.playSm + ' ' + formatTimestamp(n.timestamp_seconds) + '</button>' : '<span class="note-date">Ерөнхий</span>') +
          '<div style="display:flex;align-items:center;gap:6px"><span class="note-date tnum">' + esc(formatUbDateTime(n.created_at)) + '</span>' +
          '<button type="button" class="note-del-btn" data-del-note="' + esc(n.id) + '" aria-label="Устгах">' + ICO.trash + '</button></div></div>' +
          '<p class="note-body">' + esc(n.body) + '</p></div>';
      }).join('');
      notesListEl.querySelectorAll('[data-seek-sec]').forEach(btn => {
        btn.onclick = () => {
          const sec = Number(btn.dataset.seekSec) || 0;
          seekVideoTo(sec);
          const stage = $('.video-stage', mainEl);
          if (stage) {
            stage.classList.remove('seek-pulse');
            void stage.offsetWidth;
            stage.classList.add('seek-pulse');
            setTimeout(() => stage.classList.remove('seek-pulse'), 650);
          }
          const row = btn.closest('.note-row');
          if (row) { row.classList.add('flash'); setTimeout(() => row.classList.remove('flash'), 700); }
          toast(formatTimestamp(sec) + ' руу шилжлээ', 'info');
        };
      });
      notesListEl.querySelectorAll('[data-del-note]').forEach(btn => {
        btn.onclick = async () => {
          const noteId = btn.dataset.delNote;
          const row = btn.closest('.note-row');
          if (row && !prefersReducedMotion()) {
            row.classList.add('is-leaving');
            await new Promise(r => setTimeout(r, 190));
          }
          const prevNotes = [...state.learnerNotes];
          state.learnerNotes = state.learnerNotes.filter(x => x.id !== noteId);
          renderNotesList();
          try {
            if (state.learnerToken) {
              const { data, error } = await sb.rpc('learner_delete_note', { p_token: state.learnerToken, p_note_id: noteId });
              if (error || !data || !data.ok) throw error || new Error('Устгаж чадсангүй');
            } else {
              const { error } = await sb.from('training_notes').delete().eq('id', noteId);
              if (error) throw error;
            }
            toast('Тэмдэглэл устгалаа', 'info');
          } catch (_) { state.learnerNotes = prevNotes; renderNotesList(); toast('Тэмдэглэл устгахад алдаа гарлаа', 'err'); }
        };
      });
    }
    renderNotesList();

    const noteInput = $('#noteInput', mainEl);
    const saveNoteBtn = $('#btnSaveNote', mainEl);
    const submitNote = async () => {
      const body = (noteInput.value || '').trim();
      if (!body) { noteInput.focus(); return; }
      const tsVal = includeTs ? Math.floor(videoEl ? (videoEl.currentTime || currentSec) : currentSec) : null;
      const tempId = 'temp-' + Date.now();
      const optimistic = { id: tempId, system_id: sys.id, body, timestamp_seconds: tsVal, created_at: new Date().toISOString() };
      noteInput.value = '';
      state.learnerNotes = [optimistic, ...state.learnerNotes];
      renderNotesList(tempId);
      try {
        let saved = null;
        if (state.learnerToken) {
          const { data, error } = await sb.rpc('learner_add_note', { p_token: state.learnerToken, p_system_id: sys.id, p_body: body, p_timestamp_seconds: tsVal });
          if (error || !data || !data.ok) throw error || new Error('Хадгалж чадсангүй');
          saved = data.note;
        } else if (state.authUser) {
          const { data, error } = await sb.from('training_notes').insert({ user_id: state.authUser.id, system_id: sys.id, body, timestamp_seconds: tsVal }).select('*').single();
          if (error) throw error;
          saved = data;
        } else { throw new Error('Нэвтэрсэн байх шаардлагатай'); }
        state.learnerNotes = state.learnerNotes.map(n => n.id === tempId ? saved : n);
        renderNotesList();
        toast('Тэмдэглэл хадгалагдлаа', 'ok');
      } catch (_) {
        state.learnerNotes = state.learnerNotes.filter(n => n.id !== tempId);
        noteInput.value = body; renderNotesList();
        toast('Тэмдэглэл хадгалахад алдаа гарлаа', 'err');
      }
    };
    if (saveNoteBtn) saveNoteBtn.onclick = submitNote;
    if (noteInput) noteInput.onkeydown = e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); submitNote(); } };

    const askBtn = $('#btnAskSubmit', mainEl);
    const qaInput = $('#qaInput', mainEl);
    if (askBtn && qaInput) {
      askBtn.onclick = async () => {
        const qText = (qaInput.value || '').trim();
        if (qText.length < 3) { toast('Асуултаа дор хаяж 3 тэмдэгтээр бичнэ үү', 'err'); qaInput.focus(); return; }
        setBtnBusy(askBtn, true, 'Илгээж байна…');
        try {
          let inserted = null;
          if (state.learnerToken) {
            const { data, error } = await sb.rpc('learner_submit_question', { p_token: state.learnerToken, p_system_id: sys.id, p_question: qText });
            if (error || !data || !data.ok) throw error || new Error('Асуулт илгээж чадсангүй');
            inserted = data.question;
          } else {
            const name = state.isAdmin ? 'Админ' : (state.phoneSession ? state.phoneSession.name : 'Суралцагч');
            const { data, error } = await sb.from('training_questions').insert({ system_id: sys.id, phone_masked: 'Имэйл', phone_hash: 'direct-' + Date.now(), asker_name: name, question: qText }).select('*').single();
            if (error) throw error;
            inserted = data;
          }
          qaInput.value = '';
          state.questions = [inserted, ...state.questions];
          const updated = state.questions.filter(q => q.system_id === sys.id);
          const listEl = $('#qaList', mainEl); const cntEl = $('#qaCountBadge', mainEl);
          if (listEl) listEl.innerHTML = renderQaItemsHtml(updated, inserted.id);
          if (cntEl) cntEl.textContent = String(updated.length);
          toast('Асуулт амжилттай илгээгдлээ', 'ok');
        } catch (_) { toast('Асуулт илгээхэд алдаа гарлаа', 'err'); }
        finally { setBtnBusy(askBtn, false); }
      };
    }
  }

  function renderQaItemsHtml(items, newestId = null) {
    if (!items.length) return '<div class="empty-box" style="padding:28px 16px"><p style="margin:0">Одоогоор асуулт алга. Эхний асуултаа асуугаарай.</p></div>';
    return items.map(q =>
      '<div class="qa-item' + (newestId && q.id === newestId ? ' is-new' : '') + '"><div class="qa-item-head"><span class="qa-author">' + esc(q.asker_name || 'Суралцагч') + '</span><span class="tnum">' + esc(formatUbDateTime(q.created_at)) + '</span></div>' +
      '<p class="qa-body">' + esc(q.question) + '</p>' +
      (q.admin_reply ? '<div class="qa-reply"><div class="qa-reply-head">ТЦҮЗГ Мэргэжилтний хариу · ' + esc(formatUbDateTime(q.replied_at)) + '</div><p class="qa-reply-body">' + esc(q.admin_reply) + '</p></div>' : '') +
      '</div>'
    ).join('');
  }

  function renderAdminGate() {
    mainEl.innerHTML = '<div class="page-wrap" style="max-width:440px;padding-top:64px"><div class="empty-box"><h3>Удирдлагын хэсэг</h3><p>Энэ хэсэгт зөвхөн админ эрхтэй хэрэглэгч нэвтэрнэ.</p><button type="button" class="btn btn-primary" id="btnOpenAdmGate">Админаар нэвтрэх</button></div></div>';
    const b = $('#btnOpenAdmGate', mainEl);
    if (b) b.onclick = openAdminLoginModal;
  }

  async function renderAdmin() {
    const unanswered = state.questions.filter(q => !q.admin_reply).length;
    mainEl.innerHTML =
      '<div class="page-wrap">' +
        '<div class="admin-head"><div><h1 class="catalog-title">Удирдлагын самбар</h1></div><button type="button" class="btn btn-primary btn-sm" id="btnAddLesson">' + ICO.plus + ' Шинэ хичээл нэмэх</button></div>' +
        '<div class="kpi-grid">' +
          '<div class="kpi-card" style="--stagger:0ms"><div class="kpi-label">Нийт хичээл</div><div class="kpi-val tnum" id="kpiSystems">' + state.systems.length + '</div></div>' +
          '<div class="kpi-card" style="--stagger:55ms"><div class="kpi-label">Суралцагчид</div><div class="kpi-val tnum" id="kpiLearners">—</div></div>' +
          '<div class="kpi-card" style="--stagger:110ms"><div class="kpi-label">Нийт үзсэн хугацаа</div><div class="kpi-val tnum" id="kpiWatch">—</div></div>' +
          '<div class="kpi-card" style="--stagger:165ms"><div class="kpi-label">Хариулаагүй асуулт</div><div class="kpi-val tnum" id="kpiUnanswered">' + unanswered + '</div></div>' +
          '<div class="kpi-card kpi-rating" style="--stagger:220ms"><div class="kpi-label">Дундаж үнэлгээ</div><div class="kpi-val tnum" id="kpiRating">—</div><div class="kpi-sub tnum" id="kpiRatingSub"></div></div>' +
        '</div>' +
        '<div id="adminChartHost"></div>' +
        '<div class="detail-tabs admin-tabs" id="adminTabs" style="margin-top:0;margin-bottom:18px" role="tablist">' +
          '<button type="button" class="detail-tab' + (state.adminTab === 'systems' ? ' active' : '') + '" data-atab="systems">Хичээлүүд <span class="tab-badge tnum">' + state.systems.length + '</span></button>' +
          '<button type="button" class="detail-tab' + (state.adminTab === 'report' ? ' active' : '') + '" data-atab="report">Суралцагчид ба явц</button>' +
          '<button type="button" class="detail-tab' + (state.adminTab === 'questions' ? ' active' : '') + '" data-atab="questions">Асуултууд <span class="tab-badge tnum">' + unanswered + '</span></button>' +
          '<button type="button" class="detail-tab' + (state.adminTab === 'ratings' ? ' active' : '') + '" data-atab="ratings">Үнэлгээ ба санал <span class="tab-badge tnum" id="ratingTabBadge">' + (state.adminRatings ? state.adminRatings.length : '') + '</span></button>' +
        '</div>' +
        '<div id="adminTabHost" class="admin-pane-wrap"></div>' +
      '</div>';
    if (window.V24Kit) window.V24Kit.applyKineticHeadlines(mainEl);
    animateCountUp($('#kpiSystems', mainEl), state.systems.length, { duration: 540 });
    sb.from('training_daily_watch').select('user_id, system_id, watch_day, spent_ms').gte('watch_day', ubDateStr(-29)).then(dr => {
      const chHost = $('#adminChartHost', mainEl);
      if (chHost && chHost.isConnected && window.V24Kit) {
        window.V24Kit.renderAdminWatchChart(chHost, (dr && !dr.error && dr.data) ? dr.data : [], { initLiquid: initLiquidIndicator, ubDateStr });
      }
    }).catch(() => {});
    animateCountUp($('#kpiUnanswered', mainEl), unanswered, { duration: 540 });
    const addBtn = $('#btnAddLesson', mainEl);
    if (addBtn) addBtn.onclick = () => openSystemModal(null);

    const adminTabsEl = $('#adminTabs', mainEl);
    const adminLiquid = initLiquidIndicator(adminTabsEl, '.detail-tab', { variant: 'surface', mode: 'pill' });
    const adminOrder = ['systems', 'report', 'questions', 'ratings'];
    const mountAdminTab = (dir = 0) => {
      const host = $('#adminTabHost', mainEl);
      if (state.adminTab === 'systems') renderAdminSystems();
      else if (state.adminTab === 'report') renderAdminReport();
      else if (state.adminTab === 'ratings') renderAdminRatings();
      else renderAdminQuestions();
      if (dir !== 0 && host) triggerPaneSlide(host, dir);
    };
    mainEl.querySelectorAll('[data-atab]').forEach(btn => {
      btn.onclick = () => {
        if (state.adminTab === btn.dataset.atab) return;
        const prevIdx = adminOrder.indexOf(state.adminTab);
        const nextIdx = adminOrder.indexOf(btn.dataset.atab);
        state.adminTab = btn.dataset.atab;
        mainEl.querySelectorAll('[data-atab]').forEach(b => b.classList.toggle('active', b === btn));
        if (adminLiquid) adminLiquid.moveTo(btn, true);
        mountAdminTab(nextIdx - prevIdx);
      };
    });
    Promise.all([
      sb.from('training_learners').select('user_id', { count: 'exact', head: true }),
      sb.from('training_activity').select('spent_ms')
    ]).then(([lr, ar]) => {
      const kL = $('#kpiLearners', mainEl); const kW = $('#kpiWatch', mainEl);
      if (kL && lr && !lr.error) animateCountUp(kL, lr.count ?? 0, { duration: 600 });
      if (kW && ar && !ar.error) { const sum = (ar.data || []).reduce((acc, r) => acc + (Number(r.spent_ms) || 0), 0); kW.textContent = formatShortMinutesMs(sum); }
    }).catch(() => {});
    loadAdminRatings(true).then(rows => {
      const k = $('#kpiRating', mainEl), ks = $('#kpiRatingSub', mainEl), tb = $('#ratingTabBadge', mainEl);
      if (tb) tb.textContent = String(rows.length);
      if (!k) return;
      if (!rows.length) { k.textContent = '—'; if (ks) ks.textContent = 'Үнэлгээ алга'; return; }
      const avg = rows.reduce((a, r) => a + (Number(r.rating) || 0), 0) / rows.length;
      k.innerHTML = '<span class="kpi-star">' + starIcon(18, 'on') + '</span><span id="kpiRatingNum">0.0</span>';
      animateCountUp($('#kpiRatingNum', k), avg, { decimals: 1, duration: 680 });
      if (ks) ks.textContent = rows.length + ' үнэлгээ · ' + rows.filter(r => r.comment).length + ' санал';
    }).catch(() => {});
    mountAdminTab(0);
  }

  async function loadAdminRatings(force = false) {
    if (state.adminRatings && !force) return state.adminRatings;
    const { data, error } = await sb.from('training_ratings').select('*').order('created_at', { ascending: false });
    if (error) throw error;
    state.adminRatings = data || [];
    return state.adminRatings;
  }

  function adminLessonAvgHtml(sysId, rows) {
    const list = rows.filter(r => r.system_id === sysId);
    if (!list.length) return '<span style="color:var(--ink-3)">—</span>';
    const avg = list.reduce((a, r) => a + (Number(r.rating) || 0), 0) / list.length;
    return '<span class="rating-inline tnum">' + starIcon(12, 'on') + '<b>' + fmtAvg(avg) + '</b><span class="rating-count">· ' + list.length + '</span></span>';
  }

  function renderAdminRatings() {
    const host = $('#adminTabHost', mainEl);
    const myVer = state.routeVersion;
    host.innerHTML = '<div class="empty-box" style="padding:28px"><p style="margin:0">Үнэлгээ ачаалж байна…</p></div>';
    loadAdminRatings(true).then(rows => {
      if (myVer !== state.routeVersion || !host.isConnected) return;
      const lessons = state.systems;
      const total = rows.length;
      const overall = total ? rows.reduce((a, r) => a + (Number(r.rating) || 0), 0) / total : 0;
      const comments = rows.filter(r => r.comment && String(r.comment).trim());
      const summaryRows = lessons.map(sx => {
        const list = rows.filter(r => r.system_id === sx.id);
        const dist = [0, 0, 0, 0, 0];
        list.forEach(r => { const v = Number(r.rating); if (v >= 1 && v <= 5) dist[v - 1]++; });
        const avg = list.length ? list.reduce((a, r) => a + (Number(r.rating) || 0), 0) / list.length : 0;
        return { s: sx, count: list.length, avg, dist };
      }).sort((a, b) => (b.count - a.count) || (b.avg - a.avg));

      const distHtml = (dist, count) => '<div class="dist-bars" aria-label="Оддын тархалт">' + [5, 4, 3, 2, 1].map(st => {
        const c = dist[st - 1];
        const pct = count ? Math.round((c / count) * 100) : 0;
        return '<div class="dist-row tnum"><span class="dist-star">' + st + starIcon(9, 'on') + '</span><span class="dist-track"><span class="dist-fill" style="width:' + pct + '%"></span></span><span class="dist-count">' + c + '</span></div>';
      }).join('') + '</div>';

      host.innerHTML =
        '<div class="rating-summary-strip">' +
          '<div class="rs-item"><span class="rs-label">Нийт дундаж</span><span class="rs-val tnum">' + (total ? starIcon(16, 'on') + fmtAvg(overall) : '—') + '</span></div>' +
          '<div class="rs-item"><span class="rs-label">Нийт үнэлгээ</span><span class="rs-val tnum">' + total + '</span></div>' +
          '<div class="rs-item"><span class="rs-label">Санал хүсэлт</span><span class="rs-val tnum">' + comments.length + '</span></div>' +
          '<div class="rs-item"><span class="rs-label">Үнэлгээтэй хичээл</span><span class="rs-val tnum">' + summaryRows.filter(x => x.count > 0).length + ' / ' + lessons.length + '</span></div>' +
        '</div>' +
        '<div class="section-head-row"><h2 class="section-title">Хичээл тус бүрийн үнэлгээ</h2></div>' +
        (lessons.length
          ? '<div class="table-card" style="margin-bottom:26px"><div class="table-scroll"><table class="data-table rating-summary-table"><thead><tr><th>Хичээл</th><th>Ангилал</th><th>Дундаж үнэлгээ</th><th>Нийт үнэлгээний тоо</th><th style="min-width:220px">5★–1★ тархалт</th></tr></thead><tbody>' +
            summaryRows.map(x => '<tr><td><div class="tbl-lesson-cell"><div class="tbl-thumb">' + renderThumbHtml(x.s, { mini: true }) + '</div><div style="font-weight:600;color:var(--ink)">' + esc(x.s.title) + '</div></div></td>' +
              '<td><span class="badge badge-zinc">' + esc(x.s.category || 'Ерөнхий') + '</span></td>' +
              '<td>' + (x.count ? '<span class="rating-inline tnum">' + starIcon(13, 'on') + '<b>' + fmtAvg(x.avg) + '</b></span>' : '<span style="color:var(--ink-3)">—</span>') + '</td>' +
              '<td class="tnum">' + x.count + '</td>' +
              '<td>' + distHtml(x.dist, x.count) + '</td></tr>').join('') +
            '</tbody></table></div></div>'
          : '<div class="empty-box" style="margin-bottom:26px"><p style="margin:0">Хичээл бүртгэгдээгүй байна.</p></div>') +
        '<div class="section-head-row"><h2 class="section-title">Суралцагчдын санал хүсэлт</h2></div>' +
        '<div class="toolbar-row"><div class="toolbar-group">' +
          '<select class="input" id="fbLessonFilter" style="height:32px;width:auto;max-width:280px"><option value="">Бүх хичээл</option>' + lessons.map(sx => '<option value="' + esc(sx.id) + '">' + esc(sx.title) + '</option>').join('') + '</select>' +
          '<select class="input" id="fbStarFilter" style="height:32px;width:auto"><option value="">Бүх үнэлгээ</option>' + [5, 4, 3, 2, 1].map(st => '<option value="' + st + '">' + st + ' од</option>').join('') + '</select>' +
          '<label class="fb-check"><input type="checkbox" id="fbOnlyComments"> Зөвхөн сэтгэгдэлтэй</label>' +
        '</div><div class="toolbar-group"><button type="button" class="btn btn-primary btn-sm" id="btnFbCsv">' + ICO.download + ' CSV татах</button></div></div>' +
        '<div id="fbList"></div>';

      staggerTableRows(host);
      animateDistBars(host);
      const lessonSel = $('#fbLessonFilter', host), starSel = $('#fbStarFilter', host), onlyC = $('#fbOnlyComments', host), listEl = $('#fbList', host);
      const titleOf = id => { const sx = state.systems.find(x => x.id === id); return sx ? sx.title : 'Устгасан хичээл'; };
      let visible = [];
      const draw = () => {
        const lf = lessonSel.value, sf = starSel.value;
        visible = rows.filter(r => (!lf || r.system_id === lf) && (!sf || Number(r.rating) === Number(sf)) && (!onlyC.checked || (r.comment && String(r.comment).trim())));
        if (!visible.length) { listEl.innerHTML = '<div class="empty-box" style="padding:28px"><p style="margin:0">' + (rows.length ? 'Шүүлтүүрт тохирох үнэлгээ олдсонгүй.' : 'Одоогоор үнэлгээ ирээгүй байна.') + '</p></div>'; return; }
        listEl.innerHTML = '<div class="table-card"><div class="table-scroll"><table class="data-table feedback-table"><thead><tr><th>Суралцагч</th><th>Хичээл</th><th>Үнэлгээ</th><th>Санал хүсэлт</th><th>Огноо</th></tr></thead><tbody>' +
          visible.map(r => '<tr><td><div style="font-weight:500;color:var(--ink)">' + esc(r.learner_name || 'Суралцагч') + '</div><div style="font-size:12px;color:var(--ink-3)">' + esc(r.learner_email || '') + '</div></td>' +
            '<td>' + esc(titleOf(r.system_id)) + '</td>' +
            '<td><span class="fb-stars tnum" title="' + r.rating + ' од">' + starsRowHtml(r.rating, 12) + '<span class="fb-star-num">' + r.rating + '</span></span></td>' +
            '<td class="fb-comment">' + (r.comment && String(r.comment).trim() ? esc(r.comment) : '<span style="color:var(--ink-3)">—</span>') + '</td>' +
            '<td class="tnum" style="color:var(--ink-3);white-space:nowrap">' + esc(formatUbDateTime(r.updated_at || r.created_at)) + '</td></tr>').join('') +
          '</tbody></table></div></div>';
      };
      lessonSel.onchange = draw; starSel.onchange = draw; onlyC.onchange = draw;
      $('#btnFbCsv', host).onclick = (ev) => {
        pulseButtonFeedback(ev.currentTarget);
        const header = ['Суралцагч', 'Имэйл', 'Хичээл', 'Үнэлгээ', 'Санал хүсэлт', 'Огноо (UTC+8)'];
        const lines = [header, ...visible.map(r => [r.learner_name || 'Суралцагч', r.learner_email || '', titleOf(r.system_id), r.rating, r.comment || '', formatUbDateTime(r.updated_at || r.created_at)])]
          .map(cols => cols.map(v => '"' + String(v ?? '').replace(/"/g, '""') + '"').join(','));
        const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a'); a.href = url; a.download = 'surgalt-ratings-' + ubDateStr(0) + '.csv'; a.click(); URL.revokeObjectURL(url);
      };
      draw();
    }).catch(e => { host.innerHTML = '<div class="alert-err">' + esc(e.message || 'Үнэлгээ ачаалж чадсангүй') + '</div>'; });
  }

  function renderAdminSystems() {
    const host = $('#adminTabHost', mainEl);
    if (!state.systems.length) {
      host.innerHTML = '<div class="empty-box"><h3>Хичээл бүртгэгдээгүй байна</h3><p>Эхний видео хичээлээ нэмж сургалтын сангаа бүрдүүлнэ үү.</p><button type="button" class="btn btn-primary" id="btnAddFirst">' + ICO.plus + ' Шинэ хичээл нэмэх</button></div>';
      const b = $('#btnAddFirst', host); if (b) b.onclick = () => openSystemModal(null); return;
    }
    host.innerHTML = '<div class="table-card"><div class="table-scroll"><table class="data-table"><thead><tr><th>Хичээл</th><th>Ангилал</th><th>Хугацаа</th><th>PDF</th><th>Дундаж үнэлгээ</th><th>Төлөв</th><th style="text-align:right">Үйлдэл</th></tr></thead><tbody>' +
      state.systems.map(s =>
        '<tr><td><div class="tbl-lesson-cell"><div class="tbl-thumb">' + renderThumbHtml(s, { mini: true }) + '</div><div><div style="font-weight:600;color:var(--ink)">' + esc(s.title) + '</div><div style="font-size:12px;color:var(--ink-3)">/' + esc(s.slug) + '</div></div></div></td>' +
        '<td><span class="badge badge-zinc">' + esc(s.category || 'Ерөнхий') + '</span></td>' +
        '<td class="tnum">' + esc(s.duration || '—') + '</td>' +
        '<td>' + (s.guide_pdf_url ? '<span class="badge badge-blue">PDF бий</span>' : '<span style="color:var(--ink-3)">—</span>') + '</td>' +
        '<td data-avg-cell="' + esc(s.id) + '"><span style="color:var(--ink-3)">—</span></td>' +
        '<td>' + (s.is_active !== false ? '<span class="badge badge-green">Идэвхтэй</span>' : '<span class="badge badge-zinc">Нуусан</span>') + '</td>' +
        '<td style="text-align:right;white-space:nowrap"><button type="button" class="btn btn-secondary btn-sm" data-edit="' + esc(s.id) + '">Засах</button> <button type="button" class="btn btn-danger btn-sm" data-del="' + esc(s.id) + '">Устгах</button></td></tr>'
      ).join('') + '</tbody></table></div></div>';
    staggerTableRows(host);
    loadAdminRatings(true).then(rows => {
      if (!host.isConnected) return;
      host.querySelectorAll('[data-avg-cell]').forEach(td => { td.innerHTML = adminLessonAvgHtml(td.dataset.avgCell, rows); });
    }).catch(() => {});
    host.querySelectorAll('[data-edit]').forEach(btn => { btn.onclick = () => { const s = state.systems.find(x => x.id === btn.dataset.edit); if (s) openSystemModal(s); }; });
    host.querySelectorAll('[data-del]').forEach(btn => {
      btn.onclick = async () => {
        const s = state.systems.find(x => x.id === btn.dataset.del);
        if (!s || !confirm('"' + s.title + '" хичээлийг устгах уу?')) return;
        const { error } = await sb.from('training_systems').delete().eq('id', s.id);
        if (error) { toast('Устгахад алдаа гарлаа', 'err'); return; }
        state.systems = state.systems.filter(x => x.id !== s.id);
        toast('Хичээл устгагдлаа', 'info'); renderAdmin();
      };
    });
  }

  function renderAdminReport() {
    const host = $('#adminTabHost', mainEl);
    const myVer = state.routeVersion;
    host.innerHTML =
      '<div class="toolbar-row"><div class="toolbar-group">' +
        [['7d', '7 хоног'], ['30d', '30 хоног'], ['all', 'Бүх хугацаа']].map(([k, lbl]) => '<button type="button" class="cat-pill' + (state.reportPreset === k ? ' active' : '') + '" data-preset="' + k + '">' + lbl + '</button>').join('') +
        '<input type="date" class="input" id="repFrom" style="width:142px;height:32px" value="' + esc(state.reportFrom) + '">' +
        '<input type="date" class="input" id="repUntil" style="width:142px;height:32px" value="' + esc(state.reportUntil) + '">' +
        '<button type="button" class="btn btn-secondary btn-sm" id="btnRepFilter">Шүүх</button>' +
      '</div><div class="toolbar-group">' +
        '<input type="search" class="input" id="repSearch" style="width:200px;height:32px" placeholder="Нэр, имэйл хайх…" value="' + esc(state.reportSearch) + '">' +
        '<button type="button" class="btn btn-primary btn-sm" id="btnRepCsv" disabled>' + ICO.download + ' CSV татах</button>' +
      '</div></div><div id="repResult"><div class="empty-box" style="padding:28px"><p style="margin:0">Тайлан бэлтгэж байна…</p></div></div>';
    const fromEl = $('#repFrom', host), untilEl = $('#repUntil', host), searchEl = $('#repSearch', host), csvBtn = $('#btnRepCsv', host), resultEl = $('#repResult', host);
    let lastRows = [];
    const drawTable = () => {
      const q = (searchEl.value || '').trim().toLowerCase(); state.reportSearch = searchEl.value || '';
      const rows = lastRows.filter(r => !q || (r.name + ' ' + r.email + ' ' + r.phone).toLowerCase().includes(q));
      if (!rows.length) { resultEl.innerHTML = '<div class="empty-box" style="padding:28px"><p style="margin:0">Суралцагчийн мэдээлэл олдсонгүй.</p></div>'; return; }
      resultEl.innerHTML = '<div class="table-card"><div class="table-scroll"><table class="data-table"><thead><tr><th>Нэр</th><th>Имэйл</th><th>Утас</th><th>Дуусгасан</th><th>Нийт үзсэн</th><th>Сүүлд орсон</th></tr></thead><tbody>' +
        rows.map(r => '<tr><td style="font-weight:500">' + esc(r.name) + '</td><td>' + esc(r.email) + '</td><td class="tnum">' + esc(r.phone || '—') + '</td><td class="tnum"><span class="badge ' + (r.doneCount > 0 ? 'badge-green' : 'badge-zinc') + '">' + r.doneCount + '/' + state.systems.length + '</span></td><td class="tnum">' + esc(formatCompactDurationMs(r.spentMs)) + '</td><td class="tnum" style="color:var(--ink-3)">' + esc(formatUbDateTime(r.lastLogin)) + '</td></tr>').join('') +
        '</tbody></table></div></div>';
      staggerTableRows(resultEl);
    };
    const loadReport = async () => {
      const fromDay = fromEl.value || '', untilDay = untilEl.value || '';
      state.reportFrom = fromDay; state.reportUntil = untilDay; csvBtn.disabled = true;
      try {
        const dq = sb.from('training_daily_watch').select('user_id, system_id, watch_day, spent_ms');
        if (fromDay) dq.gte('watch_day', fromDay); if (untilDay) dq.lte('watch_day', untilDay);
        const [lr, ar, dr] = await Promise.all([sb.from('training_learners').select('*').order('last_login_at', { ascending: false }), sb.from('training_activity').select('*'), dq]);
        if (myVer !== state.routeVersion || !resultEl.isConnected) return;
        const spentByUser = new Map(), doneByUser = new Map(), totalActSpent = new Map();
        for (const d of (dr.data || [])) spentByUser.set(d.user_id, (spentByUser.get(d.user_id) || 0) + (Number(d.spent_ms) || 0));
        for (const a of (ar.data || [])) { if (isLessonCompleted(a)) doneByUser.set(a.user_id, (doneByUser.get(a.user_id) || 0) + 1); totalActSpent.set(a.user_id, (totalActSpent.get(a.user_id) || 0) + (Number(a.spent_ms) || 0)); }
        lastRows = (lr.data || []).map(l => ({ name: l.full_name || 'Суралцагч', email: l.email || '', phone: l.phone || '', doneCount: doneByUser.get(l.user_id) || 0, spentMs: (fromDay || untilDay) ? (spentByUser.get(l.user_id) || 0) : (totalActSpent.get(l.user_id) || 0), lastLogin: l.last_login_at || l.created_at }));
        csvBtn.disabled = lastRows.length === 0; drawTable();
      } catch (e) { resultEl.innerHTML = '<div class="alert-err">' + esc(e.message || 'Тайлан ачаалж чадсангүй') + '</div>'; }
    };
    host.querySelectorAll('[data-preset]').forEach(btn => {
      btn.onclick = () => {
        const p = btn.dataset.preset; state.reportPreset = p;
        if (p === '7d') { state.reportFrom = ubDateStr(-6); state.reportUntil = ubDateStr(0); }
        else if (p === '30d') { state.reportFrom = ubDateStr(-29); state.reportUntil = ubDateStr(0); }
        else { state.reportFrom = ''; state.reportUntil = ''; }
        fromEl.value = state.reportFrom; untilEl.value = state.reportUntil;
        host.querySelectorAll('[data-preset]').forEach(b => b.classList.toggle('active', b === btn));
        loadReport();
      };
    });
    $('#btnRepFilter', host).onclick = loadReport;
    searchEl.oninput = drawTable;
    csvBtn.onclick = () => {
      pulseButtonFeedback(csvBtn);
      const header = ['Нэр', 'Имэйл', 'Утас', 'Дуусгасан хичээл', 'Үзсэн хугацаа (сек)', 'Сүүлд орсон'];
      const lines = [header, ...lastRows.map(r => [r.name, r.email, r.phone, r.doneCount, Math.floor(r.spentMs / 1000), formatUbDateTime(r.lastLogin)])]
        .map(cols => cols.map(v => '"' + String(v ?? '').replace(/"/g, '""') + '"').join(','));
      const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = 'surgalt-report-' + ubDateStr(0) + '.csv'; a.click(); URL.revokeObjectURL(url);
    };
    loadReport();
  }

  function renderAdminQuestions() {
    const host = $('#adminTabHost', mainEl);
    const sysMap = Object.fromEntries(state.systems.map(s => [s.id, s.title]));
    const items = state.questions.filter(q => state.adminQFilter === 'unanswered' ? !q.admin_reply : (state.adminQFilter === 'answered' ? Boolean(q.admin_reply) : true));
    host.innerHTML = '<div class="toolbar-row"><div class="toolbar-group">' +
      [['all', 'Бүгд'], ['unanswered', 'Хариулаагүй'], ['answered', 'Хариулсан']].map(([k, lbl]) => '<button type="button" class="cat-pill' + (state.adminQFilter === k ? ' active' : '') + '" data-qf="' + k + '">' + lbl + '</button>').join('') +
      '</div></div>' +
      (items.length
        ? '<div class="qa-list">' + items.map(q => '<div class="qa-item"><div class="qa-item-head"><div><span class="qa-author">' + esc(q.asker_name || 'Суралцагч') + '</span> · <span class="badge badge-zinc">' + esc(sysMap[q.system_id] || 'Хичээл') + '</span></div><span class="tnum">' + esc(formatUbDateTime(q.created_at)) + '</span></div><p class="qa-body">' + esc(q.question) + '</p><div style="margin-top:10px;display:flex;gap:8px;align-items:flex-start"><textarea class="textarea" rows="2" data-reply-input="' + esc(q.id) + '" placeholder="Хариулт бичих…">' + esc(q.admin_reply || '') + '</textarea><button type="button" class="btn btn-primary btn-sm" data-reply-save="' + esc(q.id) + '">Хадгалах</button></div></div>').join('') + '</div>'
        : '<div class="empty-box" style="padding:28px"><p style="margin:0">Энэ шүүлтүүрт асуулт алга.</p></div>');
    host.querySelectorAll('[data-qf]').forEach(btn => { btn.onclick = () => { state.adminQFilter = btn.dataset.qf; renderAdminQuestions(); }; });
    host.querySelectorAll('[data-reply-save]').forEach(btn => {
      btn.onclick = async () => {
        const qid = btn.dataset.replySave; const inp = host.querySelector('[data-reply-input="' + qid + '"]');
        const txt = (inp ? inp.value : '').trim(); setBtnBusy(btn, true, 'Хадгалж…');
        const { error } = await sb.from('training_questions').update({ admin_reply: txt || null, replied_at: txt ? new Date().toISOString() : null }).eq('id', qid);
        setBtnBusy(btn, false);
        if (error) { toast('Хадгалахад алдаа гарлаа', 'err'); return; }
        const target = state.questions.find(x => x.id === qid);
        if (target) { target.admin_reply = txt || null; target.replied_at = txt ? new Date().toISOString() : null; }
        toast('Хариулт хадгалагдлаа', 'ok'); renderAdmin();
      };
    });
  }

  let modalCloseTimer = 0;
  function openModal(html, onClose) {
    if (modalCloseTimer) { clearTimeout(modalCloseTimer); modalCloseTimer = 0; }
    modalRoot.classList.remove('is-closing');
    state.modalOnClose = onClose || null;
    modalRoot.innerHTML = html; modalRoot.hidden = false;
    modalRoot.onclick = e => { if (e.target === modalRoot) closeModal(); };
    modalRoot.querySelectorAll('[data-close]').forEach(b => { b.onclick = closeModal; });
  }
  function closeModal() {
    if (modalRoot.hidden || modalRoot.classList.contains('is-closing')) return;
    const finish = () => {
      modalCloseTimer = 0;
      modalRoot.classList.remove('is-closing');
      modalRoot.hidden = true; modalRoot.innerHTML = '';
      if (state.modalOnClose) { const fn = state.modalOnClose; state.modalOnClose = null; try { fn(); } catch (_) {} }
    };
    if (prefersReducedMotion()) { finish(); return; }
    modalRoot.classList.add('is-closing');
    modalCloseTimer = setTimeout(finish, 195);
  }

  function openAdminLoginModal() {
    openModal(
      '<div class="modal-card sm" role="dialog" aria-modal="true" aria-labelledby="admModTitle"><div class="modal-head"><h2 id="admModTitle">Админ нэвтрэх</h2><button type="button" class="modal-close" data-close aria-label="Хаах">×</button></div>' +
      '<form id="admLoginForm"><div class="modal-body"><div id="admLoginErr" class="alert-err" hidden></div>' +
      '<div class="field"><label class="field-label" for="admEmail">Админ имэйл</label><input id="admEmail" type="text" class="input" autocomplete="username" inputmode="email" autocapitalize="none" spellcheck="false" placeholder="admin@example.com" required></div>' +
      '<div class="field" style="margin-bottom:0"><label class="field-label" for="admPass">Нууц үг</label><input id="admPass" type="password" class="input" autocomplete="current-password" required></div></div>' +
      '<div class="modal-actions"><button type="button" class="btn btn-secondary" data-close>Болих</button><button type="submit" class="btn btn-primary" id="btnAdmSubmit">Админаар нэвтрэх</button></div></form></div>'
    );
    const emailEl = $('#admEmail', modalRoot); if (emailEl) emailEl.focus();
    $('#admLoginForm', modalRoot).onsubmit = async e => {
      e.preventDefault();
      const rawUser = $('#admEmail', modalRoot).value.trim(); const password = $('#admPass', modalRoot).value;
      const errEl = $('#admLoginErr', modalRoot); const btn = $('#btnAdmSubmit', modalRoot); errEl.hidden = true;
      const domain = CFG.loginDomain || 'file-portal.local';
      const email = rawUser.includes('@') ? rawUser.toLowerCase() : (rawUser + '@' + domain);
      setBtnBusy(btn, true, 'Шалгаж байна…');
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error || !data || !data.user) { errEl.textContent = 'Нэвтрэх нэр эсвэл нууц үг буруу байна.'; errEl.hidden = false; setBtnBusy(btn, false); return; }
      if (!isStaffUser(data.user)) { await sb.auth.signOut(); errEl.textContent = 'Энэ бүртгэл админ эрхгүй байна.'; errEl.hidden = false; setBtnBusy(btn, false); return; }
      state.authUser = data.user; state.adminUser = data.user; state.isAdmin = true;
      closeModal(); state.loadedData = false; location.hash = '#/admin';
      toast('Удирдлагын хэсэгт нэвтэрлээ', 'ok'); renderRoute();
    };
  }

  function captureVideoFrameBlob(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'metadata'; v.src = url;
      const cleanup = () => URL.revokeObjectURL(url);
      v.onloadeddata = () => { v.currentTime = Math.min(2, (v.duration || 4) * 0.2); };
      v.onseeked = () => {
        try {
          const c = document.createElement('canvas'); c.width = 640; c.height = 360;
          c.getContext('2d').drawImage(v, 0, 0, 640, 360);
          c.toBlob(blob => { cleanup(); if (blob) resolve(blob); else reject(new Error('Зураг үүсгэж чадсангүй')); }, 'image/jpeg', 0.84);
        } catch (err) { cleanup(); reject(err); }
      };
      v.onerror = () => { cleanup(); reject(new Error('Видео уншиж чадсангүй')); };
    });
  }

  function openSystemModal(existing) {
    const isEdit = Boolean(existing);
    const stepsText = existing && Array.isArray(existing.steps) ? existing.steps.join('\n') : '';
    const cats = Array.from(new Set([...CATEGORY_PRESETS, ...state.systems.map(x => x.category).filter(Boolean)]));
    openModal(
      '<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="sysModTitle"><div class="modal-head"><h2 id="sysModTitle">' + (isEdit ? 'Хичээл засах' : 'Шинэ хичээл нэмэх') + '</h2><button type="button" class="modal-close" data-close aria-label="Хаах">×</button></div>' +
      '<form id="sysForm"><div class="modal-body">' +
        '<div class="field"><label class="field-label" for="sysTitle">Хичээлийн нэр <span class="field-req">*</span></label><input id="sysTitle" type="text" class="input" required value="' + esc(existing ? existing.title : '') + '" placeholder="Жнь: E-Mongolia — Лавлагаа авах"></div>' +
        '<div class="form-grid-2"><div class="field"><label class="field-label" for="sysCat">Ангилал</label><input id="sysCat" type="text" class="input" list="sysCatList" value="' + esc(existing ? (existing.category || 'Ерөнхий') : 'Ерөнхий') + '"><datalist id="sysCatList">' + cats.map(c => '<option value="' + esc(c) + '"></option>').join('') + '</datalist></div>' +
        '<div class="field"><label class="field-label" for="sysDur">Хугацаа</label><input id="sysDur" type="text" class="input" value="' + esc(existing ? (existing.duration || '') : '') + '" placeholder="03:45"></div></div>' +
        '<div class="form-grid-2"><div class="field"><label class="field-label" for="sysOrder">Дараалал</label><input id="sysOrder" type="number" class="input" value="' + esc(existing ? (existing.sort_order ?? 0) : (state.systems.length + 1)) + '"></div>' +
        '<div class="field"><label class="field-label" for="sysActive">Төлөв</label><select id="sysActive" class="select"><option value="true"' + (!existing || existing.is_active !== false ? ' selected' : '') + '>Идэвхтэй</option><option value="false"' + (existing && existing.is_active === false ? ' selected' : '') + '>Нуусан</option></select></div></div>' +
        '<div class="field"><label class="field-label" for="sysDesc">Товч тайлбар</label><textarea id="sysDesc" class="textarea" rows="2">' + esc(existing ? (existing.description || '') : '') + '</textarea></div>' +
        '<div class="field"><label class="field-label" for="sysSteps">Алхмууд <span class="field-hint">мөр бүрт нэг алхам</span></label><textarea id="sysSteps" class="textarea" rows="3">' + esc(stepsText) + '</textarea></div>' +
        '<div class="field"><label class="field-label" for="sysVideoUrl">Видео URL эсвэл файл хуулах</label><input id="sysVideoUrl" type="url" class="input" value="' + esc(existing ? (existing.video_url || '') : '') + '" placeholder="https://… (MP4 / YouTube)"><div class="upload-box" style="margin-top:6px"><div class="upload-row"><input id="sysVideoFile" type="file" accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov,.m4v" style="font-size:12.5px"><button type="button" class="btn btn-secondary btn-sm" id="btnUploadVideo">Видео хуулах</button></div><div id="vidUpStatus" class="field-hint" style="margin-top:4px">50 MB хүртэл MP4/WebM. Постер зураг автоматаар авна.</div></div></div>' +
        '<div class="field"><label class="field-label" for="sysPosterUrl">Постер зураг (16:9 Thumbnail)</label><input id="sysPosterUrl" type="url" class="input" value="' + esc(existing ? (existing.poster_url || '') : '') + '" placeholder="https://… (JPG / PNG / WebP)"><div class="upload-box" style="margin-top:6px"><div class="upload-row"><input id="sysPosterFile" type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" style="font-size:12.5px"><button type="button" class="btn btn-secondary btn-sm" id="btnUploadPoster">Зураг хуулах</button></div><div id="posterUpStatus" class="field-hint" style="margin-top:4px">5 MB хүртэл JPG/PNG/WebP.</div></div></div>' +
        '<div class="field" style="margin-bottom:0"><label class="field-label" for="sysPdfUrl">PDF гарын авлага</label><input id="sysPdfUrl" type="url" class="input" value="' + esc(existing ? (existing.guide_pdf_url || '') : '') + '" placeholder="https://… (PDF)"><input id="sysPdfName" type="text" class="input" style="margin-top:6px" value="' + esc(existing ? (existing.guide_pdf_name || '') : '') + '" placeholder="PDF файлын нэр"><div class="upload-box" style="margin-top:6px"><div class="upload-row"><input id="sysPdfFile" type="file" accept="application/pdf,.pdf" style="font-size:12.5px"><button type="button" class="btn btn-secondary btn-sm" id="btnUploadPdf">PDF хуулах</button></div><div id="pdfUpStatus" class="field-hint" style="margin-top:4px">25 MB хүртэл PDF файл.</div></div></div>' +
      '</div><div class="modal-actions"><button type="button" class="btn btn-secondary" data-close>Болих</button><button type="submit" class="btn btn-primary" id="btnSaveSys">' + (isEdit ? 'Өөрчлөлт хадгалах' : 'Хичээл нэмэх') + '</button></div></form></div>'
    );
    $('#btnUploadVideo', modalRoot).onclick = async () => {
      const f = $('#sysVideoFile', modalRoot).files[0], st = $('#vidUpStatus', modalRoot), btn = $('#btnUploadVideo', modalRoot);
      if (!f) { toast('Эхлээд видео файл сонгоно уу', 'err'); return; }
      if (f.size > VIDEO_MAX_BYTES) { toast('Видео файл 50 MB-аас хэтэрч байна', 'err'); return; }
      const path = 'videos/' + safeStorageName(f.name, 'mp4');
      setBtnBusy(btn, true, 'Хуулж байна…'); st.textContent = 'Хуулж байна (' + formatBytes(f.size) + ')…';
      const { error } = await sb.storage.from(VIDEO_BUCKET).upload(path, f, { contentType: f.type || VIDEO_EXT_MIME[fileExt(f.name)] || 'video/mp4', upsert: false });
      if (error) { st.textContent = 'Алдаа: ' + error.message; setBtnBusy(btn, false); return; }
      const { data: pub } = sb.storage.from(VIDEO_BUCKET).getPublicUrl(path);
      $('#sysVideoUrl', modalRoot).value = pub.publicUrl; st.textContent = 'Видео амжилттай хуулагдлаа.';
      if (!$('#sysPosterUrl', modalRoot).value.trim()) {
        try {
          const blob = await captureVideoFrameBlob(f);
          const pPath = 'posters/' + safeStorageName(f.name + '.jpg', 'jpg');
          const { error: pe } = await sb.storage.from(VIDEO_BUCKET).upload(pPath, blob, { contentType: 'image/jpeg', upsert: false });
          if (!pe) { const { data: pPub } = sb.storage.from(VIDEO_BUCKET).getPublicUrl(pPath); $('#sysPosterUrl', modalRoot).value = pPub.publicUrl; $('#posterUpStatus', modalRoot).textContent = 'Видеоноос постер зураг автоматаар авлаа.'; }
        } catch (_) {}
      }
      setBtnBusy(btn, false); toast('Видео хуулагдлаа', 'ok');
    };
    $('#btnUploadPoster', modalRoot).onclick = async () => {
      const f = $('#sysPosterFile', modalRoot).files[0], st = $('#posterUpStatus', modalRoot), btn = $('#btnUploadPoster', modalRoot);
      if (!f) { toast('Зураг сонгоно уу', 'err'); return; }
      if (f.size > IMG_MAX_BYTES) { toast('Зураг 5 MB-аас хэтэрч байна', 'err'); return; }
      const path = 'posters/' + safeStorageName(f.name, 'jpg');
      setBtnBusy(btn, true, 'Хуулж байна…');
      const { error } = await sb.storage.from(VIDEO_BUCKET).upload(path, f, { contentType: f.type || IMG_EXT_MIME[fileExt(f.name)] || 'image/jpeg', upsert: false });
      setBtnBusy(btn, false);
      if (error) { st.textContent = 'Алдаа: ' + error.message; return; }
      const { data: pub } = sb.storage.from(VIDEO_BUCKET).getPublicUrl(path);
      $('#sysPosterUrl', modalRoot).value = pub.publicUrl; st.textContent = 'Постер зураг хуулагдлаа.'; toast('Постер зураг хуулагдлаа', 'ok');
    };
    $('#btnUploadPdf', modalRoot).onclick = async () => {
      const f = $('#sysPdfFile', modalRoot).files[0], st = $('#pdfUpStatus', modalRoot), btn = $('#btnUploadPdf', modalRoot);
      if (!f) { toast('PDF файл сонгоно уу', 'err'); return; }
      if (f.size > PDF_MAX_BYTES) { toast('PDF файл 25 MB-аас хэтэрч байна', 'err'); return; }
      const path = 'guides/' + safeStorageName(f.name, 'pdf');
      setBtnBusy(btn, true, 'Хуулж байна…');
      const { error } = await sb.storage.from(VIDEO_BUCKET).upload(path, f, { contentType: 'application/pdf', upsert: false });
      setBtnBusy(btn, false);
      if (error) { st.textContent = 'Алдаа: ' + error.message; return; }
      const { data: pub } = sb.storage.from(VIDEO_BUCKET).getPublicUrl(path);
      $('#sysPdfUrl', modalRoot).value = pub.publicUrl;
      if (!$('#sysPdfName', modalRoot).value.trim()) $('#sysPdfName', modalRoot).value = f.name;
      st.textContent = 'PDF гарын авлага хуулагдлаа.'; toast('PDF хуулагдлаа', 'ok');
    };
    $('#sysForm', modalRoot).onsubmit = async e => {
      e.preventDefault();
      const btn = $('#btnSaveSys', modalRoot); const title = $('#sysTitle', modalRoot).value.trim(); if (!title) return;
      const stepsArr = $('#sysSteps', modalRoot).value.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
      const payload = {
        title, slug: existing ? existing.slug : slugify(title), category: $('#sysCat', modalRoot).value.trim() || 'Ерөнхий',
        duration: $('#sysDur', modalRoot).value.trim(), sort_order: parseInt($('#sysOrder', modalRoot).value, 10) || 0,
        is_active: $('#sysActive', modalRoot).value === 'true', description: $('#sysDesc', modalRoot).value.trim(),
        steps: stepsArr, video_url: $('#sysVideoUrl', modalRoot).value.trim(),
        poster_url: $('#sysPosterUrl', modalRoot).value.trim() || null,
        guide_pdf_url: $('#sysPdfUrl', modalRoot).value.trim() || null,
        guide_pdf_name: $('#sysPdfName', modalRoot).value.trim() || null,
        icon: existing ? (existing.icon || 'video') : 'video', updated_at: new Date().toISOString()
      };
      setBtnBusy(btn, true, 'Хадгалж байна…');
      const res = isEdit
        ? await sb.from('training_systems').update(payload).eq('id', existing.id).select('*').single()
        : await sb.from('training_systems').insert(payload).select('*').single();
      setBtnBusy(btn, false);
      if (res.error) { toast('Хадгалахад алдаа: ' + res.error.message, 'err'); return; }
      closeModal(); await loadPortalData(true); toast(isEdit ? 'Хичээл шинэчлэгдлээ' : 'Шинэ хичээл нэмэгдлээ', 'ok'); renderAdmin();
    };
  }


  // ====== v17 — Цайвар / Харанхуй горим ======
  const THEME_KEY = 'surgalt_theme';
  function currentTheme() {
    return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  }
  function syncThemeControls() {
    const dark = currentTheme() === 'dark';
    const label = dark ? 'Цайвар горим' : 'Харанхуй горим';
    document.querySelectorAll('[data-theme-toggle]').forEach(btn => {
      btn.setAttribute('aria-label', label);
      btn.setAttribute('title', label);
      btn.setAttribute('aria-pressed', String(dark));
    });
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#11140F' : '#F6F2E8');
  }
  function applyThemeDom(theme, persist) {
    const root = document.documentElement;
    root.setAttribute('data-theme', theme === 'dark' ? 'dark' : 'light');
    if (persist) { try { localStorage.setItem(THEME_KEY, theme); } catch (_) {} }
    syncThemeControls();
  }
  function setTheme(theme, persist, origin) {
    const root = document.documentElement;
    const next = theme === 'dark' ? 'dark' : 'light';
    if (origin && typeof document.startViewTransition === 'function' && !prefersReducedMotion()) {
      const x = Math.round(origin.x);
      const y = Math.round(origin.y);
      const maxR = Math.ceil(Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y)));
      root.classList.add('vt-theme-reveal');
      const vt = document.startViewTransition(() => applyThemeDom(next, persist));
      vt.ready.then(() => {
        document.documentElement.animate(
          { clipPath: ['circle(0px at ' + x + 'px ' + y + 'px)', 'circle(' + maxR + 'px at ' + x + 'px ' + y + 'px)'] },
          { duration: 480, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', pseudoElement: '::view-transition-new(root)' }
        );
      }).catch(() => {});
      vt.finished.finally(() => root.classList.remove('vt-theme-reveal'));
      return;
    }
    root.classList.add('theme-anim');
    applyThemeDom(next, persist);
    window.clearTimeout(setTheme._t);
    setTheme._t = window.setTimeout(() => root.classList.remove('theme-anim'), 420);
  }
  function themeToggleHtml(extraCls) {
    const dark = currentTheme() === 'dark';
    const label = dark ? 'Цайвар горим' : 'Харанхуй горим';
    return '<button type="button" class="theme-toggle ' + (extraCls || '') + '" data-theme-toggle aria-label="' + label + '" title="' + label + '" aria-pressed="' + dark + '">' +
      '<svg class="theme-ico theme-ico-moon" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5a8.5 8.5 0 1 0 10.7 10.7z"/></svg>' +
      '<svg class="theme-ico theme-ico-sun" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/></svg>' +
      (extraCls && extraCls.indexOf('theme-toggle-auth') !== -1 ? '<span class="theme-toggle-text">' + label + '</span>' : '') +
    '</button>';
  }
  document.addEventListener('click', e => {
    const btn = e.target && e.target.closest ? e.target.closest('[data-theme-toggle]') : null;
    if (!btn) return;
    e.preventDefault();
    const r = btn.getBoundingClientRect();
    const origin = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    const nextTheme = currentTheme() === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme, true, origin);
    const txt = btn.querySelector('.theme-toggle-text');
    if (txt) txt.textContent = nextTheme === 'dark' ? 'Цайвар горим' : 'Харанхуй горим';
  });

  // Subtle magnetic pull on primary CTA buttons (mouse pointer only)
  {
    let magBtn = null;
    let magRect = null;
    let magRaf = 0;
    let magX = 0, magY = 0;
    document.addEventListener('pointermove', e => {
      if (prefersReducedMotion() || (e.pointerType && e.pointerType !== 'mouse')) return;
      const btn = e.target && e.target.closest ? e.target.closest('.btn-primary') : null;
      if (btn !== magBtn) {
        if (magBtn) {
          magBtn.classList.remove('is-magnetic');
          magBtn.style.removeProperty('--mag-x');
          magBtn.style.removeProperty('--mag-y');
        }
        magBtn = (btn && !btn.disabled) ? btn : null;
        magRect = magBtn ? magBtn.getBoundingClientRect() : null;
        if (magBtn) magBtn.classList.add('is-magnetic');
      }
      if (!magBtn || !magRect || !magRect.width || !magRect.height) return;
      magX = ((e.clientX - magRect.left) / magRect.width - 0.5) * 6.5;
      magY = ((e.clientY - magRect.top) / magRect.height - 0.5) * 5.0;
      if (magRaf) return;
      magRaf = requestAnimationFrame(() => {
        magRaf = 0;
        if (!magBtn) return;
        magBtn.style.setProperty('--mag-x', magX.toFixed(1) + 'px');
        magBtn.style.setProperty('--mag-y', magY.toFixed(1) + 'px');
      });
    }, { passive: true });
    document.addEventListener('pointerleave', () => {
      if (magBtn) {
        magBtn.classList.remove('is-magnetic');
        magBtn.style.removeProperty('--mag-x');
        magBtn.style.removeProperty('--mag-y');
        magBtn = null; magRect = null;
      }
    }, { passive: true });
  }

  // Global button click ripple (lightweight, transform/opacity only)
  document.addEventListener('pointerdown', e => {
    if (prefersReducedMotion()) return;
    const btn = e.target && e.target.closest ? e.target.closest('.btn, .cat-pill, .speed-pill, .detail-tab, .sidebar-tab') : null;
    if (!btn || btn.disabled) return;
    const r = btn.getBoundingClientRect();
    const size = Math.max(r.width, r.height, 44);
    const rip = document.createElement('span');
    rip.className = 'btn-ripple';
    rip.style.width = size + 'px';
    rip.style.height = size + 'px';
    rip.style.left = (e.clientX - r.left) + 'px';
    rip.style.top = (e.clientY - r.top) + 'px';
    btn.appendChild(rip);
    rip.addEventListener('animationend', () => rip.remove(), { once: true });
    setTimeout(() => { if (rip.parentNode) rip.remove(); }, 600);
  }, { passive: true });

  // Sticky topbar subtle compaction on scroll
  window.addEventListener('scroll', () => {
    if (!siteHeader) return;
    siteHeader.classList.toggle('is-scrolled', window.scrollY > 14);
  }, { passive: true });
  try {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onSys = ev => {
      let saved = null; try { saved = localStorage.getItem(THEME_KEY); } catch (_) {}
      if (saved !== 'dark' && saved !== 'light') setTheme(ev.matches ? 'dark' : 'light', false);
    };
    if (mq.addEventListener) mq.addEventListener('change', onSys); else if (mq.addListener) mq.addListener(onSys);
  } catch (_) {}
  window.addEventListener('storage', e => {
    if (e.key === THEME_KEY && (e.newValue === 'dark' || e.newValue === 'light')) setTheme(e.newValue, false);
  });
  syncThemeControls();

  async function init() {
    if (window.V24Kit) window.V24Kit.runBrandIntro();
    window.addEventListener('hashchange', renderRoute);
    sb.auth.onAuthStateChange(async (event, session) => {
      if (event === 'SIGNED_IN' && session && session.user && !state.authUser) {
        await syncAuthSession(); state.loadedData = false; renderRoute();
      }
    });
    await syncAuthSession();
    await renderRoute();
  }

  init();
})();