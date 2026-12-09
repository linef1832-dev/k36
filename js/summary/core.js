let pendingSummaryData = [];

let viewMode = 'preview';

let summaryActiveWebFilter = 'ALL';

window.uploadedFileDates = window.uploadedFileDates || new Set;

window.pendingFileNames = window.pendingFileNames || [];

window.availableSummaryDates = [];

window.selectedSummaryDates = window.selectedSummaryDates || new Set;

let summaryRenderTimer;

let summarySubscription = null;

window.loadExcelLibrary = function(callback) {
  if (typeof ExcelJS !== 'undefined') {
    callback();
    return;
  }
  Swal.fire({
    title: 'กำลังโหลดเครื่องมือ Excel...',
    allowOutsideClick: false,
    didOpen: () => Swal.showLoading()
  });
  if (!window._excelLibP) {
    const add = src => new Promise(((res, rej) => {
      const sc = document.createElement('script');
      sc.src = src;
      sc.onload = res;
      sc.onerror = () => rej(new Error('load ' + src));
      document.body.appendChild(sc);
    }));
    window._excelLibP = (window.JSZip ? Promise.resolve() : add('https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js')).then((() => add('https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.3.0/exceljs.min.js'))).catch((e => {
      window._excelLibP = null;
      throw e;
    }));
  }
  window._excelLibP.then((() => {
    Swal.close();
    callback();
  })).catch((() => Swal.fire('โหลดเครื่องมือ Excel ไม่สำเร็จ', 'ตรวจการเชื่อมต่ออินเทอร์เน็ตแล้วลองใหม่อีกครั้ง', 'error')));
};

function smShiftMatch(item, f) {
  if (!f || f === 'ALL') return true;
  if (f === 'UNKNOWN') return item.shift === 'UNKNOWN' || item.shift === 'กะอิสระ' || !item.shift;
  return item.shift === f;
}

// รายชื่อเว็บ + ระบบหลังบ้าน (K36/WG/TCG) มาจาก ตั้งค่าระบบ → รายการเว็บ ที่เดียว
function smWebList() {
  return typeof TEAM_LIST !== 'undefined' ? TEAM_LIST.slice() : [];
}

function smSystemOf(web) {
  const t = window.teamSystem ? window.teamSystem(web) : '';
  return t || 'SYSTEM';
}

function smCustomSystems() {
  const o = {};
  (window.TEAM_DEFS || []).forEach((t => { if (t.system) o[t.name] = t.system; }));
  return o;
}
window.smLoadWebSystems = async function() { smRenderDropLabels(); };

function smRenderDropLabels() {
  const cs = smCustomSystems();
  const SYS_C = { K36: '#60a5fa', WG: '#34d399', TCG: '#f472b6' };
  [ 'K36', 'WG', 'TCG' ].forEach((sys => {
    const el = document.getElementById('smDropWebs_' + sys);
    if (el) {
      const ws = smWebList().filter((w => smSystemOf(w, cs) === sys));
      el.textContent = ws.length ? ws.join(', ') : 'ยังไม่มีเว็บ';
    }
  }));
  const all = document.getElementById('smDropWebs_ALL');
  if (all) all.innerHTML = [ 'K36', 'WG', 'TCG' ].map((sys => {
    const ws = smWebList().filter((w => smSystemOf(w, cs) === sys));
    return ws.length ? `<span style="color:${SYS_C[sys]};font-weight:900">${sys}</span> ${window.escapeHtml(ws.join(', '))}` : '';
  })).filter(Boolean).join(' <span style="opacity:.4">·</span> ') || 'ยังไม่มีเว็บ';
}

function smDetectSystem(rows) {
  // ดูจากหัวตาราง 10 แถวแรก: TCG มีคอลัมน์เฉพาะตัว · K36/WG ใช้ status/approvedby · ไม่รู้ → K36
  for (let r = 0; r < Math.min(10, (rows || []).length); r++) {
    const rc = (rows[r] || []).map((c => String(c).replace(/[\s\r\n]+/g, '').toLowerCase()));
    if (rc.some((c => c.includes('ข้อมูลการอนุมัติครั้งแรก') || c.includes('จำนวนที่จ่ายจริง')))) return { sys: 'TCG', how: 'หัวตารางในไฟล์' };
    if (rc.some((c => c.includes('riskverification') || c.includes('actualw/d') || c.includes('approvedby') || c.includes('ตรวจสอบโดย'))) && rc.some((c => c === 'status' || c === 'สถานะ'))) return { sys: 'K36', how: 'หัวตารางในไฟล์' };
  }
  const wide = (rows || []).slice(0, 10).some((row => (row || []).length >= 32));
  return wide ? { sys: 'K36', how: 'จำนวนคอลัมน์' } : { sys: 'K36', how: 'ค่าเริ่มต้น' };
}

function smWebFromFileName(fileName) {
  const fn = String(fileName || '').toLowerCase().replace(/[\s_\-]+/g, '');
  const webs = smWebList().slice().sort(((a, b) => b.length - a.length));
  const w = webs.find((x => fn.includes(x.toLowerCase().replace(/[\s_\-]+/g, ''))));
  return w ? {
    web: w,
    sys: smSystemOf(w, smCustomSystems())
  } : null;
}

window.getYesterdayDateStr = function(dateStr) {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return '';
  const dt = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]), 12, 0, 0);
  dt.setDate(dt.getDate() - 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
};

window.cleanKeyStr = function(empName, website) {
  let n = (empName || '').toLowerCase().trim();
  let w = (website || '').toLowerCase().trim();
  return `${n}_${w}`;
};

function buildDiffBadge(diffValue, extraClasses = '') {
  if (diffValue > 0) return `<span class="text-emerald-400 font-bold bg-emerald-900/30 px-1.5 py-0.5 rounded flex items-center border border-emerald-800/50 text-[10px] shadow-sm ${extraClasses}"><span class="material-icons text-[10px]">trending_up</span>+${diffValue}</span>`;
  if (diffValue < 0) return `<span class="text-red-400 font-bold bg-red-900/30 px-1.5 py-0.5 rounded flex items-center border border-red-800/50 text-[10px] shadow-sm ${extraClasses}"><span class="material-icons text-[10px]">trending_down</span>${diffValue}</span>`;
  return `<span class="text-gray-400 bg-gray-800 px-2 py-0.5 rounded text-[10px] border border-gray-600 shadow-sm ${extraClasses}">คงที่</span>`;
}

function getTpl(templateId, data = {}) {
  const tpl = document.getElementById(templateId);
  if (!tpl) {
    if (templateId === 'tpl-no-data') return `<div class="sm-noemp"><span class="material-icons">search_off</span>ไม่พบข้อมูลตามเงื่อนไขที่เลือก</div>`;
    if (templateId === 'tpl-emp-not-found') return `<div class="text-center py-10 text-gray-400 font-bold">ไม่พบพนักงานชื่อ "${data.keyword}" ในวันนี้</div>`;
    return '';
  }
  let html = tpl.innerHTML;
  for (const key in data) {
    const val = data[key] !== undefined && data[key] !== null ? data[key] : '';
    html = html.split(`{{${key}}}`).join(val);
  }
  return html;
}

// ===== กะตามเวลาที่ทำรายการจริง (แนวเดียวกับระบบ FT) =====
// ช่วง 'm' = 08:00–19:59 → กะกลางวัน · 'n' = 20:00–07:59 → กะดึก (ช่วงเดียวกับที่ใช้แยกยอด summary_parts)
// ใช้กะจากตั้งค่าระบบ: กะดึก = กะที่ติ๊ก "ข้ามคืน" · กะกลางวัน = กะแรกที่ไม่ข้ามคืน
// ช่วงของแถว: 'm' 08:00–19:59 · 'n' 20:00–07:59 · 'x' ไม่มีเวลา — บวกช่วงส่งงาน 1 ชม.หลังหมดกะตามกะประจำของคน
window.smPartOfRow = function(hour, regularShift) {
  if (hour === null || hour === undefined || isNaN(hour)) return 'x';
  let part = hour >= 8 && hour < 20 ? 'm' : 'n';
  if (window.isShiftId && window.isShiftId(regularShift)) {
    const isNight = !!window.shiftIsNight(regularShift);
    if (isNight && hour >= 8 && hour < 9) part = 'n';
    if (!isNight && hour >= 20 && hour < 21) part = 'm';
  }
  return part;
};
window.smShiftByPart = function(part) {
  if (part !== 'm' && part !== 'n') return null;
  const all = window.getShifts ? window.getShifts() : [];
  const night = all.find((d => d.night)), day = all.find((d => !d.night));
  const d = part === 'n' ? night : day;
  return d ? d.id : null;
};
// รวมกะของ คน|เว็บ จาก snapshot (นับตามช่วงเวลาที่ทำรายการ ส่วนใหญ่อยู่ช่วงไหนนับกะนั้น) — บันทึกไว้ตอนอัป จึงไม่เปลี่ยนตามเมื่อสลับกะภายหลัง
window.smShiftFromParts = function(parts) {
  const tally = {};
  Object.entries(parts || {}).forEach((([pt, box]) => {
    if (pt !== 'm' && pt !== 'n') return;
    Object.entries(box || {}).forEach((([k, o]) => {
      const t = tally[k] = tally[k] || { m: 0, n: 0 };
      t[pt] += Number(o && o.count) || 0;
    }));
  }));
  const out = {};
  Object.entries(tally).forEach((([k, t]) => {
    if (!t.m && !t.n) return;
    const sh = window.smShiftByPart(t.n > t.m ? 'n' : 'm');
    if (sh) out[k] = sh;
  }));
  return out;
};

window.summaryShiftOf = function(r, empKey, realUser, schMap, partShift) {
  // 1) กะตามเวลาที่ทำรายการ (จาก snapshot ตอนอัป) — ชนะทุกอย่าง สลับกะทีหลังยอดเก่าไม่ย้าย
  const byTime = partShift && partShift[`${empKey}|${String(r.website || '').trim().toLowerCase()}`];
  if (byTime) return window.normalizeShiftName(byTime);
  const booked = schMap && schMap[`${r.date}_${empKey}`];
  let sh = booked;
  if (!sh && realUser && realUser.allowed_shift) {
    const raw = String(realUser.allowed_shift).trim().toLowerCase();
    if (raw && raw !== 'all' && raw !== 'กะอิสระ' && raw !== 'อิสระ') sh = realUser.allowed_shift;
  }
  if (!sh) sh = realUser && realUser.allowed_shift || (typeof getShiftFromName === 'function' ? getShiftFromName(r.employee_name) : 'UNKNOWN');
  return window.normalizeShiftName(sh);
};

window.normalizeShiftName = function(shift) {
  const raw = String(shift || '').trim();
  if (window.isShiftId && window.isShiftId(raw)) return raw;
  let s = raw.replace(/^กะ/, '');
  if (s === 'อิสระ' || s === 'all' || s === '') return 'กะอิสระ';
  const hit = (window.getShifts ? window.getShifts() : []).find((d => d.short === s || d.label === raw));
  if (hit) return hit.id;
  if (window.isShiftId && window.isShiftId('กะ' + s)) return 'กะ' + s;
  return 'UNKNOWN';
};
// เดากะจากข้อความ (ชื่อพนักงาน/คอลัมน์) ตามชื่อย่อของกะที่มีในระบบ
window.smGuessShift = function(text) {
  const t = String(text || '');
  const hit = (window.getShifts ? window.getShifts() : []).find((d => d.short && t.includes(d.short)));
  return hit ? hit.id : 'UNKNOWN';
};

