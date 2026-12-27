let globalKbizBots = [];

const _kbEsc = v => String(v == null ? '' : v).replace(/[&<>"']/g, (c => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}[c])));

function getKbizTpl(templateId, data = {}) {
  const tpl = document.getElementById(templateId);
  if (!tpl) return '';
  let html = tpl.innerHTML;
  for (const key in data) {
    const val = data[key] !== undefined && data[key] !== null ? data[key] : '';
    html = html.split(`{{${key}}}`).join((key === 'statusColor' || key === 'bankBadge' || key === 'toggleHtml') ? val : _kbEsc(val));
  }
  return html;
}

window.kbizTab = function(tab) {
  const valid = [ 'bots', 'vps', 'tg', 'chrome', 'ocr' ];
  if (!valid.includes(tab)) tab = 'bots';
  try {
    sessionStorage.setItem('kbiz_tab', tab);
  } catch (e) {}
  document.querySelectorAll('#kbizApp .kb-tabs button').forEach((b => b.classList.toggle('on', b.dataset.kb === tab)));
  document.querySelectorAll('#kbizApp [data-kb-sec]').forEach((el => {
    el.style.display = el.dataset.kbSec === tab ? '' : 'none';
  }));
  const prev = window._kbizLastTab;
  window._kbizLastTab = tab;
  if (prev && prev !== tab) {
    if (tab === 'chrome' && typeof fetchChromeRefreshHistory === 'function') fetchChromeRefreshHistory();
    if (tab === 'ocr' && typeof fetchGoogleOcrStatus === 'function') fetchGoogleOcrStatus();
  }
};

async function _kbizReadBots() {
  const {data: data, error: error} = await appDB.from('settings').select('value').eq('key', 'kbiz_bots_data').maybeSingle();
  if (error) throw error;
  const arr = data && data.value ? JSON.parse(data.value) : [];
  return Array.isArray(arr) ? arr : [];
}

async function _kbizWriteBots(arr) {
  if (typeof window.clearSettingCache === 'function') window.clearSettingCache();
  const {error: error} = await appDB.from('settings').upsert([ {
    key: 'kbiz_bots_data',
    value: JSON.stringify(arr)
  } ]);
  if (error) throw error;
}

async function fetchKbizData() {
  const grid = document.getElementById('kbizGrid');
  if (!grid) return;
  let savedTab = 'bots';
  try {
    savedTab = sessionStorage.getItem('kbiz_tab') || 'bots';
  } catch (e) {}
  window.kbizTab(savedTab);
  grid.innerHTML = '<div class="col-span-full text-center py-20"><span class="material-icons animate-spin text-emerald-500 text-5xl mb-2">sync</span><br><span class="text-gray-400 font-bold">กำลังโหลดข้อมูลบอท...</span></div>';
  try {
    let rawData = await window.getSettingCached('kbiz_bots_data');
    if (!rawData) {
      const {data: data} = await appDB.from('settings').select('value').eq('key', 'kbiz_bots_data').maybeSingle();
      rawData = data?.value ?? null;
    }
    if (rawData) {
      globalKbizBots = JSON.parse(rawData);
      let needSave = false;
      globalKbizBots = globalKbizBots.map((b => {
        if (!b.id) {
          needSave = true;
          return {
            ...b,
            id: 'bot_' + Math.random().toString(36).substr(2, 9)
          };
        }
        return b;
      }));
      if (needSave) {
        window.clearSettingCache();
        await appDB.from('settings').upsert([ {
          key: 'kbiz_bots_data',
          value: JSON.stringify(globalKbizBots)
        } ]);
      }
    } else {
      globalKbizBots = [];
    }
    window._kbizBotsLoadOk = true;
    renderKbizGrid();
    fetchGoogleOcrStatus();
    fetchTelegramBotConfig();
    fetchChromeRefreshConfig();
    startVpsStatsPolling();
  } catch (e) {
    window._kbizBotsLoadOk = false;
    if (!Array.isArray(globalKbizBots)) globalKbizBots = [];
    renderKbizGrid();
    fetchGoogleOcrStatus();
    fetchTelegramBotConfig();
    startVpsStatsPolling();
  }
}

window.renderKbizGrid = function() {
  const grid = document.getElementById('kbizGrid');
  if (!grid) return;
  const term = document.getElementById('kbizSearchInput') ? document.getElementById('kbizSearchInput').value.toLowerCase() : '';
  const filtered = globalKbizBots.filter((b => String(b.machine_id || '').toLowerCase().includes(term) || String(b.display_name || '').toLowerCase().includes(term) || String(b.username || '').toLowerCase().includes(term)));
  const nOn = globalKbizBots.filter((b => b.is_active)).length;
  const tc = document.getElementById('kbizTabCount');
  if (tc) tc.textContent = globalKbizBots.length || '';
  const sl = document.getElementById('kbizStatLine');
  if (sl) sl.innerHTML = window._kbizBotsLoadOk === false ? '<span style="color:var(--k-red-tx)">โหลดรายชื่อบอทไม่สำเร็จ · รีเฟรชหน้าอีกครั้ง</span>' : `บอท <b>${globalKbizBots.length}</b> ตัว · เปิดใช้งาน <b>${nOn}</b> · ปิด <b>${globalKbizBots.length - nOn}</b>`;
  if (filtered.length === 0) {
    grid.innerHTML = `<div class="col-span-full flex flex-col items-center justify-center py-24 text-gray-400"><span class="material-icons text-7xl mb-3 opacity-20">smart_toy</span><span class="font-bold text-lg">ไม่พบบัญชีบอท</span></div>`;
    return;
  }
  const _mkToggle = (id, on) => {
    const bg = on ? '#10b981' : '#9ca3af';
    const left = on ? '22px' : '2px';
    const ti = on ? 'คลิกเพื่อปิดบอท' : 'คลิกเพื่อเปิดบอท';
    return '<span onclick="toggleKbizActive(\'' + id + '\')" title="' + ti + '" style="cursor:pointer;display:inline-block;width:44px;height:24px;border-radius:9999px;background:' + bg + ';position:relative;flex:0 0 auto;transition:background .2s"><span style="position:absolute;top:2px;left:' + left + ';width:20px;height:20px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.3);transition:left .2s"></span></span>';
  };
  grid.innerHTML = filtered.map((b => {
    const _bank = (b.bank || 'scb').toLowerCase();
    const _bkStyle = 'display:inline-flex;align-items:center;padding:1px 8px;border-radius:9999px;font-size:10px;font-weight:900;color:#fff;margin-left:6px;letter-spacing:.3px';
    const _bankBadge = _bank === 'kbiz'
      ? '<span style="' + _bkStyle + ';background:#16a34a">KBIZ</span>'
      : '<span style="' + _bkStyle + ';background:#7c3aed">SCB</span>';
    return getKbizTpl('tpl-kbiz-card', {
      id: b.id,
      machine_id: b.machine_id,
      bankBadge: _bankBadge,
      toggleHtml: _mkToggle(b.id, b.is_active),
      statusColor: b.is_active ? 'bg-emerald-500' : 'bg-gray-500',
      statusText: b.is_active ? 'เปิดใช้งาน' : 'ปิดใช้งาน',
      display_name: b.display_name || '-',
      username: b.username,
      password: b.password
    });
  })).join('');
};

window.openKbizModal = function() {
  document.getElementById('kbizModal').classList.remove('hidden');
  [ 'kbizEditId', 'kbizMachineId', 'kbizDisplayName', 'kbizUser', 'kbizPass' ].forEach((id => document.getElementById(id).value = ''));
  document.getElementById('kbizBank').value = 'scb';
  document.getElementById('kbizQrStaffTg').value = '';
  if (typeof kbizToggleBankFields === 'function') kbizToggleBankFields();
  document.getElementById('kbizModalTitle').innerHTML = '<span class="material-icons">smart_toy</span> เพิ่มบอทตัวใหม่';
};

window.kbizToggleBankFields = function() {
  const bank = (document.getElementById('kbizBank') || {}).value || 'scb';
  const wrap = document.getElementById('kbizQrWrap');
  if (wrap) wrap.style.display = (bank === 'kbiz') ? '' : 'none';
};

window.toggleKbizActive = async function(id) {
  try {
    const list = await _kbizReadBots();
    const i = list.findIndex((x => String(x.id) === String(id)));
    if (i === -1) return;
    const next = !list[i].is_active;
    list[i].is_active = next;
    // อัปเดตจอทันที (optimistic) แล้วค่อยเขียน
    globalKbizBots = list;
    renderKbizGrid();
    await _kbizWriteBots(list);
    if (window.Swal) Swal.fire({ icon:'success', title: next ? 'เปิดบอทแล้ว' : 'ปิดบอทแล้ว', timer: 1000, showConfirmButton:false });
  } catch (e) {
    if (window.Swal) Swal.fire('เปิด/ปิดไม่สำเร็จ', e.message || String(e), 'error');
    try { globalKbizBots = await _kbizReadBots(); } catch(_) {}
    renderKbizGrid();
  }
};

window.editKbizBot = function(id) {
  const b = globalKbizBots.find((x => String(x.id) === String(id)));
  if (!b) return;
  document.getElementById('kbizEditId').value = b.id;
  document.getElementById('kbizMachineId').value = b.machine_id;
  document.getElementById('kbizDisplayName').value = b.display_name || '';
  document.getElementById('kbizUser').value = b.username;
  document.getElementById('kbizPass').value = b.password;
  document.getElementById('kbizBank').value = (b.bank || 'scb');
  document.getElementById('kbizQrStaffTg').value = b.qr_staff_tg || '';
  if (typeof kbizToggleBankFields === 'function') kbizToggleBankFields();
  document.getElementById('kbizModalTitle').innerHTML = '<span class="material-icons text-amber-400">edit</span> แก้ไขข้อมูลบอท';
  document.getElementById('kbizModal').classList.remove('hidden');
};

window.saveKbizBot = async function(e) {
  e.preventDefault();
  if (window._kbizBotsLoadOk === false) return Swal.fire('ยังโหลดข้อมูลไม่สำเร็จ', 'รีเฟรชหน้าแล้วลองใหม่ (กันข้อมูลบอทหาย)', 'warning');
  const id = document.getElementById('kbizEditId').value;
  const mId = document.getElementById('kbizMachineId').value.trim();
  const dName = document.getElementById('kbizDisplayName').value.trim();
  const user = document.getElementById('kbizUser').value.trim();
  const pass = document.getElementById('kbizPass').value.trim();
  const bank = (document.getElementById('kbizBank').value || 'scb');
  const qrStaffTg = document.getElementById('kbizQrStaffTg').value.trim();
  if (!mId) return Swal.fire('ข้อมูลไม่ครบ', 'กรุณาใส่ชื่อเครื่อง', 'warning');
  Swal.fire({
    title: 'กำลังบันทึก...',
    didOpen: () => Swal.showLoading()
  });
  try {
    const list = await _kbizReadBots();
    if (list.some((b => String(b.machine_id || '').toLowerCase() === mId.toLowerCase() && String(b.id) !== String(id)))) {
      return Swal.fire('ข้อมูลซ้ำ', `ชื่อเครื่อง ${mId} มีในระบบแล้วครับ`, 'warning');
    }
    const rec = {
      id: id && id.trim() !== '' ? id : 'bot_' + Date.now(),
      machine_id: mId,
      display_name: dName,
      username: user,
      password: pass,
      bank: bank,
      qr_staff_tg: qrStaffTg
    };
    const idx = list.findIndex((x => String(x.id) === String(rec.id)));
    if (idx !== -1) list[idx] = {
      ...list[idx],
      ...rec
    }; else list.push({ ...rec, is_active: true });
    await _kbizWriteBots(list);
    globalKbizBots = list;
    document.getElementById('kbizModal').classList.add('hidden');
    renderKbizGrid();
    Swal.fire({
      icon: 'success',
      title: 'บันทึกสำเร็จ!',
      timer: 1500,
      showConfirmButton: false
    });
  } catch (err) {
    Swal.fire('บันทึกไม่สำเร็จ', err.message || String(err), 'error');
  }
};

window.deleteKbizBot = async function(id) {
  Swal.fire({
    title: 'ลบบัญชีบอทนี้?',
    text: "ลบแล้วจะไม่สามารถกู้คืนได้",
    icon: 'warning',
    showCancelButton: true,
    confirmButtonColor: '#d33',
    confirmButtonText: 'ลบทิ้งเลย'
  }).then((async result => {
    if (result.isConfirmed) {
      Swal.fire({
        title: 'กำลังลบ...',
        didOpen: () => Swal.showLoading()
      });
      try {
        const list = (await _kbizReadBots()).filter((b => String(b.id) !== String(id)));
        await _kbizWriteBots(list);
        globalKbizBots = list;
      } catch (err) {
        return Swal.fire('ลบไม่สำเร็จ', err.message || String(err), 'error');
      }
      renderKbizGrid();
      Swal.fire({
        icon: 'success',
        title: 'ลบสำเร็จ!',
        timer: 1500,
        showConfirmButton: false
      });
    }
  }));
};

if (window._kbizOcrTimer) clearInterval(window._kbizOcrTimer);

window._kbizOcrTimer = setInterval((() => {
  if (document.hidden) return;
  const badge = document.getElementById('gvStatusBadge');
  if (badge && badge.offsetParent !== null) fetchGoogleOcrStatus();
}), 3e4);

window._kbizRtSub = window._kbizRtSub || null;

window.kbizApplyRealtime = async function() {
  if (document.hidden) {
    window._kbizRtStale = true;
    return;
  }
  const keys = window._kbizRtKeys || new Set;
  window._kbizRtKeys = new Set;
  if (typeof window.clearSettingCache === 'function') window.clearSettingCache();
  const busy = sel => {
    const a = document.activeElement;
    return a && a.closest && a.closest(sel);
  };
  try {
    if (keys.has('kbiz_bots_data')) {
      globalKbizBots = await _kbizReadBots();
      window._kbizBotsLoadOk = true;
      renderKbizGrid();
    }
    if (keys.has('vps_stats') && typeof fetchVpsStats === 'function') fetchVpsStats();
    if (keys.has('telegram_bot_config') && !busy('[data-kb-sec="tg"] form') && typeof fetchTelegramBotConfig === 'function') fetchTelegramBotConfig();
    if (keys.has('chrome_refresh_config') && !busy('[data-kb-sec="chrome"] form') && typeof fetchChromeRefreshConfig === 'function') fetchChromeRefreshConfig();
    if (keys.has('chrome_refresh_history') && typeof fetchChromeRefreshHistory === 'function') fetchChromeRefreshHistory();
  } catch (e) {
    console.warn('kbiz realtime', e);
  }
};

if (!window._kbizVisBound) {
  window._kbizVisBound = true;
  document.addEventListener('visibilitychange', (() => {
    if (!document.hidden && window._kbizRtStale && window._currentPageName === 'kbiz') {
      window._kbizRtStale = false;
      window._kbizRtKeys = new Set([ 'kbiz_bots_data', 'vps_stats', 'chrome_refresh_history' ]);
      window.kbizApplyRealtime();
    }
  }));
}

window.subscribeKbizChanges = function() {
  if (typeof appDB === 'undefined' || !appDB) return;
  if (window._kbizRtSub) {
    try {
      appDB.removeChannel(window._kbizRtSub);
    } catch (e) {}
  }
  var KEYS = [ 'kbiz_bots_data', 'telegram_bot_config', 'vps_stats', 'chrome_refresh_config', 'chrome_refresh_history' ];
  window._kbizRtSub = appDB.channel('kbiz-updates').on('postgres_changes', {
    event: '*',
    schema: 'public',
    table: 'settings',
    filter: 'key=in.(' + KEYS.join(',') + ')'
  }, (function(payload) {
    if (window._currentPageName !== 'kbiz') return;
    var key = payload.new && payload.new.key || payload.old && payload.old.key;
    if (KEYS.indexOf(key) === -1) return;
    window._kbizRtKeys = window._kbizRtKeys || new Set;
    window._kbizRtKeys.add(key);
    clearTimeout(window._kbizRtTimer);
    window._kbizRtTimer = setTimeout(window.kbizApplyRealtime, 600);
  })).subscribe();
  if (typeof window.registerPageSubscription === 'function') window.registerPageSubscription(window._kbizRtSub);
};

const KBIT_SERVER_URL = 'https://k-bit-production-374d.up.railway.app';

const OCR_ENGINE_LABEL = {
  vision: 'Google Vision',
  gemini: 'Gemini Flash-Lite',
  ocrspace: 'OCR.space'
};

window.fetchGoogleOcrStatus = async function(manual) {
  const badge = document.getElementById('gvStatusBadge');
  if (!badge) return;
  if (manual) badge.innerHTML = '⏳ กำลังตรวจสอบ...';
  const set = (id, v) => {
    const el = document.getElementById(id);
    if (el) el.textContent = v;
  };
  try {
    const ctl = new AbortController;
    const t = setTimeout((() => ctl.abort()), 8e3);
    const r = await fetch(KBIT_SERVER_URL + '/api/ocr/health', {
      signal: ctl.signal,
      cache: 'no-store'
    });
    clearTimeout(t);
    const d = await r.json();
    const s = d.stats || {};
    const eng = d.engine || 'ocrspace';
    badge.innerHTML = '🟢 กำลังใช้: ' + (OCR_ENGINE_LABEL[eng] || eng);
    badge.className = 'bg-emerald-500/30 px-3 py-2 rounded-xl text-xs font-bold border border-emerald-300/50';
    document.querySelectorAll('.ocr-eng-btn').forEach((b => {
      const k = b.dataset.engine;
      const has = k === 'vision' ? d.google : k === 'gemini' ? d.gemini : true;
      const st = b.querySelector('.eng-state');
      b.classList.toggle('border-emerald-500', k === eng);
      b.classList.toggle('bg-emerald-50', k === eng);
      b.classList.toggle('dark:bg-emerald-900/20', k === eng);
      b.classList.toggle('opacity-50', !has);
      b.disabled = !has;
      if (st) st.innerHTML = k === eng ? '<span class="text-emerald-600">● กำลังใช้งาน</span>' : has ? '<span class="text-gray-400">○ พร้อมใช้ — กดเพื่อสลับ</span>' : '<span class="text-red-400">✕ ยังไม่ได้ตั้งคีย์ใน Railway</span>';
    }));
    set('gvOk', s.google_ok ?? 0);
    set('gmOk', s.gemini_ok ?? 0);
    set('gvFail', (s.google_fail ?? 0) + (s.gemini_fail ?? 0));
    set('gvFallback', (s.fallback_ok ?? 0) + (s.fallback_fail ?? 0));
    set('gvMs', s.last_ms != null ? s.last_ms : '—');
    set('gvLastEngine', s.last_engine ? 'มิลลิวินาที (' + (s.last_engine === 'google' ? 'Vision' : s.last_engine) + ')' : 'มิลลิวินาที');
    const b = d.budget || {}, rates = d.rates || {
      vision: .05,
      gemini: .01
    };
    const thb = v => '฿' + (Math.round(v * 100) / 100).toLocaleString('th-TH', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
    const paint = (key, start, used, calls, rate) => {
      const card = document.getElementById(key === 'vision' ? 'bgVisionCard' : 'bgGeminiCard');
      if (!card) return;
      const left = Math.max(0, (start || 0) - (used || 0));
      const pct = start ? Math.max(0, Math.min(100, left / start * 100)) : 0;
      const col = !start ? '#94a3b8' : pct > 50 ? '#10b981' : pct > 20 ? '#f59e0b' : '#ef4444';
      const label = !start ? '' : pct > 50 ? 'ปกติ' : pct > 20 ? 'เริ่มน้อย' : 'ใกล้หมด!';
      card.className = 'rounded-2xl p-5 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 transition-colors';
      card.style.borderLeft = '6px solid ' + col;
      const bg = getComputedStyle(card).backgroundColor.match(/\d+/g) || [ 255, 255, 255 ];
      const lum = .299 * bg[0] + .587 * bg[1] + .114 * bg[2];
      const fg = lum < 128 ? '#ffffff' : '#0f172a', sub = lum < 128 ? '#cbd5e1' : '#475569';
      card.style.color = fg;
      const id = key === 'vision' ? 'Vision' : 'Gemini';
      set('bg' + id + 'Left', start ? thb(left) : 'ยังไม่ตั้งยอด');
      const leftEl = document.getElementById('bg' + id + 'Left');
      if (leftEl) leftEl.style.color = fg;
      const infoEl = document.getElementById('bg' + id + 'Info');
      if (infoEl) infoEl.style.color = sub;
      const pctEl = document.getElementById('bg' + id + 'Pct');
      if (pctEl) {
        pctEl.textContent = start ? `เหลือ ${Math.round(pct)}% • ${label}` : '';
        pctEl.style.color = col;
      }
      const bar = document.getElementById('bg' + id + 'Bar');
      if (bar) {
        bar.style.width = pct + '%';
        bar.style.background = col;
      }
      set('bg' + id + 'Info', start ? `ตั้งต้น ${thb(start)} • ใช้ไป ${thb(used || 0)} (${(calls || 0).toLocaleString()} รูป) • ใช้ได้อีก ~${Math.floor(left / rate).toLocaleString()} รูป` : 'กด ✏️ ตั้งยอด แล้วใส่ยอดที่เห็นในหน้า Google');
    };
    paint('vision', b.vision_start, b.vision_used, b.vision_calls, rates.vision);
    paint('gemini', b.gemini_start, b.gemini_used, b.gemini_calls, rates.gemini);
    const low = [ 'vision', 'gemini' ].filter((k => b[k + '_start'] > 0 && (b[k + '_start'] - (b[k + '_used'] || 0)) / b[k + '_start'] <= .2));
    const tabBtn = document.querySelector('[data-kb="ocr"]');
    if (tabBtn) {
      let dot = tabBtn.querySelector('.ocr-low-dot');
      if (low.length && !dot) {
        dot = document.createElement('span');
        dot.className = 'ocr-low-dot';
        dot.style.cssText = 'width:8px;height:8px;border-radius:50%;background:#ef4444;display:inline-block;margin-left:4px';
        tabBtn.appendChild(dot);
      }
      if (!low.length && dot) dot.remove();
      tabBtn.title = low.length ? 'เงิน OCR เหลือไม่ถึง 20%: ' + low.map((k => OCR_ENGINE_LABEL[k])).join(', ') : '';
    }
    const sec = document.querySelector('[data-kb-sec="ocr"]');
    if (sec) sec.style.opacity = '';
    window.__ocrHistory = d.history || {};
    window.__ocrToday = d.today;
    window.__ocrRates = rates;
    renderUsage();
    const errEl = document.getElementById('gvLastError');
    if (errEl) {
      if (s.last_error) {
        errEl.classList.remove('hidden');
        errEl.textContent = '⚠️ ข้อผิดพลาดล่าสุด: ' + s.last_error;
      } else errEl.classList.add('hidden');
    }
  } catch (e) {
    badge.innerHTML = '🔴 ติดต่อเซิร์ฟเวอร์ไม่ได้ · ตัวเลขด้านล่างเป็นของเก่า';
    const sec = document.querySelector('[data-kb-sec="ocr"]');
    if (sec) sec.style.opacity = '.55';
    badge.className = 'bg-red-500/30 px-3 py-2 rounded-xl text-xs font-bold border border-red-300/50';
  }
};

window.setOcrEngine = async function(engine) {
  const badge = document.getElementById('gvStatusBadge');
  try {
    if (badge) badge.innerHTML = '⏳ กำลังสลับเป็น ' + (OCR_ENGINE_LABEL[engine] || engine) + '...';
    if (typeof window.clearSettingCache === 'function') window.clearSettingCache();
    const {error: error} = await appDB.from('settings').upsert([ {
      key: 'ocr_engine',
      value: JSON.stringify(engine)
    } ]);
    if (error) throw error;
    await new Promise((r => setTimeout(r, 400)));
    fetchGoogleOcrStatus(true);
  } catch (e) {
    if (badge) badge.innerHTML = '🔴 สลับไม่สำเร็จ: ' + (e.message || e);
  }
};

window.setOcrBudget = function(which) {
  const isV = which === 'vision';
  const label = isV ? 'เครดิต Google Cloud (Vision)' : 'เงินเติม Gemini';
  const hint = isV ? 'ดูจาก Google Cloud → Billing → "You have a credit"' : 'ดูจาก AI Studio → Projects → ยอด Prepay';
  const link = isV ? 'https://console.cloud.google.com/billing' : 'https://aistudio.google.com/projects';
  const accent = isV ? '#10b981' : '#0ea5e9';
  document.getElementById('ocrBudgetModal')?.remove();
  const wrap = document.createElement('div');
  wrap.id = 'ocrBudgetModal';
  wrap.innerHTML = `\n    <div style="position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;background:color-mix(in srgb,var(--k-panel2) 65.0%,transparent);backdrop-filter:blur(6px);animation:obFade .15s ease">\n      <div style="width:min(440px,92vw);background:linear-gradient(180deg,var(--k-panel),var(--k-panel2));border:1px solid color-mix(in srgb,var(--k-tx-strong) 8.0%,transparent);border-radius:20px;box-shadow:0 30px 80px rgba(0,0,0,.6),inset 0 1px 0 rgba(255,255,255,.06);overflow:hidden;animation:obPop .18s cubic-bezier(.2,.9,.3,1.2);font-family:inherit">\n        <div style="height:4px;background:linear-gradient(90deg,${accent},transparent)"></div>\n        <div style="padding:22px 24px 8px">\n          <div style="display:flex;align-items:center;gap:12px">\n            <div style="width:42px;height:42px;border-radius:12px;background:${accent}22;display:flex;align-items:center;justify-content:center;font-size:20px">💰</div>\n            <div>\n              <div style="font-size:16px;font-weight:900;color:var(--k-tx-strong)">ตั้งยอด${label}</div>\n              <div style="font-size:12px;color:var(--k-tx3);margin-top:2px">ระบบจะเริ่มนับใหม่จากยอดนี้ แล้วหักตามการใช้จริง</div>\n            </div>\n          </div>\n        </div>\n        <div style="padding:14px 24px 6px">\n          <label style="font-size:11px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:var(--k-tx3)">ยอดที่มีตอนนี้ (บาท)</label>\n          <div style="position:relative;margin-top:8px">\n            <span style="position:absolute;left:16px;top:50%;transform:translateY(-50%);font-size:20px;font-weight:900;color:${accent}">฿</span>\n            <input id="obInput" type="text" inputmode="decimal" placeholder="0.00" autocomplete="off"\n              style="width:100%;box-sizing:border-box;padding:14px 16px 14px 42px;border-radius:14px;border:1.5px solid color-mix(in srgb,var(--k-tx-strong) 10.0%,transparent);background:color-mix(in srgb,var(--k-tx-strong) 4.0%,transparent);color:var(--k-tx-strong);font-size:26px;font-weight:900;letter-spacing:.5px;outline:none;transition:border-color .15s,box-shadow .15s">\n          </div>\n          <div style="display:flex;gap:6px;margin-top:10px;flex-wrap:wrap" id="obQuick"></div>\n          <div style="font-size:12px;color:var(--k-tx3);margin-top:10px">💡 ${hint} · <a href="${link}" target="_blank" style="color:${accent};font-weight:700;text-decoration:none">เปิดดูยอดจริง ↗</a></div>\n          <div id="obErr" style="display:none;font-size:12px;color:var(--k-red-tx);font-weight:700;margin-top:8px"></div>\n        </div>\n        <div style="display:flex;gap:10px;justify-content:flex-end;padding:16px 24px 22px">\n          <button id="obCancel" style="padding:11px 18px;border-radius:12px;border:1px solid color-mix(in srgb,var(--k-tx-strong) 10.0%,transparent);background:transparent;color:var(--k-tx2);font-weight:800;font-size:13px;cursor:pointer">ยกเลิก</button>\n          <button id="obSave" style="padding:11px 22px;border-radius:12px;border:0;background:${accent};color:#04111a;font-weight:900;font-size:13px;cursor:pointer;box-shadow:0 8px 20px ${accent}55">บันทึกยอด</button>\n        </div>\n      </div>\n    </div>\n    <style>@keyframes obFade{from{opacity:0}to{opacity:1}}@keyframes obPop{from{opacity:0;transform:scale(.94) translateY(8px)}to{opacity:1;transform:none}}#obInput:focus{border-color:${accent};box-shadow:0 0 0 4px ${accent}33}</style>`;
  document.body.appendChild(wrap);
  const input = wrap.querySelector('#obInput'), err = wrap.querySelector('#obErr');
  const quick = wrap.querySelector('#obQuick');
  (isV ? [ 9869, 5e3, 3e3, 1e3 ] : [ 300, 500, 1e3, 2e3 ]).forEach((v => {
    const b = document.createElement('button');
    b.textContent = '฿' + v.toLocaleString();
    b.style.cssText = 'padding:6px 12px;border-radius:999px;border:1px solid rgba(255,255,255,.1);background:rgba(255,255,255,.04);color:#cbd5e1;font-weight:700;font-size:12px;cursor:pointer';
    b.onclick = () => {
      input.value = v;
      input.focus();
    };
    quick.appendChild(b);
  }));
  const close = () => wrap.remove();
  wrap.querySelector('#obCancel').onclick = close;
  wrap.firstElementChild.addEventListener('mousedown', (e => {
    if (e.target === wrap.firstElementChild) close();
  }));
  document.addEventListener('keydown', (function esc(e) {
    if (!document.body.contains(wrap)) return document.removeEventListener('keydown', esc);
    if (e.key === 'Escape') close();
  }));
  const save = async () => {
    const num = parseFloat(String(input.value).replace(/[^\d.]/g, ''));
    if (isNaN(num) || num < 0) {
      err.style.display = '';
      err.textContent = 'ใส่ตัวเลขบาท เช่น 9869';
      input.focus();
      return;
    }
    const btn = wrap.querySelector('#obSave');
    btn.textContent = '⏳ กำลังบันทึก...';
    btn.disabled = true;
    try {
      if (typeof window.clearSettingCache === 'function') window.clearSettingCache();
      const {data: data} = await appDB.from('settings').select('value').eq('key', 'ocr_budget').maybeSingle();
      const b = data && data.value ? JSON.parse(data.value) : {};
      if (isV) {
        b.vision_start = num;
        b.vision_used = 0;
        b.vision_calls = 0;
        b.vision_reset_at = Date.now();
      } else {
        b.gemini_start = num;
        b.gemini_used = 0;
        b.gemini_calls = 0;
        b.gemini_reset_at = Date.now();
      }
      const {error: error} = await appDB.from('settings').upsert([ {
        key: 'ocr_budget',
        value: JSON.stringify(b)
      } ]);
      if (error) throw error;
      btn.textContent = '✅ บันทึกแล้ว';
      setTimeout((() => {
        close();
        fetchGoogleOcrStatus(true);
      }), 400);
    } catch (e) {
      err.style.display = '';
      err.textContent = 'บันทึกไม่สำเร็จ: ' + (e.message || e);
      btn.textContent = 'บันทึกยอด';
      btn.disabled = false;
    }
  };
  wrap.querySelector('#obSave').onclick = save;
  input.addEventListener('keydown', (e => {
    if (e.key === 'Enter') save();
  }));
  setTimeout((() => input.focus()), 50);
};

let usagePeriod = 'today', usageDate = '';

window.renderUsage = function() {
  const H = window.__ocrHistory || {}, today = window.__ocrToday || new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10);
  const dayShift = n => new Date(new Date(today + 'T00:00:00Z').getTime() - n * 864e5).toISOString().slice(0, 10);
  let days = [], title = '';
  if (usageDate) {
    days = [ usageDate ];
    title = 'วันที่ ' + usageDate;
  } else if (usagePeriod === 'today') {
    days = [ today ];
    title = 'วันนี้ (' + today + ')';
  } else if (usagePeriod === 'yesterday') {
    days = [ dayShift(1) ];
    title = 'เมื่อวาน (' + dayShift(1) + ')';
  } else if (usagePeriod === 'all') {
    days = Object.keys(H);
    title = 'ย้อนหลังสูงสุด 90 วัน (' + days.length + ' วันที่มีข้อมูล)';
  } else {
    const n = parseInt(usagePeriod, 10);
    for (let i = 0; i < n; i++) days.push(dayShift(i));
    title = n + ' วันล่าสุด (' + dayShift(n - 1) + ' → ' + today + ')';
  }
  const sum = {
    vision: 0,
    gemini: 0,
    fallback: 0,
    vision_thb: 0,
    gemini_thb: 0
  };
  days.forEach((dk => {
    const h = H[dk];
    if (!h) return;
    for (const k in sum) sum[k] += h[k] || 0;
  }));
  const thb = v => '฿' + (Math.round(v * 100) / 100).toLocaleString('th-TH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
  const set = (id, v) => {
    const el = document.getElementById(id);
    if (el) el.textContent = v;
  };
  set('usageTitle', title);
  set('usVision', sum.vision.toLocaleString());
  set('usVisionThb', thb(sum.vision_thb));
  set('usGemini', sum.gemini.toLocaleString());
  set('usGeminiThb', thb(sum.gemini_thb));
  set('usFallback', sum.fallback.toLocaleString());
  set('usTotalThb', thb(sum.vision_thb + sum.gemini_thb));
  set('usTotalN', (sum.vision + sum.gemini + sum.fallback).toLocaleString() + ' รูป');
  document.querySelectorAll('.usage-p').forEach((btn => {
    const on = !usageDate && btn.dataset.p === usagePeriod;
    btn.className = 'usage-p px-3 py-1.5 rounded-lg text-xs font-bold ' + (on ? 'bg-indigo-500 text-white' : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700');
  }));
};

document.addEventListener('click', (e => {
  const btn = e.target.closest('.usage-p');
  if (!btn) return;
  usagePeriod = btn.dataset.p;
  usageDate = '';
  const di = document.getElementById('usageDate');
  if (di) di.value = '';
  renderUsage();
}));

document.addEventListener('change', (e => {
  if (e.target && e.target.id === 'usageDate') {
    usageDate = e.target.value;
    renderUsage();
  }
}));
