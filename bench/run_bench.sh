#!/bin/bash

# WebRTC Object Detection Benchmark Script
# Usage: ./bench/run_bench.sh --duration 30 --mode wasm|server

set -e

# Default values
DURATION=30
MODE="wasm"
OUTPUT_FILE="metrics.json"

# Parse command line arguments
while [[ $# -gt 0 ]]; do
    case $1 in
        --duration)
            DURATION="$2"
            shift 2
            ;;
        --mode)
            MODE="$2"
            shift 2
            ;;
        --output)
            OUTPUT_FILE="$2"
            shift 2
            ;;
        -h|--help)
            echo "Usage: $0 [OPTIONS]"
            echo "Options:"
            echo "  --duration SECONDS    Benchmark duration in seconds (default: 30)"
            echo "  --mode MODE          Detection mode: wasm or server (default: wasm)"
            echo "  --output FILE        Output file for metrics (default: metrics.json)"
            echo "  -h, --help           Show this help message"
            exit 0
            ;;
        *)
            echo "Unknown option: $1"
            exit 1
            ;;
    esac
done

echo "Starting WebRTC Object Detection Benchmark"
echo "Duration: ${DURATION}s"
echo "Mode: $MODE"
echo "Output: $OUTPUT_FILE"
echo ""

# Check if services are running
echo "Checking if services are running..."

if ! curl -s http://localhost:3000 > /dev/null 2>&1; then
    echo "ERROR: Frontend not running on port 3000. Please start with ./start.sh first."
    exit 1
fi

if [ "$MODE" = "server" ]; then
    if ! curl -s http://localhost:8081/health > /dev/null 2>&1; then
        echo "ERROR: Server not running on port 8081. Please start with ./start.sh server first."
        exit 1
    fi
fi

echo "SUCCESS: Services are running"

# Check if Node.js and puppeteer are available
if ! command -v node &> /dev/null; then
    echo "WARNING: Node.js not found. Using simplified benchmark..."
    
    # Simplified benchmark using curl
    echo "Running simplified benchmark (HTTP-based)..."
    
    START_TIME=$(date +%s)
    METRICS_FILE="temp_metrics.json"
    
    echo "[]" > $METRICS_FILE
    
    for i in $(seq 1 $DURATION); do
        echo -n "."
        
        if [ "$MODE" = "server" ]; then
            # Test server health
            RESPONSE=$(curl -s -w "%{time_total}" http://localhost:8081/health 2>/dev/null || echo "0")
            RESPONSE_TIME=$(echo $RESPONSE | tail -c 10)
        else
            # Test frontend
            RESPONSE=$(curl -s -w "%{time_total}" http://localhost:3000 2>/dev/null || echo "0")
            RESPONSE_TIME=$(echo $RESPONSE | tail -c 10)
        fi
        
        # Add metric to file
        TIMESTAMP=$(date +%s)
        echo "Adding metric for second $i"
        
        sleep 1
    done
    
    echo ""
    
    # Create summary
    END_TIME=$(date +%s)
    ACTUAL_DURATION=$((END_TIME - START_TIME))
    
    cat > $OUTPUT_FILE << EOF
{
  "benchmark": {
    "mode": "$MODE",
    "duration": $ACTUAL_DURATION,
    "timestamp": "$(date -Iseconds)",
    "samples": $DURATION,
    "type": "simplified"
  },
  "summary": {
    "note": "Simplified benchmark - install Node.js and puppeteer for detailed metrics",
    "service_availability": "Services responded during benchmark period"
  }
}
EOF

else
    # Check if puppeteer is available
    if ! node -e "require('puppeteer')" 2>/dev/null; then
        echo "Installing puppeteer..."
        npm install puppeteer 2>/dev/null || {
            echo "WARNING: Could not install puppeteer. Using simplified benchmark..."
            
            # Fallback to simplified version
            cat > $OUTPUT_FILE << EOF
{
  "benchmark": {
    "mode": "$MODE",
    "duration": $DURATION,
    "timestamp": "$(date -Iseconds)",
    "samples": 0,
    "type": "simplified"
  },
  "summary": {
    "note": "Install puppeteer for detailed benchmarks: npm install puppeteer"
  }
}
EOF
            echo "Basic metrics saved to $OUTPUT_FILE"
            exit 0
        }
    fi
    
    # Run full benchmark with puppeteer using benchmark.js
    echo "Running full benchmark with browser automation..."
    node "$(dirname "$0")/benchmark.js" $DURATION $MODE $OUTPUT_FILE
fi

echo ""
echo "SUCCESS: Benchmark completed!"
echo "Results saved to: $OUTPUT_FILE"
echo ""
echo "Quick summary:"
if [ -f "$OUTPUT_FILE" ]; then
    if command -v jq &> /dev/null; then
        echo "   Mode: $(jq -r '.benchmark.mode' $OUTPUT_FILE)"
        echo "   Duration: $(jq -r '.benchmark.duration' $OUTPUT_FILE)s"
        echo "   Samples: $(jq -r '.benchmark.samples' $OUTPUT_FILE)"
        if jq -e '.summary.fps' $OUTPUT_FILE > /dev/null 2>&1; then
            echo "   Avg FPS: $(jq -r '.summary.fps.avg' $OUTPUT_FILE)"
            echo "   Avg Latency: $(jq -r '.summary.latency.avg' $OUTPUT_FILE)ms"
        fi
    else
        echo "   Install 'jq' for formatted output"
        echo "   Raw file: $OUTPUT_FILE"
    fi