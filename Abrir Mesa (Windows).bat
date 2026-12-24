@echo off
title Mesa
cd /d "%~dp0"
if exist "node\node.exe" set "PATH=%~dp0node;%PATH%"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Mesa necesita Node.js para arrancar.
  echo  Instalalo desde https://nodejs.org ^(opcion LTS, siguiente-siguiente-terminar^)
  echo  y vuelve a hacer doble clic en este archivo.
  echo.
  pause
  exit /b
)

echo  Abriendo Mesa. No cierres esta ventana mientras juegas.
start "" http://localhost:8080
rem Todo en una linea: Windows lee este archivo sobre la marcha y al actualizar cambia
node server.js & pause & exit /b
