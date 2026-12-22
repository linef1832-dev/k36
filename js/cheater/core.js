(function() {
  const $ = id => document.getElementById(id);
  const esc = v => window.escapeHtml(v == null ? '' : v);
  const canEdit = () => window.hasUserPerm('cheater_edit');
  const BUCKET = 'staff_images';
  const IMG_MARK = `/storage/v1/object/public/${BUCKET}/`;
  const FIELDS = [ 'username', 'site', 'ips', 'fps', 'reason', 'images' ];
  const KIND = { ips: { label: 'IP', hint: 'วาง IP แล้วกด Enter (วางหลายตัวพร้อมกันได้)' }, fps: { label: 'FP', hint: 'วาง FP แล้วกด Enter (วางหลายตัวพร้อมกันได้)' } };
  const IMG_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
  const MAX_ITEMS = 100, MAX_IMAGES = 12, LIST_CAP = 200;

  let _rows = [];
  let _owners = { ips: new Map, fps: new Map };
  let _sel = null;
  let _draft = null;
  let _base = '';
  let _q = '';
  let _busy = false;
  let _shown = null;
  let _bound = null;

  const toast = (icon, title) => Swal.fire({ toast: true, position: 'top-end', icon: icon, title: esc(title), showConfirmButton: false, timer: 2600 });
  const keyOf = (kind, v) => kind === 'ips' ? String(v).toLowerCase() : String(v);
  const snap = d => JSON.stringify(FIELDS.map((f => d[f])));
  const pending = () => Array.from(document.querySelectorAll('#chDetail [data-add]')).some((el => el.value.trim()));
  const dirty = () => !!_draft && (snap(_draft) !== _base || pending());
  const blank = () => ({ id: null, updated_at: null, username: '', site: '', ips: [], fps: [], reason: '', images: [] });
  const clone = r => Object.assign(blank(), r, { ips: [ ...r.ips || [] ], fps: [ ...r.fps || [] ], images: [ ...r.images || [] ] });
  const pathOf = url => { const i = String(url).indexOf(IMG_MARK); return i < 0 ? null : decodeURIComponent(String(url).slice(i + IMG_MARK.length)); };

  function isIp(v) {
    const p = v.split('.');
    if (p.length === 4 && p.every((x => /^\d{1,3}$/.test(x) && Number(x) <= 255))) return true;
    return /^[0-9a-f:.]+$/i.test(v) && (v.match(/:/g) || []).length >= 2;
  }

  async function api(fn, args) {
    const tok = window.k36Token();
    if (!tok) throw new Error('กรุณาออกจากระบบแล้วเข้าใหม่ 1 ครั้ง');
    const {data: data, error: error} = await appDB.rpc(fn, Object.assign({ p_token: tok }, args || {}));
    if (error) throw new Error(String(error.message || 'เชื่อมต่อไม่สำเร็จ').replace(/^K36_[A-Z]+\s*/, ''));
    return data;
  }

  async function dropImages(urls) {
    const paths = urls.map(pathOf).filter(Boolean);
    if (!paths.length) return;
    try { await appDB.storage.from(BUCKET).remove(paths); } catch (e) { console.warn('[cheater] remove image', e); }
  }

  function index(rows) {
    const own = { ips: new Map, fps: new Map };
    rows.forEach((r => {
      r._h = [ r.username, r.site, r.reason, ...r.ips, ...r.fps ].join('\n').toLowerCase();
      [ 'ips', 'fps' ].forEach((kind => r[kind].forEach((v => {
        const k = keyOf(kind, v);
        if (!own[kind].has(k)) own[kind].set(k, []);
        own[kind].get(k).push(r);
      }))));
    }));
    return own;
  }

  function setDraft(d) {
    _draft = d;
    _base = d ? snap(d) : '';
  }

  function pick(id) {
    _sel = id;
    const row = _rows.find((r => r.id === id));
    setDraft(id === 'new' ? blank() : row ? clone(row) : null);
    if (!_draft) _sel = null;
  }

  async function leaveDraft() {
    if (!dirty()) return true;
    const ask = await Swal.fire({ icon: 'warning', title: 'ยังไม่ได้บันทึก', text: 'ทิ้งสิ่งที่แก้ไว้ใช่ไหม', showCancelButton: true, confirmButtonText: 'ทิ้ง', cancelButtonText: 'กลับไปแก้ต่อ' });
    if (!ask.isConfirmed) return false;
    const kept = new Set(JSON.parse(_base)[FIELDS.indexOf('images')]);
    await dropImages(_draft.images.filter((u => !kept.has(u))));
    return true;
  }

  function filtered() {
    return _q ? _rows.filter((r => r._h.includes(_q))) : _rows;
  }

  function renderList() {
    const box = $('chList');
    if (!box) return;
    const list = filtered();
    $('chCount').textContent = _q ? `พบ ${list.length} จาก ${_rows.length} คน` : `${_rows.length} คน`;
    $('chAdd').classList.toggle('hidden', !canEdit());
    const newRow = _sel === 'new' ? `<div class="ch-it on"><b>รายการใหม่</b><span class="ch-meta">ยังไม่ได้บันทึก</span></div>` : '';
    if (!list.length && !newRow) {
      box.innerHTML = `<div class="ch-empty"><span class="material-icons">${_q ? 'search_off' : 'verified_user'}</span>${_q ? 'ไม่พบข้อมูลที่ตรงกับคำค้น' : 'ยังไม่มีข้อมูลคนโกง'}</div>`;
      return;
    }
    box.innerHTML = newRow + list.slice(0, LIST_CAP).map((r => {
      const hit = _q ? [ ...r.ips, ...r.fps ].find((v => v.toLowerCase().includes(_q))) : null;
      const meta = hit ? `<span class="ch-meta hit">ตรงกับ <code>${esc(hit)}</code></span>` : `<span class="ch-meta">${r.ips.length} IP · ${r.fps.length} FP${r.images.length ? ` · ${r.images.length} รูป` : ''}</span>`;
      return `<button type="button" class="ch-it${r.id === _sel ? ' on' : ''}" data-act="pick" data-id="${r.id}"><b>${esc(r.username)}</b>${r.site ? `<span class="ch-site">${esc(r.site)}</span>` : ''}${meta}</button>`;
    })).join('') + (list.length > LIST_CAP ? `<div class="ch-more">แสดง ${LIST_CAP} จาก ${list.length} คน พิมพ์ค้นหาเพื่อกรอง</div>` : '');
  }

  function chips(kind, edit) {
    const list = _draft[kind];
    const items = list.map(((v, i) => {
      const others = (_owners[kind].get(keyOf(kind, v)) || []).filter((r => r.id !== _draft.id));
      const dup = others.length ? `<span class="ch-dup" title="${esc(others.map((r => r.username + (r.site ? ` (${r.site})` : ''))).join(', '))}">ซ้ำกับ ${esc(others[0].username)}${others.length > 1 ? ` +${others.length - 1}` : ''}</span>` : '';
      return `<span class="ch-chip${others.length ? ' dup' : ''}"><button type="button" class="ch-val" data-act="copy" data-kind="${kind}" data-i="${i}" title="กดเพื่อคัดลอก">${esc(v)}</button>${dup}${edit ? `<button type="button" class="ch-x" data-act="rm" data-kind="${kind}" data-i="${i}" aria-label="ลบ ${esc(v)}"><span class="material-icons">close</span></button>` : ''}</span>`;
    })).join('');
    const add = edit ? `<input class="ch-in ch-addin" data-add="${kind}" placeholder="${KIND[kind].hint}" autocomplete="off" spellcheck="false">` : '';
    return `<div class="ch-f"><label>${KIND[kind].label} <i>${list.length} ตัว</i></label><div class="ch-chips">${items || (edit ? '' : '<span class="ch-none">ไม่มี</span>')}</div>${add}</div>`;
  }

  function renderDetail() {
    const box = $('chDetail');
    if (!box) return;
    const typed = {};
    if (_shown === _draft) box.querySelectorAll('[data-add]').forEach((el => typed[el.dataset.add] = el.value));
    _shown = _draft;
    if (!_draft) {
      box.innerHTML = `<div class="ch-empty tall"><span class="material-icons">person_search</span>เลือกรายชื่อทางซ้ายเพื่อดูรายละเอียด</div>`;
      return;
    }
    const d = _draft, edit = canEdit(), ro = edit ? '' : ' disabled';
    const sites = [ ...new Set([ ...window.TEAM_LIST || [], d.site ].filter(Boolean)) ];
    const row = _rows.find((r => r.id === d.id));
    const fmt = t => t ? new Date(t).toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short' }) : '';
    const imgs = d.images.map(((u, i) => `<span class="ch-img"><a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="รูปหลักฐาน ${i + 1}" loading="lazy"></a>${edit ? `<button type="button" class="ch-x" data-act="rmimg" data-i="${i}" aria-label="ลบรูป ${i + 1}"><span class="material-icons">close</span></button>` : ''}</span>`)).join('');
    box.innerHTML = `
      <div class="ch-dh"><span class="ch-av"><span class="material-icons">gpp_bad</span></span><div class="ch-dt"><b>${d.id ? esc(d.username) : 'เพิ่มคนโกงใหม่'}</b><span>${row ? `บันทึกโดย ${esc(row.created_by || '-')} · แก้ล่าสุด ${esc(row.updated_by || '-')} ${fmt(row.updated_at)}` : 'กรอกข้อมูลแล้วกดบันทึก'}</span></div></div>
      <div class="ch-two">
        <div class="ch-f"><label for="chUser">ยูสของคนโกง</label><input id="chUser" class="ch-in" data-f="username" maxlength="100" value="${esc(d.username)}" autocomplete="off"${ro}></div>
        <div class="ch-f"><label for="chSite">เว็บที่โกง</label><select id="chSite" class="ch-in" data-f="site"${ro}><option value="">ไม่ระบุเว็บ</option>${sites.map((s => `<option value="${esc(s)}"${s === d.site ? ' selected' : ''}>${esc(s)}</option>`)).join('')}</select></div>
      </div>
      ${chips('ips', edit)}
      ${chips('fps', edit)}
      <div class="ch-f"><label for="chReason">เหตุผล / หมายเหตุ</label><textarea id="chReason" class="ch-in" data-f="reason" rows="3" maxlength="2000"${ro}>${esc(d.reason)}</textarea></div>
      <div class="ch-f"><label>รูปหลักฐาน <i>${d.images.length}/${MAX_IMAGES} รูป</i></label><div class="ch-imgs">${imgs || (edit ? '' : '<span class="ch-none">ไม่มี</span>')}${edit && d.images.length < MAX_IMAGES ? `<label class="ch-up"><span class="material-icons">add_photo_alternate</span>เพิ่มรูป<input type="file" id="chFile" accept="image/jpeg,image/png,image/webp" multiple hidden></label>` : ''}</div></div>
      ${edit ? `<div class="ch-bar">${d.id ? `<button type="button" class="ch-btn danger" data-act="del"><span class="material-icons">delete_outline</span>ลบรายการนี้</button>` : ''}<span class="ch-sp"></span><button type="button" class="ch-btn" data-act="revert" id="chRevert">ยกเลิก</button><button type="button" class="ch-btn gold" data-act="save" id="chSave"><span class="material-icons">save</span>บันทึก</button></div>` : ''}`;
    box.querySelectorAll('[data-add]').forEach((el => el.value = typed[el.dataset.add] || ''));
    syncBar();
  }

  function syncBar() {
    const on = dirty();
    const save = $('chSave'), rev = $('chRevert');
    if (save) save.disabled = _busy || !on;
    if (rev) rev.disabled = _busy || (!on && _sel !== 'new');
  }

  function render() {
    renderList();
    renderDetail();
  }

  async function reload(keepDraft) {
    const btn = $('chRefresh');
    if (btn) btn.disabled = true;
    try {
      const rows = await api('k36_cheater_list');
      _rows = Array.isArray(rows) ? rows : [];
      _owners = index(_rows);
      if (!keepDraft || !dirty()) pick(_sel === 'new' || _rows.some((r => r.id === _sel)) ? _sel : _rows.length ? _rows[0].id : null);
    } catch (e) {
      toast('error', e.message);
    } finally {
      if (btn) btn.disabled = false;
      render();
    }
  }

  function addValues(kind, text) {
    const list = _draft[kind];
    const have = new Set(list.map((v => keyOf(kind, v))));
    const bad = [];
    String(text).split(/[\s,;]+/).filter(Boolean).forEach((raw => {
      const v = kind === 'ips' ? raw.toLowerCase() : raw;
      if (kind === 'ips' && !isIp(v)) return bad.push(raw);
      if (have.has(keyOf(kind, v)) || list.length >= MAX_ITEMS) return;
      have.add(keyOf(kind, v));
      list.push(v);
    }));
    if (bad.length) toast('warning', `ไม่ใช่ IP: ${bad.slice(0, 3).join(', ')}${bad.length > 3 ? ` และอีก ${bad.length - 3}` : ''}`);
    renderDetail();
    const again = document.querySelector(`#chDetail [data-add="${kind}"]`);
    if (again) { again.value = bad.join(' '); again.focus(); }
    syncBar();
    return bad.length;
  }

  async function upload(files) {
    const room = MAX_IMAGES - _draft.images.length;
    const take = Array.from(files).filter((f => IMG_TYPES[f.type])).slice(0, room);
    if (take.length < files.length) toast('warning', `รับเฉพาะรูป JPG / PNG / WEBP และไม่เกิน ${MAX_IMAGES} รูป`);
    if (!take.length) return;
    const target = _draft;
    _busy = true;
    syncBar();
    try {
      for (const f of take) {
        const blob = await window.compressImageFile(f, { maxDim: 1600, quality: .85 });
        const ext = IMG_TYPES[blob.type] || IMG_TYPES[f.type];
        const name = `cheater/${Date.now()}_${Math.floor(Math.random() * 1e6)}.${ext}`;
        const {error: error} = await appDB.storage.from(BUCKET).upload(name, blob, { cacheControl: '31536000', contentType: blob.type || f.type });
        if (error) throw error;
        const url = appDB.storage.from(BUCKET).getPublicUrl(name).data.publicUrl;
        if (target === _draft) target.images.push(url); else await dropImages([ url ]);
      }
    } catch (e) {
      toast('error', 'อัปโหลดรูปไม่สำเร็จ: ' + (e.message || e));
    } finally {
      _busy = false;
      renderDetail();
    }
  }

  async function save() {
    if (_busy || !dirty()) return;
    const d = _draft;
    const typed = Object.keys(KIND).map((kind => [ kind, (document.querySelector(`#chDetail [data-add="${kind}"]`) || {}).value || '' ]));
    if (typed.map((([ kind, text ]) => text.trim() ? addValues(kind, text) : 0)).some(Boolean)) return;
    const before = new Set(JSON.parse(_base)[FIELDS.indexOf('images')]);
    _busy = true;
    syncBar();
    try {
      const saved = await api('k36_cheater_save', { p_id: d.id, p_prev: d.updated_at, p_username: d.username, p_site: d.site, p_ips: d.ips, p_fps: d.fps, p_reason: d.reason, p_images: d.images });
      await dropImages([ ...before ].filter((u => !saved.images.includes(u))));
      if (typeof logAction === 'function') logAction('ข้อมูลคนโกง', `${d.id ? 'แก้ไข' : 'เพิ่ม'} ${saved.username}${saved.site ? ` (${saved.site})` : ''}`).catch((() => {}));
      setDraft(null);
      _sel = saved.id;
      toast('success', 'บันทึกแล้ว');
      await reload(false);
    } catch (e) {
      Swal.fire('บันทึกไม่สำเร็จ', esc(e.message), 'error');
    } finally {
      _busy = false;
      syncBar();
    }
  }

  async function remove() {
    const d = _draft;
    if (_busy || !d || !d.id) return;
    const ask = await Swal.fire({ icon: 'warning', title: `ลบ ${esc(d.username)}?`, text: 'ลบถาวร รวม IP FP และรูปหลักฐานทั้งหมด กู้คืนไม่ได้', showCancelButton: true, confirmButtonColor: '#d33', confirmButtonText: 'ลบเลย', cancelButtonText: 'ยกเลิก' });
    if (!ask.isConfirmed) return;
    _busy = true;
    syncBar();
    try {
      const gone = await api('k36_cheater_delete', { p_id: d.id });
      await dropImages([ ...new Set([ ...gone.images, ...d.images ]) ]);
      if (typeof logAction === 'function') logAction('ข้อมูลคนโกง', `ลบ ${gone.username}${gone.site ? ` (${gone.site})` : ''}`).catch((() => {}));
      setDraft(null);
      _sel = null;
      toast('success', 'ลบแล้ว');
      await reload(false);
    } catch (e) {
      Swal.fire('ลบไม่สำเร็จ', esc(e.message), 'error');
    } finally {
      _busy = false;
      syncBar();
    }
  }

  const ACTIONS = {
    pick: async el => { const id = Number(el.dataset.id); if (id !== _sel && await leaveDraft()) { pick(id); render(); } },
    add: async () => { if (_sel !== 'new' && await leaveDraft()) { pick('new'); render(); const u = $('chUser'); if (u) u.focus(); } },
    refresh: () => reload(true),
    copy: el => { const v = _draft[el.dataset.kind][Number(el.dataset.i)]; navigator.clipboard.writeText(v).then((() => toast('success', 'คัดลอกแล้ว')), (() => toast('error', 'คัดลอกไม่สำเร็จ'))); },
    rm: el => { _draft[el.dataset.kind].splice(Number(el.dataset.i), 1); renderDetail(); },
    rmimg: async el => { const [ u ] = _draft.images.splice(Number(el.dataset.i), 1); if (!JSON.parse(_base)[FIELDS.indexOf('images')].includes(u)) await dropImages([ u ]); renderDetail(); },
    revert: async () => { if (await leaveDraft()) { pick(_sel === 'new' ? (_rows.length ? _rows[0].id : null) : _sel); render(); } },
    save: save,
    del: remove
  };

  function bind(root) {
    if (_bound === root) return;
    _bound = root;
    root.addEventListener('click', (ev => {
      const el = ev.target.closest('[data-act]');
      if (el && root.contains(el) && !el.disabled && !_busy) ACTIONS[el.dataset.act](el);
    }));
    root.addEventListener('input', (ev => {
      const el = ev.target;
      if (el.id === 'chSearch') { _q = el.value.trim().toLowerCase(); renderList(); return; }
      if (el.dataset.f && _draft) _draft[el.dataset.f] = el.value;
      if (_draft) syncBar();
    }));
    root.addEventListener('change', (ev => {
      if (ev.target.id === 'chFile' && _draft) upload(ev.target.files);
    }));
    root.addEventListener('keydown', (ev => {
      const el = ev.target;
      if (ev.key === 'Enter' && el.dataset.add && _draft) { ev.preventDefault(); if (el.value.trim()) addValues(el.dataset.add, el.value); }
    }));
    root.addEventListener('paste', (ev => {
      const el = ev.target;
      if (!el.dataset || !el.dataset.add || !_draft) return;
      const text = (ev.clipboardData || window.clipboardData).getData('text');
      if (!/[\s,;]/.test(text.trim())) return;
      ev.preventDefault();
      addValues(el.dataset.add, el.value + ' ' + text);
    }));
  }

  window.initCheater = async function() {
    const root = $('cheaterPage');
    if (!root) return;
    bind(root);
    const s = $('chSearch');
    if (s) s.value = _q;
    render();
    await reload(true);
  };
  window._cheaterTest = { isIp, state: () => ({ rows: _rows, sel: _sel, draft: _draft, dirty: dirty(), q: _q }) };
})();
