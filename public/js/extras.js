/* Ooz Marks 2.7 — coursework and remarks.
   Coursework: a subject's tests through the term (unit tests…), each with its own full mark, turned into a part of the
   subject's mark (e.g. 10 of 100); the final exam then has the rest (90). The principal turns it on per subject and says
   where it shows: the class spreadsheet (every test, the coursework and the exam) and/or the report (coursework + exam).
   Remarks: behaviour and other per-student remarks (ready phrases and/or a note), switched on in the settings, written by
   the class teacher, shown on the spreadsheet and/or the report. Built on the app's helpers (passed in by app.js). */
(function (root) {
'use strict';
root.OozExtrasInit = function (X) {
  const { D, t, E, ic, api, run, toast, $, $$, dialog, render, load, ST, isAr, stageOf, confirmBox, errText, tab, classSelect } = X, P = X.perm;   // P: 2.8 permissions
  const C = () => root.OozCalc;
  const n2 = v => C().fmt(v, 2);
  const ord = ['الأولى', 'الثانية', 'الثالثة', 'الرابعة', 'الخامسة', 'السادسة', 'السابعة', 'الثامنة', 'التاسعة', 'العاشرة'];
  const unitName = (i, ar) => ar ? 'الوحدة ' + (ord[i] || (i + 1)) : 'Unit ' + (i + 1);
  const ABS = /^(غ|غائب|a|abs|absent)$/i;

  /* ---------- the subject dialog: coursework ---------- */
  function cwHtml(c, s) {
    const cw = (s && s.cw && s.cw.items && s.cw.items.length) ? s.cw : { on: false, items: [0, 1].map(i => ({ id: '', name: unitName(i, isAr(c)), max: 20 })), weight: 10, method: 'sum', sheet: true, result: true };
    const item = (it, i) => '<div class="cwit"><span class="k en">' + (i + 1) + '</span><input class="inp" data-cn dir="auto" maxlength="30" value="' + E(it.name) + '" data-cid="' + E(it.id || '') + '"><span class="mu" style="font-size:13px">' + t('من', 'of') + '</span><input class="inp en" data-cm type="number" inputmode="decimal" value="' + it.max + '"><button class="ib sm" data-cdel aria-label="' + t('حذف', 'Remove') + '">' + ic('trash', 's') + '</button></div>';
    return '<div class="cwbox" id="cwbox"><label class="check"><input type="checkbox" id="cwon"' + (cw.on ? ' checked' : '') + '><span><b>' + t('درجات أعمال السنة', 'Coursework marks') + '</b><br><small class="mu">' + t('اختبارات الوحدات وغيرها خلال الفصل، تُجمع في جزء من درجة المادة', 'Unit tests and others through the term, gathered into part of the subject’s mark') + '</small></span></label>' +
      '<div id="cwbody" class="col" style="gap:10px"' + (cw.on ? '' : ' hidden') + '><span class="lb">' + t('الاختبارات ودرجة كل منها', 'The tests and the full mark of each') + '</span><div id="cwitems" class="col" style="gap:6px">' + cw.items.map(item).join('') + '</div>' +
      '<button class="btn g sm" id="cwadd" style="align-self:flex-start">' + ic('plus', 's') + t('إضافة اختبار', 'Add a test') + '</button>' +
      '<div class="grid2"><div class="f"><label for="cww">' + t('تُحوَّل كلها إلى درجة من', 'All turned into a mark out of') + '</label><input id="cww" class="en" type="number" inputmode="decimal" value="' + cw.weight + '"></div>' +
      '<div class="f"><span class="lb">' + t('طريقة الحساب', 'Worked out by') + '</span><div class="chips">' + [['sum', 'مجموع الدرجات', 'Adding the marks'], ['avg', 'متوسط النسب', 'Average of the percentages']].map(([k, a, e]) => '<button class="chip' + (cw.method === k ? ' on' : '') + '" data-cwm="' + k + '">' + t(a, e) + '</button>').join('') + '</div></div></div>' +
      '<span class="lb">' + t('تظهر في', 'Shown on') + '</span><div class="chips">' + [['sheet', 'الكشف التجميعي', 'The spreadsheet'], ['result', 'النتيجة (الشهادة)', 'The report card']].map(([k, a, e]) => '<button class="chip' + (cw[k] !== false ? ' on' : '') + '" data-cws="' + k + '">' + ic('check', 's') + t(a, e) + '</button>').join('') + '</div>' +
      '<div class="cweq" id="cweq"></div>' +
      '<label class="check"><input type="checkbox" id="cwall"><span>' + t('نفس الإعداد لهذه المادة في كل الفصول', 'The same for this subject in every class') + '</span></label></div></div>';
  }
  function cwBind(o, c) {
    const on = $('#cwon', o), body = $('#cwbody', o), list = $('#cwitems', o);
    let method = ($('[data-cwm].on', o) || {}).dataset ? $('[data-cwm].on', o).dataset.cwm : 'sum';
    const show = { sheet: $('[data-cws=sheet]', o).classList.contains('on'), result: $('[data-cws=result]', o).classList.contains('on') };
    const items = () => $$('.cwit', list).map(r => ({ id: $('[data-cn]', r).dataset.cid, name: $('[data-cn]', r).value.trim(), max: +$('[data-cm]', r).value }));
    const eq = () => {
      const its = items().filter(x => x.max > 0), tot = its.reduce((a, x) => a + x.max, 0), w = +$('#cww', o).value || 0, mx = +$('#sx', o).value || 0;
      $$('.cwit .k', list).forEach((k, i) => k.textContent = i + 1);
      $('#cweq', o).innerHTML = (method === 'sum' ? t('المجموع <b>' + tot + '</b> ← يُقسم على ' + tot + ' ويُضرب في <b>' + w + '</b>', 'Total <b>' + tot + '</b> → divided by ' + tot + ', times <b>' + w + '</b>')
        : t('متوسط نسب ' + its.length + ' اختبارات × <b>' + w + '</b>', 'Average percentage of ' + its.length + ' tests × <b>' + w + '</b>')) + '<br>' +
        (w > 0 && w < mx ? t('المادة من <b>' + mx + '</b> = أعمال السنة <b>' + w + '</b> + الامتحان النهائي <b>' + (mx - w) + '</b>', 'Subject out of <b>' + mx + '</b> = coursework <b>' + w + '</b> + final exam <b>' + (mx - w) + '</b>')
          : '<span style="color:#FF9C88">' + t('درجة أعمال السنة يجب أن تكون أقل من درجة المادة (' + mx + ')', 'The coursework must be less than the subject’s mark (' + mx + ')') + '</span>');
      const lbl = $('label[for=sx]', o); if (lbl) lbl.textContent = on.checked ? t('درجة المادة كاملة (مع أعمال السنة)', 'Subject’s full mark (with coursework)') : (isAr(c) ? t('الدرجة الكاملة', 'Max. marks') : t('الدرجة النهائية', 'Max. marks'));
    };
    on.onchange = () => { body.hidden = !on.checked; eq(); };
    const bindRow = r => { $('[data-cdel]', r).onclick = () => { if ($$('.cwit', list).length > 1) { r.remove(); eq(); } }; $$('input', r).forEach(i => i.oninput = eq); };
    $$('.cwit', list).forEach(bindRow);
    $('#cwadd', o).onclick = () => { const n = $$('.cwit', list).length; if (n >= 20) return; const d = document.createElement('div'); d.className = 'cwit';
      d.innerHTML = '<span class="k en"></span><input class="inp" data-cn dir="auto" maxlength="30" value="' + E(unitName(n, isAr(c))) + '" data-cid=""><span class="mu" style="font-size:13px">' + t('من', 'of') + '</span><input class="inp en" data-cm type="number" inputmode="decimal" value="20"><button class="ib sm" data-cdel aria-label="' + t('حذف', 'Remove') + '">' + ic('trash', 's') + '</button>';
      list.appendChild(d); bindRow(d); eq(); $('[data-cn]', d).select(); };
    $$('[data-cwm]', o).forEach(b => b.onclick = () => { method = b.dataset.cwm; $$('[data-cwm]', o).forEach(x => x.classList.toggle('on', x === b)); eq(); });
    $$('[data-cws]', o).forEach(b => b.onclick = () => { const k = b.dataset.cws; if (show[k] && !show[k === 'sheet' ? 'result' : 'sheet']) return toast(t('اختر مكاناً واحداً على الأقل', 'Pick at least one'), true); show[k] = !show[k]; b.classList.toggle('on', show[k]); });
    $('#cww', o).oninput = eq; $('#sx', o).addEventListener('input', eq); eq();
    return { get: () => ({ on: on.checked, items: items().filter(x => x.name && x.max > 0), weight: +$('#cww', o).value, method, sheet: show.sheet, result: show.result }), all: () => $('#cwall', o).checked };
  }

  /* ---------- progress: a student is done when the exam and every test are in ---------- */
  function done(sub, stu) {
    const d = D.data, m = d.mk.get(stu.id + ':' + sub.id);
    const exam = !!m && (m.abs || m.value != null || !!m.grade);
    if (!exam || !(sub.cw && sub.cw.on) || m.abs) return exam;
    return sub.cw.items.every(it => { const x = d.cwm.get(stu.id + ':' + sub.id + ':' + it.id); return x && (x.abs || x.value != null); });
  }

  /* ---------- the teacher's entry screen for a subject with coursework ---------- */
  function entry(s, c, studs, ro) {
    const d = D.data, cw = s.cw, exMax = s.max - cw.weight, ar = isAr(c);
    const val = (m) => !m ? '' : m.abs ? (ar ? 'غ' : 'Abs') : m.value == null ? '' : m.value;
    const card = (x, i) => { const ap = d.ap.has(x.id), m = d.mk.get(x.id + ':' + s.id) || {}, dis = ro || ap ? ' disabled' : '';
      return '<div class="c pad cwcard" data-row="' + x.id + '"><div class="row" style="flex-wrap:nowrap"><span class="mu en" style="font-size:12px">' + (i + 1) + '</span><b class="grow nm" dir="auto">' + E(x.name) + '</b><span class="tag wa cwtag" data-cwv="' + x.id + '"></span></div>' +
        '<div class="cwgrid" style="--n:' + Math.min(6, cw.items.length) + '">' + cw.items.map((it, k) => '<label class="cwu"><small dir="ltr" title="' + E(it.name) + '"><b class="en">' + (k + 1) + '</b> <span class="en" dir="ltr">/' + it.max + '</span></small><input class="mark sm" data-it="' + x.id + ':' + it.id + '" data-max="' + it.max + '" inputmode="text" value="' + E(val(d.cwm.get(x.id + ':' + s.id + ':' + it.id))) + '"' + dis + '></label>').join('') + '</div>' +
        '<div class="row cwex"><span class="mu" style="font-size:13px">' + t('الامتحان النهائي', 'Final exam') + '</span><input class="mark" data-mark="' + x.id + '" inputmode="decimal" value="' + (m.abs || m.value == null ? '' : m.value) + '"' + (ro || ap || m.abs ? ' disabled' : '') + '><span class="mu en" dir="ltr" style="font-size:13px">/ ' + exMax + '</span><button class="absb' + (m.abs ? ' on' : '') + '" data-abs="' + x.id + '"' + dis + '>Abs</button><span class="grow"></span><span class="cwtot" data-tot="' + x.id + '"></span></div></div>'; };
    const body = '<div class="row"><span class="tag dk" style="min-height:32px">' + t('أعمال السنة ', 'Coursework ') + cw.weight + ' + ' + t('النهائي ', 'exam ') + exMax + ' = ' + s.max + '</span><span class="mu grow" id="cnt"></span></div>' +
      (ro ? '<div class="lock">' + ic('lock', 's') + (d.sb.has(s.id) ? t('أرسلت هذه الدرجات، ولا يمكنك التعديل إلا إذا أُعيدت إليك.', 'You sent these marks; you can edit only if they come back to you.') : d.term.locked ? t('هذا الفصل الدراسي مقفل.', 'This term is locked.') : t('انتهت التجربة: للعرض فقط.', 'Trial ended: view only.')) + '</div>'
        : '<div class="note">' + ic('check', 's') + t('تُحفظ كل درجة تلقائياً. اكتب «غ» لمن غاب عن اختبار، واضغط Abs لمن غاب عن الامتحان النهائي. أعمال السنة والمجموع يُحسبان وحدهما.', 'Each mark saves by itself. Type “a” for a student absent from a test, press Abs for one absent from the final exam. Coursework and total work themselves out.') + '</div>') +
      '<div class="c pad cwleg">' + cw.items.map((it, k) => '<span><b class="en">' + (k + 1) + '</b> ' + E(it.name) + ' <span class="en mu" dir="ltr">/' + it.max + '</span></span>').join('') + '</div>' +
      '<div class="col" style="gap:10px">' + (studs.map(card).join('') || '<p class="mu">' + t('لا يوجد طلاب', 'No students') + '</p>') + '</div>' +
      (ro || s.teacherId !== D.me.user.id ? '' : '<div class="sticky col" style="gap:6px"><span class="mu" style="font-size:12px;text-align:center">' + t('بعد الإرسال لا يمكنك التعديل إلا إذا أُعيدت إليك', 'After sending, you can edit only if it comes back to you') + '</span><button class="btn" id="send" style="width:100%;min-height:52px;font-size:16px">' + ic('check') + '<span id="sendt"></span></button></div>');
    const bind = m => {
      const pend = new Map(), pendEx = new Map(); let timer = null, saving = Promise.resolve();
      const parse = (raw, max) => { raw = String(raw || '').trim().replace(/[٠-٩]/g, x => '٠١٢٣٤٥٦٧٨٩'.indexOf(x)).replace(',', '.'); if (!raw) return { v: null }; if (ABS.test(raw)) return { abs: true }; const n = Number(raw); return !isFinite(n) || n < 0 || n > max ? { bad: true } : { v: n }; };
      const local = id => { const map = new Map(); for (const it of cw.items) { const p = parse($('[data-it="' + id + ':' + it.id + '"]', m).value, it.max); if (!p.bad) map.set(id + ':' + s.id + ':' + it.id, p.abs ? { abs: true } : { value: p.v }); }
        const ex = parse($('[data-mark="' + id + '"]', m).value, exMax), abs = $('[data-abs="' + id + '"]', m).classList.contains('on'); return { map, ex, abs }; };
      const paint = () => { let n = 0;
        for (const x of studs) {
          const L = local(x.id), r = C().student(ST(), [s], { id: x.id }, new Map([[x.id + ':' + s.id, L.abs ? { abs: true } : { value: L.ex.v == null || L.ex.bad ? null : L.ex.v }]]), c.section, L.map).rows[0];
          for (const it of cw.items) { const inp = $('[data-it="' + x.id + ':' + it.id + '"]', m), p = parse(inp.value, it.max); inp.classList.toggle('bad', !!p.bad); inp.classList.toggle('empty', !ro && !p.bad && p.v == null && !p.abs); inp.classList.toggle('ab', !!p.abs); }
          const ei = $('[data-mark="' + x.id + '"]', m); ei.classList.toggle('bad', !!L.ex.bad); ei.classList.toggle('empty', !ro && !L.abs && !L.ex.bad && L.ex.v == null);
          $('[data-cwv="' + x.id + '"]', m).innerHTML = t('أعمال السنة ', 'Coursework ') + '<span class="en" dir="ltr"><b>' + (r.cw && r.cw.score != null ? n2(r.cw.score) : '—') + '</b> / ' + cw.weight + '</span>';
          const tt = $('[data-tot="' + x.id + '"]', m); tt.innerHTML = r.abs ? 'Abs' : t('المجموع ', 'Total ') + '<b class="en">' + (r.value == null ? '—' : n2(r.value)) + '</b>'; tt.classList.toggle('fail', !!r.fail);
          if (r.abs || (r.cw && r.cw.complete && L.ex.v != null && !L.ex.bad)) n++;
        }
        $('#cnt', m).textContent = n + ' / ' + studs.length;
        const sb = $('#send', m); if (sb) { sb.disabled = n < studs.length; $('#sendt', m).textContent = n < studs.length ? t('إرسال الدرجات (باقٍ ' + (studs.length - n) + ')', 'Send marks (' + (studs.length - n) + ' left)') : t('إرسال الدرجات للمراجعة', 'Send marks for review'); } };
      const flush = () => { if (!pend.size && !pendEx.size) return saving; const a = [...pend.values()], b = [...pendEx.values()]; pend.clear(); pendEx.clear();
        saving = saving.then(async () => {
          try { if (a.length) { await api('saveCw', { termId: d.term.id, subjectId: s.id, entries: a }); a.forEach(e => d.cwm.set(e.studentId + ':' + s.id + ':' + e.item, { studentId: e.studentId, subjectId: s.id, item: e.item, value: e.abs ? null : e.value, abs: e.abs })); } }
          catch (e) { if (!e.silent) toast(errText(e), true); a.forEach(x => pend.set(x.studentId + ':' + x.item, x)); }
          try { if (b.length) { await api('saveMarks', { termId: d.term.id, subjectId: s.id, entries: b }); b.forEach(e => d.mk.set(e.studentId + ':' + s.id, { studentId: e.studentId, subjectId: s.id, value: e.abs ? null : e.value === '' ? null : +e.value, abs: e.abs })); } }
          catch (e) { if (!e.silent) toast(errText(e), true); b.forEach(x => pendEx.set(x.studentId, x)); }
        }); return saving; };
      const later = () => { clearTimeout(timer); timer = setTimeout(flush, 700); };
      $$('[data-it]', m).forEach(inp => { inp.oninput = () => { paint(); const [sid, item] = inp.dataset.it.split(':'); const p = parse(inp.value, +inp.dataset.max); if (p.bad) return;
        pend.set(sid + ':' + item, { studentId: +sid, item, value: p.abs ? null : p.v, abs: !!p.abs }); later(); };
        inp.onblur = () => { const p = parse(inp.value, +inp.dataset.max); if (p.abs) inp.value = ar ? 'غ' : 'Abs'; }; });
      $$('[data-mark]', m).forEach(inp => { inp.oninput = () => { paint(); const id = +inp.dataset.mark, p = parse(inp.value, exMax); if (p.bad || p.abs) return; pendEx.set(id, { studentId: id, value: p.v == null ? '' : p.v, abs: false }); later(); }; });
      $$('[data-abs]', m).forEach(b => b.onclick = () => { const id = +b.dataset.abs, on = !b.classList.contains('on'); b.classList.toggle('on', on); const inp = $('[data-mark="' + id + '"]', m); inp.disabled = on; if (on) inp.value = ''; paint(); pendEx.set(id, { studentId: id, value: '', abs: on }); later(); });
      // Enter: save now, then the next box (tests, then the exam, then the next student)
      const all = () => $$('[data-it]:not([disabled]),[data-mark]:not([disabled])', m);
      all().forEach(inp => inp.addEventListener('keydown', e => { if (e.key !== 'Enter') return; e.preventDefault(); inp.dispatchEvent(new Event('input')); clearTimeout(timer); flush().then(() => window.savedFlash && window.savedFlash(inp)); const a = all(), i = a.indexOf(inp); if (a[i + 1]) a[i + 1].focus(); else inp.blur(); }));
      const sb = $('#send', m); if (sb) sb.onclick = async () => { clearTimeout(timer); await run(() => flush()); if (D.preSend && !(await D.preSend(s, c, studs))) return; if (!(await confirmBox(t('إرسال درجات ' + E(s.name) + ' · ' + E(c.name) + ' للمراجعة؟ بعدها لا يمكنك التعديل إلا إذا أُعيدت إليك.', 'Send ' + E(s.name) + ' · ' + E(c.name) + ' for review? You cannot edit afterwards unless it comes back to you.'), t('إرسال', 'Send')))) return;
        await run(() => api('submitMarks', { termId: d.term.id, subjectId: s.id }), t('تم الإرسال', 'Sent')); await load(d.term.id); render(); };
      D.leaving = () => { clearTimeout(timer); return flush(); };
      paint();
    };
    return { body, bind };
  }

  /* ---------- the principal: one student's coursework and exam ---------- */
  function cwDialog(st, sb) {
    const d = D.data, cw = sb.cw, exMax = sb.max - cw.weight, m = d.mk.get(st.id + ':' + sb.id) || {}, ar = isAr(d.cls.get(st.classId));
    const v = x => !x ? '' : x.abs ? (ar ? 'غ' : 'Abs') : x.value == null ? '' : x.value;
    dialog('<h2 class="en" dir="auto">' + E(st.name) + '</h2><p class="mu" style="margin:0" dir="auto">' + E(sb.name) + ' · ' + t('أعمال السنة ', 'coursework ') + cw.weight + ' + ' + t('النهائي ', 'exam ') + exMax + '</p>' +
      '<div class="cwgrid" style="--n:' + Math.min(4, cw.items.length) + '">' + cw.items.map(it => '<label class="cwu"><small dir="auto">' + E(it.name) + ' <span class="en" dir="ltr">/' + it.max + '</span></small><input class="mark sm" data-di="' + it.id + '" data-max="' + it.max + '" value="' + E(v(d.cwm.get(st.id + ':' + sb.id + ':' + it.id))) + '"></label>').join('') + '</div>' +
      '<div class="row"><span class="mu">' + t('الامتحان النهائي', 'Final exam') + '</span><input class="mark" id="mv" inputmode="decimal" value="' + (m.abs || m.value == null ? '' : m.value) + '"' + (m.abs ? ' disabled' : '') + '><span class="mu en">/ ' + exMax + '</span><button class="absb' + (m.abs ? ' on' : '') + '" id="ma">Abs</button></div>' +
      '<p class="mu" style="margin:0;font-size:13px">' + t('اكتب «غ» لمن غاب عن اختبار.', 'Type “a” for a student absent from a test.') + '</p>' +
      (d.ap.has(st.id) ? '<div class="note">' + ic('warn', 's') + t('هذه النتيجة معتمدة. التعديل يغيّر الشهادة المطبوعة.', 'This result is approved. Changing it changes the printed report.') + '</div>' : '') +
      '<div class="acts"><button class="btn g" data-x>' + t('إلغاء', 'Cancel') + '</button><button class="btn" data-ok>' + t('حفظ', 'Save') + '</button></div>', (o, close) => {
      let abs = !!m.abs; $('#ma', o).onclick = () => { abs = !abs; $('#ma', o).classList.toggle('on', abs); $('#mv', o).disabled = abs; };
      $('[data-x]', o).onclick = close;
      $('[data-ok]', o).onclick = async () => {
        const entries = []; for (const inp of $$('[data-di]', o)) { const raw = inp.value.trim(); const a = ABS.test(raw); const n = raw === '' || a ? null : Number(raw.replace(',', '.'));
          if (!a && raw !== '' && (!isFinite(n) || n < 0 || n > +inp.dataset.max)) return toast(errText({ code: 'range' }) + ' (' + raw + ')', true); entries.push({ studentId: st.id, item: inp.dataset.di, value: n, abs: a }); }
        const raw = String($('#mv', o).value).trim();
        await run(async () => { await api('saveCw', { termId: d.term.id, subjectId: sb.id, entries }); await api('saveMarks', { termId: d.term.id, subjectId: sb.id, entries: [{ studentId: st.id, value: $('#mv', o).value, abs }] }); });
        // keep what was saved here instead of reloading the whole term from the database
        entries.forEach(e => d.cwm.set(e.studentId + ':' + sb.id + ':' + e.item, { studentId: e.studentId, subjectId: sb.id, item: e.item, value: e.abs ? null : e.value, abs: e.abs }));
        d.mk.set(st.id + ':' + sb.id, { studentId: st.id, subjectId: sb.id, value: abs || raw === '' ? null : Number(raw.replace(',', '.')), abs });
        close(); render(); };
    });
  }

  /* ---------- remarks (behaviour…) ---------- */
  const items = () => (ST().remarks || []).filter(x => x.on);
  const rName = (x, c) => isAr(c) ? x.name : (x.nameEn || x.name);
  const rPhrases = (x, c) => isAr(c) ? x.phrases : (x.phrasesEn && x.phrasesEn.length ? x.phrasesEn : x.phrases);
  const rText = (r, c) => !r ? '' : [r.choice, r.note].filter(Boolean).join(isAr(c) ? ' — ' : ' — ');
  /** Remarks of one student for the report (result) or the spreadsheet (sheet). */
  function remarksOf(st, where) { const c = D.data.cls.get(st.classId); return items().filter(x => x[where]).map(x => ({ id: x.id, name: rName(x, c), text: rText(D.data.rm.get(st.id + ':' + x.id), c) })); }
  /* done: every item with ready phrases has one picked (a note-only item is optional) */
  const rmDone = st => { const its = items(), need = its.filter(x => x.phrases.length); const has = x => { const r = D.data.rm.get(st.id + ':' + x.id); return r && (r.choice || r.note); };
    return need.length ? need.every(has) : its.some(has); };
  function classesForRemarks() { const d = D.data, me = D.me.user; return d.classes.filter(c => c.classTeacherId === me.id || P.reviewer()); }

  async function screen(p) {
    const d = D.data, list = classesForRemarks(), its = items();
    const title = its.length === 1 ? rName(its[0], { section: D.cfg.lang === 'ar' ? 'ar' : 'en' }) : t('السلوك والتعليقات', 'Remarks');
    if (!its.length) return { title, body: '<div class="empty">' + t('لم يفعّل المدير السلوك أو التعليقات بعد', 'The principal has not switched remarks on yet') + '</div>' };
    const c = list.find(x => x.id === +p.classId) || list.find(x => x.id === D.lastRm) || list[0];
    if (!c) return { title, body: '<div class="empty">' + t('لست مربي فصل', 'You are not a class teacher') + '</div>' };
    D.lastRm = c.id;
    const w = P.classWriter(c), row = d.crs.get(c.id), chief = w === 'review' && P.isPrincipal();
    const studs = d.studsOf(c.id), ro0 = !w || (w === 'own' && d.term.locked) || D.me.school.status.state === 'expired';
    const ok = studs.filter(rmDone).length;
    const card = (s, i) => { const ro = ro0 || (d.ap.has(s.id) && !chief);
      return '<div class="c pad rmcard" data-st="' + s.id + '"><div class="row" style="flex-wrap:nowrap"><span class="av">' + E((s.name.trim()[0] || '·')) + '</span><b class="grow" dir="auto">' + E(s.name) + '</b><span class="mu en" style="font-size:12px">' + (s.number ? E(s.number) : String(i + 1).padStart(2, '0')) + '</span>' + (d.ap.has(s.id) ? '<span class="tag ok">' + ic('lock', 's') + '</span>' : '') + '</div>' +
        its.map(x => { const r = d.rm.get(s.id + ':' + x.id) || {}, ph = rPhrases(x, c);
          return '<div class="rmit">' + (its.length > 1 ? '<small class="mu" dir="auto">' + E(rName(x, c)) + '</small>' : '') +
            (ph.length ? '<div class="chips rmch">' + ph.map((w, k) => '<button class="chip' + (r.choice === w ? ' on rk' + Math.min(k, 3) : '') + '" data-rc="' + s.id + ':' + x.id + '" data-w="' + E(w) + '"' + (ro ? ' disabled' : '') + ' dir="auto">' + E(w) + '</button>').join('') + '</div>' : '') +
            (x.note ? '<input class="inp rmnote" data-rn="' + s.id + ':' + x.id + '" dir="auto" maxlength="300" placeholder="' + (ph.length ? t('ملاحظة (اختيارية)', 'Note (optional)') : t('اكتب هنا', 'Write here')) + '" value="' + E(r.note || '') + '"' + (ro ? ' disabled' : '') + '>' : '') + '</div>'; }).join('') + '</div>'; };
    const body = (list.length > 1 ? '<div class="row">' + classSelect('cls', c.id, x => list.includes(x)) + '</div>' : '') +
      '<div class="row"><span class="tag" style="min-height:32px" id="rmcnt">' + ok + ' / ' + studs.length + '</span><span class="mu" style="font-size:13px">' + t('اختر عبارة لكل طالب. تُحفظ وحدها.', 'Pick a phrase for each student. It saves by itself.') + '</span></div>' +
      P.classBar(c, w) +
      '<div class="cards rmcards">' + (studs.map(card).join('') || '<div class="empty">' + t('لا يوجد طلاب', 'No students') + '</div>') + '</div>';
    return { title: E(title) + ' · <span class="en">' + E(c.name) + '</span>', sub: stageOf(c), body, bind(m) {
      const cl = $('#cls', m); if (cl) cl.onchange = () => { D.view.params = { classId: +cl.value }; render(); };
      P.bindClassBar(m, c);
      const cnt = () => { $('#rmcnt', m).textContent = studs.filter(rmDone).length + ' / ' + studs.length; };
      const save = async (sid, id, choice, note) => { const prev = d.rm.get(sid + ':' + id); d.rm.set(sid + ':' + id, { studentId: sid, item: id, choice, note }); cnt();
        try { await api('saveRemark', { termId: d.term.id, studentId: sid, item: id, choice, note }); } catch (e) { if (prev) d.rm.set(sid + ':' + id, prev); else d.rm.delete(sid + ':' + id); cnt(); if (!e.silent) toast(errText(e), true); render(); } };
      $$('[data-rc]', m).forEach(b => b.onclick = () => { const [sid, id] = b.dataset.rc.split(':'), r = d.rm.get(sid + ':' + id) || {}, w = b.dataset.w, on = r.choice !== w;
        $$('[data-rc="' + b.dataset.rc + '"]', m).forEach((x, k) => { x.className = 'chip' + (on && x === b ? ' on rk' + Math.min(k, 3) : ''); }); save(+sid, id, on ? w : '', r.note || ''); });
      $$('[data-rn]', m).forEach(inp => inp.onchange = () => { const [sid, id] = inp.dataset.rn.split(':'), r = d.rm.get(sid + ':' + id) || {}; save(+sid, id, r.choice || '', inp.value.trim()); });
    } };
  }

  /* ---------- settings: coursework absence and the remarks ---------- */
  function settingsHtml(st) {
    const list = (st.remarks || []).concat([{ id: '', name: '', nameEn: '', on: false, phrases: [], phrasesEn: [], note: true, sheet: true, result: true, blank: true }]);
    const row = (x, i) => '<div class="rmset' + (x.blank ? ' blank' : '') + '" data-ri="' + i + '" data-rid="' + E(x.id) + '"><label class="check"><input type="checkbox" data-r="on"' + (x.on ? ' checked' : '') + '><b>' + (x.blank ? t('بند جديد', 'New item') : E(D.cfg.lang === 'ar' ? x.name : x.nameEn)) + '</b></label>' +
      '<div class="grid2"><div class="f"><label>' + t('الاسم بالعربية', 'Name (Arabic)') + '</label><input data-r="name" dir="rtl" maxlength="40" value="' + E(x.name) + '" placeholder="السلوك"></div><div class="f"><label>' + t('الاسم بالإنجليزية', 'Name (English)') + '</label><input data-r="nameEn" dir="ltr" maxlength="40" value="' + E(x.nameEn) + '" placeholder="Behaviour"></div>' +
      '<div class="f"><label>' + t('العبارات الجاهزة بالعربية (افصل بفاصلة)', 'Ready phrases in Arabic (separate with commas)') + '</label><input data-r="phrases" dir="rtl" value="' + E(x.phrases.join('، ')) + '"></div><div class="f"><label>' + t('العبارات بالإنجليزية', 'Ready phrases in English') + '</label><input data-r="phrasesEn" dir="ltr" value="' + E(x.phrasesEn.join(', ')) + '"></div></div>' +
      '<div class="chips"><label class="chip"><input type="checkbox" data-r="note"' + (x.note ? ' checked' : '') + '>' + t('ملاحظة مكتوبة', 'A written note') + '</label><label class="chip"><input type="checkbox" data-r="sheet"' + (x.sheet ? ' checked' : '') + '>' + t('في الكشف التجميعي', 'On the spreadsheet') + '</label><label class="chip"><input type="checkbox" data-r="result"' + (x.result ? ' checked' : '') + '>' + t('في النتيجة', 'On the report card') + '</label></div></div>';
    const radio = (opts, val) => '<div class="radio">' + opts.map(([v, a, e]) => '<label class="' + (v === val ? 'on' : '') + '"><input type="radio" name="cwabs" value="' + v + '"' + (v === val ? ' checked' : '') + '><span>' + t(a, e) + '</span></label>').join('') + '</div>';
    return '<section class="c pad col"><h2>' + t('السلوك والتعليقات', 'Behaviour and remarks') + '</h2><p class="mu" style="margin:0;font-size:13px">' + t('يكتبها مربي الفصل لكل طالب، ولا درجة لها. فعّل ما تحتاجه مدرستك واختر أين يظهر.', 'The class teacher writes them for each student; they carry no mark. Switch on what your school needs and pick where it shows.') + '</p>' +
      list.map(row).join('') + '</section>' +
      '<section class="c pad col"><h2>' + t('أعمال السنة', 'Coursework') + '</h2><p class="mu" style="margin:0;font-size:13px">' + t('تُفعَّل لكل مادة من «الفصول والمواد» ← تعديل المادة.', 'Switched on per subject in “Classes & subjects” → edit the subject.') + '</p><b style="font-size:14px">' + t('الغائب عن اختبار من اختبارات أعمال السنة', 'A student absent from a coursework test') + '</b>' +
      radio([['zero', 'تُحسب درجته في الاختبار صفراً', 'Counts as zero in that test'], ['exclude', 'يُستبعد الاختبار من حسابه', 'That test is left out of their coursework']], st.cwAbs || 'zero') + '</section>';
  }
  function settingsRead(m) {
    const split = v => v.split(/[,،]/).map(x => x.trim()).filter(Boolean);
    const remarks = $$('.rmset', m).map(r => { const g = k => $('[data-r=' + k + ']', r); return { id: r.dataset.rid, on: g('on').checked, name: g('name').value.trim(), nameEn: g('nameEn').value.trim(), phrases: split(g('phrases').value), phrasesEn: split(g('phrasesEn').value), note: g('note').checked, sheet: g('sheet').checked, result: g('result').checked }; })
      .filter(x => x.name || x.nameEn);
    return { remarks, cwAbs: ($('input[name=cwabs]:checked', m) || {}).value || 'zero' };
  }

  /* ---------- the spreadsheet's paper and what it shows ---------- */
  const PAPERS = ['A4', 'A3', 'A2', 'A1', 'A0'];
  const SIZES = { A4: '297×210', A3: '420×297', A2: '594×420', A1: '841×594', A0: '1189×841' };
  function sheetOpts() { let o = {}; try { o = JSON.parse(localStorage.getItem('ooz-marks-sheet') || '{}') || {}; } catch (e) {} const old = (() => { try { return localStorage.getItem('ooz-marks-paper'); } catch (e) { return null; } })();
    return { paper: PAPERS.includes(o.paper) ? o.paper : PAPERS.includes(old) ? old : 'A4', units: o.units !== false, cw: o.cw !== false, remarks: o.remarks !== false }; }
  function keepOpts(o) { try { localStorage.setItem('ooz-marks-sheet', JSON.stringify(o)); localStorage.setItem('ooz-marks-paper', o.paper); } catch (e) {} }
  /** The smallest paper whose columns stay readable, for the widest class. */
  function bestPaper(classes, o) { let need = 'A4';
    for (const c of classes) { const n = root.OozSpread.columns({ cls: c, ar: isAr(c), subjects: D.data.subsOf(c.id), remarkItems: items().filter(x => x.sheet), opts: o }); const p = root.OozSpread.paperFor(n); if (PAPERS.indexOf(p) > PAPERS.indexOf(need)) need = p; }
    return need; }
  function sheetCard(classes) {
    const o = sheetOpts(), best = bestPaper(classes, o), anyCw = D.data.subjects.some(s => s.cw && s.cw.on && s.cw.sheet), anyRm = items().some(x => x.sheet);
    const chip = (k, a, e, on) => '<button class="chip' + (on ? ' on' : '') + '" data-so="' + k + '">' + ic('check', 's') + t(a, e) + '</button>';
    return '<section class="c pad col" id="sheetcard"><div class="row"><div style="width:48px;height:48px;border-radius:14px;background:var(--side);color:#F5C451;display:flex;align-items:center;justify-content:center">' + ic('list') + '</div>' +
      '<div class="grow" style="min-width:200px"><b style="font-size:17px">' + t('الكشف التجميعي (Spreadsheet)', 'Class spreadsheet') + '</b><br><span class="mu" style="font-size:13px">' + t('كل طلاب الفصل والمواد والمجموع والنسبة والترتيب في ورقة عرضية — بلغة كل قسم', 'Every student, subject, total, % and rank on one landscape page — in each section\'s language') + '</span></div>' +
      '<button class="btn g" id="shx">' + ic('down', 's') + 'Excel</button><button class="btn" id="shall">' + ic('pdf', 's') + t('كل الفصول PDF', 'All classes PDF') + '</button></div>' +
      '<span class="lb" style="font-size:13px;font-weight:700;color:var(--mute)">' + t('مقاس الورق', 'Paper size') + '</span><div class="sizes">' + PAPERS.map((k, i) => { const w = 22 + i * 8; return '<button class="sz' + (o.paper === k ? ' on' : '') + '" data-paper="' + k + '"><i style="width:' + w + 'px;height:' + Math.round(w * 0.707) + 'px"></i><b class="en">' + k + '</b><small class="en">' + SIZES[k] + '</small>' + (k === best ? '<span class="rec">' + t('الأنسب', 'Best fit') + '</span>' : '') + '</button>'; }).join('') + '</div>' +
      (anyCw || anyRm ? '<span class="lb" style="font-size:13px;font-weight:700;color:var(--mute)">' + t('ما يظهر في الكشف', 'Shown on the spreadsheet') + '</span><div class="chips">' + (anyCw ? chip('units', 'اختبارات أعمال السنة', 'Coursework tests', o.units) + chip('cw', 'أعمال السنة والنهائي', 'Coursework and exam', o.cw) : '') + (anyRm ? chip('remarks', 'السلوك والتعليقات', 'Remarks', o.remarks) : '') + '</div>' : '') + '</section>';
  }
  function sheetBind(m, rerender) {
    $$('[data-paper]', m).forEach(b => b.onclick = () => { const o = sheetOpts(); o.paper = b.dataset.paper; keepOpts(o); $$('[data-paper]', m).forEach(x => x.classList.toggle('on', x === b)); toast(t('مقاس الكشف: ', 'Spreadsheet paper: ') + o.paper); });
    $$('[data-so]', m).forEach(b => b.onclick = () => { const o = sheetOpts(), k = b.dataset.so; o[k] = !o[k]; if (k === 'units' && o.units) o.cw = true; if (k === 'cw' && !o.cw) o.units = false; keepOpts(o); rerender(); });
  }

  return { cwHtml, cwBind, done, entry, cwDialog, screen, items, remarksOf, rmDone, settingsHtml, settingsRead, sheetOpts, sheetCard, sheetBind, rName, rText, classesForRemarks };
};
})(this);
