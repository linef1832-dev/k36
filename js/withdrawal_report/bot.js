const BOT_SETTING_KEY = 'tg_bot_token';

const CHATID_SETTING_KEY = 'tg_bot_chatid';

window.toggleTokenVisibility = function() {
  const inp = document.getElementById('botTokenInput');
  const icon = document.getElementById('tokenEyeIcon');
  if (inp.type === 'password') {
    inp.type = 'text';
    icon.textContent = 'visibility_off';
  } else {
    inp.type = 'password';
    icon.textContent = 'visibility';
  }
};

window.openBotSettings = function() {
  switchCaseTab('settings');
};

async function _loadBotStatus() {
  try {
    const {data: data} = await appDB.from('settings').select('key,value').in('key', [ BOT_SETTING_KEY, CHATID_SETTING_KEY ]);
    const map = {};
    (data || []).forEach((r => {
      map[r.key] = r.value;
    }));
    const token = map[BOT_SETTING_KEY] || await window.k36Secret(BOT_SETTING_KEY) || '';
    const chatId = map[CHATID_SETTING_KEY] || '';
    const inp1 = document.getElementById('botTokenInput');
    const inp2 = document.getElementById('botChatIdInput');
    if (inp1 && token) inp1.value = token;
    if (inp2 && chatId) inp2.value = chatId;
    if (token) {
      await _verifyBotToken(token, chatId, false);
    } else {
      _setBotStatusUI(false, null, chatId);
    }
  } catch (e) {
    console.warn('loadBotStatus:', e);
  }
}

window.testBotConnection = async function() {
  const token = (document.getElementById('botTokenInput')?.value || '').trim();
  const chatId = (document.getElementById('botChatIdInput')?.value || '').trim();
  if (!token) return _showTestResult(false, 'กรุณาใส่ Bot Token ก่อน');
  const btn = document.getElementById('btnTestBot');
  btn.innerHTML = `<span class="material-icons text-sm animate-spin">sync</span> กำลังทดสอบ...`;
  btn.disabled = true;
  await _verifyBotToken(token, chatId, true);
  btn.innerHTML = `<span class="material-icons text-sm">wifi_tethering</span> ทดสอบ`;
  btn.disabled = false;
};

async function _verifyBotToken(token, chatId, showResult) {
  try {
    const r = await fetch(`https://api.telegram.org/bot${token}/getMe`);
    const json = await r.json();
    if (!json.ok) throw new Error(json.description || 'Token ไม่ถูกต้อง');
    const bot = json.result;
    _setBotStatusUI(true, bot, chatId);
    if (showResult) _showTestResult(true, `เชื่อมต่อสำเร็จ! ชื่อบอท: ${bot.first_name} (@${bot.username})`);
    return true;
  } catch (e) {
    _setBotStatusUI(false, null, chatId);
    if (showResult) _showTestResult(false, e.message);
    return false;
  }
}

function _setBotStatusUI(connected, botInfo, chatId) {
  const dot = document.getElementById('botStatusDot');
  const txt = document.getElementById('botStatusText');
  const disc = document.getElementById('btnDisconnect');
  if (dot) dot.style.background = connected ? '#10b981' : '#94a3b8';
  if (txt) txt.textContent = connected ? `เชื่อมต่อแล้ว: @${botInfo?.username || '...'}` : 'ยังไม่ได้เชื่อมต่อบอท';
  const sName = document.getElementById('sBot_name');
  const sUser = document.getElementById('sBot_username');
  const sStatus = document.getElementById('sBot_status');
  const sChatId = document.getElementById('sBot_chatid');
  if (sStatus) sStatus.textContent = connected ? '✅ เชื่อมต่อแล้ว' : '❌ ไม่ได้เชื่อมต่อ';
  if (sStatus) sStatus.style.color = connected ? 'var(--k-green-tx)' : 'var(--k-red-tx)';
  if (sName) sName.textContent = botInfo?.first_name || '—';
  if (sUser) sUser.textContent = botInfo ? `@${botInfo.username}` : '—';
  if (sChatId) sChatId.textContent = chatId || '—';
  if (disc) disc.classList.toggle('hidden', !connected);
}

function _showTestResult(ok, msg) {
  const el = document.getElementById('botTestResult');
  if (!el) return;
  el.className = '';
  el.style.cssText = `margin-top:10px;padding:11px 14px;border-radius:12px;font-size:13px;font-weight:800;${ok ? 'background:rgba(16,185,129,.1);color:var(--k-green-tx);border:1px solid rgba(16,185,129,.3)' : 'background:rgba(239,68,68,.1);color:var(--k-red-tx);border:1px solid rgba(239,68,68,.3)'}`;
  el.textContent = (ok ? '✅ ' : '❌ ') + msg;
  el.classList.remove('hidden');
  setTimeout((() => el.classList.add('hidden')), 5e3);
}

