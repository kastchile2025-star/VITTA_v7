"""Serve VITTA, keep its data for every browser on this computer and coordinate its Lider shopping window.

Usage: python vitta_server.py [--port 8001]   (or set VITTA_PORT)
Data: %LOCALAPPDATA%\\VITTA\\estado.json, outside the project (or the folder in VITTA_DATA_DIR).
"""

import argparse
import json
import os
import re
import threading
import time
import uuid
from datetime import date
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit


ROOT = Path(__file__).resolve().parent
PORT = int(os.environ.get("VITTA_PORT", "8001"))
API = "/api/lider/cart"
STATE_API = "/api/state"
LIDER_HOSTS = {"www.lider.cl", "super.lider.cl"}
ACTIVE = {"running", "waiting", "cancelling"}
MAX_BODY = 512 * 1024
MAX_STATE = 8 * 1024 * 1024
DAILY_COPIES = 7

# The page loads only its own scripts and has no inline handlers. Inline style attributes remain
# (progress bars and sprite offsets are set from JavaScript), so styles allow 'unsafe-inline'.
CONTENT_SECURITY_POLICY = "; ".join([
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
])
SECURITY_HEADERS = {
    "Content-Security-Policy": CONTENT_SECURITY_POLICY,
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
}
# Explicit types: on Windows, mimetypes reads the registry, which can map .js to text/plain. Browsers
# refuse to run ES modules served with a wrong type, and nosniff applies the same rule to everything.
CONTENT_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json",
    ".svg": "image/svg+xml",
    ".webp": "image/webp",
    ".woff2": "font/woff2",
    ".txt": "text/plain; charset=utf-8",
}


def local_hosts(port):
    """Host headers accepted: the server answers only to the local addresses, which stops DNS rebinding."""
    return {f"127.0.0.1:{port}", f"localhost:{port}"}


class RequestError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


def valid_product_url(url):
    if not isinstance(url, str) or len(url) > 4096 or re.search(r"[\s\\\x00-\x1f]", url):
        return False
    try:
        parsed = urlsplit(url)
    except ValueError:
        return False
    if parsed.scheme != "https" or parsed.netloc not in LIDER_HOSTS or parsed.fragment:
        return False
    if parsed.path == "/search":
        query = parse_qs(parsed.query, keep_blank_values=True)
        return set(query) == {"q"} and len(query["q"]) == 1 and bool(query["q"][0].strip())
    return not parsed.query and bool(re.fullmatch(
        r"/ip/(?:[a-zA-Z0-9_-]+/)*[0-9]+|/v/[a-zA-Z0-9_-]+", parsed.path
    ))


def read_items(data):
    rows = data.get("items")
    if not isinstance(rows, list) or not 1 <= len(rows) <= 200:
        raise RequestError(400, "Selecciona entre 1 y 200 productos.")
    items = []
    for row in rows:
        if not isinstance(row, dict):
            raise RequestError(400, "Producto inválido.")
        name, url = row.get("name"), row.get("url")
        units, quantity = row.get("units"), row.get("quantity", "")
        if not isinstance(name, str) or not name.strip() or len(name) > 512:
            raise RequestError(400, "Revisa el nombre del producto.")
        if not valid_product_url(url):
            raise RequestError(400, f"Revisa el enlace de Lider para {name}.")
        if not isinstance(quantity, str) or len(quantity) > 100:
            raise RequestError(400, f"Revisa la cantidad de {name}.")
        if units is not None and (type(units) is not int or not 1 <= units <= 99):
            raise RequestError(400, f"La cantidad de envases de {name} debe estar entre 1 y 99.")
        sku = row.get("sku")
        if sku is not None and (not isinstance(sku, str) or not re.fullmatch(r"[0-9]{8,14}", sku)):
            raise RequestError(400, f"El código de producto de {name} es inválido.")
        items.append({"name": name.strip(), "url": url, "quantity": quantity, "units": units, "sku": sku})
    return items


def app_data_folder():
    return Path(os.environ.get("LOCALAPPDATA") or Path.home() / ".local" / "share") / "VITTA"


def data_folder():
    """Where VITTA keeps your data: outside the project, so it is never published with the code."""
    custom = os.environ.get("VITTA_DATA_DIR")
    return Path(custom) if custom else app_data_folder()


def read_state_save(data):
    base, state = data.get("baseRevision"), data.get("state")
    if type(base) is not int or base < 0:
        raise RequestError(400, "Revisión de datos inválida.")
    if not isinstance(state, dict):
        raise RequestError(400, "Los datos deben ser un objeto JSON.")
    return base, state