const SHIFT_BADGE_FIXED = {
  'กะอิสระ': { text: 'อิสระ', colorClass: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/50' },
  all: { text: 'อิสระ', colorClass: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/50' }
};
function smBadgeStyle(shift) {
  if (SHIFT_BADGE_FIXED[shift]) return SHIFT_BADGE_FIXED[shift];
  const d = window.getShiftById ? window.getShiftById(shift) : null;
  if (!d) return null;
  const tc = window.shiftTextClass(shift);
  const map = { 'text-orange-500': 'bg-orange-500/20 text-orange-400 border-orange-500/50', 'text-blue-500': 'bg-blue-500/20 text-blue-400 border-blue-500/50', 'text-purple-500': 'bg-purple-500/20 text-purple-400 border-purple-500/50' };
  return { text: d.short, colorClass: map[tc] || '', style: map[tc] ? '' : `background:${d.color}22;color:${d.color};border-color:${d.color}80` };
}

window.getShiftBadgeHtml = function(shift) {
  const style = smBadgeStyle(shift) || {
    text: 'ไม่ระบุ',
    colorClass: 'bg-slate-500/20 text-slate-400 border-slate-500/50'
  };
  return `<span class="text-[10px] ${style.colorClass} border px-1.5 py-0.5 rounded shadow-sm ml-2"${style.style ? ` style="${style.style}"` : ''}>${style.text}</span>`;
};

let _summaryDatesCacheTs = 0;

const _SUMMARY_DATES_TTL = 5 * 60 * 1e3;

window.initSummaryDate = async function() {
  if (typeof window.getUsersCached === 'function') {
    const users = await window.getUsersCached();
    if (users && users.length > 0) {
      window.GLOBAL_USER_LIST = users;
      window.invalidateSummaryUserCache?.();
    }
  }
  if (pendingSummaryData && pendingSummaryData.length > 0) {
    if (typeof window.renderSummaryDashboard === 'function') window.renderSummaryDashboard();
    if (typeof window.fetchLeaderboardData === 'function') window.fetchLeaderboardData();
    return;
  }
  Swal.fire({
    title: 'กำลังเตรียมข้อมูลสรุปยอด...',
    allowOutsideClick: false,
    didOpen: () => Swal.showLoading()
  });
  try {
    const dateInput = document.getElementById('summaryDateFilter');
    if (dateInput && !dateInput.value) {
      const today = new Date;
      const offset = today.getTimezoneOffset() * 6e4;
      dateInput.value = new Date(today - offset).toISOString().split('T')[0];
    }
    const now = Date.now();
    const initFetches = [ loadWebLogos(), window.smLoadWebSystems() ];
    if (typeof fetchAvailableDates === 'function' && now - _summaryDatesCacheTs > _SUMMARY_DATES_TTL) {
      initFetches.push(fetchAvailableDates().then((() => {
        _summaryDatesCacheTs = Date.now();
      })));
    } else if (typeof fetchAvailableDates === 'function' && window.availableSummaryDates?.length > 0) {
      if (typeof window.renderDateSelector === 'function') window.renderDateSelector();
    }
    await Promise.all(initFetches);
    await window.fetchHistoricalSummary(true);
    if (typeof window.subscribeSummaryChanges === 'function') window.subscribeSummaryChanges();
  } catch (e) {
    console.error("Init Summary Error:", e);
  } finally {
    Swal.close();
  }
};

window.subscribeSummaryChanges = function() {
  if (!window.appDB) return;
  if (summarySubscription) window.appDB.removeChannel(summarySubscription);
  summarySubscription = window.appDB.channel('summary-updates').on('broadcast', {
    event: 'force_summary_reload'
  }, (async payload => {
    const currentDate = document.getElementById('summaryDateFilter') ? document.getElementById('summaryDateFilter').value : '';
    if (viewMode === 'history' && payload?.payload?.date === currentDate) {
      await window.fetchHistoricalSummary(true);
    }
  })).subscribe();
  if (typeof window.registerPageSubscription === 'function') window.registerPageSubscription(summarySubscription);
};

window.loadWebLogos = async function() {
  try {
    const {data: data} = await (window.cachedQuery ? window.cachedQuery('sum_logos', (() => appDB.from('settings').select('value').eq('key', 'summary_web_logos').single()), 3e5) : appDB.from('settings').select('value').eq('key', 'summary_web_logos').single());
    if (data && data.value) {
      window.summaryWebLogos = JSON.parse(data.value);
      if (typeof SETTINGS !== 'undefined') SETTINGS['summary_web_logos'] = data.value;
    } else window.summaryWebLogos = {};
  } catch (e) {
    window.summaryWebLogos = {};
  }
};

window.fetchAvailableDates = async function(forceRender = false) {
  try {
    const load = async () => {
      const seen = new Set;
      for (let page = 0; page < 8 && seen.size < 16; page++) {
        const {data: data, error: error} = await appDB.from('transaction_daily_summary').select('date').order('date', {
          ascending: false
        }).range(page * 1e3, page * 1e3 + 999);
        if (error) throw error;
        (data || []).forEach((r => seen.add(r.date)));
        if (!data || data.length < 1e3) break;
      }
      return {
        data: [ ...seen ].slice(0, 15).map((date => ({
          date: date
        })))
      };
    };
    const {data: data} = await (window.cachedQuery ? window.cachedQuery('sum_dates15', load, 6e4) : load());
    if (data) {
      window.availableSummaryDates = data.map((item => item.date));
      if (forceRender || !pendingSummaryData || pendingSummaryData.length === 0) window.renderSummaryDashboard(); else window.renderDateSelector && window.renderDateSelector();
    }
  } catch (e) {
    console.error("Fetch dates error:", e);
  }
};

let summaryUserCacheMap = null;

let summarySortedUserCache = null;

let summaryUserCacheRef = null;

window.invalidateSummaryUserCache = function() {
  summaryUserCacheMap = null;
  summarySortedUserCache = null;
  summaryUserCacheRef = null;
};

window.refreshUserListForSummary = async function() {
  if (typeof window.getUsersCached === 'function') {
    const users = await window.getUsersCached();
    if (users && users.length > 0) window.GLOBAL_USER_LIST = users;
  } else if (typeof appDB !== 'undefined') {
    try {
      const {data: data, error: error} = await appDB.from('users').select('*');
      if (!error && data && data.length > 0) window.GLOBAL_USER_LIST = data;
    } catch (e) {
      console.warn('[Summary] fallback fetch users failed:', e);
    }
  }
  window.invalidateSummaryUserCache?.();
};

function buildSummaryUserCache() {
  if (!window.GLOBAL_USER_LIST || window.GLOBAL_USER_LIST.length === 0) return;
  summaryUserCacheMap = new Map;
  window.GLOBAL_USER_LIST.forEach((u => {
    const dbName = String(u.username || '').toLowerCase().trim();
    summaryUserCacheMap.set(dbName, u);
  }));
  summarySortedUserCache = [ ...window.GLOBAL_USER_LIST ].sort(((a, b) => (b.username || '').length - (a.username || '').length));
  summaryUserCacheRef = window.GLOBAL_USER_LIST;
}

function getShiftFromName(name) {
  const searchName = String(name || '').toLowerCase().trim();
  if (!searchName) return 'UNKNOWN';
  if (window.GLOBAL_USER_LIST && window.GLOBAL_USER_LIST.length > 0) {
    if (!summaryUserCacheMap || summaryUserCacheMap.size !== window.GLOBAL_USER_LIST.length || summaryUserCacheRef !== window.GLOBAL_USER_LIST) {
      buildSummaryUserCache();
    }
    let foundUser = summaryUserCacheMap.get(searchName);
    if (!foundUser) {
      foundUser = summarySortedUserCache.find((u => {
        const dbName = String(u.username || '').toLowerCase().trim();
        return dbName.length >= 3 && searchName.startsWith(dbName) || searchName.length >= 3 && dbName.startsWith(searchName);
      }));
    }
    if (foundUser) {
      return window.normalizeShiftName(foundUser.allowed_shift);
    }
  }
  return window.smGuessShift(searchName);
}

function parseAmount(val) {
  if (!val) return 0;
  if (typeof val === 'number') return val;
  let cleanVal = String(val).replace(/[^0-9.-]+/g, '');
  return parseFloat(cleanVal) || 0;
}

// ตัวย่อเว็บมาจาก ตั้งค่าระบบ → รายการเว็บ (ช่อง "ตัวย่อ") · เว็บที่ยังไม่ตั้งใช้ค่าเดิมที่เคยฝังในโค้ด
function smBrandAliases() { return window.teamAliasMap ? window.teamAliasMap() : {}; }

function matchBrandToWeb(rawWeb) {
  if (!rawWeb) return '';
  const normalized = String(rawWeb).trim().toLowerCase().replace(/[\s_\-]+/g, '');
  if (!normalized) return '';
  // ชื่อเว็บจากตั้งค่าระบบ → รายการเว็บ ตรงตัวก่อน
  const _reg = (typeof TEAM_LIST !== 'undefined' ? TEAM_LIST : []).find((n => n.toLowerCase().replace(/[\s_\-]+/g, '') === normalized));
  if (_reg) return _reg;
  const BRAND_ALIASES = smBrandAliases();
  for (const [webCode, aliases] of Object.entries(BRAND_ALIASES)) {
    for (const alias of aliases) {
      const normAlias = alias.replace(/[\s_\-]+/g, '');
      if (normalized === normAlias) return webCode;
    }
  }
  for (const [webCode, aliases] of Object.entries(BRAND_ALIASES)) {
    for (const alias of aliases) {
      const normAlias = alias.replace(/[\s_\-]+/g, '');
      if (normAlias.length < 2) continue;
      // ตัวย่อสั้น (≤3 ตัว) ต้องขึ้นต้นเท่านั้น กันชนกลางคำ · ตัวย่อยาวอยู่ตรงไหนก็ได้
      if (normalized.startsWith(normAlias) || (normAlias.length > 3 && normalized.includes(normAlias))) return webCode;
    }
  }
  return '';
}

window.clearSummaryData = async function() {
  pendingSummaryData = [];
  viewMode = 'preview';
  if (window.uploadedFileDates) window.uploadedFileDates.clear();
  window.pendingFileNames = [];
  if (window._smFileSigs) window._smFileSigs.clear();
  if (window.selectedSummaryDates) window.selectedSummaryDates.clear();
  const dateFilter = document.getElementById('summaryDateFilter');
  if (dateFilter) dateFilter.value = '';
  const dateSpan = document.getElementById('summaryFileDates');
  if (dateSpan) {
    dateSpan.innerText = '-';
    dateSpan.className = "text-sky-500";
  }
  const lbMode = document.getElementById('leaderboardMode');
  if (lbMode) lbMode.value = 'monthly';
  summaryActiveWebFilter = 'ALL';
  if (typeof fetchAvailableDates === 'function') await fetchAvailableDates(true); else renderSummaryDashboard();
  if (typeof fetchLeaderboardData === 'function') fetchLeaderboardData();
};

window.toggleSummaryWebFilter = function(webName) {
  if (summaryActiveWebFilter === webName) summaryActiveWebFilter = 'ALL'; else summaryActiveWebFilter = webName;
  renderSummaryDashboard();
};

window.filterSummaryLeaderboard = function() {
  const term = document.getElementById('leaderboardSearch') ? document.getElementById('leaderboardSearch').value.toLowerCase() : '';
  const items = document.querySelectorAll('.leaderboard-item');
  items.forEach(((item, index) => {
    const name = item.getAttribute('data-name').toLowerCase();
    if (term === '') {
      if (index < 10) {
        item.style.display = 'flex';
      } else {
        item.style.display = 'none';
      }
    } else {
      if (name.includes(term)) {
        item.style.display = 'flex';
      } else {
        item.style.display = 'none';
      }
    }
  }));
};

window.handleDragOverExcel = function(e) {
  e.preventDefault();
  e.stopPropagation();
  e.currentTarget.classList.add('scale-[1.03]', 'bg-slate-100', 'dark:bg-slate-700');
};

window.handleDragLeaveExcel = function(e) {
  e.preventDefault();
  e.stopPropagation();
  e.currentTarget.classList.remove('scale-[1.03]', 'bg-slate-100', 'dark:bg-slate-700');
};

window.handleDropExcel = function(e, systemName) {
  e.preventDefault();
  e.stopPropagation();
  e.currentTarget.classList.remove('scale-[1.03]', 'bg-slate-100', 'dark:bg-slate-700');
  if (e.dataTransfer && e.dataTransfer.files.length > 0) window.processExcelUpload(e, systemName);
};

// ต่างกันไม่เกิน 1 ตัวอักษร (แทน/เพิ่ม/ขาด 1 ตัว) — ใช้จับชื่อที่สะกดพลาดในไฟล์
function smWithin1Edit(a, b) {
  if (a === b) return true;
  const la = a.length, lb = b.length;
  if (Math.abs(la - lb) > 1) return false;
  let i = 0, j = 0, diff = 0;
  while (i < la && j < lb) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++diff > 1) return false;
    if (la > lb) i++; else if (lb > la) j++; else { i++; j++; }
  }
  return diff + (la - i) + (lb - j) <= 1;
}

// ทางสำรองเมื่อหาชื่อไม่เจอ (ผลจะขึ้นเป็น "ระบบเดา" ให้ตรวจก่อนบันทึกเสมอ)
//  1) ชื่อในระบบ ≥ 4 ตัวที่อยู่ในยูสเต็มของไฟล์ เช่น odoldomonicvv72 มีรหัสเว็บ/ตัวเลขต่อท้ายแปลก ๆ → เลือกชื่อยาวสุด ต้องมีคนเดียว
//  2) ชื่อ ≥ 5 ตัวที่สะกดต่างจากชื่อในระบบแค่ 1 ตัว ต้องมีคนเดียว
function smResolveLoose(n, raw) {
  const list = summarySortedUserCache || [];
  const r = String(raw || '').toLowerCase().replace(/[\s_\-.]+/g, '');
  if (r) {
    const hits = list.filter((u => { const db = String(u.username || '').toLowerCase().trim(); return db.length >= 4 && r.includes(db); }));
    if (hits.length) {
      const L = Math.max(...hits.map((u => String(u.username).trim().length)));
      const top = hits.filter((u => String(u.username).trim().length === L));
      if (top.length === 1) return top[0];
    }
  }
  if (n && n.length >= 5) {
    const near = list.filter((u => { const db = String(u.username || '').toLowerCase().trim(); return db.length >= 4 && smWithin1Edit(n, db); }));
    if (near.length === 1) return near[0];
  }
  return null;
}

function smResolveEmp(name, base, raw) {
  if (!window.GLOBAL_USER_LIST || window.GLOBAL_USER_LIST.length === 0) return {
    user: null,
    how: 'nolist'
  };
  if (!summaryUserCacheMap || summaryUserCacheMap.size !== window.GLOBAL_USER_LIST.length || summaryUserCacheRef !== window.GLOBAL_USER_LIST) buildSummaryUserCache();
  const n = String(name || '').toLowerCase().trim();
  const b = String(base || '').toLowerCase().trim().replace(/(\d+|vv)$/i, '');
  if (!n) return {
    user: null,
    how: 'none'
  };
  if (summaryUserCacheMap.has(n)) return {
    user: summaryUserCacheMap.get(n),
    how: 'exact'
  };
  if (b && b !== n && summaryUserCacheMap.has(b)) return {
    user: summaryUserCacheMap.get(b),
    how: 'exact'
  };
  if (/^[man]/.test(n) && summaryUserCacheMap.has(n.substring(1))) return {
    user: summaryUserCacheMap.get(n.substring(1)),
    how: 'strip1'
  };
  if (n.length < 3) {
    const lo = smResolveLoose(n, raw);
    return lo ? { user: lo, how: 'fuzzy' } : { user: null, how: 'none' };
  }
  const cands = summarySortedUserCache.filter((u => {
    const db = String(u.username || '').toLowerCase().trim();
    return db.length >= 3 && (n.startsWith(db) || db.startsWith(n));
  }));
  if (cands.length === 1) return {
    user: cands[0],
    how: 'fuzzy'
  };
  if (cands.length > 1) {
    const pre = cands.filter((u => n.startsWith(String(u.username || '').toLowerCase().trim())));
    if (pre.length) {
      const L = Math.max(...pre.map((u => String(u.username).length)));
      const top = pre.filter((u => String(u.username).length === L));
      if (top.length === 1) return {
        user: top[0],
        how: 'fuzzy'
      };
    }
    return {
      user: null,
      how: 'ambiguous',
      cands: cands.map((u => u.username))
    };
  }
  const lo = smResolveLoose(n, raw);
  if (lo) return {
    user: lo,
    how: 'fuzzy'
  };
  return {
    user: null,
    how: 'none'
  };
}

