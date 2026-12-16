// Calendar tab (Spencer 12/16): month view, tap a day for its list. Everyone sees and adds to the E10K Crew calendar
// ("I'll be gone", appointments); Spencer and Hanna also see their own Google calendars (read-only). Loaded on demand.
(function () {
  var A = window.E10K; if (!A) return;
  var $ = A.$, esc = A.esc, S = A.S;
  var WHO = {Spencer: '#4a90e2', Hanna: '#b06ab3', Bob: '#f5a623', Will: '#4caf50', Team: '#9e9e9e'};
  var CALC = {spencer: '#2f6fd0', contracting: '#8d6e63', realestate: '#e91e63', troutdale: '#009688', deadlines: '#f44336', deadlines2: '#f44336',
    family: '#fbc02d', hanna: '#9c4fa0', sam: '#607d8b'};
  var MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var C = {month: '', sel: '', data: {}, loading: false, hide: A.ls.get('calHide', {}) || {}};

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function fromYmd(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function today() { return ymd(new Date()); }
  function whoList(e) { return String(e.who || '').split(/\s*,\s*/).filter(String); }
  function color(e) { return e.cal === 'crew' ? WHO[whoList(e)[0]] || '#9e9e9e' : CALC[e.cal] || '#9e9e9e'; }
  function colors(e) { return e.cal === 'crew' ? whoList(e).map(function (n) { return WHO[n] || '#9e9e9e'; }) : [color(e)]; }
  function on(e) { return !C.hide[e.cal === 'crew' ? 'crew' : e.cal]; }
  function evsOn(day) {
    var m = C.data[C.month]; if (!m) return [];
    return m.events.filter(function (e) { return on(e) && e.start <= day && e.end >= day; })
      .sort(function (a, b) { return (a.allDay ? 0 : 1) - (b.allDay ? 0 : 1) || String(a.from || '').localeCompare(String(b.from || '')); });
  }
  function nice(d) { var x = fromYmd(d); return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][x.getDay()] + ' ' + (x.getMonth() + 1) + '/' + x.getDate(); }
  function when(e) {
    var span = e.start === e.end ? '' : nice(e.start) + ' \u2013 ' + nice(e.end);
    return e.allDay ? (span || 'All day') : (span ? span + ' \u00b7 ' : '') + A.to12(e.from) + ' \u2013 ' + A.to12(e.to);
  }

  function load(month, quiet) {
    C.loading = true;
    var cached = A.ls.get('cal:' + month, null); if (cached && !C.data[month]) C.data[month] = cached;
    if (!quiet) draw();
    A.api('cal.month', {fields: {month: month}}).then(function (r) {
      C.loading = false;
      if (r.ok) { C.data[month] = {events: r.events, missing: r.missing, people: r.people}; A.ls.set('cal:' + month, C.data[month]); }
      else if (r.error) C.err = r.error;
      if (S.tab === 'cal') draw();
    }).catch(function () { C.loading = false; if (S.tab === 'cal') draw(); });
  }

  function draw() {
    if (!C.month) { var t = new Date(); C.month = t.getFullYear() + '-' + pad(t.getMonth() + 1); C.sel = today(); }
    var p = C.month.split('-'), first = new Date(+p[0], +p[1] - 1, 1), start = new Date(first.getTime() - first.getDay() * 864e5);
    var h = '<div class="row" style="align-items:center;margin-bottom:8px"><button class="chip" data-cm="-1" style="font-size:20px;padding:4px 14px">\u2039</button>' +
      '<h2 class="grow" style="text-align:center;margin:0">' + MON[first.getMonth()] + ' ' + first.getFullYear() + '</h2>' +
      '<button class="chip" data-cm="1" style="font-size:20px;padding:4px 14px">\u203a</button></div>';
    // legend (owners can hide a calendar)
    var m = C.data[C.month], legend = [];
    if (A.me().owner) {
      legend.push(['crew', 'Crew', '#9e9e9e']);
      [['spencer', 'Spencer'], ['hanna', 'Hanna'], ['contracting', 'Contracting'], ['realestate', 'Real Estate'], ['troutdale', 'Troutdale Ranch'], ['deadlines', 'Deadlines'], ['family', 'Family'], ['sam', 'E10K Schedule']]
        .forEach(function (x) { legend.push([x[0], x[1], CALC[x[0]]]); });
      h += '<div class="chips" style="flex-wrap:wrap;margin-bottom:6px">' + legend.map(function (x) {
        return '<button class="chip' + (C.hide[x[0]] ? '' : ' on') + '" data-chide="' + x[0] + '" style="font-size:12px;padding:3px 8px"><span style="display:inline-block;width:8px;height:8px;border-radius:4px;background:' + x[2] + ';margin-right:4px"></span>' + esc(x[1]) + '</button>';
      }).join('') + '</div>';
    }
    h += '<div class="chips" style="flex-wrap:wrap;margin-bottom:8px;font-size:12px">' + ['Spencer', 'Hanna', 'Bob', 'Will'].map(function (n) {
      return '<span style="margin-right:10px"><span style="display:inline-block;width:8px;height:8px;border-radius:4px;background:' + WHO[n] + ';margin-right:4px"></span>' + n + '</span>'; }).join('') + '</div>';
    h += '<div style="display:grid;grid-template-columns:repeat(7,1fr);gap:2px;text-align:center">' +
      ['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(function (d) { return '<div class="sub" style="padding:2px 0">' + d + '</div>'; }).join('');
    for (var i = 0; i < 42; i++) {
      var d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i), k = ymd(d), inM = d.getMonth() === first.getMonth();
      var evs = evsOn(k), cs = []; evs.forEach(function (e) { cs = cs.concat(colors(e)); });
      var dots = cs.slice(0, 5).map(function (c) { return '<span style="display:inline-block;width:7px;height:7px;border-radius:4px;background:' + c + ';margin:0 1px"></span>'; }).join('');
      if (cs.length > 5) dots += '<span style="font-size:9px">+' + (cs.length - 5) + '</span>';
      h += '<div data-cd="' + k + '" style="min-height:48px;padding:4px 0;border-radius:8px;cursor:pointer;' + (inM ? '' : 'opacity:.4;') +
        (k === C.sel ? 'background:#ffffff22;outline:2px solid #9fd3ff;' : '') + '">' +
        '<div style="font-weight:' + (k === today() ? '800;color:#9fd3ff' : '500') + '">' + d.getDate() + '</div><div style="line-height:8px">' + dots + '</div></div>';
      if (i === 34 && new Date(start.getFullYear(), start.getMonth(), start.getDate() + 35).getMonth() !== first.getMonth()) break;
    }
    h += '</div>';
    // the selected day
    var list = evsOn(C.sel);
    h += '<h3 style="margin-top:14px">' + esc(nice(C.sel)) + (C.loading && !m ? ' <span class="sub">loading\u2026</span>' : '') + '</h3>';
    h += list.length ? list.map(function (e) {
      return '<div class="card" data-ce="' + esc(e.id) + '|' + esc(e.cal) + '|' + esc(e.start) + '" style="border-left:6px solid ' + color(e) + ';cursor:pointer">' +
        '<div class="title">' + esc(e.title) + (e.pending ? ' <span class="pill wait">sending</span>' : '') + '</div>' +
        '<div class="sub">' + esc(when(e)) + ' \u00b7 ' + esc(e.cal === 'crew' ? e.who : e.calName) + (e.where ? ' \u00b7 ' + esc(e.where) : '') + '</div></div>';
    }).join('') : '<div class="empty" style="padding:10px">' + (m ? 'Nothing on this day.' : C.loading ? '' : 'Couldn\u2019t load the calendar.') + '</div>';
    h += '<button class="btn primary" data-cadd="gone" style="width:100%;margin-top:6px">\ud83c\udfd6\ufe0f I\u2019ll be gone</button>' +
      '<button class="btn" data-cadd="event" style="width:100%;margin-top:8px">+ Add to the crew calendar</button>';
    if (m && m.missing && m.missing.length && A.me().owner) h += '<div class="sub" style="margin-top:8px">Couldn\u2019t read: ' + esc(m.missing.join(', ')) + '</div>';
    $('#view').innerHTML = h;
  }

  function findEv(key) {
    var p = key.split('|'), m = C.data[C.month]; if (!m) return null;
    return m.events.filter(function (e) { return e.id === p[0] && e.cal === p[1] && e.start === p[2]; })[0] || null;
  }
  function detail(e) {
    var where = e.where ? '<div class="kv">\ud83d\udccd <a href="https://maps.google.com/?q=' + encodeURIComponent(e.where) + '" target="_blank" rel="noopener" style="color:#9fd3ff">' + esc(e.where) + '</a></div>' : '';
    A.sheet('<h2>' + esc(e.title) + '</h2><div class="kv">' + esc(when(e)) + '</div><div class="kv">' +
      '<span style="display:inline-block;width:10px;height:10px;border-radius:5px;background:' + color(e) + ';margin-right:6px"></span>' + esc(e.cal === 'crew' ? e.who + ' \u00b7 Crew calendar' : e.calName) + '</div>' +
      where + (e.notes ? '<div class="notes">' + esc(e.notes) + '</div>' : '') +
      (e.cal !== 'crew' ? '<div class="sub">From Google Calendar \u2013 change it there.</div>' : e.recurring ? '<div class="sub">Repeats \u2013 change it in Google Calendar.</div>' : '') +
      '<div class="btns"><button class="btn" data-act="x">Close</button>' + (e.mine && !e.pending ? '<button class="btn" data-act="del" style="background:var(--red);color:#fff">Delete</button><button class="btn primary" data-act="edit">Change</button>' : '') + '</div>',
      function (act) {
        if (act === 'edit') { A.closeSheet(); return setTimeout(function () { form(e.kind === 'gone' ? 'gone' : 'event', e); }, 300); }
        if (act === 'del') {
          if (!confirm('Delete \u201c' + e.title + '\u201d?')) return;
          var m = C.data[C.month]; m.events = m.events.filter(function (x) { return x !== e; });
          A.enqueue('cal.remove', {fields: {id: e.id}}); A.closeSheet(); draw(); A.toast('Deleted'); return refreshSoon();
        }
        A.closeSheet();
      });
  }
  function refreshSoon() { setTimeout(function () { if (!S.queue.length) load(C.month, true); else refreshSoon(); }, 2500); }

  function form(kind, ev, pre) {
    pre = pre || {};
    var me = A.me(), d = ev ? ev.start : pre.date || C.sel, people = ((C.data[C.month] || {}).people || S.data.people || []);
    var title = pre.title || '';
    if (ev) { title = String(ev.title); var g = /^.+? \u2013 off(?: \((.*)\))?$/.exec(title); if (ev.kind === 'gone' && g) title = g[1] || ''; else if (title.indexOf(ev.who + ': ') === 0) title = title.slice(ev.who.length + 2); }
    // Spencer 12/16: more than one person; the crew are always on their own entries and only mark themselves gone
    var picked = ev ? whoList(ev) : pre.who || [me.name];
    var pick = function () {
      if (!me.owner && kind === 'gone') return '';
      var opts = (me.owner ? ['Team'] : []).concat(people);
      return '<label>Who <span class="sub">(tap everyone it\u2019s for)</span></label><div class="chips" id="cf-who" style="flex-wrap:wrap">' + opts.map(function (n) {
        var lock = !me.owner && n === me.name;
        return '<button class="chip' + (picked.indexOf(n) >= 0 ? ' on' : '') + '" data-cw="' + esc(n) + '"' + (lock ? ' data-lock="1"' : '') +
          ' style="border-left:6px solid ' + (WHO[n] || '#9e9e9e') + '">' + esc(n) + '</button>'; }).join('') + '</div>';
    };
    // Spencer 12/16: + opens an event; one tap switches to "I'll be gone"
    var h = '<h2>' + (ev ? 'Change' : 'Add to the crew calendar') + '</h2>' +
      (ev ? '' : '<div class="chips" style="margin-bottom:6px"><button class="chip' + (kind !== 'gone' ? ' on' : '') + '" data-ck="event">\ud83d\udcc5 Event / appointment</button>' +
        '<button class="chip' + (kind === 'gone' ? ' on' : '') + '" data-ck="gone">\ud83c\udfd6\ufe0f I\u2019ll be gone</button></div>') +
      '<div id="cf-err"></div>' + pick();
    if (kind === 'gone') h += '<div class="two"><div><label>From</label><input type="date" id="cf-d" value="' + esc(d) + '"></div><div><label>Back after</label><input type="date" id="cf-e" value="' + esc(ev ? ev.end : d) + '"></div></div>' +
      '<label>Why <span class="sub">(optional)</span></label><input id="cf-t" maxlength="80" placeholder="e.g. hunting, doctor" value="' + esc(title) + '">';
    else h += '<label>What</label><input id="cf-t" maxlength="100" placeholder="e.g. Truck in the shop" value="' + esc(title) + '">' +
      '<label>Day</label><input type="date" id="cf-d" value="' + esc(d) + '">' +
      '<div class="two"><div><label>From <span class="sub">(blank = all day)</span></label><input type="time" id="cf-f" value="' + esc(ev && !ev.allDay ? ev.from : '') + '"></div>' +
      '<div><label>To</label><input type="time" id="cf-to" value="' + esc(ev && !ev.allDay ? ev.to : '') + '"></div></div>' +
      '<label>Where <span class="sub">(optional)</span></label><input id="cf-w" maxlength="150" value="' + esc(ev ? ev.where : '') + '">' +
      '<label>Notes <span class="sub">(optional)</span></label><textarea id="cf-n">' + esc(ev ? ev.notes : '') + '</textarea>';
    h += '<div class="btns"><button class="btn" data-act="x">Cancel</button><button class="btn primary" data-act="save">Save</button></div>';
    A.sheet(h, function (act) {
      if (act !== 'save') return A.closeSheet();
      var f = {kind: kind, date: $('#cf-d').value, endDate: kind === 'gone' ? $('#cf-e').value : $('#cf-d').value, title: $('#cf-t').value.trim()};
      if (kind === 'event') { f.from = $('#cf-f').value; f.to = $('#cf-to').value; f.where = $('#cf-w').value.trim(); f.notes = $('#cf-n').value.trim(); f.allDay = !f.from; }
      var errs = [];
      if (!f.date) errs.push(['#cf-d', kind === 'gone' ? 'First day you\u2019re gone' : 'Which day']);
      if (kind === 'gone' && !f.endDate) errs.push(['#cf-e', 'Last day you\u2019re gone']);
      if (kind === 'gone' && f.date && f.endDate && f.endDate < f.date) errs.push(['#cf-e', 'Last day can\u2019t be before the first day']);
      if (kind === 'event' && !f.title) errs.push(['#cf-t', 'What it is']);
      if (kind === 'event' && f.to && !f.from) errs.push(['#cf-f', 'Start time (or clear the end time for all day)']);
      var wsel = $('#cf-who') ? Array.prototype.map.call(document.querySelectorAll('#cf-who .chip.on'), function (b) { return b.getAttribute('data-cw'); }) : [me.name];
      if (!wsel.length) errs.push(['#cf-who', 'Who it\u2019s for']);
      Array.prototype.forEach.call(document.querySelectorAll('#sheet-body [data-cred]'), function (el) { el.style.outline = ''; el.removeAttribute('data-cred'); });
      if (errs.length) {
        errs.forEach(function (x) { var el = $('#sheet-body ' + x[0]); if (el) { el.style.outline = '3px solid var(--red)'; el.setAttribute('data-cred', '1'); } });
        $('#cf-err').innerHTML = '<div style="background:var(--red);color:#fff;border-radius:12px;padding:12px 14px;margin:6px 0 10px;font-weight:600">\u26a0\ufe0f Fill in before saving:<ul style="margin:6px 0 0 18px;padding:0;font-weight:500">' +
          errs.map(function (x) { return '<li>' + esc(x[1]) + '</li>'; }).join('') + '</ul></div>';
        $('#cf-err').scrollIntoView({block: 'start'}); if (navigator.vibrate) try { navigator.vibrate([80, 60, 80]); } catch (x) {}
        return;
      }
      var who = wsel.join(', ');
      var m = C.data[C.month] || (C.data[C.month] = {events: [], missing: []});
      var local = {id: ev ? ev.id : 'pending' + A.uid(), cal: 'crew', who: who, mine: true, pending: true, kind: kind, allDay: kind === 'gone' || f.allDay,
        start: f.date, end: f.endDate || f.date, from: f.from, to: f.to || f.from, where: f.where || '', notes: f.notes || '',
        title: kind === 'gone' ? who + ' \u2013 off' + (f.title ? ' (' + f.title + ')' : '') : (who === 'Team' ? '' : who + ': ') + f.title};
      f.who = wsel;
      if (ev) { m.events = m.events.filter(function (x) { return x !== ev; }); f.id = ev.id; A.enqueue('cal.edit', {fields: f}); }
      else A.enqueue('cal.add', {fields: f});
      m.events.push(local); C.sel = f.date; A.closeSheet(); draw();
      A.toast(kind === 'gone' ? 'Marked gone \u2013 on the crew calendar' : 'Added to the crew calendar'); refreshSoon();
    });
    Array.prototype.forEach.call(document.querySelectorAll('#sheet-body [data-cw]'), function (b) {
      b.onclick = function (e) {
        e.preventDefault(); e.stopPropagation(); if (b.getAttribute('data-lock')) return;
        var n = b.getAttribute('data-cw'), box = $('#cf-who');
        if (n === 'Team') Array.prototype.forEach.call(box.querySelectorAll('.chip'), function (x) { if (x !== b) x.classList.remove('on'); });
        else { var t = box.querySelector('[data-cw="Team"]'); if (t) t.classList.remove('on'); }
        b.classList.toggle('on'); box.style.outline = '';
      };
    });
    Array.prototype.forEach.call(document.querySelectorAll('#sheet-body [data-ck]'), function (b) {
      b.onclick = function (e) {
        e.preventDefault(); e.stopPropagation();
        var k = b.getAttribute('data-ck'); if (k === kind) return;
        form(k, null, {date: $('#cf-d').value || d, title: $('#cf-t').value.trim(),
          who: $('#cf-who') ? Array.prototype.map.call(document.querySelectorAll('#cf-who .chip.on'), function (x) { return x.getAttribute('data-cw'); }) : null});
      };
    });
  }

  document.addEventListener('click', function (e) {
    if (S.tab !== 'cal' || !e.target.closest) return;
    var t = e.target.closest('[data-cm],[data-cd],[data-ce],[data-cadd],[data-chide]'); if (!t || !$('#view').contains(t)) return;
    e.preventDefault();
    if (t.hasAttribute('data-cm')) {
      var p = C.month.split('-'), nd = new Date(+p[0], +p[1] - 1 + +t.getAttribute('data-cm'), 1);
      C.month = nd.getFullYear() + '-' + pad(nd.getMonth() + 1); C.sel = C.month === today().slice(0, 7) ? today() : C.month + '-01'; load(C.month);
    } else if (t.hasAttribute('data-cd')) {
      var k = t.getAttribute('data-cd'); C.sel = k;
      if (k.slice(0, 7) !== C.month) { C.month = k.slice(0, 7); load(C.month); } else draw();
    } else if (t.hasAttribute('data-ce')) { var ev = findEv(t.getAttribute('data-ce')); if (ev) detail(ev); }
    else if (t.hasAttribute('data-cadd')) form(t.getAttribute('data-cadd'));
    else if (t.hasAttribute('data-chide')) { var c = t.getAttribute('data-chide'); C.hide[c] = !C.hide[c]; A.ls.set('calHide', C.hide); draw(); }
  });

  A.addTab({k: 'cal', n: 'Calendar', ic: A.svg('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'),
    render: function () { draw(); load(C.month); },
    fab: function () { return form('event'); }});
})();
