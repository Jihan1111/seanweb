#!/usr/bin/env python3
"""Cross-platform UTS launcher with an approval-gated local input bridge."""

from __future__ import annotations

import argparse
import hashlib
import hmac
import http.server
import json
import logging
import os
import platform
import plistlib
import re
import secrets
import shutil
import socket
import stat
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import venv
import zipfile
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
MANIFEST_PATH = BASE_DIR / "platforms.json"
REQUIREMENTS_PATH = BASE_DIR / "requirements.txt"
MAX_DOWNLOAD_BYTES = 800 * 1024 * 1024
MAX_AGENT_ACTIONS = 12
MAX_AGENT_TEXT = 500
ALLOWED_KEYS = {
    "backspace", "delete", "down", "end", "enter", "esc", "home",
    "left", "right", "space", "tab", "up",
}


def app_support_dir() -> Path:
    if sys.platform == "win32":
        root = Path(os.environ.get("LOCALAPPDATA", Path.home() / "AppData" / "Local"))
    elif sys.platform == "darwin":
        root = Path.home() / "Library" / "Application Support"
    else:
        root = Path(os.environ.get("XDG_DATA_HOME", Path.home() / ".local" / "share"))
    path = root / "UTSLauncher"
    path.mkdir(parents=True, exist_ok=True)
    return path


APP_HOME = app_support_dir()
LOG_PATH = APP_HOME / "launcher.log"
logging.basicConfig(
    filename=LOG_PATH,
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(message)s",
)


def notify(title: str, message: str, error: bool = False) -> None:
    logging.error("%s: %s", title, message) if error else logging.info("%s: %s", title, message)
    try:
        import tkinter as tk
        from tkinter import messagebox

        root = tk.Tk()
        root.withdraw()
        if error:
            messagebox.showerror(title, message, parent=root)
        else:
            messagebox.showinfo(title, message, parent=root)
        root.destroy()
    except Exception:
        print(f"{title}: {message}", file=sys.stderr if error else sys.stdout, flush=True)


def ask_yes_no(title: str, message: str) -> bool:
    try:
        import tkinter as tk
        from tkinter import messagebox

        root = tk.Tk()
        root.withdraw()
        result = messagebox.askyesno(title, message, parent=root)
        root.destroy()
        return result
    except Exception:
        if not sys.stdin.isatty():
            return False
        return input(f"{message}\nContinue? [y/N] ").strip().lower() in {"y", "yes"}


def detect_platform() -> str:
    system = platform.system().lower()
    if system == "windows":
        return "windows"
    if system == "darwin":
        return "macos"
    if system == "linux":
        release_info = ""
        try:
            release_info = Path("/etc/lsb-release").read_text(encoding="utf-8").lower()
        except OSError:
            pass
        is_crostini = (
            "chromeos" in release_info
            or "crostini" in os.environ.get("CHROMEOS_RELEASE_NAME", "").lower()
            or Path("/dev/.cros_milestone").exists()
            or Path("/mnt/chromeos").exists()
        )
        if is_crostini:
            if platform.machine().lower() not in {"x86_64", "amd64"}:
                raise RuntimeError("The current ChromeOS Crostini build supports x86_64 devices only.")
            return "chromeos_crostini"
    raise RuntimeError(
        "UTS supports Windows, macOS, and ChromeOS through its Linux (Crostini) environment. "
        "On ChromeOS, enable Linux development environment and run this launcher inside Linux."
    )


def load_manifest() -> dict:
    try:
        manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        raise RuntimeError(f"Launcher platform configuration is invalid: {error}") from error
    required = {"release_api", "release_repository", "app_assets", "automation"}
    if not required.issubset(manifest):
        raise RuntimeError("Launcher platform configuration is missing required fields.")
    if manifest["release_api"] != (
        f"https://api.github.com/repos/{manifest['release_repository']}/releases/latest"
    ):
        raise RuntimeError("Launcher release API must match the configured GitHub repository.")
    return manifest


def request_url(url: str, timeout: int = 25):
    request = urllib.request.Request(
        url,
        headers={
            "Accept": "application/vnd.github+json",
            "User-Agent": "UTS-Launcher",
        },
    )
    return urllib.request.urlopen(request, timeout=timeout)


