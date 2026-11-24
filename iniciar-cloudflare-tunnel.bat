@echo off
chcp 65001 > nul
title Cloudflare Tunnel - LivreFood
color 0b

echo ========================================================
echo   🚀 INICIANDO CLOUDFLARE TUNNEL - LIVREFOOD
echo ========================================================
echo.
echo Conectando sua porta local (localhost:3000) aos data centers
echo globais da Cloudflare com criptografia SSL HTTPS...
echo.

if not exist "%~dp0tools\cloudflared.exe" (
    echo [ERRO] cloudflared.exe não encontrado na pasta tools!
    pause
    exit /b
)

"%~dp0tools\cloudflared.exe" tunnel --url http://localhost:3000
pause
