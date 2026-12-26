// แท็บ "คำผิด" — ข้อความที่พนักงานส่งออกไปทั้งที่ยังมีคำผิด
// ข้อมูลจากส่วนเสริม Chrome "นับแชท" ≥3.6.0 → ตาราง oa_typos (สร้างด้วย sql/oa_typos.sql)
//   1 แถว = 1 ข้อความ · typos = [{word, fix, kind, start, end}] ตำแหน่งคำผิดในข้อความ
// ไม่ใช้ realtime (ประหยัดค่า Supabase) → โหลดตอนเปิดแท็บ / กดโหลดใหม่ / ทุก 1 นาทีขณะเปิดแท็บนี้อยู่
window._oaTypo = window._oaTypo || { rows: [], loaded: false, staff: 'ALL', site: 'ALL', word: '', limit: 100 };

function oa_typoRange() {
    const f = document.getElementById('oaTypoFrom'), t = document.getElementById('oaTypoTo');
    const today = oa_workDate(0);
    if (f && !f.value) f.value = today;
    if (t && !t.value) t.value = today;
    let from = (f && f.value) || today, to = (t && t.value) || today;
    if (from > to) { const x = from; from = to; to = x; }
    return { from, to };
}
window.oa_typoDateChanged = function (which) {
    const f = document.getElementById('oaTypoFrom'), t = document.getElementById('oaTypoTo');
    if (f && t) {
        const today = oa_workDate(0);
        if (!f.value) f.value = t.value || today;
        if (!t.value) t.value = f.value || today;
        if (f.value > t.value) { if (which === 'from') t.value = f.value; else f.value = t.value; }
    }
    oa_loadTypo(true);
};
window.oa_typoQuickRange = function (fromBack, toBack) {
    const f = document.getElementById('oaTypoFrom'), t = document.getElementById('oaTypoTo');
    if (f) f.value = oa_workDate(-Number(fromBack || 0));
    if (t) t.value = oa_workDate(-Number(toBack || 0));
    oa_loadTypo(true);
};

window.oa_loadTypo = async function (force) {
    const T = window._oaTypo;
    const { from, to } = oa_typoRange();
    const key = from + '|' + to;
    if (!force && T.loaded && T._range === key && Date.now() - (T._at || 0) < 30000) { oa_renderTypo(); return; }
    if (T._busy) { T._again = true; return; }
    T._busy = true;
    if (T._range !== key) { T.limit = 100; }
    try {
        const cols = 'id, work_date, user_id, username, oa_id, oa_name, chat_id, chat_name, message, typos, sent_at';
        const PAGE = 1000, MAXP = 20, out = [];
        let cut = false;
        for (let i = 0; i < MAXP; i++) {
            const { data, error } = await window.appDB.from('oa_typos').select(cols).gte('work_date', from).lte('work_date', to)
                .order('sent_at', { ascending: false }).order('id', { ascending: false }).range(i * PAGE, (i + 1) * PAGE - 1);
            if (error) throw error;
            out.push(...(data || []));
            if (!data || data.length < PAGE) break;
            if (i === MAXP - 1) cut = true;
        }
        T.rows = out; T._cut = cut; T.loaded = true; T._at = Date.now(); T._range = key; T._err = null;
    } catch (e) {
        T._err = e && (e.message || String(e));
    } finally { T._busy = false; }
    oa_renderTypo();
    if (T._again) { T._again = false; oa_loadTypo(true); }
};

window.oa_setTypoStaff = function (u) { const T = window._oaTypo; T.staff = T.staff === u ? 'ALL' : u; T.limit = 100; oa_renderTypo(); };
window.oa_setTypoSite = function (s) { const T = window._oaTypo; T.site = s === 'ALL' || T.site === s ? 'ALL' : s; T.limit = 100; oa_renderTypo(); };
window.oa_setTypoWord = function (w) {
    const T = window._oaTypo; T.word = T.word === w ? '' : w; T.limit = 100;
    const q = document.getElementById('oaTypoSearch'); if (q) q.value = '';
    oa_renderTypo();
};
window.oa_typoMore = function () { window._oaTypo.limit += 100; oa_renderTypo(); };

