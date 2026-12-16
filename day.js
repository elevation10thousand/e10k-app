// "Your day" - clock-out / log hours / fix my day as a simple timeline (Spencer 12/15).
// Works with no Sam involvement: the phone builds the day's blocks and machine hours; the server checks and saves.
(function () {
  var A = window.E10K; if (!A) return;
  var $ = A.$, esc = A.esc, S = A.S;
  var SHOP = 'Shop / Yard';

  function to24(t) {   // '1:05 PM' -> '13:05'; '13:05' stays
    var m = /^(\d{1,2}):(\d{2})\s*([AP]M)?$/i.exec(String(t || '').trim()); if (!m) return '';
    var h = +m[1], ap = (m[3] || '').toUpperCase();
    if (ap === 'PM' && h < 12) h += 12; if (ap === 'AM' && h === 12) h = 0;
    return (h < 10 ? '0' : '') + h + ':' + m[2];
  }
  function mins(hm) { var p = String(hm || '').split(':'); return p.length === 2 ? +p[0] * 60 + +p[1] : NaN; }
  function hrsBetween(a, b) { var d = mins(b) - mins(a); if (d < 0) d += 1440; return Math.round(d / 60 * 100) / 100; }
  function r1(n) { return Math.round(n * 10) / 10; }
  function mach(n) { return A.mach(n); }
  function jobsList() { return (S.data.jobs || []).map(function (j) { return j.name; }); }
  function jobObj(n) { return (S.data.jobs || []).filter(function (j) { return j.name === n; })[0]; }

  // note words -> a machine they worked on (same list as the hours form)
  var FIX_WORDS = /\b(fix|fixed|fixing|repair|repaired|replace|replaced|hose|leak|take apart|took apart|tear down|wash|washed|service|serviced|change|changed|tire|install|installed|block heater|grease|weld|welded|broke|broken|starter|battery|seal|swivel|tracks?|filter|oil)\b/i;
  var MACH_WORDS = [[/\bbob ?cat\b|\bmini ?ex/i, 'Bobcat Excavator'], [/\bskid ?steer\b|\bskidsteer\b|\b287/i, 'CAT 287C'], [/\bhaul truck\b|\bhall truck\b|\bvolvo\b|\ba35\b/i, 'Volvo A35'],
    [/\bdozer\b|\bd6/i, 'CAT D6N'], [/\b330\b|\b3:30\b/i, '330BL'], [/\bpc ?78\b/i, 'PC78'], [/\bpc ?88\b/i, 'PC88'], [/\bloader\b|\b950/i, 'CAT 950G'], [/\b908/i, 'CAT 908M'],
    [/\bgodwin\b|\bpump\b/i, 'Godwin Pump'], [/\bf ?700\b|\bdump truck\b/i, 'Ford F700'], [/\bbomag\b|\bcompactor\b|\broller\b/i, 'Bomag Compactor'], [/\bkubota\b/i, 'Kubota']];
  function fixGuess(text) {
    if (!FIX_WORDS.test(text || '')) return '';
    var have = (S.data.machines || []).map(function (x) { return x.name; }), best = '', at = 1e9;
    MACH_WORDS.forEach(function (w) { var i = String(text).search(w[0]); if (i >= 0 && i < at && have.indexOf(w[1]) >= 0) { at = i; best = w[1]; } });
    return best;
  }
  // note words -> another job they worked at
  var STOP = {shop: 1, yard: 1, general: 1, office: 1, house: 1, cabin: 1, barndo: 1, driveway: 1, remodel: 1, replacement: 1, ranch: 1, springs: 1, home: 1, roads: 1,
    trails: 1, leachfield: 1, culvert: 1, install: 1, repair: 1, phase: 1, water: 1, property: 1, building: 1, garage: 1};
  function jobGuess(text, have) {
    var t = String(text || '').toLowerCase(), hit = '';
    var mine = have.join(' ').toLowerCase();   // "troutdale" while on Troutdale Barndo isn't another job
    jobsList().forEach(function (j) {
      if (hit || have.indexOf(j) >= 0 || j === SHOP || /General \/ Office/.test(j)) return;
      var words = j.toLowerCase().split(/[^a-z0-9]+/).filter(function (w) { return w.length >= 5 && !STOP[w]; });
      if (words.some(function (w) { return mine.indexOf(w) < 0 && (new RegExp('\\b' + w + '\\b').test(t) || t.replace(/\s+/g, '').indexOf(w) >= 0); })) hit = j;   // "air strip"
    });
    return hit;
  }
  // "started hauling at 1:00 p.m." / "around 1 o'clock" / "till 1" -> '13:00'
  function timeGuess(text, from, to) {
    var re = /(\d{1,2}):(\d{2})\s*(a\.?\s?m|p\.?\s?m)?|(\d{1,2})\s*(a\.?\s?m\.?|p\.?\s?m\.?|o['\u2019]?\s?clock)|\b(?:till|until|til|around|at|about)\s+(\d{1,2})\b(?!\s*(?:hours?|hrs?|min|ft|feet|gal))/ig, m;
    while ((m = re.exec(String(text || '')))) {
      var h = +(m[1] || m[4] || m[6]), mm = +(m[2] || 0), ap = String(m[3] || m[5] || '').toLowerCase();
      if (!(h >= 1 && h <= 12) && !(h >= 13 && h <= 23)) continue;
      if (/p/.test(ap) && h < 12) h += 12; else if (!/a/.test(ap) && h < 7) h += 12;
      var hm = (h < 10 ? '0' : '') + h + ':' + (mm < 10 ? '0' : '') + mm;
      if ((!from || mins(hm) > mins(from)) && (!to || mins(hm) < mins(to))) return hm;
    }
    return '';
  }

  var st = null;
  function blankBlock(job) { return {at: '', job: job || '', fix: '', sec: job ? A.ls.get('lastSec:' + job, '') : '', secNew: '', cat: job ? A.ls.get('lastCat:' + job, '') : ''}; }

  /** opts: {clock: S.data.clock} | {fix: date} | {} (log hours after the fact) */
  function dayForm(opts) {
    opts = opts || {};
    var m = A.me(), ck = opts.clock;
    st = {mode: ck ? 'clock' : opts.fix ? 'fix' : 'new', clockId: ck ? ck.id : '', date: ck ? ck.date : opts.fix || A.todayStr(), person: m.name,
      start: ck ? to24(ck.start) : '07:00', end: A.nowHM(), blocks: [blankBlock(ck ? ck.job : A.ls.get('lastJob', ''))], machines: {}, asked: false, extra: {}};
    if (st.mode === 'fix') prefillFix(); else st.blocks[0].fix = '';
    (S.data.mlogOpen || []).forEach(function (l) {   // machines already running for me (Equipment tab start)
      if (l.operator === m.name && !st.machines[l.machine]) st.machines[l.machine] = {end: '', hours: '', job: '', start: l.meterStart, open: true};
    });
    var title = st.mode === 'clock' ? 'Clock out \u2013 your day' : st.mode === 'fix' ? 'Fix your day \u2013 ' + st.date : 'Log hours';
    A.sheet('<h2>' + esc(title) + '</h2>' +
      (st.mode === 'new' && m.owner ? '<label>Who</label><select id="dy-person">' + A.options(S.data.people, m.name) + '</select>' : '') +
      (st.mode === 'new' ? '<label>Date</label><input type="date" id="dy-date" value="' + A.usToIso(st.date) + '">' : '') +
      '<div id="dy-err"></div><div id="dy-box"></div>' +
      '<label>What you did today</label><textarea id="dy-work" placeholder="Talk or type. Say when you switched: \u201cFixed the haul truck till 1, then hauled dirt at the airstrip\u201d"></textarea>' +
      '<div id="dy-warn"></div>' +
      '<div class="btns"><button class="btn" data-act="x">Cancel</button><button class="btn primary" data-act="save">Save</button></div>', function (act) {
      if (act !== 'save') return A.closeSheet();
      save();
    });
    if (st.mode === 'fix' && st.work) $('#dy-work').value = st.work;
    draw();
    var body = $('#sheet-body');
    body.addEventListener('click', onClick);
    body.addEventListener('change', onChange);
    body.addEventListener('input', onInput);
  }

  function prefillFix() {
    var me = st.person, es = (S.hours || []).filter(function (h) { return h.person === me && h.date === st.date && h.end; })
      .sort(function (a, b) { return mins(to24(a.start)) - mins(to24(b.start)); });
    if (!es.length) return;
    st.start = to24(es[0].start); st.end = to24(es[es.length - 1].end); st.work = es[0].work || '';
    st.blocks = es.map(function (e, i) {
      var b = blankBlock(e.job); b.at = i ? to24(e.start) : ''; b.fix = e.workedOn || ''; b.sec = e.section || b.sec; b.cat = e.category || b.cat; return b;
    });
    var ls = (S.mlogs || []).filter(function (x) { return x.operator === me && x.date === st.date && x.status !== 'Cancelled'; });
    ls.forEach(function (x) {
      var o = st.machines[x.machine] || (st.machines[x.machine] = {end: '', hours: '', job: '', start: x.meterStart, fixed: true});
      if (x.meterStart !== '' && (o.start === '' || +x.meterStart < +o.start)) o.start = x.meterStart;
      if (x.meterEnd !== '' && (o.end === '' || +x.meterEnd > +o.end)) o.end = x.meterEnd;
      if (!mach(x.machine) || !mach(x.machine).meter) o.hours = (+o.hours || 0) + (+x.hours || 0);
      if (x.job === SHOP) st.extra[x.machine] = 'repair'; else o.job = x.job;
    });
  }

  function dayJobs() { var out = []; st.blocks.forEach(function (b) { if (b.job && out.indexOf(b.job) < 0) out.push(b.job); }); return out; }
  function blockSpans() {   // [{job, start, end, hrs}]
    return st.blocks.map(function (b, i) {
      var s = i ? b.at : st.start, e = i < st.blocks.length - 1 ? st.blocks[i + 1].at : st.end;
      return {job: b.job, start: s, end: e, hrs: s && e ? hrsBetween(s, e) : 0};
    });
  }

  function jobSelect(i, val) {
    return '<select data-dj="' + i + '" style="flex:1;min-width:0">' + '<option value="">Pick the job</option>' +
      jobsList().map(function (j) { return '<option' + (j === val ? ' selected' : '') + '>' + esc(j) + '</option>'; }).join('') + '</select>';
  }
  function extras(b, i) {
    var h = '';
    if (b.job === SHOP) h += '<div class="row" style="gap:8px;margin-top:6px;align-items:center"><span class="sub" style="flex:none">Fixing a machine?</span>' +
      '<select data-df="' + i + '" style="flex:1;min-width:0"><option value="">No</option>' +
      (S.data.machines || []).map(function (x) { return '<option' + (x.name === b.fix ? ' selected' : '') + '>' + esc(x.name) + '</option>'; }).join('') + '</select></div>';
    var secs = b.job ? (S.data.jobSections || {})[b.job] || [] : [], j = jobObj(b.job);
    if (secs.length) h += '<select data-ds="' + i + '" style="margin-top:6px"><option value="">Which part of the job?</option>' +
      secs.map(function (x) { return '<option' + (x === b.sec ? ' selected' : '') + '>' + esc(x) + '</option>'; }).join('') +
      '<option value="__none"' + (b.sec === '__none' ? ' selected' : '') + '>Not sure / general</option><option value="__new"' + (b.sec === '__new' ? ' selected' : '') + '>+ New part of the job\u2026</option></select>' +
      (b.sec === '__new' ? '<input data-dsn="' + i + '" maxlength="60" placeholder="e.g. Spillway rock" value="' + esc(b.secNew) + '" style="margin-top:6px">' : '');
    else if (j && j.cats && j.cats.length) h += '<select data-dc="' + i + '" style="margin-top:6px"><option value="">What part of the job?</option>' +
      j.cats.map(function (x) { return '<option' + (x === b.cat ? ' selected' : '') + '>' + esc(x) + '</option>'; }).join('') + '</select>';
    return h;
  }

  function draw() {
    var sp = blockSpans(), h = '<div class="card" style="padding:10px 12px">';
    st.blocks.forEach(function (b, i) {
      h += '<div style="' + (i ? 'border-top:1px solid #ffffff22;margin-top:10px;padding-top:10px' : '') + '">' +
        '<div class="row" style="gap:8px;align-items:center"><span style="flex:none;font-weight:600">' + (i ? 'Switched at' : 'Started') + '</span>' +
        '<input type="time" data-dt="' + i + '" value="' + esc(i ? b.at : st.start) + '" style="flex:none;width:8.6em">' +
        (i ? '<button class="chip" data-ddel="' + i + '" style="margin-left:auto">\u2715</button>' : '') + '</div>' +
        '<div class="row" style="gap:8px;align-items:center;margin-top:6px"><span class="sub" style="flex:none">' + (i ? 'to' : 'at') + '</span>' + jobSelect(i, b.job) + '</div>' +
        extras(b, i) +
        (sp[i].hrs ? '<div class="sub" style="margin-top:4px">' + esc(A.to12(sp[i].start)) + ' \u2013 ' + esc(A.to12(sp[i].end || '')) + ' \u00b7 ' + sp[i].hrs + ' hrs</div>' : '') + '</div>';
    });
    h += '<button class="btn" data-dadd="1" style="width:100%;margin-top:10px">+ I switched jobs</button>' +
      '<div class="row" style="gap:8px;align-items:center;margin-top:10px"><span style="flex:none;font-weight:600">Done at</span><input type="time" id="dy-end" value="' + esc(st.end) + '" style="flex:none;width:8.6em">' +
      '<span class="sub">' + (st.start && st.end ? hrsBetween(st.start, st.end) + ' hrs total' : '') + '</span></div></div>';
    // machines
    var names = (S.data.machines || []).map(function (x) { return x.name; }), jobs = dayJobs().filter(function (j) { return j !== SHOP; });
    h += '<label>Machines you ran today <span class="sub">(only the ones you ran)</span></label><div class="chips" style="flex-wrap:wrap">' +
      names.map(function (n) { return '<button class="chip' + (st.machines[n] ? ' on' : '') + '" data-dm="' + esc(n) + '">' + esc(n) + '</button>'; }).join('') + '</div>';
    Object.keys(st.machines).forEach(function (n) {
      var o = st.machines[n], mc = mach(n) || {}, start = startOf(n);
      var other = (S.mlogs || []).filter(function (x) { return x.machine === n && x.date === st.date && x.operator !== st.person && x.status !== 'Cancelled'; })[0];
      h += '<div class="card" style="padding:10px 12px"><div class="title" style="font-size:15px">' + esc(n) + '</div>';
      if (mc.meter !== false) h += '<div class="row" style="gap:8px;align-items:center"><span style="flex:none">Meter now</span><input data-dme="' + esc(n) + '" inputmode="decimal" value="' + esc(o.end) + '" style="flex:1"></div>' +
        '<div class="sub">' + (o.open ? '\ud83d\udfe2 running since ' + esc(start) : start !== '' && start !== null && start !== undefined ? 'Last reading ' + esc(start) + (mc.hoursAsOf ? ' (' + esc(mc.hoursAsOf) + ')' : '') : 'No reading on file \u2013 Spencer will check') +
        (o.end !== '' && start !== '' && !isNaN(+o.end - +start) ? ' \u00b7 <b>' + r1(+o.end - +start) + ' hrs</b>' : '') + '</div>';
      else h += '<div class="row" style="gap:8px;align-items:center"><span style="flex:none">Hours on it</span><input data-dmh="' + esc(n) + '" inputmode="decimal" value="' + esc(o.hours) + '" style="flex:1"></div>';
      if (other) h += '<div class="sub" style="color:#ffd27a">' + esc(other.operator) + ' already logged it today' + (other.meterEnd ? ' (to ' + esc(other.meterEnd) + ')' : '') + '. Only add it if you ran it after that.</div>';
      if (jobs.length > 1) h += '<div class="row" style="gap:8px;align-items:center;margin-top:6px"><span class="sub" style="flex:none">Used at</span><select data-dmj="' + esc(n) + '" style="flex:1"><option value="">Pick</option>' +
        jobs.map(function (j) { return '<option' + (j === o.job ? ' selected' : '') + '>' + esc(j) + '</option>'; }).join('') + '</select></div>';
      h += '<div data-dmq="' + esc(n) + '"></div></div>';
    });
    $('#dy-box').innerHTML = h;
  }
  function startOf(n) {
    var o = st.machines[n] || {}, mc = mach(n) || {};
    if (o.start !== undefined && o.start !== '' && (o.open || o.fixed)) return o.start;
    return mc.hours === null || mc.hours === undefined ? '' : mc.hours;
  }

  function onClick(e) {
    var t = e.target.closest && e.target.closest('[data-dadd],[data-ddel],[data-dm],[data-dq],[data-dw]'); if (!t) return;
    e.preventDefault();
    if (t.hasAttribute('data-dadd')) {
      var last = blockSpans()[st.blocks.length - 1];
      var b = blankBlock(''); b.at = timeGuess($('#dy-work').value, last.start, st.end) || '';
      st.blocks.push(b); draw(); var el = document.querySelector('[data-dt="' + (st.blocks.length - 1) + '"]'); if (el && !b.at) el.focus();
    } else if (t.hasAttribute('data-ddel')) { st.blocks.splice(+t.getAttribute('data-ddel'), 1); draw(); }
    else if (t.hasAttribute('data-dm')) {
      var n = t.getAttribute('data-dm');
      if (st.machines[n]) delete st.machines[n]; else st.machines[n] = {end: '', hours: '', job: ''};
      draw(); var inp = document.querySelector('[data-dme="' + n + '"],[data-dmh="' + n + '"]'); if (inp && st.machines[n]) inp.focus();
    } else if (t.hasAttribute('data-dq')) {   // answer to "the other N hrs were..."
      st.extra[t.getAttribute('data-dq')] = t.getAttribute('data-dv'); save();
    } else if (t.hasAttribute('data-dw')) {   // yellow note actions
      var a = t.getAttribute('data-dw'), v = t.getAttribute('data-dv');
      if (a === 'addjob') { var nb = blankBlock(v); nb.at = timeGuess($('#dy-work').value, st.start, st.end); st.blocks.push(nb); }
      if (a === 'markfix') { st.blocks.forEach(function (b) { if (b.job === SHOP && !b.fix) b.fix = v; }); }
      if (a === 'addfix') { var fb = blankBlock(SHOP); fb.fix = v; fb.at = timeGuess($('#dy-work').value, st.start, st.end); st.blocks.push(fb); }
      t.closest('.card').remove(); sortBlocks(); draw();
    }
  }
  function sortBlocks() {   // keep changes in time order (blank times stay last)
    var first = st.blocks[0], rest = st.blocks.slice(1);
    rest.sort(function (a, b) { return (a.at ? mins(a.at) : 1e9) - (b.at ? mins(b.at) : 1e9); });
    st.blocks = [first].concat(rest);
  }
  function onChange(e) {
    var t = e.target, i; unRed(t);
    if (t.hasAttribute('data-dj')) { i = +t.getAttribute('data-dj'); var b = st.blocks[i]; b.job = t.value; b.fix = ''; b.sec = A.ls.get('lastSec:' + b.job, ''); b.cat = A.ls.get('lastCat:' + b.job, ''); draw(); }
    else if (t.hasAttribute('data-dt')) { i = +t.getAttribute('data-dt'); if (i) st.blocks[i].at = t.value; else st.start = t.value; if (i) sortBlocks(); draw(); }
    else if (t.id === 'dy-end') { st.end = t.value; draw(); }
    else if (t.hasAttribute('data-df')) st.blocks[+t.getAttribute('data-df')].fix = t.value;
    else if (t.hasAttribute('data-ds')) { st.blocks[+t.getAttribute('data-ds')].sec = t.value; draw(); }
    else if (t.hasAttribute('data-dc')) st.blocks[+t.getAttribute('data-dc')].cat = t.value;
    else if (t.hasAttribute('data-dmj')) { st.machines[t.getAttribute('data-dmj')].job = t.value; delete st.extra[t.getAttribute('data-dmj')]; }
    else if (t.hasAttribute('data-dme')) { st.machines[t.getAttribute('data-dme')].end = t.value.trim(); delete st.extra[t.getAttribute('data-dme')]; draw(); }
  }
  function onInput(e) {
    var t = e.target; unRed(t);
    if (t.hasAttribute('data-dsn')) st.blocks[+t.getAttribute('data-dsn')].secNew = t.value;
    else if (t.hasAttribute('data-dmh')) st.machines[t.getAttribute('data-dmh')].hours = t.value.trim();
    else if (t.hasAttribute('data-dme')) st.machines[t.getAttribute('data-dme')].end = t.value.trim();
  }

  // Spencer 12/16: a red warning you can't miss when something required is blank
  function showErrs(errs) {
    clearErrs();
    errs.forEach(function (e) { var el = document.querySelector('#sheet-body ' + e[0]); if (el) { el.style.outline = '3px solid var(--red)'; el.style.outlineOffset = '1px'; el.setAttribute('data-dred', '1'); } });
    var box = $('#dy-err');
    box.innerHTML = '<div style="background:var(--red);color:#fff;border-radius:12px;padding:12px 14px;margin:6px 0 10px;font-weight:600">' +
      '\u26a0\ufe0f Fill in before saving:<ul style="margin:6px 0 0 18px;padding:0;font-weight:500">' +
      errs.map(function (e) { return '<li>' + esc(e[1]) + '</li>'; }).join('') + '</ul></div>';
    box.scrollIntoView({block: 'start'});
    var first = document.querySelector('#sheet-body ' + errs[0][0]);
    if (first) setTimeout(function () { first.scrollIntoView({block: 'center'}); }, 600);
    if (navigator.vibrate) try { navigator.vibrate([80, 60, 80]); } catch (x) {}
  }
  function clearErrs() {
    var box = $('#dy-err'); if (box) box.innerHTML = '';
    Array.prototype.forEach.call(document.querySelectorAll('#sheet-body [data-dred]'), function (el) { el.style.outline = ''; el.removeAttribute('data-dred'); });
  }
  function unRed(el) { if (el && el.getAttribute && el.getAttribute('data-dred')) { el.style.outline = ''; el.removeAttribute('data-dred'); } }

  function warnCard(html) { return '<div class="card" style="border:2px solid #ffd27a;padding:10px 12px;margin-top:8px">' + html + '</div>'; }

  function save() {
    var m = A.me(), work = $('#dy-work').value.trim();
    if (st.mode === 'new') { st.date = A.isoToUs($('#dy-date').value); if ($('#dy-person')) st.person = $('#dy-person').value; }
    var errs = [];
    function need(sel, msg) { errs.push([sel, msg]); }
    if (!st.start) need('[data-dt="0"]', 'When you started');
    if (!st.end) need('#dy-end', 'When you finished');
    var sp = blockSpans();
    for (var i = 0; i < st.blocks.length; i++) {
      var b = st.blocks[i];
      if (!b.job) need('[data-dj="' + i + '"]', i ? 'The job you switched to' : 'The job you started at');
      if (i && !b.at) need('[data-dt="' + i + '"]', 'What time you switched jobs');
      else if (i && st.start && st.end && (mins(b.at) <= mins(sp[i - 1].start) || hrsBetween(st.start, b.at) >= hrsBetween(st.start, st.end))) need('[data-dt="' + i + '"]', 'Switch time has to be between your start and finish');
      var secs = (S.data.jobSections || {})[b.job] || [], j = jobObj(b.job);
      if (secs.length && !b.sec) need('[data-ds="' + i + '"]', 'Which part of ' + b.job + ' (or Not sure)');
      if (b.sec === '__new' && !b.secNew.trim()) need('[data-dsn="' + i + '"]', 'Name the new part of the job');
      if (!secs.length && j && j.cats && j.cats.length && !b.cat) need('[data-dc="' + i + '"]', 'What part of ' + b.job);
    }
    if (!work) need('#dy-work', 'What you did today');
    var jobs = dayJobs(), nonShop = jobs.filter(function (x) { return x !== SHOP; }), hasShop = jobs.indexOf(SHOP) >= 0;
    // machines -> lines
    var lines = [], warn = '';
    var names = Object.keys(st.machines);
    for (var k = 0; k < names.length; k++) {
      var n = names[k], o = st.machines[n], mc = mach(n) || {}, start = startOf(n);
      var job = nonShop.length === 1 ? nonShop[0] : nonShop.length ? o.job : SHOP;
      if (!job) { need('[data-dmj="' + n + '"]', 'Where you used the ' + n); continue; }
      if (mc.meter === false) {
        if (!(+o.hours > 0)) { need('[data-dmh="' + n + '"]', 'Hours on the ' + n); continue; }
        lines.push({machine: n, hours: +o.hours, job: job}); continue;
      }
      if (o.end === '' && o.open) continue;   // still running: leave it open
      if (o.end === '' || isNaN(+o.end)) { need('[data-dme="' + n + '"]', 'The ' + n + ' meter reading now'); continue; }
      if (start === '' || isNaN(+start)) { lines.push({machine: n, meterEnd: +o.end, job: job, note: 'no earlier reading on file'}); continue; }
      var hrs = r1(+o.end - +start);
      if (hrs < 0) { need('[data-dme="' + n + '"]', n + ' meter is lower than the last reading (' + start + ') \u2013 check it'); continue; }
      if (hrs === 0) { delete st.machines[n]; continue; }
      var span = sp.filter(function (x) { return x.job === job; }).reduce(function (a, x) { return a + x.hrs; }, 0);
      if (job !== SHOP && hrs > span + 0.25) {
        var ex = st.extra[n], other = r1(hrs - span);
        if (!ex) {
          warn += warnCard('<b>' + esc(n) + ': ' + hrs + ' hrs on the meter, but you were at ' + esc(job) + ' ' + r1(span) + ' hrs.</b><div class="sub">The other ' + other + ' hrs were:</div>' +
            '<div class="chips" style="flex-wrap:wrap;margin-top:6px">' +
            (hasShop ? '<button class="chip" data-dq="' + esc(n) + '" data-dv="repair">Running during the repair</button>' : '') +
            '<button class="chip" data-dq="' + esc(n) + '" data-dv="job">Also at ' + esc(job) + '</button>' +
            '<button class="chip" data-dq="' + esc(n) + '" data-dv="other">Another day / not sure</button></div>');
          continue;
        }
        if (ex !== 'job') {
          var split = Math.round((+start + other) * 10) / 10;
          lines.push({machine: n, meterStart: +start, meterEnd: split, job: SHOP, note: ex === 'repair' ? 'ran during the repair' : 'ran another day or not sure (Spencer will check)'});
          lines.push({machine: n, meterStart: split, meterEnd: +o.end, job: job});
          continue;
        }
      }
      lines.push({machine: n, meterStart: +start, meterEnd: +o.end, job: job});
    }
    if (errs.length) return showErrs(errs);
    clearErrs();
    // note checks (asked once)
    if (!st.asked) {
      var gj = jobGuess(work, jobs);
      if (gj) warn += warnCard('Your note mentions <b>' + esc(gj) + '</b>. Did you work there today?<div class="chips" style="margin-top:6px"><button class="chip" data-dw="addjob" data-dv="' + esc(gj) + '">Yes \u2013 add it</button></div>');
      var gm = fixGuess(work);
      if (gm && !st.blocks.some(function (b) { return b.fix === gm; })) {
        var openShop = st.blocks.some(function (b) { return b.job === SHOP && !b.fix; });
        warn += warnCard('Your note says you worked on the <b>' + esc(gm) + '</b>.<div class="chips" style="margin-top:6px">' +
          (openShop ? '<button class="chip" data-dw="markfix" data-dv="' + esc(gm) + '">Shop time was fixing it</button>' : '<button class="chip" data-dw="addfix" data-dv="' + esc(gm) + '">Add shop time fixing it</button>') + '</div>');
      }
    }
    $('#dy-warn').innerHTML = warn;
    if (warn) { st.asked = true; $('#dy-warn').scrollIntoView({block: 'center'}); return A.toast('Check the yellow notes, then Save', 4000); }
    // send
    var blocks = st.blocks.map(function (b, i) {
      var o = {start: A.to12(sp[i].start), end: A.to12(sp[i].end), job: b.job};
      if (b.job === SHOP && b.fix) o.workedOn = b.fix;
      if (b.sec === '__new') { o.section = b.secNew.replace(/\s+/g, ' ').trim(); o.newSection = true; var js = S.data.jobSections || (S.data.jobSections = {}); (js[b.job] = js[b.job] || []).push(o.section); }
      else if (b.sec && b.sec !== '__none') o.section = b.sec;
      if (b.cat) o.category = b.cat;
      if (b.sec) A.ls.set('lastSec:' + b.job, b.sec === '__new' ? o.section : b.sec); if (b.cat) A.ls.set('lastCat:' + b.job, b.cat);
      return o;
    });
    var f = {date: st.date, work: work, blocks: blocks, machines: lines, clientId: A.uid()};
    if (st.mode === 'clock') f.id = st.clockId;
    if (st.mode === 'fix') f.replace = true;
    if (st.mode === 'new' && st.person !== m.name) f.person = st.person;
    A.ls.set('lastJob', blocks[blocks.length - 1].job);
    // show it right away on this phone
    if (st.mode === 'clock') S.data.clock = null;
    S.hours = (S.hours || []).filter(function (h) { return !(st.mode === 'clock' && h.id === st.clockId) && !(st.mode === 'fix' && h.person === st.person && h.date === st.date); });
    blocks.forEach(function (b) { S.hours.unshift({pending: true, person: st.person, date: st.date, job: b.job, start: b.start, end: b.end, total: hrsBetween(to24(b.start), to24(b.end)), work: work}); });
    lines.forEach(function (x) { var mc = mach(x.machine); if (mc && x.meterEnd !== undefined) mc.hours = Math.max(+mc.hours || 0, +x.meterEnd); });
    if (S.data.mlogOpen) S.data.mlogOpen = S.data.mlogOpen.filter(function (l) { return !(l.operator === st.person && lines.some(function (x) { return x.machine === l.machine; })); });
    A.enqueue('time.day', {fields: f});
    A.save(); A.closeSheet(); A.render();
    A.toast(st.mode === 'clock' ? 'Clocked out \u2013 ' + hrsBetween(st.start, st.end) + ' hrs' : st.mode === 'fix' ? 'Day fixed \u2013 Spencer and Hanna get a note' : 'Hours logged');
  }

  A.dayForm = dayForm;
  A._day = {timeGuess: timeGuess, jobGuess: jobGuess, fixGuess: fixGuess};   // for tests
})();
