// Public: university facts the UniPath team has checked against official sources.
import { handler, json, getJSON } from "../lib/util.mjs";

export default handler(async () => json({ institutions: (await getJSON("admin/verified")) || {} }, 200, { "Cache-Control": "public, max-age=300" }));
