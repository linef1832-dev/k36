window.sop_exportPDF = async function() {
  const result = await Swal.fire({
    title: '<div class="text-xl font-black text-slate-800 dark:text-white flex items-center justify-center gap-2"><span class="material-icons text-blue-500">picture_as_pdf</span> Export PDF</div>',
    html: `\n            <div class="text-left space-y-3">\n                <div class="text-sm text-slate-700 dark:text-gray-200 bg-blue-50 dark:bg-blue-900/20 border border-blue-300 dark:border-blue-700 rounded-xl p-3">\n                    เลือกเนื้อหาที่จะส่งออกเป็น PDF\n                </div>\n                <div class="space-y-2">\n                    <label class="flex items-center gap-3 cursor-pointer p-3 rounded-xl border-2 border-rose-300 dark:border-rose-700 bg-rose-50 dark:bg-rose-900/20 hover:border-rose-500 transition has-[:checked]:bg-rose-200 dark:has-[:checked]:bg-rose-900/50 has-[:checked]:border-rose-500">\n                        <input type="radio" name="exportMode" value="all" class="w-4 h-4 accent-rose-500" checked>\n                        <div class="flex-1">\n                            <div class="font-bold text-sm">ทั้งหมด</div>\n                            <div class="text-xs text-gray-500">กติกาขั้นตอน + ขั้นตอนต่างๆ (SOP)</div>\n                        </div>\n                    </label>\n                    <label class="flex items-center gap-3 cursor-pointer p-3 rounded-xl border-2 border-orange-300 dark:border-orange-700 bg-orange-50 dark:bg-orange-900/20 hover:border-orange-500 transition has-[:checked]:bg-orange-200 dark:has-[:checked]:bg-orange-900/50 has-[:checked]:border-orange-500">\n                        <input type="radio" name="exportMode" value="rules" class="w-4 h-4 accent-orange-500">\n                        <div class="flex-1">\n                            <div class="font-bold text-sm">เฉพาะกติกาขั้นตอน</div>\n                            <div class="text-xs text-gray-500">${(globalStandaloneRules || []).length} ข้อ</div>\n                        </div>\n                    </label>\n                    <label class="flex items-center gap-3 cursor-pointer p-3 rounded-xl border-2 border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-900/20 hover:border-blue-500 transition has-[:checked]:bg-blue-200 dark:has-[:checked]:bg-blue-900/50 has-[:checked]:border-blue-500">\n                        <input type="radio" name="exportMode" value="sop" class="w-4 h-4 accent-blue-500">\n                        <div class="flex-1">\n                            <div class="font-bold text-sm">เฉพาะขั้นตอน (SOP)</div>\n                            <div class="text-xs text-gray-500">${globalSOPData.length} กฎ</div>\n                        </div>\n                    </label>\n                </div>\n            </div>\n        `,
    showCancelButton: true,
    confirmButtonText: '<span class="material-icons text-sm align-middle mr-1">file_download</span> สร้าง PDF',
    cancelButtonText: 'ยกเลิก',
    confirmButtonColor: '#3b82f6',
    cancelButtonColor: '#64748b',
    focusConfirm: false,
    customClass: {
      popup: 'dark:bg-slate-800 dark:text-white rounded-[2rem] border border-slate-200 dark:border-slate-700 shadow-2xl'
    },
    preConfirm: () => {
      const m = document.querySelector('input[name="exportMode"]:checked');
      return m ? m.value : 'all';
    }
  });
  if (!result.isConfirmed) return;
  sop_doExportPDF(result.value);
};

