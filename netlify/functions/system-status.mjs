// Staff health check: which settings are present and how much data is stored. Needs the admin token.
import { handler, json, env, requireAdmin, listKeys, getJSON } from "../lib/util.mjs";

const VARS = ["ADMIN_TOKEN", "MSG91_AUTHKEY", "MSG91_TEMPLATE_ID", "FIREBASE_PROJECT_ID", "GOOGLE_CLIENT_ID", "SITE_URL", "RESEND_API_KEY", "MAIL_FROM", "WHATSAPP_TOKEN", "WHATSAPP_PHONE_ID", "WHATSAPP_TEMPLATE", "WHATSAPP_OTP_TEMPLATE", "SERPAPI_API_KEY", "ANTHROPIC_API_KEY", "CRON_SECRET"];

export default handler(async (req, context) => {
  await requireAdmin(req, context);
  const e = {};
  for (const v of VARS) e[v] = !!env(v);
  const [apps, users, backups] = await Promise.all([listKeys("apps/"), listKeys("users/"), listKeys("backups/")]);
  const daily = (await getJSON("admin/daily")) || {};
  return json({
    ok: true, env: e,
    counts: { applications: apps.length, accounts: users.length, backups: backups.length },
    dailyCheck: { lastRunAt: daily.lastRunAt || null },
    autoUpdate: { lastRunAt: null, universities: 0, errors: [] },
  });
});
