#!/usr/bin/env python3
"""
Download YOLOv8 ONNX model for object detection
"""

import os
import urllib.request
import subprocess
import sys
from pathlib import Path

def download_yolov8_model():
    """Download YOLOv8n ONNX model from official source"""
    
    models_dir = Path("models")
    models_dir.mkdir(exist_ok=True)
    
    model_path = models_dir / "yolov8n.onnx"
    
    if model_path.exists():
        print(f"Model already exists: {model_path}")
        print(f"Model size: {model_path.stat().st_size / (1024*1024):.1f} MB")
        return str(model_path)
    
    # Try multiple sources for YOLOv8n ONNX model
    model_urls = [
        "https://github.com/ultralytics/assets/releases/download/v8.2.0/yolov8n.onnx",
        "https://github.com/ultralytics/assets/releases/download/v8.1.0/yolov8n.onnx", 
        "https://github.com/ultralytics/assets/releases/download/v8.0.0/yolov8n.onnx",
        "https://github.com/ultralytics/assets/releases/download/v0.0.0/yolov8n.onnx"
    ]
    
    print(f"Downloading YOLOv8n model to {model_path}...")
    
    for i, model_url in enumerate(model_urls):
        try:
            print(f"Trying source {i+1}/{len(model_urls)}: {model_url}")
            
            # Add headers to avoid blocking
            req = urllib.request.Request(
                model_url,
                headers={
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
                }
            )
            
            with urllib.request.urlopen(req, timeout=30) as response:
                with open(model_path, 'wb') as f:
                    # Download in chunks to show progress
                    total_size = int(response.headers.get('Content-Length', 0))
                    downloaded = 0
                    chunk_size = 8192
                    
                    while True:
                        chunk = response.read(chunk_size)
                        if not chunk:
                            break
                        f.write(chunk)
                        downloaded += len(chunk)
                        
                        if total_size > 0:
                            progress = (downloaded / total_size) * 100
                            print(f"\rProgress: {progress:.1f}% ({downloaded}/{total_size} bytes)", end='')
                    
                    print()  # New line after progress
            
            # Verify the downloaded file
            if model_path.exists() and model_path.stat().st_size > 1000000:  # At least 1MB
                print(f"Model downloaded successfully: {model_path}")
                print(f"Model size: {model_path.stat().st_size / (1024*1024):.1f} MB")
                return str(model_path)
            else:
                print("Downloaded file seems too small, trying next source...")
                if model_path.exists():
                    model_path.unlink()
                continue
            
        except Exception as e:
            print(f"Failed to download from source {i+1}: {e}")
            if model_path.exists():
                model_path.unlink()  # Remove partial download
            continue
    
    # If all downloads failed, try using ultralytics package
    print("\nDirect download failed. Trying to generate model using ultralytics...")
    return generate_model_with_ultralytics(model_path)

def generate_model_with_ultralytics(model_path):
    """Generate ONNX model using ultralytics package"""
    try:
        print("Installing ultralytics package...")
        
        # Install ultralytics if not available
        try:
            import ultralytics
        except ImportError:
            print("Installing ultralytics...")
            subprocess.check_call([sys.executable, "-m", "pip", "install", "ultralytics"])
            import ultralytics
        
        from ultralytics import YOLO
        
        print("Loading YOLOv8n model and exporting to ONNX...")
        print("This will download the PyTorch model first (~6MB), then convert to ONNX...")
        
        # Load YOLOv8n model (will download .pt file automatically)
        model = YOLO('yolov8n.pt')
        
        # Export to ONNX format
        print("Exporting to ONNX format...")
        model.export(format='onnx', imgsz=640, opset=11)
        
        # Move the exported model to our models directory
        exported_path = Path('yolov8n.onnx')
        if exported_path.exists():
            exported_path.rename(model_path)
            print(f"Model exported successfully: {model_path}")
            print(f"Model size: {model_path.stat().st_size / (1024*1024):.1f} MB")
            
            # Clean up the .pt file if it exists
            pt_file = Path('yolov8n.pt')
            if pt_file.exists():
                pt_file.unlink()
                print("Cleaned up temporary .pt file")
            
            return str(model_path)
        else:
            print("Export completed but model file not found")
            return None
            
    except Exception as e:
        print(f"Failed to generate model with ultralytics: {e}")
        print("\nManual installation instructions:")
        print("1. Install ultralytics: pip install ultralytics")
        print("2. Run: python -c \"from ultralytics import YOLO; YOLO('yolov8n.pt').export(format='onnx')\"")
        print("3. Move yolov8n.onnx to server/models/ directory")
        return None

def verify_model(model_path):
    """Verify that the ONNX model is valid"""
    try:
        import onnxruntime as ort
        
        print(f"Verifying model: {model_path}")
        session = ort.InferenceSession(model_path, providers=['CPUExecutionProvider'])
        
        # Get model info
        inputs = session.get_inputs()
        outputs = session.get_outputs()
        
        print("✓ Model verification successful!")
        print(f"  Input: {inputs[0].name} {inputs[0].shape} ({inputs[0].type})")
        print(f"  Outputs: {len(outputs)} tensors")
        for i, output in enumerate(outputs):
            print(f"    {i}: {output.name} {output.shape} ({output.type})")
        
        return True
        
    except Exception as e:
        print(f"✗ Model verification failed: {e}")
        return False

if __name__ == "__main__":
    model_path = download_yolov8_model()
    if model_path:
        verify_model(model_path)
    else:
        print("Failed to download or generate model")
        sys.exit(1)