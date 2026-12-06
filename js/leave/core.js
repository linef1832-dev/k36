let currentCalendarDate = new Date;

let currentViewDept = '';

window.activeLeaveType = 'X';

let deptSettings = {
  AM: {
    limit: 4,
    startM: '',
    endM: '',
    startA: '',
    endA: '',
    startN: '',
    endN: '',
    isOpen: false,
    quotaM: 0,
    quotaA: 0,
    quotaN: 0,
    viewMonth: '',
    startDay: '',
    endDay: ''
  },
  OD: {
    limit: 4,
    startM: '',
    endM: '',
    startA: '',
    endA: '',
    startN: '',
    endN: '',
    isOpen: false,
    quotaM: 0,
    quotaA: 0,
    quotaN: 0,
    viewMonth: '',
    startDay: '',
    endDay: ''
  },
  TRAINER: {
    limit: 4,
    startM: '',
    endM: '',
    startA: '',
    endA: '',
    startN: '',
    endN: '',
    isOpen: false,
    quotaM: 0,
    quotaA: 0,
    quotaN: 0,
    viewMonth: '',
    startDay: '',
    endDay: ''
  },
  AMQL: {
    limit: 4,
    startM: '',
    endM: '',
    startA: '',
    endA: '',
    startN: '',
    endN: '',
    isOpen: false,
    quotaM: 0,
    quotaA: 0,
    quotaN: 0,
    viewMonth: '',
    startDay: '',
    endDay: ''
  },
  ODQL: {
    limit: 4,
    startM: '',
    endM: '',
    startA: '',
    endA: '',
    startN: '',
    endN: '',
    isOpen: false,
    quotaM: 0,
    quotaA: 0,
    quotaN: 0,
    viewMonth: '',
    startDay: '',
    endDay: ''
  },
  SPECIAL: {
    limit: 4,
    startM: '',
    endM: '',
    startA: '',
    endA: '',
    startN: '',
    endN: '',
    isOpen: false,
    quotaM: 0,
    quotaA: 0,
    quotaN: 0,
    viewMonth: '',
    startDay: '',
    endDay: ''
  }
};

let allLeaveData = [];

let allSwapData = [];

let leaveSubscription = null;

let settingsSubscription = null;

window.setLeaveType = function(type) {
  window.activeLeaveType = type;
  document.querySelectorAll('.leave-type-btn').forEach((btn => {
    btn.classList.remove('ring-2', 'ring-offset-1', 'scale-105', 'opacity-100', 'ring-red-500', 'ring-yellow-400', 'ring-pink-500', 'ring-green-500', 'ring-blue-500', 'ring-amber-800', 'ring-yellow-700');
    btn.classList.add('opacity-50');
  }));
  const activeBtn = document.getElementById('ltBtn_' + type);
  if (activeBtn) {
    activeBtn.classList.remove('opacity-50');
    activeBtn.classList.add('ring-2', 'ring-offset-1', 'scale-105', 'opacity-100');
    if (type === 'X') activeBtn.classList.add('ring-red-500');
    if (type === 'XX') activeBtn.classList.add('ring-yellow-400');
    if (type === 'X4') activeBtn.classList.add('ring-pink-500');
    if (type === 'KL') activeBtn.classList.add('ring-green-500');
    if (type === 'TX') activeBtn.classList.add('ring-blue-500');
    if (type === 'PN') activeBtn.classList.add('ring-amber-800');
    if (type === 'KP') activeBtn.classList.add('ring-yellow-700');
  }
};

window.leaveDeptKey = d => window.deptPermKey(d);
window.leavePermIds = function(d) { return window.leavePermIdsOf(d); };
window.leaveDeptLabel = function(d) { return d === 'SPECIAL' ? 'พนักงานใหม่' : window.deptLabel(d); };
// แท็บวันหยุด = ทุกแผนกจากรายการแผนก (ตามลำดับที่ตั้ง) + กลุ่มพิเศษ
window.leaveAllDepts = function() { return [ ...window.getDeptIds(), 'SPECIAL' ]; };

window.leaveCanManage = function(d) {
  if (typeof canPerm === 'function' && canPerm('leave_manage')) return true;
  if (window.hasUserPerm('leave_manage')) return true;
  const ids = window.leavePermIds(d);
  if (d === 'SPECIAL' && window.hasUserPerm('leave_manage_am')) return true;
  return window.hasUserPerm(ids[1]);
};

window.leaveCanView = function(d) {
  if (typeof canPerm === 'function' && canPerm('leave_manage')) return true;
  if (d === 'SPECIAL') {
    const inGrp = (window.specialGroupUserIds || []).includes(String(currentUser && currentUser.id));
    const isTr = window.deptIsTrainer(currentUser && currentUser.department);
    return inGrp || isTr || window.hasUserPerm('leave_new') || window.leaveCanManage(d);
  }
  return window.hasUserPerm(window.leavePermIds(d)[0]) || window.leaveCanManage(d);
};

function _leaveEnsureDeptSettings(d) {
  if (!deptSettings[d]) deptSettings[d] = {
    limit: 4,
    startM: '',
    endM: '',
    startA: '',
    endA: '',
    startN: '',
    endN: '',
    isOpen: false,
    quotaM: 0,
    quotaA: 0,
    quotaN: 0,
    viewMonth: '',
    startDay: '',
    endDay: ''
  };
}

