/* Ooz Marks 2.9 — the change log, notifications, backup and restore, the QR code on report cards, and the ranking of
   students (switched on and off by the principal). Built on the app's helpers (passed in by app.js). */
(function (root) {
'use strict';
root.OozV29Init = function (X) {
  const { D, t, E, ic, api, run, toast, $, $$, dialog, render, load, ST, isAr, stageOf, confirmBox, tab, go, N, nameOf, termLabel, fileSafe, result, reloadMe, perm } = X;
  const ar = () => D.cfg.lang !== 'en';
  const when = v => { const d = new Date(v); return isNaN(d) ? '' : d.toLocaleString(ar() ? 'ar-EG-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); };
  const day = v => { const d = new Date(v); return isNaN(d) ? '' : d.toLocaleDateString(ar() ? 'ar-EG-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); };
  const RK = () => Object.assign({ on: true, report: false, top: 10 }, ST().rank || {});

  /* ---------- the ranking: by percentage among the students with every mark in; equal percentages share a rank ---------- */
  function ranks(studs) {
    const list = studs.map(s => { const r = result(s); return { s, r, pct: r && r.complete !== false && r.total && r.total.pct != null ? r.total.pct : null }; });
    const ranked = list.filter(x => x.pct != null).sort((a, b) => b.pct - a.pct);
    ranked.forEach((x, i) => { x.rank = i && Math.abs(ranked[i - 1].pct - x.pct) < 1e-9 ? ranked[i - 1].rank : i + 1; x.of = ranked.length; });
    return { list, ranked };
  }

  /* ---------- notifications: worked out from what the app already has; new ones show on the bell ---------- */
  const seenKey = () => 'oozm-seen-' + D.cfg.code + '-' + D.me.user.id;
  const seen = () => { try { return new Set(JSON.parse(localStorage.getItem(seenKey()) || '[]')); } catch (e) { return new Set(); } };
  function notices() {
    const d = D.data, me = D.me.user.id, out = []; if (!d) return out;
    const add = (id, kind, title, sub, act) => out.push({ id, kind, title, sub, act });
    for (const s of d.subjects) {
      const row = d.sbs.get(s.id), c = d.cls.get(s.classId); if (!row || !c) continue;
      const key = 's' + s.id + ':' + row.state + ':' + (row.at || '');
      if (row.state === 'returned' && s.teacherId === me) add(key, 'bad', t('أُعيدت إليك درجات ', 'Marks returned to you: ') + s.name + ' · ' + c.name, (row.by ? nameOf(row.by) + ': ' : '') + (row.note || ''), () => go('entry', { subjectId: s.id }));
      else if (perm.holds(row, c)) add(key, 'in', t('بانتظار مراجعتك: درجات ', 'Waiting for your review: ') + s.name + ' · ' + c.name, t('أرسلها ', 'Sent by ') + nameOf(row.by || s.teacherId), () => { D.lastClass = c.id; tab('review'); });
    }
    for (const c of d.classes) {
      const row = d.crs.get(c.id); if (!row) continue;
      const key = 'c' + c.id + ':' + row.state + ':' + (row.at || '');
      if (row.state === 'returned' && c.classTeacherId === me) add(key, 'bad', t('أُعيدت إليك تعليقات فصل ', 'Comments returned to you: ') + c.name, (row.by ? nameOf(row.by) + ': ' : '') + (row.note || ''), () => { D.lastCt = c.id; tab(isAr(c) ? 'remarks' : 'comments'); });
      else if (perm.holds(row, c)) add(key, 'in', t('بانتظار مراجعتك: تعليقات وسلوك ', 'Waiting for your review: comments of ') + c.name, '', () => { D.lastClass = c.id; tab('review'); });
    }
    if (perm.isPrincipal()) {   // students whose every part reached the principal and who are not approved yet
      const ready = d.students.filter(s => !d.ap.has(s.id) && d.subsOf(s.classId).filter(x => x.teacherId && !(s.exempt || []).includes(x.id)).every(x => (d.sbs.get(x.id) || {}).state === 'principal')
        && d.subsOf(s.classId).some(x => x.teacherId));
      if (ready.length) add('ready:' + ready.length + ':' + d.term.id, 'ok', ready.length + t(' طالباً جاهزون للاعتماد', ' students ready to approve'), '', () => tab('review'));
    }
    const st = D.me.school.status;
    if (perm.isSys() && st.state !== 'licensed' && st.daysLeft != null && st.daysLeft <= 7) add('lic:' + st.daysLeft, 'wa', t('باقٍ ' + st.daysLeft + ' يوماً على انتهاء التجربة', st.daysLeft + ' days left in the trial'), '', () => tab('settings'));
    return out;
  }
  function bellHtml() {
    const n = notices(), s = seen(), fresh = n.filter(x => !s.has(x.id)).length;
    return '<button class="ib bell" id="bell" aria-label="' + t('التنبيهات', 'Notifications') + '">' + ic('bell') + (fresh ? '<b class="badge en">' + (fresh > 9 ? '9+' : fresh) + '</b>' : '') + '</button>';
  }
  function bindBell() {
    const b = $('#bell'); if (!b) return;
    const n = notices(), s = seen(), fresh = n.filter(x => !s.has(x.id));
    if (fresh.length && !D._told) { D._told = true; setTimeout(() => toast(t('لديك ' + fresh.length + ' تنبيه جديد', fresh.length + ' new notification' + (fresh.length > 1 ? 's' : ''))), 400); }
    b.onclick = () => {
      try { localStorage.setItem(seenKey(), JSON.stringify(n.map(x => x.id).concat([...s]).slice(0, 400))); } catch (e) {}
      dialog('<h2>' + t('التنبيهات', 'Notifications') + '</h2>' + (n.length ? '<div class="list">' + n.map((x, i) => '<button class="li" data-n="' + i + '" style="align-items:flex-start">' +
        '<span class="tag ' + x.kind + '" style="margin-top:4px">' + ic(x.kind === 'bad' ? 'undo' : x.kind === 'ok' ? 'check' : x.kind === 'wa' ? 'key' : 'rep', 's') + '</span><span class="mid"><b style="white-space:normal">' + E(x.title) + (s.has(x.id) ? '' : ' <span class="tag dk">' + t('جديد', 'New') + '</span>') + '</b>' +
        (x.sub ? '<small style="white-space:normal">' + E(x.sub) + '</small>' : '') + '</span></button>').join('') + '</div>' : '<div class="empty">' + ic('bell', 'l') + '<b>' + t('لا توجد تنبيهات', 'No notifications') + '</b></div>'), (o, close) => {
        $$('[data-n]', o).forEach(el => el.onclick = () => { close(); n[+el.dataset.n].act(); });
      });
      const badge = $('.badge', b); if (badge) badge.remove();
    };
  }

  /* ---------- the change log ---------- */
  const ACT = { mark: ['تعديل درجة', 'Mark'], comment: ['تعليق', 'Comment'], remark: ['سلوك وملاحظات', 'Remark'], submit: ['إرسال', 'Sent'], review: ['مراجعة', 'Review'], approve: ['اعتماد', 'Approved'],
    unapprove: ['إلغاء اعتماد', 'Approval removed'], settings: ['الإعدادات', 'Settings'], backup: ['نسخة احتياطية', 'Backup'], restore: ['استعادة نسخة', 'Restore'], importStudents: ['استيراد طلاب', 'Students imported'],
    deleteClass: ['حذف فصل', 'Class deleted'], deleteSubject: ['حذف مادة', 'Subject deleted'], deleteStudent: ['حذف طالب', 'Student deleted'], deleteStudents: ['حذف طلاب', 'Students deleted'], suiteImport: ['استيراد ملف المدرسة', 'School file imported'], suiteUndo: ['تراجع عن استيراد', 'Import undone'], promote: ['عام دراسي جديد', 'New school year'], resit: ['درجة دور ثانٍ', 'Second-round mark'], twofa: ['رمز الدخول بالبريد', 'E-mail sign-in code'] };
  const STATE = { director: ['المدير الأكاديمي', 'academic director'], principal: ['المدير', 'principal'], returned: ['أُعيدت', 'returned'] };
  const val = v => v == null || v === '' ? '<span class="mu">' + t('فارغ', 'empty') + '</span>' : '<b class="en">' + E(v) + '</b>';
  function line(x) {
    const d = x.detail || {}, a = ACT[x.action] || [x.action, x.action];
    let what = '';
    if (x.action === 'mark') what = E([x.student, x.subject + (d.item ? ' · ' + d.item : ''), x.cls].filter(Boolean).join(' · ')) + '<div class="chg">' + val(d.from) + ' <span class="mu">←</span> '.replace('←', ar() ? '←' : '→') + val(d.to) + (d.by === 'review' ? ' <span class="tag in">' + t('تصحيح مراجعة', 'review correction') + '</span>' : '') + '</div>';
    else if (x.action === 'comment' || x.action === 'remark') what = E([x.student, d.item, x.cls].filter(Boolean).join(' · ')) + '<div class="chg" style="display:block"><s class="mu">' + E(d.from || '') + '</s>' + (d.from ? '<br>' : '') + E(d.to || '') + '</div>';
    else if (x.action === 'submit' || x.action === 'review') { const k = STATE[d.to] || [d.to, d.to]; what = E([x.subject, x.cls].filter(Boolean).join(' · ') || (d.kind === 'class' ? t('تعليقات الفصل', 'Class comments') : '')) + ' → ' + t(k[0], k[1]) + (d.note ? '<div class="chg" style="display:block">' + E(d.note) + '</div>' : ''); }
    else if (x.action === 'approve' || x.action === 'unapprove') what = (d.count || 0) + ' ' + t('طالب', 'students');
    else if (x.action === 'deleteStudents') what = (d.all ? t('كل الفصول', 'All classes') : E(d.cls || '')) + ' · ' + (d.count || 0) + ' ' + t('طالب', 'students');
    else if (x.action === 'restore') what = (d.students || 0) + ' ' + t('طالب', 'students') + ' · ' + (d.marks || 0) + ' ' + t('درجة', 'marks') + (d.at ? ' · ' + t('نسخة ', 'backup of ') + day(d.at) : '');
    return '<div class="li logi" style="cursor:default;align-items:flex-start"><span class="tag ' + (x.action === 'mark' ? 'wa' : x.action === 'restore' || /^delete/.test(x.action) ? 'bad' : x.action === 'approve' ? 'ok' : 'in') + '" style="margin-top:3px">' + t(a[0], a[1]) + '</span>' +
      '<span class="mid"><span style="font-size:14px;line-height:1.7">' + what + '</span><small>' + E(x.by || t('حساب محذوف', 'Removed account')) + ' · <span class="en">' + E(when(x.at)) + '</span></small></span></div>';
  }
  async function auditScreen(p) {
    const d = D.data, f = Object.assign({ action: '', classId: '', subjectId: '', userId: '', from: '', to: '' }, D.logF || {});
    const cls = d.classes, subs = f.classId ? d.subsOf(+f.classId) : [], users = d.users.slice().sort((a, b) => a.name.localeCompare(b.name));
    const sel = (id, opts, v) => '<select class="inp" id="' + id + '">' + opts.map(([k, l]) => '<option value="' + E(k) + '"' + (String(k) === String(v) ? ' selected' : '') + '>' + E(l) + '</option>').join('') + '</select>';
    const body = '<section class="c pad col"><div class="grid3">' +
      '<div class="f"><label for="fa">' + t('النوع', 'Type') + '</label>' + sel('fa', [['', t('الكل', 'All')]].concat(Object.entries(ACT).map(([k, v]) => [k, t(v[0], v[1])])), f.action) + '</div>' +
      '<div class="f"><label for="fc">' + t('الفصل', 'Class') + '</label>' + sel('fc', [['', t('كل الفصول', 'All classes')]].concat(cls.map(c => [c.id, c.name])), f.classId) + '</div>' +
      '<div class="f"><label for="fs">' + t('المادة', 'Subject') + '</label>' + sel('fs', [['', t('كل المواد', 'All subjects')]].concat(subs.map(s => [s.id, s.name])), f.subjectId) + '</div>' +
      '<div class="f"><label for="fu">' + t('بواسطة', 'By') + '</label>' + sel('fu', [['', t('الجميع', 'Everyone')]].concat(users.map(u => [u.id, u.name])), f.userId) + '</div>' +
      '<div class="f"><label for="ff">' + t('من تاريخ', 'From') + '</label><input class="inp en" type="date" id="ff" value="' + E(f.from) + '"></div>' +
      '<div class="f"><label for="ft2">' + t('إلى تاريخ', 'To') + '</label><input class="inp en" type="date" id="ft2" value="' + E(f.to) + '"></div></div>' +
      '<div class="row"><button class="btn" id="fgo">' + ic('search', 's') + t('عرض', 'Show') + '</button><button class="btn g" id="fclr">' + t('مسح الفلاتر', 'Clear') + '</button><span class="grow"></span><button class="btn g" id="fx">' + ic('dl', 's') + 'Excel</button></div></section>' +
      '<div class="list" id="logl"><div class="empty">' + t('جارٍ التحميل…', 'Loading…') + '</div></div><button class="btn g" id="more" hidden style="align-self:center">' + t('عرض المزيد', 'Show more') + '</button>';
    return { title: t('سجل التعديلات', 'Change log'), sub: t('من غيّر ماذا ومتى، والقيمة قبل التعديل وبعده', 'Who changed what and when, before and after'), body, async bind(m) {
      let items = [], last = null;
      const q = () => { const o = {}; for (const [k, id] of [['action', 'fa'], ['classId', 'fc'], ['subjectId', 'fs'], ['userId', 'fu'], ['from', 'ff'], ['to', 'ft2']]) { const v = $('#' + id, m).value; if (v) o[k] = v; } return o; };
      const fetch = async more => {
        const r = await run(() => api('auditLog', Object.assign({}, D.logF || {}, more && last ? { before: last } : {})));
        items = more ? items.concat(r.items) : r.items; last = items.length ? items[items.length - 1].id : null;
        $('#logl', m).innerHTML = items.length ? items.map(line).join('') : '<div class="empty">' + ic('hist', 'l') + '<b>' + t('لا توجد تعديلات بهذه الشروط', 'Nothing matches') + '</b></div>';
        $('#more', m).hidden = !r.more;
      };
      $('#fc', m).onchange = () => { D.logF = Object.assign(q(), { subjectId: '' }); render(); };
      $('#fgo', m).onclick = () => { D.logF = q(); fetch(false); };
      $('#fclr', m).onclick = () => { D.logF = {}; render(); };
      $('#more', m).onclick = () => fetch(true);
      $('#fx', m).onclick = async () => {
        const XL = root.XLSX, wb = XL.utils.book_new();
        const rows = [[t('الوقت', 'Time'), t('النوع', 'Type'), t('بواسطة', 'By'), t('الطالب', 'Student'), t('الفصل', 'Class'), t('المادة', 'Subject'), t('قبل', 'Before'), t('بعد', 'After')]]
          .concat(items.map(x => { const dd = x.detail || {}; return [new Date(x.at).toLocaleString('en-GB'), t((ACT[x.action] || [x.action])[0], (ACT[x.action] || [x.action, x.action])[1]), x.by || '', x.student || '', x.cls || '', (x.subject || '') + (dd.item ? ' · ' + dd.item : ''), dd.from == null ? '' : String(dd.from), dd.to == null ? '' : String(dd.to)]; }));
        const ws = XL.utils.aoa_to_sheet(rows); ws['!cols'] = [18, 14, 20, 26, 12, 18, 14, 14].map(w => ({ wch: w })); if (ar()) ws['!views'] = [{ RTL: true }];
        XL.utils.book_append_sheet(wb, ws, 'Log');
        const r = await N.saveFile({ name: 'Ooz-Marks-change-log.xlsx', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', base64: XL.write(wb, { type: 'base64', bookType: 'xlsx' }) }); if (r) toast(t('تم حفظ الملف', 'File saved'));
      };
      await fetch(false);
    } };
  }

  /* ---------- backup and restore (the system administrator) ---------- */
  const b64of = str => { const u = new TextEncoder().encode(str); let bin = ''; for (let i = 0; i < u.length; i += 32768) bin += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(bin); };
  const textOf = b64 => new TextDecoder().decode(Uint8Array.from(atob(b64), c => c.charCodeAt(0)));
  async function saveBackup(silent) {
    const x = await api('backup'), stamp = new Date().toISOString().slice(0, 10);
    // 3.0.5: the Android app saves only PDF, Excel and .oozschool files, so there the backup (the same JSON) is named .oozschool
    const android = !!window.OozNative && window.OozDesktopHost !== 'windows';
    const r = await N.saveFile({ name: 'Ooz-Marks-backup-' + D.me.school.code + '-' + stamp + (android ? '.oozschool' : '.json'), mime: android ? 'application/octet-stream' : 'application/json', base64: b64of(JSON.stringify(x)) });
    if (r && !silent) toast(t('تم حفظ النسخة الاحتياطية', 'Backup saved'));
    return r;
  }
  function backupHtml() {
    return '<section class="c pad col"><h2>' + t('النسخ الاحتياطي والتصدير', 'Backup and export') + '</h2><span class="mu" style="font-size:13px;line-height:1.7">' +
      t('ملف واحد فيه كل بيانات المدرسة: الإعدادات والحسابات والفصول والمواد والطلاب ودرجات كل الفصول الدراسية والتعليقات والاعتمادات. احفظه في مكان آمن ولا تشاركه.', 'One file with all of the school’s data: settings, accounts, classes, subjects, students, every term’s marks, comments and approvals. Keep it somewhere safe; do not share it.') + '</span>' +
      '<div class="row"><button class="btn" id="bkSave">' + ic('save', 's') + t('حفظ نسخة احتياطية', 'Save a backup') + '</button><button class="btn g" id="bkLoad">' + ic('up', 's') + t('استعادة من نسخة', 'Restore from a backup') + '</button>' +
      '<button class="btn g" id="bkXl">' + ic('dl', 's') + t('كل الكشوف (Excel)', 'All spreadsheets (Excel)') + '</button></div></section>';
  }
  function bindBackup(m, excelAll) {
    const s = $('#bkSave', m); if (!s) return;
    s.onclick = () => run(() => saveBackup());
    $('#bkXl', m).onclick = () => run(() => excelAll());
    $('#bkLoad', m).onclick = async () => {
      let f; try { f = await N.pickFile('.json,.oozschool'); } catch (e) { return toast(t('تعذّر فتح الملف', 'Could not open the file'), true); } if (!f) return;
      let x; try { x = JSON.parse(textOf(f.base64)); } catch (e) { x = null; }
      if (!x || x.app !== 'Ooz Marks' || x.kind !== 'backup') return toast(t('هذا ليس ملف نسخة احتياطية من Ooz Marks', 'This is not an Ooz Marks backup'), true);
      const info = '<b>' + E((x.school && x.school.name) || '') + '</b> · <span class="en">' + E(day(x.at)) + '</span><br>' + x.classes.length + ' ' + t('فصل', 'classes') + ' · ' + (x.students || []).length + ' ' + t('طالب', 'students') + ' · ' + (x.marks || []).length + ' ' + t('درجة', 'marks') + ' · ' + x.terms.length + ' ' + t('فصل دراسي', 'terms');
      if (!(await confirmBox(t('ستُستبدل كل بيانات المدرسة الحالية بما في هذه النسخة:', 'All of the school’s current data will be replaced by this backup:') + '<br><br>' + info + '<br><br>' +
        t('قبل الاستعادة يحفظ التطبيق نسخة من البيانات الحالية تلقائياً. ستُسجّل خروج كل الحسابات الأخرى.', 'Before restoring, the app saves a copy of the current data. Every other account is signed out.'), t('استعادة', 'Restore'), true))) return;
      let kept = true; try { kept = !!(await saveBackup(true)); } catch (e) { kept = false; }
      if (!kept && !(await confirmBox(t('لم تُحفظ نسخة من البيانات الحالية قبل الاستعادة. هل تستمر في الاستعادة؟', 'No copy of the current data was saved before restoring. Restore anyway?'), t('استعادة', 'Restore'), true))) return;
      await run(async () => {
        const r = await api('restore', { data: x, confirm: 'RESTORE' });
        await reloadMe(); await load(); return r;
      }, t('تمت الاستعادة', 'Restored'));
      render();
    };
  }

  /* ---------- the QR code on each report card ---------- */
  const verifyUrl = code => D.cfg.api.replace(/\/+$/, '') + '/verify.html?c=' + code;
  function matrix(text) { const q = root.qrcode(0, 'M'); q.addData(text); q.make(); const n = q.getModuleCount(), m = []; for (let r = 0; r < n; r++) { const row = []; for (let c = 0; c < n; c++) row.push(q.isDark(r, c)); m.push(row); } return m; }
  async function addQr(c, pages) {
    if (ST().qr === false || !pages.length || window.OOZ_DEMO || window.OOZ_OFFLINE) return;   // the demo's cards have no code: its data is on the device only
    const items = pages.map(p => ({ studentId: p.student.id, summary: { name: p.student.name, cls: c.name, term: isAr(c) && D.data.term.titleAr ? D.data.term.titleAr : termLabel(D.data.term),
      pct: p.result.total.pct == null ? null : Math.round(p.result.total.pct * 10) / 10, grade: isAr(c) ? (p.result.total.label || '') : (p.result.total.grade || ''),
      rows: p.result.rows.map(r => [r.subject.name, r.abs ? (isAr(c) ? 'غ' : 'Abs') : r.kind === 'grade' ? (r.word || '') : r.value == null ? '' : String(Math.round(r.value * 100) / 100), r.kind === 'grade' ? '' : (isAr(c) ? (r.label || '') : (r.grade || ''))]) } }));
    let codes = {}; try { codes = (await api('issueCodes', { termId: D.data.term.id, items })).codes || {}; } catch (e) { return; }   // a card without a code still prints
    for (const p of pages) { const code = codes[p.student.id]; if (code) p.qr = { code, url: verifyUrl(code), m: matrix(verifyUrl(code)) }; }
  }
  function addRanks(c, pages) {
    if (!RK().on || !RK().report) return;
    const R = ranks(D.data.studsOf(c.id)), by = new Map(R.ranked.map(x => [x.s.id, x]));
    for (const p of pages) { const x = by.get(p.student.id); if (x) p.rank = { r: x.rank, of: x.of }; }
  }

  /* ---------- the top students (when the ranking is on): per class and per stage ---------- */
  function topScreen() {
    const d = D.data, N0 = RK().top;
    if (!RK().on) return { title: t('الأوائل', 'Top students'), body: '<div class="empty">' + ic('trophy', 'l') + '<b>' + t('ترتيب الطلاب متوقف من الإعدادات', 'Ranking is switched off in the settings') + '</b></div>' };
    const groups = new Map();
    for (const c of d.classes) { const k = (c.section || 'en') + ':' + c.stage; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(c); }
    const medal = r => r <= 3 ? ' style="color:' + ['#C9A227', '#8E9AA6', '#B0703A'][r - 1] + '"' : '';
    const table = (rows, showCls) => '<div class="tw"><table class="rank"><thead><tr><th>#</th><th>' + t('الطالب', 'Student') + '</th>' + (showCls ? '<th>' + t('الفصل', 'Class') + '</th>' : '') + '<th>%</th><th>' + t('التقدير', 'Grade') + '</th></tr></thead><tbody>' +
      rows.map(x => '<tr><td><b class="en"' + medal(x.rank) + '>' + x.rank + '</b></td><td><b>' + E(x.s.name) + '</b></td>' + (showCls ? '<td class="en">' + E(d.cls.get(x.s.classId).name) + '</td>' : '') + '<td class="en">' + (Math.round(x.pct * 10) / 10) + '</td><td class="en">' + E((x.r.total.grade || x.r.total.label || '')) + '</td></tr>').join('') + '</tbody></table></div>';
    const data = [];
    let body = '<section class="c pad row"><span class="grow mu" style="font-size:13px;line-height:1.7">' + t('الترتيب بالنسبة المئوية للطلاب الذين اكتملت درجاتهم، ومن تساوت نسبتهم أخذوا الترتيب نفسه. يظهر أول ', 'Ranked by percentage among students with every mark in; equal percentages share a rank. Showing the first ') + N0 + '.</span><button class="btn g" id="topx">' + ic('dl', 's') + 'Excel</button></section>';
    for (const [k, cs] of groups) {
      const all = ranks(cs.flatMap(c => d.studsOf(c.id))).ranked, top = all.filter(x => x.rank <= N0);
      if (!all.length) continue;
      body += '<h2>' + ic('trophy') + ' ' + t('أوائل ', 'Top of ') + E(stageOf(cs[0])) + '</h2>' + (cs.length > 1 ? '<section class="c pad">' + table(top, true) + '</section>' : '');
      data.push([stageOf(cs[0]), '', top]);
      body += '<div class="cards">' + cs.map(c => { const r = ranks(d.studsOf(c.id)).ranked.filter(x => x.rank <= N0); data.push([stageOf(c), c.name, r]);
        return '<section class="c pad col"><b class="en" style="font-size:16px">' + E(c.name) + '</b>' + (r.length ? table(r, false) : '<span class="mu">' + t('لم تكتمل الدرجات بعد', 'Marks not complete yet') + '</span>') + '</section>'; }).join('') + '</div>';
    }
    if (!data.length) body += '<div class="empty">' + ic('trophy', 'l') + '<b>' + t('لا توجد نتائج مكتملة بعد', 'No complete results yet') + '</b></div>';
    return { title: t('الأوائل', 'Top students'), sub: E(termLabel(d.term)), body, bind(m) {
      $('#topx', m).onclick = async () => {
        const XL = root.XLSX, wb = XL.utils.book_new();
        const rows = [[t('المرحلة', 'Stage'), t('الفصل', 'Class'), '#', t('الطالب', 'Student'), t('فصل الطالب', 'Student’s class'), '%', t('التقدير', 'Grade')]];
        for (const [st, cn, list] of data) for (const x of list) rows.push([st, cn || t('كل المرحلة', 'Whole stage'), x.rank, x.s.name, d.cls.get(x.s.classId).name, Math.round(x.pct * 10) / 10, x.r.total.grade || x.r.total.label || '']);
        const ws = XL.utils.aoa_to_sheet(rows); ws['!cols'] = [22, 16, 5, 30, 14, 8, 10].map(w => ({ wch: w })); if (ar()) ws['!views'] = [{ RTL: true }];
        XL.utils.book_append_sheet(wb, ws, 'Top');
        const r = await N.saveFile({ name: 'Top-students-' + fileSafe(d.term.name) + '.xlsx', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', base64: XL.write(wb, { type: 'base64', bookType: 'xlsx' }) }); if (r) toast(t('تم حفظ الملف', 'File saved'));
      };
    } };
  }

  /* ---------- settings: the QR code and the ranking ---------- */
  function settingsHtml(st) {
    const r = RK();
    return '<section class="c pad col"><h2>' + t('رمز التحقق وترتيب الطلاب', 'Verification code and ranking') + '</h2>' +
      '<label class="check"><input type="checkbox" id="qron"' + (st.qr !== false ? ' checked' : '') + '><span>' + t('رمز QR على كل شهادة معتمدة: يمسحه أي شخص بالهاتف ليتأكد أن الشهادة أصلية ولم تتغير درجاتها', 'A QR code on each approved report card: anyone scans it with a phone to check the card is genuine and its marks unchanged') + '</span></label>' +
      '<label class="check"><input type="checkbox" id="rkon"' + (r.on ? ' checked' : '') + '><span>' + t('ترتيب الطلاب: عمود الترتيب في الكشف التجميعي، وصفحة «الأوائل» على الفصل والمرحلة', 'Rank students: the rank column on the spreadsheet, and the “Top students” page by class and stage') + '</span></label>' +
      '<div class="col" id="rkmore" style="gap:10px;padding-inline-start:28px"' + (r.on ? '' : ' hidden') + '><label class="check"><input type="checkbox" id="rkrep"' + (r.report ? ' checked' : '') + '><span>' + t('إظهار ترتيب الطالب في فصله على الشهادة', 'Show the student’s rank in the class on the report card') + '</span></label>' +
      '<div class="f" style="max-width:220px"><label for="rktop">' + t('عدد الأوائل في القائمة', 'How many top students to list') + '</label><input class="inp en" type="number" id="rktop" min="3" max="50" value="' + r.top + '"></div></div></section>';
  }
  function settingsBind(m) { const c = $('#rkon', m); if (c) c.onchange = () => { $('#rkmore', m).hidden = !c.checked; }; }
  const settingsRead = m => ({ qr: $('#qron', m).checked, rank: { on: $('#rkon', m).checked, report: $('#rkrep', m).checked, top: +$('#rktop', m).value || 10 } });

  return { saveBackup, notices, bellHtml, bindBell, auditScreen, backupHtml, bindBackup, addQr, addRanks, topScreen, settingsHtml, settingsBind, settingsRead, rankOn: () => RK().on, ranks };
};
})(this);
