let _breaktrackData = [];

// เวลาจำกัดของแต่ละกิจกรรม ตั้งจาก "ตั้งค่ากลุ่ม → แก้ไข" เท่านั้น (telegram_groups.activities)
// ไม่มีตัวเลขฝังในโค้ดอีกแล้ว — กิจกรรมที่กลุ่มไม่ได้ตั้ง = ไม่นับเกินเวลา

// อ่านรายการกิจกรรมของกลุ่ม (เก็บเป็น JSON ในคอลัมน์ telegram_groups.activities)
window.getGroupActivities = function(g) {
  let a = g ? g.activities : null;
  if (typeof a === 'string') {
    try {
      a = JSON.parse(a);
    } catch (e) {
      a = null;
    }
  }
  if (!Array.isArray(a)) return [];
  return a.map((x => ({
    name: String(x && x.name || '').trim(),
    limit: Number(x && x.limit) || 0,
    move_channel: String(x && x.move_channel || '').trim()
  }))).filter((x => x.name));
};

// หา chat id ของกลุ่มจากแถว break_logs (รองรับหลายชื่อคอลัมน์)
function rowChatId(row) {
  if (!row) return '';
  const v = row.chat_id ?? row.group_chat_id ?? row.telegram_chat_id ?? row.group_id;
  return window.normChatId ? window.normChatId(v) : '';
}

// แก่นของชื่อกิจกรรม = เหลือแค่ตัวอักษร/ตัวเลข (ตัดอีโมจิ ช่องว่าง จุด) แล้วทำตัวเล็ก
// "🚽 ปวดหนัก" → "ปวดหนัก" · "ปวดน้อย.สูบบุหรี่" → "ปวดน้อยสูบบุหรี่"
window.activityCore = function(text) {
  return String(text || '').replace(/[^\p{L}\p{N}\p{M}]+/gu, '').toLowerCase();
};

// หากิจกรรมที่ตั้งไว้ใน "ตั้งค่ากลุ่ม" ที่ตรงกับ break_reason ของแถวนี้
// เทียบด้วยแก่นของคำ: ชื่อในเว็บ (ตัดอีโมจิ) ต้องอยู่ในชื่อจากบอท (ตัดอีโมจิ/จุด) · ชื่อยาวกว่าชนะ
// ดูกลุ่มที่กดมาก่อน (chat_id ในแถว) · แถวเก่าไม่มี chat_id → ไล่หาทุกกลุ่มเช็คอิน
function findGroupActivity(reason, row) {
  const act = window.activityCore(reason);
  if (!act) return null;
  const groups = (window._tgGroupsCache || []).filter((g => g.group_type === 'checkin'));
  let candidates = groups;
  const cid = rowChatId(row);
  if (cid) {
    const matched = groups.filter((g => window.normChatId(g.chat_id) === cid));
    if (matched.length) candidates = matched;
  }
  let best = null;
  let bestLen = 0;
  for (const g of candidates) {
    for (const a of window.getGroupActivities(g)) {
      const core = window.activityCore(a.name);
      if (core && act.includes(core) && core.length > bestLen) {
        best = a;
        bestLen = core.length;
      }
    }
    if (best) break;
  }
  return best;
}

// เวลาจำกัด (นาที) — ไม่เจอชื่อ / ตั้ง 0 → null = ไม่นับเกินเวลา
function getBreakLimit(reason, row) {
  const a = findGroupActivity(reason, row);
  return a && a.limit > 0 ? a.limit : null;
}

// ชื่อที่ใช้แสดง: ถ้าจับคู่กับที่ตั้งในเว็บได้ ใช้ชื่อตามที่ตั้ง (มีอีโมจิที่คุณใส่เอง) ไม่งั้นใช้ชื่อดิบจากบอท
function displayReason(reason, row) {
  const a = findGroupActivity(reason, row);
  return a ? a.name : (reason || 'อื่นๆ');
}

// โหลดรายการกลุ่มไว้ใน cache (ใช้คำนวณเวลาจำกัด)
async function ensureTgGroups() {
  try {
    const {data: data, error: error} = await appDB.from('telegram_groups').select('*').order('created_at', {
      ascending: true
    });
    if (!error && Array.isArray(data)) window._tgGroupsCache = data;
  } catch (e) {
    console.warn('[Breaktrack] โหลดกลุ่มไม่สำเร็จ — จะไม่สามารถคำนวณเกินเวลาได้', e);
  }
}

function breakDurationMin(start, end) {
  if (!start) return null;
  const s = new Date(start);
  const e = end ? new Date(end) : new Date;
  return Math.round((e - s) / 6e4);
}

function formatMin(min) {
  if (min === null || min === undefined) return '-';
  if (min < 60) return `${min} นาที`;
  return `${Math.floor(min / 60)} ชม. ${min % 60} นาที`;
}

window.initBreaktrack = function() {
  const dateInput = document.getElementById('breaktrackDate');
  if (dateInput && !dateInput.value) {
    const now = new Date;
    const offset = now.getTimezoneOffset() * 6e4;
    dateInput.value = new Date(now - offset).toISOString().slice(0, 10);
  }
  window.loadBreaktrack();
};

window.loadBreaktrack = async function() {
  const dateInput = document.getElementById('breaktrackDate');
  const date = dateInput ? dateInput.value : '';
  if (!date) return;
  document.getElementById('breaktrackLoading').classList.remove('hidden');
  document.getElementById('breaktrackTableBody').innerHTML = '';
  document.getElementById('breaktrackSummary').innerHTML = '';
  try {
    if (typeof window.getUsersCached === 'function') {
      try {
        const _users = await window.getUsersCached();
        if (Array.isArray(_users) && _users.length > 0) {
          window.GLOBAL_USER_LIST = _users;
        }
      } catch (e) {
        console.warn('[Breaktrack] โหลดรายชื่อพนักงานไม่สำเร็จ — คอลัมน์กะจะแสดงเป็น -', e);
      }
    }
    if (!window.GLOBAL_USER_LIST || window.GLOBAL_USER_LIST.length === 0) {
      try {
        const {data: _u} = await appDB.from('users').select('*');
        if (_u && _u.length) window.GLOBAL_USER_LIST = _u;
      } catch (e) {
        console.warn('[Breaktrack] ดึงรายชื่อสำรองไม่สำเร็จ', e);
      }
    }
    await ensureTgGroups();
    const {data: data, error: error} = await appDB.from('break_logs').select('*').eq('break_date', date).order('break_start', {
      ascending: true
    });
    if (error) throw error;
    _breaktrackData = data || [];
    window.renderBreaktrackTable();
  } catch (e) {
    console.error('[Breaktrack] load error:', e);
    document.getElementById('breaktrackTableBody').innerHTML = `\n            <tr><td colspan="8" class="text-center py-8 text-red-400 font-bold">โหลดข้อมูลไม่ได้ครับ</td></tr>`;
  } finally {
    document.getElementById('breaktrackLoading').classList.add('hidden');
  }
};

