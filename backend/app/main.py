from pathlib import Path
import re
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import JSONResponse

from .db.database import engine
from .db.database import Base, SessionLocal
from .db import models
from .core.security import SecurityMiddleware, allowed_origins
from .api.routes import router
from .api.gallery import router as gallery_router

Base.metadata.create_all(bind=engine)

app = FastAPI(title="Lumos", docs_url=None, redoc_url=None)
app.add_middleware(SecurityMiddleware)

origins = allowed_origins()
exact_origins = [origin.rstrip("/") for origin in origins if "*" not in origin]
wildcard_patterns = [
    "^" + re.escape(origin.rstrip("/")).replace(r"\*", "[^/]+") + "$"
    for origin in origins if "*" in origin
]
allow_origin_regex = "|".join(wildcard_patterns) if wildcard_patterns else None
if exact_origins or allow_origin_regex:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=exact_origins,
        allow_origin_regex=allow_origin_regex,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

app.include_router(router)
app.include_router(gallery_router)


@app.get("/health")
def health():
    return {"ok": True}


@app.on_event("startup")
def startup():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        from .services.organiser import reconcile
        reconcile(db)
    finally:
        db.close()

@app.exception_handler(Exception)
async def unhandled(request, exc):
    return JSONResponse(status_code=500, content={"code": "internal_error", "message": "The request could not be completed"})

frontend_dir = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if frontend_dir.exists():
    app.mount("/", StaticFiles(directory=frontend_dir, html=True), name="frontend")
else:
    @app.get("/")
    def root():
        return {"ok": True, "service": "lumos"}
