// หน้า แจ้งไฟดับ / เน็ตล่ม ทาง SMS — เปิด/ปิดระบบ, ประวัติใครแจ้งอะไร, เบอร์พนักงาน, ตั้งค่า Telegram/Twilio
const SA_CFG_KEY = 'sms_alert_config';

const SA_DEFAULT_KEYWORDS = [ {
  event: 'ไฟดับ',
  match: [ 'ไฟดับ', 'power', 'pwr', '1' ]
}, {
  event: 'เน็ตล่ม',
  match: [ 'เน็ตล่ม', 'เน็ตหลุด', 'net', 'internet', '2' ]
}, {
  event: 'กลับมาแล้ว',
  match: [ 'กลับมาแล้ว', 'กลับมา', 'ok', 'back', '3' ]
} ];

let saConfig = {};
let saLogs = [];
let saContacts = [];
let saUsers = [];

const _saEsc = v => String(v == null ? '' : v).replace(/[&<>"']/g, (c => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}[c])));

const _saCan = p => typeof window.canPerm === 'function' && (window.canPerm(p) || window.canPerm('admin'));

const _saMe = () => window.currentUser && window.currentUser.username || 'system';

function _saToast(icon, title) {
  if (typeof Swal === 'undefined') return alert(title);
  Swal.fire({
    toast: true,
    position: 'top-end',
    icon: icon,
    title: title,
    showConfirmButton: false,
    timer: 2200,
    timerProgressBar: true
  });
}

function _saFmtTime(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return '-';
  const p = n => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function _saEventPill(row) {
  const ev = row.event || '';
  let cls = 'ev-other', icon = 'sms';
  if (row.kind === 'call') { cls = 'ev-call'; icon = 'call'; }
  else if (ev.includes('ไฟดับ')) { cls = 'ev-power'; icon = 'bolt'; }
  else if (ev.includes('เน็ต')) { cls = 'ev-net'; icon = 'wifi_off'; }
  else if (ev.includes('กลับมา')) { cls = 'ev-back'; icon = 'check_circle'; }
  else if (ev.includes('ไม่รู้จัก') || ev.includes('ถูกปิด')) { cls = 'ev-unknown'; icon = 'help'; }
  return `<span class="sa-pill ${cls}"><span class="material-icons">${icon}</span>${_saEsc(ev || 'อื่นๆ')}</span>`;
}

/* ---------- แท็บ ---------- */
window.saTab = function(tab) {
  const valid = [ 'logs', 'contacts', 'settings' ];
  if (!valid.includes(tab)) tab = 'logs';
  if (tab === 'contacts' && !_saCan('sms_alert_contacts')) tab = 'logs';
  if (tab === 'settings' && !_saCan('sms_alert_settings')) tab = 'logs';
  try { sessionStorage.setItem('sa_tab', tab); } catch (e) {}
  document.querySelectorAll('#smsApp .sa-tabs button').forEach((b => b.classList.toggle('on', b.dataset.sa === tab)));
  document.querySelectorAll('#smsApp [data-sa-sec]').forEach((el => {
    el.style.display = el.dataset.saSec === tab ? '' : 'none';
  }));
};

/* ---------- ค่าตั้งค่า ---------- */
async function _saReadConfig() {
  const { data, error } = await appDB.from('settings').select('value').eq('key', SA_CFG_KEY).maybeSingle();
  if (error) throw error;
  let cfg = {};
  try { cfg = data && data.value ? JSON.parse(data.value) : {}; } catch (e) { cfg = {}; }
  if (!Array.isArray(cfg.keywords) || !cfg.keywords.length) cfg.keywords = JSON.parse(JSON.stringify(SA_DEFAULT_KEYWORDS));
  return cfg;
}

async function _saWriteConfig(cfg) {
  if (typeof window.clearSettingCache === 'function') window.clearSettingCache(SA_CFG_KEY);
  const { error } = await appDB.from('settings').upsert([ { key: SA_CFG_KEY, value: JSON.stringify(cfg) } ]);
  if (error) throw error;
}

function _saApplySwitch() {
  const w = document.getElementById('saSwitchWrap');
  const l = document.getElementById('saSwitchLbl');
  if (!w) return;
  const on = !!saConfig.enabled;
  w.classList.toggle('on', on);
  w.classList.toggle('sa-hidden', !_saCan('sms_alert_toggle'));
  if (l) l.textContent = on ? 'ระบบเปิดอยู่' : 'ระบบปิดอยู่';
  const st = document.getElementById('saStatLine');
  if (st) {
    const num = saConfig.twilio_number ? `เบอร์รับแจ้ง <b>${_saEsc(saConfig.twilio_number)}</b>` : 'ยังไม่ได้ตั้งเบอร์ Twilio';
    const tg = saConfig.tg_token && saConfig.tg_chat_id ? 'Telegram <b>พร้อม</b>' : 'Telegram <b style="color:#fb7185">ยังไม่ตั้งค่า</b>';
    st.innerHTML = `${on ? '<b style="color:#10b981">● เปิดรับแจ้ง</b>' : '<b style="color:#fb7185">● ปิดรับแจ้ง</b>'} · ${num} · ${tg}`;
  }
}

window.saToggleEnabled = async function() {
  if (!_saCan('sms_alert_toggle')) return _saToast('error', 'ไม่มีสิทธิ์เปิด/ปิดระบบ');
  const w = document.getElementById('saSwitchWrap');
  const next = !saConfig.enabled;
  if (next && (!saConfig.tg_token || !saConfig.tg_chat_id)) {
    const r = await Swal.fire({
      icon: 'warning',
      title: 'ยังไม่ได้ตั้งค่า Telegram',
      text: 'เปิดระบบได้ แต่จะไม่มีการแจ้งเตือนจนกว่าจะใส่ Bot Token และ Chat ID ในแท็บตั้งค่า เปิดเลยไหม?',
      showCancelButton: true,
      confirmButtonText: 'เปิดเลย',
      cancelButtonText: 'ยกเลิก'
    });
    if (!r.isConfirmed) return;
  }
  w && w.classList.add('busy');
  try {
    saConfig.enabled = next;
    await _saWriteConfig(saConfig);
    _saApplySwitch();
    _saToast('success', next ? 'เปิดระบบรับแจ้งแล้ว' : 'ปิดระบบรับแจ้งแล้ว');
    try {
      await appDB.from('system_logs').insert([ {
        action_type: 'แจ้งไฟดับ SMS',
        performed_by: _saMe(),
        target_details: next ? 'เปิดระบบรับแจ้ง' : 'ปิดระบบรับแจ้ง'
      } ]);
    } catch (e) {}
  } catch (e) {
    saConfig.enabled = !next;
    _saToast('error', 'บันทึกไม่สำเร็จ: ' + (e.message || e));
  } finally {
    w && w.classList.remove('busy');
  }
};

/* ---------- ประวัติแจ้ง ---------- */
window.saLoadLogs = async function() {
  const body = document.getElementById('saLogBody');
  if (!body) return;
  const days = parseInt(document.getElementById('saLogRange')?.value || '7', 10);
  try {
    let q = appDB.from('sms_alert_logs').select('*').order('created_at', { ascending: false }).limit(500);
    if (days > 0) {
      const since = new Date(Date.now() - days * 864e5);
      since.setHours(0, 0, 0, 0);
      q = q.gte('created_at', since.toISOString());
    }
    const { data, error } = await q;
    if (error) throw error;
    saLogs = data || [];
    saRenderLogs();
  } catch (e) {
    body.innerHTML = `<tr><td colspan="7" class="sa-empty"><span class="material-icons" style="color:#fb7185">error</span>โหลดไม่สำเร็จ: ${_saEsc(e.message || e)}<br><span class="sa-note">ถ้ายังไม่ได้สร้างตาราง ให้รัน sql/sms_alert.sql ใน Supabase ก่อน</span></td></tr>`;
  }
};

window.saRenderLogs = function() {
  const body = document.getElementById('saLogBody');
  if (!body) return;
  const q = (document.getElementById('saLogSearch')?.value || '').trim().toLowerCase();
  const rows = q ? saLogs.filter((r => [ r.username, r.from_phone, r.body, r.event ].some((v => String(v || '').toLowerCase().includes(q))))) : saLogs;
  const todayKey = new Date().toDateString();
  let today = 0, unack = 0, fail = 0;
  saLogs.forEach((r => {
    if (new Date(r.created_at).toDateString() === todayKey) today++;
    if (!r.ack_at && r.username && !(r.event || '').includes('กลับมา')) unack++;
    if (!r.tg_sent && r.username) fail++;
  }));
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  set('saStatToday', today); set('saStatUnack', unack); set('saStatFail', fail); set('saTabLogsCount', saLogs.length || '');
  if (!rows.length) {
    body.innerHTML = `<tr><td colspan="7" class="sa-empty"><span class="material-icons">inbox</span>ยังไม่มีรายการแจ้ง</td></tr>`;
    return;
  }
  const canAck = _saCan('sms_alert_ack');
  body.innerHTML = rows.map((r => {
    const isAlert = r.username && !r.ack_at && !(r.event || '').includes('กลับมา');
    const tg = r.tg_sent ? `<span class="sa-pill ok"><span class="material-icons">done</span>ส่งแล้ว</span>` : `<span class="sa-pill bad" title="${_saEsc(r.tg_error || '')}"><span class="material-icons">close</span>ไม่ส่ง</span>`;
    const ack = r.ack_at ? `<span class="sa-note">${_saEsc(r.ack_by || '')}<br>${_saFmtTime(r.ack_at)}</span>` : (isAlert && canAck ? `<button class="sa-btn sm" onclick="saAck(${r.id})"><span class="material-icons">task_alt</span>รับทราบ</button>` : '<span class="sa-note">-</span>');
    return `<tr class="${isAlert ? 'unack' : ''}" data-id="${r.id}">
      <td>${_saFmtTime(r.created_at)}</td>
      <td><b style="color:var(--k-tx-strong)">${_saEsc(r.username || '')}</b>${r.username ? '' : '<span class="sa-note">เบอร์ไม่รู้จัก</span>'}</td>
      <td>${_saEventPill(r)}</td>
      <td style="max-width:320px;white-space:pre-wrap;word-break:break-word">${_saEsc(r.kind === 'call' ? '(โทรเข้า)' : r.body || '')}</td>
      <td><code class="sa-code">${_saEsc(r.from_phone || '')}</code></td>
      <td>${tg}</td>
      <td>${ack}</td>
    </tr>`;
  })).join('');
};

window.saAck = async function(id) {
  if (!_saCan('sms_alert_ack')) return _saToast('error', 'ไม่มีสิทธิ์รับทราบ');
  try {
    const { error } = await appDB.from('sms_alert_logs').update({ ack_by: _saMe(), ack_at: new Date().toISOString() }).eq('id', id);
    if (error) throw error;
    const r = saLogs.find((x => x.id === id));
    if (r) { r.ack_by = _saMe(); r.ack_at = new Date().toISOString(); }
    saRenderLogs();
  } catch (e) {
    _saToast('error', 'บันทึกไม่สำเร็จ: ' + (e.message || e));
  }
};

/* ---------- เบอร์พนักงาน ---------- */
window.saLoadContacts = async function() {
  const body = document.getElementById('saContactBody');
  if (!body) return;
  try {
    const { data, error } = await appDB.from('sms_alert_contacts').select('*').order('username');
    if (error) throw error;
    saContacts = data || [];
    saRenderContacts();
  } catch (e) {
    body.innerHTML = `<tr><td colspan="5" class="sa-empty">โหลดไม่สำเร็จ: ${_saEsc(e.message || e)}</td></tr>`;
  }
};

window.saRenderContacts = function() {
  const body = document.getElementById('saContactBody');
  if (!body) return;
  const cnt = document.getElementById('saTabContactsCount');
  if (cnt) cnt.textContent = saContacts.length || '';
  if (!saContacts.length) {
    body.innerHTML = `<tr><td colspan="5" class="sa-empty"><span class="material-icons">contact_phone</span>ยังไม่มีเบอร์พนักงาน — เพิ่มด้านบน</td></tr>`;
    return;
  }
  body.innerHTML = saContacts.map((c => `<tr>
    <td><b style="color:var(--k-tx-strong)">${_saEsc(c.username)}</b></td>
    <td><code class="sa-code">${_saEsc(c.phone)}</code></td>
    <td>${_saEsc(c.note || '')}</td>
    <td>${c.active !== false ? '<span class="sa-pill ok"><span class="material-icons">check</span>เปิด</span>' : '<span class="sa-pill bad"><span class="material-icons">block</span>ปิด</span>'}</td>
    <td class="flex gap-1 flex-wrap">
      <button class="sa-btn sm" onclick="saEditContact(${c.id})" title="แก้ไข"><span class="material-icons">edit</span></button>
      <button class="sa-btn sm" onclick="saToggleContact(${c.id})" title="${c.active !== false ? 'ปิดรับแจ้งจากเบอร์นี้' : 'เปิดรับแจ้ง'}"><span class="material-icons">${c.active !== false ? 'pause' : 'play_arrow'}</span></button>
      <button class="sa-btn sm danger" onclick="saDeleteContact(${c.id})" title="ลบ"><span class="material-icons">delete</span></button>
    </td>
  </tr>`)).join('');
};

async function _saFillUserSelect() {
  const sel = document.getElementById('saCtUser');
  if (!sel) return;
  try {
    saUsers = typeof window.getUsersCached === 'function' ? await window.getUsersCached() : [];
  } catch (e) { saUsers = []; }
  const names = [ ...new Set((saUsers || []).map((u => u.username)).filter(Boolean)) ].sort((a, b) => a.localeCompare(b, 'th'));
  sel.innerHTML = '<option value="">— เลือกพนักงาน —</option>' + names.map((n => `<option value="${_saEsc(n)}">${_saEsc(n)}</option>`)).join('');
}

window.saResetContactForm = function() {
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
  set('saCtId', ''); set('saCtUser', ''); set('saCtPhone', ''); set('saCtNote', '');
};

window.saEditContact = function(id) {
  const c = saContacts.find((x => x.id === id));
  if (!c) return;
  const sel = document.getElementById('saCtUser');
  if (sel && ![ ...sel.options ].some((o => o.value === c.username))) sel.add(new Option(c.username, c.username));
  document.getElementById('saCtId').value = c.id;
  document.getElementById('saCtUser').value = c.username;
  document.getElementById('saCtPhone').value = c.phone;
  document.getElementById('saCtNote').value = c.note || '';
  saTab('contacts');
  document.getElementById('saContactFormCard')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
};

function _saNormPhone(p) {
  let s = String(p || '').replace(/[\s\-()]/g, '');
  if (/^00\d+$/.test(s)) s = '+' + s.slice(2);
  return s;
}

window.saSaveContact = async function() {
  if (!_saCan('sms_alert_contacts')) return _saToast('error', 'ไม่มีสิทธิ์จัดการเบอร์');
  const id = document.getElementById('saCtId').value;
  const username = document.getElementById('saCtUser').value.trim();
  const phone = _saNormPhone(document.getElementById('saCtPhone').value);
  const note = document.getElementById('saCtNote').value.trim();
  if (!username) return _saToast('warning', 'เลือกพนักงานก่อน');
  if (!/^\+[1-9]\d{6,14}$/.test(phone)) return _saToast('warning', 'เบอร์ต้องขึ้นต้นด้วย + และรหัสประเทศ เช่น +639171234567');
  try {
    const row = { username, phone, note };
    let res;
    if (id) res = await appDB.from('sms_alert_contacts').update(row).eq('id', id);
    else res = await appDB.from('sms_alert_contacts').insert([ { ...row, created_by: _saMe() } ]);
    if (res.error) throw res.error;
    _saToast('success', id ? 'แก้ไขแล้ว' : 'เพิ่มเบอร์แล้ว');
    saResetContactForm();
    await saLoadContacts();
  } catch (e) {
    _saToast('error', /duplicate|unique/i.test(e.message || '') ? 'เบอร์นี้มีอยู่แล้ว' : 'บันทึกไม่สำเร็จ: ' + (e.message || e));
  }
};

window.saToggleContact = async function(id) {
  if (!_saCan('sms_alert_contacts')) return _saToast('error', 'ไม่มีสิทธิ์จัดการเบอร์');
  const c = saContacts.find((x => x.id === id));
  if (!c) return;
  try {
    const { error } = await appDB.from('sms_alert_contacts').update({ active: c.active === false }).eq('id', id);
    if (error) throw error;
    await saLoadContacts();
  } catch (e) {
    _saToast('error', 'บันทึกไม่สำเร็จ: ' + (e.message || e));
  }
};

window.saDeleteContact = async function(id) {
  if (!_saCan('sms_alert_contacts')) return _saToast('error', 'ไม่มีสิทธิ์จัดการเบอร์');
  const c = saContacts.find((x => x.id === id));
  if (!c) return;
  const r = await Swal.fire({ icon: 'warning', title: `ลบเบอร์ของ ${c.username}?`, text: c.phone, showCancelButton: true, confirmButtonText: 'ลบ', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#ef4444' });
  if (!r.isConfirmed) return;
  try {
    const { error } = await appDB.from('sms_alert_contacts').delete().eq('id', id);
    if (error) throw error;
    await saLoadContacts();
  } catch (e) {
    _saToast('error', 'ลบไม่สำเร็จ: ' + (e.message || e));
  }
};

/* ---------- ตั้งค่า ---------- */
function _saFillSettings() {
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = v || ''; };
  set('saCfgTgToken', saConfig.tg_token);
  set('saCfgTgChat', saConfig.tg_chat_id);
  set('saCfgTwilioNumber', saConfig.twilio_number);
  set('saCfgCallEvent', saConfig.call_event || 'ไฟดับ');
  const cb = document.getElementById('saCfgAcceptUnknown');
  if (cb) cb.checked = !!saConfig.accept_unknown;
  const base = (typeof DB_URL !== 'undefined' ? DB_URL : '') + '/functions/v1/sms-alert';
  const w1 = document.getElementById('saWebhookSms'), w2 = document.getElementById('saWebhookVoice');
  if (w1) w1.textContent = base;
  if (w2) w2.textContent = base + '?voice=1';
  const list = document.getElementById('saKwList');
  if (list) {
    list.innerHTML = '';
    (saConfig.keywords || []).forEach((k => saAddKeywordRow(k.event, (k.match || []).join(', '))));
  }
}

window.saAddKeywordRow = function(event = '', match = '') {
  const list = document.getElementById('saKwList');
  if (!list) return;
  const row = document.createElement('div');
  row.className = 'sa-kw';
  row.innerHTML = `<input type="text" class="kw-ev" placeholder="ชื่อเหตุ" value="${_saEsc(event)}"><input type="text" class="kw-m" placeholder="คำที่ตรง เช่น ไฟดับ, power, 1" value="${_saEsc(match)}"><button class="sa-btn sm danger" onclick="this.parentNode.remove()" title="ลบ"><span class="material-icons">delete</span></button>`;
  list.appendChild(row);
};

window.saSaveConfig = async function() {
  if (!_saCan('sms_alert_settings')) return _saToast('error', 'ไม่มีสิทธิ์ตั้งค่า');
  const keywords = [ ...document.querySelectorAll('#saKwList .sa-kw') ].map((r => ({
    event: r.querySelector('.kw-ev').value.trim(),
    match: r.querySelector('.kw-m').value.split(',').map((s => s.trim())).filter(Boolean)
  }))).filter((k => k.event && k.match.length));
  const next = {
    ...saConfig,
    tg_token: document.getElementById('saCfgTgToken').value.trim(),
    tg_chat_id: document.getElementById('saCfgTgChat').value.trim(),
    twilio_number: _saNormPhone(document.getElementById('saCfgTwilioNumber').value),
    accept_unknown: !!document.getElementById('saCfgAcceptUnknown').checked,
    call_event: (document.getElementById('saCfgCallEvent').value || '').trim() || 'ไฟดับ',
    keywords: keywords.length ? keywords : JSON.parse(JSON.stringify(SA_DEFAULT_KEYWORDS))
  };
  try {
    await _saWriteConfig(next);
    saConfig = next;
    _saApplySwitch();
    _saToast('success', 'บันทึกการตั้งค่าแล้ว');
    try {
      await appDB.from('system_logs').insert([ { action_type: 'แจ้งไฟดับ SMS', performed_by: _saMe(), target_details: 'แก้ไขการตั้งค่า Telegram/Twilio/คำตีความ' } ]);
    } catch (e) {}
  } catch (e) {
    _saToast('error', 'บันทึกไม่สำเร็จ: ' + (e.message || e));
  }
};

window.saTestTelegram = async function() {
  const token = document.getElementById('saCfgTgToken').value.trim();
  const chat = document.getElementById('saCfgTgChat').value.trim();
  const out = document.getElementById('saTgTestResult');
  if (!token || !chat) { out.textContent = 'ใส่ Token และ Chat ID ก่อน'; return; }
  out.textContent = 'กำลังส่ง…';
  try {
    const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chat, text: `✅ ทดสอบระบบแจ้งไฟดับ SMS จากหลังบ้าน K36 โดย ${_saMe()}` })
    });
    const j = await r.json();
    if (!j.ok) throw new Error(j.description || 'ส่งไม่สำเร็จ');
    out.innerHTML = '<b style="color:#10b981">ส่งสำเร็จ — เช็ก Telegram ได้เลย</b>';
  } catch (e) {
    out.innerHTML = `<b style="color:#fb7185">${_saEsc(e.message || e)}</b>`;
  }
};

