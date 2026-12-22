// รันงานเปลี่ยนกะที่ถึงเวลาแล้ว (เรียกตอนแอดมินเปิดตั้งค่า)
async function fetchIndividualTasks() {
  try {
    if (typeof processPendingTasks === 'function') await processPendingTasks();
  } catch (e) {
    console.warn('[fetchIndividualTasks] processPendingTasks error:', e);
  }
}

async function deleteTask(id) {
  if (!window.sysRequireAdmin()) return;
  Swal.fire({
    title: 'ยืนยันลบ?',
    text: "ต้องการลบรายการนี้ใช่หรือไม่ (วันหยุด XX ที่ระบบลงให้จากรายการนี้จะถูกลบออกจากตารางวันหยุดด้วย)",
    icon: 'warning',
    showCancelButton: true,
    confirmButtonColor: '#d33',
    confirmButtonText: 'ใช่, ลบเลย!',
    cancelButtonText: 'ยกเลิก'
  }).then((async result => {
    if (result.isConfirmed) {
      let xxCleanup = null;
      try {
        const {data: taskRow} = await appDB.from('scheduled_tasks').select('*').eq('id', id).maybeSingle();
        if (taskRow && taskRow.task_type === 'individual_shift_update' && taskRow.payload && taskRow.payload.user_id && taskRow.payload.target_shift !== 'คงเดิม') {
          const d = new Date(taskRow.scheduled_for);
          if (window._swOffset ? window._swOffset(taskRow.payload.target_shift, taskRow.payload.from_shift) === -1 : window.shiftIsDay(taskRow.payload.target_shift)) d.setDate(d.getDate() - 1);
          const xxDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
          xxCleanup = {
            user_id: taskRow.payload.user_id,
            date: xxDate
          };
        }
      } catch (e) {
        console.error('เตรียมลบ XX:', e);
      }
      const {error: error} = await appDB.from('scheduled_tasks').delete().eq('id', id);
      if (error) {
        Swal.fire('Error', error.message, 'error');
      } else {
        if (xxCleanup) {
          try {
            await appDB.from('leave_requests').delete().eq('user_id', xxCleanup.user_id).eq('leave_date', xxCleanup.date).eq('reason', 'XX');
          } catch (e) {
            console.error('ลบ XX:', e);
          }
        }
        if (typeof fetchLeaveData === 'function') fetchLeaveData();
        if (typeof fetchPublicSwapSchedule === 'function') fetchPublicSwapSchedule();
        Swal.fire('ลบสำเร็จ!', 'ลบรายการและวันหยุด XX ที่เกี่ยวข้องเรียบร้อยแล้ว', 'success');
      }
    }
  }));
}

window.processPendingTasks = async function() {
  if (!window.sysIsAdmin()) return;
  if (window._procTasksRunning) return;
  window._procTasksRunning = true;
  // ถ้าติดตั้ง sql/k36_apply_due_shift_tasks.sql แล้ว ให้ฐานข้อมูลเป็นคนสลับ (atomic + มี pg_cron รันเองทุก 5 นาที) · ไม่มีก็ใช้วิธีเดิมด้านล่าง
  try {
    const r = await appDB.rpc('k36_apply_due_shift_tasks');
    if (!r.error && r.data && r.data.ok) {
      window._procTasksRunning = false;
      const n = Number(r.data.applied) || 0;
      if (n) {
        if (typeof fetchUsers === 'function') await fetchUsers();
        if (typeof window.k36AutoSyncOdTags === 'function') await window.k36AutoSyncOdTags();
        Swal.mixin({ toast: true, position: 'top-end', showConfirmButton: false, timer: 3e3 }).fire({ icon: 'success', title: `ถึงเวลาย้ายกะอัตโนมัติสำเร็จ ${n} คน` });
      }
      return;
    }
  } catch (e) {}
  try {
    const now = (new Date).toISOString();
    const {data: data} = await appDB.from('scheduled_tasks').select('*').eq('status', 'pending').lte('scheduled_for', now);
    if (data && data.length > 0) {
      let updateCount = 0;
      const completedTaskIds = [];
      for (let t of data) {
        let p = t.payload;
        if (typeof p === 'string') {
          try {
            p = JSON.parse(p);
          } catch (e) {
            p = {};
          }
        }
        let okTask = true;
        if (t.task_type === 'individual_shift_update') {
          const targetName = p.user_name;
          const targetShift = p.target_shift;
          if ((p.user_id || targetName) && targetShift && targetShift !== 'คงเดิม') {
            let q = appDB.from('users').update({
              allowed_shift: targetShift
            });
            q = p.user_id ? q.eq('id', p.user_id) : q.eq('username', targetName);
            const {error: uErr} = await q;
            if (uErr) {
              okTask = false;
              console.error("อัปเดตกะไม่สำเร็จ:", uErr);
            }
          }
        }
        if (!okTask) continue;
        completedTaskIds.push(t.id);
        updateCount++;
      }
      if (completedTaskIds.length > 0) {
        const {error: bulkErr} = await appDB.from('scheduled_tasks').update({
          status: 'completed'
        }).in('id', completedTaskIds);
        if (bulkErr) console.error('[processPendingTasks] อัปเดต status=completed ไม่สำเร็จ:', bulkErr);
      }
      window._procTasksRunning = false;
      if (typeof fetchUsers === 'function') await fetchUsers();
      if (updateCount && typeof window.k36AutoSyncOdTags === 'function') await window.k36AutoSyncOdTags();
      if (updateCount) {
        const Toast = Swal.mixin({
          toast: true,
          position: 'top-end',
          showConfirmButton: false,
          timer: 3e3
        });
        Toast.fire({
          icon: 'success',
          title: `ถึงเวลาย้ายกะอัตโนมัติสำเร็จ ${updateCount} คน`
        });
      }
    }
  } catch (error) {
    console.error("Auto Shift Error:", error);
  } finally {
    window._procTasksRunning = false;
  }
};

// ================================================================ กะการทำงาน (ศูนย์กลางทั้งระบบ)
window._sm = window._sm || { work: null, dirty: 0 };

window._smWork = function() {
  const W = window._sm;
  if (!W.work) { W.work = JSON.parse(JSON.stringify(window.loadShiftDefs())); W.dirty = 0; }
  return W.work;
};

window.renderOperatingHours = renderOperatingHours;
function renderOperatingHours() {
  const container = document.getElementById('operatingTimeContainer');
  if (!container) return;
  const list = window._smWork();
  const esc = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const isAdmin = typeof window.sysIsAdmin === 'function' ? window.sysIsAdmin() : true;
  const users = Array.isArray(window.GLOBAL_USER_LIST) ? window.GLOBAL_USER_LIST : [];
  const rows = list.map(((s, i) => {
    const n = users.filter((u => u.allowed_shift === s.id)).length;
    const c = esc(s.color || '#94a3b8');
    return `<div class="sm-row${s.active ? '' : ' off'}" data-i="${i}" style="--c:${c}">
      <span class="sm-ic"><span class="material-icons">${esc(s.icon || 'schedule')}</span></span>
      <div class="sm-f sm-f-name"><input type="text" class="sm-name" data-f="label" value="${esc(s.label)}" placeholder="ชื่อกะ" ${isAdmin ? '' : 'disabled'}><small>${esc(s.id)}</small></div>
      <div class="sm-f sm-f-time">
        <label><input type="time" data-f="open" value="${esc(s.open)}" ${isAdmin ? '' : 'disabled'}></label>
        <span class="sm-arrow"><span class="material-icons">arrow_forward</span></span>
        <label><input type="time" data-f="close" value="${esc(s.close)}" ${isAdmin ? '' : 'disabled'}></label>
      </div>
      <span class="sm-n" title="พนักงานที่อยู่กะนี้"><span class="material-icons">group</span>${n}</span>
      ${isAdmin ? `<span class="sm-act">
        <button type="button" data-act="up" title="เลื่อนขึ้น" ${i === 0 ? 'disabled' : ''}><span class="material-icons">expand_less</span></button>
        <button type="button" data-act="down" title="เลื่อนลง" ${i === list.length - 1 ? 'disabled' : ''}><span class="material-icons">expand_more</span></button>
        <button type="button" data-act="del" class="d" title="ลบกะ"><span class="material-icons">delete_outline</span></button>
      </span>` : ''}
    </div>`;
  })).join('');
  container.innerHTML = `
    <style>
      div.sm{font-size:12.5px;color:var(--k-tx2);container-type:inline-size}
      .sm-head{display:grid;grid-template-columns:34px minmax(0,1fr) 218px 58px 92px;gap:10px;padding:0 12px 6px;font-size:10.5px;font-weight:800;color:var(--k-mute);letter-spacing:.02em;text-transform:uppercase}
      .sm-head span:nth-child(4),.sm-head span:nth-child(5){text-align:center}
      .sm-row{display:grid;grid-template-columns:34px minmax(0,1fr) 218px 58px 92px;gap:10px;align-items:center;padding:9px 12px;border:1px solid var(--k-line);border-radius:12px;margin-bottom:7px;background:var(--k-sunk);border-left:3px solid var(--c);transition:background .15s,border-color .15s}
      .sm-row:hover{background:var(--k-panel);border-color:var(--k-line2);border-left-color:var(--c)}
      .sm-row.off{opacity:.5}
      .sm-ic{width:34px;height:34px;border-radius:10px;display:inline-flex;align-items:center;justify-content:center;color:var(--c);background:color-mix(in srgb,var(--c) 16%,transparent);border:1px solid color-mix(in srgb,var(--c) 35%,transparent)}
      .sm-ic .material-icons{font-size:19px}
      .sm-f{min-width:0}
      .sm-f-name{display:flex;flex-direction:column;gap:2px}
      .sm-f-name small{font-size:9.5px;color:var(--k-mute);font-weight:700;padding-left:2px;opacity:.8}
      .sm-name{width:100%;height:32px;padding:0 10px;border-radius:9px;border:1px solid var(--k-line2);background:var(--k-field);color:var(--k-tx-strong);font-weight:900;font-size:13px;outline:none;transition:border-color .15s,box-shadow .15s}
      .sm-name:focus,.sm-f-time input:focus{border-color:var(--k-gold);box-shadow:0 0 0 3px rgba(232,193,90,.15)}
      .sm-f-time{display:flex;align-items:center;gap:6px;white-space:nowrap}
      .sm-f-time label{display:inline-flex;flex:1;min-width:0}
      .sm-f-time input{height:32px;padding:0 8px;border-radius:9px;border:1px solid var(--k-line2);background:var(--k-field);color:var(--k-tx-strong);font-weight:800;font-size:12.5px;outline:none;width:100%;min-width:0;transition:border-color .15s,box-shadow .15s}
      .sm-arrow .material-icons{font-size:15px;color:var(--k-mute);vertical-align:middle}
      .sm-n{display:inline-flex;align-items:center;justify-content:center;gap:4px;font-size:12px;font-weight:900;color:var(--k-tx2);background:var(--k-field);border:1px solid var(--k-line);border-radius:999px;height:26px;padding:0 10px;white-space:nowrap}
      .sm-n .material-icons{font-size:14px;color:var(--k-mute)}
      .sm-act{display:inline-flex;gap:3px;justify-content:center}
      .sm-act button{width:27px;height:27px;border-radius:8px;border:1px solid var(--k-line2);background:transparent;color:var(--k-tx3);cursor:pointer;padding:0;display:inline-flex;align-items:center;justify-content:center;transition:background .12s,color .12s}
      .sm-act button .material-icons{font-size:17px}
      .sm-act button:hover:not(:disabled){background:var(--k-btn-h);color:var(--k-tx-strong)}
      .sm-act button:disabled{opacity:.3;cursor:default}
      .sm-act button.d{color:var(--k-red-tx);border-color:rgba(239,68,68,.35);margin-left:3px}
      .sm-act button.d:hover{background:rgba(239,68,68,.14);color:#fca5a5}
      .sm-foot{display:flex;align-items:center;gap:6px;margin-top:6px;font-size:11px;color:var(--k-mute)}
      .sm-foot .material-icons{font-size:14px}
      .sm-foot.dirty{color:var(--k-amber-tx);font-weight:800}
      .sm-foot button{margin-left:auto;height:26px;padding:0 10px;border-radius:8px;border:1px solid var(--k-line2);background:transparent;color:var(--k-tx3);font-weight:800;font-size:11px;cursor:pointer;display:inline-flex;align-items:center;gap:4px}
      .sm-foot button .material-icons{font-size:14px}
      .sm-foot button:hover{background:var(--k-btn-h);color:var(--k-tx-strong)}
      .sm-empty{padding:28px 16px;text-align:center;color:var(--k-mute);border:1px dashed var(--k-line2);border-radius:12px}
      .sm-empty .material-icons{font-size:30px;display:block;margin:0 auto 6px;opacity:.6}
      /* จอแคบ: 2 บรรทัด — ชื่อ+คน+ปุ่ม / เวลา */
      /* จอแคบ: 3 บรรทัด — ไอคอน+ชื่อ / เวลา / คน+ปุ่ม */
      @container (max-width: 600px){
        .sm-head{display:none}
        .sm-row{grid-template-columns:34px minmax(0,1fr) auto;grid-template-areas:"ic name name" "time time time" "n n act";row-gap:8px;padding:10px 12px}
        .sm-ic{grid-area:ic}
        .sm-f-name{grid-area:name}
        .sm-f-time{grid-area:time;white-space:normal}
        .sm-f-time label{flex:1 1 0;min-width:0}
        .sm-f-time input{width:100%}
        .sm-n{grid-area:n;justify-self:start}
        .sm-act{grid-area:act;justify-self:end}
      }
    </style>
    <div class="sm">
      ${rows ? `<div class="sm-head"><span></span><span>กะ</span><span>เวลาเข้า → เลิกงาน</span><span>พนักงาน</span><span>จัดการ</span></div>${rows}` : '<div class="sm-empty"><span class="material-icons">schedule</span>ยังไม่มีกะ — กด "+ เพิ่ม" เพื่อสร้างกะแรก</div>'}
      <div class="sm-foot${window._sm.dirty ? ' dirty' : ''}"><span class="material-icons">${window._sm.dirty ? 'edit' : 'check_circle'}</span><span>${window._sm.dirty ? `มีการแก้ไข ${window._sm.dirty} รายการ ยังไม่บันทึก` : 'ค่าที่แสดงคือค่าที่ใช้อยู่'}</span>${window._sm.dirty ? '<button type="button" onclick="discardOperatingShifts()"><span class="material-icons">undo</span>ยกเลิกการแก้ไข</button>' : ''}</div>
    </div>`;
  if (container._smBound) return;
  container._smBound = true;
  const collect = () => {
    const L = window._smWork();
    container.querySelectorAll('.sm-row').forEach((row => {
      const s = L[+row.dataset.i]; if (!s) return;
      const g = f => { const e = row.querySelector(`[data-f="${f}"]`); return e ? e.value : undefined; };
      const label = (g('label') || '').trim(); if (label) s.label = label;
      s.open = g('open') || ''; s.close = g('close') || '';
    }));
  };
  container._smCollect = collect;
  container.addEventListener('input', (() => { window._sm.dirty++; const ft = container.querySelector('.sm-foot'); if (ft) { ft.classList.add('dirty'); ft.innerHTML = `<span class="material-icons">edit</span><span>มีการแก้ไข ${window._sm.dirty} รายการ ยังไม่บันทึก</span><button type="button" onclick="discardOperatingShifts()"><span class="material-icons">undo</span>ยกเลิกการแก้ไข</button>`; } }));
  container.addEventListener('click', (async ev => {
    const b = ev.target.closest('button[data-act]'); if (!b) return;
    const row = b.closest('.sm-row'); const i = +row.dataset.i; const L = window._smWork();
    collect();
    if (b.dataset.act === 'up' && i > 0) { [L[i - 1], L[i]] = [ L[i], L[i - 1] ]; window._sm.dirty++; renderOperatingHours(); return; }
    if (b.dataset.act === 'down' && i < L.length - 1) { [L[i + 1], L[i]] = [ L[i], L[i + 1] ]; window._sm.dirty++; renderOperatingHours(); return; }
    if (b.dataset.act === 'del') { await window.deleteOperatingShift(L[i].id); }
  }));
}


