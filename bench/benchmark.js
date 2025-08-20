const puppeteer = require('puppeteer');
const fs = require('fs');

async function runBenchmark(duration, mode, outputFile) {
    console.log(`Starting ${duration}s benchmark in ${mode} mode...`);
    
    const browser = await puppeteer.launch({
        headless: false,
        args: [
            '--use-fake-ui-for-media-stream',
            '--use-fake-device-for-media-stream',
            '--allow-running-insecure-content',
            '--disable-web-security',
            '--disable-features=VizDisplayCompositor'
        ]
    });
    
    const page = await browser.newPage();
    
    // Enable camera permissions
    const context = browser.defaultBrowserContext();
    await context.overridePermissions('http://localhost:3000', ['camera']);
    
    await page.goto('http://localhost:3000/desktop');
    
    // Wait for page to load
    await page.waitForTimeout(3000);
    
    // Select detection mode if needed
    try {
        await page.evaluate((mode) => {
            const modeSelector = document.querySelector('select');
            if (modeSelector) {
                modeSelector.value = mode;
                modeSelector.dispatchEvent(new Event('change'));
            }
        }, mode);
        
        console.log(`Switched to ${mode} mode`);
        await page.waitForTimeout(2000);
    } catch (e) {
        console.log('Mode selector not found, using default');
    }
    
    // Start collecting metrics
    const metrics = [];
    let startTime = Date.now();
    
    const collectMetrics = async () => {
        try {
            const pageMetrics = await page.evaluate(() => {
                // Try to get metrics from the page
                const metricsElement = document.querySelector('[data-testid="performance-metrics"]');
                if (metricsElement) {
                    return JSON.parse(metricsElement.textContent);
                }
                
                // Fallback: look for performance data in window
                if (window.performanceTracker) {
                    return window.performanceTracker.getMetrics();
                }
                
                return null;
            });
            
            if (pageMetrics) {
                metrics.push({
                    timestamp: Date.now(),
                    ...pageMetrics
                });
            }
        } catch (e) {
            console.log('Could not collect metrics:', e.message);
        }
    };
    
    // Collect metrics every second
    const metricsInterval = setInterval(collectMetrics, 1000);
    
    console.log(`Collecting metrics for ${duration} seconds...`);
    
    // Wait for benchmark duration
    await page.waitForTimeout(duration * 1000);
    
    clearInterval(metricsInterval);
    
    // Final metrics collection
    await collectMetrics();
    
    await browser.close();
    
    // Process and save metrics
    const endTime = Date.now();
    const totalDuration = (endTime - startTime) / 1000;
    
    const summary = {
        benchmark: {
            mode: mode,
            duration: totalDuration,
            timestamp: new Date().toISOString(),
            samples: metrics.length
        },
        metrics: metrics,
        summary: calculateSummary(metrics)
    };
    
    fs.writeFileSync(outputFile, JSON.stringify(summary, null, 2));
    console.log(`Benchmark complete! Results saved to ${outputFile}`);
    
    return summary;
}

function calculateSummary(metrics) {
    if (metrics.length === 0) {
        return {
            error: "No metrics collected"
        };
    }
    
    const fps = metrics.map(m => m.processedFps || m.fps || 0).filter(f => f > 0);
    const latency = metrics.map(m => m.e2eLatency || m.latency || 0).filter(l => l > 0);
    const detectionRate = metrics.map(m => m.detectionRate || 0).filter(r => r >= 0);
    
    return {
        fps: {
            avg: fps.length > 0 ? fps.reduce((a, b) => a + b, 0) / fps.length : 0,
            min: fps.length > 0 ? Math.min(...fps) : 0,
            max: fps.length > 0 ? Math.max(...fps) : 0
        },
        latency: {
            avg: latency.length > 0 ? latency.reduce((a, b) => a + b, 0) / latency.length : 0,
            min: latency.length > 0 ? Math.min(...latency) : 0,
            max: latency.length > 0 ? Math.max(...latency) : 0
        },
        detectionRate: {
            avg: detectionRate.length > 0 ? detectionRate.reduce((a, b) => a + b, 0) / detectionRate.length : 0
        }
    };
}

// Get command line arguments
const args = process.argv.slice(2);
const duration = parseInt(args[0]) || 30;
const mode = args[1] || 'wasm';
const outputFile = args[2] || 'metrics.json';

// Run benchmark
runBenchmark(duration, mode, outputFile).catch(console.error);