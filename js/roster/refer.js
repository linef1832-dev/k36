(function() {
  const S = () => window.RS || {};
  const $ = id => document.getElementById(id);
  const esc = v => window.escapeHtml ? window.escapeHtml(v) : String(v == null ? '' : v);
  const escJ = v => String(v == null ? '' : v).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '&quot;');
  const Swal = () => window.Swal && window.Swal.mixin ? window.Swal.mixin({ customClass: { popup: 'rs-pop' } }) : window.Swal;
  const me = () => window.currentUser || null;
  const admin = () => typeof window.rosterIsAdmin === 'function' && window.rosterIsAdmin();
  const CFG_KEY = 'duty_refer_cfg', BACK = 30, MIN_WEB = 3;
  const ICON = '<span class="material-icons rs-supico">person_add</span>';
  const D = { cfg: {}, list: [], skip: [], hist: {} };
  const num = (v, d, max) => { const n = parseInt(v); return isNaN(n) || n < 0 ? d : Math.min(max, n); };
  const cfgOf = dept => { const c = D.cfg[dept] || {}; return { web: String(c.web || ''), want: num(c.want, 0, 20), gap: num(c.gap, 3, BACK) }; };
  const cur = () => cfgOf(S().dept);
  const workday = dept => typeof window.rsWorkday === 'function' && !!window.rsWorkday(dept || S().dept);
  const unit = dept => workday(dept) ? 'วันทำงาน' : 'วัน';
  const night = () => typeof window.shiftIsNight === 'function' && window.shiftIsNight(S().shift);
  const on = () => !!S().dept && night() && !!cur().web;
  const addDays = (d, n) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
  const logKey = () => { const s = S(); return `duty_refer_${s.dept}_${s.shift}`; };
  const daysBetween = (a, b) => Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 864e5);
  const parse = (v, d) => { try { const x = JSON.parse(v); return x && typeof x === 'object' ? x : d; } catch (e) { return d; } };
  const cleanList = raw => (Array.isArray(raw) ? raw : []).filter((x => x && x.id != null && x.name)).map((x => Object.assign({ id: String(x.id), name: String(x.name), from: String(x.from || '') }, x.manual ? { manual: true } : {})));

  window.rsRefKeys = function() {
    const s = S(), keys = [ CFG_KEY ];
    if (s.dept && s.date && s.shift && night()) keys.push(logKey());
    return keys;
  };
  window.rsRefApply = function(rows) {
    const by = {};
    (rows || []).forEach((r => { by[r.key] = r.value; }));
    D.cfg = parse(by[CFG_KEY], {});
    D.list = []; D.skip = []; D.hist = {};
    const s = S();
    if (!s.dept || !s.date || !s.shift || !night()) return;
    const log = parse(by[logKey()], {});
    D.list = cleanList((log[s.date] || {}).list);
    D.skip = ((log[s.date] || {}).skip || []).map(String);
    const worked = {}, pre = `duty_roster_${s.dept}_`;
    if (workday()) (rows || []).forEach((r => {
      const d = String(r.key).startsWith(pre) ? String(r.key).substr(pre.length, 10) : '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || String(r.key).charAt(pre.length + 10) !== '_' || d >= s.date) return;
      const ro = parse(r.value, {});
      Object.keys(ro).forEach((t => { if (t.charAt(0) !== '_' && Array.isArray(ro[t])) ro[t].forEach((u => { if (u && u.id != null) (worked[u.id] = worked[u.id] || new Set()).add(d); })); }));
    }));
    Object.keys(log).forEach((d => {
      const days = daysBetween(d, s.date);
      if (days < 1 || days > BACK) return;
      cleanList((log[d] || {}).list).forEach((x => {
        const ago = workday() ? [ ...(worked[x.id] || []) ].filter((w => w > d)).length + 1 : days;
        if (!(D.hist[x.id] <= ago)) D.hist[x.id] = ago;
      }));
    }));
  };

  function pool(roster, sups) {
    const teams = Object.keys(roster || {}).filter((k => !k.startsWith('_')));
    const mem = {}, people = {};
    teams.forEach((t => { mem[t] = new Set(); }));
    teams.forEach((t => (roster[t] || []).forEach((u => {
      if (!u || !u.id || String(u.username || '').includes('ขาดคน')) return;
      const id = String(u.id);
      const p = people[id] = people[id] || { id: id, name: u.username, main: t, webs: new Set() };
      mem[t].add(id); p.webs.add(t);
      [ ...(sups && sups[id] || []), u.secondary_team ].forEach((w => { if (w && mem[w]) { mem[w].add(id); p.webs.add(w); } }));
    }))));
    const ok = t => !!mem[t] && mem[t].size >= MIN_WEB;
    Object.values(people).forEach((p => { p.from = ok(p.main) ? p.main : [ ...p.webs ].find(ok) || ''; }));
    return people;
  }
  function draw(roster, sups, fresh, rnd, noFill) {
    const c = cur(), people = pool(roster, sups), used = new Set();
    const manual = D.list.filter((x => x.manual && people[x.id])).map((x => ({ id: x.id, name: people[x.id].name, from: people[x.id].from || people[x.id].main, manual: true })));
    const auto = (fresh ? [] : D.list).filter((x => !x.manual && people[x.id] && people[x.id].from)).slice(0, c.want).map((x => ({ id: x.id, name: people[x.id].name, from: people[x.id].from })));
    const keep = manual.concat(auto);
    keep.forEach((x => people[x.id].webs.forEach((w => used.add(w)))));
    const cand = Object.values(people).filter((p => p.from && !keep.some((k => k.id === p.id)) && !D.skip.includes(p.id) && !(D.hist[p.id] <= c.gap)));
    let best = keep;
    for (let n = 0; n < 300 && !noFill && best.length < c.want; n++) {
      const out = keep.slice(), u = new Set(used);
      for (let i = cand.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [ cand[i], cand[j] ] = [ cand[j], cand[i] ]; }
      cand.forEach((p => {
        if (out.length >= c.want || [ ...p.webs ].some((w => u.has(w)))) return;
        out.push({ id: p.id, name: p.name, from: p.from });
        p.webs.forEach((w => u.add(w)));
      }));
      if (out.length > best.length) best = out;
    }
    return best;
  }
  window._rsRefTest = { pool: pool, draw: draw, D: D };

  async function saveCfg(dept, patch) {
    D.cfg[dept] = Object.assign({}, D.cfg[dept], patch);
    const { data } = await appDB.from('settings').select('value').eq('key', CFG_KEY).maybeSingle();
    const all = parse(data && data.value, {});
    all[dept] = Object.assign({}, all[dept], patch);
    if (typeof window.clearSettingCache === 'function') window.clearSettingCache();
    const { error } = await appDB.from('settings').upsert([ { key: CFG_KEY, value: JSON.stringify(all) } ]);
    if (error) throw error;
    D.cfg = all;
  }
  async function persist(list, detail) {
    const s = S(), c = cur();
    D.list = list;
    if (typeof window.clearSettingCache === 'function') window.clearSettingCache();
    const { data } = await appDB.from('settings').select('value').eq('key', logKey()).maybeSingle();
    const log = parse(data && data.value, {}), oldest = addDays(s.date, -BACK - 5);
    Object.keys(log).forEach((d => { if (d < oldest) delete log[d]; }));
    log[s.date] = { web: c.web, list: list, skip: D.skip };
    const { error } = await appDB.from('settings').upsert([ { key: logKey(), value: JSON.stringify(log) } ]);
    if (error) throw error;
    try { await appDB.from('system_logs').insert([ { action_type: 'สุ่มแนะนำเพื่อน', performed_by: me() && me().username || '', target_details: `${detail} ${c.web} (แผนก ${s.dept}, กะ ${s.shift}, วัน ${s.date}): ${list.map((x => `${x.name} จาก ${x.from}`)).join(', ') || '-'}` } ]); } catch (e) {}
    if (typeof window.debouncedBroadcast === 'function') window.debouncedBroadcast('duty-updates', 'force_reload', 300);
  }
  const same = (a, b) => a.length === b.length && a.every(((x, i) => x.id === b[i].id && x.from === b[i].from));
  const repaint = () => { if (typeof window.rosterRender === 'function') window.rosterRender(); else window.rsRefRender(); };

  window.rsRefAfterRosterSave = async function(clean) {
    if (!on()) return '';
    const next = draw(clean, S().sups, false, Math.random, D.skip.length > 0);
    if (same(next, D.list)) return '';
    await persist(next, 'สุ่มหลังบันทึกเวร');
    return `แนะนำเพื่อน ${cur().web}: ${next.map((x => x.name)).join(', ') || '-'}`;
  };
  window.rsRefOn = on;
  window.rsRefCount = () => on() ? D.list.length : 0;
  window.rsRefClear = async function() {
    if (!D.list.length && !D.skip.length) return false;
    D.skip = [];
    await persist([], 'ล้าง');
    return true;
  };
  window.rsRefToggle = async function(uid) {
    if (!admin() || !on()) return;
    const id = String(uid), has = D.list.find((x => x.id === id));
    const p = pool(S().draft || S().saved, S().sups)[id];
    if (!has && !p) return;
    if (has) {
      const a = await Swal().fire({ icon: 'warning', title: `ลบ ${has.name} ออกจากแนะนำเพื่อน?`, text: 'วันนี้จะไม่ถูกสุ่มกลับมาอีก · คนอื่นไม่ถูกแตะ', showCancelButton: true, confirmButtonText: 'ลบ', cancelButtonText: 'ไม่', confirmButtonColor: '#ef4444' });
      if (!a.isConfirmed) return;
    }
    try {
      if (has) { D.skip = D.skip.filter((x => x !== id)).concat(id); await persist(D.list.filter((x => x.id !== id)), `เอา ${has.name} ออก`); }
      else { D.skip = D.skip.filter((x => x !== id)); await persist(D.list.concat({ id: id, name: p.name, from: p.from || p.main, manual: true }), `เพิ่ม ${p.name} เอง`); }
      repaint();
    } catch (e) { Swal().fire('บันทึกไม่สำเร็จ', e.message || String(e), 'error'); }
  };
  window.rsRefMoveHtml = function(uid) {
    if (!on()) return '';
    const has = D.list.some((x => x.id === String(uid)));
    return `<button type="button" data-t="__refer__" class="rs-pick rs-wide"><span class="material-icons" style="font-size:16px">${has ? 'person_remove' : 'person_add'}</span>${has ? 'เอาออกจาก' : 'ให้ทำ'}แนะนำเพื่อน ${esc(cur().web)}</button>`;
  };
  window.rsRefReroll = async function() {
    if (!admin() || !on()) return;
    const s = S();
    if (s.draft) return Swal().fire({ icon: 'info', title: 'บันทึกตารางเวรก่อน', text: 'ตารางเวรยังเป็นร่างอยู่ — กด "บันทึก" ก่อน แล้วค่อยสุ่มแนะนำเพื่อน' });
    if (!s.saved) return Swal().fire('ยังไม่มีตารางเวร', 'จัดหน้าที่หลักแล้วบันทึกก่อน', 'info');
    if (D.list.length) {
      const a = await Swal().fire({ icon: 'question', title: 'สุ่มแนะนำเพื่อนใหม่?', text: `ชุดเดิม: ${D.list.map((x => x.name)).join(', ')}`, showCancelButton: true, confirmButtonText: 'สุ่มใหม่', cancelButtonText: 'ไม่' });
      if (!a.isConfirmed) return;
    }
    const next = draw(s.saved, s.sups, true, Math.random);
    try {
      await persist(next, 'สุ่มใหม่');
      repaint();
      if (next.length < cur().want) Swal().fire({ icon: 'info', title: `ได้ ${next.length} จาก ${cur().want} คน`, text: `คนที่ดึงได้ไม่พอ — ต้องมาจากเว็บที่มีหลัก+รองรวม ${MIN_WEB} คนขึ้นไป เว็บละ 1 คน และพ้นช่วงเว้น ${cur().gap} ${unit()}แล้ว` });
    } catch (e) { Swal().fire('บันทึกไม่สำเร็จ', e.message || String(e), 'error'); }
  };

  window.rsRefTagOf = function(uid) {
    if (!on() || !D.list.some((x => x.id === String(uid)))) return '';
    return `<em class="xn sup" title="วันนี้ทำแนะนำเพื่อน ${esc(cur().web)}">${ICON}แนะนำเพื่อน</em>`;
  };
  window.rsRefRender = function() {
    const el = $('rosterRefer');
    if (!el) return;
    const c = cur();
    if (!on() || !c.want && !D.list.length) { el.classList.add('hidden'); el.innerHTML = ''; return; }
    el.classList.remove('hidden');
    const s = S(), n = D.list.length, short = n < c.want;
    const sub = !s.saved ? 'รอจัดหน้าที่หลักและบันทึกก่อน' : !n ? 'ยังไม่มีคน — กด "สุ่มใหม่" หรือจัดหน้าที่หลักใหม่' : `เว้น ${c.gap} ${unit()}${short ? ` · ยังขาด ${c.want - n} คน${D.skip.length ? ' (กด "สุ่มใหม่" เพื่อเติม)' : ''}` : ''}${D.skip.length ? ` · ลบออกวันนี้ ${D.skip.length} คน (ไม่สุ่มซ้ำ)` : ''}`;
    const card = x => `<div class="rs-refcard" title="${x.manual ? 'เพิ่มเอง' : 'สุ่มได้'}"><span class="rs-av">${esc(String(x.name).trim().slice(0, 2).toUpperCase())}</span><div class="who"><b>${esc(x.name)}</b><small>จาก ${esc(x.from || '-')}${x.manual ? ' · เพิ่มเอง' : ''}</small></div>${admin() ? `<button type="button" class="del" title="ลบออก" onclick="rsRefToggle('${escJ(x.id)}')"><span class="material-icons">delete</span></button>` : ''}</div>`;
    el.innerHTML = `<div class="rsp-head">
        <span class="rsp-ic sup">${ICON}</span>
        <div><div class="ttl">แนะนำเพื่อน ${esc(c.web)}${s.saved && c.want ? `<span class="rs-refbdg${short ? ' miss' : ''}">${n}/${c.want} คน</span>` : ''}</div><div class="sub">${sub}</div></div>
        <span class="sp"></span>
        ${admin() ? `<button type="button" class="rs-btn sm" onclick="rsRefReroll()"${s.draft ? ' disabled title="บันทึกตารางเวรก่อน"' : ''}><span class="material-icons">casino</span>สุ่มใหม่</button>` : ''}
      </div>
      ${n ? `<div class="rs-refgrid">${D.list.map(card).join('')}</div>` : ''}`;
  };

  window.rsRefWantHtml = function() {
    if (!on()) return '';
    const c = cur();
    return `<span class="gb-all">${ICON}แนะนำเพื่อน ${esc(c.web)}<span class="gb-q"><button type="button" onclick="rsRefWantStep(-1)">−</button><b id="rsRefWantN">${c.want}</b><button type="button" onclick="rsRefWantStep(1)">+</button></span>คน</span>`;
  };
  window.rsRefWantStep = function(d) {
    if (!admin()) return;
    const dept = S().dept, n = Math.max(0, Math.min(20, cfgOf(dept).want + d));
    const b = $('rsRefWantN'); if (b) b.textContent = n;
    D.cfg[dept] = Object.assign({}, D.cfg[dept], { want: n });
    D.q = (D.q || Promise.resolve()).then((() => saveCfg(dept, { want: n }))).catch((e => console.warn('[roster] refer want', e)));
  };
  window.rsRefSetHtml = function(dept, webs) {
    const c = cfgOf(dept);
    const opts = [ '' ].concat(webs || []).map((w => `<option value="${esc(w)}"${w === c.web ? ' selected' : ''}>${w ? esc(w) : 'ปิด'}</option>`)).join('');
    return `<div class="card">
        <div class="ic"><span class="material-icons">person_add</span></div>
        <div class="bd">
          <div class="ttl">งานแนะนำเพื่อน (เฉพาะกะดึก)</div>
          <div class="desc">สุ่มคนมาทำเป็นกล่องแยกเหนือตาราง · ดึงได้เฉพาะจากเว็บที่มีหลัก+รองรวม ${MIN_WEB} คนขึ้นไป เว็บละ 1 คน · จำนวนคนตั้งในกล่อง "จัดหน้าที่หลัก" · ตัวเลขด้านขวา = ทำแล้วต้องเว้นกี่วันถึงวนกลับมา</div>
        </div>
        <div class="ctl"><select class="rs-ctl" style="width:auto;margin-right:8px" onchange="rsRefCfgSet('${escJ(dept)}','web',this.value)">${opts}</select><span class="q"><button type="button" onclick="rsRefCfgSet('${escJ(dept)}','gap',-1)">−</button><b id="rsRefGapV">${c.gap}</b><button type="button" onclick="rsRefCfgSet('${escJ(dept)}','gap',1)">+</button></span><span class="unit">${unit(dept)}</span></div>
      </div>`;
  };
  window.rsRefCfgSet = function(dept, field, v) {
    if (!admin()) return;
    const patch = field === 'gap' ? { gap: Math.max(0, Math.min(BACK, cfgOf(dept).gap + v)) } : { web: String(v || '') };
    if (field === 'gap') { const b = $('rsRefGapV'); if (b) b.textContent = patch.gap; }
    saveCfg(dept, patch).then((() => { if (typeof window.rosterRender === 'function') window.rosterRender(); })).catch((e => Swal().fire('บันทึกไม่สำเร็จ', e.message || String(e), 'error')));
  };
})();