// คำผิดในแถว: เชื่อตำแหน่งที่ส่วนเสริมส่งมา ถ้าไม่ตรงกับข้อความ (เผื่อข้อมูลเพี้ยน) → หาตำแหน่งจากคำเอง
function oa_typoSpans(r) {
    const msg = String(r.message || ''), list = Array.isArray(r.typos) ? r.typos : [];
    const spans = [];
    list.forEach(x => {
        if (!x || !x.word) return;
        let s = Number(x.start), e = Number(x.end);
        if (!(msg.slice(s, e) === x.word)) { s = msg.indexOf(x.word); e = s + String(x.word).length; }
        if (s >= 0) spans.push({ s, e, word: x.word, fix: x.fix || '', kind: x.kind || '' });
    });
    spans.sort((a, b) => a.s - b.s);
    const clean = []; let last = -1;
    spans.forEach(x => { if (x.s >= last) { clean.push(x); last = x.e; } });
    return clean;
}
function oa_typoMsgHtml(r) {
    const esc = oa_esc, msg = String(r.message || '');
    let h = '', p = 0;
    oa_typoSpans(r).forEach(x => { h += esc(msg.slice(p, x.s)) + `<mark title="ควรเป็น: ${esc(x.fix)}">${esc(msg.slice(x.s, x.e))}</mark>`; p = x.e; });
    return h + esc(msg.slice(p));
}

