// =====================================================================
//  salesmartly-dispatch — บอทกระจายแชท SaleSmartly ตามตารางหน้าที่ K36
//
//  ทางเข้า (query ?a=)
//    ai    POST  webhook ของพนักงาน AI "บอทกระจายแชท" (Authorization: Bearer <ss_ai_token>)
//    hook  POST  webhook ของโปรเจกต์ (ข้อความใหม่จากลูกค้า) · ตรวจ signature ถ้าเปิด enforce_signature
//    tick  POST  pg_cron ทุก 1 นาที (x-ss-cron: <ss_cron_secret>)
//    admin POST  หน้า K36 "จัดการ SaleSmartly" (x-k36-token) · ต้องมีสิทธิ์ salesmartly หรือ admin_settings
//
//  กติกา (ตกลงกับเจ้าของระบบ 27 ธ.ค. 2026 · ดูเอกสาร claude/K36-แผนผังระบบ-สำหรับบอทกระจายแชท.md)
//    ลำดับคนรับ: พนักงาน AM ของเว็บ (รวมเว็บรอง + คนที่มาซัพพอร์ตในช่วงเวลานั้น)
//               → พี่เลี้ยง AMQL ของเว็บ → พี่เลี้ยงกลุ่มห้องดิสเดียวกัน (break_web_groups.AMQL)
//               → ค้างที่บอท (แจ้งหัวหน้าในหน้า K36)
//    ข้าม: กดกิจกรรม BOTLINK อยู่ (break_logs ที่ยังไม่มี break_end) · ออฟไลน์ใน SaleSmartly · ลา
//    เลือก: รับน้อยสุดในกะนี้ (ต่อเว็บ) → ใครได้ล่าสุดนานสุดก่อน · รับติดกันได้ไม่เกิน burst_max
//    โยนแชทที่ถืออยู่: เลิกกะ / ลา / ถูกเอาออกจากตาราง / ย้ายเว็บ → ให้คนที่อยู่เว็บนั้นตอนนี้
//                     ไปพัก → เก็บไว้ · ยกเว้นลูกค้าพิมพ์ใหม่ระหว่างนั้น → โยนให้คนอื่นในเว็บเดียวกัน
//                     ไปซัพพอร์ตเว็บอื่น → แชทเว็บหลักเก็บไว้
// =====================================================================
import { createClient } from "npm:@supabase/supabase-js@2";

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SB_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const db = createClient(SB_URL, SB_KEY, { auth: { persistSession: false } });

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, x-k36-token, authorization, apikey, x-client-info",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });

// ---------------------------------------------------------------- utils
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const up = (s: unknown) => String(s ?? "").trim().toUpperCase();
const isPh = (name: string) => !name || name.includes("ขาดคน");
// MD5 (Web Crypto ไม่มี MD5 · เขียนเองไม่พึ่งไลบรารี) — ใช้กับ external-sign ของ SaleSmartly
function md5(str: string): string {
  const msg = new TextEncoder().encode(str);
  const K = new Uint32Array(64), S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0;
  const len = msg.length, nBlocks = ((len + 8) >>> 6) + 1, buf = new Uint8Array(nBlocks * 64);
  buf.set(msg); buf[len] = 0x80;
  const bits = len * 8, dv = new DataView(buf.buffer);
  dv.setUint32(buf.length - 8, bits >>> 0, true); dv.setUint32(buf.length - 4, Math.floor(bits / 2 ** 32), true);
  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  for (let off = 0; off < buf.length; off += 64) {
    let A = a0, B = b0, C = c0, D = d0;
    for (let i = 0; i < 64; i++) {
      let F: number, g: number;
      if (i < 16) { F = (B & C) | (~B & D); g = i; }
      else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
      else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
      else { F = C ^ (B | ~D); g = (7 * i) % 16; }
      F = (F + A + K[i] + dv.getUint32(off + g * 4, true)) >>> 0;
      A = D; D = C; C = B;
      const sh = S[(i >>> 4) * 4 + (i % 4)];
      B = (B + ((F << sh) | (F >>> (32 - sh)))) >>> 0;
    }
    a0 = (a0 + A) >>> 0; b0 = (b0 + B) >>> 0; c0 = (c0 + C) >>> 0; d0 = (d0 + D) >>> 0;
  }
  const out = new DataView(new ArrayBuffer(16));
  [a0, b0, c0, d0].forEach((v, i) => out.setUint32(i * 4, v, true));
  return [...new Uint8Array(out.buffer)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function safeJson<T>(s: unknown, fb: T): T {
  if (s === null || s === undefined || s === "") return fb;
  if (typeof s !== "string") return s as T;
  try { return JSON.parse(s) as T; } catch { return fb; }
}
// เวลาไทย
function bkkParts(d = new Date()) {
  const t = new Date(d.getTime() + 7 * 3600e3);
  return { date: t.toISOString().slice(0, 10), min: t.getUTCHours() * 60 + t.getUTCMinutes() };
}
function addDays(date: string, n: number) {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const toMin = (v: unknown) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(v ?? ""));
  return m ? +m[1] * 60 + +m[2] : null;
};

// ---------------------------------------------------------------- config / secrets
type Cfg = Record<string, any>;
async function loadCfg(): Promise<Cfg> {
  const { data } = await db.from("ss_config").select("key, value");
  const c: Cfg = {};
  (data || []).forEach((r: any) => { c[r.key] = r.value; });
  return c;
}
async function setCfg(key: string, value: unknown, by = "") {
  await db.from("ss_config").upsert({ key, value, updated_at: new Date().toISOString(), updated_by: by });
}
const SECRET_KEYS = ["ss_api_token", "ss_webhook_token", "ss_ai_token", "ss_cron_secret"];
async function getSecret(key: string) {
  const { data } = await db.from("k36_secrets").select("value").eq("key", key).maybeSingle();
  return (data && data.value) || "";
}
async function setSecret(key: string, value: string | null, by: string) {
  if (value === null || value === "") await db.from("k36_secrets").delete().eq("key", key);
  else await db.from("k36_secrets").upsert({ key, value, updated_by: by, updated_at: new Date().toISOString() });
}

// ---------------------------------------------------------------- SaleSmartly API
async function sign(params: Record<string, string>, token: string) {
  const keys = Object.keys(params).filter((k) => params[k] !== undefined && params[k] !== null).sort();
  const str = [token, ...keys.map((k) => `${k}=${params[k]}`)].join("&");
  return await md5(str);
}
async function ssGet(cfg: Cfg, path: string, params: Record<string, string | number>) {
  const token = await getSecret("ss_api_token");
  if (!token) throw new Error("ยังไม่ได้ใส่ API Token");
  const p: Record<string, string> = { project_id: String(cfg.project_id) };
  Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== "") p[k] = String(v); });
  const qs = new URLSearchParams(p).toString();
  const res = await fetch(`${cfg.api_base}${path}?${qs}`, { headers: { "external-sign": await sign(p, token) } });
  const j = await res.json().catch(() => null);
  if (!j || j.code !== 0) throw new Error(`${path}: ${j ? `${j.code} ${j.msg}` : `HTTP ${res.status}`}`);
  return j.data;
}
async function ssPost(cfg: Cfg, path: string, params: Record<string, string | number>) {
  const token = await getSecret("ss_api_token");
  if (!token) throw new Error("ยังไม่ได้ใส่ API Token");
  const p: Record<string, string> = { project_id: String(cfg.project_id) };
  Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null) p[k] = String(v); });
  const fd = new FormData();
  Object.entries(p).forEach(([k, v]) => fd.append(k, v));
  const res = await fetch(`${cfg.api_base}${path}`, { method: "POST", body: fd, headers: { "external-sign": await sign(p, token) } });
  const j = await res.json().catch(() => null);
  if (!j || j.code !== 0) throw new Error(`${path}: ${j ? `${j.code} ${j.msg}` : `HTTP ${res.status}`}`);
  return j.data;
}
async function ssPaged(cfg: Cfg, path: string, params: Record<string, string | number>, maxPages = 20) {
  const out: any[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const d = await ssGet(cfg, path, { ...params, page, page_size: 100 });
    const list = (d && d.list) || [];
    out.push(...list);
    if (list.length < 100) break;
    await sleep(120);
  }
  return out;
}

