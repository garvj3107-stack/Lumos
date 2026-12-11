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


def test_health_endpoint():
    client = TestClient(app)
    response = client.get("/health", headers={"host": "10.0.0.5:10000"})
    assert response.status_code == 200
    assert response.json() == {"ok": True}


def test_cloud_host_and_origin_configuration(monkeypatch):
    client = TestClient(app)
    client.get("/api/v1/bootstrap")

    rejected_host = client.get("/api/v1/folders", headers={"host": "lumos-backend.onrender.com"})
    assert rejected_host.status_code == 403
    assert rejected_host.json()["code"] == "host_rejected"

    rejected_origin = client.get("/api/v1/folders", headers={"origin": "https://lumos-ten-beryl.vercel.app"})
    assert rejected_origin.status_code == 403
    assert rejected_origin.json()["code"] == "origin_rejected"

    monkeypatch.setenv("RENDER_EXTERNAL_HOSTNAME", "lumos-backend.onrender.com")
    monkeypatch.setenv("LUMOS_ALLOWED_ORIGINS", "https://lumos-ten-beryl.vercel.app")

    allowed = client.get(
        "/api/v1/folders",
        headers={
            "host": "lumos-backend.onrender.com",
            "origin": "https://lumos-ten-beryl.vercel.app",
        },
    )
    assert allowed.status_code == 200

    preflight = client.options(
        "/api/v1/folders",
        headers={
            "host": "lumos-backend.onrender.com",
            "origin": "https://lumos-ten-beryl.vercel.app",
        },
    )
    assert preflight.status_code != 401
    assert preflight.status_code != 403


def test_cross_site_bootstrap_cookie(monkeypatch):
    client = TestClient(app)
    local_res = client.get("/api/v1/bootstrap")
    assert "samesite=strict" in local_res.headers["set-cookie"].lower()
    assert local_res.json()["token"] == TOKEN

    rejected_bootstrap = client.get("/api/v1/bootstrap", headers={"origin": "https://evil.example"})
    assert rejected_bootstrap.status_code == 403

    monkeypatch.setenv("LUMOS_CROSS_SITE", "true")
    cloud_res = client.get("/api/v1/bootstrap", headers={"x-forwarded-proto": "https"})
    cookie_header = cloud_res.headers["set-cookie"].lower()
    assert "samesite=none" in cookie_header
    assert "secure" in cookie_header
