import * as tf from '@tensorflow/tfjs'
import '@tensorflow/tfjs-backend-wasm'
import * as cocoSsd from '@tensorflow-models/coco-ssd'

export interface Detection {
  label: string
  score: number
  xmin: number
  ymin: number
  xmax: number
  ymax: number
}

export interface DetectionResult {
  frame_id: string | number
  capture_ts: number
  recv_ts: number
  inference_ts: number
  detections: Detection[]
}

export interface PerformanceMetrics {
  e2eLatency: number // overlay_display_ts - capture_ts
  serverLatency: number // inference_ts - recv_ts
  networkLatency: number // recv_ts - capture_ts
  processedFps: number
  bandwidth: number
}

export type DetectionMode = 'wasm' | 'server'

export interface ServerDetectionConfig {
  serverUrl: string
  websocketUrl: string
  webrtcUrl: string
}

// COCO class names for MobileNet-SSD
const COCO_CLASSES = [
  'person',
  'bicycle',
  'car',
  'motorcycle',
  'airplane',
  'bus',
  'train',
  'truck',
  'boat',
  'traffic light',
  'fire hydrant',
  'stop sign',
  'parking meter',
  'bench',
  'bird',
  'cat',
  'dog',
  'horse',
  'sheep',
  'cow',
  'elephant',
  'bear',
  'zebra',
  'giraffe',
  'backpack',
  'umbrella',
  'handbag',
  'tie',
  'suitcase',
  'frisbee',
  'skis',
  'snowboard',
  'sports ball',
  'kite',
  'baseball bat',
  'baseball glove',
  'skateboard',
  'surfboard',
  'tennis racket',
  'bottle',
  'wine glass',
  'cup',
  'fork',
  'knife',
  'spoon',
  'bowl',
  'banana',
  'apple',
  'sandwich',
  'orange',
  'broccoli',
  'carrot',
  'hot dog',
  'pizza',
  'donut',
  'cake',
  'chair',
  'couch',
  'potted plant',
  'bed',
  'dining table',
  'toilet',
  'tv',
  'laptop',
  'mouse',
  'remote',
  'keyboard',
  'cell phone',
  'microwave',
  'oven',
  'toaster',
  'sink',
  'refrigerator',
  'book',
  'clock',
  'vase',
  'scissors',
  'teddy bear',
  'hair drier',
  'toothbrush',
]

class ObjectDetectionService {
  private model: tf.GraphModel | cocoSsd.ObjectDetection | null = null
  private isInitialized = false
  private isInitializing = false
  private useCocoSsd = true // Use the more reliable COCO-SSD package
  private mode: DetectionMode = 'wasm'
  private serverConfig: ServerDetectionConfig = {
    serverUrl: 'http://localhost:8080',
    websocketUrl: 'ws://localhost:8080/ws',
    webrtcUrl: 'http://localhost:8080/offer'
  }
  private websocket: WebSocket | null = null
  private peerConnection: RTCPeerConnection | null = null
  private detectionCallbacks: Map<string, (result: DetectionResult) => void> = new Map()
  private frameCounter = 0

  async initialize(mode: DetectionMode = 'wasm', serverConfig?: Partial<ServerDetectionConfig>): Promise<void> {
    if (this.isInitialized || this.isInitializing) {
      return
    }

    this.isInitializing = true
    this.mode = mode

    if (serverConfig) {
      this.serverConfig = { ...this.serverConfig, ...serverConfig }
    }

    try {
      if (mode === 'server') {
        console.log('Initializing server-based object detection...')
        await this.initializeServerMode()
      } else {
        console.log('Initializing WASM-based object detection...')
        await this.initializeWasmMode()
      }

      this.isInitialized = true
    } catch (error) {
      console.error('Failed to initialize object detection:', error)
      throw error
    } finally {
      this.isInitializing = false
    }
  }