// ===== รายการเว็บ (TEAM_LIST) =====
window._tl = window._tl || { work: null, dirty: 0 };
window._tlWork = function() {
  const W = window._tl;
  if (!W.work) { W.work = JSON.parse(JSON.stringify(window.loadTeamList())).map((t => ({ ...t, _orig: t.name }))); W.dirty = 0; }
  return W.work;
};
window.TEAM_SYSTEMS = [ 'K36', 'WG', 'TCG' ];
window.renderTeamList = renderTeamList;
// จุดสีเดิมในหน้านับแชท (chatcount_settings.webs) — ใช้เติมให้เว็บที่ยังไม่เคยตั้งสีในรายการเว็บ (ย้ายค่ามาครั้งแรก)
window._tlLoadCc = async function() {
  const { data, error } = await appDB.from('chatcount_settings').select('webs').eq('id', 1).maybeSingle();
  if (error) throw error;
  return data && Array.isArray(data.webs) ? data.webs : [];
};
// เติมสีให้เว็บในรายการที่ยังไม่มีช่องสี (เอาค่าเดิมจากหน้านับแชท → ค่าเริ่มต้น) · อ่านไม่ได้ = ปล่อยว่างไว้ ไม่เดา
window._tlFillEmoji = async function() {
  const L = window._tlWork();
  if (!L.some((t => t.emoji === undefined)) || window._tl.ccLoading) return false;
  window._tl.ccLoading = true;
  try {
    const cc = await window._tlLoadCc();
    window._tlWork().forEach((t => { if (t.emoji === undefined) t.emoji = window.teamEmoji(t._orig || t.name, cc); }));
    return true;
  } catch (e) {
    console.warn('[รายการเว็บ] โหลดจุดสีเดิมไม่ได้', e);
    return false;
  } finally { window._tl.ccLoading = false; }
};
function renderTeamList() {
  const container = document.getElementById('teamListContainer');
  if (!container) return;
  const list = window._tlWork();
  if (list.some((t => t.emoji === undefined)) && !window._tl.ccLoading) {
    window._tlFillEmoji().then((ok => { if (!ok) return; if (container._tlCollect) container._tlCollect(); renderTeamList(); }));
  }
  const esc = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const isAdmin = typeof window.sysIsAdmin === 'function' ? window.sysIsAdmin() : true;
  const sysOpts = cur => [ ...window.TEAM_SYSTEMS, '' ].map((v => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${v || 'ไม่ระบุ'}</option>`)).join('');
  const rows = list.map(((t, i) => `<div class="tl-row" data-i="${i}">
      <span class="tl-n">${i + 1}</span>
      ${t.emoji === undefined
        ? `<input type="text" class="tl-name tl-emo" value="" placeholder="…" title="กำลังโหลดจุดสีเดิม…" disabled>`
        : `<input type="text" class="tl-name tl-emo" data-f="emoji" value="${esc(t.emoji)}" placeholder="ไม่มี" maxlength="8" title="จุดสีประจำเว็บ — ใช้หน้าชื่อใน Discord, {สี} ในสรุปนับแชท และหน้าจัดหน้าที่ (เว้นว่าง = ไม่มีสี)" ${isAdmin ? '' : 'disabled'}>`}
      <input type="text" class="tl-name" data-f="name" value="${esc(t.name)}" placeholder="ชื่อเว็บ" ${isAdmin ? '' : 'disabled'}>
      <select class="tl-sys" data-f="system" ${isAdmin ? '' : 'disabled'}>${sysOpts(t.system)}</select>
      <input type="text" class="tl-name tl-alias" data-f="aliases" value="${esc(t.aliases || '')}" placeholder="${esc((window.TEAM_ALIAS_DEFAULTS || {})[t.name] || 'เช่น jun, j88')}" title="ตัวย่อ/ชื่อเรียกอื่น คั่นด้วยจุลภาค — ใช้จับท้ายยูสพนักงาน (odolyonjun → ${esc(t.name)}) และชื่อแบรนด์ในไฟล์ TCG" ${isAdmin ? '' : 'disabled'}>
      ${isAdmin ? `<span class="tl-act">
        <button type="button" data-act="up" title="เลื่อนขึ้น" ${i === 0 ? 'disabled' : ''}><span class="material-icons">expand_less</span></button>
        <button type="button" data-act="down" title="เลื่อนลง" ${i === list.length - 1 ? 'disabled' : ''}><span class="material-icons">expand_more</span></button>
        <button type="button" data-act="del" class="d" title="ลบเว็บ"><span class="material-icons">delete_outline</span></button>
      </span>` : ''}
    </div>`)).join('');
  container.innerHTML = `
    <style>
      .tl{font-size:12.5px;color:var(--k-tx2)}
      .tl-head,.tl-row{display:grid;grid-template-columns:24px 46px minmax(0,1fr) 84px minmax(0,1.3fr) 92px;gap:8px;align-items:center}
      .tl-emo{text-align:center;font-size:15px;padding:0 4px}
      .tl-alias{font-weight:600;font-family:ui-monospace,monospace;font-size:12px}
      .tl-head{padding:0 10px 6px;font-size:10.5px;font-weight:800;color:var(--k-mute);text-transform:uppercase}
      .tl-head span:last-child{text-align:center}
      .tl-row{padding:6px 10px;border:1px solid var(--k-line);border-radius:10px;margin-bottom:5px;background:var(--k-sunk);transition:background .15s}
      .tl-row:hover{background:var(--k-panel);border-color:var(--k-line2)}
      .tl-n{font-size:10.5px;font-weight:900;color:var(--k-mute);text-align:center}
      .tl-name,.tl-sys{height:30px;padding:0 9px;border-radius:8px;border:1px solid var(--k-line2);background:var(--k-field);color:var(--k-tx-strong);font-weight:800;font-size:12.5px;outline:none;width:100%;min-width:0}
      .tl-name:focus,.tl-sys:focus{border-color:var(--k-gold);box-shadow:0 0 0 3px rgba(232,193,90,.15)}
      .tl-act{display:inline-flex;gap:3px;justify-content:center}
      .tl-act button{width:26px;height:26px;border-radius:7px;border:1px solid var(--k-line2);background:transparent;color:var(--k-tx3);cursor:pointer;padding:0;display:inline-flex;align-items:center;justify-content:center}
      .tl-act button .material-icons{font-size:16px}
      .tl-act button:hover:not(:disabled){background:var(--k-btn-h);color:var(--k-tx-strong)}
      .tl-act button:disabled{opacity:.3;cursor:default}
      .tl-act button.d{color:var(--k-red-tx);border-color:rgba(239,68,68,.35);margin-left:3px}
      .tl-foot{display:flex;align-items:center;gap:6px;margin-top:6px;font-size:11px;color:var(--k-mute)}
      .tl-foot .material-icons{font-size:14px}
      .tl-foot.dirty{color:var(--k-amber-tx);font-weight:800}
      .tl-foot button{margin-left:auto;height:26px;padding:0 10px;border-radius:8px;border:1px solid var(--k-line2);background:transparent;color:var(--k-tx3);font-weight:800;font-size:11px;cursor:pointer;display:inline-flex;align-items:center;gap:4px}
      .tl-foot button:hover{background:var(--k-btn-h);color:var(--k-tx-strong)}
    </style>
    <div class="tl">
      ${rows ? `<div class="tl-head"><span>#</span><span title="จุดสีประจำเว็บ (เว้นว่าง = ไม่มีสี)">สี</span><span>เว็บ</span><span>ระบบ</span><span title="ตัวย่อ/ชื่อเรียกอื่น ใช้จับท้ายยูสพนักงานและแบรนด์ในไฟล์สรุปยอด">ตัวย่อ (สรุปยอด)</span><span>จัดการ</span></div>${rows}` : '<div class="sm-empty"><span class="material-icons">language</span>ยังไม่มีเว็บ — กด "+ เพิ่ม" เพื่อสร้างรายการเว็บของระบบ</div>'}
      <div class="tl-foot${window._tl.dirty ? ' dirty' : ''}"><span class="material-icons">${window._tl.dirty ? 'edit' : 'check_circle'}</span><span>${window._tl.dirty ? `มีการแก้ไข ${window._tl.dirty} รายการ ยังไม่บันทึก` : 'ค่าที่แสดงคือค่าที่ใช้อยู่'}</span>${window._tl.dirty ? '<button type="button" onclick="discardTeamList()"><span class="material-icons">undo</span>ยกเลิกการแก้ไข</button>' : ''}</div>
    </div>`;
  if (container._tlBound) return;
  container._tlBound = true;
  const collect = () => {
    const L = window._tlWork();
    container.querySelectorAll('.tl-row').forEach((row => {
      const t = L[+row.dataset.i]; if (!t) return;
      const n = row.querySelector('[data-f="name"]'), sy = row.querySelector('[data-f="system"]'), al = row.querySelector('[data-f="aliases"]'), em = row.querySelector('[data-f="emoji"]');
      if (n) t.name = n.value.trim();
      if (em) t.emoji = em.value.trim();
      if (sy) t.system = sy.value;
      if (al) t.aliases = al.value.trim();
    }));
  };
  container._tlCollect = collect;
  container.addEventListener('input', (() => { window._tl.dirty++; const ft = container.querySelector('.tl-foot'); if (ft) { ft.classList.add('dirty'); ft.innerHTML = `<span class="material-icons">edit</span><span>มีการแก้ไข ${window._tl.dirty} รายการ ยังไม่บันทึก</span><button type="button" onclick="discardTeamList()"><span class="material-icons">undo</span>ยกเลิกการแก้ไข</button>`; } }));
  container.addEventListener('click', (async ev => {
    const b = ev.target.closest('button[data-act]'); if (!b) return;
    const row = b.closest('.tl-row'); const i = +row.dataset.i; const L = window._tlWork();
    collect();
    if (b.dataset.act === 'up' && i > 0) { [L[i - 1], L[i]] = [ L[i], L[i - 1] ]; window._tl.dirty++; renderTeamList(); return; }
    if (b.dataset.act === 'down' && i < L.length - 1) { [L[i + 1], L[i]] = [ L[i], L[i + 1] ]; window._tl.dirty++; renderTeamList(); return; }
    if (b.dataset.act === 'del') {
      const t = L[i];
      const live = TEAM_LIST.includes(t.name);
      if (live) {
        const r = await Swal.fire({ icon: 'warning', title: `ลบเว็บ ${t.name}?`, html: `<div style="font-size:12.5px;text-align:left;line-height:1.7">เว็บนี้จะหายจากทุกหน้าหลังกด "บันทึก"<br>• ตารางหน้าที่/สิทธิ์ดูแลเว็บ/โควตา ที่ผูกกับเว็บนี้จะไม่ถูกแสดง (ข้อมูลเก่ายังอยู่ดูในประวัติได้)</div>`, showCancelButton: true, confirmButtonText: 'ลบ', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#dc2626' });
        if (!r.isConfirmed) return;
      }
      L.splice(i, 1); window._tl.dirty++; renderTeamList();
    }
  }));
}
window.discardTeamList = function() { window._tl.work = null; window._tl.dirty = 0; renderTeamList(); };
window.addTeam = async function() {
  if (!window.sysRequireAdmin()) return;
  const r = await Swal.fire({
    title: '<div style="font-size:15px;font-weight:900">เพิ่มเว็บ</div>',
    html: `<div style="text-align:left;font-size:12.5px;display:flex;flex-direction:column;gap:10px">
      <label>ชื่อเว็บ<br><input id="tlNewName" type="text" placeholder="เช่น AB99" autocomplete="off" style="width:100%;height:36px;padding:0 10px;border-radius:9px;border:1px solid var(--k-line2);background:var(--k-field);color:var(--k-tx-strong);font-weight:800;outline:none"></label>
      <label>จุดสี <span style="color:var(--k-mute);font-weight:600">(เว้นว่าง = ไม่มีสี)</span><br><input id="tlNewEmoji" type="text" maxlength="8" placeholder="เช่น 🟢" autocomplete="off" style="width:100%;height:36px;padding:0 10px;border-radius:9px;border:1px solid var(--k-line2);background:var(--k-field);color:var(--k-tx-strong);font-size:16px;outline:none"></label>
      <label>ระบบ<br><select id="tlNewSys" style="width:100%;height:36px;padding:0 10px;border-radius:9px;border:1px solid var(--k-line2);background:var(--k-field);color:var(--k-tx-strong);font-weight:800;outline:none">${window.TEAM_SYSTEMS.map((v => `<option value="${v}">${v}</option>`)).join('')}<option value="">ไม่ระบุ (ไม่ขึ้นในสรุปยอด)</option></select></label>
    </div>`,
    showCancelButton: true, confirmButtonText: 'เพิ่ม', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#b8901f',
    didOpen: el => setTimeout((() => el.querySelector('#tlNewName').focus()), 50),
    preConfirm: () => {
      const name = (document.getElementById('tlNewName').value || '').trim();
      if (!name) { Swal.showValidationMessage('ใส่ชื่อเว็บ'); return false; }
      if (/[\s"'<>|_]/.test(name)) { Swal.showValidationMessage('ชื่อเว็บห้ามมีช่องว่างหรือเครื่องหมาย " \' < > | _'); return false; }
      if (window._tlWork().some((t => t.name.toLowerCase() === name.toLowerCase()))) { Swal.showValidationMessage('มีเว็บนี้อยู่แล้ว'); return false; }
      return { name: name, system: document.getElementById('tlNewSys').value, emoji: (document.getElementById('tlNewEmoji').value || '').trim() };
    }
  });
  if (!r.isConfirmed || !r.value) return;
  window._tlWork().push({ ...r.value, _orig: '' }); window._tl.dirty++; renderTeamList();
};
// ---- เปลี่ยนชื่อ/ลบเว็บ → ปรับทุกที่ที่อ้างชื่อเว็บ (ตั้งค่า, ผู้ใช้, config บอท)
window._tlPropagate = async function(renames, removed, userMoves) {
  const log = [];
  const mapName = n => renames[n] !== undefined ? renames[n] : n;
  const gone = n => removed.includes(n);
  const put = async (key, obj) => { const v = JSON.stringify(obj); const { error } = await appDB.from('settings').upsert([ { key: key, value: v } ]); if (error) throw error; SETTINGS[key] = v; };
  const getJ = async key => { if (SETTINGS[key] !== undefined) { try { return JSON.parse(SETTINGS[key]); } catch (e) { return null; } } const { data } = await appDB.from('settings').select('value').eq('key', key).maybeSingle(); if (!data || !data.value) return null; try { return JSON.parse(data.value); } catch (e) { return null; } };
  // 1) users.team (หน้าที่รองอยู่ในตารางหน้าที่ ไม่ใช่คอลัมน์ของผู้ใช้)
  const upd = async (table, patch, col, val) => { try { const { error } = await appDB.from(table).update(patch).eq(col, val); if (error) console.warn('propagate', table, error.message); } catch (e) { console.warn('propagate', table, e); } };
  for (const r of Object.keys(renames)) {
    await upd('users', { team: renames[r] }, 'team', r);
    log.push(`ผู้ใช้: ${r} → ${renames[r]}`);
  }
  for (const uid of Object.keys(userMoves || {})) { await upd('users', { team: userMoves[uid] || null }, 'id', uid); }
  // 2) duty_access_matrix {username:[webs]}
  const am = await getJ('duty_access_matrix');
  if (am && typeof am === 'object') { let ch = false; Object.keys(am).forEach((u => { if (!Array.isArray(am[u])) return; const nx = [ ...new Set(am[u].map(mapName).filter((w => !gone(w)))) ]; if (nx.join('|') !== am[u].join('|')) { am[u] = nx; ch = true; } })); if (ch) { await put('duty_access_matrix', am); log.push('สิทธิ์ดูแลเว็บ'); } }
  // 3) duty_custom_roles {web:[roles]}
  const cr = await getJ('duty_custom_roles');
  if (cr && typeof cr === 'object') { let ch = false; const nx = {}; Object.keys(cr).forEach((w => { if (gone(w)) { ch = true; return; } const m = mapName(w); if (m !== w) ch = true; nx[m] = cr[w]; })); if (ch) { await put('duty_custom_roles', nx); log.push('หน้าที่ประจำเว็บ'); } }
  // 4) break_min_remain {dept:{shift:{web:n}}}
  const mr = await getJ('break_min_remain');
  if (mr && typeof mr === 'object') { let ch = false; Object.keys(mr).forEach((d => Object.keys(mr[d] || {}).forEach((sh => { const o = mr[d][sh] || {}; const nx = {}; Object.keys(o).forEach((w => { if (gone(w)) { ch = true; return; } const m = mapName(w); if (m !== w) ch = true; nx[m] = o[w]; })); mr[d][sh] = nx; })))); if (ch) { await put('break_min_remain', mr); log.push('เฝ้าขั้นต่ำ'); } }
  // 5) break_web_groups {dept:{shift:[[webs]]}} (รูปแบบผ่าน _wgNormalize)
  const wg = await getJ('break_web_groups');
  if (wg && typeof wg === 'object') { let ch = false; const walk = o => { Object.keys(o).forEach((k => { const v = o[k]; if (Array.isArray(v)) { o[k] = v.map((g => Array.isArray(g) ? [ ...new Set(g.map(mapName).filter((w => !gone(w)))) ] : g)).filter((g => !Array.isArray(g) || g.length > 1)); if (JSON.stringify(o[k]) !== JSON.stringify(v)) ch = true; } else if (v && typeof v === 'object') walk(v); })); }; walk(wg); if (ch) { await put('break_web_groups', wg); log.push('กลุ่มเว็บร่วมพัก'); } }
  // 6) roster_quota_<dept>_<shift> {web:{min,target}}
  const { data: qk } = await appDB.from('settings').select('key,value').like('key', 'roster_quota_%');
  for (const row of qk || []) { let o; try { o = JSON.parse(row.value); } catch (e) { continue; } if (!o || typeof o !== 'object') continue; let ch = false; const nx = {}; Object.keys(o).forEach((w => { if (gone(w)) { ch = true; return; } const m = mapName(w); if (m !== w) ch = true; nx[m] = o[w]; })); if (ch) await put(row.key, nx); }
  // 7) roster_tabs[].hide
  const rt = await getJ('roster_tabs');
  if (Array.isArray(rt)) { let ch = false; rt.forEach((t => { if (!Array.isArray(t.hide)) return; const nx = [ ...new Set(t.hide.map(mapName).filter((w => !gone(w)))) ]; if (nx.join('|') !== t.hide.join('|')) { t.hide = nx; ch = true; } })); if (ch) await put('roster_tabs', rt); }
  // 8) od_form_config: webs[{name,color}], promos{web}, odol.promos{web}  (บอท OD อ่านจากนี่)
  try {
    const { data: od } = await appDB.from('settings').select('value').eq('key', 'od_form_config').maybeSingle();
    if (od && od.value) {
      const cfg = typeof od.value === 'string' ? JSON.parse(od.value) : od.value;
      const names = TEAM_LIST;
      const oldWebs = Array.isArray(cfg.webs) ? cfg.webs : [];
      const pick = (n) => { const o = n; const src = Object.keys(renames).find((k => renames[k] === n)) || n; return oldWebs.find((w => String(w.name).toLowerCase() === src.toLowerCase() || String(w.name).toLowerCase() === o.toLowerCase())); };
      cfg.webs = names.map((n => { const h = pick(n); return { name: n, color: h && h.color || '#2481cc' }; }));
      const remap = o => { if (!o || typeof o !== 'object') return o; const nx = {}; Object.keys(o).forEach((w => { if (gone(w)) return; nx[mapName(w)] = o[w]; })); names.forEach((n => { if (!nx[n]) { const k = Object.keys(nx).find((x => x.toLowerCase() === n.toLowerCase())); nx[n] = k ? nx[k] : []; } })); return nx; };
      cfg.promos = remap(cfg.promos || {});
      if (cfg.odol && cfg.odol.promos) cfg.odol.promos = remap(cfg.odol.promos);
      await appDB.from('settings').upsert([ { key: 'od_form_config', value: JSON.stringify(cfg) } ]);
      log.push('OD Form Bot');
    }
  } catch (e) { console.warn('propagate od_form_config', e); }
  // 9) chatcount_settings.webs [{name,emoji}]  (บอทนับแชทอ่านจากนี่)
  try {
    const { data: cc } = await appDB.from('chatcount_settings').select('webs').eq('id', 1).maybeSingle();
    if (cc) {
      const old = Array.isArray(cc.webs) ? cc.webs.map((w => typeof w === 'string' ? { name: w } : w)) : [];
      // สีมาจากรายการเว็บ (ตั้งค่าระบบ) — สำเนานี้เก็บไว้ให้ระบบ/บอทรุ่นเก่าที่ยังอ่านจากหน้านับแชท
      const webs = TEAM_LIST.map((n => { const src = Object.keys(renames).find((k => renames[k] === n)) || n; const h = old.find((w => String(w.name).toLowerCase() === src.toLowerCase() || String(w.name).toLowerCase() === n.toLowerCase())); const d = (window.TEAM_DEFS || []).find((t => t.name === n)); return { name: n, emoji: d && d.emoji !== undefined ? d.emoji : (h && h.emoji || '') }; }));
      await appDB.from('chatcount_settings').update({ webs: webs }).eq('id', 1);
      log.push('บอทนับแชท');
    }
  } catch (e) { console.warn('propagate chatcount_settings', e); }
  // 10) ตารางหน้าที่ วันนี้และอนาคต (duty_roster_<dept>_<date>_<shift> = {web:[คน]}) — เปลี่ยนชื่อเท่านั้น (ลบ = ปล่อยไว้เป็นประวัติ)
  if (Object.keys(renames).length) {
    const today = (() => { const d = new Date; return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); })();
    const { data: rk } = await appDB.from('settings').select('key,value').like('key', 'duty_roster_%');
    let n = 0;
    for (const row of rk || []) {
      const m = /^duty_roster_.+_(\d{4}-\d{2}-\d{2})_/.exec(row.key); if (!m || m[1] < today) continue;
      let o; try { o = JSON.parse(row.value); } catch (e) { continue; } if (!o || typeof o !== 'object' || Array.isArray(o)) continue;
      let ch = false; const nx = {}; Object.keys(o).forEach((w => { const t = mapName(w); if (t !== w) ch = true; nx[t] = o[w]; }));
      if (ch) { await put(row.key, nx); n++; }
    }
    if (n) log.push(`ตารางหน้าที่ ${n} รายการ`);
    // การจองเวลาพัก วันนี้และอนาคต
    for (const r of Object.keys(renames)) { try { await appDB.from('schedules').update({ team: renames[r] }).eq('team', r).gte('work_date', today); } catch (e) { console.warn('propagate schedules', e); } }
    // หมวดเว็บในคลังรูป / กลุ่ม Telegram / ชีท
    for (const r of Object.keys(renames)) {
      try { await appDB.from('image_gallery').update({ category: renames[r] }).eq('category', r); } catch (e) {}
      try { await appDB.from('telegram_links').update({ category: renames[r] }).eq('category', r); } catch (e) {}
      try { await appDB.from('sheets').update({ group_name: renames[r] }).eq('group_name', r); } catch (e) {}
    }
    log.push('คลังรูป/Telegram/ชีท');
  }
  // 11) โลโก้เว็บในสรุปยอด {web:url}
  const lg = await getJ('summary_web_logos');
  if (lg && typeof lg === 'object') { let ch = false; const nx = {}; Object.keys(lg).forEach((w => { if (gone(w)) { ch = true; return; } const t = mapName(w); if (t !== w) ch = true; nx[t] = lg[w]; })); if (ch) { await put('summary_web_logos', nx); window.summaryWebLogos = nx; } }
  // 12) คีย์เก่าที่เลิกใช้
  try { await appDB.from('settings').delete().eq('key', 'summary_web_systems'); delete SETTINGS.summary_web_systems; } catch (e) {}
  if (typeof window.clearSettingCache === 'function') window.clearSettingCache();
  return log;
};

window.saveTeamList = async function() {
  if (!window.sysRequireAdmin()) return;
  const c = document.getElementById('teamListContainer');
  if (c && c._tlCollect) c._tlCollect();
  await window._tlFillEmoji();                       // เว็บที่ยังไม่มีสี → เติมจากค่าเดิมก่อนบันทึก (อ่านไม่ได้ = ไม่ใส่ช่องสี ระบบใช้ค่าเดิมต่อ)
  const L = window._tlWork();
  const names = L.map((t => t.name.trim()));
  if (names.some((n => !n))) return Swal.fire('ชื่อว่าง', 'มีเว็บที่ยังไม่มีชื่อ', 'warning');
  const dup = names.find(((n, i) => names.findIndex((x => x.toLowerCase() === n.toLowerCase())) !== i));
  if (dup) return Swal.fire('ชื่อซ้ำ', `เว็บ "${dup}" มีมากกว่า 1 รายการ`, 'warning');
  const bad = names.find((n => /[\s"'<>|_]/.test(n)));
  if (bad) return Swal.fire('ชื่อใช้ไม่ได้', `"${bad}" ห้ามมีช่องว่างหรือเครื่องหมาย " ' < > | _`, 'warning');
  // เปลี่ยนชื่อ / ลบ
  const renames = {}; L.forEach((t => { if (t._orig && t._orig !== t.name.trim()) renames[t._orig] = t.name.trim(); }));
  const kept = new Set(L.map((t => t._orig)).filter(Boolean));
  const removed = (window.TEAM_DEFS || []).map((t => t.name)).filter((n => !kept.has(n)));
  const esc = v => window.escapeHtml ? window.escapeHtml(v) : String(v ?? '');
  const userMoves = {};
  if (removed.length) {
    const users = (window.GLOBAL_USER_LIST || []).filter((u => removed.includes(u.team)));
    const remain = names.filter((n => !removed.includes(n)));
    const opts = remain.map((n => `<option value="${esc(n)}">${esc(n)}</option>`)).join('');
    const rows = users.map((u => `<div style="display:flex;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid var(--k-line)"><b style="flex:1;color:var(--k-tx-strong)">${esc(u.username)}</b><small style="color:var(--k-mute)">${esc(u.team)}</small><select class="tlUserTo" data-uid="${esc(u.id)}" style="height:30px;padding:0 8px;border-radius:8px;border:1px solid var(--k-line2);background:var(--k-field);color:var(--k-tx-strong);font-weight:800"><option value="">— ไม่มีเว็บหลัก —</option>${opts}</select></div>`)).join('');
    const r = await Swal.fire({
      icon: 'warning',
      title: `ลบเว็บ ${removed.join(', ')}?`,
      html: `<div style="text-align:left;font-size:12.5px;line-height:1.7">
        <div>จะถูกเอาออกจาก: สิทธิ์ดูแลเว็บ · หน้าที่ประจำเว็บ · เพดานพัก/กลุ่มเว็บ · โควตาจัดหน้าที่ · แท็บจัดหน้าที่ · OD Form Bot · บอทนับแชท<br><span style="color:var(--k-mute)">ตารางหน้าที่/ประวัติเก่ายังอยู่ ดูย้อนหลังได้</span></div>
        ${users.length ? `<div style="margin-top:10px;font-weight:800">พนักงานที่มีเว็บหลักเป็นเว็บนี้ (${users.length} คน) — ย้ายไปเว็บไหน:</div><div style="max-height:40vh;overflow:auto;margin-top:4px">${rows}</div>` : '<div style="margin-top:8px;color:var(--k-mute)">ไม่มีพนักงานที่ใช้เว็บนี้เป็นเว็บหลัก</div>'}
      </div>`,
      width: Math.min(560, window.innerWidth - 24),
      showCancelButton: true, confirmButtonText: 'ลบและบันทึก', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#dc2626',
      preConfirm: () => { const o = {}; Swal.getPopup().querySelectorAll('.tlUserTo').forEach((sel => { o[sel.dataset.uid] = sel.value; })); return o; }
    });
    if (!r.isConfirmed) return;
    Object.assign(userMoves, r.value || {});
  }
  Swal.fire({ title: 'กำลังบันทึก…', didOpen: () => Swal.showLoading(), allowOutsideClick: false });
  const value = JSON.stringify(L.map((t => { const o = { name: t.name.trim(), system: t.system || '', aliases: String(t.aliases || '').trim() }; if (t.emoji !== undefined) o.emoji = String(t.emoji || '').trim(); return o; })));
  const { error } = await appDB.from('settings').upsert([ { key: 'team_list', value: value } ]);
  if (error) return Swal.fire('บันทึกไม่สำเร็จ', error.message, 'error');
  SETTINGS.team_list = value;
  window.loadTeamList();
  let touched = [];
  try { touched = await window._tlPropagate(renames, removed, userMoves); } catch (e) { console.error('propagate', e); Swal.fire('บันทึกรายการเว็บแล้ว แต่ปรับส่วนอื่นไม่ครบ', e.message || String(e), 'warning'); }
  try { await appDB.from('system_logs').insert([ { action_type: 'ตั้งค่ารายการเว็บ', performed_by: window.currentUser?.username || 'admin', target_details: names.join(', ') + (Object.keys(renames).length ? ` · เปลี่ยนชื่อ ${Object.keys(renames).map((k => k + '→' + renames[k])).join(', ')}` : '') + (removed.length ? ` · ลบ ${removed.join(', ')}` : '') } ]); } catch (e) {}
  if (typeof window.fetchUsers === 'function' && (removed.length || Object.keys(renames).length)) { try { await window.fetchUsers(true); } catch (e) {} }
  window._tl.work = null; window._tl.dirty = 0;
  window.teamsChanged();
  Swal.fire({ icon: 'success', title: 'บันทึกรายการเว็บแล้ว', text: touched.length ? `ปรับให้แล้ว: ${touched.join(', ')}` : 'มีผลทุกหน้าทันที', timer: 2200, showConfirmButton: false });
};

window.discardOperatingShifts = function() {
  window._sm.work = null; window._sm.dirty = 0;
  renderOperatingHours();
};

async function addOperatingShift() {
  if (!window.sysRequireAdmin()) return;
  const COLORS = [ '#f59e0b', '#38bdf8', '#a78bfa', '#34d399', '#f472b6', '#fb7185', '#60a5fa', '#f97316', '#2dd4bf', '#e8c15a' ];
  const ICONS = [ 'wb_sunny', 'wb_twilight', 'cloud', 'dark_mode', 'bedtime', 'schedule', 'nightlight', 'light_mode', 'brightness_5', 'brightness_3', 'alarm', 'work' ];
  const r = await Swal.fire({
    title: '<div class="smx-t"><span class="material-icons">add_circle</span>เพิ่มกะใหม่</div>',
    html: `<style>
      .smx{text-align:left;font-size:12.5px;color:var(--k-tx2);display:flex;flex-direction:column;gap:14px}
      .smx-t{display:flex;align-items:center;gap:8px;font-size:16px;font-weight:900;color:var(--k-tx-strong)}
      .smx-t .material-icons{color:var(--k-gold);font-size:22px}
      .smx-prev{position:relative;overflow:hidden;display:flex;align-items:center;gap:14px;padding:16px 18px;border:1px solid color-mix(in srgb,var(--c,#34d399) 40%,var(--k-line));border-radius:16px;background:linear-gradient(135deg,color-mix(in srgb,var(--c,#34d399) 22%,var(--k-sunk)),var(--k-sunk) 70%)}
      .smx-prev::after{content:'';position:absolute;right:-30px;top:-30px;width:120px;height:120px;border-radius:50%;background:color-mix(in srgb,var(--c,#34d399) 18%,transparent);filter:blur(10px)}
      .smx-prev .ic{width:52px;height:52px;border-radius:14px;display:inline-flex;align-items:center;justify-content:center;color:#fff;background:var(--c,#34d399);box-shadow:0 6px 18px color-mix(in srgb,var(--c,#34d399) 45%,transparent);flex:none}
      .smx-prev .ic .material-icons{font-size:28px}
      .smx-prev b{display:block;font-size:17px;color:var(--k-tx-strong);line-height:1.2}
      .smx-prev small{display:inline-flex;align-items:center;gap:4px;color:var(--k-tx3);font-weight:800;font-size:12px;margin-top:3px}
      .smx-prev small .material-icons{font-size:14px}
      .smx-prev .tag{position:relative;margin-left:auto;font-size:10px;font-weight:900;color:var(--k-mute);border:1px solid var(--k-line2);padding:3px 9px;border-radius:999px;background:var(--k-panel)}
      .smx-sec{display:flex;flex-direction:column;gap:12px;padding:14px;border:1px solid var(--k-line);border-radius:14px;background:var(--k-panel2)}
      .smx-l{display:flex;align-items:center;gap:5px;font-size:11px;font-weight:800;color:var(--k-tx3);margin-bottom:6px}
      .smx-l .material-icons{font-size:14px;color:var(--k-gold)}
      .smx-in{width:100%;height:40px;padding:0 12px;border-radius:11px;border:1px solid var(--k-line2);background:var(--k-field);color:var(--k-tx-strong);font-weight:800;font-size:13.5px;outline:none;transition:border-color .15s,box-shadow .15s}
      .smx-in:focus{border-color:var(--k-gold);box-shadow:0 0 0 3px rgba(232,193,90,.15)}
      .smx-g2{display:grid;grid-template-columns:1fr 1fr;gap:10px}
      .smx-chips{display:flex;flex-wrap:wrap;gap:8px}
      .smx-c{position:relative;width:30px;height:30px;border-radius:999px;border:0;cursor:pointer;padding:0;transition:transform .12s;box-shadow:inset 0 0 0 2px rgba(0,0,0,.25)}
      .smx-c:hover{transform:scale(1.12)}
      .smx-c.on{box-shadow:0 0 0 2px var(--k-panel2),0 0 0 4px var(--k-gold)}
      .smx-c.on::after{content:'';position:absolute;left:10px;top:7px;width:7px;height:12px;border:solid #111;border-width:0 3px 3px 0;transform:rotate(45deg)}
      .smx-ig{display:grid;grid-template-columns:repeat(6,1fr);gap:8px}
      .smx-i{height:40px;border-radius:11px;border:1px solid var(--k-line2);background:var(--k-field);color:var(--k-tx3);cursor:pointer;padding:0;display:inline-flex;align-items:center;justify-content:center;transition:background .12s,color .12s,border-color .12s}
      .smx-i .material-icons{font-size:21px}
      .smx-i:hover{background:var(--k-btn-h);color:var(--k-tx-strong)}
      .smx-i.on{border-color:var(--k-gold);color:var(--k-gold);background:rgba(232,193,90,.14);box-shadow:0 0 0 1px var(--k-gold) inset}
      .smx-note{display:flex;gap:7px;align-items:flex-start;font-size:11px;color:var(--k-mute);line-height:1.55}
      .smx-note .material-icons{font-size:14px;flex:none;margin-top:1px;color:var(--k-gold)}
    </style>
    <div class="smx">
      <div class="smx-prev" id="smxPrev"><span class="ic"><span class="material-icons" id="smxPrevIc">schedule</span></span><div><b id="smxPrevName">กะใหม่</b><small><span class="material-icons">schedule</span><span id="smxPrevTime">--:-- → --:--</span></small></div><span class="tag">พรีวิว</span></div>
      <div class="smx-sec">
        <div><label class="smx-l" for="smNewLabel"><span class="material-icons">badge</span>ชื่อกะ</label><input id="smNewLabel" type="text" class="smx-in" placeholder="เช่น กะบ่าย" autocomplete="off"></div>
        <div class="smx-g2">
          <div><label class="smx-l" for="smNewOpen"><span class="material-icons">login</span>เข้างาน</label><input id="smNewOpen" type="time" class="smx-in"></div>
          <div><label class="smx-l" for="smNewClose"><span class="material-icons">logout</span>เลิกงาน</label><input id="smNewClose" type="time" class="smx-in"></div>
        </div>
      </div>
      <div class="smx-sec">
        <div><span class="smx-l"><span class="material-icons">palette</span>สีประจำกะ</span><div class="smx-chips" id="smxColors">${COLORS.map(((c, i) => `<button type="button" class="smx-c${i === 3 ? ' on' : ''}" data-c="${c}" style="background:${c}" title="${c}"></button>`)).join('')}</div><input id="smNewColor" type="hidden" value="${COLORS[3]}"></div>
        <div><span class="smx-l"><span class="material-icons">emoji_objects</span>ไอคอน</span><div class="smx-ig" id="smxIcons">${ICONS.map(((ic, i) => `<button type="button" class="smx-i${i === 5 ? ' on' : ''}" data-i="${ic}" title="${ic}"><span class="material-icons">${ic}</span></button>`)).join('')}</div><input id="smNewIcon" type="hidden" value="schedule"></div>
      </div>
      <div class="smx-note"><span class="material-icons">info</span><span>เพิ่มแล้วกด "บันทึก" ที่แผงเพื่อให้มีผลทุกหน้า · รอบเวลาพักและสิทธิ์ไปตั้งต่อที่แผงของมัน</span></div>
    </div>`,
    width: Math.min(500, window.innerWidth - 24),
    showCancelButton: true, confirmButtonText: 'เพิ่มกะ', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#b8901f', cancelButtonColor: '#475569',
    customClass: { popup: 'rounded-3xl border border-slate-700' },
    didOpen: el => {
      const $ = id => el.querySelector('#' + id);
      const upd = () => {
        const lb = ($('smNewLabel').value || '').trim();
        $('smxPrevName').textContent = lb || 'กะใหม่';
        const o = $('smNewOpen').value, c = $('smNewClose').value;
        $('smxPrevTime').textContent = `${o || '--:--'} → ${c || '--:--'}`;
        $('smxPrev').style.setProperty('--c', $('smNewColor').value);
        $('smxPrevIc').textContent = $('smNewIcon').value;
      };
      el.addEventListener('input', upd);
      $('smxColors').addEventListener('click', (ev => { const b = ev.target.closest('.smx-c'); if (!b) return; el.querySelectorAll('.smx-c').forEach((x => x.classList.toggle('on', x === b))); $('smNewColor').value = b.dataset.c; upd(); }));
      $('smxIcons').addEventListener('click', (ev => { const b = ev.target.closest('.smx-i'); if (!b) return; el.querySelectorAll('.smx-i').forEach((x => x.classList.toggle('on', x === b))); $('smNewIcon').value = b.dataset.i; upd(); }));
      setTimeout((() => $('smNewLabel').focus()), 50);
    },
    preConfirm: () => {
      const label = (document.getElementById('smNewLabel').value || '').trim();
      // รหัสภายใน = ชื่อกะตัดคำว่า "กะ" และช่องว่าง/เครื่องหมายออก (ชื่อแสดงเปลี่ยนได้ภายหลัง รหัสไม่เปลี่ยน)
      const suf = label.replace(/^กะ\s*/, '').replace(/[\s:'"<>|_]/g, '');
      const open = document.getElementById('smNewOpen').value, close = document.getElementById('smNewClose').value;
      if (!label) { Swal.showValidationMessage('ใส่ชื่อกะ'); return false; }
      if (!suf) { Swal.showValidationMessage('ชื่อกะต้องมีตัวอักษรนอกจากคำว่า "กะ"'); return false; }
      if (window._smWork().some((s => s.id === 'กะ' + suf))) { Swal.showValidationMessage('มีกะชื่อนี้อยู่แล้ว'); return false; }
      if (!open || !close) { Swal.showValidationMessage('ใส่เวลาเข้า-เลิกงานให้ครบ'); return false; }
      return { label: label, suf: suf, open: open, close: close, color: document.getElementById('smNewColor').value, icon: (document.getElementById('smNewIcon').value || 'schedule').trim() };
    }
  });
  if (!r.isConfirmed || !r.value) return;
  const v = r.value;
  const L = window._smWork();
  L.push({ id: 'กะ' + v.suf, label: v.label, short: v.suf, order: L.length + 1, color: v.color, icon: v.icon, open: v.open, close: v.close, night: false, pages: {}, active: true });
  window._sm.dirty++;
  renderOperatingHours();
}

async function deleteOperatingShift(id) {
  if (!window.sysRequireAdmin()) return;
  const s = window.getShiftById(id) || window._smWork().find((x => x.id === id));
  if (!s) return;
  const L = window._smWork();
  const idx = L.findIndex((x => x.id === id));
  const isNew = !window.getShiftById(id);
  if (isNew) { L.splice(idx, 1); window._sm.dirty++; renderOperatingHours(); return; }
  if (L.filter((x => x.id !== id)).length === 0) return Swal.fire('ลบไม่ได้', 'ต้องมีอย่างน้อย 1 กะ', 'warning');
  const users = (Array.isArray(window.GLOBAL_USER_LIST) ? window.GLOBAL_USER_LIST : []).filter((u => u.allowed_shift === id));
  const others = L.filter((x => x.id !== id && x.active));
  const esc = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const r = await Swal.fire({
    title: `<div style="font-size:15px;font-weight:900">ลบ ${esc(s.label)}?</div>`,
    html: `<div style="text-align:left;font-size:12.5px">
      ${users.length ? `<div style="font-weight:900;color:var(--k-amber-tx);margin-bottom:6px">มีพนักงาน ${users.length} คนอยู่กะนี้ — เลือกว่าจะย้ายใครไปกะไหน หรือลบออกจากระบบ</div>
      <div style="display:flex;gap:6px;align-items:center;margin-bottom:6px;font-size:11.5px"><span style="color:var(--k-mute)">ตั้งทุกคน:</span><select id="smAllTo" style="height:28px;padding:0 8px;border-radius:7px;border:1px solid var(--k-line2);background:var(--k-field);color:var(--k-tx-strong);font-weight:800"><option value="">-- เลือก --</option>${others.map((o => `<option value="${esc(o.id)}">ย้ายไป ${esc(o.label)}</option>`)).join('')}<option value="__del__">ลบออกจากระบบ</option></select></div>
      <div style="max-height:40vh;overflow:auto;border:1px solid var(--k-line);border-radius:10px">${users.map((u => `<div style="display:flex;align-items:center;gap:8px;padding:6px 10px;border-bottom:1px solid var(--k-line)"><b style="flex:1;color:var(--k-tx-strong)">${esc(u.username)}</b><span style="font-size:10.5px;color:var(--k-mute)">${esc(u.department || '')}</span><select class="smUserTo" data-uid="${esc(String(u.id))}" style="height:26px;padding:0 6px;border-radius:6px;border:1px solid var(--k-line2);background:var(--k-field);color:var(--k-tx-strong);font-weight:800;font-size:11.5px"><option value="">-- เลือก --</option>${others.map((o => `<option value="${esc(o.id)}">ย้ายไป ${esc(o.label)}</option>`)).join('')}<option value="__del__">ลบออกจากระบบ</option></select></div>`)).join('')}</div>` : '<div style="color:var(--k-mute);margin-bottom:6px">ไม่มีพนักงานอยู่กะนี้</div>'}
      <div style="margin-top:10px;font-size:11.5px;color:var(--k-tx3);line-height:1.6">
        • ข้อมูลเก่าของกะนี้ (การจองพัก, ตารางหน้าที่, วันหยุด) <b>เก็บไว้ดูในประวัติ</b><br>
        • การตั้งค่าที่ผูกกับกะนี้ (รอบเวลาพัก, เพดานพัก, จำนวนคนต่อเว็บ, เวลาเข้า-เลิกงาน) จะถูกลบ
      </div>
    </div>`,
    width: Math.min(560, window.innerWidth - 24), background: '#0b1120',
    showCancelButton: true, confirmButtonText: 'ลบกะนี้', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#dc2626', cancelButtonColor: '#475569',
    customClass: { popup: 'rounded-3xl border border-slate-700' },
    didOpen: (el) => { const a = el.querySelector('#smAllTo'); if (a) a.addEventListener('change', (() => { el.querySelectorAll('.smUserTo').forEach((x => { x.value = a.value; })); })); },
    preConfirm: () => {
      const moves = [ ...Swal.getPopup().querySelectorAll('.smUserTo') ].map((x => ({ uid: x.dataset.uid, to: x.value })));
      if (moves.some((m => !m.to))) { Swal.showValidationMessage('เลือกให้ครบทุกคนก่อน'); return false; }
      return moves;
    }
  });
  if (!r.isConfirmed) return;
  const moves = r.value || [];
  Swal.fire({ title: 'กำลังลบกะ...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  try {
    // 1. พนักงาน
    const delIds = moves.filter((m => m.to === '__del__')).map((m => m.uid));
    for (const m of moves.filter((m => m.to !== '__del__'))) { const { error } = await appDB.from('users').update({ allowed_shift: m.to }).eq('id', m.uid); if (error) throw error; }
    if (delIds.length) { const { error } = await appDB.from('users').delete().in('id', delIds); if (error) throw error; }
    // 2. การตั้งค่าที่ผูกกับกะ
    const suf = window.shiftSuffix(id);
    const delKeys = [ `open_time_${suf}`, `close_time_${suf}`, `quota_total_${suf}` ];
    const { data: qk } = await appDB.from('settings').select('key').like('key', `roster_quota_%_${id}`);
    (qk || []).forEach((x => delKeys.push(x.key)));
    // เวลา/โควตาวันหยุดของกะนี้ในทุกแผนก (<dept>_start_<id> ฯลฯ และคีย์เดิม M/A/N)
    const lvL = ({ 'กะเช้า': 'M', 'กะกลาง': 'A', 'กะดึก': 'N' })[id];
    const lvSuffixes = lvL ? [ `start${lvL}`, `end${lvL}`, `quota_${lvL.toLowerCase()}` ] : [ `start_${id}`, `end_${id}`, `quota_${id}` ];
    Object.keys(SETTINGS || {}).forEach((k => { if (lvSuffixes.some((sx => k.endsWith('_' + sx)))) delKeys.push(k); }));
    const ups = [];
    const stripShift = (key) => { try { const o = JSON.parse(SETTINGS[key] || 'null'); if (!o || typeof o !== 'object') return; let ch = false; Object.keys(o).forEach((d => { if (o[d] && typeof o[d] === 'object' && id in o[d]) { delete o[d][id]; ch = true; } })); if (ch) { ups.push({ key: key, value: JSON.stringify(o) }); SETTINGS[key] = JSON.stringify(o); } } catch (e) {} };
    [ 'custom_time_slots', 'break_min_remain', 'break_web_groups' ].forEach(stripShift);
    // 3. รายการกะ
    L.splice(L.findIndex((x => x.id === id)), 1);
    ups.push({ key: 'shifts', value: JSON.stringify(L.map(((x, i) => ({ id: x.id, label: x.label, short: x.short, order: i + 1, color: x.color, icon: x.icon, active: x.active !== false })))) });
    const { error: e1 } = await appDB.from('settings').delete().in('key', delKeys); if (e1) throw e1;
    const { error: e2 } = await appDB.from('settings').upsert(ups); if (e2) throw e2;
    delKeys.forEach((k => delete SETTINGS[k]));
    SETTINGS.shifts = ups[ups.length - 1].value;
    try { await appDB.from('system_logs').insert([ { action_type: 'ตั้งค่ากะการทำงาน', performed_by: window.currentUser?.username || 'admin', target_details: `ลบกะ ${s.label} (${id}) · ย้าย ${moves.length - delIds.length} คน · ลบ ${delIds.length} คน` } ]); } catch (e) {}
    window._sm.work = null; window._sm.dirty = 0;
    if (typeof window.fetchUsers === 'function') await window.fetchUsers();
    window.shiftsChanged();
    Swal.fire({ icon: 'success', title: `ลบ ${s.label} แล้ว`, timer: 1400, showConfirmButton: false });
  } catch (e) { Swal.fire('ลบไม่สำเร็จ', e.message || String(e), 'error'); }
}

async function saveTimeSettings() {
  if (!window.sysRequireAdmin()) return;
  const container = document.getElementById('operatingTimeContainer');
  if (container && container._smCollect) container._smCollect();
  const L = window._smWork();
  for (const s of L) {
    if (!s.label) return Swal.fire('ชื่อว่าง', `กะ ${s.id} ยังไม่มีชื่อ`, 'warning');
    if (!s.open || !s.close) return Swal.fire('เวลาไม่ครบ', `${s.label} ยังใส่เวลาเข้า/เลิกงานไม่ครบ`, 'warning');
  }
  const ups = [ { key: 'shifts', value: JSON.stringify(L.map(((x, i) => ({ id: x.id, label: x.label, short: x.short, order: i + 1, color: x.color, icon: x.icon, active: x.active !== false })))) } ];
  L.forEach((s => { const suf = window.shiftSuffix(s.id); ups.push({ key: `open_time_${suf}`, value: s.open }); ups.push({ key: `close_time_${suf}`, value: s.close }); }));
  const { error } = await appDB.from('settings').upsert(ups);
  if (error) return Swal.fire('บันทึกไม่สำเร็จ', error.message, 'error');
  ups.forEach((u => { SETTINGS[u.key] = u.value; }));
  try { await appDB.from('system_logs').insert([ { action_type: 'ตั้งค่ากะการทำงาน', performed_by: window.currentUser?.username || 'admin', target_details: `บันทึกกะ: ${L.map((x => `${x.label} ${x.open}-${x.close}`)).join(', ')}` } ]); } catch (e) {}
  window._sm.work = null; window._sm.dirty = 0;
  window.shiftsChanged();
  Swal.fire({ icon: 'success', title: 'บันทึกกะการทำงานแล้ว', text: 'มีผลทุกหน้าทันที', timer: 1500, showConfirmButton: false });
}

async function saveDailyLimit() {
  if (!window.sysRequireAdmin()) return;
  const dailyVal = String(parseInt(document.getElementById('dailyLimitInput').value, 10) || '');
  if (!dailyVal || +dailyVal < 1 || +dailyVal > 50) return Swal.fire('ค่าไม่ถูกต้อง', 'จำนวนครั้งต่อวันต้องเป็นเลข 1–50', 'warning');
  const gEl = document.getElementById('gapValueInput'), uEl = document.getElementById('gapUnitInput');
  const gapMin = gEl ? Math.max(0, (parseInt(gEl.value) || 0) * (uEl && uEl.value === 'hour' ? 60 : 1)) : 0;
  const {error: lErr} = await appDB.from('settings').upsert([ {
    key: 'daily_limit',
    value: dailyVal
  }, {
    key: 'break_gap_min',
    value: String(gapMin)
  } ]);
  if (lErr) return Swal.fire('บันทึกไม่สำเร็จ', lErr.message, 'error');
  SETTINGS.daily_limit = parseInt(dailyVal);
  SETTINGS.break_gap_min = String(gapMin);
  if (document.getElementById('limitDisplay')) document.getElementById('limitDisplay').innerText = dailyVal;
  Swal.fire('Saved', '', 'success');
}

window.populateAdminDeptSelects = function() {
  const newDeptSelect = document.getElementById('newDept');
  if (newDeptSelect) { const keep = newDeptSelect.value; newDeptSelect.innerHTML = window.deptOptionsHtml({}); if (keep && window.isDeptId(keep)) newDeptSelect.value = keep; }
  const filterUserDept = document.getElementById('filterUserDept');
  if (filterUserDept) {
    const currentVal = filterUserDept.value;
    filterUserDept.innerHTML = window.deptOptionsHtml({ all: 'ทุกแผนก' });
    filterUserDept.value = currentVal && (currentVal === 'all' || window.isDeptId(currentVal)) ? currentVal : 'all';
  }
  if (typeof window.populateClearScheduleDept === 'function') window.populateClearScheduleDept();
};

async function addUsersBulk() {
  if (!window.sysRequireAdmin()) return;
  const text = document.getElementById('newUsersArea').value.trim();
  const s = document.getElementById('newAllowedShift').value;
  const tm = document.getElementById('newTeam').value;
  const cType = document.getElementById('newCheckType').value;
  const dept = document.getElementById('newDept').value;
  if (!text) return;
  const names = text.split('\n').map((n => n.trim())).filter((n => n));
  const discordId = (document.getElementById('newDiscordId')?.value || '').trim();
  const telegramId = (document.getElementById('newTelegramId')?.value || '').trim();
  // ID เป็นของคนเดียว → เพิ่มหลายชื่อพร้อมกันแล้วใส่ ID = ทุกคนได้ ID เดียวกัน (ซ้ำ)
  if ((discordId || telegramId) && names.length > 1) return Swal.fire('ID ซ้ำกัน', 'ใส่ Discord ID / Telegram ID ได้เฉพาะตอนเพิ่มทีละ 1 คน — เพิ่มหลายคนให้เว้นว่างไว้ แล้วค่อยใส่ ID ทีละคน', 'warning');
  const lows = names.map((n => n.toLowerCase()));
  const have = new Set(GLOBAL_USER_LIST.map((u => String(u.username || '').toLowerCase())));
  const dupNames = [ ...new Set(names.filter(((n, i) => have.has(lows[i]) || lows.indexOf(lows[i]) !== i))) ];
  if (dupNames.length) return Swal.fire('ชื่อซ้ำ', `ชื่อนี้มีอยู่แล้วหรือใส่ซ้ำกัน: ${window.escapeHtml(dupNames.join(', '))}`, 'warning');
  const dup = await window.k36IdDupMessage({ discord_id: discordId, telegram_id: telegramId }, null);
  if (dup) return Swal.fire('ID ซ้ำกับพนักงานคนอื่น', dup, 'warning');
  Swal.fire({
    title: 'กำลังบันทึก...',
    didOpen: () => Swal.showLoading()
  });
  const newTag = (document.getElementById('newTag')?.value || '').trim();
  const {error: error} = await appDB.from('users').insert(names.map((n => ({
    username: n,
    allowed_shift: s,
    team: tm || null,
    role: 'staff',
    check_type: cType,
    department: dept,
    discord_id: discordId || null,
    telegram_id: telegramId || null,
    tag: newTag || null
  }))));
  if (!error) {
    document.getElementById('newUsersArea').value = '';
    if (document.getElementById('newDiscordId')) document.getElementById('newDiscordId').value = '';
    if (document.getElementById('newTelegramId')) document.getElementById('newTelegramId').value = '';
    if (document.getElementById('newTag')) document.getElementById('newTag').value = '';
    if (typeof fetchUsers === 'function') fetchUsers();
    Swal.fire('สำเร็จ', `เพิ่มพนักงาน ${names.length} คน ลงแผนก ${dept} เรียบร้อย`, 'success');
  } else {
    Swal.fire('Error', error.message, 'error');
  }
}

let isFetchingUsers = false;

async function fetchUsers(forceRefresh = false) {
  if (isFetchingUsers) return;
  isFetchingUsers = true;
  try {
    const {data: data, error: error} = await appDB.from('users').select('*').order('created_at', {
      ascending: false
    });
    if (error) throw error;
    const box = document.getElementById('userTableBody');
    window._udKeepChecks();
    if (box) box.innerHTML = '';
    GLOBAL_USER_LIST = data || [];
    if (typeof populateAdminDeptSelects === 'function') populateAdminDeptSelects();
    requestAnimationFrame((() => {
      if (typeof fastRecalculateStats === 'function') fastRecalculateStats();
      if (typeof renderUserTableDirectly === 'function') renderUserTableDirectly();
    }));
  } catch (e) {
    console.error("Fetch User Error:", e);
    if (document.getElementById('userTableBody') && typeof Swal !== 'undefined' && !Swal.isVisible()) Swal.fire({ toast: true, position: 'top-end', icon: 'error', title: 'โหลดรายชื่อพนักงานไม่สำเร็จ (ยังแสดงรายชื่อเดิม)', showConfirmButton: false, timer: 4000 });
  } finally {
    isFetchingUsers = false;
  }
}

window._udKeepChecks = function() {
  const set = new Set(window._udChk || []);
  document.querySelectorAll('.user-check').forEach((x => { if (x.checked) set.add(String(x.value)); else set.delete(String(x.value)); }));
  window._udChk = Array.from(set);
};
window._udPicked = function() {
  window._udKeepChecks();
  const live = new Set((window.GLOBAL_USER_LIST || []).map((u => String(u.id))));
  return window._udChk = window._udChk.filter((id => live.has(id)));
};
window.udToggleOnly = function() {
  window._udOnly = !window._udOnly && window._udPicked().length > 0;
  userCurrentPage = 1;
  window.renderUserTableDirectly();
};
window._udClearChecks = function() {
  window._udChk = [];
  document.querySelectorAll('.user-check').forEach((x => x.checked = false));
  window._udSyncChecks();
};
window._udSyncChecks = function() {
  const n = window._udPicked().length;
  if (!n && window._udOnly) { window._udOnly = false; window.renderUserTableDirectly(); return; }
  const lbl = document.getElementById('udPickCount');
  if (lbl) lbl.textContent = !n ? 'ที่เลือก' : window._udOnly ? `กำลังดูที่ติ๊ก ${n} คน · กดดูทั้งหมด` : `ที่เลือก ${n} คน · กดดูเฉพาะที่ติ๊ก`;
  const btn = document.getElementById('udPickBtn');
  if (btn) { btn.disabled = !n; btn.classList.toggle('on', n > 0); btn.setAttribute('aria-pressed', window._udOnly ? 'true' : 'false'); }
  const c = Array.from(document.querySelectorAll('.user-check'));
  const all = document.getElementById('udPickAll');
  if (all) all.checked = c.length > 0 && c.every((x => x.checked));
};
document.addEventListener('change', (ev => { if (ev.target.matches && ev.target.matches('.user-check')) window._udSyncChecks(); }));

window.renderUserTableDirectly = function() {
  const box = document.getElementById('userTableBody');
  if (!box || GLOBAL_USER_LIST.length === 0) return;
  window._udKeepChecks();
  const inputSearch = document.getElementById('searchUser') ? document.getElementById('searchUser').value.toLowerCase() : '';
  const shiftFilter = document.getElementById('filterUserShift') ? document.getElementById('filterUserShift').value : 'all';
  const deptFilter = document.getElementById('filterUserDept') ? document.getElementById('filterUserDept').value : 'all';
  const only = window._udOnly ? window._udChk || [] : null;
  let filteredUsers = GLOBAL_USER_LIST.filter((u => {
    if (only) return only.includes(String(u.id));
    const matchName = u.username.toLowerCase().includes(inputSearch);
    const matchShift = shiftFilter === 'all' || u.allowed_shift === shiftFilter;
    const matchDept = deptFilter === 'all' || window.normDept(u.department) === deptFilter;
    return matchName && matchShift && matchDept;
  }));
  let totalUsers = filteredUsers.length;
  let totalPages = userRowsPerPage === 'all' ? 1 : Math.ceil(totalUsers / parseInt(userRowsPerPage));
  if (userCurrentPage > totalPages) userCurrentPage = Math.max(1, totalPages);
  let paginatedUsers = filteredUsers;
  let startIndex = 0;
  if (userRowsPerPage !== 'all') {
    startIndex = (userCurrentPage - 1) * parseInt(userRowsPerPage);
    paginatedUsers = filteredUsers.slice(startIndex, startIndex + parseInt(userRowsPerPage));
  }
  const deptDefs = window.getDepts();
  let html = '';
  // แผงแก้ไขขวา: คนที่เลือกไม่อยู่ในหน้านี้ → เลือกคนแรกของหน้าแทน
  if (!paginatedUsers.some((u => String(u.id) === String(window._udSelId)))) window._udSelId = paginatedUsers.length ? String(paginatedUsers[0].id) : null;
  window._udCtl = {};
  paginatedUsers.forEach(((u, index) => {
    const displayIndex = startIndex + index + 1;
    const currentDep = window.normDept(u.department);
    let depColor = currentDep === 'NEW' ? 'text-emerald-400' : window.deptTextClass(currentDep);
    let depBadge = `<select onchange="updateUserDepartment(${u.id}, this.value)" class="bg-slate-900 ${depColor} text-[10px] p-1.5 rounded-md border border-slate-700 font-bold outline-none cursor-pointer hover:bg-slate-950 shadow-inner text-center w-[60px]">`;
    if (currentDep === 'NEW') {
      depBadge += `<option value="NEW" selected class="text-white">NEW</option>`;
    }
    deptDefs.forEach((dd => {
      depBadge += `<option value="${dd.id}" ${currentDep === dd.id ? 'selected' : ''} class="text-white">${dd.label}</option>`;
    }));
    if (!window.isDeptId(currentDep) && currentDep !== 'NEW') depBadge += `<option value="${currentDep}" selected class="text-white">${currentDep} (ไม่ใช้แล้ว)</option>`;
    depBadge += `</select>`;
    const teamBadge = `<button class="bg-indigo-900/50 text-indigo-300 text-xs px-2.5 py-1 rounded-md font-bold hover:bg-indigo-800 transition border border-indigo-700/50 shadow-inner" onclick="updateUserTeam('${u.id}', '${window.escapeJsAttr(u.team || '')}')">${window.escapeHtml(u.team || '-')}</button>`;
    let shiftColor = window.isShiftId(u.allowed_shift) ? window.shiftTextClass(u.allowed_shift).replace('-500', '-400') : 'text-gray-400';
    let shiftSelect = `<select onchange="updateUserShift(this, ${u.id}, this.value)" class="bg-slate-900 ${shiftColor} text-xs p-1.5 rounded-md border border-slate-700 font-bold outline-none cursor-pointer hover:bg-slate-950 shadow-inner text-center">`;
    [ 'all', ...window.getShiftIds('users') ].forEach((opt => {
      shiftSelect += `<option value="${opt}" ${u.allowed_shift === opt ? 'selected' : ''} class="text-white">${opt === 'all' ? 'all' : window.escapeHtml(window.shiftLabel(opt))}</option>`;
    }));
    if (u.allowed_shift && u.allowed_shift !== 'all' && !window.getShiftIds('users').includes(u.allowed_shift)) shiftSelect += `<option value="${window.escapeHtml(u.allowed_shift)}" selected class="text-white">${window.escapeHtml(window.shiftLabel(u.allowed_shift))} (ไม่ใช้แล้ว)</option>`;
    shiftSelect += `</select>`;
    const checkType = u.check_type || 'team';
    const typeBadge = `<button class="${checkType === 'shift' ? 'bg-fuchsia-900/40 text-fuchsia-400 border-fuchsia-800/50' : 'bg-emerald-900/40 text-emerald-400 border-emerald-800/50'} text-[10px] px-2 py-1 rounded-md font-bold hover:opacity-80 border shadow-inner transition" onclick="updateCheckType(this, ${u.id}, '${checkType}')">${checkType === 'shift' ? 'เน้นกะ' : 'เน้นทีม'}</button>`;
    const pinDisplay = u.has_pin ? `<div class="flex items-center justify-center gap-1 group"><span class="font-mono text-amber-400 font-bold bg-amber-900/20 px-2 py-1 rounded-md border border-amber-700/50 tracking-widest text-xs" title="ตั้ง PIN แล้ว">••••••</span><button onclick="resetUserPin(${u.id}, '${window.escapeJsAttr(u.username)}')" class="text-slate-500 hover:text-red-400 p-1 bg-slate-800 rounded-md transition opacity-0 group-hover:opacity-100" title="ล้างรหัสผ่านให้ตั้งใหม่"><span class="material-icons text-[14px]">lock_reset</span></button></div>` : `<div class="flex items-center justify-center gap-1 group"><span class="text-slate-500 text-[10px] italic bg-slate-800 px-2 py-1 rounded-md">ยังไม่ตั้ง</span><button onclick="resetUserPin(${u.id}, '${window.escapeJsAttr(u.username)}')" class="text-slate-500 hover:text-green-400 p-1 bg-slate-800 rounded-md transition opacity-0 group-hover:opacity-100" title="รีเซ็ต"><span class="material-icons text-[14px]">refresh</span></button></div>`;
    const avatarColors = [ {
      bg: '#1e3a5f',
      color: '#60a5fa'
    }, {
      bg: '#1a2e1a',
      color: '#4ade80'
    }, {
      bg: '#3b1f1f',
      color: '#f87171'
    }, {
      bg: '#2d1f3d',
      color: '#c084fc'
    }, {
      bg: '#1f2d3d',
      color: '#38bdf8'
    }, {
      bg: '#3d2d1f',
      color: '#fb923c'
    }, {
      bg: '#1f3d2d',
      color: '#34d399'
    }, {
      bg: '#3d1f2d',
      color: '#f472b6'
    } ];
    const ac = avatarColors[displayIndex % avatarColors.length];
    // แบบ 4: รายชื่อซ้าย (ชื่อ + แผนก·กะ·ทีม) / แผงแก้ไขขวา — ตัวควบคุมเดิมทั้งหมดย้ายไปอยู่ในแผงขวา (window.renderUserDetail)
    const isSel = String(u.id) === String(window._udSelId);
    const shLbl = u.allowed_shift === 'all' || !u.allowed_shift ? 'ทุกกะ' : window.shiftLabel(u.allowed_shift);
    const subLine = `<span class="${currentDep === 'NEW' ? 'text-emerald-400' : window.deptTextClass(currentDep)}" style="font-weight:800">${window.escapeHtml(currentDep === 'NEW' ? 'NEW' : window.deptLabel(currentDep))}</span><span style="opacity:.5"> · </span><span class="${shiftColor}" style="font-weight:700">${window.escapeHtml(shLbl)}</span>${u.team ? `<span style="opacity:.5"> · </span><span style="color:var(--k-tx3)">${window.escapeHtml(u.team)}</span>` : ''}${u.has_pin ? '' : '<span style="opacity:.5"> · </span><span style="color:var(--k-mute3);font-style:italic">ยังไม่ตั้ง PIN</span>'}`;
    html += `
            <tr class="staff-row ud-row${isSel ? ' ud-sel' : ''}" data-uid="${window.escapeHtml(String(u.id))}" onclick="if(event.target.closest('input,button,select,a,label'))return;window.selectUserDetail('${window.escapeJsAttr(String(u.id))}')">
                <td class="p-2 text-center"><input type="checkbox" class="user-check w-4 h-4 rounded border-slate-600 bg-slate-800 text-blue-500 focus:ring-blue-500 cursor-pointer" value="${u.id}"></td>
                <td class="p-2 text-center" style="font-size:11.5px;font-weight:800;color:var(--k-mute);font-variant-numeric:tabular-nums">${displayIndex}</td>
                <td class="p-2 text-left">
                    <div style="display:flex;align-items:center;gap:10px;min-width:0">
                        <div class="ud-av" style="background:${ac.bg};color:${ac.color}">${window.escapeHtml(u.username.substring(0, 2).toUpperCase())}</div>
                        <div style="min-width:0;flex:1">
                            <div style="display:flex;align-items:center;gap:5px;min-width:0"><span style="font-weight:800;color:var(--k-tx);font-size:13px;overflow:hidden;text-overflow:ellipsis">${window.escapeHtml(u.username)}</span>${window.getTagBadge ? window.getTagBadge(u.tag, u.department) : ''}</div>
                            <div style="font-size:11px;margin-top:2px;overflow:hidden;text-overflow:ellipsis">${subLine}</div>
                        </div>
                        <span class="material-icons ud-chev">chevron_right</span>
                    </div>
                </td>
            </tr>`;
    window._udCtl[String(u.id)] = { depBadge: depBadge, teamBadge: teamBadge, shiftSelect: shiftSelect, typeBadge: typeBadge };
  }));
  if (paginatedUsers.length === 0) {
    html = `<tr><td colspan="3" class="text-center p-10 text-gray-400">ไม่พบรายชื่อพนักงานตามเงื่อนไขที่ค้นหา</td></tr>`;
  }
  box.innerHTML = html;
  const keep = window._udChk || [];
  box.querySelectorAll('.user-check').forEach((cb => cb.checked = keep.includes(String(cb.value))));
  window._udSyncChecks();
  window.renderUserDetail();
  const totalBadge = document.getElementById('userTotalBadge');
  if (totalBadge) totalBadge.textContent = totalUsers === GLOBAL_USER_LIST.length ? `${GLOBAL_USER_LIST.length} คน` : `พบ ${totalUsers} จาก ${GLOBAL_USER_LIST.length} คน`;
  window.renderPaginationControls(totalUsers, totalPages);
  if (typeof populateTeamSelects === 'function') populateTeamSelects();
};

// ===== แผงแก้ไขพนักงาน (ขวา) — ใช้ฟังก์ชันอัปเดตเดิมทั้งหมด =====
(function udInjectCss() {
  if (document.getElementById('udCss')) return;
  const st = document.createElement('style');
  st.id = 'udCss';
  st.textContent = `.ud-split{display:grid;grid-template-columns:minmax(320px,5fr) minmax(0,8fr);gap:14px;align-items:start;padding:12px}
@media (max-width:900px){.ud-split{grid-template-columns:minmax(0,1fr)}}
.ud-left{min-width:0;border:1px solid rgba(148,163,184,.16);border-radius:12px;overflow:hidden}
.ud-left #userPaginationControls{padding:10px 12px;gap:8px;border-top:1px solid rgba(148,163,184,.12);font-size:12px}
.ud-panel{min-width:0;position:sticky;top:10px}
.ud-list td{border-bottom:1px solid rgba(148,163,184,.1)}
.ud-row{cursor:pointer;transition:background .15s}
.ud-row:hover{background:rgba(148,163,184,.08)}
.ud-row.ud-sel{background:rgba(56,189,248,.13)}
.ud-row.ud-sel td:first-child{box-shadow:inset 3px 0 0 #38bdf8}
.ud-av{width:32px;height:32px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:800;flex-shrink:0;letter-spacing:.5px}
.ud-chev{font-size:18px!important;color:var(--k-mute3);opacity:0;transition:opacity .15s,transform .15s}
.ud-row:hover .ud-chev,.ud-row.ud-sel .ud-chev{opacity:1}
.ud-row.ud-sel .ud-chev{color:#38bdf8;transform:translateX(2px)}
.ud-card{border:1px solid rgba(148,163,184,.18);border-radius:14px;background:color-mix(in srgb,var(--k-panel2) 55%,transparent);padding:18px 20px;display:flex;flex-direction:column;gap:16px}
.ud-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px}
.ud-f{display:flex;flex-direction:column;gap:5px;font-size:11.5px;font-weight:700;color:var(--k-tx3);min-width:0}
.ud-in:focus{border-color:#38bdf8;box-shadow:0 0 0 3px rgba(56,189,248,.14)}
.ud-in.ud-dis{color:light-dark(#6d28d9,#c4b5fd);border-color:rgba(139,92,246,.45);background:rgba(139,92,246,.08)}
.ud-in.ud-dis:focus{border-color:#8b5cf6;box-shadow:0 0 0 3px rgba(139,92,246,.18)}
.ud-in.ud-tel{color:light-dark(#0369a1,#7dd3fc);border-color:rgba(56,189,248,.45);background:rgba(56,189,248,.08)}
.ud-in.ud-tel:focus{border-color:#38bdf8;box-shadow:0 0 0 3px rgba(56,189,248,.18)}
.ud-in.mono{font-family:ui-monospace,Menlo,monospace;font-weight:600;cursor:text}
.ud-in{width:100%;height:38px;box-sizing:border-box;padding:0 10px;border-radius:9px;border:1px solid var(--k-line2,#334155);background:var(--k-bg,#0f172a);color:var(--k-tx);font-size:13px;font-weight:700;outline:none;cursor:pointer}
.ud-ro{display:flex;align-items:center;gap:8px;height:38px;box-sizing:border-box;padding:0 10px;border-radius:9px;border:1px dashed var(--k-line2,#334155);font-family:monospace;font-size:12.5px;color:var(--k-tx2);overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.ud-seg{display:flex;height:38px;border-radius:9px;border:1px solid var(--k-line2,#334155);overflow:hidden}
.ud-seg button{flex:1;border:none;background:transparent;color:var(--k-tx3);font-size:12.5px;font-weight:800;cursor:pointer}
.ud-seg button.on{background:rgba(56,189,248,.16);color:light-dark(#0369a1,#7dd3fc)}
.ud-btn{height:36px;padding:0 13px;border-radius:9px;border:1px solid var(--k-line2,#334155);background:var(--k-card,#1e293b);color:var(--k-tx);font-size:12.5px;font-weight:800;cursor:pointer;display:inline-flex;align-items:center;gap:5px;transition:filter .15s,border-color .15s}
.ud-btn:hover{filter:brightness(1.15);border-color:#64748b}
.ud-btn .material-icons{font-size:16px}
.ud-btn.danger{color:light-dark(#b91c1c,#fca5a5);border-color:rgba(248,113,113,.4);background:rgba(248,113,113,.08)}
.ud-btn.warn{color:light-dark(#b45309,#fbbf24);border-color:rgba(251,191,36,.4);background:rgba(251,191,36,.08)}`;
  document.head.appendChild(st);
})();

window._udRefreshSoon = function() { setTimeout((() => window.renderUserTableDirectly()), 0); };

window.selectUserDetail = function(id) {
  window._udSelId = String(id);
  document.querySelectorAll('#userTableBody .ud-row').forEach((tr => tr.classList.toggle('ud-sel', tr.getAttribute('data-uid') === String(id))));
  window.renderUserDetail();
};

window.udDeleteOne = function(id) {
  if (typeof deleteSelectedUsers === 'function') deleteSelectedUsers(id);
};

// บันทึกทีละช่องจากแผงขวา (ชื่อ / Discord / Telegram / TAG) — เงื่อนไขเดียวกับหน้าต่างแก้ไขเดิม (saveEditUser)
window.udSaveField = async function(id, field, el) {
  if (!window.sysRequireAdmin()) return window.renderUserDetail();
  const user = GLOBAL_USER_LIST.find((u => String(u.id) === String(id)));
  if (!user) return;
  const v = String(el.value || '').trim();
  if (field === 'username' && !v) {
    Swal.fire('ข้อมูลไม่ครบ', 'กรุณาใส่ชื่อพนักงาน', 'warning');
    el.value = user.username || '';
    return;
  }
  const val = field === 'username' ? v : v || null;
  if ((user[field] || null) === val || (field === 'username' && user.username === v)) return;
  if (val && (field === 'discord_id' || field === 'telegram_id')) {
    el.disabled = true;
    const dup = await window.k36IdDupMessage({ [field]: val }, id);
    el.disabled = false;
    if (dup) {
      Swal.fire('ID ซ้ำกับพนักงานคนอื่น', dup, 'warning');
      el.value = user[field] || '';
      return;
    }
  }
  if (field === 'username') {
    const ask = await Swal.fire({ icon: 'warning', title: `เปลี่ยนชื่อ ${window.escapeHtml(user.username)} เป็น ${window.escapeHtml(v)}?`, text: 'เวรที่จัดไว้ ประวัติพัก ค่าปรับ และประวัติอื่นที่บันทึกด้วยชื่อเดิม จะยังเป็นชื่อเดิม ไม่ถูกเปลี่ยนตาม', showCancelButton: true, confirmButtonText: 'เปลี่ยนชื่อ', cancelButtonText: 'ยกเลิก' });
    if (!ask.isConfirmed) { el.value = user.username || ''; return; }
  }
  el.disabled = true;
  const {error: error} = await appDB.from('users').update({ [field]: val }).eq('id', id);
  el.disabled = false;
  if (error) {
    Swal.fire('บันทึกไม่สำเร็จ', error.message, 'error');
    el.value = user[field] || '';
    return;
  }
  user[field] = val;
  window.renderUserTableDirectly();
  Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'บันทึกแล้ว', showConfirmButton: false, timer: 1000 });
};

window.renderUserDetail = function() {
  const box = document.getElementById('userDetailPanel');
  if (!box) return;
  const typing = document.activeElement;
  if (typing && typing.tagName === 'INPUT' && box.contains(typing) && typing.value !== typing.defaultValue && box.dataset.uid === String(window._udSelId)) return;
  box.dataset.uid = String(window._udSelId || '');
  const esc = window.escapeHtml, ea = window.escapeJsAttr;
  const u = (typeof GLOBAL_USER_LIST !== 'undefined' ? GLOBAL_USER_LIST : []).find((x => String(x.id) === String(window._udSelId)));
  if (!u) {
    box.innerHTML = `<div class="ud-card" style="align-items:center;justify-content:center;min-height:200px;color:var(--k-mute);font-size:13px"><span class="material-icons" style="font-size:30px;opacity:.5">person_search</span>เลือกพนักงานทางซ้ายเพื่อแก้ไข</div>`;
    return;
  }
  const dep = window.normDept(u.department);
  let depSel = `<select class="ud-in ${dep === 'NEW' ? 'text-emerald-400' : window.deptTextClass(dep)}" onchange="updateUserDepartment(${u.id}, this.value);window._udRefreshSoon()">`;
  if (dep === 'NEW') depSel += `<option value="NEW" selected>NEW</option>`;
  window.getDepts().forEach((dd => { depSel += `<option value="${esc(dd.id)}" ${dep === dd.id ? 'selected' : ''}>${esc(dd.label)}</option>`; }));
  if (!window.isDeptId(dep) && dep !== 'NEW') depSel += `<option value="${esc(dep)}" selected>${esc(dep)} (ไม่ใช้แล้ว)</option>`;
  depSel += `</select>`;
  const shCls = window.isShiftId(u.allowed_shift) ? window.shiftTextClass(u.allowed_shift).replace('-500', '-400') : 'text-gray-400';
  let shSel = `<select class="ud-in ${shCls}" onchange="updateUserShift(this, ${u.id}, this.value);window._udRefreshSoon()">`;
  [ 'all', ...window.getShiftIds('users') ].forEach((opt => { shSel += `<option value="${esc(opt)}" ${u.allowed_shift === opt ? 'selected' : ''}>${opt === 'all' ? 'all (ทุกกะ)' : esc(window.shiftLabel(opt))}</option>`; }));
  if (u.allowed_shift && u.allowed_shift !== 'all' && !window.getShiftIds('users').includes(u.allowed_shift)) shSel += `<option value="${esc(u.allowed_shift)}" selected>${esc(window.shiftLabel(u.allowed_shift))} (ไม่ใช้แล้ว)</option>`;
  shSel += `</select>`;
  const teamBtn = `<button type="button" class="ud-in" style="text-align:left;display:flex;align-items:center;justify-content:space-between" onclick="updateUserTeam('${ea(String(u.id))}', '${ea(u.team || '')}')"><span>${esc(u.team || '- ไม่สังกัดทีม -')}</span><span class="material-icons" style="font-size:16px;opacity:.6">edit</span></button>`;
  const ct = u.check_type || 'team';
  const seg = `<div class="ud-seg"><button type="button" class="${ct === 'team' ? 'on' : ''}" ${ct === 'team' ? 'disabled' : `onclick="Promise.resolve(updateCheckType(this, ${u.id}, '${ct}')).then(()=>window.renderUserTableDirectly())"`}>เน้นทีม</button><button type="button" class="${ct === 'shift' ? 'on' : ''}" ${ct === 'shift' ? 'disabled' : `onclick="Promise.resolve(updateCheckType(this, ${u.id}, '${ct}')).then(()=>window.renderUserTableDirectly())"`}>เน้นกะ</button></div>`;
  const ro = (v, c) => v ? `<div class="ud-ro" title="${esc(v)}">${esc(v)}<span class="material-icons" style="font-size:14px;margin-left:auto;cursor:pointer;opacity:.7;color:${c}" title="ก็อป" onclick="navigator.clipboard&&navigator.clipboard.writeText('${ea(String(v))}');Swal.fire({toast:true,position:'top-end',icon:'success',title:'ก็อปแล้ว',showConfirmButton:false,timer:1200})">content_copy</span></div>` : `<div class="ud-ro" style="font-family:inherit;font-style:italic;color:var(--k-mute3)">ยังไม่มี</div>`;
  const shLbl = u.allowed_shift === 'all' || !u.allowed_shift ? 'ทุกกะ' : window.shiftLabel(u.allowed_shift);
  const tagSrc = document.getElementById('editTag');
  const tagList = tagSrc ? Array.from(tagSrc.options).map((o => [ o.value, o.textContent ])) : [ [ '', '— ไม่ระบุ —' ], [ 'ONLINE', 'ONLINE' ], [ 'TEMP', 'TEMP' ], [ 'ONSITE', 'ONSITE' ] ];
  if (u.tag && !tagList.some((t => t[0] === u.tag))) tagList.push([ u.tag, u.tag ]);
  const tagOpts = tagList.map((t => `<option value="${esc(t[0])}" ${(u.tag || '') === t[0] ? 'selected' : ''}>${esc(t[1])}</option>`)).join('');
  box.innerHTML = `<div class="ud-card">
      <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap">
        <div class="ud-av" style="width:52px;height:52px;font-size:16px;background:rgba(56,189,248,.14);color:light-dark(#0369a1,#7dd3fc)">${esc(String(u.username || '?').substring(0, 2).toUpperCase())}</div>
        <div style="min-width:0;flex:1">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap"><span style="font-size:19px;font-weight:900;color:var(--k-tx)">${esc(u.username)}</span>${window.getTagBadge ? window.getTagBadge(u.tag, u.department) : ''}</div>
          <div style="font-size:12px;color:var(--k-tx3);margin-top:2px">${esc(dep === 'NEW' ? 'NEW' : window.deptLabel(dep))} · ${esc(shLbl)} · ${ct === 'shift' ? 'เน้นกะ' : 'เน้นทีม'}${u.team ? ' · ' + esc(u.team) : ''}</div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="ud-btn" onclick="window.kickUserOut(${u.id}, '${ea(u.username)}')" title="เตะออกจากระบบ (ต้องล็อกอินใหม่)"><span class="material-icons">logout</span>เตะออกจากระบบ</button>
        </div>
      </div>
      <div class="ud-grid">
        <label class="ud-f">ชื่อพนักงาน<input class="ud-in" style="cursor:text" value="${esc(u.username || '')}" onchange="window.udSaveField('${ea(String(u.id))}', 'username', this)" onkeydown="if(event.key==='Enter')this.blur()"></label>
        <label class="ud-f">TAG<select class="ud-in" onchange="window.udSaveField('${ea(String(u.id))}', 'tag', this)">${tagOpts}</select></label>
        <label class="ud-f" style="color:light-dark(#6d28d9,#a78bfa)">Discord ID<input class="ud-in mono ud-dis" value="${esc(u.discord_id || '')}" placeholder="ยังไม่มี" onchange="window.udSaveField('${ea(String(u.id))}', 'discord_id', this)" onkeydown="if(event.key==='Enter')this.blur()"></label>
        <label class="ud-f" style="color:light-dark(#0369a1,#38bdf8)">Telegram<input class="ud-in mono ud-tel" value="${esc(u.telegram_id || '')}" placeholder="ยังไม่มี" onchange="window.udSaveField('${ea(String(u.id))}', 'telegram_id', this)" onkeydown="if(event.key==='Enter')this.blur()"></label>
        <label class="ud-f">แผนก${depSel}</label>
        <div class="ud-f">ทีม${teamBtn}</div>
        <label class="ud-f">กะ${shSel}</label>
        <div class="ud-f">ระบบเช็ค${seg}</div>
      </div>
      <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:12px 14px;border-radius:10px;background:rgba(15,23,42,.35);border:1px solid var(--k-line2,#334155)">
        <span style="font-size:12px;font-weight:700;color:var(--k-tx3)">รหัส PIN</span>
        ${u.has_pin ? `<span style="font-family:monospace;color:var(--k-gold-tx,#fbbf24);letter-spacing:3px;font-size:15px;font-weight:800">••••••</span><span style="font-size:11px;color:var(--k-mute)">ตั้งแล้ว</span>` : `<span style="font-size:12px;font-style:italic;color:var(--k-mute3)">ยังไม่ตั้ง</span>`}
        <button type="button" class="ud-btn warn" style="margin-left:auto;height:32px" onclick="resetUserPin(${u.id}, '${ea(u.username)}')"><span class="material-icons">lock_reset</span>${u.has_pin ? 'ล้าง PIN ให้ตั้งใหม่' : 'รีเซ็ต PIN'}</button>
      </div>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
        <button type="button" class="ud-btn danger" onclick="window.udDeleteOne('${ea(String(u.id))}')"><span class="material-icons">delete</span>ลบพนักงาน</button>
        
      </div>
    </div>`;
};

window.renderPaginationControls = function(totalUsers, totalPages) {
  let paginationBox = document.getElementById('userPaginationControls');
  if (!paginationBox) {
    const tableContainer = document.getElementById('userTableBody').closest('.max-h-\\[500px\\]').parentElement;
    tableContainer.insertAdjacentHTML('beforeend', `<div id="userPaginationControls" class="p-4 bg-slate-900 border-t border-slate-700 flex flex-wrap justify-between items-center gap-4 text-sm text-gray-400"></div>`);
    paginationBox = document.getElementById('userPaginationControls');
  }
  if (totalUsers === 0) totalPages = 1;
  let startCount = userRowsPerPage === 'all' ? 1 : (userCurrentPage - 1) * parseInt(userRowsPerPage) + 1;
  let endCount = userRowsPerPage === 'all' ? totalUsers : Math.min(userCurrentPage * parseInt(userRowsPerPage), totalUsers);
  paginationBox.innerHTML = `\n        <div class="flex items-center gap-3">\n            <span class="font-bold">แสดง:</span>\n           <select onchange="userRowsPerPage = this.value; userCurrentPage = 1; window.renderUserTableDirectly();" class="bg-slate-800 border border-slate-600 text-white rounded p-1 outline-none font-bold">\n                <option value="5" ${userRowsPerPage == 5 ? 'selected' : ''}>5</option>\n                <option value="10" ${userRowsPerPage == 10 ? 'selected' : ''}>10</option>\n                <option value="50" ${userRowsPerPage == 50 ? 'selected' : ''}>50</option>\n                <option value="100" ${userRowsPerPage == 100 ? 'selected' : ''}>100</option>\n                <option value="all" ${userRowsPerPage === 'all' ? 'selected' : ''}>ทั้งหมด</option>\n            </select>\n        </div>\n        <div class="flex items-center gap-2">\n            <button onclick="if(userCurrentPage > 1) { userCurrentPage--; window.renderUserTableDirectly(); }" class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-bold transition disabled:opacity-30 disabled:cursor-not-allowed" ${userCurrentPage === 1 ? 'disabled' : ''}>◀ ก่อนหน้า</button>\n            <span class="text-white font-bold px-3">หน้า ${userCurrentPage} / ${totalPages}</span>\n            <button onclick="if(userCurrentPage < ${totalPages}) { userCurrentPage++; window.renderUserTableDirectly(); }" class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-bold transition disabled:opacity-30 disabled:cursor-not-allowed" ${userCurrentPage >= totalPages ? 'disabled' : ''}>ถัดไป ▶</button>\n        </div>\n    `;
};

window.fastRecalculateStats = fastRecalculateStats;
function fastRecalculateStats() {
  // นับต่อกะ แยกตามแผนกปฏิบัติการที่สังกัด (ผู้สอน AM นับรวม AM)
  const opsIds = window.getDeptIds('ops');
  const stats = {};
  window.getShiftIds().forEach((sid => { stats[sid] = { total: 0, by: {} }; opsIds.forEach((d => { stats[sid].by[d] = 0; })); }));
  GLOBAL_USER_LIST.forEach((u => {
    if (stats[u.allowed_shift]) {
      stats[u.allowed_shift].total++;
      const fam = window.deptFamily(u.department);
      if (stats[u.allowed_shift].by[fam] !== undefined) stats[u.allowed_shift].by[fam]++;
    }
  }));
  const updateBox = (elId, st) => {
    const el = document.getElementById(elId);
    if (el) {
      if (el.querySelector('.stat-total')) el.querySelector('.stat-total').innerText = st.total;
      el.querySelectorAll('[data-stat-dept]').forEach((c => { c.innerText = st.by[c.dataset.statDept] || 0; }));
    }
  };
  const kp = document.getElementById('shiftKpis');
  if (kp) kp.innerHTML = window.getShifts().map((sd => `<div class="ap-kpi" style="--c:${sd.color}"><div class="ap-kpi-ic"><span class="material-icons">${window.escapeHtml(sd.icon)}</span></div><div id="countShift_${window.escapeHtml(sd.id)}"><div class="ap-kpi-l">พนักงาน${window.escapeHtml(sd.label)}</div><div class="stat-total">0</div><div class="ap-kpi-sub">${opsIds.map((d => `<span class="ap-chip ${window.deptMode(d) === 'od' ? 'od' : 'am'}">${window.escapeHtml(window.deptLabel(d))} <span data-stat-dept="${window.escapeHtml(d)}">0</span></span>`)).join('')}</div></div></div>`)).join('');
  window.getShiftIds().forEach((sid => updateBox(`countShift_${sid}`, stats[sid])));
}

window.updateUserDepartment = async function(id, newDept) {
  if (!window.sysRequireAdmin()) return;
  const user = GLOBAL_USER_LIST.find((u => String(u.id) === String(id)));
  const prevDept = user ? user.department : null;
  if (user) user.department = newDept;
  if (typeof fastRecalculateStats === 'function') fastRecalculateStats();
  const selectEl = document.querySelector(`select[onchange*="updateUserDepartment(${id}"]`);
  if (selectEl) {
    selectEl.classList.remove('text-blue-400', 'text-pink-400', 'text-teal-400');
    selectEl.classList.remove('text-indigo-400', 'text-emerald-400'); selectEl.classList.add(newDept === 'NEW' ? 'text-emerald-400' : window.deptTextClass(newDept));
  }
  const {error: error} = await appDB.from('users').update({
    department: newDept
  }).eq('id', id);
  if (error) {
    if (user) user.department = prevDept;
    if (typeof fastRecalculateStats === 'function') fastRecalculateStats();
    window.renderUserTableDirectly();
    return Swal.fire('เกิดข้อผิดพลาด', error.message, 'error');
  }
  const Toast = Swal.mixin({
    toast: true,
    position: 'top-end',
    showConfirmButton: false,
    timer: 1e3
  });
  Toast.fire({
    icon: 'success',
    title: `ย้ายไปแผนก ${newDept === 'NEW' ? 'NEW' : window.deptLabel(newDept)} แล้ว`
  });
};

window.openChangePinModal = function() {
  if (document.getElementById('newPin1')) document.getElementById('newPin1').value = '';
  if (document.getElementById('newPin2')) document.getElementById('newPin2').value = '';
  if (document.getElementById('oldPin')) document.getElementById('oldPin').value = '';
  const modal = document.getElementById('changePinModal');
  if (modal) {
    modal.classList.remove('hidden');
    modal.classList.add('flex');
  }
};

window.closeChangePinModal = function() {
  const modal = document.getElementById('changePinModal');
  if (modal) {
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }
};

window.submitChangePin = async function(e) {
  e.preventDefault();
  const pin1 = document.getElementById('newPin1').value;
  const pin2 = document.getElementById('newPin2').value;
  if (pin1.length !== 6 || pin2.length !== 6) return Swal.fire('แจ้งเตือน', 'กรุณาใส่ตัวเลขให้ครบ 6 หลัก', 'warning');
  if (pin1 !== pin2) return Swal.fire('ผิดพลาด', 'รหัสผ่านทั้งสองช่องไม่ตรงกัน!', 'error');
  if (!currentUser || !currentUser.id) return Swal.fire('ผิดพลาด', 'ไม่พบข้อมูลผู้ใช้งาน กรุณารีเฟรชหน้าเว็บ', 'error');
  Swal.fire({
    title: 'กำลังบันทึก...',
    allowOutsideClick: false,
    didOpen: () => Swal.showLoading()
  });
  try {
    const oldPinEl = document.getElementById('oldPin');
    const oldPin = oldPinEl ? oldPinEl.value : null;
    const {data: res, error: error} = await appDB.rpc('set_user_pin', {
      p_user_id: currentUser.id,
      p_old_pin: oldPin,
      p_new_pin: pin1
    });
    if (error) throw error;
    if (!res || !res.ok) {
      Swal.close();
      if (res && res.reason === 'wrong_old_pin') return Swal.fire('ผิดพลาด', 'PIN เดิมไม่ถูกต้อง', 'error');
      return Swal.fire('ผิดพลาด', 'เปลี่ยน PIN ไม่สำเร็จ', 'error');
    }
    currentUser.has_pin = true;
    sessionStorage.setItem('user_platinum_plus', JSON.stringify(currentUser));
    if (oldPinEl) oldPinEl.value = '';
    closeChangePinModal();
    Swal.fire({
      icon: 'success',
      title: 'เปลี่ยนรหัสสำเร็จ!',
      text: 'คราวหน้ากรุณาใช้รหัสผ่านใหม่นี้เข้าสู่ระบบครับ',
      timer: 2e3,
      showConfirmButton: false
    });
  } catch (err) {
    console.error(err);
    Swal.fire('Error', 'เกิดข้อผิดพลาดในการเปลี่ยนรหัส: ' + err.message, 'error');
  }
};

window.resetUserPin = async function(id, username) {
  if (!window.sysRequireAdmin()) return;
  Swal.fire({
    title: `รีเซ็ต PIN ของ ${username}?`,
    text: "รหัสเดิมจะถูกล้าง พนักงานจะสามารถตั้ง PIN ใหม่ 6 หลักได้ตอนล็อกอินครั้งถัดไป",
    icon: 'warning',
    showCancelButton: true,
    confirmButtonColor: '#f59e0b',
    cancelButtonColor: '#475569',
    confirmButtonText: 'ล้างรหัส',
    cancelButtonText: 'ยกเลิก',
    customClass: {
      popup: 'dark:bg-slate-800 dark:text-white'
    }
  }).then((async result => {
    if (result.isConfirmed) {
      const {value: adminPin} = await Swal.fire({
        title: 'ยืนยันตัวตน',
        text: 'กรอก PIN ของคุณเพื่อยืนยันการรีเซ็ต',
        input: 'password',
        inputAttributes: {
          maxlength: 6,
          inputmode: 'numeric',
          autocomplete: 'off'
        },
        showCancelButton: true,
        confirmButtonText: 'ยืนยัน',
        cancelButtonText: 'ยกเลิก',
        confirmButtonColor: '#f59e0b',
        customClass: {
          popup: 'dark:bg-slate-800 dark:text-white'
        }
      });
      if (!adminPin) return;
      Swal.fire({
        title: 'กำลังล้างรหัส...',
        didOpen: () => Swal.showLoading()
      });
      const {data: res, error: error} = await appDB.rpc('reset_user_pin', {
        p_admin_id: currentUser.id,
        p_admin_pin: adminPin,
        p_target_id: id
      });
      if (error) {
        Swal.fire('Error', error.message, 'error');
      } else if (!res || !res.ok) {
        Swal.fire('ไม่สำเร็จ', res && res.reason === 'wrong_admin_pin' ? 'PIN ของคุณไม่ถูกต้อง' : 'คุณไม่มีสิทธิ์รีเซ็ต PIN', 'error');
      } else {
        if (typeof fetchUsers === 'function') fetchUsers();
        Swal.fire({
          icon: 'success',
          title: 'สำเร็จ',
          text: `รีเซ็ตรหัสของ ${username} แล้ว`,
          timer: 1500,
          showConfirmButton: false
        });
      }
    }
  }));
};

window.getPermRoles = function() {
  let extra = [];
  try {
    extra = JSON.parse(SETTINGS['custom_roles'] || '[]');
  } catch (e) {}
  const all = [ 'STAFF', 'TRAINER', 'MANAGER', ...extra.map((r => String(r).toUpperCase().trim())) ];
  return [ ...new Set(all.filter(Boolean)) ];
};

window.getSystemDepts = function() {
  // รหัสแผนกทั้งหมดจาก ตั้งค่าระบบ → รายการแผนก (เรียงตามลำดับที่ตั้ง)
  return window.getDeptIds ? window.getDeptIds() : [];
};

// ===== รายการแผนก (SETTINGS.departments) =====
window._dl = window._dl || { work: null, dirty: 0 };
window._dlWork = function() {
  const W = window._dl;
  if (!W.work) { W.work = JSON.parse(JSON.stringify(window.loadDeptDefs())).map((d => ({ ...d, _orig: d.id }))); W.dirty = 0; }
  return W.work;
};
window.DEPT_KINDS = [ [ 'ops', 'ปฏิบัติการ' ], [ 'trainer', 'ผู้สอน' ], [ 'other', 'อื่นๆ' ] ];
window.renderDeptList = renderDeptList;
function renderDeptList() {
  const container = document.getElementById('deptListContainer');
  if (!container) return;
  const list = window._dlWork();
  const esc = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const isAdmin = typeof window.sysIsAdmin === 'function' ? window.sysIsAdmin() : true;
  const users = window.GLOBAL_USER_LIST || [];
  const opsList = list.filter((d => d.kind === 'ops'));
  const kindOpts = cur => window.DEPT_KINDS.map((([v, l]) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${l}</option>`)).join('');
  const famOpts = cur => opsList.map((o => `<option value="${esc(o.id)}" ${o.id === cur ? 'selected' : ''}>${esc(o.label || o.id)}</option>`)).join('');
  const rows = list.map(((d, i) => {
    const n = users.filter((u => window.normDept(u.department) === d.id)).length;
    const isOps = d.kind === 'ops';
    return `<div class="dl-row" data-i="${i}">
      <span class="dl-n">${i + 1}</span>
      <div class="dl-f"><input type="text" class="dl-in dl-id" data-f="id" value="${esc(d.id)}" placeholder="รหัส" title="รหัสแผนก (ใช้เป็นคีย์ในระบบ)" ${isAdmin ? '' : 'disabled'}></div>
      <div class="dl-f"><input type="text" class="dl-in" data-f="label" value="${esc(d.label)}" placeholder="ชื่อที่แสดง" ${isAdmin ? '' : 'disabled'}></div>
      <select class="dl-in" data-f="kind" ${isAdmin ? '' : 'disabled'}>${kindOpts(d.kind)}</select>
      ${isOps ? `<select class="dl-in" data-f="mode" title="รูปแบบงาน" ${isAdmin ? '' : 'disabled'}><option value="am" ${d.mode !== 'od' ? 'selected' : ''}>แบบ AM</option><option value="od" ${d.mode === 'od' ? 'selected' : ''}>แบบ OD</option></select>`
            : `<select class="dl-in" data-f="family" title="สังกัดแผนกปฏิบัติการ" ${isAdmin ? '' : 'disabled'}>${famOpts(d.family)}</select>`}
      <span class="dl-cnt" title="พนักงานในแผนก"><span class="material-icons">group</span>${n}</span>
      ${isAdmin ? `<span class="dl-act">
        <button type="button" data-act="up" ${i === 0 ? 'disabled' : ''}><span class="material-icons">expand_less</span></button>
        <button type="button" data-act="down" ${i === list.length - 1 ? 'disabled' : ''}><span class="material-icons">expand_more</span></button>
        <button type="button" data-act="del" class="d" title="ลบแผนก"><span class="material-icons">delete_outline</span></button>
      </span>` : ''}
    </div>`;
  })).join('');
  container.innerHTML = `
    <style>
      .dl{font-size:12.5px;color:var(--k-tx2);container-type:inline-size}
      .dl-head,.dl-row{display:grid;grid-template-columns:22px 86px minmax(0,1fr) 100px 110px 56px 92px;gap:6px;align-items:center}
      .dl-head{padding:0 10px 6px;font-size:10.5px;font-weight:800;color:var(--k-mute);text-transform:uppercase}
      .dl-row{padding:7px 10px;border:1px solid var(--k-line);border-radius:10px;margin-bottom:5px;background:var(--k-sunk)}
      .dl-row:hover{background:var(--k-panel);border-color:var(--k-line2)}
      .dl-n{font-size:10.5px;font-weight:900;color:var(--k-mute);text-align:center}
      .dl-f{min-width:0}
      .dl-in{height:30px;padding:0 8px;border-radius:8px;border:1px solid var(--k-line2);background:var(--k-field);color:var(--k-tx-strong);font-weight:800;font-size:12.5px;outline:none;width:100%;min-width:0}
      .dl-id{font-family:ui-monospace,monospace;text-transform:uppercase}
      .dl-in:focus{border-color:var(--k-gold);box-shadow:0 0 0 3px rgba(232,193,90,.15)}
      .dl-cnt{display:inline-flex;align-items:center;justify-content:center;gap:3px;font-size:11.5px;font-weight:900;color:var(--k-tx2);background:var(--k-field);border:1px solid var(--k-line);border-radius:999px;height:24px;padding:0 8px}
      .dl-cnt .material-icons{font-size:13px;color:var(--k-mute)}
      .dl-act{display:inline-flex;gap:3px;justify-content:center}
      .dl-act button{width:26px;height:26px;border-radius:7px;border:1px solid var(--k-line2);background:transparent;color:var(--k-tx3);cursor:pointer;padding:0;display:inline-flex;align-items:center;justify-content:center}
      .dl-act button .material-icons{font-size:16px}
      .dl-act button:hover:not(:disabled){background:var(--k-btn-h);color:var(--k-tx-strong)}
      .dl-act button:disabled{opacity:.3;cursor:default}
      .dl-act button.d{color:var(--k-red-tx);border-color:rgba(239,68,68,.35);margin-left:3px}
      .dl-foot{display:flex;align-items:center;gap:6px;margin-top:6px;font-size:11px;color:var(--k-mute)}
      .dl-foot .material-icons{font-size:14px}
      .dl-foot.dirty{color:var(--k-amber-tx);font-weight:800}
      .dl-foot button{margin-left:auto;height:26px;padding:0 10px;border-radius:8px;border:1px solid var(--k-line2);background:transparent;color:var(--k-tx3);font-weight:800;font-size:11px;cursor:pointer;display:inline-flex;align-items:center;gap:4px}
      .dl-foot button:hover{background:var(--k-btn-h);color:var(--k-tx-strong)}
      @container (max-width:720px){.dl-head{display:none}.dl-row{grid-template-columns:22px 86px minmax(0,1fr) 56px;grid-template-areas:"n id label cnt" "kind kind fam fam" ". . act act";row-gap:6px}
        .dl-n{grid-area:n}.dl-row>.dl-f:nth-of-type(1){grid-area:id}.dl-row>.dl-f:nth-of-type(2){grid-area:label}.dl-row>select[data-f=kind]{grid-area:kind}.dl-row>select[data-f=mode],.dl-row>select[data-f=family]{grid-area:fam}.dl-cnt{grid-area:cnt}.dl-act{grid-area:act;justify-self:end}}
    </style>
    <div class="dl">
      ${rows ? `<div class="dl-head"><span>#</span><span>รหัส</span><span>ชื่อแผนก</span><span>ประเภท</span><span>รูปแบบ/สังกัด</span><span>คน</span><span style="text-align:center">จัดการ</span></div>${rows}` : '<div class="sm-empty"><span class="material-icons">apartment</span>ยังไม่มีแผนก</div>'}
      <div class="dl-foot${window._dl.dirty ? ' dirty' : ''}"><span class="material-icons">${window._dl.dirty ? 'edit' : 'check_circle'}</span><span>${window._dl.dirty ? `มีการแก้ไข ${window._dl.dirty} รายการ ยังไม่บันทึก` : 'ค่าที่แสดงคือค่าที่ใช้อยู่'}</span>${window._dl.dirty ? '<button type="button" onclick="discardDeptList()"><span class="material-icons">undo</span>ยกเลิกการแก้ไข</button>' : ''}</div>
    </div>`;
  if (container._dlBound) return;
  container._dlBound = true;
  const collect = () => {
    const L = window._dlWork();
    container.querySelectorAll('.dl-row').forEach((row => {
      const d = L[+row.dataset.i]; if (!d) return;
      row.querySelectorAll('[data-f]').forEach((el => {
        const f = el.dataset.f;
        if (f === 'id') d.id = el.value.trim().toUpperCase(); else d[f] = el.value;
      }));
      if (d.kind === 'ops') d.family = d.id; else if (!d.mode) d.mode = 'am';
    }));
  };
  container._dlCollect = collect;
  const markDirty = () => { window._dl.dirty++; const ft = container.querySelector('.dl-foot'); if (ft) { ft.classList.add('dirty'); ft.innerHTML = `<span class="material-icons">edit</span><span>มีการแก้ไข ${window._dl.dirty} รายการ ยังไม่บันทึก</span><button type="button" onclick="discardDeptList()"><span class="material-icons">undo</span>ยกเลิกการแก้ไข</button>`; } };
  container.addEventListener('input', markDirty);
  container.addEventListener('change', (ev => { if (ev.target.matches('select[data-f="kind"]')) { collect(); window._dl.dirty++; renderDeptList(); } }));
  container.addEventListener('click', (async ev => {
    const b = ev.target.closest('button[data-act]'); if (!b) return;
    const row = b.closest('.dl-row'); const i = +row.dataset.i; const L = window._dlWork();
    collect();
    if (b.dataset.act === 'up' && i > 0) { [L[i - 1], L[i]] = [ L[i], L[i - 1] ]; window._dl.dirty++; renderDeptList(); return; }
    if (b.dataset.act === 'down' && i < L.length - 1) { [L[i + 1], L[i]] = [ L[i], L[i + 1] ]; window._dl.dirty++; renderDeptList(); return; }
    if (b.dataset.act === 'del') {
      const d = L[i];
      if (d._orig && L.filter((x => x.kind === 'ops' && x._orig)).length <= 1 && d.kind === 'ops') return Swal.fire('ลบไม่ได้', 'ต้องมีแผนกปฏิบัติการอย่างน้อย 1 แผนก', 'warning');
      const dependents = L.filter((x => x !== d && x.family === d._orig && x.kind !== 'ops'));
      if (dependents.length) return Swal.fire('ลบไม่ได้', `มีแผนกที่สังกัดแผนกนี้อยู่: ${dependents.map((x => x.id)).join(', ')} — ย้ายสังกัดก่อน`, 'warning');
      L.splice(i, 1); window._dl.dirty++; renderDeptList();
    }
  }));
}
window.discardDeptList = function() { window._dl.work = null; window._dl.dirty = 0; renderDeptList(); };
window.addDept = async function() {
  if (!window.sysRequireAdmin()) return;
  const ops = window._dlWork().filter((d => d.kind === 'ops'));
  const r = await Swal.fire({
    title: '<div style="font-size:15px;font-weight:900">เพิ่มแผนก</div>',
    html: `<div style="text-align:left;font-size:12.5px;display:flex;flex-direction:column;gap:10px">
      <label>รหัสแผนก (อังกฤษ/ตัวเลข ใช้เป็นคีย์ในระบบ เปลี่ยนทีหลังได้)<br><input id="dlNewId" type="text" placeholder="เช่น CS" autocomplete="off" style="width:100%;height:36px;padding:0 10px;border-radius:9px;border:1px solid var(--k-line2);background:var(--k-field);color:var(--k-tx-strong);font-weight:800;outline:none;text-transform:uppercase"></label>
      <label>ชื่อที่แสดง<br><input id="dlNewLabel" type="text" placeholder="เช่น ฝ่ายบริการ" autocomplete="off" style="width:100%;height:36px;padding:0 10px;border-radius:9px;border:1px solid var(--k-line2);background:var(--k-field);color:var(--k-tx-strong);font-weight:800;outline:none"></label>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
        <label>ประเภท<br><select id="dlNewKind" style="width:100%;height:36px;padding:0 10px;border-radius:9px;border:1px solid var(--k-line2);background:var(--k-field);color:var(--k-tx-strong);font-weight:800;outline:none">${window.DEPT_KINDS.map((([v, l]) => `<option value="${v}">${l}</option>`)).join('')}</select></label>
        <label id="dlNewFamWrap">สังกัด / รูปแบบ<br><select id="dlNewFam" style="width:100%;height:36px;padding:0 10px;border-radius:9px;border:1px solid var(--k-line2);background:var(--k-field);color:var(--k-tx-strong);font-weight:800;outline:none">${ops.map((o => `<option value="${o.id}">${o.label || o.id}</option>`)).join('')}</select><select id="dlNewMode" style="display:none;width:100%;height:36px;padding:0 10px;border-radius:9px;border:1px solid var(--k-line2);background:var(--k-field);color:var(--k-tx-strong);font-weight:800;outline:none"><option value="am">แบบ AM</option><option value="od">แบบ OD</option></select></label>
      </div>
      <div style="font-size:11px;color:var(--k-mute);line-height:1.5">ปฏิบัติการ = มีเวร/จัดหน้าที่/ล็อกจองพักตามเวร · ผู้สอน = สังกัดแผนกปฏิบัติการ ใช้ตารางผู้สอน · อื่นๆ = ไม่ใช้ระบบเวร</div>
    </div>`,
    showCancelButton: true, confirmButtonText: 'เพิ่ม', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#b8901f',
    didOpen: el => {
      const k = el.querySelector('#dlNewKind'), f = el.querySelector('#dlNewFam'), m = el.querySelector('#dlNewMode');
      const sync = () => { const ops = k.value === 'ops'; f.style.display = ops ? 'none' : ''; m.style.display = ops ? '' : 'none'; };
      k.addEventListener('change', sync); sync();
      setTimeout((() => el.querySelector('#dlNewId').focus()), 50);
    },
    preConfirm: () => {
      const id = (document.getElementById('dlNewId').value || '').trim().toUpperCase();
      const label = (document.getElementById('dlNewLabel').value || '').trim() || id;
      const kind = document.getElementById('dlNewKind').value;
      if (!id) { Swal.showValidationMessage('ใส่รหัสแผนก'); return false; }
      if (!/^[A-Z0-9]{2,12}$/.test(id)) { Swal.showValidationMessage('รหัสใช้ได้เฉพาะ A-Z/0-9 ยาว 2–12 ตัว'); return false; }
      if ([ 'TRAINER', 'TRAINER_AM', 'TRAINER_OD', 'SPECIAL', 'ALL' ].includes(id)) { Swal.showValidationMessage('รหัสนี้สงวนไว้ใช้ในระบบ'); return false; }
      if (window._dlWork().some((d => d.id === id))) { Swal.showValidationMessage('มีรหัสนี้อยู่แล้ว'); return false; }
      if (kind !== 'ops' && !ops.length) { Swal.showValidationMessage('ต้องมีแผนกปฏิบัติการก่อน'); return false; }
      return { id: id, label: label, kind: kind, mode: kind === 'ops' ? document.getElementById('dlNewMode').value : '', family: kind === 'ops' ? id : document.getElementById('dlNewFam').value, multi: false, perm: '' };
    }
  });
  if (!r.isConfirmed || !r.value) return;
  window._dlWork().push({ ...r.value, _orig: '' }); window._dl.dirty++; renderDeptList();
};

// ---- เปลี่ยนรหัส/ลบแผนก → ปรับทุกที่ที่อ้างรหัสแผนก
window._dlPropagate = async function(renames, removed, userMoves) {
  const log = [];
  const mapName = n => renames[n] !== undefined ? renames[n] : n;
  const gone = n => removed.includes(n);
  const put = async (key, obj) => { const v = typeof obj === 'string' ? obj : JSON.stringify(obj); const { error } = await appDB.from('settings').upsert([ { key: key, value: v } ]); if (error) throw error; SETTINGS[key] = v; };
  const getJ = async key => { if (SETTINGS[key] !== undefined) { try { return JSON.parse(SETTINGS[key]); } catch (e) { return null; } } const { data } = await appDB.from('settings').select('value').eq('key', key).maybeSingle(); if (!data || !data.value) return null; try { return JSON.parse(data.value); } catch (e) { return null; } };
  const remapObj = o => { if (!o || typeof o !== 'object' || Array.isArray(o)) return [ o, false ]; let ch = false; const nx = {}; Object.keys(o).forEach((k => { if (gone(k)) { ch = true; return; } const t = mapName(k); if (t !== k) ch = true; nx[t] = o[k]; })); return [ nx, ch ]; };
  const today = (() => { const d = new Date; return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); })();
  // 1) ผู้ใช้
  for (const r of Object.keys(renames)) { await appDB.from('users').update({ department: renames[r] }).eq('department', r); }
  for (const uid of Object.keys(userMoves || {})) { await appDB.from('users').update({ department: userMoves[uid] || null }).eq('id', uid); }
  if (Object.keys(renames).length || Object.keys(userMoves || {}).length) log.push('ผู้ใช้');
  // 2) ออบเจ็กต์ที่คีย์เป็นรหัสแผนก
  for (const key of [ 'custom_time_slots', 'break_min_remain', 'break_web_groups', 'dept_menu_rules' ]) {
    const o = await getJ(key); const [ nx, ch ] = remapObj(o); if (ch) { await put(key, nx); log.push(key === 'dept_menu_rules' ? 'สิทธิ์เมนู' : key === 'custom_time_slots' ? 'รอบเวลาพัก' : 'เพดานพัก'); if (key === 'dept_menu_rules' && typeof MENU_PERMS !== 'undefined') { Object.keys(MENU_PERMS).forEach((k => delete MENU_PERMS[k])); Object.assign(MENU_PERMS, nx); window.safeSetItem && window.safeSetItem('cached_menu_rules', JSON.stringify(MENU_PERMS)); } }
  }
  // 2b) สิทธิ์ที่มีรหัสแผนกอยู่ในชื่อ (duty_manage_<dept>, leave_view_<key>, leave_manage_<key>)
  const mp = await getJ('dept_menu_rules');
  if (mp && typeof mp === 'object') {
    let ch = false;
    const keyOf = d => window.deptPermKey(d);
    Object.keys(mp).forEach((dept => { if (!Array.isArray(mp[dept])) return; const nx = mp[dept].map((id => { for (const r of Object.keys(renames)) { if (id === 'duty_manage_' + r.toLowerCase()) return 'duty_manage_' + renames[r].toLowerCase(); if (id === 'leave_view_' + keyOf(r)) return 'leave_view_' + keyOf(renames[r]); if (id === 'leave_manage_' + keyOf(r)) return 'leave_manage_' + keyOf(renames[r]); } return id; })).filter((id => !removed.some((r => id === 'duty_manage_' + r.toLowerCase() || id === 'leave_view_' + keyOf(r) || id === 'leave_manage_' + keyOf(r))))); if (nx.join('|') !== mp[dept].join('|')) { mp[dept] = nx; ch = true; } }));
    if (ch) { await put('dept_menu_rules', mp); if (typeof MENU_PERMS !== 'undefined') { Object.keys(MENU_PERMS).forEach((k => delete MENU_PERMS[k])); Object.assign(MENU_PERMS, mp); } }
  }
  // 3) รายการ quota_depts
  const qd = await getJ('quota_depts');
  if (Array.isArray(qd)) { const nx = [ ...new Set(qd.map(mapName).filter((d => !gone(d)))) ]; if (nx.join('|') !== qd.join('|')) await put('quota_depts', nx); }
  // 4) คีย์ที่ขึ้นต้นด้วยรหัสแผนก: <dept>_limit, <dept>_startM/endM/quota_*, <dept>_start_<shift>... (วันหยุด)
  for (const r of [ ...Object.keys(renames), ...removed ]) {
    const { data: rows } = await appDB.from('settings').select('key,value').like('key', r + '\\_%');
    for (const row of rows || []) {
      if (!row.key.startsWith(r + '_')) continue;
      if (gone(r)) { await appDB.from('settings').delete().eq('key', row.key); delete SETTINGS[row.key]; continue; }
      const nk = renames[r] + row.key.slice(r.length);
      await put(nk, row.value); await appDB.from('settings').delete().eq('key', row.key); delete SETTINGS[row.key];
    }
  }
  if (Object.keys(renames).length || removed.length) log.push('ตั้งค่าวันหยุด/ขีดจำกัด');
  // 5) roster_quota_<dept>_<shift> · duty_roster_<dept>_<date>_<shift> (วันนี้+) · trainer_matrix_roles_<dept>
  for (const r of Object.keys(renames)) {
    for (const pfx of [ 'roster_quota_', 'duty_roster_', 'trainer_matrix_roles_' ]) {
      const { data: rows } = await appDB.from('settings').select('key,value').like('key', pfx + r + '%');
      for (const row of rows || []) {
        if (!(row.key === pfx + r || row.key.startsWith(pfx + r + '_'))) continue;
        if (pfx === 'duty_roster_') { const m = /_(\d{4}-\d{2}-\d{2})_/.exec(row.key.slice(pfx.length + r.length)); if (!m || m[1] < today) continue; }
        const nk = pfx + renames[r] + row.key.slice(pfx.length + r.length);
        await put(nk, row.value); await appDB.from('settings').delete().eq('key', row.key); delete SETTINGS[row.key];
      }
    }
    await appDB.from('schedules').update({ department: renames[r] }).eq('department', r).gte('work_date', today);
    try { await appDB.from('leave_requests').update({ department: renames[r] }).eq('department', r); } catch (e) {}
    log.push(`ตารางหน้าที่/การจอง ${r}→${renames[r]}`);
  }
  // 6) roster_tabs[].dept
  const rt = await getJ('roster_tabs');
  if (Array.isArray(rt)) { let ch = false; const nx = rt.filter((t => !gone(String(t.dept || '').toUpperCase()))).map((t => { const d = mapName(String(t.dept || '').toUpperCase()); if (d !== t.dept) { ch = true; return { ...t, dept: d }; } return t; })); if (ch || nx.length !== rt.length) await put('roster_tabs', nx); }
  // 7) custom_departments เดิม (เผื่อสคริปต์ภายนอก) ให้ตรงกับรายการใหม่
  await put('custom_departments', window.getDeptIds());
  if (typeof window.clearSettingCache === 'function') window.clearSettingCache();
  return log;
};

window.saveDeptList = async function() {
  if (!window.sysRequireAdmin()) return;
  const c = document.getElementById('deptListContainer');
  if (c && c._dlCollect) c._dlCollect();
  const L = window._dlWork();
  const ids = L.map((d => d.id));
  if (ids.some((n => !n))) return Swal.fire('รหัสว่าง', 'มีแผนกที่ยังไม่มีรหัส', 'warning');
  const bad = ids.find((n => !/^[A-Z0-9]{2,12}$/.test(n)));
  if (bad) return Swal.fire('รหัสใช้ไม่ได้', `"${bad}" ใช้ได้เฉพาะ A-Z/0-9 ยาว 2–12 ตัว`, 'warning');
  const dup = ids.find(((n, i) => ids.indexOf(n) !== i));
  if (dup) return Swal.fire('รหัสซ้ำ', `แผนก "${dup}" มีมากกว่า 1 รายการ`, 'warning');
  if (!L.some((d => d.kind === 'ops'))) return Swal.fire('ต้องมีแผนกปฏิบัติการ', 'อย่างน้อย 1 แผนก', 'warning');
  const renames = {}; L.forEach((d => { if (d._orig && d._orig !== d.id) renames[d._orig] = d.id; }));
  const kept = new Set(L.map((d => d._orig)).filter(Boolean));
  const removed = (window.DEPT_DEFS || []).map((d => d.id)).filter((n => !kept.has(n)));
  // family ที่อ้างรหัสเก่า → รหัสใหม่
  L.forEach((d => {
    if (d.kind === 'ops') { d.family = d.id; return; }
    d.family = renames[d.family] !== undefined ? renames[d.family] : d.family;
    if (!L.some((x => x.kind === 'ops' && x.id === d.family))) d.family = L.find((x => x.kind === 'ops')).id;
  }));
  const esc = v => window.escapeHtml ? window.escapeHtml(v) : String(v ?? '');
  const userMoves = {};
  if (removed.length) {
    const users = (window.GLOBAL_USER_LIST || []).filter((u => removed.includes(window.normDept(u.department))));
    const opts = L.map((d => `<option value="${esc(d.id)}">${esc(d.label || d.id)}</option>`)).join('');
    const rows = users.map((u => `<div style="display:flex;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid var(--k-line)"><b style="flex:1;color:var(--k-tx-strong)">${esc(u.username)}</b><small style="color:var(--k-mute)">${esc(u.department)}</small><select class="dlUserTo" data-uid="${esc(u.id)}" style="height:30px;padding:0 8px;border-radius:8px;border:1px solid var(--k-line2);background:var(--k-field);color:var(--k-tx-strong);font-weight:800">${opts}</select></div>`)).join('');
    const r = await Swal.fire({
      icon: 'warning', title: `ลบแผนก ${removed.join(', ')}?`,
      html: `<div style="text-align:left;font-size:12.5px;line-height:1.7"><div>จะถูกเอาออกจาก: รอบเวลาพัก · เพดานพัก · สิทธิ์เมนู · ตั้งค่าวันหยุด/ขีดจำกัด · แท็บจัดหน้าที่<br><span style="color:var(--k-mute)">ตารางหน้าที่/การจอง/วันหยุดเก่ายังอยู่ ดูประวัติได้</span></div>
        ${users.length ? `<div style="margin-top:10px;font-weight:800">พนักงานในแผนกนี้ (${users.length} คน) — ย้ายไปแผนกไหน:</div><div style="max-height:40vh;overflow:auto;margin-top:4px">${rows}</div>` : '<div style="margin-top:8px;color:var(--k-mute)">ไม่มีพนักงานในแผนกนี้</div>'}</div>`,
      width: Math.min(560, window.innerWidth - 24), showCancelButton: true, confirmButtonText: 'ลบและบันทึก', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#dc2626',
      preConfirm: () => { const o = {}; Swal.getPopup().querySelectorAll('.dlUserTo').forEach((sel => { o[sel.dataset.uid] = sel.value; })); return o; }
    });
    if (!r.isConfirmed) return;
    Object.assign(userMoves, r.value || {});
  }
  Swal.fire({ title: 'กำลังบันทึก…', didOpen: () => Swal.showLoading(), allowOutsideClick: false });
  const value = JSON.stringify(L.map(((d, i) => ({ id: d.id, label: (d.label || d.id).trim(), kind: d.kind, mode: d.kind === 'ops' ? d.mode || 'am' : '', family: d.family, multi: d.kind === 'trainer' ? !!d.multi : false, perm: d.perm || '', order: i + 1 }))));
  const { error } = await appDB.from('settings').upsert([ { key: 'departments', value: value } ]);
  if (error) return Swal.fire('บันทึกไม่สำเร็จ', error.message, 'error');
  SETTINGS.departments = value;
  window.loadDeptDefs();
  let touched = [];
  try { touched = await window._dlPropagate(renames, removed, userMoves); } catch (e) { console.error('propagate depts', e); Swal.fire('บันทึกรายการแผนกแล้ว แต่ปรับส่วนอื่นไม่ครบ', e.message || String(e), 'warning'); }
  try { await appDB.from('system_logs').insert([ { action_type: 'ตั้งค่ารายการแผนก', performed_by: window.currentUser?.username || 'admin', target_details: ids.join(', ') + (Object.keys(renames).length ? ` · เปลี่ยนรหัส ${Object.keys(renames).map((k => k + '→' + renames[k])).join(', ')}` : '') + (removed.length ? ` · ลบ ${removed.join(', ')}` : '') } ]); } catch (e) {}
  if (typeof window.fetchUsers === 'function' && (removed.length || Object.keys(renames).length)) { try { await window.fetchUsers(true); } catch (e) {} }
  window._dl.work = null; window._dl.dirty = 0;
  window.deptsChanged();
  Swal.fire({ icon: 'success', title: 'บันทึกรายการแผนกแล้ว', text: touched.length ? `ปรับให้แล้ว: ${touched.join(', ')}` : 'มีผลทุกหน้าทันที', timer: 2200, showConfirmButton: false });
};

window.loadSettings = async function() {
  try {
    const EXCLUDE_PREFIXES = [ 'duty_%', 'backup_%', 'report_%', 'trainer_matrix_roles_%', 'standby_config_by_web', 'sop_%', 'fine_%', 'kb_%', 'app_files_%', 'discord_%', 'qr_check_history', 'slip_check_history', 'saved_excel_files', 'od_form_config', 'chrome_refresh_%', 'vps_%', 'standby_%' ];
    let q = appDB.from('settings').select('*');
    EXCLUDE_PREFIXES.forEach((pfx => {
      q = q.not('key', 'like', pfx);
    }));
    const {data: data} = await q;
    if (data) {
      data.forEach((row => {
        SETTINGS[row.key] = row.value;
      }));
    }
    if (typeof window.ensureTeamList === 'function') await window.ensureTeamList(true);
    if (typeof window.ensureDeptList === 'function') await window.ensureDeptList(true);
    if (typeof window.loadTeamList === 'function') window.loadTeamList();
    if (typeof window.loadShiftDefs === 'function') window.loadShiftDefs();
    if (typeof window.applyShiftOptions === 'function') window.applyShiftOptions();
    if (typeof window.subscribeShiftChanges === 'function') window.subscribeShiftChanges();

    const _g = parseInt(SETTINGS.break_gap_min) || 0;
    const gEl = document.getElementById('gapValueInput'), uEl = document.getElementById('gapUnitInput');
    if (gEl && uEl) {
      if (_g > 0 && _g % 60 === 0) {
        gEl.value = _g / 60;
        uEl.value = 'hour';
      } else {
        gEl.value = _g;
        uEl.value = 'min';
      }
    }
    if (document.getElementById('periodLimitInput')) document.getElementById('periodLimitInput').value = SETTINGS.period_limit || 1;
    if (document.getElementById('limitDisplay')) document.getElementById('limitDisplay').innerText = SETTINGS.daily_limit || 2;
    if (document.getElementById('periodLimitDisplay')) document.getElementById('periodLimitDisplay').innerText = SETTINGS.period_limit || 1;
    if (typeof renderOperatingHours === 'function') renderOperatingHours();
    if (typeof renderQuotaSettings === 'function') renderQuotaSettings();
    if (typeof renderPermsTable === 'function') renderPermsTable();
    if (typeof populateAdminDeptSelects === 'function') populateAdminDeptSelects();
    if (typeof GLOBAL_USER_LIST !== 'undefined' && GLOBAL_USER_LIST && GLOBAL_USER_LIST.length && typeof renderUserTableDirectly === 'function') renderUserTableDirectly();
    if (typeof applyCustomTimeSlots === 'function') applyCustomTimeSlots();
    if (typeof renderManualTimeSlots === 'function') renderManualTimeSlots();
    if (typeof refreshTimeSlots === 'function') refreshTimeSlots();
    if (typeof fetchData === 'function') {
      const mainArea = document.getElementById('mainContentArea') || document.getElementById('app-content');
      if (mainArea && !mainArea.classList.contains('hidden')) {
        fetchData();
      }
    }
  } catch (e) {
    console.error("Load Settings Error:", e);
  }
};

window.getQuotaDepts = function() {
  try {
    const raw = SETTINGS['quota_depts'];
    const a = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (Array.isArray(a) && a.length) return [ ...new Set(a.map((d => String(d).trim())).filter(Boolean)) ];
  } catch (e) {}
  return window.getDeptIds ? window.getDeptIds('ops') : [];
};

window._saveQuotaDepts = async function(list) {
  const v = JSON.stringify([ ...new Set(list) ]);
  const {error: error} = await appDB.from('settings').upsert([ {
    key: 'quota_depts',
    value: v
  } ]);
  if (error) {
    Swal.fire('บันทึกไม่สำเร็จ', error.message, 'error');
    throw error;
  }
  SETTINGS['quota_depts'] = v;
  if (typeof window.clearSettingCache === "function") window.clearSettingCache();
};

window.addQuotaDept = async function() {
  if (!window.sysRequireAdmin()) return;
  const sel = document.getElementById('quotaDeptPicker');
  const d = sel && sel.value ? sel.value.trim() : '';
  if (!d) return Swal.fire('เลือกแผนกก่อน', 'เลือกแผนกที่อยากเพิ่มจากช่องข้างปุ่มครับ', 'info');
  const cur = window.getQuotaDepts();
  if (cur.includes(d)) return Swal.fire('มีอยู่แล้ว', 'แผนก ' + d + ' อยู่บนหน้านี้แล้ว', 'warning');
  await window._saveQuotaDepts([ ...cur, d ]);
  await window.renderQuotaSettings();
};

window.removeQuotaDept = async function(d) {
  if (!window.sysRequireAdmin()) return;
  const cur = window.getQuotaDepts();
  if (cur.length <= 1) return Swal.fire('เอาออกไม่ได้', 'ต้องเหลืออย่างน้อย 1 แผนกครับ', 'warning');
  const ask = await Swal.fire({
    icon: 'question',
    title: 'เอาแผนก ' + d + ' ออกจากหน้านี้?',
    text: 'ค่าที่ตั้งไว้ยังอยู่ครบ เพิ่มกลับมาเมื่อไหร่ก็เห็นเหมือนเดิม',
    showCancelButton: true,
    confirmButtonText: 'เอาออก',
    cancelButtonText: 'ยกเลิก',
    confirmButtonColor: '#dc2626'
  });
  if (!ask.isConfirmed) return;
  await window._saveQuotaDepts(cur.filter((x => x !== d)));
  await window.renderQuotaSettings();
};

window._saveWebGroups = async function(all) {
  const v = JSON.stringify(all);
  const {error: error} = await appDB.from('settings').upsert([ {
    key: 'break_web_groups',
    value: v
  } ]);
  if (error) {
    Swal.fire('บันทึกไม่สำเร็จ', error.message, 'error');
    throw error;
  }
  SETTINGS['break_web_groups'] = v;
  window._breakWebGroups = all;
  if (typeof window.clearSettingCache === "function") window.clearSettingCache();
};

window._wgShift = window._wgShift || window.defaultShiftId();

window.wgPickShift = function(sh) {
  window._wgShift = sh;
  if (typeof renderQuotaSettings === "function") renderQuotaSettings();
};

window._wgNormalize = function(all, dept) {
  const SH = window.getShiftIds();
  if (Array.isArray(all[dept])) {
    const old = all[dept];
    all[dept] = {};
    SH.forEach((s => {
      all[dept][s] = JSON.parse(JSON.stringify(old));
    }));
  }
  if (!all[dept] || typeof all[dept] !== "object") all[dept] = {};
  return all[dept];
};

window.addWebGroup = async function(dept) {
  if (!window.sysRequireAdmin()) return;
  const picked = [ ...document.querySelectorAll('.wgpick-' + dept + ':checked') ].map((el => el.value)).filter(Boolean);
  if (picked.length < 2) return Swal.fire('เลือกอย่างน้อย 2 เว็บ', 'ติ๊กเว็บที่อยากรวมกัน แล้วกดอีกครั้งครับ', 'info');
  const sh = window._wgShift;
  const all = JSON.parse(JSON.stringify(window._breakWebGroups || {}));
  const byShift = window._wgNormalize(all, dept);
  let groups = Array.isArray(byShift[sh]) ? byShift[sh] : [];
  const merged = new Set(picked);
  groups = groups.filter((g => {
    if (g.some((x => merged.has(x)))) {
      g.forEach((x => merged.add(x)));
      return false;
    }
    return true;
  }));
  groups.push([ ...merged ].sort());
  byShift[sh] = groups;
  await window._saveWebGroups(all);
  await window.renderQuotaSettings();
  Swal.fire({
    icon: 'success',
    title: 'รวมแล้ว (' + sh + ')',
    text: [ ...merged ].join(' + '),
    timer: 1600,
    showConfirmButton: false
  });
};

window.copyWebGroupsToAllShifts = async function(dept) {
  if (!window.sysRequireAdmin()) return;
  const sh = window._wgShift;
  const src = window.getWebGroupsOf(dept, sh);
  if (!src.length) return Swal.fire('ยังไม่มีกลุ่ม', 'กะ' + sh.replace('กะ', '') + ' ยังไม่ได้จับกลุ่มอะไรไว้ครับ', 'info');
  const ask = await Swal.fire({
    icon: 'question',
    title: 'ใช้กลุ่มของ' + sh + ' กับทุกกะ?',
    html: 'กลุ่มที่จะคัดลอก: <b>' + src.map((g => g.join(' + '))).join('</b> · <b>') + '</b><br><span style="color:var(--k-red-tx)">กลุ่มเดิมของกะอื่นจะถูกเขียนทับ</span>',
    showCancelButton: true,
    confirmButtonText: 'ใช้เลย',
    cancelButtonText: 'ยกเลิก',
    confirmButtonColor: '#f59e0b'
  });
  if (!ask.isConfirmed) return;
  const all = JSON.parse(JSON.stringify(window._breakWebGroups || {}));
  const byShift = window._wgNormalize(all, dept);
  window.getShiftIds().forEach((s => {
    byShift[s] = JSON.parse(JSON.stringify(src));
  }));
  await window._saveWebGroups(all);
  await window.renderQuotaSettings();
  Swal.fire({
    icon: 'success',
    title: 'คัดลอกครบ 3 กะแล้ว',
    timer: 1500,
    showConfirmButton: false
  });
};

window.removeWebGroup = async function(dept, idx) {
  if (!window.sysRequireAdmin()) return;
  const sh = window._wgShift;
  const all = JSON.parse(JSON.stringify(window._breakWebGroups || {}));
  const byShift = window._wgNormalize(all, dept);
  if (!Array.isArray(byShift[sh]) || !byShift[sh][idx]) return;
  const names = byShift[sh][idx].join(' + ');
  const ask = await Swal.fire({
    icon: 'question',
    title: 'แยก ' + names + ' ออกจากกัน?',
    text: 'เฉพาะ' + sh + ' — กะอื่นไม่กระทบ',
    showCancelButton: true,
    confirmButtonText: 'แยกเลย',
    cancelButtonText: 'ยกเลิก',
    confirmButtonColor: '#dc2626'
  });
  if (!ask.isConfirmed) return;
  byShift[sh].splice(idx, 1);
  if (!byShift[sh].length) delete byShift[sh];
  if (!Object.keys(byShift).length) delete all[dept];
  await window._saveWebGroups(all);
  await window.renderQuotaSettings();
};

window._bq = window._bq || { dept: null, shift: '', date: null, pending: {} };

window.bqPick = function(k, v) {
  window._bq[k] = v;
  if (k === 'shift') window._wgShift = v;
  window.renderQuotaSettings();
};

window.bqStep = function(key, d, n) {
  // key = dept|shift|team ; n = คนในกลุ่ม (ไว้คำนวณค่าอัตโนมัติ)
  const [dept, sh, team] = key.split('|');
  const P = window._bq.pending;
  const raw = P[key] !== undefined ? P[key] : window.getBreakMinRemainRaw(dept, sh, team);
  const autoRemain = n > 0 ? n - Math.min(n, window.breakCapByHeadcount(n)) : 1;
  let v = raw === null || raw === '' ? autoRemain : parseInt(raw, 10) || 0;
  v = Math.max(0, Math.min(99, v + d));
  P[key] = v;
  window.renderQuotaSettings();
};

window.bqStepU = function(keysCsv, d, n) {
  const keys = String(keysCsv).split(',').filter(Boolean);
  const P = window._bq.pending;
  const k0 = keys[0];
  const [dept, sh, team] = k0.split('|');
  const autoRemain = n > 0 ? n - Math.min(n, window.breakCapByHeadcount(n)) : 1;
  let saved = null;
  keys.forEach((k => { const [dd, ss, tt] = k.split('|'); const v = window.getBreakMinRemainRaw(dd, ss, tt); if (v !== null && (saved === null || v > saved)) saved = v; }));
  const pend = keys.map((k => P[k])).find((v => v !== undefined));
  const raw = pend !== undefined ? pend : saved;
  let v = raw === null || raw === '' ? autoRemain : parseInt(raw, 10) || 0;
  v = Math.max(0, Math.min(99, v + d));
  keys.forEach((k => { P[k] = v; }));
  window.renderQuotaSettings();
};

window.bqAuto = function(key) {
  window._bq.pending[key] = '';
  window.renderQuotaSettings();
};

window.bqNewGroup = async function(dept) {
  if (!window.sysRequireAdmin()) return;
  const sh = window._bq.shift;
  const teams = [ ...TEAM_LIST ].sort(((a, b) => a.localeCompare(b)));
  const inG = new Set(window.getWebGroupsOf(dept, sh).flat());
  const r = await Swal.fire({
    title: `<div style="font-size:15px;font-weight:900">รวมเว็บเป็นกลุ่มเดียวกัน</div><div style="font-size:11.5px;font-weight:700;color:var(--k-mute);margin-top:2px">แผนก ${dept} · ${sh} — เลือกอย่างน้อย 2 เว็บ</div>`,
    html: `<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;text-align:left">${teams.map((t => `<label style="display:flex;align-items:center;gap:8px;padding:8px 10px;border:1px solid var(--k-line2);border-radius:9px;cursor:pointer;font-weight:800;font-size:13px;${inG.has(t) ? 'opacity:.5' : ''}"><input type="checkbox" value="${t}" class="bq-gpick" ${inG.has(t) ? 'disabled' : ''}>${t}${inG.has(t) ? '<small style="font-size:10px;color:var(--k-mute);margin-left:auto">มีกลุ่มแล้ว</small>' : ''}</label>`)).join('')}</div>`,
    width: Math.min(560, window.innerWidth - 24), background: '#0b1120',
    showCancelButton: true, confirmButtonText: 'รวมกลุ่ม', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#b8901f', cancelButtonColor: '#475569',
    customClass: { popup: 'rounded-3xl border border-slate-700' },
    preConfirm: () => {
      const picked = [ ...Swal.getPopup().querySelectorAll('.bq-gpick:checked') ].map((x => x.value));
      if (picked.length < 2) { Swal.showValidationMessage('เลือกอย่างน้อย 2 เว็บ'); return false; }
      return picked;
    }
  });
  if (!r.isConfirmed || !r.value) return;
  const all = JSON.parse(JSON.stringify(window._breakWebGroups || {}));
  const byShift = window._wgNormalize(all, dept);
  const groups = Array.isArray(byShift[sh]) ? byShift[sh] : [];
  groups.push(r.value.slice().sort());
  byShift[sh] = groups;
  await window._saveWebGroups(all);
  await window.renderQuotaSettings();
};

window.renderQuotaSettings = async function() {
  const container = document.getElementById('quotaSettingsContainer');
  if (!container) return;
  const B = window._bq;
  const t = new Date;
  const today = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  if (!B.date) B.date = today;
  const shifts = window.getShiftIds();
  const SH_SHORT = {}; window.getShifts().forEach((sd => { SH_SHORT[sd.id] = sd.short; }));
  const depts = window.getQuotaDepts();
  if (!B.dept || !depts.includes(B.dept)) B.dept = depts[0];
  if (!shifts.includes(B.shift)) B.shift = shifts[0];
  window._wgShift = B.shift;
  const dept = B.dept, sh = B.shift;
  await window.loadBreakMinRemainCfg(true);
  await window.loadBreakWebGroups(true);
  let roster = null;
  try {
    const { data } = await appDB.from('settings').select('value').eq('key', `duty_roster_${dept}_${B.date}_${sh}`).maybeSingle();
    roster = data && data.value ? JSON.parse(data.value) : null;
  } catch (e) {}
  const cov = roster ? window.buildCoverageMap(roster, dept, sh) : null;
  const allTeams = [ ...TEAM_LIST ].sort(((a, b) => a.localeCompare(b)));
  const groups = window.getWebGroupsOf(dept, sh);
  const esc = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const pendCount = Object.keys(B.pending).length;
  const isAdmin = typeof window.sysIsAdmin === 'function' ? window.sysIsAdmin() : true;
  window._bq.auto = window._bq.auto || {};

  // คำนวณค่าของ "หน่วย" (เว็บเดี่ยว หรือทั้งกลุ่ม) — ค่าเฝ้าขั้นต่ำของกลุ่มใช้ค่าเดียวกันทุกเว็บในกลุ่ม
  const unit = (members, gi) => {
    const keys = members.map((m => `${dept}|${sh}|${m}`));
    const n = cov ? window.poolMembers(cov, dept, members[0]).members.size : 0;
    const own = m => cov && cov.combined && cov.combined[m] ? cov.combined[m].size : 0;
    const primSet = new Set, secSet = new Set;
    if (roster) members.forEach((m => { (roster[m] || []).forEach((u => { if (u && u.username && !String(u.username).includes('ขาดคน')) primSet.add(u.username); })); for (const t in roster) (roster[t] || []).forEach((u => { if (u && u.secondary_team === m && u.username) secSet.add(u.username); })); }));
    const np = primSet.size, ns = secSet.size;
    const capP = Math.min(np, window.breakCapByHeadcount(np)), capS = Math.min(ns, window.breakCapByHeadcount(ns));
    const roleTxt = cov && ns ? `<div class="bq-role">หลัก ${np} · รอง ${ns}</div>` : '';
    const roleCap = cov && ns ? `<div class="bq-role">หลัก ${capP} · รอง ${capS}</div>` : '';
    let saved = null;
    members.forEach((m => { const v = window.getBreakMinRemainRaw(dept, sh, m); if (v !== null && (saved === null || v > saved)) saved = v; }));
    const pend = keys.map((k => B.pending[k])).find((v => v !== undefined));
    const raw = pend !== undefined ? (pend === '' ? null : pend) : saved;
    const autoCap = Math.min(n, window.breakCapByHeadcount(n));
    const autoRemain = n > 0 ? n - autoCap : 1;
    keys.forEach((k => { window._bq.auto[k] = autoRemain; }));
    const cap = raw === null ? autoCap : n <= 1 ? n : Math.max(0, n - raw);
    const remain = raw === null ? autoRemain : raw;
    const custom = raw !== null && raw !== autoRemain;
    const dirty = pend !== undefined;
    const capCls = !cov ? 'bq-dim' : cap === 0 && n > 0 ? 'bq-bad' : 'bq-ok';
    const ctl = isAdmin
      ? `<span class="bq-q${custom ? ' on' : ''}"><button type="button" onclick="bqStepU('${esc(keys.join(','))}',-1,${n})">−</button><b>${remain}</b><button type="button" onclick="bqStepU('${esc(keys.join(','))}',1,${n})">+</button></span>${custom ? '<span class="bq-tag on">ตั้งเอง</span>' : ''}`
      : `<b>${remain}</b>${custom ? ' <span class="bq-tag on">ตั้งเอง</span>' : ''}`;
    const nCell = cov ? `<b>${n}</b>${roleTxt}` : '<span class="bq-dim">—</span>';
    const capCell = `<b class="${capCls}">${!cov ? 'ยังไม่จัด' : cap}</b>${roleCap}`;
    if (members.length === 1) {
      return `<tr class="${custom ? 'custom' : ''}${dirty ? ' dirty' : ''}"><td class="w"><b>${esc(members[0])}</b>${dirty ? '<i class="dot"></i>' : ''}</td><td class="n">${nCell}</td><td class="n">${capCell}</td><td class="ctl">${ctl}</td></tr>`;
    }
    const head = `<tr class="grp g${gi % 4}${custom ? ' custom' : ''}${dirty ? ' dirty' : ''}"><td class="w"><span class="material-icons">link</span><b>${esc(members.join(' + '))}</b>${dirty ? '<i class="dot"></i>' : ''}${isAdmin ? `<button type="button" class="bq-x" onclick="removeWebGroup('${esc(dept)}', ${gi})" title="แยกกลุ่ม"><span class="material-icons">close</span></button>` : ''}</td><td class="n">${nCell}</td><td class="n">${capCell}</td><td class="ctl">${ctl}</td></tr>`;
    const subs = members.map((m => `<tr class="sub g${gi % 4}"><td class="w"><span class="ind"></span>${esc(m)}</td><td class="n"><span class="bq-dim">${cov ? own(m) : '—'}</span></td><td class="n"><span class="bq-dim">รวมกับกลุ่ม</span></td><td></td></tr>`)).join('');
    return head + subs;
  };
  const grouped = new Set(groups.flat());
  const rows = groups.map(((g, gi) => unit(g.filter((m => allTeams.includes(m))), gi))).join('') + allTeams.filter((t => !grouped.has(t))).map((t => unit([ t ], 0))).join('');

  container.innerHTML = `
    <style>
      .bq{font-size:12.5px;color:var(--k-tx2)}
      .bq .bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px}
      .bq .bar .sp{flex:1}
      .bq .lb{font-size:11px;color:var(--k-mute);font-weight:800;white-space:nowrap}
      .bq .pill{height:28px;padding:0 12px;border-radius:999px;font-size:12px;font-weight:800;border:1px solid var(--k-line2);color:var(--k-tx3);background:transparent;cursor:pointer;display:inline-flex;align-items:center;gap:4px}
      .bq .pill.on{background:#E8C15A;color:#1b1406;border-color:#E8C15A}
      .bq .pill .x{font-size:13px;opacity:.6}.bq .pill .x:hover{opacity:1;color:var(--k-red-tx)}
      .bq .btn{height:30px;padding:0 12px;border-radius:8px;border:1px solid var(--k-line2);background:var(--k-btn);color:var(--k-tx2);font-weight:800;font-size:12px;cursor:pointer;display:inline-flex;align-items:center;gap:5px}
      .bq .btn:hover{background:var(--k-btn-h);color:var(--k-tx-strong)}
      .bq .btn .material-icons{font-size:15px}
      .bq .btn.primary{background:#E8C15A;border-color:#E8C15A;color:#1b1406}
      .bq .btn.primary:hover{background:#f0cf6e;color:#1b1406}
      .bq .btn.primary:disabled{opacity:.45;cursor:not-allowed}
      .bq .btn.ghost{background:transparent}
      .bq input[type=date]{height:30px;padding:0 8px;border-radius:8px;border:1px solid var(--k-line2);background:var(--k-field);color:var(--k-tx-strong);font-weight:800;font-size:12px;outline:none}
      .bq .rule{display:flex;align-items:center;gap:8px;padding:8px 12px;border:1px dashed var(--k-line2);border-radius:10px;background:var(--k-sunk);font-size:11.5px;color:var(--k-tx3);margin-bottom:10px;flex-wrap:wrap}
      .bq .rule b{color:var(--k-tx-strong)}
      .bq .rule .steps{display:inline-flex;gap:4px;flex-wrap:wrap}
      .bq .rule .steps span{padding:1px 6px;border-radius:5px;background:var(--k-panel2);border:1px solid var(--k-line);font-weight:800;font-size:10.5px;color:var(--k-tx2)}
      .bq .grps{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:10px}
      .bq .grp-chip{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:8px;font-weight:800;font-size:12px;border:1px solid}
      .bq .grp-chip .material-icons{font-size:14px;cursor:pointer;opacity:.7}.bq .grp-chip .material-icons:hover{opacity:1}
      .bq .g0{color:#fbbf24;border-color:rgba(251,191,36,.45);background:rgba(251,191,36,.08)}
      .bq .g1{color:#38bdf8;border-color:rgba(56,189,248,.45);background:rgba(56,189,248,.08)}
      .bq .g2{color:#a78bfa;border-color:rgba(167,139,250,.45);background:rgba(167,139,250,.08)}
      .bq .g3{color:#34d399;border-color:rgba(52,211,153,.45);background:rgba(52,211,153,.08)}
      .bq table{width:100%;border-collapse:separate;border-spacing:0;border:1px solid var(--k-line);border-radius:12px;overflow:hidden}
      .bq th{font-size:11px;color:var(--k-mute);font-weight:800;text-align:left;padding:8px 12px;background:var(--k-sunk);border-bottom:1px solid var(--k-line);white-space:nowrap}
      .bq td{padding:8px 12px;border-bottom:1px solid var(--k-line);vertical-align:middle}
      .bq tr:last-child td{border-bottom:0}
      .bq td.w b{color:var(--k-tx-strong);font-size:13px}
      .bq td.w .dot{display:inline-block;width:6px;height:6px;border-radius:50%;background:#E8C15A;margin-left:6px;vertical-align:middle;box-shadow:0 0 6px #E8C15A}
      .bq td.n b{color:var(--k-tx-strong);font-size:13px}
      .bq tr.custom td{background:rgba(232,193,90,.04)}
      .bq .bq-ok{color:var(--k-green-tx)}.bq .bq-bad{color:var(--k-red-tx)}.bq .bq-dim{color:var(--k-mute3)}
      .bq .bq-grp{display:inline-flex;align-items:center;gap:4px;font-size:11px;font-weight:800;padding:2px 8px;border-radius:6px;border:1px solid}
      .bq .bq-grp .material-icons{font-size:12px}
      .bq td.ctl{white-space:nowrap}
      .bq .bq-q{display:inline-flex;align-items:center;border:1px solid var(--k-line2);border-radius:7px;background:var(--k-field);overflow:hidden;vertical-align:middle}
      .bq .bq-q.on{border-color:rgba(232,193,90,.6)}
      .bq .bq-q button{width:26px;height:26px;border:0;background:transparent;color:var(--k-tx3);cursor:pointer;font-weight:900;font-size:14px;padding:0}
      .bq .bq-q button:hover{background:var(--k-btn-h);color:var(--k-tx-strong)}
      .bq .bq-q b{min-width:26px;text-align:center;font-weight:900;color:var(--k-tx-strong);font-size:13px}
      .bq .bq-q.on b{color:#E8C15A}
      .bq .bq-tag{font-size:10px;font-weight:800;color:var(--k-mute);margin-left:8px}
      .bq .bq-tag.on{color:#E8C15A}
      .bq .bq-mini{height:22px;padding:0 7px;border-radius:6px;border:1px solid var(--k-line2);background:transparent;color:var(--k-tx3);font-size:10.5px;font-weight:800;cursor:pointer;margin-left:8px}
      .bq .bq-mini:hover{background:var(--k-btn-h);color:var(--k-tx-strong)}
      .bq tr.grp td{background:rgba(255,255,255,.025);border-top:1px solid var(--k-line2)}
      .bq tr.grp td.w{border-left:3px solid;padding-left:9px}
      .bq tr.grp td.w .material-icons{font-size:14px;vertical-align:-3px;margin-right:6px}
      .bq tr.grp.g0 td.w{border-left-color:#fbbf24}.bq tr.grp.g1 td.w{border-left-color:#38bdf8}.bq tr.grp.g2 td.w{border-left-color:#a78bfa}.bq tr.grp.g3 td.w{border-left-color:#34d399}
      .bq tr.grp.g0 td.w .material-icons{color:#fbbf24}.bq tr.grp.g1 td.w .material-icons{color:#38bdf8}.bq tr.grp.g2 td.w .material-icons{color:#a78bfa}.bq tr.grp.g3 td.w .material-icons{color:#34d399}
      .bq tr.sub td{padding-top:4px;padding-bottom:4px;font-size:11.5px;color:var(--k-tx3)}
      .bq tr.sub td.w{border-left:3px solid;padding-left:9px}
      .bq tr.sub.g0 td.w{border-left-color:rgba(251,191,36,.35)}.bq tr.sub.g1 td.w{border-left-color:rgba(56,189,248,.35)}.bq tr.sub.g2 td.w{border-left-color:rgba(167,139,250,.35)}.bq tr.sub.g3 td.w{border-left-color:rgba(52,211,153,.35)}
      .bq tr.sub .ind{display:inline-block;width:14px;height:1px;border-top:1px dashed var(--k-line3);margin:0 8px 3px 6px}
      .bq .bq-x{border:0;background:transparent;color:var(--k-mute);cursor:pointer;margin-left:8px;vertical-align:middle;padding:0}
      .bq .bq-x .material-icons{font-size:14px;margin:0}
      .bq .bq-x:hover{color:var(--k-red-tx)}
      .bq .bq-role{font-size:10.5px;color:var(--k-mute);font-weight:700;margin-top:2px;white-space:nowrap}
      .bq .foot{display:flex;align-items:center;gap:8px;margin-top:10px;font-size:11.5px;color:var(--k-mute);flex-wrap:wrap}
      .bq .foot .sp{flex:1}
    </style>
    <div class="bq">
      <div class="bar">
        <span class="lb">แผนก</span>
        ${depts.map((d => `<button type="button" class="pill${d === dept ? ' on' : ''}" onclick="bqPick('dept','${esc(d)}')">${esc(d)}${isAdmin && depts.length > 1 && d === dept ? `<span class="material-icons x" onclick="event.stopPropagation();removeQuotaDept('${esc(d)}')" title="เอาแผนกนี้ออกจากหน้านี้">close</span>` : ''}</button>`)).join('')}
        ${isAdmin ? `<select id="quotaDeptPicker" class="pill" style="padding-right:6px" onchange="if(this.value){addQuotaDept()}"><option value="">+ เพิ่มแผนก</option>${(typeof window.getSystemDepts === 'function' ? window.getSystemDepts() : []).filter((d => !depts.includes(d))).map((d => `<option value="${esc(d)}">${esc(d)}</option>`)).join('')}</select>` : ''}
        <span class="lb" style="margin-left:10px">กะ</span>
        ${shifts.map((s => `<button type="button" class="pill${s === sh ? ' on' : ''}" onclick="bqPick('shift','${s}')">${SH_SHORT[s]}</button>`)).join('')}
        <span class="sp"></span>
        <span class="lb">ดูคนของวันที่</span>
        <input type="date" id="capPreviewDate" value="${esc(B.date)}" onchange="bqPick('date', this.value)">
      </div>
      <div class="rule">
        <span class="material-icons" style="font-size:15px;color:#E8C15A">info</span>
        <span>นับคนของเว็บ <b>หลัก + รอง</b> (ถ้าจับกลุ่ม นับรวมทั้งกลุ่ม) → พักพร้อมกันได้:</span>
        <span class="steps"><span>≤4 → 1</span><span>5–7 → 2</span><span>8–10 → 3</span><span>11–14 → 4</span><span>15–20 → 5</span><span>21–25 → 6</span><span>26–30 → 7</span><span>31+ → 8…</span></span>
        <span>· ถ้ามีหน้าที่รอง คิดโควตาแยก <b>หลัก/รอง</b> ด้วยขั้นเดียวกัน · ระบบคิด <b>เฝ้าขั้นต่ำ</b> ให้เอง ถ้าอยากต่างกด −/+ แล้วบันทึก</span>
      </div>
      <div class="grps">
        <span class="lb">กลุ่มเว็บร่วมกัน (${SH_SHORT[sh]}): ${groups.length ? groups.length + ' กลุ่ม — นับคนรวมกัน ผลัดกันพัก' : 'ยังไม่มี — นับแยกเว็บใครเว็บมัน'}</span>
        ${isAdmin ? `<button type="button" class="btn ghost" onclick="bqNewGroup('${esc(dept)}')"><span class="material-icons">add</span>สร้างกลุ่ม</button>${groups.length ? `<button type="button" class="btn ghost" onclick="copyWebGroupsToAllShifts('${esc(dept)}')" title="เอากลุ่มของกะนี้ไปใช้กับอีก 2 กะ">ใช้กับทุกกะ</button>` : ''}` : ''}
      </div>
      <table>
        <thead><tr><th style="width:42%">เว็บ / กลุ่ม</th><th style="width:14%">คน (${esc(SH_SHORT[sh])})</th><th style="width:18%">พักพร้อมกันได้</th><th>เฝ้าขั้นต่ำ</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <div class="foot">
        <span>${cov ? `ตารางหน้าที่ ${esc(dept)} · ${esc(sh)} · ${esc(B.date)}` : `ยังไม่ได้จัดหน้าที่ ${esc(dept)} · ${esc(sh)} · ${esc(B.date)} — ตัวเลขคนจะขึ้นเมื่อจัดแล้ว`}</span>
        <span class="sp"></span>
        ${isAdmin ? `<button type="button" class="btn primary" onclick="saveBreakMinRemain()" ${pendCount ? '' : 'disabled'}><span class="material-icons">save</span>บันทึก${pendCount ? ` (${pendCount})` : ''}</button>` : ''}
      </div>
    </div>`;
};

window.saveBreakMinRemain = async function() {
  if (!window.sysRequireAdmin()) return;
  const P = window._bq.pending;
  const keys = Object.keys(P);
  if (!keys.length) return;
  const cfg = JSON.parse(JSON.stringify(window._breakMinRemainCfg || {}));
  const autoOf = window._bq.auto || {};
  keys.forEach((key => {
    const [dept, sh, team] = key.split('|');
    if (!dept || !sh || !team) return;
    if (P[key] === '' || P[key] === null || (autoOf[key] !== undefined && parseInt(P[key], 10) === autoOf[key])) {
      if (cfg[dept] && cfg[dept][sh]) { delete cfg[dept][sh][team]; if (!Object.keys(cfg[dept][sh]).length) delete cfg[dept][sh]; if (!Object.keys(cfg[dept]).length) delete cfg[dept]; }
      return;
    }
    ((cfg[dept] = cfg[dept] || {})[sh] = cfg[dept][sh] || {})[team] = Math.max(0, Math.min(99, parseInt(P[key], 10) || 0));
  }));
  // เตือนถ้ามีช่องที่ตั้งจน "พักได้ 0"
  const zero = [ ...document.querySelectorAll('#quotaSettingsContainer tr.dirty td.n b.bq-bad') ].length;
  if (zero > 0) {
    const r = await Swal.fire({ title: 'มีเว็บที่จะพักไม่ได้เลย', html: `มี <b>${zero} เว็บ</b> ที่ตั้งเฝ้าขั้นต่ำจน "พักได้ 0"<br>คนเว็บนั้นในกะนั้นจะกดจองพักไม่ได้ทั้งวัน — ยืนยันบันทึก?`, icon: 'warning', showCancelButton: true, confirmButtonText: 'บันทึกเลย', cancelButtonText: 'กลับไปแก้' });
    if (!r.isConfirmed) return;
  }
  try {
    const { error } = await appDB.from('settings').upsert([ { key: 'break_min_remain', value: JSON.stringify(cfg) } ]);
    if (error) throw error;
    window._bq.pending = {};
    await window.loadBreakMinRemainCfg(true);
    try { await appDB.from('system_logs').insert([ { action_type: 'ตั้งค่าเหลือเฝ้าหน้างาน', performed_by: window.currentUser?.username || 'admin', target_details: `อัปเดตเฝ้าขั้นต่ำ ${keys.length} ช่อง: ${keys.map((k => k.replace(/\|/g, ' '))).join(', ')}` } ]); } catch (e) {}
    Swal.fire({ icon: 'success', title: 'บันทึกแล้ว', text: 'มีผลกับการจองพักทันที', timer: 1500, showConfirmButton: false });
    window.renderQuotaSettings();
  } catch (e) {
    Swal.fire('บันทึกไม่สำเร็จ', e.message, 'error');
  }
};

window.renderQuotaHistory = async function() {
  const c = document.getElementById('quotaHistoryContainer');
  if (!c) return;
  c.innerHTML = '<div class="text-center py-10 text-gray-500"><span class="material-icons animate-spin mb-2 text-2xl">sync</span><br>กำลังโหลดประวัติ...</div>';
  try {
    const {data: data, error: error} = await appDB.from('system_logs').select('*').in('action_type', [ 'สุ่มจัดหน้าที่', 'ย้ายหน้าที่', 'ล้างตารางงาน', 'กู้คืนตารางงาน' ]).order('created_at', {
      ascending: false
    }).limit(80);
    if (error) throw error;
    if (!data || data.length === 0) {
      c.innerHTML = '<div class="text-center py-10 text-gray-500 text-sm">ยังไม่มีประวัติ</div>';
      return;
    }
    const esc = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const fmt = d => new Date(d).toLocaleString('th-TH', {
      day: '2-digit',
      month: 'short',
      year: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
    let html = '<div class="space-y-2">';
    data.forEach((log => {
      let badge = 'bg-slate-700 text-slate-200 border-slate-600';
      if (log.action_type === 'สุ่มจัดหน้าที่') badge = 'bg-indigo-900/40 text-indigo-300 border-indigo-700/50'; else if (log.action_type === 'ย้ายหน้าที่') badge = 'bg-purple-900/40 text-purple-300 border-purple-700/50'; else if (log.action_type === 'ล้างตารางงาน') badge = 'bg-red-900/40 text-red-300 border-red-700/50'; else if (log.action_type === 'กู้คืนตารางงาน') badge = 'bg-emerald-900/40 text-emerald-300 border-emerald-700/50';
      html += `\n            <div class="bg-slate-800/50 border border-slate-700 rounded-xl p-2.5 text-[11px]">\n                <div class="flex flex-wrap items-center gap-2">\n                    <span class="font-mono text-gray-400">${fmt(log.created_at)}</span>\n                    <span class="${badge} border px-2 py-0.5 rounded-md font-bold">${esc(log.action_type)}</span>\n                    <span class="text-gray-500">โดย <b class="text-white">${esc(log.performed_by)}</b></span>\n                </div>\n                <div class="text-gray-300 mt-1 whitespace-pre-wrap break-words">${esc(log.target_details)}</div>\n            </div>`;
    }));
    html += '</div>';
    c.innerHTML = html;
  } catch (e) {
    c.innerHTML = `<div class="text-center py-6 text-red-400 text-sm">โหลดประวัติไม่สำเร็จ: ${e.message}</div>`;
  }
};