window.oa_renderTypo = function () {
    const T = window._oaTypo, esc = oa_esc;
    const L = document.getElementById('oaTypoList'); if (!L) return;
    const S = (id, v) => { const e = document.getElementById(id); if (e) e.textContent = v; };
    const { from, to } = oa_typoRange();
    const rangeTxt = from === to ? from : from + ' ถึง ' + to;
    document.querySelectorAll('#oaTypoQuick .oa-chip').forEach(b => {
        b.classList.toggle('on', from === oa_workDate(-Number(b.dataset.from || 0)) && to === oa_workDate(-Number(b.dataset.to || 0)));
    });
    if (T._err && !T.rows.length) {
        const missing = /oa_typos|does not exist|relation|schema cache/i.test(T._err);
        L.innerHTML = `<div class="text-center text-red-400 py-10 text-sm">${missing ? 'ยังไม่มีตาราง oa_typos — รันไฟล์ sql/oa_typos.sql ใน Supabase → SQL Editor ก่อน' : 'โหลดไม่ได้'}<br><span class="text-xs text-slate-400">${esc(T._err)}</span></div>`;
        ['oaTypoMsgs', 'oaTypoWords', 'oaTypoStaff'].forEach(id => S(id, '–'));
        return;
    }
    const rows0 = T.rows.filter(r => r.work_date >= from && r.work_date <= to);
    // ชิปเว็บ (เดาจากชื่อไลน์ OA เหมือนแท็บอ่านไม่ตอบ)
    const siteOf = r => (typeof oa_siteOfOa === 'function' ? oa_siteOfOa(r.oa_name) : (window.OA_SITE_UNKNOWN || 'ไม่ทราบเว็บ'));
    const siteCnt = {}; rows0.forEach(r => { const s = siteOf(r); siteCnt[s] = (siteCnt[s] || 0) + 1; });
    const siteList = Object.keys(siteCnt).sort();
    if (T.site !== 'ALL' && !siteCnt[T.site]) T.site = 'ALL';
    const sb = document.getElementById('oaTypoSites');
    if (sb) {
        sb.innerHTML = `<button class="oa-chip oa-all ${T.site === 'ALL' ? 'on' : ''}" onclick="oa_setTypoSite('ALL')">ทั้งหมด<i>${rows0.length}</i></button>` +
            siteList.map(s => `<button class="oa-chip ${T.site === s ? 'on' : ''}" onclick="oa_setTypoSite('${oa_jsq(s)}')">${esc(s)}<i>${siteCnt[s]}</i></button>`).join('');
        const box = sb.closest('.oa-actf-box'); if (box) box.style.display = siteList.length > 1 ? '' : 'none';
    }
    const rows1 = rows0.filter(r => T.site === 'ALL' || siteOf(r) === T.site);
    // สรุปรายพนักงาน + คำที่ผิดบ่อย (จากตัวกรองเว็บ ไม่สนตัวกรองคน/คำ — จะได้เห็นภาพรวมเสมอ)
    const byStaff = {}, byWord = {};
    let nWords = 0;
    rows1.forEach(r => {
        const u = r.username || 'ไม่ทราบชื่อ';
        const g = byStaff[u] || (byStaff[u] = { u, msgs: 0, words: 0, w: {} });
        g.msgs++;
        oa_typoSpans(r).forEach(x => {
            g.words++; nWords++;
            const k = x.word + '→' + x.fix;
            g.w[k] = (g.w[k] || 0) + 1;
            const wd = byWord[k] || (byWord[k] = { word: x.word, fix: x.fix, n: 0 }); wd.n++;
        });
    });
    S('oaTypoMsgs', rows1.length); S('oaTypoWords', nWords); S('oaTypoStaff', Object.keys(byStaff).length);
    if (T.staff !== 'ALL' && !byStaff[T.staff]) T.staff = 'ALL';
    const staff = Object.values(byStaff).sort((a, b) => b.msgs - a.msgs || b.words - a.words);
    const BS = document.getElementById('oaTypoByStaff');
    if (BS) BS.innerHTML = staff.length ? staff.map((g, i) => {
        const top = Object.entries(g.w).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => `<span>${esc(k.split('→')[0])}</span>`).join('');
        return `<button class="ty-srow ${T.staff === g.u ? 'on' : ''}" onclick="oa_setTypoStaff('${oa_jsq(g.u)}')"><span class="ty-rank">${oa_rankBadge(i)}</span><span class="ty-sname">${esc(g.u)}</span><span class="ty-swords">${top}</span><span class="ty-n">${g.msgs}<small>ข้อความ</small></span></button>`;
    }).join('') : '<div class="text-center text-slate-400 py-8 text-sm">🎉 ไม่มีใครพิมพ์ผิด</div>';
    const words = Object.values(byWord).sort((a, b) => b.n - a.n).slice(0, 40);
    const TW = document.getElementById('oaTypoTop');
    if (TW) TW.innerHTML = words.length ? words.map(w => `<button class="ty-word" onclick="oa_setTypoWord('${oa_jsq(w.word)}')" title="กดเพื่อดูเฉพาะข้อความที่มีคำนี้" style="${T.word === w.word ? 'border-color:#dc2626' : ''}"><s>${esc(w.word)}</s>→<b>${esc(w.fix)}</b><i>${w.n}</i></button>`).join('') : '<div class="text-slate-400 text-sm py-6 w-full text-center">ไม่มี</div>';

    // รายการข้อความ
    const q = ((document.getElementById('oaTypoSearch') || {}).value || '').toLowerCase().trim();
    const list = rows1.filter(r =>
        (T.staff === 'ALL' || (r.username || 'ไม่ทราบชื่อ') === T.staff) &&
        (!T.word || oa_typoSpans(r).some(x => x.word === T.word)) &&
        (!q || String(r.username || '').toLowerCase().includes(q) || String(r.chat_name || '').toLowerCase().includes(q) || String(r.oa_name || '').toLowerCase().includes(q) || oa_typoSpans(r).some(x => String(x.word).toLowerCase().includes(q))));
    const parts = [];
    if (T.staff !== 'ALL') parts.push(T.staff);
    if (T.word) parts.push('คำว่า "' + T.word + '"');
    S('oaTypoTitle', 'ข้อความที่ส่งไปพร้อมคำผิด' + (parts.length ? ' · ' + parts.join(' · ') : '') + ' · ' + rangeTxt + ' (' + list.length + ')');
    S('oaTypoUpd', (T._at ? 'อัปเดต ' + new Date(T._at).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '') + (T._cut ? ' · ช่วงวันที่กว้างเกิน แสดงได้ไม่ครบ ลองเลือกช่วงสั้นลง' : ''));
    if (!list.length) {
        L.innerHTML = `<div class="text-center text-slate-400 py-10 text-sm">${rows0.length ? 'ไม่มีรายการที่ตรงกับตัวกรอง' : (T.loaded ? '🎉 ไม่มีข้อความที่ส่งไปพร้อมคำผิด ในช่วงวันที่นี้' : 'กำลังโหลด...')}</div>`;
        return;
    }
    const tm = ts => { try { const d = new Date(ts); return d.toLocaleDateString('th-TH', { day: '2-digit', month: '2-digit' }) + ' ' + d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } };
    const card = r => {
        const url = 'https://chat.line.biz/' + encodeURIComponent(r.oa_id) + '/chat/' + encodeURIComponent(r.chat_id);
        const nm = r.chat_name && /[\p{L}\p{N}]/u.test(r.chat_name) ? r.chat_name : ('ไม่ทราบชื่อ · …' + String(r.chat_id).slice(-6));
        const okSet = (window._oaSpell && window._oaSpell.okSet) || new Set();
        // ปุ่ม "คำนี้ถูก" เฉพาะคำที่ตัวตรวจ "เดา" (ไม่มีในคลัง/คำผิดบ่อย) · คำที่ผิดแน่ (ค่ะ/คะ วรรณยุกต์ซ้อน พิมพ์เกิน Shift พลาด) ไม่มีปุ่ม
        const canOk = x => !x.kind || ['unknown', 'split', 'typo'].includes(x.kind);
        const fixes = oa_typoSpans(r).map(x => `<span><s>${esc(x.word)}</s> → <b>${esc(x.fix)}</b>${okSet.has(x.word) ? '<em class="ty-okbtn" style="color:#94a3b8;font-style:normal">✓ ตั้งว่าถูกแล้ว</em>' : (canOk(x) ? `<button class="ty-okbtn" onclick="oa_spellOk('${oa_jsq(x.word)}')" title="คำนี้ไม่ได้ผิด → ไม่ต้องเตือนอีกทุกเครื่อง">คำนี้ถูก</button>` : '')}</span>`).join('');
        return `<div class="ty-card"><div class="ty-head"><b>${esc(r.username || 'ไม่ทราบชื่อ')}</b><span>ตอบ</span><span class="ty-chat">${esc(nm)}</span><span>· ${esc(r.oa_name || '')}</span>` +
            `<a class="pc-open" href="${esc(url)}" target="_blank" rel="noopener" title="เปิดแชทนี้ใน LINE OA">เปิดแชท</a><span class="ty-time">${tm(r.sent_at)}</span></div>` +
            `<div class="ty-msg">${oa_typoMsgHtml(r)}</div><div class="ty-fixes">${fixes}</div></div>`;
    };
    L.innerHTML = list.slice(0, T.limit).map(card).join('') + (list.length > T.limit ? `<button class="ty-more" onclick="oa_typoMore()">ดูเพิ่ม (เหลืออีก ${list.length - T.limit} ข้อความ)</button>` : '');
};

