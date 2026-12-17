# Phase 6 · AWS integration and verification

## Live checks on 17 December 2026

| Operation | Result |
| --- | --- |
| CLI and Boto3 STS GetCallerIdentity | Expected IAM developer identity verified in us-east-1 |
| Bedrock ListFoundationModels | Nova Lite listed as active. This does not verify inference access. |
| Nova Lite Converse, text | ValidationException. No usable model response. |
| Nova Lite Converse, image | ValidationException, “Operation not allowed”. No usable observation. |
| Amazon Transcribe Streaming | One short en-IN stream returned partial results and finalized “I added 100 g of sugar.” The input was a locally synthesized English WAV. |
| Amazon S3 | A harmless generated JPEG was uploaded, downloaded with identical bytes, and deleted from the configured bucket. |
| Strands Agents | Eight direct SDK tools ran locally on a cooking session. No autonomous model loop or successful Bedrock inference is claimed. |

The earlier account verification issue may still be relevant. These live errors do not establish the cause. No IAM, bucket, public access or model entitlement changes were made. Bedrock is paused in this workspace's ignored .env. The live smoke script is separate from pytest and can incur AWS charges. Do not schedule it or use it as a health check.

## Run locally

The existing installation uses Python 3.13, Node 25, the official Strands SDK, Boto3 with CRT, and an AWS SDK for JavaScript v3 worker. The Node worker runs on the server. No AWS SDK or credential provider is bundled with the browser.

For a fresh checkout, run from PowerShell and review the non-secret defaults in .env.example. No access keys belong in these files.

