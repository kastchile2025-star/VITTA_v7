"""Pruebas del servidor local. Ejecutar: python -m unittest discover -s tests

Nunca abren Chrome ni Lider: el navegador se reemplaza por funciones de prueba.
"""

import http.client
import json
import os
import re
import shutil
import sys
import tempfile
import threading
import time
import types
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import vitta_server as vs  # noqa: E402

PRODUCT = "https://super.lider.cl/ip/lacteos/00780295500779"
SEARCH = "https://super.lider.cl/search?q=palta"


def row(**changes):
    return {"name": "Palta", "url": SEARCH, **changes}


class ValidProductUrlTest(unittest.TestCase):
    def test_accepts_product_pages_searches_and_categories(self):
        for url in (PRODUCT, "https://www.lider.cl/ip/00780295500779", SEARCH,
                    "https://super.lider.cl/search?q=at%C3%BAn+al+agua", "https://www.lider.cl/v/platos-listos"):
            with self.subTest(url=url):
                self.assertTrue(vs.valid_product_url(url))

    def test_rejects_other_sites_and_unexpected_shapes(self):
        for url in (
            "http://super.lider.cl/ip/123",  # without https
            "https://evil.com/ip/123",
            "https://super.lider.cl.evil.com/ip/123",
            "https://super.lider.cl:444/ip/123",
            "https://user@super.lider.cl/ip/123",
            "https://super.lider.cl/ip/123?utm_source=x",
            "https://super.lider.cl/ip/123#top",
            "https://super.lider.cl/ip/abc",
            "https://super.lider.cl/cart",
            "https://super.lider.cl/search?q=palta&page=2",
            "https://super.lider.cl/search?q=%20",
            "https://super.lider.cl/ip/12 3",
            "https://super.lider.cl/ip\\123",
            SEARCH + "a" * 5000,
            None,
            123,
        ):
            with self.subTest(url=url):
                self.assertFalse(vs.valid_product_url(url))


class ReadItemsTest(unittest.TestCase):
    def assertRejected(self, data):
        with self.assertRaises(vs.RequestError) as caught:
            vs.read_items(data)
        self.assertEqual(caught.exception.status, 400)

    def test_returns_clean_rows(self):
        rows = vs.read_items({"items": [row(name="  Palta  ", units=2, sku="00780295500779", quantity="2 envases")]})
        self.assertEqual(rows, [{"name": "Palta", "url": SEARCH, "quantity": "2 envases", "units": 2,
                                 "sku": "00780295500779"}])

    def test_list_must_have_between_1_and_200_rows(self):
        self.assertRejected({"items": []})
        self.assertRejected({"items": [row()] * 201})
        self.assertRejected({"items": row()})
        self.assertRejected({})
        self.assertEqual(len(vs.read_items({"items": [row()] * 200})), 200)

    def test_units_are_whole_packages_from_1_to_99(self):
        for units in (0, 100, 1.5, 1.0, True, "2"):
            with self.subTest(units=units):
                self.assertRejected({"items": [row(units=units)]})
        for units in (None, 1, 99):
            self.assertEqual(vs.read_items({"items": [row(units=units)]})[0]["units"], units)

    def test_rejects_bad_names_quantities_links_and_codes(self):
        for bad in (row(name=""), row(name="   "), row(name="x" * 513), row(name=None), row(quantity="x" * 101),
                    row(quantity=3), row(url="https://evil.com/ip/1"), row(sku="123"), row(sku=780295500779),
                    "no es un objeto"):
            with self.subTest(row=bad):
                self.assertRejected({"items": [bad]})


def fake_browser(run_cart):
    module = types.ModuleType("lider_browser")
    module.run_cart = run_cart
    return module


