// Фото сторінок: камера, чернетка на телефоні, надсилання у сховище (Supabase Storage).
// Екрани з полотна не змінюються: «2. Фото сторінок», «3. Перевір матеріали», «3а. Немає зв'язку», «4. Що розбираємо», «5. Готуємо тямку».
(function () {
  'use strict';
  const B = window.TYAMA_BACKEND;
  if (!B || document.body.dataset.mode !== 'app') return;
  const sb = B.sb, stage = B.stage;

  const MAX_SIDE = 2000;      // px: текст підручника ще читається, файл ~0,3–0,8 МБ
  const MAX_BYTES = 3800000;  // ліміт сховища 4 МБ
  const MAX_PHOTOS = 40;

  // ---------- чернетка: фото лежать на телефоні, доки тямку не надіслано ----------
  const DB_NAME = 'tyama', STORE = 'draft-photos';
  let dbp = null;
  function db() {
    if (!dbp) dbp = new Promise(function (res, rej) {
      const r = indexedDB.open(DB_NAME, 1);
      r.onupgradeneeded = function () { r.result.createObjectStore(STORE, { keyPath: 'id' }); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
    return dbp;
  }
  function tx(mode, fn) {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        const t = d.transaction(STORE, mode); const st = t.objectStore(STORE);
        const out = fn(st);
        t.oncomplete = function () { res(out && out.result !== undefined ? out.result : out); };
        t.onerror = function () { rej(t.error); };
      });
    });
  }
  let photos = [];   // [{id, blob, n, uploaded, url}]
  let loaded = null;
  function load() {
    if (!loaded) loaded = tx('readonly', function (st) { return st.getAll(); }).then(function (all) {
      photos = (all || []).sort(function (a, b) { return a.n - b.n; }).map(function (p) { p.url = URL.createObjectURL(p.blob); return p; });
    }).catch(function () { photos = []; });
    return loaded;
  }
  function save(p) { return tx('readwrite', function (st) { st.put({ id: p.id, blob: p.blob, n: p.n, uploaded: !!p.uploaded }); }); }
  function removePhoto(p) {
    photos = photos.filter(function (x) { return x !== p; });
    URL.revokeObjectURL(p.url);
    return tx('readwrite', function (st) { st.delete(p.id); });
  }
  function clearDraft() {
    photos.forEach(function (p) { URL.revokeObjectURL(p.url); });
    photos = [];
    try { localStorage.removeItem('tyama.draft'); } catch (e) {}
    return tx('readwrite', function (st) { st.clear(); });
  }
  function meta() { try { return JSON.parse(localStorage.getItem('tyama.draft') || '{}'); } catch (e) { return {}; } }
  function setMeta(patch) {
    const m = Object.assign(meta(), patch);
    try { localStorage.setItem('tyama.draft', JSON.stringify(m)); } catch (e) {}
    return m;
  }
  function draftId() { return meta().id || setMeta({ id: crypto.randomUUID() }).id; }

  // ---------- стискання ----------
  async function compress(source) {
    let bmp;
    try { bmp = await createImageBitmap(source, { imageOrientation: 'from-image' }); }
    catch (e) { bmp = await createImageBitmap(source); }
    const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d').drawImage(bmp, 0, 0, w, h);
    if (bmp.close) bmp.close();
    let q = 0.85, blob;
    do {
      blob = await new Promise(function (res) { c.toBlob(res, 'image/jpeg', q); });
      q -= 0.1;
    } while (blob && blob.size > MAX_BYTES && q > 0.4);
    return blob;
  }
  async function addBlob(source) {
    await load();
    if (photos.length >= MAX_PHOTOS) { B.toast('Досить фото для однієї тямки. Натисни «Готово».'); return null; }
    const blob = await compress(source);
    if (!blob) { B.toast('Не вийшло обробити фото. Спробуй ще раз.'); return null; }
    const p = { id: crypto.randomUUID(), blob: blob, n: (photos.length ? photos[photos.length - 1].n : 0) + 1, uploaded: false };
    p.url = URL.createObjectURL(blob);
    photos.push(p);
    draftId();
    await save(p);
    return p;
  }

  // ---------- вибір файлів (галерея або системна камера, якщо живої немає) ----------
  function pickFiles(useCamera) {
    return new Promise(function (resolve) {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = 'image/*';
      if (useCamera) inp.setAttribute('capture', 'environment'); else inp.multiple = true;
      inp.style.display = 'none';
      inp.addEventListener('change', async function () {
        const files = Array.from(inp.files || []);
        inp.remove();
        let added = 0;
        for (const f of files) { if (await addBlob(f)) added++; }
        resolve(added);
      });
      document.body.appendChild(inp);
      inp.click();
    });
  }

  // ---------- жива камера ----------
  let stream = null, video = null;
  function stopCamera() {
    if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
    stream = null; video = null;
  }
  async function startCamera(box) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return false;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } }
      });
    } catch (e) { stream = null; return false; }
    if (B.cur().id !== 'Camera') { stopCamera(); return false; }
    video = document.createElement('video');
    video.setAttribute('playsinline', ''); video.muted = true; video.autoplay = true;
    video.style.cssText = 'position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; border-radius: 16px; background: #000';
    video.srcObject = stream;
    box.insertBefore(video, box.firstChild);
    try { await video.play(); } catch (e) {}
    return true;
  }
  async function shoot() {
    if (!video || !video.videoWidth) return pickFiles(true).then(function () { refreshCamera(); });
    const c = document.createElement('canvas');
    c.width = video.videoWidth; c.height = video.videoHeight;
    c.getContext('2d').drawImage(video, 0, 0);
    const flash = document.createElement('div');
    flash.style.cssText = 'position: absolute; inset: 0; background: #FFF; opacity: .8; border-radius: 16px; transition: opacity .25s';
    video.parentNode.appendChild(flash);
    requestAnimationFrame(function () { flash.style.opacity = '0'; });
    setTimeout(function () { flash.remove(); }, 300);
    const raw = await new Promise(function (res) { c.toBlob(res, 'image/jpeg', 0.95); });
    if (raw && await addBlob(raw)) refreshCamera();
  }

  // ---------- екран «2. Фото сторінок» ----------
  function refreshCamera() {
    if (B.cur().id !== 'Camera') return;
    const thumbs = stage.querySelector('[data-ph="thumbs"]');
    const done = Array.from(stage.querySelectorAll('a')).find(function (a) { return /^Готово/.test(a.textContent.trim()); });
    if (done) {
      done.textContent = photos.length ? 'Готово, ' + photos.length : 'Готово';
      done.style.opacity = photos.length ? '' : '0.5';
    }
    if (!thumbs) return;
    thumbs.innerHTML = '';
    if (!photos.length) {
      const g = document.createElement('button');
      g.type = 'button'; g.setAttribute('aria-label', 'Вибрати фото з галереї');
      g.style.cssText = 'height: 54px; padding: 0 12px; border-radius: 12px; border: 1.5px solid rgba(255,255,255,.4); background: rgba(255,255,255,.08); color: #F3F2EE; font: 600 14px Onest, system-ui, sans-serif; cursor: pointer';
      g.textContent = 'Галерея';
      g.onclick = function () { pickFiles(false).then(refreshCamera); };
      thumbs.appendChild(g);
      return;
    }
    photos.slice(-2).forEach(function (p) {
      const im = document.createElement('img');
      im.src = p.url; im.alt = '';
      im.style.cssText = 'width: 40px; height: 54px; border-radius: 6px; border: 2px solid #F3F2EE; object-fit: cover; box-sizing: border-box';
      thumbs.appendChild(im);
    });
  }
  async function drawCamera() {
    await load();
    // Видошукач: замість намальованої сторінки — жива камера, жовта рамка лишається.
    const frame = stage.querySelector('[aria-hidden="true"][style*="#FFE14D"]');
    const box = frame && frame.parentNode;
    if (box && !box.querySelector('video')) {
      const fake = box.firstElementChild !== frame ? box.firstElementChild : null;
      box.style.borderRadius = '16px'; box.style.overflow = 'hidden';
      startCamera(box).then(function (ok) {
        if (ok) { if (fake) fake.style.display = 'none'; }
        else if (fake) {
          fake.style.opacity = '0.35';
          const note = document.createElement('div');
          note.style.cssText = 'position: absolute; left: 24px; right: 24px; text-align: center; font: 600 15px/21px Onest, system-ui, sans-serif; color: #F3F2EE';
          note.textContent = 'Камера тут не відкрилась. Натисни кнопку знизу — відкриється камера телефона.';
          box.appendChild(note);
        }
      });
    }
    const shutter = stage.querySelector('button[aria-label="Зробити фото"]');
    if (shutter) shutter.onclick = function () { shoot().catch(function () { B.toast('Не вийшло зробити фото. Спробуй ще раз.'); }); };
    const row = shutter && shutter.parentNode, left = row && row.firstElementChild;
    if (left && left !== shutter) left.setAttribute('data-ph', 'thumbs');
    refreshCamera();
  }

  // ---------- сітка фото на «Перевір матеріали» і «Немає зв'язку» ----------
  function tile(p, i, interactive) {
    const wrap = document.createElement('div');
    wrap.style.cssText = 'display: flex; flex-direction: column; gap: 4px';
    const btn = document.createElement(interactive ? 'button' : 'div');
    if (interactive) { btn.type = 'button'; btn.setAttribute('aria-label', 'Фото ' + (i + 1) + ': переглянути або видалити'); }
    btn.style.cssText = 'height: 76px; border-radius: 12px; border: 1px solid #E1DED6; padding: 0; overflow: hidden; background: #ECE9E1; cursor: pointer; width: 100%';
    const im = document.createElement('img');
    im.src = p.url; im.alt = '';
    im.style.cssText = 'width: 100%; height: 100%; object-fit: cover; display: block';
    btn.appendChild(im);
    if (interactive) btn.onclick = function () { preview(p, i); };
    const cap = document.createElement('div');
    cap.style.cssText = 'font-size: 14px; line-height: 20px; font-weight: 500';
    cap.textContent = 'Фото ' + (i + 1);
    wrap.appendChild(btn); wrap.appendChild(cap);
    return wrap;
  }
  function preview(p, i) {
    const el = B.overlay(
      '<div style="position: absolute; inset: 0; background: #0E0F12"></div>' +
      '<div role="dialog" aria-label="Фото ' + (i + 1) + '" style="position: absolute; inset: 0; padding: 56px 16px 32px; display: flex; flex-direction: column; gap: 16px; box-sizing: border-box; color: #F3F2EE">' +
      '<div style="font: 600 16px Onest, system-ui, sans-serif">Фото ' + (i + 1) + '. Чи видно весь текст?</div>' +
      '<div style="flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center"><img alt="" style="max-width: 100%; max-height: 100%; border-radius: 8px"></div>' +
      '<button data-a="del" type="button" style="height: 52px; border-radius: 999px; border: 1.5px solid #F3F2EE; background: transparent; color: #F3F2EE; font: 600 17px Onest, system-ui, sans-serif">Видалити й перезняти</button>' +
      '<button data-a="ok" type="button" style="height: 52px; border-radius: 999px; border: none; background: #FFE14D; color: #15171C; font: 600 17px Onest, system-ui, sans-serif">Видно добре</button></div>');
    el.querySelector('img').src = p.url;
    el.querySelector('[data-a=ok]').onclick = function () { el.remove(); };
    el.querySelector('[data-a=del]').onclick = async function () { el.remove(); await removePhoto(p); B.go('Camera'); };
  }
  function findGrid() {
    return Array.from(stage.querySelectorAll('div')).find(function (d) { return /repeat\(3/.test(d.getAttribute('style') || ''); });
  }
  function hideBlockWithText(re) {
    Array.from(stage.querySelectorAll('div')).forEach(function (d) {
      if (d.children.length && re.test(d.textContent) && /border-radius: 16px|flex-direction: column; gap: 8px/.test(d.getAttribute('style') || '')
          && !d.querySelector('h1')) d.style.display = 'none';
    });
  }
  async function drawReview() {
    await load();
    const grid = findGrid(); if (!grid) return;
    const more = grid.querySelector('a:last-child');
    grid.innerHTML = '';
    photos.forEach(function (p, i) { grid.appendChild(tile(p, i, true)); });
    if (more) grid.appendChild(more);
    // У прототипі тут були приклади: презентація й посилання. Поки матеріали — лише фото, ховаємо їх і питання про розбіжність джерел.
    Array.from(stage.querySelectorAll('div')).forEach(function (d) {
      const st = d.getAttribute('style') || '';
      if (/border-radius: 16px; background: #FFFFFF/.test(st) && /Презентація вчителя/.test(d.textContent)) d.style.display = 'none';
      if (/^Підручник і презентація кажуть/.test((d.firstElementChild && d.firstElementChild.textContent) || '')) d.style.display = 'none';
    });
    const p = stage.querySelector('h1 + p');
    if (p && !photos.length) p.textContent = 'Тут поки порожньо. Сфотографуй сторінки або вибери фото з галереї.';
  }
  async function drawOffline() {
    await load();
    const grid = findGrid(); if (!grid) return;
    grid.innerHTML = '';
    photos.forEach(function (p, i) { grid.appendChild(tile(p, i, false)); });
    const m = meta();
    Array.from(stage.querySelectorAll('div')).forEach(function (d) {
      if (d.children.length) return;
      if (/^Дослівно:/.test(d.textContent)) d.textContent = 'Дослівно: ' + (m.verbatim || 'не знаю').toLowerCase();
      if (/^Орієнтуємось:/.test(d.textContent)) d.style.display = 'none';
    });
  }
  let prepTimer = null, retried = false;
  function drawPreparing() {
    clearInterval(prepTimer);
    const m = meta(); const n = m.sentCount;
    const steps = Array.from(stage.querySelectorAll('ol li'));
    const sub = stage.querySelector('h1 + p');
    const kicker = stage.querySelector('h1') && stage.querySelector('h1').previousElementSibling;
    if (kicker && m.subject) kicker.textContent = m.subject.toUpperCase();
    Array.from(stage.querySelectorAll('p')).forEach(function (el) {
      if (/прийде сповіщення/.test(el.textContent)) el.textContent = 'Можна закрити застосунок: фото збережено в твоєму акаунті.';
    });
    function mark(el, state) { // done | current | future
      if (!el) return;
      const ic = el.firstElementChild, t = el.lastElementChild;
      el.style.opacity = state === 'future' ? '0.45' : '';
      if (state === 'current') el.setAttribute('aria-current', 'step'); else el.removeAttribute('aria-current');
      if (ic && state !== 'done') { ic.innerHTML = ''; ic.style.background = 'transparent'; ic.style.border = '2px solid ' + (state === 'current' ? '#15171C' : '#E1DED6'); ic.style.boxSizing = 'border-box'; }
      if (t) { t.style.fontWeight = state === 'current' ? '600' : '400'; t.style.color = state === 'future' ? '#5A5D66' : ''; }
    }
    function render(st) {
      const s0 = steps[0];
      if (st === 'review_text' || ['extract', 'review_extract', 'generating', 'audit', 'review_module', 'ready'].indexOf(st) !== -1) {
        if (s0) s0.lastElementChild.textContent = 'Прочитали ' + (n || '') + ' фото';
        steps.slice(1).forEach(function (el) { mark(el, 'future'); });
        if (sub) sub.textContent = 'Текст із фото зараз звіряє людина. Потім Тяма складе розбір.';
      } else if (st === 'failed') {
        if (s0) { mark(s0, 'current'); s0.lastElementChild.textContent = 'Не вдалося прочитати фото. Пробуємо ще раз'; }
        steps.slice(1).forEach(function (el) { mark(el, 'future'); });
        if (!retried && m.lastRequest) { retried = true; startB0(m.lastRequest); }
      } else {
        if (s0) { mark(s0, 'current'); s0.lastElementChild.textContent = 'Читаємо ' + (n || '') + ' фото'; }
        steps.slice(1).forEach(function (el) { mark(el, 'future'); });
        if (sub) sub.textContent = 'Фото збережено. Читаємо текст зі сторінок.';
      }
    }
    async function poll() {
      if (B.cur().id !== 'Preparing') { clearInterval(prepTimer); return; }
      if (!m.lastRequest) return render('review_text');
      const r = await sb.from('tyamka_requests').select('status').eq('id', m.lastRequest).maybeSingle();
      const st = r.data && r.data.status;
      if (st === 'queued' && !retried) { retried = true; startB0(m.lastRequest); }
      render(st || 'queued');
      if (st && st !== 'queued' && st !== 'ocr' && st !== 'failed') clearInterval(prepTimer);
    }
    render('queued'); poll();
    prepTimer = setInterval(poll, 5000);
  }

  // ---------- надсилання ----------
  async function send() {
    await load();
    if (!photos.length) throw new Error('no_photos');
    const uid = (await sb.auth.getUser()).data.user.id;
    const rid = draftId();
    const paths = [];
    for (let i = 0; i < photos.length; i++) {
      const p = photos[i];
      const path = uid + '/' + rid + '/' + String(i + 1).padStart(2, '0') + '-' + p.id.slice(0, 8) + '.jpg';
      if (!p.uploaded) {
        const r = await sb.storage.from('materials').upload(path, p.blob, { contentType: 'image/jpeg', upsert: false });
        if (r.error && !/exists|Duplicate/i.test(r.error.message || '')) throw r.error;
        p.uploaded = true; await save(p);
      }
      paths.push(path);
    }
    const m = meta();
    const res = await B.rpc('submit_request', {
      p_id: rid, p_paths: paths,
      p_meta: { verbatim: m.verbatim || null, source: m.source || null, subject: m.subject || null, goal: m.goal || null, date: m.date || null }
    });
    await clearDraft();
    setMeta({ sentCount: res.photo_count, subject: m.subject || null, lastRequest: rid });
    startB0(rid);
    return res;
  }

  // Крок B0 на сервері: фото → текст. Запит повертається одразу, робота йде у фоні.
  function startB0(rid) {
    return sb.functions.invoke('tyamka-b0', { body: { request_id: rid } }).catch(function () {});
  }

  B.extend({
    click: async function (from, to, text, a) {
      const c = B.cur();
      if (from === 'Camera' && to === 'Review') {
        await load();
        if (!photos.length) { B.toast('Спершу сфотографуй хоча б одну сторінку.'); return true; }
        stopCamera(); B.go('Review'); return true;
      }
      if (from === 'Camera') stopCamera();
      if (from === 'Review' && to === 'Camera' && /Файл/.test(text)) { pickFiles(false).then(drawReview); return true; }
      if (from === 'Review' && to === 'NewRequest') {
        await load();
        if (!photos.length) { B.toast('Додай хоча б одне фото.'); return true; }
        const st = (c.comp && c.comp.state) || {};
        setMeta({ verbatim: st.v || null, source: st.src || null });
        return false;
      }
      if (from === 'NewRequest' && to === 'Preparing') {
        const st = (c.comp && c.comp.state) || {};
        setMeta({ subject: st.subj || null, goal: st.goal || null, date: st.date ? '18 грудня' : null });
        B.busy(a, true);
        try { await send(); } catch (e) {
          B.busy(a, false);
          if (!navigator.onLine || /fetch|network/i.test(String(e && e.message))) { B.go('ReviewOffline'); return true; }
          B.toast(B.errText(e)); return true;
        }
        B.go('Preparing'); return true;
      }
      if (from === 'ReviewOffline' && to === 'Preparing') {
        B.busy(a, true);
        try { await send(); } catch (e) { B.busy(a, false); B.toast(navigator.onLine ? B.errText(e) : 'Інтернету досі немає. Фото чекають тут.'); return true; }
        B.go('Preparing'); return true;
      }
      return false;
    },
    draw: function (id) {
      if (id !== 'Camera') stopCamera();
      if (id === 'Camera') drawCamera();
      if (id === 'Review') drawReview();
      if (id === 'ReviewOffline') drawOffline();
      if (id === 'Preparing') drawPreparing();
    }
  });

  // Перед видаленням акаунта прибираємо всі фото користувача зі сховища.
  B.beforeDelete = async function () {
    const uid = (await sb.auth.getUser()).data.user.id;
    const top = await sb.storage.from('materials').list(uid, { limit: 1000 });
    for (const dir of (top.data || [])) {
      const files = await sb.storage.from('materials').list(uid + '/' + dir.name, { limit: 1000 });
      const paths = (files.data || []).map(function (f) { return uid + '/' + dir.name + '/' + f.name; });
      if (paths.length) await sb.storage.from('materials').remove(paths);
    }
    await clearDraft();
  };
  document.addEventListener('visibilitychange', function () { if (document.hidden) stopCamera(); else if (B.cur().id === 'Camera') drawCamera(); });
})();
