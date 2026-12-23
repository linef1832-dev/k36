window.changeMonth = function(step) {
  currentCalendarDate.setMonth(currentCalendarDate.getMonth() + step);
  updateMonthPicker();
  fetchLeaveData();
};

window.updateMonthPicker = function() {
  const y = currentCalendarDate.getFullYear();
  const m = String(currentCalendarDate.getMonth() + 1).padStart(2, '0');
  if (document.getElementById('viewMonthPicker')) document.getElementById('viewMonthPicker').value = `${y}-${m}`;
  window.updateThaiMonthDisplay();
  window._leaveSheetRefresh();
};

// เปลี่ยนเดือนที่ดู → ลิงก์/สถานะเป็นของเดือนใหม่ · ต่อช่อง realtime ใหม่ตามคีย์ของเดือนนั้น
window._leaveSheetRefresh = function() {
  window._leaveSheetCfg = undefined;
  if (typeof window.refreshLeaveSheetBtn === 'function') window.refreshLeaveSheetBtn();
  if (typeof window.k36SettingsSubRefresh === 'function') window.k36SettingsSubRefresh('leave');
};

window.jumpToMonth = function() {
  const val = document.getElementById('viewMonthPicker').value;
  if (val) {
    const [y, m] = val.split('-');
    currentCalendarDate = new Date(parseInt(y), parseInt(m) - 1, 1);
    window._leaveSheetRefresh();
    fetchLeaveData();
  }
};

window.updateThaiMonthDisplay = function() {
  const thaiMonths = [ "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค." ];
  const viewPicker = document.getElementById('viewMonthPicker');
  const viewDisplay = document.getElementById('viewMonthDisplay');
  if (viewPicker && viewDisplay && viewPicker.value) {
    const [y, m] = viewPicker.value.split('-');
    viewDisplay.innerText = `${thaiMonths[parseInt(m) - 1]} ${parseInt(y) + 543}`;
  }
  const setPicker = document.getElementById('setAllowedMonth');
  const setDisplay = document.getElementById('setMonthDisplay');
  if (setPicker && setDisplay) {
    if (setPicker.value) {
      const [y, m] = setPicker.value.split('-');
      setDisplay.innerText = `${thaiMonths[parseInt(m) - 1]} ${parseInt(y) + 543}`;
    } else {
      setDisplay.innerText = 'เลือกเดือน';
    }
  }
};

window.changeAdminMonth = function(step) {
  const inputEl = document.getElementById('setAllowedMonth');
  if (!inputEl) return;
  let currentVal = inputEl.value;
  let d;
  if (currentVal) {
    const [y, m] = currentVal.split('-');
    d = new Date(parseInt(y), parseInt(m) - 1, 1);
  } else {
    d = new Date;
  }
  d.setMonth(d.getMonth() + step);
  const newY = d.getFullYear();
  const newM = String(d.getMonth() + 1).padStart(2, '0');
  inputEl.value = `${newY}-${newM}`;
  if (typeof window.leaveMarkDirty === 'function') window.leaveMarkDirty(true);
  if (typeof window.updateThaiMonthDisplay === 'function') {
    window.updateThaiMonthDisplay();
  }
};

window._leaveVerifyBooking = function(myId, uid, dateStr, reason) {
  if (myId == null) return null;
  const sid = String(uid);
  const day = d => String(d || '').split('T')[0].split(' ')[0];
  const mine = allLeaveData.filter((l => String(l.user_id) === sid && day(l.leave_date) === dateStr)).sort(((a, b) => Number(a.id) - Number(b.id)));
  if (mine.length > 1 && String(mine[0].id) !== String(myId)) return {
    title: 'มีรายการวันนี้อยู่แล้ว',
    text: 'วันนี้ถูกลงไว้แล้ว (อาจกดซ้ำหรือเปิดหลายหน้า) ระบบไม่บันทึกซ้ำให้'
  };
  const isSelf = typeof currentUser !== 'undefined' && currentUser && String(currentUser.id) === sid;
  const canOverride = typeof window.leaveCanManage === 'function' && window.leaveCanManage(currentViewDept);
  if (!isSelf || canOverride) return null;
  const s = deptSettings[currentViewDept] || {};
  const users = window.leaveDeptUsers();
  const me = users.find((u => String(u.id) === sid));
  if (!me) return null;
  const shOn = typeof window._leaveCountShiftOnDate === 'function' && window._leaveShiftOnDateDept === currentViewDept ? window._leaveCountShiftOnDate : typeof window._leaveShiftOnDate === 'function' && window._leaveShiftOnDateDept === currentViewDept ? window._leaveShiftOnDate : ((id, ds) => {
    const u = users.find((x => String(x.id) === String(id)));
    return u ? u.allowed_shift : '';
  });
  const myShift = shOn(sid, dateStr) || me.allowed_shift;
  const quota = window.lvQuota(s, myShift);
  if (quota > 0) {
    const sameShift = new Set(users.filter((u => shOn(u.id, dateStr) === myShift)).map((u => String(u.id))));
    const seen = new Set;
    const dayRows = allLeaveData.filter((l => day(l.leave_date) === dateStr && sameShift.has(String(l.user_id)))).sort(((a, b) => Number(a.id) - Number(b.id))).filter((l => {
      const k = String(l.user_id);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    }));
    const pos = dayRows.findIndex((l => String(l.id) === String(myId)));
    if (pos >= quota) return {
      title: 'วันนี้เต็มแล้ว',
      text: `มีคนในกะเดียวกันกดจองก่อนคุณครบ ${quota} คนแล้ว ระบบยกเลิกรายการของคุณให้ ลองเลือกวันอื่นครับ`
    };
  }
  const rsn = r => r === 'Table-Booking' || !r ? 'X' : r;
  if (rsn(reason) === 'X' && s.limit > 0) {
    const ym = dateStr.slice(0, 7);
    const days = new Set(allLeaveData.filter((l => String(l.user_id) === sid && day(l.leave_date).startsWith(ym) && rsn(l.reason) === 'X')).map((l => day(l.leave_date))));
    if (days.size > s.limit) return {
      title: 'ครบโควตาแล้ว',
      text: `เดือนนี้คุณลงหยุดครบ ${s.limit} วันแล้ว ระบบยกเลิกรายการล่าสุดให้`
    };
  }
  return null;
};

