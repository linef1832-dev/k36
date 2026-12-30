function _fpCanvas() {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 280;
    canvas.height = 60;
    const ctx = canvas.getContext('2d');
    if (!ctx) return 'no-canvas';
    ctx.textBaseline = 'top';
    ctx.font = '14px "Arial"';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#f60';
    ctx.fillRect(125, 1, 62, 20);
    ctx.fillStyle = '#069';
    ctx.fillText('FP-Check 🌐 ตรวจสอบ', 2, 15);
    ctx.fillStyle = 'rgba(102, 204, 0, 0.7)';
    ctx.fillText('FP-Check 🌐 ตรวจสอบ', 4, 17);
    return canvas.toDataURL();
  } catch (e) {
    return 'canvas-err';
  }
}

function _fpWebGL() {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (!gl) return 'no-webgl';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const vendor = ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : '';
    const renderer = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '';
    return `${vendor}|${renderer}`;
  } catch (e) {
    return 'webgl-err';
  }
}

async function _fpHash(text) {
  try {
    const buf = (new TextEncoder).encode(text);
    const hash = await crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(hash)).map((b => b.toString(16).padStart(2, '0'))).join('').substring(0, 16);
  } catch (e) {
    let h = 0;
    for (let i = 0; i < text.length; i++) {
      h = (h << 5) - h + text.charCodeAt(i);
      h |= 0;
    }
    return Math.abs(h).toString(16).padStart(16, '0').substring(0, 16);
  }
}

window.getBrowserFingerprint = async function() {
  const parts = [ navigator.userAgent || '', navigator.language || '', (navigator.languages || []).join(','), navigator.platform || '', `${screen.width}x${screen.height}x${screen.colorDepth}`, `${screen.availWidth}x${screen.availHeight}`, window.devicePixelRatio || 1, (() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch (e) {
      return '';
    }
  })(), (new Date).getTimezoneOffset(), navigator.hardwareConcurrency || 0, navigator.deviceMemory || 0, navigator.maxTouchPoints || 0, _fpCanvas(), _fpWebGL(), navigator.cookieEnabled ? 1 : 0, 'ontouchstart' in window ? 1 : 0 ];
  return await _fpHash(parts.join('||'));
};

window.getBrowserFingerprintCached = async function() {
  const cached = sessionStorage.getItem('__device_fp');
  if (cached && cached.length === 16) return cached;
  const fp = await window.getBrowserFingerprint();
  sessionStorage.setItem('__device_fp', fp);
  return fp;
};

function setupPinInputs() {
  const inputs = document.querySelectorAll('.pin-box');
  if (inputs.length === 0) return;
  inputs.forEach(((input, index) => {
    input.addEventListener('input', (e => {
      e.target.value = e.target.value.replace(/[^0-9]/g, '');
      const val = e.target.value;
      if (val.length >= 1) {
        if (val.length > 1) e.target.value = val.slice(0, 1);
        if (index < inputs.length - 1) inputs[index + 1].focus();
        checkAutoSubmit();
      }
    }));
    input.addEventListener('keydown', (e => {
      if (e.key === 'Backspace' && !e.target.value && index > 0) {
        inputs[index - 1].focus();
        inputs[index - 1].value = '';
      }
      if (e.key === 'ArrowLeft' && index > 0) inputs[index - 1].focus();
      if (e.key === 'ArrowRight' && index < inputs.length - 1) inputs[index + 1].focus();
    }));
    input.addEventListener('select', (e => e.preventDefault()));
    input.addEventListener('click', (e => e.target.select()));
  }));
}

function handlePinPaste(e) {
  e.preventDefault();
  const pasteData = (e.clipboardData || window.clipboardData).getData('text');
  const pin = pasteData.replace(/\D/g, '').substring(0, 6);
  const inputs = document.querySelectorAll('.pin-box');
  pin.split('').forEach(((char, index) => {
    if (inputs[index]) inputs[index].value = char;
  }));
  const nextIndex = Math.min(pin.length, inputs.length - 1);
  if (pin.length === 6) {
    inputs[inputs.length - 1].focus();
    checkAutoSubmit();
  } else {
    inputs[nextIndex].focus();
  }
}

function getPinValue() {
  let pin = '';
  document.querySelectorAll('.pin-box').forEach((input => pin += input.value));
  return pin;
}

function clearPinInputs() {
  document.querySelectorAll('.pin-box').forEach((input => input.value = ''));
}

