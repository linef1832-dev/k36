window._bellRtSub = window._bellRtSub || null;

window._bellUsers = window._bellUsers || [];

window._bellPresence = window._bellPresence || {};

window._bellSelected = window._bellSelected || new Set;

window._bellSearch = '';

window._bellFilter = 'all';

window._bellRelease = window._bellRelease || null;

window._bellSounds = window._bellSounds || [];

window._bellSound = window._bellSound || null;

window._bellHistory = [];

window._bellHistPeriod = '7';   // วันนี้ / 7 / 30 วัน

const BELL_ONLINE_WINDOW_MS = 60 * 1e3;

// (1) เรียกแล้วไม่ตอบเกินเวลานี้ → แสดงเป็น "ไม่ตอบ" ไม่นับรอยืนยัน · (13) ที่ติ๊กไว้คงอยู่ถ้าหลุดออฟไลน์ไม่เกินเวลานี้
const BELL_RING_TTL_MS = 30 * 60 * 1e3;
const BELL_SEL_GRACE_MS = 3 * 60 * 1e3;
const BELL_HIST_PAGE = 1e3;
// ดึงเฉพาะคอลัมน์ที่ใช้แสดง/กรอง (เดิม select * ทั้งแถว) · ช่วงยาวสุด 30 วัน (เอา "ทั้งหมด" ออก — ดึงได้ถึง 50,000 แถวต่อครั้ง)
const BELL_HIST_COLS = 'user_id, username, name, team, ring_at, confirmed_at, elapsed_sec, status, rung_by, ring_token';
const BELL_HIST_MAX = 5e4;

const BELL_RELEASE_KEY = 'bell_app_release';

const BELL_SOUNDS_KEY = 'bell_sounds';

const BELL_SOUND_KEY = 'bell_sound';

const BELL_BUCKET = 'bell-app';

const BELL_DEFAULT_SOUND = {
  name: '🚨 ไซเรน BIZ Checker (ค่าเริ่มต้น)',
  url: ''
};

// ปิดเสียง: ไม่ได้แก้โปรแกรมบนเครื่องพนักงาน แต่ชี้ไปที่ไฟล์เสียงเงียบ 1 วินาที
// โปรแกรมเล่นตามปกติแต่ไม่มีเสียงออก → ได้ผลทันทีทุกเครื่อง ไม่ต้องอัปเดตโปรแกรม
const BELL_MUTE_SOUND = {
  name: '🔇 ปิดเสียง (ไม่มีเสียงเตือน)',
  url: '',
  mute: true
};

const BELL_MUTE_FILE = '/img/silent.mp3';

function bell_muteUrl() {
  try {
    return new URL(BELL_MUTE_FILE, window.location.origin).href;
  } catch (e) {
    return BELL_MUTE_FILE;
  }
}

function bell_now() {
  return typeof window.serverNow === 'function' ? window.serverNow() : new Date;
}

function bell_uuid() {
  try {
    return crypto.randomUUID();
  } catch (e) {
    return 'r' + Date.now() + '-' + Math.random().toString(16).slice(2);
  }
}

function bell_esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c])));
}

