@echo off
setlocal
chcp 65001 >nul
title dsh-selfhost-chiller - 推送
cd /d "%~dp0"
echo ============================================================
echo   dsh-selfhost-chiller  推送本仓改动到 Gitee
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
set "BR="
for /f "delims=" %%i in ('git rev-parse --abbrev-ref HEAD 2^>nul') do set "BR=%%i"
if not defined BR set "BR=main"
echo [1/3] 添加所有变更文件...
git add -A
echo.
echo -- 本次变更:
git status --short
echo.
set "MSG="
set /p "MSG=[2/3] 请输入提交说明（直接回车默认为 更新）: "
if not defined MSG set "MSG=更新"
git diff --cached --quiet
if errorlevel 1 (
  git commit -m "%MSG%"
  if errorlevel 1 goto :fail
) else (
  echo [提示] 没有需要提交的改动，跳过提交。
)
echo.
echo [3/3] 推送到远程仓库 %BR% ...
git push -u origin "%BR%"
if errorlevel 1 goto :fail
echo.
echo ============================================================
echo   [完成] 推送结束。
echo ============================================================
echo.
pause
exit /b 0

:fail
echo.
echo ============================================================
echo   [失败] 推送没有全部完成，请查看上面的输出。
echo ============================================================
echo.
pause
exit /b 1
