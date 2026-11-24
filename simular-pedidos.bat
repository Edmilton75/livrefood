@echo off
title Simulador de Usuarios e Entregas - Delivery SaaS
cd /d "%~dp0"
echo ========================================================
echo    INICIANDO SIMULADOR MULTI-USUARIO (AGENTE DE TESTES)
echo ========================================================
echo.
node server/simulator.js
pause
