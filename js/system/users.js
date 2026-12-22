window.sysIsAdmin = function() {
  if (typeof currentUser === 'undefined' || !currentUser) return false;
  return typeof window.hasUserPerm === 'function' && window.hasUserPerm('admin');
};

window.sysRequireAdmin = function() {
  if (window.sysIsAdmin()) return true;
  Swal.fire('ไม่มีสิทธิ์', 'เฉพาะผู้ดูแลระบบเท่านั้นครับ', 'error');
  return false;
};

let userCurrentPage = 1;

let userRowsPerPage = 10;

let allowedViewMonth = '';

let allowedStartDay = 0;

let allowedEndDay = 31;

let SETTINGS = {
  "quota_total_เช้า": 50,
  "quota_total_กลาง": 50,
  "quota_total_ดึก": 50,
  daily_limit: 2,
  period_limit: 1
};

let SHIFT_GROUPS = {};

let currentSpecificTimeFilter = null;

let globalScheduleData = [];

let globalAssignmentMap = {};

let globalRosterDeptShiftSet = new Set;

let pendingSchedules = [];

async function loadAssignmentMapForDate(dateVal) {
  globalAssignmentMap = {};
  globalRosterDeptShiftSet = new Set;
  if (!dateVal) return;
  try {
    const {data: rosters} = await appDB.from('settings').select('key, value').like('key', `duty_roster_%_${dateVal}_%`);
    if (!rosters) return;
    rosters.forEach((r => {
      const parts = r.key.split('_');
      if (parts.length < 5) return;
      const dept = parts[2];
      const shift = parts[parts.length - 1];
      try {
        const roster = typeof r.value === 'string' ? JSON.parse(r.value) : r.value;
        let hasAnyone = false;
        for (const team in roster) {
          (roster[team] || []).forEach((u => {
            if (!u || !u.username) return;
            hasAnyone = true;
            const k = `${u.username}|${shift}`;
            if (!globalAssignmentMap[k]) globalAssignmentMap[k] = [];
            if (!globalAssignmentMap[k].includes(team)) globalAssignmentMap[k].push(team);
            if (u.secondary_team && !globalAssignmentMap[k].includes(u.secondary_team)) {
              globalAssignmentMap[k].push(u.secondary_team);
            }
          }));
        }
        if (hasAnyone) globalRosterDeptShiftSet.add(`${dept}|${shift}`);
      } catch (e) {}
    }));
  } catch (e) {
    console.error('loadAssignmentMap:', e);
  }
}


let ACTIVE_SHIFTS_CONFIG = [];
Object.defineProperty(window, 'ACTIVE_SHIFTS_CONFIG_DYN', { get: () => typeof window.getShiftIds === 'function' ? window.getShiftIds() : ACTIVE_SHIFTS_CONFIG });

const SHEET_BASE = "https://docs.google.com/spreadsheets/d";

let userSubscription = null;

window.subscribeUserChanges = function subscribeUserChanges() {
  if (userSubscription) {
    try {
      appDB.removeChannel(userSubscription);
    } catch (e) {}
  }
  userSubscription = appDB.channel('user-updates').on('postgres_changes', {
    event: 'UPDATE',
    schema: 'public',
    table: 'users'
  }, (payload => {
    const updatedUser = payload.new;
    if (!updatedUser) return;
    const idx = (window.GLOBAL_USER_LIST || []).findIndex((u => String(u.id) === String(updatedUser.id)));
    if (idx !== -1) GLOBAL_USER_LIST[idx] = {
      ...GLOBAL_USER_LIST[idx],
      ...updatedUser
    };
    if (currentUser && String(currentUser.id) === String(updatedUser.id)) {
      window.applyCurrentUserUpdate(updatedUser, true);
    }
  })).subscribe();
};

window.applyCurrentUserUpdate = function(fresh, notify) {
  if (!fresh || !currentUser) return;
  const msgs = [];
  const fields = {
    allowed_shift: 'กะ',
    department: 'แผนก',
    team: 'ทีม',
    check_type: 'รูปแบบเช็ค'
  };
  Object.keys(fields).forEach((f => {
    if (fresh[f] !== undefined && String(currentUser[f] ?? '') !== String(fresh[f] ?? '')) {
      msgs.push(`${fields[f]} → "${fresh[f] || '-'}"`);
    }
  }));
  Object.assign(currentUser, fresh);
  window.currentUser = currentUser;
  sessionStorage.setItem('user_platinum_plus', JSON.stringify(currentUser));
  if (typeof window._myTodayRefresh === 'function') window._myTodayRefresh();
  if (msgs.length === 0) return;
  try {
    if (typeof updateDashboardUserInfo === 'function') updateDashboardUserInfo();
  } catch (e) {}
  try {
    if (typeof renderShiftButtons === 'function') renderShiftButtons(currentUser.allowed_shift);
  } catch (e) {}
  try {
    if (typeof populateTeamSelects === 'function') populateTeamSelects();
  } catch (e) {}
  try {
    if (typeof applySidebarPermissions === 'function') applySidebarPermissions();
  } catch (e) {}
  try {
    if (typeof window.refreshTimeSlots === 'function') window.refreshTimeSlots();
  } catch (e) {}
  try {
    if (typeof fetchData === 'function') fetchData();
  } catch (e) {}
  if (notify) {
    Swal.mixin({
      toast: true,
      position: 'top-end',
      showConfirmButton: false,
      timer: 6e3
    }).fire({
      icon: 'info',
      title: 'แอดมินเปลี่ยนข้อมูลของคุณ',
      text: msgs.join(' · ')
    });
  }
};

window.refreshCurrentUserFromDB = async function() {
  try {
    if (!currentUser || !currentUser.id) return;
    const {data: data} = await appDB.from('users').select('*').eq('id', currentUser.id).maybeSingle();
    if (data) window.applyCurrentUserUpdate(data, false);
  } catch (e) {}
};

function handleDateChange() {
  if (window.k36SettingsSubRefresh) window.k36SettingsSubRefresh('dash');
  const _dd = document.getElementById('displayDate');
  if (_dd) _dd.innerText = new Date(document.getElementById('wDate').value).toLocaleDateString('th-TH');
  refreshTimeSlots();
  fetchData();
  if (typeof initQuickRebook === 'function') initQuickRebook();
}

function handleTeamChange() {
  refreshTimeSlots();
  fetchData();
  if (typeof initQuickRebook === 'function') initQuickRebook();
}

function getPeriodForTime(shift, time) {
  const g = SHIFT_GROUPS[shift];
  if (!g) return null;
  if (Array.isArray(g)) return g.includes(time) ? 'รอบพัก' : null;
  for (const [p, ts] of Object.entries(g)) {
    if ((ts || []).includes(time)) return p;
  }
  return null;
}

function checkBookingTime(shiftName) {
  // กะการทำงานใช้เป็นเวลาเข้า-เลิกงาน ไม่ล็อกการจอง/ลบแล้ว (กฎ "เริ่มจองได้หลังเข้างาน" คุมแทน)
  return { allowed: true };
  if (canPerm('dashboard_bypass_rules')) return {
    allowed: true
  };
  const suffix = shiftName.replace('กะ', '');
  const openStr = SETTINGS[`open_time_${suffix}`];
  const closeStr = SETTINGS[`close_time_${suffix}`];
  if (!openStr || !closeStr) return {
    allowed: true
  };
  const now = typeof window.serverNow === 'function' ? window.serverNow() : new Date;
  const nowMins = now.getHours() * 60 + now.getMinutes();
  const [oH, oM] = openStr.split(':').map(Number);
  const [cH, cM] = closeStr.split(':').map(Number);
  const openMins = oH * 60 + oM;
  const closeMins = cH * 60 + cM;
  let isOpen = false;
  if (closeMins > openMins) {
    isOpen = nowMins >= openMins && nowMins <= closeMins;
  } else {
    isOpen = nowMins >= openMins || nowMins <= closeMins;
  }
  if (!isOpen) return {
    allowed: false,
    msg: `ขณะนี้อยู่นอกเวลาทำการของ ${shiftName} (${openStr} - ${closeStr})`
  };
  return {
    allowed: true
  };
}

