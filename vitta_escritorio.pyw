"""Windows launcher for VITTA and its desktop pet."""

import http.client
import os
import subprocess
import sys
import threading
import tkinter as tk
import webbrowser
from pathlib import Path
from tkinter import messagebox, ttk

from vitta_server import PORT, ROOT, VittaHandler, VittaServer


class DesktopHandler(VittaHandler):
    def log_message(self, format, *args):
        # pythonw starts without a console or a stderr stream.
        if sys.stderr is not None:
            super().log_message(format, *args)


def vitta_is_running(port):
    connection = http.client.HTTPConnection("127.0.0.1", port, timeout=2)
    try:
        connection.request("GET", "/")
        with connection.getresponse() as response:
            return response.status == 200 and b"<title>VITTA" in response.read(4096)
    except (OSError, http.client.HTTPException):
        return False
    finally:
        connection.close()


def main(open_on_start=True):
    root = tk.Tk()
    root.withdraw()
    try:
        server = VittaServer(PORT, DesktopHandler)
    except OSError as error:
        if not vitta_is_running(PORT):
            messagebox.showerror("VITTA", f"No se pudo iniciar VITTA en el puerto {PORT}.\n{error}", parent=root)
            root.destroy()
            return
        server = None

    port = server.server_port if server else PORT
    url = f"http://127.0.0.1:{port}/"

    def open_vitta():
        if not webbrowser.open(url):
            messagebox.showinfo("VITTA", f"Abre esta dirección en tu navegador.\n\n{url}", parent=root)

    def open_pet():
        pythonw = Path(sys.executable).with_name("pythonw.exe")
        pet = ROOT / "Pets" / "Broti" / "broti_escritorio.pyw"
        try:
            subprocess.Popen([str(pythonw), str(pet)], cwd=ROOT, env={**os.environ, "VITTA_PORT": str(port)})
        except OSError as error:
            messagebox.showerror("VITTA", f"No se pudo abrir la mascota.\n{error}", parent=root)

    root.title("VITTA")
    root.resizable(False, False)
    panel = ttk.Frame(root, padding=20)
    panel.grid(sticky="nsew")
    ttk.Label(panel, text="VITTA", font=("Segoe UI", 18, "bold")).grid(sticky="w")
    ttk.Label(panel, text=url).grid(sticky="w", pady=(0, 12))
    ttk.Button(panel, text="Abrir VITTA", command=open_vitta).grid(sticky="ew", pady=3)
    ttk.Button(panel, text="Mostrar mascota", command=open_pet).grid(sticky="ew", pady=3)
    ttk.Button(panel, text="Cerrar VITTA" if server else "Cerrar ventana", command=root.destroy).grid(sticky="ew", pady=3)

    if server:
        threading.Thread(target=server.serve_forever, kwargs={"poll_interval": 0.2}, daemon=True).start()
    try:
        root.deiconify()
        if open_on_start:
            root.after_idle(open_vitta)
        root.mainloop()
    finally:
        if server:
            server.shutdown()
            server.server_close()


if __name__ == "__main__":
    main(open_on_start="--no-browser" not in sys.argv[1:])
