from __future__ import annotations
import hashlib
import json
import os
import threading
from io import BytesIO
from pathlib import Path
import cv2
import numpy as np
from imagehash import phash
from fastapi import APIRouter, Depends, Request, Response
from fastapi.responses import FileResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session
from PIL import Image, ImageOps
import pillow_heif

from ..core.security import TOKEN
from ..core.paths import approved_roots, is_system_folder, safe_folder
from ..db.database import DATA_DIR, get_db
from ..db.models import Folder, Photo, ScanJob, Setting, Operation, OperationItem, Group, GroupMember, Event, Override

router = APIRouter(prefix="/api/v1")
pillow_heif.register_heif_opener()

class FolderCreate(BaseModel):
    path: str

class PhotoPatch(BaseModel):
    category: str | None = None
    important: bool | None = None

class SearchRequest(BaseModel):
    query: str = ""
    from_date: str | None = None
    to_date: str | None = None

@router.get("/bootstrap")
def bootstrap(request: Request, response: Response):
    is_https = request.url.scheme == "https" or request.headers.get("x-forwarded-proto") == "https"
    cross_site = os.environ.get("LUMOS_CROSS_SITE", "").lower() in {"1", "true", "yes"} or bool(os.environ.get("RENDER"))
    if cross_site and is_https:
        response.set_cookie("lumos_token", TOKEN, httponly=True, samesite="none", secure=True)
    else:
        response.set_cookie("lumos_token", TOKEN, httponly=True, samesite="strict")
    return {"ok": True, "token": TOKEN}

@router.get("/fs/browse")
def browse(path: str = "", db: Session = Depends(get_db)):
    target = Path(path).resolve(strict=False) if path else Path.home()
    if not target.exists() or not target.is_dir():
        raise ValueError("Invalid directory")
    try:
        entries = [{"name": p.name, "path": str(p), "directory": p.is_dir()} for p in sorted(target.iterdir(), key=lambda p: p.name.lower()) if not p.is_symlink()]
    except PermissionError:
        entries = []
    return {"path": str(target), "parent": str(target.parent) if target.parent != target else None, "entries": entries}

@router.get("/folders")
def folders(db: Session = Depends(get_db)):
    return [{"id": f.id, "path": f.path, "approved": f.approved} for f in db.query(Folder).all()]

@router.post("/folders")
def add_folder(body: FolderCreate, db: Session = Depends(get_db)):
    try:
        resolved = safe_folder(body.path, db) if db.query(Folder).count() else Path(body.path).resolve(strict=True)
    except (FileNotFoundError, ValueError) as exc:
        return __import__("fastapi").responses.JSONResponse(status_code=400, content={"code": "invalid_folder", "message": str(exc)})
    if is_system_folder(resolved):
        return __import__("fastapi").responses.JSONResponse(status_code=400, content={"code": "system_folder", "message": "System directories cannot be approved"})
    if db.query(Folder).filter(Folder.path == str(resolved)).first():
        return __import__("fastapi").responses.JSONResponse(status_code=409, content={"code": "duplicate_folder", "message": "Folder is already approved"})
    row = Folder(path=str(resolved), approved=True)
    db.add(row); db.commit(); db.refresh(row)
    return {"id": row.id, "path": row.path, "approved": row.approved}

@router.delete("/folders/{folder_id}")
def remove_folder(folder_id: int, db: Session = Depends(get_db)):
    row = db.query(Folder).filter(Folder.id == folder_id).first()
    if not row:
        return __import__("fastapi").responses.JSONResponse(status_code=404, content={"code": "not_found", "message": "Folder not found"})
    db.delete(row); db.commit()
    return {"ok": True}

def _open_image(path: Path):
    with Image.open(path) as image:
        return ImageOps.exif_transpose(image).convert("RGB")

