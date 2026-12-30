// Мінірушій для екранів полотна: {{вирази}}, <sc-for>, <sc-if>, onClick, переходи між екранами.
(function () {
  'use strict';

  class DCLogic {
    constructor(props) { this.props = props || {}; this.state = {}; }
    setState(patch) {
      Object.assign(this.state, typeof patch === 'function' ? patch(this.state) : patch);
      if (this._rerender) this._rerender();
    }
    renderVals() { return {}; }
  }

  // Шар даних (backend.js) підключається сюди: guard перед показом екрана, onDraw після малювання.
  const HOOKS = window.TYAMA_HOOKS || {};
  window.TYAMA_APP = { current: function () { return { id: currentId, props: currentProps, comp: currentComp }; } };
  let currentComp = null;

  const byId = {};
  SCREENS.forEach(function (s) {
    s.Component = s.make(DCLogic);
    const tpl = document.createElement('template');
    tpl.innerHTML = s.template;
    s.tpl = tpl.content;
    byId[s.id] = s;
  });

  const EXPR = /\{\{\s*([^}]*?)\s*\}\}/g;
  const ONLY = /^\{\{\s*([^}]*?)\s*\}\}$/;

  function lookup(path, scope) {
    if (path === 'true') return true;
    if (path === 'false') return false;
    if (path === 'null') return null;
    let v = scope;
    for (const part of path.split('.')) {
      if (v == null) return undefined;
      v = v[part];
    }
    return v;
  }

  function interp(str, scope) {
    return str.replace(EXPR, function (_, p) {
      const v = lookup(p, scope);
      return v == null ? '' : String(v);
    });
  }

  function screenFromHref(href) {
    const m = /(?:^|\/)(?:V2-)?([A-Za-z]+)\.dc\.html$/.exec(href || '');
    return m && byId[m[1]] ? m[1] : null;
  }

  function build(node, scope, parent) {
    if (node.nodeType === Node.TEXT_NODE) {
      parent.appendChild(document.createTextNode(node.nodeValue.indexOf('{{') === -1 ? node.nodeValue : interp(node.nodeValue, scope)));
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const tag = node.localName;
    if (tag === 'sc-for') {
      const m = ONLY.exec(node.getAttribute('list') || '');
      const list = m ? lookup(m[1], scope) : [];
      const as = node.getAttribute('as') || 'item';
      (list || []).forEach(function (item, i) {
        const s = Object.create(scope);
        s[as] = item;
        s.$index = i;
        node.childNodes.forEach(function (ch) { build(ch, s, parent); });
      });
      return;
    }
    if (tag === 'sc-if') {
      const m = ONLY.exec(node.getAttribute('value') || '');
      if (m && lookup(m[1], scope)) node.childNodes.forEach(function (ch) { build(ch, scope, parent); });
      return;
    }
    const el = node.cloneNode(false);
    for (const attr of Array.from(node.attributes)) {
      const name = attr.name;
      if (name.indexOf('hint-') === 0) { el.removeAttribute(name); continue; }
      if (attr.value.indexOf('{{') === -1) continue;
      if (name.indexOf('on') === 0) {
        el.removeAttribute(name);
        const m = ONLY.exec(attr.value);
        const fn = m && lookup(m[1], scope);
        if (typeof fn === 'function') el.addEventListener(name.slice(2).toLowerCase(), function (e) { e.preventDefault(); fn(e); });
        continue;
      }
      el.setAttribute(name, interp(attr.value, scope));
    }
    if (tag === 'a') {
      const target = screenFromHref(el.getAttribute('href'));
      if (target) el.setAttribute('href', '#' + target + linkParams(target, node.textContent));
    }
    if (tag === 'button' && !el.hasAttribute('type')) el.setAttribute('type', 'button');
    node.childNodes.forEach(function (ch) { build(ch, scope, el); });
    parent.appendChild(el);
  }

  // Варіанти екранів (props полотна) і які з них відкриваються з якої кнопки.
  const VARIANT_PROPS = { AiConsent: 'who', ParentDone: 'result', NewRequest: 'from' };
  const VARIANT_LABELS = {
    'AiConsent?who=Батьки': '0г. Згода на ШІ: батьки',
    'AiConsent?who=Сам(а), від порогу віку': '0г. Згода на ШІ: сам(а), від порогу віку',
    'ParentDone?result=Погодились': 'Б2. Батьки погодились',
    'ParentDone?result=Відмовились': 'Б2. Батьки відмовились',
    'NewRequest?from=Лише матеріали': '4. Що розбираємо: після матеріалів',
    'NewRequest?from=Повідомлення і матеріали': '4. Що розбираємо: після повідомлення'
  };
  let currentId = null, currentProps = {}, fromMessage = false;
  function linkParams(target, text) {
    text = (text || '').trim();
    if (target === 'NewRequest' && fromMessage) return '?from=' + encodeURIComponent('Повідомлення і матеріали');
    if (currentId === 'Age' && target === 'AiConsent') return '?who=' + encodeURIComponent('Сам(а), від порогу віку');
    if (currentId === 'AiConsent' && target === 'ParentDone' && text === 'Не погоджуюсь') return '?result=' + encodeURIComponent('Відмовились');
    return '';
  }
  function defaults(s) {
    const out = {};
    Object.keys(s.props || {}).forEach(function (k) { if ('default' in s.props[k]) out[k] = s.props[k].default; });
    return out;
  }

  const stage = document.getElementById('screen');
  const phone = document.getElementById('phone');
  const APP = document.body.dataset.mode !== 'screens';
  const list = document.getElementById('screen-list') || document.createElement('ol');
  const titleEl = document.getElementById('screen-title') || document.createElement('div');

  function show(id, params) {
    const s = byId[id] || SCREENS[0];
    const props = Object.assign(defaults(s), params || {});
    if (s.id === 'Ask') fromMessage = true;
    if (s.id === 'Main' || s.id === 'Home' || s.id === 'ChildAgreed') fromMessage = false;
    currentId = s.id; currentProps = props;
    const comp = new s.Component(props);
    currentComp = comp;
    let drawn = false;
    function draw() {
      // Під час перемальовування зберігаємо те, що дитина вже ввела в поля.
      const prev = drawn ? Array.from(stage.querySelectorAll('input:not([type=checkbox]):not([type=radio]), textarea')).map(function (f) { return f.value; }) : null;
      const frag = document.createDocumentFragment();
      const scope = comp.renderVals() || {};
      s.tpl.childNodes.forEach(function (ch) { build(ch, scope, frag); });
      const SCROLLERS = '[style*="overflow-y: auto"], [style*="overflow: auto"]';
      const top = stage.scrollTop;
      const inner = Array.from(stage.querySelectorAll(SCROLLERS)).map(function (el) { return el.scrollTop; });
      stage.replaceChildren(frag);
      if (prev) {
        const fields = stage.querySelectorAll('input:not([type=checkbox]):not([type=radio]), textarea');
        if (fields.length === prev.length) fields.forEach(function (f, i) { f.value = prev[i]; });
        stage.scrollTop = top;
        const scrollers = stage.querySelectorAll(SCROLLERS);
        if (scrollers.length === inner.length) scrollers.forEach(function (el, i) { el.scrollTop = inner[i]; });
      }
      drawn = true;
      if (HOOKS.onDraw) HOOKS.onDraw(s.id, props, stage, comp);
    }
    comp._rerender = draw;
    draw();
    stage.scrollTop = 0;
    const vp = VARIANT_PROPS[s.id];
    const key = s.id + (vp ? '?' + vp + '=' + props[vp] : '');
    const label = VARIANT_LABELS[key] || s.title;
    titleEl.textContent = label;
    const cl = document.getElementById('comment-link');
    if (cl) {
      const url = location.origin + location.pathname + '#' + key;
      cl.href = 'https://github.com/designby-lyana/tyama_app/issues/new?title=' + encodeURIComponent('Екран «' + label + '»: ') +
        '&body=' + encodeURIComponent('Екран: ' + label + '\nПосилання: ' + url + '\n\nКоментар:\n');
    }
    document.title = APP ? 'онвоношо' : label + ' — онвоношо, прототип v2';
    list.querySelectorAll('a').forEach(function (a) {
      if (a.dataset.key === key) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
  }

  SCREENS.forEach(function (s) {
    const vp = VARIANT_PROPS[s.id];
    const opts = vp ? s.props[vp].options : [null];
    opts.forEach(function (o) {
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = '#' + s.id + (o ? '?' + vp + '=' + encodeURIComponent(o) : '');
      a.dataset.key = s.id + (o ? '?' + vp + '=' + o : '');
      a.textContent = VARIANT_LABELS[a.dataset.key] || s.title;
      li.appendChild(a);
      list.appendChild(li);
    });
  });

  function fit() {
    const wide = window.innerWidth > 900;
    const pad = wide ? 48 : 0;
    const side = wide && !APP ? 360 : 0;
    const k = Math.min((window.innerWidth - side - pad) / 390, (window.innerHeight - pad) / 844, wide ? 1 : 10);
    phone.style.setProperty('--k', String(Math.max(0.4, k)));
  }

  function route() {
    const h = location.hash.slice(1);
    const q = h.indexOf('?');
    const id = decodeURIComponent(q === -1 ? h : h.slice(0, q)) || SCREENS[0].id;
    const params = {};
    if (q !== -1) new URLSearchParams(h.slice(q + 1)).forEach(function (v, k) { params[k] = v; });
    if (!HOOKS.guard) { show(id, params); return; }
    const seq = ++routeSeq;
    Promise.resolve(HOOKS.guard(id, params)).then(function (to) {
      if (seq !== routeSeq) return;
      if (to && to !== h) location.replace('#' + to); else show(id, params);
    }, function () { if (seq === routeSeq) show(id, params); });
  }
  let routeSeq = 0;
  window.addEventListener('hashchange', route);
  window.addEventListener('resize', fit);
  const toggle = document.getElementById('menu-toggle');
  if (toggle) toggle.addEventListener('click', function () {
    document.body.classList.toggle('menu-open');
  });
  list.addEventListener('click', function () { document.body.classList.remove('menu-open'); });
  fit();
  route();
})();
