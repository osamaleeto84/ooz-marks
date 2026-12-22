// Ooz Marks — every call is POST /api with {op, ...}. Signed-in calls carry "Authorization: Bearer <token>".
// Each school sees only its own rows: every query below is bound to the caller's school_id.
const { q } = require('./_db');
const H = require('./_http');
const { Fail } = H;

const TRIAL_DAYS = 30, SESSION_DAYS = 30;
const ROLES = ['admin', 'teacher', 'print'];
const STAGES = ['kg', 'primary', 'lower', 'secondary'], SECTIONS = ['en', 'ar'], KINDS = ['mark', 'grade'];
const DEFAULTS = {
  schoolName: '', curriculum: 'BRITISH CURRICULUM', footer: '', watermark: true,
  departments: { kg: 'EARLY YEARS DEPARTMENT', primary: 'PRIMARY DEPARTMENT', lower: 'LOWER SECONDARY DEPARTMENT', secondary: 'SECONDARY DEPARTMENT' },
  bands: [{ g: 'A*', from: 90, label: 'EXCELLENT' }, { g: 'A', from: 80, label: 'VERY GOOD' }, { g: 'B', from: 70, label: 'VERY GOOD' },
    { g: 'C', from: 60, label: 'GOOD' }, { g: 'D', from: 50, label: 'GOOD' }, { g: 'E', from: 40, label: 'SATISFACTORY' }, { g: 'F', from: 0, label: 'POOR' }],
  // the Arabic section's report card
  ar: {
    lines: ['سفارة جمهورية السودان بالقاهرة – المستشارية الثقافية', ''],
    stages: { kg: 'رياض الأطفال', primary: 'الابتدائية', lower: 'المتوسطة', secondary: 'الثانوية' },
    bands: [{ from: 90, label: 'ممتاز' }, { from: 80, label: 'جيد جداً' }, { from: 65, label: 'جيد' }, { from: 50, label: 'مقبول' }, { from: 0, label: 'ضعيف' }],
    signs: ['مشرف الصف', 'مدير المرحلة', 'مدير المدرسة'], color: '#3D5E9E', basmala: true,
  },
  failRule: 'band', rounding: 'one', absRule: 'zero', checkComments: true, checkDuplicates: true,
  // version 2.7: an absent student in a coursework test (unit test…): counts as zero, or the test is left out of their coursework
  cwAbs: 'zero',
  // version 2.9: a QR code on each report card (checked on a public page); ranking of students, switched by the principal
  qr: true, rank: { on: true, report: false, top: 10 },
  // version 3.0: the year's result from its terms (optional, weights set by the administrator); the second round's
  // mark (capped at the pass mark, or as it is); students at risk (failing this many subjects); the parents' message
  annual: { on: false, weights: {} }, resitCap: 'min', risk: 2, waText: '',
  // version 2.7: remarks per student (behaviour…), switched on by the principal; shown on the spreadsheet and/or the report
  remarks: [
    { id: 'beh', name: 'السلوك', nameEn: 'Behaviour', on: false, phrases: ['ممتاز', 'جيد جداً', 'جيد', 'يحتاج إلى متابعة'], phrasesEn: ['Excellent', 'Very good', 'Good', 'Needs follow-up'], note: true, sheet: true, result: true },
    { id: 'att', name: 'المواظبة', nameEn: 'Attendance', on: false, phrases: ['منتظم', 'غياب قليل', 'كثير الغياب'], phrasesEn: ['Regular', 'Some absence', 'Often absent'], note: false, sheet: true, result: true },
    { id: 'notes', name: 'ملاحظات المعلم', nameEn: 'Teacher’s notes', on: false, phrases: [], phrasesEn: [], note: true, sheet: false, result: true },
  ],
  // 3.0.3: the class teacher's comment in the Arabic section: off, optional (default) or required before approval
  arComments: 'optional',
  commentBankAr: [
    'مجتهد ومنضبط، نتمنى له دوام التفوق.',
    'أداؤه جيد ويتحسن باستمرار، نشجعه على المزيد.',
    'يشارك بفاعلية في الفصل ويتعاون مع زملائه.',
    'يحتاج إلى مزيد من التركيز والمراجعة المنتظمة في المنزل.',
    'ننصح بمتابعة واجباته اليومية لرفع مستواه.',
    'مجتهدة ومنضبطة، نتمنى لها دوام التفوق.',
    'أداؤها جيد ويتحسن باستمرار، نشجعها على المزيد.',
  ],
  commentBank: [
    'Excellent effort and focus this term; keep up the outstanding work.',
    'Shows steady progress and a positive attitude towards learning.',
    'Works well in class and participates actively in discussions.',
    'Needs more practice in reading and writing to build confidence.',
    'Should pay more attention in class and complete homework regularly.',
    'With consistent practice and better study routines, he can achieve much stronger results.',
    'With consistent practice and better study routines, she can achieve much stronger results.',
  ],
};

// ---------- small helpers ----------
const str = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
const int = v => (Number.isFinite(+v) ? Math.trunc(+v) : 0);
const num = v => { if (v === '' || v == null) return null; const n = Number(String(v).replace(',', '.')); return Number.isFinite(n) ? n : NaN; };
const bad = (code, msg) => new Fail(400, code, msg);
async function one(sql, p) { const r = await q(sql, p); return r[0] || null; }
// The school logo (a picture of up to 700 KB) is read only where it is needed, never with every request:
// with every request it was most of the data the app moved out of the database.
async function logoOf(sid) { const r = await one('SELECT logo FROM schools WHERE id=$1', [sid]); return (r && r.logo) || ''; }
function status(s) {
  if (globalThis.__OOZ_STATUS__) return globalThis.__OOZ_STATUS__(s);   // Ooz Marks Offline: the licence is for the device
  const now = Date.now(), lic = s.license_until ? new Date(s.license_until).getTime() : 0, trial = new Date(s.trial_ends).getTime();
  if (lic > now) return { state: 'licensed', until: s.license_until, daysLeft: Math.ceil((lic - now) / 864e5) };
  if (trial > now) return { state: 'trial', until: s.trial_ends, daysLeft: Math.ceil((trial - now) / 864e5) };
  return { state: 'expired', until: lic ? s.license_until : s.trial_ends, daysLeft: 0 };
}
function settingsOf(s) {
  const st = Object.assign({}, DEFAULTS, s.settings || {});
  st.departments = Object.assign({}, DEFAULTS.departments, (s.settings || {}).departments || {});
  const ar = (s.settings || {}).ar || {};
  st.ar = Object.assign({}, DEFAULTS.ar, ar, { stages: Object.assign({}, DEFAULTS.ar.stages, ar.stages || {}) });
  if (!st.ar.lines[1]) st.ar.lines = [st.ar.lines[0], (st.schoolName || s.name) + ' – القسم العربي'];
  if (!st.schoolName) st.schoolName = s.name;
  if (!Array.isArray(st.remarks)) st.remarks = DEFAULTS.remarks;
  st.annual = Object.assign({ on: false, weights: {} }, (s.settings || {}).annual || {});
  return st;
}
const userOut = u => ({ id: u.id, username: u.username, name: u.name, role: u.role, active: u.active, mustChange: u.must_change, scope: scopeOf(u), email: u.email || '', twofa: !!u.twofa });
/* 2.8 — who does what. The role is teacher, admin (the system administrator: setup and accounts) or print. Any account
   may also be the principal (sees everything, the final approval: certificates print after it) and/or an academic
   director (stage director) of a section and some of its stages: sees those classes, corrects or returns what the
   teachers sent, and approves it on to the principal. An administrator from before 2.8 is also the principal. */
function scopeOf(u) { const x = (u && u.scope) || {}, d = x.director;
  const director = d && SECTIONS.includes(d.section) ? { section: d.section, stages: (Array.isArray(d.stages) ? d.stages : []).filter(k => STAGES.includes(k)) } : null;
  return { principal: x.principal == null ? !!(u && u.role === 'admin') : !!x.principal, director }; }
