// แผนกที่ตารางหน้าที่ของคนนี้อาจอยู่: แผนกตัวเอง + แผนกปฏิบัติการที่สังกัด + ผู้สอนในสังกัดเดียวกัน
window.k36DutyDepts = function(u) {
  const n = window.normDept(u && u.department);
  const fam = window.deptFamily(n);
  const trainers = window.getDepts('trainer').filter((d => d.family === fam)).map((d => d.id));
  return [ ...new Set([ n, fam, ...trainers ]) ];
};

window.k36WorkDate = function() {
  const now = typeof window.serverNow === 'function' ? window.serverNow() : new Date;
  const d = new Date(now.getTime());
  const sh = window.currentUser && window.currentUser.allowed_shift || '';
  const dayShift = window.isShiftId(sh) && !window.shiftIsNight(sh);
  const fmt = x => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  if (d.getHours() < 8) {
    const y = new Date(d.getTime());
    y.setDate(y.getDate() - 1);
    if (!dayShift || window._k36NightDutyOn === fmt(y)) return fmt(y);
  }
  return fmt(d);
};

function _mtTaskDateTH(ts) {
  if (!ts) return '';
  let s = String(ts).trim().replace(' ', 'T');
  if (!/([zZ]|[+-]\d\d(:?\d\d)?)$/.test(s)) s += 'Z';
  const d = new Date(s);
  if (isNaN(d)) return String(ts).slice(0, 10);
  return new Date(d.getTime() + 7 * 36e5).toISOString().slice(0, 10);
}

window.initDashboard = async function() {
  if (!window.currentUser || !window.currentUser.id) {
    const savedUser = sessionStorage.getItem('user_platinum_plus');
    if (savedUser) {
      window.currentUser = JSON.parse(savedUser);
    } else {
      let retry = 0;
      while ((!window.currentUser || !window.currentUser.id) && retry < 10) {
        await new Promise((r => setTimeout(r, 100)));
        retry++;
      }
      if (!window.currentUser || !window.currentUser.id) return;
    }
  }
  if (typeof window.refreshCurrentUserFromDB === 'function') await window.refreshCurrentUserFromDB();
  if (typeof updateDashboardUserInfo === 'function') updateDashboardUserInfo();
  const btnCheckMissing = document.getElementById('btnCheckMissingLunch');
  if (btnCheckMissing) {
    if (window.hasUserPerm('admin') || window.hasUserPerm('leave_manage_am')) {
      btnCheckMissing.classList.remove('hidden');
    }
  }
  if (typeof populateTeamSelects === 'function') populateTeamSelects();
  const dInput = document.getElementById('wDate');
  if (dInput) {
    const localDate = window.k36WorkDate();
    dInput.value = localDate;

    const displayDate = document.getElementById('displayDate');
    if (displayDate) displayDate.innerText = new Date(localDate).toLocaleDateString('th-TH');
  }
  if (typeof renderShiftButtons === 'function') renderShiftButtons(window.currentUser.allowed_shift);
  if (typeof initQuickRebook === 'function') setTimeout((() => initQuickRebook()), 400);
  localStorage.removeItem(`last_team_${window.currentUser.username}`);
  // ล้างข้อมูลเวรที่จำไว้ในเครื่อง (k36_myjobs_…) ที่เก่ากว่า 7 วัน — เดิมสะสมไปเรื่อยๆ
  try {
    const _cut = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith('k36_myjobs_')) continue;
      const m = /_(\d{4}-\d{2}-\d{2})_/.exec(k);
      if (m && m[1] < _cut) localStorage.removeItem(k);
    }
  } catch (e) {}
  const teamSelect = document.getElementById('dailyTeam');
  if (teamSelect && window.currentUser.team) teamSelect.value = window.currentUser.team;
  if (typeof window.renderMyToday === 'function') window.renderMyToday();
  if (typeof refreshTimeSlots === 'function') await refreshTimeSlots();
  if (typeof fetchData === 'function') fetchData();
  if (typeof subscribeDashboardChanges === 'function') subscribeDashboardChanges();
};

window.updateDashboardUserInfo = function() {
  if (!window.currentUser || !window.currentUser.id) return;
  if (document.getElementById('uName')) {
    document.getElementById('uName').innerText = window.currentUser.username || 'Unknown';
  }
  const _uTagEl = document.getElementById('uTagBadge');
  if (_uTagEl) {
    const _tag = window.currentUser.tag;
    _uTagEl.innerHTML = window.getTagBadge && _tag ? window.getTagBadge(_tag, currentUser?.department) : '';
  }
  if (document.getElementById('checkTypeDisplay')) document.getElementById('checkTypeDisplay').innerText = window.currentUser.check_type === 'shift' ? 'เช็คโควตากะ' : 'เช็คโควตาทีม';
  if (document.getElementById('quotaDisplay')) document.getElementById('quotaDisplay').innerText = window.deptLabel(window.currentUser.department);
  if (typeof SETTINGS !== 'undefined') {
    if (document.getElementById('periodLimitDisplay')) document.getElementById('periodLimitDisplay').innerText = SETTINGS.period_limit || 1;
    if (document.getElementById('limitDisplay')) document.getElementById('limitDisplay').innerText = SETTINGS.daily_limit || 2;
  }
};

window.populateTeamSelects = function() {
  const dt = document.getElementById('dailyTeam');
  const tf = document.getElementById('tableTeamFilter');
  const nt = document.getElementById('newTeam');
  const mt = document.getElementById('moveTargetTeam');
  let html = '';
  let fHtml = '<option value="all">-- ทุกเว็บ --</option>';
  let ntHtml = '<option value="">- ไม่ระบุทีม -</option>';
  const sortedTeams = [ ...typeof TEAM_LIST !== 'undefined' ? TEAM_LIST : [] ].sort(((a, b) => a.localeCompare(b)));
  sortedTeams.forEach((t => {
    html += `<option value="${t}">${t}</option>`;
    fHtml += `<option value="${t}">${t}</option>`;
    ntHtml += `<option value="${t}">${t}</option>`;
  }));
  if (dt) dt.innerHTML = html;
  if (tf) tf.innerHTML = fHtml;
  if (nt) nt.innerHTML = ntHtml;
  if (mt) mt.innerHTML = ntHtml;
  if (dt && window.currentUser && window.currentUser.team) dt.value = window.currentUser.team;
};

window.k36ApplyDutyShift = function(jobs, dateVal, jobsY, ydate) {
  const me = window.currentUser;
  const dEl = document.getElementById('wDate');
  if (!me || !dEl || dEl.value !== dateVal) return;
  const own = me.allowed_shift || '';
  const nowH = (typeof window.serverNow === 'function' ? window.serverNow() : new Date).getHours();
  const yNight = (jobsY || []).some((j => window.shiftIsNight(j.shift)));
  if (nowH < 8 && yNight && !window.shiftIsNight(own) && ydate && !window._myTodayDate && window._k36NightJump !== dateVal) {
    window._k36NightJump = dateVal;
    window._k36NightDutyOn = ydate;
    dEl.value = ydate;
    if (typeof handleDateChange === 'function') handleDateChange();
    if (typeof window._myTodayRefresh === 'function') window._myTodayRefresh();
    return;
  }
  const shifts = [ ...new Set((jobs || []).map((j => j.shift)).filter(Boolean)) ];
  const duty = shifts.includes(own) ? '' : shifts[0] || '';
  const key = dateVal + '|' + duty;
  if (window._k36DutyShiftKey === key) return;
  window._k36DutyShiftKey = key;
  const _hadDuty = !!window._k36DutyShift;
  window._k36DutyShift = duty ? {
    date: dateVal,
    shift: duty
  } : null;
  if (typeof window.renderShiftButtons === 'function') {
    window.renderShiftButtons(own);
    if (typeof refreshTimeSlots === 'function') refreshTimeSlots();
    // ตารางด้านล่างต้องรวมกะที่ถูกจัดเวรด้วย (เดิมกรองแค่กะประจำ → รอบที่ลงในกะที่ถูกจัดไม่ขึ้น)
    if ((duty || _hadDuty) && typeof fetchData === 'function') fetchData();
  }
};

window.renderShiftButtons = function(allowedShift) {
  const _dsx = window._k36DutyShift;
  const _dEl = document.getElementById('wDate');
  const dutyExtra = _dsx && _dEl && _dsx.date === _dEl.value ? _dsx.shift : '';
  const container = document.getElementById('shiftContainer');
  if (!container) return;
  const _prevPicked = (container.querySelector('input[name="shift"]:checked') || {}).value || '';
  container.innerHTML = '';
  const shifts = window.getShiftIds('dashboard');
  let hasChecked = false;
  const shiftRight = allowedShift || 'all';
  // เห็น/เลือกได้ทุกกะ ตามสิทธิ์ "ลงเวลาได้ทุกกะ" เท่านั้น — เดิมใครมีสิทธิ์ "ฐานข้อมูล DS" (Discord) หรือ "เครื่องมือผู้จัดการ" ก็เห็นทุกกะด้วย
  const canViewAllShifts = window.hasUserPerm('dashboard_view_all_shifts');
  const isAdmin = canViewAllShifts;
  // ไม่มีสิทธิ์ "ลงเวลาได้ทุกกะ" → เห็นเฉพาะกะของตัวเอง (+ กะที่ถูกจัดเวรวันนั้น)
  // คนที่กะประจำเป็น "ทุกกะ/กะอิสระ" เดิมเห็นทั้ง 3 กะ → ตอนนี้ใช้กะที่ตรงกับเวลาตอนนี้แทน
  let ownShift = window.isShiftId(shiftRight) ? shiftRight : '';
  if (!canViewAllShifts && !ownShift) {
    const h = (typeof window.serverNow === 'function' ? window.serverNow() : new Date).getHours();
    const byTime = (window.getShifts ? window.getShifts('dashboard') : []).find((d => { const o = parseInt(d.open || '0', 10), c = parseInt(d.close || '0', 10); return d.night ? h >= o || h < c : h >= o && h < c; }));
    ownShift = byTime ? byTime.id : shifts[0] || '';
  }
  // ผู้ที่เห็นทุกกะ: คงกะที่กดเลือกไว้ → กะที่ถูกจัดเวร → กะประจำ → (ไม่มี) กะแรก  · เดิมเด้งกลับกะแรกเสมอ
  let _allPick = '';
  if (canViewAllShifts) {
    _allPick = [ _prevPicked, dutyExtra, window.isShiftId(shiftRight) ? shiftRight : '' ].find((x => x && shifts.includes(x))) || shifts[0] || '';
  }
  shifts.forEach(((s, index) => {
    if (!canViewAllShifts && s !== ownShift && dutyExtra !== s) {
      return;
    }
    let bgClass = 'bg-white dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-900/30 cursor-pointer';
    let textClass = 'text-gray-700 dark:text-gray-300';
    let borderClass = 'border-gray-200 dark:border-slate-600';
    let isChecked = false;
    if (!hasChecked && dutyExtra && !canViewAllShifts) {
      if (s === dutyExtra) {
        isChecked = true;
        hasChecked = true;
      }
    } else if (!hasChecked) {
      if (!canViewAllShifts) {
        if (s === ownShift) {
          isChecked = true;
          hasChecked = true;
        }
      } else if (shiftRight === 'all' || isAdmin) {
        if (s === _allPick) {
          isChecked = true;
          hasChecked = true;
        }
      } else if (shiftRight === s) {
        isChecked = true;
        hasChecked = true;
      }
    }
    let icon = window.shiftIcon(s);
    let color = window.shiftTextClass(s);
    container.innerHTML += `\n            <label class="relative flex items-center justify-center rounded-xl border-2 ${borderClass} ${bgClass} transition shadow-sm" style="gap:5px;padding:9px 4px;user-select:none">\n                <input type="radio" name="shift" value="${s}" class="peer hidden" onchange="refreshTimeSlots(); if(typeof fetchData==='function') fetchData();" ${isChecked ? 'checked' : ''}>\n                <span class="material-icons ${color} peer-checked:scale-110 transition-transform" style="font-size:16px">${icon}</span>\n                <span class="font-bold ${textClass}" style="font-size:12px;white-space:nowrap">${window.shiftLabel(s)}</span>\n                <div class="absolute inset-0 border-2 border-transparent peer-checked:border-blue-500 rounded-xl pointer-events-none transition-colors"></div>\n                <div class="absolute rounded-full bg-blue-500 opacity-0 peer-checked:opacity-100 transition-opacity" style="top:4px;right:5px;width:7px;height:7px"></div>\n            </label>\n        `;
  }));
};

window.initQuickRebook = async function() {
  const box = document.getElementById('quickRebookBox');
  if (!box || !window.currentUser || !currentUser.username) return;
  box.innerHTML = '';
  try {
    const today = document.getElementById('wDate') ? document.getElementById('wDate').value : '';
    if (!today) return;
    const y = new Date(today + 'T00:00:00');
    y.setDate(y.getDate() - 1);
    const p2 = n => String(n).padStart(2, '0');
    const yISO = `${y.getFullYear()}-${p2(y.getMonth() + 1)}-${p2(y.getDate())}`;
    const [yr, tr] = await Promise.all([ appDB.from('schedules').select('team, shift_name, time_slot').eq('work_date', yISO).eq('staff_name', currentUser.username).order('time_slot'), appDB.from('schedules').select('shift_name, time_slot').eq('work_date', today).eq('staff_name', currentUser.username) ]);
    const yest = yr.data || [];
    if (!yest.length) return;
    const doneToday = new Set((tr.data || []).map((m => `${m.shift_name}|${m.time_slot}`)));
    const items = yest.filter((b => !doneToday.has(`${b.shift_name}|${b.time_slot}`)));
    if (!items.length) return;
    window._qrbItems = items;
    const esc = v => window.escapeHtml ? window.escapeHtml(v) : String(v ?? '');
    const TH_M = [ 'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.' ];
    const srcNote = `จาก ${y.getDate()} ${TH_M[y.getMonth()]}`;
    box.innerHTML = `\n        <div style="background:linear-gradient(135deg,rgba(59,130,246,.12),rgba(99,102,241,.08));border:1px solid rgba(96,165,250,.35);border-radius:14px;padding:11px 13px;margin-bottom:18px;box-shadow:0 4px 14px rgba(37,99,235,.12)">\n            <div style="font-size:11px;font-weight:900;color:light-dark(#0352aa,#93c5fd);margin-bottom:8px;display:flex;align-items:center;justify-content:space-between;gap:5px;letter-spacing:.02em">\n                <span style="display:flex;align-items:center;gap:5px;flex-wrap:wrap"><span class="material-icons" style="font-size:14px">bolt</span> ลงเวลาเหมือนเมื่อวาน <span style="font-weight:700;color:var(--k-tx3);font-size:10px">(${srcNote})</span></span>\n                ${items.length > 1 ? `<button type="button" id="qrbAllBtn" onclick="quickRebookAll('qrbAllBtn')" style="background:linear-gradient(135deg,#2563eb,#4f46e5);border:1px solid #60a5fa;border-radius:9px;padding:4px 12px;color:#fff;font-size:11px;font-weight:900;cursor:pointer;display:inline-flex;align-items:center;gap:4px;box-shadow:0 3px 10px rgba(59,130,246,.35)"><span class="material-icons" style="font-size:13px">done_all</span> ลงทั้ง ${items.length} รอบเลย</button>` : ''}\n            </div>\n            <div style="display:flex;flex-direction:column;gap:6px">\n                ${items.map(((b, i) => `\n                <button type="button" id="qrbBtn${i}" data-i="${i}" onclick="quickRebookIdx(this.dataset.i)"\n                    style="display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;background:color-mix(in srgb,var(--k-panel2) 65.0%,transparent);border:1px solid rgba(96,165,250,.3);border-radius:11px;padding:9px 13px;color:var(--k-tx);font-size:13px;font-weight:800;cursor:pointer;transition:all .15s;text-align:left"\n                    onmouseover="this.style.borderColor='#60a5fa';this.style.background='rgba(59,130,246,.16)'" onmouseout="this.style.borderColor='rgba(96,165,250,.3)';this.style.background='color-mix(in srgb,var(--k-panel2) 65%,transparent)'">\n                    <span>🍚 <b style="font-family:monospace;color:var(--k-tx-strong)">${esc(b.time_slot)}</b> <span style="color:var(--k-tx3);font-weight:700;font-size:11.5px">· ${esc(b.team)} · ${esc(b.shift_name)}</span></span>\n                    <span class="material-icons" style="font-size:17px;color:light-dark(#054ea8,#60a5fa)">play_circle</span>\n                </button>`)).join('')}\n            </div>\n        </div>`;
  } catch (e) {}
};

async function _qrbBookOne(team, shift, slot) {
  const radio = document.querySelector(`input[name="shift"][value="${shift}"]`);
  if (!radio) throw new Error(`วันนี้คุณลง${shift}ไม่ได้ (ไม่มีสิทธิ์กะนี้)`);
  radio.checked = true;
  if (typeof refreshTimeSlots === 'function') await refreshTimeSlots();
  const assigned = Array.isArray(window._myAssignedTeams) ? window._myAssignedTeams : [];
  if (assigned.length && !assigned.includes(team)) team = assigned[0];
  const ts = document.getElementById('dailyTeam');
  if (ts) {
    const has = [ ...ts.options ].some((o => o.value === team));
    if (has) {
      ts.value = team;
    } else throw new Error(`เว็บ "${team}" ไม่อยู่ในรายการแล้ว — เลือกจากฟอร์มด้านล่างแทนนะ`);
  }
  const sel = document.getElementById('tSlot');
  const opt = sel ? [ ...sel.options ].find((o => o.value === slot)) : null;
  if (!opt) throw new Error(`วันนี้ไม่มีรอบ ${slot} ในตั้งค่าแล้ว`);
  if (opt.disabled) throw new Error(`รอบ ${slot} วันนี้เต็มแล้ว`);
  sel.value = slot;
  if (typeof saveData !== 'function') throw new Error('ระบบลงเวลายังไม่พร้อม');
  window._lastSaveOk = false;
  await saveData({
    preventDefault: () => {}
  });
  if (!window._lastSaveOk) throw new Error(window._lastSaveMsg || `ลงรอบ ${slot} ไม่สำเร็จ`);
}

window.quickRebookIdx = function(i) {
  const b = (window._qrbItems || [])[+i];
  if (b) window.quickRebook(b.team, b.shift_name, b.time_slot, 'qrbBtn' + i);
};

window.quickRebook = async function(team, shift, slot, btnId) {
  const btn = document.getElementById(btnId);
  if (btn) {
    btn.disabled = true;
    btn.style.opacity = '.6';
    btn.innerHTML = '<span class="animate-spin material-icons" style="font-size:15px">sync</span> <span style="font-size:12px">กำลังลงให้...</span>';
  }
  try {
    await _qrbBookOne(team, shift, slot);
  } catch (e) {
    Swal.fire({
      icon: 'warning',
      title: 'ลงเวลาเดิมไม่ได้',
      text: String(e.message || e)
    });
  }
  if (typeof initQuickRebook === 'function') initQuickRebook();
};

