window.showSheetAdmin = function(personal) {
  if (!personal && !window.sheetIsMgr()) personal = true;
  window._sheetPersonalMode = !!personal;
  const title = document.getElementById('sheetAdminTitle');
  if (title) title.innerHTML = personal ? `<span class="material-icons">person</span> ชีตของฉัน (ส่วนตัว — เห็นเฉพาะคุณ)` : `<span class="material-icons">settings_applications</span> จัดการรายการ / ลิงก์`;
  const groupWrap = document.getElementById('sheetGroupFieldWrap');
  if (groupWrap) groupWrap.classList.toggle('hidden', !!personal);
  const hint = document.getElementById('sheetPersonalHint');
  if (hint) hint.classList.toggle('hidden', !personal);
  window.cancelEdit();
  document.getElementById('sheetAdminModal').classList.remove('hidden');
  document.getElementById('sheetAdminModal').classList.add('flex');
  renderAdminSheetList();
};

window.closeSheetAdmin = function() {
  document.getElementById('sheetAdminModal').classList.add('hidden');
  document.getElementById('sheetAdminModal').classList.remove('flex');
};

window.renderAdminSheetList = function() {
  const list = document.getElementById('adminSheetList');
  if (!list) return;
  const colorMap = {
    blue: '#3b82f6',
    green: '#10b981',
    red: '#ef4444',
    yellow: '#f59e0b',
    purple: '#8b5cf6',
    gray: '#64748b'
  };
  const me = window.sheetMe();
  const visible = window.GLOBAL_SHEETS.filter((s => window._sheetPersonalMode ? s.owner === me : !s.owner));
  if (visible.length === 0) {
    list.innerHTML = `<div class="col-span-full text-center text-slate-500 py-8 text-sm">${window._sheetPersonalMode ? 'คุณยังไม่มีชีตส่วนตัว — กรอกฟอร์มด้านบนเพื่อสร้างอันแรกได้เลย' : 'ยังไม่มีรายการ'}</div>`;
    return;
  }
  list.innerHTML = visible.map((s => {
    let bg = s.color;
    if (bg && !bg.startsWith('#')) bg = colorMap[bg] || '#8b5cf6';
    if (!bg) bg = '#8b5cf6';
    return window.renderTemplate('tpl-sheet-admin-item', {
      id: s.id,
      bg: bg,
      groupName: window.shEsc(s.group_name || s.category || 'ทั่วไป'),
      title: window.shEsc(s.name || s.title)
    });
  })).join('');
};

