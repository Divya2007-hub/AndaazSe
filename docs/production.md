# Deploy Andaaz Se on a single EC2 host

This deployment keeps the existing SQLite design. Use one Linux x86-64 EC2 host, one API process and one persistent Docker volume. Caddy terminates HTTPS and proxies HTTP and WebSockets. The app does not need a developer laptop, client AWS credentials or a local Ollama service. These commands are instructions for the operator. Running them on AWS can incur charges.

## Monthly budget before provisioning

For a single Linux On-Demand host in US East (N. Virginia), assume 730 hours per month. These are planning estimates in USD before tax or credits, not a spending cap.

| Item | Calculation | Monthly estimate |
| --- | --- | ---: |
| [EC2 t3.medium](https://aws.amazon.com/ec2/instance-types/t3/) | 730 hours × $0.0416 | $30.37 |
| [gp3 disk](https://aws.amazon.com/ebs/pricing/) | 30 GiB × $0.08 at baseline performance | $2.40 |
| [One public IPv4](https://aws.amazon.com/vpc/pricing/) | 730 hours × $0.005 | $3.65 |
| Fixed baseline | One host, no external load balancer or NAT gateway | **$36.42** |
| [Transcribe streaming](https://aws.amazon.com/transcribe/pricing/) | 300 billed minutes × $0.024 | $7.20 |
| [S3 Standard](https://aws.amazon.com/s3/pricing/) | 5 GB average retained × $0.023 | $0.12 |

At 300 billed minutes and 5 GB retained, allow about **$44/month** before S3 requests, backups, data transfer, surplus burst CPU credits, DNS/domain, tax and separate Google Gemini charges. Streaming is billed by audio duration, including recorded pauses. Recheck the region, quotas and rates in the [AWS calculator](https://calculator.aws/) before launch. Configure budget notifications and check usage after initial traffic. A budget alert does not automatically stop spending.

## 1. Google sign-in

Open [Google Auth Platform](https://console.cloud.google.com/auth/clients) and select your project. Configure Branding, support contact, Audience and Data Access for OpenID and profile. Add test accounts if in testing mode. Create an OAuth client of type **Web application**. Prefer separate development and production clients. Register these exact authorized redirect URIs on the appropriate client, replacing the example domain.

```text
http://localhost:5173/api/auth/social/google/callback
http://127.0.0.1:5173/api/auth/social/google/callback
https://cook.example.org/api/auth/social/google/callback
```

No trailing slash. The backend exchanges the code. No JavaScript client secret or browser Google SDK is needed. For public access, complete any Google branding, audience, domain ownership, policy and verification requirements in the console.

For local testing set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in the ignored project-root .env. Use the web client secret, distinct from GEMINI_API_KEY. Restart both servers from the repository root in separate PowerShell terminals.

```powershell
.\.venv\Scripts\python.exe -m uvicorn backend.app.api.main:app --host 127.0.0.1 --port 8001 --no-access-log
```

```powershell
npm.cmd --prefix frontend run dev
```

Open http://localhost:5173/studio or http://127.0.0.1:5173/studio. Stay on one hostname during sign-in. The Google link appears only with both backend credentials set. Check the login checklist below. The existing password login accepts usernames including email addresses within its existing 3–48 character limit. Registration does not verify email ownership. Google accounts use the stable Google subject and cannot take over an existing account based on an email match. Continue using the original login method for the original cookbook.

## 2. Host, role and storage

1. Use a dedicated Linux host with Docker Engine and the Docker Compose plugin 2.30+ or v5, outbound HTTPS and DNS. Use an encrypted persistent EBS filesystem for Docker data, with backups and retention on termination. Ensure 172.29.87.0/24 does not overlap existing networks. If changed, also update FORWARDED_ALLOW_IPS and the proxy address in deploy/compose.yaml.
2. Assign a stable public address. Point the chosen DNS name to it. Allow inbound TCP 80 and 443. Restrict management access to administrators. Do not expose 8001 or 5173. Caddy needs the public DNS record for certificate issuance.
3. In IAM create or select an EC2 instance role trusted by ec2.amazonaws.com for sts:AssumeRole. Attach the permissions in [role-policy.json](../deploy/role-policy.json). In EC2 choose the host, Actions → Security → Modify IAM role, and attach the instance profile. Record the role ARN, including any path. Use the role ARN from IAM, not the instance profile or STS session ARN. Require IMDSv2 and use response hop limit 2 for Docker bridge networking. Restrict host and container access to trusted workloads. Both SDKs obtain temporary credentials through the standard provider chain and refresh them automatically. The app checks the caller account and role using STS.
4. Keep the existing approved private us-east-1 bucket with Block Public Access enabled. The role needs object permissions only under andaaz/*. The app uses SSE-S3. Check bucket policies for conflicts. Apply retention rules for noncurrent versions if versioning is enabled. Original audio goes to S3 only after separate consent. Without consent, there is no server archive of the audio.
5. Keep all of /data, including andaaz.sqlite.accounts, on the same persistent disk. Back up the whole volume consistently while the API is stopped and test restoring it. Replacing the container keeps this volume. Replacing the host requires restoring the disk or backup. A fresh deployment starts with an empty cookbook. To migrate existing data, stop both applications and securely copy the complete .accounts directory into /data/andaaz.sqlite.accounts on an empty target, preserving the files and setting ownership to UID 10001. Avoid overwriting existing accounts. The production app needs access to the same S3 objects for historical audio.

## 3. Install and start

Transfer the reviewed source to /opt/andaazse on the host, excluding local secrets, SQLite files, media, developer dependencies and generated output. Do not transfer an AWS credentials directory. Run the commands below in Bash on that host. The setup command creates the runtime file only once.

```bash
cd /opt/andaazse
sudo install -d -m 700 /etc/andaazse
sudo test -e /etc/andaazse/runtime.env || sudo install -m 600 deploy/production.env.example /etc/andaazse/runtime.env
sudoedit /etc/andaazse/runtime.env
```

Set APP_ORIGIN to your exact HTTPS origin and ANDAAZ_AWS_ROLE_ARN to the attached role. Uncomment and fill GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET. Add GEMINI_API_KEY. Keep ANDAAZ_PROVIDER=gemini, ANDAAZ_FINAL_PROVIDER=gemini, the two model IDs, AWS_REGION, S3_BUCKET_NAME and ANDAAZ_DB from the template unless an approved replacement is configured. Use bare KEY=value lines with no quotes or inline comments. Compose reads raw values. Avoid AWS_PROFILE, static AWS keys, AWS_SESSION_TOKEN, local credentials files and NEXT_PUBLIC_ secrets. Only administrators should have access to Docker or the environment file.

After approval for public deployment, replace cook.example.org with the real hostname. The proxy and app use this value. Run from /opt/andaazse.

```bash
export ANDAAZ_DOMAIN=cook.example.org
azcompose() { sudo env ANDAAZ_DOMAIN="$ANDAAZ_DOMAIN" docker compose -f deploy/compose.yaml "$@"; }
azcompose config --quiet
azcompose up -d --build
azcompose ps
curl -fsS "https://$ANDAAZ_DOMAIN/api/health"
```

After a secret rotation, run `azcompose up -d --force-recreate api`. Avoid printing resolved Compose configuration, Docker environment or OAuth callback query strings. For updates, back up /data and record the previous image before rebuilding. To stop use `azcompose down`. Never add -v when retaining production data.

## 4. Required release checks

- Check /api/auth/providers includes google. Test Google sign-in from both recording and cookbook pages. Cancel once, then sign in successfully. Save a recipe, sign out and return with the same Google account. Verify another Google account and a password account cannot retrieve the recipe by direct URL. Confirm login cookies are Secure, HttpOnly, host-only and expire after eight hours.
- Test a full consented recording in HTTPS with the microphone. Verify progressive Transcribe text, final Gemini reconciliation, saved recipe, PDF and cookbook. Confirm audio storage is optional. With consent, verify playback and delete only the test recording. Restart the API and verify the cookbook persists.
- For a controlled AWS probe, copy a synthetic English WAV (16 kHz, mono, PCM16, under six seconds) to /tmp/probe.wav on the host. The following checks use the container's role, upload and retrieve a unique encrypted test object, issue a delete and make one billed Transcribe stream. A 403 after deletion cannot independently establish absence without ListBucket. No bucket listing permission is needed by the application. If cleanup fails, inspect only the printed test key.
- Run the Gemini probe with the production provider. It sends synthetic text and may use quota. Inspect the result for successful tool calls and whole-conversation inference. Health alone does not verify external services.

```bash
azcompose cp /tmp/probe.wav api:/tmp/probe.wav
azcompose exec -T api python - /tmp/probe.wav < backend/tests/live_deployment.py
azcompose exec -T api python - < backend/tests/live_gemini.py
```

On Windows, the same local checks use the ignored developer environment. Refresh the developer profile only for local tests.

```powershell
aws login --profile andaazse-dev
.\.venv\Scripts\python.exe -m backend.tests.live_deployment "$env:TEMP\andaaz-deployment-synthetic.wav"
$env:ANDAAZ_MODEL="gemini-3.1-flash-lite"
.\.venv\Scripts\python.exe -m backend.tests.live_gemini
```

Review [Google OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect), [EC2 IAM roles](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/iam-roles-for-amazon-ec2.html) and [EC2 metadata options](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/configuring-instance-metadata-options.html).
