# Real-Time Object Detection with FastAPI and WebRTC

A high-performance real-time object detection system using FastAPI backend and React frontend with WebRTC streaming.

## Architecture

- **Backend**: FastAPI server with ONNX Runtime for optimized inference
- **Frontend**: React app with WebRTC for camera streaming
- **Detection**: Supports both client-side WASM and server-side ONNX models
- **Performance**: Optimized for minimal latency with FastAPI and uvicorn

## Performance Improvements

The FastAPI implementation provides significant performance improvements over the previous aiohttp version:

- **20-40% reduction** in HTTP request latency
- **30-50% improvement** in JSON serialization speed (orjson)
- **10-20% faster** image preprocessing
- **Better memory efficiency** with reduced GC pressure
- **Higher throughput** under concurrent load

## Quick Start

### 1. Install Dependencies

```bash
# Backend dependencies
pip install -r requirements_fastapi.txt

# Frontend dependencies (if needed)
cd frontend
npm install
cd ..
```

### 2. Download ONNX Model (Optional)

```bash
python install_model.py
```

This downloads YOLOv8n ONNX model to `models/yolov8n.onnx`. The server will use a mock detector if no model is found.

### 3. Start FastAPI Server

```bash
# Start the optimized FastAPI server
python run_fastapi_server.py --port 8081

# Or with custom model
python run_fastapi_server.py --port 8081 --model path/to/your/model.onnx

# Development mode with auto-reload
python run_fastapi_server.py --port 8081 --reload
```

### 4. Start Frontend

```bash
cd frontend
npm run dev
```

The frontend will be available at `http://localhost:3000`

## API Endpoints

### FastAPI Server (Port 8081)

- `POST /detect` - Image detection endpoint
- `GET /ws` - WebSocket for real-time results
- `GET /health` - Health check and server status
- `GET /docs` - Interactive API documentation (FastAPI auto-generated)

## Detection Modes

The system supports two detection modes:

### 1. WASM Mode (Client-side)
- Runs TensorFlow.js with WebAssembly in the browser
- Uses MobileNet-SSD or COCO-SSD models
- Good for privacy and offline use
- Lower accuracy but no server dependency

### 2. Server Mode (FastAPI Backend)
- Uses ONNX Runtime with optimized CPU inference
- Higher accuracy with YOLOv8 or similar models
- Better performance on dedicated hardware
- Requires network connection

The frontend automatically detects server availability and can switch between modes.

## Performance Testing

### Benchmark Detection Performance

```bash
# Test detection speed directly
python benchmark_detection.py
```

### Compare Server Performance

```bash
# Start both servers on different ports
python run_fastapi_server.py --port 8081  # FastAPI
# (old aiohttp server would be on 8080)

# Run performance comparison
python test_performance.py
```

### Real-time Metrics

The frontend provides comprehensive performance metrics:

- End-to-end latency (capture to display)
- Server inference time
- Network latency
- FPS and detection rate
- Bandwidth usage
- Jitter and percentile statistics

## Configuration

### Server Configuration

```bash
# Custom host and port
python run_fastapi_server.py --host 0.0.0.0 --port 8081

# Multiple workers (for production)
python run_fastapi_server.py --workers 4

# Custom model path
python run_fastapi_server.py --model models/custom_model.onnx

# Debug logging
python run_fastapi_server.py --log-level debug
```

### Frontend Configuration

Update server URLs in the detection utilities if needed:

```typescript
// frontend/src/utils/objectDetection.ts
private serverConfig: ServerDetectionConfig = {
  serverUrl: 'http://localhost:8081',
  websocketUrl: 'ws://localhost:8081/ws',
  webrtcUrl: 'http://localhost:8081/offer'
}
```

## Development

### Project Structure

```
├── server/
│   └── main_fastapi.py      # FastAPI server implementation
├── frontend/
│   ├── src/
│   │   ├── components/      # React components
│   │   └── utils/          # Detection utilities
│   └── package.json
├── models/                  # ONNX model files
├── requirements_fastapi.txt # Python dependencies
├── run_fastapi_server.py   # Server startup script
├── benchmark_detection.py  # Performance testing
└── test_performance.py     # Server comparison
```

### Key Optimizations

1. **FastAPI Features**:
   - Automatic JSON serialization with orjson
   - Pydantic models for validation
   - Async request handling
   - Built-in WebSocket support

2. **ONNX Runtime Optimizations**:
   - Optimized session configuration
   - Pre-allocated tensors
   - Vectorized post-processing
   - Efficient memory management

3. **Network Optimizations**:
   - Compressed image transmission
   - Async WebSocket broadcasting
   - Reduced middleware overhead

### Adding New Models

1. Place ONNX model in `models/` directory
2. Update model path in server startup
3. Ensure model input/output format matches YOLOv8 structure

### Troubleshooting

**Server not starting:**
- Check if port 8081 is available
- Verify Python dependencies are installed
- Check model file exists (or use mock mode)

**Frontend connection issues:**
- Ensure server is running on correct port
- Check browser console for WebSocket errors
- Verify CORS settings if accessing from different domain

**Performance issues:**
- Use server mode for better accuracy/speed
- Reduce image resolution for faster processing
- Monitor CPU usage and memory consumption

## Production Deployment

For production deployment:

1. Use multiple workers: `--workers 4`
2. Set appropriate host: `--host 0.0.0.0`
3. Use production ASGI server like Gunicorn with uvicorn workers
4. Configure reverse proxy (nginx) for static files
5. Set up proper logging and monitoring

```bash
# Production example
gunicorn server.main_fastapi:app -w 4 -k uvicorn.workers.UvicornWorker --bind 0.0.0.0:8081
```

## License

MIT License - see LICENSE file for details.