// ---------------------------------------------------------------- sync สมาชิก / ไลน์
async function syncMembers(cfg: Cfg) {
  const list = await ssPaged(cfg, "/api/v2/get-member-list", {});
  const { data: users } = await db.from("users").select("id, username, department");
  const byName = new Map((users || []).map((u: any) => [up(u.username), u]));
  const botNick = up(cfg.bot_nickname);
  const rows = list.map((m: any) => {
    const nick = String(m.nickname || "").trim();
    const u: any = byName.get(up(nick));
    return {
      sys_user_id: m.sys_user_id,
      nickname: nick,
      username: up(nick),
      k36_user_id: u ? u.id : null,
      k36_dept: u ? up(u.department) : null,
      is_bot: up(nick) === botNick,
      member_type: m.type ?? null,
      identity_name: m.identity_name ?? null,
      online_status: m.online_status ?? null,
      is_del: !!m.is_del,
      updated_at: new Date().toISOString(),
    };
  }).filter((r: any) => r.sys_user_id);
  if (rows.length) await db.from("ss_members").upsert(rows);
  const ids = rows.map((r: any) => r.sys_user_id);
  if (ids.length) await db.from("ss_members").update({ is_del: true }).not("sys_user_id", "in", `(${ids.join(",")})`);
  return rows.length;
}
async function syncChannels(cfg: Cfg) {
  let list: any[] = [], lineErr = "";
  try { list = await ssPaged(cfg, "/api/v2/get-line-list", {}, 5); } catch (e) { lineErr = String((e as Error).message || e); }
  const { data: tl } = await db.from("settings").select("value").eq("key", "team_list").maybeSingle();
  const teams: any[] = safeJson(tl && tl.value, []);
  const { data: existing } = await db.from("ss_channels").select("channel_id, web");
  const known = new Map((existing || []).map((r: any) => [String(r.channel_id), r.web]));
  const guess = (name: string) => {
    const n = up(name).replace(/[^A-Z0-9]/g, "");
    const hit = teams.map((t) => up(t.name).replace(/[^A-Z0-9]/g, "")).filter((t) => t && n.includes(t)).sort((a, b) => b.length - a.length)[0];
    return hit ? teams.find((t) => up(t.name).replace(/[^A-Z0-9]/g, "") === hit).name : null;
  };
  const rows = list.map((c: any) => {
    const id = c.channel_id ?? c.id;
    const name = c.display_name || c.name || c.remark || String(id);
    return { channel_id: id, name, channel_type: c.channel ?? null, raw: c, web: known.get(String(id)) || guess(name), updated_at: new Date().toISOString() };
  }).filter((r: any) => r.channel_id);
  // ช่องทางที่ยังมีแชทค้างแต่ไม่อยู่ในรายการไลน์ (เช่น ถอดไลน์ออกไปแล้ว) → เพิ่มไว้ให้ผูกเว็บเองได้
  const seen = new Set(rows.map((r: any) => String(r.channel_id)));
  try {
    const sess = await ssPaged(cfg, "/api/v2/get-session-list", { session_status: 0, sub_status: 1 }, 3);
    sess.forEach((s: any) => {
      const id = String(s.channel_id || "");
      if (!id || seen.has(id)) return;
      seen.add(id);
      rows.push({ channel_id: Number(id), name: `ช่องทาง ${id} (พบจากแชทค้าง)`, channel_type: s.channel ?? null, raw: { from: "session_list" }, web: known.get(id) || null, updated_at: new Date().toISOString() });
    });
  } catch { /* ไม่เป็นไร */ }
  if (rows.length) await db.from("ss_channels").upsert(rows);
  if (lineErr && !rows.length) throw new Error(lineErr);
  return rows.length;
}