window._leaveRefreshDay = async function(dateStr, uid) {
  const day = d => String(d || '').split('T')[0].split(' ')[0];
  const ym = String(dateStr).slice(0, 7);
  const [y, m] = ym.split('-').map(Number);
  const last = `${ym}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
  const [dayRes, meRes] = await Promise.all([ appDB.from('leave_requests').select('*').eq('leave_date', dateStr).order('id', {
    ascending: true
  }), appDB.from('leave_requests').select('*').eq('user_id', uid).gte('leave_date', `${ym}-01`).lte('leave_date', last).order('id', {
    ascending: true
  }) ]);
  if (dayRes.error) throw dayRes.error;
  if (meRes.error) throw meRes.error;
  const sid = String(uid);
  const keep = allLeaveData.filter((l => day(l.leave_date) !== dateStr && !(String(l.user_id) === sid && day(l.leave_date).startsWith(ym))));
  const seen = new Set(keep.map((l => String(l.id))));
  [ ...dayRes.data || [], ...meRes.data || [] ].forEach((r => {
    if (seen.has(String(r.id))) return;
    seen.add(String(r.id));
    keep.push(r);
  }));
  allLeaveData = keep;
};

window._leaveRecheck = function(myId, uid, uname, dateStr, reason) {
  if (myId == null) return;
  const dept = currentViewDept;
  const ym = String(dateStr).slice(0, 7);
  const sameView = () => {
    const el = document.getElementById('leaveApp');
    if (!el || el.classList.contains('hidden')) return false;
    const cur = currentCalendarDate.getFullYear() + '-' + String(currentCalendarDate.getMonth() + 1).padStart(2, '0');
    return currentViewDept === dept && cur === ym;
  };
  let done = false;
  [ 1200, 3500, 8e3 ].forEach((ms => {
    setTimeout((async () => {
      if (done || !sameView()) return;
      try {
        await window._leaveRefreshDay(dateStr, uid);
        if (done || !sameView()) return;
        if (!allLeaveData.some((l => String(l.id) === String(myId)))) {
          done = true;
          return;
        }
        const verdict = window._leaveVerifyBooking(myId, uid, dateStr, reason);
        if (!verdict) {
          renderLeaveTable();
          return;
        }
        done = true;
        const {error: undoErr} = await appDB.from('leave_requests').delete().eq('id', myId);
        if (undoErr) {
          await fetchLeaveData();
          return Swal.fire('ยกเลิกรายการไม่สำเร็จ', `${verdict.text}\n\nแต่ระบบลบรายการให้ไม่ได้ (${undoErr.message}) กรุณากดยกเลิกเอง หรือแจ้งหัวหน้า`, 'error');
        }
        allLeaveData = allLeaveData.filter((l => String(l.id) !== String(myId)));
        window._leaveLocalRev = (window._leaveLocalRev || 0) + 1;
        if (typeof window.leaveNotify === 'function') window.leaveNotify('leave_changed');
        logLeaveAction('ระบบยกเลิก (เกินโควตา)', uid, uname, dateStr);
        renderLeaveTable();
        Swal.fire({
          icon: 'warning',
          title: verdict.title,
          text: verdict.text
        });
      } catch (e) {}
    }), ms);
  }));
};

window.toggleLeaveTable = async function(dateStr, action, targetUserId, targetUserName, targetUserShift) {
  const typeToSave = window.activeLeaveType || 'X';
  const _isSelf = typeof currentUser !== 'undefined' && currentUser && String(currentUser.id) === String(targetUserId);
  const _canMg = typeof window.leaveCanManage === 'function' && window.leaveCanManage(currentViewDept);
  if (!_canMg) {
    if (!_isSelf) return Swal.fire('ไม่มีสิทธิ์', 'จัดการวันหยุดของคนอื่นไม่ได้', 'error');
    const _isStay = typeof window._leaveStayOf === 'function' && !!window._leaveStayOf(targetUserId);
    const _winShift = typeof window._leaveWindowShift === 'function' ? window._leaveWindowShift(targetUserId, targetUserShift || '') : targetUserShift || '';
    if (typeof checkBookingWindow === 'function' && !checkBookingWindow(_winShift)) {
      if (typeof renderLeaveTable === 'function') renderLeaveTable();
      return Swal.fire({
        icon: 'error',
        title: 'ปิดจองแล้ว',
        text: _isStay ? `กลุ่มอยู่กะเดิม (ไม่สลับ) เปิดจองพร้อมรอบ${_winShift}` : 'ตอนนี้อยู่นอกเวลาทำรายการของกะคุณ',
        timer: 2200,
        showConfirmButton: false
      });
    }
    const _s = deptSettings[currentViewDept] || {};
    const _d = parseInt(String(dateStr).slice(8, 10), 10);
    if (_s.startDay && _d < _s.startDay || _s.endDay && _d > _s.endDay) return Swal.fire({
      icon: 'error',
      title: 'ล็อกวัน',
      text: 'วันที่นี้ถูกล็อก ไม่สามารถทำรายการได้',
      timer: 1800,
      showConfirmButton: false
    });
    if (action === 'add' && (typeToSave === 'X' || typeToSave === 'Table-Booking')) {
      const _near = [ -1, 1 ].map((o => { const t = new Date(dateStr + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + o); return t.toISOString().slice(0, 10); }));
      const {data: _xx, error: _xxErr} = await appDB.from('leave_requests').select('leave_date').eq('user_id', targetUserId).eq('reason', 'XX').in('leave_date', _near);
      if (_xxErr) return Swal.fire('ตรวจกติกาไม่สำเร็จ', 'เช็กวันสลับกะ (XX) ไม่ได้ ลองใหม่อีกครั้ง: ' + _xxErr.message, 'error');
      const _xxDays = (_xx || []).map((r => String(r.leave_date).slice(0, 10)));
      let _blocked = _xxDays.includes(_near[1]);
      if (!_blocked && _xxDays.includes(_near[0])) {
        const {data: _tk, error: _tkErr} = await appDB.from('scheduled_tasks').select('payload').eq('task_type', 'individual_shift_update').eq('payload->>user_id', String(targetUserId)).gte('scheduled_for', new Date(_near[0] + 'T00:00:00').toISOString()).lt('scheduled_for', new Date(dateStr + 'T00:00:00').toISOString());
        if (_tkErr) return Swal.fire('ตรวจกติกาไม่สำเร็จ', 'เช็กแผนสลับกะไม่ได้ ลองใหม่อีกครั้ง: ' + _tkErr.message, 'error');
        _blocked = !(_tk || []).some((t => t.payload && window.shiftIsNight(t.payload.target_shift)));
      }
      if (_blocked) return Swal.fire({
        icon: 'error',
        title: 'ลงหยุดวันนี้ไม่ได้',
        text: 'ไม่สามารถลงติดกับวันสลับกะได้'
      });
    }
  }
  if (action === 'remove') {
    const result = await Swal.fire({
      title: 'ยืนยันการลบ?',
      text: `ยกเลิกรายการของ ${targetUserName} วันที่ ${dateStr} ใช่หรือไม่?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      cancelButtonColor: '#6b7280',
      confirmButtonText: 'ใช่, ลบเลย!',
      cancelButtonText: 'ยกเลิก'
    });
    if (!result.isConfirmed) return;
  }
  window.isEditingLeave = true;
  window._leaveLocalRev = (window._leaveLocalRev || 0) + 1;
  Swal.fire({
    title: 'กำลังบันทึก...',
    allowOutsideClick: false,
    didOpen: () => Swal.showLoading()
  });
  try {
    if (action === 'add') {
      const {data: insRows, error: error} = await appDB.from('leave_requests').insert([ {
        user_id: targetUserId,
        user_name: targetUserName,
        leave_date: dateStr,
        reason: typeToSave,
        status: 'approved'
      } ]).select('id');
      if (error) throw error;
      const myId = insRows && insRows[0] && insRows[0].id;
      await window._leaveRefreshDay(dateStr, targetUserId);
      const verdict = window._leaveVerifyBooking(myId, targetUserId, dateStr, typeToSave);
      if (verdict) {
        if (myId != null) {
          const {error: undoErr} = await appDB.from('leave_requests').delete().eq('id', myId);
          if (undoErr) {
            await fetchLeaveData();
            return Swal.fire('ยกเลิกรายการไม่สำเร็จ', `${verdict.text}\n\nแต่ระบบลบรายการให้ไม่ได้ (${undoErr.message}) กรุณากดยกเลิกเอง หรือแจ้งหัวหน้า`, 'error');
          }
          allLeaveData = allLeaveData.filter((l => String(l.id) !== String(myId)));
        }
        window._leaveLocalRev = (window._leaveLocalRev || 0) + 1;
        if (typeof window.leaveNotify === 'function') window.leaveNotify('leave_changed');
        renderLeaveTable();
        return Swal.fire({
          icon: 'warning',
          title: verdict.title,
          text: verdict.text
        });
      }
      logLeaveAction(`จอง [${typeToSave}]`, targetUserId, targetUserName, dateStr);
      window._leaveRecheck(myId, targetUserId, targetUserName, dateStr, typeToSave);
    } else if (action === 'remove') {
      const {error: error} = await appDB.from('leave_requests').delete().eq('user_id', targetUserId).eq('leave_date', dateStr);
      if (error) throw error;
      const _day = d => String(d || '').split('T')[0].split(' ')[0];
      allLeaveData = allLeaveData.filter((l => !(String(l.user_id) === String(targetUserId) && _day(l.leave_date) === dateStr)));
      logLeaveAction('ยกเลิก', targetUserId, targetUserName, dateStr);
    }
    window._leaveLocalRev = (window._leaveLocalRev || 0) + 1;
    if (typeof window.leaveNotify === 'function') window.leaveNotify('leave_changed');
    renderLeaveTable();
    Swal.fire({
      toast: true,
      position: 'top-end',
      icon: 'success',
      title: action === 'add' ? 'บันทึกสำเร็จ' : 'ลบสำเร็จ',
      showConfirmButton: false,
      timer: 1200
    });
  } catch (error) {
    console.error('Toggle Leave Error:', error);
    Swal.fire('ข้อผิดพลาด', error.message, 'error');
  } finally {
    setTimeout((() => {
      window.isEditingLeave = false;
    }), 500);
  }
};

