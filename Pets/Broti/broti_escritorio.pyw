"""La mascota de VITTA en el escritorio de Windows.

Pasea sobre la barra de tareas, sigue el mouse y salta al hacerle clic. Desde el menú de clic derecho
puedes pedirle un baile, un salto doble o un estiramiento, configurar los avisos y ver tu resumen de VITTA.
De 9:00 a 21:00 muestra burbujas con recomendaciones según tu diario de VITTA, consejos y motivación.
También puedes limitar su paseo a una zona pequeña a la izquierda o a la derecha.
En Ajustes puedes elegir el avatar y cambiar su nombre. Todos hacen las mismas acciones.
Se esconde mientras una ventana ocupa toda la pantalla (un video, una presentación).

Ejecutar sin consola:  pyw broti_escritorio.pyw   (o doble clic en «Iniciar Barty.cmd»).
Solo usa la biblioteca estándar de Python: dibuja con GDI+ en una ventana con transparencia real de Windows.
"""
import ctypes
import json
import math
import os
import random
import subprocess
import sys
import time
import tkinter as tk
import traceback
import webbrowser
import winreg
from ctypes import Structure, byref, c_int, c_long, c_ubyte, c_uint, c_uint32, c_void_p, c_wchar_p, wintypes
from datetime import datetime, timedelta
from itertools import cycle
from pathlib import Path
from tkinter import messagebox, simpledialog
from typing import NamedTuple

from recordatorios_vitta import Message, least_shown, load_daily_summary, load_recommendations, load_tips

HERE = Path(__file__).resolve().parent
APP_NAME = "Mascota de VITTA"


class BubblePalette(NamedTuple):
    background: str
    text: str
    accent: str
    shadow: str
    accent_hover: str
    secondary: str
    secondary_hover: str


class Avatar(NamedTuple):
    name: str
    sheet: Path  # The poses of POSES, in a grid of equal square cells with a transparent background.
    palette: BubblePalette


DEFAULT_AVATAR = "barty"
AVATARS = {
    "barty": Avatar(
        "Barty", HERE / "baty-spritesheet.png",
        BubblePalette(background="#171c2c", text="#f5ead7", accent="#ffcc45", shadow="#987022",
                      accent_hover="#ffe17d", secondary="#2c364f", secondary_hover="#3e4a65"),
    ),
    "pompompurin": Avatar(
        "Pompompurin", HERE / "avatares" / "pompompurin.png",
        BubblePalette(background="#fff3cc", text="#4b2b20", accent="#80511d", shadow="#d0a34b",
                      accent_hover="#653c16", secondary="#f0d68d", secondary_hover="#e7c373"),
    ),
    "stitch": Avatar(
        "Stitch", HERE / "avatares" / "stitch.png",
        BubblePalette(background="#172e4a", text="#eff7ff", accent="#a5daf4", shadow="#b981b0",
                      accent_hover="#c6ebfc", secondary="#294867", secondary_hover="#345674"),
    ),
    "rana": Avatar(
        "Rana", HERE / "avatares" / "rana.png",
        BubblePalette(background="#eaf3cd", text="#253c22", accent="#41652a", shadow="#809d49",
                      accent_hover="#325020", secondary="#d1e2ac", secondary_hover="#bed595"),
    ),
    "jirafa": Avatar(
        "Jirafa", HERE / "avatares" / "jirafa.png",
        BubblePalette(background="#ffe4a7", text="#452922", accent="#76451e", shadow="#bb8643",
                      accent_hover="#5c3516", secondary="#f4cf82", secondary_hover="#ecc36d"),
    ),
    "maomao": Avatar(
        "Maomao", HERE / "avatares" / "maomao.png",
        BubblePalette(background="#1e3838", text="#f4f1da", accent="#b9d7f4", shadow="#946078",
                      accent_hover="#d5e8fb", secondary="#3c5952", secondary_hover="#496960"),
    ),
    "dj": Avatar(
        "DJ", HERE / "avatares" / "dj.png",
        BubblePalette(background="#283514", text="#fff5cb", accent="#d9f674", shadow="#c99036",
                      accent_hover="#e9ff9f", secondary="#435326", secondary_hover="#52622e"),
    ),
    "cleopatra": Avatar(
        "Cleopatra", HERE / "avatares" / "cleopatra.png",
        BubblePalette(background="#431e2b", text="#fff1d6", accent="#ffd477", shadow="#ac5361",
                      accent_hover="#ffe4a0", secondary="#633344", secondary_hover="#744052"),
    ),
    "spider-man": Avatar(
        "Spider-Man", HERE / "avatares" / "spider-man.png",
        BubblePalette(background="#282733", text="#f4eef3", accent="#ff9297", shadow="#be3f50",
                      accent_hover="#ffc0c4", secondary="#3e4053", secondary_hover="#4c5068"),
    ),
    "mora": Avatar(
        "Mora", HERE / "avatares" / "mora.png",
        BubblePalette(background="#f1e8fb", text="#37234b", accent="#62438a", shadow="#638f82",
                      accent_hover="#4f336f", secondary="#e2d0f4", secondary_hover="#d4bbef"),
    ),
    "pitaya": Avatar(
        "Pitaya", HERE / "avatares" / "pitaya.png",
        BubblePalette(background="#fde6f0", text="#46152e", accent="#8d2156", shadow="#84a54c",
                      accent_hover="#731644", secondary="#f8ccdf", secondary_hover="#f2adce"),
    ),
    "broti": Avatar(
        "Broti", HERE / "avatares" / "broti.png",
        BubblePalette(background="#103c32", text="#e8fae9", accent="#aeed91", shadow="#3fad81",
                      accent_hover="#cbf8a8", secondary="#215749", secondary_hover="#286b51"),
    ),
    "broti-osito": Avatar(
        "Broti osito", HERE / "avatares" / "broti-osito.png",
        BubblePalette(background="#10373a", text="#fff0d7", accent="#f5c16c", shadow="#9b713e",
                      accent_hover="#ffd797", secondary="#285356", secondary_hover="#326366"),
    ),
}
NAME_MAX = 24
HEIGHT_PT = 118                      # Sprite window height in points (96 per inch).
WALK_SPEED_PT = 70                   # Points per second.
SIDE_WALK_RANGE_PT = 96
MOVEMENT_LABELS = {
    "free": "Movimiento libre",
    "left": "Fijar a la izquierda",
    "right": "Fijar a la derecha",
}
VITTA_URL = f"http://127.0.0.1:{int(os.environ.get('VITTA_PORT', '8001'))}/"
# Keep the Windows startup registration, saved settings, and instance ID across the rename.
RUN_KEY = r"Software\Microsoft\Windows\CurrentVersion\Run"
RUN_NAME = "Broti"
MUTEX_NAME = "Local\\BrotiEscritorioVITTA"
LOG = Path(os.environ.get("LOCALAPPDATA", Path.home())) / "VITTA" / "broti-error.log"
PREFERENCES = LOG.with_name("broti-preferencias.json")
VITTA_STATE = Path(os.environ.get("VITTA_DATA_DIR") or LOG.parent) / "estado.json"
WATER_INTERVALS = (0, 30, 60, 90, 120)
DAYTIME_NOTICE_HOURS = range(9, 21)
MEAL_NOTICE_LEAD = timedelta(minutes=15)
MESSAGE_START_DELAY = 5
MESSAGE_INTERVALS = (0, 3, 5, 10, 20)
MESSAGE_KINDS = ("recommendation", "tip", "motivation")  # The order in which the bubbles take turns.
MOTIVATION_MESSAGES = (
    "Un paso pequeño también cuenta. ¿Cuál te gustaría dar hoy?",
    "Si el día cambió de rumbo, todavía puedes hacer algo que te haga bien.",
    "Date crédito por eso que hiciste hoy aunque te costara.",
    "Una pausa también puede ayudarte a retomar el día.",
    "Empieza por la parte más fácil. Lo demás puede esperar.",
    "Si te quedaste a medias, retoma desde ahí. Ya tienes algo hecho.",
    "Si el día está pesado, prueba con una meta más pequeña.",
    "¿Qué te funcionó hoy? Vale la pena repetirlo mañana.",
    "Hasta los héroes se toman un rato para recuperar energía.",
    "Cada vez que vuelves a intentarlo, ganas práctica.",
    "Cuidarte también cuenta como algo que hiciste hoy.",
    "Tómate un minuto para reconocer lo que ya resolviste.",
    "Hoy puedes ir a tu ritmo. El siguiente paso sigue contando.",
    "Si tienes mucho por hacer, elige una cosa que puedas terminar con calma.",
    "Si algo del plan te cuesta, ajustarlo también es avanzar.",
    "Preparar algo que te guste para tu próxima comida es una forma de cuidarte.",
)

