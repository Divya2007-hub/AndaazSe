# Andaaz Se - Preserving Generations of Taste

Phase 6 adds opt-in AWS services to the existing cooking studio. The local recipe engine, reference catalog and cookbook still work without live inference.

## Phase 6 cloud status

See [AWS setup, privacy, limits and verification](docs/aws-integration.md). In a new session, expand **Cloud consent & usage** to choose services before recording. No cloud media is sent by default. Keep the local backend and its SQLite data private.

Live checks on 17 December 2026 verified STS, one short Amazon Transcribe English stream, and S3 upload, retrieval and deletion. Nova Lite rejected both text and image requests. Bedrock is paused locally and the recipe engine falls back to local rules. Strands executes a fixed plan of eight tools for finalized segments. No cloud infrastructure was created.

The streaming worker uses the official AWS SDK for JavaScript on the backend. Install its packages separately from Vite. Use the existing developer CLI login for AWS. See the integration guide for renewal instructions.

## Phase 5 demonstration

Open [the studio](http://127.0.0.1:5173/studio), start a session and submit each line through Typed transcript fallback.

1. **Ek kilo gajar daal di.** Check the recorded 1,000 g of carrots.
2. **Thodi si cheeni daal di.** Open Why this estimate? Inspect the demo assumptions and leave the suggestion pending.
3. **Do gajar aur daal di.** The ledger now shows an extra provisional 100–144 g. Inspect the sugar revision. No recorded sugar has changed.
4. **Thodi aur cheeni daal di.** Two unresolved additions now share a combined range. No individual sugar amount is assigned. Alternatively, accept the first estimate before this line to test the remaining-gap calculation.
5. **Thoda sa ghee aur daal diya.** Review ghee independently.
6. **Stir until golden.** Then submit **Ready to serve** and confirm completion.
7. In review, enter known measurements, accept estimates, or use Keep unknown. Include explanations if desired, verify the method and save. Open the cookbook to see the saved snapshot.

To try calibration, apply a local profile in Cooking profile & calibration. Enter your own measured value for a pinch of cardamom, explicitly confirm it, and submit **Ek chutki elaichi**. Editing the saved size revises pending suggestions only.

The [dataset and estimation guide](docs/estimation.md) covers sources, import, limitations and arithmetic. The 36 records include six published measurement sets and 30 synthetic fixtures. The small-addition percentage is a demonstration heuristic. These figures are not recommended measurements.

## Windows PowerShell

Already installed in this workspace. For a fresh checkout with Python 3.13 and Node 25 run once

```powershell
Set-Location C:\Users\DIVYA\Desktop\AndaazSe
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
npm.cmd --prefix backend\streaming ci
npm.cmd --prefix frontend ci
```

Start FastAPI in terminal 1

```powershell
Set-Location C:\Users\DIVYA\Desktop\AndaazSe
.\.venv\Scripts\python.exe -m uvicorn backend.app.api.main:app --host 127.0.0.1 --port 8001
```

Start Vite in terminal 2

```powershell
Set-Location C:\Users\DIVYA\Desktop\AndaazSe\frontend
npm.cmd run dev
```

Open [the recorder](http://127.0.0.1:5173/) or [interactive API docs](http://127.0.0.1:8001/docs). Stop each server with Ctrl+C. The Vite development server proxies /api including WebSockets. The static build needs an equivalent proxy.

From the project root, verify with

```powershell
.\.venv\Scripts\python.exe -m pytest -q -p no:cacheprovider --basetemp="$env:TEMP/andaaz-$([guid]::NewGuid())"
npm.cmd --prefix frontend run build
.\.venv\Scripts\python.exe backend\tests\smoke.py
```

The smoke test requires both servers and saves a sample session. SQLite defaults to andaaz.sqlite in the working directory. Optionally set $env:ANDAAZ_DB before starting the backend. The example env file is a reference only.

See [event semantics](docs/events.md) for API details and limitations.



## Cookbook workflow

Choose Start Cooking and create or resume a session. Choose typed transcripts, browser speech or manual events. Finish Cooking opens review. Editing a completed recipe undoes completion. Saving completes it again and stores a snapshot with the reviewed version. A new save from the same session replaces its snapshot. Deleting the cookbook entry preserves the cooking session and event history.

The studio URL restores the session on refresh. Timer and resume information are local to the browser. Family notes are drafted per tab. Cookbook data is shared by all clients of this local SQLite database. Use only on a trusted machine.

See [local asset credits](docs/assets.md). FastAPI uses port 8001 to avoid an existing process on 8000. The pytest command uses a unique temporary directory to avoid Windows permissions on previously created caches.

## Phase 3 capture

Open /studio on localhost or HTTPS. Enable devices explicitly. Turn off a preview input before switching it. Choose front/rear preference or a device after permissions reveal the list. Device selection is fixed while recording. Toggling during recording disables the track (black video or silence). Pause suspends capture and transcription but leaves the preview open. Finish recording releases devices. The browser holds the latest media blob up to approximately 64 MB. Download it before another recording, refresh, navigation or Finish Cooking. No full recording is uploaded.

Select hi-IN or en-IN. The browser development speech provider may send audio to a browser vendor and may use the system default mic regardless of recorder selection. Offline operation and accurate Hinglish recognition are not guaranteed. Amazon Transcribe is separately opt-in. For typed input, submit one or more related clauses per segment without enabling devices.

- Completed actions like "Ek kilo gajar daal di" and "I added 100 grams of sugar" update totals. Try "Do sau gram cheeni", "Aadha kilo gajar" or "One litre milk" for a proposal. Supported foods include carrots, milk, ghee, sugar, cardamom and salt.
- Plans like "I will add 10 grams sugar" stay pending. "Thodi si cheeni" and "Ek chutki elaichi" remain unresolved. Use manual events to supply quantities. Text corrections preserve the original and do not rewrite accepted quantities. Use Edit additions or Undo to change the recipe.
- "Hamara halwa ban gaya", "Hamara khana taiyar hai", "Recipe complete", "Ready to serve" and "Cooking finished" prompt for review. No phrase automatically completes a session.
- Final text retries from localStorage using stable IDs. Identical speech finals within four seconds are suppressed, which can also suppress intentional repeats. Interim text is never submitted. Use one active capture tab per session.
- With consent, the studio uploads compressed JPEG frames at the selected interval and near finalized text. Maximum 640 pixels on the client, 800 pixels and 200000 bytes on the server. SQLite stores up to 100 frames per session and 1000 across all sessions. Delete individual frames in Visual evidence. Missed frames are not retried. Deleting a recipe does not erase capture records. No visual inference runs.

The session API adds GET /capture, PUT /recordings/{rid}, POST /segments, PATCH /segments/{key}, POST /segments/{key}/confirm, POST /frames/{rid}?timestamp=... and GET or DELETE /frames/{key} beneath /sessions/{sid}. See /docs for schemas. Reinstall backend requirements to include Pillow. Run the speech adapter test from the project root with Node 25.

```powershell
node --test frontend/tests/speech.test.mjs
```

## Phase 4 contextual reconstruction

Start the servers as above. Local rules are deterministic and need no model, internet or AWS account. The browser speech service has separate connectivity requirements. The provider label shows the source of the most recent extraction. The complete transcript is retained in SQLite. The provider receives the current segment and a bounded summary with up to five recent turns, twenty additions, ten plans, ten pending proposals and selected stage, correction, ingredient and evidence references. Frames are linked within 15 seconds by capture time. Frames are sent for inference only with explicit visual consent and an available provider.

Try these typed segments in order.

1. Masala chai
2. I added 1 litre milk and 100 g sugar
3. Actually 50 g sugar
4. Stir and simmer
5. Ek chutki elaichi
6. Ready to serve

Confirm the correction to change just the sugar. Confirm completion to open review. Supply a quantity and unit for cardamom or dismiss it before saving. A review decision against a completed draft records reopening, the change and completion in one transaction. Undo retains the historical decision. For an already accepted event, correcting transcript text alone does not change totals.

The session state includes context and individual contributions in lots. POST /sessions/{sid}/proposals/{pid} accepts a decision with optional ingredient, quantity, unit, estimated or dismiss fields. GET /sessions/{sid}/reasoning lists proposal data and decisions. The audit is separate from active recipe totals. Use one server worker. Old transcripts are preserved without automatic reprocessing.

### Optional providers

Set environment variables in the backend PowerShell before starting Uvicorn. The example file is documentation only.

```powershell
$env:ANDAAZ_PROVIDER = "ollama"
$env:ANDAAZ_MODEL = "llama3.2:latest"
```

Use an already installed local model with structured output support on 127.0.0.1:11434. No model downloads run. Model results require review. Provider errors, invalid output or missing known measurements trigger deterministic fallback. Return to the default with $env:ANDAAZ_PROVIDER = "local" and restart the backend.

For current Bedrock configuration use the [Phase 6 integration guide](docs/aws-integration.md).
