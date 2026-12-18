# Andaaz Se

Recipes aren't measured. They're remembered.

[Compliance report](docs/master-compliance.md) · [Measurement rules](docs/estimation.md) · [Published sources](docs/catalog.md) · [AWS deployment](docs/aws-integration.md)

## Hosted inference

[Gemini configuration and verification](docs/aws-integration.md) covers the production backend. Development continues to use Ollama. Visitors need no model credentials or local AI runtime.

## Windows PowerShell

For a new installation with Python 3.13 and Node.js 25, run once.

```powershell
Set-Location C:\Users\DIVYA\Desktop\AndaazSe
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
npm.cmd --prefix backend\streaming ci
npm.cmd --prefix frontend ci
# With Ollama installed, fetch this model only if absent
ollama pull llama3.2:latest
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

Start FastAPI in terminal one.

```powershell
Set-Location C:\Users\DIVYA\Desktop\AndaazSe
$env:ANDAAZ_PROVIDER="ollama"
$env:ANDAAZ_MODEL="llama3.2:latest"
ollama list
.\.venv\Scripts\python.exe -m uvicorn backend.app.api.main:app --host 127.0.0.1 --port 8001 --no-access-log
```

Start Next.js in terminal two.

```powershell
Set-Location C:\Users\DIVYA\Desktop\AndaazSe
npm.cmd --prefix frontend run dev
```

Open the [studio](http://127.0.0.1:5173/studio) or [API health](http://127.0.0.1:8001/health). Stop with Ctrl+C.

Register a local account with a unique password of at least 15 characters. Create a session. Choose **Demo · sample commentary** under Transcription for the master example without AWS. The sample supplies transcript text. Extraction, arithmetic, storage and PDF creation run locally.

For speech, choose a language and Amazon Transcribe or browser speech. Browser recognition can send speech to the browser vendor. Consent to recording and separately choose S3 storage if desired. Press Start Recording, speak and pause naturally, then press End Recording. Review, save and download. Delete recording media in the session timeline removes archived audio but retains recipe text and transcripts.

Calibrate bowls using known ingredient weights before comparing gram-based sources. Review catalog licenses before redistribution.

## Structure and checks

- frontend/app and frontend/src contain the Next.js shell, client routes, recorder and PDF export. frontend/public holds the worklet and PWA assets.
- backend/app contains REST and socket APIs, SQLite storage, reconstruction services, Strands agents and AWS adapters. backend/streaming is the Node Transcribe worker. backend/data separates published measurements and fixtures.
- deploy contains an example environment for private hosting. The development example uses ANDAAZ_PROVIDER=ollama and ANDAAZ_DB=andaaz.sqlite. ANDAAZ_PROVIDER=local selects rules only. See [the model and cloud guide](docs/aws-integration.md).

Stop Next dev before building. The last two checks need both servers and create local accounts. The browser check requires Edge and Playwright on the Node search path.

```powershell
.\.venv\Scripts\python.exe -m pytest -q
node --test frontend/tests/*.test.mjs
# Separate live check against local Ollama
.\.venv\Scripts\python.exe -m backend.tests.live_ollama
npm.cmd --prefix frontend run build
.\.venv\Scripts\python.exe backend/tests/smoke.py
node frontend/tests/audio-only.cjs
```
