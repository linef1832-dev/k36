window._oa = window._oa || {
  rows: [],
  users: {},
  range: 'today',
  dept: 'ALL',
  shift: 'ALL',
  site: 'ALL',
  oaline: 'ALL',
  open: new Set,
  tab: 'list',
  shiftMap: {},
  siteMap: {}
};

window._oa._chatPage = window._oa._chatPage || {};

const oa_pad = n => String(n).padStart(2, '0');

const oa_iso = d => `${d.getFullYear()}-${oa_pad(d.getMonth() + 1)}-${oa_pad(d.getDate())}`;

const oa_now = () => typeof window.serverNow === 'function' ? window.serverNow() : new Date;

// (1) คีย์พนักงาน: มี user_id ใช้ user_id · ไม่มี (ชื่อจาก BIZ Checker) ใช้ชื่อ — เดิมทุกคนที่ไม่มี user_id ถูกยุบเป็น "null" คนเดียว
const oa_ukey = r => r.user_id != null && r.user_id !== '' ? String(r.user_id) : 'u:' + String(r.username || '').toLowerCase().trim();

// (3) กะจากตั้งค่าระบบ (ไม่ฮาร์ดโค้ด เช้า/กลาง/ดึก): คืน suffix ของกะ เช่น "เช้า" · '' = หาไม่เจอ
function oa_shiftNorm(name) {
  const v = String(name || '').trim();
  if (!v) return '';
  const all = typeof window.getShifts === 'function' ? window.getShifts() : [];
  const suf = d => typeof window.shiftSuffix === 'function' ? window.shiftSuffix(d.id) : String(d.id || '').replace(/^กะ/, '');
  let d = all.find((x => v === x.id || v === x.label || v === suf(x) || v === x.short));
  if (!d) d = all.slice().sort(((a, b) => String(b.short || '').length - String(a.short || '').length)).find((x => x.short && v.includes(x.short)));
  if (d) return suf(d);
  // กติกาเดิม (เผื่อยังไม่ได้ตั้งกะในระบบ) — "บ่าย" นับเป็นกะกลาง
  return /เช้า/.test(v) ? 'เช้า' : /กลาง|บ่าย/.test(v) ? 'กลาง' : /ดึก/.test(v) ? 'ดึก' : '';
}
function oa_shiftList() {
  const all = typeof window.getShifts === 'function' ? window.getShifts() : [];
  const out = all.map((d => typeof window.shiftSuffix === 'function' ? window.shiftSuffix(d.id) : String(d.id || '').replace(/^กะ/, ''))).filter(Boolean);
  return out.length ? out : [ 'เช้า', 'กลาง', 'ดึก' ];
}

// (14) ชื่อแผนกจากรายการแผนกกลาง (รหัส → ชื่อ) ถ้าไม่รู้จักใช้ค่าดิบ
function oa_deptName(raw) {
  const v = String(raw || '').trim();
  if (!v) return '-';
  try { if (typeof window.deptLabel === 'function') { const l = window.deptLabel(v); if (l) return l; } } catch (e) {}
  return v;
}

const OA_MAX_DAYS = 92;

function oa_workDate(off = 0) {
  const t = oa_now();
  if (t.getHours() < 8) t.setDate(t.getDate() - 1);
  t.setDate(t.getDate() + off);
  return oa_iso(t);
}

const oa_esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, (c => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}[c])));

