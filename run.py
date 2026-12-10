import os
import secrets
import subprocess
import sys
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent

def main():
    token = secrets.token_urlsafe(32)
    os.environ["LUMOS_RUN_TOKEN"] = token
    sys.path.insert(0, str(ROOT))
    env = os.environ.copy()
    env["LUMOS_RUN_TOKEN"] = token
    uvicorn = subprocess.Popen([
        sys.executable, "-m", "uvicorn", "backend.app.main:app",
        "--host", "127.0.0.1", "--port", "4173"
    ], cwd=ROOT, env=env)
    webbrowser.open("http://127.0.0.1:4173")
    try:
        uvicorn.wait()
    except KeyboardInterrupt:
        uvicorn.terminate()

if __name__ == "__main__":
    main()
