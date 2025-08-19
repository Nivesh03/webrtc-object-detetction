# Design Document

## Overview

This system implements a WebRTC-based camera streaming solution using React and TypeScript. The desktop browser acts as the signaling server and video receiver, while the mobile browser captures and streams camera feed. The architecture uses a direct peer-to-peer connection with minimal signaling through URL parameters and local storage for connection establishment.

## Architecture

### High-Level Architecture

```mermaid
graph TB
    A[Desktop Browser - Host] --> B[QR Code Generator]
    A --> C[WebRTC Peer Connection]
    A --> D[Video Display]
    
    E[Phone Browser - Client] --> F[QR Code Scanner/URL Input]
    E --> G[Camera Capture]
    E --> H[WebRTC Peer Connection]
    
    C <--> H
    G --> H
    H --> C
    C --> D
    
    B --> I[Connection URL with Offer]
    I --> F
```

### Component Flow

1. **Desktop (Host) Initialization**
   - Generate WebRTC offer
   - Create connection URL with encoded offer
   - Display QR code and fallback URL
   - Wait for answer from client

2. **Phone (Client) Connection**
   - Scan QR code or enter URL manually
   - Extract offer from URL parameters
   - Request camera permissions
   - Create WebRTC answer
   - Establish peer connection

3. **Video Streaming**
   - Phone captures camera stream
   - Stream transmitted via WebRTC data channel
   - Desktop receives and displays stream
   - Both devices show connection status

## Components and Interfaces

### Core Components

#### 1. Desktop Host Component (`/desktop`)
```typescript
interface DesktopHostProps {
  onConnectionEstablished: (stream: MediaStream) => void;
  onConnectionLost: () => void;
}

interface DesktopHostState {
  connectionUrl: string;
  peerConnection: RTCPeerConnection | null;
  remoteStream: MediaStream | null;
  connectionStatus: 'waiting' | 'connecting' | 'connected' | 'disconnected';
}
```

#### 2. Phone Client Component (`/phone`)
```typescript
interface PhoneClientProps {
  offer?: string; // From URL parameters
}

interface PhoneClientState {
  peerConnection: RTCPeerConnection | null;
  localStream: MediaStream | null;
  connectionStatus: 'initializing' | 'connecting' | 'connected' | 'error';
  cameraPermission: 'pending' | 'granted' | 'denied';
}
```

#### 3. QR Code Generator
```typescript
interface QRCodeGeneratorProps {
  data: string;
  size?: number;
  errorCorrectionLevel?: 'L' | 'M' | 'Q' | 'H';
}
```

#### 4. Video Display Component
```typescript
interface VideoDisplayProps {
  stream: MediaStream | null;
  muted?: boolean;
  autoPlay?: boolean;
  playsInline?: boolean;
}
```

### WebRTC Configuration

```typescript
const rtcConfiguration: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ],
  iceCandidatePoolSize: 10
};
```

## Data Models

### Connection State
```typescript
interface ConnectionState {
  id: string;
  status: 'waiting' | 'connecting' | 'connected' | 'disconnected' | 'error';
  createdAt: Date;
  connectedAt?: Date;
  lastActivity: Date;
}
```

### WebRTC Offer/Answer
```typescript
interface SignalingData {
  type: 'offer' | 'answer';
  sdp: string;
  timestamp: number;
}
```

### Camera Stream Configuration
```typescript
interface CameraConfig {
  video: {
    width: { ideal: number; max: number };
    height: { ideal: number; max: number };
    frameRate: { ideal: number; max: number };
    facingMode: 'user' | 'environment';
  };
  audio: boolean;
}
```

## Error Handling

### Error Types
1. **Camera Permission Errors**
   - NotAllowedError: User denied camera access
   - NotFoundError: No camera device available
   - NotReadableError: Camera in use by another application

2. **WebRTC Connection Errors**
   - ICE connection failures
   - Offer/Answer exchange failures
   - Network connectivity issues

3. **QR Code/URL Errors**
   - Invalid QR code data
   - Malformed connection URLs
   - Missing or corrupted offer data

### Error Recovery Strategies
```typescript
interface ErrorHandler {
  handleCameraError: (error: MediaStreamError) => void;
  handleConnectionError: (error: RTCError) => void;
  handleSignalingError: (error: SignalingError) => void;
  retryConnection: () => Promise<void>;
}
```

## Testing Strategy

### Unit Tests
- QR code generation and validation
- WebRTC offer/answer creation
- Camera permission handling
- URL parameter parsing
- Connection state management

### Integration Tests
- End-to-end WebRTC connection establishment
- Camera stream capture and transmission
- QR code scanning simulation
- Connection recovery scenarios
- Cross-browser compatibility

### Manual Testing Scenarios
1. **Happy Path**: Desktop generates QR → Phone scans → Connection established → Video streams
2. **Fallback URL**: QR scan fails → Manual URL entry → Connection established
3. **Permission Denied**: Camera access denied → Error handling → Retry flow
4. **Network Issues**: Connection drops → Reconnection attempts → Status updates
5. **Multiple Devices**: Multiple phones attempt connection → Proper handling

### Performance Considerations
- Video quality adaptation based on network conditions
- Efficient QR code rendering
- Memory management for video streams
- Battery optimization on mobile devices

## Security Considerations

### Data Privacy
- No video data stored on servers
- Direct peer-to-peer connection
- Temporary connection URLs with expiration
- Local-only signaling data

### Network Security
- HTTPS required for camera access
- Secure WebRTC protocols (DTLS/SRTP)
- Input validation for URL parameters
- Rate limiting for connection attempts

## Browser Compatibility

### Required APIs
- WebRTC (RTCPeerConnection)
- getUserMedia (Camera access)
- Canvas API (QR code generation)
- URL API (Parameter handling)

### Supported Browsers
- Chrome 60+ (Desktop/Mobile)
- Firefox 55+ (Desktop/Mobile)
- Safari 11+ (Desktop/Mobile)
- Edge 79+ (Desktop/Mobile)

## Implementation Notes

### QR Code Library
Use `qrcode` npm package for generation:
```typescript
import QRCode from 'qrcode';
```

### WebRTC Utilities
Custom hooks for WebRTC management:
- `useWebRTCHost` - Desktop host functionality
- `useWebRTCClient` - Phone client functionality
- `useCameraStream` - Camera access and management

### Routing Structure
- `/` - Landing page with device selection
- `/desktop` - Desktop host interface
- `/phone` - Phone client interface
- `/phone?offer=<encoded_offer>` - Direct connection URL