const normScope = (role, x) => scopeOf({ role, scope: Object.assign({ principal: false }, x || {}) });
const seesAll = u => u.role === 'admin' || scopeOf(u).principal;
const covers = (u, c) => { const d = scopeOf(u).director; return !!d && (c.section || 'en') === d.section && (!d.stages.length || d.stages.includes(c.stage)); };
/* the school's academic directors, to know whether a class has one */
async function directorsOf(sid) { return (await q('SELECT id, role, scope FROM users WHERE school_id=$1 AND active', [sid])).filter(u => scopeOf(u).director); }
const hasDirector = (dirs, c) => dirs.some(u => covers(u, c));
/* the level this account holds a unit (a subject's marks, a class's comments) at: its state and the class */
const holds = (u, state, c) => (state === 'director' && covers(u, c)) || (state === 'principal' && scopeOf(u).principal);
async function classOf(ctx, id) { const c = await one('SELECT * FROM classes WHERE id=$1 AND school_id=$2', [int(id), ctx.school.id]); if (!c) throw new Fail(404, 'class'); return c; }
const unitOf = async (kind, termId, id) => kind === 'subject' ? one('SELECT state, note FROM submissions WHERE term_id=$1 AND subject_id=$2', [termId, id]) : one('SELECT state, note FROM class_reviews WHERE term_id=$1 AND class_id=$2', [termId, id]);
const open = row => !row || row.state === 'returned';   // with the teacher
/* who may write a unit's entries now: 'own' (its teacher, while it is theirs), 'review' (the one who holds it), or null */
function writer(ctx, row, c, ownerId) {
  if (ownerId === ctx.user.id && open(row)) return 'own';
  if (row && holds(ctx.user, row.state, c)) return 'review';
  if (ownerId == null && open(row) && (scopeOf(ctx.user).principal || covers(ctx.user, c))) return 'review';   // nobody teaches it: the principal or its director writes it
  return null;
}
async function audit(ctx, action, detail) { await q('INSERT INTO audit (school_id, user_id, action, detail) VALUES ($1,$2,$3,$4::jsonb)', [ctx.school.id, ctx.user.id, action, JSON.stringify(detail || {})]); }
async function session(user) {
  const t = H.token();
  await q(`INSERT INTO sessions (token_hash, user_id, expires) VALUES ($1, $2, now() + interval '${SESSION_DAYS} days')`, [H.sha(t), user.id]);
  await q('DELETE FROM sessions WHERE expires < now()', []);
  return t;
}
async function currentTerm(schoolId) {
  return (await one('SELECT * FROM terms WHERE school_id=$1 AND is_current', [schoolId])) || (await one('SELECT * FROM terms WHERE school_id=$1 ORDER BY id DESC LIMIT 1', [schoolId]));
}
async function termOf(ctx, id) {
  const t = await one('SELECT * FROM terms WHERE id=$1 AND school_id=$2', [int(id), ctx.school.id]);
  if (!t) throw new Fail(404, 'term');
  return t;
}
const termOut = t => t && ({ id: t.id, name: t.name, year: t.year, titleAr: t.title_ar || '', current: t.is_current, locked: t.locked, archived: !!t.archived });
function cleanSettings(b, old) {
  const s = Object.assign({}, old);
  for (const k of ['schoolName', 'curriculum', 'footer']) if (b[k] != null) s[k] = str(b[k], 200);
  if (b.watermark != null) s.watermark = !!b.watermark;
  if (b.departments) for (const k of STAGES) if (b.departments[k] != null) s.departments[k] = str(b.departments[k], 120);
  if (Array.isArray(b.bands)) {
    const bands = b.bands.slice(0, 12).map(x => ({ g: str(x.g, 4), from: Math.max(0, Math.min(100, Number(x.from) || 0)), label: str(x.label, 40) })).filter(x => x.g);
    bands.sort((a, c) => c.from - a.from);
    if (!bands.length || bands[bands.length - 1].from !== 0) throw bad('bands', 'The lowest grade must start at 0%');
    s.bands = bands;
  }
  if (['band', 'min'].includes(b.failRule)) s.failRule = b.failRule;
  if (['none', 'one', 'whole'].includes(b.rounding)) s.rounding = b.rounding;
  if (['zero', 'exclude'].includes(b.absRule)) s.absRule = b.absRule;
  if (b.totalRound != null) s.totalRound = !!b.totalRound;   // 3.0.7: the total of marks to the nearest whole number
  if (['zero', 'exclude'].includes(b.cwAbs)) s.cwAbs = b.cwAbs;
  if (Array.isArray(b.remarks)) s.remarks = cleanRemarks(b.remarks);
  if (b.checkComments != null) s.checkComments = !!b.checkComments;
  if (b.qr != null) s.qr = !!b.qr;
  if (b.rank && typeof b.rank === 'object') s.rank = { on: !!b.rank.on, report: !!b.rank.on && !!b.rank.report, top: Math.max(3, Math.min(50, int(b.rank.top) || 10)) };
  if (b.checkDuplicates != null) s.checkDuplicates = !!b.checkDuplicates;
  if (b.annual && typeof b.annual === 'object') {
    const w = {}; for (const [k, v] of Object.entries(b.annual.weights || {}).slice(0, 40)) { const id = int(k), n = Number(v); if (id > 0 && n >= 0 && n <= 100) w[id] = Math.round(n * 100) / 100; }
    s.annual = { on: !!b.annual.on, weights: w };
  }
  if (['min', 'full'].includes(b.resitCap)) s.resitCap = b.resitCap;
  if (b.risk != null) s.risk = Math.max(1, Math.min(10, int(b.risk) || 2));
  if (b.waText != null) s.waText = str(b.waText, 600);
  if (b.ar && typeof b.ar === 'object') {
    const a = Object.assign({}, s.ar), x = b.ar;
    if (Array.isArray(x.lines)) a.lines = [str(x.lines[0], 160), str(x.lines[1], 160)];
    if (x.stages) { a.stages = Object.assign({}, a.stages); for (const k of STAGES) if (x.stages[k] != null) a.stages[k] = str(x.stages[k], 40); }
    if (Array.isArray(x.bands)) {
      const bands = x.bands.slice(0, 10).map(y => ({ from: Math.max(0, Math.min(100, Number(y.from) || 0)), label: str(y.label, 30) })).filter(y => y.label);
      bands.sort((p, c) => c.from - p.from);
      if (!bands.length || bands[bands.length - 1].from !== 0) throw bad('bands', 'The lowest grade must start at 0%');
      a.bands = bands;
    }
    if (Array.isArray(x.signs)) a.signs = x.signs.slice(0, 4).map(y => str(y, 40)).filter(Boolean);
    if (/^#[0-9a-fA-F]{6}$/.test(x.color || '')) a.color = x.color;
    if (x.basmala != null) a.basmala = !!x.basmala;
    s.ar = a;
  }
  if (['off', 'optional', 'required'].includes(b.arComments)) s.arComments = b.arComments;
  if (Array.isArray(b.commentBankAr)) s.commentBankAr = b.commentBankAr.slice(0, 200).map(x => str(x, 400)).filter(Boolean);
  if (Array.isArray(b.commentBank)) s.commentBank = b.commentBank.slice(0, 200).map(x => str(x, 400)).filter(Boolean);
  return s;
}

const phoneOf = v => String(v == null ? '' : v).replace(/[^0-9+]/g, '').replace(/(?!^)\+/g, '').slice(0, 20);
const ID = v => String(v || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12);
function cleanRemarks(list) {
  const out = [], seen = new Set();
  for (const x of list.slice(0, 8)) {
    if (!x || typeof x !== 'object') continue;
    let id = ID(x.id) || ('r' + (out.length + 1)); while (seen.has(id)) id = id.slice(0, 10) + out.length; seen.add(id);
    const name = str(x.name, 40), nameEn = str(x.nameEn, 40); if (!name && !nameEn) continue;
    const list2 = (a, n) => (Array.isArray(a) ? a : []).slice(0, 12).map(y => str(y, n)).filter(Boolean);
    out.push({ id, name: name || nameEn, nameEn: nameEn || name, on: !!x.on, phrases: list2(x.phrases, 40), phrasesEn: list2(x.phrasesEn, 40), note: !!x.note, sheet: !!x.sheet, result: !!x.result });
  }
  return out;
}
/* A subject's coursework (version 2.7): tests through the term (unit tests…), each with its full mark, turned into
   `weight` marks of the subject; the final exam is out of max − weight. Shown on the spreadsheet and/or the report. */
function cleanCw(x, max) {
  if (!x || typeof x !== 'object') return { on: false };
  const items = [], seen = new Set();
  for (const it of (Array.isArray(x.items) ? x.items : []).slice(0, 20)) {
    const m = num(it && it.max); const name = str(it && it.name, 30); if (!name || !(m > 0) || m > 1000) continue;
    let id = ID(it.id) || ('t' + (items.length + 1)); while (seen.has(id)) id = id.slice(0, 10) + items.length; seen.add(id);
    items.push({ id, name, max: m });
  }
  const weight = num(x.weight), c = { on: !!x.on, items, weight: weight > 0 ? weight : 10, method: x.method === 'avg' ? 'avg' : 'sum', sheet: x.sheet !== false, result: x.result !== false };
  if (c.on) {
    if (!items.length) throw bad('cw_items');
    if (!(c.weight > 0) || c.weight >= +max) throw bad('cw_weight');
    if (!c.sheet && !c.result) throw bad('cw_show');
  }
  return c;
}
const cwOf = s => { const c = s.cw || {}; return c.on ? c : null; };

// ---------- signing in ----------
const PUBLIC = {
  async register(b) {
    const name = str(b.schoolName, 120), admin = str(b.adminName, 80), username = str(b.username, 40).toLowerCase(), pw = String(b.password || '');
    if (!name || !admin) throw bad('required');
    if (!/^[a-z0-9._-]{3,40}$/.test(username)) throw bad('username');
    if (pw.length < 8) throw bad('password');
    let school = null;
    for (let i = 0; i < 6 && !school; i++) {
      try { school = await one(`INSERT INTO schools (code, name, settings, trial_ends) VALUES ($1, $2, $3::jsonb, now() + interval '${TRIAL_DAYS} days') RETURNING *`, [H.code(6), name, JSON.stringify({ schoolName: name.toUpperCase() })]); }
      catch (e) { if (!/duplicate|unique/i.test(e.message)) throw e; }
    }
    const user = await one(`INSERT INTO users (school_id, username, name, role, pass_hash, scope) VALUES ($1,$2,$3,'admin',$4,$5::jsonb) RETURNING *`, [school.id, username, admin, H.hashPassword(pw), JSON.stringify({ principal: true })]);
    const y = new Date().getFullYear(), m = new Date().getMonth();
    const year = m >= 7 ? y + ' - ' + (y + 1) : (y - 1) + ' - ' + y;
    await q(`INSERT INTO terms (school_id, name, year, is_current) VALUES ($1, 'FIRST TERM', $2, true)`, [school.id, year]);
    return { token: await session(user), schoolCode: school.code };
  },
  /* 2.9: the page a QR code opens. valid: the marks are as printed and still approved; changed: a mark changed after
     printing; withdrawn: the approval was taken back. */
  async verify(b) {
    const code = str(b.code, 16).toUpperCase();
    if (!/^[A-Z0-9]{6,16}$/.test(code)) throw new Fail(404, 'code');
    const v = await one('SELECT v.*, s.name AS school FROM verify_codes v JOIN schools s ON s.id=v.school_id WHERE v.code=$1', [code]);
    if (!v) throw new Fail(404, 'code');
    const ok = await one('SELECT 1 FROM approvals WHERE term_id=$1 AND student_id=$2', [v.term_id, v.student_id]);
    const state = !ok ? 'withdrawn' : (await marksHash(v.term_id, v.student_id)) === v.hash ? 'valid' : 'changed';
    return { state, school: v.school, issued: v.created_at, summary: v.summary };
  },
  async login(b) {
    const codeIn = str(b.code, 12).toUpperCase(), username = str(b.username, 40).toLowerCase(), key = codeIn + '/' + username;
    const fails = await one(`SELECT count(*)::int AS n FROM login_fails WHERE key=$1 AND at > now() - interval '15 minutes'`, [key]);
    if (fails.n >= 8) throw new Fail(429, 'too_many');
    const u = await one(`SELECT u.* FROM users u JOIN schools s ON s.id=u.school_id WHERE s.code=$1 AND u.username=$2 AND u.active`, [codeIn, username]);
    if (!u || !H.checkPassword(String(b.password || ''), u.pass_hash)) {
      await q('INSERT INTO login_fails (key) VALUES ($1)', [key]);
      await q(`DELETE FROM login_fails WHERE at < now() - interval '1 day'`, []);
      throw new Fail(401, 'login');
    }
    await q('DELETE FROM login_fails WHERE key=$1', [key]);
    if (needsCode(u) && mailReady()) {   // 3.0: the administrator's second step, a code by e-mail
      const s = await one('SELECT name FROM schools WHERE id=$1', [u.school_id]);
      const ticket = await mailCode(u, 'login', u.email, s && s.name);
      return { twofa: true, ticket, email: maskMail(u.email) };
    }
    return { token: await session(u) };
  },
  async login2(b) {
    const row = await useCode(b.ticket, b.code, 'login');
    const u = await one('SELECT * FROM users WHERE id=$1 AND active', [row.user_id]); if (!u) throw new Fail(401, 'login');
    return { token: await session(u) };
  },
  /* 3.0: a parent's private link: their child's approved report cards (and the year's result), without an account */
  async parentView(b) {
    const code = str(b.code, 16).toUpperCase();
    if (!/^[A-Z0-9]{8,16}$/.test(code)) throw new Fail(404, 'code');
    const link = await one('SELECT * FROM parent_links WHERE code=$1', [code]); if (!link) throw new Fail(404, 'code');
    const sc = await one('SELECT * FROM schools WHERE id=$1', [link.school_id]), st = settingsOf(sc), stu = await one('SELECT * FROM students WHERE id=$1', [link.student_id]);
    const aps = await q('SELECT a.term_id FROM approvals a JOIN terms t ON t.id=a.term_id WHERE a.student_id=$1 AND t.school_id=$2 ORDER BY a.term_id', [stu.id, sc.id]);
    const terms = aps.length ? await q('SELECT * FROM terms WHERE id = ANY($1::int[]) ORDER BY id', [aps.map(r => r.term_id)]) : [];
    const out = { school: { name: st.schoolName || sc.name, logo: sc.logo || '' }, settings: st, student: { name: stu.name, number: stu.number }, terms: [] };
    const n = v => v == null ? null : +v;
    for (const t of terms) {
      const enr = await one('SELECT class_id FROM enrolments WHERE term_id=$1 AND student_id=$2', [t.id, stu.id]);
      const c = await one('SELECT * FROM classes WHERE id=$1', [enr ? enr.class_id : stu.class_id]); if (!c) continue;
      const subjects = await q('SELECT * FROM subjects WHERE class_id=$1 ORDER BY sort, id', [c.id]);
      const marks = await q('SELECT subject_id, value, abs, grade FROM marks WHERE term_id=$1 AND student_id=$2', [t.id, stu.id]);
      const cw = await q('SELECT subject_id, item, value, abs FROM cw_marks WHERE term_id=$1 AND student_id=$2', [t.id, stu.id]);
      const cm = await one('SELECT text FROM comments WHERE term_id=$1 AND student_id=$2', [t.id, stu.id]);
      const rm = await q('SELECT item, choice, note FROM remarks WHERE term_id=$1 AND student_id=$2', [t.id, stu.id]);
      const hash = await marksHash(t.id, stu.id), vc = await one('SELECT code FROM verify_codes WHERE term_id=$1 AND student_id=$2 AND hash=$3', [t.id, stu.id, hash]);
      out.terms.push({ term: termOut(t), cls: { id: c.id, name: c.name, stage: c.stage, section: c.section || 'en' }, exempt: stu.exempt || [],
        subjects: subjects.map(s => ({ id: s.id, classId: s.class_id, name: s.name, max: +s.max, min: +s.min, counted: s.counted, kind: s.kind || 'mark', sort: s.sort, cw: s.cw && s.cw.items ? s.cw : { on: false } })),
        marks: marks.map(m => ({ subjectId: m.subject_id, value: n(m.value), abs: m.abs, grade: m.grade || null })), cwMarks: cw.map(m => ({ subjectId: m.subject_id, item: m.item, value: n(m.value), abs: m.abs })),
        comment: cm ? cm.text : '', remarks: rm.map(r => ({ item: r.item, choice: r.choice, note: r.note })), verify: vc ? vc.code : null });
    }
    const years = [...new Set(out.terms.map(x => x.term.year))];
    out.resits = years.length ? (await q('SELECT year, subject_id, value, abs FROM resits WHERE school_id=$1 AND student_id=$2 AND year = ANY($3::text[])', [sc.id, stu.id, years])).map(r => ({ year: r.year, subjectId: r.subject_id, value: n(r.value), abs: r.abs })) : [];
    if (st.annual && st.annual.on) out.yearTerms = years.length ? (await q('SELECT * FROM terms WHERE school_id=$1 AND year = ANY($2::text[]) ORDER BY id', [sc.id, years])).map(termOut) : [];
    return out;
  },
};

// 2.9: what a report card shows, from the rows themselves: changes after printing show on the check page
async function marksHash(termId, studentId) {
  const m = await q('SELECT subject_id, value, abs, grade FROM marks WHERE term_id=$1 AND student_id=$2 ORDER BY subject_id', [termId, studentId]);
  const c = await q('SELECT subject_id, item, value, abs FROM cw_marks WHERE term_id=$1 AND student_id=$2 ORDER BY subject_id, item', [termId, studentId]);
  return H.sha(JSON.stringify([m.map(r => [r.subject_id, r.value == null ? null : +r.value, r.abs, r.grade]), c.map(r => [r.subject_id, r.item, r.value == null ? null : +r.value, r.abs])])).slice(0, 32);
}

/* 3.0: who was in which class in a term. A term from a past year keeps its classes (enrolments, written when the
   students move up); the current year's terms use the students' classes now, without those who left. */
async function studentsOf(sid, t, ids) {
  if (!ids.length) return [];
  const enr = t ? await q('SELECT student_id, class_id FROM enrolments WHERE term_id=$1', [t.id]) : [];
  if (enr.length) {
    const cm = new Map(enr.map(r => [r.student_id, r.class_id])), want = new Set(ids);
    return (await q('SELECT * FROM students WHERE school_id=$1 AND id = ANY($2::int[]) ORDER BY sort, name', [sid, enr.map(r => r.student_id)]))
      .map(s => Object.assign(s, { class_id: cm.get(s.id) })).filter(s => want.has(s.class_id)).sort((a, b) => a.class_id - b.class_id);
  }
  return q('SELECT * FROM students WHERE school_id=$1 AND class_id = ANY($2::int[]) AND NOT archived ORDER BY class_id, sort, name', [sid, ids]);
}
// 3.0: e-mail (the administrator's sign-in code), sent through Resend when RESEND_API_KEY is set
const mailReady = () => !!(global.__OOZ_MAIL__ || process.env.RESEND_API_KEY);
async function sendMail(to, subject, text) {
  if (global.__OOZ_MAIL__) { global.__OOZ_MAIL__.push({ to, subject, text }); return; }
  if (!process.env.RESEND_API_KEY) throw new Fail(503, 'mail_off');
  const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.MAIL_FROM || 'Ooz Marks <onboarding@resend.dev>', to: [to], subject, text }) });
  if (!r.ok) throw new Fail(502, 'mail_failed');
}
const six = () => String(require('crypto').randomInt(0, 1000000)).padStart(6, '0');
async function mailCode(user, purpose, email, schoolName) {
  const ticket = H.token(), c = six();
  await q('DELETE FROM login_codes WHERE user_id=$1 AND purpose=$2', [user.id, purpose]);
  await q(`DELETE FROM login_codes WHERE expires < now()`, []);
  await q(`INSERT INTO login_codes (ticket, user_id, code_hash, purpose, email, expires) VALUES ($1,$2,$3,$4,$5, now() + interval '10 minutes')`, [H.sha(ticket), user.id, H.sha(c), purpose, email]);
  await sendMail(email, 'Ooz Marks — ' + c, 'Ooz Marks\n' + (schoolName || '') + '\n\nرمز الدخول / Sign-in code: ' + c + '\n\nصالح لمدة 10 دقائق. Valid for 10 minutes.\nإذا لم تطلبه فتجاهل هذه الرسالة وغيّر كلمة المرور. If you did not ask for it, ignore this e-mail and change your password.');
  return ticket;
}
async function useCode(ticket, code, purpose) {
  const row = await one(`SELECT * FROM login_codes WHERE ticket=$1 AND purpose=$2 AND expires > now()`, [H.sha(String(ticket || '')), purpose]);
  if (!row) throw new Fail(400, 'code_expired');
  if (row.tries >= 5) { await q('DELETE FROM login_codes WHERE ticket=$1', [row.ticket]); throw new Fail(429, 'too_many'); }
  if (!H.same(H.sha(String(code || '').trim()), row.code_hash)) { await q('UPDATE login_codes SET tries=tries+1 WHERE ticket=$1', [row.ticket]); throw new Fail(400, 'code_wrong'); }
  await q('DELETE FROM login_codes WHERE ticket=$1', [row.ticket]);
  return row;
}
const maskMail = e => { const [a, d] = String(e).split('@'); return (a || '').slice(0, 2) + '•••@' + (d || ''); };
const needsCode = u => !!u.twofa && !!u.email && (u.role === 'admin' || scopeOf(u).principal);

