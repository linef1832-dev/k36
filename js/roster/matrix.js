(function() {
  // =====================================================================
  //  มุมมอง "ตาราง" (matrix) — ย้ายมาจากตารางผู้สอน OD ของหน้าเก่า
  //  แถว = พนักงาน · คอลัมน์ = เว็บทุกเว็บ + งานพิเศษ
  //  คลิกช่องวนสถานะ: ไม่ทำ → S (รอง/ซัพ) → Job (หลัก) → ไม่ทำ  **คลิกปุ๊บบันทึกปั๊บ**
  //  เว็บ  : Job = อยู่ในเว็บนั้นของตารางเวร (duty_roster_*) · S = เว็บรอง (duty_multi_sup_* / duty_odql_sup_*)
  //  งาน   : Job = หลัก · S = ซัพ ของหน้าที่พิเศษ (duty_important_assign_*)
  //  เปิด/ปิดต่อแท็บที่ ตั้งค่า → มุมมองตาราง
  // =====================================================================
  const $ = id => document.getElementById(id);
  const esc = v => window.escapeHtml ? window.escapeHtml(v) : String(v == null ? '' : v);
  const escA = v => String(v == null ? '' : v).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '&quot;');
  const Swal = () => window.Swal && window.Swal.mixin ? window.Swal.mixin({ customClass: { popup: 'rs-pop' } }) : window.Swal;
  const ctx = () => (typeof window.rsCtx === 'function' ? window.rsCtx() : null);
  const isPh = u => !u || !u.id || String(u.username || '').includes('ขาดคน');
  // สีประจำเว็บ (คงที่ต่อชื่อเว็บ) ไว้ไล่คอลัมน์ให้แยกออกจากกัน
  const WEB_HUE = {};
  function hueOf(w) {
    if (WEB_HUE[w] != null) return WEB_HUE[w];
    let h = 0;
    for (let i = 0; i < w.length; i++) h = (h * 31 + w.charCodeAt(i)) % 360;
    return (WEB_HUE[w] = h);
  }
  const M = { sups: {}, supKey: '', busy: false, seenKey: '', seen: new Map(), q: { timer: null, saving: false, dirty: false, logs: [], roster: null } };

  window.rsMxSupsMap = function() { return M.supKey ? M.sups : null; };
  window.rsMxReset = function() { M.supKey = ''; M.sups = {}; };
  window.rsMxEnabled = function() { const c = ctx(); return !!(c && c.tab && c.tab.matrix); };

  // ---- เว็บรองหลายเว็บต่อคน (คีย์เดียวกับหน้าเก่า) ----
  async function loadSups(c, roster) {
    if (M.supKey === c.supKey && M.sups) { if (window.RS) window.RS.sups = M.sups; return M.sups; }
    // หน้าหลักดึงคีย์นี้มาพร้อม query เดียวแล้ว (core: S.sups) — ใช้ของนั้นก่อน
    let sups = {};
    const shared = (window.RS || {}).sups;
    if (shared && typeof shared === 'object') sups = JSON.parse(JSON.stringify(shared));
    else try {
      const { data } = await appDB.from('settings').select('value').eq('key', c.supKey).maybeSingle();
      if (data && data.value) sups = JSON.parse(data.value) || {};
    } catch (e) {}
    // เติมจาก secondary_team ที่อยู่ในตารางเวร (ของที่จัดจากมุมมองอื่น)
    Object.values(roster || {}).forEach((arr => (arr || []).forEach((x => {
      if (!x || !x.id || !x.secondary_team) return;
      const k = String(x.id);
      if (!Array.isArray(sups[k])) sups[k] = [];
      if (!sups[k].includes(x.secondary_team)) sups[k].push(x.secondary_team);
    }))));
    M.supKey = c.supKey; M.sups = sups;
    if (window.RS) window.RS.sups = sups;   // ให้มุมมองอื่นเห็นชุดเดียวกัน
    return sups;
  }
  const supsOf = uid => (M.sups || {})[String(uid)] || [];
  const cellOf = (roster, u, web) => ((roster[web] || []).some((x => !isPh(x) && String(x.id) === String(u.id))) ? 'job' : supsOf(u.id).includes(web) ? 'sup' : 'not');

  // ---- บันทึก (หน่วง 0.35 วิ รวบหลายคลิก) ----
  function queueSave(c, roster, logText) {
    const q = M.q;
    q.roster = roster; q.logs.push(logText); q.dirty = true;
    if (q.timer) clearTimeout(q.timer);
    q.timer = setTimeout((() => flush(c)), 350);
    paintSaving(true);
  }
  async function flush(c) {
    const q = M.q;
    q.timer = null;
    if (q.saving) { q.dirty = true; return; }
    q.dirty = false; q.saving = true;
    const logs = q.logs.splice(0), roster = q.roster;
    try {
      if (typeof window.clearSettingCache === 'function') window.clearSettingCache();
      const { error } = await appDB.from('settings').upsert([
        { key: c.rosterKey, value: JSON.stringify(roster || {}) },
        { key: c.supKey, value: JSON.stringify(M.sups || {}) }
      ]);
      if (error) throw error;
      if (typeof window.rsSetSaved === 'function') window.rsSetSaved(roster);
      if (logs.length) appDB.from('system_logs').insert(logs.map((t => ({ action_type: 'จัดหน้าที่', performed_by: c.me && c.me.username || '', target_details: t })))).then((() => {}), (() => {}));
      if (typeof window.debouncedBroadcast === 'function') window.debouncedBroadcast('duty-updates', 'force_reload', 250);
      paintSaving(false);
    } catch (err) {
      paintSaving(false, true);
      Swal().fire('บันทึกไม่สำเร็จ', (err && err.message || String(err)) + '<br><span style="font-size:12px;opacity:.8">ระบบจะโหลดข้อมูลใหม่</span>', 'error');
      if (typeof window.rosterReload === 'function') window.rosterReload();
    } finally {
      q.saving = false;
      if (q.dirty && !q.timer) flush(c);
    }
  }
  function paintSaving(on, err) {
    const el = $('rsMxSave');
    if (!el) return;
    el.className = 'rs-mxsave' + (on ? ' on' : err ? ' err' : ' ok');
    el.innerHTML = on ? '<span class="material-icons">sync</span>กำลังบันทึก…' : err ? '<span class="material-icons">error_outline</span>บันทึกไม่สำเร็จ' : '<span class="material-icons">cloud_done</span>บันทึกแล้ว';
  }

  // ---- คลิกช่อง ----
  window.rsMxCycle = async function(td) {
    const c = ctx();
    if (!c || !c.admin || M.busy) return;
    if (c.draft) return Swal().fire({ icon: 'info', title: 'มีร่างที่ยังไม่ได้บันทึก', text: 'กด "บันทึก" หรือ "ยกเลิก" ที่แถบด้านบนก่อน แล้วค่อยแก้ในมุมมองตาราง (มุมมองนี้บันทึกทันทีทุกคลิก)' });
    const uid = td.dataset.uid, kind = td.dataset.kind, key = td.dataset.key, name = td.dataset.name;
    const cur = td.classList.contains('job') ? 'job' : td.classList.contains('sup') ? 'sup' : 'not';
    const secOn = kind === 'task' || typeof window.rsSecOn !== 'function' || window.rsSecOn();
    const next = cur === 'not' ? (secOn ? 'sup' : 'job') : cur === 'sup' ? 'job' : (secOn ? 'not' : 'not');
    const lb = next === 'job' ? 'หลัก' : next === 'sup' ? 'รอง' : 'ไม่ทำ';

    if (kind === 'task') {
      if (typeof window.rsImpSetState !== 'function') return;
      M.busy = true; td.classList.add('busy'); paintSaving(true);
      const ok = await window.rsImpSetState(key, name, next);
      M.busy = false;
      paintSaving(false, !ok);
      if (typeof window.rosterRender === 'function') window.rosterRender();
      return;
    }

    // ช่องเว็บ: แก้ตารางเวรที่บันทึกไว้ตรง ๆ
    const base = c.saved || {};
    const roster = {};
    c.teams.forEach((t => { roster[t] = (base[t] || []).map((x => Object.assign({}, x))); }));
    const u = (c.active || []).find((x => String(x.id) === String(uid))) || { id: uid, username: name };
    const mine = supsOf(uid).filter((w => w !== key));
    const here = (roster[key] || []).find((x => !isPh(x) && String(x.id) === String(uid)));
    if (next === 'job') {
      if (!roster[key]) roster[key] = [];
      const ph = roster[key].findIndex(isPh);
      const entry = { id: u.id, username: u.username, secondary_team: mine[0] || null, assigned_by: c.me && c.me.username || '', assigned_at: new Date().toISOString() };
      if (ph >= 0) roster[key][ph] = entry; else roster[key].push(entry);
      M.sups[String(uid)] = mine;
    } else if (next === 'sup') {
      if (here) roster[key] = roster[key].filter((x => x !== here));
      const multi = typeof window.rsSecMulti === 'function' ? window.rsSecMulti() : true;
      M.sups[String(uid)] = multi ? [ ...mine, key ] : [ key ];
    } else {
      if (here) roster[key] = roster[key].filter((x => x !== here));
      M.sups[String(uid)] = mine;
    }
    if (!(M.sups[String(uid)] || []).length) delete M.sups[String(uid)];
    if (window.RS) window.RS.sups = M.sups;
    const firstSup = (M.sups[String(uid)] || [])[0] || null;
    c.teams.forEach((t => (roster[t] || []).forEach((x => { if (x && String(x.id) === String(uid)) x.secondary_team = firstSup; }))));
    if (typeof window.rsSetSaved === 'function') window.rsSetSaved(roster);
    queueSave(c, roster, `ตาราง: ${u.username} เว็บ [${key}] → ${lb}`);
    if (typeof window.rosterRender === 'function') window.rosterRender();
  };

  // ---- คัดลอกไปวางในชีต/Excel ----
  window.rsMxCopy = async function() {
    const c = ctx();
    if (!c) return;
    const roster = c.saved || {};
    const tasks = typeof window.rsImpTaskList === 'function' && c.tab && c.tab.special !== false ? window.rsImpTaskList() : [];
    const rows = people(c).map((u => {
      const cells = c.teams.map((w => ({ job: 'Job', sup: 'S', not: '' })[cellOf(roster, u, w)]));
      const tcells = tasks.map((t => ({ job: 'Job', sup: 'S', not: '' })[typeof window.rsImpStateOf === 'function' ? window.rsImpStateOf(t, u.username) : 'not']));
      return [ u.username, shiftShort(c, u), (window.rsBreaksOf ? window.rsBreaksOf(u.username) : []).join(' ') ].concat(cells, tcells).join('\t');
    }));
    const head = [ 'รายชื่อ', 'กะ', 'เวลาพัก' ].concat(c.teams, tasks).join('\t');
    const text = [ head ].concat(rows).join('\n');
    try { await navigator.clipboard.writeText(text); Swal().fire({ icon: 'success', title: 'คัดลอกแล้ว', text: 'วางในชีต/Excel ได้เลย', timer: 1200, showConfirmButton: false }); }
    catch (e) { Swal().fire({ icon: 'info', title: 'คัดลอกไม่ได้', html: '<textarea style="width:100%;height:160px;font-size:11px" readonly>' + esc(text) + '</textarea>' }); }
  };

  const shiftShort = (c, u) => { const sh = (c.shiftToday || {})[String(u.id)] || u.allowed_shift || ''; return typeof window.shiftShort === 'function' && window.isShiftId && window.isShiftId(sh) ? window.shiftShort(sh) : String(sh || '-').replace('กะ', ''); };
  // รายชื่อแถว: คนที่มาวันนี้ + คนที่อยู่ในตารางเวร + คนที่เคยแสดงในรอบนี้
  // (กันแถวหายตอนเอาคนออกจากเว็บสุดท้าย จนกดใส่กลับไม่ได้)
  function people(c) {
    const roster = c.saved || {};
    const key = c.rosterKey;
    if (M.seenKey !== key) { M.seenKey = key; M.seen = new Map(); }
    const seen = new Set, out = [];
    const add = u => { if (!u || !u.id || seen.has(String(u.id))) return; seen.add(String(u.id)); out.push(u); M.seen.set(String(u.id), { id: u.id, username: u.username, allowed_shift: u.allowed_shift }); };
    (c.active || []).forEach(add);
    Object.values(roster).forEach((arr => (arr || []).forEach((x => { if (!isPh(x)) add(x); }))));
    M.seen.forEach((u => add(u)));
    out.sort(((a, b) => String(shiftShort(c, a)).localeCompare(String(shiftShort(c, b))) || String(a.username).localeCompare(String(b.username))));
    return out;
  }

  // ---- วาดตาราง ----
  window.rsMxRender = async function(wrap) {
    const c = ctx();
    if (!c || !wrap) return;
    const roster = c.saved || {};
    await loadSups(c, roster);
    const tasks = typeof window.rsImpTaskList === 'function' && c.tab && c.tab.special !== false ? window.rsImpTaskList() : [];
    const list = people(c);
    const canEdit = c.admin;
    const secOn = typeof window.rsSecOn !== 'function' || window.rsSecOn();
    const keepX = (wrap.querySelector('.rs-mxwrap') || {}).scrollLeft || 0;
    const cell = (state, u, kind, key, locked, col) => `<td class="rs-mxc ${state}${canEdit && !locked ? ' ed' : ''}${locked ? ' lk' : ''}${col % 2 ? ' alt' : ''}" data-uid="${esc(String(u.id))}" data-name="${escA(u.username)}" data-kind="${kind}" data-key="${escA(key)}"${canEdit && !locked ? ' onclick="rsMxCycle(this)"' : ''} title="${esc(u.username)} · ${esc(key)}${locked ? ' (ล็อกประจำ)' : ''}"><i>${state === 'job' ? '<span class="material-icons">check</span>' : state === 'sup' ? 'S' : ''}</i></td>`;
    const head1 = `<th rowspan="2" class="rs-mxh f1">รายชื่อ</th><th rowspan="2" class="rs-mxh f2">กะ</th><th rowspan="2" class="rs-mxh f3">เวลาพัก</th>`
      + `<th colspan="${c.teams.length}" class="rs-mxh grp">เว็บที่ดูแล <small>${secOn ? '✓ = หลัก · S = รอง' : '✓ = หลัก'}</small></th>`
      + (tasks.length ? `<th colspan="${tasks.length}" class="rs-mxh grp t first">หน้าที่พิเศษ</th>` : '');
    const head2 = c.teams.map(((w, i) => `<th class="rs-mxh web${i % 2 ? ' alt' : ''}" style="--wc:hsl(${hueOf(w)} 70% 62%)">${esc(w)}</th>`)).join('')
      + tasks.map(((t, i) => `<th class="rs-mxh task${i % 2 ? ' alt' : ''}${i === 0 ? ' first' : ''}" title="${esc(t)}"><span>${esc(t)}</span></th>`)).join('');
    const rows = list.map((u => {
      const away = c.leaves && c.leaves.has(String(u.id));
      const isMe = c.me && String(c.me.id) === String(u.id);
      const brk = (window.rsBreaksOf ? window.rsBreaksOf(u.username) : []);
      let r = `<tr class="rs-mxr${away ? ' lv' : ''}${isMe ? ' me' : ''}">`
        + `<td class="rs-mxn f1">${esc(u.username)}${isMe ? ' <em>คุณ</em>' : ''}${away ? ` <small>(${esc((c.statusLabel || {})[(c.leaveByUser || {})[String(u.id)]] || 'ไม่มา')})</small>` : ''}</td>`
        + `<td class="rs-mxb f2">${esc(shiftShort(c, u))}</td>`
        + `<td class="rs-mxb f3${brk.length ? '' : ' none'}" title="${brk.length ? 'เวลาพัก: ' + esc(brk.join(', ')) : 'ยังไม่ได้ลงเวลาพัก'}">${brk.length ? brk.map((t => `<span>${esc(String(t).slice(0, 5))}</span>`)).join('') : '-'}</td>`;
      r += c.teams.map(((w, i) => cell(cellOf(roster, u, w), u, 'web', w, false, i))).join('');
      r += tasks.map(((t, i) => cell(typeof window.rsImpStateOf === 'function' ? window.rsImpStateOf(t, u.username) : 'not', u, 'task', t, typeof window.rsImpLockedOf === 'function' && window.rsImpLockedOf(t, u.username), i))).join('');
      return r + '</tr>';
    })).join('');
    const sum = c.teams.map((w => ({ j: list.filter((u => cellOf(roster, u, w) === 'job')).length, s: list.filter((u => cellOf(roster, u, w) === 'sup')).length })));
    const tsum = tasks.map((t => typeof window.rsImpCountOf === 'function' ? window.rsImpCountOf(t) : { main: 0, support: 0 }));
    const foot = `<tr class="rs-mxf"><td class="f1">รวม หลัก / รอง</td><td class="f2"></td><td class="f3"></td>`
      + sum.map(((x, i) => `<td class="${i % 2 ? 'alt' : ''}"><b>${x.j}</b><small>/${x.s}</small></td>`)).join('')
      + tsum.map(((x, i) => `<td class="${i % 2 ? 'alt ' : ''}${i === 0 ? 'first' : ''}"><b>${x.main}</b><small>/${x.support}</small></td>`)).join('') + '</tr>';
    wrap.innerHTML = `${c.draft ? '<div class="rs-mxdraft"><span class="material-icons">edit_note</span>ตารางนี้แสดงข้อมูลที่<b>บันทึกแล้ว</b> — มีร่างค้างอยู่ ให้กด "บันทึก" หรือ "ยกเลิก" ที่แถบด้านบนก่อน แล้วค่อยแก้ในมุมมองตาราง</div>' : ''}<div class="rs-mxtop">
        <div class="rs-mxlg"><span class="k job"><span class="material-icons">check</span></span>หลัก${secOn ? '<span class="k sup">S</span>รอง/ซัพ' : ''}<span class="k not"></span>ไม่ทำ${canEdit ? ' · คลิกช่องเพื่อสลับ บันทึกทันที' : ''}</div>
        <span id="rsMxSave" class="rs-mxsave"></span>
        <button type="button" class="rs-btn sm" onclick="rsMxCopy()"><span class="material-icons">content_copy</span>คัดลอกตาราง</button>
      </div>
      <div class="rs-mxwrap"><table class="rs-mxt"><thead><tr>${head1}</tr><tr>${head2}</tr></thead><tbody>${rows || `<tr><td colspan="${3 + c.teams.length + tasks.length}" class="rs-empty">ไม่มีพนักงานในกะนี้</td></tr>`}</tbody>${list.length ? `<tfoot>${foot}</tfoot>` : ''}</table></div>`;
    const w = wrap.querySelector('.rs-mxwrap');
    if (w && keepX) w.scrollLeft = keepX;
  };
})();