window.saveData = async function(e) {
  e.preventDefault();
  window._lastSaveOk = false;
  window._lastSaveMsg = '';
  const btn = document.getElementById('btnSave');
  btn.disabled = true;
  btn.innerHTML = '<span class="animate-spin material-icons">sync</span> กำลังบันทึก...';
  const shiftEl = document.querySelector('input[name="shift"]:checked');
  if (!shiftEl) {
    window.resetBtn();
    return Swal.fire('เตือน', 'กรุณาเลือกกะ', 'warning');
  }
  const sName = shiftEl.value;
  const timeCheck = window.checkBookingTime ? window.checkBookingTime(sName) : {
    allowed: true
  };
  if (!timeCheck.allowed) {
    window.resetBtn();
    return Swal.fire('ปิดจอง', timeCheck.msg, 'error');
  }
  const select = document.getElementById('tSlot');
  const dateVal = document.getElementById('wDate').value;
  const timeVal = select.value;
  if (typeof window.syncServerTime === 'function') {
    try {
      await window.syncServerTime();
    } catch (e) {}
  }
  const todayObj = typeof window.serverNow === 'function' ? window.serverNow() : new Date;
  const currentHour = todayObj.getHours();
  const realTodayStr = new Date(todayObj.getTime() - todayObj.getTimezoneOffset() * 6e4).toISOString().split('T')[0];
  const yesterdayObj = new Date(todayObj);
  yesterdayObj.setDate(yesterdayObj.getDate() - 1);
  const realYesterdayStr = new Date(yesterdayObj.getTime() - yesterdayObj.getTimezoneOffset() * 6e4).toISOString().split('T')[0];
  const isStaff = !canPerm('dashboard_bypass_rules');
  const _nd = window.getShiftById(sName);
  const _toH = v => { const m = /^(\d{1,2}):/.exec(String(v || '')); return m ? +m[1] : null; };
  const NIGHT_START_HOUR = _nd && _toH(_nd.open) !== null ? _toH(_nd.open) : 20;
  const NIGHT_END_HOUR = _nd && _toH(_nd.close) !== null ? _toH(_nd.close) : 8;
  const isNightShiftStaff = window.shiftIsNight(sName);
  if (isStaff && dateVal > realTodayStr) {
    window.resetBtn();
    let blockTitle = 'ไม่ได้ห้ามลงล่วงหน้านะจ๊ะ';
    return Swal.fire(blockTitle, 'ไม่สามารถลงเวลาของ "วันในอนาคต" ได้ครับ<br><span class="text-xs text-gray-500">กรุณาเลือกเฉพาะวันที่ทำงานของคุณเท่านั้น</span>', 'error');
  }
  let isAllowedDate = false;
  let blockTitle = 'ไม่อนุญาต';
  let blockMsg = '';
  if (isNightShiftStaff) {
    if (currentHour >= NIGHT_START_HOUR) {
      if (dateVal === realTodayStr) {
        isAllowedDate = true;
      } else if (dateVal === realYesterdayStr) {
        blockMsg = `กะของคุณเริ่มแล้ว กรุณาเลือกวันที่ <b>${realTodayStr}</b> (วันนี้)<br><span class="text-xs text-gray-500">เมื่อวานเป็นกะของพนักงานคนก่อน ไม่ใช่กะของคุณ</span>`;
      } else {
        blockMsg = `กรุณาเลือกวันที่ <b>${realTodayStr}</b> (วันนี้) เท่านั้น`;
      }
    } else if (currentHour < NIGHT_END_HOUR) {
      if (dateVal === realYesterdayStr) {
        isAllowedDate = true;
      } else if (dateVal === realTodayStr) {
        blockTitle = 'ไม่ได้ห้ามลงล่วงหน้านะจ๊ะ';
        blockMsg = `ตอนนี้กะของคุณคร่อมมาจากเมื่อวาน (${realYesterdayStr}) กรุณาเลือกวันที่ <b>${realYesterdayStr}</b> แทน<br><span class="text-xs text-gray-500">วันใหม่ (${realTodayStr}) ยังไม่ใช่กะของคุณ จะลงได้หลัง ${NIGHT_START_HOUR}:00 น. เป็นต้นไป</span>`;
      } else {
        blockMsg = `กรุณาเลือกวันที่ <b>${realYesterdayStr}</b> (วันที่กะของคุณเริ่ม)`;
      }
    } else {
      blockTitle = `ยังไม่ถึงเวลา${window.shiftLabel(sName)}`;
      blockMsg = `${window.shiftLabel(sName)}เริ่มลงเวลาได้ตั้งแต่ <b>${NIGHT_START_HOUR}:00 น.</b> เป็นต้นไป<br><span class="text-xs text-gray-500">กรุณากลับมาใหม่อีกครั้งเมื่อถึงเวลากะของคุณ</span>`;
    }
  } else {
    if (dateVal === realTodayStr) {
      isAllowedDate = true;
    } else if (dateVal === realYesterdayStr) {
      blockMsg = `กะของคุณไม่อนุญาตให้ย้อนลงเมื่อวาน<br><span class="text-xs text-gray-500">เฉพาะพนักงานกะข้ามคืนเท่านั้นที่ย้อนได้ (เพราะคร่อมวัน)</span>`;
    } else {
      blockMsg = `ลงเวลาได้เฉพาะของ "วันนี้" (${realTodayStr}) เท่านั้น`;
    }
  }
  if (isStaff && !isAllowedDate) {
    window.resetBtn();
    return Swal.fire(blockTitle, blockMsg, 'error');
  }
  let activeTeam = TEAM_LIST[0];
  const dt = document.getElementById('dailyTeam');
  if (dt && dt.value) activeTeam = dt.value; else if (currentUser.team) activeTeam = currentUser.team;
  const myDep = window.normDept(currentUser.department);
  let isOffRoster = false;
  let assignedTeamsStr = '';
  let coverageMap = null;
  const _timeValEarly = document.getElementById('tSlot') ? document.getElementById('tSlot').value : '';
  const _pRoster = Promise.resolve(appDB.from('settings').select('value').eq('key', `duty_roster_${myDep}_${dateVal}_${sName}`).maybeSingle());
  const _pMine = Promise.resolve(appDB.from('schedules').select('*').eq('work_date', dateVal).eq('staff_name', currentUser.username));
  const _pSlot = Promise.resolve(appDB.from('schedules').select('*').eq('work_date', dateVal).eq('shift_name', sName).eq('time_slot', _timeValEarly));
  const _pCfg = typeof window.loadBreakMinRemainCfg === 'function' ? window.loadBreakMinRemainCfg() : Promise.resolve();
  const _pGrp = typeof window.loadBreakWebGroups === 'function' ? window.loadBreakWebGroups() : Promise.resolve();
  window._savePairMap = null;
  if (canPerm('dashboard_bypass_rules')) {
    try {
      const {data: rosterData} = await _pRoster;
      if (rosterData && rosterData.value && typeof window.buildPairMap === 'function') {
        const roster = JSON.parse(rosterData.value);
        window._savePairMap = null; // bypass = ข้ามกฎคู่ด้วย (อ่านเวรแค่เพื่อล็อกเว็บ)
        for (const team in roster) (roster[team] || []).forEach((u => { if (String(u.id) === String(currentUser.id)) activeTeam = team; }));
      }
    } catch (e) {}
  }
  if (!canPerm('dashboard_bypass_rules')) {
    const rosterKey = `duty_roster_${myDep}_${dateVal}_${sName}`;
    const {data: rosterData} = await _pRoster;
    if (rosterData && rosterData.value) {
      const roster = JSON.parse(rosterData.value);
      await _pCfg;
      await _pGrp;
      coverageMap = window.buildCoverageMap(roster, myDep, sName);
      window._savePairMap = typeof window.buildPairMap === 'function' ? window.buildPairMap(roster) : null;
      let allowedTeams = [];
      for (const team in roster) {
        (roster[team] || []).forEach((u => {
          if (String(u.id) === String(currentUser.id)) {
            if (!allowedTeams.includes(team)) allowedTeams.push(team);
            if (u.secondary_team && !allowedTeams.includes(u.secondary_team)) allowedTeams.push(u.secondary_team);
          }
        }));
      }
      if (window.deptMulti(myDep)) {
        try {
          const {data: supRow} = await appDB.from('settings').select('value').eq('key', window.dutyMultiSupKey(myDep, dateVal, sName)).maybeSingle();
          const sups = supRow && supRow.value ? JSON.parse(supRow.value) || {} : {};
          (sups[String(currentUser.id)] || []).forEach((t => {
            if (t && !allowedTeams.includes(t)) allowedTeams.push(t);
          }));
        } catch (e) {}
      }
      if (allowedTeams.length === 0) {
        isOffRoster = true;
        assignedTeamsStr = '(ไม่มีในตารางจัดหน้าที่)';
      } else if (!allowedTeams.includes(activeTeam)) {
        isOffRoster = true;
        assignedTeamsStr = allowedTeams.join('/');
      }
    }
  }
  const {data: _mbRaw} = await _pMine;
  const myBookings = _mbRaw || [];
  const dailyLimit = parseInt(SETTINGS.daily_limit || 2);
  if (myBookings.length >= dailyLimit) {
    window.resetBtn();
    return Swal.fire('ครบโควตา', `คุณลงครบ ${dailyLimit} รอบต่อวันแล้ว`, 'error');
  }
  if (!canPerm('dashboard_bypass_rules') && typeof window.bsrCheckBooking === 'function') {
    const _bk = window.bsrCheckBooking(dateVal, sName, timeVal, myBookings);
    if (!_bk.ok) { window.resetBtn(); return Swal.fire('ลงไม่ได้', _bk.msg, 'warning'); }
  }
  if (!canPerm('dashboard_bypass_rules') && currentUser.check_type !== 'shift' && window.deptIsOps(myDep)) {
    if (!coverageMap) {
      window.resetBtn();
      return Swal.fire({
        icon: 'info',
        title: 'เวรวันนี้ยังไม่ออก',
        text: 'รอหัวหน้าจัดหน้าที่/เวรของกะนี้ก่อน แล้วค่อยลงเวลาพักนะครับ',
        confirmButtonText: 'รับทราบ'
      });
    }
    const _myWebs = coverageMap.combinedOf && coverageMap.combinedOf[currentUser.username] || [];
    if (_myWebs.length === 0) {
      window.resetBtn();
      return Swal.fire({
        icon: 'info',
        title: 'คุณยังไม่ถูกจัดลงเว็บ',
        text: 'เวรของกะนี้ออกแล้ว แต่ไม่มีชื่อคุณในตาราง (เพิ่งสลับกะมา?) — แจ้งหัวหน้าให้จัดคุณลงเว็บก่อนนะครับ',
        confirmButtonText: 'รับทราบ'
      });
    }
  }
  const _slotOpt = select.options[select.selectedIndex];
  if (!_slotOpt || !_slotOpt.value) {
    window.resetBtn();
    return Swal.fire('เตือน', 'กรุณากดเลือกรอบเวลาก่อนบันทึก', 'warning');
  }
  const _gapMin = typeof window.getBreakGapMin === 'function' ? window.getBreakGapMin() : 0;
  const tooClose = myBookings.find((b => b.shift_name === sName && window.isSlotTooClose(b.time_slot, timeVal, _gapMin)));
  if (tooClose) {
    window.resetBtn();
    const gapTxt = window.fmtGapText(_gapMin);
    return Swal.fire(_gapMin > 0 ? 'เว้นระยะไม่พอ' : 'ลงติดกันไม่ได้', _gapMin > 0 ? `ช่วง ${timeVal} ห่างจาก ${tooClose.time_slot} ที่คุณลงไว้ไม่ถึง ${gapTxt} — กรุณาเลือกรอบที่ห่างกว่านี้` : `ช่วง ${timeVal} ต่อเนื่องกับ ${tooClose.time_slot} ที่คุณลงไว้แล้ว — ห้ามควบพักยาว กรุณาเว้นช่วง`, 'error');
  }
  const shiftSuffix = sName.replace('กะ', '');
  const {data: slotBookings} = timeVal === _timeValEarly ? await _pSlot : await appDB.from('schedules').select('*').eq('work_date', dateVal).eq('shift_name', sName).eq('time_slot', timeVal);
  if (currentUser.check_type !== 'shift' && window._savePairMap && typeof window.checkPairRule === 'function') {
    const pr = window.checkPairRule(currentUser.username, window._savePairMap, slotBookings);
    if (!pr.ok) {
      window.resetBtn();
      const lines = pr.problems.map((pb => `<b class="text-red-500">${window.escapeHtml(window.pairRuleText(pb))}</b>`)).join('<br>');
      return Swal.fire({
        icon: 'error',
        title: `ช่วง ${timeVal} ลงไม่ได้`,
        html: `${lines}<br><br><span class="text-xs text-gray-500">หลักและรองของแต่ละเว็บมีโควตาพักพร้อมกันตามจำนวนคน — เลือกช่วงอื่น</span>`
      });
    }
  }
  if (currentUser.check_type !== 'shift' && coverageMap) {
    const cov = window.checkCoverage(currentUser.username, coverageMap, slotBookings);
    if (!cov.ok) {
      window.resetBtn();
      const lines = cov.problems.map((pb => `<b class="text-red-500">${window.escapeHtml(pb.team)}</b> มี ${pb.total} คน พักพร้อมกันได้ ${pb.cap} — ตอนนี้พักอยู่แล้ว <b>${pb.used}</b>`)).join('<br>');
      return Swal.fire({
        icon: 'error',
        title: `ช่วง ${timeVal} เต็มแล้ว`,
        html: `${lines}<br><br><span class="text-xs text-gray-500">เลือกช่วงอื่น หรือรอให้เพื่อนในเว็บกลับจากพักก่อน</span>`
      });
    }
  }
  let rules = [];
  if (coverageMap && currentUser.check_type !== 'shift') {
    const myTeams = coverageMap.combinedOf && coverageMap.combinedOf[currentUser.username] || [];
    myTeams.forEach((team => {
      const members = coverageMap.combined && coverageMap.combined[team] || new Set;
      if (members.size < 2) return;
      const raw = window.getBreakMinRemainRaw(coverageMap.dept, coverageMap.shift, team);
      const cap = raw === null ? Math.min(members.size, window.breakCapByHeadcount(members.size)) : Math.max(0, members.size - raw);
      rules.push({
        team: team,
        members: [ ...members ],
        cap: cap,
        total: members.size,
        min_remain: members.size - cap
      });
    }));
  }
  let error = null, bookedViaRpc = false, rpcRes = null;
  try {
    const r2 = await appDB.rpc('book_break_slot_v2', {
      p_work_date: dateVal,
      p_staff: currentUser.username,
      p_team: activeTeam,
      p_shift: sName,
      p_slot: timeVal,
      p_dept: myDep
    });
    if (r2.error) throw r2.error;
    rpcRes = r2.data;
    bookedViaRpc = true;
  } catch (e2) {
    try {
      const r1 = await appDB.rpc('book_break_slot', {
        p_work_date: dateVal,
        p_staff: currentUser.username,
        p_team: activeTeam,
        p_shift: sName,
        p_slot: timeVal,
        p_dept: myDep,
        p_rules: rules
      });
      if (r1.error) throw r1.error;
      rpcRes = r1.data;
      bookedViaRpc = true;
    } catch (e1) {
      console.warn('book_break_slot RPC ใช้ไม่ได้ → ใช้วิธีเดิม:', e1.message);
    }
  }
  if (bookedViaRpc && rpcRes && rpcRes.ok === false) {
    window.resetBtn();
    if (rpcRes.reason === 'no_roster') return Swal.fire({
      icon: 'info',
      title: 'เวรวันนี้ยังไม่ออก',
      text: 'รอหัวหน้าจัดหน้าที่/เวรของกะนี้ก่อน แล้วค่อยลงเวลาพักนะครับ',
      confirmButtonText: 'รับทราบ'
    });
    if (rpcRes.reason === 'not_in') return Swal.fire({
      icon: 'info',
      title: 'คุณยังไม่ถูกจัดลงเว็บ',
      text: 'เวรของกะนี้ออกแล้ว แต่ไม่มีชื่อคุณในตาราง — แจ้งหัวหน้าให้จัดคุณลงเว็บก่อนนะครับ',
      confirmButtonText: 'รับทราบ'
    });
    if (rpcRes.reason === 'daily') return Swal.fire('ครบโควตา', `คุณลงครบ ${rpcRes.cap} รอบต่อวันแล้ว`, 'error');
    if (rpcRes.reason === 'gap') return Swal.fire('เว้นระยะไม่พอ', `ช่วง ${timeVal} ห่างจากรอบที่คุณลงไว้ไม่ถึง ${window.fmtGapText(rpcRes.min_remain)} — กรุณาเลือกรอบที่ห่างกว่านี้`, 'error');
    if (rpcRes.reason === 'adjacent') return Swal.fire('ลงติดกันไม่ได้', `ช่วง ${timeVal} ต่อเนื่องกับรอบที่คุณลงไว้แล้ว — ห้ามควบพักยาว กรุณาเว้นช่วง`, 'error');
    return Swal.fire({
      icon: 'error',
      title: `ช่วง ${timeVal} เต็มแล้ว`,
      html: `<b class="text-red-500">${window.escapeHtml(rpcRes.team || '')}</b> (ต้องเหลือคนเฝ้า ${rpcRes.min_remain}) มี ${rpcRes.total} คน พักพร้อมกันได้ ${rpcRes.cap} — ตอนนี้พักอยู่แล้ว <b>${rpcRes.used}</b><br><br><span class="text-xs text-gray-500">มีคนกดตัดหน้าไปเมื่อกี้ เลือกช่วงอื่น หรือรอให้เพื่อนกลับจากพักก่อน</span>`
    });
  }
  if (!bookedViaRpc) {
    const r = await appDB.from('schedules').insert([ {
      work_date: dateVal,
      staff_name: currentUser.username,
      team: activeTeam,
      shift_name: sName,
      time_slot: timeVal,
      department: myDep
    } ]);
    error = r.error;
  }
  if (error) {
    window.resetBtn();
    window._lastSaveMsg = error.message;
    Swal.fire('Error', error.message, 'error');
  } else {
    window._lastSaveOk = true;
    if (!window._qrbSilent) Swal.fire({
      icon: 'success',
      title: 'บันทึกสำเร็จ',
      timer: 800,
      showConfirmButton: false
    });
    window.resetBtn();
    if (typeof window._dashInvalidateSlots === 'function') window._dashInvalidateSlots(dateVal);
    if (!window._qrbSilent) window._pickedSlots = [];
    if (typeof logAction === 'function') {
      const _p = isOffRoster ? logAction('ลงผิดเว็บ', `⚠️ ${currentUser.username} ลง "${activeTeam}" แต่หน้าที่จริง = "${assignedTeamsStr}" (${sName} ${timeVal}) [${myDep}]`) : logAction('ลงเวลา', `ลงเวลา ${sName} ${timeVal} (${activeTeam}) [${myDep}]`);
      if (_p && _p.catch) _p.catch((() => {}));
    }
    (async () => {
      try {
        if (typeof refreshTimeSlots === 'function') await refreshTimeSlots();
      } catch (e) {}
      try {
        if (typeof fetchData === 'function') await fetchData();
      } catch (e) {}
    })();
  }
};