window.sop_doExportPDF = function(mode) {
  const dateStr = (new Date).toLocaleDateString('th-TH', {
    day: '2-digit',
    month: 'long',
    year: 'numeric'
  });
  const companyName = 'คู่มือการทำงาน (OD)';
  let body = '';
  body += `\n        <div class="page cover">\n            <div class="cover-inner">\n                <h1>${companyName}</h1>\n                <h2>${mode === 'rules' ? 'กติกาขั้นตอน' : mode === 'sop' ? 'ขั้นตอนต่างๆ (SOP)' : 'ฉบับเต็ม'}</h2>\n                <div class="meta">สร้าง: ${dateStr}</div>\n                <div class="meta">โดย: ${window.escapeHtml(currentUser && (currentUser.username || currentUser.name) || 'admin')}</div>\n            </div>\n        </div>\n    `;
  if (mode === 'all' || mode === 'rules') {
    body += `<div class="section-header"><h2>📜 กติกาขั้นตอน</h2></div>`;
    const groupedR = {};
    (globalStandaloneRules || []).forEach((r => {
      const c = r.category || '__uncat__';
      if (!groupedR[c]) groupedR[c] = [];
      groupedR[c].push(r);
    }));
    const orderR = [];
    globalSOPCategories.forEach((c => {
      if (groupedR[c.id]) orderR.push(c.id);
    }));
    Object.keys(groupedR).forEach((k => {
      if (!orderR.includes(k)) orderR.push(k);
    }));
    if (orderR.length === 0) {
      body += `<div class="empty">ยังไม่มีกติกา</div>`;
    }
    orderR.forEach((catKey => {
      const catObj = globalSOPCategories.find((c => c.id === catKey));
      const catName = catKey === '__uncat__' ? '(ไม่ระบุหมวด)' : catObj ? catObj.name : catKey;
      const catColor = catObj?.color || '#64748b';
      body += `<div class="cat-block"><div class="cat-title" style="background:${catColor};">${catName} (${groupedR[catKey].length} ข้อ)</div>`;
      groupedR[catKey].forEach(((r, i) => {
        const t = r.type || 'do';
        let typeLabel = 'ทำได้', typeColor = '#10b981';
        if (t === 'dont') {
          typeLabel = 'ห้ามทำ';
          typeColor = '#ef4444';
        } else if (t === 'must') {
          typeLabel = 'ต้องทำ';
          typeColor = '#f97316';
        } else if (t === 'info') {
          typeLabel = 'หมายเหตุ';
          typeColor = '#3b82f6';
        }
        const usedColor = r.color || typeColor;
        const safeTitle = (r.title || '').replace(/</g, '&lt;');
        const safeText = (r.text || '').replace(/</g, '&lt;').replace(/\n/g, '<br>');
        const subgroupBadge = r.subgroup ? `<span class="subgroup">📁 ${r.subgroup.replace(/</g, '&lt;')}</span>` : '';
        let imgsHtml = '';
        if (Array.isArray(r.images) && r.images.length > 0) {
          imgsHtml = '<div class="imgs">' + r.images.map((im => `<img src="${im.url}" />`)).join('') + '</div>';
        }
        body += `\n                    <div class="rule-item" style="border-left-color:${usedColor};">\n                        <div class="rule-head">\n                            <span class="type-badge" style="background:${usedColor};">${typeLabel}</span>\n                            ${subgroupBadge}\n                            <strong>${i + 1}. ${safeTitle}</strong>\n                        </div>\n                        ${safeText ? `<div class="rule-text">${safeText}</div>` : ''}\n                        ${imgsHtml}\n                    </div>\n                `;
      }));
      body += `</div>`;
    }));
  }
  if (mode === 'all' || mode === 'sop') {
    body += `<div class="section-header"><h2>📚 ขั้นตอนต่างๆ (SOP)</h2></div>`;
    const groupedS = {};
    (globalSOPData || []).forEach((s => {
      const c = s.category || '__uncat__';
      if (!groupedS[c]) groupedS[c] = [];
      groupedS[c].push(s);
    }));
    const orderS = [];
    globalSOPCategories.forEach((c => {
      if (groupedS[c.id]) orderS.push(c.id);
    }));
    Object.keys(groupedS).forEach((k => {
      if (!orderS.includes(k)) orderS.push(k);
    }));
    if (orderS.length === 0) {
      body += `<div class="empty">ยังไม่มี SOP</div>`;
    }
    orderS.forEach((catKey => {
      const catObj = globalSOPCategories.find((c => c.id === catKey));
      const catName = catKey === '__uncat__' ? '(ไม่ระบุหมวด)' : catObj ? catObj.name : catKey;
      const catColor = catObj?.color || '#64748b';
      body += `<div class="cat-block"><div class="cat-title" style="background:${catColor};">${catName} (${groupedS[catKey].length} กฎ)</div>`;
      groupedS[catKey].forEach((item => {
        const safeTitle = (item.title || '').replace(/</g, '&lt;');
        const safeContent = (item.content || '').replace(/</g, '&lt;').replace(/\n/g, '<br>');
        const safeExamples = (item.examples || '').replace(/</g, '&lt;').replace(/\n/g, '<br>');
        let attHtml = '';
        if (Array.isArray(item.attachments) && item.attachments.length > 0) {
          const imgs = item.attachments.filter((a => !(a.url || '').toLowerCase().includes('.pdf') && a.type !== 'pdf'));
          if (imgs.length > 0) attHtml = '<div class="imgs">' + imgs.map((a => `<img src="${a.url}" />`)).join('') + '</div>';
        }
        body += `\n                    <div class="sop-item">\n                        <h3>${safeTitle}</h3>\n                        ${safeContent ? `<div class="block-label">📋 รายละเอียด/ขั้นตอน</div><div class="block-body">${safeContent}</div>` : ''}\n                        ${safeExamples ? `<div class="block-label">💡 ตัวอย่าง</div><div class="block-body">${safeExamples}</div>` : ''}\n                        ${attHtml}\n                    </div>\n                `;
      }));
      body += `</div>`;
    }));
  }
  const fullHtml = `\n<!DOCTYPE html>\n<html lang="th">\n<head>\n<meta charset="utf-8">\n<title>${companyName} — ${dateStr}</title>\n<style>\n@page { size: A4; margin: 1.5cm; }\nbody { font-family: 'Sarabun','Tahoma',sans-serif; color:#0f172a; line-height:1.55; font-size:13px; margin:0; padding:0; }\n.page { page-break-after: always; }\n.cover { display:flex; align-items:center; justify-content:center; height:90vh; }\n.cover-inner { text-align:center; padding:40px; border:4px double #e11d48; border-radius:20px; background: linear-gradient(135deg,#fff1f2,#fef3c7); }\n.cover h1 { font-size:38px; color:#e11d48; margin:0 0 12px; }\n.cover h2 { font-size:22px; color:#475569; font-weight:normal; margin:0 0 24px; }\n.cover .meta { font-size:14px; color:#64748b; margin-top:8px; }\n.section-header { background: linear-gradient(135deg,#e11d48,#f97316); color:#fff; padding:16px 24px; border-radius:14px; margin:24px 0 16px; }\n.section-header h2 { margin:0; font-size:20px; }\n.cat-block { margin-bottom:18px; page-break-inside: avoid; }\n.cat-title { color:#fff; padding:10px 16px; border-radius:10px 10px 0 0; font-weight:bold; font-size:15px; }\n.rule-item { padding:12px 14px; border-left:6px solid; border:1px solid #e5e7eb; border-left-width:6px; margin-bottom:6px; background:#fafafa; border-radius:0 8px 8px 0; page-break-inside: avoid; }\n.rule-head { margin-bottom:6px; }\n.type-badge { display:inline-block; color:#fff; padding:2px 8px; border-radius:4px; font-size:10px; font-weight:bold; margin-right:8px; }\n.subgroup { display:inline-block; background:#fef3c7; color:#92400e; padding:2px 8px; border-radius:4px; font-size:10px; margin-right:8px; }\n.rule-text { color:#334155; font-size:13px; padding-left:6px; margin-top:4px; }\n.sop-item { padding:14px; border:1px solid #e5e7eb; border-radius:10px; margin-bottom:10px; background:#fff; page-break-inside: avoid; }\n.sop-item h3 { margin:0 0 10px; font-size:17px; color:#0f172a; border-bottom:2px solid #e11d48; padding-bottom:6px; }\n.block-label { font-weight:bold; color:#475569; margin:8px 0 4px; font-size:12px; text-transform:uppercase; }\n.block-body { color:#0f172a; padding:6px 10px; background:#f8fafc; border-radius:6px; }\n.imgs { display:flex; flex-wrap:wrap; gap:6px; margin-top:8px; }\n.imgs img { max-width:48%; max-height:200px; border:1px solid #e5e7eb; border-radius:6px; }\n.empty { padding:30px; text-align:center; color:#94a3b8; font-style:italic; }\n@media print {\n  body { print-color-adjust: exact; -webkit-print-color-adjust: exact; }\n}\n</style>\n</head>\n<body>\n${body}\n<script>\nwindow.addEventListener('load', () => {\n  setTimeout(() => window.print(), 600);\n});\n<\/script>\n</body>\n</html>\n    `;
  const w = window.open('', '_blank');
  if (!w) {
    Swal.fire('ไม่สามารถเปิดหน้าต่างใหม่', 'กรุณาอนุญาต popup ในเบราเซอร์', 'error');
    return;
  }
  w.document.open();
  w.document.write(fullHtml);
  w.document.close();
};

