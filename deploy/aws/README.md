# Hosting on AWS Lightsail

One small server runs the whole site:

```text
visitor ── HTTPS ──► Caddy (ports 80/443, certificates)
                       ├─► Next.js frontend   127.0.0.1:3000 ──► backend (with the proxy secret)
                       └─► backend            127.0.0.1:10000   (Paystack's webhook only)
backend ──► Neon Postgres (Frankfurt) · Cloudflare R2 · Brevo · Turnstile · Paystack
```

- **Server:** Amazon Lightsail, Ubuntu 24.04, the $12/month plan (2 GB memory, public IPv4) in **Frankfurt** (`eu-central-1`), the same AWS region as the Neon database.
- **Deploys:** every merge to `main` that touches `frontend/`, `backend/` or `deploy/aws/` runs [.github/workflows/aws-deploy.yml](../../.github/workflows/aws-deploy.yml). It runs the checks, builds both halves, uploads one archive and switches to it. If the new release doesn't come up, the server switches back to the previous one by itself.
- **Not on the server:** the database (Neon), files (R2), email (Brevo). Nothing on the server needs a backup except `/etc/mssn/backend.env`, and Render already holds the same values; keep them in a password manager too.

The files here:

| File | What it is |
| --- | --- |
| `setup.sh` | Installs and updates everything on the server. The workflow runs it before every deploy; it only changes what is out of date. |
| `mssn-deploy.sh` | Installed as `mssn-deploy`: switches releases, rolls back, shows status. |
| `mssn-backend.service`, `mssn-frontend.service` | The two systemd services. |
| `Caddyfile.base` | Caddy's settings. `setup.sh` adds one block per host name. |
| `backend.env.example` | Template for `/etc/mssn/backend.env`, the backend's settings. |

## One-time setup

### 1. AWS account

1. Create the account and redeem the ambassador's credits (Billing and Cost Management → Credits). Check two things on the credit: that **Lightsail** is among the services it covers, and its **expiry date**.
2. If AWS put the account on the **Free plan**, upgrade it to the **Paid plan** (Billing → Account plan). A Free-plan account closes itself after 6 months; leftover credits carry over to the Paid plan.
3. Turn on **MFA** for the root user (account menu → Security credentials).
4. Add a **budget alert**: Billing → Budgets → Create budget → Monthly cost budget, e.g. $15, with your email. It only warns; it doesn't stop anything.

### 2. The server

