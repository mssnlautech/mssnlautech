# Hosting on our own server (DigitalOcean)

One small server runs the whole site:

```text
visitor ── HTTPS ──► Caddy (ports 80/443, certificates)
                       ├─► Next.js frontend   127.0.0.1:3000 ──► backend (with the proxy secret)
                       └─► backend            127.0.0.1:10000   (Paystack's webhook only)
backend ──► Neon Postgres (Frankfurt) · Cloudflare R2 · Brevo · Turnstile · Paystack
```

- **Server:** a DigitalOcean droplet, Ubuntu 24.04, the $12/month Basic plan (2 GB memory, 1 CPU), in **Frankfurt** (`FRA1`), the same city as the Neon database. The GitHub Student Developer Pack's DigitalOcean credit pays for it for a year. Nothing here is DigitalOcean-specific: any Ubuntu 24.04 x86_64 server works (see [On AWS Lightsail instead](#on-aws-lightsail-instead)).
- **Deploys:** every merge to `main` that touches `frontend/`, `backend/` or `deploy/server/` runs [.github/workflows/server-deploy.yml](../../.github/workflows/server-deploy.yml). It runs the checks, builds both halves, uploads one archive and switches to it. If the new release doesn't come up, the server switches back to the previous one by itself.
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

### 1. DigitalOcean account with the student credit

