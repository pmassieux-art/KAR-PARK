@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 22.13 ou plus recent est necessaire.
  pause
  exit /b 1
)
if not exist "node_modules\tesseract.js\package.json" (
  echo Installation des composants de lecture PDF et OCR...
  call npm ci --omit=dev --ignore-scripts
  if errorlevel 1 (
    echo Installation impossible. Verifiez votre connexion Internet.
    pause
    exit /b 1
  )
)
node LANCER.mjs %*
if errorlevel 1 pause
