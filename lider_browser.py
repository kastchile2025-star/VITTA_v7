"""Asistente local del carrito. Interactúa con los controles visibles de Lider."""

import re
from pathlib import Path
from time import monotonic
from urllib.parse import urlsplit


STORE = "https://www.lider.cl"
CART = STORE + "/cart"
HOSTS = {"www.lider.cl", "super.lider.cl", "lider.cl"}
ADD = re.compile(r"^(?:agregar|añadir)(?: al (?:carro|carrito))?(?:\s*[:\-,]\s*.+)?$", re.I)
MORE = re.compile(r"^\+$|^(?:aumentar|incrementar|sumar|agregar (?:un[oa]?|1) m[aá]s|increase quantity)", re.I)
BUY_BOX = (
    '[data-testid="buy-box"], [data-testid="buybox"], [data-testid="buy-box-atf"], '
    '[data-testid="add-to-cart-section"], [data-testid="purchase-section"], '
    '[data-testid="product-buy-box"], [data-testid="pdp-atc"], [data-testid="product-cta"], '
    '[data-automation-id="buybox"], [data-automation-id="buy-box"]'
)


def _store_page(url):
    parts = urlsplit(url)
    return (parts.scheme == "https" and parts.hostname in HOSTS and parts.port in (None, 443)
            and parts.username is None and parts.password is None)


def _product_id(url):
    if not _store_page(url):
        return None
    match = re.fullmatch(r"/ip/(?:[^/]+/)*(\d+)/?", urlsplit(url).path)
    return match.group(1) if match else None


HUMAN_CHECK = re.compile(r"robot or human|robot o humano|verifica (?:que eres humano|tu identidad para continuar)|access denied|acceso denegado", re.I)
CHECK_ATTEMPTS = 3


class _Stopped(Exception):
    """The user stopped the purchase while Lider was asking for a human check."""


def _blocked(page):
    return bool(HUMAN_CHECK.search(page.title()) or page.get_by_role("heading", name=HUMAN_CHECK).count())


def _ask_user_to_verify(page, wait_for_user):
    # The person solves Lider's check in the window. VITTA never interacts with it.
    page.bring_to_front()
    if not wait_for_user("Lider pide confirmar que eres una persona. En la ventana de Lider, mantén pulsado el botón "
                         "hasta que se complete y luego pulsa Continuar en VITTA. Si no avanza, pulsa Detener y usa "
                         "«Comprar desde tu navegador»."):
        raise _Stopped


def _still_blocked():
    return RuntimeError("Lider sigue pidiendo verificación en esta ventana. Sigue con «Comprar desde tu navegador» "
                        "en el panel de Lider de VITTA.")


def _check_access(page, wait_for_user):
    """For a page already open (for example, one the user chose)."""
    for _ in range(CHECK_ATTEMPTS):
        if not _blocked(page):
            return
        _ask_user_to_verify(page, wait_for_user)
    if _blocked(page):
        raise _still_blocked()


def _open(page, url, wait_for_user):
    """Navigate to url. After a solved check, load it again so the response belongs to the real page."""
    for _ in range(CHECK_ATTEMPTS):
        response = page.goto(url, wait_until="domcontentloaded")
        if not _blocked(page):
            return response
        _ask_user_to_verify(page, wait_for_user)
    raise _still_blocked()


def _visible(locator):
    return [control for control in locator.all() if control.is_visible()]


def _single(locator):
    controls = _visible(locator)
    return controls[0] if len(controls) == 1 else None


def _purchase_box(page, heading):
    # Dedicated PDP regions, never a generic "Agregar" from a suggested product.
    boxes = _visible(page.locator(BUY_BOX))
    if len(boxes) == 1:
        return boxes[0]
    # Some templates label the ATC by product, without a separate buy-box region.
    title = heading.inner_text().strip()
    if not title:
        return None
    named = page.get_by_role("button", name=re.compile(
        r"^(?:agregar|añadir|aumentar|incrementar).*" + re.escape(title), re.I))
    control = _single(named)
    if control:
        return control.locator("..")
    return None


