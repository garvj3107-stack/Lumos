# Lumos implementation plan

## Governing requirements

The source report is not present in this build kit, so `docs/SPEC.md` is the authoritative
requirement set. `docs/PROMPTS.md` and `docs/DESIGN.md` provide implementation and visual
guidance. No requirement-specific test table from the report is available.

## Architecture

- `backend/app/api`: versioned FastAPI routes, host/origin/token security, database-backed
  resources, image streaming, and JSON error responses.
- `backend/app/core`: configuration, security, path safety, and reusable utilities.
- `backend/app/pipeline`: bounded discovery, metadata, hash, thumbnail, embedding, quality,
  grouping, and event stages. Pausable/cancellable jobs persist progress.
- `backend/app/services`: scanning, smart-pick, duplicate grouping, moments, search, reclaim,
  glow, organise, undo, and organiser safety.
- `backend/app/db`: SQLAlchemy models, schema migrations, settings, and data reset.
- `backend/tests`: safety-first unit/integration tests using temporary directories.
- `frontend/src`: React application with the library, compare, moments, search, reclaim,
  organise, settings, and detail/selection experiences.
- `run.py`: builds or serves the frontend and starts FastAPI only on `127.0.0.1`.
- `models/`: optional locally downloaded model cache.

## Delivery sequence

1. Install and verify Python 3.11, create pinned environments/manifests, and scaffold backend,
   database, security, folder browser, and one-port launcher.
2. Implement approved-folder persistence, scan discovery/cache/control, thumbnails, library,
   photo detail, and interrupted-job resume.
3. Add pHash, real OpenCLIP/FAISS pipelines where available, face/quality scoring, duplicate
   grouping, SmartPick review, and compare actions.
4. Implement organiser dry-runs and applies with operation journaling, reconciliation, undo,
   conflict handling, cross-drive refusal, overwrite prevention, and symlink/path escape checks.
5. Implement moments, text/date search, reclaim, Glow Score, category overrides, and operation
   reporting.
6. Complete settings, GPS encryption, themes, keyboard workflows, loading/error/empty states,
   startup reconciliation, offline behaviour, and end-to-end tests.
7. Run the automated suites, launch the app, exercise the browser flows, collect honest test
   evidence, and document known limits.

## Pinned dependency baseline

- Python: 3.11.x
- FastAPI 0.115.6
- Uvicorn 0.34.0
- SQLAlchemy 2.0.36
- Pydantic 2.10.4
- Pillow 11.1.0
- pillow-heif 0.21.0
- opencv-python-headless 4.10.0.84
- ImageHash 4.3.1
- open-clip-torch 2.30.0
- faiss-cpu 1.9.0.post1
- scikit-learn 1.6.1
- mediapipe 0.10.20
- cryptography 44.0.0
- pytest 8.3.4
- httpx 0.28.1
- React 18.3.1
- React Router 7.1.1
- TanStack Query 5.62.11
- Vite 6.0.5
- Tailwind CSS 3.4.17
- Vitest 2.1.8
- Playwright 1.49.1

Versions will be corrected if platform-wheel verification proves a newer compatible pin is
necessary. No CDN fonts or runtime network dependencies are permitted.

## Risk controls

- File operations are isolated in `organiser.py`; no direct photo deletion or overwrite.
- Destinations must stay within approved roots, must not be symlinks, and must not cross drives.
- Operation rows are committed before moves and reconciled against on-disk state at startup.
- The exact/near algorithms degrade gracefully if optional ML packages or model weights are
  unavailable, but never present estimated AI results as real model results.
- A single SQLite database and bounded worker memory protect an 8 GB Windows host.
- HEIC support is conditional on `pillow-heif`; rotated EXIF images are normalized for display.
- The report PDF and Table 5.1 are unavailable. If they become available, the plan and tests
  will be extended before audit completion.

## Unclear or contradictory items

- The report PDF is missing.
- The exact organizer destination rules and default destination layout are not specified beyond
  dry-run/apply/undo.
- Model cache naming/checksum metadata is not specified; a local checksum manifest is added.
