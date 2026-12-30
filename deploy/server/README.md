# Hosting on our own server

One small server runs the whole site, and next to it a test copy, [staging](#staging):

```text
visitor ── HTTPS ──► Caddy (ports 80/443, certificates)
   mssnlautech.org     ├─► Next.js frontend   127.0.0.1:3000 ──► backend (with the proxy secret)
                       └─► backend            127.0.0.1:10000   (Paystack's webhook only)
   staging.mssnlautech.org
                       ├─► staging frontend   127.0.0.1:3100 ──► staging backend
                       └─► staging backend    127.0.0.1:10100
backend ──► Neon Postgres (Frankfurt) · Cloudflare R2 · Brevo · Turnstile · Paystack
staging backend ──► its own Neon branch (demo data only); nothing else
```

- **Server:** an Azure virtual machine on the Azure for Students subscription, in Belgium Central. Azure for Students needs no card. See [On Azure for Students (our server)](#on-azure-for-students-our-server). The steps below are written for a DigitalOcean droplet, but nothing here is tied to one provider: any Ubuntu 24.04 x86_64 server works, and the Azure section lists what differs.
- **Deploys:** every merge to `staging` or `main` that touches `frontend/`, `backend/` or `deploy/server/` runs [.github/workflows/server-deploy.yml](../../.github/workflows/server-deploy.yml). It runs the checks, builds both halves, uploads one archive and switches to it. `staging` goes live on staging straight away; `main` waits until an admin approves the run (the `production` environment). If the new release doesn't come up, the server switches back to the previous one by itself. How a change gets from a branch to production: [CONTRIBUTING.md](../../CONTRIBUTING.md).
- **Not on the server:** the database (Neon), files (R2), email (Brevo). Nothing on the server needs a backup except `/etc/mssn/backend.env`, and Render already holds the same values; keep them in a password manager too.

The files here:

| File | What it is |
| --- | --- |
| `setup.sh` | Installs and updates everything on the server. The workflow runs it before every deploy; it only changes what is out of date. |
| `mssn-deploy.sh` | Installed as `mssn-deploy`: switches releases, rolls back, shows status. |
| `mssn-backend.service`, `mssn-frontend.service` | The two systemd services. |
| `mssn-staging-backend.service`, `mssn-staging-frontend.service` | The same for staging: own user, ports and settings, capped so production always wins. |
| `Caddyfile.base` | Caddy's settings. `setup.sh` adds one block per host name, production's and staging's. |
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
| Deploy to staging | Merge a pull request into `staging`. About 8 minutes. Actions → Server Deploy shows progress. |
| Deploy to production | Merge the release pull request (`staging` → `main`), then Actions → Server Deploy → the waiting run → Review deployments → `production` → Approve. Any admin can approve. |
| Redeploy without a change | Actions → Server Deploy → Run workflow, on `main` or `staging`. |
| Database migrations | As before, from a laptop with `npm run db:migrate` in `backend/`, **before** merging code that needs them. |
| Is it up? | `mssn-deploy --status` (staging: `mssn-deploy --staging --status`) |
| Go back one release | `mssn-deploy --rollback` (staging: `mssn-deploy --staging --rollback`); the next merge deploys again as normal |
| Logs | `journalctl -u mssn-backend -f` or `-u mssn-frontend -f` or `-u caddy -f` (Ctrl+C to stop) |
| Change a backend setting | `nano /etc/mssn/backend.env`, then `systemctl restart mssn-backend` |
| Restart everything | `systemctl restart mssn-backend mssn-frontend` |
| Operating system updates | Automatic every day. If one needs a reboot, the server reboots at 03:00 UTC (04:00 in Nigeria) and is back within about a minute. |
| Update Node.js | Actions → Server Deploy → Run workflow, tick "Also update Node.js". |

## Staging

`staging.mssnlautech.org` is a full copy of the site for the team to try changes on before they reach production. The `staging` branch deploys there (see [CONTRIBUTING.md](../../CONTRIBUTING.md)).

- **Demo data only.** It has its own Neon branch (`staging`, made from production's schema with no data in it), its own secrets and its own service user, `mssn-staging`, so it can't read production's settings or database. Every deploy applies the new migrations to it first (`dist/migrate.js`), and the first deploy fills it with the invented demo data (`dist/seed-staging.js`). Production's migrations are still applied by hand.
- **No email.** Emails are written to its log with their links instead of being sent: `journalctl -u mssn-staging-backend | grep "staging: email"` shows a tester's confirmation link.
- **No uploads or payments.** There is no R2 or Paystack on staging, so Golden Ink uploads, the library's files and online payment show as unavailable.
- **Turnstile** uses Cloudflare's always-passes test key, so the check never blocks a tester.
- **Not for search engines.** Every page says `noindex` (the page, robots.txt and an `X-Robots-Tag` header), and a yellow banner says it is a test site.
- **Production comes first.** The staging services get a fifth of the CPU and disk time, are capped at about 400 MB of memory together, and are the first thing stopped if memory runs out.

Sign in at `https://staging.mssnlautech.org/login` as `demo@example.com` (confirmed member, super admin) or `pending@example.com` (waiting for verification). The password is `STAGING_DEMO_PASSWORD` in `/etc/mssn/staging/seed.env`: `sudo cat /etc/mssn/staging/seed.env`. Dawrah lookups: `yourname@gmail.com`, `oneday@gmail.com`.

| Task | How |
| --- | --- |
| Logs | `journalctl -u mssn-staging-backend -f` or `-u mssn-staging-frontend -f` |
| Start again with fresh demo data | Make a new schema-only branch in Neon (below, steps 2–4) and delete the old one. |
| Turn staging off (to free memory) | `sudo systemctl disable --now mssn-staging-backend mssn-staging-frontend`; `enable --now` brings it back. |

### Setting staging up (once)

Staging's database is a Neon **schema-only** branch of production: production's tables, grants and owners, without a single row of its data. It needs a one-time bootstrap, because a schema-only branch has no rows at all, not even the migration history or the roles list.

1. **DNS:** at Namecheap, an `A` record `staging` → the server's IP.
2. **Branch:** Neon → Branches → New branch, from `production`, named `staging`, with **Schema only**. Note its two host names (Connect, with and without "Connection pooling"): `ep-…-pooler.….neon.tech` and `ep-….neon.tech`.
3. **Point staging at it**, on the server: `sudo mssn-deploy --staging --set-database <pooled host> <direct host>`. It writes both URLs with passwords it generates (and keeps them for later branches); nothing is printed.
4. **Bootstrap:** `sudo mssn-deploy --staging --bootstrap-sql <newest migration production has>` (the newest file in `backend/src/db/migrations` on `main`, for example `0023_dawrah_certificate_every_attendee`). Paste what it prints into the Neon SQL Editor **on the `staging` branch** and run it. It gives `mssn_app` and `mssn_migrator` staging's own passwords (only their salted hashes are in it), restores the migration history and the rows migrations insert, and stops without changing anything on a database that has members.
5. **GitHub:** the `staging` branch, and an environment `staging` (deployment branch: `staging` only) with the variables `SERVER_SITE_HOSTS` = `staging.mssnlautech.org`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY` = `1x00000000000000000000AA` (Cloudflare's test key) and `NEXT_PUBLIC_FEATURE_MEMBER_PORTAL` = `true`. The environment `production` allows `main` only and needs an admin's approval.
6. **Deploy:** Actions → Server Deploy → Run workflow on `staging`. The first deploy applies any newer migrations, starts staging and adds the demo data. `mssn-deploy` refuses database URLs that lead to production's database.

## If something goes wrong

- **The deploy failed:** open the failed run. The "Deploy" step prints the last log lines of both services. The live site is unaffected: the server stayed on (or went back to) the previous release. On staging, a failed migration also leaves the old release live.
- **Site down after a server problem:** DigitalOcean → `mssn-web` → Power → Power cycle. The services and Caddy start by themselves.
- **The server is gone or broken beyond repair:** create a new droplet as in step 3 (with the same SSH key), point DNS (or the reserved IP) at it, update `SERVER_HOST` and `SERVER_SSH_KNOWN_HOSTS`, run the workflow, and fill in `backend.env` again (step 7). Nothing else lives on the server.
- **The student credit ends** after a year: the card on the account is charged from then on ($12/month), or move the droplet to another account.

## On Azure for Students (our server)

The server was created on 28 December 2026 in the Azure portal (Virtual machines → Create → Azure virtual machine):

| Setting | Value |
| --- | --- |
| Subscription | Azure for Students |
| Resource group | `mssn-lautech` |
| Virtual machine | `mssn-lautech-web`, Ubuntu Server 24.04 LTS, x64 Gen2, Trusted launch |
| Region | **Belgium Central**. The size below wasn't available in Germany West Central, West Europe or North Europe. |
| Size | **Standard_B2ats_v2**: 2 vCPUs, **1 GB memory**. `setup.sh` adds 2 GB of swap and turns off four stock Ubuntu services the server never uses (ModemManager, multipathd, fwupd, udisks2; about 60 MB). The site is built on GitHub, so the server only runs it. |
| Disk | 64 GiB Premium SSD, deleted with the VM |
| Login | user `azureuser`, SSH key pair `mssn-lautech-deploy` (Azure kept only the public half) |
| Inbound ports | 22, 80, 443 |
| Other | Not Spot, auto-shutdown off, backup off. The public IP and network card are deleted with the VM. |

How it differs from the DigitalOcean steps above:

- **Steps 1–3:** replaced by creating the VM above. Under "SSH public key source", choose **Generate new key pair**. The private key downloads once, as `mssn-lautech-deploy.pem`; keep a copy in a password manager. You don't need to make your own key as in step 2.
- **Static IP:** the public IP is the Standard kind, which is always static. It's on the VM's Overview page.
- **GitHub settings (step 5):** `SERVER_SSH_USER` is `azureuser`. `SERVER_SSH_KEY` is the whole content of `mssn-lautech-deploy.pem`. The workflow uses `sudo`, which `azureuser` can use without a password.
- **A terminal on the server:** Azure has no free root console like DigitalOcean's. From a laptop that holds the key: `ssh -i ~/.ssh/mssn-lautech-deploy.pem azureuser@<IP>`. Then put `sudo` in front of the commands in this guide, e.g. `sudo nano /etc/mssn/backend.env` or `sudo systemctl restart mssn-backend`. Without the key, use the portal: VM → Operations → **Run command** → RunShellScript, which runs a command as root.
- **Lost key, or a new laptop:**
  1. On the laptop: `ssh-keygen -t ed25519 -f ~/.ssh/mssn-lautech-2`.
  2. In the portal: VM → Help → **Reset password** → *Reset SSH public key*, username `azureuser`, paste the content of `~/.ssh/mssn-lautech-2.pub`.
  3. After the next deploy, check it still logs in. If it doesn't, put the new private key in `SERVER_SSH_KEY`.
- **Restart the server:** VM → Restart.
- **Money:**
  - The subscription has a yearly credit and needs no card. When the credit runs out, Azure stops the VM instead of charging, so the site goes down.
  - A budget called `mssn-monthly` ($10, alerts at 50% and 90%) emails a warning. Subscriptions → Azure for Students → Cost analysis shows the real charge.
  - Renew Azure for Students each year while the account holder is a student. Before they graduate, move the server to another account.
- **Not one person's server:** resource group `mssn-lautech` → Access control (IAM) → Add role assignment → Owner gives a second officer access.

## On AWS Lightsail instead

The same files work on Lightsail. The differences:

- Create the instance in **Frankfurt**, blueprint **OS Only → Ubuntu 24.04 LTS**, the $12 plan with a public IPv4 address. Attach a static IP, and in the instance's IPv4 firewall add **HTTPS (443)**.
- The login user is `ubuntu`: set `SERVER_SSH_USER` to `ubuntu`. Either add `mssn-deploy.pub` to the instance, or use Lightsail's default Frankfurt key (Account → SSH keys) as `SERVER_SSH_KEY`.
- Use Lightsail's browser terminal ("Connect using SSH"), which logs in as `ubuntu`, so put `sudo` in front of the commands above.
