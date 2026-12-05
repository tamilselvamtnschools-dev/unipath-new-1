// Students add documents (from their vault or portfolio) to an application they sent.
import { handler, body, json, fail, getJSON, setJSON, now, hash, safeEqual } from "../lib/util.mjs";
import { randomBytes } from "node:crypto";

const MAX_B64 = 5_600_000, MAX_DOCS = 40, OK = /\.(pdf|png|jpe?g|webp|docx?|txt)$/i;
export default handler(async (req) => {
  if (req.method !== "POST") return fail("Method not allowed", 405);
  const b = await body(req), id = String(b.id || "").replace(/[^\w-]/g, "");
  const a = id && (await getJSON("apps/" + id));
  if (!a || !safeEqual(hash(b.token || ""), a.tokenHash)) return fail("Application not found.", 404);
  const name = String(b.name || "document").replace(/[\\/:*?"<>|]+/g, " ").slice(0, 120);
  if (typeof b.data !== "string" || !b.data) return fail("Missing file.");
  if (b.data.length > MAX_B64) return fail("Files must be 4 MB or smaller.", 413);
  if (!OK.test(name)) return fail("Use PDF, image, Word or text files.");
  if ((a.docs || []).length >= MAX_DOCS) return fail("An application can hold up to " + MAX_DOCS + " documents.", 413);
  const key = Date.now().toString(36) + randomBytes(3).toString("hex");
  await setJSON("appdocs/" + id + "/" + key, { name, data: b.data });
  a.docs = [...(a.docs || []), { key, name, size: Math.floor(b.data.length * 0.75), at: now(), state: "pending" }];
  a.updatedAt = now();
  await setJSON("apps/" + id, a);
  return json({ ok: true, docs: a.docs.length });
});
