// Sign-in and account: phone (Firebase SMS code), Google, sessions, alert settings, phone-linked backups.
import {
  handler, body, json, fail, env, getJSON, setJSON, del, listKeys, now, token, hash, maskPhone,
  verifyPhoneProof, sendSmsCode, smsReady, verifyGoogle, newSession, requireUser, sessionUser, limit, ip, cleanCode, validCode,
} from "../lib/util.mjs";

const pub = (u, extra = {}) => ({ email: u.email || u.phone || "", phone: u.phone || "", name: u.name || "", prefs: u.prefs || {}, vphone: u.vphone || "", code: u.code || "", ...extra });

async function upsert(uid, data) {
  const u = (await getJSON("users/" + uid)) || { uid, created: now(), prefs: { email: true, remind: true, wa: false }, sessions: [] };
  Object.assign(u, data, { lastLogin: now() });
  return u;
}
async function login(u) {
  const s = await newSession(u.uid);
  u.sessions = [...(u.sessions || []), hash(s)].slice(-20);
  // A phone already linked to a backup gives the account that backup.
  if (!u.code && u.phone) { const p = await getJSON("phones/" + u.phone); if (p?.code) u.code = p.code; }
  await setJSON("users/" + u.uid, u);
  return pub(u, { session: s });
}

const actions = {
  // ---- Signing in ----
  async phonelogin(b) {
    const phone = await verifyPhoneProof(b);
    const u = await upsert("p:" + phone, { phone, vphone: phone });
    return login(u);
  },
  async google(b) {
    const g = await verifyGoogle(b.credential, b.clientId);
    const u = await upsert("g:" + g.sub, { email: g.email, name: g.name });
    return login(u);
  },
  async request() { return fail("Email sign-in is not available yet. Please sign in with your phone number or Google.", 501); },
  async verifycode() { return actions.request(); },
  async verify() { return actions.request(); },

  async me(b) { return pub(await requireUser(b.session)); },
  async logout(b) {
    const u = await sessionUser(b.session);
    if (u) { await del("sessions/" + u._sess); u.sessions = (u.sessions || []).filter((x) => x !== u._sess); delete u._sess; await setJSON("users/" + u.uid, u); }
    return { ok: true };
  },
  async logoutall(b) {
    const u = await requireUser(b.session);
    for (const h of u.sessions || []) await del("sessions/" + h);
    u.sessions = []; delete u._sess; await setJSON("users/" + u.uid, u);
    return { ok: true };
  },
  async prefs(b) {
    const u = await requireUser(b.session), p = b.prefs || {};
    u.prefs = { email: p.email !== false, remind: p.remind !== false, wa: !!p.wa && !!u.vphone };
    delete u._sess; await setJSON("users/" + u.uid, u);
    return pub(u);
  },

  // ---- Verifying a phone number for an account (alerts) ----
  async phonesend(b, req, context) { const p = await sendSmsCode(b.phone, req, context); return { ok: true, masked: maskPhone(p) }; },
  async phoneverify(b) {
    const u = await requireUser(b.session), phone = await verifyPhoneProof(b);
    u.vphone = phone; delete u._sess; await setJSON("users/" + u.uid, u);
    return pub(u);
  },
  async phoneremove(b) {
    const u = await requireUser(b.session);
    u.vphone = ""; u.prefs = { ...(u.prefs || {}), wa: false }; delete u._sess; await setJSON("users/" + u.uid, u);
    return pub(u);
  },

  // ---- Phone-linked backup (no account needed) ----
  async otpsend(b, req, context) { const p = await sendSmsCode(b.phone, req, context); return { ok: true, masked: maskPhone(p) }; },
  async otpcheck(b) {
    const phone = await verifyPhoneProof(b);
    const pt = token(24), link = await getJSON("phones/" + phone);
    await setJSON("ptokens/" + hash(pt), { phone, exp: Date.now() + 30 * 60 * 1000 });
    return { ok: true, phone, masked: maskPhone(phone), ptoken: pt, linked: !!link?.code, code: link?.code || "" };
  },

  // Link a backup code to a signed-in account (session) or to a verified phone (ptoken).
  async link(b) {
    const code = cleanCode(b.code);
    if (!validCode(code) || !(await getJSON("backups/" + code))) return fail("That backup was not found.", 404);
    if (b.ptoken) {
      const t = await getJSON("ptokens/" + hash(b.ptoken));
      if (!t || t.exp < Date.now()) return fail("Your verification has expired. Please verify your number again.", 401);
      await setJSON("phones/" + t.phone, { code, linked: now() });
      return { ok: true, masked: maskPhone(t.phone) };
    }
    const u = await requireUser(b.session);
    u.code = code; delete u._sess; await setJSON("users/" + u.uid, u);
    if (u.phone) await setJSON("phones/" + u.phone, { code, linked: now() });
    return { ok: true };
  },

  async deleteaccount(b) {
    const u = await requireUser(b.session);
    for (const h of u.sessions || []) await del("sessions/" + h);
    if (u.code) {
      for (const k of await listKeys("bfiles/" + u.code + "/")) await del(k);
      await del("backups/" + u.code);
    }
    if (u.phone) await del("phones/" + u.phone);
    for (const k of await listKeys("apps/")) {
      const a = await getJSON(k);
      if (a?.uid === u.uid) {
        for (const d of await listKeys("appdocs/" + a.id + "/")) await del(d);
        await del(k);
      }
    }
    await del("users/" + u.uid);
    return { ok: true };
  },
};

export default handler(async (req, context) => {
  if (req.method === "GET") return json({ ok: true, service: "auth", sms: smsReady() ? "msg91" : env("FIREBASE_PROJECT_ID") ? "firebase" : "", email: false });
  if (req.method !== "POST") return fail("Method not allowed", 405);
  const b = await body(req, 200_000), fn = actions[b.action];
  if (!fn) return fail("Unknown action.", 400);
  if (/^(phonelogin|google|otpcheck|phoneverify|link)$/.test(b.action)) await limit("auth:" + ip(req, context), 40, 10 * 60 * 1000);
  const r = await fn(b, req, context);
  return r instanceof Response ? r : json(r);
});
