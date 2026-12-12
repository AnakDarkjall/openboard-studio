@echo off
setlocal EnableExtensions
title OpenBoard Studio Launcher
cd /d "%~dp0"

echo.
echo  =============================================
echo    OpenBoard Studio - 1-Click Desktop Launcher
echo  =============================================
echo.

where node >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Node.js tidak ditemukan di PATH.
    echo Silakan install Node.js 20+ dari https://nodejs.org
    pause
    exit /b 1
)

if not exist "node_modules" (
    echo [INFO] Menyiapkan dependensi pertama kali ^(npm install^)...
    call npm install
    if errorlevel 1 (
        echo [ERROR] Gagal menjalankan npm install.
        pause
        exit /b 1
    )
)

:: 1. Start Backend Server (port 4000) if not already listening
powershell -NoProfile -Command "try { $c = New-Object System.Net.Sockets.TcpClient('localhost', 4000); $c.Close(); exit 0 } catch { exit 1 }" >nul 2>&1
if errorlevel 1 (
    echo [1/3] Menyalakan Backend Server ^(http://localhost:4000^)...
    start "OpenBoard Studio - Backend" /min cmd /k "cd /d ""%~dp0"" && npm run dev:server"
) else (
    echo [1/3] Backend Server sudah aktif di port 4000.
)

:: 2. Start Frontend Server (port 5173) if not already listening
powershell -NoProfile -Command "try { $c = New-Object System.Net.Sockets.TcpClient('localhost', 5173); $c.Close(); exit 0 } catch { exit 1 }" >nul 2>&1
if errorlevel 1 (
    echo [2/3] Menyalakan Frontend Whiteboard ^(http://localhost:5173^)...
    start "OpenBoard Studio - Frontend" /min cmd /k "cd /d ""%~dp0"" && npm run dev"
) else (
    echo [2/3] Frontend Whiteboard sudah aktif di port 5173.
)

:: 3. Wait until both servers are ready (max ~25 seconds)
echo [3/3] Menunggu aplikasi siap...
set /a WAIT_COUNT=0
:wait_loop
powershell -NoProfile -Command "try { $a = New-Object System.Net.Sockets.TcpClient('localhost', 4000); $a.Close(); $b = New-Object System.Net.Sockets.TcpClient('localhost', 5173); $b.Close(); exit 0 } catch { exit 1 }" >nul 2>&1
if not errorlevel 1 goto ready
set /a WAIT_COUNT+=1
if %WAIT_COUNT% GEQ 25 goto ready
timeout /t 1 /nobreak >nul
goto wait_loop

:ready
echo.
echo [OK] OpenBoard Studio siap! Membuka jendela aplikasi...

set "APP_URL=http://localhost:5173"
set "CHROME_EXE="

if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "CHROME_EXE=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not defined CHROME_EXE if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "CHROME_EXE=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not defined CHROME_EXE if exist "%LocalAppData%\Google\Chrome\Application\chrome.exe" set "CHROME_EXE=%LocalAppData%\Google\Chrome\Application\chrome.exe"

if defined CHROME_EXE (
    start "" "%CHROME_EXE%" --app="%APP_URL%" --window-size=1366,860
    goto done
)

set "EDGE_EXE="
if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" set "EDGE_EXE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not defined EDGE_EXE if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" set "EDGE_EXE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"

if defined EDGE_EXE (
    start "" "%EDGE_EXE%" --app="%APP_URL%" --window-size=1366,860
    goto done
)

start "" "%APP_URL%"

:done
echo.
echo  Server berjalan di latar belakang ^(minimized di taskbar^).
echo  Gunakan "Stop-OpenBoard.bat" untuk mematikan server kapan saja.
timeout /t 2 /nobreak >nul
exit /b 0
