@echo off
chcp 65001 > nul
title Cloudflare Tunnel - LivreFood
color 0b
cd /d "%~dp0"

echo ========================================================
echo   🚀 INICIANDO CLOUDFLARE TUNNEL - LIVREFOOD
echo ========================================================
echo.

if not exist "%~dp0tools\cloudflared.exe" (
    echo [ERRO] cloudflared.exe nao encontrado na pasta tools!
    pause
    exit /b 1
)

set "CF_TOKEN="
if exist "%~dp0.env" (
    for /f "usebackq tokens=1,* delims==" %%A in ("%~dp0.env") do (
        if "%%A"=="CLOUDFLARE_TUNNEL_TOKEN" set "CF_TOKEN=%%B"
    )
)

if not "%CF_TOKEN%"=="" (
    echo Conectando tunel definitivo com dominio proprio via CLOUDFLARE_TUNNEL_TOKEN...
    echo.
    "%~dp0tools\cloudflared.exe" tunnel --no-autoupdate run --token "%CF_TOKEN%"
) else (
    echo Conectando Quick Tunnel temporario para http://localhost:3000...
    echo (Para usar seu dominio fixo, preencha CLOUDFLARE_TUNNEL_TOKEN no arquivo .env)
    echo.
    "%~dp0tools\cloudflared.exe" tunnel --no-autoupdate --url http://localhost:3000
)
pause
