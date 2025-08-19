import React from 'react';

interface PerformanceMetricsProps {
  currentMetrics: any;
  detailedMetrics: any;
  isBenchmarking: boolean;
  startBenchmark: () => void;
  exportMetricsCSV: () => void;
  resetMetrics: () => void;
}


const PerformanceMetrics: React.FC<PerformanceMetricsProps> = ({
  currentMetrics,
  detailedMetrics,
  isBenchmarking,
  startBenchmark,
  exportMetricsCSV,
  resetMetrics,
}) => (
  <div className="bg-white rounded-lg shadow-md p-6 mb-8">
    <div className="flex justify-between items-center mb-4">
      <h2 className="text-xl font-semibold">Performance Metrics</h2>
      <div className="flex gap-2">
        <button
          onClick={startBenchmark}
          disabled={isBenchmarking}
          className={`px-3 py-1 text-sm rounded ${
            isBenchmarking
              ? 'bg-yellow-500 text-white cursor-not-allowed'
              : 'bg-blue-500 text-white hover:bg-blue-600'
          }`}
        >
          {isBenchmarking ? 'Running 30s Benchmark...' : 'Start 30s Benchmark'}
        </button>
        <button
          onClick={exportMetricsCSV}
          disabled={!detailedMetrics}
          className="px-3 py-1 bg-green-500 text-white text-sm rounded hover:bg-green-600 disabled:bg-gray-300"
        >
          Export CSV
        </button>
        <button
          onClick={resetMetrics}
          className="px-3 py-1 bg-gray-500 text-white text-sm rounded hover:bg-gray-600"
        >
          Reset
        </button>
      </div>
    </div>

    {/* Main Metrics Grid */}
    <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-6">
      <div className="text-center">
        <p className="text-2xl font-bold text-blue-600">
          {currentMetrics.processedFps?.toFixed(1) ?? '--'}
        </p>
        <p className="text-sm text-gray-600">Processed FPS</p>
      </div>
      <div className="text-center">
        <p className="text-2xl font-bold text-green-600">
          {currentMetrics.e2eLatency?.toFixed(0) ?? '--'}ms
        </p>
        <p className="text-sm text-gray-600">E2E Latency</p>
      </div>
      <div className="text-center">
        <p className="text-2xl font-bold text-yellow-600">
          {currentMetrics.serverLatency?.toFixed(0) ?? '--'}ms
        </p>
        <p className="text-sm text-gray-600">Inference</p>
      </div>
      <div className="text-center">
        <p className="text-2xl font-bold text-purple-600">
          {currentMetrics.networkLatency?.toFixed(0) ?? '--'}ms
        </p>
        <p className="text-sm text-gray-600">Network</p>
      </div>
      <div className="text-center">
        <p className="text-2xl font-bold text-red-600">
          {currentMetrics.detectionRate !== undefined ? (currentMetrics.detectionRate * 100).toFixed(1) : '--'}%
        </p>
        <p className="text-sm text-gray-600">Detection Rate</p>
      </div>
    </div>

    {/* Detailed Metrics */}
    {detailedMetrics && (
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
        <div className="bg-gray-50 p-3 rounded">
          <h4 className="font-semibold text-sm mb-2">Latency Distribution</h4>
          <div className="text-xs space-y-1">
            <div className="flex justify-between">
              <span>P50 (Median):</span>
              <span>{detailedMetrics.p50.e2e.toFixed(0)}ms</span>
            </div>
            <div className="flex justify-between">
              <span>P95:</span>
              <span>{detailedMetrics.p95.e2e.toFixed(0)}ms</span>
            </div>
            <div className="flex justify-between">
              <span>P99:</span>
              <span>{detailedMetrics.p99.e2e.toFixed(0)}ms</span>
            </div>
            <div className="flex justify-between">
              <span>Jitter:</span>
              <span>{currentMetrics.jitter?.toFixed(1) ?? '--'}ms</span>
            </div>
          </div>
        </div>
        <div className="bg-gray-50 p-3 rounded">
          <h4 className="font-semibold text-sm mb-2">FPS Statistics</h4>
          <div className="text-xs space-y-1">
            <div className="flex justify-between">
              <span>Current:</span>
              <span>{detailedMetrics.fps.current.toFixed(1)}</span>
            </div>
            <div className="flex justify-between">
              <span>Average:</span>
              <span>{detailedMetrics.fps.avg.toFixed(1)}</span>
            </div>
            <div className="flex justify-between">
              <span>Min:</span>
              <span>{detailedMetrics.fps.min.toFixed(1)}</span>
            </div>
            <div className="flex justify-between">
              <span>Max:</span>
              <span>{detailedMetrics.fps.max.toFixed(1)}</span>
            </div>
          </div>
        </div>
        <div className="bg-gray-50 p-3 rounded">
          <h4 className="font-semibold text-sm mb-2">Frame Statistics</h4>
          <div className="text-xs space-y-1">
            <div className="flex justify-between">
              <span>Total Frames:</span>
              <span>{detailedMetrics.frames.total}</span>
            </div>
            <div className="flex justify-between">
              <span>With Detections:</span>
              <span>{detailedMetrics.frames.withDetections}</span>
            </div>
            <div className="flex justify-between">
              <span>Uptime:</span>
              <span>{detailedMetrics.uptime.toFixed(1)}s</span>
            </div>
            <div className="flex justify-between">
              <span>Bandwidth:</span>
              <span>{currentMetrics.bandwidth !== undefined ? (currentMetrics.bandwidth / 1024 / 1024).toFixed(1) : '--'} MB/s</span>
            </div>
          </div>
        </div>
      </div>
    )}

    <div className="text-xs text-gray-500">
      <p>• E2E: Frame capture → overlay display • Inference: Object detection processing time</p>
      <p>• Network: Capture → processing start • Detection Rate: Frames with objects detected</p>
    </div>
  </div>
);

export default PerformanceMetrics;