  private async initializeWasmMode(): Promise<void> {
    console.log('Initializing TensorFlow.js WASM backend...')

    // Set WASM backend
    await tf.setBackend('wasm')
    await tf.ready()

    console.log('TensorFlow.js backend:', tf.getBackend())

    if (this.useCocoSsd) {
      console.log('Loading COCO-SSD model...')

      // Load the COCO-SSD model (more reliable for web)
      this.model = await cocoSsd.load({
        base: 'mobilenet_v2', // Use MobileNet v2 for better performance
        modelUrl: undefined, // Use default model
      })

      console.log('COCO-SSD model loaded successfully')
    } else {
      console.log('Loading MobileNet-SSD model from TensorFlow Hub...')

      // Fallback to direct TensorFlow Hub model
      const modelUrl =
        'https://tfhub.dev/tensorflow/tfjs-model/ssd_mobilenet_v1/1/default/1'

      this.model = await tf.loadGraphModel(modelUrl, {
        fromTFHub: true,
      })

      console.log('Model loaded successfully')
    }
  }

  private async initializeServerMode(): Promise<void> {
    // Check if server is available
    try {
      const response = await fetch(`${this.serverConfig.serverUrl}/health`)
      const health = await response.json()
      console.log('Server health:', health)
      
      if (!health.detector_ready) {
        console.warn('Server detector not ready, but continuing...')
      }
    } catch (error) {
      console.error('Server not available:', error)
      throw new Error('Detection server is not available. Please start the server first.')
    }

    // Initialize WebSocket connection for receiving detection results
    await this.initializeWebSocket()
    
    console.log('Server-based object detection initialized')
  }

