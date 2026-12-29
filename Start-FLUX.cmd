@echo off
setlocal
cd /d "%~dp0apps\web" || goto failed
where node >nul 2>&1 || (echo Install Node.js 22 or 24 LTS first. & goto failed)
where npm >nul 2>&1 || goto failed
if not exist ".env.local" echo For signed-in features, copy your existing FLUX apps\web\.env.local into this folder and restart.
if not exist "node_modules\fflate\package.json" (
  call npm ci --no-audit --no-fund
  if errorlevel 1 goto failed
)
node -e "require('net').createServer().once('error',()=>process.exit(1)).listen(3001,'127.0.0.1',function(){this.close()})"
if errorlevel 1 (echo Port 3001 is occupied. Close the other server and retry. & goto failed)
set "FLUX_LOCAL_COMPILE=1"
where arduino-cli >nul 2>&1 || echo Local builds require Arduino CLI on PATH. See docs/LOCAL_TERMINAL.md
echo Starting FLUX at http://127.0.0.1:3001 - keep this window open.
start "" /b node -e "let n=0;async function check(){try{const r=await fetch('http://127.0.0.1:3001/');if(r.ok){require('child_process').exec('start http://127.0.0.1:3001/');return}}catch{}if(++n<120)setTimeout(check,1000)}check()"
call npm run dev -- --hostname 127.0.0.1 --port 3001
if not errorlevel 1 exit /b 0
:failed
pause
exit /b 1
