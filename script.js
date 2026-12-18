// แกนกลางของเว็บ Cloudy Pillow Atelier:
// 1) ฐานข้อมูลหลังบ้านกลาง (Cloudy Backend DB + รองรับเชื่อม Google Sheets API ของร้านเอง)
// 2) จัดการสต็อกสินค้าจริง + ตะกร้าสินค้า (localStorage: cloudy_pillow_cart)
// 3) จัดการสมาชิกและสิทธิ์การเข้าใช้งาน (cloudy_user / cloudy_backend_db_v1)
// 4) เสียงคลิก + เพลงคลอเบาๆ ต่อเนื่องข้ามหน้า + เกล็ดหิมะคริสต์มาส & เคอเซอร์หิมะ
// 5) Header / Footer ระดับ Luxury Atelier รองรับทุกขนาดหน้าจอ

window.CLOUDY_API_URL = '';
window.CLOUDY_LIVE_STOCK = null;

(function () {
  const CART_KEY = 'cloudy_pillow_cart';
  const LEGACY_CART_KEY = 'cloudy_cart';
  const USER_KEY = 'cloudy_user';
  const CONSOLE_SESSION_KEY = 'cloudy_admin_session';
  const ORDERS_KEY = 'cloudy_pillow_orders';
  const REVIEWS_KEY = 'cloudy_reviews';
  const ACCOUNTS_KEY = 'cloudy_accounts';
  const INQUIRIES_KEY = 'cloudy_inquiries';
  const BACKEND_DB_KEY = 'cloudy_backend_db_v1';
  const FREE_SHIPPING_THRESHOLD = 599;
  const BASE_SHIPPING_FEE = 50;

  const SOUND_KEY = 'cloudy_sound_enabled';
  const SNOW_KEY = 'cloudy_xmas_snow_enabled';
  const BGM_ENABLED_KEY = 'cloudy_bgm_enabled';
  const BGM_TIME_KEY = 'cloudy_bgm_time';
  const BGM_TS_KEY = 'cloudy_bgm_ts';

  let toastTimer = null;
  let audioCtx = null;
  let bgmAudioEl = null;
  let bgmBlobUrl = null;
  let bgmDurationSec = 28.235;
  let bgmPendingPlay = false;

  function migrateLegacyCartIfNeeded() {
    try {
      const currentRaw = localStorage.getItem(CART_KEY);
      const legacyRaw = localStorage.getItem(LEGACY_CART_KEY);
      if (!currentRaw && legacyRaw) {
        const legacyIds = JSON.parse(legacyRaw);
        if (Array.isArray(legacyIds) && legacyIds.length > 0) {
          const map = new Map();
          legacyIds.forEach((id) => {
            const prod = window.findCloudyProduct ? window.findCloudyProduct(id) : null;
            if (!prod) return;
            if (map.has(prod.id)) {
              map.get(prod.id).qty += 1;
            } else {
              map.set(prod.id, {
                id: prod.id,
                name: prod.name,
                price: prod.price,
                image: prod.image || '',
                qty: 1
              });
            }
          });
          localStorage.setItem(CART_KEY, JSON.stringify(Array.from(map.values())));
        }
        localStorage.removeItem(LEGACY_CART_KEY);
      }
    } catch (e) {}
  }

  function getCart() {
    migrateLegacyCartIfNeeded();
    try {
      const raw = JSON.parse(localStorage.getItem(CART_KEY) || '[]');
      if (!Array.isArray(raw)) return [];
      return raw.filter((item) => item && item.id && (Number(item.qty) || 0) > 0);
    } catch (e) {
      return [];
    }
  }

  function saveCart(items) {
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(items || []));
    } catch (e) {}
    updateAllCartBadges();
    window.dispatchEvent(new CustomEvent('cloudy:cart-updated', { detail: items || [] }));
  }

  function getTotalCartQty() {
    return getCart().reduce((sum, item) => sum + (Number(item.qty) || 1), 0);
  }

  function updateAllCartBadges() {
    const count = getTotalCartQty();
    document.querySelectorAll('#cart-badge, [data-cart-badge]').forEach((el) => {
      el.textContent = count;
    });
  }

  function getUser() {
    try {
      const raw = JSON.parse(localStorage.getItem(USER_KEY) || 'null');
      return raw && raw.email ? raw : null;
    } catch (e) {
      return null;
    }
  }

  function setUser(userObj) {
    try {
      if (userObj) {
        localStorage.setItem(USER_KEY, JSON.stringify(userObj));
      } else {
        localStorage.removeItem(USER_KEY);
      }
    } catch (e) {}
    updateAuthHeaderLinks();
    window.dispatchEvent(new CustomEvent('cloudy:auth-updated', { detail: userObj || null }));
  }

  function getConsoleRole() {
    try {
      const s = sessionStorage.getItem(CONSOLE_SESSION_KEY);
      if (s === 'owner') return 'owner';
      if (s === 'admin' || s === 'verified') return 'admin';
    } catch (e) {}
    const u = getUser();
    if (u && (u.role === 'owner' || u.role === 'admin')) return u.role;
    return '';
  }

  function setConsoleRole(role) {
    try {
      if (role === 'owner' || role === 'admin') {
        sessionStorage.setItem(CONSOLE_SESSION_KEY, role);
      } else {
        sessionStorage.removeItem(CONSOLE_SESSION_KEY);
      }
    } catch (e) {}
    updateAuthHeaderLinks();
  }

  function isOwner() {
    return getConsoleRole() === 'owner';
  }

  function getCurrentRole() {
    return getConsoleRole() || (getUser() ? getUser().role || 'member' : '');
  }

  function updateAuthHeaderLinks() {
    const user = getUser();
    const consoleRole = getConsoleRole();
    document.querySelectorAll('[data-auth-link]').forEach((el) => {
      const labelEl = el.querySelector('[data-auth-label]');
      if (!labelEl) return;
      if (consoleRole === 'owner' && (!user || user.role === 'owner')) {
        labelEl.textContent = 'เจ้าของร้าน';
        el.title = 'บัญชีเจ้าของร้าน (Full Access)';
      } else if (consoleRole === 'admin' && (!user || user.role === 'admin')) {
        labelEl.textContent = 'แอดมินร้าน';
        el.title = 'บัญชีแอดมินร้าน (สิทธิ์จำกัด)';
      } else if (user) {
        const prefix = user.role === 'owner' ? '👑 ' : user.role === 'admin' ? '🛡️ ' : '';
        const displayName = (user.name || user.email.split('@')[0]).slice(0, 14);
        labelEl.textContent = prefix + displayName;
        el.title = `บัญชีของ ${user.name || user.email}`;
      } else {
        labelEl.textContent = 'สมาชิก';
        el.title = 'เข้าสู่ระบบ / สมัครสมาชิก';
      }
    });

    document.querySelectorAll('[data-console-link]').forEach((el) => {
      if (consoleRole === 'owner') {
        el.classList.remove('hidden');
        el.classList.add('inline-flex');
        el.innerHTML = '<span>👑</span><span class="hidden md:inline">จัดการร้านทั้งหมด</span>';
        el.title = 'ศูนย์ควบคุมเจ้าของร้าน (เข้าถึงทั้งหมด)';
      } else if (consoleRole === 'admin') {
        el.classList.remove('hidden');
        el.classList.add('inline-flex');
        el.innerHTML = '<span>🛡️</span><span class="hidden md:inline">หลังบ้าน (จำกัด)</span>';
        el.title = 'ระบบแอดมินร้าน (สิทธิ์จำกัด)';
      } else {
        el.classList.add('hidden');
        el.classList.remove('inline-flex');
      }
    });
  }

  function ensureToastElement() {
    let box = document.getElementById('toast-box');
    if (box) return box;

    box = document.createElement('div');
    box.id = 'toast-box';
    box.className =
      'fixed bottom-16 left-3 right-3 sm:left-auto sm:bottom-5 sm:right-5 z-50 hidden bg-[#1B1128]/95 backdrop-blur-md text-amber-50 border border-amber-300/40 shadow-2xl rounded-2xl px-4 py-3.5 flex items-center gap-3 sm:max-w-sm animate-fade-up';
    box.innerHTML = `
      <div id="toast-icon" class="w-9 h-9 rounded-xl bg-amber-300/15 text-amber-200 flex items-center justify-center shrink-0">
        <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg>
      </div>
      <div class="text-xs sm:text-sm min-w-0">
        <p id="toast-text" class="font-semibold text-white leading-snug"></p>
        <a id="toast-cart-link" href="cart.html" class="text-xs text-amber-200 font-semibold hover:underline inline-block mt-0.5">ดูตะกร้าสินค้า →</a>
      </div>
    `;
    document.body.appendChild(box);
    return box;
  }

  function showToast(message, isWarning) {
    const box = ensureToastElement();
    const textEl = document.getElementById('toast-text');
    const iconEl = document.getElementById('toast-icon');
    const linkEl = document.getElementById('toast-cart-link');

    if (textEl) textEl.textContent = message;
    if (iconEl) {
      if (isWarning) {
        iconEl.className = 'w-9 h-9 rounded-xl bg-amber-400/20 text-amber-200 flex items-center justify-center shrink-0';
        iconEl.innerHTML =
          '<svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 9v2m0 4h.01M10.29 3.86l-7.5 13A1 1 0 003.65 18.5h16.7a1 1 0 00.86-1.5l-7.5-13a1 1 0 00-1.72 0z"/></svg>';
      } else {
        iconEl.className = 'w-9 h-9 rounded-xl bg-emerald-400/20 text-emerald-200 flex items-center justify-center shrink-0';
        iconEl.innerHTML =
          '<svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg>';
      }
    }
    if (linkEl) {
      linkEl.classList.toggle('hidden', !!isWarning);
    }

    box.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      box.classList.add('hidden');
    }, 3400);
  }

  function getAvailableStock(productId, catalogFallback) {
    if (window.CLOUDY_LIVE_STOCK && window.CLOUDY_LIVE_STOCK[productId] !== undefined) {
      return Number(window.CLOUDY_LIVE_STOCK[productId].stock) || 0;
    }
    const dbStock = Backend.getProductStock(productId);
    if (typeof dbStock === 'number') return dbStock;
    if (typeof catalogFallback === 'number') return catalogFallback;
    const prod = window.findCloudyProduct ? window.findCloudyProduct(productId) : null;
    return prod && typeof prod.stock === 'number' ? prod.stock : 20;
  }

  window.addToCart = function (productId, nameOrQty, priceArg, imageArg) {
    const prod = window.findCloudyProduct ? window.findCloudyProduct(productId) : null;
    const resolvedId = prod ? prod.id : productId;
    const qtyToAdd = typeof nameOrQty === 'number' && nameOrQty > 0 ? nameOrQty : 1;
    const itemName = prod ? prod.name : typeof nameOrQty === 'string' ? nameOrQty : `สินค้า (${resolvedId})`;
    const itemPrice = prod ? prod.price : Number(priceArg) || 299;
    const itemImage = prod ? prod.image : imageArg || '';

    const cart = getCart();
    const existing = cart.find((item) => item.id === resolvedId);
    const currentQty = existing ? Number(existing.qty) || 0 : 0;
    const available = getAvailableStock(resolvedId, prod ? prod.stock : undefined);

    if (available <= 0) {
      showToast(`ขออภัย "${itemName}" สินค้าหมดชั่วคราว`, true);
      return false;
    }

    if (currentQty + qtyToAdd > available) {
      showToast(`"${itemName}" มีในสต็อกสูงสุด ${available} ชิ้น`, true);
      return false;
    }

    if (existing) {
      existing.qty = currentQty + qtyToAdd;
      existing.name = itemName;
      existing.price = itemPrice;
      if (itemImage) existing.image = itemImage;
    } else {
      cart.push({
        id: resolvedId,
        name: itemName,
        price: itemPrice,
        image: itemImage,
        qty: qtyToAdd
      });
    }

    saveCart(cart);
    playClickSound('cart');
    showToast(`เพิ่ม "${itemName}" (${qtyToAdd} ชิ้น) ลงตะกร้าแล้ว`, false);
    return true;
  };

  // =========================================================================
  // 1) เสียงคลิกเบาๆ แบบนุ่มนวล (Web Audio API)
  // =========================================================================
  function isSoundEnabled() {
    try {
      return localStorage.getItem(SOUND_KEY) !== 'false';
    } catch (e) {
      return true;
    }
  }

  function isSnowEnabled() {
    try {
      return localStorage.getItem(SNOW_KEY) !== 'false';
    } catch (e) {
      return true;
    }
  }

  function isBgmEnabled() {
    try {
      return localStorage.getItem(BGM_ENABLED_KEY) !== 'false';
    } catch (e) {
      return true;
    }
  }

  function getAudioContext() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playClickSound(kind) {
    if (!isSoundEnabled()) return;
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    try {
      if (kind === 'cart') {
        [587.33, 880].forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now + idx * 0.065);
          gain.gain.setValueAtTime(0.001, now + idx * 0.065);
          gain.gain.exponentialRampToValueAtTime(0.085, now + idx * 0.065 + 0.012);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.065 + 0.14);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + idx * 0.065);
          osc.stop(now + idx * 0.065 + 0.15);
        });
        return;
      }

      const isButton = kind === 'button';
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = isButton ? 'triangle' : 'sine';

      const startFreq = isButton ? 580 : 440;
      const endFreq = isButton ? 860 : 660;
      const peakGain = isButton ? 0.075 : 0.055;
      const dur = isButton ? 0.06 : 0.045;

      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + dur);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.01);
    } catch (e) {}
  }

  // =========================================================================
  // 2) เพลงคลอเบาๆ สไตล์ Luxury Spa / Sleep Lounge เล่นต่อเนื่องข้ามหน้า
  // =========================================================================
  function buildAmbientLoungeWavUrl() {
    if (bgmBlobUrl) return bgmBlobUrl;

    const sampleRate = 22050;
    const bpm = 68;
    const beatSec = 60 / bpm; // ~0.882s
    const barSec = beatSec * 4; // ~3.529s
    const totalBars = 8;
    bgmDurationSec = barSec * totalBars; // ~28.235s seamless loop
    const totalSamples = Math.floor(sampleRate * bgmDurationSec);

    const left = new Float32Array(totalSamples);
    const right = new Float32Array(totalSamples);

    function addWarmNote(startSec, durSec, freq, amp, pan) {
      const s0 = Math.floor(startSec * sampleRate);
      const len = Math.floor(durSec * sampleRate);
      const lGain = amp * Math.cos((pan + 1) * 0.25 * Math.PI);
      const rGain = amp * Math.sin((pan + 1) * 0.25 * Math.PI);
      const omega = 2 * Math.PI * freq;

      for (let i = 0; i < len; i++) {
        const idx = (s0 + i) % totalSamples;
        const t = i / sampleRate;
        const attack = Math.min(1, t / 0.05);
        const env = attack * Math.exp((-3.2 * t) / durSec);
        // โทน Rhodes + Celesta อุ่นนุ่มละมุน (fundamental + warm harmonics)
        const val = (Math.sin(omega * t) * 0.8 + Math.sin(omega * 2 * t) * 0.14 + Math.sin(omega * 3 * t) * 0.035 + Math.sin(omega * 0.5 * t) * 0.055) * env;
        left[idx] += val * lGain;
        right[idx] += val * rGain;
      }
    }

    function addSoftPad(startSec, durSec, freqs, amp) {
      const s0 = Math.floor(startSec * sampleRate);
      const len = Math.floor(durSec * sampleRate);
      for (let i = 0; i < len; i++) {
        const idx = (s0 + i) % totalSamples;
        const t = i / sampleRate;
        const norm = t / durSec;
        const env = Math.sin(Math.PI * norm);
        let sumL = 0;
        let sumR = 0;
        for (let c = 0; c < freqs.length; c++) {
          const w = 2 * Math.PI * freqs[c];
          sumL += Math.sin(w * t + c * 0.4);
          sumR += Math.sin((w + 0.35) * t + c * 0.7);
        }
        left[idx] += (sumL / freqs.length) * env * amp;
        right[idx] += (sumR / freqs.length) * env * amp;
      }
    }

    // คอร์ดโปรเกรสชัน Fmaj7 -> Em7 -> Dm9 -> Cmaj9 (อบอุ่น ผ่อนคลาย เหมือนโรงแรมหรู)
    const progression = [
      { pad: [174.61, 220.0, 261.63, 329.63], arp: [349.23, 440.0, 523.25, 659.25, 523.25, 440.0, 659.25, 523.25] }, // Fmaj7
      { pad: [164.81, 196.0, 246.94, 293.66], arp: [329.63, 392.0, 493.88, 587.33, 493.88, 392.0, 587.33, 493.88] }, // Em7
      { pad: [146.83, 220.0, 261.63, 329.63], arp: [293.66, 349.23, 440.0, 659.25, 523.25, 440.0, 587.33, 440.0] }, // Dm9
      { pad: [130.81, 196.0, 246.94, 293.66], arp: [261.63, 329.63, 392.0, 587.33, 493.88, 392.0, 523.25, 392.0] }  // Cmaj9
    ];

    const melodyPool = [
      [880.0, 783.99, 659.25],
      [783.99, 659.25, 587.33],
      [659.25, 587.33, 523.25],
      [783.99, 659.25, 523.25]
    ];

    for (let bar = 0; bar < totalBars; bar++) {
      const ch = progression[bar % progression.length];
      const barStart = bar * barSec;

      addSoftPad(barStart, barSec + 0.35, ch.pad, 0.14);

      for (let step = 0; step < 8; step++) {
        const noteTime = barStart + step * (beatSec * 0.5);
        const pan = (step % 2 === 0 ? -0.35 : 0.35);
        addWarmNote(noteTime, beatSec * 2.1, ch.arp[step], 0.13, pan);
      }

      if (bar % 2 === 1) {
        const mel = melodyPool[(bar >> 1) % melodyPool.length];
        addWarmNote(barStart + beatSec * 0.5, beatSec * 1.8, mel[0], 0.08, 0.25);
        addWarmNote(barStart + beatSec * 2.0, beatSec * 1.9, mel[1], 0.075, -0.25);
        addWarmNote(barStart + beatSec * 3.0, beatSec * 2.2, mel[2], 0.07, 0.15);
      }
    }

    // ปรับจางรอยต่อต้น-ท้ายลูป ~45ms ให้วนต่อเนื่องไร้เสียงคลิกสะดุด
    const fadeSamples = Math.min(totalSamples >> 4, Math.floor(sampleRate * 0.045));
    for (let i = 0; i < fadeSamples; i++) {
      const k = i / fadeSamples;
      left[i] *= k;
      right[i] *= k;
      const tail = totalSamples - 1 - i;
      left[tail] *= k;
      right[tail] *= k;
    }

    // เข้ารหัสเป็น Stereo 16-bit PCM WAV
    const numChannels = 2;
    const dataBytes = totalSamples * numChannels * 2;
    const buffer = new ArrayBuffer(44 + dataBytes);
    const view = new DataView(buffer);

    function writeStr(offset, str) {
      for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
    }

    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + dataBytes, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * numChannels * 2, true);
    view.setUint16(32, numChannels * 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, 'data');
    view.setUint32(40, dataBytes, true);

    let offset = 44;
    for (let i = 0; i < totalSamples; i++) {
      const l = Math.max(-0.95, Math.min(0.95, left[i]));
      const r = Math.max(-0.95, Math.min(0.95, right[i]));
      view.setInt16(offset, Math.round(l * 32767), true);
      view.setInt16(offset + 2, Math.round(r * 32767), true);
      offset += 4;
    }

    const blob = new Blob([buffer], { type: 'audio/wav' });
    bgmBlobUrl = URL.createObjectURL(blob);
    return bgmBlobUrl;
  }

  function saveBgmPosition() {
    if (!bgmAudioEl) return;
    try {
      sessionStorage.setItem(BGM_TIME_KEY, String(bgmAudioEl.currentTime || 0));
      sessionStorage.setItem(BGM_TS_KEY, String(Date.now()));
    } catch (e) {}
  }

  function initBackgroundMusic() {
    if (!bgmAudioEl) {
      bgmAudioEl = document.createElement('audio');
      bgmAudioEl.loop = true;
      bgmAudioEl.preload = 'auto';
      bgmAudioEl.volume = 0.28;
      bgmAudioEl.src = buildAmbientLoungeWavUrl();

      // คืนค่าเวลาที่เล่นค้างไว้จากหน้าก่อนหน้า เพื่อเล่นต่อเนื่องไม่เริ่มใหม่
      try {
        const savedTime = parseFloat(sessionStorage.getItem(BGM_TIME_KEY) || '0');
        const savedTs = parseInt(sessionStorage.getItem(BGM_TS_KEY) || '0', 10);
        if (!Number.isNaN(savedTime) && savedTime > 0) {
          const elapsed = savedTs > 0 ? Math.min(3, Math.max(0, (Date.now() - savedTs) / 1000)) : 0;
          const targetTime = (savedTime + elapsed) % bgmDurationSec;
          bgmAudioEl.addEventListener(
            'loadedmetadata',
            () => {
              try {
                bgmAudioEl.currentTime = targetTime;
              } catch (e) {}
            },
            { once: true }
          );
        }
      } catch (e) {}

      setInterval(() => {
        if (bgmAudioEl && !bgmAudioEl.paused) saveBgmPosition();
      }, 400);

      const syncBgmUiLabel = () => {
        const b = document.getElementById('cloudy-bgm-btn');
        if (b) b.textContent = isBgmEnabled() && bgmAudioEl && !bgmAudioEl.paused ? '♪ เพลง: เปิด' : isBgmEnabled() ? '♪ เพลง: เปิด' : '♪ เพลง: ปิด';
      };
      bgmAudioEl.addEventListener('play', syncBgmUiLabel);
      bgmAudioEl.addEventListener('pause', syncBgmUiLabel);

      window.addEventListener('pagehide', saveBgmPosition);
      window.addEventListener('beforeunload', saveBgmPosition);
    }

    if (isBgmEnabled()) {
      const p = bgmAudioEl.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          bgmPendingPlay = true;
        });
      }
    }
  }

  function toggleBgm() {
    const next = !isBgmEnabled();
    try {
      localStorage.setItem(BGM_ENABLED_KEY, next ? 'true' : 'false');
    } catch (e) {}
    if (!bgmAudioEl) initBackgroundMusic();
    if (next) {
      bgmPendingPlay = false;
      bgmAudioEl.play().catch(() => {
        bgmPendingPlay = true;
      });
    } else if (bgmAudioEl) {
      bgmPendingPlay = false;
      bgmAudioEl.pause();
    }
    return next;
  }

  // =========================================================================
  // 3) เกล็ดหิมะธีมคริสต์มาส ตัดขอบม่วงเข้ม คมชัดหรูหราทุกพื้นหลัง
  // =========================================================================
  const SNOWFLAKE_SVGS = [
    `<svg viewBox="0 0 32 32" width="100%" height="100%" fill="none" xmlns="http://www.w3.org/2000/svg"><g stroke="rgba(36,22,54,0.72)" stroke-width="3" stroke-linecap="round"><line x1="16" y1="2.5" x2="16" y2="29.5"/><line x1="4.5" y1="9.25" x2="27.5" y2="22.75"/><line x1="27.5" y1="9.25" x2="4.5" y2="22.75"/></g><g stroke="#FFFFFF" stroke-width="1.75" stroke-linecap="round"><line x1="16" y1="2.5" x2="16" y2="29.5"/><line x1="4.5" y1="9.25" x2="27.5" y2="22.75"/><line x1="27.5" y1="9.25" x2="4.5" y2="22.75"/><path d="M12.8 6l3.2 3.2L19.2 6M12.8 26l3.2-3.2L19.2 26M6.8 12.5l3.9-1-1-3.9M25.2 19.5l-3.9 1 1 3.9M22.3 7.6l-1 3.9 3.9 1M9.7 24.4l1-3.9-3.9-1"/></g><circle cx="16" cy="16" r="2.1" fill="#FDE68A" stroke="rgba(184,139,58,0.85)" stroke-width="0.7"/></svg>`,
    `<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="12" cy="12" r="4.2" fill="rgba(36,22,54,0.62)"/><circle cx="12" cy="12" r="3" fill="#FFFFFF"/><path d="M12 2v20M3.3 7l17.4 10M20.7 7L3.3 17" stroke="rgba(36,22,54,0.75)" stroke-width="2.2" stroke-linecap="round"/><path d="M12 2v20M3.3 7l17.4 10M20.7 7L3.3 17" stroke="#FFFFFF" stroke-width="1.2" stroke-linecap="round"/></svg>`,
    `<svg viewBox="0 0 28 28" width="100%" height="100%" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M14 2.5L16.6 11.4L25.5 14L16.6 16.6L14 25.5L11.4 16.6L2.5 14L11.4 11.4L14 2.5Z" fill="#FFFFFF" stroke="rgba(36,22,54,0.7)" stroke-width="1.8" stroke-linejoin="round"/><circle cx="14" cy="14" r="2.4" fill="#FDE68A"/></svg>`
  ];

  function setupChristmasSnow() {
    let layer = document.getElementById('christmas-snow-layer');
    if (!layer) {
      layer = document.createElement('div');
      layer.id = 'christmas-snow-layer';
      layer.setAttribute('aria-hidden', 'true');
      document.body.appendChild(layer);
    }

    if (!isSnowEnabled()) {
      layer.innerHTML = '';
      layer.style.display = 'none';
      return;
    }

    layer.style.display = 'block';
    if (layer.children.length > 0) return;

    const totalFlakes = 22;
    for (let i = 0; i < totalFlakes; i++) {
      const el = document.createElement('div');
      el.className = 'falling-snowflake-item';
      const size = 14 + (i % 5) * 3; // 14px - 26px คมชัดหรูหรา ไม่บังสายตา
      const leftPct = ((i * 100) / totalFlakes + (i % 3) * 2.4) % 97;
      const duration = 10.5 + (i % 5) * 2.3;
      const delay = -(i * 1.15);
      const dir = i % 2 === 0 ? 1 : -1;
      const swayA = dir * (14 + (i % 4) * 6) + 'px';
      const swayB = -dir * (12 + (i % 3) * 7) + 'px';
      const swayC = dir * (10 + (i % 4) * 5) + 'px';
      const maxOp = (0.82 + (i % 4) * 0.04).toFixed(2);

      el.style.width = `${size}px`;
      el.style.height = `${size}px`;
      el.style.left = `${leftPct}%`;
      el.style.animationDuration = `${duration}s`;
      el.style.animationDelay = `${delay}s`;
      el.style.setProperty('--sway-a', swayA);
      el.style.setProperty('--sway-b', swayB);
      el.style.setProperty('--sway-c', swayC);
      el.style.setProperty('--max-op', maxOp);
      el.innerHTML = SNOWFLAKE_SVGS[i % SNOWFLAKE_SVGS.length];
      layer.appendChild(el);
    }
  }

  // =========================================================================
  // 3.5) เอฟเฟกต์หิมะร่วงลงมาจากเคอเซอร์ตอนคลิก (ชัดเจนทุกจุดบนหน้าเว็บ)
  // =========================================================================
  const CURSOR_SNOW_SVGS = [
    // เกล็ดหิมะคริสต์มาส 6 แฉก (ขาวตัดขอบม่วงเข้ม คมชัดทั้งพื้นอ่อนและเข้ม)
    `<svg viewBox="0 0 32 32" width="100%" height="100%" fill="none" xmlns="http://www.w3.org/2000/svg"><g stroke="rgba(45,27,78,0.82)" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><line x1="16" y1="2.5" x2="16" y2="29.5"/><line x1="4.3" y1="9.25" x2="27.7" y2="22.75"/><line x1="27.7" y1="9.25" x2="4.3" y2="22.75"/><path d="M12.5 6.2L16 9.6L19.5 6.2M12.5 25.8L16 22.4L19.5 25.8M6.6 13.5L10.8 12.4L9.7 8.2M25.4 18.5L21.2 19.6L22.3 23.8M22.3 8.2L21.2 12.4L25.4 13.5M9.7 23.8L10.8 19.6L6.6 18.5"/></g><g stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="16" y1="2.5" x2="16" y2="29.5"/><line x1="4.3" y1="9.25" x2="27.7" y2="22.75"/><line x1="27.7" y1="9.25" x2="4.3" y2="22.75"/><path d="M12.5 6.2L16 9.6L19.5 6.2M12.5 25.8L16 22.4L19.5 25.8M6.6 13.5L10.8 12.4L9.7 8.2M25.4 18.5L21.2 19.6L22.3 23.8M22.3 8.2L21.2 12.4L25.4 13.5M9.7 23.8L10.8 19.6L6.6 18.5"/></g><circle cx="16" cy="16" r="2.2" fill="#FFF8E7"/></svg>`,
    // ดาวน้ำแข็งประกายทองแชมเปญ
    `<svg viewBox="0 0 28 28" width="100%" height="100%" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M14 2L16.8 11.2L26 14L16.8 16.8L14 26L11.2 16.8L2 14L11.2 11.2L14 2Z" fill="#FFFFFF" stroke="rgba(45,27,78,0.78)" stroke-width="1.8" stroke-linejoin="round"/><circle cx="14" cy="14" r="3" fill="#FDE68A" stroke="rgba(184,139,58,0.9)" stroke-width="0.9"/></svg>`,
    // เกล็ดน้ำแข็งคริสตัล
    `<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="12" cy="12" r="5" fill="#FFFFFF" stroke="rgba(59,39,94,0.75)" stroke-width="1.8"/><path d="M12 2V22M3.4 7L20.6 17M20.6 7L3.4 17" stroke="rgba(59,39,94,0.8)" stroke-width="2.2" stroke-linecap="round"/><path d="M12 2V22M3.4 7L20.6 17M20.6 7L3.4 17" stroke="#FFFFFF" stroke-width="1.2" stroke-linecap="round"/></svg>`
  ];

  function getCursorSnowLayer() {
    let layer = document.getElementById('cursor-snow-layer');
    if (!layer && document.body) {
      layer = document.createElement('div');
      layer.id = 'cursor-snow-layer';
      layer.setAttribute('aria-hidden', 'true');
      document.body.appendChild(layer);
    }
    return layer;
  }

  function emitCursorSnowWave(layer, clientX, clientY, count, spreadScale, yBias) {
    while (layer.children.length > 120) {
      layer.removeChild(layer.firstChild);
    }
    for (let i = 0; i < count; i++) {
      const flake = document.createElement('div');
      flake.className = 'cursor-snow-flake';

      const size = Math.round(14 + Math.random() * 13); // 14px - 27px คมชัดเห็นหิมะร่วงทันที
      const spreadX = (Math.random() - 0.5) * 74 * spreadScale;
      const burstY = -(6 + Math.random() * 20) + yBias * 0.35;
      const swayMid = spreadX + (Math.random() - 0.5) * 34;
      const swayEnd = spreadX * 1.15 + (Math.random() - 0.5) * 44;
      const midY = 50 + yBias + Math.random() * 48;
      const endY = 128 + yBias + Math.random() * 92;
      const dur = (1.18 + Math.random() * 0.56).toFixed(2);
      const delay = (i * 0.016).toFixed(3);

      flake.style.width = `${size}px`;
      flake.style.height = `${size}px`;
      flake.style.left = `${Math.round(clientX - size / 2)}px`;
      flake.style.top = `${Math.round(clientY - size / 2)}px`;
      flake.style.animationDelay = `${delay}s`;
      flake.style.setProperty('--fall-dur', `${dur}s`);
      flake.style.setProperty('--burst-x', `${spreadX.toFixed(1)}px`);
      flake.style.setProperty('--burst-y', `${burstY.toFixed(1)}px`);
      flake.style.setProperty('--mid-x', `${swayMid.toFixed(1)}px`);
      flake.style.setProperty('--mid-y', `${midY.toFixed(1)}px`);
      flake.style.setProperty('--end-x', `${swayEnd.toFixed(1)}px`);
      flake.style.setProperty('--end-y', `${endY.toFixed(1)}px`);
      flake.innerHTML = CURSOR_SNOW_SVGS[(i + (yBias > 0 ? 1 : 0)) % CURSOR_SNOW_SVGS.length];

      layer.appendChild(flake);
      flake.addEventListener('animationend', () => flake.remove(), { once: true });
      setTimeout(() => flake.remove(), 2200);
    }
  }

  function spawnCursorSnowBurst(clientX, clientY) {
    if (!isSnowEnabled()) return;
    if (typeof clientX !== 'number' || typeof clientY !== 'number') return;
    if (clientX === 0 && clientY === 0) return;

    const layer = getCursorSnowLayer();
    if (!layer) return;

    // วงแหวนแสงน้ำแข็งที่จุดคลิก
    const ring = document.createElement('div');
    ring.className = 'cursor-frost-ring';
    ring.style.left = `${clientX}px`;
    ring.style.top = `${clientY}px`;
    layer.appendChild(ring);
    ring.addEventListener('animationend', () => ring.remove(), { once: true });
    setTimeout(() => ring.remove(), 750);

    // หิมะร่วงจากเคอเซอร์ 2 ระลอก: ระลอกแรกแตกตัวชัดเจน + ระลอกสองโปรยปรายต่อเนื่อง
    emitCursorSnowWave(layer, clientX, clientY, 14, 1, 0);
    setTimeout(() => {
      if (isSnowEnabled()) emitCursorSnowWave(layer, clientX, clientY, 6, 0.72, 12);
    }, 150);
  }

  function renderFloatingControls() {
    if (document.getElementById('cloudy-fx-controls')) return;
    const bar = document.createElement('div');
    bar.id = 'cloudy-fx-controls';
    bar.className =
      'fixed bottom-3 left-3 sm:bottom-5 sm:left-5 z-40 max-w-[calc(100vw-1.5rem)] flex flex-wrap items-center gap-1 sm:gap-1.5 bg-[#1B1128]/90 text-amber-50 backdrop-blur-md border border-amber-300/35 shadow-xl rounded-full px-2.5 sm:px-3 py-1 sm:py-1.5 text-[10px] sm:text-[11px] font-medium';

    const bgmBtn = document.createElement('button');
    bgmBtn.id = 'cloudy-bgm-btn';
    bgmBtn.type = 'button';
    bgmBtn.className = 'px-2 sm:px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-amber-100 transition cursor-pointer whitespace-nowrap';

    const soundBtn = document.createElement('button');
    soundBtn.type = 'button';
    soundBtn.className = 'px-2 sm:px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-purple-100 transition cursor-pointer whitespace-nowrap';

    const snowBtn = document.createElement('button');
    snowBtn.type = 'button';
    snowBtn.className = 'px-2 sm:px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-slate-100 transition cursor-pointer whitespace-nowrap';

    function syncLabels() {
      bgmBtn.textContent = isBgmEnabled() ? '♪ เพลง: เปิด' : '♪ เพลง: ปิด';
      soundBtn.textContent = isSoundEnabled() ? 'เสียงคลิก: เปิด' : 'เสียงคลิก: ปิด';
      snowBtn.textContent = isSnowEnabled() ? '❄ หิมะ: เปิด' : '❄ หิมะ: ปิด';
    }

    bgmBtn.addEventListener('click', () => {
      toggleBgm();
      syncLabels();
    });

    soundBtn.addEventListener('click', () => {
      const next = !isSoundEnabled();
      try {
        localStorage.setItem(SOUND_KEY, next ? 'true' : 'false');
      } catch (e) {}
      syncLabels();
      if (next) playClickSound('button');
    });

    snowBtn.addEventListener('click', () => {
      const next = !isSnowEnabled();
      try {
        localStorage.setItem(SNOW_KEY, next ? 'true' : 'false');
      } catch (e) {}
      syncLabels();
      setupChristmasSnow();
    });

    syncLabels();
    bar.appendChild(bgmBtn);
    bar.appendChild(soundBtn);
    bar.appendChild(snowBtn);
    document.body.appendChild(bar);
  }

  document.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button && e.button !== 0) return;

      // ปลดล็อกเสียงเพลงอัตโนมัติในคลิกแรกถ้าเบราว์เซอร์บล็อก autoplay พร้อมอัปเดตป้ายสถานะ
      if (bgmPendingPlay && isBgmEnabled() && bgmAudioEl) {
        bgmPendingPlay = false;
        bgmAudioEl.play().then(() => {
          const btn = document.getElementById('cloudy-bgm-btn');
          if (btn) btn.textContent = '♪ เพลง: เปิด';
        }).catch(() => {});
      }

      const target = e.target;
      const isInteractive =
        target &&
        typeof target.closest === 'function' &&
        target.closest('button, a, select, input, textarea, summary, label, [onclick]');
      playClickSound(isInteractive ? 'button' : 'screen');
      spawnCursorSnowBurst(e.clientX, e.clientY);
    },
    true
  );

  // =========================================================================
  // 4) ฐานข้อมูลหลังบ้านกลาง (Cloudy Backend DB + Optional Cloud Sync)
  // =========================================================================
  function readJsonStorage(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed !== null && parsed !== undefined ? parsed : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function writeJsonStorage(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch (e) {}
  }

  async function sha256Hex(text) {
    const input = String(text || '');
    if (window.crypto && window.crypto.subtle && typeof TextEncoder !== 'undefined') {
      const data = new TextEncoder().encode(input);
      const buf = await window.crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
    return input;
  }

  function readBackendDb() {
    const db = readJsonStorage(BACKEND_DB_KEY, null);
    if (db && typeof db === 'object' && db.version === 1) {
      db.stockOverrides = db.stockOverrides && typeof db.stockOverrides === 'object' ? db.stockOverrides : {};
      db.orders = Array.isArray(db.orders) ? db.orders : [];
      db.accounts = db.accounts && typeof db.accounts === 'object' ? db.accounts : {};
      db.inquiries = Array.isArray(db.inquiries) ? db.inquiries : [];
      db.settings = db.settings && typeof db.settings === 'object' ? db.settings : {};
      return db;
    }

    // ย้ายข้อมูลเก่าเข้าสู่ฐานข้อมูลหลังบ้านใหม่โดยอัตโนมัติ
    const legacyOrders = readJsonStorage(ORDERS_KEY, []);
    const legacyAccounts = readJsonStorage(ACCOUNTS_KEY, {});
    const legacyInquiries = readJsonStorage(INQUIRIES_KEY, []);
    const freshDb = {
      version: 1,
      updatedAt: new Date().toISOString(),
      stockOverrides: {},
      orders: Array.isArray(legacyOrders) ? legacyOrders : [],
      accounts: legacyAccounts && typeof legacyAccounts === 'object' ? legacyAccounts : {},
      inquiries: Array.isArray(legacyInquiries) ? legacyInquiries : [],
      settings: {
        cloudApiUrl: '',
        adminPassHash: '',
        ownerPassHash: ''
      }
    };
    writeJsonStorage(BACKEND_DB_KEY, freshDb);
    return freshDb;
  }

  function writeBackendDb(db) {
    db.updatedAt = new Date().toISOString();
    writeJsonStorage(BACKEND_DB_KEY, db);
    // ซิงค์คีย์มาตรฐานให้ทุกหน้าเข้าถึงได้ตรงกัน
    writeJsonStorage(ORDERS_KEY, db.orders || []);
    writeJsonStorage(ACCOUNTS_KEY, db.accounts || {});
    writeJsonStorage(INQUIRIES_KEY, db.inquiries || []);
  }

  function syncCloudApiUrl() {
    const db = readBackendDb();
    const url = db.settings && typeof db.settings.cloudApiUrl === 'string' ? db.settings.cloudApiUrl.trim() : '';
    window.CLOUDY_API_URL = url;
    return url;
  }

  function pushToCloudApi(payload) {
    const url = syncCloudApiUrl();
    if (!url || url.includes('วาง_URL')) return;
    fetch(url, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }).catch(() => {});
  }

  const Backend = {
    DB_KEY: BACKEND_DB_KEY,

    getDb() {
      return readBackendDb();
    },

    getStockMap() {
      const db = readBackendDb();
      const map = {};
      if (Array.isArray(window.CLOUDY_PRODUCT_LIST)) {
        window.CLOUDY_PRODUCT_LIST.forEach((p) => {
          const overrideVal = db.stockOverrides[p.id];
          const qty = overrideVal !== undefined ? Math.max(0, Number(overrideVal) || 0) : Number(p.stock) || 0;
          map[p.id] = { stock: qty };
        });
      }
      Object.keys(db.stockOverrides).forEach((pid) => {
        if (!map[pid]) {
          map[pid] = { stock: Math.max(0, Number(db.stockOverrides[pid]) || 0) };
        }
      });
      return map;
    },

    getProductStock(productId) {
      const db = readBackendDb();
      if (db.stockOverrides[productId] !== undefined) {
        return Math.max(0, Number(db.stockOverrides[productId]) || 0);
      }
      const prod = window.findCloudyProduct ? window.findCloudyProduct(productId) : null;
      return prod ? Number(prod.stock) || 0 : 20;
    },

    refreshLiveStockCache() {
      const map = Backend.getStockMap();
      window.CLOUDY_LIVE_STOCK = map;
      applyStockBadgesToButtons();
      return map;
    },

    setStock(productId, newStock) {
      const qty = Math.max(0, Math.round(Number(newStock) || 0));
      const db = readBackendDb();
      db.stockOverrides[productId] = qty;
      writeBackendDb(db);
      Backend.refreshLiveStockCache();
      window.dispatchEvent(new CustomEvent('cloudy:stock-updated', { detail: { productId, stock: qty } }));
      pushToCloudApi({ action: 'updateStock', productId, stock: qty });
      return qty;
    },

    adjustStock(productId, delta) {
      const current = Backend.getProductStock(productId);
      return Backend.setStock(productId, current + Math.round(Number(delta) || 0));
    },

    restockAllLow(minTarget) {
      const target = Math.max(1, Math.round(Number(minTarget) || 20));
      const db = readBackendDb();
      let updatedCount = 0;
      if (Array.isArray(window.CLOUDY_PRODUCT_LIST)) {
        window.CLOUDY_PRODUCT_LIST.forEach((p) => {
          const current =
            db.stockOverrides[p.id] !== undefined ? Number(db.stockOverrides[p.id]) || 0 : Number(p.stock) || 0;
          if (current < target) {
            db.stockOverrides[p.id] = target;
            updatedCount += 1;
          }
        });
      }
      writeBackendDb(db);
      Backend.refreshLiveStockCache();
      pushToCloudApi({ action: 'bulkRestock', target, stock: db.stockOverrides });
      return updatedCount;
    },

    deductStockForItems(items) {
      if (!Array.isArray(items) || items.length === 0) return;
      const db = readBackendDb();
      items.forEach((item) => {
        if (!item || !item.id) return;
        const current = Backend.getProductStock(item.id);
        const qty = Math.max(0, Number(item.qty) || 0);
        db.stockOverrides[item.id] = Math.max(0, current - qty);
      });
      writeBackendDb(db);
      Backend.refreshLiveStockCache();
    },

    getOrders() {
      const db = readBackendDb();
      return Array.isArray(db.orders) ? db.orders : [];
    },

    saveOrders(orders) {
      const db = readBackendDb();
      db.orders = Array.isArray(orders) ? orders : [];
      writeBackendDb(db);
      window.dispatchEvent(new CustomEvent('cloudy:orders-updated', { detail: db.orders }));
    },

    addOrder(orderObj, items) {
      const db = readBackendDb();
      db.orders = [orderObj, ...(Array.isArray(db.orders) ? db.orders : [])];
      writeBackendDb(db);
      Backend.deductStockForItems(items || []);
      window.dispatchEvent(new CustomEvent('cloudy:orders-updated', { detail: db.orders }));
      pushToCloudApi({ action: 'createOrder', order: orderObj, items: items || [] });
      return orderObj;
    },

    updateOrderStatus(orderId, newStatus) {
      const db = readBackendDb();
      const target = (db.orders || []).find((o) => o.orderId === orderId);
      if (!target) return false;
      target.status = newStatus;
      writeBackendDb(db);
      pushToCloudApi({ action: 'updateOrderStatus', orderId, status: newStatus });
      return true;
    },

    deleteOrder(orderId) {
      const db = readBackendDb();
      db.orders = (db.orders || []).filter((o) => o.orderId !== orderId);
      writeBackendDb(db);
      return true;
    },

    getAccountsMap() {
      const db = readBackendDb();
      return db.accounts && typeof db.accounts === 'object' ? db.accounts : {};
    },

    saveAccount(email, accountObj) {
      const cleanEmail = String(email || '').trim().toLowerCase();
      if (!cleanEmail) return;
      const db = readBackendDb();
      db.accounts[cleanEmail] = accountObj;
      writeBackendDb(db);
      pushToCloudApi({
        action: 'registerMember',
        member: {
          name: accountObj.name,
          email: cleanEmail,
          phone: accountObj.phone,
          address: accountObj.address,
          createdAt: accountObj.createdAt || new Date().toISOString()
        }
      });
    },

    getInquiries() {
      const db = readBackendDb();
      return Array.isArray(db.inquiries) ? db.inquiries : [];
    },

    addInquiry(entry) {
      const db = readBackendDb();
      db.inquiries = [entry, ...(Array.isArray(db.inquiries) ? db.inquiries : [])];
      writeBackendDb(db);
      pushToCloudApi({ action: 'saveInquiry', inquiry: entry });
    },

    getSettings() {
      const db = readBackendDb();
      return db.settings || {};
    },

    saveSettings(partial) {
      const db = readBackendDb();
      db.settings = { ...(db.settings || {}), ...(partial || {}) };
      writeBackendDb(db);
      syncCloudApiUrl();
    },

    async authenticateAccount(email, password) {
      const cleanEmail = String(email || '').trim().toLowerCase();
      const rawPass = String(password || '');
      if (!cleanEmail || !rawPass) return null;

      if (cleanEmail === 'owner@cloudypillow.com') {
        const ownerOk = await Backend.verifyOwnerPasscode(rawPass);
        if (ownerOk) {
          return {
            name: 'เจ้าของร้าน Cloudy Pillow',
            email: 'owner@cloudypillow.com',
            role: 'owner',
            phone: '095-854-7241',
            address: 'Cloudy Pillow Atelier Flagship',
            note: 'สิทธิ์เจ้าของร้าน (เข้าถึงทั้งหมด)'
          };
        }
        return null;
      }

      if (cleanEmail === 'admin@cloudypillow.com') {
        const db = readBackendDb();
        const savedAdminHash = db.settings && db.settings.adminPassHash;
        const adminPassMatches = savedAdminHash
          ? (await sha256Hex(rawPass)) === savedAdminHash
          : rawPass === 'Admin@2026' || rawPass === 'CLOUDY-ADMIN-2026';
        if (adminPassMatches) {
          return {
            name: 'แอดมินร้าน Cloudy Pillow',
            email: 'admin@cloudypillow.com',
            role: 'admin',
            phone: '095-854-7241',
            address: 'ฝ่ายปฏิบัติการ Cloudy Pillow',
            note: 'สิทธิ์แอดมิน (จัดการสต็อกและสถานะจัดส่ง)'
          };
        }
        return null;
      }

      const accounts = Backend.getAccountsMap();
      const acc = accounts[cleanEmail];
      if (!acc || acc.password !== rawPass) return null;
      return {
        ...acc,
        email: acc.email || cleanEmail,
        role: acc.role === 'owner' || acc.role === 'admin' ? acc.role : 'member'
      };
    },

    setAccountRole(email, role) {
      const cleanEmail = String(email || '').trim().toLowerCase();
      const nextRole = role === 'admin' ? 'admin' : 'member';
      const db = readBackendDb();
      if (!db.accounts || !db.accounts[cleanEmail]) return false;
      db.accounts[cleanEmail].role = nextRole;
      writeBackendDb(db);
      return true;
    },

    async verifyConsolePasscode(input) {
      const raw = String(input || '').trim();
      if (!raw) return null;
      const db = readBackendDb();

      const savedOwnerHash = db.settings && db.settings.ownerPassHash;
      if (savedOwnerHash) {
        if ((await sha256Hex(raw)) === savedOwnerHash) return 'owner';
      } else if (raw === 'CLOUDY-OWNER-2026' || raw === 'Owner@2026') {
        return 'owner';
      }

      const savedAdminHash = db.settings && db.settings.adminPassHash;
      if (savedAdminHash) {
        if ((await sha256Hex(raw)) === savedAdminHash) return 'admin';
      } else if (raw === 'CLOUDY-ADMIN-2026' || raw === 'Admin@2026') {
        return 'admin';
      }

      return null;
    },

    async verifyOwnerPasscode(input) {
      const raw = String(input || '').trim();
      if (!raw) return false;
      const db = readBackendDb();
      const savedOwnerHash = db.settings && db.settings.ownerPassHash;
      if (!savedOwnerHash) {
        return raw === 'CLOUDY-OWNER-2026' || raw === 'Owner@2026';
      }
      const hashed = await sha256Hex(raw);
      return hashed === savedOwnerHash;
    },

    async setOwnerPasscode(newPasscode) {
      const clean = String(newPasscode || '').trim();
      if (clean.length < 6) return false;
      const hashed = await sha256Hex(clean);
      Backend.saveSettings({ ownerPassHash: hashed });
      return true;
    },

    async verifyAdminPasscode(input) {
      const role = await Backend.verifyConsolePasscode(input);
      return role === 'admin' || role === 'owner';
    },

    async setAdminPasscode(newPasscode) {
      const clean = String(newPasscode || '').trim();
      if (clean.length < 6) return false;
      const hashed = await sha256Hex(clean);
      Backend.saveSettings({ adminPassHash: hashed });
      return true;
    },

    exportBackupJson() {
      return JSON.stringify(readBackendDb(), null, 2);
    },

    importBackupJson(jsonText) {
      const parsed = JSON.parse(jsonText);
      if (!parsed || typeof parsed !== 'object') throw new Error('Invalid JSON');
      parsed.version = 1;
      parsed.stockOverrides = parsed.stockOverrides && typeof parsed.stockOverrides === 'object' ? parsed.stockOverrides : {};
      parsed.orders = Array.isArray(parsed.orders) ? parsed.orders : [];
      parsed.accounts = parsed.accounts && typeof parsed.accounts === 'object' ? parsed.accounts : {};
      parsed.inquiries = Array.isArray(parsed.inquiries) ? parsed.inquiries : [];
      parsed.settings = parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {};
      writeBackendDb(parsed);
      syncCloudApiUrl();
      Backend.refreshLiveStockCache();
      return parsed;
    }
  };

  window.fetchLiveStock = async function () {
    const localStock = Backend.refreshLiveStockCache();
    const apiUrl = syncCloudApiUrl();
    if (!apiUrl || apiUrl.includes('วาง_URL')) return localStock;
    try {
      const res = await fetch(apiUrl);
      const data = await res.json();
      if (data && data.status === 'success' && data.stock) {
        const db = readBackendDb();
        const merged = { ...localStock };
        Object.keys(data.stock).forEach((pid) => {
          if (db.stockOverrides[pid] === undefined) {
            merged[pid] = data.stock[pid];
          }
        });
        window.CLOUDY_LIVE_STOCK = merged;
        applyStockBadgesToButtons();
        return merged;
      }
    } catch (e) {
      console.warn('ไม่สามารถซิงค์สต็อกเสริมจาก Cloud API ได้ (กำลังใช้ฐานข้อมูลในเครื่อง):', e);
    }
    return localStock;
  };

  function applyStockBadgesToButtons() {
    const stockMap = window.CLOUDY_LIVE_STOCK;
    if (!stockMap) return;

    document.querySelectorAll('[data-stock-id]').forEach((el) => {
      const productId = el.getAttribute('data-stock-id');
      const info = stockMap[productId];
      if (!info) return;
      const count = Number(info.stock) || 0;
      if (count <= 0) {
        el.textContent = 'สินค้าหมด';
        el.className = 'live-stock-badge inline-flex items-center gap-1 text-[11px] font-semibold mt-1 text-rose-600';
      } else if (count <= 5) {
        el.textContent = `เหลือเพียง ${count} ชิ้น`;
        el.className = 'live-stock-badge inline-flex items-center gap-1 text-[11px] font-semibold mt-1 text-amber-700';
      } else {
        el.textContent = `คงเหลือ ${count} ชิ้น`;
        el.className = 'live-stock-badge inline-flex items-center gap-1 text-[11px] font-semibold mt-1 text-emerald-700';
      }
    });

    document.querySelectorAll('button[onclick*="addToCart("]').forEach((btn) => {
      const onclickAttr = btn.getAttribute('onclick') || '';
      const match = onclickAttr.match(/addToCart\(\s*'([^']+)'/);
      if (!match) return;
      const productId = match[1];
      const info = stockMap[productId];
      if (!info) return;
      const stockCount = Number(info.stock) || 0;
      if (stockCount <= 0) {
        if (!btn.dataset.origCls) {
          btn.dataset.origCls = btn.className;
          btn.dataset.origText = btn.textContent;
        }
        btn.disabled = true;
        btn.textContent = 'สินค้าหมด';
        btn.className =
          'px-4 py-2.5 rounded-full bg-slate-200 text-slate-400 text-xs sm:text-sm font-semibold cursor-not-allowed';
      } else if (btn.disabled && btn.dataset.origCls) {
        btn.disabled = false;
        btn.className = btn.dataset.origCls;
        btn.textContent = btn.dataset.origText || '+ เพิ่มลงตะกร้า';
      }
    });
  }

  function injectFavicon() {
    if (document.querySelector('link[rel="icon"]')) return;
    const link = document.createElement('link');
    link.rel = 'icon';
    link.type = 'image/jpeg';
    link.href = 'Pic/LOGO.jpg';
    document.head.appendChild(link);
  }

  function renderHeader(options) {
    const opts = options || {};
    const active = opts.activePage || '';
    const showBanner = !!opts.showBanner;
    const host = document.getElementById('site-header');
    if (!host) return;

    const navItems = [
      { key: 'index', href: 'index.html', label: 'หน้าหลัก' },
      { key: 'products', href: 'products.html', label: 'คอลเลกชันสินค้า' },
      { key: 'reviews', href: 'reviews.html', label: 'รีวิวจากลูกค้า' },
      { key: 'contact', href: 'contact.html', label: 'ติดต่อบูทีค' }
    ];

    const desktopLinks = navItems
      .map((item) => {
        const isActive = active === item.key;
        const cls = isActive
          ? 'px-4 py-2 rounded-full bg-[#1B1128] text-amber-100 border border-amber-300/45 font-medium text-sm shadow-sm'
          : 'px-4 py-2 rounded-full text-slate-700 hover:text-[#1B1128] hover:bg-purple-50/70 font-medium text-sm transition';
        return `<a href="${item.href}" class="${cls}">${item.label}</a>`;
      })
      .join('');

    const mobileLinks = [
      ...navItems,
      { key: 'cart', href: 'cart.html', label: 'ตะกร้าสินค้า' },
      { key: 'login', href: 'login.html', label: 'สมาชิก & ที่อยู่จัดส่ง' }
    ]
      .map((item) => {
        const isActive = active === item.key;
        const cls = isActive
          ? 'block px-4 py-2.5 rounded-2xl bg-[#1B1128] text-amber-100 font-medium text-sm'
          : 'block px-4 py-2.5 rounded-2xl text-slate-700 hover:bg-purple-50/70 text-sm font-medium';
        return `<a href="${item.href}" class="${cls}">${item.label}</a>`;
      })
      .join('');

    const bannerHtml = showBanner
      ? `
      <div id="top-banner-wrapper" class="w-full bg-[#1B1128]/10 overflow-hidden border-b border-amber-200/50">
        <img
          id="top-banner-img"
          src="Pic/banner.jpg"
          alt="แบนเนอร์ร้าน Cloudy Pillow"
          onerror="this.parentElement.style.display='none';"
          class="w-full max-h-[220px] sm:max-h-[300px] lg:max-h-[360px] object-cover object-center block"
        />
      </div>`
      : '';

    const loginActiveCls =
      active === 'login'
        ? 'bg-[#1B1128] text-amber-100 border-amber-300/50 font-medium'
        : 'bg-white/80 hover:bg-purple-50 text-slate-700 hover:text-[#1B1128] border-amber-200/70 font-medium';

    host.innerHTML = `
      <div class="w-full bg-gradient-to-r from-[#180F24] via-[#341E4E] to-[#571E3B] text-amber-50/95 text-[10px] sm:text-xs py-2 sm:py-2.5 px-3 sm:px-4 text-center tracking-wide leading-relaxed border-b border-amber-300/35">
        <span class="font-serif-luxury italic text-xs sm:text-sm text-amber-200 mr-1.5">Maison Cloudy Privilege</span>
        • จัดส่งฟรีเมื่อช้อปครบ ฿599 (หรือโค้ด <b class="text-amber-200">FREESHIP</b>) <span class="hidden sm:inline">• รับสเปรย์ลาเวนเดอร์เมื่อชำระผ่าน PromptPay</span>
      </div>
      ${bannerHtml}
      <header class="sticky top-0 z-40 bg-white/85 backdrop-blur-xl border-b border-amber-200/55 shadow-[0_8px_30px_rgba(27,17,40,0.06)]">
        <div class="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
          <div class="flex items-center justify-between h-16 sm:h-20 gap-2">
            <a href="index.html" class="flex items-center gap-2.5 sm:gap-3.5 group min-w-0">
              <img
                src="Pic/LOGO.jpg"
                alt="โลโก้ร้าน Cloudy Pillow"
                onerror="this.src='https://placehold.co/80x80/F3E8FF/7E22CE?text=CP';"
                class="w-11 h-11 sm:w-14 sm:h-14 rounded-full object-cover border border-amber-300/80 ring-2 ring-amber-100/80 shadow-sm group-hover:scale-105 transition-transform bg-white shrink-0"
              />
              <div class="min-w-0">
                <div class="font-serif-luxury text-xl sm:text-2xl lg:text-[1.7rem] font-bold tracking-tight leading-none truncate">
                  <span class="text-[#1B1424]">Cloudy</span> <span class="italic text-[#7A2946]">Pillow</span>
                </div>
                <p class="text-[8px] sm:text-[10px] text-[#8E6A2A] font-semibold tracking-[0.16em] sm:tracking-[0.24em] uppercase mt-0.5 sm:mt-1 truncate">
                  MAISON DU SOMMEIL
                </p>
              </div>
            </a>

            <nav class="hidden lg:flex items-center gap-1.5 shrink-0">
              ${desktopLinks}
            </nav>

            <div class="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
              <a
                href="admin.html"
                data-console-link="true"
                class="hidden items-center gap-1.5 px-3 py-2 rounded-full bg-[#FAF6EF] hover:bg-amber-100 text-[#7A2946] border border-amber-300/70 text-xs font-semibold transition shadow-sm"
              ></a>

              <a
                href="login.html"
                data-auth-link="true"
                class="hidden sm:inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-full border text-xs sm:text-sm transition shadow-sm ${loginActiveCls}"
              >
                <svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"/></svg>
                <span data-auth-label>สมาชิก</span>
              </a>

              <a
                id="nav-cart-link"
                href="cart.html"
                class="luxury-btn-primary inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-5 py-2 rounded-full text-white text-xs sm:text-sm font-medium transition"
              >
                <svg class="w-4 h-4 shrink-0 text-amber-200" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z"/></svg>
                <span class="hidden sm:inline">ตะกร้า</span>
                <span id="cart-badge" data-cart-badge class="bg-amber-100 text-[#1B1128] text-[11px] sm:text-xs font-bold px-2 py-0.5 rounded-full">0</span>
              </a>

              <button
                type="button"
                id="mobile-menu-btn"
                aria-label="เปิดเมนู"
                class="lg:hidden p-2 sm:p-2.5 rounded-full bg-white text-[#1B1424] hover:bg-purple-50 border border-amber-200/80 transition cursor-pointer"
              >
                <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
            </div>
          </div>
        </div>

        <div id="mobile-menu" class="hidden lg:hidden bg-white/95 backdrop-blur-xl border-t border-amber-200/50 px-4 pt-3 pb-5 space-y-1.5 shadow-xl">
          ${mobileLinks}
          <div id="mobile-member-bar" class="pt-2 mt-2 border-t border-amber-100 flex items-center justify-between gap-2 text-xs text-slate-600 px-2">
            <a href="login.html" data-auth-link="true" class="font-semibold text-[#3D225C] truncate">บัญชี: <span data-auth-label>สมาชิก</span></a>
            <a href="admin.html" class="px-3 py-1 rounded-full bg-[#FAF6EF] border border-amber-200/80 text-[#7A2946] font-semibold shrink-0">แอดมิน</a>
          </div>
        </div>
      </header>
    `;

    const mobileBtn = document.getElementById('mobile-menu-btn');
    const mobileMenu = document.getElementById('mobile-menu');
    if (mobileBtn && mobileMenu) {
      mobileBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        mobileMenu.classList.toggle('hidden');
      });
      document.addEventListener('click', (e) => {
        if (!mobileMenu.classList.contains('hidden') && !mobileMenu.contains(e.target) && !mobileBtn.contains(e.target)) {
          mobileMenu.classList.add('hidden');
        }
      });
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') mobileMenu.classList.add('hidden');
      });
    }

    updateAllCartBadges();
    updateAuthHeaderLinks();
  }

  function renderFooter(activePage) {
    const host = document.getElementById('site-footer');
    if (!host) return;

    const links = [
      { key: 'index', href: 'index.html', label: 'หน้าหลัก' },
      { key: 'products', href: 'products.html', label: 'คอลเลกชันสินค้า' },
      { key: 'reviews', href: 'reviews.html', label: 'รีวิวจากลูกค้า' },
      { key: 'contact', href: 'contact.html', label: 'ติดต่อบูทีค' },
      { key: 'cart', href: 'cart.html', label: 'ตะกร้าสินค้า' },
      { key: 'login', href: 'login.html', label: 'สมาชิก & ที่อยู่' },
      { key: 'admin', href: 'admin.html', label: '🔐 แอดมินร้าน' }
    ];

    const linksHtml = links
      .map((l) => {
        const cls =
          activePage === l.key
            ? 'px-3.5 py-1.5 rounded-full bg-amber-300/20 text-amber-200 border border-amber-300/40 font-medium'
            : 'px-3.5 py-1.5 rounded-full hover:bg-white/10 text-purple-100/75 hover:text-amber-100 transition';
        return `<a href="${l.href}" class="${cls}">${l.label}</a>`;
      })
      .join('');

    host.innerHTML = `
      <footer class="bg-gradient-to-b from-[#1A1026] to-[#120A1B] text-purple-100 border-t border-amber-300/35 mt-auto">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-20 sm:pb-16 space-y-5">
          <div class="flex flex-col md:flex-row items-center justify-between gap-4 pb-5 border-b border-white/10 text-center md:text-left">
            <div class="flex items-center gap-3.5">
              <img src="Pic/LOGO.jpg" alt="Cloudy Pillow" onerror="this.style.display='none'" class="w-11 h-11 rounded-full object-cover border border-amber-300/70" />
              <div>
                <p class="font-serif-luxury text-xl font-bold tracking-wide text-amber-100">Cloudy Pillow Atelier</p>
                <p class="text-xs text-purple-200/70">หมอนเพื่อสุขภาพเกรดโรงแรม 5 ดาว • รับประกันความสบาย 14 วัน</p>
              </div>
            </div>
            <div class="flex flex-wrap items-center justify-center gap-2 text-xs sm:text-sm">
              ${linksHtml}
            </div>
          </div>
          <div class="flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-purple-200/60">
            <p>© 2026 Cloudy Pillow Thailand • Maison du Sommeil</p>
            <p>Line OA: <span class="text-amber-200 font-semibold">@cloudypillow</span> • โทร 095-854-7241</p>
          </div>
        </div>
      </footer>
    `;
  }

  syncCloudApiUrl();

  window.CloudyApp = {
    CART_KEY,
    USER_KEY,
    ORDERS_KEY,
    REVIEWS_KEY,
    ACCOUNTS_KEY,
    INQUIRIES_KEY,
    BACKEND_DB_KEY,
    FREE_SHIPPING_THRESHOLD,
    BASE_SHIPPING_FEE,
    Backend,
    getCart,
    saveCart,
    getTotalCartQty,
    updateAllCartBadges,
    getUser,
    setUser,
    getConsoleRole,
    setConsoleRole,
    isOwner,
    getCurrentRole,
    updateAuthHeaderLinks,
    showToast,
    getAvailableStock,
    applyStockBadgesToButtons,
    enhancePillowFrames,
    normalizeStudioWhiteDataUrl,
    renderShell(options) {
      injectFavicon();
      renderHeader(options);
      renderFooter(options ? options.activePage : '');
    }
  };

  // =========================================================================
  // 8) ระบบอนิเมชั่นกรอบหมอน 3 มิติ, Passe-Partout & Cursor Spotlight ทุกหน้า
  // =========================================================================
  const normalizedStudioWhiteCache = new Map();

  function normalizeStudioWhiteDataUrl(img, maxDim) {
    if (!img || !img.naturalWidth || !img.naturalHeight) return null;
    const limit = maxDim || 760;
    const cacheKey = `${img.src}#${limit}`;
    if (normalizedStudioWhiteCache.has(cacheKey)) {
      return normalizedStudioWhiteCache.get(cacheKey);
    }

    try {
      const w = img.naturalWidth;
      const h = img.naturalHeight;
      const scale = Math.min(1, limit / Math.max(w, h));
      const cw = Math.max(32, Math.round(w * scale));
      const ch = Math.max(32, Math.round(h * scale));

      const c = document.createElement('canvas');
      c.width = cw;
      c.height = ch;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, cw, ch);

      const imgData = ctx.getImageData(0, 0, cw, ch);
      const d = imgData.data;

      const samplePx = (px, py) => {
        const idx = (Math.min(ch - 1, Math.max(0, py)) * cw + Math.min(cw - 1, Math.max(0, px))) * 4;
        return [d[idx], d[idx + 1], d[idx + 2]];
      };

      const corners = [
        samplePx(2, 2),
        samplePx(cw - 3, 2),
        samplePx(2, ch - 3),
        samplePx(cw - 3, ch - 3),
      ];
      const cornerMins = corners.map(([r, g, b]) => Math.min(r, g, b));
      const minCornerCh = Math.min(...cornerMins);

      if (minCornerCh >= 253) {
        normalizedStudioWhiteCache.set(cacheKey, null);
        return null;
      }

      const whitePt = Math.max(234, Math.min(251, minCornerCh - 1));
      const lowKnee = Math.max(198, whitePt - 34);
      const marginX = Math.max(12, Math.round(cw * 0.14));
      const marginY = Math.max(12, Math.round(ch * 0.14));

      for (let y = 0; y < ch; y++) {
        const dy = Math.min(y, ch - 1 - y);
        const ty = dy < marginY ? dy / marginY : 1;
        for (let x = 0; x < cw; x++) {
          const dx = Math.min(x, cw - 1 - x);
          const tx = dx < marginX ? dx / marginX : 1;
          const idx = (y * cw + x) * 4;
          const r = d[idx];
          const g = d[idx + 1];
          const b = d[idx + 2];
          const minCh = Math.min(r, g, b);
          const maxCh = Math.max(r, g, b);
          const sat = maxCh - minCh;
          if (sat > 22) continue;

          const neutralW = 1 - Math.min(1, sat / 22);
          let fade = 0;

          if (minCh > lowKnee) {
            const tLum = Math.min(1, (minCh - lowKnee) / Math.max(1, whitePt - lowKnee));
            fade = tLum * tLum * (3 - 2 * tLum) * neutralW;
          }

          if ((tx < 1 || ty < 1) && minCh >= 182) {
            const edgeT = Math.min(tx, ty);
            const edgeFade = (1 - edgeT * edgeT * (3 - 2 * edgeT)) * neutralW;
            if (edgeFade > fade) fade = edgeFade;
          }

          if (fade > 0.001) {
            d[idx] = Math.round(r + (255 - r) * fade);
            d[idx + 1] = Math.round(g + (255 - g) * fade);
            d[idx + 2] = Math.round(b + (255 - b) * fade);
          }
        }
      }

      ctx.putImageData(imgData, 0, 0);
      const outUrl = c.toDataURL('image/png');
      normalizedStudioWhiteCache.set(cacheKey, outUrl);
      return outUrl;
    } catch (e) {
      normalizedStudioWhiteCache.set(cacheKey, null);
      return null;
    }
  }

  function applyStudioWhiteOnImage(imgEl, maxDim) {
    if (!imgEl || imgEl.dataset.studioWhitened === '1') return;
    const apply = () => {
      if (imgEl.dataset.studioWhitened === '1') return;
      imgEl.dataset.studioWhitened = '1';
      if (!imgEl.src || imgEl.src.startsWith('data:')) return;
      const whiteUrl = normalizeStudioWhiteDataUrl(imgEl, maxDim);
      if (whiteUrl) imgEl.src = whiteUrl;
    };
    if (imgEl.complete && imgEl.naturalWidth > 0) {
      apply();
    } else {
      imgEl.addEventListener('load', apply, { once: true });
    }
  }

  function enhancePillowFrames(root) {
    const scope = root && typeof root.querySelectorAll === 'function' ? root : document;
    const frames = scope.querySelectorAll('.pillow-frame-luxury');
    frames.forEach((frame) => {
      if (frame.dataset.atelierReady !== '1') {
        frame.dataset.atelierReady = '1';

        const frag = document.createDocumentFragment();
        const halo = document.createElement('span');
        halo.className = 'pillow-atelier-halo';
        halo.setAttribute('aria-hidden', 'true');

        if (!frame.classList.contains('pillow-frame-sm')) {
          const pedestal = document.createElement('span');
          pedestal.className = 'pillow-atelier-pedestal';
          pedestal.setAttribute('aria-hidden', 'true');
          frag.appendChild(pedestal);
        }

        const passepartout = document.createElement('span');
        passepartout.className = 'pillow-atelier-passepartout';
        passepartout.setAttribute('aria-hidden', 'true');

        const sheen = document.createElement('span');
        sheen.className = 'pillow-atelier-sheen';
        sheen.setAttribute('aria-hidden', 'true');

        const beam = document.createElement('span');
        beam.className = 'pillow-sheen-beam';
        beam.setAttribute('aria-hidden', 'true');

        const corners = document.createElement('span');
        corners.className = 'pillow-atelier-corners';
        corners.setAttribute('aria-hidden', 'true');
        corners.innerHTML =
          '<span class="pillow-corner-bracket pillow-corner-tl"></span>' +
          '<span class="pillow-corner-bracket pillow-corner-tr"></span>' +
          '<span class="pillow-corner-bracket pillow-corner-bl"></span>' +
          '<span class="pillow-corner-bracket pillow-corner-br"></span>';

        frag.appendChild(halo);
        frag.appendChild(passepartout);
        frag.appendChild(sheen);
        frag.appendChild(beam);
        frag.appendChild(corners);
        frame.prepend(frag);
      }

      const img = frame.querySelector(':scope > img');
      if (img) applyStudioWhiteOnImage(img, frame.classList.contains('pillow-frame-sm') ? 260 : 520);
    });
  }

  function initLuxuryHoverFrames() {
    enhancePillowFrames(document);

    // ตรวจจับเมื่อหน้าเว็บมีการเรนเดอร์การ์ดหมอนใหม่แบบไดนามิก (ตัวกรอง/ค้นหา/ตะกร้า/แอดมิน)
    if (typeof MutationObserver !== 'undefined' && document.body && !window.__cloudyAtelierObserver) {
      let queued = false;
      const obs = new MutationObserver(() => {
        if (queued) return;
        queued = true;
        requestAnimationFrame(() => {
          queued = false;
          enhancePillowFrames(document);
        });
      });
      obs.observe(document.body, { childList: true, subtree: true });
      window.__cloudyAtelierObserver = obs;
    }

    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    document.addEventListener(
      'pointermove',
      (e) => {
        if (e.pointerType === 'touch') return;
        const card = e.target && typeof e.target.closest === 'function' ? e.target.closest('.pillow-card-luxury') : null;
        if (card) {
          const rect = card.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            const rxRatio = (e.clientX - rect.left) / rect.width;
            const ryRatio = (e.clientY - rect.top) / rect.height;
            const nx = rxRatio - 0.5;
            const ny = ryRatio - 0.5;
            card.style.setProperty('--card-mx', `${(rxRatio * 100).toFixed(1)}%`);
            card.style.setProperty('--card-my', `${(ryRatio * 100).toFixed(1)}%`);
            card.style.setProperty('--card-rx', `${(-ny * 5.2).toFixed(2)}deg`);
            card.style.setProperty('--card-ry', `${(nx * 6.2).toFixed(2)}deg`);

            const innerFrame = card.querySelector('.pillow-frame-luxury');
            if (innerFrame) {
              innerFrame.style.setProperty('--img-tx', `${(nx * 7).toFixed(1)}px`);
              innerFrame.style.setProperty('--img-rot', `${(nx * 4 - 0.8).toFixed(2)}deg`);
            }
          }
        }

        const frame = e.target && typeof e.target.closest === 'function' ? e.target.closest('.pillow-frame-luxury') : null;
        if (frame) {
          const rect = frame.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            const rxRatio = (e.clientX - rect.left) / rect.width;
            const ryRatio = (e.clientY - rect.top) / rect.height;
            const nx = rxRatio - 0.5;
            frame.style.setProperty('--mx', `${(rxRatio * 100).toFixed(1)}%`);
            frame.style.setProperty('--my', `${(ryRatio * 100).toFixed(1)}%`);
            frame.style.setProperty('--img-tx', `${(nx * 8).toFixed(1)}px`);
            frame.style.setProperty('--img-rot', `${(nx * 4.5 - 0.8).toFixed(2)}deg`);
          }
        }
      },
      { passive: true }
    );

    document.addEventListener(
      'pointerout',
      (e) => {
        const card = e.target && typeof e.target.closest === 'function' ? e.target.closest('.pillow-card-luxury') : null;
        if (card && (!e.relatedTarget || !card.contains(e.relatedTarget))) {
          card.style.removeProperty('--card-rx');
          card.style.removeProperty('--card-ry');
          card.style.removeProperty('--card-mx');
          card.style.removeProperty('--card-my');
          const innerFrame = card.querySelector('.pillow-frame-luxury');
          if (innerFrame) {
            innerFrame.style.removeProperty('--img-tx');
            innerFrame.style.removeProperty('--img-rot');
          }
        }

        const frame = e.target && typeof e.target.closest === 'function' ? e.target.closest('.pillow-frame-luxury') : null;
        if (frame && (!e.relatedTarget || !frame.contains(e.relatedTarget))) {
          frame.style.removeProperty('--mx');
          frame.style.removeProperty('--my');
          frame.style.removeProperty('--img-tx');
          frame.style.removeProperty('--img-rot');
        }
      },
      { passive: true }
    );
  }

  window.addEventListener('storage', (e) => {
    if (e.key === BACKEND_DB_KEY) {
      Backend.refreshLiveStockCache();
    }
  });

  window.addEventListener('cloudy:stock-updated', () => {
    applyStockBadgesToButtons();
  });

  document.addEventListener('DOMContentLoaded', () => {
    updateAllCartBadges();
    updateAuthHeaderLinks();
    setupChristmasSnow();
    renderFloatingControls();
    initBackgroundMusic();
    initLuxuryHoverFrames();
    window.fetchLiveStock();
  });
})();