window.renderLeaveDeptTabs = function() {
  const box = document.getElementById('leaveDeptTabs');
  if (!box) return;
  const icon = d => d === 'SPECIAL' ? 'star' : window.deptIsTrainer(d) ? 'school' : window.deptMode(d) === 'od' ? 'groups' : 'business';
  const esc = window.escapeHtml || (x => x);
  box.innerHTML = window.leaveAllDepts().filter((d => window.leaveCanView(d))).map((d => `<button type="button" data-dept="${esc(d)}" onclick="switchDept(this.dataset.dept)" id="btn${esc(d)}" class="dept-segment-btn${d === currentViewDept ? ' active' : ''}"><span class="material-icons text-sm">${icon(d)}</span> ${esc(window.leaveDeptLabel(d))}</button>`)).join('');
};

window.switchDept = function(dept) {
  currentViewDept = dept;
  _leaveEnsureDeptSettings(dept);
  document.querySelectorAll('#leaveDeptTabs [data-dept]').forEach((btn => {
    const d = btn.dataset.dept;
    btn.classList.remove('active', 'text-rose-600', 'text-fuchsia-600', 'text-cyan-500', 'text-indigo-500', 'text-amber-500');
    if (d === dept) {
      btn.classList.add('active');
      btn.classList.add(d === 'SPECIAL' ? 'text-amber-500' : window.deptIsTrainer(d) ? 'text-indigo-500' : window.deptMode(d) === 'od' ? 'text-fuchsia-600' : 'text-rose-600');
    }
  }));
  const label = document.getElementById('currentDeptLabel');
  const targetLabel = document.getElementById('settingTargetLabel');
  const saveLabel = document.getElementById('saveBtnLabel');
  let displayDeptName = dept === 'SPECIAL' ? 'จัดกลุ่มเอง' : window.leaveDeptLabel(dept);
  if (label) label.innerText = displayDeptName;
  if (targetLabel) targetLabel.innerText = displayDeptName;
  if (saveLabel) saveLabel.innerText = displayDeptName;
  let colorClass = dept === 'SPECIAL' ? 'bg-amber-500' : window.deptIsTrainer(dept) ? 'bg-indigo-600' : window.deptMode(dept) === 'od' ? 'bg-fuchsia-600' : 'bg-rose-600';
  if (label) label.className = `text-[10px] ${colorClass} px-2 rounded shadow transition-colors duration-300`;
  // สิทธิ์วางลิงก์ชีตขึ้นกับแผนกที่ดู → ปุ่มต้องตามไปด้วย
  if (typeof window.refreshLeaveSheetBtn === 'function') window.refreshLeaveSheetBtn();
  const btnManage = document.getElementById('btnManageNewStaff');
  if (btnManage) btnManage.classList.toggle('hidden', dept !== 'SPECIAL');
  const canManageThisDept = window.leaveCanManage(dept);
  const controls = document.getElementById('leaveManagerControls');
  if (controls) {
    if (canManageThisDept) controls.classList.remove('hidden'); else controls.classList.add('hidden');
  }
  updateAdminInputs(true);
  if (typeof updateMonthPicker === 'function') updateMonthPicker();
  const tbody = document.getElementById('tableBody');
  if (tbody) {
    tbody.innerHTML = `<tr><td colspan="33" class="text-center py-20 text-gray-400"><span class="material-icons animate-spin text-5xl ${colorClass.replace('bg-', 'text-')} mb-2">sync</span><br><span class="font-bold">กำลังโหลดตารางเดือนนี้...</span></td></tr>`;
  }
  setTimeout((() => {
    renderLeaveTable();
    checkBookingWindow();
  }), 50);
};