window._sopTelegramConfig = {};

window.sop_loadTelegramConfig = async function() {
  try {
    const {data: data} = await appDB.from('settings').select('value').eq('key', 'sop_telegram_config').single();
    const raw = data && data.value;
    if (raw) {
      window._sopTelegramConfig = JSON.parse(raw);
    }
  } catch (e) {
    console.warn('No telegram config yet');
  }
};

window.sop_saveTelegramConfig = async function() {
  if (!window.sopRequire(window.sopCanManage)) return;
  const _saveRes148 = await appDB.from('settings').upsert([ {
    key: 'sop_telegram_config',
    value: JSON.stringify(window._sopTelegramConfig)
  } ]);
  if (_saveRes148 && _saveRes148.error) throw new Error('บันทึกไม่สำเร็จ: ' + (_saveRes148.error.message || _saveRes148.error));
};

window.sop_telegramSettings = async function() {
  if (!window.sopRequire(window.sopCanManage)) return;
  await sop_loadTelegramConfig();
  const cfg = window._sopTelegramConfig;
  const formHtml = `\n        <div class="text-left space-y-3">\n            <div>\n                <label class="flex items-center gap-2 cursor-pointer p-3 rounded-xl border-2 border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/20 hover:border-amber-500 transition has-[:checked]:bg-amber-100 dark:has-[:checked]:bg-amber-900/40">\n                    <input type="checkbox" id="tgAiEnabled" ${cfg.ai_enabled !== false ? 'checked' : ''} class="w-4 h-4 accent-amber-500">\n                    <span class="material-icons text-amber-500 text-[18px]">smart_toy</span>\n                    <span class="text-sm font-bold text-slate-800 dark:text-white">เปิดบอท AI ตอบกติกา — พนักงานถามด้วย /ask ในกลุ่ม (อิงกติกาหน้านี้)</span>\n                </label>\n            </div>\n\n            <div class="p-3 rounded-xl border-2 border-rose-300 dark:border-rose-700 bg-rose-50 dark:bg-rose-900/20 space-y-2">\n                <div class="flex items-center gap-2">\n                    <span class="material-icons text-rose-500 text-[18px]">auto_delete</span>\n                    <div class="text-sm font-bold text-slate-800 dark:text-white">⏲️ ลบข้อความตอบของบอทอัตโนมัติ</div>\n                </div>\n\n                <div class="flex items-center gap-2 pl-1">\n                    <span class="material-icons text-slate-400 text-[15px]">groups</span>\n                    <div class="flex-1">\n                        <div class="text-xs font-bold text-slate-700 dark:text-gray-200">ข้อความสาธารณะ (/1, /ถาม, ควิซ)</div>\n                        <div class="text-[9px] text-slate-500 dark:text-gray-400">0:0 = ไม่ลบ · เกิน 2 นาที ต้องมี Cron กวาด</div>\n                    </div>\n                    <input type="number" id="tgAutoDelHr" min="0" step="1" value="${Math.floor((cfg.auto_delete_minutes || 0) / 60)}" class="w-14 p-1.5 border border-gray-300 dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white text-center font-bold text-sm outline-none focus:ring-2 focus:ring-rose-400">\n                    <span class="text-[10px] font-bold text-slate-500 dark:text-gray-400">ชม.</span>\n                    <input type="number" id="tgAutoDelMin" min="0" max="59" step="1" value="${Math.round((cfg.auto_delete_minutes || 0) % 60)}" class="w-14 p-1.5 border border-gray-300 dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white text-center font-bold text-sm outline-none focus:ring-2 focus:ring-rose-400">\n                    <span class="text-[10px] font-bold text-slate-500 dark:text-gray-400">นาที</span>\n                </div>\n\n                <div class="flex items-center gap-2 pl-1 pt-2 border-t border-rose-200 dark:border-rose-800">\n                    <span class="material-icons text-slate-400 text-[15px]">visibility_off</span>\n                    <div class="flex-1">\n                        <div class="text-xs font-bold text-slate-700 dark:text-gray-200">ข้อความส่วนตัว (/ถามเงียบ)</div>\n                        <div class="text-[9px] text-slate-500 dark:text-gray-400">0 = ใช้เวลาเดียวกับด้านบน · สูงสุด 14 นาที (ข้อจำกัด Discord)</div>\n                    </div>\n                    <input type="number" id="tgAutoDelPrivate" min="0" max="14" step="1" value="${cfg.auto_delete_private_minutes || 0}" class="w-14 p-1.5 border border-gray-300 dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white text-center font-bold text-sm outline-none focus:ring-2 focus:ring-rose-400">\n                    <span class="text-[10px] font-bold text-slate-500 dark:text-gray-400">นาที</span>\n                </div>\n            </div>\n\n\n        </div>\n    `;
  const result = await Swal.fire({
    title: '<div class="text-xl font-black text-slate-800 dark:text-white flex items-center justify-center gap-2"><span class="material-icons text-cyan-500">smart_toy</span> ตั้งค่าบอทตอบกติกา (Discord)</div>',
    html: formHtml,
    width: '700px',
    showCancelButton: true,
    confirmButtonText: '<span class="material-icons text-sm align-middle mr-1">save</span> บันทึก',
    cancelButtonText: 'ยกเลิก',
    confirmButtonColor: '#06b6d4',
    cancelButtonColor: '#64748b',
    focusConfirm: false,
    customClass: {
      popup: 'dark:bg-slate-800 dark:text-white rounded-[2rem] border border-slate-200 dark:border-slate-700 shadow-2xl'
    },
    preConfirm: () => {
      const ai_enabled = document.getElementById('tgAiEnabled') ? document.getElementById('tgAiEnabled').checked : true;
      const _adHr = parseFloat(document.getElementById('tgAutoDelHr')?.value) || 0;
      const _adMin = parseFloat(document.getElementById('tgAutoDelMin')?.value) || 0;
      const auto_delete_minutes = _adHr * 60 + _adMin;
      const auto_delete_private_minutes = Math.min(parseFloat(document.getElementById('tgAutoDelPrivate')?.value) || 0, 14);
      return {
        ai_enabled: ai_enabled,
        auto_delete_minutes: auto_delete_minutes,
        auto_delete_private_minutes: auto_delete_private_minutes
      };
    }
  });
  if (!result.isConfirmed || !result.value) return;
  Swal.fire({
    title: 'กำลังบันทึก...',
    didOpen: () => Swal.showLoading()
  });
  try {
    window._sopTelegramConfig = result.value;
    try {
      await sop_saveTelegramConfig();
    } catch (e) {
      return Swal.fire('บันทึกไม่สำเร็จ', String(e.message || e), 'error');
    }
    Swal.fire({
      icon: 'success',
      title: 'บันทึกสำเร็จ!',
      timer: 1100,
      showConfirmButton: false
    });
  } catch (e) {
    Swal.fire('Error', e.message || 'บันทึกไม่สำเร็จ', 'error');
  }
};

