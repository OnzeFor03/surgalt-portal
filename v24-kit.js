(() => {
  'use strict';

  function reducedMotion() {
    return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function fmtTime(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0');
  }

  // =========================================================================
  // 1. BRAND INTRO ANIMATION (once per session, skippable, <= 1.35s)
  // =========================================================================
  function runBrandIntro() {
    if (reducedMotion()) return;
    try {
      if (sessionStorage.getItem('surgalt_intro_seen') === '1') return;
      sessionStorage.setItem('surgalt_intro_seen', '1');
    } catch (_) {}

    const el = document.createElement('div');
    el.id = 'brandIntro';
    el.className = 'brand-intro';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-label', 'Төрийн цахим үйлчилгээний зохицуулалтын газар — Сургалтын сан');
    el.innerHTML =
      '<div class="brand-intro-bg" aria-hidden="true"></div>' +
      '<div class="brand-intro-core">' +
        '<div class="brand-intro-emblem-wrap">' +
          '<svg class="brand-intro-ring" viewBox="0 0 120 120" width="112" height="112" aria-hidden="true">' +
            '<circle class="brand-intro-ring-track" cx="60" cy="60" r="52"/>' +
            '<circle class="brand-intro-ring-arc" cx="60" cy="60" r="52"/>' +
          '</svg>' +
          '<img class="brand-intro-emblem" src="assets/emblem.svg" width="60" height="60" alt="ТЦҮЗГ">' +
        '</div>' +
        '<div class="brand-intro-text">' +
          '<div class="brand-intro-org">Төрийн цахим үйлчилгээний зохицуулалтын газар</div>' +
          '<div class="brand-intro-title">Цахим сургалтын сан</div>' +
        '</div>' +
      '</div>' +
      '<div class="brand-intro-skip">Алгасахын тулд дарна уу</div>';

    document.body.appendChild(el);
    let dismissed = false;
    const dismiss = () => {
      if (dismissed) return;
      dismissed = true;
      el.classList.add('is-exiting');
      setTimeout(() => { if (el.parentNode) el.remove(); }, 380);
    };
    el.addEventListener('click', dismiss, { once: true });
    const onKey = e => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.code === 'Space') {
        document.removeEventListener('keydown', onKey);
        dismiss();
      }
    };
    document.addEventListener('keydown', onKey);
    setTimeout(() => {
      document.removeEventListener('keydown', onKey);
      dismiss();
    }, 1020);
  }

  // =========================================================================
  // 2. KINETIC HEADLINES (word-by-word masked slide-up)
  // =========================================================================
  function applyKineticHeadlines(root) {
    if (!root) return;
    const targets = root.querySelectorAll('[data-kinetic], .auth-headline, .catalog-title, .lesson-main-title, .featured-title');
    const rm = reducedMotion();
    targets.forEach(el => {
      if (el.dataset.kineticDone === '1') return;
      const raw = (el.textContent || '').trim();
      if (!raw) return;
      el.dataset.kineticDone = '1';
      if (rm) return;
      el.setAttribute('aria-label', raw);
      const words = raw.split(/\s+/);
      el.innerHTML = words.map((w, i) =>
        '<span class="kh-mask" aria-hidden="true"><span class="kh-word" style="--wi:' + Math.min(i, 12) + '">' + escHtml(w) + '</span></span>'
      ).join(' ');
      el.classList.add('is-kinetic');
    });
  }

  // =========================================================================
  // 3. CUSTOM VIDEO PLAYER (chapters, scrub preview, volume, speed, kbd)
  // =========================================================================
  function parseStepChapters(steps, duration) {
    if (!Array.isArray(steps) || !steps.length) return [];
    const dur = Math.max(1, Number(duration) || 0);
    const tsRe = /\b(\d{1,2}):(\d{2})\b/;
    const parsed = steps.map((txt, idx) => {
      const m = String(txt || '').match(tsRe);
      const explicitSec = m ? (parseInt(m[1], 10) * 60 + parseInt(m[2], 10)) : null;
      return { idx, title: String(txt || '').replace(tsRe, '').replace(/^[-–—:\s]+/, '').trim() || ('Алхам ' + (idx + 1)), explicitSec };
    });
    const hasExplicit = parsed.some(c => c.explicitSec !== null);
    return parsed.map((c, i) => {
      const time = hasExplicit && c.explicitSec !== null
        ? Math.min(dur - 0.5, Math.max(0, c.explicitSec))
        : (dur > 1 ? +((i / parsed.length) * dur).toFixed(2) : 0);
      return { idx: i, title: c.title, time };
    });
  }

  function initCustomVideoPlayer(opts) {
    const { stageEl, videoEl, steps, posterUrl, title, onSpeedChange, getPlaybackRate, registerCleanup } = opts;
    if (!stageEl || !videoEl) return null;

    videoEl.removeAttribute('controls');
    videoEl.controls = false;
    stageEl.classList.add('vp-stage');

    const overlay = document.createElement('div');
    overlay.className = 'vp-shell is-paused';
    overlay.innerHTML =
      '<div class="vp-click-zone" aria-label="Тоглуулах эсвэл түр зогсоох">' +
        '<div class="vp-center-btn" aria-hidden="true">' +
          '<svg class="vp-ico-play" width="28" height="28" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.14v13.72a1 1 0 0 0 1.5.86l11.25-6.86a1 1 0 0 0 0-1.72L9.5 4.28A1 1 0 0 0 8 5.14z"/></svg>' +
          '<svg class="vp-ico-pause" width="28" height="28" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4.2" height="16" rx="1.4"/><rect x="13.8" y="4" width="4.2" height="16" rx="1.4"/></svg>' +
        '</div>' +
        '<div class="vp-seek-badge" id="vpSeekBadge" aria-hidden="true"></div>' +
      '</div>' +
      '<div class="vp-controls">' +
        '<div class="vp-timeline-wrap">' +
          '<div class="vp-preview" id="vpPreview" hidden>' +
            '<div class="vp-preview-frame"><canvas class="vp-preview-canvas" width="160" height="90"></canvas></div>' +
            '<div class="vp-preview-meta"><span class="vp-preview-time tnum">00:00</span><span class="vp-preview-chap"></span></div>' +
          '</div>' +
          '<div class="vp-timeline" id="vpTimeline" role="slider" tabindex="0" aria-label="Видеоны явц" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">' +
            '<div class="vp-track">' +
              '<div class="vp-buffered" id="vpBuffered"></div>' +
              '<div class="vp-played" id="vpPlayed"></div>' +
              '<div class="vp-chapters" id="vpChapters"></div>' +
            '</div>' +
            '<div class="vp-thumb" id="vpThumb"></div>' +
          '</div>' +
        '</div>' +
        '<div class="vp-bar">' +
          '<div class="vp-bar-left">' +
            '<button type="button" class="vp-btn vp-play-btn" id="vpPlayBtn" aria-label="Тоглуулах">' +
              '<svg class="vp-ico-play" width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.14v13.72a1 1 0 0 0 1.5.86l11.25-6.86a1 1 0 0 0 0-1.72L9.5 4.28A1 1 0 0 0 8 5.14z"/></svg>' +
              '<svg class="vp-ico-pause" width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1.2"/><rect x="14" y="4" width="4" height="16" rx="1.2"/></svg>' +
            '</button>' +
            '<div class="vp-vol-wrap">' +
              '<button type="button" class="vp-btn" id="vpMuteBtn" aria-label="Дуу хаах">' +
                '<svg class="vp-ico-vol" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>' +
                '<svg class="vp-ico-muted" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>' +
              '</button>' +
              '<input type="range" class="vp-vol-slider" id="vpVolSlider" min="0" max="1" step="0.05" value="1" aria-label="Дууны түвшин">' +
            '</div>' +
            '<span class="vp-time tnum"><span id="vpCurTime">00:00</span> <span class="vp-time-sep">/</span> <span id="vpDurTime">00:00</span></span>' +
            '<span class="vp-chap-pill" id="vpChapPill" hidden></span>' +
          '</div>' +
          '<div class="vp-bar-right">' +
            '<button type="button" class="vp-speed-btn tnum" id="vpSpeedBtn" title="Тоглуулах хурд">' + (getPlaybackRate ? getPlaybackRate() : 1) + 'x</button>' +
            '<button type="button" class="vp-btn" id="vpFsBtn" aria-label="Бүтэн дэлгэц">' +
              '<svg class="vp-ico-fs" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>' +
              '<svg class="vp-ico-fs-exit" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="14" y1="10" x2="21" y2="3"/><line x1="3" y1="21" x2="10" y2="14"/></svg>' +
            '</button>' +
          '</div>' +
        '</div>' +
      '</div>';

    stageEl.appendChild(overlay);

    const clickZone = overlay.querySelector('.vp-click-zone');
    const playBtn = overlay.querySelector('#vpPlayBtn');
    const muteBtn = overlay.querySelector('#vpMuteBtn');
    const volSlider = overlay.querySelector('#vpVolSlider');
    const curTimeEl = overlay.querySelector('#vpCurTime');
    const durTimeEl = overlay.querySelector('#vpDurTime');
    const timeline = overlay.querySelector('#vpTimeline');
    const playedEl = overlay.querySelector('#vpPlayed');
    const bufferedEl = overlay.querySelector('#vpBuffered');
    const thumbEl = overlay.querySelector('#vpThumb');
    const chaptersEl = overlay.querySelector('#vpChapters');
    const chapPill = overlay.querySelector('#vpChapPill');
    const previewEl = overlay.querySelector('#vpPreview');
    const previewCanvas = overlay.querySelector('.vp-preview-canvas');
    const previewTimeEl = overlay.querySelector('.vp-preview-time');
    const previewChapEl = overlay.querySelector('.vp-preview-chap');
    const speedBtn = overlay.querySelector('#vpSpeedBtn');
    const fsBtn = overlay.querySelector('#vpFsBtn');
    const seekBadge = overlay.querySelector('#vpSeekBadge');

    // Hidden probe video for hover thumbnail frame capture
    const probeVideo = document.createElement('video');
    probeVideo.muted = true;
    probeVideo.playsInline = true;
    probeVideo.preload = 'metadata';
    probeVideo.crossOrigin = 'anonymous';
    probeVideo.src = videoEl.currentSrc || videoEl.getAttribute('src') || '';
    let probeReady = false;
    let probeBusy = false;
    let probePendingTime = null;
    probeVideo.addEventListener('loadedmetadata', () => { probeReady = true; });
    const pCtx = previewCanvas.getContext('2d');

    function drawFallbackThumb(t) {
      if (!pCtx) return;
      const g = pCtx.createLinearGradient(0, 0, 160, 90);
      g.addColorStop(0, '#1C2B42');
      g.addColorStop(1, '#364427');
      pCtx.fillStyle = g;
      pCtx.fillRect(0, 0, 160, 90);
      pCtx.fillStyle = 'rgba(222, 184, 98, 0.9)';
      pCtx.font = '600 13px Manrope, Inter, sans-serif';
      pCtx.textAlign = 'center';
      pCtx.fillText(fmtTime(t), 80, 50);
    }

    probeVideo.addEventListener('seeked', () => {
      probeBusy = false;
      try {
        if (pCtx && probeVideo.videoWidth > 0) {
          pCtx.drawImage(probeVideo, 0, 0, 160, 90);
        }
      } catch (_) {
        drawFallbackThumb(probeVideo.currentTime || 0);
      }
      if (probePendingTime !== null) {
        const nextT = probePendingTime;
        probePendingTime = null;
        requestProbeFrame(nextT);
      }
    });

    function requestProbeFrame(t) {
      if (!probeReady) { drawFallbackThumb(t); return; }
      if (probeBusy) { probePendingTime = t; return; }
      probeBusy = true;
      try { probeVideo.currentTime = t; } catch (_) { probeBusy = false; drawFallbackThumb(t); }
    }

    let chapters = [];
    let hideTimer = 0;
    let seekBadgeTimer = 0;
    let dragging = false;

    function showSeekBadge(text) {
      if (!seekBadge) return;
      seekBadge.textContent = text;
      seekBadge.classList.remove('is-show');
      void seekBadge.offsetWidth;
      seekBadge.classList.add('is-show');
      clearTimeout(seekBadgeTimer);
      seekBadgeTimer = setTimeout(() => seekBadge.classList.remove('is-show'), 560);
    }

    function revealControls() {
      overlay.classList.remove('is-idle');
      clearTimeout(hideTimer);
      if (!videoEl.paused && !dragging) {
        hideTimer = setTimeout(() => {
          if (!videoEl.paused && !dragging) overlay.classList.add('is-idle');
        }, 2600);
      }
    }

    function renderChapters() {
      const dur = videoEl.duration || 0;
      if (!dur || !Array.isArray(steps) || !steps.length) { chaptersEl.innerHTML = ''; return; }
      chapters = parseStepChapters(steps, dur);
      chaptersEl.innerHTML = chapters.map(ch => {
        const pct = Math.min(99, Math.max(0.5, (ch.time / dur) * 100));
        return '<span class="vp-chap-tick" style="left:' + pct.toFixed(2) + '%" title="' + escHtml(ch.title) + '"></span>';
      }).join('');
    }

    function chapterAt(sec) {
      if (!chapters.length) return null;
      let cur = chapters[0];
      for (const ch of chapters) {
        if (sec >= ch.time - 0.25) cur = ch;
      }
      return cur;
    }

    function syncProgress() {
      const dur = videoEl.duration || 0;
      const cur = videoEl.currentTime || 0;
      const pct = dur > 0 ? Math.min(100, Math.max(0, (cur / dur) * 100)) : 0;
      playedEl.style.transform = 'scaleX(' + (pct / 100).toFixed(4) + ')';
      thumbEl.style.left = pct.toFixed(2) + '%';
      timeline.setAttribute('aria-valuenow', String(Math.round(pct)));
      curTimeEl.textContent = fmtTime(cur);
      if (dur > 0) durTimeEl.textContent = fmtTime(dur);
      if (videoEl.buffered && videoEl.buffered.length && dur > 0) {
        const bEnd = videoEl.buffered.end(videoEl.buffered.length - 1);
        bufferedEl.style.transform = 'scaleX(' + Math.min(1, bEnd / dur).toFixed(4) + ')';
      }
      const ch = chapterAt(cur);
      if (ch && chapPill) {
        chapPill.hidden = false;
        chapPill.textContent = (ch.idx + 1) + '. ' + ch.title;
      }
    }

    function syncPlayState() {
      const paused = videoEl.paused;
      overlay.classList.toggle('is-paused', paused);
      playBtn.setAttribute('aria-label', paused ? 'Тоглуулах' : 'Түр зогсоох');
      if (paused) { clearTimeout(hideTimer); overlay.classList.remove('is-idle'); }
      else revealControls();
    }

    function syncVolume() {
      const muted = videoEl.muted || videoEl.volume === 0;
      overlay.classList.toggle('is-muted', muted);
      volSlider.value = muted ? '0' : String(videoEl.volume);
      muteBtn.setAttribute('aria-label', muted ? 'Дуу нээх' : 'Дуу хаах');
    }

    function togglePlay() {
      if (videoEl.paused) {
        videoEl.play().catch(() => {});
        showSeekBadge('Тоглуулж байна');
      } else {
        videoEl.pause();
        showSeekBadge('Түр зогсоолоо');
      }
    }

    function seekByRatio(clientX) {
      const rect = timeline.getBoundingClientRect();
      if (!rect.width) return 0;
      const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      const dur = videoEl.duration || 0;
      if (dur > 0) {
        videoEl.currentTime = ratio * dur;
        syncProgress();
      }
      return ratio;
    }

    function updatePreview(clientX) {
      const rect = timeline.getBoundingClientRect();
      const dur = videoEl.duration || 0;
      if (!rect.width || !dur) return;
      const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      const t = ratio * dur;
      previewEl.hidden = false;
      const px = Math.min(rect.width - 88, Math.max(88, clientX - rect.left));
      previewEl.style.left = px + 'px';
      previewTimeEl.textContent = fmtTime(t);
      const ch = chapterAt(t);
      previewChapEl.textContent = ch ? ch.title : (title || '');
      requestProbeFrame(t);
    }

    clickZone.addEventListener('click', e => {
      if (e.pointerType === 'touch' && overlay.classList.contains('is-idle')) {
        revealControls();
        return;
      }
      togglePlay();
    });
    playBtn.addEventListener('click', togglePlay);
    muteBtn.addEventListener('click', () => {
      videoEl.muted = !videoEl.muted;
      if (!videoEl.muted && videoEl.volume === 0) videoEl.volume = 0.8;
      syncVolume();
      showSeekBadge(videoEl.muted ? 'Дуу хаалаа' : 'Дуу нээлээ');
    });
    volSlider.addEventListener('input', () => {
      const v = Number(volSlider.value);
      videoEl.volume = v;
      videoEl.muted = v === 0;
      syncVolume();
    });

    const SPEEDS = [0.75, 1, 1.25, 1.5, 2];
    speedBtn.addEventListener('click', () => {
      const cur = Number(videoEl.playbackRate) || 1;
      const next = SPEEDS[(SPEEDS.indexOf(cur) + 1) % SPEEDS.length];
      videoEl.playbackRate = next;
      speedBtn.textContent = next + 'x';
      if (onSpeedChange) onSpeedChange(next);
      showSeekBadge('Хурд ' + next + 'x');
    });

    const toggleFs = () => {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      else if (stageEl.requestFullscreen) stageEl.requestFullscreen().catch(() => {});
      else if (videoEl.webkitEnterFullscreen) { try { videoEl.webkitEnterFullscreen(); } catch (_) {} }
    };
    fsBtn.addEventListener('click', toggleFs);

    const onFsChange = () => {
      overlay.classList.toggle('is-fs', document.fullscreenElement === stageEl);
    };
    document.addEventListener('fullscreenchange', onFsChange);

    timeline.addEventListener('pointerdown', e => {
      dragging = true;
      overlay.classList.add('is-scrubbing');
      if (timeline.setPointerCapture) { try { timeline.setPointerCapture(e.pointerId); } catch (_) {} }
      seekByRatio(e.clientX);
      updatePreview(e.clientX);
    });
    timeline.addEventListener('pointermove', e => {
      if (dragging) seekByRatio(e.clientX);
      updatePreview(e.clientX);
    });
    const endDrag = () => {
      if (!dragging) return;
      dragging = false;
      overlay.classList.remove('is-scrubbing');
      revealControls();
    };
    timeline.addEventListener('pointerup', endDrag);
    timeline.addEventListener('pointercancel', endDrag);
    timeline.addEventListener('pointerleave', () => { if (!dragging) previewEl.hidden = true; });

    stageEl.addEventListener('pointermove', revealControls, { passive: true });
    stageEl.addEventListener('pointerleave', () => {
      if (!videoEl.paused && !dragging) overlay.classList.add('is-idle');
    }, { passive: true });

    videoEl.addEventListener('loadedmetadata', () => { renderChapters(); syncProgress(); });
    videoEl.addEventListener('durationchange', () => { renderChapters(); syncProgress(); });
    videoEl.addEventListener('timeupdate', syncProgress);
    videoEl.addEventListener('progress', syncProgress);
    videoEl.addEventListener('play', syncPlayState);
    videoEl.addEventListener('pause', syncPlayState);
    videoEl.addEventListener('volumechange', syncVolume);
    videoEl.addEventListener('ratechange', () => {
      speedBtn.textContent = (Number(videoEl.playbackRate) || 1) + 'x';
    });

    if (videoEl.readyState >= 1) { renderChapters(); syncProgress(); }
    syncPlayState();
    syncVolume();

    if (registerCleanup) {
      registerCleanup(() => {
        clearTimeout(hideTimer);
        clearTimeout(seekBadgeTimer);
        document.removeEventListener('fullscreenchange', onFsChange);
        probeVideo.removeAttribute('src');
        probeVideo.load();
      });
    }

    return {
      syncSpeed(sp) { speedBtn.textContent = sp + 'x'; },
      showFeedback(txt) { showSeekBadge(txt); },
      toggleFullscreen: toggleFs
    };
  }

  // =========================================================================
  // 4. LESSON COMPLETION CELEBRATION + A4 LANDSCAPE CERTIFICATE PDF
  // =========================================================================
  function makeCertCode(learnerName, lessonId) {
    const raw = String(learnerName || 'learner') + '|' + String(lessonId || 'lesson');
    let h = 2166136261;
    for (let i = 0; i < raw.length; i++) {
      h ^= raw.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    const hex = (h >>> 0).toString(16).toUpperCase().padStart(6, '0').slice(0, 6);
    const yr = new Date().getFullYear();
    return 'ТЦҮЗГ-' + yr + '-' + hex;
  }

  function loadImg(src) {
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  function wrapCanvasText(ctx, text, maxW) {
    const words = String(text || '').split(/\s+/);
    const lines = [];
    let cur = '';
    for (const w of words) {
      const test = cur ? (cur + ' ' + w) : w;
      if (ctx.measureText(test).width > maxW && cur) {
        lines.push(cur);
        cur = w;
      } else {
        cur = test;
      }
    }
    if (cur) lines.push(cur);
    return lines;
  }

  async function renderCertificateCanvas(info) {
    if (document.fonts && document.fonts.ready) {
      try { await document.fonts.ready; } catch (_) {}
    }
    const W = 2480;
    const H = 1754;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    // Warm cream parchment background
    const bgGrad = ctx.createLinearGradient(0, 0, W, H);
    bgGrad.addColorStop(0, '#FAF7F0');
    bgGrad.addColorStop(0.5, '#F6F2E8');
    bgGrad.addColorStop(1, '#EFE8D8');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Subtle olive-gold topographic watermark arcs
    ctx.save();
    ctx.strokeStyle = 'rgba(75, 89, 54, 0.055)';
    ctx.lineWidth = 2;
    for (let r = 240; r <= 1200; r += 110) {
      ctx.beginPath();
      ctx.arc(W * 0.88, H * 0.16, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(W * 0.12, H * 0.86, r * 0.85, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // Outer architectural Navy border
    ctx.strokeStyle = '#1C2B42';
    ctx.lineWidth = 10;
    ctx.strokeRect(72, 72, W - 144, H - 144);

    // Inner Gold accent border
    ctx.strokeStyle = '#C4963B';
    ctx.lineWidth = 3.5;
    ctx.strokeRect(98, 98, W - 196, H - 196);

    // Corner gold ornaments
    const corners = [
      [98, 98, 1, 1], [W - 98, 98, -1, 1],
      [98, H - 98, 1, -1], [W - 98, H - 98, -1, -1]
    ];
    ctx.fillStyle = '#C4963B';
    corners.forEach(([cx, cy, dx, dy]) => {
      ctx.fillRect(cx, cy, dx * 44, dy * 6);
      ctx.fillRect(cx, cy, dx * 6, dy * 44);
      ctx.beginPath();
      ctx.arc(cx + dx * 24, cy + dy * 24, 5, 0, Math.PI * 2);
      ctx.fill();
    });

    // Top olive-navy header accent bar
    const topGrad = ctx.createLinearGradient(W * 0.25, 0, W * 0.75, 0);
    topGrad.addColorStop(0, 'rgba(75, 89, 54, 0)');
    topGrad.addColorStop(0.5, '#C4963B');
    topGrad.addColorStop(1, 'rgba(75, 89, 54, 0)');
    ctx.fillStyle = topGrad;
    ctx.fillRect(W * 0.25, 134, W * 0.5, 3);

    // Emblem
    const emblem = await loadImg('assets/emblem.svg');
    if (emblem) {
      ctx.drawImage(emblem, W / 2 - 74, 168, 148, 148);
    }

    // Organization name
    ctx.fillStyle = '#1C2B42';
    ctx.font = '700 32px Manrope, Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ТӨРИЙН ЦАХИМ ҮЙЛЧИЛГЭЭНИЙ ЗОХИЦУУЛАЛТЫН ГАЗАР', W / 2, 376);

    ctx.fillStyle = '#4B5936';
    ctx.font = '600 24px Manrope, Inter, sans-serif';
    ctx.fillText('ЦАХИМ УР ЧАДВАРЫН СУРГАЛТЫН ПЛАТФОРМ', W / 2, 422);

    // Title
    ctx.fillStyle = '#C4963B';
    ctx.font = '800 84px Manrope, Inter, sans-serif';
    ctx.fillText('БАТЛАМЖ ГЭРЧИЛГЭЭ', W / 2, 560);

    // Gold divider
    ctx.fillStyle = '#C4963B';
    ctx.fillRect(W / 2 - 180, 594, 360, 4);

    // Sub-kicker
    ctx.fillStyle = '#576054';
    ctx.font = '500 30px Manrope, Inter, sans-serif';
    ctx.fillText('Энэхүү гэрчилгээг дараах суралцагчид олгов:', W / 2, 682);

    // Learner Full Name
    ctx.fillStyle = '#1C2B42';
    ctx.font = '800 76px Manrope, Inter, sans-serif';
    ctx.fillText(String(info.learnerName || 'Суралцагч'), W / 2, 796);

    // Name underline
    ctx.fillStyle = 'rgba(75, 89, 54, 0.28)';
    ctx.fillRect(W / 2 - 340, 826, 680, 2.5);

    // Lesson Title & Official Citation
    ctx.fillStyle = '#4B5936';
    ctx.font = '700 44px Manrope, Inter, sans-serif';
    const titleLines = wrapCanvasText(ctx, '«' + String(info.lessonTitle || 'Цахим сургалт') + '»', W - 460);
    let ty = 924;
    titleLines.slice(0, 2).forEach(line => {
      ctx.fillText(line, W / 2, ty);
      ty += 60;
    });

    ctx.fillStyle = '#3A4338';
    ctx.font = '500 31px Manrope, Inter, sans-serif';
    ctx.fillText('сэдэвт цахим ур чадварын видео сургалтыг амжилттай дүүргэснийг батламжлав.', W / 2, ty + 32);

    // Official Gold Seal (bottom center)
    const sx = W / 2, sy = 1390;
    ctx.save();
    ctx.beginPath();
    ctx.arc(sx, sy, 86, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(196, 150, 59, 0.14)';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#C4963B';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(sx, sy, 70, 0, Math.PI * 2);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#1C2B42';
    ctx.font = '800 22px Manrope, Inter, sans-serif';
    ctx.fillText('ТЦҮЗГ', sx, sy - 6);
    ctx.fillStyle = '#4B5936';
    ctx.font = '700 13.5px Manrope, Inter, sans-serif';
    ctx.fillText('БАТАЛГААЖУУЛАВ', sx, sy + 20);
    ctx.restore();

    // Bottom Left: Completion Date
    ctx.textAlign = 'left';
    ctx.fillStyle = '#6C7368';
    ctx.font = '600 22px Manrope, Inter, sans-serif';
    ctx.fillText('ОЛГОСОН ОГНОО', 210, 1368);
    ctx.fillStyle = '#1C2B42';
    ctx.font = '700 32px Manrope, Inter, sans-serif';
    ctx.fillText(String(info.dateStr || ''), 210, 1414);
    ctx.fillStyle = 'rgba(28, 43, 66, 0.22)';
    ctx.fillRect(210, 1432, 340, 2);

    // Bottom Right: Certificate Number
    ctx.textAlign = 'right';
    ctx.fillStyle = '#6C7368';
    ctx.font = '600 22px Manrope, Inter, sans-serif';
    ctx.fillText('ГЭРЧИЛГЭЭНИЙ ДУГААР', W - 210, 1368);
    ctx.fillStyle = '#1C2B42';
    ctx.font = '700 32px Manrope, Inter, sans-serif';
    ctx.fillText(String(info.certCode || ''), W - 210, 1414);
    ctx.fillStyle = 'rgba(28, 43, 66, 0.22)';
    ctx.fillRect(W - 550, 1432, 340, 2);

    // Footer URL
    ctx.textAlign = 'center';
    ctx.fillStyle = '#7A8176';
    ctx.font = '500 22px Manrope, Inter, sans-serif';
    ctx.fillText('surgalt.khurdan.mn · Төрийн цахим үйлчилгээний зохицуулалтын газар', W / 2, 1590);

    return canvas;
  }

  // Pure vanilla PDF 1.4 builder wrapping a high-DPI JPEG into A4 Landscape (841.89 x 595.28 pt)
  function buildA4LandscapePdfFromJpeg(jpegBytes, imgW, imgH) {
    const enc = new TextEncoder();
    const parts = [];
    const offsets = [0];
    let byteLen = 0;

    function pushStr(s) {
      const b = enc.encode(s);
      parts.push(b);
      byteLen += b.length;
    }
    function pushBytes(b) {
      parts.push(b);
      byteLen += b.length;
    }
    function startObj(n) {
      offsets[n] = byteLen;
      pushStr(n + ' 0 obj\n');
    }

    pushStr('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');
    startObj(1);
    pushStr('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

    startObj(2);
    pushStr('<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

    startObj(3);
    pushStr('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 841.89 595.28] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n');

    startObj(4);
    pushStr('<< /Type /XObject /Subtype /Image /Width ' + imgW + ' /Height ' + imgH + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + jpegBytes.length + ' >>\nstream\n');
    pushBytes(jpegBytes);
    pushStr('\nendstream\nendobj\n');

    const contentStream = 'q\n841.89 0 0 595.28 0 0 cm\n/Im0 Do\nQ\n';
    startObj(5);
    pushStr('<< /Length ' + contentStream.length + ' >>\nstream\n' + contentStream + 'endstream\nendobj\n');

    const xrefPos = byteLen;
    pushStr('xref\n0 6\n0000000000 65535 f \n');
    for (let i = 1; i <= 5; i++) {
      pushStr(String(offsets[i]).padStart(10, '0') + ' 00000 n \n');
    }
    pushStr('trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + xrefPos + '\n%%EOF\n');

    const out = new Uint8Array(byteLen);
    let pos = 0;
    for (const p of parts) { out.set(p, pos); pos += p.length; }
    return out;
  }

  async function generateCertificatePdfBytes(info) {
    const certCode = info.certCode || makeCertCode(info.learnerName, info.lessonId);
    const canvas = await renderCertificateCanvas({ ...info, certCode });
    const dataUrl = canvas.toDataURL('image/jpeg', 0.93);
    const b64 = dataUrl.split(',')[1];
    const bin = atob(b64);
    const jpegBytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) jpegBytes[i] = bin.charCodeAt(i);
    const pdfBytes = buildA4LandscapePdfFromJpeg(jpegBytes, canvas.width, canvas.height);
    return { pdfBytes, certCode };
  }

  async function downloadCertificatePdf(info) {
    const { pdfBytes, certCode } = await generateCertificatePdfBytes(info);
    const blob = new Blob([pdfBytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'gerchilgee-' + certCode.replace(/[^A-Za-z0-9-]+/g, '') + '.pdf';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return certCode;
  }

  function showCompletionCelebration(slotEl, info, onDownload) {
    if (!slotEl || slotEl.querySelector('.cert-celebrate')) return;
    const certCode = makeCertCode(info.learnerName, info.lessonId);
    const wrap = document.createElement('div');
    wrap.className = 'cert-celebrate';
    wrap.setAttribute('role', 'region');
    wrap.setAttribute('aria-label', 'Хичээл амжилттай дүүргэсэн баяр хүргэлт');
    wrap.innerHTML =
      '<div class="cert-celebrate-rays" aria-hidden="true"></div>' +
      '<div class="cert-celebrate-badge" aria-hidden="true">' +
        '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
          '<circle cx="12" cy="9" r="6"/><path d="M9.5 9.2l1.8 1.8 3.4-3.6"/><path d="M8.5 14.5L7 22l5-2.5L17 22l-1.5-7.5"/>' +
        '</svg>' +
      '</div>' +
      '<div class="cert-celebrate-copy">' +
        '<div class="cert-celebrate-kicker">Баяр хүргэе · Хичээл бүрэн дүүрлээ</div>' +
        '<div class="cert-celebrate-title">«' + escHtml(info.lessonTitle) + '» сургалтыг амжилттай дүүргэлээ</div>' +
        '<div class="cert-celebrate-sub tnum">Гэрчилгээний дугаар: ' + escHtml(certCode) + '</div>' +
      '</div>' +
      '<div class="cert-celebrate-actions">' +
        '<button type="button" class="btn btn-gold btn-sm" id="btnCelebrationCert">Гэрчилгээ татах (PDF)</button>' +
        '<button type="button" class="cert-celebrate-close" aria-label="Хаах">×</button>' +
      '</div>';

    slotEl.prepend(wrap);

    // Subtle gold/olive celebration particles
    if (!reducedMotion()) {
      const badge = wrap.querySelector('.cert-celebrate-badge');
      const rect = badge ? badge.getBoundingClientRect() : wrap.getBoundingClientRect();
      const layer = document.createElement('div');
      layer.className = 'sparkle-layer';
      layer.style.left = Math.round(rect.left + rect.width / 2) + 'px';
      layer.style.top = Math.round(rect.top + rect.height / 2) + 'px';
      const colors = ['#C4963B', '#DEB862', '#4B5936', '#8FA568', '#1C2B42'];
      for (let i = 0; i < 16; i++) {
        const dot = document.createElement('span');
        dot.className = 'sparkle-dot' + (i % 2 === 0 ? ' is-star' : '');
        const ang = (Math.PI * 2 * i) / 16 + (Math.random() - 0.5) * 0.3;
        const dist = 36 + Math.random() * 54;
        const sz = 4 + Math.random() * 4;
        dot.style.width = sz.toFixed(1) + 'px';
        dot.style.height = sz.toFixed(1) + 'px';
        dot.style.background = colors[i % colors.length];
        dot.style.setProperty('--dx', (Math.cos(ang) * dist).toFixed(1) + 'px');
        dot.style.setProperty('--dy', (Math.sin(ang) * dist - 14).toFixed(1) + 'px');
        dot.style.setProperty('--rot', Math.round((Math.random() - 0.5) * 260) + 'deg');
        dot.style.setProperty('--sp-dur', Math.round(620 + Math.random() * 240) + 'ms');
        layer.appendChild(dot);
      }
      document.body.appendChild(layer);
      setTimeout(() => layer.remove(), 980);
    }

    const dlBtn = wrap.querySelector('#btnCelebrationCert');
    if (dlBtn) {
      dlBtn.onclick = async () => {
        dlBtn.disabled = true;
        const prev = dlBtn.textContent;
        dlBtn.textContent = 'Бэлтгэж байна…';
        try {
          await (onDownload ? onDownload(certCode) : downloadCertificatePdf({ ...info, certCode }));
        } finally {
          dlBtn.disabled = false;
          dlBtn.textContent = prev;
        }
      };
    }
    const closeBtn = wrap.querySelector('.cert-celebrate-close');
    if (closeBtn) {
      closeBtn.onclick = () => {
        wrap.classList.add('is-leaving');
        setTimeout(() => wrap.remove(), 220);
      };
    }
  }

  // =========================================================================
  // 5. ADMIN LIVE SVG CHART (14d / 30d liquid toggle, self-draw, crosshair)
  // =========================================================================
  function renderAdminWatchChart(hostEl, dailyRows, opts) {
    if (!hostEl) return;
    const { initLiquid, ubDateStr } = opts || {};
    let rangeDays = 14;

    hostEl.innerHTML =
      '<div class="adm-chart-card">' +
        '<div class="adm-chart-head">' +
          '<div>' +
            '<div class="adm-chart-kicker">Өдрийн идэвхжил</div>' +
            '<h2 class="adm-chart-title">Сургалт үзсэн хугацааны график</h2>' +
          '</div>' +
          '<div class="adm-chart-right">' +
            '<div class="adm-chart-summary tnum" id="admChartSummary"></div>' +
            '<div class="adm-range-tabs" id="admRangeTabs" role="tablist" aria-label="Хугацааны муж">' +
              '<button type="button" class="adm-range-btn active" data-days="14">14 хоног</button>' +
              '<button type="button" class="adm-range-btn" data-days="30">30 хоног</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="adm-chart-stage" id="admChartStage">' +
          '<svg class="adm-chart-svg" id="admChartSvg" viewBox="0 0 860 240" preserveAspectRatio="none" role="img" aria-label="Өдрийн сургалт үзэлтийн график"></svg>' +
          '<div class="adm-chart-tooltip" id="admChartTooltip" hidden></div>' +
        '</div>' +
      '</div>';

    const tabsEl = hostEl.querySelector('#admRangeTabs');
    const rangeLiquid = initLiquid ? initLiquid(tabsEl, '.adm-range-btn', { variant: 'surface', mode: 'pill' }) : null;
    const svg = hostEl.querySelector('#admChartSvg');
    const stage = hostEl.querySelector('#admChartStage');
    const tooltip = hostEl.querySelector('#admChartTooltip');
    const summaryEl = hostEl.querySelector('#admChartSummary');

    function buildSeries(days) {
      const byDay = new Map();
      (dailyRows || []).forEach(r => {
        const d = String(r.watch_day || '').slice(0, 10);
        if (!d) return;
        const cur = byDay.get(d) || { ms: 0, users: new Set() };
        cur.ms += Number(r.spent_ms) || 0;
        if (r.user_id) cur.users.add(r.user_id);
        byDay.set(d, cur);
      });
      const out = [];
      for (let i = days - 1; i >= 0; i--) {
        const day = ubDateStr ? ubDateStr(-i) : new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
        const rec = byDay.get(day);
        out.push({
          day,
          label: day.slice(5).replace('-', '.'),
          mins: rec ? Math.round((rec.ms / 60000) * 10) / 10 : 0,
          learners: rec ? rec.users.size : 0
        });
      }
      return out;
    }

    let currentPts = [];

    function draw() {
      const series = buildSeries(rangeDays);
      const totalMins = Math.round(series.reduce((a, b) => a + b.mins, 0));
      const peak = series.reduce((m, p) => Math.max(m, p.mins), 0);
      const maxY = Math.max(10, Math.ceil(peak * 1.18 / 5) * 5);
      summaryEl.innerHTML = '<span>Нийт <strong>' + totalMins + ' мин</strong></span><span class="meta-sep">·</span><span>Оргил өдөр <strong>' + Math.round(peak) + ' мин</strong></span>';

      const W = 860, H = 240;
      const padL = 44, padR = 18, padT = 18, padB = 34;
      const plotW = W - padL - padR;
      const plotH = H - padT - padB;

      const pts = series.map((d, i) => {
        const x = padL + (series.length > 1 ? (i / (series.length - 1)) * plotW : plotW / 2);
        const y = padT + plotH - (d.mins / maxY) * plotH;
        return { ...d, x, y };
      });
      currentPts = pts;

      // Smooth cubic bezier path
      let lineD = '';
      pts.forEach((p, i) => {
        if (i === 0) { lineD += 'M ' + p.x.toFixed(1) + ' ' + p.y.toFixed(1); return; }
        const prev = pts[i - 1];
        const cx = ((prev.x + p.x) / 2).toFixed(1);
        lineD += ' C ' + cx + ' ' + prev.y.toFixed(1) + ', ' + cx + ' ' + p.y.toFixed(1) + ', ' + p.x.toFixed(1) + ' ' + p.y.toFixed(1);
      });
      const areaD = pts.length
        ? (lineD + ' L ' + pts[pts.length - 1].x.toFixed(1) + ' ' + (padT + plotH) + ' L ' + pts[0].x.toFixed(1) + ' ' + (padT + plotH) + ' Z')
        : '';

      // Grid lines & Y labels
      const ticks = 4;
      let gridHtml = '';
      for (let t = 0; t <= ticks; t++) {
        const val = Math.round((maxY * t) / ticks);
        const y = (padT + plotH - (plotH * t) / ticks).toFixed(1);
        gridHtml += '<line class="adm-grid-line" x1="' + padL + '" y1="' + y + '" x2="' + (W - padR) + '" y2="' + y + '"/>';
        gridHtml += '<text class="adm-axis-lbl" x="' + (padL - 8) + '" y="' + (Number(y) + 4) + '" text-anchor="end">' + val + 'м</text>';
      }

      // X-axis labels
      const stepX = rangeDays <= 14 ? 2 : 5;
      let xLblHtml = '';
      pts.forEach((p, i) => {
        if (i % stepX === 0 || i === pts.length - 1) {
          xLblHtml += '<text class="adm-axis-lbl" x="' + p.x.toFixed(1) + '" y="' + (H - 10) + '" text-anchor="middle">' + escHtml(p.label) + '</text>';
        }
      });

      const uid = 'admGrad_' + Date.now();
      svg.innerHTML =
        '<defs>' +
          '<linearGradient id="' + uid + '" x1="0" y1="0" x2="0" y2="1">' +
            '<stop offset="0%" stop-color="var(--accent)" stop-opacity="0.34"/>' +
            '<stop offset="70%" stop-color="var(--gold)" stop-opacity="0.09"/>' +
            '<stop offset="100%" stop-color="var(--accent)" stop-opacity="0"/>' +
          '</linearGradient>' +
        '</defs>' +
        gridHtml +
        xLblHtml +
        '<path class="adm-area-path" d="' + areaD + '" fill="url(#' + uid + ')"/>' +
        '<path class="adm-line-path" id="admLinePath" d="' + lineD + '"/>' +
        '<line class="adm-crosshair" id="admCrosshair" x1="0" y1="' + padT + '" x2="0" y2="' + (padT + plotH) + '" opacity="0"/>' +
        '<circle class="adm-active-dot-halo" id="admDotHalo" cx="0" cy="0" r="9" opacity="0"/>' +
        '<circle class="adm-active-dot" id="admDot" cx="0" cy="0" r="4.5" opacity="0"/>';

      const linePath = svg.querySelector('#admLinePath');
      if (linePath && !reducedMotion()) {
        const len = Math.ceil(linePath.getTotalLength ? linePath.getTotalLength() : 1200);
        linePath.style.strokeDasharray = String(len);
        linePath.style.strokeDashoffset = String(len);
        requestAnimationFrame(() => requestAnimationFrame(() => {
          linePath.classList.add('is-drawn');
          linePath.style.strokeDashoffset = '0';
        }));
      }
    }

    function showPoint(pt, stageRect) {
      const ch = svg.querySelector('#admCrosshair');
      const dot = svg.querySelector('#admDot');
      const halo = svg.querySelector('#admDotHalo');
      if (ch) { ch.setAttribute('x1', pt.x.toFixed(1)); ch.setAttribute('x2', pt.x.toFixed(1)); ch.setAttribute('opacity', '1'); }
      if (dot) { dot.setAttribute('cx', pt.x.toFixed(1)); dot.setAttribute('cy', pt.y.toFixed(1)); dot.setAttribute('opacity', '1'); }
      if (halo) { halo.setAttribute('cx', pt.x.toFixed(1)); halo.setAttribute('cy', pt.y.toFixed(1)); halo.setAttribute('opacity', '1'); }
      tooltip.hidden = false;
      tooltip.innerHTML =
        '<div class="adm-tt-date tnum">' + escHtml(pt.day) + '</div>' +
        '<div class="adm-tt-val tnum">' + pt.mins + ' мин үзсэн</div>' +
        '<div class="adm-tt-sub tnum">' + pt.learners + ' идэвхтэй суралцагч</div>';
      const leftPx = (pt.x / 860) * stageRect.width;
      const topPx = (pt.y / 240) * stageRect.height;
      const clampedX = Math.min(stageRect.width - 90, Math.max(90, leftPx));
      tooltip.style.left = clampedX + 'px';
      tooltip.style.top = Math.max(8, topPx - 64) + 'px';
    }

    stage.addEventListener('pointermove', e => {
      if (!currentPts.length) return;
      const rect = stage.getBoundingClientRect();
      if (!rect.width) return;
      const svgX = ((e.clientX - rect.left) / rect.width) * 860;
      let best = currentPts[0];
      let bestD = Infinity;
      for (const p of currentPts) {
        const d = Math.abs(p.x - svgX);
        if (d < bestD) { bestD = d; best = p; }
      }
      showPoint(best, rect);
    });
    stage.addEventListener('pointerleave', () => {
      tooltip.hidden = true;
      ['#admCrosshair', '#admDot', '#admDotHalo'].forEach(sel => {
        const el = svg.querySelector(sel);
        if (el) el.setAttribute('opacity', '0');
      });
    });

    tabsEl.querySelectorAll('.adm-range-btn').forEach(btn => {
      btn.onclick = () => {
        const d = Number(btn.dataset.days) || 14;
        if (d === rangeDays) return;
        rangeDays = d;
        tabsEl.querySelectorAll('.adm-range-btn').forEach(b => b.classList.toggle('active', b === btn));
        if (rangeLiquid) rangeLiquid.moveTo(btn, true);
        tooltip.hidden = true;
        draw();
      };
    });

    draw();
  }

  window.V24Kit = {
    runBrandIntro,
    applyKineticHeadlines,
    initCustomVideoPlayer,
    makeCertCode,
    generateCertificatePdfBytes,
    downloadCertificatePdf,
    showCompletionCelebration,
    renderAdminWatchChart
  };
})();