// ---- per-shift leave settings (id-based) · กะเดิม map ไปคีย์ M/A/N เพื่อให้ข้อมูลเก่าใช้ได้
window.lvLegacyKey = id => ({ 'กะเช้า': 'M', 'กะกลาง': 'A', 'กะดึก': 'N' })[id] || null;
window.lvStartKey = id => { const L = window.lvLegacyKey(id); return L ? `start${L}` : `start_${id}`; };
window.lvEndKey = id => { const L = window.lvLegacyKey(id); return L ? `end${L}` : `end_${id}`; };
window.lvQuotaKey = id => { const L = window.lvLegacyKey(id); return L ? `quota_${L.toLowerCase()}` : `quota_${id}`; };
window.lvStart = (s, id) => s ? (s.start && s.start[id] !== undefined ? s.start[id] : s[window.lvStartKey(id)]) || '' : '';
window.lvEnd = (s, id) => s ? (s.end && s.end[id] !== undefined ? s.end[id] : s[window.lvEndKey(id)]) || '' : '';
window.lvQuota = (s, id) => { if (!s) return 0; const L = window.lvLegacyKey(id); const v = s.quota && s.quota[id] !== undefined ? s.quota[id] : (L ? s['quota' + L] : undefined); return parseInt(v) || 0; };
window.lvShiftInputIds = () => window.getShiftIds('leave').flatMap((id => [ `setStart_${id}`, `setEnd_${id}`, `setQuota_${id}` ]));
window.renderLeaveShiftInputs = function() {
  const tg = document.getElementById('timeSettingsGroup'), qg = document.getElementById('quotaSettingsGroup');
  const esc = v => window.escapeHtml ? window.escapeHtml(v) : String(v ?? '');
  if (tg) tg.innerHTML = window.getShifts('leave').map((sd => `<div class="lv2-trow" style="--sc:${esc(sd.color)}">
      <span class="lv2-shift"><span class="lv2-dot"></span>${esc(sd.short)}</span>
      <label class="lv2-dt"><span>เปิด</span><input type="datetime-local" id="setStart_${esc(sd.id)}" class="lv2-in"></label>
      <span class="material-icons lv2-arrow">arrow_forward</span>
      <label class="lv2-dt"><span>ปิด</span><input type="datetime-local" id="setEnd_${esc(sd.id)}" class="lv2-in"></label>
      <button type="button" class="lv2-clr" title="ล้างเวลา${esc(sd.label)}" aria-label="ล้างเวลา${esc(sd.label)}" onclick="['setStart_${esc(sd.id)}','setEnd_${esc(sd.id)}'].forEach(i=>{const e=document.getElementById(i);if(e){e.value='';e.dispatchEvent(new Event('change'))}})"><span class="material-icons">backspace</span></button>
    </div>`)).join('');
  if (qg) qg.innerHTML = window.getShifts('leave').map((sd => `<label style="--sc:${esc(sd.color)}"><span><span class="lv2-dot"></span>${esc(sd.short)}</span><input type="number" id="setQuota_${esc(sd.id)}" min="0" class="lv2-in"></label>`)).join('');
  if (typeof window.bindLeaveSettingInputs === 'function') window.bindLeaveSettingInputs();
};

window.LEAVE_SETTING_INPUT_IDS = [ 'setPersonLimit', 'setForceOpen', 'setAllowedMonth', 'setStartDay', 'setEndDay' ];

window._leaveSettingsDirty = false;

window.leaveMarkDirty = function(on) {
  window._leaveSettingsDirty = !!on;
  const box = document.getElementById('leaveManagerControls');
  if (box) box.classList.toggle('lv2-dirty', !!on);
};

window.bindLeaveSettingInputs = function() {
  [ ...window.LEAVE_SETTING_INPUT_IDS, ...window.lvShiftInputIds() ].forEach((id => {
    const el = document.getElementById(id);
    if (!el || el.dataset.dirtyBound) return;
    el.dataset.dirtyBound = '1';
    const mark = () => {
      if (el.id !== 'setForceOpen') window.leaveMarkDirty(true);
    };
    el.addEventListener('input', mark);
    el.addEventListener('change', mark);
  }));
};

function updateAdminInputs(force) {
  const s = deptSettings[currentViewDept];
  if (!s) return;
  if (window._leaveSettingsDirty && !force) return;
  window.leaveMarkDirty(false);
  if (document.getElementById('setPersonLimit')) document.getElementById('setPersonLimit').value = s.limit || 4;
  if (document.getElementById('timeSettingsGroup') && !document.getElementById('timeSettingsGroup').children.length) window.renderLeaveShiftInputs();
  window.getShiftIds('leave').forEach((id => {
    const a = document.getElementById(`setStart_${id}`), b = document.getElementById(`setEnd_${id}`), q = document.getElementById(`setQuota_${id}`);
    if (a) a.value = window.lvStart(s, id); if (b) b.value = window.lvEnd(s, id); if (q) q.value = window.lvQuota(s, id);
  }));
  if (document.getElementById('setForceOpen')) document.getElementById('setForceOpen').checked = s.isOpen || false;
  if (document.getElementById('setAllowedMonth')) document.getElementById('setAllowedMonth').value = s.viewMonth || '';
  if (document.getElementById('setStartDay')) document.getElementById('setStartDay').value = s.startDay || '';
  if (document.getElementById('setEndDay')) document.getElementById('setEndDay').value = s.endDay || '';
  const timeGroup = document.getElementById('timeSettingsGroup');
  if (timeGroup) {
    timeGroup.classList.remove('opacity-30', 'pointer-events-none');
  }
}