// ---------- signed-in operations ----------
// roles: who may call; write: blocked when the trial is over and there is no licence.
const OPS = {
  me: { roles: ROLES, async run(ctx, b) {
    // the app keeps the logo and sends the version it has (logoV): the logo comes back only when it changed
    const lv = await one('SELECT md5(logo) AS v FROM schools WHERE id=$1', [ctx.school.id]), logoV = lv ? lv.v : '';
    const logo = b && b.logoV && b.logoV === logoV ? undefined : await logoOf(ctx.school.id);
    const terms = await q('SELECT * FROM terms WHERE school_id=$1 ORDER BY id', [ctx.school.id]);
    return { user: userOut(ctx.user), school: { code: ctx.school.code, name: ctx.school.name, status: status(ctx.school) }, settings: settingsOf(ctx.school),
      logo, logoV, terms: terms.map(termOut), term: termOut(await currentTerm(ctx.school.id)), mail: mailReady() };
  } },
  logout: { roles: ROLES, async run(ctx) { await q('DELETE FROM sessions WHERE token_hash=$1', [ctx.tokenHash]); return { ok: true }; } },
  changePassword: { roles: ROLES, async run(ctx, b) {
    if (!H.checkPassword(String(b.old || ''), ctx.user.pass_hash)) throw new Fail(400, 'old_password');
    if (String(b.password || '').length < 8) throw bad('password');
    await q('UPDATE users SET pass_hash=$1, must_change=false WHERE id=$2', [H.hashPassword(b.password), ctx.user.id]);
    await q('DELETE FROM sessions WHERE user_id=$1 AND token_hash<>$2', [ctx.user.id, ctx.tokenHash]);
    return { ok: true };
  } },
  /* Everything the caller's screens need for one term: everything for the system administrator, the principal and the
     printing account; an academic director's classes; and a teacher's own subjects and classes. */
  data: { roles: ROLES, async run(ctx, b) {
    // light: the app already has this term's marks (it keeps each one it saves), so they are not read again: they are most of the data
    const light = !!b.light;
    // since: only the marks changed after that moment (a minute earlier, so nothing saved meanwhile is missed); stamp: tell the app when this read began
    const since = light && b.since && !isNaN(Date.parse(b.since)) ? new Date(Date.parse(b.since) - 60000).toISOString() : null;
    const at = b.stamp || since ? (await one('SELECT now() AS at', [])).at : undefined;
    const t = b.termId ? await termOf(ctx, b.termId) : await currentTerm(ctx.school.id);
    const sid = ctx.school.id, role = ctx.user.role, me = ctx.user.id, all = seesAll(ctx.user) || role === 'print';
    let classes = await q('SELECT * FROM classes WHERE school_id=$1 ORDER BY sort, id', [sid]);
    let subjects = await q('SELECT * FROM subjects WHERE school_id=$1 ORDER BY sort, id', [sid]);
    const full = new Set(classes.filter(c => all || covers(ctx.user, c)).map(c => c.id));   // classes seen whole
    if (!all) {
      const mine = new Set(subjects.filter(s => s.teacher_id === me).map(s => s.class_id));
      classes.filter(c => c.class_teacher_id === me).forEach(c => mine.add(c.id));
      classes = classes.filter(c => full.has(c.id) || mine.has(c.id));
      subjects = subjects.filter(s => full.has(s.class_id) || (mine.has(s.class_id) && (s.teacher_id === me || classes.find(c => c.id === s.class_id && c.class_teacher_id === me))));
    }
    const ids = classes.map(c => c.id);
    const students = await studentsOf(sid, t, ids);
    const stIds = students.map(s => s.id), sbIds = subjects.map(s => s.id);
    const marks = t && stIds.length && (!light || since) ? await q('SELECT student_id, subject_id, value, abs, grade FROM marks WHERE term_id=$1 AND student_id = ANY($2::int[]) AND subject_id = ANY($3::int[])' + (since ? ' AND updated_at > $4' : ''), since ? [t.id, stIds, sbIds, since] : [t.id, stIds, sbIds]) : [];
    const cwIds = subjects.filter(s => cwOf(s)).map(s => s.id);
    const cwMarks = t && stIds.length && cwIds.length && (!light || since) ? await q('SELECT student_id, subject_id, item, value, abs FROM cw_marks WHERE term_id=$1 AND student_id = ANY($2::int[]) AND subject_id = ANY($3::int[])' + (since ? ' AND updated_at > $4' : ''), since ? [t.id, stIds, cwIds, since] : [t.id, stIds, cwIds]) : [];
    const ctClasses = new Set(classes.filter(c => c.class_teacher_id === me || full.has(c.id)).map(c => c.id));
    const cmIds = students.filter(s => ctClasses.has(s.class_id)).map(s => s.id);
    const comments = t && cmIds.length ? await q('SELECT student_id, text, returned_note FROM comments WHERE term_id=$1 AND student_id = ANY($2::int[])', [t.id, cmIds]) : [];
    // remarks (behaviour…): the class teacher's own classes (any section) for a teacher, everything for a principal
    const rmIds = cmIds;
    const remarks = t && rmIds.length ? await q('SELECT student_id, item, choice, note FROM remarks WHERE term_id=$1 AND student_id = ANY($2::int[])', [t.id, rmIds]) : [];
    const approvals = t && stIds.length ? await q('SELECT student_id, at FROM approvals WHERE term_id=$1 AND student_id = ANY($2::int[])', [t.id, stIds]) : [];
    const subs = t && sbIds.length ? await q('SELECT subject_id, state, note, by_user, at FROM submissions WHERE term_id=$1 AND subject_id = ANY($2::int[])', [t.id, sbIds]) : [];
    const crs = t && ids.length ? await q('SELECT class_id, state, note, by_user, at FROM class_reviews WHERE term_id=$1 AND class_id = ANY($2::int[])', [t.id, ids]) : [];
    const dirs = await directorsOf(sid);
    const users = seesAll(ctx.user) ? await q('SELECT id, username, name, role, active, must_change, scope, email, twofa FROM users WHERE school_id=$1 ORDER BY role, name', [sid])
      : await q('SELECT id, name, role, username, active, must_change FROM users WHERE school_id=$1 AND (id = ANY($2::int[]))', [sid, [...new Set([me, ...subjects.map(s => s.teacher_id), ...classes.map(c => c.class_teacher_id)].filter(Boolean))]]);
    const inFull = new Set(students.filter(x => full.has(x.class_id)).map(x => x.id));
    const printable = approvals.map(a => a.student_id).filter(id => inFull.has(id));   // what the principal approved, in the classes seen whole
    return {
      term: termOut(t), at, changedOnly: since ? true : undefined,
      classes: classes.map(c => ({ id: c.id, name: c.name, stage: c.stage, section: c.section || 'en', classTeacherId: c.class_teacher_id, sort: c.sort })),
      subjects: subjects.map(s => ({ id: s.id, classId: s.class_id, name: s.name, max: +s.max, min: +s.min, counted: s.counted, kind: s.kind || 'mark', teacherId: s.teacher_id, sort: s.sort, cw: s.cw && s.cw.items ? s.cw : { on: false } })),
      students: students.map(s => ({ id: s.id, classId: s.class_id, name: s.name, number: s.number, exempt: s.exempt || [], sort: s.sort, phone: all || scopeOf(ctx.user).director ? s.phone || '' : undefined })),
      marks: light && !since ? undefined : marks.map(m => ({ studentId: m.student_id, subjectId: m.subject_id, value: m.value == null ? null : +m.value, abs: m.abs, grade: m.grade || null })),
      comments: comments.map(c => ({ studentId: c.student_id, text: c.text, returned: c.returned_note })),
      cwMarks: light && !since ? undefined : cwMarks.map(m => ({ studentId: m.student_id, subjectId: m.subject_id, item: m.item, value: m.value == null ? null : +m.value, abs: m.abs })),
      remarks: remarks.map(r => ({ studentId: r.student_id, item: r.item, choice: r.choice, note: r.note })),
      approvals: approvals.map(a => a.student_id), printable,
      submissions: subs.map(s => ({ subjectId: s.subject_id, state: s.state, note: s.note, by: s.by_user, at: s.at })), classReviews: crs.map(r => ({ classId: r.class_id, state: r.state, note: r.note, by: r.by_user, at: r.at })),
      directed: classes.filter(c => hasDirector(dirs, c)).map(c => c.id),
      users: users.map(userOut),
    };
  } },

  // ----- admin: school, terms, classes, subjects, accounts, students -----
  saveSettings: { roles: ['admin'], sys: true, write: true, async run(ctx, b) {
    const s = cleanSettings(b.settings || {}, settingsOf(ctx.school));
    await q('UPDATE schools SET settings=$1::jsonb WHERE id=$2', [JSON.stringify(s), ctx.school.id]);
    await audit(ctx, 'settings', {});
    if (b.logo != null) {
      const logo = String(b.logo);
      if (logo && (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(logo) || logo.length > 700000)) throw bad('logo');
      await q('UPDATE schools SET logo=$1 WHERE id=$2', [logo, ctx.school.id]);
    }
    return { settings: s };
  } },
  saveTerm: { roles: ['admin'], sys: true, write: true, async run(ctx, b) {
    const name = str(b.name, 60).toUpperCase(), year = str(b.year, 30), ar = str(b.titleAr, 120);
    if (!name || !year) throw bad('required');
    if (b.id) { await termOf(ctx, b.id); await q('UPDATE terms SET name=$1, year=$2, locked=$3, title_ar=$4 WHERE id=$5', [name, year, !!b.locked, ar, int(b.id)]); return { id: int(b.id) }; }
    const r = await one('INSERT INTO terms (school_id, name, year, title_ar) VALUES ($1,$2,$3,$4) RETURNING id', [ctx.school.id, name, year, ar]);
    return { id: r.id };
  } },
  setCurrentTerm: { roles: ['admin'], sys: true, write: true, async run(ctx, b) {
    const t = await termOf(ctx, b.id);
    await q('UPDATE terms SET is_current = (id=$1) WHERE school_id=$2', [t.id, ctx.school.id]);
    return { ok: true };
  } },
  saveClass: { roles: ['admin'], sys: true, write: true, async run(ctx, b) {
    const name = str(b.name, 40), stage = STAGES.includes(b.stage) ? b.stage : null, section = SECTIONS.includes(b.section) ? b.section : 'en';
    if (!name || !stage) throw bad('required');
    const ct = b.classTeacherId ? await one(`SELECT id FROM users WHERE id=$1 AND school_id=$2 AND role IN ('teacher','admin')`, [int(b.classTeacherId), ctx.school.id]) : null;
    if (b.id) {
      const r = await one('UPDATE classes SET name=$1, stage=$2, class_teacher_id=$3, sort=$4, section=$7 WHERE id=$5 AND school_id=$6 RETURNING id', [name, stage, ct && ct.id, int(b.sort), int(b.id), ctx.school.id, section]);
      if (!r) throw new Fail(404, 'class'); return { id: r.id };
    }
    const r = await one('INSERT INTO classes (school_id, name, stage, class_teacher_id, sort, section) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id', [ctx.school.id, name, stage, ct && ct.id, int(b.sort), section]);
    return { id: r.id };
  } },
  deleteClass: { roles: ['admin'], sys: true, write: true, async run(ctx, b) {
    await q('DELETE FROM classes WHERE id=$1 AND school_id=$2', [int(b.id), ctx.school.id]); await audit(ctx, 'deleteClass', { id: int(b.id) }); return { ok: true };
  } },
  saveSubject: { roles: ['admin'], sys: true, write: true, async run(ctx, b) {
    const cls = await one('SELECT id FROM classes WHERE id=$1 AND school_id=$2', [int(b.classId), ctx.school.id]);
    if (!cls) throw new Fail(404, 'class');
    const kind = KINDS.includes(b.kind) ? b.kind : 'mark', name = str(b.name, 60);
    let max = num(b.max), min = num(b.min);
    if (kind === 'grade') { max = 1; min = 0; }   // graded by a word: no mark, not in the total
    if (!name || !(max > 0) || !(min >= 0) || min > max) throw bad('subject');
    const t = b.teacherId ? await one(`SELECT id FROM users WHERE id=$1 AND school_id=$2 AND role IN ('teacher','admin')`, [int(b.teacherId), ctx.school.id]) : null;
    // an older app that knows nothing of coursework leaves it as it was
    const old = b.id && b.cw === undefined ? await one('SELECT cw FROM subjects WHERE id=$1 AND school_id=$2', [int(b.id), ctx.school.id]) : null;
    const cw = kind === 'grade' ? { on: false } : old ? (old.cw || { on: false }) : cleanCw(b.cw, max);
    if (old && cwOf(old) && old.cw.weight >= max) throw bad('cw_weight');
    const v = [name, max, min, b.counted !== false, t && t.id, int(b.sort), kind, JSON.stringify(cw)];
    let id;
    if (b.id) {
      const r = await one('UPDATE subjects SET name=$1, max=$2, min=$3, counted=$4, teacher_id=$5, sort=$6, kind=$7, cw=$8::jsonb WHERE id=$9 AND school_id=$10 RETURNING id', [...v, int(b.id), ctx.school.id]);
      if (!r) throw new Fail(404, 'subject'); id = r.id;
    } else id = (await one('INSERT INTO subjects (name, max, min, counted, teacher_id, sort, kind, cw, school_id, class_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10) RETURNING id', [...v, ctx.school.id, cls.id])).id;
    // the same coursework for this subject in every other class (where the final exam still has marks left)
    let others = 0;
    if (b.cwAll) { const r = await q(`UPDATE subjects SET cw=$1::jsonb WHERE school_id=$2 AND id<>$3 AND lower(name)=lower($4) AND kind='mark' AND max > $5 RETURNING id`, [JSON.stringify(cw), ctx.school.id, id, name, cw.on ? cw.weight : 0]); others = r.length; }
    return { id, others };
  } },
  deleteSubject: { roles: ['admin'], sys: true, write: true, async run(ctx, b) {
    await q('DELETE FROM subjects WHERE id=$1 AND school_id=$2', [int(b.id), ctx.school.id]); await audit(ctx, 'deleteSubject', { id: int(b.id) }); return { ok: true };
  } },
  copySubjects: { roles: ['admin'], sys: true, write: true, async run(ctx, b) {
    const from = await one('SELECT id FROM classes WHERE id=$1 AND school_id=$2', [int(b.fromId), ctx.school.id]), to = await one('SELECT id FROM classes WHERE id=$1 AND school_id=$2', [int(b.toId), ctx.school.id]);
    if (!from || !to || from.id === to.id) throw new Fail(404, 'class');
    const have = new Set((await q('SELECT lower(name) AS n FROM subjects WHERE class_id=$1', [to.id])).map(r => r.n));
    const src = await q('SELECT * FROM subjects WHERE class_id=$1 ORDER BY sort, id', [from.id]);
    let n = 0;
    for (const s of src) if (!have.has(s.name.toLowerCase())) { await q('INSERT INTO subjects (school_id, class_id, name, max, min, counted, sort, kind, cw) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb)', [ctx.school.id, to.id, s.name, s.max, s.min, s.counted, s.sort, s.kind || 'mark', JSON.stringify(s.cw || { on: false })]); n++; }
    return { added: n };
  } },
  saveUser: { roles: ['admin'], sys: true, write: true, async run(ctx, b) {
    const name = str(b.name, 80), username = str(b.username, 40).toLowerCase(), role = ROLES.includes(b.role) ? b.role : null;
    if (!name || !role) throw bad('required');
    if (!/^[a-z0-9._-]{3,40}$/.test(username)) throw bad('username');
    try {
      if (b.id) {
        const id = int(b.id);
        const scope = normScope(role, b.scope);
        if (id === ctx.user.id && (role !== 'admin' || b.active === false)) throw bad('self');
        const r = await one('UPDATE users SET name=$1, username=$2, role=$3, active=$4, scope=$7::jsonb WHERE id=$5 AND school_id=$6 RETURNING *', [name, username, role, b.active !== false, id, ctx.school.id, JSON.stringify(scope)]);
        if (!r) throw new Fail(404, 'user');
        if (b.active === false) await q('DELETE FROM sessions WHERE user_id=$1', [id]);
        return { user: userOut(r) };
      }
      const pw = H.code(8);
      const r = await one('INSERT INTO users (school_id, username, name, role, pass_hash, must_change, scope) VALUES ($1,$2,$3,$4,$5,true,$6::jsonb) RETURNING *', [ctx.school.id, username, name, role, H.hashPassword(pw), JSON.stringify(normScope(role, b.scope))]);
      return { user: userOut(r), password: pw };
    } catch (e) { if (/duplicate|unique/i.test(e.message)) throw new Fail(409, 'username_taken'); throw e; }
  } },
  resetPassword: { roles: ['admin'], sys: true, write: true, async run(ctx, b) {
    const pw = H.code(8);
    const r = await one('UPDATE users SET pass_hash=$1, must_change=true WHERE id=$2 AND school_id=$3 RETURNING id', [H.hashPassword(pw), int(b.id), ctx.school.id]);
    if (!r) throw new Fail(404, 'user');
    await q('DELETE FROM sessions WHERE user_id=$1', [r.id]);
    return { password: pw };
  } },
  saveStudent: { roles: ['admin'], sys: true, write: true, async run(ctx, b) {
    const cls = await one('SELECT id FROM classes WHERE id=$1 AND school_id=$2', [int(b.classId), ctx.school.id]);
    if (!cls) throw new Fail(404, 'class');
    const name = str(b.name, 120); if (!name) throw bad('required');
    const exempt = (Array.isArray(b.exempt) ? b.exempt : []).map(int).filter(Boolean);
    if (b.id) {
      const r = await one('UPDATE students SET name=$1, number=$2, exempt=$3::jsonb, class_id=$4, sort=$5, phone=COALESCE($8, phone) WHERE id=$6 AND school_id=$7 RETURNING id', [name, str(b.number, 30), JSON.stringify(exempt), cls.id, int(b.sort), int(b.id), ctx.school.id, b.phone == null ? null : phoneOf(b.phone)]);
      if (!r) throw new Fail(404, 'student'); return { id: r.id };
    }
    const r = await one('INSERT INTO students (school_id, class_id, name, number, exempt, sort, phone) VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7) RETURNING id', [ctx.school.id, cls.id, name, str(b.number, 30), JSON.stringify(exempt), int(b.sort), phoneOf(b.phone)]);
    return { id: r.id };
  } },
  deleteStudent: { roles: ['admin'], sys: true, write: true, async run(ctx, b) {
    await q('DELETE FROM students WHERE id=$1 AND school_id=$2', [int(b.id), ctx.school.id]); await audit(ctx, 'deleteStudent', { id: int(b.id) }); return { ok: true };
  } },
  // Delete every student of one class, or of the whole school (their marks, comments and approvals go with them).
  deleteStudents: { roles: ['admin'], sys: true, write: true, async run(ctx, b) {
    if (b.all === true) {
      const r = await q('DELETE FROM students WHERE school_id=$1 RETURNING id', [ctx.school.id]);
      await audit(ctx, 'deleteStudents', { all: true, count: r.length }); return { deleted: r.length };
    }
    const cls = await one('SELECT id, name FROM classes WHERE id=$1 AND school_id=$2', [int(b.classId), ctx.school.id]);
    if (!cls) throw new Fail(404, 'class');
    const r = await q('DELETE FROM students WHERE school_id=$1 AND class_id=$2 RETURNING id', [ctx.school.id, cls.id]);
    await audit(ctx, 'deleteStudents', { classId: cls.id, cls: cls.name, count: r.length }); return { deleted: r.length };
  } },
  // Rows already checked on the device; checked again here. Nothing is written if any row is wrong.
  importStudents: { roles: ['admin'], sys: true, write: true, async run(ctx, b) {
    const rows = Array.isArray(b.rows) ? b.rows.slice(0, 3000) : [];
    const classes = await q('SELECT id, name FROM classes WHERE school_id=$1', [ctx.school.id]);
    const subjects = await q('SELECT id, class_id, name FROM subjects WHERE school_id=$1', [ctx.school.id]);
    const byName = new Map(classes.map(c => [c.name.trim().toLowerCase(), c.id]));
    const errors = [], ready = [];
    rows.forEach((r, i) => {
      const name = str(r.name, 120), cid = byName.get(str(r.className, 40).toLowerCase());
      if (!name) return errors.push({ row: r.row || i + 2, code: 'name' });
      if (!cid) return errors.push({ row: r.row || i + 2, code: 'class', value: str(r.className, 40) });
      const ex = [];
      for (const sn of (Array.isArray(r.exempt) ? r.exempt : [])) {
        const s = subjects.find(x => x.class_id === cid && x.name.toLowerCase() === str(sn, 60).toLowerCase());
        if (!s) return errors.push({ row: r.row || i + 2, code: 'subject', value: str(sn, 60) });
        ex.push(s.id);
      }
      ready.push([cid, name, str(r.number, 30), JSON.stringify(ex), phoneOf(r.phone)]);
    });
    if (errors.length) return { added: 0, errors };
    for (const [cid, name, number, ex, ph] of ready) await q('INSERT INTO students (school_id, class_id, name, number, exempt, phone) VALUES ($1,$2,$3,$4,$5::jsonb,$6)', [ctx.school.id, cid, name, number, ex, ph]);
    await audit(ctx, 'importStudents', { added: ready.length });
    return { added: ready.length, errors: [] };
  } },

  // ----- Ooz School Suite: the .oozschool file shared with Ooz Timetable Studio and Ooz School Manager (2.6) -----
  // The device builds and reads the file; the server hands over the school's rows and applies a reviewed list of changes.
  suiteExport: { roles: ['admin'], sys: true, async run(ctx, b) {
    const sid = ctx.school.id, st = settingsOf(ctx.school), t = await currentTerm(sid);
    const classes = await q('SELECT id, name, stage, section, uid, sort FROM classes WHERE school_id=$1 ORDER BY sort, id', [sid]);
    const subjects = await q('SELECT id, class_id, name, max, kind, teacher_id, uid, sort FROM subjects WHERE school_id=$1 ORDER BY sort, id', [sid]);
    const used = new Set(subjects.map(s => s.teacher_id).filter(Boolean));
    const users = (await q('SELECT id, name, role, uid, active FROM users WHERE school_id=$1 ORDER BY name', [sid])).filter(u => u.role === 'teacher' || used.has(u.id));
    const students = await q('SELECT id, class_id, name, number, uid FROM students WHERE school_id=$1 ORDER BY class_id, sort, name', [sid]);
    let terms = [], marks = [];
    if (b.results) {
      terms = await q('SELECT id, name, title_ar, year FROM terms WHERE school_id=$1 ORDER BY id', [sid]);
      marks = await q('SELECT m.term_id, m.student_id, m.subject_id, m.value, m.abs, m.grade FROM marks m JOIN students s ON s.id=m.student_id WHERE s.school_id=$1', [sid]);
    }
    return {
      school: { name: st.schoolName || ctx.school.name, logo: await logoOf(sid), year: t ? t.year : '' },
      classes: classes.map(c => ({ id: c.id, name: c.name, stage: c.stage, section: c.section || 'en', uid: c.uid })),
      subjects: subjects.map(s => ({ id: s.id, classId: s.class_id, name: s.name, max: +s.max, kind: s.kind || 'mark', teacherId: s.teacher_id, uid: s.uid })),
      teachers: users.map(u => ({ id: u.id, name: u.name, uid: u.uid, active: u.active })),
      students: students.map(s => ({ id: s.id, classId: s.class_id, name: s.name, number: s.number, uid: s.uid })),
      terms: terms.map(x => ({ id: x.id, name: x.name, titleAr: x.title_ar, year: x.year })),
      marks: marks.map(m => ({ termId: m.term_id, studentId: m.student_id, subjectId: m.subject_id, value: m.value == null ? null : +m.value, abs: m.abs, grade: m.grade || null })),
    };
  } },
  suiteImport: { roles: ['admin'], sys: true, write: true, async run(ctx, b) {
    const sid = ctx.school.id, arr = (v, n) => (Array.isArray(v) ? v.slice(0, n) : []), uid = v => str(v, 120);
    const undo = { classes: [], subjects: [], users: [], students: [], prev: { classes: [], subjects: [], users: [], students: [] } }, out = { added: 0, updated: 0, accounts: [], defaultMax: 0 };
    const C = b.classes || {}, T = b.teachers || {}, S = b.subjects || {}, P = b.students || {};
    const own = async (table, ids) => { ids = [...new Set(ids.map(int).filter(Boolean))]; if (!ids.length) return new Map(); const r = await q(`SELECT * FROM ${table} WHERE school_id=$1 AND id = ANY($2::int[])`, [sid, ids]); return new Map(r.map(x => [x.id, x])); };
    // classes
    const classRef = new Map(), have = await own('classes', arr(C.update, 2000).map(x => x.id));
    for (const x of arr(C.add, 500)) {
      const name = str(x.name, 40), stage = STAGES.includes(x.stage) ? x.stage : 'primary', section = SECTIONS.includes(x.section) ? x.section : 'en';
      if (!name) continue;
      const r = await one('INSERT INTO classes (school_id, name, stage, section, uid, sort) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id', [sid, name, stage, section, uid(x.uid), int(x.sort)]);
      classRef.set(String(x.ref), r.id); undo.classes.push(r.id); out.added++;
    }
    for (const x of arr(C.update, 2000)) {
      const old = have.get(int(x.id)); if (!old) continue;
      const name = x.name ? str(x.name, 40) : old.name, id2 = x.uid && !old.uid ? uid(x.uid) : old.uid;
      if (name === old.name && id2 === old.uid) continue;
      undo.prev.classes.push({ id: old.id, name: old.name, uid: old.uid });
      await q('UPDATE classes SET name=$1, uid=$2 WHERE id=$3 AND school_id=$4', [name, id2, old.id, sid]); if (name !== old.name) out.updated++;
    }
    const cls = async ref => { if (ref == null || ref === '') return 0; if (classRef.has(String(ref))) return classRef.get(String(ref)); const r = await one('SELECT id FROM classes WHERE id=$1 AND school_id=$2', [int(ref), sid]); return r ? r.id : 0; };
    // teachers: an account each, with a temporary password to hand over
    const teacherRef = new Map(), taken = new Set((await q('SELECT username FROM users WHERE school_id=$1', [sid])).map(r => r.username));
    let seq = 101; const username = en => { let base = str(en, 40).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '').slice(0, 30);
      if (base.length >= 3 && !taken.has(base)) { taken.add(base); return base; }
      if (base.length >= 3) for (let i = 2; i < 100; i++) if (!taken.has(base + i)) { taken.add(base + i); return base + i; }
      while (taken.has('t' + seq)) seq++; taken.add('t' + seq); return 't' + seq; };
    for (const x of arr(T.add, 1000)) {
      const name = str(x.name, 80); if (!name) continue;
      const pw = H.code(8), un = username(x.nameEn);
      const r = await one(`INSERT INTO users (school_id, username, name, role, pass_hash, must_change, uid) VALUES ($1,$2,$3,'teacher',$4,true,$5) RETURNING id`, [sid, un, name, H.hashPassword(pw), uid(x.uid)]);
      teacherRef.set(String(x.ref), r.id); undo.users.push(r.id); out.added++; out.accounts.push({ name, username: un, password: pw });
    }
    const haveU = await own('users', arr(T.update, 2000).map(x => x.id));
    for (const x of arr(T.update, 2000)) {
      const old = haveU.get(int(x.id)); if (!old) continue;
      const name = x.name ? str(x.name, 80) : old.name, id2 = x.uid && !old.uid ? uid(x.uid) : old.uid;
      if (name === old.name && id2 === old.uid) continue;
      undo.prev.users.push({ id: old.id, name: old.name, uid: old.uid });
      await q('UPDATE users SET name=$1, uid=$2 WHERE id=$3 AND school_id=$4', [name, id2, old.id, sid]); if (name !== old.name) out.updated++;
    }
    const tea = async ref => { if (ref == null || ref === '') return null; if (teacherRef.has(String(ref))) return teacherRef.get(String(ref)); const r = await one(`SELECT id FROM users WHERE id=$1 AND school_id=$2 AND role IN ('teacher','admin')`, [int(ref), sid]); return r ? r.id : null; };
    // subjects: one row per class; a new row starts at 100 (pass 50) until the principal sets its full mark
    for (const x of arr(S.add, 5000)) {
      const c = await cls(x.classRef), name = str(x.name, 60); if (!c || !name) continue;
      const dup = await one('SELECT id FROM subjects WHERE class_id=$1 AND lower(name)=lower($2)', [c, name]); if (dup) continue;
      const max = num(x.max) > 0 ? num(x.max) : 100, min = num(x.max) > 0 ? Math.round(num(x.max) / 2 * 100) / 100 : 50;
      const r = await one(`INSERT INTO subjects (school_id, class_id, name, max, min, teacher_id, uid, kind, sort) VALUES ($1,$2,$3,$4,$5,$6,$7,'mark',$8) RETURNING id`, [sid, c, name, max, min, await tea(x.teacherRef), uid(x.uid), int(x.sort)]);
      undo.subjects.push(r.id); out.added++; if (!(num(x.max) > 0)) out.defaultMax++;
    }
    const haveS = await own('subjects', arr(S.update, 5000).map(x => x.id));
    for (const x of arr(S.update, 5000)) {
      const old = haveS.get(int(x.id)); if (!old) continue;
      const name = x.name ? str(x.name, 60) : old.name, id2 = x.uid && !old.uid ? uid(x.uid) : old.uid, t = old.teacher_id || (x.teacherRef != null ? await tea(x.teacherRef) : null);
      if (name === old.name && id2 === old.uid && t === old.teacher_id) continue;
      undo.prev.subjects.push({ id: old.id, name: old.name, uid: old.uid, teacher_id: old.teacher_id });
      await q('UPDATE subjects SET name=$1, uid=$2, teacher_id=$3 WHERE id=$4 AND school_id=$5', [name, id2, t, old.id, sid]); if (name !== old.name || t !== old.teacher_id) out.updated++;
    }
    // students, in one statement for the new ones
    const add = { c: [], n: [], no: [], u: [] };
    for (const x of arr(P.add, 20000)) { const c = await cls(x.classRef), name = str(x.name, 120); if (!c || !name) continue; add.c.push(c); add.n.push(name); add.no.push(str(x.number, 30)); add.u.push(uid(x.uid)); }
    if (add.c.length) { const r = await q('INSERT INTO students (school_id, class_id, name, number, uid) SELECT $1, * FROM unnest($2::int[], $3::text[], $4::text[], $5::text[]) RETURNING id', [sid, add.c, add.n, add.no, add.u]); r.forEach(x => undo.students.push(x.id)); out.added += r.length; }
    const haveP = await own('students', arr(P.update, 20000).map(x => x.id)), upd = { id: [], c: [], n: [], no: [], u: [] };
    for (const x of arr(P.update, 20000)) {
      const old = haveP.get(int(x.id)); if (!old) continue;
      const c = x.classRef != null && x.classRef !== '' ? (await cls(x.classRef)) || old.class_id : old.class_id, name = x.name ? str(x.name, 120) : old.name, no = x.number ? str(x.number, 30) : old.number, id2 = x.uid && !old.uid ? uid(x.uid) : old.uid;
      if (c === old.class_id && name === old.name && no === old.number && id2 === old.uid) continue;
      undo.prev.students.push({ id: old.id, class_id: old.class_id, name: old.name, number: old.number, uid: old.uid });
      upd.id.push(old.id); upd.c.push(c); upd.n.push(name); upd.no.push(no); upd.u.push(id2); if (c !== old.class_id || name !== old.name || no !== old.number) out.updated++;
    }
    if (upd.id.length) await q('UPDATE students s SET class_id=x.c, name=x.n, number=x.no, uid=x.u FROM unnest($1::int[], $2::int[], $3::text[], $4::text[], $5::text[]) AS x(id, c, n, no, u) WHERE s.id=x.id AND s.school_id=$6', [upd.id, upd.c, upd.n, upd.no, upd.u, sid]);
    const r = await one('INSERT INTO suite_imports (school_id, user_id, undo) VALUES ($1,$2,$3::jsonb) RETURNING id', [sid, ctx.user.id, JSON.stringify(undo)]);
    await audit(ctx, 'suiteImport', { id: r.id, added: out.added, updated: out.updated, from: str(b.from, 60) });
    return Object.assign(out, { importId: r.id });
  } },
  // Undo puts back what the import changed and removes what it added, unless marks were entered on it since.
  suiteUndo: { roles: ['admin'], sys: true, write: true, async run(ctx, b) {
    const sid = ctx.school.id, row = await one('SELECT * FROM suite_imports WHERE id=$1 AND school_id=$2 AND NOT undone', [int(b.id), sid]);
    if (!row) throw new Fail(404, 'import');
    const u = row.undo || {}, ids = k => (Array.isArray(u[k]) ? u[k].map(int) : []), prev = k => (u.prev && Array.isArray(u.prev[k]) ? u.prev[k] : []);
    const used = await one('SELECT count(*)::int AS n FROM marks WHERE student_id = ANY($1::int[]) OR subject_id = ANY($2::int[])', [ids('students'), ids('subjects')]);
    if (used && used.n) throw new Fail(409, 'marks_entered');
    for (const p of prev('students')) await q('UPDATE students SET class_id=$1, name=$2, number=$3, uid=$4 WHERE id=$5 AND school_id=$6', [int(p.class_id), p.name, p.number || '', p.uid || '', int(p.id), sid]);
    for (const p of prev('subjects')) await q('UPDATE subjects SET name=$1, uid=$2, teacher_id=$3 WHERE id=$4 AND school_id=$5', [p.name, p.uid || '', p.teacher_id || null, int(p.id), sid]);
    for (const p of prev('users')) await q('UPDATE users SET name=$1, uid=$2 WHERE id=$3 AND school_id=$4', [p.name, p.uid || '', int(p.id), sid]);
    for (const p of prev('classes')) await q('UPDATE classes SET name=$1, uid=$2 WHERE id=$3 AND school_id=$4', [p.name, p.uid || '', int(p.id), sid]);
    if (ids('students').length) await q('DELETE FROM students WHERE school_id=$1 AND id = ANY($2::int[])', [sid, ids('students')]);
    if (ids('subjects').length) await q('DELETE FROM subjects WHERE school_id=$1 AND id = ANY($2::int[])', [sid, ids('subjects')]);
    if (ids('classes').length) await q('DELETE FROM classes WHERE school_id=$1 AND id = ANY($2::int[]) AND NOT EXISTS (SELECT 1 FROM students s WHERE s.class_id=classes.id)', [sid, ids('classes')]);
    if (ids('users').length) await q(`DELETE FROM users WHERE school_id=$1 AND id = ANY($2::int[]) AND role='teacher' AND id<>$3`, [sid, ids('users'), ctx.user.id]);
    await q('UPDATE suite_imports SET undone=true WHERE id=$1', [row.id]); await audit(ctx, 'suiteUndo', { id: row.id });
    return { ok: true };
  } },

  // ----- marks: the teacher writes and sends; the academic director corrects, returns or approves on; the principal
  // corrects or returns to the director, and approves the students (their certificates print after that) -----
  saveMarks: { roles: ['teacher', 'admin'], write: true, async run(ctx, b) {
    const t = await termOf(ctx, b.termId);
    const sub = await one('SELECT * FROM subjects WHERE id=$1 AND school_id=$2', [int(b.subjectId), ctx.school.id]);
    if (!sub) throw new Fail(404, 'subject');
    const c = await classOf(ctx, sub.class_id), w = writer(ctx, await unitOf('subject', t.id, sub.id), c, sub.teacher_id);
    if (!w) throw sub.teacher_id === ctx.user.id ? new Fail(409, 'submitted') : new Fail(403, 'not_yours');
    if (w === 'own' && t.locked) throw new Fail(409, 'term_locked');
    const priv = w === 'review', chief = priv && scopeOf(ctx.user).principal;
    const studs = new Map((await q('SELECT id, exempt FROM students WHERE class_id=$1', [sub.class_id])).map(s => [s.id, s]));
    const approved = new Set((await q('SELECT student_id FROM approvals WHERE term_id=$1', [t.id])).map(r => r.student_id));
    const entries = (Array.isArray(b.entries) ? b.entries : []).slice(0, 500);
    const examMax = cwOf(sub) ? +sub.max - sub.cw.weight : +sub.max;   // with coursework, the mark entered here is the final exam's
    const old = new Map((await q('SELECT student_id, value, abs, grade FROM marks WHERE term_id=$1 AND subject_id=$2', [t.id, sub.id])).map(r => [r.student_id, r]));
    let n = 0;
    for (const e of entries) {
      const st = studs.get(int(e.studentId)); if (!st) throw bad('student');
      if ((st.exempt || []).includes(sub.id)) continue;
      if (approved.has(st.id) && !chief) throw new Fail(409, 'approved');
      const abs = !!e.abs, word = sub.kind === 'grade';
      const v = abs || word ? null : num(e.value), g = abs || !word ? null : (str(e.grade, 30) || null);
      if (Number.isNaN(v) || (v != null && (v < 0 || v > examMax))) throw new Fail(400, 'range', String(e.value));
      const before = old.get(st.id) || null;
      await q(`INSERT INTO marks (term_id, student_id, subject_id, value, abs, grade, updated_by, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,now())
        ON CONFLICT (term_id, student_id, subject_id) DO UPDATE SET value=EXCLUDED.value, abs=EXCLUDED.abs, grade=EXCLUDED.grade, updated_by=EXCLUDED.updated_by, updated_at=now()`, [t.id, st.id, sub.id, v, abs, g, ctx.user.id]);
      const was = before ? (before.abs ? 'Abs' : before.grade || (before.value == null ? null : +before.value)) : null;
      const now = abs ? 'Abs' : word ? g : v;   // 2.9: every change is kept, by whoever made it
      if (String(was) !== String(now)) await audit(ctx, 'mark', { term: t.id, student: st.id, subject: sub.id, from: was, to: now, by: priv ? 'review' : 'own' });
      n++;
    }
    return { saved: n };
  } },
  // coursework tests (version 2.7): the same rules as the final exam's marks
  saveCw: { roles: ['teacher', 'admin'], write: true, async run(ctx, b) {
    const t = await termOf(ctx, b.termId);
    const sub = await one('SELECT * FROM subjects WHERE id=$1 AND school_id=$2', [int(b.subjectId), ctx.school.id]);
    if (!sub) throw new Fail(404, 'subject');
    const cw = cwOf(sub); if (!cw) throw bad('cw_off');
    const c = await classOf(ctx, sub.class_id), w = writer(ctx, await unitOf('subject', t.id, sub.id), c, sub.teacher_id);
    if (!w) throw sub.teacher_id === ctx.user.id ? new Fail(409, 'submitted') : new Fail(403, 'not_yours');
    if (w === 'own' && t.locked) throw new Fail(409, 'term_locked');
    const priv = w === 'review', chief = priv && scopeOf(ctx.user).principal;
    const items = new Map(cw.items.map(i => [i.id, i]));
    const studs = new Map((await q('SELECT id, exempt FROM students WHERE class_id=$1', [sub.class_id])).map(s => [s.id, s]));
    const approved = new Set((await q('SELECT student_id FROM approvals WHERE term_id=$1', [t.id])).map(r => r.student_id));
    const old = new Map((await q('SELECT student_id, item, value, abs FROM cw_marks WHERE term_id=$1 AND subject_id=$2', [t.id, sub.id])).map(r => [r.student_id + ':' + r.item, r]));
    let n = 0;
    for (const e of (Array.isArray(b.entries) ? b.entries : []).slice(0, 4000)) {
      const st = studs.get(int(e.studentId)); if (!st) throw bad('student');
      const it = items.get(String(e.item || '')); if (!it) throw bad('cw_item');
      if ((st.exempt || []).includes(sub.id)) continue;
      if (approved.has(st.id) && !chief) throw new Fail(409, 'approved');
      const abs = !!e.abs, v = abs ? null : num(e.value);
      if (Number.isNaN(v) || (v != null && (v < 0 || v > +it.max))) throw new Fail(400, 'range', String(e.value));
      const before = old.get(st.id + ':' + it.id) || null;
      await q(`INSERT INTO cw_marks (term_id, student_id, subject_id, item, value, abs, updated_by, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,now())
        ON CONFLICT (term_id, student_id, subject_id, item) DO UPDATE SET value=EXCLUDED.value, abs=EXCLUDED.abs, updated_by=EXCLUDED.updated_by, updated_at=now()`, [t.id, st.id, sub.id, it.id, v, abs, ctx.user.id]);
      const was = before ? (before.abs ? 'Abs' : before.value == null ? null : +before.value) : null, now = abs ? 'Abs' : v;
      if (String(was) !== String(now)) await audit(ctx, 'mark', { term: t.id, student: st.id, subject: sub.id, item: it.name, from: was, to: now, by: priv ? 'review' : 'own' });
      n++;
    }
    return { saved: n };
  } },
  submitMarks: { roles: ['teacher', 'admin'], write: true, async run(ctx, b) {
    const t = await termOf(ctx, b.termId);
    const sub = await one('SELECT * FROM subjects WHERE id=$1 AND school_id=$2', [int(b.subjectId), ctx.school.id]);
    if (!sub || sub.teacher_id !== ctx.user.id) throw new Fail(403, 'not_yours');
    if (!open(await unitOf('subject', t.id, sub.id))) throw new Fail(409, 'submitted');
    const missing = await one(`SELECT count(*)::int AS n FROM students s WHERE s.class_id=$1 AND NOT (s.exempt @> to_jsonb($2::int))
      AND NOT EXISTS (SELECT 1 FROM marks m WHERE m.term_id=$3 AND m.student_id=s.id AND m.subject_id=$2 AND (m.abs OR m.value IS NOT NULL OR m.grade IS NOT NULL))`, [sub.class_id, sub.id, t.id]);
    if (missing.n) throw new Fail(409, 'missing', String(missing.n));
    const cw = cwOf(sub);
    if (cw) {
      const studs = (await q('SELECT id, exempt FROM students WHERE class_id=$1', [sub.class_id])).filter(s => !(s.exempt || []).includes(sub.id));
      const have = new Set((await q('SELECT student_id, item FROM cw_marks WHERE term_id=$1 AND subject_id=$2 AND (abs OR value IS NOT NULL)', [t.id, sub.id])).map(r => r.student_id + ':' + r.item));
      const short = studs.filter(s => cw.items.some(it => !have.has(s.id + ':' + it.id))).length;
      if (short) throw new Fail(409, 'missing', String(short));
    }
    const state = hasDirector(await directorsOf(ctx.school.id), await classOf(ctx, sub.class_id)) ? 'director' : 'principal';
    await q(`INSERT INTO submissions (term_id, subject_id, by_user, state, note) VALUES ($1,$2,$3,$4,'') ON CONFLICT (term_id, subject_id) DO UPDATE SET state=EXCLUDED.state, note='', by_user=EXCLUDED.by_user, at=now()`, [t.id, sub.id, ctx.user.id, state]);
    await audit(ctx, 'submit', { term: t.id, kind: 'subject', id: sub.id, to: state });
    return { state };
  } },
  // the class teacher sends the class's comments and remarks the same way
  submitClass: { roles: ['teacher', 'admin'], write: true, async run(ctx, b) {
    const t = await termOf(ctx, b.termId), c = await classOf(ctx, b.classId);
    if (c.class_teacher_id !== ctx.user.id) throw new Fail(403, 'not_yours');
    if (!open(await unitOf('class', t.id, c.id))) throw new Fail(409, 'submitted');
    if (c.section !== 'ar' || settingsOf(ctx.school).arComments === 'required') {
      const m = await one(`SELECT count(*)::int AS n FROM students s WHERE s.class_id=$1 AND NOT EXISTS (SELECT 1 FROM comments x WHERE x.term_id=$2 AND x.student_id=s.id AND btrim(x.text) <> '')`, [c.id, t.id]);
      if (m.n) throw new Fail(409, 'missing', String(m.n));
    }
    const state = hasDirector(await directorsOf(ctx.school.id), c) ? 'director' : 'principal';
    await q(`INSERT INTO class_reviews (term_id, class_id, state, note, by_user) VALUES ($1,$2,$3,'',$4) ON CONFLICT (term_id, class_id) DO UPDATE SET state=EXCLUDED.state, note='', by_user=EXCLUDED.by_user, at=now()`, [t.id, c.id, state, ctx.user.id]);
    await audit(ctx, 'submit', { term: t.id, kind: 'class', id: c.id, to: state });
    return { state };
  } },
  /* the one who holds a unit: approve it on (director → principal) or return it with a note (director → teacher;
     principal → director, or the teacher when the class has no director) */
  review: { roles: ['teacher', 'admin'], write: true, async run(ctx, b) {
    const t = await termOf(ctx, b.termId), kind = b.kind === 'class' ? 'class' : 'subject';
    let c, id;
    if (kind === 'subject') { const sub = await one('SELECT id, class_id FROM subjects WHERE id=$1 AND school_id=$2', [int(b.id), ctx.school.id]); if (!sub) throw new Fail(404, 'subject'); c = await classOf(ctx, sub.class_id); id = sub.id; }
    else { c = await classOf(ctx, b.id); id = c.id; }
    const row = await unitOf(kind, t.id, id);
    if (open(row)) throw new Fail(409, 'not_sent');
    if (!holds(ctx.user, row.state, c)) throw new Fail(403, 'scope');
    const note = str(b.note, 400); let to;
    if (b.action === 'approve') { if (row.state !== 'director') throw bad('action'); to = 'principal'; }
    else if (b.action === 'return') { if (!note) throw bad('note'); to = row.state === 'principal' && hasDirector(await directorsOf(ctx.school.id), c) ? 'director' : 'returned'; }
    else throw bad('action');
    if (kind === 'subject') await q('UPDATE submissions SET state=$1, note=$2, by_user=$3, at=now() WHERE term_id=$4 AND subject_id=$5', [to, b.action === 'return' ? note : '', ctx.user.id, t.id, id]);
    else await q('UPDATE class_reviews SET state=$1, note=$2, by_user=$3, at=now() WHERE term_id=$4 AND class_id=$5', [to, b.action === 'return' ? note : '', ctx.user.id, t.id, id]);
    if (b.action === 'return') await q('DELETE FROM approvals WHERE term_id=$1 AND student_id IN (SELECT id FROM students WHERE class_id=$2)', [t.id, c.id]);   // nothing stays final under a return
    await audit(ctx, 'review', { term: t.id, kind, id, from: row.state, to, note: b.action === 'return' ? note : '' });
    return { state: to };
  } },

  // ----- comments and remarks (class teacher), the same path -----
  saveComment: { roles: ['teacher', 'admin'], write: true, async run(ctx, b) {
    const t = await termOf(ctx, b.termId);
    const st = await one('SELECT id, class_id FROM students WHERE id=$1 AND school_id=$2', [int(b.studentId), ctx.school.id]);
    if (!st) throw new Fail(404, 'student');
    const c = await classOf(ctx, st.class_id), w = writer(ctx, await unitOf('class', t.id, c.id), c, c.class_teacher_id);
    if (!w) throw c.class_teacher_id === ctx.user.id ? new Fail(409, 'submitted') : new Fail(403, 'not_yours');
    if (w === 'own' && t.locked) throw new Fail(409, 'term_locked');
    if (!(w === 'review' && scopeOf(ctx.user).principal) && await one('SELECT 1 FROM approvals WHERE term_id=$1 AND student_id=$2', [t.id, st.id])) throw new Fail(409, 'approved');
    const prev = await one('SELECT text FROM comments WHERE term_id=$1 AND student_id=$2', [t.id, st.id]), txt = str(b.text, 1500);
    await q(`INSERT INTO comments (term_id, student_id, text, returned_note, updated_by) VALUES ($1,$2,$3,'',$4)
      ON CONFLICT (term_id, student_id) DO UPDATE SET text=EXCLUDED.text, returned_note=CASE WHEN $5 THEN '' ELSE comments.returned_note END, updated_by=EXCLUDED.updated_by, updated_at=now()`, [t.id, st.id, str(b.text, 1500), ctx.user.id, w === 'own']);
    if ((prev ? prev.text : '') !== txt) await audit(ctx, 'comment', { term: t.id, student: st.id, from: prev ? prev.text.slice(0, 300) : '', to: txt.slice(0, 300), by: w });
    return { ok: true };
  } },
  // a remark (behaviour…) for one student: a ready phrase and/or a note
  saveRemark: { roles: ['teacher', 'admin'], write: true, async run(ctx, b) {
    const t = await termOf(ctx, b.termId);
    const item = (settingsOf(ctx.school).remarks || []).find(x => x.id === String(b.item || '') && x.on); if (!item) throw bad('remark');
    const st = await one('SELECT id, class_id FROM students WHERE id=$1 AND school_id=$2', [int(b.studentId), ctx.school.id]);
    if (!st) throw new Fail(404, 'student');
    const c = await classOf(ctx, st.class_id), w = writer(ctx, await unitOf('class', t.id, c.id), c, c.class_teacher_id);
    if (!w) throw c.class_teacher_id === ctx.user.id ? new Fail(409, 'submitted') : new Fail(403, 'not_yours');
    if (w === 'own' && t.locked) throw new Fail(409, 'term_locked');
    if (!(w === 'review' && scopeOf(ctx.user).principal) && await one('SELECT 1 FROM approvals WHERE term_id=$1 AND student_id=$2', [t.id, st.id])) throw new Fail(409, 'approved');
    const choice = str(b.choice, 40), note = item.note ? str(b.note, 300) : '';
    const prev = await one('SELECT choice, note FROM remarks WHERE term_id=$1 AND student_id=$2 AND item=$3', [t.id, st.id, item.id]);
    const was = prev ? [prev.choice, prev.note].filter(Boolean).join(' — ') : '', now = [choice, note].filter(Boolean).join(' — ');
    if (was !== now) await audit(ctx, 'remark', { term: t.id, student: st.id, item: item.name, from: was, to: now });
    if (!choice && !note) await q('DELETE FROM remarks WHERE term_id=$1 AND student_id=$2 AND item=$3', [t.id, st.id, item.id]);
    else await q(`INSERT INTO remarks (term_id, student_id, item, choice, note, updated_by) VALUES ($1,$2,$3,$4,$5,$6)
      ON CONFLICT (term_id, student_id, item) DO UPDATE SET choice=EXCLUDED.choice, note=EXCLUDED.note, updated_by=EXCLUDED.updated_by, updated_at=now()`, [t.id, st.id, item.id, choice, note, ctx.user.id]);
    return { ok: true };
  } },
  // a note on one student's comment, returning the class's comments the way review does
  returnComment: { roles: ['teacher', 'admin'], write: true, async run(ctx, b) {
    const t = await termOf(ctx, b.termId);
    const st = await one('SELECT id, class_id FROM students WHERE id=$1 AND school_id=$2', [int(b.studentId), ctx.school.id]);
    if (!st) throw new Fail(404, 'student');
    const c = await classOf(ctx, st.class_id), row = await unitOf('class', t.id, c.id), note = str(b.note, 300);
    if (open(row)) throw new Fail(409, 'not_sent');
    if (!holds(ctx.user, row.state, c)) throw new Fail(403, 'scope');
    if (!note) throw bad('note');
    const to = row.state === 'principal' && hasDirector(await directorsOf(ctx.school.id), c) ? 'director' : 'returned';
    await q(`INSERT INTO comments (term_id, student_id, text, returned_note) VALUES ($1,$2,'',$3) ON CONFLICT (term_id, student_id) DO UPDATE SET returned_note=EXCLUDED.returned_note`, [t.id, st.id, note]);
    await q('UPDATE class_reviews SET state=$1, note=$2, by_user=$3, at=now() WHERE term_id=$4 AND class_id=$5', [to, note, ctx.user.id, t.id, c.id]);
    await q('DELETE FROM approvals WHERE term_id=$1 AND student_id IN (SELECT id FROM students WHERE class_id=$2)', [t.id, c.id]);
    return { state: to };
  } },
  /* the principal's final approval of students: only those whose every subject (and the class's comments, when the class
     has a class teacher who writes them) has reached the principal */
  approve: { roles: ['teacher', 'admin'], write: true, async run(ctx, b) {
    if (!scopeOf(ctx.user).principal) throw new Fail(403, 'role');
    const t = await termOf(ctx, b.termId), sid = ctx.school.id;
    const ids = (Array.isArray(b.studentIds) ? b.studentIds : []).map(int).slice(0, 2000);
    const studs = await q('SELECT s.id, s.class_id, s.exempt, c.section, c.class_teacher_id FROM students s JOIN classes c ON c.id=s.class_id WHERE s.school_id=$1 AND s.id = ANY($2::int[])', [sid, ids]);
    const cls = [...new Set(studs.map(s => s.class_id))];
    const subs = cls.length ? await q('SELECT s.id, s.class_id, s.teacher_id, x.state FROM subjects s LEFT JOIN submissions x ON x.subject_id=s.id AND x.term_id=$1 WHERE s.class_id = ANY($2::int[])', [t.id, cls]) : [];
    const crs = new Map((cls.length ? await q('SELECT class_id, state FROM class_reviews WHERE term_id=$1 AND class_id = ANY($2::int[])', [t.id, cls]) : []).map(r => [r.class_id, r.state]));
    const remarksOn = (settingsOf(ctx.school).remarks || []).some(x => x.on);
    const ready = studs.filter(s => subs.filter(x => x.class_id === s.class_id && !(s.exempt || []).includes(x.id)).every(x => x.state === 'principal' || !x.teacher_id)
      && (!s.class_teacher_id || (s.section === 'ar' && !remarksOn) || crs.get(s.class_id) === 'principal'));
    for (const s of ready) await q('INSERT INTO approvals (term_id, student_id, by_user) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [t.id, s.id, ctx.user.id]);
    await audit(ctx, 'approve', { term: t.id, count: ready.length });
    return { approved: ready.length, skipped: ids.length - ready.length, ids: ready.map(s => s.id) };
  } },
  unapprove: { roles: ['teacher', 'admin'], write: true, async run(ctx, b) {
    if (!scopeOf(ctx.user).principal) throw new Fail(403, 'role');
    const t = await termOf(ctx, b.termId);
    const ids = (Array.isArray(b.studentIds) ? b.studentIds : []).map(int);
    await q('DELETE FROM approvals WHERE term_id=$1 AND student_id IN (SELECT id FROM students WHERE school_id=$2 AND id = ANY($3::int[]))', [t.id, ctx.school.id, ids]);
    await audit(ctx, 'unapprove', { term: t.id, count: ids.length });
    return { ok: true };
  } },
  /* 2.9: the change log, for the system administrator and the principal: filters, pages of 100, names resolved */
  auditLog: { roles: ['teacher', 'admin'], async run(ctx, b) {
    if (!seesAll(ctx.user)) throw new Fail(403, 'role');
    const where = ['a.school_id=$1'], p = [ctx.school.id], add = (sql, v) => { p.push(v); where.push(sql.replace('?', '$' + p.length)); };
    if (b.before) add('a.id < ?', int(b.before));
    if (b.action) add('a.action = ?', str(b.action, 20));
    if (b.userId) add('a.user_id = ?', int(b.userId));
    if (b.termId) add(`(a.detail->>'term')::int = ?`, int(b.termId));
    if (b.studentId) add(`(a.detail->>'student')::int = ?`, int(b.studentId));
    if (b.subjectId) add(`(a.detail->>'subject')::int = ?`, int(b.subjectId));
    if (b.classId) add(`((a.detail->>'student')::int IN (SELECT id FROM students WHERE class_id = ?) OR (a.detail->>'subject')::int IN (SELECT id FROM subjects WHERE class_id = ?))`.replace('?', '$' + (p.length + 1)), int(b.classId));
    if (b.from) add('a.at >= ?::date', str(b.from, 10));
    if (b.to) add(`a.at < (?::date + interval '1 day')`, str(b.to, 10));
    const r = await q(`SELECT a.id, a.at, a.action, a.detail, a.user_id, u.name FROM audit a LEFT JOIN users u ON u.id=a.user_id WHERE ${where.join(' AND ')} ORDER BY a.id DESC LIMIT 101`, p);
    const more = r.length > 100, rows = r.slice(0, 100);
    // a sent or reviewed unit names its subject or class by id
    for (const x of rows) { const d = x.detail || {}; if ((x.action === 'submit' || x.action === 'review') && d.id) { if (d.kind === 'class') d.classId = d.id; else d.subject = d.id; } }
    const ids = k => [...new Set(rows.map(x => int(x.detail && x.detail[k])).filter(Boolean))];
    const cnames = new Map((ids('classId').length ? await q('SELECT id, name FROM classes WHERE school_id=$1 AND id = ANY($2::int[])', [ctx.school.id, ids('classId')]) : []).map(x => [x.id, x.name]));
    const stud = new Map((ids('student').length ? await q('SELECT s.id, s.name, c.name AS cls FROM students s JOIN classes c ON c.id=s.class_id WHERE s.school_id=$1 AND s.id = ANY($2::int[])', [ctx.school.id, ids('student')]) : []).map(x => [x.id, x]));
    const subj = new Map((ids('subject').length ? await q('SELECT s.id, s.name, c.name AS cls FROM subjects s JOIN classes c ON c.id=s.class_id WHERE s.school_id=$1 AND s.id = ANY($2::int[])', [ctx.school.id, ids('subject')]) : []).map(x => [x.id, x]));
    return { more, items: rows.map(x => { const d = x.detail || {}, st = stud.get(int(d.student)), sb = subj.get(int(d.subject));
      return { id: +x.id, at: x.at, action: x.action, detail: d, by: x.name, byId: x.user_id, student: st ? st.name : null, cls: st ? st.cls : sb ? sb.cls : cnames.get(int(d.classId)) || null, subject: sb ? sb.name : null }; }) };
  } },
  /* 2.9: a code for the QR on each approved report card. The summary is what the card shows; the hash is taken from the
     marks themselves, so a later change shows on the check page. */
  issueCodes: { roles: ROLES, async run(ctx, b) {
    const t = await termOf(ctx, b.termId), out = {};
    const items = (Array.isArray(b.items) ? b.items : []).slice(0, 500);
    for (const it of items) {
      const st = await one('SELECT s.id, s.class_id FROM students s WHERE s.id=$1 AND s.school_id=$2', [int(it.studentId), ctx.school.id]); if (!st) continue;
      const c = await classOf(ctx, st.class_id);
      if (!(seesAll(ctx.user) || ctx.user.role === 'print' || covers(ctx.user, c))) continue;
      if (!await one('SELECT 1 FROM approvals WHERE term_id=$1 AND student_id=$2', [t.id, st.id])) continue;
      const hash = await marksHash(t.id, st.id);
      const sm = it.summary && typeof it.summary === 'object' ? it.summary : {};
      const summary = { name: str(sm.name, 120), cls: str(sm.cls, 60), term: str(sm.term, 120), pct: sm.pct == null ? null : Number(sm.pct) || 0, grade: str(sm.grade, 30),
        rows: (Array.isArray(sm.rows) ? sm.rows : []).slice(0, 40).map(r => [str(r[0], 60), str(r[1], 20), str(r[2], 20)]) };
      let row = await one('SELECT code FROM verify_codes WHERE term_id=$1 AND student_id=$2 AND hash=$3', [t.id, st.id, hash]);
      if (row) await q('UPDATE verify_codes SET summary=$1::jsonb WHERE code=$2', [JSON.stringify(summary), row.code]);
      else for (let i = 0; i < 5 && !row; i++) { try { row = await one('INSERT INTO verify_codes (code, school_id, term_id, student_id, hash, summary) VALUES ($1,$2,$3,$4,$5,$6::jsonb) RETURNING code', [H.code(10), ctx.school.id, t.id, st.id, hash, JSON.stringify(summary)]); } catch (e) { if (!/duplicate|unique/i.test(e.message)) throw e; } }
      out[st.id] = row.code;
    }
    return { codes: out };
  } },
  /* 2.9: the whole school in one file, and back. Only the system administrator. */
  backup: { roles: ['admin'], sys: true, async run(ctx) {
    const sid = ctx.school.id, sc = await one('SELECT name, settings, logo FROM schools WHERE id=$1', [sid]);
    const rows = async (sql, p) => q(sql, p || [sid]);
    const terms = await rows('SELECT id, name, year, title_ar, is_current, locked, archived FROM terms WHERE school_id=$1 ORDER BY id');
    const users = await rows('SELECT id, username, name, role, pass_hash, must_change, active, scope, uid, email, twofa FROM users WHERE school_id=$1 ORDER BY id');
    const classes = await rows('SELECT id, name, stage, section, class_teacher_id, sort, uid FROM classes WHERE school_id=$1 ORDER BY id');
    const subjects = await rows('SELECT id, class_id, name, max, min, counted, kind, teacher_id, sort, cw, uid FROM subjects WHERE school_id=$1 ORDER BY id');
    const students = await rows('SELECT id, class_id, name, number, exempt, sort, uid, phone, archived FROM students WHERE school_id=$1 ORDER BY id');
    const T = 'term_id IN (SELECT id FROM terms WHERE school_id=$1)';
    const marks = await rows(`SELECT term_id, student_id, subject_id, value, abs, grade FROM marks WHERE ${T}`);
    const cw = await rows(`SELECT term_id, student_id, subject_id, item, value, abs FROM cw_marks WHERE ${T}`);
    const comments = await rows(`SELECT term_id, student_id, text, returned_note FROM comments WHERE ${T}`);
    const remarks = await rows(`SELECT term_id, student_id, item, choice, note FROM remarks WHERE ${T}`);
    const approvals = await rows(`SELECT term_id, student_id, by_user, at FROM approvals WHERE ${T}`);
    const subs = await rows(`SELECT term_id, subject_id, state, note, by_user, at FROM submissions WHERE ${T}`);
    const crs = await rows(`SELECT term_id, class_id, state, note, by_user, at FROM class_reviews WHERE ${T}`);
    const codes = await rows(`SELECT code, term_id, student_id, hash, summary, created_at FROM verify_codes WHERE school_id=$1`);
    const enr = await rows(`SELECT term_id, student_id, class_id FROM enrolments WHERE ${T}`);
    const resits = await rows('SELECT year, student_id, subject_id, value, abs FROM resits WHERE school_id=$1');
    const links = await rows('SELECT code, student_id FROM parent_links WHERE school_id=$1');
    await audit(ctx, 'backup', {});
    const n = v => v == null ? null : +v;
    return { app: 'Ooz Marks', kind: 'backup', version: 1, at: new Date().toISOString(), school: { code: ctx.school.code, name: sc.name, settings: sc.settings, logo: sc.logo },
      terms: terms.map(x => [x.id, x.name, x.year, x.title_ar, x.is_current, x.locked, x.archived]),
      users: users.map(x => [x.id, x.username, x.name, x.role, x.pass_hash, x.must_change, x.active, x.scope, x.uid, x.email, x.twofa]),
      classes: classes.map(x => [x.id, x.name, x.stage, x.section, x.class_teacher_id, x.sort, x.uid]),
      subjects: subjects.map(x => [x.id, x.class_id, x.name, n(x.max), n(x.min), x.counted, x.kind, x.teacher_id, x.sort, x.cw, x.uid]),
      students: students.map(x => [x.id, x.class_id, x.name, x.number, x.exempt, x.sort, x.uid, x.phone, x.archived]),
      marks: marks.map(x => [x.term_id, x.student_id, x.subject_id, n(x.value), x.abs, x.grade]), cw: cw.map(x => [x.term_id, x.student_id, x.subject_id, x.item, n(x.value), x.abs]),
      comments: comments.map(x => [x.term_id, x.student_id, x.text, x.returned_note]), remarks: remarks.map(x => [x.term_id, x.student_id, x.item, x.choice, x.note]),
      approvals: approvals.map(x => [x.term_id, x.student_id, x.by_user, x.at]), submissions: subs.map(x => [x.term_id, x.subject_id, x.state, x.note, x.by_user, x.at]),
      classReviews: crs.map(x => [x.term_id, x.class_id, x.state, x.note, x.by_user, x.at]), codes: codes.map(x => [x.code, x.term_id, x.student_id, x.hash, x.summary, x.created_at]),
      enrolments: enr.map(x => [x.term_id, x.student_id, x.class_id]), resits: resits.map(x => [x.year, x.student_id, x.subject_id, n(x.value), x.abs]), parentLinks: links.map(x => [x.code, x.student_id]) };
  } },
  restore: { roles: ['admin'], sys: true, write: true, async run(ctx, b) {
    const x = b.data;
    if (!x || x.app !== 'Ooz Marks' || x.kind !== 'backup' || !Array.isArray(x.terms) || !Array.isArray(x.classes)) throw bad('backup');
    if (b.confirm !== 'RESTORE') throw bad('confirm');
    const sid = ctx.school.id, me = ctx.user;
    // everything of this school goes, except the account doing the restore
    await q('DELETE FROM terms WHERE school_id=$1', [sid]); await q('DELETE FROM classes WHERE school_id=$1', [sid]);
    await q('DELETE FROM users WHERE school_id=$1 AND id<>$2', [sid, me.id]);
    const sc = x.school || {};
    if (sc.settings && typeof sc.settings === 'object') await q('UPDATE schools SET settings=$1::jsonb WHERE id=$2', [JSON.stringify(cleanSettings(sc.settings, settingsOf({ settings: {} }))), sid]);
    if (typeof sc.logo === 'string' && (!sc.logo || /^data:image\/(png|jpeg|webp);base64,/.test(sc.logo)) && sc.logo.length <= 700000) await q('UPDATE schools SET logo=$1 WHERE id=$2', [sc.logo, sid]);
    const U = new Map(), C = new Map(), S = new Map(), P = new Map(), Tm = new Map(), J = v => JSON.stringify(v == null ? {} : v);
    for (const [id, username, name, role, hash, must, active, scope, uid, email, twofa] of x.users || []) {
      if (String(username) === me.username) { await q('UPDATE users SET name=$1, scope=$2::jsonb WHERE id=$3', [str(name, 80), J(scope), me.id]); U.set(id, me.id); continue; }
      if (!ROLES.includes(role) || !/^s1\$/.test(String(hash || ''))) continue;
      const r = await one('INSERT INTO users (school_id, username, name, role, pass_hash, must_change, active, scope, uid, email, twofa) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11) RETURNING id', [sid, str(username, 40).toLowerCase(), str(name, 80), role, hash, !!must, active !== false, J(scope), str(uid, 60), str(email, 120), !!twofa]);
      U.set(id, r.id);
    }
    const u = v => v == null ? null : (U.get(v) || null);
    for (const [id, name, year, titleAr, cur, locked, arch] of x.terms) { const r = await one('INSERT INTO terms (school_id, name, year, title_ar, is_current, locked, archived) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id', [sid, str(name, 60), str(year, 30), str(titleAr, 120), !!cur, !!locked, !!arch]); Tm.set(id, r.id); }
    for (const [id, name, stage, section, ct, sort, uid] of x.classes) { const r = await one('INSERT INTO classes (school_id, name, stage, section, class_teacher_id, sort, uid) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id', [sid, str(name, 40), STAGES.includes(stage) ? stage : 'primary', SECTIONS.includes(section) ? section : 'en', u(ct), int(sort), str(uid, 60)]); C.set(id, r.id); }
    for (const [id, cid, name, max, min, counted, kind, tid, sort, cw, uid] of x.subjects || []) { if (!C.has(cid)) continue;
      const r = await one('INSERT INTO subjects (school_id, class_id, name, max, min, counted, kind, teacher_id, sort, cw, uid) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11) RETURNING id', [sid, C.get(cid), str(name, 60), Number(max) || 0, Number(min) || 0, counted !== false, KINDS.includes(kind) ? kind : 'mark', u(tid), int(sort), J(cw), str(uid, 60)]); S.set(id, r.id); }
    for (const [id, cid, name, number, exempt, sort, uid, phone, arch] of x.students || []) { if (!C.has(cid)) continue;
      const r = await one('INSERT INTO students (school_id, class_id, name, number, exempt, sort, uid, phone, archived) VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9) RETURNING id', [sid, C.get(cid), str(name, 120), str(number, 30), JSON.stringify((Array.isArray(exempt) ? exempt : []).map(e => S.get(e)).filter(Boolean)), int(sort), str(uid, 60), phoneOf(phone), !!arch]); P.set(id, r.id); }
    // the rows, many at a time
    const bulk = async (table, cols, list, types) => { for (let i = 0; i < list.length; i += 400) { const part = list.slice(i, i + 400);
      await q(`INSERT INTO ${table} (${cols.join(', ')}) SELECT * FROM ${cols.map((c, k) => 'unnest($' + (k + 1) + '::' + types[k] + '[])').join(', ').replace(/^/, 'ROWS FROM (').replace(/$/, ')')} ON CONFLICT DO NOTHING`, cols.map((c, k) => part.map(r => r[k]))); } };
    const ok3 = (t, s2, j) => Tm.has(t) && P.has(s2) && (j == null || S.has(j));
    await bulk('marks', ['term_id', 'student_id', 'subject_id', 'value', 'abs', 'grade'], (x.marks || []).filter(r => ok3(r[0], r[1], r[2])).map(r => [Tm.get(r[0]), P.get(r[1]), S.get(r[2]), r[3] == null ? null : Number(r[3]), !!r[4], r[5] == null ? null : str(r[5], 30)]), ['int', 'int', 'int', 'numeric', 'boolean', 'text']);
    await bulk('cw_marks', ['term_id', 'student_id', 'subject_id', 'item', 'value', 'abs'], (x.cw || []).filter(r => ok3(r[0], r[1], r[2])).map(r => [Tm.get(r[0]), P.get(r[1]), S.get(r[2]), str(r[3], 20), r[4] == null ? null : Number(r[4]), !!r[5]]), ['int', 'int', 'int', 'text', 'numeric', 'boolean']);
    await bulk('comments', ['term_id', 'student_id', 'text', 'returned_note'], (x.comments || []).filter(r => ok3(r[0], r[1])).map(r => [Tm.get(r[0]), P.get(r[1]), str(r[2], 1500), str(r[3], 300)]), ['int', 'int', 'text', 'text']);
    await bulk('remarks', ['term_id', 'student_id', 'item', 'choice', 'note'], (x.remarks || []).filter(r => ok3(r[0], r[1])).map(r => [Tm.get(r[0]), P.get(r[1]), str(r[2], 20), str(r[3], 40), str(r[4], 300)]), ['int', 'int', 'text', 'text', 'text']);
    await bulk('approvals', ['term_id', 'student_id', 'by_user', 'at'], (x.approvals || []).filter(r => ok3(r[0], r[1])).map(r => [Tm.get(r[0]), P.get(r[1]), u(r[2]), r[3] || new Date().toISOString()]), ['int', 'int', 'int', 'timestamptz']);
    await bulk('submissions', ['term_id', 'subject_id', 'state', 'note', 'by_user', 'at'], (x.submissions || []).filter(r => Tm.has(r[0]) && S.has(r[1])).map(r => [Tm.get(r[0]), S.get(r[1]), ['returned', 'director', 'principal'].includes(r[2]) ? r[2] : 'principal', str(r[3], 400), u(r[4]), r[5] || new Date().toISOString()]), ['int', 'int', 'text', 'text', 'int', 'timestamptz']);
    await bulk('class_reviews', ['term_id', 'class_id', 'state', 'note', 'by_user', 'at'], (x.classReviews || []).filter(r => Tm.has(r[0]) && C.has(r[1])).map(r => [Tm.get(r[0]), C.get(r[1]), ['returned', 'director', 'principal'].includes(r[2]) ? r[2] : 'principal', str(r[3], 400), u(r[4]), r[5] || new Date().toISOString()]), ['int', 'int', 'text', 'text', 'int', 'timestamptz']);
    // the QR codes already printed keep working
    for (const [code, tid, stid, hash, summary, at] of x.codes || []) if (Tm.has(tid) && P.has(stid) && /^[A-Z0-9]{6,16}$/.test(String(code)))
      await q('INSERT INTO verify_codes (code, school_id, term_id, student_id, hash, summary, created_at) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7) ON CONFLICT (code) DO NOTHING', [code, sid, Tm.get(tid), P.get(stid), String(hash), J(summary), at || new Date().toISOString()]);
    await bulk('enrolments', ['term_id', 'student_id', 'class_id'], (x.enrolments || []).filter(r => Tm.has(r[0]) && P.has(r[1]) && C.has(r[2])).map(r => [Tm.get(r[0]), P.get(r[1]), C.get(r[2])]), ['int', 'int', 'int']);
    for (const r of x.resits || []) if (P.has(r[1]) && S.has(r[2])) await q('INSERT INTO resits (school_id, year, student_id, subject_id, value, abs) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING', [sid, str(r[0], 30), P.get(r[1]), S.get(r[2]), r[3] == null ? null : Number(r[3]), !!r[4]]);
    for (const [code, stid] of x.parentLinks || []) if (P.has(stid) && /^[A-Z0-9]{8,16}$/.test(String(code))) await q('INSERT INTO parent_links (code, school_id, student_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [code, sid, P.get(stid)]);
    if (!(await one('SELECT 1 FROM terms WHERE school_id=$1 AND is_current', [sid]))) await q('UPDATE terms SET is_current=true WHERE id=(SELECT max(id) FROM terms WHERE school_id=$1)', [sid]);
    await audit(ctx, 'restore', { classes: C.size, students: P.size, marks: (x.marks || []).length, at: str(x.at, 30) });
    return { classes: C.size, students: P.size, terms: Tm.size };
  } },

  // ----- 3.0 -----
  /* the terms of one school year, each with what `data` gives for it (the year's result is worked out on the device) */
  yearData: { roles: ROLES, async run(ctx, b) {
    const year = str(b.year, 30) || ((await currentTerm(ctx.school.id)) || {}).year || '';
    const terms = await q('SELECT * FROM terms WHERE school_id=$1 AND year=$2 ORDER BY id', [ctx.school.id, year]);
    const out = { year, terms: terms.map(termOut), data: {} };
    for (const t of terms) out.data[t.id] = await OPS.data.run(ctx, { termId: t.id });
    const ids = [...new Set(Object.values(out.data).flatMap(d => d.students.map(s => s.id)))];
    out.resits = ids.length ? (await q('SELECT student_id, subject_id, value, abs FROM resits WHERE school_id=$1 AND year=$2 AND student_id = ANY($3::int[])', [ctx.school.id, year, ids]))
      .map(r => ({ studentId: r.student_id, subjectId: r.subject_id, value: r.value == null ? null : +r.value, abs: r.abs })) : [];
    return out;
  } },
  /* the second round: marks for the subjects a student failed in the year; entered by the principal, the academic
     director of the class or the subject's teacher */
  saveResits: { roles: ['teacher', 'admin'], write: true, async run(ctx, b) {
    const year = str(b.year, 30); if (!year) throw bad('required');
    const sub = await one('SELECT * FROM subjects WHERE id=$1 AND school_id=$2', [int(b.subjectId), ctx.school.id]); if (!sub) throw new Fail(404, 'subject');
    const c = await classOf(ctx, sub.class_id);
    if (!(seesAll(ctx.user) || covers(ctx.user, c) || sub.teacher_id === ctx.user.id)) throw new Fail(403, 'not_yours');
    const terms = await q('SELECT id FROM terms WHERE school_id=$1 AND year=$2', [ctx.school.id, year]); if (!terms.length) throw new Fail(404, 'term');
    const inClass = new Set((await q('SELECT student_id FROM enrolments WHERE term_id = ANY($1::int[]) AND class_id=$2', [terms.map(x => x.id), c.id])).map(r => r.student_id));
    (await q('SELECT id FROM students WHERE class_id=$1', [c.id])).forEach(r => inClass.add(r.id));
    let n = 0;
    for (const e of (Array.isArray(b.entries) ? b.entries : []).slice(0, 500)) {
      const sid = int(e.studentId); if (!inClass.has(sid)) throw bad('student');
      const abs = !!e.abs, v = abs ? null : num(e.value);
      if (Number.isNaN(v) || (v != null && (v < 0 || v > +sub.max))) throw new Fail(400, 'range', String(e.value));
      if (!abs && v == null) await q('DELETE FROM resits WHERE school_id=$1 AND year=$2 AND student_id=$3 AND subject_id=$4', [ctx.school.id, year, sid, sub.id]);
      else await q(`INSERT INTO resits (school_id, year, student_id, subject_id, value, abs, updated_by) VALUES ($1,$2,$3,$4,$5,$6,$7)
        ON CONFLICT (school_id, year, student_id, subject_id) DO UPDATE SET value=EXCLUDED.value, abs=EXCLUDED.abs, updated_by=EXCLUDED.updated_by, updated_at=now()`, [ctx.school.id, year, sid, sub.id, v, abs, ctx.user.id]);
      await audit(ctx, 'resit', { year, student: sid, subject: sub.id, to: abs ? 'Abs' : v });
      n++;
    }
    return { saved: n };
  } },
  /* a new school year: every term of the old year keeps who was in which class; the students move up (or stay, or
     leave); the old terms are locked and archived; the new year's first term starts empty and becomes current */
  promote: { roles: ['admin'], sys: true, write: true, async run(ctx, b) {
    const sid = ctx.school.id, year = str(b.year, 30), newYear = str(b.newYear, 30), termName = str(b.termName, 60).toUpperCase() || 'FIRST TERM';
    if (!year || !newYear || year === newYear) throw bad('required');
    const terms = await q('SELECT id FROM terms WHERE school_id=$1 AND year=$2', [sid, year]); if (!terms.length) throw new Fail(404, 'term');
    if (await one('SELECT 1 FROM terms WHERE school_id=$1 AND year=$2', [sid, newYear])) throw new Fail(409, 'year_exists');
    const classes = new Map((await q('SELECT id FROM classes WHERE school_id=$1', [sid])).map(r => [r.id, r]));
    const map = b.map && typeof b.map === 'object' ? b.map : {}, dec = b.decisions && typeof b.decisions === 'object' ? b.decisions : {};
    const studs = await q('SELECT id, class_id FROM students WHERE school_id=$1 AND NOT archived', [sid]);
    for (const t of terms) await q('INSERT INTO enrolments (term_id, student_id, class_id) SELECT $1, id, class_id FROM students WHERE school_id=$2 AND NOT archived ON CONFLICT DO NOTHING', [t.id, sid]);
    await q('UPDATE terms SET locked=true, archived=true, is_current=false WHERE school_id=$1 AND year=$2', [sid, year]);
    const out = { promoted: 0, retained: 0, left: 0, graduated: 0 };
    const move = { id: [], c: [] }, gone = [];
    for (const s of studs) {
      const d = ['promote', 'retain', 'leave'].includes(dec[s.id]) ? dec[s.id] : 'promote';
      if (d === 'leave') { gone.push(s.id); out.left++; continue; }
      if (d === 'retain') { out.retained++; continue; }
      const to = int(map[s.class_id]);
      if (to === 0 && map[s.class_id] != null && String(map[s.class_id]) === '0') { gone.push(s.id); out.graduated++; continue; }   // the last class: graduates
      if (to > 0 && classes.has(to)) { if (to !== s.class_id) { move.id.push(s.id); move.c.push(to); } out.promoted++; } else out.retained++;
    }
    if (move.id.length) await q('UPDATE students s SET class_id=x.c FROM unnest($1::int[], $2::int[]) AS x(id, c) WHERE s.id=x.id AND s.school_id=$3', [move.id, move.c, sid]);
    if (gone.length) await q('UPDATE students SET archived=true WHERE school_id=$1 AND id = ANY($2::int[])', [sid, gone]);
    const r = await one('INSERT INTO terms (school_id, name, year, is_current) VALUES ($1,$2,$3,true) RETURNING id', [sid, termName, newYear]);
    await q('UPDATE terms SET is_current=(id=$1) WHERE school_id=$2', [r.id, sid]);
    await audit(ctx, 'promote', Object.assign({ year, newYear }, out));
    return Object.assign(out, { termId: r.id });
  } },
  /* a student's file: every term of every year, with the class they were in then (the device works out the results) */
  studentHistory: { roles: ROLES, async run(ctx, b) {
    const stu = await one('SELECT * FROM students WHERE id=$1 AND school_id=$2', [int(b.studentId), ctx.school.id]); if (!stu) throw new Fail(404, 'student');
    const terms = await q('SELECT * FROM terms WHERE school_id=$1 ORDER BY id', [ctx.school.id]), out = { student: { id: stu.id, name: stu.name, number: stu.number, classId: stu.class_id, archived: stu.archived }, terms: [] };
    const n = v => v == null ? null : +v, me = ctx.user;
    for (const t of terms) {
      const enr = await one('SELECT class_id FROM enrolments WHERE term_id=$1 AND student_id=$2', [t.id, stu.id]);
      const anyEnr = enr || await one('SELECT 1 FROM enrolments WHERE term_id=$1 LIMIT 1', [t.id]);
      if (!enr && anyEnr) continue;   // a past term the student was not in
      const c = await one('SELECT * FROM classes WHERE id=$1', [enr ? enr.class_id : stu.class_id]); if (!c) continue;
      const subjects = await q('SELECT * FROM subjects WHERE class_id=$1 ORDER BY sort, id', [c.id]);
      const may = seesAll(me) || me.role === 'print' || covers(me, c) || c.class_teacher_id === me.id || subjects.some(s => s.teacher_id === me.id);
      if (!may) continue;
      const marks = await q('SELECT subject_id, value, abs, grade FROM marks WHERE term_id=$1 AND student_id=$2', [t.id, stu.id]);
      if (!marks.length) continue;
      const cw = await q('SELECT subject_id, item, value, abs FROM cw_marks WHERE term_id=$1 AND student_id=$2', [t.id, stu.id]);
      const ap = await one('SELECT 1 FROM approvals WHERE term_id=$1 AND student_id=$2', [t.id, stu.id]);
      out.terms.push({ term: termOut(t), cls: { id: c.id, name: c.name, stage: c.stage, section: c.section || 'en' }, approved: !!ap,
        subjects: subjects.map(s => ({ id: s.id, classId: s.class_id, name: s.name, max: +s.max, min: +s.min, counted: s.counted, kind: s.kind || 'mark', sort: s.sort, cw: s.cw && s.cw.items ? s.cw : { on: false } })),
        marks: marks.map(m => ({ studentId: stu.id, subjectId: m.subject_id, value: n(m.value), abs: m.abs, grade: m.grade || null })), cwMarks: cw.map(m => ({ studentId: stu.id, subjectId: m.subject_id, item: m.item, value: n(m.value), abs: m.abs })) });
    }
    out.resits = (await q('SELECT year, subject_id, value, abs FROM resits WHERE school_id=$1 AND student_id=$2', [ctx.school.id, stu.id])).map(r => ({ year: r.year, subjectId: r.subject_id, value: n(r.value), abs: r.abs }));
    return out;
  } },
  /* the private links for parents (one per student, made once) */
  parentLinks: { roles: ROLES, async run(ctx, b) {
    const ids = (Array.isArray(b.studentIds) ? b.studentIds : []).map(int).slice(0, 2000), out = {};
    if (!ids.length) return { codes: out };
    const studs = await q('SELECT s.id, s.class_id, c.section, c.stage FROM students s JOIN classes c ON c.id=s.class_id WHERE s.school_id=$1 AND s.id = ANY($2::int[])', [ctx.school.id, ids]);
    const have = new Map((await q('SELECT student_id, code FROM parent_links WHERE student_id = ANY($1::int[])', [studs.map(s => s.id)])).map(r => [r.student_id, r.code]));
    for (const s of studs) {
      if (!(seesAll(ctx.user) || ctx.user.role === 'print' || covers(ctx.user, { section: s.section, stage: s.stage }))) continue;
      let c = have.get(s.id);
      if (b.renew && c) { await q('DELETE FROM parent_links WHERE student_id=$1', [s.id]); c = null; }
      for (let i = 0; i < 5 && !c; i++) { try { c = (await one('INSERT INTO parent_links (code, school_id, student_id) VALUES ($1,$2,$3) RETURNING code', [H.code(12), ctx.school.id, s.id])).code; } catch (e) { if (!/duplicate|unique/i.test(e.message)) throw e; } }
      out[s.id] = c;
    }
    return { codes: out };
  } },
  /* the administrator's (or principal's) code by e-mail at sign-in: switched on from their account */
  twofaStart: { roles: ROLES, async run(ctx, b) {
    if (!(ctx.user.role === 'admin' || scopeOf(ctx.user).principal)) throw new Fail(403, 'role');
    if (!mailReady()) throw new Fail(503, 'mail_off');
    const email = str(b.email, 120).toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad('email');
    return { ticket: await mailCode(ctx.user, 'setup', email, ctx.school.name), email: maskMail(email) };
  } },
  twofaConfirm: { roles: ROLES, async run(ctx, b) {
    const row = await useCode(b.ticket, b.code, 'setup');
    if (row.user_id !== ctx.user.id) throw new Fail(403, 'role');
    await q('UPDATE users SET email=$1, twofa=true WHERE id=$2', [row.email, ctx.user.id]);
    await audit(ctx, 'twofa', { on: true });
    return { ok: true };
  } },
  twofaOff: { roles: ROLES, async run(ctx, b) {
    if (!H.checkPassword(String(b.password || ''), ctx.user.pass_hash)) throw new Fail(400, 'old_password');
    await q('UPDATE users SET twofa=false WHERE id=$1', [ctx.user.id]);
    await audit(ctx, 'twofa', { on: false });
    return { ok: true };
  } },
  activate: { roles: ['admin'], sys: true, async run(ctx, b) {
    const r = verifyLicence(ctx.school.code, b.key);
    if (!r) throw new Fail(400, 'licence');
    await q('UPDATE schools SET license_until=$1 WHERE id=$2', [r, ctx.school.id]);
    return { until: r };
  } },
};

// ---------- licences: "<YYYYMMDD>-<10 chars>", signed for one school code with LICENCE_SECRET ----------
const crypto = require('crypto');
function licenceKey(code, ymd) {
  const sig = crypto.createHmac('sha256', process.env.LICENCE_SECRET || '').update(code + '|' + ymd).digest('base64url').replace(/[^A-Za-z0-9]/g, '').slice(0, 10).toUpperCase();
  return ymd + '-' + sig;
}
function verifyLicence(code, key) {
  if (globalThis.__OOZ_LICENCE__) return globalThis.__OOZ_LICENCE__(key);   // Ooz Marks Offline: a key signed for this device
  if (!process.env.LICENCE_SECRET || process.env.LICENCE_SECRET.length < 16) return null;
  const m = /^(\d{8})-([A-Z0-9]{10})$/.exec(String(key || '').trim().toUpperCase());
  if (!m || !H.same(licenceKey(code, m[1]), m[0])) return null;
  const d = new Date(m[1].slice(0, 4) + '-' + m[1].slice(4, 6) + '-' + m[1].slice(6) + 'T23:59:59Z');
  return d.getTime() > Date.now() ? d.toISOString() : null;
}
// Owner tools (Osama): list schools, make a licence key. Header X-Owner-Key = OWNER_KEY.
const OWNER = {
  async schools() {
    const r = await q(`SELECT s.id, s.code, s.name, s.trial_ends, s.license_until, s.created_at,
      (SELECT count(*) FROM users u WHERE u.school_id=s.id)::int AS users, (SELECT count(*) FROM students t WHERE t.school_id=s.id)::int AS students FROM schools s ORDER BY s.id DESC`, []);
    return { schools: r.map(s => ({ code: s.code, name: s.name, created: s.created_at, users: s.users, students: s.students, status: status(s) })) };
  },
  async licence(b) {
    const s = await one('SELECT code FROM schools WHERE code=$1', [str(b.code, 12).toUpperCase()]);
    if (!s) throw new Fail(404, 'school');
    const ymd = String(b.until || '').replace(/-/g, '');
    if (!/^\d{8}$/.test(ymd)) throw bad('date');
    if (!process.env.LICENCE_SECRET || process.env.LICENCE_SECRET.length < 16) throw new Fail(500, 'no_secret');
    return { key: licenceKey(s.code, ymd) };
  },
};

module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') return H.send(res, 204, '');
  if (req.method === 'GET') return H.send(res, 200, { app: 'Ooz Marks API', ok: true });
  if (req.method !== 'POST') return H.send(res, 405, { error: 'method' });
  const b = req.body && typeof req.body === 'object' ? req.body : {};
  const op = String(b.op || '');
  try {
    if (Object.prototype.hasOwnProperty.call(PUBLIC, op)) return H.send(res, 200, await PUBLIC[op](b));
    if (op.startsWith('owner.')) {
      if (!process.env.OWNER_KEY || process.env.OWNER_KEY.length < 12 || !H.same(req.headers['x-owner-key'], process.env.OWNER_KEY)) throw new Fail(401, 'owner');
      const fn = OWNER[op.slice(6)]; if (!fn || !Object.prototype.hasOwnProperty.call(OWNER, op.slice(6))) throw new Fail(404, 'op');
      return H.send(res, 200, await fn(b));
    }
    const def = Object.prototype.hasOwnProperty.call(OPS, op) ? OPS[op] : null;
    if (!def) throw new Fail(404, 'op');
    const m = /^Bearer\s+([A-Za-z0-9_-]{20,})$/.exec(String(req.headers.authorization || ''));
    if (!m) throw new Fail(401, 'auth');
    const th = H.sha(m[1]);
    const row = await one(`SELECT u.*, s.id AS sid, s.code, s.name AS sname, s.settings, s.trial_ends, s.license_until
      FROM sessions x JOIN users u ON u.id=x.user_id JOIN schools s ON s.id=u.school_id WHERE x.token_hash=$1 AND x.expires > now() AND u.active`, [th]);
    if (!row) throw new Fail(401, 'auth');
    const ctx = { tokenHash: th, user: row, school: { id: row.sid, code: row.code, name: row.sname, settings: row.settings, trial_ends: row.trial_ends, license_until: row.license_until } };
    if (!def.roles.includes(row.role) || (def.sys && row.role !== 'admin')) throw new Fail(403, 'role');
    if (def.write && status(ctx.school).state === 'expired') throw new Fail(402, 'expired');
    if (row.must_change && !['me', 'logout', 'changePassword'].includes(op)) throw new Fail(403, 'must_change');
    H.send(res, 200, await def.run(ctx, b));
  } catch (e) {
    if (e instanceof Fail) return H.send(res, e.status, { error: e.code, detail: e.message !== e.code ? e.message : undefined });
    console.error(e);
    H.send(res, 500, { error: 'server' });
  }
};
module.exports._licenceKey = licenceKey;