class CartTest(unittest.TestCase):
    def setUp(self):
        # The cart creates its Chrome profile under LOCALAPPDATA: use a throwaway folder.
        self.appdata = tempfile.TemporaryDirectory()
        self.addCleanup(self.appdata.cleanup)
        env = mock.patch.dict(os.environ, {"LOCALAPPDATA": self.appdata.name})
        env.start()
        self.addCleanup(env.stop)
        self.cart = vs.Cart()

    def use_browser(self, run_cart):
        modules = mock.patch.dict(sys.modules, {"lider_browser": fake_browser(run_cart)})
        modules.start()
        self.addCleanup(modules.stop)

    def wait_status(self, *statuses, timeout=3):
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            snapshot = self.cart.snapshot()
            if snapshot["status"] in statuses:
                return snapshot
            time.sleep(0.01)
        self.fail(f"Se esperaba {statuses}, el estado es {self.cart.snapshot()['status']}")

    def finish_on_cleanup(self):
        # Never leave a worker waiting when a test fails.
        self.addCleanup(lambda: self.cart.snapshot()["id"] and self.cart.action("cancel", {"id": self.cart.snapshot()["id"]}))

    def test_complete_purchase(self):
        profiles = []

        def run_cart(items, profile, report, wait_for_user, cancelled):
            profiles.append(profile)
            if wait_for_user("Inicia sesión"):
                for index, _ in enumerate(items):
                    report(index, "added", "Cantidad confirmada")

        self.use_browser(run_cart)
        self.finish_on_cleanup()
        started = self.cart.start({"requestId": "r1", "items": [row(), row(name="Leche")]})
        self.assertEqual(started["status"], "running")
        waiting = self.wait_status("waiting")
        self.assertEqual((waiting["message"], waiting["step"]), ("Inicia sesión", 1))
        self.cart.action("continue", {"id": waiting["id"], "step": 1})
        done = self.wait_status("done")
        self.assertEqual([item["status"] for item in done["items"]], ["added", "added"])
        self.assertEqual(profiles, [Path(self.appdata.name, "VITTA", "LiderChromeProfile").resolve()])
        self.assertTrue(profiles[0].is_dir())

    def test_same_request_is_not_started_twice_and_a_second_purchase_waits(self):
        self.use_browser(lambda items, profile, report, wait_for_user, cancelled: wait_for_user("Inicia sesión"))
        self.finish_on_cleanup()
        first = self.cart.start({"requestId": "r1", "items": [row()]})
        self.assertEqual(self.cart.start({"requestId": "r1", "items": [row()]})["id"], first["id"])
        with self.assertRaises(vs.RequestError) as caught:
            self.cart.start({"requestId": "r2", "items": [row()]})
        self.assertEqual(caught.exception.status, 409)

    def test_stale_or_foreign_confirmations_are_rejected(self):
        self.use_browser(lambda items, profile, report, wait_for_user, cancelled: wait_for_user("Inicia sesión"))
        self.finish_on_cleanup()
        self.cart.start({"items": [row()]})
        waiting = self.wait_status("waiting")
        for action, data in (("continue", {"id": waiting["id"], "step": waiting["step"] + 1}),
                             ("continue", {"id": "otra", "step": waiting["step"]}),
                             ("cancel", {"id": "otra"})):
            with self.subTest(action=action, data=data), self.assertRaises(vs.RequestError) as caught:
                self.cart.action(action, data)
            self.assertEqual(caught.exception.status, 409)

    def test_cancel_leaves_pending_products_for_review(self):
        def run_cart(items, profile, report, wait_for_user, cancelled):
            report(0, "added", "Cantidad confirmada")
            wait_for_user("Revisa el siguiente producto")

        self.use_browser(run_cart)
        self.cart.start({"items": [row(), row(name="Leche")]})
        waiting = self.wait_status("waiting")
        self.cart.action("cancel", {"id": waiting["id"]})
        cancelled = self.wait_status("cancelled")
        self.assertEqual([(i["status"], i["detail"]) for i in cancelled["items"]],
                         [("added", "Cantidad confirmada"), ("skipped", "Pendiente de revisión en Lider.")])

    def test_browser_errors_are_reported(self):
        def run_cart(items, profile, report, wait_for_user, cancelled):
            raise RuntimeError("No se pudo iniciar Chrome.")

        self.use_browser(run_cart)
        self.cart.start({"items": [row()]})
        failed = self.wait_status("error")
        self.assertEqual(failed["message"], "No se pudo iniciar Chrome.")
        self.assertEqual(failed["items"][0]["status"], "skipped")

    def test_browser_profile_is_never_stored_inside_the_project(self):
        calls = []
        self.use_browser(lambda *args: calls.append(args))
        with mock.patch.dict(os.environ, {"LOCALAPPDATA": str(ROOT)}):
            self.cart.start({"items": [row()]})
            failed = self.wait_status("error")
        self.assertIn("fuera del proyecto", failed["message"])
        self.assertEqual(calls, [])


class QuietHandler(vs.VittaHandler):
    def log_message(self, *args):
        pass


def data_folder(test):
    """An empty data folder, removed after the test. Never the real one."""
    folder = Path(tempfile.mkdtemp())
    test.addCleanup(remove_folder, folder)
    return folder


def remove_folder(folder):
    # Windows can hold a file just written for a moment (an antivirus scan): retry before giving up.
    for _ in range(50):
        try:
            shutil.rmtree(folder)
            return
        except FileNotFoundError:
            return
        except PermissionError:
            time.sleep(0.1)
    shutil.rmtree(folder, ignore_errors=True)