function bell_timeTxt(ts) {
  try {
    return new Date(ts).toLocaleTimeString('th-TH', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  } catch (e) {
    return '';
  }
}

function bell_full(ts) {
  if (!ts) return '';
  try {
    return new Date(ts).toLocaleString('th-TH');
  } catch (e) {
    return '';
  }
}

function bell_hms(sec) {
  sec = Math.round(Number(sec) || 0);
  const m = Math.floor(sec / 60), s = sec % 60;
  return m ? `${m} นาที ${s} วิ` : `${s} วิ`;
}

function bell_isOnline(p) {
  return !!(p && p.last_seen && bell_now().getTime() - new Date(p.last_seen).getTime() < BELL_ONLINE_WINDOW_MS);
}

function bell_can(id) {
  return typeof window.hasUserPerm === 'function' && !!window.hasUserPerm(id);
}

// เริ่ม "วันทำงาน" = 08:00 (00:00–07:59 นับเป็นของเมื่อวาน) — กติกาเดียวกับหน้าอื่น
function bell_workDayStart(d) {
  const t = new Date(d || bell_now());
  if (t.getHours() < 8) t.setDate(t.getDate() - 1);
  t.setHours(8, 0, 0, 0);
  return t;
}

function bell_verCmp(a, b) {
  const pa = String(a || '').replace(/^v/i, '').split('.').map((x => parseInt(x, 10) || 0));
  const pb = String(b || '').replace(/^v/i, '').split('.').map((x => parseInt(x, 10) || 0));
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}

function bell_setStatus(msg, kind) {
  const el = document.getElementById('bellStatus');
  if (!el) return;
  const colors = {
    ok: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
    warn: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
    err: 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300'
  };
  el.className = 'mx-4 mt-3 p-3 rounded-xl text-sm font-bold text-center ' + (colors[kind] || colors.ok);
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(window._bellStatusTimer);
  window._bellStatusTimer = setTimeout((() => el.classList.add('hidden')), 4e3);
}

async function bell_getSetting(key) {
  const {data: data, error: error} = await window.appDB.from('settings').select('value').eq('key', key).maybeSingle();
  if (error) throw error;
  if (!data || !data.value) return null;
  try {
    return JSON.parse(data.value);
  } catch (e) {
    return null;
  }
}

async function bell_setSetting(key, obj) {
  const r = await window.appDB.from('settings').upsert([ {
    key: key,
    value: JSON.stringify(obj)
  } ]);
  if (r.error) throw r.error;
}

window.bell_loadUsers = async function() {
  const {data: data, error: error} = await window.appDB.from('users').select('id, username, team, department, role, allowed_shift').order('username', {
    ascending: true
  });
  if (error) throw error;
  window._bellUsers = data || [];
};

window.bell_loadPresence = async function() {
  const {data: data, error: error} = await window.appDB.from('bell_presence').select('*');
  if (error) throw error;
  const map = {};
  (data || []).forEach((p => {
    map[String(p.user_id)] = p;
  }));
  window._bellPresence = map;
};

window.bell_load = async function() {
  if (!window.appDB) return;
  try {
    await Promise.all([ window.bell_loadUsers(), window.bell_loadPresence(), window.bell_loadShifts(), window.bell_loadRelease() ]);
    bell_render();
  } catch (e) {
    bell_setStatus('โหลดข้อมูลไม่สำเร็จ: ' + (e.message || e), 'err');
  }
};

// (1) ปิดแถวประวัติที่ "รอยืนยัน" ค้างเกินเวลา → "ไม่ตอบ" (ถ้าพนักงานมากดยืนยันทีหลัง แอปจะเขียนทับเป็น "เข้างานแล้ว" เอง)
window.bell_closeStaleHistory = async function() {
  if (!window.appDB || !window._bellCanRing) return;
  try {
    const cutoff = new Date(bell_now().getTime() - BELL_RING_TTL_MS).toISOString();
    await window.appDB.from('bell_history').update({ status: 'ไม่ตอบ' }).eq('status', 'รอยืนยัน').lt('ring_at', cutoff);
  } catch (e) {}
};

window.bell_refreshPresence = async function() {
  if (!window.appDB) return;
  try {
    await window.bell_loadPresence();
    bell_render();
  } catch (e) {}
};

function bell_rows() {
  return window._bellUsers.map((u => {
    const id = String(u.id);
    const p = window._bellPresence[id];
    const online = bell_isOnline(p);
    let st = 'offline';
    if (online) {
      const nowMs = bell_now().getTime();
      const ringMs = p.ring_at ? new Date(p.ring_at).getTime() : NaN;
      // เรียกของวันทำงานก่อนหน้า (ก่อน 08:00 วันนี้) → ไม่ค้างเป็น "ไม่ตอบ" ข้ามวัน แสดงแค่ "เปิดแอปอยู่"
      if (p.status === 'ringing') st = !isNaN(ringMs) && ringMs < bell_workDayStart().getTime() ? 'online' : (!isNaN(ringMs) && nowMs - ringMs > BELL_RING_TTL_MS ? 'missed' : 'ringing');
      else if (p.status === 'confirmed') {
        // ยืนยันของวันทำงานก่อนหน้า → แสดงเป็นแค่ "เปิดแอปอยู่" ไม่นับ KPI วันนี้
        const cMs = p.confirmed_at ? new Date(p.confirmed_at).getTime() : ringMs;
        st = !isNaN(cMs) && cMs >= bell_workDayStart().getTime() ? 'confirmed' : 'online';
      } else st = 'online';
    }
    return {
      id: id,
      username: u.username,
      team: u.team || '',
      department: u.department || '',
      online: online,
      st: st,
      p: p || null
    };
  }));
}

function bell_visibleRows() {
  const q = (window._bellSearch || '').trim().toLowerCase();
  return bell_rows().filter((r => {
    if (window._bellDept && window._bellDept !== 'ALL' && (r.department || '').trim() !== window._bellDept) return false;
    if (window._bellFilter === 'online' && !r.online) return false;
    if (window._bellFilter === 'offline' && r.online) return false;
    if (!q) return true;
    return (r.username || '').toLowerCase().includes(q) || (r.team || '').toLowerCase().includes(q) || (r.department || '').toLowerCase().includes(q);
  })).sort(((a, b) => {
    const rank = r => r.st === 'ringing' ? 0 : r.st === 'missed' ? 1 : r.st === 'confirmed' ? 2 : r.online ? 3 : 4;
    return rank(a) - rank(b) || (a.username || '').localeCompare(b.username || '', 'th');
  }));
}

window.bell_onSearch = function(v) {
  window._bellSearch = v || '';
  bell_render();
};

window.bell_setFilter = function(f) {
  window._bellFilter = f;
  bell_render();
};

const BELL_BADGE = {
  offline: {
    t: '⚫ ยังไม่เปิดแอป',
    c: 'offline'
  },
  online: {
    t: '🟢 เปิดแอปอยู่',
    c: 'online'
  },
  ringing: {
    t: '🔔 รอยืนยัน...',
    c: 'ringing'
  },
  confirmed: {
    t: '✅ ยืนยันแล้ว',
    c: 'confirmed'
  },
  missed: {
    t: '🔕 ไม่ตอบ',
    c: 'missed'
  }
};

window._bellTickNow = function() {
  const now = Date.now();
  const fmt = sec => sec < 60 ? sec + ' วิ' : Math.floor(sec / 60) + ' นาที';
  document.querySelectorAll('#bellApp [data-wait-since]').forEach((el => {
    const t = new Date(el.dataset.waitSince).getTime();
    if (!isNaN(t)) el.textContent = (el.dataset.prefix || '') + fmt(Math.max(0, Math.round((now - t) / 1e3)));
  }));
};


const BELL_AV_COLORS = [ '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#ec4899', '#ef4444', '#14b8a6', '#6366f1', '#f97316', '#0ea5e9' ];

function bell_avColor(name) {
  let h = 0;
  String(name || '').split('').forEach((c => {
    h = h * 31 + c.charCodeAt(0) >>> 0;
  }));
  return BELL_AV_COLORS[h % BELL_AV_COLORS.length];
}

function bell_renderSide(all) {
  all = all.filter(bell_inDept);
  const ringing = all.filter((r => r.st === 'ringing')).sort(((a, b) => new Date(a.p && a.p.ring_at || 0) - new Date(b.p && b.p.ring_at || 0)));
  const box = document.getElementById('bellWaitList');
  const sideHtml = ringing.length ? ringing.map((r => `<div class="bl-wait"><span class="material-icons" style="font-size:16px;color:#f97316">notifications_active</span><b>${bell_esc(r.username)}</b><span data-wait-since="${bell_esc(r.p && r.p.ring_at || '')}" data-prefix="รอ "></span></div>`)).join('') : '<div class="bl-wait-empty">ยังไม่มีคนที่รอยืนยัน</div>';
  if (box && box._h !== sideHtml) {
    box._h = sideHtml;
    box.innerHTML = sideHtml;
    if (typeof window._bellTickNow === 'function') window._bellTickNow();
  }
  const line = document.getElementById('bellStatLine');
  if (line) {
    const on = all.filter((r => r.online)).length;
    line.innerHTML = `เปิดแอป <b class="on">${on}</b> / ${all.length} คน${ringing.length ? ` · รอยืนยัน <b class="rg">${ringing.length}</b>` : ''}`;
  }
  const bar = document.getElementById('bellSelBar');
  if (bar) bar.style.display = window._bellCanRing ? '' : 'none';
}

window.bell_scheduleRender = function() {
  if (window._bellRenderQueued) return;
  window._bellRenderQueued = true;
  setTimeout((() => {
    window._bellRenderQueued = false;
    window.bell_render();
  }), 250);
};

if (!window._bellPtrBound) {
  window._bellPtrBound = true;
  document.addEventListener('pointerdown', (e => {
    if (e.target && e.target.closest && e.target.closest('#bellList, #bellDeptChips, #bellFilterBar, #bellRingControls, #bellSelBar')) window._bellPtrDown = true;
  }), true);
  const up = () => {
    if (!window._bellPtrDown) return;
    window._bellPtrDown = false;
    if (window._bellRenderPending) {
      window._bellRenderPending = false;
      setTimeout((() => window.bell_render()), 60);
    }
  };
  document.addEventListener('pointerup', up, true);
  document.addEventListener('pointercancel', up, true);
}

window.bell_render = function() {
  const all = bell_rows();
  const setTxt = (id, v) => {
    const el = document.getElementById(id);
    if (el) el.textContent = v;
  };
  const scoped = all.filter(bell_inDept);
  setTxt('bellCountAll', scoped.length);
  setTxt('bellCountOnline', scoped.filter((r => r.online)).length);
  setTxt('bellCountOffline', scoped.filter((r => !r.online)).length);
  setTxt('bellCountWaiting', scoped.filter((r => r.st === 'ringing')).length);
  setTxt('bellCountConfirmed', scoped.filter((r => r.st === 'confirmed')).length);
  document.querySelectorAll('#bellFilterBar .bell-fbtn').forEach((b => b.classList.toggle('active', b.dataset.f === window._bellFilter)));
  // (13) ถอดออกจากที่เลือกเฉพาะคนที่ออฟไลน์นานเกิน grace (heartbeat สะดุดแป๊บเดียวไม่หลุด)
  const nowMs = bell_now().getTime();
  const byId = {};
  all.forEach((r => { byId[r.id] = r; }));
  [ ...window._bellSelected ].forEach((id => {
    const r = byId[id];
    const seen = r && r.p && r.p.last_seen ? new Date(r.p.last_seen).getTime() : 0;
    if (!r || !r.online && nowMs - seen > BELL_SEL_GRACE_MS) window._bellSelected.delete(id);
  }));
  setTxt('bellSelCount', window._bellSelected.size);
  setTxt('bellSelCount2', window._bellSelected.size);
  const sr = document.querySelector('.bell-selring');
  if (sr) sr.disabled = window._bellSelected.size === 0;
  const sa = document.getElementById('bellSelectAll');
  if (sa) {
    const visOn = bell_visibleRows().filter((r => r.online));
    sa.checked = visOn.length > 0 && visOn.every((r => window._bellSelected.has(r.id)));
  }
  bell_renderGroups(all);
  bell_renderSide(all);
  const list = document.getElementById('bellList');
  if (!list) return;
  const vis = bell_visibleRows();
  const setList = html => {
    if (list._bellHtml === html) return;
    if (window._bellPtrDown) {
      window._bellRenderPending = true;
      return;
    }
    list._bellHtml = html;
    list.innerHTML = html;
    if (typeof window._bellTickNow === 'function') window._bellTickNow();
  };
  if (vis.length === 0) {
    setList(`<div class="bl-wait-empty" style="grid-column:1/-1;padding:30px">${window._bellUsers.length ? 'ไม่พบรายชื่อที่ตรงกับการค้นหา' : 'ยังไม่มีพนักงานในระบบ'}</div>`);
    return;
  }
  const relVer = window._bellRelease && window._bellRelease.version;
  setList(vis.map((r => {
    const badge = BELL_BADGE[r.st];
    const checked = window._bellSelected.has(r.id) ? 'checked' : '';
    const ver = r.p && r.p.app_version;
    const outdated = ver && relVer && bell_verCmp(relVer, ver) > 0;
    const verBadge = r.online && ver ? `<span class="bell-ver ${outdated ? 'outdated' : ''}">v${bell_esc(ver)}${outdated ? ' ⚠️ ตกรุ่น' : ''}</span>` : '';
    let when = '';
    if (r.p && r.p.ring_at && (r.st === 'ringing' || r.st === 'confirmed' || r.st === 'missed')) {
      const rt = `<span class="bw-ring">📣 เรียก ${bell_timeTxt(r.p.ring_at)}</span>`;
      if (r.st === 'confirmed' && r.p.confirmed_at) {
        const sec = Math.max(0, (new Date(r.p.confirmed_at) - new Date(r.p.ring_at)) / 1e3);
        when = `${rt}<span class="bw-ok">✅ ตอบ ${bell_timeTxt(r.p.confirmed_at)}</span><span class="bw-sec">${sec < 60 ? sec.toFixed(1) + ' วิ' : Math.floor(sec / 60) + ' นาที ' + Math.round(sec % 60) + ' วิ'}</span>`;
      } else if (r.st === 'missed') {
        when = `${rt}<span class="bw-sec">ไม่ตอบใน ${Math.round(BELL_RING_TTL_MS / 6e4)} นาที</span>`;
      } else {
        when = `${rt}<span class="bw-wait" data-wait-since="${bell_esc(r.p.ring_at)}" data-prefix="⏳ รอ ">⏳ รอ</span>`;
      }
    }
    const ringBtn = window._bellCanRing && r.online ? `\n            <button onclick="bell_ringOne('${r.id}')" class="bell-ringbtn"><span class="material-icons" style="font-size:14px">notifications_active</span> เรียก</button>` : '';
    return `\n        <div class="bell-row ${r.online ? '' : 'offline'} ${window._bellSelected.has(r.id) ? 'sel' : ''}" ${r.online ? `onclick="if(!event.target.closest('button'))bell_toggleOne('${r.id}', !window._bellSelected.has('${r.id}'))"` : 'title="ยังไม่เปิดแอป เรียกไม่ได้"'}>\n            <span class="bell-check"></span>\n            <span class="bl-av" style="--av:${bell_avColor(r.username)}">${bell_esc(String(r.username || '?').slice(0, 2).toUpperCase())}<i class="${r.st === 'offline' ? '' : r.st === 'online' || r.st === 'missed' ? 'on' : r.st}"></i></span>\n            <div class="flex-1 min-w-0">\n                <div class="bell-name truncate">${bell_esc(r.username)}${bell_shiftOf(r) ? `<span class="bell-shtag">กะ${bell_shiftOf(r)}</span>` : ''} ${verBadge}</div>\n                <div class="bell-sub">${bell_esc(r.team || '-')}${r.department ? ' · ' + bell_esc(r.department) : ''}</div>\n                <div class="bell-when">${when}</div>\n            </div>\n            <span class="bell-badge ${badge.c}">${badge.t}</span>\n            ${ringBtn}\n        </div>`;
  })).join(''));
};

window._bellShift = {};

function bell_workDate() {
  const t = bell_now();
  if (t.getHours() < 8) t.setDate(t.getDate() - 1);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
}

// คืนค่า suffix ของกะ (รหัสกะตัด "กะ" ออก) ตามกะที่ตั้งไว้ในระบบ
function bell_normShift(v) {
  v = String(v || '');
  if (!v) return '';
  const all = window.getShifts ? window.getShifts() : [];
  let d = all.find((x => v === x.id || v === x.label || v === window.shiftSuffix(x.id) || v === x.short));
  if (!d) d = all.slice().sort(((a, b) => String(b.short || '').length - String(a.short || '').length)).find((x => x.short && v.includes(x.short)));
  return d ? window.shiftSuffix(d.id) : '';
}
window.bell_renderShiftButtons = bell_renderShiftButtons;
function bell_renderShiftButtons() {
  const box = document.querySelector('#bellRingControls .bl-quick');
  if (!box) return;
  const esc = window.escapeHtml;
  box.innerHTML = window.getShifts('other').map((d => { const suf = window.shiftSuffix(d.id); return `<button class="bell-shift" data-s="${esc(suf)}" onclick="bell_ringShift('${esc(suf)}')"><span class="ic"><span class="material-icons" style="color:${d.color}">${esc(d.icon)}</span></span><span class="t">เรียก${esc(d.label)}<small>ทุกคนที่เปิดแอป</small></span><span class="n" id="bellShN_${esc(suf)}">0</span></button>`; })).join('')
    + `<button class="bell-shift" data-s="*" onclick="bell_ringShift('*')"><span class="ic"><span class="material-icons" style="color:#f59e0b">campaign</span></span><span class="t">เรียกทุกคน<small>ทุกกะ รวมคนไม่ระบุกะ</small></span><span class="n" id="bellShN_all">0</span></button>`;
}

window.bell_loadShifts = async function() {
  try {
    const {data: data} = await window.appDB.from('schedules').select('staff_name, shift_name').eq('work_date', bell_workDate());
    const m = {};
    (data || []).forEach((r => {
      const sh = bell_normShift(r.shift_name);
      if (sh) m[(r.staff_name || '').toLowerCase().trim()] = sh;
    }));
    window._bellShift = m;
  } catch (e) {
    window._bellShift = {};
  }
};

function bell_shiftOf(r) {
  const fromBreak = window._bellShift[(r.username || '').toLowerCase().trim()];
  if (fromBreak) return fromBreak;
  const u = (window._bellUsers || []).find((x => String(x.id) === String(r.id)));
  return bell_normShift(u && u.allowed_shift);
}

window._bellDept = window._bellDept || 'ALL';

window.bell_setDept = function(d) {
  window._bellPtrDown = false;
  window._bellDept = d;
  window._bellSelected = new Set;
  const sa = document.getElementById('bellSelectAll');
  if (sa) sa.checked = false;
  bell_render();
};

const bell_inDept = r => !window._bellDept || window._bellDept === 'ALL' || (r.department || '').trim() === window._bellDept;

function bell_renderDept(all) {
  const el = document.getElementById('bellDeptChips');
  if (!el) return;
  const g = {};
  all.forEach((r => {
    const d = (r.department || '').trim();
    if (!d) return;
    const x = g[d] || (g[d] = {
      t: 0,
      on: 0
    });
    x.t++;
    if (r.online) x.on++;
  }));
  const keys = Object.keys(g).sort(((a, b) => a.localeCompare(b, 'th')));
  if (window._bellDept !== 'ALL' && !g[window._bellDept]) window._bellDept = 'ALL';
  const onAll = all.filter((r => r.online)).length;
  const html = `<button type="button" class="bell-dchip ${window._bellDept === 'ALL' ? 'active' : ''}" data-d="ALL" onclick="bell_setDept(this.dataset.d)">ทุกแผนก<span class="n">${onAll}</span></button>` + keys.map((k => `<button type="button" class="bell-dchip ${window._bellDept === k ? 'active' : ''}" data-d="${bell_esc(k)}" onclick="bell_setDept(this.dataset.d)" title="ออนไลน์ ${g[k].on}/${g[k].t} คน">${bell_esc(k)}<span class="n">${g[k].on}</span></button>`)).join('');
  if (el._h === html) return;
  if (window._bellPtrDown) {
    window._bellRenderPending = true;
    return;
  }
  el._h = html;
  el.innerHTML = html;
}

function bell_renderGroups(all) {
  bell_renderDept(all);
  all = all.filter(bell_inDept);
  const nAll = document.getElementById('bellShN_all');
  const onAllCnt = all.filter((r => r.online)).length;
  if (nAll) nAll.textContent = onAllCnt;
  const bAll = document.querySelector('.bell-shift[data-s="*"]');
  if (bAll) bAll.disabled = onAllCnt === 0;
  window.getShifts('other').map((d => window.shiftSuffix(d.id))).forEach((sh => {
    const on = all.filter((r => r.online && bell_shiftOf(r) === sh)).length;
    const n = document.getElementById('bellShN_' + sh);
    if (n) n.textContent = on;
    const b = document.querySelector(`.bell-shift[data-s="${sh}"]`);
    if (b) {
      b.disabled = on === 0;
      b.title = on ? `เรียกกะ${sh}ที่เปิดแอป ${on} คน` : `ไม่มีกะ${sh}เปิดแอปอยู่`;
    }
  }));
}

window.bell_ringShift = function(sh) {
  const everyone = sh === '*';
  const rows = bell_rows().filter((r => r.online && (everyone || bell_shiftOf(r) === sh) && bell_inDept(r)));
  const dl = window._bellDept && window._bellDept !== 'ALL' ? ` แผนก ${window._bellDept}` : '';
  if (everyone) sh = 'ทุกคน';
  if (!rows.length) {
    bell_setStatus(`ไม่มีพนักงาน${everyone ? '' : 'กะ' + sh}${dl}เปิดแอปอยู่`, 'warn');
    return;
  }
  const go = () => bell_ring(rows);
  if (window.Swal) {
    Swal.fire({
      icon: 'question',
      title: `เรียก${everyone ? '' : 'กะ'}${sh}${dl}?`,
      text: `ทั้งหมด ${rows.length} คนที่เปิดแอปอยู่`,
      showCancelButton: true,
      confirmButtonText: '🔔 เรียกเลย',
      cancelButtonText: 'ยกเลิก',
      confirmButtonColor: '#f59e0b'
    }).then((r => {
      if (r.isConfirmed) go();
    }));
  } else if (confirm(`เรียกพนักงาน${everyone ? '' : 'กะ'}${sh}${dl} ทั้งหมด ${rows.length} คน?`)) go();
};

window.bell_toggleOne = function(id, on) {
  if (on) window._bellSelected.add(String(id)); else window._bellSelected.delete(String(id));
  bell_render();
};

window.bell_toggleSelectAll = function(cb) {
  const vis = bell_visibleRows().filter((r => r.online));
  if (cb.checked) vis.forEach((r => window._bellSelected.add(r.id))); else vis.forEach((r => window._bellSelected.delete(r.id)));
  bell_render();
};

window.bell_clearSelection = function() {
  window._bellSelected = new Set;
  const sa = document.getElementById('bellSelectAll');
  if (sa) sa.checked = false;
  bell_render();
};

async function bell_ring(rows) {
  if (!window.appDB) return;
  // ดึงสถานะล่าสุดก่อนเรียก — คนที่เพิ่งปิดแอปจะไม่ถูกเรียกค้างไว้
  try {
    await window.bell_loadPresence();
    const ids = new Set((rows || []).map((r => r.id)));
    rows = bell_rows().filter((r => ids.has(r.id)));
  } catch (e) {}
  rows = (rows || []).filter((r => r.online));
  if (rows.length === 0) {
    bell_setStatus('ยังไม่ได้เลือกพนักงานที่เปิดแอปอยู่', 'warn');
    return;
  }
  const nowIso = bell_now().toISOString();
  const rungBy = window.currentUser && window.currentUser.username || 'admin';
  let ok = 0;
  const btn = document.querySelector('.bell-selring');
  if (btn) btn.disabled = true;
  bell_setStatus(`🔔 กำลังเรียก ${rows.length} คน…`, 'warn');
  const failed = [];
  await Promise.all(rows.map((async r => {
    const token = bell_uuid();
    const prevTok = r.p && r.p.status === 'ringing' && r.p.ring_token ? r.p.ring_token : null;
    const prevExpired = prevTok && r.p.ring_at && bell_now().getTime() - new Date(r.p.ring_at).getTime() > BELL_RING_TTL_MS;
    let histMade = false;
    try {
      const base = {
        user_id: r.id,
        username: r.username,
        name: r.username,
        team: r.team,
        ring_token: token,
        rung_by: rungBy,
        ring_at: nowIso,
        status: 'รอยืนยัน'
      };
      // (6) เก็บแผนก/กะ ณ เวลาที่เรียก — ถ้าตารางยังไม่มีคอลัมน์ (ยังไม่รัน sql/bell_history_dept_shift.sql) ให้บันทึกแบบเดิม
      // ตรวจว่าตารางมีคอลัมน์ department/shift ไหมด้วยการ "อ่าน" (ไม่ใช่ insert ลองผิด — ตัวดักข้อผิดพลาดกลางจะเด้งแถบแดง)
      if (window._bellHistExtraCols == null) {
        try {
          const probe = await window.appDB.from('bell_history').select('department, shift').limit(1);
          window._bellHistExtraCols = !probe.error;
        } catch (e) { window._bellHistExtraCols = false; }
      }
      let ins = window._bellHistExtraCols === false ? await window.appDB.from('bell_history').insert([ base ]) : await window.appDB.from('bell_history').insert([ { ...base, department: r.department || null, shift: bell_shiftOf(r) || null } ]);
      if (ins.error && window._bellHistExtraCols !== false && /column|schema cache/i.test(String(ins.error.message || ''))) {
        window._bellHistExtraCols = false;
        ins = await window.appDB.from('bell_history').insert([ base ]);
      } else if (!ins.error && window._bellHistExtraCols !== false) window._bellHistExtraCols = true;
      if (ins.error) throw ins.error;
      histMade = true;
      const up = await window.appDB.from('bell_presence').update({
        status: 'ringing',
        ring_token: token,
        ring_at: nowIso,
        confirmed_at: null
      }).eq('user_id', r.id).select('user_id');
      if (up.error) throw up.error;
      if (Array.isArray(up.data) && up.data.length === 0) throw new Error('ไม่พบสถานะแอปของ ' + r.username);
      if (prevTok && prevTok !== token) window.appDB.from('bell_history').update({
        status: prevExpired ? 'ไม่ตอบ' : 'เรียกซ้ำ'
      }).eq('ring_token', prevTok).eq('status', 'รอยืนยัน').then((() => {}), (() => {}));
      ok++;
    } catch (e) {
      console.error('ring error', r.id, e);
      failed.push(r.username);
      if (histMade) window.appDB.from('bell_history').update({
        status: 'ส่งไม่สำเร็จ'
      }).eq('ring_token', token).then((() => {}), (() => {}));
    }
  })));
  bell_setStatus(`🔔 เรียกแล้ว ${ok}/${rows.length} คน` + (failed.length ? ` · ไม่สำเร็จ: ${failed.join(', ')}` : ''), ok ? failed.length ? 'warn' : 'ok' : 'err');
  window._bellSelected = new Set;
  const sa = document.getElementById('bellSelectAll');
  if (sa) sa.checked = false;
  window.bell_refreshPresence();
}

window.bell_ringSelected = function() {
  const rows = bell_rows().filter((r => window._bellSelected.has(r.id)));
  if (rows.length === 0) {
    bell_setStatus('ติ๊กเลือกพนักงานก่อน แล้วค่อยกดเรียก', 'warn');
    return;
  }
  bell_ring(rows);
};

window.bell_ringOne = function(id) {
  const r = bell_rows().find((x => x.id === String(id)));
  if (r) bell_ring([ r ]);
};

// Realtime: ฟังเฉพาะ "เหตุการณ์" ใน bell_history (เรียก / ยืนยัน / ไม่ตอบ) แล้วดึงสถานะใหม่ 1 ครั้ง
// เดิมฟัง bell_presence ทุกแถว → ได้ข้อความทุกครั้งที่แอปพนักงานส่ง heartbeat (Supabase คิดเงินทุกข้อความ × ทุกเครื่องที่เปิดหน้านี้)
// สถานะ เปิดแอป/ไม่เปิดแอป ดึงเองเป็นรอบแทน (bell_pollPresence) · bell_presence ยังอยู่ใน Realtime ให้แอปพนักงานใช้รับเสียงเรียกตามเดิม
window.bell_subscribe = function() {
  if (!window.appDB) return;
  if (window._bellRtSub) {
    try {
      window.appDB.removeChannel(window._bellRtSub);
    } catch (e) {}
  }
  window._bellRtSub = window.appDB.channel('bell-history-live').on('postgres_changes', {
    event: '*',
    schema: 'public',
    table: 'bell_history'
  }, (function() {
    if (window._currentPageName !== 'bell') return;
    clearTimeout(window._bellPresTimer);
    window._bellPresTimer = setTimeout((() => {
      window._bellLastPoll = Date.now();
      window.bell_refreshPresence();
      if (window._bellHistLoadedPeriod && !document.getElementById('bellHistoryView')?.classList.contains('hidden')) window.bell_loadHistory();
    }), 600);
  })).subscribe((st => {
    if (st === 'SUBSCRIBED' && window._bellRtWasDown) {
      window._bellRtWasDown = false;
      window.bell_refreshPresence();
    } else if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT' || st === 'CLOSED') window._bellRtWasDown = true;
  }));
  if (typeof window.registerPageSubscription === 'function') window.registerPageSubscription(window._bellRtSub);
};

// ดึงสถานะเอง: ทุก 30 วิ · มีคน "รอยืนยัน" อยู่ → ทุก 10 วิ (กันกรณี bell_history ยังไม่เปิด Realtime)
const BELL_POLL_MS = 30 * 1e3, BELL_POLL_FAST_MS = 10 * 1e3;
window.bell_pollPresence = function() {
  if (window._currentPageName !== 'bell' || document.hidden) return;
  const waiting = bell_rows().some((r => r.st === 'ringing'));
  const gap = waiting ? BELL_POLL_FAST_MS : BELL_POLL_MS;
  if (Date.now() - (window._bellLastPoll || 0) < gap - 500) return;
  window._bellLastPoll = Date.now();
  window.bell_refreshPresence();
};

window.bell_openHistory = async function() {
  const m = document.getElementById('bellMainView'), h = document.getElementById('bellHistoryView');
  if (m) m.classList.add('hidden');
  if (h) h.classList.remove('hidden');
  try {
    window.scrollTo(0, 0);
  } catch (e) {}
  await window.bell_loadHistory();
};

window.bell_closeHistory = function() {
  const m = document.getElementById('bellMainView'), h = document.getElementById('bellHistoryView');
  if (h) h.classList.add('hidden');
  if (m) m.classList.remove('hidden');
};

// (16) ช่วงเวลา: "วันนี้" = ตั้งแต่ 08:00 ของวันทำงานนี้ · 7/30 วัน = ย้อน N วันทำงาน (เริ่ม 08:00)
function bell_histSince(p) {
  if (p === 'today') return bell_workDayStart();
  if (p === '7' || p === '30') {
    const d = bell_workDayStart();
    d.setDate(d.getDate() - (parseInt(p, 10) - 1));
    return d;
  }
  return null;
}

// (3) โหลดตามช่วงที่เลือกจริง (ไม่จำกัด 2,000 แถว) — "ทั้งหมด" โหลดทีละหน้าจนครบ
window.bell_loadHistory = async function() {
  if (!window.appDB) return;
  const seq = window._bellHistSeq = (window._bellHistSeq || 0) + 1;
  const since = bell_histSince(window._bellHistPeriod);
  const cnt = document.getElementById('bellHistCount');
  if (cnt) cnt.textContent = 'กำลังโหลด…';
  try {
    const out = [];
    for (let from = 0; from < BELL_HIST_MAX; from += BELL_HIST_PAGE) {
      const run = cols => {
        let q = window.appDB.from('bell_history').select(cols).order('ring_at', { ascending: false }).range(from, from + BELL_HIST_PAGE - 1);
        if (since) q = q.gte('ring_at', since.toISOString());
        return q;
      };
      let {data: data, error: error} = await run(window._bellHistExtraCols === false ? BELL_HIST_COLS : BELL_HIST_COLS + ', department, shift');
      // ตารางยังไม่มีคอลัมน์บางตัว → ลองแบบเดิม (select *) ไม่ให้ประวัติหาย
      if (error && /column|schema cache/i.test(String(error.message || ''))) ({ data, error } = await run('*'));
      if (error) throw error;
      if (seq !== window._bellHistSeq) return;
      out.push(...(data || []));
      if (!data || data.length < BELL_HIST_PAGE) break;
    }
    window._bellHistory = out;
    window._bellHistLoadedPeriod = window._bellHistPeriod;
    window._bellHistTruncated = out.length >= BELL_HIST_MAX;
  } catch (e) {
    window._bellHistory = [];
    bell_setStatus('โหลดประวัติไม่สำเร็จ: ' + (e.message || e), 'err');
  }
  bell_renderHistory();
};

window.bell_setHistPeriod = function(p) {
  if (![ 'today', '7', '30' ].includes(p)) p = '30';
  window._bellHistPeriod = p;
  window._bellHistPage = 1;
  const loaded = window._bellHistLoadedPeriod;
  // ข้อมูลที่โหลดไว้ครอบคลุมช่วงใหม่อยู่แล้ว (เช่น เคยโหลด "ทั้งหมด" แล้วมาเลือก "วันนี้") → กรองในเครื่อง ไม่ต้องโหลดใหม่
  const rank = x => x === 'all' ? 3 : x === '30' ? 2 : x === '7' ? 1 : 0;
  if (loaded && rank(loaded) >= rank(p)) bell_renderHistory(); else window.bell_loadHistory();
};

window._bellHistDept = window._bellHistDept || 'ALL';

window._bellHistShift = window._bellHistShift || 'ALL';

window._bellHistPage = 1;

const BELL_HIST_PER = 25;

function bell_histUser(r) {
  const us = window._bellUsers || [];
  return us.find((u => r.user_id != null && String(u.id) === String(r.user_id))) || us.find((u => String(u.username || '').toLowerCase() === String(r.username || r.name || '').toLowerCase())) || null;
}

function bell_histDept(r) {
  if (r && r.department) return String(r.department).trim();
  const u = bell_histUser(r);
  return u && u.department || '';
}

function bell_histShift(r) {
  if (r && r.shift) return bell_normShift(r.shift) || String(r.shift);
  const u = bell_histUser(r);
  return bell_normShift(u && u.allowed_shift) || '';
}

function bell_renderHistShiftButtons() {
  const box = document.getElementById('bellHistShift');
  if (!box) return;
  const esc = bell_esc;
  // ใช้รายการกะชุดเดียวกับปุ่ม "เรียกกะ…" ด้านบน (เดิมใช้คนละชุด → ปุ่มสองฝั่งไม่ตรงกัน)
  const html = `<button type="button" data-s="ALL" onclick="bell_setHistShift('ALL')" class="bell-pbtn">ทุกกะ</button>` + window.getShifts('other').map((d => { const suf = window.shiftSuffix(d.id); return `<button type="button" data-s="${esc(suf)}" onclick="bell_setHistShift(this.dataset.s)" class="bell-pbtn"><span class="material-icons" style="font-size:14px;vertical-align:-3px;color:${esc(d.color)}">${esc(d.icon)}</span> ${esc(d.short)}</button>`; })).join('');
  if (box._h !== html) { box._h = html; box.innerHTML = html; }
}

window.bell_setHistDept = function(d) {
  window._bellHistDept = d;
  window._bellHistPage = 1;
  bell_renderHistory();
};

window.bell_setHistShift = function(sh) {
  window._bellHistShift = sh;
  window._bellHistPage = 1;
  bell_renderHistory();
};

window.bell_histGoto = function(p) {
  window._bellHistPage = p;
  bell_renderHistory();
  const t = document.getElementById('bellHistBody');
  if (t) t.closest('.bl-card').scrollIntoView({
    behavior: 'smooth',
    block: 'start'
  });
};

window.bell_onHistSearch = function() {
  window._bellHistPage = 1;
  bell_renderHistory();
};

function bell_histFiltered() {
  const q = ((document.getElementById('bellHistSearch') || {}).value || '').trim().toLowerCase();
  const since = bell_histSince(window._bellHistPeriod);
  const dF = window._bellHistDept, sF = window._bellHistShift;
  return window._bellHistory.filter((r => {
    if (since && new Date(r.ring_at) < since) return false;
    if (dF !== 'ALL' && bell_histDept(r) !== dF) return false;
    if (sF !== 'ALL' && bell_histShift(r) !== sF) return false;
    if (!q) return true;
    return (r.name || r.username || '').toLowerCase().includes(q) || (r.team || '').toLowerCase().includes(q) || (r.rung_by || '').toLowerCase().includes(q);
  }));
}

window.bell_renderHistory = function() {
  bell_renderHistShiftButtons();
  if (window._bellHistShift !== 'ALL' && !window.getShifts('other').some((d => window.shiftSuffix(d.id) === window._bellHistShift))) window._bellHistShift = 'ALL';
  document.querySelectorAll('#bellHistPeriod .bell-pbtn').forEach((b => b.classList.toggle('active', b.dataset.p === window._bellHistPeriod)));
  const depts = [ ...new Set(((window._bellHistory || []).map(bell_histDept)).filter(Boolean)) ].sort();
  // แผนกที่เลือกไว้ไม่มีในช่วงนี้ → กลับเป็น "ทุกแผนก" (เดิมค้างกรองอยู่แต่ไม่มีปุ่มไหนติด ขึ้น 0 รายการแบบงง)
  if (window._bellHistDept !== 'ALL' && !depts.includes(window._bellHistDept)) window._bellHistDept = 'ALL';
  const dBox = document.getElementById('bellHistDept');
  if (dBox) dBox.innerHTML = [ 'ALL' ].concat(depts).map((d => `<button type="button" data-d="${bell_esc(d)}" onclick="bell_setHistDept(this.dataset.d)" class="bell-pbtn${window._bellHistDept === d ? ' active' : ''}">${d === 'ALL' ? 'ทุกแผนก' : bell_esc(d)}</button>`)).join('');
  document.querySelectorAll('#bellHistShift .bell-pbtn').forEach((b => b.classList.toggle('active', b.dataset.s === window._bellHistShift)));
  const rows = bell_histFiltered();
  const cnt = document.getElementById('bellHistCount');
  const body = document.getElementById('bellHistBody');
  const pag = document.getElementById('bellHistPager');
  if (!body) return;
  if (rows.length === 0) {
    if (cnt) cnt.textContent = '0 รายการ';
    if (pag) pag.innerHTML = '';
    body.innerHTML = '<tr><td colspan="9" class="text-center bell-hist-muted py-8">ไม่มีประวัติในช่วงที่เลือก</td></tr>';
    return;
  }
  const pages = Math.max(1, Math.ceil(rows.length / BELL_HIST_PER));
  window._bellHistPage = Math.min(Math.max(1, window._bellHistPage || 1), pages);
  const pg = window._bellHistPage;
  const pageRows = rows.slice((pg - 1) * BELL_HIST_PER, pg * BELL_HIST_PER);
  if (cnt) cnt.textContent = `${rows.length.toLocaleString('en-US')} รายการ${window._bellHistTruncated ? ` (แสดง ${BELL_HIST_MAX.toLocaleString('en-US')} แถวล่าสุด)` : ''}`;
  if (pag) {
    if (pages <= 1) pag.innerHTML = ''; else {
      const nums = [];
      for (let p = 1; p <= pages; p++) {
        if (p === 1 || p === pages || Math.abs(p - pg) <= 2) nums.push(p); else if (nums[nums.length - 1] !== '…') nums.push('…');
      }
      const b = (lbl, p, on, dis) => `<button type="button" class="bl-pg${on ? ' on' : ''}" ${dis ? 'disabled' : `onclick="bell_histGoto(${p})"`}>${lbl}</button>`;
      pag.innerHTML = `<span class="bl-pg-info">หน้า ${pg}/${pages} · แสดง ${(pg - 1) * BELL_HIST_PER + 1}–${(pg - 1) * BELL_HIST_PER + pageRows.length} จาก ${rows.length.toLocaleString('en-US')}</span><div class="bl-pg-btns">${b('‹', pg - 1, false, pg === 1)}${nums.map((p => p === '…' ? '<span class="bl-pg-dots">…</span>' : b(p, p, p === pg, false))).join('')}${b('›', pg + 1, false, pg === pages)}</div>`;
    }
  }
  body.innerHTML = pageRows.map((r => {
    const done = r.status === 'เข้างานแล้ว';
    const dep = bell_histDept(r), sh = bell_histShift(r);
    return `<tr class="bell-hist-row">\n            <td class="font-bold">${bell_esc(r.name || r.username || '')}</td>\n            <td class="text-center bell-hist-muted">${bell_esc(dep || '-')}</td>\n            <td class="text-center bell-hist-muted">${sh ? 'กะ' + bell_esc(sh) : '-'}</td>\n            <td class="text-center bell-hist-muted">${bell_esc(r.team || '-')}</td>\n            <td class="text-center">${bell_esc(bell_full(r.ring_at))}</td>\n            <td class="text-center">${bell_esc(bell_full(r.confirmed_at)) || '-'}</td>\n            <td class="text-center">${r.elapsed_sec != null ? bell_hms(r.elapsed_sec) : '-'}</td>\n            <td class="text-center"><span class="bell-badge ${done ? 'confirmed' : r.status === 'รอยืนยัน' ? 'ringing' : r.status === 'ไม่ตอบ' ? 'missed' : 'offline'}" style="animation:none">${bell_esc(r.status || '')}</span></td>\n            <td class="text-center bell-hist-muted">${bell_esc(r.rung_by || '')}</td>\n        </tr>`;
  })).join('');
};

window.bell_exportCSV = function() {
  const rows = bell_histFiltered();
  if (rows.length === 0) {
    bell_setStatus('ไม่มีข้อมูลให้ดาวน์โหลด', 'warn');
    return;
  }
  const header = [ 'ชื่อ', 'แผนก', 'กะ', 'ทีม', 'เวลาเรียก', 'เวลายืนยัน', 'ใช้เวลา(วินาที)', 'สถานะ', 'เรียกโดย' ];
  const lines = [ header.join(',') ];
  const cell = c => {
    let v = String(c == null ? '' : c);
    if (/^[=+\-@]/.test(v)) v = "'" + v;
    return `"${v.replace(/"/g, '""')}"`;
  };
  rows.forEach((r => lines.push([ r.name || r.username || '', bell_histDept(r), bell_histShift(r) ? 'กะ' + bell_histShift(r) : '', r.team || '', bell_full(r.ring_at), bell_full(r.confirmed_at), r.elapsed_sec != null ? r.elapsed_sec : '', r.status || '', r.rung_by || '' ].map(cell).join(','))));
  const blob = new Blob([ '\ufeff' + lines.join('\r\n') ], {
    type: 'text/csv;charset=utf-8;'
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'ประวัติกระดิ่ง_' + (new Date).toISOString().slice(0, 10) + '.csv';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout((() => URL.revokeObjectURL(url)), 1e3);
};

window.bell_loadSounds = async function() {
  if (!window.appDB) return;
  try {
    window._bellSounds = await bell_getSetting(BELL_SOUNDS_KEY) || [];
    window._bellSound = await bell_getSetting(BELL_SOUND_KEY) || BELL_DEFAULT_SOUND;
  } catch (e) {
    window._bellSounds = [];
    window._bellSound = BELL_DEFAULT_SOUND;
  }
  bell_renderSounds();
};

window.bell_renderSounds = function() {
  const cur = window._bellSound || BELL_DEFAULT_SOUND;
  const muted = !!cur.mute;
  const curEl = document.getElementById('bellSoundCurrent');
  if (curEl) curEl.textContent = 'ใช้อยู่: ' + (cur.name || '-') + (muted ? ' — กระดิ่งยังเด้งเตือนบนจอ แค่ไม่มีเสียง' : '');
  const list = document.getElementById('bellSoundList');
  if (!list) return;
  const ups = window._bellSounds || [];
  const all = [ BELL_DEFAULT_SOUND, ...ups, BELL_MUTE_SOUND ];
  list.innerHTML = all.map(((s, i) => {
    const isMute = !!s.mute;
    const active = isMute ? muted : !muted && (s.url || '') === (cur.url || '');
    const tail = isMute ? '<span class="bell-sound-hint">ไม่มีเสียง</span>' : s.url ? `<button onclick="bell_previewSound('${bell_esc(s.url)}')" class="bell-minibtn">▶ ฟัง</button>\n                       <button onclick="bell_removeSound(${i - 1})" class="bell-minibtn danger" title="ลบออกจากรายการ">✕</button>` : '<span class="bell-sound-hint">เสียงในแอป</span>';
    return `<div class="bell-sound-row ${active ? 'active' : ''}">\n            <input type="radio" name="bellSoundPick" ${active ? 'checked' : ''} onchange="bell_selectSound(${i})" class="accent-pink-500">\n            <div class="bell-sound-name">${bell_esc(s.name)}</div>\n            ${tail}\n        </div>`;
  })).join('');
};

window.bell_stopPreview = function() {
  try {
    if (window._bellAudio) {
      window._bellAudio.pause();
      window._bellAudio = null;
    }
  } catch (e) {}
};

window.bell_previewSound = function(url) {
  try {
    if (window._bellAudio) {
      window._bellAudio.pause();
    }
    window._bellAudio = new Audio(url);
    window._bellAudio.play();
  } catch (e) {}
};

window.bell_selectSound = async function(i) {
  const all = [ BELL_DEFAULT_SOUND, ...(window._bellSounds || []), BELL_MUTE_SOUND ];
  const s = all[i];
  if (!s) return;
  const url = s.mute ? bell_muteUrl() : s.url || '';
  const val = {
    name: s.name,
    url: url,
    updated_at: bell_now().toISOString()
  };
  if (s.mute) val.mute = true;
  try {
    await bell_setSetting(BELL_SOUND_KEY, val);
    window._bellSound = Object.assign({}, s, {
      url: url
    });
    bell_renderSounds();
    bell_setStatus(s.mute ? '🔇 ปิดเสียงเตือนแล้ว — กระดิ่งยังเด้งบนจอเหมือนเดิม' : `🔊 ตั้งเสียงเตือนเป็น "${s.name}" แล้ว`, 'ok');
  } catch (e) {
    bell_setStatus('บันทึกเสียงไม่สำเร็จ: ' + (e.message || e), 'err');
  }
};

window.bell_removeSound = async function(idx) {
  if (idx < 0 || idx >= window._bellSounds.length) return;
  const removed = window._bellSounds[idx];
  try {
    const latest = (await bell_getSetting(BELL_SOUNDS_KEY) || []).filter((x => x && x.url !== removed.url));
    await bell_setSetting(BELL_SOUNDS_KEY, latest);
    window._bellSounds = latest;
    if (window._bellSound && window._bellSound.url === removed.url) await window.bell_selectSound(0);
    bell_renderSounds();
    // ลบไฟล์ใน storage ด้วย (ไม่ให้ค้างเป็นขยะ) — ล้มเหลวก็ไม่กระทบรายการ
    try {
      const m = /\/object\/(?:public\/)?bell-app\/(.+?)(?:\?|$)/.exec(String(removed.url || ''));
      if (m) await window.appDB.storage.from(BELL_BUCKET).remove([ decodeURIComponent(m[1]) ]);
    } catch (e) {}
  } catch (e) {
    bell_setStatus('ลบไม่สำเร็จ: ' + (e.message || e), 'err');
  }
};

window.bell_uploadSound = async function() {
  if (!window.appDB) return;
  const fileEl = document.getElementById('bellSoundFile');
  const file = fileEl && fileEl.files && fileEl.files[0];
  const status = t => {
    const s = document.getElementById('bellSoundStatus');
    if (s) s.textContent = t;
  };
  if (!file) {
    bell_setStatus('กรุณาเลือกไฟล์เสียงก่อน', 'warn');
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    bell_setStatus('ไฟล์เสียงต้องไม่เกิน 5 MB', 'warn');
    return;
  }
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (![ 'mp3', 'wav' ].includes(ext)) {
    bell_setStatus('รองรับเฉพาะ .mp3 หรือ .wav', 'warn');
    return;
  }
  try {
    status('⬆️ กำลังอัปโหลด...');
    const base = file.name.replace(/\.[^.]+$/, '').normalize('NFKD').replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'sound';
    const path = `sounds/${Date.now()}_${base}.${ext}`;
    const up = await window.appDB.storage.from(BELL_BUCKET).upload(path, file, {
      cacheControl: '3600',
      upsert: false,
      contentType: ext === 'mp3' ? 'audio/mpeg' : 'audio/wav'
    });
    if (up.error) throw up.error;
    const {data: pub} = window.appDB.storage.from(BELL_BUCKET).getPublicUrl(path);
    const entry = {
      name: file.name,
      url: pub.publicUrl,
      ext: ext,
      size: file.size,
      added_at: bell_now().toISOString()
    };
    const latest = await bell_getSetting(BELL_SOUNDS_KEY) || [];
    latest.push(entry);
    await bell_setSetting(BELL_SOUNDS_KEY, latest);
    window._bellSounds = latest;
    await window.bell_selectSound(window._bellSounds.length);
    if (fileEl) fileEl.value = '';
    status('');
    bell_setStatus(`✅ อัปโหลด "${file.name}" และตั้งเป็นเสียงเตือนแล้ว`, 'ok');
  } catch (e) {
    status('');
    bell_setStatus('อัปโหลดเสียงไม่สำเร็จ: ' + (e.message || e), 'err');
  }
};

window.bell_loadRelease = async function() {
  if (!window.appDB) return;
  try {
    window._bellRelease = await bell_getSetting(BELL_RELEASE_KEY);
  } catch (e) {
    window._bellRelease = null;
  }
  const el = document.getElementById('bellReleaseInfo');
  if (el) {
    const r = window._bellRelease;
    el.textContent = r && r.version ? `เวอร์ชันล่าสุดที่ปล่อย: v${r.version} (${bell_full(r.updated_at)})` : 'ยังไม่เคยปล่อยเวอร์ชันผ่านหน้านี้';
  }
};

window.initBell = async function() {
  bell_renderShiftButtons();
  window._bellSelected = new Set;
  window._bellSearch = '';
  window._bellFilter = 'all';
  window._bellDept = 'ALL';
  const si = document.getElementById('bellSearch');
  if (si) si.value = '';
  const sa = document.getElementById('bellSelectAll');
  if (sa) sa.checked = false;
  window.bell_closeHistory();
  window._bellCanRing = bell_can('bell_ring');
  const hide = (elId, show) => {
    const el = document.getElementById(elId);
    if (el) el.style.display = show ? '' : 'none';
  };
  hide('bellRingControls', window._bellCanRing);
  hide('bellSelBar', window._bellCanRing);
  hide('bellBtnHistory', bell_can('bell_history'));
  hide('bellSoundCard', bell_can('bell_sound'));
  hide('bellReleaseInfo', bell_can('bell_app_update'));
  window._bellHistLoadedPeriod = null;
  window._bellHistory = [];
  await window.bell_loadSounds();
  await window.bell_load();
  window.bell_closeStaleHistory();
  window.bell_subscribe();
  window._bellLastPoll = Date.now();
  // (15) interval ทุกตัวผูกกับหน้า → ถูกล้างตอนออกจากหน้า ไม่ค้างทั้งแท็บ
  const reg = id => typeof window.registerPageInterval === 'function' ? window.registerPageInterval(id) : id;
  reg(setInterval(window.bell_pollPresence, 2e3));
  if (!window._bellVisBound) {
    window._bellVisBound = true;
    // กลับมาที่แท็บ → ดึงสถานะทันที (ระหว่างซ่อนแท็บไม่ดึง)
    document.addEventListener('visibilitychange', (() => { if (!document.hidden && window._currentPageName === 'bell') { window._bellLastPoll = Date.now(); window.bell_refreshPresence(); } }));
  }
  reg(setInterval((() => {
    if (window._currentPageName === 'bell' && !document.hidden) window.bell_render();
  }), 5e3));
  reg(setInterval((() => {
    if (document.hidden || !document.getElementById('bellList')) return;
    window._bellTickNow();
  }), 1e3));
  reg(setInterval((() => {
    if (window._currentPageName !== 'bell' || document.hidden) return;
    window.bell_loadShifts().then((() => { try { bell_render(); } catch (e) {} }));
    window.bell_closeStaleHistory();
  }), 5 * 60 * 1e3));
  if (!window._bellLeaveBound) {
    window._bellLeaveBound = true;
    // (17) ออกจากหน้า → หยุดเสียงตัวอย่าง
    window.addEventListener('k36:page-change', (() => window.bell_stopPreview()));
  }
};
