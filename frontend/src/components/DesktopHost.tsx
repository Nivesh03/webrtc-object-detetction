import { useState, useEffect, useRef } from 'react'
import ReconnectingWebSocket from 'reconnecting-websocket'
import * as QRCode from 'qrcode'
import {
  PerformanceTracker,
  type DetectionMode,
} from '../utils/objectDetection'
import {
  generateShortId,
  getStatusColor,
  getStatusText,
  drawDetections,
} from '../utils/desktopHelpers'
import { detectionModeManager } from '../utils/detectionModeManager'
import QRConnectionInfo from './QRConnectionInfo'
import PerformanceMetrics from './PerformanceMetrics'
import DebugInfo from './DebugInfo'
import VideoDisplay from './VideoDisplay'
import DetectionModeSelector from './DetectionModeSelector'

// ...existing code from DesktopHost component, with UI split into subcomponents and helpers imported...

// For brevity, the full DesktopHost code will be moved here, using the new subcomponents and helpers.
// The logic will be split so that QR code, metrics, debug info, and video display are in their own components.

interface ConnectionState {
  status: 'waiting' | 'connecting' | 'connected' | 'disconnected' | 'error'
  connectionUrl: string
  qrCodeDataUrl: string
}

interface ModelState {
  isLoading: boolean
  isReady: boolean
  error: string | null
  mode: DetectionMode
}

