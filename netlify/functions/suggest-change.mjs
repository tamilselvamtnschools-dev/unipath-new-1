// Visitors suggest a correction (fee, deadline…) with an official source link; staff review it in the admin panel.
import { handler, body, json, fail, getJSON, setJSON, now, limit, ip } from "../lib/util.mjs";
import { randomBytes } from "node:crypto";

export default handler(async (req, context) => {
  if (req.method !== "POST") return fail("Method not allowed", 405);
  await limit("sug:" + ip(req, context), 20, 3600 * 1000);
  const b = await body(req, 20_000), dom = String(b.domain || "").toLowerCase().slice(0, 120), field = String(b.field || "").slice(0, 40), value = String(b.value || "").trim().slice(0, 1000), src = String(b.sourceUrl || "").trim().slice(0, 500);
  if (!dom || !field || !value) return fail("Enter the correct value.");
  if (!/^https:\/\//i.test(src)) return fail("Add an official source link starting with https://");
  const P = (await getJSON("admin/proposals")) || [];
  if (P.filter((p) => p.state === "pending").length > 500) return fail("Too many suggestions are waiting for review. Please try later.", 429);
  P.push({ id: randomBytes(6).toString("hex"), domain: dom, field, value, sourceUrl: src, at: now(), state: "pending" });
  await setJSON("admin/proposals", P);
  return json({ ok: true });
});