window.resetBtn = function() {
  const btn = document.getElementById('btnSave');
  if (btn) {
    btn.disabled = false;
    btn.innerHTML = '<span class="material-icons">save</span> บันทึกข้อมูล';
  }
};

let dashboardSearchTimer;

function filterTableBySpecificTime(time, shiftName) {
  if (currentSpecificTimeFilter && currentSpecificTimeFilter.time === time && currentSpecificTimeFilter.shift === shiftName) {
    return clearSpecificTimeFilter();
  }
  currentSpecificTimeFilter = {
    time: time,
    shift: shiftName
  };
  document.getElementById('clearFilterBtn').classList.remove('hidden');
  if (window._lastSummaryData) updateTableSummary(window._lastSummaryData);
  window.resetSchedPage();
}

function clearSpecificTimeFilter() {
  currentSpecificTimeFilter = null;
  document.getElementById('clearFilterBtn').classList.add('hidden');
  if (window._lastSummaryData) updateTableSummary(window._lastSummaryData);
  window.resetSchedPage();
}

// เรียงตาราง: ช่วงที่ 1→2→3 แล้วตามเวลา (ใช้ทั้งตอนโหลดและตอนอัปเดตเรียลไทม์ ให้ลำดับไม่กระโดด)
window.k36SchedSort = function(a, b) {
  const pOrder = { 'ช่วงที่ 1': 1, 'ช่วงที่ 2': 2, 'ช่วงที่ 3': 3 };
  const oA = pOrder[getPeriodForTime(a.shift_name, a.time_slot)] || 9, oB = pOrder[getPeriodForTime(b.shift_name, b.time_slot)] || 9;
  if (oA !== oB) return oA - oB;
  return String(a.time_slot || '').localeCompare(String(b.time_slot || ''));
};

