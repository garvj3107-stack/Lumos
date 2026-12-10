# Phase prompts (paste one at a time)

## 0. Plan
Read AGENTS.md, docs/SPEC.md, docs/DESIGN.md and docs/report.pdf. Write docs/PLAN.md: architecture,
file tree, pinned versions, risks. List anything unclear or contradictory. Write no app code yet.
**You check:** the plan matches the spec; nothing extra was added.

## 1. Foundation
Scaffold backend and frontend, database and migrations, token and Host/Origin checks, folder
browser and approval, app shell with the design tokens, run.py. Verify that torch, faiss-cpu and
mediapipe install and import on this machine. Add tests.
**You check:** `python run.py` opens the app; you can approve a folder.

## 2. Scanning and library
Scan job (discovery, metadata, SHA-256, thumbnails), progress, pause/cancel/resume, Library grid
and drawer. Test with scripts/make_test_photos.py output.
**You check:** corrupt file is listed as skipped; rescan is much faster.

## 3. Duplicates and SmartPick
pHash, CLIP embeddings, FAISS, quality metrics, face/eye detection, grouping, ranking, compare view.
Model download with checksum on first run.
**You check:** copies group together; the sharp photo outranks the blurred one.

## 4. Organise and undo (the risky phase)
Dry run, apply, operation log, start-up reconciliation, undo. Write the safety tests FIRST.
**You check:** apply, then undo; every file is back where it was.

## 5. Moments, search, Reclaim, Glow Score
Build as in the spec, with their tests.
**You check:** two separate days become two events; search returns sensible results on real photo copies.

## 6. Settings and polish
All settings, GPS encryption, light theme, keyboard flow, all empty/error states. Add Playwright
end-to-end test: approve, scan, review, apply, undo.
**You check:** use it with Wi-Fi off.

## 7. Audit and evidence
Review the code against .agents/rules/safety.md and every "Done means" line. Fix failures. Then write
docs/TEST_RESULTS.md from real test runs (pass/fail, machine specs, scan time, memory, search latency),
and capture real screenshots of each screen. Report anything not working.
**You check:** rerun the tests yourself and compare.
