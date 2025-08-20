# Real-time WebRTC VLM Multi-Object Detection - Technical Report

This report details the design choices, implementation of the low-resource WASM mode, and the backpressure policy employed in the real-time WebRTC VLM multi-object detection system.

## 1. Design Choices

The system is designed for high-performance, real-time object detection from a phone's camera stream to a browser, with flexible inference capabilities.

### 1.1. Architecture Overview

*   **Frontend (React with WebRTC):** A React application serves as the user interface, handling WebRTC signaling for camera stream reception from the phone. It's responsible for displaying the video feed, overlaying detection results, and managing the detection mode (WASM or Server).
*   **Backend (FastAPI with ONNX Runtime):** A Python FastAPI server provides a high-performance API for server-side object detection. It leverages ONNX Runtime for optimized inference of YOLOv8 models.
*   **Signaling Server (Node.js with WebSockets):** A simple Node.js WebSocket server facilitates WebRTC signaling between the phone and the desktop host, enabling peer-to-peer connection establishment.

### 1.2. Key Technology Selections and Rationale

*   **WebRTC:** Chosen for its ability to establish real-time, peer-to-peer communication for video streaming, ensuring low-latency transmission of the camera feed.
*   **React:** Provides a component-based, declarative approach to building the user interface, making it maintainable and scalable.
*   **FastAPI:** Selected for the backend due to its high performance (built on Starlette and Pydantic), asynchronous capabilities, and excellent support for WebSockets, which are crucial for real-time detection result transmission. Its automatic API documentation (Swagger UI) is also a significant advantage.
*   **ONNX Runtime:** Utilized in the backend for efficient and optimized execution of ONNX models (e.g., YOLOv8n). It offers cross-platform compatibility and strong performance for AI inference.
*   **TensorFlow.js with WASM Backend:** For client-side inference, TensorFlow.js with its WebAssembly backend provides a way to run machine learning models directly in the browser, enabling a low-resource, server-independent detection mode.
*   **COCO-SSD (MobileNet v2):** A lightweight object detection model chosen for the WASM mode due to its balance of performance and accuracy suitable for in-browser execution on modest hardware.
*   **`cv2` (OpenCV) and NumPy (Python Backend):** Used for efficient image preprocessing (resizing, color conversion) and post-processing (NMS, bounding box calculations) in the FastAPI server, leveraging their optimized C/C++ implementations.
*   **`orjson` (FastAPI):** Employed for faster JSON serialization/deserialization in the FastAPI backend, contributing to reduced latency.
*   **`uvicorn` (FastAPI):** A fast ASGI server used to run the FastAPI application, ensuring high throughput and low latency.

### 1.3. Performance Optimizations

*   **Dual Detection Modes:** Offers flexibility to choose between client-side (WASM) and server-side inference based on available resources and performance requirements.
*   **Optimized ONNX Runtime Session:** The FastAPI backend configures ONNX Runtime with specific session options (e.g., `ORT_SEQUENTIAL`, `ORT_ENABLE_ALL` graph optimization, `CPUExecutionProvider`) and pre-allocates tensors to minimize overhead.
*   **Efficient Image Processing:** In the backend, `cv2` is used for highly optimized image resizing, color conversion, and normalization. Frontend also resizes frames to 320x240 before sending or processing.
*   **WebSocket for Results:** Real-time detection results are sent back to the frontend via WebSockets, ensuring minimal latency compared to traditional HTTP requests.
*   **Frame Throttling/Sampling:** The frontend processes frames at a controlled rate (e.g., 8-15 FPS) to manage computational load and prevent overwhelming the detection pipeline.
*   **Performance Tracking:** A custom `PerformanceTracker` in the frontend measures and reports various metrics (E2E latency, inference time, network latency, FPS, jitter), enabling continuous monitoring and optimization.

## 2. Low-Resource WASM Mode

The WASM (WebAssembly) mode is designed to provide object detection capabilities directly within the browser, making the system runnable on modest laptops without requiring a powerful server or GPU.

### 2.1. Implementation Details

