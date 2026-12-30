const DB_URL = 'https://evuzlihhbicmuvpjwwln.supabase.co';

window._srvOffset = 0;

window._srvSyncedAt = 0;

window.syncServerTime = async function(force) {
  try {
    if (!force && Date.now() - window._srvSyncedAt < 5 * 60 * 1e3) return;
    const res = await fetch(DB_URL + '/rest/v1/settings?select=key&limit=1', {
      method: 'HEAD',
      headers: {
        apikey: DB_KEY,
        Authorization: 'Bearer ' + DB_KEY
      },
      cache: 'no-store'
    });
    const hdr = res.headers.get('date');
    if (hdr) {
      const srv = new Date(hdr).getTime() + 500;
      window._srvOffset = srv - Date.now();
      window._srvSyncedAt = Date.now();
    }
  } catch (e) {}
};

// ===== IP allowlist helpers (ใช้ร่วมกันทั้งหน้า "ตั้งค่า IP" และตอน login/heartbeat — มีที่เดียว ไม่ให้กติกาเพี้ยนกัน) =====
// ทำ IP ให้เป็นรูปมาตรฐาน: IPv4 ตัด 0 นำหน้า · IPv6 ตัวพิมพ์เล็ก ขยาย :: แล้วตัด 0 นำหน้าในแต่ละกลุ่ม · ::ffff:1.2.3.4 → 1.2.3.4
window.ipNorm = function(ip) {
  let v = String(ip == null ? '' : ip).trim().toLowerCase();
  if (!v) return '';
  const m4 = /^(?:::ffff:)?(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(v);
  if (m4) return m4.slice(1).map((x => String(parseInt(x, 10)))).join('.');
  if (!v.includes(':')) return v;
  const parts = v.split('::');
  if (parts.length > 2) return v;
  let head = parts[0] ? parts[0].split(':') : [], tail = parts.length === 2 && parts[1] ? parts[1].split(':') : [];
  if (parts.length === 2) {
    const fill = 8 - head.length - tail.length;
    if (fill < 0) return v;
    head = head.concat(new Array(fill).fill('0'), tail);
  }
  if (head.length !== 8) return v;
  return head.map((g => g.replace(/^0+(?=.)/, '') || '0')).join(':');
};
// กติกาเทียบ: เท่ากันเป๊ะ (หลัง normalize) หรือขึ้นต้นด้วย prefix ของกฎแบบ * (ต้องตรงขอบเขต . หรือ : เท่านั้น)
window.ipRuleMatch = function(ip, pattern) {
  if (!ip || !pattern) return false;
  const a = window.ipNorm(ip), pat = String(pattern).trim().toLowerCase();
  if (pat.includes('*')) {
    let pre = pat.replace(/\*+$/, '');
    if (!pre) return false;
    const sep = pre.slice(-1);
    if (sep !== '.' && sep !== ':') return a.startsWith(pre);
    // ปรับ prefix ให้รูปเดียวกับ IP ที่ normalize แล้ว (ตัด 0 นำหน้าแต่ละกลุ่ม)
    pre = pre.slice(0, -1).split(sep).map((g => sep === '.' ? String(parseInt(g, 10) || 0) : g.replace(/^0+(?=.)/, '') || '0')).join(sep) + sep;
    return a.startsWith(pre);
  }
  return a === window.ipNorm(pat);
};
// อ่านค่า ip_whitelist ได้ทั้งแบบข้อความ JSON และแบบอ็อบเจกต์ — ทุกจุด (login/รีเฟรช/heartbeat/หน้าตั้งค่า) ใช้ตัวนี้ตัวเดียว
// อ่านไม่ออก = throw ให้ผู้เรียกตัดสินเอง (ไม่ใช่เงียบแล้วปล่อยทุกคนผ่าน)
window.ipCfgParse = function(v) {
  if (v == null || v === '') return null;
  const o = typeof v === 'string' ? JSON.parse(v) : v;
  if (!o || typeof o !== 'object') throw new Error('ip_whitelist ผิดรูปแบบ');
  return { enabled: !!o.enabled, ips: Array.isArray(o.ips) ? o.ips.filter((x => x && x.ip)) : [] };
};
window.ipAnyMatch = (ips, rules) => (ips || []).some((ip => (rules || []).some((x => window.ipRuleMatch(ip, x && x.ip)))));
// ตรวจรูปแบบกฎที่กรอก → {ok, value(ปรับรูปแล้ว), err, warn}
window.ipRuleValidate = function(raw) {
  const v = String(raw == null ? '' : raw).trim().replace(/\s+/g, '').toLowerCase();
  if (!v) return { ok: false, err: 'ยังไม่ได้กรอก IP' };
  if (!/^[0-9a-f:.]+\*?$/.test(v)) return { ok: false, err: 'มีอักขระที่ไม่ใช่ IP' };
  const oct = n => /^\d{1,3}$/.test(n) && +n <= 255;
  if (/^[0-9.]+$/.test(v)) {
    const p = v.split('.');
    if (p.length !== 4 || !p.every(oct)) return { ok: false, err: 'IPv4 ต้องมี 4 ชุดตัวเลข 0–255 เช่น 49.228.10.55' };
    if (p.some((x => x.length > 1 && x[0] === '0'))) return { ok: false, err: 'ห้ามมี 0 นำหน้า (049 → 49) เพราะระบบตรวจจะไม่มีวันตรงกัน' };
    return { ok: true, value: window.ipNorm(v) };
  }
  if (/^[0-9.]+\*$/.test(v)) {
    if (!/\.\*$/.test(v)) return { ok: false, err: 'ช่วง IPv4 ต้องลงท้ายด้วย .* เช่น 49.228.* (ห้าม 49.22*)' };
    const p = v.slice(0, -2).split('.');
    if (p.length < 1 || p.length > 3 || !p.every(oct)) return { ok: false, err: 'ช่วงต้องเป็น 1–3 ชุดตัวเลข แล้วตาม .*' };
    if (p.some((x => x.length > 1 && x[0] === '0'))) return { ok: false, err: 'ห้ามมี 0 นำหน้า' };
    const val = p.map((x => String(+x))).join('.') + '.*';
    return { ok: true, value: val, warn: p.length === 1 ? `${val} กว้างมาก (≈16 ล้าน IP) แนะนำระบุอย่างน้อย 2 ชุด เช่น ${p[0]}.xx.*` : '' };
  }
  const range6 = v.endsWith('*');
  const body = range6 ? v.slice(0, -1) : v;
  if (range6 && !body.endsWith(':')) return { ok: false, err: 'ช่วง IPv6 ต้องลงท้ายด้วย :* เช่น 2405:9800:*' };
  const core = range6 ? body.slice(0, -1) : body;
  if (!core || (core.match(/::/g) || []).length > 1 || !/^[0-9a-f:]+$/.test(core) || /:::/.test(core)) return { ok: false, err: 'รูปแบบ IPv6 ไม่ถูกต้อง' };
  const groups = core.split(':').filter(Boolean);
  if (!groups.length || groups.length > 8 || groups.some((g => g.length > 4))) return { ok: false, err: 'IPv6 แต่ละกลุ่มมีได้ไม่เกิน 4 ตัว และไม่เกิน 8 กลุ่ม' };
  if (range6) return { ok: true, value: groups.map((g => g.replace(/^0+(?=.)/, ''))).join(':') + ':*', warn: groups.length < 2 ? 'ช่วง IPv6 นี้กว้างมาก' : '' };
  if (!core.includes('::') && groups.length !== 8) return { ok: false, err: 'IPv6 เต็มต้องมี 8 กลุ่ม หรือใช้ :: ย่อ' };
  const n = window.ipNorm(core);
  if (n.split(':').length !== 8) return { ok: false, err: 'รูปแบบ IPv6 ไม่ถูกต้อง' };
  return { ok: true, value: n };
};

window.serverNow = function() {
  return new Date(Date.now() + (window._srvOffset || 0));
};

const DB_KEY = 'sb_publishable_QdsFUuxSvN0V07H4jMPdIw_6BBHSZGS';

window.k36Secret = async function(key, value) {
  try {
    const tok = window.k36Token();
    if (!tok) return null;
    const set = arguments.length > 1;
    const {data: data, error: error} = await appDB.rpc(set ? 'k36_secret_set' : 'k36_secret_get', set ? { p_token: tok, p_key: key, p_value: value } : { p_token: tok, p_key: key });
    return error ? null : data;
  } catch (e) {
    return null;
  }
};

window.k36Token = function() {
  try {
    return sessionStorage.getItem('k36_tok') || '';
  } catch (e) {
    return '';
  }
};

window.k36SetToken = function(t) {
  try {
    if (t) sessionStorage.setItem('k36_tok', String(t)); else sessionStorage.removeItem('k36_tok');
    sessionStorage.removeItem('k36_hdr');
  } catch (e) {}
  window._k36ProbeP = null;
  window._k36ProbeFailAt = 0;
  window.k36RtReset();
  if (t) window.k36Probe();
};

// ================================================================
// บัตร realtime: realtime แนบ x-k36-token ไม่ได้ → แลกโทเค็นเป็น JWT ผ่าน Edge Function k36-rt-ticket
// ใช้กับ realtime อย่างเดียว · อ่าน/เขียนปกติยังใช้ x-k36-token (แลกไม่ได้ = เสียแค่อัปเดตสด)
// supabase-js เรียก k36RtToken เองตอนต่อช่องและทุก ~25 วิ → ต่ออายุ/ลองใหม่ได้เองโดยไม่ต้องตั้ง timer
// ================================================================
window._k36Rt = { tok: '', jwt: '', exp: 0, p: null, waitUntil: 0 };
// ส่งบัตรล่าสุดให้ช่องที่ต่ออยู่ · supabase-js ไม่ส่งให้ช่องที่ "กำลังต่อ" พอดี → ช่องนั้นจะเงียบตลอด จึงส่งซ้ำให้อีกรอบ
window.k36RtApply = async function() {
  if (!window.appDB) return;
  const rt = appDB.realtime;
  try {
    await rt.setAuth();
    if (!rt.channels.some((c => c.state === 'joining'))) return;
    setTimeout((() => {
      rt.accessTokenValue = null;   // ล้างค่าที่จำไว้ ไม่งั้นไลบรารีเห็นว่าบัตรเดิมแล้วไม่ส่ง
      rt.setAuth().catch((() => {}));
    }), 5e3);
  } catch (e) {}
};
window.k36RtReset = function() {
  window._k36Rt = { tok: '', jwt: '', exp: 0, p: null, waitUntil: 0 };
  try { sessionStorage.removeItem('k36_rt'); } catch (e) {}
  window.k36RtApply();
};
window.k36RtToken = async function() {
  const tok = window.k36Token();
  if (!tok) return DB_KEY;
  if (window._k36Rt.tok !== tok) {
    let c = null;
    try { c = JSON.parse(sessionStorage.getItem('k36_rt') || 'null'); } catch (e) {}
    const ok = c && c.tok === tok && c.jwt;
    window._k36Rt = { tok: tok, jwt: ok ? c.jwt : '', exp: ok ? c.exp : 0, p: null, waitUntil: 0 };
  }
  const R = window._k36Rt;
  const left = () => R.exp - Date.now();
  if (left() < 10 * 60e3 && !R.p && Date.now() >= R.waitUntil) {
    R.p = (async () => {
      try {
        const res = await fetch(DB_URL + '/functions/v1/k36-rt-ticket', { method: 'POST', headers: { apikey: DB_KEY, 'x-k36-token': tok } });
        const j = await res.json().catch((() => ({})));
        if (res.status === 401 && j.error === 'token_invalid') {
          R.waitUntil = Infinity;   // โทเค็นใบนี้ใช้ไม่ได้แล้ว ไม่ต้องลองอีก
          R.jwt = '';
          R.exp = 0;
          if (window._k36Rt === R) window.k36SessionDead();
          return;
        }
        if (!res.ok || !j.jwt) throw new Error('HTTP ' + res.status);
        R.jwt = j.jwt;
        R.exp = Date.now() + j.ttl * 1e3;
        if (window._k36Rt !== R) return;   // ออกจากระบบ / เปลี่ยนคนไปแล้วระหว่างรอ
        try { sessionStorage.setItem('k36_rt', JSON.stringify({ tok: tok, jwt: R.jwt, exp: R.exp })); } catch (e) {}
        window.k36RtApply();
      } catch (e) {
        R.waitUntil = Date.now() + 15e3 + Math.random() * 45e3;   // สุ่มเวลา กันทุกเครื่องลองพร้อมกัน
        console.warn('[realtime] แลกบัตรไม่สำเร็จ จะลองใหม่เอง', e && e.message || e);
      } finally {
        R.p = null;
      }
    })();
  }
  // ยังไม่มีบัตรที่ใช้ได้ → รอสั้น ๆ (มาช้ากว่านี้ k36RtApply ด้านบนจะอัปเดตช่องที่ต่อไปแล้วให้)
  if (left() < 60e3 && R.p) await Promise.race([ R.p, new Promise((r => setTimeout(r, 4e3))) ]);
  return left() > 0 ? R.jwt : DB_KEY;
};

// โทเค็นถูกยกเลิก (ออกจากระบบ / ถูกเตะ) หรือครบ 30 วัน: true เฉพาะเมื่อเซิร์ฟเวอร์ยืนยัน · เน็ตสะดุด = false
window.k36TokenDead = async function() {
  const tok = window.k36Token();
  if (!tok) return false;
  try {
    const res = await fetch(DB_URL + '/rest/v1/rpc/k36_ping', {
      method: 'POST',
      headers: { apikey: DB_KEY, 'Content-Type': 'application/json', 'x-k36-token': tok },
      body: '{}',
      signal: AbortSignal.timeout(5e3)
    });
    const j = res.ok ? await res.json() : null;
    return !!(j && j.hdr === true && j.uid === false);
  } catch (e) {
    return false;
  }
};
window.k36SessionDead = function() {
  if (window._k36DeadShown || !currentUser || !currentUser.id) return;
  window._k36DeadShown = true;
  Swal.fire({
    icon: 'warning',
    title: 'ต้องล็อกอินใหม่',
    text: 'การล็อกอินนี้หมดอายุ หรือถูกให้ออกจากระบบแล้ว',
    allowOutsideClick: false,
    allowEscapeKey: false,
    confirmButtonText: 'ตกลง'
  }).then((() => logout()));
};

window.k36Probe = function() {
  const tok = window.k36Token();
  if (!tok) return Promise.resolve(false);
  try {
    if (sessionStorage.getItem('k36_hdr') === tok.slice(0, 12)) return Promise.resolve(true);
  } catch (e) {}
  if (window._k36ProbeP) return window._k36ProbeP;
  if (Date.now() - (window._k36ProbeFailAt || 0) < 15e3) return Promise.resolve(false);
  const p = (async () => {
    try {
      const res = await fetch(DB_URL + '/rest/v1/rpc/k36_ping', {
        method: 'POST',
        headers: { apikey: DB_KEY, Authorization: 'Bearer ' + DB_KEY, 'Content-Type': 'application/json', 'x-k36-token': tok },
        body: '{}'
      });
      const j = res.ok ? await res.json() : null;
      if (j && j.hdr === true && j.uid === true) {
        try { sessionStorage.setItem('k36_hdr', tok.slice(0, 12)); } catch (e) {}
        return true;
      }
    } catch (e) {}
    window._k36ProbeP = null;
    window._k36ProbeFailAt = Date.now();
    return false;
  })();
  window._k36ProbeP = p;
  return p;
};

// ตารางที่ต้องแนบ x-k36-token ทุก request (อ่าน+เขียน) เพื่อให้ RLS token-gate ทำงาน
// หมายเหตุ: ไม่ใส่ 'settings' / 'schedules' เพราะอาจต้องอ่านก่อนล็อกอิน (ตอนยังไม่มี token)
window.K36_GATED = window.K36_GATED || ['users','fines','transaction_daily_summary',
  'telegram_links','telegram_groups','system_logs','leave_requests','leave_logs',
  'image_gallery','scheduled_tasks','external_sheets','staff_records','staff_record_logs',
  'discord_voice_logs','adjust_groups','adjust_refs','chatcount_rounds',
  'chatcount_schedules','chatcount_settings',
  // tier 2 — ตารางที่เว็บอ่านด้วย (จะ token-gate ฝั่ง DB คู่กัน)
  'schedules','user_ip_logs','bell_history','bell_presence','break_logs','tg_case_logs',
  'chatcount_answers','chatcount_preview','oa_actions','oa_replies','oa_typos','oa_views',
  'spell_words','tts_logs','settings'];

// ================================================================
// จดว่าเพิ่งเขียนอะไรลงฐานข้อมูล → แนบไปกับ broadcast 'duty-updates' ให้จออื่นดึงเฉพาะส่วนที่เปลี่ยน
// (เดิมบอกแค่ "มีอะไรเปลี่ยน" ทุกจอที่เปิดหน้าจัดหน้าที่จึงโหลดใหม่ ~50 คำขอทุกครั้งที่มีคนบันทึก)
// ส่งแค่ "ชื่อคีย์" ไม่ส่งข้อมูล — จออื่นไปอ่านจากฐานข้อมูลเองตามสิทธิ์
// ================================================================
window._k36Wrote = { keys: new Set, fullAt: 0 };
window.k36NoteWrite = function(tbl, method, url, body) {
  const W = window._k36Wrote;
  if (tbl === 'leave_requests' || tbl === 'scheduled_tasks') { W.fullAt = Date.now(); return; }
  if (tbl !== 'settings') return;
  let keys = null;
  try {
    if (method === 'POST') keys = [].concat(JSON.parse(body)).map((r => r.key));
    else {
      const f = new URL(url).searchParams.getAll('key');
      if (f.length === 1 && f[0].startsWith('eq.')) keys = [ f[0].slice(3) ];
    }
  } catch (e) {}
  if (!keys || keys.some((k => typeof k !== 'string'))) { W.fullAt = Date.now(); return; }   // อ่านไม่ออก → ให้จออื่นโหลดทั้งหมดแบบเดิม
  keys.forEach((k => { if (/^(duty_|roster_|break_web_groups$)/.test(k)) W.keys.add(k); }));
};
window.k36TakeWrites = function() {
  const W = window._k36Wrote, full = Date.now() - W.fullAt < 6e4, keys = [ ...W.keys ];
  window._k36Wrote = { keys: new Set, fullAt: 0 };
  return full || !keys.length || keys.length > 60 ? {} : { keys: keys };   // {} = โหลดใหม่ทั้งหมดแบบเดิม
};

window.k36Fetch = async function(input, init) {
  let wrote = null, plain;
  try {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    const method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
    const m = url.match(/\/rest\/v1\/([a-zA-Z0-9_]+)/);
    const tbl = m ? m[1] : '';
    // เดิม: แนบ token เฉพาะ write ของ users/settings — คงพฤติกรรมเดิมไว้
    const legacyWrite = (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS'
      && (url.indexOf('/rest/v1/users') !== -1 || url.indexOf('/rest/v1/settings') !== -1));
    // ใหม่: แนบ token ทุก method ให้ตารางในลิสต์ K36_GATED (รองรับ token-gate ฝั่งอ่าน)
    const gatedTable = (tbl && window.K36_GATED.indexOf(tbl) !== -1);
    const store = url.indexOf('/storage/v1/object') !== -1 && url.indexOf('/storage/v1/object/public/') === -1;
    if (legacyWrite || gatedTable || store) {
      const tok = window.k36Token();
      // แนบ token เสมอเมื่อมี (ไม่รอ probe) เพื่อให้ RLS token-gate ฝั่งอ่านทำงานแน่นอน
      if (tok) {
        const h = new Headers((init && init.headers) || {});
        h.set('x-k36-token', tok);
        if (store) plain = init;
        init = Object.assign({}, init || {}, { headers: h });
      }
    }
    if (tbl && (method === 'POST' || method === 'PATCH' || method === 'DELETE')) wrote = [ tbl, method, url, init && init.body ];
  } catch (e) {}
  let res;
  try {
    res = await fetch(input, init);
  } catch (e) {
    if (plain === undefined) throw e;
    res = await fetch(input, plain);
  }
  if (wrote && res.ok) window.k36NoteWrite(...wrote);
  return res;
};

window.k36GateFallbackOk = function(err) {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '');
  return [ '28000', '42883', '42501', 'PGRST202', 'PGRST203' ].includes(code) || msg.includes('K36_AUTH') || msg.includes('Could not find the function');
};

