@echo off
rem Sobe o frontend Angular (porta 4200) no Windows sem Git Bash.
setlocal
cd /d "%~dp0tabela-de-vida"
if not exist node_modules call npm install || exit /b 1
call npx ng serve --port 4200