// ---------------------------------------------------------------- บริบท K36 ของ "ตอนนี้"
type Ctx = {
  shift: string | null; workDate: string | null; minInShift: number;
  webs: string[];
  am: Record<string, string[]>; amql: Record<string, string[]>;      // ตารางหลัก (ชื่อ)
  sec: Record<string, string[]>; secQl: Record<string, string[]>;   // เว็บรอง → ชื่อ
  supIn: Record<string, string[]>;                                  // ซัพพอร์ตเข้าเว็บนี้ตอนนี้
  supAway: Set<string>;                                             // คนที่กำลังไปซัพพอร์ตเว็บอื่น
  groups: string[][];                                               // กลุ่มพี่เลี้ยง (ห้องดิส)
  onLeave: Set<string>; onBreak: Map<string, any>;
  userDept: Map<string, string>;
  members: Map<string, any>; bySys: Map<number, any>; bot: any | null;
  channels: Map<number, any>;
  sim: Map<string, { received: number; last_at: string }>;   // จำลอง: ยอดรับสมมุติ (ไม่เขียนลงฐานข้อมูล)
  simStreak: Map<string, { username: string; n: number }>;
};
async function loadCtx(cfg: Cfg, now = new Date()): Promise<Ctx> {
  const shiftIds: string[] = Array.isArray(cfg.shifts) ? cfg.shifts : ["กะเช้า", "กะดึก"];
  const timeKeys = shiftIds.flatMap((s) => [`open_time_${s.replace(/^กะ/, "")}`, `close_time_${s.replace(/^กะ/, "")}`]);
  const { data: base } = await db.from("settings").select("key, value").in("key", [...timeKeys, "team_list", "break_web_groups"]);
  const S: Record<string, string> = {};
  (base || []).forEach((r: any) => { S[r.key] = r.value; });
  const { date: today, min } = bkkParts(now);

  let shift: string | null = null, workDate: string | null = null, minInShift = 0;
  for (const s of shiftIds) {
    const suf = s.replace(/^กะ/, "");
    const o = toMin(S[`open_time_${suf}`]), c = toMin(S[`close_time_${suf}`]);
    if (o === null || c === null) continue;
    if (c > o) { if (min >= o && min < c) { shift = s; workDate = today; minInShift = min; break; } }
    else {
      if (min >= o) { shift = s; workDate = today; minInShift = min; break; }
      if (min < c) { shift = s; workDate = addDays(today, -1); minInShift = min + 1440; break; }
    }
  }
  const webs: string[] = safeJson<any[]>(S.team_list, []).map((t) => t.name).filter(Boolean);
  const groupsAll = safeJson<any>(S.break_web_groups, {});
  const ctx: Ctx = {
    shift, workDate, minInShift, webs,
    am: {}, amql: {}, sec: {}, secQl: {}, supIn: {}, supAway: new Set(),
    groups: (shift && groupsAll.AMQL && Array.isArray(groupsAll.AMQL[shift])) ? groupsAll.AMQL[shift] : [],
    onLeave: new Set(), onBreak: new Map(), userDept: new Map(),
    members: new Map(), bySys: new Map(), bot: null, channels: new Map(),
    sim: new Map(), simStreak: new Map(),
  };

  const [{ data: users }, { data: mem }, { data: ch }] = await Promise.all([
    db.from("users").select("id, username, department"),
    db.from("ss_members").select("*").eq("is_del", false),
    db.from("ss_channels").select("*"),
  ]);
  const uidName = new Map<string, string>();
  (users || []).forEach((u: any) => { uidName.set(String(u.id), up(u.username)); ctx.userDept.set(up(u.username), up(u.department)); });
  (mem || []).forEach((m: any) => {
    ctx.bySys.set(Number(m.sys_user_id), m);
    if (m.is_bot) ctx.bot = m; else if (m.username) ctx.members.set(m.username, m);
  });
  (ch || []).forEach((c: any) => ctx.channels.set(Number(c.channel_id), c));

  // คนที่ออกจากที่นั่งอยู่ (BOTLINK) — ไม่มี break_end และเริ่มไม่เกิน 6 ชม.
  const { data: brk } = await db.from("break_logs").select("staff_name, break_reason, break_start")
    .is("break_end", null).gte("break_start", new Date(now.getTime() - 6 * 3600e3).toISOString());
  (brk || []).forEach((b: any) => ctx.onBreak.set(up(b.staff_name), b));

  if (!shift || !workDate) return ctx;

  const keys = ["AM", "AMQL"].flatMap((d) => [
    `duty_roster_${d}_${workDate}_${shift}`, `duty_multi_sup_${d}_${workDate}_${shift}`, `duty_support_${d}_${workDate}_${shift}`,
  ]);
  const [{ data: rows }, { data: lv }] = await Promise.all([
    db.from("settings").select("key, value").in("key", keys),
    db.from("leave_requests").select("user_name, user_id, reason").eq("leave_date", workDate),
  ]);
  const R: Record<string, any> = {};
  (rows || []).forEach((r: any) => { R[r.key] = safeJson(r.value, {}); });
  const codes: string[] = Array.isArray(cfg.leave_codes) ? cfg.leave_codes : ["X", "KL", "PN", "KP", "TX"];
  (lv || []).forEach((l: any) => {
    if (!codes.includes(String(l.reason || "X"))) return;
    const n = uidName.get(String(l.user_id)) || up(l.user_name);
    if (n) ctx.onLeave.add(n);
  });

  const fill = (dept: string, main: Record<string, string[]>, sec: Record<string, string[]>) => {
    const roster = R[`duty_roster_${dept}_${workDate}_${shift}`] || {};
    const sups = R[`duty_multi_sup_${dept}_${workDate}_${shift}`] || {};
    Object.keys(roster).forEach((web) => {
      if (!Array.isArray(roster[web])) return;
      roster[web].forEach((x: any) => {
        const n = up(x && x.username);
        if (isPh(n)) return;
        (main[web] = main[web] || []).includes(n) || main[web].push(n);
        if (x.secondary_team) (sec[x.secondary_team] = sec[x.secondary_team] || []).includes(n) || sec[x.secondary_team].push(n);
      });
    });
    Object.keys(sups).forEach((uid) => {
      const n = uidName.get(String(uid));
      if (!n || !Array.isArray(sups[uid])) return;
      sups[uid].forEach((w: string) => { (sec[w] = sec[w] || []).includes(n) || sec[w].push(n); });
    });
    const sup = R[`duty_support_${dept}_${workDate}_${shift}`] || {};
    Object.values(sup).forEach((p: any) => {
      if (!p || !p.target || !Array.isArray(p.slots)) return;
      p.slots.forEach((s: any) => {
        if (!s || !s.name || !(minInShift >= s.start && minInShift < s.end)) return;
        const n = up(s.name);
        (ctx.supIn[p.target] = ctx.supIn[p.target] || []).includes(n) || ctx.supIn[p.target].push(n);
        ctx.supAway.add(n);
      });
    });
  };
  fill("AM", ctx.am, ctx.sec);
  fill("AMQL", ctx.amql, ctx.secQl);
  return ctx;
}

