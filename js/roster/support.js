(function() {
  // =====================================================================
  //  ซัพพอร์ตข้ามเว็บ — ส่งคนจากเว็บหนึ่งไปช่วยอีกเว็บ ผลัดกันเป็นช่วงเวลา
  //  เปิด/ปิด + กฎ ตั้งต่อแท็บที่ ตั้งค่า → ซัพพอร์ตข้ามเว็บ
  //    avoidBreak  จับคนลงช่วงให้ชนเวลาพักน้อยสุด (ปิด = เรียงตามลำดับชื่อ)
  //    noOverlap   คนเดียวช่วย 2 เว็บช่วงเดียวกัน = บันทึกไม่ได้ (ปิด = แค่เตือน)
  //    wholeWeb    ส่งทั้งเว็บเสมอ (ปิด = เลือกจำนวน/รายชื่อในกล่องได้)
  //  ข้อมูล: settings.duty_support_{dept}_{date}_{shift}
  //    = { "ต้นทาง→เป้าหมาย": {source, target, win:{start,end}, slots:[{id,name,start,end,breakMin}], pick:[ชื่อ]|null} }
  //  กฎใช้งาน: ส่งได้เฉพาะตอนตารางเวร "บันทึกแล้ว" (ไม่มีร่างค้าง) · บันทึกเวรใหม่ → จัดช่วงใหม่ให้ทุกคู่อัตโนมัติ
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
  const rules = () => { const r = tab().supportRules || {}; return { avoidBreak: r.avoidBreak !== false, noOverlap: r.noOverlap !== false, wholeWeb: r.wholeWeb !== false }; };
  const key = () => { const s = S(); return s.dept && s.date && s.shift ? `duty_support_${s.dept}_${s.date}_${s.shift}` : ''; };
  const toM = v => { const m = /^(\d{1,2}):(\d{2})/.exec(String(v || '').trim()); return m ? +m[1] * 60 + +m[2] : null; };
  const fmt = m => `${String(Math.floor((m % 1440) / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const ICON = '<span class="material-icons rs-supico">handshake</span>';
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

  // เวลาพักของแต่ละคน (จาก S.breaks ที่หน้าหลักโหลดไว้)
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
  const overlapMin = (bm, name, a, b) => (bm[name] || []).reduce(((t, x) => t + Math.max(0, Math.min(x.e, b) - Math.max(x.s, a))), 0);

  // แบ่งช่วงเท่า ๆ กัน แล้วจัดลำดับให้ชนเวลาพักน้อยที่สุด (ถ้า avoidBreak ปิด = เรียงตามลำดับ)
  function split(members, win, bm, avoid) {
    const n = members.length;
    if (!n) return [];
    const slotMin = Math.floor((win.end - win.start) / n);
    const slots = Array.from({ length: n }, ((_, i) => ({ start: win.start + i * slotMin, end: win.start + (i + 1) * slotMin })));
    slots[n - 1].end = win.end;
    const cost = (mi, si) => overlapMin(bm, members[mi].username, slots[si].start, slots[si].end);
    let assign;
    if (!avoid) assign = members.map(((_, i) => i));
    else {
      const pairs = [];
      members.forEach(((_, mi) => slots.forEach(((_, si) => pairs.push({ mi, si, c: cost(mi, si) })))));
      pairs.sort(((a, b) => a.c - b.c || a.si - b.si));
      assign = new Array(n).fill(-1); const usedM = new Set(), usedS = new Set();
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
    }
    return assign.map(((mi, si) => ({ id: members[mi].id, name: members[mi].username, start: slots[si].start, end: slots[si].end, breakMin: cost(mi, si) })));
  }

  const entryKey = (a, b) => `${a}→${b}`;
  const norm = raw => { const out = {}; Object.entries(raw || {}).forEach((([k, v]) => { if (!v || !Array.isArray(v.slots)) return; const target = v.target || k, source = v.source || '?'; out[entryKey(source, target)] = Object.assign({}, v, { source, target }); })); return out; };
  const winOf = info => info.win || { start: info.slots[0].start, end: info.slots[info.slots.length - 1].end };
  const staffOf = (roster, t) => (roster && roster[t] || []).filter((u => u && u.id && !String(u.username || '').includes('ขาดคน')));
  const hasDraft = () => !!S().draft;

  // ---- โหลดจากแถว settings ที่หน้าหลักดึงมาให้ (fetchAll) ----
  window.rsSupKeys = function() { const k = key(); return k ? [ k ] : []; };
  window.rsSupCountAll = function() { try { return Object.keys(D.data || {}).length; } catch (e) { return 0; } };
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
  // ป้ายท้ายชื่อ (มุมมองตามเว็บ) / ชิปในคอลัมน์ซัพพอร์ต (มุมมองรายชื่อ)
  window.rsSupTagsOf = function(uid) {
    return window.rsSupForUser(uid).map((x => `<em class="xn sup" title="ไปช่วย ${esc(x.target)}">${ICON}${esc(x.target)} ${fmt(x.start)}–${fmt(x.end)}</em>`)).join('');
  };
  window.rsSupCellOf = function(uid) {
    const list = window.rsSupForUser(uid);
    if (!list.length) return '<span class="dim">—</span>';
    return list.map((x => `<span class="rs-supchip" title="ไปช่วย ${esc(x.target)}">${ICON}${esc(x.target)} <b>${fmt(x.start)}–${fmt(x.end)}</b></span>`)).join(' ');
  };
  window.rsSupRowHtml = function(team, keep) {
    let list = window.rsSupForTarget(team);
    if (typeof keep === 'function') list = list.filter(keep);
    if (!list.length) return '';
    return `<div class="rs-suprow">${list.map((x => `<span class="rs-supchip" title="มาจาก ${esc(x.source)}">${ICON}${esc(x.name)} <b>${fmt(x.start)}–${fmt(x.end)}</b></span>`)).join('')}</div>`;
  };
  // กล่อง "งานของฉัน" ด้านบน
  window.rsSupMyHtml = function(uid, myTeam) {
    if (!enabled()) return '';
    const mine = window.rsSupForUser(uid);
    const toMe = myTeam ? window.rsSupForTarget(myTeam).filter((x => String(x.id) !== String(uid))) : [];
    if (!mine.length && !toMe.length) return '';
    return `<span class="rs-supmine">${mine.length ? `<span class="lb">${ICON}ไปช่วย</span>${mine.map((x => `<span class="rs-supchip">${esc(x.target)} <b>${fmt(x.start)}–${fmt(x.end)}</b></span>`)).join('')}` : ''}${toMe.length ? `<span class="lb">${ICON}มาช่วย ${esc(myTeam)}</span>${toMe.map((x => `<span class="rs-supchip">${esc(x.name)} <b>${fmt(x.start)}–${fmt(x.end)}</b></span>`)).join('')}` : ''}</span>`;
  };

  // ---- แผงสรุป (เหนือตาราง) ----
  window.rsSupRender = function() {
    const el = $('rosterSupport');
    if (!el) return;
    if (!enabled() || !S().dept) { el.classList.add('hidden'); el.innerHTML = ''; return; }
    el.classList.remove('hidden');
    const isAdmin = admin(), locked = hasDraft();
    const entries = Object.values(D.data).sort(((a, b) => (a.target + a.source).localeCompare(b.target + b.source)));
    const rows = entries.map((info => {
      const ek = entryKey(info.source, info.target), w = winOf(info);
      return `<div class="rs-suprowp">
        <div class="pair"><b>${esc(info.source)}</b><span class="material-icons arr">east</span><b>${esc(info.target)}</b><span class="win">${fmt(w.start)}–${fmt(w.end)}</span><span class="n">${(info.slots || []).length} คน</span>${isAdmin ? `<button type="button" class="x" title="ลบคู่นี้" onclick="rsSupRemove('${escJ(ek)}')"><span class="material-icons">close</span></button>` : ''}</div>
        <div class="sl">${(info.slots || []).map((s => `<span class="rs-supchip sm"${s.breakMin ? ` title="ชนเวลาพัก ${s.breakMin} นาที"` : ''}>${esc(s.name)}<b>${fmt(s.start)}–${fmt(s.end)}</b>${s.breakMin ? '<i class="material-icons warn">schedule</i>' : ''}</span>`)).join('')}</div>
      </div>`;
    })).join('');
    el.innerHTML = `<div class="rsp-head">
        <span class="rsp-ic sup">${ICON}</span>
        <div><div class="ttl">ซัพพอร์ตข้ามเว็บ</div><div class="sub">${entries.length ? `${entries.length} คู่ · ผลัดกันตามช่วงเวลา` : 'ยังไม่มี — ส่งคนจากเว็บที่มีคนไปช่วยเว็บที่ขาด ระบบแบ่งเวลาให้ผลัดกัน'}</div></div>
        <span class="sp"></span>
        ${isAdmin ? (locked ? `<button type="button" class="rs-btn sm" disabled title="บันทึกตารางเวรก่อน แล้วค่อยส่งคนไปช่วย"><span class="material-icons">lock</span>บันทึกตารางเวรก่อน</button>` : `<button type="button" class="rs-btn sm primary" onclick="rsSupAdd()"><span class="material-icons">add</span>ส่งคนไปช่วย</button>`) : ''}
      </div>
      ${rows ? `<div class="rs-suplist">${rows}</div>` : ''}`;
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
  const headChip = (source, target) => `<div class="rs-supttl">${ICON}<b>${esc(source)}</b><span class="material-icons arr">east</span><b>${esc(target)}</b></div>`;

  // ชนกับคู่อื่นที่คนเดียวกันช่วยอยู่แล้ว → [{name, target, start, end}]
  function clashesOf(slots, source, target) {
    const out = [];
    slots.forEach((sl => { window.rsSupForUser(sl.id).forEach((prev => { if (prev.target === target && prev.source === source) return; if (sl.start < prev.end && prev.start < sl.end) out.push({ name: sl.name, target: prev.target, start: Math.max(sl.start, prev.start), end: Math.min(sl.end, prev.end) }); })); }));
    return out;
  }
  const clashHtml = cl => {
    if (!cl.length) return '';
    const by = {}; cl.forEach((c => { (by[c.target] = by[c.target] || []).push(c); }));
    return `<div class="rs-supwarn"><b>ช่วยซ้อนเวลา</b> ${Object.keys(by).map((t => `ซ้อนกับคู่ที่ช่วย <b>${esc(t)}</b> ${by[t].length} คน (${by[t].slice(0, 4).map((c => esc(c.name))).join(', ')}${by[t].length > 4 ? ' …' : ''})`)).join(' · ')}</div>`;
  };
  // ตารางตัวอย่าง: แถวเรียบ มีแถบเวลา ไม่เลื่อน (คนเยอะ = 2 คอลัมน์)
  const previewHtml = (slots, win) => {
    const span = Math.max(1, win.end - win.start);
    const row = sl => `<div class="r"><b>${esc(sl.name)}</b><span class="bar"><i style="left:${(sl.start - win.start) / span * 100}%;width:${(sl.end - sl.start) / span * 100}%"></i></span><span class="tm">${fmt(sl.start)}–${fmt(sl.end)}</span>${sl.breakMin ? `<em title="ชนเวลาพัก">พัก ${sl.breakMin} น.</em>` : ''}</div>`;
    return `<div class="rs-supprev${slots.length > 6 ? ' two' : ''}">${slots.map(row).join('')}</div>`;
  };

  // ---- เพิ่ม: ต้นทาง / เป้าหมาย / ช่วงเวลา [/ จำนวน + รายชื่อ] → ตัวอย่าง → บันทึก ----
  window.rsSupAdd = async function() {
    if (!admin()) return;
    const s = S();
    if (hasDraft()) return Swal().fire({ icon: 'info', title: 'บันทึกตารางเวรก่อน', text: 'ตารางเวรยังเป็นร่างอยู่ — กด "บันทึก" ให้เรียบร้อยก่อน แล้วค่อยส่งคนไปช่วย (กันกรณียกเลิกร่างแล้วรายชื่อไม่ตรง)' });
    const cfg = shiftCfg();
    if (!cfg) return Swal().fire('กะนี้ยังไม่ได้ตั้งเวลาเปิด–ปิด', 'ไปที่ ตั้งค่าระบบ → กะการทำงาน แล้วใส่เวลาเข้า–เลิกของกะนี้ก่อนครับ', 'warning');
    const roster = s.saved;
    if (!roster) return Swal().fire('ยังไม่มีตารางเวร', 'จัดหน้าที่หลักแล้วบันทึกก่อน แล้วค่อยส่งคนไปช่วย', 'info');
    const R = rules();
    const T = Object.keys(roster).filter((k => !k.startsWith('_')));
    const srcOpts = T.filter((t => staffOf(roster, t).length)).map((t => `<option value="${esc(t)}">${esc(t)} (${staffOf(roster, t).length} คน)</option>`)).join('');
    const tgtOpts = T.map((t => `<option value="${esc(t)}">${esc(t)} (${staffOf(roster, t).length} คน)</option>`)).join('');
    if (!srcOpts) return Swal().fire('ไม่มีเว็บที่มีคน', '', 'info');
    const bm = breakMap(cfg);
    const cardsHtml = (list, sel, excl) => list.map((t => { const n = staffOf(roster, t).length; const off = t === excl; return `<button type="button" class="wc${t === sel ? ' on' : ''}${off ? ' off' : ''}" data-v="${esc(t)}" ${off ? 'disabled' : ''}><b>${esc(t)}</b><small>${n} คน</small></button>`; })).join('');
    const srcList = T.filter((t => staffOf(roster, t).length));
    let src0 = srcList[0] || '', tgt0 = T.find((t => t !== src0)) || '';
    const r = await Swal().fire({
      title: `<div class="rs-supttl">${ICON}ส่งคนไปช่วยเว็บอื่น</div>`,
      html: `<div class="rs-supform v3">
          <input type="hidden" id="rsSupSrc" value="${esc(src0)}"><input type="hidden" id="rsSupTgt" value="${esc(tgt0)}">
          <div class="sec"><label>จากเว็บ <small>${R.wholeWeb ? 'คนทั้งเว็บผลัดกันไป' : 'เลือกคนได้ด้านล่าง'}</small></label><div class="rs-webpick" id="rsSupSrcPick">${cardsHtml(srcList, src0, '')}</div></div>
          <div class="sec"><label>ไปช่วยเว็บ</label><div class="rs-webpick" id="rsSupTgtPick">${cardsHtml(T, tgt0, src0)}</div></div>
          <div class="row3"><div><label>ตั้งแต่</label><input id="rsSupS" class="rs-ctl" value="${fmt(cfg.start)}" placeholder="09:00"></div><div><label>ถึง</label><input id="rsSupE" class="rs-ctl" value="${fmt(cfg.end)}" placeholder="18:00"></div>${R.wholeWeb ? '<div></div>' : `<div><label>ส่งกี่คน</label><input id="rsSupN" class="rs-ctl" type="number" min="1" value="${staffOf(roster, src0).length}"></div>`}</div>
          ${R.wholeWeb ? '' : `<div class="sec"><label>รายชื่อที่ไป <small>ระบบติ๊กคนที่พักชนช่วงนี้น้อยสุดให้ก่อน แก้เองได้</small></label><div class="rs-suppick" id="rsSupPick"></div></div>`}
          <div class="hint">กะ${esc(window.shiftShort ? window.shiftShort(s.shift) : s.shift)} ${fmt(cfg.start)}–${fmt(cfg.end)} · แบ่งช่วงเท่ากันทุกคน${R.avoidBreak ? ' · เลี่ยงเวลาพัก' : ''}${R.noOverlap ? ' · ห้ามช่วยซ้อน' : ''}</div>
        </div>`,
      width: 560,
      showCancelButton: true, confirmButtonText: 'ดูตัวอย่าง', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#0284c7',
      didOpen: (el) => {
        const hs = el.querySelector('#rsSupSrc'), ht = el.querySelector('#rsSupTgt');
        const win = () => { const ws = parseT(el.querySelector('#rsSupS').value, cfg), we = parseT(el.querySelector('#rsSupE').value, cfg); return { ws: ws === null ? cfg.start : ws, we: we === null ? cfg.end : we }; };
        const drawPick = (n) => {
          const box = el.querySelector('#rsSupPick'); if (!box) return;
          const mem = staffOf(roster, hs.value), w = win();
          const ranked = mem.map((u => ({ u, c: overlapMin(bm, u.username, w.ws, w.we) }))).sort(((a, b) => a.c - b.c));
          const cnt = Math.max(1, Math.min(mem.length, n === undefined ? mem.length : n));
          const chosen = new Set(ranked.slice(0, cnt).map((x => String(x.u.id))));
          box.innerHTML = mem.map((u => `<label><input type="checkbox" value="${esc(String(u.id))}" ${chosen.has(String(u.id)) ? 'checked' : ''}><span>${esc(u.username)}</span>${overlapMin(bm, u.username, w.ws, w.we) ? `<i>พัก ${overlapMin(bm, u.username, w.ws, w.we)} น.</i>` : ''}</label>`)).join('');
          const ni = el.querySelector('#rsSupN'); if (ni) { ni.max = mem.length; ni.value = cnt; }
        };
        const redrawTgt = () => { el.querySelector('#rsSupTgtPick').innerHTML = cardsHtml(T, ht.value === hs.value ? '' : ht.value, hs.value); if (ht.value === hs.value) ht.value = ''; };
        el.querySelector('#rsSupSrcPick').addEventListener('click', (ev => { const b = ev.target.closest('.wc'); if (!b || b.disabled) return; hs.value = b.dataset.v; el.querySelectorAll('#rsSupSrcPick .wc').forEach((x => x.classList.toggle('on', x === b))); redrawTgt(); drawPick(); }));
        el.querySelector('#rsSupTgtPick').addEventListener('click', (ev => { const b = ev.target.closest('.wc'); if (!b || b.disabled) return; ht.value = b.dataset.v; el.querySelectorAll('#rsSupTgtPick .wc').forEach((x => x.classList.toggle('on', x === b))); }));
        el.querySelector('#rsSupS').addEventListener('change', (() => drawPick(+(el.querySelector('#rsSupN') || {}).value || undefined)));
        el.querySelector('#rsSupE').addEventListener('change', (() => drawPick(+(el.querySelector('#rsSupN') || {}).value || undefined)));
        const ni = el.querySelector('#rsSupN'); if (ni) ni.addEventListener('input', (() => drawPick(parseInt(ni.value) || 1)));
        const pb = el.querySelector('#rsSupPick'); if (pb) pb.addEventListener('change', (() => { const n = pb.querySelectorAll('input:checked').length; if (ni) ni.value = n; }));
        drawPick();
      },
      preConfirm: () => {
        const g = id => (document.getElementById(id) || {}).value || '';
        const source = g('rsSupSrc'), target = g('rsSupTgt');
        if (!source || !target) { Swal().showValidationMessage('เลือกเว็บต้นทางและเว็บเป้าหมาย'); return false; }
        if (source === target) { Swal().showValidationMessage('ต้นทางกับเป้าหมายต้องคนละเว็บ'); return false; }
        const ws = parseT(g('rsSupS'), cfg), we = parseT(g('rsSupE'), cfg);
        if (ws === null || we === null) { Swal().showValidationMessage('รูปแบบเวลาไม่ถูกต้อง (เช่น 09:00)'); return false; }
        if (ws >= we) { Swal().showValidationMessage('เวลาเริ่มต้องมาก่อนเวลาสิ้นสุด'); return false; }
        if (ws < cfg.start || we > cfg.end) { Swal().showValidationMessage(`ช่วงเวลาต้องอยู่ในกะนี้ (${fmt(cfg.start)}–${fmt(cfg.end)})`); return false; }
        let pick = null;
        if (!R.wholeWeb) {
          pick = [ ...document.querySelectorAll('#rsSupPick input:checked') ].map((cb => cb.value));
          if (!pick.length) { Swal().showValidationMessage('เลือกอย่างน้อย 1 คน'); return false; }
        }
        return { source, target, ws, we, pick };
      }
    });
    if (!r || !r.isConfirmed || !r.value) return;
    const { source, target, ws, we, pick } = r.value;
    const all = staffOf(roster, source);
    const members = pick ? all.filter((u => pick.includes(String(u.id)))) : all;
    if (!members.length) return;
    const slots = split(members, { start: ws, end: we }, bm, R.avoidBreak);
    const per = Math.floor((we - ws) / members.length);
    const cl = clashesOf(slots, source, target);
    const blocked = R.noOverlap && cl.length > 0;
    const ek = entryKey(source, target), replacing = !!D.data[ek];
    const c = await Swal().fire({
      title: headChip(source, target),
      html: `<div class="rs-supsub">ช่วง <b>${fmt(ws)}–${fmt(we)}</b> · ${members.length} คน${pick && members.length < all.length ? ` (จาก ${all.length})` : ''} · คนละ ~${per} นาที</div>
        ${previewHtml(slots, { start: ws, end: we })}
        ${clashHtml(cl)}
        ${blocked ? '<div class="rs-supwarn stop"><b>บันทึกไม่ได้</b> แท็บนี้ตั้ง "ห้ามช่วยซ้อนเวลา" ไว้ — แก้ช่วงเวลา ลดจำนวนคน หรือลบคู่ที่ซ้อนก่อน</div>' : ''}
        ${replacing && !blocked ? '<div class="rs-supwarn">คู่นี้มีอยู่แล้ว — จะแทนที่ของเดิม</div>' : ''}`,
      width: slots.length > 6 ? 640 : 480,
      showCancelButton: true, showConfirmButton: !blocked, confirmButtonText: 'บันทึก', cancelButtonText: blocked ? 'ปิด' : 'ยกเลิก', confirmButtonColor: '#0284c7'
    });
    if (blocked || !c.isConfirmed) return;
    D.data[ek] = { source, target, win: { start: ws, end: we }, slots, pick: pick ? members.map((u => u.username)) : null };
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

  // ---- บันทึกตารางเวรใหม่ → จัดช่วงช่วยใหม่ให้ทุกคู่ตามคนชุดใหม่ (ไม่ลบทิ้ง) ----
  //  คืนข้อความสรุปสิ่งที่เปลี่ยน ('' = ไม่มีอะไรเปลี่ยน)
  window.rsSupAfterRosterSave = async function(clean) {
    if (!enabled() || !Object.keys(D.data).length) return '';
    const cfg = shiftCfg();
    const R = rules();
    const bm = cfg ? breakMap(cfg) : {};
    const changes = [];
    Object.keys(D.data).forEach((ek => {
      const info = D.data[ek], w = winOf(info);
      const all = staffOf(clean, info.source);
      const before = (info.slots || []).map((x => x.name));
      let members = all;
      if (info.pick && info.pick.length) { const keep = all.filter((u => info.pick.includes(u.username))); members = keep.length ? keep : all; }
      if (!members.length) { changes.push(`ลบ ${info.source} → ${info.target} (เว็บ ${info.source} ไม่มีคนแล้ว)`); delete D.data[ek]; return; }
      const after = members.map((u => u.username));
      const same = before.length === after.length && before.every((n => after.includes(n)));
      if (same) return;
      const slots = split(members, w, bm, R.avoidBreak);
      const out = before.filter((n => !after.includes(n))), inn = after.filter((n => !before.includes(n)));
      D.data[ek] = Object.assign({}, info, { slots, pick: info.pick ? after : null });
      changes.push(`${info.source} → ${info.target}: ${out.length ? 'ออก ' + out.join(', ') : ''}${out.length && inn.length ? ' · ' : ''}${inn.length ? 'เข้า ' + inn.join(', ') : ''} → ${slots.map((sl => `${sl.name} ${fmt(sl.start)}–${fmt(sl.end)}`)).join(', ')}`);
    }));
    if (!changes.length) return '';
    try { await persist(`จัดช่วงช่วยใหม่หลังบันทึกตารางเวร — ${changes.join(' | ')}`); } catch (e) { console.warn('[roster] support recompute', e); }
    return changes.join('<br>');
  };
})();