def _quantity(box, after_add=False):
    """Read the displayed cart quantity; a plain quantity picker before adding is not proof."""
    plus = _single(box.get_by_role("button", name=MORE))
    if plus is None:
        return None
    counter = plus.locator("..")
    if not after_add:
        # A quantity selector can also be present *before* adding to the cart.
        # Only trust an existing quantity when the store identifies it as in-cart.
        labels = counter.evaluate("""el => [el, ...el.querySelectorAll('[aria-label],[title],[data-testid]')]
            .flatMap(n => [n.getAttribute('aria-label'), n.title, n.dataset.testid])
            .concat(el.innerText).filter(Boolean).join(' ')""")
        if not re.search(r"en (?:tu |el )?(carrito|carro)|in (?:your |the )?cart|cart[-_]quantity", labels, re.I):
            return None
    for scope in (counter, box):
        values = set()
        for node in _visible(scope.locator('output, [role="status"], [aria-live], input, '
                                           '[data-testid*="quantity"], span')):
            text = node.evaluate("(e) => e.value ?? e.textContent")
            match = re.fullmatch(r"\s*(\d+)\s*(?:en (?:el |tu )?(?:carro|carrito))?\s*", text or "", re.I)
            if match:
                values.add(int(match.group(1)))
        if len(values) == 1:
            return values.pop()
    return None


def _add_units(page, sku, units, cancelled):
    """Only use the PDP's product-specific cart control and verify each increment."""
    heading = page.locator("h1:visible").first
    heading.wait_for(timeout=5500)
    box = _purchase_box(page, heading)
    if box is None:
        return "skipped", "Revisa la ficha. Lider no mostró un control de compra identificable para este producto."
    confirmed = None
    while not cancelled() and _product_id(page.url) == sku:
        add_button = _single(box.get_by_role("button", name=ADD))
        if add_button is None:
            # A name such as “Agregar al carrito Pastel de Choclo” explicitly identifies the SKU.
            title = heading.inner_text().strip()
            if title:
                add_button = _single(box.get_by_role("button", name=re.compile(
                    r"^(?:agregar|añadir) al (?:carro|carrito).*" + re.escape(title), re.I)))
        plus = _single(box.get_by_role("button", name=MORE))
        if plus is not None and add_button is not None:
            return "skipped", "Elige la cantidad en la ficha y agrégala manualmente."
        current = _quantity(box, after_add=confirmed is not None)
        if confirmed is not None and current != confirmed:
            return "failed", "El contador cambió. Revisa las unidades antes de continuar en Lider."
        if current is not None and current >= units:
            return "added", f"El carrito ya contiene {current} unidades."
        if current is not None:
            button = plus
        else:
            button = add_button
            current = 0
        if button is None or not button.is_enabled():
            return "skipped", "Revisa la disponibilidad y las unidades en Lider."
        if cancelled() or _product_id(page.url) != sku:
            break
        button.click(timeout=4000)
        # A click can succeed even when the site never renders the confirmation.
        # Never resend it. Only continue after seeing the new per-product quantity.
        deadline = monotonic() + 5
        while monotonic() < deadline and not cancelled() and _product_id(page.url) == sku:
            box = _purchase_box(page, heading)
            count = _quantity(box, after_add=True) if box is not None and not _visible(box.get_by_role("button", name=ADD)) else None
            if count is not None and count > current:
                confirmed = count
                break
            page.wait_for_timeout(180)
        else:
            # The click may have reached Lider in every case. Only a timeout means the site did not confirm it.
            if cancelled():
                return "skipped", "Compra detenida justo después de un clic. Revisa la cantidad en tu carrito."
            if _product_id(page.url) != sku:
                return "skipped", "Lider cambió de página después del clic. Revisa la cantidad en tu carrito."
            return "failed", "Lider recibió un clic y no se pudo confirmar la cantidad. Revisa el carrito."
        if confirmed >= units:
            return "added", f"Cantidad confirmada en el carrito: {confirmed}."
    return "skipped", "Operación interrumpida. Revisa la cantidad en tu carrito."


