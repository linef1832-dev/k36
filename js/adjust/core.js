// 💰 ปรับยอดเข้าบริษัท — เลขอ้างอิง (BD… / MKD… / ตัวขึ้นต้นที่ตั้งเอง) ที่บอท botlink เก็บจากกลุ่ม Telegram ของแต่ละเว็บ
// ตาราง: adjust_refs (เลข) · adjust_groups (กลุ่มของแต่ละเว็บ) · settings.adjust_prefixes (ตัวขึ้นต้น)
// สถานะ: pending รอตรวจ · checked ตรวจสอบแล้ว · assign/waiting มอบหมายแล้ว รอบอทส่ง/รอคนว่าง · assigned มอบหมายแล้ว
//        done ดำเนินการแล้ว (บอทเห็นเลขถูก Forward เข้ากลุ่มปลายทางของเว็บ)
(function() {
  const $ = id => document.getElementById(id);
  const esc = v => window.escapeHtml ? window.escapeHtml(v) : String(v == null ? '' : v).replace(/[&<>"']/g, (c => '&#' + c.charCodeAt(0) + ';'));
  const pad = n => n < 10 ? '0' + n : '' + n;
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const perm = id => typeof window.hasUserPerm === 'function' && window.hasUserPerm(id);
  const canReview = () => perm('adjust_review');
  const canSettings = () => perm('adjust_settings');
  const me = () => (window.currentUser && window.currentUser.username) || '';
  const OPEN = [ 'pending', 'assign', 'waiting' ];
  const ST = {
    pending: { label: '🟡 รอตรวจ', cls: 'pending' },
    checked: { label: '⚪ ตรวจสอบแล้ว', cls: 'checked' },
    assign: { label: '⏳ กำลังมอบหมาย', cls: 'assign' },
    waiting: { label: '⏳ รอคนว่าง', cls: 'waiting' },
    assigned: { label: '📌 มอบหมายแล้ว', cls: 'assigned' },
    done: { label: '✅ ดำเนินการแล้ว', cls: 'done' }
  };
  const TALLY = [
    [ 'all', 'ทั้งหมด' ], [ 'pending', '🟡 รอตรวจ' ], [ 'waiting', '⏳ รอคนว่าง' ], [ 'assigned', '📌 มอบหมายแล้ว' ],
    [ 'done', '✅ ดำเนินการแล้ว' ], [ 'checked', '⚪ ตรวจสอบแล้ว' ], [ 'wrong', '⚠️ ส่งผิดกลุ่ม' ], [ 'edited', '✏️ แก้ไขแล้ว' ], [ 'deleted', '🗑️ ข้อความถูกลบ' ]
  ];
  let _rows = [];
  let _groups = [];
  let _prefixes = [];
  let _depts = [];          // แผนกที่รับงานปรับยอด (ว่าง = ทุกแผนก)
  let _shifts = [];         // กะที่เปิดใช้งาน (ว่าง = ทุกกะ)
  let _deptDefs = [];       // รายชื่อแผนกจากตั้งค่าระบบ [{id,label}]
  let _filter = 'all';
  let _tab = 'list';
  let _sub = null;
  let _reloadTimer = null;

  const fmtTime = t => {
    if (!t) return '';
    const d = new Date(t);
    if (isNaN(d)) return '';
    const today = iso(new Date);
    const day = iso(d);
    return (day === today ? '' : `${pad(d.getDate())}/${pad(d.getMonth() + 1)} `) + `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  const stOf = r => r.status === 'assign' ? 'waiting' : r.status;
  let _loadSeq = 0;
  let _warn = [];
  // ลิงก์ที่กดได้ต้องเป็นของ Telegram เท่านั้น (ตารางนี้เขียนได้จากข้างนอก)
  const cleanLinks = r => { [ 'msg_link', 'done_link', 'wrong_link' ].forEach((k => { if (r[k] && !/^https:\/\/t\.me\//i.test(String(r[k]))) r[k] = null; })); return r; };
  const refMissing = r => r.edited && r.text != null && !String(r.text).includes(r.ref);

  // ---------------------------------------------------------------- โหลดข้อมูล
  async function loadRows() {
    const dv = ($('adjDate') && $('adjDate').value) || iso(new Date);
    const start = new Date(dv + 'T00:00:00'), end = new Date(dv + 'T00:00:00');
    end.setDate(end.getDate() + 1);
    const out = new Map;
    const seq = ++_loadSeq;
    const warn = [];
    const day = await appDB.from('adjust_refs').select('*').gte('msg_time', start.toISOString()).lt('msg_time', end.toISOString()).order('msg_time', { ascending: false }).limit(1000);
    if (seq !== _loadSeq) return;                       // มีการโหลดรอบใหม่กว่าแล้ว → ทิ้งคำตอบรอบนี้
    if (day.error) throw day.error;
    (day.data || []).forEach((r => out.set(r.id, cleanLinks(r))));
    if ((day.data || []).length >= 1000) warn.push('วันนี้มีเกิน 1,000 รายการ — แสดงเฉพาะ 1,000 รายการล่าสุด');
    if (!$('adjOpenAll') || $('adjOpenAll').checked) {
      const open = await appDB.from('adjust_refs').select('*').in('status', OPEN).eq('deleted', false).order('msg_time', { ascending: false }).limit(1000);
      if (seq !== _loadSeq) return;
      if (open.error) warn.push('โหลดงานค้างจากวันก่อนไม่ได้ — รายการอาจไม่ครบ ลองเปลี่ยนวันที่หรือรีเฟรชอีกครั้ง');
      else (open.data || []).forEach((r => out.set(r.id, cleanLinks(r))));
    }
    _warn = warn;
    _rows = [ ...out.values() ].sort(((a, b) => String(b.msg_time || '').localeCompare(String(a.msg_time || ''))));
  }
  async function loadConfig() {
    const [g, p] = await Promise.all([
      appDB.from('adjust_groups').select('*').order('id'),
      appDB.from('settings').select('key, value').in('key', [ 'adjust_prefixes', 'adjust_depts', 'adjust_shifts', 'departments' ])
    ]);
    if (g.error) throw g.error;
    if (p.error) throw p.error;
    _groups = g.data || [];
    const conf = {};
    ((p && p.data) || []).forEach((r => { conf[r.key] = r.value; }));
    const arr = v => { try { const x = typeof v === 'string' ? JSON.parse(v || '[]') : v; return Array.isArray(x) ? x : []; } catch (e) { return []; } };
    _prefixes = arr(conf.adjust_prefixes).map((x => String(x).trim())).filter(Boolean);
    _depts = arr(conf.adjust_depts).map((x => String(x).trim())).filter(Boolean);
    _shifts = arr(conf.adjust_shifts).map((x => String(x).trim())).filter(Boolean);
    _deptDefs = arr(conf.departments).filter((d => d && d.id)).map((d => ({ id: String(d.id), label: String(d.label || d.id) })));
  }
  function webList() {
    if (typeof window.loadTeamList === 'function' && !window.TEAM_DEFS) window.loadTeamList();
    const names = (typeof TEAM_LIST !== 'undefined' ? TEAM_LIST : []).slice();
    _groups.forEach((g => { if (g.web && !names.includes(g.web)) names.push(g.web); }));
    return names;
  }

  // ---------------------------------------------------------------- รายการ
  function filtered() {
    const web = ($('adjWeb') && $('adjWeb').value) || '';
    const q = (($('adjSearch') && $('adjSearch').value) || '').trim().toLowerCase();
    return _rows.filter((r => {
      if (web && r.web !== web) return false;
      if (q && ![ r.ref, r.order_no, r.sender_name, r.edited_from, r.group_name ].some((x => String(x || '').toLowerCase().includes(q)))) return false;
      return true;
    }));
  }
  const isWrong = r => !!r.wrong_web;              // มีการส่งผิดกลุ่ม (ยังค้าง หรือเป็นประวัติหลังส่งถูกแล้ว)
  const inTally = (r, k) => k === 'all' ? true : k === 'wrong' ? isWrong(r) : k === 'edited' ? !!r.edited : k === 'deleted' ? !!r.deleted : !r.deleted && stOf(r) === k;
  function renderTally(list) {
    const box = $('adjTally');
    if (!box) return;
    box.innerHTML = TALLY.map((([k, l]) => {
      const n = list.filter((r => inTally(r, k))).length;
      if (!n && (k === 'wrong' || k === 'edited' || k === 'deleted') && _filter !== k) return '';      // ไม่มี = ไม่ต้องโชว์
      return `<button type="button" class="adj-t ${_filter === k ? 'on' : ''} ${n ? '' : 'zero'}" onclick="window.adjSetFilter('${k}')"><span class="l">${l}</span><span class="n">${n}</span></button>`;
    })).join('');
  }
  // ลำดับในตาราง: ต้องจัดการก่อน → กำลังดำเนินการ → จบแล้ว (ในกลุ่มเดียวกัน ใหม่ก่อน)
  const NEEDS = r => !r.deleted && (r.status === 'pending' || r.status === 'assign' || r.status === 'waiting');
  const RANK = r => NEEDS(r) || (isWrong(r) && !r.deleted && r.status !== 'done') ? 0 : (!r.deleted && r.status === 'assigned') ? 1 : 2;
  function card(r) {
    const st = ST[r.status] || ST.pending;
    const ref = r.msg_link
      ? `<a class="adj-ref" href="${esc(r.msg_link)}" target="_blank" rel="noopener" title="เปิดข้อความนี้ในเทเลแกรม">${esc(r.ref)}<span class="material-icons">open_in_new</span></a>`
      : `<span class="adj-ref" title="กลุ่มนี้ไม่ใช่ supergroup — เปิดลิงก์ตรงไปข้อความไม่ได้">${esc(r.ref)}</span>`;
    const img = r.image_url && !r.image_expired
      ? `<img class="adj-img" src="${esc(r.image_url)}" loading="lazy" alt="รูป" title="กดเพื่อดูรูปเต็ม" onclick="window.adjZoom(${r.id})">`
      : r.image_expired ? `<span class="adj-noimg" title="รูปถูกลบอัตโนมัติ (เก็บไว้ 7 วัน)"><span class="material-icons">image_not_supported</span></span>` : '<span class="adj-dash">—</span>';
    const chips = [ `<span class="adj-chip ${st.cls}">${st.label}</span>` ];
    if (r.edited) chips.push(`<span class="adj-chip edit">✏️ แก้ไข${r.edited_after === 'assigned' ? 'หลังมอบหมาย' : r.edited_after === 'checked' ? 'หลังตรวจ' : r.edited_after === 'done' ? 'หลังดำเนินการ' : 'แล้ว'}</span>`);
    if (r.deleted) chips.push(`<span class="adj-chip bad">🗑️ ข้อความถูกลบ</span>`);
    const wrongWeb = isWrong(r);
    const wrongOpen = wrongWeb && r.status !== 'done';  // ยังไม่ได้ส่งให้ถูกกลุ่ม
    if (wrongWeb) chips.push(wrongOpen ? `<span class="adj-chip bad">⚠️ ส่งผิดกลุ่ม</span>` : `<span class="adj-chip pending">⚠️ เคยส่งผิดกลุ่ม</span>`);
    let wrongBox = '';
    if (wrongWeb) {
      const g = _groups.find((x => normChat(x.chat_id) === normChat(r.wrong_chat_id)));
      const gName = g && g.name ? `<b>${esc(g.name)}</b> ของเว็บ <b>${esc(r.wrong_web)}</b>` : `ของเว็บ <b>${esc(r.wrong_web)}</b>`;
      const head = wrongOpen
        ? `เลขนี้เป็นของเว็บ <b>${esc(r.web)}</b> แต่ถูก Forward ไปกลุ่ม ${gName} — <b>ยังไม่ถือว่าดำเนินการ</b> ต้อง Forward ไปกลุ่มของ ${esc(r.web)}`
        : `เคยส่งผิดกลุ่ม: Forward ไปกลุ่ม ${gName} ก่อน แล้วจึงส่งไปกลุ่มของ ${esc(r.web)} ถูกต้อง`;
      const del = r.wrong_deleted_at ? `<div class="adj-wdel">🗑️ ข้อความที่ส่งผิดถูกลบออกจากกลุ่ม${g && g.name ? ` ${esc(g.name)}` : ` ของเว็บ ${esc(r.wrong_web)}`} แล้ว · ${fmtTime(r.wrong_deleted_at)}</div>` : '';
      wrongBox = `<div class="adj-wrong ${wrongOpen ? '' : 'past'}">${head}<div class="adj-when">ส่งโดย ${esc(r.wrong_by || '-')} ${fmtTime(r.wrong_at)}${r.wrong_link && !r.wrong_deleted_at ? ` · <a href="${esc(r.wrong_link)}" target="_blank" rel="noopener">ดูข้อความ</a>` : ''}</div>${del}</div>`;
    }
    const sub = [];                                     // ใต้เลข: ออเดอร์ / เลขเดิม / คำเตือน
    if (r.order_no) sub.push(`ออเดอร์ <code>${esc(r.order_no)}</code>`);
    if (r.edited && r.edited_from && r.edited_from !== r.ref) sub.push(`เดิม <code>${esc(r.edited_from)}</code>`);
    if (refMissing(r)) sub.push(`<b style="color:var(--k-red-tx)">ข้อความต้นทางไม่มีเลขนี้แล้ว — ตรวจกับคนส่งก่อน</b>`);
    let info = '';                                      // ใต้สถานะ: ใคร / เมื่อไหร่
    const link = (u, t) => u ? ` · <a href="${esc(u)}" target="_blank" rel="noopener">${t}</a>` : '';
    if (r.status === 'done') info = `<div class="adj-by" title="${esc(r.done_by || '')}">Forward โดย <b>${esc(r.done_by || '-')}</b></div><div class="adj-when">${fmtTime(r.done_at)}${link(r.done_link, 'ดูข้อความ')}${r.assigned_name ? ` · เคยมอบหมายให้ ${esc(r.assigned_name)}` : ''}</div>`;
    else if (r.status === 'assigned') info = `ให้ <b>${esc(r.assigned_name || r.assigned_to || '-')}</b> ${fmtTime(r.assigned_at)}${r.assign_by ? ` · กดโดย ${esc(r.assign_by)}` : ''}`;
    else if (r.status === 'assign' || r.status === 'waiting') info = `${r.assign_note ? esc(r.assign_note) : 'รอบอทส่งให้คนรับผิดชอบ…'}${r.assign_by ? ` · กดโดย ${esc(r.assign_by)}` : ''}`;
    else if (r.status === 'checked') info = `โดย <b>${esc(r.checked_by || '-')}</b> ${fmtTime(r.checked_at)}`;
    else if (r.assign_note) info = esc(r.assign_note);
    // แก้เลขหลังดำเนินการแล้ว และเลขใหม่ยังไม่ได้ Forward (done_* = ข้อมูล Forward ของเลขเดิม)
    const editBox = r.edited && r.edited_after === 'done' && r.status !== 'done' && !r.deleted
      ? `<div class="adj-editdone">✏️ <b>เลขถูกแก้หลังดำเนินการแล้ว</b><div>เดิม <code>${esc(r.edited_from || '-')}</code> → Forward ไปแล้ว${r.done_by ? ` (โดย ${esc(r.done_by)} ${fmtTime(r.done_at)})` : ''}${r.done_link ? ` · <a href="${esc(r.done_link)}" target="_blank" rel="noopener">ดูข้อความ</a>` : ''}</div><div>ใหม่ <code>${esc(r.ref)}</code> → <b>ยังไม่ได้ Forward</b></div></div>`
      : '';
    info = editBox + wrongBox + info;
    let acts = '';
    if (canReview() && !r.deleted) {
      if (r.status === 'pending') acts = `<button type="button" class="adj-btn ok" onclick="window.adjCheck(${r.id})"><span class="material-icons">done</span>ตรวจสอบแล้ว</button><button type="button" class="adj-btn go" onclick="window.adjAssign(${r.id})"><span class="material-icons">send</span>มอบหมายงาน</button>`;
      else if (r.status === 'checked') acts = `<button type="button" class="adj-btn" onclick="window.adjUndo(${r.id})"><span class="material-icons">undo</span>กลับเป็นรอตรวจ</button>`;
      else if (r.status === 'assign' || r.status === 'waiting') acts = `<button type="button" class="adj-btn" onclick="window.adjAssign(${r.id})"><span class="material-icons">person_search</span>เปลี่ยนคน</button><button type="button" class="adj-btn" onclick="window.adjUndo(${r.id})"><span class="material-icons">close</span>ยกเลิก</button>`;
      else if (r.status === 'assigned') acts = `<button type="button" class="adj-btn ok" onclick="window.adjCheckAssigned(${r.id})"><span class="material-icons">done</span>ตรวจสอบแล้ว</button><button type="button" class="adj-btn" onclick="window.adjAssign(${r.id})"><span class="material-icons">forward</span>มอบหมายใหม่</button>`;
    } else if (canReview() && r.deleted && r.status !== 'checked' && r.status !== 'done') {
      acts = `<button type="button" class="adj-btn ok" onclick="window.adjCheck(${r.id})"><span class="material-icons">done</span>ตรวจสอบแล้ว</button>`;
    }
    return `<div class="adj-item ${r.deleted ? 'del' : ''} ${wrongOpen ? 'wrong' : ''}" data-st="${esc(r.status)}">
      <div class="c-time">${fmtTime(r.msg_time)}</div>
      <div class="c-web"><span class="adj-chip web">${esc(window.teamEmoji ? window.teamEmoji(r.web) : '')} ${esc(r.web || '-')}</span></div>
      <div class="c-ref"><div class="flex items-center gap-1 min-w-0">${ref}<button type="button" class="adj-copy" title="คัดลอกเลข" onclick="window.adjCopy(${r.id})"><span class="material-icons">content_copy</span></button></div>${sub.length ? `<div class="adj-sub2">${sub.join(' · ')}</div>` : ''}</div>
      <div class="c-img">${img}</div>
      <div class="c-who"><div class="adj-nm" title="${esc(r.sender_name || '')}">${esc(r.sender_name || '-')}</div><div class="adj-sub2 adj-ell" title="${esc(r.group_name || '')}">${esc(r.group_name || '')}</div></div>
      <div class="c-st"><div class="flex flex-wrap gap-1">${chips.join('')}</div>${info ? `<div class="adj-sub2 adj-note">${info}</div>` : ''}</div>
      <div class="c-act">${acts ? `<div class="adj-acts">${acts}</div>` : ''}</div>
    </div>`;
  }
  const HEAD = `<div class="adj-head"><div>เวลา</div><div>เว็บ</div><div>เลข</div><div>รูป</div><div>คนส่ง / กลุ่ม</div><div>สถานะ</div><div></div></div>`;
  window.adjRender = function() {
    const sel = $('adjWeb');
    if (sel) {
      const cur = sel.value;
      const webs = webList();
      sel.innerHTML = '<option value="">ทุกเว็บ</option>' + webs.map((w => `<option value="${esc(w)}">${esc(w)}</option>`)).join('');
      if (webs.includes(cur)) sel.value = cur;
    }
    const list = filtered();
    renderTally(list);
    const shown = list.filter((r => inTally(r, _filter)))
      .map(((r, i) => [ r, i ])).sort(((a, b) => RANK(a[0]) - RANK(b[0]) || a[1] - b[1])).map((x => x[0]));
    const box = $('adjList');
    if (!box) return;
    const warnHtml = _warn.map((w => `<div style="margin:0 0 8px;padding:7px 10px;border-radius:8px;border:1px solid rgba(245,158,11,.35);background:rgba(245,158,11,.07);color:var(--k-amber-tx);font-size:12px;font-weight:700">⚠️ ${esc(w)}</div>`)).join('');
    if (!shown.length) { box.innerHTML = `${warnHtml}<div class="adj-empty">${_rows.length ? 'ไม่มีรายการในตัวกรองนี้' : 'ยังไม่มีเลขในวันนี้'}</div>`; return; }
    const SEC = [ '🔔 ต้องจัดการ', '📌 กำลังดำเนินการ', '✔️ จบแล้ว' ];
    const ranks = new Set(shown.map(RANK));
    const cards = shown.map(card);
    box.classList.toggle('noact', !canReview() || !cards.some((c => c.includes('adj-btn'))));   // ไม่มีปุ่มสักแถว → ไม่ต้องเว้นคอลัมน์ปุ่ม
    let html = warnHtml + HEAD, last = -1;
    shown.forEach(((r, i) => {
      const k = RANK(r);
      if (ranks.size > 1 && k !== last) html += `<div class="adj-sec r${k}">${SEC[k]} <span>${shown.filter((x => RANK(x) === k)).length}</span></div>`;
      last = k;
      html += cards[i];
    }));
    box.innerHTML = html;
  };
  window.adjSetFilter = function(k) { _filter = k; window.adjRender(); };
  window.adjReload = async function() {
    try {
      await loadRows();
    } catch (e) {
      console.error('[adjust] load', e);
      const box = $('adjList');
      if (box) box.innerHTML = `<div class="adj-empty">โหลดข้อมูลไม่ได้: ${esc(e.message || e)}<br><span style="font-size:11px">ถ้าเพิ่งเปิดใช้ ต้องรัน sql/adjust_refs.sql ใน Supabase ก่อน</span></div>`;
      return;
    }
    window.adjRender();
  };
  // โหลดใหม่หลังมีการเปลี่ยนแปลง: รอสั้นๆ รวบหลายการเปลี่ยนแปลงเป็นครั้งเดียว แต่ไม่เลื่อนออกไปเกิน 600ms
  let _reloadFirst = 0;
  const scheduleReload = () => {
    const now = Date.now();
    if (!_reloadTimer) _reloadFirst = now;
    clearTimeout(_reloadTimer);
    const wait = Math.max(0, Math.min(150, 600 - (now - _reloadFirst)));
    _reloadTimer = setTimeout((() => { _reloadTimer = null; window.adjReload(); if (_tab === 'settings') reloadSettings(); }), wait);
  };
  // ข้อมูลจาก realtime ของแถวที่แสดงอยู่ → อัปเดตบนจอทันที (แล้วค่อยโหลดใหม่ให้ตรงกับฐานข้อมูลตามหลัง)
  const onRefChange = payload => {
    const n = payload && payload.new;
    if (n && n.id != null) {
      const r = _rows.find((x => x.id === n.id));
      if (r) { Object.assign(r, cleanLinks(n)); window.adjRender(); }
    }
    scheduleReload();
  };

  const rowById = id => _rows.find((r => r.id === id));
  async function patch(id, data, okMsg) {
    const r = rowById(id);
    // เขียนเฉพาะเมื่อสถานะยังเป็นแบบที่เห็นบนจอ (กันทับสถานะที่บอท/คนอื่นเพิ่งเปลี่ยน) · assign กับ waiting บอทสลับเองได้ ถือเป็นกลุ่มเดียวกัน
    let q = appDB.from('adjust_refs').update(data).eq('id', id);
    if (r) q = q.in('status', OPEN.includes(r.status) && r.status !== 'pending' ? [ 'assign', 'waiting' ] : [ r.status ]);
    const { data: done, error } = await q.select('id');
    if (error) { Swal.fire('บันทึกไม่สำเร็จ', error.message, 'error'); return false; }
    if (!(done || []).length) {
      Swal.fire('รายการนี้เพิ่งถูกเปลี่ยน', 'สถานะของเลขนี้เปลี่ยนไปแล้ว (บอทหรือคนอื่นเพิ่งทำ) — โหลดข้อมูลล่าสุดให้แล้ว กรุณาตรวจอีกครั้ง', 'info');
      window.adjReload();
      return false;
    }
    if (okMsg) Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: okMsg, showConfirmButton: false, timer: 1600 });
    if (r) Object.assign(r, data);
    window.adjRender();
    return true;
  }
  window.adjCheck = function(id) {
    if (!canReview()) return;
    return patch(id, { status: 'checked', checked_by: me(), checked_at: new Date().toISOString(), assign_note: null }, 'ตรวจสอบแล้ว');
  };
  // มอบหมายไปแล้วแต่ไม่ต้อง Forward (เช่น หักเครดิต) → ปิดงานเอง · บอทลบข้อความมอบหมายใน Discord ให้ (cleanup_closed)
  window.adjCheckAssigned = async function(id) {
    if (!canReview()) return;
    const r = rowById(id);
    if (!r) return;
    const who = r.assigned_name || r.assigned_to || '-';
    const res = await Swal.fire({
      title: 'ตรวจสอบแล้ว?',
      html: `<div style="text-align:left;line-height:1.7">เลข <code>${esc(r.ref)}</code><br>มอบหมายให้ <b>${esc(who)}</b> อยู่ — ใช้เมื่อเลขนี้<b>ไม่ต้อง Forward</b> (เช่น หักเครดิต)<br><span style="color:var(--k-mute)">ข้อความมอบหมายใน Discord จะถูกลบ</span></div>`,
      icon: 'question', showCancelButton: true, confirmButtonText: 'ตรวจสอบแล้ว', cancelButtonText: 'ยกเลิก'
    });
    if (!res.isConfirmed) return;
    return window.adjCheck(id);
  };
  window.adjUndo = function(id) {
    if (!canReview()) return;
    return patch(id, { status: 'pending', checked_by: null, checked_at: null, assign_to: null, assign_note: null }, 'กลับเป็นรอตรวจแล้ว');
  };
  window.adjCopy = async function(id) {
    const r = rowById(id);
    if (!r) return;
    try { await navigator.clipboard.writeText(r.ref); Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: 'คัดลอกแล้ว', showConfirmButton: false, timer: 1200 }); } catch (e) {}
  };
  window.adjZoom = function(id) {
    const r = rowById(id);
    if (!r || !r.image_url) return;
    Swal.fire({ imageUrl: r.image_url, imageAlt: r.ref, title: r.ref, width: 'min(96vw,980px)', showConfirmButton: false, showCloseButton: true });
  };

  // ---------------------------------------------------------------- มอบหมายงาน
  // คนที่เข้าเวรเว็บนี้ "ตอนนี้" จากตารางหน้าที่ (กะที่กำลังทำงาน · กะข้ามคืนก่อนเวลาเลิก = ตารางเมื่อวาน)
  function activeShifts() {
    const S = typeof SETTINGS !== 'undefined' && SETTINGS ? SETTINGS : {};
    let defs = [];
    try { defs = typeof S.shifts === 'string' ? JSON.parse(S.shifts || '[]') : (S.shifts || []); } catch (e) {}
    if (!Array.isArray(defs) || !defs.length) defs = [ { id: 'กะเช้า' }, { id: 'กะกลาง' }, { id: 'กะดึก' } ];
    const toMin = t => { const m = /^(\d{1,2}):(\d{2})/.exec(String(t || '')); return m ? +m[1] * 60 + +m[2] : null; };
    const now = new Date, cur = now.getHours() * 60 + now.getMinutes();
    const out = [];
    defs.forEach((d => {
      if (!d || !d.id || d.active === false) return;
      const suf = String(d.id).replace(/^กะ/, '');
      const o = toMin(S['open_time_' + suf]), c = toMin(S['close_time_' + suf]);
      if (o == null || c == null) return;
      const night = c <= o;
      const on = night ? (cur >= o || cur < c) : (cur >= o && cur < c);
      if (!on) return;
      const day = new Date(now);
      if (night && cur < c) day.setDate(day.getDate() - 1);
      out.push({ id: d.id, date: iso(day) });
    }));
    return out;
  }
  async function dutyFor(web) {
    const names = new Map;
    const w = String(web || '').toLowerCase();
    if (!w) return [];
    for (const s of activeShifts()) {
      const { data } = await appDB.from('settings').select('key, value').like('key', `duty_roster_%_${s.date}_${s.id}`);
      (data || []).forEach((row => {
        let roster;
        try { roster = typeof row.value === 'string' ? JSON.parse(row.value) : row.value; } catch (e) { return; }
        Object.keys(roster || {}).forEach((team => {
          if (!Array.isArray(roster[team])) return;
          roster[team].forEach((u => {
            if (!u || !u.username || String(u.username).includes('ขาดคน')) return;
            const main = String(team).toLowerCase() === w, sec = String(u.secondary_team || '').toLowerCase() === w;
            if (main || sec) names.set(String(u.username).toLowerCase(), { name: u.username, shift: s.id, sec: !main });
          }));
        }));
      }));
    }
    return [ ...names.values() ];
  }
  async function usersWithDiscord() {
    const { data } = await appDB.from('users').select('username, discord_id, allowed_shift, department').not('discord_id', 'is', null).order('username');
    return (data || []).filter((u => String(u.discord_id || '').trim()));
  }
  // ตัวเลือกคนในหน้าต่างมอบหมายงาน: กดเลือก · ค้นหาชื่อ · Enter = เลือกคนแรกที่เจอ
  window._adjPick = function(el) {
    document.querySelectorAll('#adjPickList .adjp-row.on').forEach((x => x.classList.remove('on')));
    el.classList.add('on');
    const h = document.getElementById('adjAssignTo');
    if (h) h.value = el.dataset.id || '';
  };
  window._adjPickFilter = function(q) {
    q = String(q || '').trim().toLowerCase();
    const list = document.getElementById('adjPickList');
    if (!list) return;
    let shown = 0, secEl = null, secShown = 0;
    const flush = () => { if (secEl) { secEl.style.display = secShown ? '' : 'none'; const n = secEl.querySelector('span'); if (n) n.textContent = secShown; } };
    [ ...list.children ].forEach((el => {
      if (el.hasAttribute('data-sec')) { flush(); secEl = el; secShown = 0; return; }
      if (!el.classList.contains('adjp-row')) return;
      const ok = !q || (el.classList.contains('adjp-auto') ? 'อัตโนมัติ auto'.includes(q) : (el.dataset.name || '').includes(q));
      el.style.display = ok ? '' : 'none';
      if (ok) { shown++; if (secEl) secShown++; }
    }));
    flush();
    const empty = document.getElementById('adjPickEmpty');
    if (empty) empty.style.display = shown ? 'none' : 'block';
  };
  window._adjPickFirst = function() {
    const first = [ ...document.querySelectorAll('#adjPickList .adjp-row:not(.adjp-auto)') ].find((el => el.style.display !== 'none'));
    if (first) window._adjPick(first);
  };
  window.adjAssign = async function(id) {
    if (!canReview()) return;
    const r = rowById(id);
    if (!r) return;
    let duty = [], users = [];
    try { [ duty, users ] = await Promise.all([ dutyFor(r.web), usersWithDiscord() ]); } catch (e) {}
    const hasDiscord = new Set(users.map((u => String(u.username).toLowerCase())));
    if (_depts.length) {                               // เลือกแผนกที่รับงานไว้ → แสดงเฉพาะคนในแผนกนั้น
      const ok = new Set(_depts.map((d => d.toLowerCase())));
      users = users.filter((u => ok.has(String(u.department || '').trim().toLowerCase())));
    }
    const byName = new Map(users.map((u => [ String(u.username).toLowerCase(), u ])));
    const dutyOpts = duty.map((d => byName.get(d.name.toLowerCase()))).filter(Boolean);
    const dutyIds = new Set(dutyOpts.map((u => String(u.discord_id))));
    const others = users.filter((u => !dutyIds.has(String(u.discord_id))));
    const cur = users.some((u => String(u.discord_id) === String(r.assign_to || ''))) ? String(r.assign_to) : '';   // คนเดิมไม่อยู่ในรายชื่อ → เริ่มที่อัตโนมัติ
    const initials = n => esc(String(n || '?').trim().slice(0, 2).toUpperCase());
    const row = (u, duty) => `<button type="button" class="adjp-row ${cur === String(u.discord_id) ? 'on' : ''}" data-id="${esc(u.discord_id)}" data-name="${esc(String(u.username).toLowerCase())}" onclick="window._adjPick(this)">
        <span class="adjp-av ${duty ? 'duty' : ''}">${initials(u.username)}</span>
        <span class="adjp-nm">${esc(u.username)}</span>
        ${u.department ? `<span class="adjp-sh">${esc(u.department)}</span>` : ''}${u.allowed_shift ? `<span class="adjp-sh">${esc(u.allowed_shift)}</span>` : ''}
        <span class="material-icons adjp-ck">check_circle</span></button>`;
    const sec = (title, list, duty) => list.length ? `<div class="adjp-sec" data-sec>${title} <span>${list.length}</span></div>${list.map((u => row(u, duty))).join('')}` : '';
    const res = await Swal.fire({
      title: 'มอบหมายงาน',
      width: 560,
      html: `<style>
        .adjp{text-align:left;font-size:13px;color:var(--k-tx2,#cbd5e1)}
        .adjp-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px}
        .adjp-ref{font-family:ui-monospace,monospace;font-weight:800;color:var(--k-tx-strong,#fff);background:rgba(56,189,248,.1);border:1px solid rgba(56,189,248,.3);padding:3px 9px;border-radius:8px;font-size:12.5px}
        .adjp-web{font-weight:800;font-size:12px;padding:3px 10px;border-radius:99px;border:1px solid rgba(148,163,184,.3);color:var(--k-tx-strong,#fff)}
        .adjp-search{position:relative;margin-bottom:10px}
        .adjp-search .material-icons{position:absolute;left:11px;top:50%;transform:translateY(-50%);font-size:19px;color:var(--k-mute,#64748b)}
        .adjp-search input{width:100%;height:42px;padding:0 12px 0 38px;border-radius:11px;border:1px solid rgba(148,163,184,.35);background:var(--k-panel2,#0f172a);color:var(--k-tx-strong,#fff);font-size:14px;outline:none}
        .adjp-search input:focus{border-color:#38bdf8;box-shadow:0 0 0 3px rgba(56,189,248,.15)}
        .adjp-list{max-height:min(46vh,360px);overflow-y:auto;border:1px solid rgba(148,163,184,.18);border-radius:12px;padding:6px}
        .adjp-row{display:flex;align-items:center;gap:10px;width:100%;padding:8px 10px;border:1px solid transparent;border-radius:10px;background:transparent;color:inherit;cursor:pointer;text-align:left;font-size:13.5px}
        .adjp-row:hover{background:rgba(148,163,184,.08)}
        .adjp-row.on{background:rgba(56,189,248,.12);border-color:rgba(56,189,248,.45)}
        .adjp-av{flex-shrink:0;width:30px;height:30px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:11px;font-weight:900;background:rgba(148,163,184,.18);color:var(--k-tx-strong,#fff)}
        .adjp-av.duty{background:rgba(34,197,94,.18);color:#4ade80}
        .adjp-av.auto{background:rgba(167,139,250,.2);font-size:16px}
        .adjp-nm{flex:1;min-width:0;font-weight:800;color:var(--k-tx-strong,#fff);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        .adjp-nm small{display:block;font-weight:600;font-size:11.5px;color:var(--k-mute,#94a3b8);white-space:normal}
        .adjp-sh{flex-shrink:0;font-size:11px;font-weight:700;padding:2px 8px;border-radius:99px;background:rgba(148,163,184,.14);color:var(--k-tx3,#94a3b8)}
        .adjp-ck{flex-shrink:0;font-size:19px;color:#38bdf8;opacity:0}
        .adjp-row.on .adjp-ck{opacity:1}
        .adjp-sec{position:sticky;top:-6px;z-index:1;margin:8px -6px 2px;padding:6px 14px;font-size:11.5px;font-weight:900;color:var(--k-tx3,#94a3b8);background:var(--k-panel,#121c30)}
        .adjp-sec span{margin-left:4px;padding:0 6px;border-radius:9px;background:rgba(148,163,184,.18)}
        .adjp-empty{padding:18px;text-align:center;color:var(--k-mute,#64748b);display:none}
        .adjp-note{font-size:11.5px;color:var(--k-mute,#64748b);margin-top:10px;line-height:1.55}
        .adjp-note b{color:var(--k-amber-tx,#fbbf24)}
      </style>
      <div class="adjp">
        <div class="adjp-head">เลข <span class="adjp-ref">${esc(r.ref)}</span> <span class="adjp-web">${esc(window.teamEmoji ? window.teamEmoji(r.web) : '')} ${esc(r.web || '-')}</span></div>
        <div class="adjp-search"><span class="material-icons">search</span><input id="adjPickQ" placeholder="ค้นหาชื่อ…" autocomplete="off" oninput="window._adjPickFilter(this.value)" onkeydown="if(event.key==='Enter'){event.preventDefault();window._adjPickFirst()}"></div>
        <input type="hidden" id="adjAssignTo" value="${esc(cur)}">
        <div class="adjp-list" id="adjPickList">
          <button type="button" class="adjp-row adjp-auto ${cur ? '' : 'on'}" data-id="" data-name="" onclick="window._adjPick(this)">
            <span class="adjp-av auto">🤖</span>
            <span class="adjp-nm">อัตโนมัติ<small>บอทเลือกคนว่างที่ดูแลเว็บ ${esc(r.web || '')} ในกะนี้ (อยู่ห้องทำงาน · ไม่ได้พัก · แชร์จอ)</small></span>
            <span class="material-icons adjp-ck">check_circle</span></button>
          ${sec(`เข้าเวรเว็บ ${esc(r.web || '')} ตอนนี้`, dutyOpts, true)}
          ${sec('คนอื่น', others, false)}
          <div class="adjp-empty" id="adjPickEmpty">ไม่พบชื่อนี้</div>
        </div>
        <div class="adjp-note">ไม่มีคนว่าง → ขึ้น "⏳ รอคนว่าง" แล้วบอทส่งให้เองเมื่อมีคนว่าง · เลือกคนเอง: ส่งเข้าห้องที่เขาอยู่ (ต้องอยู่ห้องทำงานและไม่ได้พัก)
          ${duty.length && !dutyOpts.length ? (duty.some((d => hasDiscord.has(d.name.toLowerCase()))) ? '<br><b>คนที่เข้าเวรเว็บนี้ไม่ได้อยู่ในแผนกที่รับงานปรับยอด</b> (ตั้งค่า → แผนกที่รับงานปรับยอด)' : '<br><b>มีชื่อในตารางหน้าที่ แต่ยังไม่ได้ใส่ Discord ID</b>') : ''}
          ${!duty.length ? `<br><b>ตอนนี้ไม่มีใครถูกจัดหน้าที่เว็บ ${esc(r.web || '')}</b> — โหมดอัตโนมัติจะรอจนกว่าจะมีคน` : ''}</div>
      </div>`,
      showCancelButton: true,
      confirmButtonText: 'มอบหมาย',
      cancelButtonText: 'ยกเลิก',
      focusConfirm: false,
      didOpen: () => { const q = document.getElementById('adjPickQ'); if (q) q.focus(); const on = document.querySelector('#adjPickList .adjp-row.on'); if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest' }); },
      preConfirm: () => ({ to: (document.getElementById('adjAssignTo') || {}).value || '' })
    });
    if (!res.isConfirmed) return;
    await patch(id, { status: 'assign', assign_to: res.value.to || null, assign_by: me(), assign_at: new Date().toISOString(), assign_note: null }, 'ส่งให้บอทแล้ว');
  };

  // ---------------------------------------------------------------- ตั้งค่า
  async function reloadSettings() {
    try { await loadConfig(); } catch (e) {
      const box = $('adjGroups');
      if (box) box.innerHTML = `<div class="adj-empty">โหลดตั้งค่าไม่ได้: ${esc(e.message || e)}</div>`;
      return;
    }
    renderSettings();
  }
  let _gFilter = 'all';     // ตัวกรองหน้าตั้งค่า: all / todo / ready
  window.adjGroupFilter = function(f) { _gFilter = f; renderSettings(); };
  // สถานะความพร้อมของแต่ละเว็บ (นับเฉพาะกลุ่มที่เปิดอยู่)
  function webState(src, dst) {
    const s = src.filter((g => g.active !== false)).length, d = dst.filter((g => g.active !== false)).length;
    if (s && d) return { k: 'ready', cls: 'done', txt: '✅ พร้อมใช้งาน' };
    if (!s && !d) return { k: 'none', cls: 'mute', txt: 'ยังไม่ได้ตั้ง' };
    return { k: 'half', cls: 'pending', txt: s ? '⚠️ ขาดกลุ่มปลายทาง' : '⚠️ ขาดกลุ่มต้นทาง' };
  }
  function renderSettings() {
    const edit = canSettings();
    const pb = $('adjPrefixes');
    if (pb) pb.innerHTML = _prefixes.length ? _prefixes.map(((p, i) => `<span class="adj-pfx">${esc(p)}${edit ? `<button type="button" title="ลบ" onclick="window.adjDelPrefix(${i})"><span class="material-icons" style="font-size:16px">close</span></button>` : ''}</span>`)).join('') : '<span class="text-xs" style="color:var(--k-red-tx)">ยังไม่มีตัวขึ้นต้น — บอทจะไม่เก็บเลขใดๆ</span>';
    const db = $('adjDepts');
    if (db) {
      const sel = new Set(_depts.map((x => x.toLowerCase())));
      const defs = _deptDefs.slice();
      _depts.forEach((d => { if (!defs.some((x => x.id.toLowerCase() === d.toLowerCase()))) defs.push({ id: d, label: d }); }));
      db.innerHTML = defs.map((d => `<button type="button" class="adj-dchip ${sel.has(d.id.toLowerCase()) ? 'on' : ''}" ${edit ? '' : 'disabled'} data-id="${esc(d.id)}" onclick="window.adjToggleDept(this.dataset.id)"><span class="material-icons">${sel.has(d.id.toLowerCase()) ? 'check_box' : 'check_box_outline_blank'}</span>${esc(d.label)}</button>`)).join('')
        || '<span class="text-xs" style="color:var(--k-mute)">ยังไม่มีรายชื่อแผนก (ตั้งค่าระบบ → แผนก)</span>';
      const st = $('adjDeptState');
      if (st) st.innerHTML = sel.size ? `บอทมอบหมายงานให้เฉพาะ <b>${defs.filter((d => sel.has(d.id.toLowerCase()))).map((d => esc(d.label))).join(', ')}</b>` : 'ตอนนี้: <b>ทุกแผนก</b> (ยังไม่ได้เลือก)';
    }
    const sb = $('adjShifts');
    if (sb) {
      const defs = (typeof window.getShifts === 'function' ? window.getShifts('adjust') : []) || [];
      const list = defs.map((x => ({ id: x.id, label: x.label || x.id })));
      _shifts.forEach((x => { if (!list.some((d => d.id === x))) list.push({ id: x, label: x }); }));
      const on = new Set(_shifts);
      sb.innerHTML = list.map((d => `<button type="button" class="adj-dchip ${on.has(d.id) ? 'on' : ''}" ${edit ? '' : 'disabled'} data-id="${esc(d.id)}" onclick="window.adjToggleShift(this.dataset.id)"><span class="material-icons">${on.has(d.id) ? 'check_box' : 'check_box_outline_blank'}</span>${esc(d.label)}</button>`)).join('')
        || '<span class="text-xs" style="color:var(--k-mute)">ยังไม่มีรายชื่อกะ (ตั้งค่าระบบ → กะ)</span>';
      const st = $('adjShiftState');
      if (st) {
        const off = list.filter((d => !on.has(d.id)));
        st.innerHTML = !on.size ? 'ตอนนี้: <b>ทุกกะ</b> (ยังไม่ได้เลือก)'
          : `เปิด <b>${list.filter((d => on.has(d.id))).map((d => esc(d.label))).join(', ')}</b>${off.length ? ` · ปิด <b style="color:var(--k-amber-tx)">${off.map((d => esc(d.label))).join(', ')}</b>` : ''}`;
      }
    }
    const gb = $('adjGroups');
    if (!gb) return;
    const listed = typeof TEAM_LIST !== 'undefined' ? TEAM_LIST : [];
    const kindOf = g => g.kind === 'dest' ? 'dest' : 'source';
    const groupRow = g => {
      const dest = kindOf(g) === 'dest';
      return `<div class="adj-g ${g.active === false ? 'off' : ''}">
        <span class="adj-kind ${dest ? 'dst' : 'src'}">${dest ? 'ปลายทาง' : 'ต้นทาง'}</span>
        <div class="adj-g-name">${esc(g.name || '(ไม่มีชื่อ)')}${g.active === false ? ' <span class="adj-chip mute">ปิดอยู่</span>' : ''}</div>
        <div class="adj-g-id">${esc(g.chat_id || '')}</div>
        ${edit ? `<div class="adj-g-act">
          <button type="button" class="adj-ib" title="แก้ไข" onclick="window.adjEditGroup(${g.id})"><span class="material-icons">edit</span></button>
          <button type="button" class="adj-ib" title="${g.active === false ? 'เปิดใช้' : 'ปิดชั่วคราว (บอทหยุดฟัง)'}" onclick="window.adjSaveGroup(${g.id},'active',${g.active === false})"><span class="material-icons">${g.active === false ? 'play_arrow' : 'pause'}</span></button>
          <button type="button" class="adj-ib red" title="ลบ" onclick="window.adjDelGroup(${g.id})"><span class="material-icons">delete</span></button>
        </div>` : '<div></div>'}
      </div>`;
    };
    const webs = webList().map((web => {
      const gs = _groups.filter((g => g.web === web));
      const src = gs.filter((g => kindOf(g) === 'source')), dst = gs.filter((g => kindOf(g) === 'dest'));
      return { web, src, dst, st: webState(src, dst), orphan: !listed.includes(web) };
    }));
    const nReady = webs.filter((w => w.st.k === 'ready')).length;
    const sum = $('adjGroupSum');
    if (sum) sum.innerHTML = (webs.length ? `<span class="adj-sum-n">พร้อมใช้ <b>${nReady}</b>/${webs.length} เว็บ</span>
      ${[ [ 'all', 'ทั้งหมด' ], [ 'todo', 'ยังไม่ครบ' ], [ 'ready', 'พร้อมแล้ว' ] ].map((([k, t]) => `<button type="button" class="adj-fchip ${_gFilter === k ? 'on' : ''}" onclick="window.adjGroupFilter('${k}')">${t}</button>`)).join('')}` : '')
      + (edit ? `<button type="button" class="adj-ibtn add" style="margin-left:auto" onclick="window.adjAddGroup()"><span class="material-icons" style="font-size:16px">add</span>เพิ่มกลุ่ม</button>` : '');
    const shown = webs.filter((w => _gFilter === 'all' || (_gFilter === 'ready' ? w.st.k === 'ready' : w.st.k !== 'ready')));
    gb.innerHTML = shown.map((w => `<div class="adj-web adj-wcard">
        <h4>${esc(window.teamEmoji ? window.teamEmoji(w.web) : '')} ${esc(w.web)}
          <span class="adj-wcount">ต้นทาง ${w.src.length} · ปลายทาง ${w.dst.length}</span>
          <span class="adj-chip ${w.st.cls}" style="margin-left:auto">${w.st.txt}</span>${w.orphan ? '<span class="adj-chip bad">ไม่มีในรายการเว็บแล้ว</span>' : ''}</h4>
        ${[ ...w.src, ...w.dst ].map(groupRow).join('') || '<div class="adj-g-empty">ยังไม่มีกลุ่ม — กด "เพิ่มกลุ่ม" ด้านบน</div>'}
      </div>`)).join('') || (webs.length ? '<div class="adj-empty">ไม่มีเว็บในหมวดนี้</div>' : '<div class="adj-empty">ยังไม่มีรายการเว็บ — เพิ่มที่ ตั้งค่าระบบ → รายการเว็บ</div>');
  }
  // Chat ID กลุ่ม Telegram จริง: -100xxxxxxxxxx (ซูเปอร์กรุ๊ป) หรือ -xxxxxxxxx (กลุ่มธรรมดา ≥ 9 หลัก)
  // คืนค่าที่จะเก็บ (มี - นำหน้าเสมอ) · ไม่ถูกต้อง → ''
  const cleanChat = v => {
    const s = String(v || '').replace(/\s+/g, '');
    if (/^-100\d{10,}$/.test(s) || /^-\d{9,}$/.test(s)) return s;
    if (/^100\d{10,}$/.test(s)) return '-' + s;           // ลืมใส่ - หน้าเลขซูเปอร์กรุ๊ป
    return '';
  };
  const CHAT_HELP = 'Chat ID ของกลุ่ม Telegram ต้องเป็นตัวเลขขึ้นต้นด้วย - เช่น -1001234567890';
  const normChat = v => { let s = String(v || '').trim().replace(/^-/, ''); if (!/^\d+$/.test(s)) return ''; if (s.startsWith('100') && s.length > 10) s = s.slice(3); return s; };
  function chatTaken(chat, exceptId) {
    const n = normChat(chat);
    return _groups.find((g => g.id !== exceptId && normChat(g.chat_id) === n));
  }
  // ตรวจข้อมูลกลุ่ม → คืน { error } หรือ { name, chat_id }
  function checkGroup(name, chat, exceptId) {
    name = String(name || '').trim(); chat = String(chat || '').trim();
    const miss = [];
    if (!name) miss.push('ชื่อกลุ่ม');
    if (!chat) miss.push('Chat ID');
    if (miss.length) return { error: `กรุณากรอก ${miss.join(' และ ')}` };
    const chatOk = cleanChat(chat);
    if (!chatOk) return { error: `"${esc(chat)}" ไม่ใช่ Chat ID ของกลุ่ม — ${CHAT_HELP}` };
    const dup = chatTaken(chatOk, exceptId);
    if (dup) return { error: `Chat ID นี้ใส่ไว้แล้วที่เว็บ ${esc(dup.web)} (${dup.kind === 'dest' ? 'ปลายทาง' : 'ต้นทาง'}${dup.name ? ` · ${esc(dup.name)}` : ''}) — กลุ่มหนึ่งใช้ได้ที่เดียว` };
    return { name, chat_id: chatOk };
  }
  // หน้าต่างกรอกกลุ่ม (เพิ่ม / แก้ไข) — กดบันทึกแล้วข้อมูลไม่ครบ/ผิด → เตือนในหน้าต่าง ไม่ปิด ไม่บันทึก
  function groupDialog(title, init, onSave) {
    const webs = webList();
    const sel = 'width:100%;height:40px;margin:4px 0 10px;padding:0 10px;border-radius:9px;border:1px solid #94a3b8;font-size:14px';
    const kind = init.kind === 'dest' ? 'dest' : 'source';
    return Swal.fire({
      title,
      html: `<div style="text-align:left;font-size:13px">
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
          <div><label style="font-size:12px;font-weight:800">เว็บ <span style="color:#ef4444">*</span></label>
            <select id="adjGWeb" style="${sel}"><option value="">— เลือกเว็บ —</option>${webs.map((w => `<option value="${esc(w)}" ${w === init.web ? 'selected' : ''}>${esc(w)}</option>`)).join('')}</select></div>
          <div><label style="font-size:12px;font-weight:800">ประเภท <span style="color:#ef4444">*</span></label>
            <select id="adjGKind" style="${sel}"><option value="source" ${kind === 'source' ? 'selected' : ''}>ต้นทาง — บอทเก็บเลข</option><option value="dest" ${kind === 'dest' ? 'selected' : ''}>ปลายทาง — Forward ไปทำรายการ</option></select></div>
        </div>
        <label style="font-size:12px;font-weight:800">ชื่อกลุ่ม <span style="color:#ef4444">*</span></label>
        <input id="adjGName" value="${esc(init.name || '')}" placeholder="เช่น Jun88-88OK" autocomplete="off" style="${sel}">
        <label style="font-size:12px;font-weight:800">Chat ID ของกลุ่ม <span style="color:#ef4444">*</span></label>
        <input id="adjGChat" value="${esc(init.chat_id || '')}" placeholder="-1001234567890" autocomplete="off" inputmode="numeric" style="${sel};margin-bottom:0;font-family:ui-monospace,monospace">
        <div style="font-size:11.5px;color:#64748b;margin-top:6px">ตัวเลขขึ้นต้นด้วย <b>-</b> (ส่วนใหญ่เป็น <b>-100…</b>) · บัญชี Telegram ของบอทต้องอยู่ในกลุ่มนี้</div>
      </div>`,
      showCancelButton: true, confirmButtonText: 'บันทึก', cancelButtonText: 'ยกเลิก', focusConfirm: false,
      didOpen: () => { const el = document.getElementById(!init.web ? 'adjGWeb' : init.name ? 'adjGChat' : 'adjGName'); if (el) el.focus(); },
      preConfirm: async () => {
        const val = id => (document.getElementById(id) || {}).value;
        const web = String(val('adjGWeb') || '').trim();
        const k = val('adjGKind') === 'dest' ? 'dest' : 'source';
        const v = checkGroup(val('adjGName'), val('adjGChat'), init.id);
        if (!web) { Swal.showValidationMessage(v.error ? 'กรุณาเลือกเว็บ · ' + v.error : 'กรุณาเลือกเว็บ'); return false; }
        if (v.error) { Swal.showValidationMessage(v.error); return false; }
        let err;
        try { err = await onSave({ ...v, web, kind: k }); } catch (e) { err = (e && e.message) || String(e); }   // เน็ตหลุด ฯลฯ → เตือนในหน้าต่าง ไม่ค้าง
        if (err) { Swal.showValidationMessage('บันทึกไม่สำเร็จ: ' + esc(err)); return false; }
        return true;
      }
    });
  }
  window.adjToggleShift = async function(id) {
    if (!canSettings()) return;
    const k = String(id || '');
    if (!k) return;
    const has = () => _shifts.indexOf(k) >= 0;
    const turnOn = !has();
    if (!await freshConfig()) return;
    const next = turnOn ? (has() ? _shifts : [ ..._shifts, k ]) : _shifts.filter((d => d !== k));
    // ปิดครบทุกกะ = ไม่เลือกเลย = ทุกกะ → กันเข้าใจผิดว่าปิดทั้งระบบ
    if (!turnOn && !next.length) {
      return Swal.fire('ปิดทุกกะไม่ได้', 'ต้องเปิดอย่างน้อย 1 กะ (ไม่เลือกเลย = ทุกกะ)', 'warning');
    }
    const { error } = await appDB.from('settings').upsert({ key: 'adjust_shifts', value: JSON.stringify(next) });
    if (error) return Swal.fire('บันทึกไม่สำเร็จ', esc(error.message), 'error');
    _shifts = next;
    renderSettings();
  };
  window.adjToggleDept = async function(id) {
    if (!canSettings()) return;
    const k = String(id || '').toLowerCase();
    const has = () => _depts.some((d => d.toLowerCase() === k));
    const turnOn = !has();
    if (!await freshConfig()) return;
    const next = turnOn ? (has() ? _depts : [ ..._depts, String(id) ]) : _depts.filter((d => d.toLowerCase() !== k));
    const { error } = await appDB.from('settings').upsert({ key: 'adjust_depts', value: JSON.stringify(next) });
    if (error) return Swal.fire('บันทึกไม่สำเร็จ', esc(error.message), 'error');
    _depts = next;
    renderSettings();
  };
  async function freshConfig() {
    try { await loadConfig(); return true; } catch (e) { Swal.fire('บันทึกไม่สำเร็จ', esc(e.message || e), 'error'); return false; }
  }
  async function savePrefixes(list) {
    const { error } = await appDB.from('settings').upsert({ key: 'adjust_prefixes', value: JSON.stringify(list) });
    if (error) { Swal.fire('บันทึกไม่สำเร็จ', error.message, 'error'); return false; }
    _prefixes = list;
    renderSettings();
    return true;
  }
  window.adjAddPrefix = async function() {
    if (!canSettings()) return;
    const el = $('adjNewPrefix');
    const v = String((el && el.value) || '').trim();
    if (!v) return;
    if (/\s/.test(v)) return Swal.fire('ใช้ไม่ได้', 'ตัวขึ้นต้นห้ามมีเว้นวรรค', 'warning');
    if (!await freshConfig()) return;
    if (_prefixes.includes(v)) { renderSettings(); return Swal.fire('มีแล้ว', `"${esc(v)}" อยู่ในรายการแล้ว`, 'info'); }
    if (await savePrefixes([ ..._prefixes, v ]) && el) el.value = '';
  };
  window.adjDelPrefix = async function(i) {
    if (!canSettings()) return;
    const p = _prefixes[i];
    if (p == null) return;
    const c = await Swal.fire({ title: `ลบตัวขึ้นต้น "${esc(p)}"?`, text: 'บอทจะเลิกเก็บเลขที่ขึ้นต้นแบบนี้ (เลขที่เก็บไว้แล้วยังอยู่)', icon: 'warning', showCancelButton: true, confirmButtonText: 'ลบ', cancelButtonText: 'ยกเลิก' });
    if (c.isConfirmed && await freshConfig()) savePrefixes(_prefixes.filter((x => x !== p)));
  };
  window.adjAddGroup = async function(web, kind) {
    if (!canSettings()) return;
    await groupDialog('เพิ่มกลุ่ม', { web: web || '', kind }, (async v => {
      const { error } = await appDB.from('adjust_groups').insert({ web: v.web, kind: v.kind, name: v.name, chat_id: v.chat_id, active: true });
      return error ? (error.message || String(error)) : null;
    }));
    await reloadSettings();
  };
  window.adjEditGroup = async function(id) {
    if (!canSettings()) return;
    const g = _groups.find((x => x.id === id));
    if (!g) return;
    await groupDialog('แก้ไขกลุ่ม', g, (async v => {
      const { error } = await appDB.from('adjust_groups').update({ web: v.web, kind: v.kind, name: v.name, chat_id: v.chat_id }).eq('id', id);
      return error ? (error.message || String(error)) : null;
    }));
    await reloadSettings();
  };
  // เปิด/ปิดกลุ่ม (ชื่อ/Chat ID แก้ผ่าน adjEditGroup ซึ่งตรวจข้อมูลให้)
  window.adjSaveGroup = async function(id, field, value) {
    if (!canSettings() || field !== 'active') return;
    const { error } = await appDB.from('adjust_groups').update({ active: !!value }).eq('id', id);
    if (error) return Swal.fire('บันทึกไม่สำเร็จ', esc(error.message), 'error');
    await reloadSettings();
  };
  window.adjDelGroup = async function(id) {
    if (!canSettings()) return;
    const g = _groups.find((x => x.id === id));
    const c = await Swal.fire({ title: 'ลบกลุ่มนี้?', text: `${g && g.name || ''} ${g && g.chat_id || ''} — บอทจะเลิกฟังกลุ่มนี้ (เลขที่เก็บไว้แล้วยังอยู่)`, icon: 'warning', showCancelButton: true, confirmButtonText: 'ลบ', cancelButtonText: 'ยกเลิก' });
    if (!c.isConfirmed) return;
    const { error } = await appDB.from('adjust_groups').delete().eq('id', id);
    if (error) return Swal.fire('ลบไม่สำเร็จ', error.message, 'error');
    await reloadSettings();
  };

  // ---------------------------------------------------------------- แท็บ / เริ่มต้น
  window.adjSetTab = function(t) {
    if (t === 'settings' && !canSettings()) t = 'list';
    _tab = t;
    [ 'list', 'settings' ].forEach((x => {
      const v = $('adjView_' + x), b = $('adjTab_' + x);
      if (v) v.classList.toggle('hidden', x !== t);
      if (b) b.classList.toggle('on', x === t);
    }));
    if (t === 'settings') reloadSettings();
  };
  function subscribe() {
    if (typeof appDB === 'undefined' || !appDB.channel) return;
    try { if (_sub) appDB.removeChannel(_sub); } catch (e) {}
    const live = $('adjLive');
    _sub = appDB.channel('adjust-live-' + Date.now().toString(36))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'adjust_refs' }, onRefChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'adjust_groups' }, scheduleReload)
      .subscribe((status => { if (live) live.classList.toggle('on', status === 'SUBSCRIBED'); }));
    if (typeof window.registerPageSubscription === 'function') window.registerPageSubscription(_sub);
  }
  window.initAdjust = async function() {
    const d = $('adjDate');
    if (d && !d.value) d.value = iso(new Date);
    const tb = $('adjTab_settings');
    if (tb) tb.classList.toggle('hidden', !canSettings());
    window.adjSetTab(_tab);
    try { await loadConfig(); } catch (e) {}
    await window.adjReload();
    subscribe();
  };
  window._adjustTest = { filtered, card, activeShifts, dutyFor, normChat, cleanChat, checkGroup, rows: () => _rows, setRows: r => { _rows = r; } };
})();