let _btPage = 1;

let _btPageSize = 20;

let _btLastSig = '';

let _btSortKey = '';

let _btSortDir = 'desc';

window.btToggleSort = function(key) {
  if (_btSortKey !== key) {
    _btSortKey = key;
    _btSortDir = 'desc';
  } else if (_btSortDir === 'desc') {
    _btSortDir = 'asc';
  } else {
    _btSortKey = '';
    _btSortDir = 'desc';
  }
  _btPage = 1;
  window.renderBreaktrackTable();
};

window.btSetPage = function(n) {
  _btPage = Math.max(1, Number(n) || 1);
  window.renderBreaktrackTable();
  const el = document.getElementById('breaktrackTableBody');
  const tb = el ? el.closest('table') : null;
  if (tb) {
    const top = tb.getBoundingClientRect().top;
    if (top < 0) tb.scrollIntoView({
      behavior: 'smooth',
      block: 'start'
    });
  }
};

window.btSetPageSize = function(n) {
  _btPageSize = Number(n) || 20;
  _btPage = 1;
  window.renderBreaktrackTable();
};

window.renderBreaktrackTable = function() {
  const shiftFilter = document.getElementById('breaktrackShift')?.value || 'all';
  const deptFilter = document.getElementById('breaktrackDept')?.value || 'all';
  const search = (document.getElementById('breaktrackSearch')?.value || '').toLowerCase();
  const grouped = {};
  _breaktrackData.forEach((row => {
    if (!grouped[row.staff_name]) grouped[row.staff_name] = [];
    grouped[row.staff_name].push(row);
  }));
  const rows = Object.entries(grouped).map((([name, sessions]) => {
    const user = (window.GLOBAL_USER_LIST || []).find((u => u.username && u.username.toLowerCase() === name.toLowerCase()));
    const shift = user?.allowed_shift || '-';
    const dept = user?.department || '-';
    if (shiftFilter !== 'all' && shift !== shiftFilter) return null;
    if (deptFilter !== 'all') {
      const group = user ? window.deptFamily(user.department) : '';
      if (group !== deptFilter) return null;
    }
    if (search && !name.toLowerCase().includes(search)) return null;
    let totalMin = 0;
    let overCount = 0;
    let noReturnCount = 0;
    const activityCount = {};
    sessions.forEach((s => {
      const dur = breakDurationMin(s.break_start, s.break_end);
      if (dur !== null) totalMin += dur;
      if (!s.break_end) noReturnCount++;
      const reason = displayReason(s.break_reason, s);
      activityCount[reason] = (activityCount[reason] || 0) + 1;
      if (s.break_end) {
        const limit = getBreakLimit(s.break_reason, s);
        if (limit && dur > limit) overCount++;
      }
    }));
    const activitySummary = Object.entries(activityCount).map((([r, c]) => `${window.escapeHtml(r)} (${c})`)).join(', ');
    return {
      name: name,
      shift: shift,
      dept: dept,
      sessions: sessions,
      totalMin: totalMin,
      overCount: overCount,
      noReturnCount: noReturnCount,
      activitySummary: activitySummary,
      count: sessions.length
    };
  })).filter(Boolean);
  const totalStaff = rows.length;
  const totalBreaks = rows.reduce(((a, r) => a + r.count), 0);
  const totalOver = rows.reduce(((a, r) => a + r.overCount), 0);
  const totalNoReturn = rows.reduce(((a, r) => a + r.noReturnCount), 0);
  document.getElementById('breaktrackSummary').innerHTML = `\n        <div class="bg-slate-900 border border-slate-700 rounded-2xl p-4 text-center">\n            <div class="text-2xl font-black text-white">${totalStaff}</div>\n            <div class="text-xs text-gray-400 font-bold mt-1">พนักงานทั้งหมด</div>\n        </div>\n        <div class="bg-sky-500/10 border border-sky-500/30 rounded-2xl p-4 text-center">\n            <div class="text-2xl font-black text-sky-400">${totalBreaks}</div>\n            <div class="text-xs text-sky-400 font-bold mt-1">ครั้งรวม</div>\n        </div>\n        <div class="bg-red-500/10 border border-red-500/30 rounded-2xl p-4 text-center">\n            <div class="text-2xl font-black text-red-400">${totalOver}</div>\n            <div class="text-xs text-red-400 font-bold mt-1">เกินเวลา</div>\n        </div>\n        <div class="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4 text-center">\n            <div class="text-2xl font-black text-amber-400">${totalNoReturn}</div>\n            <div class="text-xs text-amber-400 font-bold mt-1">ไม่กดกลับ</div>\n        </div>`;
  if (_btSortKey) {
    const dir = _btSortDir === 'asc' ? 1 : -1;
    rows.sort(((a, b) => {
      const diff = ((a[_btSortKey] || 0) - (b[_btSortKey] || 0)) * dir;
      return diff !== 0 ? diff : String(a.name).localeCompare(String(b.name));
    }));
  }
  window._btRenderSortHeaders();
  const _sig = `${document.getElementById('breaktrackDate')?.value || ''}|${shiftFilter}|${deptFilter}|${search}`;
  if (_sig !== _btLastSig) {
    _btLastSig = _sig;
    _btPage = 1;
  }
  const totalPages = Math.max(1, Math.ceil(rows.length / _btPageSize));
  if (_btPage > totalPages) _btPage = totalPages;
  const startIdx = (_btPage - 1) * _btPageSize;
  const pageRows = rows.slice(startIdx, startIdx + _btPageSize);
  window._btRenderPager(rows.length, totalPages, startIdx, pageRows.length);
  if (rows.length === 0) {
    document.getElementById('breaktrackTableBody').innerHTML = `\n            <tr><td colspan="8" class="text-center py-10 text-gray-500 font-bold">ไม่พบข้อมูลครับ</td></tr>`;
    return;
  }
  document.getElementById('breaktrackTableBody').innerHTML = pageRows.map((r => `\n        <tr class="hover:bg-slate-700/30 transition">\n            <td class="px-4 py-3 font-bold text-white text-center truncate" title="${window.escapeHtml(r.name)}">${window.escapeHtml(r.name)}</td>\n            <td class="px-4 py-3 text-center">\n                <span class="text-xs px-2 py-1 rounded-full font-bold ${window.isShiftId(r.shift) ? '' : 'bg-slate-700 text-gray-400'}"${window.isShiftId(r.shift) ? ` style="background:${window.shiftColor(r.shift)}33;color:${window.shiftColor(r.shift)}"` : ''}>${window.isShiftId(r.shift) ? window.shiftLabel(r.shift) : r.shift}</span>\n            </td>\n            <td class="px-4 py-3 text-gray-300 text-xs text-center break-words" title="${r.activitySummary}">${r.activitySummary}</td>\n            <td class="px-4 py-3 text-center font-bold text-sky-400">${r.count}</td>\n            <td class="px-4 py-3 text-center font-bold text-white">${formatMin(r.totalMin)}</td>\n            <td class="px-4 py-3 text-center">\n                ${r.overCount > 0 ? `<span class="bg-red-500/20 text-red-400 font-black text-xs px-2 py-1 rounded-full">${r.overCount} ครั้ง</span>` : `<span class="text-emerald-400 font-bold text-xs">✅ ปกติ</span>`}\n            </td>\n            <td class="px-4 py-3 text-center">\n                ${r.noReturnCount > 0 ? `<span class="bg-amber-500/20 text-amber-400 font-black text-xs px-2 py-1 rounded-full">⚠️ ${r.noReturnCount} ครั้ง</span>` : `<span class="text-emerald-400 font-bold text-xs">✅ ครบ</span>`}\n            </td>\n            <td class="px-4 py-3 text-center">\n                <button onclick="window.openBreaktrackDetail('${window.escapeJsAttr(r.name)}')" class="bg-slate-600 hover:bg-slate-500 text-white px-3 py-1.5 rounded-lg text-xs font-bold transition active:scale-95">\n                    <span class="material-icons text-xs">list</span> ดู\n                </button>\n            </td>\n        </tr>\n    `)).join('');
};

