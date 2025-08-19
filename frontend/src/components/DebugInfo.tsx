import React from 'react';

interface DebugInfoProps {
  remoteStream: MediaStream;
}

const DebugInfo: React.FC<DebugInfoProps> = ({ remoteStream }) => (
  <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4 mb-6">
    <h3 className="text-lg font-semibold mb-2">Debug Info</h3>
    <div className="text-sm space-y-1">
      <p><strong>Stream Active:</strong> {remoteStream.active ? 'Yes' : 'No'}</p>
      <p><strong>Video Tracks:</strong> {remoteStream.getVideoTracks().length}</p>
      <p><strong>Audio Tracks:</strong> {remoteStream.getAudioTracks().length}</p>
      {remoteStream.getVideoTracks().map((track, i) => (
        <div key={i}>
          <p><strong>Video Track {i}:</strong> {track.label}</p>
          <p><strong>Enabled:</strong> {track.enabled ? 'Yes' : 'No'}</p>
          <p><strong>Muted:</strong> {track.muted ? 'Yes' : 'No'}</p>
          <p><strong>Ready State:</strong> {track.readyState}</p>
        </div>
      ))}
    </div>
  </div>
);

export default DebugInfo;
