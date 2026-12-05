// Shared helpers for the UniPath server functions.
// Data lives in Netlify Blobs (store "unipath"); nothing extra to sign up for.
import { getStore } from "@netlify/blobs";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { randomBytes, randomInt, timingSafeEqual, createHash } from "node:crypto";

export const env = (k) => (globalThis.Netlify?.env?.get?.(k) ?? process.env[k] ?? "").trim();

let _store;
export function store() {
  if (!_store) _store = getStore({ name: "unipath", consistency: "strong" });
  return _store;
}
export const getJSON = (k) => store().get(k, { type: "json" });
export const setJSON = (k, v) => store().setJSON(k, v);
export const del = (k) => store().delete(k);
export async function listKeys(prefix) {
  const out = [];
  for await (const page of store().list({ prefix, paginate: true })) for (const b of page.blobs) out.push(b.key);
  return out;
}

export const json = (data, status = 200, extra = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...extra },
  });
export const fail = (message, status = 400) => json({ error: message }, status);

export async function body(req, max = 6_000_000) {
  const t = await req.text();
  if (t.length > max) throw Object.assign(new Error("That request is too large."), { status: 413 });
  try { return t ? JSON.parse(t) : {}; } catch { throw Object.assign(new Error("Invalid request."), { status: 400 }); }
}

export const token = (bytes = 24) => randomBytes(bytes).toString("hex");
export const hash = (s) => createHash("sha256").update(String(s)).digest("hex");
export function safeEqual(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}
// Recovery code like 7K2M-9QXD-4HTP-W8RN (no 0/O/1/I to avoid confusion)
export function recoveryCode() {
  const A = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ", b = randomBytes(16);
  let s = "";
  for (let i = 0; i < 16; i++) s += A[b[i] % A.length] + (i % 4 === 3 && i < 15 ? "-" : "");
  return s;
}
export const cleanCode = (c) => String(c || "").trim().toUpperCase().replace(/[^A-Z0-9-]/g, "");
export const validCode = (c) => /^[A-Z0-9]{4}(-[A-Z0-9]{4}){3}$/.test(c);
export const maskPhone = (p) => (p ? p.slice(0, 3) + " ••••• " + p.slice(-3) : "");
export const now = () => new Date().toISOString();

// ---- Identity checks ----
// Firebase phone sign-in: the browser sends the Firebase ID token; we check its signature and project.
const FIREBASE_JWKS_URL = () => env("FIREBASE_JWKS_URL") || "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
const GOOGLE_JWKS_URL = () => env("GOOGLE_JWKS_URL") || "https://www.googleapis.com/oauth2/v3/certs";
const jwks = {};
const keyset = (u) => (jwks[u] ||= createRemoteJWKSet(new URL(u)));

export async function verifyFirebasePhone(idToken) {
  const project = env("FIREBASE_PROJECT_ID");
  if (!project) throw Object.assign(new Error("Phone verification is not set up on the server yet (FIREBASE_PROJECT_ID is missing)."), { status: 503 });
  if (!idToken || typeof idToken !== "string") throw Object.assign(new Error("Please verify your number with the SMS code first."), { status: 400 });
  let payload;
  try {
    ({ payload } = await jwtVerify(idToken, keyset(FIREBASE_JWKS_URL()), {
      issuer: "https://securetoken.google.com/" + project,
      audience: project,
      algorithms: ["RS256"],
      maxTokenAge: "1h",
    }));
  } catch {
    throw Object.assign(new Error("That verification has expired or is not valid. Please ask for a new code."), { status: 401 });
  }
  if (!payload.phone_number) throw Object.assign(new Error("No verified phone number was found. Please try again."), { status: 401 });
  return payload.phone_number;
}

// ---- SMS codes through MSG91 (server creates the code, MSG91 delivers it, server checks it) ----
const MSG91_URL = () => (env("MSG91_BASE_URL") || "https://control.msg91.com").replace(/\/$/, "");
export const smsReady = () => !!(env("MSG91_AUTHKEY") && env("MSG91_TEMPLATE_ID"));
export function normPhone(v) {
  let d = String(v || "").replace(/[^\d+]/g, "");
  if (!d) return "";
  if (d[0] !== "+") { d = d.replace(/^0+/, ""); if (d.length === 10) d = "91" + d; d = "+" + d; }
  return /^\+[1-9]\d{7,14}$/.test(d) ? d : "";
}
export async function sendSmsCode(raw, req, context) {
  if (!smsReady()) throw Object.assign(new Error("SMS codes are not set up on the server yet (MSG91_AUTHKEY / MSG91_TEMPLATE_ID)."), { status: 503 });
  const phone = normPhone(raw);
  if (!phone) throw Object.assign(new Error("Enter a valid mobile number: 10 digits for India, or + and the country code."), { status: 400 });
  const k = "otp/" + hash(phone), prev = await getJSON(k);
  if (prev && Date.now() - prev.sent < 30_000) throw Object.assign(new Error("Please wait 30 seconds before asking for another code."), { status: 429 });
  await limit("otpnum:" + phone, 5, 3600_000);
  await limit("otpip:" + ip(req, context), 20, 3600_000);
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const u = MSG91_URL() + "/api/v5/otp?" + new URLSearchParams({ template_id: env("MSG91_TEMPLATE_ID"), mobile: phone.slice(1), otp: code, otp_length: "6", otp_expiry: "10" });
  let j = {};
  try {
    const r = await fetch(u, { method: "POST", headers: { authkey: env("MSG91_AUTHKEY"), "Content-Type": "application/json", Accept: "application/json" }, body: "{}" });
    j = await r.json().catch(() => ({}));
    if (!r.ok || j.type !== "success") throw new Error(j.message || "HTTP " + r.status);
  } catch (e) {
    console.error("MSG91 send failed:", e.message);
    throw Object.assign(new Error("The SMS could not be sent right now. Please try again in a minute."), { status: 502 });
  }
  await setJSON(k, { h: hash(phone + ":" + code), exp: Date.now() + 10 * 60_000, tries: 0, sent: Date.now() });
  return phone;
}
export async function checkSmsCode(raw, code) {
  const phone = normPhone(raw), c = String(code || "").replace(/\D/g, "");
  if (!phone || c.length !== 6) throw Object.assign(new Error("Enter the 6-digit code from the SMS."), { status: 400 });
  const k = "otp/" + hash(phone), r = await getJSON(k);
  if (!r || r.exp < Date.now()) throw Object.assign(new Error("That code has expired. Please ask for a new one."), { status: 401 });
  if (r.tries >= 5) { await del(k); throw Object.assign(new Error("Too many wrong codes. Please ask for a new one."), { status: 429 }); }
  if (!safeEqual(hash(phone + ":" + c), r.h)) { r.tries++; await setJSON(k, r); throw Object.assign(new Error("That code is not correct. Check the SMS and try again."), { status: 401 }); }
  await del(k);
  return phone;
}
// Proof that the user owns a phone: an SMS code checked here (MSG91), or a Firebase ID token if Firebase is used instead.
export async function verifyPhoneProof(b) {
  if (b && b.idToken) return verifyFirebasePhone(b.idToken);
  return checkSmsCode(b && b.phone, b && b.code);
}

