(function() {
  let ipData = {
    enabled: false,
    ips: []
  };
  let myIp = null;
  let myIps = [];
  let myIpChecked = false;
  let rtSub = null;
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, (c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c])));
  const $ = id => document.getElementById(id);
  const toast = m => {
    if (window.showToast) window.showToast(m);
  };
  const tfetch = (url, ms) => {
    const ctl = typeof AbortController !== 'undefined' ? new AbortController : null;
    const t = ctl ? setTimeout((() => ctl.abort()), ms || 5e3) : null;
    return fetch(url, ctl ? {
      signal: ctl.signal,
      cache: 'no-store'
    } : undefined).finally((() => {
      if (t) clearTimeout(t);
    }));
  };
  async function fetchMyIps() {
    if (typeof window.probeCurrentIps === 'function') {
      try {
        const ips = await window.probeCurrentIps();
        if (ips && ips.length) return ips;
      } catch (e) {}
    }
    const probes = [ async () => {
      const r = await tfetch('https://api.ipify.org?format=json');
      return (await r.json()).ip;
    }, async () => {
      const r = await tfetch('https://www.cloudflare.com/cdn-cgi/trace');
      const m = (await r.text()).match(/ip=([^\s]+)/);
      return m ? m[1] : null;
    }, async () => {
      const r = await tfetch('https://api64.ipify.org?format=json');
      return (await r.json()).ip;
    } ];
    const res = await Promise.all(probes.map((p => p().catch((() => null)))));
    const out = [];
    res.forEach((ip => { const n = ip ? window.ipNorm(ip) : ''; if (n && !out.includes(n)) out.push(n); }));
    return out;
  }
  function normalize(d) {
    const o = d && typeof d === 'object' ? d : {};
    return {
      enabled: !!o.enabled,
      ips: Array.isArray(o.ips) ? o.ips.filter((x => x && x.ip)) : []
    };
  }
  async function loadData() {
    try {
      const {data: data, error: error} = await appDB.from('settings').select('value').eq('key', 'ip_whitelist').maybeSingle();
      if (error) throw error;
      let v = data && data.value;
      if (typeof v === 'string') v = JSON.parse(v);
      ipData = normalize(v);
      return true;
    } catch (e) {
      console.error('โหลด ip_whitelist:', e);
      return false;
    }
  }
  async function saveData() {
    const {error: error} = await appDB.from('settings').upsert([ {
      key: 'ip_whitelist',
      value: JSON.stringify(ipData)
    } ]);
    if (error) {
      Swal.fire('บันทึกไม่สำเร็จ', error.message, 'error');
      return false;
    }
    return true;
  }
  async function mutate(fn) {
    if (!await loadData()) {
      Swal.fire('โหลดข้อมูลไม่สำเร็จ', 'ลองใหม่อีกครั้ง', 'error');
      return false;
    }
    const backup = JSON.parse(JSON.stringify(ipData));
    const r = await fn(ipData);
    if (r === false) {
      ipData = backup;
      render();
      return false;
    }
    if (await saveData()) {
      render();
      return true;
    }
    ipData = backup;
    render();
    return false;
  }
  // แคชประเทศ/ISP ไว้ 7 วันใน localStorage — ไม่ยิง ipwho.is ซ้ำทุกครั้งที่เปิดหน้า
  const GEO_LS = 'ip_allow_geo_v1', GEO_TTL = 7 * 864e5;
  let geoCache = {};
  try { const raw = JSON.parse(localStorage.getItem(GEO_LS) || '{}'); const now = Date.now(); Object.keys(raw).forEach((k => { if (raw[k] && raw[k].t && now - raw[k].t < GEO_TTL) geoCache[k] = raw[k].g; })); } catch (e) { geoCache = {}; }
  const geoPersist = () => { try { const o = {}; Object.keys(geoCache).forEach((k => { if (geoCache[k]) o[k] = { t: Date.now(), g: geoCache[k] }; })); window.safeSetItem ? window.safeSetItem(GEO_LS, JSON.stringify(o)) : localStorage.setItem(GEO_LS, JSON.stringify(o)); } catch (e) {} };
  async function fetchGeo(ip) {
    if (geoCache[ip] !== undefined) return geoCache[ip];
    try {
      const r = await tfetch(`https://ipwho.is/${encodeURIComponent(ip)}`, 6e3);
      const d = await r.json();
      geoCache[ip] = d && d.success ? {
        flag: d.flag && d.flag.emoji || '',
        country: d.country || '',
        isp: d.connection && d.connection.isp || ''
      } : null;
      if (geoCache[ip]) geoPersist();
    } catch (e) {
      geoCache[ip] = null;
    }
    return geoCache[ip];
  }
  const geoId = ip => 'ipGeo_' + String(ip).replace(/[^0-9a-zA-Z]/g, '_');
  function paintGeo(ip) {
    const g = geoCache[ip];
    const el = $(geoId(ip));
    if (el && g) el.textContent = ` · ${g.flag} ${g.country}${g.isp ? ' · ' + g.isp : ''}`;
  }
  function decorateGeo() {
    ipData.ips.filter((x => !x.ip.includes('*'))).forEach((x => {
      if (geoCache[x.ip] !== undefined) paintGeo(x.ip); else fetchGeo(x.ip).then((() => paintGeo(x.ip)));
    }));
  }
  // กติกาเทียบ/ตรวจรูปแบบ อยู่ที่เดียวใน global.js (ใช้ตัวเดียวกับตอน login) — หน้านี้บอก "เข้าได้" = login ก็ผ่านจริง
  const ipMatches = (ip, pattern) => window.ipRuleMatch(ip, pattern);
  const ipsAllowed = ips => (ips || []).some((ip => ipData.ips.some((x => ipMatches(ip, x.ip)))));
  const myIpAllowed = () => ipsAllowed(myIps);
  function renderHero() {
    const on = ipData.enabled;
    const hero = $('ipAllowHero');
    if (hero) {
      hero.classList.toggle('on', on);
      hero.classList.toggle('off', !on);
    }
    const ic = $('ipAllowHeroIcon');
    if (ic) ic.textContent = on ? 'lock' : 'lock_open';
    const st = $('ipStatStatus');
    if (st) st.textContent = on ? 'เปิดบังคับตรวจ IP อยู่' : 'ปิดอยู่ · ทุกคนเข้าได้';
    const tx = $('ipAllowHeroText');
    if (tx) tx.textContent = on ? `เข้าสู่ระบบได้เฉพาะจาก IP ในรายการ (${ipData.ips.length} รายการ) · ตรวจทุกคนรวมแอดมิน` : 'เปิดสวิตช์เมื่อพร้อม — จากนั้นเข้าสู่ระบบได้เฉพาะ IP ในรายการ (ตรวจทุกคนรวมแอดมิน)';
    const btn = $('ipAllowToggleBtn');
    if (btn) {
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-checked', on ? 'true' : 'false');
    }
    const lb = $('ipAllowToggleLbl');
    if (lb) lb.textContent = on ? 'เปิด' : 'ปิด';
    const c = $('ipStatCount');
    if (c) c.textContent = ipData.ips.length;
    const rg = $('ipStatRanges');
    if (rg) rg.textContent = ipData.ips.filter((x => x.ip.includes('*'))).length;
    const cnt = $('ipAllowCount');
    if (cnt) cnt.textContent = `${ipData.ips.length} รายการ`;
  }
  function renderMe() {
    const el = $('ipAllowMyIp');
    if (el) el.textContent = myIps.length ? myIps.join('  /  ') : (myIpChecked ? 'ตรวจสอบไม่ได้' : 'กำลังตรวจสอบ…');
    const st = $('ipAllowMyStatus');
    if (st) {
      if (!myIpChecked) {
        st.className = 'ia-me-st wait';
        st.textContent = 'กำลังตรวจสอบ';
      } else if (!myIp) {
        st.className = 'ia-me-st wait';
        st.textContent = 'ตรวจ IP ไม่ได้';
      } else if (myIpAllowed()) {
        st.className = 'ia-me-st ok';
        st.textContent = '✓ อยู่ในรายการ · เข้าระบบได้';
      } else {
        st.className = 'ia-me-st no';
        st.textContent = ipData.enabled ? '✕ ไม่อยู่ในรายการ · จะถูกให้ออกในรอบตรวจถัดไป' : '✕ ยังไม่อยู่ในรายการ';
      }
    }
    const b = $('ipAllowAddMeBtn');
    if (b) b.style.display = myIps.length && !myIpAllowed() ? '' : 'none';
  }
  window.ipAllowRenderList = function() {
    const list = $('ipAllowList');
    if (!list) return;
    if (ipData.ips.length === 0) {
      list.innerHTML = `<div class="ia-empty">ยังไม่มี IP ในรายการ — ถ้าเปิดบังคับตอนนี้ จะไม่มีใครเข้าระบบได้เลย</div>`;
      return;
    }
    const q = (($('ipAllowFilter') || {}).value || '').trim().toLowerCase();
    const rows = ipData.ips.filter((x => !q || x.ip.toLowerCase().includes(q) || String(x.note || '').toLowerCase().includes(q) || String(x.added_by || '').toLowerCase().includes(q)));
    if (!rows.length) {
      list.innerHTML = `<div class="ia-empty">ไม่พบ "${esc(q)}"</div>`;
      return;
    }
    list.innerHTML = rows.map((item => {
      const range = item.ip.includes('*');
      const me = myIps.some((ip => ipMatches(ip, item.ip)));
      const when = item.added_at ? new Date(item.added_at).toLocaleDateString('th-TH', {
        day: 'numeric',
        month: 'short',
        year: '2-digit'
      }) : '';
      return `<div class="ia-row">\n                <span class="ia-row-ic" style="--ic:${range ? '#a855f7' : '#10b981'};--ic-bg:${range ? 'rgba(168,85,247,.13)' : 'rgba(16,185,129,.13)'}"><span class="material-icons">${range ? 'lan' : 'computer'}</span></span>\n                <div style="flex:1;min-width:0">\n                    <div class="ia-row-ip"><span class="ia-mono">${esc(item.ip)}</span>${range ? '<span class="ia-tag range">ทั้งช่วง</span>' : ''}${me ? '<span class="ia-tag me">IP ของคุณ</span>' : ''}</div>\n                    <div class="ia-row-m">${esc(item.note || 'ไม่มีหมายเหตุ')} · เพิ่มโดย ${esc(item.added_by || '-')}${when ? ' · ' + esc(when) : ''}<span id="${geoId(item.ip)}"></span></div>\n                </div>\n                <button class="ia-del" data-ip="${esc(item.ip)}" onclick="ipAllowRemove(this.dataset.ip)" title="ลบ ${esc(item.ip)}" aria-label="ลบ ${esc(item.ip)}"><span class="material-icons">delete</span></button>\n            </div>`;
    })).join('');
    rows.forEach((x => {
      if (!x.ip.includes('*')) paintGeo(x.ip);
    }));
  };
  function render() {
    renderHero();
    renderMe();
    window.ipAllowRenderList();
  }
  window.ipAllowToggle = async function() {
    const turningOn = !ipData.enabled;
    if (turningOn) {
      if (ipData.ips.length === 0) {
        const ok = await Swal.fire({
          icon: 'warning',
          title: 'ยังไม่มี IP ในรายการ',
          text: 'ถ้าเปิดตอนนี้ จะไม่มีใครเข้าระบบได้เลย (รวมแอดมิน) ต้องการเปิดจริงไหม?',
          showCancelButton: true,
          confirmButtonText: 'เปิดเลย',
          cancelButtonText: 'ยกเลิก',
          confirmButtonColor: '#d33'
        });
        if (!ok.isConfirmed) return;
      } else if (!myIp) {
        const ok = await Swal.fire({
          icon: 'warning',
          title: 'ตรวจ IP ของคุณไม่ได้',
          text: 'ระบบยังไม่รู้ว่า IP ตอนนี้ของคุณอยู่ในรายการหรือไม่ ถ้าเปิดแล้ว IP ไม่ตรง คุณจะเข้ากลับไม่ได้หลังออกจากระบบ ต้องการเปิดเลยไหม?',
          showCancelButton: true,
          confirmButtonText: 'เปิดเลย',
          cancelButtonText: 'ยกเลิก',
          confirmButtonColor: '#d33'
        });
        if (!ok.isConfirmed) return;
      } else if (!myIpAllowed()) {
        const ok = await Swal.fire({
          icon: 'warning',
          title: 'IP ของคุณไม่อยู่ในรายการ',
          html: `IP ตอนนี้ <b class="ia-mono">${esc(myIps.join(' / '))}</b><br>ถ้าเปิด ระบบจะให้คุณออกในรอบตรวจถัดไป และ<b>เข้ากลับไม่ได้</b> จนกว่าจะใช้ IP ที่อยู่ในรายการ`,
          showCancelButton: true,
          showDenyButton: true,
          confirmButtonText: 'เปิดเลย',
          denyButtonText: 'เพิ่ม IP นี้แล้วเปิด',
          cancelButtonText: 'ยกเลิก',
          confirmButtonColor: '#d33',
          denyButtonColor: '#16a34a'
        });
        if (ok.isDenied) {
          const done = await mutate((d => {
            myIps.forEach((ip => {
              if (!d.ips.some((x => ipMatches(ip, x.ip)))) d.ips.push({
                ip: ip,
                note: 'เพิ่มอัตโนมัติก่อนเปิดบังคับ',
                added_by: window.currentUser && currentUser.username || '-',
                added_at: (new Date).toISOString()
              });
            }));
            d.enabled = true;
          }));
          if (done) {
            toast('🔒 เพิ่ม IP ของคุณ + เปิดบังคับแล้ว');
            decorateGeo();
          }
          return;
        }
        if (!ok.isConfirmed) return;
      }
    }
    let already = false;
    const done = await mutate((d => {
      // ค่าจริงใน DB ถูกคนอื่นเปลี่ยนไปแล้ว → ไม่เขียนทับ แค่แสดงค่าล่าสุด
      if (d.enabled === turningOn) { already = true; return false; }
      d.enabled = turningOn;
    }));
    if (already) return toast(turningOn ? 'มีคนเปิดบังคับไปแล้ว — แสดงค่าล่าสุดให้' : 'มีคนปิดไปแล้ว — แสดงค่าล่าสุดให้');
    if (done) toast(turningOn ? '🔒 เปิดบังคับตรวจ IP แล้ว' : '🔓 ปิดการตรวจ IP แล้ว');
  };
  window.ipAllowAdd = async function(ipArg, noteArg) {
    const ipEl = $('ipAllowNewIp'), noteEl = $('ipAllowNewNote');
    const rawIp = String(ipArg || (ipEl ? ipEl.value : ''));
    const note = String(noteArg !== undefined ? noteArg : noteEl ? noteEl.value : '').trim().slice(0, 80);
    const chk = window.ipRuleValidate(rawIp);
    if (!chk.ok) {
      Swal.fire({
        icon: 'warning',
        title: 'รูปแบบไม่ถูกต้อง',
        html: `<div style="margin-bottom:8px;color:var(--k-red-tx);font-weight:700">${esc(chk.err)}</div>กรอกเป็น IP เต็ม เช่น <b class="ia-mono">49.228.10.55</b><br>หรือทั้งช่วง ให้ลงท้ายด้วย <b class="ia-mono">.*</b> เช่น <b class="ia-mono">49.228.*</b> หรือ <b class="ia-mono">49.228.10.*</b><br><span style="font-size:12px;opacity:.8">IPv6 ใช้ได้ทั้งแบบเต็ม/ย่อ (::) และช่วงแบบ <b class="ia-mono">2405:9800:*</b></span>`
      });
      return false;
    }
    const ip = chk.value;
    if (chk.warn) {
      const ok = await Swal.fire({ icon: 'warning', title: 'ช่วงนี้กว้างมาก', text: chk.warn + ' ต้องการเพิ่มจริงไหม?', showCancelButton: true, confirmButtonText: 'เพิ่มเลย', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#d33' });
      if (!ok.isConfirmed) return false;
    }
    // ถูกกฎแบบช่วงที่มีอยู่ครอบอยู่แล้ว → ถามก่อน (ไม่ผิด แต่รายการจะรก)
    if (!ip.includes('*')) {
      const cover = ipData.ips.find((x => x.ip.includes('*') && ipMatches(ip, x.ip)));
      if (cover) {
        const ok = await Swal.fire({ icon: 'info', title: 'มีช่วงครอบอยู่แล้ว', html: `<b class="ia-mono">${esc(ip)}</b> เข้าได้อยู่แล้วเพราะตรงกับ <b class="ia-mono">${esc(cover.ip)}</b>${cover.note ? ' (' + esc(cover.note) + ')' : ''}<br>จะเพิ่มแยกอีกรายการไหม?`, showCancelButton: true, confirmButtonText: 'เพิ่มอยู่ดี', cancelButtonText: 'ไม่ต้อง' });
        if (!ok.isConfirmed) return false;
      }
    }
    let dup = false;
    const done = await mutate((d => {
      if (d.ips.some((x => window.ipNorm(x.ip) === ip || x.ip === ip))) {
        dup = true;
        return false;
      }
      d.ips.push({
        ip: ip,
        note: note,
        added_by: window.currentUser && currentUser.username || '-',
        added_at: (new Date).toISOString()
      });
    }));
    if (dup) {
      Swal.fire('ซ้ำ', 'IP นี้อยู่ในรายการแล้ว', 'info');
      return false;
    }
    if (done) {
      if (!ipArg) {
        if (ipEl) ipEl.value = '';
        if (noteEl) noteEl.value = '';
      }
      decorateGeo();
      toast('✅ เพิ่ม IP แล้ว');
    }
    return done;
  };
  window.ipAllowAddMyIp = async function() {
    if (!myIps.length) return Swal.fire('ยังไม่ทราบ IP', 'กำลังตรวจสอบ IP ของคุณ ลองใหม่อีกครั้ง', 'info');
    // เพิ่มทุก IP ที่ตรวจเจอ (ทั้ง v4 และ v6) ที่ยังไม่อยู่ในรายการ
    let any = false;
    for (const ip of myIps) {
      if (ipData.ips.some((x => ipMatches(ip, x.ip)))) continue;
      if (await window.ipAllowAdd(ip, 'เพิ่มจากปุ่ม IP ของฉัน')) any = true;
    }
    return any;
  };
  window.ipAllowRemove = async function(ip) {
    if (typeof ip === 'number') ip = (ipData.ips[ip] || {}).ip;
    const item = ipData.ips.find((x => x.ip === ip));
    if (!item) return;
    const rest = ipData.ips.filter((x => x.ip !== ip));
    const lastForMe = ipData.enabled && myIps.length && ipsAllowed(myIps) && !myIps.some((mip => rest.some((x => ipMatches(mip, x.ip)))));
    const emptyWhileOn = ipData.enabled && rest.length === 0;
    const ok = await Swal.fire({
      icon: lastForMe || emptyWhileOn ? 'warning' : 'question',
      title: emptyWhileOn ? 'รายการจะว่างทั้งที่เปิดบังคับอยู่!' : lastForMe ? 'นี่คือ IP ที่คุณใช้อยู่!' : `ลบ ${ip}?`,
      html: emptyWhileOn ? 'ลบแล้วจะไม่มี IP ไหนเข้าระบบได้เลย (รวมแอดมิน) ยืนยันลบไหม?' : lastForMe ? 'ลบแล้วระบบจะให้คุณออกในรอบตรวจถัดไป และเข้ากลับไม่ได้จนกว่าจะใช้ IP ในรายการ ยืนยันลบไหม?' : `${esc(item.note || '')}`,
      showCancelButton: true,
      confirmButtonText: 'ลบ',
      cancelButtonText: 'ยกเลิก',
      confirmButtonColor: '#d33'
    });
    if (!ok.isConfirmed) return;
    const done = await mutate((d => {
      const i = d.ips.findIndex((x => x.ip === ip));
      if (i === -1) return false;
      d.ips.splice(i, 1);
    }));
    if (done) toast('🗑️ ลบแล้ว');
  };
  window.ipAllowTest = function() {
    const inp = $('ipTestInput'), out = $('ipTestResult');
    if (!inp || !out) return;
    const raw = inp.value.trim();
    if (!raw) {
      out.innerHTML = '';
      return;
    }
    const chk = window.ipRuleValidate(raw);
    if (!chk.ok || chk.value.includes('*')) {
      out.innerHTML = `<div class="ia-res mute">ต้องพิมพ์ IP เต็ม (ไม่ใช่ช่วง) — ${esc(chk.ok ? 'ช่วง * ใช้ทดสอบไม่ได้' : chk.err)}</div>`;
      return;
    }
    const ip = chk.value;
    const hit = ipData.ips.find((x => ipMatches(ip, x.ip)));
    if (!ipData.enabled) {
      out.innerHTML = `<div class="ia-res mute">ระบบปิดอยู่ ตอนนี้ IP ไหนก็เข้าได้ · ถ้าเปิด: ${hit ? `<b style="color:var(--k-green-tx)">เข้าได้</b> (ตรงกับ <span class="ia-mono">${esc(hit.ip)}</span>)` : '<b style="color:var(--k-red-tx)">ถูกบล็อก</b>'}</div>`;
    } else if (hit) {
      out.innerHTML = `<div class="ia-res ok">✓ เข้าได้ — ตรงกับ <b class="ia-mono">${esc(hit.ip)}</b>${hit.note ? ' (' + esc(hit.note) + ')' : ''}</div>`;
    } else {
      out.innerHTML = `<div class="ia-res no">✕ ถูกบล็อก — ไม่ตรงกับรายการไหนเลย</div>`;
    }
  };
  window.ipAllowLoadBlocked = async function() {
    const box = $('ipBlockedList');
    if (!box) return;
    try {
      // "วันนี้" = ตั้งแต่ 08:00 ของวันทำงาน (00:00–07:59 นับเป็นเมื่อวาน) กติกาเดียวกับหน้าอื่น
      const today = typeof window.serverNow === 'function' ? window.serverNow() : new Date;
      if (today.getHours() < 8) today.setDate(today.getDate() - 1);
      today.setHours(8, 0, 0, 0);
      const [listRes, cntRes] = await Promise.all([ appDB.from('system_logs').select('created_at, performed_by, target_details').eq('action_type', 'ถูกบล็อก IP').order('created_at', {
        ascending: false
      }).limit(20), appDB.from('system_logs').select('id', {
        count: 'exact',
        head: true
      }).eq('action_type', 'ถูกบล็อก IP').gte('created_at', today.toISOString()) ]);
      if (listRes.error) throw listRes.error;
      const logs = listRes.data || [];
      const b = $('ipStatBlocked');
      if (b) b.textContent = typeof cntRes.count === 'number' ? cntRes.count : logs.filter((l => new Date(l.created_at) >= today)).length;
      if (!logs.length) {
        box.innerHTML = `<div class="ia-empty">ยังไม่มีใครถูกบล็อก 🎉</div>`;
        return;
      }
      box.innerHTML = logs.map((l => {
        const m = (l.target_details || '').match(/IP\s+([0-9a-fA-F:.]+)/);
        const ip = m ? m[1] : null;
        const t = l.created_at ? new Date(l.created_at).toLocaleString('th-TH', {
          day: '2-digit',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit'
        }) : '-';
        const canAllow = ip && !ipData.ips.some((x => ipMatches(ip, x.ip)));
        return `<div class="ia-blk">\n                    <span class="material-icons" style="color:var(--k-red-tx)">gpp_bad</span>\n                    <div style="flex:1;min-width:0">\n                        <div class="ia-blk-n">${esc(l.performed_by || '-')}${ip ? `<span class="ia-blk-ip">${esc(ip)}</span>` : ''}</div>\n                        <div class="ia-blk-t">${esc(t)}</div>\n                    </div>\n                    ${canAllow ? `<button class="ia-allow" data-ip="${esc(ip)}" data-who="${esc(l.performed_by || '')}" onclick="ipAllowFromBlocked(this)">+ อนุญาต</button>` : ''}\n                </div>`;
      })).join('');
    } catch (e) {
      box.innerHTML = `<div class="ia-empty">โหลดประวัติไม่สำเร็จ</div>`;
    }
  };
  window.ipAllowFromBlocked = async function(btn) {
    const ok = await window.ipAllowAdd(btn.dataset.ip, `อนุญาตจากประวัติบล็อก (${btn.dataset.who})`);
    if (ok) window.ipAllowLoadBlocked();
  };
  window.initIpAllowApp = async function() {
    const canUse = canPerm('ip_allow') || typeof window.hasUserPerm === 'function' && window.hasUserPerm('ip_allow');
    const app = $('ipAllowApp'), noPerm = $('ipAllowNoPerm');
    if (!canUse) {
      if (noPerm) noPerm.classList.remove('hidden');
      if (app) {
        app.classList.add('hidden');
        app.style.display = 'none';
      }
      return;
    }
    if (noPerm) noPerm.classList.add('hidden');
    if (app) {
      app.classList.remove('hidden');
      app.style.display = 'flex';
    }
    myIpChecked = false;
    await loadData();
    render();
    window.ipAllowLoadBlocked();
    decorateGeo();
    // realtime: แอดมินอีกคนแก้รายการ/สวิตช์ → หน้านี้อัปเดตเอง ไม่ค้างค่าเก่า
    try {
      if (rtSub) { try { appDB.removeChannel(rtSub); } catch (e) {} }
      rtSub = appDB.channel('ip-allow-live').on('postgres_changes', { event: '*', schema: 'public', table: 'settings', filter: 'key=eq.ip_whitelist' }, (() => {
        clearTimeout(window._ipAllowRtTimer);
        window._ipAllowRtTimer = setTimeout((async () => { if (await loadData()) { render(); decorateGeo(); } }), 300);
      })).subscribe();
      if (typeof window.registerPageSubscription === 'function') window.registerPageSubscription(rtSub);
    } catch (e) {}
    myIps = await fetchMyIps();
    myIp = myIps[0] || null;
    myIpChecked = true;
    render();
  };
})();