window.canPerm = function(permId) {
  return typeof window.hasUserPerm === 'function' && window.hasUserPerm(permId);
};

let appDB;

let currentUser = {};

// รายการเว็บทั้งระบบมาจาก ตั้งค่าระบบ → รายการเว็บ (SETTINGS.team_list = [{name, system}]) ที่เดียว
// TEAM_LIST ถูกเติมโดย loadTeamList() — อ้างอิงเดิมยังใช้ได้เพราะแก้ในตัว array เดิม
let TEAM_LIST = [];
window.TEAM_LIST = TEAM_LIST; // อ้างอิงตัวเดียวกัน (แก้ในตัว array เสมอ)
window.TEAM_DEFS = null;
window.loadTeamList = function() {
  const S = typeof SETTINGS !== 'undefined' && SETTINGS ? SETTINGS : {};
  let arr = null;
  try { arr = JSON.parse(S.team_list || 'null'); } catch (e) { arr = null; }
  if (!Array.isArray(arr)) {
    // ยังไม่ได้โหลดจากฐานข้อมูล → ใช้ค่าที่จำไว้ในเครื่องก่อน
    try { arr = JSON.parse(localStorage.getItem('k36_team_list') || 'null'); } catch (e) { arr = null; }
  } else {
    try { localStorage.setItem('k36_team_list', S.team_list); } catch (e) {}
  }
  if (!Array.isArray(arr)) arr = [];
  // emoji = จุดสีประจำเว็บ (ตั้งที่ ตั้งค่าระบบ → รายการเว็บ) — เก็บเฉพาะเว็บที่มีช่องนี้แล้ว (ไม่มี = ยังไม่เคยตั้งที่นี่ → ใช้ค่าเดิมจากหน้านับแชท)
  window.TEAM_DEFS = arr.filter((t => t && String(t.name || '').trim())).map((t => { const o = { name: String(t.name).trim(), system: String(t.system || '').trim(), aliases: String(t.aliases || '').trim() }; if (t.emoji !== undefined && t.emoji !== null) o.emoji = String(t.emoji).trim(); return o; }));
  TEAM_LIST.length = 0;
  window.TEAM_DEFS.forEach((t => TEAM_LIST.push(t.name)));
  return window.TEAM_DEFS;
};
// จุดสีเริ่มต้นของเว็บเดิม (ใช้กับเว็บที่ยังไม่เคยตั้งสีที่ไหนเลย) — ชุดเดียวกับบอท botlink
window.TEAM_EMOJI_DEFAULTS = { Jun88: '🔵', MK8: '⚫️', PG688: '🟣', F168: '🟠', JL69: '🟡', NM9: '🔴', VV72: '🔘', TH26: '🟤', K188: '🩷', BT678: '⚪️' };
// จุดสีของเว็บ: 1) ตั้งค่าระบบ → รายการเว็บ  2) ค่าเดิมในหน้านับแชท (ccWebs = chatcount_settings.webs)  3) ค่าเริ่มต้น
// คืน '' = ไม่มีสี (ตั้งว่างไว้)
// ---- กัน Discord ID / Telegram ID ซ้ำกับพนักงานคนอื่น (บอท botlink จับตัวคนด้วย 2 ค่านี้ — ซ้ำ = แจ้งพัก/สีชื่อไปผิดคน)
// คืนข้อความเตือน (ซ้ำ) หรือ '' (ไม่ซ้ำ / ว่าง) · excludeId = id ของคนที่กำลังแก้ (ไม่นับตัวเอง)
window.K36_ID_LABEL = { discord_id: 'Discord ID', telegram_id: 'Telegram ID' };
window.k36IdDupMessage = async function(fields, excludeId) {
  const msgs = [];
  for (const f of Object.keys(fields || {})) {
    const v = String(fields[f] == null ? '' : fields[f]).trim();
    if (!v || !window.K36_ID_LABEL[f]) continue;
    let owners = null;
    try {
      // อ่านจากฐานข้อมูลสด (แอดมินหลายคนแก้พร้อมกันได้ — รายชื่อในเครื่องอาจเก่า)
      const { data, error } = await appDB.from('users').select('id, username').eq(f, v);
      if (error) throw error;
      owners = data || [];
    } catch (e) {
      owners = (typeof GLOBAL_USER_LIST !== 'undefined' ? GLOBAL_USER_LIST : []).filter((u => String(u[f] == null ? '' : u[f]).trim() === v));
    }
    const names = owners.filter((u => String(u.id) !== String(excludeId == null ? '' : excludeId))).map((u => u.username || ('#' + u.id)));
    if (names.length) msgs.push(`${window.K36_ID_LABEL[f]} นี้เป็นของ ${names.join(', ')} อยู่แล้ว ตรวจให้แน่ใจว่าใส่ถูกคน`);
  }
  return msgs.join('\n');
};
window.teamEmoji = function(name, ccWebs) {
  if (!window.TEAM_DEFS) window.loadTeamList();
  const n = String(name || '').trim(), lo = n.toLowerCase();
  const t = (window.TEAM_DEFS || []).find((x => x.name === n)) || (window.TEAM_DEFS || []).find((x => x.name.toLowerCase() === lo));
  if (t && t.emoji !== undefined) return t.emoji;
  const w = (Array.isArray(ccWebs) ? ccWebs : []).find((x => x && typeof x === 'object' && String(x.name || '').trim().toLowerCase() === lo));
  if (w) return String(w.emoji || '').trim();
  return window.TEAM_EMOJI_DEFAULTS[n] || '';
};
// โหลดรายการเว็บจากฐานข้อมูลโดยตรง (ไม่ต้องรอหน้าแดชบอร์ด) — เรียกตอนเปิดแอปและก่อนเปิดทุกหน้า
window._teamListLoaded = null;
window.ensureTeamList = function(force) {
  if (!force && window._teamListLoaded) return window._teamListLoaded;
  if (!window.appDB) { window.loadTeamList(); return Promise.resolve(); }
  window._teamListLoaded = (async () => {
    try {
      const { data } = await appDB.from('settings').select('value').eq('key', 'team_list').maybeSingle();
      let val = data && data.value ? data.value : '';
      if (!val && !window._teamSeeded) {
        // ย้ายข้อมูลครั้งเดียว: ยังไม่เคยมี team_list → บันทึกรายการเว็บเดิมลงฐานข้อมูล แล้วอ่านจาก settings ตลอด
        window._teamSeeded = true;
        val = JSON.stringify([ [ 'Jun88', 'K36' ], [ 'MK8', 'K36' ], [ 'F168', 'WG' ], [ 'PG688', 'TCG' ], [ 'JL69', 'TCG' ], [ 'NM9', 'TCG' ], [ 'VV72', 'K36' ], [ 'TH26', 'K36' ], [ 'BT678', 'K36' ], [ 'K188', 'K36' ] ].map((([ name, system ]) => ({ name: name, system: system }))));
        try { await appDB.from('settings').upsert([ { key: 'team_list', value: val } ]); } catch (e) { console.warn('seed team_list', e); }
      }
      if (val && typeof SETTINGS !== 'undefined') SETTINGS.team_list = val;
    } catch (e) { console.warn('ensureTeamList', e); }
    const before = TEAM_LIST.join('|');
    window.loadTeamList();
    if (before !== TEAM_LIST.join('|') && before) window.teamsChanged();
    if (typeof window.subscribeShiftChanges === 'function') window.subscribeShiftChanges(); // realtime กะ/เว็บ ทุกหน้า ไม่ต้องรอแดชบอร์ด
  })();
  return window._teamListLoaded;
};
try { window.loadTeamList(); } catch (e) {} // ใช้ค่าที่จำไว้ในเครื่องทันที
// ตัวย่อ/ชื่อเรียกอื่นของเว็บ (ใช้จับท้ายยูสพนักงาน และคอลัมน์แบรนด์ของ TCG) — ตั้งได้ที่ ตั้งค่าระบบ → รายการเว็บ
// ถ้าเว็บไหนยังไม่ได้ตั้ง ใช้ค่าเดิมที่เคยฝังในโค้ด เพื่อให้กติกาเหมือนเดิม
window.TEAM_ALIAS_DEFAULTS = { PG688: 'pg, pgsoft, pg soft, pg-soft, pgslot, pg slot', JL69: 'jl, jili, jiligames, jili games, jili gaming', NM9: 'nm', VV72: 'vv', Jun88: 'jun', MK8: 'mk', BT678: 'bt' };
window.teamAliases = function(name) {
  if (!window.TEAM_DEFS) window.loadTeamList();
  const t = window.TEAM_DEFS.find((x => x.name === name));
  const raw = t && t.aliases ? t.aliases : (window.TEAM_ALIAS_DEFAULTS[name] || '');
  const out = [ String(name).toLowerCase() ];
  String(raw).split(/[,\n;]+/).map((a => a.trim().toLowerCase())).filter(Boolean).forEach((a => { if (!out.includes(a)) out.push(a); }));
  return out;
};
window.teamAliasMap = function() { const o = {}; (window.TEAM_DEFS || []).forEach((t => { o[t.name] = window.teamAliases(t.name); })); return o; };
window.teamSystem = name => { if (!window.TEAM_DEFS) window.loadTeamList(); const t = window.TEAM_DEFS.find((x => x.name === name)); return t ? t.system : ''; };
// <select data-team-options data-team-all="ทุกเว็บ" data-team-all-value="all" data-team-blank="— เลือก —" data-team-extra="v|label;;v|label" data-team-sort="1" data-team-upper="1">
window.teamOptionsHtml = function(opts) {
  opts = opts || {};
  const esc = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  let list = TEAM_LIST.slice();
  if (opts.sort) list.sort(((a, b) => a.localeCompare(b)));
  let h = '';
  if (opts.blank !== undefined) h += `<option value="">${esc(opts.blank)}</option>`;
  if (opts.all !== undefined) h += `<option value="${esc(opts.allValue !== undefined ? opts.allValue : 'all')}">${esc(opts.all)}</option>`;
  if (opts.pre) h += opts.pre;
  h += list.map((t => `<option value="${esc(opts.upper ? t.toUpperCase() : t)}">${esc(t)}</option>`)).join('');
  if (opts.extra) h += opts.extra.split(';;').map((x => { const i = x.indexOf('|'); return `<option value="${esc(i < 0 ? x : x.slice(0, i))}">${esc(i < 0 ? x : x.slice(i + 1))}</option>`; })).join('');
  return h;
};
window.applyTeamOptions = function(root) {
  (root || document).querySelectorAll('select[data-team-options]').forEach((sel => {
    const d = sel.dataset, keep = sel.value;
    sel.innerHTML = window.teamOptionsHtml({ all: d.teamAll, allValue: d.teamAllValue, blank: d.teamBlank, pre: d.teamPre, extra: d.teamExtra, sort: d.teamSort === '1', upper: d.teamUpper === '1' });
    if (keep && [ ...sel.options ].some((o => o.value === keep))) sel.value = keep;
  }));
};
window.teamsChanged = function() {
  window.loadTeamList();
  window.applyTeamOptions();
  const call = fn => { if (typeof window[fn] === 'function') { try { const r = window[fn](); if (r && r.catch) r.catch((() => {})); } catch (e) {} } };
  const pg = window._currentPageName || '';
  call('populateTeamSelects');
  if (pg === 'dashboard') { call('renderTeamList'); call('renderQuotaSettings'); call('refreshTimeSlots'); call('_myTodayRefresh'); call('renderUserTableDirectly'); }
  else if (pg === 'roster') call('initRoster');
  else if (pg === 'summary') call('renderSummaryDashboard');
  else if (pg === 'sheet') call('initCalculator');
  else if (pg === 'gallery') call('fetchGalleryImages');
  else if (pg === 'breaktable') call('btRender');
  else if (pg === 'telegram') call('initTelegramApp');
  else if (pg === 'od_config') call('odCfg_renderWebs');
  window.dispatchEvent(new CustomEvent('k36:teams-changed'));
};