// คนที่ "รับผิดชอบ" เว็บนี้ตอนนี้ (ยังไม่กรองพัก/ออฟไลน์) แยกเป็นชั้น
function tiers(ctx: Ctx, web: string) {
  const uniq = (a: string[]) => [...new Set(a)];
  const away = (n: string) => ctx.supAway.has(n) && !(ctx.supIn[web] || []).includes(n);
  const t1 = uniq([...(ctx.am[web] || []), ...(ctx.sec[web] || []), ...(ctx.supIn[web] || [])]).filter((n) => !away(n));
  const t2 = uniq([...(ctx.amql[web] || []), ...(ctx.secQl[web] || [])]).filter((n) => !away(n) && !t1.includes(n));
  const grp = ctx.groups.find((g) => Array.isArray(g) && g.includes(web)) || [];
  const t3 = uniq(grp.filter((w) => w !== web).flatMap((w) => ctx.amql[w] || [])).filter((n) => !away(n) && !t1.includes(n) && !t2.includes(n));
  return { t1, t2, t3 };
}
// คนนี้ "ควรถือแชทของเว็บนี้ต่อ" ไหม (ไม่สนพัก/ออฟไลน์) — ใช้ตอนเช็กโยนแชทค้าง
function holderKeeps(ctx: Ctx, web: string, name: string) {
  if (ctx.onLeave.has(name)) return { keep: false, reason: "leave" };
  const { t1, t2, t3 } = tiers(ctx, web);
  if (t1.includes(name) || t2.includes(name) || t3.includes(name)) return { keep: true, reason: "" };
  // ไปซัพพอร์ตเว็บอื่นอยู่ → แชทเว็บหลัก/รองของตัวเองเก็บไว้
  const own = [...(ctx.am[web] || []), ...(ctx.sec[web] || []), ...(ctx.amql[web] || []), ...(ctx.secQl[web] || [])];
  if (ctx.supAway.has(name) && own.includes(name)) return { keep: true, reason: "" };
  const inAny = Object.values(ctx.am).some((a) => a.includes(name)) || Object.values(ctx.amql).some((a) => a.includes(name));
  return { keep: false, reason: inAny ? "moved_web" : "shift_end" };
}
function available(ctx: Ctx, cfg: Cfg, name: string) {
  const m = ctx.members.get(name);
  if (!m) return { ok: false, why: "no_account" };
  if (ctx.onLeave.has(name)) return { ok: false, why: "leave" };
  if (ctx.onBreak.has(name)) return { ok: false, why: "break" };
  if (Number(m.online_status) !== 1) return { ok: false, why: "offline" };
  if (cfg.mode === "test" && !(cfg.test_users || []).map(up).includes(name)) return { ok: false, why: "not_test_user" };
  return { ok: true, why: "" };
}

// เลือกคน: รับน้อยสุดในกะ → ได้ล่าสุดนานสุด · เพดานรับติดกัน
async function pick(ctx: Ctx, cfg: Cfg, web: string, exclude: string[] = []) {
  const T = tiers(ctx, web);
  for (const [tier, names] of [["staff", T.t1], ["mentor", T.t2], ["mentor_group", T.t3]] as [string, string[]][]) {
    const pool = names.filter((n) => !exclude.includes(n) && available(ctx, cfg, n).ok);
    if (!pool.length) continue;
    const [{ data: cnt }, { data: st }] = await Promise.all([
      db.from("ss_counts").select("username, received, last_at").eq("work_date", ctx.workDate).eq("shift", ctx.shift).eq("web", web),
      db.from("ss_streak").select("username, n").eq("work_date", ctx.workDate).eq("shift", ctx.shift).eq("web", web).maybeSingle(),
    ]);
    const C = new Map<string, any>((cnt || []).map((r: any) => [r.username, { ...r }]));
    // โหมดจำลอง: บวกยอดสมมุติที่เพิ่งแจกในรอบนี้ เพื่อให้เห็นการสลับคนเหมือนของจริง
    ctx.sim.forEach((v, k) => {
      const [w, n] = k.split("|");
      if (w !== web) return;
      const c = C.get(n) || { username: n, received: 0, last_at: "" };
      c.received = (c.received || 0) + v.received;
      if (v.last_at > (c.last_at || "")) c.last_at = v.last_at;
      C.set(n, c);
    });
    const stSim = ctx.simStreak.get(web);
    const stEff = stSim || st;
    const sorted = pool.map((n) => ({ n, rc: (C.get(n) as any)?.received || 0, la: (C.get(n) as any)?.last_at || "" }))
      .sort((a, b) => a.rc - b.rc || (a.la < b.la ? -1 : a.la > b.la ? 1 : 0) || a.n.localeCompare(b.n));
    let chosen = sorted[0];
    const burst = Number(cfg.burst_max) || 2;
    if (stEff && stEff.username === chosen.n && stEff.n >= burst && sorted.length > 1) chosen = sorted[1];
    return { name: chosen.n, member: ctx.members.get(chosen.n), tier };
  }
  return null;
}

