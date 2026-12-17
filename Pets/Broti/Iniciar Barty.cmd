@echo off
rem Abre a Barty en el escritorio, sin ventana de consola.
where pyw >nul 2>nul && (start "" pyw "%~dp0broti_escritorio.pyw" & exit /b)
start "" pythonw "%~dp0broti_escritorio.pyw"
