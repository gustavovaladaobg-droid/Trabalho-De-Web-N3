@echo off
rem Sobe a API NestJS (porta 3000) no Windows sem Git Bash. Use "start-backend.cmd --reset" para restaurar a carga do script.sql.
setlocal
cd /d "%~dp0backend"
if not exist .env copy .env.example .env >nul
copy /y "%~dp0script.sql" database\script.sql >nul
if not exist node_modules call npm install || exit /b 1
call npm run build --silent || exit /b 1
if "%~1"=="--reset" (call npm run seed --silent) else (call npm run seed:if-needed --silent)
if errorlevel 1 (echo [backend] Nao foi possivel conectar ao PostgreSQL. Confira backend\.env. & exit /b 1)
node dist\main.js
