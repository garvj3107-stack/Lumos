from pathlib import Path
from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from fastapi.responses import JSONResponse

from .db.database import engine
from .db.database import Base, SessionLocal
from .db import models
from .core.security import SecurityMiddleware
from .api.routes import router
from .api.gallery import router as gallery_router

Base.metadata.create_all(bind=engine)

app = FastAPI(title="Lumos", docs_url=None, redoc_url=None)
app.add_middleware(SecurityMiddleware)
app.include_router(router)
app.include_router(gallery_router)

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
