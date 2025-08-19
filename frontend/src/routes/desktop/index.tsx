import { createFileRoute } from '@tanstack/react-router'
import { useState, useEffect, useRef } from 'react'
import * as QRCode from 'qrcode'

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
      videoRef.current.srcObject = remoteStream
    }
  }, [remoteStream])

  const initializeWebRTCHost = async () => {
    try {
      // Create peer connection
      const peerConnection = new RTCPeerConnection(rtcConfiguration)
      peerConnectionRef.current = peerConnection

      // Handle incoming stream
      peerConnection.ontrack = (event) => {
        console.log('Received remote stream')
        setRemoteStream(event.streams[0])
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

      // Handle ICE candidates
      peerConnection.onicecandidate = (event) => {
        if (event.candidate) {
          console.log('ICE candidate generated')
        }
      }

      // Create offer
      const offer = await peerConnection.createOffer({
        offerToReceiveVideo: true,
        offerToReceiveAudio: true,
      })

      await peerConnection.setLocalDescription(offer)

      // Generate a short ID for this offer
      const offerId = generateShortId(8)
      // Store offer in localStorage under the ID
      localStorage.setItem(`webrtc-offer-${offerId}`, JSON.stringify(offer))

      // Create connection URL with only the offerId
      const baseUrl = window.location.origin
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

      // Listen for answers (in a real app, this would be through a signaling server)
      // For now, we'll use localStorage as a simple signaling mechanism
      const checkForAnswer = () => {
        const answer = localStorage.getItem(`webrtc-answer-${offerId}`)
        if (answer) {
          try {
            const answerData = JSON.parse(answer)
            peerConnection.setRemoteDescription(
              new RTCSessionDescription(answerData),
            )
            localStorage.removeItem(`webrtc-answer-${offerId}`)
            console.log('Answer received and set')
          } catch (error) {
            console.error('Error processing answer:', error)
          }
        }
      }

      // Poll for answer every second
      const answerInterval = setInterval(checkForAnswer, 1000)

      // Cleanup interval on component unmount
      return () => {
        clearInterval(answerInterval)
        // Optionally clean up the offer from localStorage
        localStorage.removeItem(`webrtc-offer-${offerId}`)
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

        {/* Video Display */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <h2 className="text-xl font-semibold mb-4">Incoming Video Stream</h2>
          <div
            className="relative bg-black rounded-lg overflow-hidden"
            style={{ aspectRatio: '16/9' }}
          >
            {remoteStream ? (
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted={false}
                className="w-full h-full object-cover"
              />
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
