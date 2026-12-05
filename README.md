# UniPath World

Study-abroad and India admissions guide (`unipath/index.html`) with its own server on Netlify (`netlify/functions`).

The site works without the server. When the functions are deployed, the page detects them and switches the
server features on by itself: sign-in, automatic backup, "Apply through UniPath", application status and the staff
admin panel.

## What the server does

| Function | Purpose |
|---|---|
| `auth` | Sign in with a phone number (SMS code via MSG91) or Google; sessions; alert settings; phone-linked backups; account deletion |
| `backup` | Backup and restore of a student's data and vault files under a private recovery code |
| `submit-application` | A signed-in student with an SMS-verified mobile number sends an application to the UniPath team |
| `upload-document` | Students add documents to an application they sent |
| `application-status` | Students check the status the team set |
| `admin-data` | Staff panel: applications, documents, statuses, verified university data |
| `suggest-change` / `verified-data` | Visitors suggest corrections; staff-approved facts shown on the site |
| `system-status` | Staff health check |

Data is stored in **Netlify Blobs** (built into Netlify; nothing to sign up for). Email sign-in is not included yet.

## Setup on Netlify (one time)

1. **Connect this repository** in Netlify: *Add new site → Import an existing project → GitHub → unipath-new-1*.
   Leave the build command empty and publish `unipath` (already set in `netlify.toml`). This folder contains
   the static site as-is; the Netlify Functions remain outside it and deploy separately.
2. **MSG91 (sends the SMS codes)** at <https://msg91.com>:
   1. Sign up and complete **DLT registration** for India (business details, sender ID / header and an OTP
      message template). MSG91 guides you through it; approval can take a day or two.
   2. Create an **OTP template** whose text contains `##OTP##` (for example
      `##OTP## is your UniPath verification code. It is valid for 10 minutes.`), linked to your approved DLT template.
      Copy its **template ID**.
   3. Create an **Auth key** (API → Auth key). Turn **IP security off** for this key (or whitelist Netlify's
      addresses): Netlify's servers do not have fixed IP addresses, so requests would otherwise be blocked.
   4. Add SMS credit (or use MSG91's startup credits if you qualify).
3. **Netlify environment variables** (*Site configuration → Environment variables*):

   | Variable | Value |
   |---|---|
   | `MSG91_AUTHKEY` | Your MSG91 auth key |
   | `MSG91_TEMPLATE_ID` | Your MSG91 OTP template ID |
   | `ADMIN_TOKEN` | The staff pass key for the admin panel (at least 8 characters). Never put it in the code: this repository is public. |
   | `GOOGLE_CLIENT_ID` | Optional override for the Google web client ID. If set, it must match `googleWebClientId` in `UNIPATH_CONFIG`. |

4. **Redeploy** (*Deploys → Trigger deploy*). Open the site, then *My Centre → Admin*, enter `ADMIN_TOKEN`, and press
   *Check system health* to confirm everything shows Ready.

## Staff admin panel

Open the site's footer link **Staff login** (or `/#centre/admin`) and enter the staff pass key (`ADMIN_TOKEN`).
After 8 wrong pass keys from one IP address, that address is locked out for 15 minutes. Reloading the page requires signing in again.

- **Applications:** every application sent through UniPath, newest first, with how many documents still need checking.
- **View:** the student's full profile, statement of purpose, achievements and every uploaded document.
- **Documents:** *Preview* (PDF, images, text), *Download*, *✓ Verify*, or *✗ Needs re-upload* with a note for the student.
- **Status:** set Received, In review, Needs more information, Submitted to university, Offer received, Waitlisted
  or Rejected, with a message.

Students see the status, the message, how many documents were verified, and which ones to upload again when they tap
*Check status*. Their vault documents (4 MB or smaller each, up to 30) and an application summary are uploaded
automatically when they apply; *Send documents* sends any new ones later.

## Settings in `unipath/index.html` (`UNIPATH_CONFIG`)

- `firebase` – optional fallback only (Firebase phone codes when the server is off). Leave empty when using MSG91.
- `requirePhoneVerification` – controls SMS verification in offline mode if Firebase is configured. Applications sent through the server always require a verified mobile number.
- `applyEmail` / `applyWhatsApp` – only used when the server is off: where offline applications are sent.
- `googleWebClientId` – Google sign-in.

`unipath/site-config.js` sets `backend: "auto"` (recommended), `true` (always on) or `false` (always off).

## Google sign-in setup

**Continue with Google** is available on the welcome screen and in **My Centre → Account** when the UniPath server is connected. Guests can still use **Enter UniPath** without an account. Google sign-in does not replace the mobile verification required to submit an application.

In Google Cloud, the web OAuth client must list the site's origin under **Authorized JavaScript origins**. Use `https://connectunipath.netlify.app` for production; testing on a different origin requires that origin to be authorized separately. If Google shows an origin mismatch, check this list and make sure the browser and server use the same web client ID. Leave `googleWebClientId` empty to hide Google sign-in.

## Local development

```
npm install
npx netlify dev
```