window.k36ForcePinChange = async function(user, oldPin, firstSet) {
  Swal.close();
  clearPinInputs();
  const field = (id, label) => `<div style="text-align:left;margin-bottom:12px"><div style="font-size:13px;color:var(--k-tx3);margin-bottom:6px">${label}</div><input id="${id}" type="password" inputmode="numeric" autocomplete="off" maxlength="6" oninput="this.value=this.value.replace(/[^0-9]/g,'')" style="width:100%;padding:12px 14px;font-size:20px;letter-spacing:6px;text-align:center;border-radius:12px;border:1px solid var(--k-line);background:var(--k-bg2);color:var(--k-tx-strong)"></div>`;
  const r = await Swal.fire({
    html: `\n      <div style="padding:8px 4px">\n        <div style="width:60px;height:60px;margin:0 auto 14px;background:rgba(234,179,8,0.12);border-radius:50%;display:flex;align-items:center;justify-content:center;border:2px solid rgba(234,179,8,0.3)">\n          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#eab308" stroke-width="2.3" stroke-linecap="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>\n        </div>\n        <div style="font-size:18px;font-weight:800;color:var(--k-tx-strong);margin-bottom:6px">ตั้ง PIN ใหม่เพื่อความปลอดภัย</div>\n        <div style="font-size:13px;color:var(--k-tx3);margin-bottom:16px">PIN เดิมคาดเดาง่ายเกินไป กรุณาตั้งใหม่ (ห้ามเลขซ้ำ เช่น 000000 หรือเลขเรียง เช่น 123456)</div>\n        ${field('npNew', 'PIN ใหม่ (6 หลัก)')}\n        ${field('npConfirm', 'ยืนยัน PIN ใหม่')}\n        <div id="npErr" style="font-size:13px;color:#f87171;min-height:18px;text-align:center"></div>\n      </div>`,
    background: '#0b1120',
    backdrop: 'rgba(0,0,0,0.8)',
    allowOutsideClick: false,
    allowEscapeKey: false,
    showConfirmButton: true,
    confirmButtonText: 'บันทึก PIN ใหม่',
    confirmButtonColor: '#047857',
    customClass: { popup: 'rounded-3xl border border-yellow-900/40', confirmButton: 'rounded-xl font-bold px-6' },
    didOpen: () => { const e = document.getElementById('npNew'); if (e) e.focus(); },
    preConfirm: async () => {
      const a = (document.getElementById('npNew') || {}).value || '';
      const b = (document.getElementById('npConfirm') || {}).value || '';
      const err = document.getElementById('npErr');
      const fail = m => { if (err) err.textContent = m; return false; };
      if (a.length !== 6) return fail('PIN ต้องเป็นตัวเลข 6 หลัก');
      if (a !== b) return fail('PIN ทั้งสองช่องไม่ตรงกัน');
      if (a === oldPin) return fail('ต้องไม่ซ้ำกับ PIN เดิม');
      Swal.showLoading();
      let res, error;
      try {
        const out = await appDB.rpc('set_user_pin', { p_user_id: user.id, p_old_pin: firstSet ? a : oldPin, p_new_pin: a });
        res = out.data; error = out.error;
      } catch (e) { error = e; }
      Swal.hideLoading();
      if (error) return fail('เชื่อมต่อไม่สำเร็จ ลองใหม่');
      if (!res || !res.ok) {
        if (res && res.reason === 'weak') return fail('PIN นี้ง่ายเกินไป ลองเลขอื่น');
        if (res && res.reason === 'invalid') return fail('PIN ต้องเป็นตัวเลข 6 หลัก');
        if (res && res.reason === 'wrong_old_pin') return fail('หมดเวลา กรุณาปิดแล้วเข้าสู่ระบบใหม่');
        return fail('บันทึกไม่สำเร็จ');
      }
      return true;
    }
  });
  if (r.isConfirmed) {
    await Swal.fire({ icon: 'success', title: 'ตั้ง PIN ใหม่สำเร็จ!', text: 'กรุณาเข้าสู่ระบบด้วย PIN ใหม่', timer: 2600, timerProgressBar: true, showConfirmButton: false });
    clearPinInputs();
  }
};

function checkAutoSubmit() {
  const pin = getPinValue();
  if (pin.length === 6) {
    setTimeout((() => {
      const form = document.getElementById('loginForm');
      if (form) form.dispatchEvent(new Event('submit', {
        cancelable: true,
        bubbles: true
      }));
    }), 100);
  }
}

const HEARTBEAT_INTERVAL_MS = 5 * 60 * 1e3;

const PROBE_TIMEOUT_MS = 5e3;

window._ipHeartbeatInterval = null;

window._lastKnownIp = null;

window._lastKnownFp = null;

window._ipFailCount = 0;

window._ipVisibilityHandlerAttached = false;

window._ipProbe = {
  p: null,
  ts: 0
};

window._finishLoginAfterIp = async function(user, remember) {
  if (remember) window.safeSetItem('remember_me_name', user.username); else localStorage.removeItem('remember_me_name');
  if (typeof window.pinSuccessAnim === 'function') window.pinSuccessAnim();
  if (typeof window._loginBeepSuccess === 'function') window._loginBeepSuccess();
  await new Promise((r => setTimeout(r, 120)));
  clearPinInputs();
  Swal.close();
  currentUser = user;
  user._loginAt = Date.now();
  sessionStorage.setItem('user_platinum_plus', JSON.stringify(user));
  if (typeof window.subscribeUserChanges === 'function') window.subscribeUserChanges();
  if (typeof window.subscribeBoardEvents === 'function') window.subscribeBoardEvents();
  recordUserLoginIP(user).then((() => window.startIpHeartbeat()));
  if (typeof window.startVersionWatch === 'function') window.startVersionWatch();
  if (typeof applySidebarPermissions === 'function') applySidebarPermissions();
  document.getElementById('login-container').innerHTML = '';
  document.getElementById('main-layout').classList.remove('hidden');
  showPage('dashboard');
};

