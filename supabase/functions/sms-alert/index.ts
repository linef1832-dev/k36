// Edge Function: sms-alert
// รับ webhook จาก Twilio (SMS ขาเข้า + สายโทรเข้า) → ตรวจเปิด/ปิดระบบ → จับคู่เบอร์กับพนักงาน
// → บันทึกลง sms_alert_logs → ส่งเข้า Telegram → ตอบ TwiML (โทรเข้า = ตัดสายทันที ไม่เสียเงิน)
//
// Deploy:  supabase functions deploy sms-alert --no-verify-jwt
// Secrets: supabase secrets set TWILIO_AUTH_TOKEN=xxxx   (ไม่ใส่ = ไม่ตรวจลายเซ็น)
// Twilio:  Phone Numbers → เบอร์ → Messaging "A message comes in" = https://<ref>.supabase.co/functions/v1/sms-alert
//                                → Voice     "A call comes in"    = https://<ref>.supabase.co/functions/v1/sms-alert?voice=1
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const TWILIO_AUTH_TOKEN = Deno.env.get("TWILIO_AUTH_TOKEN") || "";

const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

type Keyword = { event: string; match: string[] };
type Config = {
  enabled?: boolean;
  tg_token?: string;
  tg_chat_id?: string;
  twilio_number?: string;
  accept_unknown?: boolean;
  call_event?: string;
  keywords?: Keyword[];
};

const DEFAULT_KEYWORDS: Keyword[] = [
  { event: "ไฟดับ", match: ["ไฟดับ", "power", "pwr", "1"] },
  { event: "เน็ตล่ม", match: ["เน็ตล่ม", "เน็ตหลุด", "net", "internet", "2"] },
  { event: "กลับมาแล้ว", match: ["กลับมาแล้ว", "กลับมา", "ok", "back", "3"] },
];

const twiml = (inner = "") =>
  new Response(`<?xml version="1.0" encoding="UTF-8"?><Response>${inner}</Response>`, {
    headers: { "Content-Type": "text/xml; charset=utf-8" },
  });

const bkk = (d = new Date()) =>
  d.toLocaleString("th-TH", { timeZone: "Asia/Bangkok", hour12: false, hour: "2-digit", minute: "2-digit" }) + " วันที่ " + d.toLocaleString("th-TH", { timeZone: "Asia/Bangkok", day: "2-digit", month: "2-digit" });

// ตรวจลายเซ็น Twilio (X-Twilio-Signature) — https://www.twilio.com/docs/usage/webhooks/webhooks-security
async function verifyTwilio(req: Request, url: string, params: Record<string, string>): Promise<boolean> {
  if (!TWILIO_AUTH_TOKEN) return true;
  const sig = req.headers.get("x-twilio-signature") || "";
  if (!sig) return false;
  const data = url + Object.keys(params).sort().map((k) => k + params[k]).join("");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(TWILIO_AUTH_TOKEN), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  const expected = btoa(String.fromCharCode(...new Uint8Array(mac)));
  return expected === sig;
}

function classify(body: string, keywords: Keyword[]): string {
  const t = body.trim().toLowerCase();
  if (!t) return "";
  for (const k of keywords) {
    for (const m of k.match || []) {
      const mm = String(m).trim().toLowerCase();
      if (mm && (t === mm || t.includes(mm))) return k.event;
    }
  }
  return "อื่นๆ";
}