window.startEdit = function(id) {
  const sheet = window.GLOBAL_SHEETS.find((s => String(s.id) === String(id)));
  if (!sheet) return;
  if (!window.sheetCanTouch(sheet)) return Swal.fire('ไม่มีสิทธิ์', 'คุณแก้ไขได้เฉพาะชีตของตัวเองครับ', 'error');
  document.getElementById('editSheetId').value = sheet.id;
  document.getElementById('newSheetName').value = sheet.name || sheet.title;
  if ((sheet.sheet_id || '') === 'NOTE') {
    window.setSheetType('note');
    const fill = note => {
      note = window.noteToV3(note);
      window._pendingRich = note;
      document.getElementById('newSheetNote').value = window.noteToText(note);
      document.getElementById('newSheetNoteHeader').checked = true;
      window.previewNote();
    };
    if (window._noteCache[sheet.id]) fill(window._noteCache[sheet.id]); else appDB.from('settings').select('value').eq('key', `sheet_note_${sheet.id}`).maybeSingle().then((({data: data}) => {
      const n = window.noteToV3(data && data.value ? JSON.parse(data.value) : {
        v: 3,
        rows: [],
        cols: []
      });
      window._noteCache[sheet.id] = n;
      fill(n);
    }));
  } else {
    window.setSheetType('link');
    document.getElementById('newSheetNote').value = '';
  }
  document.getElementById('newSheetGroup').value = sheet.group_name || sheet.category || '';
  document.getElementById('newSheetCover').value = sheet.cover_url || sheet.bg_image || '';
  if (document.getElementById('newSheetCoverFile')) document.getElementById('newSheetCoverFile').value = '';
  const coverContainer = document.getElementById('currentSheetCoverContainer');
  const coverImg = document.getElementById('currentSheetCoverImg');
  if (coverContainer && coverImg) {
    if (sheet.cover_url || sheet.bg_image) {
      coverImg.src = sheet.cover_url || sheet.bg_image;
      coverContainer.classList.remove('hidden');
    } else {
      coverContainer.classList.add('hidden');
    }
  }
  let sheetId = sheet.sheet_id || sheet.url || '';
  if (sheetId && !sheetId.startsWith('http')) {
    let fullUrl = `https://docs.google.com/spreadsheets/d/${sheetId}`;
    if (sheet.gid) fullUrl += `#gid=${sheet.gid}`;
    document.getElementById('newSheetUrl').value = fullUrl;
  } else {
    document.getElementById('newSheetUrl').value = sheetId;
  }
  const colorMap = {
    blue: '#3b82f6',
    green: '#22c55e',
    red: '#ef4444',
    yellow: '#eab308',
    purple: '#a855f7',
    gray: '#6b7280'
  };
  let hexColor = sheet.color;
  if (hexColor && !hexColor.startsWith('#')) hexColor = colorMap[hexColor] || '#3b82f6';
  document.getElementById('newSheetColor').value = hexColor;
  document.getElementById('formTitle').innerText = `✏️ กำลังแก้ไข: ${sheet.name || sheet.title}`;
  document.getElementById('formTitle').className = "text-sm font-bold text-orange-600";
  const btn = document.getElementById('btnSaveSheet');
  btn.innerHTML = `<span class="material-icons">save</span> บันทึกการแก้ไข`;
  btn.classList.replace('bg-green-600', 'bg-orange-500');
  btn.classList.replace('hover:bg-green-500', 'hover:bg-orange-600');
  document.getElementById('btnCancelEdit').classList.remove('hidden');
};

window.cancelEdit = function() {
  window._pendingRich = null;
  if (document.getElementById('newSheetType')) {
    window.setSheetType('link');
    document.getElementById('newSheetNote').value = '';
    const pv = document.getElementById('notePreview');
    if (pv) pv.innerText = '';
  }
  [ 'editSheetId', 'newSheetName', 'newSheetGroup', 'newSheetUrl', 'newSheetCover' ].forEach((id => document.getElementById(id).value = ''));
  if (document.getElementById('newSheetCoverFile')) document.getElementById('newSheetCoverFile').value = '';
  if (document.getElementById('currentSheetCoverContainer')) document.getElementById('currentSheetCoverContainer').classList.add('hidden');
  document.getElementById('newSheetColor').value = '#3b82f6';
  document.getElementById('formTitle').innerHTML = `<span class="material-icons text-[18px]">add_circle</span> เพิ่มรายการใหม่`;
  document.getElementById('formTitle').className = "text-sm font-bold text-blue-600 dark:text-blue-400 flex items-center gap-1";
  const btn = document.getElementById('btnSaveSheet');
  btn.innerHTML = `<span class="material-icons">save</span> บันทึกข้อมูล`;
  btn.classList.replace('bg-orange-500', 'bg-green-600');
  btn.classList.replace('hover:bg-orange-600', 'hover:bg-green-500');
  document.getElementById('btnCancelEdit').classList.add('hidden');
};