// ---------- จัดการคำ (ตาราง spell_words) ----------
// kind='ok' = คำที่ถูก (ไม่ต้องเตือน) · kind='typo' = คำผิด → คำที่ถูก (sure=false = เตือนส้ม)
// ส่วนเสริม Chrome นับแชท ≥3.7.0 ดึงไปใช้ทุก 10 นาที
window._oaSpell = window._oaSpell || { rows: [], loaded: false, okSet: new Set() };
const oa_spellMe = () => { try { return (window.currentUser && (window.currentUser.username || window.currentUser.name)) || (typeof currentUser !== 'undefined' && currentUser && (currentUser.username || currentUser.name)) || ''; } catch (e) { return ''; } };
window.oa_toggleSpell = function () {
    const b = document.getElementById('oaSpellBox'), c = document.getElementById('oaSpellChev'); if (!b) return;
    const open = b.style.display === 'none'; b.style.display = open ? '' : 'none'; if (c) c.style.transform = open ? 'rotate(180deg)' : '';
    if (open) oa_loadSpell();
};
window.oa_loadSpell = async function () {
    const P = window._oaSpell;
    try {
        const { data, error } = await window.appDB.from('spell_words').select('id, kind, word, fix, sure, created_by, created_at').order('id', { ascending: false }).limit(5000);
        if (error) throw error;
        P.rows = data || []; P.loaded = true; P._err = null;
    } catch (e) { P._err = e && (e.message || String(e)); }
    P.okSet = new Set(P.rows.filter(r => r.kind === 'ok').map(r => r.word));
    oa_renderSpell();
    if (window._oa && window._oa.tab === 'typo') oa_renderTypo();
};
function oa_renderSpell() {
    const P = window._oaSpell, esc = oa_esc;
    const ok = P.rows.filter(r => r.kind === 'ok'), bad = P.rows.filter(r => r.kind === 'typo');
    const sum = document.getElementById('oaSpellSum');
    if (sum) sum.textContent = P._err ? 'โหลดไม่ได้: ' + P._err : `คำที่ถูก ${ok.length} · คู่คำผิด ${bad.length} · ทุกเครื่องใช้ได้ภายใน 10 นาที`;
    const by = r => r.created_by ? ' title="เพิ่มโดย ' + esc(r.created_by) + '"' : '';
    const L1 = document.getElementById('oaSpOkList');
    if (L1) L1.innerHTML = ok.length ? ok.map(r => `<span class="ty-chip"${by(r)}>${esc(r.word)}<button onclick="oa_delSpell(${r.id})" title="ลบ">✕</button></span>`).join('') : '<span class="text-xs text-slate-400">ยังไม่มี</span>';
    const L2 = document.getElementById('oaSpBadList');
    if (L2) L2.innerHTML = bad.length ? bad.map(r => `<span class="ty-chip ${r.sure === false ? 'soft' : ''}"${by(r)}><s>${esc(r.word)}</s> → <b>${esc(r.fix)}</b>${r.sure === false ? ' <small style="color:#d97706">(ส้ม)</small>' : ''}<button onclick="oa_delSpell(${r.id})" title="ลบ">✕</button></span>`).join('') : '<span class="text-xs text-slate-400">ยังไม่มี</span>';
}
async function oa_spellUpsert(rows) {
    const { error } = await window.appDB.from('spell_words').upsert(rows, { onConflict: 'kind,word' });
    if (error) { oa_alert('บันทึกไม่ได้', error.message, 'error'); return false; }
    await oa_loadSpell(); return true;
}
window.oa_addSpell = async function (kind) {
    const me = oa_spellMe();
    if (kind === 'ok') {
        const el = document.getElementById('oaSpOk'); const words = [...new Set(String(el.value || '').split(/[\s,]+/).map(s => s.trim()).filter(Boolean))];
        if (!words.length) return;
        if (await oa_spellUpsert(words.map(w => ({ kind: 'ok', word: w, fix: '', sure: true, created_by: me })))) el.value = '';
    } else {
        const b = document.getElementById('oaSpBad'), f = document.getElementById('oaSpFix'), s = document.getElementById('oaSpSure');
        const word = String(b.value || '').trim(), fix = String(f.value || '').trim();
        if (!word || !fix) { oa_alert('ใส่ให้ครบ', 'ต้องมีทั้งคำผิดและคำที่ถูก', 'warning'); return; }
        if (word === fix) { oa_alert('คำเหมือนกัน', 'คำผิดกับคำที่ถูกต้องไม่เหมือนกัน', 'warning'); return; }
        if (await oa_spellUpsert([{ kind: 'typo', word, fix, sure: !!(s && s.checked), created_by: me }])) { b.value = ''; f.value = ''; if (s) s.checked = true; b.focus(); }
    }
};
window.oa_delSpell = async function (id) {
    const { error } = await window.appDB.from('spell_words').delete().eq('id', id);
    if (error) { oa_alert('ลบไม่ได้', error.message, 'error'); return; }
    oa_loadSpell();
};
// ปุ่ม "คำนี้ถูก" บนรายการคำผิด → เพิ่มเป็นคำที่ถูก (ทุกเครื่องไม่เตือนคำนี้อีก)
window.oa_spellOk = async function (word) {
    const ok = window.Swal ? (await Swal.fire({ icon: 'question', title: 'ตั้ง "' + word + '" เป็นคำที่ถูก?', text: 'ทุกเครื่องจะไม่เตือนคำนี้อีก (มีผลภายใน 10 นาที)', showCancelButton: true, confirmButtonText: 'ใช่ คำนี้ถูก', cancelButtonText: 'ยกเลิก' })).isConfirmed : confirm('ตั้ง "' + word + '" เป็นคำที่ถูก?');
    if (!ok) return;
    await oa_spellUpsert([{ kind: 'ok', word, fix: '', sure: true, created_by: oa_spellMe() }]);
};

// โหลดใหม่ทุก 1 นาที เฉพาะตอนเปิดแท็บนี้อยู่และหน้าจอไม่ได้ซ่อน
(function () {
    const orig = window.initOaChat;
    if (typeof orig !== 'function' || orig.__typo) return;
    const wrapped = async function () {
        const r = await orig.apply(this, arguments);
        if (typeof window.registerPageInterval === 'function') {
            window.registerPageInterval(setInterval(() => {
                if (oa_isCurrent() && !document.hidden && window._oa && window._oa.tab === 'typo') oa_loadTypo(true);
            }, 6e4));
        }
        return r;
    };
    wrapped.__typo = true;
    window.initOaChat = wrapped;
})();