window.quickRebookAll = async function(btnId) {
  const btn = document.getElementById(btnId);
  if (btn) {
    btn.disabled = true;
    btn.style.opacity = '.6';
    btn.innerHTML = '<span class="animate-spin material-icons" style="font-size:13px">sync</span> กำลังลงให้ทุกรอบ...';
  }
  const items = [ ...window._qrbItems || [] ];
  const fails = [];
  window._qrbSilent = true;
  try {
    for (const b of items) {
      try {
        await _qrbBookOne(b.team, b.shift_name, b.time_slot);
      } catch (e) {
        fails.push(`${b.time_slot}: ${String(e.message || e)}`);
      }
      await new Promise((r => setTimeout(r, 300)));
    }
  } finally {
    window._qrbSilent = false;
  }
  const okCount = items.length - fails.length;
  if (!fails.length) {
    Swal.fire({
      icon: 'success',
      title: `ลงครบทั้ง ${okCount} รอบแล้ว 🎉`,
      timer: 1600,
      showConfirmButton: false
    });
  } else {
    Swal.fire({
      icon: okCount ? 'warning' : 'error',
      title: `ลงสำเร็จ ${okCount}/${items.length} รอบ`,
      html: `<div style="text-align:left;font-size:13px;line-height:1.8">${fails.map((f => '• ' + (window.escapeHtml ? window.escapeHtml(f) : f))).join('<br>')}</div>`
    });
  }
  if (typeof initQuickRebook === 'function') initQuickRebook();
};

window.renderSlotChips = function() {
  const box = document.getElementById('tSlotChips');
  const sel = document.getElementById('tSlot');
  if (!box || !sel) return;
  const opts = [ ...sel.options ].filter((o => o.value));
  const _vd = typeof window._slotsViewerDept === 'function' ? window._slotsViewerDept() : window.defaultDeptId();
  if (!_vd) {
    window._pickedSlots = [];
    box.innerHTML = `<div style="border:1px dashed rgba(244,63,94,.45);background:rgba(244,63,94,.06);border-radius:14px;padding:18px 12px;text-align:center"><div style="font-weight:900;font-size:13px;color:var(--k-red-tx)">คุณยังไม่มีแผนก</div><div style="font-size:11.5px;color:var(--k-mute);margin-top:4px">ลงเวลาพักไม่ได้จนกว่าผู้ดูแลจะกำหนดแผนกให้ — แจ้งหัวหน้า/ผู้ดูแลระบบ</div></div>`;
    const btn = document.getElementById('btnSave');
    if (btn) btn.innerHTML = '<span class="material-icons" style="font-size:19px">lock</span> ยังไม่มีแผนก';
    return;
  }
  if (!opts.length && document.querySelector('input[name="shift"]:checked')) {
    window._pickedSlots = [];
    box.innerHTML = `<div style="border:1px dashed rgba(251,191,36,.45);background:rgba(251,191,36,.06);border-radius:14px;padding:18px 12px;text-align:center"><div style="font-weight:900;font-size:13px;color:var(--k-amber-tx)">แผนก ${window.escapeHtml(_vd)} ยังไม่มีรอบเวลาพักของกะนี้</div><div style="font-size:11.5px;color:var(--k-mute);margin-top:4px">ผู้ดูแลยังไม่ได้ติ๊กรอบเวลาให้แผนกนี้ — แจ้งผู้ดูแลระบบ</div></div>`;
    const btn = document.getElementById('btnSave');
    if (btn) btn.innerHTML = '<span class="material-icons" style="font-size:19px">lock</span> ยังไม่มีรอบเวลา';
    return;
  }
  if (!opts.length) {
    box.innerHTML = '<div class="slotc-empty">☝️ เลือกกะก่อน แล้วรอบเวลาจะขึ้นให้เลือกตรงนี้</div>';
    return;
  }
  if (window._rosterMissing === 'load_err') {
    window._pickedSlots = [];
    sel.value = '';
    box.innerHTML = `<div style="border:1px dashed rgba(244,63,94,.45);background:rgba(244,63,94,.06);border-radius:14px;padding:18px 12px;text-align:center"><div style="font-weight:900;font-size:13px;color:var(--k-red-tx)">โหลดตารางเวรไม่สำเร็จ</div><div style="font-size:11.5px;color:var(--k-mute);margin-top:4px">เน็ตอาจสะดุด — ระบบจะลองใหม่เองใน 5 วินาที</div><button type="button" onclick="refreshTimeSlots()" style="margin-top:10px;height:32px;padding:0 14px;border-radius:9px;border:1px solid var(--k-line2);background:var(--k-btn);color:var(--k-tx);font-size:12px;font-weight:800;cursor:pointer">ลองใหม่ตอนนี้</button></div>`;
    const btn = document.getElementById('btnSave');
    if (btn) btn.innerHTML = '<span class="material-icons" style="font-size:19px">sync_problem</span> รอโหลดตารางเวร';
    return;
  }
  if (window._rosterMissing) {
    window._pickedSlots = [];
    sel.value = '';
    const notIn = window._rosterMissing === 'not_in';
    box.innerHTML = `<div style="border:1px dashed rgba(251,191,36,.45);background:rgba(251,191,36,.06);border-radius:14px;padding:18px 12px;text-align:center">\n            <div style="font-size:26px;margin-bottom:6px">🔒</div>\n            <div style="font-size:12.5px;font-weight:800;color:var(--k-amber-tx);margin-bottom:4px">${notIn ? 'ยังลงเวลาพักไม่ได้ — คุณยังไม่ถูกจัดลงเว็บ' : 'ยังลงเวลาพักไม่ได้ — เวรวันนี้ยังไม่ออก'}</div>\n            <div style="font-size:11px;color:var(--k-tx3);line-height:1.7">${notIn ? 'เวรของกะนี้ออกแล้ว แต่ไม่มีชื่อคุณในตาราง (เพิ่งสลับกะมา?)<br>แจ้งหัวหน้าให้จัดคุณลงเว็บก่อน — พอมีชื่อ ปุ่มจะขึ้นให้เองทันที' : 'รอหัวหน้าจัดหน้าที่/เวรของกะนี้ก่อน<br>พอเวรออก ปุ่มเวลาจะขึ้นให้กดเองทันที ไม่ต้องรีเฟรช'}</div>\n        </div>`;
    const btn = document.getElementById('btnSave');
    if (btn) btn.innerHTML = `<span class="material-icons" style="font-size:19px">lock</span> ${notIn ? 'รอหัวหน้าจัดคุณลงเว็บ' : 'รอเวรออกก่อน'}`;
    return;
  }
  const info = window._slotInfo || {};
  const okVals = new Set(opts.filter((o => !o.disabled)).map((o => o.value)));
  const mineSet = window._myBookedSlots || new Set;
  window._pickedSlots = (window._pickedSlots || []).filter((t => okVals.has(t) && !mineSet.has(t)));
  sel.value = window._pickedSlots[0] || '';
  const blocks = [];
  {
    const nChunks = Math.min(3, opts.length);
    const per = Math.ceil(opts.length / nChunks);
    for (let c = 0; c < nChunks; c++) {
      const part = opts.slice(c * per, (c + 1) * per);
      if (!part.length) continue;
      blocks.push({
        start: part[0].value.split('-')[0],
        end: part[part.length - 1].value.split('-')[1],
        items: part.map((o => o.value))
      });
    }
  }
  if (window._slotFilter && !blocks.some((b => `${b.start}-${b.end}` === window._slotFilter))) window._slotFilter = '';
  let filterHtml = '';
  if (blocks.length > 1) {
    filterHtml = '<div class="slotf-bar">' + `<button type="button" onclick="setSlotFilter('')" class="slotf ${!window._slotFilter ? 'on' : ''}">ทั้งหมด</button>` + blocks.map((b => {
      const lb = `${b.start}-${b.end}`;
      return `<button type="button" onclick="setSlotFilter('${lb}')" class="slotf ${window._slotFilter === lb ? 'on' : ''}">${b.start} – ${b.end}</button>`;
    })).join('') + '</div>';
  }
  const showSet = window._slotFilter ? new Set((blocks.find((b => `${b.start}-${b.end}` === window._slotFilter)) || {
    items: []
  }).items) : null;
  let html = filterHtml + '<div class="slotc-grid">';
  opts.forEach((o => {
    if (showSet && !showSet.has(o.value)) return;
    const time = o.value;
    const i = info[time] || {};
    const isMine = mineSet.has(time);
    const isOn = window._pickedSlots.includes(time);
    const isFull = (o.disabled || i.full) && !isMine;
    let statusHtml;
    if (isMine) {
      statusHtml = '<span style="color:var(--k-green-tx);font-weight:900">✓ คุณลงรอบนี้แล้ว</span>';
    } else if (isFull) {
      statusHtml = '<span style="color:var(--k-red-tx);font-weight:900">⛔ เต็มแล้ว</span>';
    } else {
      statusHtml = `<span style="color:var(--k-amber-tx);font-weight:900">ลงแล้ว ${i.booked ?? 0}</span>`;
      if (i.free !== null && i.free !== undefined) statusHtml += ` <span style="color:var(--k-mute3)">·</span> <span style="color:var(--k-green-tx);font-weight:900">ว่าง ${i.free}</span>`;
    }
    const click = isMine ? `onclick="myBookedAlert('${time}')"` : isFull ? `onclick="slotFullAlert('${time}')"` : `onclick="pickTimeSlot('${time}')"`;
    html += `<div class="slot-chip ${isOn ? 'on' : ''} ${isFull ? 'full' : ''} ${isMine ? 'mine' : ''}" ${click} title="${isMine ? 'คุณลงรอบนี้ไปแล้ว' : isFull ? 'รอบนี้เต็มแล้ว' : 'กดเพื่อเลือกรอบนี้'}">\n            <div class="t">${time.replace('-', ' – ')}</div>\n            <div class="s">${statusHtml}</div>\n        </div>`;
  }));
  html += '</div>';
  box.innerHTML = html;
  const btn = document.getElementById('btnSave');
  if (btn) {
    const n = window._pickedSlots.length;
    btn.innerHTML = `<span class="material-icons" style="font-size:19px">save</span> ${n >= 2 ? `บันทึกทั้ง ${n} รอบ (${window._pickedSlots.join(' · ')})` : 'บันทึกข้อมูล'}`;
  }
};

window.slotFullAlert = function(time) {
  const i = (window._slotInfo || {})[time] || {};
  Swal.fire({
    icon: 'error',
    title: `รอบ ${time} เต็มแล้ว`,
    html: `${i.reason ? `<b class="text-red-400">${i.reason}</b><br><br>` : ''}<span class="text-xs text-gray-400">เลือกรอบอื่น หรือรอให้เพื่อนในเว็บกลับจากพักก่อน</span>`,
    confirmButtonText: 'เลือกรอบอื่น'
  });
};

window._pickedSlots = window._pickedSlots || [];

window.setSlotFilter = function(label) {
  window._slotFilter = label || '';
  window.renderSlotChips();
};

window.myBookedAlert = function(time) {
  Swal.fire({
    icon: 'success',
    title: `รอบ ${time} เป็นของคุณอยู่แล้ว`,
    html: '<span class="text-xs text-gray-400">อยากเปลี่ยนรอบ? ลบรอบนี้ได้จากการ์ด "วันนี้ของฉัน" (ปุ่ม ✕ ข้างเวลา) แล้วค่อยเลือกใหม่</span>',
    confirmButtonText: 'เข้าใจแล้ว'
  });
};

window.pickTimeSlot = function(time) {
  const sel = document.getElementById('tSlot');
  if (!sel) return;
  const opt = [ ...sel.options ].find((o => o.value === time));
  if (!opt || opt.disabled) return;
  const P = window._pickedSlots;
  const i = P.indexOf(time);
  if (i > -1) {
    P.splice(i, 1);
  } else {
    const dayLimit = Math.max(1, parseInt(typeof SETTINGS !== 'undefined' && SETTINGS.daily_limit || 2));
    // นับรอบที่ลงไปแล้ววันนี้ (ทุกกะ) ด้วย — เดิมนับแค่ที่กำลังเลือก เลยกดเกินโควตาได้แล้วไปพังตอนบันทึก
    const _wd = (document.getElementById('wDate') || {}).value || '';
    const _dc = window._myDayBookCount;
    const bookedN = Math.max(_dc && _dc.date === _wd ? _dc.n : 0, (window._myBookedSlots || new Set).size);
    const maxPick = Math.max(0, dayLimit - bookedN);
    if (maxPick === 0) return Swal.fire({
      icon: 'info',
      title: `วันนี้ลงครบ ${dayLimit} รอบแล้ว`,
      text: 'อยากเปลี่ยนรอบ ลบรอบเดิมจากการ์ด "วันนี้ของฉัน" (ปุ่ม ✕) แล้วค่อยเลือกใหม่',
      timer: 2600,
      showConfirmButton: false
    });
    if (P.length >= maxPick) return Swal.fire({
      icon: 'info',
      title: bookedN ? `เลือกได้อีก ${maxPick} รอบ (ลงไปแล้ว ${bookedN})` : `เลือกได้สูงสุด ${maxPick} รอบ`,
      text: 'เอารอบที่เลือกไว้ออกก่อน (กดซ้ำที่ปุ่มนั้น) แล้วค่อยเลือกใหม่',
      timer: 2200,
      showConfirmButton: false
    });
    const gapMin = typeof window.getBreakGapMin === 'function' ? window.getBreakGapMin() : 0;
    const near = [ ...P, ...window._myBookedSlots || [] ].find((t => window.isSlotTooClose(t, time, gapMin)));
    if (near) {
      const gapTxt = window.fmtGapText(gapMin);
      return Swal.fire({
        icon: 'warning',
        title: gapMin > 0 ? 'เว้นระยะไม่พอ' : 'ลงติดกันไม่ได้',
        text: gapMin > 0 ? `รอบ ${time} ห่างจาก ${near} ไม่ถึง ${gapTxt} — เลือกรอบที่ห่างกว่านี้นะ` : `รอบ ${time} ต่อเนื่องกับ ${near} — ห้ามควบพักยาว เว้นช่วงหน่อยนะ`
      });
    }
    P.push(time);
  }
  sel.value = P[0] || '';
  window.renderSlotChips();
};

window.saveMulti = async function(ev) {
  if (ev && ev.preventDefault) ev.preventDefault();
  const picks = [ ...window._pickedSlots || [] ];
  const sel = document.getElementById('tSlot');
  if (picks.length <= 1) {
    if (sel) sel.value = picks[0] || sel.value || '';
    return saveData({
      preventDefault: () => {}
    });
  }
  window._qrbSilent = true;
  try {
    for (const t of picks) {
      if (sel) sel.value = t;
      try {
        await saveData({
          preventDefault: () => {}
        });
      } catch (e) {}
      await new Promise((r => setTimeout(r, 350)));
    }
  } finally {
    window._qrbSilent = false;
  }
  try {
    const d = document.getElementById('wDate') ? document.getElementById('wDate').value : '';
    const {data: data} = await appDB.from('schedules').select('time_slot').eq('work_date', d).eq('staff_name', currentUser.username);
    const got = new Set((data || []).map((x => x.time_slot)));
    const ok = picks.filter((t => got.has(t)));
    if (ok.length === picks.length) Swal.fire({
      icon: 'success',
      title: `ลงครบทั้ง ${picks.length} รอบแล้ว 🎉`,
      text: ok.join(' และ '),
      timer: 2e3,
      showConfirmButton: false
    }); else if (ok.length) Swal.fire({
      icon: 'warning',
      title: `ลงสำเร็จ ${ok.length}/${picks.length} รอบ`,
      text: `สำเร็จ: ${ok.join(', ')} — อีกรอบไม่ผ่าน (ดูเหตุผลจากกล่องเตือนก่อนหน้า)`
    }); else if (!document.querySelector('.swal2-container .swal2-icon-error, .swal2-container .swal2-icon-warning, .swal2-container .swal2-icon-info')) Swal.fire({
      icon: 'error',
      title: 'ลงไม่สำเร็จ',
      text: window._lastSaveMsg || 'รอบที่เลือกลงไม่ได้ ลองเลือกรอบอื่น'
    });
  } catch (e) {}
  window._pickedSlots = [];
  if (sel) sel.value = '';
  if (typeof refreshTimeSlots === 'function') refreshTimeSlots();
};

let _refreshSlotsTimer = null;

let _refreshSlotsPending = null;

// วาดกล่อง "จากตารางเวร หลัก … / รอง …" (ใช้ทั้งตอนโหลดจริง และตอนวาดจาก snapshot ทันทีที่ F5)
window._paintMyJobs = function(info, myJobs) {
  info.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:8px 10px;border-radius:10px;background:rgba(99,102,241,.08);border:1px solid rgba(99,102,241,.35)';
  info.innerHTML = `<span style="font-size:10px;font-weight:800;color:var(--k-mute);margin-right:2px">จากตารางเวร</span><span style="font-size:12px;font-weight:900;padding:3px 10px;border-radius:7px;background:rgba(232,193,90,.14);border:1px solid rgba(232,193,90,.45);color:var(--k-gold-tx)">หลัก ${window.escapeHtml((myJobs.primaries || [ myJobs.primary ]).join(' · '))}</span>${myJobs.secondary ? `<span style="font-size:12px;font-weight:900;padding:3px 10px;border-radius:7px;background:rgba(56,189,248,.10);border:1px solid rgba(56,189,248,.4);color:light-dark(#0369a1,#7dd3fc)">รอง ${window.escapeHtml(myJobs.secondary)}</span>` : '<span style="font-size:11px;color:var(--k-mute)">ไม่มีงานรอง</span>'}`;
};
window.refreshTimeSlots = function() {
  if (!_refreshSlotsPending) {
    let _res;
    const _p = new Promise((r => {
      _res = r;
    }));
    _refreshSlotsPending = {
      promise: _p,
      resolve: _res
    };
  }
  const _shared = _refreshSlotsPending;
  clearTimeout(_refreshSlotsTimer);
  _refreshSlotsTimer = setTimeout((() => {
    _refreshSlotsPending = null;
    _shared.resolve(_doRefreshTimeSlots().catch((e => {
      console.error("Refresh Slots Error:", e);
    })));
  }), 80);
  return _shared.promise;
};

