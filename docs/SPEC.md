# Lumos specification
Source: the major project report (docs/report.pdf). Where they differ, this file wins.

## Features
1. Folders: server-side folder browser (a web page cannot read real folder paths), approve/remove folders.
   Reject system directories.
2. Scan: background job with stages discovery, metadata, hashing, thumbnails, embeddings, quality,
   grouping, events. Progress by stage and file count; pause, cancel, resume. Skipped files listed
   with reasons. Unchanged path+size+mtime reuses cached results.
3. Library: virtualised thumbnail grid; filter by category, year, quality; sort; bulk select;
   detail drawer; category override that survives rescans.
4. Duplicates/SmartPick: side-by-side zoom compare, component scores, accept, choose another, keep all.
5. Moments: events with rename, merge, split.
6. Search: text query, date filter, strong vs weak matches, "no good match" state.
7. Reclaim: duplicates, large files, low quality; each file counted once.
8. Glow Score: uniqueness, faces, event rarity; adjustable weights; "mark important" protects a photo.
9. Organise: dry-run table with reasons, remove rows, confirm with count, apply.
10. Undo: whole operation or selected files; report conflicts, leave those files untouched.
11. Settings: thresholds, weights, event parameters, encrypt GPS fields (Fernet, key stored locally),
    clear logs, delete app data.

## Formats
JPG, PNG, WEBP, HEIC. Apply EXIF orientation. Videos ignored.

## Categories (precedence top to bottom)
- Protected/important: always Keep
- Duplicates: non-picked member of an exact or near group
- Review: low confidence, group margin too small, closed eyes, blur
- Archive: quality below the archive threshold, or screenshot
- Keep: everything else

## Algorithms (starting defaults, all configurable; tune on labelled data)
- Exact: SHA-256.
- Near: pHash Hamming <= 8 as candidates, confirmed by CLIP cosine >= 0.92; also FAISS neighbours
  with cosine >= 0.95. Guard against chaining: each member must match the group's representative.
- CLIP: open_clip ViT-B-32, L2-normalised, FAISS IndexFlatIP.
- Sharpness: variance of Laplacian on a fixed 1024 px long edge.
- Exposure: clipping fraction and mean luminance.
- Faces/eyes: MediaPipe Face Landmarker with blink blendshapes.
- SmartPick weights: sharpness .35, exposure .20, face .30, resolution .10, composition .05.
  No face: redistribute its weight. Top two within 3 points of 100: send to Review.
- Events: DBSCAN, precomputed distance max(time_gap/6h, km/2), eps=1, min_samples=3.
  Missing GPS uses time only; missing EXIF date uses file time. Mark both low confidence.
  For large libraries use a sparse neighbour graph, not a full matrix.

## Data
folders, photos, embeddings, scores, groups, group_members, events, event_members,
overrides, operations, operation_items, scan_jobs, settings. Store a schema version.

## API (/api/v1)
GET /fs/browse; GET,POST,DELETE /folders; POST /scan; GET /scan/{id}; POST /scan/{id}/pause|resume|cancel;
GET /photos; GET /photos/{id}; GET /photos/{id}/thumb|image|score; PATCH /photos/{id};
GET /groups; PATCH /groups/{id}; GET,PATCH /moments; POST /moments/merge|split; POST /search;
GET /reclaim; POST /plan; POST /apply; GET /operations; POST /undo/{id}; GET,PUT /settings.
Serve images by database id, never by a client-supplied path. Errors: {code, message}.

## Layout
backend/app/{api,core,pipeline,services,db}, backend/tests, frontend/src/{pages,components,lib},
models/, docs/, scripts/. `python run.py` serves the built frontend and API on one port and opens
the browser.

## Done means
All report test cases (Table 5.1) pass as automated tests, plus: interrupted scan resumes;
crash between log and move is reconciled at start-up; no overwrite; path escape and symlink
escape rejected; HEIC and rotated images display correctly; works with networking disabled.
