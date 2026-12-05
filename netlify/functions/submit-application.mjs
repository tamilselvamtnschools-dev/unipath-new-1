// "Apply through UniPath": a signed-in student sends their application to the UniPath team.
import { handler, body, json, fail, setJSON, now, token, hash, requireUser, limit, normPhone } from "../lib/util.mjs";
import { randomBytes } from "node:crypto";

const str = (v, n = 4000) => String(v ?? "").slice(0, n);
function cleanProfile(p = {}) {
  const keep = ["name", "email", "phone", "nat", "school", "degree", "year", "grade", "tests", "ref1", "ref2"];
  const o = {};
  for (const k of keep) if (p[k] != null) o[k] = str(p[k], 300);
  o.sop = str(p.sop, 20000); o.ach = str(p.ach, 8000); o.consent = !!p.consent;
  if (p.port) o.port = { about: str(p.port.about, 4000), items: (p.port.items || []).slice(0, 30).map((x) => ({ title: str(x.title, 200), year: str(x.year, 20), link: str(x.link, 400), desc: str(x.desc, 2000) })) };
  return o;
}

export default handler(async (req) => {
  if (req.method === "GET") return json({ ok: true, service: "submit-application" });
  if (req.method !== "POST") return fail("Method not allowed", 405);
  const b = await body(req, 500_000), u = await requireUser(b.session);
  const profile = cleanProfile(b.profile);
  if (!profile.consent) return fail("Please tick the consent box in your application profile first.");
  if (!profile.name?.trim()) return fail("Please add your full name to your application profile.");
  const phone = normPhone(profile.phone);
  if (!phone || phone !== u.vphone) return fail("Verify your application phone number by SMS before sending.");
  profile.phone = profile.phoneVerified = phone;
  const key = str(b.key, 300);
  if (!key) return fail("Choose a university first.");
  await limit("apply:" + u.uid, 30, 24 * 3600 * 1000);
  const d = new Date().toISOString().slice(2, 10).replace(/-/g, "");
  const id = "UP-" + d + "-" + randomBytes(3).toString("hex").toUpperCase(), t = token(16);
  const a = b.application || {};
  await setJSON("apps/" + id, {
    id, tokenHash: hash(t), key, uid: u.uid,
    name: profile.name, email: profile.email || u.email || "", phone,
    profile, application: { stage: a.stage, docs: a.docs || {}, extra: (a.extra || []).slice(0, 30), note: str(a.note, 2000), fee: a.fee || null },
    status: "Received", message: "", docs: [], created: now(), updatedAt: now(),
  });
  return json({ id, token: t });
});