let globalSopGroups = [];

async function sop_loadGroups() {
  try {
    const {data: data} = await appDB.from('settings').select('value').eq('key', 'sop_groups').maybeSingle();
    globalSopGroups = data?.value ? JSON.parse(data.value) : [];
  } catch (e) {
    globalSopGroups = [];
  }
  sop_updateGroupDropdown();
}

async function sop_saveGroups(mutate) {
  globalSopGroups = await window.sop_patchArr('sop_groups', mutate || (() => false));
  sop_updateGroupDropdown();
}

window.sop_updateGroupDropdown = function() {
  const sel = document.getElementById('sopRulesGroupFilter');
  if (!sel) return;
  const cur = sel.value;
  sel.innerHTML = '<option value="ALL">📁 ทุกกลุ่ม</option>' + globalSopGroups.map((g => `<option value="${sop_esc(g)}">${sop_esc(g)}</option>`)).join('');
  // (8) กลุ่มที่เลือกอยู่ถูกลบ → กลับไป "ทุกกลุ่ม" (เดิมค่าว่าง = เหลือแต่กติกาที่ไม่มีกลุ่ม)
  sel.value = globalSopGroups.includes(cur) ? cur : 'ALL';
};

window.sop_manageGroups = async function() {
  if (!window.sopRequire(window.sopCanManage)) return;
  await sop_loadGroups();
  const listHtml = globalSopGroups.length > 0 ? globalSopGroups.map(((g, i) => `\n            <div class="flex items-center justify-between bg-slate-50 dark:bg-slate-800 rounded-xl px-3 py-2 border border-gray-200 dark:border-slate-700">\n                <span class="flex items-center gap-2 font-bold text-slate-700 dark:text-slate-200">\n                    <span class="material-icons text-indigo-500 text-[18px]">folder</span>${sop_esc(g)}\n                </span>\n                <button onclick="sop_deleteGroup(${i})" class="text-red-400 hover:text-red-600 p-1 rounded transition" title="ลบกลุ่ม">\n                    <span class="material-icons text-[16px]">delete</span>\n                </button>\n            </div>`)).join('') : '<div class="text-center text-gray-400 py-4 text-sm">ยังไม่มีกลุ่ม</div>';
  const {value: newName} = await Swal.fire({
    title: '<div class="flex items-center gap-2"><span class="material-icons text-indigo-500">folder</span> จัดการกลุ่ม</div>',
    html: `\n            <div class="text-left space-y-3">\n                <div class="space-y-2 max-h-48 overflow-y-auto">${listHtml}</div>\n                <hr class="border-gray-200 dark:border-slate-700">\n                <div class="font-bold text-sm text-slate-700 dark:text-slate-200">➕ สร้างกลุ่มใหม่</div>\n                <input id="sopNewGroupName" type="text" placeholder="ชื่อกลุ่ม เช่น K36, Jun88..." \n                    class="w-full px-3 py-2 border border-gray-300 dark:border-slate-600 rounded-xl bg-white dark:bg-slate-900 text-slate-800 dark:text-white text-sm outline-none focus:border-indigo-500">\n            </div>`,
    showCancelButton: true,
    confirmButtonText: 'สร้างกลุ่ม',
    cancelButtonText: 'ปิด',
    confirmButtonColor: '#6366f1',
    preConfirm: () => document.getElementById('sopNewGroupName')?.value?.trim() || null
  });
  if (newName) {
    if (globalSopGroups.includes(newName)) {
      return Swal.fire('มีกลุ่มนี้แล้ว', '', 'warning');
    }
    try {
      await sop_saveGroups((arr => { if (arr.includes(newName)) return false; arr.push(newName); }));
    } catch (e) {
      return Swal.fire('บันทึกไม่สำเร็จ', String(e.message || e), 'error');
    }
    Swal.fire({
      icon: 'success',
      title: `สร้างกลุ่ม "${newName}" แล้ว!`,
      timer: 1200,
      showConfirmButton: false
    });
    sop_renderAllRulesPage();
  }
};

