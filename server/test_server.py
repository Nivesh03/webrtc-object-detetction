#!/usr/bin/env python3
"""
Test script for the object detection server
"""

import asyncio
import json
import aiohttp
import websockets

async def test_health_endpoint():
    """Test the health endpoint"""
    print("Testing health endpoint...")
    
    try:
        async with aiohttp.ClientSession() as session:
            async with session.get('http://localhost:8080/health') as response:
                if response.status == 200:
                    data = await response.json()
                    print(f"✓ Health check passed: {data}")
                    return True
                else:
                    print(f"✗ Health check failed: {response.status}")
                    return False
    except Exception as e:
        print(f"✗ Health check error: {e}")
        return False

async def test_websocket_connection():
    """Test WebSocket connection"""
    print("Testing WebSocket connection...")
    
    try:
        async with websockets.connect('ws://localhost:8080/ws') as websocket:
            print("✓ WebSocket connected")
            
            # Send a test message
            test_message = {"type": "test", "message": "hello"}
            await websocket.send(json.dumps(test_message))
            print("✓ Test message sent")
            
            # Wait a bit for any response
            try:
                response = await asyncio.wait_for(websocket.recv(), timeout=2.0)
                print(f"✓ Received response: {response}")
            except asyncio.TimeoutError:
                print("✓ No response (expected for test message)")
            
            return True
            
    except Exception as e:
        print(f"✗ WebSocket test error: {e}")
        return False

async def test_webrtc_offer():
    """Test WebRTC offer endpoint"""
    print("Testing WebRTC offer endpoint...")
    
    # Mock SDP offer
    mock_offer = {
        "type": "offer",
        "sdp": "v=0\r\no=- 123456789 123456789 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\n"
    }
    
    try:
        async with aiohttp.ClientSession() as session:
            async with session.post(
                'http://localhost:8080/offer',
                json=mock_offer,
                headers={'Content-Type': 'application/json'}
            ) as response:
                if response.status == 200:
                    data = await response.json()
                    print(f"✓ WebRTC offer test passed")
                    print(f"  Answer type: {data.get('type')}")
                    return True
                else:
                    print(f"✗ WebRTC offer test failed: {response.status}")
                    text = await response.text()
                    print(f"  Response: {text}")
                    return False
    except Exception as e:
        print(f"✗ WebRTC offer test error: {e}")
        return False

async def main():
    """Run all tests"""
    print("Object Detection Server Test Suite")
    print("=" * 40)
    
    tests = [
        ("Health Endpoint", test_health_endpoint),
        ("WebSocket Connection", test_websocket_connection),
        ("WebRTC Offer", test_webrtc_offer),
    ]
    
    results = []
    
    for test_name, test_func in tests:
        print(f"\n{test_name}:")
        try:
            result = await test_func()
            results.append((test_name, result))
        except Exception as e:
            print(f"✗ Test failed with exception: {e}")
            results.append((test_name, False))
    
    print("\n" + "=" * 40)
    print("Test Results:")
    
    passed = 0
    for test_name, result in results:
        status = "PASS" if result else "FAIL"
        print(f"  {test_name}: {status}")
        if result:
            passed += 1
    
    print(f"\nPassed: {passed}/{len(results)}")
    
    if passed == len(results):
        print("✓ All tests passed!")
        return 0
    else:
        print("✗ Some tests failed")
        return 1

if __name__ == "__main__":
    exit_code = asyncio.run(main())