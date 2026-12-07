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
    const token = map[BOT_SETTING_KEY] || '';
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

window.exportCaseExcel = async function() {
  if (!_caseData.length) return Swal.fire('แจ้งเตือน', 'ไม่มีข้อมูล', 'warning');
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
  const sites = [...new Set(src.map(siteOf))].sort((a, b) => (a === 'ไม่ระบุเว็บ') - (b === 'ไม่ระบุเว็บ') || a.localeCompare(b));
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
  const list = [...staff.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  const sum = (f) => list.reduce((n, r) => n + f(r), 0);
  const dayTxt = (() => { const [y, m, dd] = String(_caseDate || '').split('-'); return y ? `${+dd}/${+m}/${+y + 543}` : ''; })();
  const S = [];
  S.push([ `สรุปเคสพนักงาน วันที่ ${dayTxt}` ]);
  S.push([]);
  S.push([ 'เคสรวมทั้งหมด', src.length ]);
  S.push([ 'เช็ค / ลบ / ล้างเทิร์น', sum(r => r.chk) ]);
  S.push([ 'ปลดบล็อค', sum(r => r.unb) ]);
  S.push([ 'อื่นๆ (reply)', sum(r => r.oth) ]);
  S.push([ 'จำนวนพนักงาน', list.length ]);
  S.push([]);
  S.push([ 'แยกตามพนักงาน' ]);
  S.push([ 'อันดับ', 'พนักงาน', 'กะ', 'รวม', 'เช็ค/ลบ/ล้าง', 'ปลดบล็อค', 'อื่นๆ', ...sites ]);
  list.forEach((r, i) => S.push([ i + 1, r.name, r.shift, r.total, r.chk, r.unb, r.oth, ...sites.map(st => r.site[st] || 0) ]));
  S.push([ '', 'รวม', '', src.length, sum(r => r.chk), sum(r => r.unb), sum(r => r.oth), ...sites.map(st => sum(r => r.site[st] || 0)) ]);
  S.push([]);
  S.push([ 'แยกตามเว็บ' ]);
  S.push([ 'เว็บ', 'รวม', 'เช็ค/ลบ/ล้าง', 'ปลดบล็อค', 'อื่นๆ', 'จำนวนพนักงานที่รับ' ]);
  sites.forEach(st => {
    const rs = src.filter(d => siteOf(d) === st);
    S.push([ st, rs.length, rs.filter(d => grpOf(d) === 'เช็ค').length, rs.filter(d => grpOf(d) === 'ปลด').length, rs.filter(d => grpOf(d) === 'other').length, new Set(rs.map(d => d.sender_name)).size ]);
  });
  const wsSum = XLSX.utils.aoa_to_sheet(S);
  wsSum['!cols'] = [ { wch: 22 }, { wch: 24 }, { wch: 10 }, { wch: 8 }, { wch: 13 }, { wch: 10 }, { wch: 8 }, ...sites.map(() => ({ wch: 10 })) ];
  wsSum['!merges'] = [ { s: { r: 0, c: 0 }, e: { r: 0, c: 6 } } ];
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [ { wch: 5 }, { wch: 12 }, { wch: 10 }, { wch: 34 }, { wch: 12 }, { wch: 10 }, { wch: 34 }, { wch: 60 } ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, wsSum, 'สรุป');
  XLSX.utils.book_append_sheet(wb, ws, 'รายการเคส');
  XLSX.writeFile(wb, `tg_cases_${_caseDate}.xlsx`);
};

window.loadSummary = async function(silent) {
  const period = document.getElementById('summaryPeriod')?.value || 'month';
  const shiftFilter = document.getElementById('summaryShift')?.value || 'ALL';
  const customDiv = document.getElementById('summaryCustomRange');
  if (customDiv) {
    customDiv.classList.toggle('hidden', period !== 'custom');
    customDiv.style.display = period === 'custom' ? 'flex' : 'none';
  }
  const thNow = new Date(Date.now() + 7 * 60 * 60 * 1e3);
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
    const rows = await window._caseFetchAll((() => appDB.from('tg_case_logs').select('sender_name, case_type, site, full_name, message_text, quoted_text').gte('msg_date', fromDate).lte('msg_date', toDate).order('created_at', {
      ascending: true
    })));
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
