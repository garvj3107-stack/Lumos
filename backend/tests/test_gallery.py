from io import BytesIO

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from backend.app.api import gallery
from backend.app.db.database import Base, get_db
from backend.app.main import app


@pytest.fixture
def gallery_client(tmp_path, monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    session = sessionmaker(bind=engine)()
    app.dependency_overrides[get_db] = lambda: session
    monkeypatch.setattr(gallery, "DATA", tmp_path)
    with TestClient(app) as client:
        client.get("/api/v1/bootstrap")
        yield client
    app.dependency_overrides.clear()
    session.close()
    engine.dispose()


def test_import_collection_favourite_and_restore(gallery_client, tmp_path):
    image = BytesIO()
    Image.new("RGB", (24, 16), "red").save(image, format="PNG")
    response = gallery_client.post("/api/v1/gallery/import", content=image.getvalue(), headers={"x-file-name": "summer.png"})
    assert response.status_code == 200
    photo_id = response.json()["id"]
    photo = gallery_client.get("/api/v1/gallery/photos").json()[0]
    assert (photo["filename"], photo["width"], photo["height"]) == ("summer.png", 24, 16)
    assert gallery_client.get(photo["thumbUrl"]).status_code == 200
    assert gallery_client.get(photo["imageUrl"]).headers["content-type"] == "image/jpeg"
    album = gallery_client.post("/api/v1/gallery/collections", json={"name": "Summer"}).json()["id"]
    assert gallery_client.post(f"/api/v1/gallery/collections/{album}/photos", json={"photo_ids": [photo_id]}).status_code == 200
    assert gallery_client.put(f"/api/v1/gallery/collections/{album}", json={"name": "Summer", "cover_id": photo_id}).status_code == 200
    assert gallery_client.patch("/api/v1/gallery/photos", json={"ids": [photo_id], "favourite": True, "trashed": True}).status_code == 200
    photo = gallery_client.get("/api/v1/gallery/photos").json()[0]
    assert photo["favourite"] and photo["trashed"]
    assert gallery_client.patch("/api/v1/gallery/photos", json={"ids": [photo_id], "trashed": False}).status_code == 200
    assert not gallery_client.get("/api/v1/gallery/photos").json()[0]["trashed"]
    assert gallery_client.delete(f"/api/v1/gallery/collections/{album}").status_code == 200
    assert len(list((tmp_path / "imports").iterdir())) == 1
    assert gallery_client.get(photo["downloadUrl"]).content == image.getvalue()


def test_import_rejects_invalid_images_and_collection_rejects_missing_photo(gallery_client, tmp_path):
    assert gallery_client.post("/api/v1/gallery/import", content=b"not an image", headers={"x-file-name": "broken.jpg"}).status_code == 400
    assert not (tmp_path / "imports").exists()
    album = gallery_client.post("/api/v1/gallery/collections", json={"name": "Test"}).json()["id"]
    assert gallery_client.post(f"/api/v1/gallery/collections/{album}/photos", json={"photo_ids": [999]}).status_code == 404
    assert gallery_client.get("/api/v1/gallery/collections").json()[0]["photoIds"] == []
