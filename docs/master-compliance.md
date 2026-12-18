# Andaaz Se master prompt review

The final hackathon correction supersedes the original cloud scope. Required integrations are Strands Agents with Ollama, Amazon Transcribe and Amazon S3. SQLite remains the authoritative database. The original section numbers below are retained for traceability.

## Implemented locally

The recorder requests microphone access only. The previous capture controls, frame routes, image analysis, dependencies and consent fields were removed. The production policy explicitly denies camera access. Old databases and archived objects were left untouched. Automated checks cover retired endpoints.

| Section | Status | Evidence and remaining work |
|---|---|---|
| 1. Vision | Partial | Spoken segments reconstruct an editable recipe with original language and quantities. Local vocabulary and clause rules can miss unfamiliar speech. |
| 2. Stack | Partial | Next.js static export replaces Vite and reuses the React client router. TypeScript, Tailwind, Lucide, Framer Motion, MediaRecorder, manifest, service worker, FastAPI, REST, sockets, Boto3 and Strands are present. See the provider guide for hosting details. |
| 3. Website | Local pages implemented, cloud partial | Landing copy, example and recording CTA lead to the authenticated studio. Language, large controls, duration, live transcript, recipe and pending measurements share one screen. Browser recognition is selectable. Automatic selection covers Hindi and English. |
| 4. Measurement | Arithmetic implemented, evidence limited | All eligible distinct validated published records in the selected compatible group contribute equally after normalization. See [rules and exclusions](estimation.md). Confirmed quantities, inference, pending and needs-confirmation are distinct. Corrections are explicit. Confidence is heuristic. Historical preferences stay separate. Some dishes lack comparable data. |
| 5. Pending variables | Local workflow implemented | SQLite retains phrases, estimates and revisions. Processing runs alongside capture and recalculates with new evidence. Silence shows a listening message and never completes a session. Inference runs locally alongside recording. |
| 6. Agents | Seven roles implemented, reasoning partial | See below. Direct SDK tools work locally. Free-form language understanding and contradictory sequence detection remain limited. |
| 7. Knowledge | Partial | Published measurement subsets cover all eight priority dishes including [Besan Ladoo](https://www.cookwithmanali.com/besan-ladoo/). Personal evidence is separate. Some method, serving, time and cue data are absent. Sources have differing licenses. Validation checks data and provenance fields, without independent verification of every author. |
| 8. Processing | Implemented locally | Actual capture shutdown, transcript drain, optional archive transfer, ingredient processing and final reconciliation drive status changes. No artificial percentages. No second cloud transcription pass. |
| 9. Recipe | Local workflow implemented | Overview, original wording, numbered steps, quantity labels, evidence, editing, serving metadata, save, copy, share and PDF download. Share depends on device support. Canvas PDF preserves rendered scripts but lacks selectable text. S3 export unverified. |
| 10. Design | Implemented, evaluation partial | Cream and terracotta styling, food imagery, large recording controls and responsive layouts. Mobile-size browser checks cannot establish usability for elderly cooks or all devices. |
| 11. Models | Partial | Sessions, recording metadata, segments, ingredients, steps, revisions and recipes are represented across SQLite and derived state. No additional cloud database is required. |
| 12. Exact demo | Conditional | The sample yields Gajar Ka Halwa, two bowls of carrots, two spoons of ghee, unresolved sugar and milk, and all six instructions. Without a bowl weight, gram-based inference would invent a conversion. A test-only confirmed 250 g per bowl yields 500 g carrots and 87.5 g inferred sugar. A subsequent explicit 80 g correction becomes confirmed. |
| 13. Engineering | Partial | Account checks, consent, API validation, private presigned upload proxy, deletion, ten-minute and 60 MiB recording limits, local demo, configuration examples, tests and a production environment example are present. Cloud security, fallback and deployment validation remain open. |
| 14. Delivery | Local changes completed | Existing components reused. [Setup and commands](../README.md) and [deployment review](aws-integration.md) are available. Phase 8, provisioning and public deployment were excluded. |

## Strands execution and verification

The selected Strands transcription agent (Gemini in production or Ollama locally) infers intent and calls reconstruct_recipe. Its argument is limited to a category. A successful paired Strands tool request and result plus validated extraction are necessary for the model label. The remaining tools run by direct SDK dispatch. This is one model decision with deterministic specialists. The model can recover missing technique or ingredient suggestions for review, never set measurements, change confirmed events, or supply reference data.

| Responsibility | Execution |
|---|---|
| Transcription understanding | Ollama intent, current_recipe normalization and original wording |
| Ingredient extraction | normalizations and propose_events |
| Recipe context | similar_recipes and resolve_pending |
| Measurement intelligence | calibration and calculate_reference_average |
| Cooking instructions | instructions and preserved cues |
| Validation | validate_recipe and final warnings |
| Assembly | final_method builds ordered recipe JSON for review and PDF |

The tool plan previews estimates. After validation the SQLite projection recalculates them against committed events and retains revision history. Fallback runs local extraction. The service status and individual segment provider distinguish fallback from verified inference.

## Hosted inference verification

The production example pins gemini-3.1-flash-lite after checking the account's Google model list. A gemini-3.8-flash attempt timed out and produced labeled fallback. The pinned model passed two synthetic live inference requests, one measured addition and one pending direction. Both produced paired Strands function calls and results. The deterministic engine retained 1,000 g confirmed carrots and calculated 175 g inferred sugar from two references.

An isolated local HTTPS run with production settings and Edge verified four additional real Gemini classifications across two consented recordings. The demo without consent stayed local. The test used a synthetic microphone, simulated speech recognition and Transcribe transport, intercepted storage and a temporary SQLite database. Review, save and PDF generation passed. The temporary self-signed certificate prevented service worker registration. Public TLS, a physical microphone and live AWS were outside this provider test.

## Prior local Ollama results

- 139 automated backend tests and two Node tests passed. Pytest isolates local and hosted model endpoints. The Next.js production build and TypeScript checks passed.
- The separate live check used Ollama llama3.2:latest on CPU. Five actual model tool calls passed across English, Hinglish, Hindi and Gujarati. An unfamiliar folding instruction became a review suggestion. Two compatible published references produced 175 g inferred sugar for 1 kg confirmed carrots. That calculation is test evidence, never a universal recommendation.
- Edge at 390 × 844 used a synthetic silent microphone and real MediaRecorder. Browser recognition and Transcribe socket data were simulated. All five segment responses identified verified Ollama calls. Silence, final transcript drain, master sample, review, save, PDF signature and consented upload interception passed. No physical microphone, live cloud transfer, hosted endpoint or public deployment was tested.
- The model can misclassify speech. An early Gujarati trial hit a token limit and correctly fell back. The revised prompt supplies cue hints. A passing example does not establish general language accuracy.

- Local Docker build passed. The temporary container returned healthy, served /studio and imported both the Strands Ollama provider and Transcribe worker SDK. HTTP and authenticated WebSocket checks also passed through Next.js. An unreachable local Ollama endpoint produced a ConnectError, a labeled rules fallback and the correct 1,000 g carrot total.

See [model and AWS configuration](aws-integration.md) for remaining readiness checks.
