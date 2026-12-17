"""Pruebas de las reglas del asistente de Lider que no necesitan navegador.

Ejecutar: python -m unittest discover -s tests
"""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from lider_browser import ADD, HUMAN_CHECK, MORE, _add_units, _product_id, _store_page  # noqa: E402

PRODUCT_URL = "https://super.lider.cl/ip/platos-listos-individuales/00780465953428"
SKU = "00780465953428"
# A product page shaped like Lider's: the add button becomes a quantity counter. With #sin-confirmar
# in the address, the page receives the click but never shows the new quantity.
FAKE_PRODUCT_PAGE = """<!doctype html>
<html><body>
<h1>Pastel de choclo</h1>
<div data-testid="buy-box" id="box"><button id="add">Agregar al carrito</button></div>
<script>
  window.clicks = 0;
  const box = document.getElementById('box');
  const silent = location.hash === '#sin-confirmar';
  function show(count) {
    box.innerHTML = '<div><button aria-label="Disminuir cantidad">-</button><output>' + count
      + '</output><button aria-label="Aumentar cantidad">+</button></div>';
    box.querySelector('[aria-label="Aumentar cantidad"]').onclick = () => {
      window.clicks++;
      setTimeout(() => show(count + 1), 150);
    };
  }
  document.getElementById('add').onclick = () => {
    window.clicks++;
    if (!silent) setTimeout(() => show(1), 150);
  };
</script>
</body></html>"""


class StorePageTest(unittest.TestCase):
    def test_only_https_lider_pages(self):
        for url in ("https://www.lider.cl/", "https://super.lider.cl/cart", "https://lider.cl/ip/1",
                    "https://super.lider.cl:443/ip/1"):
            with self.subTest(url=url):
                self.assertTrue(_store_page(url))
        for url in ("http://www.lider.cl/", "https://evil.com/", "https://www.lider.cl.evil.com/",
                    "https://www.lider.cl:8443/", "https://u:p@www.lider.cl/"):
            with self.subTest(url=url):
                self.assertFalse(_store_page(url))


class ProductIdTest(unittest.TestCase):
    def test_reads_the_code_of_a_product_page(self):
        self.assertEqual(_product_id("https://super.lider.cl/ip/frutas/00200253000000"), "00200253000000")
        self.assertEqual(_product_id("https://www.lider.cl/ip/00780295500779/"), "00780295500779")
        self.assertEqual(_product_id("https://www.lider.cl/ip/a/b-c/123?x=1"), "123")

    def test_other_pages_have_no_code(self):
        for url in ("https://super.lider.cl/search?q=palta", "https://super.lider.cl/cart",
                    "https://super.lider.cl/ip/sin-codigo", "http://super.lider.cl/ip/123", "https://evil.com/ip/123"):
            with self.subTest(url=url):
                self.assertIsNone(_product_id(url))


class ButtonNamesTest(unittest.TestCase):
    def test_add_to_cart_buttons(self):
        for name in ("Agregar", "Agregar al carrito", "añadir al carro", "Agregar al carrito: Pastel de choclo"):
            with self.subTest(name=name):
                self.assertRegex(name, ADD)
        for name in ("Agregar a lista", "Agregar dirección", "Agregar al carrito de otro"):
            with self.subTest(name=name):
                self.assertNotRegex(name, ADD)

    def test_increase_quantity_buttons(self):
        for name in ("+", "Aumentar cantidad", "Agregar uno más", "Agregar una más", "Agregar 1 más", "sumar",
                     "Increase quantity"):
            with self.subTest(name=name):
                self.assertRegex(name, MORE)
        for name in ("Más información", "-", "Disminuir cantidad", "Agregar al carrito"):
            with self.subTest(name=name):
                self.assertNotRegex(name, MORE)

    def test_human_checks(self):
        for title in ("Robot or human?", "Access Denied", "Verifica que eres humano"):
            with self.subTest(title=title):
                self.assertRegex(title, HUMAN_CHECK)
        self.assertNotRegex("Lider.cl | Supermercado", HUMAN_CHECK)


class AddUnitsInBrowserTest(unittest.TestCase):
    """Runs _add_units in headless Chrome. Every request is answered here: Lider is never contacted."""

    @classmethod
    def setUpClass(cls):
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            raise unittest.SkipTest("Playwright no está instalado.")
        cls.playwright = sync_playwright().start()
        try:
            cls.browser = cls.playwright.chromium.launch(channel="chrome", headless=True)
        except Exception as error:  # noqa: BLE001 - any launch failure means Chrome is unavailable
            cls.playwright.stop()
            raise unittest.SkipTest(f"No se pudo abrir Chrome: {error}")

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()

    def open_product(self, fragment=""):
        context = self.browser.new_context()
        self.addCleanup(context.close)

        def answer(route):
            if route.request.url == PRODUCT_URL:
                route.fulfill(content_type="text/html; charset=utf-8", body=FAKE_PRODUCT_PAGE)
            else:
                route.abort()

        context.route("**/*", answer)
        page = context.new_page()
        page.goto(PRODUCT_URL + fragment)
        return page

    def clicks(self, page):
        return page.evaluate("window.clicks")

    def test_adds_each_unit_and_confirms_it(self):
        page = self.open_product()
        result = _add_units(page, SKU, 2, lambda: False)
        self.assertEqual(result, ("added", "Cantidad confirmada en el carrito: 2."))
        self.assertEqual(self.clicks(page), 2)

    def test_stop_right_after_a_click_is_not_reported_as_a_failure(self):
        page = self.open_product()
        result = _add_units(page, SKU, 3, lambda: self.clicks(page) >= 1)
        self.assertEqual(result[0], "skipped")
        self.assertIn("detenida justo después de un clic", result[1])
        self.assertEqual(self.clicks(page), 1, "nunca vuelve a hacer clic")

    def test_unconfirmed_click_is_never_repeated(self):
        page = self.open_product("#sin-confirmar")
        result = _add_units(page, SKU, 1, lambda: False)
        self.assertEqual(result, ("failed", "Lider recibió un clic y no se pudo confirmar la cantidad. Revisa el carrito."))
        self.assertEqual(self.clicks(page), 1)


if __name__ == "__main__":
    unittest.main()
