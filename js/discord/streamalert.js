// 📺 หน้า "เตือนแชร์จอ" — ติ๊กคนที่ไม่ต้องให้บอทแจ้งเตือนตอนไม่แชร์จอ
// เก็บใน settings key "stream_alert_exempt" = JSON array ของ username (ตัวพิมพ์เล็ก) ที่บอทอ่าน
// "stream_alert_ui" = { all, pick } — ติ๊ก "ทุกคน" แล้วส่งรายชื่อทุกคนให้บอท โดยไม่ทับรายคนที่ตั้งไว้ (pick)
// บอท botlink อ่านค่านี้ทุก ~15 วิ → ติ๊กแล้วมีผลภายในไม่ถึงนาที
(function() {
  const ACTIVE = 'ds-tab ds-tab-active';
  const INACTIVE = 'ds-tab';
  const PERM = 'ds_manage';
  const KEY = 'stream_alert_exempt';
  const $ = id => document.getElementById(id);
  const esc = v => (typeof window.dsEsc === 'function' ? window.dsEsc(v) : String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const can = () => typeof window.canPerm === 'function' && window.canPerm(PERM);
  const UI_KEY = 'stream_alert_ui';
  const ROOM_KEY = 'stream_alert_rooms';
  const ROOM_LIST_KEY = 'stream_alert_room_list';
  let _rooms = [];
  let _roomOff = new Set();
  let _exempt = new Set();
  let _all = false;
  let _users = [];
  let _q = '';
  let _onlyExempt = false;

  const _origSwitch = window.switchDiscordTab;
  window.switchDiscordTab = function(tabName) {
    const panel = $('dsContent_streamalert');
    const btn = $('tabDsStreamalert');
    if (tabName === 'streamalert') {
      if (!can()) {
        Swal.fire('ไม่มีสิทธิ์', 'คุณไม่มีสิทธิ์ใช้งานส่วนนี้ครับ', 'error');
        return;
      }
      document.querySelectorAll('[id^="dsContent_"]').forEach(el => el.classList.add('hidden'));
      document.querySelectorAll('[id^="tabDs"]').forEach(b => { if (b.id !== 'tabDsStreamalert') b.className = INACTIVE; });
      try { if (typeof spyInterval !== 'undefined' && spyInterval) clearInterval(spyInterval); } catch (e) {}
      try { if (typeof logInterval !== 'undefined' && logInterval) clearInterval(logInterval); } catch (e) {}
      if (panel) panel.classList.remove('hidden');
      if (btn) btn.className = ACTIVE;
      const tt = $('dsPageTitle'); if (tt) tt.textContent = 'เตือนแชร์จอ';
      const ds = $('dsTabDesc'); if (ds) ds.textContent = 'ติ๊กคนที่ไม่ต้องให้บอทแท็กเตือนตอนไม่แชร์จอ';
      load();
      return;
    }
    if (panel) panel.classList.add('hidden');
    if (btn) btn.className = INACTIVE;
    if (typeof _origSwitch === 'function') return _origSwitch.apply(this, arguments);
  };

  function applyPerm() {
    const btn = $('tabDsStreamalert');
    if (btn) btn.style.display = can() ? '' : 'none';
    if (!can()) $('dsContent_streamalert')?.classList.add('hidden');
  }
  const _origPerm = window.applyDiscordPermissions;
  window.applyDiscordPermissions = function() {
    try {
      return typeof _origPerm === 'function' ? _origPerm.apply(this, arguments) : undefined;
    } finally {
      try { applyPerm(); } catch (e) {}
    }
  };
  applyPerm();

  async function load() {
    const panel = $('dsContent_streamalert');
    if (!panel) return;
    panel.innerHTML = `<div class="bg-slate-800 p-6 rounded-3xl border border-slate-700 text-center text-gray-400">กำลังโหลด...</div>`;
    try {
      const [users, s] = await Promise.all([
        window.getUsersCached ? window.getUsersCached() : (await appDB.from('users').select('*')).data,
        appDB.from('settings').select('key, value').in('key', [ KEY, UI_KEY, ROOM_KEY, ROOM_LIST_KEY ])
      ]);
      _users = (users || []).filter(u => u && u.username && u.discord_id)
        .sort((a, b) => String(a.username).localeCompare(String(b.username)));
      const by = {};
      ((s && s.data) || []).forEach(r => { by[r.key] = r.value; });
      let list = [], ui = null;
      try { list = JSON.parse(by[KEY] || '[]'); } catch (e) {}
      try { ui = JSON.parse(by[UI_KEY] || 'null'); } catch (e) {}
      let rl = [], ro = [];
      try { rl = JSON.parse(by[ROOM_LIST_KEY] || '[]'); } catch (e) {}
      try { ro = JSON.parse(by[ROOM_KEY] || '[]'); } catch (e) {}
      _rooms = (Array.isArray(rl) ? rl : []).filter(r => r && r.id).map(r => ({ id: String(r.id), name: String(r.name || r.id) }));
      _roomOff = new Set((Array.isArray(ro) ? ro : []).map(String));
      const bot = (Array.isArray(list) ? list : []).map(x => String(x).trim().toLowerCase());
      _all = !!(ui && ui.all);
      _exempt = new Set((ui && Array.isArray(ui.pick) ? ui.pick : bot).map(x => String(x).trim().toLowerCase()));
      if (_all && botList().some(n => !bot.includes(n))) save(); else render();
    } catch (e) {
      console.error('[StreamAlert] load:', e);
      panel.innerHTML = `<div class="bg-slate-800 p-6 rounded-3xl border border-red-500/40 text-center text-red-400">โหลดไม่สำเร็จ: ${esc(e.message || e)}</div>`;
    }
  }

  function render() {
    const panel = $('dsContent_streamalert');
    if (!panel) return;
    const q = _q.trim().toLowerCase();
    const rows = _users.filter(u => {
      const n = String(u.username).toLowerCase();
      if (_onlyExempt && !_exempt.has(n)) return false;
      if (!q) return true;
      return n.includes(q) || String(u.department || '').toLowerCase().includes(q) || String(u.team || '').toLowerCase().includes(q);
    });
    const body = rows.map(u => {
      const n = String(u.username).toLowerCase();
      const on = _exempt.has(n);
      return `<label style="display:flex;align-items:center;gap:12px;padding:10px 14px;border-radius:12px;cursor:pointer;
                 background:${on ? 'color-mix(in srgb,#f59e0b 12%,var(--k-panel2))' : 'var(--k-panel2)'};
                 border:1px solid ${on ? 'color-mix(in srgb,#f59e0b 45%,transparent)' : 'var(--k-line)'}">
          <input type="checkbox" ${on ? 'checked' : ''} onchange="window.saToggle('${esc(n)}', this.checked)"
                 style="width:18px;height:18px;accent-color:#f59e0b;cursor:pointer">
          <span style="flex:1;min-width:0">
            <b style="color:var(--k-tx-strong)">${esc(String(u.username).toUpperCase())}</b>
            <span style="font-size:12px;color:var(--k-mute);margin-left:6px">${esc(u.department || '-')} · ${esc(u.allowed_shift || '-')}${u.team ? ' · ' + esc(u.team) : ''}</span>
          </span>
          <span style="font-size:12px;font-weight:800;color:${on ? '#f59e0b' : 'var(--k-mute)'}">${on ? '🔕 ไม่ต้องเตือน' : _all ? '🔕 ปิดเตือนทุกคนอยู่' : '📺 เตือนปกติ'}</span>
        </label>`;
    }).join('') || `<div class="text-center text-gray-500 py-8">ไม่พบพนักงาน</div>`;
    panel.innerHTML = `
      <div class="bg-slate-800 p-5 rounded-3xl border border-slate-700 shadow-lg">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:6px">
          <div>
            <h2 style="font-size:18px;font-weight:900;color:var(--k-tx-strong)">📺 เตือนแชร์จอ</h2>
            <div style="font-size:12.5px;color:var(--k-mute)">บอทแท็กเตือนคนที่มีหน้างาน อยู่ห้องทำงาน แต่ไม่แชร์จอเกิน 1 นาที · <b style="color:#f59e0b">ติ๊ก = ไม่ต้องเตือนคนนี้</b></div>
          </div>
          <span style="padding:5px 12px;border-radius:99px;font-size:12px;font-weight:800;background:color-mix(in srgb,#f59e0b 15%,transparent);color:#f59e0b">${_all ? 'ปิดเตือนทุกคนอยู่ · ตั้งรายคนไว้ ' + _exempt.size + ' คน' : 'ไม่ต้องเตือน ' + _exempt.size + ' คน'}</span>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;margin:12px 0">
          <input id="saSearch" value="${esc(_q)}" oninput="window.saSearch(this.value)" placeholder="ค้นหาชื่อ / แผนก / ทีม"
                 style="flex:1;min-width:200px;padding:9px 12px;border-radius:10px;border:1.5px solid var(--k-line2);background:var(--k-field);color:var(--k-tx);font-size:13px;font-weight:600;outline:none">
          <label style="display:flex;align-items:center;gap:6px;font-size:13px;font-weight:800;color:${_all ? '#f59e0b' : 'var(--k-tx2)'};cursor:pointer;padding:0 10px;border-radius:10px;border:1.5px solid ${_all ? 'color-mix(in srgb,#f59e0b 45%,transparent)' : 'var(--k-line2)'}">
            <input type="checkbox" ${_all ? 'checked' : ''} onchange="window.saAll(this.checked)" style="width:16px;height:16px;accent-color:#f59e0b;cursor:pointer"> ไม่ต้องเตือนทุกคน
          </label>
          <label style="display:flex;align-items:center;gap:6px;font-size:13px;font-weight:700;color:var(--k-mute);cursor:pointer">
            <input type="checkbox" ${_onlyExempt ? 'checked' : ''} onchange="window.saOnlyExempt(this.checked)" style="accent-color:#f59e0b"> แสดงเฉพาะที่ติ๊ก
          </label>
        </div>
        <div style="margin:0 0 12px;padding:10px 12px;border-radius:12px;border:1px solid var(--k-line);background:var(--k-panel2)">
          <div style="font-size:13px;font-weight:900;color:var(--k-tx-strong);margin-bottom:8px">🚪 ห้องที่ไม่ต้องเตือน <span style="font-weight:700;color:var(--k-mute)">· อยู่ห้องที่ติ๊กไว้ บอทไม่เตือนแชร์จอ · เลือกได้หลายห้อง${_roomOff.size ? ' · เลือกแล้ว ' + _roomOff.size + ' ห้อง' : ''}</span></div>
          <div style="display:flex;flex-wrap:wrap;gap:6px">${roomsHtml()}</div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:8px">${body}</div>
      </div>`;
    const inp = $('saSearch');
    if (inp && document.activeElement !== inp && _q) { inp.focus(); inp.setSelectionRange(_q.length, _q.length); }
  }

  function roomsHtml() {
    const known = new Set(_rooms.map(r => r.id));
    const list = _rooms.concat([ ..._roomOff ].filter(id => !known.has(id)).map(id => ({ id: id, name: 'ห้องที่ลบไปแล้ว' })));
    if (!list.length) return '<span style="font-size:12.5px;color:var(--k-mute)">ยังไม่มีรายชื่อห้องจากบอท (รอบอทเวอร์ชันใหม่ส่งมา แล้วเปิดหน้านี้ใหม่)</span>';
    return list.map(r => {
      const on = _roomOff.has(r.id);
      return `<label style="display:flex;align-items:center;gap:6px;padding:6px 10px;border-radius:9px;cursor:pointer;font-size:12.5px;font-weight:800;color:${on ? '#f59e0b' : 'var(--k-tx2)'};background:${on ? 'color-mix(in srgb,#f59e0b 12%,transparent)' : 'transparent'};border:1px solid ${on ? 'color-mix(in srgb,#f59e0b 45%,transparent)' : 'var(--k-line2)'}">
        <input type="checkbox" ${on ? 'checked' : ''} onchange="window.saRoom('${esc(r.id)}', this.checked)" style="width:15px;height:15px;accent-color:#f59e0b;cursor:pointer">${esc(r.name)}</label>`;
    }).join('');
  }
  window.saRoom = function(id, on) {
    if (on) _roomOff.add(id); else _roomOff.delete(id);
    save();
  };

  let _saving = Promise.resolve();
  const botList = () => _all ? [ ...new Set(_users.map(u => String(u.username).toLowerCase()).concat([ ..._exempt ])) ] : [ ..._exempt ];
  window.saToggle = function(name, on) {
    if (on) _exempt.add(name); else _exempt.delete(name);
    save();
  };
  window.saAll = function(on) {
    _all = !!on;
    save();
  };
  function save() {
    render();
    _saving = _saving.then(async () => {
      const { error } = await appDB.from('settings').upsert([{ key: KEY, value: JSON.stringify(botList().sort()) }, { key: UI_KEY, value: JSON.stringify({ all: _all, pick: [..._exempt].sort() }) }, { key: ROOM_KEY, value: JSON.stringify([ ..._roomOff ].sort()) }]);
      if (error) throw error;
    }).catch(e => {
      console.error('[StreamAlert] save:', e);
      Swal.fire({ icon: 'error', title: 'บันทึกไม่สำเร็จ', text: String(e.message || e), background: '#1e293b', color: '#fff' });
      load();
    });
  }
  window.saSearch = function(v) {
    _q = v || '';
    clearTimeout(window._saT);
    window._saT = setTimeout(render, 150);
  };
  window.saOnlyExempt = function(v) { _onlyExempt = !!v; render(); };
})();
