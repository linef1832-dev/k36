
// ---- helpers กะ (ใช้ร่วมทั้งโมดูลสลับกะ)
window._swShort = id => window.shiftShort ? window.shiftShort(id) : String(id || '').replace(/^กะ/, '');
window._swLabel = id => window.shiftLabel ? window.shiftLabel(id) : String(id || '');
window._swIsNight = id => !!(window.shiftIsNight && window.shiftIsNight(id));
// กะตรงข้าม: ชอบ prefer ถ้ามี ไม่งั้นกะแรกที่ "กลางวัน/ข้ามคืน" ต่างกัน
window._swOpposite = (id, prefer) => { if (prefer && prefer !== id && window.isShiftId(prefer)) return prefer; const a = window.getShifts(); return (a.find((sd => sd.id !== id && sd.night !== window._swIsNight(id))) || a.find((sd => sd.id !== id)) || { id: id }).id; };
// วันหยุด XX อยู่วันไหนเทียบกับวันสลับ: ไปกะข้ามคืน = วันเดียวกัน · ไปกะกลางวัน = วันก่อนหน้า (เหมือนเดิม: เช้า -1, ดึก 0)
window._swOffset = (target, from) => window._swIsNight(target) ? 0 : -1;
window._swDesc = (target, from, prevDisp, disp) => window._swIsNight(target)
  ? `ทำ${window._swShort(from || window._swOpposite(target))}วันสุดท้าย: ${prevDisp} | เริ่มเข้า${window._swShort(target)}วันแรก: ${disp}`
  : `ออก${window._swLabel(from || window._swOpposite(target))}วันที่: ${prevDisp} (ได้พัก 1 วัน) | เริ่มเข้า${window._swShort(target)}วันที่: ${disp}`;
window._swPairKey = (a, b, one) => `${a}__${b}${one ? '__one' : ''}`;
window.swapPairMap = function() {
  const M = {};
  const sh = window.getShifts('swap');
  sh.forEach((a => sh.forEach((b => {
    if (a.id === b.id) return;
    M[window._swPairKey(a.id, b.id)] = { from: a.id, to: b.id, fromLabel: a.short, toLabel: b.short, bidirectional: true };
    M[window._swPairKey(a.id, b.id, true)] = { from: a.id, to: b.id, fromLabel: a.short, toLabel: b.short, bidirectional: false };
  }))));
  // คีย์เดิม
  const L = { M_N: [ 'กะเช้า', 'กะดึก', true ], M_A: [ 'กะเช้า', 'กะกลาง', true ], A_N: [ 'กะกลาง', 'กะดึก', true ], N_M: [ 'กะดึก', 'กะเช้า', false ], M_only: [ 'กะเช้า', 'กะดึก', false ] };
  Object.keys(L).forEach((k => { const [a, b, bi] = L[k]; const key = window._swPairKey(a, b, !bi); if (M[key]) M[k] = M[key]; }));
  return M;
};
window.swapCurrentPair = function() { const v = (document.getElementById('swapShiftPair') || {}).value; const M = window.swapPairMap(); return M[v] || M[Object.keys(M)[0]] || { from: '', to: '', fromLabel: '', toLabel: '', bidirectional: true }; };
window.swapRenderPairButtons = function() {
  const box = document.getElementById('swPairs'), sel = document.getElementById('swapShiftPair');
  if (!box || !sel) return;
  const sh = window.getShifts('swap');
  const esc = v => window.escapeHtml ? window.escapeHtml(v) : String(v ?? '');
  const EMO = id => ({ 'กะเช้า': '🌅', 'กะกลาง': '🌤️', 'กะดึก': '🌙' })[id] || '●';
  const items = [];
  for (let i = 0; i < sh.length; i++) for (let j = i + 1; j < sh.length; j++) items.push({ key: window._swPairKey(sh[i].id, sh[j].id), html: `<span class="sw-pair-ic">${EMO(sh[i].id)} ⇄ ${EMO(sh[j].id)}</span><b>${esc(sh[i].short)} ↔ ${esc(sh[j].short)}</b>` });
  sh.forEach((a => sh.forEach((b => { if (a.id !== b.id) items.push({ key: window._swPairKey(a.id, b.id, true), html: `<span class="sw-pair-ic">${EMO(a.id)} → ${EMO(b.id)}</span><b>${esc(a.short)} → ${esc(b.short)}</b>` }); }))));
  const cur = sel.value;
  sel.innerHTML = items.map((it => `<option value="${esc(it.key)}">${it.key}</option>`)).join('');
  box.innerHTML = items.map((it => `<button data-pair="${esc(it.key)}" onclick="swapPickPair('${esc(it.key)}')" class="sw-pair">${it.html}</button>`)).join('');
  const M = window.swapPairMap();
  if (cur && M[cur]) { const pr = M[cur]; sel.value = window._swPairKey(pr.from, pr.to, !pr.bidirectional); } else sel.value = items.length ? items[0].key : '';
};
let generatedSwapPlan = [];

let excludeMList = [];

let excludeNList = [];

let activeSwapTypeFilter = 'all';

let activeSwapDeptFilter = (window.defaultDeptId ? window.defaultDeptId() : 'AM');

let draggedSwapUser = null;

let currentSwapPair = null;