window.executeSaveSettings = async function() {
  try {
    Swal.fire({
      title: 'กำลังบันทึกข้อมูล...',
      allowOutsideClick: false,
      didOpen: () => Swal.showLoading()
    });
    const q = document.getElementById('setQuota')?.value || "0";
    const p = document.getElementById('setPersonLimit')?.value || "4";
    const _ids = window.getShiftIds('leave');
    const _st = {}, _en = {}, _qt = {};
    _ids.forEach((id => { _st[id] = document.getElementById(`setStart_${id}`)?.value || ''; _en[id] = document.getElementById(`setEnd_${id}`)?.value || ''; _qt[id] = parseInt(document.getElementById(`setQuota_${id}`)?.value || '0') || 0; }));
    const sM = _st['กะเช้า'] || '', eM = _en['กะเช้า'] || '', sA = _st['กะกลาง'] || '', eA = _en['กะกลาง'] || '', sN = _st['กะดึก'] || '', eN = _en['กะดึก'] || '';
    const forceOpen = document.getElementById('setForceOpen')?.checked || false;
    const qM = String(_qt['กะเช้า'] || 0), qA = String(_qt['กะกลาง'] || 0), qN = String(_qt['กะดึก'] || 0);
    const viewMonth = document.getElementById('setAllowedMonth')?.value || '';
    const sDay = document.getElementById('setStartDay')?.value || '';
    const eDay = document.getElementById('setEndDay')?.value || '';
    const dept = typeof currentViewDept !== 'undefined' && currentViewDept ? currentViewDept : window.defaultDeptId();
    const badPair = _ids.map((id => [ _st[id], _en[id], window.shiftShort(id) ])).find((([a, b]) => a && b && b <= a));
    if (badPair) {
      return Swal.fire({
        icon: 'warning',
        title: 'เวลาปิดก่อนเวลาเปิด',
        text: `กะ${badPair[2]}: เวลาปิดจองต้องอยู่หลังเวลาเปิดจอง กรุณาตรวจวันที่อีกครั้ง`
      });
    }
    if (sDay && eDay && parseInt(sDay) > parseInt(eDay)) {
      return Swal.fire({
        icon: 'warning',
        title: 'ช่วงวันที่เปิดให้จองไม่ถูกต้อง',
        text: `วันเริ่ม (${sDay}) อยู่หลังวันสิ้นสุด (${eDay}) ถ้าบันทึกไป ทุกวันจะถูกล็อก`
      });
    }
    const newLocal = {
        quota: parseInt(q),
        limit: parseInt(p),
        startM: sM,
        endM: eM,
        startA: sA,
        endA: eA,
        startN: sN,
        endN: eN,
        isOpen: forceOpen,
        quotaM: parseInt(qM),
        quotaA: parseInt(qA),
        quotaN: parseInt(qN),
        start: _st, end: _en, quota: _qt,
        viewMonth: viewMonth,
        startDay: parseInt(sDay) || '',
        endDay: parseInt(eDay) || ''
      };
    const updates = [ {
      key: `${dept}_quota`,
      value: String(q)
    }, {
      key: `${dept}_limit`,
      value: String(p)
    }, ..._ids.flatMap((id => [ { key: `${dept}_${window.lvStartKey(id)}`, value: _st[id] }, { key: `${dept}_${window.lvEndKey(id)}`, value: _en[id] }, { key: `${dept}_${window.lvQuotaKey(id)}`, value: String(_qt[id]) } ])), {
      key: `${dept}_is_open`,
      value: String(forceOpen)
    }, {
      key: `${dept}_view_month`,
      value: viewMonth
    }, {
      key: `${dept}_lock_start`,
      value: String(sDay)
    }, {
      key: `${dept}_lock_end`,
      value: String(eDay)
    } ];
    // แผนกผู้สอนที่สังกัดแผนกนี้ เปิด/ปิดตาม
    window.getDepts('trainer').filter((t => t.family === dept)).forEach((t => updates.push({ key: `${t.id}_is_open`, value: String(forceOpen) })));
    const {error: error} = await appDB.from('settings').upsert(updates);
    if (error) throw error;
    const {data: back, error: backErr} = await appDB.from('settings').select('key, value').in('key', updates.map((u => u.key)));
    if (!backErr && Array.isArray(back) && back.length) {
      const mism = updates.filter((u => {
        const r = back.find((b => b.key === u.key));
        return !r || String(r.value) !== String(u.value);
      }));
      if (mism.length) throw new Error('ฐานข้อมูลไม่ยอมบันทึกบางค่า (อาจไม่มีสิทธิ์แก้ตั้งค่า): ' + mism.map((m => m.key)).join(', '));
    }
    if (typeof deptSettings !== 'undefined') deptSettings[dept] = newLocal;
    if (typeof window.leaveMarkDirty === 'function') window.leaveMarkDirty(false); else window._leaveSettingsDirty = false;
    if (typeof window.leaveNotify === 'function') window.leaveNotify('settings_changed');
    if (viewMonth && typeof currentCalendarDate !== 'undefined') {
      const [y, m] = viewMonth.split('-');
      currentCalendarDate = new Date(parseInt(y), parseInt(m) - 1, 1);
      if (typeof updateMonthPicker === 'function') updateMonthPicker();
    }
    setTimeout((async () => {
      if (typeof checkBookingWindow === 'function') checkBookingWindow();
      if (typeof fetchLeaveData === 'function') await fetchLeaveData();
      Swal.fire({
        icon: 'success',
        title: `บันทึกเรียบร้อย!`,
        showConfirmButton: false,
        timer: 1500
      });
    }), 100);
  } catch (err) {
    Swal.fire({
      icon: 'error',
      title: 'เกิดข้อผิดพลาด!',
      text: err.message || 'ไม่สามารถบันทึกได้'
    });
  }
};

