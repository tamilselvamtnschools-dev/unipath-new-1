// A student checks the status the UniPath team set on their application.
import { handler, json, fail, getJSON, hash, safeEqual } from "../lib/util.mjs";

export default handler(async (req) => {
  const u = new URL(req.url), id = (u.searchParams.get("id") || "").replace(/[^\w-]/g, ""), t = u.searchParams.get("token") || "";
  const a = id && (await getJSON("apps/" + id));
  if (!a || !safeEqual(hash(t), a.tokenHash)) return fail("Application not found.", 404);
  return json({ id: a.id, status: a.status, message: a.message || "", updatedAt: a.updatedAt, docs: (a.docs || []).map((d) => ({ name: d.name, size: d.size, at: d.at, state: d.state || "pending", note: d.note || "" })) });
});
