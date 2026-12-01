window.leaveDeptUsers = function(dept) {
  const view = dept || currentViewDept;
  return GLOBAL_USER_LIST.filter((u => {
    const uDept = window.normDept(u.department);
    const isInSpecial = window.specialGroupUserIds && window.specialGroupUserIds.includes(String(u.id));
    if (view === 'SPECIAL') return isInSpecial;
    return uDept === window.normDept(view) && !isInSpecial;
  }));
};

window.renderLeaveTable = function() {
  const thead = document.getElementById('tableHeaderRow');
  const tbody = document.getElementById('tableBody');
  const searchInput = document.getElementById('leaveSearchInput');
  const searchTerm = searchInput ? searchInput.value.toLowerCase() : '';
  const shiftFilterSelect = document.getElementById('leaveShiftFilter');
  const shiftFilter = shiftFilterSelect ? shiftFilterSelect.value : 'all';
  if (!thead || !tbody) return;
  thead.innerHTML = '';
  tbody.innerHTML = '';
  tbody.classList.remove('divide-y', 'divide-gray-100', 'dark:divide-slate-700');
  const _settingDept = currentViewDept;
  const s = deptSettings[_settingDept] || {
    limit: 4,
    quotaM: 0,
    quotaA: 0,
    quotaN: 0
  };
  const isGlobalAdmin = canPerm('leave_manage');
  const _d = currentViewDept || window.defaultDeptId();
  const myDeptU = window.normDept(currentUser.department);
  const isTrainerInThisPage = window.deptIsTrainer(_d) && myDeptU === _d;
  const isAdmin = isGlobalAdmin || window.leaveCanManage(_d);
  const canViewAnyMonth = isAdmin || window.hasUserPerm('leave_view_any_month');
  const canRequest = isGlobalAdmin || window.hasUserPerm('leave_request') || currentViewDept === 'SPECIAL' || isTrainerInThisPage;
  const picker = document.getElementById('viewMonthPicker');
  const btnPrev = document.getElementById('btnPrevMonth');
  const btnNext = document.getElementById('btnNextMonth');
  if (!canViewAnyMonth && s.viewMonth) {
    if (picker) {
      picker.disabled = true;
      picker.classList.add('opacity-50', 'cursor-not-allowed');
    }
    if (btnPrev) btnPrev.classList.add('hidden');
    if (btnNext) btnNext.classList.add('hidden');
    const currentY = currentCalendarDate.getFullYear();
    const currentM = String(currentCalendarDate.getMonth() + 1).padStart(2, '0');
    if (`${currentY}-${currentM}` !== s.viewMonth) {
      const [y, m] = s.viewMonth.split('-');
      currentCalendarDate = new Date(parseInt(y), parseInt(m) - 1, 1);
      if (typeof updateMonthPicker === 'function') updateMonthPicker();
      fetchLeaveData();
      return;
    }
  } else {
    if (picker) {
      picker.disabled = false;
      picker.classList.remove('opacity-50', 'cursor-not-allowed');
    }
    if (btnPrev) btnPrev.classList.remove('hidden');
    if (btnNext) btnNext.classList.remove('hidden');
  }
  const year = currentCalendarDate.getFullYear();
  const month = currentCalendarDate.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  if (typeof checkBookingWindow === 'function') checkBookingWindow();
  const allDeptUsers = window.leaveDeptUsers();
  const allDeptUserIds = new Set(allDeptUsers.map((u => String(u.id))));
  const staffListToRender = allDeptUsers.filter((u => u.username.toLowerCase().includes(searchTerm) && (shiftFilter === 'all' || u.allowed_shift === shiftFilter))).sort(((a, b) => a.username.localeCompare(b.username)));
  const swapsByUserId = {};
  (allSwapData || []).forEach((t => {
    let p = t.payload;
    if (typeof p === 'string') {
      try {
        p = JSON.parse(p);
      } catch (e) {
        p = {};
      }
    }
    if (!p || !p.user_id) return;
    const uid = String(p.user_id);
    if (!swapsByUserId[uid]) swapsByUserId[uid] = [];
    swapsByUserId[uid].push({
      scheduled_for: t.scheduled_for,
      status: t.status,
      _p: p
    });
  }));
  Object.keys(swapsByUserId).forEach((uid => {
    swapsByUserId[uid].sort(((a, b) => new Date(a.scheduled_for).getTime() - new Date(b.scheduled_for).getTime()));
  }));
  const _tlCache = {};
  const _timelineOf = u => {
    const strUid = String(u.id);
    if (_tlCache[strUid]) return _tlCache[strUid];
    const myMonthSwaps = swapsByUserId[strUid] || [];
    const swapTimestamps = myMonthSwaps.map((s => {
      const dt = new Date(s.scheduled_for);
      dt.setHours(0, 0, 0, 0);
      return dt.getTime();
    }));
    const shiftTimeline = {};
    const monthIdx = currentCalendarDate.getMonth();
    let baseShift = u.allowed_shift;
    const _inMonth = sw => {
      const sd = new Date(sw.scheduled_for);
      return sd.getFullYear() === year && sd.getMonth() === monthIdx;
    };
    const _movedThisMonth = myMonthSwaps.some((sw => (sw.status === 'pending' || sw.status === 'completed') && window.isShiftId((sw._p || {}).target_shift) && _inMonth(sw)));
    myMonthSwaps.forEach((sw => {
      const sp = sw._p || {};
      if (_movedThisMonth) return;
      if (sw.status !== 'info_only' && sp.target_shift !== 'คงเดิม') return;
      if (!window.isShiftId(sp.original_shift)) return;
      const sd = new Date(sw.scheduled_for);
      if (sd.getFullYear() === year && sd.getMonth() === monthIdx) baseShift = sp.original_shift;
    }));
    const _SH = window.getShiftIds();
    const eff = [];
    for (let i = 0; i < myMonthSwaps.length; i++) {
      const sw = myMonthSwaps[i];
      if ((sw.status === 'pending' || sw.status === 'completed') && _SH.includes((sw._p || {}).target_shift)) eff.push({
        ts: swapTimestamps[i],
        status: sw.status,
        p: sw._p
      });
    }
    let lastDone = null;
    eff.forEach((e => {
      if (e.status === 'completed') lastDone = e;
    }));
    for (let d = 0; d <= daysInMonth; d++) {
      const loopDate = new Date(year, monthIdx, d);
      loopDate.setHours(0, 0, 0, 0);
      const loopTs = loopDate.getTime();
      let prev = null, next = null;
      for (let i = 0; i < eff.length; i++) {
        if (loopTs >= eff[i].ts) prev = eff[i]; else {
          next = eff[i];
          break;
        }
      }
      let dayShift = baseShift;
      if (prev) {
        dayShift = prev === lastDone ? baseShift : prev.p.target_shift;
      } else if (next && next.status === 'completed') {
        let orig = next.p.original_shift;
        if (!_SH.includes(orig)) {
          { const _o = window.getShifts().find((sd => sd.night !== window.shiftIsNight(next.p.target_shift))); orig = _o ? _o.id : (_SH[0] || ''); }
        }
        dayShift = orig;
      }
      shiftTimeline[d] = dayShift;
    }
    _tlCache[strUid] = shiftTimeline;
    return shiftTimeline;
  };
  const _shRank = sh => { const i = window.getShiftIds().indexOf(sh); if (i < 0) return 99; return window.shiftIsNight(sh) ? -1 : i; };
  const _sortInfo = {};
  allDeptUsers.forEach((u => {
    const tl = _timelineOf(u);
    const first = tl[0];
    let stay = daysInMonth;
    for (let d = 1; d <= daysInMonth; d++) if (tl[d] !== first) {
      stay = d - 1;
      break;
    }
    _sortInfo[String(u.id)] = {
      rank: _shRank(first),
      stay: stay
    };
  }));
  const _leaveCmp = (a, b) => {
    const x = _sortInfo[String(a.id)] || {
      rank: 9,
      stay: 0
    }, y = _sortInfo[String(b.id)] || {
      rank: 9,
      stay: 0
    };
    return x.rank - y.rank || y.stay - x.stay || a.username.localeCompare(b.username);
  };
  staffListToRender.sort(_leaveCmp);
  window._leaveSortCmp = _leaveCmp;
  window._leaveSortKey = `${currentViewDept}|${year}-${String(month + 1).padStart(2, '0')}-`;
  const _monthKey = `${year}-${String(month + 1).padStart(2, '0')}-`;
  const _shiftOnDate = (uid, dateStr) => {
    const u = allDeptUsers.find((x => String(x.id) === String(uid)));
    if (!u) return 'all';
    if (!String(dateStr).startsWith(_monthKey)) return u.allowed_shift || 'all';
    const tl = _timelineOf(u);
    return tl[parseInt(String(dateStr).slice(8, 10), 10)] || u.allowed_shift || 'all';
  };
  window._leaveShiftOnDate = _shiftOnDate;
  window._leaveShiftOnDateDept = currentViewDept;
  const bookedMap = new Map;
  const personalCounts = {};
  const shiftDailyCounts = {};
  const absentCounts = {};
  const xxSet = new Set;
  allLeaveData.forEach((l => {
    if (l.reason === 'XX' && allDeptUserIds.has(String(l.user_id))) xxSet.add(String(l.user_id) + '_' + String(l.leave_date || '').split('T')[0].split(' ')[0]);
  }));
  const _cntShift = (uid, dateStr) => {
    const sid = String(uid);
    if (!xxSet.has(`${sid}_${dateStr}`) || !String(dateStr).startsWith(_monthKey)) return _shiftOnDate(sid, dateStr);
    const u = allDeptUsers.find((x => String(x.id) === sid));
    if (!u) return 'all';
    const tl = _timelineOf(u);
    let dd = parseInt(String(dateStr).slice(8, 10), 10) - 1;
    while (dd >= 1 && xxSet.has(`${sid}_${_monthKey}${String(dd).padStart(2, '0')}`)) dd--;
    return tl[dd] || u.allowed_shift || 'all';
  };
  window._leaveCountShiftOnDate = _cntShift;
  const seenLeave = new Set;
  allLeaveData.forEach((l => {
    const strUid = String(l.user_id);
    if (!allDeptUserIds.has(strUid)) return;
    const dupKey = strUid + '_' + String(l.leave_date || '').split('T')[0].split(' ')[0];
    if (seenLeave.has(dupKey)) return;
    seenLeave.add(dupKey);
    const cleanDate = String(l.leave_date || '').split('T')[0].split(' ')[0];
    const rsn = l.reason === 'Table-Booking' || !l.reason ? 'X' : l.reason;
    bookedMap.set(`${strUid}_${cleanDate}`, rsn);
    const absKey = `${cleanDate}_${_cntShift(strUid, cleanDate)}`;
    absentCounts[absKey] = (absentCounts[absKey] || 0) + 1;
    shiftDailyCounts[absKey] = (shiftDailyCounts[absKey] || 0) + 1;
    const parts = cleanDate.split('-');
    if (parts.length >= 3 && parseInt(parts[1], 10) === month + 1 && parseInt(parts[0], 10) === year) {
      if (!personalCounts[strUid]) {
        personalCounts[strUid] = {
          total: 0,
          details: {}
        };
      }
      personalCounts[strUid].total++;
      if (!personalCounts[strUid].details[rsn]) {
        personalCounts[strUid].details[rsn] = 0;
      }
      personalCounts[strUid].details[rsn]++;
    }
  }));
  let displayDeptText = currentViewDept === 'SPECIAL' ? 'พนักงานใหม่' : window.deptLabel(currentViewDept);
  const totalByShiftDay = {};
  for (let d = 1; d <= daysInMonth; d++) {
    const t = totalByShiftDay[d] = {};
    window.getShiftIds().forEach((sid => { t[sid] = 0; }));
    const _dStr = `${_monthKey}${String(d).padStart(2, '0')}`;
    allDeptUsers.forEach((u => {
      const sh = xxSet.has(`${u.id}_${_dStr}`) ? _cntShift(u.id, _dStr) : _timelineOf(u)[d];
      if (t[sh] !== undefined) t[sh]++;
    }));
  }
  let workingRowHtml = `<tr id="tableWorkingRow">\n        <th colspan="2" class="p-1.5 sticky left-0 z-30 bg-emerald-50 dark:bg-[#04251b] border-b border-r dark:border-slate-700 text-left pl-4 text-[10px] font-extrabold text-emerald-700 dark:text-emerald-400">\n            <span class="material-icons text-[12px] align-middle">groups</span> มาทำงาน (เหลือ/ทั้งหมด)\n        </th>\n    `;
  let headerHtml = `\n        <th class="p-2 sticky left-0 z-30 bg-slate-50 dark:bg-slate-800 border-b border-r dark:border-slate-700 w-[40px] min-w-[40px] max-w-[40px] text-center">No.</th>\n        <th class="p-2 sticky left-[39px] z-30 bg-slate-50 dark:bg-slate-800 border-b border-r dark:border-slate-700 w-[140px] min-w-[140px] max-w-[140px] text-left pl-4">\n            รายชื่อ (${displayDeptText})\n        </th>\n    `;
  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const totalByShift = totalByShiftDay[d];
    const _rowsWork = window.getShifts('leave').map((sd => { const w = Math.max(0, (totalByShift[sd.id] || 0) - (absentCounts[`${dateStr}_${sd.id}`] || 0)); return `<div class="flex justify-between items-center"><span class="text-[9px] font-bold" style="color:${sd.color}">${sd.short}</span><span class="text-[10px] font-mono font-extrabold text-emerald-700 dark:text-emerald-300">${w}/${totalByShift[sd.id] || 0}</span></div>`; })).join('');
    workingRowHtml += `<th data-col="${d - 1}" class="p-1 border-b border-r dark:border-slate-700 align-middle bg-emerald-50 dark:bg-[#0a1f1a] min-w-[75px]"><div class="flex flex-col gap-0.5">${_rowsWork}</div></th>`;
    const _rowsCnt = window.getShifts('leave').map((sd => { const c = shiftDailyCounts[`${dateStr}_${sd.id}`] || 0; const q = window.lvQuota(s, sd.id); const full = c >= q; return `<div class="flex justify-between items-center"><span class="text-[10px] font-bold" style="color:${sd.color}">${sd.short}</span><span class="text-[11px] font-mono font-bold${full ? ' lv-full' : ''}">${c}/${q}</span></div>`; })).join('');
    let bgClass = "bg-slate-50 dark:bg-slate-800";
    let isLocked = false;
    if (s.startDay && d < s.startDay) isLocked = true;
    if (s.endDay && d > s.endDay) isLocked = true;
    if (isLocked) bgClass = "locked-day-col bg-gray-200 dark:bg-[#0a1120]";
    headerHtml += `<th data-col="${d - 1}" class="p-1.5 border-b border-r dark:border-slate-700 min-w-[75px] align-top ${bgClass}">\n            <div class="text-[14px] text-slate-800 dark:text-white font-extrabold text-center mb-1 pb-0.5 border-b border-gray-200 dark:border-slate-600">${d}</div>\n            <div class="flex flex-col gap-1">${_rowsCnt}</div></th>`;
  }
  workingRowHtml += `</tr>`;
  const oldWorkingRow = document.getElementById('tableWorkingRow');
  if (oldWorkingRow) oldWorkingRow.remove();
  if (thead) thead.insertAdjacentHTML('beforebegin', workingRowHtml);
  thead.innerHTML = headerHtml;
  let bodyHtml = '';
  let _meInfo = null;
  staffListToRender.forEach(((u, index) => {
    const isMe = String(u.id) === String(currentUser.id);
    const strUid = String(u.id);
    const nameClass = isMe ? "text-rose-600 dark:text-rose-400 font-bold bg-rose-50 dark:bg-rose-900/10" : "";
    const rowClass = isMe ? "bg-rose-50/30 dark:bg-rose-900/5" : "";
    const myLeaveData = personalCounts[strUid] || {
      total: 0,
      details: {}
    };
    const myTotal = myLeaveData.details['X'] || 0;
    const isPersonalFull = myTotal >= s.limit;
    let targetQuota = window.isShiftId(u.allowed_shift) ? window.lvQuota(s, u.allowed_shift) : (window.lvQuota(s, window.defaultShiftId()) || 2);
    let removeBtn = '';
    if (isAdmin && currentViewDept === 'SPECIAL') {
      removeBtn = `<button onclick="removeFromSpecialDept(${u.id}, '${window.escapeJsAttr(u.username)}')" class="ml-1 text-gray-400 hover:text-red-500 transition"><span class="material-icons text-[10px]">close</span></button>`;
    }
    let breakdownHtml = '';
    const detailItems = [];
    const colors = {
      X: 'text-red-500 font-black',
      XX: 'text-yellow-600 font-black',
      X4: 'text-pink-500 font-black',
      KL: 'text-green-600 font-black',
      TX: 'text-blue-500 font-black',
      TL: 'text-blue-500 font-black',
      PN: 'text-amber-700 font-black',
      KP: 'text-yellow-800 font-black'
    };
    const defaultXCount = myLeaveData.details['X'] || myLeaveData.details['Table-Booking'] || 0;
    detailItems.push(`<span class="${colors['X']} bg-slate-100 dark:bg-slate-800 px-1 rounded shadow-sm border border-gray-200 dark:border-slate-600">X:${defaultXCount}</span>`);
    if (myLeaveData.total > 0) {
      for (const [rsn, count] of Object.entries(myLeaveData.details)) {
        let displayRsn = rsn === 'Table-Booking' ? 'X' : rsn;
        if (displayRsn === 'X') continue;
        const colorCls = colors[displayRsn] || 'text-gray-500 font-black';
        if (!detailItems.some((item => item.includes(`>${displayRsn}:`)))) {
          detailItems.push(`<span class="${colorCls} bg-slate-100 dark:bg-slate-800 px-1 rounded shadow-sm border border-gray-200 dark:border-slate-600">${displayRsn}:${count}</span>`);
        }
      }
    }
    breakdownHtml = `<div class="text-[9px] leading-tight mt-1.5 flex flex-nowrap overflow-x-auto custom-scrollbar pb-1 gap-x-1">${detailItems.join('')}</div>`;
    let rowHtml = `<tr class="transition ${rowClass}${isMe ? ' lv-me-row' : ''} h-[56px]">`;
    const myDays = isMe ? [] : null;
    rowHtml += `<td class="p-2 sticky left-0 z-10 bg-white dark:bg-slate-900 border-r dark:border-slate-700 shadow-[inset_0_-1px_0_0_#e5e7eb] dark:shadow-[inset_0_-1px_0_0_#334155] text-[10px] text-center text-gray-400 font-mono w-[40px] min-w-[40px] max-w-[40px]">${index + 1}</td>`;
    rowHtml += `<td class="p-2 sticky left-[39px] z-10 bg-white dark:bg-slate-900 border-r dark:border-slate-700 shadow-[inset_0_-1px_0_0_#e5e7eb] dark:shadow-[inset_0_-1px_0_0_#334155] text-xs ${nameClass} w-[140px] min-w-[140px] max-w-[140px]">\n        <div class="flex justify-between items-start gap-1">\n            <div class="flex flex-col min-w-0 flex-1">\n                <div class="flex items-center"><span class="truncate max-w-[70px] font-bold text-[13px]">${window.escapeHtml(u.username)}</span>${removeBtn}</div>\n                ${breakdownHtml}\n            </div>\n            <span class="text-[10px] font-bold px-1.5 py-0.5 rounded-full border shrink-0 mt-0.5 ${isPersonalFull ? 'bg-red-100 text-red-600 border-red-200' : 'bg-gray-100 text-gray-500 border-gray-200 shadow-inner'}">${myTotal}/${s.limit}</span>\n        </div>\n    </td>`;
    const shiftTimeline = _timelineOf(u);
    let isThisUserShiftOpen = true;
    if (typeof checkBookingWindow === 'function') {
      isThisUserShiftOpen = checkBookingWindow(typeof window._leaveWindowShift === 'function' ? window._leaveWindowShift(u.id, u.allowed_shift) : u.allowed_shift);
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const leaveReason = bookedMap.get(`${strUid}_${dateStr}`);
      const isBooked = !!leaveReason;
      const dayShiftQ = shiftTimeline[d] || u.allowed_shift;
      const dayQuota = window.isShiftId(dayShiftQ) ? window.lvQuota(s, dayShiftQ) : targetQuota;
      const shiftCountKey = `${dateStr}_${dayShiftQ}`;
      const currentShiftCount = shiftDailyCounts[shiftCountKey] || 0;
      const isShiftFull = currentShiftCount >= (dayQuota || 0);
      let isDateLocked = false;
      if (s.startDay && d < s.startDay) isDateLocked = true;
      if (s.endDay && d > s.endDay) isDateLocked = true;
      let activeShiftForThisDay = shiftTimeline[d];
      let shiftBgColor = '';
      let shiftStyle = '';
      // แสดงชื่อกะเล็กๆ เฉพาะวันที่กะต่างจากกะประจำ (ช่วงสลับกะ) — แทนการระบายสีพื้น
      const _swTag = window.isShiftId(activeShiftForThisDay) && activeShiftForThisDay !== u.allowed_shift ? `<span class="lv-swtag">${window.escapeHtml(window.shiftShort(activeShiftForThisDay))}</span>` : '';
      let cellClass = `cursor-pointer`;
      let cellContent = "";
      let baseDeptColor = 'bg-rose-500';
      if (window.deptIsTrainer(currentViewDept)) baseDeptColor = 'bg-indigo-500'; else if (window.deptMode(currentViewDept) === 'od') baseDeptColor = 'bg-fuchsia-500';
      if (isDateLocked && !isAdmin) {
        if (isBooked) {
          let badgeStyle = getLeaveBadgeStyle(leaveReason, baseDeptColor);
          cellClass = `cursor-not-allowed opacity-70 ${badgeStyle}`;
          cellContent = `<div class="flex flex-col items-center justify-center w-full h-full text-[12px] font-bold">${window.escapeHtml(leaveReason)}${_swTag}</div>`;
        } else {
          cellClass = `lv-lock cursor-not-allowed`;
          cellContent = `<div class="flex items-center justify-center w-full h-full"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#8a8a8a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="11" x="3" y="11"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg></div>`;
        }
      } else {
        if (isBooked) {
          let badgeStyle = getLeaveBadgeStyle(leaveReason, baseDeptColor);
          cellClass = `cursor-pointer ${badgeStyle}`;
          cellContent = `<div class="flex flex-col items-center justify-center w-full h-full text-[12px] font-bold">${window.escapeHtml(leaveReason)}${_swTag}</div>`;
        } else {
          cellContent = _swTag ? `<div class="flex items-center justify-center w-full h-full">${_swTag}</div>` : '';
        }
      }
      let hoverAttr = `data-col="${d - 1}"`;
      let clickAttr = "";
      if (isDateLocked && !isAdmin) {
        if (isMe) clickAttr = `onclick="Swal.fire({icon:'error', title:'ล็อกวัน', text:'วันที่นี้ถูกล็อก ไม่สามารถทำรายการได้', timer:1500, showConfirmButton:false})"`;
      } else if (!isThisUserShiftOpen && !isAdmin && isMe) {
        clickAttr = `onclick="Swal.fire({icon:'error', title:'ปิดจองแล้ว', text:'${typeof window._leaveStayOf === 'function' && window._leaveStayOf(u.id) ? 'กลุ่มอยู่กะเดิม (ไม่สลับ) เปิดจองพร้อมรอบ' + window._leaveWindowShift(u.id, u.allowed_shift) : 'อยู่นอกเวลาทำรายการของกะคุณ'}', timer:2500, showConfirmButton:false})"`;
      } else if (isMe || isAdmin) {
        if (!canRequest && isMe && !isAdmin) {
          clickAttr = `onclick="Swal.fire({icon:'error', title:'ไม่มีสิทธิ์', text:'คุณไม่มีสิทธิ์กดจอง/ยกเลิกวันหยุด', timer:1500, showConfirmButton:false})"`;
        } else {
          if (isBooked) {
            clickAttr = `onclick="toggleLeaveTable('${dateStr}', 'remove', ${u.id}, '${window.escapeJsAttr(u.username)}', '${u.allowed_shift}')"`;
          } else if (!isShiftFull || isAdmin) {
            if (!isPersonalFull || isAdmin) {
              clickAttr = `onclick="toggleLeaveTable('${dateStr}', 'add', ${u.id}, '${window.escapeJsAttr(u.username)}', '${u.allowed_shift}')"`;
            } else if (isMe) {
              clickAttr = `onclick="Swal.fire({icon:'warning', title:'ครบโควตา', text:'คุณใช้สิทธิ์ครบ ${s.limit} วันแล้ว', timer:1500, showConfirmButton:false})"`;
            }
          } else if (isMe) {
            clickAttr = dayQuota ? `onclick="Swal.fire({icon:'warning', title:'วันนี้เต็มแล้ว', text:'กะของคุณวันนี้มีคนหยุดครบ ${dayQuota} คนแล้ว', timer:1800, showConfirmButton:false})"` : `onclick="Swal.fire({icon:'info', title:'ยังไม่เปิดโควตา', text:'กะของคุณยังไม่ได้ตั้งจำนวนคนหยุดต่อวัน', timer:1800, showConfirmButton:false})"`;
          }
        }
      }
      rowHtml += `<td class="border-r border-b dark:border-slate-700 text-center ${cellClass}"${shiftStyle} ${clickAttr} ${hoverAttr}>${cellContent}</td>`;
      if (myDays) myDays.push({ d, dateStr, leaveReason, isBooked, isDateLocked, isShiftFull, dayQuota, currentShiftCount, isPersonalFull, isShiftOpen: isThisUserShiftOpen, clickAttr, swTag: _swTag });
    }
    rowHtml += `</tr>`;
    bodyHtml += rowHtml;
    if (myDays) _meInfo = { u, myDays, myTotal, limit: s.limit, isPersonalFull, isShiftOpen: isThisUserShiftOpen, myLeaveData };
  }));
  if (staffListToRender.length === 0) {
    const isSp = currentViewDept === 'SPECIAL';
    const canMg = typeof window.leaveCanManage === 'function' && window.leaveCanManage(currentViewDept);
    const hint = isSp ? canMg ? `<div style="margin-top:8px;font-size:12px;color:var(--k-mute)">กลุ่มนี้เป็นกลุ่มที่จัดเอง — เพิ่มชื่อได้ที่ <b>ตั้งค่า → จัดการรายชื่อ</b></div><button type="button" onclick="openManageSpecialModal()" class="lv2-btn" style="margin:10px auto 0;display:inline-flex"><span class="material-icons">group_add</span>จัดการรายชื่อ</button>` : `<div style="margin-top:8px;font-size:12px;color:var(--k-mute)">ยังไม่มีใครถูกจัดเข้ากลุ่มนี้</div>` : '';
    bodyHtml = `<tr><td colspan="${daysInMonth + 2}" class="p-10 text-center text-gray-400">ไม่พบรายชื่อในแผนก ${displayDeptText}${hint}</td></tr>`;
  }
  tbody.innerHTML = bodyHtml;
  const _teamT = document.getElementById('lvTeamTitle');
  if (_teamT) _teamT.textContent = `ทีม ${displayDeptText} · ${allDeptUsers.length} คน`;
  window.renderLeaveMyPanel(_meInfo, { s, isAdmin, canRequest, year, month, daysInMonth, displayDeptText, inDept: allDeptUsers.some((x => String(x.id) === String(currentUser.id))) });
};