window._waitForAllowedIp = function(user, remember, ipCfg, matchesFn, firstIp) {
  let timer = null;
  let checking = false;
  Swal.fire({
    html: `\n            <div style="padding:16px 8px">\n                <div style="width:64px;height:64px;margin:0 auto 16px;background:rgba(232,193,90,0.1);border-radius:50%;display:flex;align-items:center;justify-content:center;border:2px solid rgba(232,193,90,0.35)">\n                    <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#E8C15A" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2 4 5v6c0 5 3.4 9.7 8 11 4.6-1.3 8-6 8-11V5l-8-3z"/></svg>\n                </div>\n                <div style="font-size:18px;font-weight:800;color:var(--k-tx-strong);margin-bottom:8px">IP ยังไม่ได้รับอนุญาต</div>\n                <div style="font-size:13px;color:var(--k-tx3);line-height:1.8">\n                    IP ปัจจุบัน: <span id="ipWaitCur" style="font-family:monospace;color:var(--k-red-tx);font-weight:700">${String(firstIp || 'ตรวจไม่ได้').replace(/[&<>"']/g, (c => '&#' + c.charCodeAt(0) + ';'))}</span>\n                    <span style="display:inline-block;width:10px;height:10px;border:2px solid #E8C15A;border-top-color:transparent;border-radius:50%;margin-left:6px;vertical-align:-1px;animation:ipspin 0.8s linear infinite"></span><br>\n                    เปิด VPN ให้ตรง IP ที่กำหนดได้เลย<br><b style="color:var(--k-gold-tx)">ระบบเช็คให้อัตโนมัติ ผ่านปุ๊บพาเข้าทันที</b>\n                </div>\n                <style>@keyframes ipspin{to{transform:rotate(360deg)}}</style>\n            </div>`,
    background: '#0b1120',
    backdrop: 'rgba(0,0,0,0.85)',
    allowOutsideClick: false,
    showConfirmButton: true,
    confirmButtonText: 'ยกเลิก',
    confirmButtonColor: '#334155',
    customClass: {
      popup: 'rounded-3xl border border-yellow-900/40',
      confirmButton: 'rounded-xl font-bold px-6'
    },
    didOpen: () => {
      let tick = 0;
      timer = setInterval((async () => {
        if (checking) return;
        checking = true;
        try {
          // โหลดรายการ IP ล่าสุดทุก ~12 วิ — แอดมินเพิ่ม IP ให้ / ปิดบังคับ ระหว่างรอ ก็เข้าได้เลย (เดิมใช้รายการตอนกดล็อกอินตลอด)
          if (++tick % 3 === 0) {
            try {
              const { data: row, error: err } = await appDB.from('settings').select('value').eq('key', 'ip_whitelist').maybeSingle();
              if (!err) {
                const fresh = window.ipCfgParse(row && row.value);
                if (!fresh || !fresh.enabled) {
                  clearInterval(timer);
                  timer = null;
                  await window._finishLoginAfterIp(user, remember);
                  return;
                }
                ipCfg = fresh;
              }
            } catch (e) {}
          }
          const ips = await probeCurrentIps();
          const ip = ips[0] || null;
          window._ipProbe = {
            p: Promise.resolve(ip),
            ts: Date.now()
          };
          const el = document.getElementById('ipWaitCur');
          if (el && ips.length) el.textContent = ips.join(' / ');
          const ok = window.ipAnyMatch(ips, ipCfg.ips || []);
          if (ok) {
            clearInterval(timer);
            timer = null;
            if (el) el.style.color = '#4ade80';
            try {
              await appDB.from('system_logs').insert([ {
                action_type: 'IP ผ่านหลังเปิด VPN',
                performed_by: user.username,
                target_details: `IP ใหม่ ${ip} อยู่ในรายการอนุญาต — เข้าระบบอัตโนมัติ`
              } ]);
            } catch (e) {}
            await window._finishLoginAfterIp(user, remember);
          }
        } finally {
          checking = false;
        }
      }), 4e3);
    },
    willClose: () => {
      if (timer) clearInterval(timer);
    }
  });
};

window.prewarmIpProbe = function() {
  if (window._ipProbe.p && Date.now() - window._ipProbe.ts < 12e4) return window._ipProbe.p;
  window._ipProbe = {
    p: probeCurrentIp().catch((() => null)),
    ts: Date.now()
  };
  return window._ipProbe.p;
};

// ตรวจทุกช่องทางพร้อมกัน แล้วคืน IP ทุกตัวที่เจอ (v4 และ v6) — เทียบ whitelist ให้ผ่านถ้าตัวใดตัวหนึ่งอยู่ในรายการ
async function probeCurrentIps() {
  const fns = ipProbeFns();
  const res = await Promise.all(fns.map((f => f().catch((() => null)))));
  const out = [];
  res.forEach((ip => { const n = ip && typeof window.ipNorm === 'function' ? window.ipNorm(ip) : ip; if (n && !out.includes(n)) out.push(n); }));
  return out;
}
window.probeCurrentIps = probeCurrentIps;
// ผ่านทันทีเมื่อ IP ตัวแรกที่ตอบกลับมาตรงรายการ (ใช้ผลที่อุ่นไว้ด้วย) — คืน false เมื่อทุกช่องทางตอบแล้วไม่มีตัวไหนตรง
function probeAnyMatch(list, fresh) {
  const srcs = ipProbeFns().map((f => f()));
  // ผลที่อุ่นไว้ใช้ได้เฉพาะตอนเพิ่งตรวจ (≤ 30 วิ) — ไม่งั้น IP เก่าตอนล็อกอินจะทำให้ "ผ่าน" ตลอด แม้ปิด VPN ไปแล้ว
  if (!fresh && window._ipProbe && window._ipProbe.p && Date.now() - (window._ipProbe.ts || 0) < 3e4) srcs.unshift(window._ipProbe.p);
  if (!srcs.length) return Promise.resolve(false);
  return new Promise((res => {
    let left = srcs.length;
    srcs.forEach((p => Promise.resolve(p).then((ip => {
      const n = ip && typeof window.ipNorm === 'function' ? window.ipNorm(ip) : ip;
      if (n && window.ipAnyMatch([ n ], list)) res(true);
    })).catch((() => {})).finally((() => { if (--left === 0) res(false); }))));
  }));
}

