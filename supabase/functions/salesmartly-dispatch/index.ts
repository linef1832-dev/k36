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
// เก็บค่าลับไว้ในหน่วยความจำ 60 วิ (ไม่อ่านฐานข้อมูลทุกครั้งที่เรียก SaleSmartly)
const secretCache = new Map<string, { v: string; t: number }>();
async function getSecret(key: string) {
  const c = secretCache.get(key);
  if (c && Date.now() - c.t < 60e3) return c.v;
  const { data } = await db.from("k36_secrets").select("value").eq("key", key).maybeSingle();
  const v = (data && data.value) || "";
  secretCache.set(key, { v, t: Date.now() });
  return v;
}
async function setSecret(key: string, value: string | null, by: string) {
  secretCache.delete(key);
  if (value === null || value === "") await db.from("k36_secrets").delete().eq("key", key);
  else await db.from("k36_secrets").upsert({ key, value, updated_by: by, updated_at: new Date().toISOString() });
}

// ---------------------------------------------------------------- SaleSmartly API
async function sign(params: Record<string, string>, token: string) {
  const keys = Object.keys(params).filter((k) => params[k] !== undefined && params[k] !== null).sort();
  const str = [token, ...keys.map((k) => `${k}=${params[k]}`)].join("&");
  return md5(str);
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

// งานพร้อมกันทีละ n (ไม่ยิง SaleSmartly รัวเกิน)
async function pool<T>(items: T[], n: number, fn: (x: T) => Promise<void>) {
  let i = 0;
  const run = async () => { while (i < items.length) { const x = items[i++]; await fn(x); } };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(n, items.length)) }, run));
}

// ---------------------------------------------------------------- sync สมาชิก / ไลน์
// บันทึกเฉพาะคนที่ข้อมูลเปลี่ยน (ไม่เขียนทับทุกคนทุกนาที)
async function syncMembers(cfg: Cfg) {
  const list = await ssPaged(cfg, "/api/v2/get-member-list", {});
  const [{ data: users }, { data: old }] = await Promise.all([
    db.from("users").select("id, username, department"),
    db.from("ss_members").select("sys_user_id, nickname, username, k36_user_id, k36_dept, is_bot, member_type, identity_name, online_status, is_del"),
  ]);
  const byName = new Map((users || []).map((u: any) => [up(u.username), u]));
  const prev = new Map((old || []).map((r: any) => [Number(r.sys_user_id), r]));
  const botNick = up(cfg.bot_nickname);
  const now = new Date().toISOString();
  const seen = new Set<number>();
  const changed: any[] = [];
  for (const m of list) {
    if (!m.sys_user_id) continue;
    const nick = String(m.nickname || "").trim();
    const u: any = byName.get(up(nick));
    const r = {
      sys_user_id: Number(m.sys_user_id), nickname: nick, username: up(nick),
      k36_user_id: u ? u.id : null, k36_dept: u ? up(u.department) : null,
      is_bot: up(nick) === botNick, member_type: m.type ?? null, identity_name: m.identity_name ?? null,
      online_status: m.online_status ?? null, is_del: !!m.is_del,
    };
    seen.add(r.sys_user_id);
    const p: any = prev.get(r.sys_user_id);
    const same = p && (Object.keys(r) as (keyof typeof r)[]).every((k) => String(p[k] ?? "") === String(r[k] ?? ""));
    if (!same) changed.push({ ...r, updated_at: now });
  }
  if (changed.length) await db.from("ss_members").upsert(changed);
  const gone = [...prev.values()].filter((p: any) => !p.is_del && !seen.has(Number(p.sys_user_id))).map((p: any) => p.sys_user_id);
  if (gone.length && list.length) await db.from("ss_members").update({ is_del: true, updated_at: now }).in("sys_user_id", gone);
  return { total: list.length, changed: changed.length + gone.length };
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
type Cnt = { received: number; last_at: string; pend: number };   // pend = แชทที่รับต่อมา รอ +1 เมื่อตอบ (ใช้ถ่วงการแจก ไม่ใช่ยอดจริง)
type Ctx = {
  shift: string | null; workDate: string | null; minInShift: number;
  shiftAge: number;                                                 // เข้ากะมาแล้วกี่นาที
  hoGiven: Map<string, number>;                                     // แชทส่งต่อตอนเปลี่ยนกะ ที่ให้แต่ละคนไปในรอบนี้ (โหมด cap)
  webs: string[];
  am: Record<string, string[]>; amql: Record<string, string[]>;      // ตารางหลัก (ชื่อ)
  sec: Record<string, string[]>; secQl: Record<string, string[]>;   // เว็บรอง → ชื่อ
  supIn: Record<string, string[]>;                                  // ซัพพอร์ตเข้าเว็บนี้ตอนนี้
  supAway: Set<string>;                                             // คนที่กำลังไปซัพพอร์ตเว็บอื่น
  supBack: Map<string, Set<string>>;                               // คนที่ไปช่วยเว็บอื่นมาแล้วในกะนี้ → เว็บที่ไปช่วย
  since: Map<string, number>;                                       // "เว็บ|ชื่อ" → แชทที่เพื่อนได้ไปตั้งแต่คนนี้ได้ครั้งล่าสุด
  groups: string[][];                                               // กลุ่มพี่เลี้ยง (ห้องดิส)
  onLeave: Set<string>; onBreak: Map<string, any>;
  userDept: Map<string, string>;
  members: Map<string, any>; bySys: Map<number, any>; bot: any | null;
  channels: Map<number, any>;
  counts: Map<string, Map<string, Cnt>>;                            // ยอดรับในกะ (โหลดครั้งเดียวต่อเว็บ แล้วนับต่อในหน่วยความจำ)
  pendAll: Promise<any[][]> | null;                                 // ยอด/รับติดกัน/รอตอบ ทุกเว็บของกะนี้ (อ่านครั้งเดียวต่อรอบ)
  loading: Map<string, Promise<Map<string, Cnt>>>;
  streak: Map<string, { username: string; n: number }>;
  times: { s: string; o: number; c: number }[];                     // เวลาเปิด/ปิดของแต่ละกะ (นาที)
  closeIn: number;                                                  // อีกกี่นาทีหมดกะ
};
async function loadCtx(cfg: Cfg, now = new Date()): Promise<Ctx> {
  const shiftIds: string[] = Array.isArray(cfg.shifts) ? cfg.shifts : ["กะเช้า", "กะดึก"];
  const timeKeys = shiftIds.flatMap((s) => [`open_time_${s.replace(/^กะ/, "")}`, `close_time_${s.replace(/^กะ/, "")}`]);
  const [{ data: base }, { data: users }, { data: mem }, { data: ch }, { data: brk }] = await Promise.all([
    db.from("settings").select("key, value").in("key", [...timeKeys, "team_list", "break_web_groups"]),
    db.from("users").select("id, username, department"),
    db.from("ss_members").select("*").eq("is_del", false),
    db.from("ss_channels").select("*"),
    // คนที่ออกจากที่นั่งอยู่ (BOTLINK) — ไม่มี break_end และเริ่มไม่เกิน 6 ชม.
    db.from("break_logs").select("staff_name, break_reason, break_start").is("break_end", null).gte("break_start", new Date(now.getTime() - 6 * 3600e3).toISOString()),
  ]);
  const S: Record<string, string> = {};
  (base || []).forEach((r: any) => { S[r.key] = r.value; });
  const { date: today, min } = bkkParts(now);

  let shift: string | null = null, workDate: string | null = null, minInShift = 0, shiftOpen = 0, closeIn = 0;
  const times: { s: string; o: number; c: number }[] = [];
  for (const s of shiftIds) {
    const suf = s.replace(/^กะ/, "");
    const o = toMin(S[`open_time_${suf}`]), c = toMin(S[`close_time_${suf}`]);
    if (o === null || c === null) continue;
    times.push({ s, o, c });
  }
  for (const { s, o, c } of times) {
    if (c > o) { if (min >= o && min < c) { shift = s; workDate = today; minInShift = min; shiftOpen = o; break; } }
    else {
      if (min >= o) { shift = s; workDate = today; minInShift = min; shiftOpen = o; break; }
      if (min < c) { shift = s; workDate = addDays(today, -1); minInShift = min + 1440; shiftOpen = o; break; }
    }
  }
  const cur = times.find((x) => x.s === shift);
  if (cur) closeIn = (cur.c > cur.o ? cur.c : cur.c + 1440) - minInShift;
  const webs: string[] = safeJson<any[]>(S.team_list, []).map((t) => t.name).filter(Boolean);
  const groupsAll = safeJson<any>(S.break_web_groups, {});
  const ctx: Ctx = {
    shift, workDate, minInShift, shiftAge: minInShift - shiftOpen, hoGiven: new Map(), webs,
    am: {}, amql: {}, sec: {}, secQl: {}, supIn: {}, supAway: new Set(), supBack: new Map(), since: new Map(),
    groups: (shift && groupsAll.AMQL && Array.isArray(groupsAll.AMQL[shift])) ? groupsAll.AMQL[shift] : [],
    onLeave: new Set(), onBreak: new Map(), userDept: new Map(),
    members: new Map(), bySys: new Map(), bot: null, channels: new Map(),
    counts: new Map(), loading: new Map(), streak: new Map(), pendAll: null, times, closeIn,
  };
  const uidName = new Map<string, string>();
  (users || []).forEach((u: any) => { uidName.set(String(u.id), up(u.username)); ctx.userDept.set(up(u.username), up(u.department)); });
  (mem || []).forEach((m: any) => {
    ctx.bySys.set(Number(m.sys_user_id), m);
    if (m.is_bot) ctx.bot = m; else if (m.username) ctx.members.set(m.username, m);
  });
  (ch || []).forEach((c: any) => ctx.channels.set(Number(c.channel_id), c));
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
        if (!s || !s.name || minInShift < s.start) return;
        const n = up(s.name);
        if (!ctx.supBack.has(n)) ctx.supBack.set(n, new Set());
        ctx.supBack.get(n)!.add(p.target);
        if (minInShift >= s.end) return;
        (ctx.supIn[p.target] = ctx.supIn[p.target] || []).includes(n) || ctx.supIn[p.target].push(n);
        ctx.supAway.add(n);
      });
    });
  };
  fill("AM", ctx.am, ctx.sec);
  fill("AMQL", ctx.amql, ctx.secQl);
  return ctx;
}

