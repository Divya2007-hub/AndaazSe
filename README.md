# Andaaz Se ??? Preserving Generations of Taste

Phase 2 includes the live manual studio, review, family cookbook and printable viewer. No AWS account or keys are needed.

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

Choose Start Cooking and create or resume a session. Manual events are the only input in this phase. Finish Cooking opens review. Editing a completed recipe undoes completion. Saving completes it again and stores a snapshot with the reviewed version. A new save from the same session replaces its snapshot. Deleting the cookbook entry preserves the cooking session and event history.

The studio URL restores the session on refresh. Timer and resume information are local to the browser. Family notes are drafted per tab. Cookbook data is shared by all clients of this local SQLite database. Use only on a trusted machine.

See [local asset credits](docs/assets.md). FastAPI uses port 8001 to avoid an existing process on 8000. The pytest command uses a unique temporary directory to avoid Windows permissions on previously created caches.