def _prepare_item(context, page, item, wait_for_user, cancelled):
    url = item["url"]
    if not _store_page(url):
        return "skipped", "El enlace no corresponde al supermercado."
    response = _open(page, url, wait_for_user)
    if response and not response.ok:
        return "skipped", "Lider no pudo abrir esta ficha. Revisa el enlace de la lista."
    sku = _product_id(url)
    units = item.get("units")
    if units is None:
        quantity = item.get("quantity") or "cantidad a elección"
        wait_for_user(f'{item["name"]} ({quantity}). Elige el formato y agrega las unidades en Lider. '
                      'También puedes dejarlo pendiente. Luego pulsa Continuar en VITTA.')
        return "skipped", "Selección manual. Revisa este producto y su cantidad en el carrito."
    if type(units) is not int or units < 1:
        return "skipped", "Indica una cantidad entera de envases."
    catalog_sku = item.get("sku", "")
    if not sku and re.fullmatch(r"[0-9]{8,14}", catalog_sku or "") and _store_page(page.url):
        candidates = page.locator(f'a[href*="/ip/"][href*="{catalog_sku}"]')
        for anchor in _visible(candidates):
            href = anchor.evaluate("a => a.href")
            if _product_id(href) == catalog_sku:
                response = _open(page, href, wait_for_user)
                if (not response or response.ok) and _product_id(page.url) == catalog_sku:
                    sku = catalog_sku
                else:
                    _open(page, url, wait_for_user)
                break
    if not sku:
        starting_pages = set(context.pages)
        if not wait_for_user(f'{item["name"]}: abre en Lider la ficha de la marca y el tamaño que quieres. '
                             f'Pulsa Continuar para completar {units} unidades. Para omitir, continúa desde la lista de resultados.'):
            return "skipped", "Selección interrumpida."
        choices = [p for p in context.pages if p not in starting_pages and _product_id(p.url)]
        if not page.is_closed() and _product_id(page.url):
            choices.append(page)
        if len(choices) != 1:
            return "skipped", "Sin una ficha seleccionada. Puedes elegirla desde tu lista."
        page = choices[0]
        _check_access(page, wait_for_user)
        sku = _product_id(page.url)
    if _product_id(page.url) != sku:
        return "skipped", "Lider abrió otra página. Revisa el producto desde tu lista."
    return _add_units(page, sku, units, cancelled)


def run_cart(items, profile_dir, report, wait_for_user, cancelled):
    """Run on a worker thread. The account stays in the user's separate browser profile."""
    try:
        from playwright.sync_api import Error, sync_playwright
    except ImportError as exc:
        raise RuntimeError("Instala Playwright en el Python que ejecuta VITTA con python -m pip install playwright.") from exc

    with sync_playwright() as playwright:
        try:
            # Keep Chrome's sandbox (Playwright turns it off by default): the user signs in to Lider here.
            context = playwright.chromium.launch_persistent_context(
                str(Path(profile_dir)), channel="chrome", headless=False, locale="es-CL",
                no_viewport=True, accept_downloads=False, chromium_sandbox=True,
            )
        except Error as exc:
            raise RuntimeError("No se pudo iniciar Chrome. Comprueba que está instalado y cierra la ventana anterior de compra de VITTA.") from exc
        try:
            context.set_default_timeout(4000)
            context.set_default_navigation_timeout(18000)
            page = context.pages[0] if context.pages else context.new_page()
            _open(page, STORE, wait_for_user)
            page.bring_to_front()
            if not wait_for_user("En la ventana de Lider, inicia sesión y elige tu dirección o local. "
                                 "Cuando estés listo, pulsa Continuar en VITTA. Si Lider no te deja pasar su "
                                 "verificación, pulsa Detener y usa «Comprar desde tu navegador»."):
                return
            for index, item in enumerate(items):
                if cancelled():
                    return
                report(None, "running", f'Preparando {item["name"]} ({index + 1} de {len(items)}).')
                if page.is_closed():
                    page = context.new_page()
                try:
                    status, message = _prepare_item(context, page, item, wait_for_user, cancelled)
                except Error:
                    status, message = "failed", "No se pudo verificar la operación en Lider. Comprueba la cantidad en tu carrito."
                report(index, status, message)
            if not cancelled():
                if page.is_closed():
                    page = context.new_page()
                _open(page, CART, wait_for_user)
                page.bring_to_front()
                wait_for_user("Revisa las cantidades en tu carrito de Lider. Puedes completar la compra allí. "
                              "Pulsa Continuar en VITTA cuando quieras cerrar esta ventana de compra.")
        except _Stopped:
            return
        except Error as exc:
            raise RuntimeError("Se perdió la conexión con la ventana de Lider. Revisa tu carrito antes de volver a intentarlo.") from exc
        finally:
            context.close()
