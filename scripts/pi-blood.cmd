@echo off
rem pi-blood launcher: uses a data directory separate from pi and never
rem touches %USERPROFILE%\.pi\agent.
setlocal
if not defined PI_BLOOD_AGENT_DIR set "PI_BLOOD_AGENT_DIR=%USERPROFILE%\.pi-blood\agent"
set "PI_CODING_AGENT_DIR=%PI_BLOOD_AGENT_DIR%"
if not defined PI_CODING_AGENT_SESSION_DIR set "PI_CODING_AGENT_SESSION_DIR=%PI_BLOOD_AGENT_DIR%\sessions"

if exist "%~dp0pi-blood.exe" (
  "%~dp0pi-blood.exe" %*
  exit /b %ERRORLEVEL%
)
if exist "%~dp0pi-blood-real.exe" (
  "%~dp0pi-blood-real.exe" %*
  exit /b %ERRORLEVEL%
)

echo pi-blood: no Blood binary is installed yet in "%~dp0".
echo pi-blood: the pi coding-agent CLI entry has not been ported; run the
echo          workspace checks with scripts\install-pi-blood.ps1 (which also
echo          syncs Pi config into %PI_CODING_AGENT_DIR%).
echo pi-blood: data directory: %PI_CODING_AGENT_DIR%
exit /b 1