function smParseWhen(cells) {
  const pad = x => String(x).padStart(2, '0');
  const to24 = (h, ap) => {
    if (!ap) return h;
    const pm = /p/i.test(ap);
    if (h === 12) return pm ? 12 : 0;
    return pm ? h + 12 : h;
  };
  let dateOnly = null, timeOnly = null;
  for (const c of cells || []) {
    const s = String(c == null ? '' : c).trim();
    if (!s) continue;
    let y = 0, mo = 0, d = 0, h = null;
    let m = s.match(/(?<!\d)(20\d\d)-(\d{1,2})-(\d{1,2})(?!\d)(?!-\d)(?:[ T]+(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?\s*([AaPp][Mm])?)?/);
    if (m) {
      y = +m[1];
      mo = +m[2];
      d = +m[3];
      if (m[4] !== undefined) h = to24(+m[4], m[6]);
    } else {
      m = s.match(/(?<!\d)(\d{1,2})[\/.](\d{1,2})[\/.]((?:20|25)\d\d)(?!\d)(?:[ ,T]+(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm])?)?/);
      if (m) {
        const p1 = +m[1], p2 = +m[2];
        y = +m[3];
        if (y > 2400) y -= 543;
        mo = p2 > 12 ? p1 : p2;
        d = p2 > 12 ? p2 : p1;
        if (m[4] !== undefined) h = to24(+m[4], m[6]);
      }
    }
    if (m) {
      if (mo < 1 || mo > 12 || d < 1 || d > 31) continue;
      const ds = `${y}-${pad(mo)}-${pad(d)}`;
      if (h !== null && h < 24) return {
        date: ds,
        hour: h
      };
      if (!dateOnly) dateOnly = ds;
      continue;
    }
    if (timeOnly === null) {
      const t = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm])?$/);
      if (t) {
        const h2 = to24(+t[1], t[3]);
        if (h2 < 24) timeOnly = h2;
      }
    }
  }
  return {
    date: dateOnly,
    hour: dateOnly ? timeOnly : null
  };
}

function smNoteIssue(kind, raw, mapped, web) {
  if (!window._smMapIssues) window._smMapIssues = new Map;
  const k = `${kind}\u0001${raw}\u0001${mapped}\u0001${web}`;
  const o = window._smMapIssues.get(k) || {
    kind: kind,
    raw: raw,
    mapped: mapped,
    web: web,
    n: 0
  };
  o.n++;
  window._smMapIssues.set(k, o);
}

// ใช้กติกาจับคู่ชื่อชุดเดียวกับตอนอัปโหลด (ตรง → ตัดตัวแรก → ใกล้เคียงแบบไม่กำกวม) จะได้ไม่เพี้ยนระหว่างหน้าอัปโหลดกับหน้าย้อนหลัง
function getRealDbUser(rawName) {
  const r = smResolveEmp(rawName, rawName);
  return r && r.user || null;
}