// ================================================================
// กะการทำงาน (ศูนย์กลาง) — settings.shifts
// [{ id:'กะเช้า', label:'กะเช้า', short:'เช้า', order:1, color:'#f59e0b', icon:'wb_sunny', pages:{...}, active:true }]
// id = รหัสภายใน (ไม่เปลี่ยน ใช้ในข้อมูลทุกตาราง) · label = ชื่อแสดง (เปลี่ยนได้)
// เวลาเข้า-เลิกงานเก็บที่ settings.open_time_<suffix> / close_time_<suffix> (suffix = id ตัด "กะ" หน้า)
// ================================================================
// =====================================================================
//  รายการแผนก (SETTINGS.departments) — ที่เดียวที่กำหนดว่ามีแผนกไหน
//  [{ id, label, kind:'ops'|'trainer'|'other', mode:'am'|'od', family:<id ของแผนกปฏิบัติการ>, multi, perm:'am'|'od'|'trainer'|'' , order }]
//   - id = รหัสที่ใช้เป็นคีย์ในข้อมูลทุกที่ (users.department, คีย์ settings)  · เปลี่ยนชื่อ = ย้ายคีย์ให้ทั้งระบบ
//   - kind: ops = แผนกปฏิบัติการ (มีเวร/จัดหน้าที่/ล็อกจองพัก) · trainer = ผู้สอน (สังกัด family) · other = อื่นๆ
//   - mode: รูปแบบงานของแผนกปฏิบัติการ (am = แบบ AM, od = แบบ OD) · ผู้สอน/อื่นๆ ใช้ mode ของ family
//   - perm: ชุดสิทธิ์วันหยุดแบบเดิม (leave_am / leave_od / leave_trainer) — แผนกใหม่ใช้ leave_view_<key>
// =====================================================================
window.DEPT_DEFS = [];
window.DEPT_LEGACY_ALIAS = { TRAINER: 'AMQL', TRAINER_AM: 'AMQL', TRAINER_OD: 'ODQL' };
window._deptDefaults = function() {
  return [
    { id: 'AM', label: 'AM', kind: 'ops', mode: 'am', family: 'AM', multi: false, perm: 'am', order: 1 },
    { id: 'OD', label: 'OD', kind: 'ops', mode: 'od', family: 'OD', multi: false, perm: 'od', order: 2 },
    { id: 'AMQL', label: 'ผู้สอน AM', kind: 'trainer', mode: 'am', family: 'AM', multi: false, perm: 'trainer', order: 3 },
    { id: 'ODQL', label: 'ผู้สอน OD', kind: 'trainer', mode: 'od', family: 'OD', multi: true, perm: 'trainer', order: 4 }
  ];
};
window.loadDeptDefs = function() {
  const S = typeof SETTINGS !== 'undefined' && SETTINGS ? SETTINGS : {};
  let arr = null;
  try { arr = JSON.parse(S.departments || 'null'); } catch (e) { arr = null; }
  if (!Array.isArray(arr) || !arr.length) {
    try { arr = JSON.parse(localStorage.getItem('k36_departments') || 'null'); } catch (e) { arr = null; }
  } else {
    try { localStorage.setItem('k36_departments', S.departments); } catch (e) {}
  }
  if (!Array.isArray(arr) || !arr.length) {
    // ย้ายจาก custom_departments เดิม: AM/OD/AMQL/ODQL = ค่าเดิม · ที่เหลือ = อื่นๆ (เดา family จากคำขึ้นต้น)
    let legacy = [];
    try { legacy = JSON.parse(S.custom_departments || '[]'); } catch (e) { legacy = []; }
    const base = window._deptDefaults();
    const known = new Set(base.map((d => d.id)));
    (Array.isArray(legacy) ? legacy : []).map((x => String(x || '').trim().toUpperCase())).filter((x => x && !known.has(x) && x !== 'TRAINER')).forEach(((x, i) => {
      const fam = /^OD/.test(x) ? 'OD' : 'AM';
      base.push({ id: x, label: x, kind: /QL$/.test(x) ? 'trainer' : 'other', mode: fam === 'OD' ? 'od' : 'am', family: fam, multi: false, perm: '', order: base.length + 1 });
    }));
    arr = base;
  }
  const list = arr.map(((d, i) => ({
    id: String(d.id || '').trim().toUpperCase(),
    label: String(d.label || d.id || '').trim(),
    kind: [ 'ops', 'trainer', 'other' ].includes(d.kind) ? d.kind : 'other',
    mode: d.mode === 'od' ? 'od' : d.mode === 'am' ? 'am' : '',
    family: String(d.family || '').trim().toUpperCase(),
    multi: !!d.multi,
    perm: [ 'am', 'od', 'trainer' ].includes(d.perm) ? d.perm : '',
    order: typeof d.order === 'number' ? d.order : i + 1
  }))).filter((d => d.id));
  list.sort(((a, b) => a.order - b.order));
  // family/mode ให้สมบูรณ์: ops → family = ตัวเอง · ผู้สอน/อื่นๆ → ตาม family (ถ้าว่าง = แผนกปฏิบัติการแรก) · mode ตาม family
  const ops = list.filter((d => d.kind === 'ops'));
  list.forEach((d => {
    if (d.kind === 'ops') { d.family = d.id; if (!d.mode) d.mode = 'am'; return; }
    if (!list.some((x => x.id === d.family && x.kind === 'ops'))) d.family = ops.length ? ops[0].id : '';
    const f = list.find((x => x.id === d.family));
    d.mode = f ? f.mode : d.mode || 'am';
  }));
  window.DEPT_DEFS = list;
  return list;
};
window.getDepts = function(kind) { if (!window.DEPT_DEFS.length) window.loadDeptDefs(); return kind ? window.DEPT_DEFS.filter((d => d.kind === kind)) : window.DEPT_DEFS.slice(); };
window.getDeptIds = function(kind) { return window.getDepts(kind).map((d => d.id)); };
window.getDeptById = function(id) { if (!window.DEPT_DEFS.length) window.loadDeptDefs(); return window.DEPT_DEFS.find((d => d.id === id)) || null; };
window.isDeptId = function(id) { return !!window.getDeptById(id); };
// ทำรหัสแผนกให้เป็นมาตรฐาน: ว่าง → แผนกปฏิบัติการแรก · ชื่อเก่า (TRAINER ฯลฯ) → รหัสจริง · พิมพ์เล็ก → พิมพ์ใหญ่
window.normDept = function(raw) {
  let d = String(raw || '').trim().toUpperCase();
  if (!d) return window.defaultDeptId();
  if (window.DEPT_LEGACY_ALIAS[d] && window.isDeptId(window.DEPT_LEGACY_ALIAS[d])) return window.DEPT_LEGACY_ALIAS[d];
  return d;
};
window.defaultDeptId = function() { const o = window.getDepts('ops'); return o.length ? o[0].id : (window.DEPT_DEFS[0] ? window.DEPT_DEFS[0].id : 'AM'); };
window.deptLabel = function(id) { const d = window.getDeptById(window.normDept(id)); return d ? d.label : String(id || ''); };
window.deptKind = function(id) { const d = window.getDeptById(window.normDept(id)); return d ? d.kind : 'other'; };
window.deptIsOps = function(id) { return window.deptKind(id) === 'ops'; };
window.deptIsTrainer = function(id) { return window.deptKind(id) === 'trainer'; };
window.deptFamily = function(id) { const n = window.normDept(id); const d = window.getDeptById(n); return d ? d.family || n : n; };
window.deptMode = function(id) { const d = window.getDeptById(window.normDept(id)); return d ? d.mode || 'am' : (/^OD/.test(String(id || '').toUpperCase()) ? 'od' : 'am'); };
window.deptMulti = function(id) { const d = window.getDeptById(window.normDept(id)); return !!(d && d.multi); };
window.deptPerm = function(id) { const d = window.getDeptById(window.normDept(id)); return d ? d.perm : ''; };
window.deptPermKey = function(id) { return String(window.normDept(id)).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, ''); };
// แผนกเดียวกันหรือสังกัดกัน (เช่น ผู้สอน AM เห็น AM)
window.deptSameFamily = function(a, b) { return window.deptFamily(a) === window.deptFamily(b); };
// แผนกปฏิบัติการตาม mode (AM-style / OD-style) ตัวแรก
window.opsDeptByMode = function(mode) { const d = window.getDepts('ops').find((x => x.mode === mode)); return d ? d.id : ''; };
// คีย์ตารางเว็บเสริมของแผนกแบบหลายเว็บ (ODQL ใช้คีย์เดิม · แผนกอื่นแยกตามรหัส)
window.dutyMultiSupKey = function(dept, date, shift) { const d = window.normDept(dept); return d === 'ODQL' ? `duty_odql_sup_${date}_${shift}` : `duty_multi_sup_${d}_${date}_${shift}`; };
// สิทธิ์วันหยุดของแผนก: [ดู, จัดการ] — แผนกเดิมใช้ชุด leave_am/od/trainer · แผนกใหม่ใช้ leave_view_<key>/leave_manage_<key>
window.leavePermIdsOf = function(d) {
  if (d === 'SPECIAL') return [ 'leave_new', 'leave_manage_new' ];
  const n = window.normDept(d), pm = window.deptPerm(n);
  if (pm === 'am') return [ 'leave_am', 'leave_manage_am' ];
  if (pm === 'od') return [ 'leave_od', 'leave_manage_od' ];
  if (pm === 'trainer') return [ 'leave_trainer', 'leave_manage_trainer' ];
  const k = window.deptPermKey(n);
  return [ `leave_view_${k}`, `leave_manage_${k}` ];
};
window.deptTextClass = function(id) { const m = window.deptMode(id), k = window.deptKind(id); return k === 'trainer' ? 'text-indigo-400' : m === 'od' ? 'text-pink-400' : k === 'ops' ? 'text-blue-400' : 'text-teal-400'; };
window.deptOptionsHtml = function(opts) {
  opts = opts || {};
  const esc = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  let list = window.getDepts(opts.kind || '');
  if (opts.family) list = list.filter((d => d.family === opts.family));
  let h = '';
  if (opts.blank !== undefined) h += `<option value="">${esc(opts.blank)}</option>`;
  if (opts.all !== undefined) h += `<option value="${esc(opts.allValue !== undefined ? opts.allValue : 'all')}">${esc(opts.all)}</option>`;
  if (opts.pre) h += opts.pre;
  h += list.map((d => `<option value="${esc(d.id)}">${esc(opts.code ? d.id : d.label)}</option>`)).join('');
  if (opts.extra) h += opts.extra.split(';;').map((x => { const i = x.indexOf('|'); return `<option value="${esc(i < 0 ? x : x.slice(0, i))}">${esc(i < 0 ? x : x.slice(i + 1))}</option>`; })).join('');
  return h;
};
// <select data-dept-options data-dept-all="ทุกแผนก" data-dept-all-value="all" data-dept-blank="…" data-dept-kind="ops" data-dept-code="1" data-dept-extra="v|label">
window.applyDeptOptions = function(root) {
  (root || document).querySelectorAll('select[data-dept-options]').forEach((sel => {
    const d = sel.dataset, keep = sel.value;
    sel.innerHTML = window.deptOptionsHtml({ all: d.deptAll, allValue: d.deptAllValue, blank: d.deptBlank, pre: d.deptPre, extra: d.deptExtra, kind: d.deptKind, code: d.deptCode === '1' });
    if (keep && [ ...sel.options ].some((o => o.value === keep))) sel.value = keep;
  }));
};
window._deptListLoaded = null;
window.ensureDeptList = function(force) {
  if (!force && window._deptListLoaded) return window._deptListLoaded;
  if (!window.appDB) { window.loadDeptDefs(); return Promise.resolve(); }
  window._deptListLoaded = (async () => {
    try {
      const { data } = await appDB.from('settings').select('key,value').in('key', [ 'departments', 'custom_departments' ]);
      (data || []).forEach((r => { if (typeof SETTINGS !== 'undefined') SETTINGS[r.key] = r.value; }));
      if (typeof SETTINGS !== 'undefined' && !SETTINGS.departments && !window._deptSeeded) {
        window._deptSeeded = true;
        window.loadDeptDefs();
        const seed = JSON.stringify(window.DEPT_DEFS);
        SETTINGS.departments = seed;
        try { await appDB.from('settings').upsert([ { key: 'departments', value: seed } ]); } catch (e) { console.warn('seed departments', e); }
      }
    } catch (e) { console.warn('ensureDeptList', e); }
    const before = window.getDeptIds().join('|');
    window.loadDeptDefs();
    if (before && before !== window.getDeptIds().join('|')) window.deptsChanged();
  })();
  return window._deptListLoaded;
};
try { window.loadDeptDefs(); } catch (e) {}
window.deptsChanged = function() {
  window.loadDeptDefs();
  window.applyDeptOptions();
  if (window.applyCustomTimeSlots) try { window.applyCustomTimeSlots(); } catch (e) {}   // รอบเวลาพักผูกกับรหัสแผนก
  const call = fn => { if (typeof window[fn] === 'function') { try { const r = window[fn](); if (r && r.catch) r.catch((() => {})); } catch (e) {} } };
  const pg = window._currentPageName || '';
  call('populateAdminDeptSelects'); call('syncLeaveDeptPermItems');
  if (pg === 'dashboard') { call('renderDeptList'); call('renderQuotaSettings'); call('renderManualTimeSlots'); call('renderUserTableDirectly'); call('renderPermsTable'); call('refreshTimeSlots'); }
  else if (pg === 'roster') call('initRoster');
  else if (pg === 'leave') call('initLeaveTable');
  else if (pg === 'swap') { call('swapRenderDeptButtons'); call('fetchPublicSwapSchedule'); }
  else if (pg === 'breaktable') call('btRender');
  else if (pg === 'staff_record') call('srRenderTopicGroups');
  window.dispatchEvent(new CustomEvent('k36:depts-changed'));
};

window.SHIFT_PAGES = [
  [ 'dashboard', 'ลงเวลาพัก' ], [ 'breaktable', 'ตารางพัก' ], [ 'roster', 'จัดหน้าที่' ], [ 'leave', 'วันหยุด/ลา' ],
  [ 'swap', 'สลับกะ' ], [ 'summary', 'สรุปยอด' ], [ 'users', 'พนักงาน (เลือกกะได้)' ], [ 'discord', 'Discord/บอท' ],
  [ 'fine', 'ใบปรับ' ], [ 'withdrawal', 'รายงานถอน' ], [ 'other', 'หน้าอื่นๆ' ]
];
window._SHIFT_LEGACY = [
  { id: 'กะเช้า', label: 'กะเช้า', short: 'เช้า', order: 1, color: '#f59e0b', icon: 'wb_sunny' },
  { id: 'กะกลาง', label: 'กะกลาง', short: 'กลาง', order: 2, color: '#38bdf8', icon: 'cloud' },
  { id: 'กะดึก', label: 'กะดึก', short: 'ดึก', order: 3, color: '#a78bfa', icon: 'dark_mode' }
];
window.SHIFT_DEFS = null;

window.shiftSuffix = id => String(id || '').replace(/^กะ/, '');
window._shiftNorm = s => {
  const S = typeof SETTINGS !== 'undefined' && SETTINGS ? SETTINGS : {};
  const suf = window.shiftSuffix(s.id);
  const open = S[`open_time_${suf}`] || '', close = S[`close_time_${suf}`] || '';
  const toM = v => { const m = /^(\d{1,2}):(\d{2})/.exec(String(v || '')); return m ? +m[1] * 60 + +m[2] : null; };
  const o = toM(open), c = toM(close);
  const pages = {};
  window.SHIFT_PAGES.forEach((([k]) => { pages[k] = true; })); // ทุกกะขึ้นทุกหน้า
  return {
    id: s.id, label: s.label || s.id, short: s.short || suf, order: +s.order || 0, color: s.color || '#94a3b8', icon: s.icon || 'schedule',
    open: open, close: close, night: o !== null && c !== null ? c <= o : /ดึก/.test(s.id), pages: pages, active: s.active !== false
  };
};

window.loadShiftDefs = function() {
  const S = typeof SETTINGS !== 'undefined' && SETTINGS ? SETTINGS : {};
  let arr = null;
  try { arr = JSON.parse(S.shifts || 'null'); } catch (e) { arr = null; }
  if (!Array.isArray(arr) || !arr.length) {
    // ย้ายจากของเดิม: กะที่มี open_time_ หรือ 3 กะมาตรฐาน
    const sufs = new Set([ 'เช้า', 'กลาง', 'ดึก' ]);
    Object.keys(S).forEach((k => { if (k.startsWith('open_time_')) sufs.add(k.replace('open_time_', '')); }));
    arr = [ ...sufs ].map(((suf, i) => { const L = window._SHIFT_LEGACY.find((x => x.id === 'กะ' + suf)); return L ? Object.assign({}, L) : { id: 'กะ' + suf, label: 'กะ' + suf, short: suf, order: 10 + i, color: '#94a3b8', icon: 'schedule' }; }));
  }
  window.SHIFT_DEFS = arr.map(window._shiftNorm).sort(((a, b) => a.order - b.order));
  window.SHIFT_DEFS.forEach(((s, i) => { s.order = i + 1; }));
  return window.SHIFT_DEFS;
};

window.getShifts = function(page) {
  if (!window.SHIFT_DEFS) window.loadShiftDefs();
  return window.SHIFT_DEFS.filter((s => s.active && (!page || s.pages[page] !== false)));
};
window.getShiftIds = page => window.getShifts(page).map((s => s.id));
window.getShiftById = id => { if (!window.SHIFT_DEFS) window.loadShiftDefs(); return window.SHIFT_DEFS.find((s => s.id === id)) || null; };
window.isShiftId = id => !!window.getShiftById(id);
window.shiftLabel = id => { const s = window.getShiftById(id); return s ? s.label : String(id || ''); };
window.shiftShort = id => { const s = window.getShiftById(id); return s ? s.short : window.shiftSuffix(id); };
window.shiftColor = id => { const s = window.getShiftById(id); return s ? s.color : '#94a3b8'; };
window.shiftIcon = id => { const s = window.getShiftById(id); return s ? s.icon : 'schedule'; };
window.shiftIsNight = id => { const s = window.getShiftById(id); return s ? !!s.night : false; };
window.shiftIsDay = id => { const s = window.getShiftById(id); return s ? !s.night : false; };
window.defaultShiftId = page => { const a = window.getShifts(page); return a.length ? a[0].id : ''; };
// สี Tailwind text-* สำหรับโค้ดเดิมที่ใช้คลาส
window.shiftTextClass = id => { const c = window.shiftColor(id).toLowerCase(); return c === '#f59e0b' ? 'text-orange-500' : c === '#38bdf8' || c === '#60a5fa' ? 'text-blue-500' : c === '#a78bfa' ? 'text-purple-500' : 'text-slate-400'; };
window.shiftOptionsHtml = function(page, opts) {
  opts = opts || {};
  let h = '';
  if (opts.all !== undefined) h += `<option value="${opts.allValue !== undefined ? opts.allValue : 'all'}">${opts.all}</option>`;
  if (opts.blank !== undefined) h += `<option value="">${opts.blank}</option>`;
  window.getShifts(page).forEach((s => { h += `<option value="${s.id}">${opts.short ? s.short : s.label}</option>`; }));
  return h;
};
// เติมตัวเลือกกะให้ <select data-shift-options="page" data-shift-all="ทุกกะ" data-shift-blank="-- เลือก --" data-shift-short="1">
window.applyShiftOptions = function(root) {
  (root || document).querySelectorAll('select[data-shift-options]').forEach((sel => {
    const page = sel.dataset.shiftOptions || '';
    const cur = sel.value;
    const o = {};
    if (sel.dataset.shiftAll !== undefined) { o.all = sel.dataset.shiftAll; if (sel.dataset.shiftAllValue !== undefined) o.allValue = sel.dataset.shiftAllValue; }
    if (sel.dataset.shiftBlank !== undefined) o.blank = sel.dataset.shiftBlank;
    if (sel.dataset.shiftShort !== undefined) o.short = true;
    let extra = '';
    if (sel.dataset.shiftExtra) extra = sel.dataset.shiftExtra.split(';;').map((x => { const i = x.indexOf('|'); return `<option value="${i < 0 ? x : x.slice(0, i)}">${i < 0 ? x : x.slice(i + 1)}</option>`; })).join('');
    sel.innerHTML = window.shiftOptionsHtml(page === 'any' ? '' : page, o) + extra;
    if (cur && [ ...sel.options ].some((x => x.value === cur))) sel.value = cur;
  }));
};

