// =====================================================================
//  k36-rt-ticket — แลกโทเค็นล็อกอิน K36 (x-k36-token) เป็นบัตร realtime (JWT ของ Supabase Auth)
//
//  บัญชี auth เงา 1 คน/พนักงาน สร้างให้อัตโนมัติ ไม่ส่งอีเมล · รหัสสุ่มอยู่ในฐานข้อมูล ไม่ออกมาที่เว็บ
//  ไม่ส่ง refresh token ให้เว็บ → บัตรหมดอายุต้องแลกใหม่ด้วยโทเค็น K36 ที่ยังใช้ได้เท่านั้น
//  deploy ด้วย verify_jwt = false (ตรวจโทเค็น K36 เอง) · คู่กับ sql/k36_realtime_ticket.sql
// =====================================================================
import { createClient } from "npm:@supabase/supabase-js@2";

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SB_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const OPTS = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const db = createClient(SB_URL, SB_KEY, OPTS);

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, x-k36-token, authorization, apikey, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });

function sessionIdOf(jwt: string): string {
  const p = jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
  return String(JSON.parse(atob(p.padEnd(Math.ceil(p.length / 4) * 4, "="))).session_id || "");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const tok = req.headers.get("x-k36-token") || "";
  try {
    const { data: who, error: e1 } = await db.rpc("k36_rt_identity", { p_token: tok });
    if (e1) throw e1;
    if (!who) return json({ error: "token_invalid" }, 401);

    if (!who.auth_id) {
      const { error } = await db.auth.admin.createUser({ email: who.email, password: who.pass, email_confirm: true });
      // ล็อกอินครั้งแรกพร้อมกัน 2 เครื่อง → อีกเครื่องสร้างไปแล้ว ใช้ต่อได้
      if (error && error.code !== "email_exists") throw error;
    }
    // client แยกต่อคำขอ: signIn จำ session ไว้ในตัว client → ห้ามใช้ตัวเดียวกับ db
    const signIn = () => createClient(SB_URL, SB_KEY, OPTS).auth.signInWithPassword({ email: who.email, password: who.pass });
    let res = await signIn();
    if (res.error?.code === "invalid_credentials" && who.auth_id) {
      const { error } = await db.auth.admin.updateUserById(who.auth_id, { password: who.pass });
      if (error) throw error;
      res = await signIn();
    }
    if (res.error) throw res.error;

    const s = res.data.session!;
    const { data: bound, error: e2 } = await db.rpc("k36_rt_bind", { p_token: tok, p_session: sessionIdOf(s.access_token), p_ttl: s.expires_in });
    if (e2) throw e2;
    if (!bound) return json({ error: "token_invalid" }, 401);
    return json({ jwt: s.access_token, ttl: s.expires_in });
  } catch (e) {
    const err = e as { status?: number; message?: string };
    console.error("k36-rt-ticket", err.message || e);
    return json({ error: "ticket_failed" }, err.status === 429 ? 429 : 500);
  }
});
