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
    away_unanswered: 'ยังไม่ได้ตอบตอนกดพัก', pullback: 'ดึงคืนหลังกลับจากพัก', spread: 'เกลี่ยแชทต้นกะ'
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
    const rb = $('ssReloadBtn');
    if (rb) rb.classList.add('spin');
    try {
      S.data = await call('status');
      S.loadedAt = Date.now();
      S.stale = false;
      try { sessionStorage.setItem(cacheKey(), JSON.stringify(S.data)); } catch (e) {}
    } catch (e) {
      S.data = null;
      try { sessionStorage.removeItem(cacheKey()); } catch (e) {}
      $('ssBody') && ($('ssBody').innerHTML = `<div class="ss-card"><div class="ss-alert"><span class="material-icons">error</span><div>โหลดไม่ได้: ${esc(e.message)}<br><span class="ss-note">ต้องมีสิทธิ์ "เข้าหน้าจัดการ SaleSmartly" หรือ "ตั้งค่าระบบ" และต้องล็อกอินใหม่ถ้าเพิ่งได้สิทธิ์</span></div></div></div>`);
      return;
    } finally {
      if (rb) rb.classList.remove('spin');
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
    $('ssSub').innerHTML = `${c.enabled === true ? '<span class="ok-tx">● บอทเปิดอยู่</span>' : '<span class="bad-tx">● บอทปิดอยู่</span>'} · ${esc(d.shift || 'นอกเวลากะ')} ${d.workDate ? '(วันทำงาน ' + esc(d.workDate) + ')' : ''}`;
    const tabs = [ [ 'overview', 'dashboard', 'สถานะตอนนี้', waiting.length ], [ 'settings', 'settings', 'ตั้งค่า', 0 ], [ 'channels', 'forum', 'ไลน์ ↔ เว็บ', 0 ], [ 'members', 'badge', 'จับคู่พนักงาน', 0 ], [ 'history', 'history', 'ประวัติ', offline.length ], [ 'lost', 'report', 'แชทหลุด', 0 ] ];
    if ($('ssLoadedAt')) $('ssLoadedAt').textContent = S.loadedAt ? 'อัปเดต ' + new Date(S.loadedAt).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }) + ' น.' : '';
    $('ssTabs').innerHTML = tabs.map((([k, ic, lb, n]) => `<button class="ss-tab ${S.tab === k ? 'on' : ''}" onclick="ssTab('${k}')"><span class="material-icons">${ic}</span>${lb}${n ? `<span class="ss-badge">${n}</span>` : ''}</button>`)).join('');
    const fn = { overview: overview, settings: settings, channels: channels, members: members, history: history, lost: lost }[S.tab] || overview;
    const a = document.activeElement;
    const keep = a && a.id && $('ssBody').contains(a) ? { id: a.id, s: a.selectionStart, e: a.selectionEnd } : null;
    $('ssBody').innerHTML = fn(d);
    if (keep && $(keep.id)) {
      $(keep.id).focus();
      try { $(keep.id).setSelectionRange(keep.s, keep.e); } catch (e) {}
    }
    if (S.tab === 'history') loadLog();
    if (S.tab === 'lost') loadLost();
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
    const kpi = (ic, lb, v, cls, unused) => `<div class="ss-kpi ${cls || ''}${unused ? ' unused' : ''}"><span class="material-icons">${ic}</span><div><span>${lb}${unused ? ' <i>ไม่ได้ใช้</i>' : ''}</span><b>${v}</b></div></div>`;
    return `
      ${alerts.map((([k, t]) => `<div class="ss-alert ${k === 'warn' ? 'warn' : ''}"><span class="material-icons">${k === 'warn' ? 'schedule' : 'error'}</span><div>${t}</div></div>`)).join('')}
      <div class="ss-card"><div class="ss-stat">
        ${kpi(c.enabled === true ? 'smart_toy' : 'power_off', 'บอท', c.enabled === true ? 'เปิดอยู่' : 'ปิดอยู่', c.enabled === true ? 'ok' : 'bad')}
        ${kpi('schedule', 'กะตอนนี้', esc(d.shift || 'นอกเวลากะ'), 'gold')}
        ${kpi('bolt', 'บอททำงานล่าสุด', ago(h.last_tick), h.last_tick && Date.now() - new Date(h.last_tick) < 3 * 6e4 ? 'ok' : 'bad')}
        ${kpi('webhook', 'Webhook ล่าสุด', d.lastWebhook ? ago(d.lastWebhook.at) : '-', '', true)}
        ${kpi('support_agent', 'บัญชีบอท', d.bot ? esc(d.bot.nickname) : 'ไม่มี', '', true)}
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
    const onH = list.filter(isOn).map(webCard).join('');
    const offL = list.filter((w => !isOn(w))), offH = offL.map(webCard).join('');
    if (!onH && !offH) return '<div class="ss-note">ไม่พบชื่อหรือเว็บที่ค้นหา</div>';
    return `${onH ? `<div class="ss-lives">${onH}</div>` : ''}${offH ? `<details class="ss-offwebs"${q ? ' open' : ''}><summary><span class="material-icons">link_off</span>เว็บที่บอทยังไม่ได้ดูแล <span class="ss-use off">${offL.length} เว็บ</span><span class="ss-sp"></span><span class="material-icons ss-chev">expand_more</span></summary><div class="ss-lives">${offH}</div></details>` : ''}`;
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
    const on = c.enabled === true, brOn = c.break_unanswered_on !== false;
    const waits = Object.assign({ 'ปวดหนัก': 0, 'กินข้าว': 0, 'ปวดน้อย': 3 }, c.break_unanswered || {});
    const item = (lab, sub, val) => `<div class="ss-item"><div class="ss-lab">${lab}<small>${sub}</small></div><div class="ss-ctl">${val}</div></div>`;
    const sw = (k, v) => `<label class="ss-sw" title="${v ? 'เปิดอยู่' : 'ปิดอยู่'}"><input type="checkbox" ${v ? 'checked' : ''} onchange="ssSet('${k}', this.checked)"><i></i><em>${v ? 'เปิด' : 'ปิด'}</em></label>`;
    const num = (k, v, lo, hi, unit) => `<div class="ss-num"><button type="button" aria-label="ลด" ${+v <= lo ? 'disabled' : ''} onclick="ssStep('${esc(k)}', ${+v - 1}, ${lo}, ${hi})">−</button><b>${esc(v)}</b><button type="button" aria-label="เพิ่ม" ${+v >= hi ? 'disabled' : ''} onclick="ssStep('${esc(k)}', ${+v + 1}, ${lo}, ${hi})">+</button><span>${unit}</span></div>`;
    const H = c.health || {}, lastAt = H.last_tick ? Date.parse(H.last_tick) : 0;
    const apiErr = (H.errors || [])[0] || '', apiOk = !!d.secrets.ss_api_token && lastAt && Date.now() - lastAt < 10 * 60e3 && !apiErr;
    const lastT = lastAt ? new Date(lastAt).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }) + ' น.' : '';
    const use = v => v ? '<span class="ss-use on">ใช้งานอยู่</span>' : '<span class="ss-use off">ไม่ได้ใช้</span>';
    const copy = (id, v) => `<div class="ss-copy"><input class="ss-in ss-mono" id="${id}" readonly value="${esc(v)}"><button class="ss-btn sm" onclick="ssCopy('${id}')"><span class="material-icons">content_copy</span>คัดลอก</button></div>`;
    return `
      <div class="ss-card ss-set">
        <div class="ss-hero ${on ? 'on' : ''}">
          <span class="material-icons">${on ? 'smart_toy' : 'power_off'}</span>
          <div><b>${on ? 'บอทกำลังทำงาน' : 'บอทปิดอยู่'}</b><small>${on ? 'แจกแชทและย้ายแชทตามตารางหน้าที่ทุก 1 นาที' : 'บอทไม่แจกและไม่ย้ายแชทใด ๆ'}</small></div>
          <button class="ss-btn ${on ? 'danger' : 'gold'}" onclick="ssSet('enabled', ${!on})"><span class="material-icons">power_settings_new</span>${on ? 'ปิดบอท' : 'เปิดบอท'}</button>
        </div>
        <div class="ss-grp">
          <div class="ss-grp-h"><span class="material-icons">balance</span>การแจกแชท</div>
          ${item('รับติดกันได้สูงสุด', 'คนที่ยอดตามหลังเพื่อน ได้แชทติดกันไม่เกินกี่แชท', num('burst_max', c.burst_max || 2, 1, 10, 'แชท'))}
          ${item('นับยอดแบบยุติธรรม', 'แชทถูกย้ายออก: เคยตอบแล้ว → ไม่หักยอด · ไม่เคยตอบ → หัก −1 (ทุกกรณี: พัก เลิกกะ ลา ย้ายเว็บ)', sw('fair_rule', c.fair_rule === true))}
          ${item('นับยอดแชทที่คนโยนให้', 'แชทที่เพื่อน/พี่เลี้ยง/หัวหน้าโยนให้ หรือกดรับเอง: +1 เมื่อตอบ (ครั้งเดียวต่อแชท) · บอทให้แล้วไม่ตอบแต่โยนต่อเอง: −1 · นับตอนแชทปิด', sw('reconcile', c.reconcile !== false))}
          ${item('กลับจากไปช่วยเว็บอื่น', 'ถ้ายอดนำเพื่อน จะได้ 1 แชท ต่อเมื่อเพื่อนได้ไปคนละกี่แชท', num('support_ratio', c.support_ratio || 2, 1, 10, 'แชท'))}
        </div>
        <div class="ss-grp">
          <div class="ss-grp-h"><span class="material-icons">free_breakfast</span>เมื่อพนักงานกดพัก</div>
          ${item('โยนแชทที่ลูกค้ารอคำตอบ', 'แชทที่ข้อความล่าสุดเป็นของลูกค้า โยนให้เพื่อนในเว็บ และย้ายยอดไปด้วย', sw('break_unanswered_on', brOn))}
          <div class="ss-sub-set ${brOn ? '' : 'dim'}">
            ${item('รอก่อนโยน', '0 = โยนทันทีที่กดพัก', `<div class="ss-waits">${Object.entries(waits).map((([k, v]) => `<div class="ss-wait"><span>${esc(k)}</span>${num('w:' + k, v, 0, 120, 'นาที')}</div>`)).join('')}</div>`)}
            ${item('แจ้งในดิสคอร์ด', 'BOTLINK ตอบใต้ข้อความ "ไป..." ว่าแชทถูกโยนให้ใคร', sw('break_notice_on', c.break_notice_on !== false))}
            ${item('ดึงแชทคืนตอนกลับจากพัก', c.fair_rule === true ? 'ทุกแชทที่ถูกย้ายตอนพักที่คนรับยังไม่ได้ตอบ · ดึงจนยอดใกล้กัน (คนกลับไม่เกินคนรับ)' : 'เฉพาะแชทที่ลูกค้ารอตอนกดพักที่คนรับยังไม่ได้ตอบ · ดึงจนยอดห่างไม่ถึง 2', sw('pullback_on', c.pullback_on !== false))}
          </div>
        </div>
        <div class="ss-grp">
          <div class="ss-grp-h"><span class="material-icons">report</span>รายงานแชทหลุด</div>
          ${item('ทำรายงานแชทหลุด', 'แชทที่ถูกปิด โดยข้อความสุดท้ายเป็นของลูกค้า · ไม่หักยอด แค่รายงาน (ดูที่แท็บ "แชทหลุด")', sw('lost_report', c.lost_report !== false))}
          <div class="ss-sub-set ${c.lost_report !== false ? '' : 'dim'}">
            ${item('ส่งรายงานก่อนหมดกะ', 'แชทที่หลุดหลังส่งรายงาน ไปอยู่ในรายงานรอบถัดไป', num('lost_report_min', c.lost_report_min ?? 10, 1, 60, 'นาที'))}
          </div>
        </div>
        <div class="ss-grp">
          <div class="ss-grp-h"><span class="material-icons">logout</span>เลิกกะ · ลา · ย้ายเว็บ</div>
          ${item('ย้ายแชทค้างให้คนที่อยู่เวร', 'เมื่อหมดกะ ลา ถูกเอาออกจากตาราง หรือย้ายไปเว็บอื่น', sw('handover', c.handover !== false))}
          <div class="ss-sub-set ${c.handover !== false ? '' : 'dim'}">
            ${item('คนรับต่อได้ +1 เมื่อตอบ', 'แชทที่รับต่อมา ได้ยอดตอนพิมพ์ตอบครั้งแรก · ไม่ตอบ = ไม่ได้ยอด (ใช้ได้เมื่อเปิดนับยอดแบบยุติธรรม)', sw('handover_credit', c.handover_credit !== false))}
            ${item('เผื่อเวลาก่อนย้าย', 'ให้คนเดิมไล่ตอบ/ปิดงานก่อน แชทที่เหลือค่อยย้ายให้คนที่อยู่เวร · 0 = ย้ายทันที', num('handover_grace_min', c.handover_grace_min ?? 5, 0, 30, 'นาที'))}
            ${item('เลิกกะแล้วออฟไลน์ → ย้ายทันที', 'ไม่ต้องรอครบเวลาเผื่อ (เฉพาะเลิกกะ · ลา/ย้ายเว็บรอครบเวลาเสมอ)', sw('handover_offline_now', c.handover_offline_now !== false))}
          </div>
        </div>
      </div>
      <div class="ss-card ss-set">
        <div class="ss-hero ${apiOk ? 'on' : ''}">
          <span class="material-icons">${apiOk ? 'link' : 'link_off'}</span>
          <div><b>${apiOk ? 'เชื่อมต่อ SaleSmartly อยู่' : d.secrets.ss_api_token ? 'เชื่อมต่อมีปัญหา' : 'ยังไม่ได้เชื่อมต่อ'}</b><small>${apiOk ? 'บอทคุยกับ SaleSmartly ล่าสุด ' + esc(lastT) : apiErr ? esc(apiErr) : 'ใส่ Project ID และ API Token ด้านล่าง'}</small></div>
        </div>
        <div class="ss-grp">
          <div class="ss-grp-h"><span class="material-icons">key</span>กุญแจเชื่อมต่อ</div>
          ${item(`Project ID ${use(true)}`, 'รหัส Workspace ของ SaleSmartly', S.editProj ? `<div class="ss-edit"><input class="ss-in ss-mono" id="ssProject" value="${esc(c.project_id || '')}"><button class="ss-btn sm gold" onclick="ssSet('project_id', document.getElementById('ssProject').value.trim())">บันทึก</button><button class="ss-btn sm" onclick="ssEdit('editProj', false)">ยกเลิก</button></div>` : `<div class="ss-key"><code>${esc(c.project_id || '—')}</code><button class="ss-btn sm" onclick="ssEdit('editProj', true)"><span class="material-icons">edit</span>แก้</button></div>`)}
          ${item(`API Token ${use(true)}`, 'สิทธิ์ให้บอทอ่านและโยนแชท · ห้ามลบ ไม่งั้นบอทหยุดทำงาน', S.editApi ? `<div class="ss-edit"><input class="ss-in ss-mono" type="password" id="ssApiToken" placeholder="วาง API Token ใหม่" autocomplete="off"><button class="ss-btn sm gold" onclick="ssSecret('ss_api_token','ssApiToken')">บันทึก</button><button class="ss-btn sm" onclick="ssEdit('editApi', false)">ยกเลิก</button></div>` : `<div class="ss-key">${d.secrets.ss_api_token ? `<code class="mask"><span class="material-icons">lock</span>sk_live_••••••••••••••••••••</code>` : '<code class="none">ยังไม่ใส่</code>'}<button class="ss-btn sm" onclick="ssEdit('editApi', true)"><span class="material-icons">${d.secrets.ss_api_token ? 'autorenew' : 'add'}</span>${d.secrets.ss_api_token ? 'เปลี่ยน' : 'ใส่'}</button></div>`)}
          ${item('ดึงรายชื่อจาก SaleSmartly ' + use(true), 'บอทดึงพนักงานเองทุกนาที · กดเมื่อเพิ่มไลน์ร้านใหม่แล้วอยากให้ขึ้นทันที', `<button class="ss-btn" onclick="ssSync()"><span class="material-icons">sync</span>ดึงตอนนี้</button>`)}
        </div>
        <div class="ss-grp unused">
          <div class="ss-grp-h"><span class="material-icons">block</span>ไม่ได้ใช้แล้ว</div>
          ${item(`โทเค็น Webhook ${use(false)}`, 'ปิด Webhook ใน SaleSmartly แล้ว เพราะเปลืองโควต้า', `<div class="ss-key">${d.secrets.ss_webhook_token ? `<code class="mask"><span class="material-icons">lock</span>whk_••••••••••••••••</code>` : '<code class="none">ไม่มี</code>'}</div>`)}
        </div>
      </div>
      <details class="ss-card ss-set ss-fold">
        <summary>
          <span class="material-icons ss-fold-ic">inventory_2</span>
          <div><b>ลิงก์สำหรับใส่ใน SaleSmartly</b><small>ไม่ได้ใช้แล้ว · เก็บไว้เผื่อกลับมาใช้ Webhook หรือพนักงาน AI</small></div>
          <span class="ss-use off">ไม่ได้ใช้ 3 รายการ</span>
          <span class="material-icons ss-chev">expand_more</span>
        </summary>
        <div class="ss-grp unused">
          ${item(`Webhook ของโปรเจกต์ ${use(false)}`, 'แจ้งบอททุกข้อความลูกค้า · เลิกใช้เพราะเปลืองโควต้า · ที่อยู่: ตั้งค่า → นักพัฒนา → Webhook', copy('ssUrlHook', base + '?a=hook'))}
          ${item(`พนักงาน AI "บอทกระจายแชท" ${use(false)}`, 'ให้พนักงาน AI ส่งแชทใหม่มาให้บอท · ตกลงกันว่าไม่ใช้ · ที่อยู่: ทีม → สมาชิก AI → Webhooks แบบกำหนดเอง', copy('ssUrlAi', base + '?a=ai'))}
          ${item(`โทเค็นพนักงาน AI ${use(false)}`, 'ใช้คู่กับพนักงาน AI · สร้างใหม่แล้วตัวเก่าใช้ไม่ได้', S.aiToken ? copy('ssAiTok', S.aiToken) + '<div class="ss-note bad-tx">คัดลอกตอนนี้ — ปิดหน้าแล้วจะไม่แสดงอีก</div>' : `<div class="ss-key">${d.secrets.ss_ai_token ? '<code class="mask"><span class="material-icons">lock</span>ai_••••••••••••••••</code>' : '<code class="none">ยังไม่ได้สร้าง</code>'}<button class="ss-btn sm" onclick="ssGenAi()"><span class="material-icons">vpn_key</span>สร้าง</button></div>`)}
        </div>
      </details>
      <div class="ss-card ss-set">
        <div class="ss-grp">
          <div class="ss-grp-h"><span class="material-icons">build</span>เครื่องมือตรวจบอท</div>
          ${item(`ลองดูก่อน (ไม่โยนจริง) ${use(true)}`, 'แสดงว่าถ้าบอททำงานตอนนี้ จะโยนแชทไหนให้ใคร · ไม่กระทบใคร', `<button class="ss-btn" onclick="ssRun(true)"><span class="material-icons">visibility</span>ลองดู</button>`)}
          ${item(`สั่งทำงานทันที ${use(true)}`, 'ไม่ต้องรอรอบ 1 นาที · โยนจริง 1 รอบ (บอทต้องเปิดอยู่)', `<button class="ss-btn gold" onclick="ssRun(false)"><span class="material-icons">play_arrow</span>ทำงานเลย</button>`)}
        </div>
        <div class="ss-grp unused">
          ${item(`Webhook ล่าสุด ${use(false)}`, 'ดูข้อมูลที่ SaleSmartly ส่งมา · ไม่มีข้อมูลใหม่แล้วเพราะปิด Webhook', `<button class="ss-btn" onclick="ssInbox()"><span class="material-icons">inbox</span>ดู 20 รายการ</button>`)}
        </div>
        <div id="ssRunOut" class="ss-runout"></div>
      </div>`;
  }

  // ---------------------------------------------------------------- ไลน์ ↔ เว็บ
  function channels(d) {
    const webs = (d.webs || []).map((w => w.web));
    const list = (d.channels || []).slice().sort(((a, b) => (b.enabled ? 1 : 0) - (a.enabled ? 1 : 0) || String(a.name).localeCompare(String(b.name))));
    const onN = list.filter((c => c.enabled && c.web)).length;
    const nm = c => String(c.name || '').replace(/^\?+|\?+$/g, '').trim() || String(c.channel_id);
    const row = c => {
      const id = Number(c.channel_id), w = JSON.stringify(c.web || '').replace(/"/g, '&quot;'), on = !!(c.enabled && c.web);
      return `<div class="ss-line ${on ? 'on' : ''}">
        <div class="ss-line-av">${esc(nm(c).replace(/[^A-Za-z0-9ก-๙]/g, '').slice(0, 2).toUpperCase() || 'L')}</div>
        <div class="ss-line-nm"><b>${esc(nm(c))}</b><small>LINE · ${esc(c.channel_id)}</small></div>
        <div class="ss-line-web"><span class="material-icons">east</span><select class="ss-in" onchange="ssChan(${id}, this.value, ${c.enabled ? 'true' : 'false'})"><option value="">— เลือกเว็บ —</option>${webs.map((x => `<option ${c.web === x ? 'selected' : ''}>${esc(x)}</option>`)).join('')}</select></div>
        <div class="ss-line-sw">${c.web ? `<label class="ss-sw"><input type="checkbox" ${on ? 'checked' : ''} onchange="ssChan(${id}, ${w}, this.checked)"><i></i><em>${on ? 'บอทดูแล' : 'ไม่ดูแล'}</em></label>` : '<span class="ss-note">เลือกเว็บก่อน</span>'}</div>
      </div>`;
    };
    return `<div class="ss-card ss-set">
      <div class="ss-hero ${onN ? 'on' : ''}">
        <span class="material-icons">forum</span>
        <div><b>บอทดูแล ${onN} จาก ${list.length} ไลน์</b><small>บอทแจกแชทเฉพาะไลน์ที่เปิด "บอทดูแล" · ระบบเดาเว็บจากชื่อไลน์ให้ ตรวจอีกครั้ง</small></div>
        <button class="ss-btn" onclick="ssSync()"><span class="material-icons">sync</span>ดึงไลน์ใหม่</button>
      </div>
      <div class="ss-lines">${list.map(row).join('') || '<div class="ss-note" style="padding:16px 18px">ยังไม่มีไลน์ — ใส่ API Token แล้วกด "ดึงไลน์ใหม่"</div>'}</div>
    </div>`;
  }

  // ---------------------------------------------------------------- จับคู่พนักงาน
  function members(d) {
    const ss = d.members || [];
    const byU = new Map(ss.filter((m => !m.is_bot)).map((m => [ m.username, m ])));
    const k36 = (d.k36Users || []).slice().sort(((a, b) => (a.department || '').localeCompare(b.department || '') || a.username.localeCompare(b.username)));
    const roleOf = dep => ({ AM: 'พนักงาน', AMQL: 'พี่เลี้ยง', AMTT: 'หัวหน้า' })[dep] || dep;
    const matched = k36.filter((u => byU.has(String(u.username).toUpperCase())))
      .map((u => ({ u: u, m: byU.get(String(u.username).toUpperCase()) })))
      .sort(((a, b) => (b.m.online_status === 1 ? 1 : 0) - (a.m.online_status === 1 ? 1 : 0) || a.u.username.localeCompare(b.u.username)));
    const onN = matched.filter((x => x.m.online_status === 1)).length;
    const missing = k36.filter((u => !byU.has(String(u.username).toUpperCase())));
    const k36Set = new Set(k36.map((u => String(u.username).toUpperCase())));
    const stray = ss.filter((m => !m.is_bot && !k36Set.has(m.username)));
    const person = x => {
      const st = Number(x.m.online_status), cls = st === 1 ? 'on' : st === 2 ? 'busy' : 'off';
      return `<div class="ss-pc ${cls}"><div class="ss-pc-av">${esc(String(x.u.username).slice(0, 2).toUpperCase())}<i></i></div><div class="ss-pc-nm"><b>${esc(x.u.username)}</b><small>${esc(roleOf(x.u.department))}</small></div><span class="ss-pc-st">${esc(ONLINE[st] || '-')}</span></div>`;
    };
    const groups = {};
    missing.forEach((u => { (groups[roleOf(u.department)] = groups[roleOf(u.department)] || []).push(u); }));
    return `<div class="ss-card ss-set">
      <div class="ss-hero ${matched.length ? 'on' : ''}">
        <span class="material-icons">badge</span>
        <div><b>จับคู่แล้ว ${matched.length} คน · ออนไลน์ ${onN} คน</b><small>จับคู่จาก "ชื่อเล่น" ใน SaleSmartly ให้ตรงกับ username ใน K36 (ตัวพิมพ์เล็ก/ใหญ่ไม่มีผล)</small></div>
      </div>
      <div class="ss-pcs">${matched.map(person).join('') || '<div class="ss-note">ยังไม่มี</div>'}</div>
    </div>
    ${stray.length ? `<div class="ss-card ss-set">
      <div class="ss-grp">
        <div class="ss-grp-h warn"><span class="material-icons">help</span>บัญชีใน SaleSmartly ที่ไม่ตรงกับ K36 · ${stray.length}</div>
        <div class="ss-note" style="margin-bottom:10px">บอทจะไม่ส่งแชทให้บัญชีเหล่านี้ · ถ้าเป็นพนักงานจริง ให้แก้ชื่อเล่นใน SaleSmartly ให้ตรงกับ username ใน K36 · บัญชีแอดมินหรือบัญชีทดสอบปล่อยไว้ได้</div>
        <div class="ss-chips">${stray.map((m => `<span class="ss-chip warn"><span class="material-icons">person</span>${esc(m.nickname || m.sys_user_id)}</span>`)).join('')}</div>
      </div>
    </div>` : ''}
    <details class="ss-card ss-set ss-fold">
      <summary>
        <span class="material-icons ss-fold-ic">person_off</span>
        <div><b>อยู่ใน K36 แต่ยังไม่มีบัญชี SaleSmartly</b><small>ไม่ต้องมีครบทุกคน · ใส่เฉพาะคนที่ต้องตอบแชทในไลน์ที่บอทดูแล</small></div>
        <span class="ss-use off">${missing.length} คน</span>
        <span class="material-icons ss-chev">expand_more</span>
      </summary>
      ${Object.entries(groups).map((([r, us]) => `<div class="ss-grp"><div class="ss-grp-h" style="color:var(--k-mute)">${esc(r)} · ${us.length}</div><div class="ss-chips">${us.map((u => `<span class="ss-chip no_account">${esc(u.username)}</span>`)).join('')}</div></div>`)).join('') || '<div class="ss-grp"><span class="ss-note">ครบแล้ว</span></div>'}
    </details>`;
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
        ${rows.map((r => `<tr title="รหัสแชท ${esc(r.session_id || '-')}"><td>${tm(r.at)}</td><td>${esc(r.web)}${r.line_name ? `<div class="ss-note">${esc(r.line_name)}</div>` : ''}</td><td>${r.cust_name ? `<span style="color:#8fd3ff">${esc(r.cust_name)}</span>` : '<span class="ss-note">-</span>'}</td><td>${esc(r.from_name || '-')}${r.deducted ? ' <span class="bad-tx" title="หักยอดคนนี้ 1">−1</span>' : ''}</td><td><b>${esc(r.to_name || '-')}</b>${r.pending ? ' <span class="ss-note" title="ได้ +1 เมื่อพิมพ์ตอบครั้งแรก">+1 เมื่อตอบ</span>' : ''} <span class="ss-note">${esc(TIER[r.tier] || r.tier || '')}</span></td><td>${esc(REASON[r.reason] || r.reason || '')}</td><td class="${r.ok ? 'ok-tx' : 'bad-tx'}">${r.dry_run ? 'จำลอง' : r.ok ? 'สำเร็จ' : esc(r.error || 'ไม่สำเร็จ')}</td></tr>`)).join('') || `<tr><td colspan="7" class="ss-note">${H.q ? 'ไม่พบรายการที่ค้นหา' : 'ยังไม่มี'}</td></tr>`}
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

  // ---------------------------------------------------------------- แชทหลุด
  const L = window._ssLost = window._ssLost || { rows: null, err: '', waiting: 0, q: '' };
  function lostHtml() {
    if (L.err) return `<div class="ss-alert"><span class="material-icons">error</span><div>โหลดไม่ได้: ${esc(L.err)}</div></div>`;
    if (!L.rows) return '<div class="ss-note">กำลังโหลด…</div>';
    const q = L.q.trim().toLowerCase();
    const rows = L.rows.filter((r => !q || [ r.web, r.holder, r.closer, r.cust_name, r.last_msg, r.session_id ].some((v => String(v || '').toLowerCase().includes(q)))));
    const groups = {};
    rows.forEach((r => { (groups[r.report_key || '-'] = groups[r.report_key || '-'] || []).push(r); }));
    const keys = Object.keys(groups).sort().reverse();
    return keys.map((k => {
      const [wd, sh] = k.split('|');
      const list = groups[k];
      return `<h4 class="ss-lost-h">รายงาน ${esc(sh || '')} ${esc(wd || '')} <span class="ss-note">· ส่งเมื่อ ${tm(list[0].reported_at)} · ${list.length} แชท</span></h4>
      <div style="overflow:auto"><table class="ss-tbl"><thead><tr><th>ปิดเมื่อ</th><th>เว็บ</th><th>ลูกค้า</th><th>คนถือตอนปิด</th><th>คนกดปิด</th><th>ข้อความสุดท้ายของลูกค้า</th><th>หมายเหตุ</th></tr></thead><tbody>
        ${list.map((r => `<tr title="รหัสแชท ${esc(r.session_id)}"><td>${tm(r.closed_at)}${r.shift && r.shift !== sh ? `<div class="ss-note">${esc(r.shift)} ${esc(r.work_date || '')}</div>` : ''}</td><td>${esc(r.web)}</td><td>${r.cust_name ? `<span style="color:#8fd3ff">${esc(r.cust_name)}</span>` : '<span class="ss-note">-</span>'}</td><td><b>${esc(r.holder || '-')}</b></td><td>${esc(r.closer || '-')}</td><td>${esc(r.last_msg || '')}<div class="ss-note">${tm(r.last_at)}</div></td><td>${r.note ? `<span class="bad-tx">${esc(r.note)}</span>` : ''}</td></tr>`)).join('')}
      </tbody></table></div>`;
    })).join('') || `<div class="ss-note">${q ? 'ไม่พบรายการที่ค้นหา' : 'ยังไม่มีแชทหลุดใน 3 วันที่ผ่านมา'}</div>`;
  }
  async function loadLost() {
    try { const j = await call('lost'); L.rows = j.rows || []; L.waiting = j.waiting || 0; L.err = ''; } catch (e) { L.err = e.message; }
    if ($('ssLost')) $('ssLost').innerHTML = lostHtml();
    if ($('ssLostWait')) $('ssLostWait').textContent = L.waiting ? `หลุดหลังส่งรายงานล่าสุด ${L.waiting} แชท (จะอยู่ในรายงานรอบถัดไป)` : '';
  }
  window.ssLq = function(v) { L.q = v; if ($('ssLost')) $('ssLost').innerHTML = lostHtml(); };
  function lost(d) {
    const c = d.config || {};
    return `<div class="ss-card">
      <h3><span class="material-icons">report</span>แชทหลุด (3 วันล่าสุด)</h3>
      <div class="ss-note">แชทที่ถูกปิด โดยข้อความสุดท้ายเป็นของลูกค้า · รายงานส่งก่อนหมดกะ ${esc(c.lost_report_min ?? 10)} นาที · ถ้าลูกค้าทักมาใหม่และมีคนตอบแล้ว จะถูกลบออกจากรายงาน · ไม่หักยอด${c.lost_report === false ? ' · <span class="bad-tx">ปิดรายงานอยู่ (แท็บตั้งค่า)</span>' : ''}</div>
      <div class="ss-note" id="ssLostWait"></div>
      <div class="ss-tools"><span class="ss-find wide"><span class="material-icons">search</span><input class="ss-in" placeholder="ค้นหา ชื่อ / เว็บ / ลูกค้า / ข้อความ" value="${esc(L.q)}" oninput="ssLq(this.value)" autocomplete="off"></span></div>
      <div id="ssLost">${lostHtml()}</div>
    </div>`;
  }

  // ---------------------------------------------------------------- actions
  async function act(fn, okMsg) {
    if (S.busy) return;
    S.busy = true;
    try { await fn(); if (okMsg) toast('success', okMsg); await window.ssReload(); } catch (e) { Swal.fire('ไม่สำเร็จ', esc(e.message), 'error'); } finally { S.busy = false; }
  }
  window.ssSet = async function(key, value) {
    if (key === 'project_id') S.editProj = false;
    if (key === 'enabled' && value === true) {
      const r = await Swal.fire({ icon: 'question', title: 'เปิดบอทกระจายแชท?', html: 'บอทจะเริ่มแจกแชทในไลน์ที่ "ให้บอทดูแล" ภายใน 1 นาที', showCancelButton: true, confirmButtonText: 'เปิดบอท', cancelButtonText: 'ยกเลิก' });
      if (!r.isConfirmed) return;
    }
    await act((() => call('config_set', { key: key, value: value })), 'บันทึกแล้ว');
  };
  window.ssEdit = function(k, v) {
    S[k] = v;
    if (S.data) window.ssTab(S.tab);
    setTimeout((() => { const el = $(k === 'editApi' ? 'ssApiToken' : 'ssProject'); if (el) el.focus(); }), 50);
  };
  window.ssStep = function(key, value, lo, hi) {
    const v = Math.min(hi, Math.max(lo, Math.round(+value) || 0));
    if (key.startsWith('w:')) {
      const c = (S.data && S.data.config) || {};
      const o = Object.assign({ 'ปวดหนัก': 0, 'กินข้าว': 0, 'ปวดน้อย': 3 }, c.break_unanswered || {});
      o[key.slice(2)] = v;
      return window.ssSet('break_unanswered', o);
    }
    return window.ssSet(key, v);
  };
  window.ssSecret = function(key, inputId) {
    const v = ($(inputId).value || '').trim();
    if (!v) return toast('warning', 'ยังไม่ได้วางค่า');
    S.editApi = false;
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
