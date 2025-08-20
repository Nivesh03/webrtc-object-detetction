# Windows Setup Guide

This guide provides multiple ways to run the WebRTC Object Detection demo on Windows.

## Quick Start Options

### Option 1: Batch File (Recommended)
```cmd
start.bat          # WASM mode  
start.bat server   # Server mode
```

### Option 2: Docker Compose Direct
```cmd
docker-compose up --build                    # WASM mode
docker-compose --profile server up --build  # Server + WASM mode
```

## Prerequisites

1. **Docker Desktop for Windows**
   - Download from: https://docs.docker.com/desktop/windows/
   - Make sure it's running before starting the demo

2. **Command Prompt or PowerShell**
   - Any Windows command line interface will work

## Troubleshooting

### "Docker not found" Error
- Install Docker Desktop for Windows
- Make sure Docker Desktop is running (check system tray)
- Restart your terminal after installation

### Port Conflicts
If you get port errors, check what's using the ports:
```cmd
netstat -an | findstr ":3000"
netstat -an | findstr ":3001" 
netstat -an | findstr ":8081"
```

Stop conflicting services or use:
```cmd
docker-compose down
```

### Unicode/Emoji Display Issues
The batch files have been updated to use plain text without special characters for maximum compatibility.

### Model Download Issues (Server Mode)
If the YOLOv8 model fails to download automatically:

1. Create a `models` folder
2. Download manually from: https://github.com/ultralytics/assets/releases/download/v0.0.0/yolov8n.onnx
3. Save as `models\yolov8n.onnx`

## Benchmarking

```cmd
bench\run_bench.bat --duration 30 --mode wasm
bench\run_bench.bat --duration 30 --mode server
```

## Usage Instructions

1. **Start the demo** using one of the methods above
2. **Open your browser** to http://localhost:3000
3. **Scan the QR code** with your phone
4. **Allow camera access** on your phone
5. **View the video stream** with object detection overlays on your laptop

## Architecture

### WASM Mode (Default)
- Runs object detection in your browser using WebAssembly
- Uses MobileNet-SSD model
- Good for testing, works offline
- Performance depends on your computer

### Server Mode  
- Runs object detection on a Python server
- Uses YOLOv8 ONNX model (more accurate)
- Better performance on low-end devices
- Requires internet for model download

## Stopping the Demo

```cmd
docker-compose down
```

Or press `Ctrl+C` in the terminal where it's running.

## Getting Help

If you encounter issues:

1. **Check Docker Desktop is running**
2. **Check the logs**: `docker-compose logs -f`
3. **Restart Docker Desktop**
4. **Try Docker Compose directly**: `docker-compose up --build`

## File Overview

- `start.bat` - Windows startup script
- `docker-compose.yml` - Docker service configuration
- `bench/run_bench.bat` - Batch benchmark script
- `bench/benchmark.js` - Node.js benchmark implementation