def get_latest_release(manifest: dict) -> dict | None:
    try:
        with request_url(manifest["release_api"]) as response:
            release = json.loads(response.read(4 * 1024 * 1024).decode("utf-8"))
        if release.get("draft") or release.get("prerelease"):
            return None
        return release
    except (OSError, urllib.error.URLError, json.JSONDecodeError) as error:
        logging.warning("Could not retrieve the latest UTS release: %s", error)
        return None


def selected_asset(platform_name: str, release: dict, manifest: dict) -> dict | None:
    assets = manifest["app_assets"]
    if platform_name == "macos":
        arch = platform.machine().lower()
        if arch in {"arm64", "aarch64"}:
            key = "macos_arm64"
        elif arch in {"x86_64", "amd64"}:
            key = "macos_x64"
        else:
            return None
    else:
        key = platform_name
    pattern = re.compile(assets[key])
    matching = [
        asset for asset in release.get("assets", [])
        if pattern.fullmatch(asset.get("name", ""))
    ]
    return matching[0] if len(matching) == 1 else None


def allowed_download_url(url: str, repository: str) -> bool:
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme != "https":
        return False
    host = (parsed.hostname or "").lower()
    return (
        host == "github.com"
        and parsed.path.startswith(f"/{repository}/releases/download/")
    )


def download_bytes(url: str, destination: Path, repository: str) -> None:
    if not allowed_download_url(url, repository):
        raise RuntimeError("The release asset URL did not match the configured GitHub repository.")
    partial = destination.with_suffix(destination.suffix + ".part")
    try:
        with request_url(url) as response, partial.open("wb") as target:
            final_host = (urllib.parse.urlparse(response.geturl()).hostname or "").lower()
            final_url = urllib.parse.urlparse(response.geturl())
            if final_url.scheme != "https" or final_host not in {
                "github.com",
                "objects.githubusercontent.com",
                "release-assets.githubusercontent.com",
            }:
                raise RuntimeError("The release download redirected to an untrusted host.")
            total = 0
            while True:
                chunk = response.read(1024 * 1024)
                if not chunk:
                    break
                total += len(chunk)
                if total > MAX_DOWNLOAD_BYTES:
                    raise RuntimeError("The UTS app download exceeds the 800 MB safety limit.")
                target.write(chunk)
        partial.replace(destination)
    except Exception:
        partial.unlink(missing_ok=True)
        raise


def download_release_asset(asset: dict, release: dict, repository: str) -> Path:
    assets = {entry.get("name"): entry for entry in release.get("assets", [])}
    checksum_name = asset["name"] + ".sha256"
    checksum_asset = assets.get(checksum_name)
    if not checksum_asset:
        raise RuntimeError(f"The release has no SHA-256 checksum for {asset['name']}.")

    downloads = APP_HOME / "downloads"
    downloads.mkdir(parents=True, exist_ok=True)
    destination = downloads / asset["name"]
    checksum_path = downloads / checksum_name
    download_bytes(asset["browser_download_url"], destination, repository)
    try:
        download_bytes(checksum_asset["browser_download_url"], checksum_path, repository)
        checksum_contents = checksum_path.read_text(encoding="ascii").strip()
        match = re.match(r"^([0-9a-fA-F]{64})(?:\s+.*)?$", checksum_contents)
        if not match:
            raise RuntimeError("The release checksum file has an invalid format.")
        digest = hashlib.sha256()
        with destination.open("rb") as source:
            for chunk in iter(lambda: source.read(1024 * 1024), b""):
                digest.update(chunk)
        if not hmac.compare_digest(digest.hexdigest().lower(), match.group(1).lower()):
            raise RuntimeError(f"SHA-256 verification failed for {asset['name']}.")
        logging.info("Verified SHA-256 for downloaded asset %s.", asset["name"])
        return destination
    except Exception:
        destination.unlink(missing_ok=True)
        raise
    finally:
        checksum_path.unlink(missing_ok=True)


