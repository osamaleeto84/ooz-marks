/* Ooz Marks 3.0 — the year: each subject's weighted percentage over the year's terms, the second round, the decision;
   and the year's report card (A4, drawn on a canvas so Arabic and English both shape correctly, then put in a PDF).
   Used by the app and by the parents' page. */
(function (root) {
'use strict';
const C = () => root.OozCalc;
function index(d) {
  d.cls = new Map(d.classes.map(c => [c.id, c])); d.stu = new Map(d.students.map(s => [s.id, s]));
  d.subsOf = id => d.subjects.filter(s => s.classId === id).sort((a, b) => a.sort - b.sort || a.id - b.id);
  d.studsOf = id => d.students.filter(s => s.classId === id).sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));
  d.mk = new Map(d.marks.map(m => [m.studentId + ':' + m.subjectId, m])); d.cwm = new Map((d.cwMarks || []).map(m => [m.studentId + ':' + m.subjectId + ':' + m.item, m]));
  d.ap = new Set(d.approvals || []); return d;
}
const termResult = (st, d, s) => C().student(st, d.subsOf(s.classId), s, d.mk, (d.cls.get(s.classId) || {}).section, d.cwm);
/* the weights: the administrator's when the year result is on, otherwise the year's last term with marks */
function weights(st, Y) {
  const a = Object.assign({ on: false, weights: {} }, st.annual || {}), w = {};
  if (a.on) { for (const tm of Y.terms) { const v = +a.weights[tm.id]; if (v > 0 && Y.data[tm.id]) w[tm.id] = v; } if (Object.keys(w).length) return w; }
  const withMarks = Y.terms.filter(tm => Y.data[tm.id] && Y.data[tm.id].marks.length), last = withMarks[withMarks.length - 1];
  if (last) w[last.id] = 1; return w;
}
const lowBand = S => (S.bands || []).slice().sort((a, b) => a.from - b.from);
const passPct = (S, s) => S.failRule === 'min' ? s.min / s.max * 100 : (lowBand(S)[1] || { from: 40 }).from;
function result(st, Y, stId) {
  const K = C(), w = weights(st, Y), ids = Object.keys(w).map(Number).filter(id => Y.data[id]);
  let cls = null; const per = {}, by = new Map();
  for (const id of ids) {
    const d = Y.data[id], s = d.stu.get(stId); if (!s) continue;
    const c = d.cls.get(s.classId); cls = c || cls;
    const r = termResult(st, d, s); per[id] = { r, approved: d.ap.has(stId) };
    for (const row of r.rows) { if (row.kind === 'grade') continue; const k = row.subject.name.trim().toLowerCase(); if (!by.has(k)) by.set(k, { subject: row.subject, terms: {} }); by.get(k).terms[id] = row; }
  }
  if (!cls) return null;
  const section = cls.section || 'en';
  const S = section === 'ar' ? Object.assign({}, st, { bands: ((st.ar && st.ar.bands) || []).map(b => ({ g: b.label, from: b.from, label: b.label })), failRule: 'min' }) : st;
  const rows = []; let got = 0, max = 0, complete = true;
  for (const [, x] of by) {
    let sum = 0, ws = 0, missing = false;
    for (const id of ids) {
      const row = x.terms[id]; if (!row) { missing = true; continue; }
      if (row.abs) { if (S.absRule !== 'exclude') ws += w[id]; continue; }
      if (row.pct == null) { missing = true; continue; }
      sum += w[id] * (row.value / x.subject.max * 100); ws += w[id];
    }
    const s = x.subject, out = { subject: s, terms: x.terms, pct: null, grade: '', label: '', fail: false };
    if (missing) complete = false;
    if (ws > 0 && !missing) {
      out.pct = K.roundPct(S, sum / ws); let b = K.band(S, out.pct); out.grade = b.g; out.label = b.label;
      out.fail = S.failRule === 'min' ? out.pct < s.min / s.max * 100 - 1e-9 : b.g === K.lowest(S).g;
      const rs = Y.resits && Y.resits.get(stId + ':' + s.id);
      if (out.fail && rs) {
        out.resit = rs;
        if (!rs.abs && rs.value != null) {
          const rp = rs.value / s.max * 100, ok = S.failRule === 'min' ? rs.value >= s.min - 1e-9 : K.band(S, K.roundPct(S, rp)).g !== K.lowest(S).g;
          if (ok) { out.before = out.pct; out.pct = K.roundPct(S, st.resitCap === 'full' ? rp : Math.min(rp, passPct(S, s))); b = K.band(S, out.pct); out.grade = b.g; out.label = b.label; out.fail = false; out.passedResit = true; }
          else out.resitFailed = true;
        } else out.resitFailed = true;
      }
      got += out.pct / 100 * s.max; max += s.max;
    }
    rows.push(out);
  }
  if (S.totalRound) got = Math.round(got + 1e-9);   // 3.0.7
  const pct = max ? K.roundPct(S, got / max * 100) : null, b = pct == null ? null : K.band(S, pct);
  const fails = rows.filter(r => r.fail), allApproved = ids.length > 0 && ids.every(id => per[id] && per[id].approved);
  const decision = !complete ? 'incomplete' : !fails.length ? 'pass' : fails.every(r => r.resitFailed) ? 'retain' : 'resit';
  return { cls, section, ids, weights: w, per, rows, pct, grade: b && b.g, label: b && b.label, fails, complete, allApproved, decision };
}

