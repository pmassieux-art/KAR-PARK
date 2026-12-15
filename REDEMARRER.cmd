@echo off
cd /d "%~dp0"
echo Redemarrage de DRON Flotte (KAR-PARK) pour appliquer la nouvelle presentation...
node arreter-service.mjs
node LANCER.mjs
if errorlevel 1 pause
