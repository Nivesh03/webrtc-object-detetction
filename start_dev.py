#!/usr/bin/env python3
"""
Development startup script for the FastAPI object detection system
"""

import subprocess
import sys
import time
import os
import signal
from pathlib import Path

def check_dependencies():
    """Check if required dependencies are installed"""
    print("Checking dependencies...")
    
    # Check Python packages
    try:
        import fastapi
        import uvicorn
        import cv2
        import numpy as np
        print("✓ Python dependencies found")
    except ImportError as e:
        print(f"✗ Missing Python dependency: {e}")
        print("Install with: pip install -r requirements_fastapi.txt")
        return False
    
    # Check if frontend dependencies exist
    frontend_path = Path("frontend")
    if frontend_path.exists():
        node_modules = frontend_path / "node_modules"
        if not node_modules.exists():
            print("✗ Frontend dependencies not installed")
            print("Install with: cd frontend && npm install")
            return False
        else:
            print("✓ Frontend dependencies found")
    
    return True

def start_server():
    """Start the FastAPI server"""
    print("Starting FastAPI server on port 8081...")
    
    cmd = [
        sys.executable, "run_fastapi_server.py",
        "--port", "8081",
        "--reload"  # Enable auto-reload for development
    ]
    
    return subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)

def start_frontend():
    """Start the frontend development server"""
    print("Starting frontend development server...")
    
    frontend_path = Path("frontend")
    if not frontend_path.exists():
        print("✗ Frontend directory not found")
        return None
    
    cmd = ["npm", "run", "dev"]
    
    return subprocess.Popen(
        cmd, 
        cwd=frontend_path,
        stdout=subprocess.PIPE, 
        stderr=subprocess.STDOUT, 
        text=True
    )

def wait_for_server(port=8081, timeout=30):
    """Wait for server to be ready"""
    import requests
    
    start_time = time.time()
    while time.time() - start_time < timeout:
        try:
            response = requests.get(f"http://localhost:{port}/health", timeout=1)
            if response.status_code == 200:
                print(f"✓ Server ready on port {port}")
                return True
        except:
            pass
        time.sleep(1)
    
    print(f"✗ Server not ready after {timeout} seconds")
    return False

def main():
    """Main development startup"""
    print("FastAPI Object Detection - Development Startup")
    print("=" * 50)
    
    # Check dependencies
    if not check_dependencies():
        sys.exit(1)
    
    processes = []
    
    try:
        # Start server
        server_process = start_server()
        processes.append(("FastAPI Server", server_process))
        
        # Wait for server to be ready
        print("Waiting for server to start...")
        time.sleep(3)
        
        # Check if we can import requests for health check
        try:
            import requests
            if wait_for_server():
                print("✓ Server is ready!")
            else:
                print("⚠ Server may not be fully ready, but continuing...")
        except ImportError:
            print("⚠ requests not installed, skipping health check")
            time.sleep(2)
        
        # Start frontend
        frontend_process = start_frontend()
        if frontend_process:
            processes.append(("Frontend", frontend_process))
        
        print("\n" + "=" * 50)
        print("Development servers started!")
        print("- FastAPI Server: http://localhost:8081")
        print("- API Docs: http://localhost:8081/docs")
        print("- Frontend: http://localhost:3000")
        print("\nPress Ctrl+C to stop all servers")
        print("=" * 50)
        
        # Monitor processes
        while True:
            time.sleep(1)
            
            # Check if any process has died
            for name, process in processes:
                if process.poll() is not None:
                    print(f"\n⚠ {name} process has stopped")
                    # Print last few lines of output
                    try:
                        output = process.stdout.read()
                        if output:
                            print(f"Last output from {name}:")
                            print(output[-500:])  # Last 500 chars
                    except:
                        pass
    
    except KeyboardInterrupt:
        print("\n\nShutting down servers...")
        
        # Terminate all processes
        for name, process in processes:
            if process.poll() is None:
                print(f"Stopping {name}...")
                process.terminate()
                
                # Wait a bit for graceful shutdown
                try:
                    process.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    print(f"Force killing {name}...")
                    process.kill()
        
        print("All servers stopped.")
    
    except Exception as e:
        print(f"\nError: {e}")
        
        # Clean up processes
        for name, process in processes:
            if process.poll() is None:
                process.terminate()

if __name__ == "__main__":
    main()