  private async initializeWebSocket(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.websocket = new WebSocket(this.serverConfig.websocketUrl)
      
      this.websocket.onopen = () => {
        console.log('WebSocket connected to detection server')
        resolve()
      }
      
      this.websocket.onmessage = (event) => {
        try {
          const result: DetectionResult = JSON.parse(event.data)
          console.log('Received detection result:', result)
          
          // Call the callback for this frame
          const callback = this.detectionCallbacks.get(result.frame_id.toString())
          if (callback) {
            callback(result)
            this.detectionCallbacks.delete(result.frame_id.toString())
          }
        } catch (error) {
          console.error('Failed to parse detection result:', error)
        }
      }
      
      this.websocket.onerror = (error) => {
        console.error('WebSocket error:', error)
        reject(error)
      }
      
      this.websocket.onclose = () => {
        console.log('WebSocket disconnected')
        this.websocket = null
      }
    })
  }

  async detect(
    imageElement: HTMLVideoElement | HTMLCanvasElement | HTMLImageElement,
    frameId: string | number,
    captureTs: number,
  ): Promise<DetectionResult> {
    if (!this.isInitialized) {
      throw new Error('Object detection service not initialized')
    }

    if (this.mode === 'server') {
      return this.detectServer(imageElement, frameId, captureTs)
    } else {
      return this.detectWasm(imageElement, frameId, captureTs)
    }
  }

  private async detectServer(
    imageElement: HTMLVideoElement | HTMLCanvasElement | HTMLImageElement,
    frameId: string | number,
    captureTs: number,
  ): Promise<DetectionResult> {
    // For server mode, we need to send the frame via WebRTC
    // This is a simplified implementation - in practice, you'd set up WebRTC data channels
    // For now, we'll return a promise that resolves when the server sends back results
    
    return new Promise((resolve) => {
      // Store the callback for this frame
      this.detectionCallbacks.set(frameId.toString(), resolve)
      
      // Set a timeout in case the server doesn't respond
      setTimeout(() => {
        if (this.detectionCallbacks.has(frameId.toString())) {
          this.detectionCallbacks.delete(frameId.toString())
          resolve({
            frame_id: frameId,
            capture_ts: captureTs,
            recv_ts: Date.now(),
            inference_ts: Date.now(),
            detections: []
          })
        }
      }, 5000) // 5 second timeout
    })
  }

  private async detectWasm(
    imageElement: HTMLVideoElement | HTMLCanvasElement | HTMLImageElement,
    frameId: string | number,
    captureTs: number,
  ): Promise<DetectionResult> {
    if (!this.model) {
      throw new Error('WASM model not loaded')
    }

    const recvTs = Date.now()

    try {
      let detections: Detection[] = []

      if (this.useCocoSsd && this.model && 'detect' in this.model) {
        // Use COCO-SSD model (simpler and more reliable)
        const cocoModel = this.model as cocoSsd.ObjectDetection

        // Create a canvas to resize the image for better performance
        const canvas = document.createElement('canvas')
        const ctx = canvas.getContext('2d')!

        // Resize to 320x240 for performance
        canvas.width = 320
        canvas.height = 240

        // Draw and resize the image
        ctx.drawImage(imageElement, 0, 0, 320, 240)

        const inferenceStartTs = Date.now()
        const predictions = await cocoModel.detect(canvas)
        const inferenceTs = Date.now()

        // Convert COCO-SSD format to our format
        detections = predictions.map((pred) => ({
          label: pred.class,
          score: pred.score,
          xmin: pred.bbox[0] / 320, // Normalize to [0, 1]
          ymin: pred.bbox[1] / 240,
          xmax: (pred.bbox[0] + pred.bbox[2]) / 320,
          ymax: (pred.bbox[1] + pred.bbox[3]) / 240,
        }))

        return {
          frame_id: frameId,
          capture_ts: captureTs,
          recv_ts: recvTs,
          inference_ts: inferenceTs,
          detections: detections.filter((d) => d.score > 0.3), // Filter low confidence
        }
      } else {
        // Fallback to direct TensorFlow model
        const inferenceStartTs = Date.now()

        // Preprocess image - resize to 320x240 for performance
        const tensor = tf.tidy(() => {
          // Convert to tensor and resize
          let imageTensor = tf.browser.fromPixels(imageElement)

          // Resize to 320x240 for better performance on low-resource devices
          imageTensor = tf.image.resizeBilinear(imageTensor, [320, 240])

          // Expand dimensions to match model input [1, height, width, 3]
          imageTensor = imageTensor.expandDims(0)

          // Convert to uint8 (MobileNet-SSD expects uint8 input)
          return imageTensor.cast('int32')
        })

        // Run inference
        const predictions = await (this.model as tf.GraphModel).executeAsync(
          tensor,
        )

        const inferenceTs = Date.now()

        // Process predictions
        detections = await this.processDetections(predictions)

        // Clean up tensors
        tensor.dispose()
        if (Array.isArray(predictions)) {
          predictions.forEach((pred) => pred.dispose())
        } else {
          predictions.dispose()
        }

        return {
          frame_id: frameId,
          capture_ts: captureTs,
          recv_ts: recvTs,
          inference_ts: inferenceTs,
          detections,
        }
      }
    } catch (error) {
      console.error('Detection failed:', error)
      return {
        frame_id: frameId,
        capture_ts: captureTs,
        recv_ts: recvTs,
        inference_ts: Date.now(),
        detections: [],
      }
    }
  }

  private async processDetections(
    predictions: tf.Tensor | tf.Tensor[],
  ): Promise<Detection[]> {
    try {
      let predictionArray: tf.Tensor[]

      // Handle both single tensor and array outputs
      if (Array.isArray(predictions)) {
        predictionArray = predictions
      } else {
        // If it's a single tensor, we need to handle it differently
        console.log('Single tensor output, shape:', predictions.shape)
        // For some models, the output might be a single tensor with all data
        return [] // Return empty for now, we'll handle this case
      }

      console.log(
        'Prediction tensors:',
        predictionArray.map((t, i) => ({
          index: i,
          shape: t.shape,
          dtype: t.dtype,
        })),
      )

      // Different models have different output formats
      // Let's be more flexible in handling them
      if (predictionArray.length < 3) {
        console.warn(
          'Unexpected number of output tensors:',
          predictionArray.length,
        )
        return []
      }

      // Try to identify which tensor is which based on shape
      let boxesTensor: tf.Tensor | null = null
      let scoresTensor: tf.Tensor | null = null
      let classesTensor: tf.Tensor | null = null

      for (const tensor of predictionArray) {
        const shape = tensor.shape
        // Boxes typically have shape [1, N, 4] or [N, 4]
        if (shape.length >= 2 && shape[shape.length - 1] === 4) {
          boxesTensor = tensor
        }
        // Scores and classes typically have shape [1, N] or [N]
        else if (shape.length >= 1) {
          if (!scoresTensor) {
            scoresTensor = tensor
          } else if (!classesTensor) {
            classesTensor = tensor
          }
        }
      }

      if (!boxesTensor || !scoresTensor || !classesTensor) {
        console.warn('Could not identify all required tensors')
        return []
      }

      const boxes = (await boxesTensor.data()) as Float32Array
      const scores = (await scoresTensor.data()) as Float32Array
      const classes = (await classesTensor.data()) as Float32Array

      console.log('Tensor data lengths:', {
        boxes: boxes.length,
        scores: scores.length,
        classes: classes.length,
      })

      const detections: Detection[] = []
      const scoreThreshold = 0.3 // Lower threshold to see more detections initially

      // Calculate number of detections
      const numDetections = Math.min(
        scores.length,
        classes.length,
        boxes.length / 4,
      )

      // Process each detection
      for (let i = 0; i < numDetections; i++) {
        const score = scores[i]

        if (score > scoreThreshold) {
          const classId = Math.floor(classes[i])
          const label = COCO_CLASSES[classId] || `class_${classId}`

          // Boxes format can vary - try both [ymin, xmin, ymax, xmax] and [xmin, ymin, xmax, ymax]
          const box1 = boxes[i * 4]
          const box2 = boxes[i * 4 + 1]
          const box3 = boxes[i * 4 + 2]
          const box4 = boxes[i * 4 + 3]

          // Assume [ymin, xmin, ymax, xmax] format (TensorFlow standard)
          let ymin = box1
          let xmin = box2
          let ymax = box3
          let xmax = box4

          // Ensure coordinates are in [0, 1] range and valid
          ymin = Math.max(0, Math.min(1, ymin))
          xmin = Math.max(0, Math.min(1, xmin))
          ymax = Math.max(0, Math.min(1, ymax))
          xmax = Math.max(0, Math.min(1, xmax))

          // Ensure min < max
          if (xmin < xmax && ymin < ymax) {
            detections.push({
              label,
              score,
              xmin,
              ymin,
              xmax,
              ymax,
            })
          }
        }
      }

      console.log(
        `Processed ${detections.length} detections from ${numDetections} candidates`,
      )
      return detections
    } catch (error) {
      console.error('Error processing detections:', error)
      return []
    }
  }

  async setupWebRTCForServer(videoElement: HTMLVideoElement): Promise<void> {
    if (this.mode !== 'server') {
      throw new Error('WebRTC setup only available in server mode')
    }

    try {
      // Create peer connection
      this.peerConnection = new RTCPeerConnection({
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' }
        ]
      })

      // Get video stream from video element
      const stream = (videoElement as any).captureStream ? 
        (videoElement as any).captureStream() : 
        (videoElement as any).mozCaptureStream()

      if (!stream) {
        throw new Error('Cannot capture stream from video element')
      }

      // Add video track to peer connection
      stream.getTracks().forEach((track: MediaStreamTrack) => {
        this.peerConnection!.addTrack(track, stream)
      })

      // Create offer
      const offer = await this.peerConnection.createOffer()
      await this.peerConnection.setLocalDescription(offer)

      // Send offer to server
      const response = await fetch(this.serverConfig.webrtcUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          sdp: offer.sdp,
          type: offer.type
        })
      })

      const answer = await response.json()
      
      // Set remote description
      await this.peerConnection.setRemoteDescription(new RTCSessionDescription(answer))

      console.log('WebRTC connection established with server')
    } catch (error) {
      console.error('Failed to setup WebRTC:', error)
      throw error
    }
  }

  getMode(): DetectionMode {
    return this.mode
  }

  isReady(): boolean {
    if (this.mode === 'server') {
      return this.isInitialized && this.websocket !== null
    } else {
      return this.isInitialized && this.model !== null
    }
  }

  dispose(): void {
    // Close WebSocket
    if (this.websocket) {
      this.websocket.close()
      this.websocket = null
    }

    // Close WebRTC connection
    if (this.peerConnection) {
      this.peerConnection.close()
      this.peerConnection = null
    }

    // Clear callbacks
    this.detectionCallbacks.clear()

    // Dispose WASM model
    if (this.model) {
      this.model.dispose()
      this.model = null
    }
    
    this.isInitialized = false
  }
}

