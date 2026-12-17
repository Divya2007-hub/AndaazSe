# Andaaz Se - Preserving Generations of Taste

Phase 3 includes local media capture, a browser transcription adapter, the studio, review, family cookbook and printable viewer. No AWS account or keys are needed.

## Windows PowerShell

Already installed in this workspace. For a fresh checkout with Python 3.13 and Node 25 run once

```powershell
Set-Location C:\Users\DIVYA\Desktop\AndaazSe
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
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

Select hi-IN or en-IN. The browser development speech provider may send audio to a browser vendor and may use the system default mic regardless of recorder selection. Offline operation and accurate Hinglish recognition are not guaranteed. No AWS connection is used. For typed input, submit one statement at a time without enabling devices.

- Completed actions like "Ek kilo gajar daal di" and "I added 100 grams of sugar" update totals. Try "Do sau gram cheeni", "Aadha kilo gajar" or "One litre milk" for a proposal. Supported foods include carrots, milk, ghee, sugar, cardamom and salt.
- Plans like "I will add 10 grams sugar" stay pending. "Thodi si cheeni" and "Ek chutki elaichi" remain unresolved. Use manual events to supply quantities. Text corrections preserve the original and do not rewrite accepted quantities. Use Edit additions or Undo to change the recipe.
- "Hamara halwa ban gaya", "Hamara khana taiyar hai", "Recipe complete", "Ready to serve" and "Cooking finished" prompt for review. No phrase automatically completes a session.
- Final text retries from localStorage using stable IDs. Identical speech finals within four seconds are suppressed, which can also suppress intentional repeats. Interim text is never submitted. Use one active capture tab per session.
- With consent, the studio uploads compressed JPEG frames at the selected interval and near finalized text. Maximum 640 pixels on the client, 800 pixels and 200000 bytes on the server. SQLite stores up to 100 frames per session and 1000 across all sessions. Delete individual frames in Visual evidence. Missed frames are not retried. Deleting a recipe does not erase capture records. No visual inference runs.

The session API adds GET /capture, PUT /recordings/{rid}, POST /segments, PATCH /segments/{key}, POST /segments/{key}/confirm, POST /frames/{rid}?timestamp=... and GET or DELETE /frames/{key} beneath /sessions/{sid}. See /docs for schemas. Reinstall backend requirements to include Pillow. Run the speech adapter test from the project root with Node 25.

```powershell
node --test frontend/tests/speech.test.mjs
```
