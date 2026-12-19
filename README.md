# Andaaz Se — अंदाज़ से

**Preserving generations of taste through AI.**

[![Speech recognition with Amazon Transcribe](https://img.shields.io/badge/Speech-Amazon%20Transcribe-986017)](#system-architecture)
[![Agents built with Strands](https://img.shields.io/badge/Agents-Strands-486345)](#system-architecture)
[![Model provider Google Gemini](https://img.shields.io/badge/Model-Google%20Gemini-365C8D)](#technology-stack)
[![Hosted on AWS EC2](https://img.shields.io/badge/Hosting-AWS%20EC2-A44324)](#aws-deployment)

[**Live demo**](https://andaazse.duckdns.org) · [Recording studio](https://andaazse.duckdns.org/studio) · [Family cookbook](https://andaazse.duckdns.org/cookbook) · [Run locally](#installation-and-local-setup)

![Andaaz Se homepage with a thali and the message “Recipes aren't measured. They're remembered.”](docs/screenshots/hackathon/home.webp)

> **Try it without a microphone.** Create a password account, open **New recording**, then expand **Recording options & privacy**. Under **Transcription**, choose **Try a sample recipe** and click **Try the sample**. Review the Gajar Ka Halwa recipe, select an ingredient to adjust it, then save it or download the PDF. The sample uses prepared text.

## Problem Statement

Traditional Indian recipes often rely on intuitive measurements such as “थोड़ा सा”, “एक कटोरी” and “अंदाज़ से”. A grandmother knows which bowl she means and how the carrots should feel before she adds milk. A beginner reading a list of ingredients may miss both details. When that knowledge stays in one kitchen, it can disappear between generations.

## Our Solution

Andaaz Se turns natural cooking conversations into structured, editable recipes. The cook can keep talking while quantities remain uncertain. At the end, the app reviews the entire transcript, groups repeated additions and prepares numbered instructions. The family can revisit the original words alongside the recipe.

## Key Features

| In the kitchen | What the app does |
| --- | --- |
| Record | Capture up to **15 minutes of active audio** per recording. Pause, resume or end it explicitly. Silence alone does not finish the recipe. |
| Follow the conversation | Display live transcription with Hindi, English and automatic Hindi–English language options. |
| Reconstruct the recipe | Interpret the dish, ingredients and sequence across speech fragments, including recipes outside the reference catalog. Preserve spoken cues such as heat, texture, timing and pressure-cooker whistles. |
| Review quantities | Separate spoken amounts from estimates, flag unresolved measurements and let the cook correct the result. |
| Edit visually | Choose a katori, glass, cup or spoon, adjust its capacity and compare the original and edited amounts. |
| Keep family recipes | Sign in, save recipes privately, reopen, edit or delete them. Browse the interactive cookbook magazine with 3D page turns. |
| Share a copy | Download a decorated PDF with ingredients, measurement labels and numbered instructions. |

Google OAuth and password authentication are implemented. For public demos, use a password account while the Google client remains in testing. See [verification status](#testing).

### Reading the family cookbook

Open the cover to see the table of contents. Search, favorites and category filters narrow the choices on the desk. Every choice opens the same complete private book. Use **Contents**, the arrows, a drag or a swipe to browse. Escape closes the issue. Page numbers are calculated for the current screen and language, so they can differ between desktop spreads and single mobile pages.

On a draft or saved recipe, use **Upload recipe photo**, **Replace photo** or **Remove photo** to manage its private cover image (JPEG, PNG or WebP up to 8 MB). The server compresses photos to WebP (200 KB per dish, 32 KB per ingredient) and sends the compressed image to Google Gemini for food and safety screening before storage. Uploads require a configured Gemini key and image-capable model. Failed or unavailable checks leave the existing image unchanged. Automated moderation can make mistakes. The reader tries the saved photo, an exact bundled image, then the cached Wikimedia resolver. It uses illustrations when no licensed match is available. The editor, saved recipes and magazine share 215 AI-generated ingredient illustrations and an illustrated Paneer Butter Masala cover. Uploaded photos take priority. The local catalog matches complete names and common English, Hindi, Hinglish and Gujarati aliases before trying the online image service. To add an ingredient, place a square WebP in frontend/public/ingredients and register its filename and aliases in frontend/src/components/foodCatalog.ts.

**English** is the default language. English and Hindi use the browser's on-device Translator API and may require a language pack. The selector also appears next to Contents in an open book. If local translation is unavailable, signed-in readers can opt in to sending printed text to Gemini. Translation only changes the magazine view. The original transcript, measurements, editor and PDF remain unchanged. If the browser cannot translate or the result changes numeric tokens, the reader keeps the previous version.

The quantity comparison uses the published catalog in [references.json](backend/data/references.json). Clear cup and measuring-spoon amounts can now provide a scale. Stated servings can help when no compatible main ingredient is measured. For example, [Nebraska Extension](https://food.unl.edu/recipe/strawberry-banana-smoothie/) and [Downshiftology](https://downshiftology.com/recipes/strawberry-banana-smoothie/) give a milk range of 120–160 ml per banana under the catalog's 240 ml cup convention. Reference amounts are suggestions until reviewed. Saved recipes keep their reviewed amounts.

### Discover and share

Visitors can browse public cookbooks, search by dish, ingredient or author, and open matching recipes in the magazine. The homepage features the three most recently published or refreshed books. Its interactive masala chai example lets visitors change the yield, spice and sugar choices and preview the result without saving anything.

In **Family Cookbook → Customize book**, choose a title, pen name and an illustrated or photographic magazine cover, or pair a cover colour with a photo. Books start private. Open **Public recipes** to manage publication separately. Publishing shares a snapshot of only the selected recipes, including their method, tips and quantities. Check the text before publishing. Personal photos, account details, raw transcripts and recordings are excluded. Publish again to refresh edits, or clear the selection and save to withdraw the book.

**Trending** ranks up to ten published recipes by distinct signed-in accounts or anonymous browser identifiers in the last seven days. These counts are approximate. **Recommended** compares public recipes with saved ingredients and cuisines in the browser and skips dishes already in the reader's cookbook.

## Technology Stack

| Layer | Implementation |
| --- | --- |
| Web interface | Next.js, React, TypeScript, Tailwind CSS, Framer Motion, Lucide and react-pageflip |
| Audio | Browser MediaRecorder, Web Audio API and AudioWorklet for mono 16 kHz PCM |
| API | Python, FastAPI, Pydantic, Uvicorn, REST and WebSockets |
| Speech | Amazon Transcribe Streaming through a Node.js AWS SDK worker, with browser speech recognition where supported |
| Recipe reasoning | **Strands Agents** with **Google Gemini** in production. Local options include Ollama and deterministic processing. |
| Measurements | Structured recipe references, unit conversion and Python decimal arithmetic |
| Storage and export | SQLite, private Amazon S3 objects, html2canvas and jsPDF |
| Identity and hosting | Google OAuth, password sessions, AWS EC2 Graviton, Docker Compose, Caddy and DuckDNS |

## System Architecture

```mermaid
flowchart TD
    A["Cook selects language and consents"] --> B["Browser microphone"]
    B -->|"PCM over secure WebSocket"| C["FastAPI and Node.js worker"]
    C --> D["Amazon Transcribe Streaming"]
    D -->|"Partial and final text"| E["Live transcript"]
    E -->|"Final segments"| F["Recipe state and pending quantities"]
    F -->|"End Recording and full transcript"| G["Strands Agents with Gemini"]
    G --> H["Retrieve compatible recipe references"]
    H --> I["Convert units, scale to batch and average"]
    F -->|"Spoken quantities and utensil calibration"| I
    G --> J["Ordered instructions and cooking cues"]
    I --> K["Review spoken, suggested and unresolved amounts"]
    J --> K
    K --> L["Cook confirms or edits"]
    L -->|"Save recipe"| M["Account-specific SQLite cookbook"]
    L -->|"Download"| N["Recipe PDF"]
    B -->|"Optional audio storage consent"| O["Backend upload to private Amazon S3"]
```

During recording, final speech segments update the recipe while the transcript remains available. At completion, the model can reconsider earlier fragments in context. If inference is unavailable, local rules can still process the transcript. Unsupported measurements can remain open for review.

## Application Screenshots

These captures use the built-in sample and a separate local account. The [homepage](docs/screenshots/hackathon/home.webp) appears above. Select any image to inspect it at full size.

| Recording studio | Family cookbook cover |
| --- | --- |
| ![Physical recorder, Hindi language selector and two unchecked consent options](docs/screenshots/hackathon/studio.webp) | ![Colourful interactive cookbook cover and recipe index](docs/screenshots/hackathon/cover.webp) |

![Open cookbook magazine showing Gajar Ka Halwa and the cook’s six instructions](docs/screenshots/hackathon/magazine.webp)

| Visual measurement editor | Recipe review | Generated PDF |
| --- | --- | --- |
| ![Adjusting carrots using two medium katoris](docs/screenshots/hackathon/editor.webp) | ![Gajar Ka Halwa review with spoken and unresolved amounts](docs/screenshots/hackathon/review.webp) | ![First page rendered from the downloaded sample PDF](docs/screenshots/hackathon/pdf.webp) |

## Innovation

**What does “थोड़ा और” mean after 200 g of sugar?** The 200 g stays in the record. The second phrase describes an addition of unknown size. A suggested batch total must never be counted as another full addition.

1. **Listen across sentences.** The model uses the full multilingual conversation to connect quantities, ingredients and actions. The original transcript stays available for comparison.
2. **Use the cook’s own measures.** A household bowl can be calibrated for a particular ingredient. The app does not assume that every katori holds the same weight.
3. **Compare like with like.** For a reference-based estimate, the engine filters incompatible variants, methods, units and duplicates. It scales each eligible reference to the known batch and takes the arithmetic mean of the scaled quantities.
4. **Keep the evidence visible.** An inference stays distinct from a confirmed amount. If the dish is unfamiliar, contextual suggestions may still be possible. Missing evidence can leave a question for the cook.

In one verified test, **1 kg of carrots** and two compatible references produced a **175 g sugar estimate**. The app marked it inferred. In the screenshot sample, the cook described carrots in bowls without a calibrated weight, so the sugar remained unresolved. Both outcomes preserve what the cook actually said.

[Measurement rules](docs/estimation.md) · [Reference catalog and provenance](docs/catalog.md)

## Installation and Local Setup

The following PowerShell commands use Git, Python 3.13, Node.js 25 and npm. The sample works without cloud credentials.

### 1. Clone and install

```powershell
git clone https://github.com/Divya2007-hub/AndaazSe.git
Set-Location AndaazSe
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
npm.cmd --prefix backend\streaming ci
npm.cmd --prefix frontend ci
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

### 2. Start FastAPI in terminal one

```powershell
$env:ANDAAZ_PROVIDER = "local"
$env:ANDAAZ_FINAL_PROVIDER = "local"
.\.venv\Scripts\python.exe -m uvicorn backend.app.api.main:app --host 127.0.0.1 --port 8001 --no-access-log
```

### 3. Start Next.js in terminal two

From the repository root, run the following command.

```powershell
npm.cmd --prefix frontend run dev
```

Open [the local website](http://127.0.0.1:5173/) and check [API health](http://127.0.0.1:8001/health). The development server forwards requests under `/api` to FastAPI.

### Optional cloud configuration

Edit the ignored root `.env` using [.env.example](.env.example) as a starting point. Restart the backend in a **fresh terminal** without the local overrides above. Only configure the services you intend to use.

```dotenv
ANDAAZ_PROVIDER=gemini
ANDAAZ_FINAL_PROVIDER=gemini
ANDAAZ_MODEL=gemini-3.1-flash-lite
ANDAAZ_FINAL_MODEL=gemini-3.1-flash-lite
GEMINI_API_KEY=<your-server-side-key>
AWS_PROFILE=<your-local-aws-profile>
AWS_REGION=us-east-1
S3_BUCKET_NAME=<your-approved-private-bucket>
GOOGLE_CLIENT_ID=<your-web-client-id>
GOOGLE_CLIENT_SECRET=<your-web-client-secret>
```

Register `http://127.0.0.1:5173/api/auth/social/google/callback` for local Google sign-in. Use the same hostname throughout the flow.

**AWS access is project-specific.** The [Python cloud adapter](backend/app/integrations/cloud.py) and [streaming worker](backend/streaming/transcribe.mjs) check approved identities and storage destinations. A different AWS account needs its own reviewed policy and matching checks. Changing the bucket variable alone is insufficient.

## AWS Deployment

The live demo runs on one **ARM64 EC2 t4g.small** in Northern Virginia. Docker Compose runs Caddy and the FastAPI application. FastAPI serves the exported Next.js frontend and the API. Caddy redirects HTTP to HTTPS, manages the certificate and forwards secure WebSocket connections.

- DuckDNS points to the host’s public IPv4 address. Update the record if that address changes after a stop and start.
- An encrypted 16 GiB gp3 disk holds the persistent Docker volume mounted at `/data`. SQLite account and recipe data survive container replacement. The deployment uses a single host.
- The EC2 runtime role supplies temporary AWS credentials for Transcribe and S3. A separate deployment role handles infrastructure and budgets. The server does not depend on a developer laptop or AWS CLI session.
- The production Google callback is `https://andaazse.duckdns.org/api/auth/social/google/callback`.

[ARM64 build and hosting notes](docs/hackathon-hosting.md) · [Deployment access](docs/deployment-access.md) · [Compose configuration](deploy/compose.yaml) · [Caddy configuration](deploy/Caddyfile)

## Testing

**205 automated tests passed** in the verified workspace on 19 December 2026. This count includes 203 backend tests and 2 frontend audio tests. Live checks are separate.

```powershell
.\.venv\Scripts\python.exe -m pytest backend/tests -q
node --test frontend/tests/*.test.mjs
```

| Check | Observed result |
| --- | --- |
| Public HTTPS and WebSockets | Homepage, studio, cookbook and health endpoint responded. The authenticated speech socket streamed audio through the public host. |
| Amazon Transcribe Streaming | Real service, synthetic English audio. The final transcript was “Add 1 cup of rice and 2 cups of water.” The saved recipe displayed both quantities correctly. |
| Amazon S3 | A temporary audio object was uploaded with AES-256 encryption, read back byte-for-byte and deleted. An independent check returned 404. |
| Strands and Gemini | Live inference called recipe reconstruction, retrieval, arithmetic averaging, pending resolution and validation tools. The full conversation was reconciled with Gemini. |
| Cookbook and PDF | A browser walkthrough opened the saved sample in the magazine, displayed the utensil editor and downloaded a one-page PDF. Password sign-in and recipe persistence were verified on the public host. |
| Google OAuth | Local sign-in succeeded. Google accepted the production callback and reached its sign-in page. A completed production account session remains unverified. |

The public speech check used synthetic audio. Physical microphone capture in a real kitchen and live Hindi accuracy still need field verification.

## Privacy and Security

- Recording requires explicit consent. Saving original audio privately to S3 is a separate, optional choice. Users can delete a recording while keeping the recipe.
- Cloud transcription sends audio to Amazon Transcribe. Browser speech may use the browser vendor’s service. Hosted recipe processing may send transcript text to Gemini.
- Authenticated accounts use separate recipe workspaces. Production session cookies are secure and HTTP-only. Keep server secrets outside Git and the frontend bundle.
- Public visitors do not need AWS credentials, a Gemini key or local AI software.

## Limitations and Future Scope

Background noise, overlapping voices and regional pronunciations can affect transcription. A missing calibration or a sparse reference set can leave measurements unresolved. Review estimates and cooking cues before sharing a recipe.

The demo reserves streaming time against a configurable **50-minute monthly allowance shared across accounts**, separate from the 15-minute recording limit. A new stream may be declined if its reservation would exceed the allowance. AWS budget notifications do not stop spending.

Future priorities include real-kitchen speech evaluation, broader licensed regional references and testing more household utensil calibrations.

## Hackathon

Built for the **AWS WeMakeDevs Winter Hackathon**.

## Cook Mode and private circles

Choose **Cook Mode** to search personal and public recipes or enter comma-separated pantry items. Matching uses ingredient names and aliases. Set the original serving count if it is missing. Ingredient quantities and exact matching measurements in steps scale together. Check partial additions manually. Substitutions and serving changes stay in the current view.

Under **Collaborators**, create a circle using a nickname. A host can issue one single-use invitation at a time, valid for 24 hours. Each member selects their own recipes. A circle shares a read-only view of saved changes, cover and title. Removing a member withdraws their contributions. Deleting a circle leaves each cook’s personal recipes intact.

Enable private voice storage during recording to keep the original audio. Circle sharing requires a separate choice per recipe and the speaker’s permission. Saving a checked voice option shares the current clips with all current and future members. Access is checked on every playback request, including range requests. Removing access cannot recall downloaded or buffered audio. Public Discover snapshots exclude voice, private identifiers, transcripts and personal photos.