window.openAutoSwapModal = async function() {
  if (typeof window.swapRenderPairButtons === 'function') window.swapRenderPairButtons();
  if (typeof window.swapRenderDeptButtons === 'function') window.swapRenderDeptButtons();
  const adminPanel = document.getElementById('adminSwapControls');
  const previewPanel = document.getElementById('swapPlanPreview');
  const managerToolbar = document.getElementById('managerSwapToolbar');
  if (typeof GLOBAL_USER_LIST === 'undefined' || GLOBAL_USER_LIST.length === 0) {
    fetchUsers();
  }
  await fetchPublicSwapSchedule();
  if (!document.getElementById('swapPage') && !document.getElementById('tagsExcludeM')) return;
  const isGlobalAdmin = canPerm('swap_manage');
  const canManageSwap = isGlobalAdmin || typeof window.hasUserPerm === 'function' && window.hasUserPerm('swap_manage');
  if (canManageSwap) {
    if (managerToolbar) managerToolbar.style.display = 'flex';
    if (previewPanel) previewPanel.style.display = 'none';
    if (typeof clearExcludeStaff === 'function') clearExcludeStaff();
    const now = new Date;
    now.setMonth(now.getMonth() + 1);
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    if (document.getElementById('swapStartDate')) document.getElementById('swapStartDate').value = `${y}-${m}-01`;
    if (document.getElementById('swapEndDate')) document.getElementById('swapEndDate').value = `${y}-${m}-06`;
    updateSwapMonthLabel();
    if (typeof checkSwapBackup === 'function') window.checkSwapBackup();
  } else {
    if (adminPanel) adminPanel.style.display = 'none';
    if (managerToolbar) managerToolbar.style.display = 'none';
    if (previewPanel) previewPanel.style.display = 'none';
  }
  if (typeof window.swapSyncUI === 'function') window.swapSyncUI();
};

window.updateSwapMonthLabel = function() {
  const sd = document.getElementById('swapStartDate');
  if (!sd) return;
  const startDateVal = sd.value;
  if (startDateVal) {
    const d = new Date(startDateVal);
    const monthStr = d.toLocaleDateString('th-TH', {
      month: 'long',
      year: 'numeric'
    });
    const label = document.getElementById('swapTargetMonthLabel');
    if (label) label.innerText = `อิงวันหยุดเดือน ${monthStr}`;
  }
};

window.clearExcludeStaff = function() {
  excludeMList = [];
  excludeNList = [];
  renderExcludeTags('from');
  renderExcludeTags('to');
  const _pp = document.getElementById('swapPlanPreview');
  if (_pp) _pp.style.display = 'none';
  const _pr = window.swapCurrentPair();
  const isBidi = _pr.bidirectional !== false;
  const excludeNBlock = document.getElementById('excludeNBlock');
  if (excludeNBlock) excludeNBlock.style.display = isBidi ? '' : 'none';
  const excludeMLabel = document.getElementById('excludeMLabel');
  if (excludeMLabel) excludeMLabel.innerHTML = `<span class="material-icons text-sm">${window.shiftIcon ? window.shiftIcon(_pr.from) : 'schedule'}</span> อยู่${_pr.fromLabel}ต่อ (ไม่ไป${_pr.toLabel})`;
  const excludeNLabel = document.getElementById('excludeNLabel');
  if (excludeNLabel) excludeNLabel.innerHTML = `<span class="material-icons text-sm">${window.shiftIcon ? window.shiftIcon(_pr.to) : 'schedule'}</span> อยู่${_pr.toLabel}ต่อ (ไม่ไป${_pr.fromLabel})`;
};

window.searchExcludeStaff = function(shiftType) {
  const side = shiftType === 'from' || shiftType === 'กะเช้า' ? 'from' : 'to';
  const shiftId = window.swapCurrentPair()[side];
  const inputId = side === 'from' ? 'searchExcludeM' : 'searchExcludeN';
  const dropId = side === 'from' ? 'dropdownExcludeM' : 'dropdownExcludeN';
  const searchText = document.getElementById(inputId).value.toLowerCase();
  const dropdown = document.getElementById(dropId);
  const targetDept = document.getElementById('swapDeptSelect').value;
  if (!searchText) {
    dropdown.classList.add('hidden');
    return;
  }
  const availableUsers = GLOBAL_USER_LIST.filter((u => {
    const uDept = window.normDept(u.department);
    if (u.allowed_shift !== shiftId) return false;
    if (targetDept !== 'ALL' && uDept !== targetDept) return false;
    if (!u.username.toLowerCase().includes(searchText)) return false;
    if (side === 'from' && excludeMList.find((e => e.id === u.id))) return false;
    if (side === 'to' && excludeNList.find((e => e.id === u.id))) return false;
    return true;
  }));
  if (availableUsers.length > 0) {
    dropdown.innerHTML = availableUsers.map((u => window.renderTemplate('tpl-swap-exclude-dropdown-item', {
      id: u.id,
      shiftType: side,
      username: u.username,
      dept: window.normDept(u.department)
    }))).join('');
  } else {
    dropdown.innerHTML = `<div class="px-3 py-2 text-gray-400 text-xs text-center">ไม่พบรายชื่อ หรือถูกเลือกไปแล้ว</div>`;
  }
  dropdown.classList.remove('hidden');
};

window.addExcludeStaff = function(userId, shiftType) {
  const user = GLOBAL_USER_LIST.find((u => u.id === userId));
  if (!user) return;
  if (shiftType === 'from' || shiftType === 'กะเช้า') {
    excludeMList.push(user);
    document.getElementById('searchExcludeM').value = '';
    document.getElementById('dropdownExcludeM').classList.add('hidden');
  } else {
    excludeNList.push(user);
    document.getElementById('searchExcludeN').value = '';
    document.getElementById('dropdownExcludeN').classList.add('hidden');
  }
  document.getElementById('swapPlanPreview').style.display = 'none';
  renderExcludeTags(shiftType);
};

