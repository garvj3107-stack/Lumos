# Lumos test results

## Environment

- OS: Windows
- Python: 3.11.9
- Node.js: 24.15.0
- npm: 12.0.2

## Automated results

- Backend safety/API tests: 5 passed
- ML/image import verification: torch, faiss-cpu, mediapipe, Pillow, OpenCV and open_clip_torch imported successfully
- Frontend production build: passed

## Browser verification

- One-port server: passed at `127.0.0.1:4173`
- Frontend loaded: passed
- Synthetic folder approved: passed
- Scan completed: 18 valid photos processed
- Skipped-file reporting: passed; `corrupt.jpg` was listed with a Pillow identification error
- Library thumbnails: 18 visible in the browser
- Exact duplicate copies: displayed in the Duplicates category
- Library screenshot: captured during browser verification

## Safety tests

- Move followed by undo restores the source file: passed
- Existing destination is not overwritten: passed
- Destination outside approved folders is rejected: passed

## Not completed

- Full OpenCLIP first-run download and cosine embedding grouping
- MediaPipe face/eye inference
- GPS encrypted EXIF storage
- Cross-drive move test on a multi-drive machine
- Crash recovery from an interrupted real process
- Complete Playwright suite for every page

The project report PDF and Table 5.1 were unavailable, so report-specific cases could not be reproduced.