window.openBreaktrackDetail = function(staffName) {
  const sessions = _breaktrackData.filter((s => s.staff_name === staffName));
  const user = (window.GLOBAL_USER_LIST || []).find((u => u.username && u.username.toLowerCase() === staffName.toLowerCase()));
  const shift = user?.allowed_shift || '-';
  document.getElementById('breaktrackModalTitle').textContent = `${staffName} (${shift}) — รายละเอียดการพัก`;
  const canEditBt = typeof canPerm === 'function' && (canPerm('admin') || canPerm('ds_checkin'));
  const rows = sessions.map((s => {
    const dur = breakDurationMin(s.break_start, s.break_end);
    const limit = getBreakLimit(s.break_reason, s);
    const isOver = s.break_end && limit && dur > limit;
    const noReturn = !s.break_end;
    const startTime = s.break_start ? new Date(s.break_start).toLocaleTimeString('th-TH', {
      hour: '2-digit',
      minute: '2-digit'
    }) : '-';
    const endTime = s.break_end ? new Date(s.break_end).toLocaleTimeString('th-TH', {
      hour: '2-digit',
      minute: '2-digit'
    }) : null;
    return `\n            <div class="bg-slate-900 border ${isOver ? 'border-red-500/50' : noReturn ? 'border-amber-500/50' : 'border-slate-700'} rounded-2xl p-4">\n                <div class="flex justify-between items-start mb-2">\n                    <span class="font-black text-white">${window.escapeHtml(displayReason(s.break_reason, s))}</span>\n                    <div class="flex gap-2">\n                        ${isOver ? `<span class="bg-red-500/20 text-red-400 text-xs font-bold px-2 py-1 rounded-full">เกินเวลา</span>` : ''}\n                        ${noReturn ? `<span class="bg-amber-500/20 text-amber-400 text-xs font-bold px-2 py-1 rounded-full">ไม่กดกลับ</span>` : ''}\n                        ${!isOver && !noReturn ? `<span class="bg-emerald-500/20 text-emerald-400 text-xs font-bold px-2 py-1 rounded-full">ปกติ</span>` : ''}\n                        ${canEditBt ? `<button type="button" onclick="window.editBreakSession(${Number(s.id)})" class="bg-slate-700 hover:bg-slate-600 text-gray-200 text-xs font-bold px-2 py-1 rounded-full transition flex items-center gap-1" title="แก้เวลาออก/กลับ (กรณีบอทบันทึกผิด)"><span class="material-icons" style="font-size:13px">edit</span>แก้ไข</button>` : ''}\n                    </div>\n                </div>\n                <div class="flex gap-4 text-sm text-gray-400">\n                    <span>🕐 ออก: <b class="text-white">${startTime}</b></span>\n                    <span>🕐 กลับ: <b class="${noReturn ? 'text-amber-400' : 'text-white'}">${endTime || '⚠️ ยังไม่กลับ'}</b></span>\n                    <span>⏱️ ใช้เวลา: <b class="${isOver ? 'text-red-400' : 'text-white'}">${dur !== null ? formatMin(dur) : '-'}${limit ? ` / ${limit} นาที` : ''}</b></span>\n                </div>\n            </div>`;
  })).join('');
  document.getElementById('breaktrackModalBody').innerHTML = rows || '<p class="text-gray-500 text-center">ไม่มีข้อมูล</p>';
  document.getElementById('breaktrackModal').classList.remove('hidden');
};