function ipProbeFns() {
  return [ async () => {
    const ctrl = new AbortController;
    const t = setTimeout((() => ctrl.abort()), PROBE_TIMEOUT_MS);
    try {
      const r = await fetch('https://api.ipify.org?format=json', {
        signal: ctrl.signal
      });
      const d = await r.json();
      return d.ip || null;
    } finally {
      clearTimeout(t);
    }
  }, async () => {
    const ctrl = new AbortController;
    const t = setTimeout((() => ctrl.abort()), PROBE_TIMEOUT_MS);
    try {
      const r = await fetch('https://www.cloudflare.com/cdn-cgi/trace', {
        signal: ctrl.signal
      });
      const txt = await r.text();
      const m = txt.match(/ip=([^\s]+)/);
      return m ? m[1] : null;
    } finally {
      clearTimeout(t);
    }
  }, async () => {
    const ctrl = new AbortController;
    const t = setTimeout((() => ctrl.abort()), PROBE_TIMEOUT_MS);
    try {
      const r = await fetch('https://api64.ipify.org?format=json', {
        signal: ctrl.signal
      });
      const d = await r.json();
      return d.ip || null;
    } finally {
      clearTimeout(t);
    }
  } ];
}

async function probeCurrentIp() {
  for (const probe of ipProbeFns()) {
    try {
      const ip = await probe();
      if (ip) return ip;
    } catch (e) {}
  }
  return null;
}

async function fetchIpDetails(ip) {
  const fallback = {
    ip: ip || 'unknown',
    country: '-',
    city: '-',
    isp: '-',
    latitude: null,
    longitude: null,
    timezone: null,
    asn: null
  };
  try {
    const ctrl = new AbortController;
    const t = setTimeout((() => ctrl.abort()), PROBE_TIMEOUT_MS);
    const r = await fetch(`https://ipapi.co/${ip}/json/`, {
      signal: ctrl.signal
    });
    clearTimeout(t);
    if (r.ok) {
      const d = await r.json();
      if (!d.error) {
        return {
          ip: d.ip || ip,
          country: d.country_name || '-',
          city: d.city || '-',
          isp: d.org || '-',
          latitude: d.latitude || null,
          longitude: d.longitude || null,
          timezone: d.timezone || null,
          asn: d.asn || null
        };
      }
    }
  } catch (e) {}
  try {
    const ctrl = new AbortController;
    const t = setTimeout((() => ctrl.abort()), PROBE_TIMEOUT_MS);
    const r = await fetch(`https://ipwho.is/${ip}`, {
      signal: ctrl.signal
    });
    clearTimeout(t);
    if (r.ok) {
      const d = await r.json();
      if (d.success !== false) {
        return {
          ip: d.ip || ip,
          country: d.country || '-',
          city: d.city || '-',
          isp: d.connection && d.connection.isp || '-',
          latitude: d.latitude || null,
          longitude: d.longitude || null,
          timezone: d.timezone || null,
          asn: d.connection && d.connection.asn ? String(d.connection.asn) : null
        };
      }
    }
  } catch (e) {}
  return fallback;
}

async function writeIpLog(user, ipInfo, eventType, fingerprint) {
  if (!user || !user.id || !appDB) return;
  try {
    await appDB.from('user_ip_logs').insert([ {
      user_id: user.id,
      username: user.username,
      ip_address: ipInfo.ip,
      user_agent: navigator.userAgent,
      country: ipInfo.country,
      city: ipInfo.city,
      isp: ipInfo.isp,
      event_type: eventType,
      fingerprint: fingerprint || null,
      latitude: ipInfo.latitude || null,
      longitude: ipInfo.longitude || null,
      timezone: ipInfo.timezone || null,
      asn: ipInfo.asn || null
    } ]);
  } catch (err) {
    console.warn('IP log error:', err);
  }
}

async function recordUserLoginIP(user) {
  if (!user || !user.id || !appDB) return;
  const [ip, fp] = await Promise.all([ probeCurrentIp(), window.getBrowserFingerprintCached() ]);
  if (!ip) {
    await writeIpLog(user, {
      ip: 'unknown',
      country: '-',
      city: '-',
      isp: '-'
    }, 'login', fp);
    window._lastKnownFp = fp;
    sessionStorage.setItem('last_known_fp', fp);
    return;
  }
  const details = await fetchIpDetails(ip);
  await writeIpLog(user, details, 'login', fp);
  window._lastKnownIp = ip;
  window._lastKnownFp = fp;
  sessionStorage.setItem('last_known_ip', ip);
  sessionStorage.setItem('last_known_fp', fp);
}