// (2) ลบครั้งเดียว (เดิมปุ่มผูก 2 ตัวจัดการ ลบ 2 กลุ่ม) · ลบแล้วเอาชื่อกลุ่มออกจากกติกาและหมวดด้วย
window.sop_deleteGroup = async function(idx) {
  if (!window.sopRequire(window.sopCanManage)) return;
  const name = globalSopGroups[idx];
  if (name == null) return;
  try {
    await sop_saveGroups((arr => { const i = arr.indexOf(name); if (i === -1) return false; arr.splice(i, 1); }));
    if ((globalStandaloneRules || []).some((r => r.group === name))) await window.sop_patchRules((arr => { let ch = false; arr.forEach((r => { if (r.group === name) { r.group = ''; ch = true; } })); if (!ch) return false; }));
    if (globalSOPCategories.some((c => c.group === name))) await window.sop_patchCats((arr => { let ch = false; arr.forEach((c => { if (c.group === name) { c.group = ''; ch = true; } })); if (!ch) return false; }));
  } catch (e) {
    return Swal.fire('บันทึกไม่สำเร็จ', String(e.message || e), 'error');
  }
  sop_renderAllRulesPage();
  Swal.close();
  sop_manageGroups();
};

window.sop_moveToGroup = async function(idx) {
  if (!window.sopRequire(window.sopCanManage)) return;
  await sop_loadGroups();
  const r = globalStandaloneRules[idx];
  if (!r) return;
  if (globalSopGroups.length === 0) {
    return Swal.fire('ยังไม่มีกลุ่ม', 'กรุณาสร้างกลุ่มก่อน โดยกดปุ่ม "จัดการกลุ่ม"', 'info');
  }
  const options = {
    '': '— ไม่อยู่กลุ่มไหน —'
  };
  globalSopGroups.forEach((g => {
    options[g] = `📁 ${g}`;
  }));
  const {value: selectedGroup} = await Swal.fire({
    title: `<div class="flex items-center gap-2 text-base"><span class="material-icons text-indigo-500">drive_file_move</span> โยก "${window.escapeHtml(r.title || r.text || '(ไม่มีหัวข้อ)')}"</div>`,
    input: 'select',
    inputOptions: options,
    inputValue: r.group || '',
    showCancelButton: true,
    confirmButtonText: 'ย้ายเข้ากลุ่ม',
    cancelButtonText: 'ยกเลิก',
    confirmButtonColor: '#6366f1'
  });
  if (selectedGroup !== undefined) {
    const key = window.sop_ruleKeyOf(r);
    try {
      await window.sop_patchRules((arr => { const it = arr.find((x => window.sop_ruleKeyOf(x) === key)); if (!it) throw new Error('กติกานี้ถูกลบไปแล้ว'); it.group = selectedGroup || ''; }));
    } catch (e) {
      return Swal.fire('บันทึกไม่สำเร็จ', e.message || String(e), 'error');
    }
    sop_renderAllRulesPage();
    Swal.fire({
      icon: 'success',
      title: selectedGroup ? `ย้ายเข้ากลุ่ม "${selectedGroup}" แล้ว!` : 'นำออกจากกลุ่มแล้ว',
      timer: 1200,
      showConfirmButton: false
    });
  }
};