// Singleton instance
export const objectDetectionService = new ObjectDetectionService()

// Server mode utilities
export class ServerModeDetectionService {
  private static instance: ObjectDetectionService | null = null

  static async create(serverConfig?: Partial<ServerDetectionConfig>): Promise<ObjectDetectionService> {
    if (!this.instance) {
      this.instance = new ObjectDetectionService()
      await this.instance.initialize('server', serverConfig)
    }
    return this.instance
  }

  static getInstance(): ObjectDetectionService | null {
    return this.instance
  }

  static dispose(): void {
    if (this.instance) {
      this.instance.dispose()
      this.instance = null
    }
  }
}

// Utility function to create detection service based on mode
export async function createDetectionService(
  mode: DetectionMode = 'wasm',
  serverConfig?: Partial<ServerDetectionConfig>
): Promise<ObjectDetectionService> {
  const service = new ObjectDetectionService()
  await service.initialize(mode, serverConfig)
  return service
}

// Enhanced performance tracking utilities
export class PerformanceTracker {
  private frameCount = 0
  private detectionCount = 0
  private startTime = Date.now()
  private latencyHistory: number[] = []
  private serverLatencyHistory: number[] = []
  private networkLatencyHistory: number[] = []
  private fpsHistory: number[] = []
  private lastFrameTime = Date.now()
  private bandwidthHistory: number[] = []
  private frameDataSizes: number[] = []

