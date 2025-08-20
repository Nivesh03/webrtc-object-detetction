#!/bin/bash
# WebRTC Object Detection Demo Startup Script
# Usage: ./start.sh [MODE]
# MODE: wasm (default) or server

set -e

MODE=${1:-wasm}

echo "Starting WebRTC Object Detection Demo in $MODE mode..."

# Check if Docker is available
if ! command -v docker &> /dev/null; then
    echo "ERROR: Docker is required but not installed. Please install Docker first."
    exit 1
fi

echo "Docker found. Starting services..."

# Clean up any existing containers
if command -v docker-compose &> /dev/null; then
    docker-compose down --remove-orphans 2>/dev/null || true
else
    docker compose down --remove-orphans 2>/dev/null || true
fi

# Build and start services based on mode
if [ "$MODE" = "server" ]; then
    echo "Starting WASM + Server mode..."
    
    # Check if the model exists
    if [ ! -f "server/models/yolov8n.onnx" ]; then
        echo "ERROR: Model file not found in server/models/."
        echo "Please download the yolov8n.onnx model and place it there."
        exit 1
    fi
    
    if command -v docker-compose &> /dev/null; then
        docker-compose --profile server up --build -d
    else
        docker compose --profile server up --build -d
    fi
else
    echo "Starting WASM-only mode..."
    if command -v docker-compose &> /dev/null; then
        docker-compose up --build -d frontend
    else
        docker compose up --build -d frontend
    fi
fi

echo ""
echo "Waiting for services to start (this may take a few minutes)..."
sleep 10

echo ""
echo "Demo should be ready!"
echo ""
echo "Instructions:"
echo "1. Open http://localhost:3000 on your laptop"
echo "2. Scan the QR code with your phone"
echo "3. Allow camera access on your phone"
echo "4. You should see your phone video with object detection overlays"
echo ""
echo "Mode: $MODE"
if [ "$MODE" = "server" ]; then
    echo "   - Object detection running on server (ONNX YOLOv8)"
    echo "   - Server API: http://localhost:8081"
else
    echo "   - Object detection running in browser (WASM MobileNet-SSD)"
fi
echo ""
echo "To stop the demo:"
if command -v docker-compose &> /dev/null; then
    echo "   docker-compose down"
else
    echo "   docker compose down"
fi
echo ""
echo "To view logs:"
if command -v docker-compose &> /dev/null; then
    echo "   docker-compose logs -f"
else
    echo "   docker compose logs -f"
fi
echo ""