def choose_local_app(platform_name: str) -> Path | None:
    filters = {
        "windows": [("UTS Windows app", "*.exe")],
        "macos": [("UTS macOS ZIP bundle", "*.zip")],
        "chromeos_crostini": [("UTS ChromeOS Crostini AppImage", "*.AppImage")],
    }
    try:
        import tkinter as tk
        from tkinter import filedialog

        root = tk.Tk()
        root.withdraw()
        choice = filedialog.askopenfilename(
            title="Select the UTS app for this device",
            filetypes=filters[platform_name] + [("All files", "*.*")],
            parent=root,
        )
        root.destroy()
        return Path(choice) if choice else None
    except Exception as error:
        logging.warning("Could not open the UTS app file picker: %s", error)
        if not sys.stdin.isatty():
            return None
        choice = input("Enter the full path to the compatible UTS app: ").strip().strip('"')
        return Path(choice).expanduser() if choice else None


def expected_suffix(platform_name: str) -> str:
    return {
        "windows": ".exe",
        "macos": ".zip",
        "chromeos_crostini": ".appimage",
    }[platform_name]


def cached_app(platform_name: str) -> Path | None:
    apps_dir = APP_HOME / "apps"
    apps_dir.mkdir(parents=True, exist_ok=True)
    if platform_name == "macos":
        bundles = [
            bundle.parent for bundle in apps_dir.glob("macos-*/*.app")
            if (bundle / "Contents" / "MacOS").is_dir()
        ]
        return max(bundles, key=lambda path: path.stat().st_mtime) if bundles else None
    pattern = {
        "windows": "UTS-Portable-*.exe",
        "chromeos_crostini": "UTS-ChromeOS-Crostini-*.AppImage",
    }[platform_name]
    matches = sorted(apps_dir.glob(pattern), key=lambda path: path.stat().st_mtime, reverse=True)
    for candidate in matches:
        if candidate.is_file() and candidate.stat().st_size > 0:
            return candidate
    return None


def install_local_file(platform_name: str, source: Path) -> Path:
    if source.suffix.lower() != expected_suffix(platform_name):
        raise RuntimeError(f"Select the {expected_suffix(platform_name)} build for this operating system.")
    if not source.is_file() or source.stat().st_size == 0:
        raise RuntimeError("The selected UTS app file is missing or empty.")
    apps_dir = APP_HOME / "apps"
    apps_dir.mkdir(parents=True, exist_ok=True)
    destination = apps_dir / source.name
    if source.resolve() != destination.resolve():
        temporary = destination.with_suffix(destination.suffix + ".part")
        shutil.copyfile(source, temporary)
        temporary.replace(destination)
    return destination


def unzip_macos_bundle(archive: Path) -> Path:
    apps_dir = APP_HOME / "apps"
    apps_dir.mkdir(parents=True, exist_ok=True)
    target = apps_dir / f"macos-{archive.stem}"
    app_candidates = list(target.glob("*.app"))
    if app_candidates and any((item / "Contents" / "MacOS").is_dir() for item in app_candidates):
        return target

    extract_dir = Path(tempfile.mkdtemp(prefix="uts-macos-", dir=apps_dir))
    try:
        with zipfile.ZipFile(archive) as bundle:
            for item in bundle.infolist():
                item_path = (extract_dir / item.filename).resolve()
                if not item_path.is_relative_to(extract_dir.resolve()):
                    raise RuntimeError("The macOS app archive contains an unsafe path.")
            bundle.extractall(extract_dir)

        apps = list(extract_dir.rglob("*.app"))
        if len(apps) != 1 or not (apps[0] / "Contents" / "MacOS").is_dir():
            raise RuntimeError("The downloaded macOS archive does not contain one valid UTS app.")
        target.mkdir(exist_ok=True)
        app_destination = target / apps[0].name
        if app_destination.exists():
            raise RuntimeError("A conflicting UTS app directory already exists in launcher data.")
        shutil.move(str(apps[0]), str(app_destination))
        main_binaries = [path for path in (app_destination / "Contents" / "MacOS").iterdir() if path.is_file()]
        if not main_binaries:
            raise RuntimeError("The macOS app has no launchable executable.")
        main_binaries[0].chmod(main_binaries[0].stat().st_mode | stat.S_IXUSR)
        return target
    finally:
        shutil.rmtree(extract_dir, ignore_errors=True)


