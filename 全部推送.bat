@echo off
setlocal enabledelayedexpansion
chcp 65001 >nul
title dsh-selfhost-chiller - 全部推送
cd /d "%~dp0"
echo ============================================================
echo   dsh-selfhost-chiller  全分支推送（子仓专用）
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
if exist "%~dp0.git\MERGE_HEAD" (
  echo [中止] 仓库正处于合并中途，请先处理完合并再推送。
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
  echo [错误] 仓库还没有任何提交，无法推送。
  echo.
  pause
  exit /b 1
)
set "PUSHED=0"
set "LANDED=0"
set "ANYFAIL=0"
echo [1/3] 检查本地改动...
git status --porcelain 2>nul | findstr . >nul 2>nul
if not errorlevel 1 (
  git add -A
  echo.
  echo -- 本次变更:
  git status --short
  echo.
  set "MSG="
  set /p "MSG=[2/3] 请输入提交说明（直接回车默认为 更新）: "
  if not defined MSG set "MSG=更新"
  git commit -m "!MSG!"
  if errorlevel 1 goto :fail
) else (
  echo 工作区干净，没有需要提交的改动。
)
echo.
echo 正在同步远端状态...
git fetch origin --prune
if errorlevel 1 goto :fail
echo.
echo 检查远端独有分支...
for /f "delims=" %%b in ('git for-each-ref --format^="%%(refname:lstrip=3)" refs/remotes/origin') do call :newremotebranch "%%b"
echo.
echo 检查本地分支...
for /f "delims=" %%b in ('git for-each-ref --format^="%%(refname:short)" refs/heads') do call :pushbranch "%%b"
echo.
echo ------------------------------------------------------------
if "%ANYFAIL%"=="1" goto :fail
echo [完成] 全分支推送结束，%PUSHED% 条分支已推送。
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
set /a LANDED+=1
goto :eof

:failflag
set "ANYFAIL=1"
goto :eof

:pushbranch
set "B=%~1"
git rev-parse --verify --quiet "refs/remotes/origin/%B%" >nul 2>nul
if errorlevel 1 (
  echo [首推] %B%: 远端还没有这个分支，正在首次推送...
  git push -u origin "%B%"
  if errorlevel 1 (
    echo [失败] %B% 首推失败。
    goto :failflag
  )
  set /a PUSHED+=1
  goto :eof
)
set "BEHIND=0"
for /f "delims=" %%n in ('git rev-list --count "%B%..origin/%B%" 2^>nul') do set "BEHIND=%%n"
if not "%BEHIND%"=="0" (
  echo [失败] %B%: 远程领先 %BEHIND% 个提交，请先运行 全部拉取.bat 再推送。
  goto :failflag
)
set "AHEAD=0"
for /f "delims=" %%n in ('git rev-list --count "origin/%B%..%B%" 2^>nul') do set "AHEAD=%%n"
if "%AHEAD%"=="0" (
  echo [跳过] %B%: 本地与远程已一致。
  goto :eof
)
echo [推送] %B%: 领先 %AHEAD% 个提交，正在推送...
git push origin "%B%"
if errorlevel 1 (
  echo [失败] %B% 推送失败。
  goto :failflag
)
set /a PUSHED+=1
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
if "%PUSHED%"=="0" if "%LANDED%"=="0" (
  echo [闪过] 零推送零失败，自动继续，不等按键。
  exit /b 0
)
echo [等待] 推送结束，按任意键关闭...
pause >nul
exit /b 0
