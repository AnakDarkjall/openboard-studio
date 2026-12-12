@echo off
setlocal
title Stop OpenBoard Studio

echo.
echo  Menghentikan server OpenBoard Studio ^(port 4000 ^& 5173^)...
echo.

powershell -NoProfile -Command "$ports = @(4000, 5173); foreach ($p in $ports) { $conns = Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue; foreach ($c in $conns) { Stop-Process -Id $c.OwningProcess -Force -ErrorAction SilentlyContinue; Write-Host ('  [OK] Stopped process PID ' + $c.OwningProcess + ' on port ' + $p) } }"

taskkill /FI "WINDOWTITLE eq OpenBoard Studio - Backend*" /T /F >nul 2>&1
taskkill /FI "WINDOWTITLE eq OpenBoard Studio - Frontend*" /T /F >nul 2>&1

echo.
echo  OpenBoard Studio berhasil dimatikan.
timeout /t 2 /nobreak >nul
exit /b 0
