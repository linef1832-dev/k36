const OD_CFG_KEY = 'od_form_config';

let odCfgData = {
  webs: [],
  promos: {},
  reasons: [],
  server_url: 'https://od-form-bot-production.up.railway.app',
  chat_id: '',
  odol: {
    notes: [ 'เก็งกำไร' ],
    default_note: 'เก็งกำไร',
    chat_id: ''
  },
  big: {
    chat_id: ''
  },
  pull: {
    chat_id: ''
  },
  lock: {
    notes: [],
    chat_id: ''
  },
  tags: {
    day: '',
    night: '',
    day_start: '08:00',
    night_start: '20:00',
    map: []
  },
  audit: {
    chat_id: '',
    edit_enabled: true,
    delete_enabled: true,
    templates: {
      edit: '',
      delete: ''
    }
  },
  bot: {
    token: '',
    enabled: true
  },
  templates: {
    od: '',
    odol: '',
    big: '',
    big_na: '',
    pull: '',
    lock: ''
  }
};

const OD_TPL_KEYS = [ 'od', 'odol', 'big', 'big_na', 'pull', 'lock', 'audit_edit', 'audit_delete' ];

const OD_TPL_SUF = {
  od: 'Od',
  odol: 'Odol',
  big: 'Big',
  big_na: 'BigNa',
  pull: 'Pull',
  lock: 'Lock',
  audit_edit: 'AuditEdit',
  audit_delete: 'AuditDelete'
};

const OD_TPL_DEFAULT = {
  od: "❌ OD ตัดเครดิตผิดเงื่อนไข OD ❌\n\nเว็บ : {เว็บ}\n\nยูสเซอร์ : {ยูส}\n\nรหัสโปรโมชั่น : {โปร}\n\nสาเหตุ : {สาเหตุ}\n\nBY: {ผู้ส่ง}",
  odol: "เว็บ : {เว็บ}\n\nยูส :\n{รายการยูส}\n\nชื่อ : {ชื่อ}\n\nหมายเหตุ : {หมายเหตุ}\n\nBY: {ผู้ส่ง}",
  big: "💰 ยอดถอนใหญ่ 💰\n\nเว็บ : {เว็บ}\n\nยูสเซอร์ : {ยูส}\nจำนวนเงิน : {จำนวนเงิน}\n\nBY: {ผู้ส่ง}",
  big_na: "💰 ยอดถอนใหญ่ 💰\n\nเว็บ : {เว็บ}\n\nยูสเซอร์ : {ยูส}\n\nBY: {ผู้ส่ง}",
  pull: "💸 ดึงเงินคืนออกจากเกม 💸\n\nเว็บ : {เว็บ}\n\nยูสเซอร์ : {ยูส}\n\nBY: {ผู้ส่ง}",
  lock: "🔒 ล็อคบัญชีธนาคาร 🔒\n\nเว็บ : {เว็บ}\n\nยูสเซอร์ : {ยูส}\n\nเลขบัญชีธนาคาร : {เลขบัญชี}\n\nBY: {ผู้ส่ง}",
  audit_edit: "———\n✏️ แก้ไขโดย {ผู้ส่ง} · {เวลา}\n{การเปลี่ยนแปลง}\n{คนรับงาน}",
  audit_delete: "🗑️ มีการลบข้อความในกลุ่ม\n👤 โดย: {ผู้ส่ง}\n🕐 {เวลา}\n\nข้อความที่ถูกลบ:\n{ข้อความเดิม}\n{คนรับงาน}"
};

const OD_TPL_VARS = {
  od: [ '{เว็บ}', '{ยูส}', '{โปร}', '{สาเหตุ}', '{แท็ก}', '{ผู้ส่ง}', '{วันที่}', '{เวลา}' ],
  odol: [ '{เว็บ}', '{รายการยูส}', '{จำนวนยูส}', '{ชื่อ}', '{หมายเหตุ}', '{แท็ก}', '{ผู้ส่ง}', '{วันที่}', '{เวลา}' ],
  big: [ '{เว็บ}', '{ยูส}', '{จำนวนเงิน}', '{แท็ก}', '{ผู้ส่ง}', '{วันที่}', '{เวลา}' ],
  big_na: [ '{เว็บ}', '{ยูส}', '{แท็ก}', '{ผู้ส่ง}', '{วันที่}', '{เวลา}' ],
  pull: [ '{เว็บ}', '{ยูส}', '{แท็ก}', '{ผู้ส่ง}', '{วันที่}', '{เวลา}' ],
  lock: [ '{เว็บ}', '{ยูส}', '{ธนาคาร}', '{เลขบัญชี}', '{รายการบัญชี}', '{จำนวนบัญชี}', '{หมายเหตุ}', '{แท็ก}', '{ผู้ส่ง}', '{วันที่}', '{เวลา}' ],
  audit_edit: [ '{ผู้ส่ง}', '{เวลา}', '{การเปลี่ยนแปลง}', '{คนรับงาน}' ],
  audit_delete: [ '{ผู้ส่ง}', '{เวลา}', '{ข้อความเดิม}', '{คนรับงาน}' ]
};

const OD_TPL_SAMPLE = {
  od: {
    '{เว็บ}': 'WEB',
    '{ยูส}': 'kaewoon1990',
    '{โปร}': 'KM68',
    '{สาเหตุ}': 'ตรวจพบหลายยูสเซอร์รับโปรโมชั่น',
    '{แท็ก}': '@somchai @somsri',
    '{ผู้ส่ง}': 'BIRD',
    '{วันที่}': '21/08/2569',
    '{เวลา}': '14:32'
  },
  odol: {
    '{เว็บ}': 'WEB',
    '{รายการยูส}': '1. 0993728365\n2. es181147\n3. es18112547',
    '{จำนวนยูส}': '3',
    '{ชื่อ}': 'พีระพงศ์ ขวัญเกื้อ',
    '{หมายเหตุ}': 'เก็งกำไร',
    '{แท็ก}': '@somchai @somsri',
    '{ผู้ส่ง}': 'BIRD',
    '{วันที่}': '21/08/2569',
    '{เวลา}': '14:32'
  },
  big: {
    '{เว็บ}': 'WEB',
    '{ยูส}': 'test1',
    '{จำนวนเงิน}': '50,000',
    '{แท็ก}': '@somchai @somsri',
    '{ผู้ส่ง}': 'BIRD',
    '{วันที่}': '21/08/2569',
    '{เวลา}': '14:32'
  },
  big_na: {
    '{เว็บ}': 'WEB',
    '{ยูส}': 'test1',
    '{แท็ก}': '@somchai @somsri',
    '{ผู้ส่ง}': 'BIRD',
    '{วันที่}': '21/08/2569',
    '{เวลา}': '14:32'
  },
  pull: {
    '{เว็บ}': 'WEB',
    '{ยูส}': 'test1',
    '{แท็ก}': '@somchai @somsri',
    '{ผู้ส่ง}': 'BIRD',
    '{วันที่}': '21/08/2569',
    '{เวลา}': '14:32'
  },
  lock: {
    '{เว็บ}': 'WEB',
    '{ยูส}': 'kaewoon1990',
    '{ธนาคาร}': 'กสิกรไทย',
    '{เลขบัญชี}': '1234567890 กสิกรไทย',
    '{รายการบัญชี}': '1. 1234567890 กสิกรไทย\n2. 9876543210 กสิกรไทย',
    '{จำนวนบัญชี}': '2',
    '{หมายเหตุ}': 'บัญชีม้า',
    '{แท็ก}': '@somchai @somsri',
    '{ผู้ส่ง}': 'BIRD',
    '{วันที่}': '21/08/2569',
    '{เวลา}': '14:32'
  },
  audit_edit: {
    '{ผู้ส่ง}': 'admin',
    '{เวลา}': '28 ส.ค. 2569 23:21',
    '{การเปลี่ยนแปลง}': '• ยูสเซอร์ : test1 → test2\n• จำนวนเงิน : 50,000 → 100,000',
    '{คนรับงาน}': '👉 สมชาย รายการที่รับไว้ถูกแก้ไข'
  },
  audit_delete: {
    '{ผู้ส่ง}': 'admin',
    '{เวลา}': '28 ส.ค. 2569 23:21',
    '{ข้อความเดิม}': '💰 ยอดถอนใหญ่ 💰\nเว็บ : MK8\nยูสเซอร์ : test1',
    '{คนรับงาน}': '👉 สมชาย รายการที่รับไว้ถูกลบ'
  }
};