window.saveBotSettings = async function() {
  const token = (document.getElementById('botTokenInput')?.value || '').trim();
  const chatId = (document.getElementById('botChatIdInput')?.value || '').trim();
  if (!token) return Swal.fire('แจ้งเตือน', 'กรุณาใส่ Bot Token', 'warning');
  const btn = document.getElementById('btnSaveBot');
  btn.innerHTML = `<span class="material-icons text-sm animate-spin">sync</span> กำลังบันทึก...`;
  btn.disabled = true;
  const ok = await _verifyBotToken(token, chatId, false);
  if (!ok) {
    btn.innerHTML = `<span class="material-icons text-sm">save</span> บันทึกและเชื่อมต่อ`;
    btn.disabled = false;
    return Swal.fire('ผิดพลาด', 'Bot Token ไม่ถูกต้อง — กรุณาตรวจสอบใหม่', 'error');
  }
  try {
    const {error: saveErr} = await appDB.from('settings').upsert([ {
      key: BOT_SETTING_KEY,
      value: token
    }, {
      key: CHATID_SETTING_KEY,
      value: chatId
    } ]);
    if (saveErr) throw saveErr;
    await window.k36Secret(BOT_SETTING_KEY, token);
    const now = (new Date).toLocaleString('th-TH');
    const sSaved = document.getElementById('sBot_saved');
    if (sSaved) sSaved.textContent = now;
    Swal.fire({
      icon: 'success',
      title: 'บันทึกแล้ว',
      text: 'เชื่อมต่อบอทเรียบร้อย',
      timer: 2e3,
      showConfirmButton: false
    });
  } catch (e) {
    Swal.fire('Error', e.message, 'error');
  } finally {
    btn.innerHTML = `<span class="material-icons text-sm">save</span> บันทึกและเชื่อมต่อ`;
    btn.disabled = false;
  }
};

window.disconnectBot = async function() {
  const res = await Swal.fire({
    title: 'ยืนยันการยกเลิก?',
    text: 'จะลบ Token ออกจากระบบ',
    icon: 'warning',
    showCancelButton: true,
    confirmButtonText: 'ยืนยัน',
    cancelButtonText: 'ยกเลิก',
    confirmButtonColor: '#ef4444'
  });
  if (!res.isConfirmed) return;
  const {error: delErr} = await appDB.from('settings').delete().in('key', [ BOT_SETTING_KEY, CHATID_SETTING_KEY ]);
  if (delErr) return Swal.fire('ยกเลิกไม่สำเร็จ', delErr.message, 'error');
  await window.k36Secret(BOT_SETTING_KEY, null);
  document.getElementById('botTokenInput').value = '';
  document.getElementById('botChatIdInput').value = '';
  _setBotStatusUI(false, null, '');
  Swal.fire({
    icon: 'success',
    title: 'ยกเลิกแล้ว',
    timer: 1500,
    showConfirmButton: false
  });
};

window.helpGetChatId = function() {
  Swal.fire({
    title: 'วิธีหา Chat ID',
    html: `\n            <div class="text-left text-sm space-y-3">\n                <p>1. เพิ่ม <strong>@userinfobot</strong> เข้ากลุ่ม</p>\n                <p>2. พิมพ์ <strong>/start</strong> ในกลุ่ม</p>\n                <p>3. บอทจะตอบกลับพร้อม Chat ID (เริ่มด้วย -100...)</p>\n                <hr class="border-slate-600 my-2">\n                <p>หรือใช้วิธีนี้:</p>\n                <p>1. Forward ข้อความจากกลุ่มไปให้ <strong>@getidsbot</strong></p>\n                <p>2. บอทจะบอก Chat ID ให้</p>\n            </div>`,
    confirmButtonText: 'เข้าใจแล้ว',
    background: '#1e293b',
    color: '#e2e8f0'
  });
};

window._caseCanExport = function() {
  return typeof window.hasUserPerm === 'function' && window.hasUserPerm('withdrawal_report_export');
};

