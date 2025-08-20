# WebRTC Object Detection Demo - Docker Setup

This document provides instructions for running the WebRTC Object Detection demo using Docker.

## Quick Start

### Option 1: One-Command Start (Recommended)

```bash
# For WASM mode (default, no server required)
./start.sh

# For Server mode (with ONNX YOLOv8 backend)
./start.sh server
```

**Windows users:**
```cmd
start.bat
# or
start.bat server
```

### Option 2: Docker Compose

```bash
# WASM mode only
docker-compose up --build

# WASM + Server mode
docker-compose --profile server up --build
```

## Usage Instructions

1. **Start the demo** using one of the methods above
2. **Open your browser** to http://localhost:3000
3. **Scan the QR code** with your phone
4. **Allow camera access** on your phone
5. **View the video stream** with object detection overlays on your laptop

## Benchmarking

Run performance benchmarks:

```bash
# 30-second benchmark in WASM mode
./bench/run_bench.sh --duration 30 --mode wasm

# 30-second benchmark in Server mode
./bench/run_bench.sh --duration 30 --mode server
```

**Windows users:**
```cmd
bench\run_bench.bat --duration 30 --mode wasm
```

Results are saved to `metrics.json`.

## Architecture

### WASM Mode (Default)
- **Frontend**: React + Vite (port 3000)
- **Signaling**: WebSocket server (port 3001)
- **Detection**: MobileNet-SSD running in browser via TensorFlow.js WASM

### Server Mode
- **Frontend**: React + Vite (port 3000)
- **Signaling**: WebSocket server (port 3001)
- **Detection Server**: FastAPI + ONNX Runtime (port 8081)
- **Model**: YOLOv8n (auto-downloaded)

## Ports

- `3000`: Frontend web interface
- `3001`: WebRTC signaling server
- `8081`: Object detection API server (server mode only)

## Troubleshooting

### Port Conflicts
If ports are in use, stop conflicting services:
```bash
# Check what's using the ports
lsof -i :3000
lsof -i :3001
lsof -i :8081

# Stop the demo
docker-compose down
```

### Model Download Issues
If the YOLOv8 model fails to download:
```bash
mkdir -p models
curl -L -o models/yolov8n.onnx https://github.com/ultralytics/assets/releases/download/v0.0.0/yolov8n.onnx
```

### Performance Issues
- **WASM mode**: Runs entirely in browser, performance depends on device
- **Server mode**: Offloads detection to server, better for low-end devices
- **Network**: Ensure good WiFi connection between phone and laptop

### Logs
View service logs:
```bash
# All services
docker-compose logs -f

# Specific service
docker-compose logs -f frontend
docker-compose logs -f server
```

## Development

### File Structure
```
├── frontend/                 # React frontend
├── server/                   # FastAPI backend
├── bench/                    # Benchmark scripts
├── Dockerfile.frontend       # Frontend container
├── Dockerfile.server         # Server container
├── docker-compose.yml        # Service orchestration
├── start.sh                  # Unix startup script
└── start.bat                 # Windows startup script
```

### Making Changes
The containers use volume mounts for development:
- Frontend changes are hot-reloaded
- Server changes require container restart

### Cleanup
```bash
# Stop and remove containers
docker-compose down

# Remove images (full cleanup)
docker-compose down --rmi all --volumes --remove-orphans
```