// เวลานี้ (ms) อยู่กะไหน
function shiftAt(ctx: Ctx, ms: number): { work_date: string; shift: string } | null {
  const { date, min } = bkkParts(new Date(ms));
  for (const x of ctx.times) {
    if (x.c > x.o) { if (min >= x.o && min < x.c) return { work_date: date, shift: x.s }; }
    else {
      if (min >= x.o) return { work_date: date, shift: x.s };
      if (min < x.c) return { work_date: addDays(date, -1), shift: x.s };
    }
  }
  return null;
}
// เว็บนี้มีไลน์ที่เปิดบอทไหม (ไม่มี = เว็บนอก SaleSmartly)
const botWeb = (ctx: Ctx, web: string) => [...ctx.channels.values()].some((c) => c.enabled && c.web === web);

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
// เว็บที่คนนี้ "ถือแชทต่อได้" ตอนนี้ (ว่าง = ต้องส่งต่อทั้งหมด)
function allowedWebs(ctx: Ctx, name: string): string[] {
  if (!ctx.shift || ctx.onLeave.has(name)) return [];
  const out = new Set<string>();
  for (const web of ctx.webs) {
    const { t1, t2, t3 } = tiers(ctx, web);
    if (t1.includes(name) || t2.includes(name) || t3.includes(name)) out.add(web);
    // ไปซัพพอร์ตเว็บอื่นอยู่ → แชทเว็บหลัก/รองของตัวเองเก็บไว้
    const own = [...(ctx.am[web] || []), ...(ctx.sec[web] || []), ...(ctx.amql[web] || []), ...(ctx.secQl[web] || [])];
    if (ctx.supAway.has(name) && own.includes(name)) out.add(web);
  }
  return [...out].sort();
}
function handoverReason(ctx: Ctx, name: string, allowed: string[]) {
  if (ctx.onLeave.has(name)) return "leave";
  return allowed.length ? "moved_web" : "shift_end";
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
const isTestUser = (cfg: Cfg, name: string) => cfg.mode !== "test" || (cfg.test_users || []).map(up).includes(name);

// ยอดรับของเว็บ (อ่านจากฐานข้อมูลครั้งเดียวต่อรอบ)
function webCounts(ctx: Ctx, web: string) {
  if (!ctx.loading.has(web)) ctx.loading.set(web, loadWebCounts(ctx, web));
  return ctx.loading.get(web)!;
}
async function loadWebCounts(ctx: Ctx, web: string) {
  // ประหยัดฐานข้อมูล: อ่านยอด / รับติดกัน / รอตอบ ของทุกเว็บในกะนี้ครั้งเดียวต่อรอบ แล้วแยกตามเว็บ
  if (!ctx.pendAll) ctx.pendAll = (async () => {
    const [{ data: cnt }, { data: st }, { data: pd }] = await Promise.all([
      db.from("ss_counts").select("web, username, received, last_at").eq("work_date", ctx.workDate).eq("shift", ctx.shift),
      db.from("ss_streak").select("web, username, n").eq("work_date", ctx.workDate).eq("shift", ctx.shift),
      db.from("ss_credit").select("web, username").eq("work_date", ctx.workDate).eq("shift", ctx.shift).eq("status", "pending"),
    ]);
    return [cnt || [], st || [], pd || []];
  })();
  const [cnt, st, pd] = await ctx.pendAll as any[][];
  const m = new Map<string, Cnt>(cnt.filter((r: any) => r.web === web).map((r: any) => [r.username, { received: r.received || 0, last_at: r.last_at || "", pend: 0 }]));
  pd.filter((r: any) => r.web === web).forEach((r: any) => { const c = m.get(r.username) || { received: 0, last_at: "", pend: 0 }; c.pend++; m.set(r.username, c); });
  ctx.counts.set(web, m);
  const sw = st.find((r: any) => r.web === web);
  if (sw) ctx.streak.set(web, { username: sw.username, n: sw.n });
  return m;
}
let pickSeq = 0;
function noteGiven(ctx: Ctx, web: string, name: string, delta: 1 | -1) {
  const m = ctx.counts.get(web)!;
  const c = m.get(name) || { received: 0, last_at: "", pend: 0 };
  c.received += delta;
  if (delta > 0) c.last_at = new Date().toISOString() + String(++pickSeq).padStart(6, "0");
  m.set(name, c);
  // นับ "เพื่อนได้ไปกี่แชทแล้ว" ให้คนที่กำลังถูกแจกช้าลง (กลับจากไปช่วยแล้วยอดนำเพื่อน)
  ctx.since.forEach((v, k) => {
    const [w, n] = k.split("|");
    if (w !== web) return;
    if (n === name) { if (delta > 0) ctx.since.set(k, 0); }
    else ctx.since.set(k, Math.max(0, v + delta));
  });
  if (delta > 0) {
    const s = ctx.streak.get(web);
    ctx.streak.set(web, s && s.username === name ? { username: name, n: s.n + 1 } : { username: name, n: 1 });
  }
}

// ยอดที่คนกลับจากไปช่วยได้จากเว็บที่ไปช่วย (กะนี้)
async function supportGot(ctx: Ctx, name: string, web: string) {
  let n = 0;
  for (const w of ctx.supBack.get(name) || []) {
    if (w === web) continue;
    const C = await webCounts(ctx, w);
    n += C.get(name)?.received || 0;
  }
  return n;
}
// เพื่อนในเว็บนี้ได้แชทไปกี่แชทแล้ว ตั้งแต่คนนี้ได้ครั้งล่าสุด (อ่านจากประวัติครั้งเดียวต่อรอบ แล้วนับต่อในหน่วยความจำ)
async function sinceOthers(ctx: Ctx, web: string, name: string, lastAt: string) {
  const key = `${web}|${name}`;
  if (ctx.since.has(key)) return ctx.since.get(key)!;
  let n = 999;
  const t = lastAt ? Date.parse(lastAt.slice(0, 24)) : NaN;
  if (!isNaN(t)) {
    const { count } = await db.from("ss_log").select("id", { count: "exact", head: true })
      .eq("work_date", ctx.workDate).eq("shift", ctx.shift).eq("web", web).eq("ok", true).eq("dry_run", false)
      .neq("to_name", name).neq("tier", "bot").gt("at", new Date(t).toISOString());
    n = count ?? 0;
  }
  ctx.since.set(key, n);
  return n;
}

// เลือกคน: รับน้อยสุดในกะ → ได้ล่าสุดนานสุด · เพดานรับติดกัน
// คนที่กลับจากไปช่วยเว็บอื่น: นับยอด = ยอดเว็บนี้ + ยอดเว็บที่ไปช่วย
//   น้อยกว่าเพื่อน → ได้ชดเชยจนทัน (ยังติดเพดานรับติดกัน) · มากกว่าเพื่อน → ได้ 1 ต่อเพื่อนคนละ 2 จนยอดเท่ากัน
async function pick(ctx: Ctx, cfg: Cfg, web: string, exclude: string[] = []) {
  const T = tiers(ctx, web);
  for (const [tier, names] of [["staff", T.t1], ["mentor", T.t2], ["mentor_group", T.t3]] as [string, string[]][]) {
    const pool_ = names.filter((n) => !exclude.includes(n) && available(ctx, cfg, n).ok);
    if (!pool_.length) continue;
    const C = await webCounts(ctx, web);
    const raw = (n: string) => (C.get(n)?.received || 0) + (C.get(n)?.pend || 0);
    const rest = pool_.filter((n) => !ctx.supBack.has(n)).map(raw);
    const level = rest.length ? Math.min(...rest) : null;
    const scored: { n: string; rc: number; la: string }[] = [];
    for (const n of pool_) {
      const la = C.get(n)?.last_at || "";
      if (!ctx.supBack.has(n)) { scored.push({ n, rc: raw(n), la }); continue; }
      // คนที่มาช่วยเว็บนี้ (เว็บนี้คือเว็บที่ไปช่วย) → รับเท่าเพื่อน ไม่ไล่ยอด (เหมือนเดิม)
      // [D] ไปช่วยเว็บที่ไม่ได้เปิดบอท (ยอดที่นั่นนับไม่ได้) → ถือว่ายอดเท่าเพื่อนน้อยสุด ไม่ไล่ยอด
      const outside = [...ctx.supBack.get(n)!].every((w) => w !== web && !botWeb(ctx, w));
      if (ctx.supBack.get(n)!.has(web) || outside) { scored.push({ n, rc: level === null ? raw(n) : Math.max(raw(n), level), la }); continue; }
      if (level === null) { scored.push({ n, rc: raw(n) + await supportGot(ctx, n, web), la }); continue; }
      const eff = raw(n) + await supportGot(ctx, n, web);
      if (eff <= level) { scored.push({ n, rc: eff, la }); continue; }
      // ยอดนำเพื่อน → รอให้เพื่อนได้ไปคนละ 2 ก่อน แล้วค่อยได้ 1
      const k = pool_.length - 1;
      if (await sinceOthers(ctx, web, n, la) >= (Number(cfg.support_ratio) || 2) * k) scored.push({ n, rc: level, la });
    }
    const list = scored.length ? scored : pool_.map((n) => ({ n, rc: raw(n), la: C.get(n)?.last_at || "" }));
    const sorted = list.sort((a, b) => a.rc - b.rc || (a.la < b.la ? -1 : a.la > b.la ? 1 : 0) || a.n.localeCompare(b.n));
    let chosen = sorted[0];
    const st = ctx.streak.get(web), burst = Number(cfg.burst_max) || 2;
    if (st && st.username === chosen.n && st.n >= burst && sorted.length > 1) chosen = sorted[1];
    noteGiven(ctx, web, chosen.n, 1);                       // จองไว้ก่อน (ถ้าโยนไม่สำเร็จจะคืน)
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
async function syncEvents(kind: string, want: Map<string, { username: string | null; web: string | null; detail: any }>) {
  const { data } = await db.from("ss_events").select("id, key").eq("kind", kind).is("ended_at", null);
  const open = new Map((data || []).map((r: any) => [r.key, r.id]));
  const now = new Date().toISOString();
  const add = [...want.entries()].filter(([k]) => !open.has(k)).map(([key, v]) => ({ kind, key, username: v.username, web: v.web, detail: v.detail }));
  const close = [...open.entries()].filter(([k]) => !want.has(k)).map(([, id]) => id);
  if (add.length) await db.from("ss_events").insert(add);
  if (close.length) await db.from("ss_events").update({ ended_at: now }).in("id", close);
  const keep = [...open.entries()].filter(([k]) => want.has(k)).map(([, id]) => id);
  if (keep.length) await db.from("ss_events").update({ last_seen: now }).in("id", keep);
}

// ---------------------------------------------------------------- โยนแชท
type Sess = { session_id: string; chat_user_id: string; channel_id: number; sys_user_id: number; title?: string };
type Run = { cfg: Cfg; ctx: Ctx; dry: boolean; logs: any[]; deadline: number };
// เรียก SaleSmartly โยนแชท · กันซ้ำด้วยล็อกต่อแชท · ไม่สำเร็จ = คืนยอดที่จองไว้
async function assign(R: Run, s: Sess, web: string, to: any, tier: string, reason: string, bump = true) {
  const { cfg, ctx, dry } = R;
  const from = ctx.bySys.get(Number(s.sys_user_id));
  const row: any = {
    session_id: s.session_id, chat_user_id: s.chat_user_id, channel_id: s.channel_id, web,
    work_date: ctx.workDate, shift: ctx.shift, from_sys: s.sys_user_id || 0, from_name: from ? from.nickname : "รอมอบหมาย",
    to_sys: to.sys_user_id, to_name: to.nickname, tier, reason, dry_run: dry, ok: true, cust_name: s.title ? String(s.title).slice(0, 120) : null,
    deducted: false, pending: false, plus: !to.is_bot && bump ? 1 : 0,       // ได้ +1 จากการโยนครั้งนี้ไหม (ใช้กัน +1 ซ้ำแชทเดิม)
  };
  if (!dry) {
    try {
      await ssPost(cfg, "/api/v2/assign-chat-user", {
        session_id: s.session_id, chat_user_id: s.chat_user_id, sys_user_id: s.sys_user_id || 0, assign_sys_user_id: to.sys_user_id,
      });
      if (!to.is_bot && bump) await db.rpc("ss_bump", { p_date: ctx.workDate, p_shift: ctx.shift, p_web: web, p_user: to.username });
    } catch (e) {
      row.ok = false; row.plus = 0; row.error = String((e as Error).message || e).slice(0, 300);
      if (!to.is_bot && bump) noteGiven(ctx, web, to.username, -1);
      try { await db.rpc("ss_unlock", { p_name: `s:${s.session_id}` }); } catch { /* */ }   // ปลดล็อกแชท → รอบหน้าลองใหม่ได้ทันที
    }
  }
  R.logs.push(row);
  return row;
}
// ปลดล็อกแชทที่ยังไม่ได้ย้าย (ไม่มีคนรับ / ยังรอ) → รอบหน้าลองใหม่ได้ทันที ไม่ต้องรอล็อก 60 วิหมด
async function unlockSession(R: Run, id: string) {
  if (R.dry) return;
  try { await db.rpc("ss_unlock", { p_name: `s:${id}` }); } catch { /* */ }
}
async function lockSession(R: Run, id: string) {
  if (R.dry) return true;
  const { data } = await db.rpc("ss_lock", { p_name: `s:${id}`, p_sec: 60 });
  return data === true;
}
// แชทที่ยังไม่มีคนรับ (รอมอบหมาย / อยู่ที่บอท) → หาคนรับ
async function dispatchNew(R: Run, s: Sess, reason: string, mode: "bump" | "pend" = "bump") {
  const { cfg, ctx, dry } = R;
  const ch = ctx.channels.get(Number(s.channel_id));
  if (!ch || !ch.enabled || !ch.web) return { skip: "channel_off" };
  if (!ctx.shift) return { skip: "no_shift" };
  if (!(await lockSession(R, s.session_id))) return { skip: "locked" };
  const p = await pick(ctx, cfg, ch.web);
  if (!p) {
    // ไม่มีใครรับได้ → เอาไปไว้ที่บอท (ถ้ายังไม่อยู่) + แจ้งเตือน · โหมดทดสอบไม่ย้ายแชทของคนอื่น
    if (cfg.mode !== "test" && ctx.bot && Number(s.sys_user_id) !== Number(ctx.bot.sys_user_id) && !dry) await assign(R, s, ch.web, ctx.bot, "bot", "no_one_available");
    await unlockSession(R, s.session_id);
    return { waiting: ch.web };
  }
  const r = await assign(R, s, ch.web, p.member, p.tier, reason, mode === "bump");
  if (mode === "pend") await givePend(R, s, ch.web, p, r, reason);
  return { to: p.name, tier: p.tier, ok: r.ok, error: r.error, pending: !!r.pending };
}
// pick จองยอดไว้ +1 → เปลี่ยนเป็น "รอตอบ" (+1 เมื่อคนรับพิมพ์ตอบครั้งแรก)
async function givePend(R: Run, s: Sess, web: string, p: any, r: any, reason: string) {
  const c = R.ctx.counts.get(web)!.get(p.name)!;
  c.received -= 1;
  if (!r.ok) return;
  c.pend += 1; r.pending = true; r.plus = 0;
  if (!R.dry) await addCredit(R, s, web, p.name, Number(p.member.sys_user_id), reason);
}
// แชทที่คนถืออยู่ → โยนให้คนอื่นในเว็บเดียวกัน
async function reassignHeld(R: Run, s: Sess, web: string, holder: string, reason: string, mode: "bump" | "pend" = "bump") {
  const { ctx, dry, cfg } = R;
  // โหมดกระจายตอนเปลี่ยนกะ "cap": ต่อรอบ ให้แต่ละคนรับแชทส่งต่อได้ไม่เกิน N (ที่เหลือรอบหน้า ตอนคนอื่นเข้าระบบ)
  const capOn = HANDOVER.includes(reason) && cfg.handover_spread === "cap";
  const cap = Number(cfg.handover_cap) || 2;
  const capped = capOn ? [...ctx.hoGiven.entries()].filter(([, n]) => n >= cap).map(([k]) => k) : [];
  if (!(await lockSession(R, s.session_id))) return { skip: "locked" };
  const p = await pick(ctx, cfg, web, [holder, ...capped]);
  if (!p && capped.length) { await unlockSession(R, s.session_id); return { skip: "cap" }; }
  if (!p) {
    await unlockSession(R, s.session_id);
    if (reason.startsWith("away_")) return { kept: "no_one_available" };  // คนถือไปพัก แต่ไม่มีใครว่าง → อยู่ที่เดิม (ลองใหม่รอบหน้า)
    if (ctx.bot && !dry) {                                                    // คนเดิมไม่อยู่แล้ว → ไปรอที่บอท
      const b = await assign(R, s, web, ctx.bot, "bot", reason);
      // แบบ C: จำไว้ว่าแชทนี้เป็นแชทรับต่อ → คนที่บอทส่งให้ทีหลังก็ได้ +1 เมื่อตอบ
      if (b.ok && mode === "pend") await db.from("ss_credit").insert({ session_id: String(s.session_id), chat_user_id: String(s.chat_user_id), web, work_date: ctx.workDate,
        shift: ctx.shift, username: "(บอท)", sys_user_id: Number(ctx.bot.sys_user_id), reason, status: "via_bot" });
      return { waiting: web, botOk: b.ok, row: b };                          // ย้ายออกจากคนเดิมแล้ว (ไปรอที่บอท)
    }
    return { waiting: web };
  }
  if (capOn) ctx.hoGiven.set(p.name, (ctx.hoGiven.get(p.name) || 0) + 1);
  // 1 คนได้ +1 จาก 1 แชทครั้งเดียว: แชทเด้งกลับมาหาคนที่เคยได้ +1 แล้ว (ยังไม่ถูกหักคืน) → ไม่ +1 ซ้ำ
  let bump = mode === "bump";
  if (bump && fairOn(cfg) && !dry) {
    const { L, C } = await sessLedger(String(s.session_id));
    if (netPlus(L, C, p.name) > 0 || C.some((c) => c.username === p.name && c.status === "pending")) { bump = false; noteGiven(ctx, web, p.name, -1); }
  }
  const r = await assign(R, s, web, p.member, p.tier, reason, bump);
  if (mode === "pend") await givePend(R, s, web, p, r, reason);
  return { to: p.name, tier: p.tier, ok: r.ok, error: r.error, row: r };
}

// ---------------------------------------------------------------- แบบ C: แชทที่รับต่อตอนเปลี่ยนกะ/ลา/ย้ายเว็บ → +1 เมื่อคนรับตอบครั้งแรก
const HANDOVER = ["shift_end", "leave", "moved_web"];
const creditOn = (cfg: Cfg) => fairOn(cfg) && cfg.handover_credit !== false;
async function addCredit(R: Run, s: Sess, web: string, username: string, sys: number, reason: string) {
  await db.from("ss_credit").insert({ session_id: String(s.session_id), chat_user_id: String(s.chat_user_id), web, work_date: R.ctx.workDate, shift: R.ctx.shift,
    username, sys_user_id: sys, reason, status: "pending" });
}
// คนรับส่งข้อความในแชทนี้ หลังได้รับ (เวลา since) แล้วหรือยัง
async function repliedSince(cfg: Cfg, sessionId: string, chatUserId: string, sys: number | null, since: number, until = Infinity): Promise<boolean> {   // sys = null → พนักงานคนไหนก็ได้
  for (let page = 1; page <= 6; page++) {
    const d = await ssGet(cfg, "/api/v2/get-message-list", { chat_user_id: chatUserId, page, page_size: 50 });
    const list = (d && d.list) || [];
    for (const m of list) {
      const sid = String(m.chat_session_id || "");
      // [FIX] ข้ามข้อความของเซสชันอื่น (ลูกค้าปิดแชทแล้วทักใหม่ = เซสชันใหม่อยู่บนสุด) · หยุดด้วยเวลาแทน
      if (sid && sid !== String(sessionId)) { let t0 = Number(m.send_time || 0); if (t0 && t0 < 1e12) t0 *= 1000; if (t0 && t0 < since - 5000) return false; continue; }
      let t = Number(m.send_time || 0); if (t && t < 1e12) t *= 1000;
      if (t && t < since - 5000) return false;                             // เก่ากว่าตอนได้รับ
      if (t && t > until + 5000) continue;                                  // หลังช่วงที่สนใจ
      if (Number(m.msg_type) === 8 || Number(m.is_withdraw || 0) === 1) continue;
      if (Number(m.sender_type) === 2 && (sys === null || String(m.sender) === String(sys))) return true;
    }
    if (list.length < 50) return false;
  }
  return false;
}
// [A] คนรับตอบแล้ว หรือเปิดอ่านข้อความลูกค้าแล้ว (read_time โดยคนรับ) หลังเวลา since → ไม่ดึงคืน
async function seenSince(cfg: Cfg, sessionId: string, chatUserId: string, readerSys: number, since: number): Promise<boolean> {
  const ms = (v: any) => { let t = Number(v || 0); if (t && t < 1e12) t *= 1000; return t; };
  for (let page = 1; page <= 6; page++) {
    const d = await ssGet(cfg, "/api/v2/get-message-list", { chat_user_id: chatUserId, page, page_size: 50 });
    const list = (d && d.list) || [];
    for (const m of list) {
      const sid = String(m.chat_session_id || ""), t = ms(m.send_time);
      if (sid && sid !== String(sessionId)) { if (t && t < since - 5000) return false; continue; }
      if (Number(m.msg_type) === 8 || Number(m.is_withdraw || 0) === 1) continue;
      if (Number(m.sender_type) === 2 && t >= since - 5000) return true;
      if (Number(m.sender_type) === 1 && String(m.reader || "") === String(readerSys) && ms(m.read_time) >= since - 5000) return true;
      if (t && t < since - 12 * 3600e3) return false;
    }
    if (list.length < 50) return false;
  }
  return false;
}
async function closeCredit(R: Run, row: any, credit: boolean, status = credit ? "credited" : "dropped") {
  const { ctx } = R;
  if (R.dry) return;
  const { data: upd } = await db.from("ss_credit").update({ status, done_at: new Date().toISOString() }).eq("id", row.id).eq("status", "pending").select("id");
  if (!upd || !upd.length) return;                                          // รอบอื่นปิดไปแล้ว
  if (credit) await db.rpc("ss_bump", { p_date: row.work_date, p_shift: row.shift, p_web: row.web, p_user: row.username });
  if (row.work_date === ctx.workDate && row.shift === ctx.shift && ctx.counts.has(row.web)) {
    const c = ctx.counts.get(row.web)!.get(row.username);
    if (c) { c.pend = Math.max(0, c.pend - 1); if (credit) c.received += 1; }
  }
}
// งาน: ตรวจแชทที่รอ +1 (ทุก ~2 นาทีต่อแชท) · ข้ามกะแล้ว → ตรวจครั้งสุดท้ายแล้วปิด
async function stepCredit(R: Run, out: any) {
  const { cfg, ctx } = R;
  const every = (Number(cfg.credit_check_sec) || 1200) * 1000;
  // รายการรอตอบ (pending) + รอตัดสินยอด (verdict) · คัดเฉพาะที่ถึงรอบในโค้ด (1 คำสั่งต่อรอบ)
  const { data: rows } = await db.from("ss_credit").select("*").in("status", ["pending", "verdict"])
    .order("checked_at", { ascending: true, nullsFirst: true }).limit(300);
  const openOf = new Map<number, Promise<Set<string> | null>>();           // แชทที่คนรับยังเปิดอยู่ (อ่านครั้งเดียวต่อคนต่อรอบ)
  const open = (sys: number) => {
    if (!openOf.has(sys)) openOf.set(sys, ssPaged(cfg, "/api/v2/get-session-list", { session_status: 0, sub_status: 0, sys_user_id: sys }, 10)
      .then((l) => new Set(l.map((x: any) => String(x.session_id)))).catch(() => null));
    return openOf.get(sys)!;
  };
  for (const row of (rows || []) as any[]) {
    if (Date.now() > R.deadline) break;
    if (row.status === "verdict") { await settleVerdict(R, row, out); continue; }
    const old = row.work_date !== ctx.workDate || row.shift !== ctx.shift;
    if (!old && row.checked_at && Date.now() - Date.parse(row.checked_at) < every) continue;
    let ok = false;
    try { ok = await repliedSince(cfg, row.session_id, row.chat_user_id, Number(row.sys_user_id), Date.parse(row.at)); }
    catch (e) { out.errors.push(String((e as Error).message)); continue; }
    if (ok) { await closeCredit(R, row, true); out.actions.push({ session: row.session_id, credit: row.username }); continue; }
    if (old) { await closeCredit(R, row, false); continue; }
    // เซสชันปิดแล้ว (หรือไม่อยู่กับคนนี้แล้ว) และไม่เคยตอบ → จบ ไม่ได้ยอด ไม่ต้องเช็คอีก
    const o = await open(Number(row.sys_user_id));
    // ตรวจครั้งแรกไม่ตัด: รายการแชทของ SaleSmartly อาจยังไม่อัปเดตทันทีหลังย้าย
    if (o && row.checked_at && !o.has(String(row.session_id))) { await closeCredit(R, row, false); continue; }
    if (!R.dry) await db.from("ss_credit").update({ checked_at: new Date().toISOString() }).eq("id", row.id);
  }
}
// ตัดสินยอดทีหลัง: ตอนย้ายแชทออก SaleSmartly อ่านข้อความไม่ได้ → ย้ายไปก่อน · พออ่านได้ ดูว่าคนเดิมเคยตอบก่อนถูกย้ายไหม
async function settleVerdict(R: Run, row: any, out: any) {
  if (R.dry) return;
  let replied = false;
  try { replied = await repliedSince(R.cfg, row.session_id, row.chat_user_id, Number(row.sys_user_id), Date.parse(row.at) - 12 * 3600e3, Date.parse(row.at)); }
  catch { return; }                                                       // ยังอ่านไม่ได้ → รอบหน้า
  const { data: upd } = await db.from("ss_credit").update({ status: replied ? "kept" : "deducted", done_at: new Date().toISOString() }).eq("id", row.id).eq("status", "verdict").select("id");
  if (!upd || !upd.length) return;
  if (replied) return;
  const src = await plusSource(String(row.session_id), row.username);      // ไม่เคยได้ +1 จากบอท → ไม่หัก
  if (!src) { await db.from("ss_credit").update({ status: "kept" }).eq("id", row.id); return; }
  await countDecAt(R.ctx, src, row.username);
  await db.from("ss_log").update({ deducted: true }).eq("session_id", row.session_id).eq("from_name", row.username).gte("at", new Date(Date.parse(row.at) - 120e3).toISOString());
  out.actions.push({ session: row.session_id, verdict: row.username, deducted: true });
}
// โหมดกระจาย "rebalance": ช่วงต้นกะ ถ้าคนหนึ่งถือแชทส่งต่อที่ยังไม่ได้ตอบมากกว่าเพื่อนที่ว่าง ≥ 2 → ย้ายส่วนเกินให้เพื่อน
async function stepSpread(R: Run, out: any) {
  const { cfg, ctx } = R;
  if (cfg.handover_spread !== "rebalance" || ctx.shiftAge > (Number(cfg.spread_window_min) || 30)) return;
  const { data: rows } = await db.from("ss_credit").select("*").eq("status", "pending").eq("work_date", ctx.workDate).eq("shift", ctx.shift).order("at", { ascending: false });
  if (!rows || !rows.length) return;
  let moves = 0;
  for (const web of [...new Set(rows.map((r: any) => r.web))] as string[]) {
    const T = tiers(ctx, web);
    const ppl = T.t1.filter((n) => available(ctx, cfg, n).ok);
    if (ppl.length < 2) continue;
    const mine = new Map<string, any[]>(ppl.map((n) => [n, []]));
    rows.filter((r: any) => r.web === web && mine.has(r.username)).forEach((r: any) => mine.get(r.username)!.push(r));
    for (let guard = 0; guard < 50 && moves < 30 && Date.now() < R.deadline; guard++) {
      const order = [...mine.entries()].sort((a, b) => b[1].length - a[1].length);
      const [hi, hiRows] = order[0], [lo] = order[order.length - 1];
      if (hiRows.length - mine.get(lo)!.length < 2) break;
      const row = hiRows.shift();                                          // แชทที่ได้มาล่าสุด (มักยังไม่ได้เปิด)
      let replied = false;
      try { replied = await repliedSince(cfg, row.session_id, row.chat_user_id, Number(row.sys_user_id), Date.parse(row.at)); }
      catch (e) { out.errors.push(String((e as Error).message)); continue; }
      if (replied) { await closeCredit(R, row, true); continue; }          // ตอบแล้ว = งานของเขา ไม่ย้าย
      if (!(await lockSession(R, row.session_id))) continue;
      const to = ctx.members.get(lo)!;
      const s: Sess = { session_id: row.session_id, chat_user_id: row.chat_user_id, channel_id: 0, sys_user_id: Number(row.sys_user_id) };
      const ch = [...ctx.channels.values()].find((c) => c.web === web && c.enabled); if (ch) s.channel_id = Number(ch.channel_id);
      const a = await assign(R, s, web, to, "staff", "spread", false);
      if (!a.ok) { if (/ 209 /.test(String(a.error))) await closeCredit(R, row, false); continue; }   // แชทไม่อยู่กับคนนี้แล้ว (ปิด/ถูกโอนมือ)
      a.pending = true; moves++;
      await closeCredit(R, row, false, "moved");
      if (!R.dry) await addCredit(R, s, web, lo, Number(to.sys_user_id), "spread");
      const C = await webCounts(ctx, web); const cl = C.get(lo) || { received: 0, last_at: "", pend: 0 }; cl.pend++; C.set(lo, cl);
      mine.get(lo)!.push({ ...row, username: lo });
      out.actions.push({ session: row.session_id, from: hi, to: lo, reason: "spread" });
    }
  }
}

// กฎนับยอดแบบยุติธรรม (fair_rule): "ทำงานแล้วได้ยอด ไม่ทำไม่ได้ยอด"
//   คนถือเคยส่งข้อความในแชท (เซสชัน) นี้อย่างน้อย 1 ข้อความ → เคยตอบ
//   ข้อความเรียงใหม่→เก่า และรวมทุกเซสชันของลูกค้า → อ่านจนเจอเซสชันเก่าหรือหมดหน้า
async function chatState(cfg: Cfg, s: Sess, holderSys: number): Promise<{ replied: boolean; waiting: boolean }> {
  let waiting: boolean | null = null;
  for (let page = 1; page <= 4; page++) {
    const d = await ssGet(cfg, "/api/v2/get-message-list", { chat_user_id: s.chat_user_id, page, page_size: 50 });
    const list = (d && d.list) || [];
    let older = false;
    for (const m of list) {
      const sid = String(m.chat_session_id || "");
      if (sid && sid !== String(s.session_id)) { older = true; continue; }
      if (Number(m.msg_type) === 8 || Number(m.is_withdraw || 0) === 1) continue;
      if (waiting === null) waiting = Number(m.sender_type) === 1;              // ข้อความจริงล่าสุดเป็นของลูกค้า = รอคำตอบ
      if (Number(m.sender_type) === 2 && String(m.sender) === String(holderSys)) return { replied: true, waiting: !!waiting };
    }
    if (older || list.length < 50) break;
  }
  return { replied: false, waiting: waiting !== false };
}
const fairOn = (cfg: Cfg) => cfg.fair_rule === true;
// ย้ายแชทออกจากคนถือ (พัก / เลิกกะ / ลา / ย้ายเว็บ) แล้วตัดสินว่าหักยอดคนเดิมไหม
//   กฎยุติธรรม: เคยตอบ → ไม่หัก · ไม่เคยตอบ → −1 (คนรับ +1 เสมอ)
//   กฎเดิม: หักเฉพาะ away_unanswered
async function moveAway(R: Run, s: Sess, web: string, holder: string, reason: string) {
  const fair = fairOn(R.cfg), credit = creditOn(R.cfg);
  let replied = true, pendRow: any = null;
  let unknown = false;
  if (fair) {
    // [FIX] อ่านข้อความไม่ได้ (SaleSmartly ขัดข้อง) → เดิมไม่ย้ายเลย ลูกค้าค้างกับคนที่ไม่อยู่ · ตอนนี้ย้ายก่อน ไม่หักยอด (ให้ประโยชน์คนเดิม)
    try { ({ replied } = await chatState(R.cfg, s, Number(s.sys_user_id))); }
    catch { replied = true; unknown = true; }
  }
  if (credit) {
    const { data } = await db.from("ss_credit").select("*").eq("session_id", String(s.session_id)).eq("username", holder).eq("status", "pending").limit(1);
    pendRow = data && data[0];
  }
  // แชทที่คนถือได้มาแบบ "รอ +1 เมื่อตอบ" (ยังไม่เคยได้ยอดจากแชทนี้) → ไม่หัก · คนรับต่อก็ "รอ +1 เมื่อตอบ" เหมือนกัน (ไม่ดึงคืน)
  const mode = credit && (pendRow || HANDOVER.includes(reason)) ? "pend" : "bump";
  const r: any = await reassignHeld(R, s, web, holder, reason, mode);
  if ((r.ok || r.botOk) && !R.dry) {                                        // ย้ายออกสำเร็จ (ให้คน หรือไปรอที่บอท)
    let ded = fair ? !replied : reason === "away_unanswered";
    if (pendRow) {
      ded = false;
      r.chain = true;
      // ตอบไปแล้วแต่รอบตรวจยังไม่ทัน → ได้ +1 ตอนนี้ · อ่านข้อความไม่ได้ → ปล่อยให้รอบตรวจ (stepCredit) ตัดสินทีหลัง
      if (!unknown) {
        let sinceOk: boolean | null = false;
        if (replied) sinceOk = await repliedSince(R.cfg, String(s.session_id), String(s.chat_user_id), Number(s.sys_user_id), Date.parse(pendRow.at)).catch(() => null);
        if (sinceOk !== null) await closeCredit(R, pendRow, sinceOk);
      }
    }
    if (unknown) {
      r.unknown = true;
      // อ่านข้อความไม่ได้ → จดไว้ ตัดสินยอดคนเดิมทีหลัง (ไม่หักตอนนี้) · แชทรอ +1 (pendRow) ปล่อยให้รอบตรวจตัดสินเอง
      if (fair && !pendRow) await db.from("ss_credit").insert({ session_id: String(s.session_id), chat_user_id: String(s.chat_user_id), web, work_date: R.ctx.workDate,
        shift: R.ctx.shift, username: holder, sys_user_id: Number(s.sys_user_id), reason, status: "verdict" });
    }
    if (ded) {                                                            // หักเฉพาะแชทที่บอทเคยให้ +1 · หักจากกะที่ได้ +1
      const src = await plusSource(String(s.session_id), holder);
      if (src) await countDecAt(R.ctx, src, holder); else ded = false;
    }
    r.deducted = ded;
    if (r.row) { r.row.deducted = ded; if (r.pending) r.row.pending = true; }
  }
  delete r.row;
  return r;
}

// ---------------------------------------------------------------- รอบตรวจ
// งาน 1: แชทรอมอบหมาย + แชทที่ค้างที่บอท
async function stepPending(R: Run, out: any) {
  const { cfg, ctx } = R;
  const max = Number(cfg.max_per_tick) || 200;
  const chIds = new Set([...ctx.channels.values()].filter((c) => c.enabled && c.web).map((c) => Number(c.channel_id)));
  const queue: any[] = [];
  const add = (list: any[], onBot: boolean) => list.forEach((s) => {
    if (chIds.has(Number(s.channel_id)) && s.session_id && !queue.some((q) => q.s.session_id === s.session_id)) queue.push({ s, onBot });
  });
  add(await ssPaged(cfg, "/api/v2/get-session-list", { session_status: 0, sub_status: 1 }, 10), false);
  if (ctx.bot) add(await ssPaged(cfg, "/api/v2/get-session-list", { session_status: 0, sys_user_id: ctx.bot.sys_user_id }, 10), true);
  const waiting = new Map<string, any>();
  // เลือกคนทีละแชทตามลำดับ (ยุติธรรม) แล้วยิง SaleSmartly พร้อมกันทีละไม่กี่คำขอ
  const jobs = queue.slice(0, max);
  const viaBot = new Map<string, number>();                            // แชทรับต่อที่ไปรอที่บอท → ให้คนรับ +1 เมื่อตอบ
  const botIds = jobs.filter((j) => j.onBot).map((j) => String(j.s.session_id));
  if (creditOn(cfg) && botIds.length) {
    const { data } = await db.from("ss_credit").select("id, session_id").eq("status", "via_bot").in("session_id", botIds);
    (data || []).forEach((x: any) => viaBot.set(String(x.session_id), x.id));
  }
  await pool(jobs, Number(cfg.parallel) || 4, async ({ s: s0, onBot }) => {
    if (Date.now() > R.deadline) return;
    const prev = ctx.bySys.get(Number(s0.sys_user_id));
    // แชทรอมอบหมาย: SaleSmartly ยังส่ง sys_user_id ของคนที่เคยถือไว้ล่าสุดมาด้วย → ผู้ถือปัจจุบัน = 0
    const s = { ...s0, sys_user_id: onBot ? Number(s0.sys_user_id) : 0 };
    const vb = onBot ? viaBot.get(String(s.session_id)) : undefined;
    const r: any = await dispatchNew(R, s, onBot ? "retry_from_bot" : "unassigned", vb ? "pend" : "bump");
    if (r.skip) return;
    if (vb && r.ok && !R.dry) await db.from("ss_credit").update({ status: "done", done_at: new Date().toISOString() }).eq("id", vb);
    if (r.waiting) waiting.set(s.session_id, { username: null, web: r.waiting, detail: { chat_user_id: s.chat_user_id, channel_id: s.channel_id } });
    out.actions.push({ session: s.session_id, from: onBot ? "บอท" : (prev ? `รอมอบหมาย (เคยอยู่กับ ${prev.nickname})` : "รอมอบหมาย"), ...r });
  });
  if (!R.dry && queue.length <= max) await syncEvents("waiting", waiting);
  out.pending = queue.length;
}

// งาน 2: ส่งต่อแชทของคนที่ "เว็บที่ถือได้ลดลง" (เลิกกะ / ลา / ถูกเอาออก / ย้ายเว็บ) — ตรวจเฉพาะคนที่เปลี่ยน + วนตรวจซ้ำทีละไม่กี่คน
async function stepHandover(R: Run, out: any) {
  const { cfg, ctx } = R;
  if (cfg.handover === false) return;
  const depts: string[] = (cfg.dispatch_depts || ["AM", "AMQL"]).map(up);
  const shiftKey = `${ctx.workDate || "-"}|${ctx.shift || "-"}`;
  const people = [...ctx.members.values()].filter((m) => depts.includes(ctx.userDept.get(m.username) || "") && isTestUser(cfg, m.username));
  const { data: rows } = await db.from("ss_holds").select("*").in("username", people.map((m) => m.username));
  const H = new Map((rows || []).map((r: any) => [r.username, r]));
  const upd: any[] = [];
  const todo: { m: any; allowed: string[]; lostAt?: string | null }[] = [];
  for (const m of people) {
    const allowed = allowedWebs(ctx, m.username);
    const h: any = H.get(m.username);
    const lost = !h || (h.allowed || []).some((w: string) => !allowed.includes(w)) || (h.shift_key !== shiftKey && !allowed.length && (h.held ?? 1) > 0);
    const pending = !!(h && h.pending) || lost;
    // เผื่อเวลาก่อนย้าย: จำเวลาที่เริ่มต้องย้าย (เลิกกะ / ลา / ย้ายเว็บ)
    const lostAt = lost ? ((h && h.pending && h.lost_at) || new Date().toISOString()) : (h ? h.lost_at || null : null);
    if (!h || lost || String(h.allowed) !== String(allowed) || h.shift_key !== shiftKey) {
      upd.push({ username: m.username, allowed, shift_key: shiftKey, pending, checked_at: h ? h.checked_at : null, held: h ? h.held : null, lost_at: lostAt, updated_at: new Date().toISOString() });
    }
    if (pending) todo.push({ m, allowed, lostAt });
  }
  if (upd.length && !R.dry) await db.from("ss_holds").upsert(upd);
  // วนตรวจซ้ำคนที่ตรวจไว้นานสุด (กันแชทที่ถูกโอนมือเข้ามาหลุด)
  const rr = Number(cfg.sweep_rr ?? 2);
  const rest = people.filter((m) => !todo.some((t) => t.m.username === m.username));
  const oldest = rest.sort((a, b) => String(H.get(a.username)?.checked_at || "").localeCompare(String(H.get(b.username)?.checked_at || ""))).slice(0, rr);
  // คนนอกกะที่ยังออนไลน์: SaleSmartly อาจส่งลูกค้าเก่าที่ทักกลับมาให้เขาเอง → ตรวจทุก 2 นาที (ไม่ต้องรอรอบวน ~45 นาที)
  const offDuty = rest.filter((m) => !oldest.includes(m) && Number(m.online_status) === 1 && !allowedWebs(ctx, m.username).length
    && Date.now() - Date.parse(H.get(m.username)?.checked_at || "1970-01-01") > 120e3);
  [...oldest, ...offDuty].forEach((m) => todo.push({ m, allowed: allowedWebs(ctx, m.username) }));

  const grace = Math.max(0, Number(cfg.handover_grace_min ?? 5)) * 60e3;
  for (const { m, allowed, lostAt } of todo) {
    if (Date.now() > R.deadline) break;
    // ยังอยู่ในเวลาเผื่อ → ให้คนเดิมไล่ปิดงานก่อน (ไม่เรียก SaleSmartly) · ยกเว้นเลิกกะแล้วออฟไลน์ (ตั้งค่าได้) → ย้ายเลย
    if (grace && lostAt && Date.now() - Date.parse(lostAt) < grace) {
      const r0 = handoverReason(ctx, m.username, allowed);
      const offNow = r0 === "shift_end" && cfg.handover_offline_now !== false && Number(m.online_status) !== 1;
      if (!offNow) continue;
    }
    let list: any[] = [];
    try { list = await ssPaged(cfg, "/api/v2/get-session-list", { session_status: 0, sub_status: 0, sys_user_id: m.sys_user_id }, 30); }
    catch (e) { out.errors.push(String((e as Error).message)); continue; }
    const move = list.filter((s) => { const c = ctx.channels.get(Number(s.channel_id)); return c && c.enabled && c.web && !allowed.includes(c.web); });
    const reason = handoverReason(ctx, m.username, allowed);
    // โหมดกระจาย "wait": ต้นกะ รอให้คนในตารางของเว็บเข้าระบบครบก่อน (ไม่เกิน N นาที)
    // โหมด "smart": รอเฉพาะแชทที่ลูกค้าไม่ได้รอคำตอบ (ไม่เร่งด่วน) · แชทที่ลูกค้ารออยู่ย้ายทันที
    const smart = cfg.handover_spread === "smart";
    const waitWeb = (web: string) => {
      if (reason !== "shift_end" || !(cfg.handover_spread === "wait" || smart) || ctx.shiftAge >= (smart ? Number(cfg.smart_wait_min) || 15 : Number(cfg.handover_wait_min) || 5)) return false;
      const T = tiers(ctx, web); const want = T.t1.filter((n) => !ctx.onLeave.has(n) && ctx.members.has(n));
      return want.filter((n) => available(ctx, cfg, n).ok).length < want.length;
    };
    let movedN = 0, retry = 0;
    await pool(move, Number(cfg.parallel) || 4, async (s) => {
      if (Date.now() > R.deadline) { retry++; return; }
      const web = ctx.channels.get(Number(s.channel_id)).web;
      if (waitWeb(web)) {
        let urgent = !smart;
        if (smart) { try { urgent = (await chatState(cfg, s, Number(s.sys_user_id))).waiting; } catch { urgent = true; } }
        if (!urgent) { retry++; return; }
        if (!smart) { retry++; return; }
      }
      const r: any = await moveAway(R, { ...s, sys_user_id: Number(s.sys_user_id) }, web, m.username, reason);
      if (r.ok) movedN++;
      else if (r.skip || r.ok === false) retry++;                 // ล็อกอยู่ / API ล้มเหลว / หมดเวลา → รอบหน้าลองใหม่
      if (!r.skip) out.actions.push({ session: s.session_id, from: m.username, reason, ...r });
    });
    // ไม่มีคนรับ (waiting) = ยังถือไว้ก่อน ไม่วนตรวจทุกนาที · รอสถานะคนเปลี่ยน หรือรอบวนตรวจ
    if (!R.dry) await db.from("ss_holds").update({ pending: retry > 0, checked_at: new Date().toISOString(), held: list.length - movedN, ...(retry > 0 ? {} : { lost_at: null }), updated_at: new Date().toISOString() }).eq("username", m.username);
  }
}

// ข้อความล่าสุดของแชท (ไม่นับข้อความระบบ) · รายการเรียงใหม่→เก่า · sender_type 1 = ลูกค้า, 2 = พนักงาน
async function recentMsgs(cfg: Cfg, chatUserId: string) {
  const d = await ssGet(cfg, "/api/v2/get-message-list", { chat_user_id: chatUserId, page: 1, page_size: 20 });
  return ((d && d.list) || []).filter((m: any) => Number(m.msg_type) !== 8 && Number(m.is_withdraw || 0) !== 1)
    .map((m: any) => ({ st: Number(m.sender_type), sender: String(m.sender || ""), t: Number(m.send_time || 0), sid: String(m.chat_session_id || "") }));
}
// เวลารอก่อนโยน (นาที) ตามชื่อกิจกรรม — เทียบแบบตัดอีโมจิ/ช่องว่าง
function breakWaitMin(cfg: Cfg, reason: string) {
  const core = (t: string) => String(t || "").replace(/[^\p{L}\p{N}\p{M}]+/gu, "").toLowerCase();
  const map: Record<string, number> = Object.assign({ "ปวดหนัก": 0, "กินข้าว": 0, "ปวดน้อย": 3 }, cfg.break_unanswered || {});
  const r = core(reason);
  let best: [string, number] | null = null;
  for (const [k, v] of Object.entries(map)) { const kc = core(k); if (kc && r.includes(kc) && (!best || kc.length > best[0].length)) best = [kc, Number(v) || 0]; }
  return best ? best[1] : 0;
}
async function countDec(ctx: Ctx, web: string, name: string) {
  const C = await webCounts(ctx, web);
  const c = C.get(name);
  if (c) c.received = Math.max(0, c.received - 1);
  await db.rpc("ss_count_dec", { p_date: ctx.workDate, p_shift: ctx.shift, p_web: web, p_user: name });
}
// ยอดสุทธิที่คนนี้ได้จากแชทนี้ (+1 จากบอท/ตอบ − ที่ถูกหักคืน) · L = ss_log ของแชท · C = ss_credit ของแชท
function netPlus(L: any[], C: any[], u: string) {
  let n = 0;
  for (const l of L) {
    if (!l.ok || l.dry_run) continue;
    if (up(l.to_name) === u) n += l.plus ?? (l.tier !== "bot" && !l.pending && l.reason !== "spread" && l.reason !== "pullback" ? 1 : 0);
    if (up(l.from_name) === u && l.deducted) n -= 1;
  }
  for (const c of C) if (c.username === u) { if (c.status === "credited") n += 1; if (c.status === "deducted" && c.reason === "reconcile") n -= 1; }
  return n;
}
async function sessLedger(sessionId: string) {
  const [a, b] = await Promise.all([
    db.from("ss_log").select("session_id, to_name, from_name, tier, pending, reason, ok, dry_run, at, work_date, shift, web, plus, deducted").eq("session_id", String(sessionId)).eq("ok", true),
    db.from("ss_credit").select("session_id, username, status, reason, work_date, shift, web").eq("session_id", String(sessionId)),
  ]);
  return { L: a.data || [], C: b.data || [] };
}
// หาว่าคนนี้เคยได้ +1 จากบอทสำหรับแชทนี้ไหม และได้ในกะไหน
//   ไม่เคย (คนโยนให้เอง / SaleSmartly โยนเอง / รับต่อแต่ยังไม่เคยได้ +1) → null = ไม่หัก
//   เคย → หักจากกะ/เว็บที่ได้ +1 นั้น (เลิกกะแล้วต้องหักยอดกะเดิม ไม่ใช่กะใหม่)
async function plusSource(sessionId: string, holder: string): Promise<{ work_date: string; shift: string; web: string } | null> {
  const { data } = await db.from("ss_log").select("work_date, shift, web, to_name, pending, tier, reason, at")
    .eq("session_id", String(sessionId)).eq("ok", true).eq("dry_run", false).order("at", { ascending: false }).limit(50);
  const row: any = (data || []).find((r: any) => up(r.to_name) === holder);
  if (!row || row.tier === "bot") return null;
  if (row.pending || row.reason === "spread") {
    const { data: cr } = await db.from("ss_credit").select("status").eq("session_id", String(sessionId)).eq("username", holder).eq("status", "credited").limit(1);
    if (!cr || !cr.length) return null;
  }
  return { work_date: row.work_date, shift: row.shift, web: row.web };
}
async function countDecAt(ctx: Ctx, src: { work_date: string; shift: string; web: string }, name: string) {
  if (src.work_date === ctx.workDate && src.shift === ctx.shift && ctx.counts.has(src.web)) {
    const c = ctx.counts.get(src.web)!.get(name);
    if (c) c.received = Math.max(0, c.received - 1);
  }
  await db.rpc("ss_count_dec", { p_date: src.work_date, p_shift: src.shift, p_web: src.web, p_user: name });
}

// งาน 3: คนที่ไปพัก (BOTLINK)
//   3ก ลูกค้าพิมพ์ใหม่หลังเริ่มพัก → โยนให้คนอื่นในเว็บเดียวกัน (ยอดไม่ย้าย)
//   3ข แชทที่ข้อความล่าสุดเป็นของลูกค้า (ยังไม่ได้ตอบ) → โยนให้คนอื่นหลังรอตามกิจกรรม · ย้ายยอดจากคนพักไปคนรับ
//      ตรวจแชทละครั้งต่อการพัก 1 ครั้ง (จำไว้ใน ss_break_snap) · โยนแล้วจดใน ss_moved ไว้แจ้ง BOTLINK + ดึงคืนตอนกลับ
async function stepBreaks(R: Run, out: any) {
  const { cfg, ctx } = R;
  if (cfg.away_poll === false) return;
  const depts: string[] = (cfg.dispatch_depts || ["AM", "AMQL"]).map(up);
  const away = [...ctx.onBreak.keys()].map((n) => ctx.members.get(n)).filter((m) => m && depts.includes(ctx.userDept.get(m.username) || "") && isTestUser(cfg, m.username));
  for (const m of away as any[]) {
    if (Date.now() > R.deadline) break;
    const br = ctx.onBreak.get(m.username);
    const brStart = Date.parse(String(br.break_start));
    if (!brStart) continue;
    let sess: any[] = [], contacts: any[] = [];
    try {
      sess = await ssPaged(cfg, "/api/v2/get-session-list", { session_status: 0, sub_status: 0, sys_user_id: m.sys_user_id }, 10);
      const active = sess.filter((s) => { const c = ctx.channels.get(Number(s.channel_id)); return c && c.enabled && c.web; });
      if (!active.length) continue;                                            // ไม่มีแชทในไลน์ที่บอทดูแล → ไม่ต้องดึงต่อ
      contacts = await ssPaged(cfg, "/api/v2/get-contact-list", { sys_user_id: m.sys_user_id }, 30);
      const bySid = new Map(active.map((s) => [String(s.session_id), s]));
      const movedNow = new Set<string>();
      // 3ก
      const hits = contacts.filter((c) => {
        if (!bySid.has(String(c.session_id))) return false;
        let t = Number(c.msg_last_send_time || 0);
        if (t > 1e12) t = Math.floor(t / 1000);
        return t * 1000 > brStart + 5000;                                      // ลูกค้าส่งหลังเริ่มพัก
      });
      for (const c of hits) {
        if (Date.now() > R.deadline) break;
        const s = bySid.get(String(c.session_id));
        const web = ctx.channels.get(Number(s.channel_id)).web;
        const r: any = await moveAway(R, { ...s, sys_user_id: Number(s.sys_user_id) }, web, m.username, "away_new_msg");
        if (!r.skip && !r.kept) out.actions.push({ session: s.session_id, from: m.username, reason: "away_new_msg", ...r });
        if (r.ok) movedNow.add(String(s.session_id));
        if (r.ok && !R.dry && fairOn(cfg) && !r.chain) await db.from("ss_moved").insert({ session_id: s.session_id, chat_user_id: String(s.chat_user_id), channel_id: Number(s.channel_id), web,
          work_date: ctx.workDate, shift: ctx.shift, from_user: m.username, to_user: r.to, break_start: new Date(brStart).toISOString(), reason: "away_new_msg", deducted: !!r.deducted, noticed: true,
          cust_name: s.title ? String(s.title).slice(0, 120) : null });
      }
      // 3ข
      if (cfg.break_unanswered_on === false) continue;
      if (Date.now() < brStart + breakWaitMin(cfg, br.break_reason) * 60e3) continue;
      const brIso = new Date(brStart).toISOString();
      const { data: done } = await db.from("ss_break_snap").select("session_id").eq("username", m.username).eq("break_start", brIso);
      const doneSet = new Set((done || []).map((d: any) => String(d.session_id)));
      const todo = active.filter((s) => !doneSet.has(String(s.session_id)) && !movedNow.has(String(s.session_id)));
      const checked: string[] = [];
      let finished = true;
      await pool(todo, Number(cfg.parallel) || 4, async (s) => {
        if (Date.now() > R.deadline) { finished = false; return; }
        let msgs: any[] = [];
        try { msgs = await recentMsgs(cfg, String(s.chat_user_id)); } catch (e) { finished = false; out.errors.push(String((e as Error).message)); return; }
        const last = msgs[0];
        if (!last || last.st !== 1) { checked.push(String(s.session_id)); return; }   // ตอบแล้ว / ยังไม่มีข้อความ → ไม่ยุ่ง
        const web = ctx.channels.get(Number(s.channel_id)).web;
        const r: any = await moveAway(R, { ...s, sys_user_id: Number(s.sys_user_id) }, web, m.username, "away_unanswered");
        if (r.skip || r.kept || !r.ok) { finished = false; return; }            // ล็อกอยู่ / ไม่มีใครว่าง / โยนไม่สำเร็จ → รอบหน้าลองใหม่ (ไม่จดว่าตรวจแล้ว)
        checked.push(String(s.session_id));
        out.actions.push({ session: s.session_id, from: m.username, reason: "away_unanswered", ...r });
        if (r.ok && !R.dry && !r.chain) {
          await db.from("ss_moved").insert({ deducted: !!r.deducted, session_id: s.session_id, chat_user_id: String(s.chat_user_id), channel_id: Number(s.channel_id), web,
            work_date: ctx.workDate, shift: ctx.shift, from_user: m.username, to_user: r.to, break_start: brIso, reason: "away_unanswered", cust_name: s.title ? String(s.title).slice(0, 120) : null });
        }
      });
      if (!R.dry && checked.length) await db.from("ss_break_snap").upsert(checked.map((sid) => ({ session_id: sid, username: m.username, break_start: brIso, cmc: 1, at: new Date().toISOString() })));
      // แจ้ง BOTLINK ครั้งเดียวต่อการพัก (ตรวจครบทุกแชทแล้ว)
      if (finished && !R.dry && cfg.break_notice_on !== false) {
        const { data: mv } = await db.from("ss_moved").select("id, to_user").eq("from_user", m.username).eq("break_start", brIso).eq("reason", "away_unanswered").eq("noticed", false);
        if (mv && mv.length) {
          const by: Record<string, number> = {};
          mv.forEach((x: any) => { by[x.to_user] = (by[x.to_user] || 0) + 1; });
          const list = Object.entries(by).sort((a, b) => b[1] - a[1]).map(([n, c]) => `${n} ${c}`).join(", ");
          await db.from("ss_break_notice").insert({ staff_name: m.username, break_start: brIso, text: `⚠️ มีลูกค้ารอคำตอบ **${mv.length} แชท** ถูกโยนให้ ${list}` });
          await db.from("ss_moved").update({ noticed: true }).in("id", mv.map((x: any) => x.id));
        }
      }
    } catch (e) { out.errors.push(String((e as Error).message)); }
  }
}

// งาน 5: กลับจากพัก → ดึงแชทคืน
//   กฎเดิม: เฉพาะแชทที่ลูกค้ารอคำตอบตอนกดพัก (away_unanswered) ที่คนรับยังไม่ตอบ · ดึงจนยอดห่างกันไม่ถึง 2 · คนกลับ +1 คนรับ −1
//   กฎยุติธรรม: ทุกแชทที่ถูกย้ายตอนพัก (away_unanswered + away_new_msg) ที่คนรับยังไม่ตอบ
//     คนรับ −1 เสมอ · คนกลับ +1 เฉพาะแชทที่เคยถูกหักตอนย้าย
//     ดึงทีละแชท เฉพาะเมื่อดึงแล้วยอดคนกลับไม่เกินคนรับ (ใกล้กันที่สุด · แชทไม่พอก็ดึงเท่าที่มี)
async function stepPullback(R: Run, out: any) {
  const { cfg, ctx } = R;
  if (cfg.pullback_on === false || !ctx.workDate) return;
  const fair = fairOn(cfg);
  const { data: rows } = await db.from("ss_moved").select("*").eq("work_date", ctx.workDate).eq("shift", ctx.shift)
    .in("reason", fair ? ["away_unanswered", "away_new_msg"] : ["away_unanswered"]).eq("status", "moved").order("at", { ascending: true }).limit(300);
  if (!rows || !rows.length) return;
  const heldBy = new Map<string, Set<string>>();                               // ผู้รับ → แชทที่ถืออยู่ตอนนี้
  const done = async (id: number, status: string) => { if (!R.dry) await db.from("ss_moved").update({ status }).eq("id", id); };
  for (const row of rows as any[]) {
    if (Date.now() > R.deadline) break;
    const X = row.from_user, Y = row.to_user, web = row.web;
    const mx = ctx.members.get(X), my = ctx.members.get(Y);
    if (!mx || !my) { await done(row.id, "gone"); continue; }
    const T = tiers(ctx, web);
    if (!available(ctx, cfg, X).ok || !T.t1.concat(T.t2, T.t3).includes(X)) continue;   // ยังพัก/ไม่อยู่เว็บนี้ → รอ
    const ded = row.deducted !== false;
    const C = await webCounts(ctx, web);
    const cx = C.get(X)?.received || 0, cy = C.get(Y)?.received || 0;
    const fits = fair ? (cx + (ded ? 1 : 0) <= cy - 1) : (cy - cx >= 2);
    if (!fits) { await done(row.id, "kept"); continue; }                        // ดึงแล้วคนกลับจะเกิน / ยอดใกล้กันแล้ว
    if (!heldBy.has(Y)) {
      try { heldBy.set(Y, new Set((await ssPaged(cfg, "/api/v2/get-session-list", { session_status: 0, sub_status: 0, sys_user_id: my.sys_user_id }, 10)).map((s: any) => String(s.session_id)))); }
      catch (e) { out.errors.push(String((e as Error).message)); continue; }
    }
    if (!heldBy.get(Y)!.has(String(row.session_id))) { await done(row.id, "gone"); continue; }     // ไม่ได้อยู่กับคนรับแล้ว
    // [FIX] เดิมดูแค่ 20 ข้อความล่าสุด → ลูกค้าพิมพ์รัวเกิน 20 ข้อความ จะมองไม่เห็นว่าคนรับตอบแล้ว · ตอนนี้ไล่ย้อนจนถึงเวลาที่ย้าย
    let answered = false;
    try { answered = await seenSince(cfg, String(row.session_id), String(row.chat_user_id), Number(my.sys_user_id), Date.parse(row.at) + 5000); }
    catch (e) { out.errors.push(String((e as Error).message)); continue; }
    if (answered) { await done(row.id, "kept"); continue; }                     // คนรับตอบ/เปิดอ่านไปแล้ว → ไม่ดึง
    if (!(await lockSession(R, String(row.session_id)))) continue;
    const s: Sess = { session_id: row.session_id, chat_user_id: row.chat_user_id, channel_id: row.channel_id, sys_user_id: Number(my.sys_user_id), title: row.cust_name || undefined };
    const bumpX = fair ? ded : true;
    if (bumpX) noteGiven(ctx, web, X, 1);
    const a = await assign(R, s, web, mx, "staff", "pullback", bumpX);
    a.deducted = true;                                                          // คนรับ (Y) ถูกหัก
    out.actions.push({ session: row.session_id, from: Y, to: X, reason: "pullback", ok: a.ok, error: a.error });
    if (a.ok && !R.dry) { await countDec(ctx, web, Y); await done(row.id, "returned"); heldBy.get(Y)!.delete(String(row.session_id)); }
  }
}

// ---------------------------------------------------------------- [C] รายงานแชทหลุด + [B] ยอดแชทที่คนโยนกันเอง
// ทยอยอ่าน "แชทที่เพิ่งปิด" ทุกนาที (กรองเวลาปิดที่ SaleSmartly ไม่ต้องไล่ทั้งรายการ) · อ่านข้อความแชทละ 1 ครั้ง ใช้ทั้ง C และ B
//   C: ข้อความสุดท้ายเป็นของลูกค้า → จด "แชทหลุด" (ss_lost) · ตัดสินอีกครั้งตอนทำรายงานก่อนหมดกะ X นาที
//   B: พนักงานที่ตอบในแชทนี้แต่ยังไม่เคยได้ +1 จากแชทนี้ (ได้มาจากคนโยน / กดรับเอง / SaleSmartly ส่งคนเดิม) → +1 ครั้งเดียว
//      คนที่บอทให้ +1 แต่ไม่เคยตอบ แล้วแชทไปจบกับคนอื่นโดยบอทไม่ได้ย้าย (คนโยนต่อเอง) → −1 จากกะที่ได้ +1
const lostOn = (cfg: Cfg) => cfg.lost_report !== false;
const reconOn = (cfg: Cfg) => creditOn(cfg) && cfg.reconcile !== false;
const msOf = (v: any) => { let t = Number(v || 0); if (t && t < 1e12) t *= 1000; return t; };
const realMsg = (m: any) => Number(m.msg_type) !== 8 && Number(m.is_withdraw || 0) !== 1;
// ข้อความของแชทเดียว (ใหม่→เก่า รวมข้อความระบบ) · ข้ามแชทใหม่กว่าของลูกค้าคนเดียวกัน
async function sessMsgs(cfg: Cfg, chatUserId: string, sessionId: string) {
  const out: any[] = [];
  for (let page = 1; page <= 6; page++) {
    const d = await ssGet(cfg, "/api/v2/get-message-list", { chat_user_id: chatUserId, page, page_size: 50 });
    const list = (d && d.list) || [];
    let past = false;
    for (const m of list) { if (String(m.chat_session_id || "") === String(sessionId)) out.push(m); else if (out.length) past = true; }
    if (past || list.length < 50) break;
  }
  return out;
}
const nick = (ctx: Ctx, sys: any) => { const m = ctx.bySys.get(Number(sys)); return m ? String(m.nickname || m.username || sys) : (Number(sys) ? String(sys) : "ระบบ"); };
async function closedOne(R: Run, s: any, web: string, L: any[], C: any[], out: any) {
  const { cfg, ctx } = R;
  const sid = String(s.session_id), cu = String(s.chat_user_id);
  const msgs = await sessMsgs(cfg, cu, sid);
  const real = msgs.filter(realMsg);
  if (!real.some((m) => Number(m.sender_type) === 1)) return;                  // ลูกค้าไม่ได้พิมพ์ (พนักงานทักเอง) → ไม่นับทั้ง C และ B
  const endT = msOf(s.end_time) || Date.now();
  // ---- C
  if (lostOn(cfg) && Number(real[0] && real[0].sender_type) === 1) {
    const ender = msgs.find((m) => Number(m.msg_type) === 8 && String(m.content || "").includes("end_session"));
    const sh = shiftAt(ctx, endT);
    if (!R.dry) {
      await db.from("ss_lost").upsert({ session_id: sid, chat_user_id: cu, channel_id: Number(s.channel_id), web, cust_name: s.title ? String(s.title).slice(0, 120) : null,
        holder: nick(ctx, s.sys_user_id), closer: ender ? nick(ctx, ender.sender) : "ระบบ", closed_at: new Date(endT).toISOString(),
        last_msg: String(real[0].text || "").slice(0, 200), last_at: new Date(msOf(real[0].send_time)).toISOString(),
        work_date: sh ? sh.work_date : null, shift: sh ? sh.shift : null }, { onConflict: "session_id" });
      // ลูกค้าคนเดิมหลุดซ้ำ → เหลือแถวเดียว (ล่าสุด)
      await db.from("ss_lost").delete().eq("chat_user_id", cu).lt("closed_at", new Date(endT).toISOString());
    }
    out.lost = (out.lost || 0) + 1;
  }
  // ---- B
  if (!reconOn(cfg)) return;
  const first = new Map<string, number>();                                  // sys → เวลาที่ตอบครั้งแรก
  for (const m of real) if (Number(m.sender_type) === 2) first.set(String(m.sender), msOf(m.send_time));
  const personOf = (sys: string) => { const m = ctx.bySys.get(Number(sys)); return m && !m.is_bot && m.username ? String(m.username) : null; };
  const inK36 = (u: string) => ["AM", "AMQL"].includes(ctx.userDept.get(u) || "");
  const ok = (l: any) => l.ok && !l.dry_run;
  for (const [sys, t] of first) {
    const u = personOf(sys);
    if (!u || !inK36(u)) continue;
    // ได้ +1 อยู่แล้ว (จากบอท หรือรอตอบจากการส่งต่อ ซึ่งรอบตรวจจะให้เอง) → ไม่ให้ซ้ำ
    const had = netPlus(L, C, u) > 0 || C.some((c) => c.username === u && c.status === "pending");
    if (had) continue;
    const sh = shiftAt(ctx, t);
    if (!sh) continue;
    if (!R.dry) {
      await db.from("ss_credit").insert({ session_id: sid, chat_user_id: cu, web, work_date: sh.work_date, shift: sh.shift, username: u, sys_user_id: Number(sys),
        reason: "reconcile", status: "credited", at: new Date(t).toISOString(), checked_at: new Date().toISOString(), done_at: new Date().toISOString() });
      await db.rpc("ss_bump", { p_date: sh.work_date, p_shift: sh.shift, p_web: web, p_user: u });
      if (sh.work_date === ctx.workDate && sh.shift === ctx.shift && ctx.counts.has(web)) { const c = ctx.counts.get(web)!.get(u); if (c) c.received += 1; }
    }
    out.actions.push({ session: sid, reconcile: u, plus: 1 });
  }
  const holder = up(nick(ctx, s.sys_user_id));
  const done = new Set<string>();
  for (const l of L) {
    if (!ok(l)) continue;
    const u = up(l.to_name);
    if (done.has(u)) continue;
    done.add(u);
    const mem = ctx.members.get(u);
    if (!mem || first.has(String(mem.sys_user_id)) || u === holder) continue;                          // เคยตอบ / ปิดในมือตัวเอง → ไม่หัก
    if (netPlus(L, C, u) <= 0) continue;                                                              // ไม่มี +1 ค้างจากแชทนี้ (ไม่เคยได้ / หักไปแล้ว)
    if (C.some((c) => c.username === u && ["verdict", "kept"].includes(c.status))) continue;          // รอ/ตัดสินยอดไปแล้วตอนบอทย้าย
    const src = L.filter((x) => ok(x) && up(x.to_name) === u && (x.plus ?? 1) > 0).sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0]
      || C.find((c) => c.username === u && c.status === "credited");
    if (!src) continue;
    if (!R.dry) {
      await db.from("ss_credit").insert({ session_id: sid, chat_user_id: cu, web: src.web, work_date: src.work_date, shift: src.shift, username: u, sys_user_id: Number(mem.sys_user_id),
        reason: "reconcile", status: "deducted", at: new Date(endT).toISOString(), checked_at: new Date().toISOString(), done_at: new Date().toISOString() });
      await countDecAt(ctx, { work_date: src.work_date, shift: src.shift, web: src.web }, u);
    }
    out.actions.push({ session: sid, reconcile: u, plus: -1 });
  }
}
// ทยอยอ่านแชทที่ปิด (ตั้งแต่จุดที่อ่านถึง) · จำจุดไว้ใน ss_config (lost_state) บอทสะดุดก็อ่านต่อได้
async function stepClosed(R: Run, out: any) {
  const { cfg, ctx } = R;
  if (!lostOn(cfg) && !reconOn(cfg)) return;
  const nowS = Math.floor(Date.now() / 1000), hi = nowS - 60;               // เผื่อ 1 นาที ให้ SaleSmartly อัปเดตรายการ
  const st: any = Object.assign({}, cfg.lost_state || {});
  const seen: Record<string, number> = Object.assign({}, st.seen || {});
  let cur = Number(st.t) || nowS - 600;
  if (cur > hi) return;
  const maxPages = Number(cfg.closed_pages) || 5, q0 = cur - 120;         // ช่วงเวลาคงที่ตลอดรอบ (เปลี่ยนหน้าแล้วรายการไม่เลื่อน)
  let stop = false;
  for (let page = 1; page <= maxPages && !stop; page++) {
    if (Date.now() > R.deadline) break;
    let list: any[];
    try {
      const d = await ssGet(cfg, "/api/v2/get-session-list", { session_status: 1, end_time: JSON.stringify({ start: q0, end: hi }), sort_field: "end_time", sort_order: "asc", page, page_size: 100 });
      list = (d && d.list) || [];
    } catch (e) { out.errors.push(String((e as Error).message)); break; }
    const todo = list.filter((s: any) => !seen[String(s.session_id)] && Number(s.user_msg_count || 0) > 0)
      .map((s: any) => ({ s, ch: ctx.channels.get(Number(s.channel_id)) })).filter((x) => x.ch && x.ch.enabled && x.ch.web);
    const ids = todo.map((x) => String(x.s.session_id));
    let L: any[] = [], C: any[] = [];
    if (ids.length && reconOn(cfg)) {
      const [a, b] = await Promise.all([
        db.from("ss_log").select("session_id, to_name, from_name, tier, pending, reason, ok, dry_run, at, work_date, shift, web, plus, deducted").in("session_id", ids).eq("ok", true),
        db.from("ss_credit").select("session_id, username, status, reason, work_date, shift, web").in("session_id", ids),
      ]);
      L = a.data || []; C = b.data || [];
    }
    let failT = Infinity;
    await pool(todo, Number(cfg.parallel) || 4, async ({ s, ch }) => {
      if (Date.now() > R.deadline) { failT = Math.min(failT, Number(s.end_time)); return; }
      const sid = String(s.session_id);
      try { await closedOne(R, s, ch.web, L.filter((l) => l.session_id === sid), C.filter((c) => c.session_id === sid), out); seen[sid] = Number(s.end_time); }
      catch (e) { failT = Math.min(failT, Number(s.end_time)); out.errors.push(String((e as Error).message)); }
    });
    for (const s of list) if (!todo.some((x) => x.s === s)) seen[String(s.session_id)] = Number(s.end_time);
    const lastT = list.length ? Number(list[list.length - 1].end_time) : hi;
    if (failT < Infinity) { cur = Math.max(cur, Math.min(failT - 1, lastT)); stop = true; }     // อ่านไม่ได้ → รอบหน้าเริ่มที่แชทนั้น
    else if (list.length < 100) { cur = hi; stop = true; }
    else cur = Math.max(cur, lastT);
  }
  const keep: Record<string, number> = {};
  for (const [k, v] of Object.entries(seen)) if (v >= cur - 150) keep[k] = v;
  if (!R.dry) await setCfg("lost_state", { ...st, t: cur, seen: keep });
  cfg.lost_state = { ...st, t: cur, seen: keep };
}
// รายงานก่อนหมดกะ X นาที: เช็คแชทหลุดอีกครั้ง (ลูกค้าทักมาใหม่ + มีคนตอบแล้ว = ลบทิ้ง) แล้วประทับเวลารายงาน
async function stepLostReport(R: Run, out: any) {
  const { cfg, ctx } = R;
  if (!lostOn(cfg) || !ctx.shift || R.dry) return;
  const X = Number(cfg.lost_report_min ?? 10), key = `${ctx.workDate}|${ctx.shift}`;
  const st: any = cfg.lost_state || {};
  if (st.rep === key || ctx.closeIn > X) return;
  if ((Number(st.t) || 0) < Math.floor(Date.now() / 1000) - 180) return;   // ยังอ่านแชทปิดไม่ทัน → รอ
  const startIso = st.judge && st.judge.key === key ? st.judge.at : new Date().toISOString();
  if (!st.judge || st.judge.key !== key) await setCfg("lost_state", { ...st, judge: { key, at: startIso } });
  const since = new Date(Date.now() - 24 * 3600e3).toISOString();
  const { data: rows } = await db.from("ss_lost").select("id, session_id, chat_user_id, closed_at, note, checked_at")
    .gte("closed_at", since).order("closed_at", { ascending: true }).limit(5000);
  const todo = (rows || []).filter((r: any) => !r.checked_at || r.checked_at < startIso);
  const del: number[] = [], checked: number[] = [];
  await pool(todo, Number(cfg.parallel) || 4, async (r: any) => {
    if (Date.now() > R.deadline) return;
    try {
      const d = await ssGet(cfg, "/api/v2/get-message-list", { chat_user_id: r.chat_user_id, page: 1, page_size: 20 });
      const last = ((d && d.list) || []).find(realMsg);
      const t = last ? msOf(last.send_time) : 0;
      if (last && t > Date.parse(r.closed_at) + 1000) {
        if (Number(last.sender_type) === 2) { del.push(r.id); return; }
        const note = "ลูกค้าทักใหม่ ยังไม่มีคนตอบ";
        if (r.note !== note) await db.from("ss_lost").update({ note }).eq("id", r.id);
      }
      checked.push(r.id);
    } catch (e) { out.errors.push(String((e as Error).message)); }
  });
  for (let i = 0; i < del.length; i += 200) await db.from("ss_lost").delete().in("id", del.slice(i, i + 200));
  for (let i = 0; i < checked.length; i += 200) await db.from("ss_lost").update({ checked_at: new Date().toISOString() }).in("id", checked.slice(i, i + 200));
  out.lostCheck = { todo: todo.length, del: del.length, ok: checked.length };
  if (del.length + checked.length < todo.length) return;                    // ยังเช็คไม่ครบ → รอบหน้าต่อ
  await db.from("ss_lost").update({ reported_at: new Date().toISOString(), report_key: key }).is("reported_at", null);
  await setCfg("lost_state", { ...(cfg.lost_state || {}), rep: key, judge: null });
  out.lostReport = key;
}

// งาน 4: ออฟไลน์ผิดเวลา (มีชื่อในตาราง ไม่ได้พัก ไม่ได้ลา แต่ออฟไลน์)
async function stepOffline(R: Run) {
  const { ctx } = R;
  const want = new Map<string, any>();
  if (ctx.shift) {
    for (const c of [...ctx.channels.values()].filter((c) => c.enabled && c.web)) {
      const { t1, t2 } = tiers(ctx, c.web);
      for (const n of [...t1, ...t2]) {
        const m = ctx.members.get(n);
        if (!m || ctx.onLeave.has(n) || ctx.onBreak.has(n) || Number(m.online_status) === 1) continue;
        const key = `${ctx.workDate}|${ctx.shift}|${n}`;
        if (!want.has(key)) want.set(key, { username: n, web: c.web, detail: { status: m.online_status } });
      }
    }
  }
  if (!R.dry) await syncEvents("offline_on_duty", want);
}

async function tick(cfg: Cfg, dry: boolean, budgetSec?: number) {
  const t0 = Date.now();
  const out: any = { at: new Date().toISOString(), dry, actions: [] as any[], errors: [] as string[] };
  const sync = await syncMembers(cfg);
  const ctx = await loadCtx(cfg);
  out.shift = ctx.shift; out.workDate = ctx.workDate; out.membersChanged = sync.changed;
  const R: Run = { cfg, ctx, dry, logs: [], deadline: t0 + 1000 * (budgetSec ?? (Number(cfg.budget_sec) || 100)) };
  const hasCh = [...ctx.channels.values()].some((c) => c.enabled && c.web);
  try {
    await stepOffline(R);
    if (ctx.shift && hasCh) {
      await stepPending(R, out);
      await stepHandover(R, out);
      await stepBreaks(R, out);
      await stepPullback(R, out);
      if (creditOn(cfg)) { await stepCredit(R, out); await stepSpread(R, out); }
    }
    if (ctx.shift && hasCh) { await stepClosed(R, out); await stepLostReport(R, out); }
  } finally {
    // บันทึกประวัติทีเดียว
    for (let i = 0; i < R.logs.length; i += 200) await db.from("ss_log").insert(R.logs.slice(i, i + 200));
  }
  out.ms = Date.now() - t0;
  return out;
}

// ---------------------------------------------------------------- webhooks
// จำเวลา webhook ล่าสุดไว้แสดงในหน้า K36 (เขียนอย่างมากทุก 5 นาที ไม่เขียนทุกข้อความ)
async function markHook(cfg: Cfg, src: string) {
  const last = cfg.last_hook && Date.parse(cfg.last_hook.at || "");
  if (!last || Date.now() - last > 300e3) await setCfg("last_hook", { src, at: new Date().toISOString() });
}
// พนักงาน AI "บอทกระจายแชท": SaleSmartly มอบแชทใหม่ให้บอท → โยนให้คนทันที
async function onAiHook(req: Request, cfg: Cfg) {
  const auth = req.headers.get("authorization") || "";
  const tok = await getSecret("ss_ai_token");
  if (!tok || auth !== `Bearer ${tok}`) return json({ ok: false, error: "unauthorized" }, 401);
  const body = await req.json().catch(() => ({}));
  await markHook(cfg, "ai");
  if (cfg.enabled !== true) return json({ ok: true, skipped: "disabled" });
  const ev = String(body.event_type || "");
  if (!["assign", "reassign", "new_message", "collaborator_assign", "session_transferred"].includes(ev) || !body.session_id) return json({ ok: true, ignored: ev });
  // แชทไม่ได้อยู่ที่บอทแล้ว (เช่น เราเพิ่งโยนออกไป) → ไม่ต้องทำอะไร ไม่เรียก API
  const { data: bot } = await db.from("ss_members").select("sys_user_id").eq("is_bot", true).eq("is_del", false).maybeSingle();
  const cur = Number(body.current_assign_sys_user_id || 0);
  if (bot && cur && cur !== Number(bot.sys_user_id)) return json({ ok: true, ignored: "not_on_bot" });
  if (cfg.debug_inbox === true) await db.from("ss_inbox").insert({ src: "ai", body });
  let chId = Number(body.channel_id || 0), chatUser = String(body.chat_user_id || ""), title = String(body.title || body.nickname || "");
  if (!chId || !chatUser) {
    const d = await ssGet(cfg, "/api/v2/get-session-list", { page: 1, page_size: 10, session_id: body.session_id });
    const s = ((d && d.list) || [])[0];
    if (!s) return json({ ok: true, ignored: "session_not_found" });
    chId = Number(s.channel_id); chatUser = String(s.chat_user_id); title = String(s.title || "");
  }
  const ctx = await loadCtx(cfg);
  const R: Run = { cfg, ctx, dry: false, logs: [], deadline: Date.now() + 20e3 };
  const r = await dispatchNew(R, { session_id: body.session_id, chat_user_id: chatUser, channel_id: chId, sys_user_id: cur || (bot ? Number(bot.sys_user_id) : 0), title }, "new");
  if (R.logs.length) await db.from("ss_log").insert(R.logs);
  return json({ ok: true, r });
}
// webhook ของโปรเจกต์ (ทางเลือก ไม่จำเป็นต้องเปิด): ทุกข้อความลูกค้า → ตรวจแบบเบาก่อน ส่วนใหญ่จบใน 1–2 คำสั่ง
async function onProjectHook(req: Request, cfg: Cfg, url: URL) {
  const raw = await req.text();
  let body: any = {};
  try { body = JSON.parse(raw); } catch { body = Object.fromEntries(new URLSearchParams(raw)); }
  if (cfg.enforce_signature === true) {
    const wt = await getSecret("ss_webhook_token");
    const sig = url.searchParams.get("signature") || "";
    const cand = [md5(`${wt}&data=${body.data}&event=${body.event}`)];
    const ts = url.searchParams.get("timestamp");
    if (ts) cand.push(md5(`${wt}&data=${body.data}&event=${body.event}&timestamp=${ts}`));
    if (!wt || !cand.includes(sig)) return json({ ok: false, error: "bad_signature" }, 401);
  }
  await markHook(cfg, "hook");
  if (cfg.enabled !== true || String(body.event) !== "message") return json({ ok: true });
  const data = safeJson<any>(body.data, {});
  if (cfg.debug_inbox === true) await db.from("ss_inbox").insert({ src: "hook", body: { event: body.event, data } });
  const sessionId = data.chat_session_encrypt_id || "", channelId = Number(data.channel_id || 0), holderId = Number(data.sys_user_id || 0);
  if (!sessionId || !channelId) return json({ ok: true });
  const { data: ch } = await db.from("ss_channels").select("web, enabled").eq("channel_id", channelId).maybeSingle();
  if (!ch || !ch.enabled || !ch.web) return json({ ok: true });
  // คนถืออยู่ → สนใจเฉพาะกรณีคนนั้น "กำลังพัก"
  let holder: any = null;
  if (holderId) {
    const { data: h } = await db.from("ss_members").select("username, is_bot").eq("sys_user_id", holderId).maybeSingle();
    holder = h;
    if (h && !h.is_bot) {
      if (!isTestUser(cfg, h.username)) return json({ ok: true });
      const { data: b } = await db.from("break_logs").select("staff_name").is("break_end", null).ilike("staff_name", h.username)
        .gte("break_start", new Date(Date.now() - 6 * 3600e3).toISOString()).limit(1);
      if (!b || !b.length) return json({ ok: true, kept: h.username });
    }
  }
  const ctx = await loadCtx(cfg);
  const R: Run = { cfg, ctx, dry: false, logs: [], deadline: Date.now() + 20e3 };
  const s: Sess = { session_id: sessionId, chat_user_id: String(data.chat_user_id), channel_id: channelId, sys_user_id: holderId };
  const r = (!holderId || (holder && holder.is_bot)) ? await dispatchNew(R, s, "new")
    : holder ? await reassignHeld(R, s, ch.web, holder.username, "away_new_msg") : { ignored: "holder_unknown" };
  if (R.logs.length) await db.from("ss_log").insert(R.logs);
  return json({ ok: true, r });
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
  const [{ data: ev }, { data: log }, { data: cnt }, { data: users }, { data: sec }] = await Promise.all([
    db.from("ss_events").select("*").or(`ended_at.is.null,started_at.gte.${new Date(Date.now() - 24 * 3600e3).toISOString()}`).order("started_at", { ascending: false }).limit(200),
    db.from("ss_log").select("*").order("at", { ascending: false }).limit(100),
    ctx.workDate ? db.from("ss_counts").select("web, username, received, last_at").eq("work_date", ctx.workDate).eq("shift", ctx.shift) : Promise.resolve({ data: [] }),
    db.from("users").select("username, department").in("department", ["AM", "AMQL", "AMTT"]),
    db.from("k36_secrets").select("key").in("key", SECRET_KEYS),
  ]);
  const secrets: Record<string, boolean> = {};
  SECRET_KEYS.forEach((k) => { secrets[k] = (sec || []).some((r: any) => r.key === k); });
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
    config: cfg, secrets, channels: [...ctx.channels.values()].sort((a, b) => String(a.name).localeCompare(String(b.name))),
    members: [...ctx.bySys.values()].sort((a, b) => String(a.nickname).localeCompare(String(b.nickname))),
    events: ev || [], log: log || [], webs, k36Users: users || [], bot: ctx.bot, lastWebhook: cfg.last_hook || null,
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
      const allowed = ["enabled", "mode", "test_users", "burst_max", "handover", "enforce_signature", "max_per_tick", "bot_nickname", "project_id", "leave_codes", "away_poll", "parallel", "budget_sec", "sweep_rr", "debug_inbox",
        "support_ratio", "break_unanswered", "break_unanswered_on", "break_notice_on", "pullback_on", "fair_rule",
        "handover_credit", "handover_spread", "handover_wait_min", "smart_wait_min", "handover_cap", "spread_window_min", "credit_check_sec",
        "handover_grace_min", "handover_offline_now", "lost_report", "lost_report_min", "reconcile"];
      if (!allowed.includes(b.key)) return json({ ok: false, error: "แก้ค่านี้ไม่ได้" }, 400);
      await setCfg(b.key, b.value, me.name);
      // เปลี่ยนโหมด/รายชื่อทดสอบ → ให้ตรวจแชทที่ถืออยู่ใหม่ทุกคน
      if (["mode", "test_users", "enabled"].includes(b.key)) await db.from("ss_holds").update({ pending: true }).neq("username", "");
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
      return json({ ok: true, members: m.total, channels: c, channelError: cErr });
    }
    if (op === "channel_set") {
      await db.from("ss_channels").update({ web: b.web || null, enabled: !!b.enabled, updated_at: new Date().toISOString() }).eq("channel_id", b.channel_id);
      await db.from("ss_holds").update({ pending: true }).neq("username", "");
      await db.from("system_logs").insert({ action_type: "ตั้งค่า SaleSmartly", performed_by: me.name, target_details: `ไลน์ ${b.channel_id} → ${b.web || '-'} ${b.enabled ? 'เปิด' : 'ปิด'}` });
      return json({ ok: true });
    }
    if (op === "run_now") {
      const dry = b.dry !== false;
      if (!dry && cfg.enabled !== true) return json({ ok: false, error: "บอทปิดอยู่ ใช้ได้แค่จำลอง" }, 400);
      if (!dry && !(await db.rpc("ss_lock", { p_name: "tick", p_sec: 150 })).data) return json({ ok: false, error: "บอทกำลังทำงานรอบอื่นอยู่ ลองใหม่อีกครั้ง" }, 409);
      try { return json({ ok: true, result: await tick(cfg, dry, 45) }); }
      finally { if (!dry) await db.rpc("ss_unlock", { p_name: "tick" }); }
    }
    if (op === "lost") {                                                    // รายงานแชทหลุด (ที่ส่งรายงานแล้ว) ย้อนหลัง 3 วัน
      const { data } = await db.from("ss_lost").select("*").not("reported_at", "is", null)
        .gte("closed_at", new Date(Date.now() - 3 * 24 * 3600e3).toISOString()).order("closed_at", { ascending: false }).limit(1000);
      const { count } = await db.from("ss_lost").select("id", { count: "exact", head: true }).is("reported_at", null);
      return json({ ok: true, rows: data || [], waiting: count || 0, state: { rep: cfg.lost_state?.rep || null, t: cfg.lost_state?.t || null } });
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
declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;
async function cronTick(cfg: Cfg) {
  // กันรอบซ้อน: รอบก่อนยังไม่จบ → ข้าม
  const { data: got } = await db.rpc("ss_lock", { p_name: "tick", p_sec: 150 });
  if (!got) return;
  try {
    const r = await tick(cfg, false);
    const h = { last_tick: new Date().toISOString(), last_actions: r.actions.length, pending: r.pending ?? 0, ms: r.ms, shift: r.shift, workDate: r.workDate, errors: r.errors.slice(0, 3), last_purge: cfg.health?.last_purge || null };
    if (!h.last_purge || Date.now() - Date.parse(h.last_purge) > 3600e3) { await db.rpc("ss_purge"); h.last_purge = new Date().toISOString(); }
    await setCfg("health", h);
    await db.from("ss_events").update({ ended_at: new Date().toISOString() }).eq("kind", "bot_error").is("ended_at", null);
  } catch (e) {
    await openEvent("bot_error", "tick", null, null, { error: String((e as Error).message || e), at: new Date().toISOString() });
  } finally {
    await db.rpc("ss_unlock", { p_name: "tick" });
  }
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const url = new URL(req.url);
  const a = url.searchParams.get("a") || "";
  try {
    const cfg = await loadCfg();
    if (a === "ai") return await onAiHook(req, cfg);
    if (a === "hook") return await onProjectHook(req, cfg, url);
    if (a === "admin") return await onAdmin(req, cfg);
    if (a === "selftest" || a === "tick") {
      const sec = await getSecret("ss_cron_secret");
      if (!sec || req.headers.get("x-ss-cron") !== sec) return json({ ok: false }, 401);
      if (a === "selftest") {
        const st = await status(cfg);
        return json({ ok: true, shift: st.shift, workDate: st.workDate, now: st.now, webs: st.webs, members: st.members.length, channels: st.channels });
      }
      if (cfg.enabled !== true) return json({ ok: true, skipped: "disabled" });
      // ตอบ cron ทันที แล้วทำงานต่อเบื้องหลัง (ไม่ติดเวลารอของ pg_net)
      const job = cronTick(cfg);
      if (typeof EdgeRuntime !== "undefined" && EdgeRuntime?.waitUntil) { EdgeRuntime.waitUntil(job); return json({ ok: true, started: true }); }
      await job;
      return json({ ok: true });
    }
    return json({ ok: true, name: "salesmartly-dispatch" });
  } catch (e) {
    try { await openEvent("bot_error", "main", null, null, { error: String((e as Error).message || e), a, at: new Date().toISOString() }); } catch { /* */ }
    return json({ ok: false, error: String((e as Error).message || e) }, 500);
  }
});
