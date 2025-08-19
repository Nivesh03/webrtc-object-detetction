import { createFileRoute } from '@tanstack/react-router'
import { useState, useEffect, useRef } from 'react'
import * as QRCode from 'qrcode'
import ReconnectingWebSocket from 'reconnecting-websocket'
import {
  objectDetectionService,
  PerformanceTracker,
  type DetectionResult,
  type PerformanceMetrics,
} from '../../utils/objectDetection'

// Helper to generate a short random ID
function generateShortId(length = 8) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
  let result = ''
  for (let i = 0; i < length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length))
  }
  return result
}

export const Route = createFileRoute('/desktop/')({
  component: DesktopHost,
})

interface ConnectionState {
  status: 'waiting' | 'connecting' | 'connected' | 'disconnected' | 'error'
  connectionUrl: string
  qrCodeDataUrl: string
}

interface ModelState {
  isLoading: boolean
  isReady: boolean
  error: string | null
}

function DesktopHost() {
  const [connectionState, setConnectionState] = useState<ConnectionState>({
    status: 'waiting',
    connectionUrl: '',
    qrCodeDataUrl: '',
  })
  const [modelState, setModelState] = useState<ModelState>({
    isLoading: false,
    isReady: false,
    error: null,
  })
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null)
  const [currentMetrics, setCurrentMetrics] = useState<ReturnType<
    PerformanceTracker['getMetrics']
  > | null>(null)
  const [detailedMetrics, setDetailedMetrics] = useState<ReturnType<
    PerformanceTracker['getDetailedMetrics']
  > | null>(null)
  const [isProcessing, setIsProcessing] = useState(false)
  const [isBenchmarking, setIsBenchmarking] = useState(false)
  const [benchmarkResults, setBenchmarkResults] = useState<string | null>(null)
  const bandwidthMonitor = useRef<{ startTime: number; bytesReceived: number }>(
    {
      startTime: Date.now(),
      bytesReceived: 0,
    },
  )

  const peerConnectionRef = useRef<RTCPeerConnection | null>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const animationFrameRef = useRef<number | null>(null)
  const performanceTracker = useRef(new PerformanceTracker())
  const frameIdCounter = useRef(0)
  const processingQueue = useRef<{ frameId: number; captureTs: number }[]>([])
  const maxQueueSize = 3 // Keep only latest 3 frames to prevent backlog

  // WebRTC configuration with STUN servers
  const rtcConfiguration: RTCConfiguration = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
    ],
    iceCandidatePoolSize: 10,
  }

  const initializeModel = async () => {
    setModelState({ isLoading: true, isReady: false, error: null })

    try {
      await objectDetectionService.initialize()
      setModelState({ isLoading: false, isReady: true, error: null })
      console.log('Object detection model ready')
    } catch (error) {
      console.error('Failed to initialize model:', error)
      setModelState({
        isLoading: false,
        isReady: false,
        error: error instanceof Error ? error.message : 'Failed to load model',
      })
    }
  }

  useEffect(() => {
    initializeModel()
    initializeWebRTCHost()

    return () => {
      // Cleanup on unmount
      if (peerConnectionRef.current) {
        peerConnectionRef.current.close()
      }
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current)
      }
      objectDetectionService.dispose()
    }
  }, [])

  useEffect(() => {
    // Update video element when remote stream changes
    if (videoRef.current && remoteStream) {
      console.log('Setting video srcObject to remoteStream:', remoteStream)
      console.log('Stream active:', remoteStream.active)
      console.log(
        'Video tracks active:',
        remoteStream.getVideoTracks().map((t) => ({
          id: t.id,
          enabled: t.enabled,
          muted: t.muted,
          readyState: t.readyState,
        })),
      )

      const video = videoRef.current
      video.srcObject = remoteStream

      // Add more event listeners for debugging
      video.onloadstart = () => console.log('Video load started')
      video.onloadeddata = () => console.log('Video data loaded')
      video.oncanplaythrough = () => console.log('Video can play through')
      video.onplaying = () => {
        console.log('Video is playing')
        if (modelState.isReady) {
          startObjectDetection()
        }
      }
      video.onwaiting = () => console.log('Video is waiting')
      video.onstalled = () => console.log('Video stalled')
      video.onemptied = () => console.log('Video emptied')

      // Force video to load and play
      video.load()

      // Try to play with a small delay
      setTimeout(() => {
        video.play().catch((error) => {
          console.error('Error playing video:', error)
        })
      }, 100)
    }

    return () => {
      // Cleanup animation frame
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current)
      }
    }
  }, [remoteStream])

  const initializeWebRTCHost = async () => {
    try {
      // Create peer connection
      const peerConnection = new RTCPeerConnection(rtcConfiguration)
      peerConnectionRef.current = peerConnection

      // Generate a short ID for this session/room
      const offerId = generateShortId(8)

      // Connect to signaling server
      const ws = new ReconnectingWebSocket('ws://192.168.1.6:3001')

      let joinedCount = 0
      let offerSent = false
      ws.onopen = () => {
        console.log('WebSocket open, sending join for room', offerId)
        ws.send(JSON.stringify({ type: 'join', roomId: offerId }))
      }

      ws.onmessage = async (event) => {
        let msgData = event.data
        if (msgData instanceof Blob) {
          msgData = await msgData.text()
        }
        console.log('Desktop: Received message from signaling server:', msgData)
        const data = JSON.parse(msgData)
        if (data.type === 'joined') {
          joinedCount++
          console.log('Desktop: joinedCount =', joinedCount)
          // Only send offer after both peers have joined
          if (joinedCount === 2 && !offerSent) {
            offerSent = true
            // Create offer
            const offer = await peerConnection.createOffer({
              offerToReceiveVideo: true,
              offerToReceiveAudio: true,
            })
            await peerConnection.setLocalDescription(offer)
            console.log(
              'Desktop: Sending offer to signaling server',
              offer,
              offerId,
            )
            ws.send(JSON.stringify({ type: 'offer', offer, roomId: offerId }))
          }
        } else if (data.type === 'answer') {
          console.log('Received answer via signaling server')
          await peerConnection.setRemoteDescription(
            new RTCSessionDescription(data.answer),
          )
        } else if (data.type === 'candidate') {
          console.log('Received ICE candidate via signaling server')
          try {
            await peerConnection.addIceCandidate(data.candidate)
          } catch (e) {
            console.error('Error adding ICE candidate:', e)
          }
        } else {
          console.log('Desktop: Unhandled signaling message', data)
        }
      }

      // Handle incoming stream
      peerConnection.ontrack = (event) => {
        const stream = event.streams[0]
        setRemoteStream(stream)
        setConnectionState((prev) => ({ ...prev, status: 'connected' }))

        // Start bandwidth monitoring
        bandwidthMonitor.current = { startTime: Date.now(), bytesReceived: 0 }

        // Monitor bandwidth using WebRTC stats (optional enhancement)
        const monitorBandwidth = async () => {
          try {
            const stats = await peerConnection.getStats()
            stats.forEach((report) => {
              if (
                report.type === 'inbound-rtp' &&
                report.mediaType === 'video'
              ) {
                const bytesReceived = report.bytesReceived || 0
                const currentTime = Date.now()
                const duration =
                  (currentTime - bandwidthMonitor.current.startTime) / 1000

                if (duration > 0) {
                  const bandwidth =
                    (bytesReceived - bandwidthMonitor.current.bytesReceived) /
                    duration
                  bandwidthMonitor.current.bytesReceived = bytesReceived
                  bandwidthMonitor.current.startTime = currentTime
                }
              }
            })
          } catch (error) {
            // Stats API might not be available in all browsers
          }
        }

        // Monitor every 5 seconds
        const bandwidthInterval = setInterval(monitorBandwidth, 5000)

        // Cleanup interval when stream ends
        stream.addEventListener('inactive', () => {
          clearInterval(bandwidthInterval)
        })
      }

      // Handle connection state changes
      peerConnection.onconnectionstatechange = () => {
        const state = peerConnection.connectionState
        console.log('Connection state:', state)
        if (state === 'connected') {
          setConnectionState((prev) => ({ ...prev, status: 'connected' }))
        } else if (state === 'disconnected' || state === 'failed') {
          setConnectionState((prev) => ({ ...prev, status: 'disconnected' }))
          setRemoteStream(null)
        } else if (state === 'connecting') {
          setConnectionState((prev) => ({ ...prev, status: 'connecting' }))
        }
      }

      // Send ICE candidates to signaling server
      peerConnection.onicecandidate = (event) => {
        if (event.candidate) {
          ws.send(
            JSON.stringify({
              type: 'candidate',
              candidate: event.candidate,
              roomId: offerId,
            }),
          )
        }
      }

      // (Offer is now sent after both peers have joined)

      // Create connection URL with only the offerId, using local IP for phone access
      const localIp = '192.168.1.6' // Set your local IP here
      const port = 3000 // Change if your dev server runs on a different port
      const baseUrl = `http://${localIp}:${port}`
      const connectionUrl = `${baseUrl}/phone?offerId=${offerId}`

      // Generate QR code
      const qrCodeDataUrl = await QRCode.toDataURL(connectionUrl, {
        width: 256,
        margin: 2,
        errorCorrectionLevel: 'M',
      })

      setConnectionState({
        status: 'waiting',
        connectionUrl,
        qrCodeDataUrl,
      })

      // Cleanup on unmount
      return () => {
        ws.close()
        peerConnection.close()
      }
    } catch (error) {
      console.error('Error initializing WebRTC host:', error)
      setConnectionState((prev) => ({ ...prev, status: 'error' }))
    }
  }

  const copyUrlToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(connectionState.connectionUrl)
      alert('Connection URL copied to clipboard!')
    } catch (error) {
      console.error('Failed to copy URL:', error)
      // Fallback for browsers that don't support clipboard API
      const textArea = document.createElement('textarea')
      textArea.value = connectionState.connectionUrl
      document.body.appendChild(textArea)
      textArea.select()
      document.execCommand('copy')
      document.body.removeChild(textArea)
      alert('Connection URL copied to clipboard!')
    }
  }

  const startBenchmark = () => {
    if (isBenchmarking) return

    setIsBenchmarking(true)
    setBenchmarkResults(null)
    performanceTracker.current.reset()

    // Run benchmark for 30 seconds
    setTimeout(() => {
      const results = performanceTracker.current.export30SecondBenchmark()
      setBenchmarkResults(results)
      setIsBenchmarking(false)

      // Also log to console for easy copying
      console.log('30-Second Benchmark Results:')
      console.log(results)
    }, 30000)
  }

  const copyBenchmarkResults = async () => {
    if (!benchmarkResults) return

    try {
      await navigator.clipboard.writeText(benchmarkResults)
      alert('Benchmark results copied to clipboard!')
    } catch (error) {
      console.error('Failed to copy benchmark results:', error)
    }
  }

  const exportMetricsCSV = () => {
    if (!detailedMetrics || !currentMetrics) return

    const csvData = [
      ['Metric', 'Value', 'Unit'],
      ['Timestamp', new Date().toISOString(), ''],
      ['Uptime', detailedMetrics.uptime.toFixed(2), 'seconds'],
      ['Total Frames', detailedMetrics.frames.total.toString(), 'count'],
      [
        'Frames with Detections',
        detailedMetrics.frames.withDetections.toString(),
        'count',
      ],
      [
        'Detection Rate',
        (detailedMetrics.frames.detectionRate * 100).toFixed(1),
        '%',
      ],
      ['Average FPS', detailedMetrics.fps.avg.toFixed(2), 'fps'],
      ['Current FPS', detailedMetrics.fps.current.toFixed(2), 'fps'],
      ['Min FPS', detailedMetrics.fps.min.toFixed(2), 'fps'],
      ['Max FPS', detailedMetrics.fps.max.toFixed(2), 'fps'],
      ['E2E Latency P50', detailedMetrics.p50.e2e.toFixed(1), 'ms'],
      ['E2E Latency P95', detailedMetrics.p95.e2e.toFixed(1), 'ms'],
      ['E2E Latency P99', detailedMetrics.p99.e2e.toFixed(1), 'ms'],
      ['Inference Latency P50', detailedMetrics.p50.server.toFixed(1), 'ms'],
      ['Inference Latency P95', detailedMetrics.p95.server.toFixed(1), 'ms'],
      ['Inference Latency P99', detailedMetrics.p99.server.toFixed(1), 'ms'],
      ['Network Latency P50', detailedMetrics.p50.network.toFixed(1), 'ms'],
      ['Network Latency P95', detailedMetrics.p95.network.toFixed(1), 'ms'],
      ['Network Latency P99', detailedMetrics.p99.network.toFixed(1), 'ms'],
      ['Jitter', currentMetrics.jitter.toFixed(1), 'ms'],
      [
        'Bandwidth Estimate',
        (currentMetrics.bandwidth / 1024 / 1024).toFixed(2),
        'MB/s',
      ],
      ['Max Latency', currentMetrics.maxLatency.toFixed(1), 'ms'],
      ['Min Latency', currentMetrics.minLatency.toFixed(1), 'ms'],
    ]

    const csvContent = csvData.map((row) => row.join(',')).join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)

    const a = document.createElement('a')
    a.href = url
    a.download = `webrtc-metrics-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  const processFrame = async (frameId: number, captureTs: number) => {
    const video = videoRef.current
    const canvas = canvasRef.current
    if (!video || !canvas || !modelState.isReady || isProcessing) {
      return
    }

    setIsProcessing(true)

    try {
      const result = await objectDetectionService.detect(
        video,
        frameId,
        captureTs,
      )
      const overlayDisplayTs = Date.now()

      // Estimate frame data size (rough approximation)
      const frameDataSize = canvas.width * canvas.height * 3 // RGB bytes

      // Record performance metrics with frame size
      performanceTracker.current.recordFrame(
        result,
        overlayDisplayTs,
        frameDataSize,
      )

      // Update metrics every 15 frames for more responsive updates
      if (frameId % 15 === 0) {
        setCurrentMetrics(performanceTracker.current.getMetrics())
        setDetailedMetrics(performanceTracker.current.getDetailedMetrics())
      }

      return result
    } catch (error) {
      console.error('Frame processing failed:', error)
      return null
    } finally {
      setIsProcessing(false)
    }
  }

  const startObjectDetection = () => {
    let lastProcessTime = 0
    const targetFPS = 15 // Process at 15 FPS for performance
    const frameInterval = 1000 / targetFPS

    const drawFrame = async () => {
      const video = videoRef.current
      const canvas = canvasRef.current

      if (!video || !canvas || video.readyState < 2) {
        animationFrameRef.current = requestAnimationFrame(drawFrame)
        return
      }

      const ctx = canvas.getContext('2d')
      if (!ctx) {
        animationFrameRef.current = requestAnimationFrame(drawFrame)
        return
      }

      // Set canvas size to match video
      canvas.width = video.videoWidth
      canvas.height = video.videoHeight

      // Draw the video frame
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height)

      // Process frame for object detection at target FPS
      const currentTime = Date.now()
      if (
        currentTime - lastProcessTime >= frameInterval &&
        modelState.isReady
      ) {
        lastProcessTime = currentTime
        frameIdCounter.current++

        // Add to processing queue (keep only latest frames)
        processingQueue.current.push({
          frameId: frameIdCounter.current,
          captureTs: currentTime,
        })

        // Keep queue size manageable
        if (processingQueue.current.length > maxQueueSize) {
          processingQueue.current.shift()
        }

        // Process the latest frame
        const latestFrame =
          processingQueue.current[processingQueue.current.length - 1]
        if (latestFrame && !isProcessing) {
          processFrame(latestFrame.frameId, latestFrame.captureTs).then(
            (result) => {
              if (result && result.detections.length > 0) {
                // Draw detections on canvas
                drawDetections(
                  ctx,
                  result.detections,
                  canvas.width,
                  canvas.height,
                )
              }
            },
          )
        }
      }

      animationFrameRef.current = requestAnimationFrame(drawFrame)
    }

    drawFrame()
  }

  const drawDetections = (
    ctx: CanvasRenderingContext2D,
    detections: DetectionResult['detections'],
    canvasWidth: number,
    canvasHeight: number,
  ) => {
    detections.forEach((detection) => {
      const x = detection.xmin * canvasWidth
      const y = detection.ymin * canvasHeight
      const width = (detection.xmax - detection.xmin) * canvasWidth
      const height = (detection.ymax - detection.ymin) * canvasHeight

      // Draw bounding box
      ctx.strokeStyle = '#00ff00'
      ctx.lineWidth = 2
      ctx.strokeRect(x, y, width, height)

      // Draw label background
      ctx.fillStyle = 'rgba(0, 255, 0, 0.8)'
      const labelText = `${detection.label} ${Math.round(detection.score * 100)}%`
      ctx.font = '14px Arial'
      const textMetrics = ctx.measureText(labelText)
      const labelHeight = 20

      ctx.fillRect(x, y - labelHeight, textMetrics.width + 10, labelHeight)

      // Draw label text
      ctx.fillStyle = '#000000'
      ctx.fillText(labelText, x + 5, y - 5)
    })
  }

  const getStatusColor = () => {
    switch (connectionState.status) {
      case 'waiting':
        return 'text-yellow-600'
      case 'connecting':
        return 'text-blue-600'
      case 'connected':
        return 'text-green-600'
      case 'disconnected':
        return 'text-red-600'
      case 'error':
        return 'text-red-600'
      default:
        return 'text-gray-600'
    }
  }

  const getStatusText = () => {
    switch (connectionState.status) {
      case 'waiting':
        return 'Waiting for phone connection...'
      case 'connecting':
        return 'Connecting to phone...'
      case 'connected':
        return 'Connected! Receiving video stream'
      case 'disconnected':
        return 'Connection lost'
      case 'error':
        return 'Connection error occurred'
      default:
        return 'Unknown status'
    }
  }

  return (
    <div className="min-h-screen bg-gray-100 p-8">
      <div className="max-w-4xl mx-auto">
        <h1 className="text-3xl font-bold text-center mb-8">
          Desktop Host - WebRTC Camera Streaming
        </h1>

        {/* Connection Status */}
        <div className="bg-white rounded-lg shadow-md p-6 mb-8">
          <h2 className="text-xl font-semibold mb-4">Connection Status</h2>
          <p className={`text-lg font-medium ${getStatusColor()}`}>
            {getStatusText()}
          </p>
        </div>

        {/* Model Status */}
        <div className="bg-white rounded-lg shadow-md p-6 mb-8">
          <h2 className="text-xl font-semibold mb-4">Object Detection Model</h2>
          <div className="space-y-2">
            {modelState.isLoading && (
              <p className="text-blue-600 font-medium">
                Loading TensorFlow.js model...
              </p>
            )}
            {modelState.isReady && (
              <p className="text-green-600 font-medium">
                ✅ Model ready - MobileNet-SSD WASM
              </p>
            )}
            {modelState.error && (
              <p className="text-red-600 font-medium">
                ❌ Model error: {modelState.error}
              </p>
            )}
            {!modelState.isLoading &&
              !modelState.isReady &&
              !modelState.error && (
                <p className="text-gray-600 font-medium">Initializing...</p>
              )}
          </div>
        </div>

        {/* Performance Metrics */}
        {currentMetrics && (
          <div className="bg-white rounded-lg shadow-md p-6 mb-8">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-xl font-semibold">Performance Metrics</h2>
              <div className="flex gap-2">
                <button
                  onClick={startBenchmark}
                  disabled={isBenchmarking || !remoteStream}
                  className={`px-3 py-1 text-sm rounded ${
                    isBenchmarking
                      ? 'bg-yellow-500 text-white cursor-not-allowed'
                      : 'bg-blue-500 text-white hover:bg-blue-600'
                  }`}
                >
                  {isBenchmarking
                    ? 'Running 30s Benchmark...'
                    : 'Start 30s Benchmark'}
                </button>
                <button
                  onClick={exportMetricsCSV}
                  disabled={!detailedMetrics}
                  className="px-3 py-1 bg-green-500 text-white text-sm rounded hover:bg-green-600 disabled:bg-gray-300"
                >
                  Export CSV
                </button>
                <button
                  onClick={() => {
                    performanceTracker.current.reset()
                    setCurrentMetrics(null)
                    setDetailedMetrics(null)
                  }}
                  className="px-3 py-1 bg-gray-500 text-white text-sm rounded hover:bg-gray-600"
                >
                  Reset
                </button>
              </div>
            </div>

            {/* Main Metrics Grid */}
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-6">
              <div className="text-center">
                <p className="text-2xl font-bold text-blue-600">
                  {currentMetrics.processedFps.toFixed(1)}
                </p>
                <p className="text-sm text-gray-600">Processed FPS</p>
              </div>
              <div className="text-center">
                <p className="text-2xl font-bold text-green-600">
                  {currentMetrics.e2eLatency.toFixed(0)}ms
                </p>
                <p className="text-sm text-gray-600">E2E Latency</p>
              </div>
              <div className="text-center">
                <p className="text-2xl font-bold text-yellow-600">
                  {currentMetrics.serverLatency.toFixed(0)}ms
                </p>
                <p className="text-sm text-gray-600">Inference</p>
              </div>
              <div className="text-center">
                <p className="text-2xl font-bold text-purple-600">
                  {currentMetrics.networkLatency.toFixed(0)}ms
                </p>
                <p className="text-sm text-gray-600">Network</p>
              </div>
              <div className="text-center">
                <p className="text-2xl font-bold text-red-600">
                  {(currentMetrics.detectionRate * 100).toFixed(1)}%
                </p>
                <p className="text-sm text-gray-600">Detection Rate</p>
              </div>
            </div>

            {/* Detailed Metrics */}
            {detailedMetrics && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
                <div className="bg-gray-50 p-3 rounded">
                  <h4 className="font-semibold text-sm mb-2">
                    Latency Distribution
                  </h4>
                  <div className="text-xs space-y-1">
                    <div className="flex justify-between">
                      <span>P50 (Median):</span>
                      <span>{detailedMetrics.p50.e2e.toFixed(0)}ms</span>
                    </div>
                    <div className="flex justify-between">
                      <span>P95:</span>
                      <span>{detailedMetrics.p95.e2e.toFixed(0)}ms</span>
                    </div>
                    <div className="flex justify-between">
                      <span>P99:</span>
                      <span>{detailedMetrics.p99.e2e.toFixed(0)}ms</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Jitter:</span>
                      <span>{currentMetrics.jitter.toFixed(1)}ms</span>
                    </div>
                  </div>
                </div>

                <div className="bg-gray-50 p-3 rounded">
                  <h4 className="font-semibold text-sm mb-2">FPS Statistics</h4>
                  <div className="text-xs space-y-1">
                    <div className="flex justify-between">
                      <span>Current:</span>
                      <span>{detailedMetrics.fps.current.toFixed(1)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Average:</span>
                      <span>{detailedMetrics.fps.avg.toFixed(1)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Min:</span>
                      <span>{detailedMetrics.fps.min.toFixed(1)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Max:</span>
                      <span>{detailedMetrics.fps.max.toFixed(1)}</span>
                    </div>
                  </div>
                </div>

                <div className="bg-gray-50 p-3 rounded">
                  <h4 className="font-semibold text-sm mb-2">
                    Frame Statistics
                  </h4>
                  <div className="text-xs space-y-1">
                    <div className="flex justify-between">
                      <span>Total Frames:</span>
                      <span>{detailedMetrics.frames.total}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>With Detections:</span>
                      <span>{detailedMetrics.frames.withDetections}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Uptime:</span>
                      <span>{detailedMetrics.uptime.toFixed(1)}s</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Bandwidth:</span>
                      <span>
                        {(currentMetrics.bandwidth / 1024 / 1024).toFixed(1)}{' '}
                        MB/s
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div className="text-xs text-gray-500">
              <p>
                • E2E: Frame capture → overlay display • Inference: Object
                detection processing time
              </p>
              <p>
                • Network: Capture → processing start • Detection Rate: Frames
                with objects detected
              </p>
            </div>
          </div>
        )}

        {/* Benchmark Results */}
        {benchmarkResults && (
          <div className="bg-white rounded-lg shadow-md p-6 mb-8">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-xl font-semibold">
                30-Second Benchmark Results
              </h2>
              <button
                onClick={copyBenchmarkResults}
                className="px-3 py-1 bg-green-500 text-white text-sm rounded hover:bg-green-600"
              >
                Copy Results
              </button>
            </div>
            <pre className="bg-gray-100 p-4 rounded text-xs overflow-auto max-h-64">
              {benchmarkResults}
            </pre>
          </div>
        )}

        {/* QR Code and Connection Info */}
        {connectionState.qrCodeDataUrl && (
          <div className="bg-white rounded-lg shadow-md p-6 mb-8">
            <h2 className="text-xl font-semibold mb-4">Connect Your Phone</h2>
            <div className="grid md:grid-cols-2 gap-6">
              {/* QR Code */}
              <div className="text-center">
                <h3 className="text-lg font-medium mb-4">Scan QR Code</h3>
                <img
                  src={connectionState.qrCodeDataUrl}
                  alt="Connection QR Code"
                  className="mx-auto border-2 border-gray-200 rounded-lg"
                />
                <p className="text-sm text-gray-600 mt-2">
                  Scan this QR code with your phone's camera
                </p>
              </div>

              {/* Fallback URL */}
              <div>
                <h3 className="text-lg font-medium mb-4">
                  Or Enter URL Manually
                </h3>
                <div className="bg-gray-50 p-4 rounded-lg">
                  <p className="text-sm text-gray-600 mb-2">Connection URL:</p>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={connectionState.connectionUrl}
                      readOnly
                      className="flex-1 p-2 border border-gray-300 rounded text-sm"
                    />
                    <button
                      onClick={copyUrlToClipboard}
                      className="px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600 text-sm"
                    >
                      Copy
                    </button>
                  </div>
                  <p className="text-xs text-gray-500 mt-2">
                    Open this URL on your phone's browser
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Debug Info */}
        {remoteStream && (
          <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4 mb-6">
            <h3 className="text-lg font-semibold mb-2">Debug Info</h3>
            <div className="text-sm space-y-1">
              <p>
                <strong>Stream Active:</strong>{' '}
                {remoteStream.active ? 'Yes' : 'No'}
              </p>
              <p>
                <strong>Video Tracks:</strong>{' '}
                {remoteStream.getVideoTracks().length}
              </p>
              <p>
                <strong>Audio Tracks:</strong>{' '}
                {remoteStream.getAudioTracks().length}
              </p>
              {remoteStream.getVideoTracks().map((track, i) => (
                <div key={i}>
                  <p>
                    <strong>Video Track {i}:</strong> {track.label}
                  </p>
                  <p>
                    <strong>Enabled:</strong> {track.enabled ? 'Yes' : 'No'}
                  </p>
                  <p>
                    <strong>Muted:</strong> {track.muted ? 'Yes' : 'No'}
                  </p>
                  <p>
                    <strong>Ready State:</strong> {track.readyState}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Video Display */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <h2 className="text-xl font-semibold mb-4">
            Incoming Video Stream with Object Detection
          </h2>
          <div
            className="relative bg-black rounded-lg overflow-hidden"
            style={{ aspectRatio: '16/9' }}
          >
            {remoteStream ? (
              <>
                {/* Hidden video element for processing */}
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted={false}
                  className="hidden"
                  onLoadedMetadata={() => console.log('Video metadata loaded')}
                  onCanPlay={() => console.log('Video can play')}
                  onPlay={() => console.log('Video started playing')}
                  onError={(e) => console.error('Video error:', e)}
                />

                {/* Canvas for displaying video with overlays */}
                <canvas
                  ref={canvasRef}
                  className="w-full h-full object-cover"
                />

                <div className="absolute top-2 right-2 space-x-2">
                  <button
                    onClick={() => {
                      if (videoRef.current) {
                        console.log('Manual play attempt')
                        videoRef.current
                          .play()
                          .catch((e) => console.error('Manual play failed:', e))
                      }
                    }}
                    className="px-2 py-1 bg-blue-500 text-white text-xs rounded"
                  >
                    Play
                  </button>
                  <button
                    onClick={() => {
                      if (videoRef.current && remoteStream) {
                        console.log('Reassigning stream')
                        videoRef.current.srcObject = null
                        setTimeout(() => {
                          if (videoRef.current) {
                            videoRef.current.srcObject = remoteStream
                            videoRef.current.play()
                          }
                        }, 100)
                      }
                    }}
                    className="px-2 py-1 bg-green-500 text-white text-xs rounded"
                  >
                    Reload
                  </button>
                </div>
              </>
            ) : (
              <div className="absolute inset-0 flex items-center justify-center text-white">
                <div className="text-center">
                  <div className="text-6xl mb-4">📱</div>
                  <p className="text-lg">Waiting for phone camera stream...</p>
                  <p className="text-sm text-gray-300 mt-2">
                    Connect your phone using the QR code above
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Object Detection Info */}
          {/* Real-time Performance Summary */}
          {remoteStream && modelState.isReady && currentMetrics && (
            <div className="mt-4 p-3 bg-green-50 border border-green-200 rounded-lg">
              <div className="flex justify-between items-center">
                <div>
                  <p className="text-sm text-green-800">
                    🎯 Real-time object detection active - MobileNet-SSD COCO
                  </p>
                  <p className="text-xs text-green-700 mt-1">
                    Processing at 320×240 • Target: ~15 FPS • Low-resource
                    optimized
                  </p>
                </div>
                <div className="text-right text-xs text-green-700">
                  <p className="font-semibold">
                    {currentMetrics.processedFps.toFixed(1)} FPS
                  </p>
                  <p>{currentMetrics.e2eLatency.toFixed(0)}ms E2E</p>
                  <p>
                    {(currentMetrics.detectionRate * 100).toFixed(0)}% detection
                  </p>
                </div>
              </div>
            </div>
          )}
          {remoteStream && !modelState.isReady && (
            <div className="mt-4 p-3 bg-yellow-50 border border-yellow-200 rounded-lg">
              <p className="text-sm text-yellow-800">
                ⏳ Waiting for object detection model to load...
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