async function checkIpHeartbeat() {
  const userStr = sessionStorage.getItem('user_platinum_plus');
  if (!userStr) {
    stopIpHeartbeat();
    return;
  }
  let user;
  try {
    user = JSON.parse(userStr);
  } catch (e) {
    return;
  }
  if (!user || !user.id) return;
  if (document.hidden) return;
  const [ip, fp] = await Promise.all([ probeCurrentIp(), window.getBrowserFingerprintCached() ]);
  if (!ip) {
    window._ipFailCount++;
    if (window._ipFailCount >= 3) {
      console.warn('[IP Watch] เช็ค IP ล้มเหลว 3 ครั้งติดต่อกัน');
      window._ipFailCount = 0;
    }
    return;
  }
  window._ipFailCount = 0;
  // เปิดบังคับ IP อยู่ และ IP หลุดจากรายการระหว่างใช้งาน → เตะออก (เดิมแค่บันทึก log)
  if (!window._ipGateBusy) {
    window._ipGateBusy = true;
    try {
      const ok = await window.ipWhitelistGate(user, 'heartbeat');
      if (ok === false) return;
    } catch (e) {} finally {
      window._ipGateBusy = false;
    }
  }
  const lastIp = window._lastKnownIp || sessionStorage.getItem('last_known_ip');
  const lastFp = window._lastKnownFp || sessionStorage.getItem('last_known_fp');
  const ipChanged = lastIp && lastIp !== ip;
  const fpChanged = lastFp && lastFp !== fp;
  if (!ipChanged && !fpChanged && lastIp && lastFp) return;
  if (!lastIp || !lastFp) {
    window._lastKnownIp = ip;
    window._lastKnownFp = fp;
    sessionStorage.setItem('last_known_ip', ip);
    sessionStorage.setItem('last_known_fp', fp);
    return;
  }
  const details = ipChanged ? await fetchIpDetails(ip) : {
    ip: ip,
    country: '-',
    city: '-',
    isp: '-'
  };
  if (ipChanged) {
    console.log(`[IP Watch] IP changed: ${lastIp} → ${ip}`);
    await writeIpLog(user, details, 'ip_change', fp);
    window._lastKnownIp = ip;
    sessionStorage.setItem('last_known_ip', ip);
  }
  if (fpChanged) {
    console.warn(`[FP Watch] Fingerprint changed: ${lastFp} → ${fp} - อาจมีการสลับเครื่อง!`);
    await writeIpLog(user, details, 'fp_change', fp);
    window._lastKnownFp = fp;
    sessionStorage.setItem('last_known_fp', fp);
  }
}

// ===== ด่าน IP หลังล็อกอิน: ใช้ตอนรีเฟรชหน้า (restore) และ heartbeat =====
// คืน true = ผ่าน/ไม่ได้เปิดบังคับ/เช็คไม่ได้ (ไม่เตะคนที่ยืนยันตัวแล้วเพราะเน็ตสะดุด) · false = ถูกเตะออกและแสดงหน้ารอ VPN แล้ว
window.ipWhitelistGate = async function(user, where, cfgPromise) {
  if (!appDB || !user || !user.id) return true;
  let cfg = null;
  try {
    const {data: row, error: err} = await (cfgPromise || appDB.from('settings').select('value').eq('key', 'ip_whitelist').maybeSingle());
    if (err) throw err;
    cfg = window.ipCfgParse(row && row.value);
  } catch (e) {
    return true;   // โหลดค่าไม่ได้เพราะเน็ต/DB สะดุด → ไม่เตะคนที่ล็อกอินแล้ว (ตั้งใจ)
  }
  if (!cfg || !cfg.enabled) return true;
  // เร็วก่อน: ช่องทางไหนตอบมาแล้ว IP ตรงรายการ → ผ่านทันที ไม่ต้องรอช่องทางที่ช้า (เดิมรอครบทุกช่องทาง สูงสุด 5 วิ)
  if (await probeAnyMatch(cfg.ips || [], where === 'heartbeat')) return true;
  const ips = await probeCurrentIps();
  if (!ips.length) return true;
  if (window.ipAnyMatch(ips, cfg.ips || [])) return true;
  const shown = ips.join(' / ');
  try {
    await appDB.from('system_logs').insert([ {
      action_type: 'ถูกบล็อก IP',
      performed_by: user.username,
      target_details: `${where === 'heartbeat' ? 'IP เปลี่ยนระหว่างใช้งานเป็น' : 'รีเฟรชหน้าจาก IP'} ${shown} ซึ่งไม่อยู่ในรายการที่อนุญาต — ให้ออกจากระบบ`
    } ]);
  } catch (e) {}
  const remember = !!localStorage.getItem('remember_me_name');
  if (typeof window.stopIpHeartbeat === 'function') window.stopIpHeartbeat();
  sessionStorage.removeItem('user_platinum_plus');
  sessionStorage.removeItem('k36_tok');
  sessionStorage.removeItem('last_known_ip');
  try { window.cleanupPageSubscriptions && window.cleanupPageSubscriptions(); window.cleanupPageIntervals && window.cleanupPageIntervals(); } catch (e) {}
  currentUser = null;
  window.currentUser = null;
  const ml = document.getElementById('main-layout');
  if (ml) ml.classList.add('hidden');
  const ld = document.getElementById('loading');
  if (ld) ld.classList.add('hidden');
  try { await showLogin(); } catch (e) {}
  window._waitForAllowedIp(user, remember, cfg, window.ipRuleMatch, shown);
  return false;
};

