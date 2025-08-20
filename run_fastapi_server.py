#!/usr/bin/env python3
"""
Startup script for the optimized FastAPI object detection server
"""

import uvicorn
import argparse
import sys
import os

def main():
    parser = argparse.ArgumentParser(description="FastAPI Object Detection Server")
    parser.add_argument("--host", default="0.0.0.0", help="Host to bind to")
    parser.add_argument("--port", type=int, default=8081, help="Port to bind to")
    parser.add_argument("--model", default="server/models/yolov8n.onnx", help="Path to ONNX model")
    parser.add_argument("--workers", type=int, default=1, help="Number of worker processes")
    parser.add_argument("--reload", action="store_true", help="Enable auto-reload for development")
    parser.add_argument("--log-level", default="info", choices=["debug", "info", "warning", "error"])
    
    args = parser.parse_args()
    
    # Set model path as environment variable so the app can access it
    os.environ["MODEL_PATH"] = args.model
    
    print(f"Starting FastAPI Object Detection Server...")
    print(f"Host: {args.host}")
    print(f"Port: {args.port}")
    print(f"Model: {args.model}")
    print(f"Workers: {args.workers}")
    print(f"Log level: {args.log_level}")
    
    # Run with optimized settings
    uvicorn.run(
        "server.main_fastapi:app",
        host=args.host,
        port=args.port,
        workers=args.workers if not args.reload else 1,  # Single worker for reload
        reload=args.reload,
        http="httptools",  # Use httptools for faster HTTP parsing
        log_level=args.log_level,
        access_log=False,  # Disable access logs for better performance
        server_header=False,  # Disable server header for slight performance gain
        date_header=False,  # Disable date header for slight performance gain
    )

if __name__ == "__main__":
    main()