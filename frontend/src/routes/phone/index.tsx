import { createFileRoute } from '@tanstack/react-router'
import { useState, useEffect, useRef } from 'react'

export const Route = createFileRoute('/phone/')({
  component: PhoneClient,
  validateSearch: (search: Record<string, unknown>) => {
    return {
      offer: (search.offer as string) || undefined,
      offerId: (search.offerId as string) || undefined,
    }
  },
})

interface PhoneClientState {
  connectionStatus: 'initializing' | 'connecting' | 'connected' | 'error' | 'camera-denied'
  cameraPermission: 'pending' | 'granted' | 'denied'
  localStream: MediaStream | null
  errorMessage: string
}

function PhoneClient() {
  const { offer, offerId } = Route.useSearch()
  const [state, setState] = useState<PhoneClientState>({
    connectionStatus: 'initializing',
    cameraPermission: 'pending',
    localStream: null,
    errorMessage: ''
  })
  
  const peerConnectionRef = useRef<RTCPeerConnection | null>(null)
  const localVideoRef = useRef<HTMLVideoElement>(null)

  // WebRTC configuration with STUN servers
  const rtcConfiguration: RTCConfiguration = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' }
    ],
    iceCandidatePoolSize: 10
  }

  useEffect(() => {
    initializePhoneClient()
    return () => {
      // Cleanup on unmount
      if (peerConnectionRef.current) {
        peerConnectionRef.current.close()
      }
      if (state.localStream) {
        state.localStream.getTracks().forEach(track => track.stop())
      }
    }
  }, [])

  useEffect(() => {
    // Update local video element when stream changes
    if (localVideoRef.current && state.localStream) {
      localVideoRef.current.srcObject = state.localStream
    }
  }, [state.localStream])

  const initializePhoneClient = async () => {
    try {
      // Check if we have an offerId or offer from URL parameters or localStorage
      let offerData: RTCSessionDescriptionInit | null = null

      if (offerId) {
        // Retrieve offer from localStorage using offerId
        const storedOffer = localStorage.getItem(`webrtc-offer-${offerId}`)
        if (storedOffer) {
          try {
            offerData = JSON.parse(storedOffer)
          } catch (error) {
            console.error('Error parsing offer from localStorage:', error)
            setState(prev => ({
              ...prev,
              connectionStatus: 'error',
              errorMessage: 'Invalid connection data. Please scan the QR code again.'
            }))
            return
          }
        } else {
          setState(prev => ({
            ...prev,
            connectionStatus: 'error',
            errorMessage: 'Connection expired or not found. Please scan the QR code again.'
          }))
          return
        }
      } else if (offer) {
        // Offer from URL parameters (legacy/fallback)
        try {
          offerData = JSON.parse(decodeURIComponent(offer))
        } catch (error) {
          console.error('Error parsing offer from URL:', error)
          setState(prev => ({
            ...prev,
            connectionStatus: 'error',
            errorMessage: 'Invalid connection URL. Please scan the QR code again.'
          }))
          return
        }
      } else {
        // Try to get offer from localStorage (legacy/fallback)
        const storedOffer = localStorage.getItem('webrtc-offer')
        if (storedOffer) {
          try {
            offerData = JSON.parse(storedOffer)
          } catch (error) {
            console.error('Error parsing stored offer:', error)
          }
        }
      }

      if (!offerData) {
        setState(prev => ({
          ...prev,
          connectionStatus: 'error',
          errorMessage: 'No connection offer found. Please scan the QR code from the desktop.'
        }))
        return
      }

      // Request camera access
      await requestCameraAccess()

      // Create WebRTC connection
      await createWebRTCConnection(offerData, offerId)

    } catch (error) {
      console.error('Error initializing phone client:', error)
      setState(prev => ({
        ...prev,
        connectionStatus: 'error',
        errorMessage: 'Failed to initialize connection. Please try again.'
      }))
    }
  }

  const requestCameraAccess = async () => {
    try {
      setState(prev => ({ ...prev, cameraPermission: 'pending' }))
      
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280, max: 1920 },
          height: { ideal: 720, max: 1080 },
          frameRate: { ideal: 30, max: 60 },
          facingMode: 'environment' // Use back camera by default
        },
        audio: true
      })

      setState(prev => ({ 
        ...prev, 
        localStream: stream, 
        cameraPermission: 'granted' 
      }))

      console.log('Camera access granted')
      return stream

    } catch (error) {
      console.error('Camera access error:', error)
      
      let errorMessage = 'Camera access denied. '
      if (error instanceof Error) {
        switch (error.name) {
          case 'NotAllowedError':
            errorMessage += 'Please allow camera access and refresh the page.'
            break
          case 'NotFoundError':
            errorMessage += 'No camera device found.'
            break
          case 'NotReadableError':
            errorMessage += 'Camera is being used by another application.'
            break
          default:
            errorMessage += 'Please check your camera settings and try again.'
        }
      }

      setState(prev => ({ 
        ...prev, 
        cameraPermission: 'denied',
        connectionStatus: 'camera-denied',
        errorMessage 
      }))
      throw error
    }
  }

  const createWebRTCConnection = async (offerData: RTCSessionDescriptionInit, offerId?: string) => {
    try {
      setState(prev => ({ ...prev, connectionStatus: 'connecting' }))

      // Create peer connection
      const peerConnection = new RTCPeerConnection(rtcConfiguration)
      peerConnectionRef.current = peerConnection

      // Add local stream to peer connection
      if (state.localStream) {
        state.localStream.getTracks().forEach(track => {
          peerConnection.addTrack(track, state.localStream!)
        })
      }

      // Handle connection state changes
      peerConnection.onconnectionstatechange = () => {
        const connectionState = peerConnection.connectionState
        console.log('Connection state:', connectionState)
        
        if (connectionState === 'connected') {
          setState(prev => ({ ...prev, connectionStatus: 'connected' }))
        } else if (connectionState === 'disconnected' || connectionState === 'failed') {
          setState(prev => ({ 
            ...prev, 
            connectionStatus: 'error',
            errorMessage: 'Connection lost. Please try reconnecting.' 
          }))
        }
      }

      // Handle ICE candidates
      peerConnection.onicecandidate = (event) => {
        if (event.candidate) {
          console.log('ICE candidate generated')
        }
      }

      // Set remote description (offer from desktop)
      await peerConnection.setRemoteDescription(new RTCSessionDescription(offerData))

      // Create answer
      const answer = await peerConnection.createAnswer()
      await peerConnection.setLocalDescription(answer)

      // Send answer back to desktop (using localStorage as simple signaling)
      if (offerId) {
        localStorage.setItem(`webrtc-answer-${offerId}`, JSON.stringify(answer))
      } else {
        localStorage.setItem('webrtc-answer', JSON.stringify(answer))
      }

      console.log('WebRTC answer created and sent')

    } catch (error) {
      console.error('Error creating WebRTC connection:', error)
      setState(prev => ({ 
        ...prev, 
        connectionStatus: 'error',
        errorMessage: 'Failed to establish connection. Please try again.' 
      }))
    }
  }

  const retryConnection = () => {
    // Reset state and try again
    setState({
      connectionStatus: 'initializing',
      cameraPermission: 'pending',
      localStream: null,
      errorMessage: ''
    })
    
    // Close existing connection
    if (peerConnectionRef.current) {
      peerConnectionRef.current.close()
    }
    
    // Stop existing stream
    if (state.localStream) {
      state.localStream.getTracks().forEach(track => track.stop())
    }
    
    // Reinitialize
    initializePhoneClient()
  }

  const switchCamera = async () => {
    if (!state.localStream) return

    try {
      // Stop current stream
      state.localStream.getTracks().forEach(track => track.stop())

      // Get current facing mode
      const videoTrack = state.localStream.getVideoTracks()[0]
      const settings = videoTrack.getSettings()
      const currentFacingMode = settings.facingMode
      
      // Switch to opposite camera
      const newFacingMode = currentFacingMode === 'environment' ? 'user' : 'environment'

      // Request new stream with switched camera
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280, max: 1920 },
          height: { ideal: 720, max: 1080 },
          frameRate: { ideal: 30, max: 60 },
          facingMode: newFacingMode
        },
        audio: true
      })

      setState(prev => ({ ...prev, localStream: newStream }))

      // Update peer connection with new stream
      if (peerConnectionRef.current) {
        // Remove old tracks
        const senders = peerConnectionRef.current.getSenders()
        senders.forEach(sender => {
          if (sender.track) {
            peerConnectionRef.current!.removeTrack(sender)
          }
        })

        // Add new tracks
        newStream.getTracks().forEach(track => {
          peerConnectionRef.current!.addTrack(track, newStream)
        })
      }

    } catch (error) {
      console.error('Error switching camera:', error)
    }
  }

  const getStatusColor = () => {
    switch (state.connectionStatus) {
      case 'initializing': return 'text-blue-600'
      case 'connecting': return 'text-yellow-600'
      case 'connected': return 'text-green-600'
      case 'error': 
      case 'camera-denied': return 'text-red-600'
      default: return 'text-gray-600'
    }
  }

  const getStatusText = () => {
    switch (state.connectionStatus) {
      case 'initializing': return 'Initializing connection...'
      case 'connecting': return 'Connecting to desktop...'
      case 'connected': return 'Connected! Streaming to desktop'
      case 'camera-denied': return 'Camera access required'
      case 'error': return 'Connection error'
      default: return 'Unknown status'
    }
  }

  return (
    <div className="min-h-screen bg-gray-900 text-white p-4">
      <div className="max-w-md mx-auto">
        <h1 className="text-2xl font-bold text-center mb-6">Phone Client - Camera Stream</h1>
        
        {/* Connection Status */}
        <div className="bg-gray-800 rounded-lg p-4 mb-6">
          <h2 className="text-lg font-semibold mb-2">Status</h2>
          <p className={`font-medium ${getStatusColor()}`}>
            {getStatusText()}
          </p>
          {state.errorMessage && (
            <p className="text-red-400 text-sm mt-2">{state.errorMessage}</p>
          )}
        </div>

        {/* Camera Permission Status */}
        <div className="bg-gray-800 rounded-lg p-4 mb-6">
          <h2 className="text-lg font-semibold mb-2">Camera</h2>
          <p className={`text-sm ${
            state.cameraPermission === 'granted' ? 'text-green-400' : 
            state.cameraPermission === 'denied' ? 'text-red-400' : 'text-yellow-400'
          }`}>
            {state.cameraPermission === 'granted' ? 'Camera access granted' :
             state.cameraPermission === 'denied' ? 'Camera access denied' :
             'Requesting camera access...'}
          </p>
        </div>

        {/* Local Video Preview */}
        <div className="bg-gray-800 rounded-lg p-4 mb-6">
          <h2 className="text-lg font-semibold mb-4">Your Camera</h2>
          <div className="relative bg-black rounded-lg overflow-hidden" style={{ aspectRatio: '16/9' }}>
            {state.localStream ? (
              <video
                ref={localVideoRef}
                autoPlay
                playsInline
                muted={true}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="text-center">
                  <div className="text-4xl mb-2">📷</div>
                  <p className="text-sm text-gray-400">Camera preview will appear here</p>
                </div>
              </div>
            )}
          </div>
          
          {/* Camera Controls */}
          {state.localStream && (
            <div className="flex justify-center mt-4">
              <button
                onClick={switchCamera}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm"
              >
                Switch Camera
              </button>
            </div>
          )}
        </div>

        {/* Action Buttons */}
        <div className="space-y-3">
          {(state.connectionStatus === 'error' || state.connectionStatus === 'camera-denied') && (
            <button
              onClick={retryConnection}
              className="w-full px-4 py-3 bg-green-600 text-white rounded-lg hover:bg-green-700 font-medium"
            >
              Retry Connection
            </button>
          )}
          
          {state.connectionStatus === 'connected' && (
            <div className="text-center">
              <p className="text-green-400 text-sm">
                ✅ Successfully streaming to desktop!
              </p>
            </div>
          )}
        </div>

        {/* Instructions */}
        {!offer && state.connectionStatus === 'error' && (
          <div className="bg-yellow-900 border border-yellow-600 rounded-lg p-4 mt-6">
            <h3 className="font-semibold text-yellow-200 mb-2">Instructions</h3>
            <p className="text-yellow-100 text-sm">
              To connect to the desktop, please scan the QR code displayed on the desktop browser 
              or enter the connection URL manually.
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
