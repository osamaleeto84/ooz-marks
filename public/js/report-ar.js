/* Ooz Marks — the Arabic section's report card (A4). Each page is drawn on a canvas (which shapes Arabic
   letters properly) and placed in the PDF as an image. No dates under the signatures: signed and stamped by hand. */
(function (root) {
'use strict';
const DPI = 200, MM = DPI / 25.4, W = Math.round(210 * MM), H = Math.round(297 * MM);
const AR = '٠١٢٣٤٥٦٧٨٩';
const digits = v => String(v).replace(/[0-9]/g, d => AR[+d]).replace(/\./g, '٫');
const num = v => { const r = Math.round(v * 100) / 100; return digits(r); };
function mix(hex, f) { const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255; const m = x => Math.round(x + (255 - x) * f); return 'rgb(' + m(r) + ',' + m(g) + ',' + m(b) + ')'; }
function dark(hex, f) { const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255; const m = x => Math.round(x * (1 - f)); return 'rgb(' + m(r) + ',' + m(g) + ',' + m(b) + ')'; }
function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
const F = (size, bold) => (bold ? '700 ' : '400 ') + Math.round(size * MM) + 'px A, S, sans-serif';
/** Text that shrinks to fit a width. */
function fit(g, text, x, y, maxW, size, bold, align) {
  let s = size; g.font = F(s, bold); while (s > 2 && g.measureText(text).width > maxW) { s -= 0.25; g.font = F(s, bold); }
  g.textAlign = align || 'center'; g.fillText(text, x, y);
}
/** 3.0.3: words wrapped into lines of a width (right to left), at most n lines; the size shrinks until it fits. */
function wrap(g, text, maxW, size, n) {
  const words = String(text || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  for (let s = size; s >= 2.6; s -= 0.2) { g.font = F(s, false); const lines = []; let cur = '';
    for (const w of words) { const t = cur ? cur + ' ' + w : w; if (g.measureText(t).width <= maxW || !cur) cur = t; else { lines.push(cur); cur = w; } }
    if (cur) lines.push(cur); if (lines.length <= n) return { lines, size: s }; }
  g.font = F(2.6, false); return { lines: [words.join(' ')], size: 2.6 };
}
function loadImage(src) { return new Promise(res => { if (!src) return res(null); const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; }); }

function drawPage(g, p, ctx, logo) {
  const st = ctx.settings, ar = st.ar, C = ar.color || '#3D5E9E', mm = v => v * MM;
  g.direction = 'rtl'; g.textBaseline = 'middle';
  // background: a soft blue wash
  const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, dark(C, 0.25)); bg.addColorStop(0.5, C); bg.addColorStop(1, mix(C, 0.15));
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  // header
  g.fillStyle = '#FFFFFF';
  if (p.qr) { const m = p.qr.m, n = m.length, s = mm(27), q = s / (n + 4), x0 = mm(12), y0 = mm(10);   // 2.9: the QR code at the top left
    g.fillStyle = '#FFFFFF'; rr(g, x0 - mm(1), y0 - mm(1), s + mm(2), s + mm(2), mm(2)); g.fill(); g.fillStyle = '#111111';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (m[r][c]) g.fillRect(x0 + (c + 2) * q, y0 + (r + 2) * q, q + 0.6, q + 0.6);
    g.fillStyle = '#FFFFFF'; g.font = F(2.6, false); g.textAlign = 'center'; g.fillText('امسح للتحقق', x0 + s / 2, y0 + s + mm(3.4)); }
  if (logo) { const s = mm(30), r = logo.width / logo.height; const w = r >= 1 ? s : s * r, h = r >= 1 ? s / r : s; g.drawImage(logo, W - mm(12) - w, mm(10) + (s - h) / 2, w, h); }
  let y = mm(11);
  if (ar.basmala) { g.font = F(4.2, true); g.textAlign = 'center'; g.fillText('بسم الله الرحمن الرحيم', W / 2, y); y += mm(6); }
  if (ar.lines[0]) { fit(g, ar.lines[0], W / 2, y, mm(110), 3.6, false); y += mm(6.5); }
  if (ar.lines[1]) { fit(g, ar.lines[1], W / 2, y, mm(110), 4.6, true); y += mm(8); }
  const title = (ctx.term && ctx.term.titleAr) || ('نتيجة امتحانات ' + ((ctx.term && ctx.term.name) || ''));
  rr(g, mm(45), y - mm(5.2), mm(120), mm(10.4), mm(1.5)); g.fillStyle = '#FFFFFF'; g.fill(); g.lineWidth = mm(0.8); g.strokeStyle = dark(C, 0.35); g.stroke();
  g.fillStyle = dark(C, 0.55); fit(g, digits(title), W / 2, y, mm(112), 5, true);
  // the white card
  const cx = mm(9), cy = mm(52), cw = W - mm(18), ch = H - mm(60);
  g.fillStyle = '#FFFFFF'; rr(g, cx, cy, cw, ch, mm(7)); g.fill();
  const ix = cx + mm(6), iw = cw - mm(12); let yy = cy + mm(8);
  // name box
  const labelBox = (x, y0, w, h, label, value) => {
    g.lineWidth = mm(0.6); g.strokeStyle = C; g.strokeRect(x, y0, w, h);
    const lw = mm(26); g.fillStyle = C; g.fillRect(x + w - lw, y0, lw, h); g.fillStyle = '#FFFFFF'; fit(g, label, x + w - lw / 2, y0 + h / 2, lw - mm(3), 3.8, true);
    g.fillStyle = '#1F2A44'; fit(g, value, x + w - lw - mm(4), y0 + h / 2, w - lw - mm(8), 4.6, true, 'right');
  };
  labelBox(ix, yy, iw, mm(11), 'اسم الطالب:', p.student.name); yy += mm(15);
  // stage and class
  g.lineWidth = mm(0.6); g.strokeStyle = C; g.strokeRect(ix, yy, iw, mm(11));
  g.font = F(3.8, true); g.textAlign = 'right'; g.fillStyle = C; g.fillText('المرحلة الدراسية:', ix + iw - mm(3), yy + mm(5.5));
  const lw1 = g.measureText('المرحلة الدراسية:').width; g.fillStyle = '#1F2A44'; g.font = F(4.2, true); g.fillText(ar.stages[p.cls.stage] || '', ix + iw - mm(5) - lw1, yy + mm(5.5));
  g.font = F(3.8, true); g.fillStyle = C; g.fillText('الصف:', ix + iw * 0.45, yy + mm(5.5)); const lw2 = g.measureText('الصف:').width;
  g.fillStyle = '#1F2A44'; fit(g, p.cls.name, ix + iw * 0.45 - lw2 - mm(2), yy + mm(5.5), iw * 0.4, 4.2, true, 'right');
  yy += mm(17);
  // the table: subject · full mark · pass mark · student's mark (right to left)
  const rows = p.result.rows, R = p.result, CW = rows.some(r => r.cw && r.cw.result), tw = iw * (CW ? 0.96 : 0.86), tx = ix + (iw - tw) / 2;
  // 2.7: with coursework on the report, two more columns: the coursework and the final exam, before the student's mark
  const cols = (CW ? [0.24, 0.13, 0.13, 0.16, 0.17, 0.17] : [0.31, 0.23, 0.23, 0.23]).map(f => f * tw); const colX = []; { let x = tx + tw; for (const w of cols) { x -= w; colX.push(x); } }
  const S = cols.length - 1;   // the student's mark
  const rmks = (p.remarks || []).filter(x => x.text), rmH = rmks.length ? rmks.length * mm(9.5) + mm(4) : 0;
  const cmTxt = String(p.comment || '').trim(), cmH = cmTxt ? mm(25) : 0;   // 3.0.3: the class teacher's comment
  const avail = cy + ch - mm(52) - yy - rmH - cmH, n = rows.length + 2, rh = Math.min(mm(17), avail / n), hh = Math.min(mm(14), rh * 0.95);
  const big = Math.min(9, rh / MM * 0.55), small = Math.min(4, rh / MM * 0.3);
  const cell = (i, y0, h, fill) => { g.fillStyle = fill; g.fillRect(colX[i], y0, cols[i], h); g.strokeStyle = '#FFFFFF'; g.lineWidth = mm(0.5); g.strokeRect(colX[i], y0, cols[i], h); };
  // header row
  const H1 = mix(C, 0.12);
  (CW ? ['المادة', 'الدرجة الكاملة', 'درجة النجاح', 'أعمال السنة', 'الامتحان النهائي', 'درجة الطالب'] : ['المادة', 'الدرجة الكاملة', 'درجة النجاح', 'درجة الطالب']).forEach((h, i) => { cell(i, yy, hh, H1); g.fillStyle = '#FFFFFF'; fit(g, h, colX[i] + cols[i] / 2, yy + hh / 2, cols[i] - mm(4), 3.8, true);
    g.font = F(3.8, true); const w = Math.min(g.measureText(h).width, cols[i] - mm(4)); g.fillRect(colX[i] + cols[i] / 2 - w / 2, yy + hh / 2 + mm(2.6), w, mm(0.35)); });
  yy += hh;
  rows.forEach((r, k) => {
    const fill = k % 2 ? mix(C, 0.78) : mix(C, 0.62);
    cell(0, yy, rh, mix(C, 0.3)); g.fillStyle = '#FFFFFF'; fit(g, r.subject.name, colX[0] + cols[0] / 2, yy + rh / 2, cols[0] - mm(4), small, true);
    if (r.kind === 'grade') {
      g.fillStyle = fill; g.fillRect(colX[2], yy, cols[1] + cols[2], rh); g.strokeStyle = '#FFFFFF'; g.strokeRect(colX[2], yy, cols[1] + cols[2], rh);
      g.fillStyle = '#1F2A44'; fit(g, 'تقدير', colX[2] + (cols[1] + cols[2]) / 2, yy + rh / 2, cols[1] + cols[2] - mm(4), big * 0.8, false);
      for (let i = 3; i < S; i++) { cell(i, yy, rh, fill); g.fillStyle = '#8892A6'; fit(g, '—', colX[i] + cols[i] / 2, yy + rh / 2, cols[i] - mm(4), big * 0.7, false); }
      cell(S, yy, rh, fill); g.fillStyle = '#1F2A44'; fit(g, r.abs ? 'غائب' : (r.word || ''), colX[S] + cols[S] / 2, yy + rh / 2, cols[S] - mm(4), big * 0.8, true);
    } else {
      for (let i = 1; i <= S; i++) cell(i, yy, rh, fill);
      g.fillStyle = '#1F2A44'; fit(g, num(r.max), colX[1] + cols[1] / 2, yy + rh / 2, cols[1] - mm(4), big, false); fit(g, num(r.min), colX[2] + cols[2] / 2, yy + rh / 2, cols[2] - mm(4), big, false);
      if (CW) { const showCw = r.cw && r.cw.result;
        cell(3, yy, rh, showCw ? '#FFF3DC' : fill); g.fillStyle = showCw ? '#7A5310' : '#8892A6'; fit(g, showCw ? (r.cw.score == null ? '' : num(r.cw.score)) : '—', colX[3] + cols[3] / 2, yy + rh / 2, cols[3] - mm(4), showCw ? big * 0.9 : big * 0.7, false);
        g.fillStyle = '#1F2A44'; fit(g, r.abs ? 'غ' : r.cw ? (r.exam == null ? '' : num(r.exam)) : r.value == null ? '' : num(r.value), colX[4] + cols[4] / 2, yy + rh / 2, cols[4] - mm(4), big * 0.9, false); }
      g.fillStyle = r.fail ? '#C62828' : '#1F2A44'; fit(g, r.abs ? 'غ' : r.value == null ? '' : num(r.value), colX[S] + cols[S] / 2, yy + rh / 2, cols[S] - mm(4), big, r.fail);
    }
    yy += rh;
  });
  // total
  cell(0, yy, rh, mix(C, 0.3)); g.fillStyle = '#FFFFFF'; fit(g, 'المجموع', colX[0] + cols[0] / 2, yy + rh / 2, cols[0] - mm(4), small, true);
  if (CW) { g.fillStyle = mix(C, 0.7); g.fillRect(colX[4], yy, cols[3] + cols[4], rh); g.strokeStyle = '#FFFFFF'; g.lineWidth = mm(0.5); g.strokeRect(colX[4], yy, cols[3] + cols[4], rh); }
  [[1, R.total.max], [2, R.total.min], [S, R.total.got]].forEach(([i, v]) => { cell(i, yy, rh, mix(C, 0.7)); g.fillStyle = i === S && R.total.fail ? '#C62828' : '#1F2A44'; fit(g, num(v), colX[i] + cols[i] / 2, yy + rh / 2, cols[i] - mm(4), big, i === S); });
  yy += rh + mm(9);
  // overall grade
  const gw = mm(80), gx = W / 2 - gw / 2 + (p.rank ? mm(42) : 0), gh = mm(9);
  if (p.rank) { const rx = W / 2 - mm(42) - gw / 2;   // 2.9: the rank in the class, beside the grade
    g.fillStyle = mix(C, 0.15); g.fillRect(rx + gw / 2, yy, gw / 2, gh); g.fillStyle = '#FFFFFF'; fit(g, 'الترتيب في الفصل', rx + gw * 0.75, yy + gh / 2, gw / 2 - mm(4), 3.6, true);
    g.fillStyle = '#E8EEF8'; g.fillRect(rx, yy, gw / 2, gh); g.strokeStyle = dark(C, 0.2); g.lineWidth = mm(0.4); g.strokeRect(rx, yy, gw, gh);
    g.fillStyle = '#1F2A44'; fit(g, digits(p.rank.r + ' من ' + p.rank.of), rx + gw / 4, yy + gh / 2, gw / 2 - mm(4), 4.2, true); }
  g.fillStyle = mix(C, 0.15); g.fillRect(gx + gw / 2, yy, gw / 2, gh); g.fillStyle = '#FFFFFF'; fit(g, 'التقدير', gx + gw * 0.75, yy + gh / 2, gw / 2 - mm(4), 3.8, true);
  g.fillStyle = '#E8EEF8'; g.fillRect(gx, yy, gw / 2, gh); g.strokeStyle = dark(C, 0.2); g.lineWidth = mm(0.4); g.strokeRect(gx, yy, gw, gh);
  g.fillStyle = R.total.fail ? '#C62828' : '#1F2A44'; fit(g, R.total.label || '', gx + gw / 4, yy + gh / 2, gw / 2 - mm(4), 4.2, true);
  // 2.7: remarks (behaviour…): a label and what the class teacher wrote
  yy += gh + mm(5);
  for (const x of rmks) { const bw = tw, bx = tx, bh = mm(8);
    g.fillStyle = mix(C, 0.15); g.fillRect(bx + bw - mm(34), yy, mm(34), bh); g.fillStyle = '#FFFFFF'; fit(g, x.name, bx + bw - mm(17), yy + bh / 2, mm(31), 3.6, true);
    g.fillStyle = '#F3F6FB'; g.fillRect(bx, yy, bw - mm(34), bh); g.strokeStyle = dark(C, 0.2); g.lineWidth = mm(0.35); g.strokeRect(bx, yy, bw, bh);
    g.fillStyle = '#1F2A44'; fit(g, digits(x.text), bx + bw - mm(37), yy + bh / 2, bw - mm(40), 3.8, false, 'right'); yy += bh + mm(1.5); }
  // 3.0.3: the class teacher's comment: a label above and the text (up to 3 lines) in a box
  if (cmTxt) { const bw = tw, bx = tx, lh = mm(7), bh = mm(16);
    yy += mm(1.5); g.fillStyle = mix(C, 0.15); g.fillRect(bx + bw - mm(46), yy, mm(46), lh); g.fillStyle = '#FFFFFF'; fit(g, 'تعليق مربي الفصل', bx + bw - mm(23), yy + lh / 2, mm(43), 3.6, true);
    yy += lh; g.fillStyle = '#F3F6FB'; g.fillRect(bx, yy, bw, bh); g.strokeStyle = dark(C, 0.2); g.lineWidth = mm(0.35); g.strokeRect(bx, yy, bw, bh);
    const wr = wrap(g, cmTxt.replace(/[0-9]/g, d => AR[+d]), bw - mm(8), 3.8, 3), gap = Math.min(mm(5), bh / (wr.lines.length + 0.6));
    g.fillStyle = '#1F2A44'; g.font = F(wr.size, false); g.textAlign = 'right';
    wr.lines.forEach((l, i) => g.fillText(l, bx + bw - mm(4), yy + bh / 2 + (i - (wr.lines.length - 1) / 2) * gap)); yy += bh + mm(1.5); }
  // signatures: label boxes with an empty box beside each (signed by hand)
  const sy = cy + ch - mm(22), signs = ar.signs.length ? ar.signs : ['مشرف الصف', 'مدير المرحلة', 'مدير المدرسة'], sw = iw / signs.length, sh = mm(8);
  signs.forEach((s, i) => { const x0 = ix + iw - sw * (i + 1); const lw = sw * 0.45;
    g.fillStyle = mix(C, 0.15); g.fillRect(x0 + sw - lw, sy, lw, sh); g.fillStyle = '#FFFFFF'; fit(g, s, x0 + sw - lw / 2, sy + sh / 2, lw - mm(2), 3.2, true);
    g.fillStyle = '#F3F6FB'; g.fillRect(x0, sy, sw - lw, sh); g.strokeStyle = dark(C, 0.2); g.lineWidth = mm(0.35); g.strokeRect(x0, sy, sw, sh); });
}

async function build(pages, ctx) {
  const PDF = root.PDFLib; if (!PDF) throw new Error('pdf-lib missing');
  try { await Promise.all(['700 40px A', '400 40px A'].map(f => document.fonts.load(f, 'ابت'))); } catch (e) {}
  const logo = await loadImage(ctx.logo), doc = await PDF.PDFDocument.create();
  doc.setTitle('نتائج الطلاب'); doc.setCreator('Ooz Marks');
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
  for (const p of pages) {
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); drawPage(g, p, ctx, logo);
    const url = cv.toDataURL('image/jpeg', 0.9), bytes = Uint8Array.from(atob(url.split(',')[1]), c => c.charCodeAt(0));
    const img = await doc.embedJpg(bytes), page = doc.addPage([595.28, 841.89]); page.drawImage(img, { x: 0, y: 0, width: 595.28, height: 841.89 });
  }
  return doc.save();
}
root.OozReportAr = { build, digits };
})(this);