  recordFrame(result: DetectionResult, overlayDisplayTs: number, frameDataSize?: number): void {
    this.frameCount++
    if (result.detections.length > 0) {
      this.detectionCount++
    }
    
    const currentTime = Date.now()
    
    // Calculate latencies
    const e2eLatency = overlayDisplayTs - result.capture_ts
    const serverLatency = result.inference_ts - result.recv_ts
    const networkLatency = result.recv_ts - result.capture_ts
    
    // Calculate instantaneous FPS
    const timeSinceLastFrame = currentTime - this.lastFrameTime
    const instantFps = timeSinceLastFrame > 0 ? 1000 / timeSinceLastFrame : 0
    this.lastFrameTime = currentTime
    
    // Store in history (keep last 100 frames)
    this.latencyHistory.push(e2eLatency)
    this.serverLatencyHistory.push(serverLatency)
    this.networkLatencyHistory.push(networkLatency)
    this.fpsHistory.push(instantFps)
    
    if (frameDataSize) {
      this.frameDataSizes.push(frameDataSize)
      // Estimate bandwidth (bytes per second)
      const bandwidth = frameDataSize * instantFps
      this.bandwidthHistory.push(bandwidth)
    }
    
    // Keep history manageable
    const maxHistory = 100
    if (this.latencyHistory.length > maxHistory) {
      this.latencyHistory.shift()
      this.serverLatencyHistory.shift()
      this.networkLatencyHistory.shift()
      this.fpsHistory.shift()
      if (this.bandwidthHistory.length > maxHistory) {
        this.bandwidthHistory.shift()
        this.frameDataSizes.shift()
      }
    }
  }

  getMetrics(): PerformanceMetrics & {
    detectionRate: number
    avgFrameSize: number
    maxLatency: number
    minLatency: number
    jitter: number
  } {
    const currentTime = Date.now()
    const elapsedSeconds = (currentTime - this.startTime) / 1000
    const processedFps = this.frameCount / elapsedSeconds
    const detectionRate = this.frameCount > 0 ? this.detectionCount / this.frameCount : 0
    
    const avgBandwidth = this.bandwidthHistory.length > 0 
      ? this.bandwidthHistory.reduce((a, b) => a + b, 0) / this.bandwidthHistory.length 
      : 0
    
    const avgFrameSize = this.frameDataSizes.length > 0
      ? this.frameDataSizes.reduce((a, b) => a + b, 0) / this.frameDataSizes.length
      : 0
    
    // Calculate jitter (variance in latency)
    const avgLatency = this.getPercentile(this.latencyHistory, 50)
    const jitter = this.latencyHistory.length > 1
      ? Math.sqrt(this.latencyHistory.reduce((sum, lat) => sum + Math.pow(lat - avgLatency, 2), 0) / this.latencyHistory.length)
      : 0
    
    return {
      e2eLatency: this.getPercentile(this.latencyHistory, 50), // Median
      serverLatency: this.getPercentile(this.serverLatencyHistory, 50),
      networkLatency: this.getPercentile(this.networkLatencyHistory, 50),
      processedFps,
      bandwidth: avgBandwidth,
      detectionRate,
      avgFrameSize,
      maxLatency: Math.max(...this.latencyHistory, 0),
      minLatency: Math.min(...this.latencyHistory, Infinity) === Infinity ? 0 : Math.min(...this.latencyHistory),
      jitter
    }
  }

