let globalSOPData = [];

let globalSOPCategories = [];

let globalStandaloneRules = [];

let currentSopId = null;

let sopPinFilterActive = false;

let sopAttachmentsBuffer = [];

let sopRulesBuffer = [];

let sopActiveTab = 'rules';

window.sopCanManage = function() {
  if (typeof currentUser === 'undefined' || !currentUser) return false;
  return typeof window.hasUserPerm === 'function' && window.hasUserPerm('sop_manage');
};

window.sopCanSendTg = function() {
  if (typeof currentUser === 'undefined' || !currentUser) return false;
  return canPerm('sop_send_tg') || window.sopCanManage();
};

window.sopRequire = function(fn) {
  if (fn()) return true;
  Swal.fire('ไม่มีสิทธิ์', 'คุณไม่มีสิทธิ์ใช้งานส่วนนี้ครับ', 'error');
  return false;
};

const SOP_PRIORITY_OPTIONS = [ {
  id: 'high',
  label: '🔴 สำคัญมาก',
  color: 'red',
  border: 'border-red-500',
  bg: 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300 border-red-300 dark:border-red-700'
}, {
  id: 'medium',
  label: '🟡 ปานกลาง',
  color: 'amber',
  border: 'border-amber-400',
  bg: 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-700'
}, {
  id: 'low',
  label: '🟢 ทั่วไป',
  color: 'emerald',
  border: 'border-emerald-400',
  bg: 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
} ];

// ตัวเลือกกะจากตั้งค่ากะการทำงาน (id = รหัสกะ; รองรับค่าเก่า morning/mid/night)
const SOP_SHIFT_LEGACY = { morning: 'กะเช้า', mid: 'กะกลาง', night: 'กะดึก' };
const SOP_SHIFT_OPTIONS = new Proxy([], {
  get(_, k) {
    const cls = tc => ({ 'text-orange-500': 'bg-orange-100 dark:bg-orange-900/40 text-orange-700 dark:text-orange-300 border-orange-300 dark:border-orange-700', 'text-blue-500': 'bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 border-blue-300 dark:border-blue-700', 'text-purple-500': 'bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300 border-purple-300 dark:border-purple-700' })[tc] || 'bg-gray-100 dark:bg-slate-700 text-gray-700 dark:text-gray-300 border-gray-300 dark:border-slate-600';
    const arr = (window.getShifts ? window.getShifts('other') : []).map((d => ({ id: d.id, label: d.label, short: d.short, color: cls(window.shiftTextClass(d.id)) })));
    if (k === 'find') return fn => arr.find((o => fn(o) || Object.keys(SOP_SHIFT_LEGACY).some((lk => SOP_SHIFT_LEGACY[lk] === o.id && fn({ id: lk, label: o.label, short: o.short, color: o.color })))));
    const v = arr[k];
    return typeof v === 'function' ? v.bind(arr) : v;
  }
});
window.sopNormShift = s => SOP_SHIFT_LEGACY[s] || s;

