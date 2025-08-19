import React, { useState, useEffect } from 'react'
import {
  detectionModeManager,
  testServerMode,
  autoSelectDetectionMode,
  type DetectionModeConfig,
} from '../utils/detectionModeManager'
import type { DetectionMode } from '../utils/objectDetection'
interface DetectionModeSelectorProps {
  onModeChange?: (mode: DetectionMode) => void
  defaultMode?: DetectionMode
  autoDetect?: boolean
}

export const DetectionModeSelector: React.FC<DetectionModeSelectorProps> = ({
  onModeChange,
  defaultMode = 'wasm',
  autoDetect = true,
}) => {
  const [currentMode, setCurrentMode] = useState<DetectionMode>(defaultMode)
  const [isInitializing, setIsInitializing] = useState(false)
  const [serverAvailable, setServerAvailable] = useState<boolean | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    initializeDetection()
  }, [])

  const initializeDetection = async () => {
    setIsInitializing(true)
    setError(null)

    try {
      // Test server availability
      const serverOk = await testServerMode()
      setServerAvailable(serverOk)

      // Auto-select mode if enabled
      let selectedMode = defaultMode
      if (autoDetect) {
        selectedMode = await autoSelectDetectionMode(true)
      }

      // Initialize detection service
      const config: DetectionModeConfig = {
        mode: selectedMode,
        autoFallback: true,
        serverConfig: {
          serverUrl: 'http://localhost:8081',
          websocketUrl: 'ws://localhost:8081/ws',
          webrtcUrl: 'http://localhost:8081/offer',
        },
      }

      await detectionModeManager.initialize(config)
      setCurrentMode(selectedMode)
      onModeChange?.(selectedMode)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to initialize detection',
      )
      console.error('Detection initialization failed:', err)
    } finally {
      setIsInitializing(false)
    }
  }

  const handleModeSwitch = async (newMode: DetectionMode) => {
    if (newMode === currentMode || isInitializing) return

    setIsInitializing(true)
    setError(null)

    try {
      await detectionModeManager.switchMode(newMode, {
        serverUrl: 'http://localhost:8081',
        websocketUrl: 'ws://localhost:8081/ws',
        webrtcUrl: 'http://localhost:8081/offer',
      })

      setCurrentMode(newMode)
      onModeChange?.(newMode)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to switch mode')
      console.error('Mode switch failed:', err)
    } finally {
      setIsInitializing(false)
    }
  }

  const refreshServerStatus = async () => {
    const serverOk = await testServerMode()
    setServerAvailable(serverOk)
  }

  return (
    <div className="bg-gray-800 rounded-lg p-4 mb-4">
      <h3 className="text-lg font-semibold text-white mb-3">Detection Mode</h3>

      {/* Mode Selection */}
      <div className="flex gap-2 mb-3">
        <button
          onClick={() => handleModeSwitch('wasm')}
          disabled={isInitializing}
          className={`px-4 py-2 rounded-lg font-medium transition-colors ${
            currentMode === 'wasm'
              ? 'bg-blue-600 text-white'
              : 'bg-gray-600 text-gray-300 hover:bg-gray-500'
          } ${isInitializing ? 'opacity-50 cursor-not-allowed' : ''}`}
        >
          WASM Mode
        </button>

        <button
          onClick={() => handleModeSwitch('server')}
          disabled={isInitializing || !serverAvailable}
          className={`px-4 py-2 rounded-lg font-medium transition-colors ${
            currentMode === 'server'
              ? 'bg-green-600 text-white'
              : serverAvailable
                ? 'bg-gray-600 text-gray-300 hover:bg-gray-500'
                : 'bg-gray-700 text-gray-500 cursor-not-allowed'
          } ${isInitializing ? 'opacity-50 cursor-not-allowed' : ''}`}
        >
          Server Mode
          {!serverAvailable && (
            <span className="ml-1 text-xs">(Unavailable)</span>
          )}
        </button>
      </div>

      {/* Status Information */}
      <div className="space-y-2 text-sm">
        <div className="flex items-center justify-between">
          <span className="text-gray-400">Current Mode:</span>
          <span
            className={`font-medium ${
              currentMode === 'server' ? 'text-green-400' : 'text-blue-400'
            }`}
          >
            {currentMode.toUpperCase()}
          </span>
        </div>

        <div className="flex items-center justify-between">
          <span className="text-gray-400">Server Status:</span>
          <div className="flex items-center gap-2">
            <span
              className={`font-medium ${
                serverAvailable === null
                  ? 'text-gray-400'
                  : serverAvailable
                    ? 'text-green-400'
                    : 'text-red-400'
              }`}
            >
              {serverAvailable === null
                ? 'Checking...'
                : serverAvailable
                  ? 'Available'
                  : 'Unavailable'}
            </span>
            <button
              onClick={refreshServerStatus}
              className="text-xs text-blue-400 hover:text-blue-300"
            >
              Refresh
            </button>
          </div>
        </div>

        {isInitializing && (
          <div className="text-yellow-400 text-xs">
            Initializing detection service...
          </div>
        )}

        {error && (
          <div className="text-red-400 text-xs bg-red-900/20 p-2 rounded">
            {error}
          </div>
        )}
      </div>

      {/* Mode Descriptions */}
      <div className="mt-3 pt-3 border-t border-gray-700">
        <div className="text-xs text-gray-400 space-y-1">
          <div>
            <strong>WASM Mode:</strong> Runs inference in browser using
            WebAssembly
          </div>
          <div>
            <strong>Server Mode:</strong> Offloads inference to dedicated server
            for better performance
          </div>
        </div>
      </div>
    </div>
  )
}

export default DetectionModeSelector
