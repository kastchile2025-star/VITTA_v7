# VITTA

Planificador nutricional local: diario de comidas, menú semanal, progreso, calculadora de calorías (Mifflin-St Jeor) y lista de compras con precios y enlaces de Lider.cl. La app corre en el navegador. Un servidor Python local la sirve y guarda una copia de los datos en este equipo, para que cualquier navegador que abra VITTA vea lo mismo.

No tiene paso de compilación ni dependencias de JavaScript: el navegador carga los módulos ES de `assets/js/` tal cual.

## Requisitos

- Python 3.9 o superior (probado con 3.12).
- Google Chrome, para la compra automática (experimental) y para las pruebas de navegador. Playwright usa ese Chrome, así que no hace falta `playwright install`.
- Node.js 22 o superior, solo para las pruebas de JavaScript.

## Instalación

En PowerShell, desde la carpeta del proyecto:

```powershell
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
```

## Uso

- **Desde VS Code:** ejecuta la configuración "VITTA en navegador integrado" (F5). Inicia la tarea "VITTA · Iniciar servidor local" y abre la app.
- **Desde la terminal:** `.venv\Scripts\python vitta_server.py` y abre <http://127.0.0.1:8001/>. Para usar otro puerto: `--port 8010` o la variable `VITTA_PORT`.

Abre la app siempre a través del servidor: los módulos ES no funcionan desde `file://`.

### Dónde quedan los datos

