# UniPath World

Study-abroad and India admissions guide (`index.html`) with its own server on Netlify (`netlify/functions`).

The site works without the server. When the functions are deployed, the page detects them and switches the
server features on by itself: sign-in, automatic backup, "Apply through UniPath", application status and the staff
admin panel.

## What the server does

| Function | Purpose |
|---|---|
| `auth` | Sign in with a phone number (Firebase SMS code) or Google; sessions; alert settings; phone-linked backups; account deletion |
| `backup` | Backup and restore of a student's data and vault files under a private recovery code |
| `submit-application` | A signed-in student sends an application to the UniPath team |
| `upload-document` | Students add documents to an application they sent |
| `application-status` | Students check the status the team set |
| `admin-data` | Staff panel: applications, documents, statuses, verified university data |
| `suggest-change` / `verified-data` | Visitors suggest corrections; staff-approved facts shown on the site |
| `system-status` | Staff health check |

Data is stored in **Netlify Blobs** (built into Netlify; nothing to sign up for). Email sign-in is not included yet.

## Setup on Netlify (one time)

1. **Connect this repository** in Netlify: *Add new site → Import an existing project → GitHub → unipath-new-1*.
   Leave the build command empty; the publish directory is `.` (already set in `netlify.toml`).
2. **Firebase phone codes** (sends the SMS codes):
   1. Create a project at <https://console.firebase.google.com>.
   2. *Build → Authentication → Sign-in method*: enable **Phone**.
   3. *Authentication → Settings → Authorized domains*: add your Netlify domain (e.g. `your-site.netlify.app`) and any custom domain.
   4. *Project settings → Your apps → Web app*: copy `apiKey`, `authDomain`, `projectId`, `appId` into the
      `"firebase"` block of `UNIPATH_CONFIG` near the top of `index.html`. These values are public by design.
   5. SMS sending needs the Firebase **Blaze** (pay-as-you-go) plan; check Firebase's current SMS prices.
3. **Netlify environment variables** (*Site configuration → Environment variables*):

   | Variable | Value |
   |---|---|
   | `FIREBASE_PROJECT_ID` | Your Firebase project ID (same as `projectId` above) |
   | `ADMIN_TOKEN` | The staff pass key for the admin panel (at least 8 characters). Never put it in the code: this repository is public. |
   | `GOOGLE_CLIENT_ID` | Optional: your Google sign-in web client ID (the page already has one in `UNIPATH_CONFIG`) |

4. **Redeploy** (*Deploys → Trigger deploy*). Open the site, then *My Centre → Admin*, enter `ADMIN_TOKEN`, and press
   *Check system health* to confirm everything shows Ready.

## Staff admin panel

Open the site's footer link **Staff login** (or `/#centre/admin`) and enter the staff pass key (`ADMIN_TOKEN`).
After 8 wrong pass keys from one device, that device is locked out for 15 minutes.

- **Applications:** every application sent through UniPath, newest first, with how many documents still need checking.
- **View:** the student's full profile, statement of purpose, achievements and every uploaded document.
- **Documents:** *Preview* (PDF, images, text), *Download*, *✓ Verify*, or *✗ Needs re-upload* with a note for the student.
- **Status:** set Received, In review, Needs more information, Submitted to university, Offer received, Waitlisted
  or Rejected, with a message.

Students see the status, the message, how many documents were verified, and which ones to upload again when they tap
*Check status*. Their vault documents (4 MB or smaller each, up to 30) and an application summary are uploaded
automatically when they apply; *Send documents* sends any new ones later.

## Settings in `index.html` (`UNIPATH_CONFIG`)

- `firebase` – Firebase web app settings for SMS codes (see above).
- `requirePhoneVerification` – `true` makes students verify their phone before applying through UniPath.
- `applyEmail` / `applyWhatsApp` – only used when the server is off: where offline applications are sent.
- `googleWebClientId` – Google sign-in.

`site-config.js` sets `backend: "auto"` (recommended), `true` (always on) or `false` (always off).

## Local development

```
npm install
npx netlify dev
```
