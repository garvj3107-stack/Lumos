# Lumos
Offline AI photo culling app. Read `docs/SPEC.md` before any work and `docs/DESIGN.md` before UI work.

## Stack
- backend/: Python 3.11, FastAPI, SQLite (SQLAlchemy), Pillow, pillow-heif, OpenCV, ImageHash,
  open_clip_torch (CPU), faiss-cpu, scikit-learn, MediaPipe, pytest
- frontend/: React, TypeScript, Vite, Tailwind, TanStack Query, React Router, Recharts, Vitest, Playwright

## How to work
- Build only the current phase. Show a plan first.
- No stubs, fake data, TODOs or dead buttons. If a feature is not built, do not show it.
- Pin dependency versions. Verify they install before writing code that needs them.
- A phase is done only when tests pass AND you have run the app and exercised it in a browser.
- Report honestly what you ran, what passed and what did not. Never invent metrics or screenshots.
- Update README commands when they change.
