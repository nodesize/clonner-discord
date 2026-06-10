@echo off
chcp 65001 >nul
title Discord Clonner
color 0A

echo ========================================
echo    Discord Server Clonner v2.0
echo ========================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERROR] Node.js not installed!
    echo Download from https://nodejs.org/
    pause
    exit /b
)

if not exist "node_modules\" (
    echo [INFO] Installing dependencies...
    call npm install
    echo.
)

echo [INFO] Starting cloner.js...
echo.
node cloner.js

if %errorlevel% neq 0 (
    echo.
    echo [ERROR] Something went wrong.
    echo Check your token and server IDs.
)

echo.
pause