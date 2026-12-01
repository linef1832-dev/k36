window._swXXw = async function(q) {
  const r = await q;
  if (r && r.error) window._swXXErr = r.error;
  return r;
};

window.openSwapUserMenu = function(userId, dayIndex, direction) {
  const isGlobalAdmin = canPerm('swap_manage');
  const canManageSwap = isGlobalAdmin || typeof window.hasUserPerm === 'function' && window.hasUserPerm('swap_manage');
  if (!canManageSwap) {
    Swal.fire({
      icon: 'error',
      title: 'ไม่มีสิทธิ์',
      text: 'เฉพาะ Admin เท่านั้นที่กำหนดการสลับกะได้',
      confirmButtonColor: '#ef4444'
    });
    return;
  }
  const sourcePlan = generatedSwapPlan[dayIndex];
  if (!sourcePlan) return;
  const sourceArray = direction === 'MtoN' ? sourcePlan.morningToNight : sourcePlan.nightToMorning;
  const user = sourceArray.find((u => String(u.id) === String(userId)));
  if (!user) return;
  const inputOptions = {};
  generatedSwapPlan.forEach(((plan, i) => {
    const displayDate = new Date(plan.targetDate).toLocaleDateString('th-TH', {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
    const tag = i === dayIndex ? ' (ปัจจุบัน)' : '';
    inputOptions[`day:${i}`] = `🗓️ คิวที่ ${plan.dayNumber} - ${displayDate}${tag}`;
  }));
  inputOptions['exclude'] = '❌ ไม่ต้องสลับกะ (อยู่กะเดิม)';
  const _pr = currentSwapPair || window.swapCurrentPair();
  const directionLabel = direction === 'MtoN' ? `${_pr.fromLabel} → ${_pr.toLabel}` : `${_pr.toLabel} → ${_pr.fromLabel}`;
  Swal.fire({
    title: `จัดการ ${user.username}`,
    text: `ประเภทปัจจุบัน: ${directionLabel}`,
    input: 'select',
    inputOptions: inputOptions,
    inputValue: `day:${dayIndex}`,
    showCancelButton: true,
    confirmButtonText: 'ยืนยัน',
    cancelButtonText: 'ยกเลิก',
    confirmButtonColor: '#3b82f6'
  }).then((result => {
    if (!result.isConfirmed || !result.value) return;
    const val = result.value;
    if (val === 'exclude') {
      moveSwapUserToExclude(userId, dayIndex, direction);
    } else if (val.startsWith('day:')) {
      const toDayIndex = parseInt(val.substring(4), 10);
      if (toDayIndex === dayIndex) return;
      moveSwapUserToDay(userId, dayIndex, toDayIndex, direction);
    }
  }));
};

window.moveSwapUserToDay = function(userId, fromDayIndex, toDayIndex, direction) {
  const targetPlan = generatedSwapPlan[toDayIndex];
  const sourcePlan = generatedSwapPlan[fromDayIndex];
  if (!targetPlan || !sourcePlan) return;
  const userLeaves = window.globalUserLeaves ? window.globalUserLeaves[userId] || new Set : new Set;
  const targetDateStr = targetPlan.targetDate;
  const _realDir = window._swListDir(direction);
  const hasConflict = hasSwapLeaveConflict(targetDateStr, _realDir, userLeaves);
  if (hasConflict) {
    Swal.fire({
      icon: 'warning',
      title: 'ย้ายไม่ได้!',
      text: getSwapConflictMsg(_realDir),
      confirmButtonColor: '#f59e0b'
    });
    return;
  }
  const sourceArray = direction === 'MtoN' ? sourcePlan.morningToNight : sourcePlan.nightToMorning;
  const userIndex = sourceArray.findIndex((u => String(u.id) === String(userId)));
  if (userIndex < 0) return;
  const userObj = sourceArray.splice(userIndex, 1)[0];
  const targetArray = direction === 'MtoN' ? targetPlan.morningToNight : targetPlan.nightToMorning;
  targetArray.push(userObj);
  window.renderSwapPlanPreviewUI();
};

window.moveSwapUserToExclude = function(userId, fromDayIndex, direction) {
  const sourcePlan = generatedSwapPlan[fromDayIndex];
  if (!sourcePlan) return;
  const sourceArray = direction === 'MtoN' ? sourcePlan.morningToNight : sourcePlan.nightToMorning;
  const userIndex = sourceArray.findIndex((u => String(u.id) === String(userId)));
  if (userIndex < 0) return;
  const userObj = sourceArray.splice(userIndex, 1)[0];
  if (direction === 'MtoN') {
    if (!excludeMList.some((e => e.id === userObj.id))) excludeMList.push(userObj);
    renderExcludeTags('from');
  } else {
    if (!excludeNList.some((e => e.id === userObj.id))) excludeNList.push(userObj);
    renderExcludeTags('to');
  }
  window.renderSwapPlanPreviewUI();
  Swal.fire({
    icon: 'success',
    title: 'อัปเดตแล้ว',
    text: `${userObj.username} จะอยู่กะเดิม ไม่ต้องสลับกะ`,
    timer: 1500,
    showConfirmButton: false
  });
};

window.openAddMissingSwap = async function() {
  const isGlobalAdmin = canPerm('swap_manage');
  const canManageSwap = isGlobalAdmin || typeof window.hasUserPerm === 'function' && window.hasUserPerm('swap_manage');
  if (!canManageSwap) {
    Swal.fire({
      icon: 'error',
      title: 'ไม่มีสิทธิ์',
      text: 'เฉพาะ Admin เท่านั้นที่ใช้ได้',
      confirmButtonColor: '#ef4444'
    });
    return;
  }
  if (!GLOBAL_USER_LIST || GLOBAL_USER_LIST.length === 0) {
    if (typeof fetchUsers === 'function') await fetchUsers();
  }
  const existingUserIds = new Set;
  for (const id in window._swapScheduleTasks || {}) {
    const task = window._swapScheduleTasks[id];
    if (task.status === 'completed') continue;
    let p = {};
    try {
    window._swXXErr = null;
      p = typeof task.payload === 'string' ? JSON.parse(task.payload) : task.payload || {};
    } catch (e) {}
    if (p.user_id) existingUserIds.add(String(p.user_id));
  }
  const eligibleUsers = GLOBAL_USER_LIST.filter((u => {
    if (existingUserIds.has(String(u.id))) return false;
    if (!window.isShiftId(u.allowed_shift)) return false;
    const uDept = window.normDept(u.department);
    if (activeSwapDeptFilter === 'TRAINER') return window.deptIsTrainer(uDept);
    if (activeSwapDeptFilter !== 'ALL') return uDept === activeSwapDeptFilter;
    return true;
  }));
  if (eligibleUsers.length === 0) {
    return Swal.fire({
      icon: 'info',
      title: 'ไม่มีพนักงานให้เพิ่ม',
      text: 'พนักงานทุกคนในแผนกนี้มีรายการสลับกะอยู่แล้ว'
    });
  }
  eligibleUsers.sort(((a, b) => a.username.localeCompare(b.username)));
  const today = getTodayStrLocal();
  const userOpts = eligibleUsers.map((u => {
    const dept = window.normDept(u.department);
    const shiftShort = (u.allowed_shift || '').replace('กะ', '');
    return `<option value="${u.id}">${window.escapeHtml(u.username)} [${dept} | ${shiftShort}]</option>`;
  })).join('');
  const result = await Swal.fire({
    title: 'เพิ่มพนักงานที่ตกหล่น',
    html: `\n            <div style="text-align:left">\n                <label style="font-size:12px; font-weight:bold; color:var(--k-mute3); display:block; margin-bottom:4px;">เลือกพนักงาน:</label>\n                <select id="addSwapUser" class="swal2-select" style="width:100%; margin: 0 0 12px; display:block;">\n                    <option value="">-- กรุณาเลือก --</option>\n                    ${userOpts}\n                </select>\n\n                <label style="font-size:12px; font-weight:bold; color:var(--k-mute3); display:block; margin-bottom:4px;">ประเภท:</label>\n                <select id="addSwapAction" class="swal2-select" style="width:100%; margin: 0 0 12px; display:block;">\n                    <option value="swap">✨ สลับไปกะตรงข้าม</option>\n                    <option value="to">➡️ เปลี่ยนไปกะที่เลือก</option>\n                    <option value="stay">⏸️ ไม่สลับ (อยู่กะเดิม)</option>\n                </select>\n                <div id="addSwapToWrap" style="display:none">\n                    <label style="font-size:12px; font-weight:bold; color:var(--k-mute3); display:block; margin-bottom:4px;">กะปลายทาง:</label>\n                    <select id="addSwapTo" class="swal2-select" style="width:100%; margin: 0 0 12px; display:block;">${window.shiftOptionsHtml('swap')}</select>\n                </div>\n                <label id="addSwapXXWrap" style="display:flex; align-items:center; gap:8px; font-size:12px; font-weight:bold; color:var(--k-tx2); margin:0 0 12px; cursor:pointer;">\n                    <input id="addSwapXX" type="checkbox" checked style="width:16px;height:16px;accent-color:#10b981"> ลงวันหยุด XX ให้ด้วย (ตามกฎสลับกะ)\n                </label>\n\n                <label style="font-size:12px; font-weight:bold; color:var(--k-mute3); display:block; margin-bottom:4px;">วันที่:</label>\n                <input id="addSwapDate" type="date" value="${today}" class="swal2-input" style="width:100%; margin: 0; display:block;">\n            </div>\n        `,
    showCancelButton: true,
    confirmButtonText: 'เพิ่ม',
    cancelButtonText: 'ยกเลิก',
    confirmButtonColor: '#10b981',
    focusConfirm: false,
    didOpen: el => {
      const act = el.querySelector('#addSwapAction'), toWrap = el.querySelector('#addSwapToWrap'), xxWrap = el.querySelector('#addSwapXXWrap');
      const sync = () => { toWrap.style.display = act.value === 'to' ? '' : 'none'; xxWrap.style.display = act.value === 'stay' ? 'none' : 'flex'; };
      act.addEventListener('change', sync); sync();
    },
    preConfirm: () => {
      const userId = document.getElementById('addSwapUser').value;
      const action = document.getElementById('addSwapAction').value;
      const date = document.getElementById('addSwapDate').value;
      const toShift = document.getElementById('addSwapTo').value;
      const withXX = document.getElementById('addSwapXX').checked;
      if (!userId) {
        Swal.showValidationMessage('กรุณาเลือกพนักงาน');
        return false;
      }
      if (!action) {
        Swal.showValidationMessage('กรุณาเลือกประเภท');
        return false;
      }
      if (!date) {
        Swal.showValidationMessage('กรุณาเลือกวันที่');
        return false;
      }
      if (action === 'to') {
        const u = GLOBAL_USER_LIST.find((x => String(x.id) === String(userId)));
        if (!toShift || !window.isShiftId(toShift)) { Swal.showValidationMessage('กรุณาเลือกกะปลายทาง'); return false; }
        if (u && u.allowed_shift === toShift) { Swal.showValidationMessage('พนักงานอยู่กะนี้อยู่แล้ว'); return false; }
      }
      return {
        userId: userId,
        action: action,
        date: date,
        toShift: toShift,
        withXX: withXX
      };
    }
  });
  if (!result.isConfirmed || !result.value) return;
  const {userId: userId, action: action, date: date, toShift: toShift, withXX: withXX} = result.value;
  if (!(await window._swDateGuard(date, action !== 'stay'))) return;
  const user = GLOBAL_USER_LIST.find((u => String(u.id) === String(userId)));
  if (!user) return;
  Swal.fire({
    title: 'กำลังบันทึก...',
    didOpen: () => Swal.showLoading()
  });
  try {
    let payload, scheduledFor, status;
    let leaveRequest = null;
    const originalShift = user.allowed_shift;
    if (action === 'swap' || action === 'to') {
      const targetShift = action === 'to' ? toShift : window._swOpposite(originalShift, (window.swapCurrentPair() || {}).to === originalShift ? (window.swapCurrentPair() || {}).from : (window.swapCurrentPair() || {}).to);
      const dispDate = new Date(date).toLocaleDateString('th-TH', {
        day: 'numeric',
        month: 'short'
      });
      const prevDate = getSafeDateStr(date, -1);
      const prevDispDate = new Date(prevDate).toLocaleDateString('th-TH', {
        day: 'numeric',
        month: 'short'
      });
      const desc = withXX ? window._swDesc(targetShift, originalShift, prevDispDate, dispDate) : `เปลี่ยนเป็น${window._swLabel(targetShift)} ${dispDate} (ไม่มี XX)`;
      payload = {
        user_id: user.id,
        user_name: user.username,
        target_shift: targetShift,
        from_shift: originalShift,
        display_desc: desc
      };
      scheduledFor = new Date(`${date}T05:00:00+07:00`).toISOString();
      status = 'pending';
      const offset = window._swOffset(targetShift, originalShift);
      const xxDate = getSafeDateStr(date, offset);
      if (withXX) leaveRequest = {
        user_id: user.id,
        user_name: user.username,
        leave_date: xxDate,
        reason: 'XX',
        status: 'approved'
      };
    } else {
      const desc = `อยู่${window._swLabel(originalShift)}ตามเดิม`;
      payload = {
        user_id: user.id,
        user_name: user.username,
        target_shift: 'คงเดิม',
        original_shift: originalShift,
        display_desc: desc
      };
      scheduledFor = `${date}T00:00:00`;
      status = 'info_only';
    }
    if (leaveRequest) {
      const realLv0 = await window._swRealLeaveOn(user.id, leaveRequest.leave_date);
      if (realLv0.length) {
        const go0 = await Swal.fire({
          icon: 'warning',
          title: 'วันนั้นพนักงานมีวันหยุดอยู่แล้ว',
          text: `${user.username || ''} ลงวันหยุด (${realLv0.join(', ')}) ไว้วันที่ ${leaveRequest.leave_date} ถ้าเพิ่มสลับกะนี้ วันหยุดนั้นจะถูกแทนด้วย XX ต้องการทำต่อไหม?`,
          showCancelButton: true,
          confirmButtonText: 'ทำต่อ',
          cancelButtonText: 'ยกเลิก',
          confirmButtonColor: '#d33'
        });
        if (!go0.isConfirmed) return;
      }
    }
    const {error: error} = await appDB.from('scheduled_tasks').insert({
      task_type: 'individual_shift_update',
      payload: payload,
      scheduled_for: scheduledFor,
      status: status
    });
    if (error) throw error;
    if (leaveRequest) {
      await window._swXXw(appDB.from('leave_requests').delete().eq('user_id', user.id).eq('leave_date', leaveRequest.leave_date));
      await window._swXXw(appDB.from('leave_requests').insert(leaveRequest));
    }
    if (typeof logAction === 'function') {
      const actionDesc = action === 'stay' ? 'ไม่สลับ (อยู่กะเดิม)' : `${action === 'to' ? 'เปลี่ยนไป' + window._swLabel(toShift) : 'สลับกะ'}${withXX ? '' : ' (ไม่มี XX)'}`;
      await logAction('Add Missing Swap', `เพิ่ม ${user.username} เข้าตาราง: ${actionDesc} วันที่ ${date}`);
    }
    (window._swXXErr ? (o => Swal.fire({ icon: 'warning', title: 'บันทึกคิวแล้ว แต่ลง XX ไม่ครบ', text: 'ตารางวันหยุดอาจไม่ตรง กรุณาตรวจ XX ของคนนี้ (' + (window._swXXErr.message || '') + ')' })) : Swal.fire.bind(Swal))({
      icon: 'success',
      title: 'เพิ่มสำเร็จ',
      text: `เพิ่ม ${user.username} เข้าตารางแล้ว`,
      timer: 1800,
      showConfirmButton: false
    });
    fetchPublicSwapSchedule();
    if (typeof fetchLeaveData === 'function') fetchLeaveData();
  } catch (err) {
    Swal.fire('Error', 'ไม่สามารถบันทึกได้: ' + err.message, 'error');
  }
};

window._swapScheduleTasks = window._swapScheduleTasks || {};

window.openSavedSwapMenu = async function(taskId) {
  const isGlobalAdmin = canPerm('swap_manage');
  const canManageSwap = isGlobalAdmin || typeof window.hasUserPerm === 'function' && window.hasUserPerm('swap_manage');
  if (!canManageSwap) {
    Swal.fire({
      icon: 'error',
      title: 'ไม่มีสิทธิ์',
      text: 'เฉพาะ Admin เท่านั้นที่จัดการได้',
      confirmButtonColor: '#ef4444'
    });
    return;
  }
  const task = window._swapScheduleTasks[taskId];
  if (!task) {
    Swal.fire({
      icon: 'error',
      title: 'ไม่พบรายการ',
      text: 'กรุณาโหลดหน้าใหม่'
    });
    return;
  }
  let p = {};
  try {
    p = typeof task.payload === 'string' ? JSON.parse(task.payload) : task.payload || {};
  } catch (e) {}
  const userName = p.user_name || 'ไม่ทราบชื่อ';
  const targetShift = p.target_shift || '';
  if (task.status === 'completed') {
    Swal.fire({
      icon: 'info',
      title: userName,
      text: 'รายการนี้สลับกะสำเร็จแล้ว ไม่สามารถแก้ไขได้'
    });
    return;
  }
  const isPending = task.status === 'pending' && window.isShiftId(targetShift);
  const isInfoOnly = task.status === 'info_only' || targetShift === 'คงเดิม';
  let inputOptions = {};
  let titleText = '';
  if (isPending) {
    inputOptions['change_date'] = '🗓️ เปลี่ยนวันที่สลับ';
    inputOptions['to_stay'] = '❌ ยกเลิกการสลับ (อยู่กะเดิม)';
    titleText = `ประเภทปัจจุบัน: สลับไป${targetShift}`;
  } else if (isInfoOnly) {
    inputOptions['reactivate'] = '✅ เปิดให้สลับกะ (เลือกวันใหม่)';
    titleText = `ประเภทปัจจุบัน: อยู่${p.original_shift || 'กะเดิม'}ตามเดิม`;
  } else {
    return;
  }
  const result = await Swal.fire({
    title: `จัดการ ${userName}`,
    text: titleText,
    input: 'select',
    inputOptions: inputOptions,
    showCancelButton: true,
    confirmButtonText: 'ดำเนินการ',
    cancelButtonText: 'ยกเลิก',
    confirmButtonColor: '#3b82f6'
  });
  if (!result.isConfirmed || !result.value) return;
  const action = result.value;
  if (action === 'change_date') await window.changeSavedSwapDate(taskId); else if (action === 'to_stay') await window.changeSavedSwapToStay(taskId); else if (action === 'reactivate') await window.reactivateSavedSwap(taskId);
};

window._swRealLeaveOn = async function(userId, dateStr) {
  if (!userId) return [];
  const {data: data, error: error} = await appDB.from('leave_requests').select('reason').eq('user_id', userId).eq('leave_date', dateStr);
  if (error) return [];
  return (data || []).map((r => r.reason || 'X')).filter((r => r !== 'XX'));
};

window.changeSavedSwapDate = async function(taskId) {
  const task = window._swapScheduleTasks[taskId];
  if (!task) return;
  let p = {};
  try {
    window._swXXErr = null;
    p = typeof task.payload === 'string' ? JSON.parse(task.payload) : task.payload || {};
  } catch (e) {}
  const currentDate = swapTaskDateTH(task.scheduled_for);
  const result = await Swal.fire({
    title: 'เลือกวันที่ใหม่',
    text: `วันที่ปัจจุบัน: ${currentDate}`,
    input: 'date',
    inputValue: currentDate,
    showCancelButton: true,
    confirmButtonText: 'บันทึก',
    cancelButtonText: 'ยกเลิก',
    confirmButtonColor: '#3b82f6',
    inputValidator: value => {
      if (!value) return 'กรุณาเลือกวันที่';
    }
  });
  if (!result.isConfirmed) return;
  const newDate = result.value;
  if (!newDate || newDate === currentDate) return;
  if (!(await window._swDateGuard(newDate, true))) return;
  const chkDate = getSafeDateStr(newDate, window._swOffset(p.target_shift, p.from_shift));
  const realLv = await window._swRealLeaveOn(p.user_id, chkDate);
  if (realLv.length) {
    const go = await Swal.fire({
      icon: 'warning',
      title: 'วันนั้นพนักงานมีวันหยุดอยู่แล้ว',
      text: `${p.user_name || ''} ลงวันหยุด (${realLv.join(', ')}) ไว้วันที่ ${chkDate} ถ้าย้ายมาวันนี้ วันหยุดนั้นจะถูกแทนด้วย XX ต้องการย้ายต่อไหม?`,
      showCancelButton: true,
      confirmButtonText: 'ย้ายต่อ',
      cancelButtonText: 'ยกเลิก',
      confirmButtonColor: '#d33'
    });
    if (!go.isConfirmed) return;
  }
  Swal.fire({
    title: 'กำลังบันทึก...',
    didOpen: () => Swal.showLoading()
  });
  try {
    const newScheduledFor = new Date(`${newDate}T05:00:00+07:00`).toISOString();
    const newDateDisplay = new Date(newDate).toLocaleDateString('th-TH', {
      day: 'numeric',
      month: 'short'
    });
    const prevDate = getSafeDateStr(newDate, -1);
    const prevDateDisplay = new Date(prevDate).toLocaleDateString('th-TH', {
      day: 'numeric',
      month: 'short'
    });
    let newDesc;
    if (window.isShiftId(p.target_shift)) {
      newDesc = window._swDesc(p.target_shift, p.from_shift, prevDateDisplay, newDateDisplay);
    } else {
      newDesc = p.display_desc || '';
    }
    const newPayload = {
      ...p,
      display_desc: newDesc
    };
    const {error: updErr} = await appDB.from('scheduled_tasks').update({
      scheduled_for: newScheduledFor,
      payload: newPayload
    }).eq('id', taskId);
    if (updErr) throw updErr;
    const offset = window._swOffset(p.target_shift, p.from_shift);
    const oldLeaveDate = getSafeDateStr(currentDate, offset);
    const newLeaveDate = getSafeDateStr(newDate, offset);
    if (p.user_id) {
      await window._swXXw(appDB.from('leave_requests').delete().eq('user_id', p.user_id).eq('leave_date', oldLeaveDate).eq('reason', 'XX'));
      await window._swXXw(appDB.from('leave_requests').delete().eq('user_id', p.user_id).eq('leave_date', newLeaveDate));
      await window._swXXw(appDB.from('leave_requests').insert({
        user_id: p.user_id,
        user_name: p.user_name,
        leave_date: newLeaveDate,
        reason: 'XX',
        status: 'approved'
      }));
    }
    if (typeof logAction === 'function') await logAction('Swap Date Change', `ย้ายวันสลับกะของ ${p.user_name}: ${currentDate} → ${newDate}`);
    (window._swXXErr ? (o => Swal.fire({ icon: 'warning', title: 'บันทึกคิวแล้ว แต่ลง XX ไม่ครบ', text: 'ตารางวันหยุดอาจไม่ตรง กรุณาตรวจ XX ของคนนี้ (' + (window._swXXErr.message || '') + ')' })) : Swal.fire.bind(Swal))({
      icon: 'success',
      title: 'บันทึกแล้ว',
      timer: 1500,
      showConfirmButton: false
    });
    fetchPublicSwapSchedule();
    if (typeof fetchLeaveData === 'function') fetchLeaveData();
  } catch (err) {
    Swal.fire('Error', 'ไม่สามารถบันทึกได้: ' + err.message, 'error');
  }
};

window.changeSavedSwapToStay = async function(taskId) {
  const task = window._swapScheduleTasks[taskId];
  if (!task) return;
  let p = {};
  try {
    window._swXXErr = null;
    p = typeof task.payload === 'string' ? JSON.parse(task.payload) : task.payload || {};
  } catch (e) {}
  const targetShift = p.target_shift;
  const _stayUser = typeof GLOBAL_USER_LIST !== 'undefined' ? GLOBAL_USER_LIST.find((u => String(u.id) === String(p.user_id))) : null;
  const _realShift = _stayUser && window.isShiftId(_stayUser.allowed_shift) ? _stayUser.allowed_shift : '';
  const _fromShift = window.isShiftId(p.from_shift) ? p.from_shift : '';
  const originalShift = _realShift || _fromShift || window._swOpposite(targetShift);
  const newDesc = `อยู่${originalShift}ตามเดิม`;
  const confirm = await Swal.fire({
    title: 'ยกเลิกการสลับกะ?',
    text: `${p.user_name} จะอยู่${originalShift}ตามเดิม ไม่สลับในรอบนี้`,
    icon: 'question',
    showCancelButton: true,
    confirmButtonText: 'ยืนยัน',
    cancelButtonText: 'กลับ',
    confirmButtonColor: '#ef4444'
  });
  if (!confirm.isConfirmed) return;
  Swal.fire({
    title: 'กำลังบันทึก...',
    didOpen: () => Swal.showLoading()
  });
  try {
    const newPayload = {
      ...p,
      target_shift: 'คงเดิม',
      original_shift: originalShift,
      display_desc: newDesc
    };
    const {error: updErr} = await appDB.from('scheduled_tasks').update({
      payload: newPayload,
      status: 'info_only'
    }).eq('id', taskId);
    if (updErr) throw updErr;
    const offset = window._swOffset(targetShift, originalShift);
    const swapDate = task.scheduled_for ? swapTaskDateTH(task.scheduled_for) : null;
    if (p.user_id && swapDate) {
      const xxDate = getSafeDateStr(swapDate, offset);
      await window._swXXw(appDB.from('leave_requests').delete().eq('user_id', p.user_id).eq('leave_date', xxDate).eq('reason', 'XX'));
    }
    if (typeof logAction === 'function') await logAction('Swap Cancel', `ยกเลิกสลับกะ ${p.user_name} (อยู่${originalShift}ตามเดิม)`);
    (window._swXXErr ? (o => Swal.fire({ icon: 'warning', title: 'บันทึกคิวแล้ว แต่ลง XX ไม่ครบ', text: 'ตารางวันหยุดอาจไม่ตรง กรุณาตรวจ XX ของคนนี้ (' + (window._swXXErr.message || '') + ')' })) : Swal.fire.bind(Swal))({
      icon: 'success',
      title: 'ยกเลิกแล้ว',
      text: `${p.user_name} จะอยู่${originalShift}ตามเดิม`,
      timer: 1800,
      showConfirmButton: false
    });
    fetchPublicSwapSchedule();
    if (typeof fetchLeaveData === 'function') fetchLeaveData();
  } catch (err) {
    Swal.fire('Error', 'ไม่สามารถบันทึกได้: ' + err.message, 'error');
  }
};

window.reactivateSavedSwap = async function(taskId) {
  const task = window._swapScheduleTasks[taskId];
  if (!task) return;
  let p = {};
  try {
    window._swXXErr = null;
    p = typeof task.payload === 'string' ? JSON.parse(task.payload) : task.payload || {};
  } catch (e) {}
  let originalShift = p.original_shift;
  if (!originalShift) {
    const dbUser = typeof GLOBAL_USER_LIST !== 'undefined' ? GLOBAL_USER_LIST.find((u => u.id === p.user_id)) : null;
    originalShift = dbUser ? dbUser.allowed_shift : null;
  }
  if (!originalShift) {
    Swal.fire({
      icon: 'error',
      title: 'ข้อมูลไม่ครบ',
      text: 'ไม่สามารถระบุกะเดิมของพนักงานได้'
    });
    return;
  }
  const newTargetShift = window._swOpposite(originalShift, p.target_shift && p.target_shift !== 'คงเดิม' ? p.target_shift : '');
  const directionLabel = `${window._swShort(originalShift)} → ${window._swShort(newTargetShift)}`;
  const today = getTodayStrLocal();
  const result = await Swal.fire({
    title: `เปิดให้ ${p.user_name} สลับกะ`,
    text: `จะให้สลับเป็น: ${directionLabel}`,
    input: 'date',
    inputValue: today,
    showCancelButton: true,
    confirmButtonText: 'บันทึก',
    cancelButtonText: 'ยกเลิก',
    confirmButtonColor: '#10b981',
    inputValidator: value => {
      if (!value) return 'กรุณาเลือกวันที่สลับ';
    }
  });
  if (!result.isConfirmed || !result.value) return;
  const swapDate = result.value;
  if (!(await window._swDateGuard(swapDate, true))) return;
  const chkDate2 = getSafeDateStr(swapDate, window._swOffset(newTargetShift, originalShift));
  const realLv2 = await window._swRealLeaveOn(p.user_id, chkDate2);
  if (realLv2.length) {
    const go2 = await Swal.fire({
      icon: 'warning',
      title: 'วันนั้นพนักงานมีวันหยุดอยู่แล้ว',
      text: `${p.user_name || ''} ลงวันหยุด (${realLv2.join(', ')}) ไว้วันที่ ${chkDate2} ถ้าสลับวันนี้ วันหยุดนั้นจะถูกแทนด้วย XX ต้องการทำต่อไหม?`,
      showCancelButton: true,
      confirmButtonText: 'ทำต่อ',
      cancelButtonText: 'ยกเลิก',
      confirmButtonColor: '#d33'
    });
    if (!go2.isConfirmed) return;
  }
  Swal.fire({
    title: 'กำลังบันทึก...',
    didOpen: () => Swal.showLoading()
  });
  try {
    const newScheduledFor = new Date(`${swapDate}T05:00:00+07:00`).toISOString();
    const swapDateDisplay = new Date(swapDate).toLocaleDateString('th-TH', {
      day: 'numeric',
      month: 'short'
    });
    const prevDate = getSafeDateStr(swapDate, -1);
    const prevDateDisplay = new Date(prevDate).toLocaleDateString('th-TH', {
      day: 'numeric',
      month: 'short'
    });
    const newDesc = window._swDesc(newTargetShift, originalShift, prevDateDisplay, swapDateDisplay);
    const newPayload = {
      user_id: p.user_id,
      user_name: p.user_name,
      target_shift: newTargetShift,
      from_shift: originalShift,
      display_desc: newDesc
    };
    const {error: updErr} = await appDB.from('scheduled_tasks').update({
      scheduled_for: newScheduledFor,
      payload: newPayload,
      status: 'pending'
    }).eq('id', taskId);
    if (updErr) throw updErr;
    const offset = window._swOffset(newTargetShift, originalShift);
    const xxDate = getSafeDateStr(swapDate, offset);
    if (p.user_id) {
      await window._swXXw(appDB.from('leave_requests').delete().eq('user_id', p.user_id).eq('leave_date', xxDate));
      await window._swXXw(appDB.from('leave_requests').insert({
        user_id: p.user_id,
        user_name: p.user_name,
        leave_date: xxDate,
        reason: 'XX',
        status: 'approved'
      }));
    }
    if (typeof logAction === 'function') await logAction('Swap Reactivate', `เปิดให้ ${p.user_name} สลับกะวันที่ ${swapDate}`);
    (window._swXXErr ? (o => Swal.fire({ icon: 'warning', title: 'บันทึกคิวแล้ว แต่ลง XX ไม่ครบ', text: 'ตารางวันหยุดอาจไม่ตรง กรุณาตรวจ XX ของคนนี้ (' + (window._swXXErr.message || '') + ')' })) : Swal.fire.bind(Swal))({
      icon: 'success',
      title: 'เปิดแล้ว',
      text: `${p.user_name} จะ${directionLabel} วันที่ ${swapDate}`,
      timer: 2e3,
      showConfirmButton: false
    });
    fetchPublicSwapSchedule();
    if (typeof fetchLeaveData === 'function') fetchLeaveData();
  } catch (err) {
    Swal.fire('Error', 'ไม่สามารถบันทึกได้: ' + err.message, 'error');
  }
};