// ---------------------------------------------------------------- events
async function openEvent(kind: string, key: string, username: string | null, web: string | null, detail: any) {
  const { data } = await db.from("ss_events").select("id").eq("kind", kind).eq("key", key).is("ended_at", null).maybeSingle();
  if (data) await db.from("ss_events").update({ last_seen: new Date().toISOString(), detail }).eq("id", data.id);
  else await db.from("ss_events").insert({ kind, key, username, web, detail });
}
async function closeEvents(kind: string, keepKeys: string[]) {
  const { data } = await db.from("ss_events").select("id, key").eq("kind", kind).is("ended_at", null);
  const ids = (data || []).filter((r: any) => !keepKeys.includes(r.key)).map((r: any) => r.id);
  if (ids.length) await db.from("ss_events").update({ ended_at: new Date().toISOString() }).in("id", ids);
}

// ---------------------------------------------------------------- โยนแชท
type Sess = { session_id: string; chat_user_id: string; channel_id: number; sys_user_id: number };
async function assign(cfg: Cfg, ctx: Ctx, s: Sess, web: string, to: any, tier: string, reason: string, dry: boolean) {
  const from = ctx.bySys.get(Number(s.sys_user_id));
  const row: any = {
    session_id: s.session_id, chat_user_id: s.chat_user_id, channel_id: s.channel_id, web,
    work_date: ctx.workDate, shift: ctx.shift, from_sys: s.sys_user_id || 0, from_name: from ? from.nickname : (s.sys_user_id ? String(s.sys_user_id) : "รอมอบหมาย"),
    to_sys: to.sys_user_id, to_name: to.nickname, tier, reason, dry_run: dry, ok: true,
  };
  if (dry) {
    if (!to.is_bot) {
      const k = `${web}|${to.username}`, v = ctx.sim.get(k) || { received: 0, last_at: "" };
      v.received++; v.last_at = new Date(Date.now() + ctx.sim.size).toISOString(); ctx.sim.set(k, v);
      const st0 = ctx.simStreak.get(web);
      ctx.simStreak.set(web, st0 && st0.username === to.username ? { username: to.username, n: st0.n + 1 } : { username: to.username, n: 1 });
    }
  } else {
    try {
      await ssPost(cfg, "/api/v2/assign-chat-user", {
        session_id: s.session_id, chat_user_id: s.chat_user_id, sys_user_id: s.sys_user_id || 0, assign_sys_user_id: to.sys_user_id,
      });
      if (!to.is_bot) await db.rpc("ss_bump", { p_date: ctx.workDate, p_shift: ctx.shift, p_web: web, p_user: to.username });
    } catch (e) { row.ok = false; row.error = String((e as Error).message || e); }
  }
  await db.from("ss_log").insert(row);
  return row;
}
// แชทที่ยังไม่มีคนรับ (รอมอบหมาย / อยู่ที่บอท) → หาคนรับ
async function dispatchNew(cfg: Cfg, ctx: Ctx, s: Sess, reason: string, dry: boolean) {
  const ch = ctx.channels.get(Number(s.channel_id));
  if (!ch || !ch.enabled || !ch.web) return { skip: "channel_off" };
  if (!ctx.shift) return { skip: "no_shift" };
  const p = await pick(ctx, cfg, ch.web);
  if (!p) {
    // ไม่มีใครรับได้ → เอาไปไว้ที่บอท (ถ้ายังไม่อยู่) + แจ้งเตือน
    // โหมดทดสอบ: ไม่ย้ายแชทของคนอื่นไปไว้ที่บอท แค่แจ้งเตือน
    if (cfg.mode !== "test" && ctx.bot && Number(s.sys_user_id) !== Number(ctx.bot.sys_user_id) && !dry) await assign(cfg, ctx, s, ch.web, ctx.bot, "bot", "no_one_available", false);
    if (!dry) await openEvent("waiting", s.session_id, null, ch.web, { chat_user_id: s.chat_user_id, channel_id: s.channel_id });
    return { waiting: ch.web };
  }
  const r = await assign(cfg, ctx, s, ch.web, p.member, p.tier, reason, dry);
  if (r.ok && !dry) await db.from("ss_events").update({ ended_at: new Date().toISOString() }).eq("kind", "waiting").eq("key", s.session_id).is("ended_at", null);
  return { to: p.name, tier: p.tier, ok: r.ok, error: r.error };
}
// แชทที่คนถืออยู่ → โยนให้คนอื่นในเว็บเดียวกัน
async function reassignHeld(cfg: Cfg, ctx: Ctx, s: Sess, web: string, holder: string, reason: string, dry: boolean) {
  const p = await pick(ctx, cfg, web, [holder]);
  if (!p) {
    if (reason === "away_new_msg") return { kept: "no_one_available" };          // ลูกค้าพิมพ์ใหม่แต่ไม่มีใครว่าง → อยู่ที่เดิม
    if (ctx.bot && !dry) {                                                        // คนเดิมไม่อยู่แล้ว → ไปรอที่บอท
      await assign(cfg, ctx, s, web, ctx.bot, "bot", reason, false);
      await openEvent("waiting", s.session_id, null, web, { chat_user_id: s.chat_user_id, channel_id: s.channel_id, from: holder });
    }
    return { waiting: web };
  }
  const r = await assign(cfg, ctx, s, web, p.member, p.tier, reason, dry);
  return { to: p.name, tier: p.tier, ok: r.ok, error: r.error };
}