POSES = (
    ("idle", "blink", "look_up", "look_right"),
    ("right_1", "right_2", "right_3", "right_4"),
    ("wave", "jump", "stretch", "startled"),
    ("bottle", "sip", "bottle_down", "think"),
)
MIRRORED_POSES = {
    "look_right": "look_left",
    "right_1": "left_1", "right_2": "left_2", "right_3": "left_3", "right_4": "left_4",
    "wave": "wave_left",
}
LOOKS = ("look_up", "look_right", "look_right", "look_right", "idle", "look_left", "look_left", "look_left")

# name: (sequence of poses, milliseconds per frame)
ANIMATIONS = {
    "idle": (("idle", "idle", "idle", "blink", "idle", "idle"), 170),
    "right": (("right_1", "right_2", "right_3", "right_4"), 110),
    "left": (("left_1", "left_2", "left_3", "left_4"), 110),
    "wave": (("idle", "wave", "wave", "wave", "idle"), 150),
    "dance": (("wave", "stretch", "wave_left", "stretch"), 150),
    "jump": (("idle", "jump", "jump", "jump", "idle"), 100),
    "nervous": (("startled", "startled", "blink", "startled"), 140),
    "work": (("idle", "stretch", "stretch", "stretch", "stretch", "idle"), 160),
    "review": (("think", "think", "look_up", "think", "think", "blink"), 210),
    "drink": (("bottle", "sip", "sip", "bottle_down", "bottle_down"), 260),
}

# ---------------------------------------------------------------- Windows API

user32 = ctypes.WinDLL("user32", use_last_error=True)
gdi32 = ctypes.WinDLL("gdi32")
gdiplus = ctypes.WinDLL("gdiplus")
kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
H = c_void_p


class POINT(Structure):
    _fields_ = [("x", c_long), ("y", c_long)]


class SIZE(Structure):
    _fields_ = [("cx", c_long), ("cy", c_long)]


class RECT(Structure):
    _fields_ = [("left", c_long), ("top", c_long), ("right", c_long), ("bottom", c_long)]


class MONITORINFO(Structure):
    _fields_ = [("cbSize", wintypes.DWORD), ("rcMonitor", RECT), ("rcWork", RECT), ("dwFlags", wintypes.DWORD)]


class BLENDFUNCTION(Structure):
    _fields_ = [("BlendOp", c_ubyte), ("BlendFlags", c_ubyte), ("SourceConstantAlpha", c_ubyte), ("AlphaFormat", c_ubyte)]


class BITMAPINFOHEADER(Structure):
    _fields_ = [("biSize", wintypes.DWORD), ("biWidth", c_long), ("biHeight", c_long), ("biPlanes", wintypes.WORD),
                ("biBitCount", wintypes.WORD), ("biCompression", wintypes.DWORD), ("biSizeImage", wintypes.DWORD),
                ("biXPelsPerMeter", c_long), ("biYPelsPerMeter", c_long), ("biClrUsed", wintypes.DWORD),
                ("biClrImportant", wintypes.DWORD)]


class BITMAPINFO(Structure):
    _fields_ = [("bmiHeader", BITMAPINFOHEADER), ("bmiColors", wintypes.DWORD * 3)]


class GdiplusStartupInput(Structure):
    _fields_ = [("GdiplusVersion", c_uint32), ("DebugEventCallback", c_void_p),
                ("SuppressBackgroundThread", c_int), ("SuppressExternalCodecs", c_int)]


class GpRect(Structure):
    _fields_ = [("X", c_int), ("Y", c_int), ("Width", c_int), ("Height", c_int)]


class BitmapData(Structure):
    _fields_ = [("Width", c_uint), ("Height", c_uint), ("Stride", c_int), ("PixelFormat", c_int),
                ("Scan0", c_void_p), ("Reserved", c_void_p)]


def declare(function, result, *arguments):
    function.restype = result
    function.argtypes = list(arguments)


