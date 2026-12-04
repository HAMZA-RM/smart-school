@echo off
setlocal
set "PROJECT_BACKEND=%~dp0backend"
set "FLASK_EXE=%~dp0backend\.venv\Scripts\flask.exe"
set "HEALTH_URL=http://127.0.0.1:5000/health"

if not exist "%FLASK_EXE%" (
  echo Flask n'est pas installe dans ce projet.
  echo Ouvre le dossier backend et installe les dependances avec : python -m pip install -r requirements.txt
  pause
  exit /b 1
)

rem Reuse a running Smart School server; otherwise launch it.
curl.exe --silent --fail "%HEALTH_URL%" >nul 2>&1
if errorlevel 1 (
  start "Smart School - Serveur Flask" /D "%PROJECT_BACKEND%" "%FLASK_EXE%" --app app run --host 0.0.0.0 --port 5000
)

rem Wait for Flask startup and its database migration before opening the browser.
for /l %%i in (1,1,30) do (
  curl.exe --silent --fail "%HEALTH_URL%" >nul 2>&1
  if not errorlevel 1 goto server_ready
  timeout /t 1 /nobreak >nul
)

echo Smart School ne repond pas sur le port 5000.
echo Verifie la fenetre Serveur Flask et regarde si le port est deja utilise.
pause
exit /b 1

:server_ready
start "" "http://127.0.0.1:5000/pages/auth.html?mode=register"
endlocal
