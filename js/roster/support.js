(function() {
  // =====================================================================
  //  ซัพพอร์ตข้ามเว็บ — ส่งคนจากเว็บหนึ่งไปช่วยอีกเว็บ ผลัดกันเป็นช่วงเวลา
  //  (ย้ายมาจากหน้าจัดหน้าที่เก่า) เปิด/ปิดได้ต่อแท็บที่ ตั้งค่า → ตัวเลือกการสุ่ม
  //  ข้อมูล: settings.duty_support_{dept}_{date}_{shift} = { "ต้นทาง→เป้าหมาย": {source, target, win:{start,end}, slots:[{id,name,start,end,breakMin}]} }
  //  log: system_logs action_type = 'จัดซัพพอร์ต'
  // =====================================================================
  const S = () => window.RS || {};
  const $ = id => document.getElementById(id);
  const esc = v => window.escapeHtml ? window.escapeHtml(v) : String(v == null ? '' : v);
  const escJ = v => String(v == null ? '' : v).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '&quot;');
  const Swal = () => window.Swal && window.Swal.mixin ? window.Swal.mixin({ customClass: { popup: 'rs-pop' } }) : window.Swal;
  const me = () => window.currentUser || null;
  const admin = () => typeof window.rosterIsAdmin === 'function' && window.rosterIsAdmin();
  const tab = () => { const s = S(); return (s.tabs || [])[s.tabIdx] || {}; };
  const enabled = () => !!tab().support;
  const key = () => { const s = S(); return s.dept && s.date && s.shift ? `duty_support_${s.dept}_${s.date}_${s.shift}` : ''; };
  const toM = v => { const m = /^(\d{1,2}):(\d{2})/.exec(String(v || '').trim()); return m ? +m[1] * 60 + +m[2] : null; };
  const fmt = m => `${String(Math.floor((m % 1440) / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const D = { key: '', data: {} };

  // เวลาเปิด–ปิดของกะ (นาที) — กะดึกข้ามคืน end > 1440
  function shiftCfg() {
    const sh = typeof window.getShiftById === 'function' ? window.getShiftById(S().shift) : null;
    if (!sh) return null;
    const o = toM(sh.open), c = toM(sh.close);
    if (o === null || c === null) return null;
    return { start: o, end: c <= o ? c + 1440 : c };
  }
  const parseT = (str, cfg) => { const m = toM(str); if (m === null) return null; return cfg.end > 1440 && m < cfg.start ? m + 1440 : m; };

  // เวลาพักของแต่ละคน (จาก S.breaks ที่หน้าหลักโหลดไว้) → [{s,e}] เป็นนาทีในสเกลของกะ
  function breakMap(cfg) {
    const out = {}, br = S().breaks || {};
    Object.keys(br).forEach((name => {
      out[name] = [];
      String(br[name] || '').split(',').map((t => t.trim())).filter(Boolean).forEach((slot => {
        const [a, b] = slot.split('-').map(toM);
        if (a === null || b === null) return;
        if (cfg.start >= 20 * 60 && a < 12 * 60) out[name].push({ s: a + 1440, e: b + 1440 }); else out[name].push({ s: a, e: b });
      }));
    }));
    return out;
  }

  // แบ่งช่วงเท่า ๆ กันให้สมาชิก แล้วจัดลำดับให้ชนเวลาพักน้อยที่สุด (สูตรเดิมหน้าเก่า)
  function split(members, win, bm) {
    const n = members.length;
    if (!n) return [];
    const slotMin = Math.floor((win.end - win.start) / n);
    const slots = Array.from({ length: n }, ((_, i) => ({ start: win.start + i * slotMin, end: win.start + (i + 1) * slotMin })));
    slots[n - 1].end = win.end;
    const overlap = (name, a, b) => (bm[name] || []).reduce(((t, x) => t + Math.max(0, Math.min(x.e, b) - Math.max(x.s, a))), 0);
    const cost = (mi, si) => overlap(members[mi].username, slots[si].start, slots[si].end);
    const pairs = [];
    members.forEach(((_, mi) => slots.forEach(((_, si) => pairs.push({ mi, si, c: cost(mi, si) })))));
    pairs.sort(((a, b) => a.c - b.c));
    const assign = new Array(n).fill(-1), usedM = new Set(), usedS = new Set();
    pairs.forEach((p => { if (usedM.has(p.mi) || usedS.has(p.si)) return; usedM.add(p.mi); usedS.add(p.si); assign[p.si] = p.mi; }));
    for (let pass = 0; pass < 5; pass++) {
      let changed = false;
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
        const mi = assign[i], mj = assign[j];
        if (mi < 0 || mj < 0) continue;
        if (cost(mi, j) + cost(mj, i) < cost(mi, i) + cost(mj, j)) { assign[i] = mj; assign[j] = mi; changed = true; }
      }
      if (!changed) break;
    }
    return assign.map(((mi, si) => ({ id: members[mi].id, name: members[mi].username, start: slots[si].start, end: slots[si].end, breakMin: cost(mi, si) })));
  }

  const entryKey = (a, b) => `${a}→${b}`;
  const norm = raw => { const out = {}; Object.entries(raw || {}).forEach((([k, v]) => { if (!v || !Array.isArray(v.slots)) return; const target = v.target || k, source = v.source || '?'; out[entryKey(source, target)] = Object.assign({}, v, { source, target }); })); return out; };

  // ---- โหลดจากแถว settings ที่หน้าหลักดึงมาให้ (fetchAll) ----
  window.rsSupKeys = function() { const k = key(); return k ? [ k ] : []; };
  window.rsSupApply = function(rows) {
    const k = key();
    D.key = k; D.data = {};
    if (!k) return;
    const r = (rows || []).find((x => x.key === k));
    try { D.data = norm(r && r.value ? JSON.parse(r.value) : {}); } catch (e) { D.data = {}; }
  };
  window.rsSupForUser = function(uid) {
    if (!enabled()) return [];
    const out = [];
    Object.values(D.data).forEach((info => { (info.slots || []).forEach((s => { if (String(s.id) === String(uid)) out.push({ source: info.source, target: info.target, start: s.start, end: s.end }); })); }));
    return out.sort(((a, b) => a.start - b.start));
  };
  window.rsSupForTarget = function(team) {
    if (!enabled()) return [];
    const out = [];
    Object.values(D.data).forEach((info => { if (info.target !== team) return; (info.slots || []).forEach((s => out.push({ source: info.source, name: s.name, id: s.id, start: s.start, end: s.end }))); }));
    return out.sort(((a, b) => a.start - b.start));
  };
  // ป้ายในตาราง: ท้ายชื่อคน (ต้นทาง) "→ MK8 09:00–12:00" · ในแถวเว็บเป้าหมาย "🤝 A 09:00–12:00"
  window.rsSupTagsOf = function(uid) {
    return window.rsSupForUser(uid).map((x => `<em class="xn sup" title="ไปช่วย ${esc(x.target)}">🤝 ${esc(x.target)} ${fmt(x.start)}–${fmt(x.end)}</em>`)).join('');
  };
  // กล่อง "งานของฉัน" ด้านบน: ไปช่วยเว็บไหนช่วงไหน + ใครมาช่วยเว็บฉัน
  window.rsSupMyHtml = function(uid, myTeam) {
    if (!enabled()) return '';
    const mine = window.rsSupForUser(uid);
    const toMe = myTeam ? window.rsSupForTarget(myTeam).filter((x => String(x.id) !== String(uid))) : [];
    if (!mine.length && !toMe.length) return '';
    const chip = (t, strong) => `<span class="rs-supchip"${strong ? ' style="font-weight:900"' : ''}>${t}</span>`;
    return `<div class="rs-supmine">${mine.length ? `<span class="lb"><span class="material-icons">handshake</span>ไปช่วย</span>${mine.map((x => chip(`${esc(x.target)} <b>${fmt(x.start)}–${fmt(x.end)}</b>`, true))).join('')}` : ''}${toMe.length ? `<span class="lb"${mine.length ? ' style="margin-left:10px"' : ''}><span class="material-icons">groups</span>มาช่วย ${esc(myTeam)}</span>${toMe.map((x => chip(`${esc(x.name)} <b>${fmt(x.start)}–${fmt(x.end)}</b>`, false))).join('')}` : ''}</div>`;
  };
  window.rsSupRowHtml = function(team) {
    const list = window.rsSupForTarget(team);
    if (!list.length) return '';
    return `<div class="rs-suprow">${list.map((x => `<span class="rs-supchip" title="มาจาก ${esc(x.source)}"><span class="material-icons">handshake</span>${esc(x.name)} <b>${fmt(x.start)}–${fmt(x.end)}</b></span>`)).join('')}</div>`;
  };

  // ---- แผงสรุป (เหนือตาราง) ----
  window.rsSupRender = function() {
    const el = $('rosterSupport');
    if (!el) return;
    if (!enabled() || !S().dept) { el.classList.add('hidden'); el.innerHTML = ''; return; }
    el.classList.remove('hidden');
    const isAdmin = admin();
    const entries = Object.values(D.data).sort(((a, b) => (a.target + a.source).localeCompare(b.target + b.source)));
    const cards = entries.map((info => {
      const ek = entryKey(info.source, info.target);
      return `<div class="rs-supcard">
        <div class="hd"><span class="material-icons">handshake</span><b>${esc(info.source)}</b><span class="material-icons arr">east</span><b>${esc(info.target)}</b><span class="win">${fmt(info.win ? info.win.start : info.slots[0].start)}–${fmt(info.win ? info.win.end : info.slots[info.slots.length - 1].end)}</span>${isAdmin ? `<button type="button" class="x" title="ลบคู่นี้" onclick="rsSupRemove('${escJ(ek)}')"><span class="material-icons">close</span></button>` : ''}</div>
        <div class="sl">${(info.slots || []).map((s => `<span class="rs-supchip"${s.breakMin ? ` title="ชนเวลาพัก ${s.breakMin} นาที"` : ''}>${esc(s.name)} <b>${fmt(s.start)}–${fmt(s.end)}</b>${s.breakMin ? '<i class="material-icons warn">schedule</i>' : ''}</span>`)).join('')}</div>
      </div>`;
    })).join('');
    el.innerHTML = `<div class="rs-suphead">
        <div class="t"><span class="material-icons">handshake</span><div><div class="ttl">ซัพพอร์ตข้ามเว็บ</div><div class="sub">${entries.length ? `${entries.length} คู่ · ส่งคนจากเว็บหนึ่งไปช่วยอีกเว็บ ผลัดกันตามช่วงเวลา` : 'ยังไม่มี — เลือกเว็บที่มีคน ส่งไปช่วยเว็บที่คนไม่พอ ระบบจะแบ่งเวลาให้ผลัดกัน'}</div></div></div>
        ${isAdmin ? `<button type="button" class="rs-btn sm primary" onclick="rsSupAdd()"><span class="material-icons">add</span>ส่งคนไปช่วย</button>` : ''}
      </div>
      ${cards ? `<div class="rs-supgrid">${cards}</div>` : ''}`;
  };

  async function persist(detail) {
    const k = key();
    if (typeof window.clearSettingCache === 'function') window.clearSettingCache();
    const { error } = await appDB.from('settings').upsert([ { key: k, value: JSON.stringify(D.data) } ]);
    if (error) throw error;
    try { await appDB.from('system_logs').insert([ { action_type: 'จัดซัพพอร์ต', performed_by: me() && me().username || '', target_details: `${detail} (แผนก ${S().dept}, กะ ${S().shift}, วัน ${S().date})` } ]); } catch (e) {}
    if (typeof window.debouncedBroadcast === 'function') window.debouncedBroadcast('duty-updates', 'force_reload', 300);
  }
  const repaint = () => { if (typeof window.rosterRender === 'function') window.rosterRender(); else window.rsSupRender(); };

  // ---- เพิ่ม: เลือกต้นทาง/เป้าหมาย/ช่วงเวลา → ดูตัวอย่าง → บันทึก ----
  window.rsSupAdd = async function() {
    if (!admin()) return;
    const s = S();
    const cfg = shiftCfg();
    if (!cfg) return Swal().fire('กะนี้ยังไม่ได้ตั้งเวลาเปิด–ปิด', 'ไปที่ ตั้งค่าระบบ → กะการทำงาน แล้วใส่เวลาเข้า–เลิกของกะนี้ก่อนครับ', 'warning');
    const roster = s.draft || s.saved;
    if (!roster) return Swal().fire('ยังไม่มีตารางเวร', 'จัดหน้าที่หลักก่อน แล้วค่อยส่งคนไปช่วย', 'info');
    const T = (s.teamsOf ? s.teamsOf() : null) || Object.keys(roster).filter((k => !k.startsWith('_')));
    const staffOf = t => (roster[t] || []).filter((u => u && u.id && !String(u.username || '').includes('ขาดคน')));
    const srcOpts = T.filter((t => staffOf(t).length)).map((t => `<option value="${esc(t)}">${esc(t)} (${staffOf(t).length} คน)</option>`)).join('');
    const tgtOpts = T.map((t => `<option value="${esc(t)}">${esc(t)} (${staffOf(t).length} คน)</option>`)).join('');
    if (!srcOpts) return Swal().fire('ไม่มีเว็บที่มีคน', '', 'info');
    const r = await Swal().fire({
      title: '<div style="font-size:15px;font-weight:900">🤝 ส่งคนไปช่วยเว็บอื่น</div>',
      html: `<div class="rs-supform">
          <label>จากเว็บ (คนทั้งเว็บจะผลัดกันไป)</label><select id="rsSupSrc" class="rs-ctl">${srcOpts}</select>
          <label>ไปช่วยเว็บ</label><select id="rsSupTgt" class="rs-ctl">${tgtOpts}</select>
          <div class="row"><div><label>ตั้งแต่</label><input id="rsSupS" class="rs-ctl" value="${fmt(cfg.start)}" placeholder="09:00"></div><div><label>ถึง</label><input id="rsSupE" class="rs-ctl" value="${fmt(cfg.end)}" placeholder="18:00"></div></div>
          <div class="hint">กะ ${esc(s.shift)} อยู่ในช่วง ${fmt(cfg.start)}–${fmt(cfg.end)} · ระบบแบ่งช่วงเท่า ๆ กันให้ทุกคนในเว็บต้นทาง และเลี่ยงเวลาพักของแต่ละคน</div>
        </div>`,
      showCancelButton: true, confirmButtonText: 'ดูตัวอย่าง', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#0284c7',
      didOpen: (el) => { const a = el.querySelector('#rsSupSrc'), b = el.querySelector('#rsSupTgt'); if (a && b && b.options.length > 1) { for (let i = 0; i < b.options.length; i++) if (b.options[i].value !== a.value) { b.selectedIndex = i; break; } } },
      preConfirm: () => {
        const g = id => (document.getElementById(id) || {}).value || '';
        const source = g('rsSupSrc'), target = g('rsSupTgt');
        if (!source || !target) { Swal().showValidationMessage('เลือกเว็บต้นทางและเว็บเป้าหมาย'); return false; }
        if (source === target) { Swal().showValidationMessage('ต้นทางกับเป้าหมายต้องคนละเว็บ'); return false; }
        const ws = parseT(g('rsSupS'), cfg), we = parseT(g('rsSupE'), cfg);
        if (ws === null || we === null) { Swal().showValidationMessage('รูปแบบเวลาไม่ถูกต้อง (เช่น 09:00)'); return false; }
        if (ws >= we) { Swal().showValidationMessage('เวลาเริ่มต้องมาก่อนเวลาสิ้นสุด'); return false; }
        if (ws < cfg.start || we > cfg.end) { Swal().showValidationMessage(`ช่วงเวลาต้องอยู่ในกะนี้ (${fmt(cfg.start)}–${fmt(cfg.end)})`); return false; }
        const n = staffOf(source).length;
        if (we - ws < n * 15) { Swal().showValidationMessage(`ช่วงนี้ยาว ${we - ws} นาที แบ่งให้ ${n} คนแล้วได้คนละไม่ถึง 15 นาที`); return false; }
        return { source, target, ws, we };
      }
    });
    if (!r || !r.isConfirmed || !r.value) return;
    const { source, target, ws, we } = r.value;
    const members = staffOf(source);
    const slots = split(members, { start: ws, end: we }, breakMap(cfg));
    const per = Math.floor((we - ws) / members.length);
    // ชนกับคู่อื่นที่คนเดียวกันช่วยอยู่แล้ว
    const clashes = [];
    slots.forEach((sl => { window.rsSupForUser(sl.id).forEach((prev => { if (prev.target === target && prev.source === source) return; if (sl.start < prev.end && prev.start < sl.end) clashes.push(`${esc(sl.name)} ช่วย ${esc(prev.target)} อยู่แล้ว ${fmt(prev.start)}–${fmt(prev.end)}`); })); }));
    const ek = entryKey(source, target), replacing = !!D.data[ek];
    const c = await Swal().fire({
      title: `<div style="font-size:15px;font-weight:900">🤝 ${esc(source)} → ช่วย ${esc(target)}</div>`,
      html: `<div style="font-size:12px;color:var(--k-mute);margin-bottom:8px">ช่วง <b style="color:var(--k-tx)">${fmt(ws)}–${fmt(we)}</b> · ${members.length} คน คนละ ~${per} นาที</div>
        <div class="rs-supprev">${slots.map((sl => `<div><b>${esc(sl.name)}</b><span>${fmt(sl.start)}–${fmt(sl.end)}</span>${sl.breakMin ? `<i>ชนพัก ${sl.breakMin} นาที</i>` : ''}</div>`)).join('')}</div>
        ${clashes.length ? `<div class="rs-supwarn">⚠️ ${clashes.join('<br>')}</div>` : ''}
        ${replacing ? '<div class="rs-supwarn">คู่นี้มีอยู่แล้ว — จะแทนที่ของเดิม</div>' : ''}`,
      showCancelButton: true, confirmButtonText: 'บันทึก', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#0284c7'
    });
    if (!c.isConfirmed) return;
    D.data[ek] = { source, target, win: { start: ws, end: we }, slots };
    repaint();
    try {
      await persist(`${source} → ช่วย ${target} ${fmt(ws)}–${fmt(we)} (${members.length} คน คนละ ${per} นาที): ${slots.map((sl => `${sl.name} ${fmt(sl.start)}–${fmt(sl.end)}`)).join(', ')}`);
    } catch (e) { Swal().fire('บันทึกไม่สำเร็จ', e.message || String(e), 'error'); }
  };

  window.rsSupRemove = async function(ek) {
    if (!admin()) return;
    const info = D.data[ek];
    if (!info) return;
    const a = await Swal().fire({ icon: 'warning', title: `ลบ ${info.source} → ${info.target}?`, text: 'คู่อื่นไม่ถูกแตะ', showCancelButton: true, confirmButtonText: 'ลบ', cancelButtonText: 'ไม่', confirmButtonColor: '#ef4444' });
    if (!a.isConfirmed) return;
    delete D.data[ek];
    repaint();
    try { await persist(`ลบซัพพอร์ต ${info.source} → ${info.target}`); } catch (e) { Swal().fire('บันทึกไม่สำเร็จ', e.message || String(e), 'error'); }
  };
})();