```powershell
Set-Location C:\Users\DIVYA\Desktop\AndaazSe
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
npm.cmd --prefix backend\streaming ci
npm.cmd --prefix frontend ci
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

When the existing developer login needs renewal, use the AWS CLI sign-in flow for the named profile. Select the developer identity. The CLI was installed at the following path on this computer.

```powershell
$awsCli = 'C:\Program Files\Amazon\AWSCLIV2\aws.exe'
& $awsCli login --profile andaazse-dev --region us-east-1
& $awsCli sts get-caller-identity --profile andaazse-dev --region us-east-1 --query Arn --output text
```

Start FastAPI from the project root in one terminal.

```powershell
Set-Location C:\Users\DIVYA\Desktop\AndaazSe
.\.venv\Scripts\python.exe -m uvicorn backend.app.api.main:app --host 127.0.0.1 --port 8001
```

Start Vite from another terminal.

```powershell
Set-Location C:\Users\DIVYA\Desktop\AndaazSe\frontend
npm.cmd run dev
```

Use [Live Cooking Studio](http://127.0.0.1:5173/studio) and [FastAPI docs](http://127.0.0.1:8001/docs). Use a single API worker because consent, socket subscribers, denial state and active streams are process-local.

## Authentication and configuration

The official [AWS login provider](https://docs.aws.amazon.com/sdkref/latest/guide/feature-login-credentials.html) handles temporary credentials and refresh. The [Boto3 CRT extra](https://docs.aws.amazon.com/boto3/latest/guide/quickstart.html) supplies the login support. Both runtimes check the developer identity with STS before service use. No session tokens are sent through the audio pipe, logged, exported from the CLI or supplied to JavaScript in the browser.

| Setting | Development value |
| --- | --- |
| AWS_PROFILE | andaazse-dev |
| AWS_REGION and AWS_DEFAULT_REGION | us-east-1 |
| S3_BUCKET_NAME | andaazse-media-236779050703-us-east-1-an |
| BEDROCK_MODEL_ID | amazon.nova-lite-v1:0 |
| BEDROCK_PAUSED | 1 in this workspace following the live rejection. Set to 0 and restart only when access is ready for another deliberate test. |
| ANDAAZ_PROVIDER | local by default. A session's text consent selects the guarded Bedrock adapter. The previous optional Ollama mode uses ANDAAZ_MODEL. |

The backend loads .env without replacing existing process settings. Keep .env out of source control. For future execution roles, omit the local file and AWS_PROFILE, keep the region and service settings, and use the standard provider chain in both runtimes. The role path has not been tested. Local access is restricted to the configured developer ARN. A future deployment must also restrict allowed role accounts.

## Service flow

1. The browser starts with local capture, typed input and optional browser speech. Expand **Cloud consent & usage** before recording. Text interpretation, visual inference, S3 storage and Amazon Transcribe are separate opt-ins. Browser speech can use the browser vendor's remote service. Consent persists in this server process for this session until revoked, completed or restarted. Turning off a setting cannot recall a request already sent.
2. The microphone option uses a 16 kHz Web Audio context, mono downmix and signed little-endian PCM in 100 ms chunks. A WebSocket forwards them to FastAPI. The backend checks the origin, recording ID, session and active state, then runs a fixed Node script over private process pipes. The official [Transcribe Streaming SDK](https://docs.aws.amazon.com/AWSJavaScriptSDK/v3/latest/client/transcribe-streaming/) handles the AWS bidirectional connection. Boto3 and CLI are not used to stream. The worker uses its own standard SDK login chain. Language choices are hi-IN, en-IN and multilingual identification with those two options. Only en-IN was tested live.
3. Partial transcripts stay on screen. Final result IDs and a short duplicate-text window suppress repeats. Final text uses the existing local retry queue and idempotent segment route. Pause closes the stream after draining. Resume starts a new one. A transport interruption allows one reconnect per capture attempt. Gaps are not replayed. If AWS fails, select the browser provider after stopping or continue with typed input. There is no hidden switch to another speech vendor.
4. Each finalized segment runs a fixed [Strands direct-tool plan](https://strandsagents.com/latest/documentation/docs/user-guide/concepts/tools/). The eight calls retrieve context, rank recipes, normalize units, identify unresolved additions, retrieve relevant calibrations, project estimates, propose events and validate the reconstruction. Only the proposal step can request text inference. The SDK has no shell tool, general HTTP client tool, arbitrary SQL tool or file loader. Model-led recursive tool execution is disabled by design. Deterministic arithmetic, Pydantic validation, session references, review decisions and SQLite transactions remain authoritative.
5. Vision consent permits selected nearby local frames and their transcript context to be sent directly to Nova, independently of S3. Up to two images within 15 seconds are selected, preferring one on either side. A short wait accommodates asynchronous canvas capture. Missing or late frames may skip inference. Observations retain the frame IDs, capture times, segment and uncertainty. A confident count for the same ingredient and pending segment can inform a review-only range using a calibrated piece size or a reference conversion. It cannot create an addition or invent an image weight. Visual responses were validated only in isolated tests.
6. S3 consent sends newly captured compressed JPEGs to the existing bucket under andaaz/{session UUID}/{frame UUID}.jpg. Metadata includes capture time. Full recordings are not uploaded. GET /sessions/{sid}/private/{frame} proxies a private SDK GetObject response with no-store caching. This avoids distributing bearer-style presigned URLs to an unauthenticated frontend. Delete frame requests remote deletion before local deletion. A deletion failure retains local metadata for retry. Deleting a cookbook recipe does not remove session media. Delete unwanted frames in the original studio session.
7. The cloud panel polls local status. Client creation never signals an AWS connection. Counts reflect attempts, bytes received by FastAPI and token usage returned by the model. They are not invoices or a credit-balance monitor.

## Bounds and permissions

The default upper bounds can be lowered with environment settings. The SQLite session window starts with the first reserved cloud operation. Starting new cooking sessions creates new budgets.

| Limit | Default |
| --- | --- |
| CLOUD_SECONDS | 600 seconds |
| BEDROCK_CALLS | 30 total attempts, including vision and retries |
| BEDROCK_OUTPUT | 1,200 output tokens per request |
| VISION_CALLS / VISION_INTERVAL | 15 attempts, at least 30 seconds apart by default |
| CLOUD_IMAGES / IMAGE_BYTES | 30 S3 attempts, 200,000 bytes per JPEG |
| Streams | One concurrent per session, eight starts including resumes |
| Strands | Eight direct tool calls per finalized segment |

The Boto3 clients use four-second connect and 24-second read timeouts. Text inference permits one delayed retry on selected transient failures. Authorization and validation rejections open a process-wide circuit until restart. There is no background inference timer. These controls do not enforce an account-wide spending cap. UTC capture times and service counters are stored locally. AWS billing may differ from raw duration and submitted byte counts.

Runtime operations use STS identity checks, bedrock:InvokeModel for Converse, transcribe:StartStreamTranscription and s3:PutObject, s3:GetObject and s3:DeleteObject on the configured prefix. Model listing was a separate diagnostic. No bucket creation, policy editing, key creation, training jobs, subscription purchases, databases or provisioned hosting are part of this setup.

## Verification and deployment boundaries

```powershell
.\.venv\Scripts\python.exe -m pytest -q -p no:cacheprovider --basetemp="$env:TEMP/andaaz-$([guid]::NewGuid())"
node --test frontend/tests/pcm.test.mjs frontend/tests/speech.test.mjs
npm.cmd --prefix frontend run build
.\.venv\Scripts\python.exe backend\tests\smoke.py
```

The last command needs both local servers and creates a test cooking session. Cloud unit tests use doubles. Edge testing used synthetic microphone input with the audio WebSocket intercepted separately from the live service test. No live end-to-end household speech or real visual inference is claimed.

This is a loopback development app. Recording ownership is checked against session IDs, but sessions are not authenticated users. Anyone with local API access and the relevant IDs can operate the session. Before public access, add user authentication, per-resource authorization, CSRF protection, HTTPS/WSS, shared consent and quota state, rate limits, media retention and authenticated deletion, monitoring and billing alarms. Future hosting can use an execution role, private object storage and an external event store behind the existing interfaces. No deployment has been made.
