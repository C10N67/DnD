@echo off
title Mesa
cd /d "%~dp0"
if not exist "servidor\acceso.js" goto sinextraer
if exist "node\node.exe" set "PATH=%~dp0node;%PATH%"
where node >nul 2>nul
if errorlevel 1 goto sinnode

node servidor\acceso.js %* || pause
exit /b

:sinextraer
echo.
echo  Extrae primero la carpeta: clic derecho en el ZIP y Extraer todo.
echo  Despues abre este archivo desde la carpeta extraida.
echo.
pause
exit /b 1

:sinnode
echo.
echo  Mesa necesita Node.js para arrancar.
echo  Instalalo desde https://nodejs.org (opcion LTS) y vuelve a abrir este archivo.
echo.
pause
exit /b 1