class FakeCart:
    """Records requests instead of opening a browser."""

    def __init__(self):
        self.calls = []

    def snapshot(self):
        return {"id": None, "status": "idle", "message": "", "items": [], "step": 0}

    def start(self, data):
        self.calls.append(("start", data))
        return {**self.snapshot(), "status": "running"}

    def action(self, action, data):
        self.calls.append((action, data))
        return self.snapshot()


class HandlerTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # Port 0: the system picks a free port, and the accepted Host header follows it.
        cls.data = tempfile.mkdtemp()
        cls.server = vs.VittaServer(0, QuietHandler, cls.data)
        cls.host = f"127.0.0.1:{cls.server.server_address[1]}"
        cls.origin = f"http://{cls.host}"
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        remove_folder(cls.data)

    def setUp(self):
        self.server.cart = FakeCart()
        # Never the real data folder: each test gets an empty one.
        self.server.store = vs.StateStore(data_folder(self))

    def exchange(self, method, path, headers=None, body=None):
        connection = http.client.HTTPConnection("127.0.0.1", self.server.server_address[1], timeout=5)
        try:
            connection.request(method, path, body=body, headers={"Host": self.host, **(headers or {})})
            response = connection.getresponse()
            return response.status, response.read(), response.headers
        finally:
            connection.close()

    def request(self, method, path, headers=None, body=None):
        return self.exchange(method, path, headers, body)[:2]

    def post(self, path="/api/lider/cart", data=None, headers=None, body=None):
        if body is None:
            body = json.dumps({"items": [row()]} if data is None else data).encode()
        return self.request("POST", path, {"Origin": self.origin, "Content-Type": "application/json", **(headers or {})}, body)

    def test_serves_only_the_app(self):
        status, body = self.request("GET", "/")
        self.assertEqual(status, 200)
        self.assertIn(b"<!DOCTYPE html>", body)
        for path in ("/assets/js/main.js", "/assets/css/app.css", "/assets/img/comidas/platos-listos.webp",
                     "/assets/img/favicon.svg", "/assets/vendor/docx-9.16.0.iife.js"):
            with self.subTest(path=path):
                self.assertEqual(self.request("GET", path)[0], 200)
        for path in ("/vitta_server.py", "/lider_browser.py", "/README.md", "/package.json", "/.vscode/tasks.json",
                     "/tests/test_server.py", "/archivo/listas-antiguas/lista-super-vitta.txt", "/lista-super-vitta.txt",
                     "/assets/../vitta_server.py", "/assets/%2e%2e/lider_browser.py", "/assets/no-existe.js"):
            with self.subTest(path=path):
                self.assertEqual(self.request("GET", path)[0], 404)

    def test_content_types_work_with_es_modules_and_nosniff(self):
        expected = {
            "/": "text/html; charset=utf-8",
            "/assets/js/app.js": "text/javascript; charset=utf-8",
            "/assets/css/vitta.css": "text/css; charset=utf-8",
            "/assets/img/favicon.svg": "image/svg+xml",
            "/assets/img/comidas/platos-listos.webp": "image/webp",
            "/assets/fonts/inter-latin.woff2": "font/woff2",
        }
        for path, content_type in expected.items():
            with self.subTest(path=path):
                self.assertEqual(self.exchange("GET", path)[2]["Content-Type"], content_type)

    def test_every_response_carries_the_security_headers(self):
        for path in ("/", "/assets/js/main.js", "/api/lider/cart", "/no-existe"):
            with self.subTest(path=path):
                headers = self.exchange("GET", path)[2]
                for name, value in vs.SECURITY_HEADERS.items():
                    self.assertEqual(headers[name], value)
        csp = vs.SECURITY_HEADERS["Content-Security-Policy"]
        self.assertIn("script-src 'self'", csp)
        self.assertNotIn("unsafe-inline", csp.split("script-src")[1].split(";")[0], "sin scripts en línea")
        self.assertNotIn("unsafe-eval", csp)

    def test_static_files_are_revalidated_and_the_api_is_never_cached(self):
        self.assertEqual(self.exchange("GET", "/assets/js/app.js")[2]["Cache-Control"], "no-cache")
        self.assertEqual(self.exchange("GET", "/api/lider/cart")[2]["Cache-Control"], "no-store")
        self.assertEqual(len(self.exchange("GET", "/api/lider/cart")[2].get_all("Cache-Control")), 1)

    def test_requires_a_local_host_header(self):
        port = self.server.server_address[1]
        self.assertEqual(self.request("GET", "/", {"Host": f"localhost:{port}"})[0], 200)
        for host in ("evil.com", f"evil.com:{port}", f"127.0.0.1:{port + 1}"):
            with self.subTest(host=host):
                self.assertEqual(self.request("GET", "/", {"Host": host})[0], 403)
                self.assertEqual(self.request("GET", "/api/lider/cart", {"Host": host})[0], 403)

    def test_reports_the_cart_state(self):
        status, body = self.request("GET", "/api/lider/cart")
        self.assertEqual((status, json.loads(body)["status"]), (200, "idle"))

    def test_post_needs_the_local_origin(self):
        for headers in ({"Origin": ""}, {"Origin": "http://evil.com"}, {"Origin": "http://127.0.0.1:9999"},
                        {"Origin": f"https://{self.host}"}):
            with self.subTest(headers=headers):
                self.assertEqual(self.post(headers=headers)[0], 403)
        self.assertEqual(self.server.cart.calls, [])

    def test_post_rejects_malformed_requests(self):
        self.assertEqual(self.post("/api/lider/cart/delete")[0], 404)
        self.assertEqual(self.post(headers={"Content-Type": "text/plain"})[0], 415)
        self.assertEqual(self.post(body=b"{no es json")[0], 400)
        self.assertEqual(self.post(body=b"[]")[0], 400)
        self.assertEqual(self.post(body=b"")[0], 413)
        too_large = {"Origin": self.origin, "Content-Type": "application/json", "Content-Length": str(vs.MAX_BODY + 1)}
        self.assertEqual(self.request("POST", "/api/lider/cart", too_large)[0], 413)
        self.assertEqual(self.server.cart.calls, [])

    def test_rejections_reach_the_client_with_their_message(self):
        # Rejected before its body is read, a request used to reset the connection on Windows.
        body = json.dumps({"items": [row(name="x" * 500)] * 120}).encode()
        for attempt in range(20):
            with self.subTest(attempt=attempt):
                status, reply = self.post(headers={"Origin": "http://evil.com"}, body=body)
                self.assertEqual(status, 403)
                self.assertIn("ventana local de VITTA", json.loads(reply)["error"])

    def test_routes_valid_requests_to_the_cart(self):
        self.assertEqual(self.post()[0], 202)
        self.assertEqual(self.post("/api/lider/cart/continue", {"id": "x", "step": 1})[0], 200)
        self.assertEqual(self.post("/api/lider/cart/cancel", {"id": "x"})[0], 200)
        self.assertEqual([call[0] for call in self.server.cart.calls], ["start", "continue", "cancel"])

    def test_shares_the_data_between_browsers(self):
        status, body = self.request("GET", "/api/state")
        self.assertEqual((status, json.loads(body)), (200, {"revision": 0, "state": None}))
        status, body = self.post("/api/state", {"baseRevision": 0, "state": {"profile": {"weight": 74}}})
        self.assertEqual((status, json.loads(body)), (200, {"conflict": False, "revision": 1}))
        self.assertEqual(json.loads(self.request("GET", "/api/state")[1]), {"revision": 1, "state": {"profile": {"weight": 74}}})
        self.assertEqual(self.exchange("GET", "/api/state")[2]["Cache-Control"], "no-store")

    def test_a_save_based_on_old_data_gets_the_current_data_back(self):
        self.post("/api/state", {"baseRevision": 0, "state": {"a": 1}})
        status, body = self.post("/api/state", {"baseRevision": 0, "state": {"a": 2}})
        self.assertEqual((status, json.loads(body)), (200, {"conflict": True, "revision": 1, "state": {"a": 1}}))
        self.assertEqual(json.loads(self.request("GET", "/api/state")[1])["state"], {"a": 1})

    def test_data_needs_the_local_page_and_a_valid_body(self):
        port = self.server.server_address[1]
        self.assertEqual(self.request("GET", "/api/state", {"Host": f"evil.com:{port}"})[0], 403)
        self.assertEqual(self.post("/api/state", {"baseRevision": 0, "state": {}}, {"Origin": "http://evil.com"})[0], 403)
        for data in ({"baseRevision": -1, "state": {}}, {"baseRevision": "0", "state": {}}, {"baseRevision": True, "state": {}},
                     {"baseRevision": 0, "state": []}, {"baseRevision": 0}):
            with self.subTest(data=data):
                self.assertEqual(self.post("/api/state", data)[0], 400)
        # The data allows more than a cart request, within a limit.
        large = {"baseRevision": 0, "state": {"notes": "x" * (vs.MAX_BODY * 2)}}
        self.assertEqual(self.post("/api/state", large)[0], 200)
        too_large = {"Origin": self.origin, "Content-Type": "application/json", "Content-Length": str(vs.MAX_STATE + 1)}
        self.assertEqual(self.request("POST", "/api/state", too_large)[0], 413)