declare(user32.GetDC, H, H)
declare(user32.ReleaseDC, c_int, H, H)
declare(user32.UpdateLayeredWindow, wintypes.BOOL, H, H, c_void_p, c_void_p, H, c_void_p, wintypes.DWORD, c_void_p, wintypes.DWORD)
declare(user32.GetAncestor, H, H, c_uint)
declare(user32.GetWindowLongPtrW, ctypes.c_ssize_t, H, c_int)
declare(user32.SetWindowLongPtrW, ctypes.c_ssize_t, H, c_int, ctypes.c_ssize_t)
declare(user32.SetWindowPos, wintypes.BOOL, H, H, c_int, c_int, c_int, c_int, c_uint)
declare(user32.GetCursorPos, wintypes.BOOL, c_void_p)
declare(user32.GetForegroundWindow, H)
declare(user32.GetWindowRect, wintypes.BOOL, H, c_void_p)
declare(user32.GetClassNameW, c_int, H, c_wchar_p, c_int)
declare(user32.MonitorFromWindow, H, H, wintypes.DWORD)
declare(user32.MonitorFromPoint, H, POINT, wintypes.DWORD)
declare(user32.GetMonitorInfoW, wintypes.BOOL, H, c_void_p)
declare(user32.SystemParametersInfoW, wintypes.BOOL, c_uint, c_uint, c_void_p, c_uint)
declare(user32.ShowWindow, wintypes.BOOL, H, c_int)
declare(gdi32.CreateCompatibleDC, H, H)
declare(gdi32.CreateDIBSection, H, H, c_void_p, c_uint, c_void_p, H, wintypes.DWORD)
declare(gdi32.SelectObject, H, H, H)
declare(gdi32.DeleteObject, wintypes.BOOL, H)
declare(gdi32.DeleteDC, wintypes.BOOL, H)
declare(kernel32.CreateMutexW, H, c_void_p, wintypes.BOOL, c_wchar_p)
declare(kernel32.CloseHandle, wintypes.BOOL, H)
declare(gdiplus.GdiplusShutdown, None, ctypes.c_size_t)
for name, arguments in {
    "GdiplusStartup": (c_void_p, c_void_p, c_void_p),
    "GdipCreateBitmapFromFile": (c_wchar_p, c_void_p),
    "GdipCreateBitmapFromScan0": (c_int, c_int, c_int, c_int, c_void_p, c_void_p),
    "GdipGetImageWidth": (c_void_p, c_void_p),
    "GdipGetImageHeight": (c_void_p, c_void_p),
    "GdipGetImageGraphicsContext": (c_void_p, c_void_p),
    "GdipSetInterpolationMode": (c_void_p, c_int),
    "GdipSetPixelOffsetMode": (c_void_p, c_int),
    "GdipDrawImageRectRectI": (c_void_p, c_void_p, c_int, c_int, c_int, c_int, c_int, c_int, c_int, c_int, c_int,
                               c_void_p, c_void_p, c_void_p),
    "GdipDeleteGraphics": (c_void_p,),
    "GdipImageRotateFlip": (c_void_p, c_int),
    "GdipBitmapLockBits": (c_void_p, c_void_p, c_uint, c_int, c_void_p),
    "GdipBitmapUnlockBits": (c_void_p, c_void_p),
    "GdipDisposeImage": (c_void_p,),
}.items():
    declare(getattr(gdiplus, name), c_int, *arguments)

PARGB = 0x000E200B  # 32 bits per pixel, alpha premultiplied: what UpdateLayeredWindow draws.
GWL_EXSTYLE, WS_EX_LAYERED, WS_EX_TOOLWINDOW = -20, 0x80000, 0x80
HWND_TOPMOST, SWP_KEEP = c_void_p(-1), 0x0001 | 0x0002 | 0x0010  # No size, no move, no activation.
WS_EX_NOACTIVATE, SWP_NOSIZE_NOACTIVATE = 0x08000000, 0x0001 | 0x0010


def gdip(status, what):
    if status:
        raise OSError(f"GDI+ {what}: error {status}")


def enable_dpi_awareness():
    """Real pixels: the size and position of the pet match the screen at any scale."""
    try:
        user32.SetProcessDpiAwarenessContext(c_void_p(-4))  # Per monitor, version 2.
    except (AttributeError, OSError):
        user32.SetProcessDPIAware()
    try:
        return user32.GetDpiForSystem() or 96
    except AttributeError:
        return 96


# ---------------------------------------------------------------- Frames