window.initLeaveTable = async function() {
  if (typeof window.renderLeaveShiftInputs === 'function') window.renderLeaveShiftInputs();
  if (typeof updateMonthPicker === 'function') updateMonthPicker();
  const isGlobalAdmin = canPerm('leave_manage');
  const canManage = isGlobalAdmin || window.hasUserPerm('leave_manage');
  const canExport = isGlobalAdmin || window.hasUserPerm('leave_export');
  const canViewHistory = isGlobalAdmin || window.hasUserPerm('leave_history');
  const controls = document.getElementById('leaveManagerControls');
  if (controls) {
    if (canManage) controls.classList.remove('hidden'); else controls.classList.add('hidden');
  }
  const _dept = currentViewDept || window.defaultDeptId();
  const canManageThisDept = window.leaveCanManage(_dept);
  const typeToolbar = document.getElementById('leaveTypeToolbar');
  if (typeToolbar) {
    if (canManageThisDept) typeToolbar.classList.remove('hidden'); else typeToolbar.classList.add('hidden');
  }
  const btnExport = document.getElementById('btnExportExcel');
  if (btnExport) {
    if (canExport) btnExport.classList.remove('hidden'); else btnExport.classList.add('hidden');
  }
  const btnHistory = document.querySelector('button[onclick="openHistoryModal()"]');
  if (btnHistory) {
    if (canViewHistory) btnHistory.classList.remove('hidden'); else btnHistory.classList.add('hidden');
  }
  const fetchTasks = [ loadLeaveSettings(true), fetchLeaveData(true) ];
  if (GLOBAL_USER_LIST.length === 0 && typeof fetchUsers === 'function') {
    fetchTasks.push(fetchUsers());
  }
  await Promise.all(fetchTasks);
  window.renderLeaveDeptTabs();
  if (typeof window.bindLeaveSettingInputs === 'function') window.bindLeaveSettingInputs();
  if (typeof updateAdminInputs === 'function') updateAdminInputs(true);
  renderLeaveTable();
  if (typeof checkBookingWindow === 'function') checkBookingWindow();
  if (typeof setupLeaveHoverDelegation === 'function') setupLeaveHoverDelegation();
  subscribeLeaveChanges();
  subscribeSettingsChanges();
  subscribeScheduledTasksChanges();
  const visibleDepts = window.leaveAllDepts().filter((d => window.leaveCanView(d)));
  let myDept = window.normDept(currentUser.department);
  if (!visibleDepts.includes(myDept)) myDept = visibleDepts[0] || window.defaultDeptId();
  switchDept(myDept);
  if (window.leaveCheckInterval) {
    clearInterval(window.leaveCheckInterval);
  }
  window._leaveOpenSig = window._leaveOpenSigNow();
  window.leaveCheckInterval = setInterval((() => {
    const leaveAppEl = document.getElementById('leaveApp');
    if (!leaveAppEl || leaveAppEl.classList.contains('hidden')) return;
    checkBookingWindow();
    const sig = window._leaveOpenSigNow();
    if (sig !== window._leaveOpenSig) {
      window._leaveOpenSig = sig;
      if (!window.isEditingLeave) renderLeaveTable();
    }
  }), 5e3);
  if (typeof window.registerPageInterval === 'function') window.registerPageInterval(window.leaveCheckInterval);
  window._leaveEnsureBc();
  if (window.leaveSyncInterval) clearInterval(window.leaveSyncInterval);
  window._leaveSyncTick = 0;
  window.leaveSyncInterval = setInterval((() => {
    const leaveAppEl = document.getElementById('leaveApp');
    if (!leaveAppEl || leaveAppEl.classList.contains('hidden') || document.hidden) return;
    window._leaveSyncTick++;
    window._leaveSoftRefresh();
    if (window._leaveSyncTick % 2 === 0) window._leaveSoftSettings();
  }), 15e3);
  if (typeof window.registerPageInterval === 'function') window.registerPageInterval(window.leaveSyncInterval);
};

async function loadLeaveSettings(skipRender = false) {
  const suffixes = [ 'limit', 'is_open', 'view_month', 'lock_start', 'lock_end', ...window.getShiftIds().flatMap((id => [ window.lvStartKey(id), window.lvEndKey(id), window.lvQuotaKey(id) ])) ];
  const wantKeys = [ 'leave_special_users' ];
  const _lvDepts = [ ...new Set(window.leaveAllDepts()) ];
  _lvDepts.forEach((d => {
    _leaveEnsureDeptSettings(d);
    suffixes.forEach((x => wantKeys.push(`${d}_${x}`)));
  }));
  const {data: data, error: error} = await appDB.from('settings').select('key, value').in('key', wantKeys);
  if (data) {
    _lvDepts.forEach((dept => {
      const getDbValue = (keySuffix, defaultVal) => {
        const row = data.find((d => d.key === `${dept}_${keySuffix}`));
        return row ? row.value : defaultVal;
      };
      if (!deptSettings[dept]) return;
      deptSettings[dept].limit = parseInt(getDbValue('limit', '4')) || 4;
      deptSettings[dept].start = {}; deptSettings[dept].end = {}; deptSettings[dept].quota = {};
      window.getShiftIds().forEach((id => {
        deptSettings[dept].start[id] = getDbValue(window.lvStartKey(id), '');
        deptSettings[dept].end[id] = getDbValue(window.lvEndKey(id), '');
        deptSettings[dept].quota[id] = parseInt(getDbValue(window.lvQuotaKey(id), '0')) || 0;
      }));
      deptSettings[dept].startM = deptSettings[dept].start['กะเช้า'] || ''; deptSettings[dept].endM = deptSettings[dept].end['กะเช้า'] || '';
      deptSettings[dept].startA = deptSettings[dept].start['กะกลาง'] || ''; deptSettings[dept].endA = deptSettings[dept].end['กะกลาง'] || '';
      deptSettings[dept].startN = deptSettings[dept].start['กะดึก'] || ''; deptSettings[dept].endN = deptSettings[dept].end['กะดึก'] || '';
      deptSettings[dept].isOpen = getDbValue('is_open', 'false') === 'true';
      deptSettings[dept].quotaM = deptSettings[dept].quota['กะเช้า'] || 0; deptSettings[dept].quotaA = deptSettings[dept].quota['กะกลาง'] || 0; deptSettings[dept].quotaN = deptSettings[dept].quota['กะดึก'] || 0;
      deptSettings[dept].viewMonth = getDbValue('view_month', '');
      deptSettings[dept].startDay = parseInt(getDbValue('lock_start', '')) || '';
      deptSettings[dept].endDay = parseInt(getDbValue('lock_end', '')) || '';
    }));
    const specialGrpRow = data.find((d => d.key === 'leave_special_users'));
    try {
      window.specialGroupUserIds = specialGrpRow && specialGrpRow.value ? (JSON.parse(specialGrpRow.value) || []).map(String) : [];
    } catch (e) {
      window.specialGroupUserIds = [];
    }
  }
  if (!skipRender) {
    updateAdminInputs();
    renderLeaveTable();
    checkBookingWindow();
  }
}

