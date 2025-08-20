#!/usr/bin/env python3
"""
High-Performance Object Detection Server using FastAPI and ONNX Runtime
Optimized for minimal latency in real-time object detection
"""

import asyncio
import logging
import time
from typing import Dict, List, Optional
import uuid
from contextlib import asynccontextmanager

import cv2
import numpy as np
from fastapi import FastAPI, File, UploadFile, Form, WebSocket, WebSocketDisconnect, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
import uvicorn
import onnxruntime as ort
from pydantic import BaseModel
import orjson

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# COCO class names
COCO_CLASSES = [
    'person', 'bicycle', 'car', 'motorcycle', 'airplane', 'bus', 'train', 'truck', 'boat',
    'traffic light', 'fire hydrant', 'stop sign', 'parking meter', 'bench', 'bird', 'cat',
    'dog', 'horse', 'sheep', 'cow', 'elephant', 'bear', 'zebra', 'giraffe', 'backpack',
    'umbrella', 'handbag', 'tie', 'suitcase', 'frisbee', 'skis', 'snowboard', 'sports ball',
    'kite', 'baseball bat', 'baseball glove', 'skateboard', 'surfboard', 'tennis racket',
    'bottle', 'wine glass', 'cup', 'fork', 'knife', 'spoon', 'bowl', 'banana', 'apple',
    'sandwich', 'orange', 'broccoli', 'carrot', 'hot dog', 'pizza', 'donut', 'cake',
    'chair', 'couch', 'potted plant', 'bed', 'dining table', 'toilet', 'tv', 'laptop',
    'mouse', 'remote', 'keyboard', 'cell phone', 'microwave', 'oven', 'toaster', 'sink',
    'refrigerator', 'book', 'clock', 'vase', 'scissors', 'teddy bear', 'hair drier', 'toothbrush'
]

# Pydantic models for better performance and validation
class Detection(BaseModel):
    label: str
    score: float
    xmin: float
    ymin: float
    xmax: float
    ymax: float

class DetectionResult(BaseModel):
    frame_id: str
    capture_ts: int
    recv_ts: int
    inference_ts: int
    detections: List[Detection]

class HealthResponse(BaseModel):
    status: str
    detector_ready: bool
    websocket_connections: int

