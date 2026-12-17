"""End-to-end tests of the real page in headless Chrome, through the UI only.

They run the local server on a free port and never contact Lider. Skipped without Playwright or Chrome.
Ejecutar: python -m unittest tests.test_e2e
"""

import json
import shutil
import sys
import threading
import time
import unittest
import zipfile
from datetime import date
from pathlib import Path
from tempfile import TemporaryDirectory, mkdtemp

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import vitta_server as vs  # noqa: E402

STORAGE_KEY = "vitta_app_state_v1"
TODAY = date.today()


class QuietHandler(vs.VittaHandler):
    def log_message(self, *args):
        pass


def remove_data_folder(store):
    # Wait for a save in progress, then retry: Windows can hold a file just written (an antivirus scan).
    with store.lock:
        for _ in range(50):
            try:
                shutil.rmtree(store.folder)
                return
            except FileNotFoundError:
                return
            except PermissionError:
                time.sleep(0.1)
        shutil.rmtree(store.folder, ignore_errors=True)


class PageTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            raise unittest.SkipTest("Playwright no está instalado.")
        # Never the real data folder: setUp gives each test an empty one.
        cls.server = vs.VittaServer(0, QuietHandler, mkdtemp())
        cls.url = f"http://127.0.0.1:{cls.server.server_address[1]}/"
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.playwright = sync_playwright().start()
        try:
            cls.browser = cls.playwright.chromium.launch(channel="chrome", headless=True)
        except Exception as error:  # noqa: BLE001 - any launch failure means Chrome is unavailable
            cls.playwright.stop()
            cls.server.shutdown()
            cls.server.server_close()
            raise unittest.SkipTest(f"No se pudo abrir Chrome: {error}")

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()
        cls.server.shutdown()
        cls.server.server_close()
        remove_data_folder(cls.server.store)

    def setUp(self):
        # A new context per test and empty server data: like a first visit.
        self.downloads = TemporaryDirectory()
        self.addCleanup(self.downloads.cleanup)
        # Cleanups run in reverse: the browser closes first, then this folder goes.
        self.server.store = vs.StateStore(mkdtemp())
        self.addCleanup(remove_data_folder, self.server.store)
        self.context = self.browser.new_context(accept_downloads=True, viewport={"width": 1280, "height": 900})
        self.addCleanup(self.context.close)
        self.page = self.context.new_page()
        self.errors, self.questions = [], []
        self.answer = False
        self.page.on("pageerror", lambda error: self.errors.append(str(error)))
        self.page.on("console", lambda message: message.type == "error" and self.errors.append(message.text))
        self.page.on("dialog", self.on_dialog)
        self.response = self.page.goto(self.url)
        self.page.wait_for_selector("#meals-container > div")

    def tearDown(self):
        # Any CSP violation (an inline handler, an eval) is reported by Chrome as a console error.
        self.assertEqual(self.errors, [])

    def on_dialog(self, dialog):
        self.questions.append(dialog.message)
        if self.answer:
            dialog.accept()
        else:
            dialog.dismiss()

    def wait_until(self, expression, timeout=5):
        # page.wait_for_function evaluates its predicate inside the page while it polls, which the strict
        # CSP (no 'unsafe-eval') blocks. page.evaluate runs through the DevTools protocol, outside the CSP.
        deadline = time.monotonic() + timeout
        while not self.page.evaluate(expression):
            if time.monotonic() > deadline:
                self.fail(f"No se cumplió: {expression}")
            time.sleep(0.05)

    def saved(self):
        # The UI saves under a Web Lock shared by tabs. Read after any pending save finishes.
        return json.loads(self.page.evaluate("""async key => {
            if (navigator.locks) await navigator.locks.request(key, () => {});
            return localStorage.getItem(key);
        }""", STORAGE_KEY))

    def today_log(self):
        return self.saved()["logsByDate"].get(TODAY.isoformat(), {"meals": {}})

    def open_tab(self, label):
        self.page.click(f"header nav >> text={label}")

    def register_food(self, search):
        self.page.click("text=+ Registrar Alimento")
        self.page.fill("#food-search", search)
        self.page.click("#food-search-results button >> nth=0")
        self.page.click("text=Añadir al Diario")

    # ------------------------------------------------------------------ tests

    def test_first_visit_is_empty_secure_and_on_today(self):
        csp = self.response.headers["content-security-policy"]
        self.assertIn("script-src 'self'", csp)
        self.assertEqual(self.saved()["logsByDate"], {})
        self.assertEqual(self.saved()["weightHistory"], [])
        self.assertEqual(self.page.input_value("#diary-date-input"), TODAY.strftime("%d/%m/%Y"))
        self.assertFalse(self.page.evaluate("'state' in window || 'renderAll' in window"), "sin variables globales")
        self.assertFalse(self.page.evaluate("!!window.docx"), "docx se carga solo al exportar a Word")
        self.open_tab("Progreso")
        self.assertTrue(self.page.is_visible("#tab-progress"))

    def test_saving_a_meal_in_a_stale_tab_preserves_water(self):
        other = self.context.new_page()
        other.on("pageerror", lambda error: self.errors.append(str(error)))
        other.goto(self.url)
        other.wait_for_selector("#meals-container > div")
        other.click("text=+ Registrar Alimento")
        other.fill("#food-search", "avena")
        self.page.click('[data-action="adjustWater"][data-delta="250"]')
        self.wait_until(f"JSON.parse(localStorage.getItem('{STORAGE_KEY}')).logsByDate['{TODAY.isoformat()}']?.waterMl === 250")
        other.click("#food-search-results button >> nth=0")
        other.click("text=Añadir al Diario")
        self.wait_until(f"JSON.parse(localStorage.getItem('{STORAGE_KEY}')).logsByDate['{TODAY.isoformat()}']?.meals.desayuno.length === 1")
        self.assertEqual(self.today_log()["waterMl"], 250)
        self.assertEqual(self.today_log()["meals"]["desayuno"][0]["name"], "Avena tradicional")

    def server_water(self):
        state = self.server.store.load()["state"] or {}
        return state.get("logsByDate", {}).get(TODAY.isoformat(), {}).get("waterMl")

    def wait_for_server_water(self, amount, timeout=5):
        deadline = time.monotonic() + timeout
        while self.server_water() != amount:
            if time.monotonic() > deadline:
                self.fail(f"El servidor no guardó {amount} ml (tiene {self.server_water()}).")
            time.sleep(0.05)

    def test_two_browsers_on_this_computer_share_the_data(self):
        self.page.click('[data-action="adjustWater"][data-delta="250"]')
        self.wait_for_server_water(250)
        # Another browser: its own storage, the same server.
        other = self.browser.new_context(viewport={"width": 1280, "height": 900})
        self.addCleanup(other.close)
        page = other.new_page()
        page.on("pageerror", lambda error: self.errors.append(str(error)))
        page.goto(self.url)
        page.wait_for_selector("#meals-container > div")
        key = f"'{STORAGE_KEY}'"
        check = f"JSON.parse(localStorage.getItem({key}) || '{{}}').logsByDate?.['{TODAY.isoformat()}']?.waterMl"
        deadline = time.monotonic() + 5
        while page.evaluate(check) != 250:
            self.assertLess(time.monotonic(), deadline, "El segundo navegador no recibió el agua.")
            time.sleep(0.05)
        # A change there reaches this page as soon as it is shown again.
        page.click('[data-action="adjustWater"][data-delta="250"]')
        self.wait_for_server_water(500)
        self.page.evaluate("window.dispatchEvent(new Event('focus'))")
        self.wait_until(f"{check} === 500")
        self.open_tab("Progreso")
        self.assertIn("cualquier navegador", self.page.inner_text("#server-sync-status"))

    def test_without_the_server_the_page_keeps_working_in_this_browser(self):
        self.page.route("**/api/state", lambda route: route.abort())
        self.page.reload()
        self.page.wait_for_selector("#meals-container > div")
        self.page.click('[data-action="adjustWater"][data-delta="250"]')
        self.wait_until(f"JSON.parse(localStorage.getItem('{STORAGE_KEY}')).logsByDate['{TODAY.isoformat()}']?.waterMl === 250")
        self.open_tab("Progreso")
        self.assertIn("solo en este navegador", self.page.inner_text("#server-sync-status"))
        self.assertIsNone(self.server_water())
        # Aborted requests are logged by Chrome; they are expected here.
        self.errors = [error for error in self.errors if "Failed to load resource" not in error and "ERR_FAILED" not in error]

    def test_save_failure_is_visible_and_daily_backup_contains_the_retried_entry(self):
        self.page.evaluate("""() => {
            const original = Storage.prototype.setItem;
            window.restoreVittaTestStorage = () => { Storage.prototype.setItem = original; };
            Storage.prototype.setItem = function (name, value) {
                if (name === 'vitta_app_state_v1') throw new DOMException('Cuota de prueba', 'QuotaExceededError');
                return original.call(this, name, value);
            };
        }""")
        self.register_food("palta")
        self.page.wait_for_selector("#save-notice")
        self.assertIn("guardar", self.page.inner_text("#save-notice"))
        self.page.evaluate("window.restoreVittaTestStorage()")
        self.page.click('#save-notice [data-action="retrySave"]')
        self.page.wait_for_selector("#save-notice", state="hidden")
        archived = self.page.evaluate("""async ({date, key}) => {
            await navigator.locks.request(key, () => {});
            const {readDailyBackup} = await import('/assets/js/daily-backups.js');
            return JSON.parse(await readDailyBackup(date)).logsByDate[date].meals.desayuno;
        }""", {"date": TODAY.isoformat(), "key": STORAGE_KEY})
        self.assertEqual(archived[0]["name"], "Palta / Aguacate")

    def test_food_dialog_closes_with_escape_and_backdrop_and_registers_food(self):
        self.page.click("text=+ Registrar Alimento")
        self.assertTrue(self.page.evaluate("document.getElementById('food-modal').open"))
        self.assertEqual(self.page.evaluate("document.activeElement.id"), "food-search")
        self.page.keyboard.press("Escape")
        self.assertFalse(self.page.evaluate("document.getElementById('food-modal').open"))
        self.page.click("text=+ Registrar Alimento")
        self.page.mouse.click(5, 450)
        self.assertFalse(self.page.evaluate("document.getElementById('food-modal').open"))
        self.register_food("palta")
        self.assertEqual([item["name"] for item in self.today_log()["meals"]["desayuno"]], ["Palta / Aguacate"])
        self.assertEqual(self.page.locator('#meals-container button[aria-label="Quitar Palta / Aguacate"]').count(), 1)

    def test_destructive_actions_ask_first(self):
        self.register_food("palta")
        self.page.click("text=Limpiar comidas del día")
        self.assertIn("El agua y los hábitos se mantienen", self.questions[-1])
        self.assertEqual(len(self.today_log()["meals"]["desayuno"]), 1)

        self.open_tab("Menú Semanal")
        self.page.click('#weekly-view-day button:has-text("Aplicar este día")')
        self.assertIn("ya registraste desayuno", self.questions[-1])
        self.assertEqual(self.today_log()["meals"]["desayuno"][0]["name"], "Palta / Aguacate")
        self.answer = True
        self.page.click('#weekly-view-day button:has-text("Aplicar este día")')
        self.assertEqual(self.today_log()["meals"]["desayuno"][0]["name"], "Café con leche y azúcar")
        self.assertTrue(self.page.is_visible("#tab-dashboard"), "vuelve al diario")

        self.answer = False
        self.open_tab("Progreso")
        self.page.click("text=↺ Cargar datos de ejemplo")
        self.assertEqual(self.saved()["weightHistory"], [])
        self.answer = True
        self.page.click("text=↺ Cargar datos de ejemplo")
        self.assertEqual(len(self.saved()["weightHistory"]), 4)
        self.page.click("text=Empezar de cero")
        self.assertIn("perfil", self.questions[-1])
        self.assertEqual((self.saved()["logsByDate"], self.saved()["weightHistory"]), ({}, []))

    def test_deleting_the_latest_weight_updates_the_profile(self):
        self.answer = True
        self.open_tab("Progreso")
        self.page.click("text=↺ Cargar datos de ejemplo")
        label = f'Eliminar el peso del {TODAY.strftime("%d/%m/%Y")}'
        self.page.click(f'#weight-history-list button[aria-label="{label}"]')
        state = self.saved()
        self.assertNotIn(TODAY.isoformat(), [entry["date"] for entry in state["weightHistory"]])
        self.assertEqual(state["profile"]["weight"], 74.4)
        self.page.fill("#weight-val-input", "73.2")
        self.page.click("text=+ Guardar Registro de Peso")
        self.assertEqual(self.saved()["profile"]["weight"], 73.2)

    def test_menu_shows_macro_targets_and_pins_dishes_across_regeneration(self):
        self.open_tab("Menú Semanal")
        macros = self.page.locator("#day-summary-macros [data-menu-macro]")
        self.assertEqual(macros.count(), 3)
        self.assertTrue(all("Cumple" in text or "No cumple" in text for text in macros.all_text_contents()))
        lunch = self.saved()["weeklyPlan"]["days"][0]["almuerzo"]
        pin = self.page.locator('#day-meals-grid button[data-action="setMealPin"][data-meal="almuerzo"]')
        pin.click()
        self.assertEqual(pin.get_attribute("aria-pressed"), "true")
        self.page.locator('[data-action="regenerateWeeklyMenu"]').click()
        self.assertEqual(self.saved()["weeklyPlan"]["days"][0]["almuerzo"], lunch)
        self.assertEqual(pin.get_attribute("aria-pressed"), "true")
        self.page.locator("#view-btn-week").click()
        self.assertEqual(self.page.locator("#full-week-grid [data-menu-macro]").count(), 21)

    def test_ready_menu_sides_belong_to_the_dish(self):
        self.open_tab("Menú Semanal")
        self.page.click('button[data-menu-mode="ready"]')
        self.page.click('#day-meals-grid button:has-text("Editar acompañamientos") >> nth=0')
        self.page.wait_for_selector("#ready-sides-dialog[open]")
        # Every box, not only ":checked" ones: that set shrinks while unchecking and breaks nth() locators.
        for checkbox in self.page.locator("#ready-sides-fields input[name=side]").all():
            checkbox.uncheck()
        self.page.check("#ready-sides-fields input[value=beets]")
        self.page.click("#ready-sides-form button[type=submit]")
        plan = self.saved()["weeklyPlan"]
        lunch = plan["readyDays"][0]["almuerzo"]
        self.assertEqual(plan["readySideOverrides"]["0"]["almuerzo"], {"mealId": lunch, "sides": {"beets": 100}})
        self.assertIn("betarraga cocida", self.page.inner_text("#day-meals-grid"))

        other = "ready_nuggets" if lunch != "ready_nuggets" else "ready_fish"
        self.page.click(f'#ready-results button[data-recipe="{other}"][data-meal="almuerzo"]')
        plan = self.saved()["weeklyPlan"]
        self.assertEqual(plan["readyDays"][0]["almuerzo"], other)
        self.assertNotIn("almuerzo", plan["readySideOverrides"].get("0", {}))

    def test_shopping_list_keeps_marks_and_exports(self):
        self.open_tab("Menú Semanal")
        self.page.click("text=🛒 Lista de Compras")
        self.page.wait_for_selector("#shopping-list-panel[open]")
        padding = self.page.evaluate("getComputedStyle(document.querySelector('.shopping-content')).paddingTop")
        self.assertEqual(padding, "24px", "sm:p-6 en pantalla grande")
        self.assertEqual(self.page.get_attribute("#custom-shop-input", "maxlength"), "120")
        for name in ("Limones", "Pan"):
            self.page.fill("#custom-shop-input", name)
            self.page.click("#shopping-list-panel form button[type=submit]")
        pan = self.page.locator('#shopping-list-grid button[data-action="toggleShopItem"]').filter(
            has=self.page.get_by_text("Pan", exact=True))
        pan.click()
        self.page.click('#shopping-list-grid button[aria-label="Eliminar Limones"]')
        self.assertEqual(pan.get_attribute("aria-pressed"), "true", "Pan sigue marcado")
        self.assertEqual([item["name"] for item in self.saved()["shopping"]["customItems"]], ["Pan"])

        for label, extension, part in (("Descargar Word", "docx", "word/document.xml"),
                                       ("Descargar Excel", "xlsx", "xl/worksheets/sheet1.xml")):
            with self.subTest(extension=extension):
                with self.page.expect_download() as download:
                    self.page.click(f"text={label}")
                target = Path(self.downloads.name) / f"lista.{extension}"
                download.value.save_as(target)
                with zipfile.ZipFile(target) as archive:
                    self.assertIsNone(archive.testzip())
                    self.assertIn(part, archive.namelist())
        self.assertTrue(self.page.evaluate("!!window.docx"))
        self.page.keyboard.press("Escape")
        self.assertFalse(self.page.evaluate("document.getElementById('shopping-list-panel').open"))

    def test_buying_from_your_own_browser_marks_each_product(self):
        self.open_tab("Menú Semanal")
        self.page.click("text=🛒 Lista de Compras")
        self.page.wait_for_selector("#shopping-list-panel[open]")
        self.page.click("#lider-cart-panel > summary")
        rows = self.page.locator("#lider-cart-manual-rows li")
        self.assertTrue(self.page.is_visible("#lider-cart-manual-rows"), "la lista manual viene abierta")
        self.assertFalse(self.page.is_visible("#lider-cart-start"), "la compra automática queda plegada")
        total = rows.count()
        self.assertGreater(total, 10)
        for href in rows.locator("a").evaluate_all("links => links.map(link => link.href)"):
            self.assertRegex(href, r"^https://(super|www)\.lider\.cl/")
        name = rows.first.locator("strong").inner_text()
        key = rows.first.locator("button").get_attribute("data-key")
        rows.first.locator("button").click()
        self.wait_until(f"document.querySelectorAll('#lider-cart-manual-rows li').length === {total - 1}")
        self.assertTrue(self.saved()["shopping"]["checked"][key])
        self.assertNotIn(name, [row.inner_text() for row in rows.locator("strong").all()])
        self.assertEqual(self.page.evaluate("document.activeElement.textContent"), "Listo", "el foco sigue en la lista")

        self.page.fill("#shopping-people", "2")
        self.page.dispatch_event("#shopping-people", "change")
        self.wait_until("document.getElementById('shopping-summary').textContent.includes('2 personas')")
        self.assertEqual(self.saved()["shopping"]["people"], 2)

    def test_recipe_dialog_shows_the_photo_and_adds_to_the_diary(self):
        self.open_tab("Menú Semanal")
        self.page.click('#day-meals-grid button:has-text("Ver Receta") >> nth=0')
        self.wait_until(
            "document.getElementById('recipe-modal').open && document.getElementById('recipe-modal-photo').naturalWidth > 0")
        self.page.keyboard.press("Escape")
        self.assertFalse(self.page.evaluate("document.getElementById('recipe-modal').open"))
        self.page.click('#day-meals-grid button:has-text("Ver Receta") >> nth=0')
        self.page.click("text=+ Añadir esta receta al Diario")
        self.assertEqual(len(self.today_log()["meals"]["desayuno"]), 1)

    def test_damaged_saved_data_is_kept_and_reported(self):
        self.page.evaluate(f"localStorage.setItem('{STORAGE_KEY}', '{{roto')")
        self.page.reload()
        self.page.wait_for_selector("#meals-container > div")
        self.assertIn("copia", self.page.inner_text("#toast"))
        self.assertEqual(self.page.evaluate(f"localStorage.getItem('{STORAGE_KEY}_corrupto')"), "{roto")
        # The app logs the damaged data on purpose.
        self.errors = [error for error in self.errors if not error.startswith("Error loading VITTA state")]


if __name__ == "__main__":
    unittest.main()
