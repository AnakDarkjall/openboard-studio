@echo off
setlocal
title Create OpenBoard Studio Desktop Shortcut
cd /d "%~dp0"

echo.
echo  Membuat shortcut "OpenBoard Studio" di Desktop dengan ikon resmi...
echo.

powershell -NoProfile -Command "$ws = New-Object -ComObject WScript.Shell; $desk = [Environment]::GetFolderPath('Desktop'); $lnk = $ws.CreateShortcut((Join-Path $desk 'OpenBoard Studio.lnk')); $lnk.TargetPath = (Join-Path '%~dp0' 'Start-OpenBoard.bat'); $lnk.WorkingDirectory = '%~dp0'; $lnk.IconLocation = (Join-Path '%~dp0' 'openboard-studio.ico'); $lnk.WindowStyle = 7; $lnk.Description = 'OpenBoard Studio - Collaborative Infinite Whiteboard'; $lnk.Save(); Write-Host '  [OK] Shortcut berhasil dibuat di Desktop!'"

echo.
timeout /t 2 /nobreak >nul
exit /b 0