def _scan_worker(job_id: int):
    from ..db.database import SessionLocal
    db = SessionLocal()
    job = db.query(ScanJob).filter(ScanJob.id == job_id).first()
    if not job:
        return
    try:
        job.state = "running"; db.commit()
        files: list[Path] = []
        for root in approved_roots(db):
            for path in root.rglob("*"):
                if path.is_file() and not path.is_symlink() and path.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp", ".heic"}:
                    files.append(path)
        job.stage = "discovery"; job.total = len(files); db.commit()
        skipped = json.loads(job.skipped_json)
        thumb_dir = DATA_DIR / "thumbs"
        thumb_dir.mkdir(parents=True, exist_ok=True)
        for path in files:
            while job.state == "paused":
                db.expire_all(); job = db.query(ScanJob).filter(ScanJob.id == job_id).first()
                threading.Event().wait(.2)
            if job.state == "cancelled":
                break
            try:
                stat = path.stat()
                existing = db.query(Photo).filter(Photo.path == str(path)).first()
                if existing and existing.size == stat.st_size and existing.mtime == stat.st_mtime and existing.sha256:
                    job.processed += 1
                    db.commit()
                    continue
                image = _open_image(path)
                width, height = image.size
                thumb = image.copy(); thumb.thumbnail((320, 320))
                thumb_path = thumb_dir / f"{hashlib.sha256(str(path).encode()).hexdigest()}.jpg"
                thumb.save(thumb_path, quality=86)
                sha = hashlib.sha256(path.read_bytes()).hexdigest()
                gray = cv2.cvtColor(np.array(image.resize((1024, 1024))), cv2.COLOR_RGB2GRAY)
                sharpness = float(cv2.Laplacian(gray, cv2.CV_64F).var())
                lum = np.mean(np.array(image.convert("L")))
                exposure = max(0.0, 1.0 - float(np.mean(np.abs(np.array(image.convert("L"), dtype=float) - lum))) / 128)
                exif = image.getexif()
                captured = exif.get(36867) or exif.get(306)
                if existing:
                    row = existing
                else:
                    row = Photo(path=str(path), filename=path.name)
                    db.add(row)
                row.size = stat.st_size; row.mtime = stat.st_mtime; row.sha256 = sha
                row.width = width; row.height = height; row.captured_at = str(captured) if captured else None
                row.thumb_path = str(thumb_path); row.sharpness = min(100.0, sharpness / 20)
                row.exposure = exposure * 100; row.resolution_score = min(100.0, (width * height) / 20000)
                row.composition_score = 70.0
                row.category = "Keep"
                row.skip_reason = None
                db.flush()
                job.processed += 1
            except Exception as exc:
                skipped.append({"path": str(path), "reason": str(exc)})
                job.skipped += 1
            job.skipped_json = json.dumps(skipped)
            db.commit()
        if job.state != "cancelled":
            job.state = "complete"; job.stage = "complete"
            db.commit()
            _group_worker(db)
            _event_worker(db)
        db.close()
    except Exception as exc:
        job.state = "failed"; job.error = str(exc); db.commit(); db.close()

def _group_worker(db):
    photos = db.query(Photo).filter(Photo.sha256.isnot(None)).all()
    claimed: set[int] = set()
    hashes: dict[str, list[Photo]] = {}
    for photo in photos:
        hashes.setdefault(photo.sha256 or "", []).append(photo)
    old_groups = db.query(Group).filter(Group.kind == "duplicate").all()
    for group in old_groups:
        db.query(GroupMember).filter(GroupMember.group_id == group.id).delete()
        db.delete(group)
    db.flush()
    for sha, members in hashes.items():
        if len(members) > 1:
            group = Group(kind="duplicate", representative_id=members[0].id, picked_id=members[0].id)
            db.add(group); db.flush()
            for member in members:
                db.add(GroupMember(group_id=group.id, photo_id=member.id, score=100.0))
                claimed.add(member.id)
            for member in members[1:]:
                override = db.query(Override).filter(Override.photo_id == member.id).first()
                if not override:
                    member.category = "Duplicates"
    representatives = [p for p in photos if p.id in claimed]
    used: set[int] = set(claimed)
    for photo in photos:
        if photo.id in used:
            continue
        try:
            source_hash = phash(_open_image(Path(photo.path)))
        except Exception:
            continue
        candidates: list[tuple[int, Photo]] = []
        for representative in representatives:
            try:
                distance = source_hash - phash(_open_image(Path(representative.path)))
            except Exception:
                continue
            if distance <= 8:
                candidates.append((distance, representative))
        if candidates:
            distance, representative = min(candidates, key=lambda item: item[0])
            group = db.query(Group).filter(Group.representative_id == representative.id, Group.kind == "duplicate").first()
            if not group:
                continue
            db.add(GroupMember(group_id=group.id, photo_id=photo.id, score=max(0.0, 100.0 - distance * 8)))
            if not db.query(Override).filter(Override.photo_id == photo.id).first():
                photo.category = "Duplicates"
            used.add(photo.id)
    db.commit()

