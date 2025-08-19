#!/usr/bin/env python3
"""
Object Detection Server using aiortc and ONNX Runtime
Provides high-performance CPU-based inference for real-time object detection
"""

import asyncio
import json
import logging
import time
from typing import Dict, List, Optional
import uuid

import cv2
import numpy as np
from aiortc import RTCPeerConnection, RTCSessionDescription, VideoStreamTrack
from aiortc.contrib.media import MediaPlayer, MediaRelay
from aiohttp import web, WSMsgType
import aiohttp_cors
import onnxruntime as ort

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# COCO class names (same as frontend)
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

class ObjectDetector:
    """ONNX-based object detection using YOLOv8 or similar model"""
    
    def __init__(self, model_path: str = "models/yolov11n.onnx"):
        self.model_path = model_path
        self.session = None
        self.input_shape = (640, 640)  # Standard YOLO input size
        self.confidence_threshold = 0.3
        self.nms_threshold = 0.5
        
    async def initialize(self):
        """Initialize the ONNX Runtime session"""
        try:
            # Use CPU provider for better compatibility
            providers = ['CPUExecutionProvider']
            self.session = ort.InferenceSession(self.model_path, providers=providers)
            
            # Get model input/output info
            self.input_name = self.session.get_inputs()[0].name
            self.output_names = [output.name for output in self.session.get_outputs()]
            
            logger.info(f"Model loaded: {self.model_path}")
            logger.info(f"Input: {self.input_name}")
            logger.info(f"Outputs: {self.output_names}")
            
        except Exception as e:
            logger.error(f"Failed to load model: {e}")
            # Fallback to a simple mock detector for development
            self.session = None
            logger.warning("Using mock detector for development")
    
    def preprocess_image(self, image: np.ndarray) -> np.ndarray:
        """Preprocess image for YOLO model"""
        # Resize image to model input size
        resized = cv2.resize(image, self.input_shape)
        
        # Convert BGR to RGB
        rgb = cv2.cvtColor(resized, cv2.COLOR_BGR2RGB)
        
        # Normalize to [0, 1] and convert to float32
        normalized = rgb.astype(np.float32) / 255.0
        
        # Add batch dimension and transpose to NCHW format
        input_tensor = np.transpose(normalized, (2, 0, 1))
        input_tensor = np.expand_dims(input_tensor, axis=0)
        
        return input_tensor
    
    def postprocess_detections(self, outputs: List[np.ndarray], orig_shape: tuple) -> List[Dict]:
        """Post-process YOLO outputs to get detections"""
        if not outputs or len(outputs) == 0:
            return []
        
        # YOLOv8 output format: [batch, 84, 8400] where 84 = 4 (bbox) + 80 (classes)
        predictions = outputs[0][0]  # Remove batch dimension
        
        # Transpose to [8400, 84]
        predictions = predictions.T
        
        detections = []
        orig_h, orig_w = orig_shape[:2]
        
        for pred in predictions:
            # Extract bbox and confidence scores
            x_center, y_center, width, height = pred[:4]
            class_scores = pred[4:]
            
            # Get the class with highest confidence
            class_id = np.argmax(class_scores)
            confidence = class_scores[class_id]
            
            if confidence > self.confidence_threshold:
                # Convert from center format to corner format
                x1 = (x_center - width / 2) / self.input_shape[0]
                y1 = (y_center - height / 2) / self.input_shape[1]
                x2 = (x_center + width / 2) / self.input_shape[0]
                y2 = (y_center + height / 2) / self.input_shape[1]
                
                # Ensure coordinates are in [0, 1] range
                x1 = max(0, min(1, x1))
                y1 = max(0, min(1, y1))
                x2 = max(0, min(1, x2))
                y2 = max(0, min(1, y2))
                
                if x1 < x2 and y1 < y2:  # Valid bbox
                    detections.append({
                        "label": COCO_CLASSES[class_id] if class_id < len(COCO_CLASSES) else f"class_{class_id}",
                        "score": float(confidence),
                        "xmin": float(x1),
                        "ymin": float(y1),
                        "xmax": float(x2),
                        "ymax": float(y2)
                    })
        
        return detections
    
    def mock_detect(self, image: np.ndarray) -> List[Dict]:
        """Mock detection for development when no model is available"""
        # Return a fake person detection for testing
        return [{
            "label": "person",
            "score": 0.85,
            "xmin": 0.2,
            "ymin": 0.1,
            "xmax": 0.8,
            "ymax": 0.9
        }]
    
    async def detect(self, image: np.ndarray, frame_id: str, capture_ts: int) -> Dict:
        """Run object detection on image"""
        recv_ts = int(time.time() * 1000)
        
        try:
            if self.session is None:
                # Use mock detection for development
                detections = self.mock_detect(image)
                inference_ts = int(time.time() * 1000)
            else:
                # Preprocess image
                input_tensor = self.preprocess_image(image)
                
                # Run inference
                inference_start = time.time()
                outputs = self.session.run(self.output_names, {self.input_name: input_tensor})
                inference_ts = int(time.time() * 1000)
                
                # Post-process results
                detections = self.postprocess_detections(outputs, image.shape)
            
            return {
                "frame_id": frame_id,
                "capture_ts": capture_ts,
                "recv_ts": recv_ts,
                "inference_ts": inference_ts,
                "detections": detections
            }
            
        except Exception as e:
            logger.error(f"Detection failed: {e}")
            return {
                "frame_id": frame_id,
                "capture_ts": capture_ts,
                "recv_ts": recv_ts,
                "inference_ts": int(time.time() * 1000),
                "detections": []
            }

