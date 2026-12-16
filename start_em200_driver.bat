@echo off
title Erba EM200 Online LIMS Driver (Port 12377)
cd /d "%~dp0"
echo ======================================================
echo   Starting Erba EM200 Online LIMS Driver (Port 12377)
echo ======================================================
python backend\scripts\em200_astm_bridge.py
pause