async function sendTelegram(cfg: Config, text: string): Promise<{ ok: boolean; error?: string }> {
  if (!cfg.tg_token || !cfg.tg_chat_id) return { ok: false, error: "ยังไม่ได้ตั้งค่า Telegram token / chat id" };
  try {
    const r = await fetch(`https://api.telegram.org/bot${cfg.tg_token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: cfg.tg_chat_id, text, parse_mode: "HTML", disable_web_page_preview: true }),
    });
    const j = await r.json();
    return j.ok ? { ok: true } : { ok: false, error: j.description || "telegram error" };
  } catch (e) {
    return { ok: false, error: String((e as Error).message || e) };
  }
}

const esc = (s: string) => String(s ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c] as string));

Deno.serve(async (req) => {
  if (req.method === "GET") return new Response("sms-alert ok", { status: 200 });
  if (req.method !== "POST") return new Response("method not allowed", { status: 405 });

  const url = new URL(req.url);
  const isVoice = url.searchParams.get("voice") === "1";

  // Twilio ส่งมาเป็น application/x-www-form-urlencoded
  const params: Record<string, string> = {};
  try {
    const form = await req.formData();
    form.forEach((v, k) => (params[k] = String(v)));
  } catch {
    return new Response("bad request", { status: 400 });
  }

  // ลายเซ็นต้องคำนวณจาก URL เต็มที่ Twilio เรียก (รวม query string)
  const fullUrl = `${url.origin}${url.pathname}${url.search}`;
  if (!(await verifyTwilio(req, fullUrl, params))) {
    return new Response("invalid signature", { status: 403 });
  }

  const from = params.From || "";
  const to = params.To || "";
  const body = isVoice ? "" : (params.Body || "");
  const providerId = params.MessageSid || params.CallSid || null;

  // โหลดค่าตั้งค่า
  let cfg: Config = {};
  try {
    const { data } = await db.from("settings").select("value").eq("key", "sms_alert_config").maybeSingle();
    cfg = data?.value ? JSON.parse(data.value) : {};
  } catch { /* ใช้ค่าว่าง */ }

  // ระบบปิดอยู่ → ไม่บันทึก ไม่แจ้ง (โทรเข้า = ตัดสายเฉยๆ)
  if (!cfg.enabled) return isVoice ? twiml("<Reject/>") : twiml();

  // จับคู่เบอร์ → พนักงาน
  let username: string | null = null;
  let contactActive = true;
  if (from) {
    const { data: c } = await db.from("sms_alert_contacts").select("username,active").eq("phone", from).maybeSingle();
    if (c) {
      username = c.username;
      contactActive = c.active !== false;
    }
  }
  if (!username && !cfg.accept_unknown) {
    // เบอร์ไม่รู้จักและไม่รับ → เก็บ log ไว้ดูแต่ไม่แจ้ง
    await db.from("sms_alert_logs").insert({
      kind: isVoice ? "call" : "sms", from_phone: from, to_phone: to, username: null, body,
      event: "ไม่รู้จักเบอร์", tg_sent: false, tg_error: "เบอร์ไม่ได้ลงทะเบียน", provider_id: providerId, raw: params,
    });
    return isVoice ? twiml("<Reject/>") : twiml();
  }
  if (!contactActive) {
    await db.from("sms_alert_logs").insert({
      kind: isVoice ? "call" : "sms", from_phone: from, to_phone: to, username, body,
      event: "เบอร์ถูกปิด", tg_sent: false, tg_error: "เบอร์นี้ถูกปิดรับแจ้ง", provider_id: providerId, raw: params,
    });
    return isVoice ? twiml("<Reject/>") : twiml();
  }

  const keywords = Array.isArray(cfg.keywords) && cfg.keywords.length ? cfg.keywords : DEFAULT_KEYWORDS;
  const event = isVoice ? (String(cfg.call_event || "").trim() || "ไฟดับ") : classify(body, keywords);
  // ไม่แสดงเบอร์โทรใน Telegram (ข้อมูลส่วนบุคคล) — เบอร์ไม่รู้จักโชว์แค่ 4 ตัวท้าย
  const who = username || `ไม่ทราบชื่อ (เบอร์ลงท้าย ${from.slice(-4)})`;

  const icon = event.includes("ไฟดับ") ? "⚡" : event.includes("เน็ต") ? "📵" : event.includes("กลับมา") ? "✅" : isVoice ? "📞" : "📩";
  const lines = [
    `${icon} <b>${esc(who)} แจ้ง${esc(event)}</b>`,
    `🕒 เวลา ${bkk()} น. (เวลาไทย)`,
    `📡 แจ้งผ่าน${isVoice ? "การโทร (ระบบตัดสายอัตโนมัติ)" : " SMS"}`,
  ];
  if (!isVoice && body.trim()) lines.push(`💬 ข้อความ: ${esc(body.trim()).slice(0, 300)}`);
  const tg = await sendTelegram(cfg, lines.join("\n"));

  await db.from("sms_alert_logs").insert({
    kind: isVoice ? "call" : "sms", from_phone: from, to_phone: to, username, body, event,
    tg_sent: tg.ok, tg_error: tg.ok ? null : tg.error, provider_id: providerId, raw: params,
  });

  // โทรเข้า: ตัดสายทันที (ไม่รับสาย = ไม่มีค่าใช้จ่ายทั้งสองฝั่ง)
  if (isVoice) return twiml("<Reject/>");
  // SMS: ไม่ตอบกลับ (ตอบกลับ = เสียค่า SMS ขาออก)
  return twiml();
});