window.checkBookingWindow = function(targetShift) {
  const now = typeof window.serverNow === 'function' ? window.serverNow() : new Date;
  const _settingDept = currentViewDept;
  const s = deptSettings[_settingDept] || {};
  const getStatus = (name, startStr, endStr) => {
    let msg = "", isOpen = true;
    if (s.isOpen) {
      msg = `✅ ${name} เปิดจอง (ตลอด)`;
      isOpen = true;
    } else {
      const start = startStr ? new Date(startStr) : null;
      const end = endStr ? new Date(endStr) : null;
      if (!start || !end) {
        msg = `⚠️ ${name} ปิด (ไม่ตั้งเวลา)`;
        isOpen = false;
      } else if (now < start) {
        msg = `⏳ ${name} เปิด: ${start.toLocaleString('th-TH', {
          day: 'numeric',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit'
        })}`;
        isOpen = false;
      } else if (now > end) {
        msg = `⛔ ${name} ปิดจองแล้ว`;
        isOpen = false;
      } else {
        msg = `✅ ${name} ถึง: ${end.toLocaleString('th-TH', {
          day: 'numeric',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit'
        })}`;
        isOpen = true;
      }
    }
    return {
      msg: msg,
      isOpen: isOpen
    };
  };
  if (targetShift) {
    if (s.isOpen) return true;
    // คนที่กะ = ทุกกะ/อิสระ (ไม่ผูกกะ) → จองได้เมื่อมีรอบของกะใดกะหนึ่งเปิดอยู่ (เดิมถูกปิดตลอดเพราะหาเวลาของ "all" ไม่เจอ)
    if (targetShift === 'all' || targetShift === 'กะอิสระ') return window.getShifts('leave').some((sd => getStatus(sd.short, window.lvStart(s, sd.id), window.lvEnd(s, sd.id)).isOpen));
    const _tid = window.isShiftId(targetShift) ? targetShift : (window.getShifts().find((sd => targetShift.includes(sd.short))) || {}).id;
    return getStatus(targetShift, window.lvStart(s, _tid), window.lvEnd(s, _tid)).isOpen;
  }
  const _sts = window.getShifts('leave').map((sd => getStatus(sd.short, window.lvStart(s, sd.id), window.lvEnd(s, sd.id))));
  const statusText = document.getElementById('bookingStatusText');
  const rtDot = document.getElementById('rtStatus');
  if (statusText) {
    const makeBadge = st => {
      if (st.isOpen) return `<span class="text-[10px] text-green-400 font-bold bg-green-900/30 border border-green-800/50 px-1.5 py-0.5 rounded shadow-sm whitespace-nowrap">${st.msg}</span>`;
      return `<span class="text-[10px] text-red-400 font-bold bg-red-900/30 border border-red-800/50 px-1.5 py-0.5 rounded shadow-sm whitespace-nowrap">${st.msg}</span>`;
    };
    const newStatusHtml = `<span class="flex flex-wrap items-center gap-1.5">${_sts.map(makeBadge).join('')}</span>`;
    if (statusText.innerHTML !== newStatusHtml) statusText.innerHTML = newStatusHtml;
  }
  if (rtDot) rtDot.classList.add('realtime-active');
  return true;
};

async function fetchLeaveData(skipRender = false) {
  const reqId = window._leaveFetchSeq = (window._leaveFetchSeq || 0) + 1;
  const year = currentCalendarDate.getFullYear();
  const month = currentCalendarDate.getMonth() + 1;
  const daysInMonth = new Date(year, month, 0).getDate();
  const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
  const endDate = `${year}-${String(month).padStart(2, '0')}-${daysInMonth}`;
  const fetchStart = new Date(year, month - 2, 1).toISOString();
  const fetchEnd = new Date(year, month + 1, 0, 23, 59, 59).toISOString();
  const [leaveRes, swapRes] = await Promise.all([ window.selectAllRows((() => appDB.from('leave_requests').select('*').gte('leave_date', startDate).lte('leave_date', endDate).order('id', {
    ascending: true
  }))), window.selectAllRows((() => appDB.from('scheduled_tasks').select('*').eq('task_type', 'individual_shift_update').gte('scheduled_for', fetchStart).lte('scheduled_for', fetchEnd).order('id', {
    ascending: true
  }))) ]);
  if (reqId !== window._leaveFetchSeq) return;
  if (leaveRes && leaveRes.data) allLeaveData = leaveRes.data;
  allSwapData = swapRes && swapRes.data ? swapRes.data : [];
  if (!skipRender) renderLeaveTable();
}