// ---------------------------------------------------------------- tick (ทุก 1 นาที)
async function tick(cfg: Cfg, dry: boolean) {
  const out: any = { at: new Date().toISOString(), dry, actions: [] as any[] };
  await syncMembers(cfg);
  const ctx = await loadCtx(cfg);
  out.shift = ctx.shift; out.workDate = ctx.workDate;
  const enabledCh = [...ctx.channels.values()].filter((c) => c.enabled && c.web);
  const chIds = new Set(enabledCh.map((c) => Number(c.channel_id)));

  // ออฟไลน์ผิดเวลา: มีชื่อในตาราง (ชั้นพนักงาน/พี่เลี้ยงเว็บ) ไม่ได้พัก ไม่ได้ลา แต่ออฟไลน์
  const offKeys: string[] = [];
  if (ctx.shift) {
    for (const c of enabledCh) {
      const { t1, t2 } = tiers(ctx, c.web);
      for (const n of [...t1, ...t2]) {
        const m = ctx.members.get(n);
        if (!m || ctx.onLeave.has(n) || ctx.onBreak.has(n) || Number(m.online_status) === 1) continue;
        const key = `${ctx.workDate}|${ctx.shift}|${n}`;
        if (!offKeys.includes(key)) { offKeys.push(key); if (!dry) await openEvent("offline_on_duty", key, n, c.web, { status: m.online_status }); }
      }
    }
  }
  if (!dry) await closeEvents("offline_on_duty", offKeys);

  if (!ctx.shift || !enabledCh.length) return out;
  const max = Number(cfg.max_per_tick) || 40;

  // 1) แชทที่ยังไม่มีคนรับ + แชทที่อยู่กับบอท
  const pending: any[] = [];
  pending.push(...await ssPaged(cfg, "/api/v2/get-session-list", { session_status: 0, sub_status: 1 }, 5));
  if (ctx.bot) pending.push(...await ssPaged(cfg, "/api/v2/get-session-list", { session_status: 0, sys_user_id: ctx.bot.sys_user_id }, 5));
  const seenS = new Set<string>();
  for (const s0 of pending) {
    if (out.actions.length >= max) break;
    if (!chIds.has(Number(s0.channel_id)) || !s0.session_id || seenS.has(s0.session_id)) continue;
    seenS.add(s0.session_id);
    const onBot = !!ctx.bot && Number(s0.sys_user_id) === Number(ctx.bot.sys_user_id);
    // แชทรอมอบหมาย: SaleSmartly ยังส่ง sys_user_id ของคนที่เคยถือไว้ล่าสุดมาด้วย → ตอนโยนต้องบอกว่าผู้ถือปัจจุบัน = 0
    if (!onBot && s0.sub_status !== undefined && Number(s0.sub_status) !== 1) continue;   // มีคนถืออยู่จริง → ไม่ใช่งานของขั้นนี้
    const prev = ctx.bySys.get(Number(s0.sys_user_id));
    const s = { ...s0, sys_user_id: onBot ? s0.sys_user_id : 0 };
    const r = await dispatchNew(cfg, ctx, s, onBot ? "retry_from_bot" : "unassigned", dry);
    if (r && !("skip" in r)) out.actions.push({ session: s.session_id, from: onBot ? "บอท" : (prev ? `รอมอบหมาย (เคยอยู่กับ ${prev.nickname})` : "รอมอบหมาย"), ...r });
    await sleep(100);
  }

  // 2) แชทที่คนถืออยู่ แต่คนนั้นไม่ควรถือแล้ว (เลิกกะ / ลา / ถูกเอาออก / ย้ายเว็บ)
  if (cfg.handover !== false) {
    const held = await ssPaged(cfg, "/api/v2/get-session-list", { session_status: 0, sub_status: 0 }, 20);
    const depts: string[] = (cfg.dispatch_depts || ["AM", "AMQL"]).map(up);
    for (const s of held) {
      if (out.actions.length >= max) break;
      if (!chIds.has(Number(s.channel_id)) || !s.session_id) continue;
      const m = ctx.bySys.get(Number(s.sys_user_id));
      if (!m || m.is_bot || !m.username) continue;
      const dept = ctx.userDept.get(m.username) || "";
      if (!depts.includes(dept)) continue;                                        // หัวหน้า/แอดมินถือไว้ → ไม่ยุ่ง
      if (cfg.mode === "test" && !(cfg.test_users || []).map(up).includes(m.username)) continue;
      const web = ctx.channels.get(Number(s.channel_id)).web;
      const k = holderKeeps(ctx, web, m.username);
      if (k.keep) continue;
      const r = await reassignHeld(cfg, ctx, s, web, m.username, k.reason, dry);
      out.actions.push({ session: s.session_id, from: m.username, reason: k.reason, ...r });
      await sleep(100);
    }
  }
  return out;
}