- Diario, menú, pesos y lista de compras: en el servidor local, en `%LOCALAPPDATA%\VITTA\estado.json`, con una copia por día de los últimos siete días en `respaldos\`. Para usar otra carpeta, define `VITTA_DATA_DIR` (nunca dentro del proyecto). Así, el navegador integrado de VS Code, Chrome y Edge comparten los mismos datos. Si el servidor no responde, VITTA sigue guardando en el navegador y envía los cambios cuando vuelve.
- Cada navegador además guarda su copia en `localStorage`, con la clave `vitta_app_state_v1`. VITTA combina cambios independientes al guardar desde varias pestañas. Desde **Progreso → Copias automáticas** puedes descargar o restaurar las últimas siete fechas con una copia guardada en IndexedDB. **Exportar JSON** guarda un respaldo fuera del navegador.
- La app empieza vacía. En **Progreso**, "Cargar datos de ejemplo" reemplaza el historial por datos de prueba, y "Empezar de cero" borra comidas, agua, hábitos y pesos (mantiene perfil, menú y lista de compras). Ambos piden confirmación.
- Si los datos guardados no se pueden leer, VITTA avisa, empieza vacía y deja una copia en la clave `vitta_app_state_v1_corrupto`.
- Sesión de Lider para el carrito: en un perfil de Chrome aparte, en `%LOCALAPPDATA%\VITTA\LiderChromeProfile`, fuera del proyecto.

## Funciones

- **Diario, menú semanal y progreso**, con metas de calorías y macros calculadas del perfil.
- **Alimentos que no comes** (Perfil): el menú deja fuera los platos que los usan. Los platos fijados y el desayuno habitual no cambian.
- **Gasto real** (Progreso): con 14 días de comidas y 3 pesos que abarquen 2 semanas, VITTA estima cuánto gastas de verdad (lo comido más 7.700 kcal por kg perdido) y te ofrece usarlo como meta diaria.
- **Recordatorios** (Perfil): de cada comida a la hora del menú y del agua cada 2 horas, mientras VITTA esté abierto. Usan las notificaciones del navegador si las permites.
- **Lista de compras** para varias **personas en casa**, con precios de referencia, despensa, presupuesto y exportación a Word y Excel. **Actualizar precios con tu carrito de Lider**: pega el texto de la página del carrito y VITTA propone los precios de tu lista antes de guardarlos.
- **Compra en Lider.** La forma principal es **Comprar desde tu navegador**: una lista con el enlace de cada producto para agregarlo en el navegador donde ya iniciaste sesión en Lider (por ejemplo, el de VS Code) y marcarlo como listo. La **compra automática** abre un Chrome aparte y es experimental: Lider puede pedir su verificación «Robot o humano» y no dejar avanzar.

## Arquitectura

La lógica no toca la página y se prueba sin navegador. La interfaz está dividida en un módulo por pestaña (`view-*.js`).

| Módulo (`assets/js/`) | Responsabilidad |
|---|---|
| `data.js`, `ready-menu.js` | Datos: 64 alimentos, recetas, hábitos y el catálogo de platos listos de Lider. |
| `dates.js`, `format.js` | Fechas ISO y DD/MM/AAAA, escape de HTML, listas en español. |
| `state.js` | Estado, guardado en `localStorage` y migración de datos de versiones anteriores. |
| `nutrition.js` | Metas de calorías y macros, totales del día, puntaje VITTA y rachas. |
| `menu.js`, `menu-portions.js` | Menú semanal, platos fijados y ajuste de ingredientes según las metas de calorías y macros. |
| `progress.js` | Promedios por días con registros, tendencia de peso y gasto real. |
| `diary.js` | Cambios al diario, al historial de pesos y respaldos. |
| `shopping.js` | Lista de compras: cantidades, envases, precios y enlaces de Lider. |
| `shopping-excel.js`, `shopping-word.js` | Exportación a Excel (ZIP escrito a mano) y Word (librería docx). |
| `cart-prices.js`, `reminders.js` | Precios leídos del carrito de Lider y recordatorios del día. |
| `server-sync.js`, `state-merge.js` | Copia en el servidor local y combinación de cambios de otras pestañas y navegadores. |
| `meal-media.js`, `lider-cart.js` | Fotos de las recetas y panel del carrito de Lider. |
| `ui.js` | Lo que comparten las vistas: pestaña activa, guardado, avisos, campos de fecha y descargas. |
| `view-diary.js`, `view-food-dialog.js`, `view-menu.js`, `view-shopping.js`, `view-progress.js`, `view-profile.js` | Una vista por pestaña o diálogo. |
| `app.js` | Tabla de acciones (`ACTIONS`) e inicio. `main.js` la llama. |

**Acciones sin JavaScript en línea.** El HTML no tiene `onclick`. Cada elemento declara su acción con atributos `data-*` y `app.js` las atiende con un despachador único:

```html
<button data-action="openFoodModal" data-meal="cena">     <!-- clic -->
<form data-submit="saveProfile">                          <!-- envío (nunca sale de la página) -->
<input data-input="renderFoodSearch">                     <!-- escritura -->
<select data-change="renderReadyCatalog">                 <!-- cambio -->
```

Para agregar una acción: pon el atributo en el elemento y su manejador en `ACTIONS`, dentro de `app.js`. Una prueba falla si alguna de las dos partes falta.

**Seguridad del servidor.** Responde solo en `127.0.0.1`, exige el `Host` y el `Origin` locales (eso bloquea el DNS rebinding y el CSRF) y publica solo `index.html`, `assets/` y su API (`/api/state` y `/api/lider/cart`). Cada respuesta lleva una Content-Security-Policy estricta (`script-src 'self'`, sin `eval` ni scripts en línea), `nosniff` y tipos MIME explícitos.

**Estilos.** `assets/css/vitta.css` es un subconjunto precompilado de Tailwind: una clase nueva debe agregarse ahí, y una prueba avisa si falta alguna. Los estilos propios están en `assets/css/app.css`.

## Pruebas

```powershell
npm test                                              # lógica y datos (Node, sin dependencias)
.venv\Scripts\python -m unittest discover -s tests    # servidor, asistente de Lider y la app en Chrome
```

En VS Code, la tarea de pruebas por defecto ("VITTA · Pruebas") ejecuta ambas. En GitHub, `.github/workflows/tests.yml` las ejecuta en cada push y pull request.

Ninguna prueba contacta Lider:

- `tests/*.test.js` importan los módulos de `assets/js/` directamente.
- `tests/test_server.py` levanta el servidor en un puerto libre y reemplaza el navegador de compra por funciones de prueba.
- `tests/test_lider_browser.py` prueba el asistente con una ficha de producto falsa que se responde localmente.
- `tests/test_e2e.py` usa la app real en Chrome sin ventana. Además, falla ante cualquier error de JavaScript o violación de la CSP.

Las pruebas de navegador se omiten si Chrome o Playwright no están instalados.

## Estructura

```
index.html            Marcado de la app
assets/js/            Módulos ES (ver Arquitectura)
assets/css/           vitta.css (Tailwind precompilado) y app.css
assets/img/           Favicon y fotos de las recetas (WebP)
assets/fonts/         Inter
assets/vendor/        Librería docx, cargada solo al exportar a Word
vitta_server.py       Servidor local y coordinación del carrito
lider_browser.py      Asistente que agrega productos al carrito en Lider
tests/                Pruebas
.github/workflows/    Pruebas automáticas en GitHub
```

## Notas

La lista de compras muestra los precios de referencia con su fecha cuando está disponible. Puedes confirmar el precio, elegir otro producto, descontar la despensa y registrar el gasto real de la semana. El gasto registrado aparece en Progreso.

## Licencia

MIT. Ver `LICENSE`.