class Frames:
    """Every animation frame scaled once, as a Windows bitmap with its transparency."""

    def __init__(self, sheet_path, size):
        self.width = self.height = size
        self.feet = None
        self.bitmaps = []
        token = ctypes.c_size_t()
        gdip(gdiplus.GdiplusStartup(byref(token), byref(GdiplusStartupInput(1, None, 0, 0)), None), "inicio")
        sheet = c_void_p()
        try:
            gdip(gdiplus.GdipCreateBitmapFromFile(str(sheet_path), byref(sheet)), f"no se pudo abrir {sheet_path.name}")
            poses = self.load_poses(sheet)
            self.animations = {name: [poses[pose] for pose in sequence]
                               for name, (sequence, _) in ANIMATIONS.items()}
            self.looks = [poses[pose] for pose in LOOKS]
        except Exception:
            self.release()
            raise
        finally:
            if sheet:
                gdiplus.GdipDisposeImage(sheet)
            gdiplus.GdiplusShutdown(token)

    def load_poses(self, sheet):
        width, height = c_uint(), c_uint()
        gdip(gdiplus.GdipGetImageWidth(sheet, byref(width)), "ancho de la hoja")
        gdip(gdiplus.GdipGetImageHeight(sheet, byref(height)), "alto de la hoja")
        row_count, column_count = len(POSES), len(POSES[0])
        columns = [i * width.value // column_count for i in range(column_count + 1)]
        rows = [i * height.value // row_count for i in range(row_count + 1)]
        poses = {}
        for row, names in enumerate(POSES):
            for column, name in enumerate(names):
                left, top = columns[column], rows[row]
                bounds = left, top, columns[column + 1] - left, rows[row + 1] - top
                poses[name] = self.cell(sheet, bounds)
                if name in MIRRORED_POSES:
                    poses[MIRRORED_POSES[name]] = self.cell(sheet, bounds, mirrored=True)
        return poses

    def cell(self, sheet, bounds, mirrored=False):
        w, h = self.width, self.height
        frame = c_void_p()
        gdip(gdiplus.GdipCreateBitmapFromScan0(w, h, 0, PARGB, None, byref(frame)), "cuadro")
        try:
            graphics = c_void_p()
            gdip(gdiplus.GdipGetImageGraphicsContext(frame, byref(graphics)), "dibujo")
            try:
                gdiplus.GdipSetInterpolationMode(graphics, 7)  # High quality bicubic.
                gdiplus.GdipSetPixelOffsetMode(graphics, 2)    # High quality.
                gdip(gdiplus.GdipDrawImageRectRectI(graphics, sheet, 0, 0, w, h, *bounds,
                                                    2, None, None, None), "escala")
            finally:
                gdiplus.GdipDeleteGraphics(graphics)
            if mirrored:
                gdip(gdiplus.GdipImageRotateFlip(frame, 4), "reflejo horizontal")
            data = BitmapData()
            gdip(gdiplus.GdipBitmapLockBits(frame, byref(GpRect(0, 0, w, h)), 1, PARGB, byref(data)), "lectura")
            try:
                pixels = ctypes.string_at(data.Scan0, data.Stride * h)
            finally:
                gdiplus.GdipBitmapUnlockBits(frame, byref(data))
        finally:
            gdiplus.GdipDisposeImage(frame)
        info = BITMAPINFO()
        info.bmiHeader = BITMAPINFOHEADER(ctypes.sizeof(BITMAPINFOHEADER), w, -h, 1, 32, 0, 0, 0, 0, 0, 0)
        bits = c_void_p()
        bitmap = gdi32.CreateDIBSection(None, byref(info), 0, byref(bits), None, 0)
        if not bitmap:
            raise OSError("No se pudo crear la imagen del avatar.")
        self.bitmaps.append(bitmap)
        feet = self.lowest_row(pixels, data.Stride)
        if self.feet is None:
            self.feet = feet  # The first cell is the idle pose.
        offset = self.feet - feet
        ctypes.memset(bits.value, 0, w * h * 4)
        for y in range(max(0, -offset), min(h, h - offset)):
            row = bytearray(pixels[y * data.Stride:y * data.Stride + w * 4])
            for pixel in range(0, len(row), 4):
                # Near-transparent specks otherwise intercept clicks on a layered window.
                if 0 < row[pixel + 3] < 4:
                    row[pixel:pixel + 4] = b"\0\0\0\0"
            ctypes.memmove(bits.value + (y + offset) * w * 4, bytes(row), w * 4)
        return bitmap

    def lowest_row(self, pixels, stride):
        for y in range(self.height - 1, -1, -1):
            if any(alpha > 60 for alpha in pixels[y * stride + 3:y * stride + self.width * 4:4]):
                return y
        return self.height - 1

    def release(self):
        for bitmap in self.bitmaps:
            gdi32.DeleteObject(bitmap)


# ---------------------------------------------------------------- The pet

SYSTEM_DPI = 96


def screen_at(x, y):
    """The screen nearest to a point: its area without the taskbar, and its scale in dots per inch."""
    monitor = user32.MonitorFromPoint(POINT(int(x), int(y)), 2)  # MONITOR_DEFAULTTONEAREST
    info = MONITORINFO(ctypes.sizeof(MONITORINFO))
    user32.GetMonitorInfoW(monitor, byref(info))
    dpi_x, dpi_y = c_uint(), c_uint()
    try:
        found = ctypes.WinDLL("shcore").GetDpiForMonitor(monitor, 0, byref(dpi_x), byref(dpi_y)) == 0
    except (AttributeError, OSError):
        found = False
    return info.rcWork, dpi_x.value if found and dpi_x.value else SYSTEM_DPI


def cursor():
    point = POINT()
    user32.GetCursorPos(byref(point))
    return point.x, point.y


def pythonw():
    base = Path(getattr(sys, "_base_executable", sys.executable))
    candidate = base.with_name("pythonw.exe")
    return candidate if candidate.exists() else Path(sys.executable)


def load_preferences():
    try:
        preferences = json.loads(PREFERENCES.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return preferences if isinstance(preferences, dict) else {}


def clean_name(value):
    return " ".join(value.split())[:NAME_MAX] if isinstance(value, str) else ""


def water_notice_due(minutes, now, deadline, hour, hidden):
    return bool(minutes and now >= deadline and hour in DAYTIME_NOTICE_HOURS and not hidden)


class SpeechBubble(tk.Toplevel):
    """A speech bubble attached to the pet's current position on the desktop."""

    KEY = "#ff00ff"
    TAIL_HEIGHT = 12
    GAP = 5

    def __init__(self, pet, title, details, action, palette):
        super().__init__(pet.root, bg=self.KEY)
        self.withdraw()
        self.overrideredirect(True)
        self.attributes("-topmost", True)
        self.attributes("-transparentcolor", self.KEY)
        self.canvas = tk.Canvas(self, bg=self.KEY, highlightthickness=0, borderwidth=0)
        self.canvas.pack()
        self.shadow = self.canvas.create_polygon(0, 0, 0, 0, fill=palette.shadow, smooth=True)
        self.tail = self.canvas.create_polygon(0, 0, 0, 0, fill=palette.background)
        self.body = self.canvas.create_polygon(0, 0, 0, 0, fill=palette.background, smooth=True)
        panel = tk.Frame(self.canvas, bg=palette.background)
        tk.Label(panel, text=title, bg=palette.background, fg=palette.accent,
                 font=("Segoe UI", 10, "bold")).pack(anchor="w")
        if details:
            tk.Label(panel, text=details, bg=palette.background, fg=palette.text, justify="left", wraplength=300,
                     font=("Segoe UI", 10)).pack(anchor="w", pady=(4, 0))
        actions = tk.Frame(panel, bg=palette.background)
        actions.pack(anchor="w", pady=(7, 0))
        tk.Button(actions, text="Listo", command=pet.dismiss_notice, relief="flat",
                  bg=palette.accent, fg=palette.background,
                  activebackground=palette.accent_hover, activeforeground=palette.background,
                  padx=9).pack(side="left")
        if action:
            label, command = action
            tk.Button(actions, text=label, command=command, relief="flat",
                      bg=palette.secondary, fg=palette.text,
                      activebackground=palette.secondary_hover, activeforeground=palette.text,
                      padx=6).pack(side="left", padx=(5, 0))
        self.content = self.canvas.create_window(15, 0, window=panel, anchor="nw")
        self.update_idletasks()
        self.width = panel.winfo_reqwidth() + 30
        self.body_height = panel.winfo_reqheight() + 22
        self.height = self.body_height + self.TAIL_HEIGHT + 4
        self.canvas.configure(width=self.width, height=self.height)
        self.update_idletasks()
        self.hwnd = user32.GetAncestor(c_void_p(self.winfo_id()), 2)
        style = user32.GetWindowLongPtrW(self.hwnd, GWL_EXSTYLE)
        user32.SetWindowLongPtrW(self.hwnd, GWL_EXSTYLE, style | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE)
        self.position = None
        self.tail_layout = None
        self.follow(pet)
        self.deiconify()

    @staticmethod
    def outline(left, top, right, bottom):
        radius = 14
        return (left + radius, top, left + radius, top, right - radius, top, right - radius, top,
                right, top, right, top + radius, right, top + radius,
                right, bottom - radius, right, bottom - radius, right, bottom, right - radius, bottom,
                right - radius, bottom, left + radius, bottom, left + radius, bottom,
                left, bottom, left, bottom - radius, left, bottom - radius,
                left, top + radius, left, top + radius, left, top)

    def follow(self, pet):
        area = pet.area
        anchor = round(pet.x + pet.w / 2)
        above_y = round(pet.y) - self.height - self.GAP
        below_y = round(pet.y + pet.h) + self.GAP
        below = above_y < area.top and (below_y + self.height <= area.bottom
                                       or area.bottom - below_y > pet.y - area.top)
        x = max(area.left, min(anchor - self.width // 2, area.right - self.width))
        y = max(area.top, min(below_y if below else above_y, area.bottom - self.height))
        tip = max(4, min(anchor - x, self.width - 4))
        if self.tail_layout != (below, tip):
            self.tail_layout = (below, tip)
            self.reflow_tail(below, tip)
        if self.position != (x, y):
            self.position = (x, y)
            user32.SetWindowPos(self.hwnd, HWND_TOPMOST, x, y, 0, 0, SWP_NOSIZE_NOACTIVATE)

    def reflow_tail(self, below, tip):
        top = 2 + (self.TAIL_HEIGHT if below else 0)
        bottom = top + self.body_height
        self.canvas.coords(self.shadow, *self.outline(2, top + 2, self.width - 2, bottom + 2))
        self.canvas.coords(self.body, *self.outline(1, top, self.width - 3, bottom))
        tail_center = max(23, min(tip, self.width - 23))
        base = top + 4 if below else bottom - 4
        self.canvas.coords(self.tail, tail_center - 9, base, tip, 1 if below else self.height - 1,
                           tail_center + 9, base)
        self.canvas.coords(self.content, 15, top + 11)


class Pet:
    def __init__(self, root):
        self.root = root
        self.restart_requested = False
        preferences = load_preferences()
        movement = preferences.get("movement")
        if not isinstance(movement, str) or movement not in MOVEMENT_LABELS:
            movement = "free"
        self.movement = tk.StringVar(master=root, value=movement)
        avatar = preferences.get("avatar")
        self.avatar = avatar if isinstance(avatar, str) and avatar in AVATARS else DEFAULT_AVATAR
        self.avatar_choice = tk.StringVar(master=root, value=self.avatar)
        names = preferences.get("names")
        # Only the names the user changed.
        self.names = {key: clean_name(name) for key, name in names.items()
                      if key in AVATARS and clean_name(name)} if isinstance(names, dict) else {}
        # The pet starts on the screen where the mouse is, and draws at that screen's scale.
        self.area, self.dpi = screen_at(*cursor())
        self.frame_sets = {}
        self.zoom = self.dpi / 96
        self.frames = self.frames_for(self.dpi)
        self.w, self.h = self.frames.width, self.frames.height
        low, high = self.limits()
        if movement == "free":
            self.x = float(random.randint(low, high))
        else:
            self.x = float(low if movement == "left" else high)
        self.y = float(self.floor())
        self.screen_dc = user32.GetDC(None)
        self.memory_dc = gdi32.CreateCompatibleDC(self.screen_dc)
        self.blend = BLENDFUNCTION(0, 0, 255, 1)  # Per-pixel alpha.
        self.mode, self.until, self.started = "rest", time.monotonic() + 3, time.monotonic()
        self.animation, self.frame, self.frame_time = "idle", 0, time.monotonic()
        self.target, self.fall_speed, self.hop_from = self.x, 0.0, self.y
        self.press = None
        self.drag_offset = (0, 0)
        self.last_tick = time.monotonic()
        self.last_check = 0.0
        self.hidden = False
        self.shown = None
        self.calm = tk.BooleanVar(value=False)
        self.at_startup = tk.BooleanVar(value=self.starts_with_windows())
        self.last_contact = time.monotonic()
        water_minutes = preferences.get("water_minutes")
        if type(water_minutes) is not int or water_minutes not in WATER_INTERVALS:
            water_minutes = 60
        self.water_minutes = tk.IntVar(value=water_minutes)
        self.next_water = self.last_contact + self.water_minutes.get() * 60
        self.meal_reminders = tk.BooleanVar(value=preferences.get("meal_reminders") is not False)
        message_minutes = preferences.get("message_minutes")
        if type(message_minutes) is not int or message_minutes not in MESSAGE_INTERVALS:
            # Earlier versions only saved whether the automatic messages were on.
            message_minutes = 0 if preferences.get("motivation_reminders") is False else 5
        self.message_minutes = tk.IntVar(value=message_minutes)
        self.message_kinds = cycle(MESSAGE_KINDS)
        self.shown_messages = {}
        self.next_message = self.last_contact + MESSAGE_START_DELAY
        self.next_diary_check = 0.0
        self.shown_meal_times = {}
        self.notice = None
        self.notice_kind = None
        self.notice_timer = None
        self.motion_origin = self.x

        root.overrideredirect(True)
        root.attributes("-topmost", True)
        root.geometry(f"{self.w}x{self.h}+{int(self.x)}+{int(self.y)}")
        root.update_idletasks()
        self.hwnd = user32.GetAncestor(c_void_p(root.winfo_id()), 2)  # GA_ROOT: Tk's top-level window.
        style = user32.GetWindowLongPtrW(self.hwnd, GWL_EXSTYLE)
        user32.SetWindowLongPtrW(self.hwnd, GWL_EXSTYLE, style | WS_EX_LAYERED | WS_EX_TOOLWINDOW)

        self.menu = tk.Menu(root, tearoff=0)
        self.menu.add_command(label="Saludar", command=lambda: self.start("wave"))
        self.menu.add_command(label="Saltar", command=lambda: self.start("jump"))
        self.menu.add_command(label="Salto doble", command=lambda: self.start("double_jump", 1.0))
        self.menu.add_command(label="Bailar", command=lambda: self.start("dance", 2.4))
        self.menu.add_command(label="Estirar los brazos", command=lambda: self.start("stretch", 1.5))
        self.menu.add_command(label="Tomar agua", command=lambda: self.start("drink"))
        self.menu.add_checkbutton(label="Quedarse quieto", variable=self.calm, command=self.rest)
        self.menu.add_separator()
        for value, label in MOVEMENT_LABELS.items():
            self.menu.add_radiobutton(label=label, variable=self.movement, value=value,
                                      command=self.configure_movement)
        self.menu.add_separator()
        settings_menu = tk.Menu(self.menu, tearoff=0)
        self.avatar_menu = tk.Menu(settings_menu, tearoff=0)
        for key in AVATARS:
            self.avatar_menu.add_radiobutton(variable=self.avatar_choice, value=key, command=self.change_avatar)
        settings_menu.add_cascade(label="Avatar", menu=self.avatar_menu)
        settings_menu.add_command(label="Cambiar nombre…", command=self.rename)
        self.menu.add_cascade(label="Ajustes", menu=settings_menu)
        self.menu.add_separator()
        self.menu.add_command(label="Abrir VITTA", command=lambda: webbrowser.open(VITTA_URL))
        self.menu.add_command(label="Resumen de hoy", command=self.show_diary_notice)
        self.menu.add_checkbutton(label="Avisos de comida · 15 min antes", variable=self.meal_reminders,
                                  command=self.save_preferences)
        water_menu = tk.Menu(self.menu, tearoff=0)
        water_menu.add_command(label="Mostrar aviso ahora", command=self.show_water_notice)
        water_menu.add_separator()
        for minutes in WATER_INTERVALS:
            water_menu.add_radiobutton(label=f"Cada {minutes} min" if minutes else "Desactivar",
                                       variable=self.water_minutes, value=minutes, command=self.configure_water)
        self.menu.add_cascade(label="Avisos de agua · 9:00 a 21:00", menu=water_menu)
        message_menu = tk.Menu(self.menu, tearoff=0)
        for kind, label in (("recommendation", "Recomendación"), ("tip", "Consejo"), ("motivation", "Motivación")):
            message_menu.add_command(label=f"{label} ahora", command=lambda kind=kind: self.show_message(kind))
        message_menu.add_separator()
        for minutes in MESSAGE_INTERVALS:
            message_menu.add_radiobutton(label=f"Cada {minutes} min" if minutes else "Desactivar",
                                         variable=self.message_minutes, value=minutes, command=self.configure_messages)
        self.menu.add_cascade(label="Recomendaciones y motivación · 9:00 a 21:00", menu=message_menu)
        self.menu.add_checkbutton(label="Iniciar con Windows", variable=self.at_startup, command=self.toggle_startup)
        self.menu.add_separator()
        self.menu.add_command(command=self.restart)
        self.menu.add_command(command=self.close)
        self.show_names()
        root.bind("<ButtonPress-1>", self.on_press)
        root.bind("<B1-Motion>", self.on_drag)
        root.bind("<ButtonRelease-1>", self.on_release)
        root.bind("<Double-Button-1>", lambda event: self.start("wave"))
        root.bind("<Button-3>", self.on_menu)
        self.draw(self.frames.animations["idle"][0])
        self.tick()

    # -------------------------------------------------------------- Avatar and name

    @property
    def name(self):
        return self.name_of(self.avatar)

    def name_of(self, avatar):
        return self.names.get(avatar) or AVATARS[avatar].name

    def show_names(self):
        for position, key in enumerate(AVATARS):
            self.avatar_menu.entryconfigure(position, label=self.name_of(key))
        last = self.menu.index("end")
        self.menu.entryconfigure(last - 1, label=f"Reiniciar a {self.name}")
        self.menu.entryconfigure(last, label=f"Cerrar a {self.name}")
        self.root.title(self.name)

    def change_avatar(self):
        previous, previous_sets, feet = self.avatar, self.frame_sets, self.y + self.frames.feet
        self.avatar, self.frame_sets = self.avatar_choice.get(), {}
        try:
            self.frames = self.frames_for(self.dpi)
        except OSError as error:
            self.avatar, self.frame_sets = previous, previous_sets
            self.avatar_choice.set(previous)
            messagebox.showerror(APP_NAME, f"No se pudo cambiar el avatar.\n{error}")
            return
        self.y = feet - self.frames.feet
        self.shown = None
        self.draw(self.frames.animations["idle"][0])
        for frames in previous_sets.values():
            frames.release()
        self.show_names()
        self.save_preferences()
        self.greet()

    def rename(self):
        answer = simpledialog.askstring(APP_NAME, f"¿Cómo se llama? (hasta {NAME_MAX} letras)\n"
                                                  "Déjalo vacío para volver al nombre original.",
                                        initialvalue=self.name, parent=self.root)
        if answer is None:
            return
        name = clean_name(answer)
        if name and name != AVATARS[self.avatar].name:
            self.names[self.avatar] = name
        else:
            self.names.pop(self.avatar, None)
        self.show_names()
        self.save_preferences()
        self.greet()

    def greet(self):
        if self.hidden:
            return
        self.show_notice("greeting", f"¡Hola! Soy {self.name}.")
        if self.mode not in {"drag", "fall", "jump", "double_jump"}:
            self.start("wave")

    # -------------------------------------------------------------- Ground and screen

    def frames_for(self, dpi):
        if dpi not in self.frame_sets:
            self.frame_sets[dpi] = Frames(AVATARS[self.avatar].sheet, round(HEIGHT_PT * dpi / 96))
        return self.frame_sets[dpi]

    def follow_screen(self):
        """Use the taskbar, edges and scale of the screen the pet is on."""
        self.area, dpi = screen_at(self.x + self.w / 2, self.y + self.h / 2)
        if self.mode == "drag":
            return
        fixed = self.movement.get() != "free"
        if dpi != self.dpi:
            feet_x, feet_y = self.x + self.w / 2, self.y + self.frames.feet
            self.dpi, self.zoom = dpi, dpi / 96
            self.frames = self.frames_for(dpi)
            self.w, self.h = self.frames.width, self.frames.height
            self.x, self.y = feet_x - self.w / 2, feet_y - self.frames.feet
            self.shown = None
        elif not fixed:
            return
        low, high = self.limits()
        if fixed:
            self.x = min(high, max(low, self.x))
            if self.mode not in {"jump", "double_jump", "dance", "fall"}:
                self.y = self.floor()
        if self.mode == "walk":
            self.target = min(high, max(low, self.target))

    def floor(self):
        return self.area.bottom - 1 - self.frames.feet

    def limits(self):
        low, high = self.area.left, max(self.area.left, self.area.right - self.w)
        side = self.movement.get()
        if side == "left":
            high = min(high, low + round(SIDE_WALK_RANGE_PT * self.zoom))
        elif side == "right":
            low = max(low, high - round(SIDE_WALK_RANGE_PT * self.zoom))
        return low, high

    def watch_screen(self):
        """Keeps the pet over other windows, and out of the way of a full-screen window."""
        foreground = user32.GetForegroundWindow()
        full = False
        if foreground and foreground != self.hwnd:
            name = ctypes.create_unicode_buffer(64)
            user32.GetClassNameW(foreground, name, 64)
            if name.value not in {"Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd"}:
                rect, info = RECT(), MONITORINFO(ctypes.sizeof(MONITORINFO))
                user32.GetWindowRect(foreground, byref(rect))
                user32.GetMonitorInfoW(user32.MonitorFromWindow(foreground, 2), byref(info))
                monitor = info.rcMonitor
                full = (rect.left, rect.top, rect.right, rect.bottom) == (monitor.left, monitor.top, monitor.right, monitor.bottom)
        if full != self.hidden:
            self.hidden = full
            user32.ShowWindow(self.hwnd, 0 if full else 4)  # SW_HIDE or SW_SHOWNOACTIVATE.
            if full:
                self.dismiss_notice()
        if not full:
            user32.SetWindowPos(self.hwnd, HWND_TOPMOST, 0, 0, 0, 0, SWP_KEEP)

    # -------------------------------------------------------------- Behaviour

    def start(self, mode, seconds=None):
        now = time.monotonic()
        self.mode, self.started = mode, now
        self.until = now + (seconds if seconds is not None else 0)
        if mode == "walk":
            low, high = self.limits()
            min_distance = 120 * self.zoom if self.movement.get() == "free" else (high - low) / 2
            options = [x for x in (random.uniform(low, high) for _ in range(6)) if abs(x - self.x) > min_distance]
            self.target = options[0] if options else (low if self.x - low > high - self.x else high)
            self.play("right" if self.target > self.x else "left")
        elif mode == "jump":
            self.hop_from = self.y if self.press is None else self.floor()
            self.play("jump")
            self.until = now + 0.5
        elif mode == "wave":
            self.play("wave")
            self.until = now + 1.2
        elif mode == "review":
            self.play("review")
            self.until = now + 2.5
        elif mode in {"dance", "double_jump", "stretch"}:
            self.motion_origin = self.x
            self.play({"dance": "dance", "double_jump": "jump", "stretch": "work"}[mode])
        elif mode == "drink":
            self.play("drink")
            self.until = now + 1.5
        elif mode == "sleep":
            self.until = float("inf")
        elif mode == "fall":
            self.fall_speed = 0.0
            self.play("nervous")
        else:
            self.play("idle")

    def rest(self):
        self.start("rest", random.uniform(3, 8))

    def play(self, animation):
        if animation != self.animation:
            self.animation, self.frame, self.frame_time = animation, 0, time.monotonic()

    def next_mode(self):
        if time.monotonic() - self.last_contact > 240:
            self.start("sleep")
            return
        choice = random.random()
        if choice < 0.45 and not self.calm.get():
            self.start("walk")
        elif choice < 0.6:
            self.start("review")
        elif choice < 0.68:
            self.start("wave")
        elif choice < 0.77 and not self.calm.get():
            self.start("dance", 2.4)
        elif choice < 0.86:
            self.start("stretch", 1.5)
        else:
            self.rest()

    def tick(self):
        now = time.monotonic()
        step = min(0.1, now - self.last_tick)
        self.last_tick = now
        self.follow_screen()
        if now - self.last_check > 1.5:
            self.last_check = now
            self.watch_screen()
            self.check_notices(now)
        mouse_x, mouse_y = cursor()
        center_x, center_y = self.x + self.w / 2, self.y + self.h * 0.35
        near = math.hypot(mouse_x - center_x, mouse_y - center_y) < 260 * self.zoom
        image = None

        if self.mode == "drag":
            self.x, self.y = mouse_x - self.drag_offset[0], mouse_y - self.drag_offset[1]
            self.play("nervous")
        elif self.mode == "fall":
            ground = self.floor()
            self.fall_speed += 2600 * self.zoom * step
            self.y = min(ground, self.y + self.fall_speed * step)
            if self.y >= ground:
                self.start("jump")
        elif self.mode == "walk":
            distance = self.target - self.x
            move = WALK_SPEED_PT * self.zoom * step
            if abs(distance) <= move:
                self.x = self.target
                self.rest()
            else:
                self.x += math.copysign(move, distance)
        elif self.mode == "jump":
            progress = min(1.0, (now - self.started) / 0.5)
            ground = self.floor()
            self.y = ground - 38 * self.zoom * math.sin(math.pi * progress) - (ground - self.hop_from) * (1 - progress)
            if progress >= 1:
                self.y = ground
                self.start("wave")
        elif self.mode in {"double_jump", "dance", "stretch"}:
            duration = self.until - self.started
            phase = min(1, (now - self.started) / duration)
            self.y = self.floor()
            if self.mode == "double_jump":
                self.y -= 33 * self.zoom * abs(math.sin(2 * math.pi * phase))
            elif self.mode == "dance":
                low, high = self.limits()
                self.x = min(high, max(low, self.motion_origin + 22 * self.zoom * math.sin(4 * math.pi * phase)))
                self.y -= 8 * self.zoom * abs(math.sin(8 * math.pi * phase))
            if phase >= 1:
                self.rest()
        elif self.mode == "sleep":
            if near:
                self.last_contact = now
                self.start("wave")
            else:
                image = self.frames.animations["idle"][3]  # Eyes closed.
        elif now >= self.until:
            self.next_mode()

        if self.mode == "rest" and near:
            angle = math.degrees(math.atan2(mouse_x - center_x, center_y - mouse_y)) % 360
            image = self.frames.looks[round(angle * len(LOOKS) / 360) % len(LOOKS)]
        if image is None:
            sequence, milliseconds = ANIMATIONS[self.animation]
            if (now - self.frame_time) * 1000 >= milliseconds:
                self.frame = (self.frame + 1) % len(sequence)
                self.frame_time = now
            image = self.frames.animations[self.animation][self.frame]
        self.draw(image)
        if self.notice is not None:
            self.notice.follow(self)
        self.root.after(30, self.tick)

    def draw(self, bitmap):
        position = (int(self.x), int(self.y))
        if self.shown == (bitmap, position):
            return
        self.shown = (bitmap, position)
        previous = gdi32.SelectObject(self.memory_dc, bitmap)
        user32.UpdateLayeredWindow(self.hwnd, self.screen_dc, byref(POINT(*position)), byref(SIZE(self.w, self.h)),
                                   self.memory_dc, byref(POINT(0, 0)), 0, byref(self.blend), 2)  # ULW_ALPHA
        gdi32.SelectObject(self.memory_dc, previous)

    # -------------------------------------------------------------- Mouse

    def on_press(self, event):
        mouse_x, mouse_y = cursor()
        self.press = (mouse_x, mouse_y)
        self.drag_offset = (mouse_x - self.x, mouse_y - self.y)
        self.last_contact = time.monotonic()

    def on_drag(self, event):
        if self.movement.get() != "free":
            return
        if self.press and self.mode != "drag" and math.hypot(*(a - b for a, b in zip(cursor(), self.press))) > 5:
            self.start("drag")

    def on_release(self, event):
        dragged = self.mode == "drag"
        self.press = None
        if dragged:
            self.start("fall")
        elif self.mode not in {"jump", "fall"}:
            self.start("jump")

    def on_menu(self, event):
        self.last_contact = time.monotonic()
        x, y = cursor()
        try:
            self.menu.tk_popup(x, y)
        finally:
            self.menu.grab_release()

    def configure_movement(self):
        side = self.movement.get()
        if side != "free":
            low, high = self.limits()
            self.x = float(low if side == "left" else high)
            self.y = float(self.floor())
            self.rest()
        self.save_preferences()

    def save_preferences(self):
        preferences = {"water_minutes": self.water_minutes.get(), "movement": self.movement.get(),
                       "meal_reminders": self.meal_reminders.get(),
                       "message_minutes": self.message_minutes.get(),
                       "avatar": self.avatar, "names": self.names}
        try:
            PREFERENCES.parent.mkdir(parents=True, exist_ok=True)
            temporary = PREFERENCES.with_suffix(".tmp")
            temporary.write_text(json.dumps(preferences), encoding="utf-8")
            temporary.replace(PREFERENCES)
        except OSError:
            messagebox.showwarning(APP_NAME, "Los cambios se aplicarán durante esta sesión.")

    def configure_water(self):
        self.next_water = time.monotonic() + self.water_minutes.get() * 60
        if self.notice_kind == "water":
            self.dismiss_notice()
        self.save_preferences()

    def configure_messages(self):
        self.next_message = time.monotonic() + self.message_minutes.get() * 60
        if self.notice_kind == "message":
            self.dismiss_notice()
        self.save_preferences()

    def dismiss_notice(self):
        if self.notice_timer is not None:
            self.root.after_cancel(self.notice_timer)
            self.notice_timer = None
        if self.notice is not None:
            self.notice.destroy()
            self.notice = None
            self.notice_kind = None

    def postpone_water(self):
        self.next_water = time.monotonic() + 10 * 60
        self.dismiss_notice()

    def expire_notice(self):
        self.notice_timer = None
        self.dismiss_notice()

    def check_notices(self, now):
        if self.hidden or self.notice is not None:
            return
        hour = time.localtime().tm_hour
        if water_notice_due(self.water_minutes.get(), now, self.next_water, hour, self.hidden):
            self.show_water_notice()
            return
        if self.meal_reminders.get() and now >= self.next_diary_check:
            self.next_diary_check = now + 30
            self.show_diary_notice(automatic=True)
        if (self.notice is None and self.message_minutes.get() and now >= self.next_message
                and hour in DAYTIME_NOTICE_HOURS):
            self.show_message()

    def show_notice(self, kind, title, details="", action=None):
        self.dismiss_notice()
        self.notice = SpeechBubble(self, title, details, action, AVATARS[self.avatar].palette)
        self.notice_kind = kind
        # Any bubble restarts the wait, so a message never comes right after another notice.
        self.next_message = time.monotonic() + self.message_minutes.get() * 60
        self.notice_timer = self.root.after(20000, self.expire_notice)

    def show_diary_notice(self, automatic=False):
        if self.hidden:
            return
        now = datetime.now().replace(second=0, microsecond=0)
        summary = load_daily_summary(VITTA_STATE, now)
        if summary is None:
            if not automatic:
                self.show_notice("diary", "Resumen de hoy", "Abre VITTA para sincronizar el diario y el menú.")
            return

        meal = summary.next_meal
        due = meal is not None and timedelta(0) <= meal.time - now <= MEAL_NOTICE_LEAD
        if automatic and (not due or self.shown_meal_times.get(meal.label) == meal.time):
            return
        if due:
            self.shown_meal_times[meal.label] = meal.time
        remaining = max(0, summary.remaining_kcal)
        excess = f" ({abs(summary.remaining_kcal)} kcal sobre la meta)" if summary.remaining_kcal < 0 else ""
        next_time = f"Próxima comida: {meal.time:%H:%M} · {meal.label}" if meal else "Hoy no quedan comidas pendientes."
        self.show_notice("diary", "Resumen de hoy",
                         f"Máximo diario: {summary.target_kcal} kcal\nKcal restantes: {remaining} kcal{excess}\n{next_time}")
        if self.mode not in {"drag", "fall", "jump", "double_jump"}:
            self.start("review")

    def show_water_notice(self):
        if self.hidden:
            return
        self.next_water = time.monotonic() + self.water_minutes.get() * 60
        self.show_notice("water", "¡Hora de tomar agua!",
                         action=("En 10 min", self.postpone_water) if self.water_minutes.get() else None)
        if self.mode not in {"drag", "fall", "jump", "double_jump"}:
            self.start("drink")

    def messages_of(self, kind):
        now = datetime.now()
        if kind == "recommendation":
            return load_recommendations(VITTA_STATE, now)
        if kind == "tip":
            return [tip._replace(title=f"Consejo de {self.name}") for tip in load_tips(VITTA_STATE, now)]
        return [Message(text, self.name, text) for text in MOTIVATION_MESSAGES]

    def show_message(self, kind=None):
        """Shows the next bubble, or one of the kind chosen in the menu."""
        if self.hidden:
            return
        kind = kind or next(self.message_kinds)
        # Without a diary there are no recommendations, and at night there may be no tips.
        options = self.messages_of(kind) or self.messages_of("tip") or self.messages_of("motivation")
        message = least_shown(options, self.shown_messages)
        self.show_notice("message", message.title, message.text, action=("Otra", self.show_message))
        if self.mode in {"rest", "sleep"}:
            self.start("review" if kind == "recommendation" else "wave")

    # -------------------------------------------------------------- Start with Windows

    @staticmethod
    def starts_with_windows():
        try:
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER, RUN_KEY) as key:
                winreg.QueryValueEx(key, RUN_NAME)
                return True
        except OSError:
            return False

    def toggle_startup(self):
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, RUN_KEY, 0, winreg.KEY_SET_VALUE) as key:
            if self.at_startup.get():
                winreg.SetValueEx(key, RUN_NAME, 0, winreg.REG_SZ, f'"{pythonw()}" "{Path(__file__).resolve()}"')
            else:
                try:
                    winreg.DeleteValue(key, RUN_NAME)
                except FileNotFoundError:
                    pass

    def restart(self):
        self.restart_requested = True
        self.close()

    def close(self):
        self.dismiss_notice()
        gdi32.DeleteDC(self.memory_dc)
        user32.ReleaseDC(None, self.screen_dc)
        for frames in self.frame_sets.values():
            frames.release()
        self.root.destroy()


def main():
    # One pet at a time: a second start does nothing.
    mutex = kernel32.CreateMutexW(None, False, MUTEX_NAME)
    mutex_error = ctypes.get_last_error()
    try:
        if not mutex:
            raise ctypes.WinError(mutex_error)
        if mutex_error == 183:  # ERROR_ALREADY_EXISTS
            return
        global SYSTEM_DPI
        SYSTEM_DPI = enable_dpi_awareness()
        root = tk.Tk()
        pet = Pet(root)
        root.mainloop()
    except Exception:
        LOG.parent.mkdir(parents=True, exist_ok=True)
        LOG.write_text(traceback.format_exc(), encoding="utf-8")
        messagebox.showerror(APP_NAME, f"La mascota no pudo iniciar. Detalle en:\n{LOG}")
        return
    finally:
        if mutex:
            kernel32.CloseHandle(mutex)

    if pet.restart_requested:
        try:
            subprocess.Popen([str(pythonw()), str(Path(__file__).resolve())])
        except OSError as error:
            messagebox.showerror(APP_NAME, f"No se pudo reiniciar a la mascota.\n{error}")


if __name__ == "__main__":
    main()