window.processExcelUpload = async function(event, fallbackSystemName) {
  let files = [];
  if (event.dataTransfer && event.dataTransfer.files.length > 0) files = Array.from(event.dataTransfer.files); else if (event.target && event.target.files.length > 0) files = Array.from(event.target.files);
  if (files.length === 0) return;
  if (typeof window.refreshUserListForSummary === 'function') {
    await window.refreshUserListForSummary();
  } else if (typeof fetchUsers === 'function') {
    try {
      await fetchUsers(true);
    } catch (e) {
      console.warn('fetchUsers refresh failed', e);
    }
  }
  window._smFresh = false;
  if (viewMode === 'preview' && pendingSummaryData.length) {
    const ds = [ ...new Set(pendingSummaryData.map((x => x.date)).filter(Boolean)) ].sort().map((d => {
      const [y, m, dd] = String(d).split('-');
      return `${+dd}/${+m}/${+y + 543}`;
    }));
    const ask = await Swal.fire({
      icon: 'question',
      title: 'มีข้อมูลที่อัปไว้แต่ยังไม่บันทึก',
      html: `ยอดวันที่ <b>${ds.join(', ') || '-'}</b> ยังค้างอยู่ในหน้านี้<br><span style="font-size:12px;opacity:.8">ถ้ารวมกัน ยอดที่แสดงจะปนกับไฟล์ใหม่</span>`,
      showDenyButton: true,
      showCancelButton: true,
      confirmButtonText: 'ล้างแล้วเริ่มใหม่',
      denyButtonText: 'รวมกับไฟล์ใหม่',
      cancelButtonText: 'ยกเลิก',
      confirmButtonColor: '#0ea5e9',
      denyButtonColor: '#64748b'
    });
    if (ask.isDismissed) {
      if (event.target && event.target.value) event.target.value = '';
      return;
    }
    window._smFresh = !!ask.isConfirmed;
  }
  window.loadExcelLibrary((async () => {
    Swal.fire({
      title: `กำลังประมวลผล ${files.length} ไฟล์...`,
      html: 'ระบบกำลังดึงข้อมูลและคัดกรองกะของพนักงาน...',
      allowOutsideClick: false,
      didOpen: () => Swal.showLoading()
    });
    try {
      let totalExtracted = 0;
      let skippedFiles = [];
      let errorFiles = [];
      window._unknownTcgBrands = new Set;
      window._smMapIssues = new Map;
      window._smFileSys = [];
      if (viewMode !== 'preview' || window._smFresh) {
        window._smFresh = false;
        pendingSummaryData = [];
        viewMode = 'preview';
        summaryActiveWebFilter = 'ALL';
        window.uploadedFileDates.clear();
        window.pendingFileNames = [];
        if (window._smFileSigs) window._smFileSigs.clear();
        if (window.selectedSummaryDates) window.selectedSummaryDates.clear();
      }
      const customSystemsAll = smCustomSystems();
      const pendingIdx = new Map(pendingSummaryData.map(((p, i) => [ `${p.date}|${String(p.empName).toLowerCase()}|${String(p.website).toLowerCase()}`, i ])));
      for (let fIndex = 0; fIndex < files.length; fIndex++) {
        let file = files[fIndex];
        const fileName = file.name.toLowerCase();
        Swal.update({
          html: `กำลังวิเคราะห์ไฟล์ที่ ${fIndex + 1}/${files.length}<br><b class="text-sky-500">${file.name}</b>`
        });
        if (!fileName.endsWith('.csv') && !fileName.endsWith('.xlsx')) {
          skippedFiles.push(`${file.name} (ไม่ใช่ไฟล์ Excel/CSV)`);
          continue;
        }
        const fileSig = `${fileName}|${file.size}|${file.lastModified || 0}`;
        window._smFileSigs = window._smFileSigs || new Set;
        if (window._smFileSigs.has(fileSig)) {
          skippedFiles.push(`${file.name} (ไฟล์เดิม ซ้ำในรอบนี้)`);
          continue;
        }
        window._smFileSigs.add(fileSig);
        if (!window.pendingFileNames.includes(fileName)) window.pendingFileNames.push(fileName);
        let fileSystem = fallbackSystemName || '';
        let fileSysHow = fallbackSystemName ? 'ช่องที่เลือก' : '';
        const fileWeb = smWebFromFileName(fileName);
        if (!fileSystem && fileWeb && [ 'K36', 'WG', 'TCG' ].includes(fileWeb.sys)) {
          fileSystem = fileWeb.sys;
          fileSysHow = 'ชื่อไฟล์ (' + fileWeb.web + ')';
        }
        try {
          let parsedRowsData = [];
          if (fileName.endsWith('.csv')) {
            const text = await file.text();
            const parseCSV = str => {
              const rows = [];
              let currentRow = [];
              let currentCell = '';
              let inQuotes = false;
              for (let i = 0; i < str.length; i++) {
                let cc = str[i], nc = str[i + 1];
                if (cc === '"' && inQuotes && nc === '"') {
                  currentCell += '"';
                  i++;
                } else if (cc === '"') {
                  inQuotes = !inQuotes;
                } else if (cc === ',' && !inQuotes) {
                  currentRow.push(currentCell.trim());
                  currentCell = '';
                } else if ((cc === '\n' || cc === '\r') && !inQuotes) {
                  if (cc === '\r' && nc === '\n') i++;
                  currentRow.push(currentCell.trim());
                  if (currentRow.some((v => v !== ''))) rows.push(currentRow);
                  currentRow = [];
                  currentCell = '';
                } else {
                  currentCell += cc;
                }
              }
              if (currentCell !== '' || currentRow.length > 0) {
                currentRow.push(currentCell.trim());
                if (currentRow.some((v => v !== ''))) rows.push(currentRow);
              }
              return rows;
            };
            parsedRowsData = parseCSV(text);
          } else {
            const wb = new ExcelJS.Workbook;
            const buffer = await file.arrayBuffer();
            await wb.xlsx.load(buffer);
            const ws = wb.worksheets[0];
            ws.eachRow(((row, rowNumber) => {
              let cols = [];
              row.eachCell({
                includeEmpty: true
              }, ((cell, colNumber) => {
                let val = cell.value;
                if (val && typeof val === 'object' && Array.isArray(val.richText)) val = val.richText.map((t => t.text || '')).join(''); else if (val && typeof val === 'object' && val.text) val = val.text; else if (val && typeof val === 'object' && 'result' in val) val = val.result;
                if (val && val instanceof Date && !isNaN(val)) {
                  const iso = val.toISOString();
                  val = `${iso.split('T')[0]} ${iso.split('T')[1].split('.')[0]}`;
                }
                cols[colNumber - 1] = String(val || '');
              }));
              for (let i = 0; i < cols.length; i++) {
                if (cols[i] === undefined) cols[i] = '';
              }
              parsedRowsData.push(cols);
            }));
          }
          parsedRowsData = parsedRowsData.map((row => (row || []).map((c => {
            const t = String(c == null ? '' : c).trim();
            return /^=\s*"?[^=]/.test(t) && !/^=\s*[\d(+-]/.test(t) ? t.replace(/^=\s*"?/, '').replace(/"$/, '') : t;
          }))));
          if (!fileSystem) {
            const guess = smDetectSystem(parsedRowsData);
            fileSystem = guess.sys;
            fileSysHow = guess.how;
          }
          window._smFileSys.push({ name: file.name, sys: fileSystem, how: fileSysHow });
          const webNameMap = {};
          smWebList().slice().sort(((a, b) => b.length - a.length)).forEach((w => {
            webNameMap[w.toLowerCase()] = w;
          }));
          let colMap = {
            amount: -1,
            status: -1,
            emp: -1,
            web: -1,
            when: []
          };
          let headerFound = false;
          let startDataRow = 1;
          for (let r = 0; r < Math.min(10, parsedRowsData.length); r++) {
            if (!parsedRowsData[r]) continue;
            let rowClean = parsedRowsData[r].map((c => String(c).replace(/[\s\r\n]+/g, '').toLowerCase()));
            if (fileSystem === 'TCG') {
              let cEmp = rowClean.findIndex((c => c.includes('ข้อมูลการอนุมัติครั้งแรก')));
              let cStat = rowClean.findIndex((c => c === 'สถานะ' || c === 'status'));
              let cAmt = rowClean.findIndex((c => c.includes('จำนวนที่จ่ายจริง')));
              let cWeb = rowClean.findIndex((c => c.includes('แบรนด์') || c.includes('brand') || c.includes('แพลตฟอร์ม') || c.includes('platform') || c.includes('ผลิตภัณฑ์') || c.includes('product')));
              if (cEmp !== -1 && cStat !== -1 && cAmt !== -1) {
                colMap = {
                  emp: cEmp,
                  status: cStat,
                  amount: cAmt,
                  web: cWeb !== -1 ? cWeb : -1
                };
                headerFound = true;
                startDataRow = r + 1;
                if (cWeb === -1) {
                  console.warn(`[TCG] ไม่พบคอลัมน์แบรนด์ในไฟล์ "${file.name}" — รายการทั้งหมดจะถูกจัดเป็น default web (${fileName})`);
                }
                break;
              }
            } else {
              let cEmp = rowClean.findIndex((c => c.includes('riskverification')));
              let cStat = rowClean.findIndex((c => c === 'status' || c === 'สถานะ'));
              let cAmt = rowClean.findIndex((c => c.includes('actualw/d')));
              if (cEmp === -1) cEmp = rowClean.findIndex((c => c.includes('approvedby') || c.includes('ตรวจสอบโดย')));
              if (cEmp !== -1 && cStat !== -1 && cAmt !== -1) {
                // เวลาที่ใช้ตัดวัน/กะ = เวลาที่พนักงานอนุมัติ (Risk Verification Date / Finance Approval Date) ไม่ใช่เวลาที่ลูกค้ากดถอน (Requested Date)
                const cWhen = [ rowClean.findIndex((c => c.includes('riskverificationdate'))), rowClean.findIndex((c => c.includes('financeapprovaldate'))), rowClean.findIndex((c => c.includes('approveddate') || c.includes('วันที่อนุมัติ'))) ].filter((i => i !== -1));
                colMap = {
                  emp: cEmp,
                  status: cStat,
                  amount: cAmt,
                  web: cEmp,
                  when: cWhen
                };
                headerFound = true;
                startDataRow = r + 1;
                break;
              }
            }
          }
          if (!headerFound) {
            if (fileSystem === 'TCG') colMap = {
              amount: 16,
              status: 22,
              web: 23,
              emp: 24
            }; else colMap = {
              amount: 25,
              status: 31,
              web: 33,
              emp: 33
            };
          }
          let defaultWeb = '';
          for (let w of Object.keys(webNameMap)) {
            if (fileName.includes(w)) {
              defaultWeb = webNameMap[w];
              break;
            }
          }
          const defaultFromName = !!defaultWeb;
          const sysWebs = smWebList().filter((w => smSystemOf(w, customSystemsAll) === fileSystem));
          if (fileSystem === 'TCG' && headerFound && colMap.status !== -1 && parsedRowsData.length > startDataRow) {
            const STATUS_WORDS = [ 'จ่าย', 'paid', 'success', 'approved', 'reject', 'cancel', 'fail', 'ปฏิเสธ', 'ยกเลิก', 'pending' ];
            let sampleRow = null;
            for (let i = startDataRow; i < Math.min(startDataRow + 10, parsedRowsData.length); i++) {
              if (parsedRowsData[i] && parsedRowsData[i].length >= colMap.status + 1) {
                const v = String(parsedRowsData[i][colMap.status] || '').trim();
                if (v) {
                  sampleRow = parsedRowsData[i];
                  break;
                }
              }
            }
            if (sampleRow) {
              const headerStatusVal = String(sampleRow[colMap.status] || '').trim().toLowerCase();
              const isValidStatus = STATUS_WORDS.some((w => headerStatusVal === w || headerStatusVal.includes(w)));
              if (!isValidStatus) {
                let realStatusCol = -1;
                for (let c = colMap.status; c < sampleRow.length; c++) {
                  const val = String(sampleRow[c] || '').trim().toLowerCase();
                  if (STATUS_WORDS.some((w => val === w))) {
                    realStatusCol = c;
                    break;
                  }
                }
                if (realStatusCol !== -1 && realStatusCol > colMap.status) {
                  const shift = realStatusCol - colMap.status;
                  console.warn(`[TCG] ข้อมูลในไฟล์ "${file.name}" เลื่อนจาก header +${shift} คอลัมน์ — ปรับตำแหน่งอัตโนมัติ`);
                  colMap.status += shift;
                  colMap.amount += shift;
                  if (colMap.web !== -1) colMap.web += shift;
                  colMap.emp += shift;
                }
              }
            }
          }
          let extractedRows = [];
          let detectedDate = null;
          for (let i = startDataRow; i < parsedRowsData.length; i++) {
            let cellData = parsedRowsData[i];
            if (!cellData || cellData.length < 3) continue;
            let empName = '';
            let amount = 0;
            let webName = '';
            let txStatus = 'Approved';
            let odType = 'ปกติ';
            let rowDate = null;
            let hour = null;
            {
              let when = { date: null, hour: null };
              if (colMap.when && colMap.when.length) when = smParseWhen(colMap.when.map((ci => cellData[ci])));
              if (!when.date) when = smParseWhen(cellData);
              if (when.date) {
                rowDate = when.date;
                hour = when.hour;
                if (hour !== null && hour >= 0 && hour < 8) rowDate = window.getYesterdayDateStr(rowDate);
                window.uploadedFileDates.add(rowDate);
              }
            }
            if (!detectedDate && rowDate) detectedDate = rowDate;
            amount = parseAmount(cellData[colMap.amount]);
            let rawStatus = String(cellData[colMap.status] || '').toUpperCase();
            let rawApproveStr = String(cellData[colMap.emp] || '').trim().toLowerCase();
            if (fileSystem === 'TCG' && colMap.web !== -1) {
              let rawWeb = String(cellData[colMap.web] || '').trim().toLowerCase();
              webName = matchBrandToWeb(rawWeb);
              if (!webName) {
                for (let w of Object.keys(webNameMap)) {
                  if (rawWeb.includes(w)) {
                    webName = webNameMap[w];
                    break;
                  }
                }
              }
              if (!webName && rawWeb) {
                if (!window._unknownTcgBrands) window._unknownTcgBrands = new Set;
                window._unknownTcgBrands.add(rawWeb);
              }
            }
            // กติกาสถานะ (ยืนยันกับผู้ดูแล 1 ธ.ค. 69): นับทุกสถานะที่มีชื่อพนักงาน
            //   K36: Approved → สำเร็จ · Rejected: Risk / Rejected: Finance → ปฏิเสธ · Automated withdrawal completed ไม่มีชื่อพนักงาน → ไม่นับ
            //   TCG: ถอนเงินสำเร็จ / รอการชำระเงินจากบุคคลที่สาม / ใหม่ → สำเร็จ (พนักงานอนุมัติแล้ว) · ปฏิเสธ / ปฏิเสธการจ่ายเงิน → ปฏิเสธ
            if (rawStatus.includes('REJECT') || rawStatus.includes('DECLINE') || rawStatus.includes('CANCEL') || rawStatus.includes('FAIL') || rawStatus.includes('REFUND') || rawStatus.includes('ปฏิเสธ') || rawStatus.includes('ยกเลิก')) {
              txStatus = 'Reject';
              amount = 0;
            }
            let firstWord = rawApproveStr.split(/[\s\r\n]+/)[0] || '';
            const rawAccount = firstWord;
            let baseWord = '';
            if (firstWord && firstWord !== 'system' && firstWord !== 'auto' && firstWord !== '-' && firstWord !== 'nan' && !/^\d{4}-\d{2}/.test(firstWord) && !/^\d{1,2}[\/.]\d{1,2}[\/.]\d{2,4}/.test(firstWord) && firstWord !== 'null') {
              // ท้ายยูสเป็นชื่อเว็บเต็ม (jun88) หรือตัวย่อ (jun, mk, vv, bt …) ก็ได้ · ตัวย่อต้องเหลือชื่อคน ≥ 3 ตัว กันตัดชื่อจริงขาด
              let _hit = null;
              for (let w of Object.keys(webNameMap)) {
                if (firstWord.endsWith(w) && firstWord.length > w.length) { _hit = { suf: w, web: webNameMap[w] }; break; }
              }
              if (!_hit) {
                const al = [];
                Object.entries(smBrandAliases()).forEach((([web, arr]) => arr.forEach((a => { const n = String(a).toLowerCase().replace(/[\s_\-]+/g, ''); if (n.length >= 2 && !/\d/.test(n)) al.push({ suf: n, web: web }); }))));
                al.sort(((a, b) => b.suf.length - a.suf.length));
                _hit = al.find((x => firstWord.endsWith(x.suf) && firstWord.length - x.suf.length >= 5)) || null;
              }
              if (_hit) {
                if (fileSystem === 'K36') webName = webNameMap[_hit.web.toLowerCase()] || _hit.web;
                firstWord = firstWord.slice(0, -_hit.suf.length);
              }
              baseWord = firstWord;
              if (firstWord.startsWith('odol')) {
                odType = 'ODOL';
                firstWord = firstWord.replace('odol', '');
              } else if (firstWord.startsWith('odo')) {
                odType = 'OD';
                firstWord = firstWord.replace('odo', '');
              } else if (firstWord.startsWith('od')) {
                odType = 'OD';
                firstWord = firstWord.replace('od', '');
              } else if (firstWord.startsWith('am')) {
                odType = 'AM';
                firstWord = firstWord.replace('am', '');
              } else if (firstWord.startsWith('fttt')) {
                odType = 'ปกติ';
                firstWord = firstWord.replace('fttt', '');
              } else if (firstWord.startsWith('ftt')) {
                odType = 'ปกติ';
                firstWord = firstWord.replace('ftt', '');
              } else if (firstWord.startsWith('ft')) {
                odType = 'ปกติ';
                firstWord = firstWord.replace('ft', '');
              }
              firstWord = firstWord.replace(/(\d+|vv)$/i, '');
              empName = firstWord;
            } else {
              continue;
            }
            if (!empName || empName.length < 2 || /^[\d\W]+$/.test(empName)) continue;
            const sysWords = [ 'system', 'auto', 'null', 'nan', 'admin', 'api', 'bot' ];
            if (sysWords.includes(empName.toLowerCase())) continue;
            let noWeb = false;
            if (!webName) {
              if (defaultFromName) webName = defaultWeb; else if (sysWebs.length === 1) webName = sysWebs[0]; else noWeb = true;
            }
            let extractedShiftFromTime = 'UNKNOWN';
            if (hour !== null) {
              const _hh = (window.getShifts ? window.getShifts() : []).find((d => { const o = parseInt(d.open || '0'), c = parseInt(d.close || '0'); return d.night ? hour >= o || hour < c : hour >= o && hour < c; }));
              if (_hh) extractedShiftFromTime = _hh.id;
            }
            const _res = smResolveEmp(empName, baseWord, rawAccount);
            const realUser = _res.user;
            if (_res.how === 'fuzzy' || _res.how === 'strip1') smNoteIssue('guess', rawAccount, realUser.username, webName); else if (_res.how === 'ambiguous') smNoteIssue('ambiguous', rawAccount, (_res.cands || []).join(' / '), webName); else if (_res.how === 'none') smNoteIssue('nouser', rawAccount, empName, webName);
            let finalShift = extractedShiftFromTime;
            if (realUser) {
              empName = realUser.username;
              if (realUser.allowed_shift && realUser.allowed_shift !== 'all') {
                finalShift = realUser.allowed_shift;
              } else if (realUser.allowed_shift === 'all') {
                if (extractedShiftFromTime !== 'UNKNOWN') finalShift = extractedShiftFromTime; else finalShift = 'กะอิสระ';
              }
            }
            // กะตามเวลาที่ทำรายการจริง ชนะกะประจำ (08:00–19:59 = กลางวัน · 20:00–07:59 = ดึก) — ไม่มีเวลาในแถวค่อยใช้กะประจำ
            // ช่วงส่งงาน 1 ชม.หลังหมดกะ (08:00–08:59 ของคนกะดึก · 20:00–20:59 ของคนกะกลางวัน) ยังนับเป็นกะเดิมของคนนั้น ไม่ให้ยอดท้ายกะไปโผล่อีกกะ
            const rowPart = window.smPartOfRow(hour, realUser ? realUser.allowed_shift : '');
            {
              const _byTime = window.smShiftByPart(rowPart);
              if (_byTime) finalShift = _byTime;
            }
            const finalRowDate = rowDate || detectedDate || document.getElementById('summaryDateFilter').value;
            extractedRows.push({
              empName: empName,
              amount: amount,
              website: webName,
              system: fileSystem,
              status: txStatus,
              odType: odType,
              date: finalRowDate,
              shift: finalShift,
              noWeb: noWeb,
              rawAccount: rawAccount,
              part: rowPart
            });
          }
          {
            // ไฟล์ K36 ชื่อไฟล์เหมือนกันทุกเว็บ → ดูเว็บจากท้ายชื่อยูส · ถ้าทั้งไฟล์เป็นเว็บเดียวชัดเจน (≥90%) ให้แถวที่ชื่อยูสไม่มีเว็บท้ายใช้เว็บนั้น
            let fileMajorWeb = '';
            {
              const wc = {};
              let n = 0;
              extractedRows.forEach((r => { if (!r.noWeb && r.website) { wc[r.website] = (wc[r.website] || 0) + 1; n++; } }));
              const top = Object.entries(wc).sort(((a, b) => b[1] - a[1]))[0];
              if (top && n >= 5 && top[1] / n >= 0.9) fileMajorWeb = top[0];
            }
            const fsRec = (window._smFileSys || []).find((f => f.name === file.name));
            if (fsRec) fsRec.web = fileMajorWeb || (defaultFromName ? defaultWeb : '');
            const empWebs = {};
            extractedRows.forEach((r => {
              if (r.noWeb) return;
              const k = `${r.date}|${String(r.empName).toLowerCase()}`;
              (empWebs[k] = empWebs[k] || new Set).add(r.website);
            }));
            extractedRows.forEach((r => {
              if (!r.noWeb) return;
              const ws = empWebs[`${r.date}|${String(r.empName).toLowerCase()}`];
              if (fileMajorWeb) {
                r.website = fileMajorWeb;
                smNoteIssue('fileweb', r.rawAccount, r.empName, r.website);
              } else if (ws && ws.size === 1) {
                r.website = [ ...ws ][0];
                smNoteIssue('inferweb', r.rawAccount, r.empName, r.website);
              } else {
                r.website = 'ไม่ระบุเว็บ';
                smNoteIssue('noweb', r.rawAccount, r.empName, r.website);
              }
            }));
          }
          const uniqueDates = [ ...new Set(extractedRows.map((r => r.date))) ];
          const yesterdayDates = uniqueDates.map((d => window.getYesterdayDateStr(d)));
          let yestMap = {};
          if (typeof appDB !== 'undefined' && yesterdayDates.length > 0) {
            const {data: yestData} = await window.selectAllRows((() => appDB.from('transaction_daily_summary').select('date, employee_name, website, count').in('date', yesterdayDates).order('id', {
              ascending: true
            })));
            if (yestData) {
              yestData.forEach((r => yestMap[`${r.date}_${window.cleanKeyStr(r.employee_name, r.website)}`] = parseInt(r.count) || 0));
            }
          }
          extractedRows.forEach((row => {
            const pk = `${row.date}|${row.empName.toLowerCase()}|${row.website.toLowerCase()}`;
            let existingIndex = pendingIdx.has(pk) ? pendingIdx.get(pk) : -1;
            const rowYestDate = window.getYesterdayDateStr(row.date);
            const yestCount = yestMap[`${rowYestDate}_${window.cleanKeyStr(row.empName, row.website)}`] || 0;
            if (customSystemsAll[row.website]) {
              row.system = customSystemsAll[row.website];
            }
            const _pt = row.part || 'x';
            const _bumpPart = it => {
              it.parts = it.parts || {};
              const q = it.parts[_pt] = it.parts[_pt] || {
                count: 0,
                total_amount: 0,
                approved_count: 0,
                reject_count: 0
              };
              q.count += 1;
              q.total_amount += row.amount;
              if (row.status === 'Reject') q.reject_count += 1; else q.approved_count += 1;
            };
            if (existingIndex > -1) {
              _bumpPart(pendingSummaryData[existingIndex]);
              pendingSummaryData[existingIndex].count += 1;
              pendingSummaryData[existingIndex].totalAmount += row.amount;
              if (row.status === 'Reject') pendingSummaryData[existingIndex].rejectCount = (pendingSummaryData[existingIndex].rejectCount || 0) + 1; else pendingSummaryData[existingIndex].approvedCount = (pendingSummaryData[existingIndex].approvedCount || 0) + 1;
              pendingSummaryData[existingIndex].yestCount = yestCount;
            } else {
              pendingIdx.set(pk, pendingSummaryData.length);
              pendingSummaryData.push({
                date: row.date,
                empName: row.empName,
                website: row.website,
                system: row.system,
                shift: row.shift,
                odType: row.odType,
                count: 1,
                approvedCount: row.status !== 'Reject' ? 1 : 0,
                rejectCount: row.status === 'Reject' ? 1 : 0,
                totalAmount: row.amount,
                yestCount: yestCount
              });
              _bumpPart(pendingSummaryData[pendingSummaryData.length - 1]);
            }
          }));
          totalExtracted += extractedRows.length;
        } catch (e) {
          console.error(`Error in file ${file.name}:`, e);
          window.pendingFileNames = window.pendingFileNames.filter((n => n !== fileName));
          if (window._smFileSigs) window._smFileSigs.delete(fileSig);
          errorFiles.push(`${file.name} (${e.message})`);
        }
      }
      const dateSpan = document.getElementById('summaryFileDates');
      if (dateSpan) {
        if (window.uploadedFileDates.size > 0) {
          const dateArr = Array.from(window.uploadedFileDates).sort().map((d => {
            const [y, m, day] = d.split('-');
            return `${day}/${m}/${y}`;
          }));
          dateSpan.innerText = dateArr.join(', ');
          dateSpan.className = "text-emerald-500 font-black";
        } else {
          dateSpan.innerText = '-';
        }
      }
      viewMode = 'preview';
      renderSummaryDashboard();
      fetchLeaderboardData();
      if (window._unknownTcgBrands && window._unknownTcgBrands.size > 0) {
        console.warn('[TCG] พบแบรนด์ที่ระบบยังไม่รู้จัก (รายการเหล่านี้ถูกจัดเป็น default web):', Array.from(window._unknownTcgBrands));
      }
      // แจ้งสั้นๆ: จำนวนรายการ + สรุปไฟล์เป็นบรรทัดเดียว (รายละเอียดว่าไฟล์ไหนเป็นเว็บอะไร ดูได้ใน console)
      let resultHtml = `ดึงข้อมูลมาได้ <b>${totalExtracted}</b> รายการ`;
      if (window._smFileSys && window._smFileSys.length) {
        const bySys = {};
        window._smFileSys.forEach((f => { (bySys[f.sys] = bySys[f.sys] || new Set).add(f.web || '?'); }));
        resultHtml += `<div style="margin-top:6px;font-size:12px;opacity:.8">${Object.entries(bySys).map((([sys, webs]) => `${escapeHtml(sys)} ${webs.size} ไฟล์ (${[ ...webs ].map(escapeHtml).join(', ')})`)).join(' · ')}</div>`;
        console.log('[สรุปยอด] ไฟล์ที่อ่าน:', window._smFileSys.map((f => `${f.sys} ${f.name} → ${f.web || '?'} (${f.how})`)));
      }
      if (window._smMapIssues && window._smMapIssues.size) {
        const KIND = {
          guess: [ 'เดาชื่อ', '#f59e0b' ],
          ambiguous: [ 'ชื่อซ้ำหลายคน', '#ef4444' ],
          nouser: [ 'ไม่พบชื่อในระบบ', '#ef4444' ],
          inferweb: [ 'บัญชีไม่มีชื่อเว็บ · ใช้เว็บที่คนนี้ทำ', '#f59e0b' ],
          fileweb: [ 'บัญชีไม่มีชื่อเว็บ · ใช้เว็บของไฟล์นี้', '#38bdf8' ],
          noweb: [ 'ไม่รู้ว่าเว็บไหน', '#ef4444' ]
        };
        // รวมบัญชีเดียวกันเป็นแถวเดียว (คนเดียวแจ้งได้หลายเหตุผล) · นับรายการไม่ซ้ำ · เหตุผลแดงมาก่อน
        const SEV = { nouser: 3, ambiguous: 3, noweb: 3, guess: 2, inferweb: 1, fileweb: 0 };
        const merged = new Map;
        [ ...window._smMapIssues.values() ].forEach((x => {
          if (x.kind === 'fileweb') return; // เว็บได้จากไฟล์แน่นอนแล้ว ไม่มีอะไรให้ตัดสินใจ ไม่ต้องแจ้ง
          const k = `${String(x.raw).toLowerCase()}\u0001${String(x.mapped).toLowerCase()}`;
          const o = merged.get(k) || { raw: x.raw, mapped: x.mapped, web: '', n: 0, kinds: [] };
          if (x.web && x.web !== '-' && x.web !== 'ไม่ระบุเว็บ') o.web = x.web;
          o.n = Math.max(o.n, x.n);
          if (!o.kinds.includes(x.kind)) o.kinds.push(x.kind);
          merged.set(k, o);
        }));
        const iss = [ ...merged.values() ].map((o => {
          o.kinds.sort(((a, b) => (SEV[b] || 0) - (SEV[a] || 0)));
          o.kind = o.kinds[0];
          return o;
        })).sort(((a, b) => (SEV[b.kind] || 0) - (SEV[a.kind] || 0) || b.n - a.n));
        const tot = iss.reduce(((a, x) => a + x.n), 0);
        if (iss.length) resultHtml += `<div style="margin-top:14px;text-align:left"><div style="font-weight:900;font-size:13px;color:#f59e0b">⚠ ระบบต้องเดา ${tot.toLocaleString()} รายการ — ตรวจก่อนบันทึก</div><div style="max-height:220px;overflow:auto;margin-top:6px;border:1px solid rgba(148,163,184,.3);border-radius:10px"><table style="width:100%;font-size:11.5px;border-collapse:collapse"><tr style="background:rgba(148,163,184,.12)"><th style="padding:5px 6px;text-align:left">บัญชีในไฟล์</th><th style="padding:5px 6px;text-align:left">นับให้</th><th style="padding:5px 6px;text-align:left">เว็บ</th><th style="padding:5px 6px">รายการ</th><th style="padding:5px 6px;text-align:left">เหตุผล</th></tr>${iss.slice(0, 40).map((x => `<tr style="border-top:1px solid rgba(148,163,184,.15)"><td style="padding:4px 6px;font-family:monospace">${window.escapeHtml(x.raw || '-')}</td><td style="padding:4px 6px;font-weight:800">${window.escapeHtml(x.mapped || '-')}</td><td style="padding:4px 6px">${window.escapeHtml(x.web || '-')}</td><td style="padding:4px 6px;text-align:center">${x.n}</td><td style="padding:4px 6px;font-weight:800">${x.kinds.map((k => `<div style="color:${KIND[k][1]}">${KIND[k][0]}</div>`)).join('')}</td></tr>`)).join('')}</table></div>${iss.length > 40 ? `<div style="font-size:11px;opacity:.7;margin-top:4px">แสดง 40 จาก ${iss.length} แบบ</div>` : ''}</div>`;
      }
      if (skippedFiles.length > 0) resultHtml += `<br><br><span class="text-xs text-orange-500"><b>ข้ามไฟล์ซ้ำ:</b><br>${skippedFiles.join('<br>')}</span>`;
      if (errorFiles.length > 0) resultHtml += `<br><br><span class="text-xs text-red-500"><b>ไฟล์ที่มีปัญหา:</b><br>${errorFiles.join('<br>')}</span>`;
      const _hasIssue = !![ ...(window._smMapIssues || new Map).values() ].find((x => x.kind !== 'fileweb'));
      // ไม่มีอะไรต้องตรวจ → แจ้งเป็น toast มุมจอ ไม่ต้องกด OK · มีรายการต้องเดา/ไฟล์พัง → ค่อยเปิดกล่องให้ตรวจ
      if (totalExtracted > 0 && !_hasIssue && !errorFiles.length) Swal.fire({
        toast: true,
        position: 'top-end',
        icon: 'success',
        title: `ดึงข้อมูลมาได้ ${totalExtracted.toLocaleString()} รายการ`,
        showConfirmButton: false,
        timer: 2500
      }); else if (totalExtracted > 0) Swal.fire({
        icon: 'warning',
        title: 'ตรวจก่อนบันทึก',
        html: resultHtml,
        width: 680,
        showConfirmButton: true,
        confirmButtonColor: '#10b981'
      }); else Swal.fire({
        icon: 'warning',
        title: 'เสร็จสิ้น (ไม่ได้ข้อมูลเพิ่ม)',
        html: resultHtml,
        showConfirmButton: true,
        confirmButtonColor: '#f59e0b'
      });
    } catch (e) {
      Swal.fire('Error', 'เกิดข้อผิดพลาดในระบบ: ' + e.message, 'error');
    }
    if (event.target && event.target.type === 'file') event.target.value = '';
  }));
};