// กะที่ตารางด้านล่างแสดงได้ (null = ทุกกะ) — ใช้ร่วมกันทั้ง fetchData และเรียลไทม์
// กะประจำ + กะที่ถูกจัดเวรวันนั้น (เดิมเห็นแค่กะประจำ → รอบที่ลงในกะที่ถูกจัดไม่ขึ้น) · กะอิสระ = กะที่เลือกอยู่
window.k36SchedShiftAllow = function() {
  if (typeof canPerm === 'function' && canPerm('dashboard_view_all_shifts')) return null;
  const userShift = window.currentUser && window.currentUser.allowed_shift;
  if (window.isShiftId(userShift)) {
    const ds = window._k36DutyShift, dEl = document.getElementById('wDate');
    const extra = ds && dEl && ds.date === dEl.value && window.isShiftId(ds.shift) && ds.shift !== userShift ? [ ds.shift ] : [];
    return [ userShift, ...extra ];
  }
  const checkedShift = document.querySelector('input[name="shift"]:checked');
  return checkedShift && window.isShiftId(checkedShift.value) ? [ checkedShift.value ] : null;
};

async function fetchData() {
  const dateEl = document.getElementById('wDate');
  const teamEl = document.getElementById('tableTeamFilter');
  if (!dateEl || !teamEl) return;
  const dateVal = dateEl.value;
  const tableTeam = teamEl.value;
  if (!dateVal) return;
  const reqId = window._fetchDataReq = (window._fetchDataReq || 0) + 1;
  await loadAssignmentMapForDate(dateVal);
  if (reqId !== window._fetchDataReq) return;
  updateTableSummary([]);
  const tBody = document.getElementById('dataTableBody');
  if (tBody) tBody.innerHTML = `<tr><td colspan="7" class="text-center py-10 text-gray-400"><span class="animate-spin material-icons text-3xl text-blue-500 mb-2">sync</span><br><b>กำลังดึงข้อมูล...</b></td></tr>`;
  let query = appDB.from('schedules').select('id, work_date, staff_name, team, shift_name, time_slot, department, created_at').eq('work_date', dateVal);
  if (tableTeam !== 'all') {
    query = query.eq('team', tableTeam);
  }
  const _allow = window.k36SchedShiftAllow();
  if (_allow) query = _allow.length === 1 ? query.eq('shift_name', _allow[0]) : query.in('shift_name', _allow);
  const {data: data, error: fdErr} = await query;
  if (reqId !== window._fetchDataReq) return;
  if (fdErr) {
    if (tBody) tBody.innerHTML = `<tr><td colspan="7" class="text-center py-10 text-red-400"><b>โหลดตารางไม่สำเร็จ</b><br><span class="text-xs">${window.escapeHtml(fdErr.message || '')} · กดรีเฟรชอีกครั้ง</span></td></tr>`;
    return;
  }
  if (data) {
    data.sort(window.k36SchedSort);
    globalScheduleData = data;
    const deptFilterForSummary = document.getElementById('summaryDeptFilter') ? document.getElementById('summaryDeptFilter').value : 'all';
    let dataForSummary = data;
    if (deptFilterForSummary !== 'all') {
      dataForSummary = data.filter((i => window.normDept(i.department) === deptFilterForSummary));
    }
    updateTableSummary(dataForSummary);
    renderTableRows(data);
    if (typeof window._myTodayRefresh === 'function') window._myTodayRefresh();
  }
}

