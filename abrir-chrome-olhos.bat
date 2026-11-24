@echo off
title Conectar Chrome ao Agente (Depuracao Remota)
echo ========================================================
echo    INICIANDO CHROME COM SUPORTE A VISAO DO AGENTE
echo ========================================================
echo.
start "" "C:\Program Files\Google\Chrome\Application\chrome.exe" --remote-debugging-port=9222 --user-data-dir="%USERPROFILE%\.chrome-debug" http://localhost:3000/loja/bella-italia/kds
echo Chrome aberto na porta 9222 com o painel KDS!
echo Pode voltar para a conversa com o agente.
timeout /t 3 >nul
