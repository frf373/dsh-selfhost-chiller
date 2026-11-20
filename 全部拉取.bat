@echo off
setlocal
chcp 65001 >nul
title dsh-selfhost-chiller - 全部拉取
cd /d "%~dp0"
echo ============================================================
echo   dsh-selfhost-chiller  全分支拉取（子仓专用）
echo   仓库: frfrough/dsh-selfhost-chiller
echo   范围: 只动子仓 dsh-selfhost-chiller，不碰主仓 DSHPluginDev
echo ============================================================
echo.
where git >nul 2>nul
if errorlevel 1 (
  echo [错误] 未找到 git.exe，请先安装 Git 并加入 PATH。
  echo.
  pause
  exit /b 1
)
set "TOP="
for /f "delims=" %%i in ('git rev-parse --show-toplevel 2^>nul') do set "TOP=%%i"
if not defined TOP (
  echo [中止] 当前目录不在任何 Git 仓库中:
  echo        %~dp0
  echo.
  pause
  exit /b 1
)
set "TOP=%TOP:/=\%"
set "HERE=%~dp0"
set "HERE=%HERE:~0,-1%"
if /i not "%TOP%"=="%HERE%" (
  echo [中止] 本目录所在的 Git 仓库根是:
  echo        %TOP%
  echo   而不是本目录:
  echo        %HERE%
  echo   为防误同步主仓，已停止操作。
  echo.
  pause
  exit /b 1
)
git remote get-url origin >nul 2>nul
if errorlevel 1 (
  echo [错误] 本子仓没有 origin 远程，无法同步。
  echo.
  pause
  exit /b 1
)
git rev-parse --verify HEAD >nul 2>nul
if errorlevel 1 (
  echo [错误] 仓库还没有任何提交，无法拉取。
  echo.
  pause
  exit /b 1
)
set "CURBRANCH="
for /f "delims=" %%i in ('git rev-parse --abbrev-ref HEAD 2^>nul') do set "CURBRANCH=%%i"
if not defined CURBRANCH set "CURBRANCH=HEAD"
set "SYNCED=0"
set "ANYFAIL=0"
echo 正在连接远程仓库...
git fetch origin --prune
if errorlevel 1 goto :fail
echo.
echo 检查本地分支...
for /f "delims=" %%b in ('git for-each-ref --format^="%%(refname:short)" refs/heads') do call :pullbranch "%%b"
echo.
echo 检查远端独有分支...
for /f "delims=" %%b in ('git for-each-ref --format^="%%(refname:lstrip=3)" refs/remotes/origin') do call :newremotebranch "%%b"
echo.
echo ------------------------------------------------------------
if "%ANYFAIL%"=="1" goto :fail
echo [完成] 全分支拉取结束，%SYNCED% 条分支有更新。
echo ------------------------------------------------------------
goto :end

:newremotebranch
set "B=%~1"
if /i "%B%"=="HEAD" goto :eof
git rev-parse --verify --quiet "refs/heads/%B%" >nul 2>nul
if not errorlevel 1 goto :eof
echo [新建] 本地缺少分支 %B%，正在落地...
git fetch origin "%B%:%B%"
if errorlevel 1 (
  echo [失败] 分支 %B% 落地失败。
  goto :failflag
)
set /a SYNCED+=1
goto :eof

:failflag
set "ANYFAIL=1"
goto :eof

:pullbranch
set "B=%~1"
if /i "%B%"=="%CURBRANCH%" (
  call :pullcurrent "%B%"
  goto :eof
)
git rev-parse --verify --quiet "refs/remotes/origin/%B%" >nul 2>nul
if errorlevel 1 (
  echo [跳过] %B%: 远端没有同名分支。
  goto :eof
)
git worktree list --porcelain > "%TEMP%\dsh-selfhost-chiller-wt.txt" 2>nul
findstr /c:"branch refs/heads/%B%" "%TEMP%\dsh-selfhost-chiller-wt.txt" >nul 2>nul
if not errorlevel 1 (
  echo [跳过] %B%: 正被其他工作树占用。
  goto :eof
)
set "BEHIND=0"
for /f "delims=" %%n in ('git rev-list --count "%B%..origin/%B%" 2^>nul') do set "BEHIND=%%n"
set "AHEAD=0"
for /f "delims=" %%n in ('git rev-list --count "origin/%B%..%B%" 2^>nul') do set "AHEAD=%%n"
if "%BEHIND%"=="0" (
  echo [跳过] %B%: 已是最新。
  goto :eof
)
if not "%AHEAD%"=="0" (
  echo [失败] %B%: 本地与远程历史分叉，需人工处理。
  goto :failflag
)
echo [更新] %B%: 落后 %BEHIND% 个提交，正在快进...
git fetch origin "%B%:%B%"
if errorlevel 1 (
  echo [失败] %B% 更新失败。
  goto :failflag
)
set /a SYNCED+=1
goto :eof

:pullcurrent
set "B=%~1"
git rev-parse --verify --quiet "refs/remotes/origin/%B%" >nul 2>nul
if errorlevel 1 (
  echo [跳过] %B%: 远端没有同名分支。
  goto :eof
)
set "BEHIND=0"
for /f "delims=" %%n in ('git rev-list --count "HEAD..origin/%B%" 2^>nul') do set "BEHIND=%%n"
set "AHEAD=0"
for /f "delims=" %%n in ('git rev-list --count "origin/%B%..HEAD" 2^>nul') do set "AHEAD=%%n"
if "%BEHIND%"=="0" (
  echo [跳过] %B%: 已是最新。
  goto :eof
)
if not "%AHEAD%"=="0" (
  echo [失败] %B%: 本地与远程历史分叉，需人工处理。
  goto :failflag
)
git diff-index --quiet HEAD --
if errorlevel 1 (
  echo [失败] %B%: 工作区有未提交改动，无法快进。
  goto :failflag
)
echo [更新] %B%: 落后 %BEHIND% 个提交，正在快进...
git merge --ff-only "origin/%B%"
if errorlevel 1 (
  echo [失败] %B% 快进失败。
  goto :failflag
)
set /a SYNCED+=1
goto :eof

:fail
echo.
echo ============================================================
echo   本次操作有未完成项，请查看上面的 失败 行。
echo ============================================================
echo.
pause
exit /b 1

:end
if "%SYNCED%"=="0" (
  echo [闪过] 零拉取零失败，自动继续，不等按键。
  exit /b 0
)
echo [等待] 拉取结束，按任意键关闭...
pause >nul
exit /b 0
