@echo off
chcp 65001 > nul
title Servidor LivreFood - Delivery SaaS
cd /d "%~dp0"
echo ========================================================
echo    INICIANDO SERVIDOR CENTRAL LIVREFOOD
echo ========================================================
echo.
if not exist "%~dp0dist\customer-pwa.html" (
    echo [INFO] Compilando frontends de producao (npm run build)...
    call npm run build
)
node server/index.js
pause
