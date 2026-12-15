@echo off
cd /d "%~dp0"
title KAR-PARK - Publication sur GitHub
where git >nul 2>nul
if errorlevel 1 (
  echo Git n'est pas installe sur ce poste.
  echo Installez-le avec la commande : winget install --id Git.Git -e
  echo puis relancez PUBLIER-GITHUB.cmd
  pause
  exit /b 1
)
rem Git refuse un dossier cree par un autre compte : on declare ce dossier comme sur (lui seul).
set "KP_DIR=%CD:\=/%"
git config --global --get-all safe.directory 2>nul | findstr /x /c:"%KP_DIR%" >nul || git config --global --add safe.directory "%KP_DIR%"
if not exist .git git init -b main
git remote get-url origin >nul 2>nul || git remote add origin https://github.com/pmassieux-art/KAR-PARK.git
git remote set-url origin https://github.com/pmassieux-art/KAR-PARK.git
git config core.autocrlf true
git config user.name >nul 2>nul || git config user.name "Paul-Henri Massieux"
git config user.email >nul 2>nul || git config user.email "pmassieux-art@users.noreply.github.com"
git add -A
if errorlevel 1 (
  echo Git n'a pas pu preparer les fichiers. Fermez les autres fenetres Git puis relancez.
  pause
  exit /b 1
)
node verifier-publication.mjs
if errorlevel 1 (
  pause
  exit /b 1
)
git diff --cached --quiet || git commit -m "KAR-PARK : mise a jour"
echo.
echo Envoi vers github.com/pmassieux-art/KAR-PARK (une fenetre de connexion GitHub peut s'ouvrir)...
git push -u origin main
if errorlevel 1 (
  echo.
  echo Echec de l'envoi. Verifiez que le depot prive pmassieux-art/KAR-PARK existe et qu'il est vide.
  pause
  exit /b 1
)
echo.
echo Publication terminee. Vercel redeploie automatiquement KAR-PARK.
pause