// แก้เวลาออก/กลับของการพัก (กรณีบอทบันทึกผิด เช่น เก็บตกข้อความผิดรอบ) — เฉพาะแอดมิน/ผู้ดูแลเช็คอิน ลงประวัติระบบ
window.editBreakSession = async function(id) {
  const s = _breaktrackData.find((x => Number(x.id) === Number(id)));
  if (!s) return;
  if (!(typeof canPerm === 'function' && (canPerm('admin') || canPerm('ds_checkin')))) return Swal.fire('ไม่มีสิทธิ์', 'เฉพาะแอดมิน / ผู้ดูแลเช็คอิน', 'warning');
  const toLocal = iso => { if (!iso) return ''; const d = new Date(iso); const p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
  const inp = 'width:100%;box-sizing:border-box;height:38px;padding:0 10px;border-radius:9px;border:1px solid var(--k-line2);background:var(--k-field);color:var(--k-tx-strong);font-weight:800;font-size:13px;outline:none;font-family:inherit';
  const lab = 'display:block;text-align:left;font-size:11.5px;font-weight:800;color:var(--k-mute);margin:10px 0 4px';
  const r = await Swal.fire({
    title: `<div style="font-size:15px;font-weight:900">แก้เวลาพัก — ${window.escapeHtml(s.staff_name)}</div><div style="font-size:11.5px;font-weight:700;color:var(--k-mute);margin-top:2px">${window.escapeHtml(displayReason(s.break_reason, s))}</div>`,
    html: `<label style="${lab}">เวลาออก</label><input id="bteStart" type="datetime-local" value="${toLocal(s.break_start)}" style="${inp}">
      <label style="${lab}">เวลากลับ <span style="font-weight:600">(เว้นว่าง = ยังไม่กลับ)</span></label><input id="bteEnd" type="datetime-local" value="${toLocal(s.break_end)}" style="${inp}">
      <div style="font-size:11px;color:var(--k-mute);text-align:left;margin-top:10px">ใช้แก้กรณีบอทบันทึกผิด · การแก้จะถูกบันทึกในประวัติระบบ</div>`,
    showCancelButton: true, confirmButtonText: 'บันทึก', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#b8901f', cancelButtonColor: '#475569',
    customClass: { popup: 'rounded-3xl border border-slate-700' }, background: '#0b1120',
    preConfirm: () => {
      const st = document.getElementById('bteStart').value, en = document.getElementById('bteEnd').value;
      if (!st) { Swal.showValidationMessage('ต้องมีเวลาออก'); return false; }
      if (en && new Date(en) < new Date(st)) { Swal.showValidationMessage('เวลากลับต้องไม่ก่อนเวลาออก'); return false; }
      return { start: new Date(st).toISOString(), end: en ? new Date(en).toISOString() : null };
    }
  });
  if (!r.isConfirmed || !r.value) return;
  const before = { start: s.break_start, end: s.break_end };
  try {
    const { error } = await appDB.from('break_logs').update({ break_start: r.value.start, break_end: r.value.end }).eq('id', s.id);
    if (error) throw error;
    // ตารางสำรอง break_sessions (ถ้ามีแถวเวลาเริ่มเดียวกัน) แก้ตามด้วย ไม่สำเร็จก็ไม่เป็นไร
    try { await appDB.from('break_sessions').update({ break_start: r.value.start, break_end: r.value.end }).eq('staff_name', s.staff_name).eq('break_start', before.start); } catch (e) {}
    const f = iso => iso ? new Date(iso).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }) : 'ยังไม่กลับ';
    try { await appDB.from('system_logs').insert([ { action_type: 'แก้เวลาพัก', performed_by: window.currentUser && window.currentUser.username || '', target_details: `${s.staff_name} ${displayReason(s.break_reason, s)} (${s.break_date}): ออก ${f(before.start)} → ${f(r.value.start)} · กลับ ${f(before.end)} → ${f(r.value.end)}` } ]); } catch (e) {}
    s.break_start = r.value.start; s.break_end = r.value.end;
    window.renderBreaktrackTable();
    window.openBreaktrackDetail(s.staff_name);
    Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'แก้เวลาแล้ว', showConfirmButton: false, timer: 1500 });
  } catch (e) { Swal.fire('บันทึกไม่สำเร็จ', e.message || String(e), 'error'); }
};

window._tgGroupsCache = [];

window.toggleBreakGroupsPanel = function() {
  const panel = document.getElementById('breakGroupsPanel');
  if (!panel) return;
  if (panel.classList.contains('hidden')) {
    panel.classList.remove('hidden');
    window.loadCheckinGroups();
  } else {
    panel.classList.add('hidden');
  }
};

window.normChatId = function(v) {
  let s = String(v == null ? '' : v).trim();
  if (!s) return '';
  s = s.replace(/^-+/, '');
  if (!/^\d+$/.test(s)) return '';
  if (s.startsWith('100') && s.length > 10) s = s.slice(3);
  return s;
};

