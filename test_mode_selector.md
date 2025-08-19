# Testing the Detection Mode Selector

## Quick Test Guide

### 1. Start the Frontend
```bash
cd frontend
npm run dev
# or
yarn dev
```

### 2. Navigate to Desktop View
Open your browser and go to: `http://localhost:3000/desktop`

### 3. What You Should See

The DetectionModeSelector should appear as a new section with:

- **Two mode buttons**: "WASM Mode" and "Server Mode"
- **Status indicators**: Current mode, server availability
- **Auto-detection**: Should automatically check if server is available
- **Error handling**: Shows errors if server connection fails

### 4. Test Scenarios

#### Scenario A: WASM Mode Only (No Server)
- Server Mode button should be disabled/grayed out
- Should show "Server Status: Unavailable"
- WASM Mode should work normally
- Should auto-fallback to WASM if server detection fails

#### Scenario B: Server Mode Available
1. **Start the detection server first:**
   ```bash
   # In a separate terminal
   python setup_server.py  # First time setup
   ./start_detection_server.sh  # Start server
   ```

2. **Refresh the frontend page**
   - Server Mode button should be enabled
   - Should show "Server Status: Available"
   - You can click between modes to switch

#### Scenario C: Mode Switching
- Click "Server Mode" → Should show "Initializing detection service..."
- Click "WASM Mode" → Should switch back to browser-based detection
- Watch the "Object Detection Model" section update with the current mode

### 5. Expected Behavior

**WASM Mode:**
- ✅ Model ready - MobileNet-SSD WASM
- 🎯 Real-time object detection active - MobileNet-SSD WASM

**Server Mode:**
- ✅ Model ready - Server-based ONNX  
- 🎯 Real-time object detection active - Server ONNX

### 6. Troubleshooting

**If Server Mode shows "Unavailable":**
- Check if detection server is running on port 8080
- Try: `curl http://localhost:8080/health`
- Check browser console for connection errors

**If Mode Switching Fails:**
- Check browser console for detailed error messages
- Try refreshing the page
- Ensure no other detection service is running

### 7. Console Logs to Watch

Open browser DevTools → Console to see:
```
Initializing server-based object detection...
Server health: {status: "healthy", detector_ready: true, ...}
WebSocket connected to detection server
✓ Server mode initialized
```

Or for WASM:
```
Initializing WASM-based object detection...
Initializing TensorFlow.js WASM backend...
Loading COCO-SSD model...
✓ WASM mode initialized
```

## Next Steps

Once you confirm the mode selector works:
1. Test with actual video streaming (phone connection)
2. Compare performance between WASM and Server modes
3. Verify detection results are properly displayed
4. Check performance metrics for both modes