let schedRowsPerPage = 20;

let schedCurrentPage = 1;

window.resetSchedPage = function() {
  schedCurrentPage = 1;
  if (typeof globalScheduleData !== 'undefined') renderTableRows(globalScheduleData);
};

window.goSchedPage = function(p) {
  schedCurrentPage = p;
  if (typeof globalScheduleData !== 'undefined') renderTableRows(globalScheduleData);
};

window.setSchedRowsPerPage = function(v) {
  schedRowsPerPage = v === 'all' ? 'all' : parseInt(v);
  schedCurrentPage = 1;
  if (typeof globalScheduleData !== 'undefined') renderTableRows(globalScheduleData);
};

function renderSchedPagination(total, totalPages, from, to) {
  let box = document.getElementById('schedPaginationControls');
  if (!box) {
    const tbody = document.getElementById('dataTableBody');
    if (!tbody) return;
    const wrap = tbody.closest('table') ? tbody.closest('table').parentElement : null;
    if (!wrap) return;
    wrap.insertAdjacentHTML('afterend', `<div id="schedPaginationControls" class="px-4 pb-4 pt-1 flex flex-wrap justify-between items-center gap-3 text-sm text-gray-500 dark:text-gray-400"></div>`);
    box = document.getElementById('schedPaginationControls');
  }
  if (total === 0) {
    box.innerHTML = '';
    return;
  }
  const nums = [];
  const push = p => nums.push(`<button onclick="goSchedPage(${p})" class="min-w-[32px] h-8 px-2 rounded-lg font-bold transition ${p === schedCurrentPage ? 'bg-indigo-600 text-white shadow' : 'bg-gray-100 dark:bg-slate-700 text-slate-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-slate-600'}">${p}</button>`);
  const gap = () => nums.push(`<span class="px-1 text-gray-400">…</span>`);
  if (totalPages <= 7) {
    for (let p = 1; p <= totalPages; p++) push(p);
  } else {
    push(1);
    if (schedCurrentPage > 3) gap();
    for (let p = Math.max(2, schedCurrentPage - 1); p <= Math.min(totalPages - 1, schedCurrentPage + 1); p++) push(p);
    if (schedCurrentPage < totalPages - 2) gap();
    push(totalPages);
  }
  const navBtn = (label, page, disabled) => `<button onclick="goSchedPage(${page})" ${disabled ? 'disabled' : ''}\n            class="px-3 h-8 rounded-lg bg-gray-100 dark:bg-slate-700 text-slate-600 dark:text-gray-300 font-bold transition hover:bg-gray-200 dark:hover:bg-slate-600 disabled:opacity-30 disabled:cursor-not-allowed">${label}</button>`;
  box.innerHTML = `\n        <div class="flex items-center gap-2">\n            <span class="font-bold">แสดง</span>\n            <select onchange="setSchedRowsPerPage(this.value)" class="bg-gray-100 dark:bg-slate-700 border border-gray-300 dark:border-slate-600 text-slate-700 dark:text-white rounded-lg px-2 py-1 outline-none font-bold cursor-pointer">\n                ${[ 20, 50, 100 ].map((n => `<option value="${n}" ${schedRowsPerPage === n ? 'selected' : ''}>${n}</option>`)).join('')}\n                <option value="all" ${schedRowsPerPage === 'all' ? 'selected' : ''}>ทั้งหมด</option>\n            </select>\n            <span class="whitespace-nowrap">คน/หน้า · รายการที่ <b class="text-slate-700 dark:text-gray-200">${from}-${to}</b> จาก <b class="text-slate-700 dark:text-gray-200">${total}</b></span>\n        </div>\n        ${totalPages > 1 ? `\n        <div class="flex items-center gap-1.5 flex-wrap">\n            ${navBtn('◀', schedCurrentPage - 1, schedCurrentPage === 1)}\n            ${nums.join('')}\n            ${navBtn('▶', schedCurrentPage + 1, schedCurrentPage >= totalPages)}\n        </div>` : ''}\n    `;
}

