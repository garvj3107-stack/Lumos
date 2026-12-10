from pathlib import Path
from datetime import datetime
import shutil
from sqlalchemy.orm import Session
from ..core.paths import approved_roots
from ..db.models import Operation, OperationItem

def plan_operation(db: Session, items: list[dict]) -> Operation:
    operation = Operation(kind="organise", status="planned")
    db.add(operation); db.flush()
    for item in items:
        source = Path(str(item["source"]))
        destination = Path(str(item["destination"])) if item.get("destination") else None
        db.add(OperationItem(operation_id=operation.id, source=str(source), destination=str(destination) if destination else None, status="planned"))
    db.commit()
    return operation

def validate_move(db: Session, source: Path, destination: Path) -> str | None:
    try:
        source = source.resolve(strict=True)
        destination = destination.resolve(strict=False)
    except (FileNotFoundError, OSError) as exc:
        return str(exc)
    if source.is_symlink():
        return "Source is a symbolic link"
    roots = approved_roots(db)
    if not roots or not any(source.is_relative_to(root) for root in roots):
        return "Source is outside approved folders"
    if not any(destination.is_relative_to(root) for root in roots):
        return "Destination is outside approved folders"
    if destination.exists():
        return "Destination already exists"
    if source.drive.lower() != destination.drive.lower():
        return "Cross-drive moves are refused"
    if source == destination:
        return "Source and destination are the same"
    return None

def apply_operation(db: Session, operation_id: int) -> dict:
    operation = db.query(Operation).filter(Operation.id == operation_id).first()
    if not operation:
        return {"code": "not_found", "message": "Operation not found"}
    if operation.status not in {"planned", "conflict"}:
        return {"code": "already_applied", "message": "Operation cannot be applied in this state"}
    operation.status = "committed"; db.commit()
    moved = 0
    conflicts = 0
    for item in db.query(OperationItem).filter(OperationItem.operation_id == operation_id).all():
        if not item.destination:
            continue
        source = Path(item.source); destination = Path(item.destination)
        conflict = validate_move(db, source, destination)
        if conflict:
            item.status = "conflict"; item.conflict = conflict
            conflicts += 1
            db.commit()
            continue
        destination.parent.mkdir(parents=True, exist_ok=True)
        try:
            shutil.move(str(source), str(destination))
            item.status = "moved"; moved += 1
        except Exception as exc:
            item.status = "conflict"; item.conflict = str(exc)
            conflicts += 1
        db.commit()
    operation.status = "complete" if conflicts == 0 else "conflict"
    operation.completed_at = datetime.utcnow(); db.commit()
    return {"moved": moved, "conflicts": conflicts}

def undo_operation(db: Session, operation_id: int) -> dict:
    operation = db.query(Operation).filter(Operation.id == operation_id).first()
    if not operation:
        return {"code": "not_found", "message": "Operation not found"}
    restored = 0; conflicts = 0
    for item in db.query(OperationItem).filter(OperationItem.operation_id == operation_id).all():
        if item.status != "moved" or not item.destination:
            continue
        destination = Path(item.destination); source = Path(item.source)
        try:
            destination = destination.resolve(strict=True)
            source = source.resolve(strict=False)
        except (FileNotFoundError, OSError) as exc:
            item.status = "conflict"; item.conflict = str(exc); conflicts += 1; db.commit(); continue
        if destination.is_symlink() or not any(destination.is_relative_to(root) for root in approved_roots(db)):
            item.status = "conflict"; item.conflict = "Recovery path escaped approved folders"; conflicts += 1
        elif source.exists():
            item.status = "conflict"; item.conflict = "Original path already exists"; conflicts += 1
        else:
            source.parent.mkdir(parents=True, exist_ok=True)
            shutil.move(str(destination), str(source))
            item.status = "restored"; restored += 1
        db.commit()
    operation.status = "undone" if conflicts == 0 else "conflict"
    db.commit()
    return {"restored": restored, "conflicts": conflicts}

def reconcile(db: Session):
    for operation in db.query(Operation).filter(Operation.status == "committed").all():
        operation.status = "conflict"
        for item in db.query(OperationItem).filter(OperationItem.operation_id == operation.id).all():
            source_exists = Path(item.source).exists()
            destination_exists = bool(item.destination and Path(item.destination).exists())
            if not source_exists and destination_exists:
                item.status = "moved"
            elif source_exists and not destination_exists:
                item.status = "planned"
            else:
                item.status = "conflict"; item.conflict = "Move state could not be reconciled"
    db.commit()
