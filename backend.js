// Шар даних онвоношо: акаунт, вік, згода батьків, згода на ШІ (Supabase).
// Екрани з полотна (screens.js) не змінюються: тут лише перехоплюємо кнопки й підставляємо дані.
(function () {
  'use strict';

  const SUPABASE_URL = 'https://aifhupeusxnbzfmermjc.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_sTmQEU9I-FMKlPG4-qUdpQ_9UhL9U_o'; // публічний ключ, дані захищають правила в базі
  // Поки немає свого поштового сервісу, лист батькам дитина надсилає сама: зі своєї пошти або в месенджер.
  const SERVER_SENDS_PARENT_EMAIL = false;

  const MODE = document.body.dataset.mode; // app | parent | screens
  if (MODE === 'screens' || !window.supabase) return; // сторінка для дизайнера лишається клікабельним макетом

  const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: MODE === 'app', autoRefreshToken: MODE === 'app', detectSessionInUrl: MODE === 'app' }
  });

  // ---------- дрібниці ----------
  const store = {
    get: function (k) { try { return localStorage.getItem('tyama.' + k); } catch (e) { return null; } },
    set: function (k, v) { try { v == null ? localStorage.removeItem('tyama.' + k) : localStorage.setItem('tyama.' + k, v); } catch (e) {} }
  };
  const stage = document.getElementById('screen');
  const cur = function () { return window.TYAMA_APP ? window.TYAMA_APP.current() : {}; };
  const go = function (h) { location.hash = h; };
  function forgetLocal() { status = null; ['loginEmail', 'parentEmail', 'parentLink'].forEach(function (k) { store.set(k, null); }); }

  function overlay(html, onClose) {
    const el = document.createElement('div');
    el.setAttribute('data-overlay', '');
    el.style.cssText = 'position: absolute; left: 0; top: ' + stage.scrollTop + 'px; width: 390px; height: 844px; z-index: 20; font-family: Onest, system-ui, sans-serif; color: #15171C';
    el.innerHTML = html;
    stage.appendChild(el);
    el.addEventListener('click', function (e) { if (e.target === el.firstElementChild && onClose) { el.remove(); onClose(); } });
    return el;
  }
  let toastTimer = null;
  function toast(text) {
    stage.querySelectorAll('[data-toast]').forEach(function (t) { t.remove(); });
    const t = document.createElement('div');
    t.setAttribute('data-toast', ''); t.setAttribute('role', 'status');
    t.style.cssText = 'position: absolute; left: 16px; right: 16px; top: ' + (stage.scrollTop + 724) + 'px; z-index: 30; background: #15171C; color: #FFFFFF; border-radius: 16px; padding: 14px 16px; font: 500 15px/21px Onest, system-ui, sans-serif; box-shadow: 0 10px 24px rgba(21,23,28,.25)';
    t.textContent = text;
    stage.appendChild(t);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.remove(); }, 4200);
  }
  function busy(a, on) {
    if (!a) return;
    a.style.opacity = on ? '0.55' : '';
    a.style.pointerEvents = on ? 'none' : '';
  }
  const ERR = {
    bad_email: 'Перевір пошту батьків: схоже, в ній помилка.',
    same_email: 'Тут потрібна пошта когось із батьків, а не твоя.',
    too_many_requests: 'Забагато листів за сьогодні. Спробуй завтра.',
    consent_active: 'Вік уже підтверджено. Щоб змінити, напиши нам.',
    over_email_send_rate_limit: 'Забагато кодів поспіль. Зачекай хвилину й спробуй ще.',
    email_address_not_authorized: 'Поки онвоношо в тесті, код приходить лише на пошти тестувальників.',
    otp_expired: 'Код не підійшов або застарів. Надішли новий.',
    invalid_credentials: 'Код не підійшов. Перевір цифри.',
    no_ai_consent: 'Без згоди на ШІ фото не надсилаються. Її можна дати в налаштуваннях.',
    too_many_photos: 'Забагато фото для одного розбору. Розбий на два.'
  };
  function errText(e) {
    const m = (e && (e.code || e.message)) || '';
    for (const k in ERR) if (m.indexOf(k) !== -1) return ERR[k];
    if (!navigator.onLine) return 'Немає зв\'язку. Спробуй, коли з\'явиться інтернет.';
    return 'Щось пішло не так. Спробуй ще раз.';
  }
  async function rpc(name, args) {
    const r = await sb.rpc(name, args || {});
    if (r.error) throw r.error;
    return r.data;
  }

  // ---------- стан користувача ----------
  let status = null, statusAt = 0;
  async function getStatus(fresh) {
    const s = (await sb.auth.getSession()).data.session;
    if (!s) { status = null; return null; }
    if (!fresh && status && Date.now() - statusAt < 5000) return status;
    status = await rpc('my_status'); statusAt = Date.now();
    return status;
  }
  function home(st) {
    if (!st) return 'Welcome';
    if (st.consent === 'active') return 'Main';
    if (!st.has_profile) return 'Age?thr=' + st.threshold;
    if (!st.needs_parent) return 'AiConsent?who=' + encodeURIComponent('Сам(а), від порогу віку');
    if (st.consent === 'none') return 'KidExplain';
    return 'WaitParents';
  }
  function parentLink(token) {
    return location.origin + location.pathname.replace(/[^/]*$/, '') + 'zgoda.html#t=' + token;
  }

  // ---------- застосунок дитини ----------
  const PUBLIC = ['Welcome', 'Signup', 'EmailEntry', 'CodeEntry'];
  const ONBOARD = ['Age', 'KidExplain', 'WaitParents', 'AiConsent'];
  const ANY_SIGNED_IN = ['Ready']; // приклад розбору, поки чекаємо на батьків

  async function appGuard(id, params) {
    let st;
    try { st = await getStatus(); } catch (e) { return null; } // без мережі показуємо, що просили
    const known = (window.SCREENS || []).some(function (s) { return s.id === id; });
    if (!st) return PUBLIC.indexOf(id) !== -1 ? null : 'Welcome';
    if (!known) return home(st); // напр. повернення з листа: #access_token=…
    if (PUBLIC.indexOf(id) !== -1) return home(st);
    if (ANY_SIGNED_IN.indexOf(id) !== -1) return null;
    const active = st.consent === 'active';
    if (id === 'Age') return active ? 'Main' : (params.thr === String(st.threshold) ? null : 'Age?thr=' + st.threshold);
    if (id === 'KidExplain') return !active && st.has_profile && st.needs_parent ? null : home(st);
    if (id === 'WaitParents') return !active && st.needs_parent && st.consent !== 'none' ? null : home(st);
    if (id === 'AiConsent') return !active && st.has_profile && !st.needs_parent && params.who !== 'Батьки' ? null : home(st);
    if (ONBOARD.indexOf(id) === -1 && ['ParentEmail', 'ParentDone', 'ParentExpired'].indexOf(id) !== -1) return home(st);
    return active ? null : home(st);
  }

  // Розширення (photos.js тощо) реєструють свої обробники кнопок і малювання.
  const EXT = [];

  // Кнопки: [екран, куди веде, текст кнопки або null] → дія
  async function appClick(from, to, text, a) {
    const c = cur();
    for (const x of EXT) { if (x.click && (await x.click(from, to, text, a)) === true) return; }
    if (from === 'Welcome' && to === 'Main') return go('EmailEntry?mode=' + encodeURIComponent('Вхід'));
    if (from === 'Signup' && to === 'Main') return go('EmailEntry?mode=' + encodeURIComponent('Вхід'));
    if (from === 'Signup' && to === 'Age') {
      if (/Apple/.test(text)) toast('Вхід з Apple буде в застосунку з App Store. Поки що — через пошту.');
      return go('EmailEntry');
    }
    if (from === 'EmailEntry' && to === 'CodeEntry') {
      const mail = (stage.querySelector('#login-mail').value || '').trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) return toast('Перевір пошту: схоже, в ній помилка.');
      busy(a, true);
      const r = await sb.auth.signInWithOtp({ email: mail, options: { shouldCreateUser: true, emailRedirectTo: location.origin + location.pathname } });
      busy(a, false);
      if (r.error) return toast(errText(r.error));
      store.set('loginEmail', mail);
      return go('CodeEntry');
    }
    if (from === 'CodeEntry' && to === 'CodeEntry') {
      const mail = store.get('loginEmail');
      if (!mail) return go('EmailEntry');
      const r = await sb.auth.signInWithOtp({ email: mail, options: { shouldCreateUser: true, emailRedirectTo: location.origin + location.pathname } });
      return toast(r.error ? errText(r.error) : 'Новий код уже в пошті.');
    }
    if (from === 'CodeEntry' && to === 'Age') {
      const mail = store.get('loginEmail');
      const code = (stage.querySelector('#login-code').value || '').replace(/\D/g, '');
      if (!mail) return go('EmailEntry');
      if (code.length < 6) return toast('Введи всі цифри з листа.');
      busy(a, true);
      const r = await sb.auth.verifyOtp({ email: mail, token: code, type: 'email' });
      busy(a, false);
      if (r.error) return toast(errText(r.error));
      if (store.get('linkOwner') !== r.data.user.id) { store.set('parentEmail', null); store.set('parentLink', null); store.set('linkOwner', r.data.user.id); }
      return go(home(await getStatus(true)));
    }
    if (from === 'Age' && to === 'Signup') { await sb.auth.signOut(); forgetLocal(); return go('Signup'); }
    if (from === 'Age' && (to === 'KidExplain' || to === 'AiConsent')) {
      const age = c.comp.state.age === '18+' ? 18 : Number(c.comp.state.age);
      const young = to === 'KidExplain';
      let parentMail = '';
      if (young) {
        parentMail = (stage.querySelector('#parent-mail').value || '').trim().toLowerCase();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(parentMail)) return toast('Впиши пошту когось із батьків.');
        if (parentMail === store.get('loginEmail')) return toast(ERR.same_email);
      }
      busy(a, true);
      try {
        status = await rpc('set_profile', { p_age: age, p_form: c.comp.state.form }); statusAt = Date.now();
        if (young) {
          // Якщо пошту батьків змінили, старе посилання більше не діє.
          if (status.parent_email !== parentMail || !store.get('parentLink')) store.set('parentLink', null);
          store.set('parentEmail', parentMail);
        }
      } catch (e) { busy(a, false); return toast(errText(e)); }
      busy(a, false);
      return go(home(status) === 'WaitParents' && store.get('parentLink') ? 'WaitParents' : (young ? 'KidExplain' : home(status)));
    }
    if (from === 'KidExplain' && to === 'WaitParents') {
      busy(a, true);
      try { await newParentLink(); } catch (e) { busy(a, false); return toast(errText(e)); }
      busy(a, false);
      return go('WaitParents');
    }
    if (from === 'WaitParents' && to === 'ParentEmail') {
      let link = store.get('parentLink');
      try { if (!link || status.consent !== 'waiting_parent') link = await newParentLink(); } catch (e) { return toast(errText(e)); }
      const msg = 'Привіт! Я реєструюся в онвоношо, застосунку для підготовки до контрольних. Мені потрібна твоя згода. Відкрий посилання, там усе пояснено (діє 7 днів):';
      if (/месенджер/i.test(text) || /Надіслати в/i.test(text)) {
        if (navigator.share) { try { await navigator.share({ title: 'Потрібна твоя згода для онвоношо', text: msg, url: link }); } catch (e) {} return; }
        try { await navigator.clipboard.writeText(msg + ' ' + link); toast('Посилання скопійовано. Встав його в месенджер батькам.'); } catch (e) { toast(link); }
        return;
      }
      const mail = (status && status.parent_email) || store.get('parentEmail') || '';
      location.href = 'mailto:' + encodeURIComponent(mail) + '?subject=' + encodeURIComponent('Потрібна твоя згода для онвоношо') +
        '&body=' + encodeURIComponent(msg + '\n\n' + link);
      return;
    }
    if (from === 'AiConsent' && to === 'Main') {
      busy(a, true);
      try { status = await rpc('give_self_ai_consent'); statusAt = Date.now(); } catch (e) { busy(a, false); return toast(errText(e)); }
      return go('Main');
    }
    if (from === 'AiConsent' && to === 'Welcome') { await sb.auth.signOut(); forgetLocal(); return go('Welcome'); }
    if (/Політика приватності/.test(text)) return toast('Політика приватності з’явиться перед відкритим тестом.');
    return go(a.getAttribute('href').slice(1));
  }

  async function newParentLink() {
    const mail = store.get('parentEmail') || (status && status.parent_email);
    if (!mail) { go('Age'); throw new Error('no_parent_email'); }
    const token = await rpc('request_parent_consent', { p_parent_email: mail });
    const link = parentLink(token);
    store.set('parentLink', link);
    status = await rpc('my_status'); statusAt = Date.now();
    return link;
  }

  let pollTimer = null;
  function appDraw(id, props, st, comp) {
    clearInterval(pollTimer);
    EXT.forEach(function (x) { if (x.draw) { try { x.draw(id, props, comp); } catch (e) { console.error(e); } } });
    if (id === 'CodeEntry') {
      const slot = stage.querySelector('[data-slot="email"]');
      if (slot) slot.textContent = store.get('loginEmail') || '';
    }
    if (id === 'Age' && status) {
      const f = stage.querySelector('#parent-mail');
      if (f && !f.value) f.value = store.get('parentEmail') || status.parent_email || '';
    }
    if (id === 'WaitParents') {
      const st = status || {};
      const mail = st.parent_email || store.get('parentEmail') || '';
      const h1 = stage.querySelector('h1'), p = h1 && h1.nextElementSibling;
      const links = Array.from(stage.querySelectorAll('a'));
      const msgr = links.find(function (l) { return /месенджері/.test(l.textContent); });
      const letter = links.find(function (l) { return /Надіслати лист/.test(l.textContent); });
      if (st.consent === 'declined') {
        h1.textContent = 'Батьки не погодилися';
        p.textContent = 'Фото нікуди не підуть. Якщо батьки передумають, надішли їм нове посилання.';
      } else if (st.consent === 'expired') {
        h1.textContent = 'Посилання застаріло';
        p.textContent = 'Воно діяло 7 днів. Надішли батькам нове.';
      } else if (!SERVER_SENDS_PARENT_EMAIL && p) {
        p.innerHTML = 'Надішли батькам посилання на <b style="color: #15171C; font-weight: 600"></b> або в месенджер. Щойно вони погодяться, тут з\'явиться «Почнімо».';
        p.querySelector('b').textContent = mail;
      }
      if (!SERVER_SENDS_PARENT_EMAIL) {
        if (msgr) msgr.lastChild.textContent = ' Надіслати в месенджер';
        if (letter) letter.textContent = 'Надіслати лист батькам';
      }
      pollTimer = setInterval(async function () {
        if (cur().id !== 'WaitParents' || document.hidden) return;
        try { const s = await getStatus(true); if (s && s.consent === 'active') go('ChildAgreed'); } catch (e) {}
      }, 8000);
    }
    const gear = stage.querySelector('button[aria-label="Налаштування"]');
    if (gear) gear.addEventListener('click', settings);
  }

  function settings() {
    const btn = 'display: flex; align-items: center; justify-content: center; height: 52px; border-radius: 999px; font: 600 17px Onest, system-ui, sans-serif; border: 1.5px solid #8A8D95; background: #FFFFFF; color: #15171C; width: 100%; cursor: pointer';
    const el = overlay(
      '<div style="position: absolute; inset: 0; background: rgba(21,23,28,.4)"></div>' +
      '<div role="dialog" aria-label="Налаштування" style="position: absolute; left: 0; right: 0; bottom: 0; background: #F6F5F1; border-radius: 28px 28px 0 0; padding: 24px 16px 32px; display: flex; flex-direction: column; gap: 12px">' +
      '<div style="font-size: 22px; font-weight: 700; margin-bottom: 4px">Налаштування</div>' +
      '<div data-s="mail" style="font-size: 15px; color: #5A5D66; margin-bottom: 8px"></div>' +
      '<button data-s="out" style="' + btn + '">Вийти з акаунта</button>' +
      '<button data-s="revoke" style="' + btn + '">Відкликати згоду на ШІ</button>' +
      '<button data-s="del" style="' + btn + '; color: #B42318; border-color: #B42318">Видалити акаунт</button>' +
      '<button data-s="close" style="' + btn + '; border: none; background: transparent">Закрити</button></div>');
    const q = function (k) { return el.querySelector('[data-s="' + k + '"]'); };
    sb.auth.getUser().then(function (r) { if (r.data.user) q('mail').textContent = 'Акаунт: ' + r.data.user.email; });
    q('close').onclick = function () { el.remove(); };
    q('out').onclick = async function () { await sb.auth.signOut(); forgetLocal(); el.remove(); go('Welcome'); };
    q('revoke').onclick = async function () {
      if (q('revoke').dataset.sure !== '1') { q('revoke').dataset.sure = '1'; q('revoke').textContent = 'Точно? Розбори не створюватимуться'; return; }
      try { status = await rpc('revoke_my_ai_consent'); statusAt = Date.now(); store.set('parentLink', null); el.remove(); go(home(status)); } catch (e) { toast(errText(e)); }
    };
    q('del').onclick = async function () {
      if (q('del').dataset.sure !== '1') { q('del').dataset.sure = '1'; q('del').textContent = 'Так, видалити назавжди'; return; }
      try {
        if (window.TYAMA_BACKEND.beforeDelete) await window.TYAMA_BACKEND.beforeDelete();
        await rpc('delete_my_account');
        await sb.auth.signOut({ scope: 'local' }); forgetLocal();
        el.remove(); go('Welcome'); toast('Акаунт і всі дані видалено.');
      } catch (e) { toast(errText(e)); }
    };
  }

  // ---------- сторінка для батьків (zgoda.html) ----------
  let token = null, req = null;
  if (MODE === 'parent') {
    const m = /[#&]t=([0-9a-f]{64})/.exec(location.hash);
    if (m) { try { sessionStorage.setItem('tyama.parentToken', m[1]); } catch (e) {} history.replaceState(null, '', location.pathname); }
    try { token = sessionStorage.getItem('tyama.parentToken'); } catch (e) {}
  }
  function parentScreen(r) {
    if (!r || r.state === 'invalid' || r.state === 'expired') return 'ParentExpired';
    if (r.state === 'open') return 'AiConsent?who=' + encodeURIComponent('Батьки');
    return 'ParentDone?result=' + encodeURIComponent(r.state === 'agreed' ? 'Погодились' : 'Відмовились');
  }
  async function parentGuard(id, params) {
    if (!token) return id === 'ParentExpired' ? null : 'ParentExpired';
    if (!req) { try { req = await rpc('get_parent_request', { p_token: token }); } catch (e) { return null; } }
    const want = parentScreen(req);
    const now = id + (params.who ? '?who=' + encodeURIComponent(params.who) : params.result ? '?result=' + encodeURIComponent(params.result) : '');
    return now === want ? null : want;
  }
  async function parentClick(from, to, text, a) {
    if (from === 'AiConsent' && to === 'ParentDone') {
      busy(a, true);
      try { req = await rpc('decide_parent_request', { p_token: token, p_agree: text === 'Погоджуюсь' }); } catch (e) { busy(a, false); return toast(errText(e)); }
      return go(parentScreen(req));
    }
    if (from === 'ParentDone' && /відкликати згоду/i.test(text)) {
      if (a.dataset.sure !== '1') { a.dataset.sure = '1'; a.textContent = 'Так, відкликати згоду'; return; }
      try { req = await rpc('revoke_parent_consent', { p_token: token }); } catch (e) { return toast(errText(e)); }
      return go(parentScreen(req));
    }
    if (/^Як працює/.test(text)) return toast('Сторінка для батьків ще в роботі. Питання — на hello@tyama.study.');
    if (/Політика приватності/.test(text)) return toast('Політика приватності з’явиться перед відкритим тестом.');
  }
  function parentDraw(id) {
    // У справжньому браузері намальований рядок адреси зайвий.
    stage.querySelectorAll('[aria-label="Адреса сторінки в браузері"]').forEach(function (e) { e.style.display = 'none'; });
    if (id === 'ParentDone' && req) {
      const h1 = stage.querySelector('h1'), p = h1 && h1.nextElementSibling;
      if (req.state === 'revoked' && h1) { h1.textContent = 'Згоду відкликано'; p.textContent = 'Матеріали дитини більше не надсилатимуться в ШІ. Передумаєш — попроси дитину надіслати нове посилання.'; }
      if (req.state === 'agreed' && p) p.textContent = 'Дитина побачить це в онвоношо за кілька секунд. Цю сторінку можна закрити.';
      stage.querySelectorAll('p').forEach(function (el) {
        if (/копія згоди/.test(el.textContent)) el.textContent = 'Відкликати згоду можна будь-коли за цим самим посиланням.';
      });
    }
    if (id === 'ParentExpired') {
      stage.querySelectorAll('p').forEach(function (el) {
        if (/Надіслати лист ще раз/.test(el.textContent)) el.textContent = 'Попроси дитину відкрити онвоношо й надіслати тобі нове посилання.';
      });
    }
  }

  // ---------- підключення до рушія ----------
  stage.addEventListener('click', function (e) {
    const a = e.target.closest && e.target.closest('a[href^="#"]');
    if (!a || !stage.contains(a)) return;
    e.preventDefault(); e.stopPropagation();
    const href = a.getAttribute('href').slice(1);
    const to = decodeURIComponent(href.split('?')[0]);
    const text = a.textContent.replace(/\s+/g, ' ').trim();
    const from = cur().id;
    const fn = MODE === 'parent' ? parentClick : appClick;
    Promise.resolve(fn(from, to, text, a)).catch(function (err) { busy(a, false); toast(errText(err)); });
  }, true);

  window.TYAMA_BACKEND = { sb: sb, rpc: rpc, toast: toast, busy: busy, go: go, cur: cur, stage: stage, overlay: overlay,
    errText: errText, ERR: ERR, extend: function (x) { EXT.push(x); }, beforeDelete: null };

  window.TYAMA_HOOKS = {
    guard: MODE === 'parent' ? parentGuard : appGuard,
    onDraw: MODE === 'parent' ? parentDraw : appDraw
  };

  if (MODE === 'app') {
    sb.auth.onAuthStateChange(function (ev) {
      if (ev === 'SIGNED_IN') status = null;
      if (ev === 'SIGNED_OUT') status = null;
    });
    // Посилання з листа (якщо відкрили в браузері, а не кодом) — після входу ведемо куди треба.
    // Повернулися в застосунок — перевіряємо, чи не змінилася згода (наприклад, батьки її відкликали).
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) return;
      getStatus(true).then(function (s) {
        const c = cur(); if (!c.id) return;
        appGuard(c.id, c.props || {}).then(function (to) { if (to) location.replace('#' + to); });
      }, function () {});
    });
    if (/access_token|code=/.test(location.href)) setTimeout(function () { getStatus(true).then(function (s) { go(home(s)); }); }, 300);
  }
})();