// ===== ฝั่งซ้าย "ของฉัน": ปฏิทินส่วนตัว ใช้กติกาเดียวกับตารางทีม (clickAttr ชุดเดียวกัน) =====
window.renderLeaveMyPanel = function(info, ctx) {
  const $ = id => document.getElementById(id);
  const esc = window.escapeHtml || (x => x);
  const nameEl = $('lvMeName'), subEl = $('lvMeSub'), usedEl = $('lvMeUsed'), limEl = $('lvMeLimit'), lockEl = $('lvLockText'), cal = $('lvMyCal'), wrap = $('lvMyCalWrap'), note = $('lvMeNote'), list = $('lvMyList'), typeNote = $('lvTypeNote');
  if (!cal) return;
  const s = ctx.s || {};
  const me = typeof currentUser !== 'undefined' ? currentUser : {};
  if (nameEl) nameEl.textContent = me.username || '—';
  if (lockEl) lockEl.innerHTML = (s.startDay || s.endDay) ? `<span>ล็อกวัน</span><span>ลงได้เฉพาะ ${esc(String(s.startDay || 1))}–${esc(String(s.endDay || ctx.daysInMonth))}</span>` : `<span>ล็อกวัน</span><span>ไม่มี</span>`;
  if (typeNote) typeNote.style.display = ctx.isAdmin ? 'none' : '';
  if (!info) {
    if (subEl) subEl.textContent = window.isShiftId(me.allowed_shift) ? `${esc(window.deptLabel(window.normDept(me.department)) || '')} · ${esc(window.shiftShort(me.allowed_shift))}` : (window.deptLabel(window.normDept(me.department)) || '');
    if (usedEl) { usedEl.textContent = '–'; usedEl.classList.add('ok'); }
    if (limEl) limEl.textContent = '';
    if (wrap) wrap.style.display = 'none';
    if (list) list.innerHTML = '';
    if (note) { note.style.display = ''; note.textContent = ctx.inDept ? 'คุณอยู่ในแผนกนี้แต่ถูกกรองออกจากตาราง — ล้างคำค้น/ตัวกรองกะเพื่อจองจากฝั่งนี้' : (ctx.isAdmin ? `คุณไม่ได้อยู่ในกลุ่ม ${ctx.displayDeptText} — จองหรือแก้ให้คนอื่นได้โดยกดช่องในตารางด้านขวา` : `คุณไม่ได้อยู่ในกลุ่ม ${ctx.displayDeptText}`); }
    return;
  }
  const u = info.u;
  if (wrap) wrap.style.display = '';
  if (note) note.style.display = 'none';
  if (subEl) subEl.textContent = `${ctx.displayDeptText} · ${window.isShiftId(u.allowed_shift) ? esc(window.shiftShort(u.allowed_shift)) : 'ทุกกะ'}`;
  if (usedEl) { usedEl.textContent = String(info.myTotal); usedEl.classList.toggle('ok', !info.isPersonalFull); }
  if (limEl) limEl.textContent = `/${info.limit}`;
  const first = new Date(ctx.year, ctx.month, 1);
  const lead = (first.getDay() + 6) % 7;
  let html = '';
  for (let i = 0; i < lead; i++) html += `<span class="lv-d"></span>`;
  info.myDays.forEach((dd => {
    let cls = '', small = '', label = String(dd.d);
    if (dd.isBooked) {
      cls = dd.leaveReason === 'X' ? 'on' : dd.leaveReason === 'XX' ? 'on2' : 'on3';
      small = esc(dd.leaveReason);
    } else if (dd.isDateLocked && !ctx.isAdmin) { cls = 'lk'; small = 'ล็อก'; }
    else if (!dd.isShiftOpen && !ctx.isAdmin) { cls = 'dis'; small = 'ปิด'; }
    else if (dd.isShiftFull && !ctx.isAdmin) { cls = 'full'; small = 'เต็ม'; }
    else if (dd.isPersonalFull && !ctx.isAdmin) { cls = 'dis'; small = 'ครบโควตา'; }
    else small = dd.dayQuota ? `${Math.max(0, dd.dayQuota - dd.currentShiftCount)} ว่าง` : '–';
    const click = dd.clickAttr || '';
    html += `<button type="button" class="${cls}" ${click} aria-label="วันที่ ${dd.d}">${label}<small>${small}</small></button>`;
  }));
  const tail = (lead + info.myDays.length) % 7;
  if (tail) for (let i = tail; i < 7; i++) html += `<span class="lv-d"></span>`;
  cal.innerHTML = html;
  if (list) {
    const mine = info.myDays.filter((dd => dd.isBooked));
    const thM = [ 'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.' ][ctx.month];
    list.innerHTML = `<div class="lv-sec-t"><span>รายการของคุณเดือนนี้</span><small>${mine.length} รายการ</small></div>` + (mine.length ? mine.map((dd => {
      const canRm = /toggleLeaveTable\('[^']+', 'remove'/.test(dd.clickAttr || '');
      return `<div><span>${dd.d} ${thM} · ${esc(dd.leaveReason)}</span>${canRm ? `<a ${dd.clickAttr}>ยกเลิก</a>` : ''}</div>`;
    })).join('') : `<div style="font-weight:300">ยังไม่มี</div>`);
  }
};
