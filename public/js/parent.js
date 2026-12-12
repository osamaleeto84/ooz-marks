/* Ooz Marks 3.0 — the parents' page: a private link (…/parent.html?c=CODE) shows one student's approved report cards
   and, when the school uses it, the year's report card. Everything is drawn here, in the browser. */
(function () {
'use strict';
const out = document.getElementById('out');
const E = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const code = (new URLSearchParams(location.search).get('c') || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 16).toUpperCase();
let X = null;
const fail = (a, e) => { out.innerHTML = '<div class="state bad"><i>✕</i><div><b>' + a + ' · ' + e + '</b></div></div>'; };
function matrix(text) { const q = qrcode(0, 'M'); q.addData(text); q.make(); const n = q.getModuleCount(), m = []; for (let r = 0; r < n; r++) { const row = []; for (let c = 0; c < n; c++) row.push(q.isDark(r, c)); m.push(row); } return m; }
const base = location.href.replace(/parent\.html.*$/, '');
function termData(x) {
  const stu = { id: 1, name: X.student.name, number: X.student.number, classId: x.cls.id, exempt: x.exempt || [] };
  return OozYear.index({ classes: [x.cls], subjects: x.subjects, students: [stu], marks: x.marks.map(m => Object.assign({ studentId: 1 }, m)), cwMarks: x.cwMarks.map(m => Object.assign({ studentId: 1 }, m)), approvals: [1] });
}
function save(bytes, name) {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' })); const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
}
const safe = s => String(s).replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
async function termPdf(x, btn) {
  btn.disabled = true;
  try {
    const d = termData(x), s = d.students[0], ar = x.cls.section === 'ar', st = X.settings;
    const res = OozCalc.student(st, d.subsOf(x.cls.id), s, d.mk, x.cls.section, d.cwm);
    const items = (st.remarks || []).filter(r => r.on && r.result);
    const remarks = items.map(r => { const v = x.remarks.find(z => z.item === r.id); return { id: r.id, name: ar ? r.name : (r.nameEn || r.name), text: v ? [v.choice, v.note].filter(Boolean).join(' — ') : '' }; }).filter(r => r.text);
    const page = { student: s, cls: x.cls, result: res, comment: x.comment || '', remarks };
    if (x.verify && st.qr !== false) { const url = base + 'verify.html?c=' + x.verify; page.qr = { code: x.verify, url, m: matrix(url) }; }
    const bytes = await (ar ? OozReportAr : OozReport).build([page], { settings: st, logo: X.school.logo, term: x.term });
    save(bytes, 'Report-' + safe(X.student.name) + '-' + safe(x.term.name) + '.pdf');
  } catch (e) { alert(String(e.message || e)); }
  btn.disabled = false;
}
function yearOf(y) {
  const st = X.settings, a = st.annual || {}; if (!a.on || !X.yearTerms) return null;
  const terms = X.yearTerms.filter(t => t.year === y), want = terms.filter(t => +(a.weights || {})[t.id] > 0);
  if (!want.length) return null;
  const have = new Map(X.terms.filter(x => x.term.year === y).map(x => [x.term.id, x]));
  if (want.some(t => !have.has(t.id))) return null;   // every weighted term must be approved first
  const Y = { year: y, terms, data: {}, resits: new Map(X.resits.filter(r => r.year === y).map(r => ['1:' + r.subjectId, r])) };
  for (const [id, x] of have) Y.data[id] = termData(x);
  const r = OozYear.result(st, Y, 1);
  return r && r.complete ? { Y, r } : null;
}
async function yearPdf(y, btn) {
  btn.disabled = true;
  try { const o = yearOf(y); const bytes = await OozYear.build([{ s: { name: X.student.name }, r: o.r, year: y, terms: o.Y.terms }], { settings: X.settings, logo: X.school.logo, schoolName: X.school.name });
    save(bytes, 'Year-report-' + safe(X.student.name) + '-' + safe(y) + '.pdf'); } catch (e) { alert(String(e.message || e)); }
  btn.disabled = false;
}
function show() {
  const st = X.settings, r1 = v => v == null ? '—' : String(Math.round(v * 10) / 10);
  let h = '<div style="display:flex;gap:12px;align-items:center">' + (X.school.logo ? '<img class="logo" src="' + E(X.school.logo) + '" alt="">' : '') + '<div><h1 dir="auto">' + E(X.student.name) + '</h1><div class="mu" dir="auto">' + E(X.school.name) + '</div></div></div>';
  if (!X.terms.length) h += '<p class="mu" style="margin-top:16px">لا توجد نتائج معتمدة بعد. No approved results yet.</p>';
  const years = [...new Set(X.terms.map(x => x.term.year))];
  for (const y of years.slice().reverse()) {
    h += '<h2 style="margin:18px 0 0;font-size:15px" class="en">' + E(y) + '</h2>';
    const yo = yearOf(y);
    if (yo) h += '<div class="term" style="background:#FBF6EF"><div class="g"><b>النتيجة السنوية · Year result</b><br><span class="pct">' + r1(yo.r.pct) + '%</span> <span dir="auto">' + E(yo.r.section === 'ar' ? yo.r.label : yo.r.grade) + '</span></div><button class="btn y" data-y="' + E(y) + '">⬇ PDF</button></div>';
    X.terms.forEach((x, i) => { if (x.term.year !== y) return;
      const d = termData(x), res = OozCalc.student(st, d.subsOf(x.cls.id), d.students[0], d.mk, x.cls.section, d.cwm), ar = x.cls.section === 'ar';
      h += '<div class="term"><div class="g"><b dir="auto">' + E(ar && x.term.titleAr ? x.term.titleAr : x.term.name) + '</b> <span class="mu" dir="auto">· ' + E(x.cls.name) + '</span><br><span class="pct">' + r1(res.total.pct) + '%</span> <span dir="auto">' + E(ar ? res.total.label : res.total.grade) + '</span></div><button class="btn" data-t="' + i + '">⬇ الشهادة · Report</button></div>'; });
  }
  out.innerHTML = h;
  out.querySelectorAll('[data-t]').forEach(b => b.onclick = () => termPdf(X.terms[+b.dataset.t], b));
  out.querySelectorAll('[data-y]').forEach(b => b.onclick = () => yearPdf(b.dataset.y, b));
}
if (!code) return fail('رابط غير صحيح', 'Invalid link');
fetch('api', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op: 'parentView', code }) })
  .then(r => r.ok ? r.json().then(x => { X = x; show(); }) : fail('رابط غير صحيح أو أُلغي', 'Invalid or cancelled link'))
  .catch(() => { out.innerHTML = '<p>تعذّر الاتصال، حاول مرة أخرى. Could not connect; try again.</p>'; });
})();
