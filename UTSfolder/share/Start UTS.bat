@echo off
setlocal
set "UTS_APP="
for %%F in ("%~dp0UTS-Portable-*.exe") do (
  if exist "%%~fF" set "UTS_APP=%%~fF"
)

if not defined UTS_APP (
  echo No UTS-Portable executable was found.
  echo Extract the complete share package before starting UTS.
  pause
  exit /b 1
)

start "" "%UTS_APP%"
exit /b 0
