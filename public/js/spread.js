/* Ooz Marks — the class spreadsheet (broadsheet): every student of a class in one table, a column per subject
   (with its full mark), then the total, the percentage and the rank in the class. A4 landscape, English or Arabic
   (right to left, Arabic digits). Failed marks are circled; absent shows Abs / غ. Drawn on a canvas (Arabic shaping),
   one image per page in the PDF. OozSpread.build(sheets, ctx) → Uint8Array; OozSpread.rows(sheet) for Excel. */
(function (root) {
'use strict';
/* Paper: A4 to A0 landscape. A larger paper draws the same design larger (k) and holds more students and columns.
   U = pixels per design millimetre. The resolution falls on the big papers so a page stays within what a phone can draw
   (about 16 million pixels); their print is larger, so it stays sharp. */
const PAPER = { A4: { w: 297, h: 210, k: 1, per: 24, dpi: 200, pt: [841.89, 595.28], cols: 16 }, A3: { w: 420, h: 297, k: 1.2, per: 35, dpi: 200, pt: [1190.55, 841.89], cols: 21 },
  A2: { w: 594, h: 420, k: 1.35, per: 40, dpi: 170, pt: [1683.78, 1190.55], cols: 29 }, A1: { w: 841, h: 594, k: 1.5, per: 55, dpi: 130, pt: [2383.94, 1683.78], cols: 40 },
  A0: { w: 1189, h: 841, k: 1.7, per: 72, dpi: 100, pt: [3370.39, 2383.94], cols: 52 } };
let W = 0, H = 0, MM = 200 / 25.4, U = MM;
function paper(name) { const p = PAPER[name] || PAPER.A4; MM = p.dpi / 25.4; W = Math.round(p.w * MM); H = Math.round(p.h * MM); U = MM * p.k; return p; }
paper('A4');
const AD = '٠١٢٣٤٥٦٧٨٩';
const F = (size, bold) => (bold ? '700 ' : '400 ') + Math.round(size * U) + 'px A, S, sans-serif';
function loadImage(src) { return new Promise(res => { if (!src) return res(null); const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; }); }
function fit(g, text, x, y, maxW, size, bold, align) {
  let s = size; g.font = F(s, bold); while (s > 1.6 && g.measureText(text).width > maxW) { s -= 0.2; g.font = F(s, bold); }
  g.textAlign = align || 'center'; g.fillText(text, x, y); return s;
}
/** Words over up to `max` lines inside a width (subject names in the header). */
function wrap(g, text, maxW, size, bold, max) {
  for (let s = size; s >= 1.8; s -= 0.2) {
    g.font = F(s, bold); const words = String(text).split(/\s+/).filter(Boolean), lines = []; let cur = '';
    for (const w of words) { const tt = cur ? cur + ' ' + w : w; if (g.measureText(tt).width <= maxW) cur = tt; else { if (cur) lines.push(cur); cur = w; } }
    if (cur) lines.push(cur);
    if (lines.length <= max && lines.every(l => g.measureText(l).width <= maxW)) return { lines, size: s };
  }
  return { lines: [text], size: 1.8 };
}

/** The table's content for one class: what both the PDF and the Excel file show. */
/* The columns of the marks: one per subject, or (2.7) for a subject with coursework shown on the spreadsheet: each test,
   the coursework, the final exam and the subject's mark, under the subject's name. */
function cols(sheet) {
  const ar = sheet.ar, o = sheet.opts || {}, out = [];
  for (const s of sheet.subjects.filter(x => x.counted && x.kind !== 'grade')) {
    const cw = s.cw && s.cw.on && s.cw.sheet !== false && o.cw !== false ? s.cw : null;
    if (!cw) { out.push({ key: 'm' + s.id, kind: 'tot', s, max: s.max, w: 1 }); continue; }
    if (o.units !== false) for (const it of cw.items) out.push({ key: 'i' + s.id + ':' + it.id, kind: 'item', s, it, label: it.name, max: it.max, w: 0.8, group: true });
    out.push({ key: 'c' + s.id, kind: 'cw', s, label: ar ? 'أعمال السنة' : 'COURSE WORK', max: cw.weight, w: 0.95, group: true });
    out.push({ key: 'e' + s.id, kind: 'exam', s, label: ar ? 'النهائي' : 'EXAM', max: s.max - cw.weight, w: 0.9, group: true });
    out.push({ key: 'm' + s.id, kind: 'tot', s, label: ar ? 'المجموع' : 'TOTAL', max: s.max, w: 1, group: true });
  }
  return out;
}
/** What one cell holds (a number, Abs / غ, — for exempt), for the PDF and Excel alike. */
function cell(T, x, k) {
  const c = x.cells[k.s.id], ar = T.ar; if (!c) return ''; if (c.exempt) return '—';
  if (k.kind === 'item') { const p = c.cw && c.cw.parts.find(q => q.item.id === k.it.id); return !p ? '' : p.abs ? (ar ? 'غ' : 'Abs') : p.value == null ? '' : p.value; }
  if (k.kind === 'cw') return c.cw && c.cw.score != null ? c.cw.score : '';
  if (c.abs) return ar ? 'غ' : 'Abs';
  if (k.kind === 'exam') return c.exam == null ? '' : c.exam;
  return c.value == null ? '' : c.value;
}
const label = (T, k) => k.group ? k.s.name + ' — ' + k.label + ' (' + k.max + ')' : k.s.name + ' (' + k.max + ')';
/** How many columns a class needs, and the smallest paper that holds them readably. */
const columns = sheet => cols(sheet).reduce((a, k) => a + k.w, 0) + sheet.subjects.filter(s => s.counted && s.kind === 'grade').length + (sheet.remarkItems || []).length * 2.2;
const paperFor = n => (['A4', 'A3', 'A2', 'A1', 'A0'].find(k => n <= PAPER[k].cols) || 'A0');

function rows(sheet) {
  const ar = sheet.ar, subs = sheet.subjects.filter(s => s.counted), marks = subs.filter(s => s.kind !== 'grade'), words = subs.filter(s => s.kind === 'grade');
  const full = marks.reduce((a, s) => a + (+s.max || 0), 0);
  const list = sheet.students.map(x => {
    const r = x.result, cells = {};
    for (const row of r.rows) cells[row.subject.id] = row;
    for (const sub of r.exempt || []) cells[sub.id] = { subject: sub, exempt: true };
    const done = r.complete !== false;   // total, % and rank only when every mark is in
    return { student: x.student, r, cells, pct: done ? r.total.pct : null, got: done ? r.total.got : null, max: r.total.max, remarks: x.remarks || {} };
  });
  // rank: by percentage among those with a result; equal percentages share a rank (1, 1, 3)
  const ranked = list.filter(x => x.pct != null).sort((a, b) => b.pct - a.pct);
  ranked.forEach((x, i) => { x.rank = i && Math.abs(ranked[i - 1].pct - x.pct) < 1e-9 ? ranked[i - 1].rank : i + 1; });
  const C = cols(sheet), avg = {};
  for (const k of C) { const v = list.map(x => cell({ ar }, x, k)).filter(v => typeof v === 'number'); avg[k.key] = v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; }
  for (const s of marks) avg[s.id] = avg['m' + s.id];
  const tv = list.filter(x => x.got != null && x.pct != null), pv = tv.map(x => x.pct);
  return { ar, marks, words, full, list, avg, cols: C, rmk: sheet.remarkItems || [], grouped: C.some(k => k.group), avgTotal: tv.length ? tv.reduce((a, x) => a + x.got, 0) / tv.length : null, avgPct: pv.length ? pv.reduce((a, b) => a + b, 0) / pv.length : null };
}

function drawPage(g, sheet, T, part, ctx, logo) {
  const ar = sheet.ar, mm = v => v * U, st = ctx.settings;
  const dg = v => ar ? String(v).replace(/[0-9]/g, d => AD[+d]).replace(/\./g, '٫') : String(v);
  const n2 = v => v == null ? '' : dg(Math.round(v * 100) / 100), pct = v => v == null ? '' : dg(Math.round(v)) + (ar ? '٪' : '%');
  g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, W, H);
  g.textBaseline = 'middle'; g.direction = ar ? 'rtl' : 'ltr';
  const L = mm(10), R = W - mm(10), cx = W / 2;
  // header: logo on the reading side, three centred lines
  if (logo) { const s = mm(24), k = logo.width / logo.height, w = k >= 1 ? s : s * k, h = k >= 1 ? s / k : s; g.drawImage(logo, ar ? R - w : L, mm(8) + (s - h) / 2, w, h); }
  g.fillStyle = '#111111';
  const school = ar ? ((st.ar && st.ar.lines && st.ar.lines[1]) || st.schoolName || '') : (st.schoolName || '').toUpperCase();
  const term = ctx.term || {};
  const t1 = ar ? 'الكشف التجميعي — ' + (term.titleAr || term.name || '') : 'SPREAD SHEET FOR ' + String(term.name || '').toUpperCase();
  const when = new Intl.DateTimeFormat(ar ? 'ar-EG-u-nu-arab' : 'en-GB', { month: 'long', year: 'numeric' }).format(ctx.date || new Date());
  fit(g, school, cx, mm(12), mm(170), 6, true);
  fit(g, dg(t1), cx, mm(19.5), mm(170), 5, true);
  fit(g, (ar ? 'النتائج: ' : 'RESULTS ') + when, cx, mm(26.5), mm(170), 4.6, true);
  // GRADE / TEACHER line
  const yI = mm(37); g.font = F(4.4, true);
  const lab = (text, value, x, align, w) => { g.textAlign = align; g.font = F(4.4, true); g.fillStyle = '#111'; g.fillText(text, x, yI); const lw = g.measureText(text).width + mm(2);
    const vx = align === 'left' ? x + lw : x - lw; if (value) { g.fillStyle = '#1F3F8F'; fit(g, value, vx, yI, w - lw, 4.6, false, align); }
    else { g.strokeStyle = '#555'; g.setLineDash([mm(0.6), mm(0.8)]); g.lineWidth = mm(0.25); g.beginPath(); g.moveTo(vx, yI + mm(1.8)); g.lineTo(align === 'left' ? vx + w - lw : vx - (w - lw), yI + mm(1.8)); g.stroke(); g.setLineDash([]); } };
  if (ar) { lab('الصف:', dg(sheet.cls.name), R - mm(30), 'right', mm(90)); lab('مربي الفصل:', sheet.teacher, L + mm(100), 'right', mm(95)); }
  else { lab('GRADE:', sheet.cls.name, L + mm(30), 'left', mm(90)); lab('TEACHER:', sheet.teacher, R - mm(100), 'left', mm(95)); }

  // the table
  const Dn = T.cols.reduce((a, k) => a + k.w, 0), Wd = T.words.length, Rn = T.rmk.length;
  const top = mm(44), last = part.last, bottom = H - (last ? mm(24) : mm(12));
  const colNo = mm(8), colName = Math.min(mm(62), mm(30) + mm(3.2) * Math.max(10, 24 - Dn - Rn * 2)), colTot = mm(17), colPct = mm(14), colRank = ((ctx.settings || {}).rank || {}).on === false ? 0 : mm(15);   // 2.9: the rank only when the principal wants it
  const left = W - mm(20) - colNo - colName - colTot - colPct - colRank, nSub = Dn + Wd + Rn * 2.2;
  const colSub = nSub ? Math.min(mm(34), left / nSub) : 0, colRm = Math.min(mm(48), colSub * 2.2);
  const tableW = colNo + colName + colSub * (Dn + Wd) + colRm * Rn + colTot + colPct + colRank, x0 = (W - tableW) / 2;
  // logical columns, placed left→right (English) or right→left (Arabic)
  const cols = [['no', colNo], ['name', colName]].concat(T.cols.map(k => [k.key, colSub * k.w]), T.words.map(s => ['w' + s.id, colSub, s]), [['tot', colTot], ['pct', colPct]].concat(colRank ? [['rank', colRank]] : []), T.rmk.map(r => ['r' + r.id, colRm]));
  let x = ar ? x0 + tableW : x0; const X = {};
  for (const [k, w] of cols) { if (ar) { x -= w; X[k] = [x, w]; } else { X[k] = [x, w]; x += w; } }
  // the header: one row, or two when a subject shows its coursework (its name above its columns)
  const grouped = T.grouped, hh = grouped ? mm(19) : mm(16), gh = mm(6.5), n = part.items.length + (last ? 1 : 0);
  const rh = Math.min(mm(8.5), (bottom - top - hh) / Math.max(1, n));
  const fs = Math.min(4.2, rh / U * 0.56);
  g.fillStyle = '#EDEDED'; g.fillRect(x0, top, tableW, hh);
  g.fillStyle = '#111';
  const head = (k, lines, size, y1, h1) => { const [cx0, w] = X[k]; const t0 = y1 == null ? top : y1, hgt = h1 == null ? hh : h1, lh = mm(size) * 1.18, y0 = t0 + hgt / 2 - (lines.length - 1) * lh / 2;
    g.font = F(size, true); g.textAlign = 'center'; lines.forEach((l, i) => g.fillText(l, cx0 + w / 2, y0 + i * lh)); };
  head('no', ['#'], 3.4); head('name', [ar ? 'اسم الطالب' : 'NAME OF THE STUDENT'], Math.min(3.8, colName / U / 13));
  const spans = [];   // subjects with coursework: their name across their columns
  for (const k of T.cols) {
    if (!k.group) { const s = k.s, nm = ar ? s.name : String(s.name).toUpperCase(), wr = wrap(g, nm, colSub - mm(2), 3.3, true, 3); head(k.key, wr.lines.concat(['(' + dg(s.max) + ')']), wr.size); continue; }
    const w = X[k.key][1], lab = ar ? k.label : String(k.label).toUpperCase(), wr = wrap(g, lab, w - mm(1.4), k.kind === 'item' ? 2.8 : 3, true, 2);
    if (k.kind === 'tot') { g.fillStyle = '#DCDCDC'; g.fillRect(X[k.key][0], top + gh, w, hh - gh); } else if (k.kind === 'cw') { g.fillStyle = '#FFF3DC'; g.fillRect(X[k.key][0], top + gh, w, hh - gh); }
    g.fillStyle = '#111'; head(k.key, wr.lines.concat(['(' + dg(k.max) + ')']), wr.size, top + gh, hh - gh);
    let sp = spans[spans.length - 1]; if (!sp || sp.s !== k.s) spans.push(sp = { s: k.s, keys: [] }); sp.keys.push(k.key);
  }
  for (const sp of spans) { const xs = sp.keys.map(k => X[k][0]), x1 = Math.min(...xs), x2 = Math.max(...sp.keys.map(k => X[k][0] + X[k][1]));
    g.fillStyle = '#2F2D2A'; g.fillRect(x1, top, x2 - x1, gh); g.fillStyle = '#F5C451'; fit(g, ar ? sp.s.name : String(sp.s.name).toUpperCase(), (x1 + x2) / 2, top + gh / 2, x2 - x1 - mm(2), 3.4, true); g.fillStyle = '#111'; }
  for (const r of T.rmk) { const wr = wrap(g, r.name, colRm - mm(2), 3.3, true, 2); head('r' + r.id, wr.lines, wr.size); }
  for (const s of T.words) { const nm = ar ? s.name : String(s.name).toUpperCase(), wr = wrap(g, nm, colSub - mm(2), 3.3, true, 3); head('w' + s.id, wr.lines.concat([ar ? '(تقدير)' : '(GRADE)']), wr.size); }
  const cwKeys = T.cols.filter(k => k.kind === 'cw').map(k => k.key), totKeys = T.cols.filter(k => k.group && k.kind === 'tot').map(k => k.key);
  head('tot', [ar ? 'المجموع' : 'TOTAL', '(' + dg(T.full) + ')'], 3.3); head('pct', ar ? ['النسبة'] : ['%'], 3.4);
  if (X.rank) head('rank', ar ? ['الترتيب', 'في الفصل'] : ['RANK IN', 'THE', 'CLASS'], 2.9);
  // rows
  let y = top + hh;
  const cellText = (k, text, opt) => { const [cx0, w] = X[k]; g.fillStyle = opt && opt.color || '#111'; fit(g, text, cx0 + w / 2, y + rh / 2, w - mm(1.5), opt && opt.size || fs, opt && opt.bold); };
  const circle = k => { const [cx0, w] = X[k]; g.strokeStyle = '#C62828'; g.lineWidth = mm(0.35); g.beginPath(); g.ellipse(cx0 + w / 2, y + rh / 2, Math.min(w / 2 - mm(1.2), mm(6.5)), rh / 2 - mm(0.5), 0, 0, Math.PI * 2); g.stroke(); };
  part.items.forEach((it, i) => {
    if ((part.from + i) % 2) { g.fillStyle = '#F7F7F7'; g.fillRect(x0, y, tableW, rh); }
    cellText('no', dg(part.from + i + 1), { color: '#555', size: fs * 0.85 });
    const [nx, nw] = X.name; g.fillStyle = '#111'; fit(g, it.student.name, ar ? nx + nw - mm(2) : nx + mm(2), y + rh / 2, nw - mm(4), fs, true, ar ? 'right' : 'left');
    for (const k of cwKeys) { g.fillStyle = 'rgba(255,214,140,.22)'; g.fillRect(X[k][0], y, X[k][1], rh); }
    for (const k of totKeys) { g.fillStyle = 'rgba(0,0,0,.05)'; g.fillRect(X[k][0], y, X[k][1], rh); }
    for (const k of T.cols) { const c = it.cells[k.s.id], v = cell(T, it, k);
      if (!c || v === '') continue; if (v === '—') { cellText(k.key, '—', { color: '#888' }); continue; }
      if (typeof v !== 'number') { cellText(k.key, v, { color: '#C62828', bold: true, size: fs * (k.kind === 'item' ? 0.85 : 1) }); continue; }
      const fail = k.kind === 'tot' && c.fail;
      cellText(k.key, n2(v), { color: fail ? '#C62828' : '#111', bold: k.group && k.kind === 'tot', size: fs * (k.kind === 'item' ? 0.9 : 1) }); if (fail) circle(k.key); }
    for (const r of T.rmk) { const v = it.remarks[r.id]; if (!v) continue; const [cx0, w] = X['r' + r.id], xx = ar ? cx0 + w - mm(1.5) : cx0 + mm(1.5); g.fillStyle = '#1F3F8F';
      g.font = F(fs * 0.85, false); if (g.measureText(v).width <= w - mm(3)) { fit(g, v, xx, y + rh / 2, w - mm(3), fs * 0.85, false, ar ? 'right' : 'left'); continue; }
      const wr = wrap(g, v, w - mm(3), fs * 0.8, false, 2), lh = mm(wr.size) * 1.15; g.textAlign = ar ? 'right' : 'left'; wr.lines.slice(0, 2).forEach((l, i) => g.fillText(l, xx, y + rh / 2 + (i - (Math.min(2, wr.lines.length) - 1) / 2) * lh)); }
    for (const s of T.words) { const c = it.cells[s.id]; if (!c) continue; cellText('w' + s.id, c.exempt ? '—' : c.abs ? (ar ? 'غ' : 'Abs') : (c.word || ''), { size: fs * 0.85 }); }
    if (it.pct != null) { cellText('tot', n2(it.got), { bold: true }); cellText('pct', pct(it.pct), { bold: true, color: it.r.total.fail ? '#C62828' : '#111' }); }
    if (it.rank && X.rank) cellText('rank', dg(it.rank), { bold: true, color: it.rank <= 3 ? '#8A5A00' : '#111' });
    y += rh;
  });
  if (last) { // the class average
    g.fillStyle = '#EDEDED'; g.fillRect(x0, y, tableW, rh);
    const [nx, nw] = X.name; g.fillStyle = '#111'; fit(g, ar ? 'متوسط الفصل' : 'CLASS AVERAGE', ar ? nx + nw - mm(2) : nx + mm(2), y + rh / 2, nw - mm(4), fs, true, ar ? 'right' : 'left');
    for (const k of T.cols) if (T.avg[k.key] != null) cellText(k.key, n2(Math.round(T.avg[k.key] * 10) / 10), { bold: true, size: fs * (k.kind === 'item' ? 0.8 : 0.9) });
    if (T.avgTotal != null) cellText('tot', n2(Math.round(T.avgTotal * 10) / 10), { bold: true, size: fs * 0.9 });
    if (T.avgPct != null) cellText('pct', pct(T.avgPct), { bold: true, size: fs * 0.9 });
    y += rh;
  }
  // grid lines
  g.strokeStyle = '#222'; g.lineWidth = mm(0.22);
  g.strokeRect(x0, top, tableW, y - top);
  for (let yy = top + hh; yy < y - 1; yy += rh) { g.beginPath(); g.moveTo(x0, yy); g.lineTo(x0 + tableW, yy); g.stroke(); }
  const inGroup = k => T.cols.some(c => c.key === k && c.group);
  const inner = cx => spans.some(sp => { const xs = sp.keys.map(k => X[k][0]), a = Math.min(...xs), b2 = Math.max(...sp.keys.map(k => X[k][0] + X[k][1])); return cx > a + 1 && cx < b2 - 1; });
  for (const k in X) { const [cx0] = X[k]; if (Math.abs(cx0 - x0) < 1) continue; g.beginPath(); g.moveTo(cx0, inner(cx0) ? top + gh : top); g.lineTo(cx0, y); g.stroke(); }
  if (grouped) { g.lineWidth = mm(0.22); for (const k in X) if (inGroup(k)) { g.beginPath(); g.moveTo(X[k][0], top + gh); g.lineTo(X[k][0] + X[k][1], top + gh); g.stroke(); } }
  if (ar) { g.beginPath(); g.moveTo(X.no[0], top); g.lineTo(X.no[0], y); g.stroke(); }
  g.lineWidth = mm(0.5); g.beginPath(); g.moveTo(x0, top + hh); g.lineTo(x0 + tableW, top + hh); g.stroke();
  // signatures (last page) and the page number
  if (last) {
    const signs = ar ? ((st.ar && st.ar.signs) || ['مشرف الصف', 'مدير المرحلة', 'مدير المدرسة']) : ['Class Teacher', 'Academic Director', 'Principal'];
    const sy = H - mm(11), gap = tableW / signs.length;
    signs.forEach((s, i) => { const sx = ar ? x0 + tableW - gap * (i + 0.5) : x0 + gap * (i + 0.5);
      g.fillStyle = '#111'; g.font = F(3.6, true); g.textAlign = 'center'; g.fillText(s, sx, sy - mm(5));
      g.strokeStyle = '#777'; g.lineWidth = mm(0.25); g.setLineDash([mm(0.6), mm(0.8)]); g.beginPath(); g.moveTo(sx - mm(28), sy + mm(2)); g.lineTo(sx + mm(28), sy + mm(2)); g.stroke(); g.setLineDash([]); });
  }
  if (part.pages > 1) { g.fillStyle = '#777'; g.font = F(2.8, false); g.textAlign = 'center'; g.fillText(dg(part.page) + ' / ' + dg(part.pages), cx, H - mm(4)); }
}

/** Splits a class into pages when it has many students. */
function parts(T, per) {
  const items = T.list, out = [];
  const total = Math.max(1, Math.ceil((items.length + 1) / per));
  for (let p = 0; p < total; p++) { const from = p * per; out.push({ items: items.slice(from, from + per), from, page: p + 1, pages: total, last: p === total - 1 }); }
  return out;
}
async function build(sheets, ctx) {
  const PL = root.PDFLib, doc = await PL.PDFDocument.create(), logo = await loadImage(ctx.logo), pp = paper(ctx.paper);
  try { await Promise.all(['700 30px A', '400 30px A'].map(f => document.fonts.load(f, 'ابت ABC'))); } catch (e) {}
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
  for (const sh of sheets) {
    const T = rows(sh);
    for (const part of parts(T, pp.per)) {
      drawPage(g, sh, T, part, ctx, logo);
      const url = cv.toDataURL('image/jpeg', 0.9), bytes = Uint8Array.from(atob(url.split(',')[1]), c => c.charCodeAt(0));
      const img = await doc.embedJpg(bytes), page = doc.addPage(pp.pt); page.drawImage(img, { x: 0, y: 0, width: pp.pt[0], height: pp.pt[1] });
    }
  }
  return doc.save();
}
root.OozSpread = { build, rows, cols, cell, label, columns, paperFor, PAPER };
})(typeof window !== 'undefined' ? window : globalThis);
