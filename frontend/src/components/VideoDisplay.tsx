import React from 'react';

interface VideoDisplayProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  remoteStream: MediaStream | null;
  modelState: any;
  currentMetrics: any;
  onManualPlay: () => void;
  onReload: () => void;
}

const VideoDisplay: React.FC<VideoDisplayProps> = ({ videoRef, canvasRef, remoteStream, onManualPlay, onReload }) => (
  <div className="relative bg-black rounded-lg overflow-hidden" style={{ aspectRatio: '16/9' }}>
    {remoteStream ? (
      <>
        <video ref={videoRef} autoPlay playsInline muted={false} className="w-full h-full object-cover" />
        <canvas ref={canvasRef} className="absolute top-0 left-0 w-full h-full object-cover" />
        <div className="absolute top-2 right-2 space-x-2">
          <button onClick={onManualPlay} className="px-2 py-1 bg-blue-500 text-white text-xs rounded">Play</button>
          <button onClick={onReload} className="px-2 py-1 bg-green-500 text-white text-xs rounded">Reload</button>
        </div>
      </>
    ) : (
      <div className="absolute inset-0 flex items-center justify-center text-white">
        <div className="text-center">
          <div className="text-6xl mb-4">📱</div>
          <p className="text-lg">Waiting for phone camera stream...</p>
          <p className="text-sm text-gray-300 mt-2">Connect your phone using the QR code above</p>
        </div>
      </div>
    )}
  </div>
);

export default VideoDisplay;