window.loadCheckinGroups = async function() {
  const listCheckin = document.getElementById('checkinGroupsList_checkin');
  const listShift = document.getElementById('checkinGroupsList_shift');
  if (!listCheckin && !listShift) return;
  const _loadingHtml = '<div class="text-gray-500 text-xs text-center py-2">กำลังโหลด...</div>';
  if (listCheckin) listCheckin.innerHTML = _loadingHtml;
  if (listShift) listShift.innerHTML = _loadingHtml;
  try {
    const {data: data, error: error} = await appDB.from('telegram_groups').select('*').order('created_at', {
      ascending: true
    });
    if (error) throw error;
    window._tgGroupsCache = data || [];
    const renderGroup = g => {
      const cid = window.normChatId(g.chat_id);
      const idLine = cid ? `<span class="text-gray-500">ID: ${g.chat_id}</span>` : `<span class="text-amber-400">ยังไม่ได้ใส่ Chat ID — บอทจะข้ามกลุ่มนี้</span>`;
      const soundLine = g.group_type === 'shift' && g.sound_id ? `<span class="text-gray-600"> · เสียง ${g.sound_id}</span>` : '';
      const tagLine = g.group_type === 'shift' ? window.groupTagBadge(g.tag) : '';
      let actLine = '';
      if (g.group_type === 'checkin') {
        const acts = window.getGroupActivities(g);
        actLine = acts.length ? `<div class="flex flex-wrap gap-1 mt-1">${acts.map((a => `<span class="text-[10px] px-1.5 py-0.5 rounded-md bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 whitespace-nowrap" title="${a.move_channel ? 'ย้ายไปห้อง ' + window.escapeHtml(a.move_channel) : 'ไม่ย้ายห้อง'}">${window.escapeHtml(a.name)} <b>${a.limit > 0 ? a.limit + ' น.' : 'ไม่จำกัด'}</b>${a.move_channel ? ' <span class="text-sky-300">🔊</span>' : ''}</span>`)).join('')}</div>` : `<div class="text-[10px] text-amber-400 mt-1">ยังไม่ตั้งกิจกรรม — จะไม่นับเกินเวลา และบอทจะไม่เตือนใน Discord</div>`;
      }
      return `\n            <div class="flex items-center justify-between bg-slate-800 rounded-xl px-3 py-2 gap-2">\n                <div class="flex items-center gap-2 flex-1 min-w-0">\n                    <span class="w-2 h-2 rounded-full shrink-0 ${g.active ? 'bg-emerald-400' : 'bg-gray-500'}"></span>\n                    <div class="min-w-0 flex-1">\n                        <div class="flex items-center min-w-0">\n                            <span class="text-white text-xs font-bold truncate">${g.group_name || '(ไม่มีชื่อ)'}</span>${tagLine}\n                        </div>\n                        <div class="text-[10px] truncate font-mono">${idLine}${soundLine}</div>${actLine}\n                    </div>\n                </div>\n                <div class="flex gap-1 shrink-0">\n                    <button onclick="window.editTelegramGroup('${g.id}')"\n                        class="text-xs px-2 py-1 rounded-lg font-bold bg-slate-600 text-gray-200 hover:bg-slate-500 transition">แก้ไข</button>\n                    <button onclick="window.toggleCheckinGroup('${g.id}', ${g.active})"\n                        class="text-xs px-2 py-1 rounded-lg font-bold transition ${g.active ? 'bg-amber-500/20 text-amber-400 hover:bg-amber-500/30' : 'bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30'}">\n                        ${g.active ? 'ปิด' : 'เปิด'}\n                    </button>\n                    <button onclick="window.deleteCheckinGroup('${g.id}')"\n                        class="text-xs px-2 py-1 rounded-lg font-bold bg-red-500/20 text-red-400 hover:bg-red-500/30 transition">ลบ</button>\n                </div>\n            </div>`;
    };
    const empty = '<div class="text-gray-500 text-xs text-center py-2">ยังไม่มีกลุ่ม</div>';
    const checkinData = window._tgGroupsCache.filter((g => g.group_type === 'checkin'));
    const shiftData = window._tgGroupsCache.filter((g => g.group_type === 'shift'));
    if (listCheckin) listCheckin.innerHTML = checkinData.length ? checkinData.map(renderGroup).join('') : empty;
    if (listShift) listShift.innerHTML = shiftData.length ? shiftData.map(renderGroup).join('') : empty;
  } catch (e) {
    const _errHtml = '<div class="text-red-400 text-xs text-center py-2">โหลดไม่ได้ครับ</div>';
    if (listCheckin) listCheckin.innerHTML = _errHtml;
    if (listShift) listShift.innerHTML = _errHtml;
  }
};

window.addCheckinGroup = async function(type) {
  const nameEl = document.getElementById('newGroupName_' + type);
  const idEl = document.getElementById('newGroupChatId_' + type);
  const tagEl = document.getElementById('newGroupTag_' + type);
  const name = nameEl ? nameEl.value.trim() : '';
  const rawId = idEl ? idEl.value.trim() : '';
  const tag = tagEl ? tagEl.value.trim() : '';
  if (!name) return Swal.fire('แจ้งเตือน', 'กรุณาใส่ชื่อกลุ่มก่อนครับ', 'warning');
  if (!rawId) return Swal.fire('แจ้งเตือน', 'กรุณาใส่ Chat ID ด้วยครับ ไม่งั้นบอทจะไม่ดักกลุ่มนี้', 'warning');
  if (!window.normChatId(rawId)) return Swal.fire('Chat ID ไม่ถูกต้อง', 'ต้องเป็นตัวเลขเท่านั้น เช่น -1001234567890', 'error');
  try {
    const row = {
      group_name: name,
      active: true,
      group_type: type,
      chat_id: rawId
    };
    if (type === 'shift') row.tag = tag || null;
    const {error: error} = await appDB.from('telegram_groups').insert(row);
    if (error) throw error;
    if (nameEl) nameEl.value = '';
    if (idEl) idEl.value = '';
    if (tagEl) tagEl.value = '';
    await window.loadCheckinGroups();
    Swal.fire({
      toast: true,
      position: 'top-end',
      icon: 'success',
      title: 'เพิ่มกลุ่มสำเร็จ',
      showConfirmButton: false,
      timer: 1500
    });
  } catch (e) {
    Swal.fire('ผิดพลาด', 'เพิ่มกลุ่มไม่ได้ครับ: ' + e.message, 'error');
  }
};

// ---------- ตัวช่วยแก้ไขรายการกิจกรรมใน modal ----------
window._tgActRows = [];