class StateStoreTest(unittest.TestCase):
    def setUp(self):
        self.folder = data_folder(self)
        self.store = vs.StateStore(self.folder)

    def test_saves_in_one_file_and_keeps_a_copy_per_day(self):
        self.assertEqual(self.store.save(0, {"a": "ñandú"}), {"conflict": False, "revision": 1})
        self.assertEqual(self.store.save(1, {"a": 2}), {"conflict": False, "revision": 2})
        self.assertEqual(json.loads((self.folder / "estado.json").read_text(encoding="utf-8")), {"revision": 2, "state": {"a": 2}})
        self.assertEqual(vs.StateStore(self.folder).load(), {"revision": 2, "state": {"a": 2}})
        copies = sorted((self.folder / "respaldos").iterdir())
        self.assertEqual([copy.name for copy in copies], [f"{vs.date.today().isoformat()}.json"])
        self.assertFalse((self.folder / "estado.json.tmp").exists())

    def test_only_the_last_week_of_copies_is_kept(self):
        copies = self.folder / "respaldos"
        copies.mkdir()
        for day in range(1, 10):
            (copies / f"2026-01-0{day}.json").write_text("{}", encoding="utf-8")
        self.store.save(0, {"a": 1})
        names = sorted(copy.name for copy in copies.iterdir())
        self.assertEqual(len(names), vs.DAILY_COPIES)
        self.assertEqual(names[-1], f"{vs.date.today().isoformat()}.json")

    def test_a_damaged_file_is_set_aside_and_the_data_starts_again(self):
        (self.folder / "estado.json").write_text("{no es json", encoding="utf-8")
        self.assertEqual(self.store.load(), {"revision": 0, "state": None})
        self.assertEqual(len(list(self.folder.glob("estado.dañado-*.json"))), 1)
        self.assertEqual(self.store.save(0, {"a": 1})["revision"], 1)

    def test_data_is_never_stored_inside_the_project(self):
        with self.assertRaises(RuntimeError):
            vs.StateStore(ROOT / "datos")

    def test_the_folder_comes_from_vitta_data_dir_or_local_app_data(self):
        with mock.patch.dict(os.environ, {"VITTA_DATA_DIR": str(self.folder), "LOCALAPPDATA": "C:\\otra"}):
            self.assertEqual(vs.data_folder(), self.folder)
        with mock.patch.dict(os.environ, {"LOCALAPPDATA": str(self.folder)}):
            os.environ.pop("VITTA_DATA_DIR", None)
            self.assertEqual(vs.data_folder(), self.folder / "VITTA")


