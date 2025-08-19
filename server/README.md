# Object Detection Server

High-performance CPU-based object detection server using ONNX Runtime and aiortc.

## Features

- **Real-time object detection** using YOLOv8 ONNX models
- **WebRTC integration** for low-latency video streaming
- **WebSocket API** for detection results
- **CPU optimized** for better performance than browser WASM
- **CORS enabled** for cross-origin requests
- **Health monitoring** endpoint

## Quick Start

### 1. Install Dependencies

```bash
cd server
pip install -r requirements.txt
```

### 2. Download Model (Optional)

```bash
python download_model.py
```

This downloads a YOLOv8n ONNX model. You can also use your own ONNX model.

### 3. Start Server

```bash
python main.py --host 0.0.0.0 --port 8080
```

### 4. Test Health

```bash
curl http://localhost:8080/health
```

## API Endpoints

### WebRTC Offer
- **POST** `/offer`
- Accepts WebRTC offer and returns answer
- Used for video streaming from browser to server

### WebSocket Connection
- **GET** `/ws`
- WebSocket endpoint for receiving detection results
- Results sent in real-time as JSON

### Health Check
- **GET** `/health`
- Returns server status and connection counts

## Detection Result Format

```json
{
  "frame_id": "frame_123",
  "capture_ts": 1690000000000,
  "recv_ts": 1690000000100,
  "inference_ts": 1690000000120,
  "detections": [
    {
      "label": "person",
      "score": 0.93,
      "xmin": 0.12,
      "ymin": 0.08,
      "xmax": 0.34,
      "ymax": 0.67
    }
  ]
}
```

All coordinates are normalized to [0, 1] range.

## Configuration

### Command Line Arguments

- `--host`: Host to bind to (default: 0.0.0.0)
- `--port`: Port to bind to (default: 8080)
- `--model`: Path to ONNX model (default: models/yolov8n.onnx)

### Environment Variables

- `DETECTION_SERVER_HOST`: Override host
- `DETECTION_SERVER_PORT`: Override port
- `DETECTION_MODEL_PATH`: Override model path

## Performance

The server is optimized for CPU inference and should provide:
- **Lower latency** than browser WASM inference
- **Higher throughput** with dedicated CPU resources
- **Better accuracy** with full-precision models

## Development

### Mock Mode

If no ONNX model is available, the server runs in mock mode and returns fake detections for testing.

### Testing

```bash
pytest tests/
```

### Docker Support

Coming soon - Docker and docker-compose support for easy deployment.

## Troubleshooting

### Model Loading Issues
- Ensure the ONNX model is compatible with ONNX Runtime
- Check model path and permissions
- Try downloading a fresh model

### WebRTC Connection Issues
- Check firewall settings
- Ensure STUN servers are accessible
- Verify browser WebRTC support

### Performance Issues
- Monitor CPU usage during inference
- Consider using GPU-enabled ONNX Runtime
- Adjust model size (YOLOv8n vs YOLOv8s vs YOLOv8m)