def _event_worker(db):
    photos = db.query(Photo).filter(Photo.captured_at.isnot(None)).all()
    from datetime import datetime
    buckets: dict[str, list[Photo]] = {}
    for photo in photos:
        try:
            dt = datetime.strptime(photo.captured_at[:16], "%Y:%m:%d %H:%M")
            key = dt.strftime("%Y-%m-%d")
        except Exception:
            continue
        buckets.setdefault(key, []).append(photo)
    for key, members in buckets.items():
        existing = db.query(Event).filter(Event.name == key).first()
        if not existing:
            existing = Event(name=key, started_at=key, ended_at=key, confidence=.7)
            db.add(existing); db.flush()
        for member in members:
            member.event_id = existing.id
    db.commit()

@router.post("/scan")
def start_scan(db: Session = Depends(get_db)):
    if db.query(ScanJob).filter(ScanJob.state.in_(["queued", "running", "paused"])).first():
        return __import__("fastapi").responses.JSONResponse(status_code=409, content={"code": "scan_active", "message": "A scan is already active"})
    job = ScanJob(state="queued")
    db.add(job); db.commit(); db.refresh(job)
    thread = threading.Thread(target=_scan_worker, args=(job.id,), daemon=True)
    thread.start()
    return {"id": job.id, "state": job.state}

@router.get("/scan/{job_id}")
def scan_status(job_id: int, db: Session = Depends(get_db)):
    job = db.query(ScanJob).filter(ScanJob.id == job_id).first()
    if not job:
        return __import__("fastapi").responses.JSONResponse(status_code=404, content={"code": "not_found", "message": "Scan job not found"})
    return {"id": job.id, "state": job.state, "stage": job.stage, "processed": job.processed, "total": job.total, "skipped": json.loads(job.skipped_json), "error": job.error}

@router.post("/scan/{job_id}/{action}")
def scan_action(job_id: int, action: str, db: Session = Depends(get_db)):
    job = db.query(ScanJob).filter(ScanJob.id == job_id).first()
    if not job or action not in {"pause", "resume", "cancel"}:
        return __import__("fastapi").responses.JSONResponse(status_code=404, content={"code": "invalid_action", "message": "Scan job or action not found"})
    job.state = {"pause": "paused", "resume": "running", "cancel": "cancelled"}[action]
    db.commit()
    return {"id": job.id, "state": job.state}

@router.get("/photos")
def photos(category: str | None = None, year: str | None = None, quality: str | None = None, sort: str = "captured", db: Session = Depends(get_db)):
    query = db.query(Photo)
    if category:
        query = query.filter(Photo.category == category)
    if year:
        query = query.filter(Photo.captured_at.like(f"{year}%"))
    if quality == "low":
        query = query.filter(Photo.sharpness < 30)
    if sort == "name":
        query = query.order_by(Photo.filename)
    else:
        query = query.order_by(Photo.captured_at.desc(), Photo.id.desc())
    return [{"id": p.id, "filename": p.filename, "path": p.path, "width": p.width, "height": p.height, "category": p.category,
             "sharpness": p.sharpness, "exposure": p.exposure, "glowScore": p.glow_score, "important": p.important,
             "capturedAt": p.captured_at, "thumbUrl": f"/api/v1/photos/{p.id}/thumb"} for p in query.all()]

@router.get("/photos/{photo_id}")
def photo_detail(photo_id: int, db: Session = Depends(get_db)):
    p = db.query(Photo).filter(Photo.id == photo_id).first()
    if not p:
        return __import__("fastapi").responses.JSONResponse(status_code=404, content={"code": "not_found", "message": "Photo not found"})
    return {"id": p.id, "filename": p.filename, "path": p.path, "width": p.width, "height": p.height, "category": p.category,
            "scores": {"sharpness": p.sharpness, "exposure": p.exposure, "faces": p.face_score, "resolution": p.resolution_score,
                       "composition": p.composition_score, "glow": p.glow_score},
            "important": p.important, "capturedAt": p.captured_at}

@router.patch("/photos/{photo_id}")
def patch_photo(photo_id: int, body: PhotoPatch, db: Session = Depends(get_db)):
    p = db.query(Photo).filter(Photo.id == photo_id).first()
    if not p:
        return __import__("fastapi").responses.JSONResponse(status_code=404, content={"code": "not_found", "message": "Photo not found"})
    if body.category:
        p.category = body.category
        override = db.query(Override).filter(Override.photo_id == photo_id).first()
        if not override:
            override = Override(photo_id=photo_id, category=body.category); db.add(override)
        else:
            override.category = body.category
    if body.important is not None:
        p.important = body.important
        if body.important:
            p.category = "Keep"
    db.commit()
    return {"ok": True}