window._tgActRender = function() {
  const box = document.getElementById('tgEditActs');
  if (!box) return;
  const esc = v => String(v == null ? '' : v).replace(/"/g, '&quot;');
  const FD = 'box-sizing:border-box;padding:9px 12px;border-radius:9px;border:1.5px solid var(--k-line2);' + 'background:var(--k-field);color:var(--k-tx);font-size:13px;font-weight:600;outline:none;';
  if (!window._tgActRows.length) {
    box.innerHTML = '<div style="font-size:11px;color:#64748b;text-align:center;padding:8px 0">ยังไม่มีกิจกรรม — กด "เพิ่มกิจกรรม"</div>';
    return;
  }
  box.innerHTML = window._tgActRows.map(((a, i) => `
        <div style="display:flex;gap:6px;align-items:center">
            <input data-act-name="${i}" value="${esc(a.name)}" placeholder="ชื่อกิจกรรม เช่น กินข้าว"
                style="${FD}flex:1;min-width:0"
                oninput="window._tgActRows[${i}].name=this.value"
                onfocus="this.style.borderColor='#10b981'" onblur="this.style.borderColor='#334155'">
            <input data-act-limit="${i}" type="number" min="0" step="1" value="${a.limit > 0 ? a.limit : ''}" placeholder="นาที"
                style="${FD}width:70px;text-align:center"
                oninput="window._tgActRows[${i}].limit=Number(this.value)||0"
                onfocus="this.style.borderColor='#10b981'" onblur="this.style.borderColor='#334155'">
            <input data-act-move="${i}" value="${esc(a.move_channel || '')}" placeholder="ไม่ย้ายห้อง" inputmode="numeric"
                style="${FD}width:150px;font-family:monospace;font-size:12px"
                oninput="window._tgActRows[${i}].move_channel=this.value"
                onfocus="this.style.borderColor='#10b981'" onblur="this.style.borderColor='#334155'">
            <button type="button" onclick="window._tgActRemove(${i})" title="ลบกิจกรรมนี้"
                style="width:34px;height:38px;border-radius:9px;border:1px solid rgba(239,68,68,.35);background:rgba(239,68,68,.12);color:#f87171;font-weight:800;cursor:pointer;flex-shrink:0">✕</button>
        </div>`)).join('');
};

window._tgActAdd = function() {
  window._tgActRows.push({
    name: '',
    limit: 0,
    move_channel: ''
  });
  window._tgActRender();
  const inputs = document.querySelectorAll('#tgEditActs [data-act-name]');
  const last = inputs[inputs.length - 1];
  if (last) last.focus();
};

window._tgActRemove = function(i) {
  window._tgActRows.splice(i, 1);
  window._tgActRender();
};

// คืน array ที่สะอาดแล้ว หรือ null ถ้ากรอกผิด (แสดง validation message ให้แล้ว)
window._tgActCollect = function() {
  const out = [];
  const seen = new Set;
  for (const a of window._tgActRows) {
    const name = String(a.name || '').trim();
    const limit = Number(a.limit) || 0;
    if (!name) {
      Swal.showValidationMessage('มีกิจกรรมที่ยังไม่ได้ใส่ชื่อ — ใส่ชื่อหรือลบแถวนั้นออกก่อนครับ');
      return null;
    }
    if (limit < 0 || !Number.isFinite(limit)) {
      Swal.showValidationMessage(`เวลาของ "${name}" ต้องเป็นตัวเลข 0 ขึ้นไป`);
      return null;
    }
    const move = String(a.move_channel || '').trim();
    if (move && !/^\d{5,30}$/.test(move)) {
      Swal.showValidationMessage(`ห้อง Discord ของ "${name}" ต้องเป็นตัวเลข channel ID เท่านั้น (หรือเว้นว่าง)`);
      return null;
    }
    const key = window.activityCore(name);
    if (!key) {
      Swal.showValidationMessage(`ชื่อ "${name}" ต้องมีตัวอักษรด้วย ไม่ใช่อีโมจิอย่างเดียว`);
      return null;
    }
    if (seen.has(key)) {
      Swal.showValidationMessage(`กิจกรรม "${name}" ซ้ำกันครับ`);
      return null;
    }
    seen.add(key);
    out.push({
      name: name,
      limit: Math.round(limit),
      move_channel: move
    });
  }
  return out;
};

window.editTelegramGroup = async function(id) {
  const g = (window._tgGroupsCache || []).find((x => String(x.id) === String(id)));
  if (!g) return;
  const isShift = g.group_type === 'shift';
  const esc = v => String(v == null ? '' : v).replace(/"/g, '&quot;');
  const LB = 'display:block;font-size:11px;font-weight:800;letter-spacing:.4px;color:#94a3b8;margin-bottom:6px;';
  const FD = 'width:100%;box-sizing:border-box;padding:11px 14px;border-radius:10px;' + 'border:1.5px solid var(--k-line2);background:var(--k-field);color:var(--k-tx);font-size:13px;' + 'font-weight:600;outline:none;transition:border-color .15s;';
  const ROW = 'text-align:left;margin-top:14px;';
  const field = (label, inner) => `<div style="${ROW}"><label style="${LB}">${label}</label>${inner}</div>`;
  const input = (id, val, ph) => `<input id="${id}" style="${FD}" value="${esc(val)}" placeholder="${esc(ph)}"\n            onfocus="this.style.borderColor='#10b981'" onblur="this.style.borderColor='#334155'">`;
  const selectHtml = `\n        <div style="position:relative">\n            <select id="tgEditTag" style="${FD}appearance:none;-webkit-appearance:none;cursor:pointer;padding-right:36px;"\n                onfocus="this.style.borderColor='#10b981'" onblur="this.style.borderColor='#334155'">\n                ${groupTagOptionsHtml(g.tag)}\n            </select>\n            <span style="position:absolute;right:14px;top:50%;transform:translateY(-50%);pointer-events:none;color:var(--k-mute);font-size:10px;line-height:1;">&#9660;</span>\n        </div>`;
  // ---- ส่วนกิจกรรม + เวลาจำกัด (เฉพาะกลุ่มเช็คอิน) ----
  const initialActs = window.getGroupActivities(g);
  const activitiesHtml = isShift ? '' : `
        <div style="${ROW}">
            <label style="${LB}">กิจกรรม · เวลาจำกัด (นาที) · ห้อง Discord ที่ย้ายไป</label>
            <div style="font-size:10.5px;color:var(--k-mute);margin:-2px 0 8px;line-height:1.5">
              ชื่อต้องมีคำเดียวกับปุ่มใน Telegram (ใส่อีโมจินำหน้าได้ เช่น 🚽 ปวดหนัก — อีโมจินี้จะใช้ใน Discord ด้วย)<br>
              เวลา 0 = ไม่จำกัด · ห้อง = Discord voice channel ID (ตัวเลข) เว้นว่าง = ไม่ย้ายห้อง
            </div>
            <div style="display:flex;gap:6px;padding:0 40px 4px 0;font-size:10px;font-weight:800;color:#64748b;letter-spacing:.3px">
              <span style="flex:1">ชื่อกิจกรรม</span><span style="width:70px;text-align:center">นาที</span><span style="width:150px;text-align:center">ห้อง Discord ID</span>
            </div>
            <div id="tgEditActs" style="display:flex;flex-direction:column;gap:6px;max-height:220px;overflow-y:auto;padding-right:2px"></div>
            <button type="button" onclick="window._tgActAdd()"
                style="margin-top:8px;width:100%;padding:8px;border-radius:10px;border:1.5px dashed var(--k-line2);background:transparent;color:#94a3b8;font-size:12px;font-weight:700;cursor:pointer">
                + เพิ่มกิจกรรม
            </button>
        </div>`;
  const result = await Swal.fire({
    title: 'แก้ไขกลุ่ม',
    width: isShift ? 460 : 600,
    html: `\n            <div style="padding:2px">\n                ${field('ชื่อกลุ่ม <span style="font-weight:500;color:var(--k-mute)">(แค่ป้ายชื่อ ระบบใช้ Chat ID จับ)</span>', input('tgEditName', g.group_name, ''))}\n                ${field('Chat ID', input('tgEditChatId', g.chat_id, '-1001234567890'))}\n                ${!isShift ? '' : field('TAG ที่ต้องถ่ายรูปในกลุ่มนี้', selectHtml)}\n                ${!isShift ? '' : `<div style="display:flex;gap:10px">\n                    <div style="flex:1">${field('Sound ID', input('tgEditSound', g.sound_id, '1518570639886389378'))}</div>\n                    <div style="width:118px">${field('ความยาว (วิ)', input('tgEditDuration', g.sound_duration, '3.5'))}</div>\n                </div>`}${activitiesHtml}\n            </div>`,
    background: '#1e293b',
    color: '#fff',
    showCancelButton: true,
    confirmButtonText: 'บันทึก',
    cancelButtonText: 'ยกเลิก',
    confirmButtonColor: '#10b981',
    cancelButtonColor: '#475569',
    focusConfirm: false,
    didOpen: () => {
      if (!isShift) {
        window._tgActRows = initialActs.map((a => ({ ...a })));
        window._tgActRender();
      }
    },
    preConfirm: () => {
      const name = document.getElementById('tgEditName').value.trim();
      const chatId = document.getElementById('tgEditChatId').value.trim();
      if (!name) {
        Swal.showValidationMessage('กรุณาใส่ชื่อกลุ่ม');
        return false;
      }
      if (chatId && !window.normChatId(chatId)) {
        Swal.showValidationMessage('Chat ID ต้องเป็นตัวเลข');
        return false;
      }
      const out = {
        group_name: name,
        chat_id: chatId || null
      };
      if (isShift) {
        out.tag = document.getElementById('tgEditTag').value.trim() || null;
        const sid = document.getElementById('tgEditSound').value.trim();
        const dur = document.getElementById('tgEditDuration').value.trim();
        if (dur && isNaN(Number(dur))) {
          Swal.showValidationMessage('ความยาวเสียงต้องเป็นตัวเลข');
          return false;
        }
        out.sound_id = sid || null;
        out.sound_duration = dur ? Number(dur) : null;
      } else {
        const acts = window._tgActCollect();
        if (acts === null) return false;
        out.activities = acts;
      }
      return out;
    }
  });
  if (!result.isConfirmed || !result.value) return;
  try {
    const {error: error} = await appDB.from('telegram_groups').update(result.value).eq('id', id);
    if (error) throw error;
    await window.loadCheckinGroups();
    Swal.fire({
      toast: true,
      position: 'top-end',
      icon: 'success',
      title: 'บันทึกแล้ว',
      showConfirmButton: false,
      timer: 1500
    });
  } catch (e) {
    Swal.fire('ผิดพลาด', 'บันทึกไม่ได้ครับ: ' + e.message, 'error');
  }
};

window.toggleCheckinGroup = async function(id, currentActive) {
  try {
    const {error: error} = await appDB.from('telegram_groups').update({
      active: !currentActive
    }).eq('id', id);
    if (error) throw error;
    await window.loadCheckinGroups();
  } catch (e) {
    Swal.fire('ผิดพลาด', 'แก้ไขไม่ได้ครับ', 'error');
  }
};

window.deleteCheckinGroup = async function(id) {
  const g = (window._tgGroupsCache || []).find((x => String(x.id) === String(id)));
  const confirm = await Swal.fire({
    title: 'ลบกลุ่มนี้?',
    text: g ? g.group_name : '',
    icon: 'warning',
    showCancelButton: true,
    confirmButtonText: 'ลบ',
    cancelButtonText: 'ยกเลิก',
    confirmButtonColor: '#ef4444'
  });
  if (!confirm.isConfirmed) return;
  try {
    const {error: error} = await appDB.from('telegram_groups').delete().eq('id', id);
    if (error) throw error;
    await window.loadCheckinGroups();
    Swal.fire({
      toast: true,
      position: 'top-end',
      icon: 'success',
      title: 'ลบกลุ่มสำเร็จ',
      showConfirmButton: false,
      timer: 1500
    });
  } catch (e) {
    Swal.fire('ผิดพลาด', 'ลบไม่ได้ครับ', 'error');
  }
};

window._btRenderPager = function(totalRows, totalPages, startIdx, shownCount) {
  const tbody = document.getElementById('breaktrackTableBody');
  if (!tbody) return;
  const table = tbody.closest('table');
  if (!table) return;
  const wrapper = table.parentElement;
  let pager = document.getElementById('breaktrackPager');
  if (!pager) {
    pager = document.createElement('div');
    pager.id = 'breaktrackPager';
    wrapper.insertAdjacentElement('afterend', pager);
  }
  if (totalRows === 0) {
    pager.innerHTML = '';
    return;
  }
  const from = startIdx + 1;
  const to = startIdx + shownCount;
  const nums = [];
  const push = n => {
    const active = n === _btPage;
    nums.push(`<button onclick="window.btSetPage(${n})"\n            class="min-w-[34px] h-[34px] px-2 rounded-lg text-xs font-bold transition active:scale-95 ${active ? 'bg-emerald-600 text-white border border-emerald-400' : 'bg-slate-800 text-gray-300 border border-slate-600 hover:bg-slate-700'}">${n}</button>`);
  };
  const dots = () => nums.push(`<span class="text-gray-600 px-1 select-none">…</span>`);
  if (totalPages <= 7) {
    for (let i = 1; i <= totalPages; i++) push(i);
  } else {
    push(1);
    if (_btPage > 3) dots();
    for (let i = Math.max(2, _btPage - 1); i <= Math.min(totalPages - 1, _btPage + 1); i++) push(i);
    if (_btPage < totalPages - 2) dots();
    push(totalPages);
  }
  const navBtn = (label, target, disabled) => `\n        <button onclick="window.btSetPage(${target})" ${disabled ? 'disabled' : ''}\n            class="h-[34px] px-3 rounded-lg text-xs font-bold transition active:scale-95 ${disabled ? 'bg-slate-800/40 text-gray-600 border border-slate-700 cursor-not-allowed' : 'bg-slate-800 text-gray-300 border border-slate-600 hover:bg-slate-700'}">${label}</button>`;
  const sizeOpt = n => `<option value="${n}"${_btPageSize === n ? ' selected' : ''}>${n}</option>`;
  pager.innerHTML = `\n      <div class="flex flex-wrap items-center justify-between gap-3 mt-4">\n        <div class="flex items-center gap-2 text-xs text-gray-400">\n          <span>แสดง</span>\n          <select onchange="window.btSetPageSize(this.value)"\n            class="bg-slate-900 border border-slate-600 text-white rounded-lg px-2 py-1.5 text-xs outline-none focus:border-emerald-500">\n            ${[ 10, 20, 50, 100 ].map(sizeOpt).join('')}\n          </select>\n          <span>คนต่อหน้า</span>\n          <span class="text-gray-600 mx-1">·</span>\n          <span><b class="text-white">${from}-${to}</b> จาก <b class="text-white">${totalRows}</b> คน</span>\n        </div>\n        <div class="flex items-center gap-1.5 flex-wrap">\n          ${navBtn('‹ ก่อนหน้า', _btPage - 1, _btPage <= 1)}\n          ${nums.join('')}\n          ${navBtn('ถัดไป ›', _btPage + 1, _btPage >= totalPages)}\n        </div>\n      </div>`;
};

window._btRenderSortHeaders = function() {
  const tbody = document.getElementById('breaktrackTableBody');
  const table = tbody ? tbody.closest('table') : null;
  if (!table) return;
  const ths = table.querySelectorAll('thead th');
  if (!ths.length) return;
  if (!table.dataset.btFixed) {
    table.style.tableLayout = 'fixed';
    table.style.minWidth = '980px';
    const widths = [ '14%', '9%', '24%', '11%', '12%', '10%', '10%', '10%' ];
    widths.forEach(((w, i) => {
      if (ths[i]) ths[i].style.width = w;
    }));
    ths.forEach((th => {
      th.classList.remove('text-left');
      th.classList.add('text-center');
    }));
    table.dataset.btFixed = '1';
  }
  const cols = [ {
    idx: 3,
    key: 'count',
    label: 'จำนวนครั้ง'
  }, {
    idx: 4,
    key: 'totalMin',
    label: 'เวลารวม'
  } ];
  cols.forEach((({idx: idx, key: key, label: label}) => {
    const th = ths[idx];
    if (!th) return;
    const active = _btSortKey === key;
    const upCls = active && _btSortDir === 'asc' ? 'text-emerald-400' : 'text-slate-600';
    const downCls = active && _btSortDir === 'desc' ? 'text-emerald-400' : 'text-slate-600';
    th.className = 'px-4 py-3 text-center cursor-pointer select-none hover:bg-slate-800 transition whitespace-nowrap';
    th.setAttribute('onclick', `window.btToggleSort('${key}')`);
    th.setAttribute('title', 'กดเพื่อเรียง · กดซ้ำสลับมาก-น้อย · กดอีกครั้งยกเลิก');
    th.innerHTML = `\n            <span class="inline-flex items-center justify-center gap-1 ${active ? 'text-emerald-400' : ''}">\n                ${label}\n                <span class="inline-flex flex-col leading-none" style="font-size:8px">\n                    <span class="${upCls}">▲</span>\n                    <span class="${downCls}">▼</span>\n                </span>\n            </span>`;
  }));
};

const GROUP_TAG_OPTIONS = [ 'ONLINE', 'TEMP', 'ONSITE' ];

function groupTagOptionsHtml(selected) {
  const st = 'background:var(--k-field);color:var(--k-tx);';
  return [ `<option value="" style="${st}">— ไม่ระบุ —</option>` ].concat(GROUP_TAG_OPTIONS.map((t => `<option value="${t}" style="${st}"${String(selected || '') === t ? ' selected' : ''}>${t}</option>`))).join('');
}

window.groupTagBadge = function(tag) {
  const pill = (txt, color, solid) => `<span style="display:inline-flex;align-items:center;height:15px;` + `padding:0 7px;margin-left:8px;border-radius:999px;font-size:8.5px;font-weight:800;` + `letter-spacing:.7px;white-space:nowrap;vertical-align:middle;flex-shrink:0;` + `background:${solid ? color : color + '1a'};color:${solid ? '#0f172a' : color};` + `border:1px solid ${solid ? color : color + '66'};">` + `<span style="position:relative;top:.5px;display:block;">${txt}</span></span>`;
  if (!tag) return pill('ยังไม่ตั้ง TAG', '#f59e0b', false);
  const c = {
    ONLINE: '#4ade80',
    TEMP: '#fbbf24',
    ONSITE: '#94a3b8'
  }[tag] || '#94a3b8';
  return pill(tag, c, true);
};