class ObjectDetector:
    """Optimized ONNX-based object detection"""
    
    def __init__(self, model_path: str = "models/yolov8n.onnx"):
        self.model_path = model_path
        self.session = None
        self.input_shape = (640, 640)
        self.confidence_threshold = 0.3
        self.nms_threshold = 0.5
        
        # Pre-allocate arrays for better performance
        self._input_tensor = None
        
    async def initialize(self):
        """Initialize the ONNX Runtime session with optimizations"""
        try:
            # Optimized session options
            sess_options = ort.SessionOptions()
            sess_options.intra_op_num_threads = 4  # Adjust based on your CPU
            sess_options.inter_op_num_threads = 2
            sess_options.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
            sess_options.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
            
            # Use optimized providers
            providers = [
                ('CPUExecutionProvider', {
                    'arena_extend_strategy': 'kSameAsRequested',
                    'enable_cpu_mem_arena': True,
                })
            ]
            
            self.session = ort.InferenceSession(
                self.model_path, 
                sess_options=sess_options,
                providers=providers
            )
            
            # Get model info
            self.input_name = self.session.get_inputs()[0].name
            self.output_names = [output.name for output in self.session.get_outputs()]
            
            # Pre-allocate input tensor
            self._input_tensor = np.zeros((1, 3, *self.input_shape), dtype=np.float32)
            
            logger.info(f"Optimized model loaded: {self.model_path}")
            
        except Exception as e:
            logger.error(f"Failed to load model: {e}")
            self.session = None
            logger.warning("Using mock detector for development")
    
    def preprocess_image_optimized(self, image: np.ndarray) -> np.ndarray:
        """Optimized preprocessing with minimal memory allocation"""
        # Resize with optimized interpolation
        resized = cv2.resize(image, self.input_shape, interpolation=cv2.INTER_LINEAR)
        
        # Convert BGR to RGB and normalize in one step
        rgb_normalized = cv2.cvtColor(resized, cv2.COLOR_BGR2RGB).astype(np.float32) / 255.0
        
        # Transpose and assign to pre-allocated tensor
        self._input_tensor[0] = np.transpose(rgb_normalized, (2, 0, 1))
        
        return self._input_tensor
    
    def postprocess_detections_optimized(self, outputs: List[np.ndarray]) -> List[Dict]:
        """Optimized post-processing with vectorized operations"""
        if not outputs or len(outputs) == 0:
            return []
        
        predictions = outputs[0][0].T  # [8400, 84]
        
        # Vectorized confidence filtering
        class_scores = predictions[:, 4:]
        max_scores = np.max(class_scores, axis=1)
        valid_mask = max_scores > self.confidence_threshold
        
        if not np.any(valid_mask):
            return []
        
        # Filter predictions
        valid_predictions = predictions[valid_mask]
        valid_class_scores = class_scores[valid_mask]
        valid_max_scores = max_scores[valid_mask]
        class_ids = np.argmax(valid_class_scores, axis=1)
        
        # Vectorized bbox conversion
        centers_widths = valid_predictions[:, :4]
        x_centers, y_centers, widths, heights = centers_widths.T
        
        x1 = (x_centers - widths / 2) / self.input_shape[0]
        y1 = (y_centers - heights / 2) / self.input_shape[1]
        x2 = (x_centers + widths / 2) / self.input_shape[0]
        y2 = (y_centers + heights / 2) / self.input_shape[1]
        
        # Clip coordinates
        x1 = np.clip(x1, 0, 1)
        y1 = np.clip(y1, 0, 1)
        x2 = np.clip(x2, 0, 1)
        y2 = np.clip(y2, 0, 1)
        
        # Filter valid bboxes
        valid_bbox_mask = (x1 < x2) & (y1 < y2)
        
        detections = []
        for i in np.where(valid_bbox_mask)[0]:
            class_id = class_ids[i]
            detections.append({
                "label": COCO_CLASSES[class_id] if class_id < len(COCO_CLASSES) else f"class_{class_id}",
                "score": float(valid_max_scores[i]),
                "xmin": float(x1[i]),
                "ymin": float(y1[i]),
                "xmax": float(x2[i]),
                "ymax": float(y2[i])
            })
        
        return detections
    
    def mock_detect(self) -> List[Dict]:
        """Optimized mock detection"""
        return [{
            "label": "person",
            "score": 0.85,
            "xmin": 0.2,
            "ymin": 0.1,
            "xmax": 0.8,
            "ymax": 0.9
        }]
    
    async def detect(self, image: np.ndarray, frame_id: str, capture_ts: int) -> DetectionResult:
        """Optimized detection with minimal overhead"""
        recv_ts = int(time.time() * 1000)
        
        try:
            if self.session is None:
                detections = self.mock_detect()
                inference_ts = int(time.time() * 1000)
            else:
                # Optimized preprocessing
                input_tensor = self.preprocess_image_optimized(image)
                
                # Run inference
                inference_start = time.time()
                outputs = self.session.run(self.output_names, {self.input_name: input_tensor})
                inference_time = (time.time() - inference_start) * 1000
                inference_ts = int(time.time() * 1000)
                
                # Optimized post-processing
                detections = self.postprocess_detections_optimized(outputs)
                
                logger.info(f"Frame {frame_id}: inference={inference_time:.1f}ms, detections={len(detections)}")
            
            return DetectionResult(
                frame_id=frame_id,
                capture_ts=capture_ts,
                recv_ts=recv_ts,
                inference_ts=inference_ts,
                detections=[Detection(**det) for det in detections]
            )
            
        except Exception as e:
            logger.error(f"Detection failed: {e}")
            return DetectionResult(
                frame_id=frame_id,
                capture_ts=capture_ts,
                recv_ts=recv_ts,
                inference_ts=int(time.time() * 1000),
                detections=[]
            )

# Global state
import os
model_path = os.getenv("MODEL_PATH", "models/yolov8n.onnx")
detector = ObjectDetector(model_path)
websocket_connections = set()

