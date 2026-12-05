// Staff panel (My Centre > Admin): student applications and verified university data.
// Every request needs "Authorization: Bearer <ADMIN_TOKEN>".
import { handler, body, json, fail, getJSON, setJSON, del, listKeys, now, requireAdmin } from "../lib/util.mjs";

const AST = ["Received", "In review", "Needs more information", "Submitted to university", "Offer received", "Waitlisted", "Rejected"];
const str = (v, n = 500) => String(v ?? "").slice(0, n);

async function log(action, domain = "", field = "") {
  const L = (await getJSON("admin/log")) || [];
  L.unshift({ at: now(), action, domain, field });
  await setJSON("admin/log", L.slice(0, 100));
}
async function all() {
  const apps = [];
  for (const k of await listKeys("apps/")) {
    const a = await getJSON(k);
    if (a) {
      const D = a.docs || [], ok = D.filter((d) => d.state === "verified").length, bad = D.filter((d) => d.state === "reupload").length, todo = D.length - ok - bad;
      apps.push({ id: a.id, name: a.name, email: a.email, phone: a.phone, key: a.key, status: a.status, message: a.message || "", created: a.created,
        docs: D.length ? D.length + (ok ? " · " + ok + " ✓" : "") + (bad ? " · " + bad + " to redo" : "") + (todo ? " · " + todo + " to check" : "") : "0", docsToCheck: todo });
    }
  }
  apps.sort((x, y) => String(y.created).localeCompare(String(x.created)));
  const proposals = ((await getJSON("admin/proposals")) || []).filter((p) => p.state === "pending");
  return { applications: apps.slice(0, 500), proposals, verified: (await getJSON("admin/verified")) || {}, log: (await getJSON("admin/log")) || [] };
}

const actions = {
  async appstatus(b) {
    const a = await getJSON("apps/" + str(b.id, 40).replace(/[^\w-]/g, ""));
    if (!a) return fail("Application not found.", 404);
    if (!AST.includes(b.status)) return fail("Unknown status.");
    a.status = b.status; a.message = str(b.message, 1000); a.updatedAt = now();
    await setJSON("apps/" + a.id, a); await log("status: " + a.status, a.id);
    return all();
  },
  async appget(b) {
    const a = await getJSON("apps/" + str(b.id, 40).replace(/[^\w-]/g, ""));
    if (!a) return fail("Application not found.", 404);
    const { tokenHash, ...rest } = a;
    return { application: rest };
  },
  async getdoc(b) {
    const id = str(b.id, 40).replace(/[^\w-]/g, ""), dk = str(b.docKey, 40).replace(/[^\w-]/g, "");
    const d = await getJSON("appdocs/" + id + "/" + dk);
    return d ? { name: d.name, data: d.data } : fail("Document not found.", 404);
  },
  async save(b) {
    const dom = str(b.domain, 120).toLowerCase();
    if (!dom) return fail("Choose an institution.");
    const V = (await getJSON("admin/verified")) || {}, f = b.fields || {}, rec = { ...(V[dom] || {}) };
    for (const k of Object.keys(f)) { const v = str(f[k], 2000).trim(); if (v) rec[k] = v; else delete rec[k]; }
    rec.source = str(b.source, 500) || rec.source || ""; rec.verifiedOn = now().slice(0, 10);
    V[dom] = rec; await setJSON("admin/verified", V); await log("verified", dom, Object.keys(f).join(","));
    return all();
  },
  async remove(b) {
    const V = (await getJSON("admin/verified")) || {}, dom = str(b.domain, 120);
    delete V[dom]; await setJSON("admin/verified", V); await log("removed", dom);
    return all();
  },
  async approve(b) {
    const P = (await getJSON("admin/proposals")) || [], p = P.find((x) => x.id === b.id);
    if (!p) return fail("Suggestion not found.", 404);
    const V = (await getJSON("admin/verified")) || {};
    V[p.domain] = { ...(V[p.domain] || {}), [p.field]: p.value, source: p.sourceUrl, verifiedOn: now().slice(0, 10) };
    for (const x of P) if (x.domain === p.domain && x.field === p.field && x.state === "pending") x.state = x.id === p.id ? "approved" : "superseded";
    await setJSON("admin/verified", V); await setJSON("admin/proposals", P); await log("approved", p.domain, p.field);
    return all();
  },
  async reject(b) {
    const P = (await getJSON("admin/proposals")) || [], p = P.find((x) => x.id === b.id);
    if (p) { p.state = "rejected"; await setJSON("admin/proposals", P); await log("rejected", p.domain, p.field); }
    return all();
  },
  // Verify one document: state "verified", "reupload" (student must send it again, with a note) or "pending".
  async docstatus(b) {
    const a = await getJSON("apps/" + str(b.id, 40).replace(/[^\w-]/g, ""));
    if (!a) return fail("Application not found.", 404);
    const d = (a.docs || []).find((x) => x.key === b.docKey);
    if (!d) return fail("Document not found.", 404);
    if (!["verified", "reupload", "pending"].includes(b.state)) return fail("Unknown document state.");
    d.state = b.state; d.note = b.state === "reupload" ? str(b.note, 300) : ""; d.checkedAt = now();
    a.updatedAt = now(); await setJSON("apps/" + a.id, a); await log("document " + b.state, a.id, d.name);
    const { tokenHash, ...rest } = a;
    return { application: rest };
  },
  async delapp(b) {
    const id = str(b.id, 40).replace(/[^\w-]/g, "");
    for (const k of await listKeys("appdocs/" + id + "/")) await del(k);
    await del("apps/" + id); await log("deleted application", id);
    return all();
  },
};

export default handler(async (req, context) => {
  await requireAdmin(req, context);
  if (req.method === "GET") return json(await all());
  if (req.method !== "POST") return fail("Method not allowed", 405);
  const b = await body(req, 100_000), fn = actions[b.action];
  if (!fn) return fail("Unknown action.");
  const r = await fn(b);
  return r instanceof Response ? r : json(r);
});
