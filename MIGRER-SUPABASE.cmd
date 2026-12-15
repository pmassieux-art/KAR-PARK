@echo off
cd /d "%~dp0"
title KAR-PARK - Copie des donnees vers Supabase
echo ============================================================
echo  KAR-PARK : copie complete de la base locale vers Supabase
echo ============================================================
echo.
echo 1. Arret du service local pour une copie coherente...
node arreter-service.mjs
echo.
echo 2. Copie (une sauvegarde locale est faite avant) :
node --no-warnings migrer-supabase.mjs
echo.
echo Pour relancer KAR-PARK en local : REDEMARRER.cmd
pause