async function _doRefreshTimeSlots() {
  const myReq = window._slotReqId = (window._slotReqId || 0) + 1;
  const shiftEl = document.querySelector('input[name="shift"]:checked');
  const slotSelect = document.getElementById('tSlot');
  const dateEl = document.getElementById('wDate');
  const teamSelect = document.getElementById('dailyTeam');
  if (!slotSelect) return;
  if (!shiftEl || !dateEl || !dateEl.value) {
    slotSelect.innerHTML = '<option value="">-- กรุณาเลือกกะ/วันทีก่อน --</option>';
    return;
  }
  const shiftName = shiftEl.value;
  const myDep = window.normDept(window.currentUser?.department);
  const dateVal = dateEl.value;
  const now = Date.now();
  const _bypass = canPerm('dashboard_bypass_rules');
  if (_bypass) window._rosterMissing = false;
  if (teamSelect) {
    const rosterKey = `duty_roster_${myDep}_${dateVal}_${shiftName}`;
    let assignedTeams = [];
    let coverageMap = null;
    let pairMap = null;
    let myJobs = null;
    if (!_rosterCache[rosterKey]) {
      // F5: วาดจากที่จำไว้ครั้งก่อนทันที (ไม่ให้เห็น dropdown แวบ) แล้วค่อยยืนยันกับ DB
      try {
        teamSelect.style.display = 'none';
        const snap = JSON.parse(localStorage.getItem('k36_myjobs_' + rosterKey) || 'null');
        let info = document.getElementById('dailyTeamInfo');
        if (!info) { info = document.createElement('div'); info.id = 'dailyTeamInfo'; teamSelect.parentElement.appendChild(info); }
        if (snap && snap.myJobs && snap.myJobs.primary) window._paintMyJobs(info, snap.myJobs);
        else { info.style.cssText = 'display:flex;align-items:center;gap:6px;padding:8px 10px;border-radius:10px;background:var(--k-sunk);border:1px dashed var(--k-line3)'; info.innerHTML = '<span style="font-size:11.5px;font-weight:700;color:var(--k-mute)">กำลังโหลดตารางเวร…</span>'; }
      } catch (e) {}
    }
    if (_rosterCache[rosterKey] && now - _rosterCache[rosterKey].ts < _SLOT_TTL) {
      window._rosterLoadErr = false;
      assignedTeams = _rosterCache[rosterKey].data;
      coverageMap = _rosterCache[rosterKey].covMap || null;
      pairMap = _rosterCache[rosterKey].pairMap || null;
      myJobs = _rosterCache[rosterKey].myJobs || null;
    } else {
      window._rosterLoadErr = false;
      try {
        // ยิงพร้อมกัน: ตารางเวร + ตั้งค่าเหลือเฝ้า + กลุ่มเว็บ (เดิมรอทีละอัน)
        const [ { data: rosterData, error: rosterErr } ] = await Promise.all([ appDB.from('settings').select('value').eq('key', rosterKey).maybeSingle(), window.loadBreakMinRemainCfg().catch((() => {})), window.loadBreakWebGroups().catch((() => {})) ]);
        if (myReq !== window._slotReqId) return;
        if (rosterErr) throw rosterErr;
        if (rosterData && rosterData.value) {
          const roster = JSON.parse(rosterData.value);
          coverageMap = window.buildCoverageMap(roster, myDep, shiftName);
          pairMap = typeof window.buildPairMap === 'function' ? window.buildPairMap(roster) : null;
          for (const team in roster) {
            (roster[team] || []).forEach((u => {
              if (String(u.id) === String(currentUser.id)) {
                if (!assignedTeams.includes(team)) assignedTeams.push(team);
                if (u.secondary_team && !assignedTeams.includes(u.secondary_team)) assignedTeams.push(u.secondary_team);
                if (myJobs && myJobs.primary) { (myJobs.primaries = myJobs.primaries || [ myJobs.primary ]).push(team); if (!myJobs.secondary && u.secondary_team) myJobs.secondary = u.secondary_team; }
                else myJobs = { primary: team, secondary: u.secondary_team || null };
              }
            }));
          }
          if (window.deptMulti(myDep)) {
            try {
              const {data: supRow} = await appDB.from('settings').select('value').eq('key', window.dutyMultiSupKey(myDep, dateVal, shiftName)).maybeSingle();
              const sm = supRow && supRow.value ? JSON.parse(supRow.value) || {} : {};
              (sm[String(currentUser.id)] || []).forEach((t => {
                if (t && !assignedTeams.includes(t)) assignedTeams.push(t);
              }));
            } catch (e) {}
            if (myReq !== window._slotReqId) return;
          }
        }
        _rosterCache[rosterKey] = {
          data: assignedTeams,
          covMap: coverageMap,
          pairMap: pairMap,
          myJobs: myJobs,
          ts: now
        };
        try { localStorage.setItem('k36_myjobs_' + rosterKey, JSON.stringify({ myJobs: myJobs, hasRoster: !!coverageMap })); } catch (e) {}
      } catch (e) {
        console.error(e);
        // โหลดเวรไม่สำเร็จ (เน็ต/เซิร์ฟเวอร์) ≠ เวรยังไม่ออก → ไม่ล็อก ให้ลองใหม่อัตโนมัติ
        window._rosterLoadErr = true;
        clearTimeout(window._rosterRetryTimer);
        window._rosterRetryTimer = setTimeout((() => { if (typeof refreshTimeSlots === 'function') refreshTimeSlots(); }), 5e3);
      }
    }
    window._myAssignedTeams = assignedTeams;
    window._myCoverageMap = _bypass ? null : coverageMap;   // bypass = ไม่ติดกฎเหลือเฝ้า
    window._myPairMap = _bypass ? null : pairMap;           // bypass = ข้ามกฎคู่หลัก–รองด้วย
    window._myJobs = myJobs;
    const _lockable = !_bypass && currentUser.check_type !== 'shift' && window.deptIsOps(myDep);
    const _inRoster = coverageMap && ((coverageMap.combinedOf && coverageMap.combinedOf[currentUser.username] || []).length > 0 || assignedTeams.length > 0);
    window._rosterMissing = _lockable ? window._rosterLoadErr && !coverageMap ? 'load_err' : !coverageMap ? 'no_roster' : !_inRoster ? 'not_in' : false : false;
    const oldVal = teamSelect.value;
    const sortedTeams = [ ...TEAM_LIST ].sort(((a, b) => a.localeCompare(b)));
    let tHtml = '';
    sortedTeams.forEach((t => {
      const isAssigned = assignedTeams.includes(t);
      tHtml += `<option value="${t}">${isAssigned ? `⭐ ${t} (หน้าที่ของคุณ)` : t}</option>`;
    }));
    teamSelect.innerHTML = tHtml;
    const autoKey = `${rosterKey}|${assignedTeams.join(',')}`;
    if (assignedTeams.length > 0 && teamSelect.dataset.autoFor !== autoKey) {
      teamSelect.dataset.autoFor = autoKey;
      teamSelect.value = assignedTeams.includes(oldVal) ? oldVal : assignedTeams[0];
    } else if (oldVal && sortedTeams.includes(oldVal)) teamSelect.value = oldVal; else if (assignedTeams.length > 0) teamSelect.value = assignedTeams[0];
    // มีชื่อในเวร → ล็อกเว็บตามตารางเวร ซ่อน dropdown แล้วโชว์ หลัก/รอง แทน
    try {
      const box = teamSelect.parentElement;
      let info = document.getElementById('dailyTeamInfo');
      if (myJobs && myJobs.primary) {
        teamSelect.value = myJobs.primary;
        teamSelect.style.display = 'none';
        if (!info) { info = document.createElement('div'); info.id = 'dailyTeamInfo'; box.appendChild(info); }
        window._paintMyJobs(info, myJobs);
      } else {
        // ไม่มีชื่อในเวรกะนี้ → ซ่อน dropdown เหมือนกัน ใช้เว็บประจำเป็นค่าเก็บข้อมูล
        teamSelect.style.display = 'none';
        if (currentUser && currentUser.team && sortedTeams.includes(currentUser.team)) teamSelect.value = currentUser.team;
        if (!info) { info = document.createElement('div'); info.id = 'dailyTeamInfo'; box.appendChild(info); }
        info.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:8px 10px;border-radius:10px;background:var(--k-sunk);border:1px dashed var(--k-line3)';
        info.innerHTML = `<span style="font-size:11.5px;font-weight:700;color:var(--k-mute)">${window._rosterLoadErr && !coverageMap ? 'โหลดตารางเวรไม่สำเร็จ' : coverageMap ? 'ไม่มีชื่อคุณในเวรกะนี้' : 'เวรกะนี้ยังไม่ออก'}</span>${teamSelect.value ? `<span style="font-size:11px;color:var(--k-mute)">· บันทึกในชื่อเว็บ <b style="color:var(--k-tx2)">${window.escapeHtml(teamSelect.value)}</b>${currentUser.team && currentUser.team === teamSelect.value ? ' (เว็บประจำ)' : ''}</span>` : ''}`;
        // หาว่าวันนี้จริงๆ อยู่กะไหน (จากเวรกะอื่น) แล้วบอกให้
        (async () => {
          try {
            if (typeof window.k36RosterShiftMap !== 'function') return;
            const rsm = await window.k36RosterShiftMap(dateVal);
            const realShift = rsm[String(currentUser.username || '').toLowerCase().trim()];
            const el2 = document.getElementById('dailyTeamInfo');
            if (myReq !== window._slotReqId) return; // ผู้ใช้เปลี่ยนกะ/วันไปแล้ว → อย่าเขียนทับกล่องของกะใหม่
            if (!el2 || !realShift || realShift === shiftName) return;
            let team = '';
            try {
              const {data: r2} = await appDB.from('settings').select('value').eq('key', `duty_roster_${myDep}_${dateVal}_${realShift}`).maybeSingle();
              const ro = r2 && r2.value ? JSON.parse(r2.value) : {};
              for (const t in ro) if ((ro[t] || []).some((u => String(u.id) === String(currentUser.id)))) { team = t; break; }
            } catch (e) {}
            if (myReq !== window._slotReqId) return;
            el2.style.borderColor = 'rgba(245,158,11,.5)'; el2.style.background = 'rgba(245,158,11,.08)';
            el2.innerHTML = `<span class="material-icons" style="font-size:15px;color:var(--k-amber-tx)">info</span><span style="font-size:11.5px;font-weight:800;color:var(--k-amber-tx)">วันนี้คุณอยู่ <b>${window.escapeHtml(realShift)}</b>${team ? ` (${window.escapeHtml(team)})` : ''} — กรุณาเลือกกะทำงานของตนเอง</span>`;
          } catch (e) {}
        })();
      }
    } catch (e) {}
  }
  const selectedTeam = teamSelect ? teamSelect.value : window.currentUser?.team || '';
  const previousSelectedSlot = slotSelect.value;
  const loadingIcon = document.getElementById('slotLoading');
  if (loadingIcon) loadingIcon.classList.remove('hidden');
  try {
    const slotCacheKey = `${dateVal}|${shiftName}`;
    let bookings;
    if (_slotCache[slotCacheKey] && now - _slotCache[slotCacheKey].ts < _SLOT_TTL) {
      bookings = _slotCache[slotCacheKey].data;
    } else {
      const {data: data, error: slotErr} = await appDB.from('schedules').select('id, time_slot, department, team, staff_name').eq('work_date', dateVal).eq('shift_name', shiftName);
      if (myReq !== window._slotReqId) return;
      if (slotErr) throw slotErr;
      bookings = data;
      _slotCache[slotCacheKey] = {
        data: bookings,
        ts: now
      };
    }
    const _g = typeof SHIFT_GROUPS !== 'undefined' ? SHIFT_GROUPS[shiftName] : null;
    const times = Array.isArray(_g) ? _g : [].concat(...Object.values(_g || {}));
    let html = '<option value="">-- เลือกรอบเวลา --</option>';
    window._myBookedSlots = new Set((bookings || []).filter((b => b.staff_name === currentUser.username)).map((b => b.time_slot)));
    // รอบของฉันในกะนี้ (ใส่ shift_name ให้ — กฎ "จองครั้งแรกหลังเข้างาน" เช็คจาก shift_name เหมือนตอนบันทึก)
    const _myShiftBk = (bookings || []).filter((b => b.staff_name === currentUser.username)).map((b => ({ ...b, shift_name: shiftName })));
    const _slotInfo = {};
    {
      times.forEach((time => {
        const slotB = (bookings || []).filter((b => b.time_slot === time));
        const deptBooked = slotB.filter((b => window.normDept(b.department) === myDep)).length;
        let isFull = false, statusText = '', freeN = null, fullReason = '';
        const _bk = typeof window.bsrCheckBooking === 'function' && !_bypass ? window.bsrCheckBooking(dateVal, shiftName, time, _myShiftBk) : { ok: true };
        if (!_bk.ok) { isFull = true; fullReason = _bk.msg; }
        const pr = window._myPairMap && currentUser.check_type !== 'shift' && typeof window.checkPairRule === 'function' ? window.checkPairRule(currentUser.username, window._myPairMap, slotB) : { ok: true, problems: [] };
        if (!pr.ok) {
          isFull = true;
          fullReason = pr.problems.map(window.pairRuleText).join(' · ');
          statusText = `(${fullReason})`;
          freeN = 0;
        } else if (window._myCoverageMap && currentUser.check_type !== 'shift') {
          const cov = window.checkCoverage(currentUser.username, window._myCoverageMap, slotB);
          if (!cov.ok) {
            isFull = true;
            fullReason = cov.problems.map((pb => `${pb.team} เต็ม ${pb.used}/${pb.cap}`)).join(', ');
            statusText = `(${fullReason})`;
            freeN = 0;
          } else if (cov.canLeave === Infinity) {
            statusText = `(ลงแล้ว ${deptBooked})`;
          } else {
            statusText = `(ว่าง: ${cov.canLeave})`;
            freeN = cov.canLeave;
          }
        } else {
          statusText = `(ลงแล้ว ${deptBooked})`;
        }
        _slotInfo[time] = {
          booked: deptBooked,
          free: freeN,
          full: isFull,
          reason: fullReason
        };
        html += `<option value="${time}" ${isFull ? 'disabled class="text-gray-400 bg-gray-100 dark:bg-slate-800"' : 'class="text-blue-600 font-bold dark:text-blue-400"'}>${time} ${statusText}</option>`;
      }));
    }
    slotSelect.innerHTML = html;
    if (previousSelectedSlot) {
      const opt = slotSelect.querySelector(`option[value="${previousSelectedSlot}"]`);
      if (opt && !opt.disabled) slotSelect.value = previousSelectedSlot;
    }
    window._slotInfo = _slotInfo;
    if (typeof window.renderSlotChips === 'function') window.renderSlotChips();
  } catch (e) {
    console.error("Refresh Slots Error:", e);
  } finally {
    if (loadingIcon) loadingIcon.classList.add('hidden');
  }
}

window.switchAdminTab = function(tab) {
  const tabs = [ 'settings', 'users', 'perms', 'quotalog', 'contacts' ];
  tabs.forEach((t => {
    const btn = document.getElementById('btnAdminTab_' + t);
    if (btn) {
      if (t === tab) {
        btn.className = 'ap-tab active';
      } else {
        btn.className = 'ap-tab';
      }
    }
    const view = document.getElementById('adminView_' + t);
    if (view) {
      if (t === tab) {
        view.classList.remove('hidden');
        view.classList.add('flex');
      } else {
        view.classList.add('hidden');
        view.classList.remove('flex');
      }
    }
  }));
  if (tab === 'quotalog' && typeof window.renderQuotaHistory === 'function') window.renderQuotaHistory();
  if (tab === 'contacts' && typeof window.renderHeadContactsEditor === 'function') window.renderHeadContactsEditor();
  if (tab === 'users') {
    if (!window.GLOBAL_USER_LIST || window.GLOBAL_USER_LIST.length === 0) {
      if (typeof fetchUsers === 'function') fetchUsers();
    } else {
      if (typeof renderUserTableDirectly === 'function') window.renderUserTableDirectly();
      if (typeof fastRecalculateStats === 'function') window.fastRecalculateStats();
    }
  }
};

window._fetchLogsTimer = null;

window.debounceFetchLogs = function() {
  clearTimeout(window._fetchLogsTimer);
  window._fetchLogsTimer = setTimeout((() => {
    if (typeof fetchLogs === 'function') fetchLogs();
  }), 300);
};

window.fetchLogs = async function() {
  const dateVal = document.getElementById('logDate') ? document.getElementById('logDate').value : '';
  const actionVal = document.getElementById('logAction') ? document.getElementById('logAction').value : '';
  const userVal = document.getElementById('logUser') ? document.getElementById('logUser').value.toLowerCase() : '';
  const teamVal = document.getElementById('logTeam') ? document.getElementById('logTeam').value : '';
  const deptVal = document.getElementById('logDept') ? document.getElementById('logDept').value : '';
  let query = appDB.from('system_logs').select('*').order('log_date', {
    ascending: false
  });
  const _dayOf = v => { const d = new Date(v); return isNaN(d) ? '' : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const _shiftDay = (iso, n) => { const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + n); return _dayOf(d); };
  if (dateVal) {
    // ดึงกว้าง ±1 วันแล้วกรองตามวันที่ไทยที่เครื่อง (เดิมเวลา 00:00–07:00 ของไทยไปตกวันผิด)
    query = query.gte('log_date', _shiftDay(dateVal, -1) + 'T00:00:00').lte('log_date', _shiftDay(dateVal, 1) + 'T23:59:59');
  } else {
    query = query.limit(100);
  }
  if (actionVal) query = query.eq('action_type', actionVal);
  if (teamVal) query = query.ilike('target_details', `%${teamVal}%`);
  if (deptVal) query = query.ilike('target_details', `%[${deptVal}]%`);
  const {data: data, error: error} = await query;
  const box = document.getElementById('logTableBody');
  if (!box) return;
  box.innerHTML = '';
  if (error) {
    box.innerHTML = `<tr><td colspan="4" class="text-center py-4 text-red-400">เกิดข้อผิดพลาดในการดึงข้อมูล</td></tr>`;
    return;
  }
  if (data && data.length > 0) {
    const filtered = data.filter((log => (!dateVal || _dayOf(log.log_date) === dateVal) && (!userVal || (log.performed_by || '').toLowerCase().includes(userVal))));
    if (filtered.length === 0) {
      box.innerHTML = `<tr><td colspan="4" class="text-center py-4 text-gray-500">ไม่พบประวัติที่ค้นหา</td></tr>`;
      return;
    }
    let logsHtml = '';
    filtered.forEach((log => {
      const time = new Date(log.log_date).toLocaleString('th-TH');
      const badgeColor = log.action_type === 'ลงเวลา' ? 'bg-green-900/50 text-green-400 border-green-700' : (log.action_type || '').includes('ลบ') ? 'bg-red-900/50 text-red-400 border-red-700' : 'bg-blue-900/50 text-blue-400 border-blue-700';
      logsHtml += `\n            <tr class="border-b border-slate-700/50 hover:bg-slate-800/50 transition">\n                <td class="px-4 py-3 text-xs text-gray-400">${time}</td>\n                <td class="px-4 py-3 font-bold text-white">${_mtEsc(log.performed_by || '-')}</td>\n                <td class="px-4 py-3"><span class="px-2 py-1 rounded text-[10px] font-bold border ${badgeColor}">${_mtEsc(log.action_type || '-')}</span></td>\n                <td class="px-4 py-3 text-xs text-gray-300">${_mtEsc(log.target_details || '')}</td>\n            </tr>`;
    }));
    box.innerHTML = logsHtml;
  } else {
    box.innerHTML = `<tr><td colspan="4" class="text-center py-4 text-gray-500">ไม่พบประวัติ</td></tr>`;
  }
};