if (!window._leaveVisBound) {
  window._leaveVisBound = true;
  document.addEventListener('visibilitychange', (() => {
    if (document.hidden) return;
    const el = document.getElementById('leaveApp');
    if (window._leaveTaskStale && el && !el.classList.contains('hidden')) {
      window._leaveTaskStale = false;
      if (typeof fetchLeaveData === 'function') fetchLeaveData();
    }
  }));
}

window._leaveStayOf = function(uid) {
  try {
    const y = currentCalendarDate.getFullYear(), m = currentCalendarDate.getMonth();
    const sid = String(uid);
    let stay = '', moved = false, stayTs = -1;
    (allSwapData || []).forEach((t => {
      let p = t.payload;
      if (typeof p === 'string') {
        try {
          p = JSON.parse(p);
        } catch (e) {
          p = null;
        }
      }
      if (!p || String(p.user_id) !== sid || !t.scheduled_for) return;
      const d = new Date(t.scheduled_for);
      if (d.getFullYear() !== y || d.getMonth() !== m) return;
      if (t.status === 'info_only' || p.target_shift === 'คงเดิม') {
        if (window.isShiftId(p.original_shift) && d.getTime() >= stayTs) {
          stay = p.original_shift;
          stayTs = d.getTime();
        }
      } else if ((t.status === 'pending' || t.status === 'completed') && window.isShiftId(p.target_shift)) {
        moved = true;
      }
    }));
    return moved ? '' : stay;
  } catch (e) {
    return '';
  }
};

window._leaveWindowShift = function(uid, fallbackShift) {
  const stay = window._leaveStayOf(uid);
  if (window.isShiftId(stay)) { const other = window.getShifts().find((sd => sd.night !== window.shiftIsNight(stay))); if (other) return other.id; }
  return fallbackShift || '';
};

window._leaveOpenSigNow = function() {
  try {
    return window.getShiftIds('leave').map((x => checkBookingWindow(x) ? 1 : 0)).join('') + '|' + currentViewDept;
  } catch (e) {
    return '';
  }
};

window._leavePageOn = function() {
  const el = document.getElementById('leaveApp');
  return !!(el && !el.classList.contains('hidden'));
};

window._leaveSoftRefresh = async function() {
  if (!window._leavePageOn() || window.isEditingLeave) return;
  if (window._leaveSoftBusy) {
    window._leaveSoftAgain = true;
    return;
  }
  window._leaveSoftBusy = true;
  try {
    const year = currentCalendarDate.getFullYear();
    const month = currentCalendarDate.getMonth() + 1;
    const ym = `${year}-${String(month).padStart(2, '0')}`;
    const last = `${ym}-${String(new Date(year, month, 0).getDate()).padStart(2, '0')}`;
    const seq = window._leaveFetchSeq || 0;
    const rev = window._leaveLocalRev || 0;
    const res = await window.selectAllRows((() => appDB.from('leave_requests').select('*').gte('leave_date', `${ym}-01`).lte('leave_date', last).order('id', {
      ascending: true
    })));
    if (!res || !res.data || res.error) return;
    if (seq !== (window._leaveFetchSeq || 0) || rev !== (window._leaveLocalRev || 0) || window.isEditingLeave) return;
    if (!window._leavePageOn()) return;
    const cur = currentCalendarDate.getFullYear() + '-' + String(currentCalendarDate.getMonth() + 1).padStart(2, '0');
    if (cur !== ym) return;
    const sig = rows => rows.map((r => `${r.id}:${r.user_id}:${String(r.leave_date).slice(0, 10)}:${r.reason}`)).sort().join('|');
    if (sig(res.data) === sig(allLeaveData || [])) return;
    allLeaveData = res.data;
    renderLeaveTable();
    flashRealtimeDot();
  } catch (e) {} finally {
    window._leaveSoftBusy = false;
    if (window._leaveSoftAgain) {
      window._leaveSoftAgain = false;
      setTimeout((() => window._leaveSoftRefresh()), 300);
    }
  }
};

window._leaveSoftSettings = async function() {
  if (!window._leavePageOn()) return;
  try {
    const before = JSON.stringify(deptSettings) + JSON.stringify(window.specialGroupUserIds || []);
    await loadLeaveSettings(true);
    if (!window._leavePageOn()) return;
    const after = JSON.stringify(deptSettings) + JSON.stringify(window.specialGroupUserIds || []);
    if (before === after) return;
    if (!window._leaveSettingsDirty && typeof updateAdminInputs === 'function') updateAdminInputs();
    renderLeaveTable();
    checkBookingWindow();
    window._leaveOpenSig = window._leaveOpenSigNow();
    flashRealtimeDot();
  } catch (e) {}
};