class ConnectionManager:
    """Optimized WebSocket connection manager"""
    
    def __init__(self):
        self.active_connections: List[WebSocket] = []
    
    async def connect(self, websocket: WebSocket):
        await websocket.accept()
        self.active_connections.append(websocket)
        websocket_connections.add(websocket)
        logger.info(f"WebSocket connected. Total: {len(self.active_connections)}")
    
    def disconnect(self, websocket: WebSocket):
        if websocket in self.active_connections:
            self.active_connections.remove(websocket)
        websocket_connections.discard(websocket)
        logger.info(f"WebSocket disconnected. Total: {len(self.active_connections)}")
    
    async def send_json(self, data: dict, websocket: WebSocket = None):
        """Send JSON data to specific websocket or all connections"""
        if websocket:
            try:
                await websocket.send_json(data)
            except Exception as e:
                logger.error(f"Failed to send to specific websocket: {e}")
                self.disconnect(websocket)
        else:
            # Send to all connections
            disconnected = []
            for connection in self.active_connections:
                try:
                    await connection.send_json(data)
                except Exception as e:
                    logger.error(f"Failed to send to websocket: {e}")
                    disconnected.append(connection)
            
            # Clean up disconnected connections
            for conn in disconnected:
                self.disconnect(conn)

manager = ConnectionManager()

@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application lifespan management"""
    # Startup
    await detector.initialize()
    logger.info("FastAPI Object Detection Server started")
    yield
    # Shutdown
    logger.info("Shutting down...")

# Create FastAPI app with optimizations
app = FastAPI(
    title="Object Detection Server",
    description="High-performance object detection with FastAPI",
    version="2.0.0",
    lifespan=lifespan
)

# Optimized CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    """Optimized WebSocket endpoint for detection results"""
    await manager.connect(websocket)
    try:
        while True:
            # Keep connection alive and handle any incoming messages
            data = await websocket.receive_text()
            logger.debug(f"Received WebSocket message: {data}")
    except WebSocketDisconnect:
        manager.disconnect(websocket)
    except Exception as e:
        logger.error(f"WebSocket error: {e}")
        manager.disconnect(websocket)

@app.post("/detect", response_model=DetectionResult)
async def detect_image(
    image: UploadFile = File(...),
    frame_id: str = Form(...),
    capture_ts: Optional[int] = Form(None)
):
    """Optimized image detection endpoint"""
    if capture_ts is None:
        capture_ts = int(time.time() * 1000)
    
    try:
        # Read image data efficiently
        image_data = await image.read()
        
        # Decode image
        nparr = np.frombuffer(image_data, np.uint8)
        img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
        
        if img is None:
            raise HTTPException(status_code=400, detail="Invalid image data")
        
        # Run detection
        result = await detector.detect(img, frame_id, capture_ts)
        
        # Send to WebSocket connections asynchronously
        if manager.active_connections:
            asyncio.create_task(manager.send_json(result.dict()))
        
        return result
        
    except Exception as e:
        logger.error(f"Detection endpoint error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/health", response_model=HealthResponse)
async def health_check():
    """Health check endpoint"""
    return HealthResponse(
        status="healthy",
        detector_ready=detector.session is not None,
        websocket_connections=len(websocket_connections)
    )

if __name__ == "__main__":
    import argparse
    
    parser = argparse.ArgumentParser(description="FastAPI Object Detection Server")
    parser.add_argument("--host", default="0.0.0.0", help="Host to bind to")
    parser.add_argument("--port", type=int, default=8081, help="Port to bind to")
    parser.add_argument("--model", default="models/yolov8n.onnx", help="Path to ONNX model")
    parser.add_argument("--workers", type=int, default=1, help="Number of worker processes")
    
    args = parser.parse_args()
    
    # Update detector model path
    detector.model_path = args.model
    
    # Run with uvicorn for optimal performance
    uvicorn.run(
        "main_fastapi:app",
        host=args.host,
        port=args.port,
        workers=args.workers,
        http="httptools",  # Use httptools for faster HTTP parsing
        log_level="info",
        access_log=False  # Disable access logs for better performance
    )