*   **Technology Stack:** This mode utilizes TensorFlow.js with its WebAssembly backend (`@tensorflow/tfjs-backend-wasm`) for accelerated in-browser computation. The `coco-ssd` model, specifically the `lite_mobilenet_v2` base model, is loaded for object detection.
*   **On-Device Inference:** All inference computations are performed client-side, directly in the user's browser. This eliminates the need for a network connection to a backend server for detection, enhancing privacy and enabling offline use cases.
*   **Input Downscaling:** To manage computational load and ensure smooth performance on less powerful devices, incoming video frames are consistently downscaled to a resolution of **320x240 pixels** before being fed into the detection model. This significantly reduces the number of pixels the model needs to process per frame.
*   **Target Frame Rate:** The system aims for a target processing rate of **10-15 FPS** in WASM mode. This rate is chosen to balance responsiveness with computational feasibility on typical laptop CPUs (e.g., Intel i5, 8GB RAM).
*   **Automatic Fallback:** The `detectionModeManager` in `frontend/src/utils/detectionModeManager.ts` is configured with `autoFallback: true`. If the server mode fails to initialize or becomes unavailable, the system automatically attempts to switch to WASM mode, ensuring continuous operation.

### 2.2. Advantages for Low-Resource Environments

*   **No Server Dependency:** The primary advantage is the complete independence from a backend server for inference, making it ideal for local development, privacy-sensitive applications, or environments with limited network connectivity.
*   **Reduced Network Bandwidth:** Since raw video frames are not sent to a server for processing, network bandwidth consumption is significantly reduced, as only the initial WebRTC signaling and small detection result payloads are exchanged.
*   **CPU-Centric:** Leverages the client's CPU for computation, making it suitable for devices without dedicated GPUs.

## 3. Backpressure Policy

The system implements a backpressure policy primarily through **frame thinning** and **controlled processing rates** to ensure smooth operation and prevent the detection pipeline from becoming overloaded, especially when the client or server cannot keep up with the incoming video stream.

### 3.1. Frame Throttling and Dropping (Frame Thinning)

*   **Controlled Processing Loop (`startObjectDetection` in `DesktopHost.tsx`):** The core of the backpressure mechanism lies in the `startObjectDetection` function within `frontend/src/components/DesktopHost.tsx`. This function uses `requestAnimationFrame` for drawing, but critically, it controls the rate at which frames are sent for *processing*.
*   **Target FPS:** A `targetFPS` is defined. Frames are only processed if the time elapsed since the `lastProcessTime` exceeds the `frameInterval` (1000 / `targetFPS`).
*   **Processing Latest Frames:** If the system is busy (`isProcessing` is true), new frames are effectively skipped for detection. This ensures that only the most recent frames are considered for inference, dropping older frames that would otherwise accumulate and increase latency. This is a form of **frame dropping** or **frame thinning**, prioritizing freshness over processing every single frame.
*   **No Explicit Queueing for Processing:** Unlike some systems that might queue frames for later processing, this implementation implicitly handles backpressure by only initiating `processFrame` if the previous frame has finished processing (`!isProcessing`) and the `frameInterval` has passed. This prevents an unbounded queue of frames waiting for detection, which would lead to ever-increasing latency.

### 3.2. WebSocket Communication (Server Mode)

*   **Client-Initiated Processing:** In server mode (`detectServer` in `objectDetection.ts`), the frontend sends image data over a WebSocket. The server processes this image and sends back the detection results.
*   **Request Timeout:** The `pendingRequests` map in `objectDetection.ts` includes a 5-second timeout for each request sent to the server. If a response is not received within this period, the request is considered timed out and removed. This prevents stale requests from consuming memory and ensures that the frontend doesn't wait indefinitely for a server response that might never come. While not a direct backpressure mechanism, it helps in managing resource usage on the client side in case of server unresponsiveness.

### 3.3. Overall Effect

This backpressure strategy ensures that the system remains responsive and maintains a reasonable end-to-end latency by:
*   **Prioritizing Freshness:** Always attempting to process the most recent available frame.
*   **Preventing Accumulation:** Avoiding the build-up of unprocessed frames in a queue, which would lead to increased latency.
*   **Adapting to Load:** Implicitly adjusting to the processing capabilities of the client (WASM mode) or server (Server mode) by skipping frames when overloaded.

This approach provides a robust and efficient way to handle real-time video streams where consistent latency and responsiveness are critical.
