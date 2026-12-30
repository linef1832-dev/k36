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
  // แผนกของแท็บที่เปิดอยู่ (ตั้งได้จาก settings.roster_tabs)
  // กฎการสุ่มหน้าที่พิเศษ (ต่อแท็บ) — gap: null = ตามเว้นซ้ำเว็บ, 0 = ไม่เลี่ยงซ้ำ · multiMain: คนไม่พอ → คนเดียวเป็นหลักหลายงาน · keep: กดสุ่ม = เติมเฉพาะที่ขาด
  // กฎซัพพอร์ตข้ามเว็บ (ต่อแท็บ) — ค่าเริ่มต้นเปิดทุกตัว
  function normSupportRules(r) {
    r = r && typeof r === 'object' ? r : {};
    return { avoidBreak: r.avoidBreak !== false, noOverlap: r.noOverlap !== false, wholeWeb: r.wholeWeb !== false };
  }
  function normSpecialRules(r) {
    const o = r && typeof r === 'object' ? r : {};
    const g = o.gap === null || o.gap === undefined || o.gap === '' ? null : parseInt(o.gap);
    return {
      gap: o.avoidRepeat === false ? 0 : (g === null || isNaN(g) ? null : Math.max(0, Math.min(30, g))),   // ของเดิม: ปิด "เลี่ยงซ้ำ" = 0 วัน
      multiMain: o.multiMain !== undefined ? !!o.multiMain : o.oneMain === false,                           // ของเดิม: ปิด "หลักงานเดียว" = เปิดหลายงาน
      keep: o.keep !== false
    };
  }
  const DEFAULT_TABS = (window.getDepts ? window.getDepts('ops') : []).map((d => ({ label: d.label, dept: d.id, hide: [], secondary: d.mode === 'am' })));
  if (!DEFAULT_TABS.length) DEFAULT_TABS.push({ label: 'AM', dept: 'AM', hide: [], secondary: true });
  DEFAULT_TABS.forEach((t => { t.special = true; t.specialAuto = true; t.specialRules = normSpecialRules(null); }));
  const SHIFTS = window.getShiftIds ? window.getShiftIds('roster') : [ 'กะเช้า', 'กะกลาง', 'กะดึก' ];
  Object.defineProperty(SHIFTS, 'refresh', { value: () => { SHIFTS.length = 0; (window.getShiftIds ? window.getShiftIds('roster') : []).forEach((x => SHIFTS.push(x))); } });
  // ขนาดป๊อปอัพของหน้านี้ให้เท่ากันหมด: กล่องเล็ก 460 / กล่องใหญ่ 960 (สูงคงที่ผ่าน .rs-big)
  const RS_BIG_W = Math.min(960, (window.innerWidth || 1280) - 24);
  const Swal = window.Swal && window.Swal.mixin ? window.Swal.mixin({ width: Math.min(460, (window.innerWidth || 1280) - 24), customClass: { popup: 'rs-pop' } }) : window.Swal;
  const PH = 'ขาดคน (ไม่มีสิทธิ์)';
  const stCls = code => (STATUS_LB[code] ? 'st-' + code : 'bd-off');
  const STATUS_LB = { X: 'หยุด', XX: 'สลับกะ', X4: 'ลาครึ่งวัน', KL: 'ลากิจ/ป่วย', TX: 'สลับวันหยุด', PN: 'พักร้อน', KP: 'ขาดงาน' };

  const S = window.RS = window.RS || {
    date: null,
    shift: (window.defaultShiftId ? window.defaultShiftId('roster') : 'กะเช้า'),
    dept: (window.defaultDeptId ? window.defaultDeptId() : 'AM'),
    view: 'web',
    q: '',
    fStatus: '',
    tabs: null,       // [{label, dept, hide:[]}]
    tabIdx: 0,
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
    const tab = currentTab();
    const hide = tab && Array.isArray(tab.hide) ? tab.hide : [];
    return out.filter((t => !hide.includes(t)));
  }
  function allTeams() {
    return Array.isArray(window.TEAM_LIST) ? window.TEAM_LIST.slice() : (typeof TEAM_LIST !== 'undefined' ? TEAM_LIST.slice() : []);
  }
  function useMulti() { const t = currentTab(); return !!(t && t.multi); }
  function useGroupCover() { const t = currentTab(); return !!(t && t.groupCover); }
  // ---------- ห้อง Discord (ต่อแท็บ) ----------
  function roomNames() { const t = currentTab(); return t && t.rooms && Array.isArray(t.roomNames) ? t.roomNames : []; }
  function useRooms() { return roomNames().length > 0; }
  function roomKey() { return `duty_rooms_${S.dept}_${S.date}_${S.shift}`; }
  // เฉลี่ยเว็บลงห้อง: เว็บคนเยอะลงก่อน → ห้องที่คนน้อยสุดได้เว็บถัดไป (แบบเดียวกับหน้าเก่า)
  function assignRooms(roster, rooms) {
    const sizes = teams().map((t => ({ t: t, n: ((roster && roster[t]) || []).filter((u => !isPh(u))).length }))).filter((x => x.n > 0));
    sizes.sort(((a, b) => b.n - a.n || a.t.localeCompare(b.t)));
    const load = rooms.map((() => 0)), map = {};
    sizes.forEach((x => { let mi = 0; for (let i = 1; i < load.length; i++) if (load[i] < load[mi]) mi = i; map[x.t] = rooms[mi]; load[mi] += x.n; }));
    return map;
  }
  // ห้องของเว็บที่จะแสดง: ตารางที่บันทึกแล้ว = ห้องที่บันทึกไว้ · ร่างใหม่ = คำนวณสด
  function roomMapNow(roster) {
    if (!useRooms() || !roster) return {};
    if (!S.draft && S.rooms && Object.keys(S.rooms).length) return S.rooms;
    return assignRooms(roster, roomNames());
  }
  // กลุ่มเว็บร่วม (ห้องดิสเดียวกัน) ของแผนก(ครอบครัว)/กะนี้ จาก settings.break_web_groups — เฉพาะเว็บที่แสดงในแท็บ
  function groupsNow() {
    if (!useGroupCover() || typeof window.getWebGroupsOf !== 'function') return [];
    const fam = typeof window.deptFamily === 'function' ? window.deptFamily(S.dept) : S.dept;
    let gs = window.getWebGroupsOf(fam, S.shift) || [];
    if (!gs.length && fam !== S.dept) gs = window.getWebGroupsOf(S.dept, S.shift) || [];
    const T = teams();
    return gs.map((g => Array.isArray(g) ? g.filter((w => T.includes(w))) : [])).filter((g => g.length > 1));
  }
  function groupOf(t) { return groupsNow().find((g => g.includes(t))) || null; }

  // ---------------------------------------------------------------- คู่แฟนห้ามอยู่เว็บ/ห้องเดียวกัน
  // settings.duty_couples = [["12","34"], ...]  (คู่ของ user id · ใช้ร่วมทุกแผนกทุกกะ)
  // เปิดใช้เป็นรายแท็บด้วยสวิตช์ couples · ขอบเขตที่ห้าม = เว็บเดียวกัน และถ้าเว็บนั้นอยู่
  // กลุ่มห้องดิสร่วมกับเว็บอื่น ก็ห้ามอยู่เว็บไหนก็ตามในกลุ่มนั้นด้วย
  function normCouples(raw) {
    const out = [], seen = new Set;
    (Array.isArray(raw) ? raw : []).forEach((p => {
      if (!Array.isArray(p) || p.length < 2) return;
      const a = String(p[0] || '').trim(), b = String(p[1] || '').trim();
      if (!a || !b || a === b) return;
      const k = a < b ? a + '|' + b : b + '|' + a;
      if (seen.has(k)) return;
      seen.add(k);
      out.push([ a, b ]);
    }));
    return out;
  }
  function partnersOf(uid) {
    const id = String(uid), out = new Set;
    (S.couples || []).forEach((p => {
      if (p[0] === id) out.add(p[1]);
      else if (p[1] === id) out.add(p[0]);
    }));
    return out;
  }
  // สวิตช์เดียวใช้ทั้งระบบ (settings.duty_couples_on) — แผนกไหนก็เป็นแฟนกันได้
  // จึงไม่แยกรายแท็บ ไม่งั้นเปิดแท็บหนึ่งแต่ลืมอีกแท็บ กฎก็กันได้ทางเดียว
  function coupleOn() { return !!S.couplesOn && (S.couples || []).length > 0; }
  // กลุ่มห้องดิส — อ่านตรงจากการตั้งค่า ไม่ผูกกับสวิตช์ "ให้คนในกลุ่มดูแทน"
  function coupleGroups() {
    if (typeof window.getWebGroupsOf !== 'function') return [];
    const fam = typeof window.deptFamily === 'function' ? window.deptFamily(S.dept) : S.dept;
    let gs = window.getWebGroupsOf(fam, S.shift) || [];
    if (!gs.length && fam !== S.dept) gs = window.getWebGroupsOf(S.dept, S.shift) || [];
    const T = teams();
    return gs.map((g => Array.isArray(g) ? g.filter((w => T.includes(w))) : [])).filter((g => g.length > 1));
  }
  // ห้อง Discord ที่แท็บนี้จัดเว็บลงห้องเอง (ตั้งค่า → ห้อง Discord) → กลุ่มเว็บที่อยู่ห้องเดียวกัน
  // ตารางที่บันทึกแล้ว = ห้องที่บันทึกไว้ · ร่าง/ระหว่างสุ่ม = คำนวณจากจำนวนคนต่อเว็บ (สูตรเดียวกับตอนบันทึก)
  // ใช้กับกฎคู่แฟน: คู่แฟนอยู่คนละเว็บ แต่เว็บรวมอยู่ห้องเดียวกัน ก็ถือว่าชน
  const ROOM_COUPLE_DEPTS = [ 'AM', 'AMQL' ];   // แผนกที่กฎคู่แฟนดูห้อง Discord ด้วย (แผนกอื่น = เว็บเดียวกัน/กลุ่มเว็บร่วมเท่านั้น)
  // ห้องที่ตั้งเองเก็บตามตระกูลแผนก — ผู้สอน AM (AMQL) นั่งห้อง Discord เดียวกับ AM จึงใช้ห้องชุดของ AM
  const coupleRoomDept = dept => (typeof window.deptFamily === 'function' ? window.deptFamily(dept) : dept) || dept;
  function roomGroupsOf(roster) {
    if (!ROOM_COUPLE_DEPTS.includes(S.dept) || !roster) return [];
    // ตั้งห้องเองไว้ (ตั้งค่า → ห้อง Discord → ห้องสำหรับกฎคู่แฟน) = ใช้อันนี้ ไม่ต้องเปิดจัดห้องอัตโนมัติ
    // ไม่ตัดเว็บที่แท็บนี้ไม่ได้แสดงทิ้ง — คู่ที่อยู่อีกแท็บ (AM ↔ ผู้สอน AM) อาจนั่งเว็บนั้นในห้องเดียวกัน
    if ((S.coupleRooms || []).length) return S.coupleRooms.filter((g => g.length > 1));
    if (!useRooms()) return [];
    const rm = (roster === S.saved && !S.draft && S.rooms && Object.keys(S.rooms).length) ? S.rooms : assignRooms(roster, roomNames());
    const byRoom = {};
    Object.keys(rm || {}).forEach((t => { (byRoom[rm[t]] = byRoom[rm[t]] || []).push(t); }));
    const T = teams();
    return Object.values(byRoom).map((g => g.filter((w => T.includes(w))))).filter((g => g.length > 1));
  }
  // กลุ่มห้องทั้งหมดที่ใช้กับกฎคู่แฟน = กลุ่มเว็บร่วม (ตั้งค่าเวลาพัก) + ห้อง Discord ของตารางนี้
  function coupleGroupsFor(roster) { return coupleGroups().concat(roomGroupsOf(roster)); }
  // ขอบเขตที่ห้ามคู่อยู่ด้วยกัน = เว็บนี้ + ทุกเว็บที่อยู่กลุ่ม/ห้องเดียวกับเว็บนี้ (รวมทุกกลุ่มที่เว็บนี้อยู่)
  function coupleScope(t, gs) {
    const out = [ t ];
    (gs || coupleGroups()).forEach((g => { if (g.includes(t)) g.forEach((w => { if (!out.includes(w)) out.push(w); })); }));
    return out;
  }
  // ลงเว็บนี้แล้วจะไปชนคู่ของตัวเองไหม
  function coupleBlocked(roster, team, uid, gs) {
    if (!coupleOn()) return false;
    const mates = partnersOf(uid);
    if (!mates.size) return false;
    const id = String(uid);
    const scope = coupleScope(team, gs);
    if (scope.some((w => ((roster && roster[w]) || []).some((x =>
      !isPh(x) && x.id && String(x.id) !== id && mates.has(String(x.id))))))) return true;
    // คู่ของเขาอยู่แท็บผู้สอน/แท็บพี่น้อง ในเว็บเดียวกันหรือห้องเดียวกัน
    return !!coupleSibHit(team, uid, gs);
  }

  // คู่ที่อยู่แท็บพี่น้องและชนกับเว็บนี้ → คืนข้อมูลไว้ขึ้นป้าย
  function coupleSibHit(team, uid, gs) {
    const mates = partnersOf(uid);
    if (!mates.size) return null;
    const scope = coupleScope(team, gs);
    for (const m of mates) {
      const at = (S.sibAt || {})[m];
      if (at && scope.indexOf(at.web) >= 0) return at;
    }
    return null;
  }
  // คัดคนที่ไม่ชนคู่ไว้ก่อน · ถ้าคัดแล้วไม่เหลือใครเลย ยอมให้ชน (แล้วไปขึ้นป้ายแดงแทน)
  function coupleFirst(list, team, roster, gs) {
    if (!coupleOn() || !list.length) return list;
    const ok = list.filter((u => !coupleBlocked(roster, team, u.id, gs)));
    return ok.length ? ok : list;
  }
  // จุดที่ชนจริงในตารางตอนนี้ → "เว็บ|uid" เอาไว้ขึ้นป้ายแดง
  function coupleClashSet(roster) {
    const out = new Set;
    if (!coupleOn() || !roster) return out;
    const gs = coupleGroupsFor(roster);
    teams().forEach((t => {
      const scope = coupleScope(t, gs);
      const ids = [];
      scope.forEach((w => ((roster[w] || []).forEach((x => { if (!isPh(x) && x.id) ids.push(String(x.id)); })))));
      // คนในแท็บพี่น้อง (ผู้สอน ฯลฯ) ที่อยู่เว็บในขอบเขตเดียวกัน นับด้วย
      Object.keys(S.sibAt || {}).forEach((uid => { if (scope.indexOf(S.sibAt[uid].web) >= 0) ids.push(String(uid)); }));
      (roster[t] || []).forEach((x => {
        if (isPh(x) || !x.id) return;
        const mates = partnersOf(x.id);
        if (!mates.size) return;
        if (ids.some((id => id !== String(x.id) && mates.has(id)))) out.add(t + '|' + String(x.id));
      }));
    }));
    return out;
  }
  // รอบแก้ทีหลัง — ตอนเติมคนท้าย ๆ อาจไม่เหลือทางเลือกจนต้องวางคู่กันไว้ก่อน
  // รอบนี้ไล่สลับกับคนในเว็บอื่นที่สิทธิ์ถึงทั้งคู่ ถ้าสลับแล้วจุดที่ชนลดลงก็เอา
  // สลับแล้วยังไม่ดีขึ้นก็คืนที่เดิม · หาไม่เจอก็ปล่อยชนแล้วขึ้นป้ายแดง
  function coupleRepair(result) {
    if (!coupleOn()) return 0;
    const T = teams();
    let fixed = 0, guard = 0;
    while (guard++ < 40) {
      const before = coupleClashSet(result);
      if (!before.size) break;
      let done = false;
      for (const key of before) {
        const cut = key.lastIndexOf('|');
        const t = key.slice(0, cut), uid = key.slice(cut + 1);
        const mine = (result[t] || []).find((x => !isPh(x) && String(x.id) === uid && !x.group_cover && !x.web_lock));
        if (!mine) continue;
        // รวมทางสลับที่ "ลดจุดชนได้" ไว้ก่อน แล้วค่อยเลือกทางที่กระทบการวนเว็บน้อยสุด
        // (ไม่ใช่เจอทางแรกแล้วเอาเลย ไม่งั้นแก้คู่ได้แต่ไปทำให้คนซ้ำเว็บเดิม)
        const moves = [];
        for (const w of T) {
          if (w === t) continue;
          for (const other of (result[w] || [])) {
            if (isPh(other) || !other.id || other.group_cover || other.web_lock) continue;
            if (!canDo(mine.id, w) || !canDo(other.id, t)) continue;
            const i = result[t].indexOf(mine), j = result[w].indexOf(other);
            if (i < 0 || j < 0) continue;
            result[t][i] = other; result[w][j] = mine;
            const left = coupleClashSet(result).size;
            result[t][i] = mine; result[w][j] = other;
            if (left >= before.size) continue;
            const a1 = daysAgo(mine.id, w), a2 = daysAgo(other.id, t);
            const bad = repPen(mine.id, w) + repPen(other.id, t);
            moves.push({ i: i, j: j, w: w, other: other, left: left, bad: bad,
              far: (a1 === Infinity ? 1e9 : a1) + (a2 === Infinity ? 1e9 : a2) });
          }
        }
        if (moves.length) {
          // จุดชนเหลือน้อยสุดก่อน → ติดกฎเว้นซ้ำน้อยสุด → ห่างจากครั้งล่าสุดมากสุด
          moves.sort(((x, y) => x.left - y.left || x.bad - y.bad || y.far - x.far));
          const m = moves[0];
          result[t][m.i] = m.other; result[m.w][m.j] = mine;
          fixed++; done = true;
        }
        if (done) break;
      }
      if (!done) break;
    }
    return fixed;
  }
  // ---------------------------------------------------------------- ล็อกคนไว้เว็บ
  // settings.duty_web_lock_<dept>_<shift> = { "<เว็บ>": { "<uid>": { until: "YYYY-MM-DD"|null } } }
  // ไม่ผูกกับวัน เป็นค่าตั้งของทั้งกะ · until = วันสุดท้ายที่ยังล็อก (null = ไม่มีกำหนด)
  // หมดอายุแล้วถือว่าไม่มีล็อก และจะถูกล้างทิ้งตอนบันทึกครั้งถัดไป

  // แผนกอื่นทั้งหมด — คนละแท็บแต่ลงเว็บชุดเดียวกันได้ และแผนกไหนก็เป็นแฟนกันได้
  // กฎคู่แฟนจึงต้องมองข้ามแท็บทุกแผนก ไม่ใช่แค่ตระกูลเดียวกัน
  function siblingDepts() {
    if (typeof window.getDepts !== 'function') return [];
    try {
      return window.getDepts().map((d => d.id)).filter((id => id && id !== S.dept));
    } catch (e) { return []; }
  }
  function sibRosterKey(dept) { return `duty_roster_${dept}_${S.date}_${S.shift}`; }
  function webLockKey() { return `duty_web_lock_${S.dept}_${S.shift}`; }
  function normWebLock(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object') return out;
    Object.keys(raw).forEach((w => {
      const m = raw[w];
      if (!m || typeof m !== 'object') return;
      const box = {};
      Object.keys(m).forEach((uid => {
        const v = m[uid] || {};
        const until = typeof v === 'string' ? v : (v.until || null);
        box[String(uid)] = { until: until && /^\d{4}-\d{2}-\d{2}$/.test(until) ? until : null, by: v.by || '', at: v.at || '' };
      }));
      if (Object.keys(box).length) out[w] = box;
    }));
    return out;
  }
  function lockAlive(e) { return !!e && (!e.until || e.until >= S.date); }
  // เว็บที่คนนี้ถูกล็อกไว้ (ยังไม่หมดอายุ) · ไม่มีคืนค่าว่าง
  function lockedWebOf(uid) {
    const id = String(uid), L = S.wlock || {};
    return Object.keys(L).find((w => lockAlive(L[w][id]))) || '';
  }
  function lockedIn(web) {
    const box = (S.wlock || {})[web] || {};
    return Object.keys(box).filter((id => lockAlive(box[id])));
  }
  function lockNote(uid) {
    const w = lockedWebOf(uid);
    if (!w) return '';
    const e = (S.wlock[w] || {})[String(uid)];
    return e && e.until ? `ล็อกไว้ ${w} ถึง ${thDate(e.until)}` : `ล็อกไว้ ${w} ไม่มีกำหนด`;
  }
  function thDate(d) {
    try {
      const [ y, m, dd ] = String(d).split('-').map(Number);
      return new Date(y, m - 1, dd).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' });
    } catch (e) { return String(d); }
  }
  window.rsCoupleNameOf = function(uid) {
    const u = (S.allUsers || S.users || []).find((x => String(x.id) === String(uid)));
    return u ? u.username : '';
  };
  // ขั้นต่ำรวม: โหมดกลุ่ม = ต่อกลุ่ม (คนเดียวดูทั้งห้อง) + เว็บเดี่ยวตามปกติ
  function minTotalNow() {
    const T = teams();
    if (!useGroupCover()) return T.reduce(((a, t) => a + S.quota[t].min), 0);
    const gs = groupsNow(), inG = new Set(gs.flat());
    let m = 0;
    gs.forEach((g => { m += Math.max(...g.map((w => S.quota[w].min))); }));
    T.forEach((t => { if (!inG.has(t)) m += S.quota[t].min; }));
    return m;
  }
  function useSecondary() { const t = currentTab(); return !!(t && t.secondary); }
  // โชว์เว็บรองในตาราง: เปิดสวิตช์ "หน้าที่รอง" หรือเปิด "มุมมองตาราง" (ตารางติ๊ก S ได้ → ต้องเห็นในมุมมองอื่นด้วย)
  // มุมมองที่แท็บนี้เปิดไว้ (อย่างน้อย 1 เสมอ)
  function viewsOn() {
    const t = currentTab() || {};
    const out = [];
    if (t.viewWeb !== false) out.push('web');
    if (t.viewPerson !== false) out.push('person');
    if (t.matrix) out.push('matrix');
    return out.length ? out : [ 'web' ];
  }
  function secMultiOn() { const t = currentTab(); return useSecondary() && !!(t && t.secMulti); }
  function showSecondary() { return useSecondary(); }
  window.rsSecOn = useSecondary; window.rsSecMulti = secMultiOn;
  // ---- หน้าที่รอง (S): เก็บที่ duty_multi_sup_* ที่เดียว ทุกมุมมองเขียนที่นี่ แล้ว mirror เว็บแรกลง secondary_team ให้ระบบอื่นอ่าน
  function supMapNow() { const m = {}, T = teams(); Object.keys(S.sups || {}).forEach((k => { const ws = (S.sups[k] || []).filter((w => T.includes(w))); if (ws.length) m[k] = ws.slice(); })); return m; }
  function mirrorSups(roster, map) { teams().forEach((t => (roster[t] || []).forEach((x => { if (x && x.id) x.secondary_team = (map[String(x.id)] || [])[0] || null; })))); }
  // ร่างแก้ secondary_team มา (สุ่มรอง / ย้ายคน / ล้างรอง) → อัปเดตแผนที่ให้ตรง แล้ว mirror กลับ
  function syncSupsOnSave(clean) {
    const T = teams();
    if (!useSecondary()) { T.forEach((t => (clean[t] || []).forEach((x => { if (x) x.secondary_team = null; })))); return {}; }
    const multi = secMultiOn(), map = supMapNow(), seen = {};
    T.forEach((t => (clean[t] || []).forEach((x => {
      if (!x || !x.id) return;
      const k = String(x.id);
      if (seen[k]) return;                                    // 1 คนหลายเว็บหลัก → ดูแถวแรกพอ
      const st = T.includes(x.secondary_team) ? x.secondary_team : null, cur = map[k] || [];
      seen[k] = 1;
      if (st === (cur[0] || null)) return;                       // ร่างไม่ได้แก้ → คงของเดิม (รวมเว็บรองหลายอันจากมุมมองตาราง)
      if (!st) delete map[k]; else map[k] = multi ? [ st ].concat(cur.filter((w => w !== st))) : [ st ];
    }))));
    if (!multi) Object.keys(map).forEach((k => { map[k] = map[k].slice(0, 1); }));
    mirrorSups(clean, map);
    return map;
  }
  window.rsSupKeyNow = function() { return typeof window.dutyMultiSupKey === 'function' ? window.dutyMultiSupKey(S.dept, S.date, S.shift) : ''; };
  // ตั้งเว็บรองของคนหนึ่ง แล้วบันทึกทันที (ใช้จากมุมมองตามเว็บ/ตามรายชื่อ — มุมมองตารางมีคิวบันทึกของมันเอง)
  window.rsSupsSave = async function(uid, webs, label) {
    const T = teams(), k = String(uid);
    const map = supMapNow();
    const ws = (webs || []).filter((w => T.includes(w)));
    if (ws.length) map[k] = secMultiOn() ? ws : ws.slice(0, 1); else delete map[k];
    const roster = {};
    T.forEach((t => { roster[t] = ((S.saved || {})[t] || []).map((x => Object.assign({}, x))); }));
    mirrorSups(roster, map);
    const supKey = window.rsSupKeyNow();
    const ups = [ { key: rosterKey(), value: JSON.stringify(roster) } ];
    if (supKey) ups.push({ key: supKey, value: JSON.stringify(map) });
    const { error } = await appDB.from('settings').upsert(ups);
    if (error) throw error;
    S.saved = roster; S.sups = map;
    if (window.RS) window.RS.sups = map;
    if (typeof window.rsMxReset === 'function') window.rsMxReset();
    if (typeof window.clearSettingCache === 'function') window.clearSettingCache();
    if (window._k36RsmCache) window._k36RsmCache = null;
    if (label) { try { await appDB.from('system_logs').insert([ { action_type: 'จัดหน้าที่รอง', performed_by: me() && me().username || '', target_details: `${S.dept} ${S.shift} ${S.date} — ${label}` } ]); } catch (e) {} }
    if (typeof window.debouncedBroadcast === 'function') window.debouncedBroadcast('duty-updates', 'force_reload', 200);
    S.cache = {};
    render();
  };
  // เว็บรองทั้งหมดของคน (มุมมองตารางติ๊กได้หลายเว็บ) = คีย์ duty_multi_sup_* + secondary_team ในตารางเวร
  function supsOfUser(roster, uid) {
    const out = [];
    const live = (typeof window.rsMxSupsMap === 'function' && window.rsMxSupsMap()) || S.sups || {};
    (live[String(uid)] || []).forEach((w => { if (w && !out.includes(w)) out.push(w); }));
    const e = userEntry(roster, uid);
    if (e && e.secondary_team && !out.includes(e.secondary_team)) out.push(e.secondary_team);
    return out.filter((w => teams().includes(w)));
  }
  window.rsSupsOfUser = function(uid) { return supsOfUser(current() || {}, uid); };
  function teamsOfUser(roster, uid) { return teams().filter((t => ((roster && roster[t]) || []).some((x => !isPh(x) && String(x.id) === String(uid))))); }
  function currentTab() { return (S.tabs || DEFAULT_TABS)[S.tabIdx] || (S.tabs || DEFAULT_TABS)[0]; }
  function normalizeTabs(raw) {
    const arr = Array.isArray(raw) ? raw : [];
    const out = arr.map((t => ({
      label: String(t && t.label || t && t.dept || '').trim(),
      dept: String(t && t.dept || '').trim().toUpperCase(),
      hide: Array.isArray(t && t.hide) ? t.hide.filter(Boolean) : [],
      secondary: t && t.secMulti === undefined && !!(t && t.matrix) ? true : (t && t.secondary === undefined ? window.deptMode(String(t && t.dept || '')) === 'am' : !!(t && t.secondary)),
      secMulti: t && t.secMulti === undefined ? !!(t && t.matrix) : !!(t && t.secMulti),   // 1 คนถือรองได้หลายเว็บ
      multi: !!(t && t.multi),
      groupCover: !!(t && t.groupCover),   // เว็บที่ขาด ให้คนในกลุ่มเว็บร่วม (ห้องดิสเดียวกัน) ดูแทน
      couples: !!(t && t.couples),         // ค่าเก่ารายแท็บ — เก็บไว้อ่านอย่างเดียวเพื่อย้ายมาเป็นค่ากลางครั้งแรก
      rooms: !!(t && t.rooms),             // จัดเว็บลงห้อง Discord ตอนบันทึก (เฉลี่ยคนต่อห้อง)
      support: !!(t && t.support),         // ซัพพอร์ตข้ามเว็บ: ส่งคนทั้งเว็บไปช่วยอีกเว็บ ผลัดกันตามช่วงเวลา
      matrix: !!(t && t.matrix),           // มุมมองตาราง (คลิกช่องสลับ หลัก/รอง บันทึกทันที)
      viewWeb: !(t && t.viewWeb === false),     // เปิด/ปิดมุมมอง "ตามเว็บ"
      viewPerson: !(t && t.viewPerson === false), // เปิด/ปิดมุมมอง "ตามรายชื่อ"
      supportRules: normSupportRules(t && t.supportRules),
      roomNames: Array.isArray(t && t.roomNames) ? t.roomNames.map((x => String(x).trim())).filter(Boolean) : [],
      special: !(t && t.special === false),          // กล่องหน้าที่ประจำ/พิเศษ (ค่าเริ่มต้นเปิด)
      specialAuto: !(t && t.specialAuto === false),  // สุ่มหน้าที่พิเศษใหม่ทั้งชุดเมื่อบันทึกจัดหน้าที่หลัก
      specialRules: normSpecialRules(t && t.specialRules)
    }))).filter((t => t.dept));
    out.forEach((t => { if (t.groupCover) { t.multi = false; t.secondary = false; } if (!t.secondary) t.secMulti = false; }));
    out.forEach((t => { if (!t.label) t.label = t.dept; }));
    return out.length ? out : DEFAULT_TABS.map((t => Object.assign({}, t)));
  }
  async function loadTabs() {
    try {
      const { data } = await appDB.from('settings').select('value').eq('key', 'roster_tabs').maybeSingle();
      S.tabs = normalizeTabs(data && data.value ? JSON.parse(data.value) : null);
    } catch (e) { S.tabs = normalizeTabs(null); }
    if (S.tabIdx >= S.tabs.length) S.tabIdx = 0;
    S.dept = S.tabs[S.tabIdx].dept;
  }
  function systemDepts() {
    let list = [];
    try { if (typeof window.getSystemDepts === 'function') list = window.getSystemDepts(); } catch (e) {}
    // แผนกจากรายการแผนก (ตามลำดับ) + แผนกที่แท็บอ้างถึงแต่ไม่มีแล้ว (ให้แก้แท็บได้)
    const extra = (S.tabs || []).map((t => t.dept)).filter((d => d && !list.includes(d)));
    return [ ...new Set([ ...list, ...extra ].map((d => String(d).toUpperCase()))) ];
  }
  function rosterKey() { return `duty_roster_${S.dept}_${S.date}_${S.shift}`; }
  // ชื่อเดียวกันในเว็บเดียวกันต้องมีช่องเดียว (ข้อมูลจากหน้าเก่า/โหมดตั้งรวมอาจซ้ำมา) — เก็บช่องแรก
  function dedupeRoster(r) {
    if (!r || typeof r !== 'object') return r;
    let fixed = 0;
    Object.keys(r).forEach((t => {
      if (!Array.isArray(r[t])) return;
      const seen = new Set;
      r[t] = r[t].filter((u => { if (isPh(u)) return true; const k = String(u.id); if (seen.has(k)) { fixed++; return false; } seen.add(k); return true; }));
    }));
    if (fixed) console.warn('[roster] ตัดชื่อซ้ำในเว็บเดียวกัน', fixed);
    return r;
  }
  function quotaKey() { return `roster_quota_${S.dept}_${S.shift}`; }
  function me() { return window.currentUser || null; }
  function isMe(u) {
    const m = me();
    if (!m || !u) return false;
    if (u.id != null && m.id != null && String(u.id) === String(m.id)) return true;
    return !!(u.username && m.username && String(u.username).toLowerCase() === String(m.username).toLowerCase());
  }

  window.rosterRender = function() { try { render(); } catch (e) { console.warn('[roster] render', e); } };
  // ---- ของกลางให้มุมมองตาราง (roster/matrix.js) ใช้
  window.rsCtx = function() {
    return {
      teams: teams(), dept: S.dept, shift: S.shift, date: S.date,
      rosterKey: rosterKey(), supKey: typeof window.dutyMultiSupKey === 'function' ? window.dutyMultiSupKey(S.dept, S.date, S.shift) : '',
      active: S.active || [], users: S.users || [], leaves: S.leaves, leaveByUser: S.leaveByUser || {}, shiftToday: S.shiftToday || {},
      saved: S.saved, draft: S.draft, breaks: S.breaks || {}, statusLabel: STATUS_LB,
      tab: currentTab(), admin: window.rosterIsAdmin(), me: me()
    };
  };
  window.rsSetSaved = function(next) { S.saved = next; S.cache = {}; };
  window.rsBreaksOf = function(username) { return breaksOf(username); };
  window.rosterIsAdmin = function() {
    const p = id => typeof window.hasUserPerm === 'function' && window.hasUserPerm(id);
    return p('roster_manage') || p('duty_manage_' + String(S.dept || window.defaultDeptId()).toLowerCase()) || p('duty_manage');
  };

  // ---------------------------------------------------------------- โหลดข้อมูล
  async function loadUsers() {
    let list = window.GLOBAL_USER_LIST || [];
    if (!list.length && typeof window.getUsersCached === 'function') list = await window.getUsersCached();
    const normDept = u => window.normDept(u && u.department);
    S.allUsers = list || [];
    S.users = (list || []).filter((u => u && normDept(u) === S.dept));
  }

  // ---- โหลดทุกอย่างของ แผนก/วัน/กะ ใน 1 รอบ (4 query ยิงพร้อมกัน) แล้วค่อย apply
  function settingsKeysNow() {
    const keys = [ rosterKey(), quotaKey(), 'duty_access_matrix', 'duty_rotation_gap', roomKey(), 'break_web_groups', 'duty_couples', 'duty_couples_on', 'duty_couple_rooms', webLockKey() ];
    siblingDepts().forEach((d => keys.push(sibRosterKey(d))));
    for (let i = 1; i <= 30; i++) keys.push(`duty_roster_${S.dept}_${addDays(S.date, -i)}_${S.shift}`);
    if (typeof window.rsImpKeys === 'function') keys.push(...window.rsImpKeys());
    if (typeof window.rsSupKeys === 'function') keys.push(...window.rsSupKeys());
    if (typeof window.rsRefKeys === 'function') keys.push(...window.rsRefKeys());
    if (typeof window.dutyMultiSupKey === 'function') keys.push(window.dutyMultiSupKey(S.dept, S.date, S.shift));
    return keys;
  }
  // ประวัติ 30 วันของ "กะอื่น" ในแผนกเดียวกัน — ใช้คิดเว้นซ้ำเว็บข้ามกะ
  // (เมื่อวานทำ Jun88 กะดึก วันนี้ย้ายมากะเช้า ก็ยังนับว่าเพิ่งทำ Jun88)
  function xShiftKeys() {
    const keys = [];
    SHIFTS.forEach((sh => { if (sh === S.shift) return; for (let i = 1; i <= 30; i++) keys.push(`duty_roster_${S.dept}_${addDays(S.date, -i)}_${sh}`); }));
    return keys;
  }
  // ทุกคีย์ที่ตารางนี้ใช้ → มีคนบันทึกคีย์ไหน รู้ได้ว่ากระทบตารางไหนที่โหลดไว้แล้ว
  const ctxKeys = () => new Set(settingsKeysNow().concat(xShiftKeys()));
  async function fetchPool() {
    const dayStart = `${S.date}T00:00:00+07:00`, dayEnd = `${S.date}T23:59:59+07:00`;
    const [lv, tk, sc] = await Promise.all([
      appDB.from('leave_requests').select('user_id, reason, user_name, leave_date').eq('leave_date', S.date),
      appDB.from('scheduled_tasks').select('payload, scheduled_for, status').eq('task_type', 'individual_shift_update').gte('scheduled_for', dayStart).lte('scheduled_for', dayEnd),
      appDB.from('schedules').select('staff_name, time_slot').eq('work_date', S.date).eq('shift_name', S.shift)
    ]);
    if (lv.error) throw lv.error;
    if (tk.error) throw tk.error;
    return { lv: lv.data || [], tk: tk.data || [], sc: sc.data || [] };
  }
  async function fetchXShift() {
    const keys = xShiftKeys();
    if (!keys.length) return [];
    const parts = [];
    for (let i = 0; i < keys.length; i += 30) parts.push(keys.slice(i, i + 30));
    try {
      const res = await Promise.all(parts.map((k => appDB.from('settings').select('key, value').in('key', k))));
      return res.flatMap((r => (r && r.data) || []));
    } catch (e) { console.warn('[roster] xshift', e); return []; }
  }
  // คีย์ตารางย้อนหลัง → ห่างกี่วัน (ทุกกะของแผนกนี้)
  function rotAgoMap(lookback) {
    const ago = {};
    const shifts = SHIFTS.includes(S.shift) ? SHIFTS : SHIFTS.concat([ S.shift ]);
    for (let i = 1; i <= lookback; i++) shifts.forEach((sh => { ago[`duty_roster_${S.dept}_${addDays(S.date, -i)}_${sh}`] = i; }));
    return ago;
  }
  async function fetchAll() {
    const xsP = fetchXShift();
    const [pool, st] = await Promise.all([ fetchPool(), appDB.from('settings').select('key, value').in('key', settingsKeysNow()) ]);
    if (st.error) throw st.error;
    return Object.assign(pool, { rows: st.data || [], xs: await xsP });
  }
  // ---- มีคนบันทึกจากจออื่น → ดึงเฉพาะคีย์ที่เปลี่ยน แล้วแก้ทุกตารางที่โหลดไว้ (รวมที่ยังไม่ได้เปิดดู)
  const CHG = { log: [], todo: new Set, busy: false, timer: null };
  function noteChanges(keys, again) {
    if (!again) CHG.log.push(...keys);
    keys.forEach((k => CHG.todo.add(k)));
    clearTimeout(CHG.timer);
    CHG.timer = setTimeout(applyChanges, 150);
  }
  // โหลดเสร็จแล้วพบว่ามีคนบันทึกระหว่างโหลด → ของที่ได้มาอาจเก่า ดึงคีย์นั้นซ้ำ
  function putCache(k, raw, keys, from, ctx) {
    S.cache[k] = { raw: raw, sig: JSON.stringify(raw), keys: keys, ctx: ctx };
    if (CHG.log.length > from) noteChanges([ ...new Set(CHG.log.slice(from)) ], true);
  }
  async function applyChanges() {
    if (!$('rosterPage')) { CHG.todo.clear(); S.cache = {}; return; }   // ออกจากหน้าแล้ว → เปิดใหม่ค่อยโหลดสด
    if (CHG.busy || S.loading) { clearTimeout(CHG.timer); CHG.timer = setTimeout(applyChanges, 200); return; }
    const hits = Object.entries(S.cache || {});
    const need = [ ...CHG.todo ].filter((k => hits.some((([ , e ]) => e.keys.has(k)))));
    CHG.todo.clear();
    if (!need.length) return;
    CHG.busy = true;
    try {
      const ck = rosterKey(), rq = S.reqId, cur = (S.cache || {})[ck];
      const curHit = !!cur && need.some((k => cur.keys.has(k)));
      const [ st, pool ] = await Promise.all([ appDB.from('settings').select('key, value').in('key', need), curHit ? fetchPool() : null ]);
      if (st.error) throw st.error;
      const now = new Map((st.data || []).map((r => [ r.key, r ])));   // ไม่มีในผล = ถูกลบ
      const patch = (rows, has) => rows.filter((r => !need.includes(r.key))).concat(need.filter((k => has(k) && now.has(k))).map((k => now.get(k))));
      hits.forEach((([ k, e ]) => {
        if (S.cache[k] !== e || !need.some((x => e.keys.has(x)))) return;   // ถูกโหลดใหม่ไปแล้วระหว่างรอ
        const main = withCtx(e.ctx, (() => new Set(settingsKeysNow())));
        const raw = Object.assign({}, e.raw, k === ck ? pool : null, { rows: patch(e.raw.rows, (x => main.has(x))), xs: patch(e.raw.xs, (x => e.keys.has(x) && !main.has(x))) });
        S.cache[k] = Object.assign({}, e, { raw: raw, sig: JSON.stringify(raw) });
      }));
      if (curHit && rq === S.reqId && !S.loading && $('rosterPage') && S.cache[ck] && S.cache[ck].sig !== cur.sig) await showRaw(ck, S.cache[ck].raw);
    } catch (e) {
      console.warn('[roster] อัปเดตเฉพาะส่วนไม่สำเร็จ → โหลดใหม่ทั้งหมด', e);
      setTimeout(reloadAll, 1e3 + Math.random() * 3e3);
    } finally { CHG.busy = false; }
  }
  async function showRaw(ck, raw) {
    applyAll(raw);
    if (typeof window.rsImpAfterLoad === 'function') await window.rsImpAfterLoad();
    if (S.draft && S.draft._key !== ck) S.draft = null;
    render();
  }
  // โหลดใหม่ทั้งหมด (ตั้งค่าแท็บเปลี่ยน / จออื่นยังเป็นเว็บรุ่นเก่า / เน็ตหลุดแล้วกลับมา)
  async function reloadAll() {
    if (!$('rosterPage') || S.loading) return;
    const cur = rosterKey(); Object.keys(S.cache || {}).forEach((k => { if (k !== cur) delete S.cache[k]; }));
    // แท็บ/ตั้งค่าแท็บอาจถูกแก้จากเครื่องอื่น → โหลดแท็บใหม่ด้วย (คงแท็บที่เปิดอยู่)
    try { const curDept = S.dept; await loadTabs(); const i = S.tabs.findIndex((x => x.dept === curDept)); S.tabIdx = i >= 0 ? i : 0; S.dept = S.tabs[S.tabIdx].dept; if (S.dept !== curDept) { S.users = []; await loadUsers(); } renderTabs(); applyAdminUI(); } catch (e) {}
    if ($('rosterPage') && !S.loading) window.rosterReload();
  }
  function applyAll(raw) {
    applyPool(raw);
    applySettings(raw.rows);
    applyRotation(raw.rows.concat(raw.xs || []));
    if (typeof window.rsImpApply === 'function') window.rsImpApply(raw.rows);
    if (typeof window.rsSupApply === 'function') window.rsSupApply(raw.rows);
    if (typeof window.rsRefApply === 'function') window.rsRefApply(raw.rows.concat(raw.xs || []));
  }
  // ---- ดึงข้อมูลแท็บ/วัน/กะข้างเคียงไว้ล่วงหน้า → สลับแล้วขึ้นทันที
  function withCtx(ctx, fn) { const k = [ S.dept, S.shift, S.date ]; S.dept = ctx.dept; S.shift = ctx.shift; S.date = ctx.date; try { return fn(); } finally { S.dept = k[0]; S.shift = k[1]; S.date = k[2]; } }
  function keyOf(ctx) { return withCtx(ctx, rosterKey); }
  function prefetchOne(ctx) {
    S.cache = S.cache || {}; S._pf = S._pf || {};
    const k = keyOf(ctx);
    if (S.cache[k] || S._pf[k]) return S._pf[k] || null;
    const keys = withCtx(ctx, ctxKeys), from = CHG.log.length;
    const p = withCtx(ctx, fetchAll).then((raw => putCache(k, raw, keys, from, ctx))).catch((() => {})).finally((() => { delete S._pf[k]; }));
    S._pf[k] = p;
    return p;
  }
  window.rosterPrefetch = function() {
    if (!S.dept || !S.shift || !S.date) return;
    // อุ่น "แผนก" + "กะ" ของวันนี้ทันที (สองอันที่กดสลับบ่อยสุด) → กดแล้วขึ้นจากแคชทันที
    (S.tabs || DEFAULT_TABS).forEach((t => prefetchOne({ dept: t.dept, shift: S.shift, date: S.date })));
    SHIFTS.forEach((sh => { if (sh !== S.shift) prefetchOne({ dept: S.dept, shift: sh, date: S.date }); }));
    // วันก่อน/หลัง กดนานๆที อุ่นทีหลัง ไม่แย่งเน็ต (ดึงข้อมูลเท่าเดิม แค่เลื่อนเวลาอุ่น)
    clearTimeout(S._pfLater);
    S._pfLater = setTimeout((() => {
      if (!S.dept || !S.shift || !S.date || !$('rosterPage')) return;
      [ -1, 1 ].forEach((n => prefetchOne({ dept: S.dept, shift: S.shift, date: addDays(S.date, n) })));
    }), 1200);
  };
  // อุ่นเครื่องจากหน้าอื่น (global warm-up): โหลดแท็บ + เดาแผนก/กะของผู้ใช้ แล้วดึงข้อมูลรอไว้ ก่อนเปิดหน้านี้ครั้งแรก
  window.rosterWarm = async function() {
    try {
      const can = (typeof window.canPerm === 'function' && window.canPerm('roster')) || (typeof window.hasUserPerm === 'function' && window.hasUserPerm('roster'));
      if (!can || S._tabInit) return;
      SHIFTS.refresh();
      if (!S.tabs) await loadTabs();
      const m = me();
      const md = m && m.department ? window.normDept(m.department) : '';
      const i = S.tabs.findIndex((t => t.dept === md));
      S.dept = (i >= 0 ? S.tabs[i] : S.tabs[0]).dept;
      if (!S.date) S.date = todayStr();
      if (!SHIFTS.includes(S.shift)) S.shift = SHIFTS.includes(m && m.allowed_shift) ? m.allowed_shift : SHIFTS[0];
      if (!S.allUsers || !S.allUsers.length) await loadUsers();
      window.rosterPrefetch();
    } catch (e) { console.warn('[roster] warm', e); }
  };
  function applyPool({ lv, tk, sc }) {
    lv = { data: lv }; tk = { data: tk }; sc = { data: sc };
    S.breaks = {};
    (sc.data || []).forEach((b => { if (!b.staff_name) return; (S.breaks[b.staff_name] = S.breaks[b.staff_name] || []).push(b.time_slot); }));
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
        if (window.shiftIsNight(pl.target_shift)) swapNight.add(String(pl.user_id));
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

  function applySettings(data) {
    const row = k => (data || []).find((r => r.key === k));
    const parse = (r, fb) => { try { return r && r.value ? JSON.parse(r.value) : fb; } catch (e) { return fb; } };
    S.access = parse(row('duty_access_matrix'), {});
    S.couples = normCouples(parse(row('duty_couples'), []));
    // ยังไม่เคยมีค่ากลาง → ถือตามของเก่าที่เคยตั้งไว้รายแท็บ จะได้ไม่เงียบปิดไปเอง
    const cpRow = row('duty_couples_on');
    S.couplesOn = cpRow ? String(cpRow.value) === '1' : (S.tabs || []).some((t => t && t.couples));
    S.wlock = normWebLock(parse(row(webLockKey()), {}));
    // ใครอยู่เว็บไหนในแท็บผู้สอน/แท็บพี่น้อง ของวันและกะเดียวกัน → { uid: {web, dept, name} }
    S.sibAt = {};
    siblingDepts().forEach((d => {
      const r = parse(row(sibRosterKey(d)), null);
      if (!r || typeof r !== 'object') return;
      Object.keys(r).forEach((w => {
        if (w.charAt(0) === '_' || !Array.isArray(r[w])) return;
        r[w].forEach((x => {
          if (!x || !x.id || x.username === PH) return;
          S.sibAt[String(x.id)] = { web: w, dept: d, name: x.username || '' };
        }));
      }));
    }));
    S.saved = dedupeRoster(parse(row(rosterKey()), null));
    S.rooms = parse(row(roomKey()), {}) || {};
    const gapRaw = parse(row('duty_rotation_gap'), null);
    S.gap = 3;
    if (typeof gapRaw === 'number') S.gap = gapRaw;
    else if (gapRaw && typeof gapRaw === 'object' && gapRaw[S.dept] !== undefined) S.gap = parseInt(gapRaw[S.dept]);
    if (isNaN(S.gap) || S.gap < 0) S.gap = 3;
    // เว้นซ้ำแยกรายเว็บ (ตั้งค่า → ตัวเลือกการสุ่ม) เก็บใน duty_rotation_gap._web[แผนก][เว็บ] — เว็บที่ไม่ได้ตั้ง = ใช้ค่ารวม S.gap
    S.gapWeb = {};
    const gw = gapRaw && typeof gapRaw === 'object' && gapRaw._web && gapRaw._web[S.dept];
    // ตั้งค่าแยกรายเว็บถูกเอาออกจากหน้าตั้งค่าแล้ว → ใช้ค่าเดียวทุกเว็บ (ค่าเก่าที่เคยบันทึกไม่มีผล)
    if (false && workdayMode() && gw && typeof gw === 'object') Object.keys(gw).forEach((w => { const v = parseInt(gw[w]); if (!isNaN(v) && v >= 0) S.gapWeb[w] = Math.min(30, v); }));
    // ห้อง Discord ที่ตั้งเองสำหรับกฎคู่แฟน (ตั้งค่า → ห้อง Discord) ของแผนก/กะนี้
    S.coupleRooms = [];
    { const cr = parse(row('duty_couple_rooms'), {}); const rd = coupleRoomDept(S.dept); const g = cr && cr[rd] && cr[rd][S.shift];
      if (Array.isArray(g)) S.coupleRooms = g.filter((x => Array.isArray(x))).map((x => x.map(String))); }
    S.quota = normalizeQuota(parse(row(quotaKey()), null));
    try { const mk = typeof window.dutyMultiSupKey === 'function' ? window.dutyMultiSupKey(S.dept, S.date, S.shift) : ''; const mr = mk ? row(mk) : null; S.sups = mr && mr.value ? JSON.parse(mr.value) || {} : {}; } catch (e) { S.sups = {}; }
    const bwg = row('break_web_groups');
    if (bwg) { try { window._breakWebGroups = JSON.parse(bwg.value || '{}') || {}; } catch (e) {} }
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

  // แผนกที่นับเว้นซ้ำเป็น "วันทำงาน" + ตั้งเว้นซ้ำแยกรายเว็บได้ (แผนกอื่นใช้แบบเดิม: วันตามปฏิทิน ค่าเดียวทุกเว็บ)
  const WORKDAY_DEPTS = [ 'AM', 'OD' ];
  const workdayMode = dept => WORKDAY_DEPTS.includes(dept || S.dept);
  window.rsWorkday = workdayMode;

  function applyRotation(data) {
    return workdayMode() ? applyRotationWorkday(data) : applyRotationCalendar(data);
  }

  // แบบเดิม (วันตามปฏิทิน) — ใช้กับทุกแผนกที่ไม่อยู่ใน WORKDAY_DEPTS
  function applyRotationCalendar(data) {
    const lookback = Math.min(30, Math.max(10, teams().length + 4, S.gap + 2));
    const ago = rotAgoMap(lookback);   // ทุกกะ ไม่ใช่แค่กะที่เปิดอยู่
    const lastSeen = {}, counts = {}, prev = {};
    let found = 0;
    try {
      (data || []).filter((r => ago[r.key])).forEach((r => {
        let ro; try { ro = typeof r.value === 'string' ? JSON.parse(r.value) : r.value; } catch (e) { return; }
        if (!ro || typeof ro !== 'object') return;
        found++;
        // ข้ามคีย์ข้อมูลประกอบ (_xxx) และค่าที่ไม่ใช่รายชื่อ — เดิม forEach บน object จะพังทั้งลูป ประวัติหายหมด
        Object.entries(ro || {}).forEach((([team, list]) => (team.charAt(0) === '_' || !Array.isArray(list) ? [] : list).forEach((u => {
          if (isPh(u) || !u || u.id == null) return;
          const uid = String(u.id);
          lastSeen[uid] = lastSeen[uid] || {}; counts[uid] = counts[uid] || {};
          if (lastSeen[uid][team] === undefined || ago[r.key] < lastSeen[uid][team]) lastSeen[uid][team] = ago[r.key];
          counts[uid][team] = (counts[uid][team] || 0) + 1;
          rotPrevAdd(prev, uid, ago[r.key], team, u.secondary_team);
          if (u.secondary_team) {
            const st = u.secondary_team;
            if (lastSeen[uid][st] === undefined || ago[r.key] < lastSeen[uid][st]) lastSeen[uid][st] = ago[r.key];
          }
        }))));
      }));
    } catch (e) { console.warn('[roster] rotation', e); }
    S.rotation = { lastSeen: lastSeen, counts: counts, found: found, lookback: lookback, prev: prev };
  }
  // วันทำงานล่าสุดของแต่ละคน ทำเว็บอะไร (หลัก + รอง) — โชว์ในป้ายชื่อ/ป้ายเว็บ
  function rotPrevAdd(prev, uid, i, team, sec) {
    const p = prev[uid];
    if (p && p.i < i) return;                 // มีวันที่ใหม่กว่าแล้ว
    const q = !p || p.i > i ? (prev[uid] = { i: i, main: [], sub: [] }) : p;
    if (team && !q.main.includes(team)) q.main.push(team);
    if (sec && !q.sub.includes(sec)) q.sub.push(sec);
  }
  // ป้ายเล็ก "เมื่อวาน MK8 · VV72" ต่อท้ายชื่อ (หลัก = เขียวอมฟ้า · รอง = ชมพู) — ขึ้นเฉพาะคนที่เมื่อวานมีชื่อในตาราง
  function prevChip(uid) {
    const p = S.rotation && S.rotation.prev && S.rotation.prev[String(uid)];
    if (!p || p.i !== 1 || !(p.main.length || p.sub.length)) return '';
    const m = p.main.map((w => `<b class="m">${esc(w)}</b>`)).join(', ');
    const sb = p.sub.map((w => `<b class="s">${esc(w)}</b>`)).join(', ');
    return `<span class="yd" title="${esc(prevText(uid))}">เมื่อวาน ${[ m, sb ].filter(Boolean).join(' · ')}</span>`;
  }
  function prevText(uid) {
    const p = S.rotation && S.rotation.prev && S.rotation.prev[String(uid)];
    if (!p || p.i !== 1) return 'เมื่อวาน: ไม่ได้ทำงาน';   // บอกเฉพาะเมื่อวาน
    return `เมื่อวาน: หลัก ${p.main.join(', ') || '-'}${p.sub.length ? ' · รอง ' + p.sub.join(', ') : ''}`;
  }

  // AM: นับ "ห่างจากครั้งล่าสุด" เป็นรอบที่คนนั้นมาทำงานจริง ไม่ใช่วันตามปฏิทิน
  // วันหยุด/ลา/วันที่ไม่มีชื่อในตาราง ไม่นับ → กลับมาจากหยุดแล้วยังติดเว้นซ้ำต่อจากเดิม ไม่ได้เว็บเดิมทันที
  // lastSeen[uid][เว็บ] = 1 คือรอบทำงานล่าสุดของเขา, 2 = รอบก่อนนั้น ...
  function applyRotationWorkday(data) {
    const lookback = 30;   // settingsKeysNow + fetchXShift โหลดย้อนหลัง 30 วัน (ทุกกะ) ไว้แล้ว
    const ago = rotAgoMap(lookback);
    const lastSeen = {}, counts = {}, worked = {}, hist = {}, prev = {};
    let found = 0;
    try {
      const days = (data || []).filter((r => ago[r.key])).map((r => { try { return { i: ago[r.key], ro: typeof r.value === 'string' ? JSON.parse(r.value) : r.value }; } catch (e) { return null; } }))
        .filter((d => d && d.ro && typeof d.ro === 'object')).sort(((a, b) => a.i - b.i));   // ใหม่ → เก่า
      days.forEach((d => {
        found++;
        const day = {};   // uid → [เว็บที่ทำวันนั้น]
        const daySec = {};
        Object.entries(d.ro).forEach((([team, list]) => {
          if (team.charAt(0) === '_' || !Array.isArray(list)) return;
          list.forEach((u => {
            if (isPh(u) || !u || u.id == null) return;
            const uid = String(u.id);
            (day[uid] = day[uid] || []).push(team);
            if (u.secondary_team && typeof u.secondary_team === 'string') (daySec[uid] = daySec[uid] || []).push(u.secondary_team);
            rotPrevAdd(prev, uid, d.i, team, u.secondary_team);
            counts[uid] = counts[uid] || {};
            counts[uid][team] = (counts[uid][team] || 0) + 1;
          }));
        }));
        Object.keys(day).forEach((uid => {
          const n = worked[uid] = (worked[uid] || 0) + 1;   // วันนี้เป็นรอบทำงานที่ n นับย้อนจากล่าสุด
          if (n <= 3) (hist[uid] = hist[uid] || []).push({ date: addDays(S.date, -d.i), webs: day[uid].slice() });
          lastSeen[uid] = lastSeen[uid] || {};
          day[uid].forEach((t => { if (lastSeen[uid][t] === undefined) lastSeen[uid][t] = n; }));
          (daySec[uid] || []).forEach((t => { if (lastSeen[uid][t] === undefined) lastSeen[uid][t] = n; }));
        }));
      }));
    } catch (e) { console.warn('[roster] rotation', e); }
    S.rotation = { lastSeen: lastSeen, counts: counts, found: found, lookback: lookback, hist: hist, prev: prev };
  }
  // แถบ "3 วันทำงานล่าสุดทำเว็บไหน" (เฉพาะแผนกที่นับแบบวันทำงาน) — เว็บที่ตั้งเว้นซ้ำไว้ขึ้นสีส้ม
  function histHtml(uid) {
    if (!workdayMode()) return '';
    const h = (S.rotation && S.rotation.hist && S.rotation.hist[String(uid)]) || [];
    const dm = d => String(d).slice(8, 10).replace(/^0/, '') + '/' + String(d).slice(5, 7).replace(/^0/, '');
    const items = h.map((x => `<span style="white-space:nowrap"><span style="color:var(--k-mute)">${dm(x.date)}</span> ${x.webs.map((w => `<b style="color:${gapFor(w) > 0 ? '#fbbf24' : 'var(--k-tx-strong)'}">${esc(w)}</b>`)).join('+')}</span>`));
    return `<div style="margin:2px 0 10px;padding:7px 10px;border-radius:10px;border:1px solid var(--k-line2);background:var(--k-panel2);font-size:11.5px;font-weight:700;text-align:left;line-height:1.7"><span style="color:var(--k-mute)">3 วันทำงานล่าสุด:</span> ${items.length ? items.join(' · ') : '<span style="color:var(--k-mute)">ยังไม่มีประวัติ (30 วันย้อนหลัง)</span>'}</div>`;
  }
  async function loadRotation() {
    const hit = S.cache && S.cache[rosterKey()];
    if (hit) return applyRotation(hit.raw.rows.concat(hit.raw.xs || []));
    const [ { data }, xs ] = await Promise.all([ appDB.from('settings').select('key, value').in('key', settingsKeysNow()), fetchXShift() ]);
    applyRotation((data || []).concat(xs));
  }
  const daysAgo = (uid, team) => {
    const m = S.rotation && S.rotation.lastSeen[String(uid)];
    return !m || m[team] === undefined ? Infinity : m[team];
  };
  // เว้นซ้ำของเว็บนี้ (ตั้งแยกรายเว็บได้ ไม่ตั้ง = ค่ารวมของแท็บ)
  const gapFor = team => (S.gapWeb && S.gapWeb[team] !== undefined ? S.gapWeb[team] : S.gap);
  const maxGap = () => Math.max(S.gap || 0, ...Object.values(S.gapWeb || {}));
  // ยังไม่พ้นกำหนดเว้นซ้ำของเว็บนี้
  const isRep = (uid, team) => { const a = daysAgo(uid, team); return a !== Infinity && a <= gapFor(team); };
  // ยังไม่พ้นเว้นซ้ำ "หนักแค่ไหน" — ทำเมื่อวาน = หนักสุด (gap) · ยิ่งห่างยิ่งเบา · พ้นแล้ว = 0
  // ใช้ตอนทุกคนติดเว้นซ้ำหมด (เช่น Jun88 ใช้คนวันละ 1/3 ของทั้งหมด) จะได้แยกออกว่าใครควรซ้ำก่อน
  const repPen = (uid, team) => { const a = daysAgo(uid, team), g = gapFor(team); return a !== Infinity && a <= g ? g + 1 - a : 0; };
  const timesOn = (uid, team) => (S.rotation && S.rotation.counts[String(uid)] && S.rotation.counts[String(uid)][team]) || 0;
  const canDo = (uid, team) => (S.access[String(uid)] || []).includes(team);

  // ---------------------------------------------------------------- init / reload
  window.initRoster = async function() {
    installTip();
    const page = $('rosterPage');
    if (!page) return;
    const can = (typeof window.canPerm === 'function' && window.canPerm('roster')) || (typeof window.hasUserPerm === 'function' && window.hasUserPerm('roster'));
    if (!can) { $('rosterNoPerm').classList.remove('hidden'); return; }
    $('rosterNoPerm').classList.add('hidden');
    const app = $('rosterApp');
    app.classList.remove('hidden'); app.style.display = 'flex';
    if (!S.date) S.date = todayStr();
    if ($('rosterDate')) $('rosterDate').value = S.date;
    // เปิดครั้งแรก: เดาแผนก/กะจากผู้ใช้ แล้วยิงโหลดข้อมูลตารางล่วงหน้า "พร้อมกับ" roster_tabs — ถ้าเดาถูก (ปกติถูก) เหลือรอ DB รอบเดียว
    S._pre = null;
    if (!S._tabInit) {
      try {
        SHIFTS.refresh();
        const m = me();
        const md = m && m.department ? window.normDept(m.department) : '';
        const sh = SHIFTS.includes(m && m.allowed_shift) ? m.allowed_shift : SHIFTS[0];
        if (md && sh && !(S.cache && S.cache[withCtx({ dept: md, shift: sh, date: S.date }, rosterKey)])) {
          const keep = [ S.dept, S.shift ];
          S.dept = md; S.shift = sh;
          S._pre = { key: rosterKey(), p: fetchAll().catch((() => null)) };
          S.dept = keep[0]; S.shift = keep[1];
        }
      } catch (e) { S._pre = null; }
    }
    await Promise.all([ (!S.users.length || !S.allUsers) ? loadUsers() : null, loadTabs() ]);   // ยิงพร้อมกัน ลด 1 รอบ
    if (!S._tabInit) {
      const m = me();
      const md = m && m.department ? window.normDept(m.department) : '';
      const i = S.tabs.findIndex((t => t.dept === md));
      if (i >= 0) S.tabIdx = i;
      S.dept = S.tabs[S.tabIdx].dept;
      S._tabInit = true;
    }
    S.users = [];
    await loadUsers();
    if (!$('rosterPage')) return;             // สลับหน้าไปแล้วระหว่างโหลด
    renderTabs();
    SHIFTS.refresh();
    if ($('rosterShiftSeg')) $('rosterShiftSeg').innerHTML = SHIFTS.map((sid => `<button type="button" data-sh="${esc(sid)}" onclick="rosterSetShift('${esc(sid)}')">${esc(window.shiftShort(sid))}</button>`)).join('');
    if (!SHIFTS.includes(S.shift)) S.shift = SHIFTS[0] || '';
    if ($('rosterShift')) {
      if (!S._shiftInit) {
        const m = me();
        const mySh = m && S.shiftToday[String(m.id)] || (m && m.allowed_shift);
        if (SHIFTS.includes(mySh)) S.shift = mySh;
        S._shiftInit = true;
      }
      $('rosterShift').value = S.shift;
    }
    try { const v = localStorage.getItem('roster_view'); if (v === 'person' || v === 'web' || v === 'matrix') S.view = v; } catch (e) {}
    applyAdminUI();
    syncSegs();
    S.draft = null;
    await window.rosterReload();
    subscribe();
  };

  function applyAdminUI() {
    const page = $('rosterPage');
    const admin = window.rosterIsAdmin();
    if (page) page.classList.toggle('admin', admin);
    $('rosterAdminBar').style.display = admin ? 'flex' : 'none';
    $('rosterModeTag').textContent = (admin ? 'จัดหน้าที่ ' : 'ดูหน้าที่ ') + (currentTab().label || S.dept);
    const sb = $('rosterSettingsBtn');
    if (sb) sb.style.display = admin ? '' : 'none';
  }

  function renderTabs() {
    const bar = $('rosterTabs');
    if (!bar) return;
    const tabs = S.tabs || DEFAULT_TABS;
    bar.innerHTML = tabs.map(((t, i) => `<button type="button" class="rs-tab${i === S.tabIdx ? ' on' : ''}" onclick="rosterSwitchTab(${i})" title="แผนก ${esc(t.dept)}">${esc(t.label)}</button>`)).join('');
  }

  // [DEBUG วัดเวลาสลับ — ชั่วคราว เอาออกได้] โชว์มุมซ้ายล่าง: ปุ่มไฮไลต์กี่ ms / รวมกี่ ms / แคชโดนไหม
  function rosterPerfShow(label, t0, tHi, cached) {
    try {
      const total = Math.round(performance.now() - t0), btn = Math.round(tHi - t0);
      let d = $('rosterPerfDbg');
      if (!d) { d = document.createElement('div'); d.id = 'rosterPerfDbg'; d.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99999;background:#111;color:#0f0;font:12px monospace;padding:6px 10px;border-radius:6px;opacity:.92;pointer-events:none;max-width:92vw'; document.body.appendChild(d); }
      d.textContent = `${label} · ปุ่ม ${btn}ms · รวม ${total}ms · แคช ${cached ? '✓HIT' : '✗MISS'}`;
      d.style.color = total < 150 ? '#5f5' : (total < 500 ? '#fd0' : '#f66');
    } catch (e) {}
  }
  window.rosterSwitchTab = async function(i) {
    const tabs = S.tabs || DEFAULT_TABS;
    if (!tabs[i] || i === S.tabIdx) return;
    if (S.draft && S.draft._summary) {
      const ok = await Swal.fire({ icon: 'question', title: 'มีร่างที่ยังไม่ได้ยืนยัน', text: 'สลับแท็บแล้วร่างจะหาย ไปต่อไหม?', showCancelButton: true, confirmButtonText: 'ไปต่อ', cancelButtonText: 'อยู่ก่อน', confirmButtonColor: '#b8901f' });
      if (!ok.isConfirmed) return;
    }
    const _t0 = performance.now();
    S.tabIdx = i;
    S.dept = tabs[i].dept;
    S.draft = null;
    S.users = [];
    renderTabs();
    applyAdminUI();
    syncSegs();
    const _tHi = performance.now(), _cached = !!(S.cache && S.cache[rosterKey()]);
    await loadUsers();
    await window.rosterReload();
    rosterPerfShow(tabs[i].label || S.dept, _t0, _tHi, _cached);
  };

  window.rosterReload = async function() {
    const d = $('rosterDate'), sh = $('rosterShift');
    if (d && d.value) S.date = d.value;
    if (sh && sh.value) S.shift = sh.value;
    const rq = ++S.reqId;
    S.loading = true;
    try {
      if (!S.users.length) await loadUsers();
      // เคยโหลด แผนก/วัน/กะ นี้แล้ว → วาดจากของเดิมทันที แล้วค่อยดึงใหม่เงียบ ๆ (ถ้าเปลี่ยนค่อยวาดซ้ำ)
      S.cache = S.cache || {};
      const ck = rosterKey();
      const hit = S.cache[ck];
      const ctx = { dept: S.dept, shift: S.shift, date: S.date }, keys = ctxKeys(), from = CHG.log.length;
      if (hit && !S.draft) {
        try { applyAll(hit.raw); render(); } catch (e) {}
      }
      let raw = null;
      if (S._pre) { const pre = S._pre; S._pre = null; if (pre.key === ck) raw = await pre.p; }
      if (!raw && !hit && S._pf && S._pf[ck]) { await S._pf[ck]; raw = S.cache[ck] && S.cache[ck].raw; }   // กำลังดึงล่วงหน้าอยู่พอดี → รออันนั้น
      if (!raw) raw = await fetchAll();
      if (rq !== S.reqId || !$('rosterPage')) return;
      const sig = JSON.stringify(raw);
      putCache(ck, raw, keys, from, ctx);
      setTimeout(window.rosterPrefetch, 80);
      if (hit && hit.sig === sig && !S.draft) { if (typeof window.rsImpAfterLoad === 'function') await window.rsImpAfterLoad(); return; }
      await showRaw(ck, raw);
    } catch (e) {
      console.error('[roster] reload', e);
      const tw = $('rosterTableWrap');
      if (tw) tw.innerHTML = `<div class="rs-empty" style="color:var(--k-red-tx)">โหลดข้อมูลไม่สำเร็จ: ${esc(e.message || e)}</div>`;
    } finally { S.loading = false; }
  };
  window.rosterShiftDate = function(n) { $('rosterDate').value = addDays(S.date, n); window.rosterReload(); };
  window.rosterGoToday = function() { $('rosterDate').value = todayStr(); window.rosterReload(); };
  window.rosterSetShift = function(sh) { if (!SHIFTS.includes(sh)) return; const _t0 = performance.now(); $('rosterShift').value = sh; syncSegs(); const _tHi = performance.now(), _cached = !!(S.cache && S.cache[`duty_roster_${S.dept}_${S.date}_${sh}`]); window.rosterReload().then((() => rosterPerfShow('กะ ' + (window.shiftShort ? window.shiftShort(sh) : sh), _t0, _tHi, _cached))); };
  window.rosterSetView = function(v) { const av = viewsOn(); v = v === 'person' || v === 'matrix' ? v : 'web'; S.view = av.includes(v) ? v : av[0]; try { localStorage.setItem('roster_view', S.view); } catch (e) {} syncSegs(); render(); };
  function syncMeBtn() {
    const b = $('rosterMeBtn');
    if (!b) return;
    const mine = String((typeof currentUser !== 'undefined' && currentUser && currentUser.username) || '').trim().toLowerCase();
    b.style.display = mine ? '' : 'none';
    b.classList.toggle('on', !!mine && S.q.trim().toLowerCase() === mine);
  }
  window.rosterFilterMe = function() {
    const mine = String((typeof currentUser !== 'undefined' && currentUser && currentUser.username) || '').trim();
    if (!mine) return;
    const on = S.q.trim().toLowerCase() === mine.toLowerCase();
    S.q = on ? '' : mine;
    const q = $('rosterQ'); if (q) q.value = S.q;
    syncMeBtn();
    render();
  };
  window.rosterSetQuery = function(v) { S.q = String(v || ''); syncMeBtn(); render(); };
  window.rosterSetStatus = function(v) { S.fStatus = String(v || ''); render(); };
  window.rosterClearFilters = function() { S.q = ''; S.fStatus = ''; const q = $('rosterQ'); if (q) q.value = ''; syncMeBtn(); const st = $('rosterStatus'); if (st) st.value = ''; render(); };
  function syncSegs() {
    syncMeBtn();
    document.querySelectorAll('#rosterShiftSeg button').forEach((b => b.classList.toggle('on', b.dataset.sh === ($('rosterShift') ? $('rosterShift').value : S.shift))));
    const avail = viewsOn();
    if (!avail.includes(S.view)) S.view = avail[0];
    document.querySelectorAll('#rosterViewSeg button').forEach((b => { b.style.display = avail.includes(b.dataset.v) ? '' : 'none'; b.classList.toggle('on', b.dataset.v === S.view); }));
    const seg = $('rosterViewSeg'), segWrap = seg && seg.closest('.rs-f');
    if (segWrap) segWrap.style.display = avail.length > 1 ? '' : 'none';
    const sf = $('rosterStatusF'); if (sf) sf.style.display = S.view === 'person' ? '' : 'none';
  }

  function subscribe() {
    if (S.sub) return;
    if (!appDB || !appDB.channel) return;
    let t = null, dropped = false;
    S.sub = appDB.channel('duty-updates').on('broadcast', { event: 'force_reload' }, (msg => {
      const keys = msg && msg.payload && msg.payload.keys;
      if (Array.isArray(keys) && keys.length && !keys.includes('roster_tabs')) return noteChanges(keys.map(String));
      clearTimeout(t);
      t = setTimeout(reloadAll, 600);
    })).subscribe((status => {
      // เน็ตหลุดช่วงหนึ่ง = อาจพลาดข้อความ → ต่อได้แล้วโหลดใหม่ (สุ่มเวลา กันทุกจอโหลดพร้อมกัน)
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') dropped = true;
      else if (status === 'SUBSCRIBED' && dropped) { dropped = false; clearTimeout(t); t = setTimeout(reloadAll, Math.random() * 3e3); }
    }));
    if (typeof window.registerPageSubscription === 'function') window.registerPageSubscription(S.sub);
    S.sub._rsCleanup = true;
    // เวลาพักเปลี่ยน (ลง/ยกเลิก/ย้าย) → อัปเดตเฉพาะเวลาพักแบบเรียลไทม์
    let bt = null;
    S.subBreaks = appDB.channel('roster-breaks-' + Date.now().toString(36)).on('postgres_changes', { event: '*', schema: 'public', table: 'schedules' }, (payload => {
      const row = payload.new && payload.new.work_date ? payload.new : payload.old || {};
      if (row.work_date && row.work_date !== S.date) return;
      clearTimeout(bt);
      bt = setTimeout(window.rosterRefreshBreaks, 350);
    })).subscribe();
    if (typeof window.registerPageSubscription === 'function') window.registerPageSubscription(S.subBreaks);
    // ลา/หยุด (leave_requests) หรือสลับกะ (scheduled_tasks) เปลี่ยนจากหน้าอื่น → รายชื่อคนที่มาเปลี่ยน → โหลดใหม่
    let lt = null;
    const onPool = () => { clearTimeout(lt); lt = setTimeout((() => { if (!$('rosterPage') || S.loading) return; S.cache = {}; window.rosterReload(); }), 500); };
    S.subPool = appDB.channel('roster-pool-' + Date.now().toString(36))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'leave_requests' }, (payload => { const row = payload.new && payload.new.leave_date ? payload.new : payload.old || {}; if (!row.leave_date || row.leave_date === S.date) onPool(); }))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'scheduled_tasks' }, (payload => { const row = payload.new || payload.old || {}; if (!row.task_type || row.task_type === 'individual_shift_update') onPool(); }))
      .subscribe();
    if (typeof window.registerPageSubscription === 'function') window.registerPageSubscription(S.subPool);
    const iv = setInterval((() => {
      if (!$('rosterPage')) { clearInterval(iv); S.sub = null; return; }
      if (!document.hidden && !S.draft && !S.loading) window.rosterReload();
    }), 12e4);
    if (typeof window.registerPageInterval === 'function') window.registerPageInterval(iv);
  }
  function installTip() {
    if (window._rsTipOn || !document.addEventListener) return;
    window._rsTipOn = true;
    let tip = null;
    const show = (el) => {
      const txt = el.getAttribute('data-tip');
      if (!txt) return;
      if (!tip) { tip = document.createElement('div'); tip.className = 'rs-tip'; document.body.appendChild(tip); }
      tip.textContent = txt;
      tip.style.display = 'block';
      const r = el.getBoundingClientRect();
      tip.style.left = Math.max(8, Math.min(window.innerWidth - tip.offsetWidth - 8, r.left + r.width / 2 - tip.offsetWidth / 2)) + 'px';
      tip.style.top = (r.top - tip.offsetHeight - 8 < 4 ? r.bottom + 8 : r.top - tip.offsetHeight - 8) + 'px';
    };
    const hide = () => { if (tip) tip.style.display = 'none'; };
    document.addEventListener('mouseover', (ev => { const el = ev.target.closest && ev.target.closest('#rosterPage [data-tip]'); if (el) show(el); else hide(); }));
    document.addEventListener('mousedown', hide);
    document.addEventListener('scroll', hide, true);
  }

  window.rosterRefreshBreaks = async function() {
    if (!$('rosterPage')) return;
    try {
      const { data } = await appDB.from('schedules').select('staff_name, time_slot').eq('work_date', S.date).eq('shift_name', S.shift);
      const b = {};
      (data || []).forEach((x => { if (!x.staff_name) return; (b[x.staff_name] = b[x.staff_name] || []).push(x.time_slot); }));
      S.breaks = b;
      render();
    } catch (e) { console.warn('[roster] refresh breaks', e); }
  };
  // showPage() จะ removeChannel ให้ตอนออกจากหน้า → เคลียร์ตัวแปรไว้ให้ subscribe ใหม่ได้
  const _origCleanup = window.cleanupPageSubscriptions;
  if (_origCleanup && !_origCleanup._rsWrapped) {
    const w = function() { S.sub = null; S.subBreaks = null; return _origCleanup.apply(this, arguments); };
    w._rsWrapped = true;
    window.cleanupPageSubscriptions = w;
  }

  // ---------------------------------------------------------------- render
  function current() { return S.draft || S.saved; }

  function initials(name) {
    const n = String(name || '').trim();
    return (n.slice(0, 2) || '?').toUpperCase();
  }
  function lastTeamOf(uid) {
    const m = S.rotation && S.rotation.lastSeen[String(uid)];
    if (!m) return null;
    let best = null;
    Object.entries(m).forEach((([t, ago]) => { if (!best || ago < best.ago) best = { team: t, ago: ago }; }));
    return best;
  }
  // ago นับเป็นรอบที่มาทำงาน (วันหยุด/ลาไม่นับ)
  const agoText = ago => workdayMode() ? (ago === 1 ? 'วันทำงานล่าสุด' : `${ago} วันทำงานก่อน`) : (ago === 1 ? 'เมื่อวาน' : `${ago} วันก่อน`);

  function render() {
    // ออกจากหน้านี้ไประหว่างรอโหลด (showPage เปลี่ยน DOM แล้ว) → ไม่มีที่ให้วาด
    if (!$('rosterPage') || !$('rosterStats') || !$('rosterTableWrap')) return;
    const roster = current();
    const admin = window.rosterIsAdmin();
    const T = teams();
    const teamOf = {}, held = {};
    T.forEach((t => ((roster && roster[t]) || []).forEach((u => { if (!isPh(u)) { if (!u.group_cover || !teamOf[String(u.id)]) teamOf[String(u.id)] = t; held[String(u.id)] = (held[String(u.id)] || 0) + 1; } }))));
    S._held = held;
    S._clash = coupleClashSet(roster);   // จุดที่คู่กันอยู่เว็บ/ห้องเดียวกัน → ขึ้นป้ายแดง
    const spare = S.active.filter((u => !teamOf[String(u.id)]));
    const placed = Object.keys(teamOf).length;
    const needTotal = T.reduce(((a, t) => a + S.quota[t].target), 0);
    const minTotal = minTotalNow();
    const q = S.q.trim().toLowerCase();
    const match = u => !q || String(u.username || '').toLowerCase().includes(q);
    const away = S.users.filter((u => { if (!S.leaves.has(String(u.id))) return false; const sh = S.shiftToday[String(u.id)] || u.allowed_shift; return sh === S.shift || sh === 'all'; }));

    // ---- บรรทัดนับ
    const LS = S.leaveStat || {};
    let st = `พนักงาน: <b>${S.active.length}</b> / ${S.active.length + away.length}`;
    if (roster) st += ` · ลงเว็บแล้ว <b>${placed}</b>`;
    let r = '';
    if (roster && spare.length) r += `<span class="bd bd-no">ยังไม่ได้ลง: ${spare.length}</span>`;
    [ [ 'off', 'หยุด', 'st-X' ], [ 'leave', 'ลา', 'st-KL' ], [ 'swapday', 'สลับวันหยุด', 'st-TX' ], [ 'shift', 'เปลี่ยนกะ', 'st-XX' ], [ 'absent', 'ขาด', 'st-KP' ], [ 'other', 'อื่นๆ', 'bd-off' ] ].forEach((([k, lb, c]) => { if (LS[k]) r += `<span class="bd ${c}">${lb}: ${LS[k]}</span>`; }));
    $('rosterStats').innerHTML = st + `<span class="r">${r}</span>`;

    // ---- แจ้งเตือนคนขาด/เกิน → ล็อกปุ่มสุ่ม
    const multi = useMulti();
    const fit = (multi || S.active.length >= minTotal) && S.active.length <= needTotal;
    S.fit = fit;
    const al = $('rosterAlert');
    const genBtn = document.querySelector('#rosterAdminBar .rs-btn.primary');
    // ไม่มีแถบ "คนเกิน/คนขาด" แล้ว — กดจัดหน้าที่หลักได้เสมอ เพราะระบบคำนวณจำนวนจากคนที่มาจริงทุกครั้ง
    // (เดิมแถบนี้ปิดปุ่มจัดหน้าที่ ทั้งที่ปุ่มนั้นคือสิ่งที่จะแก้ปัญหาให้)
    if (roster && spare.length && admin) {
      al.className = 'rs-alert warn';
      al.innerHTML = `<span class="material-icons">warning_amber</span><div><b>${spare.length} คนยังไม่ได้ลงเว็บ</b> — กดชื่อเพื่อเลือกเว็บ (บันทึกให้อัตโนมัติ) หรือกด "จัดหน้าที่หลัก" ใหม่<br>${spare.map((u => `<span class="bd bd-no click" style="margin:4px 4px 0 0" onclick="rosterMove('${esc(String(u.id))}','')">${esc(u.username)}</span>`)).join('')}</div>`;
      al.classList.remove('hidden');
      if (genBtn) { genBtn.disabled = false; genBtn.title = ''; }
    } else {
      al.classList.add('hidden');
      if (genBtn) { genBtn.disabled = false; genBtn.title = ''; }
    }

    // ---- การ์ดของฉัน
    const mb = $('rosterMeBox');
    const m = me();
    if (m) {
      const myTeam = teamOf[String(m.id)] || null;
      const mates = myTeam ? (roster[myTeam] || []).filter((u => !isPh(u) && !isMe(u))).map((u => u.username)) : [];
      const onShift = S.active.some(isMe);
      const myCode = (S.leaveByUser || {})[String(m.id)];
      let right = '';
      if (myTeam && useMulti()) right = `<div><div class="big">${teamsOfUser(roster, m.id).map((tt => `<span class="bd bd-web" style="font-size:12.5px;padding:3px 10px">${esc(tt)}</span>`)).join(' ')}</div><div style="font-size:11.5px;color:var(--k-mute);margin-top:4px">ดู ${teamsOfUser(roster, m.id).length} เว็บ</div></div>`;
      else if (myTeam) right = `<div><div class="big"><span class="bd bd-web" style="font-size:12.5px;padding:3px 10px">${esc(myTeam)}</span></div><div style="font-size:11.5px;color:var(--k-mute);margin-top:4px">${mates.length ? 'ร่วมกับ ' + esc(mates.join(', ')) : 'คนเดียว'}</div></div>`;
      else if (S.leaves.has(String(m.id))) right = `<span class="bd ${stCls(myCode)}" style="font-size:12px">${esc(STATUS_LB[myCode] || 'ไม่มาวันนี้')}</span>`;
      else if (onShift) right = `<span class="bd bd-no" style="font-size:12px">${roster ? 'ยังไม่ได้ลงเว็บ' : 'ยังไม่ได้จัดเวร'}</span>`;
      else {
        const myDept = window.normDept(m.department);
        const mySh = S.shiftToday[String(m.id)] || m.allowed_shift || '';
        if (myDept !== S.dept) right = `<span class="bd bd-off" style="font-size:12px">ไม่ได้อยู่แผนกนี้</span><div style="font-size:11.5px;color:var(--k-mute);margin-top:4px">แผนกของคุณ: ${esc(myDept)}</div>`;
        else right = `<span class="bd bd-off" style="font-size:12px">ไม่ได้อยู่กะนี้</span><div style="font-size:11.5px;color:var(--k-mute);margin-top:4px">กะของคุณ: ${esc(mySh || '-')}</div>`;
      }
      mb.classList.remove('hidden');
      const mineImp = typeof window.rsImpMyHtml === 'function' ? window.rsImpMyHtml(m.username) : '';
      const mineSup = typeof window.rsSupMyHtml === 'function' ? window.rsSupMyHtml(m.id, myTeam) : '';
      mb.innerHTML = `<span class="rs-av me">${esc(initials(m.username))}</span><div class="rs-mebody"><div class="nm">${esc(m.username)}</div><div class="sub">งานของฉัน · ${esc(fmtDate(S.date))} · ${esc(S.shift)}</div><div class="rs-meextra">${mineImp}${mineSup}</div></div><div class="my"><div>${right}</div></div>`;
    } else mb.classList.add('hidden');
    if (typeof window.rsImpRender === 'function') window.rsImpRender();
    if (typeof window.rsSupRender === 'function') window.rsSupRender();
    if (typeof window.rsRefRender === 'function') window.rsRefRender();

    // ---- draft bar
    const gl = $('rosterGenLabel');
    if (gl) gl.textContent = window.deptIsTrainer(S.dept) ? 'จัดหน้าที่' : 'จัดหน้าที่หลัก';

    // ---- ตาราง
    const wrap = $('rosterTableWrap');
    const awayBox = $('rosterAway');
    if (!roster && !admin) {
      wrap.innerHTML = `<div class="rs-empty"><span class="material-icons" style="font-size:34px;display:block;margin-bottom:6px;color:var(--k-mute2)">event_busy</span>ยังไม่ได้จัดหน้าที่ของ ${esc(fmtDate(S.date))} · ${esc(S.shift)}</div>`;
      awayBox.innerHTML = '';
      return;
    }
    if (S.view === 'matrix' && typeof window.rsMxRender === 'function' && typeof window.rsMxEnabled === 'function' && window.rsMxEnabled()) { window.rsMxRender(wrap); renderAway(away, admin, match); return; }
    if (S.view === 'person') renderPerson({ roster, admin, T, teamOf, away, match });
    else renderWeb({ roster, admin, T, spare, away, match });
  }

  function breaksOf(username) {
    const arr = ((S.breaks || {})[username] || []).slice();
    arr.sort();
    return arr;
  }
  function slotShort(sl) { const m = String(sl || '').match(/^(\d{1,2}:\d{2})/); return m ? m[1] : String(sl || ''); }
  function breakChips(username, cls) {
    const b = breaksOf(username);
    if (!b.length) return '';
    return `<span class="bk${cls ? ' ' + cls : ''}" title="เวลาพัก: ${esc(b.join(', '))}"><span class="material-icons">restaurant</span>${b.map((x => esc(slotShort(x)))).join(' · ')}</span>`;
  }
  function teamOfUser(roster, uid) {
    for (const t of teams()) if (((roster && roster[t]) || []).some((x => !isPh(x) && String(x.id) === String(uid)))) return t;
    return null;
  }
  function userEntry(roster, uid) {
    for (const t of teams()) { const e = ((roster && roster[t]) || []).find((x => !isPh(x) && String(x.id) === String(uid))); if (e) return e; }
    return null;
  }
  function nameBadge(u, team, admin, opts) {
    opts = opts || {};
    const ago = team ? daysAgo(u.id, team) : Infinity;
    const rep = team && ago !== Infinity && ago <= gapFor(team);
    const clash = !!(team && u.id && S._clash && S._clash.has(team + '|' + String(u.id)));
    const cls = 'bd ' + (isMe(u) ? 'bd-me' : 'bd-ok') + (rep ? ' recent' : '') + (clash ? ' clash' : '') + (admin && !opts.noClick ? ' click' : '') + (opts.dim ? ' dimmed' : '');
    const sib = clash && team ? coupleSibHit(team, u.id) : null;
    const mates = clash ? [ ...partnersOf(u.id) ].map((id => window.rsCoupleNameOf(id) || (S.sibAt[id] || {}).name)).filter(Boolean).join(', ') : '';
    const tip = clash
      ? (sib ? `คู่ของเขา (${sib.name || mates}) อยู่ ${sib.web} ในแท็บ ${sib.dept} — ย้ายคนใดคนหนึ่ง`
             : `อยู่กับคู่ของตัวเอง${mates ? ' (' + mates + ')' : ''} — คนไม่พอให้แยก ย้ายเองได้`)
      : (rep ? `เพิ่งทำ ${team} ${agoText(ago)} (เว้นซ้ำ ${gapFor(team)} ${workdayMode() ? "วันทำงาน" : "วัน"}) · ` : '') + prevText(u.id);
    const click = admin && !opts.noClick ? ` onclick="rosterMove('${esc(String(u.id))}','${team || ''}')"` : '';
    const style = opts.dim ? ' style="opacity:.35"' : '';
    const held = !u.group_cover && opts.held && opts.held > 1 ? `<em class="xn">×${opts.held}</em>` : '';
    const bk = opts.noBreak ? '' : breakChips(u.username, 'in');
    const sup = (typeof window.rsSupTagsOf === 'function' && !opts.noSup ? window.rsSupTagsOf(u.id) : '') + (typeof window.rsRefTagOf === 'function' && !opts.noSup ? window.rsRefTagOf(u.id) : '');
    const warn = clash ? '<em class="xw" title="อยู่กับคู่ของตัวเอง">คู่</em>' : '';
    const lk = team && u.id && lockedWebOf(u.id) === team ? `<em class="xl" title="${esc(lockNote(u.id))}">🔒</em>` : '';
    const drag = admin && !opts.noClick && u.id ? ` draggable="true" data-uid="${esc(String(u.id))}" data-from="${esc(team || '')}"` : '';
    return `<span class="${cls}" data-tip="${esc(tip)}"${click}${style}${drag}>${esc(u.username)}${isMe(u) ? ' (คุณ)' : ''}${lk}${warn}${held}${bk}${sup}${opts.noPrev ? '' : prevChip(u.id)}</span>`;
  }

  function nameCard(u, team, admin, roster) {
    const ago = team ? daysAgo(u.id, team) : Infinity;
    const rep = team && ago !== Infinity && ago <= gapFor(team);
    const clash = !!(team && u.id && S._clash && S._clash.has(team + '|' + String(u.id)));
    const cls = 'rs-pc' + (isMe(u) ? ' me' : '') + (rep ? ' recent' : '') + (clash ? ' clash' : '') + (admin ? ' click' : '');
    const sib = clash && team ? coupleSibHit(team, u.id) : null;
    const mates = clash ? [ ...partnersOf(u.id) ].map((id => window.rsCoupleNameOf(id) || (S.sibAt[id] || {}).name)).filter(Boolean).join(', ') : '';
    const tip = clash
      ? (sib ? `คู่ของเขา (${sib.name || mates}) อยู่ ${sib.web} ในแท็บ ${sib.dept} — ย้ายคนใดคนหนึ่ง`
             : `อยู่กับคู่ของตัวเอง${mates ? ' (' + mates + ')' : ''} — คนไม่พอให้แยก ย้ายเองได้`)
      : (rep ? `เพิ่งทำ ${team} ${agoText(ago)} (เว้นซ้ำ ${gapFor(team)} ${workdayMode() ? "วันทำงาน" : "วัน"}) · ` : '') + prevText(u.id);
    const click = admin ? ` onclick="rosterMove('${esc(String(u.id))}','${team || ''}')"` : '';
    const drag = admin && u.id ? ` draggable="true" data-uid="${esc(String(u.id))}" data-from="${esc(team || '')}"` : '';
    const heldN = useMulti() ? (S._held || {})[String(u.id)] : 0;
    const held = !u.group_cover && heldN > 1 ? `<em class="xn">×${heldN}</em>` : '';
    const warn = clash ? '<em class="xw" title="อยู่กับคู่ของตัวเอง">คู่</em>' : '';
    const lk = team && u.id && lockedWebOf(u.id) === team ? `<em class="xl" title="${esc(lockNote(u.id))}">🔒</em>` : '';
    const none = '<span class="no">—</span>';
    const bk = breakChips(u.username, 'in') || none;
    let rows = `<span class="r"><i>พัก</i>${bk}</span>`;
    if (showSecondary()) {
      const secs = supsOfUser(roster, u.id).filter((w => w !== team));
      rows += `<span class="r"><i>รองวันนี้</i>${secs.length ? `<span class="ws">${secs.map((w => `<u>${esc(w)}</u>`)).join('')}</span>` : none}</span>`;
    }
    const supList = typeof window.rsSupForUser === 'function' ? window.rsSupForUser(u.id) : [];
    if (supList.length && typeof window.rsSupCellOf === 'function') rows += `<span class="r"><i>ไปช่วย</i><span class="ws">${window.rsSupCellOf(u.id)}</span></span>`;
    const pv = S.rotation && S.rotation.prev && S.rotation.prev[String(u.id)];
    const pvHtml = pv && pv.i === 1 && (pv.main.length || pv.sub.length)
      ? `<span>${[ pv.main.map((w => `<b class="m">${esc(w)}</b>`)).join(', '), pv.sub.map((w => `<b class="s">${esc(w)}</b>`)).join(', ') ].filter(Boolean).join(' · ')}</span>` : none;
    rows += `<span class="r"><i>เมื่อวาน</i>${pvHtml}</span>`;
    return `<span class="${cls}" data-tip="${esc(tip)}"${click}${drag}><b class="n">${esc(u.username)}${isMe(u) ? ' <small>(คุณ)</small>' : ''}${lk}${warn}${held}</b>${rows}</span>`;
  }

  // ───── ลากชื่อพนักงานไปวางที่เว็บ / ที่จุดเปลี่ยนสถานะ ─────
  // ผูกครั้งเดียวที่ตัวตาราง แล้วอ่าน data-uid / data-drop เอา จะได้ไม่ต้องผูกใหม่ทุกครั้งที่วาดตาราง
  function bindDrag() {
    const wrap = $('rosterTableWrap');
    if (!wrap || wrap._dragBound) return;
    wrap._dragBound = true;
    let dragUid = null, dragFrom = '';
    const clearHot = () => wrap.querySelectorAll('.drophot').forEach((e => e.classList.remove('drophot')));
    wrap.addEventListener('dragstart', (e => {
      const el = e.target.closest && e.target.closest('[data-uid]');
      if (!el) return;
      dragUid = el.dataset.uid; dragFrom = el.dataset.from || '';
      el.classList.add('dragging');
      document.body.classList.add('rs-dragging');
      try { e.dataTransfer.setData('text/plain', dragUid); e.dataTransfer.effectAllowed = 'move'; } catch (err) {}
    }));
    wrap.addEventListener('dragend', (() => {
      wrap.querySelectorAll('.dragging').forEach((e => e.classList.remove('dragging')));
      document.body.classList.remove('rs-dragging');
      clearHot();
      dragUid = null;
    }));
    wrap.addEventListener('dragover', (e => {
      if (!dragUid) return;
      const row = e.target.closest && e.target.closest('[data-drop]');
      if (!row) return;
      e.preventDefault();
      if (!row.classList.contains('drophot')) { clearHot(); row.classList.add('drophot'); }
    }));
    wrap.addEventListener('drop', (e => {
      const row = e.target.closest && e.target.closest('[data-drop]');
      if (!row || !dragUid) return;
      e.preventDefault();
      const to = row.dataset.drop, uid = dragUid, from = dragFrom;
      clearHot();
      dragUid = null;
      document.body.classList.remove('rs-dragging');
      if (to === '__away__') window.rosterPickStatus(uid);
      else if (to !== from) window.rosterMove(uid, from, { dropTo: to });
    }));
  }

  function renderWeb({ roster, admin, T, spare, away, match }) {
    const wrap = $('rosterTableWrap');
    const q = S.q.trim();
    const RM = roomMapNow(roster), RC = useRooms();
    let html = `<table class="rs-table rs-webv"><colgroup><col style="width:12%">${RC ? '<col style="width:10%">' : ''}<col><col style="width:9%"></colgroup><thead><tr><th>เว็บ</th>${RC ? '<th>ห้อง Discord</th>' : ''}<th>พนักงาน</th><th>จำนวน</th></tr></thead><tbody>`;
    let rowsOut = 0;
    T.forEach((t => {
      const qo = S.quota[t];
      const list = (roster && roster[t]) || [];
      const real = list.filter((u => !isPh(u)));
      const phCount = list.length - real.length;
      // วันที่จัดแล้ว: ช่อง "ขาด" = ช่องว่างที่อยู่ในตารางจริงเท่านั้น
      // ไม่เอาค่ากลางของกะมาเทียบ เพราะค่ากลางใช้ร่วมกันทุกวัน
      const missing = roster ? phCount : qo.target;
      const mine = real.some(isMe);
      const shown = q ? real.filter(match) : real;
      let cells = shown.map((u => nameCard(u, t, admin, roster))).join('');
      const canFill = admin && roster && !q;
      for (let i = 0; i < (q ? 0 : missing); i++) cells += `<span class="bd bd-no miss${canFill ? ' click' : ''}"${canFill ? ` onclick="rosterAddTo('${t}')" title="กดเพื่อเพิ่มคนเข้า ${esc(t)}"` : ''}>ขาด</span>`;
      if (canFill && spare.length && missing > 0) cells += `<span class="add" onclick="rosterAddTo('${t}')">+ เพิ่ม</span>`;
      if (!cells) cells = `<span class="dim">—</span>`;
      // คนจากเว็บอื่นที่มีหน้าที่รองเป็นเว็บนี้
      // คนที่มีเว็บนี้เป็นเว็บรอง (รวมคนที่ยังไม่มีเว็บหลัก — ติ๊ก S ไว้ในมุมมองตาราง)
      const helpers = [];
      const hseen = new Set();
      const addHelper = u => { if (!u || isPh(u) || hseen.has(String(u.id))) return; if ((roster && (roster[t] || []).some((x => !isPh(x) && String(x.id) === String(u.id))))) return; if (!supsOfUser(roster, u.id).includes(t)) return; hseen.add(String(u.id)); helpers.push(u); };
      T.forEach((t2 => { if (t2 === t) return; ((roster && roster[t2]) || []).forEach(addHelper); }));
      (S.active || []).forEach(addHelper);
      let secLine = '';
      const helpersShown = q ? helpers.filter(match) : helpers;
      const supHtml = typeof window.rsSupRowHtml === 'function' ? window.rsSupRowHtml(t, q ? (x => match({ username: x.name })) : null) : '';
      if (q && !shown.length && !helpersShown.length && !supHtml) return;
      rowsOut++;
      if (showSecondary() && roster && (helpersShown.length || (admin && !q))) {
        secLine = `<div class="sec"><span class="lb">รอง:</span>${helpersShown.map((u => `<span class="bd bd-sec${admin ? ' click' : ''}" title="เว็บหลัก ${esc(teamOfUser(roster, u.id) || '-')}"${admin ? ` onclick="rosterSetSecondary('${esc(String(u.id))}')"` : ''}>${esc(u.username)}${breakChips(u.username, 'in')}</span>`)).join('') || '<span class="dim" style="font-size:11px">ยังไม่มีคนช่วย</span>'}</div>`;
      }
      // วันที่จัดแล้ว ตัวหารคือจำนวนช่องของวันนั้นเอง (คน + ช่องว่าง) · ยังไม่จัด ค่อยใช้ค่ากลางเป็นแผน
      const denom = roster ? (real.length + phCount) || 1 : qo.target;
      const pct = denom ? Math.min(100, Math.round(real.length / denom * 100)) : 0;
      const warn = roster ? phCount > 0 : real.length < qo.min;
      const roomCell = RC ? `<td>${RM[t] ? `<span class="room"><span class="material-icons">headset_mic</span>${esc(RM[t])}</span>` : '<span class="dim">—</span>'}</td>` : '';
      const lkN = lockedIn(t).length;
      const webCell = admin
        ? `<td class="web click" onclick="rosterWebLock('${esc(t)}')" title="กดเพื่อล็อกคนไว้เว็บนี้">${esc(t)}${lkN ? ` <span class="lkn">🔒${lkN}</span>` : ''}<small>${real.length} คน${showSecondary() && helpers.length ? ` · รอง ${helpers.length}` : ''}</small></td>`
        : `<td class="web">${esc(t)}${lkN ? ` <span class="lkn">🔒${lkN}</span>` : ''}<small>${real.length} คน${showSecondary() && helpers.length ? ` · รอง ${helpers.length}` : ''}</small></td>`;
      html += `<tr class="${mine ? 'me' : ''}" data-drop="${esc(t)}">${webCell}${roomCell}<td><div class="names">${cells}</div>${secLine}${supHtml}</td><td class="cnt">${real.length}/${denom}<i><b class="${warn ? 'w' : ''}" style="width:${pct}%"></b></i></td></tr>`;
    }));
    if (q && !rowsOut) html += `<tr><td colspan="${RC ? 4 : 3}" style="text-align:center;padding:22px 10px;color:var(--k-mute);font-weight:700">ไม่พบ "${esc(q)}" ในตารางของวัน/กะนี้</td></tr>`;
    html += '</tbody></table>';
    // แถบรับสำหรับเปลี่ยนสถานะ — ลากชื่อมาวางแล้วเลือกว่าหยุด/ลา/ขาด
    if (admin) html += `<div class="rs-dropaway" data-drop="__away__"><span class="material-icons">event_busy</span>ลากชื่อมาวางที่นี่เพื่อเปลี่ยนสถานะ (หยุด · ลา · ขาดงาน)</div>`;
    wrap.innerHTML = html;
    bindDrag();
    renderAway(away, admin, match);
  }

  function renderPerson({ roster, admin, T, teamOf, away, match }) {
    const SPC = (() => { const t = currentTab(); return !!(t && t.special !== false); })();
    const SUPC = (() => { const t = currentTab(); return !!(t && t.support); })();
    const SECC = showSecondary();
    const wrap = $('rosterTableWrap');
    const rows = [];
    const assignedBy = {};
    T.forEach((t => ((roster && roster[t]) || []).forEach((u => { if (!isPh(u)) assignedBy[String(u.id)] = u.assigned_by || ''; }))));
    const people = S.active.slice().concat(away);
    people.sort(((a, b) => String(a.username).localeCompare(String(b.username), 'th')));
    people.forEach((u => {
      const uid = String(u.id);
      const isAway = S.leaves.has(uid);
      const team = teamOf[uid] || null;
      const status = isAway ? 'away' : team ? 'on' : 'none';
      if (S.fStatus && S.fStatus !== status) return;
      if (!match(u)) return;
      const code = (S.leaveByUser || {})[uid];
      const shNow = S.shiftToday[uid] || u.allowed_shift || '';
      const swapped = S.shiftToday[uid] && S.shiftToday[uid] !== u.allowed_shift;
      const last = lastTeamOf(uid);
      let stBadge = isAway ? `<span class="bd ${stCls(code)}">${esc(STATUS_LB[code] || code || 'ไม่มา')}</span>` : team ? `<span class="bd bd-ok">ลงเว็บแล้ว</span>` : `<span class="bd bd-no">ยังไม่ได้ลง</span>`;
      let job = '<span class="dim">—</span>';
      if (team && useMulti()) {
        job = teamsOfUser(roster, uid).map((tt => `<span class="bd bd-web${admin ? ' click' : ''}"${admin ? ` onclick="rosterMove('${esc(uid)}','${tt}')"` : ''}>${esc(tt)}</span>`)).join(' ') + (admin ? ` <span class="add" onclick="rosterMove('${esc(uid)}','')">+</span>` : '');
      } else if (team) {
        const mates = (roster[team] || []).filter((x => !isPh(x) && String(x.id) !== uid)).map((x => x.username));
        const ago = daysAgo(uid, team);
        const rep = ago !== Infinity && ago <= gapFor(team);
        job = `<span class="bd bd-web${rep ? ' recent' : ''}${admin ? ' click' : ''}" data-tip="${esc((rep ? `เพิ่งทำ ${team} ${agoText(ago)} (เว้นซ้ำ ${gapFor(team)} ${workdayMode() ? "วันทำงาน" : "วัน"}) · ` : '') + prevText(uid))}"${admin ? ` onclick="rosterMove('${esc(uid)}','${team}')"` : ''}>${esc(team)}</span>`;
      } else if (!isAway && admin && roster) {
        job = `<span class="add" onclick="rosterMove('${esc(uid)}','')">+ เลือกเว็บ</span>`;
      }
      const roomCell = useRooms() ? `<td>${(() => { const rm = team ? roomMapNow(roster)[team] : ''; return rm ? `<span class="room"><span class="material-icons">headset_mic</span>${esc(rm)}</span>` : '<span class="dim">—</span>'; })()}</td>` : '';
      if (team && useGroupCover()) {
        const cov = T.filter((tt => tt !== team && (roster[tt] || []).some((x => !isPh(x) && x.group_cover && String(x.id) === uid))));
        cov.forEach((tt => { job += ` <span class="bd bd-web${admin ? ' click' : ''}"${admin ? ` onclick="rosterMove('${esc(uid)}','${tt}')"` : ''}>${esc(tt)}</span>`; }));
      }
      const sub = isAway ? `${esc(STATUS_LB[code] || code || '')}${code ? ' (' + esc(code) + ')' : ''} · วันนี้` : (assignedBy[uid] ? `ลงโดย ${esc(assignedBy[uid])}` : '—');
      const nameClick = admin ? (isAway ? ` onclick="rosterReturn('${esc(uid)}')" style="cursor:pointer" title="เปลี่ยนสถานะเป็น มาทำงาน"` : ` onclick="rosterMove('${esc(uid)}','${team || ''}')" style="cursor:pointer"`) : '';
      rows.push(`<tr class="${isMe(u) ? 'me' : ''}${isAway ? ' away' : ''}">
        <td><div class="p"${nameClick}><span class="rs-av${isMe(u) ? ' me' : ''}">${esc(initials(u.username))}</span><div><b>${esc(u.username)}${isMe(u) ? ' (คุณ)' : ''}</b><small>${sub}</small></div></div></td>
        <td><span class="bd bd-sh">${esc(shNow.replace('กะ', '') || '-')}</span>${swapped ? ' <span class="dim" style="font-size:11px">สลับมา</span>' : ''}</td>
        <td>${stBadge}</td>
        <td>${job}</td>
        ${SPC ? `<td>${(typeof window.rsImpTagsOf === 'function' && window.rsImpTagsOf(u.username)) || '<span class="dim">—</span>'}</td>` : ''}
        ${SUPC ? `<td>${typeof window.rsSupCellOf === 'function' ? window.rsSupCellOf(u.id) : '—'}</td>` : ''}
        ${roomCell}
        ${SECC ? `<td>${(() => { const ws = supsOfUser(roster, uid); const canEd = admin && useSecondary(); if (!ws.length) return canEd ? `<span class="add" onclick="rosterSetSecondary('${esc(uid)}')">+ เลือก</span>` : '<span class="dim">—</span>'; return ws.map((w => `<span class="bd bd-sec${canEd ? ' click' : ''}"${canEd ? ` onclick="rosterSetSecondary('${esc(uid)}')"` : ''}>${esc(w)}</span>`)).join(' '); })()}</td>` : ''}
        <td>${isAway ? '<span class="dim">—</span>' : (breakChips(u.username) || '<span class="dim">ยังไม่ลง</span>')}</td>
        <td class="lastc">${last ? `<span class="lw">${esc(last.team)}</span><span class="lt${last.ago <= gapFor(last.team) ? ' hot' : ''}">${esc(agoText(last.ago))}</span>` : '<span class="dim">—</span>'}</td>
      </tr>`);
    }));
    const RC = useRooms(), rcCol = RC ? '<col style="width:9%">' : '';
    const spCol = SPC ? '<col style="width:14%">' : '';
    const suCol = SUPC ? '<col style="width:13%">' : '';
    const nameW = (SECC ? 20 : 22) - (SPC ? 3 : 0) - (RC ? 2 : 0) - (SUPC ? 3 : 0);
    const mainW = (SECC ? 28 : 32) - (RC ? 7 : 0) - (SPC ? 11 : 0) - (SUPC ? 10 : 0);
    const cg = SECC ? `<col style="width:${nameW}%"><col style="width:7%"><col style="width:11%"><col style="width:${mainW}%">${spCol}${suCol}${rcCol}<col style="width:11%"><col style="width:12%"><col style="width:11%">` : `<col style="width:${nameW}%"><col style="width:8%"><col style="width:12%"><col style="width:${mainW}%">${spCol}${suCol}${rcCol}<col style="width:13%"><col style="width:13%">`;
    const nCol = 6 + (SECC ? 1 : 0) + (RC ? 1 : 0) + (SPC ? 1 : 0) + (SUPC ? 1 : 0);
    wrap.innerHTML = `<table class="rs-table rs-person"><colgroup>${cg}</colgroup><thead><tr><th>พนักงาน</th><th>กะ</th><th>สถานะ</th><th>หน้าที่หลัก</th>${SPC ? '<th>หน้าที่พิเศษ</th>' : ''}${SUPC ? '<th>ซัพพอร์ต</th>' : ''}${RC ? '<th>ห้อง Discord</th>' : ''}${SECC ? '<th>หน้าที่รอง</th>' : ''}<th>เวลาพัก</th><th>ล่าสุด</th></tr></thead><tbody>${rows.join('') || `<tr><td colspan="${nCol}" class="rs-empty">ไม่พบรายการ</td></tr>`}</tbody></table>`;
    $('rosterAway').innerHTML = '';
  }

  function renderAway(away, admin, match) {
    const box = $('rosterAway');
    if (!away.length) { box.innerHTML = ''; return; }
    const cells = away.map((u => {
      const code = (S.leaveByUser || {})[String(u.id)] || '';
      const click = admin ? ` onclick="rosterReturn('${esc(String(u.id))}')" title="กดเพื่อเปลี่ยนสถานะเป็น มาทำงาน"` : '';
      if (S.q.trim() && !match(u)) return '';
      const dim = '';
      return `<span class="bd st-away ${stCls(code)}${admin ? ' click' : ''}"${click}${dim}><s>${esc(u.username)}</s><em>${esc(STATUS_LB[code] || code || 'ไม่มา')}</em></span>`;
    })).join('');
    if (!cells) { box.innerHTML = ''; return; }
    box.innerHTML = `<div class="rs-away">${cells}</div>`;
  }

  // ---------------------------------------------------------------- กล่องตั้งค่ารวม (เมนูซ้าย / เนื้อหาขวา)
  window.rosterOpenSettings = async function() {
    if (!window.rosterIsAdmin()) return;
    const SH = SHIFTS;
    const SH_SHORT = {}; (window.getShifts ? window.getShifts() : []).forEach((sd => { SH_SHORT[sd.id] = sd.short; }));
    const webs = allTeams();
    const depts = systemDepts();
    const normDept = u => window.normDept(u && u.department);
    const D = {
      tabs: (S.tabs || DEFAULT_TABS).map((t => ({ label: t.label, dept: t.dept, hide: t.hide.slice(), secondary: !!t.secondary, secMulti: !!t.secMulti, multi: !!t.multi, groupCover: !!t.groupCover, rooms: !!t.rooms, roomNames: (t.roomNames || []).slice(), support: !!t.support, supportRules: normSupportRules(t.supportRules), matrix: !!t.matrix, viewWeb: t.viewWeb !== false, viewPerson: t.viewPerson !== false, special: t.special !== false, specialAuto: t.specialAuto !== false, specialRules: normSpecialRules(t.specialRules) }))),
      couplesOn: !!S.couplesOn,    // ห้ามคู่แฟนอยู่เว็บเดียวกัน — ค่ากลาง ใช้ทุกแท็บ
      myToday: true,               // แสดงหน้าที่พิเศษใน "วันนี้ของฉัน" (settings.roster_special_mytoday)
      cfg: S.dept,                 // แท็บ (แผนก) ที่กำลังตั้งค่าในกล่อง
      shift: SH.includes(S.shift) ? S.shift : SH[0],
      quota: {},                   // dept -> shift -> web -> {min,target}
      access: {},
      access0: {},                 // สำเนาเดิม ไว้เทียบว่าแถวไหนแก้แล้ว
      gapCfg: {},
      accShift: '',                // ตัวกรองกะในหน้าสิทธิ์ ('' = ทุกกะ)
      accQ: ''
    };
    // --- โหลด: access + gap ทั้งก้อน, quota ของทุกแท็บ
    const allDeptKeys = [];
    D.tabs.forEach((t => SH.forEach((sh => allDeptKeys.push(`roster_quota_${t.dept}_${sh}`)))));
    let rows = [];
    try { const r = await appDB.from('settings').select('key, value').in('key', [ ...allDeptKeys, 'duty_access_matrix', 'duty_rotation_gap', 'roster_special_mytoday', 'duty_couple_rooms' ]); rows = r.data || []; } catch (e) {}
    // จุดสีของเว็บ (ชุดเดียวกับบอทนับแชท/ชื่อใน Discord) ไว้โชว์หน้าชื่อเว็บ
    D.webEmoji = {};
    // ตั้งค่าระบบ → รายการเว็บ ก่อน · เว็บที่ยังไม่เคยตั้งสีที่นั่น → ค่าเดิมในหน้านับแชท
    try { const { data: cc } = await appDB.from('chatcount_settings').select('webs').eq('id', 1).maybeSingle(); const ccw = (cc && cc.webs) || []; ccw.forEach((w => { if (w && w.name) D.webEmoji[w.name] = w.emoji || ''; })); if (typeof window.teamEmoji === 'function') (typeof TEAM_LIST !== 'undefined' ? TEAM_LIST : []).forEach((n => { D.webEmoji[n] = window.teamEmoji(n, ccw); })); } catch (e) {}
    const rowOf = k => rows.find((r => r.key === k));
    const parse = (r, fb) => { try { return r && r.value ? JSON.parse(r.value) : fb; } catch (e) { return fb; } };
    D.access = Object.assign({}, parse(rowOf('duty_access_matrix'), S.access || {}));
    Object.keys(D.access).forEach((k => { D.access0[k] = (D.access[k] || []).slice(); }));
    { const mt = rowOf('roster_special_mytoday'); D.myToday = !(mt && String(mt.value) === '0'); }
    { const cr = parse(rowOf('duty_couple_rooms'), {}); D.coupleRooms = cr && typeof cr === 'object' && !Array.isArray(cr) ? cr : {}; }
    D.crShift = D.shift;
    const gapRaw = parse(rowOf('duty_rotation_gap'), null);
    if (gapRaw && typeof gapRaw === 'object') D.gapCfg = Object.assign({}, gapRaw);
    else if (!isNaN(parseInt(gapRaw))) { const L = parseInt(gapRaw); D.gapCfg = { AM: L, OD: L, AMQL: L, ODQL: L }; }
    const ensureQuota = dept => {
      if (!dept || D.quota[dept]) return;
      D.quota[dept] = {};
      SH.forEach((sh => {
        const raw = parse(rowOf(`roster_quota_${dept}_${sh}`), null);
        const q = {};
        webs.forEach((w => {
          const v = raw && raw[w] || {};
          let min = parseInt(v.min), target = parseInt(v.target);
          if (isNaN(min) || min < 0) min = raw && raw[w] ? 0 : 1;
          if (isNaN(target) || target < min) target = Math.max(min, raw && raw[w] ? min : 2);
          q[w] = { min: min, target: target };
        }));
        D.quota[dept][sh] = q;
      }));
    };
    D.tabs.forEach((t => ensureQuota(t.dept)));
    const gapOf = dept => { const v = parseInt(D.gapCfg[dept]); return isNaN(v) || v < 0 ? 3 : Math.min(30, v); };
    const tabOf = dept => D.tabs.find((t => t.dept === dept));
    const hideOf = dept => { const t = tabOf(dept); return t ? t.hide : []; };
    const usersOf = dept => (S.allUsers || []).filter((u => u && normDept(u) === dept)).sort(((a, b) => String(a.username).localeCompare(String(b.username), 'th')));
    // คนที่มาวันนี้ของแผนกที่ตั้งค่า: รู้แน่เฉพาะแผนกที่เปิดอยู่
    const cameOf = dept => dept === S.dept ? S.active.length : null;
    // คนที่ "ปกติ" อยู่กะนี้ของแผนก (ไม่นับลา) — ไว้เทียบกับขั้นต่ำ/สูงสุด
    const usualOf = (dept, sh) => usersOf(dept).filter((u => u.allowed_shift === sh || u.allowed_shift === 'all')).length;
    const shPill = sh => { const c = window.shiftColor ? window.shiftColor(sh) : '#94a3b8'; return `<span class="rsx-sh" style="color:${c};border-color:${c}55">${esc(SH_SHORT[sh] || sh || 'ทุกกะ')}</span>`; };
    const validTabs = () => D.tabs.filter((t => t.dept));

    const deptPills = () => validTabs().map((t => `<button type="button" class="pill${t.dept === D.cfg ? ' on' : ''}" data-cfg="${esc(t.dept)}">${esc(t.label || t.dept)}</button>`)).join('');
    const cfgBar = extra => `<div class="rsx-bar"><div class="rsx-cfg"><span class="lb">ตั้งค่าของแท็บ</span>${deptPills()}</div>${extra || ''}</div>`;

    // ---------- แท็บแผนก ----------
    const tabsHtml = () => D.tabs.map(((t, i) => `
      <tr data-i="${i}">
        <td style="width:22px;color:var(--k-mute);font-weight:900">${i + 1}</td>
        <td><input type="text" data-f="label" value="${esc(t.label)}" placeholder="ชื่อแท็บ" style="width:100%;min-width:110px"></td>
        <td><select data-f="dept"><option value="" ${t.dept ? '' : 'selected'}>-- เลือกแผนก --</option>${depts.map((d => `<option value="${esc(d)}" ${d === t.dept ? 'selected' : ''}>${esc(window.deptLabel(d))}${window.isDeptId(d) ? '' : ' (ไม่ใช้แล้ว)'}</option>`)).join('')}</select></td>
        <td style="white-space:nowrap"><button type="button" class="bt" data-act="up">▲</button> <button type="button" class="bt" data-act="down">▼</button> <button type="button" class="bt d" data-act="del"><span class="material-icons" style="font-size:14px">close</span></button></td>
      </tr>`)).join('');

    // ---------- จำนวนคนต่อเว็บ ----------
    const stepper = (f, v, dis) => `<span class="q${dis ? ' dis' : ''}"><button type="button" data-q="${f}" data-d="-1" ${dis ? 'disabled' : ''}>−</button><b>${v}</b><button type="button" data-q="${f}" data-d="1" ${dis ? 'disabled' : ''}>+</button></span>`;
    const quotaHtml = () => {
      ensureQuota(D.cfg);
      if (!D.quota[D.cfg]) return '<div class="rsx-note">ยังไม่มีแท็บ</div>';
      const hide = hideOf(D.cfg);
      let shown = 0;
      const body = webs.map((w => {
        const on = !hide.includes(w);
        if (on) shown++;
        return `<tr class="${on ? '' : 'off'}" data-w="${esc(w)}">
          <td class="w">${esc(w)}</td>
          <td><label class="sw"><input type="checkbox" data-show ${on ? 'checked' : ''}><i></i></label></td>
        </tr>`;
      })).join('');
      const came = cameOf(D.cfg);
      const usual = usualOf(D.cfg, D.shift);
      const ref = came !== null && D.shift === S.shift ? { n: came, lb: 'วันนี้มา' } : { n: usual, lb: 'คนในกะนี้ปกติ' };
      return `<div class="rsx-scroll"><table class="rsx-qt"><thead><tr><th>เว็บ</th><th>ใช้</th></tr></thead><tbody>${body}</tbody></table></div>
        <div class="rsx-foot ok"><span>ใช้อยู่ <b>${shown}</b> เว็บ</span><span class="st">${ref.lb} ${ref.n} คน</span></div>
        <div class="rsx-note">จำนวนคนของแต่ละเว็บ ไม่ต้องตั้งที่นี่แล้ว — ระบบคำนวณให้ตอนกด "จัดหน้าที่หลัก" และปรับเพิ่มลดได้ในกล่องนั้นเลย</div>`;
    };

    // ---------- สิทธิ์เว็บ ----------
    const accessHtml = () => {
      const T = webs.filter((w => !hideOf(D.cfg).includes(w)));
      let users = usersOf(D.cfg);
      if (D.accShift) users = users.filter((u => u.allowed_shift === D.accShift || u.allowed_shift === 'all'));
      if (D.accQ) { const k = D.accQ.toLowerCase(); users = users.filter((u => String(u.username || '').toLowerCase().includes(k))); }
      if (!usersOf(D.cfg).length) return '<div class="rsx-empty">ไม่มีพนักงานในแผนกนี้</div>';
      if (!users.length) return '<div class="rsx-empty">ไม่พบชื่อที่ค้นหา</div>';
      const head = T.map((t => `<th class="c"><button type="button" class="colt" data-col="${esc(t)}" title="ติ๊ก/เอาออกทั้งคอลัมน์ (เฉพาะคนที่แสดงอยู่)">${esc(t)}</button></th>`)).join('');
      const body = users.map((u => {
        const uid = String(u.id);
        const acc = D.access[uid] || [];
        const n = T.filter((t => acc.includes(t))).length;
        const changed = JSON.stringify((D.access0[uid] || []).slice().sort()) !== JSON.stringify(acc.slice().sort());
        return `<tr data-uid="${uid}"><td class="nm"><span class="dot${changed ? ' on' : ''}"></span><b>${esc(u.username)}</b>${shPill(u.allowed_shift)}<span class="cnt">${n}/${T.length}</span></td>${T.map((t => `<td class="c"><label class="ck"><input type="checkbox" data-u="${uid}" data-t="${esc(t)}" ${acc.includes(t) ? 'checked' : ''}><i></i></label></td>`)).join('')}<td class="act"><button type="button" class="mini" data-row="all">ทั้งหมด</button><button type="button" class="mini" data-row="none">ไม่เลือก</button></td></tr>`;
      })).join('');
      return `<div class="rsx-scroll"><table class="rsx-at"><thead><tr><th class="nm">พนักงาน <span class="hint">${users.length} คน</span></th>${head}<th></th></tr></thead><tbody>${body}</tbody></table></div>`;
    };
    const accessBar = () => `<div class="rsx-tools"><div class="rsx-cfg"><span class="lb">กะ</span><button type="button" class="pill${D.accShift ? '' : ' on'}" data-ash="">ทุกกะ</button>${SH.map((sh => `<button type="button" class="pill${sh === D.accShift ? ' on' : ''}" data-ash="${sh}">${SH_SHORT[sh]}</button>`)).join('')}</div><div class="rsx-search"><span class="material-icons">search</span><input type="text" id="rsxAccQ" placeholder="ค้นหาชื่อพนักงาน" value="${esc(D.accQ)}"></div></div>`;

    // ---------- ตัวเลือกการสุ่ม ----------
    const rulesHtml = () => {
      const t = tabOf(D.cfg) || {};
      const g = gapOf(D.cfg);
      const wd = workdayMode(D.cfg);
      return `<div class="rsx-cards">
        <div class="card">
          <div class="ic"><span class="material-icons">event_repeat</span></div>
          <div class="bd">
            <div class="ttl">เว้นซ้ำเว็บ</div>
            <div class="desc">ทำเว็บไหนแล้ว ต้องไปทำเว็บอื่นกี่วัน ถึงจะกลับมาเว็บเดิมได้</div>
          </div>
          <div class="ctl"><span class="q"><button type="button" data-gap="-1">−</button><b id="rsxGapV">${g}</b><button type="button" data-gap="1">+</button></span><span class="unit">วัน</span><input type="hidden" id="rsxGap" value="${g}"></div>
        </div>
        ${typeof window.rsRefSetHtml === 'function' ? window.rsRefSetHtml(D.cfg, webs.filter((w => !hideOf(D.cfg).includes(w)))) : ''}
        <div class="card${t.groupCover ? ' off' : ''}" id="rsxSecCard">
          <div class="ic"><span class="material-icons">group_add</span></div>
          <div class="bd">
            <div class="ttl">ใช้หน้าที่รอง (ไปช่วยเว็บอื่น)</div>
            <div class="desc">ให้แต่ละคนมีเว็บรองอีก 1 เว็บ นอกจากเว็บหลัก</div>
            <div class="ex">เปิดแล้ว: กด "จัดหน้าที่หลัก" แล้วจัดหน้าที่รองให้พร้อมกัน · แสดงหน้าที่รองในตาราง · เวลาพักคิดโควตาแยก หลัก/รอง ของแต่ละเว็บ</div>
          </div>
          <div class="ctl"><label class="sw big"><input type="checkbox" id="rsxUseSec" ${t.secondary ? 'checked' : ''}><i></i></label></div>
        </div>
        <div class="card${t.secondary ? '' : ' off'}" id="rsxSecMultiCard">
          <div class="ic"><span class="material-icons">hub</span></div>
          <div class="bd">
            <div class="ttl">รองช่วยได้หลายเว็บ</div>
            <div class="desc">1 คนถือเว็บรองได้มากกว่า 1 เว็บ · ปิด = ได้เว็บเดียว เลือกเว็บใหม่แทนของเดิม</div>
            <div class="ex">${t.secondary ? (t.secMulti ? 'เปิดอยู่: กล่องเลือกหน้าที่รองติ๊กได้หลายเว็บ · มุมมองตารางติ๊ก S ได้หลายช่อง' : 'ปิดอยู่: ทุกมุมมองให้รองได้คนละ 1 เว็บเท่านั้น') : 'ต้องเปิด "ใช้หน้าที่รอง" ก่อน'}</div>
          </div>
          <div class="ctl"><label class="sw big"><input type="checkbox" id="rsxSecMulti" ${t.secMulti && t.secondary ? 'checked' : ''}><i></i></label></div>
        </div>
        <div class="card${t.groupCover ? ' off' : ''}" id="rsxMultiCard">
          <div class="ic"><span class="material-icons">groups</span></div>
          <div class="bd">
            <div class="ttl">1 คนรับได้หลายเว็บ</div>
            <div class="desc">คนน้อยกว่าเว็บก็จัดได้ — ทุกคนได้เว็บหลักก่อน แล้ววนให้คนเดิมดูเว็บที่ยังขาดเพิ่ม โดยเฉลี่ยภาระให้เท่ากัน (สำหรับแผนกผู้สอน)</div>
            <div class="ex" id="rsxMultiEx">${t.multi ? 'เปิดอยู่: ย้ายชื่อ = ย้ายเฉพาะช่องที่กด · "+ เพิ่ม" เลือกคนที่มีเว็บแล้วได้' + (t.secondary ? ' · เปิดคู่กับหน้าที่รองได้ (หลักหลายเว็บ + รองอีก)' : '') : 'ปิดอยู่: สุ่มแล้วทุกคนได้เว็บหลักคนละ 1 เว็บ'}</div>
          </div>
          <div class="ctl"><label class="sw big"><input type="checkbox" id="rsxMulti" ${t.multi ? 'checked' : ''}><i></i></label></div>
        </div>
        <div class="card${t.secondary || t.multi ? ' off' : ''}" id="rsxGroupCard">
          <div class="ic"><span class="material-icons">meeting_room</span></div>
          <div class="bd">
            <div class="ttl">เว็บที่ขาด ให้คนในกลุ่มเดียวกัน (ห้องดิสเดียวกัน) ดูแทน</div>
            <div class="desc">เว็บที่ไม่ได้อยู่ห้องไหนเลย ได้ขั้นต่ำก่อน → ที่เหลือแจกคนละ 1 เว็บ → เว็บในห้องที่ยังไม่ถึงขั้นต่ำ ดึงเพื่อนร่วมห้องมาช่วย · ขั้นต่ำนับต่อห้อง · กลุ่มเว็บตาม ตั้งค่าระบบ → เพดานพักต่อเว็บ → กลุ่มเว็บร่วม</div>
            <div class="ex" id="rsxGroupEx">${t.groupCover ? 'เปิดอยู่' : (t.secondary || t.multi ? 'ปิดอยู่ เพราะเปิด "หน้าที่รอง" หรือ "1 คนหลายเว็บ" — เปิดได้ทีละอย่าง' : 'เปิดแล้ว "หน้าที่รอง" และ "1 คนหลายเว็บ" จะถูกปิดอัตโนมัติ')}</div>
          </div>
          <div class="ctl"><label class="sw big"><input type="checkbox" id="rsxGroupCover" ${t.groupCover ? 'checked' : ''}><i></i></label></div>
        </div>
        <div class="card">
          <div class="ic"><span class="material-icons">favorite_border</span></div>
          <div class="bd">
            <div class="ttl">ห้ามคู่แฟนอยู่เว็บเดียวกัน <span style="font-size:10.5px;font-weight:800;color:#a5b4fc">· ใช้ทุกแท็บทุกแผนก</span></div>
            <div class="desc">ตอนสุ่มจะเลี่ยงไม่ให้คู่กันลงเว็บเดียวกัน · ถ้าเว็บนั้นอยู่กลุ่มห้องดิสร่วมกับเว็บอื่น ก็เลี่ยงทั้งกลุ่ม ไม่ให้อยู่ห้องเดียวกัน · มองข้ามแท็บด้วย ผู้สอนกับพนักงานเป็นแฟนกันก็กัน (เฉพาะคนที่อยู่วันและกะเดียวกัน) · คนน้อยจนเลี่ยงไม่ได้ จะยอมให้อยู่ด้วยกันแล้วขึ้นป้ายแดงเตือนแทน ไม่ปล่อยให้ช่องว่าง</div>
            <div class="ex" id="rsxCouplesEx">${D.couplesOn ? (S.couples || []).length ? 'เปิดอยู่ · ตั้งไว้ ' + (S.couples || []).length + ' คู่' : 'เปิดอยู่ แต่ยังไม่ได้ตั้งคู่ไหนเลย กดปุ่มด้านล่างเพื่อเพิ่ม' : 'ปิดอยู่'}</div>
            <button type="button" id="rsxCouplesBtn" class="rsx-mini">จัดการรายชื่อคู่ (${(S.couples || []).length})</button>
          </div>
          <div class="ctl"><label class="sw big"><input type="checkbox" id="rsxCouples" ${D.couplesOn ? 'checked' : ''}><i></i></label></div>
        </div>
      </div>`;
    };

    // ---------- หน้าที่ประจำ / พิเศษ ----------
    const specialHtml = () => {
      const t = tabOf(D.cfg) || {};
      const on = t.special !== false, auto = t.specialAuto !== false;
      const R = normSpecialRules(t.specialRules);
      return `<div class="rsx-cards">
        <div class="card">
          <div class="ic"><span class="material-icons">star</span></div>
          <div class="bd">
            <div class="ttl">กล่อง "หน้าที่ประจำ / พิเศษ" ของแท็บนี้</div>
            <div class="desc">งานนอกเหนือจากการดูเว็บ เช่น โพสเทเลแกรม เช็คชื่อ — ตั้งจำนวนหลัก/ซัพพอร์ตต่องาน สุ่มหรือเลือกคนเอง 🔒 ล็อกเป็นหน้าที่ประจำ</div>
            <div class="ex">${on ? 'เปิดอยู่: แสดงกล่องใต้ตารางหน้าที่ของแท็บนี้' : 'ปิดอยู่: ซ่อนกล่อง (ข้อมูลเดิมยังอยู่ ไม่ถูกลบ)'}</div>
          </div>
          <div class="ctl"><label class="sw big"><input type="checkbox" id="rsxSpecial" ${on ? 'checked' : ''}><i></i></label></div>
        </div>
        <div class="card${on ? '' : ' off'}" id="rsxSpecialAutoCard">
          <div class="ic"><span class="material-icons">casino</span></div>
          <div class="bd">
            <div class="ttl">ใช้การสุ่มหน้าที่พิเศษ</div>
            <div class="desc">เปิด: มีปุ่ม "สุ่มลงงาน" ในกล่อง และกด "จัดหน้าที่หลัก" ระบบจะสุ่มหน้าที่พิเศษให้ทันทีเฉพาะช่องที่ยังว่าง (คนที่จัดไว้แล้วอยู่ที่เดิม — อยากสลับให้กด "สุ่มลงงาน" ในกล่อง) (คน 🔒 ประจำยังอยู่) · ปิด: ไม่มีปุ่มสุ่ม จัดคนเองทั้งหมด</div>
            <div class="ex">${auto ? 'เปิดอยู่: สุ่มได้ + กดจัดหน้าที่หลัก = สุ่มหน้าที่พิเศษให้ด้วยทันที' : 'ปิดอยู่: ซ่อนปุ่มสุ่ม เลือกคนเองทีละงาน'}</div>
          </div>
          <div class="ctl"><label class="sw big"><input type="checkbox" id="rsxSpecialAuto" ${auto ? 'checked' : ''}><i></i></label></div>
        </div>
        <div class="card${on ? '' : ' off'}">
          <div class="ic"><span class="material-icons">event_repeat</span></div>
          <div class="bd">
            <div class="ttl">เว้นซ้ำงานพิเศษ</div>
            <div class="desc">ทำงานพิเศษไหนแล้ว ต้องเว้นกี่วันถึงสุ่มกลับไปงานนั้นได้อีก · 0 = ไม่เลี่ยงซ้ำ</div>
            <div class="ex">${R.gap === null ? `ตามค่า "เว้นซ้ำเว็บ" ของแท็บนี้ = ${gapOf(D.cfg)} วัน` : (R.gap > 0 ? `เว้น ${R.gap} วัน` : 'ไม่เลี่ยงซ้ำ — ใครทำงานเดิมติดกันทุกวันก็ได้')}</div>
          </div>
          <div class="ctl" style="flex-direction:column;align-items:flex-end;gap:6px">
            <label style="display:flex;align-items:center;gap:6px;font-size:11.5px;font-weight:800;color:var(--k-tx3);cursor:pointer"><input type="checkbox" id="rsxSpGapFollow" ${R.gap === null ? 'checked' : ''}> ตามเว้นซ้ำเว็บ</label>
            <span style="display:flex;align-items:center;gap:6px${R.gap === null ? ';opacity:.4;pointer-events:none' : ''}"><span class="q"><button type="button" data-spgap="-1">−</button><b id="rsxSpGapV">${R.gap === null ? gapOf(D.cfg) : R.gap}</b><button type="button" data-spgap="1">+</button></span><span class="unit">วัน</span></span>
          </div>
        </div>
        <div class="card${on ? '' : ' off'}">
          <div class="ic"><span class="material-icons">people</span></div>
          <div class="bd">
            <div class="ttl">คนไม่พอ → ให้คนเดียวเป็น "หลัก" ได้หลายงาน</div>
            <div class="desc">ใช้เมื่อคนที่มาน้อยกว่าจำนวนงาน · ซัพพอร์ตสุ่มตามจำนวนที่ตั้งเสมอ ไม่เกี่ยวกับสวิตช์นี้</div>
            <div class="ex">${R.multiMain ? 'เปิด: ทุกงานมีหลักครบ คนน้อยก็แบ่งกันรับหลายงาน (เกลี่ยให้เท่ากัน)' : 'ปิด: คนหนึ่งเป็นหลักได้งานเดียว งานที่เหลือว่างไว้ (สีแดง) ให้หัวหน้าเลือกคนเอง'}</div>
          </div>
          <div class="ctl"><label class="sw big"><input type="checkbox" data-sprule="multiMain" ${R.multiMain ? 'checked' : ''}><i></i></label></div>
        </div>
        <div class="card${on ? '' : ' off'}">
          <div class="ic"><span class="material-icons">casino</span></div>
          <div class="bd">
            <div class="ttl">กด "สุ่มลงงาน" แล้ว เติมเฉพาะที่ขาด</div>
            <div class="desc">คนที่อยู่ในงานแล้ว (รวมที่เลือกมือ) อยู่ที่เดิม ระบบสุ่มแค่ช่องที่ยังว่าง</div>
            <div class="ex">${R.keep ? 'เปิด: เติมเฉพาะที่ขาด' : 'ปิด: ล้างทั้งหมดแล้วสุ่มใหม่ทุกครั้ง (คน 🔒 ประจำยังอยู่)'}</div>
          </div>
          <div class="ctl"><label class="sw big"><input type="checkbox" data-sprule="keep" ${R.keep ? 'checked' : ''}><i></i></label></div>
        </div>
        <div class="card">
          <div class="ic"><span class="material-icons">today</span></div>
          <div class="bd">
            <div class="ttl">แสดงใน "วันนี้ของฉัน" (หน้าแรก) — ทุกแผนก</div>
            <div class="desc">พนักงานเห็นหน้าที่พิเศษของตัวเองในการ์ดวันนี้ของฉัน พร้อมบทบาท หลัก/ซัพ และ 🔒 ประจำ</div>
            <div class="ex">${D.myToday ? 'เปิดอยู่' : 'ปิดอยู่: การ์ดวันนี้ของฉันไม่แสดงหน้าที่พิเศษ'}</div>
          </div>
          <div class="ctl"><label class="sw big"><input type="checkbox" id="rsxSpecialMy" ${D.myToday ? 'checked' : ''}><i></i></label></div>
        </div>
      </div>`;
    };

    // ---- หัวข้อ มุมมอง (เปิด/ปิดแต่ละมุมมองต่อแท็บ)
    const viewsHtml = () => {
      const t = tabOf(D.cfg);
      if (!t) return '<div class="rsx-empty">ยังไม่มีแท็บ</div>';
      const on = { web: t.viewWeb !== false, person: t.viewPerson !== false, matrix: !!t.matrix };
      const n = (on.web ? 1 : 0) + (on.person ? 1 : 0) + (on.matrix ? 1 : 0);
      const card = (id, ic, ttl, desc, val, exOn, exOff) => `<div class="card">
          <div class="ic"><span class="material-icons">${ic}</span></div>
          <div class="bd"><div class="ttl">${ttl}</div><div class="desc">${desc}</div><div class="ex">${val ? exOn : exOff}</div></div>
          <div class="ctl"><label class="sw big"><input type="checkbox" data-view="${id}" ${val ? 'checked' : ''}${val && n <= 1 ? ' disabled' : ''}><i></i></label></div>
        </div>`;
      return `<div class="rsx-cards">
        ${card('web', 'view_module', 'ตามเว็บ', 'แถวละ 1 เว็บ เห็นว่าใครอยู่เว็บไหน จำนวนคน และคนที่ขาด — ใช้จัดเวรทั่วไป', on.web, 'เปิดอยู่', 'ปิดอยู่')}
        ${card('person', 'format_list_bulleted', 'ตามรายชื่อ', 'แถวละ 1 คน เห็นกะ สถานะ หน้าที่หลัก/พิเศษ/รอง เวลาพัก และเว็บล่าสุด', on.person, 'เปิดอยู่', 'ปิดอยู่')}
        ${card('matrix', 'grid_on', 'ตาราง', 'แถว = คน · คอลัมน์ = เว็บทุกเว็บ + หน้าที่พิเศษ · คลิกช่องวน ไม่ทำ → รอง → หลัก <b>บันทึกทันทีทุกคลิก</b> (ไม่ใช้ร่าง) · 1 คนถือหลายเว็บได้เลย', on.matrix, 'เปิดอยู่: เว็บรองที่ติ๊กในตารางจะไปโชว์ในอีก 2 มุมมองด้วย', 'ปิดอยู่')}
        <div class="rsx-note"><span class="material-icons">info</span>ต้องเปิดอย่างน้อย 1 มุมมอง · ถ้าเปิดมุมมองเดียว แถบเลือกมุมมองจะถูกซ่อน</div>
      </div>`;
    };
    // ---- หัวข้อ ห้อง Discord (ต่อแท็บ)
    const roomsHtml = () => {
      const t = tabOf(D.cfg);
      if (!t) return '<div class="rsx-empty">ยังไม่มีแท็บ</div>';
      const on = !!t.rooms;
      return `<div class="rsx-cards">
        <div class="card main">
          <div class="ic"><span class="material-icons">headset_mic</span></div>
          <div class="bd">
            <div class="ttl">ใช้ห้อง Discord ในแท็บนี้</div>
            <div class="desc">เปิด: ตอนบันทึกตารางเวร ระบบจะเฉลี่ยเว็บลงห้องที่ตั้งไว้ ให้คนต่อห้องใกล้เคียงกัน แล้วแสดงคอลัมน์ "ห้อง Discord" ในตาราง + บอกห้องใน "วันนี้ของฉัน" · ปิด: ไม่มีคอลัมน์ห้อง</div>
            <div class="ex">${on ? (t.roomNames.length ? `เปิดอยู่: ${t.roomNames.length} ห้อง — ${esc(t.roomNames.join(', '))}` : 'เปิดอยู่: ยังไม่ได้ใส่ชื่อห้อง (ต้องใส่อย่างน้อย 1 ห้องถึงบันทึกได้)') : 'ปิดอยู่'}</div>
          </div>
          <div class="ctl"><label class="sw big"><input type="checkbox" id="rsxRooms" ${on ? 'checked' : ''}><i></i></label></div>
        </div>
        ${on ? `<div class="card">
          <div class="ic"><span class="material-icons">meeting_room</span></div>
          <div class="bd">
            <div class="ttl">ชื่อห้อง</div>
            <div class="desc">พิมพ์ 1 ห้องต่อ 1 บรรทัด ตามชื่อห้องเสียงใน Discord — ตั้งกี่ห้องก็ได้ ระบบแบ่งเว็บลงห้องให้เอง</div>
            <textarea id="rsxRoomNames" class="rsx-ta" rows="4" placeholder="ห้อง 1\nห้อง 2">${esc((t.roomNames || []).join('\n'))}</textarea>
          </div>
        </div>` : ''}
        ${coupleRoomsHtml()}
      </div>`;
    };
    // ---- ห้อง Discord สำหรับกฎคู่แฟน (ตั้งเอง ต่อกะ) — เฉพาะแผนกใน ROOM_COUPLE_DEPTS
    const crList = () => { const d = D.coupleRooms[D.cfg] = D.coupleRooms[D.cfg] || {}; return (d[D.crShift] = Array.isArray(d[D.crShift]) ? d[D.crShift] : []); };
    const coupleRoomsHtml = () => {
      if (!ROOM_COUPLE_DEPTS.includes(D.cfg)) return '';
      const rd = coupleRoomDept(D.cfg);
      if (rd !== D.cfg) return `<div class="card">
          <div class="ic"><span class="material-icons">favorite</span></div>
          <div class="bd"><div class="ttl">ห้อง Discord สำหรับกฎคู่แฟน</div>
            <div class="desc">แท็บนี้ใช้ห้องชุดเดียวกับแท็บ ${esc(rd)} (นั่งห้อง Discord เดียวกัน) — ตั้ง/แก้ห้องได้ที่แท็บ ${esc(rd)} · คู่แฟนข้ามแท็บจะไม่ถูกจัดให้อยู่ห้องเดียวกัน</div></div>
        </div>`;
      const cw = webs.filter((w => !hideOf(D.cfg).includes(w)));
      const rooms = crList();
      const where = {}; rooms.forEach(((g, i) => g.forEach((w => { where[w] = i; }))));
      const chip = (w, i) => { const on = where[w] === i, other = where[w] !== undefined && where[w] !== i; return `<button type="button" class="pill${on ? ' on' : ''}" data-crw="${i}" data-w="${esc(w)}" style="margin:2px;${other ? 'opacity:.35' : ''}" title="${other ? 'อยู่ห้อง ' + (where[w] + 1) + ' — กดเพื่อย้ายมาห้องนี้' : ''}">${esc(D.webEmoji[w] || '')} ${esc(w)}</button>`; };
      const rows = rooms.map(((g, i) => `<div style="padding:8px 0;border-bottom:1px dashed rgba(148,163,184,.18)"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px"><b style="font-size:12.5px">ห้อง ${i + 1} <span class="dim" style="font-weight:600">${g.map((w => esc(D.webEmoji[w] || ''))).join('')}</span></b><button type="button" class="mini" data-crdel="${i}">ลบห้อง</button></div><div>${cw.map((w => chip(w, i))).join('')}</div></div>`)).join('');
      return `<div class="card">
          <div class="ic"><span class="material-icons">favorite</span></div>
          <div class="bd" style="flex:1">
            <div class="ttl">ห้อง Discord สำหรับกฎคู่แฟน</div>
            <div class="desc">ตั้งว่าห้องเสียงไหนรวมเว็บไหนบ้าง (ดูจากจุดสีใน Discord) · คู่แฟนจะไม่ถูกจัดให้อยู่ห้องเดียวกัน แม้อยู่คนละเว็บ · ห้องเปลี่ยนเมื่อไรก็มาแก้ที่นี่ · ไม่ตั้ง = ใช้ห้องที่ระบบจัดอัตโนมัติ (ถ้าเปิด)</div>
            <div class="rsx-cfg" style="margin-top:6px"><span class="lb">กะ</span>${SH.map((sh => `<button type="button" class="pill${sh === D.crShift ? ' on' : ''}" data-crsh="${sh}">${SH_SHORT[sh]}</button>`)).join('')}</div>
            <div style="margin-top:4px">${rows || '<div class="dim" style="padding:6px 0">ยังไม่ได้ตั้งห้องของกะนี้</div>'}</div>
            <button type="button" class="mini" data-cradd="1" style="margin-top:8px">+ เพิ่มห้อง</button>
          </div>
        </div>`;
    };
    // ---- หัวข้อ ซัพพอร์ตข้ามเว็บ (ต่อแท็บ)
    const supportHtml = () => {
      const t = tabOf(D.cfg);
      if (!t) return '<div class="rsx-empty">ยังไม่มีแท็บ</div>';
      const on = !!t.support, R = normSupportRules(t.supportRules);
      const sub = (id, ic, ttl, desc, exOn, exOff, val) => `<div class="card${on ? '' : ' off'}">
          <div class="ic"><span class="material-icons">${ic}</span></div>
          <div class="bd"><div class="ttl">${ttl}</div><div class="desc">${desc}</div><div class="ex">${val ? exOn : exOff}</div></div>
          <div class="ctl"><label class="sw big"><input type="checkbox" data-suprule="${id}" ${val ? 'checked' : ''} ${on ? '' : 'disabled'}><i></i></label></div>
        </div>`;
      return `<div class="rsx-cards">
        <div class="card main">
          <div class="ic"><span class="material-icons">handshake</span></div>
          <div class="bd">
            <div class="ttl">ใช้ซัพพอร์ตข้ามเว็บในแท็บนี้</div>
            <div class="desc">เปิด: มีแผง "ซัพพอร์ตข้ามเว็บ" เหนือตาราง ส่งคนจากเว็บหนึ่งไปช่วยอีกเว็บ ระบบแบ่งช่วงเวลาให้ผลัดกัน และโชว์ในตาราง / วันนี้ของฉัน · ปิด: ไม่มีแผงนี้</div>
            <div class="ex">${on ? 'เปิดอยู่: ปุ่ม "ส่งคนไปช่วย" อยู่เหนือตาราง (กดได้เมื่อตารางเวรบันทึกแล้ว) · จัดเวรใหม่แล้วระบบจัดช่วงช่วยใหม่ให้เอง' : 'ปิดอยู่'}</div>
          </div>
          <div class="ctl"><label class="sw big"><input type="checkbox" id="rsxSupport" ${on ? 'checked' : ''}><i></i></label></div>
        </div>
        ${sub('avoidBreak', 'free_breakfast', 'เลี่ยงเวลาพัก', 'จับคนลงช่วงเวลาให้ชนกับเวลาพักที่ลงไว้น้อยที่สุด (ระยะเวลาต่อคนเท่ากันเสมอ แค่สลับว่าใครได้ช่วงไหน)', 'เปิดอยู่: หลบเวลาพักให้', 'ปิดอยู่: เรียงตามลำดับชื่อในเว็บ ไม่ดูเวลาพัก', R.avoidBreak)}
        ${sub('noOverlap', 'block', 'ห้ามช่วยซ้อนเวลา', 'คนเดียวกันช่วย 2 เว็บในช่วงเวลาเดียวกันไม่ได้', 'เปิดอยู่: ซ้อนแล้วบันทึกไม่ได้ ต้องแก้ช่วงเวลาหรือลดคนก่อน', 'ปิดอยู่: แค่เตือน กดบันทึกได้', R.noOverlap)}
        ${sub('wholeWeb', 'groups', 'ส่งทั้งเว็บอัตโนมัติ', 'เปิด: ทุกคนในเว็บต้นทางไปช่วยหมด ไม่มีช่องให้เลือก · ปิด: ในกล่องมีช่อง "ส่งกี่คน" + รายชื่อติ๊กถูก เลือกเองได้', 'เปิดอยู่: ส่งทั้งเว็บ', 'ปิดอยู่: เลือกจำนวน/รายชื่อได้ในกล่อง', R.wholeWeb)}
      </div>`;
    };

    const html = `
      <div class="rsx">
        <div class="rsx-nav">
          <button type="button" class="on" data-p="tabs"><span class="material-icons">view_agenda</span>แท็บแผนก</button>
          <button type="button" data-p="quota"><span class="material-icons">toggle_on</span>เว็บที่ใช้</button>
          <button type="button" data-p="access"><span class="material-icons">rule</span>สิทธิ์เว็บ</button>
          <button type="button" data-p="rules"><span class="material-icons">tune</span>ตัวเลือกการสุ่ม</button>
          <button type="button" data-p="special"><span class="material-icons">star</span>หน้าที่พิเศษ</button>
          <button type="button" data-p="views"><span class="material-icons">grid_view</span>มุมมอง</button>
          <button type="button" data-p="rooms"><span class="material-icons">headset_mic</span>ห้อง Discord</button>
          <button type="button" data-p="support"><span class="material-icons">handshake</span>ซัพพอร์ตข้ามเว็บ</button>
        </div>
        <div class="rsx-main">
          <div class="rsx-pane on" data-p="tabs">
            <p class="rsx-h">แท็บแผนก — ชื่อแท็บ และแผนกที่ดึงพนักงาน</p>
            <div class="rsx-body"><table><thead><tr><th></th><th>ชื่อแท็บ</th><th>แผนก</th><th></th></tr></thead><tbody id="rsxTabs">${tabsHtml()}</tbody></table>
            <div style="margin-top:8px"><button type="button" class="bt" id="rsxAddTab"><span class="material-icons" style="font-size:14px">add</span>เพิ่มแท็บ</button></div></div>
            <div class="rsx-note">เว็บที่ใช้ในแต่ละแท็บ ตั้งได้ที่ "จำนวนคนต่อเว็บ" (สวิตช์ใช้) · แผนกหนึ่งมีได้แท็บเดียว</div>
          </div>
          <div class="rsx-pane" data-p="quota">
            ${cfgBar(`<div class="rsx-cfg"><span class="lb">กะ</span>${SH.map((sh => `<button type="button" class="pill${sh === D.shift ? ' on' : ''}" data-sh="${sh}">${SH_SHORT[sh]}</button>`)).join('')}</div>`)}
            <div id="rsxQuota" class="rsx-body col">${quotaHtml()}</div>
          </div>
          <div class="rsx-pane" data-p="access">
            ${cfgBar()}
            <div id="rsxAccBar">${accessBar()}</div>
            <div id="rsxAccess" class="rsx-body col">${accessHtml()}</div>
            <div class="rsx-note">กดชื่อเว็บที่หัวตาราง = ติ๊ก/เอาออกทั้งคอลัมน์ · ใช้ร่วมกับหน้าจัดหน้าที่เดิม</div>
          </div>
          <div class="rsx-pane" data-p="rules">
            ${cfgBar()}
            <div id="rsxRules" class="rsx-body">${rulesHtml()}</div>
          </div>
          <div class="rsx-pane" data-p="special">
            ${cfgBar()}
            <div id="rsxSpecialBox" class="rsx-body">${specialHtml()}</div>
          </div>
          <div class="rsx-pane" data-p="views">
            ${cfgBar()}
            <div id="rsxViewsBox" class="rsx-body">${viewsHtml()}</div>
          </div>
          <div class="rsx-pane" data-p="rooms">
            ${cfgBar()}
            <div id="rsxRoomsBox" class="rsx-body">${roomsHtml()}</div>
          </div>
          <div class="rsx-pane" data-p="support">
            ${cfgBar()}
            <div id="rsxSupportBox" class="rsx-body">${supportHtml()}</div>
          </div>
        </div>
      </div>`;

    const r = await Swal.fire({
      title: `<div style="font-size:15px;font-weight:900;display:flex;align-items:center;gap:8px"><span class="material-icons" style="font-size:18px;color:#818cf8">settings</span>ตั้งค่าจัดหน้าที่</div>`,
      html: html,
      width: RS_BIG_W, background: '#0b1120',
      showCancelButton: true, confirmButtonText: 'บันทึก', cancelButtonText: 'ปิด', confirmButtonColor: '#b8901f', cancelButtonColor: '#475569',
      customClass: { popup: 'rounded-3xl border border-slate-700 rs-big' },
      didOpen: (el) => {
        const hc = el.querySelector('.swal2-html-container');
        hc.style.padding = '0'; hc.style.margin = '8px 0 0';
        const collectTabs = () => { el.querySelectorAll('#rsxTabs tr').forEach((row => { const i = +row.dataset.i; D.tabs[i].label = row.querySelector('[data-f=label]').value.trim(); D.tabs[i].dept = String(row.querySelector('[data-f=dept]').value || '').toUpperCase(); })); };
        const collectAccess = () => { el.querySelectorAll('#rsxAccess input[data-u]').forEach((cb => { const uid = cb.dataset.u, t = cb.dataset.t; D.access[uid] = (D.access[uid] || []).filter((x => x !== t)); if (cb.checked) D.access[uid].push(t); })); };
        const collectGap = () => { const cp0 = el.querySelector('#rsxCouples'); if (cp0) D.couplesOn = !!cp0.checked; const g = el.querySelector('#rsxGap'); if (g) D.gapCfg[D.cfg] = Math.max(0, Math.min(30, parseInt(g.value) || 0)); const sc = el.querySelector('#rsxUseSec'); const mc = el.querySelector('#rsxMulti'); const tt = tabOf(D.cfg); if (tt) { const gc = el.querySelector('#rsxGroupCover'); if (gc) tt.groupCover = !!gc.checked;  const rc = el.querySelector('#rsxRooms'); if (rc) tt.rooms = !!rc.checked; const sp = el.querySelector('#rsxSupport'); if (sp) tt.support = !!sp.checked; el.querySelectorAll('input[data-view]').forEach((x => { const v = x.dataset.view; if (v === 'matrix') tt.matrix = !!x.checked; else if (v === 'web') tt.viewWeb = !!x.checked; else if (v === 'person') tt.viewPerson = !!x.checked; })); const SR = normSupportRules(tt.supportRules); el.querySelectorAll('input[data-suprule]').forEach((x => { SR[x.dataset.suprule] = !!x.checked; })); tt.supportRules = SR; const rn = el.querySelector('#rsxRoomNames'); if (rn) tt.roomNames = rn.value.split('\n').map((x => x.trim())).filter(Boolean); if (mc) tt.multi = !!mc.checked && !tt.groupCover; if (sc) tt.secondary = !!sc.checked && !tt.groupCover; const smc = el.querySelector('#rsxSecMulti'); if (smc) tt.secMulti = !!smc.checked && !!tt.secondary; } const sp = el.querySelector('#rsxSpecial'), sa = el.querySelector('#rsxSpecialAuto'), sm = el.querySelector('#rsxSpecialMy'); if (tt) { if (sp) tt.special = !!sp.checked; if (sa) tt.specialAuto = !!sa.checked; const R = normSpecialRules(tt.specialRules); el.querySelectorAll('input[data-sprule]').forEach((cb => { R[cb.dataset.sprule] = !!cb.checked; })); const gf = el.querySelector('#rsxSpGapFollow'), gv = el.querySelector('#rsxSpGapV'); if (gf) R.gap = gf.checked ? null : Math.max(0, Math.min(30, parseInt(gv && gv.textContent) || 0)); tt.specialRules = R; } if (sm) D.myToday = !!sm.checked; };
        const fixCfg = () => { if (!tabOf(D.cfg)) { const v = validTabs(); D.cfg = v.length ? v[0].dept : ''; } };
        // วาดใหม่โดยคงตำแหน่งเลื่อน (กด +/− แถวล่างแล้วไม่เด้งกลับขึ้นบน)
        const keepScroll = (boxId, fn) => { const sc = el.querySelector(boxId + ' .rsx-scroll'); const top = sc ? sc.scrollTop : 0; fn(); const sc2 = el.querySelector(boxId + ' .rsx-scroll'); if (sc2) sc2.scrollTop = top; };
        const repaintQuota = () => keepScroll('#rsxQuota', (() => { el.querySelector('#rsxQuota').innerHTML = quotaHtml(); }));
        const repaintAccess = () => keepScroll('#rsxAccess', (() => { el.querySelector('#rsxAccess').innerHTML = accessHtml(); }));
        const repaintCfg = () => {
          fixCfg();
          el.querySelectorAll('.rsx-cfg').forEach((c => { if (c.querySelector('button[data-cfg]') || c.querySelector('.lb') && c.querySelector('.lb').textContent === 'ตั้งค่าของแท็บ') c.innerHTML = `<span class="lb">ตั้งค่าของแท็บ</span>${deptPills()}`; }));
          repaintQuota();
          repaintAccess();
          el.querySelector('#rsxRules').innerHTML = rulesHtml();
          el.querySelector('#rsxSpecialBox').innerHTML = specialHtml();
          el.querySelector('#rsxRoomsBox').innerHTML = roomsHtml();
          el.querySelector('#rsxSupportBox').innerHTML = supportHtml();
          el.querySelector('#rsxViewsBox').innerHTML = viewsHtml();
        };
        el._collect = () => { collectTabs(); collectAccess(); collectGap(); };
        el.addEventListener('click', (ev => {
          if (ev.target.closest('#rsxCouplesBtn')) {
            collectGap();
            window.rsCouplesEdit().then((ch => { if (ch) repaintCfg(); }));
            return;
          }
          const nav = ev.target.closest('.rsx-nav button');
          if (nav) { el.querySelectorAll('.rsx-nav button').forEach((b => b.classList.toggle('on', b === nav))); el.querySelectorAll('.rsx-pane').forEach((p => p.classList.toggle('on', p.dataset.p === nav.dataset.p))); return; }
          const cfg = ev.target.closest('button[data-cfg]');
          if (cfg) { collectAccess(); collectGap(); D.cfg = cfg.dataset.cfg; ensureQuota(D.cfg); repaintCfg(); return; }
          const act = ev.target.closest('button[data-act]');
          if (act) {
            collectTabs(); const i = +act.closest('tr').dataset.i;
            if (act.dataset.act === 'del') D.tabs.splice(i, 1);
            if (act.dataset.act === 'up' && i > 0) [D.tabs[i - 1], D.tabs[i]] = [ D.tabs[i], D.tabs[i - 1] ];
            if (act.dataset.act === 'down' && i < D.tabs.length - 1) [D.tabs[i + 1], D.tabs[i]] = [ D.tabs[i], D.tabs[i + 1] ];
            el.querySelector('#rsxTabs').innerHTML = tabsHtml();
            D.tabs.forEach((t => ensureQuota(t.dept)));
            repaintCfg();
            return;
          }
          if (ev.target.closest('#rsxAddTab')) { collectTabs(); D.tabs.push({ label: '', dept: '', hide: [], secondary: false }); el.querySelector('#rsxTabs').innerHTML = tabsHtml(); const last = el.querySelector('#rsxTabs tr:last-child [data-f=label]'); if (last) last.focus(); return; }
          const pill = ev.target.closest('button[data-sh]');
          if (pill) { D.shift = pill.dataset.sh; el.querySelectorAll('button[data-sh]').forEach((b => b.classList.toggle('on', b === pill))); repaintQuota(); return; }
          const ash = ev.target.closest('button[data-ash]');
          if (ash) { collectAccess(); D.accShift = ash.dataset.ash; el.querySelectorAll('button[data-ash]').forEach((b => b.classList.toggle('on', b === ash))); repaintAccess(); return; }
          const colt = ev.target.closest('button[data-col]');
          if (colt) { const t = colt.dataset.col; const cbs = [ ...el.querySelectorAll(`#rsxAccess input[data-t="${CSS.escape(t)}"]`) ]; const allOn = cbs.length && cbs.every((c => c.checked)); cbs.forEach((c => { c.checked = !allOn; })); collectAccess(); repaintAccess(); return; }
          const rowb = ev.target.closest('button[data-row]');
          if (rowb) { const tr = rowb.closest('tr'); tr.querySelectorAll('input[data-u]').forEach((c => { c.checked = rowb.dataset.row === 'all'; })); collectAccess(); repaintAccess(); return; }
          const sg = ev.target.closest('button[data-spgap]');
          if (sg) { const tt = tabOf(D.cfg); if (!tt) return; const R = normSpecialRules(tt.specialRules); const cur = R.gap === null ? gapOf(D.cfg) : R.gap; R.gap = Math.max(0, Math.min(30, cur + (+sg.dataset.spgap))); tt.specialRules = R; collectGap(); el.querySelector('#rsxSpecialBox').innerHTML = specialHtml(); return; }
          const crs = ev.target.closest('button[data-crsh]');
          if (crs) { collectGap(); D.crShift = crs.dataset.crsh; el.querySelector('#rsxRoomsBox').innerHTML = roomsHtml(); return; }
          const crw = ev.target.closest('button[data-crw]');
          if (crw) {
            collectGap();
            const i = +crw.dataset.crw, w = crw.dataset.w, rooms = crList();
            const had = (rooms[i] || []).includes(w);
            rooms.forEach(((g, k) => { rooms[k] = g.filter((x => x !== w)); }));   // 1 เว็บอยู่ได้ห้องเดียว
            if (!had && rooms[i]) rooms[i].push(w);
            el.querySelector('#rsxRoomsBox').innerHTML = roomsHtml(); return;
          }
          if (ev.target.closest('button[data-cradd]')) { collectGap(); crList().push([]); el.querySelector('#rsxRoomsBox').innerHTML = roomsHtml(); return; }
          const crd = ev.target.closest('button[data-crdel]');
          if (crd) { collectGap(); crList().splice(+crd.dataset.crdel, 1); el.querySelector('#rsxRoomsBox').innerHTML = roomsHtml(); return; }
          const gb = ev.target.closest('button[data-gap]');
          if (gb) { const h = el.querySelector('#rsxGap'); const v = Math.max(0, Math.min(30, (parseInt(h.value) || 0) + (+gb.dataset.gap || 0))); h.value = v; D.gapCfg[D.cfg] = v; el.querySelector('#rsxRules').innerHTML = rulesHtml(); return; }
        }));
        el.addEventListener('change', (ev => {
          if (ev.target.matches('select[data-f=dept]')) { collectTabs(); D.tabs.forEach((t => ensureQuota(t.dept))); repaintCfg(); return; }
          if (ev.target.matches('input[data-show]')) { collectAccess(); const w = ev.target.closest('tr').dataset.w; const t = tabOf(D.cfg); if (!t) return; if (ev.target.checked) t.hide = t.hide.filter((x => x !== w)); else if (!t.hide.includes(w)) t.hide.push(w); repaintQuota(); repaintAccess(); return; }
          if (ev.target.matches('#rsxAccess input[data-u]')) { collectAccess(); const tr = ev.target.closest('tr'); const uid = tr.dataset.uid; const T = webs.filter((w => !hideOf(D.cfg).includes(w))); const acc = D.access[uid] || []; tr.querySelector('.cnt').textContent = `${T.filter((t => acc.includes(t))).length}/${T.length}`; tr.querySelector('.dot').classList.toggle('on', JSON.stringify((D.access0[uid] || []).slice().sort()) !== JSON.stringify(acc.slice().sort())); return; }
          if (ev.target.matches('#rsxSecMulti')) { collectGap(); el.querySelector('#rsxRules').innerHTML = rulesHtml(); return; }
          if (ev.target.matches('#rsxUseSec')) { const tt = tabOf(D.cfg); if (ev.target.checked) { const gc0 = el.querySelector('#rsxGroupCover'); if (gc0) gc0.checked = false; if (tt) tt.groupCover = false; } collectGap(); el.querySelector('#rsxRules').innerHTML = rulesHtml(); return; }
          if (ev.target.matches('#rsxMulti')) { const tt = tabOf(D.cfg); if (ev.target.checked) { const gc0 = el.querySelector('#rsxGroupCover'); if (gc0) gc0.checked = false; if (tt) tt.groupCover = false; } collectGap(); el.querySelector('#rsxRules').innerHTML = rulesHtml(); return; }
          if (ev.target.matches('#rsxGroupCover')) { const tt = tabOf(D.cfg); if (ev.target.checked) { const s0 = el.querySelector('#rsxUseSec'), m0 = el.querySelector('#rsxMulti'), sm0 = el.querySelector('#rsxSecMulti'); if (s0) s0.checked = false; if (m0) m0.checked = false; if (sm0) sm0.checked = false; if (tt) { tt.secondary = false; tt.multi = false; tt.secMulti = false; } } collectGap(); el.querySelector('#rsxRules').innerHTML = rulesHtml(); return; }
          if (ev.target.matches('select[data-wgap]')) {
            const w = ev.target.dataset.wgap, v = ev.target.value;
            const all = D.gapCfg._web = (D.gapCfg._web && typeof D.gapCfg._web === 'object') ? D.gapCfg._web : {};
            const mine = all[D.cfg] = all[D.cfg] || {};
            if (v === '') delete mine[w]; else mine[w] = Math.max(0, Math.min(30, parseInt(v) || 0));
            return;
          }
          if (ev.target.matches('input[data-view]')) { collectGap(); el.querySelector('#rsxViewsBox').innerHTML = viewsHtml(); return; }
          if (ev.target.matches('#rsxRooms')) { collectGap(); el.querySelector('#rsxRoomsBox').innerHTML = roomsHtml(); return; }
          if (ev.target.matches('#rsxSupport, input[data-suprule]')) { collectGap(); el.querySelector('#rsxSupportBox').innerHTML = supportHtml(); return; }
          if (ev.target.matches('#rsxSpecial, #rsxSpecialAuto, #rsxSpecialMy, input[data-sprule], #rsxSpGapFollow')) { collectGap(); el.querySelector('#rsxSpecialBox').innerHTML = specialHtml(); return; }
        }));
        el.addEventListener('input', (ev => {
          if (ev.target.matches('#rsxAccQ')) { collectAccess(); D.accQ = ev.target.value.trim(); repaintAccess(); }
        }));
      },
      preConfirm: () => {
        const el = Swal.getPopup();
        el._collect();
        for (let i = 0; i < D.tabs.length; i++) { if (!D.tabs[i].dept) { Swal.showValidationMessage(`แท็บที่ ${i + 1} ยังไม่ได้เลือกแผนก`); return false; } }
        const clean = normalizeTabs(D.tabs);
        if (!clean.length) { Swal.showValidationMessage('ต้องมีอย่างน้อย 1 แท็บ'); return false; }
        const seen = new Set;
        for (const t of clean) { if (seen.has(t.dept)) { Swal.showValidationMessage(`แผนก ${t.dept} ซ้ำกัน 2 แท็บ`); return false; } seen.add(t.dept); }
        for (const t of clean) { if (t.viewWeb === false && t.viewPerson === false && !t.matrix) { Swal.showValidationMessage(`แท็บ ${t.label}: ต้องเปิดมุมมองอย่างน้อย 1 แบบ`); return false; } }
        for (const t of clean) { if (t.rooms && !t.roomNames.length) { Swal.showValidationMessage(`แท็บ ${t.label}: เปิด "จัดเว็บลงห้อง Discord" แล้ว ต้องใส่ชื่อห้องอย่างน้อย 1 ห้อง`); return false; } }
        return { tabs: clean };
      }
    });
    if (!r.isConfirmed || !r.value) return;
    Swal.fire({ title: 'กำลังบันทึก...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
    try {
      const ups = [ { key: 'roster_tabs', value: JSON.stringify(r.value.tabs) }, { key: 'duty_access_matrix', value: JSON.stringify(D.access) }, { key: 'duty_rotation_gap', value: JSON.stringify(D.gapCfg) }, { key: 'roster_special_mytoday', value: D.myToday ? '1' : '0' }, { key: 'duty_couples_on', value: D.couplesOn ? '1' : '0' } ];
      { // ห้องสำหรับกฎคู่แฟน: ตัดห้องว่างทิ้ง
        const cr = {};
        Object.keys(D.coupleRooms || {}).forEach((dp => { const bySh = D.coupleRooms[dp] || {}; Object.keys(bySh).forEach((sh => { const g = (bySh[sh] || []).filter((x => Array.isArray(x) && x.length)); if (g.length) (cr[dp] = cr[dp] || {})[sh] = g; })); }));
        ups.push({ key: 'duty_couple_rooms', value: JSON.stringify(cr) });
      }
      r.value.tabs.forEach((t => { ensureQuota(t.dept); SH.forEach((sh => ups.push({ key: `roster_quota_${t.dept}_${sh}`, value: JSON.stringify(D.quota[t.dept][sh]) }))); }));
      const { error } = await appDB.from('settings').upsert(ups);
      if (error) throw error;
      S.couplesOn = D.couplesOn;
      if (typeof SETTINGS !== 'undefined') SETTINGS.duty_rotation_gap = JSON.stringify(D.gapCfg);
      if (typeof window.debouncedBroadcast === 'function') window.debouncedBroadcast('duty-updates', 'force_reload', 200);   // เครื่องอื่นเห็นตั้งค่าใหม่ทันที
      if (typeof window.clearSettingCache === 'function') window.clearSettingCache();
      try { await appDB.from('system_logs').insert([ { action_type: 'ตั้งค่าจัดหน้าที่', performed_by: me() && me().username || '', target_details: `แท็บ: ${r.value.tabs.map((t => `${t.label} (${t.dept}${t.special === false ? ' ปิดหน้าที่พิเศษ' : ''}${t.specialAuto === false ? ' ไม่สุ่มพิเศษอัตโนมัติ' : ''}${t.rooms ? ' ห้องดิส: ' + t.roomNames.join('/') : ''}${t.support ? ' ซัพพอร์ตข้ามเว็บ' : ''}${t.matrix ? ' มุมมองตาราง' : ''}${t.viewWeb === false ? ' ปิดตามเว็บ' : ''}${t.viewPerson === false ? ' ปิดตามรายชื่อ' : ''})`)).join(', ')} · อัปเดตจำนวน/สิทธิ์เว็บ/เว้นซ้ำ · วันนี้ของฉันแสดงหน้าที่พิเศษ: ${D.myToday ? 'เปิด' : 'ปิด'}` } ]); } catch (e) {}
      const curDept = S.dept;
      S.tabs = r.value.tabs;
      const idx = S.tabs.findIndex((t => t.dept === curDept));
      S.tabIdx = idx >= 0 ? idx : 0;
      S.dept = S.tabs[S.tabIdx].dept;
      S.access = D.access;
      S.draft = null; S.users = [];
      await loadUsers();
      renderTabs(); applyAdminUI();
      S.cache = {}; await window.rosterReload();
      Swal.fire({ icon: 'success', title: 'บันทึกแล้ว', timer: 1000, showConfirmButton: false });
    } catch (e) {
      Swal.fire('บันทึกไม่สำเร็จ', e.message || String(e), 'error');
    }
  };

  // ---------------------------------------------------------------- ตั้งค่าแท็บแผนก (settings.roster_tabs)
  window.rosterOpenTabConfig = async function() {
    if (!window.rosterIsAdmin()) return;
    const depts = systemDepts();
    const webs = allTeams();
    const draft = (S.tabs || DEFAULT_TABS).map((t => ({ label: t.label, dept: t.dept, hide: t.hide.slice(), secondary: t.secondary, secMulti: t.secMulti, multi: t.multi, special: t.special, specialAuto: t.specialAuto, specialRules: t.specialRules, groupCover: t.groupCover, rooms: t.rooms, roomNames: (t.roomNames || []).slice(), support: t.support, supportRules: normSupportRules(t.supportRules), matrix: t.matrix, viewWeb: t.viewWeb, viewPerson: t.viewPerson })));
    const rowHtml = (t, i) => `
      <div class="rs-tabrow" data-i="${i}" style="border:1px solid var(--k-line2);border-radius:12px;padding:10px 12px;background:var(--k-panel2);display:flex;flex-direction:column;gap:8px">
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <span style="font-size:11px;font-weight:900;color:var(--k-mute);width:18px">${i + 1}.</span>
          <input data-f="label" value="${esc(t.label)}" placeholder="ชื่อแท็บ เช่น ผู้สอน AM" style="flex:1;min-width:120px;height:34px;padding:0 10px;border-radius:9px;border:1px solid var(--k-line2);background:var(--k-field);color:var(--k-tx-strong);font-weight:800;font-size:13px;outline:none">
          <select data-f="dept" style="height:34px;padding:0 10px;border-radius:9px;border:1px solid var(--k-line2);background:var(--k-field);color:var(--k-tx-strong);font-weight:800;font-size:13px;outline:none">
            ${depts.map((d => `<option value="${esc(d)}" ${d === t.dept ? 'selected' : ''}>${esc(window.deptLabel(d))}${window.isDeptId(d) ? '' : ' (ไม่ใช้แล้ว)'}</option>`)).join('')}
          </select>
          <button type="button" data-act="up" title="เลื่อนขึ้น" style="width:30px;height:30px;border-radius:8px;border:1px solid var(--k-line2);background:transparent;color:var(--k-tx3);cursor:pointer">▲</button>
          <button type="button" data-act="down" title="เลื่อนลง" style="width:30px;height:30px;border-radius:8px;border:1px solid var(--k-line2);background:transparent;color:var(--k-tx3);cursor:pointer">▼</button>
          <button type="button" data-act="del" title="ลบแท็บ" style="width:30px;height:30px;border-radius:8px;border:1px solid rgba(239,68,68,.4);background:transparent;color:var(--k-red-tx);cursor:pointer"><span class="material-icons" style="font-size:16px">close</span></button>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center">
          <span style="font-size:11px;font-weight:800;color:var(--k-mute);margin-right:4px">เว็บที่แสดง:</span>
          ${webs.map((w => `<label style="display:inline-flex;align-items:center;gap:4px;font-size:12px;font-weight:700;color:var(--k-tx2);padding:3px 8px;border-radius:7px;border:1px solid var(--k-line);background:var(--k-panel);cursor:pointer"><input type="checkbox" data-w="${esc(w)}" ${t.hide.includes(w) ? '' : 'checked'} style="width:14px;height:14px">${esc(w)}</label>`)).join('')}
        </div>
      </div>`;
    const paint = (el) => { el.querySelector('#rsTabList').innerHTML = draft.map(rowHtml).join('') || '<div style="font-size:12px;color:var(--k-mute);padding:10px">ยังไม่มีแท็บ — กด "เพิ่มแท็บ"</div>'; };
    const collect = (el) => {
      el.querySelectorAll('.rs-tabrow').forEach((row => {
        const i = +row.dataset.i;
        draft[i].label = row.querySelector('[data-f=label]').value.trim();
        draft[i].dept = row.querySelector('[data-f=dept]').value;
        draft[i].hide = [ ...row.querySelectorAll('input[data-w]') ].filter((c => !c.checked)).map((c => c.dataset.w));
      }));
    };
    const r = await Swal.fire({
      title: '<div style="font-size:15px;font-weight:900">ตั้งค่าแท็บแผนก</div>',
      html: `<div style="font-size:11.5px;color:var(--k-mute);text-align:left;margin-bottom:10px;line-height:1.6">แต่ละแท็บดึงพนักงานจากค่า <b style="color:var(--k-tx)">แผนก</b> ในข้อมูลพนักงาน · ติ๊กเว็บที่ต้องการให้แสดงในแท็บนั้น (เว็บที่เพิ่มใหม่ในระบบจะแสดงอัตโนมัติ)</div>
        <div id="rsTabList" style="display:flex;flex-direction:column;gap:8px;max-height:56vh;overflow-y:auto;text-align:left;padding:2px"></div>
        <button type="button" id="rsTabAdd" style="margin-top:10px;height:34px;padding:0 14px;border-radius:9px;border:1px dashed var(--k-line3);background:transparent;color:var(--k-tx3);font-weight:800;font-size:12.5px;cursor:pointer">+ เพิ่มแท็บ</button>`,
      width: Math.min(760, window.innerWidth - 24), background: '#0b1120',
      showCancelButton: true, confirmButtonText: 'บันทึกแท็บ', cancelButtonText: 'ปิด', confirmButtonColor: '#b8901f', cancelButtonColor: '#475569',
      customClass: { popup: 'rounded-3xl border border-slate-700' },
      didOpen: (el) => {
        paint(el);
        el.addEventListener('click', (ev => {
          const b = ev.target.closest('button[data-act]');
          if (b) {
            collect(el);
            const row = b.closest('.rs-tabrow'); const i = +row.dataset.i;
            if (b.dataset.act === 'del') draft.splice(i, 1);
            if (b.dataset.act === 'up' && i > 0) [draft[i - 1], draft[i]] = [ draft[i], draft[i - 1] ];
            if (b.dataset.act === 'down' && i < draft.length - 1) [draft[i + 1], draft[i]] = [ draft[i], draft[i + 1] ];
            paint(el);
            return;
          }
          if (ev.target.closest('#rsTabAdd')) {
            collect(el);
            const used = draft.map((t => t.dept));
            const d = depts.find((x => !used.includes(x))) || depts[0] || window.defaultDeptId();
            draft.push({ label: window.deptLabel(d), dept: d, hide: [], secondary: false });
            paint(el);
          }
        }));
      },
      preConfirm: () => {
        const el = Swal.getPopup();
        collect(el);
        const clean = normalizeTabs(draft);
        if (!clean.length) { Swal.showValidationMessage('ต้องมีอย่างน้อย 1 แท็บ'); return false; }
        const seen = new Set;
        for (const t of clean) { if (seen.has(t.dept)) { Swal.showValidationMessage(`แผนก ${t.dept} ซ้ำกัน 2 แท็บ`); return false; } seen.add(t.dept); }
        return clean;
      }
    });
    if (!r.isConfirmed || !r.value) return;
    const { error } = await appDB.from('settings').upsert([ { key: 'roster_tabs', value: JSON.stringify(r.value) } ]);
    if (error) return Swal.fire('บันทึกไม่สำเร็จ', error.message, 'error');
    if (typeof window.debouncedBroadcast === 'function') window.debouncedBroadcast('duty-updates', 'force_reload', 200);
    try { await appDB.from('system_logs').insert([ { action_type: 'ตั้งค่าแท็บจัดหน้าที่', performed_by: me() && me().username || '', target_details: r.value.map((t => `${t.label} (${t.dept}${t.hide.length ? ' ซ่อน ' + t.hide.join('/') : ''})`)).join(', ') } ]); } catch (e) {}
    const curDept = S.dept;
    S.tabs = r.value;
    const idx = S.tabs.findIndex((t => t.dept === curDept));
    S.tabIdx = idx >= 0 ? idx : 0;
    S.dept = S.tabs[S.tabIdx].dept;
    S.draft = null; S.users = [];
    await loadUsers();
    renderTabs(); applyAdminUI();
    S.cache = {}; await window.rosterReload();
    Swal.fire({ icon: 'success', title: 'บันทึกแท็บแล้ว', timer: 1000, showConfirmButton: false });
  };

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
      cfg[S.dept] = n;
      const val = JSON.stringify(cfg);
      const { error } = await appDB.from('settings').upsert([ { key: 'duty_rotation_gap', value: val } ]);
      if (error) throw error;
      if (typeof SETTINGS !== 'undefined') SETTINGS.duty_rotation_gap = val;
      if (typeof window.debouncedBroadcast === 'function') window.debouncedBroadcast('duty-updates', 'force_reload', 200);
      if (typeof window.clearSettingCache === 'function') window.clearSettingCache();
      S.gap = n;
      try { await appDB.from('system_logs').insert([ { action_type: 'ตั้งค่าเว้นซ้ำเว็บ (' + S.dept + ')', performed_by: me() && me().username || '', target_details: `เว้น ${n} วัน (จากหน้าจัดหน้าที่ใหม่)` } ]); } catch (e) {}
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

  // ---------- คำนวณจำนวนคนต่อเว็บให้อัตโนมัติ ----------
    // รู้เองจาก "ตารางที่หัวหน้าจัดจริง" ย้อนหลัง ไม่ต้องตั้งค่าอะไรเพิ่ม
    // ไม่มีประวัติ → ใช้สัดส่วนจากเลขที่ตั้งไว้ตอนนี้
  async function autoQuotaShares(dept, shift, days, webList, fbQuota) {
    const WB = webList || teams();
    const out = { share: {}, from: 0 };
    const keys = [];
    for (let i = 1; i <= (days || 14); i++) {
      const d = new Date(S.date + 'T00:00:00');
      d.setDate(d.getDate() - i);
      keys.push(`duty_roster_${dept}_${d.toISOString().slice(0, 10)}_${shift}`);
    }
    let rows2 = [];
    try { const r = await appDB.from('settings').select('key, value').in('key', keys); rows2 = r.data || []; } catch (e) {}
    const sum = {};
    let grand = 0;
    rows2.forEach((row => {
      let ro; try { ro = JSON.parse(row.value || '{}'); } catch (e) { return; }
      let any = 0;
      WB.forEach((w => {
        if (!Array.isArray(ro[w])) return;   // คีย์ที่ไม่ใช่รายชื่อ (เช่น _summary) ข้ามไป
        const n = ro[w].filter((x => x && x.username && !String(x.username).includes('ขาดคน'))).length;
        sum[w] = (sum[w] || 0) + n; any += n;
      }));
      if (any) out.from++;
      grand += any;
    }));
    if (grand > 0) { WB.forEach((w => { out.share[w] = (sum[w] || 0) / grand; })); return out; }
    // ไม่มีประวัติ — ใช้สัดส่วนของ "สูงสุด" ที่ตั้งไว้
    const q = fbQuota || {};
    let tot = 0;
    WB.forEach((w => { tot += (q[w] && q[w].target) || 0; }));
    WB.forEach((w => { out.share[w] = tot ? ((q[w] && q[w].target) || 0) / tot : 0; }));
    return out;
    }

    // แบ่ง n คนตามสัดส่วน — หารตามสัดส่วนเต็มจำนวนก่อน แล้วค่อยยกเว็บที่ได้ 0 ให้เป็น 1
  // (ถ้าให้ทุกเว็บ 1 ก่อนแล้วค่อยหารที่เหลือ เว็บใหญ่จะโดนบีบ เช่น ควรได้ 4.5 แต่ได้ 3)
  function splitByShare(n, share, list) {
    const out = {};
    list.forEach((w => { out[w] = 0; }));
    if (!list.length || n <= 0) return out;
    const tot = list.reduce(((a2, w) => a2 + (share[w] || 0)), 0) || 1;
    const rema = [];
    let used = 0;
    list.forEach((w => {
      const exact = n * (share[w] || 0) / tot;
      const f = Math.floor(exact);
      out[w] = f; used += f;
      rema.push({ w: w, r: exact - f, s: share[w] || 0 });
    }));
    // เศษ: ให้เว็บที่เศษเยอะสุดก่อน เท่ากันให้เว็บที่สัดส่วนใหญ่กว่า
    rema.sort(((x, y) => (y.r - x.r) || (y.s - x.s)));
    let i = 0;
    while (used < n && rema.length) { out[rema[i % rema.length].w]++; used++; i++; }
    // ทุกเว็บต้องมีอย่างน้อย 1 — ดึงจากเว็บที่มีมากสุดมาเติม (ถ้าคนพอ)
    const need = list.filter((w => out[w] === 0));
    need.forEach((w => {
      const big = list.filter((v => out[v] > 1)).sort(((a2, b2) => out[b2] - out[a2]))[0];
      if (big) { out[big]--; out[w] = 1; }
    }));
    return out;
  }

  // คำนวณจำนวนคนต่อเว็บของวันนี้แล้วบันทึก — ใช้จากปุ่มในหน้าหลักตอนคนเกิน/คนขาด
  window.rosterAutoQuota = async function(opts) {
    opts = opts || {};
    if (!window.rosterIsAdmin()) return null;
    const T = teams();
    const res = await autoQuotaShares(S.dept, S.shift, 14, T, S.quota);
    const got = splitByShare(S.active.length, res.share, T);
    T.forEach((t => { S.quota[t] = { min: Math.max(1, got[t]), target: Math.max(1, got[t]) }; }));
    if (opts.save !== false) { try { await appDB.from('settings').upsert([ { key: quotaKey(), value: JSON.stringify(S.quota) } ]); } catch (e) {} }
    if (opts.save !== false) render();
    return { n: S.active.length, from: res.from, got: got };
  };

  // ---------------------------------------------------------------- สุ่ม (2 รอบ)
  function computeCounts(poolSize) {
    // รอบ 1 ขั้นต่ำ → รอบ 2 เติมหาสูงสุด (เว็บที่ห่างสูงสุดมากที่สุดก่อน)
    const T = teams();
    const want = {};
    let left = poolSize;
    T.forEach((t => { want[t] = 0; }));
    // โหมดกลุ่ม: ให้ "ตัวแทน" ของแต่ละห้อง (เว็บแรกของกลุ่ม) ได้คนก่อน เว็บอื่นในห้องเดียวกันค่อยเติม/ให้คนร่วมห้องดูแทน
    const gsC = groupsNow();
    const reps = new Set(gsC.map((g => g[0])));
    const inGC = new Set(gsC.flat());
    const T1 = useGroupCover() ? [ ...T.filter((t => reps.has(t) || !inGC.has(t))), ...T.filter((t => inGC.has(t) && !reps.has(t))) ] : T;
    // รอบ 0 (เฉพาะโหมดกลุ่ม): เว็บที่ไม่ได้อยู่กลุ่มไหนเลย ให้ถึงขั้นต่ำก่อน
    // เพราะเว็บในกลุ่มขาดคนได้ เดี๋ยวดึงเพื่อนร่วมห้องมาช่วยทีหลัง
    // แต่เว็บเดี่ยวไม่มีใครช่วยได้ ขาดแล้วขาดเลย
    if (useGroupCover()) {
      for (const t of T) {
        if (inGC.has(t)) continue;
        while (left > 0 && want[t] < S.quota[t].min) { want[t]++; left--; }
      }
    }
    // รอบ 1: ขั้นต่ำ ไล่ทีละ 1 วนรอบ เพื่อให้ทุกเว็บได้บ้างแม้คนน้อย
    let progress = true;
    while (left > 0 && progress) {
      progress = false;
      for (const t of T1) {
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
    // โหมด 1 คนหลายเว็บ: ทุกเว็บต้องได้อย่างน้อยขั้นต่ำ (ช่องที่เกินจำนวนคนจะถูกวนเติมทีหลัง)
    if (useMulti()) T.forEach((t => { if (want[t] < S.quota[t].min) want[t] = S.quota[t].min; }));
    return { want: want, spare: left };
  }

  // เทียบสองคนว่าใครควรได้เว็บนี้ก่อนในแง่การวนเว็บ — ติดกฎเว้นซ้ำไว้ท้ายสุด
  // จากนั้นห่างจากครั้งล่าสุดนานสุดก่อน (ไม่เคยทำเลย = ดีที่สุด)
  // แยกออกมาเพราะมีหลายรอบที่ต้องเลือกคน ไม่ใช่แค่รอบแจกหลัก
  function rotCmp(team) {
    return (ia, ib) => {
      const a = daysAgo(ia, team), b = daysAgo(ib, team);
      const g = gapFor(team);
      const aBad = (a !== Infinity && a <= g) ? 1 : 0, bBad = (b !== Infinity && b <= g) ? 1 : 0;
      if (aBad !== bBad) return aBad - bBad;
      if (a === b) return 0;
      if (a === Infinity) return -1;
      if (b === Infinity) return 1;
      return b - a;
    };
  }

  function pickFor(team, candidates) {
    const scored = candidates.map((u => ({
      u: u,
      ago: daysAgo(u.id, team),
      times: timesOn(u.id, team),
      flex: (S.access[String(u.id)] || []).length
    })));
    scored.sort(((a, b) => {
      const g = gapFor(team);
      const aBad = a.ago <= g ? 1 : 0, bBad = b.ago <= g ? 1 : 0;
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

  // ───── รอบซ่อมการวนเว็บ (ท้ายสุด) ─────
  // การแจกคนทำทีละเว็บ เว็บแรก ๆ ได้เลือกก่อน เว็บท้าย ๆ จึงอาจเหลือแต่คนที่เพิ่งทำ
  // รอบนี้มองทั้งตารางแล้วสลับคู่ที่สลับแล้ว "คนติดเว้นซ้ำน้อยลงจริง" เท่านั้น
  // ไม่ย้ายคนที่ถูกล็อก · ไม่ย้ายเข้าเว็บที่ไม่มีสิทธิ์ · ห้ามทำให้คู่แฟนชนกันมากขึ้น
  function rotRepair(result) {
    if (!maxGap()) return 0;
    const T = teams();
    // คะแนนความซ้ำแบบไล่ระดับ (ไม่ใช่แค่ติด/ไม่ติด) — สลับคนที่ทำเมื่อวานออก แลกกับคนที่ทำนานกว่าได้
    const bad = (uid, t) => repPen(uid, t);
    const inWeb = (t, uid) => (result[t] || []).some((x => !isPh(x) && x.id && String(x.id) === String(uid)));
    let fixed = 0;
    for (let round = 0; round < 8; round++) {
      let moved = false;
      for (const t of T) {
        const rt = result[t] || [];
        for (let i = 0; i < rt.length; i++) {
          const x = rt[i];
          // ช่องของคนช่วยเฝ้าข้ามเว็บ (ซัพพอร์ตข้ามเว็บ) ห้ามสลับ — มันเป็นเงาของคนที่อยู่เว็บอื่น
          // ถ้าสลับ คนที่ถูกย้ายเข้ามาจะกลายเป็นอยู่ 2 เว็บโดยไม่ติดธง (เห็นชื่อซ้ำในตาราง)
          if (isPh(x) || !x.id || x.group_cover || lockedWebOf(x.id) === t) continue;
          if (!bad(x.id, t)) continue;                       // คนนี้ไม่ติดอะไร ไม่ต้องยุ่ง
          let done = false;
          for (const v of T) {
            if (v === t || done) continue;
            const rv = result[v] || [];
            for (let j = 0; j < rv.length; j++) {
              const y = rv[j];
              if (isPh(y) || !y.id || y.group_cover || lockedWebOf(y.id) === v) continue;
              if (String(y.id) === String(x.id)) continue;
              if (!canDo(x.id, v) || !canDo(y.id, t)) continue;   // ต้องมีสิทธิ์จริงทั้งคู่
              if (inWeb(v, x.id) || inWeb(t, y.id)) continue;     // กันคนซ้ำเว็บเดียวกัน
              const before = bad(x.id, t) + bad(y.id, v);
              const after = bad(x.id, v) + bad(y.id, t);
              if (after >= before) continue;                       // ต้องดีขึ้นจริงเท่านั้น
              const clashBefore = coupleOn() ? coupleClashSet(result).size : 0;
              const sx = { id: x.id, username: x.username, secondary_team: x.secondary_team || null };
              const sy = { id: y.id, username: y.username, secondary_team: y.secondary_team || null };
              x.id = sy.id; x.username = sy.username; x.secondary_team = sy.secondary_team;
              y.id = sx.id; y.username = sx.username; y.secondary_team = sx.secondary_team;
              x._new = true; y._new = true;
              const clashAfter = coupleOn() ? coupleClashSet(result).size : 0;
              if (clashAfter > clashBefore) {                       // คู่แฟนแย่ลง — ย้อนกลับ
                x.id = sx.id; x.username = sx.username; x.secondary_team = sx.secondary_team;
                y.id = sy.id; y.username = sy.username; y.secondary_team = sy.secondary_team;
                continue;
              }
              fixed++; moved = true; done = true; break;
            }
          }
        }
      }
      if (!moved) break;
    }
    return fixed;
  }

  function buildRoster(keepExisting) {
    const T = teams();
    const CG = coupleOn() ? coupleGroups() : [];   // กลุ่มห้องดิส คิดครั้งเดียวต่อการสุ่ม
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
    // คนที่ถูกล็อกไว้เว็บไหน วางก่อนใครเลย แล้วตัดออกจากกองที่เหลือ
    // ล็อกชนะทุกกฎ ทั้งเว้นซ้ำและกฎคู่ เพราะคนสั่งตั้งใจให้เขาอยู่เว็บนั้น
    let lockN = 0;
    T.forEach((t => {
      lockedIn(t).forEach((uid => {
        if (used.has(uid)) return;
        const live = pool.find((x => String(x.id) === uid));
        if (!live) return;
        result[t].push({ id: live.id, username: live.username, secondary_team: null, assigned_by: me() && me().username || '', web_lock: true });
        used.add(uid);
        pool = pool.filter((x => String(x.id) !== uid));
        lockN++;
      }));
    }));

    const { want } = computeCounts(S.active.length);
    // เรียงเว็บจากที่ "คนมีสิทธิ์น้อยสุด" ก่อน (ยากสุดก่อน)
    // เว็บที่ตั้งเว้นซ้ำไว้มากกว่า (เช่น Jun88) ได้เลือกคนก่อนทุกรอบ จะได้คนที่ห่างจากเว็บนั้นนานสุด
    const order = T.slice().sort(((a, b) => {
      const ga = gapFor(a), gb = gapFor(b);
      if (ga !== gb) return gb - ga;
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
        const cands = coupleFirst(pool.filter((u => canDo(u.id, t))), t, result, CG);
        if (!cands.length) {
          result[t].push({ username: PH, id: null, secondary_team: null });
          stat.noAccess++;
          // ใส่ placeholder ให้ครบจำนวนที่ขาดแล้วข้ามเว็บนี้
          while (result[t].length < want[t]) result[t].push({ username: PH, id: null, secondary_team: null });
          continue;
        }
        const u = pickFor(t, cands);
        const ago = daysAgo(u.id, t);
        if (ago === Infinity) stat.fresh++; else if (ago > gapFor(t)) stat.rotated++; else stat.repeated++;
        result[t].push({ id: u.id, username: u.username, secondary_team: null, assigned_by: me() && me().username || '', _new: true });
        pool = pool.filter((x => String(x.id) !== String(u.id)));
        progress = true;
      }
    }
    // รอบสลับ: เว็บที่ "ขาด" แต่มีคนที่ทำได้ไปอยู่เว็บอื่น → ย้ายเขามา แล้วเอาคนที่ยังเหลือไปแทนช่องที่ว่าง (หาเส้นทางสลับได้หลายทอด)
    const swapPass = () => {
      let changed = true, guard = 0;
      while (changed && pool.length && guard++ < 200) {
        changed = false;
        for (const w of order) {
          const phIdx = result[w].findIndex(isPh);
          if (phIdx < 0) continue;
          const prev = { [w]: null }, queue = [ w ];
          let endWeb = null, endUser = null;
          while (queue.length && !endWeb) {
            const cur = queue.shift();
            const direct = coupleFirst(pool.filter((u => canDo(u.id, cur))), cur, result, CG);
            if (direct.length) { endWeb = cur; endUser = pickFor(cur, direct); break; }
            for (const v of order) {
              if (v in prev) continue;
              // เดิมใช้ find() คือหยิบคนแรกที่เจอ ไม่สนว่าเพิ่งทำเว็บนี้เมื่อวานหรือเปล่า
              // ทำให้คนที่ทำเมื่อวานถูกดึงกลับมาทั้งที่มีคนทำไป 3 วันแล้วยืนอยู่ข้าง ๆ
              const movable = result[v].filter((x => !isPh(x) && x.id && canDo(x.id, cur)));
              if (!movable.length) continue;
              const free = movable.filter((x => !coupleBlocked(result, cur, x.id, CG)));
              const q = pickFor(cur, free.length ? free : movable);
              if (!q) continue;
              prev[v] = { from: cur, user: q };
              queue.push(v);
            }
          }
          if (!endWeb) continue;
          let v = endWeb;
          while (prev[v]) {
            const { from, user } = prev[v];
            result[v] = result[v].filter((x => x !== user));
            const slot = result[from].findIndex(isPh);
            const mv = Object.assign({}, user, { _new: true });
            if (slot >= 0) result[from][slot] = mv; else result[from].push(mv);
            v = from;
          }
          result[endWeb] = result[endWeb].filter((x => !isPh(x)));
          result[endWeb].push({ id: endUser.id, username: endUser.username, secondary_team: null, assigned_by: me() && me().username || '', _new: true });
          pool = pool.filter((x => String(x.id) !== String(endUser.id)));
          stat.noAccess = Math.max(0, stat.noAccess - 1);
          changed = true;
          break;
        }
      }
    };
    swapPass();
    // รอบเก็บตก: คนที่ยังเหลือ (เพราะโควตาไปตกที่เว็บที่ไม่มีใครมีสิทธิ์) → ลงเว็บอื่นที่เขาทำได้และยังไม่ถึง "สูงสุด"
    let moved = true;
    while (pool.length && moved) {
      moved = false;
      for (const t of order) {
        const real = result[t].filter((x => !isPh(x))).length;
        if (real >= S.quota[t].target) continue;
        const cands = coupleFirst(pool.filter((u => canDo(u.id, t))), t, result, CG);
        if (!cands.length) continue;
        const u = pickFor(t, cands);
        const ago = daysAgo(u.id, t);
        if (ago === Infinity) stat.fresh++; else if (ago > gapFor(t)) stat.rotated++; else stat.repeated++;
        result[t].push({ id: u.id, username: u.username, secondary_team: null, assigned_by: me() && me().username || '', _new: true });
        pool = pool.filter((x => String(x.id) !== String(u.id)));
        moved = true;
        if (!pool.length) break;
      }
    }
    swapPass();
    // โหมด 1 คนหลายเว็บ: ช่องที่ยังขาด → วนให้คนเดิม (ถือเว็บน้อยสุดก่อน, ต้องมีสิทธิ์, ไม่ซ้ำในเว็บเดียวกัน)
    // โหมดกลุ่ม: เว็บที่ยังขาด → ให้คนที่อยู่เว็บอื่นในห้องเดียวกันดูแทน (ป้าย "ร่วมห้อง") เลือกคนที่ดูเว็บน้อยสุดก่อน
    if (useGroupCover()) {
      const heldOf = id => T.reduce(((a, t) => a + (result[t] || []).filter((x => !isPh(x) && String(x.id) === String(id))).length), 0);
      for (const t of T) {
        const g = groupOf(t);
        if (!g) continue;
        let guard = 0;
        while (guard++ < 10) {
          const real = result[t].filter((x => !isPh(x)));
          if (real.length >= S.quota[t].min) break;
          const inT = new Set(real.map((x => String(x.id))));
          const cands = [];
          g.forEach((w => { if (w === t) return; (result[w] || []).forEach((x => { if (!isPh(x) && !inT.has(String(x.id)) && !cands.some((c => String(c.id) === String(x.id)))) cands.push(x); })); }));
          if (!cands.length) break;
          const okc = cands.filter((c => !coupleBlocked(result, t, c.id, CG)));
          if (okc.length) cands.length = 0, Array.prototype.push.apply(cands, okc);
          // เดิมตัวเทียบนี้มองคนที่ "ไม่เคยทำเว็บนี้" คนละค่ากันแล้วแต่ว่าอยู่ซ้ายหรือขวา (1 กับ 1e9)
          // และไม่สนกฎเว้นซ้ำเลย · เปลี่ยนมาใช้ตัวเทียบกลางตัวเดียวกับรอบอื่น
          cands.sort(((a, b) => heldOf(a.id) - heldOf(b.id) || rotCmp(t)(a.id, b.id) || Math.random() - .5));
          const c = cands[0];
          const slot = result[t].findIndex(isPh);
          const entry = { id: c.id, username: c.username, secondary_team: null, assigned_by: me() && me().username || '', group_cover: true, _new: true };
          if (slot >= 0) result[t][slot] = entry; else result[t].push(entry);
          stat.noAccess = Math.max(0, stat.noAccess - 1);
          stat.cover = (stat.cover || 0) + 1;
        }
        if (result[t].filter((x => !isPh(x))).length >= S.quota[t].min) result[t] = result[t].filter((x => !isPh(x)));
      }
    }
    if (useMulti()) {
      const held = {};
      const countHeld = () => { Object.keys(held).forEach((k => delete held[k])); teams().forEach((t => (result[t] || []).forEach((x => { if (!isPh(x)) held[String(x.id)] = (held[String(x.id)] || 0) + 1; })))); };
      countHeld();
      let guard = 0;
      while (guard++ < 500) {
        let w = null, idx = -1;
        for (const t of order) { const i = (result[t] || []).findIndex(isPh); if (i >= 0) { w = t; idx = i; break; } }
        if (!w) break;
        const inWeb = new Set((result[w] || []).filter((x => !isPh(x))).map((x => String(x.id))));
        const cands = coupleFirst(S.active.filter((u => canDo(u.id, w) && !inWeb.has(String(u.id)))), w, result, CG);
        if (!cands.length) { result[w].splice(idx, 1); stat.noAccess = Math.max(0, stat.noAccess - 1); continue; }
        const minHeld = Math.min(...cands.map((u => held[String(u.id)] || 0)));
        const pick = pickFor(w, cands.filter((u => (held[String(u.id)] || 0) === minHeld)));
        result[w][idx] = { id: pick.id, username: pick.username, secondary_team: null, assigned_by: me() && me().username || '', _new: true };
        held[String(pick.id)] = (held[String(pick.id)] || 0) + 1;
        stat.noAccess = Math.max(0, stat.noAccess - 1);
      }
    }
    stat.locked = lockN;
    stat.coupleFixed = coupleRepair(result);
    stat.rotFixed = rotRepair(result);
    stat.coupleClash = coupleOn() ? coupleClashSet(result).size : 0;
    return { roster: result, stat: stat, spare: pool.length };
  }

  // ───── กล่อง "จัดหน้าที่หลัก" — 2 ขั้น ─────
  // ขั้น 1: กำหนดจำนวนคนต่อเว็บ (คำนวณให้ก่อน ปรับเองได้) → ขั้น 2: กดสุ่มรายชื่อ แล้วลาก/จิ้มย้ายได้ก่อนบันทึก
  let GB = null;

  // ย้าย 1 คนจากเว็บหนึ่งไปอีกเว็บ เลือกคนที่เหมาะกับเว็บปลายทางที่สุด (ตามการวนเว็บ)
  function gbMove(from, to) {
    const d = GB.roster;
    const cands = (d[from] || []).filter((x => !isPh(x) && x.id && canDo(x.id, to)));
    if (!cands.length) return false;
    const u = pickFor(to, cands) || cands[0];
    d[from] = (d[from] || []).filter((x => x !== u));
    (d[to] = d[to] || []).push(u);
    return true;
  }

  // จำนวนคนจริงของเว็บตอนนี้
  function gbCount(t) { return ((GB.roster || {})[t] || []).filter((x => !isPh(x))).length; }

  // คนที่มาทำงานวันนี้และมีสิทธิ์ทำเว็บนี้ได้ — ตั้งเกินนี้ไปก็ได้แค่ช่องว่าง "ขาด"
  function gbElig(t) { return (S.active || []).filter((u => canDo(u.id, t))).length; }

  // เว็บที่หัวหน้าปรับเองแล้ว = ล็อกไว้ ห้ามไปดึงคนออก/ยัดคนเข้า
  // ไม่งั้นพอตั้ง Jun88 = 10 แล้วไปกด + ที่เว็บอื่น มันจะวนกลับมาดึงจาก Jun88 อีก
  function gbPool(t, dir) {
    const T = teams();
    const can = v => v !== t && (dir > 0 ? gbCount(v) > 1 : true);
    // ล้นสุดเทียบกับที่ควรได้ก่อน (ตอนให้คน) · ขาดสุดก่อน (ตอนรับคน)
    const score = v => dir > 0 ? gbCount(v) - (GB.want[v] || 0) : (GB.want[v] || 0) - gbCount(v);
    const sortBy = (a, b) => score(b) - score(a);
    const free = T.filter((v => can(v) && !GB.touched[v])).sort(sortBy);
    const rest = T.filter((v => can(v) && GB.touched[v])).sort(sortBy);
    return free.concat(rest);   // เว็บที่ยังไม่ถูกปรับมาก่อน แตะเว็บที่ล็อกไว้เป็นทางเลือกสุดท้าย
  }

  // รับกี่เว็บแล้วต่อคน (โหมด 1 คนหลายเว็บ)
  function gbHeld() {
    const h = {};
    teams().forEach((v => (GB.roster[v] || []).forEach((x => { if (!isPh(x) && x.id) h[String(x.id)] = (h[String(x.id)] || 0) + 1; }))));
    return h;
  }

  // เพิ่มคนให้เว็บ t 1 คน
  function gbPlus(t) {
    // โหมด 1 คนหลายเว็บ: เพิ่มคนซ้อนเว็บได้เลย ไม่ต้องไปแย่งจากเว็บอื่น
    // (ผู้สอนมีไม่กี่คน ถ้าใช้วิธีย้าย ทุกเว็บเหลือคนเดียวแล้วจะกด + ไม่ขึ้น)
    if (useMulti()) {
      const held = gbHeld(), seen = {}, cands = [];
      ((GB.roster[t] || []).filter((x => !isPh(x) && x.id))).forEach((x => { seen[String(x.id)] = 1; }));
      const add = u => { const k = String(u && u.id); if (!u || !u.id || seen[k] || !canDo(u.id, t)) return; seen[k] = 1; cands.push(u); };
      teams().forEach((v => (GB.roster[v] || []).forEach((x => { if (!isPh(x)) add(x); }))));
      (S.active || []).forEach(add);            // คนที่ยังไม่ได้ลงเว็บไหนเลยก็เอามาได้
      if (!cands.length) return false;
      const minHeld = Math.min.apply(null, cands.map((x => held[String(x.id)] || 0)));
      const pool = cands.filter((x => (held[String(x.id)] || 0) === minHeld));   // คนที่รับน้อยสุดก่อน
      const u = pickFor(t, pool) || pool[0];
      const slot = (GB.roster[t] || []).findIndex(isPh);
      const entry = { id: u.id, username: u.username, secondary_team: null, assigned_by: me() && me().username || '', _new: true };
      if (slot >= 0) GB.roster[t][slot] = entry; else (GB.roster[t] = GB.roster[t] || []).push(entry);
      GB.touched[t] = 1; GB.want[t] = gbCount(t);
      return true;
    }
    // เดิม: ดึงจากเว็บแรกที่ให้ได้ เลือกคนดีสุด "ในเว็บนั้น" → ทุกคนในเว็บนั้นเพิ่งทำ t ก็ยังดึงมา
    // ใหม่: ดูทุกเว็บที่ให้ได้ (เว็บที่ยังไม่ถูกปรับก่อน) เอาคนที่ไม่ติดเว้นซ้ำของ t ก่อน
    // ไม่มีใครพ้นเลย → เอาคนที่ห่างจาก t นานสุด
    const pick = gbBestDonor(t);
    if (pick) { gbMoveUser(pick.v, t, pick.u); GB.touched[t] = 1; GB.want[t] = gbCount(t); return true; }
    return false;
  }

  function gbMoveUser(from, to, u) {
    GB.roster[from] = (GB.roster[from] || []).filter((x => x !== u));
    (GB.roster[to] = GB.roster[to] || []).push(u);
  }
  // หาคนจากเว็บอื่นมาใส่ t: ไล่ตามลำดับ gbPool (เว็บที่หัวหน้ายังไม่ได้ปรับก่อน) · กลุ่มที่ยังไม่ถูกปรับมีคนให้ได้ = ไม่แตะเว็บที่ปรับแล้ว
  function gbBestDonor(t) {
    const donors = gbPool(t, 1).map((v => ({ v: v, c: (GB.roster[v] || []).filter((x => !isPh(x) && x.id && canDo(x.id, t))) }))).filter((d => d.c.length));
    if (!donors.length) return null;
    const free = donors.filter((d => !GB.touched[d.v]));
    const group = free.length ? free : donors;
    const cmp = rotCmp(t);
    let best = null;
    for (const d of group) {
      const u = pickFor(t, d.c);
      if (!u) continue;
      if (!isRep(u.id, t)) return { v: d.v, u: u };            // คนแรกที่พ้นเว้นซ้ำ ตามลำดับเว็บที่ควรให้
      if (!best || cmp(u.id, best.u.id) < 0) best = { v: d.v, u: u };
    }
    return best;
  }

  // ลดคนของเว็บ t 1 คน
  function gbMinus(t) {
    if (gbCount(t) <= 1) return false;
    if (useMulti()) {
      // เอาคนที่รับหลายเว็บอยู่แล้วออกก่อน (เขายังมีเว็บอื่นอยู่) · เท่ากันเอาคนที่เพิ่งทำเว็บนี้ล่าสุด
      const held = gbHeld();
      const ago = x => { const a2 = daysAgo(x.id, t); return a2 === Infinity ? 1e9 : a2; };
      const victim = (GB.roster[t] || []).filter((x => !isPh(x) && x.id && (held[String(x.id)] || 0) > 1))
        .sort(((a2, b2) => (held[String(b2.id)] || 0) - (held[String(a2.id)] || 0) || ago(a2) - ago(b2)))[0];
      if (victim) {
        GB.roster[t] = (GB.roster[t] || []).filter((x => x !== victim));
        GB.touched[t] = 1; GB.want[t] = gbCount(t);
        return true;
      }
      // ไม่มีใครรับหลายเว็บ → ย้ายออกแบบปกติ
    }
    // ลดคนเว็บที่ตั้งเว้นซ้ำไว้: ย้ายคนที่ "เพิ่งทำ t" ออกก่อน (ล่าสุดก่อน) ถ้ามีเว็บรับเขาได้
    if (gapFor(t) > 0) {
      const reps = (GB.roster[t] || []).filter((x => !isPh(x) && x.id && !x.web_lock && isRep(x.id, t)))
        .sort(((a2, b2) => daysAgo(a2.id, t) - daysAgo(b2.id, t)));
      for (const x of reps) {
        const v = gbPool(t, -1).find((w => canDo(x.id, w)));
        if (v) { gbMoveUser(t, v, x); GB.touched[t] = 1; GB.want[t] = gbCount(t); return true; }
      }
    }
    for (const v of gbPool(t, -1)) if (gbMove(t, v)) { GB.touched[t] = 1; GB.want[t] = gbCount(t); return true; }
    return false;
  }

  function gbNote(m) { GB.msg = m || ''; const n = document.getElementById('gbNote'); if (n && m) n.textContent = m; }

  // ขั้นที่ 2: ปุ่ม + − (มีรายชื่อแล้ว = ย้ายคนจริง)
  window._gbStep = function(t, d) {
    if (!GB) return;                           // กล่องปิดไปแล้ว
    if (GB.step === 1) return window._gbWant(t, d);   // ขั้น 1 ยังไม่มีรายชื่อ ปรับแค่ตัวเลข
    if (!GB.roster) return;
    const ok = d > 0 ? gbPlus(t) : gbMinus(t);
    if (!ok) { return gbNote(d > 0
        ? (useMulti() ? `ไม่มีใครที่ทำ ${t} ได้เหลือแล้ว (ทุกคนที่มีสิทธิ์อยู่ใน ${t} หมดแล้ว)` : `ไม่มีใครจากเว็บอื่นที่ทำ ${t} ได้ — เว็บอื่นเหลือคนเดียวกันหมด`)
        : `${t} เหลือคนเดียวแล้ว ลดอีกไม่ได้`); }
    GB.msg = '';
    gbDraw();
  };

  // ขั้นที่ 1: ปรับ "จำนวนที่อยากได้" ของเว็บนั้นเว็บเดียว ไม่ไปหยิบ/ยัดให้เว็บอื่น
  // รวมแล้วต้องเท่ากับคนที่มาวันนี้ ถึงจะกด "สุ่มรายชื่อ" ได้
  function gbWantTotal() { return teams().reduce(((a, t) => a + (GB.want[t] || 0)), 0); }
  function gbNeed() { return Math.max((S.active || []).length, teams().length); }   // เว็บละ 1 คนเป็นอย่างน้อย
  function gbReady() { return useMulti() || GB.step !== 1 || gbWantTotal() === gbNeed(); }

  window._gbWant = function(t, d) {
    if (!GB || GB.step !== 1) return;
    const cur = GB.want[t] || 0;
    if (d > 0) {
      if (cur >= gbElig(t)) return gbNote(`มีคนที่ทำ ${t} ได้แค่ ${gbElig(t)} คน ตั้งมากกว่านี้จะเหลือเป็นช่องว่าง "ขาด"`);
      GB.want[t] = cur + 1;
    } else {
      if (cur <= 1) return gbNote(`${t} เหลือ 1 คนแล้ว ลดอีกไม่ได้`);
      GB.want[t] = cur - 1;
    }
    GB.touched[t] = 1; GB.msg = '';
    gbDraw();
  };

  function gbWantSame() { const v = teams().map((t => GB.want[t] || 0)); return v.length && v.every((x => x === v[0])) ? v[0] : null; }
  window._gbWantAll = function(d) {
    if (!GB || GB.step !== 1) return;
    const T = teams(), same = gbWantSame(), vals = T.map((t => GB.want[t] || 0));
    if (same === 1 && d < 0) return gbNote('ต่ำสุดเว็บละ 1 คน ลดอีกไม่ได้');
    const n = Math.max(1, (same !== null ? same : d > 0 ? Math.min.apply(null, vals) : Math.max.apply(null, vals)) + d);
    let capped = 0;
    T.forEach((t => { const v = Math.max(1, Math.min(n, gbElig(t))); if (v < n) capped++; GB.want[t] = v; GB.touched[t] = 1; }));
    GB.msg = capped ? `ตั้งทุกเว็บเป็น ${n} คน — ${capped} เว็บมีคนที่ทำได้ไม่ถึง จึงตั้งเท่าที่มี` : '';
    gbDraw();
  };

  // ───── ขั้นที่ 2: ย้ายชื่อด้วยมือ (ลาก หรือ จิ้มชื่อ) — แก้ในร่างเท่านั้น ยังไม่บันทึก ─────
  // to = '' → เอาออกจากเว็บ (ยังอยู่ในคนที่มาทำงาน แต่ไม่ได้ลงเว็บไหน)
  function gbPut(uid, from, to) {
    const d = GB.roster || {}, u = findUser(uid);
    if (!u) return 'ไม่พบชื่อนี้';
    if (to && !canDo(uid, to)) return `${u.username} ยังไม่ได้เปิดสิทธิ์เว็บ ${to} — เปิดที่ปุ่ม "สิทธิ์เว็บ" ก่อน`;
    if (to && (d[to] || []).some((x => !isPh(x) && String(x.id) === String(uid)))) return `${u.username} อยู่ ${to} อยู่แล้ว`;
    const rm = t => { const i = (d[t] || []).findIndex((x => !isPh(x) && String(x.id) === String(uid))); if (i >= 0) d[t].splice(i, 1); };
    if (useMulti() && from) rm(from); else teams().forEach(rm);
    if (to) {
      const ph = (d[to] || []).findIndex(isPh);
      const e = { id: u.id, username: u.username, secondary_team: null, assigned_by: me() && me().username || '', _new: true };
      if (ph >= 0) d[to][ph] = e; else (d[to] = d[to] || []).push(e);
    }
    [ from, to ].forEach((t => { if (t) { GB.want[t] = gbCount(t); GB.touched[t] = 1; } }));
    return '';
  }

  window._gbName = function(uid, from) { if (!GB || GB.step !== 2) return; GB.pick = { uid: String(uid), from: from || '' }; GB.msg = ''; gbDraw(); };
  window._gbPickClose = function() { if (!GB) return; GB.pick = null; gbDraw(); };
  window._gbPickTo = function(to) {
    if (!GB || !GB.pick) return;
    const p = GB.pick;
    GB.pick = null;
    gbNote(gbPut(p.uid, p.from, to || ''));
    gbDraw();
  };
  // เปลี่ยนสถานะเป็นไม่มาทำงาน: ปิดกล่องชั่วคราว → ใช้กล่องเดิมของระบบ (ลงตารางวันหยุดให้ด้วย) → เปิดกล่องกลับมา
  window._gbAway = function(uid) {
    if (!GB) return;
    const id = String(uid || (GB.pick && GB.pick.uid) || '');
    GB.pick = null;
    if (!id) return;
    GB.act = { kind: 'away', uid: id };
    Swal.close();
  };
  window._gbBack = function() { if (!GB) return; GB.pick = null; GB.act = { kind: 'back' }; Swal.close(); };

  // ลากชื่อในกล่อง — วางบนแถวเว็บ / แถบ "เอาออกจากเว็บ" / แถบ "ไม่มาทำงาน"
  function gbBindDrag(box) {
    if (!box || box._gbDrag) return;
    box._gbDrag = 1;
    let uid = null, from = '';
    const clear = () => box.querySelectorAll('.gb-hot').forEach((e => e.classList.remove('gb-hot')));
    box.addEventListener('dragstart', (e => {
      const el = e.target.closest && e.target.closest('[data-uid]');
      if (!el) return;
      uid = el.dataset.uid; from = el.dataset.from || '';
      el.classList.add('gb-drag');
      try { e.dataTransfer.setData('text/plain', uid); e.dataTransfer.effectAllowed = 'move'; } catch (err) {}
    }));
    box.addEventListener('dragend', (() => { box.querySelectorAll('.gb-drag').forEach((e => e.classList.remove('gb-drag'))); clear(); uid = null; }));
    box.addEventListener('dragover', (e => {
      if (!uid) return;
      const row = e.target.closest && e.target.closest('[data-drop]');
      if (!row) return;
      e.preventDefault();
      if (!row.classList.contains('gb-hot')) { clear(); row.classList.add('gb-hot'); }
    }));
    box.addEventListener('drop', (e => {
      const row = e.target.closest && e.target.closest('[data-drop]');
      if (!row || !uid) return;
      e.preventDefault();
      const to = row.dataset.drop, id = uid, f = from;
      clear(); uid = null;
      if (to === '__away__') return window._gbAway(id);
      if (to === f) return;
      gbNote(gbPut(id, f, to === '__off__' ? '' : to));
      gbDraw();
    }));
  }

  function gbDraw() {
    const box = document.getElementById('gbBox');
    if (!box || !GB) return;
    const T = teams(), st1 = GB.step === 1, d = GB.roster || {};
    const tot = st1 ? gbWantTotal() : T.reduce(((a, t) => a + gbCount(t)), 0);
    const need = gbNeed(), diff = tot - need, ready = gbReady();
    const clash = (!st1 && coupleOn()) ? coupleClashSet(d) : new Set();
    const placed = new Set();
    if (!st1) T.forEach((t => (d[t] || []).forEach((x => { if (!isPh(x) && x.id) placed.add(String(x.id)); }))));
    const spare = st1 ? [] : (S.active || []).filter((u => !placed.has(String(u.id))));
    const rows = T.map((t => {
      const list = st1 ? [] : (d[t] || []).filter((x => !isPh(x)));
      const ph = st1 ? Math.max(0, (GB.want[t] || 0) - gbElig(t)) : (d[t] || []).length - list.length;
      const n = st1 ? (GB.want[t] || 0) : list.length;
      const cells = st1
        ? `<span class="gb-elig">มีคนที่ทำเว็บนี้ได้ ${gbElig(t)} คน</span>`
        : (list.map((u => `<span class="gb-n${clash.has(t + '|' + String(u.id)) ? ' clash' : ''}" draggable="true" data-uid="${esc(String(u.id))}" data-from="${esc(t)}" onclick="_gbName('${esc(String(u.id))}','${esc(t)}')" title="จิ้มเพื่อย้าย หรือลากไปวางเว็บอื่น">${esc(u.username)}</span>`)).join('') || '<span class="gb-none">ยังไม่มีคน</span>');
      return `<div class="gb-row"${st1 ? '' : ` data-drop="${esc(t)}"`}>
            <div class="gb-w">${esc(t)}${GB.touched[t] ? (st1 ? '<em class="gb-pin" title="คุณปรับเว็บนี้เอง">ปรับเอง</em>' : '<em class="gb-pin" title="คุณปรับเว็บนี้เอง — จะไม่ไปดึงคนออกจากเว็บนี้">ล็อก</em>') : ''}</div>
            <div class="gb-q"><button type="button" onclick="_gbStep('${esc(t)}',-1)">−</button><b>${n}</b><button type="button" onclick="_gbStep('${esc(t)}',1)">+</button></div>
            <div class="gb-names">${cells}${ph ? `<span class="gb-ph">ขาด ${ph}</span>` : ''}</div>
          </div>`;
    })).join('');
    let pick = '';
    if (!st1 && GB.pick) {
      const u = findUser(GB.pick.uid);
      if (!u) GB.pick = null;
      else {
        const now = T.filter((t => (d[t] || []).some((x => !isPh(x) && String(x.id) === String(u.id)))));
        pick = `<div class="gb-pick">
          <div class="gb-pk-h"><b>${esc(u.username)}</b><span>${now.length ? 'ตอนนี้อยู่ ' + esc(now.join(' · ')) : 'ยังไม่ได้ลงเว็บ'}</span><button type="button" class="gb-x" onclick="_gbPickClose()">✕</button></div>
          ${histHtml(u.id)}<div class="gb-pk-g">${T.map((t => {
            const here = now.indexOf(t) >= 0, able = canDo(u.id, t);
            return `<button type="button" class="gb-pk-b${here ? ' here' : ''}${able ? '' : ' no'}"${able && !here ? ` onclick="_gbPickTo('${esc(t)}')"` : ' disabled'}>${esc(t)}${here ? '<em>อยู่นี่</em>' : able ? '' : '<em>ไม่มีสิทธิ์</em>'}</button>`;
          })).join('')}</div>
          <div class="gb-pk-f">${now.length ? `<button type="button" class="gb-pk-o" onclick="_gbPickTo('')">เอาออกจากเว็บ (ยังไม่ลงที่ไหน)</button>` : ''}<button type="button" class="gb-pk-o danger" onclick="_gbAway('${esc(String(u.id))}')">วันนี้ไม่มาทำงาน (หยุด · ลา · ขาด)</button></div>
        </div>`;
      }
    }
    const oldRows = box.querySelector('.gb-rows'), keepTop = oldRows ? oldRows.scrollTop : 0;
    const same = st1 ? gbWantSame() : null;
    box.innerHTML = `
      <div class="gb-top">
        <span>คนมาวันนี้ <b>${S.active.length}</b> คน</span>
        <span class="gb-sum${useMulti() || (st1 ? ready : tot === S.active.length) ? '' : ' warn'}">${useMulti() ? `ช่องทั้งหมด ${tot} ช่อง` : st1 ? `ตั้งไว้ ${tot}/${need}` : `ลงเว็บแล้ว ${tot}/${S.active.length}`}</span>
        ${GB.from ? `<span class="gb-src">คำนวณจากตารางจริง ${GB.from} วันหลังสุด</span>` : '<span class="gb-src">ยังไม่มีตารางย้อนหลัง — แบ่งเท่า ๆ กัน</span>'}
        ${st1 ? `<span class="gb-all">ตั้งทุกเว็บ เว็บละ<span class="gb-q"><button type="button" onclick="_gbWantAll(-1)">−</button><b>${same === null ? '–' : same}</b><button type="button" onclick="_gbWantAll(1)">+</button></span>คน</span>${typeof window.rsRefWantHtml === 'function' ? window.rsRefWantHtml() : ''}` : ''}
      </div>
      ${pick}
      <div class="gb-rows">${rows}</div>
      ${st1 && !useMulti() && !ready ? `<div class="gb-warn">${diff > 0
        ? `ตั้งไว้เกินมา <b>${diff} คน</b> — ลดเว็บไหนก็ได้อีก ${diff} คน ถึงจะกด "สุ่มรายชื่อ" ได้`
        : `ยังขาดอีก <b>${-diff} คน</b> — เพิ่มให้เว็บไหนก็ได้อีก ${-diff} คน ถึงจะกด "สุ่มรายชื่อ" ได้`}</div>` : ''}
      ${st1 && !useMulti() && ready && need > S.active.length ? `<div class="gb-warn">วันนี้มีคนมา ${S.active.length} คน แต่เปิดใช้ ${T.length} เว็บ (เว็บละ 1 คนเป็นอย่างน้อย) — จะเหลือช่องว่าง ${need - S.active.length} ช่อง · ปิดเว็บที่ไม่ใช้ได้ที่ปุ่ม "เว็บที่ใช้"</div>` : ''}
      ${!st1 && spare.length ? `<div class="gb-warn">${spare.length} คนยังไม่ได้ลงเว็บ: ${spare.slice(0, 8).map((u => `<span class="gb-n free" draggable="true" data-uid="${esc(String(u.id))}" data-from="" onclick="_gbName('${esc(String(u.id))}','')">${esc(u.username)}</span>`)).join('')}${spare.length > 8 ? ' …' : ''} — ลากไปวางเว็บที่ต้องการได้</div>` : ''}
      ${!st1 && GB.stat && GB.stat.coupleClash ? `<div class="gb-warn">คู่อยู่ด้วยกัน ${GB.stat.coupleClash / 2} คู่ (คนไม่พอให้แยก) — ชื่อสีแดง</div>` : ''}
      ${st1 ? '' : `<div class="gb-zones"><div class="gb-zone" data-drop="__off__"><span class="material-icons">logout</span>ลากมาที่นี่ = เอาออกจากเว็บ</div><div class="gb-zone away" data-drop="__away__"><span class="material-icons">event_busy</span>ลากมาที่นี่ = วันนี้ไม่มาทำงาน</div></div>`}
      <div class="gb-note" id="gbNote">${esc(GB.msg || (st1
        ? 'กด + − ตั้งจำนวนคนที่ต้องการต่อเว็บ (ปรับเว็บไหนก็ขยับแค่เว็บนั้น) · รวมให้เท่ากับคนที่มาแล้วกด "สุ่มรายชื่อ"'
        : 'จิ้มชื่อเพื่อย้าย หรือลากชื่อไปวางเว็บอื่น · ลากลงแถบล่างเพื่อเอาออก/เปลี่ยนเป็นไม่มาทำงาน'))}</div>
      ${st1 ? '' : '<div class="gb-back"><button type="button" onclick="_gbBack()">← กลับไปแก้จำนวนคน</button></div>'}`;
    const newRows = box.querySelector('.gb-rows');
    if (newRows && keepTop) newRows.scrollTop = keepTop;
    box.dataset.ready = ready ? '1' : '0';
    // ตั้งจำนวนไม่ครบ = กด "สุ่มรายชื่อ" ไม่ได้
    try {
      const b = (typeof Swal !== 'undefined' && Swal.getConfirmButton) ? Swal.getConfirmButton() : null;
      if (b) {
        b.disabled = !ready;
        b.style.opacity = ready ? '' : '.45';
        b.style.cursor = ready ? '' : 'not-allowed';
        b.title = ready ? '' : `ตั้งจำนวนให้รวมเท่ากับ ${gbNeed()} คนก่อน`;
      }
    } catch (e) {}
  }

  // สร้างบรรทัดสรุปของร่าง (โชว์เหนือตาราง)
  function genSummary(stat, spare, roster) {
    const parts = [ '<b>ร่างใหม่</b>' ];
    parts.push(`ใหม่ ${stat.fresh} · วนครบ ${stat.rotated}` + (stat.repeated ? ` · <span style="color:var(--k-amber-tx)">ซ้ำ ${stat.repeated}</span>` : ''));
    if (stat.noAccess) parts.push(`<span style="color:var(--k-red-tx)">ขาด ${stat.noAccess} ช่อง (ไม่มีคนมีสิทธิ์)</span>`);
    if (spare) parts.push(`<span style="color:var(--k-amber-tx)">${spare} คนยังไม่ได้ลงเว็บ (ทุกเว็บที่เขาทำได้เต็ม "สูงสุด" แล้ว)</span>`);
    const T = teams();
    const noAccess = (S.active || []).filter((u => !T.some((t => canDo(u.id, t)))));
    if (noAccess.length) parts.push(`<span title="${esc(noAccess.map((u => u.username)).join(', '))}">${noAccess.length} คนไม่มีสิทธิ์เว็บใดเลย</span>`);
    // คนที่ต้องยอมให้ทำเว็บเดิมซ้ำทั้งที่ยังไม่พ้นกำหนดเว้นซ้ำ — บอกไว้จะได้ไม่งงว่าทำไมมีจุดส้ม
    let rep = 0;
    T.forEach((t => (roster[t] || []).forEach((x => {
      if (isPh(x) || !x.id) return;
      if (lockedWebOf(x.id) === t) return;   // ถูกล็อกไว้เว็บนี้ = ตั้งใจให้ซ้ำ ไม่ใช่คนไม่พอ
      const a2 = daysAgo(x.id, t);
      if (a2 !== Infinity && a2 <= gapFor(t)) rep++;
    }))));
    if (rep && maxGap()) parts.push(`<span style="color:#fbbf24" title="คนที่ยังไม่พ้นกำหนดเว้นซ้ำ (นับวันทำงาน) แต่ไม่มีคนอื่นให้เลือกแล้ว">ต้องยอมให้ซ้ำ ${rep} คน (คนที่ยังไม่ติดเว้นซ้ำมีไม่พอ)</span>`);
    if (stat.coupleClash) parts.push(`<span style="color:var(--k-red-tx)">คู่อยู่ด้วยกัน ${stat.coupleClash / 2} คู่ (คนไม่พอให้แยก) — ดูป้ายแดงในตาราง</span>`);
    return parts.join(' · ');
  }

  // สุ่มหน้าที่พิเศษให้เลยตอนจัด (ไม่ต้องรอบันทึก) — เติมเฉพาะที่ยังว่าง คนที่จัดไว้แล้วอยู่ที่เดิม
  async function genSpecial() {
    const tb = currentTab();
    if (!(tb && tb.special !== false && tb.specialAuto !== false && typeof window.rsImpRandom === 'function')) return;
    try { await window.rsImpRandom({ fresh: false, silent: true }); } catch (e) { console.warn('[roster] special on generate', e); }
    render();
  }

  // สุ่มรายชื่อตามจำนวนที่ตั้งไว้ในกล่อง (ขั้น 1 → ขั้น 2 และปุ่ม "สุ่มใหม่")
  async function gbRoll() {
    if (!GB) return;
    // โควตาของ "วันนี้" เท่านั้น — ไม่เขียนทับค่ากลางของกะ (ตั้ง 24 วันหนึ่งแล้ววันอื่นขึ้น "ขาด" เต็มไปหมด)
    teams().forEach((t => { const n = Math.max(1, GB.want[t] || 1); S.quota[t] = { min: n, target: n }; }));
    const { roster, stat, spare } = buildRoster(false);
    roster._key = rosterKey();
    roster._summary = genSummary(stat, spare, roster);
    GB.roster = roster; GB.stat = stat; GB.spare = spare;
    GB.touched = {}; GB.pick = null; GB.msg = ''; GB.step = 2;
    S.draft = roster;
    teams().forEach((t => { GB.want[t] = gbCount(t); }));
    render();
    await genSpecial();
    gbDraw();
  }
  window._gbReroll = gbRoll;

  async function genPickBox() {
    if (!GB) return false;
    const st1 = GB.step === 1;
    const r = await Swal.fire({
      title: st1 ? 'จัดหน้าที่หลัก — กำหนดจำนวนคน' : 'จัดหน้าที่หลัก — ตรวจรายชื่อ', width: 720,
      html: '<div id="gbBox" class="gb"></div>',
      showCancelButton: true, showDenyButton: !st1,
      confirmButtonText: st1 ? 'สุ่มรายชื่อ' : 'บันทึกเลย', denyButtonText: 'สุ่มใหม่', cancelButtonText: 'ยกเลิก',
      confirmButtonColor: st1 ? '#b8901f' : '#16a34a', denyButtonColor: '#b8901f',
      didOpen: () => { gbBindDrag(document.getElementById('gbBox')); gbDraw(); }
    });
    if (!GB) return false;
    // กดปุ่มในกล่องที่ต้องปิดกล่องก่อน (เปลี่ยนสถานะ / ย้อนกลับไปแก้จำนวน) แล้วเปิดกล่องกลับมา
    if (GB.act) {
      const a = GB.act; GB.act = null;
      if (a.kind === 'back') { GB.step = 1; GB.msg = ''; }
      else if (a.kind === 'away') {
        const u = findUser(a.uid), nm = u ? u.username : '';
        await window.rosterMarkAbsent(a.uid);
        if (!GB) return false;
        GB.roster = S.draft || GB.roster;
        teams().forEach((t => { GB.want[t] = gbCount(t); }));
        GB.msg = (S.leaves && S.leaves.has(String(a.uid))) ? `${nm} → ไม่มาทำงานวันนี้แล้ว · เอาชื่อออกจากเว็บให้แล้ว (กด + เพื่อหาคนแทน)` : '';
      }
      return await genPickBox();
    }
    if (r.isDenied) { await gbRoll(); return await genPickBox(); }
    if (r.isConfirmed && GB.step === 1) {
      if (!gbReady()) { GB.msg = `ตั้งจำนวนให้รวมเท่ากับ ${gbNeed()} คนก่อน (ตอนนี้ ${gbWantTotal()} คน)`; return await genPickBox(); }
      await gbRoll(); return await genPickBox();
    }
    return !!r.isConfirmed;
  }

  // opts.autoQuota = false → ใช้จำนวนที่ตั้งไว้เดิม ไม่คำนวณใหม่
  // opts.box = false → สร้างร่างแล้วจบ ไม่เปิดกล่อง (ร่างค้างไว้ให้เรียกบันทึกเอง)
  window.rosterGenerate = async function(opts) {
    opts = opts || {};
    if (!window.rosterIsAdmin()) return Swal.fire('ไม่มีสิทธิ์', 'เฉพาะผู้จัดเวรของแท็บนี้เท่านั้น', 'warning');
    if (S.loading) return;
    if (!S.active.length) return Swal.fire('ไม่มีคน', `ไม่มีพนักงาน ${S.dept} มาทำงานในกะนี้ (เช็คกะ/วันลา)`, 'error');
    const T = teams();
    const noAccess = S.active.filter((u => !T.some((t => canDo(u.id, t)))));
    if (noAccess.length === S.active.length) return Swal.fire('ยังไม่ได้ตั้งสิทธิ์เว็บ', 'ไม่มีใครมีสิทธิ์ทำเว็บไหนเลย กด "สิทธิ์เว็บ" เพื่อตั้งค่าก่อน', 'warning');
    if (current() && !S.draft) {
      const ok = await Swal.fire({ icon: 'question', title: 'จัดหน้าที่หลักใหม่ทั้งหมด?', text: 'จัดใหม่แล้วจะมีกล่องให้ตรวจก่อน ยังกดยกเลิกได้', showCancelButton: true, confirmButtonText: 'จัดใหม่', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#b8901f' });
      if (!ok.isConfirmed) return;
    }
    if (!S.rotation) await loadRotation();
    // จำค่าเดิมไว้ เผื่อกดยกเลิก จะได้ไม่ค้างตัวเลขที่คำนวณใหม่
    const prevQ = {};
    T.forEach((t => { if (S.quota[t]) prevQ[t] = { min: S.quota[t].min, target: S.quota[t].target }; }));
    // คำนวณจำนวนคนต่อเว็บให้เองทุกครั้ง (ยังไม่บันทึก รอกดบันทึกในกล่อง)
    const auto = opts.autoQuota === false ? null : await window.rosterAutoQuota({ save: false });
    if (opts.box === false) {
      const { roster, stat, spare } = buildRoster(false);
      roster._key = rosterKey();
      roster._summary = genSummary(stat, spare, roster);
      S.draft = roster;
      render();
      await genSpecial();
      return;
    }
    GB = { step: 1, roster: null, stat: null, spare: 0, want: {}, base: {}, touched: {}, pick: null, act: null, msg: '', from: auto ? auto.from : 0 };
    T.forEach((t => { const n = Math.max(1, ((S.quota[t] || {}).target) || 1); GB.want[t] = n; GB.base[t] = n; }));
    let go = false, made = false;
    try { go = await genPickBox(); made = !!(GB && GB.roster); }
    finally { GB = null; }   // พังกลางทางก็ต้องปลดล็อก ไม่งั้น autosave ถูกปิดค้างทั้งหน้า
    if (go && made && S.draft) {
      // ไม่เขียนทับค่ากลางของทั้งกะ — ตัวเลขที่ปรับเป็นของวันนั้นเท่านั้น
      T.forEach((t => { const n = (S.draft[t] || []).filter((x => !isPh(x))).length; S.quota[t] = { min: Math.max(1, n), target: Math.max(1, n) }; }));
      if (useSecondary()) { buildSecondary(S.draft); S.draft._secAssigned = true; }
      await window.rosterSaveDraft({ silent: false });
    } else {
      // ยกเลิก = เหมือนไม่เคยกดจัด ตารางกลับไปเป็นของที่บันทึกไว้ และตัวเลขกลับเป็นค่าเดิม
      S.draft = null;
      T.forEach((t => { if (prevQ[t]) S.quota[t] = prevQ[t]; }));
      render();
    }
  };

  // ---------------------------------------------------------------- หน้าที่รอง: ให้แต่ละคนไปช่วยเว็บอื่นอีก 1 เว็บ
  // กฎ (ยังไม่รวมเรื่องเวลาพักชน): มีสิทธิ์เว็บนั้น · ไม่ใช่เว็บหลักตัวเอง · เว็บนั้นมีคนประจำ · ไม่เพิ่งทำเว็บนั้นในช่วงเว้นซ้ำ
  // รอบ 1 เติมเว็บที่ยังไม่มีคนช่วยให้ครบก่อน → รอบ 2 กระจายคนที่เหลือไปเว็บที่มีคนช่วยน้อยสุด
  function buildSecondary(roster) {
    const T = teams();
    const people = [], byId = {};
    T.forEach((t => (roster[t] || []).forEach((u => {
      if (isPh(u) || !u.id) return;
      const k = String(u.id);
      if (byId[k]) { byId[k].mains.push(t); byId[k].rows.push(u); return; }   // 1 คนหลายเว็บ = คนเดียว
      byId[k] = { u: u, primary: t, mains: [ t ], rows: [ u ] };
      people.push(byId[k]);
    }))));
    const setSec = (p, t) => { p.rows.forEach((r => { r.secondary_team = t; })); };
    const hasPrimary = t => (roster[t] || []).some((u => !isPh(u)));
    const helpersOf = t => people.filter((p => p.u.secondary_team === t)).length;
    const breakClash = (p, t) => {
      const mine = (S.breaks || {})[p.u.username] || [];
      if (!mine.length) return false;
      return (roster[t] || []).some((u => !isPh(u) && ((S.breaks || {})[u.username] || []).some((sl => mine.includes(sl)))));
    };
    const ok = (p, t) => !p.mains.includes(t) && hasPrimary(t) && canDo(p.u.id, t) && !isRep(p.u.id, t) && !breakClash(p, t);
    const flex = p => (S.access[String(p.u.id)] || []).length;
    const stat = { phase1: 0, phase2: 0, none: [] };
    // รอบ 1
    T.filter((t => hasPrimary(t) && helpersOf(t) === 0)).sort((() => Math.random() - .5)).forEach((t => {
      const cands = people.filter((p => !p.u.secondary_team && ok(p, t)));
      if (!cands.length) return;
      cands.sort(((a, b) => { const fa = flex(a), fb = flex(b); if (fa !== fb) return fa - fb; const da = daysAgo(a.u.id, t), db = daysAgo(b.u.id, t); if (da !== db) { if (da === Infinity) return -1; if (db === Infinity) return 1; return db - da; } return Math.random() - .5; }));
      setSec(cands[0], t); stat.phase1++;
    }));
    // รอบ 2
    people.filter((p => !p.u.secondary_team)).sort((() => Math.random() - .5)).forEach((p => {
      const valid = T.filter((t => ok(p, t)));
      if (!valid.length) { stat.none.push(p.u.username); return; }
      valid.sort(((a, b) => { const ca = helpersOf(a), cb = helpersOf(b); if (ca !== cb) return ca - cb; const da = daysAgo(p.u.id, a), db = daysAgo(p.u.id, b); if (da !== db) { if (da === Infinity) return -1; if (db === Infinity) return 1; return db - da; } return Math.random() - .5; }));
      setSec(p, valid[0]); stat.phase2++;
    }));
    return stat;
  }

  window.rosterSetSecondary = async function(uid) {
    if (!window.rosterIsAdmin()) return;
    if (!useSecondary()) return Swal.fire('แท็บนี้ปิดหน้าที่รองอยู่', 'เปิดได้ที่ ตั้งค่า → ตัวเลือกการสุ่ม → ใช้หน้าที่รอง', 'info');
    const u = findUser(uid);
    if (!u) return;
    const ro = S.saved || {};
    const multi = secMultiOn();
    const mains = teamsOfUser(ro, uid);
    const primary = teamOfUser(ro, uid);
    const now = supsOfUser(ro, uid).filter((w => !mains.includes(w)));
    const T = teams();
    let pickedSet = now.slice();
    const list = T.map((t => {
      const members = (ro[t] || []).filter((x => !isPh(x)));
      return teamCard(t, { ok: canDo(uid, t), ago: daysAgo(uid, t), main: mains.includes(t), sec: now.includes(t), count: members.length, max: 0, names: members.map((x => x.username)) });
    })).join('');
    const head = `<div style="font-size:15px;font-weight:900">หน้าที่รองของ ${esc(u.username)}</div><div style="font-size:11.5px;font-weight:700;color:var(--k-mute);margin-top:2px">หลัก ${esc(mains.length ? mains.join(' · ') : (primary || '-'))}${now.length ? ' · รองตอนนี้ ' + esc(now.join(' · ')) : ''}${multi ? ' · เลือกได้หลายเว็บ' : ''}</div>`;
    const r = await Swal.fire({
      title: head,
      html: `<div class="${PICK_CSS} sec">${list}</div><button type="button" data-t="" class="rs-pick rs-wide soft">ลบหน้าที่รองทั้งหมด</button>`,
      background: '#0b1120', showConfirmButton: multi, confirmButtonText: 'บันทึก', confirmButtonColor: '#16a34a', showCancelButton: true, cancelButtonText: multi ? 'ยกเลิก' : 'ปิด', cancelButtonColor: '#475569',
      customClass: { popup: 'rounded-3xl border border-slate-700' },
      didOpen: (el) => {
        const paint = () => el.querySelectorAll('.rs-pick[data-t]').forEach((b => { if (b.dataset.t) b.classList.toggle('cur', pickedSet.includes(b.dataset.t)); }));
        el.querySelectorAll('.rs-pick').forEach((b => b.addEventListener('click', (() => {
          const t = b.dataset.t;
          if (!multi) return Swal.close({ isConfirmed: true, value: t ? [ t ] : [] });
          if (!t) { pickedSet = []; return paint(); }
          pickedSet = pickedSet.includes(t) ? pickedSet.filter((x => x !== t)) : pickedSet.concat([ t ]);
          paint();
        }))));
        paint();
      },
      preConfirm: () => pickedSet
    });
    if (!r || !r.isConfirmed) return;
    const picked = (Array.isArray(r.value) ? r.value : []).filter((t => canDo(uid, t) && !mains.includes(t)));
    if (picked.slice().sort().join('|') === now.slice().sort().join('|')) return;
    try {
      Swal.fire({ title: 'กำลังบันทึก...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
      await window.rsSupsSave(uid, picked, `${u.username}: รอง → ${picked.join(' · ') || '-'}`);
      Swal.fire({ icon: 'success', title: 'บันทึกแล้ว', timer: 900, showConfirmButton: false });
    } catch (e) { Swal.fire('บันทึกไม่สำเร็จ', e.message || String(e), 'error'); }
  };

  // ───── กล่องย้ายเวลาพักให้พนักงาน (ตอนตารางใหม่ทำให้พักชนกัน) ─────
  // หน้าตาเหมือนตารางรอบในหน้าลงเวลาพัก กดเลือกรอบได้เลย
  // รอบที่กดได้ผ่านกฎเดียวกับตอนพนักงานลงเอง · รอบที่กดไม่ได้บอกเหตุผล
  let BFX = null;   // สถานะกล่องที่เปิดอยู่

  function breakSlotsAll() {
    const out = [];
    const all = window.SHIFT_GROUPS_ALL || {};
    const dep = window.normDept ? window.normDept(S.dept) : S.dept;
    const val = (all[dep] || all[S.dept] || {})[S.shift];
    const arr = Array.isArray(val) ? val : [].concat(...Object.values(val || {}));
    (arr || []).forEach((sl => { if (sl && out.indexOf(sl) < 0) out.push(sl); }));
    (S._bkRows || []).forEach((b => { if (b.time_slot && out.indexOf(b.time_slot) < 0) out.push(b.time_slot); }));
    const toM = x => { const m = /^(\d{1,2}):(\d{2})/.exec(x); return m ? +m[1] * 60 + +m[2] : 9999; };
    return out.sort(((a, b) => toM(a) - toM(b)));
  }

  // รายการลงเวลาพัก หลังใส่การย้ายที่ยังไม่ได้กดยืนยันลงไปแล้ว
  function bfxRows() {
    return (S._bkRows || []).map((r => BFX.pending[r.id] ? Object.assign({}, r, { time_slot: BFX.pending[r.id] }) : r));
  }

  // จุดที่ยังชนอยู่ — ใช้ตรรกะเดียวกับตอนกดบันทึก กล่องกับด่านบันทึกจะได้ตรงกันเสมอ
  function bfxClashes() {
    const rows = bfxRows(), bySlot = {};
    rows.forEach((r => { if (r.staff_name && r.time_slot) (bySlot[r.time_slot] = bySlot[r.time_slot] || []).push({ staff_name: r.staff_name }); }));
    const seen = {}, out = [];
    const cv = BFX.cov;
    Object.keys(bySlot).sort().forEach((sl => {
      bySlot[sl].forEach((b => {
        // ชั้นที่ 1 โควตาแยกบทบาท (หลักเทียบหลัก / รองเทียบรอง)
        const pr = window.checkPairRule(b.staff_name, BFX.pm, bySlot[sl]);
        pr.problems.forEach((pb => {
          const k = sl + '|' + pb.team + '|' + pb.kind;
          if (seen[k]) return;
          seen[k] = 1;
          out.push({ slot: sl, team: pb.team, kind: pb.kind, cap: pb.cap, names: pb.names.concat([ b.staff_name ]).sort() });
        }));
        // ชั้นที่ 2 โควตารวมทั้งเว็บ (หลัก+รอง ต้องเหลือคนเฝ้าพอ) — ต้องเห็นด้วย ไม่งั้นกล่องจะกลายเป็นทางตัน
        if (cv && typeof window.checkCoverage === 'function') {
          window.checkCoverage(b.staff_name, cv, bySlot[sl]).problems.forEach((pb => {
            const k = sl + '|' + pb.team + '|cover';
            if (seen[k]) return;
            seen[k] = 1;
            const mine = cv.combinedOf[b.staff_name] || [];
            const mates = bySlot[sl].map((x => x.staff_name)).filter((n => n && (cv.combinedOf[n] || []).some((w => mine.indexOf(w) >= 0))));
            out.push({ slot: sl, team: pb.team, kind: 'cover', cap: pb.cap, names: [ ...new Set(mates) ].sort() });
          }));
        }
      }));
    }));
    return out;
  }

  // รอบนี้คนนี้ย้ายไปได้ไหม — ถ้าไม่ได้บอกเหตุผลสั้น ๆ
  function bfxSlot(name, rowId, slot) {
    const rows = bfxRows();
    const others = rows.filter((r => String(r.id) !== String(rowId)));
    const mine = others.filter((r => r.staff_name === name));
    if (mine.some((b => b.time_slot === slot))) return { ok: false, why: 'ลงไว้แล้ว' };
    const gapMin = typeof window.getBreakGapMin === 'function' ? window.getBreakGapMin() : 0;
    if (mine.some((b => window.isSlotTooClose(b.time_slot, slot, gapMin)))) return { ok: false, why: 'ติดรอบตัวเอง' };
    if (typeof window.bsrCheckBooking === 'function') {
      const bk = window.bsrCheckBooking(S.date, S.shift, slot, mine);
      if (!bk.ok) return { ok: false, why: /ก่อนรอบเริ่ม/.test(bk.msg || '') ? 'เลยเวลาจอง' : (bk.msg || 'จองไม่ได้').slice(0, 22) };
    }
    const slotB = others.filter((r => r.time_slot === slot));
    const pr = window.checkPairRule(name, BFX.pm, slotB);
    if (!pr.ok) {
      const who = (pr.problems[0] && pr.problems[0].names || []).join(', ');
      return { ok: false, why: 'เต็ม' + (who ? ' · ' + who : '') };
    }
    if (BFX.cov && typeof window.checkCoverage === 'function') {
      const c = window.checkCoverage(name, BFX.cov, slotB);
      if (!c.ok) return { ok: false, why: 'เว็บไม่มีคนเฝ้า' };
      return { ok: true, free: c.canLeave === Infinity ? null : c.canLeave };
    }
    return { ok: true, free: null };
  }

  // เพื่อนร่วมเว็บที่ลงเวลาพักไว้ — ไว้กดสลับไปย้ายของคนอื่นแทน
  function bfxMates(name) {
    const my = [];
    teams().forEach((t => { if ((BFX.clean[t] || []).some((u => !isPh(u) && u.username === name))) my.push(t); }));
    const out = [];
    teams().forEach((t => {
      if (my.indexOf(t) < 0) return;
      (BFX.clean[t] || []).forEach((u => {
        if (isPh(u) || !u.username || u.username === name) return;
        if (out.indexOf(u.username) < 0 && bfxRows().some((r => r.staff_name === u.username))) out.push(u.username);
      }));
    }));
    return out;
  }

  window._bfxPick = function(who, rowId) { BFX.who = who; BFX.row = rowId == null ? null : String(rowId); bfxDraw(); };
  window._bfxGo = function(slot) {
    const r = (S._bkRows || []).find((x => String(x.id) === String(BFX.row)));
    if (!r) return;
    if (BFX.pending[r.id] === slot) delete BFX.pending[r.id]; else BFX.pending[r.id] = slot;
    bfxDraw();
  };
  window._bfxUndo = function(rowId) { delete BFX.pending[rowId]; bfxDraw(); };

  function bfxDraw() {
    const box = document.getElementById('bfxBox');
    if (!box) return;
    const rows = bfxRows();
    const clash = bfxClashes();
    const people = [];
    clash.forEach((c => c.names.forEach((n => { if (people.indexOf(n) < 0) people.push(n); }))));
    Object.keys(BFX.pending).forEach((id => {
      const r = (S._bkRows || []).find((x => String(x.id) === String(id)));
      if (r && people.indexOf(r.staff_name) < 0) people.push(r.staff_name);
    }));
    if (BFX.who && people.indexOf(BFX.who) < 0) people.push(BFX.who);
    if (!BFX.who || people.indexOf(BFX.who) < 0) BFX.who = people[0] || '';
    const myRows = (S._bkRows || []).filter((r => r.staff_name === BFX.who));
    if (!BFX.row || !myRows.some((r => String(r.id) === BFX.row))) {
      const hit = myRows.find((r => clash.some((c => c.slot === (BFX.pending[r.id] || r.time_slot) && c.names.indexOf(BFX.who) >= 0))));
      BFX.row = String((hit || myRows[0] || {}).id || '');
    }
    const slots = breakSlotsAll();
    const stat = {};
    slots.forEach((sl => { stat[sl] = bfxSlot(BFX.who, BFX.row, sl); }));
    const anyFree = slots.some((sl => stat[sl].ok));
    const curSlot = BFX.pending[BFX.row] || (myRows.find((r => String(r.id) === BFX.row)) || {}).time_slot || '';
    const mates = bfxMates(BFX.who).filter((m => people.indexOf(m) < 0));
    const moves = Object.keys(BFX.pending).map((id => {
      const r = (S._bkRows || []).find((x => String(x.id) === String(id)));
      return r ? { id: id, name: r.staff_name, from: r.time_slot, to: BFX.pending[id] } : null;
    })).filter(Boolean);

    box.innerHTML = `
      ${clash.length ? clash.map((c => `<div class="bfx-warn">⚠️ <b>${esc(c.slot)}</b> — ${c.kind === 'primary' ? 'หลัก' : c.kind === 'cover' ? 'คนเฝ้า' : 'รอง'}ของ <b>${esc(c.team)}</b> พักพร้อมกันได้ ${c.cap} แต่มี ${c.names.length} (${esc(c.names.join(', '))})</div>`)).join('')
        : '<div class="bfx-ok">✅ ไม่มีรอบไหนชนแล้ว — กดยืนยันได้เลย</div>'}

      <div class="bfx-lb">เลือกคนที่จะย้าย</div>
      <div class="bfx-chips">
        ${people.map((n => `<button type="button" class="bfx-chip ${n === BFX.who ? 'on' : ''}" onclick="_bfxPick('${esc(n)}')">${esc(n)}${clash.some((c => c.names.indexOf(n) >= 0)) ? ' ⚠️' : ''}</button>`)).join('')}
        ${mates.length ? `<span class="bfx-or">หรือย้ายเพื่อนในเว็บ:</span>` + mates.map((n => `<button type="button" class="bfx-chip alt" onclick="_bfxPick('${esc(n)}')">${esc(n)}</button>`)).join('') : ''}
      </div>

      <div class="bfx-lb">รอบที่ ${esc(BFX.who)} ลงไว้ — กดเลือกรอบที่จะย้าย</div>
      <div class="bfx-chips">
        ${myRows.map((r => {
          const now = BFX.pending[r.id] || r.time_slot;
          const bad = clash.some((c => c.slot === now && c.names.indexOf(BFX.who) >= 0));
          return `<button type="button" class="bfx-chip ${String(r.id) === BFX.row ? 'on' : ''} ${bad ? 'bad' : ''}" onclick="_bfxPick('${esc(BFX.who)}',${r.id})">${esc(now)}${bad ? ' ⚠️ชน' : ''}${BFX.pending[r.id] ? ' ✎' : ''}</button>`;
        })).join('') || '<span class="bfx-or">ไม่ได้ลงเวลาพักไว้</span>'}
      </div>

      <div class="bfx-lb">ย้าย <b style="color:var(--k-tx)">${esc(curSlot)}</b> ไปรอบไหน</div>
      ${anyFree ? '' : `<div class="bfx-none">ไม่มีรอบว่างสำหรับ ${esc(BFX.who)} เลย — กดชื่อคนอื่นด้านบนเพื่อย้ายของเขาแทน</div>`}
      <div class="bfx-grid">
        ${slots.map((sl => {
          const st = stat[sl], picked = BFX.pending[BFX.row] === sl, cur = sl === curSlot && !BFX.pending[BFX.row];
          const sub = cur ? 'รอบปัจจุบัน' : picked ? 'เลือกไว้' : st.ok ? (st.free === null ? 'ว่าง' : 'ว่าง ' + st.free) : st.why;
          return `<button type="button" class="bfx-s ${picked ? 'pick' : ''} ${cur ? 'cur' : ''} ${st.ok ? '' : 'no'}"
            ${st.ok ? `onclick="_bfxGo('${esc(sl)}')"` : 'disabled'} title="${esc(sub)}">
            <b>${esc(sl)}</b><i>${esc(sub)}</i></button>`;
        })).join('')}
      </div>

      ${moves.length ? `<div class="bfx-lb">จะย้ายให้ (${moves.length})</div>
        <div class="bfx-chips">${moves.map((m => `<button type="button" class="bfx-chip mv" onclick="_bfxUndo('${esc(m.id)}')" title="กดเพื่อยกเลิก">${esc(m.name)} ${esc(m.from)} → ${esc(m.to)} ✕</button>`)).join('')}</div>` : ''}

      <div class="bfx-lb">เหตุผล (พนักงานจะเห็น)</div>
      <input id="bfxWhy" class="bfx-why" value="${esc(BFX.why)}" oninput="(function(v){window.__bfxWhy=v})(this.value)">`;
    const btn = Swal.getConfirmButton && Swal.getConfirmButton();
    if (btn) { btn.disabled = clash.length > 0; btn.style.opacity = clash.length ? .45 : 1; }
  }

  let BFX_HARD = false;

  // บันทึกไม่ผ่านเพราะเวลาพักชน — ห้ามปล่อยเงียบ ไม่งั้นหน้าจอโชว์ของที่ยังไม่ได้บันทึก
  // (เคยกดยกเลิกกล่องเวลาพักแล้วเงียบไปเฉย ๆ พอโหลดใหม่ของที่ย้ายก็เด้งกลับที่เดิม)
  async function saveStopped(lines) {
    const hard = BFX_HARD; BFX_HARD = false;
    setSaveMark('dirty');
    const r = await Swal.fire({
      icon: 'warning', title: 'ยังไม่ได้บันทึก — เวลาพักยังชนอยู่',
      html: `<div style="text-align:left;font-size:12.5px;line-height:1.8;color:var(--k-tx2)">สิ่งที่เพิ่งแก้ <b style="color:var(--k-amber-tx)">ยังไม่ได้บันทึกลงระบบ</b> ถ้ารีเฟรชหน้าจะกลับไปเป็นของเดิม${hard ? '<br>ตอนนี้ไม่มีรอบพักว่างให้ย้ายเลย ต้องย้ายเวลาพักของคนอื่นในเว็บนั้นก่อน' : ''}<div style="margin-top:7px;color:var(--k-tx3)">${(lines || []).slice(0, 8).map((x => '• ' + esc(x))).join('<br>')}</div></div>`,
      showCancelButton: true,
      confirmButtonText: 'เก็บไว้ก่อน เดี๋ยวไปแก้เวลาพัก', cancelButtonText: 'คืนค่าเดิม (ยกเลิกที่เพิ่งแก้)',
      confirmButtonColor: '#b8901f', cancelButtonColor: '#475569'
    });
    if (r && r.isConfirmed) return;        // เก็บร่างไว้ · มีป้าย "ยังไม่ได้บันทึก" ค้างให้เห็นตลอด
    S.draft = null; setSaveMark('none'); render();   // คืนค่าเดิม ให้หน้าจอตรงกับที่บันทึกไว้จริง
  }

  async function openBreakFixBox(clean, pm, lines) {
    BFX = {
      clean: clean, pm: pm, pending: {}, who: '', row: null,
      why: 'หัวหน้าปรับหน้าที่ใหม่ เวลาพักเดิมชนกับเพื่อนในเว็บ',
      cov: typeof window.buildCoverageMap === 'function'
        ? window.buildCoverageMap(clean, window.normDept ? window.normDept(S.dept) : S.dept, S.shift) : null
    };
    if (!bfxClashes().length) { BFX_HARD = true; return false; }   // ไม่มีรอบไหนย้ายได้เลย
    const res = await Swal.fire({
      title: 'เวลาพักชนกัน — เลือกเวลาใหม่ให้ได้เลย', width: 660,
      html: '<div id="bfxBox" class="bfx"></div>',
      showCancelButton: true, confirmButtonText: 'ย้ายแล้วบันทึก', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#b8901f',
      didOpen: () => bfxDraw(),
      preConfirm: () => {
        if (bfxClashes().length) { Swal.showValidationMessage('ยังมีรอบที่ชนอยู่'); return false; }
        const picks = Object.keys(BFX.pending).map((id => {
          const r = (S._bkRows || []).find((x => String(x.id) === String(id)));
          return r ? { it: { row: r }, to: BFX.pending[id] } : null;
        })).filter(Boolean);
        if (!picks.length) { Swal.showValidationMessage('ยังไม่ได้เลือกย้ายใครเลย'); return false; }
        const el = document.getElementById('bfxWhy');
        const why = ((el && el.value) || BFX.why || '').trim();
        if (!why) { Swal.showValidationMessage('ใส่เหตุผลด้วย พนักงานจะได้รู้ว่าทำไมถูกย้าย'); return false; }
        return { picks: picks, why: why };
      }
    });
    if (!res.isConfirmed || !res.value) return false;
    return await applyBreakMoves(res.value.picks, res.value.why, clean);
  }

  // ย้ายจริง: ลบรายการเดิม + ลงรายการใหม่ (เว็บใช้ของตารางใหม่) · บันทึกประวัติ · แจ้งพนักงาน
  async function applyBreakMoves(picks, why, clean) {
    Swal.fire({ title: 'กำลังย้ายเวลาพัก...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
    const who = me() && me().username || '';
    const teamOfNow = nm => { for (const t of teams()) if ((clean[t] || []).some((u => !isPh(u) && u.username === nm))) return t; return ''; };
    const done = [], failed = [];
    for (const p of picks) {
      const r = p.it.row, to = p.to;
      try {
        const ins = await appDB.from('schedules').insert([ {
          work_date: r.work_date || S.date, staff_name: r.staff_name, team: teamOfNow(r.staff_name) || r.team,
          shift_name: r.shift_name || S.shift, time_slot: to, department: r.department
        } ]);
        if (ins.error) throw ins.error;
        const del = await appDB.from('schedules').delete().eq('id', r.id);
        if (del.error) throw del.error;
        done.push({ u: r.staff_name, from: r.time_slot, to: to });
      } catch (e) { failed.push(r.staff_name + ' (' + (e.message || e) + ')'); }
    }
    if (done.length) {
      try {
        await appDB.from('system_logs').insert(done.map((d => ({
          action_type: 'ย้ายเวลาพัก', performed_by: who,
          target_details: `${d.u}: ${d.from} → ${d.to} (${S.dept} ${S.shift} ${S.date}) — ${why}`
        }))));
      } catch (e) {}
      try {
        const nk = `break_move_notice_${S.date}`;
        let cur = [];
        try { const { data } = await appDB.from('settings').select('value').eq('key', nk).maybeSingle(); cur = data && data.value ? JSON.parse(data.value) : []; } catch (e) {}
        if (!Array.isArray(cur)) cur = [];
        done.forEach((d => cur.push({ u: d.u, from: d.from, to: d.to, by: who, why: why, shift: S.shift, at: new Date().toISOString() })));
        await appDB.from('settings').upsert([ { key: nk, value: JSON.stringify(cur.slice(-200)) } ]);
      } catch (e) { console.warn('[roster] แจ้งเตือนย้ายเวลาพักไม่สำเร็จ', e); }
      // ดึงเวลาพักสดใหม่ ก่อนวนไปตรวจรอบถัดไป
      try {
        const { data: sc } = await appDB.from('schedules').select('id, staff_name, time_slot, shift_name, team, department, work_date').eq('work_date', S.date).eq('shift_name', S.shift);
        S._bkRows = sc || [];
        const bk = {}; (sc || []).forEach((b => { if (b.staff_name) (bk[b.staff_name] = bk[b.staff_name] || []).push(b.time_slot); }));
        S.breaks = bk;
      } catch (e) {}
    }
    Swal.close();
    if (failed.length) {
      await Swal.fire({ icon: 'error', title: 'ย้ายไม่สำเร็จบางคน',
        html: `<div style="text-align:left;font-size:12.5px">${failed.map((x => '• ' + esc(x))).join('<br>')}</div>` });
      return false;
    }
    return true;
  }

  // ───── กล่องสรุปก่อนบันทึก — เทียบร่างกับตารางที่บันทึกไว้ ─────
  function saveDiff(clean) {
    const webOf = ro => {
      const m = {};
      teams().forEach((t => (ro && ro[t] || []).forEach((u => {
        if (isPh(u) || !u.username) return;
        const k = u.username;
        m[k] = m[k] || { main: [], sec: null };
        if (m[k].main.indexOf(t) < 0) m[k].main.push(t);
        if (u.secondary_team) m[k].sec = u.secondary_team;
      }))));
      return m;
    };
    const A = webOf(S.saved), B = webOf(clean);
    const names = [ ...new Set(Object.keys(A).concat(Object.keys(B))) ].sort();
    const moved = [], added = [], gone = [], secCh = [];
    names.forEach((n => {
      const a = A[n], b = B[n];
      const am = a ? a.main.join(' + ') : '', bm = b ? b.main.join(' + ') : '';
      if (!a && b) added.push({ n: n, to: bm });
      else if (a && !b) gone.push({ n: n, from: am });
      else if (am !== bm) moved.push({ n: n, from: am, to: bm });
      if (a && b && (a.sec || '') !== (b.sec || '')) secCh.push({ n: n, from: a.sec || '—', to: b.sec || '—' });
    }));
    const over = [], short = [];
    teams().forEach((t => {
      const n = (clean[t] || []).filter((u => !isPh(u))).length;
      const q = S.quota[t] || {};
      const ph = (clean[t] || []).filter(isPh).length;
      if (q.target && n > q.target) over.push(`${t} ${n}/${q.target}`);
      if (ph) short.push(`${t} ขาด ${ph}`);
    }));
    return { moved: moved, added: added, gone: gone, secCh: secCh, over: over, short: short,
      total: moved.length + added.length + gone.length + secCh.length };
  }

  async function saveConfirmBox(clean) {
    const d = saveDiff(clean);
    const first = !S.saved || !teams().some((t => (S.saved[t] || []).some((u => !isPh(u)))));
    const row = (label, color, list, fn) => list.length
      ? `<div class="sfc-h" style="color:${color}">${label} <b>${list.length}</b> คน</div>
         <div class="sfc-list">${list.map(fn).join('')}</div>` : '';
    const arrow = (a, b) => `<span class="sfc-a">${esc(a || '—')}</span><span class="sfc-ar">→</span><span class="sfc-b">${esc(b || '—')}</span>`;
    const body = first
      ? `<div class="sfc-h" style="color:var(--k-green-tx)">จัดเวรใหม่ทั้งหมด <b>${teams().reduce(((s2, t) => s2 + (clean[t] || []).filter((u => !isPh(u))).length), 0)}</b> คน</div>`
      : d.total === 0
        ? `<div class="sfc-none">ไม่มีอะไรเปลี่ยนจากที่บันทึกไว้</div>`
        : row('ย้ายเว็บ', 'var(--k-tx)', d.moved, (x => `<div class="sfc-r"><b>${esc(x.n)}</b>${arrow(x.from, x.to)}</div>`))
          + row('เพิ่มเข้าเวร', 'var(--k-green-tx)', d.added, (x => `<div class="sfc-r"><b>${esc(x.n)}</b>${arrow('', x.to)}</div>`))
          + row('เอาออกจากเวร', 'var(--k-red-tx)', d.gone, (x => `<div class="sfc-r"><b>${esc(x.n)}</b>${arrow(x.from, '')}</div>`))
          + row('หน้าที่รองเปลี่ยน', 'var(--k-tx2)', d.secCh, (x => `<div class="sfc-r"><b>${esc(x.n)}</b>${arrow(x.from, x.to)}</div>`));
    const warn = (d.over.length ? `<div class="sfc-w">เว็บที่เกินจำนวนที่ตั้งไว้: ${esc(d.over.join(' · '))}</div>` : '')
      + (d.short.length ? `<div class="sfc-w">ยังขาดคน: ${esc(d.short.join(' · '))}</div>` : '');
    const after = [];
    if (useRooms()) after.push('แบ่งห้อง Discord');
    const tb = currentTab();
    if (tb && tb.special !== false && tb.specialAuto !== false) after.push('เติมหน้าที่พิเศษที่ขาด');
    if (typeof window.rsSupAfterRosterSave === 'function') after.push('จัดช่วงซัพพอร์ตข้ามเว็บ');
    const r = await Swal.fire({
      title: 'ยืนยันบันทึกตาราง', width: 560,
      html: `<div class="sfc">
        <div class="sfc-top">${esc(fmtDate(S.date))} · ${esc(S.shift)} · ${esc(S.dept)}</div>
        ${body}${warn}
        ${after.length ? `<div class="sfc-after">หลังบันทึกจะจัดต่อให้: ${esc(after.join(' · '))}</div>` : ''}
        <div class="sfc-after">ตารางเดิมถูกสำรองไว้ กู้คืนได้จากปุ่ม "กู้คืนหน้าที่"</div>
      </div>`,
      showCancelButton: true, confirmButtonText: 'บันทึกเลย', cancelButtonText: 'กลับไปแก้',
      confirmButtonColor: '#16a34a', focusConfirm: true
    });
    return r.isConfirmed;
  }

  // opts.silent = บันทึกเงียบ ไม่เด้งอะไร (ใช้ตอนย้ายคนเอง)
  // opts.confirm = เด้งกล่องสรุปก่อน (ใช้ตอนกดจัดหน้าที่หลัก)
  window.rosterSaveDraft = async function(opts) {
    opts = opts || {};
    if (!S.draft || !window.rosterIsAdmin()) return;
    const key = rosterKey();
    const clean = {};
    dedupeRoster(S.draft);
    teams().forEach((t => {
      clean[t] = (S.draft[t] || []).map((u => isPh(u) ? { username: PH, id: null, secondary_team: null } : Object.assign({ id: u.id, username: u.username, secondary_team: u.secondary_team || null, assigned_by: u.assigned_by || (me() && me().username) || '' }, u.group_cover ? { group_cover: true } : {})));
    }));
    if (opts.confirm && !await saveConfirmBox(clean)) { setSaveMark('dirty'); return; }   // สรุปให้ดูก่อนว่าจะเปลี่ยนอะไรบ้าง
    // เช็คว่าตารางใหม่ทำให้ "คู่หลัก–รองพักพร้อมกัน" ไหม (ดึงเวลาพักสดก่อนเช็กทุกครั้ง)
    // วนได้หลายรอบ เพราะหัวหน้าย้ายเวลาพักเสร็จแล้วต้องตรวจซ้ำด้วยข้อมูลสด
    for (let _pass = 0; _pass < 6; _pass++) {
    let _recheck = false;
    try {
      let breaks = {};
      try {
        const { data: sc } = await appDB.from('schedules').select('id, staff_name, time_slot, shift_name, team, department, work_date').eq('work_date', S.date).eq('shift_name', S.shift);
        (sc || []).forEach((b => { if (!b.staff_name) return; (breaks[b.staff_name] = breaks[b.staff_name] || []).push(b.time_slot); }));
        S.breaks = breaks;
        S._bkRows = sc || [];
      } catch (e) { breaks = S.breaks || {}; }
      if (typeof window.buildPairMap === 'function' && Object.keys(breaks).length) {
        const pm = window.buildPairMap(clean);
        // กฎรวมทั้งเว็บ (หลัก+รองรวมกัน ต้องเหลือคนเฝ้าพอ) — เดิมด่านนี้ไม่ได้เช็ก
        // ทำให้หลวมกว่าหน้าจองของพนักงานซึ่งเช็กทั้งสองชั้น
        const cvm = typeof window.buildCoverageMap === 'function'
          ? window.buildCoverageMap(clean, window.normDept ? window.normDept(S.dept) : S.dept, S.shift) : null;
        const bySlot = {};
        Object.entries(breaks).forEach((([n, slots]) => slots.forEach((sl => (bySlot[sl] = bySlot[sl] || []).push({ staff_name: n })))));
        const seen = new Set, lines = [];
        Object.keys(bySlot).sort().forEach((sl => {
          const list = bySlot[sl];
          list.forEach((b => {
            if (cvm && typeof window.checkCoverage === 'function') {
              const cv = window.checkCoverage(b.staff_name, cvm, list);
              cv.problems.forEach((pb => {
                const k = `${sl}|${pb.team}|cover`;
                if (seen.has(k)) return;
                seen.add(k);
                const mates = list.map((x => x.staff_name)).filter((n => n && (cvm.combinedOf[n] || []).some((w => (cvm.combinedOf[b.staff_name] || []).indexOf(w) >= 0))));
                lines.push(`${sl} — ${pb.team} พักพร้อมกัน ${pb.used + 1} คน เกินโควตา ${pb.cap} (${[ ...new Set(mates) ].sort().join(', ')})`);
              }));
            }
            const pr = window.checkPairRule(b.staff_name, pm, list);
            if (pr.ok) return;
            pr.problems.forEach((pb => {
              const who = pb.names.concat([ b.staff_name ]).sort();
              const k = `${sl}|${pb.team}|${pb.kind}`;
              if (seen.has(k)) return;
              seen.add(k);
              lines.push(`${sl} — ${pb.kind === 'primary' ? 'หลัก' : 'รอง'}ของ ${pb.team} พัก ${who.length} คน เกินโควตา ${pb.cap} (${who.join(', ')})`);
            }));
          }));
        }));
        if (lines.length) {
          // เดิมเป็นทางตัน ต้องไปบอกพนักงานให้ลงใหม่เอง
          // ตอนนี้ให้หัวหน้าเลือกเวลาใหม่ให้ได้เลย โดยคิดรอบที่ว่างจาก "ตารางใหม่" ที่กำลังจะบันทึก
          const moved = await openBreakFixBox(clean, pm, lines);
          if (!moved) { await saveStopped(lines); return; }
          _recheck = true;   // ย้ายแล้ว วนกลับไปตรวจใหม่ด้วยข้อมูลสด
        }
      }
    } catch (e) { console.warn('[roster] pair check', e); }
    if (!_recheck) break;
    }
    if (opts.silent) setSaveMark('saving');
    else Swal.fire({ title: 'กำลังบันทึก...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
    try {
      if (S.saved) {
        // บันทึกบ่อยขึ้น (อัตโนมัติ) → เก็บย้อนหลัง 10 ขั้น ไม่ใช่ทับขั้นเดียว
        try {
          const hk = `backup_hist_${key}`;
          let hist = [];
          try { const { data } = await appDB.from('settings').select('value').eq('key', hk).maybeSingle(); hist = data && data.value ? JSON.parse(data.value) : []; } catch (e) {}
          if (!Array.isArray(hist)) hist = [];
          hist.push({ at: new Date().toISOString(), by: me() && me().username || '', roster: S.saved });
          await appDB.from('settings').upsert([
            { key: `backup_${key}`, value: JSON.stringify(S.saved) },
            { key: hk, value: JSON.stringify(hist.slice(-10)) }
          ]);
        } catch (e) {}
      }
      const supMap = syncSupsOnSave(clean);
      const supKey = window.rsSupKeyNow();
      const ups0 = [ { key: key, value: JSON.stringify(clean) } ];
      if (supKey) ups0.push({ key: supKey, value: JSON.stringify(supMap) });
      const { error } = await appDB.from('settings').upsert(ups0);
      if (error) throw error;
      S.sups = supMap;
      if (window.RS) window.RS.sups = supMap;
      if (typeof window.rsMxReset === 'function') window.rsMxReset();
      let roomMsg = '';
      if (useRooms()) {
        const rm = assignRooms(clean, roomNames());
        const ups = [ { key: roomKey(), value: JSON.stringify(rm) } ];
        if (window.deptMode(S.dept) === 'od') ups.push({ key: `duty_od_rooms_${S.date}_${S.shift}`, value: JSON.stringify(rm) }); // หน้าเก่า (OD) อ่านคีย์นี้
        try { await appDB.from('settings').upsert(ups); S.rooms = rm; } catch (e) { console.warn('[roster] rooms', e); }
        const byRoom = {}; Object.keys(rm).forEach((t => (byRoom[rm[t]] = byRoom[rm[t]] || []).push(t)));
        roomMsg = Object.keys(byRoom).map((r => `${r}: ${byRoom[r].join(', ')}`)).join(' | ');
        try { await appDB.from('system_logs').insert([ { action_type: 'จัดห้อง Discord', performed_by: me() && me().username || '', target_details: `${S.dept} ${S.shift} ${S.date} — ${roomMsg}` } ]); } catch (e) {}
      }
      const lines = teams().map((t => `${t}: ${(clean[t] || []).filter((u => !isPh(u))).map((u => u.username + (u.secondary_team ? ' (รอง ' + u.secondary_team + ')' : ''))).join(', ') || '-'}`));
      if (S.draft && S.draft._secAssigned) {
        const n = teams().reduce(((a, t) => a + (clean[t] || []).filter((u => !isPh(u) && u.secondary_team)).length), 0);
        try { await appDB.from('system_logs').insert([ { action_type: 'จัดหน้าที่รอง', performed_by: me() && me().username || '', target_details: `จัดหน้าที่รอง (${S.dept}, ${S.shift}, ${S.date}) → ${n} คนมีหน้าที่รอง` } ]); } catch (e) {}
      }
      try {
        await appDB.from('system_logs').insert([ { action_type: 'จัดหน้าที่หลัก', performed_by: me() && me().username || '', target_details: `จัดหน้าที่หลัก แผนก ${S.dept} (กะ: ${S.shift}, วันที่: ${S.date}) — ${lines.join(' | ')}` } ]);
      } catch (e) {}
      if (S.draft && S.draft._moves && S.draft._moves.length) {
        try { await appDB.from('system_logs').insert([ { action_type: 'ย้ายหน้าที่', performed_by: me() && me().username || '', target_details: `${S.dept} ${S.shift} ${S.date} — ${S.draft._moves.join(', ')}` } ]); } catch (e) {}
      }
      if (typeof window.clearSettingCache === 'function') window.clearSettingCache();
      if (window._k36RsmCache) window._k36RsmCache = null;
      if (typeof window.debouncedBroadcast === 'function') window.debouncedBroadcast('duty-updates', 'force_reload', 200);
      S.saved = clean; S.draft = null;
      let impMsg = '';
      const tb = currentTab();
      if (tb && tb.special !== false && tb.specialAuto !== false && typeof window.rsImpRandom === 'function') {
        try {
          const r = await window.rsImpRandom({ fresh: false, silent: true });   // เติมเฉพาะที่ยังขาด (สุ่มจริงทำไปแล้วตอนกดจัดหน้าที่หลัก)
          if (r) impMsg = `หน้าที่พิเศษ: หลัก ${r.mainAdded} · ซัพ ${r.supAdded + r.coverAdded}${r.shortMain + r.shortSup ? ` · ยังขาด ${r.shortMain + r.shortSup}` : ''}`;
        } catch (e) { console.warn('[roster] special auto', e); }
      }
      // ซัพพอร์ตข้ามเว็บ: คนในเว็บเปลี่ยน → จัดช่วงช่วยใหม่ให้ทุกคู่ (ไม่ลบ) แล้วบอกว่าเปลี่ยนอะไร
      let supMsg = '';
      if (typeof window.rsSupAfterRosterSave === 'function') { try { supMsg = await window.rsSupAfterRosterSave(clean); } catch (e) { console.warn('[roster] support after save', e); } }
      if (typeof window.rsRefAfterRosterSave === 'function') { try { const refMsg = await window.rsRefAfterRosterSave(clean); if (refMsg) impMsg = impMsg ? impMsg + ' · ' + refMsg : refMsg; } catch (e) { console.warn('[roster] refer after save', e); } }
      if (opts.silent) setSaveMark('ok');
      else if (supMsg) Swal.fire({ icon: 'info', title: 'บันทึกแล้ว · จัดช่วงซัพพอร์ตใหม่ให้ตามเวรใหม่', html: `<div style="text-align:left;font-size:12.5px;line-height:1.7">${supMsg}</div>${impMsg ? `<div style="margin-top:8px;color:var(--k-mute);font-size:12px">${esc(impMsg)}</div>` : ''}`, confirmButtonText: 'ตกลง' });
      else Swal.fire({ icon: 'success', title: 'บันทึกแล้ว', text: impMsg, timer: impMsg ? 2200 : 1100, showConfirmButton: false });
      S.cache = {}; await window.rosterReload();
      if (opts.silent) setSaveMark('ok');   // rosterReload วาดใหม่ทับข้อความ ต้องเขียนกลับ
    } catch (e) {
      setSaveMark('err');
      Swal.fire('บันทึกไม่สำเร็จ', e.message || String(e), 'error');   // พังต้องบอกเสมอ ถึงจะโหมดเงียบ
    }
  };

  // สั่งบันทึกเงียบ — ใช้แทนการตั้ง _summary = "แก้ไขแล้ว ยังไม่ได้บันทึก" ทุกจุด
  window.rosterAutoSave = function() {
    if (!S.draft || !window.rosterIsAdmin()) return;
    if (GB) return;   // กล่องจัดหน้าที่เปิดอยู่ = ยังไม่กดบันทึก ห้ามเขียนลง DB (เช่น เปลี่ยนสถานะคนในกล่อง)
    setSaveMark('saving');
    return window.rosterSaveDraft({ silent: true });
  };

  // ---- ล้าง: เลือกได้ว่าจะล้างอะไรบ้าง (ทุกอย่างสำรองไว้ก่อน กู้คืนได้) ----
  window.rosterClear = async function() {
    if (!window.rosterIsAdmin()) return;
    if (S.draft && !S.saved) { S.draft = null; render(); return; }
    if (S.draft && S.draft._summary) { const c0 = await Swal.fire({ icon: 'question', title: 'ทิ้งร่างที่ยังไม่ได้ยืนยัน?', text: 'กดต่อเพื่อเลือกว่าจะล้างอะไรบ้าง', showCancelButton: true, confirmButtonText: 'ต่อไป', cancelButtonText: 'ยกเลิก' }); if (!c0.isConfirmed) return; S.draft = null; }
    const T = teams(), ro = S.saved || {};
    const nMain = T.reduce(((a2, t) => a2 + (ro[t] || []).filter((x => x && !isPh(x))).length), 0);
    const nSec = Object.keys(supMapNow()).length;
    const nImp = typeof window.rsImpCountAll === 'function' ? window.rsImpCountAll() : 0;
    const nRoom = Object.keys(S.rooms || {}).length;
    const nSup = typeof window.rsSupCountAll === 'function' ? window.rsSupCountAll() : 0;
    const nRef = typeof window.rsRefCount === 'function' ? window.rsRefCount() : 0;
    const items = [
      { k: 'main', ic: 'event_note', t: 'หน้าที่หลัก (ตารางเวร)', n: nMain, unit: 'คน', on: true },
      { k: 'sec', ic: 'group_add', t: 'หน้าที่รอง / S', n: nSec, unit: 'คน', on: true },
      { k: 'ref', ic: 'person_add', t: 'แนะนำเพื่อน', n: nRef, unit: 'คน', on: true },
      { k: 'imp', ic: 'star', t: 'หน้าที่พิเศษ', n: nImp, unit: 'คน', on: false },
      { k: 'room', ic: 'meeting_room', t: 'ห้อง Discord', n: nRoom, unit: 'เว็บ', on: false },
      { k: 'sup', ic: 'swap_horiz', t: 'ซัพพอร์ตข้ามเว็บ', n: nSup, unit: 'คู่', on: false }
    ].filter((x => x.k === 'main' || x.n > 0));
    if (!items.some((x => x.n > 0))) return Swal.fire('ไม่มีอะไรให้ล้าง', `${fmtDate(S.date)} · ${S.shift} ว่างอยู่แล้ว`, 'info');
    const rows = items.map((x => `<label class="rs-clr${x.n ? '' : ' dis'}"><input type="checkbox" data-clr="${x.k}" ${x.on && x.n ? 'checked' : ''} ${x.n ? '' : 'disabled'}><span class="material-icons">${x.ic}</span><b>${esc(x.t)}</b><em>${x.n ? x.n + ' ' + x.unit : '—'}</em></label>`)).join('');
    const r = await Swal.fire({
      icon: 'warning',
      title: 'ล้างตารางของวัน/กะนี้?',
      html: `<div style="font-size:12.5px;color:var(--k-mute);margin:-4px 0 10px">${esc(fmtDate(S.date))} · ${esc(S.shift)} — เลือกว่าจะล้างอะไรบ้าง</div><div class="rs-clrbox">${rows}</div><div style="font-size:11.5px;color:var(--k-mute);margin-top:8px">กู้คืนได้จากปุ่ม "กู้คืนหน้าที่"</div>`,
      background: '#0b1120', showCancelButton: true, confirmButtonText: 'ล้างเลย', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#ef4444',
      customClass: { popup: 'rounded-3xl border border-slate-700' },
      preConfirm: () => Array.from(document.querySelectorAll('[data-clr]:checked')).map((x => x.dataset.clr))
    });
    if (!r || !r.isConfirmed) return;
    const pick = r.value || [];
    if (!pick.length) return;
    try {
      Swal.fire({ title: 'กำลังล้าง...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
      const key = rosterKey(), supKey = window.rsSupKeyNow();
      const back = { roster: S.saved || null, sups: supMapNow(), rooms: S.rooms || null };
      try { await appDB.from('settings').upsert([ { key: `backup_${key}`, value: JSON.stringify(back.roster || {}) }, { key: `backup2_${key}`, value: JSON.stringify(back) } ]); } catch (e) {}
      const del = [], ups = [], done = [];
      if (pick.includes('main')) {
        del.push(key); done.push('หน้าที่หลัก');
        if (!pick.includes('sec') && supKey) ups.push({ key: supKey, value: JSON.stringify(supMapNow()) });   // ตารางหายแต่ยังเก็บรองไว้
      }
      if (pick.includes('sec')) {
        done.push('หน้าที่รอง/S');
        if (supKey) del.push(supKey);
        if (!pick.includes('main') && S.saved) { const ro2 = {}; T.forEach((t => { ro2[t] = (S.saved[t] || []).map((x => Object.assign({}, x, x && x.id ? { secondary_team: null } : {}))); })); ups.push({ key: key, value: JSON.stringify(ro2) }); }
      }
      if (pick.includes('room')) { del.push(roomKey()); if (window.deptMode(S.dept) === 'od') del.push(`duty_od_rooms_${S.date}_${S.shift}`); done.push('ห้อง Discord'); }
      if (pick.includes('sup') && typeof window.rsSupKeys === 'function') { (window.rsSupKeys() || []).forEach((k => del.push(k))); done.push('ซัพพอร์ตข้ามเว็บ'); }
      if ((pick.includes('ref') || pick.includes('main') || pick.includes('sec')) && typeof window.rsRefClear === 'function' && await window.rsRefClear()) done.push('แนะนำเพื่อน');
      if (pick.includes('imp') && typeof window.rsImpClearQuiet === 'function') { (await window.rsImpClearQuiet() || []).forEach((k => del.push(k))); done.push('หน้าที่พิเศษ'); }
      if (ups.length) { const { error } = await appDB.from('settings').upsert(ups); if (error) throw error; }
      for (const k of del) { const { error } = await appDB.from('settings').delete().eq('key', k); if (error) throw error; }
      try { await appDB.from('system_logs').insert([ { action_type: 'ล้างตารางงาน', performed_by: me() && me().username || '', target_details: `ล้าง ${done.join(' + ')} — ${S.dept} (${S.shift}, ${S.date})` } ]); } catch (e) {}
      if (typeof window.clearSettingCache === 'function') window.clearSettingCache();
      if (window._k36RsmCache) window._k36RsmCache = null;
      if (typeof window.rsMxReset === 'function') window.rsMxReset();
      if (typeof window.debouncedBroadcast === 'function') window.debouncedBroadcast('duty-updates', 'force_reload', 200);
      S.draft = null;
      if (pick.includes('main')) S.saved = null;
      if (pick.includes('sec')) S.sups = {};
      S.cache = {};
      await window.rosterReload();
      Swal.fire({ icon: 'success', title: 'ล้างแล้ว', text: done.join(' · '), timer: 1300, showConfirmButton: false });
    } catch (e) { Swal.fire('ล้างไม่สำเร็จ', e.message || String(e), 'error'); }
  };

  window.rosterRestore = async function() {
    if (!window.rosterIsAdmin()) return;
    const bkey = `backup_${rosterKey()}`;
    let bk = null, bk2 = null;
    try {
      const { data } = await appDB.from('settings').select('key, value').in('key', [ bkey, `backup2_${rosterKey()}` ]);
      const r1 = (data || []).find((x => x.key === bkey)), r2 = (data || []).find((x => x.key !== bkey));
      bk = r1 && r1.value ? JSON.parse(r1.value) : null;
      bk2 = r2 && r2.value ? JSON.parse(r2.value) : null;
      if (bk2 && bk2.roster) bk = bk2.roster;
    } catch (e) {}
    if (!bk) return Swal.fire('ไม่มีสำรอง', `ยังไม่เคยล้าง/บันทึกทับตารางของ ${fmtDate(S.date)} · ${S.shift}`, 'info');
    const n = teams().reduce(((a, t) => a + (bk[t] || []).filter((u => u && u.id)).length), 0);
    const ok = await Swal.fire({ icon: 'question', title: 'กู้คืนหน้าที่?', html: `<div style="font-size:13px">${esc(fmtDate(S.date))} · ${esc(S.shift)} — สำรองล่าสุดมี <b>${n}</b> คน</div><div style="font-size:12px;color:var(--k-tx3);margin-top:6px">ตารางที่แสดงอยู่ตอนนี้จะถูกแทนที่</div>`, showCancelButton: true, confirmButtonText: 'กู้คืน', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#0891b2' });
    if (!ok.isConfirmed) return;
    try {
      const ups = [ { key: rosterKey(), value: JSON.stringify(bk) } ];
      const supKey = window.rsSupKeyNow();
      if (bk2 && supKey) ups.push({ key: supKey, value: JSON.stringify(bk2.sups || {}) });
      if (bk2 && bk2.rooms && useRooms()) ups.push({ key: roomKey(), value: JSON.stringify(bk2.rooms) });
      const { error } = await appDB.from('settings').upsert(ups);
      if (error) throw error;
      if (bk2) { S.sups = bk2.sups || {}; if (window.RS) window.RS.sups = S.sups; if (typeof window.rsMxReset === 'function') window.rsMxReset(); }
      try { await appDB.from('system_logs').insert([ { action_type: 'กู้คืนตารางงาน', performed_by: me() && me().username || '', target_details: `กู้คืนตาราง ${S.dept} (${S.shift}, ${S.date}) — ${n} คน` } ]); } catch (e) {}
      if (typeof window.clearSettingCache === 'function') window.clearSettingCache();
      if (window._k36RsmCache) window._k36RsmCache = null;
      if (typeof window.debouncedBroadcast === 'function') window.debouncedBroadcast('duty-updates', 'force_reload', 200);
      S.draft = null;
      Swal.fire({ icon: 'success', title: 'กู้คืนแล้ว', timer: 1100, showConfirmButton: false });
      S.cache = {}; await window.rosterReload();
    } catch (e) { Swal.fire('กู้คืนไม่สำเร็จ', e.message || String(e), 'error'); }
  };

  // ---------------------------------------------------------------- ย้ายคน (กดชื่อ)
  function workingCopy() {
    // แก้ไขบน draft เสมอ; ถ้ายังไม่มี draft ให้ clone จาก saved
    if (!S.draft) {
      const src = S.saved || {};
      const c = {};
      teams().forEach((t => { c[t] = (src[t] || []).map((u => Object.assign({}, u))); }));
      c._key = rosterKey();
      c._summary = ''; window.rosterAutoSave();
      S.draft = c;
    }
    return S.draft;
  }
  function findUser(uid) { return S.active.find((u => String(u.id) === String(uid))) || S.users.find((u => String(u.id) === String(uid))); }

  // popup เลือกเว็บ (ใช้ร่วมกันระหว่างย้ายคน / เอากลับมาทำงาน) → คืนชื่อเว็บ, '__absent__', หรือ null ถ้าปิด

  // การ์ดเลือกเว็บ (ใช้ร่วมกันในกล่องย้าย/หน้าที่รอง/กลับมาทำงาน)
  function teamCard(t, o) {
    // o: {uid, cur:bool, sec:bool, ok:bool, ago, count, max, names:[]}
    const dis = !o.ok && !o.main;
    const full = o.max > 0 && o.count >= o.max;
    let sub = '';
    if (o.main) sub = '';
    else if (dis) sub = '<span class="x">ไม่มีสิทธิ์</span>';
    else if (o.ago !== Infinity && o.ago <= gapFor(t)) sub = `<span class="x">เพิ่งทำ ${agoText(o.ago)}</span>`;
    else if (o.max > 0) sub = full ? `<span class="f">${o.count}/${o.max} เต็ม</span>` : `<span class="g">${o.count}/${o.max} ว่าง ${o.max - o.count}</span>`;
    const who = o.names && o.names.length ? `<div class="who">${o.names.map(esc).join(' · ')}</div>` : '';
    const tag = o.main ? '<span class="tag main">หลักตอนนี้</span>' : o.cur ? '<span class="tag">อยู่ตรงนี้</span>' : (o.sec ? '<span class="tag sec">รองตอนนี้</span>' : '');
    return `<button type="button" data-t="${esc(t)}" class="rs-pick rs-card${dis ? ' dis' : ''}${o.main ? ' main' : ''}${o.cur ? ' cur' : ''}${o.sec && !o.main && !o.cur ? ' sec' : ''}${full && !dis ? ' full' : ''}" ${dis || o.main ? 'disabled' : ''}><div class="top"><b>${esc(t)}</b>${tag}</div><div class="sub">${sub}</div>${who}</button>`;
  }
  // ข้อความสถานะการบันทึกในแถบหัวตาราง — นิ่ง ๆ ไม่เด้งใส่หน้า
  function setSaveMark(state) {
    const el = $('rosterSaveMark');
    if (!el) return;
    const t = new Date(), hh = String(t.getHours()).padStart(2, '0'), mm = String(t.getMinutes()).padStart(2, '0');
    el.classList.remove('hidden', 'saving', 'err', 'dirty');
    if (state === 'none') { el.classList.add('hidden'); el.innerHTML = ''; return; }
    if (state === 'saving') { el.classList.add('saving'); el.innerHTML = '<span class="material-icons">sync</span>กำลังบันทึก…'; }
    else if (state === 'err') { el.classList.add('err'); el.innerHTML = '<span class="material-icons">error_outline</span>บันทึกไม่สำเร็จ'; }
    else if (state === 'dirty') { el.classList.add('dirty'); el.innerHTML = '<span class="material-icons">report_problem</span>ยังไม่ได้บันทึก — รีเฟรชแล้วจะหาย'; }
    else el.innerHTML = `<span class="material-icons">cloud_done</span>บันทึกแล้ว ${hh}:${mm}`;
  }

  const PICK_CSS = 'rs-pickgrid';

  async function pickTeamPopup(u, fromTeam, opts) {
    opts = opts || {};
    const T = teams();
    const uid = String(u.id);
    const ro = current() || {};
    const mine = teamsOfUser(ro, uid);                 // ทุกเว็บที่คนนี้อยู่ตอนนี้ (โหมด 1 คนหลายเว็บ / ร่วมห้อง มีได้หลายเว็บ)
    const secNow = (userEntry(ro, uid) || {}).secondary_team || null;
    const list = T.map((t => {
      const members = (ro[t] || []).filter((x => !isPh(x) && String(x.id) !== uid));
      const here = mine.includes(t);
      return teamCard(t, { ok: canDo(uid, t), ago: daysAgo(uid, t), cur: here, sec: !here && secNow === t, count: members.length + (here ? 1 : 0), max: S.quota[t].target, names: members.map((x => x.username)) });
    })).join('');
    const whereNow = mine.length ? 'ตอนนี้อยู่ ' + mine.map(esc).join(' · ') + (secNow ? ' · รอง ' + esc(secNow) : '') : null;
    const unassignBtn = opts.allowUnassign && fromTeam ? `<button type="button" data-t="__unassign__" class="rs-pick rs-wide"><span class="material-icons" style="font-size:16px">person_remove</span>เอาออกจาก ${esc(fromTeam)} เฉย ๆ (ยังมาทำงาน แต่ไม่ลงเว็บ)</button>` : '';
    const absentBtn = (opts.allowAbsent ? `<button type="button" data-t="__absent__" class="rs-pick rs-wide danger"><span class="material-icons" style="font-size:16px">event_busy</span>เปลี่ยนสถานะเป็น ไม่มาวันนี้ (หยุด/ลา)</button>` : '');
    const r = await Swal.fire({
      title: `<div style="font-size:15px;font-weight:900">${esc(opts.title || ('ย้าย ' + u.username + ' ไปเว็บ'))}</div><div style="font-size:11.5px;font-weight:700;color:var(--k-mute);margin-top:2px">${opts.note ? opts.note : (whereNow ? whereNow : (fromTeam ? 'ตอนนี้อยู่ ' + esc(fromTeam) : 'ยังไม่ได้ลงเว็บ'))}</div>`,
      html: `${histHtml(uid)}<div class="${PICK_CSS}">${list}</div>${unassignBtn}${opts.allowUnassign && typeof window.rsRefMoveHtml === 'function' ? window.rsRefMoveHtml(uid) : ''}${absentBtn}`,
      background: '#0b1120', showConfirmButton: false, showCancelButton: true, cancelButtonText: opts.cancelText || 'ปิด', cancelButtonColor: '#475569',
      allowOutsideClick: !opts.required, allowEscapeKey: !opts.required,
      customClass: { popup: 'rounded-3xl border border-slate-700' },
      didOpen: (el) => { el.querySelectorAll('.rs-pick').forEach((b => b.addEventListener('click', (() => { Swal.close({ isConfirmed: true, value: b.dataset.t }); })))); }
    });
    if (!r || !r.isConfirmed || !r.value) return null;
    if (r.value === '__refer__') { await window.rsRefToggle(uid); return null; }
    return r.value;
  }

  // opts.dropTo = ลากมาวางที่เว็บนี้ → ข้ามขั้นเลือกเว็บ ไปถามเลยว่าจะให้เป็นหลักหรือรอง
  window.rosterMove = async function(uid, fromTeam, opts) {
    opts = opts || {};
    if (!window.rosterIsAdmin()) return;
    const u = findUser(uid);
    if (!u) return;
    const T = teams();
    if (opts.dropTo && !canDo(uid, opts.dropTo)) {
      return Swal.fire('ไม่มีสิทธิ์เว็บนี้', `${u.username} ยังไม่ได้เปิดสิทธิ์ ${opts.dropTo} — เปิดที่ปุ่ม "สิทธิ์เว็บ" ก่อน`, 'warning');
    }
    const to = opts.dropTo || await pickTeamPopup(u, fromTeam, { allowAbsent: true, allowUnassign: true });
    if (to === '__absent__') return window.rosterMarkAbsent(uid);
    if (to === '__unassign__' && fromTeam) {
      // เอาออกจากเว็บเฉย ๆ: ยังอยู่ในรายชื่อ "ยังไม่ได้ลง" กดเลือกเว็บใหม่ทีหลังได้
      const d = workingCopy();
      if (useMulti()) d[fromTeam] = (d[fromTeam] || []).filter((x => String(x.id) !== String(uid)));
      else T.forEach((t => { d[t] = (d[t] || []).filter((x => String(x.id) !== String(uid))); }));
      (d._moves = d._moves || []).push(`${u.username}: ${fromTeam} → เอาออก`);
      d._summary = ''; window.rosterAutoSave();
      render();
      return;
    }
    if (!to || to === fromTeam) return;
    if (to && !canDo(uid, to)) return;
    // ยังไม่มีเว็บหลัก + เปิดหน้าที่รองไว้ → ถามด้วยว่าจะให้เป็นหลักหรือรอง
    if (!fromTeam && useSecondary()) {
      const r0 = await Swal.fire({
        title: `<div style="font-size:15px;font-weight:900">${esc(u.username)} → ${esc(to)}</div><div style="font-size:11.5px;font-weight:700;color:var(--k-mute);margin-top:2px">จะให้เป็นอะไร</div>`,
        html: [ { v: 'main', ic: 'military_tech', t: `หน้าที่หลักที่ ${esc(to)}`, d: 'เป็นคนประจำเว็บนี้' },
                { v: 'sec', ic: 'support_agent', t: `หน้าที่รองที่ ${esc(to)}`, d: 'ไปช่วยเว็บนี้ ยังไม่มีเว็บหลัก' } ]
          .map((o => `<button type="button" data-v="${o.v}" class="rs-pick rs-card" style="width:100%;margin-top:8px"><div class="top"><span class="material-icons" style="font-size:16px;color:var(--k-gold-tx)">${o.ic}</span><b>${o.t}</b></div><div class="sub" style="color:var(--k-mute)">${o.d}</div></button>`)).join(''),
        background: '#0b1120', showConfirmButton: false, showCancelButton: true, cancelButtonText: 'ยกเลิก', cancelButtonColor: '#475569',
        customClass: { popup: 'rounded-3xl border border-slate-700' },
        didOpen: (el) => { el.querySelectorAll('.rs-pick').forEach((b => b.addEventListener('click', (() => Swal.close({ isConfirmed: true, value: b.dataset.v }))))); }
      });
      if (!r0 || !r0.isConfirmed || !r0.value) return;
      if (r0.value === 'sec') { if (typeof window.rsSetSecTeam === 'function') return window.rsSetSecTeam(uid, to); return window.rosterSetSecondary(String(uid)); }
    }
    // มีเว็บอยู่แล้ว → ถามว่าจะ "ย้าย" หรือ "เพิ่ม" (1 คนหลายเว็บ) หรือ "ตั้งเป็นรอง" (หน้าที่รอง)
    if (fromTeam) {
      const opts = [ { v: 'move', ic: 'swap_horiz', t: `ย้ายไป ${esc(to)}`, d: `ออกจาก ${esc(fromTeam)}` } ];
      if (useMulti()) opts.push({ v: 'add', ic: 'add_circle', t: `เพิ่ม ${esc(to)} ให้ด้วย`, d: `ยังอยู่ ${esc(fromTeam)} เหมือนเดิม (ดูหลายเว็บ)` });
      if (useSecondary()) opts.push({ v: 'sec', ic: 'support_agent', t: `ตั้ง ${esc(to)} เป็นหน้าที่รอง`, d: `หลักยังเป็น ${esc(fromTeam)}` });
      if (opts.length > 1) {
        const r2 = await Swal.fire({
          title: `<div style="font-size:15px;font-weight:900">${esc(u.username)} → ${esc(to)}</div><div style="font-size:11.5px;font-weight:700;color:var(--k-mute);margin-top:2px">จะให้ทำแบบไหน</div>`,
          html: opts.map((o => `<button type="button" data-v="${o.v}" class="rs-pick rs-card" style="width:100%;margin-top:8px"><div class="top"><span class="material-icons" style="font-size:16px;color:var(--k-gold-tx)">${o.ic}</span><b>${o.t}</b></div><div class="sub" style="color:var(--k-mute)">${o.d}</div></button>`)).join(''),
          background: '#0b1120', showConfirmButton: false, showCancelButton: true, cancelButtonText: 'ยกเลิก', cancelButtonColor: '#475569',
          customClass: { popup: 'rounded-3xl border border-slate-700' },
          didOpen: (el) => { el.querySelectorAll('.rs-pick').forEach((b => b.addEventListener('click', (() => Swal.close({ isConfirmed: true, value: b.dataset.v }))))); }
        });
        if (!r2 || !r2.isConfirmed || !r2.value) return;
        if (r2.value === 'add') {
          const d = workingCopy();
          if ((d[to] || []).some((x => !isPh(x) && String(x.id) === String(uid)))) return Swal.fire('มีชื่อนี้ใน ' + to + ' อยู่แล้ว', '', 'info');
          const phIdx = (d[to] || []).findIndex(isPh);
          const entry = { id: u.id, username: u.username, secondary_team: null, assigned_by: me() && me().username || '', _new: true };
          if (phIdx >= 0) d[to][phIdx] = entry; else (d[to] = d[to] || []).push(entry);
          (d._moves = d._moves || []).push(`${u.username}: เพิ่ม ${to} (ยังอยู่ ${fromTeam})`);
          d._summary = ''; window.rosterAutoSave();
          render();
          return;
        }
        if (r2.value === 'sec') {
          const d = workingCopy();
          const e = userEntry(d, uid);
          if (!e) return;
          e.secondary_team = to;
          (d._moves = d._moves || []).push(`${u.username}: รอง → ${to}`);
          d._summary = ''; window.rosterAutoSave();
          render();
          return;
        }
      }
    }
    const d = workingCopy();
    const prevEntry = userEntry(d, uid);
    if (useMulti()) {
      if (fromTeam) d[fromTeam] = (d[fromTeam] || []).filter((x => String(x.id) !== String(uid)));
      if ((d[to] || []).some((x => !isPh(x) && String(x.id) === String(uid)))) return Swal.fire('มีชื่อนี้ใน ' + to + ' อยู่แล้ว', '', 'info');
    } else {
      T.forEach((t => { d[t] = (d[t] || []).filter((x => String(x.id) !== String(uid))); }));
    }
    (d._moves = d._moves || []).push(`${u.username}: ${fromTeam || '-'} → ${to}`);
    if (to) {
      // แทนที่ placeholder "ขาดคน" ถ้ามี
      const phIdx = (d[to] || []).findIndex(isPh);
      const prevSec = (prevEntry && prevEntry.secondary_team && prevEntry.secondary_team !== to) ? prevEntry.secondary_team : null;
      const entry = { id: u.id, username: u.username, secondary_team: prevSec, assigned_by: me() && me().username || '', _new: true };
      if (phIdx >= 0) d[to][phIdx] = entry; else d[to].push(entry);
    }
    d._summary = ''; window.rosterAutoSave();
    render();
  };

  // ---------------------------------------------------------------- เปลี่ยนสถานะเป็น มาทำงาน (แก้ตารางวันหยุด + ให้เลือกเว็บ)
  window.rosterReturn = async function(uid) {
    if (!window.rosterIsAdmin()) return;
    const u = S.users.find((x => String(x.id) === String(uid)));
    if (!u) return;
    const code = (S.leaveByUser || {})[String(uid)] || '';
    const LB = STATUS_LB;
    const tomorrow = addDays(S.date, 1);
    const r = await Swal.fire({
      title: `<div style="font-size:15px;font-weight:900">เปลี่ยนสถานะ ${esc(u.username)} เป็น มาทำงาน</div>`,
      html: `<div style="font-size:11.5px;color:var(--k-mute);text-align:left;margin-bottom:10px">${esc(fmtDate(S.date))} — ตอนนี้สถานะคือ <b style="color:var(--k-tx)">${esc(LB[code] || code || 'ไม่มา')}</b> เลือกว่าจะแก้ตารางวันหยุดแบบไหน</div>
        <div style="display:flex;flex-direction:column;gap:8px;text-align:left">
          <label style="display:flex;gap:10px;align-items:flex-start;padding:10px 12px;border-radius:10px;border:1px solid var(--k-line2);background:var(--k-panel2);cursor:pointer">
            <input type="radio" name="rsRet" value="cancel" checked style="margin-top:3px">
            <span><b style="color:var(--k-tx-strong)">ยกเลิกสถานะ ${esc(LB[code] || code || 'ไม่มา')} ของวันนี้</b><br><span style="font-size:11.5px;color:var(--k-mute)">วันนี้กลายเป็นวันทำงานปกติ ไม่มีวันหยุดชดเชย</span></span>
          </label>
          <label style="display:flex;gap:10px;align-items:flex-start;padding:10px 12px;border-radius:10px;border:1px solid var(--k-line2);background:var(--k-panel2);cursor:pointer">
            <input type="radio" name="rsRet" value="swap" style="margin-top:3px">
            <span style="flex:1"><b style="color:var(--k-tx-strong)">ย้ายวันหยุดไปวันอื่น</b><br><span style="font-size:11.5px;color:var(--k-mute)">วันนี้มาทำงาน แล้วไปหยุดวันที่เลือกแทน (บันทึกเป็น TX สลับวันหยุด)</span>
              <div style="margin-top:8px;display:flex;align-items:center;gap:8px"><span style="font-size:12px;color:var(--k-tx3)">ไปหยุดวันที่</span><input id="rsRetDate" type="date" value="${tomorrow}" min="${S.date}" style="padding:6px 10px;border-radius:8px;border:1px solid var(--k-line2);background:var(--k-field);color:var(--k-tx-strong);font-weight:700;font-size:13px"></div>
            </span>
          </label>
        </div>`,
      background: '#0b1120', showCancelButton: true, confirmButtonText: 'ยืนยัน', cancelButtonText: 'ยกเลิก', confirmButtonColor: '#16a34a', cancelButtonColor: '#475569',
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
    const toTeam = await pickTeamPopup(u, '', { required: true, title: `${u.username} มาทำงานวันนี้ ลงเว็บไหน?`, note: 'เลือกเว็บก่อน ระบบถึงจะเปลี่ยนสถานะให้ (กด "ยกเลิก" = ไม่เปลี่ยนอะไร)', cancelText: 'ยกเลิก' });
    if (!toTeam) return;
    if (!canDo(String(u.id), toTeam)) return;
    Swal.fire({ title: 'กำลังเปลี่ยนสถานะ...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
    try {
      const { error } = await appDB.from('leave_requests').delete().eq('user_id', u.id).eq('leave_date', S.date);
      if (error) throw error;
      try { await appDB.from('leave_logs').insert({ action_type: 'ยกเลิก', user_id: u.id, username: u.username, actor_name: me() && me().username || 'Unknown', leave_date: S.date, department: S.dept }); } catch (e) {}
      let detail = `${u.username} → มาทำงาน (ยกเลิกสถานะ ${STATUS_LB[code] || code}) วันที่ ${S.date} — ลงเว็บ ${toTeam}`;
      if (mode === 'swap') {
        const { data: ex } = await appDB.from('leave_requests').select('id').eq('user_id', u.id).eq('leave_date', newDate);
        if (ex && ex.length) {
          const { error: uErr } = await appDB.from('leave_requests').update({ reason: 'TX' }).eq('id', ex[0].id);
          if (uErr) throw uErr;
        } else {
          const { error: iErr } = await appDB.from('leave_requests').insert([ { user_id: u.id, user_name: u.username, leave_date: newDate, reason: 'TX', status: 'approved' } ]);
          if (iErr) throw iErr;
        }
        try { await appDB.from('leave_logs').insert({ action_type: 'จอง [TX]', user_id: u.id, username: u.username, actor_name: me() && me().username || 'Unknown', leave_date: newDate, department: S.dept }); } catch (e) {}
        detail = `${u.username} → มาทำงาน ${S.date} ย้ายวันหยุดไป ${newDate} (TX) — ลงเว็บ ${toTeam}`;
      }
      try { await appDB.from('system_logs').insert([ { action_type: 'เปลี่ยนสถานะพนักงาน', performed_by: me() && me().username || '', target_details: detail } ]); } catch (e) {}
    } catch (e) {
      return Swal.fire('เปลี่ยนสถานะไม่สำเร็จ', e.message || String(e), 'error');
    }
    Swal.close();
    S.leaves.delete(String(uid));
    if (S.leaveByUser) delete S.leaveByUser[String(uid)];
    const GROUP = { X: 'off', X4: 'leave', KL: 'leave', PN: 'leave', TX: 'swapday', XX: 'shift', KP: 'absent' };
    if (S.leaveStat && code) { const g = GROUP[code] || 'other'; S.leaveStat[g] = Math.max(0, (S.leaveStat[g] || 0) - 1); }
    if (!S.active.some((x => String(x.id) === String(uid)))) S.active.push(u);
    const note = mode === 'swap' ? `ย้ายวันหยุดไป ${esc(fmtDate(newDate))}` : `ยกเลิกสถานะ ${esc(STATUS_LB[code] || code)}`;
    if (current()) {
      const d = workingCopy();
      teams().forEach((t => { d[t] = (d[t] || []).filter((x => String(x.id) !== String(uid))); }));
      const entry = { id: u.id, username: u.username, secondary_team: null, assigned_by: me() && me().username || '', _new: true };
      const phIdx = (d[toTeam] || []).findIndex(isPh);
      if (phIdx >= 0) d[toTeam][phIdx] = entry; else (d[toTeam] = d[toTeam] || []).push(entry);
      d._summary = ''; window.rosterAutoSave();
      render();
    } else {
      render();
      Swal.fire({ icon: 'success', title: 'เปลี่ยนสถานะแล้ว', text: `${u.username} → มาทำงาน (${note.replace(/<[^>]+>/g, '')}) — กดสุ่มเพื่อจัดตารางของวันนี้`, timer: 2000, showConfirmButton: false });
    }
  };

  // ---------------------------------------------------------------- เปลี่ยนสถานะเป็น ไม่มาวันนี้ (บันทึกสถานะในตารางวันหยุด + เอาออกจากเวร)
  window.rosterPickStatus = function(uid) { return window.rosterMarkAbsent(uid); };   // ลากมาวางที่แถบเปลี่ยนสถานะ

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
      title: `<div style="font-size:15px;font-weight:900">เปลี่ยนสถานะ ${esc(u.username)} วันนี้เป็น</div>`,
      html: `<div style="font-size:11.5px;color:var(--k-mute);text-align:left;margin-bottom:8px">${esc(fmtDate(S.date))} — สถานะนี้จะไปแสดงในตารางวันหยุด/ลางานด้วย และชื่อจะถูกเอาออกจากเวร (บันทึกให้อัตโนมัติ)</div><div style="display:flex;flex-direction:column;gap:6px;max-height:52vh;overflow-y:auto;padding:2px">${btns}</div>`,
      background: '#0b1120', showConfirmButton: false, showCancelButton: true, cancelButtonText: 'ยกเลิก', cancelButtonColor: '#475569',
      customClass: { popup: 'rounded-3xl border border-slate-700' },
      didOpen: (el) => { el.querySelectorAll('.rs-pick').forEach((b => b.addEventListener('click', (() => Swal.close({ isConfirmed: true, value: b.dataset.c }))))); }
    });
    if (!r || !r.isConfirmed || !r.value) return;
    const code = r.value;
    Swal.fire({ title: 'กำลังเปลี่ยนสถานะ...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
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
        await appDB.from('leave_logs').insert({ action_type: `จอง [${code}]`, user_id: u.id, username: u.username, actor_name: me() && me().username || 'Unknown', leave_date: S.date, department: S.dept });
      } catch (e) {}
      try {
        await appDB.from('system_logs').insert([ { action_type: 'เปลี่ยนสถานะพนักงาน', performed_by: me() && me().username || '', target_details: `${u.username} → ${STATUS_LB[code] || code} (${code}) วันที่ ${S.date} — เอาออกจากเวร ${S.dept} ${S.shift}` } ]);
      } catch (e) {}
    } catch (e) {
      return Swal.fire('เปลี่ยนสถานะไม่สำเร็จ', e.message || String(e), 'error');
    }
    // เอาออกจากตารางเวร: ถ้ามีร่างค้างอยู่ → แก้ในร่าง · ถ้าไม่มี → แก้ตารางที่บันทึกไว้แล้วเซฟทันที (ไม่ต้องกดบันทึกอีก)
    const strip = o => { let hit = []; teams().forEach((t => { const idx = (o[t] || []).findIndex((x => String(x.id) === String(uid))); if (idx >= 0) { hit.push(t); o[t][idx] = { username: PH, id: null, secondary_team: null }; } })); return hit; };
    let d = null, savedNow = false;
    if (S.draft) { d = S.draft; strip(d); }
    else if (S.saved && teams().some((t => (S.saved[t] || []).some((x => String(x.id) === String(uid)))))) {
      const clean = {};
      teams().forEach((t => { clean[t] = (S.saved[t] || []).map((x => Object.assign({}, x))); }));
      const hit = strip(clean);
      try {
        const { error } = await appDB.from('settings').upsert([ { key: rosterKey(), value: JSON.stringify(clean) } ]);
        if (error) throw error;
        S.saved = clean; savedNow = true;
        try { await appDB.from('system_logs').insert([ { action_type: 'ย้ายหน้าที่', performed_by: me() && me().username || '', target_details: `${S.dept} ${S.shift} ${S.date} — ${u.username}: ${hit.join('/')} → เอาออก (${STATUS_LB[code] || code})` } ]); } catch (e) {}
        if (typeof window.clearSettingCache === 'function') window.clearSettingCache();
        if (window._k36RsmCache) window._k36RsmCache = null;
        if (typeof window.debouncedBroadcast === 'function') window.debouncedBroadcast('duty-updates', 'force_reload', 200);
      } catch (e) { console.warn('[roster] absent autosave', e); d = workingCopy(); strip(d); }
    }
    S.leaves.add(String(uid));
    S.active = S.active.filter((x => String(x.id) !== String(uid)));
    S.leaveByUser = S.leaveByUser || {};
    S.leaveByUser[String(uid)] = code;
    const GROUP = { X: 'off', X4: 'leave', KL: 'leave', PN: 'leave', TX: 'swapday', XX: 'shift', KP: 'absent' };
    S.leaveStat = S.leaveStat || { off: 0, leave: 0, swapday: 0, shift: 0, absent: 0, other: 0 };
    S.leaveStat[GROUP[code] || 'other']++;
    if (d) { d._summary = ''; window.rosterAutoSave(); }
    Swal.fire({ icon: 'success', title: 'เปลี่ยนสถานะแล้ว', text: `${u.username} → ${STATUS_LB[code] || code}${savedNow ? ' · เอาออกจากตารางเวรแล้ว' : ''}`, timer: 1500, showConfirmButton: false });
    render();
  };

  window.rosterAddTo = async function(team) {
    if (!window.rosterIsAdmin()) return;
    const roster = current() || {};
    const assigned = new Set;
    teams().forEach((t => (roster[t] || []).forEach((u => { if (!isPh(u)) assigned.add(String(u.id)); }))));
    const inThis = new Set((roster[team] || []).filter((x => !isPh(x))).map((x => String(x.id))));
    const gmates = new Set; if (useGroupCover()) { const g = groupOf(team); if (g) g.forEach((w => { if (w !== team) (roster[w] || []).forEach((x => { if (!isPh(x)) gmates.add(String(x.id)); })); })); }
    const spare = useMulti() ? S.active.filter((u => !inThis.has(String(u.id)))) : S.active.filter((u => !inThis.has(String(u.id)) && (!assigned.has(String(u.id)) || gmates.has(String(u.id)))));
    if (coupleOn()) { const G = coupleGroupsFor(roster); spare.sort(((a, b) => (coupleBlocked(roster, team, a.id, G) ? 1 : 0) - (coupleBlocked(roster, team, b.id, G) ? 1 : 0))); }
    if (!spare.length) {
      const why = useMulti() ? 'ทุกคนอยู่ในเว็บนี้แล้ว'
        : useGroupCover() && !groupOf(team) ? `${team} ไม่ได้อยู่ห้องดิสร่วมกับเว็บไหน จึงไม่มีเพื่อนร่วมห้องมาช่วยได้`
        : useGroupCover() ? 'เพื่อนร่วมห้องอยู่ในเว็บนี้หมดแล้ว และไม่มีคนที่ยังไม่มีเว็บ'
        : 'ทุกคนถูกจัดลงเว็บหมดแล้ว';
      return Swal.fire('ไม่มีคนให้เพิ่ม', `${why} — ย้ายคนจากเว็บอื่นแทนได้`, 'info');
    }
    const CGa = coupleOn() ? coupleGroupsFor(roster) : [];
    const opts = spare.map((u => {
      const ok = canDo(u.id, team);
      const ago = daysAgo(u.id, team);
      const cl = coupleBlocked(roster, team, u.id, CGa);
      const note = (cl ? '<span style="color:#fca5a5;font-weight:800">คู่อยู่ตรงนี้แล้ว</span> · ' : '')
        + (gmates.has(String(u.id)) ? 'ร่วมห้อง · ' : '')
        + (!ok ? 'ไม่มีสิทธิ์' : (ago !== Infinity && ago <= gapFor(team) ? `เพิ่งทำ ${agoText(ago)}` : (ago === Infinity ? 'ไม่เคยทำ' : `ล่าสุด ${agoText(ago)}`)));
      return `<button type="button" data-u="${esc(String(u.id))}" class="rs-pick" ${ok ? '' : 'disabled'} style="display:flex;align-items:center;gap:8px;width:100%;text-align:left;padding:9px 12px;border-radius:10px;border:1px solid var(--k-line2);background:var(--k-panel2);color:var(--k-tx-strong);font-weight:800;font-size:13px;cursor:pointer;${ok ? '' : 'opacity:.4;cursor:not-allowed'}"><span style="flex:1">${esc(u.username)}</span><span style="font-size:11px;font-weight:600;color:var(--k-mute)">${note}</span></button>`;
    })).join('');
    const r = await Swal.fire({
      title: `<div style="font-size:15px;font-weight:900">เพิ่มคนเข้า ${team}</div>`,
      html: `<div style="font-size:11.5px;font-weight:700;color:var(--k-mute);text-align:left;margin:-6px 2px 8px;line-height:1.6">${useGroupCover() && groupOf(team) ? 'เลือกได้เฉพาะเพื่อนร่วมห้องดิสเดียวกัน (' + esc(groupOf(team).filter((w => w !== team)).join(' · ')) + ') และคนที่ยังไม่มีเว็บ' : useGroupCover() ? `${esc(team)} ไม่ได้อยู่ห้องร่วมกับเว็บไหน — เลือกได้เฉพาะคนที่ยังไม่มีเว็บ` : 'เลือกได้เฉพาะคนที่ยังไม่มีเว็บ'}</div>`
        + `<div style="display:flex;flex-direction:column;gap:6px;max-height:52vh;overflow-y:auto;padding:4px 2px">${opts}</div>`,
      background: '#0b1120', showConfirmButton: false, showCancelButton: true, cancelButtonText: 'ปิด', cancelButtonColor: '#475569',
      customClass: { popup: 'rounded-3xl border border-slate-700' },
      didOpen: (el) => { el.querySelectorAll('.rs-pick').forEach((b => b.addEventListener('click', (() => Swal.close({ isConfirmed: true, value: b.dataset.u }))))); }
    });
    if (!r || !r.isConfirmed || !r.value) return;
    const u = findUser(r.value);
    if (!u) return;
    if (!canDo(u.id, team)) return;
    const d = workingCopy();
    const phIdx = (d[team] || []).findIndex(isPh);
    const entry = { id: u.id, username: u.username, secondary_team: null, assigned_by: me() && me().username || '', _new: true };
    if (gmates.has(String(u.id))) entry.group_cover = true;
    if (phIdx >= 0) d[team][phIdx] = entry; else d[team].push(entry);
    d._summary = ''; window.rosterAutoSave();
    render();
  };

  // ---------------------------------------------------------------- ล็อกคนไว้เว็บ (modal)
  window.rosterWebLock = async function(team) {
    if (!window.rosterIsAdmin()) return;
    const box = Object.assign({}, (S.wlock || {})[team] || {});
    // รายชื่อ: คนที่มาทำงานวันนี้ + คนที่ถูกล็อกไว้แล้ว (เผื่อวันนี้เขาหยุด จะได้ยังเห็นและปลดได้)
    const pool = S.active.slice();
    Object.keys(box).forEach((id => { if (!pool.some((u => String(u.id) === id))) { const u = findUser(id); if (u) pool.push(u); } }));
    pool.sort(((a, b) => String(a.username).localeCompare(String(b.username), 'th')));
    let draft = {};
    Object.keys(box).forEach((id => { if (lockAlive(box[id])) draft[id] = { until: box[id].until || null }; }));
    const days = () => { const el = document.getElementById('rsLkDays'); return Math.max(0, Math.min(365, parseInt(el && el.value, 10) || 0)); };
    const untilOf = n => { if (!n) return null; const d = new Date(S.date + 'T00:00:00'); d.setDate(d.getDate() + n - 1); return d.toISOString().slice(0, 10); };
    const rowsHtml = () => pool.map((u => {
      const id = String(u.id);
      const on = !!draft[id];
      const other = !on ? lockedWebOf(id) : '';
      const ok = canDo(u.id, team);
      const note = other && other !== team ? `<span style="color:#fbbf24">ล็อกอยู่ที่ ${esc(other)}</span>`
        : !ok ? '<span style="color:var(--k-mute)">ไม่มีสิทธิ์เว็บนี้</span>'
        : on ? `<span style="color:#86efac">${draft[id].until ? 'ถึง ' + esc(thDate(draft[id].until)) : 'ไม่มีกำหนด'}</span>`
        : '';
      return `<label style="display:flex;align-items:center;gap:9px;padding:7px 11px;border-radius:10px;border:1px solid ${on ? 'rgba(99,102,241,.5)' : 'var(--k-line2)'};background:${on ? 'rgba(99,102,241,.12)' : 'var(--k-panel2)'};cursor:pointer">
        <input type="checkbox" data-lk="${esc(id)}" ${on ? 'checked' : ''} style="width:16px;height:16px;cursor:pointer">
        <span style="flex:1;font-size:12.5px;font-weight:800;color:var(--k-tx-strong)">${esc(u.username)}</span>
        <span style="font-size:11px;font-weight:700">${note}</span></label>`;
    })).join('');
    const r = await Swal.fire({
      title: `<div style="font-size:15px;font-weight:900">ล็อกคนไว้เว็บ ${esc(team)}</div>`,
      html: `<div style="text-align:left;font-size:11.5px;font-weight:700;color:var(--k-mute);margin:-4px 2px 9px;line-height:1.65">
          คนที่ล็อกไว้จะได้เว็บนี้ทุกครั้งที่กดสุ่ม ไม่สนกฎเว้นซ้ำและกฎคู่แฟน<br>
          ล็อกผูกกับแผนกและกะ ไม่ผูกกับวัน · หมดวันแล้วปลดเอง</div>
        <div style="display:flex;align-items:center;gap:8px;margin-bottom:10px;padding:9px 11px;border-radius:10px;background:var(--k-sunk);border:1px solid var(--k-line2)">
          <span style="font-size:12px;font-weight:800;color:var(--k-tx2)">ล็อกไว้</span>
          <input id="rsLkDays" type="number" min="0" max="365" value="7" style="width:76px;padding:5px 8px;border-radius:8px;border:1px solid var(--k-line2);background:var(--k-panel2);color:var(--k-tx-strong);font-size:12.5px;font-weight:800;text-align:center">
          <span style="font-size:12px;font-weight:800;color:var(--k-tx2)">วัน</span>
          <span id="rsLkUntil" style="flex:1;font-size:11.5px;font-weight:700;color:var(--k-mute)"></span>
        </div>
        <div id="rsLkList" style="display:flex;flex-direction:column;gap:6px;max-height:46vh;overflow-y:auto">${rowsHtml()}</div>`,
      width: 560, background: '#0b1120',
      showCancelButton: true, confirmButtonText: 'บันทึกล็อก', cancelButtonText: 'ปิด',
      confirmButtonColor: '#4f46e5', cancelButtonColor: '#475569',
      customClass: { popup: 'rounded-3xl border border-slate-700' },
      didOpen: (el) => {
        const upd = () => {
          const n = days();
          el.querySelector('#rsLkUntil').textContent = n ? `ถึง ${thDate(untilOf(n))} (รวมวันนี้)` : 'ไม่มีกำหนด — ล็อกจนกว่าจะปลดเอง';
        };
        upd();
        el.querySelector('#rsLkDays').addEventListener('input', upd);
        el.addEventListener('change', (ev => {
          const cb = ev.target.closest('input[data-lk]');
          if (!cb) return;
          const id = cb.dataset.lk;
          if (cb.checked) {
            if (!canDo(id, team)) { cb.checked = false; return Swal.showValidationMessage('คนนี้ไม่มีสิทธิ์เว็บนี้ ไปเปิดสิทธิ์ก่อน'); }
            Swal.resetValidationMessage();
            draft[id] = { until: untilOf(days()) };
          } else delete draft[id];
          el.querySelector('#rsLkList').innerHTML = rowsHtml();
        }));
      },
      preConfirm: () => ({ days: days(), ids: Object.keys(draft) })
    });
    if (!r || !r.isConfirmed) return;
    const until = untilOf(r.value.days);
    const who = me() && me().username || '';
    const now = new Date().toISOString();
    // เขียนทับเฉพาะเว็บนี้ · คนที่ติ๊กใหม่ให้ถอนล็อกจากเว็บอื่นก่อน (คนเดียวล็อกได้เว็บเดียว)
    const L = {};
    Object.keys(S.wlock || {}).forEach((w => {
      const keep = {};
      Object.keys(S.wlock[w]).forEach((id => {
        if (w === team) return;
        if (r.value.ids.includes(id)) return;
        if (!lockAlive(S.wlock[w][id])) return;
        keep[id] = S.wlock[w][id];
      }));
      if (Object.keys(keep).length) L[w] = keep;
    }));
    if (r.value.ids.length) {
      L[team] = {};
      r.value.ids.forEach((id => {
        const old = (S.wlock[team] || {})[id];
        L[team][id] = { until: until, by: old && old.by || who, at: old && old.at || now };
      }));
    }
    try {
      const { error } = await appDB.from('settings').upsert([ { key: webLockKey(), value: JSON.stringify(L) } ]);
      if (error) throw error;
      S.wlock = normWebLock(L);
      try {
        const nm = r.value.ids.map((id => window.rsCoupleNameOf(id) || id)).join(', ');
        await appDB.from('system_logs').insert([ { action_type: 'ล็อกอยู่ต่อ', performed_by: who,
          target_details: `${S.dept} ${S.shift} — ${team}: ${r.value.ids.length ? nm : 'ปลดล็อกทั้งหมด'}${r.value.ids.length ? ' · ' + (until ? 'ถึง ' + until : 'ไม่มีกำหนด') : ''}` } ]);
      } catch (e) {}
      render();
      Swal.fire({ icon: 'success', title: 'บันทึกล็อกแล้ว', text: r.value.ids.length ? `${r.value.ids.length} คนจะอยู่ ${team} ${until ? 'ถึง ' + thDate(until) : 'จนกว่าจะปลด'}` : `ปลดล็อก ${team} หมดแล้ว`, timer: 2200, showConfirmButton: false });
    } catch (e) { Swal.fire('บันทึกไม่สำเร็จ', e.message || String(e), 'error'); }
  };

  // ---------------------------------------------------------------- รายชื่อคู่ (modal)
  // รายการคู่เก็บที่เดียว (settings.duty_couples) ใช้ร่วมทุกแผนกทุกกะ
  // เก็บเป็นคู่ ไม่ใช่ช่องในแต่ละคน เพราะคู่เป็นของสองคนพร้อมกัน ใส่ข้างเดียวกฎจะไม่ทำงาน
  window.rsCouplesEdit = async function() {
    if (!window.rosterIsAdmin()) return false;
    // ต้องใช้รายชื่อทุกแผนก ไม่ใช่เฉพาะแท็บที่เปิดอยู่ ไม่งั้นจับคู่ผู้สอนกับพนักงานไม่ได้
    const users = (S.allUsers || S.users || []).slice()
      .sort(((a, b) => String(a.username).localeCompare(String(b.username), 'th')));
    const deptOf = u => { const d = window.normDept(u && u.department); return typeof window.leaveDeptLabel === 'function' ? (window.leaveDeptLabel(d) || d) : d; };
    const nameOf = id => { const u = users.find((x => String(x.id) === String(id))); return u ? u.username : '(ไม่พบชื่อ · id ' + id + ')'; };
    const fullOf = id => { const u = users.find((x => String(x.id) === String(id))); return u ? `${u.username} · ${deptOf(u)}` : nameOf(id); };
    let draft = (S.couples || []).map((p => p.slice()));
    const opts = sel => '<option value="">— เลือกชื่อ —</option>' + users.map((u =>
      `<option value="${esc(String(u.id))}"${String(sel) === String(u.id) ? ' selected' : ''}>${esc(u.username)} · ${esc(deptOf(u))}</option>`)).join('');
    const listHtml = () => draft.length
      ? draft.map(((p, i) => `<div style="display:flex;align-items:center;gap:8px;padding:7px 10px;border-radius:10px;border:1px solid var(--k-line2);background:var(--k-panel2)">
          <span class="material-icons" style="font-size:15px;color:#f472b6">favorite</span>
          <span style="flex:1;font-size:12.5px;font-weight:800;color:var(--k-tx-strong)">${esc(fullOf(p[0]))} &nbsp;—&nbsp; ${esc(fullOf(p[1]))}</span>
          <button type="button" data-del="${i}" style="padding:3px 10px;border-radius:8px;border:1px solid rgba(239,68,68,.45);background:rgba(239,68,68,.14);color:#fca5a5;font-size:11px;font-weight:800;cursor:pointer">ลบ</button>
        </div>`)).join('')
      : '<div style="padding:14px;text-align:center;font-size:12px;color:var(--k-mute)">ยังไม่มีคู่ในรายการ</div>';
    const r = await Swal.fire({
      title: '<div style="font-size:15px;font-weight:900">รายชื่อคู่ที่ห้ามอยู่ด้วยกัน</div>',
      html: `<div style="text-align:left;font-size:11.5px;font-weight:700;color:var(--k-mute);margin:-4px 2px 10px;line-height:1.65">
          เลือกได้ทุกแผนก จับคู่ผู้สอนกับพนักงานได้ · ใช้ร่วมทุกแผนกทุกกะ<br>
          เปิดใช้จริงด้วยสวิตช์ "ห้ามคู่แฟนอยู่เว็บเดียวกัน" ซึ่งใช้ทุกแท็บ · กฎดูเฉพาะคนที่อยู่วันและกะเดียวกัน<br>
          ลบคนออกจากระบบแล้วคู่นั้นจะขึ้นว่าไม่พบชื่อ ลบคู่นั้นทิ้งได้เลย</div>
        <div style="display:flex;gap:8px;align-items:flex-end;margin-bottom:10px">
          <div style="flex:1;min-width:0">
            <input id="rsCpFa" type="text" placeholder="พิมพ์ค้นหาชื่อ…" autocomplete="off" style="width:100%;margin:0 0 4px;padding:6px 9px;border-radius:9px;border:1px solid var(--k-line2);background:var(--k-panel2);color:var(--k-tx-strong);font-size:12px;font-weight:700">
            <select id="rsCpA" class="swal2-select" size="6" style="width:100%;margin:0;font-size:12px">${opts()}</select>
          </div>
          <span style="color:#f472b6;font-weight:900;padding-bottom:30px">+</span>
          <div style="flex:1;min-width:0">
            <input id="rsCpFb" type="text" placeholder="พิมพ์ค้นหาชื่อ…" autocomplete="off" style="width:100%;margin:0 0 4px;padding:6px 9px;border-radius:9px;border:1px solid var(--k-line2);background:var(--k-panel2);color:var(--k-tx-strong);font-size:12px;font-weight:700">
            <select id="rsCpB" class="swal2-select" size="6" style="width:100%;margin:0;font-size:12px">${opts()}</select>
          </div>
          <button type="button" id="rsCpAdd" style="padding:7px 14px;border-radius:10px;border:1px solid rgba(34,197,94,.45);background:rgba(34,197,94,.16);color:#86efac;font-size:12px;font-weight:900;cursor:pointer;margin-bottom:24px">เพิ่ม</button>
        </div>
        <div id="rsCpList" style="display:flex;flex-direction:column;gap:6px;max-height:46vh;overflow-y:auto">${listHtml()}</div>`,
      width: 620, background: '#0b1120',
      showCancelButton: true, confirmButtonText: 'บันทึก', cancelButtonText: 'ปิด',
      confirmButtonColor: '#b8901f', cancelButtonColor: '#475569',
      customClass: { popup: 'rounded-3xl border border-slate-700' },
      didOpen: (el) => {
        const redraw = () => { el.querySelector('#rsCpList').innerHTML = listHtml(); };
        // ช่องค้นหาเหนือรายชื่อแต่ละข้าง — คนเยอะเกินกว่าจะไล่หาด้วยตา
        // พิมพ์แล้วกรองทั้งชื่อและแผนก · เหลือคนเดียวเลือกให้เลย จะได้กดน้อยลง
        const filt = (inpId, selId) => {
          const inp = el.querySelector(inpId), sel = el.querySelector(selId);
          if (!inp || !sel) return;
          inp.addEventListener('input', (() => {
            const q = inp.value.trim().toLowerCase();
            const keep = users.filter((u => !q
              || String(u.username).toLowerCase().indexOf(q) >= 0
              || String(deptOf(u)).toLowerCase().indexOf(q) >= 0));
            sel.innerHTML = '<option value="">— เลือกชื่อ —</option>' + keep.map((u =>
              `<option value="${esc(String(u.id))}">${esc(u.username)} · ${esc(deptOf(u))}</option>`)).join('');
            if (keep.length === 1) sel.value = String(keep[0].id);
            if (!keep.length) sel.innerHTML = '<option value="">— ไม่เจอชื่อนี้ —</option>';
          }));
          inp.addEventListener('keydown', (ev => { if (ev.key === 'Enter') { ev.preventDefault(); el.querySelector('#rsCpAdd').click(); } }));
        };
        filt('#rsCpFa', '#rsCpA');
        filt('#rsCpFb', '#rsCpB');
        el.addEventListener('click', (ev => {
          const del = ev.target.closest('button[data-del]');
          if (del) { draft.splice(+del.dataset.del, 1); redraw(); return; }
          if (!ev.target.closest('#rsCpAdd')) return;
          const a = el.querySelector('#rsCpA').value, b = el.querySelector('#rsCpB').value;
          if (!a || !b) return Swal.showValidationMessage('เลือกให้ครบทั้งสองชื่อ');
          if (a === b) return Swal.showValidationMessage('เลือกคนเดียวกันสองช่องไม่ได้');
          const dup = draft.some((p => (p[0] === a && p[1] === b) || (p[0] === b && p[1] === a)));
          if (dup) return Swal.showValidationMessage('คู่นี้มีอยู่แล้ว');
          Swal.resetValidationMessage();
          draft.push([ a, b ]);
          el.querySelector('#rsCpA').value = ''; el.querySelector('#rsCpB').value = '';
          [ '#rsCpFa', '#rsCpFb' ].forEach((id => { const i2 = el.querySelector(id); if (i2) { i2.value = ''; i2.dispatchEvent(new Event('input')); } }));
          redraw();
        }));
      },
      preConfirm: () => normCouples(draft)
    });
    if (!r || !r.isConfirmed) return false;
    try {
      const { error } = await appDB.from('settings').upsert([ { key: 'duty_couples', value: JSON.stringify(r.value) } ]);
      if (error) throw error;
      S.couples = r.value;
      if (typeof window.clearSettingCache === 'function') window.clearSettingCache('duty_couples');
      render();
      Swal.fire({ icon: 'success', title: 'บันทึกแล้ว', text: `เก็บไว้ ${r.value.length} คู่`, timer: 1500, showConfirmButton: false });
      return true;
    } catch (e) {
      Swal.fire('บันทึกไม่สำเร็จ', e.message || String(e), 'error');
      return false;
    }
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
      title: `<div style="font-size:15px;font-weight:900">สิทธิ์เว็บ — ใครทำเว็บไหนได้ (${esc(currentTab().label)})</div>`,
      html: `<div style="text-align:left;font-size:11.5px;color:var(--k-mute);margin-bottom:8px">ติ๊กเว็บที่พนักงานคนนั้นทำได้ · ใช้ร่วมกับหน้าจัดหน้าที่เดิม</div>
        <div style="max-height:60vh;overflow:auto;border:1px solid var(--k-line);border-radius:12px"><table style="border-collapse:collapse;width:100%"><thead><tr><th style="position:sticky;left:0;background:var(--k-panel);z-index:1"></th>${head}</tr></thead><tbody>${rows}</tbody></table></div>`,
      width: Math.min(900, window.innerWidth - 24), background: '#0b1120',
      showCancelButton: true, confirmButtonText: 'บันทึกสิทธิ์', cancelButtonText: 'ปิด', confirmButtonColor: '#b8901f', cancelButtonColor: '#475569',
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
    try { await appDB.from('system_logs').insert([ { action_type: 'ตั้งค่าสิทธิ์เว็บ (' + S.dept + ')', performed_by: me() && me().username || '', target_details: 'แก้จากหน้าจัดหน้าที่ใหม่' } ]); } catch (e) {}
    Swal.fire({ icon: 'success', title: 'บันทึกสิทธิ์แล้ว', timer: 1000, showConfirmButton: false });
    render();
  };

  // ---------------------------------------------------------------- ย้อนหลัง
  window.rosterOpenHistory = async function() {
    const H = { view: 'roster', week: 0, dept: S.dept, shift: SHIFTS.includes(S.shift) ? S.shift : SHIFTS[0], cache: {}, logs: null, fDay: '', fType: '', q: '' };
    const tabsAll = S.tabs || DEFAULT_TABS;
    const tabByDept = d => tabsAll.find((t => t.dept === d)) || { label: d, dept: d, hide: [] };
    const teamsOf = d => { const hide = tabByDept(d).hide || []; return allTeams().filter((t => !hide.includes(t))); };
    const DAY_TH = [ 'อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัส', 'ศุกร์', 'เสาร์' ];
    const weekStart = off => {
      const base = new Date(S.date + 'T00:00:00');
      base.setDate(base.getDate() - base.getDay() + off * 7);
      return new Date(base - base.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
    };
    const fmtShort = d => { try { return new Date(d + 'T00:00:00').toLocaleDateString('th-TH', { day: 'numeric', month: 'short' }); } catch (e) { return d; } };
    const fmtTs = ts => { try { return new Date(ts).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ts; } };
    const pillStyle = on => `height:30px;padding:0 12px;border-radius:999px;font-size:12px;font-weight:800;border:1px solid ${on ? '#E8C15A' : 'var(--k-line2)'};background:${on ? '#E8C15A' : 'transparent'};color:${on ? '#1b1406' : 'var(--k-tx3)'};cursor:pointer`;

    // ---------- มุมมอง 1: ตารางเวรรายสัปดาห์
    const loadWeek = async () => {
      const start = weekStart(H.week);
      const days = []; for (let i = 0; i < 7; i++) days.push(addDays(start, i));
      const keys = days.map((d => `duty_roster_${H.dept}_${d}_${H.shift}`));
      const ck = keys.join('|');
      if (!H.cache[ck]) {
        const { data } = await appDB.from('settings').select('key, value').in('key', keys);
        const map = {};
        (data || []).forEach((r => { try { map[r.key] = JSON.parse(r.value); } catch (e) {} }));
        H.cache[ck] = map;
      }
      return { days: days, map: H.cache[ck], start: start };
    };
    const weekTable = ({ days, map }) => {
      const T = teamsOf(H.dept);
      const today = todayStr();
      const rows = days.map(((d, i) => {
        const ro = map[`duty_roster_${H.dept}_${d}_${H.shift}`];
        const isToday = d === today, isSel = d === S.date;
        const line = u => `<div class="rh-nm${isMe(u) ? ' me' : ''}">${esc(u.username)}${u.secondary_team ? `<small>รอง ${esc(u.secondary_team)}</small>` : ''}</div>`;
        const cells = ro ? T.map((t => `<td>${(ro[t] || []).filter((u => !isPh(u))).map(line).join('') || '<span class="rh-none">-</span>'}</td>`)).join('') : `<td colspan="${T.length}" class="rh-empty">ไม่มีตาราง</td>`;
        return `<tr class="${isToday ? 'today' : ''}${isSel ? ' sel' : ''}"><th class="d"><b>${DAY_TH[i]}</b><span>${esc(fmtShort(d))}${isToday ? ' · วันนี้' : ''}</span></th>${cells}</tr>`;
      })).join('');
      return `<table class="rh-tbl"><thead><tr><th class="d">วัน</th>${T.map((t => `<th>${esc(t)}</th>`)).join('')}</tr></thead><tbody>${rows}</tbody></table>`;
    };
    const rangeText = start => `${fmtShort(start)} – ${fmtShort(addDays(start, 6))}`;

    // ---------- มุมมอง 2: ประวัติระบบ (ใครทำอะไร) — รวมของหน้าเดิม + หน้าใหม่
    const LOG_TYPES = [ 'สุ่มแนะนำเพื่อน', 'จัดหน้าที่หลัก', 'จัดหน้าที่รอง', 'สุ่มจัดหน้าที่', 'จัดหน้าที่', 'ย้ายหน้าที่', 'ล้างตารางงาน', 'กู้คืนตารางงาน', 'แจกงานรอง', 'ล้างงานรอง', 'ล็อกอยู่ต่อ', 'จัดซัพพอร์ต', 'รวมห้อง Discord', 'ประเมินงานผู้สอน', 'เปลี่ยนสถานะพนักงาน', 'ตั้งค่าจัดหน้าที่', 'ตั้งค่าแท็บจัดหน้าที่', 'ตั้งค่าสิทธิ์เว็บ (' + H.dept + ')', 'ตั้งค่าเว้นซ้ำเว็บ (' + H.dept + ')' ];
    const TAG = { 'สุ่มแนะนำเพื่อน': ['#8b5cf6', 'แนะนำเพื่อน'], 'จัดหน้าที่หลัก': ['#16a34a', 'จัดหน้าที่หลัก'], 'จัดหน้าที่รอง': ['#0ea5e9', 'จัดหน้าที่รอง'], 'สุ่มจัดหน้าที่': ['#16a34a', 'จัดหน้าที่หลัก'], 'จัดหน้าที่': ['#16a34a', 'จัดหน้าที่'], 'ย้ายหน้าที่': ['#7c3aed', 'ย้ายหน้าที่'], 'ล้างตารางงาน': ['#dc2626', 'ล้างตาราง'], 'กู้คืนตารางงาน': ['#0891b2', 'กู้คืนตาราง'], 'แจกงานรอง': ['#0ea5e9', 'จัดหน้าที่รอง'], 'ล้างงานรอง': ['#0369a1', 'ล้างงานรอง'], 'ล็อกอยู่ต่อ': ['#6366f1', 'ล็อกอยู่ต่อ'], 'จัดซัพพอร์ต': ['#0d9488', 'ซัพพอร์ต'], 'รวมห้อง Discord': ['#4f46e5', 'ห้อง Discord'], 'ประเมินงานผู้สอน': ['#d97706', 'ประเมินผู้สอน'], 'เปลี่ยนสถานะพนักงาน': ['#f59e0b', 'เปลี่ยนสถานะ'] };
    const tagOf = t => TAG[t] || ['#475569', t.replace(/ \(.*\)$/, '')];
    const ALIAS = { 'สุ่มจัดหน้าที่': 'จัดหน้าที่หลัก', 'แจกงานรอง': 'จัดหน้าที่รอง', 'ย้ายหน้าที่': 'จัดหน้าที่หลัก' };
    const canon = t => ALIAS[t] || t;
    const loadLogs = async () => {
      if (H.logs && H.logsDept === H.dept) return H.logs;
      H.logsDept = H.dept;
      const { data } = await appDB.from('system_logs').select('id, action_type, performed_by, target_details, created_at').in('action_type', LOG_TYPES).order('created_at', { ascending: false }).limit(300);
      // กรองให้เหลือของแผนกนี้ (log เก่าระบุแผนกใน text)
      const dept = H.dept;
      H.logs = (data || []).filter((l => {
        const d = String(l.target_details || '');
        if (/ตั้งค่า/.test(l.action_type)) return true;
        return d.includes(dept) || !/\b(AM|OD|AMQL|ODQL|TRAINER)\b/.test(d);
      }));
      const moves = H.logs.filter((l => l.action_type === 'ย้ายหน้าที่')), used = new Set();
      H.logs.forEach((g => {
        if (g.action_type !== 'จัดหน้าที่หลัก') return;
        const m = moves.find((x => !used.has(x.id) && x.performed_by === g.performed_by && Math.abs(new Date(x.created_at) - new Date(g.created_at)) <= 10000));
        if (m) { used.add(m.id); g._mv = m; }
      }));
      const keyOf = l => { const d = String(l.target_details || ''); return ((d.match(/\d{4}-\d{2}-\d{2}/) || [ '' ])[0]) + '|' + (SHIFTS.find((x => d.includes(x))) || ''); };
      const baseOf = {};
      H.logs.filter((l => !used.has(l.id))).reverse().forEach((l => {
        const k = keyOf(l), t = l.action_type;
        if (t === 'ล้างตารางงาน') delete baseOf[k];
        else if (t === 'จัดหน้าที่หลัก' && !l._mv) { baseOf[k] = l; l._after = []; }
        else if ((l._mv || t === 'ย้ายหน้าที่') && baseOf[k]) { baseOf[k]._after.push(l); used.add(l.id); }
      }));
      H.logs = H.logs.filter((l => !used.has(l.id)));
      return H.logs;
    };
    const tidy = l => {
      const raw = String(l.target_details || '');
      const date = (raw.match(/\d{4}-\d{2}-\d{2}/) || [])[0] || '';
      const sh = SHIFTS.find((x => raw.includes(x))) || '';
      let d = raw.replace(/\s*\([^()]*\d{4}-\d{2}-\d{2}[^()]*\)\s*(:?)/g, '$1 ').replace(/^\S+ \S+ \d{4}-\d{2}-\d{2} — /, '').replace(/แผนก\s+\S+/g, '').trim();
      if (d.indexOf(l.action_type) === 0) d = d.slice(l.action_type.length);
      d = d.replace(/^[\s—→:]+/, '').replace(/\s*—\s*\S*\s*$/, (m => /—\s*\S+\s*$/.test(m) && !tabsAll.some((t => m.includes(t.dept))) ? m : '')).replace(/\s{2,}/g, ' ').trim();
      const webs = d.split(' | ').map((x => x.match(/^(\S+): (.*)$/)));
      const ref = l.action_type === 'สุ่มแนะนำเพื่อน' && raw.match(/^(.*) (\S+) \(แผนก[^)]*\): (.*)$/);
      let html = '';
      if (ref) {
        const act = ref[1], who = act.match(/^เอา (.+) ออก$/) || act.match(/^เพิ่ม (.+) เอง$/);
        const ppl = ref[3].trim() === '-' ? [] : ref[3].split(', ').map((x => x.split(' จาก ')));
        const label = act === 'ล้าง' ? 'ล้างรายชื่อ' : act === 'สุ่มหลังบันทึกเวร' ? 'สุ่มตอนบันทึกเวร' : who ? (act.indexOf('เอา') === 0 ? 'ลบ ' : 'เพิ่ม ') + who[1] + (act.indexOf('เอา') === 0 ? ' ออก' : ' เอง') : act;
        html = `<span class="s${act.indexOf('เอา') === 0 || act === 'ล้าง' ? ' del' : act.indexOf('เพิ่ม') === 0 ? ' add' : ''}">${esc(label)}</span><span class="m">${esc(ref[2])} · ${ppl.length ? (who ? (act.indexOf('เอา') === 0 ? 'เหลือ ' : 'รวม ') : '') + ppl.length + ' คน' : 'ไม่มีคน'}</span>${ppl.length ? `<span class="pg">${ppl.map((x => `<span class="p">${esc(x[0])}${x[1] ? `<em>${esc(x[1])}</em>` : ''}</span>`)).join('')}</span>` : ''}`;
      } else if (webs.length > 1 && webs.every(Boolean)) {
        const full = webs.filter((m => m[2].trim() && m[2].trim() !== '-'));
        const people = full.reduce(((n, m) => n + m[2].split(',').filter((x => x.trim())).length), 0);
        html = `<span class="s">${people} คน · ${full.length} เว็บ${full.length < webs.length ? ` · ว่าง ${webs.length - full.length} เว็บ` : ''}</span><span class="wg">` + full.map((m => `<span class="w"><i>${esc(m[1])}</i><span>${m[2].split(',').map((x => esc(x.trim()).replace(/\s*\((รอง[^)]*)\)/, ' <em>$1</em>'))).filter(Boolean).map((x => `<u>${x}</u>`)).join('')}</span></span>`)).join('') + `</span>`;
      } else {
        html = esc(d.replace(/(\S+): - →/g, '$1 →').replace(/(\S+): (\S+) →/g, '$1 $2 →') || raw || '-');
      }
      return { html: html, sub: [ date ? 'เวร ' + fmtShort(date) : '', sh ? window.shiftLabel(sh) : '' ].filter(Boolean).join(' · ') };
    };
    const logList = () => {
      const logs = H.logs || [];
      const q = H.q.trim().toLowerCase();
      const base = logs.filter((l => {
        if (H.fDay && String(l.created_at).slice(0, 10) !== H.fDay) return false;
        if (q && !(String(l.performed_by || '') + ' ' + String(l.target_details || '') + ' ' + String(l._mv && l._mv.target_details || '') + ' ' + (l._after || []).map((x => String(x.target_details || '') + ' ' + String(x._mv && x._mv.target_details || ''))).join(' ')).toLowerCase().includes(q)) return false;
        return true;
      }));
      const count = {};
      base.forEach((l => { const t = canon(l.action_type); count[t] = (count[t] || 0) + 1; }));
      const rows = base.filter((l => !H.fType || canon(l.action_type) === H.fType));
      const tiles = Object.keys(count).sort(((x, y) => count[y] - count[x])).map((t => `<button type="button" class="rh-tile${t === H.fType ? ' on' : ''}" data-ft="${esc(t)}"><span class="tag" style="background:${tagOf(t)[0]}">${esc(tagOf(t)[1])}</span><b>${count[t]}</b></button>`)).join('');
      const head = `<div class="rh-sum">${H.fDay ? esc(fmtShort(H.fDay)) : 'ทุกวัน'} · รวม ${base.length} รายการ จาก ${new Set(base.map((l => l.performed_by || '-'))).size} คน${H.fType ? ` · กำลังดู "${esc(tagOf(H.fType)[1])}" ${rows.length} รายการ — กดที่กล่องเดิมอีกครั้งเพื่อดูทั้งหมด` : ' · กดที่กล่องเพื่อดูเฉพาะหัวข้อนั้น'}</div><div class="rh-tiles">${tiles}</div>`;
      if (!rows.length) return head + `<div style="padding:24px;text-align:center;font-size:12.5px;color:var(--k-mute2);font-weight:700">ไม่พบรายการ</div>`;
      return head + `<div class="rh-rows">` + rows.map((l => {
        const [col, lb] = tagOf(canon(l.action_type)), t = tidy(l), mv = l._mv ? tidy(l._mv).html : l.action_type === 'ย้ายหน้าที่' ? t.html : '';
        if (l._after && l._after.length) {
          const last = l._after[l._after.length - 1], moved = [];
          const lines = l._after.slice().reverse().map((x => { const h = tidy(x._mv || x).html; h.replace(/(?:^|, )(\S+)(?= )/g, ((m, n) => { moved.push(n); return m; })); return `<span class="mvl"><small>${esc(fmtTs(x.created_at))} · ${esc(x.performed_by || '-')}</small>${h}</span>`; })).join('');
          let ro = tidy(last._mv ? last : l).html;
          [ ...new Set(moved) ].forEach((n => { ro = ro.split('<u>' + esc(n) + ' ').join('<u class="mvd">' + esc(n) + ' ').split('<u>' + esc(n) + '</u>').join('<u class="mvd">' + esc(n) + '</u>'); }));
          t.html = ro.replace('</span><span class="wg">', ' · ตารางล่าสุดหลังย้าย</span><span class="wg">') + `<span class="rh-mvs"><span class="s mv">ย้ายหลังจัด ${l._after.length} ครั้ง</span>${lines}</span>`;
        } else if (mv) t.html = `<span class="s mv">ย้าย</span><span class="mvt">${mv}</span>` + (l._mv ? `<details class="rh-more" onclick="event.stopPropagation()"><summary>ดูตารางหลังย้าย</summary>${t.html}</details>` : '');
        return `<div class="rh-row" title="${esc(l.target_details || '')}"><span class="ts">${esc(fmtTs(l.created_at))}</span><b>${esc(l.performed_by || '-')}</b>${H.fType ? '' : `<span class="tag" style="background:${col}">${esc(lb)}</span>`}<span class="dt">${t.html}${t.sub ? `<small>${esc(t.sub)}</small>` : ''}</span></div>`;
      })).join('') + `</div>`;
    };
    const dayOptions = () => {
      const days = [ ...new Set((H.logs || []).map((l => String(l.created_at).slice(0, 10)))) ].slice(0, 30);
      return `<option value="">ทุกวัน</option>` + days.map((d => `<option value="${d}" ${d === H.fDay ? 'selected' : ''}>${esc(fmtShort(d))}</option>`)).join('');
    };
    const typeOptions = () => {
      const types = [ ...new Set((H.logs || []).map((l => canon(l.action_type)))) ];
      return `<option value="">ทุกหัวข้อ</option>` + types.map((t => `<option value="${esc(t)}" ${t === H.fType ? 'selected' : ''}>${esc(tagOf(t)[1])}</option>`)).join('');
    };

    const first = await loadWeek();
    Swal.fire({
      title: `<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap"><span style="font-size:15px;font-weight:900"><span class="material-icons" style="font-size:18px;vertical-align:-4px;color:#818cf8">history</span> ประวัติ</span>
        <span id="rhDept" style="display:flex;gap:4px">${tabsAll.map((t => `<button type="button" class="rh-dp" data-d="${esc(t.dept)}" style="${pillStyle(t.dept === H.dept)}">${esc(t.label)}</button>`)).join('')}</span>
        <span id="rhSwitch" style="margin-left:auto;display:flex;gap:4px;padding:4px;border-radius:12px;background:var(--k-sunk);border:1px solid var(--k-line)">
          <button type="button" data-v="roster" style="height:30px;padding:0 14px;border-radius:9px;border:0;background:#E8C15A;color:#1b1406;font-size:12.5px;font-weight:800;cursor:pointer">ประวัติหน้าที่</button>
          <button type="button" data-v="log" style="height:30px;padding:0 14px;border-radius:9px;border:0;background:transparent;color:var(--k-tx3);font-size:12.5px;font-weight:800;cursor:pointer">ประวัติระบบ</button>
        </span></div>`,
      html: `
        <div id="rhRoster" class="rh-view">
          <div class="rh-bar">
            <button type="button" id="rhPrev" class="rh-btn"><span class="material-icons" style="font-size:16px">chevron_left</span></button>
            <span id="rhRange" class="rh-range">${esc(rangeText(first.start))}</span>
            <button type="button" id="rhNext" class="rh-btn"><span class="material-icons" style="font-size:16px">chevron_right</span></button>
            <button type="button" id="rhToday" class="rh-btn">สัปดาห์นี้</button>
            <span style="flex:1"></span>
            <span style="display:flex;gap:4px">${SHIFTS.map((sh => `<button type="button" class="rh-sh" data-sh="${sh}" style="${pillStyle(sh === H.shift)}">${esc(window.shiftLabel(sh))}</button>`)).join('')}</span>
          </div>
          <div id="rhTable" class="rh-body">${weekTable(first)}</div>
        </div>
        <div id="rhLog" class="rh-view" style="display:none">
          <div class="rh-bar">
            <select id="rhDay" class="rh-sel"><option value="">ทุกวัน</option></select>
            <select id="rhType" class="rh-sel"><option value="">ทุกหัวข้อ</option></select>
            <span class="rh-search"><span class="material-icons">search</span><input id="rhQ" type="text" placeholder="ค้นหาชื่อคนทำ หรือข้อความ"></span>
          </div>
          <div id="rhLogList" class="rh-body list"><div class="rh-empty" style="padding:24px;text-align:center">กำลังโหลด…</div></div>
        </div>`,
      width: RS_BIG_W, background: '#0b1120', showConfirmButton: false, showCancelButton: true, cancelButtonText: 'ปิด', cancelButtonColor: '#475569',
      customClass: { popup: 'rounded-3xl border border-slate-700 rs-big' },
      didOpen: (el) => {
        const repaintWeek = async () => {
          const box = el.querySelector('#rhTable'); box.style.opacity = '.5';
          const d = await loadWeek();
          el.querySelector('#rhRange').textContent = rangeText(d.start);
          box.innerHTML = weekTable(d); box.style.opacity = '1';
          el.querySelectorAll('.rh-sh').forEach((b => { b.style.cssText = pillStyle(b.dataset.sh === H.shift); }));
        };
        const repaintLog = () => { el.querySelector('#rhLogList').innerHTML = logList(); };
        el.querySelector('#rhLogList').addEventListener('click', (e => {
          const t = e.target.closest('[data-ft]');
          if (!t) return;
          H.fType = H.fType === t.dataset.ft ? '' : t.dataset.ft;
          el.querySelector('#rhType').value = H.fType;
          repaintLog();
        }));
        el.querySelector('#rhPrev').addEventListener('click', (() => { H.week--; repaintWeek(); }));
        el.querySelector('#rhNext').addEventListener('click', (() => { H.week++; repaintWeek(); }));
        el.querySelector('#rhToday').addEventListener('click', (() => { H.week = 0; repaintWeek(); }));
        el.querySelectorAll('.rh-sh').forEach((b => b.addEventListener('click', (() => { H.shift = b.dataset.sh; repaintWeek(); }))));
        el.querySelectorAll('.rh-dp').forEach((b => b.addEventListener('click', (async () => {
          H.dept = b.dataset.d;
          el.querySelectorAll('.rh-dp').forEach((x => { x.style.cssText = pillStyle(x === b); }));
          await repaintWeek();
          if (H.view === 'log') { H.logs = null; H.fDay = ''; H.fType = ''; await loadLogs(); el.querySelector('#rhDay').innerHTML = dayOptions(); el.querySelector('#rhType').innerHTML = typeOptions(); repaintLog(); } else { H.logs = null; }
        }))));
        el.querySelectorAll('#rhSwitch button').forEach((b => b.addEventListener('click', (async () => {
          H.view = b.dataset.v;
          el.querySelectorAll('#rhSwitch button').forEach((x => { const on = x === b; x.style.background = on ? '#E8C15A' : 'transparent'; x.style.color = on ? '#1b1406' : 'var(--k-tx3)'; }));
          el.querySelector('#rhRoster').style.display = H.view === 'roster' ? '' : 'none';
          el.querySelector('#rhLog').style.display = H.view === 'log' ? '' : 'none';
          if (H.view === 'log' && (!H.logs || H.logsDept !== H.dept)) {
            await loadLogs();
            el.querySelector('#rhDay').innerHTML = dayOptions();
            el.querySelector('#rhType').innerHTML = typeOptions();
            repaintLog();
          }
        }))));
        el.querySelector('#rhDay').addEventListener('change', (e => { H.fDay = e.target.value; repaintLog(); }));
        el.querySelector('#rhType').addEventListener('change', (e => { H.fType = e.target.value; repaintLog(); }));
        el.querySelector('#rhQ').addEventListener('input', (e => { H.q = e.target.value; repaintLog(); }));
      }
    });
  };
})();