export async function verifyGoogle(credential) {
  const aud = env("GOOGLE_CLIENT_ID") || "593115907233-kksfrdfc8bmr34t7ku9tufi5ls797f0l.apps.googleusercontent.com";
  let payload;
  try {
    ({ payload } = await jwtVerify(String(credential || ""), keyset(GOOGLE_JWKS_URL()), {
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      audience: aud,
      algorithms: ["RS256"],
    }));
  } catch {
    throw Object.assign(new Error("Google sign-in could not be verified. Please try again."), { status: 401 });
  }
  if (!payload.sub || !payload.email || payload.email_verified !== true) throw Object.assign(new Error("Your Google account email is not verified."), { status: 401 });
  return { sub: payload.sub, email: String(payload.email).toLowerCase(), name: payload.name || "" };
}

// ---- Sessions ----
const SESSION_DAYS = 60;
export async function newSession(uid) {
  const t = token(32);
  await setJSON("sessions/" + hash(t), { uid, created: now(), exp: Date.now() + SESSION_DAYS * 864e5 });
  return t;
}
export async function sessionUser(t) {
  if (!t || typeof t !== "string") return null;
  const s = await getJSON("sessions/" + hash(t));
  if (!s || s.exp < Date.now()) return null;
  const u = await getJSON("users/" + s.uid);
  return u ? { ...u, _sess: hash(t) } : null;
}
export async function requireUser(t) {
  const u = await sessionUser(t);
  if (!u) throw Object.assign(new Error("Your session has ended. Please sign in again."), { status: 401 });
  return u;
}

export function isAdmin(req) {
  const a = env("ADMIN_TOKEN"), h = req.headers.get("authorization") || "";
  return !!a && a.length >= 8 && h.startsWith("Bearer ") && safeEqual(h.slice(7), a);
}
// Staff pass key check with a lockout: 8 wrong tries from one address blocks it for 15 minutes.
export async function requireAdmin(req, context) {
  if (env("ADMIN_TOKEN").length < 8) throw Object.assign(new Error("The staff password is not configured on the server."), { status: 503 });
  if (!req.headers.get("authorization")?.startsWith("Bearer ")) throw Object.assign(new Error("Enter the staff password to sign in."), { status: 401 });
  const k = "adminfail/" + hash(ip(req, context)), r = await getJSON(k), win = 15 * 60 * 1000;
  const blocked = r && Date.now() - r.t < win && r.n >= 8;
  if (blocked) throw Object.assign(new Error("Too many wrong pass keys. Try again in 15 minutes."), { status: 429 });
  if (isAdmin(req)) return;
  const n = r && Date.now() - r.t < win ? r : { n: 0, t: Date.now() };
  n.n++; await setJSON(k, n);
  throw Object.assign(new Error("The pass key is not correct."), { status: 401 });
}

// Simple per-key rate limit stored in Blobs (enough to stop casual abuse).
export async function limit(key, max, windowMs) {
  const k = "rl/" + hash(key), r = (await getJSON(k)) || { n: 0, t: Date.now() };
  if (Date.now() - r.t > windowMs) { r.n = 0; r.t = Date.now(); }
  r.n++;
  await setJSON(k, r);
  if (r.n > max) throw Object.assign(new Error("Too many attempts. Please wait a few minutes and try again."), { status: 429 });
}
export const ip = (req, context) => context?.ip || req.headers.get("x-nf-client-connection-ip") || req.headers.get("x-forwarded-for") || "unknown";

export function handler(fn) {
  return async (req, context) => {
    try {
      return await fn(req, context);
    } catch (e) {
      const st = e.status || 500;
      if (st >= 500 && st !== 503) console.error(e);
      return fail(st >= 500 && st !== 503 ? "Something went wrong on the server. Please try again." : e.message, st);
    }
  };
}
