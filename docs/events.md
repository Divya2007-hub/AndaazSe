# Local event API

POST /sessions creates a session. GET /sessions/{sid} and /sessions/{sid}/state return the current projection. Connect to /sessions/{sid}/ws for an initial snapshot and subsequent full snapshots. GET /health checks availability.

POST /sessions/{sid}/events accepts JSON such as

```json
{"id":"06ce5d4d-4032-4afd-a1f1-a8aef29a41b5","action":"add","transcript":"About 180 g sugar","ingredient":"sugar","quantity":"180","unit":"g","estimated":true,"source":"manual"}
```

Reuse the UUID on retries. Duplicate IDs return 409. Omitted IDs are generated, so identical text with new IDs represents separate additions. SQLite insertion order governs replay. Invalid writes roll back.

- add records a distinct contribution. Names are trimmed and case folded. Use consistent singular or plural spelling. kg becomes g. Volumes normalize to ml with 5 ml per tsp, 15 ml per tbsp and 240 ml per cup. Counts stay in pieces. Mixed incompatible units are rejected. Quantities are decimal strings on output.
- plan holds an addition until confirm references its UUID in target. The confirmation ID identifies the resulting contribution. Confirmation records that the addition happened. Its amount may still be estimated.
- suggest stores the latest suggestion per ingredient independently. No ratio adjustments are inferred.
- remove drops all recorded contributions for the named ingredient. replace does the same and adds the specified replacement using the supplied quantity and unit.
- instruction and cue retain the transcript. Source may be manual, visual, speech or system.
- PATCH /sessions/{sid}/events/{target} with transcript, quantity and optional estimated replaces one active contribution in its original unit. Estimated defaults to false. Any estimated contribution marks the total estimated.
- POST /sessions/{sid}/events/{target}/undo with transcript reverses the latest active event. Earlier edits require undoing later events first. History retains all entries.
- POST /sessions/{sid}/complete with transcript marks completion. GET /sessions/{sid}/final then returns the structured state including history. Undo completion to resume.


The studio accepts manual events, including planned additions, suggestions, instructions and visual cues. Use one local worker for socket subscriptions. See README.md for browser capture and speech limitations. The local API has no authentication.

PUT /recipes/{sid} saves a completed version with title, category, family and tips. GET /recipes and GET /recipes/{sid} retrieve snapshots. PATCH /recipes/{sid} changes favorite status. DELETE /recipes/{sid} removes only the saved snapshot.

The carrot, sugar, milk and ghee amounts in test_final are test data only.
