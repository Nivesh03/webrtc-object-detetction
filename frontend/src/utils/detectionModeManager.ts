/**
 * Detection Mode Manager
 * Utility to manage switching between WASM and Server detection modes
 */

import { 
  objectDetectionService, 
  createDetectionService, 
  type DetectionMode, 
  type ServerDetectionConfig 
} from './objectDetection'

export interface DetectionModeConfig {
  mode: DetectionMode
  serverConfig?: Partial<ServerDetectionConfig>
  autoFallback?: boolean // Fallback to WASM if server fails
}

export class DetectionModeManager {
  private currentMode: DetectionMode = 'wasm'
  private currentService = objectDetectionService
  private config: DetectionModeConfig = { mode: 'wasm' }

  async initialize(config: DetectionModeConfig): Promise<void> {
    this.config = config
    
    try {
      if (config.mode === 'server') {
        console.log('Initializing server mode detection...')
        this.currentService = await createDetectionService('server', config.serverConfig)
        this.currentMode = 'server'
        console.log('✓ Server mode initialized')
      } else {
        console.log('Initializing WASM mode detection...')
        await this.currentService.initialize('wasm')
        this.currentMode = 'wasm'
        console.log('✓ WASM mode initialized')
      }
    } catch (error) {
      console.error(`Failed to initialize ${config.mode} mode:`, error)
      
      if (config.autoFallback && config.mode === 'server') {
        console.log('Falling back to WASM mode...')
        try {
          await this.currentService.initialize('wasm')
          this.currentMode = 'wasm'
          console.log('✓ Fallback to WASM mode successful')
        } catch (fallbackError) {
          console.error('Fallback to WASM mode also failed:', fallbackError)
          throw fallbackError
        }
      } else {
        throw error
      }
    }
  }

  async switchMode(newMode: DetectionMode, serverConfig?: Partial<ServerDetectionConfig>): Promise<void> {
    if (newMode === this.currentMode) {
      console.log(`Already in ${newMode} mode`)
      return
    }

    console.log(`Switching from ${this.currentMode} to ${newMode} mode...`)
    
    // Dispose current service
    this.currentService.dispose()
    
    try {
      if (newMode === 'server') {
        this.currentService = await createDetectionService('server', serverConfig)
      } else {
        this.currentService = await createDetectionService('wasm')
      }
      
      this.currentMode = newMode
      console.log(`✓ Successfully switched to ${newMode} mode`)
    } catch (error) {
      console.error(`Failed to switch to ${newMode} mode:`, error)
      
      // Try to restore previous mode
      try {
        if (this.currentMode === 'server') {
          this.currentService = await createDetectionService('server', this.config.serverConfig)
        } else {
          this.currentService = await createDetectionService('wasm')
        }
        console.log(`✓ Restored ${this.currentMode} mode`)
      } catch (restoreError) {
        console.error('Failed to restore previous mode:', restoreError)
        throw restoreError
      }
      
      throw error
    }
  }

  getCurrentMode(): DetectionMode {
    return this.currentMode
  }

  getService() {
    return this.currentService
  }

  isReady(): boolean {
    return this.currentService.isReady()
  }

  async testServerConnection(serverConfig?: Partial<ServerDetectionConfig>): Promise<boolean> {
    const config = {
      serverUrl: 'http://localhost:8081',
      websocketUrl: 'ws://localhost:8081/ws',
      webrtcUrl: 'http://localhost:8081/offer',
      ...serverConfig
    }

    try {
      const response = await fetch(`${config.serverUrl}/health`)
      const health = await response.json()
      
      console.log('Server health check:', health)
      return health.status === 'healthy'
    } catch (error) {
      console.error('Server connection test failed:', error)
      return false
    }
  }

  dispose(): void {
    this.currentService.dispose()
  }
}

// Singleton instance
export const detectionModeManager = new DetectionModeManager()

// Utility functions
export async function initializeDetection(config: DetectionModeConfig) {
  return detectionModeManager.initialize(config)
}

export async function switchDetectionMode(mode: DetectionMode, serverConfig?: Partial<ServerDetectionConfig>) {
  return detectionModeManager.switchMode(mode, serverConfig)
}

export function getCurrentDetectionMode(): DetectionMode {
  return detectionModeManager.getCurrentMode()
}

export function getDetectionService() {
  return detectionModeManager.getService()
}

export async function testServerMode(serverConfig?: Partial<ServerDetectionConfig>): Promise<boolean> {
  return detectionModeManager.testServerConnection(serverConfig)
}

// Auto-detection utility
export async function autoSelectDetectionMode(preferServer: boolean = true): Promise<DetectionMode> {
  if (preferServer) {
    const serverAvailable = await testServerMode()
    if (serverAvailable) {
      console.log('Server detected, using server mode')
      return 'server'
    } else {
      console.log('Server not available, using WASM mode')
      return 'wasm'
    }
  } else {
    console.log('Using WASM mode by preference')
    return 'wasm'
  }
}