/* ---------- Realtime ---------- */
window.subscribeSmsAlertChanges = function() {
  if (typeof appDB === 'undefined' || !appDB) return;
  const ch = appDB.channel('sms-alert-updates')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'sms_alert_logs' }, (payload => {
      if (window._currentPageName !== 'sms_alert' || !payload.new) return;
      saLogs.unshift(payload.new);
      saRenderLogs();
      const tr = document.querySelector(`#saLogBody tr[data-id="${payload.new.id}"]`);
      if (tr) tr.classList.add('new-row');
      if (payload.new.username && !(payload.new.event || '').includes('กลับมา')) _saToast('warning', `${payload.new.username}: ${payload.new.event || 'แจ้งเหตุ'}`);
    }))
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'sms_alert_logs' }, (payload => {
      if (window._currentPageName !== 'sms_alert' || !payload.new) return;
      const i = saLogs.findIndex((x => x.id === payload.new.id));
      if (i >= 0) { saLogs[i] = payload.new; saRenderLogs(); }
    }))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'settings', filter: `key=eq.${SA_CFG_KEY}` }, (payload => {
      if (window._currentPageName !== 'sms_alert') return;
      try {
        const v = payload.new && payload.new.value;
        if (v) { saConfig = { ...saConfig, ...JSON.parse(v) }; _saApplySwitch(); }
      } catch (e) {}
    }))
    .subscribe();
  if (typeof window.registerPageSubscription === 'function') window.registerPageSubscription(ch);
};

/* ---------- เริ่มหน้า ---------- */
window.initSmsAlert = async function() {
  if (!document.getElementById('smsApp')) return;
  // ซ่อนแท็บตามสิทธิ์
  const tc = document.getElementById('saTabContactsBtn'), ts = document.getElementById('saTabSettingsBtn');
  if (tc) tc.classList.toggle('sa-hidden', !_saCan('sms_alert_contacts'));
  if (ts) ts.classList.toggle('sa-hidden', !_saCan('sms_alert_settings'));
  const fc = document.getElementById('saContactFormCard');
  if (fc) fc.classList.toggle('sa-hidden', !_saCan('sms_alert_contacts'));
  let savedTab = 'logs';
  try { savedTab = sessionStorage.getItem('sa_tab') || 'logs'; } catch (e) {}
  saTab(savedTab);
  try {
    saConfig = await _saReadConfig();
  } catch (e) {
    saConfig = { keywords: JSON.parse(JSON.stringify(SA_DEFAULT_KEYWORDS)) };
  }
  _saApplySwitch();
  _saFillSettings();
  await Promise.all([ saLoadLogs(), _saCan('sms_alert_contacts') ? Promise.all([ _saFillUserSelect(), saLoadContacts() ]) : Promise.resolve() ]);
};