class StateStore:
    """The app's data, shared by every browser that opens VITTA on this computer.

    Each save names the revision it started from. A save based on an older revision is answered with the
    current data, so the page combines both and saves again: one browser never overwrites another.
    """

    def __init__(self, folder):
        self.folder = Path(folder).resolve()
        if self.folder.is_relative_to(ROOT):
            raise RuntimeError("Los datos de VITTA deben guardarse fuera del proyecto.")
        self.path = self.folder / "estado.json"
        self.lock = threading.Lock()

    def _read(self):
        try:
            data = json.loads(self.path.read_text(encoding="utf-8"))
        except FileNotFoundError:
            return {"revision": 0, "state": None}
        except (UnicodeError, ValueError, RecursionError):
            data = None
        except OSError as error:
            raise RequestError(500, "No se pudo leer el archivo de datos de VITTA.") from error
        if isinstance(data, dict) and type(data.get("revision")) is int and isinstance(data.get("state"), dict):
            return {"revision": data["revision"], "state": data["state"]}
        # A damaged file is kept aside for recovery. The page then saves its own copy again.
        try:
            self.path.replace(self.folder / f"estado.dañado-{int(time.time())}.json")
        except OSError as error:
            raise RequestError(500, "El archivo de datos de VITTA está dañado.") from error
        return {"revision": 0, "state": None}

    def load(self):
        with self.lock:
            return self._read()

    def save(self, base_revision, state):
        with self.lock:
            current = self._read()
            if base_revision != current["revision"]:
                return {"conflict": True, **current}
            revision = current["revision"] + 1
            text = json.dumps({"revision": revision, "state": state}, ensure_ascii=False, separators=(",", ":"))
            try:
                self.folder.mkdir(parents=True, exist_ok=True)
                temporary = self.folder / "estado.json.tmp"
                temporary.write_text(text, encoding="utf-8")
                os.replace(temporary, self.path)
            except OSError as error:
                raise RequestError(500, "No se pudieron guardar los datos en este equipo.") from error
            self._keep_daily_copy(text)
            return {"conflict": False, "revision": revision}

    def _keep_daily_copy(self, text):
        # One copy per day for the last week, besides the copies each browser keeps.
        folder = self.folder / "respaldos"
        try:
            folder.mkdir(exist_ok=True)
            (folder / f"{date.today().isoformat()}.json").write_text(text, encoding="utf-8")
            for old in sorted(folder.glob("????-??-??.json"))[:-DAILY_COPIES]:
                old.unlink()
        except OSError:
            pass  # The data itself was saved; a missing copy does not undo that.


class Cart:
    def __init__(self):
        self.condition = threading.Condition()
        self.state = {"id": None, "status": "idle", "message": "", "items": [], "step": 0}
        self.request_id = None

    def snapshot(self):
        with self.condition:
            return {**self.state, "items": [row.copy() for row in self.state["items"]]}

    def start(self, data):
        items = read_items(data)
        request_id = data.get("requestId")
        if request_id is not None and (
            not isinstance(request_id, str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,80}", request_id)
        ):
            raise RequestError(400, "Identificador de solicitud inválido.")
        with self.condition:
            if request_id is not None and request_id == self.request_id:
                return self.snapshot()
            if self.state["status"] in ACTIVE:
                raise RequestError(409, "Ya hay una compra en curso.")
            self.request_id = request_id
            self.state = {
                "id": uuid.uuid4().hex, "status": "running",
                "message": "Abriendo el navegador de Lider…", "step": 0,
                "items": [dict(row, status="pending", detail="") for row in items],
            }
            threading.Thread(target=self._run, args=(items,), daemon=True).start()
            return self.snapshot()

    def action(self, action, data):
        with self.condition:
            if not self.state["id"] or data.get("id") != self.state["id"]:
                raise RequestError(409, "La operación corresponde a otra compra.")
            if action == "continue":
                if self.state["status"] != "waiting" or data.get("step") != self.state["step"]:
                    raise RequestError(409, "Esta confirmación ya no está pendiente.")
                self.state.update(status="running", message="Continuando en Lider…")
            elif self.state["status"] in {"waiting", "running"}:
                self.state.update(status="cancelling", message="Deteniendo la preparación del carrito…")
            self.condition.notify_all()
            return self.snapshot()

    def _report(self, index, status, detail):
        with self.condition:
            if index is None:
                if self.state["status"] == "running":
                    self.state["message"] = detail
            else:
                self.state["items"][index].update(status=status, detail=detail)

    def _cancelled(self):
        with self.condition:
            return self.state["status"] == "cancelling"

    def _wait_for_user(self, message):
        with self.condition:
            if self._cancelled():
                return False
            self.state.update(status="waiting", message=message, step=self.state["step"] + 1)
            self.condition.wait_for(lambda: self.state["status"] != "waiting")
            return not self._cancelled()

    def _run(self, items):
        try:
            from lider_browser import run_cart

            profile = (app_data_folder() / "LiderChromeProfile").resolve()
            if profile.is_relative_to(ROOT):
                raise RuntimeError("El perfil del navegador debe guardarse fuera del proyecto.")
            profile.mkdir(parents=True, exist_ok=True)
            run_cart(items, profile, self._report, self._wait_for_user, self._cancelled)
            status, message = "done", "Preparación del carrito finalizada."
        except ModuleNotFoundError as error:
            status, message = "error", f"Falta el componente {error.name} en el servidor local."
        except Exception as error:
            status, message = "error", str(error)[:700] or "No se pudo preparar el carrito."
        with self.condition:
            if self._cancelled():
                status, message = "cancelled", "Preparación cancelada. Puedes revisar tu carrito en Lider."
            for row in self.state["items"]:
                if row["status"] == "pending":
                    row.update(status="skipped", detail="Pendiente de revisión en Lider.")
            self.state.update(status=status, message=message)
            self.condition.notify_all()


