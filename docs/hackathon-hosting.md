# Andaaz Se hackathon hosting estimate

19 December 2026 • US East (N. Virginia) • USD before taxes, credits and discounts

## Budget

Keep a single instance for the account databases and in-memory recording state. Use one 16 GiB encrypted gp3 filesystem for Linux, Docker and /data, a public IPv4 address, Caddy and an existing domain. Build the container off-host. The following figures assume 730 hours, $1.28 for gp3 and $3.65 for IPv4. They exclude optional backups, DNS, tax, requests, excess transfer, surplus CPU credits and any Google Gemini charges.

| Linux host | RAM | Estimated monthly hosting | Considerations |
| --- | ---: | ---: | --- |
| EC2 t4g.small during eligible trial | 2 GiB | $4.93 | Check remaining regional aggregate hours and expiry first |
| EC2 t3.micro | 1 GiB | $12.52 | Single-cook demo with limited spare memory |
| EC2 t4g.small outside trial | 2 GiB | $17.19 | ARM64 image required |
| EC2 t3a.small | 2 GiB | $18.65 | Lower-cost x86 fallback if permitted by the account plan |
| EC2 t3.small | 2 GiB | about $20.20 | x86 fallback for a Free Plan account if eligible |
| EC2 t3.medium | 4 GiB | about $35.40 | Extra headroom for concurrency |
| Lightsail Linux IPv4 | 1 / 2 GB | $7 / $12 | Does not offer the same EC2 instance-profile workflow |
| Fly.io shared CPU in IAD | 1 / 2 GB | about $6.85 / $12.85 | Includes 1 GB volume. Requires AWS federation and proxy configuration |
| Render | 512 MB / 2 GB | $7 / $25 plus disk | 512 MB is too close to the measured peak. Free instances lack persistent disks |

Add approximately $0.024 per billed minute of [Transcribe](https://aws.amazon.com/transcribe/pricing/) and $0.023 per GB-month of [S3 Standard](https://aws.amazon.com/s3/pricing/). Sixty minutes and one GB add about $1.46. Seven days at 168 hours with sixty minutes of audio and one GB stored for that week cost about $2.58 with eligible T4g compute or $5.40 without. The weekly figures assume releasing billable resources after the event. Stopped instances can still incur EBS and retained IP charges. Preserve a private backup before any teardown. Budget alerts are not a hard cap.

## Free Tier and pricing evidence

The project developer identity lacked billing:GetCredits, freetier:GetAccountPlanState and freetier:GetFreeTierUsage. The console showed access errors. No personal credits were deducted from the estimates. Check [Credits](https://console.aws.amazon.com/billing/home#/credits) and [Free Tier](https://console.aws.amazon.com/billing/home#/freetier) using a billing-authorized identity. Verify the balance, expiry, coverage, account plan, and T4g hours used this month across regions. Do not grant billing access to the app role.

[AWS EC2 FAQs](https://aws.amazon.com/ec2/faqs/) describe a separate 750-hour monthly trial of t4g.small through December 31, 2026 UTC. The [T4g product page](https://aws.amazon.com/ec2/instance-types/t4/) lists December 31, 2027. Budget at the paid rate from January 2027 unless the extension is confirmed. EBS, IPv4 and application API usage are separate. [EC2 Free Tier eligibility](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-free-tier-usage.html) depends on the account and plan.

Sources include [T3 and T3a](https://aws.amazon.com/ec2/instance-types/t3/), [T4g on-demand rate](https://instances.aunomay.com/aws/ec2/t4g.small), [EBS](https://aws.amazon.com/ebs/pricing/), [IPv4](https://aws.amazon.com/vpc/pricing/), [Lightsail bundles](https://aws.amazon.com/lightsail/pricing/), [Lightsail IAM](https://docs.aws.amazon.com/lightsail/latest/userguide/security_iam_service-with-iam.html), [Fly pricing](https://fly.io/pricing/), [Fly volumes](https://fly.io/volumes/), [Fly AWS credentials](https://fly.io/blog/oidc-cloud-roles/), [Render](https://render.com/pricing/) and [Render free service limits](https://render.com/docs/free).

## Local measurements

The existing linux/amd64 production Docker image ran under Docker Desktop with two CPUs, swap disabled and a read-only root filesystem. Measured cgroup memory.current and memory.peak, including charged file cache. The first startup consumed 169 MiB, and repeat starts were around 79 MiB. Single password hashing peaked at 203–293 MiB. Two concurrent password operations, a 16 MiB upload and the preceding workflow reached up to 547 MiB. A separate trial with three overlapping upload requests near the 64 MiB limit, worker startup and two password operations peaked at 529 MiB. The 640, 1024 and 1536 MiB stress runs saved the recipe without OOM. The lighter workload also completed at 512 and 2048 MiB.

These checks exercised frontend delivery, FastAPI account creation, authenticated WebSockets, recording metadata, transcript processing, local fallback and SQLite recipe save. No cloud keys were supplied. Worker authentication and S3 uploads intentionally failed locally. These figures exclude Linux host overhead, Docker daemon, Caddy, and prolonged live inference. They are not EC2 load-test results or a concurrency guarantee.

## ARM64 compatibility check

The local ARM64 build passed Python dependency checks and ran the Node ARM64 executable. Under Docker Desktop emulation with a 1536 MiB cap it served the frontend, created accounts, accepted both WebSocket endpoints, processed transcript segments, handled concurrent password hashing and a 64 MiB request, then saved and fetched a recipe. It reached 662 MiB peak and finished without an OOM kill. The cloud calls were deliberately offline. Native Graviton latency, actual IAM access, TLS and live worker concurrency remain deployment checks.

To reproduce the cross-build in PowerShell from the repository root, use the production Dockerfile with the frontend build running on the laptop architecture and the runtime Node binary from the ARM image. No cloud resources are created by this command.

```powershell
$recipe = Get-Content -Raw Dockerfile
$recipe = $recipe.Replace('FROM node:24-bookworm-slim AS build','FROM node:24-bookworm-slim AS runtime_node' + [Environment]::NewLine + 'FROM --platform=$BUILDPLATFORM node:24-bookworm-slim AS build').Replace('COPY --from=build /usr/local/bin/node','COPY --from=runtime_node /usr/local/bin/node')
$recipe | docker build --platform linux/arm64 -t andaazse:arm-check -f - .
```

## Deployment requirements

Follow [the production guide](production.md) with an architecture-matched image. Keep a single API replica, mount /data on durable encrypted storage, configure the attached EC2 instance role and IMDSv2 hop limit 2, and configure the exact public HTTPS Google callback. Verify private storage and streaming with the instance role before inviting judges. Never copy developer AWS login files into the image. Recheck the instance price and trial immediately before approving the launch.