export default function DesktopHost() {
  const [connectionState, setConnectionState] = useState<ConnectionState>({
    status: 'waiting',
    connectionUrl: '',
    qrCodeDataUrl: '',
  })
  const [modelState, setModelState] = useState<ModelState>({
    isLoading: false,
    isReady: false,
    error: null,
    mode: 'wasm',
  })
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null)
  const [currentMetrics, setCurrentMetrics] = useState<any>(null)
  const [detailedMetrics, setDetailedMetrics] = useState<any>(null)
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
  const maxQueueSize = 3
  const latestDetectionsRef = useRef<any[]>([])

  const rtcConfiguration: RTCConfiguration = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
    ],
    iceCandidatePoolSize: 10,
  }

  const initializeModel = async (mode: DetectionMode = 'wasm') => {
    setModelState((prev) => ({
      ...prev,
      isLoading: true,
      isReady: false,
      error: null,
      mode,
    }))
    try {
      // Use the detection mode manager for initialization
      await detectionModeManager.initialize({
        mode,
        autoFallback: true,
        serverConfig: {
          serverUrl: 'http://localhost:8081',
          websocketUrl: 'ws://localhost:8081/ws',
          webrtcUrl: 'http://localhost:8081/offer',
        },
      })
      setModelState((prev) => ({
        ...prev,
        isLoading: false,
        isReady: true,
        error: null,
      }))
      console.log(`Object detection model ready in ${mode} mode`)
    } catch (error: any) {
      console.error('Failed to initialize model:', error)
      setModelState((prev) => ({
        ...prev,
        isLoading: false,
        isReady: false,
        error: error instanceof Error ? error.message : 'Failed to load model',
      }))
    }
  }

  const handleModeChange = async (newMode: DetectionMode) => {
    console.log(`Switching to ${newMode} mode...`)
    setModelState((prev) => ({ ...prev, mode: newMode }))
    await initializeModel(newMode)
  }

  useEffect(() => {
    initializeModel()
    initializeWebRTCHost()
    
    // Expose performance tracker globally for benchmarking
    ;(window as any).performanceTracker = performanceTracker.current
    
    return () => {
      if (peerConnectionRef.current) peerConnectionRef.current.close()
      if (animationFrameRef.current)
        cancelAnimationFrame(animationFrameRef.current)
      detectionModeManager.dispose()
      
      // Clean up global reference
      delete (window as any).performanceTracker
    }
    // eslint-disable-next-line
  }, [])

  useEffect(() => {
    if (videoRef.current && remoteStream) {
      const video = videoRef.current
      video.srcObject = remoteStream
      video.onloadstart = () => console.log('Video load started')
      video.onloadeddata = () => console.log('Video data loaded')
      video.oncanplaythrough = () => console.log('Video can play through')
      video.onplaying = () => {
        console.log('Video is playing')
        if (modelState.isReady) startObjectDetection()
      }
      video.onwaiting = () => console.log('Video is waiting')
      video.onstalled = () => console.log('Video stalled')
      video.onemptied = () => console.log('Video emptied')
      video.load()
      setTimeout(() => {
        video
          .play()
          .catch((error) => console.error('Error playing video:', error))
      }, 100)
    }
    return () => {
      if (animationFrameRef.current)
        cancelAnimationFrame(animationFrameRef.current)
    }
    // eslint-disable-next-line
  }, [remoteStream])

  const initializeWebRTCHost = async () => {
    try {
      const peerConnection = new RTCPeerConnection(rtcConfiguration)
      peerConnectionRef.current = peerConnection
      const offerId = generateShortId(8)
      const ws = new ReconnectingWebSocket('ws://192.168.1.6:3001')
      let joinedCount = 0
      let offerSent = false
      ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'join', roomId: offerId }))
      }
      ws.onmessage = async (event) => {
        let msgData = event.data
        if (msgData instanceof Blob) msgData = await msgData.text()
        const data = JSON.parse(msgData)
        if (data.type === 'joined') {
          joinedCount++
          if (joinedCount === 2 && !offerSent) {
            offerSent = true
            const offer = await peerConnection.createOffer({
              offerToReceiveVideo: true,
              offerToReceiveAudio: true,
            })
            await peerConnection.setLocalDescription(offer)
            ws.send(JSON.stringify({ type: 'offer', offer, roomId: offerId }))
          }
        } else if (data.type === 'answer') {
          await peerConnection.setRemoteDescription(
            new RTCSessionDescription(data.answer),
          )
        } else if (data.type === 'candidate') {
          try {
            await peerConnection.addIceCandidate(data.candidate)
          } catch (e) {
            console.error('Error adding ICE candidate:', e)
          }
        }
      }
      peerConnection.ontrack = (event) => {
        const stream = event.streams[0]
        setRemoteStream(stream)
        setConnectionState((prev) => ({ ...prev, status: 'connected' }))
        bandwidthMonitor.current = { startTime: Date.now(), bytesReceived: 0 }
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
                  bandwidthMonitor.current.bytesReceived = bytesReceived
                  bandwidthMonitor.current.startTime = currentTime
                }
              }
            })
          } catch {}
        }
        const bandwidthInterval = setInterval(monitorBandwidth, 5000)
        stream.addEventListener('inactive', () =>
          clearInterval(bandwidthInterval),
        )
      }
      peerConnection.onconnectionstatechange = () => {
        const state = peerConnection.connectionState
        if (state === 'connected')
          setConnectionState((prev) => ({ ...prev, status: 'connected' }))
        else if (state === 'disconnected' || state === 'failed') {
          setConnectionState((prev) => ({ ...prev, status: 'disconnected' }))
          setRemoteStream(null)
        } else if (state === 'connecting')
          setConnectionState((prev) => ({ ...prev, status: 'connecting' }))
      }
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
      const localIp = '192.168.1.6'
      const port = 3000
      const baseUrl = `http://${localIp}:${port}`
      const connectionUrl = `${baseUrl}/phone?offerId=${offerId}`
      const qrCodeDataUrl = await QRCode.toDataURL(connectionUrl, {
        width: 256,
        margin: 2,
        errorCorrectionLevel: 'M',
      })
      setConnectionState({ status: 'waiting', connectionUrl, qrCodeDataUrl })
      return () => {
        ws.close()
        peerConnection.close()
      }
    } catch (error) {
      setConnectionState((prev) => ({ ...prev, status: 'error' }))
    }
  }

  const copyUrlToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(connectionState.connectionUrl)
      alert('Connection URL copied to clipboard!')
    } catch {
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
    setTimeout(() => {
      const results = performanceTracker.current.export30SecondBenchmark()
      setBenchmarkResults(results)
      setIsBenchmarking(false)
      console.log('30-Second Benchmark Results:')
      console.log(results)
      downloadBenchmarkJSON(results)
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

  const downloadBenchmarkJSON = (results: string) => {
    if (!results) return
    const blob = new Blob([results], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `metrics-${new Date()
      .toISOString()
      .slice(0, 19)
      .replace(/:/g, '-')}.json`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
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
    if (!video || !canvas || !modelState.isReady || isProcessing) return
    setIsProcessing(true)
    try {
      const detectionService = detectionModeManager.getService()
      const result = await detectionService.detect(video, frameId, captureTs)
      const overlayDisplayTs = Date.now()
      const frameDataSize = canvas.width * canvas.height * 3
      performanceTracker.current.recordFrame(
        result,
        overlayDisplayTs,
        frameDataSize,
      )
      // Store the latest detections in the ref
      if (result && result.detections) {
        latestDetectionsRef.current = result.detections
      } else {
        latestDetectionsRef.current = []
      }
      if (frameId % 15 === 0) {
        setCurrentMetrics(performanceTracker.current.getMetrics())
        setDetailedMetrics(performanceTracker.current.getDetailedMetrics())
      }
    } catch (error) {
      console.error('Frame processing failed:', error)
      latestDetectionsRef.current = [] // Clear on error
    } finally {
      setIsProcessing(false)
    }
  }

  const startObjectDetection = () => {
    let lastProcessTime = 0
    const targetFPS = modelState.mode === 'server' ? 8 : 15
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

      canvas.width = video.videoWidth
      canvas.height = video.videoHeight

      // Draw the video frame first
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height)

      // Then, draw the latest detections on top
      if (latestDetectionsRef.current.length > 0) {
        drawDetections(
          ctx,
          latestDetectionsRef.current,
          canvas.width,
          canvas.height,
        )
      }

      const currentTime = Date.now()
      if (
        currentTime - lastProcessTime >= frameInterval &&
        modelState.isReady &&
        !isProcessing
      ) {
        lastProcessTime = currentTime
        frameIdCounter.current++
        const frameId = frameIdCounter.current
        const captureTs = currentTime

        // Process the frame to get new detections, but don't draw here
        processFrame(frameId, captureTs)
      }

      animationFrameRef.current = requestAnimationFrame(drawFrame)
    }

    drawFrame()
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
          <p
            className={`text-lg font-medium ${getStatusColor(connectionState.status)}`}
          >
            {getStatusText(connectionState.status)}
          </p>
        </div>
        {/* Detection Mode Selector */}
        <DetectionModeSelector
          onModeChange={handleModeChange}
          defaultMode="wasm"
          autoDetect={true}
        />

        {/* Model Status */}
        <div className="bg-white rounded-lg shadow-md p-6 mb-8">
          <h2 className="text-xl font-semibold mb-4">Object Detection Model</h2>
          <div className="space-y-2">
            {modelState.isLoading && (
              <p className="text-blue-600 font-medium">
                Loading {modelState.mode.toUpperCase()} detection model...
              </p>
            )}
            {modelState.isReady && (
              <p className="text-green-600 font-medium">
                ✅ Model ready -{' '}
                {modelState.mode === 'server'
                  ? 'Server-based ONNX'
                  : 'MobileNet-SSD WASM'}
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
          <PerformanceMetrics
            currentMetrics={currentMetrics}
            detailedMetrics={detailedMetrics}
            isBenchmarking={isBenchmarking}
            startBenchmark={startBenchmark}
            exportMetricsCSV={exportMetricsCSV}
            resetMetrics={() => {
              performanceTracker.current.reset()
              setCurrentMetrics(null)
              setDetailedMetrics(null)
            }}
          />
        )}

        {/* Hidden metrics for benchmarking */}
        {currentMetrics && (
          <div
            data-testid="performance-metrics"
            style={{ display: 'none' }}
          >
            {JSON.stringify({
              ...currentMetrics,
              mode: modelState.mode,
              timestamp: Date.now()
            })}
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
          <QRConnectionInfo
            qrCodeDataUrl={connectionState.qrCodeDataUrl}
            connectionUrl={connectionState.connectionUrl}
            copyUrlToClipboard={copyUrlToClipboard}
          />
        )}
        {/* Debug Info */}
        {/* {remoteStream && <DebugInfo remoteStream={remoteStream} />} */}
        {/* Video Display */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <h2 className="text-xl font-semibold mb-4">
            Incoming Video Stream with Object Detection
          </h2>
          <VideoDisplay
            videoRef={videoRef}
            canvasRef={canvasRef}
            remoteStream={remoteStream}
            modelState={modelState}
            currentMetrics={currentMetrics}
            onManualPlay={() => {
              if (videoRef.current)
                videoRef.current
                  .play()
                  .catch((e) => console.error('Manual play failed:', e))
            }}
            onReload={() => {
              if (videoRef.current && remoteStream) {
                videoRef.current.srcObject = null
                setTimeout(() => {
                  if (videoRef.current) {
                    videoRef.current.srcObject = remoteStream
                    videoRef.current.play()
                  }
                }, 100)
              }
            }}
          />
          {/* Real-time Performance Summary */}
          {remoteStream && modelState.isReady && currentMetrics && (
            <div className="mt-4 p-3 bg-green-50 border border-green-200 rounded-lg">
              <div className="flex justify-between items-center">
                <div>
                  <p className="text-sm text-green-800">
                    🎯 Real-time object detection active -{' '}
                    {modelState.mode === 'server'
                      ? 'Server ONNX'
                      : 'MobileNet-SSD WASM'}
                  </p>
                  <p className="text-xs text-green-700 mt-1">
                    Processing at 320×240 • Target: ~15 FPS •{' '}
                    {modelState.mode === 'server'
                      ? 'Server-optimized'
                      : 'Low-resource optimized'}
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