class VittaHandler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, **CONTENT_TYPES}
    # Static files are revalidated on every load (a cheap 304), so an updated app is never mixed with
    # cached scripts. API responses are never stored.
    cache_control = "no-cache"

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        for name, value in SECURITY_HEADERS.items():
            self.send_header(name, value)
        self.send_header("Cache-Control", self.cache_control)
        super().end_headers()

    def local_request(self):
        return self.headers.get("Host") in self.server.allowed_hosts

    def send_json(self, status, data):
        encoded = json.dumps(data).encode("utf-8")
        self.cache_control = "no-store"
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(encoded)))
        self.end_headers()
        self.wfile.write(encoded)

    def send_head(self):
        # Only public application resources are served, even if the project grows.
        path = Path(self.translate_path(self.path)).resolve()
        if not self.local_request():
            self.send_error(403)
        elif path in {ROOT, ROOT / "index.html"}:
            return super().send_head()
        elif path.is_relative_to(ROOT / "assets") and path.is_file():
            return super().send_head()
        else:
            self.send_error(404)
        return None

    def do_GET(self):
        if self.path not in {API, STATE_API}:
            return super().do_GET()
        if not self.local_request():
            return self.send_json(403, {"error": "Origen local requerido."})
        if self.path == API:
            return self.send_json(200, self.server.cart.snapshot())
        try:
            self.send_json(200, self.server.store.load())
        except RequestError as error:
            self.send_json(error.status, {"error": str(error)})

    def body_limit(self):
        return MAX_STATE if self.path == STATE_API else MAX_BODY

    def discard_body(self):
        # Closing a socket with unread request data resets the connection on Windows, and the client
        # then sees a network failure instead of the error message. Read an acceptable body first.
        try:
            length = int(self.headers.get("Content-Length", ""))
        except ValueError:
            return
        if 0 < length <= self.body_limit():
            self.rfile.read(length)

    def do_POST(self):
        body_read = False
        try:
            host = self.headers.get("Host")
            if not self.local_request() or self.headers.get("Origin") != f"http://{host}":
                raise RequestError(403, "Inicia la operación desde la ventana local de VITTA.")
            if self.path not in {API, API + "/continue", API + "/cancel", STATE_API}:
                raise RequestError(404, "Operación desconocida.")
            if self.headers.get_content_type() != "application/json":
                raise RequestError(415, "Se esperaba una solicitud JSON.")
            try:
                length = int(self.headers.get("Content-Length", ""))
            except ValueError:
                raise RequestError(411, "Se requiere el tamaño de la solicitud.")
            if not 0 < length <= self.body_limit():
                raise RequestError(413, "La solicitud excede el tamaño permitido.")
            body = self.rfile.read(length)
            body_read = True
            try:
                data = json.loads(body.decode("utf-8"))
            except (UnicodeError, ValueError, RecursionError):
                raise RequestError(400, "La solicitud JSON es inválida.")
            if not isinstance(data, dict):
                raise RequestError(400, "La solicitud debe ser un objeto JSON.")
            if self.path == STATE_API:
                # A conflict is an expected answer (another browser saved first), not an error.
                self.send_json(200, self.server.store.save(*read_state_save(data)))
            elif self.path == API:
                self.send_json(202, self.server.cart.start(data))
            else:
                self.send_json(200, self.server.cart.action(self.path.rsplit("/", 1)[1], data))
        except RequestError as error:
            if not body_read:
                self.discard_body()
            self.send_json(error.status, {"error": str(error)})


class VittaServer(ThreadingHTTPServer):
    """Listens on 127.0.0.1 only. Port 0 picks a free port (used by the tests)."""

    def __init__(self, port=PORT, handler=VittaHandler, data_dir=None):
        super().__init__(("127.0.0.1", port), handler)
        self.allowed_hosts = local_hosts(self.server_address[1])
        self.cart = Cart()
        self.store = StateStore(data_dir or data_folder())


def main(argv=None):
    parser = argparse.ArgumentParser(description="Servidor local de VITTA.")
    parser.add_argument("--port", type=int, default=PORT, help=f"puerto local (por defecto {PORT} o VITTA_PORT)")
    args = parser.parse_args(argv)
    with VittaServer(args.port) as server:
        # VS Code's task waits for this exact line before opening the app.
        print(f"Serving HTTP on 127.0.0.1 port {server.server_address[1]} (VITTA)", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
