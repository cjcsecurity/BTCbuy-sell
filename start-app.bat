@echo off
setlocal

echo ========================================
echo Bitcoin Smart HODL Buy Signal Dashboard
echo ========================================
echo.

REM Check if http-server is installed
echo Checking for http-server...
where npx >nul 2>nul
if %errorlevel% neq 0 (
    echo ERROR: npx is not installed!
    echo.
    echo Please install Node.js to use this application:
    echo https://nodejs.org/
    echo.
    echo After installing Node.js, run this script again.
    pause
    exit /b 1
)

REM Check if port 3000 is already in use
netstat -ano | findstr ":3000" >nul 2>nul
if %errorlevel% equ 0 (
    echo.
    echo WARNING: Port 3000 is already in use!
    echo The server may already be running, or another application is using this port.
    echo.
    echo Opening browser at http://localhost:3000...
    timeout /t 2 /nobreak > nul
    start http://localhost:3000
    echo.
    echo If the page doesn't load, close any application using port 3000 and try again.
    echo.
    pause
    exit /b 0
)

echo http-server found!
echo.
echo Starting local web server on port 3000...
echo.

REM Start http-server in the background
start /b npx http-server -p 3000 -c-1 --silent

REM Wait for server to start
echo Waiting for server to initialize...
timeout /t 3 /nobreak > nul

REM Open browser
echo Opening dashboard in browser at http://localhost:3000...
start http://localhost:3000

echo.
echo ========================================
echo SERVER IS RUNNING
echo ========================================
echo.
echo The dashboard is now accessible at: http://localhost:3000
echo.
echo IMPORTANT: Keep this window open to keep the server running!
echo Close this window when you're done using the dashboard.
echo.
echo Press Ctrl+C or close this window to stop the server.
echo ========================================
echo.

REM Keep the script running so the server stays active
pause > nul