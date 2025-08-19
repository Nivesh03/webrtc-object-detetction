#!/usr/bin/env python3
"""
Simple script to install the ONNX model for the detection server
"""

import os
import sys
from pathlib import Path

def main():
    print("Object Detection Model Installer")
    print("=" * 40)
    
    # Change to server directory
    server_dir = Path("server")
    if not server_dir.exists():
        print("Error: server directory not found")
        print("Please run this script from the project root directory")
        sys.exit(1)
    
    os.chdir(server_dir)
    
    # Check if model already exists
    model_path = Path("models/yolov8n.onnx")
    if model_path.exists():
        print(f"✓ Model already exists: {model_path}")
        print(f"  Size: {model_path.stat().st_size / (1024*1024):.1f} MB")
        
        response = input("\nDo you want to re-download? (y/N): ").lower()
        if response != 'y':
            print("Using existing model")
            return
        else:
            model_path.unlink()
            print("Removed existing model")
    
    # Import and run the download function
    try:
        from server.download_model import download_yolov8_model, verify_model
        
        print("\nDownloading YOLOv8n ONNX model...")
        model_path = download_yolov8_model()
        
        if model_path:
            print(f"\n✓ Model installation successful!")
            print(f"  Location: {model_path}")
            
            # Verify the model
            print("\nVerifying model...")
            if verify_model(model_path):
                print("\n🎉 Model is ready for use!")
                print("\nNext steps:")
                print("1. Start the detection server: python start_server.py")
                print("2. Or use the convenience script: ./start_detection_server.sh")
            else:
                print("\n⚠ Model verification failed, but you can still try using it")
        else:
            print("\n✗ Model installation failed")
            print("\nTroubleshooting:")
            print("1. Check your internet connection")
            print("2. Try running: pip install ultralytics")
            print("3. Manual download: https://github.com/ultralytics/assets/releases/")
            sys.exit(1)
            
    except ImportError as e:
        print(f"Error importing download module: {e}")
        sys.exit(1)
    except Exception as e:
        print(f"Unexpected error: {e}")
        sys.exit(1)

if __name__ == "__main__":
    main()