window.sop_moveCategoryToGroup = async function(catId) {
  if (!window.sopRequire(window.sopCanManage)) return;
  await sop_loadGroups();
  const cat = globalSOPCategories.find((c => c.id === catId));
  if (!cat) return;
  if (globalSopGroups.length === 0) {
    return Swal.fire('ยังไม่มีกลุ่ม', 'กรุณาสร้างกลุ่มก่อน โดยกดปุ่ม "จัดการกลุ่ม"', 'info');
  }
  const options = {
    '': '— ไม่อยู่กลุ่มไหน —'
  };
  globalSopGroups.forEach((g => {
    options[g] = `📁 ${g}`;
  }));
  const {value: selectedGroup} = await Swal.fire({
    title: `<div class="flex items-center gap-2 text-base"><span class="material-icons text-indigo-500">drive_file_move</span> โยกหมวด "${window.escapeHtml(cat.name)}"</div>`,
    input: 'select',
    inputOptions: options,
    inputValue: cat.group || '',
    showCancelButton: true,
    confirmButtonText: 'ย้ายเข้ากลุ่ม',
    cancelButtonText: 'ยกเลิก',
    confirmButtonColor: '#6366f1'
  });
  if (selectedGroup !== undefined) {
    try {
      await window.sop_patchCats((arr => { const c = arr.find((x => x.id === catId)); if (!c) throw new Error('หมวดนี้ถูกลบไปแล้ว'); c.group = selectedGroup || ''; }));
    } catch (e) {
      Swal.fire('บันทึกไม่สำเร็จ', String(e.message || e), 'error');
      return;
    }
    sop_renderAllRulesPage();
    Swal.fire({
      icon: 'success',
      title: selectedGroup ? `ย้ายหมวด "${window.escapeHtml(cat.name)}" เข้ากลุ่ม "${window.escapeHtml(selectedGroup)}" แล้ว!` : `นำหมวด "${window.escapeHtml(cat.name)}" ออกจากกลุ่มแล้ว`,
      timer: 1500,
      showConfirmButton: false
    });
  }
};