// ===== ตรวจ IP ถี่ (เฉพาะตอนเปิดบังคับ IP) — เปลี่ยน/ปิด VPN ระหว่างใช้งาน → หลุดภายใน ~30 วิ =====
// ค่า ip_whitelist จำไว้ 2 นาที (ไม่ยิงฐานข้อมูลทุก 30 วิ) · ตรวจ IP ใช้บริการภายนอก ไม่กินโควตา Supabase
// เน็ตเปลี่ยน (online / เปลี่ยนเครือข่าย) หรือกลับมาที่แท็บ → ตรวจทันที
const IP_FAST_MS = 30 * 1e3, IP_CFG_TTL = 2 * 60 * 1e3;
window._ipCfgCache = window._ipCfgCache || { cfg: null, ts: 0 };
async function ipCfgCached() {
  const c = window._ipCfgCache;
  if (c.ts && Date.now() - c.ts < IP_CFG_TTL) return c.cfg;
  try {
    const { data: row, error: err } = await appDB.from('settings').select('value').eq('key', 'ip_whitelist').maybeSingle();
    if (err) throw err;
    window._ipCfgCache = { cfg: window.ipCfgParse(row && row.value), ts: Date.now() };
  } catch (e) {
    window._ipCfgCache = { cfg: c.cfg, ts: Date.now() - IP_CFG_TTL + 2e4 };   // โหลดไม่ได้ → ใช้ค่าเดิม ลองใหม่ใน 20 วิ
  }
  return window._ipCfgCache.cfg;
}
async function ipFastCheck() {
  if (window._ipGateBusy || document.hidden || !appDB) return;
  let user;
  try { user = JSON.parse(sessionStorage.getItem('user_platinum_plus') || 'null'); } catch (e) { return; }
  if (!user || !user.id) return;
  const cfg = await ipCfgCached();
  if (!cfg || !cfg.enabled) return;
  if (await probeAnyMatch(cfg.ips || [], true)) return;   // IP ยังอยู่ในรายการ (ตรวจสดทุกครั้ง)
  // ไม่ตรง → ให้ด่านหลักตัดสิน (โหลดรายการล่าสุดจากฐานข้อมูลก่อนเตะ กันเตะพลาดเพราะค่าจำเก่า)
  window._ipGateBusy = true;
  try { window._ipCfgCache.ts = 0; await window.ipWhitelistGate(user, 'heartbeat'); } catch (e) {} finally { window._ipGateBusy = false; }
}
window.ipFastCheck = ipFastCheck;

window.startIpHeartbeat = function() {
  if (window._ipHeartbeatInterval) return;
  window._ipHeartbeatInterval = setInterval(checkIpHeartbeat, HEARTBEAT_INTERVAL_MS);
  if (!window._ipFastInterval) window._ipFastInterval = setInterval(ipFastCheck, IP_FAST_MS);
  if (!window._ipNetHandlerAttached) {
    window.addEventListener('online', (() => setTimeout(ipFastCheck, 1500)));
    try { if (navigator.connection) navigator.connection.addEventListener('change', (() => setTimeout(ipFastCheck, 1500))); } catch (e) {}
    window._ipNetHandlerAttached = true;
  }
  if (!window._ipVisibilityHandlerAttached) {
    document.addEventListener('visibilitychange', (() => {
      if (!document.hidden) { checkIpHeartbeat(); setTimeout(ipFastCheck, 800); }
    }));
    window._ipVisibilityHandlerAttached = true;
  }
  console.log(`[IP+FP Watch] Heartbeat started (every ${HEARTBEAT_INTERVAL_MS / 6e4} min)`);
};

window.stopIpHeartbeat = function() {
  if (window._ipHeartbeatInterval) {
    clearInterval(window._ipHeartbeatInterval);
    window._ipHeartbeatInterval = null;
  }
  if (window._ipFastInterval) {
    clearInterval(window._ipFastInterval);
    window._ipFastInterval = null;
  }
};

