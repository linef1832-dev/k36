(function() {
  // =====================================================================
  //  หน้าที่ประจำ / พิเศษ — ในหน้าจัดหน้าที่ใหม่
  //  ใช้ข้อมูลชุดเดียวกับหน้าเดิม (ไม่ต้องย้ายข้อมูล):
  //    settings.duty_important_tasks_list_{dept}_{shift}       = [ชื่องาน]
  //    settings.duty_important_task_cfg_{dept}_{shift}         = { งาน: {main, support} }
  //    settings.duty_important_assign_{dept}_{date}_{shift}    = { งาน: {main:[ชื่อ], support:[ชื่อ]} }
  //    settings.duty_important_permanent_lock_{dept}_{shift}   = { งาน: {main:[ชื่อ], support:[ชื่อ]} }  (🔒 ประจำ)
  //  ทุกการเปลี่ยนแปลงลง system_logs (action_type = 'หน้าที่พิเศษ')
  // =====================================================================
  const S = () => window.RS || {};
  const $ = id => document.getElementById(id);
  const esc = v => window.escapeHtml ? window.escapeHtml(v) : String(v == null ? '' : v);
  const escJ = v => String(v == null ? '' : v).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '&quot;');
  const Swal = () => window.Swal && window.Swal.mixin ? window.Swal.mixin({ width: Math.min(460, (window.innerWidth || 1280) - 24), customClass: { popup: 'rs-pop' } }) : window.Swal;
  const me = () => window.currentUser || null;
  const admin = () => typeof window.rosterIsAdmin === 'function' && window.rosterIsAdmin();
  const tab = () => { const s = S(); return (s.tabs || [])[s.tabIdx] || {}; };
  const enabled = () => tab().special !== false;
  // กฎการสุ่ม (ตั้งต่อแท็บที่ ตั้งค่า → หน้าที่พิเศษ) — ไม่มีค่า = เปิดทุกข้อ, gap null = ตามเว้นซ้ำเว็บ
  // กฎ: gap (null = ตามเว้นซ้ำเว็บ, 0 = ไม่เลี่ยงซ้ำ) · multiMain (คนไม่พอ → หลักหลายงาน) · keep (กดสุ่ม = เติมเฉพาะที่ขาด)
  const rules = () => { const r = tab().specialRules || {}; const g = r.gap === null || r.gap === undefined ? null : parseInt(r.gap); return { gap: r.avoidRepeat === false ? 0 : (g === null || isNaN(g) ? null : Math.max(0, Math.min(30, g))), multiMain: r.multiMain !== undefined ? !!r.multiMain : r.oneMain === false, keep: r.keep !== false }; };
  const gapDays = () => { const r = rules(); return r.gap === null ? Math.max(0, parseInt(S().gap) || 0) : r.gap; };
  const todayStr = () => { try { const d = window.k36WorkDate && window.k36WorkDate(); if (d) return d; } catch (e) {} const t = new Date; return new Date(t - t.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
  const addDays = (ds, n) => { const d = new Date(ds + 'T00:00:00'); d.setDate(d.getDate() + n); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };

  // ---- ข้อมูลของ แผนก/กะ/วัน ที่เปิดอยู่
  const I = window.RSI = window.RSI || { key: '', list: [], cfg: {}, assign: {}, lock: {}, loaded: false };
  const keys = () => { const s = S(); return {
    dept: s.dept, shift: s.shift, date: s.date,
    list: `duty_important_tasks_list_${s.dept}_${s.shift}`,
    cfg: `duty_important_task_cfg_${s.dept}_${s.shift}`,
    assign: `duty_important_assign_${s.dept}_${s.date}_${s.shift}`,
    lock: `duty_important_permanent_lock_${s.dept}_${s.shift}`
  }; };

  // ---- normalize (เหมือนหน้าเดิม)
  const arr = x => (Array.isArray(x) ? x : x ? [ x ] : []).map((v => String(v).trim())).filter(Boolean);
  function normTeam(v) {
    if (!v) return null;
    let t;
    if (typeof v === 'string' || Array.isArray(v)) t = { main: arr(v), support: [] };
    else if (typeof v === 'object') t = { main: arr(v.main), support: arr(v.support) };
    else return null;
    t.main = [ ...new Set(t.main) ];
    t.support = [ ...new Set(t.support) ].filter((n => !t.main.includes(n)));
    return t.main.length || t.support.length ? t : null;
  }
  function normMap(m) { const out = {}; if (m && typeof m === 'object' && !Array.isArray(m)) for (const k in m) { const t = normTeam(m[k]); if (t) out[k] = t; } return out; }
  const teamOf = task => { const t = normTeam(I.assign[task]); return t ? { main: t.main.slice(), support: t.support.slice() } : { main: [], support: [] }; };
  const cfgOf = task => { const c = I.cfg[task] || {}; const m = parseInt(c.main, 10), s = parseInt(c.support, 10); return { main: isNaN(m) || m < 1 ? 1 : Math.min(m, 20), support: isNaN(s) || s < 0 ? 0 : Math.min(s, 20) }; };
  const sameTeam = (a, b) => { const na = normTeam(a), nb = normTeam(b); if (!na || !nb) return !na && !nb; const k = t => JSON.stringify([ [ ...t.main ].sort(), [ ...t.support ].sort() ]); return k(na) === k(nb); };
  const busyMap = except => { const out = new Map; for (const task in I.assign) { if (task === except) continue; const t = normTeam(I.assign[task]); if (!t) continue; [ ...t.main, ...t.support ].forEach((n => { if (!out.has(n)) out.set(n, task); })); } return out; };
  // คนที่มาทำงานวัน/กะนี้ (ไม่ลา) — จากหน้าจัดหน้าที่
  const available = () => (S().active || []).map((u => u.username)).filter(Boolean);
  const awayNames = () => { const s = S(); const out = new Set; (s.users || []).forEach((u => { if (s.leaves && s.leaves.has(String(u.id))) out.add(u.username); })); return out; };

  // ---- บันทึก / log
  async function upsert(rows) {
    if (typeof window.clearSettingCache === 'function') window.clearSettingCache();
    const { error } = await appDB.from('settings').upsert(rows);
    if (error) throw error;
    if (typeof window.debouncedBroadcast === 'function') window.debouncedBroadcast('duty-updates', 'force_reload', 300);
  }
  async function log(detail) {
    const k = keys();
    try { await appDB.from('system_logs').insert([ { action_type: 'หน้าที่พิเศษ', performed_by: me() && me().username || '', target_details: `${detail} (แผนก ${k.dept}, กะ ${k.shift}, วันที่ ${k.date})` } ]); } catch (e) {}
  }
  const toast = (title, icon) => Swal().fire({ toast: true, position: 'top-end', icon: icon || 'success', title: title, showConfirmButton: false, timer: 1600 });
  const denied = () => { if (admin()) return false; Swal().fire('ไม่มีสิทธิ์', 'เฉพาะผู้จัดเวรของแท็บนี้เท่านั้น', 'warning'); return true; };

  // ---- 🔒 ประจำ: ใส่คนที่ล็อกไว้ให้อัตโนมัติ (วันนี้/อนาคต, ข้ามคนที่ลา)
  function applyLocks() {
    I.assign = normMap(I.assign); I.lock = normMap(I.lock);
    let changed = false;
    const away = awayNames();
    for (const task in I.lock) {
      if (!I.list.includes(task)) continue;
      const team = teamOf(task);
      [ 'main', 'support' ].forEach((role => {
        const other = role === 'main' ? 'support' : 'main';
        I.lock[task][role].forEach((n => {
          if (away.has(n) || team[role].includes(n)) return;
          team[other] = team[other].filter((x => x !== n));
          team[role].push(n); changed = true;
        }));
      }));
      if (changed) { const t = normTeam(team); if (t) I.assign[task] = t; else delete I.assign[task]; }
    }
    return changed;
  }
  function pruneLocks(task) {
    const lk = normTeam(I.lock[task]);
    if (!lk) { if (I.lock[task]) { delete I.lock[task]; return true; } return false; }
    const team = teamOf(task);
    const next = normTeam({ main: lk.main.filter((n => team.main.includes(n))), support: lk.support.filter((n => team.support.includes(n))) });
    if (sameTeam(next, lk)) return false;
    if (next) I.lock[task] = next; else delete I.lock[task];
    return true;
  }

  // ---- โหลด
  // คีย์ที่หน้าหลักดึงให้ใน query เดียว (core.js fetchAll) → rsImpApply(rows)
  // คีย์ประวัติย้อนหลัง (ไว้เลี่ยงซ้ำ) ดึงมาพร้อม query หลักเลย → ตอนสุ่มไม่ต้องรอ DB
  const histKeys = () => { const k = keys(), n = Math.min(30, gapDays()), out = []; for (let i = 1; i <= n; i++) out.push(`duty_important_assign_${k.dept}_${addDays(k.date, -i)}_${k.shift}`); return out; };
  window.rsImpKeys = function() { const k = keys(); return k.dept && k.shift && k.date ? [ k.list, k.cfg, k.assign, k.lock, ...histKeys() ] : []; };
  window.rsImpCountAll = function() { let n = 0; Object.keys(I.assign || {}).forEach((t => { const x = normTeam(I.assign[t]) || { main: [], support: [] }; n += x.main.length + x.support.length; })); return n; };
  // ล้างหน้าที่พิเศษของวัน/กะนี้ทั้งหมด (รวมที่ล็อก) — ใช้จากปุ่ม "ล้าง" ของตาราง ไม่ถาม ไม่วาดซ้ำ
  // ล้างหน้าที่พิเศษ "ของวันนี้" — ใช้จากกล่องยืนยันของปุ่มล้าง
  // ลบเฉพาะคีย์รายวัน (assign) · ห้ามแตะ lock/list/cfg เพราะเป็นค่าตั้งของทั้งกะ
  // (duty_important_permanent_lock_<แผนก>_<กะ> ไม่มีวันที่ ลบทีเดียวหายทุกวัน)
  window.rsImpClearQuiet = async function() { const k = keys(); if (!k.dept || !k.shift || !k.date) return []; I.assign = {}; return [ k.assign ]; };
  window.rsImpApply = function(data) {
    const k = keys();
    I.key = k.assign; I.loaded = false;
    I.list = []; I.cfg = {}; I.assign = {}; I.lock = {};
    if (!k.dept || !k.shift || !k.date) return;
    const parse = key => { const r = (data || []).find((x => x.key === key)); try { return r && r.value ? JSON.parse(r.value) : null; } catch (e) { return null; } };
    const list = parse(k.list); I.list = Array.isArray(list) ? list.map((x => String(x))).filter(Boolean) : [];
    const cfg = parse(k.cfg); I.cfg = cfg && typeof cfg === 'object' && !Array.isArray(cfg) ? cfg : {};
    I.assign = normMap(parse(k.assign)); I.lock = normMap(parse(k.lock));
    I.histRows = (data || []).filter((r => r.key.startsWith(`duty_important_assign_${k.dept}_`) && r.key !== k.assign));
    I.histDays = Math.min(30, gapDays());
    I.loaded = true;
  };
  // หลังโหลดเสร็จ: ถ้ามีคนล็อกประจำที่ยังไม่อยู่ในวันนี้ → เติมแล้วบันทึก (เฉพาะวันนี้/อนาคต)
  window.rsImpAfterLoad = async function() {
    const k = keys();
    if (!I.loaded || k.date < todayStr() || !applyLocks()) return;
    try { await appDB.from('settings').upsert([ { key: k.assign, value: JSON.stringify(I.assign) } ]); } catch (e) {}
  };
  window.rsImpLoad = async function() {
    const k = keys();
    if (!k.dept || !k.shift || !k.date) { window.rsImpApply([]); return; }
    try {
      const { data, error } = await appDB.from('settings').select('key, value').in('key', window.rsImpKeys());
      if (error) throw error;
      window.rsImpApply(data || []);
      await window.rsImpAfterLoad();
    } catch (e) { console.warn('[roster] special load', e); }
  };

  // ---- ป้ายเล็กของคนหนึ่ง (ใช้ในการ์ดของฉัน / มุมมองรายชื่อ)
  function tagsOf(username) {
    const want = String(username || '').trim().toLowerCase();
    if (!want || !enabled()) return [];
    const out = [];
    const order = [ ...new Set([ ...I.list, ...Object.keys(I.assign) ]) ];
    order.forEach((task => {
      const t = normTeam(I.assign[task]); if (!t) return;
      const lk = I.lock[task] || { main: [], support: [] };
      t.main.forEach((n => { if (n.toLowerCase() === want) out.push({ task, role: 'main', locked: lk.main.includes(n) }); }));
      t.support.forEach((n => { if (n.toLowerCase() === want) out.push({ task, role: 'support', locked: lk.support.includes(n) }); }));
    }));
    return out;
  }
  // ---- สำหรับมุมมองตาราง (roster/matrix.js)
  window.rsImpTaskList = function() { return I.loaded ? I.list.slice() : []; };
  window.rsImpStateOf = function(task, username) { const t = teamOf(task); return t.main.includes(username) ? 'job' : t.support.includes(username) ? 'sup' : 'not'; };
  window.rsImpCountOf = function(task) { const t = teamOf(task); return { main: t.main.length, support: t.support.length }; };
  window.rsImpLockedOf = function(task, username) { const lk = normTeam(I.lock[task]); return !!(lk && (lk.main.includes(username) || lk.support.includes(username))); };
  // ตั้งสถานะของคนในงานพิเศษ แล้วบันทึกทันที (ใช้จากมุมมองตาราง)
  window.rsImpSetState = async function(task, username, state) {
    if (denied() || !I.loaded || !I.list.includes(task)) return false;
    const t = teamOf(task);
    t.main = t.main.filter((n => n !== username));
    t.support = t.support.filter((n => n !== username));
    if (state === 'job') t.main.push(username); else if (state === 'sup') t.support.push(username);
    const n = normTeam(t);
    if (n) I.assign[task] = n; else delete I.assign[task];
    const k = keys();
    try {
      await upsert([ { key: k.assign, value: JSON.stringify(I.assign) } ]);
      await log(`ตาราง: ${username} งาน [${task}] → ${state === 'job' ? 'หลัก' : state === 'sup' ? 'ซัพ' : 'ไม่ทำ'}`);
      return true;
    } catch (e) { console.warn('[roster] matrix special save', e); return false; }
  };
  window.rsImpTagsOf = function(username) {
    return tagsOf(username).map((x => `<span class="bd rsp-tag ${x.role}" title="${x.role === 'main' ? 'หลัก' : 'ซัพพอร์ต'}: ${esc(x.task)}${x.locked ? ' (ประจำ)' : ''}"><span class="material-icons">${x.role === 'main' ? 'star' : 'support_agent'}</span>${esc(x.task)}${x.locked ? '<i>🔒</i>' : ''}</span>`)).join('');
  };
  window.rsImpMyHtml = function(username) {
    const list = tagsOf(username);
    if (!list.length) return '';
    return `<div class="rsp-mine"><span class="lb"><span class="material-icons">star</span>หน้าที่พิเศษ</span>${list.map((x => `<span class="bd rsp-tag big ${x.role}"><em>${x.role === 'main' ? 'หลัก' : 'ซัพ'}</em>${esc(x.task)}${x.locked ? '<i title="หน้าที่ประจำ">🔒</i>' : ''}</span>`)).join('')}</div>`;
  };

  // ---- วาดกล่อง
  // วาดใหม่ทั้งหน้า (กล่อง + คอลัมน์หน้าที่พิเศษในตาราง) ทุกครั้งที่ข้อมูลเปลี่ยน — ไม่ให้ตารางค้างภาพเก่า
  const repaint = () => { if (typeof window.rosterRender === 'function') window.rosterRender(); else window.rsImpRender(); };
  window.rsImpRender = function() {
    const box = $('rosterSpecial');
    if (!box) return;
    const isAdmin = admin();
    const tasks = [ ...new Set([ ...I.list, ...Object.keys(I.assign) ]) ];
    if (!enabled() || (!isAdmin && !tasks.length)) { box.classList.add('hidden'); box.innerHTML = ''; return; }
    box.classList.remove('hidden');
    let full = 0, miss = 0;
    const cards = tasks.map((task => {
      const team = teamOf(task), cfg = cfgOf(task);
      const legacy = !I.list.includes(task);
      const lk = I.lock[task] || { main: [], support: [] };
      const mMain = Math.max(0, cfg.main - team.main.length), mSup = Math.max(0, cfg.support - team.support.length);
      const state = team.main.length === 0 ? 'bad' : (mMain || mSup) ? 'warn' : 'ok';
      if (state === 'ok') full++; else miss++;
      const canEdit = isAdmin && !legacy;
      const chip = (n, role) => {
        const locked = (lk[role] || []).includes(n);
        return `<span class="bd rsp-chip ${role}${locked ? ' lk' : ''}"><span class="material-icons">${role === 'main' ? 'person' : 'support_agent'}</span><b>${esc(n)}</b>${locked ? '<i>ประจำ</i>' : ''}${canEdit ? `<button type="button" class="ic" title="${locked ? 'ปลดล็อก (เลิกเป็นหน้าที่ประจำ)' : 'ล็อกเป็นหน้าที่ประจำ — ใส่ให้ทุกวัน'}" onclick="rsImpLock('${escJ(task)}','${role}','${escJ(n)}')"><span class="material-icons">${locked ? 'lock' : 'lock_open'}</span></button><button type="button" class="ic x" title="ปลดออกจากงานนี้" onclick="rsImpRemove('${escJ(task)}','${role}','${escJ(n)}')"><span class="material-icons">close</span></button>` : ''}</span>`;
      };
      const sec = (role, label, list, need, missN) => {
        if (need === 0 && !list.length) return '';
        const over = list.length > need;
        return `<div class="rsp-sec"><div class="hd"><span class="lb ${role}">${label}</span><span class="n ${missN ? 'miss' : over ? 'over' : ''}">${list.length}/${need}</span></div><div class="chips">${list.map((n => chip(n, role))).join('')}${missN > 0 ? (canEdit ? `<button type="button" class="rsp-add ${role}" onclick="rsImpAssign('${escJ(task)}','${role}')"><span class="material-icons">person_add</span>เลือกคน (ขาด ${missN})</button>` : `<span class="bd bd-no miss">ขาด ${missN}</span>`) : ''}</div></div>`;
      };
      const stPill = state === 'ok' ? 'ครบ' : state === 'warn' ? `ขาด ${mMain + mSup}` : 'ยังไม่มีหลัก';
      return `<div class="rsp-card ${state}">
        <div class="rsp-t">
          <div class="nm"><b title="${esc(task)}">${esc(task)}</b>${legacy ? '<small>งานนี้ถูกลบจากรายการแล้ว</small>' : `<small>ต้องการ หลัก ${cfg.main}${cfg.support ? ` · ซัพ ${cfg.support}` : ''}${(lk.main.length + lk.support.length) ? ` · 🔒 ประจำ ${lk.main.length + lk.support.length}` : ''}</small>`}</div>
          <span class="rsp-st">${stPill}</span>
          ${canEdit ? `<div class="act"><button type="button" class="ic" title="แก้ชื่อ / จำนวนคน" onclick="rsImpEdit('${escJ(task)}')"><span class="material-icons">edit</span></button><button type="button" class="ic x" title="ลบงานนี้" onclick="rsImpDelete('${escJ(task)}')"><span class="material-icons">delete</span></button></div>` : ''}
        </div>
        ${sec('main', 'หลัก', team.main, cfg.main, mMain)}
        ${sec('support', 'ซัพพอร์ต', team.support, cfg.support, mSup)}
      </div>`;
    })).join('');
    const sum = tasks.length ? `${tasks.length} งาน · <b class="ok">ครบ ${full}</b>${miss ? ` · <b class="miss">ยังขาด ${miss}</b>` : ''}` : 'ยังไม่มีงาน';
    const auto = tab().specialAuto !== false;
    const one = window.deptIsTrainer(S().dept);
    const R = rules();
    const ruleTxt = auto ? [ gapDays() > 0 ? `เว้นซ้ำ ${gapDays()} วัน` : 'ไม่เลี่ยงซ้ำ', R.multiMain ? 'หลักหลายงานได้' : '', R.keep ? '' : 'สุ่ม = ล้างแล้วสุ่มใหม่' ].filter(Boolean).join(' · ') : '';
    box.innerHTML = `
      <div class="rsp-head">
        <span class="rsp-ic"><span class="material-icons">star</span></span>
        <div><div class="ttl">หน้าที่ประจำ / พิเศษ</div><div class="sub">${sum}${ruleTxt && isAdmin ? ' · ' + ruleTxt : ''}${auto && isAdmin ? ` · สุ่มอัตโนมัติเมื่อกด${one ? 'จัดหน้าที่' : 'จัดหน้าที่หลัก'}` : ''}</div></div>
        <span class="sp"></span>
        ${isAdmin ? `${auto && !one ? `<button type="button" class="rs-btn sm" onclick="rsImpRandom()" title="${R.keep ? 'เติมคนให้ครบทุกงาน (ไม่ลบคนที่ใส่ไว้แล้ว)' : 'ล้างแล้วสุ่มใหม่ทั้งชุด (คน 🔒 ยังอยู่)'}"><span class="material-icons">casino</span>สุ่มลงงาน</button>` : ''}${Object.keys(I.assign).length ? `<button type="button" class="rs-btn sm" onclick="rsImpClearAll()" title="เอาคนออกจากทุกงาน (คน 🔒 ยังอยู่)"><span class="material-icons">backspace</span>ล้างทั้งหมด</button>` : ''}<button type="button" class="rs-btn sm primary" onclick="rsImpAdd()"><span class="material-icons">add</span>เพิ่มงาน</button>` : ''}
      </div>
      ${tasks.length ? `<div class="rsp-grid">${cards}</div>` : `<div class="rsp-empty">ยังไม่มีงานประจำของแผนกนี้ในกะนี้${isAdmin ? ' — กด "เพิ่มงาน" แล้วค่อย "สุ่มลงงาน" หรือเลือกคนเอง' : ''}</div>`}`;
  };

  // ---- ป๊อปอัพช่วย
  const countFields = (m, s) => `<div class="rsp-cnt"><label><span class="main">หลัก (คน)</span><input id="rsiMain" type="number" min="1" max="20" value="${m}"></label><label><span class="sup">ซัพพอร์ต (คน)</span><input id="rsiSup" type="number" min="0" max="20" value="${s}"></label></div><div class="rsp-note">ซัพพอร์ตใส่ 0 ได้ ถ้างานนี้ไม่ต้องมีคนช่วย</div>`;
  const readCounts = () => {
    const m = parseInt($('rsiMain').value, 10), s = parseInt($('rsiSup').value, 10);
    if (isNaN(m) || m < 1 || m > 20) { window.Swal.showValidationMessage('จำนวนหลักต้องเป็น 1–20 คน'); return null; }
    if (isNaN(s) || s < 0 || s > 20) { window.Swal.showValidationMessage('จำนวนซัพพอร์ตต้องเป็น 0–20 คน'); return null; }
    return { main: m, support: s };
  };
  const title = (t, sub) => `<div style="font-size:15px;font-weight:900">${t}</div>${sub ? `<div style="font-size:11.5px;font-weight:700;color:var(--k-mute);margin-top:2px">${sub}</div>` : ''}`;
  const shiftPick = cur => {
    const all = window.getShifts ? window.getShifts('roster') : [];
    const opts = all.map((d => [ d.id, d.label ]));
    if (all.length > 1) opts.push([ 'both', 'ทุกกะ' ]);
    const def = all.some((d => d.id === cur)) ? cur : all.length ? all[0].id : '';
    return `<div class="rsp-note" style="margin-top:12px">ใช้กับกะ</div><div class="rsp-shifts">${opts.map((([v, l]) => `<label><input type="radio" name="rsiShift" value="${esc(v)}" ${v === def ? 'checked' : ''}><span>${esc(l)}</span></label>`)).join('')}</div>`;
  };

  // ---- เพิ่มงาน
  window.rsImpAdd = async function() {
    if (denied()) return;
    const k = keys();
    const r = await Swal().fire({
      title: title('เพิ่มหน้าที่ประจำ / พิเศษ', `${esc(k.dept)} · ${esc(k.shift)}`),
      html: `<input id="rsiName" class="rsp-in" placeholder="ชื่องาน เช่น โพสเทเลแกรม, เช็คชื่อพนักงาน" maxlength="60">${shiftPick(k.shift)}${countFields(1, 0)}`,
      showCancelButton: true, confirmButtonText: 'เพิ่มงาน', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#b8901f', cancelButtonColor: '#475569',
      didOpen: () => { const el = $('rsiName'); if (el) el.focus(); },
      preConfirm: () => {
        const name = ($('rsiName').value || '').trim();
        if (!name) { window.Swal.showValidationMessage('กรุณาใส่ชื่องาน'); return false; }
        const pick = (document.querySelector('input[name=rsiShift]:checked') || {}).value;
        if (!pick) { window.Swal.showValidationMessage('กรุณาเลือกกะ'); return false; }
        const counts = readCounts(); if (!counts) return false;
        return { name, counts, shifts: pick === 'both' ? (window.getShiftIds ? window.getShiftIds('roster') : [ k.shift ]) : [ pick ] };
      }
    });
    if (!r.isConfirmed || !r.value) return;
    const f = r.value;
    const listKeys = f.shifts.map((sh => `duty_important_tasks_list_${k.dept}_${sh}`)), cfgKeys = f.shifts.map((sh => `duty_important_task_cfg_${k.dept}_${sh}`));
    try {
      const { data, error } = await appDB.from('settings').select('key, value').in('key', [ ...listKeys, ...cfgKeys ]);
      if (error) throw error;
      const valOf = key => { const x = (data || []).find((y => y.key === key)); try { return x && x.value ? JSON.parse(x.value) : null; } catch (e) { return null; } };
      const ups = [], added = [], skipped = [];
      f.shifts.forEach(((sh, i) => {
        let list = valOf(listKeys[i]), cfg = valOf(cfgKeys[i]);
        if (!Array.isArray(list)) list = [];
        if (!cfg || typeof cfg !== 'object') cfg = {};
        if (list.includes(f.name)) { skipped.push(sh); return; }
        list.push(f.name); cfg[f.name] = f.counts;
        ups.push({ key: listKeys[i], value: JSON.stringify(list) }, { key: cfgKeys[i], value: JSON.stringify(cfg) });
        added.push(sh);
        if (sh === k.shift) { I.list = list; I.cfg = cfg; }
      }));
      if (!added.length) return Swal().fire('มีอยู่แล้ว', `งาน "${esc(f.name)}" มีอยู่ใน ${skipped.join(' และ ')} แล้ว`, 'info');
      await upsert(ups);
      await log(`เพิ่มงาน "${f.name}" (หลัก ${f.counts.main} · ซัพ ${f.counts.support}) ใน ${added.join(', ')}`);
      repaint();
      toast(`เพิ่ม "${f.name}" แล้ว${skipped.length ? ` (${skipped.join(', ')} มีอยู่แล้ว)` : ''}`);
    } catch (e) { Swal().fire('บันทึกไม่สำเร็จ', e.message || String(e), 'error'); }
  };

  // ---- แก้ชื่อ / จำนวนคน
  window.rsImpEdit = async function(task) {
    if (denied()) return;
    if (!I.list.includes(task)) return Swal().fire('แก้ไขไม่ได้', 'งานนี้ถูกลบออกจากรายการแล้ว', 'info');
    const cur = cfgOf(task), k = keys();
    const r = await Swal().fire({
      title: title('แก้ไขงาน', `${esc(k.dept)} · ${esc(k.shift)}`),
      html: `<input id="rsiName" class="rsp-in" value="${esc(task)}" maxlength="60">${countFields(cur.main, cur.support)}`,
      showCancelButton: true, confirmButtonText: 'บันทึก', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#b8901f', cancelButtonColor: '#475569',
      didOpen: () => { const el = $('rsiName'); if (el) { el.focus(); el.select(); } },
      preConfirm: () => {
        const name = ($('rsiName').value || '').trim();
        if (!name) { window.Swal.showValidationMessage('กรุณาใส่ชื่องาน'); return false; }
        if (name !== task && I.list.includes(name)) { window.Swal.showValidationMessage('มีงานชื่อนี้อยู่แล้วในกะนี้'); return false; }
        const counts = readCounts(); if (!counts) return false;
        return { name, counts };
      }
    });
    if (!r.isConfirmed || !r.value) return;
    const f = r.value, renamed = f.name !== task, sameCnt = f.counts.main === cur.main && f.counts.support === cur.support;
    if (!renamed && sameCnt) return;
    try {
      const rows = [];
      let name = task, movedDays = 0;
      if (renamed) {
        I.list = I.list.map((t => t === task ? f.name : t));
        if (I.cfg[task]) { I.cfg[f.name] = I.cfg[task]; delete I.cfg[task]; }
        const ren = obj => { if (!obj || !Object.prototype.hasOwnProperty.call(obj, task)) return false; const out = {}; Object.keys(obj).forEach((x => { out[x === task ? f.name : x] = obj[x]; })); Object.keys(obj).forEach((x => delete obj[x])); Object.assign(obj, out); return true; };
        ren(I.assign); ren(I.lock);
        rows.push({ key: k.list, value: JSON.stringify(I.list) });
        // เปลี่ยนชื่อในประวัติของกะนี้ทุกวันด้วย
        const pre = `duty_important_assign_${k.dept}_`, suf = `_${k.shift}`;
        const { data: others } = await appDB.from('settings').select('key, value').like('key', `${pre}%${suf}`);
        (others || []).forEach((x => { if (!x || x.key === k.assign || !x.key.startsWith(pre) || !x.key.endsWith(suf)) return; let obj; try { obj = JSON.parse(x.value); } catch (e) { return; } if (obj && typeof obj === 'object' && !Array.isArray(obj) && ren(obj)) { rows.push({ key: x.key, value: JSON.stringify(obj) }); movedDays++; } }));
        name = f.name;
      }
      I.cfg[name] = f.counts;
      const team = teamOf(name), lk = normTeam(I.lock[name]) || { main: [], support: [] };
      const keep = (role, need) => { const list = team[role]; if (list.length <= need) return list.slice(); const locked = list.filter((n => lk[role].includes(n))).slice(0, need); const rest = list.filter((n => !lk[role].includes(n))).slice(0, Math.max(0, need - locked.length)); const s = new Set([ ...locked, ...rest ]); return list.filter((n => s.has(n))); };
      const km = keep('main', f.counts.main), ks = keep('support', f.counts.support);
      const cut = [ ...team.main.filter((n => !km.includes(n))), ...team.support.filter((n => !ks.includes(n))) ];
      if (cut.length) { const t = normTeam({ main: km, support: ks }); if (t) I.assign[name] = t; else delete I.assign[name]; pruneLocks(name); }
      const put = (key, val) => { const i = rows.findIndex((x => x.key === key)); if (i >= 0) rows[i].value = val; else rows.push({ key, value: val }); };
      put(k.cfg, JSON.stringify(I.cfg));
      if (cut.length || renamed) { put(k.assign, JSON.stringify(I.assign)); put(k.lock, JSON.stringify(I.lock)); }
      await upsert(rows);
      const parts = [];
      if (renamed) parts.push(`เปลี่ยนชื่อ "${task}" → "${name}"${movedDays ? ` (แก้ประวัติ ${movedDays} วัน)` : ''}`);
      if (!sameCnt) parts.push(`จำนวน หลัก ${f.counts.main} · ซัพ ${f.counts.support}`);
      if (cut.length) parts.push(`ปลด ${cut.join(', ')}`);
      await log(`แก้ไขงาน: ${parts.join(' · ')}`);
      repaint();
      toast('แก้ไขแล้ว' + (cut.length ? ` (ปลดออก: ${cut.join(', ')})` : ''));
    } catch (e) { Swal().fire('บันทึกไม่สำเร็จ', e.message || String(e), 'error'); window.rsImpLoad().then(window.rsImpRender); }
  };

  // ---- ลบงาน
  window.rsImpDelete = async function(task) {
    if (denied()) return;
    const k = keys();
    const r = await Swal().fire({ icon: 'warning', title: 'ลบงานนี้?', html: `"<b>${esc(task)}</b>" จะถูกลบออกจาก ${esc(k.dept)} · ${esc(k.shift)} (ถาวร)`, showCancelButton: true, confirmButtonText: 'ลบเลย', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#ef4444', cancelButtonColor: '#475569' });
    if (!r.isConfirmed) return;
    const had = teamOf(task);
    I.list = I.list.filter((t => t !== task)); delete I.assign[task]; delete I.lock[task]; delete I.cfg[task];
    try {
      await upsert([ { key: k.list, value: JSON.stringify(I.list) }, { key: k.assign, value: JSON.stringify(I.assign) }, { key: k.lock, value: JSON.stringify(I.lock) }, { key: k.cfg, value: JSON.stringify(I.cfg) } ]);
      await log(`ลบงาน "${task}"${had.main.length || had.support.length ? ` (ปลด ${[ ...had.main, ...had.support ].join(', ')})` : ''}`);
      repaint();
      toast(`ลบ "${task}" แล้ว`);
    } catch (e) { Swal().fire('บันทึกไม่สำเร็จ', e.message || String(e), 'error'); }
  };

  // ---- บันทึกทีมของงาน (มอบหมาย/ปลด)
  async function saveTeam(task, team, detail) {
    const k = keys();
    const t = normTeam(team);
    if (t) I.assign[task] = t; else delete I.assign[task];
    const rows = [ { key: k.assign, value: JSON.stringify(I.assign) } ];
    if (pruneLocks(task)) rows.push({ key: k.lock, value: JSON.stringify(I.lock) });
    await upsert(rows);
    if (detail) await log(detail);
    repaint();
  }

  // ---- เลือกคน
  window.rsImpAssign = async function(task, role) {
    if (denied()) return;
    role = role === 'support' ? 'support' : 'main';
    const roleLb = role === 'main' ? 'หลัก' : 'ซัพพอร์ต';
    const cfg = cfgOf(task), team = teamOf(task);
    const free = cfg[role] - team[role].length;
    if (free <= 0) return Swal().fire('ครบแล้ว', `${roleLb}ของงานนี้ครบ ${cfg[role]} คนแล้ว — อยากเพิ่มกด ✏️ แก้จำนวนคนก่อน`, 'info');
    const inTask = new Set([ ...team.main, ...team.support ]);
    const busy = busyMap(task);
    const staff = available().filter((n => !inTask.has(n))).sort(((a, b) => (busy.has(a) - busy.has(b)) || a.localeCompare(b, 'th')));
    if (!staff.length) return Swal().fire('ไม่มีรายชื่อ', 'ไม่มีพนักงานที่มาทำงานในกะนี้เหลือให้เลือก', 'info');
    const r = await Swal().fire({
      title: title(`เลือก${roleLb}ให้งาน`, esc(task)),
      html: `<div class="rsp-note" style="margin-bottom:8px">เลือกได้สูงสุด <b>${free}</b> คน · แสดงเฉพาะคนที่มาทำงานกะนี้</div><div class="rsp-picklist">${staff.map(((n, i) => `<label><input type="checkbox" class="rsi-pick" value="${i}"><b>${esc(n)}</b>${busy.has(n) ? `<span class="has">มีงาน: ${esc(busy.get(n))}</span>` : ''}</label>`)).join('')}</div>`,
      showCancelButton: true, confirmButtonText: 'มอบหมาย', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#16a34a', cancelButtonColor: '#475569',
      didOpen: () => {
        const boxes = [ ...document.querySelectorAll('.rsi-pick') ];
        const sync = () => { const n = boxes.filter((b => b.checked)).length; boxes.forEach((b => { if (!b.checked) b.disabled = n >= free; b.parentElement.classList.toggle('dis', b.disabled); })); };
        boxes.forEach((b => b.addEventListener('change', sync)));
      },
      preConfirm: () => { const sel = [ ...document.querySelectorAll('.rsi-pick:checked') ].map((b => staff[+b.value])); if (!sel.length) { window.Swal.showValidationMessage('เลือกอย่างน้อย 1 คน'); return false; } return sel.slice(0, free); }
    });
    if (!r.isConfirmed || !r.value || !r.value.length) return;
    team[role].push(...r.value);
    try { await saveTeam(task, team, `มอบหมาย "${task}" [${roleLb}] ให้ ${r.value.join(', ')}`); toast(`มอบหมายให้ ${r.value.join(', ')} แล้ว`); }
    catch (e) { Swal().fire('บันทึกไม่สำเร็จ', e.message || String(e), 'error'); }
  };

  window.rsImpRemove = async function(task, role, name) {
    if (denied()) return;
    const team = teamOf(task);
    team[role] = team[role].filter((n => n !== name));
    try { await saveTeam(task, team, `ปลด ${name} ออกจาก "${task}" [${role === 'main' ? 'หลัก' : 'ซัพพอร์ต'}]`); }
    catch (e) { Swal().fire('บันทึกไม่สำเร็จ', e.message || String(e), 'error'); }
  };

  // ---- ล้างทั้งหมด (ยกเว้น 🔒): เอาคนออกจากทุกงาน ไม่สุ่ม
  window.rsImpClearAll = async function() {
    if (denied()) return;
    const k = keys();
    const before = Object.keys(I.assign).length;
    if (!before) return;
    let removed = 0, kept = 0;
    const next = {};
    Object.keys(I.assign).forEach((task => {
      const cur = normTeam(I.assign[task]) || { main: [], support: [] };
      const lk = normTeam(I.lock[task]) || { main: [], support: [] };
      const main = cur.main.filter((n => lk.main.includes(n)));
      const support = cur.support.filter((n => lk.support.includes(n)));
      removed += (cur.main.length - main.length) + (cur.support.length - support.length);
      kept += main.length + support.length;
      const t = normTeam({ main: main, support: support });
      if (t) next[task] = t;
    }));
    if (!removed) { Swal().fire('ไม่มีอะไรให้ล้าง', 'ทุกคนที่อยู่ในงานตอนนี้ถูกล็อกไว้', 'info'); return; }
    const a = await Swal().fire({ icon: 'warning', title: 'ล้างหน้าที่พิเศษทั้งหมด?', html: `เอาคนออก <b>${removed}</b> คน จากทุกงานของ ${esc(k.dept)} ${esc(k.shift)} ${esc(k.date)}${kept ? `<br><span style="color:var(--k-mute)">คนล็อก 🔒 ${kept} คน ยังอยู่ที่เดิม</span>` : ''}`, showCancelButton: true, confirmButtonText: 'ล้างเลย', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#ef4444' });
    if (!a.isConfirmed) return;
    I.assign = next;
    try {
      await upsert([ { key: k.assign, value: JSON.stringify(I.assign) } ]);
      await log(`ล้างหน้าที่พิเศษทั้งหมด (เอาออก ${removed} คน${kept ? `, ล็อกคงอยู่ ${kept} คน` : ''})`);
    } catch (e) { Swal().fire('บันทึกไม่สำเร็จ', e.message || String(e), 'error'); }
    repaint();
  };

  // ---- 🔒 ล็อก / ปลดล็อก
  window.rsImpLock = async function(task, role, name) {
    if (denied()) return;
    role = role === 'support' ? 'support' : 'main';
    const k = keys();
    I.lock = normMap(I.lock);
    const lk = I.lock[task] ? { main: I.lock[task].main.slice(), support: I.lock[task].support.slice() } : { main: [], support: [] };
    const roleLb = role === 'main' ? 'หลัก' : 'ซัพพอร์ต';
    let msg;
    if (lk[role].includes(name)) { lk[role] = lk[role].filter((n => n !== name)); msg = `ปลดล็อก ${name} แล้ว`; }
    else { if (!teamOf(task)[role].includes(name)) return; lk[role].push(name); msg = `ล็อก ${name} เป็น${roleLb}ประจำแล้ว`; }
    const next = normTeam(lk);
    if (next) I.lock[task] = next; else delete I.lock[task];
    try {
      await upsert([ { key: k.lock, value: JSON.stringify(I.lock) } ]);
      await log(`${msg} — งาน "${task}" [${roleLb}]`);
      repaint();
      toast(msg);
    } catch (e) { Swal().fire('บันทึกไม่สำเร็จ', e.message || String(e), 'error'); }
  };

  // ---- ประวัติ N วันย้อนหลัง (ไว้เลี่ยงงานซ้ำ)
  async function history(days) {
    const k = keys(), out = {}, ks = [], ago = {};
    for (let i = 1; i <= days; i++) { const key = `duty_important_assign_${k.dept}_${addDays(k.date, -i)}_${k.shift}`; ks.push(key); ago[key] = i; }
    try {
      // ใช้แถวที่โหลดมาพร้อม query หลักแล้ว (rsImpApply ดึงย้อนหลังตาม gap) — ยิง DB เฉพาะตอนขอย้อนไกลกว่าที่โหลดไว้
      const data = (I.histRows && days <= I.histDays) ? I.histRows.filter((r => ago[r.key])) : (await appDB.from('settings').select('key, value').in('key', ks)).data;
      (data || []).forEach((r => { let obj; try { obj = JSON.parse(r.value); } catch (e) { return; } const map = normMap(obj || {}); Object.keys(map).forEach((t => { [ ...map[t].main, ...map[t].support ].forEach((n => { out[n] = out[n] || {}; if (!out[n][t] || ago[r.key] < out[n][t]) out[n][t] = ago[r.key]; })); })); }));
    } catch (e) {}
    return out;
  }

  // ---- สุ่มลงงาน (กฎเดิม): หลักได้งานเดียว · คนงานน้อยก่อน · เลี่ยงซ้ำใน N วัน (ลอง 60 รอบ) · ไม่มีหลัก → ซัพดูแลแทน · ไม่ลบคนที่ใส่แล้ว
  // opts.fresh = ล้างของเดิมก่อน (ยกเว้น 🔒) · opts.silent = ไม่ถาม/ไม่เด้ง (ใช้ตอนบันทึกจัดหน้าที่หลัก)
  window.rsImpRandom = async function(opts) {
    opts = opts || {};
    const silent = !!opts.silent;
    if (!silent && denied()) return null;
    if (!I.list.length) {
      if (silent) return null;
      const a = await Swal().fire({ icon: 'info', title: 'ยังไม่มีงานให้สุ่ม', text: 'เพิ่มงานของแผนก/กะนี้ก่อน', showCancelButton: true, confirmButtonText: '+ เพิ่มงาน', cancelButtonText: 'ปิด', confirmButtonColor: '#b8901f', cancelButtonColor: '#475569' });
      if (a.isConfirmed) await window.rsImpAdd();
      return null;
    }
    const k = keys();
    const R = rules();
    const avail = available();
    if (!avail.length) { if (!silent) Swal().fire('ไม่มีพนักงาน', 'ไม่มีคนมาทำงานในกะนี้', 'info'); return null; }
    const gap = gapDays();
    const hist = gap > 0 ? await history(gap) : {};
    const fresh = opts.fresh !== undefined ? !!opts.fresh : !R.keep;
    if (fresh) I.assign = {};
    else {
      // โหมดเติม: เอาคนที่วันนี้ไม่มา (ลา/หยุด/สลับกะ) ออกก่อน ช่องนั้นจะได้ถูกเติมใหม่
      const okSet = new Set(avail);
      Object.keys(I.assign).forEach((t => { const tm = normTeam(I.assign[t]); if (!tm) { delete I.assign[t]; return; } const n = normTeam({ main: tm.main.filter((x => okSet.has(x))), support: tm.support.filter((x => okSet.has(x))) }); if (n) I.assign[t] = n; else delete I.assign[t]; }));
    }
    applyLocks();
    const tasks = I.list.slice();
    const recent = (n, t) => { const a = hist[n] && hist[n][t]; return a ? gap + 1 - a : 0; };
    const runOnce = () => {
      const teams = {}; tasks.forEach((t => { const tm = teamOf(t); teams[t] = { main: tm.main.slice(), support: tm.support.slice() }; }));
      const load = new Map, mainOf = new Set;
      const bump = n => load.set(n, (load.get(n) || 0) + 1);
      for (const t in I.assign) { const tm = teams[t] || normTeam(I.assign[t]); if (!tm) continue; tm.main.forEach((n => { mainOf.add(n); bump(n); })); tm.support.forEach(bump); }
      const rank = new Map(avail.slice().sort((() => Math.random() - .5)).map(((n, i) => [ n, i ])));
      const inTask = (t, n) => teams[t].main.includes(n) || teams[t].support.includes(n);
      const repeats = []; let penalty = 0;
      const fill = (role, order, target, ok) => {
        let added = 0, progress = true;
        while (progress) {
          progress = false;
          for (const t of order) {
            if (teams[t][role].length >= target(t)) continue;
            const cands = avail.filter((x => !inTask(t, x) && ok(x)));
            if (!cands.length) continue;
            cands.sort(((a, b) => (load.get(a) || 0) - (load.get(b) || 0) || recent(a, t) - recent(b, t) || rank.get(a) - rank.get(b)));
            const n = cands[0]; teams[t][role].push(n); bump(n); if (role === 'main') mainOf.add(n);
            const rc = recent(n, t); if (rc) { repeats.push(`${n} → ${t}`); penalty += rc; }
            added++; progress = true;
          }
        }
        return added;
      };
      const order = tasks.slice().sort((() => Math.random() - .5));
      const mainAdded = fill('main', order, (t => cfgOf(t).main), (n => R.multiMain || !mainOf.has(n)));
      const coverAdded = 0;      // ไม่แอบใส่ซัพแทนหลัก — ซัพตามจำนวนที่ตั้งเท่านั้น
      const supAdded = fill('support', order, (t => cfgOf(t).support), (() => true));
      let shortMain = 0, shortSup = 0;
      tasks.forEach((t => { const c = cfgOf(t); shortMain += Math.max(0, c.main - teams[t].main.length); shortSup += Math.max(0, c.support - teams[t].support.length); }));
      const maxLoad = Math.max(0, ...load.values());
      return { teams, mainAdded, coverAdded, supAdded, shortMain, shortSup, noMain: tasks.filter((t => !teams[t].main.length)), repeats, score: [ shortMain, shortSup, maxLoad, penalty ] };
    };
    const better = (a, b) => { for (let i = 0; i < a.score.length; i++) if (a.score[i] !== b.score[i]) return a.score[i] < b.score[i]; return false; };
    let best = runOnce();
    for (let i = 0; i < 60 && gap > 0 && best.score[3] > 0; i++) { const r = runOnce(); if (better(r, best)) best = r; }
    const { teams, mainAdded, coverAdded, supAdded, shortMain, shortSup, noMain, repeats } = best;
    const total = mainAdded + coverAdded + supAdded;
    if (!silent && total === 0) {
      if (shortMain + shortSup > 0) {
        // ขาดแต่เติมไม่ได้ (โหมดเติมเฉพาะที่ขาด) → เสนอสุ่มใหม่ทั้งชุดได้เลย
        const a3 = await Swal().fire({ icon: 'info', title: 'คนไม่พอ', html: `ยังขาด หลัก ${shortMain} · ซัพ ${shortSup} ตำแหน่ง แต่ไม่มีคนเหลือให้เติม${!fresh ? '<br><span style="color:var(--k-mute);font-size:12px">แท็บนี้ตั้ง "กดสุ่มแล้วเติมเฉพาะที่ขาด" ไว้ คนเดิมเลยไม่ถูกสลับ</span>' : ''}`, showCancelButton: !fresh, confirmButtonText: fresh ? 'ปิด' : 'สุ่มใหม่ทั้งชุด (คน 🔒 ยังอยู่)', cancelButtonText: 'ปิด', confirmButtonColor: fresh ? '#475569' : '#6366f1' });
        if (!fresh && a3.isConfirmed) return window.rsImpRandom({ fresh: true });
        return null;
      }
      // ครบแล้วในโหมด "เติมเฉพาะที่ขาด" → เสนอสุ่มใหม่ทั้งชุดให้เลย ไม่ต้องไปกดล้างก่อน
      const a2 = await Swal().fire({ icon: 'info', title: 'ครบแล้ว', html: 'ทุกงานมีคนครบตามจำนวนที่ตั้งไว้<br><span style="color:var(--k-mute);font-size:12px">แท็บนี้ตั้ง "กดสุ่มแล้วเติมเฉพาะที่ขาด" ไว้ เลยไม่ล้างคนเดิม</span>', showCancelButton: true, confirmButtonText: 'สุ่มใหม่ทั้งชุด (คน 🔒 ยังอยู่)', cancelButtonText: 'ปิด', confirmButtonColor: '#6366f1' });
      if (a2.isConfirmed) return window.rsImpRandom({ fresh: true });
      return null;
    }
    tasks.forEach((t => { const n = normTeam(teams[t]); if (n) I.assign[t] = n; else delete I.assign[t]; }));
    repaint();   // โชว์ผลทันที — บันทึกลง DB + log ตามหลังเบื้องหลัง
    (async () => {
      try {
        await upsert([ { key: k.assign, value: JSON.stringify(I.assign) } ]);
        const lines = tasks.map((t => { const tm = normTeam(I.assign[t]); return tm ? `${t}: ${tm.main.join(', ') || '-'}${tm.support.length ? ' (ซัพ ' + tm.support.join(', ') + ')' : ''}` : `${t}: -`; }));
        await log(`${fresh ? 'สุ่มใหม่ทั้งชุด' : 'สุ่มลงงาน'}${silent ? ' (พร้อมจัดหน้าที่หลัก)' : ''}: เพิ่มหลัก ${mainAdded} · ซัพ ${supAdded + coverAdded}${repeats.length ? ' · ซ้ำงานเดิม: ' + repeats.join(', ') : ''} → ${lines.join(' | ')}`);
      } catch (e) { Swal().fire('บันทึกหน้าที่พิเศษไม่สำเร็จ', e.message || String(e), 'error'); }
    })();
    const res = { mainAdded, supAdded, coverAdded, shortMain, shortSup, noMain: noMain.length, repeats, gap, total };
    if (silent) return res;
    const sum = `เพิ่มหลัก ${mainAdded} · ซัพ ${supAdded + coverAdded} คน` + (repeats.length ? `<div class="rsp-note" style="margin-top:8px;text-align:left">คนไม่พอ ต้องให้ทำงานเดิมซ้ำ (ทำใน ${gap} วันล่าสุด):<br><b>${repeats.map(esc).join('<br>')}</b></div>` : '');
    if (shortMain > 0) Swal().fire({ icon: 'warning', title: 'สุ่มแล้ว — คนไม่พอเป็นหลัก', html: `${sum}<br>มี <b>${noMain.length}</b> งานยังไม่มีหลัก (เลือกคนเอง หรือเปิด "คนไม่พอ → หลักหลายงาน" ในตั้งค่า)${shortSup ? `<br>ยังขาดซัพพอร์ต <b>${shortSup}</b> ตำแหน่ง` : ''}` });
    else if (shortSup > 0) Swal().fire({ icon: 'warning', title: 'สุ่มแล้ว แต่คนไม่พอ', html: `${sum}<br>ยังขาดซัพพอร์ต <b>${shortSup}</b> ตำแหน่ง` });
    else if (repeats.length) Swal().fire({ icon: 'info', title: 'สุ่มสำเร็จ', html: sum });
    else toast(`สุ่มสำเร็จ: ${sum}`);
    return res;
  };
})();
