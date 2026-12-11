import os
from pathlib import Path
from sqlalchemy.orm import Session
from ..db.models import Folder

if os.name == "nt":
    SYSTEM_ROOTS = {Path(os.environ.get("SystemRoot", r"C:\Windows")).resolve()}
else:
    SYSTEM_ROOTS = {
        Path(p).resolve()
        for p in ("/bin", "/boot", "/dev", "/etc", "/lib", "/lib64", "/proc", "/root", "/sbin", "/sys", "/usr", "/var")
        if Path(p).exists()
    }


def is_system_folder(resolved: Path) -> bool:
    """Return True if the resolved path is a filesystem root or system directory."""
    if resolved == Path(resolved.anchor):
        return True
    return any(resolved == root or root in resolved.parents for root in SYSTEM_ROOTS)


def approved_roots(db: Session) -> list[Path]:
    return [Path(row.path).resolve() for row in db.query(Folder).filter(Folder.approved.is_(True)).all()]

def safe_folder(path: str, db: Session) -> Path:
    resolved = Path(path).resolve(strict=False)
    if not resolved.exists() or not resolved.is_dir():
        raise ValueError("Folder does not exist")
    if is_system_folder(resolved):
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