1. A student member applies for the [GitHub Student Developer Pack](https://education.github.com/pack) with their GitHub account (school email or proof of enrolment). GitHub's review can take a few days.
2. From the pack's DigitalOcean offer, create the DigitalOcean account and add a **card or PayPal** (DigitalOcean requires one; with PayPal it is a $5 prepayment). The credit (currently listed as $200 for one year) then shows under Billing. The card is only charged once the credit is used up or has expired.
3. Turn on **two-factor authentication** (Settings → Security).
4. So the site doesn't depend on one person: create a **team** and invite at least one other officer.
5. Add a **billing alert** (Billing → Billing alerts), e.g. $15. It only warns.

### 2. A deploy key

On a laptop, make a key pair just for deploys (no passphrase, so GitHub can use it):

```sh
ssh-keygen -t ed25519 -N "" -C "mssnlautech deploy" -f mssn-deploy
```

This makes `mssn-deploy` (private: it goes into GitHub, nowhere else) and `mssn-deploy.pub` (public: it goes into DigitalOcean).

### 3. The droplet

DigitalOcean → Create → Droplets:

1. Region **Frankfurt** (FRA1). Image **Ubuntu 24.04 (LTS) x64**.
2. Size: **Basic → Regular → $12/month** (2 GB / 1 CPU).
3. Authentication: **SSH key** → New SSH key → paste the content of `mssn-deploy.pub`.
4. Hostname `mssn-web`. Create, and note its **IPv4 address**: it is `SERVER_HOST` below.
5. Firewall (free): Networking → Firewalls → Create firewall. Inbound rules: **SSH, HTTP, HTTPS**. Apply it to `mssn-web`.
6. Optional: Networking → Reserved IPs → assign one to `mssn-web` (free while assigned), and use that address instead. Then the address survives even if the droplet is ever replaced.

### 4. A test address

At Namecheap: Domain List → `mssnlautech.org` → Manage → Advanced DNS → Add new record: **A Record**, host `new`, value the droplet's IP. This gives `https://new.mssnlautech.org`, so the server can be tested while the real site stays where it is. Don't change any other record yet.

### 5. GitHub settings

Repository → Settings → Secrets and variables → Actions.

Secret:

- `SERVER_SSH_KEY`: the whole content of the private key file `mssn-deploy`.

Variables:

| Name | Value |
| --- | --- |
| `SERVER_HOST` | the droplet's IP |
| `SERVER_SSH_USER` | `root` |
| `SERVER_SSH_KNOWN_HOSTS` | the output of `ssh-keyscan -t ed25519 <droplet IP>` (one line) |
| `SERVER_SITE_HOSTS` | `new.mssnlautech.org` for now |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | the same value as on Netlify (public by design) |
| `NEXT_PUBLIC_FEATURE_MEMBER_PORTAL` | the same value as on Netlify |
| `SERVER_DEPLOY_ENABLED` | `true`, last, once everything above is set |

The backend's secrets never go into GitHub.

### 6. First deploy

Actions → **Server Deploy** → Run workflow. The first run installs everything (a few minutes longer) and is **expected to fail** at "the new release did not come up": the backend has no settings yet.

### 7. The backend's settings

1. DigitalOcean → `mssn-web` → **Access → Launch Droplet Console** (a terminal in the browser).
2. `nano /etc/mssn/backend.env` and fill in each value from Render (the backend service → Environment). The file explains what to leave out. Save with Ctrl+O, Enter, Ctrl+X.
3. `systemctl restart mssn-backend mssn-frontend`, then `mssn-deploy --status`. Both services should say `active`.
4. Run the workflow once more. This time it should go green.

(The console logs in as `root`, so the commands in this guide need no `sudo` there. On a server where you log in as another user, put `sudo` in front.)

### 8. Test on the test address

Open `https://new.mssnlautech.org`: pages, the Dawrah pages, the exam page, press, images.

Signing in and forms will **not** work on the test address. The backend accepts them only from `https://mssnlautech.org`, and so does Turnstile. That is expected. If you want to try them before the switch, add `https://new.mssnlautech.org` to `TRUSTED_ORIGINS` in `backend.env` (comma-separated) and to the Turnstile widget's hostnames, and remove both after the switch.

## Switch-over

Pick a quiet time: not during an exam, attendance window or event.

1. **A day before (optional):** at Namecheap, set the TTL of the `@` and `www` records to 5 minutes, so the change spreads faster.
2. **Namecheap, Advanced DNS:**
   - `A Record @`: change `75.2.60.5` (Netlify) to the droplet's IP.
   - `CNAME www → mssnlautech.netlify.app`: delete it, and add `A Record www` → the droplet's IP.
   - Leave everything else alone: the email forwarding (MX) records and `event` (the summit site, which is a different Netlify site).
3. **GitHub:** set `SERVER_SITE_HOSTS` to `mssnlautech.org www.mssnlautech.org new.mssnlautech.org`, then Actions → Server Deploy → Run workflow. Caddy gets the HTTPS certificates for the main domain as soon as the DNS change has reached Let's Encrypt, usually within minutes. While the change spreads, some visitors still reach Netlify. Both copies use the same database, so nothing is lost.
4. **Check:** sign in, open the portal, the Dawrah hub and the exam page on `https://mssnlautech.org`.
5. **Paystack** (only if `PAYSTACK_SECRET_KEY` is set): Paystack dashboard → Settings → API Keys & Webhooks → webhook URL `https://mssnlautech.org/api/payments/paystack/webhook`.
6. **Client-address check:** the forged-header test in [backend/docs/production-checklist.md §6](../../backend/docs/production-checklist.md#6-after-the-first-deploy). On this server: set `LOG_LEVEL=debug` in `backend.env` and restart the backend, run the test, read `journalctl -u mssn-backend | grep "proxy secret accepted"`, then set it back to `info`.

### After a week without problems

- Render: suspend the backend service (Settings → Suspend). Before deleting it, make sure its environment values are saved somewhere safe.
- Netlify: remove `mssnlautech.org` from the main site's domains. Leave the summit site (`event.mssnlautech.org`) alone.
- At Namecheap you can delete the `new` record. If you do, take `new.mssnlautech.org` out of `SERVER_SITE_HOSTS` first.

## Everyday use

All of these run in the droplet console (DigitalOcean → `mssn-web` → Access → Launch Droplet Console).

| Task | How |
| --- | --- |
| Deploy | Merge to `main`. About 8 minutes. Actions → Server Deploy shows progress. |
| Redeploy without a change | Actions → Server Deploy → Run workflow. |
| Database migrations | As before, from a laptop with `npm run db:migrate` in `backend/`, **before** merging code that needs them. |
| Is it up? | `mssn-deploy --status` |
| Go back one release | `mssn-deploy --rollback` (the next merge deploys again as normal) |
| Logs | `journalctl -u mssn-backend -f` or `-u mssn-frontend -f` or `-u caddy -f` (Ctrl+C to stop) |
| Change a backend setting | `nano /etc/mssn/backend.env`, then `systemctl restart mssn-backend` |
| Restart everything | `systemctl restart mssn-backend mssn-frontend` |
| Operating system updates | Automatic every day. If one needs a reboot, the server reboots at 03:00 UTC (04:00 in Nigeria) and is back within about a minute. |
| Update Node.js | Actions → Server Deploy → Run workflow, tick "Also update Node.js". |

## If something goes wrong

- **The deploy failed:** open the failed run. The "Deploy" step prints the last log lines of both services. The live site is unaffected: the server stayed on (or went back to) the previous release.
- **Site down after a server problem:** DigitalOcean → `mssn-web` → Power → Power cycle. The services and Caddy start by themselves.
- **The server is gone or broken beyond repair:** create a new droplet as in step 3 (with the same SSH key), point DNS (or the reserved IP) at it, update `SERVER_HOST` and `SERVER_SSH_KNOWN_HOSTS`, run the workflow, and fill in `backend.env` again (step 7). Nothing else lives on the server.
- **The student credit ends** after a year: the card on the account is charged from then on ($12/month), or move the droplet to another account.

## On AWS Lightsail instead

The same files work on Lightsail. The differences:

- Create the instance in **Frankfurt**, blueprint **OS Only → Ubuntu 24.04 LTS**, the $12 plan with a public IPv4 address. Attach a static IP, and in the instance's IPv4 firewall add **HTTPS (443)**.
- The login user is `ubuntu`: set `SERVER_SSH_USER` to `ubuntu`. Either add `mssn-deploy.pub` to the instance, or use Lightsail's default Frankfurt key (Account → SSH keys) as `SERVER_SSH_KEY`.
- Use Lightsail's browser terminal ("Connect using SSH"), which logs in as `ubuntu`, so put `sudo` in front of the commands above.
