@echo off
REM Validation script for WebRTC Object Detection Demo setup

echo Validating WebRTC Object Detection Demo Setup
echo ================================================

REM Check if required files exist
echo Checking required files...

set "missing_files="
set "files=docker-compose.yml Dockerfile.frontend Dockerfile.server start.bat bench\run_bench.bat frontend\package.json server\main_fastapi.py requirements_fastapi.txt"

for %%f in (%files%) do (
    if not exist "%%f" (
        set "missing_files=!missing_files! %%f"
    )
)

if "%missing_files%"=="" (
    echo SUCCESS: All required files present
) else (
    echo ERROR: Missing files:%missing_files%
    exit /b 1
)

REM Check Docker installation
echo.
echo Checking Docker installation...

docker --version >nul 2>&1
if errorlevel 1 (
    echo ERROR: Docker is not installed
    echo    Please install Docker Desktop: https://docs.docker.com/desktop/windows/
    exit /b 1
) else (
    for /f "tokens=*" %%i in ('docker --version') do echo SUCCESS: Docker is installed: %%i
)

docker-compose --version >nul 2>&1
if errorlevel 1 (
    docker compose version >nul 2>&1
    if errorlevel 1 (
        echo ERROR: Docker Compose is not installed
        exit /b 1
    ) else (
        for /f "tokens=*" %%i in ('docker compose version') do echo SUCCESS: Docker Compose is installed: %%i
    )
) else (
    for /f "tokens=*" %%i in ('docker-compose --version') do echo SUCCESS: Docker Compose is installed: %%i
)

REM Check if Docker daemon is running
docker info >nul 2>&1
if errorlevel 1 (
    echo ERROR: Docker daemon is not running
    echo    Please start Docker Desktop
    exit /b 1
) else (
    echo SUCCESS: Docker daemon is running
)

REM Check port availability
echo.
echo Checking port availability...

set "ports_ok=true"

netstat -an | findstr ":3000 " >nul
if not errorlevel 1 (
    echo WARNING: Port 3000 is in use
    set "ports_ok=false"
) else (
    echo SUCCESS: Port 3000 is available
)

netstat -an | findstr ":3001 " >nul
if not errorlevel 1 (
    echo WARNING: Port 3001 is in use
    set "ports_ok=false"
) else (
    echo SUCCESS: Port 3001 is available
)

netstat -an | findstr ":8081 " >nul
if not errorlevel 1 (
    echo WARNING: Port 8081 is in use
    set "ports_ok=false"
) else (
    echo SUCCESS: Port 8081 is available
)

if "%ports_ok%"=="false" (
    echo    Some ports are in use. You may need to stop conflicting services.
)

REM Check Node.js for benchmarking (optional)
echo.
echo Checking benchmark dependencies (optional)...

node --version >nul 2>&1
if errorlevel 1 (
    echo WARNING: Node.js not installed (simplified benchmarks will be used)
) else (
    for /f "tokens=*" %%i in ('node --version') do echo SUCCESS: Node.js is installed: %%i
    
    node -e "require('puppeteer')" 2>nul
    if errorlevel 1 (
        echo WARNING: Puppeteer not installed (run: npm install puppeteer for full benchmarks)
    ) else (
        echo SUCCESS: Puppeteer is available for full benchmarks
    )
)

REM Check Python for model download (optional)
echo.
echo Checking Python for model download (optional)...

python --version >nul 2>&1
if errorlevel 1 (
    python3 --version >nul 2>&1
    if errorlevel 1 (
        echo WARNING: Python not installed (manual model download may be required)
    ) else (
        for /f "tokens=*" %%i in ('python3 --version') do echo SUCCESS: Python3 is installed: %%i
    )
) else (
    for /f "tokens=*" %%i in ('python --version') do echo SUCCESS: Python is installed: %%i
)

REM Summary
echo.
echo Setup Validation Summary
echo ==========================

if "%missing_files%"=="" (
    docker info >nul 2>&1
    if not errorlevel 1 (
        echo SUCCESS: Setup is ready!
        echo.
        echo To start the demo:
        echo    start.bat          # WASM mode
        echo    start.bat server   # Server mode
        echo.
        echo To run benchmarks:
        echo    bench\run_bench.bat --duration 30 --mode wasm
        echo.
        echo For more details, see DOCKER_SETUP.md
    ) else (
        echo ERROR: Setup has issues that need to be resolved
        exit /b 1
    )
) else (
    echo ERROR: Setup has issues that need to be resolved
    exit /b 1
)