window.debounceRenderSummary = function() {
  clearTimeout(summaryRenderTimer);
  summaryRenderTimer = setTimeout((() => {
    window.renderSummaryDashboard();
  }), 200);
};

const SM_TH_WD = [ 'อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.' ];

const SM_TH_MON = [ 'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.' ];

function _buildSummaryDatesHtml() {
  let datesHtml = '';
  const list = window.availableSummaryDates || [];
  if (list.length > 0) {
    const sel = window.selectedSummaryDates;
    let btns = list.map(((d, i) => {
      const [y, m, day] = d.split('-');
      const wd = new Date(+y, +m - 1, +day).getDay();
      return getTpl('tpl-date-button', {
        d: d,
        day: day,
        m: m,
        year: y,
        dnum: +day,
        wd: SM_TH_WD[wd],
        mon: SM_TH_MON[+m - 1],
        latest: i === 0 ? '<span class="sm-dlatest">ล่าสุด</span>' : '',
        cardClass: (sel.has(d) ? 'on ' : '') + (wd === 0 || wd === 6 ? 'we' : ''),
        checkIcon: sel.has(d) ? 'check_circle' : 'radio_button_unchecked'
      });
    })).join('');
    const n = sel.size;
    const isRecent = k => n === Math.min(k, list.length) && list.slice(0, k).every((d => sel.has(d)));
    datesHtml = getTpl('tpl-date-selector-container', {
      datesHtml: btns,
      selectedCount: n,
      viewLabel: n > 1 ? `ดูยอดรวม ${n} วัน` : 'ดูยอด',
      q1: isRecent(1) ? 'on' : '',
      q3: isRecent(3) ? 'on' : '',
      q7: isRecent(7) ? 'on' : '',
      qall: n > 7 && isRecent(list.length) ? 'on' : '',
      disabledAttr: n === 0 ? 'disabled' : ''
    });
  } else {
    datesHtml = '<div class="sm-empty-s">ยังไม่มียอดที่บันทึกไว้ — อัปโหลดไฟล์ทางขวาแล้วกดบันทึก</div>';
  }
  return datesHtml;
}

window.smPickRecent = function(n) {
  const list = window.availableSummaryDates || [];
  window.selectedSummaryDates = new Set(n === 'all' ? list : list.slice(0, n));
  window.renderDateSelector();
};

window.smViewSelected = function() {
  const ds = [ ...window.selectedSummaryDates || [] ].sort();
  if (ds.length === 0) return;
  if (ds.length === 1) {
    document.getElementById('summaryDateFilter').value = ds[0];
    return window.fetchHistoricalSummary();
  }
  return window.fetchMultipleHistoricalSummary();
};

window.smOpenLatest = function() {
  const d = (window.availableSummaryDates || [])[0];
  if (!d) return Swal.fire('ยังไม่มียอดที่บันทึกไว้', 'อัปโหลดไฟล์ Excel แล้วกดบันทึกก่อนครับ', 'info');
  window.selectedSummaryDates = new Set([ d ]);
  document.getElementById('summaryDateFilter').value = d;
  window.fetchHistoricalSummary();
};

