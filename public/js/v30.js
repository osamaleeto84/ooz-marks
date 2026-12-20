/* Ooz Marks 3.0 — the year's result (optional), the second round, a new school year (promotion), parents (WhatsApp
   messages and a private link), the student's file, comparing terms, students at risk, checks before sending marks,
   and the administrator's code by e-mail. Built on the app's helpers (passed in by app.js). */
(function (root) {
'use strict';
root.OozV30Init = function (X) {
  const { D, t, E, ic, api, run, toast, $, $$, dialog, render, load, ST, isAr, stageOf, confirmBox, tab, go, N, nameOf, termLabel, fileSafe, result, reloadMe, classSelect, isSys, isPrincipal, reviewer, covers, busy } = X;
  const C = root.OozCalc;
  const ar = () => D.cfg.lang !== 'en';
  const r1 = v => v == null ? '' : String(Math.round(v * 10) / 10);
  const AN = () => Object.assign({ on: false, weights: {} }, ST().annual || {});
  const curYear = () => (D.data && D.data.term && D.data.term.year) || ((D.me.term || {}).year) || '';
  const yearTerms = y => (D.me.terms || []).filter(x => x.year === y);
  const years = () => [...new Set((D.me.terms || []).map(x => x.year))];
  const XL = () => root.XLSX;
  async function saveXlsx(name, sheets) {
    const wb = XL().utils.book_new();
    for (const [title, rows, cols] of sheets) { const ws = XL().utils.aoa_to_sheet(rows); if (cols) ws['!cols'] = cols.map(w => ({ wch: w })); if (ar()) ws['!views'] = [{ RTL: true }]; XL().utils.book_append_sheet(wb, ws, title.slice(0, 30)); }
    const r = await N.saveFile({ name, mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', base64: XL().write(wb, { type: 'base64', bookType: 'xlsx' }) });
    if (r) toast(t('تم حفظ الملف', 'File saved'));
  }

  /* ---------- the year (js/yearcard.js does the sums) ---------- */
  const Yr = root.OozYear, idx = Yr.index, termResult = (d, st) => Yr.termResult(ST(), d, st);
  D._years = D._years || {};
  async function loadYear(y, fresh) {
    if (!fresh && D._years[y]) return D._years[y];
    const r = await api('yearData', { year: y });
    const Y = { year: r.year, terms: r.terms, data: {}, resits: new Map((r.resits || []).map(x => [x.studentId + ':' + x.subjectId, x])) };
    for (const [k, v] of Object.entries(r.data)) Y.data[k] = idx(v);
    return (D._years[y] = Y);
  }
  const weightsOf = Y => Yr.weights(ST(), Y), yearResult = (Y, id) => Yr.result(ST(), Y, id);
  const DEC = { pass: ['ok', 'ناجح', 'Passed'], resit: ['wa', 'دور ثانٍ', 'Second round'], retain: ['bad', 'يعيد العام', 'Repeats the year'], incomplete: ['', 'غير مكتمل', 'Incomplete'] };
  const decTag = r => { const x = DEC[r.decision] || DEC.incomplete; return '<span class="tag ' + x[0] + '">' + t(x[1], x[2]) + '</span>'; };
  const yearSelect = (id, y) => '<select class="inp" id="' + id + '">' + years().map(v => '<option' + (v === y ? ' selected' : '') + '>' + E(v) + '</option>').join('') + '</select>';
  const termName = tm => tm ? (ar() && tm.titleAr ? tm.titleAr : tm.name) : '';

  /* ---------- the year's result ---------- */
  async function annualScreen(p) {
    const y = p.year || curYear(), Y = await loadYear(y, p.fresh), w = weightsOf(Y), ids = Object.keys(w).map(Number);
    const cur = Y.data[ids[ids.length - 1]] || Object.values(Y.data)[0];
    if (!cur) return { title: t('النتيجة السنوية', 'Year result'), body: '<div class="empty">' + t('لا توجد بيانات لهذا العام', 'No data for this year') + '</div>' };
    const classes = cur.classes, c = classes.find(x => x.id === +p.classId) || classes.find(x => x.id === D.lastClass) || classes[0];
    const studs = c ? cur.studsOf(c.id) : [], list = studs.map(s => ({ s, r: yearResult(Y, s.id) })).filter(x => x.r);
    const head = '<section class="c pad col"><div class="row">' + yearSelect('yy', y) + (classes.length ? '<select class="inp" id="yc">' + classes.map(x => '<option value="' + x.id + '"' + (c && x.id === c.id ? ' selected' : '') + '>' + E(x.name) + '</option>').join('') + '</select>' : '') +
      '<span class="grow"></span><button class="btn g" id="yx">' + ic('dl', 's') + 'Excel</button><button class="btn" id="ypdf">' + ic('pdf', 's') + t('شهادات العام (PDF)', 'Year report cards (PDF)') + '</button></div>' +
      '<span class="mu" style="font-size:13px;line-height:1.7">' + (AN().on ? t('النتيجة السنوية = ', 'Year result = ') + ids.map(id => { const tm = Y.terms.find(x => x.id === id); return E(termName(tm)) + ' ' + w[id] + (AN().on ? '%' : ''); }).join(' + ') + t('، وتُطبع الشهادة السنوية للطالب الذي اعتُمدت نتائج فصوله كلها.', '. A student’s year report prints once all their terms are approved.')
        : t('النتيجة السنوية غير مفعّلة: يُعرض آخر فصل دراسي في العام. فعّلها وحدد أوزان الفصول من الإعدادات.', 'The year result is off: the year’s last term is shown. Switch it on and set the weights in the settings.')) + '</span></section>';
    const tids = ids;
    const table = list.length ? '<section class="c pad"><div class="tw"><table><thead><tr><th>#</th><th>' + t('الطالب', 'Student') + '</th>' + tids.map(id => '<th class="n">' + E(termName(Y.terms.find(x => x.id === id))) + '</th>').join('') + '<th class="n">' + t('السنوي %', 'Year %') + '</th><th>' + t('التقدير', 'Grade') + '</th><th>' + t('المواد الراسبة', 'Failed subjects') + '</th><th>' + t('النتيجة', 'Result') + '</th><th></th></tr></thead><tbody>' +
      list.map((x, i) => '<tr><td class="en mu">' + (i + 1) + '</td><td><b>' + E(x.s.name) + '</b></td>' + tids.map(id => { const pr = x.r.per[id]; const pc = pr && pr.r.total.pct; return '<td class="n en">' + (pc == null ? '—' : r1(pc)) + (pr && !pr.approved ? ' <span class="tag" title="' + t('غير معتمد', 'Not approved') + '">!</span>' : '') + '</td>'; }).join('') +
        '<td class="n en"><b>' + (x.r.pct == null ? '—' : r1(x.r.pct)) + '</b></td><td class="en">' + E(x.r.section === 'ar' ? x.r.label || '' : x.r.grade || '') + '</td><td>' + (x.r.fails.map(f => '<span class="tag bad">' + E(f.subject.name) + '</span>').join(' ') || '<span class="mu">—</span>') + '</td><td>' + decTag(x.r) + '</td>' +
        '<td><button class="ib sm" data-prof="' + x.s.id + '" aria-label="' + t('ملف الطالب', 'Student file') + '">' + ic('user', 's') + '</button></td></tr>').join('') + '</tbody></table></div></section>' : '<div class="empty">' + t('لا يوجد طلاب', 'No students') + '</div>';
    return { title: t('النتيجة السنوية', 'Year result'), sub: E(y) + (c ? ' · ' + E(c.name) : ''), body: head + table, bind(m) {
      $('#yy', m).onchange = () => { D.view.params = { year: $('#yy', m).value }; render(); };
      const yc = $('#yc', m); if (yc) yc.onchange = () => { D.lastClass = +yc.value; D.view.params = { year: y, classId: +yc.value }; render(); };
      $$('[data-prof]', m).forEach(b => b.onclick = () => go('profile', { studentId: +b.dataset.prof }));
      $('#yx', m).onclick = () => saveXlsx('Year-result-' + fileSafe(c ? c.name : '') + '-' + fileSafe(y) + '.xlsx', [[c ? c.name : 'Year', [[t('الطالب', 'Student')].concat(tids.map(id => termName(Y.terms.find(x => x.id === id))), [t('السنوي %', 'Year %'), t('التقدير', 'Grade'), t('المواد الراسبة', 'Failed subjects'), t('النتيجة', 'Result')])]
        .concat(list.map(x => [x.s.name].concat(tids.map(id => { const pr = x.r.per[id]; return pr && pr.r.total.pct != null ? Math.round(pr.r.total.pct * 10) / 10 : ''; }), [x.r.pct == null ? '' : Math.round(x.r.pct * 10) / 10, x.r.section === 'ar' ? x.r.label || '' : x.r.grade || '', x.r.fails.map(f => f.subject.name).join(', '), t(DEC[x.r.decision][1], DEC[x.r.decision][2])]))), [30, 12, 12, 12, 10, 30, 16]]]);
      $('#ypdf', m).onclick = async () => {
        const ok = list.filter(x => x.r.allApproved && x.r.complete);
        if (!ok.length) return toast(t('لا توجد نتائج سنوية مكتملة ومعتمدة بعد', 'No complete, approved year results yet'), true);
        if (ok.length < list.length && !(await confirmBox(ok.length + t(' من ', ' of ') + list.length + t(' طالباً جاهزون (اعتُمدت فصولهم كلها). طباعة الجاهزين؟', ' students are ready (all their terms approved). Print those?'), t('طباعة', 'Print')))) return;
        await yearPdf(Y, c, ok.map(x => x.s));
      };
    } };
  }
  /* the year's report card: one A4 page per student, drawn on a canvas (Arabic and English alike) */
  async function yearPdf(Y, c, studs, opt) {
    busy(true);
    try {
      const pages = studs.map(s => ({ s, r: yearResult(Y, s.id) })).filter(x => x.r);
      const bytes = await Yr.build(pages.map(x => ({ s: x.s, r: x.r, year: Y.year, terms: Y.terms })), { settings: ST(), logo: D.me.logo, schoolName: ST().schoolName || D.me.school.name });
      busy(false);
      let bin = ''; for (let i = 0; i < bytes.length; i += 32768) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768));
      const name = 'Year-report-' + (pages.length === 1 ? fileSafe(pages[0].s.name) + '-' : '') + fileSafe(c.name) + '-' + fileSafe(Y.year) + '.pdf';
      if (opt && opt.base64) return btoa(bin);
      const r = await N.saveFile({ name, mime: 'application/pdf', base64: btoa(bin) }); if (r) toast(t('تم حفظ الملف', 'File saved'));
    } catch (e) { busy(false); toast(String(e.message || e), true); }
  }

  /* ---------- the second round ---------- */
  async function resitScreen(p) {
    const y = p.year || curYear(), Y = await loadYear(y, p.fresh), w = weightsOf(Y), last = Y.data[Object.keys(w).map(Number).pop()] || Object.values(Y.data)[0];
    if (!last) return { title: t('الدور الثاني', 'Second round'), body: '<div class="empty">' + t('لا توجد بيانات لهذا العام', 'No data for this year') + '</div>' };
    const me = D.me.user, mine = c => isSys() || isPrincipal() || covers(c), groups = [];
    for (const c of last.classes) {
      const subs = last.subsOf(c.id).filter(s => s.kind !== 'grade'), canSub = s => mine(c) || s.teacherId === me.id;
      const rows = last.studsOf(c.id).map(s => ({ s, r: yearResult(Y, s.id) })).filter(x => x.r && x.r.fails.concat(x.r.rows.filter(z => z.passedResit)).length);
      const items = []; rows.forEach(x => x.r.rows.filter(z => z.fail || z.passedResit).forEach(z => { const sb = subs.find(q => q.name.trim().toLowerCase() === z.subject.name.trim().toLowerCase()) || z.subject; if (canSub(sb)) items.push({ x, z, sb }); }));
      if (items.length) groups.push({ c, items });
    }
    const n = groups.reduce((a, g) => a + new Set(g.items.map(i => i.x.s.id)).size, 0);
    const body = '<section class="c pad col"><div class="row">' + yearSelect('ry', y) + '<span class="grow mu" style="font-size:13px;line-height:1.7">' + t('الطلاب الراسبون في مادة أو أكثر في نتيجة العام. اكتب درجة امتحان الدور الثاني (من الدرجة الكاملة للمادة)، وتُحدَّث النتيجة فوراً. ', 'Students who failed one or more subjects in the year. Type the second-round exam mark (out of the subject’s full mark); the result updates at once. ') +
      (ST().resitCap === 'full' ? t('تُحتسب درجة الدور الثاني كما هي.', 'The second-round mark counts as it is.') : t('درجة من ينجح في الدور الثاني تُحتسب بدرجة النجاح فقط.', 'A pass in the second round counts as the pass mark only.')) + '</span><button class="btn g" id="rx">' + ic('dl', 's') + 'Excel</button></div></section>' +
      (groups.length ? groups.map(g => '<section class="c pad col"><div class="row"><b class="en grow" style="font-size:17px">' + E(g.c.name) + '</b><span class="mu">' + new Set(g.items.map(i => i.x.s.id)).size + ' ' + t('طالب', 'students') + '</span></div><div class="tw"><table><thead><tr><th>' + t('الطالب', 'Student') + '</th><th>' + t('المادة', 'Subject') + '</th><th class="n">' + t('السنوي %', 'Year %') + '</th><th>' + t('درجة الدور الثاني', 'Second-round mark') + '</th><th>' + t('بعد الدور الثاني', 'After the second round') + '</th></tr></thead><tbody>' +
        g.items.map(({ x, z, sb }) => { const rs = z.resit || {}; return '<tr><td><b>' + E(x.s.name) + '</b></td><td class="en">' + E(z.subject.name) + '</td><td class="n en">' + r1(z.before != null ? z.before : z.pct) + '</td><td><div class="row" style="gap:6px;flex-wrap:nowrap"><input class="inp en mark" style="width:90px;min-height:38px" inputmode="decimal" data-rs="' + x.s.id + ':' + sb.id + '" value="' + (rs.abs || rs.value == null ? '' : rs.value) + '" placeholder="/' + sb.max + '"><button class="absb' + (rs.abs ? ' on' : '') + '" data-rsa="' + x.s.id + ':' + sb.id + '">Abs</button></div></td><td>' +
          (z.passedResit ? '<span class="tag ok">' + t('نجح', 'Passed') + ' · ' + r1(z.pct) + '%</span>' : z.resitFailed ? '<span class="tag bad">' + t('لم ينجح', 'Not passed') + '</span>' : '<span class="tag">' + t('لم تُرصد', 'Not entered') + '</span>') + '</td></tr>'; }).join('') + '</tbody></table></div></section>').join('')
        : '<div class="empty">' + ic('check', 'l') + '<b>' + t('لا يوجد طلاب في الدور الثاني', 'No students in the second round') + '</b></div>');
    return { title: t('الدور الثاني', 'Second round'), sub: E(y) + ' · ' + n + ' ' + t('طالب', 'students'), body, bind(m) {
      $('#ry', m).onchange = () => { D.view.params = { year: $('#ry', m).value }; render(); };
      const save = async (key, val, abs) => { const [sid, sub] = key.split(':').map(Number);
        try { await api('saveResits', { year: y, subjectId: sub, entries: [{ studentId: sid, value: val, abs }] }); await loadYear(y, true); render(); } catch (e) { if (!e.silent) toast(X.errText(e), true); } };
      $$('[data-rs]', m).forEach(inp => inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); inp.blur(); } }));
      $$('[data-rs]', m).forEach(inp => inp.onchange = () => { const v = inp.value.trim(); if (v !== '' && !isFinite(+v.replace(',', '.'))) return toast(t('درجة غير صالحة', 'Invalid mark'), true); save(inp.dataset.rs, v === '' ? '' : +v.replace(',', '.'), false); });
      $$('[data-rsa]', m).forEach(b => b.onclick = () => save(b.dataset.rsa, '', !b.classList.contains('on')));
      $('#rx', m).onclick = () => saveXlsx('Second-round-' + fileSafe(y) + '.xlsx', [['Second round', [[t('الفصل', 'Class'), t('الطالب', 'Student'), t('المادة', 'Subject'), t('السنوي %', 'Year %'), t('درجة الدور الثاني', 'Second-round mark'), t('النتيجة', 'Result')]]
        .concat(groups.flatMap(g => g.items.map(({ x, z }) => [g.c.name, x.s.name, z.subject.name, Math.round((z.before != null ? z.before : z.pct) * 10) / 10, z.resit ? (z.resit.abs ? 'Abs' : z.resit.value) : '', z.passedResit ? t('نجح', 'Passed') : z.resitFailed ? t('لم ينجح', 'Not passed') : '']))), [16, 30, 20, 10, 16, 14]]]);
    } };
  }

  /* ---------- a new school year: promotion ---------- */
  async function promoteScreen(p) {
    if (!isSys()) return { title: '', body: '' };
    const y = p.year || curYear(), Y = await loadYear(y, p.fresh), last = Y.data[Y.terms[Y.terms.length - 1].id];
    const classes = D.data.classes, next = c => { const m = /(\d+)/.exec(c.name); if (!m) return null; const want = c.name.replace(m[1], String(+m[1] + 1)); return classes.find(x => x.name.trim().toLowerCase() === want.trim().toLowerCase() && (x.section || 'en') === (c.section || 'en')); };
    const P = D._promo && D._promo.year === y ? D._promo : (D._promo = { year: y, map: {}, dec: {} });
    for (const c of classes) if (P.map[c.id] == null) { const n = next(c); P.map[c.id] = n ? n.id : 0; }
    const studs = last ? last.students : [];
    const def = s => { const r = yearResult(Y, s.id); return !r || r.decision === 'pass' || r.decision === 'incomplete' ? 'promote' : 'retain'; };
    const ny = (() => { const m = /(\d{4})\D+(\d{4})/.exec(y); return m ? (+m[1] + 1) + ' - ' + (+m[2] + 1) : ''; })();
    const opts = c => '<option value="0"' + (P.map[c.id] === 0 ? ' selected' : '') + '>' + t('يتخرّجون (يُؤرشفون)', 'Graduate (archived)') + '</option><option value="-1"' + (P.map[c.id] === -1 ? ' selected' : '') + '>' + t('يبقون في الفصل نفسه', 'Stay in the same class') + '</option>' +
      classes.filter(x => x.id !== c.id).map(x => '<option value="' + x.id + '"' + (P.map[c.id] === x.id ? ' selected' : '') + '>→ ' + E(x.name) + '</option>').join('');
    const body = '<div class="note">' + ic('warn', 's') + '<span>' + t('ينقل الطلاب الناجحين للفصل التالي، ويبقي من تختار إعادته، ويُؤرشف المتخرجين. فصول العام القديم تُقفل وتُؤرشف بنتائجها كاملة (تبقى للعرض والطباعة)، ويبدأ عام جديد بدرجات فارغة. خذ نسخة احتياطية أولاً.',
      'Moves the students who passed to the next class, keeps those you choose to repeat, and archives the graduates. The old year’s terms are locked and archived with all their results (still there to view and print), and a new year starts empty. Take a backup first.') + '</span></div>' +
      '<section class="c pad col"><h2>' + t('العام الجديد', 'The new year') + '</h2><div class="grid2"><div class="f"><label>' + t('العام المنتهي', 'Year ending') + '</label>' + yearSelect('py', y) + '</div><div class="f"><label for="pny">' + t('العام الجديد', 'New year') + '</label><input id="pny" dir="ltr" value="' + E(P.ny || ny) + '"></div>' +
      '<div class="f"><label for="ptn">' + t('اسم أول فصل دراسي', 'First term’s name') + '</label><input id="ptn" dir="ltr" value="' + E(P.tn || 'FIRST TERM') + '"></div></div></section>' +
      '<section class="c pad col"><h2>' + t('إلى أين ينتقل كل فصل؟', 'Where does each class move up to?') + '</h2><div class="tw"><table><tbody>' + classes.map(c => '<tr><td class="en"><b>' + E(c.name) + '</b> <span class="mu">' + stageOf(c) + '</span></td><td><select class="inp" data-map="' + c.id + '">' + opts(c) + '</select></td></tr>').join('') + '</tbody></table></div></section>' +
      '<section class="c pad col"><h2>' + t('قرار كل طالب', 'Each student’s decision') + '</h2><span class="mu" style="font-size:13px">' + t('مقترح من نتيجة العام بعد الدور الثاني: الناجح ينتقل، والراسب يعيد. يمكنك تغيير أي قرار.', 'Suggested from the year result after the second round: a pass moves up, a fail repeats. You can change any decision.') + '</span>' +
      classes.map(c => { const ss = studs.filter(s => s.classId === c.id); if (!ss.length) return ''; return '<b class="en" style="margin-top:6px">' + E(c.name) + '</b><div class="tw"><table><tbody>' + ss.map(s => { const r = yearResult(Y, s.id), v = P.dec[s.id] || def(s);
        return '<tr><td><b>' + E(s.name) + '</b></td><td>' + (r ? decTag(r) : '') + '</td><td><select class="inp" data-dec="' + s.id + '"><option value="promote"' + (v === 'promote' ? ' selected' : '') + '>' + t('ينتقل', 'Moves up') + '</option><option value="retain"' + (v === 'retain' ? ' selected' : '') + '>' + t('يعيد العام', 'Repeats') + '</option><option value="leave"' + (v === 'leave' ? ' selected' : '') + '>' + t('غادر المدرسة', 'Left the school') + '</option></select></td></tr>'; }).join('') + '</tbody></table></div>'; }).join('') + '</section>' +
      '<div class="sticky"><button class="btn" id="pgo" style="width:100%">' + ic('up') + t('بدء العام الجديد', 'Start the new year') + '</button></div>';
    return { title: t('عام دراسي جديد', 'New school year'), sub: t('الترفيع والأرشفة', 'Promotion and archive'), body, bind(m) {
      $('#py', m).onchange = () => { D._promo = null; D.view.params = { year: $('#py', m).value }; render(); };
      $$('[data-map]', m).forEach(s => s.onchange = () => { P.map[+s.dataset.map] = +s.value; });
      $$('[data-dec]', m).forEach(s => s.onchange = () => { P.dec[+s.dataset.dec] = s.value; });
      $('#pny', m).oninput = e => { P.ny = e.target.value; }; $('#ptn', m).oninput = e => { P.tn = e.target.value; };
      $('#pgo', m).onclick = async () => {
        const newYear = $('#pny', m).value.trim(); if (!newYear) return toast(t('اكتب اسم العام الجديد', 'Type the new year'), true);
        const decisions = {}; studs.forEach(s => decisions[s.id] = P.dec[s.id] || def(s));
        const map = {}; for (const c of classes) { const v = P.map[c.id]; if (v === -1) continue; map[c.id] = v; }
        const nUp = Object.values(decisions).filter(v => v === 'promote').length, nRe = Object.values(decisions).filter(v => v === 'retain').length, nLe = Object.values(decisions).filter(v => v === 'leave').length;
        const word = t('ترفيع', 'PROMOTE');
        const ok = await new Promise(res => dialog('<h2>' + t('بدء العام ', 'Start the year ') + '<span class="en">' + E(newYear) + '</span></h2><p style="margin:0;line-height:1.8">' + t('ينتقل ', 'Moving up: ') + '<b>' + nUp + '</b> · ' + t('يعيد ', 'repeating: ') + '<b>' + nRe + '</b> · ' + t('يغادر ', 'leaving: ') + '<b>' + nLe + '</b><br>' + t('يُقفل العام ', 'The year ') + '<span class="en">' + E(y) + '</span>' + t(' ويُؤرشف. ', ' is locked and archived. ') + '</p>' +
          '<div class="f"><label for="pw0">' + t('للتأكيد اكتب: ', 'To confirm, type: ') + '<b>' + word + '</b></label><input id="pw0" autocomplete="off"></div><div class="acts"><button class="btn g" data-x>' + t('إلغاء', 'Cancel') + '</button><button class="btn" data-ok disabled>' + t('بدء', 'Start') + '</button></div>', (o, close) => {
          const i = $('#pw0', o), b = $('[data-ok]', o); i.oninput = () => { b.disabled = i.value.trim().toUpperCase() !== word.toUpperCase(); };
          $('[data-x]', o).onclick = () => { close(); res(false); }; b.onclick = () => { close(); res(true); }; }));
        if (!ok) return;
        try { await V29().saveBackup(true); } catch (e) {}
        const r = await run(() => api('promote', { year: y, newYear, termName: $('#ptn', m).value, map, decisions }));
        D._promo = null; D._years = {}; await reloadMe(); await load();
        dialog('<h2>' + t('بدأ العام الجديد', 'The new year has started') + '</h2><p style="margin:0;line-height:1.9">' + t('انتقل ', 'Moved up: ') + r.promoted + ' · ' + t('يعيد ', 'repeating: ') + r.retained + ' · ' + t('تخرّج ', 'graduated: ') + r.graduated + ' · ' + t('غادر ', 'left: ') + r.left + '</p><div class="acts"><button class="btn" data-x>' + t('حسناً', 'OK') + '</button></div>', (o, close) => { $('[data-x]', o).onclick = () => { close(); tab('dash'); }; });
      };
    } };
  }
  const V29 = () => X.V();

  /* ---------- students at risk: failing at least N subjects in the term on screen ---------- */
  const RISK = () => Math.max(1, +ST().risk || 2);
  function atRisk() {
    const d = D.data, out = [];
    for (const s of d.students) { const r = result(s); const f = r.rows.filter(x => x.fail); if (f.length >= RISK()) out.push({ s, r, f }); }
    return out.sort((a, b) => b.f.length - a.f.length || (a.r.total.pct || 0) - (b.r.total.pct || 0));
  }
  function riskScreen() {
    const d = D.data, list = atRisk(), by = new Map();
    list.forEach(x => { if (!by.has(x.s.classId)) by.set(x.s.classId, []); by.get(x.s.classId).push(x); });
    const body = '<section class="c pad row"><span class="grow mu" style="font-size:13px;line-height:1.7">' + t('الطلاب الراسبون في ' + RISK() + ' مواد أو أكثر في ', 'Students failing ' + RISK() + ' or more subjects in ') + E(termLabel(d.term)) + t('، من الدرجات المرصودة حتى الآن (حتى قبل الإرسال)، لتتدخل الإدارة مبكراً. العدد يُضبط من الإعدادات.', ', from the marks entered so far (even before sending), so the school can step in early. The number is set in the settings.') + '</span><button class="btn g" id="rkx">' + ic('dl', 's') + 'Excel</button></section>' +
      (list.length ? [...by].map(([cid, xs]) => { const c = d.cls.get(cid); return '<section class="c pad col"><div class="row"><b class="en grow" style="font-size:17px">' + E(c.name) + '</b><span class="tag bad">' + xs.length + '</span></div><div class="tw"><table><thead><tr><th>' + t('الطالب', 'Student') + '</th><th class="n">%</th><th>' + t('المواد الراسبة', 'Failed subjects') + '</th><th></th></tr></thead><tbody>' +
        xs.map(x => '<tr><td><b>' + E(x.s.name) + '</b></td><td class="n en">' + (x.r.total.pct == null ? '—' : r1(x.r.total.pct)) + '</td><td>' + x.f.map(f => '<span class="tag bad">' + E(f.subject.name) + ' ' + (f.pct == null ? '' : r1(f.pct) + '%') + '</span>').join(' ') + '</td><td><button class="ib sm" data-prof="' + x.s.id + '">' + ic('user', 's') + '</button></td></tr>').join('') + '</tbody></table></div></section>'; }).join('')
        : '<div class="empty">' + ic('check', 'l') + '<b>' + t('لا يوجد طلاب معرّضون للرسوب', 'No students at risk') + '</b></div>');
    return { title: t('المعرّضون للرسوب', 'Students at risk'), sub: list.length + ' ' + t('طالب', 'students'), body, bind(m) {
      $$('[data-prof]', m).forEach(b => b.onclick = () => go('profile', { studentId: +b.dataset.prof }));
      $('#rkx', m).onclick = () => saveXlsx('At-risk-' + fileSafe(d.term.name) + '.xlsx', [['At risk', [[t('الفصل', 'Class'), t('الطالب', 'Student'), '%', t('عدد المواد', 'Subjects'), t('المواد الراسبة', 'Failed subjects')]].concat(list.map(x => [d.cls.get(x.s.classId).name, x.s.name, x.r.total.pct == null ? '' : Math.round(x.r.total.pct * 10) / 10, x.f.length, x.f.map(f => f.subject.name).join(', ')])), [16, 30, 8, 10, 50]]]);
    } };
  }
  function riskCard() {
    if (!reviewer()) return ''; const n = atRisk().length; if (!n) return '';
    return '<div class="c pad row" style="gap:10px;border-color:var(--red)"><span style="color:var(--red)">' + ic('warn') + '</span><span class="grow"><b>' + n + t(' طالباً معرّضون للرسوب', ' students at risk') + '</b><br><small class="mu">' + t('راسبون في ', 'Failing ') + RISK() + t(' مواد أو أكثر', ' or more subjects') + '</small></span><button class="btn g sm" data-goto="risk">' + t('عرض', 'View') + '</button></div>';
  }

  /* ---------- comparing two terms: classes, subjects and teachers ---------- */
  async function compareScreen(p) {
    const terms = (D.me.terms || []).slice(), cur = D.data.term;
    const b = terms.find(x => x.id === +p.b) || cur, i = terms.findIndex(x => x.id === b.id), a = terms.find(x => x.id === +p.a) || terms[i - 1] || terms[0];
    if (!a || a.id === b.id) return { title: t('مقارنة الفصول الدراسية', 'Compare terms'), body: '<div class="empty">' + t('تحتاج فصلين دراسيين على الأقل', 'You need at least two terms') + '</div>' };
    const A = idx(await api('data', { termId: a.id })), B = idx(await api('data', { termId: b.id }));
    const pctOf = (d, st) => { const r = termResult(d, st); return r; };
    const agg = d => { const cls = new Map(), sub = new Map(), tea = new Map(), add = (m, k, v, lab) => { if (v == null) return; const x = m.get(k) || { lab, s: 0, n: 0 }; x.s += v; x.n++; m.set(k, x); };
      for (const st of d.students) { const r = pctOf(d, st), c = d.cls.get(st.classId); if (!c) continue;
        add(cls, c.name.trim().toLowerCase(), r.total.pct, c.name);
        for (const row of r.rows) { if (row.pct == null) continue; add(sub, row.subject.name.trim().toLowerCase(), row.pct, row.subject.name); if (row.subject.teacherId) add(tea, row.subject.teacherId, row.pct, nameOf(row.subject.teacherId) || (d.users.find(u => u.id === row.subject.teacherId) || {}).name || '—'); } }
      return { cls, sub, tea }; };
    const GA = agg(A), GB = agg(B);
    const rows = (ma, mb) => [...new Set([...ma.keys(), ...mb.keys()])].map(k => { const x = ma.get(k), y = mb.get(k); const va = x ? x.s / x.n : null, vb = y ? y.s / y.n : null; return { lab: (y || x).lab, va, vb, dv: va != null && vb != null ? vb - va : null }; }).sort((p1, p2) => (p1.dv == null) - (p2.dv == null) || (p1.dv || 0) - (p2.dv || 0));
    const arrow = dv => dv == null ? '<span class="mu">—</span>' : '<b class="en" style="color:' + (dv > 0.05 ? 'var(--green)' : dv < -0.05 ? 'var(--red)' : 'var(--mute)') + '">' + (dv > 0.05 ? '▲ +' : dv < -0.05 ? '▼ ' : '● ') + r1(dv) + '</b>';
    const tbl = (title, list) => '<section class="c pad col"><h2>' + title + '</h2><div class="tw"><table><thead><tr><th></th><th class="n">' + E(termLabel(a)) + '</th><th class="n">' + E(termLabel(b)) + '</th><th class="n">' + t('التغيّر', 'Change') + '</th></tr></thead><tbody>' +
      list.map(r => '<tr><td class="en"><b>' + E(r.lab) + '</b></td><td class="n en">' + (r.va == null ? '—' : r1(r.va) + '%') + '</td><td class="n en">' + (r.vb == null ? '—' : r1(r.vb) + '%') + '</td><td class="n">' + arrow(r.dv) + '</td></tr>').join('') + '</tbody></table></div></section>';
    const L = { c: rows(GA.cls, GB.cls), s: rows(GA.sub, GB.sub), t: rows(GA.tea, GB.tea) };
    const chart = root.OozCharts && L.c.length ? '<section class="c pad">' + root.OozCharts.bars(L.c.filter(r => r.va != null || r.vb != null).slice(0, 12).map(r => ({ label: r.lab, value: r.vb || 0, other: r.va || 0 })), { pair: true, label: t('متوسط الفصول', 'Class averages') }) + '</section>' : '';
    const sel = (id, v) => '<select class="inp" id="' + id + '">' + terms.map(x => '<option value="' + x.id + '"' + (x.id === v.id ? ' selected' : '') + '>' + E(termLabel(x)) + '</option>').join('') + '</select>';
    const body = '<section class="c pad row">' + sel('ca', a) + '<b>→</b>' + sel('cb', b) + '<span class="grow mu" style="font-size:13px">' + t('متوسط النسبة المئوية لكل فصل ومادة ومعلم، والتغيّر بين الفصلين. الترتيب من الأكثر تراجعاً.', 'The average percentage of each class, subject and teacher, and the change between the two terms. Biggest drops first.') + '</span><button class="btn g" id="cx">' + ic('dl', 's') + 'Excel</button></section>' +
      chart + tbl(t('الفصول', 'Classes'), L.c) + tbl(t('المواد', 'Subjects'), L.s) + tbl(t('المعلمون', 'Teachers'), L.t);
    return { title: t('مقارنة الفصول الدراسية', 'Compare terms'), sub: E(termLabel(a)) + ' → ' + E(termLabel(b)), body, bind(m) {
      $('#ca', m).onchange = $('#cb', m).onchange = () => { D.view.params = { a: +$('#ca', m).value, b: +$('#cb', m).value }; render(); };
      $('#cx', m).onclick = () => { const H = [t('الاسم', 'Name'), termLabel(a), termLabel(b), t('التغيّر', 'Change')], R = l => l.map(r => [r.lab, r.va == null ? '' : Math.round(r.va * 10) / 10, r.vb == null ? '' : Math.round(r.vb * 10) / 10, r.dv == null ? '' : Math.round(r.dv * 10) / 10]);
        saveXlsx('Compare-' + fileSafe(a.name) + '-' + fileSafe(b.name) + '.xlsx', [[t('الفصول', 'Classes'), [H].concat(R(L.c)), [24, 16, 16, 10]], [t('المواد', 'Subjects'), [H].concat(R(L.s)), [24, 16, 16, 10]], [t('المعلمون', 'Teachers'), [H].concat(R(L.t)), [24, 16, 16, 10]]]); };
    } };
  }

  /* ---------- the student's file: every term, with a line of the overall percentage ---------- */
  async function profileScreen(p) {
    const h = await api('studentHistory', { studentId: p.studentId });
    const items = h.terms.map(x => { const d = idx({ classes: [x.cls], subjects: x.subjects, students: [Object.assign({}, h.student, { classId: x.cls.id, exempt: [] })], marks: x.marks, cwMarks: x.cwMarks, approvals: x.approved ? [h.student.id] : [] });
      return { x, r: termResult(d, d.students[0]) }; });
    const pts = items.filter(i => i.r.total.pct != null);
    const W = 640, H = 230, pad = 34, px = 70, step = pts.length > 1 ? (W - 2 * px) / (pts.length - 1) : 0, Y = v => H - pad - v / 100 * (H - 2 * pad);
    const svg = pts.length ? '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;direction:ltr" role="img">' + [0, 25, 50, 75, 100].map(v => '<line x1="' + pad + '" x2="' + (W - pad) + '" y1="' + Y(v) + '" y2="' + Y(v) + '" stroke="var(--line)"/><text x="' + (pad - 6) + '" y="' + (Y(v) + 4) + '" font-size="11" text-anchor="end" fill="var(--mute)" font-family="S">' + v + '</text>').join('') +
      '<polyline fill="none" stroke="#E8A93A" stroke-width="4" stroke-linejoin="round" stroke-linecap="round" points="' + pts.map((q, i) => (px + i * step) + ',' + Y(q.r.total.pct)).join(' ') + '"/>' +
      pts.map((q, i) => '<circle cx="' + (px + i * step) + '" cy="' + Y(q.r.total.pct) + '" r="6" fill="#2F2D2A" stroke="#F5C451" stroke-width="3"/><text x="' + (pad + i * step) + '" y="' + (Y(q.r.total.pct) - 12) + '" font-size="13" font-weight="700" text-anchor="middle" fill="var(--ink)" font-family="S">' + r1(q.r.total.pct) + '</text><text x="' + (pad + i * step) + '" y="' + (H - 8) + '" font-size="10" text-anchor="middle" fill="var(--mute)" font-family="S">' + E(q.x.term.name.slice(0, 14)) + '</text>').join('') + '</svg>' : '';
    const subjects = [...new Set(items.flatMap(i => i.r.rows.filter(r => r.kind !== 'grade').map(r => r.subject.name)))];
    const cell = (i, nm) => { const r = i.r.rows.find(x => x.subject.name === nm); if (!r) return '<td class="mu">—</td>'; if (r.abs) return '<td class="en">Abs</td>'; return '<td class="n en"' + (r.fail ? ' style="color:var(--red)"' : '') + '>' + (r.pct == null ? '—' : r1(r.pct)) + '</td>'; };
    const body = '<section class="c pad row"><div style="width:54px;height:54px;border-radius:50%;background:var(--soft);display:flex;align-items:center;justify-content:center;color:var(--goldd)">' + ic('user', 'l') + '</div><div class="grow"><b style="font-size:18px">' + E(h.student.name) + '</b><br><span class="mu en">' + E(h.student.number || '') + (h.student.archived ? ' · ' + t('مؤرشف', 'Archived') : '') + '</span></div><button class="btn g" id="px">' + ic('dl', 's') + 'Excel</button></section>' +
      (svg ? '<section class="c pad"><h2>' + t('تطور النسبة العامة', 'Overall percentage over time') + '</h2>' + svg + '</section>' : '') +
      (items.length ? '<section class="c pad"><div class="tw"><table><thead><tr><th>' + t('المادة', 'Subject') + '</th>' + items.map(i => '<th class="n">' + E(i.x.term.name) + '<br><small class="mu">' + E(i.x.term.year) + ' · ' + E(i.x.cls.name) + '</small></th>').join('') + '</tr></thead><tbody>' +
        subjects.map(nm => '<tr><td class="en"><b>' + E(nm) + '</b></td>' + items.map(i => cell(i, nm)).join('') + '</tr>').join('') +
        '<tr style="border-top:2px solid var(--ink)"><td><b>' + t('النسبة العامة', 'Overall %') + '</b></td>' + items.map(i => '<td class="n en"><b>' + (i.r.total.pct == null ? '—' : r1(i.r.total.pct)) + '</b></td>').join('') + '</tr>' +
        '<tr><td><b>' + t('التقدير', 'Grade') + '</b></td>' + items.map(i => '<td class="en">' + E((i.x.cls.section === 'ar' ? i.r.total.label : i.r.total.grade) || '') + (i.x.approved ? ' <span class="tag ok">✓</span>' : '') + '</td>').join('') + '</tr></tbody></table></div></section>'
        : '<div class="empty">' + t('لا توجد نتائج بعد', 'No results yet') + '</div>') +
      (h.resits.length ? '<section class="c pad"><h2>' + t('الدور الثاني', 'Second round') + '</h2>' + h.resits.map(r => '<span class="tag">' + E(r.year) + ' · ' + E((items.flatMap(i => i.x.subjects).find(s => s.id === r.subjectId) || {}).name || '') + ': ' + (r.abs ? 'Abs' : r.value) + '</span>').join(' ') + '</section>' : '');
    return { title: t('ملف الطالب', 'Student file'), sub: E(h.student.name), body, bind(m) {
      $('#px', m).onclick = () => saveXlsx('Student-' + fileSafe(h.student.name) + '.xlsx', [['File', [[t('المادة', 'Subject')].concat(items.map(i => i.x.term.name + ' ' + i.x.term.year))].concat(subjects.map(nm => [nm].concat(items.map(i => { const r = i.r.rows.find(x => x.subject.name === nm); return !r ? '' : r.abs ? 'Abs' : r.pct == null ? '' : Math.round(r.pct * 10) / 10; }))), [[t('النسبة العامة', 'Overall %')].concat(items.map(i => i.r.total.pct == null ? '' : Math.round(i.r.total.pct * 10) / 10))]), [24].concat(items.map(() => 16))]]);
    } };
  }

  /* ---------- parents: the private link and the WhatsApp messages ---------- */
  const parentUrl = code => D.cfg.api.replace(/\/+$/, '') + '/parent.html?c=' + code;
  async function linksFor(studs, renew) { const r = await api('parentLinks', { studentIds: studs.map(s => s.id), renew: !!renew }); return r.codes || {}; }
  const waNumber = ph => { let n = String(ph || '').replace(/[^0-9+]/g, ''); if (n.startsWith('+')) n = n.slice(1); else if (n.startsWith('00')) n = n.slice(2); return n.length >= 8 ? n : ''; };
  function waMessage(s, c, url) {
    const tpl = (ST().waText || '').trim() || (isAr(c) ? 'السلام عليكم ولي أمر الطالب/ة {name}،\nنتيجة {term} للفصل {class} جاهزة. يمكنكم عرض الشهادة وتحميلها من الرابط:\n{link}\n{school}'
      : 'Dear parent of {name},\nThe {term} result for {class} is ready. View and download the report card here:\n{link}\n{school}');
    return tpl.replace(/\{name\}/g, s.name).replace(/\{class\}/g, c.name).replace(/\{term\}/g, isAr(c) && D.data.term.titleAr ? D.data.term.titleAr : termLabel(D.data.term)).replace(/\{link\}/g, url).replace(/\{school\}/g, ST().schoolName || D.me.school.name);
  }
  async function waDialog(c, studs) {
    let codes; try { codes = await run(() => linksFor(studs)); } catch (e) { return; }
    const sentKey = 'oozm-wa-' + D.cfg.code + '-' + D.data.term.id; let sent; try { sent = new Set(JSON.parse(localStorage.getItem(sentKey) || '[]')); } catch (e) { sent = new Set(); }
    const keep = () => { try { localStorage.setItem(sentKey, JSON.stringify([...sent].slice(-3000))); } catch (e) {} };
    const withPh = studs.filter(s => waNumber(s.phone)), noPh = studs.filter(s => !waNumber(s.phone));
    dialog('<h2>' + ic('chat') + ' ' + t('إرسال النتيجة عبر واتساب · ', 'Send the result on WhatsApp · ') + '<span class="en">' + E(c.name) + '</span></h2>' +
      '<p class="mu" style="margin:0;font-size:13px;line-height:1.7">' + t('اضغط «إرسال» لكل طالب: يفتح واتساب برسالة جاهزة فيها رابط شهادته الخاص، فتضغط إرسال ثم تعود للتالي.', 'Press “Send” for each student: WhatsApp opens with a ready message carrying their private report link; send it, then come back for the next.') + '</p>' +
      '<div class="row"><span class="tag ok" id="wan">' + [...sent].filter(id => withPh.some(s => s.id === id)).length + ' / ' + withPh.length + '</span><span class="grow"></span><button class="btn sm" id="wanext">' + ic('next', 'flip s') + t('التالي', 'Next') + '</button></div>' +
      '<div class="list" style="max-height:52vh;overflow:auto">' + withPh.map(s => '<div class="li" style="cursor:default"><span class="mid"><b>' + E(s.name) + '</b><small class="en">' + E(s.phone) + '</small></span><button class="btn sm' + (sent.has(s.id) ? ' g' : '') + '" data-wa="' + s.id + '">' + (sent.has(s.id) ? ic('check', 's') + t('أُرسلت', 'Sent') : ic('chat', 's') + t('إرسال', 'Send')) + '</button></div>').join('') + '</div>' +
      (noPh.length ? '<div class="note bad" style="flex-direction:column;gap:2px"><b>' + noPh.length + t(' طالب بلا رقم ولي أمر (أضفه من «الطلاب»):', ' students without a parent’s number (add it in Students):') + '</b><span>' + noPh.map(s => E(s.name)).join('، ') + '</span></div>' : '') +
      '<div class="acts"><button class="btn g" data-x>' + t('إغلاق', 'Close') + '</button></div>', (o, close) => {
      $('[data-x]', o).onclick = close;
      const send = async id => { const s = studs.find(x => x.id === id), code = codes[id]; if (!s || !code) return;
        await N.openUrl('https://wa.me/' + waNumber(s.phone) + '?text=' + encodeURIComponent(waMessage(s, c, parentUrl(code))));
        sent.add(id); keep(); const b = $('[data-wa="' + id + '"]', o); if (b) { b.classList.add('g'); b.innerHTML = ic('check', 's') + t('أُرسلت', 'Sent'); }
        $('#wan', o).textContent = [...sent].filter(x => withPh.some(q => q.id === x)).length + ' / ' + withPh.length; };
      $$('[data-wa]', o).forEach(b => b.onclick = () => send(+b.dataset.wa));
      $('#wanext', o).onclick = () => { const n = withPh.find(s => !sent.has(s.id)); if (n) send(n.id); else toast(t('أُرسلت لكل الطلاب', 'Sent to every student')); };
    });
  }
  async function linksDialog(c, studs) {
    let codes; try { codes = await run(() => linksFor(studs)); } catch (e) { return; }
    dialog('<h2>' + t('روابط أولياء الأمور · ', 'Parents’ links · ') + '<span class="en">' + E(c.name) + '</span></h2><p class="mu" style="margin:0;font-size:13px;line-height:1.7">' + t('لكل طالب رابط خاص يفتح شهاداته المعتمدة فقط، بدون حساب أو كلمة مرور. لا تشاركه إلا مع ولي أمره.', 'Each student has a private link that opens only their approved report cards, with no account or password. Share it only with their parent.') + '</p>' +
      '<div class="list" style="max-height:52vh;overflow:auto">' + studs.map(s => '<div class="li" style="cursor:default"><span class="mid"><b>' + E(s.name) + '</b><small class="en ltr" style="word-break:break-all">' + E(parentUrl(codes[s.id] || '')) + '</small></span><button class="ib sm" data-cp="' + s.id + '">' + ic('copy', 's') + '</button></div>').join('') + '</div>' +
      '<div class="acts"><button class="btn g" data-xl>' + ic('dl', 's') + 'Excel</button><span class="grow"></span><button class="btn" data-x>' + t('إغلاق', 'Close') + '</button></div>', (o, close) => {
      $('[data-x]', o).onclick = close;
      $$('[data-cp]', o).forEach(b => b.onclick = async () => { const u = parentUrl(codes[+b.dataset.cp]), ok = await N.copy(u); toast(ok === false ? u : t('تم نسخ الرابط', 'Link copied')); });
      $('[data-xl]', o).onclick = () => saveXlsx('Parents-links-' + fileSafe(c.name) + '.xlsx', [['Links', [[t('الطالب', 'Student'), t('رقم ولي الأمر', 'Parent’s number'), t('الرابط', 'Link')]].concat(studs.map(s => [s.name, s.phone || '', parentUrl(codes[s.id] || '')])), [30, 18, 60]]]);
    });
  }
  function printButtons(c, ok) {
    if (!ok.length || window.OOZ_DEMO || window.OOZ_OFFLINE) return '';
    return '<button class="btn g" data-wa30="' + c.id + '" title="WhatsApp">' + ic('chat', 's') + t('واتساب', 'WhatsApp') + '</button><button class="btn g" data-pl30="' + c.id + '">' + ic('key', 's') + t('روابط أولياء الأمور', 'Parents’ links') + '</button>';
  }
  function printBind(m, approved) {
    $$('[data-wa30]', m).forEach(b => b.onclick = () => { const c = D.data.cls.get(+b.dataset.wa30); waDialog(c, D.data.studsOf(c.id).filter(approved)); });
    $$('[data-pl30]', m).forEach(b => b.onclick = () => { const c = D.data.cls.get(+b.dataset.pl30); linksDialog(c, D.data.studsOf(c.id).filter(approved)); });
  }

  /* ---------- checks before a teacher sends a subject's marks ---------- */
  function checksFor(s, c, studs) {
    const d = D.data, out = [], vals = [];
    const cw = s.cw && s.cw.on ? s.cw : null, examMax = cw ? s.max - cw.weight : s.max;
    for (const x of studs) {
      const m = d.mk.get(x.id + ':' + s.id) || {};
      if (s.kind === 'grade') { if (!m.abs && !m.grade) out.push([x, t('بلا تقدير', 'No grade')]); continue; }
      if (!m.abs && m.value == null) { out.push([x, t('بلا درجة', 'No mark')]); continue; }
      if (m.abs) continue;
      if (m.value > examMax) out.push([x, t('أكبر من الدرجة القصوى ', 'Above the full mark ') + examMax]);
      if (m.value === 0) out.push([x, t('صفر: هل هو غائب (Abs)؟', 'Zero: absent (Abs)?')]);
      vals.push([x, m.value / examMax * 100]);
      if (cw) { const r = C.coursework(ST(), s, x.id, d.cwm); if (r && r.complete && r.weight) { const cp = r.score / r.weight * 100, ep = m.value / examMax * 100; if (Math.abs(cp - ep) >= 45) out.push([x, t('الامتحان ', 'Exam ') + Math.round(ep) + t('% وأعمال السنة ', '% but coursework ') + Math.round(cp) + '%']); } }
    }
    if (vals.length >= 6) {
      const mean = vals.reduce((a, v) => a + v[1], 0) / vals.length, sd = Math.sqrt(vals.reduce((a, v) => a + (v[1] - mean) ** 2, 0) / vals.length);
      if (sd < 0.5 && vals.length >= 6) out.push([null, t('كل الطلاب لهم الدرجة نفسها', 'Every student has the same mark')]);
      else if (sd > 0) vals.forEach(([x, v]) => { if (Math.abs(v - mean) > 2.5 * sd) out.push([x, t('درجة بعيدة جداً عن متوسط الفصل', 'Far from the class average') + ' (' + Math.round(v) + '% / ' + Math.round(mean) + '%)']); });
    }
    return out;
  }
  async function preSend(s, c, studs) {
    const w = checksFor(s, c, studs); if (!w.length) return true;
    return new Promise(res => dialog('<h2>' + ic('warn') + ' ' + t('راجع قبل الإرسال', 'Check before sending') + '</h2><p class="mu" style="margin:0;font-size:13px">' + t('وجدنا ما قد يكون خطأ. صحّحه، أو أرسل كما هو إن كان صحيحاً.', 'We found things that may be mistakes. Fix them, or send as it is if they are right.') + '</p>' +
      '<div class="list" style="max-height:50vh;overflow:auto">' + w.map(([x, msg]) => '<div class="li" style="cursor:default"><span style="color:var(--red)">' + ic('warn', 's') + '</span><span class="mid"><b>' + E(x ? x.name : t('الفصل كله', 'The whole class')) + '</b><small>' + E(msg) + '</small></span></div>').join('') + '</div>' +
      '<div class="acts"><button class="btn" data-fix>' + t('العودة للتصحيح', 'Go back and fix') + '</button><button class="btn g" data-go>' + t('إرسال كما هو', 'Send as it is') + '</button></div>', (o, close) => {
      $('[data-fix]', o).onclick = () => { close(); res(false); }; $('[data-go]', o).onclick = () => { close(); res(true); }; }));
  }

  /* ---------- settings ---------- */
  function settingsHtml(st) {
    const a = AN(), y = curYear(), ts = yearTerms(y);
    return '<section class="c pad col"><h2>' + t('النتيجة السنوية والدور الثاني', 'Year result and second round') + '</h2>' +
      '<label class="check"><input type="checkbox" id="anon"' + (a.on ? ' checked' : '') + '><span>' + t('حساب نتيجة سنوية من فصول العام بأوزان (اختياري)، وطباعة شهادة نهاية العام', 'Work out a year result from the year’s terms with weights (optional), and print a year-end report card') + '</span></label>' +
      '<div class="col" id="anmore" style="gap:8px;padding-inline-start:28px"' + (a.on ? '' : ' hidden') + '><span class="mu" style="font-size:13px">' + t('وزن كل فصل في العام ', 'Weight of each term in ') + '<span class="en">' + E(y) + '</span>' + t(' (مثلاً 40 و 60). الفصل بوزن 0 لا يدخل.', ' (e.g. 40 and 60). A term weighted 0 is left out.') + '</span>' +
      (ts.length ? ts.map(x => '<div class="row" style="gap:8px"><span class="grow en">' + E(x.name) + '</span><input class="inp en" type="number" min="0" max="100" data-anw="' + x.id + '" value="' + (a.weights[x.id] != null ? a.weights[x.id] : '') + '" style="width:90px;min-height:38px"><span>%</span></div>').join('') : '<span class="mu">' + t('أضف فصول العام أولاً', 'Add the year’s terms first') + '</span>') + '</div>' +
      '<b style="font-size:14px">' + t('درجة من ينجح في الدور الثاني', 'A pass in the second round counts as') + '</b><div class="radio">' + [['min', 'درجة النجاح فقط', 'The pass mark only'], ['full', 'الدرجة كما هي', 'The mark as it is']].map(([v, x, e]) => '<label class="' + ((st.resitCap || 'min') === v ? 'on' : '') + '"><input type="radio" name="rcap" value="' + v + '"' + ((st.resitCap || 'min') === v ? ' checked' : '') + '><span>' + t(x, e) + '</span></label>').join('') + '</div>' +
      '<div class="f" style="max-width:260px"><label for="rsk">' + t('المعرّض للرسوب: راسب في هذا العدد من المواد أو أكثر', 'At risk: failing this many subjects or more') + '</label><input class="inp en" type="number" id="rsk" min="1" max="10" value="' + (st.risk || 2) + '"></div>' +
      '<button class="btn g sm" id="newyear" style="align-self:flex-start">' + ic('up', 's') + t('عام دراسي جديد (الترفيع)', 'New school year (promotion)') + '</button></section>' +
      '<section class="c pad col"><h2>' + t('رسالة واتساب لأولياء الأمور', 'WhatsApp message to parents') + '</h2><span class="mu" style="font-size:13px;line-height:1.7">' + t('اتركها فارغة للرسالة الافتراضية. يمكنك استعمال: ', 'Leave it empty for the default message. You can use: ') + '<span class="en ltr">{name} {class} {term} {link} {school}</span></span><textarea id="watx" rows="4">' + E(st.waText || '') + '</textarea></section>';
  }
  function settingsBind(m) { const c = $('#anon', m); if (c) c.onchange = () => { $('#anmore', m).hidden = !c.checked; }; const ny = $('#newyear', m); if (ny) ny.onclick = () => go('promote', {});
    $$('input[name=rcap]', m).forEach(r => r.onchange = () => $$('input[name=rcap]', m).forEach(x => x.parentElement.classList.toggle('on', x.checked))); }
  function settingsRead(m) {
    const w = Object.assign({}, AN().weights); $$('[data-anw]', m).forEach(i => { if (i.value === '') delete w[i.dataset.anw]; else w[i.dataset.anw] = +i.value; });
    return { annual: { on: $('#anon', m).checked, weights: w }, resitCap: ($('input[name=rcap]:checked', m) || {}).value || 'min', risk: +$('#rsk', m).value || 2, waText: $('#watx', m).value };
  }

  /* ---------- the administrator's code by e-mail (in "My account" and the settings) ---------- */
  function twofaHtml() {
    const u = D.me.user; if (!(u.role === 'admin' || (u.scope || {}).principal) || window.OOZ_OFFLINE) return '';   // offline: no e-mail
    return '<section class="c pad col"><h2>' + ic('key') + ' ' + t('رمز إضافي عند الدخول', 'Extra code at sign-in') + '</h2><span class="mu" style="font-size:13px;line-height:1.7">' + t('لأن حسابك يملك صلاحيات كبيرة: بعد كلمة المرور يصلك رمز من 6 أرقام على بريدك، صالح 10 دقائق.', 'Because your account can do a lot: after the password, a 6-digit code comes to your e-mail, valid for 10 minutes.') + '</span>' +
      (u.twofa ? '<div class="note ok">' + ic('check', 's') + t('مفعّل على ', 'On, sent to ') + '<b class="en">' + E(u.email) + '</b></div><button class="btn d sm" id="tfoff" style="align-self:flex-start">' + t('إيقاف', 'Switch off') + '</button>'
        : !D.me.mail ? '<div class="note">' + ic('warn', 's') + t('البريد غير مُعدّ على الخادم بعد (RESEND_API_KEY).', 'E-mail is not set up on the server yet (RESEND_API_KEY).') + '</div>'
        : '<div class="row"><input class="inp en ltr grow" id="tfmail" type="email" placeholder="name@example.com" value="' + E(u.email || '') + '"><button class="btn" id="tfon">' + t('تفعيل', 'Switch on') + '</button></div>') + '</section>';
  }
  function twofaBind(m) {
    const on = $('#tfon', m); if (on) on.onclick = async () => {
      const r = await run(() => api('twofaStart', { email: $('#tfmail', m).value }));
      const code = await codeAsk(t('أرسلنا رمزاً إلى ', 'We sent a code to ') + r.email); if (!code) return;
      await run(() => api('twofaConfirm', { ticket: r.ticket, code }), t('تم التفعيل', 'Switched on')); await reloadMe(); render(); };
    const off = $('#tfoff', m); if (off) off.onclick = () => dialog('<h2>' + t('إيقاف الرمز الإضافي', 'Switch off the extra code') + '</h2><div class="f"><label for="tfp">' + t('كلمة المرور', 'Password') + '</label><input id="tfp" type="password"></div><div class="acts"><button class="btn g" data-x>' + t('إلغاء', 'Cancel') + '</button><button class="btn d" data-ok>' + t('إيقاف', 'Switch off') + '</button></div>', (o, close) => {
      $('[data-x]', o).onclick = close; $('[data-ok]', o).onclick = async () => { await run(() => api('twofaOff', { password: $('#tfp', o).value }), t('تم', 'Done')); close(); await reloadMe(); render(); }; });
  }
  const codeAsk = msg => new Promise(res => dialog('<h2>' + t('رمز التحقق', 'Verification code') + '</h2><p class="mu" style="margin:0">' + E(msg) + '</p><div class="f"><label for="c6">' + t('الرمز (6 أرقام)', 'Code (6 digits)') + '</label><input id="c6" class="en" inputmode="numeric" maxlength="6" autocomplete="one-time-code" style="letter-spacing:6px;font-size:22px;text-align:center"></div><div class="acts"><button class="btn g" data-x>' + t('إلغاء', 'Cancel') + '</button><button class="btn" data-ok>' + t('تأكيد', 'Confirm') + '</button></div>', (o, close) => {
    const go2 = () => { const v = $('#c6', o).value.trim(); if (!/^\d{6}$/.test(v)) return; close(); res(v); };
    $('[data-x]', o).onclick = () => { close(); res(null); }; $('[data-ok]', o).onclick = go2; $('#c6', o).onkeydown = e => { if (e.key === 'Enter') go2(); }; }));

  return { annualScreen, resitScreen, promoteScreen, riskScreen, riskCard, compareScreen, profileScreen, waDialog, linksDialog, printButtons, printBind, preSend, settingsHtml, settingsBind, settingsRead, twofaHtml, twofaBind, codeAsk, annualOn: () => AN().on, loadYear, yearResult, parentUrl };
};
})(this);