class ServerOptionsTest(unittest.TestCase):
    def test_port_comes_from_the_command_line_or_the_default(self):
        with mock.patch.object(vs, "VittaServer") as server_class:
            server_class.return_value.__enter__.return_value.server_address = ("127.0.0.1", 8123)
            server_class.return_value.__enter__.return_value.serve_forever.side_effect = KeyboardInterrupt
            with mock.patch("builtins.print") as printed:
                vs.main(["--port", "8123"])
        server_class.assert_called_once_with(8123)
        # VS Code's task waits for this line.
        printed.assert_called_once_with("Serving HTTP on 127.0.0.1 port 8123 (VITTA)", flush=True)

    def test_the_server_accepts_only_its_own_local_addresses(self):
        server = vs.VittaServer(0, QuietHandler, data_folder(self))
        try:
            port = server.server_address[1]
            self.assertEqual(server.allowed_hosts, {f"127.0.0.1:{port}", f"localhost:{port}"})
            self.assertEqual(server.server_address[0], "127.0.0.1")
        finally:
            server.server_close()


class CatalogLinksTest(unittest.TestCase):
    def test_every_catalog_link_is_accepted_by_the_server(self):
        sources = "".join(path.read_text(encoding="utf-8") for path in sorted((ROOT / "assets" / "js").glob("*.js")))
        urls = sorted(set(re.findall(r"(?:url|catalogUrl):\s*'(https://[^']+)'", sources)))
        self.assertGreaterEqual(len(urls), 10)
        for url in urls:
            with self.subTest(url=url):
                self.assertTrue(vs.valid_product_url(url))


if __name__ == "__main__":
    unittest.main()
