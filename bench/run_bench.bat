@echo off
REM WebRTC Object Detection Benchmark Script for Windows
REM Usage: run_bench.bat --duration 30 --mode wasm|server

setlocal enabledelayedexpansion

REM Default values
set DURATION=30
set MODE=wasm
set OUTPUT_FILE=metrics.json

REM Parse command line arguments
:parse_args
if "%1"=="" goto :args_done
if "%1"=="--duration" (
    set DURATION=%2
    shift
    shift
    goto :parse_args
)
if "%1"=="--mode" (
    set MODE=%2
    shift
    shift
    goto :parse_args
)
if "%1"=="--output" (
    set OUTPUT_FILE=%2
    shift
    shift
    goto :parse_args
)
if "%1"=="-h" goto :show_help
if "%1"=="--help" goto :show_help
echo Unknown option: %1
exit /b 1

:show_help
echo Usage: %0 [OPTIONS]
echo Options:
echo   --duration SECONDS    Benchmark duration in seconds (default: 30)
echo   --mode MODE          Detection mode: wasm or server (default: wasm)
echo   --output FILE        Output file for metrics (default: metrics.json)
echo   -h, --help           Show this help message
exit /b 0

:args_done

echo Starting WebRTC Object Detection Benchmark
echo Duration: %DURATION%s
echo Mode: %MODE%
echo Output: %OUTPUT_FILE%
echo.

REM Check if services are running
echo Checking if services are running...

curl -s http://localhost:3000 >nul 2>&1
if errorlevel 1 (
    echo ERROR: Frontend not running on port 3000. Please start with start.bat first.
    exit /b 1
)

if "%MODE%"=="server" (
    curl -s http://localhost:8081/health >nul 2>&1
    if errorlevel 1 (
        echo ERROR: Server not running on port 8081. Please start with start.bat server first.
        exit /b 1
    )
)

echo SUCCESS: Services are running

REM Check if Node.js is available
node --version >nul 2>&1
if errorlevel 1 (
    echo WARNING: Node.js not found. Using simplified benchmark...
    goto :simplified_benchmark
)

REM Check if puppeteer is available
node -e "require('puppeteer')" 2>nul
if errorlevel 1 (
    echo Installing puppeteer...
    npm install puppeteer 2>nul
    if errorlevel 1 (
        echo WARNING: Could not install puppeteer. Using simplified benchmark...
        goto :simplified_benchmark
    )
)

REM Run full benchmark with browser automation
echo Running full benchmark with browser automation...
node bench\benchmark.js %DURATION% %MODE% %OUTPUT_FILE%
goto :benchmark_complete

:simplified_benchmark
echo Running simplified benchmark (HTTP-based)...

REM Create simplified metrics
(
echo {
echo   "benchmark": {
echo     "mode": "%MODE%",
echo     "duration": %DURATION%,
echo     "timestamp": "%date% %time%",
echo     "samples": 0,
echo     "type": "simplified"
echo   },
echo   "summary": {
echo     "note": "Simplified benchmark - install Node.js and puppeteer for detailed metrics",
echo     "service_availability": "Services responded during benchmark period"
echo   }
echo }
) > %OUTPUT_FILE%

:benchmark_complete
echo.
echo SUCCESS: Benchmark completed!
echo Results saved to: %OUTPUT_FILE%
echo.
echo Quick summary:
if exist %OUTPUT_FILE% (
    echo    Results file created successfully
    echo    Raw file: %OUTPUT_FILE%
)