window.exportCaseExcel = async function() {
  if (!window._caseCanExport()) { if (typeof _caseExcelVis === 'function') _caseExcelVis(); return; }
  if (!_caseData.length) return Swal.fire('แจ้งเตือน', 'ไม่มีข้อมูล', 'warning');
  // ใช้ xlsx-js-style (เหมือน SheetJS แต่ใส่สี/ตัวหนาได้) · โหลดไม่ได้ → ใช้ SheetJS ธรรมดา (ไม่มีสี)
  if (!window._xlsxStyled) {
    await new Promise((resolve => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/xlsx-js-style@1.2.0/dist/xlsx.bundle.js';
      s.onload = () => { window._xlsxStyled = true; resolve(); };
      s.onerror = () => resolve();
      document.head.appendChild(s);
    }));
  }
  if (typeof XLSX === 'undefined') {
    await new Promise(((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    }));
  }
  // ส่งออกตามที่เห็น (การ์ดประเภท + กะ ที่กดกรองอยู่) และมีวันที่ด้วย
  const src = typeof window._caseVisibleRows === 'function' ? window._caseVisibleRows() : _caseData;
  if (!src.length) return Swal.fire('แจ้งเตือน', 'ไม่มีข้อมูลตามตัวกรองที่เลือก', 'warning');
  const rows = [ [ '#', 'วันที่', 'เวลา', 'พนักงาน', 'ประเภท', 'เว็บ', 'ตอบใคร', 'ข้อความ' ] ];
  src.forEach(((d, i) => {
    const dt = new Date(d.created_at);
    const t = dt.toLocaleTimeString('th-TH', { timeZone: 'Asia/Bangkok' });
    const day = d.msg_date || dt.toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
    rows.push([ i + 1, day, t, d.sender_name, d.case_type || 'reply', d.site || '', d.quoted_from || '', d.message_text || '' ]);
  }));
  // ── ชีตสรุป: ยอดรวม / แยกพนักงาน (รวม + ประเภท + แต่ละเว็บ) / แยกเว็บ ──
  const siteOf = d => String(d.site || '').trim().toUpperCase() || 'ไม่ระบุเว็บ';
  // ลำดับเว็บคงที่ตามที่ใช้งาน · เว็บอื่นต่อท้ายตามตัวอักษร · ไม่ระบุเว็บไว้ท้ายสุด
  const SITE_ORDER = [ 'JUN88', 'MK8', 'VV72', 'BT678', 'TH26', 'K188', 'PG688', 'JL69', 'NM9' ];
  const siteRank = x => x === 'ไม่ระบุเว็บ' ? 999 : (SITE_ORDER.indexOf(x) + 1 || 500);
  const sites = [...new Set([ ...SITE_ORDER, ...src.map(siteOf) ])].sort((a, b) => siteRank(a) - siteRank(b) || a.localeCompare(b)); // ทุกเว็บขึ้นเสมอ แม้วันนั้นไม่มีเคส
  const grpOf = d => typeof _caseGroup === 'function' ? _caseGroup(d) : 'other';
  const shiftOf = d => { try { return _getShift(d.sender_name, d.full_name, _shiftMap) || ''; } catch (e) { return ''; } };
  const staff = new Map();
  src.forEach(d => {
    const k = d.sender_name || '-';
    let r = staff.get(k);
    if (!r) staff.set(k, r = { name: (window._caseDisplayName && window._caseDisplayName(k)) || k, full: k, shift: shiftOf(d), total: 0, chk: 0, unb: 0, oth: 0, site: {} });
    r.total++;
    const g = grpOf(d);
    if (g === 'เช็ค') r.chk++; else if (g === 'ปลด') r.unb++; else r.oth++;
    const st = siteOf(d);
    r.site[st] = (r.site[st] || 0) + 1;
  });
  // ── รายชื่อทุกคนในกะ (แผนก OD / ODQL / ODTT) + วันหยุด/วันลา ของวันที่ดูอยู่ ──
  // ใส่เฉพาะตอนไม่ได้กรองเว็บ/ประเภท (กรองอยู่ = แสดงเฉพาะคนที่มีเคสตามเดิม)
  const noSubFilter = (typeof _caseSite === 'undefined' || !_caseSite || _caseSite === 'ALL') && (typeof _caseType === 'undefined' || !_caseType || _caseType === 'ALL');
  // แผนกของแต่ละคน (จากข้อมูลพนักงาน · ไม่เจอ = ใช้คำนำหน้าชื่อเทเลแกรม) → แยกตาราง OD / ODQL / ODTT
  const OD = new Set([ 'OD', 'ODOL', 'ODQL', 'ODTT' ]);
  const deptOfU = u => window.normDept ? window.normDept(u.department) : String(u.department || '').toUpperCase();
  let allUsers = [];
  try { allUsers = (await window.getUsersCached()) || []; } catch (e) {}
  const userByName = new Map(allUsers.filter(u => u && u.username).map(u => [ String(u.username).trim().toLowerCase(), u ]));
  staff.forEach(r => {
    const u = userByName.get(String(r.name).trim().toLowerCase());
    const pre = String(r.full || '').split('-')[0].trim().toUpperCase();
    r.dept = u ? deptOfU(u) : (OD.has(pre) ? pre : '');
  });
  if (noSubFilter && _caseDate) {
    try {
      const users = allUsers.filter(u => u && u.username && OD.has(deptOfU(u)));
      const { data: lv } = await appDB.from('leave_requests').select('user_id, user_name, reason, status').eq('leave_date', _caseDate);
      const LEAVE_TXT = { X: 'หยุด', TX: 'หยุด', KL: 'ลา', PN: 'ลาพักร้อน', X4: 'ลาครึ่งวัน', KP: 'ขาดงาน' };
      const offOf = new Map();
      (lv || []).forEach(l => {
        if (l.status && !/approv|อนุมัติ/i.test(String(l.status))) return;
        const t = LEAVE_TXT[String(l.reason || '').trim().toUpperCase()];
        if (t) offOf.set(String(l.user_id), t);
      });
      const byName = new Map([...staff.values()].map(r => [ String(r.name).trim().toLowerCase(), r ]));
      const shiftF = typeof _activeShiftFilter !== 'undefined' ? _activeShiftFilter : 'ALL';
      users.forEach(u => {
        const sh = u.allowed_shift && (!window.isShiftId || window.isShiftId(u.allowed_shift)) ? u.allowed_shift : '';
        if (shiftF && shiftF !== 'ALL' && (shiftF === 'ไม่ระบุ' ? sh : sh !== shiftF)) return;
        const key = String(u.username).trim().toLowerCase();
        const off = offOf.get(String(u.id)) || '';
        const r = byName.get(key);
        if (r) { if (off) r.off = off; return; }
        const nr = { name: u.username, full: u.username, shift: sh, dept: deptOfU(u), total: 0, chk: 0, unb: 0, oth: 0, site: {}, off };
        staff.set('__u' + u.id, nr);
        byName.set(key, nr);
      });
    } catch (e) { console.warn('case roster:', e); }
  }
  // ── หน้าที่วันนั้น (จากตารางจัดหน้าที่ duty_roster_<แผนก>_<วันที่>_<กะ>): หลัก = เว็บที่ถูกจัด · รอง = secondary_team ──
  if (_caseDate) {
    try {
      const { data: dr } = await appDB.from('settings').select('key, value').like('key', `duty_roster_%_${_caseDate}_%`);
      const dutyOf = new Map();
      (dr || []).forEach(row => {
        const kDept = String(row.key).slice('duty_roster_'.length).split('_')[0].toUpperCase();
        let roster = {};
        try { roster = typeof row.value === 'string' ? JSON.parse(row.value || '{}') : (row.value || {}); } catch (e) {}
        for (const team in roster) (Array.isArray(roster[team]) ? roster[team] : []).forEach(u => {
          if (!u || !u.username) return;
          const k = kDept + '|' + String(u.username).trim().toLowerCase();
          const d = dutyOf.get(k) || { main: [], sub: [] };
          if (!d.main.includes(team)) d.main.push(team);
          if (u.secondary_team && !d.sub.includes(u.secondary_team)) d.sub.push(u.secondary_team);
          dutyOf.set(k, d);
        });
      });
      staff.forEach(r => {
        // ใช้ตารางจัดหน้าที่ของแผนกตัวเองก่อน (คนเดียวกันไม่ปนข้ามแผนก)
        const nm = String(r.name).trim().toLowerCase();
        const d = dutyOf.get((r.dept || '') + '|' + nm) || [...dutyOf.entries()].find(([ k ]) => k.endsWith('|' + nm))?.[1];
        if (d) { r.dMain = d.main.map(x => String(x).toUpperCase()).join(', '); r.dSub = d.sub.map(x => String(x).toUpperCase()).join(', '); }
      });
    } catch (e) { console.warn('case duty:', e); }
  }
  // เรียง: มีเคส (มากไปน้อย) → ทำงานแต่ไม่ได้รับเคส → หยุด/ลา
  const tier = r => r.total > 0 ? 0 : r.off ? 2 : 1;
  // ในแต่ละกลุ่ม เรียงตามเว็บหลัก (JUN88 → MK8 → VV72 → …) แล้วคนรับเยอะขึ้นก่อน
  const mainRank = r => { const m = String(r.dMain || '').split(',')[0].trim().toUpperCase(); return m ? siteRank(m) : 1000; };
  const list = [...staff.values()].sort((a, b) => tier(a) - tier(b) || mainRank(a) - mainRank(b) || b.total - a.total || a.name.localeCompare(b.name));
  const sum = (f) => list.reduce((n, r) => n + f(r), 0);
  const dayTxt = (() => { const [y, m, dd] = String(_caseDate || '').split('-'); return y ? `${+dd}/${+m}/${+y + 543}` : ''; })();
  const S = [];
  S.push([ `สรุปเคสพนักงาน วันที่ ${dayTxt}` ]);
  S.push([]);
  S.push([ '', 'เคสรวมทั้งหมด', src.length ]);
  S.push([ '', 'เช็ค / ลบ / ล้างเทิร์น', sum(r => r.chk) ]);
  S.push([ '', 'ปลดบล็อค', sum(r => r.unb) ]);
  S.push([ '', 'อื่นๆ (reply)', sum(r => r.oth) ]);
  S.push([ '', 'จำนวนพนักงานที่รับเคส', list.filter(r => r.total > 0).length ]);
  S.push([]);
  // แยกตารางตามกะ (เช้า → กลาง → ดึก → อื่นๆ → ไม่ระบุ) · ในกะเรียงคนรับเยอะสุดขึ้นก่อน · คอลัมน์ "รวม" อยู่ขวาสุด
  const shiftRank = n => /เช้า/.test(n) ? 0 : /กลาง|บ่าย/.test(n) ? 1 : /ดึก/.test(n) ? 2 : n ? 3 : 4;
  const shiftNames = [...new Set(list.map(r => r.shift || ''))].sort((a, b) => shiftRank(a) - shiftRank(b) || a.localeCompare(b));
  const staffHdr = [ 'ลำดับ', 'พนักงาน', 'กะ', 'หลัก', 'รอง', ...sites, 'รวม' ];
  // คนหยุด/ลา (ไม่มีเคส): ช่องตัวเลขทั้งแถวเป็นคำ 'หยุด' / 'ลา' (รวมช่องในการจัดสี)
  const rowOf = (r, i) => r.off && !r.total
    ? [ i + 1, r.name, r.shift, r.dMain || '', r.dSub || '', r.off, ...sites.map(() => '') ]
      : [ i + 1, r.name + (r.off ? ` (${r.off})` : ''), r.shift, r.dMain || '', r.dSub || '', ...sites.map(st => r.site[st] || 0), r.total ];
  const totOf = (label, rs) => [ '', label, '', '', '', ...sites.map(st => rs.reduce((n, r) => n + (r.site[st] || 0), 0)), rs.reduce((n, r) => n + r.total, 0) ];
  const groups = [];
  const deptRank = d => ({ OD: 0, ODOL: 1, ODQL: 2, ODTT: 3 })[d] ?? (d ? 4 : 5);
  const deptNames = [...new Set(list.map(r => r.dept || ''))].sort((a, b) => deptRank(a) - deptRank(b) || a.localeCompare(b));
  deptNames.forEach(dp => shiftNames.forEach(sh => {
    const rs = list.filter(r => (r.shift || '') === sh && (r.dept || '') === dp);
    if (!rs.length) return;
    const label = (dp || 'ไม่ระบุแผนก') + ' ' + (sh ? (/^กะ/.test(sh) ? sh : 'กะ' + sh) : 'ไม่ระบุกะ');
    const g = { sec: S.length, name: sh };
    const nOff = rs.filter(r => r.off && !r.total).length;
    S.push([ `รับเคสเทเลแกรม ${label} — ${rs.length} คน · ${rs.reduce((n, r) => n + r.total, 0)} เคส` + (nOff ? ` · หยุด/ลา ${nOff} คน` : '') ]);
    g.hdr = S.length;
    S.push(staffHdr);
    g.kind = [];
    // เหรียญทอง/เงิน/ทองแดง = 3 คนที่รับเคสมากสุดของกลุ่ม (ไม่ใช่ 3 แถวแรก เพราะเรียงตามเว็บหลัก)
    const top = rs.filter(r => r.total > 0).slice().sort((a, b) => b.total - a.total).slice(0, 3);
    g.medal = [];
    rs.forEach((r, i) => { g.kind.push(r.total ? 'case' : r.off ? 'off' : 'zero'); g.medal.push(top.indexOf(r)); S.push(rowOf(r, i)); });
    g.tot = S.length;
    S.push(totOf(`รวม ${label}`, rs));
    S.push([]);
    groups.push(g);
  }));
  const grandRow = S.length;
  S.push(totOf('รวมทุกกะ', list));
  S.push([]);
  const secSite = S.length;
  S.push([ '', 'แยกตามเว็บ' ]);
  const hdrSite = S.length;
  S.push([ '', 'เว็บ', 'รวม', 'เช็ค/ลบ/ล้าง', 'ปลดบล็อค', 'อื่นๆ', 'จำนวนพนักงานที่รับ' ]);
  sites.forEach(st => {
    const rs = src.filter(d => siteOf(d) === st);
    S.push([ '', st, rs.length, rs.filter(d => grpOf(d) === 'เช็ค').length, rs.filter(d => grpOf(d) === 'ปลด').length, rs.filter(d => grpOf(d) === 'other').length, new Set(rs.map(d => d.sender_name)).size ]);
  });
  const wsSum = XLSX.utils.aoa_to_sheet(S);
  wsSum['!cols'] = [ { wch: 6 }, { wch: 24 }, { wch: 10 }, { wch: 18 }, { wch: 18 }, ...sites.map(() => ({ wch: 10 })), { wch: 9 } ];
  wsSum['!merges'] = [ { s: { r: 0, c: 0 }, e: { r: 0, c: 6 } } ];
  const ws = XLSX.utils.aoa_to_sheet(rows);
  if (window._xlsxStyled) _caseXlsxStyle(wsSum, ws, { S, rows, src, grpOf, nSite: sites.length, sites, groups, grandRow, secSite, hdrSite });
  ws['!cols'] = [ { wch: 5 }, { wch: 12 }, { wch: 10 }, { wch: 34 }, { wch: 12 }, { wch: 10 }, { wch: 34 }, { wch: 60 } ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, wsSum, 'สรุป');
  XLSX.utils.book_append_sheet(wb, ws, 'รายการเคส');
  // ชื่อไฟล์: รับเคสเทเลแกรม 8-12-2026 (+ ตัวกรองที่เลือกอยู่ เช่น กะดึก / JUN88)
  const fx = [];
  try { if (typeof _activeShiftFilter !== 'undefined' && _activeShiftFilter && _activeShiftFilter !== 'ALL') { const sh = typeof window.getShifts === 'function' ? (window.getShifts('withdrawal') || []).find(d => d.id === _activeShiftFilter) : null; const nm = _activeShiftFilter === 'ไม่ระบุ' ? 'ไม่ระบุกะ' : String((sh && (sh.name || sh.short)) || _activeShiftFilter); fx.push(/^กะ/.test(nm) || nm === 'ไม่ระบุกะ' ? nm : 'กะ' + nm); } } catch (e) {}
  try { if (typeof _caseSite !== 'undefined' && _caseSite && _caseSite !== 'ALL') fx.push(_caseSite === 'OTHER' ? 'เว็บอื่นๆ' : _caseSite); } catch (e) {}
  try { if (typeof _caseType !== 'undefined' && _caseType && _caseType !== 'ALL') fx.push(_caseType); } catch (e) {}
  const [fy, fm, fd] = String(_caseDate || '').split('-');
  const fdate = fy ? `${+fd}-${+fm}-${+fy}` : '';
  const fname = [ 'รับเคสเทเลแกรม', fdate, ...fx ].filter(Boolean).join(' ').replace(/[\\/:*?"<>|]/g, '-');
  XLSX.writeFile(wb, `${fname}.xlsx`);
};

// ── สีใน Excel: เขียว = เช็ค/ลบ/ล้าง · ส้ม = ปลดบล็อค · เทา = อื่นๆ · ฟ้า = เว็บ · ม่วง = รวม ──
function _caseXlsxStyle(wsSum, ws, o) {
  const C = { purple: '7C3AED', purpleL: 'EDE9FE', green: '16A34A', greenL: 'DCFCE7', amber: 'D97706', amberL: 'FEF3C7', slate: '64748B', slateL: 'F1F5F9', blue: '2563EB', blueL: 'DBEAFE', dark: '1F2937', zebra: 'F9FAFB', line: 'D1D5DB', gold: 'FDE68A', silver: 'E5E7EB', bronze: 'FED7AA' };
  const bd = { style: 'thin', color: { rgb: C.line } };
  const border = { top: bd, bottom: bd, left: bd, right: bd };
  const st = (fill, color, bold, extra) => Object.assign({ font: { name: 'Tahoma', sz: 11, bold: !!bold, color: { rgb: color || '111827' } }, alignment: { vertical: 'center' }, border }, fill ? { fill: { patternType: 'solid', fgColor: { rgb: fill } } } : {}, extra || {});
  const put = (sh, r, c, style) => {
    const a = XLSX.utils.encode_cell({ r, c });
    if (!sh[a]) sh[a] = { t: 's', v: '' };
    sh[a].s = style;
  };
  const center = { alignment: { horizontal: 'center', vertical: 'center' } };
  // คอลัมน์ตารางพนักงาน: 3 ปลด · 4 อื่นๆ · 5.. เว็บ · สุดท้าย = รวม
  const typeCols = [];
  const firstSite = 5;
  const dutyCols = [ [ 3, '0F766E', 'CCFBF1' ], [ 4, 'BE185D', 'FCE7F3' ] ]; // หลัก = เขียวอมฟ้า · รอง = ชมพู
  const lastCol = firstSite + o.nSite;
  // หัวเรื่อง
  put(wsSum, 0, 0, st(C.purple, 'FFFFFF', true, { font: { name: 'Tahoma', sz: 14, bold: true, color: { rgb: 'FFFFFF' } } }));
  for (let c = 1; c <= 6; c++) put(wsSum, 0, c, st(C.purple, 'FFFFFF', true));
  // การ์ดยอดรวม (แถว 2–6)
  const kpi = [ [ C.purple, C.purpleL ], [ C.green, C.greenL ], [ C.amber, C.amberL ], [ C.slate, C.slateL ], [ C.blue, C.blueL ] ];
  kpi.forEach(([ dk, lt ], i) => {
    put(wsSum, 2 + i, 1, st(dk, 'FFFFFF', true));
    put(wsSum, 2 + i, 2, st(lt, dk, true, { font: { name: 'Tahoma', sz: 13, bold: true, color: { rgb: dk } }, alignment: { horizontal: 'center' } }));
  });
  put(wsSum, o.secSite, 1, { font: { name: 'Tahoma', sz: 12, bold: true, color: { rgb: C.purple } } });
  const totRow = (r, fill, color) => { for (let c = 0; c <= lastCol; c++) put(wsSum, r, c, st(fill, color, true, c > 1 ? center : null)); };
  o.groups.forEach(g => {
    // หัวข้อกะ: แถบเต็มความกว้างตาราง ตัวหนังสือกลาง · สีพาสเทลตามกะ
    const pal = /เช้า/.test(g.name || '') ? [ 'FFE8B8', 'B45309' ] : /กลาง|บ่าย/.test(g.name || '') ? [ 'CDEBFF', '1D4ED8' ] : /ดึก/.test(g.name || '') ? [ 'D3F5C8', '6D28D9' ] : [ 'E5E7EB', '374151' ];
    for (let c = 0; c <= lastCol; c++) put(wsSum, g.sec, c, st(pal[0], pal[1], true, { font: { name: 'Tahoma', sz: 13, bold: true, color: { rgb: pal[1] } }, alignment: { horizontal: 'center', vertical: 'center' } }));
    (wsSum['!merges'] = wsSum['!merges'] || []).push({ s: { r: g.sec, c: 0 }, e: { r: g.sec, c: lastCol } });
    (wsSum['!rows'] = wsSum['!rows'] || [])[g.sec] = { hpt: 24 };
    // หัวตาราง
    for (let c = 0; c <= lastCol; c++) {
      let fill = C.dark;
      typeCols.forEach(([ cc, dk ]) => { if (c === cc) fill = dk; });
      if (c >= firstSite && c < lastCol) fill = C.blue;
      if (c === lastCol) fill = C.purple;
      dutyCols.forEach(([ cc, dk ]) => { if (c === cc) fill = dk; });
      put(wsSum, g.hdr, c, st(fill, 'FFFFFF', true, center));
    }
    // แถวพนักงาน · อันดับ 1–3 ของกะ = ทอง/เงิน/ทองแดง · ไม่ได้รับเคส = แดงทั้งแถว · หยุด/ลา = ช่องรวมเป็นคำ
    for (let r = g.hdr + 1; r < g.tot; r++) {
      const i = r - g.hdr - 1;
      const kind = (g.kind || [])[i] || 'case';
      if (kind === 'zero') {
        for (let c = 0; c <= lastCol; c++) put(wsSum, r, c, st('FECACA', 'B91C1C', true, c === 1 ? null : center));
        // ช่องเว็บที่คนนี้ประจำ (หลัก/รอง) = สีปกติ จะเห็นง่ายว่าอยู่เว็บไหนแต่ไม่ได้รับเคส
        const cellV = c => { const a = wsSum[XLSX.utils.encode_cell({ r, c })]; return a && a.v ? String(a.v) : ''; };
        const mine = (c, clr) => cellV(c).split(',').map(x => x.trim().toUpperCase()).filter(Boolean).forEach(w => {
          const k = (o.sites || []).indexOf(w);
          if (k >= 0) put(wsSum, r, firstSite + k, st('FFFFFF', clr, true, center));
        });
        mine(4, 'BE185D');
        mine(3, '0F766E');
        continue;
      }
      if (kind === 'off') {
        put(wsSum, r, 0, st('F3F4F6', '6B7280', false, center));
        put(wsSum, r, 1, st('F3F4F6', '6B7280', true));
        put(wsSum, r, 2, st('F3F4F6', '6B7280', false, center));
        put(wsSum, r, 3, st('F3F4F6', '6B7280', false, center));
        put(wsSum, r, 4, st('F3F4F6', '6B7280', false, center));
        for (let c = firstSite; c <= lastCol; c++) put(wsSum, r, c, st('E0E7FF', '4338CA', true, center));
        (wsSum['!merges'] = wsSum['!merges'] || []).push({ s: { r, c: firstSite }, e: { r, c: lastCol } });
        continue;
      }
      const z = i % 2 ? C.zebra : null;
      const medal = [ C.gold, C.silver, C.bronze ][(g.medal || [])[i]];
      put(wsSum, r, 0, st(medal || z, '111827', !!medal, center));
      put(wsSum, r, 1, st(z, '111827', true));
      put(wsSum, r, 2, st(z, '374151', false, center));
      dutyCols.forEach(([ c, dk, lt ]) => { const a = wsSum[XLSX.utils.encode_cell({ r, c })]; put(wsSum, r, c, (a && a.v) ? st(lt, dk, true, center) : st(z, '9CA3AF', false, center)); });
      typeCols.forEach(([ c, dk, lt ]) => {
        const a = wsSum[XLSX.utils.encode_cell({ r, c })];
        put(wsSum, r, c, (a && a.v) ? st(lt, dk, true, center) : st(z, '9CA3AF', false, center));
      });
      for (let c = firstSite; c < lastCol; c++) {
        const a = wsSum[XLSX.utils.encode_cell({ r, c })];
        put(wsSum, r, c, (a && a.v) ? st(C.blueL, C.blue, true, center) : st(z, 'D1D5DB', false, center));
      }
      put(wsSum, r, lastCol, st(C.purpleL, C.purple, true, center));
    }
    totRow(g.tot, C.purpleL, C.purple);
  });
  totRow(o.grandRow, C.purple, 'FFFFFF');
  // ตารางเว็บ
  const siteHdr = [ C.blue, C.purple, C.green, C.amber, C.slate, C.dark ];
  siteHdr.forEach((f, c) => put(wsSum, o.hdrSite, c + 1, st(f, 'FFFFFF', true, center)));
  for (let r = o.hdrSite + 1; r < o.S.length; r++) {
    put(wsSum, r, 1, st(C.blueL, C.blue, true));
    put(wsSum, r, 2, st(C.purpleL, C.purple, true, center));
    [ [ 3, C.green, C.greenL ], [ 4, C.amber, C.amberL ], [ 5, C.slate, C.slateL ] ].forEach(([ c, dk, lt ]) => {
      const a = wsSum[XLSX.utils.encode_cell({ r, c })];
      put(wsSum, r, c, (a && a.v) ? st(lt, dk, true, center) : st(null, '9CA3AF', false, center));
    });
    put(wsSum, r, 6, st(null, '374151', false, center));
  }
  (wsSum['!rows'] = wsSum['!rows'] || [])[0] = { hpt: 26 };
  // ชีตรายการเคส: หัวตาราง + สีตามประเภท
  for (let c = 0; c < 8; c++) put(ws, 0, c, st(C.dark, 'FFFFFF', true, center));
  o.src.forEach((d, i) => {
    const r = i + 1;
    const g = o.grpOf(d);
    const [ dk, lt ] = g === 'เช็ค' ? [ C.green, C.greenL ] : g === 'ปลด' ? [ C.amber, C.amberL ] : [ C.slate, C.slateL ];
    const z = i % 2 ? C.zebra : null;
    for (let c = 0; c < 8; c++) put(ws, r, c, st(z, '111827', false, c <= 2 ? center : null));
    put(ws, r, 4, st(lt, dk, true, center));
    if (d.site) put(ws, r, 5, st(C.blueL, C.blue, true, center));
    put(ws, r, 3, st(z, '111827', true));
  });
  ws['!freeze'] = { xSplit: 0, ySplit: 1 };
  ws['!views'] = [ { state: 'frozen', ySplit: 1 } ];
}

window.loadSummary = async function(silent) {
  const period = document.getElementById('summaryPeriod')?.value || 'month';
  const shiftFilter = document.getElementById('summaryShift')?.value || 'ALL';
  const customDiv = document.getElementById('summaryCustomRange');
  if (customDiv) {
    customDiv.classList.toggle('hidden', period !== 'custom');
    customDiv.style.display = period === 'custom' ? 'flex' : 'none';
  }
  const thNow = new Date(Date.now() + 7 * 60 * 60 * 1e3 - 8 * 60 * 60 * 1e3); // วันทำงาน (ก่อน 08:00 = กะดึกของเมื่อวาน)
  const ymd = d => d.toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(d.getTime() + n * 864e5);
  let fromDate, toDate;
  if (period === 'today') {
    fromDate = toDate = ymd(thNow);
  } else if (period === 'yesterday') {
    fromDate = toDate = ymd(addDays(thNow, -1));
  } else if (period === 'week') {
    const day = thNow.getUTCDay() || 7;
    fromDate = ymd(addDays(thNow, -(day - 1)));
    toDate = ymd(thNow);
  } else if (period === 'last_week') {
    const day = thNow.getUTCDay() || 7;
    const mon = addDays(thNow, -(day - 1) - 7);
    fromDate = ymd(mon);
    toDate = ymd(addDays(mon, 6));
  } else if (period === 'month') {
    fromDate = ymd(new Date(Date.UTC(thNow.getUTCFullYear(), thNow.getUTCMonth(), 1)));
    toDate = ymd(thNow);
  } else if (period === 'last_month') {
    fromDate = ymd(new Date(Date.UTC(thNow.getUTCFullYear(), thNow.getUTCMonth() - 1, 1)));
    toDate = ymd(new Date(Date.UTC(thNow.getUTCFullYear(), thNow.getUTCMonth(), 0)));
  } else {
    fromDate = document.getElementById('summaryFrom')?.value;
    toDate = document.getElementById('summaryTo')?.value;
    if (!fromDate || !toDate) return;
  }
  const rangeEl = document.getElementById('summaryDateRange');
  if (rangeEl) rangeEl.textContent = `${fromDate} ถึง ${toDate}`;
  if (!silent) document.getElementById('summaryRanking').innerHTML = `<div class="wr-empty"><span class="material-icons animate-spin">sync</span>กำลังโหลด…</div>`;
  const reqId = window._sumReqId = (window._sumReqId || 0) + 1;
  try {
    const rows = (await window._caseFetchAll((() => appDB.from('tg_case_logs').select('sender_name, case_type, site, full_name, message_text, quoted_text').gte('msg_date', fromDate).lte('msg_date', toDate).order('created_at', {
      ascending: true
    })))).filter((d => window._caseIsOdStaff(d))); // เฉพาะแผนก OD/ODOL/ODTT
    if (reqId !== window._sumReqId) return;
    // การ์ดตัวเลขกรองกะเดียวกับอันดับ (เดิมการ์ดรวมทุกกะ แต่อันดับกรองกะ ยอดไม่ตรงกัน)
    const inShift = shiftFilter === 'ALL' ? rows : rows.filter((d => _getShift(d.sender_name, d.full_name, _shiftMap) === shiftFilter));
    const total = inShift.length;
    const del = inShift.filter((d => _caseGroup(d) === 'เช็ค')).length;
    const unb = inShift.filter((d => _caseGroup(d) === 'ปลด')).length;
    const other = inShift.filter((d => _caseGroup(d) === 'other')).length;
    document.getElementById('sumTotal').textContent = total.toLocaleString();
    document.getElementById('sumDel').textContent = del.toLocaleString();
    document.getElementById('sumUnb').textContent = unb.toLocaleString();
    document.getElementById('sumOther').textContent = other.toLocaleString();
    const counts = {};
    rows.forEach((d => {
      const k = d.sender_name;
      const shift = _getShift(k, d.full_name, _shiftMap);
      if (shiftFilter !== 'ALL' && shift !== shiftFilter) return;
      if (!counts[k]) counts[k] = {
        total: 0,
        "ลบ": 0,
        "เช็ค": 0,
        "ปลด": 0,
        other: 0,
        shift: _getShift(k, d.full_name, _shiftMap),
        display: (() => {
          const m = (k || '').match(/^[^-]+-([^-]+)-/);
          return m ? m[1] : k;
        })()
      };
      counts[k].total++;
      const t = d.case_type || '';
      const grp = _caseGroup(d);
      if (grp === 'เช็ค') counts[k].เช็ค++; else if (grp === 'ปลด') counts[k].ปลด++; else counts[k].other++;
    }));
    const sorted = Object.entries(counts).sort(((a, b) => b[1].total - a[1].total));
    const max = sorted[0]?.[1]?.total || 1;
    const medals = [ '🥇', '🥈', '🥉' ];
    const ranking = document.getElementById('summaryRanking');
    if (sorted.length === 0) {
      ranking.innerHTML = `<div class="wr-empty"><span class="material-icons">inbox</span>ไม่มีข้อมูลในช่วงนี้</div>`;
      return;
    }
    const esc = window.escapeHtml;
    ranking.innerHTML = sorted.map((([name, c], i) => window._caseCardHtml(name, c, i, max, esc, esc, false))).join('');
  } catch (e) {
    if (reqId !== window._sumReqId) return;
    document.getElementById('summaryRanking').innerHTML = `<div class="wr-empty" style="color:var(--k-red-tx)"><span class="material-icons">error_outline</span>${window.escapeHtml(e.message || String(e))}</div>`;
  }
};

document.addEventListener('change', (e => {
  if (e.target?.id === 'summaryPeriod') {
    const show = e.target.value === 'custom';
    const el = document.getElementById('summaryCustomRange');
    if (el) {
      el.classList.toggle('hidden', !show);
      el.style.display = show ? 'flex' : 'none';
    }
  }
}));
