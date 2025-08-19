// Utility/helper functions for DesktopHost

export function generateShortId(length = 8) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let result = '';
  for (let i = 0; i < length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

export function getStatusColor(status: string) {
  switch (status) {
    case 'waiting': return 'text-yellow-600';
    case 'connecting': return 'text-blue-600';
    case 'connected': return 'text-green-600';
    case 'disconnected': return 'text-red-600';
    case 'error': return 'text-red-600';
    default: return 'text-gray-600';
  }
}

export function getStatusText(status: string) {
  switch (status) {
    case 'waiting': return 'Waiting for phone connection...';
    case 'connecting': return 'Connecting to phone...';
    case 'connected': return 'Connected! Receiving video stream';
    case 'disconnected': return 'Connection lost';
    case 'error': return 'Connection error occurred';
    default: return 'Unknown status';
  }
}

export function drawDetections(ctx: CanvasRenderingContext2D, detections: any[], canvasWidth: number, canvasHeight: number) {
  detections.forEach((detection, index) => {
    const x = detection.xmin * canvasWidth;
    const y = detection.ymin * canvasHeight;
    const width = (detection.xmax - detection.xmin) * canvasWidth;
    const height = (detection.ymax - detection.ymin) * canvasHeight;
    
    ctx.strokeStyle = '#00ff00';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, width, height);
    ctx.fillStyle = 'rgba(0, 255, 0, 0.8)';
    const labelText = `${detection.label} ${Math.round(detection.score * 100)}%`;
    ctx.font = '14px Arial';
    const textMetrics = ctx.measureText(labelText);
    const labelHeight = 20;
    ctx.fillRect(x, y - labelHeight, textMetrics.width + 10, labelHeight);
    ctx.fillStyle = '#000000';
    ctx.fillText(labelText, x + 5, y - 5);
  });
}