window._leaveEnsureBc = function() {
  try {
    const ch = window._leaveBc;
    if (ch && (ch.state === 'joined' || ch.state === 'joining')) return ch;
    if (ch) {
      try {
        appDB.removeChannel(ch);
      } catch (e) {}
    }
    const nch = appDB.channel('leave-bc-v2', {
      config: {
        broadcast: {
          self: false
        }
      }
    });
    nch.on('broadcast', {
      event: 'leave_changed'
    }, (() => {
      clearTimeout(window._leaveBcT);
      window._leaveBcT = setTimeout((() => {
        if (Date.now() - (window._leaveRtLastTs || 0) < 1500) return;
        window._leaveSoftRefresh();
      }), 700);
    })).on('broadcast', {
      event: 'settings_changed'
    }, (() => {
      clearTimeout(window._leaveBcST);
      window._leaveBcST = setTimeout((() => window._leaveSoftSettings()), 250);
    })).subscribe((status => {
      if (status === 'SUBSCRIBED') {
        if (window._leaveBcDropped) {
          window._leaveBcDropped = false;
          window._leaveSoftRefresh();
          window._leaveSoftSettings();
        }
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        window._leaveBcDropped = true;
      }
    }));
    window._leaveBc = nch;
    return nch;
  } catch (e) {
    return null;
  }
};

window.leaveNotify = function(event) {
  try {
    const ch = window._leaveEnsureBc();
    if (ch) ch.send({
      type: 'broadcast',
      event: event || 'leave_changed',
      payload: {}
    });
  } catch (e) {}
};

if (!window._leaveVisSyncBound) {
  window._leaveVisSyncBound = true;
  document.addEventListener('visibilitychange', (() => {
    if (document.hidden || !window._leavePageOn()) return;
    window._leaveEnsureBc();
    window._leaveSoftRefresh();
    window._leaveSoftSettings();
  }));
  window.addEventListener('online', (() => {
    if (!window._leavePageOn()) return;
    window._leaveEnsureBc();
    window._leaveSoftRefresh();
    window._leaveSoftSettings();
  }));
}

function subscribeLeaveChanges() {
  if (leaveSubscription) appDB.removeChannel(leaveSubscription);
  leaveSubscription = appDB.channel('leave-updates-' + Date.now().toString(36)).on('postgres_changes', {
    event: '*',
    schema: 'public',
    table: 'leave_requests'
  }, (payload => {
    const leaveAppEl = document.getElementById('leaveApp');
    if (leaveAppEl && !leaveAppEl.classList.contains('hidden')) {
      window._leaveLocalRev = (window._leaveLocalRev || 0) + 1;
      window._leaveRtLastTs = Date.now();
      let changedUserId = null;
      if (payload.eventType === 'INSERT') {
        if (allLeaveData.some((l => String(l.id) === String(payload.new.id)))) return;
        allLeaveData.push(payload.new);
        changedUserId = payload.new.user_id;
      } else if (payload.eventType === 'DELETE') {
        const deletedItem = allLeaveData.find((l => String(l.id) === String(payload.old.id)));
        if (deletedItem) changedUserId = deletedItem.user_id;
        allLeaveData = allLeaveData.filter((l => String(l.id) !== String(payload.old.id)));
      } else if (payload.eventType === 'UPDATE' && payload.new) {
        const idx = allLeaveData.findIndex((l => String(l.id) === String(payload.new.id)));
        if (idx > -1) allLeaveData[idx] = payload.new; else allLeaveData.push(payload.new);
        changedUserId = payload.new.user_id;
      }
      if (!changedUserId) return;
      const tUser = GLOBAL_USER_LIST.find((u => String(u.id) === String(changedUserId)));
      const tDept = window.normDept(tUser ? tUser.department : '');
      let shouldRenderTable = false;
      if (currentViewDept === 'SPECIAL' && window.specialGroupUserIds && window.specialGroupUserIds.includes(String(changedUserId))) {
        shouldRenderTable = true;
      } else if (window.isDeptId(currentViewDept)) {
        if (tDept === currentViewDept) shouldRenderTable = true;
      } else if (tDept === currentViewDept) {
        shouldRenderTable = true;
      }
      if (shouldRenderTable) {
        clearTimeout(window._leaveRtRender);
        window._leaveRtRender = setTimeout((() => {
          window.renderLeaveTable();
          flashRealtimeDot();
        }), 150);
      }
    }
  })).subscribe((status => {
    if (status === 'SUBSCRIBED') {
      if (window._leaveRtDropped) {
        window._leaveRtDropped = false;
        window._leaveSoftRefresh();
      }
    } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
      window._leaveRtDropped = true;
    }
  }));
  if (typeof window.registerPageSubscription === 'function') window.registerPageSubscription(leaveSubscription);
}

// key ที่หน้าวันหยุดใช้ (ชุดเดียวกับ loadLeaveSettings) — realtime ส่งมาเฉพาะ key เหล่านี้
window._leaveSettingsKeys = function() {
  const suffixes = [ 'limit', 'is_open', 'lock_start', 'lock_end', ...window.getShiftIds().flatMap((id => [ window.lvStartKey(id), window.lvEndKey(id), window.lvQuotaKey(id) ])) ];
  const out = [ ...new Set(window.leaveAllDepts()) ].flatMap((d => suffixes.map((x => `${d}_${x}`))));
  // ลิงก์ชีตกับผลซิงก์ของเดือนที่กำลังดู — Apps Script เขียนผลมาแล้วหน้าจอขึ้นเอง
  if (typeof window._leaveSheetKey === 'function') out.push(window._leaveSheetKey(), window._leaveSheetStatusKey());
  return out;
};

