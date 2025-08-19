import React from 'react';

interface QRConnectionInfoProps {
  qrCodeDataUrl: string;
  connectionUrl: string;
  copyUrlToClipboard: () => void;
}

const QRConnectionInfo: React.FC<QRConnectionInfoProps> = ({ qrCodeDataUrl, connectionUrl, copyUrlToClipboard }) => (
  <div className="bg-white rounded-lg shadow-md p-6 mb-8">
    <h2 className="text-xl font-semibold mb-4">Connect Your Phone</h2>
    <div className="grid md:grid-cols-2 gap-6">
      <div className="text-center">
        <h3 className="text-lg font-medium mb-4">Scan QR Code</h3>
        <img src={qrCodeDataUrl} alt="Connection QR Code" className="mx-auto border-2 border-gray-200 rounded-lg" />
        <p className="text-sm text-gray-600 mt-2">Scan this QR code with your phone's camera</p>
      </div>
      <div>
        <h3 className="text-lg font-medium mb-4">Or Enter URL Manually</h3>
        <div className="bg-gray-50 p-4 rounded-lg">
          <p className="text-sm text-gray-600 mb-2">Connection URL:</p>
          <div className="flex gap-2">
            <input type="text" value={connectionUrl} readOnly className="flex-1 p-2 border border-gray-300 rounded text-sm" />
            <button onClick={copyUrlToClipboard} className="px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600 text-sm">Copy</button>
          </div>
          <p className="text-xs text-gray-500 mt-2">Open this URL on your phone's browser</p>
        </div>
      </div>
    </div>
  </div>
);

export default QRConnectionInfo;
