@echo off
title Mesa - por internet
cd /d "%~dp0"
if exist "node\node.exe" set "PATH=%~dp0node;%PATH%"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Mesa necesita Node.js para arrancar.
  echo  Instalalo desde https://nodejs.org ^(opcion LTS^) y vuelve a abrir este archivo.
  echo.
  pause
  exit /b
)

rem Para jugar por internet hace falta cloudflared (gratis, de Cloudflare)
where cloudflared >nul 2>nul
if errorlevel 1 if not exist "%~dp0cloudflared.exe" (
  echo.
  echo  Para jugar por internet falta un programa gratuito: cloudflared.
  where winget >nul 2>nul
  if errorlevel 1 (
    echo  Descargalo de https://github.com/cloudflare/cloudflared/releases
    echo  ^(cloudflared-windows-amd64.exe^), renombralo a cloudflared.exe
    echo  y dejalo en esta carpeta. Luego vuelve a abrir este archivo.
    echo.
    pause
    exit /b
  )
  choice /c SN /m "  Instalarlo ahora"
  if errorlevel 2 exit /b
  winget install --id Cloudflare.cloudflared -e --accept-source-agreements --accept-package-agreements
  echo.
  echo  Listo. Cierra esta ventana y vuelve a abrir este archivo.
  echo.
  pause
  exit /b
)

echo  Abriendo Mesa para jugar por internet. No cierres esta ventana mientras jugais.
start "" http://localhost:8080
rem Todo en una linea: Windows lee este archivo sobre la marcha y al actualizar cambia
node server.js --internet & pause & exit /b