const oa_jsq = s => oa_esc(String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/'/g, "\\'"));

const oa_time = ts => {
  if (!ts) return '-';
  try {
    return new Date(ts).toLocaleTimeString('th-TH', {
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch (e) {
    return '-';
  }
};

const oa_can = p => typeof canPerm === 'function' ? !!canPerm(p) : false;
const oa_alert = (title, text, icon) => window.Swal ? Swal.fire({ icon: icon || 'info', title: title, text: text || '', timer: 2500, showConfirmButton: false }) : alert(title + (text ? '\n' + text : ''));

const oa_isCurrent = () => !window._currentPageName || window._currentPageName === 'oa_chat';

function oa_presetRange(r) {
  const today = oa_workDate(0);
  if (r === 'today') return [ today, today ];
  if (r === 'yesterday') {
    const y = oa_workDate(-1);
    return [ y, y ];
  }
  if (r === '7d') return [ oa_workDate(-6), today ];
  if (r === 'month') return [ today.slice(0, 8) + '01', today ];
  return null;
}

function oa_defaultWindow() {
  const today = oa_workDate(0), d7 = oa_workDate(-6), m1 = today.slice(0, 8) + '01';
  return [ d7 < m1 ? d7 : m1, today ];
}

function oa_loadRange(vf, vt) {
  const [wf, wt] = oa_defaultWindow();
  return vf >= wf && vt <= wt ? [ wf, wt ] : [ vf, vt ];
}

function oa_daysBetween(f, t) {
  const out = [];
  const d = new Date(f + 'T00:00:00'), end = new Date(t + 'T00:00:00');
  while (d <= end && out.length < 400) {
    out.push(oa_iso(d));
    d.setDate(d.getDate() + 1);
  }
  return out;
}

window.oa_setRange = function(r, noLoad) {
  const o = window._oa;
  const f = document.getElementById('oaFrom'), t = document.getElementById('oaTo');
  if (!f || !t) return;
  const pr = oa_presetRange(r);
  if (pr) {
    f.value = pr[0];
    t.value = pr[1];
  } else {
    if (!f.value || !t.value) return;
    if (f.value > t.value) t.value = f.value;
    // (5) เพดานช่วงที่เลือกเอง — กว้างเกินจะดึงข้อมูลหลายแสนแถวจนค้าง
    const span = Math.round((new Date(t.value + 'T00:00:00') - new Date(f.value + 'T00:00:00')) / 864e5) + 1;
    if (span > OA_MAX_DAYS) {
      const nf = new Date(t.value + 'T00:00:00');
      nf.setDate(nf.getDate() - (OA_MAX_DAYS - 1));
      f.value = oa_iso(nf);
      if (window.Swal) Swal.fire({ icon: 'info', title: `เลือกได้สูงสุด ${OA_MAX_DAYS} วัน`, text: `ปรับวันเริ่มเป็น ${oa_fmtRange(f.value, f.value)} ให้แล้ว`, timer: 2500, showConfirmButton: false });
    }
  }
  o.range = r;
  o._rangeDay = oa_workDate(0);
  if (window._oa.tab === 'act') { window._oaAct.loaded = false; setTimeout(() => oa_loadAct(true), 0); }
  document.querySelectorAll('#oaRangeSeg button, #oaActRangeSeg button').forEach((b => b.classList.toggle('on', b.dataset.r === r)));
  const live = document.getElementById('oaRangeLive');
  if (live) {
    const nm = {
      today: 'วันนี้',
      yesterday: 'เมื่อวาน',
      '7d': '7 วันล่าสุด',
      month: 'เดือนนี้'
    }[r];
    const dt = oa_fmtRange(f.value, t.value);
    live.textContent = nm ? nm + ' · ' + dt : dt;
  }
  o._viewFrom = f.value;
  o._viewTo = t.value;
  o.open.clear();
  const covered = (a, b) => o._loadedFrom && a >= o._loadedFrom && b <= o._loadedTo;
  if (covered(f.value, t.value)) {
    window.oa_render();
    return;
  }
  if (noLoad) return;
  const list = document.getElementById('oaList');
  if (list) list.style.opacity = '.45';
  const bs = o._bgSpan;
  if (o._bg && bs && f.value >= bs[0] && t.value <= bs[1]) {
    const vf = f.value, vt = t.value;
    o._bg.then((() => {
      if (o._viewFrom === vf && o._viewTo === vt && !covered(vf, vt)) window.oa_load();
    }));
    return;
  }
  window.oa_load();
};

const OA_COLS = 'work_date, user_id, username, oa_id, oa_name, chat_id, chat_name, first_at, last_at';

async function oa_fetchReplies(f, t, since) {
  const PAGE = 1e3;
  const q = withCount => {
    let qy = window.appDB.from('oa_replies').select(OA_COLS, withCount ? {
      count: 'exact'
    } : undefined).gte('work_date', f).lte('work_date', t);
    if (since) qy = qy.gte('last_at', since);
    // (2) เรียงให้คงที่ทุกหน้า (คีย์ไม่ซ้ำ = work_date,user_id,oa_id,chat_id) — เรียงแค่ first_at แถวเวลาเท่ากันจะสลับหน้าแล้วหลุด
    return qy.order('first_at', { ascending: true }).order('chat_id', { ascending: true }).order('oa_id', { ascending: true }).order('user_id', { ascending: true, nullsFirst: true });
  };
  const first = await q(true).range(0, PAGE - 1);
  if (first.error) throw first.error;
  let all = first.data || [];
  if (all.length < PAGE) return all;
  let next = PAGE;
  const total = typeof first.count === 'number' ? first.count : 0;
  if (total > PAGE) {
    const starts = [];
    for (let st = PAGE; st < total; st += PAGE) starts.push(st);
    for (let i = 0; i < starts.length; i += 6) {
      const res = await Promise.all(starts.slice(i, i + 6).map((st => q(false).range(st, st + PAGE - 1))));
      res.forEach((rz => {
        if (rz.error) throw rz.error;
        all = all.concat(rz.data || []);
      }));
    }
    next = starts.length ? starts[starts.length - 1] + PAGE : PAGE;
    if (all.length < next) return oa_dedupe(all);
  }
  for (;;) {
    const {data: data, error: error} = await q(false).range(next, next + PAGE - 1);
    if (error) throw error;
    all = all.concat(data || []);
    if (!data || data.length < PAGE) break;
    next += PAGE;
  }
  return oa_dedupe(all);
}

function oa_dedupe(all) {
  const seen = new Set;
  return all.filter((r => {
    const k = oa_rowKey(r);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  }));
}

async function oa_fetchShifts(f, t) {
  const sm = {};
  const once = async () => {
    let off = 0;
    for (;;) {
      const {data: data, error: error} = await window.appDB.from('schedules').select('work_date, staff_name, shift_name').gte('work_date', f).lte('work_date', t).order('work_date', { ascending: true }).order('staff_name', { ascending: true }).order('shift_name', { ascending: true }).range(off, off + 999);
      if (error) throw error;
      (data || []).forEach((r => {
        const sh = oa_shiftNorm(r.shift_name);
        if (sh) sm[(r.staff_name || '').toLowerCase().trim() + '|' + r.work_date] = sh;
      }));
      if (!data || data.length < 1e3) break;
      off += 1e3;
    }
  };
  // (4) เดิม error กลางทาง = หยุดเงียบ ได้กะครึ่งเดียว → ลองใหม่ 1 ครั้ง ไม่ได้ก็ติดธงให้รอบ refresh ถัดไปโหลดเต็ม + บอกผู้ใช้
  try {
    await once();
    window._oa._shiftPartial = false;
  } catch (e) {
    try {
      Object.keys(sm).forEach((k => delete sm[k]));
      await once();
      window._oa._shiftPartial = false;
    } catch (e2) {
      window._oa._shiftPartial = true;
    }
  }
  return sm;
}

async function oa_fetchSites(f, t) {
  return oa_fetchSitesDays(oa_daysBetween(f, t), f, t);
}

async function oa_fetchSitesDays(days, f, t) {
  const wm = {};
  f = f || (days[0] || ''); t = t || (days[days.length - 1] || '');
  const chunks = [];
  for (let i = 0; i < days.length; i += 31) chunks.push(days.slice(i, i + 31));
  await Promise.all(chunks.map((async ch => {
    try {
      const {data: data} = await window.appDB.from('settings').select('key, value').or(ch.map((d => `key.like.duty_roster_*_${d}_*`)).join(','));
      (data || []).forEach((row => {
        const m = String(row.key).match(/_(\d{4}-\d{2}-\d{2})_/);
        const date = m && m[1];
        if (!date || date < f || date > t) return;
        let v = row.value;
        if (typeof v === 'string') {
          try {
            v = JSON.parse(v);
          } catch (e) {
            return;
          }
        }
        if (!v || typeof v !== 'object') return;
        Object.keys(v).forEach((site => {
          const arr = v[site];
          if (!Array.isArray(arr)) return;
          arr.forEach((p => {
            const nm = (p && (p.username || p.name) || '').toUpperCase().trim();
            if (!nm) return;
            const k = nm + '|' + date;
            (wm[k] = wm[k] || new Set).add(site);
          }));
        }));
      }));
    } catch (e) {}
  })));
  return wm;
}

async function oa_fetchUsers() {
  const o = window._oa;
  try {
    const {data: data, error: error} = await window.appDB.from('users').select('id, username, department');
    if (error) throw error;
    if (data) {
      data.forEach((u => {
        o.users[String(u.id)] = u;
      }));
      o._usersAt = Date.now();
      oa_bump();
      return true;
    }
  } catch (e) {}
  return false;
}

async function oa_fetchSpan(f, t) {
  const o = window._oa;
  const usersP = Object.keys(o.users).length ? Promise.resolve(false) : oa_fetchUsers();
  const [rows, sm, wm, u1] = await Promise.all([ oa_fetchReplies(f, t), oa_fetchShifts(f, t), oa_fetchSites(f, t), usersP ]);
  const u2 = await oa_ensureUsers(rows);
  return {
    rows: rows,
    sm: sm,
    wm: wm,
    usersChanged: u1 || u2
  };
}

async function oa_ensureUsers(rows) {
  const o = window._oa;
  const missing = !Object.keys(o.users).length || rows.some((r => r.user_id != null && !o.users[String(r.user_id)]));
  if (!missing) return false;
  if (o._usersAt && Date.now() - o._usersAt < 5 * 6e4 && Object.keys(o.users).length) return false;
  return oa_fetchUsers();
}

function oa_setUpdated(txt, bad) {
  const up = document.getElementById('oaUpdated');
  if (up) up.textContent = txt;
  const lv = document.getElementById('oaLive');
  if (lv) {
    lv.classList.toggle('bad', !!bad);
    lv.classList.remove('tick');
    if (!bad) {
      void lv.offsetWidth;
      lv.classList.add('tick');
    }
  }
}

function oa_fmtRange(f, t) {
  const d = v => new Date(v + 'T00:00:00');
  const mon = v => d(v).toLocaleDateString('th-TH', {
    month: 'short'
  });
  const day = v => d(v).getDate();
  if (!f || !t) return '';
  if (f === t) return d(f).toLocaleDateString('th-TH', {
    weekday: 'short',
    day: 'numeric',
    month: 'short'
  });
  const yr = v => v.slice(0, 4) !== oa_workDate(0).slice(0, 4) ? ' ' + (+v.slice(0, 4) + 543) : '';
  if (f.slice(0, 7) === t.slice(0, 7)) return `${day(f)} – ${day(t)} ${mon(t)}${yr(t)}`;
  return `${day(f)} ${mon(f)}${yr(f)} – ${day(t)} ${mon(t)}${yr(t)}`;
}

const oa_nowHM = () => oa_now().toLocaleTimeString('th-TH', {
  hour: '2-digit',
  minute: '2-digit'
});

window.oa_load = async function(opts = {}) {
  const o = window._oa;
  const fEl = document.getElementById('oaFrom'), tEl = document.getElementById('oaTo');
  if (!fEl || !tEl) return;
  const vf = fEl.value, vt = tEl.value;
  if (!vf || !vt) return;
  o._viewFrom = vf;
  o._viewTo = vt;
  const [f, t] = opts.span || oa_loadRange(vf, vt);
  const myReq = o._reqId = (o._reqId || 0) + 1;
  o._loading = true;
  let finish = () => {};
  if (opts.bg) {
    o._bgSpan = [ f, t ];
    o._bg = new Promise((r => {
      finish = r;
    }));
  }
  const myBg = o._bg;
  try {
    const {rows: rows, sm: sm, wm: wm, usersChanged: usersChanged} = await oa_fetchSpan(f, t);
    if (myReq !== o._reqId) return;
    const old = {
      rows: o.rows,
      sm: o.shiftMap,
      wm: o.siteMap
    };
    // ช่วงใหม่ต่อเนื่อง/ซ้อนกับช่วงที่มีอยู่ → รวมกัน (ใช้ตอนต่อ "วันนี้" ท้ายแคชเมื่อวาน) ไม่ต่อเนื่อง → แทนที่ทั้งหมดแบบเดิม
    const dayAfter = v => { const d = new Date(v + 'T00:00:00'); d.setDate(d.getDate() + 1); return oa_iso(d); };
    const contiguous = !!o._loadedFrom && f <= dayAfter(o._loadedTo) && t >= o._loadedFrom && !(f <= o._loadedFrom && t >= o._loadedTo);
    if (contiguous) {
      const inNew = k => { const d = k.slice(k.lastIndexOf('|') + 1); return d >= f && d <= t; };
      o.rows = o.rows.filter((r => r.work_date < f || r.work_date > t)).concat(rows);
      Object.keys(o.shiftMap).forEach((k => { if (inNew(k)) delete o.shiftMap[k]; }));
      Object.keys(o.siteMap).forEach((k => { if (inNew(k)) delete o.siteMap[k]; }));
      Object.assign(o.shiftMap, sm);
      Object.assign(o.siteMap, wm);
      o._loadedFrom = o._loadedFrom < f ? o._loadedFrom : f;
      o._loadedTo = o._loadedTo > t ? o._loadedTo : t;
    } else {
      o.rows = rows;
      o._loadedFrom = f;
      o._loadedTo = t;
      o.shiftMap = sm;
      o.siteMap = wm;
    }
    oa_bump();
    o._fullAt = Date.now();
    o._cursor = oa_maxLast(rows);
    o._viewFrom = document.getElementById('oaFrom').value;
    o._viewTo = document.getElementById('oaTo').value;
    const lst = document.getElementById('oaList');
    if (lst) lst.style.opacity = '';
    oa_setUpdated('อัปเดต ' + oa_nowHM() + (o._shiftPartial ? ' · โหลดตารางกะไม่ครบ จะลองใหม่' : ''), !!o._shiftPartial);
    let draw = true;
    if (opts.bg && !usersChanged) {
      const a = o._viewFrom, z = o._viewTo, inV = r => r.work_date >= a && r.work_date <= z;
      draw = oa_sigOf(old.rows.filter(inV), old.sm, old.wm, a, z) !== oa_sigOf(rows.filter(inV), sm, wm, a, z);
    }
    if (draw) window.oa_render();
    oa_saveCache();
  } catch (e) {
    if (myReq !== o._reqId) return;
    const lst = document.getElementById('oaList');
    if (opts.bg) {
      oa_setUpdated('อัปเดตไม่สำเร็จ · จะลองใหม่อัตโนมัติ', true);
      if (lst) lst.style.opacity = '';
      return;
    }
    oa_setUpdated('โหลดข้อมูลไม่สำเร็จ', true);
    if (lst) {
      lst.style.opacity = '';
      lst.innerHTML = `<div class="text-center text-red-400 py-10 text-sm">โหลดข้อมูลไม่ได้ — ตรวจว่าสร้างตาราง oa_replies ใน Supabase แล้ว<br><span class="text-xs text-slate-400">${oa_esc(e.message || e)}</span></div>`;
    }
  } finally {
    if (myReq === o._reqId) o._loading = false;
    if (opts.bg) {
      if (o._bg === myBg) {
        o._bg = null;
        o._bgSpan = null;
      }
      finish();
    }
  }
};

async function oa_loadFast() {
  const o = window._oa, today = oa_workDate(0);
  await window.oa_load({
    span: [ today, today ]
  });
  if (o._loadedTo === today) {
    if (o._cacheStale) {
      o._cacheStale = false;
      await window.oa_refresh('full');
    }
    oa_loadBackground();
  }
}

function oa_loadBackground() {
  const o = window._oa, [wf, wt] = oa_defaultWindow();
  if (o._bg || o._loadedFrom && o._loadedFrom <= wf && o._loadedTo >= wt) return;
  window.oa_load({
    span: [ wf, wt ],
    bg: true
  });
}

const OA_CACHE_KEY = 'oa_chat_v1';

const oa_uid = () => {
  const u = window.currentUser || {};
  return String(u.id || u.username || '');
};

function oa_idb() {
  return new Promise(((res, rej) => {
    try {
      const r = indexedDB.open('k36_cache', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    } catch (e) {
      rej(e);
    }
  }));
}

async function oa_cacheGet() {
  try {
    const db = await oa_idb();
    return await new Promise((res => {
      const q = db.transaction('kv').objectStore('kv').get(OA_CACHE_KEY);
      q.onsuccess = () => res(q.result || null);
      q.onerror = () => res(null);
    }));
  } catch (e) {
    return null;
  }
}

function oa_saveCache(now) {
  const o = window._oa;
  o._cDirty = true;
  if (o._cT && !now) return;
  clearTimeout(o._cT);
  const wait = now ? 0 : Math.max(2e3, 5 * 6e4 - (Date.now() - (o._cSavedAt || 0)));
  o._cT = setTimeout((async () => {
    o._cT = null;
    if (!o._cDirty) return;
    o._cDirty = false;
    o._cSavedAt = Date.now();
    try {
      const today = oa_workDate(0), uid = oa_uid();
      if (!uid || !o._loadedTo || o._loadedTo < today || o._loadedFrom > today) return;
      const from = [ oa_workDate(-1), o._loadedFrom ].sort()[1];
      const inR = k => {
        const d = k.slice(k.lastIndexOf('|') + 1);
        return d >= from && d <= today;
      };
      const sm = {}, wm = {};
      Object.keys(o.shiftMap).forEach((k => {
        if (inR(k)) sm[k] = o.shiftMap[k];
      }));
      Object.keys(o.siteMap).forEach((k => {
        if (inR(k)) wm[k] = [ ...o.siteMap[k] ];
      }));
      const val = {
        v: 1,
        uid: uid,
        from: from,
        to: today,
        savedAt: Date.now(),
        fullAt: o._fullAt || 0,
        cursor: o._cursor || null,
        rows: o.rows.filter((r => r.work_date >= from && r.work_date <= today)).map((r => ({
          work_date: r.work_date,
          user_id: r.user_id,
          username: r.username,
          oa_id: r.oa_id,
          oa_name: r.oa_name,
          chat_id: r.chat_id,
          chat_name: r.chat_name,
          first_at: r.first_at,
          last_at: r.last_at
        }))),
        users: o.users,
        shiftMap: sm,
        siteMap: wm
      };
      const db = await oa_idb();
      db.transaction('kv', 'readwrite').objectStore('kv').put(val, OA_CACHE_KEY);
    } catch (e) {}
  }), wait);
}

function oa_applyCache(c) {
  const o = window._oa, today = oa_workDate(0), yday = oa_workDate(-1);
  // (18) แคชของเมื่อวานยังใช้ได้ (วันเก่าไม่เปลี่ยนแล้ว) — โหลดแค่วันนี้ต่อท้าย แล้ว refresh เต็ม 2 วันล่าสุด
  if (!c || c.v !== 1 || !c.uid || c.uid !== oa_uid() || (c.to !== today && c.to !== yday) || !Array.isArray(c.rows)) return false;
  o._cacheStale = c.to !== today;
  o.rows = c.rows;
  o._loadedFrom = c.from;
  o._loadedTo = c.to;
  o.users = Object.assign({}, c.users || {}, o.users);
  o.shiftMap = c.shiftMap || {};
  o.siteMap = {};
  Object.keys(c.siteMap || {}).forEach((k => {
    o.siteMap[k] = new Set(c.siteMap[k]);
  }));
  o._cursor = c.cursor;
  o._fullAt = c.fullAt || 0;
  oa_bump();
  return true;
}

function oa_h(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}

function oa_sigOf(rows, sm, wm, f, t) {
  const inR = k => {
    const d = k.slice(k.lastIndexOf('|') + 1);
    return d >= f && d <= t;
  };
  let a = 0, ax = 0, n = 0;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const h = oa_h(`${r.work_date}|${r.user_id}|${r.oa_id}|${r.chat_id}|${r.last_at}|${r.chat_name || ''}|${r.oa_name || ''}`);
    a = a + h >>> 0;
    ax ^= Math.imul(h, 2654435761) >>> 0;
    n++;
  }
  let b = 0;
  for (const k in sm) if (inR(k)) b = b + oa_h(k + '=' + sm[k]) >>> 0;
  let c = 0;
  for (const k in wm) if (inR(k)) c = c + oa_h(k + '=' + [ ...wm[k] ].sort().join('/')) >>> 0;
  return `${n}:${a}:${ax >>> 0}:${b}:${c}`;
}

const OA_FULL_EVERY = 10 * 6e4;

const OA_OVERLAP = 5 * 6e4;

const oa_rowKey = r => `${r.work_date}|${r.user_id}|${r.oa_id}|${r.chat_id}`;

function oa_maxLast(rows) {
  let m = 0;
  rows.forEach((r => {
    const t = oa_ts(r.last_at);
    if (t > m) m = t;
  }));
  return m ? Math.min(m, Date.now()) : null;
}

window.oa_refresh = async function(mode) {
  const o = window._oa;
  if (o._loading || o._refreshing || !o._loadedFrom) return;
  const today = oa_workDate(0);
  if (o._loadedTo < today) return;
  const rf = [ oa_workDate(-1), o._loadedFrom ].sort()[1], rt = today;
  const full = mode === 'full' || mode === true || !o._cursor || !!o._shiftPartial || mode !== 'light' && (!o._fullAt || Date.now() - o._fullAt > OA_FULL_EVERY);
  const myReq = o._reqId;
  o._refreshing = true;
  try {
    let changed = false;
    if (full) {
      const [rows, sm, wm] = await Promise.all([ oa_fetchReplies(rf, rt), oa_fetchShifts(rf, rt), oa_fetchSites(rf, rt) ]);
      const newUsers = await oa_ensureUsers(rows);
      if (myReq !== o._reqId) return;
      const oldRows = o.rows.filter((r => r.work_date >= rf && r.work_date <= rt));
      changed = oa_sigOf(oldRows, o.shiftMap, o.siteMap, rf, rt) !== oa_sigOf(rows, sm, wm, rf, rt) || newUsers;
      if (changed) {
        const inR = k => {
          const d = k.slice(k.lastIndexOf('|') + 1);
          return d >= rf && d <= rt;
        };
        Object.keys(o.shiftMap).forEach((k => {
          if (inR(k)) delete o.shiftMap[k];
        }));
        Object.assign(o.shiftMap, sm);
        Object.keys(o.siteMap).forEach((k => {
          if (inR(k)) delete o.siteMap[k];
        }));
        Object.assign(o.siteMap, wm);
        o.rows = o.rows.filter((r => r.work_date < rf || r.work_date > rt)).concat(rows);
        oa_bump();
      }
      o._fullAt = Date.now();
      o._cursor = oa_maxLast(o.rows) || o._cursor;
    } else {
      const since = new Date(o._cursor - OA_OVERLAP).toISOString();
      const rows = await oa_fetchReplies(rf, rt, since);
      const newUsers = rows.length ? await oa_ensureUsers(rows) : false;
      if (myReq !== o._reqId) return;
      if (rows.length) {
        const idx = new Map;
        o.rows.forEach(((r, i) => idx.set(oa_rowKey(r), i)));
        rows.forEach((r => {
          const i = idx.get(oa_rowKey(r));
          if (i == null) {
            idx.set(oa_rowKey(r), o.rows.length);
            o.rows.push(r);
            changed = true;
          } else {
            const old = o.rows[i];
            if (old.last_at !== r.last_at || old.chat_name !== r.chat_name || old.oa_name !== r.oa_name) {
              o.rows[i] = r;
              changed = true;
            }
          }
        }));
        const m = oa_maxLast(rows);
        if (m && m > o._cursor) o._cursor = m;
      }
      changed = changed || newUsers;
    }
    oa_setUpdated('อัปเดต ' + oa_nowHM() + (o._shiftPartial ? ' · โหลดตารางกะไม่ครบ จะลองใหม่' : ''), !!o._shiftPartial);
    if (changed) {
      oa_bump();
      window.oa_render();
      oa_saveCache();
    }
  } catch (e) {
    oa_setUpdated('อัปเดตไม่สำเร็จ · จะลองใหม่อัตโนมัติ', true);
  } finally {
    o._refreshing = false;
  }
};

function oa_tick() {
  if (!oa_isCurrent() || document.hidden) return;
  const o = window._oa;
  if (o.range !== 'custom' && o._rangeDay && o._rangeDay !== oa_workDate(0)) {
    window.oa_setRange(o.range);
    return;
  }
  window.oa_refresh();
}

if (!window._oaVisHook) {
  window._oaVisHook = true;
  document.addEventListener('visibilitychange', (() => {
    if (document.hidden) {
      if (window._oa._cDirty) oa_saveCache(true);
      if (typeof oa_syncReadSub === 'function') oa_syncReadSub();
      return;
    }
    if (window._currentPageName === 'oa_chat') {
      oa_tick();
      if (typeof oa_syncReadSub === 'function' && oa_syncReadSub() && window._oa.tab === 'read') oa_loadRead(true);
    }
  }));
}

const OA_NOSITE = Object.freeze([]);

function oa_bump() {
  const o = window._oa;
  o._dv = Math.max((o._dv || 0) + 1, Date.now());
}

function oa_der(r) {
  const o = window._oa;
  if (!o._dv) oa_bump();
  if (r._dv === o._dv) return r;
  const un = r.username || '';
  r._sh = o.shiftMap[un.toLowerCase().trim() + '|' + r.work_date] || '';
  const s = o.siteMap[un.toUpperCase().trim() + '|' + r.work_date];
  r._st = s && s.size ? [ ...s ] : OA_NOSITE;
  const u = o.users[String(r.user_id)];
  r._dp = oa_deptName(u && u.department);
  r._nm = u && (u.username || u.name) || r.username || String(r.user_id);
  r._q = (r._nm + '\u0001' + String(r.chat_name || '')).toLowerCase();
  r._dv = o._dv;
  return r;
}

function oa_shiftOf(r) {
  return oa_der(r)._sh;
}

function oa_sitesOf(r) {
  return oa_der(r)._st;
}

function oa_sitesOfRows(rows) {
  const set = new Set;
  (rows || []).forEach((r => oa_sitesOf(r).forEach((v => set.add(v)))));
  return [ ...set ];
}

function oa_deptOf(r) {
  return oa_der(r)._dp;
}

function oa_nameOf(r) {
  return oa_der(r)._nm;
}

window.oa_setDept = function(d) {
  window._oa.dept = window._oa.dept === d ? 'ALL' : d;
  window.oa_render();
};

window.oa_setShift = function(s) {
  window._oa.shift = window._oa.shift === s ? 'ALL' : s;
  window.oa_render();
};

window.oa_setSite = function(s) {
  window._oa.site = window._oa.site === s ? 'ALL' : s;
  window.oa_render();
};

window.oa_setOaLine = function(s) {
  window._oa.oaline = window._oa.oaline === s ? 'ALL' : s;
  window.oa_render();
};

window.oa_clearFilters = function() {
  const o = window._oa;
  o.dept = 'ALL';
  o.shift = 'ALL';
  o.site = 'ALL';
  o.oaline = 'ALL';
  const si = document.getElementById('oaSearch');
  if (si) si.value = '';
  window.oa_render();
};

window.oa_onSearch = function() {
  clearTimeout(window._oa._sT);
  window._oa._sT = setTimeout((() => window.oa_render()), 160);
};

function oa_inView() {
  const o = window._oa, vf = o._viewFrom, vt = o._viewTo;
  return o.rows.filter((r => !vf || r.work_date >= vf && r.work_date <= vt));
}

function oa_filtered(inView) {
  const o = window._oa, q = ((document.getElementById('oaSearch') || {}).value || '').trim().toLowerCase();
  const N = '__NONE__';
  return (inView || oa_inView()).filter((r => (o.dept === 'ALL' || (o.dept === N ? oa_deptOf(r) === '-' : oa_deptOf(r) === o.dept)) && (o.shift === 'ALL' || (o.shift === N ? !oa_shiftOf(r) : oa_shiftOf(r) === o.shift)) && (o.site === 'ALL' || (o.site === N ? oa_sitesOf(r).length === 0 : oa_sitesOf(r).includes(o.site))) && (o.oaline === 'ALL' || (o.oaline === N ? !r.oa_name : (r.oa_name || '') === o.oaline)) && (!q || oa_der(r)._q.includes(q))));
}

function oa_renderChips(inView) {
  const o = window._oa, q = (document.getElementById('oaSearch') || {}).value || '';
  const cD = {}, cS = {}, cW = {}, cL = {};
  let nS = 0, nW = 0, nL = 0;
  for (let i = 0; i < inView.length; i++) {
    const r = oa_der(inView[i]);
    cD[r._dp] = (cD[r._dp] || 0) + 1;
    if (r._sh) cS[r._sh] = (cS[r._sh] || 0) + 1; else nS++;
    if (r._st.length) for (let j = 0; j < r._st.length; j++) cW[r._st[j]] = (cW[r._st[j]] || 0) + 1; else nW++;
    if (r.oa_name) cL[r.oa_name] = (cL[r.oa_name] || 0) + 1; else nL++;
  }
  const _cnt = {
    d: cD,
    s: cS,
    w: cW,
    l: cL
  };
  const count = (fn => fn === oa_deptOf ? _cnt.d : fn === oa_shiftOf ? _cnt.s : fn === oa_sitesOf ? _cnt.w : _cnt.l);
  const chip = (cls, on, fn, val, label, n) => `<button class="oa-chip ${cls} ${on ? 'on' : ''}" onclick="${fn}('${oa_jsq(val)}')">${oa_esc(label)}${n != null ? `<i>${n}</i>` : ''}</button>`;
  const allChip = (key, cur, total) => `<button class="oa-chip oa-all ${cur === 'ALL' ? 'on' : ''}" onclick="oa_setFilterAll('${key}')">ทั้งหมด<i>${total}</i></button>`;
  const total = inView.length;
  const N = '__NONE__';
  const noneChip = (fn, cur, n, cls) => n ? `<button class="oa-chip ${cls || ''} oa-none ${cur === N ? 'on' : ''}" onclick="${fn}('${N}')" title="ข้อมูลที่ระบบหาค่านี้ไม่เจอ">ไม่ระบุ<i>${n}</i></button>` : '';
  const dp = document.getElementById('oaDeptChips');
  if (dp) {
    const cnt = count(oa_deptOf);
    const ds = Object.keys(cnt).filter((k => k && k !== '-')).sort(((a, b) => a.localeCompare(b, 'th')));
    const dNone = cnt['-'] || 0;
    if (o.dept !== 'ALL' && o.dept !== N && !ds.includes(o.dept)) o.dept = 'ALL';
    dp.innerHTML = ds.length ? allChip('dept', o.dept, total) + ds.map((k => chip('', o.dept === k, 'oa_setDept', k, k, cnt[k]))).join('') + noneChip('oa_setDept', o.dept, dNone) : '';
    const g = dp.closest('.oa-fgroup');
    if (g) g.style.display = ds.length > 1 || dNone || o.dept !== 'ALL' ? '' : 'none';
  }
  const sh = document.getElementById('oaShiftChips');
  if (sh) {
    const cnt = count(oa_shiftOf);
    const sNone = nS;
    const shifts = oa_shiftList();
    if (o.shift !== 'ALL' && o.shift !== N && !shifts.includes(o.shift)) o.shift = 'ALL';
    sh.innerHTML = allChip('shift', o.shift, total) + shifts.map((k => chip('', o.shift === k, 'oa_setShift', k, 'กะ' + k, cnt[k] || 0))).join('') + noneChip('oa_setShift', o.shift, sNone);
  }
  const st = document.getElementById('oaSiteChips');
  if (st) {
    const cnt = count(oa_sitesOf);
    const arr = Object.keys(cnt).sort();
    const wNone = nW;
    if (o.site !== 'ALL' && o.site !== N && !arr.includes(o.site)) o.site = 'ALL';
    st.innerHTML = arr.length ? allChip('site', o.site, total) + arr.map((k => chip('oa-chip-site', o.site === k, 'oa_setSite', k, k, cnt[k] || 0))).join('') + noneChip('oa_setSite', o.site, wNone, 'oa-chip-site') : '';
    const g = st.closest('.oa-fgroup');
    if (g) g.style.display = arr.length ? '' : 'none';
  }
  const ol = document.getElementById('oaLineChips');
  if (ol) {
    const cnt = count(null);
    const arr = Object.keys(cnt).sort();
    const lNone = nL;
    if (o.oaline !== 'ALL' && o.oaline !== N && !arr.includes(o.oaline)) o.oaline = 'ALL';
    ol.innerHTML = arr.length ? allChip('oaline', o.oaline, total) + arr.map((k => chip('oa-chip-line', o.oaline === k, 'oa_setOaLine', k, k, cnt[k]))).join('') + noneChip('oa_setOaLine', o.oaline, lNone, 'oa-chip-line') : '';
    const g = ol.closest('.oa-fgroup');
    if (g) g.style.display = arr.length ? '' : 'none';
  }
  const act = [];
  const lbl = v => v === N ? 'ไม่ระบุ' : v;
  if (o.shift !== 'ALL') act.push([ 'กะ', o.shift === N ? 'ไม่ระบุ' : 'กะ' + o.shift, 'shift' ]);
  if (o.dept !== 'ALL') act.push([ 'แผนก', lbl(o.dept), 'dept' ]);
  if (o.site !== 'ALL') act.push([ 'เว็บ', lbl(o.site), 'site' ]);
  if (o.oaline !== 'ALL') act.push([ 'ไลน์', lbl(o.oaline), 'oaline' ]);
  if (q.trim()) act.push([ 'ค้นหา', q.trim(), 'q' ]);
  const bar = document.getElementById('oaActiveBar'), ac = document.getElementById('oaActiveChips');
  if (ac) ac.innerHTML = act.map((([lbl, v, key]) => `<span class="oa-ab-chip"><small>${oa_esc(lbl)}</small>${oa_esc(v)}<button type="button" onclick="oa_setFilterAll('${key}')" aria-label="เอาตัวกรอง ${oa_esc(lbl)} ออก"><span class="material-icons">close</span></button></span>`)).join('');
  if (bar) bar.classList.toggle('show', act.length > 0);
  const cf = document.getElementById('oaClearF');
  if (cf) cf.style.display = act.length > 1 ? '' : 'none';
}

window.oa_setFilterAll = function(key) {
  const o = window._oa;
  if (key === 'q') {
    const s = document.getElementById('oaSearch');
    if (s) s.value = '';
  } else if (key in o) o[key] = 'ALL';
  window.oa_render();
  if (o.tab === 'act' && typeof oa_renderAct === 'function') oa_renderAct();
};

const oa_ts = v => {
  const t = v ? Date.parse(v) : NaN;
  return isNaN(t) ? 0 : t;
};

function oa_lastLabel(v) {
  const t = oa_ts(v);
  if (!t) return '-';
  const nowMs = oa_now().getTime();
  const mins = Math.floor((nowMs - t) / 6e4), hm = oa_time(v);
  if (mins >= 0 && mins < 1) return hm + ' · เมื่อสักครู่';
  if (mins >= 1 && mins < 60) return hm + ` · ${mins} นาทีที่แล้ว`;
  const d = new Date(t), now = new Date(nowMs);
  if (d.toDateString() === now.toDateString()) return hm;
  return d.toLocaleDateString('th-TH', {
    day: 'numeric',
    month: 'short'
  }) + ' ' + hm;
}

const oa_rankBadge = i => i < 3 ? '<span style="font-size:15px">' + [ '🥇', '🥈', '🥉' ][i] + '</span>' : i + 1;

const oa_barW = (n, max) => Math.max(3, Math.round(n / max * 100));

window.oa_render = function() {
  const o = window._oa;
  const inView = oa_inView();
  try {
    oa_renderChips(inView);
  } catch (e) {}
  const rows = oa_filtered(inView);
  const by = {};
  rows.forEach((r => {
    const k = oa_ukey(r);
    const x = by[k] || (by[k] = {
      name: oa_nameOf(r),
      dept: oa_deptOf(r),
      n: 0,
      last: null,
      rows: []
    });
    x.n++;
    x.rows.push(r);
    if (!x.last || oa_ts(r.last_at) > oa_ts(x.last)) x.last = r.last_at;
  }));
  const list = Object.entries(by).sort(((a, b) => b[1].n - a[1].n || a[1].name.localeCompare(b[1].name, 'th')));
  const total = rows.length, people = list.length, max = list.length ? list[0][1].n : 1;
  const rankOf = {};
  list.forEach((([id], i) => {
    rankOf[id] = i;
  }));
  const recent = list.slice().sort(((a, b) => oa_ts(b[1].last) - oa_ts(a[1].last) || b[1].n - a[1].n));
  o._byUser = by;
  const set = (id, v) => {
    const e = document.getElementById(id);
    if (e) e.textContent = v;
  };
  const fmt = n => Number(n).toLocaleString('en-US');
  set('oaTotal', fmt(total));
  set('oaPeople', fmt(people));
  set('oaAvg', people ? (total / people).toLocaleString('en-US', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1
  }) : '–');
  const L = document.getElementById('oaList');
  if (!L) return;
  if (!list.length) {
    o.open.clear();
    L.innerHTML = '<div class="text-center text-slate-400 py-12 text-sm">ยังไม่มีการตอบแชทในช่วงนี้</div>';
    return;
  }
  const PER = window.OA_LIST_PER || 20;
  const fkey = [ o.shift, o.dept, o.site, o.oaline, (document.getElementById('oaSearch') || {}).value || '', document.getElementById('oaFrom') && document.getElementById('oaFrom').value, document.getElementById('oaTo') && document.getElementById('oaTo').value ].join('|');
  if (o._listKey !== fkey) {
    o._listKey = fkey;
    o.listPage = 1;
  }
  const pages = Math.max(1, Math.ceil(recent.length / PER));
  o.listPage = Math.min(Math.max(1, o.listPage || 1), pages);
  const pageRows = recent.slice((o.listPage - 1) * PER, o.listPage * PER);
  L.innerHTML = pageRows.map((([id, x]) => {
    const i = rankOf[id];
    const sv = oa_sitesOfRows(x.rows);
    return `<div class="oa-row ${o.open.has(id) ? 'open' : ''}" onclick="oa_toggle('${oa_jsq(id)}')">\n            <span class="oa-rank">${oa_rankBadge(i)}</span>\n            <div class="min-w-0"><div class="oa-name truncate">${oa_esc(x.name)}</div><div class="oa-meta">${x.dept && x.dept !== '-' ? oa_esc(x.dept) + ' · ' : ''}ตอบล่าสุด ${oa_lastLabel(x.last)}</div>${sv.length ? `<div class="oa-usites">${sv.map((w => `<span class="oa-usite">${oa_esc(w)}</span>`)).join('')}</div>` : ''}<div class="oa-bar"><i style="width:${oa_barW(x.n, max)}%"></i></div></div>\n            <div class="oa-n">${x.n}<small>แชท</small></div>\n            <span class="material-icons oa-chev">chevron_right</span>\n        </div><div class="oa-detail"><div class="oa-paged" data-uid="${oa_esc(id)}"></div></div>`;
  })).join('') + oa_pagerHtml(o.listPage, pages, recent.length, 'oa_gotoListPage', 'คน');
  const onPage = new Set(pageRows.map((([id]) => id)));
  o.open.forEach((id => {
    if (by[id] && onPage.has(id)) oa_drawChats(id); else if (!by[id]) o.open.delete(id);
  }));
};

function oa_pagerHtml(page, pages, total, fn, unit) {
  if (pages <= 1) return total ? `<div class="oa-pager"><span class="oa-pg-info">ทั้งหมด ${total.toLocaleString('en-US')} ${unit}</span></div>` : '';
  const nums = [];
  for (let p = 1; p <= pages; p++) {
    if (p === 1 || p === pages || Math.abs(p - page) <= 2) nums.push(p); else if (nums[nums.length - 1] !== '…') nums.push('…');
  }
  const b = (lbl, p, on, dis) => `<button type="button" class="oa-pg${on ? ' on' : ''}" ${dis ? 'disabled' : `onclick="event.stopPropagation();${fn}(${p})"`}>${lbl}</button>`;
  return `<div class="oa-pager"><span class="oa-pg-info">ทั้งหมด ${total.toLocaleString('en-US')} ${unit} · หน้า ${page}/${pages}</span><div class="oa-pg-btns">${b('‹', page - 1, false, page === 1)}${nums.map((p => p === '…' ? '<span class="oa-pg-dots">…</span>' : b(p, p, p === page, false))).join('')}${b('›', page + 1, false, page === pages)}</div></div>`;
}

window.oa_gotoListPage = function(p) {
  window._oa.listPage = p;
  window.oa_render();
  const L = document.getElementById('oaList');
  if (L) L.scrollIntoView({
    behavior: 'smooth',
    block: 'start'
  });
};

window.oa_gotoActPage = function(p) {
  window._oa.actPage = p;
  oa_renderAct();
  const L = document.getElementById('oaActList');
  if (L) L.scrollIntoView({
    behavior: 'smooth',
    block: 'start'
  });
};

window.oa_setTab = function(tb) {
  const o = window._oa;
  if (tb === 'rank') tb = 'list';
  o.tab = tb;
  document.querySelectorAll('.oa-tabs button').forEach((b => b.classList.toggle('on', b.dataset.t === tb)));
  const vl = document.getElementById('oaViewList'), va = document.getElementById('oaViewAct'), vd = document.getElementById('oaViewRead'), vt = document.getElementById('oaViewTypo');
  if (vl) vl.style.display = tb === 'list' ? '' : 'none';
  if (va) va.style.display = tb === 'act' ? '' : 'none';
  if (vd) vd.style.display = tb === 'read' ? '' : 'none';
  if (vt) vt.style.display = tb === 'typo' ? '' : 'none';
  const fp = document.querySelector('#oaApp .oa-fp');
  if (fp) fp.style.display = tb === 'act' || tb === 'read' || tb === 'typo' ? 'none' : '';
  if (tb === 'typo' && typeof oa_loadTypo === 'function') { oa_loadTypo(true); if (typeof oa_loadSpell === 'function') oa_loadSpell(); }
  if (tb === 'act') oa_loadAct();
  if (tb === 'read') { window._oaRead._stale = false; oa_loadRead(true); }
  if (typeof oa_syncReadSub === 'function') oa_syncReadSub();
};

window.oa_toggle = function(id) {
  const o = window._oa, st = o.open;
  const box = document.querySelector(`.oa-paged[data-uid="${CSS.escape(id)}"]`);
  const row = box && box.parentElement && box.parentElement.previousElementSibling;
  if (st.has(id)) {
    st.delete(id);
    if (row) row.classList.remove('open');
    if (box) box.innerHTML = '';
  } else {
    st.add(id);
    o._chatPage[id] = 0;
    oa_drawChats(id);
    if (row) row.classList.add('open');
  }
  if (!row) window.oa_render();
};

window.oa_drawChats = function(id) {
  const box = document.querySelector(`.oa-paged[data-uid="${CSS.escape(id)}"]`);
  if (!box) return;
  const x = (window._oa._byUser || {})[id];
  if (!x) return;
  const PER = 10;
  const all = x.rows.slice().sort(((a, b) => oa_ts(b.last_at || b.first_at) - oa_ts(a.last_at || a.first_at)));
  const pages = Math.max(1, Math.ceil(all.length / PER));
  let p = window._oa._chatPage[id] || 0;
  if (p >= pages) p = pages - 1;
  window._oa._chatPage[id] = p;
  const slice = all.slice(p * PER, p * PER + PER);
  let html = slice.map((r => {
    const nm = r.chat_name || 'ลูกค้า ' + String(r.chat_id).slice(-6);
    const ln = r.oa_name ? `<span class="oa-chatline">${oa_esc(r.oa_name)}</span>` : '';
    return `<div class="oa-chat"><span class="oa-cust"><span class="oa-cname">${oa_esc(nm)}</span>${ln}<button class="oa-copy" onclick="oa_copyName(event,'${oa_jsq(nm)}')" title="คัดลอกชื่อ"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg></button></span><span>${oa_time(r.last_at || r.first_at)}</span></div>`;
  })).join('');
  if (pages > 1) {
    const W = 2, show = new Set([ 0, pages - 1 ]);
    for (let i = Math.max(0, p - W); i <= Math.min(pages - 1, p + W); i++) show.add(i);
    if (p <= W + 1) for (let i = 0; i <= Math.min(pages - 1, W * 2 + 1); i++) show.add(i);
    if (p >= pages - W - 2) for (let i = Math.max(0, pages - W * 2 - 2); i < pages; i++) show.add(i);
    let nums = '', prev = -1;
    [ ...show ].sort(((x, y) => x - y)).forEach((i => {
      if (i - prev === 2) nums += `<button class="oa-pg" data-p="${i - 1}">${i}</button>`; else if (i - prev > 2) nums += '<span class="oa-pg-gap">…</span>';
      nums += `<button class="oa-pg ${i === p ? 'on' : ''}" data-p="${i}">${i + 1}</button>`;
      prev = i;
    }));
    html += `<div class="oa-pager"><button class="oa-pg nav" data-p="${p - 1}" ${p === 0 ? 'disabled' : ''}>‹</button>${nums}<button class="oa-pg nav" data-p="${p + 1}" ${p === pages - 1 ? 'disabled' : ''}>›</button></div>`;
  }
  box.innerHTML = html;
  box.onclick = e => {
    e.stopPropagation();
    const b = e.target.closest('.oa-pg');
    if (!b || b.disabled) return;
    const np = +b.dataset.p;
    if (np >= 0 && np < pages) {
      window._oa._chatPage[id] = np;
      oa_drawChats(id);
    }
  };
};

const OA_MONTHS = [ 'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม' ];

const OA_DAYS = [ 'อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์' ];

function oa_fmtLong(f, t) {
  const p = v => {
    const [y, m, d] = v.split('-').map(Number);
    return {
      y: y + 543,
      m: OA_MONTHS[m - 1],
      d: d,
      wd: OA_DAYS[new Date(v + 'T00:00:00').getDay()]
    };
  };
  const a = p(f), b = p(t);
  if (f === t) return `วัน${a.wd}ที่ ${a.d} ${a.m} ${a.y}`;
  if (a.y === b.y && a.m === b.m) return `${a.d} – ${b.d} ${b.m} ${b.y}`;
  if (a.y === b.y) return `${a.d} ${a.m} – ${b.d} ${b.m} ${b.y}`;
  return `${a.d} ${a.m} ${a.y} – ${b.d} ${b.m} ${b.y}`;
}

function oa_summaryBySite(rows) {
  const NONE = 'ไม่ระบุเว็บ', g = {};
  rows.forEach((r => {
    const sv = oa_sitesOf(r).slice().sort();
    const site = sv.length ? sv.join(' + ') : NONE;
    const s = g[site] || (g[site] = {
      site: site,
      people: {},
      total: 0
    });
    const k = oa_ukey(r);
    (s.people[k] = s.people[k] || {
      name: oa_nameOf(r),
      n: 0
    }).n++;
    s.total++;
  }));
  return Object.values(g).map((s => ({
    site: s.site,
    total: s.total,
    people: Object.values(s.people).sort(((a, b) => b.n - a.n || a.name.localeCompare(b.name, 'th')))
  }))).sort(((a, b) => (a.site === NONE) - (b.site === NONE) || b.total - a.total || a.site.localeCompare(b.site, 'th')));
}

function oa_summaryByShift(rows) {
  const ORDER = oa_shiftList().concat(['']), g = {};
  rows.forEach((r => {
    const s = oa_shiftOf(r);
    (g[s] = g[s] || []).push(r);
  }));
  return ORDER.filter((s => g[s])).map((s => ({
    label: s ? 'กะ' + s : 'ไม่ระบุกะ (ไม่มีในตารางกะ)',
    short: s ? 'กะ' + s : 'ไม่ระบุกะ',
    total: g[s].length,
    people: new Set(g[s].map(oa_ukey)).size,
    sites: oa_summaryBySite(g[s])
  })));
}

function oa_filterNote() {
  const o = window._oa, q = ((document.getElementById('oaSearch') || {}).value || '').trim(), parts = [];
  if (o.dept !== 'ALL') parts.push('แผนก ' + o.dept);
  if (o.shift !== 'ALL') parts.push('กะ' + o.shift);
  if (o.site !== 'ALL') parts.push('เว็บ ' + o.site);
  if (o.oaline !== 'ALL') parts.push('ไลน์ ' + o.oaline);
  if (q) parts.push('ค้นหา "' + q + '"');
  return parts.join(' · ');
}

let oa_xlP = null;

function oa_loadExcelJS() {
  if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
  if (oa_xlP) return oa_xlP;
  const add = src => new Promise(((res, rej) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = res;
    s.onerror = rej;
    setTimeout((() => rej(new Error('timeout'))), 15e3);
    document.head.appendChild(s);
  }));
  oa_xlP = (window.JSZip ? Promise.resolve() : add('https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js')).then((() => add('https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.3.0/exceljs.min.js'))).then((() => window.ExcelJS)).catch((e => {
    oa_xlP = null;
    throw e;
  }));
  return oa_xlP;
}

function oa_fileName(ext) {
  const o = window._oa;
  const f = o._viewFrom || (document.getElementById('oaFrom') || {}).value || oa_workDate(0);
  const t = o._viewTo || (document.getElementById('oaTo') || {}).value || f;
  return (f === t ? `สรุปแชท-OA_${f}` : `สรุปแชท-OA_${f}_ถึง_${t}`) + '.' + ext;
}

function oa_download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout((() => URL.revokeObjectURL(a.href)), 3e3);
}

window.oa_exportCSV = async function() {
  if (!oa_can('oa_chat_export')) {
    oa_alert('ไม่มีสิทธิ์ดาวน์โหลด', '', 'error');
    return;
  }
  const rows = oa_filtered();
  if (!rows.length) {
    oa_alert('ไม่มีข้อมูลในช่วง/ตัวกรองที่เลือก', '', 'warning');
    return;
  }
  const o = window._oa, groups = oa_summaryByShift(rows);
  const dateTxt = oa_fmtLong(o._viewFrom, o._viewTo), note = oa_filterNote();
  const btn = document.getElementById('oaBtnCsv'), lbl = btn && btn.querySelector('span:not(.material-icons)');
  const old = lbl ? lbl.textContent : '';
  if (btn) {
    btn.disabled = true;
    if (lbl) lbl.textContent = 'กำลังสร้าง…';
  }
  try {
    const ExcelJS = await oa_loadExcelJS();
    oa_download(new Blob([ await oa_buildXlsx(ExcelJS, groups, rows, dateTxt, note) ], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    }), oa_fileName('xlsx'));
  } catch (e) {
    console.warn('[OA] xlsx failed → csv', e);
    oa_download(new Blob([ '\ufeff' + oa_buildCsv(groups, rows, dateTxt, note) ], {
      type: 'text/csv;charset=utf-8'
    }), oa_fileName('csv'));
    oa_alert('สร้างไฟล์ Excel ไม่สำเร็จ', 'ให้ไฟล์ CSV แทน (เปิดด้วย Excel ได้เหมือนกัน)', 'warning');
  } finally {
    if (btn) {
      btn.disabled = false;
      if (lbl) lbl.textContent = old;
    }
  }
};

