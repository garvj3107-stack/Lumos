"""Gallery metadata and managed imports. Originals in scanned folders are never modified."""
from datetime import datetime
from io import BytesIO
from pathlib import Path
from uuid import uuid4
from urllib.parse import unquote
import hashlib
import os
import time

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import Response
from PIL import Image, ImageOps, UnidentifiedImageError
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..db.database import get_db
from ..db.models import Collection, CollectionPhoto, GalleryState, Photo

router = APIRouter(prefix="/api/v1/gallery")
DATA = Path(__file__).resolve().parents[3] / "lumos-data"
MAX_UPLOAD = 50 * 1024 * 1024

class StateUpdate(BaseModel):
    ids: list[int] = Field(min_length=1, max_length=10000)
    favourite: bool | None = None
    trashed: bool | None = None

class CollectionInput(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=1000)
    cover_id: int | None = None

class MembersInput(BaseModel):
    photo_ids: list[int] = Field(max_length=10000)

def get_collection(db: Session, collection_id: int) -> Collection:
    collection = db.get(Collection, collection_id)
    if not collection:
        raise HTTPException(404, "Collection not found")
    return collection

@router.get("/photos")
def gallery_photos(db: Session = Depends(get_db)):
    states = {s.photo_id: s for s in db.query(GalleryState).all()}
    return [{"id": p.id, "filename": p.filename, "size": p.size, "width": p.width,
             "height": p.height, "capturedAt": p.captured_at, "modifiedAt": p.mtime,
             "category": p.category, "sharpness": p.sharpness, "sha256": p.sha256,
             "favourite": states[p.id].favourite if p.id in states else False,
             "trashed": states[p.id].trashed if p.id in states else False,
             "thumbUrl": f"/api/v1/photos/{p.id}/thumb",
             "imageUrl": f"/api/v1/gallery/photos/{p.id}/display",
             "downloadUrl": f"/api/v1/photos/{p.id}/image"} for p in db.query(Photo).all()]

@router.get("/photos/{photo_id}/display")
def display_photo(photo_id: int, db: Session = Depends(get_db)):
    photo = db.get(Photo, photo_id)
    if not photo or not Path(photo.path).is_file():
        raise HTTPException(404, "Photograph not found")
    try:
        with Image.open(photo.path) as source:
            image = ImageOps.exif_transpose(source).convert("RGB")
            image.thumbnail((2560, 2560))
            output = BytesIO()
            image.save(output, format="JPEG", quality=90)
    except (OSError, ValueError, Image.DecompressionBombError):
        raise HTTPException(400, "The photograph could not be opened")
    return Response(output.getvalue(), media_type="image/jpeg", headers={"Cache-Control": "private, max-age=3600"})

@router.patch("/photos")
def update_photos(body: StateUpdate, db: Session = Depends(get_db)):
    found = db.query(Photo.id).filter(Photo.id.in_(body.ids)).all()
    if len(found) != len(set(body.ids)):
        raise HTTPException(404, "One or more photographs were not found")
    for (photo_id,) in found:
        state = db.get(GalleryState, photo_id)
        if not state:
            state = GalleryState(photo_id=photo_id, favourite=False, trashed=False)
            db.add(state)
        if body.favourite is not None:
            state.favourite = body.favourite
        if body.trashed is not None:
            state.trashed = body.trashed
    db.commit()
    return {"updated": len(found)}