window.saveSheetData = async function() {
  const id = document.getElementById('editSheetId').value;
  const name = document.getElementById('newSheetName').value.trim();
  const group = window._sheetPersonalMode ? window.MY_SHEET_GROUP : document.getElementById('newSheetGroup').value.trim() || 'ทั่วไป';
  if (id) {
    const editing = window.GLOBAL_SHEETS.find((s => String(s.id) === String(id)));
    if (editing && !window.sheetCanTouch(editing)) return Swal.fire('ไม่มีสิทธิ์', 'คุณแก้ไขได้เฉพาะชีตของตัวเองครับ', 'error');
  } else {
    if (!window._sheetPersonalMode && !window.sheetIsMgr()) return Swal.fire('ไม่มีสิทธิ์', 'สร้างชีตส่วนกลางได้เฉพาะผู้จัดการขึ้นไป — ใช้ปุ่ม "+ ชีตของฉัน" เพื่อสร้างชีตส่วนตัวครับ', 'error');
  }
  const url = document.getElementById('newSheetUrl').value.trim();
  const color = document.getElementById('newSheetColor').value;
  const coverFileInput = document.getElementById('newSheetCoverFile');
  let finalCoverUrl = document.getElementById('newSheetCover').value.trim();
  const sheetType = (document.getElementById('newSheetType') || {}).value || 'link';
  let noteData = null;
  if (sheetType === 'note') {
    noteData = window._pendingRich || window.parseNoteText(document.getElementById('newSheetNote').value, document.getElementById('newSheetNoteHeader').checked);
    if (!name) return Swal.fire('ข้อมูลไม่ครบ', 'กรุณาใส่ชื่อเรียก', 'warning');
    noteData = window.noteToV3(noteData);
    if (!noteData.rows || noteData.rows.length === 0) return Swal.fire('ข้อมูลไม่ครบ', 'กรุณาวางเนื้อหาตารางอย่างน้อย 1 แถว', 'warning');
  } else if (!name || !url) return Swal.fire('ข้อมูลไม่ครบ', 'กรุณาใส่ชื่อและลิงก์', 'warning');
  Swal.fire({
    title: 'กำลังบันทึก...',
    allowOutsideClick: false,
    didOpen: () => Swal.showLoading()
  });
  try {
    let oldCoverPath = null;
    const _prevCover = id ? ((window.GLOBAL_SHEETS.find((s => String(s.id) === String(id))) || {}).cover_url || '') : '';
    const _prevPath = _prevCover.includes('supabase.co') && _prevCover.includes('files/covers/') ? 'files/covers/' + _prevCover.split('files/covers/')[1].split('?')[0] : null;
    if (coverFileInput && coverFileInput.files && coverFileInput.files.length > 0) {
      Swal.update({
        text: `กำลังอัปโหลดรูปภาพหน้าปก...`
      });
      oldCoverPath = _prevPath;
      const coverFile = coverFileInput.files[0];
      const coverName = `sheet_cover_${Date.now()}_${Math.floor(Math.random() * 1e3)}.${coverFile.name.split('.').pop()}`;
      const {error: coverError} = await appDB.storage.from('staff_images').upload(`files/covers/${coverName}`, await window.compressImageFile(coverFile, {
        maxDim: 1400,
        quality: .8
      }), {
        cacheControl: '3600',
        upsert: false
      });
      if (coverError) throw new Error('อัปโหลดรูปปกไม่สำเร็จ: ' + coverError.message);
      const {data: coverUrlData} = appDB.storage.from('staff_images').getPublicUrl(`files/covers/${coverName}`);
      finalCoverUrl = coverUrlData.publicUrl;
    }
    let sheetId = url;
    let gid = null;
    if (sheetType === 'note') {
      sheetId = 'NOTE';
    } else {
      const idMatch = url.match(/\/d\/([a-zA-Z0-9-_]+)/);
      if (idMatch) {
        sheetId = idMatch[1];
        const gidMatch = url.match(/[?&#]gid=([0-9]+)/);
        if (gidMatch) gid = gidMatch[1];
      }
    }
    const payload = {
      name: name,
      group_name: group,
      sheet_id: sheetId,
      gid: gid,
      color: color,
      cover_url: finalCoverUrl
    };
    if (!id) payload.owner = window._sheetPersonalMode ? window.sheetMe() : null;
    let savedId = id;
    if (id) {
      const {error: error} = await appDB.from('external_sheets').update(payload).eq('id', id);
      if (error) throw error;
    } else {
      const {data: ins, error: error} = await appDB.from('external_sheets').insert([ payload ]).select('id').single();
      if (error) throw error;
      savedId = ins.id;
    }
    if (sheetType === 'note' && savedId) {
      window.clearSettingCache();
      const {error: nErr} = await appDB.from('settings').upsert([ {
        key: `sheet_note_${savedId}`,
        value: JSON.stringify(noteData)
      } ]);
      if (nErr) throw nErr;
      window._noteCache[savedId] = noteData;
    }
    // รูปปกเดิมที่อัปโหลดไว้ ถ้าถูกแทนด้วยรูปใหม่ / ลิงก์ใหม่ / ถูกล้างออก → ลบออกจาก storage ไม่ให้ค้าง
    if (!oldCoverPath && _prevPath && finalCoverUrl !== _prevCover) oldCoverPath = _prevPath;
    if (oldCoverPath) {
      try {
        await appDB.storage.from('staff_images').remove([ oldCoverPath ]);
      } catch (e) {}
    }
    Swal.fire({
      icon: 'success',
      title: id ? 'แก้ไขข้อมูลสำเร็จ' : 'เพิ่มรายการสำเร็จ',
      showConfirmButton: false,
      timer: 1e3
    });
    window.cancelEdit();
    await fetchSheets(true);
  } catch (err) {
    Swal.fire('Error', err.message, 'error');
  }
};

window.deleteSheet = async function(id) {
  const target = window.GLOBAL_SHEETS.find((s => String(s.id) === String(id)));
  if (target && !window.sheetCanTouch(target)) return Swal.fire('ไม่มีสิทธิ์', 'คุณลบได้เฉพาะชีตของตัวเองครับ', 'error');
  const result = await Swal.fire({
    title: 'ยืนยันการลบ?',
    text: "ลบแล้วกู้คืนไม่ได้นะ",
    icon: 'warning',
    showCancelButton: true,
    confirmButtonText: 'ลบเลย',
    cancelButtonText: 'ยกเลิก'
  });
  if (!result.isConfirmed) return;
  Swal.fire({
    title: 'กำลังลบ...',
    didOpen: () => Swal.showLoading()
  });
  try {
    const {data: delRows, error: error} = await appDB.from('external_sheets').delete().eq('id', id).select();
    if (error) throw error;
    if (!delRows || delRows.length === 0) {
      throw new Error('ฐานข้อมูลไม่ยอมลบ (ลบได้ 0 แถว) — ตาราง external_sheets น่าจะยังไม่มี RLS policy สำหรับ DELETE ให้ไปเพิ่มใน Supabase');
    }
    try {
      await appDB.from('settings').delete().eq('key', `sheet_note_${id}`);
      delete window._noteCache[id];
    } catch (e) {}
    try {
      const cu = target && target.cover_url || '';
      if (cu.includes('supabase.co') && cu.includes('files/covers/')) await appDB.storage.from('staff_images').remove([ 'files/covers/' + cu.split('files/covers/')[1].split('?')[0] ]);
    } catch (e) {}
    Swal.fire({
      icon: 'success',
      title: 'ลบเรียบร้อย',
      showConfirmButton: false,
      timer: 1e3
    });
    await fetchSheets(true);
  } catch (e) {
    Swal.fire('Error', e.message, 'error');
  }
};

let sheetSearchTimeout = null;

window.onSheetSearch = function() {
  clearTimeout(sheetSearchTimeout);
  sheetSearchTimeout = setTimeout((() => {
    renderSheetMenu();
  }), 300);
};

window._splitPrefs = (() => {
  try {
    return {
      side: 'right',
      pct: 50,
      ...JSON.parse(localStorage.getItem('gallery_split') || '{}')
    };
  } catch (e) {
    return {
      side: 'right',
      pct: 50
    };
  }
})();

window._saveSplitPrefs = function() {
  window.safeSetItem('gallery_split', JSON.stringify(window._splitPrefs));
};

window.applySplitLayout = function() {
  const drawer = document.getElementById('galleryDrawer');
  const sheetApp = document.getElementById('sheetApp');
  if (!drawer) return;
  const p = window._splitPrefs;
  const pct = Math.min(75, Math.max(25, p.pct || 50));
  const drawerPx = Math.round(window.innerWidth * pct / 100);
  drawer.style.width = drawerPx + 'px';
  const gold = '2px solid rgba(232,193,90,.45)';
  if (p.side === 'left') {
    drawer.style.left = '0';
    drawer.style.right = 'auto';
    drawer.style.borderLeft = 'none';
    drawer.style.borderRight = gold;
    drawer.style.boxShadow = '12px 0 40px rgba(0,0,0,.6)';
  } else {
    drawer.style.right = '0';
    drawer.style.left = 'auto';
    drawer.style.borderRight = 'none';
    drawer.style.borderLeft = gold;
    drawer.style.boxShadow = '-12px 0 40px rgba(0,0,0,.6)';
  }
  if (sheetApp) {
    sheetApp.style.marginLeft = '0px';
    sheetApp.style.marginRight = '0px';
    const r = sheetApp.getBoundingClientRect();
    if (p.side === 'left') {
      sheetApp.style.marginLeft = Math.max(0, drawerPx - r.left + 8) + 'px';
      sheetApp.style.marginRight = '0px';
    } else {
      sheetApp.style.marginRight = Math.max(0, r.right - (window.innerWidth - drawerPx) + 8) + 'px';
      sheetApp.style.marginLeft = '0px';
    }
  }
  const h = document.getElementById('splitDragHandle');
  if (h) {
    if (p.side === 'left') {
      h.style.right = '-3px';
      h.style.left = 'auto';
    } else {
      h.style.left = '-3px';
      h.style.right = 'auto';
    }
  }
  if (window._splitSyncUI) window._splitSyncUI();
};

window._splitResizeRaf = 0;

window.addEventListener('resize', (() => {
  if (window._splitResizeRaf) return;
  window._splitResizeRaf = requestAnimationFrame((() => {
    window._splitResizeRaf = 0;
    const d = document.getElementById('galleryDrawer');
    if (d && d.isConnected && d.style.display === 'flex') window.applySplitLayout();
  }));
}));

window.swapSplitSide = function() {
  window._splitPrefs.side = window._splitPrefs.side === 'left' ? 'right' : 'left';
  window._saveSplitPrefs();
  window.applySplitLayout();
};

window._ensureSplitControls = function() {
  const drawer = document.getElementById('galleryDrawer');
  if (!drawer) return;
  if (!document.getElementById('btnSwapSplit')) {
    const header = drawer.firstElementChild;
    const closeBtn = header ? header.querySelector('button') : null;
    if (header && closeBtn) {
      const b = document.createElement('button');
      b.id = 'btnSwapSplit';
      b.title = 'สลับฝั่ง ชีต ↔ คลังรูป';
      b.style.cssText = 'background:#334155;color:#fcd34d;padding:6px 12px;border-radius:8px;font-weight:700;font-size:12px;display:flex;align-items:center;gap:4px;border:1px solid rgba(232,193,90,.35);cursor:pointer;margin-right:8px';
      b.innerHTML = '<span class="material-icons" style="font-size:15px">swap_horiz</span> สลับฝั่ง';
      b.onclick = window.swapSplitSide;
      closeBtn.parentElement.insertBefore(b, closeBtn);
      closeBtn.parentElement.style.display = 'flex';
      closeBtn.parentElement.style.alignItems = 'center';
    }
  }
  if (!document.getElementById('splitDragHandle')) {
    const h = document.createElement('div');
    h.id = 'splitDragHandle';
    h.title = 'ลากเพื่อปรับขนาดสองฝั่ง';
    h.style.cssText = 'position:absolute;top:0;bottom:0;width:8px;cursor:col-resize;z-index:5;background:transparent;transition:background .15s';
    h.onmouseenter = () => h.style.background = 'rgba(232,193,90,.5)';
    h.onmouseleave = () => h.style.background = 'transparent';
    h.onmousedown = e => {
      e.preventDefault();
      const p = window._splitPrefs;
      const pctAt = x => Math.min(75, Math.max(25, Math.round(p.side === 'left' ? x / window.innerWidth * 100 : (window.innerWidth - x) / window.innerWidth * 100)));
      const xOf = pct => p.side === 'left' ? window.innerWidth * pct / 100 : window.innerWidth * (100 - pct) / 100;
      const cover = document.createElement('div');
      cover.style.cssText = 'position:fixed;inset:0;z-index:9998;cursor:col-resize;background:rgba(2,6,23,.18)';
      const guide = document.createElement('div');
      guide.style.cssText = 'position:absolute;top:0;bottom:0;width:3px;margin-left:-1px;background:#E8C15A;box-shadow:0 0 0 1px rgba(0,0,0,.25),0 0 18px rgba(232,193,90,.7);will-change:transform;left:0';
      const tag = document.createElement('div');
      tag.style.cssText = 'position:absolute;top:50%;left:0;transform:translate(-50%,-50%);padding:6px 11px;border-radius:999px;background:#E8C15A;color:#1b1406;font:900 13px Sarabun,sans-serif;box-shadow:0 6px 18px rgba(0,0,0,.4);white-space:nowrap;will-change:transform';
      cover.appendChild(guide);
      cover.appendChild(tag);
      document.body.appendChild(cover);
      let pct = Math.min(75, Math.max(25, p.pct || 50)), raf = 0;
      const draw = () => {
        raf = 0;
        const x = Math.round(xOf(pct));
        guide.style.transform = `translateX(${x}px)`;
        tag.style.transform = `translate(calc(${x}px - 50%), -50%)`;
        tag.textContent = `คลังรูป ${pct}%`;
      };
      draw();
      const move = ev => {
        pct = pctAt(ev.clientX);
        if (!raf) raf = requestAnimationFrame(draw);
      };
      const up = () => {
        document.removeEventListener('mousemove', move);
        document.removeEventListener('mouseup', up);
        if (raf) cancelAnimationFrame(raf);
        cover.remove();
        if (pct !== p.pct) {
          p.pct = pct;
          window.applySplitLayout();
        }
        window._saveSplitPrefs();
      };
      document.addEventListener('mousemove', move);
      document.addEventListener('mouseup', up);
    };
    drawer.appendChild(h);
  }
};

window.toggleGalleryDrawer = async function(show) {
  if (!document.getElementById('sheetSplitCSS')) {
    const st = document.createElement('style');
    st.id = 'sheetSplitCSS';
    st.textContent = `\n            #sheetApp.sheet-split #sheetMenu .lg\\:flex-row{ flex-direction:column !important; }\n            #sheetApp.sheet-split #sheetMenu .lg\\:w-\\[340px\\]{ width:100% !important; position:static !important; max-width:520px; }\n            #sheetApp.sheet-split #sheetGroupsContainer .grid{ grid-template-columns:repeat(3,minmax(0,1fr)) !important; }\n            #sheetApp.sheet-split #sheetGroupsContainer{ padding-right:4px; }\n        `;
    document.head.appendChild(st);
  }
  const drawer = document.getElementById('galleryDrawer');
  const sheetApp = document.getElementById('sheetApp');
  if (!drawer) return;
  const isOpen = drawer.style.display !== 'none' && drawer.style.display !== '';
  const willShow = show === undefined ? !isOpen : !!show;
  if (!willShow) {
    drawer.style.display = 'none';
    if (sheetApp) {
      sheetApp.style.marginRight = '';
      sheetApp.style.marginLeft = '';
      sheetApp.classList.remove('sheet-split');
    }
    return;
  }
  drawer.style.display = 'flex';
  if (sheetApp) {
    sheetApp.style.transition = 'none';
    sheetApp.classList.add('sheet-split');
  }
  window._ensureSplitControls();
  window.applySplitLayout();
  if (window._splitEnhance) window._splitEnhance();
  if (!document.getElementById('galleryApp')) {
    try {
      const body = document.getElementById('galleryDrawerBody');
      const res = await fetch(`./pages/gallery/gallery.html?v=${window._APP_VERSION || Date.now()}`);
      if (!res.ok) throw new Error('โหลดหน้าคลังรูปไม่สำเร็จ');
      body.innerHTML = await res.text();
      try { if (typeof window.applyShiftOptions === 'function') window.applyShiftOptions(body); } catch (e) {}
      try { if (typeof window.applyTeamOptions === 'function') window.applyTeamOptions(body); } catch (e) {}
      try { if (typeof window.applyDeptOptions === 'function') window.applyDeptOptions(body); } catch (e) {}
      body.querySelectorAll('[onclick*="showPage"]').forEach((btn => {
        btn.setAttribute('onclick', 'toggleGalleryDrawer(false)');
        btn.innerHTML = '<span class="material-icons">close</span> ปิด';
      }));
      for (const _g of [ 'gallery/core', 'gallery/ui' ]) await window.loadScript(_g);
      if (typeof initGalleryApp === 'function') initGalleryApp();
      if (window._splitEnhance) window._splitEnhance();
    } catch (e) {
      document.getElementById('galleryDrawerBody').innerHTML = `<div style="text-align:center;color:var(--k-red-tx);padding:40px 0;font-weight:700">โหลดคลังรูปไม่สำเร็จ<br><span style="font-size:11px;color:var(--k-mute)">${e.message}</span></div>`;
    }
  }
};

window.setSplitSize = function(pct) {
  window._splitPrefs.pct = pct;
  window._saveSplitPrefs();
  window.applySplitLayout();
};

window._splitSyncUI = function() {
  const pct = Math.round(window._splitPrefs.pct || 50);
  document.querySelectorAll('#galleryDrawer .gd-size button[data-pct]').forEach((b => {
    b.classList.toggle('on', Math.abs(parseInt(b.dataset.pct) - pct) <= 2);
  }));
  const tag = document.getElementById('gdSizeNow');
  if (tag) tag.textContent = pct + '%';
};

window._splitMarkCopied = function(imageUrl) {
  const btn = Array.from(document.querySelectorAll('button[onclick*="copyImageToClipboard"]')).find((b => (b.getAttribute('onclick') || '').includes(imageUrl)));
  const card = btn ? btn.closest('.gx-card') : null;
  if (card) {
    document.querySelectorAll('.gx-card.gd-copied').forEach((c => c.classList.remove('gd-copied')));
    void card.offsetWidth;
    card.classList.add('gd-copied');
    clearTimeout(card._gdT);
    card._gdT = setTimeout((() => card.classList.remove('gd-copied')), 2600);
  }
  const bar = document.getElementById('gdClipBar');
  if (bar) {
    const nm = card ? card.querySelector('.gx-card-name') : null;
    const th = card ? card.querySelector('img') : null;
    bar.querySelector('.gdc-name').textContent = nm ? nm.textContent.trim() : imageUrl.split('/').pop();
    bar.querySelector('img').src = th ? th.src : imageUrl;
    bar.querySelector('.gdc-time').textContent = (new Date).toLocaleTimeString('th-TH', {
      hour: '2-digit',
      minute: '2-digit'
    });
    bar.classList.add('on');
  }
};

window._splitEnhance = function() {
  const d = document.getElementById('galleryDrawer');
  if (!d) return;
  window._splitSyncUI();
  const h = document.getElementById('splitDragHandle');
  if (h && !h._gdDbl) {
    h._gdDbl = true;
    h.addEventListener('dblclick', (() => window.setSplitSize(50)));
    h.title = 'ลากเพื่อปรับขนาด · ดับเบิลคลิก = แบ่งครึ่ง';
  }
  if (typeof window._galleryRipple === 'function' && !window._galleryRipple._gd) {
    const orig = window._galleryRipple;
    const wrapped = function(url) {
      try {
        orig(url);
      } catch (e) {}
      try {
        window._splitMarkCopied(url);
      } catch (e) {}
    };
    wrapped._gd = true;
    window._galleryRipple = wrapped;
  }
};
