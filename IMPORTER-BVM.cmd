@echo off
cd /d "%~dp0"
echo Import du parc BVM et roulottes de chantier (export blgCloud du 15/12/2026).
echo Le service DRON Flotte va etre arrete, la base sauvegardee, puis le service relance.
echo Fermez la page DRON Flotte dans votre navigateur avant de continuer.
pause
node import-bvm.mjs IMPORT-BVM-2026-12-15.json --apply --stop-service
if errorlevel 1 (
  echo L'import n'a pas abouti. Aucune donnee n'a ete modifiee.
  pause
  exit /b 1
)
node LANCER.mjs
pause