function renderTableRows(data) {
  const periodEl = document.getElementById('periodFilter');
  const filterVal = periodEl ? periodEl.value : 'all';
  const searchEl = document.getElementById('tableSearch');
  const searchName = searchEl ? searchEl.value.toLowerCase() : '';
  const deptFilterEl = document.getElementById('tableDeptFilter');
  const deptFilterVal = deptFilterEl ? deptFilterEl.value : 'all';
  const shiftFilterEl = document.getElementById('tableShiftFilter');
  const shiftFilterVal = shiftFilterEl ? shiftFilterEl.value : 'all';
  const box = document.getElementById('dataTableBody');
  if (!box) return;
  box.innerHTML = '';
  let filteredData = data;
  if (filterVal !== 'all') filteredData = filteredData.filter((item => getPeriodForTime(item.shift_name, item.time_slot) === filterVal));
  if (searchName) filteredData = filteredData.filter((i => i.staff_name.toLowerCase().includes(searchName)));
  if (deptFilterVal !== 'all') {
    filteredData = filteredData.filter((i => window.normDept(i.department) === deptFilterVal));
  }
  if (typeof shiftFilterVal !== 'undefined' && shiftFilterVal !== 'all') {
    filteredData = filteredData.filter((i => i.shift_name === shiftFilterVal));
  }
  if (currentSpecificTimeFilter) {
    filteredData = filteredData.filter((i => i.time_slot === currentSpecificTimeFilter.time && i.shift_name === currentSpecificTimeFilter.shift));
  }
  if (filteredData.length === 0) {
    box.innerHTML = `<tr><td colspan="7" class="text-center py-8 text-gray-400">ไม่พบข้อมูล</td></tr>`;
    renderSchedPagination(0, 0, 0, 0);
    return;
  }
  const total = filteredData.length;
  const perPage = schedRowsPerPage === 'all' ? total : schedRowsPerPage;
  const totalPages = Math.max(1, Math.ceil(total / perPage));
  if (schedCurrentPage > totalPages) schedCurrentPage = totalPages;
  if (schedCurrentPage < 1) schedCurrentPage = 1;
  const from = (schedCurrentPage - 1) * perPage;
  const pageData = filteredData.slice(from, from + perPage);
  renderSchedPagination(total, totalPages, from + 1, from + pageData.length);
  let htmlContent = '';
  pageData.forEach((i => {
    const periodName = getPeriodForTime(i.shift_name, i.time_slot);
    let displayPeriod = periodName || '<span class="material-icons text-[12px] animate-spin">sync</span>';
    let pClass = 'text-gray-500 border-transparent';
    if (periodName === 'ช่วงที่ 1') pClass = 'text-green-600 dark:text-green-400 border-current'; else if (periodName === 'ช่วงที่ 2') pClass = 'text-orange-500 dark:text-orange-400 border-current'; else if (periodName === 'ช่วงที่ 3') pClass = 'text-purple-600 dark:text-purple-400 border-current'; else if (!periodName) pClass = 'text-gray-400 border-gray-400/50 border-dashed bg-gray-100 dark:bg-slate-800';
    const canDelete = canPerm('schedule_delete_any') || i.staff_name === currentUser.username;
    let delBtn = canDelete ? `<button onclick="delSch(${i.id}, '${i.shift_name}')" class="text-red-500 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300 p-2 rounded-lg bg-red-50 dark:bg-red-900/30 transition"><span class="material-icons text-lg">delete</span></button>` : '';
    const deptColor = window.deptMode(i.department) === 'od' ? 'bg-pink-100 text-pink-700' : 'bg-blue-100 text-blue-700';
    htmlContent += `<tr class="border-b dark:border-slate-700 hover:bg-gray-50 dark:hover:bg-slate-700/50">\n            <td class="px-6 py-4 w-32 text-center"><div class="flex justify-center"><span class="${pClass} font-extrabold text-sm border px-2 py-0.5 rounded-full whitespace-nowrap flex items-center justify-center min-w-[60px] min-h-[28px]">${displayPeriod}</span></div></td>\n            <td class="px-6 py-4 font-bold text-slate-700 dark:text-gray-200">${window.escapeHtml(i.staff_name)}</td>\n            <td class="px-6 py-4">\n                <div class="flex items-center gap-1 flex-wrap">\n                    <span class="px-2 py-1 rounded bg-indigo-100 text-indigo-800 text-xs font-bold">${window.escapeHtml(i.team || '-')}</span>\n                    <span class="text-[9px] font-bold px-1.5 py-0.5 rounded ${deptColor}">${window.deptLabel(i.department)}</span>\n                    ${(() => {
      const assigned = globalAssignmentMap[`${i.staff_name}|${i.shift_name}`];
      if (assigned) {
        if (assigned.includes(i.team)) return '';
        return `<span class="text-[9px] font-extrabold px-1.5 py-0.5 rounded bg-red-500 text-white animate-pulse shadow-sm" title="ควรลง: ${assigned.join('/')}">⚠️ ผิดเว็บ! (ควร: ${assigned.join('/')})</span>`;
      }
      const dept = window.normDept(i.department);
      const deptShiftKey = `${dept}|${i.shift_name}`;
      if (globalRosterDeptShiftSet.has(deptShiftKey)) {
        return `<span class="text-[9px] font-extrabold px-1.5 py-0.5 rounded bg-orange-500 text-white animate-pulse shadow-sm" title="ไม่มีรายชื่อในตารางจัดหน้าที่กะนี้">⚠️ ไม่มีในตารางหน้าที่!</span>`;
      }
      return '';
    })()}\n                </div>\n            </td>\n            <td class="px-6 py-4"><span class="px-3 py-1 rounded-full text-xs font-bold bg-gray-200 text-slate-700 dark:bg-slate-600 dark:text-white" style="white-space:nowrap">${i.shift_name}</span></td>\n            <td class="px-6 py-4 font-mono text-base text-slate-700 dark:text-gray-300" style="white-space:nowrap">${window.escapeHtml(i.time_slot)}</td>\n            <td class="px-6 py-4" style="white-space:nowrap">${(() => {
      if (!i.created_at) return '<span class="text-gray-500 text-xs">-</span>';
      const d = new Date(i.created_at);
      const hh = String(d.getHours()).padStart(2, '0'), mm = String(d.getMinutes()).padStart(2, '0'), ss = String(d.getSeconds()).padStart(2, '0');
      const dd = `${d.getDate()}/${d.getMonth() + 1}`;
      return `<span class="font-mono text-sm text-emerald-600 dark:text-emerald-400 font-bold">${hh}:${mm}:${ss}</span> <span class="text-[10px] text-gray-500">(${dd})</span>`;
    })()}</td>\n            <td class="px-6 py-4 text-center">${delBtn}</td>\n        </tr>`;
  }));
  if (box) box.innerHTML = htmlContent;
}

function updateTableSummary(data) {
  window._lastSummaryData = data;
  const container = document.getElementById('tableSummary');
  if (!container) return;
  container.innerHTML = '';
  const counts = {};
  data.forEach((item => {
    const key = `${item.shift_name}|${item.time_slot}`;
    counts[key] = (counts[key] || 0) + 1;
  }));
  let shiftsToShow = window.ACTIVE_SHIFTS_CONFIG_DYN;
  const canViewAllShifts = canPerm('dashboard_view_all_shifts');
  if (!canViewAllShifts) {
    const userShift = currentUser.allowed_shift;
    if (!userShift || userShift === 'all') {
      const checkedShift = document.querySelector('input[name="shift"]:checked');
      if (checkedShift && window.ACTIVE_SHIFTS_CONFIG_DYN.includes(checkedShift.value)) {
        shiftsToShow = [ checkedShift.value ];
      }
    } else if (window.ACTIVE_SHIFTS_CONFIG_DYN.includes(userShift)) {
      shiftsToShow = [ userShift ];
    }
  }
  const pColors = {
    'ช่วงที่ 1': 'bg-green-50 dark:bg-green-900/30 border-green-200 dark:border-green-700',
    'ช่วงที่ 2': 'bg-orange-50 dark:bg-orange-900/30 border-orange-200 dark:border-orange-700',
    'ช่วงที่ 3': 'bg-purple-50 dark:bg-purple-900/30 border-purple-200 dark:border-purple-700'
  };
  const pTextColors = {
    'ช่วงที่ 1': 'text-green-700 dark:text-green-300',
    'ช่วงที่ 2': 'text-orange-700 dark:text-orange-300',
    'ช่วงที่ 3': 'text-purple-700 dark:text-purple-300'
  };
  let html = '<div class="flex flex-col gap-6 w-full">';
  shiftsToShow.forEach((shift => {
    if (!SHIFT_GROUPS[shift]) return;
    const shiftSpecificData = data.filter((d => d.shift_name === shift));
    const uniquePeople = new Set(shiftSpecificData.map((item => item.staff_name)));
    const shiftTotal = uniquePeople.size;
    html += `<div class="bg-white/50 dark:bg-slate-700/50 rounded-lg p-3 border border-slate-200 dark:border-slate-600">\n            <div class="font-bold text-sm text-blue-600 dark:text-blue-300 mb-3 border-b border-slate-300 dark:border-slate-500 pb-1 flex justify-between items-center">\n                <span>${shift}</span>\n                <span class="bg-white dark:bg-slate-800 px-2 py-0.5 rounded-full text-xs border border-blue-200 dark:border-blue-800 shadow-sm text-slate-600 dark:text-slate-300">\n                    รวม <span class="text-blue-600 dark:text-blue-400 font-extrabold text-sm">${shiftTotal}</span> คน\n                </span>\n            </div>\n            <div class="grid grid-cols-1 md:grid-cols-3 gap-3">`;
    for (const [periodName, timeSlots] of Object.entries(SHIFT_GROUPS[shift])) {
      const colClass = pColors[periodName] || 'bg-gray-50 dark:bg-gray-800';
      const textClass = pTextColors[periodName] || 'text-gray-500';
      html += `<div class="flex flex-col gap-2 p-2 rounded border ${colClass}"><span class="text-[11px] font-extrabold uppercase text-center ${textClass} mb-1">${periodName}</span>`;
      timeSlots.forEach((t => {
        const count = counts[`${shift}|${t}`] || 0;
        const isActive = currentSpecificTimeFilter && currentSpecificTimeFilter.time === t && currentSpecificTimeFilter.shift === shift;
        const btnClass = count === 0 ? 'btn-slot-empty' : isActive ? 'btn-slot-active' : 'btn-slot-filled';
        html += `<button onclick="filterTableBySpecificTime('${t}', '${shift}')" class="text-[12px] px-3 py-1.5 rounded border transition flex justify-between items-center shadow-sm w-full group ${btnClass}"><span class="font-mono">${t}</span><span class="font-bold text-[11px]">${count}</span></button>`;
      }));
      html += `</div>`;
    }
    html += `</div></div>`;
  }));
  html += '</div>';
  container.innerHTML = html;
}

