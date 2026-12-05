// Backup and restore under a private recovery code: the student's saved data plus vault files.
import { handler, body, json, fail, getJSON, setJSON, del, listKeys, now, recoveryCode, cleanCode, validCode, limit, ip } from "../lib/util.mjs";

const MAX_STATE = 3_000_000, MAX_FILE_B64 = 5_600_000, MAX_FILES = 40;
async function get(code) {
  const c = cleanCode(code);
  if (!validCode(c)) throw Object.assign(new Error("That recovery code is not valid."), { status: 400 });
  const b = await getJSON("backups/" + c);
  if (!b) throw Object.assign(new Error("No backup was found for that code."), { status: 404 });
  return [c, b];
}

const actions = {
  async save(b) {
    if (typeof b.state !== "string" || b.state.length > MAX_STATE) return fail("Your data is too large to back up.", 413);
    let c = cleanCode(b.code), rec = validCode(c) ? await getJSON("backups/" + c) : null;
    if (!rec) { c = recoveryCode(); rec = { created: now(), files: [] }; }
    rec.state = b.state; rec.updated = now();
    await setJSON("backups/" + c, rec);
    return { code: c, updated: rec.updated };
  },
  async load(b) { const [, r] = await get(b.code); return { state: r.state || "{}", updated: r.updated }; },
  async files(b) { const [, r] = await get(b.code); return { files: r.files || [] }; },
  async putfile(b) {
    const [c, r] = await get(b.code), id = String(b.id || "").replace(/[^\w-]/g, "").slice(0, 40);
    if (!id || typeof b.data !== "string") return fail("Missing file.");
    if (b.data.length > MAX_FILE_B64) return fail("Files must be 4 MB or smaller.", 413);
    r.files = (r.files || []).filter((f) => f.id !== id);
    if (r.files.length >= MAX_FILES) return fail("A backup can hold up to " + MAX_FILES + " files.", 413);
    const meta = { id, name: String(b.name || "file").slice(0, 120), tag: String(b.tag || "").slice(0, 60), type: String(b.type || "").slice(0, 80), size: Math.floor(b.data.length * 0.75), added: b.added || now() };
    await setJSON("bfiles/" + c + "/" + id, { ...meta, data: b.data });
    r.files.push(meta); r.updated = now();
    await setJSON("backups/" + c, r);
    return { ok: true };
  },
  async getfile(b) {
    const [c] = await get(b.code), id = String(b.id || "").replace(/[^\w-]/g, "");
    const f = await getJSON("bfiles/" + c + "/" + id);
    return f ? { data: f.data, name: f.name, type: f.type } : fail("File not found.", 404);
  },
  async remove(b) {
    const [c] = await get(b.code);
    for (const k of await listKeys("bfiles/" + c + "/")) await del(k);
    await del("backups/" + c);
    return { ok: true };
  },
};

export default handler(async (req, context) => {
  if (req.method === "GET") return json({ ok: true, service: "backup" });
  if (req.method !== "POST") return fail("Method not allowed", 405);
  const b = await body(req), fn = actions[b.action];
  if (!fn) return fail("Unknown action.");
  // Slow down anyone guessing recovery codes.
  if (b.action === "load" || b.action === "files" || b.action === "getfile") await limit("bk:" + ip(req, context), 200, 10 * 60 * 1000);
  const r = await fn(b);
  return r instanceof Response ? r : json(r);
});
