@echo off
cd /d "c:\MyProjects\My_Projects\AgriMove AI\agrimove-backend"
set NODE_ENV=test

:: Kill any existing server on port 5000
for /f "tokens=5" %%a in ('netstat -ano ^| findstr ":5000 " ^| findstr "LISTENING" 2^>nul') do (
  taskkill /PID %%a /F > nul 2>&1
)

:: Start server in background, redirect output to file
start /b node server.js > server-test.log 2>&1

:: Wait for server to start (12 seconds)
timeout /t 12 /nobreak > nul

:: Seed test users
node scripts/seed-test-users.js > seed-test.log 2>&1
if %ERRORLEVEL% neq 0 (
  echo Seed failed - see seed-test.log
  type seed-test.log
  goto :cleanup
)

:: Run verify script
set V5D_ADMIN_EMAIL=adm5dstatic@v.test
set V5D_ADMIN_PASSWORD=TestPass5D1
set V5D_LP_EMAIL=lp5dstatic@v.test
set V5D_LP_PASSWORD=TestPass5D1
set V5D_DRIVER_EMAIL=dr5dstatic@v.test
set V5D_FARMER_EMAIL=fr5dstatic@v.test
set V5D_FARMER_PASSWORD=TestPass5D1

node verify-step-5d.js
set RESULT=%ERRORLEVEL%

:cleanup
:: Kill server
for /f "tokens=5" %%a in ('netstat -ano ^| findstr ":5000 " ^| findstr "LISTENING" 2^>nul') do (
  taskkill /PID %%a /F > nul 2>&1
)

exit /b %RESULT%