// เมื่อกะเปลี่ยน (เพิ่ม/ลบ/เปลี่ยนชื่อ/เวลา) → โหลด registry ใหม่ แล้วรีเฟรชทุกส่วนของหน้าที่เปิดอยู่
window.shiftsChanged = function(opts) {
  opts = opts || {};
  window.loadShiftDefs();
  if (window.applyCustomTimeSlots) try { window.applyCustomTimeSlots(); } catch (e) {}
  if (window.clearSettingCache) try { window.clearSettingCache(); } catch (e) {}
  window.applyShiftOptions();
  const call = (fn, ...a) => { if (typeof window[fn] === 'function') { try { const r = window[fn](...a); if (r && r.catch) r.catch((() => {})); } catch (e) { console.warn('shiftsChanged', fn, e); } } };
  const pg = window._currentPageName || '';
  if (pg === 'dashboard') {
    if (!opts.skipPanel) call('renderOperatingHours');
    call('renderManualTimeSlots'); call('renderQuotaSettings'); call('fastRecalculateStats'); call('renderUserTableDirectly');
    call('refreshTimeSlots'); call('_myTodayRefresh');
  } else if (pg === 'roster') call('initRoster');
  else if (pg === 'breaktable') call('initBreakTable');
  else if (pg === 'leave') { call('renderLeaveShiftInputs'); call('loadLeaveSettings'); }
  else if (pg === 'swap') { call('swapRenderPairButtons'); call('swapSyncPairUI'); }
  else if (pg === 'summary') call('renderSummaryDashboard');
  else if (pg === 'withdrawal_report') call('_renderShiftSeg');
  else if (pg === 'bell') call('bell_renderShiftButtons');
  else if (pg === 'users') call('renderUserTableDirectly');
  window.dispatchEvent(new CustomEvent('k36:shifts-changed'));
};
// ================================================================
// realtime ตาราง settings แบบกรอง key (ลด Realtime Messages)
// เดิมทุกหน้าฟัง settings ทั้งตาราง → heartbeat ของบอท (vps_stats, botlink_status ฯลฯ) ถูกส่งไปทุกแท็บของทุกคน
// ตอนนี้ Supabase ส่งมาเฉพาะแถวที่ key อยู่ในรายการ (filter key=in.(...)) · INSERT/UPDATE กรองที่เซิร์ฟเวอร์
// DELETE กรองฝั่งเซิร์ฟเวอร์ไม่ได้ → ฟังแยก แล้วกรองในเครื่อง (ลบ settings เกิดน้อยมาก)
// keysFn() คืนรายการ key · รายการเปลี่ยน (ข้ามวัน / กะ / แผนก / วันที่ที่เลือก) → ต่อช่องใหม่เอง
//   เช็คทุก 2 นาที + ตอนกลับมาที่แท็บ + เรียก k36SettingsSubRefresh(name) ได้เอง
// opts.page = true → ผูกกับหน้า (ปิดเองตอนออกจากหน้า)
// ================================================================
window._k36SetSubs = window._k36SetSubs || {};
window._k36SetKeyOk = k => typeof k === 'string' && k.length > 0 && !/[,()"\\\s]/.test(k);
window._k36SetKeys = function(fn) {
  try { return [ ...new Set((fn() || []).filter(window._k36SetKeyOk)) ].sort(); } catch (e) { console.warn('[settings rt] keys', e); return null; }
};
window.k36SettingsSub = function(name, keysFn, handler, opts) {
  opts = opts || {};
  if (!window.appDB || typeof appDB.channel !== 'function') return null;
  const prev = window._k36SetSubs[name];
  if (prev && prev.ch) {
    try { appDB.removeChannel(prev.ch); } catch (e) {}
    if (window._pageSubscriptions) window._pageSubscriptions.delete(prev.ch);
  }
  const keys = window._k36SetKeys(keysFn) || (prev ? prev.keys : []);
  const sub = { name: name, keysFn: keysFn, handler: handler, opts: opts, keys: keys, sig: keys.join('\u0001'), ch: null };
  window._k36SetSubs[name] = sub;
  if (!keys.length) return sub;
  const set = new Set(keys);
  const run = payload => { try { handler(payload); } catch (e) { console.warn('[settings rt]', name, e); } };
  let ch = appDB.channel('k36set-' + name + '-' + Date.now().toString(36));
  if (opts._fallback) {
    // สำรอง: ช่องแบบกรองเชื่อมไม่ได้ → ฟังทั้งตารางแบบเดิม แล้วกรองในเครื่อง (รอบเช็คถัดไปจะลองแบบกรองใหม่)
    sub.fallback = true;
    sub.ch = ch.on('postgres_changes', { event: '*', schema: 'public', table: 'settings' }, (payload => {
      const k = payload && (payload.new && payload.new.key || payload.old && payload.old.key);
      if (k && !set.has(k)) return;
      run(payload);
    })).subscribe();
    if (opts.page && typeof window.registerPageSubscription === 'function') window.registerPageSubscription(sub.ch);
    return sub;
  }
  for (let i = 0; i < keys.length; i += 90) {
    const filter = 'key=in.(' + keys.slice(i, i + 90).join(',') + ')';
    ch = ch.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'settings', filter: filter }, run)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'settings', filter: filter }, run);
  }
  ch = ch.on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'settings' }, (payload => {
    const k = payload && payload.old && payload.old.key;
    if (k && !set.has(k)) return;
    run(payload);
  }));
  sub.ch = ch.subscribe(((status, err) => {
    if (status === 'SUBSCRIBED') { console.log('[settings rt] ' + name + ': ฟังเฉพาะ ' + keys.length + ' key'); return; }
    if (status !== 'CHANNEL_ERROR' || window._k36SetSubs[name] !== sub) return;
    console.warn('[settings rt] ' + name + ': ช่องแบบกรองเชื่อมไม่ได้ → ใช้แบบเดิมชั่วคราว', err && err.message || err || '');
    window.k36SettingsSub(name, keysFn, handler, Object.assign({}, opts, { _fallback: true }));
  }));
  if (opts.page && typeof window.registerPageSubscription === 'function') window.registerPageSubscription(sub.ch);
  return sub;
};
window.k36SettingsSubRefresh = function(name, onlyFallback) {
  Object.keys(window._k36SetSubs).forEach((n => {
    const sub = window._k36SetSubs[n];
    if (!sub || name && n !== name || onlyFallback && !sub.fallback) return;
    // ช่องของหน้า: ออกจากหน้าแล้ว (ถูกปิดไปแล้ว) → ลืมไป ไม่ต่อใหม่
    if (sub.opts.page && !(sub.ch && window._pageSubscriptions && window._pageSubscriptions.has(sub.ch))) {
      delete window._k36SetSubs[n];
      return;
    }
    const keys = window._k36SetKeys(sub.keysFn);
    if (sub.fallback) return window.k36SettingsSub(n, sub.keysFn, sub.handler, Object.assign({}, sub.opts, { _fallback: false }));
    if (keys && keys.join('\u0001') !== sub.sig) window.k36SettingsSub(n, sub.keysFn, sub.handler, sub.opts);
  }));
};
if (!window._k36SetSubTimer) {
  window._k36SetSubTimer = setInterval((() => window.k36SettingsSubRefresh(null, document.hidden)), 2 * 60 * 1e3);
  document.addEventListener('visibilitychange', (() => { if (!document.hidden) window.k36SettingsSubRefresh(); }));
  window.addEventListener('k36:shifts-changed', (() => window.k36SettingsSubRefresh()));
  window.addEventListener('k36:teams-changed', (() => window.k36SettingsSubRefresh()));
}

// realtime: กะ / เว็บ / แผนก เปลี่ยนจากเครื่องอื่น (ทุกหน้า) — ฟังเฉพาะ key เหล่านี้
window._shiftRtSub = null;
window._globalSettingsKeys = function() {
  const S = typeof SETTINGS !== 'undefined' && SETTINGS ? SETTINGS : {};
  if (!window.SHIFT_DEFS) window.loadShiftDefs();
  const sufs = new Set((window.SHIFT_DEFS || []).map((s => window.shiftSuffix(s.id))));
  Object.keys(S).forEach((k => {
    if (k.startsWith('open_time_')) sufs.add(k.slice(10)); else if (k.startsWith('close_time_')) sufs.add(k.slice(11));
  }));
  return [ 'departments', 'team_list', 'shifts', ...[ ...sufs ].flatMap((s => [ `open_time_${s}`, `close_time_${s}` ])) ];
};
// กะใหม่: เวลาเข้า-เลิกของกะนั้นอาจถูกบันทึกก่อน key "shifts" → ตอนนั้นยังไม่อยู่ในรายการฟัง · ดึงมาเองครั้งเดียว
window._reloadShiftTimes = async function() {
  try {
    const { data } = await appDB.from('settings').select('key, value').or('key.like.open_time_*,key.like.close_time_*');
    if (data && typeof SETTINGS !== 'undefined') data.forEach((r => { SETTINGS[r.key] = r.value; }));
  } catch (e) {}
};
window.subscribeShiftChanges = function() {
  if (!window.appDB || window._shiftRtSub) return;
  try {
    window._shiftRtSub = window.k36SettingsSub('global', window._globalSettingsKeys, (payload => {
      const key = payload.new && payload.new.key || payload.old && payload.old.key || '';
      if (key === 'departments') { if (typeof SETTINGS !== 'undefined') { if (payload.new) SETTINGS[key] = payload.new.value; else delete SETTINGS[key]; } if (window._dl && window._dl.dirty) return; return window.deptsChanged(); }
      if (key === 'team_list') { if (typeof SETTINGS !== 'undefined') { if (payload.new) SETTINGS[key] = payload.new.value; else delete SETTINGS[key]; } if (window._tl && window._tl.dirty) return; return window.teamsChanged(); }
      if (key !== 'shifts' && !key.startsWith('open_time_') && !key.startsWith('close_time_')) return;
      if (typeof SETTINGS !== 'undefined') { if (payload.new) SETTINGS[key] = payload.new.value; else delete SETTINGS[key]; }
      if (window._shiftRtT) clearTimeout(window._shiftRtT);
      const _isShifts = key === 'shifts';
      window._shiftRtT = setTimeout((async () => {
        window._shiftRtT = null;
        if (_isShifts) await window._reloadShiftTimes();
        if (window._sm && window._sm.dirty) return window.shiftsChanged({ skipPanel: true });
        window.shiftsChanged();
      }), 300);
    }));
  } catch (e) { console.warn('subscribeShiftChanges', e); }
};

let GLOBAL_USER_LIST = [];

Object.defineProperty(window, 'currentUser', {
  get: function() {
    return currentUser;
  },
  set: function(v) {
    currentUser = v;
  },
  configurable: true,
  enumerable: true
});

Object.defineProperty(window, 'GLOBAL_USER_LIST', {
  get: function() {
    return GLOBAL_USER_LIST;
  },
  set: function(v) {
    GLOBAL_USER_LIST = v;
  },
  configurable: true,
  enumerable: true
});

window.safeSetItem = function(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch (e) {
    console.warn('[safeSetItem] localStorage error:', e);
  }
};

window.safeGetItem = function(key, fallback) {
  try {
    const val = localStorage.getItem(key);
    return val !== null ? val : fallback !== undefined ? fallback : null;
  } catch (e) {
    console.warn('[safeGetItem] localStorage error:', e);
    return fallback !== undefined ? fallback : null;
  }
};

window.escapeHtml = function(s) {
  if (s === undefined || s === null) return '';
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
};

window.escapeAttr = function(s) {
  const t = window.escapeHtml(s);
  if (/^\s*(javascript|data|vbscript):/i.test(String(s || ''))) return '#';
  return t;
};