window.exportLeaveToExcel = async function() {
  if (!GLOBAL_USER_LIST || GLOBAL_USER_LIST.length === 0) return Swal.fire('ข้อมูลยังไม่พร้อม', 'กรุณารอสักครู่แล้วลองใหม่', 'warning');
  window.loadExcelLibrary((async function() {
    Swal.fire({
      title: 'กำลังสร้างไฟล์ Excel...',
      text: 'รอสักครู่นะครับ',
      allowOutsideClick: false,
      didOpen: () => Swal.showLoading()
    });
    try {
      const year = currentCalendarDate.getFullYear();
      const month = currentCalendarDate.getMonth();
      const daysInMonth = new Date(year, month + 1, 0).getDate();
      const monthNamesThai = [ "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม" ];
      const monthName = `${monthNamesThai[month]} ${year}`;
      const _ym = `${year}-${String(month + 1).padStart(2, '0')}-`;
      const staffList = window.leaveDeptUsers().slice().sort(typeof window._leaveSortCmp === 'function' && window._leaveSortKey === `${currentViewDept}|${_ym}` ? window._leaveSortCmp : ((a, b) => a.username.localeCompare(b.username)));
      if (staffList.length === 0) {
        Swal.close();
        return Swal.fire('ไม่มีข้อมูล', `ไม่มีรายชื่อพนักงานในแผนก ${currentViewDept}`, 'warning');
      }
      const bookedMap = new Map;
      allLeaveData.forEach((l => {
        const cleanDate = String(l.leave_date || '').split('T')[0].split(' ')[0];
        const rsn = l.reason === 'Table-Booking' || !l.reason ? 'X' : l.reason;
        bookedMap.set(`${l.user_id}_${cleanDate}`, rsn);
      }));
      const styleMap = {
        X: {
          bg: 'FFEF4444',
          font: 'FFFFFFFF'
        },
        XX: {
          bg: 'FFFACC15',
          font: 'FF854D0E'
        },
        X4: {
          bg: 'FFEC4899',
          font: 'FFFFFFFF'
        },
        KL: {
          bg: 'FF22C55E',
          font: 'FFFFFFFF'
        },
        TL: {
          bg: 'FF3B82F6',
          font: 'FFFFFFFF'
        },
        TX: {
          bg: 'FF3B82F6',
          font: 'FFFFFFFF'
        },
        PN: {
          bg: 'FF92400E',
          font: 'FFFFFFFF'
        },
        KP: {
          bg: 'FFA16207',
          font: 'FFFFFFFF'
        }
      };
      const wb = new ExcelJS.Workbook;
      const ws = wb.addWorksheet(`วันหยุด ${currentViewDept}`);
      ws.views = [ {
        state: 'frozen',
        xSplit: 4,
        ySplit: 1
      } ];
      let headers = [ 'ลำดับ', 'ชื่อพนักงาน', 'กะที่ทำ', 'รวมวันหยุด' ];
      for (let d = 1; d <= daysInMonth; d++) headers.push(String(d));
      const headerRow = ws.addRow(headers);
      headerRow.eachCell((cell => {
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: {
            argb: 'FF1E293B'
          }
        };
        cell.font = {
          color: {
            argb: 'FFFFFFFF'
          },
          bold: true
        };
        cell.alignment = {
          horizontal: 'center',
          vertical: 'middle'
        };
        cell.border = {
          top: {
            style: 'thin',
            color: {
              argb: 'FF334155'
            }
          },
          left: {
            style: 'thin',
            color: {
              argb: 'FF334155'
            }
          },
          bottom: {
            style: 'thin',
            color: {
              argb: 'FF334155'
            }
          },
          right: {
            style: 'thin',
            color: {
              argb: 'FF334155'
            }
          }
        };
      }));
      staffList.forEach(((u, index) => {
        let rowData = [ index + 1, u.username, (u.allowed_shift || '-').replace('กะ', ''), 0 ];
        let leaveCount = 0;
        let dailyReasons = [];
        for (let d = 1; d <= daysInMonth; d++) {
          const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
          let rsn = bookedMap.get(`${u.id}_${dateStr}`);
          if (rsn) {
            leaveCount++;
            if (rsn === 'Table-Booking') rsn = 'X';
            dailyReasons.push(rsn);
          } else {
            dailyReasons.push('');
          }
        }
        rowData[3] = leaveCount;
        const excelRow = ws.addRow(rowData.concat(dailyReasons));
        for (let d = 1; d <= daysInMonth; d++) {
          const cellVal = dailyReasons[d - 1];
          const cell = excelRow.getCell(d + 4);
          cell.alignment = {
            horizontal: 'center',
            vertical: 'middle'
          };
          cell.border = {
            top: {
              style: 'thin',
              color: {
                argb: 'FFE2E8F0'
              }
            },
            left: {
              style: 'thin',
              color: {
                argb: 'FFE2E8F0'
              }
            },
            bottom: {
              style: 'thin',
              color: {
                argb: 'FFE2E8F0'
              }
            },
            right: {
              style: 'thin',
              color: {
                argb: 'FFE2E8F0'
              }
            }
          };
          if (cellVal && styleMap[cellVal]) {
            cell.fill = {
              type: 'pattern',
              pattern: 'solid',
              fgColor: {
                argb: styleMap[cellVal].bg
              }
            };
            cell.font = {
              color: {
                argb: styleMap[cellVal].font
              },
              bold: true
            };
          }
        }
        excelRow.getCell(1).alignment = {
          horizontal: 'center'
        };
        excelRow.getCell(2).font = {
          bold: true
        };
        excelRow.getCell(3).alignment = {
          horizontal: 'center'
        };
        excelRow.getCell(4).alignment = {
          horizontal: 'center'
        };
        excelRow.getCell(4).font = {
          bold: true,
          color: {
            argb: 'FFEF4444'
          }
        };
      }));
      ws.columns.forEach(((col, index) => {
        if (index === 0) col.width = 6; else if (index === 1) col.width = 20; else if (index === 2) col.width = 10; else if (index === 3) col.width = 12; else col.width = 5;
      }));
      const buffer = await wb.xlsx.writeBuffer();
      const blob = new Blob([ buffer ], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `ตารางวันหยุด_${currentViewDept}_${monthName}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout((() => URL.revokeObjectURL(url)), 2e3);
      Swal.fire({
        icon: 'success',
        title: 'ดาวน์โหลดไฟล์ Excel สำเร็จ!',
        timer: 1500,
        showConfirmButton: false
      });
    } catch (err) {
      Swal.fire('เกิดข้อผิดพลาด', 'ไม่สามารถสร้างไฟล์ Excel ได้: ' + err.message, 'error');
    }
  }));
};

window.historyFilterType = 'all';

window.openHistoryModal = async function() {
  window.historyFilterType = 'all';
  let htmlContent = `\n        <div class="text-left w-full">\n            <div class="relative mb-3">\n                <span class="material-icons absolute left-3 top-3 text-gray-400 text-lg">search</span>\n                <input type="text" id="historySearch" placeholder="พิมพ์ชื่อพนักงานเพื่อค้นหา..." class="w-full pl-10 pr-4 py-3 border border-slate-300 dark:border-slate-600 rounded-xl bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-white font-bold outline-none focus:ring-2 focus:ring-indigo-500 shadow-inner transition" onkeyup="debounceHistorySearch()">\n            </div>\n            <div id="historyFilterTabs" class="flex items-center gap-2 mb-4">\n                <button type="button" data-filter="all" onclick="window.setHistoryFilter('all')" class="hist-tab-btn px-3.5 py-1.5 rounded-lg text-xs font-black border transition"><span class="material-icons text-[13px] align-middle mr-1">list</span>หมด</button>\n                <button type="button" data-filter="จอง" onclick="window.setHistoryFilter('จอง')" class="hist-tab-btn px-3.5 py-1.5 rounded-lg text-xs font-black border transition"><span class="material-icons text-[13px] align-middle mr-1">event_available</span>จอง</button>\n                <button type="button" data-filter="ยกเลิก" onclick="window.setHistoryFilter('ยกเลิก')" class="hist-tab-btn px-3.5 py-1.5 rounded-lg text-xs font-black border transition"><span class="material-icons text-[13px] align-middle mr-1">event_busy</span>ยกเลิก</button>\n            </div>\n            <div class="overflow-hidden rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-sm">\n                <div class="overflow-y-auto max-h-[60vh] custom-scrollbar">\n                    <table class="w-full text-sm text-left">\n                        <thead class="text-[11px] text-gray-500 dark:text-gray-400 uppercase tracking-wider bg-slate-100 dark:bg-slate-900 sticky top-0 z-10 shadow-sm">\n                            <tr><th class="px-4 py-3 font-bold w-[15%]">เวลาที่กด</th><th class="px-4 py-3 font-bold w-[30%]">ชื่อพนักงาน</th><th class="px-4 py-3 font-bold w-[30%]">สถานะ / ทำรายการ</th><th class="px-4 py-3 font-bold w-[25%]">สำหรับวันที่</th></tr>\n                        </thead>\n                        <tbody id="historyTableBody" class="divide-y divide-gray-100 dark:divide-slate-700/50">\n                            <tr><td colspan="4" class="text-center p-10"><span class="material-icons animate-spin text-4xl text-indigo-500">sync</span></td></tr>\n                        </tbody>\n                    </table>\n                </div>\n            </div>\n        </div>\n    `;
  Swal.fire({
    title: `\n            <div class="flex items-center gap-3 border-b border-slate-200 dark:border-slate-700 pb-3">\n                <div class="w-10 h-10 rounded-full bg-indigo-100 dark:bg-indigo-900/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shadow-inner"><span class="material-icons text-xl">history</span></div>\n                <div class="text-left">\n                    <div class="text-xl font-black text-slate-800 dark:text-white tracking-wide">ประวัติการกด <span class="text-indigo-500">(${currentViewDept})</span></div>\n                    <div class="text-xs text-gray-500 font-normal mt-0.5">แสดงข้อมูลการ จอง/ยกเลิก วันหยุดล่าสุด</div>\n                </div>\n            </div>\n        `,
    html: htmlContent,
    width: '700px',
    showConfirmButton: false,
    showCloseButton: true,
    customClass: {
      popup: 'dark:bg-slate-800 dark:text-white rounded-[1.5rem] shadow-2xl p-6'
    },
    didOpen: () => {
      window.paintHistoryFilterTabs();
      fetchHistoryLogs();
    }
  });
};

window.debounceHistorySearch = function() {
  clearTimeout(window.historySearchTimer);
  window.historySearchTimer = setTimeout((() => {
    fetchHistoryLogs();
  }), 500);
};

window.setHistoryFilter = function(type) {
  window.historyFilterType = type;
  window.paintHistoryFilterTabs();
  fetchHistoryLogs();
};

window.paintHistoryFilterTabs = function() {
  const wrap = document.getElementById('historyFilterTabs');
  if (!wrap) return;
  wrap.querySelectorAll('.hist-tab-btn').forEach((btn => {
    const active = btn.dataset.filter === window.historyFilterType;
    btn.className = 'hist-tab-btn px-3.5 py-1.5 rounded-lg text-xs font-black border transition ' + (active ? 'bg-indigo-500 border-indigo-500 text-white shadow-sm' : 'bg-slate-100 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-gray-400 hover:bg-slate-200 dark:hover:bg-slate-800');
  }));
};

window.fetchHistoryLogs = async function() {
  const search = document.getElementById('historySearch').value.trim();
  const tbody = document.getElementById('historyTableBody');
  let query = appDB.from('leave_logs').select('*').eq('department', currentViewDept).order('created_at', {
    ascending: false
  }).limit(100);
  if (search) query = query.ilike('username', `%${search}%`);
  if (window.historyFilterType === 'จอง') query = query.ilike('action_type', 'จอง%'); else if (window.historyFilterType === 'ยกเลิก') query = query.eq('action_type', 'ยกเลิก');
  const {data: data, error: error} = await query;
  if (error || !data || data.length === 0) {
    tbody.innerHTML = `<tr><td colspan="4" class="text-center p-10 text-gray-400 font-bold"><span class="material-icons text-5xl opacity-20 mb-2">${error ? 'error_outline' : 'search_off'}</span><br>${error ? 'โหลดประวัติไม่สำเร็จ: ' + window.escapeHtml(error.message) : 'ไม่พบข้อมูลประวัติ'}</td></tr>`;
    return;
  }
  const thaiMonths = [ "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค." ];
  let rows = '';
  data.forEach((log => {
    const dateObj = new Date(log.created_at);
    const timeStr = dateObj.toLocaleTimeString('th-TH', {
      hour: '2-digit',
      minute: '2-digit'
    });
    const dateStr = dateObj.toLocaleDateString('th-TH', {
      day: '2-digit',
      month: 'short'
    });
    let displayLeaveDate = log.leave_date;
    try {
      const [lY, lM, lD] = log.leave_date.split('-');
      displayLeaveDate = `${parseInt(lD)} ${thaiMonths[parseInt(lM) - 1]} ${parseInt(lY) + 543}`;
    } catch (e) {}
    let actionBadge = '';
    let rowClass = 'hover:bg-slate-50 dark:hover:bg-slate-700/30 transition duration-200';
    if (log.action_type.includes('จอง')) {
      let leaveType = log.action_type.replace('จอง [', '').replace(']', '').trim();
      if (!leaveType || leaveType === 'จอง') leaveType = 'X';
      actionBadge = `<div class="flex items-center gap-1.5"><span class="bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/50 px-2 py-1 rounded-md text-[11px] font-black flex items-center gap-1 shadow-sm"><span class="material-icons text-[14px]">event_available</span> จอง</span><span class="bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-gray-200 border border-slate-300 dark:border-slate-600 px-2 py-1 rounded-md text-[10px] font-bold shadow-sm">${window.escapeHtml(leaveType)}</span></div>`;
    } else {
      rowClass = 'bg-red-50/40 dark:bg-red-900/10 hover:bg-red-50 dark:hover:bg-red-900/20 transition duration-200';
      actionBadge = `<div class="flex items-center gap-1.5"><span class="bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-800/50 px-2 py-1 rounded-md text-[11px] font-black flex items-center gap-1 shadow-sm"><span class="material-icons text-[14px]">event_busy</span> ยกเลิก</span></div>`;
    }
    let actorHtml = log.actor_name !== log.username ? `<div class="text-[10px] text-orange-500 dark:text-orange-400 mt-1 flex items-center gap-1 font-bold"><span class="material-icons text-[12px]">support_agent</span> แอดมิน ${window.escapeHtml(log.actor_name)} กดให้</div>` : `<div class="text-[10px] text-gray-400 mt-1 flex items-center gap-1"><span class="material-icons text-[12px]">touch_app</span> กดด้วยตัวเอง</div>`;
    rows += `<tr class="${rowClass}"><td class="px-4 py-3 align-top"><div class="font-mono text-xs font-black text-indigo-500 dark:text-indigo-400">${timeStr} น.</div><div class="text-[10px] text-gray-500 font-bold mt-0.5">${dateStr}</div></td><td class="px-4 py-3 align-top"><div class="font-black text-sm text-slate-800 dark:text-white tracking-wide">${window.escapeHtml(log.username)}</div>${actorHtml}</td><td class="px-4 py-3 align-top">${actionBadge}</td><td class="px-4 py-3 align-top"><div class="font-extrabold text-xs text-slate-700 dark:text-gray-200 bg-white dark:bg-slate-900 inline-block px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 shadow-sm flex items-center gap-1.5 w-fit"><span class="material-icons text-gray-400 text-[14px]">today</span> ${displayLeaveDate}</div></td></tr>`;
  }));
  tbody.innerHTML = rows;
};

window.toggleLeaveStatus = async function(isChecked) {
  const statusValue = isChecked ? 'true' : 'false';
  Swal.fire({
    title: 'กำลังบันทึก...',
    allowOutsideClick: false,
    didOpen: () => Swal.showLoading()
  });
  try {
    if (typeof appDB === 'undefined') throw new Error('ไม่พบตัวแปรเชื่อมต่อฐานข้อมูล');
    const _saveDept = currentViewDept;
    const upsertRows = [ {
      key: `${_saveDept}_is_open`,
      value: statusValue
    } ];
    const _subTr = window.getDepts('trainer').filter((t => t.family === _saveDept)).map((t => t.id));
    _subTr.forEach((t => upsertRows.push({ key: `${t}_is_open`, value: statusValue })));
    const {error: error} = await appDB.from('settings').upsert(upsertRows);
    if (error) throw error;
    if (deptSettings[_saveDept]) deptSettings[_saveDept].isOpen = isChecked;
    if (deptSettings[currentViewDept]) deptSettings[currentViewDept].isOpen = isChecked;
    _subTr.forEach((t => { if (deptSettings[t]) deptSettings[t].isOpen = isChecked; }));
    if (typeof checkBookingWindow === 'function') checkBookingWindow();
    if (typeof renderLeaveTable === 'function') renderLeaveTable();
    if (typeof window._leaveOpenSigNow === 'function') window._leaveOpenSig = window._leaveOpenSigNow();
    if (typeof window.leaveNotify === 'function') window.leaveNotify('settings_changed');
    Swal.fire({
      icon: 'success',
      title: 'บันทึกสำเร็จ!',
      text: `ระบบจองวันหยุดถูก ${isChecked ? 'เปิด' : 'ปิด'} แล้ว`,
      timer: 1500,
      showConfirmButton: false
    });
  } catch (error) {
    console.error('Toggle Leave Error:', error);
    Swal.fire('เกิดข้อผิดพลาด', error.message, 'error');
    if (document.getElementById('setForceOpen')) document.getElementById('setForceOpen').checked = !isChecked;
  }
};

window.logLeaveAction = async function(action, userId, username, dateStr) {
  window._leaveSheetMarkDirty(dateStr);
  try {
    if (typeof appDB !== 'undefined') {
      await appDB.from('leave_logs').insert({
        action_type: action,
        user_id: userId,
        username: username,
        actor_name: typeof currentUser !== 'undefined' && currentUser.username ? currentUser.username : 'Unknown',
        leave_date: dateStr,
        department: typeof currentViewDept !== 'undefined' && currentViewDept ? currentViewDept : window.defaultDeptId()
      });
    }
  } catch (err) {
    console.error("Log Error:", err);
  }
};

let leaveSearchTimeout = null;

window.onLeaveSearch = function() {
  clearTimeout(leaveSearchTimeout);
  leaveSearchTimeout = setTimeout((() => {
    renderLeaveTable();
  }), 300);
};

window.openManageSpecialModal = async function() {
  const users = GLOBAL_USER_LIST.filter((u => u && u.username)).sort(((a, b) => a.username.localeCompare(b.username)));
  window.specialGroupUserIds = window.specialGroupUserIds || [];
  let html = `\n        <div class="flex flex-col h-full text-left">\n            <div class="sticky top-0 bg-white dark:bg-slate-800 z-10 pb-2 border-b border-gray-200 dark:border-gray-600 mb-2">\n                <input type="text" id="specialSearchInput" onkeyup="filterSpecialList()" placeholder="🔍 พิมพ์ชื่อเพื่อค้นหา..." \n                    class="w-full p-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-gray-50 dark:bg-slate-700 text-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-amber-500 transition font-bold text-sm">\n            </div>\n            <div id="specialListContainer" class="max-h-[50vh] overflow-y-auto custom-scrollbar pr-1">\n    `;
  users.forEach((u => {
    const isSpecial = window.specialGroupUserIds.includes(String(u.id));
    const currentDept = window.normDept(u.department);
    let badgeColor = 'bg-blue-100 text-blue-700';
    if (window.deptIsTrainer(currentDept)) badgeColor = 'bg-cyan-100 text-cyan-700'; else if (window.deptMode(currentDept) === 'od') badgeColor = 'bg-pink-100 text-pink-700';
    html += `\n            <label class="flex items-center justify-between p-2 hover:bg-amber-50 dark:hover:bg-slate-700/50 rounded-lg cursor-pointer border-b border-gray-100 dark:border-gray-700 last:border-0 transition group">\n                <div class="flex items-center gap-2">\n                    <span class="staff-name font-bold text-sm text-slate-700 dark:text-gray-200 group-hover:text-amber-600 transition">${window.escapeHtml(u.username)}</span>\n                    <span class="text-[9px] font-bold ${badgeColor} px-1.5 py-0.5 rounded border border-black/5 shadow-sm">${currentDept}</span>\n                </div>\n                <input type="checkbox" class="special-cb w-5 h-5 rounded text-amber-600 focus:ring-amber-500 cursor-pointer border-gray-300" value="${u.id}" ${isSpecial ? 'checked' : ''}>\n            </label>\n        `;
  }));
  html += '</div></div>';
  const {value: selectedIds} = await Swal.fire({
    title: 'จัดการรายชื่อ (พนักงานใหม่)',
    html: html,
    showCancelButton: true,
    confirmButtonText: 'บันทึก',
    confirmButtonColor: '#f59e0b',
    cancelButtonText: 'ยกเลิก',
    width: '400px',
    customClass: {
      popup: 'dark:bg-slate-800 dark:text-white'
    },
    preConfirm: () => {
      const checkboxes = document.querySelectorAll('.special-cb:checked');
      const ids = [];
      checkboxes.forEach((cb => ids.push(String(cb.value))));
      return ids;
    }
  });
  if (selectedIds) {
    Swal.fire({
      title: 'กำลังบันทึกกลุ่ม...',
      didOpen: () => Swal.showLoading()
    });
    const prevSpecial = window.specialGroupUserIds;
    window.specialGroupUserIds = selectedIds;
    const {error: spErr} = await appDB.from('settings').upsert([ {
      key: 'leave_special_users',
      value: JSON.stringify(selectedIds)
    } ]);
    if (spErr) {
      window.specialGroupUserIds = prevSpecial;
      return Swal.fire('บันทึกไม่สำเร็จ', spErr.message, 'error');
    }
    window.renderLeaveTable();
    Swal.fire({
      icon: 'success',
      title: 'สำเร็จ',
      text: 'อัปเดตรายชื่อในกลุ่มเรียบร้อย',
      timer: 2e3,
      showConfirmButton: false
    });
  }
};

window.filterSpecialList = function() {
  const input = document.getElementById('specialSearchInput');
  const filter = input.value.toLowerCase();
  const container = document.getElementById('specialListContainer');
  const labels = container.getElementsByTagName('label');
  for (let i = 0; i < labels.length; i++) {
    const nameSpan = labels[i].querySelector('.staff-name');
    if (nameSpan) {
      const txtValue = nameSpan.textContent || nameSpan.innerText;
      labels[i].style.display = txtValue.toLowerCase().indexOf(filter) > -1 ? "flex" : "none";
    }
  }
};

window.removeFromSpecialDept = async function(id, username) {
  Swal.fire({
    title: 'ยืนยันการนำออก?',
    text: `ต้องการเอา ${username} ออกจากกลุ่มพิเศษนี้ใช่หรือไม่? (พนักงานจะยังอยู่ในแผนกปกติ)`,
    icon: 'warning',
    showCancelButton: true,
    confirmButtonColor: '#f59e0b',
    cancelButtonColor: '#64748b',
    confirmButtonText: 'ใช่, นำออกเลย',
    cancelButtonText: 'ยกเลิก'
  }).then((async result => {
    if (result.isConfirmed) {
      Swal.fire({
        title: 'กำลังนำออก...',
        allowOutsideClick: false,
        didOpen: () => Swal.showLoading()
      });
      const nextIds = (window.specialGroupUserIds || []).filter((uid => String(uid) !== String(id)));
      const {error: rmErr} = await appDB.from('settings').upsert([ {
        key: 'leave_special_users',
        value: JSON.stringify(nextIds)
      } ]);
      if (rmErr) return Swal.fire('นำออกไม่สำเร็จ', rmErr.message, 'error');
      window.specialGroupUserIds = nextIds;
      window.renderLeaveTable();
      Swal.fire({
        icon: 'success',
        title: 'นำออกสำเร็จ',
        timer: 1500,
        showConfirmButton: false
      });
    }
  }));
};

function getLeaveBadgeStyle(reason, baseDeptColor) {
  if (reason === 'X') return 'bg-red-500 border border-red-600';
  if (reason === 'XX') return 'bg-yellow-400 text-yellow-900 border border-yellow-500';
  if (reason === 'X4') return 'bg-fuchsia-500 border border-fuchsia-600';
  if (reason === 'KL') return 'bg-green-500 border border-green-600';
  if (reason === 'TX') return 'bg-blue-500 border border-blue-600';
  if (reason === 'PN') return 'bg-orange-500 border border-orange-600';
  if (reason === 'KP') return 'bg-stone-500 border border-stone-600';
  return baseDeptColor;
}

window.getLeaveBadgeStyle = getLeaveBadgeStyle;

window.subscribeScheduledTasksChanges = function() {
  if (window.scheduledTasksSubscription) appDB.removeChannel(window.scheduledTasksSubscription);
  window.scheduledTasksSubscription = appDB.channel('tasks-leave-sync').on('postgres_changes', {
    event: '*',
    schema: 'public',
    table: 'scheduled_tasks'
  }, (payload => {
    const row = payload && (payload.new && payload.new.task_type ? payload.new : payload.old) || {};
    if (row.task_type && row.task_type !== 'individual_shift_update') return;
    const leaveAppEl = document.getElementById('leaveApp');
    if (!leaveAppEl || leaveAppEl.classList.contains('hidden')) return;
    if (document.hidden) {
      window._leaveTaskStale = true;
      return;
    }
    clearTimeout(window._leaveTaskTimer);
    window._leaveTaskTimer = setTimeout((() => {
      if (typeof fetchLeaveData === 'function') fetchLeaveData();
    }), 1200);
  })).subscribe();
  if (typeof window.registerPageSubscription === 'function') window.registerPageSubscription(window.scheduledTasksSubscription);
};

// ===================== ลิงก์ชีตวันหยุดรายเดือน =====================
// ชีตเป็นต้นทางจริง · Google Apps Script อ่านชีตแล้วแก้ตารางใน K36 ให้ตรงเอง
// หน้านี้มีหน้าที่เดียว: เก็บลิงก์ของเดือนนั้นไว้ให้สคริปต์ใช้
//   settings.leave_sheet_YYYY-MM         = ลิงก์ที่คนวาง
//   settings.leave_sheet_status_YYYY-MM  = ผลรอบล่าสุดที่สคริปต์เขียนกลับมา
// วางได้ตั้งแต่วันที่ 1 ของเดือนนั้นเท่านั้น เพราะวันที่ 1 ชีตกรอกครบแล้ว
// วางก่อนนั้นคือเอาชีตที่ยังไม่เสร็จมาเป็นต้นทาง
window.LEAVE_SHEET_CODES = [ 'X', 'TX', 'KL', 'KP', 'X4', 'PN' ];

window._leaveSheetYm = function(d) {
  const x = d || (typeof currentCalendarDate !== 'undefined' ? currentCalendarDate : new Date);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`;
};
window._leaveSheetKey = function(d) { return 'leave_sheet_' + window._leaveSheetYm(d); };
window._leaveSheetStatusKey = function(d) { return 'leave_sheet_status_' + window._leaveSheetYm(d); };

window._leaveSheetMonthTx = function(d) {
  const th = [ 'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.' ];
  const x = d || (typeof currentCalendarDate !== 'undefined' ? currentCalendarDate : new Date);
  return `${th[x.getMonth()]} ${x.getFullYear() + 543}`;
};

// วางลิงก์ของเดือนไหน ได้ตั้งแต่วันที่เท่าไรของเดือนนั้น (settings.leave_sheet_open_day)
// 1 = ตั้งแต่วันแรกของเดือนนั้น (ค่าเริ่มต้น) · 3 = ลิงก์เดือนมกรา วางได้ตั้งแต่ 3 มกรา
// ตั้งช้ากว่าวันที่ 1 ได้ ถ้าชีตจริงเสร็จหลังวันที่ 1 · ค่ากลาง ใช้ร่วมทุกแผนก
window._leaveSheetOpenDay = 1;
window._leaveSheetLoadEarly = async function(fresh) {
  if (!fresh && window._leaveSheetEarlyLoaded) return window._leaveSheetOpenDay;
  try {
    const { data } = await appDB.from('settings').select('value').eq('key', 'leave_sheet_open_day').maybeSingle();
    const n = parseInt(data && data.value, 10);
    window._leaveSheetOpenDay = (isFinite(n) && n >= 1 && n <= 31) ? n : 1;
  } catch (e) {}
  window._leaveSheetEarlyLoaded = true;
  return window._leaveSheetOpenDay;
};

// วันแรกที่วางลิงก์ของเดือนนั้นได้ — วันที่ที่ตั้งไว้ ของเดือนนั้นเอง
window._leaveSheetOpenFrom = function(d) {
  const x = d || (typeof currentCalendarDate !== 'undefined' ? currentCalendarDate : new Date);
  const last = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate();
  const day = Math.min(Math.max(window._leaveSheetOpenDay || 1, 1), last);   // ตั้ง 31 ในเดือนที่มี 30 วัน → วันสุดท้าย
  return new Date(x.getFullYear(), x.getMonth(), day);
};

// ยังไม่ถึงวันเปิดให้วาง = ชีตอาจยังกรอกไม่เสร็จ หรือยังเป็นข้อมูลเดือนเก่าที่ก๊อปมา
window._leaveSheetTooEarly = function(d) {
  const today = new Date;
  return window._leaveSheetOpenFrom(d) > new Date(today.getFullYear(), today.getMonth(), today.getDate());
};

window._leaveSheetParse = function(raw) {
  const v = String(raw || '').trim();
  if (!v) return { url: '' };
  if (v[0] === '{') { try { return { url: String(JSON.parse(v).url || '') }; } catch (e) { return { url: '' }; } }
  return { url: v };
};

window.openLeaveSheetLink = function() {
  const u = window._leaveSheetCfg && window._leaveSheetCfg.url;
  if (u) window.open(u, '_blank', 'noopener');
};

// ปุ่มบนแถบเครื่องมือ: เขียวคือเดือนนี้มีลิงก์แล้ว เทาคือยังไม่มี
window.refreshLeaveSheetBtn = async function() {
  const b = document.getElementById('btnLeaveSheet');       // หน้าอื่นที่โหลดสคริปต์ชุดนี้ไม่มีปุ่มนี้
  const bar = document.getElementById('leaveSheetBar');
  if (!b && !bar) return;
  let raw = '';
  try {
    const { data } = await appDB.from('settings').select('value').eq('key', window._leaveSheetKey()).maybeSingle();
    raw = data && data.value || '';
  } catch (e) {}
  await window._leaveSheetLoadEarly();
  const cfg = window._leaveSheetParse(raw);
  window._leaveSheetCfg = cfg;
  // เดือนนี้ตามชีตอยู่ แต่สคริปต์เงียบไปนาน → เตือนว่าซิงก์ค้าง
  const beat = cfg.url ? await window._leaveSheetBeatStale() : { stale: false };
  window._leaveSheetBeat = beat;
  if (bar) {
    bar.classList.toggle('hidden', !cfg.url);              // แถบบอกทุกคนว่าเดือนนี้ตามชีต
    bar.classList.toggle('stale', !!beat.stale);
    const tx = bar.querySelector('.lv-sheetbar-tx');
    const ic = bar.querySelector('.material-icons');
    if (ic) ic.textContent = beat.stale ? 'sync_problem' : 'cloud_sync';
    const ttl = bar.querySelector('b');
    if (ttl) ttl.textContent = beat.stale ? 'ซิงก์ค้าง' : 'เดือนนี้ตามชีต';
    if (tx) {
      tx.textContent = beat.stale
        ? `ตัวซิงก์ไม่ตอบสนอง${beat.at ? ' · เคาะล่าสุด ' + beat.at : ' · ไม่เคยเคาะเลย'} — ชีตกับตารางนี้อาจไม่ตรงกันอยู่`
        : 'วันหยุดของเดือนนี้ยึดตาม Google Sheet — แก้ที่ชีตแล้วระบบตามให้เองในไม่กี่วินาที · แก้ในนี้จะถูกดึงกลับให้ตรงชีต';
    }
  }
  if (!b) return;
  const canMg = typeof window.leaveCanManage === 'function'
    && window.leaveCanManage(typeof currentViewDept !== 'undefined' ? currentViewDept : '');
  b.classList.toggle('hidden', !canMg);                     // ปุ่มวางลิงก์เฉพาะคนจัดการวันหยุด
  b.classList.toggle('off', !cfg.url);
  b.classList.toggle('stale', !!(cfg.url && beat.stale));
  const t = document.getElementById('btnLeaveSheetTx');
  if (t) t.textContent = cfg.url ? (beat.stale ? 'ชีต ⚠' : 'ชีต ✓') : (window._leaveSheetTooEarly() ? 'ชีต (รอวันที่ 1)' : 'ยังไม่มีชีต');
};

// ผลรอบล่าสุดที่สคริปต์เขียนไว้
window._leaveSheetStatusHtml = async function() {
  const beat = window._leaveSheetBeat || await window._leaveSheetBeatStale();
  let st = null;
  try {
    const { data } = await appDB.from('settings').select('value').eq('key', window._leaveSheetStatusKey()).maybeSingle();
    if (data && data.value) st = JSON.parse(data.value);
  } catch (e) {}
  const esc = v => window.escapeHtml ? window.escapeHtml(String(v)) : String(v);
  const box = (c, t) => `<div style="margin-top:10px;padding:8px 11px;border-radius:10px;font-size:12px;line-height:1.7;text-align:left;background:${c}1a;border:1px solid ${c}55;color:var(--k-tx2)">${t}</div>`;
  const beatBox = beat.stale
    ? box('#f59e0b', '<b style="color:#fde68a">ตัวซิงก์ไม่ตอบสนอง</b>'
        + `<br><span style="color:#94a3b8">${beat.at ? 'เคาะล่าสุด ' + esc(beat.at) + ' (' + esc(beat.mins) + ' นาทีมาแล้ว)' : 'ไม่เคยเคาะเลย — อาจยังไม่ได้ติดตั้ง'}`
        + ' · ไปดูที่ script.google.com ว่าตัวตั้งเวลายังอยู่ไหม แล้วรัน installOnce อีกครั้ง</span>')
    : '';
  if (!st) {
    return beatBox + box('#64748b', '<b style="color:#94a3b8">ยังไม่เคยตรวจเดือนนี้</b>'
      + '<br><span style="color:#94a3b8">วางลิงก์แล้วรอราว 1 นาที ผลจะขึ้นตรงนี้</span>');
  }
  if (st.skip) {
    return beatBox + box('#ef4444', `<b style="color:#fca5a5">ไม่ซิงก์ให้</b> · ${esc(st.at || '')}<br>${esc(st.skip)}`);
  }
  let t = `<b style="color:#86efac">ซิงก์ล่าสุด ${esc(st.at || '')}</b>`
    + `<br>เพิ่ม ${st.add || 0} · แก้ ${st.edit || 0} · ลบ ${st.del || 0} · ตรงกันแล้ว ${st.people || 0} คน`;
  if (st.tabs && st.tabs.length) t += `<br><span style="color:#94a3b8">แท็บที่อ่าน: ${esc(st.tabs.join(' · '))}</span>`;
  if (st.blank) t += `<br><span style="color:#94a3b8">แถวในชีตยังว่าง ${st.blank} คน — ไม่ลบวันหยุดของเขา</span>`;
  if (st.missing) t += `<br><span style="color:#fbbf24">หาชื่อใน K36 ไม่เจอ ${st.missing} คน${st.missing_names && st.missing_names.length ? ': ' + esc(st.missing_names.join(', ')) : ''}</span>`;
  return beatBox + box('#22c55e', t);
};

window.openLeaveSheetModal = async function() {
  if (!(typeof window.leaveCanManage === 'function'
    && window.leaveCanManage(typeof currentViewDept !== 'undefined' ? currentViewDept : ''))) return;
  const key = window._leaveSheetKey(), mtx = window._leaveSheetMonthTx();

  // ยังไม่ถึงวันที่ 1 ของเดือนนั้น — ไม่เปิดช่องให้วางเลย
  await window._leaveSheetLoadEarly(true);
  if (window._leaveSheetTooEarly()) {
    const from = window._leaveSheetOpenFrom();
    const fromTx = from.toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric' });
    await Swal.fire({
      icon: 'info',
      title: `ยังวางลิงก์เดือน ${mtx} ไม่ได้`,
      html: '<div style="font-size:13px;line-height:1.8;color:var(--k-tx2);text-align:left">'
        + `วางได้ตั้งแต่ <b style="color:var(--k-tx-strong,#e2e8f0)">${fromTx}</b> เป็นต้นไป`
        + '<br><span style="color:#94a3b8;font-size:12px">กันไว้เพราะชีตเดือนใหม่มักก๊อปจากเดือนเก่าแล้วค่อยล้าง '
        + 'ถ้าผูกตอนยังไม่ล้าง ระบบจะเอาวันหยุดเดือนเก่ามาใส่เดือนใหม่ทั้งก้อน'
        + '<br>ปรับวันที่เปิดให้วางได้ที่ปุ่มชีตของเดือนปัจจุบัน</span></div>',
      background: 'var(--k-bg-1, #0b1120)',
      confirmButtonText: 'เข้าใจแล้ว',
      confirmButtonColor: '#475569',
      customClass: { popup: 'rounded-3xl border border-slate-700' }
    });
    return;
  }

  let cfg = window._leaveSheetCfg;
  if (cfg === undefined) {
    let raw = '';
    try { const { data } = await appDB.from('settings').select('value').eq('key', key).maybeSingle(); raw = data && data.value || ''; } catch (e) {}
    cfg = window._leaveSheetParse(raw);
  }
  const url = cfg.url;
  const hook = await window._leaveSheetHook(true);
  const early = window._leaveSheetOpenDay || 1;
  const stHtml = await window._leaveSheetStatusHtml();
  window._leaveSheetLiveBox();                        // กล่องสถานะอัปเดตเองขณะเปิดป๊อปอัปค้างไว้
  const r = await Swal.fire({
    title: `ลิงก์ชีตวันหยุด ${mtx}`,
    html: `<div style="text-align:left;font-size:12.5px;line-height:1.7;color:var(--k-tx2)">`
      + `วางลิงก์ Google Sheet ของเดือนนี้ ระบบจะตามชีตให้เองในไม่กี่วินาทีเมื่อมีคนแก้ชีต<br>`
      + `<b style="color:var(--k-tx-strong,#e2e8f0)">ชีตต้องเป็นของเดือน ${mtx}</b> — ถ้าวางผิดเดือน ระบบจะปฏิเสธและบอกเหตุไว้ตรงนี้<br>`
      + `ชีตต้องเปิดให้ "ใครมีลิงก์ก็ดูได้"<br>`
      + `<span style="color:#64748b">ระบบดูเฉพาะรหัส ${window.LEAVE_SHEET_CODES.join(' · ')} — รหัสอื่นไม่แตะ</span></div>`
      + `<input id="lvSheetUrl" class="swal2-input" style="font-size:12px" placeholder="https://docs.google.com/spreadsheets/d/..." value="${window.escapeHtml ? window.escapeHtml(url || '') : (url || '')}">`
      + `<details style="text-align:left;margin-top:6px"><summary style="cursor:pointer;font-size:12px;color:#94a3b8">URL ปลุกสคริปต์ (วางครั้งเดียว ใช้ร่วมทุกเดือน)</summary>`
      + `<div style="font-size:11.5px;line-height:1.7;color:#64748b;margin-top:5px">`
      + `ไม่วางก็ได้ ระบบยังตามชีตให้เองไม่เกิน 1 นาที · วางแล้วจะเหลือระดับวินาที<br>`
      + `ที่ script.google.com → Deploy → New deployment → Web app · Execute as: Me · Who has access: Anyone → คัดลอก URL ที่ลงท้าย /exec</div>`
      + `<input id="lvSheetHook" class="swal2-input" style="font-size:11.5px;margin-left:0;width:100%" placeholder="https://script.google.com/macros/s/.../exec" value="${window.escapeHtml ? window.escapeHtml(hook || '') : (hook || '')}">`
      + `<div style="font-size:11.5px;line-height:1.7;color:#64748b;margin-top:9px">`
      + `<b style="color:#94a3b8">เปิดให้วางลิงก์ได้ตั้งแต่วันที่</b> (ของเดือนนั้นเอง)<br>`
      + `ใส่ 1 = วางได้ตั้งแต่วันแรกของเดือน (ค่าเริ่มต้น)<br>`
      + `ใส่ 3 = ลิงก์เดือนมกรา ต้องรอถึง 3 มกราถึงจะวางได้ — ใช้เมื่อชีตเสร็จช้ากว่าวันที่ 1</div>`
      + `<input id="lvSheetEarly" type="number" min="1" max="31" class="swal2-input" style="font-size:12px;margin-left:0;width:110px" value="${early}">`
      + `</details>`
      + `<div class="lv-sheet-live">${stHtml}</div>`,
    background: 'var(--k-bg-1, #0b1120)',
    showCancelButton: true,
    confirmButtonText: 'บันทึก',
    confirmButtonColor: '#16a34a',
    cancelButtonText: 'ปิด',
    cancelButtonColor: '#475569',
    showDenyButton: !!url,
    denyButtonText: 'ลบลิงก์',
    denyButtonColor: '#b91c1c',
    customClass: { popup: 'rounded-3xl border border-slate-700' },
    preConfirm: () => {
      const v = String((document.getElementById('lvSheetUrl') || {}).value || '').trim();
      if (!v) return Swal.showValidationMessage('ยังไม่ได้วางลิงก์');
      if (!/\/spreadsheets\/d\/[A-Za-z0-9_-]{20,}/.test(v)) return Swal.showValidationMessage('ไม่ใช่ลิงก์ Google Sheet');
      if (window._leaveSheetTooEarly()) return Swal.showValidationMessage(`วางได้ตั้งแต่วันที่ 1 ของเดือน ${mtx}`);
      const h = String((document.getElementById('lvSheetHook') || {}).value || '').trim();
      if (h && !/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec/.test(h)) {
        return Swal.showValidationMessage('URL ปลุกต้องเป็นของ script.google.com และลงท้าย /exec');
      }
      const e = parseInt((document.getElementById('lvSheetEarly') || {}).value, 10);
      if (!isFinite(e) || e < 1 || e > 31) return Swal.showValidationMessage('วันที่ต้องเป็น 1 ถึง 31');
      return { url: v, hook: h, early: e };
    }
  });
  window._leaveSheetLiveStop();
  if (r.isDenied) {
    try {
      await appDB.from('settings').delete().eq('key', key);
      await appDB.from('settings').delete().eq('key', window._leaveSheetStatusKey());
      window._leaveSheetCfg = { url: '' };
      await window.refreshLeaveSheetBtn();
      Swal.fire({ icon: 'success', title: 'ลบลิงก์แล้ว', text: `${mtx} จะไม่ซิงก์กับชีตอีก`, timer: 1600, showConfirmButton: false });
    } catch (e) { Swal.fire('ลบไม่สำเร็จ', e.message || String(e), 'error'); }
    return;
  }
  if (!r.isConfirmed) return;
  try {
    // ล้างสถานะเก่าก่อน ไม่ให้ผลของลิงก์เดิมค้างอยู่จนเข้าใจผิด
    // ล้างสถานะเก่าเฉพาะตอนลิงก์เปลี่ยนจริง — ถ้าลิงก์เดิม สคริปต์จะไม่ตรวจซ้ำ
    // (มันเห็นว่าไม่มีอะไรใหม่) คำว่า "กำลังตรวจ" ก็จะค้างทั้งที่ของเดิมถูกต้องอยู่แล้ว
    const changed = r.value.url !== url;
    const rows = [ { key: key, value: r.value.url } ];
    if (changed) rows.push({ key: window._leaveSheetStatusKey(), value: JSON.stringify({ at: '', skip: 'กำลังตรวจลิงก์ — รอสักครู่' }) });
    if (r.value.hook !== hook) rows.push({ key: 'leave_sheet_hook', value: r.value.hook });
    if (r.value.early !== early) rows.push({ key: 'leave_sheet_open_day', value: String(r.value.early) });
    const { error } = await appDB.from('settings').upsert(rows);
    if (error) throw error;
    window._leaveSheetCfg = window._leaveSheetParse(r.value.url);
    window._leaveSheetHookUrl = r.value.hook;
    window._leaveSheetOpenDay = r.value.early;
    if (typeof window.clearSettingCache === 'function') window.clearSettingCache();
    const woke = await window._leaveSheetPing();
    await window.refreshLeaveSheetBtn();
    if (changed) window._leaveSheetWatch();           // ตามผลให้เอง ไม่ต้องรอ realtime ไม่ต้อง F5
    Swal.fire({
      icon: 'success', title: 'บันทึกแล้ว',
      text: woke
        ? 'ปลุกสคริปต์ให้ตรวจแล้ว ผลขึ้นในปุ่มชีตในไม่กี่วินาที'
        : 'ระบบจะตรวจว่าลิงก์เป็นชีตของเดือนนี้จริงไหม ผลขึ้นในปุ่มชีตภายใน 1 นาที',
      timer: 2600, showConfirmButton: false
    });
  } catch (e) { Swal.fire('บันทึกไม่สำเร็จ', e.message || String(e), 'error'); }
};

// เดือนนั้นตามชีตอยู่ไหม แล้วมีคนแก้วันหยุดด้วยมือ → ปั๊มธงให้สคริปต์รู้
// สคริปต์อ่าน settings ทุกรอบอยู่แล้ว (ถูกมาก) เห็นธงเปลี่ยนก็ตรวจเต็มรอบนั้นเลย
// ไม่ต้องรอรอบตรวจประจำชั่วโมง → ของที่แก้มือถูกดึงกลับให้ตรงชีตในไม่เกินหนึ่งรอบ
window._leaveSheetMarkDirty = async function(dateStr) {
  try {
    const d = new Date(String(dateStr || '').slice(0, 10));
    if (isNaN(d)) return;
    const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const link = typeof window.getSettingCached === 'function'
      ? await window.getSettingCached('leave_sheet_' + ym)
      : null;
    if (!link) return;                                  // เดือนนั้นไม่ได้ตามชีต ไม่ต้องปั๊ม
    await appDB.from('settings').upsert([ { key: 'leave_sheet_dirty_' + ym, value: new Date().toISOString() } ]);
    window._leaveSheetPing();                           // ปลุกให้ตรวจเดี๋ยวนี้ ไม่รอรอบ (ไม่รอผล)
  } catch (e) {}                                        // ปั๊มไม่ได้ก็ไม่เป็นไร รอบสำรองยังเก็บตก
};

// สคริปต์เคาะบอกว่ายังเดินอยู่ทุก 10 นาที (settings.leave_sheet_beat)
// เงียบไปนานกว่านี้แปลว่ามันไม่ได้รันเลย ซึ่งเป็นกรณีที่ไม่มีเมลเตือน
// (ตัวตั้งเวลาถูกลบ บัญชีถูกถอนสิทธิ์ ฯลฯ) → ขึ้นเตือนในหน้าเอง
window.LEAVE_SHEET_STALE_MIN = 25;
window._leaveSheetBeatStale = async function() {
  try {
    const { data } = await appDB.from('settings').select('value').eq('key', 'leave_sheet_beat').maybeSingle();
    if (!data || !data.value) return { stale: true, at: '' };
    const ts = new Date(data.value);
    if (isNaN(ts)) return { stale: true, at: '' };
    const mins = (Date.now() - ts.getTime()) / 60000;
    return { stale: mins > window.LEAVE_SHEET_STALE_MIN, at: ts.toLocaleString('th-TH', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }), mins: Math.round(mins) };
  } catch (e) { return { stale: false, at: '' }; }
};

// URL ปลุกสคริปต์ (settings.leave_sheet_hook) — วางครั้งเดียว ใช้ร่วมทุกเดือน
window._leaveSheetHook = async function(fresh) {
  if (!fresh && window._leaveSheetHookUrl !== undefined) return window._leaveSheetHookUrl;
  let v = '';
  try {
    const { data } = await appDB.from('settings').select('value').eq('key', 'leave_sheet_hook').maybeSingle();
    v = String(data && data.value || '').trim();
  } catch (e) {}
  window._leaveSheetHookUrl = v;
  return v;
};

// ปลุกสคริปต์ให้ตรวจเดี๋ยวนี้ ไม่ต้องรอรอบ
// ยิงแบบไม่สนคำตอบ (no-cors) เพราะ Apps Script ไม่ได้ตั้ง CORS ให้อ่านคำตอบข้ามโดเมน
// ผลที่ต้องการไม่ได้อยู่ในคำตอบ แต่อยู่ที่สคริปต์เขียนสถานะกลับมาแล้ว realtime ดันขึ้นหน้าจอ
// ยิงไม่ถึงก็ไม่พัง รอบสำรองของสคริปต์ยังเก็บตกให้เหมือนเดิม
window._leaveSheetPing = async function() {
  try {
    const u = await window._leaveSheetHook();
    if (!u) return false;
    await fetch(u, { method: 'GET', mode: 'no-cors', cache: 'no-store', keepalive: true });
    return true;
  } catch (e) { return false; }
};

// ───── ตามผลซิงก์ให้เอง ไม่ต้องรอ realtime ไม่ต้องกด F5 ─────
// realtime ของ settings เช็กรายการคีย์ใหม่ทุก 2 นาที จังหวะไม่พอดีก็ต้องรอ
// หลังบันทึกลิงก์ เราจึงไล่ถามเองสั้น ๆ จนกว่าสถานะจะเปลี่ยน หรือครบเวลา
window._leaveSheetWatch = function(sec) {
  clearInterval(window._leaveSheetWatchT);
  const until = Date.now() + (sec || 90) * 1000;
  const key = window._leaveSheetStatusKey();
  let seen = null;
  window._leaveSheetWatchT = setInterval((async () => {
    if (Date.now() > until) { clearInterval(window._leaveSheetWatchT); return; }
    let cur = null;
    try {
      const { data } = await appDB.from('settings').select('value').eq('key', key).maybeSingle();
      cur = data && data.value || '';
    } catch (e) { return; }
    if (seen === null) { seen = cur; return; }
    if (cur === seen) return;
    clearInterval(window._leaveSheetWatchT);
    await window.refreshLeaveSheetBtn();
  }), 3000);
};

// กล่องสถานะในป๊อปอัปอ่านครั้งเดียวตอนเปิด เปิดค้างไว้จะไม่เปลี่ยนตาม
// ตัวนี้คอยเขียนทับกล่องนั้นให้ ตราบใดที่ป๊อปอัปยังเปิดอยู่
window._leaveSheetLiveBox = function() {
  clearInterval(window._leaveSheetBoxT);
  let last = '';
  window._leaveSheetBoxT = setInterval((async () => {
    const pop = document.querySelector('.swal2-popup');
    const anchor = document.getElementById('lvSheetUrl');
    if (!pop || !anchor) { window._leaveSheetLiveStop(); return; }
    const box = pop.querySelector('.lv-sheet-live');
    if (!box) return;
    let html = '';
    window._leaveSheetBeat = null;                   // อ่านรอยเคาะใหม่ด้วย กล่องเหลืองจะได้หายเองเมื่อสคริปต์กลับมา
    try { html = await window._leaveSheetStatusHtml(); } catch (e) { return; }
    if (html === last) return;
    last = html;
    box.innerHTML = html;
  }), 3000);
};
window._leaveSheetLiveStop = function() {
  clearInterval(window._leaveSheetBoxT);
  window._leaveSheetBoxT = null;
};