// ---------------------------------------------------------------- webhooks
async function onAiHook(req: Request, cfg: Cfg) {
  const auth = req.headers.get("authorization") || "";
  const tok = await getSecret("ss_ai_token");
  if (!tok || auth !== `Bearer ${tok}`) return json({ ok: false, error: "unauthorized" }, 401);
  const body = await req.json().catch(() => ({}));
  await db.from("ss_inbox").insert({ src: "ai", body });
  if (cfg.enabled !== true) return json({ ok: true, skipped: "disabled" });
  const ev = String(body.event_type || "");
  if (!["assign", "reassign", "new_message", "collaborator_assign"].includes(ev)) return json({ ok: true, ignored: ev });
  if (!body.session_id) return json({ ok: true, ignored: "no_session" });
  // หา channel_id ของแชทนี้จาก session list
  const d = await ssGet(cfg, "/api/v2/get-session-list", { page: 1, page_size: 10, session_id: body.session_id });
  const s = ((d && d.list) || [])[0];
  if (!s) return json({ ok: true, ignored: "session_not_found" });
  const ctx = await loadCtx(cfg);
  const r = await dispatchNew(cfg, ctx, { ...s, sys_user_id: body.current_assign_sys_user_id || s.sys_user_id }, "new", false);
  return json({ ok: true, r });
}
async function onProjectHook(req: Request, cfg: Cfg, url: URL) {
  const raw = await req.text();
  let body: any = {};
  try { body = JSON.parse(raw); } catch { /* form? */ body = Object.fromEntries(new URLSearchParams(raw)); }
  const data = safeJson<any>(body.data, {});
  await db.from("ss_inbox").insert({ src: "hook", body: { event: body.event, data, q: Object.fromEntries(url.searchParams) } });
  if (cfg.enforce_signature === true) {
    const wt = await getSecret("ss_webhook_token");
    const sig = url.searchParams.get("signature") || "";
    const cand = [await md5(`${wt}&data=${body.data}&event=${body.event}`)];
    const ts = url.searchParams.get("timestamp");
    if (ts) cand.push(await md5(`${wt}&data=${body.data}&event=${body.event}&timestamp=${ts}`));
    if (!wt || !cand.includes(sig)) return json({ ok: false, error: "bad_signature" }, 401);
  }
  if (cfg.enabled !== true) return json({ ok: true, skipped: "disabled" });
  if (String(body.event) !== "message") return json({ ok: true, ignored: body.event });
  const sessionId = data.chat_session_encrypt_id || "";
  const channelId = Number(data.channel_id || 0);
  if (!sessionId || !channelId) return json({ ok: true, ignored: "no_session" });
  const ctx = await loadCtx(cfg);
  const ch = ctx.channels.get(channelId);
  if (!ch || !ch.enabled || !ch.web) return json({ ok: true, ignored: "channel_off" });
  const s: Sess = { session_id: sessionId, chat_user_id: String(data.chat_user_id), channel_id: channelId, sys_user_id: Number(data.sys_user_id || 0) };
  const holder = ctx.bySys.get(s.sys_user_id);
  if (!s.sys_user_id || (holder && holder.is_bot)) return json({ ok: true, r: await dispatchNew(cfg, ctx, s, "new", false) });
  if (!holder || !holder.username) return json({ ok: true, ignored: "holder_unknown" });
  if (cfg.mode === "test" && !(cfg.test_users || []).map(up).includes(holder.username)) return json({ ok: true, ignored: "not_test_user" });
  // คนถือแชทออกจากที่นั่งอยู่ แล้วลูกค้าพิมพ์มาใหม่ → โยนให้คนอื่นในเว็บเดียวกัน
  if (ctx.onBreak.has(holder.username)) return json({ ok: true, r: await reassignHeld(cfg, ctx, s, ch.web, holder.username, "away_new_msg", false) });
  return json({ ok: true, kept: holder.username });
}

