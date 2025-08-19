# Implementation Plan

- [x] 1. Install QR code dependency





  - Add qrcode package for generating QR codes
  - _Requirements: 1.1_

- [x] 2. Create desktop host page





  - Build desktop route that creates WebRTC offer
  - Generate QR code with connection URL containing the offer
  - Display QR code and fallback URL
  - Show video element for incoming stream
  - _Requirements: 1.1, 1.2, 4.1, 5.1_

- [x] 3. Create phone client page





  - Build phone route that reads offer from URL parameters
  - Request camera access and get video stream
  - Create WebRTC answer and establish connection
  - Send camera stream to desktop
  - _Requirements: 2.1, 2.3, 3.1, 3.2, 3.3_

- [ ] 4. Implement WebRTC connection logic





  - Add basic WebRTC peer connection setup with STUN servers
  - Handle offer/answer exchange between desktop and phone
  - Stream video from phone camera to desktop display
  - _Requirements: 2.3, 3.3, 4.1, 5.2_
