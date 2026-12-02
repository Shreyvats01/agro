/*
 * Survey engine: one question per screen, autosave, offline outbox,
 * keyboard shortcuts, review before submit, and Supabase storage.
 */
(function () {
  'use strict';

  const CFG = window.SURVEY_CONFIG || {};
  const S = window.SURVEY;
  const DRAFT_KEY = 'hfws:draft:v1';
  const OUTBOX_KEY = 'hfws:outbox:v1';
  const TABLE = 'survey_responses';
  const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- Small utilities ---------- */
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const store = {
    get(k, f) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : f; } catch (e) { return f; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage full or blocked */ } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } }
  };
  function h(tag, attrs, children) {
    const el = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'html') el.innerHTML = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    (Array.isArray(children) ? children : children ? [children] : []).forEach(c => {
      if (c == null || c === false) return;
      el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return el;
  }
  const icon = {
    tick: '<svg class="tick" viewBox="0 0 18 18" aria-hidden="true"><path d="M3.5 9.5l3.5 3.5 7.5-8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    alert: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 4.5v4.5M8 11v.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
    check: '<svg viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="8" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M5.5 9.3l2.3 2.3 4.7-5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  };
  function uuid() {
    if (crypto.randomUUID) return crypto.randomUUID();
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
    const x = Array.from(b, n => n.toString(16).padStart(2, '0')).join('');
    return x.slice(0, 8) + '-' + x.slice(8, 12) + '-' + x.slice(12, 16) + '-' + x.slice(16, 20) + '-' + x.slice(20);
  }
  function refCode() {
    const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const b = crypto.getRandomValues(new Uint8Array(6));
    return 'HF-' + Array.from(b, n => abc[n % abc.length]).join('');
  }
  const clean = (s, max) => (s == null ? null : String(s).trim().slice(0, max || 200) || null);

  /* ---------- Config text on the page ---------- */
  const P = CFG.project || {};
  $$('[data-config]').forEach(el => { const v = P[el.dataset.config]; if (v) el.textContent = v; });
  if (P.title) document.title = P.title;
  if (P.contactEmail) { const a = $('[data-config-email]'); if (a) { a.href = 'mailto:' + P.contactEmail; a.textContent = P.contactEmail; a.hidden = false; } }

  const configured = !!(CFG.supabaseUrl && CFG.supabaseAnonKey &&
    !/YOUR-PROJECT|YOUR-ANON/.test(CFG.supabaseUrl + CFG.supabaseAnonKey));

  /* ---------- Elements ---------- */
  const el = {
    survey: $('#survey'),
    stage: $('[data-stage]'),
    nav: $('[data-nav]'),
    back: $('[data-action="back"]'),
    next: $('[data-action="next"]'),
    sectionName: $('[data-section-name]'),
    count: $('[data-count]'),
    ridge: $('[data-ridge]'),
    toast: $('[data-toast]'),
    resume: $('[data-resume]'),
    resumeText: $('[data-resume-text]'),
    start: $('[data-action="start"]')
  };

  /* ---------- State ---------- */
  let state = null;
  let advanceTimer = null;
  let submitting = false;

  function newState(carry) {
    return {
      v: 1, id: uuid(), ref: refCode(),
      answers: Object.assign({}, carry || {}),
      current: S.questions[0].id,
      startedAt: Date.now(),
      returnToReview: false,
      hp: ''
    };
  }
  function saveDraft() { if (state && state.current !== 'done') store.set(DRAFT_KEY, state); }

  /* Visible steps: questions whose conditions pass, then the review screen. */
  function steps() {
    return S.questions.filter(q => S.isVisible(q, state.answers)).map(q => q.id).concat(['review']);
  }
  function currentIndex() {
    const list = steps();
    let i = list.indexOf(state.current);
    if (i === -1) {
      // Current question was hidden by a changed answer: move to the next visible one.
      const order = S.questions.map(q => q.id);
      const pos = order.indexOf(state.current);
      i = list.findIndex(id => id === 'review' || order.indexOf(id) > pos);
      state.current = list[i];
    }
    return i;
  }
  const questionCount = () => steps().filter(id => id !== 'review' && S.byId[id].type !== 'consent').length;

  /* ---------- Ridge progress ---------- */
  const ridgePts = (function () {
    const pts = [];
    for (let x = 0; x <= 1000; x += 10) {
      const t = x / 1000;
      let y = 29 - 22 * Math.pow(t, 0.85) + 2.6 * Math.sin(x / 41) + 1.8 * Math.sin(x / 17 + 1.3) + 1.2 * Math.sin(x / 7.3);
      pts.push([x, Math.max(3, Math.min(31, y))]);
    }
    return pts;
  })();
  (function drawRidge() {
    const d = 'M' + ridgePts.map(p => p[0] + ' ' + p[1].toFixed(2)).join(' L');
    $$('path', el.ridge).forEach(p => p.setAttribute('d', d));
    const wrap = el.ridge.parentElement;
    wrap.style.position = 'relative';
    const marker = h('span', { class: 'ridge-marker' });
    wrap.appendChild(marker);
    el.marker = marker;
  })();
  function setProgress(p) {
    p = Math.max(0, Math.min(1, p));
    $('.clip-rect', el.ridge).setAttribute('width', (p * 1000).toFixed(1));
    const x = p * 1000;
    const i = Math.min(ridgePts.length - 2, Math.floor(x / 10));
    const f = (x - ridgePts[i][0]) / 10;
    const y = ridgePts[i][1] + (ridgePts[i + 1][1] - ridgePts[i][1]) * f;
    el.marker.style.left = 'calc(var(--gutter) + (100% - 2 * var(--gutter)) * ' + p.toFixed(4) + ')';
    el.marker.style.top = y.toFixed(1) + 'px';
  }

  /* ---------- Open / close ---------- */
  function openSurvey(fresh) {
    const draft = store.get(DRAFT_KEY, null);
    if (!fresh && draft && draft.v === 1) state = draft;
    else state = newState(carryFromUrl());
    el.survey.hidden = false;
    document.body.style.overflow = 'hidden';
    render('forward');
  }
  function closeSurvey() {
    clearTimeout(advanceTimer);
    saveDraft();
    el.survey.hidden = true;
    document.body.style.overflow = '';
    updateResume();
    el.start.focus();
  }
  function carryFromUrl() {
    const qs = new URLSearchParams(location.search);
    const by = clean(qs.get('by'), 120);
    const carry = {};
    if (by) { carry.filled_by = 'interviewer'; carry.interviewer_name = by; }
    const village = clean(qs.get('village'), 120), district = clean(qs.get('district'), 120), st = clean(qs.get('state'), 120);
    if (village || district || st) carry.place = { village: village || '', district: district || '', state: st || '' };
    return carry;
  }
  function updateResume() {
    const d = store.get(DRAFT_KEY, null);
    if (d && d.v === 1 && d.answers && d.answers.consent) {
      state = d;
      const answered = steps().filter(id => id !== 'review' && S.byId[id].type !== 'consent' && S.formatAnswer(S.byId[id], d.answers)).length;
      el.resumeText.textContent = 'Saved on this device: ' + answered + ' of ' + questionCount() + ' questions answered.';
      el.resume.hidden = false;
      el.start.textContent = 'Continue the survey';
    } else {
      el.resume.hidden = true;
      el.start.textContent = 'Start the survey';
    }
  }

  /* ---------- Rendering ---------- */
  function render(dir) {
    clearTimeout(advanceTimer);
    const list = steps();
    const i = currentIndex();
    const id = list[i];
    const qTotal = questionCount();

    el.stage.innerHTML = '';
    let node;
    if (id === 'review') node = renderReview();
    else node = renderQuestion(S.byId[id]);
    node.classList.add('q');
    if (!reduceMotion) { node.classList.add('enter'); if (dir === 'back') node.classList.add('back'); }
    el.stage.appendChild(node);
    el.stage.scrollTop = 0;

    // Top bar
    if (id === 'review') {
      el.sectionName.textContent = 'Review';
      el.count.textContent = 'All ' + qTotal + ' questions';
      setProgress(0.97);
    } else {
      const q = S.byId[id];
      el.sectionName.textContent = (S.sections.find(s => s.id === q.section) || {}).title || '';
      const n = list.slice(0, i + 1).filter(x => S.byId[x] && S.byId[x].type !== 'consent').length;
      el.count.textContent = q.type === 'consent' ? '' : n + ' of ' + qTotal;
      setProgress(i / (list.length - 1) * 0.97);
    }

    // Nav
    $('[data-action="exit"] span').textContent = 'Save and exit';
    el.nav.hidden = false;
    el.back.hidden = i === 0;
    el.next.disabled = false;
    if (id === 'review') el.next.textContent = 'Submit response';
    else if (S.byId[id].type === 'consent') el.next.textContent = S.byId[id].agree;
    else if (state.returnToReview) el.next.textContent = 'Back to review';
    else el.next.textContent = S.byId[id].optional && !S.formatAnswer(S.byId[id], state.answers) ? 'Skip' : 'Continue';

    focusFirst(node);
    saveDraft();
  }

  function focusFirst(node) {
    const field = $('input.input:not([type=hidden]), textarea', node);
    const isTouch = window.matchMedia('(hover: none)').matches;
    if (field && !isTouch) field.focus({ preventScroll: true });
    else { const t = $('.q-title', node); if (t) t.focus({ preventScroll: true }); }
  }

  function header(q) {
    const title = S.titleFor(q, state.answers);
    return [
      h('h2', { class: 'q-title', id: 'q-title', tabindex: '-1' }, [title, q.optional ? h('span', { class: 'q-optional', text: ' (optional)' }) : null]),
      q.help ? h('p', { class: 'q-help', id: 'q-help', text: q.help }) : null
    ];
  }

  function renderQuestion(q) {
    const wrap = h('div', { 'data-q': q.id });
    if (q.type === 'consent') return renderConsent(q, wrap);
    header(q).forEach(n => n && wrap.appendChild(n));
    const body = h('div', { class: 'q-body' });
    wrap.appendChild(body);
    ({ single: renderChoice, multi: renderChoice, text: renderText, textarea: renderTextarea, scale: renderScale, place: renderPlace, gps: renderGps })[q.type](q, body);
    wrap.appendChild(h('div', { class: 'q-error', role: 'alert', hidden: true, 'data-error': '' }));
    return wrap;
  }

  function renderConsent(q, wrap) {
    wrap.appendChild(h('h2', { class: 'q-title', tabindex: '-1', text: q.title }));
    const body = h('div', { class: 'q-body prose' });
    q.body.forEach(p => body.appendChild(h('p', { text: p })));
    const ul = h('ul', { class: 'consent-points' });
    ['Takes about 8 minutes', 'Progress is saved on this device as you go', 'You can go back and change any answer before submitting'].forEach(t => {
      ul.appendChild(h('li', { html: icon.check }, [h('span', { text: t })]));
    });
    body.appendChild(ul);
    // Honeypot: real people never see or fill this field.
    const hp = h('div', { class: 'hp', 'aria-hidden': 'true' }, [
      h('label', { for: 'hp-website', text: 'Website' }),
      h('input', { id: 'hp-website', type: 'text', tabindex: '-1', autocomplete: 'off', value: state.hp || '', oninput: e => { state.hp = e.target.value; } })
    ]);
    body.appendChild(hp);
    wrap.appendChild(body);
    return wrap;
  }

  function renderChoice(q, body) {
    const multi = q.type === 'multi';
    const opts = S.optionsFor(q, state.answers);
    const group = h('div', {
      class: 'options' + (opts.length > 7 ? ' two-col' : ''),
      role: multi ? 'group' : 'radiogroup',
      'aria-labelledby': 'q-title',
      'aria-describedby': q.help ? 'q-help' : null
    });
    opts.forEach(([value, label], idx) => {
      const btn = h('button', {
        type: 'button', class: 'opt',
        role: multi ? 'checkbox' : 'radio',
        'data-value': value,
        'data-key': LETTERS[idx],
        onclick: () => choose(q, value, btn)
      }, [h('span', { class: 'key', text: LETTERS[idx], 'aria-hidden': 'true' }), h('span', { class: 'label', text: label })]);
      btn.insertAdjacentHTML('beforeend', icon.tick);
      group.appendChild(btn);
    });
    body.appendChild(group);

    if (q.other && !q.optionsFrom) {
      const otherField = h('div', { class: 'field other-input', hidden: true, 'data-other': '' }, [
        h('label', { for: 'other-' + q.id, class: 'visually-hidden', text: 'Describe other' }),
        h('input', {
          id: 'other-' + q.id, class: 'input', type: 'text', maxlength: '120', placeholder: 'Please describe',
          value: state.answers[q.id + '_other'] || '',
          oninput: e => { state.answers[q.id + '_other'] = e.target.value; hideError(); saveDraft(); }
        })
      ]);
      body.appendChild(otherField);
    }
    if (multi && q.max) body.appendChild(h('p', { class: 'limit-note', 'data-limit': '', 'aria-live': 'polite' }));
    syncChoice(q);
  }

  function syncChoice(q) {
    const multi = q.type === 'multi';
    const val = state.answers[q.id];
    const sel = multi ? (Array.isArray(val) ? val : []) : (val ? [val] : []);
    const atMax = multi && q.max && sel.length >= q.max;
    $$('.opt', el.stage).forEach(b => {
      const on = sel.includes(b.dataset.value);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
      const dis = atMax && !on;
      b.setAttribute('aria-disabled', dis ? 'true' : 'false');
    });
    // Roving tabindex for radio groups
    if (!multi) {
      const buttons = $$('.opt', el.stage);
      const active = buttons.find(b => b.getAttribute('aria-checked') === 'true') || buttons[0];
      buttons.forEach(b => b.tabIndex = b === active ? 0 : -1);
    }
    const other = $('[data-other]', el.stage);
    if (other) other.hidden = !sel.includes('other');
    const lim = $('[data-limit]', el.stage);
    if (lim) lim.textContent = sel.length + ' of ' + q.max + ' chosen' + (atMax ? '. Unselect one to change your choice.' : '');
    updateNextLabel(q);
  }

  function updateNextLabel(q) {
    if (!q || state.returnToReview || q.type === 'consent') return;
    el.next.textContent = q.optional && !S.formatAnswer(q, state.answers) ? 'Skip' : 'Continue';
  }

  function choose(q, value, btn) {
    hideError();
    if (q.type === 'multi') {
      let sel = Array.isArray(state.answers[q.id]) ? state.answers[q.id].slice() : [];
      if (sel.includes(value)) sel = sel.filter(v => v !== value);
      else {
        if (q.max && sel.length >= q.max) { btn.classList.remove('flash'); void btn.offsetWidth; btn.classList.add('flash'); return; }
        if (q.exclusive && value === q.exclusive) sel = [value];
        else sel = sel.filter(v => v !== q.exclusive).concat([value]);
      }
      state.answers[q.id] = sel;
      syncChoice(q);
      if (value === 'other' && sel.includes('other')) focusOther();
      saveDraft();
    } else {
      state.answers[q.id] = value;
      syncChoice(q);
      saveDraft();
      if (value === 'other') { focusOther(); return; }
      // Advance automatically after a short pause so the choice registers visually.
      clearTimeout(advanceTimer);
      advanceTimer = setTimeout(() => next(), reduceMotion ? 120 : 340);
    }
  }
  function focusOther() { const i = $('[data-other] input', el.stage); if (i) setTimeout(() => i.focus(), 30); }

  function renderText(q, body) {
    const id = 'f-' + q.id;
    body.appendChild(h('div', { class: 'field' }, [
      h('label', { for: id, class: 'visually-hidden', text: S.titleFor(q, state.answers) }),
      h('input', {
        id, class: 'input big', type: 'text', maxlength: '120', autocomplete: q.id.includes('name') ? 'name' : 'off',
        placeholder: q.placeholder || '', value: state.answers[q.id] || '',
        'aria-describedby': q.help ? 'q-help' : null,
        oninput: e => { state.answers[q.id] = e.target.value; hideError(); updateNextLabel(q); saveDraft(); }
      })
    ]));
  }

  function renderTextarea(q, body) {
    const id = 'f-' + q.id;
    const count = h('span', { class: 'char-count', 'aria-live': 'polite' });
    const setCount = v => { count.textContent = (v || '').length + ' / 2000'; };
    const ta = h('textarea', {
      id, class: 'textarea', maxlength: '2000', placeholder: q.placeholder || '',
      'aria-describedby': q.help ? 'q-help' : null,
      oninput: e => { state.answers[q.id] = e.target.value; setCount(e.target.value); updateNextLabel(q); saveDraft(); }
    });
    ta.value = state.answers[q.id] || '';
    setCount(ta.value);
    body.appendChild(h('div', { class: 'field' }, [h('label', { for: id, class: 'visually-hidden', text: S.titleFor(q, state.answers) }), ta, count]));
  }

  function renderScale(q, body) {
    const group = h('div', { class: 'scale', role: 'radiogroup', 'aria-labelledby': 'q-title' });
    for (let n = q.min; n <= q.max; n++) {
      const btn = h('button', {
        type: 'button', class: 'opt', role: 'radio', 'data-value': String(n), 'data-key': String(n),
        'aria-label': n + (n === q.min ? ', ' + q.minLabel : n === q.max ? ', ' + q.maxLabel : ''),
        onclick: () => {
          state.answers[q.id] = n;
          $$('.opt', group).forEach(b => { b.setAttribute('aria-checked', b === btn ? 'true' : 'false'); b.tabIndex = b === btn ? 0 : -1; });
          hideError(); saveDraft();
          clearTimeout(advanceTimer);
          advanceTimer = setTimeout(() => next(), reduceMotion ? 120 : 340);
        }
      }, [String(n)]);
      const on = state.answers[q.id] === n;
      btn.setAttribute('aria-checked', on ? 'true' : 'false');
      group.appendChild(btn);
    }
    const btns = $$('.opt', group);
    const act = btns.find(b => b.getAttribute('aria-checked') === 'true') || btns[0];
    btns.forEach(b => b.tabIndex = b === act ? 0 : -1);
    body.appendChild(group);
    body.appendChild(h('div', { class: 'scale-labels', 'aria-hidden': 'true' }, [h('span', { text: q.min + ' · ' + q.minLabel }), h('span', { text: q.max + ' · ' + q.maxLabel })]));
  }

  function renderPlace(q, body) {
    const v = state.answers.place || { village: '', district: '', state: '' };
    state.answers.place = v;
    const list = h('datalist', { id: 'states-list' });
    (S.states || []).forEach(s => list.appendChild(h('option', { value: s })));
    const mk = (key, label, req, extra) => {
      const id = 'f-place-' + key;
      return h('div', { class: 'field' }, [
        h('label', { for: id }, [label, req ? null : h('span', { class: 'hint', text: ' (optional)' })]),
        h('input', Object.assign({
          id, class: 'input', type: 'text', maxlength: '120', value: v[key] || '', 'data-place': key,
          oninput: e => { v[key] = e.target.value; e.target.removeAttribute('aria-invalid'); hideError(); saveDraft(); }
        }, extra || {}))
      ]);
    };
    body.appendChild(mk('village', 'Village or town', true, { autocomplete: 'address-level3' }));
    body.appendChild(mk('district', 'District', true, { autocomplete: 'address-level2' }));
    body.appendChild(mk('state', 'State', false, { list: 'states-list', autocomplete: 'address-level1' }));
    body.appendChild(list);
  }

  function renderGps(q, body) {
    const card = h('div', { class: 'gps-card' });
    const status = h('div', { class: 'gps-status', 'aria-live': 'polite' }, [h('span', { class: 'dot' }), h('span', { 'data-msg': '' })]);
    const actions = h('div', { class: 'gps-actions' });
    card.appendChild(status); card.appendChild(actions);
    body.appendChild(card);

    const paint = (mode, msg) => {
      status.className = 'gps-status' + (mode === 'ok' ? ' ok' : mode === 'err' ? ' err' : '');
      $('[data-msg]', status).innerHTML = '';
      $('[data-msg]', status).appendChild(msg);
      actions.innerHTML = '';
      if (mode === 'ok') {
        actions.appendChild(h('button', { type: 'button', class: 'btn btn-ghost', text: 'Remove location', onclick: () => { delete state.answers.gps; saveDraft(); idle(); updateNextLabel(q); } }));
      } else if (mode !== 'busy') {
        actions.appendChild(h('button', { type: 'button', class: 'btn btn-primary', text: mode === 'err' ? 'Try again' : 'Use my current location', onclick: locate }));
      }
    };
    const idle = () => paint('idle', document.createTextNode('Location not added.'));
    const showOk = g => paint('ok', h('span', {}, ['Location added: ', h('span', { class: 'gps-coords', text: g.lat.toFixed(5) + ', ' + g.lng.toFixed(5) }), g.acc ? ' (within ' + Math.round(g.acc) + ' m)' : '']));

    function locate() {
      if (!('geolocation' in navigator)) { paint('err', document.createTextNode('This browser cannot share location. You can skip this question.')); return; }
      if (!window.isSecureContext) { paint('err', document.createTextNode('Location needs a secure (https) page. You can skip this question.')); return; }
      paint('busy', document.createTextNode('Finding your location…'));
      navigator.geolocation.getCurrentPosition(pos => {
        const g = { lat: +pos.coords.latitude.toFixed(6), lng: +pos.coords.longitude.toFixed(6), acc: pos.coords.accuracy ? Math.round(pos.coords.accuracy) : null };
        if (pos.coords.altitude != null) g.alt = Math.round(pos.coords.altitude);
        state.answers.gps = g; saveDraft(); showOk(g); updateNextLabel(q);
      }, err => {
        const msg = err.code === 1 ? 'Location permission was blocked. Allow it in your browser settings, or skip this question.'
          : err.code === 3 ? 'Finding your location took too long. Move to an open area and try again, or skip.'
          : 'Your location could not be found. Try again, or skip this question.';
        paint('err', document.createTextNode(msg));
      }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 });
    }
    if (state.answers.gps) showOk(state.answers.gps); else idle();
  }

  function renderReview() {
    const wrap = h('div', { 'data-q': 'review' });
    wrap.appendChild(h('h2', { class: 'q-title', tabindex: '-1', text: 'Check your answers' }));
    wrap.appendChild(h('p', { class: 'q-help', text: 'Change anything that isn’t right, then submit. You can’t edit a response after it is sent.' }));
    const box = h('div', { class: 'review' });
    S.sections.forEach(sec => {
      const qs = S.questions.filter(q => q.section === sec.id && q.type !== 'consent' && S.isVisible(q, state.answers));
      if (!qs.length) return;
      const dl = h('dl');
      qs.forEach(q => {
        const ans = S.formatAnswer(q, state.answers);
        dl.appendChild(h('div', { class: 'review-row' }, [
          h('dt', { text: S.titleFor(q, state.answers) }),
          h('dd', { class: ans ? '' : 'empty', text: ans || 'Skipped' }),
          h('button', { type: 'button', class: 'change', 'aria-label': 'Change answer: ' + S.titleFor(q, state.answers), text: 'Change', onclick: () => { state.returnToReview = true; state.current = q.id; render('back'); } })
        ]));
      });
      box.appendChild(h('section', { class: 'review-section' }, [h('h3', { text: sec.title }), dl]));
    });
    wrap.appendChild(box);
    wrap.appendChild(h('div', { 'data-submit-msg': '' }));
    return wrap;
  }

  function renderDone(result) {
    const queued = result === 'queued';
    const interviewer = state.answers.filled_by === 'interviewer';
    const wrap = h('div', { class: 'q' + (reduceMotion ? '' : ' enter') });
    wrap.insertAdjacentHTML('beforeend', '<svg class="done-mark" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="30"/><path d="M20 33l8 8 16-17"/></svg>');
    wrap.appendChild(h('h2', { class: 'q-title', tabindex: '-1', text: queued ? 'Saved on this device' : 'Thank you. Your response is saved.' }));
    wrap.appendChild(h('p', { class: 'q-help', text: queued
      ? 'There’s no internet connection right now. Your response will be sent automatically the next time this page is opened online.'
      : 'Your answers help the team understand what is happening on hill farms and what could help.' }));
    wrap.appendChild(h('div', { class: 'ref-box' }, [h('span', { text: 'Reference code' }), h('strong', { text: state.ref })]));
    const actions = h('div', { class: 'done-actions' });
    if (interviewer) {
      actions.appendChild(h('button', { type: 'button', class: 'btn btn-primary', text: 'Record another response', onclick: () => {
        const a = state.answers;
        const carry = { consent: true, filled_by: a.filled_by, interviewer_name: a.interviewer_name, place: a.place ? Object.assign({}, a.place) : undefined, altitude_band: a.altitude_band };
        state = newState(carry);
        state.current = 'respondent_name';
        render('forward');
      } }));
    }
    actions.appendChild(h('button', { type: 'button', class: 'btn ' + (interviewer ? 'btn-ghost' : 'btn-primary'), text: 'Back to home', onclick: () => { state = null; closeSurvey(); } }));
    wrap.appendChild(actions);
    el.stage.innerHTML = '';
    el.stage.appendChild(wrap);
    el.nav.hidden = true;
    $('[data-action="exit"] span').textContent = 'Close';
    el.sectionName.textContent = 'Done';
    el.count.textContent = '';
    setProgress(1);
    $('.q-title', wrap).focus({ preventScroll: true });
  }

  /* ---------- Validation ---------- */
  function showError(msg, focusEl) {
    const box = $('[data-error]', el.stage);
    if (!box) return;
    box.innerHTML = icon.alert;
    box.appendChild(h('span', { text: msg }));
    box.hidden = false;
    if (focusEl) focusEl.focus();
  }
  function hideError() { const b = $('[data-error]', el.stage); if (b) b.hidden = true; }

  function validate(q) {
    const a = state.answers;
    const v = a[q.id];
    const otherMissing = () => (q.other && !q.optionsFrom) && (Array.isArray(v) ? v.includes('other') : v === 'other') && !(a[q.id + '_other'] || '').trim();
    switch (q.type) {
      case 'consent': a.consent = true; return true;
      case 'single':
        if (!v && !q.optional) return showError('Choose one option to continue.'), false;
        if (otherMissing()) return showError('Describe “Other”, or choose a different option.', $('[data-other] input', el.stage)), false;
        return true;
      case 'multi':
        if ((!Array.isArray(v) || !v.length) && !q.optional) return showError('Choose at least one option to continue.'), false;
        if (otherMissing()) return showError('Describe “Other”, or unselect it.', $('[data-other] input', el.stage)), false;
        return true;
      case 'scale':
        if (!v && !q.optional) return showError('Choose a number from ' + q.min + ' to ' + q.max + '.'), false;
        return true;
      case 'text':
        if (!(v || '').trim() && !q.optional) return showError('Type an answer to continue.', $('input.input', el.stage)), false;
        return true;
      case 'place': {
        const p = a.place || {};
        for (const key of ['village', 'district']) {
          if (!(p[key] || '').trim()) {
            const input = $('[data-place="' + key + '"]', el.stage);
            input.setAttribute('aria-invalid', 'true');
            return showError('Enter the ' + key + ' to continue.', input), false;
          }
        }
        return true;
      }
      default: return true;
    }
  }

  /* ---------- Navigation ---------- */
  function next() {
    clearTimeout(advanceTimer);
    const list = steps();
    const i = currentIndex();
    const id = list[i];
    if (id === 'review') return submit();
    const q = S.byId[id];
    if (!validate(q)) return;
    if (state.returnToReview) {
      // A changed answer may reveal a follow-up question that hasn't been answered yet.
      const newList = steps();
      const pending = newList.slice(newList.indexOf(id) + 1).find(x => x !== 'review' && !S.byId[x].optional && !S.formatAnswer(S.byId[x], state.answers));
      state.current = pending || 'review';
      if (!pending) state.returnToReview = false;
    } else {
      const newList = steps();
      state.current = newList[newList.indexOf(id) + 1] || 'review';
    }
    render('forward');
  }
  function back() {
    clearTimeout(advanceTimer);
    const list = steps();
    const i = currentIndex();
    if (i <= 0) return closeSurvey();
    if (state.returnToReview) { state.returnToReview = false; state.current = 'review'; }
    else state.current = list[i - 1];
    render('back');
  }

  /* ---------- Saving to Supabase ---------- */
  function buildRow() {
    const a = {};
    // Keep only answers to questions the person actually saw.
    S.questions.forEach(q => {
      if (!S.isVisible(q, state.answers)) return;
      if (q.type === 'consent') { a.consent = true; return; }
      const v = state.answers[q.id];
      if (v == null || v === '' || (Array.isArray(v) && !v.length)) return;
      if (typeof v === 'string') a[q.id] = v.trim().slice(0, q.type === 'textarea' ? 2000 : 200);
      else a[q.id] = v;
      const other = state.answers[q.id + '_other'];
      const usesOther = Array.isArray(v) ? v.includes('other') : v === 'other';
      if (usesOther && other) a[q.id + '_other'] = String(other).trim().slice(0, 120);
    });
    const p = a.place || {};
    const g = a.gps || {};
    return {
      id: state.id,
      ref_code: state.ref,
      survey_version: S.version,
      filled_by: a.filled_by || null,
      interviewer_name: clean(a.interviewer_name, 120),
      respondent_name: clean(a.respondent_name, 120),
      age_group: a.age_group || null,
      gender: a.gender || null,
      occupation: a.occupation === 'other' ? clean('other: ' + (a.occupation_other || ''), 120) : (a.occupation || null),
      village: clean(p.village, 120),
      district: clean(p.district, 120),
      state: clean(p.state, 120),
      altitude_band: a.altitude_band || null,
      latitude: typeof g.lat === 'number' ? g.lat : null,
      longitude: typeof g.lng === 'number' ? g.lng : null,
      location_accuracy_m: typeof g.acc === 'number' ? g.acc : null,
      land_size: a.land_size || null,
      cultivated_change: a.cultivated_change || null,
      crop_damage_frequency: a.crop_damage_frequency || null,
      crop_loss_band: a.crop_loss_band || null,
      animals: Array.isArray(a.animals) ? a.animals : null,
      springs_trend: a.springs_trend || null,
      solutions: Array.isArray(a.solutions) ? a.solutions : null,
      answers: a,
      meta: {
        duration_s: Math.round((Date.now() - state.startedAt) / 1000),
        submitted_client_at: new Date().toISOString(),
        lang: navigator.language || null,
        tz: (Intl.DateTimeFormat().resolvedOptions().timeZone) || null,
        screen: window.screen ? screen.width + 'x' + screen.height : null,
        ua: (navigator.userAgent || '').slice(0, 180)
      }
    };
  }

  async function postRow(row) {
    const key = CFG.supabaseAnonKey;
    const headers = { 'Content-Type': 'application/json', apikey: key, Prefer: 'return=minimal' };
    // Legacy anon keys are JWTs and go in Authorization too; new sb_publishable_ keys must not.
    if (!/^sb_/.test(key)) headers.Authorization = 'Bearer ' + key;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    try {
      const res = await fetch(CFG.supabaseUrl.replace(/\/+$/, '') + '/rest/v1/' + TABLE, {
        method: 'POST', headers, body: JSON.stringify(row), signal: ctrl.signal
      });
      if (res.ok || res.status === 409) return { ok: true };
      let message = 'Server responded with ' + res.status;
      try { const j = await res.json(); if (j && (j.message || j.hint)) message = j.message + (j.hint ? ' (' + j.hint + ')' : ''); } catch (e) { /* not JSON */ }
      return { ok: false, retry: res.status >= 500 || res.status === 408 || res.status === 429, status: res.status, message };
    } catch (e) {
      return { ok: false, retry: true, offline: true, message: 'No connection' };
    } finally { clearTimeout(timer); }
  }

  async function submit() {
    if (submitting) return;
    const msgBox = $('[data-submit-msg]', el.stage);
    if (msgBox) msgBox.innerHTML = '';
    if (state.hp) { finish('sent'); return; } // likely a bot: pretend success, store nothing

    if (!configured) {
      showSubmitNotice(msgBox, 'This form isn’t connected to its database yet, so it can’t be submitted. Your answers are still saved on this device. (Site owner: add the Supabase URL and key in assets/js/config.js.)');
      return;
    }

    submitting = true;
    el.next.disabled = true;
    el.next.innerHTML = '<span class="spinner" aria-hidden="true"></span> Submitting…';
    const row = buildRow();
    const res = navigator.onLine === false ? { ok: false, retry: true, offline: true } : await postRow(row);
    submitting = false;
    el.next.disabled = false;
    el.next.textContent = 'Submit response';

    if (res.ok) return finish('sent');
    if (res.retry) {
      const box = store.get(OUTBOX_KEY, []);
      if (!box.some(r => r.id === row.id)) box.push(row);
      store.set(OUTBOX_KEY, box);
      return finish('queued');
    }
    showSubmitNotice(msgBox, 'Your response couldn’t be saved: ' + res.message + '. Your answers are still here. Please try again, or tell your survey team.');
  }

  function showSubmitNotice(box, text) {
    if (!box) return;
    box.innerHTML = '';
    const n = h('p', { class: 'notice', role: 'alert', text });
    box.appendChild(n);
    n.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
  }

  function finish(result) {
    store.del(DRAFT_KEY);
    state.current = 'done';
    renderDone(result);
  }

  async function flushOutbox(silent) {
    if (!configured || navigator.onLine === false) return;
    const box = store.get(OUTBOX_KEY, []);
    if (!box.length) return;
    const left = [];
    let sent = 0;
    for (const row of box) {
      const r = await postRow(row);
      if (r.ok) sent++;
      else if (r.retry) left.push(row);
      else { left.push(row); console.warn('Saved response could not be sent:', r.message); }
    }
    store.set(OUTBOX_KEY, left);
    if (sent && !silent) toast(sent === 1 ? '1 saved response was sent.' : sent + ' saved responses were sent.');
  }

  let toastTimer;
  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove('show'), 4200);
  }

  /* ---------- Keyboard ---------- */
  document.addEventListener('keydown', e => {
    if (el.survey.hidden || e.altKey || e.metaKey && e.key !== 'Enter' || e.ctrlKey && e.key !== 'Enter') return;
    const t = e.target;
    const typing = t.matches && t.matches('input, textarea');
    const isOpt = t.classList && t.classList.contains('opt');
    if (e.key === 'Enter') {
      if (t.tagName === 'TEXTAREA' && !(e.ctrlKey || e.metaKey)) return;
      if (t.matches && t.matches('[data-place]')) {
        const fields = $$('[data-place]', el.stage);
        const idx = fields.indexOf(t);
        if (idx < fields.length - 1) { e.preventDefault(); fields[idx + 1].focus(); return; }
      }
      if (!typing && t.tagName === 'BUTTON' && !isOpt && t !== el.next) return; // let buttons work normally
      if (isOpt) return; // Enter on a choice selects it
      if (el.nav.hidden) return;
      e.preventDefault();
      next();
      return;
    }
    if (typing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      const opts = $$('.opt', el.stage);
      if (!opts.length) return;
      e.preventDefault();
      let i = opts.indexOf(document.activeElement);
      const dir = (e.key === 'ArrowDown' || e.key === 'ArrowRight') ? 1 : -1;
      i = i === -1 ? 0 : (i + dir + opts.length) % opts.length;
      opts[i].focus();
      return;
    }
    if (e.key.length === 1) {
      const k = e.key.toUpperCase();
      const btn = $$('.opt', el.stage).find(b => b.dataset.key === k);
      if (btn) { e.preventDefault(); btn.focus(); btn.click(); }
    }
  });

  /* ---------- Wire up ---------- */
  el.next.addEventListener('click', () => next());
  el.back.addEventListener('click', () => back());
  $('[data-action="exit"]').addEventListener('click', () => closeSurvey());
  el.start.addEventListener('click', () => openSurvey(false));
  $('[data-action="discard"]').addEventListener('click', () => {
    store.del(DRAFT_KEY);
    state = null;
    updateResume();
    openSurvey(true);
  });
  window.addEventListener('online', () => flushOutbox(false));
  window.addEventListener('pagehide', saveDraft);

  updateResume();
  flushOutbox(false);
  if (location.hash === '#start') openSurvey(false);
})();
