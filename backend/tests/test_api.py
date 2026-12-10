from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app.core.security import TOKEN

def test_bootstrap_and_security():
    client = TestClient(app)
    response = client.get("/api/v1/folders")
    assert response.status_code == 401
    bootstrap = client.get("/api/v1/bootstrap")
    assert bootstrap.status_code == 200
    response = client.get("/api/v1/folders")
    assert response.status_code == 200

def test_settings_round_trip():
    client = TestClient(app)
    client.get("/api/v1/bootstrap")
    response = client.put("/api/v1/settings", json={"archiveThreshold": 25})
    assert response.status_code == 200
    assert response.json()["archiveThreshold"] == 25