window.escapeJsAttr = function(s) {
  return window.escapeHtml(String(s === undefined || s === null ? '' : s).replace(/\\/g, '\\\\').replace(/'/g, "\\'"));
};

window.compressImageFile = async function(file, opts) {
  try {
    const o = Object.assign({
      maxDim: 1600,
      quality: .82,
      minBytes: 150 * 1024
    }, opts || {});
    if (!file || !(file instanceof Blob)) return file;
    const type = (file.type || '').toLowerCase();
    if (!type.startsWith('image/') || type === 'image/gif' || type === 'image/svg+xml') return file;
    let bmp;
    try {
      bmp = await createImageBitmap(file);
    } catch (e) {
      return file;
    }
    const scale = Math.min(1, o.maxDim / Math.max(bmp.width, bmp.height));
    if (scale >= 1 && file.size <= o.minBytes) {
      bmp.close && bmp.close();
      return file;
    }
    const w = Math.max(1, Math.round(bmp.width * scale)), h = Math.max(1, Math.round(bmp.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bmp, 0, 0, w, h);
    bmp.close && bmp.close();
    const outType = o.outType || (type === 'image/png' ? 'image/png' : type === 'image/webp' ? 'image/webp' : 'image/jpeg');
    const blob = await new Promise((res => canvas.toBlob(res, outType, outType === 'image/png' ? undefined : o.quality)));
    if (!blob || blob.size >= file.size) return file;
    const out = new File([ blob ], file.name || 'image', {
      type: outType,
      lastModified: Date.now()
    });
    console.log(`[compressImage] ${file.name}: ${(file.size / 1024).toFixed(0)}KB → ${(out.size / 1024).toFixed(0)}KB (${w}x${h})`);
    return out;
  } catch (e) {
    return file;
  }
};

window.k36SyncOdTagsByShift = function(cfg, users) {
  if (!cfg || !cfg.tags || cfg.tags.auto_sync === false) return null;
  const map = Array.isArray(cfg.tags.map) ? cfg.tags.map : [];
  if (!map.length) return null;
  const list = users || window.GLOBAL_USER_LIST || [];
  const byId = {}, byName = {};
  list.forEach((u => {
    if (!u) return;
    byId[String(u.id)] = u;
    byName[String(u.username || '').toLowerCase()] = u;
  }));
  const split = s => String(s || '').split(/[\s,]+/).map((x => x.trim())).filter(Boolean);
  const norm = h => h.startsWith('@') ? h : '@' + h;
  let day = split(cfg.tags.day).map(norm), night = split(cfg.tags.night).map(norm);
  const moved = [];
  map.forEach((r => {
    if (!r || !r.handle) return;
    const h = norm(String(r.handle).trim());
    const u = byId[String(r.user_id)] || byName[String(r.name || '').toLowerCase()];
    if (!u) return;
    const sh = String(u.allowed_shift || '');
    const want = !window.isShiftId(sh) ? null : window.shiftIsNight(sh) ? 'night' : 'day';
    if (!want) return;
    const inDay = day.includes(h), inNight = night.includes(h);
    if (want === 'day' && !inDay) {
      day.push(h);
      night = night.filter((x => x !== h));
      moved.push(`${h} → กลุ่มกลางวัน`);
    } else if (want === 'night' && !inNight) {
      night.push(h);
      day = day.filter((x => x !== h));
      moved.push(`${h} → กลุ่มกลางคืน`);
    } else if (want === 'day' && inNight) {
      night = night.filter((x => x !== h));
      moved.push(`${h} เอาออกจากกลุ่มกลางคืน`);
    } else if (want === 'night' && inDay) {
      day = day.filter((x => x !== h));
      moved.push(`${h} เอาออกจากกลุ่มกลางวัน`);
    }
  }));
  if (!moved.length) return null;
  return {
    day: [ ...new Set(day) ].join(' '),
    night: [ ...new Set(night) ].join(' '),
    moved: moved
  };
};

window.k36AutoSyncOdTags = async function() {
  try {
    if (typeof appDB === 'undefined') return;
    const {data: row, error: error} = await appDB.from('settings').select('value').eq('key', 'od_form_config').maybeSingle();
    if (error || !row || !row.value) return;
    const cfg = JSON.parse(row.value);
    const r = window.k36SyncOdTagsByShift(cfg);
    if (!r) return;
    cfg.tags.day = r.day;
    cfg.tags.night = r.night;
    const {error: sErr} = await appDB.from('settings').upsert([ {
      key: 'od_form_config',
      value: JSON.stringify(cfg)
    } ]);
    if (sErr) throw sErr;
    try {
      await appDB.from('system_logs').insert([ {
        action_type: 'OD Form Bot',
        performed_by: window.currentUser && window.currentUser.username || 'system',
        target_details: 'ซิงค์ @ ตามกะอัตโนมัติ: ' + r.moved.join(', ')
      } ]);
    } catch (e) {}
    return r;
  } catch (e) {
    console.warn('[k36AutoSyncOdTags]', e.message || e);
  }
};

window.k36RosterShiftMap = async function(dateStr) {
  if (!dateStr || typeof appDB === 'undefined') return {};
  const c = window._k36RsmCache;
  if (c && c.date === dateStr && Date.now() - c.at < 6e4) return c.map;
  const map = {};
  try {
    const {data: data, error: error} = await appDB.from('settings').select('key, value').like('key', `duty_roster_%_${dateStr}_%`);
    if (error) throw error;
    (data || []).forEach((row => {
      const shift = String(row.key || '').split('_').slice(4).join('_');
      if (!window.isShiftId(shift) || !row.value) return;
      let rd = {};
      try {
        rd = typeof row.value === 'string' ? JSON.parse(row.value) : row.value;
      } catch (e) {}
      Object.values(rd || {}).forEach((arr => (Array.isArray(arr) ? arr : []).forEach((u => {
        if (u && u.username) map[String(u.username).toLowerCase().trim()] = shift;
      }))));
    }));
  } catch (e) {
    return {};
  }
  window._k36RsmCache = {
    date: dateStr,
    at: Date.now(),
    map: map
  };
  return map;
};

window.k36EffShift = function(u, rosterMap) {
  if (!u) return '';
  const r = rosterMap && rosterMap[String(u.username || '').toLowerCase().trim()];
  return r || u.allowed_shift || '';
};

window.selectAllRows = async function(buildQuery, pageSize) {
  const size = pageSize || 1e3;
  let from = 0;
  let out = [];
  for (let guard = 0; guard < 500; guard++) {
    const {data: data, error: error} = await buildQuery().range(from, from + size - 1);
    if (error) return {
      data: out.length ? out : null,
      error: error
    };
    if (!data || data.length === 0) break;
    out = out.concat(data);
    if (data.length < size) break;
    from += size;
  }
  return {
    data: out,
    error: null
  };
};

window._showDbError = function(msg) {
  try {
    if (!document.body) return;
    let box = document.getElementById('dbErrorBanner');
    if (!box) {
      box = document.createElement('div');
      box.id = 'dbErrorBanner';
      box.style.cssText = 'position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:2147483000;max-width:min(560px,92vw);display:flex;align-items:flex-start;gap:10px;padding:12px 16px;border-radius:14px;background:#7f1d1d;border:1px solid #ef4444;color:#fee2e2;font-size:13px;line-height:1.5;box-shadow:0 12px 32px -8px rgba(0,0,0,.6);cursor:pointer;';
      box.title = 'คลิกเพื่อปิด';
      box.onclick = function() {
        box.remove();
      };
      document.body.appendChild(box);
    }
    box.textContent = '';
    const ic = document.createElement('span');
    ic.className = 'material-icons';
    ic.style.cssText = 'font-size:18px;color:#fca5a5;flex-shrink:0';
    ic.textContent = 'error_outline';
    const wrap = document.createElement('span');
    const t1 = document.createElement('b');
    t1.style.cssText = 'display:block;margin-bottom:2px';
    t1.textContent = 'บันทึกลงฐานข้อมูลไม่สำเร็จ';
    const t2 = document.createElement('span');
    t2.style.cssText = 'opacity:.9;word-break:break-word';
    t2.textContent = msg;
    wrap.appendChild(t1);
    wrap.appendChild(t2);
    box.appendChild(ic);
    box.appendChild(wrap);
    clearTimeout(box._t);
    box._t = setTimeout((function() {
      if (box.parentNode) box.remove();
    }), 9e3);
  } catch (e) {
    console.warn('[_showDbError]', e);
  }
};

window._installDbWriteGuard = function(db) {
  if (!db || typeof db.from !== 'function' || db.__writeGuardOn) return;
  db.__writeGuardOn = true;
  let lastMsg = '', lastAt = 0;
  const QUIET_TABLES = [ 'user_ip_logs', 'system_logs' ];
  const notify = function(err, table) {
    try {
      console.error('[เขียนฐานข้อมูลไม่สำเร็จ]', err);
      const msg = err && (err.message || err.details || err.hint) || 'ไม่ทราบสาเหตุ';
      const now = Date.now();
      if (QUIET_TABLES.indexOf(table) !== -1) return;
      if (msg === lastMsg && now - lastAt < 4e3) return;
      lastMsg = msg;
      lastAt = now;
      window._showDbError(msg);
    } catch (e) {}
  };
  const watch = function(builder, table) {
    try {
      if (!builder || typeof builder.then !== 'function' || builder.__dbWatched) return builder;
      builder.__dbWatched = true;
      const origThen = builder.then.bind(builder);
      builder.then = function(onOk, onErr) {
        return origThen((function(res) {
          if (res && res.error) notify(res.error, table);
          return onOk ? onOk(res) : res;
        }), onErr);
      };
    } catch (e) {}
    return builder;
  };
  const origFrom = db.from.bind(db);
  db.from = function(table) {
    const qb = origFrom(table);
    try {
      [ 'insert', 'update', 'upsert', 'delete' ].forEach((function(m) {
        const orig = qb[m];
        if (typeof orig !== 'function') return;
        qb[m] = function() {
          return watch(orig.apply(qb, arguments), table);
        };
      }));
    } catch (e) {}
    return qb;
  };
};

window._showAppError = function(msg, src) {
  try {
    if (!document.body) return;
    let box = document.getElementById('appErrorBanner');
    if (!box) {
      box = document.createElement('div');
      box.id = 'appErrorBanner';
      box.style.cssText = 'position:fixed;bottom:16px;left:16px;z-index:2147482000;max-width:min(420px,88vw);display:flex;align-items:flex-start;gap:9px;padding:11px 14px;border-radius:12px;background:#78350f;border:1px solid #f59e0b;color:#fef3c7;font-size:12.5px;line-height:1.5;box-shadow:0 10px 28px -8px rgba(0,0,0,.6);cursor:pointer;';
      box.title = 'คลิกเพื่อปิด';
      box.onclick = function() {
        box.remove();
      };
      document.body.appendChild(box);
    }
    box.textContent = '';
    const ic = document.createElement('span');
    ic.className = 'material-icons';
    ic.style.cssText = 'font-size:17px;color:#fcd34d;flex-shrink:0';
    ic.textContent = 'warning_amber';
    const wrap = document.createElement('span');
    const t1 = document.createElement('b');
    t1.style.cssText = 'display:block;margin-bottom:2px';
    t1.textContent = 'ระบบมีข้อผิดพลาด บางส่วนของหน้าอาจไม่ทำงาน';
    const t2 = document.createElement('span');
    t2.style.cssText = 'opacity:.9;word-break:break-word;font-size:11.5px';
    t2.textContent = msg + (src ? '  (' + src + ')' : '');
    wrap.appendChild(t1);
    wrap.appendChild(t2);
    box.appendChild(ic);
    box.appendChild(wrap);
    clearTimeout(box._t);
    box._t = setTimeout((function() {
      if (box.parentNode) box.remove();
    }), 12e3);
  } catch (e) {}
};

(function() {
  const seen = new Set;
  let shown = 0;
  const MAX_BANNERS = 3;
  window._appErrors = [];
  function record(kind, msg, src) {
    try {
      msg = String(msg || 'ไม่ทราบสาเหตุ');
      window._appErrors.push({
        "เวลา": (new Date).toLocaleTimeString('th-TH'),
        "ประเภท": kind,
        "ข้อความ": msg,
        "ที่มา": src || '-'
      });
      if (window._appErrors.length > 20) window._appErrors.shift();
      console.error('[แอปมีข้อผิดพลาด]', kind, msg, src || '');
      const key = kind + '|' + msg;
      if (seen.has(key) || shown >= MAX_BANNERS) return;
      seen.add(key);
      shown++;
      window._showAppError(msg, src);
    } catch (e) {}
  }
  window.addEventListener('error', (function(e) {
    if (!e || !e.message) return;
    const file = (e.filename || '').split('/').pop().split('?')[0];
    record('error', e.message, file ? file + ':' + (e.lineno || '?') : '');
  }));
  window.addEventListener('unhandledrejection', (function(e) {
    const r = e && e.reason;
    record('promise', r && (r.message || r.details) || r, '');
  }));
  window.showAppErrors = function() {
    if (!window._appErrors.length) {
      console.log('✅ ยังไม่พบข้อผิดพลาด');
      return [];
    }
    console.table(window._appErrors);
    return window._appErrors;
  };
})();

document.addEventListener('DOMContentLoaded', (async () => {
  window.syncThemeUI();
  if (window.supabase) {
    appDB = window.supabase.createClient(DB_URL, DB_KEY, { global: { fetch: window.k36Fetch }, realtime: { accessToken: window.k36RtToken } });
    if (window.k36Token()) window.k36Probe();
    if (typeof window.syncServerTime === 'function') window.syncServerTime(true);
    window.appDB = appDB;
    window.k36RtApply();   // ให้มีบัตรพร้อมก่อนหน้าใด ๆ เปิดช่อง realtime
    try {
      window._installDbWriteGuard(appDB);
    } catch (e) {
      console.warn('[dbWriteGuard]', e);
    }
  }
  const savedUser = sessionStorage.getItem('user_platinum_plus');
  if (savedUser) {
    currentUser = JSON.parse(savedUser);
    // F5: ยิงทุกอย่างที่ต้องรอ "พร้อมกัน" — force_logout, ip_whitelist, dept_menu_rules และ probe IP ภายนอก (เดิมรอทีละอย่าง 3–4 รอบ)
    let _kickP = null, _ipCfgP = null, _menuP = null, _deadP = null;
    if (appDB && currentUser && currentUser.id) {
      try { if (typeof window.prewarmIpProbe === 'function') window.prewarmIpProbe(); } catch (e) {}
      _deadP = window.k36TokenDead();   // ถูกเตะ = โทเค็นถูกลบ → อ่าน force_logout ไม่ได้แล้ว ต้องถามเซิร์ฟเวอร์ตรง ๆ
      _kickP = appDB.from('settings').select('value').eq('key', `force_logout_${currentUser.id}`).maybeSingle();
      _ipCfgP = appDB.from('settings').select('value').eq('key', 'ip_whitelist').maybeSingle();
      _menuP = appDB.from('settings').select('value').eq('key', 'dept_menu_rules').maybeSingle();
    }
    if (appDB && currentUser && currentUser.id) {
      try {
        const {data: kick} = await _kickP;
        const kickedAt = kick && kick.value ? parseInt(kick.value, 10) : 0;
        if (kickedAt && kickedAt > (currentUser._loginAt || 0) || await _deadP) {
          sessionStorage.removeItem('user_platinum_plus');
          window.k36SetToken('');
          currentUser = null;
          window.currentUser = null;
          Swal.fire({
            icon: 'warning',
            title: 'ต้องล็อกอินใหม่',
            text: 'การล็อกอินนี้หมดอายุ หรือผู้ดูแลระบบให้คุณออกจากระบบ',
            confirmButtonText: 'ตกลง'
          });
          document.getElementById('loading').classList.add('hidden');
          showLogin();
          return;
        }
      } catch (e) {}
    }
    // เปิดบังคับ IP อยู่ → รีเฟรชหน้าก็ต้องผ่านรายการ (เดิมคืน session ให้เลยโดยไม่เช็ค)
    if (appDB && currentUser && currentUser.id && typeof window.ipWhitelistGate === 'function') {
      try {
        const gate = await window.ipWhitelistGate(currentUser, 'restore', _ipCfgP);
        if (gate === false) return;
      } catch (e) {}
    }
    setTimeout((() => {
      if (typeof window.subscribeUserChanges === 'function') window.subscribeUserChanges();
    }), 300);
    setTimeout((() => {
      if (typeof window.subscribeBoardEvents === 'function') window.subscribeBoardEvents();
    }), 300);
    document.getElementById('loading').classList.add('hidden');
    document.getElementById('main-layout').classList.remove('hidden');
    if (appDB) {
      try {
        const {data: data} = await (_menuP || appDB.from('settings').select('value').eq('key', 'dept_menu_rules').maybeSingle());
        if (data && data.value) {
          if (typeof SETTINGS !== 'undefined') {
            SETTINGS['dept_menu_rules'] = data.value;
          }
          window.safeSetItem('cached_menu_rules', data.value);
        }
      } catch (e) {
        console.warn('[startup] dept_menu_rules fetch failed, falling back to cache', e);
      }
      // จัดเมนูข้างใหม่หลังได้สิทธิ์ล่าสุด (กัน F5 รอบแรกเมนูหายเพราะแคชว่าง)
      try { if (typeof window.applySidebarPermissions === 'function') window.applySidebarPermissions(); } catch (e) {}
    }
    window.openPageFromHash();
  } else {
    showLogin();
  }
}));

window.openPageFromHash = function() {
  const raw0 = (location.hash || '').replace('#', '').trim();
  const raw = raw0 === 'duty' ? 'roster' : raw0;   // หน้าจัดหน้าที่เก่าถูกถอดแล้ว → ไปหน้าใหม่
  const name = /^[a-z0-9_]+$/i.test(raw) ? raw : '';
  if (!name || name === 'dashboard') return showPage('dashboard');
  const btn = document.querySelector(`button[onclick*="showPage('${name}')"]`);
  const hiddenByPerm = btn && (btn.classList.contains('hidden') || btn.style.display === 'none');
  if (!btn || hiddenByPerm) {
    try {
      history.replaceState({
        page: 'dashboard'
      }, '', '#dashboard');
    } catch (e) {}
    return showPage('dashboard');
  }
  return showPage(name);
};

window.addEventListener('popstate', (() => {
  const name = (location.hash || '').replace('#', '').trim() || 'dashboard';
  if (name === window._currentPageName) return;
  window._navFromHash = true;
  Promise.resolve(showPage(name)).finally((() => {
    window._navFromHash = false;
  }));
}));

function setHtmlAndRunScripts(container, html) {
  container.innerHTML = html;
  const oldScripts = container.querySelectorAll('script');
  oldScripts.forEach((oldScript => {
    const newScript = document.createElement('script');
    Array.from(oldScript.attributes).forEach((attr => newScript.setAttribute(attr.name, attr.value)));
    newScript.textContent = oldScript.textContent;
    oldScript.parentNode.replaceChild(newScript, oldScript);
  }));
}

async function showLogin() {
  const loading = document.getElementById('loading');
  if (loading) loading.classList.remove('hidden');
  try {
    const response = await fetch(`./pages/login/login.html?v=${window._APP_VERSION || Date.now()}`);
    setTimeout((() => {
      if (typeof window.prewarmIpProbe === 'function') window.prewarmIpProbe();
    }), 800);
    const html = await response.text();
    setHtmlAndRunScripts(document.getElementById('login-container'), html);
    if (typeof setupPinInputs === 'function') setupPinInputs();
    const savedName = localStorage.getItem('remember_me_name');
    if (savedName && document.getElementById('loginName')) {
      document.getElementById('loginName').value = savedName;
      document.getElementById('rememberMe').checked = true;
    }
  } catch (err) {
    console.error('Error loading login:', err);
  } finally {
    if (loading) loading.classList.add('hidden');
    if (!window._rosterWarmed) setTimeout((() => window._warmRoster()), 0);
    if (!window._warmedUp) setTimeout((() => window._warmupAllPages()), 4e3);
  }
}

window._reqCache = {};

window.cachedQuery = async function(key, fn, ttlMs = 15e3) {
  const now = Date.now();
  const hit = window._reqCache[key];
  if (hit && now - hit.ts < ttlMs) return hit.promise;
  const promise = Promise.resolve().then(fn);
  window._reqCache[key] = {
    ts: now,
    promise: promise
  };
  promise.catch((() => {
    delete window._reqCache[key];
  }));
  return promise;
};

window.clearQueryCache = function(prefix) {
  if (!prefix) {
    window._reqCache = {};
    return;
  }
  Object.keys(window._reqCache).forEach((k => {
    if (k.startsWith(prefix)) delete window._reqCache[k];
  }));
};

window.checkBigLogos = async function(limitKB = 200) {
  try {
    const logos = window.summaryWebLogos || {};
    const names = Object.keys(logos);
    if (!names.length) {
      console.log('⚠️ ยังไม่มีข้อมูลโลโก้ (ลองเข้าหน้าสรุปยอดก่อน แล้วรันใหม่)');
      return;
    }
    console.log(`🔍 กำลังตรวจโลโก้ ${names.length} เว็บ...`);
    const rows = [];
    for (const web of names) {
      const url = logos[web];
      if (!url) continue;
      try {
        const res = await fetch(url, {
          method: 'HEAD'
        });
        const kb = Math.round((+res.headers.get('content-length') || 0) / 1024);
        rows.push({
          "เว็บ": web,
          "ขนาด_KB": kb,
          "สถานะ": kb > limitKB ? '🔴 ใหญ่เกิน ควรย่อ' : '✅ โอเค',
          "ลิงก์": url
        });
      } catch (e) {
        rows.push({
          "เว็บ": web,
          "ขนาด_KB": '?',
          "สถานะ": '⚠️ เช็คไม่ได้',
          "ลิงก์": url
        });
      }
    }
    rows.sort(((a, b) => (+b.ขนาด_KB || 0) - (+a.ขนาด_KB || 0)));
    console.table(rows);
    const big = rows.filter((r => +r.ขนาด_KB > limitKB));
    if (big.length) {
      console.log(`\n🔴 พบ ${big.length} เว็บที่โลโก้ใหญ่เกิน ${limitKB} KB:`);
      big.forEach((b => console.log(`   • ${b.เว็บ} = ${b.ขนาด_KB} KB`)));
      console.log('\n💡 วิธีแก้: ไปหน้าสรุปยอด → คลิกโลโก้เว็บนั้น → อัปรูปเดิมใหม่อีกครั้ง');
      console.log('   ระบบจะย่อให้อัตโนมัติเหลือ ~20-50 KB');
    } else {
      console.log('✅ โลโก้ทุกเว็บขนาดเหมาะสมแล้ว');
    }
    return rows;
  } catch (e) {
    console.error('เช็คโลโก้ไม่สำเร็จ:', e);
  }
};

window.compressImage = async function(file, opts = {}) {
  const maxW = opts.maxWidth || 800;
  const maxH = opts.maxHeight || 800;
  const quality = opts.quality || .85;
  const skipUnder = (opts.skipUnderKB || 150) * 1024;
  if (!file || !file.type || !file.type.startsWith('image/')) return file;
  if (file.type === 'image/gif' || file.type === 'image/svg+xml') return file;
  if (file.size <= skipUnder) return file;
  try {
    const dataUrl = await new Promise(((res, rej) => {
      const r = new FileReader;
      r.onload = () => res(r.result);
      r.onerror = rej;
      r.readAsDataURL(file);
    }));
    const img = await new Promise(((res, rej) => {
      const i = new Image;
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = dataUrl;
    }));
    let {width: w, height: h} = img;
    if (w <= maxW && h <= maxH && file.size < 400 * 1024) return file;
    const ratio = Math.min(maxW / w, maxH / h, 1);
    w = Math.round(w * ratio);
    h = Math.round(h * ratio);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);
    const blob = await new Promise((res => canvas.toBlob(res, 'image/webp', quality)));
    if (!blob || blob.size >= file.size) return file;
    const newName = file.name.replace(/\.[^.]+$/, '') + '.webp';
    const out = new File([ blob ], newName, {
      type: 'image/webp'
    });
    console.log(`[ย่อรูป] ${file.name}: ${(file.size / 1024).toFixed(0)}KB → ${(out.size / 1024).toFixed(0)}KB`);
    return out;
  } catch (e) {
    console.warn('[ย่อรูป] ล้มเหลว ใช้ไฟล์เดิม', e);
    return file;
  }
};

const pageCache = {};

const domSnapshot = {};

window._currentPageName = null;

window._refreshChipTimer = null;

window._buildRefreshChip = function() {
  if (document.getElementById('pageRefreshChip')) return;
  const el = document.createElement('div');
  el.id = 'pageRefreshChip';
  el.innerHTML = `<span class="material-icons animate-spin" style="font-size:14px;color:var(--k-gold-tx)">sync</span> กำลังอัปเดตข้อมูล...`;
  el.style.cssText = 'position:fixed;bottom:18px;right:18px;z-index:9999;display:flex;align-items:center;gap:6px;padding:7px 14px;border-radius:999px;background:rgba(10,16,29,0.92);border:1px solid rgba(232,193,90,0.35);color:#f5e3ae;font-size:11px;font-weight:700;box-shadow:0 8px 24px -8px rgba(0,0,0,0.6);backdrop-filter:blur(4px);transition:opacity .25s;';
  document.body.appendChild(el);
};

window._showRefreshChip = function() {
  if (window._refreshChipTimer || document.getElementById('pageRefreshChip')) return;
  window._refreshChipTimer = setTimeout((() => {
    window._refreshChipTimer = null;
    window._buildRefreshChip();
  }), 600);
};

window._hideRefreshChip = function() {
  if (window._refreshChipTimer) {
    clearTimeout(window._refreshChipTimer);
    window._refreshChipTimer = null;
  }
  const el = document.getElementById('pageRefreshChip');
  if (!el) return;
  el.style.opacity = '0';
  setTimeout((() => el.remove()), 300);
};

const VERSION_CHECK_INTERVAL_MS = 3 * 60 * 1e3;

window._versionCheckInterval = null;

window._newVersionDetected = false;

window.checkForNewVersion = async function() {
  if (window._newVersionDetected) return;
  try {
    const res = await fetch('./index.html?_vc=' + Date.now(), {
      cache: 'no-store'
    });
    if (!res.ok) return;
    const html = await res.text();
    const m = html.match(/_APP_VERSION\s*=\s*["']([^"']+)["']/);
    if (!m) return;
    const liveVersion = m[1];
    const myVersion = String(window._APP_VERSION || '');
    if (liveVersion && myVersion && liveVersion !== myVersion) {
      window._newVersionDetected = true;
      window._showNewVersionBanner();
    }
  } catch (e) {}
};

window._showNewVersionBanner = function() {
  if (document.getElementById('newVersionBanner')) return;
  const el = document.createElement('div');
  el.id = 'newVersionBanner';
  el.innerHTML = `\n        <span class="material-icons" style="font-size:18px;color:var(--k-gold-tx)">new_releases</span>\n        <span>มีการอัปเดตระบบใหม่ — กดเพื่อโหลดหน้าล่าสุด</span>\n        <button onclick="location.reload()" style="margin-left:6px;padding:6px 14px;border-radius:8px;background:#E8C15A;color:#101828;font-weight:900;font-size:12.5px;border:none;cursor:pointer;white-space:nowrap;box-shadow:0 2px 10px rgba(232,193,90,0.4)">อัปเดตเลย</button>\n    `;
  el.style.cssText = 'position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:100000;display:flex;align-items:center;gap:10px;padding:11px 16px;border-radius:14px;background:rgba(10,16,29,0.97);border:1px solid rgba(232,193,90,0.5);color:#f5e3ae;font-size:13px;font-weight:700;box-shadow:0 12px 32px -8px rgba(0,0,0,0.7);backdrop-filter:blur(6px);max-width:92vw;';
  document.body.appendChild(el);
};

window.startVersionWatch = function() {
  if (window._versionCheckInterval) return;
  window._versionCheckInterval = setInterval(window.checkForNewVersion, VERSION_CHECK_INTERVAL_MS);
  if (!window._versionVisibilityHandlerAttached) {
    document.addEventListener('visibilitychange', (() => {
      if (!document.hidden) window.checkForNewVersion();
    }));
    window._versionVisibilityHandlerAttached = true;
  }
  console.log(`[Version Watch] เริ่มเช็คอัปเดตทุก ${VERSION_CHECK_INTERVAL_MS / 6e4} นาที`);
};

window._pageSubscriptions = window._pageSubscriptions || new Set;

window.registerPageSubscription = function(channel) {
  if (!channel) return channel;
  window._pageSubscriptions.add(channel);
  return channel;
};

window.cleanupPageSubscriptions = function() {
  if (!appDB || !window._pageSubscriptions || window._pageSubscriptions.size === 0) return;
  window._pageSubscriptions.forEach((ch => {
    try {
      appDB.removeChannel(ch);
    } catch (e) {}
  }));
  window._pageSubscriptions.clear();
};

window._pageIntervals = window._pageIntervals || new Set;

window.registerPageInterval = function(intervalId) {
  if (!intervalId) return intervalId;
  window._pageIntervals.add(intervalId);
  return intervalId;
};

window.cleanupPageIntervals = function() {
  if (!window._pageIntervals || window._pageIntervals.size === 0) return;
  window._pageIntervals.forEach((id => {
    try {
      clearInterval(id);
    } catch (e) {}
  }));
  window._pageIntervals.clear();
};

const PAGE_SCRIPTS = {
  bell: [ 'bell/core' ],
  oa_chat: [ 'oa_chat/core', 'oa_chat/typos' ],
  breaktable: [ 'breaktable/core' ],
  staff_record: [ 'staff_record/core' ],
  leave: [ 'leave/core', 'leave/table', 'leave/controls', 'swap/core', 'swap/view', 'swap/admin', 'swap/extras' ],
  swap: [ 'leave/core', 'leave/table', 'leave/controls', 'swap/core', 'swap/view', 'swap/admin', 'swap/extras' ],
  roster: [ 'roster/core', 'roster/special', 'roster/support', 'roster/refer', 'roster/matrix' ],
  discord: [ 'discord/core', 'discord/history', 'discord/breaktrack', 'discord/tts', 'discord/chatcount', 'discord/streamalert' ],
  summary: [ 'summary/core', 'summary/export' ],
  telegram: [ 'telegram/Telegram' ],
  password: [ 'password/Password' ],
  files: [ 'files/FilesApp' ],
  od_config: [ 'od_config/config', 'od_config/history' ],
  kbiz: [ 'kbiz/core', 'kbiz/ops' ],
  gallery: [ 'gallery/core', 'gallery/ui' ],
  logo_editor: [ 'logo_editor/core', 'logo_editor/erase', 'logo_editor/tools', 'logo_editor/extras' ],
  fine: [ 'fine/core', 'fine/rules', 'fine/records', 'fine/tools' ],
  withdrawal_report: [ 'withdrawal_report/stats', 'withdrawal_report/bot' ],
  sop: [ 'sop/core', 'sop/rules', 'sop/manage', 'sop/share' ],
  ip_check: [ 'ip_check/core', 'ip_check/tabs', 'ip_check/risk', 'ip_check/alerts' ],
  ip_allow: [ 'ip_allow/ip_allow' ],
  slip_check: [ 'slip_check/core', 'slip_check/scan', 'slip_check/history' ],
  adjust: [ 'adjust/core' ],
  cheater: [ 'cheater/core' ],
  salesmartly: [ 'salesmartly/core' ]
};

window._loadedScripts = {};

window.loadScript = function(name) {
  if (window._loadedScripts[name]) return window._loadedScripts[name];
  window._loadedScripts[name] = new Promise(((resolve, reject) => {
    const el = document.createElement('script');
    el.async = false;   // ดาวน์โหลดพร้อมกันได้ แต่รันตามลำดับที่ใส่ (ไฟล์หลังพึ่งไฟล์ก่อนได้)
    el.src = `./js/${name}.js?v=${window._APP_VERSION || Date.now()}`;
    el.onload = () => resolve(name);
    el.onerror = () => {
      delete window._loadedScripts[name];
      reject(new Error(`โหลดไฟล์ ${name}.js ไม่สำเร็จ`));
    };
    document.head.appendChild(el);
  }));
  return window._loadedScripts[name];
};

window.loadPageScripts = async function(pageName) {
  const list = PAGE_SCRIPTS[pageName] || [];
  await Promise.all(list.map((n => window.loadScript(n))));   // ยิงโหลดทุกไฟล์พร้อมกัน (async=false คุมลำดับรันให้)
};

window.lazyStub = function(fnName, scriptName) {
  if (typeof window[fnName] === 'function') return;
  const stub = async function(...args) {
    const list = Array.isArray(scriptName) ? scriptName : [ scriptName ];
    for (const sn of list) await window.loadScript(sn);
    if (typeof window[fnName] === 'function' && window[fnName] !== stub) return window[fnName](...args);
    throw new Error(`${fnName} ไม่พบใน ${list.join(', ')}`);
  };
  window[fnName] = stub;
};

window.lazyStub('loadExcelLibrary', [ 'summary/core', 'summary/export' ]);

window.lazyStub('initSlipCheck', [ 'slip_check/core', 'slip_check/scan', 'slip_check/history' ]);

window.lazyStub('initOdConfig', [ 'od_config/config', 'od_config/history' ]);

window.breakCapByRule = function(total) {
  if (!total || total <= 0) return 0;
  if (total <= 4) return 1;
  if (total <= 7) return 2;
  if (total <= 10) return 3;
  if (total <= 14) return 4;
  if (total <= 20) return 5;
  if (total <= 25) return 6;
  if (total <= 30) return 7;
  return 8;
};

window._breakMinRemainCfg = null;

window.breakCapByHeadcount = function(n) {
  n = parseInt(n) || 0;
  if (n <= 1) return n;
  if (n <= 4) return 1;
  if (n <= 7) return 2;
  if (n <= 10) return 3;
  if (n <= 14) return 4;
  if (n <= 20) return 5;
  if (n <= 25) return 6;
  if (n <= 30) return 7;
  if (n <= 35) return 8;
  if (n <= 40) return 9;
  if (n <= 45) return 10;
  if (n <= 50) return 11;
  return 11 + Math.ceil((n - 50) / 5);
};

window.getBreakGapMin = function() {
  const S = typeof SETTINGS !== 'undefined' && SETTINGS ? SETTINGS : {};
  const v = parseInt(S.break_gap_min);
  return isNaN(v) || v < 0 ? 0 : v;
};

window.isSlotTooClose = function(slotA, slotB, gapMin) {
  const gap = gapMin === undefined ? window.getBreakGapMin() : parseInt(gapMin) || 0;
  const toM = s => {
    const m = /^(\d{1,2}):(\d{2})/.exec(String(s || ''));
    return m ? +m[1] * 60 + +m[2] : null;
  };
  const pa = String(slotA || '').split('-'), pb = String(slotB || '').split('-');
  if (pa.length !== 2 || pb.length !== 2) return false;
  const a1 = toM(pa[0]), a2 = toM(pa[1]), b1 = toM(pb[0]), b2 = toM(pb[1]);
  if ([ a1, a2, b1, b2 ].some((v => v === null))) return false;
  if (gap <= 0) return pa[1] === pb[0] || pb[1] === pa[0];
  const d1 = (b1 - a2 + 1440) % 1440;
  const d2 = (a1 - b2 + 1440) % 1440;
  return Math.min(d1, d2) < gap;
};

window.fmtGapText = function(min) {
  min = parseInt(min) || 0;
  if (min <= 0) return '';
  const h = Math.floor(min / 60), m = min % 60;
  return (h ? `${h} ชม.` : '') + (m ? `${h ? ' ' : ''}${m} นาที` : '');
};

window._breakWebGroups = null;

window.loadBreakWebGroups = async function(force) {
  if (window._breakWebGroups && !force) return window._breakWebGroups;
  try {
    const {data: data} = await appDB.from('settings').select('value').eq('key', 'break_web_groups').maybeSingle();
    window._breakWebGroups = data && data.value ? JSON.parse(data.value) : {};
  } catch (e) {
    window._breakWebGroups = window._breakWebGroups || {};
  }
  return window._breakWebGroups;
};

window.getBreakWebPool = function(dept, team, shift) {
  const groups = window.getWebGroupsOf(dept, shift);
  for (const g of groups) {
    if (Array.isArray(g) && g.includes(team)) {
      const members = [ ...new Set(g.filter(Boolean)) ];
      return {
        key: members.slice().sort().join(' + '),
        members: members,
        grouped: members.length > 1
      };
    }
  }
  return {
    key: team,
    members: [ team ],
    grouped: false
  };
};

window.getWebGroupsOf = function(dept, shift) {
  const all = window._breakWebGroups || {};
  const d = all[dept];
  if (Array.isArray(d)) return d;
  if (d && typeof d === "object") {
    const g = d[shift];
    if (Array.isArray(g)) return g;
  }
  return [];
};

window.poolMembers = function(covMap, dept, team) {
  const pool = window.getBreakWebPool(dept, team, covMap && covMap.shift || "");
  const out = new Set;
  pool.members.forEach((t => {
    const s = covMap && covMap.combined && covMap.combined[t] || new Set;
    s.forEach((n => out.add(n)));
  }));
  return {
    pool: pool,
    members: out
  };
};

window.loadBreakMinRemainCfg = async function(force) {
  if (window._breakMinRemainCfg && !force) return window._breakMinRemainCfg;
  try {
    const {data: data} = await appDB.from('settings').select('value').eq('key', 'break_min_remain').maybeSingle();
    window._breakMinRemainCfg = data && data.value ? JSON.parse(data.value) : {};
  } catch (e) {
    window._breakMinRemainCfg = window._breakMinRemainCfg || {};
  }
  return window._breakMinRemainCfg;
};

window.getBreakMinRemain = function(dept, shift, team) {
  const n = window.getBreakMinRemainRaw(dept, shift, team);
  return n === null ? 1 : n;
};

window.getBreakMinRemainRaw = function(dept, shift, team) {
  const c = window._breakMinRemainCfg || {};
  const v = c && c[dept] && c[dept][shift] ? c[dept][shift][team] : undefined;
  if (v === undefined || v === null || v === '') return null;
  const n = parseInt(v, 10);
  return isNaN(n) || n < 0 ? null : n;
};

window.buildCoverageMap = function(roster, dept, shift) {
  const webs = {};
  const websOf = {};
  const combined = {};
  const combinedOf = {};
  for (const team in roster || {}) {
    (roster[team] || []).forEach((u => {
      if (!u || !u.username || String(u.username).includes('ขาดคน')) return;
      const add = t => {
        if (!t) return;
        (webs[t] = webs[t] || new Set).add(u.username);
        websOf[u.username] = websOf[u.username] || [];
        if (!websOf[u.username].includes(t)) websOf[u.username].push(t);
      };
      const addCombined = tm => {
        if (!tm) return;
        (combined[tm] = combined[tm] || new Set).add(u.username);
        combinedOf[u.username] = combinedOf[u.username] || [];
        if (!combinedOf[u.username].includes(tm)) combinedOf[u.username].push(tm);
      };
      add(`${team} (หลัก)`);
      addCombined(team);
      if (u.secondary_team) {
        add(`${u.secondary_team} (รอง)`);
        addCombined(u.secondary_team);
      }
    }));
  }
  return {
    webs: webs,
    websOf: websOf,
    combined: combined,
    combinedOf: combinedOf,
    dept: dept || '',
    shift: shift || ''
  };
};

// ---------- กฎคู่หลัก–รอง: คนหลักกับคนรองของเว็บเดียวกัน ห้ามพักรอบเดียวกัน ----------
// pairMap = { primariesOf: {team:[names]}, helpersOf: {team:[names]}, roleOf: {name:{primary, secondary}} }
window.buildPairMap = function(roster) {
  const primariesOf = {}, helpersOf = {}, roleOf = {};
  for (const team in roster || {}) {
    (roster[team] || []).forEach((u => {
      if (!u || !u.username || String(u.username).includes('ขาดคน')) return;
      const n = String(u.username);
      (primariesOf[team] = primariesOf[team] || []).push(n);
      roleOf[n] = roleOf[n] || {};
      roleOf[n].primary = roleOf[n].primary || team;
      (roleOf[n].primaries = roleOf[n].primaries || []).push(team);
      if (u.secondary_team) {
        (helpersOf[u.secondary_team] = helpersOf[u.secondary_team] || []).push(n);
        roleOf[n].secondary = u.secondary_team;
      }
    }));
  }
  return { primariesOf: primariesOf, helpersOf: helpersOf, roleOf: roleOf };
};

// กฎโควตาพักแยกบทบาท: ต่อเว็บ ต่อช่วง — หลักพักได้ไม่เกิน cap(จำนวนหลัก), รองพักได้ไม่เกิน cap(จำนวนรอง)
// (โควตารวมทั้งเว็บเช็กแยกใน checkCoverage) คืน { ok, problems:[{kind:'primary'|'secondary', team, cap, used, names}] }
window.checkPairRule = function(username, pairMap, slotBookings) {
  const problems = [];
  if (!pairMap || !pairMap.roleOf) return { ok: true, problems: problems };
  const me = pairMap.roleOf[String(username)];
  if (!me) return { ok: true, problems: problems };
  const onBreak = new Set((slotBookings || []).map((b => b.staff_name)).filter((n => n && n !== username)));
  const capOf = n => window.breakCapByHeadcount(n);
  (me.primaries || (me.primary ? [ me.primary ] : [])).forEach((pt => {
    const prims = (pairMap.primariesOf[pt] || []).filter((n => n !== username));
    const total = prims.length + 1;
    const cap = Math.min(total, capOf(total));
    const used = prims.filter((n => onBreak.has(n)));
    if (used.length >= cap) problems.push({ kind: 'primary', team: pt, cap: cap, used: used.length, names: used });
  }));
  if (me.secondary) {
    const helpers = (pairMap.helpersOf[me.secondary] || []).filter((n => n !== username));
    const total = helpers.length + 1;
    const cap = Math.min(total, capOf(total));
    const used = helpers.filter((n => onBreak.has(n)));
    if (used.length >= cap) problems.push({ kind: 'secondary', team: me.secondary, cap: cap, used: used.length, names: used });
  }
  return { ok: problems.length === 0, problems: problems };
};

window.pairRuleText = function(pb) {
  const role = pb.kind === 'primary' ? 'หลัก' : 'รอง';
  return `${role}ของ ${pb.team} พักครบโควตาแล้ว (${pb.used}/${pb.cap}${pb.names && pb.names.length ? ': ' + pb.names.join(', ') : ''})`;
};

window.checkCoverage = function(username, covMap, slotBookings) {
  const myTeams = covMap && covMap.combinedOf && covMap.combinedOf[username] || [];
  if (myTeams.length === 0) return {
    ok: true,
    problems: [],
    canLeave: Infinity
  };
  const onBreak = new Set((slotBookings || []).map((b => b.staff_name)).filter(Boolean));
  const dept = covMap && covMap.dept || "";
  const problems = [];
  let canLeave = Infinity;
  const seen = new Set;
  myTeams.forEach((team => {
    const {pool: pool, members: members} = window.poolMembers(covMap, dept, team);
    if (seen.has(pool.key)) return;
    seen.add(pool.key);
    if (members.size < 2) return;
    let raw = null;
    pool.members.forEach((t => {
      const v = window.getBreakMinRemainRaw(dept, covMap.shift, t);
      if (v !== null) raw = raw === null ? v : Math.max(raw, v);
    }));
    const cap = raw === null ? Math.min(members.size, window.breakCapByHeadcount(members.size)) : Math.max(0, members.size - raw);
    const minRemain = members.size - cap;
    let used = 0;
    members.forEach((n => {
      if (n !== username && onBreak.has(n)) used++;
    }));
    if (used >= cap) problems.push({
      team: pool.key + ' (' + (raw === null ? 'เพดานอัตโนมัติ เหลือเฝ้า' : 'ตั้งเอง เหลือเฝ้า') + ' ' + minRemain + ')',
      used: used,
      cap: cap,
      total: members.size
    });
    canLeave = Math.min(canLeave, Math.max(0, cap - used));
  }));
  return {
    ok: problems.length === 0,
    problems: problems,
    canLeave: canLeave
  };
};

async function showPage(pageName) {
  const loading = document.getElementById('loading');
  // โหลด SETTINGS (เวลาเข้า–เลิกกะ ฯลฯ) ครั้งแรกก่อนวาดหน้าใดก็ตาม — เดิมโหลดเฉพาะตอนเปิดแดชบอร์ด
  // ถ้า F5 ค้างอยู่หน้าอื่น (เช่น จัดหน้าที่) ค่ากะจะเป็นค่าเริ่มต้น 00:00–23:59 ไปทั้งเซสชัน
  if (!window._settingsLoadedP && window.appDB && typeof window.loadSettings === 'function') window._settingsLoadedP = window.loadSettings().catch((e => console.warn('[settings] first load', e)));
  try { await Promise.all([ window.ensureTeamList().catch((() => {})), window.ensureDeptList().catch((() => {})), window._settingsLoadedP || null ]); } catch (e) {}
  // กันเข้าหน้าที่ปิดสิทธิ์ (เช่น พิมพ์ #summary ในช่อง URL หรือกดลิงก์เก่า) — เดิมแค่ซ่อนปุ่มเมนู แต่เข้าทางลิงก์ได้
  try {
    const S = typeof SETTINGS !== 'undefined' ? SETTINGS : null;
    if (S && S.dept_menu_rules && window.currentUser && window.currentUser.id && typeof window.pageNeedsPerm === 'function' && window.pageNeedsPerm(pageName) && !window.hasUserPerm(pageName)) {
      if (window.Swal) Swal.fire({ toast: true, position: 'top-end', icon: 'warning', title: 'แผนกของคุณไม่มีสิทธิ์เข้าหน้านี้', showConfirmButton: false, timer: 2500 });
      if (window._currentPageName === pageName || !window._currentPageName) return showPage('dashboard');
      try { history.replaceState({ page: window._currentPageName }, '', '#' + window._currentPageName); } catch (e) {}
      return;
    }
  } catch (e) {}
  window.cleanupPageSubscriptions();
  window.cleanupPageIntervals();
  try { window.dispatchEvent(new CustomEvent('k36:page-change', { detail: { from: window._currentPageName, to: pageName } })); } catch (e) {}
  document.querySelectorAll('#gdPreview').forEach((el => el.remove()));
  const _prevApp = document.getElementById('app-content');
  if (window._currentPageName && _prevApp && _prevApp.innerHTML && _prevApp.innerHTML.length > 50) {
    domSnapshot[window._currentPageName] = _prevApp.innerHTML;
  }
  const _snapReady = !!domSnapshot[pageName];
  const _scriptsReady = typeof PAGE_SCRIPTS !== 'undefined' ? (PAGE_SCRIPTS[pageName] || []).every((n => window._loadedScripts && window._loadedScripts[n])) : false;
  const _instant = _snapReady && _scriptsReady && !!pageCache[pageName];
  try {
    if (!pageCache[pageName] && loading) loading.classList.remove('hidden');
    if (!pageCache[pageName]) {
      const _v = window._APP_VERSION || Date.now();
      const response = await fetch(`./pages/${pageName}/${pageName}.html?v=${_v}`);
      if (!response.ok) throw new Error('Page not found');
      pageCache[pageName] = await response.text();
    }
    if (loading && !_instant) loading.classList.remove('hidden');
    await window.loadPageScripts(pageName);
    const usedSnapshot = !!domSnapshot[pageName];
    const htmlContent = domSnapshot[pageName] || pageCache[pageName];
    const updateDOM = () => {
      const appContent = document.getElementById('app-content');
      appContent.innerHTML = htmlContent;
      try { if (typeof window.applyShiftOptions === 'function') window.applyShiftOptions(appContent); } catch (e) {}
      try { if (typeof window.applyTeamOptions === 'function') window.applyTeamOptions(appContent); } catch (e) {}
      try { if (typeof window.applyDeptOptions === 'function') window.applyDeptOptions(appContent); } catch (e) {}
      appContent.classList.remove('hidden');
      window._currentPageName = pageName;
      try {
        if (!window._navFromHash && location.hash.slice(1) !== pageName) {
          history.pushState({
            page: pageName
          }, '', '#' + pageName);
        }
      } catch (e) {}
      document.querySelectorAll('.nm-menu-title').forEach((el => el.classList.remove('active')));
      const activeBtn = document.querySelector(`button[onclick*="showPage('${pageName}')"]`);
      if (activeBtn) activeBtn.classList.add('active');
      requestAnimationFrame((async () => {
        if (usedSnapshot && window._showRefreshChip) window._showRefreshChip();
        if (document.getElementById('uName') && currentUser && currentUser.username) {
          document.getElementById('uName').innerText = currentUser.username;
        }
        if (pageName === 'dashboard') {
          if (!window._openingAdminPanel && !window._openingLogsPage) {
            let _subWasOpen = false;
            [ 'adminPanel', 'logsPage' ].forEach((id => {
              const el = document.getElementById(id);
              if (el && !el.classList.contains('hidden')) {
                el.classList.add('hidden');
                el.classList.remove('flex');
                _subWasOpen = true;
              }
            }));
            if (_subWasOpen) {
              const mc = document.getElementById('mainContentArea');
              if (mc) mc.classList.remove('hidden');
            }
          } else {
            const mc = document.getElementById('mainContentArea');
            if (mc) mc.classList.add('hidden');
            if (window._openingAdminPanel) {
              const ap = document.getElementById('adminPanel');
              if (ap) {
                ap.classList.remove('hidden');
                ap.classList.add('flex');
              }
            }
            if (window._openingLogsPage) {
              const lp = document.getElementById('logsPage');
              if (lp) {
                lp.classList.remove('hidden');
                lp.classList.add('flex');
              }
            }
          }
          if (typeof initDashboard === 'function') initDashboard();
          if (typeof refreshAdminData === 'function') refreshAdminData();
          if (canPerm('admin_users')) {
            if (document.getElementById('userManagerUIBlock')) {
              document.getElementById('userManagerUIBlock').classList.remove('hidden');
              document.getElementById('userManagerUIBlock').classList.add('flex');
            }
          }
        } else if (pageName === 'fine') {
          if (typeof initFineApp === 'function') await initFineApp();
        } else if (pageName === 'sop') {
          if (typeof initSopApp === 'function') await initSopApp();
          if (typeof subscribeSopChanges === 'function') subscribeSopChanges();
        } else if (pageName === 'od_center') {
          if (typeof initOdCenterApp === 'function') await initOdCenterApp();
        } else if (pageName === 'breaktable') {
          if (typeof initBreakTable === 'function') await initBreakTable();
        } else if (pageName === 'leave') {
          if (typeof initLeaveTable === 'function') await initLeaveTable();
        } else if (pageName === 'gallery') {
          if (typeof initGalleryApp === 'function') initGalleryApp();
        } else if (pageName === 'logo_editor') {
          if (typeof initLogoEditorApp === 'function') initLogoEditorApp();
        } else if (pageName === 'roster') {
          if (typeof initRoster === 'function') await initRoster();
        } else if (pageName === 'discord') {
          if (typeof applyDiscordPermissions === 'function') applyDiscordPermissions();
        } else if (pageName === 'withdrawal_report') {
          if (typeof initWithdrawalReport === 'function') await initWithdrawalReport();
        } else if (pageName === 'summary') {
          if (typeof initSummaryDate === 'function') await initSummaryDate();
        } else if (pageName === 'telegram') {
          if (typeof initTelegramApp === 'function') await initTelegramApp();
        } else if (pageName === 'password') {
          if (typeof initPasswordApp === 'function') await initPasswordApp();
        } else if (pageName === 'files') {
          if (typeof initFilesApp === 'function') await initFilesApp();
        } else if (pageName === 'od_config') {
          if (typeof initOdConfig === 'function') await initOdConfig();
          if (typeof subscribeOdConfigChanges === 'function') subscribeOdConfigChanges();
        } else if (pageName === 'sheet') {
          if (typeof fetchSheets === 'function') await fetchSheets();
          if (canPerm('sheet_manage')) {
            if (document.getElementById('sheetAdminControls')) document.getElementById('sheetAdminControls').classList.remove('hidden');
          }
          const sheetApp = document.getElementById('sheetApp');
          if (sheetApp) {
            sheetApp.classList.remove('hidden');
            sheetApp.classList.add('flex');
          }
          if (document.getElementById('sheetMenu')) document.getElementById('sheetMenu').classList.remove('hidden');
          if (document.getElementById('sheetViewer')) {
            document.getElementById('sheetViewer').classList.add('hidden');
            document.getElementById('sheetViewer').classList.remove('flex');
          }
        } else if (pageName === 'kbiz') {
          if (typeof fetchKbizData === 'function') await fetchKbizData();
          if (typeof subscribeKbizChanges === 'function') subscribeKbizChanges();
        } else if (pageName === 'swap') {
          if (typeof openAutoSwapModal === 'function') await openAutoSwapModal();
        } else if (pageName === 'ip_check') {
          if (typeof initIpCheckApp === 'function') await initIpCheckApp();
        } else if (pageName === 'ip_allow') {
          if (typeof initIpAllowApp === 'function') await initIpAllowApp();
        } else if (pageName === 'slip_check') {
          if (typeof window.initSlipCheck === 'function') await window.initSlipCheck();
        } else if (pageName === 'adjust') {
          if (typeof window.initAdjust === 'function') await window.initAdjust();
        } else if (pageName === 'cheater') {
          if (typeof window.initCheater === 'function') await window.initCheater();
        } else if (pageName === 'bell') {
          if (typeof initBell === 'function') await initBell();
        } else if (pageName === 'oa_chat') {
          if (typeof initOaChat === 'function') await initOaChat();
        } else if (pageName === 'salesmartly') {
          if (typeof window.initSalesmartly === 'function') await window.initSalesmartly();
        } else if (pageName === 'staff_record') {
          if (typeof initStaffRecord === 'function') await initStaffRecord();
        }
        if (window._hideRefreshChip) window._hideRefreshChip();
        const _appNow = document.getElementById('app-content');
        if (_appNow && window._currentPageName === pageName) {
          domSnapshot[pageName] = _appNow.innerHTML;
        }
      }));
    };
    updateDOM();
  } catch (err) {
    console.error(err);
    document.getElementById('app-content').innerHTML = `<div class="p-10 text-center text-red-500 font-bold">เกิดข้อผิดพลาดในการโหลดหน้า ${pageName}<br><br><span class="text-xs text-gray-500">${err.message}</span></div>`;
  } finally {
    if (loading) loading.classList.add('hidden');
    if (!window._rosterWarmed) setTimeout((() => window._warmRoster()), 0);
    if (!window._warmedUp) setTimeout((() => window._warmupAllPages()), 4e3);
  }
}

window.syncThemeUI = function() {
  const dark = window._themeMode ? window._themeMode === 'dark' : document.documentElement.classList.contains('dark');
  const icon = document.getElementById('themeIcon');
  if (icon) icon.innerText = dark ? 'light_mode' : 'dark_mode';
  const cb = document.getElementById('themeToggleCb');
  if (cb) cb.checked = dark;
};

window.setTheme = function(mode) {
  const root = document.documentElement;
  window._themeMode = mode;
  const apply = () => {
    root.classList.add('theme-noanim');
    root.classList.toggle('dark', window._themeMode === 'dark');
    window.syncThemeUI();
    requestAnimationFrame((() => requestAnimationFrame((() => root.classList.remove('theme-noanim')))));
  };
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  try {
    localStorage.setItem('theme', mode);
  } catch (e) {}
  window.syncThemeUI();
  if (window._themeVT) {
    try {
      window._themeVT.skipTransition();
    } catch (e) {}
    window._themeVT = null;
  }
  let started = false;
  if (document.startViewTransition && !reduce && document.visibilityState === 'visible') {
    try {
      const vt = document.startViewTransition(apply);
      window._themeVT = vt;
      started = true;
      vt.finished.catch((() => {})).finally((() => {
        if (window._themeVT === vt) window._themeVT = null;
      }));
    } catch (e) {
      started = false;
    }
  }
  if (!started) apply();
  window.dispatchEvent(new CustomEvent('k-themechange', {
    detail: {
      mode: mode
    }
  }));
};

function toggleTheme() {
  const cur = window._themeMode || (document.documentElement.classList.contains('dark') ? 'dark' : 'light');
  window.setTheme(cur === 'dark' ? 'light' : 'dark');
}

window.toggleTheme = toggleTheme;

window.renderTemplate = function(templateId, data = {}) {
  const tpl = document.getElementById(templateId);
  if (!tpl) return '';
  let html = tpl.innerHTML;
  for (const key in data) {
    html = html.split(`{{${key}}}`).join(data[key] !== undefined && data[key] !== null ? data[key] : '');
  }
  return html;
};



const _settingsCache = {};

const _SETTINGS_TTL = 5 * 60 * 1e3;

window.getSettingCached = async function(key) {
  const now = Date.now();
  if (_settingsCache[key] && now - _settingsCache[key].ts < _SETTINGS_TTL) {
    return _settingsCache[key].value;
  }
  try {
    const {data: data} = await appDB.from('settings').select('value').eq('key', key).maybeSingle();
    const val = data?.value ?? null;
    _settingsCache[key] = {
      value: val,
      ts: now
    };
    return val;
  } catch (e) {
    return _settingsCache[key]?.value ?? null;
  }
};

window.clearSettingCache = function(key) {
  if (key) delete _settingsCache[key]; else Object.keys(_settingsCache).forEach((k => delete _settingsCache[k]));
};

let _usersCacheTs = 0;

const _USERS_TTL = 3 * 60 * 1e3;

window.getUsersCached = async function() {
  const now = Date.now();
  if (GLOBAL_USER_LIST.length > 0 && now - _usersCacheTs < _USERS_TTL) {
    return GLOBAL_USER_LIST;
  }
  try {
    const {data: data} = await appDB.from('users').select('*');
    if (data) {
      GLOBAL_USER_LIST = data;
      _usersCacheTs = now;
    }
    return GLOBAL_USER_LIST;
  } catch (e) {
    return GLOBAL_USER_LIST;
  }
};

window.clearUsersCache = function() {
  _usersCacheTs = 0;
};

(function() {
  const _timers = {};
  const _own = {};
  function _findJoined(name) {
    try {
      const list = appDB.getChannels && appDB.getChannels() || [];
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (!c || !c.topic) continue;
        if ((c.topic === name || c.topic === 'realtime:' + name) && c.state === 'joined') return c;
      }
    } catch (e) {}
    return null;
  }
  function _emit(name, event) {
    try {
      if (typeof appDB === 'undefined' || !appDB || !appDB.channel) return;
      const joined = _findJoined(name);
      if (joined) {
        joined.send({
          type: 'broadcast',
          event: event,
          payload: name === 'duty-updates' ? window.k36TakeWrites() : {}
        });
        return;
      }
      let entry = _own[name];
      if (!entry) {
        const ch = appDB.channel(name);
        entry = _own[name] = {
          ch: ch,
          ready: false,
          queue: []
        };
        ch.subscribe((function(status) {
          if (status !== 'SUBSCRIBED') return;
          entry.ready = true;
          const pending = entry.queue;
          entry.queue = [];
          pending.forEach((function(ev) {
            try {
              ch.send({
                type: 'broadcast',
                event: ev
              });
            } catch (e) {}
          }));
        }));
      }
      if (entry.ready) entry.ch.send({
        type: 'broadcast',
        event: event
      }); else if (entry.queue.indexOf(event) === -1) entry.queue.push(event);
    } catch (e) {
      console.warn('[debouncedBroadcast] failed:', e);
    }
  }
  window.debouncedBroadcast = function(channel, event, delay) {
    delay = delay || 800;
    if (_timers[channel]) clearTimeout(_timers[channel]);
    _timers[channel] = setTimeout((function() {
      delete _timers[channel];
      _emit(channel, event || 'force_reload');
    }), delay);
  };
})();

window.TAG_OPTIONS = [ {
  value: 'ONLINE',
  label: 'ONLINE',
  desc: 'ออนไลน์ — ถ่ายรูปเช็คชื่อ'
}, {
  value: 'TEMP',
  label: 'TEMP',
  desc: 'ออนไลน์ชั่วคราว — ถ่ายรูปอีกกลุ่ม'
}, {
  value: 'ONSITE',
  label: 'ONSITE',
  desc: 'หน้างาน — ไม่ต้องถ่ายรูป'
} ];

window.getDeptPrefix = function(department) {
  // แผนกปฏิบัติการที่สังกัด (ผู้สอน AM → AM) — ใช้เป็นคำนำหน้าของคีย์ตั้งค่าร่วมกัน
  const d = String(department || '').toUpperCase();
  if (!d) return '';
  return window.deptFamily ? window.deptFamily(d) : d;
};

window.getTagBadge = function(tag, department) {
  if (!tag) return '';
  const palette = {
    AM: {
      solid: '#16a34a',
      tint: '#86efac',
      glow: 'rgba(22,163,74,.45)'
    },
    OD: {
      solid: '#ea580c',
      tint: '#fdba74',
      glow: 'rgba(234,88,12,.45)'
    }
  };
  const prefix = window.getDeptPrefix(department);
  const p = palette[prefix] || {
    solid: '#475569',
    tint: '#cbd5e1',
    glow: 'rgba(71,85,105,.4)'
  };
  const H = 18;
  const wrap = `display:inline-flex;align-items:stretch;margin-left:7px;vertical-align:middle;` + `border-radius:999px;overflow:hidden;font-size:9px;line-height:1;` + `white-space:nowrap;flex-shrink:0;height:${H}px;` + `box-shadow:0 1px 3px ${p.glow}, inset 0 0 0 1px ${p.solid}66;`;
  const cell = `display:flex;align-items:center;justify-content:center;box-sizing:border-box;height:100%;`;
  const left = cell + `background:${p.solid};color:#fff;padding:0 8.1px 0 9px;` + `font-weight:900;letter-spacing:.9px;text-shadow:0 1px 1px rgba(0,0,0,.28);`;
  const right = cell + `background:#0f172a;color:${p.tint};padding:0 9px 0 10px;` + `font-weight:800;letter-spacing:1px;border-left:1px solid rgba(255,255,255,.14);`;
  const nudge = `position:relative;top:.5px;display:block;`;
  const cellHtml = (style, txt) => `<span style="${style}"><span style="${nudge}">${txt}</span></span>`;
  if (!prefix) return `<span style="${wrap}">${cellHtml(right, tag)}</span>`;
  return `<span style="${wrap}">${cellHtml(left, prefix)}${cellHtml(right, tag)}</span>`;
};

window.getTagBadgeByName = function(name) {
  if (!window.GLOBAL_USER_LIST || !name) return '';
  const u = window.GLOBAL_USER_LIST.find((x => x.username && x.username.toLowerCase() === name.toLowerCase()));
  return u ? window.getTagBadge(u.tag, u.department) : '';
};

window._qnavItems = function() {
  const seen = new Set;
  const items = [];
  document.querySelectorAll("#sidebarNav [onclick*=\"showPage('\"]").forEach((btn => {
    if (btn.classList.contains('hidden')) return;
    const m = (btn.getAttribute('onclick') || '').match(/showPage\('([^']+)'\)/);
    if (!m || seen.has(m[1])) return;
    seen.add(m[1]);
    const label = btn.innerText.replace(/\s+/g, ' ').trim();
    if (label) items.push({
      page: m[1],
      label: label
    });
  }));
  return items;
};

window.openQuickNav = function() {
  let box = document.getElementById('quickNavBox');
  if (!box) {
    box = document.createElement('div');
    box.id = 'quickNavBox';
    box.style.cssText = 'position:fixed;inset:0;z-index:99990;display:none;align-items:flex-start;justify-content:center;padding-top:14vh;background:rgba(2,6,23,.75);backdrop-filter:blur(3px)';
    box.innerHTML = `\n            <div style="width:min(520px,92vw);background:var(--k-panel2);border:1px solid rgba(232,193,90,.35);border-radius:16px;box-shadow:0 24px 80px rgba(0,0,0,.7);overflow:hidden">\n                <div style="display:flex;align-items:center;gap:8px;padding:12px 14px;border-bottom:1px solid rgba(148,163,184,.15)">\n                    <span class="material-icons" style="color:var(--k-gold-tx);font-size:20px">bolt</span>\n                    <input id="quickNavInput" placeholder="พิมพ์ชื่อหน้า... (เช่น ชีต, คลังรูป, จัดเวร)" autocomplete="off"\n                        style="flex:1;background:transparent;border:0;outline:none;color:var(--k-tx);font-size:15px;font-weight:600">\n                    <span style="font-size:10px;color:var(--k-mute);border:1px solid var(--k-line2);border-radius:5px;padding:2px 6px">Esc ปิด</span>\n                </div>\n                <div id="quickNavList" style="max-height:46vh;overflow-y:auto;padding:6px"></div>\n            </div>`;
    document.body.appendChild(box);
    box.addEventListener('mousedown', (e => {
      if (e.target === box) window.closeQuickNav();
    }));
    const input = box.querySelector('#quickNavInput');
    input.addEventListener('input', (() => window._qnavRender()));
    input.addEventListener('keydown', (e => {
      const rows = box.querySelectorAll('.qnav-row');
      let idx = [ ...rows ].findIndex((r => r.dataset.sel === '1'));
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        window._qnavSelect(rows, Math.min(rows.length - 1, idx + 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        window._qnavSelect(rows, Math.max(0, idx - 1));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const r = rows[idx >= 0 ? idx : 0];
        if (r) r.click();
      } else if (e.key === 'Escape') {
        window.closeQuickNav();
      }
    }));
  }
  box.style.display = 'flex';
  const input = box.querySelector('#quickNavInput');
  input.value = '';
  window._qnavRender();
  setTimeout((() => input.focus()), 30);
};

window.closeQuickNav = function() {
  const b = document.getElementById('quickNavBox');
  if (b) b.style.display = 'none';
};

window._qnavSelect = function(rows, i) {
  rows.forEach(((r, x) => {
    r.dataset.sel = x === i ? '1' : '';
    r.style.background = x === i ? 'rgba(232,193,90,.14)' : 'transparent';
    r.style.borderColor = x === i ? 'rgba(232,193,90,.4)' : 'transparent';
  }));
  if (rows[i]) rows[i].scrollIntoView({
    block: 'nearest'
  });
};

window._qnavRender = function() {
  const list = document.getElementById('quickNavList');
  if (!list) return;
  const q = (document.getElementById('quickNavInput').value || '').toLowerCase().trim();
  const items = window._qnavItems().filter((it => !q || it.label.toLowerCase().includes(q) || it.page.toLowerCase().includes(q)));
  if (!items.length) {
    list.innerHTML = '<div style="text-align:center;color:var(--k-mute);padding:20px;font-size:13px">ไม่พบหน้าที่ค้นหา</div>';
    return;
  }
  list.innerHTML = items.map(((it, i) => `\n        <div class="qnav-row" data-sel="${i === 0 ? '1' : ''}" onclick="closeQuickNav();showPage('${it.page}')"\n            onmouseenter="window._qnavSelect(document.querySelectorAll('.qnav-row'), ${i})"\n            style="display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:10px;cursor:pointer;border:1px solid ${i === 0 ? 'rgba(232,193,90,.4)' : 'transparent'};background:${i === 0 ? 'rgba(232,193,90,.14)' : 'transparent'};color:var(--k-tx);font-size:14px;font-weight:600">\n            <span class="material-icons" style="font-size:17px;color:var(--k-tx3)">arrow_forward</span>${it.label}\n            <span style="margin-left:auto;font-size:10px;color:var(--k-mute3)">${it.page}</span>\n        </div>`)).join('');
};

document.addEventListener('keydown', (e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    window.openQuickNav();
  }
}));