let dashboardSubscription = null;

const _rosterCache = {};

const _slotCache = {};

const _SLOT_TTL = 90 * 1e3;

window._dashInvalidateSlots = function(date) {
  for (const k in _slotCache) {
    if (!date || k.startsWith(date + '|')) delete _slotCache[k];
  }
};

window._dashPatchSlotCache = function(payload, date, shift) {
  const ev = payload.eventType;
  const row = payload.new || {};
  const oldRow = payload.old || {};
  const slim = r => ({
    id: r.id,
    time_slot: r.time_slot,
    department: r.department,
    team: r.team,
    staff_name: r.staff_name
  });
  if (ev === 'DELETE') {
    const id = oldRow.id;
    let found = false;
    for (const k in _slotCache) {
      const c = _slotCache[k];
      if (!c || !Array.isArray(c.data)) continue;
      const n = c.data.length;
      c.data = c.data.filter((b => String(b.id) !== String(id)));
      if (c.data.length !== n) found = true;
    }
    if (!found && date && shift) delete _slotCache[`${date}|${shift}`];
    return;
  }
  if (!date || !shift) return;
  if (ev === 'UPDATE' && oldRow.id != null) {
    for (const k in _slotCache) {
      const c = _slotCache[k];
      if (c && Array.isArray(c.data) && k !== `${date}|${shift}`) c.data = c.data.filter((b => String(b.id) !== String(row.id)));
    }
  }
  const key = `${date}|${shift}`;
  const c = _slotCache[key];
  if (!c || !Array.isArray(c.data)) return;
  if (c.data.length && c.data.some((b => b.id === undefined))) {
    delete _slotCache[key];
    return;
  }
  const idx = c.data.findIndex((b => String(b.id) === String(row.id)));
  if (idx > -1) c.data[idx] = slim(row); else c.data.push(slim(row));
};

window._dashResync = function(jitter) {
  const run = async () => {
    if (typeof window.refreshCurrentUserFromDB === 'function') await window.refreshCurrentUserFromDB();
    for (const k in _slotCache) delete _slotCache[k];
    if (typeof fetchData === 'function') fetchData();
    if (typeof refreshTimeSlots === 'function') refreshTimeSlots();
    if (typeof window._myTodayRefresh === 'function') window._myTodayRefresh();
  };
  if (jitter) setTimeout(run, Math.floor(Math.random() * 3e3)); else run();
};

if (!window._dashVisBound) {
  window._dashVisBound = true;
  document.addEventListener('visibilitychange', (() => {
    if (document.hidden) {
      window._dashHiddenAt = Date.now();
      return;
    }
    const away = Date.now() - (window._dashHiddenAt || Date.now());
    if (away > 6e4 && document.getElementById('mainContentArea')) window._dashResync(true);
  }));
}

// key ใน settings ที่หน้าลงเวลาพักใช้ — realtime ส่งมาเฉพาะ key เหล่านี้ (ดู k36SettingsSub ใน global.js)
// ต้องตรงกับ handler ด้านล่าง + _renderMyTodayNow (เวรของวันที่ดู/เมื่อวาน/พรุ่งนี้ ของแผนกตัวเอง)
window._dashSettingsKeys = function() {
  const fmt = x => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  const add = (iso, n) => { const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + n); return fmt(d); };
  const isDate = x => /^\d{4}-\d{2}-\d{2}$/.test(x || '');
  const today = window.k36WorkDate();
  const dEl = document.getElementById('wDate');
  const base = [ today, dEl && dEl.value, window._myTodayDate ].filter(isDate);
  const dates = [ ...new Set(base.flatMap((d => [ add(d, -1), d, add(d, 1) ]))) ];
  if (!window.SHIFT_DEFS) window.loadShiftDefs();
  const shifts = (window.SHIFT_DEFS || []).map((s => s.id));
  const me = window.currentUser || {};
  const depts = window.k36DutyDepts(me);
  const keys = [ 'head_contacts', 'roster_special_mytoday', 'break_min_remain', 'break_gap_min', 'daily_limit', 'custom_time_slots', 'quota_depts' ];
  dates.forEach((d => keys.push(`break_move_notice_${d}`)));   // หัวหน้าย้ายเวลาพักให้ → เด้งบอกเจ้าตัวกลางจอ
  shifts.forEach((s => { const suf = window.shiftSuffix(s); keys.push(`open_time_${suf}`, `close_time_${suf}`, `quota_total_${suf}`); }));
  depts.forEach((dp => shifts.forEach((s => {
    keys.push(`duty_important_permanent_lock_${dp}_${s}`, `duty_important_tasks_list_${dp}_${s}`, `duty_important_task_cfg_${dp}_${s}`);
    dates.forEach((d => keys.push(`duty_roster_${dp}_${d}_${s}`, `duty_rooms_${dp}_${d}_${s}`, `duty_support_${dp}_${d}_${s}`, `duty_important_assign_${dp}_${d}_${s}`)));
  }))));
  if (window.deptMode(window.normDept(me.department)) === 'od') dates.forEach((d => shifts.forEach((s => keys.push(`duty_od_rooms_${d}_${s}`)))));
  return keys;
};

window.subscribeDashboardChanges = function() {
  setTimeout((() => { if (typeof window.checkBreakMoveNotice === 'function') window.checkBreakMoveNotice(); }), 1200);   // เปิดหน้ามาก็เช็กครั้งหนึ่ง เผื่อถูกย้ายตอนไม่ได้เปิดแอป
  if (dashboardSubscription) {
    try {
      appDB.removeChannel(dashboardSubscription);
    } catch (e) {}
    dashboardSubscription = null;
  }
  window.k36SettingsSub('dash', window._dashSettingsKeys, (payload => {
    const key = payload.new && payload.new.key || payload.old && payload.old.key || '';
    if (!key) return;
    if (key.startsWith('break_move_notice_')) { window.checkBreakMoveNotice(payload.new && payload.new.value); return; }
    if (key === 'head_contacts' || key.startsWith('open_time_') || key.startsWith('close_time_')) {
      if (typeof SETTINGS !== 'undefined' && key !== 'head_contacts') SETTINGS[key] = payload.new ? payload.new.value : undefined;
      if (key === 'head_contacts') window._headContactsAt = 0;
      window._myTodayRefresh();
    }
    if (key.startsWith('quota_') || key.startsWith('mincover_')) {
      if (typeof SETTINGS !== 'undefined') SETTINGS[key] = payload.new ? payload.new.value : undefined;
      if (typeof window.refreshTimeSlots === 'function') window.refreshTimeSlots();
    } else if (key.startsWith('duty_important_') || key === 'roster_special_mytoday') {
      if (key === 'roster_special_mytoday' || window.k36DutyDepts(window.currentUser).some((dp => key.includes(`_${dp}_`)))) window._myTodayRefresh();
    } else if (key.startsWith('duty_roster_') || key.startsWith('duty_od_rooms_') || key.startsWith('duty_rooms_') || key.startsWith('duty_support_')) {
      if (typeof _rosterCache !== 'undefined') delete _rosterCache[key];
      const myDep = window.normDept(window.currentUser && window.currentUser.department);
      const relevant = window.k36DutyDepts(window.currentUser).some((dp => key.startsWith(`duty_roster_${dp}_`) || key.startsWith(`duty_rooms_${dp}_`) || key.startsWith(`duty_support_${dp}_`))) || window.deptMode(myDep) === 'od' && key.startsWith('duty_od_rooms_');
      if (!relevant) return;
      window._myTodayRefresh();
      if (typeof window.refreshTimeSlots === 'function') window.refreshTimeSlots();
    } else if (key === 'break_min_remain') {
      window.loadBreakMinRemainCfg && window.loadBreakMinRemainCfg(true).then((() => {
        window.loadBreakWebGroups(true);
        if (typeof window.refreshTimeSlots === 'function') window.refreshTimeSlots();
      }));
    } else if (key === 'break_gap_min') {
      if (typeof SETTINGS !== 'undefined') SETTINGS.break_gap_min = payload.new && payload.new.value || '0';
      // ตรวจรอบที่เลือกค้างไว้ใหม่ตามระยะห่างใหม่
      try {
        const gap = typeof window.getBreakGapMin === 'function' ? window.getBreakGapMin() : 0;
        const kept = [];
        (window._pickedSlots || []).forEach((t => { if (![ ...kept, ...window._myBookedSlots || [] ].some((x => window.isSlotTooClose(x, t, gap)))) kept.push(t); }));
        window._pickedSlots = kept;
        if (typeof window.renderSlotChips === 'function') window.renderSlotChips();
      } catch (e) {}
    } else if (key === 'daily_limit') {
      if (typeof SETTINGS !== 'undefined') SETTINGS.daily_limit = parseInt(payload.new && payload.new.value || 2);
      const ld = document.getElementById('limitDisplay');
      if (ld) ld.innerText = SETTINGS.daily_limit;
      if (typeof window._myTodayRefresh === 'function') window._myTodayRefresh();
    } else if (key === 'custom_time_slots') {
      if (typeof SETTINGS !== 'undefined') SETTINGS[key] = payload.new ? payload.new.value : undefined;
      if (typeof window.applyCustomTimeSlots === 'function') window.applyCustomTimeSlots();
      if (typeof window.refreshTimeSlots === 'function') window.refreshTimeSlots();
      if (window._lastSummaryData && typeof updateTableSummary === 'function') updateTableSummary(window._lastSummaryData);
    }
  }), { page: true });
  dashboardSubscription = appDB.channel('dashboard-schedules').on('postgres_changes', {
    event: '*',
    schema: 'public',
    table: 'schedules'
  }, (payload => {
    const _mine = window._rtIsMine(payload.new && payload.new.staff_name != null ? payload.new : payload.old);
    if (_mine) {
      if (document.hidden) window._qrbStale = true; else {
        clearTimeout(window._qrbRtTimer);
        window._qrbRtTimer = setTimeout((() => {
          if (typeof initQuickRebook === 'function') initQuickRebook();
        }), 600);
      }
    }
    const mainContent = document.getElementById('mainContentArea');
    if (!mainContent || mainContent.classList.contains('hidden')) {
      const k = (payload.new && payload.new.work_date || payload.old && payload.old.work_date) && `${payload.new?.work_date || payload.old?.work_date}|${payload.new?.shift_name || payload.old?.shift_name}`;
      if (k && _slotCache[k]) delete _slotCache[k];
    }
    if (mainContent && !mainContent.classList.contains('hidden')) {
      const dateEl = document.getElementById('wDate');
      const dateVal = dateEl ? dateEl.value : '';
      if (payload.eventType !== 'DELETE' && payload.new.work_date !== dateVal) return;
      const _rtDate = payload.new?.work_date || payload.old?.work_date;
      const _rtShift = payload.new?.shift_name || payload.old?.shift_name;
      window._dashPatchSlotCache(payload, _rtDate, _rtShift);
      if (payload.eventType === 'INSERT') {
        const isExist = globalScheduleData.some((item => String(item.id) === String(payload.new.id)));
        if (!isExist) globalScheduleData.push(payload.new);
      } else if (payload.eventType === 'DELETE') {
        globalScheduleData = globalScheduleData.filter((item => String(item.id) !== String(payload.old.id)));
      } else if (payload.eventType === 'UPDATE') {
        const idx = globalScheduleData.findIndex((item => String(item.id) === String(payload.new.id)));
        if (idx > -1) globalScheduleData[idx] = payload.new;
      }
      // เรียง + กรองกะ แบบเดียวกับ fetchData (เดิมเรียงแค่เวลา และคนกะอิสระเห็นแถวกะอื่นโผล่มา)
      globalScheduleData.sort(typeof window.k36SchedSort === 'function' ? window.k36SchedSort : ((a, b) => String(a.time_slot || '').localeCompare(String(b.time_slot || ''))));
      let dataToRender = globalScheduleData;
      const tableTeam = document.getElementById('tableTeamFilter') ? document.getElementById('tableTeamFilter').value : 'all';
      if (tableTeam !== 'all') dataToRender = dataToRender.filter((item => item.team === tableTeam));
      const _allow = typeof window.k36SchedShiftAllow === 'function' ? window.k36SchedShiftAllow() : null;
      if (_allow) dataToRender = dataToRender.filter((item => _allow.includes(item.shift_name)));
      const deptFilterForSummary = document.getElementById('summaryDeptFilter') ? document.getElementById('summaryDeptFilter').value : 'all';
      let dataForSummary = dataToRender;
      if (deptFilterForSummary !== 'all') {
        dataForSummary = dataToRender.filter((i => window.normDept(i.department) === deptFilterForSummary));
      }
      clearTimeout(window.realtimeRenderTimer);
      window.realtimeRenderTimer = setTimeout((() => {
        if (typeof updateTableSummary === 'function') updateTableSummary(dataForSummary);
        if (typeof renderTableRows === 'function') renderTableRows(dataToRender);
        if (typeof refreshTimeSlots === 'function') refreshTimeSlots();
      }), 200);
    }
    if (_mine) window._myTodayRefresh();
  })).on('postgres_changes', {
    event: '*',
    schema: 'public',
    table: 'scheduled_tasks'
  }, (payload => {
    const row = payload.new && payload.new.payload !== undefined ? payload.new : null;
    if (row) {
      let pl = row.payload;
      if (typeof pl === 'string') {
        try {
          pl = JSON.parse(pl);
        } catch (e) {
          pl = null;
        }
      }
      const me = window.currentUser;
      if (pl && me && pl.user_id != null && String(pl.user_id) !== String(me.id)) return;
    }
    clearTimeout(window._myTaskRtTimer);
    window._myTaskRtTimer = setTimeout((() => window._myTodayRefresh()), 1500);
  })).on('postgres_changes', {
    event: '*',
    schema: 'public',
    table: 'leave_requests'
  }, (payload => {
    const uid = String(payload.new && payload.new.user_id || payload.old && payload.old.user_id || '');
    if (!uid || window.currentUser && uid === String(window.currentUser.id)) window._myTodayRefresh();
  })).subscribe((status => {
    if (status === 'SUBSCRIBED') {
      if (window._dashRtDropped) {
        window._dashRtDropped = false;
        window._dashResync(true);
      }
    } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
      window._dashRtDropped = true;
    }
  }));
  if (typeof window.registerPageSubscription === 'function') window.registerPageSubscription(dashboardSubscription);
};



window.openLogsPage = async function() {
  window._openingLogsPage = true;
  setTimeout((() => {
    window._openingLogsPage = false;
  }), 8e3);
  if (!document.getElementById('logsPage')) {
    if (typeof showPage === 'function') await showPage('dashboard');
    if (typeof initDashboard === 'function') initDashboard();
  }
  const mainContent = document.getElementById('mainContentArea');
  if (mainContent) mainContent.classList.add('hidden');
  const adminPanel = document.getElementById('adminPanel');
  if (adminPanel) {
    adminPanel.classList.add('hidden');
    adminPanel.classList.remove('flex');
  }
  const _btp = document.getElementById('breakTablePage');
  if (_btp) {
    _btp.classList.add('hidden');
    _btp.classList.remove('flex');
  }
  const logsPage = document.getElementById('logsPage');
  if (logsPage) {
    logsPage.classList.remove('hidden');
    logsPage.classList.add('flex');
    const logDateEl = document.getElementById('logDate');
    if (logDateEl && !logDateEl.value) {
      const t = new Date;
      logDateEl.value = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
    }
    if (typeof fetchLogs === 'function') fetchLogs();
  }
  requestAnimationFrame((() => requestAnimationFrame((() => {
    window._openingLogsPage = false;
  }))));
};

window.backToDashboard = function() {
  const btp = document.getElementById('breakTablePage');
  if (btp) {
    btp.classList.add('hidden');
    btp.classList.remove('flex');
  }
  const logsPage = document.getElementById('logsPage');
  if (logsPage) {
    logsPage.classList.add('hidden');
    logsPage.classList.remove('flex');
  }
  const adminPanel = document.getElementById('adminPanel');
  if (adminPanel) {
    adminPanel.classList.add('hidden');
    adminPanel.classList.remove('flex');
  }
  const mainContent = document.getElementById('mainContentArea');
  if (mainContent) {
    mainContent.classList.remove('hidden');
  }
  if (typeof initDashboard === 'function') initDashboard();
};

window.tempMissingStaffData = {};

window.renderMissingList = function() {
  const shiftFilter = document.getElementById('missingShiftFilter').value;
  const deptFilter = document.getElementById('missingDeptFilter').value;
  const container = document.getElementById('missingListContainer');
  if (!container) return;
  let html = '';
  let totalCount = 0;
  const renderList = (shiftName, listKey, colorClass) => {
    let list = window.tempMissingStaffData[listKey] || [];
    if (deptFilter !== 'all') {
      list = list.filter((s => s.dept === deptFilter));
    }
    if (list.length === 0) return '';
    totalCount += list.length;
    const badgeBg = {
      'text-orange-500': 'rgba(249,115,22,.14)',
      'text-blue-500': 'rgba(59,130,246,.14)',
      'text-purple-500': 'rgba(168,85,247,.14)'
    }[colorClass] || 'rgba(100,116,139,.14)';
    let htmlChunk = `\n            <div class="bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700 p-3 shadow-sm mb-3">\n                <div class="flex justify-between items-center mb-2 border-b border-slate-200 dark:border-slate-700 pb-2">\n                    <span class="font-black ${colorClass} flex items-center gap-1">${shiftName}</span>\n                    <span class="text-[10px] font-bold px-2 py-0.5 rounded shadow-inner border border-current opacity-80" style="background:${badgeBg}">${list.length} คน</span>\n                </div>\n                <div class="flex flex-wrap gap-2">\n        `;
    list.forEach((staff => {
      const deptColor = window.deptMode(staff.dept) === 'od' ? 'text-pink-600 bg-pink-100 dark:bg-pink-900/30 border-pink-200' : 'text-blue-600 bg-blue-100 dark:bg-blue-900/30 border-blue-200';
      const missingBadgeHtml = `<span class="text-[9px] font-black text-red-500 bg-red-100 dark:bg-red-900/30 border border-red-200 dark:border-red-800 px-1 rounded shadow-sm">ขาด ${staff.missingAmount}</span>`;
      htmlChunk += `<div class="text-xs font-bold text-slate-700 dark:text-gray-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 px-2 py-1.5 rounded-lg flex items-center gap-1.5 shadow-sm transition hover:scale-105 cursor-default hover:border-indigo-400">\n                ${window.escapeHtml(staff.name)}\n                ${missingBadgeHtml}\n                <span class="text-[9px] font-black ${deptColor} border px-1 rounded shadow-sm">${window.escapeHtml(staff.dept)}</span>\n            </div>`;
    }));
    htmlChunk += `</div></div>`;
    return htmlChunk;
  };
  window.getShiftIds().forEach((sid => { if (shiftFilter === 'all' || shiftFilter === sid) html += renderList(sid, window.shiftLabel(sid), window.shiftTextClass(sid)); }));
  if (html === '') {
    html = '<div class="text-center py-10 text-gray-500 text-sm font-bold bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-dashed border-gray-300 dark:border-slate-600 mt-2">ไม่พบรายชื่อในเงื่อนไขที่เลือก</div>';
  }
  container.innerHTML = html;
  const countEl = document.getElementById('missingTotalCount');
  if (countEl) countEl.innerText = totalCount;
};

