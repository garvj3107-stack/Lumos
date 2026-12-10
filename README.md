# Lumos

Offline-first photo culling and organising application for Windows.

## Requirements

- Windows 10/11
- Python 3.11
- Node.js 20 or newer
- 8 GB RAM minimum
- 10 GB free disk

Check:

```bat
py -3.11 --version
node -v
npm -v
```

## Install

```bat
py -3.11 -m venv .venv
.venv\Scripts\python.exe -m pip install --upgrade pip
.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
cd frontend
npm install
npm run build
cd ..
```

## Start

```bat
scripts\start.bat
```

Or:

```bat
.venv\Scripts\python.exe run.py
```

Lumos binds to `127.0.0.1:4173` and serves the React frontend and API on one port.

## Use

1. Use **Add photos** to import JPG, PNG, WEBP or HEIC files (up to 50 MB each). Lumos stores a copy in `lumos-data/imports`.
2. Browse, search, favourite and collect photos. Search matches filenames, months, years and collection names.
3. Use **Smart cleanup** to review exact copies. Moving a photo to Recently deleted hides it from the gallery; it can be restored and never deletes the original file.
4. For existing folder scanning and culling, open **Advanced culling**, approve a folder in Settings and start a scan. The existing organiser supports dry-run moves and undo.

The gallery, favourites and collection metadata are stored in the local SQLite database. Back up `lumos-data` as well as any separately scanned original folders.

Original photos are never deleted or overwritten. Destinations must not exist, must stay inside approved folders, and cross-drive moves are refused.

## Supported formats

JPG, JPEG, PNG, WEBP and HEIC. EXIF orientation is applied to thumbnails and display. Videos are ignored.

## Tests

```bat
.venv\Scripts\python.exe -m pytest backend/tests -q
```

Generate synthetic photos:

```bat
.venv\Scripts\python.exe scripts\make_test_photos.py test_photos
```

Frontend build:

```bat
cd frontend
npm run build
npm run lint
```

## Architecture

- `backend/app/api`: versioned REST API
- `backend/app/core`: security and path controls
- `backend/app/pipeline`: scan stages
- `backend/app/services`: organiser and reconciliation
- `backend/app/db`: SQLite and SQLAlchemy
- `frontend/src`: React interface
- `lumos-data/`: local database and thumbnails
- `models/`: locally downloaded model weights

## Known limitations

- `docs/report.pdf` was unavailable. `docs/SPEC.md` was used as the governing specification.
- OpenCLIP and MediaPipe are installed and importable, but their first-run model downloads and full embedding/face inference are not yet complete.
- GPS encryption is a setting only; encrypted GPS storage is not complete.
- Events currently use EXIF/file dates in daily buckets rather than full GPS/DBSCAN sparse clustering.
- The new Moments screen groups photos by month, using capture date when available and file modification time otherwise.
- People recognition, location browsing, semantic AI search and video support are not implemented. Smart cleanup currently checks exact file hashes only.
- Recently deleted is a reversible gallery state; it does not free disk space or permanently delete files.