def resolve_app(platform_name: str, explicit_app: Path | None = None) -> tuple[Path, Path | None]:
    if explicit_app:
        selected = install_local_file(platform_name, explicit_app.expanduser())
        if platform_name == "macos":
            installed_bundle = unzip_macos_bundle(selected)
            selected.unlink(missing_ok=True)
            return installed_bundle, None
        return selected, None

    existing = cached_app(platform_name)
    if existing:
        return existing, None

    manifest = load_manifest()
    release = get_latest_release(manifest)
    app_file = None
    downloaded_asset = None
    if release:
        asset = selected_asset(platform_name, release, manifest)
        if asset:
            try:
                downloaded_asset = download_release_asset(
                    asset,
                    release,
                    manifest["release_repository"],
                )
                app_file = downloaded_asset
            except (OSError, RuntimeError, urllib.error.URLError) as error:
                logging.warning("Could not download the verified UTS app: %s", error)

    if not app_file:
        notify(
            "Choose the UTS app",
            "There is no compatible verified UTS build available online yet. Select the app built for this operating system.",
        )
        selected_file = choose_local_app(platform_name)
        if not selected_file:
            raise RuntimeError("No compatible UTS app was selected.")
        app_file = selected_file

    if platform_name == "macos":
        installed_archive = install_local_file(platform_name, app_file)
        installed_bundle = unzip_macos_bundle(installed_archive)
        installed_archive.unlink(missing_ok=True)
        return installed_bundle, downloaded_asset
    installed = install_local_file(platform_name, app_file)
    return installed, downloaded_asset if downloaded_asset and downloaded_asset.resolve() != installed.resolve() else None


def bridge_source() -> str:
    return r'''
import hmac
import json
import os
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HOST = "127.0.0.1"
PORT = int(os.environ["UTS_AGENT_BRIDGE_PORT"])
TOKEN = os.environ["UTS_AGENT_BRIDGE_TOKEN"]
MAX_ACTIONS = 12
MAX_TEXT = 500
ALLOWED_KEYS = {
    "backspace", "delete", "down", "end", "enter", "esc", "home",
    "left", "right", "space", "tab", "up",
}

def validate_actions(actions, width, height):
    if not isinstance(actions, list) or not 1 <= len(actions) <= MAX_ACTIONS:
        raise ValueError("Choose between 1 and 12 actions.")
    if not isinstance(width, int) or not isinstance(height, int) or width < 1 or height < 1:
        raise ValueError("The display size is unavailable.")
    checked = []
    for index, action in enumerate(actions, 1):
        if not isinstance(action, dict):
            raise ValueError(f"Action {index} is invalid.")
        if action.get("type") == "click":
            x, y = action.get("x"), action.get("y")
            if type(x) is not int or type(y) is not int or not (0 <= x < width and 0 <= y < height):
                raise ValueError(f"Action {index} is outside the display.")
            checked.append({"type": "click", "x": x, "y": y})
        elif action.get("type") == "type":
            text = action.get("text")
            if not isinstance(text, str) or not 1 <= len(text) <= MAX_TEXT:
                raise ValueError(f"Action {index} must contain 1 to 500 characters.")
            if not text.isascii():
                raise ValueError("Typing non-ASCII text is not supported by the local input bridge.")
            checked.append({"type": "type", "text": text})
        elif action.get("type") == "press":
            key = action.get("key")
            if not isinstance(key, str) or key.lower() not in ALLOWED_KEYS:
                raise ValueError(f"Action {index} uses a key that is not allowed.")
            checked.append({"type": "press", "key": key.lower()})
        else:
            raise ValueError(f"Action {index} has an unsupported action type.")
    return checked

class Handler(BaseHTTPRequestHandler):
    def log_message(self, format_string, *args):
        print("agent bridge: " + format_string % args, file=sys.stderr, flush=True)

    def respond(self, status, payload):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def authorized(self):
        supplied = self.headers.get("X-UTS-Agent-Token", "")
        return hmac.compare_digest(supplied, TOKEN)

    def do_GET(self):
        if self.path != "/health" or not self.authorized():
            self.respond(404, {"ok": False})
            return
        self.respond(200, {"ok": True})

    def do_POST(self):
        if self.path != "/actions":
            self.respond(404, {"ok": False, "error": "Unknown endpoint."})
            return
        if not self.authorized():
            self.respond(403, {"ok": False, "error": "Invalid local bridge token."})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length < 1 or length > 16384:
                raise ValueError("Request size is invalid.")
            payload = json.loads(self.rfile.read(length))
            import pyautogui
            width, height = pyautogui.size()
            actions = validate_actions(payload.get("actions"), width, height)
        except (ValueError, TypeError, json.JSONDecodeError) as error:
            self.respond(400, {"ok": False, "error": str(error)})
            return
        executed = 0
        try:
            for action in actions:
                if action["type"] == "click":
                    pyautogui.click(action["x"], action["y"])
                elif action["type"] == "type":
                    pyautogui.write(action["text"], interval=0.01)
                else:
                    pyautogui.press(action["key"])
                executed += 1
            self.respond(200, {"ok": True, "executed": executed})
        except Exception as error:
            print(f"agent bridge action failed after {executed} step(s): {error}", file=sys.stderr, flush=True)
            self.respond(500, {"ok": False, "executed": executed, "error": "The input action could not be completed."})

    def version_string(self):
        return "UTS-Agent-Bridge/1.0"

ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
'''