/* ---------- the year's report card ---------- */
const W = 1240, H = 1754, MM = W / 210;
const mm = v => v * MM;
const FA = (s, b) => (b ? '700 ' : '400 ') + Math.round(mm(s)) + 'px A, S, sans-serif';
const digits = s => String(s);
function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function fit(g, text, x, y, maxW, size, bold, align) { let s = size; g.font = FA(s, bold); while (s > 2 && g.measureText(text).width > maxW) { s -= 0.2; g.font = FA(s, bold); } g.textAlign = align || 'center'; g.fillText(text, x, y); }
function loadImage(src) { return new Promise(res => { if (!src) return res(null); const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; }); }
const L = {
  ar: { title: 'شهادة النتيجة السنوية', year: 'العام الدراسي', name: 'اسم الطالب', cls: 'الصف', subject: 'المادة', annual: 'السنوي', grade: 'التقدير', total: 'النسبة العامة', result: 'النتيجة',
    pass: 'ناجح ومنقول إلى الصف التالي', resit: 'له دور ثانٍ في: ', retain: 'يعيد العام الدراسي', incomplete: 'غير مكتملة', resitMark: 'بعد الدور الثاني', signs: ['مربي الفصل', 'مدير المدرسة', 'الختم'] },
  en: { title: 'END OF YEAR REPORT', year: 'Academic year', name: 'Name of the student', cls: 'Class', subject: 'Subject', annual: 'Year', grade: 'Grade', total: 'Overall', result: 'Result',
    pass: 'Passed — promoted to the next class', resit: 'Second round in: ', retain: 'Repeats the year', incomplete: 'Incomplete', resitMark: 'after the second round', signs: ['Class teacher', 'Principal', 'Stamp'] },
};
function drawPage(g, p, ctx, logo) {
  const ar = p.r.section === 'ar', T = ar ? L.ar : L.en, st = ctx.settings, color = ar ? ((st.ar && st.ar.color) || '#3D5E9E') : '#2F2D2A', gold = '#C9A227';
  g.setTransform(1, 0, 0, 1, 0, 0); g.direction = ar ? 'rtl' : 'ltr'; g.textBaseline = 'middle';
  g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, W, H);
  g.fillStyle = color; g.fillRect(0, 0, W, mm(48));
  g.fillStyle = gold; g.fillRect(0, mm(48), W, mm(1.4));
  if (logo) { const s = mm(30), k = logo.width / logo.height, w = k >= 1 ? s : s * k, h = k >= 1 ? s / k : s; g.fillStyle = '#FFFFFF'; rr(g, (ar ? W - mm(14) - s : mm(14)) - mm(2), mm(9) - mm(2), s + mm(4), s + mm(4), mm(3)); g.fill(); g.drawImage(logo, (ar ? W - mm(14) - s : mm(14)) + (s - w) / 2, mm(9) + (s - h) / 2, w, h); }
  g.fillStyle = '#FFFFFF';
  const head = ar && st.ar && st.ar.lines && st.ar.lines[1] ? st.ar.lines[1] : (ctx.schoolName || '');
  fit(g, head, W / 2, mm(15), mm(120), 6, true);
  fit(g, T.title, W / 2, mm(27), mm(120), 7.5, true);
  g.fillStyle = '#F5C451'; fit(g, T.year + ': ' + p.year, W / 2, mm(38), mm(120), 4.6, true);
  // name and class
  let y = mm(60); const x0 = mm(14), w0 = W - mm(28);
  const pair = (label, value, x, w) => { g.lineWidth = mm(0.5); g.strokeStyle = color; g.strokeRect(x, y, w, mm(11)); g.fillStyle = color; g.font = FA(3.8, true); g.textAlign = ar ? 'right' : 'left';
    const lx = ar ? x + w - mm(3) : x + mm(3); g.fillText(label + ':', lx, y + mm(5.5)); const lw = g.measureText(label + ': ').width; g.fillStyle = '#1F2A44'; fit(g, value, ar ? lx - lw : lx + lw, y + mm(5.5), w - lw - mm(8), 4.6, true, ar ? 'right' : 'left'); };
  pair(T.name, p.s.name, ar ? x0 + w0 * 0.34 : x0, w0 * 0.66); pair(T.cls, p.r.cls.name, ar ? x0 : x0 + w0 * 0.68, w0 * 0.32);
  y += mm(18);
  // the table: subject · each term · the year · grade
  const terms = p.r.ids.map(id => p.terms.find(x => x.id === id)).filter(Boolean);
  const cols = [{ k: 'sub', w: 0.34, h: T.subject }].concat(terms.map(tm => ({ k: 't' + tm.id, w: 0.42 / Math.max(terms.length, 1), h: (ar && tm.titleAr ? tm.titleAr : tm.name) + (p.r.ids.length > 1 ? ' (' + p.r.weights[tm.id] + '%)' : '') })), [{ k: 'yr', w: 0.12, h: T.annual + ' %' }, { k: 'gr', w: 0.12, h: T.grade }]);
  const rowH = mm(9.5), headH = mm(13);
  const xs = []; let acc = 0; for (const c of cols) { xs.push(acc); acc += c.w; }
  const X = (i, w) => ar ? x0 + w0 - (xs[i] + w) * w0 : x0 + xs[i] * w0;
  g.fillStyle = color; g.fillRect(x0, y, w0, headH);
  cols.forEach((c, i) => { g.fillStyle = '#FFFFFF'; fit(g, c.h, X(i, c.w) + c.w * w0 / 2, y + headH / 2, c.w * w0 - mm(2), 3.4, true); });
  y += headH;
  p.r.rows.forEach((r, k) => {
    g.fillStyle = k % 2 ? '#F6F3EE' : '#FFFFFF'; g.fillRect(x0, y, w0, rowH);
    const cell = (i, txt, opt) => { g.fillStyle = opt && opt.red ? '#B83A26' : '#1F2A44'; fit(g, txt, X(i, cols[i].w) + cols[i].w * w0 / 2, y + rowH / 2, cols[i].w * w0 - mm(3), 3.9, !!(opt && opt.bold)); };
    cell(0, r.subject.name, { bold: true });
    terms.forEach((tm, j) => { const t0 = r.terms[tm.id]; cell(j + 1, !t0 ? '—' : t0.abs ? (ar ? 'غ' : 'Abs') : t0.value == null ? '—' : String(Math.round(t0.value / r.subject.max * 1000) / 10)); });
    cell(cols.length - 2, r.pct == null ? '—' : String(Math.round(r.pct * 10) / 10) + (r.passedResit ? '*' : ''), { bold: true, red: r.fail });
    cell(cols.length - 1, ar ? (r.label || '') : (r.grade || ''), { bold: true, red: r.fail });
    g.strokeStyle = '#E2DACE'; g.lineWidth = 1; g.beginPath(); g.moveTo(x0, y + rowH); g.lineTo(x0 + w0, y + rowH); g.stroke();
    y += rowH;
  });
  g.lineWidth = mm(0.5); g.strokeStyle = color; g.strokeRect(x0, y - rowH * p.r.rows.length - headH, w0, rowH * p.r.rows.length + headH);
  if (p.r.rows.some(r => r.passedResit)) { y += mm(5); g.fillStyle = '#6B6055'; g.font = FA(3, false); g.textAlign = ar ? 'right' : 'left'; g.fillText('* ' + T.resitMark, ar ? x0 + w0 : x0, y); }
  // the totals
  y += mm(10);
  const box = (label, value, x, w, dark) => { g.fillStyle = dark ? color : '#F6F3EE'; rr(g, x, y, w, mm(20), mm(3)); g.fill(); g.fillStyle = dark ? '#F5C451' : '#6B6055'; fit(g, label, x + w / 2, y + mm(6), w - mm(4), 3.4, true); g.fillStyle = dark ? '#FFFFFF' : '#1F2A44'; fit(g, value, x + w / 2, y + mm(14), w - mm(4), 6, true); };
  const bw = (w0 - mm(8)) / 3;
  const gtxt = ar ? (p.r.label || '') : (p.r.grade || '');
  const res = p.r.decision === 'pass' ? T.pass : p.r.decision === 'resit' ? T.resit + p.r.fails.filter(f => !f.resitFailed).map(f => f.subject.name).join(ar ? '، ' : ', ') : p.r.decision === 'retain' ? T.retain : T.incomplete;
  const order = ar ? [2, 1, 0] : [0, 1, 2];
  box(T.total, p.r.pct == null ? '—' : (Math.round(p.r.pct * 10) / 10) + '%', x0 + order[0] * (bw + mm(4)), bw, true);
  box(T.grade, gtxt || '—', x0 + order[1] * (bw + mm(4)), bw, false);
  g.fillStyle = p.r.decision === 'pass' ? '#E9F5EC' : p.r.decision === 'incomplete' ? '#F6F3EE' : '#FBE9E7'; rr(g, x0 + order[2] * (bw + mm(4)), y, bw, mm(20), mm(3)); g.fill();
  g.fillStyle = '#6B6055'; fit(g, T.result, x0 + order[2] * (bw + mm(4)) + bw / 2, y + mm(6), bw - mm(4), 3.4, true);
  g.fillStyle = p.r.decision === 'pass' ? '#2F7A47' : '#B83A26'; fit(g, res, x0 + order[2] * (bw + mm(4)) + bw / 2, y + mm(14), bw - mm(4), 3.9, true);
  // signatures
  y = H - mm(52); const sw = (w0 - mm(16)) / 3;
  T.signs.forEach((s, i) => { const x = ar ? x0 + w0 - (i + 1) * sw - i * mm(8) : x0 + i * (sw + mm(8)); g.strokeStyle = '#B9AE9F'; g.lineWidth = 1.5; g.setLineDash([mm(1.5), mm(1.2)]); rr(g, x, y, sw, mm(28), mm(3)); g.stroke(); g.setLineDash([]); g.fillStyle = color; fit(g, s, x + sw / 2, y + mm(33), sw, 3.6, true); });
  g.fillStyle = '#9A8F82'; fit(g, (st.footer || '') + (st.footer ? '   ·   ' : '') + 'Ooz Marks', W / 2, H - mm(8), mm(180), 2.8, false);
}
/* pages: [{ s (student), r (result), year, terms }]; ctx: { settings, logo, schoolName } → PDF bytes */
async function build(pages, ctx) {
  const PDF = root.PDFLib; if (!PDF) throw new Error('pdf-lib missing');
  const doc = await PDF.PDFDocument.create(); doc.setTitle('Year report'); doc.setCreator('Ooz Marks'); doc.setProducer('Ooz Marks — Ooz apps');
  const logo = await loadImage(ctx.logo);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
  for (const p of pages) {
    drawPage(g, p, ctx, logo);
    const url = cv.toDataURL('image/jpeg', 0.92), bytes = Uint8Array.from(atob(url.split(',')[1]), c => c.charCodeAt(0));
    const img = await doc.embedJpg(bytes), page = doc.addPage([595.28, 841.89]);
    page.drawImage(img, { x: 0, y: 0, width: 595.28, height: 841.89 });
  }
  return doc.save();
}
root.OozYear = { index, termResult, weights, result, build, digits };
})(this);
