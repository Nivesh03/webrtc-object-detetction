#!/usr/bin/env python3
"""
Setup script for the Object Detection Server
This script helps users set up the server environment
"""

import os
import sys
import subprocess
import urllib.request
from pathlib import Path

def run_command(cmd, description=""):
    """Run a shell command and return success status"""
    print(f"Running: {cmd}")
    if description:
        print(f"  {description}")
    
    try:
        result = subprocess.run(cmd, shell=True, check=True, capture_output=True, text=True)
        print(f"  ✓ Success")
        return True
    except subprocess.CalledProcessError as e:
        print(f"  ✗ Failed: {e}")
        if e.stdout:
            print(f"  stdout: {e.stdout}")
        if e.stderr:
            print(f"  stderr: {e.stderr}")
        return False

def check_python_version():
    """Check if Python version is compatible"""
    print("Checking Python version...")
    version = sys.version_info
    
    if version.major == 3 and version.minor >= 8:
        print(f"  ✓ Python {version.major}.{version.minor}.{version.micro} is compatible")
        return True
    else:
        print(f"  ✗ Python {version.major}.{version.minor}.{version.micro} is not compatible")
        print("  Please use Python 3.8 or higher")
        return False

def setup_virtual_environment():
    """Set up a Python virtual environment"""
    print("\nSetting up virtual environment...")
    
    venv_path = Path("server/venv")
    
    if venv_path.exists():
        print("  ✓ Virtual environment already exists")
        return True
    
    # Create virtual environment
    if not run_command(f"python -m venv {venv_path}", "Creating virtual environment"):
        return False
    
    print("  ✓ Virtual environment created")
    return True

def install_dependencies():
    """Install Python dependencies"""
    print("\nInstalling dependencies...")
    
    # Determine the correct pip path
    if os.name == 'nt':  # Windows
        pip_path = "server/venv/Scripts/pip"
        python_path = "server/venv/Scripts/python"
    else:  # Unix-like
        pip_path = "server/venv/bin/pip"
        python_path = "server/venv/bin/python"
    
    # Upgrade pip first
    if not run_command(f"{python_path} -m pip install --upgrade pip", "Upgrading pip"):
        return False
    
    # Install requirements
    if not run_command(f"{pip_path} install -r server/requirements.txt", "Installing requirements"):
        return False
    
    print("  ✓ Dependencies installed")
    return True

def download_model():
    """Download the ONNX model"""
    print("\nDownloading ONNX model...")
    
    models_dir = Path("server/models")
    models_dir.mkdir(exist_ok=True)
    
    model_path = models_dir / "yolov8n.onnx"
    
    if model_path.exists():
        print("  ✓ Model already exists")
        return True
    
    # Try to download model using the download script
    if os.name == 'nt':  # Windows
        python_path = "server/venv/Scripts/python"
    else:  # Unix-like
        python_path = "server/venv/bin/python"
    
    if run_command(f"cd server && {python_path} download_model.py", "Downloading YOLOv8n model"):
        print("  ✓ Model downloaded")
        return True
    else:
        print("  ⚠ Model download failed, server will run in mock mode")
        return False

def test_installation():
    """Test the installation"""
    print("\nTesting installation...")
    
    # Determine the correct python path
    if os.name == 'nt':  # Windows
        python_path = "server/venv/Scripts/python"
    else:  # Unix-like
        python_path = "server/venv/bin/python"
    
    # Test dependency check
    if run_command(f"cd server && {python_path} start_server.py --check-only", "Checking dependencies"):
        print("  ✓ Installation test passed")
        return True
    else:
        print("  ✗ Installation test failed")
        return False

def create_start_scripts():
    """Create convenience start scripts"""
    print("\nCreating start scripts...")
    
    # Determine paths based on OS
    if os.name == 'nt':  # Windows
        python_path = "server\\venv\\Scripts\\python"
        script_ext = ".bat"
        script_content = f"""@echo off
cd server
{python_path} start_server.py %*
"""
    else:  # Unix-like
        python_path = "server/venv/bin/python"
        script_ext = ".sh"
        script_content = f"""#!/bin/bash
cd server
{python_path} start_server.py "$@"
"""
    
    script_path = Path(f"start_detection_server{script_ext}")
    
    try:
        with open(script_path, 'w') as f:
            f.write(script_content)
        
        # Make executable on Unix-like systems
        if os.name != 'nt':
            os.chmod(script_path, 0o755)
        
        print(f"  ✓ Created {script_path}")
        return True
    except Exception as e:
        print(f"  ✗ Failed to create start script: {e}")
        return False

def main():
    """Main setup function"""
    print("Object Detection Server Setup")
    print("=" * 40)
    
    steps = [
        ("Check Python version", check_python_version),
        ("Setup virtual environment", setup_virtual_environment),
        ("Install dependencies", install_dependencies),
        ("Download model", download_model),
        ("Test installation", test_installation),
        ("Create start scripts", create_start_scripts),
    ]
    
    failed_steps = []
    
    for step_name, step_func in steps:
        try:
            if not step_func():
                failed_steps.append(step_name)
        except Exception as e:
            print(f"  ✗ Unexpected error in {step_name}: {e}")
            failed_steps.append(step_name)
    
    print("\n" + "=" * 40)
    print("Setup Summary")
    
    if not failed_steps:
        print("✓ Setup completed successfully!")
        print("\nTo start the server:")
        if os.name == 'nt':
            print("  start_detection_server.bat")
        else:
            print("  ./start_detection_server.sh")
        print("\nOr manually:")
        if os.name == 'nt':
            print("  cd server && venv\\Scripts\\python start_server.py")
        else:
            print("  cd server && venv/bin/python start_server.py")
    else:
        print("✗ Setup completed with issues:")
        for step in failed_steps:
            print(f"  - {step}")
        print("\nPlease resolve the issues above and try again.")
        return 1
    
    return 0

if __name__ == "__main__":
    sys.exit(main())