window.removeExcludeStaff = function(userId, shiftType) {
  if (shiftType === 'from' || shiftType === 'กะเช้า') excludeMList = excludeMList.filter((u => u.id !== userId)); else excludeNList = excludeNList.filter((u => u.id !== userId));
  const _pp = document.getElementById('swapPlanPreview');
  if (_pp) _pp.style.display = 'none';
  renderExcludeTags(shiftType);
};

window.renderExcludeTags = function(shiftType) {
  const side = shiftType === 'from' || shiftType === 'กะเช้า' ? 'from' : 'to';
  shiftType = side;
  const containerId = side === 'from' ? 'tagsExcludeM' : 'tagsExcludeN';
  const container = document.getElementById(containerId);
  const list = side === 'from' ? excludeMList : excludeNList;
  const colorClass = side === 'from' ? 'bg-orange-100 text-orange-800 border-orange-200' : 'bg-purple-100 text-purple-800 border-purple-200';
  if (!container) return;
  if (list.length === 0) {
    container.innerHTML = `<span class="text-gray-400 text-[10px] italic w-full text-center py-2">ยังไม่มีรายชื่อ</span>`;
    return;
  }
  container.innerHTML = list.map((u => window.renderTemplate('tpl-swap-exclude-tag', {
    colorClass: colorClass,
    username: u.username,
    id: u.id,
    shiftType: shiftType
  }))).join('');
};

document.addEventListener('click', (function(event) {
  const mInput = document.getElementById('searchExcludeM');
  const nInput = document.getElementById('searchExcludeN');
  const mDrop = document.getElementById('dropdownExcludeM');
  const nDrop = document.getElementById('dropdownExcludeN');
  if (mInput && mDrop && !mInput.contains(event.target) && !mDrop.contains(event.target)) mDrop.classList.add('hidden');
  if (nInput && nDrop && !nInput.contains(event.target) && !nDrop.contains(event.target)) nDrop.classList.add('hidden');
}));

function swapTaskDateTH(ts) {
  if (!ts) return '';
  let s = String(ts).trim().replace(' ', 'T');
  if (!/([zZ]|[+-]\d\d(:?\d\d)?)$/.test(s)) s += 'Z';
  const d = new Date(s);
  if (isNaN(d)) return String(ts).slice(0, 10);
  return new Date(d.getTime() + 7 * 36e5).toISOString().slice(0, 10);
}

async function swapDeleteLeavesBatch(rows, onlyXX) {
  const byDate = {};
  (rows || []).forEach((r => {
    if (r && r.user_id != null && r.leave_date) (byDate[r.leave_date] = byDate[r.leave_date] || new Set).add(r.user_id);
  }));
  const jobs = [];
  Object.entries(byDate).forEach((([d, set]) => {
    const ids = [ ...set ];
    for (let i = 0; i < ids.length; i += 150) {
      let q = appDB.from('leave_requests').delete().eq('leave_date', d).in('user_id', ids.slice(i, i + 150));
      if (onlyXX) q = q.eq('reason', 'XX');
      jobs.push(q);
    }
  }));
  for (let i = 0; i < jobs.length; i += 6) {
    const res = await Promise.all(jobs.slice(i, i + 6));
    const bad = res.find((r => r && r.error));
    if (bad) throw bad.error;
  }
}

async function swapDeleteTasksBatch(ids) {
  const jobs = [];
  for (let i = 0; i < (ids || []).length; i += 200) jobs.push(appDB.from('scheduled_tasks').delete().in('id', ids.slice(i, i + 200)));
  const res = await Promise.all(jobs);
  const bad = res.find((r => r && r.error));
  if (bad) throw bad.error;
}

function getSafeDateStr(baseDateStr, offsetDays) {
  const d = new Date(baseDateStr + 'T12:00:00');
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().split('T')[0];
}

window._swDateGuard = async function(dateStr, willSwap) {
  const today = getTodayStrLocal();
  if (!dateStr || dateStr > today) return true;
  const disp = new Date(`${dateStr}T12:00:00`).toLocaleDateString('th-TH', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });
  if (dateStr < today) {
    if (willSwap) {
      await Swal.fire({
        icon: 'error',
        title: 'วันที่นี้ผ่านมาแล้ว',
        html: `<div style="text-align:left;font-size:14px;line-height:1.7">คุณเลือกวันที่ <b>${disp}</b> ซึ่งผ่านมาแล้ว<br>ถ้าบันทึก ระบบจะสลับกะพนักงาน<b>ทันที</b><br><br>กรุณาตรวจ<b>เดือน</b>ที่เลือกอีกครั้ง แล้วเลือกวันที่ตั้งแต่วันนี้เป็นต้นไป</div>`,
        confirmButtonText: 'กลับไปแก้วันที่'
      });
      return false;
    }
    const r = await Swal.fire({
      icon: 'warning',
      title: 'วันที่นี้ผ่านมาแล้ว',
      text: `คุณเลือกวันที่ ${disp} ซึ่งผ่านมาแล้ว ตรวจเดือนที่เลือกอีกครั้ง ต้องการใช้วันที่นี้จริงหรือไม่`,
      showCancelButton: true,
      confirmButtonText: 'ใช้วันที่นี้',
      cancelButtonText: 'กลับไปแก้',
      confirmButtonColor: '#f59e0b'
    });
    return !!r.isConfirmed;
  }
  if (willSwap) {
    const r = await Swal.fire({
      icon: 'warning',
      title: 'วันที่สลับคือวันนี้',
      text: `คุณเลือกวันที่ ${disp} (วันนี้) ระบบอาจสลับกะพนักงานทันทีหลังบันทึก ยืนยันหรือไม่`,
      showCancelButton: true,
      confirmButtonText: 'ยืนยัน',
      cancelButtonText: 'กลับไปแก้',
      confirmButtonColor: '#f59e0b'
    });
    return !!r.isConfirmed;
  }
  return true;
};