window.checkMissingLunch = async function() {
  const dateVal = document.getElementById('wDate').value;
  if (!dateVal) return Swal.fire('เตือน', 'กรุณาเลือกวันที่ต้องการตรวจสอบก่อนครับ', 'warning');
  Swal.fire({
    title: 'กำลังสแกนยอดการลงเวลา...',
    allowOutsideClick: false,
    didOpen: () => Swal.showLoading()
  });
  try {
    if (typeof GLOBAL_USER_LIST === 'undefined' || !GLOBAL_USER_LIST || GLOBAL_USER_LIST.length === 0) {
      if (typeof fetchUsers === 'function') await fetchUsers(true);
    }
    const {data: schedules} = await appDB.from('schedules').select('staff_name').eq('work_date', dateVal);
    const bookingCounts = {};
    if (schedules) {
      schedules.forEach((s => {
        bookingCounts[s.staff_name] = (bookingCounts[s.staff_name] || 0) + 1;
      }));
    }
    const {data: leaves} = await appDB.from('leave_requests').select('user_name').eq('leave_date', dateVal);
    const onLeaveNames = (leaves || []).map((l => l.user_name));
    window.tempMissingStaffData = {};
    window.getShiftIds().forEach((sid => { window.tempMissingStaffData[sid] = []; }));
    let missingCount = 0;
    const dailyQuota = typeof SETTINGS !== 'undefined' && SETTINGS.daily_limit ? parseInt(SETTINGS.daily_limit) : 2;
    const rsm = typeof window.k36RosterShiftMap === 'function' ? await window.k36RosterShiftMap(dateVal) : {};
    GLOBAL_USER_LIST.forEach((u => {
      const effShift = typeof window.k36EffShift === 'function' ? window.k36EffShift(u, rsm) : u.allowed_shift;
      if (window.deptIsTrainer(u.department) || window.normDept(u.department) === 'NEW') return;
      if (!window.isShiftId(effShift)) return;
      if (onLeaveNames.includes(u.username)) return;
      const userBookedTimes = bookingCounts[u.username] || 0;
      if (userBookedTimes < dailyQuota) {
        const missingAmt = dailyQuota - userBookedTimes;
        window.tempMissingStaffData[effShift].push({
          name: u.username,
          dept: window.normDept(u.department),
          missingAmount: missingAmt
        });
        missingCount++;
      }
    }));
    if (missingCount === 0) {
      return Swal.fire({
        icon: 'success',
        title: 'ครบทุกคน!',
        text: 'พนักงานในกะทุกคนลงเวลาครบตามโควตา หรือลาหยุดเรียบร้อยแล้วครับ 🎉',
        confirmButtonColor: '#3b82f6'
      });
    }
    const currentShiftEl = document.querySelector('input[name="shift"]:checked');
    const defaultShift = currentShiftEl ? currentShiftEl.value : 'all';
    Swal.fire({
      title: `<div class="text-lg font-black text-slate-800 dark:text-white flex items-center gap-2 border-b border-slate-200 dark:border-slate-700 pb-3"><span class="material-icons text-indigo-500 text-3xl">person_search</span> รายชื่อคนที่ยังไม่ลงเวลา (หรือลงไม่ครบ)</div>`,
      html: `\n                <div class="text-xs text-gray-500 dark:text-gray-400 text-left mb-3">ระบบคัดกรองพนักงานที่ยังลงเวลา <span class="text-red-500 font-bold underline">ไม่ครบ ${dailyQuota} ครั้ง</span> (รวมที่แสดง: <span id="missingTotalCount" class="text-indigo-500 font-bold">${missingCount}</span> คน)</div>\n                <div class="flex gap-2 mb-3 border-b border-gray-100 dark:border-slate-700 pb-3">\n                    <select id="missingShiftFilter" onchange="renderMissingList()" class="flex-1 bg-slate-50 dark:bg-slate-900 border border-gray-300 dark:border-slate-600 text-slate-800 dark:text-white rounded-xl p-2.5 text-xs font-bold outline-none cursor-pointer shadow-inner focus:border-indigo-500 transition">\n                        <option value="all">🌐 ทุกกะ</option>\n                        ${window.getShifts().map((sd => `<option value="${sd.id}" ${defaultShift === sd.id ? 'selected' : ''}>${sd.label}</option>`)).join('')}\n                    </select>\n                    <select id="missingDeptFilter" onchange="renderMissingList()" class="flex-1 bg-slate-50 dark:bg-slate-900 border border-gray-300 dark:border-slate-600 text-slate-800 dark:text-white rounded-xl p-2.5 text-xs font-bold outline-none cursor-pointer shadow-inner focus:border-indigo-500 transition">\n                        <option value="all">🏢 ทุกแผนก</option>\n                        ${window.getDepts().map((d => `<option value="${d.id}">เฉพาะ ${d.label}</option>`)).join('')}\n                    </select>\n                </div>\n                <div id="missingListContainer" class="text-left max-h-[45vh] overflow-y-auto custom-scrollbar pr-2 pb-2"></div>\n            `,
      showCloseButton: true,
      showConfirmButton: false,
      width: '600px',
      customClass: {
        popup: 'dark:bg-slate-900 dark:text-white rounded-[2rem] border border-slate-700 shadow-2xl'
      },
      didOpen: () => {
        window.renderMissingList();
      }
    });
  } catch (e) {
    console.error("Missing Lunch Error:", e);
    Swal.fire('ข้อผิดพลาด', 'ดึงข้อมูลไม่สำเร็จ: ' + e.message, 'error');
  }
};

window._manualRefreshBusy = false;

window.manualRefreshDashboard = async function() {
  if (window._manualRefreshBusy) return;
  window._manualRefreshBusy = true;
  const icon = document.getElementById('manualRefreshIcon');
  const btn = document.getElementById('btnManualRefreshDashboard');
  if (icon) icon.classList.add('animate-spin');
  if (btn) btn.style.pointerEvents = 'none';
  try {
    if (typeof refreshTimeSlots === 'function') await refreshTimeSlots();
    if (typeof fetchData === 'function') await fetchData();
    if (typeof Swal !== 'undefined') {
      Swal.fire({
        toast: true,
        position: 'top-end',
        icon: 'success',
        title: 'อัปเดตข้อมูลล่าสุดแล้ว',
        showConfirmButton: false,
        timer: 1400
      });
    }
  } catch (e) {
    console.error('manualRefreshDashboard error:', e);
  } finally {
    if (icon) icon.classList.remove('animate-spin');
    if (btn) btn.style.pointerEvents = '';
    window._manualRefreshBusy = false;
  }
};

const _MT_TH_DAYS = [ 'อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์' ];

const _MT_TH_MON = [ 'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.' ];

const _mtFmt = iso => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  if (!m) return iso || '-';
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  return `${_MT_TH_DAYS[d.getDay()]} ${d.getDate()} ${_MT_TH_MON[d.getMonth()]} ${d.getFullYear() + 543}`;
};

const _mtEsc = v => window.escapeHtml ? window.escapeHtml(v) : String(v ?? '');

const _mtMin = hhmm => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(hhmm || ''));
  return m ? +m[1] * 60 + +m[2] : null;
};

function _mtShiftHours(shift) {
  const suf = String(shift || '').replace('กะ', '');
  const def = {
    'เช้า': [ '08:00', '20:00' ],
    'กลาง': [ '11:00', '23:00' ],
    'ดึก': [ '20:00', '08:00' ]
  }[suf] || [ null, null ];
  const S = typeof SETTINGS !== 'undefined' && SETTINGS ? SETTINGS : {};
  // ใช้เวลาจากนิยามกะ (ตั้งค่ากะ) ก่อน ให้ตรงกับปุ่มกะ/การลงเวลา · ไม่มีค่อยใช้ open_time_/close_time_ แบบเดิม
  const sd = typeof window.getShiftById === 'function' ? window.getShiftById(shift) : null;
  return {
    open: sd && sd.open || S[`open_time_${suf}`] || def[0],
    close: sd && sd.close || S[`close_time_${suf}`] || def[1]
  };
}

function _mtShiftStatus(shift) {
  const {open: open, close: close} = _mtShiftHours(shift);
  const o = _mtMin(open), c = _mtMin(close);
  if (o === null || c === null) return {
    label: '-',
    color: '#64748b',
    bg: 'rgba(100,116,139,.15)'
  };
  const now = typeof window.serverNow === 'function' ? window.serverNow() : new Date;
  const n = now.getHours() * 60 + now.getMinutes();
  const inShift = o <= c ? n >= o && n < c : n >= o || n < c;
  if (inShift) return {
    label: 'อยู่ในกะ',
    color: '#34d399',
    bg: 'rgba(52,211,153,.15)'
  };
  if (o <= c ? n < o : n >= c && n < o) return {
    label: 'ก่อนเข้ากะ',
    color: '#fbbf24',
    bg: 'rgba(251,191,36,.15)'
  };
  return {
    label: 'นอกกะ',
    color: '#94a3b8',
    bg: 'rgba(148,163,184,.15)'
  };
}

const _mtShiftBadge = shift => { const d = window.getShiftById(shift); return d ? [ d.short.slice(0, 1).toUpperCase() === d.short.slice(0, 1) && /[A-Za-z]/.test(d.short) ? d.short.slice(0, 1).toUpperCase() : (d.night ? 'N' : d.id === 'กะกลาง' ? 'M' : 'D'), d.color, '' ] : [ '-', '#94a3b8', '' ]; };

window._myTodayTimer = null;

window._myTodayRefresh = function(mode) {
  if (!document.getElementById('myTodayPanel')) return;
  if (mode === 'clock') {
    window._myTodayUseCache = true;
  } else {
    window._myTodayData = null;
    window._myTodayUseCache = false;
  }
  if (document.hidden) {
    window._myTodayStale = true;
    return;
  }
  clearTimeout(window._myTodayTimer);
  window._myTodayTimer = setTimeout((() => {
    if (typeof window.renderMyToday === 'function') window.renderMyToday();
  }), 150);
};

if (!window._myTodayClock) window._myTodayClock = setInterval((() => {
  if (document.getElementById('myTodayPanel')) window._myTodayRefresh('clock');
}), 6e4);

if (!window._myTodayVisBound) {
  window._myTodayVisBound = true;
  document.addEventListener('visibilitychange', (() => {
    if (document.hidden) return;
    if (window._myTodayStale) {
      window._myTodayStale = false;
      window._myTodayRefresh(window._myTodayUseCache ? 'clock' : undefined);
    }
    if (window._qrbStale) {
      window._qrbStale = false;
      if (typeof initQuickRebook === 'function') initQuickRebook();
    }
  }));
}

window._rtIsMine = function(row) {
  const me = window.currentUser;
  if (!me || !row) return false;
  if (row.staff_name != null) return String(row.staff_name).toLowerCase() === String(me.username || '').toLowerCase();
  if (row.id != null && window._myBookingIds) return window._myBookingIds.has(String(row.id));
  return true;
};

window.myTodaySetDate = function(v) {
  window._myTodayDate = v || window.k36WorkDate();
  if (window.k36SettingsSubRefresh) window.k36SettingsSubRefresh('dash');
  if (typeof window.renderMyToday === 'function') window.renderMyToday();
};

