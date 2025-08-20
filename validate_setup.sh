#!/bin/bash

# Validation script for WebRTC Object Detection Demo setup

echo "Validating WebRTC Object Detection Demo Setup"
echo "================================================"

# Check if required files exist
echo "Checking required files..."

required_files=(
    "docker-compose.yml"
    "Dockerfile.frontend"
    "Dockerfile.server"
    "start.sh"
    "bench/run_bench.sh"
    "frontend/package.json"
    "server/main_fastapi.py"
    "requirements_fastapi.txt"
)

missing_files=()
for file in "${required_files[@]}"; do
    if [ ! -f "$file" ]; then
        missing_files+=("$file")
    fi
done

if [ ${#missing_files[@]} -eq 0 ]; then
    echo "SUCCESS: All required files present"
else
    echo "ERROR: Missing files:"
    for file in "${missing_files[@]}"; do
        echo "   - $file"
    done
    exit 1
fi

# Check Docker installation
echo ""
echo "Checking Docker installation..."

if ! command -v docker &> /dev/null; then
    echo "ERROR: Docker is not installed"
    echo "   Please install Docker: https://docs.docker.com/get-docker/"
    exit 1
else
    echo "SUCCESS: Docker is installed: $(docker --version)"
fi

if ! command -v docker-compose &> /dev/null && ! docker compose version &> /dev/null; then
    echo "ERROR: Docker Compose is not installed"
    echo "   Please install Docker Compose: https://docs.docker.com/compose/install/"
    exit 1
else
    if command -v docker-compose &> /dev/null; then
        echo "SUCCESS: Docker Compose is installed: $(docker-compose --version)"
    else
        echo "SUCCESS: Docker Compose is installed: $(docker compose version)"
    fi
fi

# Check if Docker daemon is running
if ! docker info &> /dev/null; then
    echo "ERROR: Docker daemon is not running"
    echo "   Please start Docker Desktop or the Docker daemon"
    exit 1
else
    echo "SUCCESS: Docker daemon is running"
fi

# Check port availability
echo ""
echo "Checking port availability..."

check_port() {
    local port=$1
    if lsof -Pi :$port -sTCP:LISTEN -t >/dev/null 2>&1; then
        echo "WARNING: Port $port is in use"
        return 1
    else
        echo "SUCCESS: Port $port is available"
        return 0
    fi
}

ports_ok=true
check_port 3000 || ports_ok=false
check_port 3001 || ports_ok=false
check_port 8081 || ports_ok=false

if [ "$ports_ok" = false ]; then
    echo "   Some ports are in use. You may need to stop conflicting services."
fi

# Check if scripts are executable
echo ""
echo "Checking script permissions..."

if [ -x "start.sh" ]; then
    echo "SUCCESS: start.sh is executable"
else
    echo "WARNING: start.sh is not executable (run: chmod +x start.sh)"
fi

if [ -x "bench/run_bench.sh" ]; then
    echo "SUCCESS: bench/run_bench.sh is executable"
else
    echo "WARNING: bench/run_bench.sh is not executable (run: chmod +x bench/run_bench.sh)"
fi

# Check Node.js for benchmarking (optional)
echo ""
echo "Checking benchmark dependencies (optional)..."

if command -v node &> /dev/null; then
    echo "SUCCESS: Node.js is installed: $(node --version)"
    
    if node -e "require('puppeteer')" 2>/dev/null; then
        echo "SUCCESS: Puppeteer is available for full benchmarks"
    else
        echo "WARNING: Puppeteer not installed (run: npm install puppeteer for full benchmarks)"
    fi
else
    echo "WARNING: Node.js not installed (simplified benchmarks will be used)"
fi

# Check Python for model download (optional)
echo ""
echo "Checking Python for model download (optional)..."

if command -v python3 &> /dev/null; then
    echo "SUCCESS: Python3 is installed: $(python3 --version)"
elif command -v python &> /dev/null; then
    echo "SUCCESS: Python is installed: $(python --version)"
else
    echo "WARNING: Python not installed (manual model download may be required)"
fi

# Summary
echo ""
echo "Setup Validation Summary"
echo "=========================="

if [ ${#missing_files[@]} -eq 0 ] && command -v docker &> /dev/null && docker info &> /dev/null; then
    echo "SUCCESS: Setup is ready!"
    echo ""
    echo "To start the demo:"
    echo "   ./start.sh          # WASM mode"
    echo "   ./start.sh server   # Server mode"
    echo ""
    echo "To run benchmarks:"
    echo "   ./bench/run_bench.sh --duration 30 --mode wasm"
    echo ""
    echo "For more details, see DOCKER_SETUP.md"
else
    echo "ERROR: Setup has issues that need to be resolved"
    exit 1
fi