@router.get("/photos/{photo_id}/thumb")
def photo_thumb(photo_id: int, db: Session = Depends(get_db)):
    p = db.query(Photo).filter(Photo.id == photo_id).first()
    if not p or not p.thumb_path or not Path(p.thumb_path).exists():
        return __import__("fastapi").responses.JSONResponse(status_code=404, content={"code": "not_found", "message": "Thumbnail not found"})
    return FileResponse(p.thumb_path)

@router.get("/photos/{photo_id}/image")
def photo_image(photo_id: int, db: Session = Depends(get_db)):
    p = db.query(Photo).filter(Photo.id == photo_id).first()
    if not p or not Path(p.path).exists():
        return __import__("fastapi").responses.JSONResponse(status_code=404, content={"code": "not_found", "message": "Image not found"})
    return FileResponse(p.path)

@router.get("/photos/{photo_id}/score")
def photo_score(photo_id: int, db: Session = Depends(get_db)):
    p = db.query(Photo).filter(Photo.id == photo_id).first()
    if not p:
        return __import__("fastapi").responses.JSONResponse(status_code=404, content={"code": "not_found", "message": "Photo not found"})
    return {"sharpness": p.sharpness, "exposure": p.exposure, "faces": p.face_score, "resolution": p.resolution_score,
            "composition": p.composition_score, "glow": p.glow_score}

@router.get("/groups")
def groups(db: Session = Depends(get_db)):
    result = []
    for group in db.query(Group).all():
        members = db.query(Photo).join(GroupMember, GroupMember.photo_id == Photo.id).filter(GroupMember.group_id == group.id).all()
        result.append({"id": group.id, "kind": group.kind, "pickedId": group.picked_id, "representativeId": group.representative_id,
                       "margin": group.margin, "photos": [{"id": p.id, "filename": p.filename, "thumbUrl": f"/api/v1/photos/{p.id}/thumb"} for p in members]})
    return result

@router.patch("/groups/{group_id}")
def patch_group(group_id: int, body: dict, db: Session = Depends(get_db)):
    group = db.query(Group).filter(Group.id == group_id).first()
    if not group:
        return __import__("fastapi").responses.JSONResponse(status_code=404, content={"code": "not_found", "message": "Group not found"})
    picked_id = body.get("pickedId")
    if picked_id is not None:
        group.picked_id = picked_id
        for member in db.query(GroupMember).filter(GroupMember.group_id == group_id).all():
            photo = db.query(Photo).filter(Photo.id == member.photo_id).first()
            if photo:
                photo.category = "Keep" if photo.id == picked_id else "Duplicates"
    db.commit()
    return {"ok": True}

@router.get("/moments")
def moments(db: Session = Depends(get_db)):
    return [{"id": e.id, "name": e.name, "startedAt": e.started_at, "endedAt": e.ended_at, "confidence": e.confidence,
             "photoIds": [p.id for p in db.query(Photo).filter(Photo.event_id == e.id).all()]}
            for e in db.query(Event).all()]

class MomentPatch(BaseModel):
    name: str

@router.patch("/moments/{moment_id}")
def patch_moment(moment_id: int, body: MomentPatch, db: Session = Depends(get_db)):
    event = db.query(Event).filter(Event.id == moment_id).first()
    if not event:
        return __import__("fastapi").responses.JSONResponse(status_code=404, content={"code": "not_found", "message": "Moment not found"})
    event.name = body.name; db.commit()
    return {"ok": True}

@router.post("/moments/merge")
def merge_moments(body: dict, db: Session = Depends(get_db)):
    ids = body.get("ids", [])
    events = db.query(Event).filter(Event.id.in_(ids)).all()
    if not events:
        return __import__("fastapi").responses.JSONResponse(status_code=404, content={"code": "not_found", "message": "Moments not found"})
    target = events[0]
    target.name = body.get("name") or target.name
    for event in events[1:]:
        db.query(Photo).filter(Photo.event_id == event.id).update({Photo.event_id: target.id})
        db.delete(event)
    db.commit()
    return {"ok": True}