function subscribeSettingsChanges() {
  if (settingsSubscription) appDB.removeChannel(settingsSubscription);
  settingsSubscription = appDB.channel('settings-updates-' + Date.now().toString(36)).on('broadcast', {
    event: 'force_leave_reload'
  }, (async () => {
    const leaveAppEl = document.getElementById('leaveApp');
    if (leaveAppEl && !leaveAppEl.classList.contains('hidden')) {
      await loadLeaveSettings();
      flashRealtimeDot();
    }
  })).subscribe();
  if (typeof window.registerPageSubscription === 'function') window.registerPageSubscription(settingsSubscription);
  window.k36SettingsSub('leave', window._leaveSettingsKeys, (async payload => {
    const k = payload.new && payload.new.key || payload.old && payload.old.key || '';
    if (k.indexOf('leave_sheet_') === 0) {
      if (typeof window.refreshLeaveSheetBtn === 'function') await window.refreshLeaveSheetBtn();
      flashRealtimeDot();
      return;
    }
    if (payload.new && payload.new.key && (payload.new.key.includes('_is_open') || payload.new.key.includes('_quota') || payload.new.key.includes('_limit') || payload.new.key.includes('time_') || payload.new.key.includes('lock_') || payload.new.key.includes('_start') || payload.new.key.includes('_end'))) {
      const leaveAppEl = document.getElementById('leaveApp');
      if (leaveAppEl && !leaveAppEl.classList.contains('hidden')) {
        await loadLeaveSettings();
        flashRealtimeDot();
      }
    }
  }), { page: true });
}

function flashRealtimeDot() {
  const rtDot = document.getElementById('rtStatus');
  if (rtDot) {
    rtDot.style.backgroundColor = '#facc15';
    setTimeout((() => rtDot.style.backgroundColor = '#4ade80'), 300);
  }
}

if (!document.getElementById('crosshair-dynamic-style')) {
  const style = document.createElement('style');
  style.id = 'crosshair-dynamic-style';
  document.head.appendChild(style);
}

window.setupLeaveHoverDelegation = function() {
  const tbody = document.getElementById('tableBody');
  if (!tbody || tbody._hoverSetup) return;
  tbody._hoverSetup = true;
  let scrollContainer = tbody.closest('.overflow-auto') || tbody.parentElement;
  let lastCell = null;
  let rafId = null;
  let isScrolling = false;
  let scrollTimer = null;
  const clearHover = () => {
    const styleTag = document.getElementById('crosshair-dynamic-style');
    if (styleTag && styleTag.innerHTML) styleTag.innerHTML = '';
    if (lastCell) {
      lastCell.classList.remove('hover-cell-active');
      if (lastCell.parentElement) lastCell.parentElement.classList.remove('hover-row-active');
      lastCell = null;
    }
  };
  if (scrollContainer) {
    scrollContainer.addEventListener('scroll', (() => {
      if (!isScrolling) {
        isScrolling = true;
        clearHover();
      }
      if (scrollTimer) clearTimeout(scrollTimer);
      scrollTimer = setTimeout((() => {
        isScrolling = false;
      }), 120);
    }), {
      passive: true
    });
  }
  tbody.addEventListener('mouseover', (e => {
    if (isScrolling) return;
    const cell = e.target.closest('td[data-col]');
    if (!cell || cell === lastCell) return;
    if (lastCell) {
      lastCell.classList.remove('hover-cell-active');
      if (lastCell.parentElement) lastCell.parentElement.classList.remove('hover-row-active');
    }
    cell.classList.add('hover-cell-active');
    if (cell.parentElement) cell.parentElement.classList.add('hover-row-active');
    lastCell = cell;
    const colIndex = parseInt(cell.dataset.col, 10);
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame((() => {
      const styleTag = document.getElementById('crosshair-dynamic-style');
      if (styleTag) {
        styleTag.innerHTML = `\n                    #leaveTableMain tbody td[data-col="${colIndex}"] {\n                        box-shadow: inset 0 0 0 999px rgba(232,193,90,0.28);\n                    }\n                    #leaveTableMain th[data-col="${colIndex}"] {\n                        box-shadow: inset 0 -3px 0 0 #E8C15A, inset 0 0 0 999px rgba(232,193,90,0.35);\n                    }\n                    #leaveTableMain tbody tr.hover-row-active td {\n                        box-shadow: inset 0 0 0 999px rgba(232,193,90,0.28);\n                    }\n                    #leaveTableMain tbody td.hover-cell-active {\n                        box-shadow: inset 0 0 0 2px #E8C15A, inset 0 0 0 999px rgba(232,193,90,0.4) !important;\n                    }\n                `;
      }
    }));
  }));
  tbody.addEventListener('mouseleave', clearHover);
};