async function handleLogin(e) {
  if (e) e.preventDefault();
  const name = document.getElementById('loginName').value.trim();
  const pinInput = getPinValue();
  const remember = document.getElementById('rememberMe').checked;
  if (!name) return Swal.fire('แจ้งเตือน', 'กรุณากรอกชื่อพนักงาน', 'warning');
  if (pinInput.length !== 6) return;
  Swal.fire({
    html: `\n            <div style="padding:20px 10px">\n                <div style="position:relative;width:60px;height:60px;margin:0 auto 16px">\n                    <div style="position:absolute;inset:0;border-radius:50%;border:3px solid rgba(220,0,0,0.15)"></div>\n                    <div style="position:absolute;inset:0;border-radius:50%;border:3px solid transparent;border-top-color:#cc0000;animation:spin .8s linear infinite"></div>\n                    <div style="position:absolute;inset:8px;border-radius:50%;border:2px solid transparent;border-top-color:#ff6666;animation:spin .6s linear infinite reverse"></div>\n                    <div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center">\n                        <svg width="22" height="22" viewBox="0 0 36 36" fill="none"><rect width="36" height="36" rx="8" fill="#111"/><polygon points="7,9 12,4 21,18 12,32 7,27 15,18" fill="#cc0000"/><polygon points="15,18 21,18 23,23 18,28 12,28" fill="#ff4444" opacity="0.85"/></svg>\n                    </div>\n                </div>\n                <div style="font-size:15px;font-weight:700;color:var(--k-tx-strong);margin-bottom:4px">กำลังตรวจสอบ</div>\n                <div style="font-size:12px;color:var(--k-tx3)">กรุณารอสักครู่...</div>\n            </div>\n            <style>@keyframes spin{to{transform:rotate(360deg)}}</style>\n        `,
    allowOutsideClick: false,
    showConfirmButton: false,
    background: '#0b1120',
    backdrop: 'rgba(0,0,0,0.7)',
    customClass: {
      popup: 'rounded-3xl border border-slate-700/50'
    }
  });
  try {
    const _wlPromise = appDB.from('settings').select('value').eq('key', 'ip_whitelist').maybeSingle().then((r => r)).catch((e => ({
      data: null,
      error: e || new Error('network')
    })));
    window.prewarmIpProbe();
    let loginRes = null, error = null;
    const _gateRes = await appDB.rpc('k36_login', {
      p_username: name,
      p_pin: pinInput
    }).then((r => r)).catch((e => ({
      data: null,
      error: e || new Error('network')
    })));
    if (_gateRes && !_gateRes.error && _gateRes.data && _gateRes.data.status) {
      loginRes = _gateRes.data;
    } else {
      const _oldRes = await appDB.rpc('verify_login', {
        p_username: name,
        p_pin: pinInput
      });
      loginRes = _oldRes.data;
      error = _oldRes.error;
    }
    if (loginRes && (loginRes.status === 'ok' || loginRes.status === 'first_set')) window.k36SetToken(loginRes.token || '');
    const loginStatus = loginRes && loginRes.status;
    const users = loginStatus === 'ok' || loginStatus === 'first_set' ? [ loginRes.user ] : [];
    if (error) {
      Swal.close();
      clearPinInputs();
      return Swal.fire('Database Error', error.message, 'error');
    }
    if ((loginStatus === 'must_change' || loginStatus === 'weak_new') && loginRes.user) {
      return window.k36ForcePinChange(loginRes.user, pinInput, loginStatus === 'weak_new');
    }
    if (loginStatus === 'not_found') {
      Swal.close();
      clearPinInputs();
      return Swal.fire({
        html: `\n                    <div style="padding:16px 8px">\n                        <div style="width:64px;height:64px;margin:0 auto 16px;background:rgba(234,179,8,0.12);border-radius:50%;display:flex;align-items:center;justify-content:center;border:2px solid rgba(234,179,8,0.3)">\n                            <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#eab308" stroke-width="2.5" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>\n                        </div>\n                        <div style="font-size:18px;font-weight:800;color:var(--k-tx-strong);margin-bottom:8px">ไม่พบชื่อพนักงาน</div>\n                        <div style="font-size:13px;color:var(--k-tx3)">โปรดตรวจสอบตัวสะกดแล้วลองใหม่</div>\n                    </div>\n                `,
        background: '#0b1120',
        backdrop: 'rgba(0,0,0,0.75)',
        showConfirmButton: true,
        confirmButtonText: 'ลองใหม่',
        confirmButtonColor: '#854d0e',
        customClass: {
          popup: 'rounded-3xl border border-yellow-900/40',
          confirmButton: 'rounded-xl font-bold px-6'
        }
      });
    }
    const user = users[0] || null;
    if (loginStatus === 'first_set') {
      await Swal.fire({
        icon: 'success',
        title: 'ตั้งรหัส PIN สำเร็จ!',
        timer: 2e3
      });
    } else if (loginStatus !== 'ok') {
      Swal.close();
      clearPinInputs();
      if (typeof window.shakeLoginCard === 'function') window.shakeLoginCard();
      if (typeof window._loginBeepError === 'function') window._loginBeepError();
      return Swal.fire({
        html: `\n                    <div style="padding:16px 8px">\n                        <div style="width:64px;height:64px;margin:0 auto 16px;background:rgba(220,38,38,0.12);border-radius:50%;display:flex;align-items:center;justify-content:center;border:2px solid rgba(220,38,38,0.3)">\n                            <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#ef4444" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>\n                        </div>\n                        <div style="font-size:18px;font-weight:800;color:var(--k-tx-strong);margin-bottom:8px">${loginRes && loginRes.locked_sec > 0 ? 'ใส่ PIN ผิดเกิน 5 ครั้ง' : 'รหัส PIN ไม่ถูกต้อง'}</div>\n                        <div style="font-size:13px;color:var(--k-tx3)">${loginRes && loginRes.locked_sec > 0 ? `บัญชีนี้ถูกล็อกชั่วคราว ลองใหม่ในอีก ${Math.ceil(loginRes.locked_sec / 60)} นาที` : 'กรุณาตรวจสอบรหัส PIN แล้วลองใหม่อีกครั้ง' + (loginRes && loginRes.tries_left > 0 ? ` (เหลืออีก ${loginRes.tries_left} ครั้ง)` : '')}</div>\n                    </div>\n                `,
        background: '#0b1120',
        backdrop: 'rgba(0,0,0,0.75)',
        showConfirmButton: true,
        confirmButtonText: 'ลองใหม่',
        confirmButtonColor: '#cc0000',
        customClass: {
          popup: 'rounded-3xl border border-red-900/40',
          confirmButton: 'rounded-xl font-bold px-6'
        }
      });
    }
    let ipCfgFailed = false;
    try {
      const {data: ipCfgRow, error: ipCfgErr} = await _wlPromise;
      if (ipCfgErr) throw ipCfgErr;
      const ipCfg = window.ipCfgParse(ipCfgRow && ipCfgRow.value);
      if (ipCfg && ipCfg.enabled && user) {
        const matches = window.ipRuleMatch;
        const curIp = await window.prewarmIpProbe();
        let allowed = curIp && (ipCfg.ips || []).some((x => matches(curIp, x.ip)));
        let liveIp = curIp;
        if (!allowed) {
          const ips = await probeCurrentIps();
          liveIp = ips[0] || curIp;
          window._ipProbe = {
            p: Promise.resolve(liveIp),
            ts: Date.now()
          };
          allowed = window.ipAnyMatch(ips, ipCfg.ips || []);
          if (ips.length > 1) liveIp = ips.join(' / ');
        }
        if (!allowed) {
          try {
            await appDB.from('system_logs').insert([ {
              action_type: 'ถูกบล็อก IP',
              performed_by: user.username,
              target_details: `พยายามเข้าระบบจาก IP ${liveIp || 'ตรวจไม่ได้'} ซึ่งไม่อยู่ในรายการที่อนุญาต`
            } ]);
          } catch (e2) {}
          Swal.close();
          clearPinInputs();
          if (typeof window.shakeLoginCard === 'function') window.shakeLoginCard();
          window._waitForAllowedIp(user, remember, ipCfg, matches, liveIp);
          return;
        }
      }
    } catch (ipErr) {
      console.error('IP allowlist check:', ipErr);
      ipCfgFailed = true;
    }
    if (ipCfgFailed) {
      Swal.close();
      clearPinInputs();
      return Swal.fire({
        icon: 'error',
        title: 'ตรวจสอบสิทธิ์ IP ไม่สำเร็จ',
        text: 'เชื่อมต่อระบบไม่เสถียร กรุณาลองเข้าสู่ระบบอีกครั้ง',
        confirmButtonText: 'ลองใหม่',
        confirmButtonColor: '#cc0000'
      });
    }
    await window._finishLoginAfterIp(user, remember);
  } catch (err) {
    console.error("Login Exception:", err);
    Swal.close();
    clearPinInputs();
    Swal.fire({
      html: `\n                    <div style="padding:16px 8px">\n                        <div style="width:64px;height:64px;margin:0 auto 16px;background:rgba(220,38,38,0.12);border-radius:50%;display:flex;align-items:center;justify-content:center;border:2px solid rgba(220,38,38,0.3)">\n                            <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#ef4444" stroke-width="2.5" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>\n                        </div>\n                        <div style="font-size:18px;font-weight:800;color:var(--k-tx-strong);margin-bottom:8px">เชื่อมต่อไม่สำเร็จ</div>\n                        <div style="font-size:13px;color:var(--k-tx3)">เกิดข้อผิดพลาดในการเชื่อมต่อระบบ</div>\n                    </div>\n                `,
      background: '#0b1120',
      backdrop: 'rgba(0,0,0,0.75)',
      showConfirmButton: true,
      confirmButtonText: 'ตกลง',
      confirmButtonColor: '#cc0000',
      customClass: {
        popup: 'rounded-3xl border border-red-900/40',
        confirmButton: 'rounded-xl font-bold px-6'
      }
    });
  }
}

