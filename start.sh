#!/bin/bash

# WebRTC Object Detection Demo Startup Script
# Usage: ./start.sh [MODE]
# MODE: wasm (default) or server

set -e

MODE=${1:-${MODE:-wasm}}

echo "Starting WebRTC Object Detection Demo in $MODE mode..."

# Check if Docker is available
if ! command -v docker &> /dev/null; then
    echo "ERROR: Docker is required but not installed. Please install Docker first."
    exit 1
fi

if ! command -v docker-compose &> /dev/null && ! docker compose version &> /dev/null; then
    echo "ERROR: Docker Compose is required but not installed. Please install Docker Compose first."
    exit 1
fi

# Function to check if port is available
check_port() {
    local port=$1
    if lsof -Pi :$port -sTCP:LISTEN -t >/dev/null 2>&1; then
        echo "WARNING: Port $port is already in use. Please stop the service using this port."
        return 1
    fi
    return 0
}

# Check required ports
echo "Checking port availability..."
check_port 3000 || exit 1
check_port 3001 || exit 1

if [ "$MODE" = "server" ]; then
    check_port 8081 || exit 1
    
    # Download model if it doesn't exist
    if [ ! -f "models/yolov8n.onnx" ]; then
        echo "Downloading YOLOv8 model..."
        mkdir -p models
        if command -v python3 &> /dev/null; then
            python3 -c "
import urllib.request
import os
os.makedirs('models', exist_ok=True)
print('Downloading YOLOv8n model...')
urllib.request.urlretrieve('https://github.com/ultralytics/assets/releases/download/v0.0.0/yolov8n.onnx', 'models/yolov8n.onnx')
print('Model downloaded successfully!')
"
        else
            echo "WARNING: Python3 not found. Please download yolov8n.onnx manually to models/ directory"
            echo "   URL: https://github.com/ultralytics/assets/releases/download/v0.0.0/yolov8n.onnx"
        fi
    fi
fi

# Clean up any existing containers
echo "Cleaning up existing containers..."
docker-compose down --remove-orphans 2>/dev/null || true

# Build and start services based on mode
if [ "$MODE" = "server" ]; then
    echo "Building and starting services (WASM + Server mode)..."
    docker-compose --profile server up --build -d
    
    echo "Waiting for services to start..."
    sleep 5
    
    # Check server health
    echo "Checking server health..."
    for i in {1..30}; do
        if curl -s http://localhost:8081/health > /dev/null 2>&1; then
            echo "SUCCESS: Server is healthy!"
            break
        fi
        if [ $i -eq 30 ]; then
            echo "ERROR: Server failed to start properly"
            docker-compose logs server
            exit 1
        fi
        sleep 1
    done
else
    echo "Building and starting frontend (WASM-only mode)..."
    docker-compose up --build -d frontend
    
    echo "Waiting for frontend to start..."
    sleep 3
fi

# Check frontend health
echo "Checking frontend..."
for i in {1..30}; do
    if curl -s http://localhost:3000 > /dev/null 2>&1; then
        echo "SUCCESS: Frontend is ready!"
        break
    fi
    if [ $i -eq 30 ]; then
        echo "ERROR: Frontend failed to start properly"
        docker-compose logs frontend
        exit 1
    fi
    sleep 1
done

echo ""
echo "SUCCESS: Demo is ready!"
echo ""
echo "Instructions:"
echo "1. Open http://localhost:3000 on your laptop"
echo "2. Scan the QR code with your phone"
echo "3. Allow camera access on your phone"
echo "4. You should see your phone's video on the laptop with object detection overlays"
echo ""
echo "Mode: $MODE"
if [ "$MODE" = "server" ]; then
    echo "   - Object detection running on server (ONNX YOLOv8)"
    echo "   - Server API: http://localhost:8081"
else
    echo "   - Object detection running in browser (WASM MobileNet-SSD)"
fi
echo ""
echo "To run benchmarks:"
echo "   ./bench/run_bench.sh --duration 30 --mode $MODE"
echo ""
echo "To stop:"
echo "   docker-compose down"
echo ""
echo "View logs:"
echo "   docker-compose logs -f"