window._prefetched = new Set;

window._prefetchPage = async function(name) {
  if (window._prefetched.has(name)) return;
  window._prefetched.add(name);
  try {
    const v = window._APP_VERSION || '';
    if (typeof pageCache !== 'undefined' && !pageCache[name]) {
      const r = await fetch(`./pages/${name}/${name}.html?v=${v}`);
      if (r.ok) pageCache[name] = await r.text();
    }
    if (typeof PAGE_SCRIPTS !== 'undefined') {
      for (const sn of PAGE_SCRIPTS[name] || []) {
        if (!window._loadedScripts || !window._loadedScripts[sn]) fetch(`./js/${sn}.js?v=${v}`).catch((() => {}));
      }
    }
  } catch (e) {
    window._prefetched.delete(name);
  }
};

document.addEventListener('mouseover', (e => {
  const btn = e.target.closest && e.target.closest("[onclick*=\"showPage('\"]");
  if (!btn) return;
  const m = (btn.getAttribute('onclick') || '').match(/showPage\('([^']+)'\)/);
  if (m) window._prefetchPage(m[1]);
}));

window._warmedUp = false;

// หน้าจัดหน้าที่ใหม่: โหลดสคริปต์ + ดึงข้อมูลรอไว้เลย → เปิดครั้งแรกขึ้นทันที (เริ่มทันทีที่หน้าแรกขึ้น ไม่รอ warm-up 4 วิ)
window._warmRoster = async function() {
  if (window._rosterWarmed) return;
  window._rosterWarmed = true;
  try {
    if (window._currentPageName === 'roster' || !window.currentUser) return;
    await window._prefetchPage('roster');
    await window.loadPageScripts('roster');
    if (typeof window.rosterWarm === 'function') await window.rosterWarm();
  } catch (e) { console.warn('[warm] roster', e); }
};
window._warmupAllPages = async function() {
  if (window._warmedUp) return;
  window._warmedUp = true;
  const names = [ ...new Set([ ...typeof PAGE_SCRIPTS !== 'undefined' ? Object.keys(PAGE_SCRIPTS) : [], 'dashboard' ]) ];
  await window._warmRoster();
  for (const n of names) {
    if (window._currentPageName === n) continue;
    await window._prefetchPage(n);
    await new Promise((r => setTimeout(r, 200)));
  }
  console.log('⚡ warm-up ครบทุกหน้าแล้ว — สลับหน้าจากนี้ไม่ต้องรอโหลดไฟล์อีก');
};