function logout() {
  if (typeof window.stopIpHeartbeat === 'function') window.stopIpHeartbeat();
  const tok = window.k36Token();
  sessionStorage.removeItem('user_platinum_plus');
  sessionStorage.removeItem('k36_tok');
  sessionStorage.removeItem('k36_rt');
  sessionStorage.removeItem('last_known_ip');
  sessionStorage.removeItem('last_known_fp');
  sessionStorage.removeItem('__device_fp');
  localStorage.removeItem('cached_menu_rules');
  // ยกเลิกโทเค็นที่เซิร์ฟเวอร์ด้วย (เดิมลบแค่ในเครื่อง โทเค็นใช้ต่อได้จนครบ 30 วัน) · รอไม่เกิน 2 วิ
  const revoke = tok && window.appDB ? appDB.rpc('k36_logout', { p_token: tok }).then((r => {
    if (r.error) console.warn('[logout] ยกเลิกโทเค็นไม่สำเร็จ', r.error.message);
  }), (() => {})) : null;
  Promise.race([ revoke, new Promise((r => setTimeout(r, 2e3))) ]).finally((() => location.reload()));
}

document.addEventListener('DOMContentLoaded', (() => {
  setTimeout((() => {
    const savedName = localStorage.getItem('remember_me_name');
    const nameInput = document.getElementById('loginName');
    const rememberCheckbox = document.getElementById('rememberMe');
    if (savedName && nameInput && rememberCheckbox) {
      nameInput.value = savedName;
      rememberCheckbox.checked = true;
    }
    const savedUser = sessionStorage.getItem('user_platinum_plus');
    if (savedUser && typeof window.startIpHeartbeat === 'function') {
      const startTimer = setInterval((() => {
        if (typeof appDB !== 'undefined' && appDB) {
          clearInterval(startTimer);
          checkIpHeartbeat();
          window.startIpHeartbeat();
          if (typeof window.startVersionWatch === 'function') window.startVersionWatch();
        }
      }), 500);
      setTimeout((() => clearInterval(startTimer)), 3e4);
    }
  }), 200);
}));