def virtualenv_python(venv_dir: Path) -> Path:
    return venv_dir / ("Scripts/python.exe" if os.name == "nt" else "bin/python")


def ensure_automation_runtime() -> Path | None:
    venv_dir = APP_HOME / "automation-venv"
    interpreter = virtualenv_python(venv_dir)
    if interpreter.exists():
        check = subprocess.run(
            [str(interpreter), "-c", "import pyautogui"],
            capture_output=True,
            text=True,
            timeout=20,
            check=False,
        )
        if check.returncode == 0:
            return interpreter
        logging.warning("Existing PyAutoGUI runtime is unavailable: %s", check.stderr.strip())
    else:
        if not ask_yes_no(
            "Enable approved Agentic AI input",
            "Install PyAutoGUI in a private UTS launcher environment? This enables mouse and keyboard actions inside UTS only, after you review and approve each batch.",
        ):
            logging.info("Optional local input runtime was declined.")
            return None
        venv.create(venv_dir, with_pip=True)

    install = subprocess.run(
        [
            str(interpreter),
            "-m",
            "pip",
            "install",
            "--disable-pip-version-check",
            "-r",
            str(REQUIREMENTS_PATH),
        ],
        capture_output=True,
        text=True,
        timeout=600,
        check=False,
    )
    if install.returncode != 0:
        detail = (install.stderr or install.stdout).strip()[-2000:]
        raise RuntimeError(f"Could not install the optional input dependency: {detail}")
    check = subprocess.run(
        [str(interpreter), "-c", "import pyautogui"],
        capture_output=True,
        text=True,
        timeout=30,
        check=False,
    )
    if check.returncode != 0:
        raise RuntimeError(f"PyAutoGUI could not initialize on this device: {check.stderr.strip()[-1000:]}")
    return interpreter


def choose_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as listener:
        listener.bind(("127.0.0.1", 0))
        return listener.getsockname()[1]


def start_input_bridge(interpreter: Path) -> tuple[subprocess.Popen, str, int]:
    script_path = APP_HOME / "agent-bridge.py"
    script_path.write_text(bridge_source(), encoding="utf-8")
    port = choose_free_port()
    token = secrets.token_urlsafe(32)
    env = os.environ.copy()
    env["UTS_AGENT_BRIDGE_PORT"] = str(port)
    env["UTS_AGENT_BRIDGE_TOKEN"] = token
    env["PYTHONDONTWRITEBYTECODE"] = "1"
    log = (APP_HOME / "agent-bridge.log").open("a", encoding="utf-8")
    process = subprocess.Popen(
        [str(interpreter), str(script_path)],
        cwd=str(APP_HOME),
        env=env,
        stdin=subprocess.DEVNULL,
        stdout=log,
        stderr=subprocess.STDOUT,
        creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
    )
    log.close()
    health_url = f"http://127.0.0.1:{port}/health"
    deadline = time.monotonic() + 15
    while time.monotonic() < deadline:
        if process.poll() is not None:
            raise RuntimeError("The local input bridge stopped during startup. Check launcher diagnostics.")
        try:
            request = urllib.request.Request(health_url, headers={"X-UTS-Agent-Token": token})
            with urllib.request.urlopen(request, timeout=1) as response:
                if response.status == 200 and json.loads(response.read().decode("utf-8")).get("ok"):
                    logging.info("Approval-gated local input bridge is ready on loopback.")
                    return process, token, port
        except (OSError, urllib.error.URLError, json.JSONDecodeError):
            time.sleep(0.2)
    process.terminate()
    process.wait(timeout=5)
    raise RuntimeError("The local input bridge did not become ready.")


