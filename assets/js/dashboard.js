/*
 * Team dashboard: sign in, live summary, charts, response table, CSV export.
 * Reading data requires a Supabase Auth account whose email is in survey_admins.
 */
(function () {
  'use strict';

  const CFG = window.SURVEY_CONFIG || {};
  const S = window.SURVEY;
  const TABLE = 'survey_responses';
  const PAGE = 60;

  const $ = s => document.querySelector(s);
  function h(tag, attrs, children) {
    const el = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'style') el.setAttribute('style', v);
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    (Array.isArray(children) ? children : children ? [children] : []).forEach(c => {
      if (c == null || c === false) return;
      el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    });
    return el;
  }

  const P = CFG.project || {};
  document.querySelectorAll('[data-config]').forEach(el => { const v = P[el.dataset.config]; if (v) el.textContent = v; });

  const configured = !!(CFG.supabaseUrl && CFG.supabaseAnonKey && !/YOUR-PROJECT|YOUR-ANON/.test(CFG.supabaseUrl + CFG.supabaseAnonKey));
  const loginMsg = $('#login-msg');
  function showLogin(msg) {
    $('#app').hidden = true;
    $('#login').hidden = false;
    if (msg) { loginMsg.textContent = msg; loginMsg.hidden = false; } else loginMsg.hidden = true;
  }

  if (!configured || !window.supabase) {
    showLogin(!configured
      ? 'The dashboard isn’t connected yet. Add your Supabase URL and key in assets/js/config.js, then reload.'
      : 'The Supabase library didn’t load. Check your internet connection and reload.');
    $('#login-btn').disabled = true;
    return;
  }

  const sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true } });

  /* ---------- State ---------- */
  let rows = [];
  let shown = PAGE;
  let channel = null;
  let openRow = null;

  const fmtDate = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const fmtLong = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
  const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
  const norm = s => (s || '').trim().replace(/\s+/g, ' ');
  const key = s => norm(s).toLowerCase();

  /* ---------- Auth ---------- */
  $('#login-form').addEventListener('submit', async e => {
    e.preventDefault();
    const email = $('#email').value.trim();
    const password = $('#password').value;
    if (!email || !password) return showLogin('Enter your email and password.');
    const btn = $('#login-btn');
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner" aria-hidden="true"></span> Signing in…';
    const { error } = await sb.auth.signInWithPassword({ email, password });
    btn.disabled = false;
    btn.textContent = 'Sign in';
    if (error) return showLogin(/invalid/i.test(error.message) ? 'That email and password don’t match an account.' : error.message);
    enter();
  });

  $('#logout-btn').addEventListener('click', async () => {
    if (channel) { sb.removeChannel(channel); channel = null; }
    await sb.auth.signOut();
    rows = [];
    showLogin();
  });

  async function enter() {
    const { data: isAdmin, error } = await sb.rpc('is_survey_admin');
    if (error) return showLogin('Couldn’t check your access: ' + error.message + '. Has supabase/schema.sql been run?');
    if (!isAdmin) {
      const { data } = await sb.auth.getUser();
      await sb.auth.signOut();
      return showLogin('You’re signed in as ' + (data.user ? data.user.email : 'this account') + ', but it isn’t on the team list. Ask your guide teacher to add this email to the survey_admins table.');
    }
    $('#login').hidden = true;
    $('#app').hidden = false;
    await load();
    subscribe();
  }

  /* ---------- Data ---------- */
  async function load() {
    $('#subtitle').textContent = 'Loading…';
    const all = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await sb.from(TABLE).select('*').order('created_at', { ascending: false }).range(from, from + 999);
      if (error) { $('#subtitle').textContent = 'Couldn’t load responses: ' + error.message; return; }
      all.push(...data);
      if (data.length < 1000) break;
    }
    rows = all;
    fillFilters();
    render();
  }

  function subscribe() {
    if (channel) return;
    const live = $('#live');
    channel = sb.channel('survey-responses')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: TABLE }, payload => {
        if (rows.some(r => r.id === payload.new.id)) return;
        rows.unshift(payload.new);
        fillFilters();
        render();
        toast('New response from ' + (payload.new.village || 'a village') + '.');
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: TABLE }, payload => {
        rows = rows.filter(r => r.id !== (payload.old && payload.old.id));
        render();
      })
      .subscribe(status => {
        const on = status === 'SUBSCRIBED';
        live.classList.toggle('on', on);
        $('#live-text').textContent = on ? 'Live' : status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' ? 'Not live, use Refresh' : 'Connecting';
      });
  }

  function fillFilters() {
    const fill = (sel, values, allLabel) => {
      const cur = sel.value;
      sel.innerHTML = '';
      sel.appendChild(h('option', { value: '', text: allLabel }));
      values.forEach(v => sel.appendChild(h('option', { value: key(v), text: v })));
      sel.value = values.some(v => key(v) === cur) ? cur : '';
    };
    const uniq = arr => {
      const m = new Map();
      arr.forEach(v => { if (norm(v) && !m.has(key(v))) m.set(key(v), norm(v)); });
      return Array.from(m.values()).sort((a, b) => a.localeCompare(b));
    };
    fill($('#f-district'), uniq(rows.map(r => r.district)), 'All districts');
    const by = uniq(rows.map(r => r.interviewer_name));
    fill($('#f-by'), by, 'Everyone');
    $('#f-by').hidden = by.length === 0;
  }

  function filtered() {
    const d = $('#f-district').value, p = +$('#f-period').value, by = $('#f-by').value;
    const since = p ? (p === 1 ? new Date(new Date().setHours(0, 0, 0, 0)) : new Date(Date.now() - p * 864e5)) : null;
    return rows.filter(r =>
      (!d || key(r.district) === d) &&
      (!by || key(r.interviewer_name) === by) &&
      (!since || new Date(r.created_at) >= since));
  }

  /* ---------- Render ---------- */
  function render() {
    const list = filtered();
    const week = rows.filter(r => new Date(r.created_at) > Date.now() - 7 * 864e5).length;
    $('#subtitle').textContent = rows.length
      ? rows.length + ' in total, ' + week + ' in the last 7 days. Updated ' + new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) + '.'
      : 'No responses yet.';
    renderStats(list);
    renderCharts(list);
    shown = PAGE;
    renderTable();
  }

  function renderStats(list) {
    const villages = new Set(list.map(r => key(r.village) + '|' + key(r.district)).filter(v => v !== '|')).size;
    const dmgAns = list.filter(r => r.crop_damage_frequency);
    const frequent = dmgAns.filter(r => ['daily', 'weekly'].includes(r.crop_damage_frequency)).length;
    const springAns = list.filter(r => r.springs_trend && r.springs_trend !== 'none_nearby');
    const drying = springAns.filter(r => ['dried', 'less'].includes(r.springs_trend)).length;
    const tiles = [
      [list.length, list.length === 1 ? 'Response' : 'Responses'],
      [villages, villages === 1 ? 'Village covered' : 'Villages covered'],
      [dmgAns.length ? pct(frequent, dmgAns.length) + '%' : '–', 'Lose crops to animals every week or more'],
      [springAns.length ? pct(drying, springAns.length) + '%' : '–', 'Say springs are drying or flowing less']
    ];
    const box = $('#stats');
    box.innerHTML = '';
    tiles.forEach(([v, k]) => box.appendChild(h('div', { class: 'stat' }, [h('div', { class: 'v', text: String(v) }), h('div', { class: 'k', text: k })])));
  }

  // Count answers to one question. Ordinal questions keep their option order.
  function tally(list, qid, opts) {
    const q = S.byId[qid];
    const counts = new Map();
    let answered = 0;
    list.forEach(r => {
      const v = (r.answers || {})[qid];
      if (v == null || v === '' || (Array.isArray(v) && !v.length)) return;
      answered++;
      (Array.isArray(v) ? v : [v]).forEach(x => counts.set(x, (counts.get(x) || 0) + 1));
    });
    let items = Array.from(counts, ([value, n]) => ({ label: value === 'other' ? 'Other' : S.labelFor(q, value, {}), n }));
    if (opts && opts.ordinal) {
      const order = S.optionsFor(q, {}).map(o => o[0]);
      items = Array.from(counts, ([value, n]) => ({ value, label: S.labelFor(q, value, {}), n }))
        .sort((a, b) => order.indexOf(a.value) - order.indexOf(b.value));
    } else items.sort((a, b) => b.n - a.n);
    return { items, answered };
  }

  function chart(title, sub, data, max) {
    const box = h('div', { class: 'chart' }, [h('h2', { text: title }), h('p', { class: 'sub', text: sub })]);
    if (!data.items.length) { box.appendChild(h('p', { class: 'empty', text: 'No answers yet.' })); return box; }
    let items = data.items;
    if (max && items.length > max) {
      const rest = items.slice(max - 1).reduce((s, i) => s + i.n, 0);
      items = items.slice(0, max - 1).concat([{ label: 'All others', n: rest }]);
    }
    const top = Math.max(...items.map(i => i.n));
    const ul = h('ul', { class: 'bars' });
    items.forEach(i => {
      const share = pct(i.n, data.answered);
      ul.appendChild(h('li', { class: 'bar', title: i.label + ': ' + i.n + ' of ' + data.answered + ' (' + share + '%)' }, [
        h('span', { class: 'name', text: i.label }),
        h('span', { class: 'num', text: i.n + ' (' + share + '%)' }),
        h('span', { class: 'track', 'aria-hidden': 'true' }, [h('span', { class: 'fill', style: 'display:block;width:' + (i.n / top * 100).toFixed(1) + '%' })])
      ]));
    });
    box.appendChild(ul);
    return box;
  }

  function renderCharts(list) {
    const box = $('#charts');
    box.innerHTML = '';
    const of = d => 'Share of ' + d.answered + (d.answered === 1 ? ' person' : ' people') + ' who answered';
    const animals = tally(list, 'animals');
    const freq = tally(list, 'crop_damage_frequency', { ordinal: true });
    const loss = tally(list, 'crop_loss_band', { ordinal: true });
    const springs = tally(list, 'springs_trend', { ordinal: true });
    const solutions = tally(list, 'solutions');
    // District counts come from the column, merging spelling/case differences.
    const dm = new Map();
    list.forEach(r => { const k = key(r.district); if (!k) return; const cur = dm.get(k) || { label: norm(r.district), n: 0 }; cur.n++; dm.set(k, cur); });
    const districts = { items: Array.from(dm.values()).sort((a, b) => b.n - a.n), answered: list.filter(r => key(r.district)).length };

    box.appendChild(chart('Animals that damage crops', of(animals), animals, 8));
    box.appendChild(chart('How often crops are damaged', of(freq), freq));
    box.appendChild(chart('Harvest lost in a typical year', of(loss), loss));
    box.appendChild(chart('Springs and streams', of(springs), springs));
    box.appendChild(chart('What would help most', of(solutions) + ', up to three each', solutions, 8));
    box.appendChild(chart('Responses by district', districts.answered + ' responses', districts, 8));
  }

  function searchMatch(r, q) {
    if (!q) return true;
    return [r.ref_code, r.village, r.district, r.state, r.interviewer_name, r.respondent_name].some(v => (v || '').toLowerCase().includes(q));
  }

  function renderTable() {
    const q = $('#search').value.trim().toLowerCase();
    const list = filtered().filter(r => searchMatch(r, q));
    const tbody = $('#rows');
    tbody.innerHTML = '';
    list.slice(0, shown).forEach(r => {
      const tr = h('tr', { tabindex: '0', 'aria-label': 'Open response ' + r.ref_code }, [
        h('td', { text: fmtDate.format(new Date(r.created_at)) }),
        h('td', { class: 'ref', text: r.ref_code }),
        h('td', { text: r.village || '–' }),
        h('td', { text: r.district || '–' }),
        h('td', {}, r.filled_by === 'interviewer' ? (r.interviewer_name || 'Interviewer') : h('span', { class: 'muted', text: 'Self' })),
        h('td', { text: r.crop_damage_frequency ? S.labelFor(S.byId.crop_damage_frequency, r.crop_damage_frequency, {}) : '–' }),
        h('td', { text: r.crop_loss_band ? S.labelFor(S.byId.crop_loss_band, r.crop_loss_band, {}) : '–' })
      ]);
      tr.addEventListener('click', () => openDrawer(r));
      tr.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDrawer(r); } });
      tbody.appendChild(tr);
    });
    const empty = $('#empty');
    empty.hidden = list.length > 0;
    empty.innerHTML = '';
    if (!list.length) {
      if (!rows.length) {
        empty.appendChild(h('strong', { text: 'No responses yet' }));
        empty.appendChild(document.createTextNode('Share the survey link. New responses appear here as they arrive.'));
      } else {
        empty.appendChild(h('strong', { text: 'Nothing matches' }));
        empty.appendChild(document.createTextNode('Try a different search or clear the filters.'));
      }
    }
    $('#table-count').textContent = list.length ? 'Showing ' + Math.min(shown, list.length) + ' of ' + list.length : '';
    $('#more-btn').hidden = list.length <= shown;
  }

  /* ---------- Drawer ---------- */
  let lastFocus = null;
  function openDrawer(r) {
    openRow = r;
    lastFocus = document.activeElement;
    $('#drawer-title').textContent = r.ref_code;
    $('#drawer-sub').textContent = [fmtLong.format(new Date(r.created_at)), [r.village, r.district].filter(Boolean).join(', ')].filter(Boolean).join(' – ');
    const body = $('#drawer-body');
    body.innerHTML = '';
    const a = r.answers || {};
    S.sections.forEach(sec => {
      const qs = S.questions.filter(q => q.section === sec.id && q.type !== 'consent' && S.isVisible(q, a));
      if (!qs.length) return;
      const dl = h('dl');
      qs.forEach(q => {
        const ans = S.formatAnswer(q, a);
        dl.appendChild(h('div', { class: 'review-row' }, [h('dt', { text: S.titleFor(q, a) }), h('dd', { class: ans ? '' : 'empty', text: ans || 'Skipped' })]));
      });
      body.appendChild(h('section', { class: 'review-section' }, [h('h3', { text: sec.title }), dl]));
    });
    const m = r.meta || {};
    if (m.duration_s) body.appendChild(h('p', { class: 'muted', style: 'margin-top:24px;font-size:.875rem', text: 'Took ' + Math.max(1, Math.round(m.duration_s / 60)) + ' min to complete. Survey version ' + (r.survey_version || '–') + '.' }));
    $('#backdrop').hidden = false; $('#drawer').hidden = false;
    requestAnimationFrame(() => { $('#backdrop').classList.add('open'); $('#drawer').classList.add('open'); });
    $('#drawer-close').focus();
  }
  function closeDrawer() {
    $('#backdrop').classList.remove('open'); $('#drawer').classList.remove('open');
    setTimeout(() => { $('#backdrop').hidden = true; $('#drawer').hidden = true; }, 300);
    openRow = null;
    if (lastFocus) lastFocus.focus();
  }
  $('#drawer-close').addEventListener('click', closeDrawer);
  $('#drawer-done').addEventListener('click', closeDrawer);
  $('#backdrop').addEventListener('click', closeDrawer);
  document.addEventListener('keydown', e => {
    if ($('#drawer').hidden) return;
    if (e.key === 'Escape') closeDrawer();
    if (e.key === 'Tab') { // keep focus inside the drawer
      const f = Array.from($('#drawer').querySelectorAll('button')).filter(b => !b.disabled);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    }
  });
  $('#delete-btn').addEventListener('click', async () => {
    if (!openRow) return;
    const r = openRow;
    if (!window.confirm('Delete response ' + r.ref_code + ' from ' + (r.village || 'unknown village') + '? This can’t be undone.')) return;
    const { error } = await sb.from(TABLE).delete().eq('id', r.id);
    if (error) return toast('Couldn’t delete: ' + error.message);
    rows = rows.filter(x => x.id !== r.id);
    closeDrawer();
    fillFilters();
    render();
    toast('Response ' + r.ref_code + ' deleted.');
  });

  /* ---------- Export ---------- */
  function download(name, text, type) {
    const blob = new Blob([text], { type });
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: name });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const stamp = () => new Date().toISOString().slice(0, 10);

  function toCsv(list) {
    const cols = [['ref_code', 'Reference'], ['created_at', 'Submitted (UTC)']];
    const qs = S.questions.filter(q => q.type !== 'consent');
    const header = cols.map(c => c[1]);
    qs.forEach(q => {
      if (q.type === 'place') header.push('Village', 'District', 'State');
      else if (q.type === 'gps') header.push('Latitude', 'Longitude', 'Location accuracy (m)');
      else header.push(typeof q.title === 'function' ? q.id.replace(/_/g, ' ') : q.title);
    });
    header.push('Minutes to complete', 'Response ID');
    const esc = v => {
      const s = v == null ? '' : String(v);
      return /[",\n\r]/.test(s) || /^[=+\-@]/.test(s) ? '"' + (/^[=+\-@]/.test(s) ? "'" : '') + s.replace(/"/g, '""') + '"' : s;
    };
    const lines = [header.map(esc).join(',')];
    list.forEach(r => {
      const a = r.answers || {};
      const out = [r.ref_code, r.created_at];
      qs.forEach(q => {
        if (q.type === 'place') { const p = a.place || {}; out.push(p.village, p.district, p.state); }
        else if (q.type === 'gps') { const g = a.gps || {}; out.push(g.lat, g.lng, g.acc); }
        else if (q.type === 'multi') out.push(Array.isArray(a[q.id]) ? a[q.id].map(x => S.labelFor(q, x, a)).join('; ') : '');
        else out.push(S.formatAnswer(q, a));
      });
      out.push(r.meta && r.meta.duration_s ? (r.meta.duration_s / 60).toFixed(1) : '', r.id);
      lines.push(out.map(esc).join(','));
    });
    return '﻿' + lines.join('\r\n');
  }
  $('#csv-btn').addEventListener('click', () => {
    const list = filtered();
    if (!list.length) return toast('There are no responses to download yet.');
    download('hill-farms-survey-' + stamp() + '.csv', toCsv(list), 'text/csv;charset=utf-8');
    toast('Downloaded ' + list.length + ' responses as CSV.');
  });
  $('#json-btn').addEventListener('click', () => {
    const list = filtered();
    if (!list.length) return toast('There are no responses to download yet.');
    download('hill-farms-survey-' + stamp() + '.json', JSON.stringify(list, null, 2), 'application/json');
    toast('Downloaded ' + list.length + ' responses as JSON.');
  });

  /* ---------- Misc wiring ---------- */
  ['#f-district', '#f-period', '#f-by'].forEach(s => $(s).addEventListener('change', render));
  let searchTimer;
  $('#search').addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => { shown = PAGE; renderTable(); }, 150); });
  $('#more-btn').addEventListener('click', () => { shown += PAGE; renderTable(); });
  $('#refresh-btn').addEventListener('click', async () => { await load(); toast('Responses refreshed.'); });

  let toastTimer;
  function toast(msg) {
    const t = document.querySelector('[data-toast]');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 3800);
  }

  /* ---------- Start ---------- */
  sb.auth.getSession().then(({ data }) => { if (data.session) enter(); else showLogin(); });
  sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT') showLogin(); });
})();
