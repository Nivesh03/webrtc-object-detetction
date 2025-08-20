@echo off
REM Simple WebRTC Object Detection Demo Startup Script for Windows
REM Usage: start.bat [MODE]
REM MODE: wasm (default) or server

setlocal enabledelayedexpansion

if "%1"=="" (
    set MODE=wasm
) else (
    set MODE=%1
)

echo Starting WebRTC Object Detection Demo in %MODE% mode...

REM Check if Docker is available
docker --version >nul 2>&1
if errorlevel 1 (
    echo ERROR: Docker is required but not installed.
    echo Please install Docker Desktop from: https://docs.docker.com/desktop/windows/
    exit /b 1
)

echo Docker found. Starting services...

REM Clean up any existing containers
docker-compose down --remove-orphans 2>nul

REM Build and start services based on mode
if "%MODE%"=="server" (
    echo Starting WASM + Server mode...
    
    REM Check if the model exists
    if not exist "server\models\yolov8n.onnx" (
        echo ERROR: Model file not found in server\models\.
        echo Please download the yolov8n.onnx model and place it there.
        exit /b 1
    )
    
    docker-compose --profile server up --build -d
) else (
    echo Starting WASM-only mode...
    docker-compose up --build -d frontend
)

echo.
echo Waiting for services to start (this may take a few minutes)...
timeout /t 10 /nobreak >nul

echo.
echo Demo should be ready!
echo.
echo Instructions:
echo 1. Open http://localhost:3000 on your laptop
echo 2. Scan the QR code with your phone
echo 3. Allow camera access on your phone
echo 4. You should see your phone video with object detection overlays
echo.
echo Mode: %MODE%
if "%MODE%"=="server" (
    echo - Object detection running on server (ONNX YOLOv8)
    echo - Server API: http://localhost:8081
) else (
    echo - Object detection running in browser (WASM MobileNet-SSD)
)
echo.
echo To stop the demo:
echo    docker-compose down
echo.
echo To view logs:
echo    docker-compose logs -f
echo.