// ===== ตัวช่วยบันทึกแบบปลอดภัย (อ่านล่าสุด → แก้เฉพาะข้อนั้น → เขียน) กันทับงานของแอดมินอีกคน =====
window.sop_nowIso = () => (typeof window.serverNow === 'function' ? window.serverNow() : new Date).toISOString();
// คีย์ประจำข้อ: มี id ใช้ id · ข้อเก่าไม่มี id ใช้ หัวข้อ+เนื้อหา+วันสร้าง
window.sop_ruleKeyOf = r => !r ? '' : r.id != null ? 'id:' + r.id : 't:' + (r.title || '') + '|' + (r.text || '') + '|' + (r.created_at || '');
window.sop_esc = v => typeof window.escapeHtml === 'function' ? window.escapeHtml(String(v == null ? '' : v)) : String(v == null ? '' : v).replace(/[&<>"']/g, (c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]));
window.sop_patchArr = async function(key, mutate) {
  const {data: data, error: error} = await appDB.from('settings').select('value').eq('key', key).maybeSingle();
  if (error) throw error;
  let arr = [];
  if (data && data.value) {
    arr = JSON.parse(data.value);
    if (!Array.isArray(arr)) throw new Error('ข้อมูลไม่ถูกต้อง');
  }
  if (mutate(arr) === false) return arr;
  const {error: e2} = await appDB.from('settings').upsert([ { key: key, value: JSON.stringify(arr) } ]);
  if (e2) throw e2;
  return arr;
};
// ลบไฟล์ใน storage (staff_images) ที่ไม่มีข้อไหนใช้แล้ว — ข้อที่ถูกคัดลอกอาจใช้ไฟล์เดียวกัน จึงเช็คก่อนลบ
window.sop_removeStorageUrls = async function(urls) {
  try {
    const inUse = new Set;
    (globalSOPData || []).forEach((r => { (r.attachments || []).forEach((a => inUse.add(a && a.url))); if (r.voice_url) inUse.add(r.voice_url); }));
    (globalStandaloneRules || []).forEach((r => { (r.images || []).forEach((a => inUse.add(a && a.url))); if (r.voice_url) inUse.add(r.voice_url); }));
    const paths = [ ...new Set(urls || []) ].filter((u => u && !inUse.has(u))).map((u => { const m = /\/object\/(?:public\/)?staff_images\/(.+?)(?:\?|$)/.exec(String(u)); return m ? decodeURIComponent(m[1]) : null; })).filter(Boolean);
    if (paths.length) await appDB.storage.from('staff_images').remove(paths);
  } catch (e) {
    console.warn('sop storage cleanup', e);
  }
};
window.sop_filesOf = r => !r ? [] : [ ...(r.attachments || []), ...(r.images || []) ].map((a => a && a.url)).concat(r.voice_url ? [ r.voice_url ] : []).filter(Boolean);
window.sop_patchCats = async function(mutate) {
  const arr = await window.sop_patchArr('sop_categories', mutate);
  globalSOPCategories = arr;
  return arr;
};

window.initSopApp = async function() {
  const hasManagePerm = typeof window.hasUserPerm === 'function' ? window.hasUserPerm('sop_manage') : false;
  const isAdmin = hasManagePerm;
  const adminControls = document.getElementById('sopAdminControls');
  if (adminControls) {
    if (isAdmin) adminControls.classList.remove('hidden'); else adminControls.classList.add('hidden');
  }
  const rulesAdminControls = document.getElementById('sopRulesAdminControls');
  if (rulesAdminControls) {
    if (isAdmin) rulesAdminControls.classList.remove('hidden'); else rulesAdminControls.classList.add('hidden');
  }
  currentSopId = null;
  sopPinFilterActive = false;
  sop_updatePinFilterBtn();
  document.getElementById('sopReaderContent').innerHTML = window.renderTemplate('tpl-sop-empty');
  await sop_loadCategories();
  await sop_fetchData();
  await sop_loadTelegramConfig();
  await sop_loadGroups();
  sopActiveTab = 'rules';
  sop_switchTab('rules');
};

window.sop_switchTab = function(tabName) {
  sopActiveTab = tabName;
  document.querySelectorAll('#sopApp .sop-tab-btn').forEach((b => b.classList.toggle('sp-on', b.id === 'sopTabBtn_' + tabName)));
  const tabRules = document.getElementById('sopTab_rules');
  const tabSop = document.getElementById('sopTab_sop');
  const btnRules = document.getElementById('sopTabBtn_rules');
  const btnSop = document.getElementById('sopTabBtn_sop');
  if (tabName === 'rules') {
    if (tabRules) {
      tabRules.classList.remove('hidden');
      tabRules.classList.add('flex');
    }
    if (tabSop) {
      tabSop.classList.add('hidden');
      tabSop.classList.remove('flex');
    }
    if (btnRules) {
      btnRules.classList.remove('bg-slate-100', 'dark:bg-slate-900', 'text-slate-600', 'dark:text-gray-400', 'border-gray-300', 'dark:border-slate-600', 'hover:bg-slate-200', 'dark:hover:bg-slate-700');
      btnRules.classList.add('bg-gradient-to-b', 'from-orange-500', 'to-amber-500', 'text-white', 'border-orange-400', '-mb-px');
    }
    if (btnSop) {
      btnSop.classList.add('bg-slate-100', 'dark:bg-slate-900', 'text-slate-600', 'dark:text-gray-400', 'border-gray-300', 'dark:border-slate-600', 'hover:bg-slate-200', 'dark:hover:bg-slate-700');
      btnSop.classList.remove('bg-gradient-to-b', 'from-rose-500', 'to-pink-500', 'text-white', 'border-rose-400', '-mb-px');
    }
    sop_renderRulesCategoryDropdown();
    sop_renderAllRulesPage();
  } else {
    if (tabRules) {
      tabRules.classList.add('hidden');
      tabRules.classList.remove('flex');
    }
    if (tabSop) {
      tabSop.classList.remove('hidden');
      tabSop.classList.add('flex');
    }
    if (btnSop) {
      btnSop.classList.remove('bg-slate-100', 'dark:bg-slate-900', 'text-slate-600', 'dark:text-gray-400', 'border-gray-300', 'dark:border-slate-600', 'hover:bg-slate-200', 'dark:hover:bg-slate-700');
      btnSop.classList.add('bg-gradient-to-b', 'from-rose-500', 'to-pink-500', 'text-white', 'border-rose-400', '-mb-px');
    }
    if (btnRules) {
      btnRules.classList.add('bg-slate-100', 'dark:bg-slate-900', 'text-slate-600', 'dark:text-gray-400', 'border-gray-300', 'dark:border-slate-600', 'hover:bg-slate-200', 'dark:hover:bg-slate-700');
      btnRules.classList.remove('bg-gradient-to-b', 'from-orange-500', 'to-amber-500', 'text-white', 'border-orange-400', '-mb-px');
    }
  }
};

window.sop_loadCategories = async function() {
  try {
    // (1) เดิมใช้ .single() ไม่เช็ค error → เน็ตสะดุด = เขียนหมวดเริ่มต้นทับของจริง · ตอนนี้ error = หยุด ไม่เขียนอะไร
    const {data: data, error: loadErr} = await appDB.from('settings').select('value').eq('key', 'sop_categories').maybeSingle();
    if (loadErr) throw loadErr;
    if (data && data.value) {
      globalSOPCategories = JSON.parse(data.value);
    } else {
      const SOP_DEFAULT_CATS = [ {
        id: 'การฝาก',
        name: '💰 การฝาก',
        color: '#10b981'
      }, {
        id: 'การถอน',
        name: '💸 การถอน',
        color: '#f97316'
      }, {
        id: 'เครดิต',
        name: '🪙 เครดิต',
        color: '#eab308'
      }, {
        id: 'เคสพิเศษ',
        name: '⚠️ เคสพิเศษ',
        color: '#ef4444'
      }, {
        id: 'กฎทั่วไป',
        name: '📌 กฎทั่วไป',
        color: '#3b82f6'
      } ];
      // ยังไม่มีแถวจริงๆ → ใส่ค่าเริ่มต้น (ถ้าระหว่างนี้มีคนสร้างแล้ว ไม่ทับ)
      await window.sop_patchCats((arr => { if (arr.length) return false; SOP_DEFAULT_CATS.forEach((c => arr.push(c))); }));
    }
    const defaultColors = [ '#10b981', '#f97316', '#eab308', '#ef4444', '#3b82f6', '#a855f7', '#ec4899' ];
    if (globalSOPCategories.some((c => !c.color))) {
      await window.sop_patchCats((arr => {
        let ch = false;
        arr.forEach(((c, i) => { if (!c.color) { c.color = defaultColors[i % defaultColors.length]; ch = true; } }));
        if (!ch) return false;
      }));
    }
    sop_renderCategoryDropdowns();
  } catch (e) {
    console.error('sop_loadCategories error:', e);
    if (!Array.isArray(globalSOPCategories)) globalSOPCategories = [];
    sop_renderCategoryDropdowns();
  }
};

window.sop_renderCategoryDropdowns = function() {
  const filterSelect = document.getElementById('sopCategory');
  if (filterSelect) {
    const currentVal = filterSelect.value;
    let html = '<option value="ALL">📂 ทุกหมวดหมู่</option>';
    globalSOPCategories.forEach((c => html += `<option value="${sop_esc(c.id)}">${sop_esc(c.name)}</option>`));
    filterSelect.innerHTML = html;
    if (currentVal && (currentVal === 'ALL' || globalSOPCategories.some((c => c.id === currentVal)))) filterSelect.value = currentVal; else filterSelect.value = 'ALL';
  }
  sop_renderRulesCategoryDropdown();
};

window.sop_renderRulesCategoryDropdown = function() {
  const filterSelect = document.getElementById('sopRulesCatFilter');
  if (!filterSelect) return;
  const currentVal = filterSelect.value;
  let html = '<option value="ALL">📂 ทุกหมวดหมู่</option>';
  globalSOPCategories.forEach((c => html += `<option value="${sop_esc(c.id)}">${sop_esc(c.name)}</option>`));
  filterSelect.innerHTML = html;
  if (currentVal && (currentVal === 'ALL' || globalSOPCategories.some((c => c.id === currentVal)))) filterSelect.value = currentVal; else filterSelect.value = 'ALL';
};

window.sop_manageCategories = function() {
  if (!window.sopRequire(window.sopCanManage)) return;
  const palette = [ {
    val: '#10b981',
    name: 'เขียว'
  }, {
    val: '#22c55e',
    name: 'เขียวสด'
  }, {
    val: '#06b6d4',
    name: 'ฟ้าอมเขียว'
  }, {
    val: '#3b82f6',
    name: 'ฟ้า'
  }, {
    val: '#6366f1',
    name: 'น้ำเงิน'
  }, {
    val: '#8b5cf6',
    name: 'ม่วง'
  }, {
    val: '#a855f7',
    name: 'ม่วงสด'
  }, {
    val: '#ec4899',
    name: 'ชมพู'
  }, {
    val: '#ef4444',
    name: 'แดง'
  }, {
    val: '#f97316',
    name: 'ส้ม'
  }, {
    val: '#f59e0b',
    name: 'ส้มทอง'
  }, {
    val: '#eab308',
    name: 'เหลือง'
  }, {
    val: '#84cc16',
    name: 'เขียวมะนาว'
  }, {
    val: '#64748b',
    name: 'เทา'
  } ];
  function buildPalette(currentColor, attr) {
    return palette.map((c => `\n            <button type="button" onclick="this.parentNode.querySelectorAll('button').forEach(b=>b.classList.remove('ring-2','ring-slate-900','dark:ring-white','scale-110')); this.classList.add('ring-2','ring-slate-900','dark:ring-white','scale-110'); this.parentNode.dataset.${attr} = '${c.val}';"\n                class="w-6 h-6 rounded-md border border-gray-300 dark:border-slate-600 shadow-sm transition ${currentColor === c.val ? 'ring-2 ring-slate-900 dark:ring-white scale-110' : ''}"\n                style="background-color: ${c.val};" title="${c.name}"></button>\n        `)).join('');
  }
  function buildList() {
    if (globalSOPCategories.length === 0) return '<div class="text-center text-gray-500 text-sm py-4">ไม่มีหมวดหมู่</div>';
    return globalSOPCategories.map(((c, idx) => `\n            <div class="bg-slate-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-xl mb-2 shadow-sm overflow-hidden">\n                <div class="px-3 py-2 flex justify-between items-center gap-2" style="border-left: 6px solid ${c.color || '#f97316'};">\n                    <span class="text-slate-800 dark:text-white font-bold text-sm flex-1 truncate">${sop_esc(c.name)}</span>\n                    <button onclick="document.getElementById('sopCatPalette_${idx}').classList.toggle('hidden')" class="text-blue-400 hover:text-white bg-white dark:bg-slate-800 hover:bg-blue-500 px-2 py-1.5 rounded-lg transition shadow-sm border border-gray-200 dark:border-slate-700" title="เปลี่ยนสี"><span class="material-icons text-[16px]">palette</span></button>\n                    <button onclick="sop_deleteCategory(${idx})" class="text-red-400 hover:text-white bg-white dark:bg-slate-800 hover:bg-red-500 px-2 py-1.5 rounded-lg transition shadow-sm border border-gray-200 dark:border-slate-700" title="ลบหมวดหมู่"><span class="material-icons text-[16px]">delete</span></button>\n                </div>\n                <div id="sopCatPalette_${idx}" class="hidden px-3 py-2 border-t border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800/50">\n                    <div class="text-[10px] font-bold text-gray-500 mb-1.5 uppercase tracking-wider">เลือกสีหมวด</div>\n                    <div class="flex flex-wrap gap-1.5" data-color="${c.color || '#f97316'}" id="sopCatPaletteBtns_${idx}">\n                        ${buildPalette(c.color || '#f97316', 'color')}\n                    </div>\n                    <button onclick="sop_saveCategoryColor(${idx})" class="mt-2 w-full bg-emerald-600 hover:bg-emerald-500 text-white py-1.5 rounded-lg text-xs font-bold transition active:scale-95 shadow-sm flex items-center justify-center gap-1"><span class="material-icons text-[14px]">check</span>บันทึกสี</button>\n                </div>\n            </div>\n        `)).join('');
  }
  window.renderSopManageCatHtml = buildList;
  const initialPaletteHtml = buildPalette('#f97316', 'newcatcolor');
  const htmlContent = `\n        <div class="text-left mt-4">\n            <div class="bg-slate-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-xl p-3 mb-4">\n                <div class="text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase tracking-widest mb-2">เพิ่มหมวดหมู่ใหม่</div>\n                <input type="text" id="newSopCatName" placeholder="พิมพ์ชื่อหมวดหมู่ใหม่..." class="w-full bg-white dark:bg-slate-800 border border-gray-300 dark:border-slate-600 text-slate-800 dark:text-white rounded-xl p-2.5 text-sm outline-none focus:border-rose-500 shadow-inner font-bold mb-2">\n                <div class="text-[10px] font-bold text-gray-500 mb-1.5">เลือกสี:</div>\n                <div class="flex flex-wrap gap-1.5 mb-2" data-newcatcolor="#f97316" id="sopNewCatPalette">${initialPaletteHtml}</div>\n                <button onclick="sop_addCategory()" class="w-full bg-rose-600 hover:bg-rose-500 text-white px-4 py-2 rounded-xl font-bold shadow-md transition active:scale-95 flex items-center justify-center gap-1 border border-rose-500"><span class="material-icons text-sm">add</span> เพิ่มหมวดหมู่</button>\n            </div>\n            <div class="text-[10px] text-gray-500 dark:text-gray-400 font-bold uppercase tracking-widest mb-2 border-b border-gray-200 dark:border-slate-700 pb-1">หมวดหมู่ที่มีอยู่</div>\n            <div id="sopCatListContainer" class="max-h-[40vh] overflow-y-auto custom-scrollbar pr-2 pb-2">\n                ${buildList()}\n            </div>\n        </div>\n    `;
  Swal.fire({
    title: '<div class="text-xl font-black text-slate-800 dark:text-white flex items-center justify-center gap-2"><span class="material-icons text-rose-500">category</span> จัดการหมวดหมู่</div>',
    html: htmlContent,
    showConfirmButton: false,
    showCloseButton: true,
    width: '560px',
    customClass: {
      popup: 'dark:bg-slate-800 dark:text-white rounded-[2rem] border border-slate-200 dark:border-slate-700 shadow-2xl'
    }
  });
};

window.sop_saveCategoryColor = async function(idx) {
  if (!window.sopRequire(window.sopCanManage)) return;
  const palette = document.getElementById(`sopCatPaletteBtns_${idx}`);
  if (!palette) return;
  const newColor = palette.dataset.color;
  if (!newColor || !globalSOPCategories[idx]) return;
  const catId = globalSOPCategories[idx].id;
  try {
    await window.sop_patchCats((arr => { const c = arr.find((x => x.id === catId)); if (!c) return false; c.color = newColor; }));
  } catch (e) {
    Swal.fire('บันทึกไม่สำเร็จ', String(e.message || e), 'error');
    return;
  }
  document.getElementById('sopCatListContainer').innerHTML = window.renderSopManageCatHtml();
  sop_renderAllRulesPage();
  sop_renderList();
  sop_showInlineToast('เปลี่ยนสีหมวดแล้ว ✅', 'success');
};

window.sop_addCategory = async function() {
  if (!window.sopRequire(window.sopCanManage)) return;
  const input = document.getElementById('newSopCatName');
  const val = input.value.trim();
  if (!val) return;
  const id = val.replace(/([\u2700-\u27BF]|[\uE000-\uF8FF]|\uD83C[\uDC00-\uDFFF]|\uD83D[\uDC00-\uDFFF]|[\u2011-\u26FF]|\uD83E[\uDD10-\uDDFF])/g, '').trim() || val;
  if (globalSOPCategories.some((c => c.id === id || c.name === val))) {
    Swal.showValidationMessage('มีหมวดหมู่นี้ในระบบแล้วครับ');
    return;
  }
  Swal.resetValidationMessage();
  const palette = document.getElementById('sopNewCatPalette');
  const color = palette && palette.dataset.newcatcolor || '#f97316';
  input.value = '';
  try {
    await window.sop_patchCats((arr => { if (arr.some((c => c.id === id || c.name === val))) return false; arr.push({ id: id, name: val, color: color }); }));
  } catch (e) {
    Swal.fire('บันทึกไม่สำเร็จ', String(e.message || e), 'error');
    return;
  }
  document.getElementById('sopCatListContainer').innerHTML = window.renderSopManageCatHtml();
  sop_renderCategoryDropdowns();
  sop_renderAllRulesPage();
};

window.sop_deleteCategory = async function(idx) {
  if (!window.sopRequire(window.sopCanManage)) return;
  const cat = globalSOPCategories[idx];
  if (!cat) return;
  const catId = cat.id;
  // (9) นับทั้งขั้นตอน (SOP) และกติกา
  const usedSop = globalSOPData.filter((r => r.category === catId)).length;
  const usedRule = (globalStandaloneRules || []).filter((r => r.category === catId)).length;
  let warnText = `ต้องการลบหมวด "${cat.name}" ใช่หรือไม่?`;
  if (usedSop + usedRule > 0) warnText += `\n\n⚠️ ยังมีขั้นตอน ${usedSop} ข้อ และกติกา ${usedRule} ข้อ ใช้หมวดนี้อยู่ (จะกลายเป็น "ไม่ระบุหมวด")`;
  const confirm = await Swal.fire({
    title: 'ยืนยันลบหมวดหมู่?',
    text: warnText,
    icon: 'warning',
    showCancelButton: true,
    confirmButtonColor: '#ef4444',
    cancelButtonColor: '#64748b',
    confirmButtonText: 'ลบทิ้ง',
    cancelButtonText: 'ยกเลิก'
  });
  if (confirm.isConfirmed) {
    try {
      await window.sop_patchCats((arr => { const i = arr.findIndex((c => c.id === catId)); if (i === -1) return false; arr.splice(i, 1); }));
    } catch (e) {
      Swal.fire('บันทึกไม่สำเร็จ', String(e.message || e), 'error');
      return;
    }
    sop_renderCategoryDropdowns();
    sop_renderList();
    sop_renderAllRulesPage();
  }
};

window.sop_fetchData = async function(silent) {
  const container = document.getElementById('sopListContainer');
  if (container && !silent) container.innerHTML = '<div class="text-center text-gray-500 py-10"><span class="material-icons animate-spin mb-2">sync</span><br>กำลังโหลด...</div>';
  try {
    const {data: data, error: fetchErr} = await appDB.from('settings').select('value').eq('key', 'sop_data').maybeSingle();
    if (fetchErr) throw fetchErr;
    if (data && data.value) {
      globalSOPData = JSON.parse(data.value);
    } else {
      globalSOPData = [];
    }
    window._sopDataLoadOk = true;
    window.sop_normSopData(globalSOPData);
    sop_sortData();
    sop_renderList();
    if (currentSopId) sop_readRule(currentSopId, true);
    await sop_fetchStandaloneRules();
  } catch (e) {
    console.error('sop_fetchData error:', e);
    window._sopDataLoadOk = false;
    if (!Array.isArray(globalSOPData)) globalSOPData = [];
    sop_renderList();
    if (container && !globalSOPData.length) container.innerHTML = '<div class="text-center text-red-400 py-10 font-bold">โหลดข้อมูลไม่สำเร็จ · กดรีเฟรชหน้าอีกครั้ง</div>';
  }
};

window.sop_normSopData = function(list) {
    (list || []).forEach((r => {
      if (!r.priority) r.priority = 'medium';
      if (typeof r.pinned !== 'boolean') r.pinned = false;
      if (!Array.isArray(r.shifts)) r.shifts = [ 'all' ];
      if (!Array.isArray(r.tags)) r.tags = [];
      if (!Array.isArray(r.attachments)) r.attachments = [];
      if (typeof r.view_count !== 'number') r.view_count = 0;
      if (!Array.isArray(r.read_by)) r.read_by = [];
      if (!Array.isArray(r.history)) r.history = [];
      if (!Array.isArray(r.rules)) r.rules = [];
      r.rules.forEach((rule => {
        if (!rule.color) rule.color = '';
        if (!rule.subgroup) rule.subgroup = '';
        if (!Array.isArray(rule.images)) rule.images = [];
      }));
      if (!r.voice_url) r.voice_url = '';
    }));
    return list;
};
// บันทึก SOP แบบ patch แล้วอัปเดตรายการในเครื่องเป็นของล่าสุด
window.sop_patchSopData = async function(mutate) {
  if (window._sopDataLoadOk === false) throw new Error('ยังโหลดคู่มือไม่สำเร็จ จึงยังบันทึกไม่ได้ (กันข้อมูลหาย) · รีเฟรชหน้าแล้วลองใหม่');
  const arr = await window.sop_patchArr('sop_data', mutate);
  globalSOPData = window.sop_normSopData(arr);
  sop_sortData();
  sop_updateUnreadBadge();
  return globalSOPData;
};

window.sop_fetchStandaloneRules = async function() {
  try {
    const {data: data, error: fetchErr} = await appDB.from('settings').select('value').eq('key', 'sop_rules_standalone').maybeSingle();
    if (fetchErr) throw fetchErr;
    window._sopStandaloneLoadOk = true;
    if (data && data.value) {
      globalStandaloneRules = JSON.parse(data.value);
    } else {
      globalStandaloneRules = [];
    }
    window.sop_normRules(globalStandaloneRules);
    sop_updateUnreadBadge();
    if (typeof sop_updateTabCounters === 'function') sop_updateTabCounters();
  } catch (e) {
    window._sopStandaloneLoadOk = false;
    if (!Array.isArray(globalStandaloneRules)) globalStandaloneRules = [];
    sop_updateUnreadBadge();
  }
};

window.sop_normRules = function(list) {
    (list || []).forEach((r => {
      if (!r.color) r.color = '';
      if (!r.subgroup) r.subgroup = '';
      if (!Array.isArray(r.images)) r.images = [];
      if (!r.type) r.type = 'do';
      if (!r.title) r.title = '';
      if (!r.text) r.text = '';
      if (typeof r.pinned !== 'boolean') r.pinned = false;
      if (!Array.isArray(r.read_by)) r.read_by = [];
      if (!r.voice_url) r.voice_url = '';
    }));
    return list;
};
window.sop_patchRules = async function(mutate) {
  if (window._sopStandaloneLoadOk === false) throw new Error('ยังโหลดกติกาไม่สำเร็จ จึงยังบันทึกไม่ได้ (กันข้อมูลหาย) · รีเฟรชหน้าแล้วลองใหม่');
  const arr = await window.sop_patchArr('sop_rules_standalone', mutate);
  globalStandaloneRules = window.sop_normRules(arr);
  sop_updateUnreadBadge();
  return globalStandaloneRules;
};

window.sop_saveStandaloneRules = async function() {
  if (window._sopStandaloneLoadOk === false) throw new Error('ยังโหลดกติกาไม่สำเร็จ จึงยังบันทึกไม่ได้ (กันข้อมูลหาย) · รีเฟรชหน้าแล้วลองใหม่');
  const {error: error} = await appDB.from('settings').upsert([ {
    key: 'sop_rules_standalone',
    value: JSON.stringify(globalStandaloneRules)
  } ]);
  if (error) throw error;
  sop_updateUnreadBadge();
};

window.sop_updateUnreadBadge = function() {
  const badge = document.getElementById('sopUnreadBadge');
  if (!badge) return;
  const myUsername = currentUser && currentUser.username || '';
  if (!myUsername) {
    badge.classList.add('hidden');
    return;
  }
  let count = 0;
  (globalSOPData || []).forEach((r => {
    const readBy = r.read_by || [];
    if (!readBy.includes(myUsername)) count++;
  }));
  (globalStandaloneRules || []).forEach((r => {
    const readBy = r.read_by || [];
    if (!readBy.includes(myUsername)) count++;
  }));
  if (count > 0) {
    badge.classList.remove('hidden');
    badge.innerText = count > 99 ? '99+' : count;
  } else {
    badge.classList.add('hidden');
  }
};

window.sop_softRefresh = async function() {
  if (document.hidden) {
    window._sopRtStale = true;
    return;
  }
  const keys = window._sopRtKeys || new Set;
  window._sopRtKeys = new Set;
  try {
    if (keys.has('sop_categories')) await sop_loadCategories();
    if (keys.has('sop_groups') && typeof sop_loadGroups === 'function') await sop_loadGroups();
    if (keys.has('sop_telegram_config') && typeof sop_loadTelegramConfig === 'function') await sop_loadTelegramConfig();
    if (keys.has('sop_data')) await sop_fetchData(true); else if (keys.has('sop_rules_standalone')) await sop_fetchStandaloneRules();
    if (typeof sop_updateTabCounters === 'function') sop_updateTabCounters();
    if (typeof sop_renderAllRulesPage === 'function') sop_renderAllRulesPage();
    if (typeof sop_renderList === 'function') sop_renderList();
  } catch (e) {
    console.warn('sop refresh', e);
  }
};

if (!window._sopVisBound) {
  window._sopVisBound = true;
  document.addEventListener('visibilitychange', (() => {
    if (!document.hidden && window._sopRtStale) {
      window._sopRtStale = false;
      window._sopRtKeys = new Set([ 'sop_data', 'sop_rules_standalone', 'sop_categories', 'sop_groups' ]);
      window.sop_softRefresh();
    }
  }));
}

window.sop_patchSetting = async function(key, mutate) {
  const {data: data, error: error} = await appDB.from('settings').select('value').eq('key', key).maybeSingle();
  if (error) throw error;
  if (!data || !data.value) throw new Error('ไม่พบข้อมูล');
  const arr = JSON.parse(data.value);
  if (!Array.isArray(arr)) throw new Error('ข้อมูลไม่ถูกต้อง');
  if (mutate(arr) === false) return arr;
  const {error: e2} = await appDB.from('settings').upsert([ {
    key: key,
    value: JSON.stringify(arr)
  } ]);
  if (e2) throw e2;
  return arr;
};

window.sop_patchStandaloneRead = function(rule, username, add) {
  const same = x => x && (rule.id != null ? String(x.id) === String(rule.id) : x.title === rule.title && x.text === rule.text && x.created_at === rule.created_at);
  return window.sop_patchSetting('sop_rules_standalone', (arr => {
    const it = arr.find(same);
    if (!it) return false;
    if (!Array.isArray(it.read_by)) it.read_by = [];
    const has = it.read_by.includes(username);
    if (add && has || !add && !has) return false;
    it.read_by = add ? it.read_by.concat(username) : it.read_by.filter((u => u !== username));
  }));
};

window.sop_saveAllData = async function() {
  if (window._sopDataLoadOk === false) throw new Error('ยังโหลดคู่มือไม่สำเร็จ จึงยังบันทึกไม่ได้ (กันข้อมูลหาย) · รีเฟรชหน้าแล้วลองใหม่');
  const {error: error} = await appDB.from('settings').upsert([ {
    key: 'sop_data',
    value: JSON.stringify(globalSOPData)
  } ]);
  if (error) throw error;
  sop_updateUnreadBadge();
};

function sop_sortData() {
  const priorityOrder = {
    high: 0,
    medium: 1,
    low: 2
  };
  globalSOPData.sort(((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    const pa = priorityOrder[a.priority] ?? 1;
    const pb = priorityOrder[b.priority] ?? 1;
    if (pa !== pb) return pa - pb;
    return new Date(b.updated_at || b.created_at) - new Date(a.updated_at || a.created_at);
  }));
}

window.sop_togglePinFilter = function() {
  sopPinFilterActive = !sopPinFilterActive;
  sop_updatePinFilterBtn();
  sop_renderList();
};

function sop_updatePinFilterBtn() {
  const btn = document.getElementById('sopPinFilterBtn');
  if (!btn) return;
  if (sopPinFilterActive) {
    btn.classList.remove('bg-slate-100', 'dark:bg-slate-900', 'text-slate-700', 'dark:text-gray-300');
    btn.classList.add('bg-amber-500', 'text-white', 'border-amber-400');
  } else {
    btn.classList.add('bg-slate-100', 'dark:bg-slate-900', 'text-slate-700', 'dark:text-gray-300');
    btn.classList.remove('bg-amber-500', 'text-white', 'border-amber-400');
  }
}

window.sop_renderList = function() {
  const term = document.getElementById('sopSearch') ? document.getElementById('sopSearch').value.toLowerCase() : '';
  const cat = document.getElementById('sopCategory') ? document.getElementById('sopCategory').value : 'ALL';
  const shiftF = document.getElementById('sopShiftFilter') ? document.getElementById('sopShiftFilter').value : 'ALL';
  const pri = document.getElementById('sopPriorityFilter') ? document.getElementById('sopPriorityFilter').value : 'ALL';
  const container = document.getElementById('sopListContainer');
  const countEl = document.getElementById('sopCount');
  if (!container) return;
  let filtered = globalSOPData.filter((item => {
    const tagText = (item.tags || []).join(' ').toLowerCase();
    const matchSearch = (item.title || '').toLowerCase().includes(term) || (item.content || '').toLowerCase().includes(term) || (item.examples || '').toLowerCase().includes(term) || tagText.includes(term);
    const matchCat = cat === 'ALL' || item.category === cat;
    const itemShifts = item.shifts || [ 'all' ];
    const matchShift = shiftF === 'ALL' || itemShifts.includes('all') || itemShifts.map(window.sopNormShift).includes(shiftF);
    const matchPri = pri === 'ALL' || item.priority === pri;
    const matchPin = !sopPinFilterActive || item.pinned;
    return matchSearch && matchCat && matchShift && matchPri && matchPin;
  }));
  if (countEl) countEl.innerText = `${filtered.length}/${globalSOPData.length}`;
  sop_updateTabCounters();
  if (globalSOPData.length === 0) {
    const isAdmin = canPerm('sop_manage');
    const hint = isAdmin ? 'กดปุ่ม "เพิ่มกฎใหม่" เพื่อเริ่ม' : 'รอผู้ดูแลเพิ่มกฎ';
    container.innerHTML = window.renderTemplate('tpl-sop-no-rules', {
      hint: hint
    });
    return;
  }
  if (filtered.length === 0) {
    container.innerHTML = window.renderTemplate('tpl-sop-no-rules', {
      hint: 'ไม่พบกฎตามเงื่อนไข'
    });
    return;
  }
  const myUsername = currentUser && currentUser.username || '';
  const groupedByCategory = {};
  filtered.forEach((item => {
    const catKey = item.category || '__uncat__';
    if (!groupedByCategory[catKey]) groupedByCategory[catKey] = [];
    groupedByCategory[catKey].push(item);
  }));
  const orderedCatKeys = [];
  globalSOPCategories.forEach((c => {
    if (groupedByCategory[c.id]) orderedCatKeys.push(c.id);
  }));
  Object.keys(groupedByCategory).forEach((k => {
    if (!orderedCatKeys.includes(k)) orderedCatKeys.push(k);
  }));
  function buildItemHtml(item) {
    let icon = 'rule', iconColor = 'text-gray-500 dark:text-gray-400';
    const cs = item.category || '';
    if (cs.includes('ฝาก')) {
      icon = 'savings';
      iconColor = 'text-emerald-500 dark:text-emerald-400';
    } else if (cs.includes('ถอน')) {
      icon = 'payments';
      iconColor = 'text-blue-500 dark:text-blue-400';
    } else if (cs.includes('เครดิต')) {
      icon = 'monetization_on';
      iconColor = 'text-amber-500 dark:text-amber-400';
    } else if (cs.includes('พิเศษ')) {
      icon = 'warning';
      iconColor = 'text-rose-500 dark:text-rose-400';
    } else if (cs.includes('ทั่วไป')) {
      icon = 'menu_book';
      iconColor = 'text-purple-500 dark:text-purple-400';
    }
    const displayCat = globalSOPCategories.find((x => x.id === item.category))?.name || item.category;
    const dateRaw = item.updated_at || item.created_at;
    const date = dateRaw ? new Date(dateRaw).toLocaleDateString('th-TH') : '-';
    const priorityOpt = SOP_PRIORITY_OPTIONS.find((p => p.id === item.priority)) || SOP_PRIORITY_OPTIONS[1];
    const priorityBorder = priorityOpt.border;
    const priorityBadge = item.priority === 'high' ? '<span class="text-[10px] mr-0.5" title="สำคัญมาก">🔴</span>' : item.priority === 'medium' ? '<span class="text-[10px] mr-0.5" title="ปานกลาง">🟡</span>' : '<span class="text-[10px] mr-0.5" title="ทั่วไป">🟢</span>';
    const pinIcon = item.pinned ? '<span class="absolute top-1.5 right-1.5 material-icons text-amber-500 text-[16px]" title="ปักหมุด">push_pin</span>' : '';
    const shifts = item.shifts || [ 'all' ];
    let shiftBadges = '';
    if (!shifts.includes('all')) {
      shifts.forEach((s => {
        const sOpt = SOP_SHIFT_OPTIONS.find((x => x.id === s));
        if (sOpt) shiftBadges += `<span class="text-[9px] px-1.5 py-0.5 rounded ${sOpt.color} border">${sOpt.short}</span>`;
      }));
    } else {
      shiftBadges = '<span class="text-[9px] px-1.5 py-0.5 rounded bg-gray-100 dark:bg-slate-700 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-slate-600">ทุกกะ</span>';
    }
    const readBy = item.read_by || [];
    const isReadByMe = readBy.includes(myUsername);
    let readIndicator = '';
    if (readBy.length > 0) {
      readIndicator = isReadByMe ? `<span class="text-[9px] px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-700 flex items-center gap-0.5"><span class="material-icons text-[10px]">verified</span>อ่านแล้ว</span>` : `<span class="text-[9px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-gray-300 border border-slate-200 dark:border-slate-600 flex items-center gap-0.5"><span class="material-icons text-[10px]">groups</span>${readBy.length} คน</span>`;
    }
    let tagsHtml = '';
    if (item.tags && item.tags.length > 0) {
      tagsHtml = '<div class="flex flex-wrap gap-1 mt-1.5">' + item.tags.slice(0, 4).map((t => `<span class="text-[9px] px-1.5 py-0.5 rounded bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-700">#${t}</span>`)).join('') + (item.tags.length > 4 ? `<span class="text-[9px] px-1 text-gray-500">+${item.tags.length - 4}</span>` : '') + '</div>';
    }
    const attCount = (item.attachments || []).length;
    const attachmentIcon = attCount > 0 ? `<span class="flex items-center gap-0.5 text-amber-600 dark:text-amber-400"><span class="material-icons text-[11px]">attach_file</span>${attCount}</span>` : '';
    const voiceIcon = item.voice_url ? `<span class="flex items-center gap-0.5 text-rose-600 dark:text-rose-400" title="มีเสียงอธิบาย"><span class="material-icons text-[11px]">mic</span></span>` : '';
    const activeBg = currentSopId === item.id ? 'bg-rose-50 dark:bg-rose-900/20 border border-rose-400 ring-2 ring-rose-300 dark:ring-rose-700' : 'bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-700 hover:border-rose-400 dark:hover:border-rose-500/50 hover:bg-white dark:hover:bg-slate-800';
    const hasManagePermLi = typeof window.hasUserPerm === 'function' ? window.hasUserPerm('sop_manage') : false;
    const isAdminLi = hasManagePermLi;
    const moveCategoryBtn = isAdminLi ? `<button onclick="event.stopPropagation(); sop_quickMoveCategory('${item.id}')" class="ml-auto bg-white dark:bg-slate-800 hover:bg-blue-100 dark:hover:bg-blue-500/20 text-gray-400 hover:text-blue-500 px-2 py-1 rounded-lg transition border border-gray-200 dark:border-slate-700 shadow-sm flex items-center gap-1" title="ย้ายไปหมวดอื่น"><span class="material-icons text-[12px]">drive_file_move</span>ย้ายหมวด</button>` : '';
    return window.renderTemplate('tpl-sop-list-item', {
      id: item.id,
      activeBg: activeBg,
      iconColor: iconColor,
      icon: icon,
      priorityBorder: priorityBorder,
      priorityBadge: priorityBadge,
      pinIcon: pinIcon,
      title: item.title || '(ไม่มีชื่อ)',
      displayCat: displayCat || 'ไม่ระบุหมวด',
      shiftBadges: shiftBadges,
      readIndicator: readIndicator,
      tagsHtml: tagsHtml,
      date: date,
      viewCount: item.view_count || 0,
      attachmentIcon: attachmentIcon,
      voiceIcon: voiceIcon,
      rulesCountBadge: '',
      moveCategoryBtn: moveCategoryBtn
    });
  }
  if (!window._sopCollapsedCats) window._sopCollapsedCats = new Set;
  let listHtml = '';
  orderedCatKeys.forEach((catKey => {
    const items = groupedByCategory[catKey];
    const catObj = globalSOPCategories.find((c => c.id === catKey));
    const catLabel = catKey === '__uncat__' ? '(ไม่ระบุหมวด)' : catObj ? catObj.name : catKey;
    const catColor = catObj?.color || '#64748b';
    const isCollapsed = window._sopCollapsedCats.has(catKey);
    let catIcon = 'rule';
    if (catLabel.includes('ฝาก')) catIcon = 'savings'; else if (catLabel.includes('ถอน')) catIcon = 'payments'; else if (catLabel.includes('เครดิต')) catIcon = 'monetization_on'; else if (catLabel.includes('พิเศษ')) catIcon = 'warning'; else if (catLabel.includes('ทั่วไป')) catIcon = 'menu_book';
    const itemsHtml = items.map(buildItemHtml).join('');
    const safeCatKey = (catKey || '').replace(/'/g, '');
    listHtml += `\n            <div class="rounded-xl overflow-hidden shadow-sm mb-3 border border-gray-200 dark:border-slate-700">\n                <div onclick="sop_toggleCatFolder('${safeCatKey}')" class="cursor-pointer text-white px-3 py-2 flex items-center gap-2 transition" style="background: ${catColor};">\n                    <span class="material-icons text-[18px]">${catIcon}</span>\n                    <span class="font-black text-sm tracking-wide flex-1 truncate">${catLabel.replace(/</g, '&lt;')}</span>\n                    <span class="bg-white/20 text-white text-[10px] font-black px-2 py-0.5 rounded-full">${items.length}</span>\n                    <span class="material-icons text-white transition ${isCollapsed ? '' : 'rotate-180'} text-[18px]">expand_more</span>\n                </div>\n                ${isCollapsed ? '' : `<div class="bg-slate-50 dark:bg-slate-900/30 p-2 space-y-2">${itemsHtml}</div>`}\n            </div>\n        `;
  }));
  container.innerHTML = listHtml;
};

window.sop_toggleCatFolder = function(catKey) {
  if (!window._sopCollapsedCats) window._sopCollapsedCats = new Set;
  if (window._sopCollapsedCats.has(catKey)) window._sopCollapsedCats.delete(catKey); else window._sopCollapsedCats.add(catKey);
  sop_renderList();
};

window.sop_quickMoveCategory = async function(ruleId) {
  if (!window.sopRequire(window.sopCanManage)) return;
  const item = globalSOPData.find((r => String(r.id) === String(ruleId)));
  if (!item) return;
  const currentCatLabel = globalSOPCategories.find((c => c.id === item.category))?.name || item.category || 'ไม่ระบุ';
  const optionsHtml = globalSOPCategories.map((c => {
    const isCurrent = c.id === item.category;
    const color = c.color || '#64748b';
    return `\n            <button type="button" data-catid="${c.id}" onclick="document.querySelectorAll('.qmCatBtn').forEach(b=>b.classList.remove('ring-2','ring-blue-500','scale-[1.02]')); this.classList.add('ring-2','ring-blue-500','scale-[1.02]'); document.getElementById('qmSelected').value='${c.id}';" \n                class="qmCatBtn w-full text-left p-3 rounded-xl border-2 ${isCurrent ? 'border-amber-400 bg-amber-50 dark:bg-amber-900/20 opacity-60' : 'border-gray-200 dark:border-slate-600 bg-white dark:bg-slate-900 hover:border-blue-400'} transition flex items-center gap-3 mb-2 shadow-sm" ${isCurrent ? 'disabled' : ''}>\n                <div class="w-5 h-5 rounded-md shrink-0" style="background-color: ${color};"></div>\n                <span class="text-sm font-bold text-slate-800 dark:text-white flex-1">${c.name}</span>\n                ${isCurrent ? '<span class="text-[10px] font-bold text-amber-600 dark:text-amber-400">หมวดปัจจุบัน</span>' : ''}\n            </button>\n        `;
  })).join('');
  const formHtml = `\n        <div class="text-left">\n            <div class="bg-blue-50 dark:bg-blue-900/20 border border-blue-300 dark:border-blue-700 rounded-xl p-3 mb-4 text-sm">\n                <div class="text-xs font-bold text-slate-500 dark:text-gray-400 uppercase tracking-wider mb-1">กฎที่จะย้าย</div>\n                <div class="font-bold text-slate-800 dark:text-white">${(item.title || '(ไม่มีชื่อ)').replace(/</g, '&lt;')}</div>\n                <div class="text-xs text-gray-500 mt-1">หมวดปัจจุบัน: <span class="font-bold">${currentCatLabel}</span></div>\n            </div>\n            <div class="text-[11px] font-bold text-slate-500 dark:text-gray-400 uppercase tracking-wider mb-2">เลือกหมวดใหม่</div>\n            <div class="max-h-[40vh] overflow-y-auto custom-scrollbar pr-1">${optionsHtml}</div>\n            <input type="hidden" id="qmSelected" value="">\n        </div>\n    `;
  const result = await Swal.fire({
    title: '<div class="text-xl font-black text-slate-800 dark:text-white flex items-center justify-center gap-2"><span class="material-icons text-blue-500">drive_file_move</span> ย้ายไปหมวดอื่น</div>',
    html: formHtml,
    width: '500px',
    showCancelButton: true,
    confirmButtonText: '<span class="material-icons text-sm align-middle mr-1">check</span> ย้าย',
    cancelButtonText: 'ยกเลิก',
    confirmButtonColor: '#3b82f6',
    cancelButtonColor: '#64748b',
    focusConfirm: false,
    customClass: {
      popup: 'dark:bg-slate-800 dark:text-white rounded-[2rem] border border-slate-200 dark:border-slate-700 shadow-2xl'
    },
    preConfirm: () => {
      const newCat = document.getElementById('qmSelected').value;
      if (!newCat) {
        Swal.showValidationMessage('กรุณาเลือกหมวดใหม่');
        return false;
      }
      if (newCat === item.category) {
        Swal.showValidationMessage('นี่คือหมวดเดิมอยู่แล้ว');
        return false;
      }
      return {
        newCat: newCat
      };
    }
  });
  if (!result.isConfirmed || !result.value) return;
  Swal.fire({
    title: 'กำลังย้าย...',
    didOpen: () => Swal.showLoading()
  });
  try {
    const oldCat = currentCatLabel;
    const newCatLabel = globalSOPCategories.find((c => c.id === result.value.newCat))?.name || result.value.newCat;
    const authorName = currentUser && (currentUser.username || currentUser.name) || 'ผู้ใช้';
    const nowIso = sop_nowIso();
    await window.sop_patchSopData((arr => {
      const it = arr.find((x => String(x.id) === String(ruleId)));
      if (!it) throw new Error('กฎนี้ถูกลบไปแล้ว');
      it.category = result.value.newCat;
      it.updated_at = nowIso;
      it.last_editor = authorName;
      if (!Array.isArray(it.history)) it.history = [];
      it.history.push({ timestamp: nowIso, editor: authorName, title_before: it.title, action: `ย้ายหมวด: ${oldCat} → ${newCatLabel}` });
      while (it.history.length > 5) it.history.shift();
    }));
    sop_sortData();
    sop_renderList();
    sop_updateTabCounters();
    Swal.fire({
      icon: 'success',
      title: `ย้ายไป "${newCatLabel}" แล้ว!`,
      timer: 1200,
      showConfirmButton: false
    });
  } catch (e) {
    Swal.fire('Error', e.message || 'ย้ายไม่สำเร็จ', 'error');
  }
};

window.sop_updateTabCounters = function() {
  const sopBadge = document.getElementById('sopTabSopCount');
  const rulesBadge = document.getElementById('sopTabRulesCount');
  const myUsername = currentUser && currentUser.username || '';
  if (sopBadge) sopBadge.innerText = globalSOPData.length;
  if (rulesBadge) {
    const total = (globalStandaloneRules || []).length;
    const unread = (globalStandaloneRules || []).filter((r => {
      const readBy = r.read_by || [];
      return !readBy.includes(myUsername);
    })).length;
    rulesBadge.innerText = total;
    const tabBtn = document.getElementById('sopTabBtn_rules');
    let newBadge = document.getElementById('sopRulesNewBadge');
    if (unread > 0) {
      if (!newBadge) {
        newBadge = document.createElement('span');
        newBadge.id = 'sopRulesNewBadge';
        newBadge.className = 'bg-red-500 text-white text-[10px] font-black px-1.5 py-0.5 rounded-full';
        if (tabBtn) tabBtn.appendChild(newBadge);
      }
      newBadge.innerText = unread > 99 ? '99+' : unread;
      newBadge.style.display = '';
    } else if (newBadge) {
      newBadge.style.display = 'none';
    }
  }
};

window._sopRtSub = window._sopRtSub || null;

window.subscribeSopChanges = function() {
  if (typeof appDB === 'undefined' || !appDB) return;
  if (window._sopRtSub) {
    try {
      appDB.removeChannel(window._sopRtSub);
    } catch (e) {}
  }
  var KEYS = [ 'sop_data', 'sop_categories', 'sop_groups', 'sop_rules_standalone', 'sop_telegram_config' ];
  window._sopRtSub = appDB.channel('sop-updates').on('postgres_changes', {
    event: '*',
    schema: 'public',
    table: 'settings',
    filter: 'key=in.(' + KEYS.join(',') + ')'
  }, (function(payload) {
    if (window._currentPageName !== 'sop') return;
    var key = payload.new && payload.new.key || payload.old && payload.old.key;
    if (KEYS.indexOf(key) === -1) return;
    window._sopRtKeys = window._sopRtKeys || new Set;
    window._sopRtKeys.add(key);
    clearTimeout(window._sopRtTimer);
    window._sopRtTimer = setTimeout((() => window.sop_softRefresh()), 700);
  })).subscribe();
  if (typeof window.registerPageSubscription === 'function') window.registerPageSubscription(window._sopRtSub);
};