// ---------------------------------------------------------------- admin (หน้า K36)
async function adminAuth(req: Request) {
  const tok = req.headers.get("x-k36-token") || "";
  const { data: uid } = await db.rpc("k36_auth_uid", { p_token: tok });
  if (!uid) return null;
  const [{ data: a }, { data: b }, { data: u }] = await Promise.all([
    db.rpc("k36_user_has_perm", { p_uid: uid, p_perm: "salesmartly" }),
    db.rpc("k36_user_has_perm", { p_uid: uid, p_perm: "admin_settings" }),
    db.from("users").select("username").eq("id", uid).maybeSingle(),
  ]);
  if (!a && !b) return null;
  return { uid, name: (u && u.username) || String(uid) };
}
async function status(cfg: Cfg) {
  const ctx = await loadCtx(cfg);
  const [{ data: ch }, { data: mem }, { data: ev }, { data: log }, { data: cnt }, { data: users }, { data: lastInbox }] = await Promise.all([
    db.from("ss_channels").select("channel_id, name, web, enabled, updated_at").order("name"),
    db.from("ss_members").select("sys_user_id, nickname, username, k36_user_id, k36_dept, is_bot, online_status, is_del, updated_at").eq("is_del", false).order("nickname"),
    db.from("ss_events").select("*").or(`ended_at.is.null,started_at.gte.${new Date(Date.now() - 24 * 3600e3).toISOString()}`).order("started_at", { ascending: false }).limit(200),
    db.from("ss_log").select("*").order("at", { ascending: false }).limit(100),
    ctx.workDate ? db.from("ss_counts").select("web, username, received, last_at").eq("work_date", ctx.workDate).eq("shift", ctx.shift) : Promise.resolve({ data: [] }),
    db.from("users").select("username, department").in("department", ["AM", "AMQL", "AMTT"]),
    db.from("ss_inbox").select("src, at").order("at", { ascending: false }).limit(1),
  ]);
  const secrets: Record<string, boolean> = {};
  for (const k of SECRET_KEYS) secrets[k] = !!(await getSecret(k));
  const webs = ctx.webs.map((web) => {
    const T = tiers(ctx, web);
    const row = (n: string, tier: string) => {
      const a = available(ctx, cfg, n);
      const c = (cnt || []).find((x: any) => x.web === web && x.username === n);
      return { name: n, tier, ok: a.ok, why: a.why, received: c ? c.received : 0, onBreak: ctx.onBreak.get(n)?.break_reason || null, online: ctx.members.get(n)?.online_status ?? null };
    };
    return { web, staff: T.t1.map((n) => row(n, "staff")), mentor: T.t2.map((n) => row(n, "mentor")), group: T.t3.map((n) => row(n, "mentor_group")) };
  });
  const { date, min } = bkkParts();
  return {
    now: { date, min }, shift: ctx.shift, workDate: ctx.workDate,
    config: cfg, secrets, channels: ch || [], members: mem || [], events: ev || [], log: log || [], webs,
    k36Users: users || [], bot: ctx.bot, lastWebhook: lastInbox && lastInbox[0],
  };
}
async function onAdmin(req: Request, cfg: Cfg) {
  const me = await adminAuth(req);
  if (!me) return json({ ok: false, error: "ไม่มีสิทธิ์ (ต้องมีสิทธิ์ salesmartly หรือ ตั้งค่าระบบ)" }, 403);
  const b = await req.json().catch(() => ({}));
  const op = String(b.op || "status");
  try {
    if (op === "status") return json({ ok: true, ...(await status(cfg)) });
    if (op === "config_set") {
      const allowed = ["enabled", "mode", "test_users", "burst_max", "handover", "enforce_signature", "max_per_tick", "bot_nickname", "project_id", "leave_codes"];
      if (!allowed.includes(b.key)) return json({ ok: false, error: "แก้ค่านี้ไม่ได้" }, 400);
      await setCfg(b.key, b.value, me.name);
      await db.from("system_logs").insert({ action_type: "ตั้งค่า SaleSmartly", performed_by: me.name, target_details: `${b.key} = ${JSON.stringify(b.value)}` });
      return json({ ok: true });
    }
    if (op === "secret_set") {
      if (!["ss_api_token", "ss_webhook_token"].includes(b.key)) return json({ ok: false, error: "แก้ค่านี้ไม่ได้" }, 400);
      await setSecret(b.key, b.value ? String(b.value).trim() : null, me.name);
      await db.from("system_logs").insert({ action_type: "ตั้งค่า SaleSmartly", performed_by: me.name, target_details: `อัปเดต ${b.key}` });
      return json({ ok: true });
    }
    if (op === "gen_ai_token") {
      const t = [...crypto.getRandomValues(new Uint8Array(24))].map((x) => x.toString(16).padStart(2, "0")).join("");
      await setSecret("ss_ai_token", t, me.name);
      await db.from("system_logs").insert({ action_type: "ตั้งค่า SaleSmartly", performed_by: me.name, target_details: "สร้างโทเค็นพนักงาน AI ใหม่" });
      return json({ ok: true, token: t });
    }
    if (op === "sync") {
      const m = await syncMembers(cfg);
      let c = 0, cErr = "";
      try { c = await syncChannels(cfg); } catch (e) { cErr = String((e as Error).message); }
      return json({ ok: true, members: m, channels: c, channelError: cErr });
    }
    if (op === "channel_set") {
      await db.from("ss_channels").update({ web: b.web || null, enabled: !!b.enabled, updated_at: new Date().toISOString() }).eq("channel_id", b.channel_id);
      await db.from("system_logs").insert({ action_type: "ตั้งค่า SaleSmartly", performed_by: me.name, target_details: `ไลน์ ${b.channel_id} → ${b.web || '-'} ${b.enabled ? 'เปิด' : 'ปิด'}` });
      return json({ ok: true });
    }
    if (op === "run_now") {
      const dry = b.dry !== false;
      if (!dry && cfg.enabled !== true) return json({ ok: false, error: "บอทปิดอยู่ ใช้ได้แค่จำลอง" }, 400);
      return json({ ok: true, result: await tick(cfg, dry) });
    }
    if (op === "inbox") {
      const { data } = await db.from("ss_inbox").select("*").order("at", { ascending: false }).limit(20);
      return json({ ok: true, inbox: data || [] });
    }
    return json({ ok: false, error: "unknown op" }, 400);
  } catch (e) {
    return json({ ok: false, error: String((e as Error).message || e) }, 500);
  }
}

// ---------------------------------------------------------------- main
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const url = new URL(req.url);
  const a = url.searchParams.get("a") || "";
  try {
    const cfg = await loadCfg();
    if (a === "ai") return await onAiHook(req, cfg);
    if (a === "hook") return await onProjectHook(req, cfg, url);
    if (a === "admin") return await onAdmin(req, cfg);
    if (a === "selftest") {
      // ตรวจตรรกะจากฝั่งฐานข้อมูล (ไม่เรียก API SaleSmartly · ไม่โยนแชท) — ต้องมีรหัส cron
      const sec = await getSecret("ss_cron_secret");
      if (!sec || req.headers.get("x-ss-cron") !== sec) return json({ ok: false }, 401);
      const st = await status(cfg);
      return json({ ok: true, shift: st.shift, workDate: st.workDate, now: st.now, webs: st.webs, members: st.members.length, channels: st.channels });
    }
    if (a === "tick") {
      const sec = await getSecret("ss_cron_secret");
      if (!sec || req.headers.get("x-ss-cron") !== sec) return json({ ok: false }, 401);
      await setCfg("health", { last_tick: new Date().toISOString() });
      if (cfg.enabled !== true) return json({ ok: true, skipped: "disabled" });
      const r = await tick(cfg, false);
      await setCfg("health", { last_tick: new Date().toISOString(), last_actions: r.actions.length, shift: r.shift, workDate: r.workDate });
      await db.from("ss_inbox").delete().lt("at", new Date(Date.now() - 7 * 864e5).toISOString());
      return json({ ok: true, actions: r.actions.length });
    }
    return json({ ok: true, name: "salesmartly-dispatch" });
  } catch (e) {
    try { await openEvent("bot_error", "main", null, null, { error: String((e as Error).message || e), a, at: new Date().toISOString() }); } catch { /* */ }
    return json({ ok: false, error: String((e as Error).message || e) }, 500);
  }
});