In the [Lightsail console](https://lightsail.aws.amazon.com/):

1. **Create instance.** Region **Frankfurt, zone A**. Platform **Linux/Unix**, blueprint **OS Only → Ubuntu 24.04 LTS**. Plan: the **$12** one with a public IPv4 address (not an "IPv6-only" plan); check that it says 2 GB memory. Name it `mssn-web`. Create.
2. **Static IP.** Networking → Create static IP → attach it to `mssn-web`. Free while attached. Note the address: it is `AWS_HOST` below.
3. **Firewall.** Open `mssn-web` → Networking → IPv4 firewall → Add rule → **HTTPS (443)**. SSH (22) and HTTP (80) are already there; leave them.
4. **SSH key.** Account (top right) → Account → SSH keys → download the **default key for Frankfurt** (a `.pem` file). It is the `AWS_SSH_KEY` secret below. Keep it private.

### 3. A test address

At Namecheap: Domain List → `mssnlautech.org` → Manage → Advanced DNS → Add new record: **A Record**, host `aws`, value the static IP. This gives `https://aws.mssnlautech.org`, so the new server can be tested while the real site stays where it is. Don't change any other record yet.

### 4. GitHub settings

Repository → Settings → Secrets and variables → Actions.

Secret:

- `AWS_SSH_KEY`: the whole content of the `.pem` file.

Variables:

| Name | Value |
| --- | --- |
| `AWS_HOST` | the static IP |
| `AWS_SSH_KNOWN_HOSTS` | the output of `ssh-keyscan -t ed25519 <static IP>` (one line) |
| `AWS_SITE_HOSTS` | `aws.mssnlautech.org` for now |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | the same value as on Netlify (public by design) |
| `NEXT_PUBLIC_FEATURE_MEMBER_PORTAL` | the same value as on Netlify |
| `AWS_DEPLOY_ENABLED` | `true`, last, once everything above is set |

The backend's secrets never go into GitHub.

### 5. First deploy

Actions → **AWS Deploy** → Run workflow. The first run installs everything (a few minutes longer) and is **expected to fail** at "the new release did not come up": the backend has no settings yet.

### 6. The backend's settings

1. Lightsail → `mssn-web` → **Connect using SSH** (opens a terminal in the browser).
2. `sudo nano /etc/mssn/backend.env` and fill in each value from Render (the backend service → Environment). The file explains what to leave out. Save with Ctrl+O, Enter, Ctrl+X.
3. `sudo systemctl restart mssn-backend mssn-frontend`, then `sudo mssn-deploy --status`. Both services should say `active`.
4. Run the workflow once more. This time it should go green.

### 7. Test on the test address

Open `https://aws.mssnlautech.org`: pages, the Dawrah pages, the exam page, press, images.

Signing in and forms will **not** work on the test address. The backend accepts them only from `https://mssnlautech.org`, and so does Turnstile. That is expected. If you want to try them before the switch, add `https://aws.mssnlautech.org` to `TRUSTED_ORIGINS` in `backend.env` (comma-separated) and to the Turnstile widget's hostnames, and remove both after the switch.

## Switch-over

Pick a quiet time: not during an exam, attendance window or event.

1. **A day before (optional):** at Namecheap, set the TTL of the `@` and `www` records to 5 minutes, so the change spreads faster.
2. **Namecheap, Advanced DNS:**
   - `A Record @`: change `75.2.60.5` (Netlify) to the static IP.
   - `CNAME www → mssnlautech.netlify.app`: delete it, and add `A Record www` → the static IP.
   - Leave everything else alone: the email forwarding (MX) records and `event` (the summit site, which is a different Netlify site).
3. **GitHub:** set `AWS_SITE_HOSTS` to `mssnlautech.org www.mssnlautech.org aws.mssnlautech.org`, then Actions → AWS Deploy → Run workflow. Caddy gets the HTTPS certificates for the main domain as soon as the DNS change has reached Let's Encrypt, usually within minutes. While the change spreads, some visitors still reach Netlify. Both copies use the same database, so nothing is lost.
4. **Check:** sign in, open the portal, the Dawrah hub and the exam page on `https://mssnlautech.org`.
5. **Paystack** (only if `PAYSTACK_SECRET_KEY` is set): Paystack dashboard → Settings → API Keys & Webhooks → webhook URL `https://mssnlautech.org/api/payments/paystack/webhook`.
6. **Client-address check:** the forged-header test in [backend/docs/production-checklist.md §6](../../backend/docs/production-checklist.md#6-after-the-first-deploy). On this server: set `LOG_LEVEL=debug` in `backend.env` and restart the backend, run the test, read `sudo journalctl -u mssn-backend | grep "proxy secret accepted"`, then set it back to `info`.

### After a week without problems

- Render: suspend the backend service (Settings → Suspend). Before deleting it, make sure its environment values are saved somewhere safe.
- Netlify: remove `mssnlautech.org` from the main site's domains. Leave the summit site (`event.mssnlautech.org`) alone.
- At Namecheap you can delete the `aws` record. If you do, take `aws.mssnlautech.org` out of `AWS_SITE_HOSTS` first.

## Everyday use

All of these run in the browser terminal (Lightsail → `mssn-web` → Connect using SSH).

| Task | How |
| --- | --- |
| Deploy | Merge to `main`. About 8 minutes. Actions → AWS Deploy shows progress. |
| Redeploy without a change | Actions → AWS Deploy → Run workflow. |
| Database migrations | As before, from a laptop with `npm run db:migrate` in `backend/`, **before** merging code that needs them. |
| Is it up? | `sudo mssn-deploy --status` |
| Go back one release | `sudo mssn-deploy --rollback` (the next merge deploys again as normal) |
| Logs | `sudo journalctl -u mssn-backend -f` or `-u mssn-frontend -f` or `-u caddy -f` (Ctrl+C to stop) |
| Change a backend setting | `sudo nano /etc/mssn/backend.env`, then `sudo systemctl restart mssn-backend` |
| Restart everything | `sudo systemctl restart mssn-backend mssn-frontend` |
| Operating system updates | Automatic every day. If one needs a reboot, the server reboots at 03:00 UTC (04:00 in Nigeria) and is back within about a minute. |
| Update Node.js | Actions → AWS Deploy → Run workflow, tick "Also update Node.js". |

## If something goes wrong

- **The deploy failed:** open the failed run. The "Deploy" step prints the last log lines of both services. The live site is unaffected: the server stayed on (or went back to) the previous release.
- **Site down after a server problem:** Lightsail → `mssn-web` → Reboot. The services and Caddy start by themselves.
- **The server is gone or broken beyond repair:** create a new instance as in step 2, move the static IP to it, update `AWS_SSH_KNOWN_HOSTS`, run the workflow, and fill in `backend.env` again (step 6). Nothing else lives on the server.