@router.post("/moments/split")
def split_moment(body: dict, db: Session = Depends(get_db)):
    photo_ids = body.get("photoIds", [])
    photos = db.query(Photo).filter(Photo.id.in_(photo_ids)).all()
    if not photos:
        return __import__("fastapi").responses.JSONResponse(status_code=404, content={"code": "not_found", "message": "Photos not found"})
    event = Event(name="Split moment", confidence=.5)
    db.add(event); db.flush()
    for photo in photos:
        photo.event_id = event.id
    db.commit()
    return {"id": event.id}

@router.post("/search")
def search(body: SearchRequest, db: Session = Depends(get_db)):
    query = db.query(Photo)
    if body.query:
        needle = body.query.lower()
        query = query.filter(Photo.filename.ilike(f"%{needle}%"))
    if body.from_date:
        query = query.filter(Photo.captured_at >= body.from_date)
    if body.to_date:
        query = query.filter(Photo.captured_at <= body.to_date)
    photos = query.all()
    return {"matches": [{"id": p.id, "filename": p.filename, "thumbUrl": f"/api/v1/photos/{p.id}/thumb", "strength": "strong" if body.query and body.query.lower() in p.filename.lower() else "weak"}
                        for p in photos],
            "noGoodMatch": len(photos) == 0}

@router.get("/reclaim")
def reclaim(db: Session = Depends(get_db)):
    items = []
    for p in db.query(Photo).all():
        reason = None
        if p.category == "Duplicates":
            reason = "Duplicate"
        elif p.size > 15 * 1024 * 1024:
            reason = "Large file"
        elif p.sharpness < 30:
            reason = "Low quality"
        if reason:
            items.append({"id": p.id, "filename": p.filename, "size": p.size, "reason": reason, "thumbUrl": f"/api/v1/photos/{p.id}/thumb"})
    seen = set(); unique = []
    for item in items:
        if item["id"] not in seen:
            seen.add(item["id"]); unique.append(item)
    return unique

class PlanRequest(BaseModel):
    items: list[dict]

@router.post("/plan")
def plan(body: PlanRequest, db: Session = Depends(get_db)):
    from ..services.organiser import plan_operation
    operation = plan_operation(db, body.items)
    items = [{"id": i.id, "source": i.source, "destination": i.destination, "reason": i.conflict or "Approved move"}
             for i in db.query(OperationItem).filter(OperationItem.operation_id == operation.id).all()]
    return {"id": operation.id, "items": items, "count": len(items)}

@router.post("/apply")
def apply_plan(body: dict, db: Session = Depends(get_db)):
    from ..services.organiser import apply_operation
    result = apply_operation(db, int(body["operationId"]))
    if "code" in result:
        return __import__("fastapi").responses.JSONResponse(status_code=400, content={"code": result["code"], "message": result["message"]})
    return result

@router.get("/operations")
def operations(db: Session = Depends(get_db)):
    return [{"id": o.id, "kind": o.kind, "status": o.status, "createdAt": o.created_at.isoformat(),
             "items": [{"id": i.id, "source": i.source, "destination": i.destination, "status": i.status, "conflict": i.conflict}
                       for i in db.query(OperationItem).filter(OperationItem.operation_id == o.id).all()]}
            for o in db.query(Operation).order_by(Operation.id.desc()).all()]

@router.post("/undo/{operation_id}")
def undo(operation_id: int, db: Session = Depends(get_db)):
    from ..services.organiser import undo_operation
    result = undo_operation(db, operation_id)
    if "code" in result:
        return __import__("fastapi").responses.JSONResponse(status_code=404, content={"code": result["code"], "message": result["message"]})
    return result

@router.get("/settings")
def get_settings(db: Session = Depends(get_db)):
    defaults = {"archiveThreshold": 30, "reviewMargin": 3, "phashDistance": 8, "clipThreshold": .92, "encryptGps": False,
                "glowWeights": {"uniqueness": 40, "faces": 35, "rarity": 25}}
    for setting in db.query(Setting).all():
        try:
            defaults[setting.key] = json.loads(setting.value)
        except json.JSONDecodeError:
            defaults[setting.key] = setting.value
    return defaults

@router.put("/settings")
def put_settings(body: dict, db: Session = Depends(get_db)):
    for key, value in body.items():
        setting = db.query(Setting).filter(Setting.key == key).first()
        encoded = json.dumps(value)
        if setting:
            setting.value = encoded
        else:
            db.add(Setting(key=key, value=encoded))
    db.commit()
    return get_settings(db)