async function oa_buildXlsx(ExcelJS, groups, rows, dateTxt, note) {
  const wb = new ExcelJS.Workbook;
  wb.creator = 'K36';
  const FONT = 'Tahoma';
  const fill = argb => ({
    type: 'pattern',
    pattern: 'solid',
    fgColor: {
      argb: argb
    }
  });
  const thin = argb => ({
    style: 'thin',
    color: {
      argb: argb
    }
  });
  const num = n => Number(n).toLocaleString('en-US');
  const avg = (t, p) => p ? (t / p).toLocaleString('en-US', {
    maximumFractionDigits: 1
  }) : '0';
  const setRow = (ws, r, vals) => {
    const row = ws.getRow(r);
    vals.forEach(((v, i) => {
      row.getCell(i + 1).value = v;
    }));
    return row;
  };
  const band = (ws, r, last, text, font, bg, h) => {
    ws.mergeCells(`A${r}:${last}${r}`);
    const c = ws.getCell(`A${r}`);
    c.value = text;
    c.font = Object.assign({
      name: FONT
    }, font);
    if (bg) c.fill = fill(bg);
    c.alignment = {
      vertical: 'middle',
      indent: 1
    };
    if (h) ws.getRow(r).height = h;
    return c;
  };
  const head = (ws, title, widths) => {
    ws.columns = widths.map((w => ({
      width: w
    })));
    const last = String.fromCharCode(64 + widths.length);
    ws.mergeCells(`A1:${last}1`);
    Object.assign(ws.getCell('A1'), {
      value: title,
      font: {
        name: FONT,
        size: 15,
        bold: true,
        color: {
          argb: 'FF0F172A'
        }
      }
    });
    ws.mergeCells(`A2:${last}2`);
    Object.assign(ws.getCell('A2'), {
      value: dateTxt,
      font: {
        name: FONT,
        size: 12,
        bold: true,
        color: {
          argb: 'FF047857'
        }
      }
    });
    ws.mergeCells(`A3:${last}3`);
    ws.getCell('A3').value = 'นับตามวันทำงาน (ตัดรอบ 08:00) · กะจากตารางกะ · เว็บจากตารางจัดหน้าที่' + (note ? ' · ตัวกรอง: ' + note : '') + ' · ดึงข้อมูล ' + (new Date).toLocaleString('th-TH', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
    ws.getCell('A3').font = {
      name: FONT,
      size: 9,
      color: {
        argb: 'FF64748B'
      }
    };
    ws.getCell('A3').alignment = {
      wrapText: true,
      vertical: 'top'
    };
    ws.getRow(1).height = 24;
    ws.getRow(2).height = 19;
    ws.getRow(3).height = 26;
    return 5;
  };
  const colHead = (ws, r, labels) => {
    const row = setRow(ws, r, labels);
    row.eachCell((c => {
      c.font = {
        name: FONT,
        bold: true,
        size: 10,
        color: {
          argb: 'FF475569'
        }
      };
      c.fill = fill('FFF1F5F9');
      c.border = {
        bottom: thin('FFCBD5E1')
      };
    }));
    row.getCell(1).alignment = {
      horizontal: 'center'
    };
    row.getCell(labels.length).alignment = {
      horizontal: 'right'
    };
  };
  const person = (ws, r, vals) => {
    const row = setRow(ws, r, vals);
    row.getCell(1).alignment = {
      horizontal: 'center'
    };
    row.getCell(vals.length).numFmt = '#,##0';
    row.eachCell((c => {
      c.font = {
        name: FONT,
        size: 11
      };
      c.border = {
        bottom: thin('FFEEF2F6')
      };
    }));
  };
  const total = (ws, r, ncol, label, n, style) => {
    const vals = new Array(ncol).fill(null);
    vals[1] = label;
    vals[ncol - 1] = n;
    const row = setRow(ws, r, vals);
    row.getCell(ncol).numFmt = '#,##0';
    const white = style !== 'site', bg = style === 'shift' ? 'FF334155' : style === 'grand' ? 'FF047857' : null;
    for (let i = 1; i <= ncol; i++) {
      const c = row.getCell(i);
      c.font = {
        name: FONT,
        size: 11,
        bold: true,
        color: {
          argb: white ? 'FFFFFFFF' : 'FF0F172A'
        }
      };
      c.border = {
        top: thin('FF94A3B8')
      };
      if (bg) c.fill = fill(bg);
    }
    if (style !== 'site') row.height = 20;
  };
  const ws = wb.addWorksheet('แยกตามกะและเว็บ', {
    views: [ {
      showGridLines: false
    } ]
  });
  let r = head(ws, 'สรุปจำนวนแชท LINE OA · แยกตามกะและเว็บ', [ 8, 36, 22 ]);
  groups.forEach((sh => {
    band(ws, r++, 'C', `${sh.label}  ·  ${sh.people} คน  ·  ${num(sh.total)} แชท  ·  เฉลี่ย ${avg(sh.total, sh.people)} แชท/คน`, {
      size: 13,
      bold: true,
      color: {
        argb: 'FFFFFFFF'
      }
    }, 'FF1E293B', 26);
    r++;
    sh.sites.forEach((g => {
      const c = band(ws, r++, 'C', `${g.site === 'ไม่ระบุเว็บ' ? 'ไม่ระบุเว็บ (ไม่มีในตารางจัดหน้าที่)' : 'เว็บ ' + g.site}  ·  ${g.people.length} คน  ·  ${num(g.total)} แชท  ·  เฉลี่ย ${avg(g.total, g.people.length)}/คน`, {
        size: 11,
        bold: true,
        color: {
          argb: 'FF065F46'
        }
      }, 'FFD1FAE5', 21);
      c.border = {
        left: {
          style: 'medium',
          color: {
            argb: 'FF10B981'
          }
        }
      };
      colHead(ws, r++, [ 'อันดับ', 'พนักงาน', 'จำนวนแชทที่ตอบ' ]);
      g.people.forEach(((p, i) => person(ws, r++, [ i + 1, p.name, p.n ])));
      total(ws, r++, 3, g.site === 'ไม่ระบุเว็บ' ? 'รวมไม่ระบุเว็บ' : 'รวมเว็บ ' + g.site, g.total, 'site');
      r++;
    }));
    total(ws, r++, 3, 'รวม' + sh.short, sh.total, 'shift');
    r += 2;
  }));
  total(ws, r, 3, 'รวมทุกกะ', rows.length, 'grand');
  const by = {};
  rows.forEach((x => {
    const k = oa_ukey(x);
    const p = by[k] || (by[k] = {
      name: oa_nameOf(x),
      n: 0,
      shifts: new Set
    });
    p.n++;
    p.shifts.add(oa_shiftOf(x) || '-');
  }));
  const order = oa_shiftList().concat(['-']);
  const all = Object.values(by).sort(((a, b) => b.n - a.n || a.name.localeCompare(b.name, 'th')));
  const ws2 = wb.addWorksheet('รวมทุกคน', {
    views: [ {
      showGridLines: false
    } ]
  });
  let r2 = head(ws2, 'สรุปจำนวนแชท LINE OA · รวมทุกคน', [ 8, 36, 14, 22 ]);
  colHead(ws2, r2++, [ 'อันดับ', 'พนักงาน', 'กะ', 'จำนวนแชทที่ตอบ' ]);
  all.forEach(((p, i) => person(ws2, r2++, [ i + 1, p.name, [ ...p.shifts ].sort(((a, b) => order.indexOf(a) - order.indexOf(b))).join(', '), p.n ])));
  total(ws2, r2, 4, 'รวม', rows.length, 'grand');
  [ ws, ws2 ].forEach((s => {
    s.pageSetup = {
      paperSize: 9,
      orientation: 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: {
        left: .5,
        right: .5,
        top: .6,
        bottom: .6,
        header: .3,
        footer: .3
      }
    };
  }));
  return wb.xlsx.writeBuffer();
}

function oa_buildCsv(groups, rows, dateTxt, note) {
  const esc = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const L = [ [ esc('สรุปจำนวนแชท LINE OA · แยกตามกะและเว็บ') ], [ esc(dateTxt) ] ];
  if (note) L.push([ esc('ตัวกรอง: ' + note) ]);
  L.push([]);
  groups.forEach((sh => {
    L.push([ esc(`${sh.label} (${sh.people} คน · ${sh.total} แชท)`) ]);
    sh.sites.forEach((g => {
      L.push([ esc(`${g.site === 'ไม่ระบุเว็บ' ? 'ไม่ระบุเว็บ' : 'เว็บ ' + g.site} (${g.people.length} คน)`) ]);
      L.push([ 'อันดับ', 'พนักงาน', 'จำนวนแชทที่ตอบ' ].map(esc));
      g.people.forEach(((p, i) => L.push([ i + 1, p.name, p.n ].map(esc))));
      L.push([ '', g.site === 'ไม่ระบุเว็บ' ? 'รวมไม่ระบุเว็บ' : 'รวมเว็บ ' + g.site, g.total ].map(esc));
      L.push([]);
    }));
    L.push([ '', 'รวม' + sh.short, sh.total ].map(esc));
    L.push([]);
    L.push([]);
  }));
  L.push([ '', 'รวมทุกกะ', rows.length ].map(esc));
  return L.map((x => x.join(','))).join('\r\n');
}

window.initOaChat = async function() {
  const o = window._oa;
  o.open = new Set;
  o.dept = 'ALL';
  o.shift = 'ALL';
  o.site = 'ALL';
  o.oaline = 'ALL';
  const si = document.getElementById('oaSearch');
  if (si) si.value = '';
  const b = document.getElementById('oaBtnCsv');
  if (b) b.style.display = oa_can('oa_chat_export') ? '' : 'none';
  oa_setTab('list');
  if (typeof window.registerPageInterval === 'function') {
    window.registerPageInterval(setInterval(oa_tick, 6e4));
    window.registerPageInterval(setInterval(oa_readTick, 3e4));
    // วาดใหม่ทุก 20 วิ (ไม่โหลดข้อมูล) ให้รายการที่ครบ 10 นาทีย้ายจากแท็บ "เพิ่งเปิด" ไป "อ่านแล้วไม่ตอบ" เอง
    window.registerPageInterval(setInterval(() => { if (oa_isCurrent() && !document.hidden && window._oa && window._oa.tab === 'read') oa_renderRead(); }, 2e4));
  }
  oa_loadRead();
  oa_syncReadSub();
  const today = oa_workDate(0);
  const hasToday = () => !!o._loadedFrom && o._loadedFrom <= today && o._loadedTo >= today;
  if (!hasToday() && oa_applyCache(await oa_cacheGet())) oa_setUpdated('กำลังอัปเดต…');
  window.oa_setRange('today', true);
  if (hasToday()) {
    await window.oa_refresh('light');
    oa_loadBackground();
  } else {
    oa_loadFast();
  }
};

window.oa_copyName = function(ev, name) {
  ev.stopPropagation();
  const done = () => oa_copyToast(name);
  const fb = () => {
    try {
      const t = document.createElement('textarea');
      t.value = name;
      document.body.appendChild(t);
      t.select();
      document.execCommand('copy');
      t.remove();
    } catch (e) {}
    done();
  };
  try {
    navigator.clipboard.writeText(name).then(done, fb);
  } catch (e) {
    fb();
  }
};

function oa_copyToast(name) {
  let tp = document.getElementById('oaCopyToast');
  if (!tp) {
    tp = document.createElement('div');
    tp.id = 'oaCopyToast';
    document.body.appendChild(tp);
    tp.style.cssText = 'position:fixed;left:50%;bottom:28px;transform:translateX(-50%) translateY(16px);z-index:99999;background:#111827;color:#fff;padding:11px 18px;border-radius:12px;font:700 13px \'Segoe UI\',Tahoma;box-shadow:0 10px 30px rgba(0,0,0,.4);border:1px solid rgba(16,185,129,.5);opacity:0;transition:.18s;white-space:nowrap;max-width:80vw;overflow:hidden;text-overflow:ellipsis;pointer-events:none;';
  }
  tp.innerHTML = '<span style="color:#34d399;font-weight:900;margin-right:7px">✓</span>คัดลอกชื่อแล้ว · ' + oa_esc(name);
  requestAnimationFrame((() => {
    tp.style.opacity = '1';
    tp.style.transform = 'translateX(-50%) translateY(0)';
  }));
  clearTimeout(tp._t);
  tp._t = setTimeout((() => {
    tp.style.opacity = '0';
    tp.style.transform = 'translateX(-50%) translateY(16px)';
  }), 1600);
}


window._oaAct = window._oaAct || { rows: [] };
window.oa_loadAct = async function (force) {
    const f = document.getElementById('oaFrom').value, t = document.getElementById('oaTo').value;
    const A = window._oaAct;
    const sameRange = A._from === f && A._to === t && A.loaded;
    if (sameRange) {
        oa_renderAct();
        if (!force && Date.now() - (A._at || 0) < 30000) return;
    } else {
        const L = document.getElementById('oaActList'); if (L) L.innerHTML = '<div class="text-center text-slate-400 py-10 text-sm"><span class="material-icons animate-spin" style="vertical-align:middle">sync</span> กำลังโหลด...</div>';
    }
    A._reqId = (A._reqId || 0) + 1; const myReq = A._reqId;
    const T0 = Date.now();
    const log = (m) => console.log('[OA ดำเนินการ] ' + m + ' · ' + (Date.now() - T0) + ' ms');
    try {
        const PAGE = 1000;
        const p2 = n => String(n).padStart(2, '0');
        const d0 = new Date(f + 'T12:00:00'); d0.setDate(d0.getDate() - 30);
        const f0 = d0.getFullYear() + '-' + p2(d0.getMonth() + 1) + '-' + p2(d0.getDate());
        const COLS = 'work_date, username, action, oa_name, chat_id, chat_name, acted_at';
        // ดึงทีละหน้าจนหมด (ไม่นับ count) เรียง acted_at + chat_id ให้คงที่
        const fetchSpan = async (a, b) => {
            let all = [];
            for (let off = 0; off < 50 * PAGE; off += PAGE) {
                const { data, error } = await window.appDB.from('oa_actions').select(COLS).gte('work_date', a).lte('work_date', b).order('acted_at', { ascending: false }).order('chat_id', { ascending: true }).range(off, off + PAGE - 1);
                if (error) throw error;
                all = all.concat(data || []);
                if (!data || data.length < PAGE) break;
            }
            return all;
        };
        // 1) ช่วงที่เลือกก่อน → แสดงทันที
        const inRange = await fetchSpan(f, t);
        if (myReq !== A._reqId) return;
        log('ช่วงที่เลือก ' + inRange.length + ' แถว');
        A.rows = inRange; A._from = f; A._to = t; A.loaded = true; A._at = Date.now(); A._backfilled = false;
        oa_renderAct();
        // 2) ย้อน 30 วันก่อนหน้า (หาเคส "ยังติดป้ายค้างอยู่") ตามหลัง แล้ววาดใหม่
        const dayBefore = new Date(f + 'T12:00:00'); dayBefore.setDate(dayBefore.getDate() - 1);
        const fb = dayBefore.getFullYear() + '-' + p2(dayBefore.getMonth() + 1) + '-' + p2(dayBefore.getDate());
        const older = await fetchSpan(f0, fb);
        if (myReq !== A._reqId) return;
        log('ย้อนหลัง 30 วัน ' + older.length + ' แถว');
        A.rows = inRange.concat(older); A._backfilled = true;
        oa_renderAct();
        // 3) "เว็บ" ของเคส: ตารางจัดหน้าที่เฉพาะวันที่มีการกด — เติมตามหลัง
        const days = [...new Set(A.rows.map(r => r.work_date).filter(Boolean))].sort();
        const need = days.filter(d => !(A._smDays || {})[d]);
        if (need.length) {
            A.siteMap = A.siteMap || {}; A._smDays = A._smDays || {};
            const chunks = []; for (let i = 0; i < need.length; i += 15) chunks.push(need.slice(i, i + 15));
            for (const ch of chunks) {
                const wm = await oa_fetchSitesDays(ch);
                if (myReq !== A._reqId) return;
                Object.assign(A.siteMap, wm); ch.forEach(d => { A._smDays[d] = true; });
            }
            log('ตารางจัดหน้าที่ ' + need.length + ' วัน');
            oa_renderAct();
        }
    } catch (e) {
        if (myReq !== A._reqId) return;
        console.warn('[OA ดำเนินการ] โหลดไม่ได้', e);
        if (!sameRange) { const L = document.getElementById('oaActList'); if (L) L.innerHTML = '<div class="text-center text-red-400 py-10 text-sm">โหลดไม่ได้ — ลองกดรีเฟรชอีกครั้ง<br><span class="text-xs text-slate-400">' + oa_esc(e && e.message || e) + '</span></div>'; }
    }
};
window.oa_setActSite = function (s) {
    const o = window._oa;
    o.actSite = s === 'ALL' || o.actSite === s ? 'ALL' : s;
    oa_renderAct();
};
window.oa_renderAct = function () {
    const o = window._oa, q = String((document.getElementById('oaActSearch') || {}).value || '').toLowerCase();
    const rows = window._oaAct.rows.slice();
    const F = window._oaAct._from || '', T = window._oaAct._to || '';
    // (7) เว็บของเคส: ใช้ตารางจัดหน้าที่ของช่วงที่แท็บนี้โหลดเอง (ย้อน 30 วัน) ก่อน แล้วค่อยของแท็บรายการแชท
    const actSites = (r) => { const k = (r.username||'').toUpperCase().trim()+'|'+r.work_date; const s = (window._oaAct.siteMap || {})[k] || o.siteMap[k]; return s?[...s]:[]; };
    // 1) ประกอบเป็น "เคส" ก่อน: ใส่ป้าย → (เอาออก) = 1 เคส · กดซ้ำหลายครั้งในแชทเดียวไม่นับเพิ่ม
    const CASES = [], byChat = {};
    rows.slice().sort((a,b)=>oa_ts(a.acted_at)-oa_ts(b.acted_at)).forEach(x => {
        const k = x.chat_id, open = byChat[k];
        if (x.action==='add' || x.action==='todo') {
            if (open && !open.remAt) return;                                    // ยังติดป้ายอยู่แล้ว กดใส่ซ้ำ → ไม่นับเคสใหม่
            CASES.push({ chat_id:k, name:x.chat_name, oa:x.oa_name, addBy:x.username, addAt:x.acted_at, addDate:x.work_date, remBy:null, remAt:null, remDate:null, sites:actSites(x) }); byChat[k]=CASES[CASES.length-1];
        }
        else if (x.action==='remove') {
            if (open && !open.remAt) { open.remBy=x.username; open.remAt=x.acted_at; open.remDate=x.work_date; open.name=open.name||x.chat_name; open.oa=open.oa||x.oa_name; actSites(x).forEach(s => { if (!open.sites.includes(s)) open.sites.push(s); }); byChat[k]=null; }
            else if (x.work_date >= F) { CASES.push({ chat_id:k, name:x.chat_name, oa:x.oa_name, addBy:null, addAt:null, addDate:null, remBy:x.username, remAt:x.acted_at, remDate:x.work_date, sites:actSites(x) }); }
        }
    });
    // 2) ยังค้าง = แสดงเสมอ (ใส่ไว้วันไหนก็ตาม) · เอาออกแล้ว = เฉพาะที่เอาออกในช่วงวันที่ที่เลือก
    let groups = CASES.filter(c => !c.remAt || (c.remDate >= F && c.remDate <= T)).map(c=>({ ...c, sortAt:c.remAt||c.addAt })).sort((a,b)=>oa_ts(b.sortAt)-oa_ts(a.sortAt));
    // 3) ชิปเว็บ นับเป็นเคส
    const siteCnt = {};
    groups.forEach(c => c.sites.forEach(s => { siteCnt[s] = (siteCnt[s] || 0) + 1; }));
    const siteList = Object.keys(siteCnt).sort();
    if (!o.actSite || (o.actSite !== 'ALL' && !siteCnt[o.actSite])) o.actSite = 'ALL';
    const sb = document.getElementById('oaActSites');
    if (sb) {
        sb.innerHTML = `<button class="oa-chip oa-all ${o.actSite === 'ALL' ? 'on' : ''}" onclick="oa_setActSite('ALL')">ทั้งหมด<i>${groups.length}</i></button>` + siteList.map(s => `<button class="oa-chip ${o.actSite === s ? 'on' : ''}" onclick="oa_setActSite('${oa_jsq(s)}')">${oa_esc(s)}<i>${siteCnt[s]}</i></button>`).join('');
        const box = sb.closest('.oa-actf-box'); if (box) box.style.display = siteList.length ? '' : 'none';
    }
    document.querySelectorAll('#oaActRangeSeg button').forEach(b => b.classList.toggle('on', b.dataset.r === o.range));
    groups = groups.filter(c =>
        (o.actSite==='ALL' || c.sites.includes(o.actSite)) &&
        (!q || String(c.addBy||'').toLowerCase().includes(q) || String(c.remBy||'').toLowerCase().includes(q) || String(c.name||'').toLowerCase().includes(q)));
    const nPend = groups.filter(c=>!c.remAt).length, nDone = groups.filter(c=>c.remAt).length;
    const bf = document.getElementById('oaActBackfill'); if (bf) bf.style.display = window._oaAct._backfilled === false ? '' : 'none';
    const S=(id,v)=>{const e=document.getElementById(id);if(e)e.textContent=v;};
    S('oaActAdd', nPend); S('oaActRem', nDone);
    const L = document.getElementById('oaActList'); if (!L) return;
    if (!groups.length) { L.innerHTML = '<div class="text-center text-slate-400 py-10 text-sm">ยังไม่มีการกดดำเนินการ</div>'; return; }
    const esc = oa_esc;
    const tm = (ts) => { try { const d=new Date(ts); return d.toLocaleDateString('th-TH',{day:'2-digit',month:'2-digit'})+' '+d.toLocaleTimeString('th-TH',{hour:'2-digit',minute:'2-digit',second:'2-digit'}); } catch(e){return '';} };
    const card = (c) => {
        const nm = c.name || ('ลูกค้า '+String(c.chat_id).slice(-6)); const pending=!c.remAt;
        const addL = c.addAt ? `<div class="pc-ev"><span class="pc-badge add">📌 ใส่</span><b>${esc(c.addBy)}</b><span class="pc-t">${tm(c.addAt)}</span></div>` : '';
        const remL = c.remAt ? `<div class="pc-ev"><span class="pc-badge rem">↩️ เอาออก</span><b>${esc(c.remBy)}</b><span class="pc-t">${tm(c.remAt)}</span></div>` : `<div class="pc-ev pc-wait"><span class="pc-badge wait">⏳</span>ยังไม่มีใครเอาออก</div>`;
        return `<div class="pc ${pending?'pc-pending':'pc-done'}"><div class="pc-head"><div class="pc-name"><button class="pc-copy" onclick="oa_copyName(event,'${oa_jsq(nm)}')" title="คัดลอกชื่อ"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg></button>${esc(nm)}${c.oa?`<span class="pc-oa">${esc(c.oa)}</span>`:''}</div></div><div class="pc-body">${addL}${remL}</div></div>`;
    };
    const PER = window.OA_ACT_PER || 20;
    const akey = [o.actSite, q, window._oaAct._from, window._oaAct._to].join('|');
    if (o._actKey !== akey) { o._actKey = akey; o.actPage = 1; }
    const pages = Math.max(1, Math.ceil(groups.length / PER));
    o.actPage = Math.min(Math.max(1, o.actPage || 1), pages);
    L.innerHTML = groups.slice((o.actPage - 1) * PER, o.actPage * PER).map(card).join('') + oa_pagerHtml(o.actPage, pages, groups.length, 'oa_gotoActPage', 'เคส');
};

// ===================== แท็บ "อ่านไม่ตอบ" =====================
// ข้อมูลจากส่วนเสริม Chrome (นับแชท ≥3.4.0) → ตาราง oa_views
//   1 แถว = พนักงาน 1 คน เปิดอ่านแชทที่ลูกค้ารอตอบ (opened_at) · resolved_at = เวลาที่มีใครก็ได้ตอบแชทนั้น
// กติกา: เปิดอ่านแล้วเกิน OA_READ_MIN นาทียังไม่มีใครตอบ = "อ่านแล้วไม่ตอบ" (เก็บเป็นประวัติ ตอบทีหลังก็ยังอยู่ พร้อมชื่อคนตอบ)
//        ยังไม่ถึง = "เพิ่งเปิด" · ตอบทันภายในเวลา = ไม่แสดง
window.OA_READ_MIN = window.OA_READ_MIN || 10;
window._oaRead = window._oaRead || { rows: [], loaded: false };

// (15) อยู่แท็บอื่น: โหลดเบาๆ ทุก 2 นาทีพอ (ไว้ให้ตัวเลขบนแท็บอัปเดต) · อยู่แท็บนี้: ทุก 30 วิเหมือนเดิม
window.oa_readTick = function () {
    if (!oa_isCurrent() || document.hidden) return;
    const R = window._oaRead;
    if (!oa_readSubAlive()) R._stale = true;
    if (window._oa.tab !== 'read' && R.loaded && Date.now() - (R._at || 0) < 2 * 60000 && !R._stale) return;
    R._stale = false;
    oa_loadRead();
};

// ช่วงวันที่ของประวัติ (วันทำงาน ตัด 08:00) — ค่าเริ่มต้น = วันนี้
function oa_readRange() {
    const f = document.getElementById('oaReadFrom'), t = document.getElementById('oaReadTo');
    const today = oa_workDate(0);
    if (f && !f.value) f.value = today;
    if (t && !t.value) t.value = today;
    let from = (f && f.value) || today, to = (t && t.value) || today;
    if (from > to) { const x = from; from = to; to = x; }
    return { from, to };
}
// (AP94) ผู้ใช้แก้วันที่เอง: ห้าม "จาก" เลย "ถึง" — ปรับอีกช่องให้ตามอัตโนมัติ แล้วค่อยโหลด (เลือกวันอนาคตได้ตามปกติ)
window.oa_readDateChanged = function (which) {
    const f = document.getElementById('oaReadFrom'), t = document.getElementById('oaReadTo');
    if (!f || !t) return oa_loadRead(true);
    const today = oa_workDate(0);
    if (!f.value) f.value = t.value || today;
    if (!t.value) t.value = f.value || today;
    if (f.value > t.value) { if (which === 'from') t.value = f.value; else f.value = t.value; }
    oa_loadRead(true);
};
// ปุ่มลัด: ย้อนกี่วันทำงาน (จาก, ถึง) — วันนี้ = (0,0) · เมื่อวาน = (1,1) · 7 วัน = (6,0)
window.oa_readQuickRange = function (fromBack, toBack) {
    const f = document.getElementById('oaReadFrom'), t = document.getElementById('oaReadTo');
    if (f) f.value = oa_workDate(-Number(fromBack || 0));
    if (t) t.value = oa_workDate(-Number(toBack || 0));
    oa_loadRead(true);
};

window.oa_loadRead = async function (force) {
    const R = window._oaRead;
    const { from, to } = oa_readRange();
    const rangeKey = from + '|' + to;
    if (!force && R.loaded && R._range === rangeKey && Date.now() - (R._at || 0) < 15000) { oa_renderRead(); return; }
    if (R._busy) { R._again = R._again || !!force; return; }   // กำลังโหลดอยู่ → จำไว้ โหลดซ้ำทันทีที่เสร็จ (เดิมทิ้งสัญญาณ realtime ไปเลย ต้องรอรอบ 30 วิ)
    R._busy = true;
    try {
        const cols = 'id, work_date, user_id, username, oa_id, oa_name, chat_id, chat_name, opened_at, resolved_at, resolved_by';
        // ยังไม่มีใครตอบ = แสดงเสมอ (ปัญหาสด) · ตอบแล้ว = เฉพาะในช่วงวันที่ที่เลือก (ประวัติ)
        // แยกเป็น 2 คำถาม + ดึงทีละหน้า (AP84): เดิมรวมเป็นคำถามเดียว limit 3000 เรียงตาม opened_at ล่าสุดก่อน
        //   → เลือกช่วงกว้าง (7/30 วัน) แถว "ตอบแล้ว" ของวันล่าสุดมีเป็นพัน ดันแถว "ยังไม่ตอบ" ที่เก่ากว่าหลุดจาก 3000 → หายจากหน้าจอ
        //   ทั้งที่เลือก "เมื่อวาน" (แถวน้อยกว่า) กลับเห็นครบ
        const PAGE = 1000, MAXP = 30;
        const fetchAll = async (mk) => {
            const out = [];
            for (let i = 0; i < MAXP; i++) {
                const { data, error } = await mk().order('opened_at', { ascending: false }).order('id', { ascending: false }).range(i * PAGE, (i + 1) * PAGE - 1);
                if (error) throw error;
                out.push(...(data || []));
                if (!data || data.length < PAGE) return { rows: out, cut: false };
            }
            return { rows: out, cut: true };
        };
        // แถว "ตอบแล้ว" ส่วนใหญ่คือตอบทัน (ไม่แสดง) → ถ้าตารางมีคอลัมน์ late_sec (ดู sql/oa_views.sql) กรองที่ฐานข้อมูลเลย เหลือเฉพาะที่ช้าเกินเกณฑ์ เร็วกว่ามาก
        const minSec = (window.OA_READ_MIN || 10) * 60;
        const doneQ = () => window.appDB.from('oa_views').select(cols).not('resolved_at', 'is', null).gte('work_date', from).lte('work_date', to);
        const fetchDone = async () => {
            if (R._noLateCol) return fetchAll(doneQ);
            try { return await fetchAll(() => doneQ().gte('late_sec', minSec)); }
            catch (e) { if (/late_sec/.test(String(e && e.message))) { R._noLateCol = true; return fetchAll(doneQ); } throw e; }
        };
        const [open, done] = await Promise.all([
            fetchAll(() => window.appDB.from('oa_views').select(cols).is('resolved_at', null)),
            fetchDone(),
        ]);
        R.rows = open.rows.concat(done.rows); R._cut = done.cut; R.loaded = true; R._at = Date.now(); R._range = rangeKey; R._err = null;
    } catch (e) {
        R._err = e && (e.message || String(e));
    } finally { R._busy = false; }
    oa_renderRead();
    if (R._again) { R._again = false; oa_loadRead(true); }
};

// เว็บของไลน์ OA: ตัดอักขระพิเศษออกแล้วเทียบกับชื่อเว็บใน TEAM_LIST (เช่น "JUN8-8" → JUN88 → Jun88, "MK8 ช่อง2" → MK8)
// override ได้ด้วย window.OA_SITE_MAP = { 'ชื่อ OA': 'เว็บ' }
window.OA_SITE_UNKNOWN = 'ไม่ทราบเว็บ';
function oa_siteOfOa(oaName) {
    const nm = String(oaName || '').trim();
    if (!nm) return window.OA_SITE_UNKNOWN;
    const map = window.OA_SITE_MAP || {};
    if (map[nm]) return map[nm];
    const norm = v => String(v || '').toUpperCase().replace(/[^A-Z0-9ก-๙]/g, '');
    const n = norm(nm);
    const teams = (typeof TEAM_LIST !== 'undefined' && Array.isArray(TEAM_LIST) ? TEAM_LIST : []).slice();
    // (13) ชื่อย่อจากตั้งค่าระบบ (เช่น jun = Jun88) ใช้ก่อน แล้วค่อยชื่อเว็บเต็ม — เทียบคำยาวก่อนกันคำสั้นไปโผล่ในชื่ออื่น
    let aliasMap = {};
    try { aliasMap = typeof window.teamAliasMap === 'function' ? window.teamAliasMap() : {}; } catch (e) {}
    const cands = [];
    teams.forEach(t => { (aliasMap[t] || []).forEach(a => cands.push([norm(a), t])); cands.push([norm(t), t]); });
    cands.sort((a, b) => b[0].length - a[0].length);
    for (const [tn, t] of cands) { if (tn && tn.length >= 2 && (n.startsWith(tn) || n.includes(tn))) return t; }
    return window.OA_SITE_UNKNOWN;
}

// เรียลไทม์: ตาราง oa_views เปลี่ยน (เปิดอ่านใหม่ / มีคนตอบ / ชื่อเปลี่ยน) → โหลดใหม่ทันที ไม่ต้อง F5
// ต้องเปิด realtime ให้ตาราง: alter publication supabase_realtime add table public.oa_views;  (อยู่ใน sql/oa_views.sql)
function oa_readSubAlive() {
    const ch = window._oaReadCh;
    return !!(ch && window._pageSubscriptions && window._pageSubscriptions.has(ch));
}
function oa_syncReadSub() {
    const want = oa_isCurrent() && !document.hidden && !!window._oa && window._oa.tab === 'read';
    const alive = oa_readSubAlive();
    if (want && !alive) { oa_subscribeRead(); return true; }
    if (!want && alive) {
        const ch = window._oaReadCh;
        window._oaReadCh = null;
        try { window.appDB.removeChannel(ch); } catch (e) {}
        if (window._pageSubscriptions) window._pageSubscriptions.delete(ch);
        if (window._oaRead) window._oaRead._stale = true;
    }
    return false;
}
function oa_subscribeRead() {
    if (!window.appDB || typeof window.appDB.channel !== 'function') return;
    if (oa_readSubAlive()) return;
    try {
        let t = null;
        const ch = window.appDB.channel('oa-views-live-' + Date.now())
            .on('postgres_changes', { event: '*', schema: 'public', table: 'oa_views' }, (p) => {
                // (AP89) เอาแถวที่เปลี่ยนมาอัปเดตหน้าจอทันที ไม่ต้องรอโหลดทั้งชุด (ช่วงวันกว้างโหลดหลายวิ) แล้วค่อยโหลดเต็มตามหลัง
                const T = () => new Date().toLocaleTimeString('th-TH', { hour12: false }) + '.' + String(Date.now() % 1000).padStart(3, '0');
                try {
                    const R = window._oaRead, row = p && p.new;
                    const tag = row ? (p.eventType + ' ' + (row.chat_name || row.chat_id) + ' ' + (row.username || '') + (row.resolved_by ? ' → ตอบโดย ' + row.resolved_by : '')) : p.eventType;
                    if (R && R.loaded && row && row.id != null) {
                        const i = R.rows.findIndex(r => r.id === row.id);
                        if (p.eventType === 'DELETE') { if (i >= 0) R.rows.splice(i, 1); }
                        else if (i >= 0) R.rows[i] = Object.assign({}, R.rows[i], row);
                        else R.rows.push(row);
                        const t0 = Date.now();
                        if (oa_isCurrent()) oa_renderRead();
                        console.log('[OA อ่านไม่ตอบ] 📡 ' + T() + ' realtime ' + tag + ' · วาดใหม่ ' + (Date.now() - t0) + ' ms · แถวในหน่วยความจำ ' + (i >= 0 ? 'อัปเดต' : 'เพิ่มใหม่'));
                    } else console.log('[OA อ่านไม่ตอบ] 📡 ' + T() + ' realtime ' + tag + ' · ยังไม่โหลด/ไม่มี id → ข้าม');
                } catch (e) { console.warn('[OA อ่านไม่ตอบ] realtime handler error', e); }
                // โหลดเต็มตามหลัง "อย่างมากทุก 3 วิ" (throttle) — ห้ามใช้แบบรอให้เงียบ (debounce) เพราะตารางนี้มีสัญญาณเข้าทุก 1–2 วิ จากพนักงานทุกคน
                // แบบเดิมรอเงียบ 0.4 วิ → ไม่เคยเงียบ → ไม่เคยโหลด → ไปรอรอบ 30 วิ (นี่คือสาเหตุที่การ์ดย้ายช้า)
                if (window._oa.tab !== 'read') { window._oaRead._stale = true; return; }   // (15) ไม่ได้เปิดแท็บนี้ → แค่จำว่าข้อมูลเก่า ไม่โหลดเต็มทุก 3 วิ
                if (!t) t = setTimeout(async () => { t = null; if (!oa_isCurrent()) return; const a = Date.now(); await oa_loadRead(true); console.log('[OA อ่านไม่ตอบ] 🔄 ' + T() + ' โหลดเต็มหลัง realtime เสร็จ ใช้เวลา ' + (Date.now() - a) + ' ms · แถว ' + window._oaRead.rows.length); }, 3000);
            })
            .subscribe();
        if (typeof window.registerPageSubscription === 'function') window.registerPageSubscription(ch);
        window._oaReadCh = ch;
    } catch (e) {}
}

// แท็บย่อย (AP86): read = อ่านไม่ตอบเกิน 10 นาที ยังไม่มีใครตอบ (ค่าเริ่มต้น) · late = เกิน 10 นาทีแล้วค่อยมีคนมาเคลียร์ (ประวัติ)
// "เพิ่งเปิด ยังไม่ถึง 10 นาที" ไม่แสดงแล้ว (นับในสถิติอย่างเดียว)
window.oa_setReadView = function (v) {
    window._oa.readView = v === 'late' ? 'late' : 'read';
    oa_renderRead();
};

window.oa_setReadSite = function (s) {
    const o = window._oa;
    o.readSite = s === 'ALL' || o.readSite === s ? 'ALL' : s;
    oa_renderRead();
};

function oa_readAge(ms) {
    const m = Math.floor(ms / 60000);
    if (m < 1) return 'ไม่ถึง 1 นาที';
    if (m < 60) return m + ' นาที';
    const h = Math.floor(m / 60), mm = m % 60;
    if (h < 24) return h + ' ชม. ' + (mm ? mm + ' นาที' : '');
    return Math.floor(h / 24) + ' วัน ' + (h % 24) + ' ชม.';
}

// ชื่อลูกค้า "จริง" ไหม — ตัด * ช่องว่าง และเครื่องหมายนำหน้าออกแล้วต้องเหลือตัวอักษร
const oa_realName = n => /[\p{L}\p{N}]/u.test(String(n || ''));
window.oa_renderRead = function () {
    const o = window._oa, R = window._oaRead;
    const L = document.getElementById('oaReadList'); if (!L) return;
    const q = ((document.getElementById('oaReadSearch') || {}).value || '').toLowerCase().trim();
    const S = (id, v) => { const e = document.getElementById(id); if (e) e.textContent = v; };
    const now = Date.now(), MIN = (window.OA_READ_MIN || 10) * 60000;
    const esc = oa_esc;
    if (R._err && !R.rows.length) {
        L.innerHTML = `<div class="text-center text-red-400 py-10 text-sm">โหลดไม่ได้ — ตรวจว่าสร้างตาราง oa_views ใน Supabase แล้ว<br><span class="text-xs text-slate-400">${esc(R._err)}</span></div>`;
        return;
    }
    // ลูกค้าบล็อก/ออกจากห้อง/ลบบัญชี (ส่วนขยายปิดให้ด้วย resolved_by='blocked') → ตอบไม่ได้อยู่แล้ว ไม่แสดงเลย
    // (AP92) ช่วงวันที่ใช้กับทุกอย่าง รวมแถวที่ยังไม่ตอบด้วย (นับตามวันทำงานที่เปิดอ่าน) — เดิม "ยังไม่ตอบ" โผล่ทุกวันไม่สนช่วงที่เลือก
    const { from, to } = oa_readRange();
    const rangeTxt = from === to ? from : from + ' ถึง ' + to;
    const inRange = r => r.work_date >= from && r.work_date <= to;
    const rows0 = R.rows.filter(r => r.resolved_by !== 'blocked');
    const rows = rows0.filter(inRange);
    // ยังไม่ตอบที่อยู่นอกช่วง (ค้างจากวันก่อน) — นับไว้บอกผู้ใช้ให้ขยายช่วงดู
    const outChats = new Set(rows0.filter(r => !r.resolved_at && !inRange(r)).map(r => r.oa_id + '|' + r.chat_id)).size;
    // รวมเป็นราย "แชท": 1 การ์ด = ลูกค้า 1 คน ใน OA 1 ตัว · ข้างในลิสต์ทุกคนที่เปิดอ่าน
    const byChat = {};
    rows.forEach(r => {
        const k = r.oa_id + '|' + r.chat_id + '|' + (r.resolved_at ? 'done:' + r.resolved_at : 'open');
        let g = byChat[k];
        if (!g) g = byChat[k] = { key: k, oa_id: r.oa_id, chat_id: r.chat_id, name: r.chat_name, oa: r.oa_name, readers: [], firstAt: r.opened_at, resolved_at: r.resolved_at, resolved_by: r.resolved_by };
        // ชื่อที่มีแต่เครื่องหมาย (เช่น "*" ตอน LINE ยังโหลดชื่อเล่นไม่เสร็จ) = ไม่มีชื่อ → ใช้ชื่อจากแถวอื่นในแชทเดียวกันที่สมบูรณ์กว่า
        if (!oa_realName(g.name) && oa_realName(r.chat_name)) g.name = r.chat_name;
        if (!g.oa && r.oa_name) g.oa = r.oa_name;
        if (r.opened_at < g.firstAt) g.firstAt = r.opened_at;
        g.readers.push(r);
    });
    let groups = Object.values(byChat);
    groups.forEach(g => {
        g.readers.sort((a, b) => String(a.opened_at).localeCompare(String(b.opened_at)));
        const t0 = new Date(g.firstAt).getTime();
        g.age = (g.resolved_at ? new Date(g.resolved_at).getTime() : now) - t0;
        // read = ค้างเกินกำหนด ยังไม่ตอบ · late = ค้างเกินกำหนดแล้วค่อยมีคนตอบ (ประวัติ) · soon = เพิ่งเปิด · ontime = ตอบทัน (ไม่แสดง)
        g.state = g.resolved_at ? (g.age >= MIN ? 'late' : 'ontime') : (g.age >= MIN ? 'read' : 'soon');
    });
    groups = groups.filter(g => g.state !== 'ontime');
    // ชิปเว็บ = เว็บที่ "ไลน์ OA" นั้นสังกัด (เดาจากชื่อ OA เทียบกับรายชื่อเว็บ) ไม่ใช่เว็บที่พนักงานประจำ
    const sitesOf = g => [oa_siteOfOa(g.oa)];
    const siteCnt = {};
    groups.forEach(g => sitesOf(g).forEach(s => { siteCnt[s] = (siteCnt[s] || 0) + 1; }));
    const siteList = Object.keys(siteCnt).sort();
    if (!o.readSite || (o.readSite !== 'ALL' && !siteCnt[o.readSite])) o.readSite = 'ALL';
    const sb = document.getElementById('oaReadSites');
    if (sb) {
        sb.innerHTML = `<button class="oa-chip oa-all ${o.readSite === 'ALL' ? 'on' : ''}" onclick="oa_setReadSite('ALL')">ทั้งหมด<i>${groups.length}</i></button>` + siteList.map(s => `<button class="oa-chip ${o.readSite === s ? 'on' : ''}" onclick="oa_setReadSite('${oa_jsq(s)}')">${esc(s)}<i>${siteCnt[s]}</i></button>`).join('');
        const box = sb.closest('.oa-actf-box'); if (box) box.style.display = siteList.length ? '' : 'none';
    }
    const view = o.readView === 'late' ? 'late' : 'read';
    const inView = g => g.state === view;
    groups = groups.filter(g =>
        inView(g) &&
        (o.readSite === 'ALL' || sitesOf(g).includes(o.readSite)) &&
        (!q || String(g.name || '').toLowerCase().includes(q) || String(g.oa || '').toLowerCase().includes(q) || g.readers.some(r => String(r.username || '').toLowerCase().includes(q))));
    // สถิติ + badge บนแท็บ (นับจากทั้งหมด ไม่สนตัวกรอง)
    const all = Object.values(byChat);
    const all0 = all.filter(g => g.state !== 'ontime');
    const nRead = all0.filter(g => g.state === 'read').length, nLate = all0.filter(g => g.state === 'late').length, nSoon = all0.filter(g => g.state === 'soon').length;
    S('oaReadPend', nRead); S('oaReadLate', nLate);
    S('oaReadPendSub', 'ยังไม่มีใครตอบ ในช่วงวันที่ที่เลือก' + (outChats ? ' · ค้างจากวันก่อนหน้าอีก ' + outChats + ' แชท (เลือก 7 วัน เพื่อดู)' : '') + (nSoon ? ' · เพิ่งเปิด ยังไม่ถึง ' + (window.OA_READ_MIN || 10) + ' นาที อีก ' + nSoon : ''));

    document.querySelectorAll('#oaReadTabs .oa-kpi-tab').forEach(b => b.classList.toggle('on', b.dataset.view === view));
    S('oaReadLateSub', 'ประวัติ ' + rangeTxt);
    // ไฮไลต์ปุ่มลัดที่ตรงกับช่วงที่เลือกอยู่ (ถ้าเลือกเองไม่ตรงปุ่มไหน = ไม่ไฮไลต์)
    document.querySelectorAll('#oaReadQuick .oa-chip').forEach(b => {
        b.classList.toggle('on', from === oa_workDate(-Number(b.dataset.from || 0)) && to === oa_workDate(-Number(b.dataset.to || 0)));
    });
    S('oaReadTitle', view === 'read' ? 'อ่านไม่ตอบเกิน ' + (window.OA_READ_MIN || 10) + ' นาที ยังไม่มีใครตอบ · ' + rangeTxt : 'อ่านไม่ตอบเกิน ' + (window.OA_READ_MIN || 10) + ' นาที แล้วมีคนมาเคลียร์ให้ · ' + rangeTxt);
    const badge = document.getElementById('oaReadBadge');
    if (badge) { badge.textContent = nRead; badge.style.display = nRead ? '' : 'none'; }
    S('oaReadUpd', (R._at ? 'อัปเดต ' + new Date(R._at).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '') + (R._cut ? ' · ช่วงวันที่กว้างเกิน แสดงประวัติได้ไม่ครบ ลองเลือกช่วงสั้นลง' : ''));
    // เรียง: ยังไม่ตอบ (ค้างนานสุดก่อน) → ตอบแล้ว (ล่าสุดก่อน)
    const ord = { read: 0, soon: 0, late: 1 };
    groups.sort((a, b) => ord[a.state] - ord[b.state] || (a.state === 'late' ? String(b.resolved_at).localeCompare(String(a.resolved_at)) : b.age - a.age));
    if (!groups.length) {
        const empty = view === 'read' ? '🎉 ไม่มีแชทที่อ่านไม่ตอบค้างอยู่' : 'ไม่มีประวัติในช่วงวันที่นี้';
        L.innerHTML = `<div class="text-center text-slate-400 py-10 text-sm">${(q || o.readSite !== 'ALL') && all0.some(inView) ? 'ไม่มีรายการที่ตรงกับตัวกรอง' : empty}</div>`;
        return;
    }
    const tm = ts => { try { const d = new Date(ts); return d.toLocaleDateString('th-TH', { day: '2-digit', month: '2-digit' }) + ' ' + d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } };
    const card = g => {
        const nm = oa_realName(g.name) ? g.name : ('ไม่ทราบชื่อ · …' + String(g.chat_id).slice(-6));
        const st = g.state;
        const gone = st === 'late' && g.resolved_by === 'oa_gone';   // ไลน์ OA ปลิว/ถูกถอนสิทธิ์ → ปิดรายการด้วยป้าย oa_gone (SQL หรือส่วนเสริม)
        const ageTxt = gone ? '🚫 ไลน์ปลิว · ค้างไว้ ' + oa_readAge(g.age) + ' · ปิดเมื่อ ' + tm(g.resolved_at)
            : st === 'late' ? '⏱ ค้าง ' + oa_readAge(g.age) + ' แล้วค่อยมีคนตอบ · ' + tm(g.resolved_at)
            : (st === 'read' ? '⏱ ค้างมา ' : 'เพิ่งเปิด ') + oa_readAge(g.age);
        // แต่ละคนที่เปิดอ่าน: ถ้าเป็นคนเดียวกับที่มาตอบ → "เปิดแล้วตอบ" (เขียว) · ไม่ใช่ → "เปิดแล้วไม่ตอบ" (แดง/เหลือง)
        const readers = g.readers.map(r => {
            const a = (g.resolved_at ? new Date(g.resolved_at).getTime() : now) - new Date(r.opened_at).getTime();
            const isResolver = st === 'late' && g.resolved_by && String(r.username).toLowerCase() === String(g.resolved_by).toLowerCase();
            // ป้ายแดง "ไม่ตอบ" เฉพาะคนที่ "ตัวเอง" ปล่อยไว้เกินกำหนด · เปิดแล้วมีคนอื่นตอบภายในเวลา = ไม่ใช่ความผิด (เทา)
            let badge, note;
            if (gone) { badge = `<span class="pc-badge read">👁 เปิดอ่าน ไม่ตอบ</span>`; note = 'ปล่อยไว้ ' + oa_readAge(a) + ' จนไลน์ปลิว'; }
            else if (isResolver) { badge = `<span class="pc-badge done">👁 เปิดอ่าน → ตอบเอง</span>`; note = 'ตอบหลังเปิด ' + oa_readAge(a); }
            else if (a >= MIN) { badge = `<span class="pc-badge ${st === 'late' ? 'read' : st}">👁 เปิดอ่าน ไม่ตอบ</span>`; note = 'ปล่อยไว้ ' + oa_readAge(a); }
            else if (st === 'late') { badge = `<span class="pc-badge wait">👁 เปิดอ่าน</span>`; note = 'มีคนตอบหลังเปิด ' + oa_readAge(a); }
            else { badge = `<span class="pc-badge ${st}">👁 เปิดอ่าน</span>`; note = oa_readAge(a); }
            return `<div class="pc-ev">${badge}<b>${esc(r.username)}</b><span class="pc-t">${tm(r.opened_at)} · ${note}</span></div>`;
        }).join('');
        const resolverOpened = st === 'late' && g.resolved_by && g.readers.some(r => String(r.username).toLowerCase() === String(g.resolved_by).toLowerCase());
        const tail = gone ? `<div class="pc-ev"><span class="pc-badge read">🚫 ไลน์ปลิว</span><b>ตอบไม่ได้อีก — OA ถูกปิด/ถูกถอนสิทธิ์</b><span class="pc-t">${tm(g.resolved_at)}</span></div>`
            : st === 'late' ? `<div class="pc-ev"><span class="pc-badge done">✅ ${resolverOpened ? 'ตอบแล้ว' : 'มาตอบให้'}</span><b>${esc(g.resolved_by || 'ไม่ทราบชื่อ')}</b><span class="pc-t">${tm(g.resolved_at)}</span></div>`
            : `<div class="pc-ev pc-wait"><span class="pc-badge wait">⏳</span>ยังไม่มีใครตอบ</div>`;
        const cls = st === 'read' ? 'pc-read' : st === 'soon' ? 'pc-read-soon' : 'pc-read-late';
        // ลิงก์เปิดแชทใน LINE ด้วยรหัสแชท — ลูกค้าเปลี่ยนชื่อ/บล็อก ก็ยังเปิดถูกแชท
        const url = 'https://chat.line.biz/' + encodeURIComponent(g.oa_id) + '/chat/' + encodeURIComponent(g.chat_id);
        const openBtn = gone ? '' : `<a class="pc-open" href="${esc(url)}" target="_blank" rel="noopener" onclick="event.stopPropagation()" title="เปิดแชทนี้ใน LINE OA"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>เปิดแชท</a>`;
        return `<div class="pc ${cls}"><div class="pc-head"><div class="pc-name"><button class="pc-copy" onclick="oa_copyName(event,'${oa_jsq(nm)}')" title="คัดลอกชื่อ"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg></button>${esc(nm)}${g.oa ? `<span class="pc-oa">${esc(g.oa)}</span>` : ''}${openBtn}</div><div class="pc-age ${st}">${ageTxt}</div></div><div class="pc-body">${readers}${tail}</div></div>`;
    };
    const PER = window.OA_READ_PER || 30;
    const rkey = [o.readSite, q, R._range, view].join('|');
    if (o._readKey !== rkey) { o._readKey = rkey; o.readPage = 1; }
    const pages = Math.max(1, Math.ceil(groups.length / PER));
    o.readPage = Math.min(Math.max(1, o.readPage || 1), pages);
    L.innerHTML = groups.slice((o.readPage - 1) * PER, o.readPage * PER).map(card).join('') + oa_pagerHtml(o.readPage, pages, groups.length, 'oa_gotoReadPage', 'แชท');
};
window.oa_gotoReadPage = function (p) {
    window._oa.readPage = p; oa_renderRead();
    const el = document.getElementById('oaViewRead'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
};
