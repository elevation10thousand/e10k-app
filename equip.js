/* E10K app: Equipment tab (machines, service due, pre-start checks, problems, service/repair log).
 * Loaded after app.js; uses the hooks it exposes on window.E10K. */
(function () {
  'use strict';
  var A = window.E10K;
  if (!A) return;
  var $ = A.$, esc = A.esc, ls = A.ls, toast = A.toast;
  var EQ = {list: ls.get('equip', null), checklist: ls.get('checklist', []), hist: {}, open: null};

  function fmtH(n) { return n === null || n === undefined || n === '' ? '' : Number(n).toLocaleString(undefined, {maximumFractionDigits: 1}); }
  function stateCls(s) { return {overdue: 'block', soon: 'wait', ok: 'done', nohours: ''}[s] || ''; }

  function nextLine(m) {
    if (m.hours === null || m.hours === undefined) return 'Hour meter needed';
    var d = m.schedule.filter(function (x) { return x.left !== undefined || x.daysLeft !== undefined; })[0];
    if (!d) return 'No schedule yet';
    var same = m.schedule.filter(function (x) { return x.dueAt === d.dueAt && x.dueAt !== undefined; });
    var label = same.map(function (x) { return fmtH(x.every) + '-hr'; }).join(' + ');
    if (d.left !== undefined) {
      return d.left <= 0 ? label + ' OVERDUE by ' + fmtH(-d.left) + ' hrs' : label + ' in ' + fmtH(d.left) + ' hrs (at ' + fmtH(d.dueAt) + ')';
    }
    return label + ' due ' + d.dueDate;
  }

  /** One short line for the list: 'Service in 49 hrs' / 'Service 12 hrs overdue' / 'Hour meter needed'. */
  function shortNext(m) {
    if (m.hours === null || m.hours === undefined) return 'Hour meter needed';
    var d = m.schedule.filter(function (x) { return x.left !== undefined || x.daysLeft !== undefined; })[0];
    if (!d) return 'No service schedule yet';
    if (d.left !== undefined) return d.left <= 0 ? 'Service overdue by ' + fmtH(-d.left) + ' hrs' : 'Next service in ' + fmtH(Math.round(d.left)) + ' hrs';
    return 'Next service ' + d.dueDate;
  }

  function load(quiet) {
    return A.api('equip.list').then(function (r) {
      if (!r.ok) return;
      EQ.list = r.machines; EQ.checklist = r.checklist; ls.set('equip', EQ.list); ls.set('checklist', EQ.checklist);
      if (A.S.tab === 'equip') render(true);
    }).catch(function () { if (!quiet) toast('No signal \u2013 showing saved copy'); });
  }

  function eqView() { var v = ls.get('eqView', 'machines'); return v === 'fuel' && A.renderFuel ? 'fuel' : 'machines'; }
  function viewChips() {
    var v = eqView();
    return '<div class="tl-seg"><button class="' + (v === 'machines' ? 'on' : '') + '" data-eqview="machines">Machines</button>' +
      '<button class="' + (v === 'fuel' ? 'on' : '') + '" data-eqview="fuel">\u26fd Fuel</button></div>';
  }
  A.eqViewChips = viewChips;

  function render(noFetch) {
    if (EQ.open) return renderMachine(EQ.open, noFetch);
    if (eqView() === 'fuel') return A.renderFuel('<h2>Equipment</h2>' + viewChips(), noFetch);
    var html = '<h2>Equipment</h2>' + viewChips() + (A.mcostChip ? A.mcostChip() : '') + (A.mlogBanner ? A.mlogBanner('equip') : '');
    if (!EQ.list) html += '<div class="empty">Loading\u2026</div>';
    else {
      var rank = {overdue: 0, soon: 1, nohours: 2, ok: 3}, fr = {DOWN: 0, Problem: 1, Watch: 2};
      EQ.list.slice().sort(function (a, b) {
        var fa = fr[a.status] === undefined ? 3 : fr[a.status], fb = fr[b.status] === undefined ? 3 : fr[b.status];
        return fa - fb || rank[a.state] - rank[b.state] || a.key.localeCompare(b.key);
      }).forEach(function (m) {
        var run = A.mlogOpenFor ? A.mlogOpenFor(m.key) : null;
        var probs = (m.issues || []).slice().sort(function (x, y) { return RANK[y.level] - RANK[x.level]; });
        var probTxt = probs.length ? probs[0].text + (probs.length > 1 ? ' (+' + (probs.length - 1) + ' more)' : '') : String(lastNote(m.statusNote)).replace(/^\w+ \d\d\/\d\d\/\d{4}: /, '');
        html += '<div class="card tap eqc' + flagCls(m) + (run ? ' running' : '') + '" data-machine="' + esc(m.key) + '">' +
          (run ? '<div class="sub" style="color:var(--green);font-weight:700">\ud83d\udfe2 Running \u00b7 ' + esc(run.operator || '') + ' \u00b7 ' + esc(run.job || '') + '</div>' : '') +
          '<div class="row" style="align-items:baseline"><div class="title grow">' + (FL(m.status) ? FL(m.status).ic + ' ' : '') + esc(m.model) + '</div>' +
          '<div class="sub" style="flex:none">' + (m.hours !== null && m.hours !== undefined ? fmtH(m.hours) + ' hrs' : '') + '</div></div>' +
          (FL(m.status) ? '<div class="eql" style="color:' + FL(m.status).color + ';font-weight:600">' + esc(probTxt) + '</div>' : '') +
          (probs.some(function (i) { return i.partsIn && i.status !== 'Waiting'; }) ? '<div class="eql" style="color:#7be08a;font-weight:700">\u2705 Parts are in \u2013 ready to fix</div>'
            : probs.some(function (i) { return i.status === 'Waiting'; }) ? '<div class="eql" style="color:#ffd27a;font-weight:600">\ud83d\udce6 Waiting on parts</div>' : '') +
          '<div class="eql ' + stateCls(m.state) + '">' + esc(shortNext(m)) + '</div></div>';
      });
    }
    $('#view').innerHTML = html;
    if (!noFetch && navigator.onLine) load(true);
  }

  function FL(st) { return A.FLAGS[st]; }
  function flagCls(m) { var L = FL(m.status); return L ? ' ' + L.cls : ''; }
  function levelPicker(id, cur) {
    return '<div id="' + id + '">' + ['DOWN', 'Problem', 'Watch'].map(function (k) {
      var L = FL(k), sub = {DOWN: 'Do not run it. Bob gets a High repair task.', Problem: 'Still OK to run carefully. Bob gets a repair task.', Watch: 'Runs fine, just keep an eye on it.'}[k];
      return '<button class="lvl l-' + k + (k === cur ? ' on' : '') + '" data-lvl="' + k + '">' + L.ic + ' ' + esc(L.label) + '<span class="ls">' + sub + '</span></button>';
    }).join('') + '</div>';
  }
  function wireLevels(id, onPick) {
    var box = document.getElementById(id); var picked = '';
    var on = box.querySelector('.lvl.on'); if (on) picked = on.getAttribute('data-lvl');
    box.onclick = function (e) {
      var b = e.target.closest('[data-lvl]'); if (!b) return; e.stopPropagation();
      picked = b.getAttribute('data-lvl');
      Array.prototype.forEach.call(box.querySelectorAll('.lvl'), function (x) { x.classList.toggle('on', x === b); });
      if (onPick) onPick(picked);
    };
    return function () { return picked; };
  }
  function lastNote(n) { return String(n || '').split(' | ').pop(); }
  var RANK = {'In Service': 0, Watch: 1, Problem: 2, DOWN: 3};
  function setLocalFlag(m, level, note) {
    if ((RANK[level] || 0) >= (RANK[m.status] || 0)) m.status = level;
    var line = A.me().name + ' ' + A.todayStr() + ': ' + note;
    m.statusNote = m.statusNote ? m.statusNote + ' | ' + line : line;
    if (!m.statusSince) m.statusSince = A.todayStr();
    var fl = A.S.data.flags || (A.S.data.flags = []);
    var f = fl.filter(function (x) { return x.key === m.key; })[0];
    if (f) { f.status = m.status; f.note = m.statusNote; } else fl.push({key: m.key, model: m.model, status: m.status, note: m.statusNote, since: m.statusSince, by: A.me().name});
    var bm = (A.S.data.machines || []).filter(function (x) { return x.name === m.key; })[0]; if (bm) bm.status = m.status;
    A.save(); A.renderFlags();
  }

  function machine(key) { return (EQ.list || []).filter(function (m) { return m.key === key; })[0]; }

  function renderMachine(key, noFetch) {
    var m = machine(key); if (!m) { EQ.open = null; return render(); }
    var html = '<button class="chip" data-eq="back">\u2190 All equipment</button>' +
      '<h2>' + (FL(m.status) ? FL(m.status).ic + ' ' : '') + esc(m.model) + '</h2>' +
      (FL(m.status) ? '<div class="card' + flagCls(m) + '"><div class="title">' + FL(m.status).ic + ' ' + esc(FL(m.status).label) + '</div>' +
        ((m.issues || []).length ? '<div style="margin:8px 0 2px">' + m.issues.slice().sort(function (a, b) { return RANK[b.level] - RANK[a.level]; }).map(function (i, n) {
          // Spencer 12/10: one problem per line, as a list; tap the line to open Bob's repair to-do
          return '<div class="row" style="align-items:center;gap:10px;padding:10px 0;' + (n ? 'border-top:1px solid #ffffff22' : '') + '">' +
            '<div class="grow" data-eqissue="' + esc(i.id) + '" style="cursor:pointer">' +
            '<div style="color:#fff;font-weight:600">' + (FL(i.level) ? FL(i.level).ic + ' ' : '') + esc(i.text) + '</div>' +
            '<div class="sub" style="color:#ccc">' + esc([i.by, i.date].filter(Boolean).join(' ')) +
            (i.status === 'Waiting' ? ' <b style="color:#ffd27a">\u00b7 \ud83d\udce6 waiting on parts' + partsTxt(i) + '</b>' : '') +
            (i.partsIn && i.status !== 'Waiting' ? ' <b style="color:#7be08a">\u00b7 \u2705 parts are in</b>' : '') + '</div></div>' +
            (i.status === 'Waiting' && openParts(i).length ? '<button class="btn ok" style="flex:none;width:auto;padding:8px 12px;font-size:14px;margin:0" data-partsin="' + esc(i.id) + '" data-pim="' + esc(m.key) + '">\u2705 Parts in</button>' :
            A.needPart ? '<button class="btn" style="flex:none;width:auto;padding:8px 12px;font-size:14px;margin:0" data-needpart="' + esc(i.id) + '" data-npm="' + esc(m.key) + '" data-npt="' + esc(i.text) + '">\ud83d\udce6 Part</button>' : '') +
            '</div>'; }).join('') + '</div>'
          : String(m.statusNote || '').split(' | ').map(function (n) { return '<div class="sub" style="color:#ddd">' + esc(n) + '</div>'; }).join('')) +
        '<div class="btns">' + ((m.issues || []).length ? '<button class="btn ok" data-eq="issues">\ud83d\udd27 Fix / update problems</button>'
          : '<button class="btn" data-eq="level">Change level</button><button class="btn ok" data-eq="service">\u2705 Back in service</button>') + '</div></div>' : '') +
      '<div class="kv">Hours <b>' + (m.hours !== null && m.hours !== undefined ? fmtH(m.hours) : 'not entered') + '</b>' + (m.hoursAsOf ? ' \u00b7 as of ' + esc(m.hoursAsOf) : '') + '</div>' +
      (m.serial ? '<div class="kv">S/N <b>' + esc(m.serial) + '</b></div>' : '') +
      (m.engine ? '<div class="kv">Engine <b>' + esc(m.engine) + '</b>' + (m.engineSn ? ' \u00b7 S/N ' + esc(m.engineSn) : '') + '</div>' : '') +
      (m.built ? '<div class="kv">Built <b>' + esc(m.built) + '</b></div>' : '') +
      (m.specs ? '<div class="kv">' + esc(m.specs) + '</div>' : '') +
      (function () {
        var run = A.mlogOpenFor ? A.mlogOpenFor(m.key) : null;
        if (run) return '<div class="card running"><div class="title">\ud83d\udfe2 Running \u2013 ' + esc(run.job) + '</div><div class="sub">' + esc(run.operator || '') +
          (run.meterStart ? ' \u00b7 from ' + esc(fmtH(run.meterStart)) : '') + ' \u00b7 started by ' + esc(run.startedBy || '') + '</div>' +
          '<button class="btn ok" data-ml="close" data-id="' + esc(run.id) + '" style="width:100%;margin-top:8px">Close out machine hours</button></div>';
        return '<button class="btn" data-ml="start" data-mach="' + esc(m.key) + '" style="width:100%;margin:6px 0">\u2699 Start machine hours</button>';
      })() +
      '<div class="btns"><button class="btn primary" data-eq="hours">Update hours</button><button class="btn" data-eq="check">Pre-start check</button></div>' +
      '<div class="btns"><button class="btn ok" data-eq="log">Log service / repair</button><button class="btn" data-eq="problem" style="background:var(--red);border-color:var(--red);color:#fff">Report problem</button></div>' +
      '<div class="btns">' + (A.fuelUp ? '<button class="btn" data-eq="fuel">\u26fd Fuel up</button>' : '') +
        (A.openAsk ? '<button class="btn" data-eq="ask">\ud83e\udd16 Ask Sam about this machine</button>' : '') + '</div>';
    html += '<h3>Service schedule</h3>';
    if (!m.schedule.length) html += '<div class="empty" style="padding:14px">No schedule on file. Tell Sam the intervals.</div>';
    m.schedule.forEach(function (d) {
      var when = d.dueAt !== undefined ? (d.left <= 0 ? 'OVERDUE ' + fmtH(-d.left) + ' hrs' : 'in ' + fmtH(d.left) + ' hrs \u00b7 at ' + fmtH(d.dueAt)) :
        (d.dueDate ? 'due ' + d.dueDate : (m.hours === null || m.hours === undefined ? 'needs hours' : ''));
      html += '<div class="card"><div class="row"><div class="grow"><div class="title">Every ' + (d.every ? fmtH(d.every) + ' hrs' : '') +
        (d.months ? (d.every ? ' or ' : '') + d.months + ' months' : '') + '</div><div class="sub">' + esc(d.service) + '</div>' +
        '<div class="sub">' + (d.lastHrs !== null && d.lastHrs !== undefined ? 'Last done at ' + fmtH(d.lastHrs) + (d.lastDate ? ' (' + esc(d.lastDate) + ')' : '') : 'Not logged yet') + '</div></div>' +
        '<span class="pill ' + stateCls(d.state) + '">' + esc(when) + '</span></div></div>';
    });
    if (m.parts.length) {
      html += '<h3>Parts & fluids</h3><div class="card">' + m.parts.map(function (p) {
        return '<div class="kv"><b>' + esc(p.item) + '</b> ' + esc([p.part, p.alt].filter(Boolean).join(' \u00b7 ')) +
          (p.qty ? ' \u00b7 ' + esc(p.qty) : '') + (p.spec ? ' \u00b7 ' + esc(p.spec) : '') + '</div>';
      }).join('') + '</div>';
    }
    if (A.mcostCardHtml) html += A.mcostCardHtml(key);
    if (A.me().owner) html += '<h3>Cost (parts + labor)</h3><div id="eq-cost">' + costHtml(EQ.hist[key]) + '</div>';
    html += '<h3>History</h3><div id="eq-hist">' + histHtml(EQ.hist[key]) + '</div>';
    $('#view').innerHTML = html;
    if (!noFetch && A.mcostLoad) A.mcostLoad(key);
    if (!noFetch && navigator.onLine) {
      A.api('equip.history', {machine: key}).then(function (r) {
        if (!r.ok) return; EQ.hist[key] = r;
        var el = $('#eq-hist'); if (el && EQ.open === key) el.innerHTML = histHtml(r);
        var ec = $('#eq-cost'); if (ec && EQ.open === key) ec.innerHTML = costHtml(r);
      }).catch(function () {});
    }
  }

  function money(n) { return '$' + Math.round(n || 0).toLocaleString(); }
  function costHtml(r) {
    if (!r || !r.costs) return '<div class="empty" style="padding:14px">Loading\u2026</div>';
    var c = r.costs;
    if (!c.years.length) return '<div class="empty" style="padding:14px">No parts or labor logged yet.</div>';
    return '<div class="card">' + c.years.map(function (y) {
      return '<div class="row" style="margin:4px 0' + (y.items ? ';cursor:pointer" data-costyr="' + esc(y.year) : '') + '"><div class="grow"><b>' + esc(y.year) + '</b> <span class="sub">' + y.services + ' service' + (y.services === 1 ? '' : 's') +
        ', ' + y.repairs + ' repair' + (y.repairs === 1 ? '' : 's') + '</span><div class="sub">Parts ' + money(y.parts) + ' \u00b7 Labor ' +
        (Math.round(y.laborHrs * 10) / 10) + ' hrs (' + money(y.laborCost) + ')' + (y.items ? ' \u00b7 <span style="color:#9fd3ff">tap for details</span>' : '') +
        '</div></div><span class="pill">' + money(y.total) + '</span></div>';
    }).join('') + (c.years.length > 1 ? '<div class="kv" style="margin-top:8px">All years: <b>' + money(c.lifetime.total) + '</b></div>' : '') + '</div>';
  }

  // Spencer 12/13: tap a year in the cost box to see what makes up the parts and labor
  function money2(n) { return '$' + (Math.round((n || 0) * 100) / 100).toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2}); }
  function costDetail(y) {
    var hrs = function (n) { return Math.round(n * 100) / 100; };
    A.sheet('<h2>' + esc(EQ.open) + ' \u00b7 ' + esc(y.year) + '</h2>' +
      '<h3>Parts &amp; other \u2013 ' + money2(y.parts) + '</h3>' +
      (y.items.length ? y.items.map(function (x) {
        return '<div class="row" style="padding:8px 0;border-top:1px solid #ffffff22"><div class="grow"><div>' + esc(x.what) + '</div>' +
          '<div class="sub">' + esc([x.date, x.who].filter(Boolean).join(' \u00b7 ')) + (x.link ? ' \u00b7 <a href="' + esc(x.link) + '" target="_blank" rel="noopener" style="color:#9fd3ff">receipt</a>' : '') + '</div></div>' +
          '<b style="flex:none">' + money2(x.amount) + '</b></div>'; }).join('') : '<div class="sub">None</div>') +
      '<h3 style="margin-top:14px">Labor \u2013 ' + hrs(y.laborHrs) + ' hrs \u00b7 ' + money2(y.laborCost) + '</h3>' +
      (y.labor.length ? y.labor.map(function (x) {
        return '<div class="row" style="padding:8px 0;border-top:1px solid #ffffff22"><div class="grow">' + esc(x.date) + ' \u00b7 ' + esc(x.who) + ' \u00b7 ' + hrs(x.hrs) + ' hrs</div>' +
          '<b style="flex:none">' + money2(x.cost) + '</b></div>'; }).join('') : '<div class="sub">None</div>') +
      '<div class="btns"><button class="btn" data-act="x">Close</button></div>', function () { A.closeSheet(); });
  }
  document.addEventListener('click', function (e) {
    var el = A.S.tab === 'equip' && e.target.closest && e.target.closest('[data-costyr]'); if (!el) return;
    var h = EQ.hist[EQ.open], y = h && h.costs && h.costs.years.filter(function (x) { return x.year === el.getAttribute('data-costyr'); })[0];
    if (y && y.items) costDetail(y);
  });

  function histHtml(r) {
    if (!r) return '<div class="empty" style="padding:14px">Loading\u2026</div>';
    if (!r.history.length) return '<div class="empty" style="padding:14px">Nothing logged yet.</div>';
    return r.history.map(function (x) {
      if (x.kind === 'part') return '<div class="card"><div class="title">' + esc(x.date) + ' \u00b7 \ud83e\uddfe Part bought</div>' +   // Spencer 12/13
        '<div class="sub">' + esc(x.vendor || '') + (x.cost ? ' \u00b7 $' + esc(x.cost) : '') +
        (x.link ? ' \u00b7 <a href="' + esc(x.link) + '" target="_blank" rel="noopener" style="color:#9fd3ff">receipt</a>' : '') + '</div>' +
        (x.what ? '<div class="notes">' + esc(x.what) + '</div>' : '') + '</div>';
      if (x.kind === 'hours') return '<div class="card"><div class="title">' + esc(x.date) + ' \u00b7 \ud83d\udd27 Repair work</div>' +
        '<div class="sub">' + esc(x.by) + ' \u00b7 ' + (Math.round(x.labor * 100) / 100) + ' hrs</div>' + (x.what ? '<div class="notes">' + esc(x.what) + '</div>' : '') + '</div>';
      if (x.kind === 'check') return '<div class="card"><div class="title">' + esc(x.date) + ' \u00b7 Pre-start: ' + esc(x.result) + '</div>' +
        '<div class="sub">' + esc([x.by, x.hours ? fmtH(x.hours) + ' hrs' : ''].filter(Boolean).join(' \u00b7 ')) + '</div>' +
        (x.problems ? '<div class="sub">' + esc(x.problems) + '</div>' : '') + '</div>';
      return '<div class="card"' + (A.me().owner ? ' data-eqlog="' + esc(x.id) + '"' : '') + '><div class="title">' + esc(x.date) + ' \u00b7 ' + esc(x.type) + (x.intervals ? ' (' + esc(x.intervals) + ')' : '') + '</div>' +
        '<div class="sub">' + esc([x.by, x.hours ? fmtH(x.hours) + ' hrs' : '', x.labor ? x.labor + ' hrs labor' : '', x.cost ? '$' + x.cost : ''].filter(Boolean).join(' \u00b7 ')) + '</div>' +
        (x.what ? '<div class="notes">' + esc(x.what) + (x.parts ? '\nParts: ' + esc(x.parts) : '') + '</div>' : '') +
        (x.photos ? '<div class="sub">' + x.photos + ' photo' + (x.photos > 1 ? 's' : '') + '</div>' : '') + '</div>';
    }).join('');
  }

  // ---------- Spencer 12/18: mark a repair's parts in right from the machine ----------
  function openParts(i) { return (i.parts || []).filter(function (p) { return p.status !== 'Got it'; }); }
  function partsTxt(i) { var o = openParts(i); return o.length ? ': ' + o.map(function (p) { return p.item + (p.status === 'Ordered' ? ' (ordered)' : ''); }).join(', ') : ''; }
  function partsInSheet(key, id) {
    var m = machine(key), i = m && (m.issues || []).filter(function (x) { return x.id === id; })[0]; if (!i) return;
    var open = openParts(i);
    A.sheet('<h2>Parts are in?</h2><div class="kv">' + esc(m.model) + ' \u00b7 ' + esc(i.text) + '</div>' +
      '<div class="sub" style="margin:6px 0">Tap the parts that came in. When they\u2019re all in, the repair goes back on the list and whoever\u2019s on it gets a heads-up.</div>' +
      '<div class="chips" id="pi-who" style="flex-wrap:wrap">' + open.map(function (p) { return '<button class="chip on" data-pi="' + esc(p.id) + '">' + esc(p.item) + '</button>'; }).join('') + '</div>' +
      '<div class="btns"><button class="btn" data-act="x">Cancel</button><button class="btn ok" data-act="save">\u2705 Got them</button></div>', function (act) {
        if (act !== 'save') return A.closeSheet();
        var ids = Array.prototype.map.call(document.querySelectorAll('#pi-who .chip.on'), function (b) { return b.getAttribute('data-pi'); });
        if (!ids.length) return A.toast('Tap at least one part');
        ids.forEach(function (pid) {
          A.enqueue('supplies.update', {fields: {id: pid, status: 'Got it'}});
          (i.parts || []).forEach(function (p) { if (p.id === pid) p.status = 'Got it'; });
        });
        var all = !openParts(i).length;
        if (all) { i.partsIn = true; i.status = 'Not Started'; }
        try { var cached = A.ls.get('supplies', null); if (cached) { cached.forEach(function (x) { if (ids.indexOf(x.id) >= 0) { x.status = 'Got it'; x.gotBy = A.me().name; x.gotDate = A.todayStr(); } }); A.ls.set('supplies', cached); } } catch (x) {}
        A.closeSheet(); renderMachine(key, true);
        A.toast(all ? '\u2705 Parts are in \u2013 repair is back on the list' : 'Marked in \u2013 still waiting on the rest');
      });
    Array.prototype.forEach.call(document.querySelectorAll('#pi-who [data-pi]'), function (b) { b.onclick = function (e) { e.preventDefault(); e.stopPropagation(); b.classList.toggle('on'); }; });
  }

  document.addEventListener('click', function (e) {
    var pin = A.S.tab === 'equip' && e.target.closest && e.target.closest('[data-partsin]');
    if (pin) { e.preventDefault(); e.stopPropagation(); return partsInSheet(pin.getAttribute('data-pim'), pin.getAttribute('data-partsin')); }
    var iss = A.S.tab === 'equip' && e.target.closest && e.target.closest('[data-eqissue]');
    if (iss) { e.preventDefault(); A.openTask(iss.getAttribute('data-eqissue')); }
  });

  // ---------- owners: press and hold a history entry to delete it (Spencer 12/10: "put it in as a mistake") ----------
  function logDeleteSheet(id) {
    var key = EQ.open, h = EQ.hist[key]; if (!h) return;
    var x = (h.history || []).filter(function (y) { return y.kind === 'log' && y.id === id; })[0]; if (!x) return;
    var prob = x.type === 'Problem report', rep = prob && /Repair task (C-\d+)/.exec(x.notes || '');
    A.sheet('<h2>Delete this entry?</h2><div class="kv">' + esc(x.date) + ' \u00b7 ' + esc(x.type) + '</div>' +
      (x.what ? '<div class="notes">' + esc(x.what) + '</div>' : '') +
      (rep ? '<div class="sub">Bob\u2019s to-do for this problem gets closed too, and the machine\u2019s level goes back to match what\u2019s still open.</div>' : '') +
      (x.intervals ? '<div class="sub">The service countdown it reset stays reset \u2013 log the service again if it was really done.</div>' : '') +
      '<div class="btns"><button class="btn" data-act="x">Cancel</button><button class="btn" data-act="del" style="background:var(--red);color:#fff">Delete</button></div>',
      function (act) {
        if (act !== 'del') return A.closeSheet();
        h.history = h.history.filter(function (y) { return y !== x; });
        A.enqueue('equip.logDelete', {fields: {id: id}});
        after(rep ? 'Deleted \u2013 Bob\u2019s to-do closed' : 'Deleted');
      });
  }
  var LPE = {t: 0, at: 0};
  function holdLog(e) { return A.S.tab === 'equip' && EQ.open && A.me().owner && e.target.closest && e.target.closest('[data-eqlog]'); }
  function holdIt(el) {
    if (Date.now() - LPE.at < 800) return; LPE.at = Date.now();
    if (navigator.vibrate) try { navigator.vibrate(15); } catch (e) {}
    logDeleteSheet(el.getAttribute('data-eqlog'));
  }
  document.addEventListener('touchstart', function (e) {
    var el = holdLog(e); clearTimeout(LPE.t); if (!el) return;
    var p = e.touches[0]; LPE.x = p.clientX; LPE.y = p.clientY;
    LPE.t = setTimeout(function () { holdIt(el); }, 550);
  }, {passive: true});
  document.addEventListener('touchmove', function (e) { var p = e.touches[0]; if (Math.abs(p.clientX - LPE.x) > 10 || Math.abs(p.clientY - LPE.y) > 10) clearTimeout(LPE.t); }, {passive: true});
  document.addEventListener('touchend', function () { clearTimeout(LPE.t); }, {passive: true});
  document.addEventListener('contextmenu', function (e) { var el = holdLog(e); if (!el) return; e.preventDefault(); clearTimeout(LPE.t); holdIt(el); });

  // ---------- forms ----------
  function photoInput(id) { return '<label>Photos</label><input type="file" id="' + id + '" accept="image/*" multiple><div class="photos" id="' + id + '-prev"></div>'; }
  function wirePhotos(id, arr) {
    $('#' + id).onchange = function (e) {
      Array.prototype.forEach.call(e.target.files, function (file) {
        A.shrink(file).then(function (d) {
          arr.push({data: d, type: 'image/jpeg'});
          var im = document.createElement('img'); im.src = d; $('#' + id + '-prev').appendChild(im);
        }).catch(function () { toast('Could not read a photo'); });
      });
      e.target.value = '';
    };
  }
  function hoursField(m, id) {
    return '<label>Hour meter</label><input id="' + id + '" inputmode="decimal" placeholder="' + (m.hours !== null && m.hours !== undefined ? 'last: ' + fmtH(m.hours) : 'e.g. 2231.5') + '">';
  }
  function after(msg) { A.closeSheet(); render(true); toast(msg); setTimeout(function () { load(true).then(function () { if (EQ.open) delete EQ.hist[EQ.open]; render(); }); }, 4000); }

  function hoursForm(m) {
    A.sheet('<h2>' + esc(m.model) + '</h2>' + hoursField(m, 'eq-h') +
      '<div class="btns"><button class="btn" data-act="x">Cancel</button><button class="btn primary" data-act="save">Save</button></div>', function (act) {
      if (act !== 'save') return A.closeSheet();
      var v = $('#eq-h').value.trim();
      if (!v || isNaN(+v)) return toast('Type the hour meter reading');
      if (m.hours !== null && m.hours !== undefined && +v < m.hours && !confirm('That is lower than the last reading (' + fmtH(m.hours) + '). Save anyway?')) return;
      m.hours = +v; m.hoursAsOf = A.todayStr();
      A.enqueue('equip.hours', {fields: {machine: m.key, hours: v, force: m.hours > +v}});
      after('Hours saved');
    });
  }

  function checkForm(m) {
    var items = EQ.checklist || [], photos = [];
    var html = '<h2>Pre-start: ' + esc(m.model) + '</h2>' +
      (FL(m.status) ? '<div class="card' + flagCls(m) + '"><b>' + FL(m.status).ic + ' ' + esc(FL(m.status).label) + '</b><div class="sub">' + esc(lastNote(m.statusNote)) + '</div></div>' : '') +
      hoursField(m, 'pc-h') +
      '<div class="sub" style="margin:10px 2px">Tap anything that is NOT OK and add a note.</div>' +
      items.map(function (it, i) {
        return '<div class="card" style="padding:10px 12px"><div class="row"><div class="grow title" style="font-size:15px">' + esc(it) + '</div>' +
          '<button class="chip on" data-pc="' + i + '">OK</button></div><input id="pc-n' + i + '" placeholder="What\u2019s wrong?" style="display:none;margin-top:8px"></div>';
      }).join('') +
      '<div id="pc-lvlbox" style="display:none"><label>How bad is it?</label>' + levelPicker('pc-lvl', '') + '</div>' +
      '<label>Notes</label><textarea id="pc-notes" style="min-height:60px"></textarea>' + photoInput('pc-ph') +
      '<div class="btns"><button class="btn" data-act="x">Cancel</button><button class="btn primary" data-act="save">Save check</button></div>';
    A.sheet(html, function (act) {
      if (act !== 'save') return A.closeSheet();
      var res = items.map(function (it, i) {
        var bad = $('[data-pc="' + i + '"]').getAttribute('data-bad') === '1';
        return {name: it, ok: !bad, note: bad ? $('#pc-n' + i).value.trim() : ''};
      });
      var hv = $('#pc-h').value.trim();
      if (m.meter !== false && (!hv || isNaN(+hv))) { $('#pc-h').focus(); return toast('Enter the hour meter reading'); }
      if (hv && m.hours !== null && m.hours !== undefined && +hv < m.hours && !confirm('That is lower than the last reading (' + fmtH(m.hours) + '). Save anyway?')) return;
      var nbad = res.filter(function (x) { return !x.ok; }).length, lvl = pcLevel();
      if (nbad && !lvl) { $('#pc-lvlbox').scrollIntoView({block: 'center'}); return toast('Pick how bad it is'); }
      var f = {machine: m.key, hours: hv, items: res, level: lvl, down: lvl === 'DOWN',
        notes: $('#pc-notes').value.trim(), photos: photos, clientId: A.uid()};
      var bad = res.filter(function (x) { return !x.ok; }).length;
      A.enqueue('equip.check', {fields: f});
      if (hv) { m.hours = +hv; m.hoursAsOf = A.todayStr(); }
      if (bad) setLocalFlag(m, lvl, res.filter(function (x) { return !x.ok; }).map(function (x) { return x.note || x.name + ' - not OK'; }).join('; '));
      after(bad ? 'Saved \u2013 flagged for everyone and Bob has a repair task' : 'All OK \u2013 saved');
    });
    wirePhotos('pc-ph', photos);
    var pcLevel = wireLevels('pc-lvl');
    if (m.hours !== null && m.hours !== undefined && $('#pc-h')) $('#pc-h').value = m.hours;
    Array.prototype.forEach.call(document.querySelectorAll('[data-pc]'), function (b) {
      b.onclick = function (e) {
        e.stopPropagation();
        var i = b.getAttribute('data-pc'), bad = b.getAttribute('data-bad') !== '1';
        b.setAttribute('data-bad', bad ? '1' : '0'); b.textContent = bad ? 'NOT OK' : 'OK';
        b.className = 'chip' + (bad ? '' : ' on'); b.style.background = bad ? 'var(--red)' : ''; b.style.color = bad ? '#000' : '';
        $('#pc-n' + i).style.display = bad ? 'block' : 'none'; if (bad) $('#pc-n' + i).focus();
        $('#pc-lvlbox').style.display = document.querySelector('[data-pc][data-bad="1"]') ? 'block' : 'none';
      };
    });
  }

  function problemForm(m) {
    var photos = [];
    A.sheet('<h2>Problem: ' + esc(m.model) + '</h2><label>What\u2019s wrong?</label><textarea id="pr-t" placeholder="Tap the mic and describe it"></textarea>' +
      '<label>How bad is it?</label>' + levelPicker('pr-lvl', '') + hoursField(m, 'pr-h') + photoInput('pr-ph') +
      '<div class="btns"><button class="btn" data-act="x">Cancel</button><button class="btn primary" data-act="save">Send</button></div>', function (act) {
      if (act !== 'save') return A.closeSheet();
      var t = $('#pr-t').value.trim(); if (!t) return toast('Describe the problem');
      var lv = prLevel(); if (!lv) return toast('Pick how bad it is');
      A.enqueue('equip.problem', {fields: {machine: m.key, text: t, hours: $('#pr-h').value.trim(), level: lv, down: lv === 'DOWN', photos: photos, clientId: A.uid()}});
      setLocalFlag(m, lv, t);
      after('Sent \u2013 flagged for everyone (Spencer, Hanna, Bob, Will)');
    });
    wirePhotos('pr-ph', photos);
    var prLevel = wireLevels('pr-lvl');
  }

  function levelForm(m) {
    A.sheet('<h2>' + esc(m.model) + '</h2><div class="sub">' + esc(lastNote(m.statusNote)) + '</div><label>How bad is it now?</label>' + levelPicker('lv-lvl', m.status) +
      '<div class="btns"><button class="btn" data-act="x">Cancel</button><button class="btn primary" data-act="save">Save</button></div>', function (act) {
      if (act !== 'save') return A.closeSheet();
      var lv = get(); if (!lv || lv === m.status) return A.closeSheet();
      A.enqueue('equip.flag', {fields: {machine: m.key, level: lv}});
      m.status = lv;
      var f = (A.S.data.flags || []).filter(function (x) { return x.key === m.key; })[0]; if (f) f.status = lv;
      var bm = (A.S.data.machines || []).filter(function (x) { return x.name === m.key; })[0]; if (bm) bm.status = lv;
      A.save(); A.renderFlags();
      after('Changed to ' + FL(lv).label + ' \u2013 everyone gets a heads-up');
    });
    var get = wireLevels('lv-lvl');
  }

  function issuesForm(m) {
    var issues = (m.issues || []).slice().sort(function (a, b) { return RANK[b.level] - RANK[a.level]; });
    var pick = {}; issues.forEach(function (i) { pick[i.id] = i.level; });
    var OPTS = [['fixed', '\u2705', 'Fixed'], ['DOWN', '\u26d4', 'Critical'], ['Problem', '\u26a0\ufe0f', 'Broken, OK to run'], ['Watch', '\u2139\ufe0f', 'Be aware']];
    var html = '<h2>' + esc(m.model) + ': problems</h2><div class="sub">Mark what\u2019s fixed. Anything left stays on Bob\u2019s list at the level you pick.</div>' +
      issues.map(function (i) {
        return '<div class="card" style="padding:10px"><div class="title" style="font-size:15px">' + esc(i.text) + '</div>' +
          '<div class="sub">' + esc([i.by, i.date].filter(Boolean).join(' ')) + '</div><div class="chips" data-iss="' + esc(i.id) + '" style="flex-wrap:wrap;margin-top:6px">' +
          OPTS.map(function (o) { return '<button class="chip' + (o[0] === i.level ? ' on' : '') + '" data-opt="' + o[0] + '">' + o[1] + ' ' + o[2] + '</button>'; }).join('') + '</div></div>';
      }).join('') +
      '<div id="is-sum" class="card" style="margin-top:8px"></div>' +
      '<label>What was done? <span class="sub">(needed if anything is fixed)</span></label><textarea id="is-n" placeholder="Tap the mic: Will aired up the back left tire"></textarea>' +
      // Spencer 12/10: what the fix cost, so it shows on the machine (receipts tagged to the machine count already)
      '<div class="two"><div><label>Parts $ <span class="sub">(no receipt)</span></label><input id="is-pc" type="number" inputmode="decimal" step="0.01" min="0" placeholder="0"></div>' +
      '<div><label>Hours on it</label><input id="is-lh" type="number" inputmode="decimal" step="0.25" min="0" placeholder="0"></div></div>' +
      '<div class="sub">If you turned in a receipt for the part, leave Parts $ blank. Hours already clocked to Shop / Yard on this machine count on their own.</div>' + hoursField(m, 'is-h') +
      '<div class="btns"><button class="btn" data-act="x">Cancel</button><button class="btn ok" data-act="save" id="is-save">Save</button></div>';
    function result() {
      var lv = 'In Service';
      issues.forEach(function (i) { var a = pick[i.id]; if (a !== 'fixed' && RANK[a] > RANK[lv]) lv = a; });
      return lv;
    }
    function summary() {
      var lv = result(), left = issues.filter(function (i) { return pick[i.id] !== 'fixed'; }).length;
      $('#is-sum').className = 'card' + (FL(lv) ? ' ' + FL(lv).cls : '');
      $('#is-sum').innerHTML = '<b>Machine will be: ' + (lv === 'In Service' ? '\u2705 In service' : FL(lv).ic + ' ' + esc(FL(lv).label)) + '</b>' +
        (left ? '<div class="sub" style="color:#ddd">' + left + ' problem' + (left > 1 ? 's' : '') + ' stay' + (left > 1 ? '' : 's') + ' open for Bob</div>' : '');
      $('#is-save').textContent = lv === 'In Service' ? '\u2705 Back in service' : lv === 'DOWN' ? 'Save (still critical)' : '\u2705 OK to run \u2013 save';
    }
    A.sheet(html, function (act) {
      if (act !== 'save') return A.closeSheet();
      var changes = issues.filter(function (i) { return pick[i.id] !== i.level; }).map(function (i) { return {id: i.id, action: pick[i.id]}; });
      var note = $('#is-n').value.trim(), hv = $('#is-h').value.trim();
      if (!changes.length && !hv) return A.closeSheet();
      if (changes.some(function (c) { return c.action === 'fixed'; }) && !note) { $('#is-n').focus(); return toast('Say what was done'); }
      var pc = $('#is-pc').value.trim(), lh = $('#is-lh').value.trim();
      if ((pc && !(+pc >= 0)) || (lh && !(+lh >= 0))) return toast('Parts $ and hours must be numbers');
      A.enqueue('equip.issues', {fields: {machine: m.key, issues: changes, note: note, hours: hv, partsCost: pc, laborHrs: lh, clientId: A.uid()}});
      var lv = result();
      m.issues = issues.filter(function (i) { return pick[i.id] !== 'fixed'; }).map(function (i) { i.level = pick[i.id]; return i; });
      m.status = lv; m.statusNote = m.issues.map(function (i) { return (i.by ? i.by + ' ' : '') + i.date + ': ' + i.text; }).join(' | ');
      if (hv) { m.hours = +hv; m.hoursAsOf = A.todayStr(); }
      var fl = A.S.data.flags || (A.S.data.flags = []);
      if (lv === 'In Service') A.S.data.flags = fl.filter(function (x) { return x.key !== m.key; });
      else fl.forEach(function (x) { if (x.key === m.key) { x.status = lv; x.note = m.statusNote; } });
      var bm = (A.S.data.machines || []).filter(function (x) { return x.name === m.key; })[0]; if (bm) bm.status = lv;
      A.save(); A.renderFlags();
      after(lv === 'In Service' ? 'Back in service \u2013 everyone gets a heads-up' : 'Saved \u2013 ' + FL(lv).label.toLowerCase());
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-iss]'), function (box) {
      box.onclick = function (e) {
        var b = e.target.closest('[data-opt]'); if (!b) return; e.stopPropagation();
        pick[box.getAttribute('data-iss')] = b.getAttribute('data-opt');
        Array.prototype.forEach.call(box.querySelectorAll('.chip'), function (x) { x.classList.toggle('on', x === b); });
        summary();
      };
    });
    summary();
  }

  function serviceForm(m) {
    var repairs = (EQ.hist[m.key] && EQ.hist[m.key].repairs || []).filter(function (r) { return r.phase === 'Equipment Repair'; });
    A.sheet('<h2>Back in service: ' + esc(m.model) + '</h2>' +
      '<div class="sub">' + esc(lastNote(m.statusNote)) + '</div>' +
      '<label>What fixed it?</label><textarea id="bs-n" placeholder="Tap the mic: replaced the hydraulic hose, no more leak"></textarea>' + hoursField(m, 'bs-h') +
      (repairs.length ? '<label style="display:flex;gap:8px;align-items:center;color:var(--text)"><input type="checkbox" id="bs-close" checked style="width:auto"> Close the repair task' + (repairs.length > 1 ? 's' : '') +
        ' (' + esc(repairs.map(function (r) { return r.task.replace(/^Fix [^:]+: /, ''); }).join('; ').slice(0, 90)) + ')</label>' : '') +
      '<div class="sub">For parts and labor, also use Log service / repair.</div>' +
      '<div class="btns"><button class="btn" data-act="x">Cancel</button><button class="btn ok" data-act="save">Back in service</button></div>', function (act) {
      if (act !== 'save') return A.closeSheet();
      var note = $('#bs-n').value.trim(); if (!note) return toast('Say what fixed it');
      var hv = $('#bs-h').value.trim();
      A.enqueue('equip.service', {fields: {machine: m.key, note: note, hours: hv, closeRepairs: !!($('#bs-close') && $('#bs-close').checked), clientId: A.uid()}});
      m.status = 'In Service'; m.statusNote = ''; if (hv) { m.hours = +hv; m.hoursAsOf = A.todayStr(); }
      A.S.data.flags = (A.S.data.flags || []).filter(function (x) { return x.key !== m.key; });
      var bm = (A.S.data.machines || []).filter(function (x) { return x.name === m.key; })[0]; if (bm) bm.status = 'In Service';
      A.save(); A.renderFlags();
      after('Back in service \u2013 everyone gets a heads-up');
    });
  }

  function logForm(m) {
    var photos = [], repairs = (EQ.hist[m.key] && EQ.hist[m.key].repairs) || [];
    var due = m.schedule.filter(function (d) { return d.state !== 'ok' || (d.left !== undefined && d.left <= 50); }).map(function (d) { return d.id; });
    var html = '<h2>Log: ' + esc(m.model) + '</h2>' +
      '<label>Type</label><select id="sl-type"><option>Scheduled service</option><option>Repair</option><option>Winter rebuild</option><option>Inspection</option><option>Other</option></select>' +
      '<div class="two"><div><label>Date</label><input type="date" id="sl-date" value="' + A.usToIso(A.todayStr()) + '"></div><div>' + hoursField(m, 'sl-h') + '</div></div>' +
      (m.schedule.length ? '<label>Services done (resets their countdown)</label>' + m.schedule.slice().sort(function (a, b) { return (a.every || 0) - (b.every || 0); }).map(function (d) {
        return '<label style="color:var(--text);margin:6px 2px"><input type="checkbox" class="sl-int" value="' + esc(d.id) + '" style="width:auto"' + (due.indexOf(d.id) >= 0 ? ' checked' : '') + '> ' +
          (d.every ? fmtH(d.every) + '-hr' : '') + (d.months ? ' / ' + d.months + '-month' : '') + ' <span class="sub">' + esc(d.service.slice(0, 70)) + '\u2026</span></label>';
      }).join('') : '') +
      (repairs.length ? '<label>Closes this repair</label><select id="sl-rep"><option value="">(none)</option>' + repairs.map(function (r) {
        return '<option value="' + esc(r.id) + '">' + esc(r.task.slice(0, 80)) + '</option>'; }).join('') + '</select>' : '') +
      '<label>What was done</label><textarea id="sl-what" placeholder="Tap the mic and talk it through"></textarea>' +
      '<label>Parts used (one per line: part #, qty, vendor)</label><textarea id="sl-parts" style="min-height:70px" placeholder="1R-1807 oil filter x1, NAPA"></textarea>' +
      '<div class="two"><div><label>Parts cost $</label><input id="sl-cost" inputmode="decimal"></div><div><label>Labor hrs</label><input id="sl-labor" inputmode="decimal"></div></div>' +
      '<label>Notes</label><textarea id="sl-notes" style="min-height:60px"></textarea>' + photoInput('sl-ph') +
      '<div class="btns"><button class="btn" data-act="x">Cancel</button><button class="btn primary" data-act="save">Save</button></div>';
    A.sheet(html, function (act) {
      if (act !== 'save') return A.closeSheet();
      var ints = Array.prototype.filter.call(document.querySelectorAll('.sl-int'), function (c) { return c.checked; }).map(function (c) { return c.value; });
      var f = {machine: m.key, type: $('#sl-type').value, date: A.isoToUs($('#sl-date').value), hours: $('#sl-h').value.trim(), intervals: ints,
        repairTask: $('#sl-rep') ? $('#sl-rep').value : '', what: $('#sl-what').value.trim(), parts: $('#sl-parts').value.trim(),
        cost: $('#sl-cost').value.trim(), labor: $('#sl-labor').value.trim(), notes: $('#sl-notes').value.trim(), photos: photos, clientId: A.uid()};
      if (!f.what && !ints.length) return toast('Say what was done');
      if (ints.length && !f.hours) return toast('Add the hour meter so the countdown resets right');
      A.enqueue('equip.log', {fields: f});
      after('Logged' + (ints.length ? ' \u2013 countdown reset' : ''));
    });
    wirePhotos('sl-ph', photos);
    $('#sl-type').onchange = function () {
      var sched = $('#sl-type').value === 'Scheduled service';
      if (!sched) Array.prototype.forEach.call(document.querySelectorAll('.sl-int'), function (c) { c.checked = false; });
    };
  }

  // ---------- wiring ----------
  A.addTab({k: 'equip', n: 'Equipment', ic: A.svg('<path d="M3 17h13M5 17V9h7l3 4h4v4M7 20a2 2 0 1 0 0-.01M17 20a2 2 0 1 0 0-.01M12 9V5h3"/>'),
    render: function () { render(); },
    fab: function () {
      if (!EQ.open && eqView() === 'fuel') return A.fuelUp();
      if (!EQ.list) return;
      if (EQ.open) return problemForm(machine(EQ.open));
      A.sheet('<h2>Which machine?</h2>' + EQ.list.map(function (m) {
        return '<button class="btn" style="width:100%;margin-bottom:8px" data-act="' + esc(m.key) + '">' + esc(m.model) + '</button>'; }).join(''),
        function (k) { A.closeSheet(); EQ.open = k; render(true); });
    }});

  A.openMachine = function (key) { EQ.open = key; A.navPush(); window.scrollTo(0, 0); render(); };
  A.curMachine = function () { return A.S.tab === 'equip' ? EQ.open : null; };
  A.setMachine = function (key) { EQ.open = key || null; };

  document.addEventListener('click', function (e) {
    if (A.S.tab !== 'equip') return;
    var vw = e.target.closest('[data-eqview]');
    if (vw) { ls.set('eqView', vw.getAttribute('data-eqview')); EQ.open = null; window.scrollTo(0, 0); return render(); }
    var mc = e.target.closest('[data-machine]');
    if (mc) { EQ.open = mc.getAttribute('data-machine'); A.navPush(); window.scrollTo(0, 0); return render(); }
    var b = e.target.closest('[data-eq]'); if (!b) return;
    var act = b.getAttribute('data-eq'), m = machine(EQ.open);
    if (act === 'back') { if (history.state && history.state.machine) return history.back(); EQ.open = null; return render(true); }
    if (!m) return;
    if (act === 'hours') return hoursForm(m);
    if (act === 'check') return checkForm(m);
    if (act === 'problem') return problemForm(m);
    if (act === 'log') return logForm(m);
    if (act === 'fuel') return A.fuelUp(m.key);
    if (act === 'ask') return A.openAsk({person: A.me().name, machine: m.key});
    if (act === 'issues') return issuesForm(m);
    if (act === 'service') return serviceForm(m);
    if (act === 'level') return levelForm(m);
  });
})();
