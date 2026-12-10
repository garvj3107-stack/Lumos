import os
from pathlib import Path
from sqlalchemy.orm import Session
from ..db.models import Folder

SYSTEM_ROOTS = {Path(os.environ.get("SystemRoot", r"C:\Windows")).resolve()}

def approved_roots(db: Session) -> list[Path]:
    return [Path(row.path).resolve() for row in db.query(Folder).filter(Folder.approved.is_(True)).all()]

def safe_folder(path: str, db: Session) -> Path:
    resolved = Path(path).resolve(strict=False)
    if not resolved.exists() or not resolved.is_dir():
        raise ValueError("Folder does not exist")
    if resolved.drive and any(resolved == root or root in resolved.parents for root in SYSTEM_ROOTS):
        raise ValueError("System directories cannot be approved")
    for approved in approved_roots(db):
        if resolved == approved or resolved.is_relative_to(approved):
            return resolved
    raise ValueError("Folder is not inside an approved folder")

def is_safe_source(path: str, db: Session) -> bool:
    try:
        resolved = Path(path).resolve(strict=True)
        return not resolved.is_symlink() and any(resolved.is_relative_to(root) for root in approved_roots(db))
    except (FileNotFoundError, OSError):
        return False
