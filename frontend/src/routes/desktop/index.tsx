import { createFileRoute } from '@tanstack/react-router'
import { useState, useEffect, useRef } from 'react'
import * as QRCode from 'qrcode'
// @ts-ignore
import ReconnectingWebSocket from 'reconnecting-websocket'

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

function DesktopHost() {
  const [connectionState, setConnectionState] = useState<ConnectionState>({
    status: 'waiting',
    connectionUrl: '',
    qrCodeDataUrl: '',
  })
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null)
  const peerConnectionRef = useRef<RTCPeerConnection | null>(null)
  const videoRef = useRef<HTMLVideoElement>(null)

  // WebRTC configuration with STUN servers
  const rtcConfiguration: RTCConfiguration = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
    ],
    iceCandidatePoolSize: 10,
  }

  useEffect(() => {
    initializeWebRTCHost()
    return () => {
      // Cleanup on unmount
      if (peerConnectionRef.current) {
        peerConnectionRef.current.close()
      }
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
      video.onplaying = () => console.log('Video is playing')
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

      let joinedCount = 0;
      let offerSent = false;
      ws.onopen = () => {
        console.log('WebSocket open, sending join for room', offerId)
        ws.send(JSON.stringify({ type: 'join', roomId: offerId }))
      }

      ws.onmessage = async (event) => {
        let msgData = event.data;
        if (msgData instanceof Blob) {
          msgData = await msgData.text();
        }
        console.log('Desktop: Received message from signaling server:', msgData);
        const data = JSON.parse(msgData);
        if (data.type === 'joined') {
          joinedCount++;
          console.log('Desktop: joinedCount =', joinedCount);
          // Only send offer after both peers have joined
          if (joinedCount === 2 && !offerSent) {
            offerSent = true;
            // Create offer
            const offer = await peerConnection.createOffer({
              offerToReceiveVideo: true,
              offerToReceiveAudio: true,
            });
            await peerConnection.setLocalDescription(offer);
            console.log('Desktop: Sending offer to signaling server', offer, offerId);
            ws.send(JSON.stringify({ type: 'offer', offer, roomId: offerId }));
          }
        } else if (data.type === 'answer') {
          console.log('Received answer via signaling server');
          await peerConnection.setRemoteDescription(new RTCSessionDescription(data.answer));
        } else if (data.type === 'candidate') {
          console.log('Received ICE candidate via signaling server');
          try {
            await peerConnection.addIceCandidate(data.candidate);
          } catch (e) {
            console.error('Error adding ICE candidate:', e);
          }
        } else {
          console.log('Desktop: Unhandled signaling message', data);
        }
      }

      // Handle incoming stream
      peerConnection.ontrack = (event) => {
        const stream = event.streams[0]
        setRemoteStream(stream)
        setConnectionState((prev) => ({ ...prev, status: 'connected' }))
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
          ws.send(JSON.stringify({ type: 'candidate', candidate: event.candidate, roomId: offerId }))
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
          <h2 className="text-xl font-semibold mb-4">Incoming Video Stream</h2>
          <div
            className="relative bg-black rounded-lg overflow-hidden"
            style={{ aspectRatio: '16/9' }}
          >
            {remoteStream ? (
              <>
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted={false}
                  controls={true}
                  className="w-full h-full object-cover"
                  onLoadedMetadata={() => console.log('Video metadata loaded')}
                  onCanPlay={() => console.log('Video can play')}
                  onPlay={() => console.log('Video started playing')}
                  onError={(e) => console.error('Video error:', e)}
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
        </div>
      </div>
    </div>
  )
}
