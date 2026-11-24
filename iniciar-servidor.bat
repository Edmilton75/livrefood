@echo off
title Servidor Delivery SaaS Multi-Tenant
cd /d "%~dp0"
echo ========================================================
echo    INICIANDO SERVIDOR CENTRAL DE DELIVERY SAAS
echo ========================================================
echo.
node server/index.js
pause
