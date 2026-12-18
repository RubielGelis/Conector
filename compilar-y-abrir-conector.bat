@echo off
chcp 65001 >nul
title Conector - Compilar y Ejecutar

echo ==================================================
echo   CONECTOR - Compilacion y Ejecucion Automatica
echo ==================================================
echo.

cd /d "%~dp0"

IF NOT EXIST package.json (
    echo [ERROR] No se encontro package.json en %CD%
    pause
    exit /b 1
)

echo [1/5] Generando cliente de Prisma y sincronizando esquema BD...
call npx prisma generate
IF %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Fallo npx prisma generate
    pause
    exit /b 1
)
call npx prisma db push --skip-generate
IF %ERRORLEVEL% NEQ 0 (
    echo [ADVERTENCIA] No se pudo ejecutar prisma db push automaticamente. Verifica la conexion a PostgreSQL.
)

echo.
echo [2/5] Limpiando cache previa (.next)...
IF EXIST ".next" (
    rmdir /s /q ".next"
)

echo.
echo [3/5] Compilando proyecto Next.js...
call npx next build --webpack
IF %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Fallo la compilacion del proyecto.
    pause
    exit /b 1
)

echo.
echo [4/5] Iniciando servidor en http://localhost:2000 ...
echo       El navegador se abrira automaticamente en unos segundos.
echo       (Presiona Ctrl+C en esta ventana para detener el servidor)
echo.

start "" /b cmd /c "timeout /t 4 /nobreak >nul & start "" "http://localhost:2000""

call npm run start

pause
