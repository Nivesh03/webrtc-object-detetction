#!/usr/bin/env python3
"""
Convenience script to start the object detection server
"""

import argparse
import asyncio
import os
import sys
from pathlib import Path

def check_dependencies():
    """Check if required dependencies are installed"""
    try:
        import aiohttp
        import aiortc
        import cv2
        import numpy as np
        import onnxruntime as ort
        print("✓ All dependencies are installed")
        return True
    except ImportError as e:
        print(f"✗ Missing dependency: {e}")
        print("Please run: pip install -r requirements.txt")
        return False

def check_model(model_path: str):
    """Check if model file exists"""
    if os.path.exists(model_path):
        print(f"✓ Model found: {model_path}")
        return True
    else:
        print(f"⚠ Model not found: {model_path}")
        print("Server will run in mock mode. To download a model, run:")
        print("  python download_model.py")
        return False

def main():
    parser = argparse.ArgumentParser(description="Start Object Detection Server")
    parser.add_argument("--host", default="0.0.0.0", help="Host to bind to")
    parser.add_argument("--port", type=int, default=8080, help="Port to bind to")
    parser.add_argument("--model", default="models/yolov8n.onnx", help="Path to ONNX model")
    parser.add_argument("--check-only", action="store_true", help="Only check dependencies and model")
    
    args = parser.parse_args()
    
    print("Object Detection Server Startup")
    print("=" * 40)
    
    # Check dependencies
    if not check_dependencies():
        sys.exit(1)
    
    # Check model
    model_exists = check_model(args.model)
    
    if args.check_only:
        print("\nCheck complete!")
        sys.exit(0 if model_exists else 1)
    
    # Set environment variables
    os.environ["DETECTION_SERVER_HOST"] = args.host
    os.environ["DETECTION_SERVER_PORT"] = str(args.port)
    os.environ["DETECTION_MODEL_PATH"] = args.model
    
    print(f"\nStarting server on {args.host}:{args.port}")
    print(f"Model: {args.model}")
    print("Press Ctrl+C to stop")
    print("-" * 40)
    
    # Import and run the main server
    try:
        from main import init_app, detector, cleanup_connections
        from aiohttp import web
        
        # Update detector model path
        detector.model_path = args.model
        
        # Create and run app
        async def run_server():
            app = await init_app()
            runner = web.AppRunner(app)
            await runner.setup()
            
            site = web.TCPSite(runner, args.host, args.port)
            await site.start()
            
            print(f"Server started at http://{args.host}:{args.port}")
            print("Health check: http://localhost:8080/health")
            
            # Keep running until interrupted
            try:
                while True:
                    await asyncio.sleep(1)
            except KeyboardInterrupt:
                print("\nShutting down...")
            finally:
                await cleanup_connections()
                await runner.cleanup()
        
        asyncio.run(run_server())
        
    except KeyboardInterrupt:
        print("\nServer stopped")
    except Exception as e:
        print(f"Error starting server: {e}")
        sys.exit(1)

if __name__ == "__main__":
    main()