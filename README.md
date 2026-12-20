# Andaaz Se — अंदाज़ से

**Preserving generations of taste through AI.**

[![Speech recognition with Amazon Transcribe](https://img.shields.io/badge/Speech-Amazon%20Transcribe-986017)](#system-architecture)
[![Agents built with Strands](https://img.shields.io/badge/Agents-Strands-486345)](#system-architecture)
[![Model provider Google Gemini](https://img.shields.io/badge/Model-Google%20Gemini-365C8D)](#technology-stack)
[![Hosted on AWS EC2](https://img.shields.io/badge/Hosting-AWS%20EC2-A44324)](#aws-deployment)

[**Live demo**](https://andaazse.duckdns.org) · [Recording studio](https://andaazse.duckdns.org/studio) · [My Cookbook](https://andaazse.duckdns.org/cookbook) · [Screenshots](#application-screenshots) · [Run locally](#installation-and-local-setup)

![Andaaz Se homepage with a thali and the message “Recipes aren't measured. They're remembered.”](docs/screenshots/home.webp)

> **Try it without a microphone.** Create a password account, open **New recording**, then expand **Recording options & privacy**. Under **Transcription**, choose **Try a sample recipe** and click **Try the sample**. Review the Gajar Ka Halwa recipe, select an ingredient to adjust it, then save it. Open the saved recipe to download its PDF. The sample uses prepared text.

## Problem Statement

Traditional Indian recipes often rely on intuitive measurements such as “थोड़ा सा”, “एक कटोरी” and “अंदाज़ से”. A grandmother knows which bowl she means and how the carrots should feel before she adds milk. A beginner reading a list of ingredients may miss both details. When that knowledge stays in one kitchen, it can disappear between generations.

## Our Solution

Andaaz Se turns natural cooking conversations into structured, editable recipes. The cook can keep talking while quantities remain uncertain. At the end, the app reviews the entire transcript, groups repeated additions and prepares numbered instructions. The family can revisit the original words alongside the recipe.

## Key Features

On the [homepage](https://andaazse.duckdns.org), try the **masala chai** example without signing in. Choose one to eight cups, adjust the spices and sweetness, then preview the magazine page. The example saves nothing. The homepage also features the three most recently published or refreshed cookbooks.

Choose **Start Recording** or **Explore Cookbook** to continue through sign-in. Use a password account or Google where configured. After sign-in, the app takes you back to the destination you chose.

| Signed-in navigation | What you can do |
| --- | --- |
| [Discover](https://andaazse.duckdns.org/discover) | Search community cookbooks, see the weekly top ten and find recommendations. |
| [My Cookbook](https://andaazse.duckdns.org/cookbook) | Edit saved recipes, design your magazine and choose what to publish. |
| [Collaborator](https://andaazse.duckdns.org/circles) | Invite people into a private kitchen circle and exchange selected recipes and voice recordings. |
| [Profile](https://andaazse.duckdns.org/profile) | Check your recipe count, top recipes and favourites, or sign out. |
| [Start Recording](https://andaazse.duckdns.org/studio) | Capture a cooking conversation and turn it into an editable recipe. |

### Record, review and export

1. **Record with consent.** Capture up to 15 minutes of active audio. Pause, resume or end the recording yourself. Silence alone does not end it. Live transcription options include English, Hindi, Gujarati and mixed speech, depending on the provider.
2. **Review the draft.** The app uses the full transcript to reconstruct ingredients, steps, timing, texture, heat and pressure-cooker whistles. For supported Hindi and Gujarati names, the editor shows the local label first and English in brackets. English recordings keep English labels.
3. **Check the amounts.** If the cook says to add milk and later suggests extra milk if needed, the editor groups the optional addition under the same image. Edit each amount separately. Calibrate a katori, glass, cup or spoon and compare the original and edited amounts.
4. **Confirm suggestions.** For example, if a chai recipe calls for a little ginger, the app can suggest 2 g per serving. Accept or correct the estimate before saving. Tap an amount to edit it, then confirm. Add a dish photo under the title during review.
5. **Save privately, then export.** Open the saved recipe to edit, copy or download it. The PDF lists ingredients and amounts in two columns, followed by numbered instructions. Resolve missing required quantities and unconfirmed estimates if export is blocked.

### My Cookbook

Recipes appear oldest first in the numbered index and inside the magazine. **Customize book** lets you change the title, pen name and cover. Choose a complete magazine design such as **Royal thali**, **Mango season** or **Cocoa studio**, or combine six colours with seven photos. **Public recipes** controls publication separately.

Open the cover to see the table of contents. Search, favorites and category filters narrow the choices on the desk. Every choice opens the same complete private book. Use **Contents**, the arrows, a drag or a swipe to browse. Escape closes the issue. Page numbers are calculated for the current screen and language, so they can differ between desktop spreads and single mobile pages.

### Recipe photos and ingredient artwork

On a draft or inside **Edit Recipe** for a saved dish, use **Upload dish photo**, **Replace dish photo** or **Remove photo** to manage its private cover image (JPEG, PNG or WebP up to 8 MB and 20 megapixels). The server compresses the dish photo to WebP (up to 200 KB) and sends the compressed image to Google Gemini for food and safety screening before storage. Uploads require a configured Gemini key and image-capable model. Failed or unavailable checks leave the existing image unchanged. Automated moderation can make mistakes. Only the finished dish or drink photo can be changed.

The reader prefers the saved photo and existing local artwork. The shared, read-only SQLite database at `backend/data/food-photos.db` adds 252 compressed Wikimedia Commons photos (159 dishes and drinks, 93 ingredients) indexed under 446 names and aliases. See the [photo credits and licences](docs/food-photos.md). Public and collaborator book views use only local matches for lookups. In private editing and reading views, a missing match can still use the cached Wikimedia search. Illustrations fill remaining gaps.

The editor, saved recipes and magazine share 215 AI-generated ingredient illustrations and an illustrated Paneer Butter Masala cover. The local catalog matches complete names and common English, Hindi, Hinglish and Gujarati aliases before trying the online image service. To add an ingredient, place a square WebP in frontend/public/ingredients and register its filename and aliases in frontend/src/components/foodCatalog.ts.

### Reading in English or Hindi

In the open magazine, use **Language** beside **Contents** to switch from the default English view to Hindi. English and Hindi use the browser's on-device Translator API and may require a language pack. If local translation is unavailable, signed-in readers can opt in to sending printed text to Gemini. Translation only changes the magazine view. The original transcript, measurements, editor and PDF remain unchanged. If the browser cannot translate or the result changes numeric tokens, the reader keeps the previous version.

### How quantity suggestions work

For phrases like *thoda sa* or *itna sa*, the app compares missing amounts with matching public Andaaz Se recipes. Each published book contributes at most one recipe. The comparison uses measured ingredients shared with the current batch and takes the median of at least two consistent estimates. Private recipes from other accounts and private circles stay out of the comparison.

For example, one cup each of milk and water gives a starting estimate of about 3 cardamom pods and 1.9 teaspoons of tea leaves using the [chai references](docs/catalog.md#chai-comparisons). The cook can tap a quantity to change it before confirming. If the evidence is insufficient, the editor can still ask for a measurement.

The quantity comparison uses the published catalog in [references.json](backend/data/references.json). Clear cup and measuring-spoon amounts can now provide a scale. Stated servings can help when no compatible main ingredient is measured. For example, [Nebraska Extension](https://food.unl.edu/recipe/strawberry-banana-smoothie/) and [Downshiftology](https://downshiftology.com/recipes/strawberry-banana-smoothie/) give a milk range of 120–160 ml per banana under the catalog's 240 ml cup convention. Reference amounts are suggestions until reviewed. Saved recipes keep their reviewed amounts.

### Discover and share

Sign in to search **Discover** by dish, ingredient, cookbook title or author. Anyone with a direct public book can open it without signing in.

In **My Cookbook**, open **Public recipes** and select the recipes to publish. Each published recipe is a snapshot of the method, tips and quantities. Review the text for personal details first. Publish again to refresh edited recipes, or clear the selection and save to withdraw the book. Deleting a saved recipe also withdraws it from publication.

**Trending** ranks up to ten published recipes by distinct signed-in accounts or anonymous browser identifiers in the last seven days. These counts are approximate. **Recommended** compares public recipes with saved ingredients and cuisines in the browser and skips dishes already in the reader's cookbook.

### Profile and favourites

**Profile** shows your total saved recipes and ranks your top recipes by the number of other signed-in readers who have favourited each one. Each reader counts once per recipe. Your own heart does not increase your ranking. Use the heart in My Cookbook or on an open community recipe to add it to your favourites. **Sign out** appears last.

### Collaborator and private voice playback

Create a kitchen circle with a nickname or join one with a single-use invitation. The host can replace or cancel the active code, which expires after 24 hours. Each member chooses which recipes to contribute. Members can read one another's shared books and see saved edits as they happen.

| Who can open it | What they can see | Original voice |
| --- | --- | --- |
| Cookbook owner | Private recipes, photos and transcripts | Available when the cook opted into private audio storage |
| Current circle members | Selected recipes, book title and cover, without private uploads or transcripts | Only clips explicitly shared for that recipe with the speaker's permission |
| Public readers | Published snapshots without personal photos, account details or transcripts | Never included |

Enable private audio storage during recording to preserve the cook's voice. Replay available clips during review, on saved recipes and in the private magazine. Sharing voice with a circle is a separate choice per recipe. It gives **current and future members** access to the selected recipe's current clips.

Members can leave, and the host can remove members or delete the circle. Departing members' contributions leave the circle. Personal recipes remain intact. The server checks access on each audio request, including requests for part of a recording. Revoking access cannot recall buffered or downloaded audio.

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
    M -->|"Reviewed quantities"| N["Recipe PDF"]
    M -->|"Publish selected snapshots"| P["Discover"]
    M -->|"Share selected recipes"| Q["Read-only circle books"]
    B -->|"Optional audio storage consent"| O["Backend upload to private Amazon S3"]
```

During recording, final speech segments update the recipe while the transcript remains available. At completion, the model can reconsider earlier fragments in context. If inference is unavailable, local rules can still process the transcript. Unsupported measurements can remain open for review.

Each account has its own SQLite recipe workspace. Shared records track accounts, circle membership, invitation digests, public snapshots, readership and favourites. The backend streams private S3 audio through authenticated requests.

## Application Screenshots

These screenshots show the current frontend running locally. The cooks, books, voice entries and activity counts are sample data. Select any image to enlarge it.

### Try it on the homepage

![Interactive Masala Chai example with cup, spice and sugar choices beside the recipe preview](docs/screenshots/chai.webp)

### Record and review

| Recording studio | Language and voice consent |
| --- | --- |
| ![New recording button on the kitchen counter](docs/screenshots/studio.webp) | ![Separate consent for recording and private audio storage](docs/screenshots/record.webp) |

| Draft and photo upload | Measurement editor |
| --- | --- |
| ![Masala Chai draft with scaled tea and cardamom suggestions](docs/screenshots/review.webp) | ![Editing a suggested amount of tea leaves](docs/screenshots/editor.webp) |

### Build a personal cookbook

| My Cookbook | Magazine reader |
| --- | --- |
| ![Sunday Kitchen cover beside its numbered recipe index](docs/screenshots/cookbook.webp) | ![Masala Chai spread with the language menu and private voice control](docs/screenshots/magazine.webp) |

[Open the saved recipe view](docs/screenshots/saved.webp) to see where the cook can play a private recording or download the PDF.

| Cover design | Public recipes |
| --- | --- |
| ![Premium magazine covers, colours and photo choices](docs/screenshots/design.webp) | ![Three recipes selected for publication in Discover](docs/screenshots/publish.webp) |

### Discover recipes and follow your favourites

| Community library | Profile |
| --- | --- |
| ![Search bar and four cookbooks from different cooks](docs/screenshots/discover.webp) | ![Recipe count, top recipes and personal favourites](docs/screenshots/profile.webp) |

| Trending | Recommended |
| --- | --- |
| ![Recipes ranked by distinct readers this week](docs/screenshots/trending.webp) | ![Personalised suggestions with matching ingredients](docs/screenshots/recommended.webp) |

### Private sharing and export

| Collaborator | PDF export |
| --- | --- |
| ![Private circle with member cookbooks, recipe checkboxes and voice permissions](docs/screenshots/circle.webp) | ![Masala Chai PDF with two ingredient columns, instructions and a family tip](docs/screenshots/pdf.webp) |

## Innovation

**What does “थोड़ा और” mean after 200 g of sugar?** The 200 g stays in the record. The second phrase describes an addition of unknown size. A suggested batch total must never be counted as another full addition.

1. **Listen across sentences.** The model uses the full multilingual conversation to connect quantities, ingredients and actions. The original transcript stays available for comparison.
2. **Use the cook’s own measures.** A household bowl can be calibrated for a particular ingredient. The app does not assume that every katori holds the same weight.
3. **Compare like with like.** For a reference-based estimate, the engine filters incompatible variants, methods, units and duplicates. It scales each eligible reference to the known batch and takes the arithmetic mean of the scaled quantities.
4. **Keep the evidence visible.** An inference stays distinct from a confirmed amount. If the dish is unfamiliar, contextual suggestions may still be possible. Missing evidence can leave a question for the cook.

In one verified test, **1 kg of carrots** and two compatible references produced a **175 g sugar estimate**. The app marked it inferred. In the built-in halwa sample, the cook described carrots in bowls without a calibrated weight, so the sugar remained unresolved. Both outcomes preserve what the cook actually said.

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
ANDAAZ_FINAL_MODEL=gemini-helium
GEMINI_API_KEY=<your-server-side-key>
AWS_PROFILE=<your-local-aws-profile>
AWS_REGION=us-east-1
S3_BUCKET_NAME=<your-approved-private-bucket>
GOOGLE_CLIENT_ID=<your-web-client-id>
GOOGLE_CLIENT_SECRET=<your-web-client-secret>
```

Helium uses HIGH thinking only for consented whole-recipe reasoning. Routine processing uses Flash-Lite. A failed primary attempt falls back once to Gemini 3.1 Flash-Lite within the session budget, then to local rules. The single worker limits Helium to five attempts per minute and 30 per rolling day in memory. Restarting resets these local counters. Google enforces the actual shared project quotas.

Register `http://127.0.0.1:5173/api/auth/social/google/callback` for local Google sign-in. Use the same hostname throughout the flow.

**AWS access is project-specific.** The [Python cloud adapter](backend/app/integrations/cloud.py) and [streaming worker](backend/streaming/transcribe.mjs) check approved identities and storage destinations. A different AWS account needs its own reviewed policy and matching checks. Changing the bucket variable alone is insufficient.

## AWS Deployment

The live demo runs on one **ARM64 EC2 t4g.small** in Northern Virginia. Docker Compose runs Caddy and the FastAPI application. FastAPI serves the exported Next.js frontend and the API. Caddy redirects HTTP to HTTPS, manages the certificate and forwards secure WebSocket connections.

- DuckDNS points to the host’s public IPv4 address. Update the record if that address changes after a stop and start.
- An encrypted 16 GiB gp3 disk holds the persistent Docker volume mounted at `/data`. SQLite account and recipe data survive container replacement. The deployment uses a single host.
- The EC2 runtime role supplies temporary AWS credentials for Transcribe and S3. A separate deployment role handles infrastructure and budgets. The server does not depend on a developer laptop or AWS CLI session.
- The production Google callback is `https://andaazse.duckdns.org/api/auth/social/google/callback`.

[Automatic deployment from main](deploy/AUTO_DEPLOY.md) · [ARM64 build and hosting notes](docs/hackathon-hosting.md) · [Deployment access](docs/deployment-access.md) · [Compose configuration](deploy/compose.yaml) · [Caddy configuration](deploy/Caddyfile)

## Testing

The following results describe an earlier verification run. Run the commands below for current results.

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
