@echo off
rem Qamille's own part of the release build (.github/release.json, build; .github/scripts/build.mjs runs it from the
rem repository and checks release\Qamille.exe): the interface and Qamille.exe, and with QAMILLE_SERVER the Professional
rem edition and its per-user NSIS installer, into .\release. The signing keys are read only where they are set.
rem Errors always leave through a label: with setlocal on, "exit /b 1" inside a parenthesized block returns 0.

setlocal EnableExtensions
for %%R in ("%~dp0..\..") do set "ROOT=%%~fR\"
set "RELEASE=%ROOT%release"
cd /d "%ROOT%" || goto :sub_fail
call :build
if errorlevel 1 goto :sub_fail
call :assemble
if errorlevel 1 goto :sub_fail
endlocal
exit /b 0

:sub_fail
exit /b 1

:build
rem One cargo build folder for the app: app\target (desktop\.cargo\config.toml).
set "CARGO_TARGET_DIR=%ROOT%app\target"
set "QAMILLE_PRESET_SERVER="
if defined QAMILLE_SERVER set "QAMILLE_PRESET_SERVER=%QAMILLE_SERVER%"
if defined QAMILLE_SERVER echo     Professional edition, server %QAMILLE_SERVER%
if not defined QAMILLE_SERVER echo     self-hosted edition
rem On the runner every core: the one job of release.json is for the owner's computer. This release has no LTO, whose
rem links are what runs out of memory with several jobs.
if defined GITHUB_ACTIONS set "CARGO_BUILD_JOBS=%NUMBER_OF_PROCESSORS%"
if defined GITHUB_ACTIONS echo     %CARGO_BUILD_JOBS% parallel Rust jobs on GitHub Actions
if defined QAMILLE_SERVER goto :professional
echo     interface ^(npm run build^)
pushd "desktop" || goto :sub_fail
call npm run build
set "RC=%ERRORLEVEL%"
popd
if not "%RC%"=="0" goto :sub_fail
rem Always --features custom-protocol: without it the exe loads http://127.0.0.1:1420 (AGENTS.md).
echo     Qamille.exe ^(qamille-desktop, release, custom-protocol^)
cargo build --manifest-path desktop\src-tauri\Cargo.toml --release --features custom-protocol --locked || goto :sub_fail
exit /b 0

:professional
rem tauri build makes the interface (beforeBuildCommand, npm run build) and Qamille.exe by itself: made here first too,
rem both were built twice and the first program was overwritten. It takes no --locked, so the lockfile is checked here.
cargo fetch --manifest-path desktop\src-tauri\Cargo.toml --locked || goto :sub_fail
echo     interface, Qamille.exe and per-user NSIS installer of the Professional edition ^(tauri build^)
if exist "%CARGO_TARGET_DIR%\release\bundle\nsis\" del /q "%CARGO_TARGET_DIR%\release\bundle\nsis\*.exe" 2>nul
rem With a code signing certificate (QAMILLE_SIGNING_PFX, its password in QAMILLE_SIGNING_PFX_PASSWORD)
rem Tauri signs with Authenticode the program it puts in the installer, the uninstaller and the installer
rem (desktop\src-tauri\windows\sign.ps1). With the updater's key (TAURI_SIGNING_PRIVATE_KEY, and its
rem _PASSWORD) it then signs the installer for the updater (<installer>.sig beside it). docs/edizioni.md.
rem Without them the command is the same as before, byte for byte (native-feel check 27).
set "SIGNING_CONFIG="
if defined QAMILLE_SIGNING_PFX set "SIGNING_CONFIG= --config src-tauri/tauri.signing.conf.json"
if defined QAMILLE_SIGNING_PFX echo     Authenticode signature ^(QAMILLE_SIGNING_PFX^)
set "UPDATER_CONFIG="
if defined TAURI_SIGNING_PRIVATE_KEY set "UPDATER_CONFIG= --config src-tauri/tauri.updater.conf.json"
if defined TAURI_SIGNING_PRIVATE_KEY echo     updater artifacts ^(TAURI_SIGNING_PRIVATE_KEY^)
pushd "desktop" || goto :sub_fail
call npm run tauri build -- --bundles nsis --config src-tauri/tauri.professional.conf.json%SIGNING_CONFIG%%UPDATER_CONFIG% --features custom-protocol
set "RC=%ERRORLEVEL%"
popd
if not "%RC%"=="0" goto :sub_fail
exit /b 0

:assemble
set "REL=%ROOT%app\target\release"
mkdir "%RELEASE%" || goto :sub_fail
copy /y "%REL%\qamille-desktop.exe" "%RELEASE%\Qamille.exe" >nul || goto :sub_fail
rem With the certificate the portable program is signed too: Tauri signs only what goes into the
rem installer, and puts back the program it built as it was.
if defined QAMILLE_SIGNING_PFX powershell -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "desktop\src-tauri\windows\sign.ps1" "%RELEASE%\Qamille.exe" || goto :sub_fail
copy /y "docs\portable.md" "%RELEASE%\LEGGIMI.md" >nul || goto :sub_fail
if exist "%REL%\*.dll" copy /y "%REL%\*.dll" "%RELEASE%\" >nul || goto :sub_fail
if not defined QAMILLE_SERVER goto :assemble_done
set "QAMILLE_VERSION="
for /f "usebackq delims=" %%V in (`node -p "require('./desktop/src-tauri/tauri.conf.json').version"`) do set "QAMILLE_VERSION=%%V"
set "SETUP="
for %%F in ("%REL%\bundle\nsis\*.exe") do set "SETUP=%%~F"
if not defined SETUP (echo [ERROR] no installer in %REL%\bundle\nsis. & goto :sub_fail)
mkdir "%RELEASE%\installer" || goto :sub_fail
copy /y "%SETUP%" "%RELEASE%\installer\Qamille-Professional-Setup-%QAMILLE_VERSION%.exe" >nul || goto :sub_fail
:assemble_done
for %%F in ("%RELEASE%\*") do echo     %%~nxF  %%~zF bytes
if exist "%RELEASE%\installer\" for %%F in ("%RELEASE%\installer\*") do echo     installer\%%~nxF  %%~zF bytes
exit /b 0