const odCfg_h = v => String(v == null ? '' : v).replace(/[&<>"']/g, (c => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}[c])));

const odCfg_js = v => odCfg_h(String(v == null ? '' : v).replace(/\\/g, '\\\\').replace(/'/g, "\\'"));

window._odCfgDirty = false;

function odCfg_markDirty() {
  window._odCfgDirty = true;
  odCfg_syncSaveBar();
}

function odCfg_syncSaveBar() {
  const bar = document.getElementById('ocSaveBar');
  if (!bar) return;
  bar.classList.toggle('dirty', !!window._odCfgDirty);
  const t = document.getElementById('ocSaveBarText');
  if (t) t.textContent = window._odCfgDirty ? 'มีการแก้ไขที่ยังไม่บันทึก' : 'ค่าทั้งหมดบันทึกแล้ว';
}

window.odCfg_go = function(id) {
  const el = document.getElementById(id);
  if (!el) return;
  document.querySelectorAll('#odConfigApp .oc-sec').forEach((sec => {
    sec.style.display = sec.id === id ? '' : 'none';
  }));
  document.querySelectorAll('#odConfigApp .oc-nav button').forEach((b => b.classList.toggle('on', b.dataset.sec === id)));
  try {
    sessionStorage.setItem('od_cfg_tab', id);
  } catch (e) {}
  const app = document.getElementById('odConfigApp');
  const sc = app && (app.closest('#app-content') || app.parentElement);
  if (sc && sc.scrollTop > 0) sc.scrollTo({
    top: 0,
    behavior: 'smooth'
  });
};

function odCfg_bindNavSpy() {
  const app = document.getElementById('odConfigApp');
  if (app && !app.dataset.tabInit) {
    app.dataset.tabInit = '1';
    let t = 'ocSecBot';
    try {
      t = sessionStorage.getItem('od_cfg_tab') || t;
    } catch (e) {}
    if (!document.getElementById(t)) t = 'ocSecBot';
    window.odCfg_go(t);
  }
  return;
}
function odCfg_bindNavSpy_unused(app) {
  if (!app || app.dataset.navSpy || typeof IntersectionObserver === 'undefined') return;
  app.dataset.navSpy = '1';
  const io = new IntersectionObserver((entries => {
    entries.forEach((en => {
      if (!en.isIntersecting) return;
      document.querySelectorAll('#odConfigApp .oc-nav button').forEach((b => b.classList.toggle('on', b.dataset.sec === en.target.id)));
    }));
  }), {
    rootMargin: '-90px 0px -60% 0px',
    threshold: 0
  });
  app.querySelectorAll('.oc-sec').forEach((sec => io.observe(sec)));
}

window.odCfg_tplPick = function(k) {
  const isAudit = k === 'audit_edit' || k === 'audit_delete';
  if (typeof odCfg_tplView === 'function') odCfg_tplView(isAudit ? 'audit' : 'send');
  document.querySelectorAll('#odConfigApp .oc-tpl').forEach((el => {
    el.style.display = el.dataset.tpl === k ? '' : 'none';
  }));
  document.querySelectorAll('#ocTplTabs .oc-tab').forEach((b => b.classList.toggle('on', b.dataset.tpl === k)));
};

function odCfg_bindDirtyOnce() {
  const app = document.getElementById('odConfigApp');
  if (!app || app._dirtyBound) return;
  app._dirtyBound = true;
  const mark = e => {
    if (e.target && e.target.closest && !e.target.closest('#odCfgHistSection, #odCfgEditModal') && e.target.id !== 'odCfgAdminKey' && !String(e.target.id || '').startsWith('odCfgHist')) odCfg_markDirty();
  };
  app.addEventListener('input', mark);
  app.addEventListener('change', mark);
}

const odCfg_clean = v => String(v == null ? '' : v).trim();

function odCfg_renderTplVars() {
  OD_TPL_KEYS.forEach((k => {
    const box = document.getElementById('odCfgTplVars' + OD_TPL_SUF[k]);
    if (!box) return;
    box.innerHTML = OD_TPL_VARS[k].map((v => `<button type="button" onclick="odCfg_insertVar('${k}','${v}')" class="text-xs px-2 py-0.5 rounded-md bg-blue-900/40 text-blue-300 border border-blue-700/40 hover:bg-blue-800/60">${v}</button>`)).join('');
  }));
}

window.odCfg_insertVar = function(k, v) {
  const ta = document.getElementById('odCfgTpl' + OD_TPL_SUF[k]);
  const s = ta.selectionStart, e = ta.selectionEnd;
  ta.value = ta.value.slice(0, s) + v + ta.value.slice(e);
  ta.selectionStart = ta.selectionEnd = s + v.length;
  ta.focus();
  odCfg_tplPreview();
};

window.odCfg_resetTpl = function(k) {
  document.getElementById('odCfgTpl' + OD_TPL_SUF[k]).value = OD_TPL_DEFAULT[k];
  odCfg_tplPreview();
};

function odCfg_fillTpl(tpl, map) {
  let out = tpl || '';
  Object.entries(map).forEach((([k, v]) => {
    out = out.split(k).join(v);
  }));
  return out;
}

function odCfg_tplUnknown(k, tpl) {
  const found = tpl.match(/\{[^{}\n]*\}/g) || [];
  return [ ...new Set(found.filter((v => !OD_TPL_VARS[k].includes(v)))) ];
}

function odCfg_tplWarn(k, list) {
  const id = 'odCfgTplWarn' + OD_TPL_SUF[k];
  let el = document.getElementById(id);
  const ta = document.getElementById('odCfgTpl' + OD_TPL_SUF[k]);
  if (!el) {
    el = document.createElement('div');
    el.id = id;
    el.className = 'text-xs mt-1';
    ta.insertAdjacentElement('afterend', el);
  }
  if (list.length) {
    el.innerHTML = `⚠️ <span class="text-red-400 font-bold">ไม่รู้จักตัวแปร: ${list.join(' ')}</span> <span class="text-gray-400">— ใช้ได้เฉพาะปุ่มด้านบน</span>`;
    ta.classList.add('border-red-500');
  } else {
    el.innerHTML = '';
    ta.classList.remove('border-red-500');
  }
}

window.odCfg_tplPreview = function() {
  OD_TPL_KEYS.forEach((k => {
    const suf = OD_TPL_SUF[k];
    const ta = document.getElementById('odCfgTpl' + suf);
    if (!ta) return;
    const prev = document.getElementById('odCfgTplPrev' + suf);
    if (prev) prev.textContent = odCfg_fillTpl(ta.value || OD_TPL_DEFAULT[k], OD_TPL_SAMPLE[k]);
    odCfg_tplWarn(k, odCfg_tplUnknown(k, ta.value));
  }));
};

window.initOdConfig = async function(opts = {}) {
  const isAdmin = canPerm('od_config');
  if (!isAdmin && !window.hasUserPerm('od_config')) {
    document.getElementById('odConfigApp').innerHTML = `\n            <div class="flex flex-col items-center justify-center h-64 text-gray-400">\n                <span class="material-icons text-6xl mb-3 text-red-400">lock</span>\n                <p class="font-bold text-lg text-white">ไม่มีสิทธิ์เข้าถึงหน้านี้</p>\n                <p class="text-sm mt-1">กรุณาติดต่อผู้ดูแลระบบ</p>\n            </div>`;
    return;
  }
  if (!opts.fromRealtime) odCfg_showStatus('กำลังโหลดข้อมูล...', 'loading');
  window._odCfgLoadedNow = false;
  try {
    const {data: data, error: error} = await appDB.from('settings').select('value').eq('key', OD_CFG_KEY).maybeSingle();
    if (error) throw error;
    window._odCfgLoadOk = true;
    window._odCfgLoadedNow = true;
    if (data && data.value) {
      const parsed = typeof data.value === 'string' ? JSON.parse(data.value) : data.value;
      odCfgData = {
        ...odCfgData,
        ...parsed
      };
      odCfgData.odol = {
        notes: [ 'เก็งกำไร' ],
        default_note: 'เก็งกำไร',
        chat_id: '',
        ...parsed.odol || {}
      };
      odCfgData.big = {
        chat_id: '',
        ...parsed.big || {}
      };
      odCfgData.pull = {
        chat_id: '',
        ...parsed.pull || {}
      };
      odCfgData.lock = {
        notes: [],
        chat_id: '',
        ...parsed.lock || {}
      };
      if (!Array.isArray(odCfgData.lock.notes)) odCfgData.lock.notes = [];
      odCfgData.tags = {
        day: '',
        night: '',
        day_start: '08:00',
        night_start: '20:00',
        map: [],
        ...parsed.tags || {}
      };
      odCfgData.audit = {
        chat_id: '',
        ...parsed.audit || {}
      };
      const _oldEn = parsed.audit?.enabled !== false;
      odCfgData.audit.edit_enabled = parsed.audit?.edit_enabled ?? _oldEn;
      odCfgData.audit.delete_enabled = parsed.audit?.delete_enabled ?? _oldEn;
      odCfgData.audit.templates = {
        edit: '',
        delete: '',
        ...parsed.audit && parsed.audit.templates || {}
      };
      odCfgData.bot = {
        token: '',
        enabled: true,
        ...parsed.bot || {}
      };
      odCfgData.templates = {
        od: '',
        odol: '',
        big: '',
        big_na: '',
        pull: '',
        lock: '',
        ...parsed.templates || {}
      };
    } else {
      odCfgData = {
        webs: [],
        promos: {},
        reasons: [ 'ตรวจพบหลายยูสเซอร์รับโปรโมชั่น' ],
        server_url: 'https://od-form-bot-production.up.railway.app',
        chat_id: '',
        odol: {
          notes: [ 'เก็งกำไร' ],
          default_note: 'เก็งกำไร',
          chat_id: ''
        },
        big: {
          chat_id: ''
        },
        pull: {
          chat_id: ''
        },
        lock: {
          notes: [],
          chat_id: ''
        },
        tags: {
          day: '',
          night: '',
          day_start: '08:00',
          night_start: '20:00',
          map: []
        },
        audit: {
          chat_id: '',
          edit_enabled: true,
          delete_enabled: true,
          templates: {
            edit: '',
            delete: ''
          }
        },
        bot: {
          token: '',
          enabled: true
        },
        templates: {
          od: '',
          odol: '',
          big: '',
          big_na: '',
          pull: '',
          lock: ''
        }
      };
    }
    // (2) เก็บค่าที่โหลดมา ไว้เทียบตอนบันทึก — ส่วนที่หน้านี้ไม่ได้แก้ จะใช้ค่าล่าสุดในฐานข้อมูล (ไม่ทับคนอื่น)
    window._odCfgBase = JSON.parse(JSON.stringify(odCfgData));
    if ((typeof GLOBAL_USER_LIST === 'undefined' || !GLOBAL_USER_LIST || !GLOBAL_USER_LIST.length) && typeof fetchUsers === 'function') {
      try {
        await fetchUsers();
      } catch (_) {}
    }
    odCfg_renderAll();
    window._odCfgDirty = false;
    odCfg_bindDirtyOnce();
    odCfg_syncSaveBar();
    odCfg_bindNavSpy();
    if (opts.fromRealtime) {
      odCfg_showStatus('🔄 มีการบันทึกการตั้งค่าจากเครื่องอื่น — อัปเดตค่าบนจอให้แล้ว', 'success');
      setTimeout((() => odCfg_hideStatus()), 3e3);
      return;
    }
    odCfgHist_initDates();
    const bindOnce = (id, ev, fn) => {
      const el = document.getElementById(id);
      if (el && !el._bound) {
        el._bound = true;
        el.addEventListener(ev, fn);
      }
    };
    bindOnce('odCfgHistLoad', 'click', (() => odCfgHist_load()));
    bindOnce('odCfgHistResendAll', 'click', (() => odCfgHist_resendAll()));
    bindOnce('odCfgHistSearch', 'keydown', (e => {
      if (e.key === 'Enter') odCfgHist_load();
    }));
    bindOnce('odCfgHistFrom', 'change', (() => odCfgHist_load()));
    bindOnce('odCfgHistTo', 'change', (() => odCfgHist_load()));
    bindOnce('odCfgHistStatus', 'change', (() => odCfgHist_load()));
    bindOnce('odCfgHistForm', 'change', (() => odCfgHist_load()));
    odCfgHist_load({
      quietNoKey: true
    });
    odCfg_showStatus('โหลดข้อมูลสำเร็จ', 'success');
    setTimeout((() => odCfg_hideStatus()), 2e3);
  } catch (e) {
    if (!window._odCfgLoadedNow) window._odCfgLoadOk = false;
    odCfg_showStatus('โหลดไม่สำเร็จ: ' + e.message + ' · รีเฟรชหน้าอีกครั้ง (ระหว่างนี้บันทึกไม่ได้ เพื่อกันค่าเดิมถูกทับ)', 'error');
  }
};

// (2) รวมค่า 3 ทาง: ส่วนที่หน้านี้แก้ (ต่างจากตอนโหลด) ใช้ของเรา · ส่วนที่ไม่ได้แก้ ใช้ค่าล่าสุดในฐานข้อมูล
// ลงลึก 2 ชั้น (เช่น tags.day แยกจาก tags.map, promos ทีละเว็บ) — กันทับ "ซิงค์ @ ตามกะ" / "เปลี่ยนชื่อเว็บ" / แอดมินอีกคน
function odCfg_merge3(base, mine, cur, depth) {
  const J = v => JSON.stringify(v === undefined ? null : v);
  const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
  if (!isObj(mine) || !isObj(cur) || !isObj(base) || depth <= 0) return J(mine) !== J(base) ? mine : cur;
  const out = {};
  new Set([ ...Object.keys(cur), ...Object.keys(mine), ...Object.keys(base) ]).forEach((k => {
    const inMine = k in mine, inBase = k in base;
    if (!inMine && inBase) return; // หน้านี้ลบคีย์นี้ทิ้ง
    if (!inMine) { out[k] = cur[k]; return; }
    if (!(k in cur) && inBase && J(mine[k]) === J(base[k])) return; // คนอื่นลบ และเราไม่ได้แก้
    out[k] = k in cur ? odCfg_merge3(inBase ? base[k] : undefined, mine[k], cur[k], depth - 1) : mine[k];
  }));
  return out;
}

window.odCfg_save = async function(opts = {}) {
  if (window._odCfgLoadOk === false) {
    odCfg_showStatus('❌ ยังโหลดการตั้งค่าเดิมไม่สำเร็จ จึงยังบันทึกไม่ได้ (กันค่าเดิมถูกทับ) · รีเฟรชหน้าแล้วลองใหม่', 'error');
    return false;
  }
  odCfg_showStatus('กำลังบันทึก...', 'loading');
  try {
    odCfgData.server_url = document.getElementById('odCfgServerUrl').value.trim();
    odCfgData.chat_id = document.getElementById('odCfgChatId').value.trim();
    odCfgData.odol.chat_id = document.getElementById('odCfgOdolChatId').value.trim();
    odCfgData.big.chat_id = document.getElementById('odCfgBigChatId').value.trim();
    if (!odCfgData.pull) odCfgData.pull = { chat_id: '' };
    odCfgData.pull.chat_id = (document.getElementById('odCfgPullChatId') || { value: '' }).value.trim();
    odCfgData.lock.chat_id = (document.getElementById('odCfgLockChatId') || {
      value: ''
    }).value.trim();
    // (6) แถว @ ที่หาพนักงานไม่เจอ — เดิมหายไปเงียบๆ ตอนบันทึก → ตอนนี้แจ้งก่อน
    const _rawMap = odCfg_readTagMapRaw();
    const _badMap = _rawMap.filter((r => String(r.handle || '').trim() && !r.user_id));
    if (_badMap.length && !opts.skipTagCheck) {
      const ok = await Swal.fire({ icon: 'warning', title: 'มี @ ที่หาชื่อพนักงานไม่เจอ', html: `${_badMap.map((r => `<b>${odCfg_h(r.handle)}</b> → "${odCfg_h(r.name || '-')}"`)).join('<br>')}<br><br>ถ้าบันทึกต่อ แถวเหล่านี้จะถูกเอาออก`, showCancelButton: true, confirmButtonText: 'บันทึกต่อ', cancelButtonText: 'กลับไปแก้' });
      if (!ok.isConfirmed) { odCfg_hideStatus(); return false; }
    }
    // (8) เวลาเริ่มกะต้องเป็น HH:MM
    const _hm = v => /^([01]?\d|2[0-3]):[0-5]\d$/.test(v);
    const _ds = document.getElementById('odCfgTagDayStart').value.trim() || '08:00', _ns = document.getElementById('odCfgTagNightStart').value.trim() || '20:00';
    if (!_hm(_ds) || !_hm(_ns)) {
      odCfg_showStatus('❌ เวลาเริ่มกะต้องเป็นรูปแบบ ชั่วโมง:นาที เช่น 08:00', 'error');
      return false;
    }
    odCfgData.tags = {
      day: document.getElementById('odCfgTagDay').value.trim(),
      night: document.getElementById('odCfgTagNight').value.trim(),
      day_start: document.getElementById('odCfgTagDayStart').value.trim() || '08:00',
      night_start: document.getElementById('odCfgTagNightStart').value.trim() || '20:00',
      auto_sync: !!(document.getElementById('odCfgTagAutoSync') || {
        checked: true
      }).checked,
      map: odCfg_readTagMap()
    };
    odCfgData.audit = {
      chat_id: document.getElementById('odCfgAuditChatId').value.trim(),
      edit_enabled: (document.getElementById('odCfgAuditEditEnabled') || {
        checked: true
      }).checked,
      delete_enabled: (document.getElementById('odCfgAuditDeleteEnabled') || {
        checked: true
      }).checked,
      templates: {
        edit: function() {
          const v = (document.getElementById('odCfgTplAuditEdit') || {}).value || '';
          return v.trim() && v !== OD_TPL_DEFAULT.audit_edit ? v : '';
        }(),
        delete: function() {
          const v = (document.getElementById('odCfgTplAuditDelete') || {}).value || '';
          return v.trim() && v !== OD_TPL_DEFAULT.audit_delete ? v : '';
        }()
      }
    };
    odCfgData.bot.token = document.getElementById('odCfgBotToken').value.trim();
    const tOd = document.getElementById('odCfgTplOd').value, tOdol = document.getElementById('odCfgTplOdol').value, tBig = document.getElementById('odCfgTplBig').value, tBigNa = document.getElementById('odCfgTplBigNa').value, tPull = (document.getElementById('odCfgTplPull') || { value: '' }).value, tLock = (document.getElementById('odCfgTplLock') || {
      value: ''
    }).value;
    const badOd = odCfg_tplUnknown('od', tOd), badOdol = odCfg_tplUnknown('odol', tOdol), badBig = odCfg_tplUnknown('big', tBig), badBigNa = odCfg_tplUnknown('big_na', tBigNa), badPull = odCfg_tplUnknown('pull', tPull), badLock = odCfg_tplUnknown('lock', tLock);
    const badAE = odCfg_tplUnknown('audit_edit', (document.getElementById('odCfgTplAuditEdit') || {
      value: ''
    }).value);
    const badAD = odCfg_tplUnknown('audit_delete', (document.getElementById('odCfgTplAuditDelete') || {
      value: ''
    }).value);
    const allBad = [ ...badOd, ...badOdol, ...badBig, ...badBigNa, ...badPull, ...badLock, ...badAE, ...badAD ];
    if (allBad.length) {
      odCfg_showStatus('❌ รูปแบบข้อความมีตัวแปรที่ไม่รู้จัก: ' + [ ...new Set(allBad) ].join(' '), 'error');
      return false;
    }
    odCfgData.templates = {
      od: tOd.trim() && tOd !== OD_TPL_DEFAULT.od ? tOd : '',
      odol: tOdol.trim() && tOdol !== OD_TPL_DEFAULT.odol ? tOdol : '',
      big: tBig.trim() && tBig !== OD_TPL_DEFAULT.big ? tBig : '',
      big_na: tBigNa.trim() && tBigNa !== OD_TPL_DEFAULT.big_na ? tBigNa : '',
      pull: tPull.trim() && tPull !== OD_TPL_DEFAULT.pull ? tPull : '',
      lock: tLock.trim() && tLock !== OD_TPL_DEFAULT.lock ? tLock : ''
    };
    if (odCfgData.odol.notes.length && !odCfgData.odol.notes.includes(odCfgData.odol.default_note)) {
      odCfgData.odol.default_note = odCfgData.odol.notes[0];
    }
    window._odCfgSavedAt = Date.now();
    // (2) อ่านค่าล่าสุดก่อน แล้วรวมเฉพาะส่วนที่หน้านี้แก้
    let toSave = odCfgData;
    const {data: curRow, error: curErr} = await appDB.from('settings').select('value').eq('key', OD_CFG_KEY).maybeSingle();
    if (curErr) throw curErr;
    if (curRow && curRow.value && window._odCfgBase) {
      const cur = typeof curRow.value === 'string' ? JSON.parse(curRow.value) : curRow.value;
      toSave = odCfg_merge3(window._odCfgBase, odCfgData, cur, 2);
    }
    const {error: error} = await appDB.from('settings').upsert([ {
      key: OD_CFG_KEY,
      value: JSON.stringify(toSave)
    } ]);
    if (error) throw error;
    window._odCfgBase = JSON.parse(JSON.stringify(toSave));
    const _mergedRemote = JSON.stringify(toSave) !== JSON.stringify(odCfgData);
    odCfgData = toSave;
    if (_mergedRemote) odCfg_renderAll();
    window._odCfgDirty = false;
    odCfg_syncSaveBar();
    odCfg_showStatus('✅ บันทึกสำเร็จ! ส่วนขยายจะดึงค่าใหม่เมื่อเปิดครั้งถัดไป', 'success');
    odCfg_refreshPreview();
    odCfg_adminFetch('/admin/reload', 'POST').catch((() => {}));
    setTimeout((() => odCfg_hideStatus()), 4e3);
    return true;
  } catch (e) {
    odCfg_showStatus('❌ บันทึกไม่สำเร็จ: ' + e.message, 'error');
    return false;
  }
};

function odCfg_renderAll() {
  window._odCfgRendering = true;
  odCfg_renderWebs();
  odCfg_renderReasons();
  odCfg_renderPromoWebSel();
  odCfg_renderPromos();
  odCfg_refreshPreview();
  const su = document.getElementById('odCfgServerUrl');
  const ci = document.getElementById('odCfgChatId');
  if (su) su.value = odCfgData.server_url || '';
  if (ci) ci.value = odCfgData.chat_id || '';
  const oc = document.getElementById('odCfgOdolChatId');
  const bc = document.getElementById('odCfgBigChatId');
  const bt = document.getElementById('odCfgBotToken');
  const ak = document.getElementById('odCfgAdminKey');
  if (oc) oc.value = odCfgData.odol?.chat_id || '';
  if (bc) bc.value = odCfgData.big?.chat_id || '';
  const pc = document.getElementById('odCfgPullChatId');
  if (pc) pc.value = odCfgData.pull?.chat_id || '';
  const lc = document.getElementById('odCfgLockChatId');
  if (lc) lc.value = odCfgData.lock?.chat_id || '';
  const tgd = document.getElementById('odCfgTagDay'), tgn = document.getElementById('odCfgTagNight');
  const tgds = document.getElementById('odCfgTagDayStart'), tgns = document.getElementById('odCfgTagNightStart');
  if (tgd) tgd.value = odCfgData.tags?.day || '';
  if (tgn) tgn.value = odCfgData.tags?.night || '';
  if (tgds) tgds.value = odCfgData.tags?.day_start || '08:00';
  if (tgns) tgns.value = odCfgData.tags?.night_start || '20:00';
  const tas = document.getElementById('odCfgTagAutoSync');
  if (tas) tas.checked = odCfgData.tags?.auto_sync !== false;
  if (typeof odCfg_updateShiftLabels === 'function') odCfg_updateShiftLabels();
  if (typeof odCfg_renderTagMap === 'function') odCfg_renderTagMap();
  const ac = document.getElementById('odCfgAuditChatId');
  if (ac) ac.value = odCfgData.audit?.chat_id || '';
  const aee = document.getElementById('odCfgAuditEditEnabled'), ade = document.getElementById('odCfgAuditDeleteEnabled');
  if (aee) aee.checked = odCfgData.audit?.edit_enabled !== false;
  if (ade) ade.checked = odCfgData.audit?.delete_enabled !== false;
  if (bt) bt.value = odCfgData.bot?.token || '';
  if (ak) ak.value = localStorage.getItem('od_admin_key') || '';
  odCfg_renderNotes();
  odCfg_renderLockNotes();
  odCfg_paintBotBadge(odCfgData.bot?.enabled !== false, null);
  const to = document.getElementById('odCfgTplOd'), tl = document.getElementById('odCfgTplOdol'), tb = document.getElementById('odCfgTplBig'), tbn = document.getElementById('odCfgTplBigNa');
  if (to) to.value = odCfgData.templates?.od || OD_TPL_DEFAULT.od;
  if (tl) tl.value = odCfgData.templates?.odol || OD_TPL_DEFAULT.odol;
  if (tb) tb.value = odCfgData.templates?.big || OD_TPL_DEFAULT.big;
  if (tbn) tbn.value = odCfgData.templates?.big_na || OD_TPL_DEFAULT.big_na;
  const tp = document.getElementById('odCfgTplPull');
  if (tp) tp.value = odCfgData.templates?.pull || OD_TPL_DEFAULT.pull;
  const tlk = document.getElementById('odCfgTplLock');
  if (tlk) tlk.value = odCfgData.templates?.lock || OD_TPL_DEFAULT.lock;
  const tae = document.getElementById('odCfgTplAuditEdit'), tad = document.getElementById('odCfgTplAuditDelete');
  if (tae) tae.value = odCfgData.audit?.templates?.edit || OD_TPL_DEFAULT.audit_edit;
  if (tad) tad.value = odCfgData.audit?.templates?.delete || OD_TPL_DEFAULT.audit_delete;
  odCfg_renderTplVars();
  odCfg_tplPreview();
  window._odCfgRendering = false;
}

function odCfg_renderNotes() {
  const list = document.getElementById('odCfgNoteList');
  if (!list) return;
  const notes = odCfgData.odol.notes || [];
  if (!notes.length) {
    list.innerHTML = '<div class="text-gray-400 text-sm py-2">ยังไม่มีหมายเหตุ</div>';
    return;
  }
  list.innerHTML = notes.map(((n, i) => {
    const isDef = n === odCfgData.odol.default_note;
    return `\n        <div class="flex items-center gap-1.5 ${isDef ? 'bg-purple-100 dark:bg-purple-900/30 border-purple-400' : 'bg-gray-50 dark:bg-slate-900 border-gray-300 dark:border-slate-600'} border rounded-xl px-3 py-1.5">\n            <button onclick="odCfg_setDefNote(${i})" title="ตั้งเป็นค่าเริ่มต้น" class="${isDef ? 'text-purple-500' : 'text-gray-400 hover:text-purple-400'}">${isDef ? '★' : '☆'}</button>\n            <span class="font-bold text-sm text-slate-800 dark:text-white">${odCfg_h(n)}</span>\n            <button onclick="odCfg_editNote(${i})" class="text-xs text-sky-400 hover:text-sky-300 ml-1">✏️</button>\n            <button onclick="odCfg_delNote(${i})" class="text-xs text-red-400 hover:text-red-300">🗑️</button>\n        </div>`;
  })).join('');
}

window.odCfg_setDefNote = function(i) {
  odCfgData.odol.default_note = odCfgData.odol.notes[i];
  odCfg_renderNotes();
  odCfg_refreshPreview();
  odCfg_markDirty();
};

window.odCfg_addNote = async function() {
  const {value: value} = await Swal.fire({
    title: 'เพิ่มหมายเหตุ',
    input: 'text',
    inputPlaceholder: 'เช่น เก็งกำไร',
    showCancelButton: true,
    confirmButtonText: 'เพิ่ม',
    customClass: {
      popup: 'dark:bg-slate-800 dark:text-white rounded-2xl'
    }
  });
  const v = odCfg_clean(value);
  if (!v) return;
  if (odCfgData.odol.notes.includes(v)) return Swal.fire('มีอยู่แล้ว', `หมายเหตุ "${v}" มีอยู่แล้ว`, 'info');
  odCfgData.odol.notes.push(v);
  if (!odCfgData.odol.default_note) odCfgData.odol.default_note = v;
  odCfg_renderNotes();
  odCfg_refreshPreview();
};

window.odCfg_editNote = async function(i) {
  const {value: value} = await Swal.fire({
    title: 'แก้ไขหมายเหตุ',
    input: 'text',
    inputValue: odCfgData.odol.notes[i],
    showCancelButton: true,
    confirmButtonText: 'บันทึก',
    customClass: {
      popup: 'dark:bg-slate-800 dark:text-white rounded-2xl'
    }
  });
  const v = odCfg_clean(value);
  if (!v) return;
  if (odCfgData.odol.notes.some(((x, j) => j !== i && x === v))) return Swal.fire('มีอยู่แล้ว', `หมายเหตุ "${v}" มีอยู่แล้ว`, 'info');
  if (odCfgData.odol.default_note === odCfgData.odol.notes[i]) odCfgData.odol.default_note = v;
  odCfgData.odol.notes[i] = v;
  odCfg_renderNotes();
  odCfg_refreshPreview();
};

window.odCfg_delNote = async function(i) {
  const {isConfirmed: isConfirmed} = await Swal.fire({
    title: `ลบ "${odCfgData.odol.notes[i]}"?`,
    icon: 'warning',
    showCancelButton: true,
    confirmButtonText: 'ลบ',
    confirmButtonColor: '#ef4444',
    customClass: {
      popup: 'dark:bg-slate-800 dark:text-white rounded-2xl'
    }
  });
  if (!isConfirmed) return;
  odCfgData.odol.notes.splice(i, 1);
  if (!odCfgData.odol.notes.includes(odCfgData.odol.default_note)) odCfgData.odol.default_note = odCfgData.odol.notes[0] || '';
  odCfg_renderNotes();
  odCfg_refreshPreview();
};

function odCfg_lockNotes() {
  if (!odCfgData.lock) odCfgData.lock = { notes: [], chat_id: '' };
  if (!Array.isArray(odCfgData.lock.notes)) odCfgData.lock.notes = [];
  return odCfgData.lock.notes;
}

function odCfg_renderLockNotes() {
  const list = document.getElementById('odCfgLockNoteList');
  if (!list) return;
  const notes = odCfg_lockNotes();
  if (!notes.length) {
    list.innerHTML = '<div class="text-gray-400 text-sm py-2">ยังไม่มีหมายเหตุ (ฟอร์มจะมีแค่ช่องพิมพ์เอง)</div>';
    return;
  }
  list.innerHTML = notes.map(((n, i) => `\n        <div class="flex items-center gap-1.5 bg-gray-50 dark:bg-slate-900 border-gray-300 dark:border-slate-600 border rounded-xl px-3 py-1.5">\n            <span class="text-cyan-500">☑</span>\n            <span class="font-bold text-sm text-slate-800 dark:text-white">${odCfg_h(n)}</span>\n            <button onclick="odCfg_editLockNote(${i})" class="text-xs text-sky-400 hover:text-sky-300 ml-1">✏️</button>\n            <button onclick="odCfg_delLockNote(${i})" class="text-xs text-red-400 hover:text-red-300">🗑️</button>\n        </div>`)).join('');
}

window.odCfg_addLockNote = async function() {
  const {value: value} = await Swal.fire({
    title: 'เพิ่มหมายเหตุ (ล็อคบัญชี)',
    input: 'text',
    inputPlaceholder: 'เช่น บัญชีม้า',
    showCancelButton: true,
    confirmButtonText: 'เพิ่ม',
    customClass: {
      popup: 'dark:bg-slate-800 dark:text-white rounded-2xl'
    }
  });
  const v = odCfg_clean(value);
  if (!v) return;
  const notes = odCfg_lockNotes();
  if (notes.includes(v)) return Swal.fire('มีอยู่แล้ว', `หมายเหตุ "${v}" มีอยู่แล้ว`, 'info');
  notes.push(v);
  odCfg_renderLockNotes();
  odCfg_refreshPreview();
};

window.odCfg_editLockNote = async function(i) {
  const notes = odCfg_lockNotes();
  const {value: value} = await Swal.fire({
    title: 'แก้ไขหมายเหตุ (ล็อคบัญชี)',
    input: 'text',
    inputValue: notes[i],
    showCancelButton: true,
    confirmButtonText: 'บันทึก',
    customClass: {
      popup: 'dark:bg-slate-800 dark:text-white rounded-2xl'
    }
  });
  const v = odCfg_clean(value);
  if (!v) return;
  if (notes.some(((x, j) => j !== i && x === v))) return Swal.fire('มีอยู่แล้ว', `หมายเหตุ "${v}" มีอยู่แล้ว`, 'info');
  if (notes.some(((x, j) => x === v && j !== i))) return Swal.fire('มีอยู่แล้ว', `หมายเหตุ "${v}" มีอยู่แล้ว`, 'info');
  notes[i] = v;
  odCfg_renderLockNotes();
  odCfg_refreshPreview();
};

window.odCfg_delLockNote = async function(i) {
  const notes = odCfg_lockNotes();
  const {isConfirmed: isConfirmed} = await Swal.fire({
    title: `ลบ "${notes[i]}"?`,
    icon: 'warning',
    showCancelButton: true,
    confirmButtonText: 'ลบ',
    confirmButtonColor: '#ef4444',
    customClass: {
      popup: 'dark:bg-slate-800 dark:text-white rounded-2xl'
    }
  });
  if (!isConfirmed) return;
  notes.splice(i, 1);
  odCfg_renderLockNotes();
  odCfg_refreshPreview();
};

function odCfg_serverUrl() {
  return (document.getElementById('odCfgServerUrl')?.value.trim() || odCfgData.server_url || '').replace(/\/+$/, '');
}

async function odCfg_adminFetch(path, method = 'GET', body = null) {
  const key = (document.getElementById('odCfgAdminKey')?.value || localStorage.getItem('od_admin_key') || '').trim();
  if (!key) throw new Error('กรุณาใส่ Admin Key ก่อน');
  const ctrl = new AbortController;
  const tm = setTimeout((() => ctrl.abort()), 2e4);
  let res;
  try {
    res = await fetch(odCfg_serverUrl() + path, {
      method: method,
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Key': key
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal
    });
  } catch (e) {
    throw new Error(e.name === 'AbortError' ? 'เซิร์ฟเวอร์บอทไม่ตอบกลับ (เกิน 20 วินาที)' : 'ติดต่อเซิร์ฟเวอร์บอทไม่ได้');
  } finally {
    clearTimeout(tm);
  }
  const data = await res.json().catch((() => ({})));
  if (!res.ok || data.ok === false) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

function odCfg_paintBotBadge(enabled, live) {
  const b = document.getElementById('odCfgBotBadge');
  const t = document.getElementById('odCfgBtnToggle');
  if (b) {
    if (live === false) {
      b.textContent = 'ติดต่อไม่ได้';
      b.className = 'ml-2 text-xs px-2 py-0.5 rounded-full bg-red-500/20 text-red-400';
    } else if (!enabled) {
      b.textContent = 'ปิดอยู่';
      b.className = 'ml-2 text-xs px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-400';
    } else if (live === true) {
      b.textContent = 'ออนไลน์';
      b.className = 'ml-2 text-xs px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400';
    } else {
      b.textContent = 'เปิดอยู่ (ยังไม่เช็ค)';
      b.className = 'ml-2 text-xs px-2 py-0.5 rounded-full bg-gray-200 text-gray-600';
    }
  }
  if (t) {
    t.innerHTML = enabled ? '<span class="material-icons text-xs">stop_circle</span> หยุดบอท' : '<span class="material-icons text-xs">play_circle</span> เริ่มบอท';
    t.className = (enabled ? 'bg-red-600 hover:bg-red-500' : 'bg-emerald-600 hover:bg-emerald-500') + ' text-white text-xs px-3 py-1.5 rounded-lg font-bold transition flex items-center gap-1';
  }
}

function odCfg_showBotInfo(obj) {
  const el = document.getElementById('odCfgBotInfo');
  if (!el) return;
  el.classList.remove('hidden');
  el.textContent = typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2);
}

window.odCfg_botStatus = async function() {
  odCfg_showStatus('กำลังเช็คสถานะบอท...', 'loading');
  try {
    const s = await odCfg_adminFetch('/admin/status');
    odCfg_paintBotBadge(s.enabled, !s.bot_error);
    odCfg_showBotInfo({
      "บอท": s.bot ? `@${s.bot.username} (${s.bot.name})` : '❌ ' + (s.bot_error || 'ไม่ทราบ'),
      "สถานะ": s.enabled ? 'เปิด' : 'ปิด',
      "token_มาจาก": s.token_source,
      "ห้อง_OD": s.chat_id,
      "ห้อง_ODOL": s.odol_chat_id,
      "ห้อง_ยอดใหญ่": s.big_chat_id,
      "ห้อง_ล็อคบัญชี": s.lock_chat_id || '-',
      webhook: s.webhook || '-'
    });
    odCfg_showStatus(s.bot ? `✅ บอท @${s.bot.username} พร้อมใช้งาน` : '⚠️ ' + s.bot_error, s.bot ? 'success' : 'error');
  } catch (e) {
    odCfg_paintBotBadge(odCfgData.bot?.enabled !== false, false);
    odCfg_showStatus('❌ ' + e.message, 'error');
    odCfg_showBotInfo('❌ ' + e.message);
  }
  setTimeout((() => odCfg_hideStatus()), 4e3);
};

window.odCfg_botToggle = async function() {
  const next = !(odCfgData.bot?.enabled !== false);
  const {isConfirmed: isConfirmed} = await Swal.fire({
    title: next ? 'เริ่มบอท?' : 'หยุดบอท?',
    text: next ? 'พนักงานจะส่งข้อความผ่านส่วนขยายได้ตามปกติ' : 'ส่วนขยายจะส่งข้อความไม่ได้จนกว่าจะเปิดใหม่',
    icon: 'question',
    showCancelButton: true,
    confirmButtonText: next ? 'เริ่ม' : 'หยุด',
    confirmButtonColor: next ? '#10b981' : '#ef4444',
    customClass: {
      popup: 'dark:bg-slate-800 dark:text-white rounded-2xl'
    }
  });
  if (!isConfirmed) return;
  // (5) บันทึกเฉพาะสถานะบอท — ไม่พาค่าที่กำลังแก้ค้างบนหน้าไปด้วย
  if (window._odCfgLoadOk === false) return odCfg_showStatus('❌ ยังโหลดการตั้งค่าเดิมไม่สำเร็จ · รีเฟรชหน้าแล้วลองใหม่', 'error');
  odCfg_showStatus('กำลังบันทึก...', 'loading');
  try {
    window._odCfgSavedAt = Date.now();
    const {data: row, error: e1} = await appDB.from('settings').select('value').eq('key', OD_CFG_KEY).maybeSingle();
    if (e1) throw e1;
    const cur = row && row.value ? (typeof row.value === 'string' ? JSON.parse(row.value) : row.value) : JSON.parse(JSON.stringify(window._odCfgBase || odCfgData));
    cur.bot = { ...cur.bot || {}, enabled: next };
    const {error: e2} = await appDB.from('settings').upsert([ { key: OD_CFG_KEY, value: JSON.stringify(cur) } ]);
    if (e2) throw e2;
    odCfgData.bot.enabled = next;
    if (window._odCfgBase) window._odCfgBase.bot = { ...window._odCfgBase.bot || {}, enabled: next };
    odCfg_showStatus(next ? '✅ เริ่มบอทแล้ว' : '✅ หยุดบอทแล้ว', 'success');
    odCfg_adminFetch('/admin/reload', 'POST').catch((() => {}));
    setTimeout((() => odCfg_hideStatus()), 3e3);
  } catch (e) {
    odCfg_showStatus('❌ บันทึกไม่สำเร็จ: ' + (e.message || e), 'error');
  }
  odCfg_paintBotBadge(odCfgData.bot.enabled !== false, null);
  const wasDirty = window._odCfgDirty;
  odCfg_refreshPreview();
  window._odCfgDirty = wasDirty;
  odCfg_syncSaveBar();
};

window.odCfg_botTest = async function(form) {
  const defaultChat = form === 'odol' ? document.getElementById('odCfgOdolChatId').value.trim() || document.getElementById('odCfgChatId').value.trim() : form === 'big' ? document.getElementById('odCfgBigChatId').value.trim() || document.getElementById('odCfgChatId').value.trim() : form === 'lock' ? document.getElementById('odCfgLockChatId').value.trim() || document.getElementById('odCfgChatId').value.trim() : document.getElementById('odCfgChatId').value.trim();
  const {value: chat, isConfirmed: isConfirmed} = await Swal.fire({
    title: `ยิงทดสอบ (${form.toUpperCase()})`,
    input: 'text',
    inputValue: defaultChat,
    inputLabel: 'Chat ID ปลายทาง (แก้ได้ถ้าอยากยิงห้องอื่น)',
    showCancelButton: true,
    confirmButtonText: 'ยิง',
    customClass: {
      popup: 'dark:bg-slate-800 dark:text-white rounded-2xl'
    }
  });
  if (!isConfirmed) return;
  odCfg_showStatus('กำลังส่งข้อความทดสอบ...', 'loading');
  try {
    const r = await odCfg_adminFetch('/admin/test', 'POST', {
      chat_id: chat || undefined,
      form: form
    });
    odCfg_showStatus(`✅ ส่งแล้ว → ห้อง ${r.chat_id} (msg #${r.message_id})`, 'success');
  } catch (e) {
    odCfg_showStatus('❌ ส่งไม่สำเร็จ: ' + e.message, 'error');
  }
  setTimeout((() => odCfg_hideStatus()), 5e3);
};

// รายชื่อเว็บของ OD มาจาก ตั้งค่าระบบ → รายการเว็บ (เก็บสี/โปรต่อเว็บไว้ที่นี่)
function odCfg_syncWebs() {
  const names = typeof TEAM_LIST !== 'undefined' ? TEAM_LIST : [];
  const old = Array.isArray(odCfgData.webs) ? odCfgData.webs : [];
  // (1) โหลดรายการเว็บไม่ขึ้น (เน็ตสะดุด) → ใช้รายชื่อเดิมไว้ก่อน ไม่สร้างทับเป็นรายการว่าง
  if (!names.length) return;
  odCfgData.webs = names.map((n => { const hit = old.find((w => String(w.name).toLowerCase() === n.toLowerCase())); return { name: n, color: hit && hit.color || '#2481cc' }; }));
  odCfgData.promos = odCfgData.promos || {};
  names.forEach((n => { if (!odCfgData.promos[n]) { const k = Object.keys(odCfgData.promos).find((x => x.toLowerCase() === n.toLowerCase())); odCfgData.promos[n] = k ? odCfgData.promos[k] : []; } }));
}
window.odCfg_renderWebs = odCfg_renderWebs;
function odCfg_renderWebs() {
  odCfg_syncWebs();
  const list = document.getElementById('odCfgWebList');
  if (!list) return;
  if (odCfgData.webs.length === 0) {
    list.innerHTML = '<p class="text-gray-400 text-xs text-center py-4">ยังไม่มีเว็บ</p>';
    return;
  }
  const cur = document.getElementById('odCfgPromoWebSel')?.value || '';
  // กดแถวเว็บ = เลือกเว็บนั้น แล้วโชว์รหัสโปรด้านขวาทันที (ไม่ต้องเลือกจากช่องด้านขวาอีก)
  list.innerHTML = odCfgData.webs.map(((w, i) => `\n        <div class="oc-webrow${w.name === cur ? ' on' : ''} flex items-center gap-2 bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-xl px-3 py-2" style="--wc:${odCfg_h(w.color)}" role="button" tabindex="0" onclick="odCfg_pickWeb('${odCfg_js(w.name)}')" onkeydown="if(event.key==='Enter')odCfg_pickWeb('${odCfg_js(w.name)}')">\n            <span class="w-3 h-3 rounded-full shrink-0" style="background:${odCfg_h(w.color)}"></span>\n            <span class="flex-1 font-bold text-sm text-slate-800 dark:text-white">${window.escapeHtml(w.name)}</span>\n            <input type="color" value="${odCfg_h(w.color)}" title="เปลี่ยนสี"\n                onclick="event.stopPropagation()" onchange="odCfgData.webs[${i}].color=this.value; odCfg_renderWebs(); odCfg_renderPromoWebSel(); odCfg_markDirty();"\n                class="w-7 h-7 rounded border-none cursor-pointer p-0">\n        </div>`)).join('');
}




window.odCfg_pickWeb = function(name) {
  const sel = document.getElementById('odCfgPromoWebSel');
  if (!sel) return;
  sel.value = name;
  odCfg_renderWebs();
  odCfg_renderPromos();
};

function odCfg_renderPromoWebSel() {
  const sel = document.getElementById('odCfgPromoWebSel');
  if (!sel) return;
  // ยังไม่ได้เลือก / เว็บที่เลือกถูกลบ → เลือกเว็บแรกให้เลย ด้านขวาจะไม่ว่าง
  const cur = odCfgData.webs.some((w => w.name === sel.value)) ? sel.value : ((odCfgData.webs[0] || {}).name || '');
  sel.innerHTML = '<option value="">-- เลือกเว็บ --</option>';
  odCfgData.webs.forEach((w => {
    sel.innerHTML += `<option value="${window.escapeHtml(w.name)}" ${w.name === cur ? 'selected' : ''}>${window.escapeHtml(w.name)}</option>`;
  }));
  sel.value = cur;
  odCfg_renderWebs();
  odCfg_renderPromos();
}

window.odCfg_renderPromos = function() {
  const web = document.getElementById('odCfgPromoWebSel')?.value;
  const list = document.getElementById('odCfgPromoList');
  const ttl = document.getElementById('odCfgPromoWebName');
  if (ttl) ttl.textContent = web || '';
  if (!list) return;
  if (!web) {
    list.innerHTML = '<div class="text-gray-400 text-sm m-auto py-4">กดเลือกเว็บทางซ้ายเพื่อดูรหัสโปร</div>';
    return;
  }
  const promos = odCfgData.promos[web] || [];
  if (promos.length === 0) {
    list.innerHTML = '<div class="text-gray-400 text-sm py-4">ยังไม่มีรหัสโปรสำหรับเว็บนี้</div>';
    return;
  }
  list.innerHTML = promos.map(((p, i) => `\n        <div class="flex items-center gap-1.5 bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-300 dark:border-yellow-700/50 rounded-xl px-3 py-1.5">\n            <span class="text-yellow-600 dark:text-yellow-400 font-bold text-sm">⭐ ${odCfg_h(p)}</span>\n            <button onclick="odCfg_editPromo('${odCfg_js(web)}',${i})" class="text-xs text-sky-400 hover:text-sky-300 ml-1">✏️</button>\n            <button onclick="odCfg_delPromo('${odCfg_js(web)}',${i})" class="text-xs text-red-400 hover:text-red-300">🗑️</button>\n        </div>`)).join('');
};

window.odCfg_addPromo = async function() {
  const web = document.getElementById('odCfgPromoWebSel')?.value;
  if (!web) return Swal.fire('เตือน', 'กรุณาเลือกเว็บก่อนครับ', 'warning');
  const {value: value} = await Swal.fire({
    title: `เพิ่มรหัสโปรให้ ${web}`,
    input: 'text',
    inputPlaceholder: 'เช่น KM28',
    showCancelButton: true,
    confirmButtonText: 'เพิ่ม',
    customClass: {
      popup: 'dark:bg-slate-800 dark:text-white rounded-2xl'
    }
  });
  const v = odCfg_clean(value).toUpperCase();
  if (!v) return;
  if (!odCfgData.promos[web]) odCfgData.promos[web] = [];
  if (odCfgData.promos[web].includes(v)) return Swal.fire('มีอยู่แล้ว', `รหัส ${v} มีในเว็บ ${web} แล้ว`, 'info');
  odCfgData.promos[web].push(v);
  odCfg_renderPromos();
  odCfg_refreshPreview();
};

window.odCfg_editPromo = async function(web, i) {
  const {value: value} = await Swal.fire({
    title: 'แก้ไขรหัสโปร',
    input: 'text',
    inputValue: odCfgData.promos[web][i],
    showCancelButton: true,
    confirmButtonText: 'บันทึก',
    customClass: {
      popup: 'dark:bg-slate-800 dark:text-white rounded-2xl'
    }
  });
  const v = odCfg_clean(value).toUpperCase();
  if (!v) return;
  if (odCfgData.promos[web].some(((x, j) => j !== i && x === v))) return Swal.fire('มีอยู่แล้ว', `รหัส ${v} มีในเว็บ ${web} แล้ว`, 'info');
  odCfgData.promos[web][i] = v;
  odCfg_renderPromos();
  odCfg_refreshPreview();
};

window.odCfg_delPromo = async function(web, i) {
  const {isConfirmed: isConfirmed} = await Swal.fire({
    title: `ลบรหัส "${odCfgData.promos[web][i]}"?`,
    icon: 'warning',
    showCancelButton: true,
    confirmButtonText: 'ลบ',
    confirmButtonColor: '#ef4444',
    customClass: {
      popup: 'dark:bg-slate-800 dark:text-white rounded-2xl'
    }
  });
  if (!isConfirmed) return;
  odCfgData.promos[web].splice(i, 1);
  odCfg_renderPromos();
  odCfg_refreshPreview();
};

function odCfg_renderReasons() {
  const list = document.getElementById('odCfgReasonList');
  if (!list) return;
  if (odCfgData.reasons.length === 0) {
    list.innerHTML = '<p class="text-gray-400 text-xs text-center py-4">ยังไม่มีสาเหตุ</p>';
    return;
  }
  list.innerHTML = odCfgData.reasons.map(((r, i) => `\n        <div class="flex items-center gap-2 bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-xl px-3 py-2">\n            <span class="flex-1 text-sm text-slate-800 dark:text-white">${odCfg_h(r)}</span>\n            <button onclick="odCfg_editReason(${i})" class="text-sky-400 text-xs px-2 py-1 rounded border border-sky-500/30 hover:bg-sky-900/20 transition">✏️</button>\n            <button onclick="odCfg_delReason(${i})" class="text-red-400 text-xs px-2 py-1 rounded border border-red-500/30 hover:bg-red-900/20 transition">🗑️</button>\n        </div>`)).join('');
}

window.odCfg_addReason = async function() {
  const {value: value} = await Swal.fire({
    title: 'เพิ่มสาเหตุใหม่',
    input: 'text',
    inputPlaceholder: 'พิมพ์สาเหตุ...',
    showCancelButton: true,
    confirmButtonText: 'เพิ่ม',
    customClass: {
      popup: 'dark:bg-slate-800 dark:text-white rounded-2xl'
    }
  });
  const v = odCfg_clean(value);
  if (!v) return;
  if (odCfgData.reasons.includes(v)) return Swal.fire('มีอยู่แล้ว', 'สาเหตุนี้มีอยู่แล้ว', 'info');
  odCfgData.reasons.push(v);
  odCfg_renderReasons();
  odCfg_refreshPreview();
};

window.odCfg_editReason = async function(i) {
  const {value: value} = await Swal.fire({
    title: 'แก้ไขสาเหตุ',
    input: 'text',
    inputValue: odCfgData.reasons[i],
    showCancelButton: true,
    confirmButtonText: 'บันทึก',
    customClass: {
      popup: 'dark:bg-slate-800 dark:text-white rounded-2xl'
    }
  });
  const v = odCfg_clean(value);
  if (!v) return;
  if (odCfgData.reasons.some(((x, j) => j !== i && x === v))) return Swal.fire('มีอยู่แล้ว', 'สาเหตุนี้มีอยู่แล้ว', 'info');
  odCfgData.reasons[i] = v;
  odCfg_renderReasons();
  odCfg_refreshPreview();
};

window.odCfg_delReason = async function(i) {
  const {isConfirmed: isConfirmed} = await Swal.fire({
    title: 'ลบสาเหตุนี้?',
    icon: 'warning',
    showCancelButton: true,
    confirmButtonText: 'ลบ',
    confirmButtonColor: '#ef4444',
    customClass: {
      popup: 'dark:bg-slate-800 dark:text-white rounded-2xl'
    }
  });
  if (!isConfirmed) return;
  odCfgData.reasons.splice(i, 1);
  odCfg_renderReasons();
  odCfg_refreshPreview();
};

window.odCfg_refreshPreview = function() {
  if (window._odCfgRendering === false) odCfg_markDirty();
  const el = document.getElementById('odCfgPreview');
  if (!el) return;
  const preview = {
    webs: odCfgData.webs,
    promos: odCfgData.promos,
    reasons: odCfgData.reasons,
    chat_id: odCfgData.chat_id,
    odol: odCfgData.odol,
    big: odCfgData.big,
    lock: odCfgData.lock,
    tags: odCfgData.tags,
    audit: odCfgData.audit,
    templates: odCfgData.templates,
    bot_enabled: odCfgData.bot?.enabled !== false
  };
  el.textContent = JSON.stringify(preview, null, 2);
};

function odCfg_showStatus(msg, type) {
  const el = document.getElementById('odCfgStatus');
  if (!el) return;
  el.classList.remove('hidden');
  const colors = {
    loading: 'bg-blue-900/50 text-blue-300 border border-blue-700',
    success: 'bg-emerald-900/50 text-emerald-300 border border-emerald-700',
    error: 'bg-red-900/50 text-red-300 border border-red-700'
  };
  el.className = `oc-toast ${type || ''}`;
  el.textContent = msg;
}

function odCfg_hideStatus() {
  const el = document.getElementById('odCfgStatus');
  if (el) el.classList.add('hidden');
}

window.odCfg_updateShiftLabels = function() {
  const ds = (document.getElementById("odCfgTagDayStart") || {}).value || "08:00";
  const ns = (document.getElementById("odCfgTagNightStart") || {}).value || "20:00";
  const dl = document.getElementById("odCfgShiftDayLabel");
  const nl = document.getElementById("odCfgShiftNightLabel");
  if (dl) dl.textContent = `(${ds} – ${ns})`;
  if (nl) nl.textContent = `(${ns} – ${ds})`;
};

function odCfg_findUserByName(name) {
  const list = typeof GLOBAL_USER_LIST !== 'undefined' && GLOBAL_USER_LIST ? GLOBAL_USER_LIST : [];
  const n = String(name || '').trim().toLowerCase();
  if (!n) return null;
  return list.find((u => u && u.username && String(u.username).toLowerCase() === n)) || null;
}

function odCfg_esc(s) {
  return String(s || '').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

window.odCfg_userSearch = function(input) {
  const wrap = input.parentElement;
  const box = wrap.querySelector('.od-user-results');
  if (!box) return;
  const q = input.value.trim().toLowerCase();
  input.dataset.uid = '';
  const list = typeof GLOBAL_USER_LIST !== 'undefined' && GLOBAL_USER_LIST ? GLOBAL_USER_LIST : [];
  let items = list.filter((u => u && u.username && !String(u.username).includes('ขาดคน')));
  if (q) items = items.filter((u => String(u.username).toLowerCase().includes(q)));
  items = items.sort(((a, b) => String(a.username).localeCompare(String(b.username), 'th'))).slice(0, 60);
  if (!items.length) {
    box.innerHTML = `<div class="px-3 py-2 text-xs text-gray-400">ไม่พบชื่อนี้</div>`;
  } else {
    box.innerHTML = items.map((u => `<div class="od-user-item px-3 py-1.5 text-sm cursor-pointer text-slate-700 dark:text-slate-200 hover:bg-blue-600 hover:text-white" data-uid="${u.id}" data-name="${odCfg_esc(u.username)}">${odCfg_esc(u.username)}</div>`)).join('');
  }
  box.classList.remove('hidden');
};

window.odCfg_hideUserResults = function() {
  document.querySelectorAll('#odCfgTagMapList .od-user-results').forEach((b => b.classList.add('hidden')));
};

function odCfg_bindTagMapEvents() {
  if (window.__odCfgTagMapBound) return;
  window.__odCfgTagMapBound = true;
  document.addEventListener('input', (e => {
    if (e.target.classList && e.target.classList.contains('od-tagmap-user')) window.odCfg_userSearch(e.target);
  }));
  document.addEventListener('focusin', (e => {
    if (e.target.classList && e.target.classList.contains('od-tagmap-user')) window.odCfg_userSearch(e.target);
  }));
  document.addEventListener('mousedown', (e => {
    const item = e.target.closest && e.target.closest('.od-user-item');
    if (item) {
      e.preventDefault();
      const row = item.closest('.od-tagmap-row');
      const input = row.querySelector('.od-tagmap-user');
      input.value = item.dataset.name;
      input.dataset.uid = item.dataset.uid;
      window.odCfg_hideUserResults();
      return;
    }
    if (!(e.target.classList && e.target.classList.contains('od-tagmap-user'))) window.odCfg_hideUserResults();
  }));
}

window.odCfg_renderTagMap = function() {
  const box = document.getElementById('odCfgTagMapList');
  if (!box) return;
  odCfg_bindTagMapEvents();
  const rows = Array.isArray(odCfgData.tags?.map) ? odCfgData.tags.map : [];
  if (!rows.length) {
    box.innerHTML = `<p class="text-xs text-gray-400 py-2">ยังไม่ได้ผูก @username กับพนักงาน — @ ที่ไม่ผูกจะถูกแท็กทุกวัน (ไม่เช็ควันหยุด)</p>`;
    return;
  }
  box.innerHTML = rows.map(((r, i) => `\n        <div class="flex items-center gap-2 mb-2 od-tagmap-row">\n            <input type="text" class="od-tagmap-handle w-40 bg-gray-50 dark:bg-slate-900 border border-gray-300 dark:border-slate-600 text-slate-800 dark:text-white rounded-lg px-2 py-1.5 text-sm outline-none focus:border-blue-500" placeholder="@username" value="${odCfg_esc(r.handle)}">\n            <span class="material-icons text-gray-400 text-sm">link</span>\n            <div class="relative flex-1">\n                <input type="text" autocomplete="off" data-uid="${odCfg_esc(r.user_id)}" class="od-tagmap-user w-full bg-gray-50 dark:bg-slate-900 border border-gray-300 dark:border-slate-600 text-slate-800 dark:text-white rounded-lg px-2 py-1.5 text-sm outline-none focus:border-blue-500" placeholder="🔍 พิมพ์ค้นหาชื่อพนักงาน..." value="${odCfg_esc(r.name)}">\n                <div class="od-user-results hidden absolute left-0 right-0 top-full mt-1 max-h-56 overflow-y-auto bg-white dark:bg-slate-800 border border-gray-300 dark:border-slate-600 rounded-lg shadow-xl z-50"></div>\n            </div>\n            <button onclick="odCfg_removeTagMapRow(${i})" class="text-gray-400 hover:text-red-500 border border-gray-300 dark:border-slate-600 rounded-lg px-2 py-1.5"><span class="material-icons text-sm">delete</span></button>\n        </div>`)).join('');
};

function odCfg_rowUser(row) {
  const input = row.querySelector('.od-tagmap-user');
  let u = null;
  if (input.dataset.uid) {
    const list = typeof GLOBAL_USER_LIST !== 'undefined' && GLOBAL_USER_LIST ? GLOBAL_USER_LIST : [];
    u = list.find((x => String(x.id) === String(input.dataset.uid))) || null;
  }
  if (!u) u = odCfg_findUserByName(input.value);
  return u;
}

window.odCfg_readTagMap = function() {
  const rows = [];
  document.querySelectorAll('#odCfgTagMapList .od-tagmap-row').forEach((row => {
    const handle = row.querySelector('.od-tagmap-handle').value.trim();
    const u = odCfg_rowUser(row);
    if (handle && u) rows.push({
      handle: handle,
      user_id: String(u.id),
      name: u.username
    });
  }));
  return rows;
};

window.odCfg_addTagMapRow = function() {
  odCfgData.tags = odCfgData.tags || {};
  odCfgData.tags.map = odCfg_readTagMapRaw();
  odCfgData.tags.map.push({
    handle: '',
    user_id: '',
    name: ''
  });
  odCfg_renderTagMap();
};

window.odCfg_removeTagMapRow = function(i) {
  odCfgData.tags.map = odCfg_readTagMapRaw();
  odCfgData.tags.map.splice(i, 1);
  odCfg_renderTagMap();
};

function odCfg_readTagMapRaw() {
  const rows = [];
  document.querySelectorAll('#odCfgTagMapList .od-tagmap-row').forEach((row => {
    const handle = row.querySelector('.od-tagmap-handle').value;
    const input = row.querySelector('.od-tagmap-user');
    const u = odCfg_rowUser(row);
    rows.push({
      handle: handle,
      user_id: u ? String(u.id) : '',
      name: u ? u.username : input.value.trim()
    });
  }));
  return rows;
}

window.odCfg_tplView = function(which) {
  const sendV = document.getElementById('odCfgTplSendView');
  const auditV = document.getElementById('odCfgTplAuditView');
  const tabS = document.getElementById('odCfgTplTabSend');
  const tabA = document.getElementById('odCfgTplTabAudit');
  const on = 'px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 text-slate-800 dark:text-white';
  const off = 'px-3 py-1.5 rounded-lg text-gray-500 dark:text-gray-300';
  const isAudit = which === 'audit';
  if (sendV) sendV.style.display = isAudit ? 'none' : '';
  if (auditV) auditV.style.display = isAudit ? '' : 'none';
  if (tabS) tabS.className = isAudit ? off : on;
  if (tabA) tabA.className = isAudit ? on : off;
  odCfg_tplPreview();
};

window._odCfgRtSub = window._odCfgRtSub || null;

window.subscribeOdConfigChanges = function() {
  if (typeof appDB === 'undefined' || !appDB) return;
  if (window._odCfgRtSub) {
    try {
      appDB.removeChannel(window._odCfgRtSub);
    } catch (e) {}
  }
  window._odCfgRtSub = appDB.channel('odconfig-updates').on('postgres_changes', {
    event: '*',
    schema: 'public',
    table: 'settings',
    filter: 'key=eq.' + OD_CFG_KEY
  }, (function(payload) {
    if (window._currentPageName !== 'od_config') return;
    var key = payload.new && payload.new.key || payload.old && payload.old.key;
    if (key !== 'od_form_config') return;
    if (window._odCfgSavedAt && Date.now() - window._odCfgSavedAt < 8e3) return;
    if (window._odCfgDirty) {
      odCfg_showStatus('ℹ️ มีคนบันทึกการตั้งค่าจากเครื่องอื่น — กดบันทึกได้ตามปกติ ระบบจะรวมเฉพาะส่วนที่คุณแก้ ไม่ทับของอีกคน', 'success');
      return;
    }
    if (typeof initOdConfig === 'function') initOdConfig({
      fromRealtime: true
    });
  })).subscribe();
  if (typeof window.registerPageSubscription === 'function') window.registerPageSubscription(window._odCfgRtSub);
};

window.odCfg_syncTagsNow = function() {
  const cfg = {
    tags: {
      day: (document.getElementById('odCfgTagDay') || {}).value || '',
      night: (document.getElementById('odCfgTagNight') || {}).value || '',
      map: odCfg_readTagMap(),
      auto_sync: true
    }
  };
  const r = window.k36SyncOdTagsByShift(cfg);
  if (!r) return Swal.fire({
    icon: 'info',
    title: 'ตรงกับกะปัจจุบันอยู่แล้ว',
    text: 'ทุก @ ที่ผูกไว้อยู่ในช่องกะที่ถูกต้องแล้ว',
    timer: 1800,
    showConfirmButton: false
  });
  document.getElementById('odCfgTagDay').value = r.day;
  document.getElementById('odCfgTagNight').value = r.night;
  window._odCfgDirty = true;
  if (typeof odCfg_syncSaveBar === 'function') odCfg_syncSaveBar();
  Swal.fire({
    icon: 'success',
    title: `ย้าย @ แล้ว ${r.moved.length} รายการ`,
    html: `<div style="text-align:left;font-size:13px">${r.moved.map((x => window.escapeHtml(x))).join('<br>')}</div><div style="margin-top:8px;font-size:12px;color:var(--k-mute)">อย่าลืมกด "บันทึกทั้งหมด"</div>`
  });
};
