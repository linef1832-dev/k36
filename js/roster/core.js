(function() {
  // =====================================================================
  //  หน้าจัดหน้าที่ AM (ใหม่) — งานหลักเท่านั้น
  //  ใช้ข้อมูลร่วมกับหน้าเดิม:
  //    settings.duty_roster_AM_{date}_{shift}  = ตารางเวร (format เดิม)
  //    settings.duty_access_matrix              = ใครทำเว็บไหนได้
  //    settings.duty_rotation_gap               = ห้ามซ้ำเว็บเดิมภายใน N วัน
  //  key ใหม่ของหน้านี้:
  //    settings.roster_quota_AM_{shift}         = { team: {min, target} }
  // =====================================================================
  const DEPT = 'AM';
  const SHIFTS = [ 'กะเช้า', 'กะกลาง', 'กะดึก' ];
  const PH = 'ขาดคน (ไม่มีสิทธิ์)';

  const S = window.RS = window.RS || {
    date: null,
    shift: 'กะเช้า',
    users: [],          // พนักงาน AM ทั้งหมด
    active: [],         // คนที่มาจริงในวัน/กะนี้
    leaves: new Set,    // user_id ที่ลา
    shiftToday: {},     // user_id -> กะที่สลับมา
    access: {},         // user_id -> [team]
    quota: {},          // team -> {min,target}
    saved: null,        // roster ที่บันทึกใน DB (null = ยังไม่จัด)
    draft: null,        // roster ที่สุ่มแต่ยังไม่บันทึก
    rotation: null,
    sub: null,
    loading: false,
    reqId: 0
  };

  const $ = id => document.getElementById(id);
  const esc = v => window.escapeHtml ? window.escapeHtml(v) : String(v == null ? '' : v);
  const isPh = u => !u || !u.id || String(u.username || '').includes('ขาดคน');

  function todayStr() {
    if (typeof window.k36WorkDate === 'function') {
      try { const d = window.k36WorkDate(); if (d) return d; } catch (e) {}
    }
    const t = new Date;
    return new Date(t - t.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  }
  function addDays(dateStr, n) {
    const d = new Date(dateStr + 'T00:00:00');
    d.setDate(d.getDate() + n);
    return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  }
  function fmtDate(dateStr) {
    try {
      return new Date(dateStr + 'T00:00:00').toLocaleDateString('th-TH', { weekday: 'short', day: 'numeric', month: 'short' });
    } catch (e) { return dateStr; }
  }
  function teams() {
    let order = [];
    try { order = JSON.parse(localStorage.getItem('duty_team_order') || '[]'); } catch (e) {}
    const base = Array.isArray(window.TEAM_LIST) ? window.TEAM_LIST : (typeof TEAM_LIST !== 'undefined' ? TEAM_LIST : []);
    const out = order.filter((t => base.includes(t)));
    base.forEach((t => { if (!out.includes(t)) out.push(t); }));
    return out;
  }
  function rosterKey() { return `duty_roster_${DEPT}_${S.date}_${S.shift}`; }
  function quotaKey() { return `roster_quota_${DEPT}_${S.shift}`; }
  function me() { return window.currentUser || null; }
  function isMe(u) {
    const m = me();
    if (!m || !u) return false;
    if (u.id != null && m.id != null && String(u.id) === String(m.id)) return true;
    return !!(u.username && m.username && String(u.username).toLowerCase() === String(m.username).toLowerCase());
  }

  window.rosterIsAdmin = function() {
    const p = id => typeof window.hasUserPerm === 'function' && window.hasUserPerm(id);
    return p('roster_manage') || p('duty_manage_am') || p('duty_manage');
  };

  // ---------------------------------------------------------------- โหลดข้อมูล
  async function loadUsers() {
    let list = window.GLOBAL_USER_LIST || [];
    if (!list.length && typeof window.getUsersCached === 'function') list = await window.getUsersCached();
    S.users = (list || []).filter((u => u && (u.department || 'AM') === DEPT));
  }

  async function loadPool() {
    const dayStart = `${S.date}T00:00:00+07:00`, dayEnd = `${S.date}T23:59:59+07:00`;
    const [lv, tk] = await Promise.all([
      appDB.from('leave_requests').select('user_id, reason, user_name, leave_date').eq('leave_date', S.date),
      appDB.from('scheduled_tasks').select('payload, scheduled_for, status').eq('task_type', 'individual_shift_update').gte('scheduled_for', dayStart).lte('scheduled_for', dayEnd)
    ]);
    if (lv.error) throw lv.error;
    if (tk.error) throw tk.error;
    S.shiftToday = {};
    const swapNight = new Set;
    (tk.data || []).forEach((t => {
      let pl = t.payload;
      if (typeof pl === 'string') { try { pl = JSON.parse(pl); } catch (e) { pl = {}; } }
      if (!pl || !pl.user_id) return;
      const thDate = new Date(new Date(t.scheduled_for).getTime() + 7 * 36e5).toISOString().slice(0, 10);
      if (thDate !== S.date) return;
      if (pl.target_shift && pl.target_shift !== 'คงเดิม') {
        S.shiftToday[String(pl.user_id)] = pl.target_shift;
        if (pl.target_shift === 'กะดึก') swapNight.add(String(pl.user_id));
      }
    }));
    S.leaves = new Set;
    S.leaveByUser = {};
    (lv.data || []).forEach((l => {
      const uid = String(l.user_id);
      if (l.reason === 'XX' && swapNight.has(uid)) return;
      S.leaves.add(uid);
      if (!S.leaveByUser[uid]) S.leaveByUser[uid] = l.reason === 'Table-Booking' || !l.reason ? 'X' : String(l.reason);
    }));
    // แยกประเภทเฉพาะพนักงาน AM ที่ "ควรอยู่กะนี้" (กะประจำ หรือกะที่สลับมาวันนี้)
    const GROUP = { X: 'off', X4: 'leave', KL: 'leave', PN: 'leave', TX: 'swapday', XX: 'shift', KP: 'absent' };
    S.leaveStat = { off: 0, leave: 0, swapday: 0, shift: 0, absent: 0, other: 0 };
    S.users.forEach((u => {
      const uid = String(u.id);
      const code = S.leaveByUser[uid];
      if (!code) return;
      const sh = S.shiftToday[uid] || u.allowed_shift;
      if (!(sh === S.shift || sh === 'all')) return;
      const g = GROUP[code] || 'other';
      S.leaveStat[g]++;
    }));
    S.active = S.users.filter((u => {
      const sh = S.shiftToday[String(u.id)] || u.allowed_shift;
      if (!(sh === S.shift || sh === 'all')) return false;
      return !S.leaves.has(String(u.id));
    }));
  }

  async function loadSettings() {
    const { data, error } = await appDB.from('settings').select('key, value').in('key', [ rosterKey(), quotaKey(), 'duty_access_matrix', 'duty_rotation_gap' ]);
    if (error) throw error;
    const row = k => (data || []).find((r => r.key === k));
    const parse = (r, fb) => { try { return r && r.value ? JSON.parse(r.value) : fb; } catch (e) { return fb; } };
    S.access = parse(row('duty_access_matrix'), {});
    S.saved = parse(row(rosterKey()), null);
    const gapRaw = parse(row('duty_rotation_gap'), null);
    S.gap = 3;
    if (typeof gapRaw === 'number') S.gap = gapRaw;
    else if (gapRaw && typeof gapRaw === 'object' && gapRaw[DEPT] !== undefined) S.gap = parseInt(gapRaw[DEPT]);
    if (isNaN(S.gap) || S.gap < 0) S.gap = 3;
    S.quota = normalizeQuota(parse(row(quotaKey()), null));
  }

  function normalizeQuota(q) {
    const out = {};
    const base = q && typeof q === 'object' ? q : {};
    teams().forEach((t => {
      const v = base[t] || {};
      let min = parseInt(v.min), target = parseInt(v.target);
      if (isNaN(min) || min < 0) min = base[t] ? 0 : 1;
      if (isNaN(target) || target < min) target = Math.max(min, base[t] ? min : 2);
      out[t] = { min: min, target: target };
    }));
    return out;
  }

  async function loadRotation() {
    const lookback = Math.min(30, Math.max(10, teams().length + 4, S.gap + 2));
    const keys = [], ago = {};
    for (let i = 1; i <= lookback; i++) {
      const k = `duty_roster_${DEPT}_${addDays(S.date, -i)}_${S.shift}`;
      keys.push(k); ago[k] = i;
    }
    const lastSeen = {}, counts = {};
    let found = 0;
    try {
      const { data } = await appDB.from('settings').select('key, value').in('key', keys);
      (data || []).forEach((r => {
        let ro; try { ro = JSON.parse(r.value); } catch (e) { return; }
        found++;
        Object.entries(ro || {}).forEach((([team, list]) => (list || []).forEach((u => {
          if (isPh(u)) return;
          const uid = String(u.id);
          lastSeen[uid] = lastSeen[uid] || {}; counts[uid] = counts[uid] || {};
          if (lastSeen[uid][team] === undefined || ago[r.key] < lastSeen[uid][team]) lastSeen[uid][team] = ago[r.key];
          counts[uid][team] = (counts[uid][team] || 0) + 1;
          if (u.secondary_team) {
            const st = u.secondary_team;
            if (lastSeen[uid][st] === undefined || ago[r.key] < lastSeen[uid][st]) lastSeen[uid][st] = ago[r.key];
          }
        }))));
      }));
    } catch (e) { console.warn('[roster] rotation', e); }
    S.rotation = { lastSeen: lastSeen, counts: counts, found: found, lookback: lookback };
  }
  const daysAgo = (uid, team) => {
    const m = S.rotation && S.rotation.lastSeen[String(uid)];
    return !m || m[team] === undefined ? Infinity : m[team];
  };
  const timesOn = (uid, team) => (S.rotation && S.rotation.counts[String(uid)] && S.rotation.counts[String(uid)][team]) || 0;
  const canDo = (uid, team) => (S.access[String(uid)] || []).includes(team);

  // ---------------------------------------------------------------- init / reload
  window.initRoster = async function() {
    const page = $('rosterPage');
    if (!page) return;
    const can = (typeof window.canPerm === 'function' && window.canPerm('roster')) || (typeof window.hasUserPerm === 'function' && window.hasUserPerm('roster'));
    if (!can) { $('rosterNoPerm').classList.remove('hidden'); return; }
    $('rosterNoPerm').classList.add('hidden');
    const app = $('rosterApp');
    app.classList.remove('hidden'); app.style.display = 'flex';
    if (!S.date) S.date = todayStr();
    if ($('rosterDate')) $('rosterDate').value = S.date;
    if ($('rosterShift')) {
      if (!S._shiftInit) {
        const m = me();
        const mySh = m && S.shiftToday[String(m.id)] || (m && m.allowed_shift);
        if (SHIFTS.includes(mySh)) S.shift = mySh;
        S._shiftInit = true;
      }
      $('rosterShift').value = S.shift;
    }
    const admin = window.rosterIsAdmin();
    page.classList.toggle('admin', admin);
    $('rosterAdminBar').classList.toggle('hidden', !admin);
    $('rosterModeTag').textContent = admin ? 'โหมดจัดเวร' : 'โหมดดู';
    S.draft = null;
    await window.rosterReload();
    subscribe();
  };

  window.rosterReload = async function() {
    const d = $('rosterDate'), sh = $('rosterShift');
    if (d && d.value) S.date = d.value;
    if (sh && sh.value) S.shift = sh.value;
    const rq = ++S.reqId;
    S.loading = true;
    try {
      if (!S.users.length) await loadUsers();
      await Promise.all([ loadPool(), loadSettings() ]);
      await loadRotation();
      if (rq !== S.reqId) return;
      if (S.draft && S.draft._key !== rosterKey()) S.draft = null;
      render();
    } catch (e) {
      console.error('[roster] reload', e);
      $('rosterTableWrap').innerHTML = `<div class="rs-empty" style="color:var(--k-red-tx)">โหลดข้อมูลไม่สำเร็จ: ${esc(e.message || e)}</div>`;
    } finally { S.loading = false; }
  };
  window.rosterShiftDate = function(n) { $('rosterDate').value = addDays(S.date, n); window.rosterReload(); };
  window.rosterGoToday = function() { $('rosterDate').value = todayStr(); window.rosterReload(); };

  function subscribe() {
    if (S.sub) return;
    if (!appDB || !appDB.channel) return;
    let t = null;
    S.sub = appDB.channel('duty-updates').on('broadcast', { event: 'force_reload' }, (() => {
      clearTimeout(t);
      t = setTimeout((() => { if ($('rosterPage') && !S.loading) window.rosterReload(); }), 600);
    })).subscribe();
    if (typeof window.registerPageSubscription === 'function') window.registerPageSubscription(S.sub);
    S.sub._rsCleanup = true;
    const iv = setInterval((() => {
      if (!$('rosterPage')) { clearInterval(iv); S.sub = null; return; }
      if (!document.hidden && !S.draft && !S.loading) window.rosterReload();
    }), 12e4);
    if (typeof window.registerPageInterval === 'function') window.registerPageInterval(iv);
  }
  // showPage() จะ removeChannel ให้ตอนออกจากหน้า → เคลียร์ตัวแปรไว้ให้ subscribe ใหม่ได้
  const _origCleanup = window.cleanupPageSubscriptions;
  if (_origCleanup && !_origCleanup._rsWrapped) {
    const w = function() { S.sub = null; return _origCleanup.apply(this, arguments); };
    w._rsWrapped = true;
    window.cleanupPageSubscriptions = w;
  }

  // ---------------------------------------------------------------- render
  function current() { return S.draft || S.saved; }

  function render() {
    const roster = current();
    const admin = window.rosterIsAdmin();
    const T = teams();
    const assignedIds = new Set;
    T.forEach((t => ((roster && roster[t]) || []).forEach((u => { if (!isPh(u)) assignedIds.add(String(u.id)); }))));
    const spare = S.active.filter((u => !assignedIds.has(String(u.id))));
    const placed = assignedIds.size;
    const needTotal = T.reduce(((a, t) => a + S.quota[t].target), 0);
    const minTotal = T.reduce(((a, t) => a + S.quota[t].min), 0);

    // stats
    const LS = S.leaveStat || {};
    let st = `<span class="rs-stat">มา <b>${S.active.length}</b></span>`;
    [ [ 'off', 'หยุด', 'X' ], [ 'leave', 'ลา', 'X4 / KL / PN' ], [ 'swapday', 'สลับวันหยุด', 'TX' ], [ 'shift', 'เปลี่ยนกะ', 'XX' ], [ 'absent', 'ขาด', 'KP' ], [ 'other', 'อื่นๆ', '' ] ].forEach((([k, lb, code]) => {
      if (LS[k]) st += `<span class="rs-stat" title="${code}">${lb} <b>${LS[k]}</b></span>`;
    }));
    if (roster) st += `<span class="rs-stat ${placed >= S.active.length ? 'ok' : 'warn'}">ลงแล้ว <b>${placed}</b>/${S.active.length}</span>`;
    st += `<span class="rs-stat" title="รวมขั้นต่ำ – รวมสูงสุด">ตั้งไว้ <b>${minTotal}</b>–${needTotal}</span>`;
    $('rosterStats').innerHTML = st;

    // แจ้งเตือนคนขาด/ล้น เทียบกับตัวเลขที่ตั้ง → ล็อกปุ่มสุ่ม
    const fit = S.active.length >= minTotal && S.active.length <= needTotal;
    S.fit = fit;
    const al = $('rosterAlert');
    const genBtn = document.querySelector('#rosterAdminBar .rs-btn.primary');
    if (!fit && admin) {
      const over = S.active.length - needTotal, under = minTotal - S.active.length;
      al.className = 'rs-alert';
      al.innerHTML = over > 0
        ? `<span class="material-icons">error_outline</span><div><b>คนเกิน ${over} คน</b> — วันนี้มา ${S.active.length} คน แต่สูงสุดรวมทุกเว็บ = ${needTotal}<br><span style="font-weight:600">เพิ่มตัวเลข "สูงสุด" ของเว็บที่ต้องการให้รวมได้อย่างน้อย ${S.active.length} แล้วค่อยสุ่ม</span></div>`
        : `<span class="material-icons">error_outline</span><div><b>คนขาด ${under} คน</b> — วันนี้มา ${S.active.length} คน แต่ขั้นต่ำรวมทุกเว็บ = ${minTotal}<br><span style="font-weight:600">ลดตัวเลข "ขั้นต่ำ" ให้รวมไม่เกิน ${S.active.length} แล้วค่อยสุ่ม</span></div>`;
      al.classList.remove('hidden');
      if (genBtn) { genBtn.disabled = true; genBtn.title = 'ปรับจำนวนคนต่อเว็บก่อน'; }
    } else if (roster && spare.length && admin) {
      al.className = 'rs-alert warn';
      al.innerHTML = `<span class="material-icons">warning_amber</span><div><b>${spare.length} คนยังไม่ได้ลงเว็บ</b> — กดชื่อเพื่อเลือกเว็บ แล้วกด "บันทึก"<br>${spare.map((u => `<span class="rs-name spare" onclick="rosterMove('${esc(String(u.id))}','')">${esc(u.username)}</span>`)).join('')}</div>`;
      al.classList.remove('hidden');
      if (genBtn) { genBtn.disabled = false; genBtn.title = ''; }
    } else {
      al.classList.add('hidden');
      if (genBtn) { genBtn.disabled = false; genBtn.title = ''; }
    }

    // my box
    const mb = $('rosterMeBox');
    const m = me();
    if (m && roster) {
      let myTeam = null, mates = [];
      for (const t of T) {
        const l = roster[t] || [];
        if (l.some(isMe)) { myTeam = t; mates = l.filter((u => !isPh(u) && !isMe(u))).map((u => u.username)); break; }
      }
      const onShift = S.active.some(isMe);
      mb.classList.remove('hidden');
      if (myTeam) {
        mb.classList.remove('none');
        mb.innerHTML = `<span class="material-icons" style="font-size:26px;color:#818cf8">person_pin</span><div><div class="lbl">${esc(fmtDate(S.date))} · ${esc(S.shift)} — คุณอยู่</div><div class="big">${esc(myTeam)}</div><div class="with">${mates.length ? 'กับ ' + esc(mates.join(', ')) : 'คนเดียว'}</div></div>`;
      } else {
        mb.classList.add('none');
        mb.innerHTML = `<span class="material-icons" style="font-size:26px;color:var(--k-mute)">person_outline</span><div><div class="lbl">${esc(fmtDate(S.date))} · ${esc(S.shift)}</div><div class="big">${onShift ? 'คุณยังไม่ได้ลงเว็บ' : S.leaves.has(String(m.id)) ? 'คุณลาวันนี้' : 'คุณไม่ได้อยู่กะนี้'}</div></div>`;
      }
    } else mb.classList.add('hidden');

    // draft bar
    const db = $('rosterDraftBar');
    db.classList.toggle('hidden', !S.draft);
    if (S.draft && S.draft._summary) $('rosterDraftText').innerHTML = S.draft._summary;
    const gl = $('rosterGenLabel');
    if (gl) gl.textContent = roster ? 'สุ่มใหม่ทั้งหมด' : 'สุ่มจัดหน้าที่';

    // table
    const wrap = $('rosterTableWrap');
    if (!roster && !admin) {
      wrap.innerHTML = `<div class="rs-empty"><span class="material-icons" style="font-size:36px;display:block;margin-bottom:6px;color:var(--k-mute2)">event_busy</span>ยังไม่ได้จัดหน้าที่ของ ${esc(fmtDate(S.date))} · ${esc(S.shift)}</div>`;
      return;
    }
    let html = '<table class="rs-table">';
    T.forEach((t => {
      const q = S.quota[t];
      const list = (roster && roster[t]) || [];
      const real = list.filter((u => !isPh(u)));
      const phCount = list.length - real.length;
      const missing = roster ? Math.max(phCount, q.min - real.length, 0) : q.target;
      const mine = real.some(isMe);
      let cells = real.map((u => {
        const ago = daysAgo(u.id, t);
        const rep = ago !== Infinity && ago <= S.gap;
        const cls = 'rs-name' + (isMe(u) ? ' me' : '') + (rep ? ' rep' : '') + (u._new ? ' new' : '');
        const tip = rep ? `เพิ่งอยู่ ${t} เมื่อ ${ago} วันก่อน` : (ago === Infinity ? 'ไม่เคยทำเว็บนี้' : `ล่าสุด ${ago} วันก่อน`);
        const click = admin ? ` onclick="rosterMove('${esc(String(u.id))}','${t}')"` : '';
        return `<span class="${cls}" title="${esc(tip)}"${click}>${rep ? '<span class="material-icons">history</span>' : ''}${esc(u.username)}</span>`;
      })).join('');
      for (let i = 0; i < missing; i++) cells += `<span class="rs-miss">ขาด</span>`;
      if (admin && roster && spare.length && missing > 0) cells += `<span class="rs-add" onclick="rosterAddTo('${t}')"><span class="material-icons">add</span>เพิ่ม</span>`;
      if (!cells) cells = `<span class="rs-miss" style="border-style:solid;opacity:.6">ไม่มีคน</span>`;
      const qCell = admin ? `<div class="rs-q${q.target === 0 ? ' off' : ''}" title="ขั้นต่ำ – สูงสุด (คนต่อเว็บ)">
          <button onclick="rosterQuota('${t}','min',-1)">−</button><b>${q.min}</b><button onclick="rosterQuota('${t}','min',1)">+</button>
          <i>–</i>
          <button onclick="rosterQuota('${t}','target',-1)">−</button><b>${q.target}</b><button onclick="rosterQuota('${t}','target',1)">+</button>
        </div><div class="rs-qhint">ขั้นต่ำ – สูงสุด</div>` : `<span style="font-size:11.5px;color:var(--k-mute);font-weight:700">${real.length}/${q.target}</span>`;
      html += `<tr class="${mine ? 'hl' : ''}"><th>${t}<small>${real.length} คน</small></th><td>${cells}</td><td class="q">${qCell}</td></tr>`;
    }));
    // แถว "ไม่มา" — คน AM ของกะนี้ที่ติดลา/หยุด (แอดมินกดชื่อเพื่อเอากลับมาทำงานได้)
    {
      const LB = { X: 'หยุด', XX: 'สลับกะ', X4: 'ครึ่งวัน', KL: 'ลา', TX: 'สลับวันหยุด', PN: 'พักร้อน', KP: 'ขาด' };
      const away = S.users.filter((u => {
        if (!S.leaves.has(String(u.id))) return false;
        const sh = S.shiftToday[String(u.id)] || u.allowed_shift;
        return sh === S.shift || sh === 'all';
      }));
      if (away.length) {
        const cells = away.map((u => {
          const code = (S.leaveByUser || {})[String(u.id)] || '';
          const click = admin ? ` onclick="rosterReturn('${esc(String(u.id))}')" title="กดเพื่อเอากลับมาทำงาน (ยกเลิกใบลา)"` : '';
          return `<span class="rs-name spare${isMe(u) ? ' me' : ''}" style="opacity:.75;text-decoration:line-through;text-decoration-color:var(--k-mute2)"${click}>${esc(u.username)}<span style="font-size:10px;opacity:.8;text-decoration:none;margin-left:2px">${esc(LB[code] || code)}</span></span>`;
        })).join('');
        html += `<tr class="spare"><th style="color:var(--k-red-tx)">ไม่มา<small>${away.length} คน</small></th><td colspan="2">${cells}</td></tr>`;
      }
    }
    html += '</table>';
    wrap.innerHTML = html;

    const gi = $('rosterGapInput');
    if (gi && document.activeElement !== gi) gi.value = S.gap;
  }

  // ---------------------------------------------------------------- เว้นซ้ำเว็บ (duty_rotation_gap — key เดียวกับหน้าเดิม เก็บแยกต่อแผนก)
  window.rosterSaveGap = async function(v) {
    if (!window.rosterIsAdmin()) return;
    const n = Math.max(0, Math.min(30, parseInt(v) || 0));
    try {
      const { data } = await appDB.from('settings').select('value').eq('key', 'duty_rotation_gap').maybeSingle();
      let cfg = {};
      try {
        const parsed = data && data.value ? JSON.parse(data.value) : {};
        if (parsed && typeof parsed === 'object') cfg = parsed;
        else if (!isNaN(parseInt(parsed))) { const L = parseInt(parsed); cfg = { AM: L, OD: L, AMQL: L, ODQL: L }; }
      } catch (e) { cfg = {}; }
      cfg[DEPT] = n;
      const val = JSON.stringify(cfg);
      const { error } = await appDB.from('settings').upsert([ { key: 'duty_rotation_gap', value: val } ]);
      if (error) throw error;
      if (typeof SETTINGS !== 'undefined') SETTINGS.duty_rotation_gap = val;
      if (typeof window.clearSettingCache === 'function') window.clearSettingCache();
      S.gap = n;
      try { await appDB.from('system_logs').insert([ { action_type: 'ตั้งค่าเว้นซ้ำเว็บ (AM)', performed_by: me() && me().username || '', target_details: `เว้น ${n} วัน (จากหน้าจัดหน้าที่ใหม่)` } ]); } catch (e) {}
      await loadRotation();
      render();
      Swal.fire({ icon: 'success', title: n > 0 ? `เว้น ${n} วันก่อนกลับเว็บเดิม` : 'ปิดการเว้นวันแล้ว', timer: 1400, showConfirmButton: false });
    } catch (e) {
      Swal.fire('บันทึกไม่สำเร็จ', e.message || String(e), 'error');
      const gi = $('rosterGapInput'); if (gi) gi.value = S.gap;
    }
  };

  // ---------------------------------------------------------------- quota
  let _qTimer = null;
  window.rosterQuota = function(team, field, delta) {
    if (!window.rosterIsAdmin()) return;
    const q = S.quota[team];
    if (!q) return;
    q[field] = Math.max(0, Math.min(30, q[field] + delta));
    if (field === 'min' && q.target < q.min) q.target = q.min;
    if (field === 'target' && q.min > q.target) q.min = q.target;
    render();
    clearTimeout(_qTimer);
    _qTimer = setTimeout((async () => {
      const { error } = await appDB.from('settings').upsert([ { key: quotaKey(), value: JSON.stringify(S.quota) } ]);
      if (error) console.warn('[roster] save quota', error);
    }), 700);
  };

  // ---------------------------------------------------------------- สุ่ม (2 รอบ)
  function computeCounts(poolSize) {
    // รอบ 1 ขั้นต่ำ → รอบ 2 เติมหาสูงสุด (เว็บที่ห่างสูงสุดมากที่สุดก่อน)
    const T = teams();
    const want = {};
    let left = poolSize;
    T.forEach((t => { want[t] = 0; }));
    // รอบ 1: ขั้นต่ำ ไล่ทีละ 1 วนรอบ เพื่อให้ทุกเว็บได้บ้างแม้คนน้อย
    let progress = true;
    while (left > 0 && progress) {
      progress = false;
      for (const t of T) {
        if (left <= 0) break;
        if (want[t] < S.quota[t].min) { want[t]++; left--; progress = true; }
      }
    }
    // รอบ 2: เติมหาสูงสุด — เว็บที่ "สัดส่วนที่ได้" ต่ำสุดก่อน
    while (left > 0) {
      let best = null, bestScore = Infinity;
      for (const t of T) {
        const q = S.quota[t];
        if (want[t] >= q.target) continue;
        const score = (want[t] + 1) / q.target; // ยิ่งต่ำยิ่งห่างสูงสุด
        if (score < bestScore) { bestScore = score; best = t; }
      }
      if (!best) break;
      want[best]++; left--;
    }
    return { want: want, spare: left };
  }

  function pickFor(team, candidates) {
    const scored = candidates.map((u => ({
      u: u,
      ago: daysAgo(u.id, team),
      times: timesOn(u.id, team),
      flex: (S.access[String(u.id)] || []).length
    })));
    scored.sort(((a, b) => {
      const aBad = a.ago <= S.gap ? 1 : 0, bBad = b.ago <= S.gap ? 1 : 0;
      if (aBad !== bBad) return aBad - bBad;              // คนที่ไม่ติดกฎห้ามซ้ำก่อน
      if (a.ago !== b.ago) {                               // ห่างจากครั้งล่าสุดนานสุดก่อน
        if (a.ago === Infinity) return -1;
        if (b.ago === Infinity) return 1;
        return b.ago - a.ago;
      }
      if (a.times !== b.times) return a.times - b.times;   // เคยทำเว็บนี้น้อยสุดก่อน
      if (a.flex !== b.flex) return a.flex - b.flex;       // คนที่ทำได้น้อยเว็บก่อน เก็บคนยืดหยุ่นไว้
      return Math.random() - .5;
    }));
    return scored[0] ? scored[0].u : null;
  }

  function buildRoster(keepExisting) {
    const T = teams();
    const result = {};
    T.forEach((t => { result[t] = []; }));
    let pool = S.active.slice();
    const used = new Set;
    const base = keepExisting ? current() : null;
    if (base) {
      T.forEach((t => (base[t] || []).forEach((u => {
        if (isPh(u)) return;
        const live = pool.find((x => String(x.id) === String(u.id)));
        if (!live || used.has(String(u.id))) return;
        result[t].push({ id: live.id, username: live.username, secondary_team: null, assigned_by: me() && me().username || '' });
        used.add(String(u.id));
      }))));
      pool = pool.filter((u => !used.has(String(u.id))));
    }
    const { want } = computeCounts(S.active.length);
    // เรียงเว็บจากที่ "คนมีสิทธิ์น้อยสุด" ก่อน (ยากสุดก่อน)
    const order = T.slice().sort(((a, b) => {
      const ea = pool.filter((u => canDo(u.id, a))).length, eb = pool.filter((u => canDo(u.id, b))).length;
      return ea - eb;
    }));
    let stat = { fresh: 0, rotated: 0, repeated: 0, noAccess: 0 };
    // เติมแบบวนรอบทีละคน เพื่อไม่ให้เว็บแรกดูดคนดีๆ ไปหมด
    let progress = true;
    while (progress) {
      progress = false;
      for (const t of order) {
        if (result[t].length >= want[t]) continue;
        const cands = pool.filter((u => canDo(u.id, t)));
        if (!cands.length) {
          result[t].push({ username: PH, id: null, secondary_team: null });
          stat.noAccess++;
          // ใส่ placeholder ให้ครบจำนวนที่ขาดแล้วข้ามเว็บนี้
          while (result[t].length < want[t]) result[t].push({ username: PH, id: null, secondary_team: null });
          continue;
        }
        const u = pickFor(t, cands);
        const ago = daysAgo(u.id, t);
        if (ago === Infinity) stat.fresh++; else if (ago > S.gap) stat.rotated++; else stat.repeated++;
        result[t].push({ id: u.id, username: u.username, secondary_team: null, assigned_by: me() && me().username || '', _new: true });
        pool = pool.filter((x => String(x.id) !== String(u.id)));
        progress = true;
      }
    }
    return { roster: result, stat: stat, spare: pool.length };
  }

  window.rosterGenerate = async function() {
    const fillOnly = false;
    if (!window.rosterIsAdmin()) return Swal.fire('ไม่มีสิทธิ์', 'เฉพาะผู้จัดเวร AM เท่านั้น', 'warning');
    if (S.loading) return;
    if (!S.active.length) return Swal.fire('ไม่มีคน', 'ไม่มีพนักงาน AM มาทำงานในกะนี้ (เช็คกะ/วันลา)', 'error');
    {
      const T0 = teams();
      const minTotal = T0.reduce(((a, t) => a + S.quota[t].min), 0), needTotal = T0.reduce(((a, t) => a + S.quota[t].target), 0);
      if (S.active.length > needTotal) return Swal.fire('คนเกิน', `มา ${S.active.length} คน แต่สูงสุดรวม = ${needTotal} — เพิ่มตัวเลข "สูงสุด" ก่อนแล้วค่อยสุ่ม`, 'error');
      if (S.active.length < minTotal) return Swal.fire('คนขาด', `มา ${S.active.length} คน แต่ขั้นต่ำรวม = ${minTotal} — ลดตัวเลข "ขั้นต่ำ" ก่อนแล้วค่อยสุ่ม`, 'error');
    }
    const T = teams();
    const noAccess = S.active.filter((u => !T.some((t => canDo(u.id, t)))));
    if (noAccess.length === S.active.length) return Swal.fire('ยังไม่ได้ตั้งสิทธิ์เว็บ', 'ไม่มีใครมีสิทธิ์ทำเว็บไหนเลย กด "สิทธิ์เว็บ" เพื่อตั้งค่าก่อน', 'warning');
    if (!fillOnly && current() && !S.draft) {
      const ok = await Swal.fire({ icon: 'question', title: 'สุ่มใหม่ทั้งหมด?', text: 'ตารางที่บันทึกไว้จะถูกแทนที่หลังจากกด "บันทึก" (ยังยกเลิกได้ก่อนบันทึก)', showCancelButton: true, confirmButtonText: 'สุ่มใหม่', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#6366f1' });
      if (!ok.isConfirmed) return;
    }
    if (!S.rotation) await loadRotation();
    const { roster, stat, spare } = buildRoster(!!fillOnly);
    roster._key = rosterKey();
    const parts = [];
    parts.push(`<b>ยังไม่ได้บันทึก</b>`);
    parts.push(`ใหม่ ${stat.fresh} · วนครบ ${stat.rotated}` + (stat.repeated ? ` · <span style="color:var(--k-amber-tx)">ซ้ำ ${stat.repeated}</span>` : ''));
    if (stat.noAccess) parts.push(`<span style="color:var(--k-red-tx)">ขาด ${stat.noAccess} ช่อง (ไม่มีคนมีสิทธิ์)</span>`);
    if (spare) parts.push(`<span style="color:var(--k-amber-tx)">${spare} คนยังไม่ได้ลงเว็บ</span>`);
    if (noAccess.length) parts.push(`<span title="${esc(noAccess.map((u => u.username)).join(', '))}">${noAccess.length} คนไม่มีสิทธิ์เว็บใดเลย</span>`);
    roster._summary = parts.join(' · ');
    S.draft = roster;
    render();
  };

  window.rosterDiscardDraft = function() { S.draft = null; render(); };

  window.rosterSaveDraft = async function() {
    if (!S.draft || !window.rosterIsAdmin()) return;
    const key = rosterKey();
    const clean = {};
    teams().forEach((t => {
      clean[t] = (S.draft[t] || []).map((u => isPh(u) ? { username: PH, id: null, secondary_team: null } : { id: u.id, username: u.username, secondary_team: u.secondary_team || null, assigned_by: u.assigned_by || (me() && me().username) || '' }));
    }));
    Swal.fire({ title: 'กำลังบันทึก...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
    try {
      if (S.saved) {
        try { await appDB.from('settings').upsert([ { key: `backup_${key}`, value: JSON.stringify(S.saved) } ]); } catch (e) {}
      }
      const { error } = await appDB.from('settings').upsert([ { key: key, value: JSON.stringify(clean) } ]);
      if (error) throw error;
      const lines = teams().map((t => `${t}: ${(clean[t] || []).filter((u => !isPh(u))).map((u => u.username)).join(', ') || '-'}`));
      try {
        await appDB.from('system_logs').insert([ { action_type: 'จัดหน้าที่ AM (ใหม่)', performed_by: me() && me().username || '', target_details: `${S.date} ${S.shift} — ${lines.join(' | ')}` } ]);
      } catch (e) {}
      if (typeof window.clearSettingCache === 'function') window.clearSettingCache();
      if (window._k36RsmCache) window._k36RsmCache = null;
      if (typeof window.debouncedBroadcast === 'function') window.debouncedBroadcast('duty-updates', 'force_reload', 200);
      S.saved = clean; S.draft = null;
      Swal.fire({ icon: 'success', title: 'บันทึกแล้ว', timer: 1100, showConfirmButton: false });
      await window.rosterReload();
    } catch (e) {
      Swal.fire('บันทึกไม่สำเร็จ', e.message || String(e), 'error');
    }
  };

  window.rosterClear = async function() {
    if (!window.rosterIsAdmin()) return;
    if (S.draft && !S.saved) { S.draft = null; render(); return; }
    if (!S.saved) return Swal.fire('ยังไม่มีตาราง', '', 'info');
    const ok = await Swal.fire({ icon: 'warning', title: 'ล้างตารางของวัน/กะนี้?', text: `${fmtDate(S.date)} · ${S.shift} — กู้คืนได้จากปุ่ม "ย้อนหลัง"`, showCancelButton: true, confirmButtonText: 'ล้างเลย', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#ef4444' });
    if (!ok.isConfirmed) return;
    try {
      await appDB.from('settings').upsert([ { key: `backup_${rosterKey()}`, value: JSON.stringify(S.saved) } ]);
      const { error } = await appDB.from('settings').delete().eq('key', rosterKey());
      if (error) throw error;
      try { await appDB.from('system_logs').insert([ { action_type: 'ล้างตารางหน้าที่ AM', performed_by: me() && me().username || '', target_details: `${S.date} ${S.shift}` } ]); } catch (e) {}
      if (typeof window.clearSettingCache === 'function') window.clearSettingCache();
      if (typeof window.debouncedBroadcast === 'function') window.debouncedBroadcast('duty-updates', 'force_reload', 200);
      S.saved = null; S.draft = null;
      await window.rosterReload();
    } catch (e) { Swal.fire('ล้างไม่สำเร็จ', e.message || String(e), 'error'); }
  };

  // ---------------------------------------------------------------- ย้ายคน (กดชื่อ)
  function workingCopy() {
    // แก้ไขบน draft เสมอ; ถ้ายังไม่มี draft ให้ clone จาก saved
    if (!S.draft) {
      const src = S.saved || {};
      const c = {};
      teams().forEach((t => { c[t] = (src[t] || []).map((u => Object.assign({}, u))); }));
      c._key = rosterKey();
      c._summary = '<b>แก้ไขแล้ว ยังไม่ได้บันทึก</b>';
      S.draft = c;
    }
    return S.draft;
  }
  function findUser(uid) { return S.active.find((u => String(u.id) === String(uid))) || S.users.find((u => String(u.id) === String(uid))); }

  // popup เลือกเว็บ (ใช้ร่วมกันระหว่างย้ายคน / เอากลับมาทำงาน) → คืนชื่อเว็บ, '__absent__', หรือ null ถ้าปิด
  async function pickTeamPopup(u, fromTeam, opts) {
    opts = opts || {};
    const T = teams();
    const uid = String(u.id);
    const list = T.map((t => {
      const ok = canDo(uid, t);
      const ago = daysAgo(uid, t);
      const note = !ok ? ' · ไม่มีสิทธิ์' : (ago !== Infinity && ago <= S.gap ? ` · เพิ่งทำ ${ago} วันก่อน` : '');
      return `<button type="button" data-t="${t}" class="rs-pick" style="display:flex;align-items:center;gap:8px;width:100%;text-align:left;padding:9px 12px;border-radius:10px;border:1px solid ${t === fromTeam ? 'rgba(99,102,241,.6)' : 'var(--k-line2)'};background:${t === fromTeam ? 'rgba(99,102,241,.14)' : 'var(--k-panel2)'};color:var(--k-tx-strong);font-weight:800;font-size:13px;cursor:pointer;${ok ? '' : 'opacity:.45'}"><span style="flex:1">${t}</span><span style="font-size:11px;font-weight:600;color:var(--k-mute)">${((current() || {})[t] || []).filter((x => !isPh(x))).length}/${S.quota[t].target}${note}</span></button>`;
    })).join('');
    const absentBtn = opts.allowAbsent ? `<button type="button" data-t="__absent__" class="rs-pick" style="display:flex;align-items:center;gap:8px;width:100%;padding:9px 12px;border-radius:10px;border:1px dashed rgba(244,63,94,.5);background:rgba(244,63,94,.08);color:var(--k-red-tx);font-weight:800;font-size:13px;cursor:pointer;margin-top:4px"><span class="material-icons" style="font-size:16px">event_busy</span>วันนี้ไม่มา (ลงใบลา + เอาออก)</button>` : '';
    const r = await Swal.fire({
      title: `<div style="font-size:15px;font-weight:900">${esc(opts.title || ('ย้าย ' + u.username + ' ไปเว็บ'))}</div>`,
      html: `${opts.note ? `<div style="font-size:11.5px;color:var(--k-mute);text-align:left;margin-bottom:8px">${opts.note}</div>` : ''}<div style="display:flex;flex-direction:column;gap:6px;max-height:52vh;overflow-y:auto;padding:4px 2px">${list}${absentBtn}</div>`,
      background: '#0b1120', showConfirmButton: false, showCancelButton: true, cancelButtonText: opts.cancelText || 'ปิด', cancelButtonColor: '#475569',
      allowOutsideClick: !opts.required, allowEscapeKey: !opts.required,
      customClass: { popup: 'rounded-3xl border border-slate-700' },
      didOpen: (el) => { el.querySelectorAll('.rs-pick').forEach((b => b.addEventListener('click', (() => { Swal.close({ isConfirmed: true, value: b.dataset.t }); })))); }
    });
    if (!r || !r.isConfirmed || !r.value) return null;
    return r.value;
  }

  window.rosterMove = async function(uid, fromTeam) {
    if (!window.rosterIsAdmin()) return;
    const u = findUser(uid);
    if (!u) return;
    const T = teams();
    const to = await pickTeamPopup(u, fromTeam, { allowAbsent: true });
    if (to === '__absent__') return window.rosterMarkAbsent(uid);
    if (!to || to === fromTeam) return;
    if (to && !canDo(uid, to)) {
      const f = await Swal.fire({ icon: 'warning', title: `${u.username} ไม่มีสิทธิ์ทำ ${to}`, text: 'จะย้ายไปอยู่ดีไหม? (ไม่กระทบตั้งค่าสิทธิ์)', showCancelButton: true, confirmButtonText: 'ย้ายเลย', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#f59e0b' });
      if (!f.isConfirmed) return;
    }
    const d = workingCopy();
    T.forEach((t => { d[t] = (d[t] || []).filter((x => String(x.id) !== String(uid))); }));
    if (to) {
      // แทนที่ placeholder "ขาดคน" ถ้ามี
      const phIdx = (d[to] || []).findIndex(isPh);
      const entry = { id: u.id, username: u.username, secondary_team: null, assigned_by: me() && me().username || '', _new: true };
      if (phIdx >= 0) d[to][phIdx] = entry; else d[to].push(entry);
    }
    d._summary = '<b>แก้ไขแล้ว ยังไม่ได้บันทึก</b>';
    render();
  };

  // ---------------------------------------------------------------- เอากลับมาทำงาน (ยกเลิกใบลา + ให้เลือกเว็บ)
  window.rosterReturn = async function(uid) {
    if (!window.rosterIsAdmin()) return;
    const u = S.users.find((x => String(x.id) === String(uid)));
    if (!u) return;
    const code = (S.leaveByUser || {})[String(uid)] || '';
    const LB = { X: 'หยุด', XX: 'สลับกะ', X4: 'ลาครึ่งวัน', KL: 'ลากิจ/ป่วย', TX: 'สลับวันหยุด', PN: 'พักร้อน', KP: 'ขาดงาน' };
    const tomorrow = addDays(S.date, 1);
    const r = await Swal.fire({
      title: `<div style="font-size:15px;font-weight:900">${esc(u.username)} มาทำงาน ${esc(fmtDate(S.date))} เพราะ?</div>`,
      html: `<div style="font-size:11.5px;color:var(--k-mute);text-align:left;margin-bottom:10px">ในระบบลงไว้ว่า <b style="color:var(--k-tx)">${esc(LB[code] || code || 'ไม่มา')}</b> — เลือกสาเหตุเพื่อให้ตารางวันหยุดถูกต้อง</div>
        <div style="display:flex;flex-direction:column;gap:8px;text-align:left">
          <label style="display:flex;gap:10px;align-items:flex-start;padding:10px 12px;border-radius:10px;border:1px solid var(--k-line2);background:var(--k-panel2);cursor:pointer">
            <input type="radio" name="rsRet" value="cancel" checked style="margin-top:3px">
            <span><b style="color:var(--k-tx-strong)">ยกเลิกการลา/หยุด</b><br><span style="font-size:11.5px;color:var(--k-mute)">ลบรายการของวันนี้ออก ไม่มีวันหยุดชดเชย</span></span>
          </label>
          <label style="display:flex;gap:10px;align-items:flex-start;padding:10px 12px;border-radius:10px;border:1px solid var(--k-line2);background:var(--k-panel2);cursor:pointer">
            <input type="radio" name="rsRet" value="swap" style="margin-top:3px">
            <span style="flex:1"><b style="color:var(--k-tx-strong)">สลับวันหยุดไปวันอื่น</b><br><span style="font-size:11.5px;color:var(--k-mute)">ลบของวันนี้ แล้วลง <b>TX (สลับวันหยุด)</b> ในวันที่เลือก</span>
              <div style="margin-top:8px;display:flex;align-items:center;gap:8px"><span style="font-size:12px;color:var(--k-tx3)">ไปหยุดวันที่</span><input id="rsRetDate" type="date" value="${tomorrow}" min="${S.date}" style="padding:6px 10px;border-radius:8px;border:1px solid var(--k-line2);background:var(--k-field);color:var(--k-tx-strong);font-weight:700;font-size:13px"></div>
            </span>
          </label>
        </div>`,
      background: '#0b1120', showCancelButton: true, confirmButtonText: 'ยืนยัน เอากลับมาทำงาน', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#16a34a', cancelButtonColor: '#475569',
      customClass: { popup: 'rounded-3xl border border-slate-700' },
      didOpen: (el) => {
        el.querySelectorAll('input[name=rsRet]').forEach((rb => rb.addEventListener('change', (() => {
          el.querySelectorAll('label').forEach((l => { l.style.borderColor = l.querySelector('input').checked ? 'rgba(99,102,241,.6)' : 'var(--k-line2)'; }));
        }))));
        el.querySelector('#rsRetDate').addEventListener('focus', (() => { el.querySelector('input[name=rsRet][value=swap]').checked = true; el.querySelectorAll('input[name=rsRet]')[0].dispatchEvent(new Event('change')); }));
        el.querySelectorAll('label')[0].style.borderColor = 'rgba(99,102,241,.6)';
      },
      preConfirm: () => {
        const mode = (document.querySelector('.swal2-popup input[name=rsRet]:checked') || {}).value || 'cancel';
        const d = (document.querySelector('#rsRetDate') || {}).value || '';
        if (mode === 'swap' && !/^\d{4}-\d{2}-\d{2}$/.test(d)) { Swal.showValidationMessage('เลือกวันที่จะไปหยุดก่อน'); return false; }
        if (mode === 'swap' && d === S.date) { Swal.showValidationMessage('วันหยุดใหม่ต้องไม่ใช่วันนี้'); return false; }
        return { mode: mode, date: d };
      }
    });
    if (!r.isConfirmed || !r.value) return;
    const mode = r.value.mode, newDate = r.value.date;
    // ต้องเลือกเว็บให้เสร็จก่อน ถึงจะแตะตารางวันหยุด — กดยกเลิกตรงนี้ = ไม่เอากลับมา ใบลาคงเดิม
    const toTeam = await pickTeamPopup(u, '', { required: true, title: `${u.username} จะลงเว็บไหน?`, note: 'ต้องเลือกเว็บก่อน ถึงจะยกเลิกใบลาให้ (กด "ไม่เอากลับมา" = ไม่แก้อะไร)', cancelText: 'ไม่เอากลับมา' });
    if (!toTeam) return;
    if (!canDo(String(u.id), toTeam)) {
      const f = await Swal.fire({ icon: 'warning', title: `${u.username} ไม่มีสิทธิ์ทำ ${toTeam}`, text: 'จะลงอยู่ดีไหม?', showCancelButton: true, confirmButtonText: 'ลงเลย', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#f59e0b' });
      if (!f.isConfirmed) return;
    }
    Swal.fire({ title: 'กำลังแก้ตารางวันหยุด...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
    try {
      const { error } = await appDB.from('leave_requests').delete().eq('user_id', u.id).eq('leave_date', S.date);
      if (error) throw error;
      try { await appDB.from('leave_logs').insert({ action_type: 'ยกเลิก', user_id: u.id, username: u.username, actor_name: me() && me().username || 'Unknown', leave_date: S.date, department: DEPT }); } catch (e) {}
      let detail = `${u.username} ${S.date} [${code}] — ยกเลิก เอากลับมาทำงาน`;
      if (mode === 'swap') {
        const { data: ex } = await appDB.from('leave_requests').select('id').eq('user_id', u.id).eq('leave_date', newDate);
        if (ex && ex.length) {
          const { error: uErr } = await appDB.from('leave_requests').update({ reason: 'TX' }).eq('id', ex[0].id);
          if (uErr) throw uErr;
        } else {
          const { error: iErr } = await appDB.from('leave_requests').insert([ { user_id: u.id, user_name: u.username, leave_date: newDate, reason: 'TX', status: 'approved' } ]);
          if (iErr) throw iErr;
        }
        try { await appDB.from('leave_logs').insert({ action_type: 'จอง [TX]', user_id: u.id, username: u.username, actor_name: me() && me().username || 'Unknown', leave_date: newDate, department: DEPT }); } catch (e) {}
        detail = `${u.username} สลับวันหยุด ${S.date} [${code}] → ${newDate} [TX]`;
      }
      try { await appDB.from('system_logs').insert([ { action_type: 'แก้วันหยุดจากหน้าจัดหน้าที่', performed_by: me() && me().username || '', target_details: detail } ]); } catch (e) {}
    } catch (e) {
      return Swal.fire('แก้ตารางวันหยุดไม่สำเร็จ', e.message || String(e), 'error');
    }
    Swal.close();
    S.leaves.delete(String(uid));
    if (S.leaveByUser) delete S.leaveByUser[String(uid)];
    const GROUP = { X: 'off', X4: 'leave', KL: 'leave', PN: 'leave', TX: 'swapday', XX: 'shift', KP: 'absent' };
    if (S.leaveStat && code) { const g = GROUP[code] || 'other'; S.leaveStat[g] = Math.max(0, (S.leaveStat[g] || 0) - 1); }
    if (!S.active.some((x => String(x.id) === String(uid)))) S.active.push(u);
    const note = mode === 'swap' ? `ย้ายวันหยุดไป ${esc(fmtDate(newDate))} แล้ว` : 'ยกเลิกการลาแล้ว';
    if (current()) {
      const d = workingCopy();
      teams().forEach((t => { d[t] = (d[t] || []).filter((x => String(x.id) !== String(uid))); }));
      const entry = { id: u.id, username: u.username, secondary_team: null, assigned_by: me() && me().username || '', _new: true };
      const phIdx = (d[toTeam] || []).findIndex(isPh);
      if (phIdx >= 0) d[toTeam][phIdx] = entry; else (d[toTeam] = d[toTeam] || []).push(entry);
      d._summary = `<b>${esc(u.username)} กลับมาทำงาน → ${esc(toTeam)}</b> (${note}) — กด "บันทึก" เพื่อยืนยันตาราง`;
      render();
    } else {
      render();
      Swal.fire({ icon: 'success', title: note, text: `${u.username} → ${toTeam} (กดสุ่มเพื่อจัดตารางของวันนี้)`, timer: 1800, showConfirmButton: false });
    }
  };

  // ---------------------------------------------------------------- วันนี้ไม่มา (ลงใบลาให้ + เอาออกจากตาราง)
  window.rosterMarkAbsent = async function(uid) {
    if (!window.rosterIsAdmin()) return;
    const u = findUser(uid);
    if (!u) return;
    const TYPES = [
      [ 'X', 'หยุด (ปกติ)', '#ef4444' ], [ 'KL', 'ลากิจ / ป่วย', '#22c55e' ], [ 'X4', 'ลาครึ่งวัน', '#ec4899' ],
      [ 'PN', 'พักร้อน', '#92400e' ], [ 'TX', 'สลับวันหยุด', '#3b82f6' ], [ 'XX', 'สลับกะ / เปลี่ยนกะ', '#eab308' ], [ 'KP', 'ขาดงาน', '#a16207' ]
    ];
    const btns = TYPES.map((([code, lb, col]) => `<button type="button" data-c="${code}" class="rs-pick" style="display:flex;align-items:center;gap:10px;width:100%;text-align:left;padding:9px 12px;border-radius:10px;border:1px solid var(--k-line2);background:var(--k-panel2);color:var(--k-tx-strong);font-weight:800;font-size:13px;cursor:pointer"><span style="min-width:34px;text-align:center;padding:2px 6px;border-radius:6px;background:${col};color:#fff;font-size:11px;font-weight:900">${code}</span>${lb}</button>`)).join('');
    const r = await Swal.fire({
      title: `<div style="font-size:15px;font-weight:900">${esc(u.username)} วันนี้ไม่มาเพราะ</div>`,
      html: `<div style="font-size:11.5px;color:var(--k-mute);text-align:left;margin-bottom:8px">${esc(fmtDate(S.date))} — ระบบจะลงในหน้าวันหยุด/ลางานให้ แล้วเอาชื่อออกจากตาราง (ยังไม่บันทึกตารางจนกว่าจะกด "บันทึก")</div><div style="display:flex;flex-direction:column;gap:6px;max-height:52vh;overflow-y:auto;padding:2px">${btns}</div>`,
      background: '#0b1120', showConfirmButton: false, showCancelButton: true, cancelButtonText: 'ยกเลิก', cancelButtonColor: '#475569',
      customClass: { popup: 'rounded-3xl border border-slate-700' },
      didOpen: (el) => { el.querySelectorAll('.rs-pick').forEach((b => b.addEventListener('click', (() => Swal.close({ isConfirmed: true, value: b.dataset.c }))))); }
    });
    if (!r || !r.isConfirmed || !r.value) return;
    const code = r.value;
    Swal.fire({ title: 'กำลังลงใบลา...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
    try {
      const { data: exist } = await appDB.from('leave_requests').select('id, reason').eq('user_id', u.id).eq('leave_date', S.date);
      if (exist && exist.length) {
        const { error: uErr } = await appDB.from('leave_requests').update({ reason: code }).eq('id', exist[0].id);
        if (uErr) throw uErr;
      } else {
        const { error: iErr } = await appDB.from('leave_requests').insert([ { user_id: u.id, user_name: u.username, leave_date: S.date, reason: code, status: 'approved' } ]);
        if (iErr) throw iErr;
      }
      try {
        await appDB.from('leave_logs').insert({ action_type: `จอง [${code}]`, user_id: u.id, username: u.username, actor_name: me() && me().username || 'Unknown', leave_date: S.date, department: DEPT });
      } catch (e) {}
      try {
        await appDB.from('system_logs').insert([ { action_type: 'ลงใบลาจากหน้าจัดหน้าที่', performed_by: me() && me().username || '', target_details: `${u.username} ${S.date} [${code}]` } ]);
      } catch (e) {}
    } catch (e) {
      return Swal.fire('ลงใบลาไม่สำเร็จ', e.message || String(e), 'error');
    }
    // เอาออกจากตาราง (draft) + ตัดออกจากคนที่มา
    const d = workingCopy();
    teams().forEach((t => {
      const idx = (d[t] || []).findIndex((x => String(x.id) === String(uid)));
      if (idx >= 0) d[t][idx] = { username: PH, id: null, secondary_team: null };
    }));
    S.leaves.add(String(uid));
    S.active = S.active.filter((x => String(x.id) !== String(uid)));
    S.leaveByUser = S.leaveByUser || {};
    S.leaveByUser[String(uid)] = code;
    const GROUP = { X: 'off', X4: 'leave', KL: 'leave', PN: 'leave', TX: 'swapday', XX: 'shift', KP: 'absent' };
    S.leaveStat = S.leaveStat || { off: 0, leave: 0, swapday: 0, shift: 0, absent: 0, other: 0 };
    S.leaveStat[GROUP[code] || 'other']++;
    d._summary = `<b>เอา ${esc(u.username)} ออกแล้ว (${code})</b> — ย้ายคนจากเว็บอื่นมาแทน หรือสุ่มใหม่ แล้วกด "บันทึก"`;
    Swal.fire({ icon: 'success', title: 'ลงใบลาแล้ว', text: `${u.username} — ${code}`, timer: 1300, showConfirmButton: false });
    render();
  };

  window.rosterAddTo = async function(team) {
    if (!window.rosterIsAdmin()) return;
    const roster = current() || {};
    const assigned = new Set;
    teams().forEach((t => (roster[t] || []).forEach((u => { if (!isPh(u)) assigned.add(String(u.id)); }))));
    const spare = S.active.filter((u => !assigned.has(String(u.id))));
    if (!spare.length) return Swal.fire('ไม่มีคนที่ยังไม่ได้ลงเว็บ', '', 'info');
    const opts = spare.map((u => {
      const ok = canDo(u.id, team);
      const ago = daysAgo(u.id, team);
      const note = !ok ? 'ไม่มีสิทธิ์' : (ago !== Infinity && ago <= S.gap ? `เพิ่งทำ ${ago} วันก่อน` : (ago === Infinity ? 'ไม่เคยทำ' : `ล่าสุด ${ago} วันก่อน`));
      return `<button type="button" data-u="${esc(String(u.id))}" class="rs-pick" style="display:flex;align-items:center;gap:8px;width:100%;text-align:left;padding:9px 12px;border-radius:10px;border:1px solid var(--k-line2);background:var(--k-panel2);color:var(--k-tx-strong);font-weight:800;font-size:13px;cursor:pointer;${ok ? '' : 'opacity:.45'}"><span style="flex:1">${esc(u.username)}</span><span style="font-size:11px;font-weight:600;color:var(--k-mute)">${note}</span></button>`;
    })).join('');
    const r = await Swal.fire({
      title: `<div style="font-size:15px;font-weight:900">เพิ่มคนเข้า ${team}</div>`,
      html: `<div style="display:flex;flex-direction:column;gap:6px;max-height:52vh;overflow-y:auto;padding:4px 2px">${opts}</div>`,
      background: '#0b1120', showConfirmButton: false, showCancelButton: true, cancelButtonText: 'ปิด', cancelButtonColor: '#475569',
      customClass: { popup: 'rounded-3xl border border-slate-700' },
      didOpen: (el) => { el.querySelectorAll('.rs-pick').forEach((b => b.addEventListener('click', (() => Swal.close({ isConfirmed: true, value: b.dataset.u }))))); }
    });
    if (!r || !r.isConfirmed || !r.value) return;
    const u = findUser(r.value);
    if (!u) return;
    if (!canDo(u.id, team)) {
      const f = await Swal.fire({ icon: 'warning', title: `${u.username} ไม่มีสิทธิ์ทำ ${team}`, text: 'จะใส่ไปอยู่ดีไหม?', showCancelButton: true, confirmButtonText: 'ใส่เลย', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#f59e0b' });
      if (!f.isConfirmed) return;
    }
    const d = workingCopy();
    const phIdx = (d[team] || []).findIndex(isPh);
    const entry = { id: u.id, username: u.username, secondary_team: null, assigned_by: me() && me().username || '', _new: true };
    if (phIdx >= 0) d[team][phIdx] = entry; else d[team].push(entry);
    d._summary = '<b>แก้ไขแล้ว ยังไม่ได้บันทึก</b>';
    render();
  };

  // ---------------------------------------------------------------- สิทธิ์เว็บ (modal)
  window.rosterOpenAccess = async function() {
    if (!window.rosterIsAdmin()) return;
    const T = teams();
    const users = S.users.slice().sort(((a, b) => String(a.username).localeCompare(String(b.username), 'th')));
    const draft = {};
    users.forEach((u => { draft[String(u.id)] = (S.access[String(u.id)] || []).filter((t => T.includes(t))); }));
    const head = T.map((t => `<th style="padding:6px 4px;font-size:10.5px;font-weight:900;color:var(--k-tx3);white-space:nowrap;writing-mode:vertical-rl;transform:rotate(180deg);text-align:left">${t}</th>`)).join('');
    const rows = users.map((u => {
      const uid = String(u.id);
      const sh = u.allowed_shift && u.allowed_shift !== 'all' ? `<span style="font-size:10px;color:var(--k-mute);margin-left:4px">${esc(u.allowed_shift)}</span>` : '';
      return `<tr><td style="padding:5px 8px;font-size:12px;font-weight:800;color:var(--k-tx-strong);white-space:nowrap;position:sticky;left:0;background:var(--k-panel)">${esc(u.username)}${sh}</td>${T.map((t => `<td style="text-align:center;padding:3px"><input type="checkbox" data-u="${uid}" data-t="${t}" ${draft[uid].includes(t) ? 'checked' : ''} style="width:16px;height:16px;cursor:pointer"></td>`)).join('')}</tr>`;
    })).join('');
    const r = await Swal.fire({
      title: '<div style="font-size:15px;font-weight:900">สิทธิ์เว็บ — ใครทำเว็บไหนได้ (AM)</div>',
      html: `<div style="text-align:left;font-size:11.5px;color:var(--k-mute);margin-bottom:8px">ติ๊กเว็บที่พนักงานคนนั้นทำได้ · ใช้ร่วมกับหน้าจัดหน้าที่เดิม</div>
        <div style="max-height:60vh;overflow:auto;border:1px solid var(--k-line);border-radius:12px"><table style="border-collapse:collapse;width:100%"><thead><tr><th style="position:sticky;left:0;background:var(--k-panel);z-index:1"></th>${head}</tr></thead><tbody>${rows}</tbody></table></div>`,
      width: Math.min(900, window.innerWidth - 24), background: '#0b1120',
      showCancelButton: true, confirmButtonText: 'บันทึกสิทธิ์', cancelButtonText: 'ปิด', confirmButtonColor: '#6366f1', cancelButtonColor: '#475569',
      customClass: { popup: 'rounded-3xl border border-slate-700' },
      preConfirm: () => {
        const out = Object.assign({}, S.access);
        document.querySelectorAll('.swal2-popup input[type=checkbox][data-u]').forEach((cb => {
          const uid = cb.dataset.u, t = cb.dataset.t;
          out[uid] = (out[uid] || []).filter((x => x !== t));
          if (cb.checked) out[uid].push(t);
        }));
        return out;
      }
    });
    if (!r.isConfirmed || !r.value) return;
    const { error } = await appDB.from('settings').upsert([ { key: 'duty_access_matrix', value: JSON.stringify(r.value) } ]);
    if (error) return Swal.fire('บันทึกไม่สำเร็จ', error.message, 'error');
    S.access = r.value;
    if (typeof window.clearSettingCache === 'function') window.clearSettingCache();
    try { await appDB.from('system_logs').insert([ { action_type: 'ตั้งค่าสิทธิ์เว็บ (AM)', performed_by: me() && me().username || '', target_details: 'แก้จากหน้าจัดหน้าที่ใหม่' } ]); } catch (e) {}
    Swal.fire({ icon: 'success', title: 'บันทึกสิทธิ์แล้ว', timer: 1000, showConfirmButton: false });
    render();
  };

  // ---------------------------------------------------------------- ย้อนหลัง
  window.rosterOpenHistory = async function() {
    const days = 14;
    const keys = [];
    for (let i = 0; i < days; i++) keys.push(`duty_roster_${DEPT}_${addDays(S.date, -i)}_${S.shift}`);
    const { data } = await appDB.from('settings').select('key, value').in('key', keys);
    const map = {};
    (data || []).forEach((r => { try { map[r.key] = JSON.parse(r.value); } catch (e) {} }));
    const T = teams();
    const rows = [];
    for (let i = 0; i < days; i++) {
      const d = addDays(S.date, -i);
      const ro = map[`duty_roster_${DEPT}_${d}_${S.shift}`];
      const cells = ro ? T.map((t => `<td style="padding:4px 6px;font-size:11px;color:var(--k-tx2);vertical-align:top;border-left:1px solid var(--k-line)">${(ro[t] || []).filter((u => !isPh(u))).map((u => isMe(u) ? `<b style="color:#818cf8">${esc(u.username)}</b>` : esc(u.username))).join('<br>') || '<span style="color:var(--k-mute3)">-</span>'}</td>`)).join('') : `<td colspan="${T.length}" style="padding:4px 8px;font-size:11px;color:var(--k-mute3);border-left:1px solid var(--k-line)">ไม่มีตาราง</td>`;
      rows.push(`<tr style="border-top:1px solid var(--k-line);${d === S.date ? 'background:rgba(99,102,241,.08)' : ''}"><td style="padding:4px 8px;font-size:11.5px;font-weight:800;color:var(--k-tx-strong);white-space:nowrap;position:sticky;left:0;background:var(--k-panel)">${esc(fmtDate(d))}</td>${cells}</tr>`);
    }
    Swal.fire({
      title: `<div style="font-size:15px;font-weight:900">ย้อนหลัง ${days} วัน · ${esc(S.shift)}</div>`,
      html: `<div style="max-height:62vh;overflow:auto;border:1px solid var(--k-line);border-radius:12px;text-align:left"><table style="border-collapse:collapse;width:100%"><thead><tr><th style="position:sticky;left:0;background:var(--k-panel);padding:6px 8px;font-size:11px;color:var(--k-mute);text-align:left">วันที่</th>${T.map((t => `<th style="padding:6px;font-size:11px;font-weight:900;color:var(--k-tx3);border-left:1px solid var(--k-line)">${t}</th>`)).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`,
      width: Math.min(1000, window.innerWidth - 24), background: '#0b1120', showConfirmButton: false, showCancelButton: true, cancelButtonText: 'ปิด', cancelButtonColor: '#475569',
      customClass: { popup: 'rounded-3xl border border-slate-700' }
    });
  };
})();