  getDetailedMetrics(): {
    p50: { e2e: number; server: number; network: number }
    p95: { e2e: number; server: number; network: number }
    p99: { e2e: number; server: number; network: number }
    fps: { current: number; avg: number; min: number; max: number }
    frames: { total: number; withDetections: number; detectionRate: number }
    uptime: number
  } {
    const currentTime = Date.now()
    const uptimeSeconds = (currentTime - this.startTime) / 1000
    
    const currentFps = this.fpsHistory.length > 0 ? this.fpsHistory[this.fpsHistory.length - 1] : 0
    const avgFps = this.frameCount / uptimeSeconds
    const minFps = this.fpsHistory.length > 0 ? Math.min(...this.fpsHistory) : 0
    const maxFps = this.fpsHistory.length > 0 ? Math.max(...this.fpsHistory) : 0
    
    return {
      p50: {
        e2e: this.getPercentile(this.latencyHistory, 50),
        server: this.getPercentile(this.serverLatencyHistory, 50),
        network: this.getPercentile(this.networkLatencyHistory, 50)
      },
      p95: {
        e2e: this.getPercentile(this.latencyHistory, 95),
        server: this.getPercentile(this.serverLatencyHistory, 95),
        network: this.getPercentile(this.networkLatencyHistory, 95)
      },
      p99: {
        e2e: this.getPercentile(this.latencyHistory, 99),
        server: this.getPercentile(this.serverLatencyHistory, 99),
        network: this.getPercentile(this.networkLatencyHistory, 99)
      },
      fps: {
        current: currentFps,
        avg: avgFps,
        min: minFps,
        max: maxFps
      },
      frames: {
        total: this.frameCount,
        withDetections: this.detectionCount,
        detectionRate: this.frameCount > 0 ? this.detectionCount / this.frameCount : 0
      },
      uptime: uptimeSeconds
    }
  }

  getP95Metrics(): {
    e2eLatencyP95: number
    serverLatencyP95: number
    networkLatencyP95: number
  } {
    return {
      e2eLatencyP95: this.getPercentile(this.latencyHistory, 95),
      serverLatencyP95: this.getPercentile(this.serverLatencyHistory, 95),
      networkLatencyP95: this.getPercentile(this.networkLatencyHistory, 95),
    }
  }

  private getPercentile(arr: number[], percentile: number): number {
    if (arr.length === 0) return 0

    const sorted = [...arr].sort((a, b) => a - b)
    const index = Math.ceil((percentile / 100) * sorted.length) - 1
    return sorted[Math.max(0, index)]
  }

  reset(): void {
    this.frameCount = 0
    this.detectionCount = 0
    this.startTime = Date.now()
    this.lastFrameTime = Date.now()
    this.latencyHistory = []
    this.serverLatencyHistory = []
    this.networkLatencyHistory = []
    this.fpsHistory = []
    this.bandwidthHistory = []
    this.frameDataSizes = []
  }

  // Export metrics for 30-second benchmark
  export30SecondBenchmark(): string {
    const metrics = this.getDetailedMetrics()
    const report = {
      timestamp: new Date().toISOString(),
      duration_seconds: metrics.uptime,
      frames: metrics.frames,
      fps: metrics.fps,
      latency_ms: {
        e2e: {
          median: metrics.p50.e2e,
          p95: metrics.p95.e2e,
          p99: metrics.p99.e2e
        },
        inference: {
          median: metrics.p50.server,
          p95: metrics.p95.server,
          p99: metrics.p99.server
        },
        network: {
          median: metrics.p50.network,
          p95: metrics.p95.network,
          p99: metrics.p99.network
        }
      },
      bandwidth_estimate_bps: this.getMetrics().bandwidth
    }
    
    return JSON.stringify(report, null, 2)
  }
}
