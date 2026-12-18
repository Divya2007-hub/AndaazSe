# Andaaz Se · Preserving Generations of Taste

*Recipes aren't measured. They're remembered.*

Andaaz Se turns spoken cooking commentary into a family cookbook. Speak in Hindi, Gujarati, English or a mix of Hindi and English. The app keeps the original words alongside the ingredients, quantities and steps so the next cook can follow both the recipe and the cues that matter.

![Andaaz Se home page](docs/screenshots/home-1366.png)

[Try the demo](#try-the-demo) · [Run locally](#run-locally) · [How estimates work](#how-estimates-work) · [Sample recipe PDF](docs/audio-only-example.pdf)

## From the kitchen to the cookbook

1. **Record** — Choose a language and speak naturally. The app uses audio only. Pauses do not end the recording.
2. **Follow along** — See live words when streaming is available. An unclear quantity stays open while the cook continues.
3. **Review** — End Recording brings the full conversation together. Check the suggested totals, edit ingredients and revisit the original transcript.
4. **Keep the recipe** — Save it to the Family Cookbook, copy it or download a PDF.

| Recording | Recipe review | Family Cookbook |
| --- | --- | --- |
| ![Live commentary](docs/screenshots/listening-390.png) | ![Ingredient quantities and steps](docs/screenshots/review-390.png) | ![Saved recipes](docs/screenshots/cookbook-390.png) |

## How estimates work

Suppose someone says *“One kilo of carrots, 200 grams of sugar, a little more sugar.”* The app keeps the **200 g** as spoken. If compatible published recipes support a suggested total, it labels that suggestion separately. It never counts a suggested total as an additional scoop of sugar.

For each eligible, unique reference, the engine scales the target quantity to the cook’s known batch size. It takes the arithmetic mean of those scaled quantities. A change to the batch can change the suggestion while the recorded amounts stay intact. Calibrate a household bowl before comparing its contents with references measured by weight.

The app can record dishes outside the catalog. Without a compatible reference or a reliable unit conversion, a measurement can remain unresolved. See the [measurement rules](docs/estimation.md) and [reference catalog](docs/catalog.md). Check source licenses before redistributing recipe data.

## Run locally

The following PowerShell commands use Python 3.13, Node.js 25, npm and Git. The sample walkthrough needs no AWS account, Gemini key or Ollama installation.

### Install once

```powershell
git clone https://github.com/Divya2007-hub/AndaazSe.git
Set-Location AndaazSe
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
npm.cmd --prefix backend\streaming ci
npm.cmd --prefix frontend ci
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

### Start the API

Run from the repository root in the first terminal. These overrides select local processing for this terminal only.

```powershell
$env:ANDAAZ_PROVIDER = "local"
$env:ANDAAZ_FINAL_PROVIDER = "local"
.\.venv\Scripts\python.exe -m uvicorn backend.app.api.main:app --host 127.0.0.1 --port 8001 --no-access-log
```

### Start the website

Open a second terminal in the repository root.

```powershell
npm.cmd --prefix frontend run dev
```

Open [Andaaz Se](http://127.0.0.1:5173/) or check [API health](http://127.0.0.1:8001/health). Next.js forwards local API requests to FastAPI. Stop each server with Ctrl+C.

## Try the demo

Open the [recording studio](http://127.0.0.1:5173/studio), create a local account with a unique password of at least 15 characters and choose **New recording**. Under **Recording options & privacy**, choose **Try a sample recipe**. Select **Try the sample**, review the ingredients and save the recipe.

The demo supplies sample transcript text. It exercises recipe extraction, arithmetic, storage and export. It does not test your microphone or Amazon Transcribe.

## Recording and editing

Pause and resume within one recording. The 15-minute limit counts active audio only. Pause closes the speech stream. Resume opens another stream and keeps previous audio in the recording. Use **My recordings** to delete a clip while keeping the recipe and transcript.

During review, select the ingredient artwork to edit a name, quantity, unit, photo or utensil. You can accept or reject suggested measurements. Personal calibrations are specific to a selected profile. Recipe and ingredient photos save immediately in your account. Save Recipe commits other edits to the cookbook. Downloads use the current review.

See [social sign-in setup](docs/social-sign-in.md) to enable Google, GitHub or Microsoft.

## Real recording and model options

Configure the backend in an untracked `.env` file and restart it in a fresh terminal so the demo overrides no longer apply. Keep credentials out of frontend variables and Git.

| Component | Purpose and configuration |
| --- | --- |
| Amazon Transcribe | Live speech recognition through the Node streaming worker. Configure AWS credentials and region on the server. Browser speech is an alternative where supported and may send audio to the browser vendor. |
| Strands Agents | Coordinates recipe tools. Set `ANDAAZ_PROVIDER=ollama` for local model inference or `gemini` for hosted inference. Set `ANDAAZ_MODEL` to a model available to that provider. |
| Final transcript review | With text consent and model processing enabled, `ANDAAZ_FINAL_PROVIDER=gemini` uses `GEMINI_API_KEY` and `ANDAAZ_FINAL_MODEL`. Set the final provider to `local` to skip hosted review. Local rules remain available if inference fails. |
| Amazon S3 | Optional private audio storage with separate consent. Deleting recording media leaves recipe text and transcripts intact. |
| SQLite | Stores accounts and recipe sessions locally. `ANDAAZ_DB` defaults to `andaaz.sqlite` in the example configuration. |

For local Ollama, run `ollama list` and use `ollama pull llama3.2:latest` if the example model is missing. Visitors use the server's configured provider.

**AWS setup is project-specific.** The example bucket and identity checks belong to the original environment. Review [the AWS guide](docs/aws-integration.md), [backend restrictions](backend/app/integrations/cloud.py) and [streaming worker](backend/streaming/transcribe.mjs) before connecting another account. Copying the example environment does not grant access.

## Repository guide

- [frontend](frontend) — Next.js, TypeScript, recording controls, audio worklet, review and PDF export.
- [backend/app](backend/app) — FastAPI routes, WebSockets, Strands tools, recipe reconstruction and SQLite storage.
- [backend/streaming](backend/streaming) — Amazon Transcribe streaming worker.
- [backend/data](backend/data) — Reference measurements and fixtures.
- [deploy](deploy) — Hosting configuration examples.

## Verification

Run from the repository root. Stop the Next.js development server before building.

```powershell
.\.venv\Scripts\python.exe -m pytest backend/tests -q
node --test frontend/tests/*.test.mjs
npm.cmd --prefix frontend run build
```

For optional integration checks, restart both servers first. The smoke and browser checks create local test accounts. The browser script requires Edge and Playwright on the Node search path, simulates microphone input and can invoke configured model services.

```powershell
.\.venv\Scripts\python.exe -m backend.tests.live_ollama
.\.venv\Scripts\python.exe backend/tests/smoke.py
node frontend/tests/audio-only.cjs
```