(function() {
  const bar = document.createElement('div');
  bar.id = 'netStatusBar';
  bar.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:99999;display:none;align-items:center;justify-content:center;gap:8px;padding:8px;font-weight:800;font-size:13px;color:#fff;font-family:Sarabun,sans-serif';
  document.body.appendChild(bar);
  let hideTimer = null;
  const show = (msg, bg, autoHide) => {
    clearTimeout(hideTimer);
    bar.style.background = bg;
    bar.innerHTML = msg;
    bar.style.display = 'flex';
    if (autoHide) hideTimer = setTimeout((() => bar.style.display = 'none'), 3e3);
  };
  window.addEventListener('offline', (() => show('<span class="material-icons" style="font-size:17px">wifi_off</span> อินเทอร์เน็ตหลุด — ข้อมูลจะยังไม่ถูกบันทึกจนกว่าเน็ตจะกลับมา', '#dc2626', false)));
  window.addEventListener('online', (() => show('<span class="material-icons" style="font-size:17px">wifi</span> เน็ตกลับมาแล้ว ใช้งานต่อได้เลย', '#16a34a', true)));
})();

window.dbCache = {
  _m: new Map,
  get(key) {
    const e = this._m.get(key);
    if (e && Date.now() < e.exp) return e.val;
    this._m.delete(key);
    return undefined;
  },
  set(key, val, ttlMs) {
    this._m.set(key, {
      val: val,
      exp: Date.now() + (ttlMs || 6e4)
    });
  },
  bust(prefix) {
    [ ...this._m.keys() ].forEach((k => {
      if (!prefix || k.startsWith(prefix)) this._m.delete(k);
    }));
  }
};