async function delSch(id, shiftName) {
  const timeCheck = checkBookingTime(shiftName);
  if (!timeCheck.allowed) {
    return Swal.fire('ลบไม่ได้', timeCheck.msg, 'error');
  }
  const {data: item} = await appDB.from('schedules').select('*').eq('id', id).single();
  if (!item) return Swal.fire('ไม่พบรายการ', 'รายการนี้อาจถูกลบไปแล้ว', 'info');
  const isOwn = String(item.staff_name || '').toLowerCase() === String(currentUser.username || '').toLowerCase();
  if (isOwn && !window.sysIsAdmin() && typeof window.bsrCheckCancel === 'function') { const _c = window.bsrCheckCancel(item); if (!_c.ok) return Swal.fire('ยกเลิกไม่ได้', _c.msg, 'warning'); }
  if (!isOwn && !window.sysIsAdmin()) return Swal.fire('ไม่มีสิทธิ์', 'ลบได้เฉพาะรายการของตัวเองครับ', 'error');
  Swal.fire({
    title: 'ยืนยันการลบ?',
    text: "ต้องการลบรายการนี้ใช่ไหม",
    icon: 'warning',
    showCancelButton: true,
    confirmButtonColor: '#d33',
    confirmButtonText: 'ลบเลย!',
    cancelButtonText: 'ยกเลิก'
  }).then((async result => {
    if (result.isConfirmed) {
      Swal.fire({
        title: 'กำลังลบ...',
        allowOutsideClick: false,
        didOpen: () => Swal.showLoading()
      });
      const {data: delRows, error: error} = await appDB.from('schedules').delete().eq('id', id).select('id');
      if (error) {
        Swal.fire('Error', error.message, 'error');
        return;
      }
      if (Array.isArray(delRows) && delRows.length === 0) {
        Swal.fire('ลบไม่สำเร็จ', 'ฐานข้อมูลไม่ยอมลบรายการนี้ (อาจไม่มีสิทธิ์ หรือถูกลบไปแล้ว)', 'error');
        if (typeof fetchData === 'function') fetchData();
        return;
      }
      if (item) await logAction('ลบรายการ', `ลบรายการของ ${item.staff_name} (${item.shift_name} ${item.time_slot})`);
      Swal.fire('ลบสำเร็จ!', '', 'success');
      if (typeof window._dashInvalidateSlots === 'function') window._dashInvalidateSlots(item && item.work_date);
      await refreshTimeSlots();
      await fetchData();
      if (typeof initQuickRebook === 'function') initQuickRebook();
    }
  }));
}

async function logAction(action, detail) {
  await appDB.from('system_logs').insert([ {
    action_type: action,
    performed_by: currentUser.username,
    target_details: detail
  } ]);
}

async function refreshAdminData() {
  const btn = document.querySelector('button[onclick="refreshAdminData()"] span');
  if (btn) btn.classList.add('animate-spin');
  const isAdmin = canPerm('admin');
  const tasks = [ fetchUsers(), loadSettings() ];
  if (isAdmin) tasks.push(fetchIndividualTasks());
  await Promise.all(tasks);
  if (typeof populateAdminDeptSelects === 'function') populateAdminDeptSelects();
  if (typeof renderQuotaSettings === 'function') renderQuotaSettings();
  if (typeof populateTeamSelects === 'function') populateTeamSelects();
  if (typeof renderOperatingHours === 'function') renderOperatingHours();
  if (typeof renderTeamList === 'function') renderTeamList();
  if (typeof renderDeptList === 'function') renderDeptList();
  setTimeout((() => {
    if (btn) btn.classList.remove('animate-spin');
  }), 800);
}

window.updateCheckType = async function(btn, id, currentType) {
  if (!window.sysRequireAdmin()) return;
  const newType = currentType === 'shift' ? 'team' : 'shift';
  const {error: error} = await appDB.from('users').update({
    check_type: newType
  }).eq('id', id);
  if (error) {
    return Swal.fire('เกิดข้อผิดพลาด', error.message, 'error');
  }
  btn.innerText = newType === 'shift' ? 'เน้นกะ' : 'เน้นทีม';
  btn.className = `text-[10px] px-2 py-1 rounded-md font-bold hover:opacity-80 border shadow-inner transition ${newType === 'shift' ? 'bg-fuchsia-900/40 text-fuchsia-400 border-fuchsia-800/50' : 'bg-emerald-900/40 text-emerald-400 border-emerald-800/50'}`;
  btn.setAttribute('onclick', `updateCheckType(this, ${id}, '${newType}')`);
  const user = GLOBAL_USER_LIST.find((u => u.id === id));
  if (user) user.check_type = newType;
  const Toast = Swal.mixin({
    toast: true,
    position: 'top-end',
    showConfirmButton: false,
    timer: 1e3
  });
  Toast.fire({
    icon: 'success',
    title: `เปลี่ยนเป็น${newType === 'shift' ? 'เน้นกะ' : 'เน้นทีม'}แล้ว`
  });
};

window.updateUserTeam = async function(id, currentTeam) {
  if (!window.sysRequireAdmin()) return;
  let options = {};
  TEAM_LIST.forEach((t => options[t] = t));
  options[''] = 'อิสระ (ไม่สังกัดทีม)';
  const {value: team} = await Swal.fire({
    title: 'เปลี่ยนทีมสังกัด',
    input: 'select',
    inputOptions: options,
    inputValue: currentTeam || '',
    showCancelButton: true,
    confirmButtonText: 'บันทึก',
    cancelButtonText: 'ยกเลิก',
    customClass: {
      popup: 'dark:bg-slate-800 dark:text-white'
    }
  });
  if (team !== undefined) {
    Swal.fire({
      title: 'กำลังย้ายทีม...',
      didOpen: () => Swal.showLoading()
    });
    const {error: tmErr} = await appDB.from('users').update({
      team: team || null
    }).eq('id', id);
    if (tmErr) return Swal.fire('ย้ายทีมไม่สำเร็จ', tmErr.message, 'error');
    fetchUsers();
    const Toast = Swal.mixin({
      toast: true,
      position: 'top-end',
      showConfirmButton: false,
      timer: 1e3
    });
    Toast.fire({
      icon: 'success',
      title: 'เปลี่ยนทีมเรียบร้อย'
    });
  }
};

window.updateUserShift = async function(selectEl, id, newShift) {
  if (!window.sysRequireAdmin()) return;
  selectEl.classList.remove('text-orange-400', 'text-blue-400', 'text-purple-400', 'text-gray-400');
  selectEl.classList.add(window.isShiftId(newShift) ? window.shiftTextClass(newShift).replace('-500', '-400') : 'text-gray-400');
  const user = GLOBAL_USER_LIST.find((u => String(u.id) === String(id)));
  const prevShift = user ? user.allowed_shift : null;
  if (user) user.allowed_shift = newShift;
  if (typeof fastRecalculateStats === 'function') fastRecalculateStats();
  if (currentUser && String(currentUser.id) === String(id)) {
    currentUser.allowed_shift = newShift;
    sessionStorage.setItem('user_platinum_plus', JSON.stringify(currentUser));
    if (typeof renderShiftButtons === 'function') {
      renderShiftButtons(newShift);
    }
    if (typeof fetchData === 'function') {
      fetchData();
    }
  }
  const {error: error} = await appDB.from('users').update({
    allowed_shift: newShift
  }).eq('id', id);
  if (error) {
    console.error("Shift Update Error:", error);
    if (user) {
      user.allowed_shift = prevShift;
      if (currentUser && String(currentUser.id) === String(id)) {
        currentUser.allowed_shift = prevShift;
        sessionStorage.setItem('user_platinum_plus', JSON.stringify(currentUser));
        if (typeof renderShiftButtons === 'function') renderShiftButtons(prevShift);
        if (typeof fetchData === 'function') fetchData();
      }
      if (typeof fastRecalculateStats === 'function') fastRecalculateStats();
      window.renderUserTableDirectly();
    }
    return Swal.fire('เกิดข้อผิดพลาด', 'ไม่สามารถบันทึกกะลงฐานข้อมูลได้', 'error');
  }
  const Toast = Swal.mixin({
    toast: true,
    position: 'top-end',
    showConfirmButton: false,
    timer: 1e3
  });
  Toast.fire({
    icon: 'success',
    title: 'อัปเดตกะเรียบร้อย'
  });
};