window.renderSummaryDashboard = function() {
  if (typeof SETTINGS !== 'undefined' && SETTINGS['summary_web_logos']) {
    try {
      window.summaryWebLogos = typeof SETTINGS['summary_web_logos'] === 'string' ? JSON.parse(SETTINGS['summary_web_logos']) : SETTINGS['summary_web_logos'];
    } catch (e) {
      window.summaryWebLogos = {};
    }
  } else if (typeof window.summaryWebLogos === 'undefined') {
    window.summaryWebLogos = {};
  }
  const safeWebLogos = window.summaryWebLogos;
  const mainBox = document.getElementById('summaryTableBody');
  const webBox = document.getElementById('summaryWebGrid');
  const statsBox = document.getElementById('shiftSummaryStats');
  const shiftFilter = document.getElementById('summaryShiftFilter') ? document.getElementById('summaryShiftFilter').value : 'ALL';
  const odFilter = document.getElementById('summaryOdFilter') ? document.getElementById('summaryOdFilter').value : 'ALL';
  const searchKeyword = document.getElementById('summarySearch') ? document.getElementById('summarySearch').value.toLowerCase().trim() : '';
  const hasData = typeof pendingSummaryData !== 'undefined' && pendingSummaryData.length > 0;
  const datePicker = document.getElementById('smDatePicker');
  if (datePicker) datePicker.innerHTML = _buildSummaryDatesHtml();
  if (!hasData) {
    if (mainBox) mainBox.innerHTML = '<div class="sm-noemp"><span class="material-icons">inventory_2</span>เลือกวันที่ หรืออัปโหลดไฟล์ในขั้นที่ 1</div>';
    if (statsBox) statsBox.innerHTML = `<div class="sm-kpi-empty">\n            <span class="sm-ke-ic"><span class="material-icons">insights</span></span>\n            <div class="sm-ke-t">ยังไม่ได้เปิดข้อมูล</div>\n            <div class="sm-ke-s">เปิดยอดวันล่าสุดได้ในคลิกเดียว หรือเลือกวัน/อัปโหลดไฟล์ในขั้นที่ 1</div>\n            <div class="sm-ke-a">\n                <button onclick="smOpenLatest()" class="sm-btn primary"><span class="material-icons">bolt</span>เปิดยอดวันล่าสุด</button>\n                <button onclick="document.querySelector('#summaryApp .sm-ups').scrollIntoView({behavior:'smooth',block:'center'})" class="sm-btn"><span class="material-icons">upload_file</span>อัปโหลดไฟล์</button>\n            </div>\n        </div>`;
  } else {
    let shiftStats = {
      UNKNOWN: 0,
      TOTAL: 0,
      TOTAL_YEST: 0,
      APPROVED: 0,
      REJECT: 0
    };
    window.getShifts('summary').forEach((d => { shiftStats[d.id] = 0; }));
    let filteredData = pendingSummaryData;
    if (shiftFilter !== 'ALL') filteredData = filteredData.filter((item => smShiftMatch(item, shiftFilter)));
    if (odFilter !== 'ALL') filteredData = filteredData.filter((item => item.odType === odFilter || item.odType === undefined && odFilter === 'ปกติ'));
    if (typeof summaryActiveWebFilter !== 'undefined' && summaryActiveWebFilter !== 'ALL') filteredData = filteredData.filter((item => item.website === summaryActiveWebFilter));
    filteredData = filteredData.filter((item => !item.empName.toLowerCase().includes('system') && !item.empName.toLowerCase().includes('auto')));
    filteredData.forEach((item => {
      shiftStats.TOTAL += item.count;
      shiftStats.TOTAL_YEST += item.yestCount || 0;
      shiftStats.APPROVED += item.approvedCount || 0;
      shiftStats.REJECT += item.rejectCount || 0;
      if (shiftStats[item.shift] !== undefined) shiftStats[item.shift] += item.count; else shiftStats['UNKNOWN'] += item.count;
    }));
    const showDiff = viewMode !== 'monthly_history'; // ดูหลายวันรวมกัน "เทียบเมื่อวาน" ไม่มีความหมาย → ไม่แสดง
    let grandDiff = shiftStats.TOTAL - shiftStats.TOTAL_YEST;
    let grandDiffHtml = '';
    if (showDiff && grandDiff !== 0) grandDiffHtml = buildDiffBadge(grandDiff, 'ml-2 bg-slate-900 border-none scale-110');
    if (statsBox) {
      statsBox.innerHTML = getTpl('tpl-shift-stats', {
        total: shiftStats.TOTAL.toLocaleString(),
        totalDiffHtml: grandDiffHtml,
        approved: shiftStats.APPROVED.toLocaleString(),
        reject: shiftStats.REJECT.toLocaleString(),
        shiftKpis: window.getShifts('summary').map((d => `<div class="sm-kpi"><div class="l"><span class="dot" style="background:${d.color}"></span>${d.label}</div><div class="v">${(shiftStats[d.id] || 0).toLocaleString()}</div></div>`)).join('')
      });
    }
    if (mainBox) {
      if (filteredData.length === 0) {
        mainBox.innerHTML = getTpl('tpl-no-data');
      } else {
        let htmlArr = [];
        if (viewMode === 'history' || viewMode === 'monthly_history') {
          htmlArr.push(getTpl('tpl-history-header'));
        }
        let dateGroups = {};
        filteredData.forEach((item => {
          let itemDate = item.date || document.getElementById('summaryDateFilter').value || 'ไม่ระบุวันที่';
          if (!dateGroups[itemDate]) {
            dateGroups[itemDate] = {
              totalCount: 0,
              totalYestCount: 0,
              totalMoney: 0,
              totalApproved: 0,
              totalReject: 0,
              emps: {}
            };
          }
          let dGroup = dateGroups[itemDate];
          dGroup.totalCount += item.count;
          dGroup.totalYestCount += item.yestCount || 0;
          dGroup.totalMoney += item.totalAmount;
          dGroup.totalApproved += item.approvedCount || 0;
          dGroup.totalReject += item.rejectCount || 0;
          if (!dGroup.emps[item.empName]) {
            dGroup.emps[item.empName] = {
              totalCount: 0,
              totalYestCount: 0,
              totalMoney: 0,
              totalApproved: 0,
              totalReject: 0,
              webs: [],
              shift: item.shift,
              odType: item.odType || 'ปกติ'
            };
          }
          dGroup.emps[item.empName].totalCount += item.count;
          dGroup.emps[item.empName].totalYestCount += item.yestCount || 0;
          dGroup.emps[item.empName].totalApproved += item.approvedCount || 0;
          dGroup.emps[item.empName].totalReject += item.rejectCount || 0;
          dGroup.emps[item.empName].totalMoney += item.totalAmount;
          dGroup.emps[item.empName].webs.push(item);
        }));
        const sortedDates = Object.keys(dateGroups).sort(((a, b) => new Date(b) - new Date(a)));
        sortedDates.forEach((dateStr => {
          const dGroup = dateGroups[dateStr];
          let displayDate = dateStr;
          if (dateStr.includes('-')) {
            const [y, m, d] = dateStr.split('-');
            const monthNames = [ "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม" ];
            displayDate = `วันที่ ${parseInt(d)} ${monthNames[parseInt(m) - 1]} ${parseInt(y) + 543}`;
          }
          let groupDiff = dGroup.totalCount - dGroup.totalYestCount;
          let groupDiffHtml = showDiff ? buildDiffBadge(groupDiff) : '';
          const groupRows = [];
          const groupHead = getTpl('tpl-date-group-start', {
            displayDate: displayDate,
            empCount: Object.keys(dGroup.emps).length,
            totalCount: dGroup.totalCount.toLocaleString(),
            totalDiffHtml: groupDiffHtml,
            totalApproved: dGroup.totalApproved,
            totalReject: dGroup.totalReject
          });
          const groupHidden = sortedDates.length === 1 ? '' : 'hidden';
          let sortedEmps = Object.keys(dGroup.emps).sort(((a, b) => dGroup.emps[b].totalCount - dGroup.emps[a].totalCount));
          if (searchKeyword !== '') sortedEmps = sortedEmps.filter((name => name.toLowerCase().includes(searchKeyword)));
          if (sortedEmps.length === 0) {
            groupRows.push(getTpl('tpl-emp-not-found', {
              keyword: searchKeyword
            }));
          } else {
            sortedEmps.forEach(((name, index) => {
              const data = dGroup.emps[name];
              let shiftBadgeHtml = window.getShiftBadgeHtml(data.shift);
              let odBadge = '';
              if (data.odType === 'OD') odBadge = '<span class="text-[9px] bg-blue-600 text-white px-1.5 py-0.5 rounded-full ml-1 font-bold shadow">OD</span>';
              if (data.odType === 'ODOL') odBadge = '<span class="text-[9px] bg-pink-600 text-white px-1.5 py-0.5 rounded-full ml-1 font-bold shadow">ODOL</span>';
              let webTags = data.webs.map((w => {
                let diffNum = w.count - (w.yestCount || 0);
                let diffHtml = showDiff ? buildDiffBadge(diffNum, '') : '';
                return getTpl('tpl-web-subcard', {
                  website: w.website,
                  diffHtml: diffHtml,
                  yestCount: w.yestCount || 0,
                  count: w.count,
                  approvedCount: w.approvedCount || 0,
                  rejectCount: w.rejectCount || 0,
                  totalAmount: w.totalAmount.toLocaleString('en-US', {
                    minimumFractionDigits: 2
                  })
                });
              })).join('');
              let quickWebBadges = data.webs.map((w => `<span class="bg-slate-900 border border-slate-600 px-1.5 py-0.5 rounded text-[10px] text-gray-300 whitespace-nowrap shadow-sm"><b class="text-sky-400">${w.website}:</b> ${w.count}</span>`)).join('');
              let empDiff = data.totalCount - data.totalYestCount;
              let empDiffHtml = showDiff ? buildDiffBadge(empDiff, 'mt-1') : '';
              groupRows.push(getTpl('tpl-emp-row', {
                index: index + 1,
                name: name,
                odBadge: odBadge,
                shiftBadge: shiftBadgeHtml,
                quickWebBadges: quickWebBadges,
                totalCount: data.totalCount,
                totalDiffHtml: empDiffHtml,
                webTagsHtml: webTags
              }));
            }));
          }
          htmlArr.push(`<div class="sm-dg">${groupHead}<div class="${groupHidden} sm-dg-body">${groupRows.join('')}</div></div>`);
        }));
        mainBox.innerHTML = htmlArr.join('');
      }
    }
  }
  if (webBox) {
    let webAgg = {};
    const customSystems = smCustomSystems();
    smWebList().forEach((web => {
      webAgg[web] = {
        count: 0,
        amount: 0,
        sys: smSystemOf(web, customSystems)
      };
    }));
    if (hasData) {
      let dataForWebCards = pendingSummaryData;
      if (shiftFilter !== 'ALL') dataForWebCards = dataForWebCards.filter((item => smShiftMatch(item, shiftFilter)));
      if (odFilter !== 'ALL') dataForWebCards = dataForWebCards.filter((item => item.odType === odFilter || item.odType === undefined && odFilter === 'ปกติ'));
      dataForWebCards.forEach((item => {
        if (!webAgg[item.website]) webAgg[item.website] = {
          count: 0,
          amount: 0,
          sys: item.system || 'SYSTEM'
        };
        webAgg[item.website].count += item.count;
        webAgg[item.website].amount += item.totalAmount;
        if (item.system) webAgg[item.website].sys = item.system;
      }));
    }
    const webHead = document.getElementById('smWebsHead');
    if (webHead) webHead.style.display = hasData ? '' : 'none';
    webBox.style.display = hasData ? '' : 'none';
    const webTotal = Object.values(webAgg).reduce(((a, w) => a + w.count), 0);
    const webMax = Math.max(1, ...Object.values(webAgg).map((w => w.count)));
    const webOrder = Object.keys(webAgg).sort(((a, b) => webAgg[b].count - webAgg[a].count));
    if (hasData && webOrder.length > 0) {
      webBox.innerHTML = webOrder.map((web => {
        const w = webAgg[web];
        const defaultImg = `https://ui-avatars.com/api/?name=${web}&background=random&color=fff&size=256`;
        const imgUrl = safeWebLogos[web] ? safeWebLogos[web] : defaultImg;
        const isActive = typeof summaryActiveWebFilter !== 'undefined' && summaryActiveWebFilter === web;
        return getTpl('tpl-web-card', {
          cardStyle: (isActive ? 'on ' : '') + (w.count > 0 ? '' : 'zero'),
          web: web,
          imgUrl: imgUrl,
          sys: w.sys,
          filterBadge: isActive ? '<div class="absolute top-3 left-3 bg-emerald-500 text-white text-[10px] font-bold px-2.5 py-1 rounded-full shadow-md z-30 flex items-center gap-1"><span class="material-icons text-[10px]">check_circle</span> กำลังดู</div>' : '',
          countColor: w.count > 0 ? 'text-sky-400' : 'text-gray-500',
          count: w.count.toLocaleString(),
          amountColor: w.amount > 0 ? 'text-emerald-400 bg-[#0b1120] border-emerald-900/50' : 'text-gray-500 bg-slate-800 border-slate-700',
          amount: w.amount.toLocaleString('en-US', {
            minimumFractionDigits: 2
          }),
          pct: Math.round(w.count / webMax * 100),
          share: webTotal && w.count ? (w.count / webTotal * 100).toFixed(w.count / webTotal < .1 ? 1 : 0) : '0'
        });
      })).join('');
    } else {
      webBox.innerHTML = '';
    }
  }
  smSyncSource();
  smRenderDropLabels();
};

window.renderDateSelector = function() {
  const dp = document.getElementById('smDatePicker');
  if (dp) dp.innerHTML = _buildSummaryDatesHtml();
};