window.myTodayShift = function(n) {
  const cur = window._myTodayDate || (document.getElementById('myTodayDate') || {}).value || window.k36WorkDate();
  const d = new Date(cur + 'T00:00:00');
  d.setDate(d.getDate() + n);
  window.myTodaySetDate(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
};

window._myTodayBusy = false;

window._myTodayPending = false;

window.renderMyToday = async function() {
  if (window._myTodayBusy) {
    window._myTodayPending = true;
    return;
  }
  window._myTodayBusy = true;
  try {
    await window._renderMyTodayNow();
  } finally {
    window._myTodayBusy = false;
    if (window._myTodayPending) {
      window._myTodayPending = false;
      setTimeout((() => window.renderMyToday()), 50);
    }
  }
};

window._renderMyTodayNow = async function() {
  const box = document.getElementById('myTodayPanel');
  if (!box || !window.currentUser) return;
  const me = window.currentUser;
  const dateEl = document.getElementById('wDate');
  const todayIso = window.k36WorkDate();
  const dateVal = window._myTodayDate || dateEl && dateEl.value || todayIso;
  const isToday = dateVal === todayIso;
  const myDep = window.normDept(me.department);
  const myShift = window.isShiftId(me.allowed_shift) ? me.allowed_shift : document.querySelector('input[name="shift"]:checked')?.value || '';
  const _yd = new Date(dateVal + 'T00:00:00');
  _yd.setDate(_yd.getDate() - 1);
  const ydate = `${_yd.getFullYear()}-${String(_yd.getMonth() + 1).padStart(2, '0')}-${String(_yd.getDate()).padStart(2, '0')}`;
  const shiftsToLoad = window.getShiftIds();
  const dutyDepts = window.k36DutyDepts(me);
  const rosterKeys = dutyDepts.flatMap((dp => [ ...shiftsToLoad.map((s => `duty_roster_${dp}_${dateVal}_${s}`)), ...shiftsToLoad.map((s => `duty_roster_${dp}_${ydate}_${s}`)) ]));
  // ห้อง Discord: คีย์ใหม่ต่อแผนก (หน้าจัดหน้าที่ใหม่) + คีย์เก่าของ OD (หน้าเก่า)
  const roomKeys = dutyDepts.flatMap((dp => shiftsToLoad.map((s => `duty_rooms_${dp}_${dateVal}_${s}`)))).concat(window.deptMode(myDep) === 'od' ? window.getShiftIds().map((s => `duty_od_rooms_${dateVal}_${s}`)) : []);
  // หน้าที่ประจำ/พิเศษ (ชุดเดียวกับหน้าจัดหน้าที่): มอบหมายของวันนี้ + รายชื่อที่ล็อกประจำ
  // ซัพพอร์ตข้ามเว็บ (หน้าจัดหน้าที่): ใครไปช่วยเว็บไหนช่วงไหน
  const supKeys = dutyDepts.flatMap((dp => shiftsToLoad.map((s => `duty_support_${dp}_${dateVal}_${s}`))));
  const impKeys = dutyDepts.flatMap((dp => shiftsToLoad.flatMap((s => [ `duty_important_assign_${dp}_${dateVal}_${s}`, `duty_important_permanent_lock_${dp}_${s}` ])))).concat([ 'roster_special_mytoday' ]);
  let rosterRows = [], myBreaks = [], myLeaves = [], mySwaps = [];
  try {
    const _swEnd = new Date(dateVal + 'T00:00:00');
    _swEnd.setDate(_swEnd.getDate() + 60);
    const _ck = [ dateVal, myDep, myShift, me.id ].join('|');
    const _c = window._myTodayData;
    const _useCache = window._myTodayUseCache && _c && _c.k === _ck && Date.now() - _c.t < 5 * 60 * 1e3;
    window._myTodayUseCache = false;
    const [r1, r2, r3, r4] = _useCache ? _c.res : await Promise.all([ appDB.from('settings').select('key, value').in('key', [ ...rosterKeys, ...roomKeys, ...impKeys, ...supKeys ]), appDB.from('schedules').select('id, shift_name, time_slot, team').eq('work_date', dateVal).eq('staff_name', me.username), appDB.from('leave_requests').select('leave_date, reason').eq('user_id', me.id).gte('leave_date', dateVal.slice(0, 8) + '01').lt('leave_date', (() => {
      const d = new Date(+dateVal.slice(0, 4), +dateVal.slice(5, 7) + 1, 1);
      return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-01';
    })()).order('leave_date', {
      ascending: true
    }).limit(80), appDB.from('scheduled_tasks').select('payload, scheduled_for, status').eq('task_type', 'individual_shift_update').gte('scheduled_for', dateVal + 'T00:00:00+07:00').lte('scheduled_for', _swEnd.toISOString().slice(0, 10) + 'T23:59:59+07:00').order('scheduled_for', {
      ascending: true
    }) ]);
    if (!_useCache && !r1.error && !r2.error && !r3.error && !r4.error) window._myTodayData = {
      k: _ck,
      t: Date.now(),
      res: [ r1, r2, r3, r4 ]
    };
    rosterRows = r1.data || [];
    myBreaks = r2.data || [];
    if (!r2.error) window._myDayBookCount = { date: dateVal, n: myBreaks.length };
    if (isToday || !window._myBookingIds) window._myBookingIds = new Set(myBreaks.map((b => String(b.id))));
    myLeaves = r3.data || [];
    mySwaps = (r4.data || []).map((t => {
      let pl = t.payload;
      if (typeof pl === 'string') {
        try {
          pl = JSON.parse(pl);
        } catch (e) {
          pl = {};
        }
      }
      return {
        ...t,
        pl: pl || {}
      };
    })).filter((t => t.pl && String(t.pl.user_id) === String(me.id) && t.status !== 'cancelled'));
  } catch (e) {
    console.warn('renderMyToday:', e);
  }
  const jobs = [], jobsY = [];
  const roomMaps = {};
  rosterRows.filter((r => r.key.startsWith('duty_od_rooms_') || r.key.startsWith('duty_rooms_'))).forEach((r => {
    try {
      const sh = r.key.split('_').pop();
      roomMaps[sh] = Object.assign(roomMaps[sh] || {}, JSON.parse(r.value || '{}'));
    } catch (e) {}
  }));
  rosterRows.filter((r => r.key.startsWith('duty_roster_'))).forEach((row => {
    let roster = {};
    try {
      roster = JSON.parse(row.value || '{}');
    } catch (e) {}
    const parts = row.key.split('_');
    const dateOfKey = parts[3], shiftOfKey = parts[4] || parts.pop();
    const target = dateOfKey === dateVal ? jobs : dateOfKey === ydate ? jobsY : null;
    if (!target) return;
    const roomOf = t => (dateOfKey === dateVal ? (roomMaps[shiftOfKey] || {})[t] : '') || '';
    for (const team in roster) (roster[team] || []).forEach((u => {
      // ตรงกับช่องลงเวลา: เทียบ id ก่อน (เปลี่ยนชื่อแล้วยังเจอ) แล้วค่อยเทียบชื่อ
      if (!u || !(u.id != null && String(u.id) === String(me.id) || String(u.username || '').toLowerCase() === String(me.username).toLowerCase())) return;
      target.push({
        team: team,
        role: 'หลัก',
        shift: shiftOfKey,
        room: roomOf(team)
      });
      if (u.secondary_team) target.push({
        team: u.secondary_team,
        role: 'รอง',
        shift: shiftOfKey,
        room: roomOf(u.secondary_team)
      });
    }));
  }));
  window.k36ApplyDutyShift(jobs, dateVal, jobsY, ydate);
  // ---- หน้าที่พิเศษของฉันวันนี้
  const impOn = !rosterRows.some((r => r.key === 'roster_special_mytoday' && String(r.value) === '0'));
  const impMine = [];
  if (impOn) {
    const lockMap = {};
    rosterRows.filter((r => r.key.startsWith('duty_important_permanent_lock_'))).forEach((r => { try { lockMap[r.key] = JSON.parse(r.value || '{}') || {}; } catch (e) {} }));
    const meLow = String(me.username || '').trim().toLowerCase();
    const arr = x => (Array.isArray(x) ? x : x ? [ x ] : []).map((v => String(v).trim())).filter(Boolean);
    rosterRows.filter((r => r.key.startsWith('duty_important_assign_'))).forEach((r => {
      let obj; try { obj = JSON.parse(r.value || '{}'); } catch (e) { return; }
      if (!obj || typeof obj !== 'object') return;
      const parts = r.key.split('_');                      // duty_important_assign_<dept>_<date>_<shift>
      const shiftOfKey = parts.slice(5).join('_'), deptOfKey = parts[3];
      const lk = lockMap[`duty_important_permanent_lock_${deptOfKey}_${shiftOfKey}`] || {};
      Object.keys(obj).forEach((task => {
        const v = obj[task];
        const main = typeof v === 'string' || Array.isArray(v) ? arr(v) : arr(v && v.main), sup = v && typeof v === 'object' && !Array.isArray(v) ? arr(v.support) : [];
        const L = lk[task] || {};
        main.forEach((n => { if (n.toLowerCase() === meLow) impMine.push({ task, role: 'หลัก', shift: shiftOfKey, locked: arr(L.main).includes(n) }); }));
        sup.forEach((n => { if (n.toLowerCase() === meLow) impMine.push({ task, role: 'ซัพ', shift: shiftOfKey, locked: arr(L.support).includes(n) }); }));
      }));
    }));
  }
  const dailyLimit = parseInt(typeof SETTINGS !== 'undefined' && SETTINGS.daily_limit || 2);
  const remain = Math.max(0, dailyLimit - myBreaks.length);
  const sb = _mtShiftBadge(myShift);
  const sh = _mtShiftHours(myShift);
  const st = myShift ? _mtShiftStatus(myShift) : null;
  const card = (icon, iconColor, label, valueHtml, subHtml) => `\n        <div style="display:flex;align-items:flex-start;gap:14px;padding:14px 4px;border-bottom:1px solid rgba(148,163,184,.12)">\n            <div style="width:44px;height:44px;border-radius:12px;background:${iconColor}22;border:1px solid ${iconColor}55;display:flex;align-items:center;justify-content:center;flex-shrink:0"><span class="material-icons" style="font-size:22px;color:${iconColor}">${icon}</span></div>\n            <div style="min-width:0;flex:1">\n                <div style="font-size:11px;color:var(--k-tx3);margin-bottom:3px">${label}</div>\n                <div style="font-size:15px;font-weight:800;color:var(--k-tx);line-height:1.35">${valueHtml}</div>\n                ${subHtml ? `<div style="font-size:11.5px;color:var(--k-tx3);margin-top:4px">${subHtml}</div>` : ''}\n            </div>\n        </div>`;
  const swapToday = mySwaps.find((t => _mtTaskDateTH(t.scheduled_for) === dateVal && t.pl.target_shift && t.pl.target_shift !== 'คงเดิม'));
  const effShift = swapToday ? swapToday.pl.target_shift : myShift;
  const sbE = _mtShiftBadge(effShift), shE = _mtShiftHours(effShift), stE = effShift ? _mtShiftStatus(effShift) : null;
  const shiftVal = effShift ? `${_mtEsc(effShift)} <span style="font-size:11px;font-weight:700;color:${sbE[1]};background:${sbE[1]}22;padding:2px 7px;border-radius:6px;margin-left:4px">${shE.open}–${shE.close}</span>${swapToday ? ` <span style="font-size:11px;font-weight:800;color:light-dark(#aa4e03,#fb923c);background:rgba(251,146,60,.15);border:1px solid rgba(251,146,60,.45);padding:2px 8px;border-radius:999px;margin-left:4px">🔄 สลับกะ</span>` : ''}` : 'ไม่มีกะ';
  const shiftSub = (stE ? `<span style="color:${stE.color};font-weight:700">● ${stE.label}</span>` : '') + (swapToday ? ` <span style="color:var(--k-tx3)">· วันนี้สลับจาก <b style="color:var(--k-tx2)">${_mtEsc(swapToday.pl.from_shift || swapToday.pl.original_shift || myShift || '-')}</b> → <b style="color:var(--k-amber-tx)">${_mtEsc(swapToday.pl.target_shift)}</b>${swapToday.pl.display_desc ? ` (${_mtEsc(swapToday.pl.display_desc)})` : ''}</span>` : '');
  const mainJob = jobs.find((j => j.role === 'หลัก'));
  const roomOn = jobs.length && (window.deptMode(myDep) === 'od' || jobs.some((j => j.room)));
  const roomBadge = roomOn ? mainJob && mainJob.room ? `<span style="display:inline-flex;align-items:center;gap:5px;margin:2px 6px 2px 0;padding:3px 12px;border-radius:999px;font-size:13px;background:#22c55e;color:#052e16;font-weight:900"><span class="material-icons" style="font-size:14px">headset</span>เข้า ${_mtEsc(mainJob.room)}</span>` : `<span style="display:inline-flex;align-items:center;gap:5px;margin:2px 6px 2px 0;padding:3px 10px;border-radius:999px;font-size:11.5px;color:var(--k-tx3);background:rgba(148,163,184,.12)"><span class="material-icons" style="font-size:13px">headset_off</span>ยังไม่จัดห้อง</span>` : '';
  const _jobChip = (j, dim) => `<span style="display:inline-block;margin:2px 6px 2px 0;padding:${dim ? '1px 8px' : '3px 10px'};border-radius:8px;font-size:${dim ? '11.5px' : '13px'};${dim ? 'opacity:.7;' : ''}background:${j.role === 'หลัก' ? 'rgba(96,165,250,.18)' : 'rgba(251,191,36,.15)'};color:${j.role === 'หลัก' ? '#93c5fd' : 'var(--k-amber-tx)'};border:1px solid ${j.role === 'หลัก' ? 'rgba(96,165,250,.4)' : 'rgba(251,191,36,.4)'}">${_mtEsc(j.team)} <span style="font-size:10px;opacity:.8">(${j.role})</span></span>`;
  const jobsVal = jobs.length ? jobs.map((j => _jobChip(j, false))).join('') : 'ยังไม่มีงานที่ได้รับมอบหมาย';
  const roomLine = roomOn ? `<div style="margin-top:8px"><span style="display:inline-flex;align-items:center;gap:6px;padding:5px 12px;border-radius:999px;background:rgba(34,197,94,.10);border:1px dashed rgba(34,197,94,.45)"><span class="material-icons" style="font-size:15px;color:light-dark(#1a9447,#22c55e)">headset_mic</span><span style="font-size:11.5px;color:var(--k-tx3)">Discord</span>${mainJob && mainJob.room ? `<b style="color:var(--k-green-tx);font-size:13.5px">${_mtEsc(mainJob.room)}</b>` : `<span style="color:var(--k-tx3);font-size:12px">ยังไม่จัดห้อง</span>`}</span></div>` : '';
  const yLine = `<div style="display:flex;align-items:center;flex-wrap:wrap;gap:4px;margin-top:8px"><span style="font-size:11px;color:var(--k-mute);margin-right:4px"><span class="material-icons" style="font-size:12px;vertical-align:-2px">history</span> เมื่อวาน (${_mtFmt(ydate).replace(/^\S+\s/, '')}):</span>${jobsY.length ? jobsY.map((j => _jobChip(j, true))).join('') : '<span style="font-size:11px;color:var(--k-mute)">ไม่มีข้อมูล</span>'}</div>`;
  // 🤝 ช่วงที่ฉันไปช่วยเว็บอื่น / คนที่มาช่วยเว็บฉัน
  const _f = m => `${String(Math.floor((m % 1440) / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const mySup = [], toMe = [];
  rosterRows.filter((r => r.key.startsWith('duty_support_'))).forEach((r => {
    let d; try { d = JSON.parse(r.value || '{}'); } catch (e) { return; }
    Object.values(d || {}).forEach((info => {
      (info.slots || []).forEach((sl => {
        if (String(sl.id) === String(window.currentUser.id)) mySup.push({ target: info.target, start: sl.start, end: sl.end });
        else if (mainJob && info.target === mainJob.team) toMe.push({ name: sl.name, source: info.source, start: sl.start, end: sl.end });
      }));
    }));
  }));
  mySup.sort(((a, b) => a.start - b.start)); toMe.sort(((a, b) => a.start - b.start));
  const _supChip = (txt, strong) => `<span style="display:inline-flex;align-items:center;gap:5px;margin:2px 6px 2px 0;padding:3px 10px;border-radius:999px;font-size:12px;font-weight:${strong ? 900 : 700};background:rgba(56,189,248,.10);border:1px solid rgba(56,189,248,.4);color:light-dark(#0369a1,#7dd3fc)">${txt}</span>`;
  const _supLb = (txt) => `<span style="display:inline-flex;align-items:center;gap:4px;font-size:11px;font-weight:800;color:light-dark(#0369a1,#38bdf8);margin-right:6px;white-space:nowrap"><span class="material-icons" style="font-size:14px">handshake</span>${txt}</span>`;
  const supLine = (mySup.length || toMe.length) ? `<div style="margin-top:8px;display:flex;flex-direction:column;gap:4px">
      ${mySup.length ? `<div style="display:flex;flex-wrap:wrap;align-items:center">${_supLb('ไปช่วย')}${mySup.map((x => _supChip(`${window.escapeHtml(x.target)} <b>${_f(x.start)}–${_f(x.end)}</b>`, true))).join('')}</div>` : ''}
      ${toMe.length ? `<div style="display:flex;flex-wrap:wrap;align-items:center">${_supLb('มาช่วย ' + window.escapeHtml(mainJob ? mainJob.team : ''))}${toMe.map((x => _supChip(`${window.escapeHtml(x.name)} <b>${_f(x.start)}–${_f(x.end)}</b>`, false))).join('')}</div>` : ''}
    </div>` : '';
  const jobsSub = (jobs.length ? '' : 'หัวหน้ายังไม่ได้จัดเวรวันนี้ หรือคุณไม่อยู่ในตาราง') + roomLine + supLine + yLine;
  const _impChip = x => `<span style="display:inline-flex;align-items:center;gap:6px;margin:3px 8px 3px 0;padding:6px 12px 6px 10px;border-radius:10px;font-size:13.5px;font-weight:800;background:${x.role === 'หลัก' ? 'rgba(16,185,129,.14)' : 'rgba(56,189,248,.12)'};color:${x.role === 'หลัก' ? 'var(--k-green-tx)' : 'light-dark(#0369a1,#7dd3fc)'};border:1px solid ${x.role === 'หลัก' ? 'rgba(16,185,129,.45)' : 'rgba(56,189,248,.45)'}"><span class="material-icons" style="font-size:16px">${x.role === 'หลัก' ? 'star' : 'support_agent'}</span>${_mtEsc(x.task)}<span style="font-size:10px;font-weight:900;padding:1px 6px;border-radius:5px;background:rgba(255,255,255,.14)">${x.role}</span>${x.locked ? '<span title="หน้าที่ประจำ (ล็อกไว้ทุกวัน)" style="font-size:12px">🔒</span>' : ''}${x.shift && x.shift !== effShift ? `<span style="font-size:10px;color:var(--k-mute)">${_mtEsc(window.shiftShort ? window.shiftShort(x.shift) : x.shift)}</span>` : ''}</span>`;
  const impVal = impMine.length ? impMine.map(_impChip).join('') : '<span style="font-size:13.5px;color:var(--k-tx3);font-weight:700">วันนี้ไม่มีหน้าที่พิเศษ</span>';
  const impSub = impMine.length ? `${impMine.length} งาน${impMine.some((x => x.locked)) ? ' · 🔒 = หน้าที่ประจำ ทำทุกวัน' : ''}` : 'ถ้าหัวหน้ามอบหมายงานพิเศษ (เช่น โพสเทเลแกรม เช็คชื่อ) จะขึ้นที่นี่';
  const brVal = myBreaks.length ? myBreaks.map((b => `<span class="mt-break-pill" style="display:inline-flex;align-items:center;gap:7px;margin:2px 6px 2px 0;padding:4px 5px 4px 11px;border-radius:10px;font-size:13px;font-family:monospace;font-weight:700;background:linear-gradient(135deg,rgba(16,185,129,.18),rgba(52,211,153,.10));color:light-dark(#199564,#6ee7b7);border:1px solid rgba(52,211,153,.4);box-shadow:0 2px 8px -4px rgba(16,185,129,.5);transition:all .16s">${_mtEsc(b.time_slot)}<button type="button" class="mt-break-x" onclick="if(typeof delSch==='function') delSch(${b.id}, '${_mtEsc(b.shift_name)}')" title="ลบรอบนี้ แล้วลงใหม่ได้" style="border:none;background:rgba(148,163,184,.14);color:var(--k-tx3);width:21px;height:21px;border-radius:7px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;padding:0;transition:all .16s"><span class="material-icons" style="font-size:14px;line-height:1">close</span></button></span>`)).join('') : 'ยังไม่ได้เลือกเวลาพัก';
  const brSub = remain > 0 ? `ยังเลือกได้อีก <b style="color:var(--k-amber-tx)">${remain}</b> จาก ${dailyLimit} รอบ${isToday ? ` · <a href="javascript:void(0)" onclick="document.getElementById('btnSave')?.scrollIntoView({behavior:'smooth',block:'center'})" style="color:light-dark(#054ea8,#60a5fa);font-weight:700;text-decoration:underline">ลงเวลาพักที่ฟอร์มด้านซ้าย →</a>` : ' <span style="color:var(--k-mute)">(ฟอร์มด้านซ้ายลงของวันปัจจุบันเท่านั้น)</span>'}` : `ครบ ${dailyLimit} รอบแล้ววันนี้ ✅ · กด ✕ ที่ช่วงที่ต้องการเพื่อลบแล้วลงใหม่`;
  const LV_TYPES = {
    X: {
      name: 'หยุดปกติ',
      bg: '#ef4444',
      fg: '#fff'
    },
    XX: {
      name: 'สลับกะ',
      bg: '#facc15',
      fg: '#713f12'
    },
    X4: {
      name: 'ลาครึ่งวัน',
      bg: '#ec4899',
      fg: '#fff'
    },
    KL: {
      name: 'ลากิจ/ลาป่วย',
      bg: '#22c55e',
      fg: '#fff'
    },
    TX: {
      name: 'สลับวันหยุด',
      bg: '#3b82f6',
      fg: '#fff'
    },
    PN: {
      name: 'พักร้อน',
      bg: '#92400e',
      fg: '#fff'
    },
    KP: {
      name: 'ขาดงาน',
      bg: '#a16207',
      fg: '#fff'
    }
  };

  const _TH_M = [ 'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.' ];
  const _ymLabel = ym => {
    const [y, m] = ym.split('-').map(Number);
    return `${_TH_M[m - 1]} ${y + 543}`;
  };
  const _ymAdd = (ym, n) => {
    const [y, m] = ym.split('-').map(Number);
    const d = new Date(y, m - 1 + n, 1);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  };
  const thisYM = dateVal.slice(0, 7), nextYM = _ymAdd(thisYM, 1);
  const lvByMonth = {
    [thisYM]: [],
    [nextYM]: []
  };
  myLeaves.forEach((l => {
    const ym = String(l.leave_date || '').slice(0, 7);
    if (lvByMonth[ym]) lvByMonth[ym].push(l);
  }));
  const lvTotal = lvByMonth[thisYM].length + lvByMonth[nextYM].length;
  const _lvLimit = (() => {
    const dk = window.normDept(me.department);
    const v = typeof SETTINGS !== 'undefined' && (SETTINGS[`${dk}_limit`] || SETTINGS[`${window.deptFamily(dk)}_limit`]);
    return parseInt(v) || 0;
  })();
  const _lvMonthBlock = (ym, tag, accent) => {
    const rows = lvByMonth[ym];
    const [yy, mm] = ym.split('-').map(Number);
    const first = new Date(yy, mm - 1, 1).getDay();
    const days = new Date(yy, mm, 0).getDate();
    const byDay = {};
    rows.forEach((l => {
      const d = Number(String(l.leave_date).slice(8, 10));
      const c = String(l.reason || 'X').toUpperCase();
      if (d) byDay[d] = c === 'TABLE-BOOKING' ? 'X' : c;
    }));
    const xCount = rows.filter((l => [ 'X', 'TABLE-BOOKING' ].includes(String(l.reason || 'X').toUpperCase()))).length;
    const used = _lvLimit ? `${xCount} / ${_lvLimit} วัน` : `${rows.length} วัน`;
    const full = _lvLimit && xCount >= _lvLimit;
    const heads = [ 'อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส' ].map((h => `<span style="font-size:10.5px;font-weight:800;color:var(--k-mute);padding:2px 0">${h}</span>`)).join('');
    let cells = '';
    for (let i = 0; i < first; i++) cells += '<span></span>';
    for (let d = 1; d <= days; d++) {
      const iso = `${ym}-${String(d).padStart(2, '0')}`;
      const code = byDay[d];
      const t = code ? LV_TYPES[code] || {
        name: code,
        bg: '#64748b',
        fg: '#fff'
      } : null;
      const isT = iso === dateVal;
      const past = iso < dateVal;
      const st = t ? `background:${t.bg};color:${t.fg};font-weight:900;${past ? 'opacity:.45;' : ''}` : `color:${past ? 'var(--k-mute3,var(--k-mute))' : 'var(--k-tx2)'};font-weight:700;`;
      cells += `<span title="${t ? _mtEsc(_mtFmt(iso) + ' · ' + t.name) : _mtEsc(_mtFmt(iso))}" style="display:flex;align-items:center;justify-content:center;height:28px;border-radius:8px;font-size:12px;${st}${isT ? `box-shadow:0 0 0 2px ${accent};` : ''}">${d}</span>`;
    }
    const usedCodes = [ ...new Set(Object.values(byDay)) ];
    const legend = usedCodes.map((c => {
      const t = LV_TYPES[c] || {
        name: c,
        bg: '#64748b',
        fg: '#fff'
      };
      return `<span style="display:inline-flex;align-items:center;gap:5px;font-size:11px;font-weight:700;color:var(--k-tx3)"><span style="background:${t.bg};color:${t.fg};font-weight:900;font-size:10px;padding:1px 6px;border-radius:5px">${_mtEsc(c)}</span>${_mtEsc(t.name)}</span>`;
    })).join('');
    return `<div style="flex:1 1 250px;min-width:0;padding:10px 12px 10px;border-radius:14px;background:color-mix(in srgb,var(--k-panel2) 70%,transparent);border:1px solid ${accent}40">
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px">
                <span class="material-icons" style="font-size:16px;color:${accent}">calendar_month</span>
                <span style="font-size:13px;font-weight:900;color:var(--k-tx)">${_ymLabel(ym)}</span>
                <span style="font-size:10.5px;font-weight:800;color:${full ? '#fff' : accent};background:${full ? '#ef4444' : accent + '22'};border:1px solid ${full ? '#ef4444' : accent + '55'};padding:1px 8px;border-radius:999px">${rows.length ? used : 'ยังไม่ได้จอง'}</span>
                <span style="margin-left:auto;font-size:11px;font-weight:700;color:var(--k-mute)">${tag}</span>
            </div>
            <div style="display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:3px;text-align:center">${heads}${cells}</div>
            ${legend ? `<div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:8px">${legend}</div>` : ''}
        </div>`;
  };
  const lvVal = `<div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:4px">${_lvMonthBlock(thisYM, 'เดือนนี้', '#f472b6')}${_lvMonthBlock(nextYM, 'เดือนหน้า', '#60a5fa')}</div>`;
  const lvSub = `<a href="javascript:void(0)" onclick="showPage('leave')" style="color:light-dark(#054ea8,#60a5fa);font-weight:700;text-decoration:underline">ดู/จองเพิ่ม</a>` + (lvTotal ? ` · รวม ${lvTotal} วัน (2 เดือน)` : ' · ยังไม่ได้จองวันหยุด');
  // การ์ดสลับกะ: ไทม์ไลน์ตามวันจริง (คืน/วันสุดท้ายกะเดิม → [หยุดพัก] → วันแรกกะใหม่) + ชี้ว่าวันนี้อยู่ขั้นไหน
  const swapChip = t => {
    const d = _mtTaskDateTH(t.scheduled_for);
    const to = t.pl.target_shift || '-', from = t.pl.from_shift || t.pl.original_shift || '';
    const stay = to === 'คงเดิม';
    const addD = (iso, n) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); if (!m) return ''; const x = new Date(+m[1], +m[2] - 1, +m[3] + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
    const fmtDM = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); if (!m) return iso || '-'; const x = new Date(+m[1], +m[2] - 1, +m[3]); return `${_MT_TH_DAYS[x.getDay()]} ${x.getDate()} ${_MT_TH_MON[x.getMonth()]}`; };
    const shortOf = id => { const x = window.getShiftById(id); return x ? x.short : String(id || '-').replace('กะ', ''); };
    const colorOf = id => { const x = window.getShiftById(id); return x ? x.color : '#94a3b8'; };
    const iconOf = id => (typeof window.shiftIcon === 'function' && window.shiftIcon(id)) || 'swap_horiz';
    const done = t.status === 'completed' || (d && d < dateVal);
    if (stay) {
      return `<div style="margin:4px 0 8px;padding:10px 14px;border-radius:12px;background:color-mix(in srgb,var(--k-panel2) 70%,transparent);border:1px solid rgba(148,163,184,.25);display:flex;align-items:center;gap:10px;font-size:12.5px">
            <span class="material-icons" style="font-size:18px;color:var(--k-mute)">person_off</span><span style="font-weight:800;color:var(--k-tx)">รอบ ${_mtEsc(fmtDM(d))}</span><span style="color:var(--k-tx3)">อยู่${_mtEsc(shortOf(from))}ตามเดิม ไม่ได้สลับ</span>
        </div>`;
    }
    // ขั้นตอน: ไปกะดึก = 2 ขั้น (วันสุดท้ายกะเดิม → เริ่มกะใหม่) · ไปกะกลางวัน = 3 ขั้น (คืนสุดท้าย → หยุดพัก 1 วัน → เริ่มกะใหม่)
    const isN = id => (typeof window.shiftIsNight === 'function' && window.shiftIsNight(id)) || /ดึก/.test(String(id || ''));
    const toNight = isN(to), fromNight = isN(from);
    const steps = [];
    if (toNight) {
      steps.push({ iso: addD(d, -1), txt: `ทำ${shortOf(from)}${fromNight ? 'คืน' : 'วัน'}สุดท้าย`, c: colorOf(from), ic: iconOf(from) });
    } else {
      steps.push({ iso: addD(d, -2), txt: `ทำ${shortOf(from)}${fromNight ? 'คืน' : 'วัน'}สุดท้าย`, c: colorOf(from), ic: iconOf(from) });
      steps.push({ iso: addD(d, -1), txt: 'หยุดพัก 1 วัน (สลับกะ)', c: '#f59e0b', ic: 'hotel', rest: true });
    }
    steps.push({ iso: d, txt: `เริ่มเข้า${shortOf(to)}`, c: colorOf(to), ic: iconOf(to), start: true });
    const todayIdx = steps.findIndex((x => x.iso === dateVal));
    const tag = todayIdx >= 0 ? `วันนี้คือ${steps[todayIdx].rest ? 'วันหยุดพัก (สลับกะ)' : steps[todayIdx].start ? 'วันแรกของกะ' + shortOf(to) : 'วันสุดท้ายของกะ' + shortOf(from)}` : (d > dateVal ? `อีก ${Math.round((new Date(d) - new Date(dateVal)) / 864e5)} วัน` : (done ? 'สำเร็จแล้ว' : ''));
    // แบบ "3 ขั้นแนวนอน": วงกลมเลข 1-2-(3) ต่อด้วยเส้น · ใต้วงกลม = ทำอะไร + วันที่ · ขั้นที่เป็นวันนี้มีวงส้ม · ขั้นที่ผ่านไปแล้วจางลง
    const n = steps.length;
    const curIdx = todayIdx >= 0 ? todayIdx : steps.filter((x => x.iso < dateVal)).length;
    const lbl = x => x.rest ? 'หยุดพัก 1 วัน' : x.start ? `เริ่มเข้า${shortOf(to)}วันแรก` : `ทำ${shortOf(from)}${fromNight ? 'คืน' : 'วัน'}สุดท้าย`;
    const fmtShort = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); if (!m) return iso || '-'; const x = new Date(+m[1], +m[2] - 1, +m[3]); return `${[ 'อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส' ][x.getDay()]} ${x.getDate()} ${_MT_TH_MON[x.getMonth()]}`; };
    // วงกลม = วันที่ (เลขวัน) · ใต้วงกลม = ทำอะไร + วัน/เดือน
    const dayNum = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? String(+m[3]) : '-'; };
    const dowMon = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); if (!m) return ''; const x = new Date(+m[1], +m[2] - 1, +m[3]); return `${_MT_TH_DAYS[x.getDay()]} · ${_MT_TH_MON[x.getMonth()]}`; };
    const stepHtml = (x, i) => {
      const today = x.iso === dateVal, past = x.iso < dateVal && !today;
      const fg = x.rest ? '#0f172a' : '#fff';
      return `<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:3px;text-align:center;position:relative;z-index:1;min-width:0${past ? ';opacity:.5' : ''}">
            <span style="width:38px;height:38px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:16px;font-weight:900;background:${x.c};color:${fg};border:3px solid var(--k-card);${today ? 'box-shadow:0 0 0 2px #fb923c;' : ''}">${_mtEsc(dayNum(x.iso))}</span>
            <span style="font-size:11px;font-weight:800;color:${today ? '#fb923c' : 'var(--k-tx)'};white-space:nowrap">${today ? 'วันนี้ · ' : ''}${_mtEsc(lbl(x))}</span>
            <span style="font-size:10.5px;font-weight:700;color:var(--k-mute);white-space:nowrap">${_mtEsc(dowMon(x.iso))}</span>
        </div>`;
    };
    const line = `<span style="position:absolute;left:${50 / n}%;right:${50 / n}%;top:${10 + 19}px;height:3px;border-radius:2px;background:linear-gradient(90deg,${steps.map((x => x.c)).join(',')});opacity:.55"></span>`;
    const head = `<span style="font-size:13px;font-weight:900;color:var(--k-tx)">สลับกะ: <span style="color:${colorOf(from)}">${_mtEsc(shortOf(from))}</span> → <span style="color:${colorOf(to)}">${_mtEsc(shortOf(to))}</span></span>`;
    const badge = done ? `<span style="font-size:10.5px;font-weight:800;color:var(--k-green-tx);border:1px solid rgba(34,197,94,.45);padding:2px 9px;border-radius:999px;white-space:nowrap">สำเร็จแล้ว</span>` : todayIdx >= 0 ? `<span style="font-size:10.5px;font-weight:800;color:#0f172a;background:#fb923c;padding:2px 9px;border-radius:999px;white-space:nowrap">ตอนนี้อยู่ขั้นที่ ${todayIdx + 1}</span>` : d > dateVal ? `<span style="font-size:10.5px;font-weight:800;color:var(--k-mute);border:1px solid var(--k-line2);padding:2px 9px;border-radius:999px;white-space:nowrap">${_mtEsc(tag)}</span>` : '';
    return `<div style="margin:4px 0 10px;max-width:520px">
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px">${head}<span style="margin-left:auto">${badge}</span></div>
            <div style="position:relative;display:flex;padding:10px 6px 9px;border-radius:12px;border:1px solid var(--k-line);background:color-mix(in srgb,var(--k-panel2) 70%,transparent)">${line}${steps.map(stepHtml).join('')}</div>
        </div>`;
  };
  const swVal = mySwaps.length ? mySwaps.map(swapChip).join('') : 'ไม่มีการสลับกะ';
  const swSub = mySwaps.length ? `มี ${mySwaps.length} รายการใน 60 วันข้างหน้า · <a href="javascript:void(0)" onclick="showPage('swap')" style="color:light-dark(#054ea8,#60a5fa);font-weight:700;text-decoration:underline">ดูหน้าสลับกะ</a>` : `ถ้ามีสลับกะจะขึ้นที่นี่ · <a href="javascript:void(0)" onclick="showPage('swap')" style="color:light-dark(#054ea8,#60a5fa);font-weight:700;text-decoration:underline">หน้าสลับกะ</a>`;
  const configured = await window.loadHeadContacts();
  let heads;
  if (configured.length) {
    heads = configured.map((c => ({
      username: c.name,
      department: c.dept || window.defaultDeptId(),
      label: c.label || 'หัวหน้า',
      allowed_shift: c.shift || '',
      telegram_id: c.telegram,
      discord_id: c.discord,
      note: c.note
    })));
  } else {
    heads = [];
  }
  const groupOrder = [ myDep, ...window.getDeptIds('ops').filter((d => d !== myDep)), 'ทุกแผนก' ];
  const groupTitle = d => d === 'ทุกแผนก' ? '⭐ ผู้จัดการ / ดูแลทุกแผนก' : `หัวหน้า ${window.deptLabel(d)}`;
  // กะที่ตรงกับเวลาตอนนี้ → ใช้ทำจุดเขียว "อยู่ในกะตอนนี้" และเรียงคนในกะขึ้นก่อน
  const _hcNowShift = (() => {
    try {
      const h = (typeof window.serverNow === 'function' ? window.serverNow() : new Date).getHours();
      const s = (window.getShifts ? window.getShifts('dashboard') : []).find((d => { const o = parseInt(d.open || '0', 10), c = parseInt(d.close || '0', 10); return d.night ? h >= o || h < c : h >= o && h < c; }));
      return s ? s.id : '';
    } catch (e) { return ''; }
  })();
  const _hcSk = v => String(v || '').replace('กะ', '').trim();
  const isOnNow = u => !!_hcNowShift && window.isShiftId(u.allowed_shift) && _hcSk(u.allowed_shift) === _hcSk(_hcNowShift);
  if (!document.getElementById('hcCardCss')) {
    const st = document.createElement('style');
    st.id = 'hcCardCss';
    st.textContent = `.hc-card{display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:10px;background:rgba(148,163,184,.05);border:1px solid rgba(148,163,184,.12);min-width:0;transition:transform .18s ease,box-shadow .18s ease,border-color .18s ease,background .18s ease}
.hc-card.hc-on{background:rgba(34,197,94,.06);border-color:rgba(34,197,94,.28)}
.hc-card:hover{transform:translateY(-2px);background:rgba(96,165,250,.08);border-color:rgba(96,165,250,.45);box-shadow:0 6px 16px rgba(0,0,0,.28)}
.hc-card.hc-on:hover{background:rgba(34,197,94,.1);border-color:rgba(34,197,94,.6);box-shadow:0 6px 16px rgba(34,197,94,.14)}
.hc-card .hc-av{transition:transform .2s ease}
.hc-card:hover .hc-av{transform:scale(1.08)}
.hc-btn{transition:transform .15s ease,filter .15s ease,box-shadow .15s ease}
.hc-btn:hover{transform:translateX(2px);filter:brightness(1.15);box-shadow:0 3px 10px rgba(14,165,233,.35)}
.hc-btn:hover .material-icons{animation:hcSend .5s ease}
@keyframes hcSend{0%{transform:none}40%{transform:translateX(3px) rotate(-12deg)}100%{transform:none}}
@media (prefers-reduced-motion:reduce){.hc-card,.hc-btn,.hc-av{transition:none!important}.hc-card:hover,.hc-btn:hover{transform:none}}`;
    document.head.appendChild(st);
  }
  const renderOne = u => {
    const b = _mtShiftBadge(u.allowed_shift);
    const ini = _mtEsc(String(u.username || '?').substring(0, 2).toUpperCase());
    const tg = window._tgLink(u.telegram_id);
    const label = u.label || 'หัวหน้า';
    const on = isOnNow(u);
    const anyShift = !window.isShiftId(u.allowed_shift);
    const tip = [ label, u.telegram_id ? 'Telegram: ' + u.telegram_id : '', u.discord_id ? 'Discord: ' + u.discord_id : '', u.note || '' ].filter(Boolean).join('\n');
    const chip = anyShift ? `<span style="font-size:10px;font-weight:800;color:var(--k-tx3);background:rgba(148,163,184,.14);padding:1px 7px;border-radius:5px">ทุกกะ</span>` : `<span style="font-size:10px;font-weight:800;color:${b[1]};background:${b[1]}22;padding:1px 7px;border-radius:5px">${_mtEsc(u.allowed_shift.replace('กะ', ''))}</span>`;
    const status = on ? `<span style="font-size:10.5px;font-weight:700;color:var(--k-green-tx,#4ade80)">อยู่ในกะ</span>` : '';
    const sub = u.note ? `<div style="font-size:10.5px;color:var(--k-tx3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:2px">${_mtEsc(u.note)}</div>` : '';
    const dc = u.discord_id ? `<button type="button" title="ก็อป Discord: ${_mtEsc(u.discord_id)}" onclick="navigator.clipboard&&navigator.clipboard.writeText('${_mtEsc(u.discord_id)}');Swal.fire({toast:true,position:'top-end',icon:'success',title:'ก็อป Discord แล้ว',showConfirmButton:false,timer:1500})" style="width:32px;height:32px;flex:none;border-radius:8px;border:1px solid var(--k-line2);background:transparent;color:light-dark(#2f07a6,#a78bfa);cursor:pointer;display:flex;align-items:center;justify-content:center"><span class="material-icons" style="font-size:15px">content_copy</span></button>` : '';
    const btn = tg ? `<a class="hc-btn" href="${_mtEsc(tg)}" target="_blank" rel="noopener" title="ทักแชท Telegram ${_mtEsc(u.telegram_id || '')}" style="height:32px;flex:none;padding:0 11px;border-radius:8px;font-size:11.5px;font-weight:800;display:flex;align-items:center;gap:4px;text-decoration:none;${on ? 'background:#0ea5e9;color:#fff' : 'background:rgba(14,165,233,.12);color:light-dark(#0676a8,#38bdf8)'}"><span class="material-icons" style="font-size:13px">send</span>ทัก</a>` : `<span title="ไม่มี Telegram" style="font-size:10.5px;color:var(--k-mute3);flex:none">ไม่มี TG</span>`;
    return `<div title="${_mtEsc(tip)}" class="hc-card${on ? ' hc-on' : ''}">
            <span class="hc-av" style="position:relative;width:34px;height:34px;flex:none;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:11.5px;font-weight:900;color:var(--k-tx2);background:var(--k-card);border:1px solid var(--k-line2)">${ini}${on ? '<span style="position:absolute;right:-1px;bottom:-1px;width:10px;height:10px;border-radius:50%;background:#22c55e;border:2px solid var(--k-panel2)"></span>' : ''}</span>
            <div style="flex:1;min-width:0">
                <div style="font-size:13px;font-weight:800;color:var(--k-tx);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${_mtEsc(u.username)}</div>
                <div style="display:flex;align-items:center;gap:6px;margin-top:2px">${chip}${status}</div>${sub}
            </div>
            ${dc}${btn}
        </div>`;
  };
  const groups = groupOrder.map((d => ({
    d: d,
    items: heads.filter((u => window.normDept(u.department) === d))
  }))).filter((g => g.items.length));
  heads.filter((u => !groupOrder.includes(window.normDept(u.department)))).forEach((u => {
    let g = groups.find((x => x.d === u.department));
    if (!g) {
      g = {
        d: u.department,
        items: []
      };
      groups.splice(groups.length - (groups.some((x => x.d === 'ทุกแผนก')) ? 1 : 0), 0, g);
    }
    g.items.push(u);
  }));
  const _hcRank = u => isOnNow(u) ? 0 : window.isShiftId(u.allowed_shift) ? 2 : 1;
  const groupCol = g => {
    const items = g.items.map(((u, i) => ({ u: u, i: i }))).sort(((x, y) => _hcRank(x.u) - _hcRank(y.u) || x.i - y.i)).map((x => x.u));
    const mine = g.d === myDep;
    return `<div style="flex:1 1 340px;min-width:0;padding:10px;border-radius:12px;background:color-mix(in srgb,var(--k-panel2) 45%,transparent);border:1px solid rgba(148,163,184,.12)">
            <div style="display:flex;align-items:center;gap:8px;margin:0 2px 8px;font-size:12px;font-weight:900;color:${mine ? 'light-dark(#054ea8,#93c5fd)' : 'var(--k-tx2)'}">${groupTitle(g.d)}${mine ? ' <span style="font-size:10px;font-weight:700;opacity:.8">(แผนกของคุณ)</span>' : ''}<span style="margin-left:auto;font-size:10.5px;color:var(--k-mute);font-weight:700">${g.items.length} คน</span></div>
            <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:6px">${items.map(renderOne).join('')}</div>
        </div>`;
  };
  const headRows = groups.length ? `<div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:8px">${groups.map(groupCol).join('')}</div>` : `<div style="padding:16px;color:var(--k-mute);font-size:12px;text-align:center">ยังไม่ได้ตั้งค่าหัวหน้า — แอดมินตั้งได้ที่ ตั้งค่าระบบ → ติดต่อหัวหน้า</div>`;
  const wrap = (title, icon, bodyHtml, rightHtml) => `\n        <div style="background:linear-gradient(165deg,var(--k-panel2),var(--k-bg));border:1px solid rgba(148,163,184,.18);border-radius:18px;padding:16px 18px;box-shadow:0 10px 30px rgba(0,0,0,.3)">\n            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px">\n                <div style="display:flex;align-items:center;gap:8px;font-weight:900;font-size:15px;color:var(--k-tx)"><span class="material-icons" style="font-size:19px;color:light-dark(#054ea8,#60a5fa)">${icon}</span>${title}</div>\n                ${rightHtml || ''}\n            </div>\n            ${bodyHtml}\n        </div>`;
  const _mtHtml = `\n        \n        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:2px 4px 2px 2px">\n            <div style="display:flex;align-items:center;height:38px;border-radius:12px;overflow:hidden;background:color-mix(in srgb,var(--k-panel2) 65.0%,transparent);border:1px solid rgba(148,163,184,.22)">\n                <button onclick="myTodayShift(-1)" title="วันก่อนหน้า" style="height:100%;padding:0 9px;display:flex;align-items:center;color:var(--k-tx3);background:none;border:none;cursor:pointer;transition:all .15s"\n                    onmouseover="this.style.color='var(--k-tx-strong)';this.style.background='rgba(148,163,184,.14)'" onmouseout="this.style.color='var(--k-tx3)';this.style.background='none'"><span class="material-icons" style="font-size:18px">chevron_left</span></button>\n                <div style="position:relative;display:flex;align-items:center;gap:7px;height:100%;padding:0 13px;border-left:1px solid rgba(148,163,184,.16);border-right:1px solid rgba(148,163,184,.16);cursor:pointer">\n                    <span style="font-size:14px;font-weight:900;color:var(--k-tx);white-space:nowrap">${_mtFmt(dateVal)}</span>\n                    ${isToday ? '<span style="font-size:10px;font-weight:800;color:light-dark(#054ea8,#60a5fa);background:rgba(96,165,250,.16);padding:2px 7px;border-radius:99px">วันนี้</span>' : ''}\n                    <input type="date" id="myTodayDate" class="mt-date-hidden" value="${dateVal}" onchange="myTodaySetDate(this.value)" title="กดเพื่อเลือกวันที่"\n                        style="position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer;color:transparent;background:transparent;border:none;padding:0;font-size:0">\n                </div>\n                <button onclick="myTodayShift(1)" title="วันถัดไป" style="height:100%;padding:0 9px;display:flex;align-items:center;color:var(--k-tx3);background:none;border:none;cursor:pointer;transition:all .15s"\n                    onmouseover="this.style.color='var(--k-tx-strong)';this.style.background='rgba(148,163,184,.14)'" onmouseout="this.style.color='var(--k-tx3)';this.style.background='none'"><span class="material-icons" style="font-size:18px">chevron_right</span></button>\n            </div>\n            ${isToday ? '' : `<button onclick="myTodaySetDate('')" style="height:38px;padding:0 13px;border-radius:12px;border:1px solid rgba(232,193,90,.45);background:rgba(232,193,90,.12);color:var(--k-gold-tx);font-size:12px;font-weight:800;cursor:pointer;display:inline-flex;align-items:center;gap:5px"><span class="material-icons" style="font-size:15px">today</span> กลับวันนี้</button>`}\n            <div style="display:flex;align-items:center;gap:5px;margin-left:auto">\n                <span style="background:rgba(148,163,184,.12);padding:4px 10px;border-radius:7px;color:var(--k-tx2);font-weight:800;font-size:11.5px">${_mtEsc(myDep)}</span>\n                ${me.team ? `<span style="background:rgba(96,165,250,.14);padding:4px 10px;border-radius:7px;color:light-dark(#0352aa,#93c5fd);font-weight:800;font-size:11.5px">${_mtEsc(me.team)}</span>` : ''}\n            </div>\n        </div>\n        ${wrap(`วันนี้ของฉัน <span style="font-size:11px;font-weight:600;color:var(--k-mute);margin-left:4px">${_mtEsc(me.username)}</span>`, 'person', `\n            ${card('work', '#818cf8', 'งานของฉัน (เว็บที่รับผิดชอบ)', jobsVal, jobsSub)}\n            ${impOn ? card('star', '#f59e0b', 'หน้าที่ประจำ / พิเศษวันนี้', impVal, impSub) : ''}\n            ${card('restaurant', '#34d399', 'เวลาพักวันนี้', brVal, brSub)}\n            ${card('event_available', '#f472b6', 'วันหยุดของฉัน', lvVal, lvSub)}\n            ${card('swap_horiz', '#fb923c', 'สลับกะ', swVal, swSub)}\n        `, effShift ? `<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:flex-end">\n                <span style="display:inline-flex;align-items:center;gap:6px;padding:5px 12px;border-radius:999px;background:${sbE[1]}22;border:1px solid ${sbE[1]}66;color:var(--k-tx);font-weight:800;font-size:13px">${_mtEsc(effShift)} <span style="font-size:11px;color:${sbE[1]};font-family:monospace">${shE.open}–${shE.close}</span></span>\n                ${stE ? `<span style="font-size:11px;font-weight:800;color:${stE.color};background:${stE.bg};padding:4px 9px;border-radius:999px">● ${stE.label}</span>` : ''}\n                ${swapToday ? `<span title="วันนี้สลับจาก ${_mtEsc(swapToday.pl.from_shift || swapToday.pl.original_shift || myShift || '-')} → ${_mtEsc(swapToday.pl.target_shift)}" style="font-size:11px;font-weight:800;color:light-dark(#aa4e03,#fb923c);background:rgba(251,146,60,.15);border:1px solid rgba(251,146,60,.45);padding:4px 9px;border-radius:999px">🔄 สลับกะ</span>` : ''}\n            </div>` : `<span style="font-size:11px;color:var(--k-mute)">ไม่มีกะ</span>`)}\n        ${wrap('ช่องทางติดต่อหัวหน้า', 'support_agent', headRows + `<div style="font-size:11px;color:var(--k-mute);padding-top:10px">หากมีปัญหาหรือติดขัด ติดต่อหัวหน้าก่อนเป็นอันดับแรก</div>`, `<span style="font-size:11px;color:var(--k-tx3);display:inline-flex;align-items:center;gap:6px">${(() => { const nOn = heads.filter(isOnNow).length; return nOn ? `<span style="width:8px;height:8px;border-radius:50%;background:#22c55e"></span>อยู่ในกะตอนนี้ ${nOn} คน · ` : ''; })()}ทั้งหมด ${heads.length} คน</span>`)}\n    `;
  // วาดใหม่เฉพาะตอนเนื้อหาเปลี่ยนจริง — เดิมแทนที่ทั้งกล่องทุกรอบรีเฟรช การ์ดเลยกระพริบ (และตัดสถานะ hover ทิ้ง)
  if (box._mtHtml !== _mtHtml || !box.firstElementChild) {
    box.innerHTML = _mtHtml;
    box._mtHtml = _mtHtml;
  }
};

