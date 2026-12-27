(function() {
  const $ = id => document.getElementById(id);
  const esc = v => window.escapeHtml(v == null ? '' : v);
  const canEdit = () => window.hasUserPerm('cheater_edit');
  const BUCKET = 'staff_images';
  const IMG_MARK = `/storage/v1/object/public/${BUCKET}/`;
  const FIELDS = [ 'username', 'site', 'ips', 'fps', 'reason', 'images' ];
  const KIND = { ips: { label: 'IP', max: 60, hint: 'วาง IP แล้วกด Enter (วางทั้งก้อนจากหน้าประวัติได้ ระบบดึงเฉพาะ IP)' }, fps: { label: 'FP', max: 300, hint: 'วาง FP แล้วกด Enter (วางหลายตัวพร้อมกันได้ ถ้าเป็น IP ระบบย้ายไปช่อง IP ให้)' } };
  const IMG_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
  const MAX_ITEMS = 100, MAX_IMAGES = 12, LIST_CAP = 200, CHECK_CAP = 200;

  let _rows = [];
  let _owners = { ips: new Map, fps: new Map, any: new Map };
  let _check = '';
  let _sel = null;
  let _mode = 'view';
  let _draft = null;
  let _base = '';
  let _q = '';
  let _busy = false;
  let _status = 'กำลังโหลด…';
  let _shown = null;
  let _bound = null;

  const toast = (icon, title) => Swal.fire({ toast: true, position: 'top-end', icon: icon, title: esc(title), showConfirmButton: false, timer: 2600 });
  const keyOf = (kind, v) => String(v).toLowerCase();
  const snap = d => JSON.stringify(FIELDS.map((f => d[f])));
  const pending = () => Array.from(document.querySelectorAll('#chDetail [data-add]')).some((el => el.value.trim()));
  const dirty = () => !!_draft && _mode === 'edit' && (snap(_draft) !== _base || pending());
  const blank = () => ({ id: null, updated_at: null, username: '', site: '', ips: [], fps: [], reason: '', images: [] });
  const clone = r => Object.assign(blank(), r, { ips: [ ...r.ips || [] ], fps: [ ...r.fps || [] ], images: [ ...r.images || [] ] });
  const pathOf = url => { const i = String(url).indexOf(IMG_MARK); return i < 0 ? null : decodeURIComponent(String(url).slice(i + IMG_MARK.length)); };

  const tokens = (kind, text) => [ ...new Set(String(text).split(/[\s,;]+/).filter(Boolean).map((raw => kind === 'ips' ? raw.toLowerCase() : raw))) ];

  function isIp(v) {
    const is4 = t => { const p = t.split('.'); return p.length === 4 && p.every((x => /^\d{1,3}$/.test(x) && Number(x) <= 255)); };
    if (is4(v)) return true;
    if (!v.includes(':') || !/^[0-9a-f:.]+$/i.test(v)) return false;
    const cut = v.lastIndexOf(':') + 1;
    const s6 = v.slice(cut).includes('.') ? is4(v.slice(cut)) ? v.slice(0, cut) + '0:0' : '' : v;
    const halves = s6.split('::');
    if (!s6 || s6.includes('.') || halves.length > 2) return false;
    const groups = halves.flatMap((h => h ? h.split(':') : []));
    if (!groups.length || !groups.every((g => /^[0-9a-f]{1,4}$/i.test(g)))) return false;
    return halves.length === 2 ? groups.length <= 7 : groups.length === 8;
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
    const own = { ips: new Map, fps: new Map, any: new Map };
    const note = (map, k, r) => { if (!map.has(k)) map.set(k, new Set); map.get(k).add(r); };
    rows.forEach((r => {
      note(own.any, r.username.toLowerCase(), r);
      r._h = [ r.username, r.site, r.reason, ...r.ips, ...r.fps ].join('\n').toLowerCase();
      [ 'ips', 'fps' ].forEach((kind => r[kind].forEach((v => {
        note(own[kind], keyOf(kind, v), r);
        note(own.any, v.toLowerCase(), r);
      }))));
    }));
    rows.forEach((r => {
      r._dups = [ ...new Set([ 'ips', 'fps' ].flatMap((kind => r[kind].flatMap((v => [ ...own[kind].get(keyOf(kind, v)) ]))))) ].filter((o => o !== r));
    }));
    return own;
  }

  function setDraft(d) {
    _draft = d;
    _base = d ? snap(d) : '';
  }

  function open(id, mode) {
    const row = _rows.find((r => r.id === id));
    setDraft(id === 'new' ? blank() : row ? clone(row) : null);
    _sel = _draft ? id : null;
    _mode = _draft && mode === 'edit' && canEdit() ? 'edit' : 'view';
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
    const wait = _status && !_rows.length;
    $('chCount').textContent = wait ? _status : _q ? `พบ ${list.length} จาก ${_rows.length} คน` : `${_rows.length} คน`;
    $('chAdd').classList.toggle('hidden', !canEdit());
    $('cheaterPage').style.setProperty('--ch-act', canEdit() ? '146px' : '0px');
    if (!list.length) {
      box.innerHTML = `<div class="ch-empty"><span class="material-icons">${wait ? 'hourglass_empty' : _q ? 'search_off' : 'verified_user'}</span>${wait ? esc(_status) : _q ? 'ไม่พบข้อมูลที่ตรงกับคำค้น' : 'ยังไม่มีข้อมูลคนโกง'}</div>`;
      return;
    }
    const tag = (kind, r) => {
      const list = r[kind];
      if (!list.length) return '';
      const hit = _q ? list.find((v => v.toLowerCase().includes(_q))) : null;
      return `<code class="ch-tag${kind === 'ips' ? ' ip' : ''}${hit ? ' hit' : ''}">${kind === 'fps' ? 'FP ' : ''}${esc(hit || list[0])}</code>${list.length > 1 ? `<span class="ch-tag more">+${list.length - 1} ${KIND[kind].label}</span>` : ''}`;
    };
    const same = r => r._dups.length ? `<button type="button" class="ch-tag same" data-act="view" data-id="${r._dups[0].id}" title="IP หรือ FP ตรงกับ ${esc(r._dups.map((o => o.username)).join(', '))} กดเพื่อดู ${esc(r._dups[0].username)}"><span class="material-icons">link</span>${esc(r._dups[0].username)}</button>${r._dups.length > 1 ? `<span class="ch-tag more" title="${esc(r._dups.slice(1).map((o => o.username)).join(', '))}">+${r._dups.length - 1}</span>` : ''}` : '<span class="ch-none">-</span>';
    const tools = canEdit() ? id => `<span class="ch-acts"><button type="button" class="ch-btn sm" data-act="edit" data-id="${id}"><span class="material-icons">edit</span>แก้ไข</button><button type="button" class="ch-btn sm danger" data-act="del" data-id="${id}"><span class="material-icons">delete_outline</span>ลบ</button></span>` : () => '';
    box.innerHTML = list.slice(0, LIST_CAP).map(((r, i) => `<div class="ch-it" role="button" tabindex="0" data-act="view" data-id="${r.id}" aria-label="ดูรายละเอียด ${esc(r.username)}"><span class="ch-n">${i + 1}</span><span class="ch-u"><button type="button" class="ch-x" data-act="copyuser" data-id="${r.id}" title="คัดลอกยูส" aria-label="คัดลอกยูส ${esc(r.username)}"><span class="material-icons">content_copy</span></button><b title="${esc(r.username)}">${esc(r.username)}</b></span><span class="ch-c">${r.site ? `<span class="ch-site">${esc(r.site)}</span>` : ''}</span><span class="ch-tags">${tag('ips', r)}${tag('fps', r)}${r.images.length ? `<span class="ch-tag more"><span class="material-icons">photo</span>${r.images.length}</span>` : ''}</span><span class="ch-same">${same(r)}</span><span class="ch-why">${esc(r.reason)}</span>${tools(r.id)}</div>`)).join('') + (list.length > LIST_CAP ? `<div class="ch-more">แสดง ${LIST_CAP} จาก ${list.length} คน พิมพ์ค้นหาเพื่อกรอง</div>` : '');
  }

  const dupOf = (kind, v) => [ ...(_owners[kind].get(keyOf(kind, v)) || []) ].filter((r => r.id !== _draft.id));
  const dupTag = others => others.length ? `<span class="ch-dup" title="${esc(others.map((r => r.username + (r.site ? ` (${r.site})` : ''))).join(', '))}">ซ้ำกับ ${esc(others[0].username)}${others.length > 1 ? ` +${others.length - 1}` : ''}</span>` : '';
  const fmtTime = t => t ? new Date(t).toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short' }) : '';
  const closeBtn = `<button type="button" class="ch-x big" data-act="close" aria-label="ปิด"><span class="material-icons">close</span></button>`;

  function chips(kind) {
    const list = _draft[kind];
    const items = list.map(((v, i) => {
      const others = dupOf(kind, v);
      return `<span class="ch-chip${others.length ? ' dup' : ''}"><button type="button" class="ch-val" data-act="copy" data-kind="${kind}" data-i="${i}" title="กดเพื่อคัดลอก">${esc(v)}</button>${dupTag(others)}<button type="button" class="ch-x" data-act="rm" data-kind="${kind}" data-i="${i}" aria-label="ลบ ${esc(v)}"><span class="material-icons">close</span></button></span>`;
    })).join('');
    return `<div class="ch-f"><label>${KIND[kind].label} <i>${list.length} ตัว</i></label><div class="ch-chips">${items}</div><input class="ch-in ch-addin" data-add="${kind}" placeholder="${KIND[kind].hint}" autocomplete="off" spellcheck="false" aria-describedby="chMsg_${kind}"><p class="ch-msg" id="chMsg_${kind}" aria-live="polite"></p></div>`;
  }

  function editHtml() {
    const d = _draft;
    const sites = [ ...new Set([ ...window.TEAM_LIST || [], d.site ].filter(Boolean)) ];
    const imgs = d.images.map(((u, i) => `<span class="ch-img"><a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="รูปหลักฐาน ${i + 1}" loading="lazy"></a><button type="button" class="ch-x" data-act="rmimg" data-i="${i}" aria-label="ลบรูป ${i + 1}"><span class="material-icons">close</span></button></span>`)).join('');
    return `
      <div class="ch-dh"><span class="ch-av"><span class="material-icons">${d.id ? 'edit' : 'person_add'}</span></span><div class="ch-dt"><b>${d.id ? `แก้ไข ${esc(d.username)}` : 'เพิ่มคนโกงใหม่'}</b><span>กรอกข้อมูลแล้วกดบันทึก</span></div>${closeBtn}</div>
      <div class="ch-two">
        <div class="ch-f"><label for="chUser">ยูสของคนโกง</label><input id="chUser" class="ch-in" data-f="username" maxlength="100" value="${esc(d.username)}" autocomplete="off" aria-describedby="chMsg_user"><p class="ch-msg" id="chMsg_user" aria-live="polite"></p></div>
        <div class="ch-f"><label for="chSite">เว็บที่โกง</label><select id="chSite" class="ch-in" data-f="site"><option value="">ไม่ระบุเว็บ</option>${sites.map((s => `<option value="${esc(s)}"${s === d.site ? ' selected' : ''}>${esc(s)}</option>`)).join('')}</select></div>
      </div>
      ${chips('ips')}
      ${chips('fps')}
      <div class="ch-f"><label for="chReason">เหตุผล / หมายเหตุ</label><textarea id="chReason" class="ch-in" data-f="reason" rows="3" maxlength="2000">${esc(d.reason)}</textarea></div>
      <div class="ch-f"><label>รูปหลักฐาน <i>${d.images.length}/${MAX_IMAGES} รูป</i></label><div class="ch-imgs">${imgs}${d.images.length < MAX_IMAGES ? `<label class="ch-up"><span class="material-icons">add_photo_alternate</span>เพิ่มรูป<input type="file" id="chFile" accept="image/jpeg,image/png,image/webp" multiple hidden></label>` : ''}</div></div>
      <div class="ch-bar"><span class="ch-sp"></span><button type="button" class="ch-btn" data-act="close">ยกเลิก</button><button type="button" class="ch-btn gold" data-act="save" id="chSave"><span class="material-icons">save</span>บันทึก</button></div>`;
  }

  function viewList(kind, icon) {
    const list = _draft[kind];
    const rows = list.map(((v, i) => `<li><span class="ch-n">${i + 1}</span><code>${esc(v)}</code>${dupTag(dupOf(kind, v))}<button type="button" class="ch-x" data-act="copy" data-kind="${kind}" data-i="${i}" aria-label="คัดลอก ${esc(v)}" title="คัดลอก"><span class="material-icons">content_copy</span></button></li>`)).join('');
    return `<section class="ch-sec"><h3><span class="material-icons">${icon}</span>${KIND[kind].label}<i>${list.length}</i>${list.length > 1 ? `<button type="button" class="ch-btn sm" data-act="copyall" data-kind="${kind}"><span class="material-icons">content_copy</span>คัดลอกทั้งหมด</button>` : ''}</h3>${list.length ? `<ol class="ch-vals">${rows}</ol>` : '<p class="ch-none">ไม่มี</p>'}</section>`;
  }

  function viewHtml() {
    const d = _draft;
    const imgs = d.images.map(((u, i) => `<a class="ch-img" href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="รูปหลักฐาน ${i + 1}" loading="lazy"></a>`)).join('');
    return `
      <div class="ch-dh"><span class="ch-av"><span class="material-icons">gpp_bad</span></span><div class="ch-dt"><b>${esc(d.username)}${d.site ? `<span class="ch-site">${esc(d.site)}</span>` : ''}</b><span>บันทึกโดย ${esc(d.created_by || '-')} ${fmtTime(d.created_at)} · แก้ล่าสุด ${esc(d.updated_by || '-')} ${fmtTime(d.updated_at)}</span></div>${closeBtn}</div>
      ${d.reason ? `<div class="ch-note"><span class="material-icons">report</span><p>${esc(d.reason)}</p></div>` : ''}
      <div class="ch-secs">${viewList('ips', 'lan')}${viewList('fps', 'fingerprint')}</div>
      ${imgs ? `<section class="ch-sec"><h3><span class="material-icons">photo_library</span>รูปหลักฐาน<i>${d.images.length}</i></h3><div class="ch-imgs">${imgs}</div></section>` : ''}
      <div class="ch-bar">${canEdit() ? `<button type="button" class="ch-btn danger" data-act="del" data-id="${d.id}"><span class="material-icons">delete_outline</span>ลบ</button><button type="button" class="ch-btn" data-act="edit" data-id="${d.id}"><span class="material-icons">edit</span>แก้ไข</button>` : ''}<span class="ch-sp"></span><button type="button" class="ch-btn gold" data-act="close">ปิด</button></div>`;
  }

  function renderDetail() {
    const box = $('chDetail');
    if (!box) return;
    const typed = {};
    if (_shown === _draft) box.querySelectorAll('[data-add]').forEach((el => typed[el.dataset.add] = el.value));
    _shown = _draft;
    $('chModal').classList.toggle('hidden', !_draft);
    box.innerHTML = !_draft ? '' : _mode === 'edit' ? editHtml() : viewHtml();
    box.querySelectorAll('[data-add]').forEach((el => { el.value = typed[el.dataset.add] || ''; markDup(el); }));
    syncBar();
  }

  function markDup(input) {
    const kind = input.dataset.add;
    const typed = new Set(tokens(kind, input.value).map((v => keyOf(kind, v))));
    const hits = [];
    document.querySelectorAll(`#chDetail [data-act="rm"][data-kind="${kind}"]`).forEach((btn => {
      const v = _draft[kind][Number(btn.dataset.i)];
      const on = typed.has(keyOf(kind, v));
      btn.parentElement.classList.toggle('flash', on);
      if (on) hits.push(v);
    }));
    input.classList.toggle('bad', hits.length > 0);
    $('chMsg_' + kind).textContent = hits.length ? `ใส่ไปแล้วในยูสนี้ เพิ่มซ้ำไม่ได้: ${hits.join(', ')}` : '';
  }

  function userDup() {
    if (!_draft || _mode !== 'edit') return { same: null, other: [] };
    const u = _draft.username.trim().toLowerCase();
    const hits = u ? _rows.filter((r => r.id !== _draft.id && r.username.trim().toLowerCase() === u)) : [];
    const site = _draft.site.trim().toLowerCase();
    return { same: hits.find((r => r.site.trim().toLowerCase() === site)) || null, other: hits.filter((r => r.site.trim().toLowerCase() !== site)) };
  }

  function markUser() {
    const input = $('chUser'), msg = $('chMsg_user');
    if (!input || !msg) return;
    const { same, other } = userDup();
    input.classList.toggle('bad', !!same);
    msg.style.color = same ? '' : '#f59e0b';
    msg.textContent = same ? `ยูสนี้มีอยู่แล้ว${same.site ? ` ในเว็บ ${same.site}` : ' (ไม่ระบุเว็บ)'} บันทึกซ้ำไม่ได้` : other.length ? `ยูสนี้มีอยู่แล้วในเว็บ ${other.map((r => r.site || 'ไม่ระบุเว็บ')).join(', ')} (คนละเว็บ ยังบันทึกได้)` : '';
  }

  function syncBar() {
    markUser();
    const save = $('chSave');
    if (save) save.disabled = _busy || !dirty() || !!userDup().same;
  }

  function renderCheck() {
    const box = $('chCheckOut');
    if (!box) return;
    const all = tokens('', _check);
    const list = all.slice(0, CHECK_CAP);
    $('chCheckClear').classList.toggle('hidden', !list.length);
    if (!list.length) { box.innerHTML = ''; return; }
    const res = list.map((t => [ t, [ ...(_owners.any.get(t.toLowerCase()) || []) ] ]));
    const found = res.filter((([ , who ]) => who.length)).length;
    box.innerHTML = `<div class="ch-sum"><b class="${found ? 'bad' : 'ok'}">เคยโกง ${found} ตัว</b><span>ไม่พบ ${list.length - found} ตัว · เช็กทั้งหมด ${list.length} ตัว${all.length > CHECK_CAP ? ` · <b class="bad">เกิน ${CHECK_CAP} ตัว อีก ${all.length - CHECK_CAP} ตัวยังไม่ได้เช็ก</b>` : ''}</span></div>` + res.map((([ t, who ]) => `<div class="ch-res ${who.length ? 'bad' : 'ok'}"><span class="material-icons">${who.length ? 'gpp_bad' : 'check_circle'}</span><code>${esc(t)}</code><span class="ch-who">${who.length ? who.map((r => `<button type="button" class="ch-tag same" data-act="view" data-id="${r.id}">${esc(r.username)}${r.site ? ` · ${esc(r.site)}` : ''}</button>`)).join('') : 'ไม่พบในรายการคนโกง'}</span></div>`)).join('');
  }

  function render() {
    renderCheck();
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
      _status = '';
      if (!keepDraft || !dirty()) open(_sel, _mode);
    } catch (e) {
      _status = `โหลดข้อมูลไม่สำเร็จ: ${e.message}`;
      toast('error', e.message);
    } finally {
      if (btn) btn.disabled = false;
      render();
    }
  }

  function addValues(kind, text, loose) {
    const list = _draft[kind];
    const have = new Set(list.map((v => keyOf(kind, v))));
    const bad = [], dup = [], over = [], moved = [];
    const L = KIND[kind].label;
    const was = list.length;
    let skip = 0;
    tokens(kind, text).forEach((v => {
      if (kind === 'fps' && isIp(v)) {
        const ip = v.toLowerCase();
        if (_draft.ips.some((x => keyOf('ips', x) === ip))) moved.push(ip);
        else if (_draft.ips.length >= MAX_ITEMS) over.push(v);
        else { _draft.ips.push(ip); moved.push(ip); }
      }
      else if (loose && (kind === 'ips' ? !isIp(v) && !/^\d+(\.\d+){2,}$/.test(v) : !/^[0-9a-f]{16,}$/i.test(v))) skip++;
      else if (v.length > KIND[kind].max || kind === 'ips' && !isIp(v)) bad.push(v);
      else if (have.has(keyOf(kind, v))) dup.push(v);
      else if (list.length >= MAX_ITEMS) over.push(v);
      else list.push(v);
    }));
    const few = arr => arr.slice(0, 3).join(', ') + (arr.length > 3 ? ` และอีก ${arr.length - 3}` : '');
    const notes = [ bad.length && `${kind === 'ips' ? 'ไม่ใช่ IP' : 'ยาวเกินไป'}: ${few(bad)}`, over.length && `เกิน ${MAX_ITEMS} ตัว ไม่ได้เพิ่ม: ${few(over)}` ].filter(Boolean);
    const mv = moved.length ? `เป็น IP ${moved.length} ตัว ย้ายไปช่อง IP ให้แล้ว` : '';
    if (notes.length) toast('warning', notes.concat(mv || []).join(' · '));
    else if (mv) toast('success', mv + (list.length > was ? ` · เพิ่ม ${L} ${list.length - was} ตัว` : '') + (skip ? ` (ข้ามข้อความอื่น ${skip} คำ)` : ''));
    else if (skip) toast(list.length > was ? 'success' : 'warning', list.length > was ? `เพิ่ม ${L} ${list.length - was} ตัว (ข้ามข้อความอื่น ${skip} คำ)` : dup.length ? `${L} ที่วางมีอยู่ในยูสนี้แล้วทั้งหมด` : `ไม่พบ ${L} ในข้อความที่วาง`);
    renderDetail();
    const again = document.querySelector(`#chDetail [data-add="${kind}"]`);
    again.value = [ ...dup, ...bad ].join(' ');
    markDup(again);
    again.focus();
    again.select();
    syncBar();
    return bad.length + over.length;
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
    if (_busy || !dirty() || userDup().same) return;
    const d = _draft;
    const typed = Object.keys(KIND).map((kind => [ kind, (document.querySelector(`#chDetail [data-add="${kind}"]`) || {}).value || '' ]));
    if (typed.map((([ kind, text ]) => text.trim() ? addValues(kind, text) : 0)).some(Boolean)) return;
    if (snap(d) === _base) return;
    const before = new Set(JSON.parse(_base)[FIELDS.indexOf('images')]);
    _busy = true;
    syncBar();
    try {
      const saved = await api('k36_cheater_save', { p_id: d.id, p_prev: d.updated_at, p_username: d.username, p_site: d.site, p_ips: d.ips, p_fps: d.fps, p_reason: d.reason, p_images: d.images });
      await dropImages([ ...before ].filter((u => !saved.images.includes(u))));
      if (typeof logAction === 'function') logAction('ข้อมูลคนโกง', `${d.id ? 'แก้ไข' : 'เพิ่ม'} ${saved.username}${saved.site ? ` (${saved.site})` : ''}`).catch((() => {}));
      setDraft(null);
      _sel = null;
      toast('success', 'บันทึกแล้ว');
      await reload(false);
    } catch (e) {
      Swal.fire('บันทึกไม่สำเร็จ', esc(e.message), 'error');
    } finally {
      _busy = false;
      syncBar();
    }
  }

  async function remove(id) {
    const row = _rows.find((r => r.id === id));
    if (_busy || !row || !await leaveDraft()) return;
    const ask = await Swal.fire({ icon: 'warning', title: `ลบ ${esc(row.username)}?`, text: 'ลบถาวร รวม IP FP และรูปหลักฐานทั้งหมด กู้คืนไม่ได้', showCancelButton: true, confirmButtonColor: '#d33', confirmButtonText: 'ลบเลย', cancelButtonText: 'ยกเลิก' });
    if (!ask.isConfirmed) return;
    _busy = true;
    syncBar();
    try {
      const gone = await api('k36_cheater_delete', { p_id: id });
      await dropImages(gone.images);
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

  const copyText = text => navigator.clipboard.writeText(text).then((() => toast('success', 'คัดลอกแล้ว')), (() => toast('error', 'คัดลอกไม่สำเร็จ')));
  const go = async (id, mode) => { if ((id !== _sel || mode !== _mode) && await leaveDraft()) { open(id, mode); render(); } };
  const ACTIONS = {
    view: el => go(Number(el.dataset.id), 'view'),
    edit: el => go(Number(el.dataset.id), 'edit'),
    add: async () => { await go('new', 'edit'); const u = $('chUser'); if (u && _sel === 'new') u.focus(); },
    del: el => remove(Number(el.dataset.id)),
    close: () => go(null, 'view'),
    refresh: () => reload(true),
    clearcheck: () => { _check = ''; $('chCheck').value = ''; renderCheck(); $('chCheck').focus(); },
    copyuser: el => copyText(_rows.find((r => r.id === Number(el.dataset.id))).username),
    copy: el => copyText(_draft[el.dataset.kind][Number(el.dataset.i)]),
    copyall: el => copyText(_draft[el.dataset.kind].join('\n')),
    rm: el => { _draft[el.dataset.kind].splice(Number(el.dataset.i), 1); renderDetail(); },
    rmimg: async el => { const [ u ] = _draft.images.splice(Number(el.dataset.i), 1); if (!JSON.parse(_base)[FIELDS.indexOf('images')].includes(u)) await dropImages([ u ]); renderDetail(); },
    save: save
  };

  document.addEventListener('keydown', (ev => {
    if (ev.key === 'Escape' && _draft && !_busy && $('chModal') && !document.querySelector('.swal2-popup:not(.swal2-toast)')) ACTIONS.close();
  }));

  function bind(root) {
    if (_bound === root) return;
    _bound = root;
    let downOnBackdrop = false;
    root.addEventListener('mousedown', (ev => { downOnBackdrop = ev.target.id === 'chModal'; }));
    root.addEventListener('click', (ev => {
      if (ev.target.id === 'chModal') { if (downOnBackdrop && !_busy) ACTIONS.close(); return; }
      const el = ev.target.closest('[data-act]');
      if (el && root.contains(el) && !el.disabled && !_busy) ACTIONS[el.dataset.act](el);
    }));
    root.addEventListener('input', (ev => {
      const el = ev.target;
      if (el.id === 'chSearch') { _q = el.value.trim().toLowerCase(); renderList(); return; }
      if (el.id === 'chCheck') { _check = el.value; renderCheck(); return; }
      if (el.dataset.f && _draft) _draft[el.dataset.f] = el.value;
      if (el.dataset.add && _draft) markDup(el);
      if (_draft) syncBar();
    }));
    root.addEventListener('change', (ev => {
      if (ev.target.id === 'chFile' && _draft) upload(ev.target.files);
    }));
    root.addEventListener('keydown', (ev => {
      const el = ev.target;
      if (ev.key === 'Enter' && el.dataset.add && _draft) { ev.preventDefault(); if (el.value.trim()) addValues(el.dataset.add, el.value); }
      if ((ev.key === 'Enter' || ev.key === ' ') && el.matches('.ch-it') && !_busy) { ev.preventDefault(); ACTIONS.view(el); }
    }));
    root.addEventListener('paste', (ev => {
      const el = ev.target;
      if (!el.dataset || !el.dataset.add || !_draft) return;
      const text = (ev.clipboardData || window.clipboardData).getData('text');
      if (!/[\s,;]/.test(text.trim())) return;
      ev.preventDefault();
      addValues(el.dataset.add, el.value + ' ' + text, true);
    }));
  }

  window.initCheater = async function() {
    const root = $('cheaterPage');
    if (!root) return;
    bind(root);
    const s = $('chSearch');
    if (s) s.value = _q;
    $('chCheck').value = _check;
    render();
    await reload(true);
  };
  window._cheaterTest = { isIp, state: () => ({ rows: _rows, sel: _sel, draft: _draft, dirty: dirty(), q: _q }) };
})();