function smSyncSource() {
  const box = document.getElementById('smSource');
  if (!box) return;
  const fd = document.getElementById('summaryFileDates');
  if (fd) fd.classList.add('hidden');
  const hasData = typeof pendingSummaryData !== 'undefined' && pendingSummaryData.length > 0;
  const set = (id, v) => {
    const e = document.getElementById(id);
    if (e) e.textContent = v;
  };
  const fmt = d => {
    const p = String(d).split('-');
    return p.length === 3 ? `${+p[2]}/${+p[1]}/${+p[0] + 543}` : d;
  };
  const tag = document.getElementById('smSrcTag'), save = document.getElementById('smBtnSave'), clr = document.getElementById('smBtnClear');
  const people = hasData ? new Set(pendingSummaryData.map((x => x.empName))).size : 0;
  const total = hasData ? pendingSummaryData.reduce(((a, x) => a + (x.count || 0)), 0) : 0;
  box.classList.remove('is-preview', 'is-history', 'is-empty');
  if (!hasData) {
    box.classList.add('is-empty');
    set('smSrcIcon', 'inventory_2');
    set('smSrcTitle', 'ยังไม่ได้เลือกข้อมูล');
    set('smSrcSub', '');
    if (tag) tag.style.display = 'none';
    save && save.classList.add('hide');
    clr && clr.classList.add('hide');
    return;
  }
  const stat = `พนักงาน ${people.toLocaleString()} คน · ยอดรวม ${total.toLocaleString()} รายการ`;
  if (viewMode === 'preview') {
    const ds = Array.from(window.uploadedFileDates || []).sort().map(fmt);
    box.classList.add('is-preview');
    set('smSrcIcon', 'upload_file');
    set('smSrcTitle', 'ไฟล์ที่อัปโหลด');
    if (tag) {
      tag.style.display = '';
      tag.textContent = 'ยังไม่ได้บันทึก';
    }
    set('smSrcSub', (ds.length ? `วันที่ในไฟล์ ${ds.join(', ')} · ` : '') + stat + ' — ตรวจยอดแล้วกดบันทึก');
    save && save.classList.remove('hide');
    clr && clr.classList.remove('hide');
    set('smBtnClearTxt', 'ล้างข้อมูลที่พรีวิว');
  } else {
    const ds = window.selectedSummaryDates && window.selectedSummaryDates.size ? Array.from(window.selectedSummaryDates).sort() : [ (document.getElementById('summaryDateFilter') || {}).value || '' ].filter(Boolean);
    box.classList.add('is-history');
    set('smSrcIcon', 'history');
    set('smSrcTitle', ds.length > 1 ? `ยอดรวม ${ds.length} วัน` : 'ยอดที่บันทึกไว้');
    if (tag) {
      tag.style.display = '';
      tag.textContent = 'บันทึกแล้ว';
    }
    set('smSrcSub', (ds.length ? `วันที่ ${ds.map(fmt).join(', ')} · ` : '') + stat);
    save && save.classList.add('hide');
    clr && clr.classList.remove('hide');
    set('smBtnClearTxt', 'ปิด / เลือกใหม่');
  }
}

window.fetchLeaderboardData = async function() {
  const lbBox = document.getElementById('summaryLeaderboard');
  const modeEl = document.getElementById('leaderboardMode');
  const monthInput = document.getElementById('leaderboardMonth');
  const odFilter = document.getElementById('summaryOdFilter') ? document.getElementById('summaryOdFilter').value : 'ALL';
  if (!lbBox) return;
  let lbShiftFilter = document.getElementById('leaderboardShiftFilter');
  let lbWebFilter = document.getElementById('leaderboardWebFilter');
  let mode = 'monthly';
  if (modeEl) mode = modeEl.value;
  const selectedWeb = lbWebFilter ? lbWebFilter.value : 'ALL';
  const shiftFilter = lbShiftFilter ? lbShiftFilter.value : 'ALL';
  if (monthInput) {
    if (mode === 'monthly') {
      monthInput.classList.remove('hidden');
      if (monthInput.parentElement) monthInput.parentElement.style.display = '';
      if (!monthInput.value) {
        const d = new Date;
        monthInput.value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      }
    } else {
      monthInput.classList.add('hidden');
      if (monthInput.parentElement) monthInput.parentElement.style.display = 'none';
    }
  }
  lbBox.innerHTML = '<div class="sm-noemp"><span class="material-icons animate-spin">sync</span>กำลังคำนวณอันดับ…</div>';
  if (typeof fetchUsers === 'function' && (!window.GLOBAL_USER_LIST || window.GLOBAL_USER_LIST.length === 0)) {
    await fetchUsers();
  }
  if (viewMode === 'preview' && pendingSummaryData.length > 0) {
    let aggMap = {};
    let targetData = pendingSummaryData;
    if (shiftFilter !== 'ALL') targetData = targetData.filter((i => smShiftMatch(i, shiftFilter)));
    if (odFilter !== 'ALL') targetData = targetData.filter((i => i.odType === odFilter || i.odType === undefined && odFilter === 'ปกติ'));
    if (selectedWeb !== 'ALL') targetData = targetData.filter((i => i.website === selectedWeb));
    targetData.forEach((r => {
      const name = r.empName;
      if (!name || name.toLowerCase().includes('system') || name.toLowerCase().includes('auto')) return;
      if (!aggMap[name]) aggMap[name] = {
        totalCount: 0,
        totalMoney: 0,
        totalApproved: 0,
        totalReject: 0,
        shift: r.shift
      };
      aggMap[name].totalCount += r.count;
      aggMap[name].totalMoney += r.totalAmount;
      aggMap[name].totalApproved += r.approvedCount || 0;
      aggMap[name].totalReject += r.rejectCount || 0;
    }));
    drawLeaderboardFromMap(aggMap, lbBox);
    return;
  }
  try {
    let _lbStart = null, _lbEnd = null;
    if (mode === 'monthly' && monthInput && monthInput.value) {
      const [year, month] = monthInput.value.split('-');
      _lbStart = `${year}-${month}-01`;
      const lastDay = new Date(Number(year), Number(month), 0).getDate();
      _lbEnd = `${year}-${month}-${String(lastDay).padStart(2, '0')}`;
    }
    const _buildLbQuery = () => {
      let q = appDB.from('transaction_daily_summary').select('date, employee_name, website, count, approved_count, reject_count, total_amount').order('id', {
        ascending: true
      });
      if (_lbStart && _lbEnd) q = q.gte('date', _lbStart).lte('date', _lbEnd);
      if (selectedWeb !== 'ALL') q = q.eq('website', selectedWeb);
      return q;
    };
    const {data: data, error: error} = await window.selectAllRows(_buildLbQuery);
    if (error) throw error;
    if (!data || data.length === 0) {
      lbBox.innerHTML = '<div class="sm-noemp"><span class="material-icons">emoji_events</span>ยังไม่มีข้อมูลอันดับในช่วงนี้</div>';
      return;
    }
    let aggMap = {};
    // กะตามเวลาที่ทำรายการ (จาก snapshot ของแต่ละวัน) ก่อน — ไม่ใช้กะประจำปัจจุบัน
    const _lbOd = await window.smLoadOdTypes([ ...new Set(data.map((r => r.date))) ]);
    const _lbShift = _lbOd.__shift || {};
    data.forEach((r => {
      const name = r.employee_name;
      if (!name || name.toLowerCase().includes('system') || name.toLowerCase().includes('auto')) return;
      let shift = (_lbShift[r.date] || {})[`${String(name).toLowerCase().trim()}|${String(r.website || '').trim().toLowerCase()}`] || 'UNKNOWN';
      if (shift === 'UNKNOWN' && typeof getShiftFromName === 'function') shift = getShiftFromName(name);
      if (shift === 'UNKNOWN') {
        shift = window.smGuessShift(name);
      }
      if (shiftFilter !== 'ALL' && shift !== shiftFilter && !(shiftFilter === 'UNKNOWN' && shift === 'กะอิสระ')) return;
      if (!aggMap[name]) aggMap[name] = {
        totalCount: 0,
        totalMoney: 0,
        totalApproved: 0,
        totalReject: 0,
        shift: shift
      };
      aggMap[name].totalCount += parseInt(r.count) || 0;
      aggMap[name].totalMoney += parseFloat(r.total_amount) || 0;
      const appCount = r.approved_count !== undefined && r.approved_count !== null ? parseInt(r.approved_count) : parseInt(r.count) || 0;
      const rejCount = r.reject_count !== undefined && r.reject_count !== null ? parseInt(r.reject_count) : 0;
      aggMap[name].totalApproved += appCount;
      aggMap[name].totalReject += rejCount;
    }));
    drawLeaderboardFromMap(aggMap, lbBox);
  } catch (e) {
    lbBox.innerHTML = '<div class="sm-noemp" style="color:var(--k-red-tx)"><span class="material-icons">error_outline</span>โหลดข้อมูลผิดพลาด</div>';
  }
};

function drawLeaderboardFromMap(aggMap, lbBox) {
  const sortedEmps = Object.keys(aggMap).sort(((a, b) => {
    if (aggMap[b].totalCount !== aggMap[a].totalCount) {
      return aggMap[b].totalCount - aggMap[a].totalCount;
    }
    return aggMap[b].totalApproved - aggMap[a].totalApproved;
  }));
  if (sortedEmps.length === 0) {
    lbBox.innerHTML = `<div class="sm-noemp"><span class="material-icons">emoji_events</span>ยังไม่มีข้อมูลอันดับในช่วงนี้</div>`;
    return;
  }
  lbBox.innerHTML = sortedEmps.map(((name, i) => {
    const d = aggMap[name];
    let medalClass = '';
    let medalText = i + 1;
    if (i === 0) medalClass = 'bg-gradient-to-br from-yellow-300 to-amber-500 text-amber-950 scale-110 shadow-[0_0_10px_rgba(245,158,11,0.6)]'; else if (i === 1) medalClass = 'bg-gradient-to-br from-gray-300 to-gray-400 text-gray-800 scale-105 shadow-md'; else if (i === 2) medalClass = 'bg-gradient-to-br from-orange-400 to-orange-600 text-orange-50 scale-105 shadow-md'; else medalClass = 'bg-slate-700 text-slate-400 border border-slate-600';
    return getTpl('tpl-leaderboard-item', {
      name: name,
      medalClass: medalClass,
      medalText: medalText,
      totalCount: d.totalCount,
      totalApproved: d.totalApproved,
      totalReject: d.totalReject,
      totalMoney: d.totalMoney.toLocaleString('en-US', {
        minimumFractionDigits: 2
      })
    });
  })).join('');
  if (typeof window.filterSummaryLeaderboard === 'function') window.filterSummaryLeaderboard();
}