window._headContacts = [];

window._headContactsAt = 0;

window.loadHeadContacts = async function(force) {
  if (!force && window._headContactsAt && Date.now() - window._headContactsAt < 6e4) return window._headContacts;
  try {
    const {data: data} = await appDB.from('settings').select('value').eq('key', 'head_contacts').maybeSingle();
    window._headContacts = data && data.value ? JSON.parse(data.value) : [];
  } catch (e) {
    window._headContacts = [];
  }
  if (!Array.isArray(window._headContacts)) window._headContacts = [];
  window._headContactsAt = Date.now();
  return window._headContacts;
};

window.renderHeadContactsEditor = async function() {
  const box = document.getElementById('headContactsEditor');
  if (!box) return;
  box.innerHTML = '<div class="text-center text-gray-500 text-xs py-6">กำลังโหลด...</div>';
  await window.loadHeadContacts(true);
  const list = window._headContacts;
  const esc = v => window.escapeHtml ? window.escapeHtml(v) : String(v ?? '');
  // ทุกแผนกในระบบ (เดิมมีแค่แผนกปฏิบัติการ → คนที่บันทึกเป็นแผนกอื่น เช่น ODTT ดรอปดาวน์โชว์ AM หลอกตา ทั้งที่ค่าจริงเป็น ODTT)
  const depts = [ ...window.getDeptIds(), 'ทุกแผนก' ];
  list.forEach((c => { const v = c.dept || window.defaultDeptId(); if (!depts.includes(v)) depts.splice(depts.length - 1, 0, v); }));
  const shifts = [ '', ...window.getShiftIds() ];
  if (!list.length) {
    box.innerHTML = `<div class="text-center text-gray-500 text-xs py-8 border border-dashed border-slate-700 rounded-xl">ยังไม่มีรายชื่อ — กด "เพิ่มคน" เพื่อเริ่ม<br><span class="text-[10px]">(ถ้าไม่ตั้ง ระบบจะดึงแอดมิน/หัวหน้าจากรายชื่อพนักงานให้อัตโนมัติ)</span></div>`;
    return;
  }
  box.innerHTML = `\n        <div class="grid text-[10px] text-gray-500 font-bold px-2" style="grid-template-columns:34px 1.2fr .8fr .9fr .9fr 1.2fr 1fr 1.2fr 70px;gap:6px">\n            <div>#</div><div>ชื่อที่แสดง</div><div>แผนก</div><div>ตำแหน่ง/ป้าย</div><div>กะ</div><div>Telegram (@ หรือลิงก์)</div><div>Discord ID</div><div>หมายเหตุ</div><div></div>\n        </div>` + list.map(((c, i) => `\n        <div class="grid items-center bg-slate-900/60 border border-slate-700 rounded-xl px-2 py-2" style="grid-template-columns:34px 1.2fr .8fr .9fr .9fr 1.2fr 1fr 1.2fr 70px;gap:6px">\n            <div class="text-xs text-gray-500 font-bold text-center">${i + 1}</div>\n            <input data-f="name" data-i="${i}" value="${esc(c.name || '')}" placeholder="ชื่อ" class="hc-in">\n            <select data-f="dept" data-i="${i}" class="hc-in">${depts.map((d => `<option value="${d}" ${(c.dept || window.defaultDeptId()) === d ? 'selected' : ''}>${d === 'ทุกแผนก' ? d : window.deptLabel(d)}</option>`)).join('')}</select>\n            <input data-f="label" data-i="${i}" value="${esc(c.label || 'หัวหน้า')}" placeholder="เช่น หัวหน้า AM" class="hc-in">\n            <select data-f="shift" data-i="${i}" class="hc-in">${shifts.map((sv => `<option value="${sv}" ${(c.shift || '') === sv ? 'selected' : ''}>${sv || 'ทุกกะ'}</option>`)).join('')}</select>\n            <input data-f="telegram" data-i="${i}" value="${esc(c.telegram || '')}" placeholder="@username" class="hc-in">\n            <input data-f="discord" data-i="${i}" value="${esc(c.discord || '')}" placeholder="Discord ID / ชื่อ" class="hc-in">\n            <input data-f="note" data-i="${i}" value="${esc(c.note || '')}" placeholder="เช่น ติดต่อเรื่องเวร" class="hc-in">\n            <div class="flex gap-1 justify-end">\n                <button onclick="moveHeadContact(${i},-1)" class="text-gray-400 hover:text-white p-1" title="เลื่อนขึ้น"><span class="material-icons text-sm">arrow_upward</span></button>\n                <button onclick="moveHeadContact(${i},1)" class="text-gray-400 hover:text-white p-1" title="เลื่อนลง"><span class="material-icons text-sm">arrow_downward</span></button>\n                <button onclick="removeHeadContact(${i})" class="text-red-400 hover:text-red-300 p-1" title="ลบ"><span class="material-icons text-sm">delete</span></button>\n            </div>\n        </div>`)).join('') + `<style>.hc-in{background:var(--k-panel2);border:1px solid var(--k-line2);color:var(--k-tx);border-radius:8px;padding:7px 9px;font-size:12px;outline:none;min-width:0;width:100%}.hc-in:focus{border-color:#fbbf24}</style>`;
  box.querySelectorAll('.hc-in').forEach((el => el.addEventListener('input', (() => {
    const i = +el.dataset.i, f = el.dataset.f;
    if (window._headContacts[i]) window._headContacts[i][f] = el.value;
  }))));
  box.querySelectorAll('select.hc-in').forEach((el => el.addEventListener('change', (() => {
    const i = +el.dataset.i, f = el.dataset.f;
    if (window._headContacts[i]) window._headContacts[i][f] = el.value;
  }))));
};

