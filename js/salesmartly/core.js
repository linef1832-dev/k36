// =====================================================================
//  หน้า "จัดการ SaleSmartly" — คุมบอทกระจายแชท (Edge Function salesmartly-dispatch)
//  หน้านี้ไม่อ่าน/เขียนตาราง ss_* ตรง ๆ · ทุกอย่างผ่าน Edge Function พร้อม x-k36-token
//  (ฝั่งฟังก์ชันตรวจสิทธิ์ salesmartly หรือ admin_settings เอง)
//  ข้อมูลที่บอทใช้: ตารางหน้าที่ AM/AMQL ของกะปัจจุบัน + BOTLINK (break_logs) + วันลา + สถานะออนไลน์ SaleSmartly
// =====================================================================
(function() {
  const FN = () => `${DB_URL}/functions/v1/salesmartly-dispatch`;
  const $ = id => document.getElementById(id);
  const esc = v => window.escapeHtml(v == null ? '' : v);
  const S = window._ss = window._ss || { tab: 'overview', data: null, busy: false, aiToken: '' };

  const WHY = { '': 'พร้อมรับ', break: 'พัก', offline: 'ออฟไลน์', no_account: 'ยังไม่มีบัญชี', leave: 'ลา', not_test_user: 'ไม่อยู่ในรายชื่อทดสอบ' };
  const TIER = { staff: 'พนักงาน', mentor: 'พี่เลี้ยง', mentor_group: 'พี่เลี้ยงกลุ่ม', bot: 'บอท' };
  const REASON = {
    new: 'แชทใหม่', unassigned: 'รอมอบหมาย', retry_from_bot: 'ดึงจากบอท', shift_end: 'เลิกกะ / ไม่อยู่ในตาราง',
    leave: 'ลา', moved_web: 'ย้ายเว็บ', away_new_msg: 'ลูกค้าพิมพ์ระหว่างพัก', no_one_available: 'ไม่มีคนรับ',
    away_unanswered: 'ยังไม่ได้ตอบตอนกดพัก', pullback: 'ดึงคืนหลังกลับจากพัก'
  };
  const ONLINE = { 0: 'ออฟไลน์', 1: 'ออนไลน์', 2: 'ยุ่ง' };
  const toast = (icon, title) => Swal.fire({ toast: true, position: 'top-end', icon: icon, title: esc(title), showConfirmButton: false, timer: 2600 });
  const tm = s => { if (!s) return '-'; const d = new Date(s); return isNaN(d) ? '-' : d.toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); };
  const ago = s => { if (!s) return '-'; const m = Math.round((Date.now() - new Date(s)) / 6e4); return m < 1 ? 'เมื่อกี้' : m < 60 ? `${m} นาทีก่อน` : `${Math.round(m / 60)} ชม.ก่อน`; };

  async function call(op, body) {
    const tok = typeof window.k36Token === 'function' ? window.k36Token() : '';
    const res = await fetch(`${FN()}?a=admin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-k36-token': tok },
      body: JSON.stringify(Object.assign({ op: op }, body || {}))
    });
    const j = await res.json().catch((() => null));
    if (!j || !j.ok) throw new Error((j && j.error) || `HTTP ${res.status}`);
    return j;
  }

  const cacheKey = () => 'k36_ss_' + String(typeof window.k36Token === 'function' && window.k36Token() || '').slice(-12);
  window.initSalesmartly = async function() {
    if (!S.data) try { S.data = JSON.parse(sessionStorage.getItem(cacheKey()) || 'null'); } catch (e) {}
    if (S.data) {
      S.stale = true;
      render();
      if ($('ssSub')) $('ssSub').insertAdjacentHTML('beforeend', ' · <span class="ss-note">กำลังอัปเดต…</span>');
    }
    await window.ssReload();
    // อัปเดตหน้าสถานะเองทุก 60 วิ ขณะเปิดแท็บสถานะ/ประวัติ (ปิดเองตอนออกจากหน้า)
    if (typeof window.registerPageInterval === 'function') {
      window.registerPageInterval(setInterval((() => {
        if (document.hidden || !$('ssPage') || S.busy) return;
        if (S.tab === 'overview' || S.tab === 'history') window.ssReload();
      }), 60e3));
    }
  };
  window.ssReload = async function() {
    try {
      S.data = await call('status');
      S.stale = false;
      try { sessionStorage.setItem(cacheKey(), JSON.stringify(S.data)); } catch (e) {}
    } catch (e) {
      S.data = null;
      try { sessionStorage.removeItem(cacheKey()); } catch (e) {}
      $('ssBody') && ($('ssBody').innerHTML = `<div class="ss-card"><div class="ss-alert"><span class="material-icons">error</span><div>โหลดไม่ได้: ${esc(e.message)}<br><span class="ss-note">ต้องมีสิทธิ์ "เข้าหน้าจัดการ SaleSmartly" หรือ "ตั้งค่าระบบ" และต้องล็อกอินใหม่ถ้าเพิ่งได้สิทธิ์</span></div></div></div>`);
      return;
    }
    render();
  };
  window.ssTab = function(t) { S.tab = t; render(); };

  function render() {
    const d = S.data;
    if (!d || !$('ssBody')) return;
    const c = d.config || {};
    const waiting = (d.events || []).filter((e => e.kind === 'waiting' && !e.ended_at));
    const offline = (d.events || []).filter((e => e.kind === 'offline_on_duty' && !e.ended_at));
    $('ssSub').innerHTML = `${c.enabled === true ? '<span class="ok-tx">● บอทเปิดอยู่</span>' : '<span class="bad-tx">● บอทปิดอยู่</span>'} · ${c.mode === 'live' ? 'ใช้งานจริง' : 'โหมดทดสอบ'} · ${esc(d.shift || 'นอกเวลากะ')} ${d.workDate ? '(วันทำงาน ' + esc(d.workDate) + ')' : ''}`;
    const tabs = [ [ 'overview', 'dashboard', 'สถานะตอนนี้', waiting.length ], [ 'settings', 'settings', 'ตั้งค่า', 0 ], [ 'channels', 'forum', 'ไลน์ ↔ เว็บ', 0 ], [ 'members', 'badge', 'จับคู่พนักงาน', 0 ], [ 'history', 'history', 'ประวัติ', offline.length ] ];
    $('ssTabs').innerHTML = tabs.map((([k, ic, lb, n]) => `<button class="ss-tab ${S.tab === k ? 'on' : ''}" onclick="ssTab('${k}')"><span class="material-icons">${ic}</span>${lb}${n ? `<span class="ss-badge">${n}</span>` : ''}</button>`)).join('');
    const fn = { overview: overview, settings: settings, channels: channels, members: members, history: history }[S.tab] || overview;
    const a = document.activeElement;
    const keep = a && a.id && $('ssBody').contains(a) ? { id: a.id, s: a.selectionStart, e: a.selectionEnd } : null;
    $('ssBody').innerHTML = fn(d);
    if (keep && $(keep.id)) {
      $(keep.id).focus();
      try { $(keep.id).setSelectionRange(keep.s, keep.e); } catch (e) {}
    }
    if (S.tab === 'history') loadLog();
  }

  // ---------------------------------------------------------------- สถานะตอนนี้
  function overview(d) {
    const c = d.config || {}, h = c.health || {};
    const alerts = [];
    if (!d.secrets.ss_api_token) alerts.push([ 'bad', 'ยังไม่ได้ใส่ API Token (แท็บตั้งค่า)' ]);
    if (!S.stale && c.enabled === true && h.last_tick && Date.now() - new Date(h.last_tick) > 3 * 6e4) alerts.push([ 'bad', `บอทไม่ได้ทำงานมา ${ago(h.last_tick)} — ตรวจงานตั้งเวลา / Edge Function` ]);
    (d.events || []).filter((e => e.kind === 'bot_error' && !e.ended_at)).forEach((e => alerts.push([ 'bad', `บอทผิดพลาด: ${esc((e.detail && e.detail.error) || '')} (${ago(e.last_seen)})` ])));
    const waiting = (d.events || []).filter((e => e.kind === 'waiting' && !e.ended_at));
    if (waiting.length) {
      const by = {};
      waiting.forEach((e => { by[e.web || '-'] = (by[e.web || '-'] || 0) + 1; }));
      alerts.push([ 'warn', `แชทรอคนรับ ${waiting.length} อัน (${Object.entries(by).map((([w, n]) => `${esc(w)} ${n}`)).join(' · ')}) — หัวหน้ากดรับเองใน SaleSmartly เมนู "สมาชิก AI" หรือ "รอมอบหมาย"` ]);
    }
    const kpi = (lb, v, cls) => `<div class="ss-kpi"><span>${lb}</span><b class="${cls || ''}">${v}</b></div>`;
    return `
      ${alerts.map((([k, t]) => `<div class="ss-alert ${k === 'warn' ? 'warn' : ''}"><span class="material-icons">${k === 'warn' ? 'schedule' : 'error'}</span><div>${t}</div></div>`)).join('')}
      <div class="ss-card"><div class="ss-stat">
        ${kpi('บอท', c.enabled === true ? 'เปิด' : 'ปิด', c.enabled === true ? 'ok-tx' : 'bad-tx')}
        ${kpi('โหมด', c.mode === 'live' ? 'ใช้งานจริง' : 'ทดสอบ', c.mode === 'live' ? 'ok-tx' : 'warn-tx')}
        ${kpi('กะตอนนี้', esc(d.shift || 'นอกเวลากะ'))}
        ${kpi('บอททำงานล่าสุด', ago(h.last_tick))}
        ${kpi('Webhook ล่าสุด', d.lastWebhook ? ago(d.lastWebhook.at) + ' (' + esc(d.lastWebhook.src) + ')' : '-')}
        ${kpi('บัญชีบอทกระจายแชท', d.bot ? esc(d.bot.nickname) : 'ยังไม่พบ', d.bot ? 'ok-tx' : 'warn-tx')}
      </div></div>
      <div class="ss-card">
        <h3><span class="material-icons">groups</span>ใครรับแชทได้ตอนนี้ (ตามตารางหน้าที่ ${esc(d.workDate || '')} ${esc(d.shift || '')})<span class="ss-find"><span class="material-icons">search</span><input class="ss-in" id="ssOq" placeholder="ค้นหา ชื่อ / เว็บ / สถานะ" value="${esc(S.oq || '')}" oninput="ssOq(this.value)" autocomplete="off"></span></h3>
        <div class="ss-legend"><span class="ss-chip ok">ชื่อ<i>พร้อมรับ · ยอดรับ</i></span><span class="ss-chip break">ชื่อ<i>พัก</i></span><span class="ss-chip offline">ชื่อ<i>ออฟไลน์</i></span><span class="ss-chip no_account">ชื่อ<i>ยังไม่มีบัญชี</i></span></div>
        <div style="height:10px"></div>
        <div id="ssWebsBox">${websHtml(d)}</div>
      </div>`;
  }

  function websHtml(d) {
    const chByWeb = {};
    (d.channels || []).forEach((x => { if (x.web) (chByWeb[x.web] = chByWeb[x.web] || []).push(x); }));
    const chip = r => `<span class="ss-chip ${r.ok ? 'ok' : esc(r.why)}" title="${esc(WHY[r.why] || r.why)}">${esc(r.name)}<i>${r.onBreak ? esc(r.onBreak) : r.ok ? '' : esc(WHY[r.why] || r.why)}${r.received ? ' · ' + r.received : ''}</i></span>`;
    const isOn = w => (chByWeb[w.web] || []).some((x => x.enabled));
    const state = r => r.ok ? 'พร้อมรับ' : r.onBreak ? 'พัก ' + r.onBreak : WHY[r.why] || r.why;
    const q = String(S.oq || '').trim().toLowerCase();
    const hit = r => !q || r.name.toLowerCase().includes(q) || state(r).toLowerCase().includes(q);
    const webCard = w => {
      const all = !q || w.web.toLowerCase().includes(q);
      const staff = all ? w.staff : w.staff.filter(hit);
      const back = [ ...w.mentor, ...w.group.filter((g => !w.mentor.some((m => m.name === g.name)))) ].filter((r => all || hit(r)));
      if (!all && !staff.length && !back.length) return '';
      const on = isOn(w), chs = chByWeb[w.web] || [];
      const top = Math.max(1, ...w.staff.map((r => r.received || 0)));
      const sum = w.staff.reduce(((a, r) => a + (r.received || 0)), 0);
      const ready = w.staff.filter((r => r.ok)).length;
      const none = staff.filter((r => r.why === 'no_account'));
      const rows = staff.filter((r => r.why !== 'no_account')).map((r => `<div class="ss-pr ${r.ok ? 'ok' : esc(r.why)}${on ? '' : ' plain'}"><b title="${esc(r.name)}">${esc(r.name)}</b>${on ? `<span class="ss-bar"><i style="width:${Math.round((r.received || 0) / top * 100)}%"></i></span><em title="แชทที่บอทส่งให้ในกะนี้">${r.received || 0}</em>` : ''}<span class="ss-st">${esc(state(r))}</span></div>`)).join('');
      return `<div class="ss-live${on ? '' : ' off'}">
        <div class="ss-web-h"><b>${esc(w.web)}</b>${on ? `<span class="ss-pill ${ready ? 'on' : 'off'}">${ready ? `พร้อมรับ ${ready} คน` : 'ไม่มีคนพร้อมรับ'}</span><span class="ss-sum">บอทส่งให้ ${sum.toLocaleString()} แชท</span>` : `<span class="ss-pill off">${chs.length ? 'ปิดอยู่' : 'ยังไม่ผูกไลน์'}</span>`}</div>
        ${rows ? `<div class="ss-prs${on ? '' : ' two'}">${rows}</div>` : none.length || q ? '' : '<div class="ss-note">ไม่มีชื่อพนักงานในตารางหน้าที่กะนี้</div>'}
        ${none.length ? `<div class="ss-noacc"><b>ยังไม่มีบัญชี ${none.length} คน</b> ${esc(none.map((r => r.name)).join(', '))}</div>` : ''}
        ${back.length ? `<div class="ss-tier">พี่เลี้ยงสำรอง${on ? ' (รับเมื่อไม่มีพนักงานว่าง)' : ''}</div><div class="ss-chips">${back.map(chip).join('')}</div>` : ''}
      </div>`;
    };
    const list = d.webs || [];
    if (!list.length) return '<div class="ss-note">ยังไม่มีรายชื่อเว็บ</div>';
    const html = list.filter(isOn).concat(list.filter((w => !isOn(w)))).map(webCard).join('');
    return html ? `<div class="ss-lives">${html}</div>` : '<div class="ss-note">ไม่พบชื่อหรือเว็บที่ค้นหา</div>';
  }
  window.ssOq = function(v) {
    S.oq = v;
    if ($('ssWebsBox') && S.data) $('ssWebsBox').innerHTML = websHtml(S.data);
  };

  // ---------------------------------------------------------------- ตั้งค่า
  function settings(d) {
    const c = d.config || {};
    const base = FN();
    const row = (lab, sub, val) => `<div class="ss-row"><div class="ss-lab">${lab}${sub ? `<small>${sub}</small>` : ''}</div><div class="ss-val">${val}</div></div>`;
    const sec = k => d.secrets[k] ? '<span class="ss-pill on">ใส่แล้ว</span>' : '<span class="ss-pill off">ยังไม่ใส่</span>';
    const copy = (id, v) => `<div class="ss-copy"><input class="ss-in ss-mono" id="${id}" readonly value="${esc(v)}"><button class="ss-btn sm" onclick="ssCopy('${id}')"><span class="material-icons">content_copy</span>คัดลอก</button></div>`;
    return `
      <div class="ss-card">
        <h3><span class="material-icons">power_settings_new</span>การทำงานของบอท</h3>
        ${row('เปิดบอท', 'ปิด = บอทไม่ทำอะไรเลย', `<button class="ss-btn ${c.enabled === true ? 'danger' : 'gold'}" onclick="ssSet('enabled', ${c.enabled === true ? 'false' : 'true'})">${c.enabled === true ? 'ปิดบอท' : 'เปิดบอท'}</button>`)}
        ${row('โหมด', 'ทดสอบ = โยนแชทให้เฉพาะรายชื่อทดสอบ และไม่ย้ายแชทของคนอื่น', `<select class="ss-in" style="max-width:220px" onchange="ssSet('mode', this.value)"><option value="test" ${c.mode !== 'live' ? 'selected' : ''}>ทดสอบ</option><option value="live" ${c.mode === 'live' ? 'selected' : ''}>ใช้งานจริง</option></select>`)}
        ${row('รายชื่อทดสอบ', 'ชื่อตาม K36 คั่นด้วยจุลภาค', `<input class="ss-in" id="ssTestUsers" value="${esc((c.test_users || []).join(', '))}"><button class="ss-btn sm" onclick="ssSaveTestUsers()">บันทึก</button>`)}
        ${row('รับติดกันได้สูงสุด', 'คนที่ตามหลังเพื่อน รับติดกันได้ไม่เกินกี่เคส', `<input class="ss-in" type="number" min="1" max="10" id="ssBurst" style="max-width:100px" value="${esc(c.burst_max || 2)}"><button class="ss-btn sm" onclick="ssSet('burst_max', Math.min(10, Math.max(1, Math.round(+document.getElementById('ssBurst').value) || 2)))">บันทึก</button>`)}
        ${row('กลับจากไปช่วยเว็บอื่น', 'ยอดนำเพื่อน → ได้ 1 แชท ต่อเพื่อนคนละกี่แชท (จนยอดเท่ากัน)', `<input class="ss-in" type="number" min="1" max="10" id="ssRatio" style="max-width:100px" value="${esc(c.support_ratio || 2)}"><button class="ss-btn sm" onclick="ssSet('support_ratio', Math.min(10, Math.max(1, Math.round(+document.getElementById('ssRatio').value) || 2)))">บันทึก</button>`)}
        ${row('กดพัก: โยนแชทที่ยังไม่ได้ตอบ', 'แชทที่ข้อความล่าสุดเป็นของลูกค้า → โยนให้คนอื่น · หักยอดคนกดพัก', `<button class="ss-btn" onclick="ssSet('break_unanswered_on', ${c.break_unanswered_on === false ? 'true' : 'false'})">${c.break_unanswered_on === false ? 'ปิดอยู่ — กดเพื่อเปิด' : 'เปิดอยู่ — กดเพื่อปิด'}</button>`)}
        ${row('รอก่อนโยน (นาที) แยกตามกิจกรรม', '0 = โยนทันทีที่กดพัก · ชื่อกิจกรรมตาม BOTLINK', `<div class="ss-copy">${Object.entries(Object.assign({ 'ปวดหนัก': 0, 'กินข้าว': 0, 'ปวดน้อย': 3 }, c.break_unanswered || {})).map((([k, v]) => `<label class="ss-note" style="display:flex;gap:4px;align-items:center">${esc(k)}<input class="ss-in ss-bw" data-k="${esc(k)}" type="number" min="0" max="120" style="max-width:70px" value="${esc(v)}"></label>`)).join('')}<button class="ss-btn sm" onclick="ssSaveBreakWait()">บันทึก</button></div>`)}
        ${row('แจ้งใน Discord (ผ่าน BOTLINK)', 'ตอบใต้ข้อความ "ไป..." ของคนที่กดพัก ว่าแชทที่ยังไม่ได้ตอบถูกโยนให้ใคร', `<button class="ss-btn" onclick="ssSet('break_notice_on', ${c.break_notice_on === false ? 'true' : 'false'})">${c.break_notice_on === false ? 'ปิดอยู่ — กดเพื่อเปิด' : 'เปิดอยู่ — กดเพื่อปิด'}</button>`)}
        ${row('กลับจากพัก: ดึงแชทคืน', 'ดึงคืนแชทที่ถูกโยนตอนพัก ที่คนรับยังไม่ได้ตอบ จนยอดใกล้เท่ากัน', `<button class="ss-btn" onclick="ssSet('pullback_on', ${c.pullback_on === false ? 'true' : 'false'})">${c.pullback_on === false ? 'ปิดอยู่ — กดเพื่อเปิด' : 'เปิดอยู่ — กดเพื่อปิด'}</button>`)}
        ${row('โยนแชทค้างอัตโนมัติ', 'เลิกกะ / ลา / ถูกเอาออกจากตาราง / ย้ายเว็บ', `<button class="ss-btn" onclick="ssSet('handover', ${c.handover === false ? 'true' : 'false'})">${c.handover === false ? 'ปิดอยู่ — กดเพื่อเปิด' : 'เปิดอยู่ — กดเพื่อปิด'}</button>`)}
      </div>
      <div class="ss-card">
        <h3><span class="material-icons">key</span>การเชื่อมต่อ SaleSmartly</h3>
        ${row('Project ID', 'รหัส Workspace', `<input class="ss-in" id="ssProject" style="max-width:200px" value="${esc(c.project_id || '')}"><button class="ss-btn sm" onclick="ssSet('project_id', document.getElementById('ssProject').value.trim())">บันทึก</button>`)}
        ${row('API Token ' + sec('ss_api_token'), 'ตั้งค่า → นักพัฒนา → OpenAPI · ค่าไม่แสดงกลับมาหลังบันทึก', `<input class="ss-in ss-mono" type="password" id="ssApiToken" placeholder="วาง API Token" autocomplete="off"><button class="ss-btn sm gold" onclick="ssSecret('ss_api_token','ssApiToken')">บันทึก</button>`)}
        ${row('โทเค็น Webhook ' + sec('ss_webhook_token'), 'ตั้งค่า → นักพัฒนา → Webhook → โทเค็น Webhook', `<input class="ss-in ss-mono" type="password" id="ssHookToken" placeholder="วางโทเค็น Webhook" autocomplete="off"><button class="ss-btn sm gold" onclick="ssSecret('ss_webhook_token','ssHookToken')">บันทึก</button>`)}
        ${row('ดึงรายชื่อจาก SaleSmartly', 'สมาชิก + ไลน์ (บอทดึงสมาชิกเองทุกนาทีตอนเปิดอยู่)', `<button class="ss-btn" onclick="ssSync()"><span class="material-icons">sync</span>ดึงตอนนี้</button>`)}
      </div>
      <div class="ss-card">
        <h3><span class="material-icons">link</span>ลิงก์สำหรับใส่ใน SaleSmartly</h3>
        ${row('Webhook ของโปรเจกต์', 'ตั้งค่า → นักพัฒนา → Webhook → ที่อยู่สำหรับพุช · เลือก "รับเฉพาะข้อความผู้ติดต่อ" + ติ๊ก LINE', copy('ssUrlHook', base + '?a=hook'))}
        ${row('พนักงาน AI "บอทกระจายแชท"', 'ทีม → เพิ่มสมาชิก → สมาชิก AI → Webhooks แบบกำหนดเอง → ช่องรับข้อความ', copy('ssUrlAi', base + '?a=ai'))}
        ${row('โทเค็นพนักงาน AI ' + sec('ss_ai_token'), 'ใส่ในช่อง access token ของพนักงาน AI · สร้างใหม่แล้วตัวเก่าใช้ไม่ได้', S.aiToken ? copy('ssAiTok', S.aiToken) + '<div class="ss-note bad-tx">คัดลอกตอนนี้ — ปิดหน้าแล้วจะไม่แสดงอีก</div>' : `<button class="ss-btn" onclick="ssGenAi()"><span class="material-icons">vpn_key</span>สร้างโทเค็น</button>`)}
      </div>
      <div class="ss-card">
        <h3><span class="material-icons">science</span>ทดสอบ</h3>
        ${row('จำลอง (ไม่โยนจริง)', 'ดูว่าตอนนี้บอทจะโยนแชทไหนให้ใคร', `<button class="ss-btn" onclick="ssRun(true)"><span class="material-icons">visibility</span>จำลอง</button>`)}
        ${row('สั่งทำงานทันที', 'โยนจริงรอบเดียว (บอทต้องเปิดอยู่)', `<button class="ss-btn gold" onclick="ssRun(false)"><span class="material-icons">play_arrow</span>ทำงานเลย</button>`)}
        ${row('Webhook ล่าสุด', 'ดูข้อมูลที่ SaleSmartly ส่งมา', `<button class="ss-btn" onclick="ssInbox()"><span class="material-icons">inbox</span>ดู 20 รายการ</button>`)}
        <div id="ssRunOut"></div>
      </div>`;
  }

  // ---------------------------------------------------------------- ไลน์ ↔ เว็บ
  function channels(d) {
    const webs = (d.webs || []).map((w => w.web));
    const rows = (d.channels || []).map((c => `<tr>
      <td><b>${esc(c.name)}</b><div class="ss-note ss-mono">${esc(c.channel_id)}</div></td>
      <td><select class="ss-in" style="max-width:160px" onchange="ssChan(${Number(c.channel_id)}, this.value, ${c.enabled ? 'true' : 'false'})"><option value="">— ไม่ผูก —</option>${webs.map((w => `<option ${c.web === w ? 'selected' : ''}>${esc(w)}</option>`)).join('')}</select></td>
      <td><button class="ss-btn sm ${c.enabled ? 'danger' : 'gold'}" ${c.web ? '' : 'disabled'} onclick="ssChan(${Number(c.channel_id)}, ${JSON.stringify(c.web || '').replace(/"/g, '&quot;')}, ${c.enabled ? 'false' : 'true'})">${c.enabled ? 'ปิดบอทไลน์นี้' : 'ให้บอทดูแล'}</button></td>
    </tr>`)).join('');
    return `<div class="ss-card">
      <h3><span class="material-icons">forum</span>ไลน์ใน SaleSmartly ↔ เว็บใน K36</h3>
      <div class="ss-note">บอทจะยุ่งเฉพาะไลน์ที่ "ให้บอทดูแล" · ไลน์ใหม่กด "ดึงตอนนี้" ในแท็บตั้งค่าก่อน · ระบบเดาเว็บจากชื่อไลน์ให้ ตรวจอีกครั้ง</div>
      <table class="ss-tbl"><thead><tr><th>ไลน์</th><th>เว็บ</th><th></th></tr></thead><tbody>${rows || '<tr><td colspan="3" class="ss-note">ยังไม่มี — ใส่ API Token แล้วกด "ดึงตอนนี้"</td></tr>'}</tbody></table>
    </div>`;
  }

  // ---------------------------------------------------------------- จับคู่พนักงาน
  function members(d) {
    const ss = d.members || [];
    const byU = new Map(ss.filter((m => !m.is_bot)).map((m => [ m.username, m ])));
    const k36 = (d.k36Users || []).slice().sort(((a, b) => (a.department || '').localeCompare(b.department || '') || a.username.localeCompare(b.username)));
    const matched = k36.filter((u => byU.has(String(u.username).toUpperCase())));
    const missing = k36.filter((u => !byU.has(String(u.username).toUpperCase())));
    const k36Set = new Set(k36.map((u => String(u.username).toUpperCase())));
    const stray = ss.filter((m => !m.is_bot && !k36Set.has(m.username)));
    const roleOf = dep => ({ AM: 'พนักงาน', AMQL: 'พี่เลี้ยง', AMTT: 'หัวหน้า' })[dep] || dep;
    return `<div class="ss-card">
      <h3><span class="material-icons">link</span>จับคู่แล้ว ${matched.length} คน</h3>
      <div class="ss-note">จับคู่จาก "ชื่อเล่น" ใน SaleSmartly = username ใน K36 (ไม่สนตัวพิมพ์เล็ก/ใหญ่)</div>
      <table class="ss-tbl"><thead><tr><th>K36</th><th>ตำแหน่ง</th><th>สถานะ SaleSmartly</th></tr></thead><tbody>
        ${matched.map((u => { const m = byU.get(String(u.username).toUpperCase()); return `<tr><td><b>${esc(u.username)}</b></td><td>${esc(roleOf(u.department))}</td><td class="${m.online_status === 1 ? 'ok-tx' : ''}">${esc(ONLINE[m.online_status] || '-')}</td></tr>`; })).join('') || '<tr><td colspan="3" class="ss-note">ยังไม่มี</td></tr>'}
      </tbody></table>
    </div>
    ${stray.length ? `<div class="ss-card"><h3><span class="material-icons">help</span>บัญชีใน SaleSmartly ที่ชื่อไม่ตรงกับ K36 (${stray.length})</h3><div class="ss-note">บอทจะไม่ส่งแชทให้บัญชีเหล่านี้ · แก้ชื่อเล่นให้ตรงกับ username ใน K36</div><div class="ss-chips" style="margin-top:8px">${stray.map((m => `<span class="ss-chip">${esc(m.nickname || m.sys_user_id)}</span>`)).join('')}</div>${d.bot ? '' : `<div class="ss-note warn-tx" style="margin-top:8px">ยังไม่พบบัญชี "${esc((d.config || {}).bot_nickname || 'บอทกระจายแชท')}" — ชื่อพนักงาน AI ต้องตรงกันเป๊ะ</div>`}</div>` : ''}
    <div class="ss-card"><h3><span class="material-icons">person_off</span>อยู่ใน K36 แต่ยังไม่มีบัญชี SaleSmartly (${missing.length})</h3><div class="ss-chips">${missing.map((u => `<span class="ss-chip no_account">${esc(u.username)}<i>${esc(roleOf(u.department))}</i></span>`)).join('') || '<span class="ss-note">ครบแล้ว</span>'}</div></div>`;
  }

  // ---------------------------------------------------------------- ประวัติ
  const H = S.h = S.h || { q: '', page: 1, size: 20, rows: null, total: 0, err: '', seq: 0 };
  function logHtml(d) {
    const rows = H.rows || ((d || S.data || {}).log || []).slice(0, H.size);
    const pages = Math.max(1, Math.ceil(H.total / H.size));
    const nums = [ ...new Set([ 1, pages, H.page - 2, H.page - 1, H.page, H.page + 1, H.page + 2 ].filter((n => n >= 1 && n <= pages))) ].sort(((a, b) => a - b));
    const btn = (n, lb, off) => `<button class="ss-btn sm ${n === H.page && !lb ? 'gold' : ''}" ${off ? 'disabled' : ''} onclick="ssHpage(${n})" aria-label="หน้า ${n}">${lb || n}</button>`;
    const pager = H.rows ? `<div class="ss-pager"><span class="ss-note">หน้า ${H.page} / ${pages} · ทั้งหมด ${H.total.toLocaleString()} รายการ</span><span class="ss-sp"></span>${btn(H.page - 1, '‹', H.page <= 1)}${nums.map(((n, i) => (i && n - nums[i - 1] > 1 ? '<span class="ss-note">…</span>' : '') + btn(n))).join('')}${btn(H.page + 1, '›', H.page >= pages)}</div>` : '';
    return `${H.err ? `<div class="ss-alert"><span class="material-icons">error</span><div>โหลดประวัติไม่ได้: ${esc(H.err)}</div></div>` : ''}
      <div style="overflow:auto"><table class="ss-tbl"><thead><tr><th>เวลา</th><th>เว็บ / ไลน์</th><th>ลูกค้า</th><th>จาก</th><th>ไปหา</th><th>เหตุผล</th><th>ผล</th></tr></thead><tbody>
        ${rows.map((r => `<tr title="รหัสแชท ${esc(r.session_id || '-')}"><td>${tm(r.at)}</td><td>${esc(r.web)}${r.line_name ? `<div class="ss-note">${esc(r.line_name)}</div>` : ''}</td><td>${r.cust_name ? `<span style="color:#8fd3ff">${esc(r.cust_name)}</span>` : '<span class="ss-note">-</span>'}</td><td>${esc(r.from_name || '-')}</td><td><b>${esc(r.to_name || '-')}</b> <span class="ss-note">${esc(TIER[r.tier] || r.tier || '')}</span></td><td>${esc(REASON[r.reason] || r.reason || '')}</td><td class="${r.ok ? 'ok-tx' : 'bad-tx'}">${r.dry_run ? 'จำลอง' : r.ok ? 'สำเร็จ' : esc(r.error || 'ไม่สำเร็จ')}</td></tr>`)).join('') || `<tr><td colspan="7" class="ss-note">${H.q ? 'ไม่พบรายการที่ค้นหา' : 'ยังไม่มี'}</td></tr>`}
      </tbody></table></div>${pager}`;
  }
  async function loadLog() {
    const seq = ++H.seq, q = H.q.trim().toLowerCase();
    try {
      const { data, error } = await appDB.rpc('k36_ss_log', { p_token: window.k36Token(), p_q: H.q, p_reasons: q ? Object.keys(REASON).filter((k => REASON[k].toLowerCase().includes(q))) : [], p_limit: H.size, p_offset: (H.page - 1) * H.size });
      if (error) throw new Error(String(error.message || 'เชื่อมต่อไม่สำเร็จ').replace(/^K36_[A-Z]+\s*/, ''));
      if (seq !== H.seq) return;
      H.rows = (data && data.rows) || [];
      H.total = (data && data.total) || 0;
      H.err = '';
      const pages = Math.max(1, Math.ceil(H.total / H.size));
      if (H.page > pages) { H.page = pages; return loadLog(); }
    } catch (e) {
      if (seq !== H.seq) return;
      H.err = e.message;
    }
    if ($('ssHist')) $('ssHist').innerHTML = logHtml();
  }
  let hTimer = null;
  window.ssHq = function(v) { H.q = v; H.page = 1; clearTimeout(hTimer); hTimer = setTimeout(loadLog, 300); };
  window.ssHsize = function(n) { H.size = [ 10, 20, 50, 100 ].includes(n) ? n : 20; H.page = 1; loadLog(); };
  window.ssHpage = function(n) { H.page = Math.max(1, n); loadLog(); };

  function history(d) {
    const ev = d.events || [];
    const off = ev.filter((e => e.kind === 'offline_on_duty'));
    return `<div class="ss-card">
      <h3><span class="material-icons">swap_horiz</span>การโยนแชท</h3>
      <div class="ss-tools"><span class="ss-find wide"><span class="material-icons">search</span><input class="ss-in" id="ssHq" placeholder="ค้นหา ชื่อ / เว็บ / เหตุผล / รหัสแชท" value="${esc(H.q)}" oninput="ssHq(this.value)" autocomplete="off"></span><label class="ss-note ss-size">แสดง <select class="ss-in" id="ssHsize" onchange="ssHsize(+this.value)">${[ 10, 20, 50, 100 ].map((n => `<option ${n === H.size ? 'selected' : ''}>${n}</option>`)).join('')}</select> รายการต่อหน้า</label></div>
      <div id="ssHist">${logHtml(d)}</div>
    </div>
    <div class="ss-card">
      <h3><span class="material-icons">wifi_off</span>ออฟไลน์ผิดเวลา (24 ชม.ล่าสุด)</h3>
      <div class="ss-note">มีชื่อในตารางหน้าที่ ไม่ได้กดกิจกรรม BOTLINK ไม่ได้ลา แต่ออฟไลน์ใน SaleSmartly</div>
      <table class="ss-tbl"><thead><tr><th>ชื่อ</th><th>เว็บ</th><th>เริ่ม</th><th>จบ</th><th>นาน</th></tr></thead><tbody>
        ${off.map((e => { const end = e.ended_at || e.last_seen; const min = Math.max(1, Math.round((new Date(end) - new Date(e.started_at)) / 6e4)); return `<tr><td><b>${esc(e.username)}</b></td><td>${esc(e.web)}</td><td>${tm(e.started_at)}</td><td>${e.ended_at ? tm(e.ended_at) : '<span class="bad-tx">ยังออฟไลน์</span>'}</td><td>${min} นาที</td></tr>`; })).join('') || '<tr><td colspan="5" class="ss-note">ไม่มี</td></tr>'}
      </tbody></table>
    </div>`;
  }

  // ---------------------------------------------------------------- actions
  async function act(fn, okMsg) {
    if (S.busy) return;
    S.busy = true;
    try { await fn(); if (okMsg) toast('success', okMsg); await window.ssReload(); } catch (e) { Swal.fire('ไม่สำเร็จ', esc(e.message), 'error'); } finally { S.busy = false; }
  }
  window.ssSet = async function(key, value) {
    if (key === 'enabled' && value === true) {
      const c = (S.data && S.data.config) || {};
      const r = await Swal.fire({ icon: 'question', title: 'เปิดบอทกระจายแชท?', html: `โหมด: <b>${c.mode === 'live' ? 'ใช้งานจริง (ทุกคน)' : 'ทดสอบ (' + esc((c.test_users || []).join(', ')) + ')'}</b><br>บอทจะเริ่มโยนแชทในไลน์ที่ "ให้บอทดูแล" ภายใน 1 นาที`, showCancelButton: true, confirmButtonText: 'เปิดบอท', cancelButtonText: 'ยกเลิก' });
      if (!r.isConfirmed) return;
    }
    if (key === 'mode' && value === 'live') {
      const r = await Swal.fire({ icon: 'warning', title: 'เปลี่ยนเป็นใช้งานจริง?', text: 'บอทจะโยนแชทให้พนักงานทุกคนตามตารางหน้าที่ และย้ายแชทค้างของทุกคนตามกติกา', showCancelButton: true, confirmButtonText: 'ใช้งานจริง', cancelButtonText: 'ยกเลิก' });
      if (!r.isConfirmed) return window.ssReload();
    }
    await act((() => call('config_set', { key: key, value: value })), 'บันทึกแล้ว');
  };
  window.ssSaveBreakWait = function() {
    const o = {};
    document.querySelectorAll('.ss-bw').forEach((el => { o[el.dataset.k] = Math.min(120, Math.max(0, Math.round(+el.value) || 0)); }));
    return window.ssSet('break_unanswered', o);
  };
  window.ssSaveTestUsers = function() {
    const v = ($('ssTestUsers').value || '').split(/[\s,]+/).map((x => x.trim().toUpperCase())).filter(Boolean);
    return window.ssSet('test_users', [ ...new Set(v) ]);
  };
  window.ssSecret = function(key, inputId) {
    const v = ($(inputId).value || '').trim();
    if (!v) return toast('warning', 'ยังไม่ได้วางค่า');
    return act((() => call('secret_set', { key: key, value: v })), 'บันทึกแล้ว');
  };
  window.ssGenAi = async function() {
    const has = S.data && S.data.secrets && S.data.secrets.ss_ai_token;
    if (has) {
      const r = await Swal.fire({ icon: 'warning', title: 'สร้างโทเค็นใหม่?', text: 'โทเค็นเดิมจะใช้ไม่ได้ ต้องไปเปลี่ยนในพนักงาน AI ของ SaleSmartly ด้วย', showCancelButton: true, confirmButtonText: 'สร้างใหม่', cancelButtonText: 'ยกเลิก' });
      if (!r.isConfirmed) return;
    }
    await act((async () => { const j = await call('gen_ai_token'); S.aiToken = j.token; }), 'สร้างโทเค็นแล้ว');
  };
  window.ssSync = function() {
    return act((async () => {
      const j = await call('sync');
      toast(j.channelError ? 'warning' : 'success', `สมาชิก ${j.members} คน · ไลน์ ${j.channels} ไลน์${j.channelError ? ' (ดึงไลน์ไม่ได้: ' + j.channelError + ')' : ''}`);
    }));
  };
  window.ssChan = function(id, web, enabled) {
    return act((() => call('channel_set', { channel_id: id, web: web || null, enabled: !!(enabled && web) })), 'บันทึกแล้ว');
  };
  window.ssRun = async function(dry) {
    if (!dry) {
      const r = await Swal.fire({ icon: 'question', title: 'โยนแชทจริงตอนนี้?', showCancelButton: true, confirmButtonText: 'ทำงานเลย', cancelButtonText: 'ยกเลิก' });
      if (!r.isConfirmed) return;
    }
    const out = $('ssRunOut');
    if (out) out.innerHTML = '<div class="ss-note">กำลังทำงาน…</div>';
    try {
      const j = await call('run_now', { dry: dry });
      const a = (j.result && j.result.actions) || [];
      const html = `<div class="ss-note" style="margin-top:8px">${dry ? 'จำลอง' : 'ทำงานแล้ว'} · ${esc(j.result.shift || '-')} ${esc(j.result.workDate || '')} · ${a.length} รายการ</div>
        <table class="ss-tbl"><thead><tr><th>แชท</th><th>จาก</th><th>ผล</th></tr></thead><tbody>${a.map((x => `<tr><td class="ss-mono">${esc(x.session)}</td><td>${esc(x.from || 'รอมอบหมาย')}</td><td>${x.to ? `→ <b>${esc(x.to)}</b> (${esc(TIER[x.tier] || x.tier)})` : x.waiting ? `<span class="warn-tx">ไม่มีคนรับ (${esc(x.waiting)})</span>` : esc(x.kept || '')}${x.reason ? ' · ' + esc(REASON[x.reason] || x.reason) : ''}${x.error ? ` <span class="bad-tx">${esc(x.error)}</span>` : ''}</td></tr>`)).join('') || '<tr><td colspan="3" class="ss-note">ไม่มีอะไรต้องทำ</td></tr>'}</tbody></table>`;
      if ($('ssRunOut')) $('ssRunOut').innerHTML = html;
      if (!dry) { const keep = html; await window.ssReload(); if ($('ssRunOut')) $('ssRunOut').innerHTML = keep; }
    } catch (e) { if ($('ssRunOut')) $('ssRunOut').innerHTML = `<div class="ss-alert"><span class="material-icons">error</span><div>${esc(e.message)}</div></div>`; }
  };
  window.ssInbox = async function() {
    try {
      const j = await call('inbox');
      if ($('ssRunOut')) $('ssRunOut').innerHTML = `<pre class="ss-pre">${esc(JSON.stringify(j.inbox, null, 2))}</pre>`;
    } catch (e) { toast('error', e.message); }
  };
  window.ssCopy = function(id) {
    const el = $(id);
    if (!el) return;
    const old = () => { el.select(); const ok = document.execCommand('copy'); toast(ok ? 'success' : 'error', ok ? 'คัดลอกแล้ว' : 'คัดลอกไม่สำเร็จ'); };
    try { navigator.clipboard.writeText(el.value).then((() => toast('success', 'คัดลอกแล้ว')), old); } catch (e) { old(); }
  };

})();