window.saveSummaryToSupabase = async function() {
  if (viewMode === 'monthly_history' || viewMode === 'history') return Swal.fire('เป็นยอดที่บันทึกไว้แล้ว', 'ข้อมูลที่ดูอยู่มาจากฐานข้อมูลอยู่แล้ว ไม่ต้องบันทึกซ้ำครับ', 'info');
  if (!pendingSummaryData || pendingSummaryData.length === 0) return Swal.fire('ไม่มีข้อมูล', 'กรุณาอัปโหลดไฟล์ให้เรียบร้อยก่อนบันทึก', 'warning');
  Swal.fire({
    title: 'กำลังบันทึกข้อมูล...',
    allowOutsideClick: false,
    didOpen: () => Swal.showLoading()
  });
  try {
    const fallbackDate = document.getElementById('summaryDateFilter').value;
    const lc = x => String(x || '').trim().toLowerCase();
    const keyOf = (emp, web) => `${lc(emp)}|${lc(web)}`;
    const newParts = {};
    pendingSummaryData.forEach((item => {
      const d = item.date || fallbackDate;
      const emp = (item.empName || '').trim(), web = (item.website || '').trim();
      if (!d || !emp || !web) return;
      const parts = item.parts && Object.keys(item.parts).length ? item.parts : {
        x: {
          count: item.count || 0,
          total_amount: item.totalAmount || 0,
          approved_count: item.approvedCount || 0,
          reject_count: item.rejectCount || 0
        }
      };
      Object.entries(parts).forEach((([p, v]) => {
        const box = ((newParts[d] = newParts[d] || {})[p] = newParts[d][p] || {});
        const k = keyOf(emp, web);
        const o = box[k] = box[k] || {
          employee_name: emp,
          website: web,
          system: item.system || 'UNKNOWN',
          od_type: item.odType || 'ปกติ',
          count: 0,
          total_amount: 0,
          approved_count: 0,
          reject_count: 0
        };
        o.count += v.count || 0;
        o.total_amount += v.total_amount || 0;
        o.approved_count += v.approved_count || 0;
        o.reject_count += v.reject_count || 0;
      }));
    }));
    const saveDates = Object.keys(newParts).sort();
    const {data: existRows, error: exErr} = await window.selectAllRows((() => appDB.from('transaction_daily_summary').select('date, employee_name, website, system, count, total_amount, approved_count, reject_count').in('date', saveDates).order('id', {
      ascending: true
    })));
    if (exErr) throw exErr;
    const exMap = {};
    (existRows || []).forEach((r => {
      ((exMap[r.date] = exMap[r.date] || {})[keyOf(r.employee_name, r.website)] = r);
    }));
    const partKey = d => `summary_parts_v1_${d}`;
    const {data: partRows, error: pErr} = await appDB.from('settings').select('key, value').in('key', saveDates.map(partKey));
    if (pErr) throw pErr;
    const stored = {};
    (partRows || []).forEach((r => {
      try {
        stored[r.key.replace('summary_parts_v1_', '')] = JSON.parse(r.value) || {};
      } catch (e) {}
    }));
    const webSetOf = d => new Set(Object.values(newParts[d]).flatMap((box => Object.values(box).map((o => lc(o.website))))));
    const legacyDates = saveDates.filter((d => !stored[d] && Object.values(exMap[d] || {}).some((r => webSetOf(d).has(lc(r.website))))));
    let legacyPick = null;
    if (legacyDates.length) {
      const fmt = d => {
        const [y, m, dd] = String(d).split('-');
        return `${dd}/${m}/${y}`;
      };
      const pick = await Swal.fire({
        icon: 'question',
        title: 'วันนี้มียอดเก่าบันทึกไว้แล้ว',
        html: `วันที่ <b>${legacyDates.map(fmt).join(', ')}</b> มียอดที่บันทึกไว้ก่อนอัปเดตระบบ<br><br><div style="text-align:left;font-size:13px;line-height:1.7"><b>แทนที่ของเดิม</b> — ลบยอดเดิมของเว็บในไฟล์ชุดนี้ แล้วใช้ยอดใหม่แทน<br><b>บวกเพิ่มเข้าไป</b> — ยอดเดิมเป็นคนละกะกับไฟล์นี้ (เช่น บันทึกกะเช้าไว้แล้ว ตอนนี้อัปกะดึก)<br><span style="font-size:12px;opacity:.8">ถามแค่ครั้งนี้ หลังจากนี้ระบบแยกยอดกะเช้า 08:00–20:00 / กะดึก 20:00–08:00 ให้เอง อัปไฟล์เดิมซ้ำก็ไม่บวกซ้ำ</span></div>`,
        showDenyButton: true,
        showCancelButton: true,
        confirmButtonText: 'แทนที่ของเดิม',
        denyButtonText: 'บวกเพิ่มเข้าไป',
        cancelButtonText: 'ยกเลิก',
        confirmButtonColor: '#dc2626',
        denyButtonColor: '#16a34a'
      });
      if (pick.isDismissed) return;
      legacyPick = pick.isConfirmed ? 'replace' : 'add';
      Swal.fire({
        title: 'กำลังบันทึกข้อมูล...',
        allowOutsideClick: false,
        didOpen: () => Swal.showLoading()
      });
    }
    const upserts = [], deletes = [], partSaves = [];
    const num = (o, f) => Number(o && o[f]) || 0;
    for (const d of saveDates) {
      const isLegacy = legacyDates.includes(d);
      const webs = webSetOf(d);
      const target = {};
      Object.entries(exMap[d] || {}).forEach((([k, r]) => {
        if (isLegacy && legacyPick === 'replace' && webs.has(lc(r.website))) {
          deletes.push({
            date: d,
            employee_name: r.employee_name,
            website: r.website
          });
          return;
        }
        target[k] = {
          date: d,
          employee_name: r.employee_name,
          website: r.website,
          system: r.system || 'UNKNOWN',
          count: num(r, 'count'),
          total_amount: num(r, 'total_amount'),
          approved_count: num(r, 'approved_count'),
          reject_count: num(r, 'reject_count'),
          _db: true
        };
      }));
      const oldParts = isLegacy ? {} : stored[d] || {};
      const nextParts = isLegacy && legacyPick === 'replace' ? {} : {
        ...oldParts
      };
      Object.entries(newParts[d]).forEach((([p, box]) => {
        const oldAll = oldParts[p] || {};
        // เทียบ/หักลบเฉพาะเว็บที่อยู่ในไฟล์ชุดนี้ · เว็บอื่นที่เคยบันทึกไว้ในช่วงเดียวกัน (เช่น อัป Jun88 ไปแล้ว ตอนนี้อัป MK8) ต้องคงไว้ ไม่ถูกลบ
        const boxWebs = new Set(Object.values(box).map((o => lc(o.website))));
        const old = {}, keep = {};
        Object.entries(oldAll).forEach((([k, ov]) => { if (boxWebs.has(lc(ov.website))) old[k] = ov; else keep[k] = ov; }));
        new Set([ ...Object.keys(old), ...Object.keys(box) ]).forEach((k => {
          const nv = box[k], ov = old[k];
          const t = target[k] = target[k] || {
            date: d,
            employee_name: (nv || ov).employee_name,
            website: (nv || ov).website,
            system: (nv || ov).system || 'UNKNOWN',
            count: 0,
            total_amount: 0,
            approved_count: 0,
            reject_count: 0
          };
          [ 'count', 'total_amount', 'approved_count', 'reject_count' ].forEach((f => {
            t[f] = Math.max(0, t[f] + num(nv, f) - num(ov, f));
          }));
          if (nv && nv.system) t.system = nv.system;
          t._touched = true;
        }));
        nextParts[p] = { ...keep, ...box };
      }));
      Object.values(target).forEach((t => {
        if (!t._touched) return;
        t.total_amount = Math.round(t.total_amount * 100) / 100;
        if (t.count <= 0 && t.approved_count <= 0 && t.reject_count <= 0) {
          if (t._db) deletes.push({
            date: d,
            employee_name: t.employee_name,
            website: t.website
          });
          return;
        }
        upserts.push({
          date: d,
          employee_name: t.employee_name,
          website: t.website,
          system: t.system,
          count: t.count,
          total_amount: t.total_amount,
          approved_count: t.approved_count,
          reject_count: t.reject_count
        });
      }));
      partSaves.push({
        key: partKey(d),
        value: JSON.stringify(nextParts)
      });
    }
    const delGroups = {};
    deletes.forEach((x => {
      ((delGroups[`${x.date}\u0001${x.website}`] = delGroups[`${x.date}\u0001${x.website}`] || []).push(x.employee_name));
    }));
    for (const [gk, emps] of Object.entries(delGroups)) {
      const [d, w] = gk.split('\u0001');
      for (let i = 0; i < emps.length; i += 150) {
        const {error: delErr} = await appDB.from('transaction_daily_summary').delete().eq('date', d).eq('website', w).in('employee_name', emps.slice(i, i + 150));
        if (delErr) throw delErr;
      }
    }
    const finalInsertData = upserts;
    const chunkSize = 500;
    for (let i = 0; i < finalInsertData.length; i += chunkSize) {
      const chunk = finalInsertData.slice(i, i + chunkSize);
      window._sumCache = {};
      const {error: error} = await appDB.from('transaction_daily_summary').upsert(chunk, {
        onConflict: 'date,employee_name,website'
      });
      if (window.clearQueryCache) window.clearQueryCache('sum_');
      if (error) throw error;
    }
    if (partSaves.length) {
      const {error: psErr} = await appDB.from('settings').upsert(partSaves);
      if (psErr) throw new Error('บันทึกยอดแล้ว แต่บันทึกข้อมูลแยกกะไม่สำเร็จ: ' + psErr.message);
    }
    window.pendingFileNames = [];
    if (window._smFileSigs) window._smFileSigs.clear();
    const savedDates = saveDates.slice();
    window.uploadedFileDates.clear();
    if (window.clearQueryCache) window.clearQueryCache('sum_');
    await fetchAvailableDates();
    if (savedDates.length > 1 && typeof window.fetchMultipleHistoricalSummary === 'function') {
      window.selectedSummaryDates = new Set(savedDates);
      await window.fetchMultipleHistoricalSummary();
    } else {
      const d = savedDates[0] || fallbackDate;
      document.getElementById('summaryDateFilter').value = d;
      if (window.selectedSummaryDates) {
        window.selectedSummaryDates.clear();
        if (d) window.selectedSummaryDates.add(d);
      }
      await window.fetchHistoricalSummary(true);
    }
    const fallbackDateSent = savedDates[0] || fallbackDate;
    Swal.fire({
      icon: 'success',
      title: 'บันทึกสำเร็จ',
      timer: 1500,
      showConfirmButton: false
    });
    if (summarySubscription) {
      summarySubscription.send({
        type: 'broadcast',
        event: 'force_summary_reload',
        payload: {
          date: fallbackDateSent
        }
      });
    }
  } catch (e) {
    Swal.fire('Error', e.message, 'error');
  }
};

// อ่านประเภท OD/ODOL ของแต่ละ คน|เว็บ จาก snapshot ที่บันทึกไว้ (summary_parts_v1_<วัน>) เพราะตารางหลักไม่มีคอลัมน์นี้
// คืน od_type ต่อ คน|เว็บ และแนบ __shift = กะตามเวลาที่ทำรายการ (คีย์ "<วัน>|คน|เว็บ" และ "คน|เว็บ" ของวันล่าสุด)
window.smLoadOdTypes = async function(dates) {
  const out = {};
  const shiftByDate = {};
  try {
    const keys = (dates || []).filter(Boolean).map((d => `summary_parts_v1_${d}`));
    if (!keys.length) { Object.defineProperty(out, '__shift', { value: shiftByDate, enumerable: false }); return out; }
    const {data: data} = await appDB.from('settings').select('key, value').in('key', keys);
    (data || []).forEach((r => {
      let parts = {};
      try { parts = JSON.parse(r.value) || {}; } catch (e) {}
      Object.values(parts).forEach((box => Object.entries(box || {}).forEach((([k, o]) => { if (o && o.od_type) out[k] = o.od_type; }))));
      const d = r.key.replace('summary_parts_v1_', '');
      shiftByDate[d] = window.smShiftFromParts(parts);
    }));
  } catch (e) {}
  Object.defineProperty(out, '__shift', { value: shiftByDate, enumerable: false });
  return out;
};

window.fetchHistoricalSummary = async function(silent = false) {
  const dateVal = document.getElementById('summaryDateFilter') ? document.getElementById('summaryDateFilter').value : '';
  if (!dateVal) return;
  if (!silent) Swal.fire({
    title: 'กำลังดึงข้อมูลรายวัน...',
    allowOutsideClick: false,
    didOpen: () => Swal.showLoading()
  });
  try {
    if (typeof window.refreshUserListForSummary === 'function') {
      await window.refreshUserListForSummary();
    } else if (typeof fetchUsers === 'function') {
      try {
        await fetchUsers(true);
      } catch (e) {
        console.warn('fetchUsers refresh failed', e);
      }
    }
    const yesterdayStr = window.getYesterdayDateStr(dateVal);
    window._sumCache = window._sumCache || {};
    const _ck = `daily_${dateVal}`;
    const _now = Date.now();
    let _entry = window._sumCache[_ck];
    if (!_entry || !_entry.promise && _now - (_entry.ts || 0) > 2e4) {
      _entry = window._sumCache[_ck] = {
        ts: _now,
        promise: Promise.all([ window.selectAllRows((() => appDB.from('transaction_daily_summary').select('date, employee_name, website, count, approved_count, reject_count, total_amount').eq('date', dateVal).order('id', {
          ascending: true
        }))), window.selectAllRows((() => appDB.from('transaction_daily_summary').select('employee_name, website, count').eq('date', yesterdayStr).order('id', {
          ascending: true
        }))), window.selectAllRows((() => appDB.from('schedules').select('work_date, staff_name, shift_name').eq('work_date', dateVal).order('id', {
          ascending: true
        }))) ])
      };
      _entry.promise.then((r => {
        _entry.data = r;
        _entry.promise = null;
        _entry.ts = Date.now();
      })).catch((() => {
        delete window._sumCache[_ck];
      }));
    }
    const [todayRes, yestRes, schedulesRes] = _entry.promise ? await _entry.promise : _entry.data;
    if (todayRes.error) throw todayRes.error;
    const odTypes = await window.smLoadOdTypes([ dateVal ]);
    let yestMap = {};
    if (yestRes.data) {
      yestRes.data.forEach((r => yestMap[`${window.cleanKeyStr(r.employee_name, r.website)}`] = parseInt(r.count) || 0));
    }
    let schMap = {};
    if (schedulesRes && schedulesRes.data) {
      schedulesRes.data.forEach((s => schMap[`${s.work_date}_${(s.staff_name || '').toLowerCase().trim()}`] = s.shift_name));
    }
    if (todayRes.data && todayRes.data.length > 0) {
      let mappedData = todayRes.data.map((r => {
        const todayCount = parseInt(r.count) || 0;
        const yestCount = yestMap[window.cleanKeyStr(r.employee_name, r.website)] || 0;
        const appCount = r.approved_count !== undefined && r.approved_count !== null ? parseInt(r.approved_count) : todayCount;
        const rejCount = r.reject_count !== undefined && r.reject_count !== null ? parseInt(r.reject_count) : 0;
        let empKey = (r.employee_name || '').toLowerCase().trim();
        const realUser = typeof getRealDbUser === 'function' ? getRealDbUser(r.employee_name) : null;
        const actualShift = window.summaryShiftOf(r, empKey, realUser, schMap, (odTypes.__shift || {})[r.date]);
        if (window._debugSummaryShift) {
          console.log('[Shift Debug]', r.employee_name, {
            foundInUserList: !!realUser,
            rawAllowedShift: realUser ? realUser.allowed_shift : null,
            schedulesShift: schMap[`${r.date}_${empKey}`] || null,
            finalShift: actualShift
          });
        }
        return {
          date: r.date,
          empName: r.employee_name,
          website: r.website,
          system: r.system,
          count: todayCount,
          totalAmount: parseFloat(r.total_amount) || 0,
          shift: actualShift,
          odType: odTypes[`${empKey}|${String(r.website || '').trim().toLowerCase()}`] || 'ปกติ',
          yestCount: yestCount,
          approvedCount: appCount,
          rejectCount: rejCount
        };
      }));
      pendingSummaryData = mappedData;
      viewMode = 'history';
      renderSummaryDashboard();
      fetchLeaderboardData();
      if (!silent) {
        Swal.fire({
          icon: 'success',
          title: 'ดึงข้อมูลสำเร็จ',
          timer: 1e3,
          showConfirmButton: false
        });
      } else {
        Swal.close();
      }
    } else {
      pendingSummaryData = [];
      renderSummaryDashboard();
      fetchLeaderboardData();
      if (!silent) Swal.fire('ไม่มีข้อมูล', `ไม่มีข้อมูลสรุปยอดของวันที่ ${dateVal}`, 'info');
    }
  } catch (e) {
    if (!silent) Swal.fire('Error', e.message, 'error');
    console.error("Fetch Summary Error:", e);
  }
};