window.addHeadContactRow = function() {
  window._headContacts.push({
    name: '',
    dept: window.normDept(window.currentUser && window.currentUser.department),
    label: 'หัวหน้า',
    shift: '',
    telegram: '',
    discord: '',
    note: ''
  });
  window._renderHeadContactsFromMemory();
};

window.removeHeadContact = function(i) {
  window._headContacts.splice(i, 1);
  window._renderHeadContactsFromMemory();
};

window.moveHeadContact = function(i, d) {
  const j = i + d;
  const L = window._headContacts;
  if (j < 0 || j >= L.length) return;
  [L[i], L[j]] = [ L[j], L[i] ];
  window._renderHeadContactsFromMemory();
};

window._renderHeadContactsFromMemory = function() {
  const keep = window._headContacts;
  const orig = window.loadHeadContacts;
  window.loadHeadContacts = async () => keep;
  window.renderHeadContactsEditor().finally((() => {
    window.loadHeadContacts = orig;
  }));
};

window.saveHeadContacts = async function() {
  const list = (window._headContacts || []).map((c => ({
    name: String(c.name || '').trim(),
    dept: c.dept || window.defaultDeptId(),
    label: String(c.label || '').trim() || 'หัวหน้า',
    shift: c.shift || '',
    telegram: String(c.telegram || '').trim(),
    discord: String(c.discord || '').trim(),
    note: String(c.note || '').trim()
  }))).filter((c => c.name));
  try {
    const {error: hcErr} = await appDB.from('settings').upsert({
      key: 'head_contacts',
      value: JSON.stringify(list)
    }, {
      onConflict: 'key'
    });
    if (hcErr) throw hcErr;
    window._headContacts = list;
    Swal.fire({
      toast: true,
      position: 'top-end',
      icon: 'success',
      title: `บันทึกแล้ว (${list.length} คน)`,
      showConfirmButton: false,
      timer: 2e3
    });
    window._renderHeadContactsFromMemory();
    if (typeof window.renderMyToday === 'function') window.renderMyToday();
  } catch (e) {
    Swal.fire('บันทึกไม่สำเร็จ', e.message, 'error');
  }
};

window._tgLink = function(v) {
  v = String(v || '').trim();
  if (!v) return null;
  if (/^https?:\/\//i.test(v)) return v;
  if (/^\d+$/.test(v)) return `tg://user?id=${v}`;
  return `https://t.me/${v.replace(/^@/, '').replace(/^t\.me\//i, '')}`;
};



// ───── หัวหน้าย้ายเวลาพักให้ → เด้งบอกเจ้าตัวกลางจอ พร้อมเหตุผล ─────
// เก็บว่าอ่านแล้วไว้ในเครื่อง (ไม่เขียนกลับ settings เพราะพนักงานทั่วไปแก้ไม่ได้)
window.checkBreakMoveNotice = async function(rawValue) {
  try {
    const me = window.currentUser;
    if (!me || !me.username) return;
    const d = window.k36WorkDate();
    const key = `break_move_notice_${d}`;
    let raw = rawValue;
    if (raw === undefined) {
      const { data } = await window.appDB.from('settings').select('value').eq('key', key).maybeSingle();
      raw = data && data.value;
    }
    if (!raw) return;
    let list = [];
    try { list = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (e) { return; }
    if (!Array.isArray(list) || !list.length) return;
    const nm = String(me.username).toLowerCase();
    const mine = list.filter((x => x && String(x.u || '').toLowerCase() === nm));
    if (!mine.length) return;
    const seenKey = 'k36_bmn_' + d + '_' + nm;
    let seen = [];
    try { seen = JSON.parse(localStorage.getItem(seenKey) || '[]'); } catch (e) {}
    const fresh = mine.filter((x => seen.indexOf(x.at) < 0));
    if (!fresh.length) return;
    const esc = v => window.escapeHtml ? window.escapeHtml(v) : String(v == null ? '' : v);
    await Swal.fire({
      icon: 'info',
      title: 'เวลาพักของคุณถูกย้าย',
      html: `<div style="text-align:left;font-size:13.5px;line-height:1.9">
        ${fresh.map((x => `<div style="padding:9px 11px;border:1px solid var(--k-line);border-radius:10px;background:var(--k-panel2);margin-bottom:8px">
          <div style="font-size:15px;font-weight:900;color:var(--k-tx)">
            <span style="text-decoration:line-through;color:var(--k-mute)">${esc(x.from)}</span>
            <span style="margin:0 6px">→</span>
            <span style="color:var(--k-green-tx)">${esc(x.to)}</span>
          </div>
          <div style="font-size:12px;color:var(--k-tx2);margin-top:5px">เหตุผล: ${esc(x.why)}</div>
          <div style="font-size:11px;color:var(--k-tx3);margin-top:3px">โดย ${esc(x.by)}${x.shift ? ' · ' + esc(x.shift) : ''}</div>
        </div>`)).join('')}
        <div style="font-size:11.5px;color:var(--k-tx3)">ถ้าเวลาใหม่ไม่สะดวก แจ้งหัวหน้าได้เลย</div>
      </div>`,
      confirmButtonText: 'รับทราบ',
      allowOutsideClick: false
    });
    try { localStorage.setItem(seenKey, JSON.stringify(seen.concat(fresh.map((x => x.at))).slice(-50))); } catch (e) {}
    if (typeof window._myTodayRefresh === 'function') window._myTodayRefresh();
  } catch (e) { console.warn('[dash] แจ้งเตือนย้ายเวลาพัก', e); }
};
