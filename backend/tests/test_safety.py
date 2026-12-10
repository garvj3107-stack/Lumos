from pathlib import Path
from PIL import Image
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from backend.app.db.database import Base
from backend.app.db.models import Folder
from backend.app.services.organiser import plan_operation, apply_operation, undo_operation

def db_session(tmp_path):
    engine = create_engine(f"sqlite:///{tmp_path / 'test.db'}")
    Base.metadata.create_all(engine)
    return sessionmaker(bind=engine)()

def test_move_and_undo_restore_file(tmp_path):
    db = db_session(tmp_path)
    source_dir = tmp_path / "source"; destination_dir = tmp_path / "source" / "Archive"
    source_dir.mkdir(); destination_dir.mkdir(exist_ok=True)
    source = source_dir / "photo.jpg"
    Image.new("RGB", (20, 20), "red").save(source)
    db.add(Folder(path=str(source_dir), approved=True)); db.commit()
    destination = destination_dir / "photo.jpg"
    operation = plan_operation(db, [{"source": str(source), "destination": str(destination)}])
    result = apply_operation(db, operation.id)
    assert result["moved"] == 1
    assert not source.exists() and destination.exists()
    restored = undo_operation(db, operation.id)
    assert restored["restored"] == 1
    assert source.exists() and not destination.exists()

def test_destination_is_not_overwritten(tmp_path):
    db = db_session(tmp_path)
    root = tmp_path / "photos"; root.mkdir()
    source = root / "source.jpg"; destination = root / "existing.jpg"
    Image.new("RGB", (20, 20), "blue").save(source)
    Image.new("RGB", (20, 20), "green").save(destination)
    db.add(Folder(path=str(root), approved=True)); db.commit()
    operation = plan_operation(db, [{"source": str(source), "destination": str(destination)}])
    result = apply_operation(db, operation.id)
    assert result["conflicts"] == 1
    assert source.exists() and destination.exists()

def test_external_destination_is_rejected(tmp_path):
    db = db_session(tmp_path)
    approved = tmp_path / "approved"; outside = tmp_path / "outside"
    approved.mkdir(); outside.mkdir()
    source = approved / "source.jpg"; destination = outside / "moved.jpg"
    Image.new("RGB", (20, 20)).save(source)
    db.add(Folder(path=str(approved), approved=True)); db.commit()
    operation = plan_operation(db, [{"source": str(source), "destination": str(destination)}])
    result = apply_operation(db, operation.id)
    assert result["conflicts"] == 1
    assert source.exists() and not destination.exists()