function getTodayStrLocal() {
  const d = new Date;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const SWAP_LEAVE_OFFSETS = {
  NtoM: [ -2, -1, 0, 1 ],
  MtoN: [ -1, 0 ]
};

function getSwapBlockDates(targetDateStr, direction) {
  const offsets = SWAP_LEAVE_OFFSETS[direction] || SWAP_LEAVE_OFFSETS.NtoM;
  return offsets.map((o => o === 0 ? targetDateStr : getSafeDateStr(targetDateStr, o)));
}

function hasSwapLeaveConflict(targetDateStr, direction, leaveLookup) {
  const dates = getSwapBlockDates(targetDateStr, direction);
  const check = typeof leaveLookup === 'function' ? leaveLookup : d => !!(leaveLookup && leaveLookup.has && leaveLookup.has(d));
  return dates.some(check);
}

// ฝั่งรายการ (MtoN = from→to, NtoM = to→from) → กติกาวันหยุดจริงตามกะปลายทางของฝั่งนั้น
window._swListDir = function(listKey) {
  const pr = currentSwapPair || window.swapCurrentPair();
  const toShift = listKey === 'MtoN' ? pr.to : pr.from;
  return window._swIsNight(toShift) ? 'MtoN' : 'NtoM';
};

function getSwapConflictMsg(direction) {
  return direction === 'MtoN' ? 'พนักงานมีวันหยุดชนกับวันสลับกะ หรือวันก่อนหน้า (เข้ากะดึก: หยุดวันถัดไปได้ แต่หยุดวันก่อนหน้าไม่ได้)' : 'พนักงานมีวันหยุดชนหรือติดกับวันพักสลับกะ (2 วันก่อนหน้า ถึงวันถัดไปของวันเข้ากะใหม่)';
}

window.generateSwapPlan = async function() {
  try {
    const startDateVal = document.getElementById('swapStartDate').value;
    const endDateVal = document.getElementById('swapEndDate').value;
    if (startDateVal && !(await window._swDateGuard(startDateVal, true))) return;
    const targetDept = document.getElementById('swapDeptSelect').value;
    const shiftPair = document.getElementById('swapShiftPair')?.value || 'M_N';
    const SHIFT_MAP = window.swapPairMap();
    const pair = SHIFT_MAP[shiftPair] || window.swapCurrentPair();
    currentSwapPair = pair;
    if (!startDateVal || !endDateVal) return Swal.fire('แจ้งเตือน', 'กรุณาระบุวันที่เริ่มต้นและสิ้นสุด', 'warning');
    const startDateObj = new Date(startDateVal);
    const endDateObj = new Date(endDateVal);
    if (startDateObj > endDateObj) return Swal.fire('แจ้งเตือน', 'วันที่เริ่มต้น ต้องมาก่อนวันที่สิ้นสุด', 'warning');
    const diffTime = Math.abs(endDateObj - startDateObj);
    const daysToDistribute = Math.ceil(diffTime / (1e3 * 60 * 60 * 24)) + 1;
    if (daysToDistribute > 31) return Swal.fire('แจ้งเตือน', 'ช่วงเวลาห่างกันเกินไป (ไม่ควรเกิน 1 เดือน)', 'warning');
    const targetMonthStr = startDateObj.toLocaleDateString('th-TH', {
      month: 'long',
      year: 'numeric'
    });
    Swal.fire({
      title: 'กำลังคำนวณแผน...',
      text: `ระบบกำลังดึงข้อมูลวันหยุดของเดือน "${targetMonthStr}" มาคำนวณ`,
      didOpen: () => Swal.showLoading()
    });
    if (typeof window.getUsersCached === 'function') {
      const users = await window.getUsersCached();
      if (users && users.length > 0) window.GLOBAL_USER_LIST = users;
    } else {
      await fetchUsers();
    }
    let userLeaves = {};
    {
      const bufferStart = getSafeDateStr(startDateVal, -7);
      const bufferEnd = getSafeDateStr(endDateVal, 7);
      const {data: leaveData, error: leaveErr} = await window.selectAllRows((() => appDB.from('leave_requests').select('user_id, leave_date').gte('leave_date', bufferStart).lte('leave_date', bufferEnd).order('id', {
        ascending: true
      })));
      if (leaveErr) return Swal.fire('โหลดวันหยุดไม่สำเร็จ', 'ระบบต้องใช้ข้อมูลวันหยุดเพื่อไม่ให้สลับกะติดวันหยุด กรุณาลองใหม่ (' + leaveErr.message + ')', 'error');
      (leaveData || []).forEach((l => {
        const d = String(l.leave_date || '').split('T')[0];
        if (!userLeaves[l.user_id]) userLeaves[l.user_id] = new Set;
        userLeaves[l.user_id].add(d);
      }));
    }
    const hasLeave = (userId, dateStr) => userLeaves[userId] && userLeaves[userId].has(dateStr);
    const normName = n => String(n || '').trim().toLowerCase();
    const alreadyIds = new Set;
    const alreadyNames = new Set;
    try {
      // นับเฉพาะคิวที่ยังมีผล: ตั้งแต่ 2 วันก่อนวันเริ่มแผนเป็นต้นไป (คิวเก่าที่ค้างเลยวันไปนานแล้วไม่ควรล็อกคนไว้)
      const _since = getSafeDateStr(startDateVal, -2);
      const {data: existingTasks, error: existErr} = await window.selectAllRows((() => appDB.from('scheduled_tasks').select('payload, scheduled_for, status').eq('task_type', 'individual_shift_update').in('status', [ 'pending', 'info_only' ]).gte('scheduled_for', `${_since}T00:00:00+07:00`).order('id', {
        ascending: true
      })));
      if (existErr) throw existErr;
      (existingTasks || []).forEach((t => {
        let p = {};
        try {
          p = typeof t.payload === 'string' ? JSON.parse(t.payload) : t.payload || {};
        } catch (e) {}
        if (p.user_id != null) alreadyIds.add(String(p.user_id));
        if (p.user_name) alreadyNames.add(normName(p.user_name));
      }));
    } catch (e) {
      console.warn('[generateSwapPlan] โหลดตารางสลับกะเดิมไม่ได้:', e);
    }
    const isAlreadyScheduled = u => alreadyIds.has(String(u.id)) || alreadyNames.has(normName(u.username));
    const skippedExisting = [];
    let mStaff = GLOBAL_USER_LIST.filter((u => {
      const uDept = window.normDept(u.department);
      if (u.allowed_shift !== pair.from) return false;
      if (targetDept === 'TRAINER') {
        if (!window.deptIsTrainer(uDept)) return false;
      } else if (targetDept !== 'ALL') {
        if (uDept !== targetDept) return false;
      }
      if (excludeMList.some((e => e.id === u.id))) return false;
      if (isAlreadyScheduled(u)) {
        skippedExisting.push(u.username);
        return false;
      }
      return true;
    }));
    let nStaff = pair.bidirectional ? GLOBAL_USER_LIST.filter((u => {
      const uDept = window.normDept(u.department);
      if (u.allowed_shift !== pair.to) return false;
      if (targetDept === 'TRAINER') {
        if (!window.deptIsTrainer(uDept)) return false;
      } else if (targetDept !== 'ALL') {
        if (uDept !== targetDept) return false;
      }
      if (excludeNList.some((e => e.id === u.id))) return false;
      if (isAlreadyScheduled(u)) {
        skippedExisting.push(u.username);
        return false;
      }
      return true;
    })) : [];
    const skippedNote = skippedExisting.length > 0 ? `<p class="mt-3 text-xs text-gray-500">ข้าม ${skippedExisting.length} คนที่มีในตารางสลับกะแล้ว: ${skippedExisting.map((n => window.escapeHtml(n))).join(', ')}</p>` : '';
    if (mStaff.length === 0 && nStaff.length === 0) return Swal.fire({
      icon: 'info',
      title: 'ไม่มีพนักงานเหลือให้จัด',
      html: `<div class="text-left text-sm">พนักงานในแผนกนี้ถูกจัดไว้ในตารางสลับกะครบแล้ว หรือถูกล็อกไว้ทั้งหมด${skippedNote}</div>`
    });
    mStaff.sort((() => Math.random() - .5));
    nStaff.sort((() => Math.random() - .5));
    let mBuckets = Array.from({
      length: daysToDistribute
    }, (() => []));
    let nBuckets = Array.from({
      length: daysToDistribute
    }, (() => []));
    let failedMStaff = [];
    let failedNStaff = [];
    const prevDay = {};
    try {
      const histFrom = getSafeDateStr(startDateVal, -45);
      const {data: hist, error: histErr} = await window.selectAllRows((() => appDB.from('scheduled_tasks').select('payload, scheduled_for, status').eq('task_type', 'individual_shift_update').gte('scheduled_for', `${histFrom}T00:00:00+07:00`).lt('scheduled_for', `${startDateVal}T00:00:00+07:00`).order('scheduled_for', {
        ascending: true
      }).order('id', {
        ascending: true
      })));
      if (histErr) throw histErr;
      (hist || []).forEach((t => {
        if (t.status === 'info_only') return;
        let pl = {};
        try {
          pl = typeof t.payload === 'string' ? JSON.parse(t.payload) : t.payload || {};
        } catch (e) {}
        if (pl.user_id == null || !t.scheduled_for || pl.target_shift === 'คงเดิม') return;
        const thDate = new Date(new Date(t.scheduled_for).getTime() + 7 * 36e5).toISOString().slice(0, 10);
        const swapDay = pl.target_shift === pair.to || window._swIsNight(pl.target_shift) ? thDate : getSafeDateStr(thDate, -1);
        prevDay[String(pl.user_id)] = Number(swapDay.slice(8, 10));
      }));
    } catch (e) {
      console.warn('[generateSwapPlan] โหลดประวัติสลับกะเดือนก่อนไม่ได้:', e);
    }
    const dayIndexOf = dom => {
      let last = -1;
      for (let i = 0; i < daysToDistribute; i++) {
        const d = Number(getSafeDateStr(startDateVal, i).slice(8, 10));
        if (d === dom) return i;
        if (d < dom) last = i;
      }
      return last;
    };
    const keptSameDay = [], movedNear = [];
    const placeStaff = (list, dir, buckets, failed) => {
      const withPref = list.filter((u => prevDay[String(u.id)] != null));
      const noPref = list.filter((u => prevDay[String(u.id)] == null));
      const okOn = (u, i) => i >= 0 && i < daysToDistribute && !hasSwapLeaveConflict(getSafeDateStr(startDateVal, i), dir, (d => hasLeave(u.id, d)));
      const leastLoaded = idxs => idxs.reduce(((best, i) => best === -1 || buckets[i].length < buckets[best].length ? i : best), -1);
      withPref.forEach((u => {
        const p = dayIndexOf(prevDay[String(u.id)]);
        if (p >= 0 && okOn(u, p)) {
          buckets[p].push(u);
          keptSameDay.push(u.username);
          return;
        }
        const near = p >= 0 ? [ p - 1, p + 1, p - 2, p + 2 ].filter((i => okOn(u, i))) : [];
        const n1 = near.filter((i => Math.abs(i - p) === 1));
        const pick = leastLoaded(n1.length ? n1 : near);
        if (pick !== -1) {
          buckets[pick].push(u);
          movedNear.push(`${u.username} (${pick > p ? '+' : ''}${pick - p} วัน)`);
          return;
        }
        noPref.push(u);
      }));
      noPref.forEach((u => {
        const valid = [];
        for (let i = 0; i < daysToDistribute; i++) if (okOn(u, i)) valid.push(i);
        const pick = leastLoaded(valid);
        if (pick !== -1) buckets[pick].push(u); else failed.push(u);
      }));
    };
    // กติกาวันหยุด XX ขึ้นกับ "กะปลายทาง" ของแต่ละฝั่ง: ไปกะข้ามคืน = XX วันสลับ (MtoN) · ไปกะกลางวัน = พัก 1 วันแล้วเริ่มวันถัดไป (NtoM)
    const _mDir = window._swIsNight(pair.to) ? 'MtoN' : 'NtoM';
    const _nDir = window._swIsNight(pair.from) ? 'MtoN' : 'NtoM';
    placeStaff(mStaff, _mDir, mBuckets, failedMStaff);
    placeStaff(nStaff, _nDir, nBuckets, failedNStaff);
    window._swapPlanNote = {
      kept: keptSameDay,
      moved: movedNear,
      hasHistory: Object.keys(prevDay).length > 0
    };
    if (failedMStaff.length > 0 || failedNStaff.length > 0) {
      const allFailed = [ ...failedMStaff, ...failedNStaff ];
      const nameList = allFailed.map((u => u.username)).join(', ');
      Swal.fire({
        icon: 'warning',
        title: `⚠️ พบ ${allFailed.length} คน ที่ชนวันหยุด`,
        html: `<div class="text-left text-sm"><p class="mb-2">พนักงานต่อไปนี้คิวสลับชนกับวันหยุดพอดี ระบบยังคงจัดให้สลับกะตามปกติ</p><p class="font-bold text-orange-600">${nameList}</p><p class="mt-2 text-xs text-gray-500">ถ้าต้องการให้ใครอยู่กะเดิม ให้เลือกเองที่ช่อง "ล็อกพนักงาน" แล้วคำนวณใหม่</p>${skippedNote}</div>`,
        confirmButtonText: 'รับทราบ'
      });
    } else if (skippedExisting.length > 0) {
      Swal.fire({
        icon: 'info',
        title: `ข้าม ${skippedExisting.length} คนที่จัดไว้แล้ว`,
        html: `<div class="text-left text-sm">คนเหล่านี้มีรายการในตารางสลับกะอยู่แล้ว ระบบจึงไม่นำมาจัดซ้ำ${skippedNote}</div>`,
        confirmButtonText: 'รับทราบ'
      });
    } else {
      Swal.close();
    }
    window.globalUserLeaves = userLeaves;
    generatedSwapPlan = [];
    for (let i = 0; i < daysToDistribute; i++) {
      const dateStr = getSafeDateStr(startDateVal, i);
      const displayDate = new Date(dateStr).toLocaleDateString('th-TH', {
        day: 'numeric',
        month: 'short',
        year: 'numeric'
      });
      const prevDateStr = getSafeDateStr(dateStr, -1);
      const prevDateDisplay = new Date(prevDateStr).toLocaleDateString('th-TH', {
        day: 'numeric',
        month: 'short'
      });
      const nextDateStr = getSafeDateStr(dateStr, 1);
      const nextDateDisplay = new Date(nextDateStr).toLocaleDateString('th-TH', {
        day: 'numeric',
        month: 'short'
      });
      const restDateStr = dateStr;
      const startMornStr = getSafeDateStr(dateStr, 1);
      const lastNightStr = getSafeDateStr(dateStr, -1);
      const restDateDisplay = new Date(restDateStr).toLocaleDateString('th-TH', {
        day: 'numeric',
        month: 'short'
      });
      const startMornDisplay = new Date(startMornStr).toLocaleDateString('th-TH', {
        day: 'numeric',
        month: 'short'
      });
      const lastNightDisplay = new Date(lastNightStr).toLocaleDateString('th-TH', {
        day: 'numeric',
        month: 'short'
      });
      const mList = mBuckets[i] || [];
      const nList = nBuckets[i] || [];
      if (mList.length === 0 && nList.length === 0) continue;
      // คำอธิบายใช้ชื่อกะจริงของคู่ที่เลือก (ไม่ใช่ เช้า/ดึก ตายตัว)
      const S = window._swShort;
      const descOf = (fromId, toId) => window._swIsNight(toId)
        ? `ทำ${S(fromId)}วันสุดท้าย: ${prevDateDisplay} → เริ่มเข้า${S(toId)}วันแรก: ${displayDate}`
        : `ทำ${S(fromId)}${window._swIsNight(fromId) ? 'คืน' : 'วัน'}สุดท้าย: ${lastNightDisplay} → หยุดพัก 1 วัน (${restDateDisplay}) → เริ่มเข้า${S(toId)}: ${startMornDisplay}`;
      generatedSwapPlan.push({
        dayNumber: i + 1,
        targetDate: dateStr,
        targetNextDate: nextDateStr,
        targetMornDate: startMornStr,
        morningToNight: mList,
        nightToMorning: nList,
        descMtoN: descOf(pair.from, pair.to),
        descNtoM: descOf(pair.to, pair.from)
      });
    }
    window.renderSwapPlanPreviewUI();
    document.getElementById('swapPlanPreview').style.display = 'block';
    setTimeout((() => {
      document.getElementById('autoSwapModalBody').scrollTop = document.getElementById('autoSwapModalBody').scrollHeight;
    }), 100);
  } catch (error) {
    Swal.fire('Error โค้ดมีปัญหา!', error.message, 'error');
  }
};

window.renderSwapPlanPreviewUI = function() {
  const container = document.getElementById('planDaysContainer');
  if (!container) return;
  let html = generatedSwapPlan.map(((plan, i) => {
    const displayDate = new Date(plan.targetDate).toLocaleDateString('th-TH', {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
    const prevDateDisplay = new Date(getSafeDateStr(plan.targetDate, -1)).toLocaleDateString('th-TH', {
      day: 'numeric',
      month: 'short'
    });
    const nextDateDisplay = new Date(plan.targetNextDate).toLocaleDateString('th-TH', {
      day: 'numeric',
      month: 'short'
    });
    const mNames = plan.morningToNight.map((u => window.renderTemplate('tpl-swap-plan-user', {
      id: u.id,
      dayIndex: i,
      direction: 'MtoN',
      colorClass: 'bg-orange-100 text-orange-800 border-orange-200 hover:bg-orange-200',
      username: u.username
    }))).join('');
    const nNames = plan.nightToMorning.map((u => window.renderTemplate('tpl-swap-plan-user', {
      id: u.id,
      dayIndex: i,
      direction: 'NtoM',
      colorClass: 'bg-purple-100 text-purple-800 border-purple-200 hover:bg-purple-200',
      username: u.username
    }))).join('');
    return window.renderTemplate('tpl-swap-plan-day', {
      dayNumber: plan.dayNumber,
      displayDate: displayDate,
      index: i,
      mCount: plan.morningToNight.length,
      prevDateDisplay: prevDateDisplay,
      mNamesHtml: mNames || '<span class="text-gray-400 text-xs pointer-events-none mt-1">ลากมาวางที่นี่...</span>',
      nCount: plan.nightToMorning.length,
      nextDateDisplay: nextDateDisplay,
      nNamesHtml: nNames || '<span class="text-gray-400 text-xs pointer-events-none mt-1">ลากมาวางที่นี่...</span>'
    });
  })).join('');
  const note = window._swapPlanNote;
  let banner = '';
  if (note && note.hasHistory) {
    const esc = window.escapeHtml || (x => x);
    banner = `<div style="grid-column:1/-1;margin-bottom:10px;padding:10px 14px;border-radius:12px;background:rgba(16,185,129,.08);border:1px solid rgba(16,185,129,.3);font-size:12.5px;font-weight:700;color:var(--k-tx2)">
      <div><b style="color:var(--k-green-tx)">ใช้วันที่เดียวกับเดือนที่แล้ว ${note.kept.length} คน</b>${note.moved.length ? ` · <b style="color:var(--k-amber-tx)">เลื่อน 1–2 วันเพราะติดวันหยุด ${note.moved.length} คน</b>` : ''}</div>
      ${note.moved.length ? `<div style="margin-top:4px;font-size:11.5px;color:var(--k-mute)">${note.moved.map(esc).join(', ')}</div>` : ''}
    </div>`;
  }
  container.innerHTML = banner + html;
};

window.confirmAndSaveSwapPlan = async function() {
  if (!generatedSwapPlan || generatedSwapPlan.length === 0) return;
  Swal.fire({
    title: 'ยืนยันสร้างตารางสลับกะ?',
    text: 'ระบบจะตั้งเวลาสลับกะ และลงวันหยุด XX ให้กลุ่มที่สลับกะอัตโนมัติ',
    icon: 'question',
    showCancelButton: true,
    confirmButtonColor: '#059669',
    confirmButtonText: 'บันทึกเลย',
    cancelButtonText: 'ยกเลิก'
  }).then((async result => {
    if (result.isConfirmed) {
      Swal.fire({
        title: 'กำลังบันทึกข้อมูล...',
        didOpen: () => Swal.showLoading()
      });
      try {
        let tasksToInsert = [];
        let leaveRequestsToInsert = [];
        const startDateStr = document.getElementById('swapStartDate').value;
        const _p = currentSwapPair || window.swapCurrentPair();
        // ไปกะข้ามคืน: เปลี่ยนกะ 05:00 ของวันสลับ + XX วันสลับ · ไปกะกลางวัน: XX วันสลับ (วันพัก) + เปลี่ยนกะ 05:00 วันถัดไป
        const pushEntry = (user, dayPlan, toShift, fromShift, desc) => {
          const nightTarget = window._swIsNight(toShift);
          const taskDate = nightTarget ? dayPlan.targetDate : (dayPlan.targetMornDate || dayPlan.targetNextDate);
          tasksToInsert.push({
            task_type: 'individual_shift_update',
            payload: { user_id: user.id, user_name: user.username, target_shift: toShift, from_shift: fromShift, display_desc: desc },
            scheduled_for: new Date(`${taskDate}T05:00:00+07:00`).toISOString(),
            status: 'pending'
          });
          leaveRequestsToInsert.push({ user_id: user.id, user_name: user.username, leave_date: dayPlan.targetDate, reason: 'XX', status: 'approved' });
        };
        generatedSwapPlan.forEach((dayPlan => {
          dayPlan.morningToNight.forEach((user => pushEntry(user, dayPlan, _p.to, _p.from, dayPlan.descMtoN)));
          dayPlan.nightToMorning.forEach((user => pushEntry(user, dayPlan, _p.from, _p.to, dayPlan.descNtoM)));
        }));
        excludeMList.forEach((user => {
          tasksToInsert.push({
            task_type: 'individual_shift_update',
            payload: {
              user_id: user.id,
              user_name: user.username,
              target_shift: 'คงเดิม',
              original_shift: _p.from,
              display_desc: `อยู่${_p.fromLabel}ตามเดิม`
            },
            scheduled_for: `${startDateStr}T00:00:00`,
            status: 'info_only'
          });
        }));
        excludeNList.forEach((user => {
          tasksToInsert.push({
            task_type: 'individual_shift_update',
            payload: {
              user_id: user.id,
              user_name: user.username,
              target_shift: 'คงเดิม',
              original_shift: _p.to,
              display_desc: `อยู่${_p.toLabel}ตามเดิม`
            },
            scheduled_for: `${startDateStr}T00:00:00`,
            status: 'info_only'
          });
        }));
        if (leaveRequestsToInsert.length > 0) {
          const byDate = {};
          leaveRequestsToInsert.forEach((r => (byDate[r.leave_date] = byDate[r.leave_date] || new Set).add(r.user_id)));
          const clash = [];
          for (const [d, set] of Object.entries(byDate)) {
            const {data: ex, error: exErr} = await appDB.from('leave_requests').select('user_name, leave_date, reason').eq('leave_date', d).in('user_id', [ ...set ]).neq('reason', 'XX');
            if (exErr) throw exErr;
            (ex || []).forEach((r => clash.push(`${r.user_name} (${r.leave_date} · ${r.reason || 'X'})`)));
          }
          if (clash.length) {
            return Swal.fire({
              icon: 'warning',
              title: 'มีคนลงวันหยุดชนกับวัน XX',
              html: `ระหว่างที่สร้างแผน มีคนลงวันหยุดในวันที่ต้องลง XX:<br><div style="text-align:left;font-size:13px;margin-top:8px;max-height:180px;overflow:auto">${clash.map((c => '• ' + window.escapeHtml(c))).join('<br>')}</div><br><span style="font-size:12px;opacity:.8">ยังไม่ได้บันทึกอะไร — กดสร้างแผนใหม่อีกครั้ง ระบบจะจัดเลี่ยงวันเหล่านี้ให้</span>`
            });
          }
        }
        let insertedTaskIds = [];
        if (tasksToInsert.length > 0) {
          const {data: insTasks, error: error} = await appDB.from('scheduled_tasks').insert(tasksToInsert).select('id');
          if (error) throw error;
          insertedTaskIds = (insTasks || []).map((t => t.id));
        }
        if (leaveRequestsToInsert.length > 0) {
          try {
            await swapDeleteLeavesBatch(leaveRequestsToInsert, true);
            const {error: leaveError} = await appDB.from('leave_requests').insert(leaveRequestsToInsert);
            if (leaveError) throw leaveError;
          } catch (leaveErr) {
            if (insertedTaskIds.length) {
              try {
                await swapDeleteTasksBatch(insertedTaskIds);
              } catch (e2) {
                throw new Error(`${leaveErr.message || leaveErr} · และย้อนรายการตั้งเวลาสลับกะไม่สำเร็จ กรุณาตรวจในแท็บรายการก่อนสร้างใหม่`);
              }
            }
            throw new Error(`${leaveErr.message || leaveErr} · ระบบย้อนรายการตั้งเวลาให้แล้ว ยังไม่มีอะไรถูกบันทึก`);
          }
        }
        if (typeof logAction === 'function') await logAction('Auto Swap Plan', `สร้างแผนสลับกะ และลง XX อัตโนมัติ`);
        Swal.fire({
          icon: 'success',
          title: 'บันทึกสำเร็จ',
          text: 'พนักงานสามารถเช็คตารางของตัวเองได้แล้ว',
          timer: 2500
        });
        document.getElementById('swapPlanPreview').style.display = 'none';
        clearExcludeStaff();
        fetchPublicSwapSchedule();
        if (typeof swapSetMainTab === 'function') swapSetMainTab('list');
        if (typeof fetchLeaveData === 'function') fetchLeaveData();
      } catch (err) {
        Swal.fire('Error', 'เกิดข้อผิดพลาดในการบันทึก: ' + err.message, 'error');
        console.error(err);
      }
    }
  }));
};