@router.post("/import")
async def import_photo(request: Request, db: Session = Depends(get_db)):
    name = unquote(request.headers.get("x-file-name", "photo"))
    name = Path(name.replace("\\", "/")).name[:200]
    extension = Path(name).suffix.lower()
    if extension not in {".jpg", ".jpeg", ".png", ".webp", ".heic"}:
        raise HTTPException(400, "Choose a JPG, PNG, WEBP or HEIC image")
    data = bytearray()
    async for chunk in request.stream():
        data.extend(chunk)
        if len(data) > MAX_UPLOAD:
            raise HTTPException(413, "Images must be 50 MB or smaller")
    try:
        with Image.open(BytesIO(data)) as source:
            source.load()
            captured = source.getexif().get(36867) or source.getexif().get(306)
            image = ImageOps.exif_transpose(source).convert("RGB")
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError):
        raise HTTPException(400, "The file could not be read as an image")
    imports = DATA / "imports"
    thumbs = DATA / "thumbs"
    imports.mkdir(parents=True, exist_ok=True)
    thumbs.mkdir(parents=True, exist_ok=True)
    key = uuid4().hex
    path = imports / f"{key}{extension}"
    thumb_path = thumbs / f"{key}.jpg"
    try:
        with path.open("xb") as output:
            output.write(data)
        try:
            modified = float(request.headers.get("x-file-modified", "0")) / 1000
            if 0 < modified <= time.time() + 86400:
                os.utime(path, (modified, modified))
        except (ValueError, OSError, OverflowError):
            pass
        thumb = image.copy()
        thumb.thumbnail((640, 640))
        thumb.save(thumb_path, quality=85)
        row = Photo(path=str(path), filename=name, size=len(data), mtime=path.stat().st_mtime,
                    sha256=hashlib.sha256(data).hexdigest(), width=image.width, height=image.height,
                    captured_at=str(captured) if captured else None, thumb_path=str(thumb_path), category="Keep")
        db.add(row)
        db.commit()
        db.refresh(row)
    except Exception:
        db.rollback()
        path.unlink(missing_ok=True)
        thumb_path.unlink(missing_ok=True)
        raise
    return {"id": row.id}

@router.get("/collections")
def collections(db: Session = Depends(get_db)):
    result = []
    for collection in db.query(Collection).order_by(Collection.created_at.desc()).all():
        ids = [row.photo_id for row in db.query(CollectionPhoto).filter_by(collection_id=collection.id).all()]
        result.append({"id": collection.id, "name": collection.name, "description": collection.description,
                       "coverId": collection.cover_id, "photoIds": ids,
                       "createdAt": collection.created_at.isoformat()})
    return result

@router.post("/collections")
def create_collection(body: CollectionInput, db: Session = Depends(get_db)):
    name = body.name.strip()
    if not name:
        raise HTTPException(400, "A collection name is required")
    row = Collection(name=name, description=body.description.strip())
    db.add(row); db.commit(); db.refresh(row)
    return {"id": row.id}

@router.put("/collections/{collection_id}")
def edit_collection(collection_id: int, body: CollectionInput, db: Session = Depends(get_db)):
    row = get_collection(db, collection_id)
    if not body.name.strip():
        raise HTTPException(400, "A collection name is required")
    if body.cover_id is not None and not db.get(CollectionPhoto, (collection_id, body.cover_id)):
        raise HTTPException(400, "The cover must belong to the collection")
    row.name = body.name.strip(); row.description = body.description.strip(); row.cover_id = body.cover_id
    db.commit()
    return {"ok": True}

@router.post("/collections/{collection_id}/photos")
def add_members(collection_id: int, body: MembersInput, db: Session = Depends(get_db)):
    get_collection(db, collection_id)
    ids = set(body.photo_ids)
    if db.query(Photo).filter(Photo.id.in_(ids)).count() != len(ids):
        raise HTTPException(404, "One or more photographs were not found")
    existing = {r.photo_id for r in db.query(CollectionPhoto).filter_by(collection_id=collection_id).all()}
    for photo_id in ids - existing:
        db.add(CollectionPhoto(collection_id=collection_id, photo_id=photo_id))
    db.commit()
    return {"ok": True}

@router.delete("/collections/{collection_id}/photos/{photo_id}")
def remove_member(collection_id: int, photo_id: int, db: Session = Depends(get_db)):
    collection = get_collection(db, collection_id)
    member = db.get(CollectionPhoto, (collection_id, photo_id))
    if member:
        db.delete(member)
    if collection.cover_id == photo_id:
        collection.cover_id = None
    db.commit()
    return {"ok": True}

@router.delete("/collections/{collection_id}")
def delete_collection(collection_id: int, db: Session = Depends(get_db)):
    row = get_collection(db, collection_id)
    db.query(CollectionPhoto).filter_by(collection_id=collection_id).delete()
    db.delete(row); db.commit()
    return {"ok": True}