class DetectionVideoTrack(VideoStreamTrack):
    """Video track that processes frames for object detection"""
    
    def __init__(self, track: VideoStreamTrack, detector: ObjectDetector, websocket):
        super().__init__()
        self.track = track
        self.detector = detector
        self.websocket = websocket
        self.frame_count = 0
    
    async def recv(self):
        """Receive and process video frame"""
        frame = await self.track.recv()
        self.frame_count += 1
        
        # Convert frame to numpy array
        img = frame.to_ndarray(format="bgr24")
        
        # Generate frame ID and capture timestamp
        frame_id = f"frame_{self.frame_count}"
        capture_ts = int(time.time() * 1000)
        
        # Run detection
        result = await self.detector.detect(img, frame_id, capture_ts)
        
        # Send result via WebSocket
        if self.websocket and not self.websocket.closed:
            try:
                await self.websocket.send_str(json.dumps(result))
            except Exception as e:
                logger.error(f"Failed to send detection result: {e}")
        
        return frame

# Global state
detector = ObjectDetector()
peer_connections = set()
websocket_connections = set()

async def websocket_handler(request):
    """Handle WebSocket connections for detection results"""
    ws = web.WebSocketResponse()
    await ws.prepare(request)
    
    websocket_connections.add(ws)
    logger.info(f"WebSocket connected. Total connections: {len(websocket_connections)}")
    
    try:
        async for msg in ws:
            if msg.type == WSMsgType.TEXT:
                try:
                    data = json.loads(msg.data)
                    logger.info(f"Received WebSocket message: {data}")
                except json.JSONDecodeError:
                    logger.error(f"Invalid JSON received: {msg.data}")
            elif msg.type == WSMsgType.ERROR:
                logger.error(f"WebSocket error: {ws.exception()}")
    except Exception as e:
        logger.error(f"WebSocket handler error: {e}")
    finally:
        websocket_connections.discard(ws)
        logger.info(f"WebSocket disconnected. Total connections: {len(websocket_connections)}")
    
    return ws

async def offer_handler(request):
    """Handle WebRTC offer from client"""
    params = await request.json()
    offer = RTCSessionDescription(sdp=params["sdp"], type=params["type"])
    
    pc = RTCPeerConnection()
    peer_connections.add(pc)
    
    @pc.on("connectionstatechange")
    async def on_connectionstatechange():
        logger.info(f"Connection state is {pc.connectionState}")
        if pc.connectionState == "closed":
            peer_connections.discard(pc)
    
    @pc.on("track")
    async def on_track(track):
        logger.info(f"Received track: {track.kind}")
        
        if track.kind == "video":
            # Get WebSocket connection for this peer (simplified - in production, you'd need proper pairing)
            ws = next(iter(websocket_connections), None)
            
            # Create detection track
            detection_track = DetectionVideoTrack(track, detector, ws)
            
            # Add track to peer connection (for potential forwarding)
            pc.addTrack(detection_track)
    
    # Set remote description
    await pc.setRemoteDescription(offer)
    
    # Create answer
    answer = await pc.createAnswer()
    await pc.setLocalDescription(answer)
    
    return web.json_response({
        "sdp": pc.localDescription.sdp,
        "type": pc.localDescription.type
    })

async def health_handler(request):
    """Health check endpoint"""
    return web.json_response({
        "status": "healthy",
        "detector_ready": detector.session is not None,
        "peer_connections": len(peer_connections),
        "websocket_connections": len(websocket_connections)
    })

async def init_app():
    """Initialize the web application"""
    # Initialize detector
    await detector.initialize()
    
    # Create web app
    app = web.Application()
    
    # Setup CORS
    cors = aiohttp_cors.setup(app, defaults={
        "*": aiohttp_cors.ResourceOptions(
            allow_credentials=True,
            expose_headers="*",
            allow_headers="*",
            allow_methods="*"
        )
    })
    
    # Add routes
    app.router.add_post("/offer", offer_handler)
    app.router.add_get("/ws", websocket_handler)
    app.router.add_get("/health", health_handler)
    
    # Add CORS to all routes
    for route in list(app.router.routes()):
        cors.add(route)
    
    return app

async def cleanup_connections():
    """Cleanup connections on shutdown"""
    # Close all peer connections
    for pc in peer_connections.copy():
        await pc.close()
    
    # Close all WebSocket connections
    for ws in websocket_connections.copy():
        if not ws.closed:
            await ws.close()

if __name__ == "__main__":
    import argparse
    
    parser = argparse.ArgumentParser(description="Object Detection Server")
    parser.add_argument("--host", default="0.0.0.0", help="Host to bind to")
    parser.add_argument("--port", type=int, default=8080, help="Port to bind to")
    parser.add_argument("--model", default="models/yolov8n.onnx", help="Path to ONNX model")
    
    args = parser.parse_args()
    
    # Update detector model path
    detector.model_path = args.model
    
    # Create and run app
    app = init_app()
    
    try:
        web.run_app(app, host=args.host, port=args.port)
    except KeyboardInterrupt:
        logger.info("Shutting down...")
    finally:
        # Cleanup
        loop = asyncio.get_event_loop()
        loop.run_until_complete(cleanup_connections())