function toggleSelectAll(source) {
  document.querySelectorAll('.user-check').forEach((cb => cb.checked = source.checked));
  window._udSyncChecks();
}

async function moveSelectedUsers() {
  if (!window.sysRequireAdmin()) return;
  const target = document.getElementById('moveTargetShift').value;
  if (!target) return Swal.fire('!', 'เลือกกะปลายทางก่อน', 'warning');
  const ids = window._udPicked();
  if (ids.length === 0) return Swal.fire('!', 'เลือกพนักงานก่อน', 'warning');
  Swal.fire({
    title: 'ยืนยันการย้ายกะ?',
    text: `ต้องการย้าย ${ids.length} คน ไปยัง "${target}" ใช่หรือไม่?`,
    icon: 'question',
    showCancelButton: true,
    confirmButtonColor: '#3b82f6',
    cancelButtonColor: '#d33',
    confirmButtonText: 'ยืนยัน ย้ายเลย!',
    cancelButtonText: 'ยกเลิก'
  }).then((async result => {
    if (result.isConfirmed) {
      Swal.fire({
        title: 'กำลังดำเนินการ...',
        allowOutsideClick: false,
        didOpen: () => Swal.showLoading()
      });
      const {data: shRows, error: shErr} = await appDB.from('users').update({
        allowed_shift: target
      }).in('id', ids).select('id');
      if (shErr) return Swal.fire('ย้ายกะไม่สำเร็จ', shErr.message, 'error');
      const nSh = Array.isArray(shRows) ? shRows.length : ids.length;
      await logAction('ย้ายกะ', `ย้าย ${nSh} คน ไป ${target}`);
      window._udClearChecks();
      fetchUsers();
      if (nSh < ids.length) Swal.fire('ย้ายได้บางส่วน', `ย้ายสำเร็จ ${nSh}/${ids.length} คน (บางคนอาจไม่มีสิทธิ์แก้)`, 'warning'); else Swal.fire({
        title: 'สำเร็จ!',
        text: 'ย้ายกะพนักงานเรียบร้อยแล้ว',
        icon: 'success',
        confirmButtonText: 'ตกลง'
      });
    }
  }));
}

async function moveSelectedUsersTeam() {
  if (!window.sysRequireAdmin()) return;
  const target = document.getElementById('moveTargetTeam').value;
  const ids = window._udPicked();
  if (ids.length === 0) return Swal.fire('!', 'เลือกพนักงานก่อน', 'warning');
  Swal.fire({
    title: 'ยืนยันการย้ายทีม?',
    text: target ? `ต้องการย้าย ${ids.length} คน ไปยังทีม "${target}" ใช่หรือไม่?` : `ต้องการเอา ${ids.length} คน ออกจากทีม (ไม่สังกัดทีม) ใช่หรือไม่?`,
    icon: 'question',
    showCancelButton: true,
    confirmButtonColor: '#0d9488',
    cancelButtonColor: '#d33',
    confirmButtonText: 'ยืนยัน ย้ายเลย!',
    cancelButtonText: 'ยกเลิก'
  }).then((async result => {
    if (result.isConfirmed) {
      Swal.fire({
        title: 'กำลังดำเนินการ...',
        allowOutsideClick: false,
        didOpen: () => Swal.showLoading()
      });
      const {data: tRows, error: tErr} = await appDB.from('users').update({
        team: target || null
      }).in('id', ids).select('id');
      if (tErr) return Swal.fire('ย้ายทีมไม่สำเร็จ', tErr.message, 'error');
      const nTm = Array.isArray(tRows) ? tRows.length : ids.length;
      await logAction('ย้ายทีม', target ? `ย้าย ${nTm} คน ไปทีม ${target}` : `เอา ${nTm} คน ออกจากทีม`);
      window._udClearChecks();
      fetchUsers();
      if (nTm < ids.length) Swal.fire('ย้ายได้บางส่วน', `ย้ายสำเร็จ ${nTm}/${ids.length} คน (บางคนอาจไม่มีสิทธิ์แก้)`, 'warning'); else Swal.fire({
        title: 'สำเร็จ!',
        text: 'ย้ายทีมพนักงานเรียบร้อยแล้ว',
        icon: 'success',
        confirmButtonText: 'ตกลง'
      });
    }
  }));
}

async function deleteSelectedUsers(onlyId) {
  if (!window.sysRequireAdmin()) return;
  const ids = onlyId != null ? [ String(onlyId) ] : window._udPicked();
  const names = ids.map((id => (window.GLOBAL_USER_LIST.find((u => String(u.id) === id)) || {}).username || id));
  if (ids.length === 0) return Swal.fire('!', 'เลือกรายชื่อก่อน', 'warning');
  if (currentUser && ids.includes(String(currentUser.id))) return Swal.fire('ลบตัวเองไม่ได้', 'มีบัญชีของคุณเองอยู่ในรายการที่เลือก เอาติ๊กออกก่อน (ถ้าจะลบจริง ให้ผู้ดูแลคนอื่นลบให้)', 'warning');
  Swal.fire({
    title: 'ยืนยันการลบ?',
    html: `<div>ลบ <b style="color:#f87171">${ids.length} คน</b> นี้ถาวร กู้คืนไม่ได้</div><div style="max-height:40vh;overflow:auto;margin-top:10px;text-align:left;border:1px solid var(--k-line);border-radius:10px;background:var(--k-sunk)">${names.map(((n, i) => `<div style="display:flex;align-items:center;gap:10px;padding:7px 12px;${i ? 'border-top:1px solid var(--k-line);' : ''}"><span style="flex:none;width:26px;text-align:right;font-size:12px;font-weight:800;color:var(--k-mute);font-variant-numeric:tabular-nums">${i + 1}</span><b style="color:var(--k-tx-strong)">${window.escapeHtml(n)}</b></div>`)).join('')}</div>`,
    icon: 'warning',
    showCancelButton: true,
    confirmButtonColor: '#d33',
    confirmButtonText: 'ลบเลย',
    cancelButtonText: 'ยกเลิก'
  }).then((async result => {
    if (result.isConfirmed) {
      Swal.fire({
        title: 'กำลังลบ...',
        allowOutsideClick: false,
        didOpen: () => Swal.showLoading()
      });
      const {data: dRows, error: dErr} = await appDB.from('users').delete().in('id', ids).select('id');
      if (dErr) return Swal.fire('ลบไม่สำเร็จ', dErr.message, 'error');
      const nDel = Array.isArray(dRows) ? dRows.length : ids.length;
      const goneIds = Array.isArray(dRows) ? dRows.map((r => String(r.id))) : ids;
      try {
        await window.forceLogoutUsers(goneIds.map((id => ({ id: id, username: names[ids.indexOf(id)] }))));
      } catch (e) {
        console.warn('[deleteSelectedUsers] force logout', e);
      }
      await logAction('ลบพนักงาน', `ลบพนักงาน ${nDel} คน: ${names.join(', ')}`);
      window._udClearChecks();
      fetchUsers();
      if (nDel < ids.length) Swal.fire('ลบได้บางส่วน', `ลบสำเร็จ ${nDel}/${ids.length} คน (บางคนอาจไม่มีสิทธิ์ลบ)`, 'warning'); else Swal.fire('ลบสำเร็จ', 'ลบรายชื่อเรียบร้อยแล้ว', 'success');
    }
  }));
}

window.searchEmployee = function() {
  window._udOnly = false;
  userCurrentPage = 1;
  window.renderUserTableDirectly();
};