def shutdown_bridge(process: subprocess.Popen | None) -> None:
    if not process or process.poll() is not None:
        return
    process.terminate()
    try:
        process.wait(timeout=5)
    except subprocess.TimeoutExpired:
        process.kill()
        process.wait(timeout=5)


def app_command(platform_name: str, app_path: Path) -> tuple[list[str], Path]:
    if platform_name == "macos":
        apps = list(app_path.glob("*.app"))
        if len(apps) != 1:
            raise RuntimeError("The macOS UTS app bundle could not be located.")
        with (apps[0] / "Contents" / "Info.plist").open("rb") as info_file:
            executable_name = plistlib.load(info_file).get("CFBundleExecutable")
        executable = apps[0] / "Contents" / "MacOS" / str(executable_name or "")
        if not executable.is_file():
            raise RuntimeError("The macOS UTS app has no valid launch executable.")
        return [str(executable)], apps[0].parent
    if platform_name == "chromeos_crostini":
        app_path.chmod(app_path.stat().st_mode | stat.S_IXUSR)
        return [str(app_path), "--appimage-extract-and-run"], app_path.parent
    return [str(app_path)], app_path.parent


def main() -> int:
    parser = argparse.ArgumentParser(description="Launch UTS with its optional local input bridge.")
    parser.add_argument(
        "--app",
        type=Path,
        help="use a local UTS app file instead of checking releases or opening a file picker",
    )
    arguments = parser.parse_args()
    platform_name = detect_platform()
    app_path, downloaded_asset = resolve_app(platform_name, arguments.app)
    automation_process = None
    bridge_token = None
    bridge_port = None
    try:
        try:
            interpreter = ensure_automation_runtime()
            if interpreter:
                automation_process, bridge_token, bridge_port = start_input_bridge(interpreter)
        except (OSError, RuntimeError, subprocess.SubprocessError) as error:
            logging.exception("Optional local input bridge setup failed.")
            notify("Agentic AI input unavailable", f"{error}\n\nUTS will still launch without local input actions.", error=True)

        command, working_dir = app_command(platform_name, app_path)
        env = os.environ.copy()
        env["OLLAMA_HOST"] = "127.0.0.1:11434"
        if automation_process and bridge_token and bridge_port:
            env["UTS_AGENT_BRIDGE_PORT"] = str(bridge_port)
            env["UTS_AGENT_BRIDGE_TOKEN"] = bridge_token
        else:
            env.pop("UTS_AGENT_BRIDGE_PORT", None)
            env.pop("UTS_AGENT_BRIDGE_TOKEN", None)

        logging.info("Launching UTS for detected platform %s from %s.", platform_name, app_path)
        app_process = subprocess.Popen(
            command,
            cwd=str(working_dir),
            env=env,
            stdin=subprocess.DEVNULL,
        )
        exit_code = app_process.wait()
        logging.info("UTS exited with code %s.", exit_code)
        return exit_code
    finally:
        shutdown_bridge(automation_process)
        if downloaded_asset and downloaded_asset.exists():
            downloaded_asset.unlink(missing_ok=True)
            logging.info("Removed temporary verified UTS download %s.", downloaded_asset.name)


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (OSError, RuntimeError, urllib.error.URLError, zipfile.BadZipFile) as error:
        logging.exception("UTS launcher failed.")
        notify("UTS could not start", f"{error}\n\nLauncher diagnostics: {LOG_PATH}", error=True)
        raise SystemExit(1)
