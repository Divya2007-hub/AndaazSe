# Gemini production inference, local Ollama and AWS

## Hosted Gemini

The production environment example uses the [official Strands GeminiModel provider](https://strandsagents.com/docs/user-guide/concepts/model-providers/gemini/). Set ANDAAZ_PROVIDER=gemini and ANDAAZ_MODEL=gemini-3.1-flash-lite on the FastAPI server. Supply GEMINI_API_KEY through the hosting platform's backend secret settings. GOOGLE_API_KEY is accepted if the first name is unset. Never put keys in a frontend environment, Docker image, build argument, example file or repository. No visitor credentials or local software are required for inference.

For local verification place the key only in the ignored root .env. Run the following from the project root. This sends two synthetic transcript segments to Google and may consume quota. Leave ANDAAZ_PROVIDER=ollama in the local .env. The command switches only its own process.

```powershell
$env:ANDAAZ_MODEL="gemini-3.1-flash-lite"
.\.venv\Scripts\python.exe -m backend.tests.live_gemini
```

The backend checks the [model list](https://ai.google.dev/api/models) for generateContent support and caches IDs per credential for 30 minutes. Use a verified ID for production. Explicit auto selection chooses the newest numbered stable Flash release and prefers Lite on a version tie. Discovery alone cannot establish tool support, available quota or latency. The verification command requires successful Strands tool results for both segments and checks confirmed carrots and inferred sugar.

Only consented transcripts and cooking hints go to Gemini. Raw audio follows the separate speech and storage choices. Missing consent, invalid credentials, an unavailable model or failed tool execution yields a labeled deterministic fallback. Production has no dependency on a developer's Ollama service. Verify HTTPS, model quota, latency and concurrent use on the target host before opening the site.

## Local Ollama

The Python backend uses the [official Strands OllamaModel provider](https://strandsagents.com/docs/user-guide/sdk/model-providers/ollama/). Install backend/requirements.txt and start Ollama before FastAPI. The local Ollama desktop app normally starts its server automatically. If it is stopped, run `ollama serve` in a separate terminal.

| Server variable | Value or purpose |
|---|---|
| ANDAAZ_PROVIDER | gemini for Google, ollama for Ollama, local for rules only |
| ANDAAZ_MODEL | llama3.2:latest by default. Choose a tool-capable model installed on the server. |
| ANDAAZ_OLLAMA_HOST | http://127.0.0.1:11434 locally or a trusted HTTPS Ollama API base URL |
| ANDAAZ_OLLAMA_KEY | Optional bearer token injected into the backend process only |

A remote endpoint must support Ollama chat and tool calls. A generic OpenAI endpoint alone is insufficient. The server requires transcript consent for remote inference. It passes a speech segment and ingredient, dish and cue hints. It never passes the audio to Ollama. Keep the endpoint private behind authenticated TLS. Do not expose the raw Ollama port or use public frontend variables for secrets.

The current CPU setup uses a 2,048-token context, 80 generated tokens and one concurrent model request. A busy, unavailable or invalid model yields a labeled rules fallback. The model cannot supply quantities or URLs. No additional AWS model provider is needed. Run `.\.venv\Scripts\python.exe -m backend.tests.live_ollama` from the repository root to check the local server independently of pytest. This uses a temporary SQLite database and no AWS calls.

## Amazon Transcribe and Amazon S3

Set AWS_PROFILE for the existing authorized local profile or use a workload role for hosting. Use AWS_REGION and AWS_DEFAULT_REGION set to us-east-1. The account guard verifies the AWS identity using STS. The private bucket allowlist and developer identity are in backend/app/integrations/cloud.py. S3_BUCKET_NAME must match the approved bucket. Restrict access to the app's private object prefixes. Do not put access keys in the browser.

Amazon Transcribe receives 16 kHz mono PCM over the authenticated FastAPI socket through the server-side Node worker. CLOUD_SECONDS defaults to 600. Browser recognition is a separate choice and can use vendor servers. Gujarati streaming must be verified with the selected account and region. Automatic batch recovery is absent. A failed stream can leave transcript gaps.

Original audio requires separate consent. The backend uses a short-lived presigned PUT with encryption, with an explicit deletion option. Private PDF and recipe uploads require their own confirmation. Keep signed URLs out of logs. Verify bucket permissions, retention, deletion and real transcription on an approved test account before release.

## Private hosting checklist

1. Build with `docker build -t andaazse:ollama .`. Review deploy/production.env.example. It selects Gemini. Inject the key into the backend at runtime.
2. Set APP_ORIGIN to the exact HTTPS website origin. Use HTTPS and WSS termination, preserve cookies and Origin, and allow long-lived sockets. Verify /api/health through the proxy.
3. Use a single replica with a backed-up, encrypted /data mount writable by UID 10001. SQLite, local rate limits and socket subscriptions depend on a single process. Verify access controls and recovery, hosted inference latency and concurrency, and microphone behavior on target devices before public use.

No cloud infrastructure definitions or deployment commands are required to run the local application.
