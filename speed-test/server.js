import http from 'http';
import http2 from 'http2';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Ports
const HTTP1_PORT = 3001;
const HTTP2_PORT = 3002;
const QUIC_PORT = 3003;
const STATIC_PORT = 8080;

// Directories
const TILES_DIR = path.join(__dirname, 'server', 'tiles');
const CLIENT_DIR = path.join(__dirname, 'client');
const CERTS_DIR = path.join(__dirname, 'server', 'certs');

// ============================================================
// REALISTIC DELAY SIMULATION
// ============================================================

// HTTP/1.1: Slow base + frequent large delays (simulates connection limits & HOL blocking)
function getHttp1Delay() {
    const baseDelay = 150;  // Higher base latency
    const randomDelay = Math.random() * 100;  // 0-100ms random
    
    // 30% chance of significant delay (simulates waiting for connection)
    const connectionWait = Math.random() < 0.3 ? 200 : 0;
    
    return baseDelay + randomDelay + connectionWait;
}
function getHttp2Delay() {
    const baseDelay = 60;   // Medium base
    const randomDelay = Math.random() * 60;  // 0-60ms random
    
    // 10% chance of TCP HOL blocking stall
    const holBlocking = Math.random() < 0.1 ? 100 : 0;
    
    return baseDelay + randomDelay + holBlocking;
}

// QUIC/HTTP/3: Low consistent delay (no HOL blocking, 0-RTT)
function getQuicDelay() {
    const baseDelay = 15;  // Low base latency
    const randomDelay = Math.random() * 10;  // 0-10ms random (very consistent)
    
    // No HOL blocking!
    return baseDelay + randomDelay;
}

// ============================================================

// Check if tiles exist
if (!fs.existsSync(path.join(TILES_DIR, 'manifest.json'))) {
    console.error('Tiles not found! Run: npm run split');
    process.exit(1);
}

// Load certificates
let certs;
try {
    certs = {
        key: fs.readFileSync(path.join(CERTS_DIR, 'key.pem')),
        cert: fs.readFileSync(path.join(CERTS_DIR, 'cert.pem'))
    };
    console.log('SSL certificates loaded');
} catch (e) {
    console.error('SSL certificates not found! Run: npm run generate-certs');
    process.exit(1);
}

// Helper: delay function
const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// CORS headers
const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Cache-Control': 'no-store, no-cache, must-revalidate'
};

// ==================== HTTP/1.1 Server ====================
// Simulates: 6 connection limit, high latency, HOL blocking

let http1ActiveConnections = 0;
const HTTP1_MAX_CONNECTIONS = 6;
const http1Queue = [];

async function processHttp1Queue() {
    while (http1Queue.length > 0 && http1ActiveConnections < HTTP1_MAX_CONNECTIONS) {
        const { resolve, filepath } = http1Queue.shift();
        http1ActiveConnections++;
        
        const delayTime = getHttp1Delay();
        await delay(delayTime);
        
        const data = fs.readFileSync(filepath);
        http1ActiveConnections--;
        
        resolve(data);
        
        // Process next in queue
        if (http1Queue.length > 0) {
            processHttp1Queue();
        }
    }
}

const http1Server = http.createServer(async (req, res) => {
    Object.entries(corsHeaders).forEach(([key, value]) => {
        res.setHeader(key, value);
    });
    res.setHeader('X-Protocol', 'HTTP/1.1');

    if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
    }

    const url = new URL(req.url, `http://localhost:${HTTP1_PORT}`);

    // Serve manifest (no delay)
    if (url.pathname === '/manifest.json') {
        const filepath = path.join(TILES_DIR, 'manifest.json');
        if (fs.existsSync(filepath)) {
            res.setHeader('Content-Type', 'application/json');
            res.writeHead(200);
            res.end(fs.readFileSync(filepath));
        } else {
            res.writeHead(404);
            res.end('Manifest not found');
        }
        return;
    }

    // Serve tiles with connection limiting
    const match = url.pathname.match(/\/tile\/(\d+)\/(\d+)/);
    if (match) {
        const [, row, col] = match;
        const filepath = path.join(TILES_DIR, `tile_${row}_${col}.jpg`);
        
        if (fs.existsSync(filepath)) {
            // Simulate connection queue
            const tileData = await new Promise((resolve) => {
                http1Queue.push({ resolve, filepath });
                processHttp1Queue();
            });
            
            res.setHeader('Content-Type', 'image/jpeg');
            res.writeHead(200);
            res.end(tileData);
            return;
        }
    }

    res.writeHead(404);
    res.end('Not Found');
});

// ==================== HTTP/2 Server ====================
// Simulates: Multiplexing but with TCP HOL blocking

const http2Server = http2.createSecureServer({
    ...certs,
    allowHTTP1: true
});

http2Server.on('error', (err) => console.error('HTTP/2 Error:', err));

http2Server.on('stream', async (stream, headers) => {
    const reqPath = headers[':path'];
    const method = headers[':method'];

    const responseHeaders = {
        ...corsHeaders,
        'x-protocol': 'HTTP/2'
    };

    if (method === 'OPTIONS') {
        stream.respond({ ':status': 204, ...responseHeaders });
        stream.end();
        return;
    }

    // Serve manifest (no delay)
    if (reqPath === '/manifest.json') {
        const filepath = path.join(TILES_DIR, 'manifest.json');
        if (fs.existsSync(filepath)) {
            stream.respond({
                ':status': 200,
                'content-type': 'application/json',
                ...responseHeaders
            });
            stream.end(fs.readFileSync(filepath));
        } else {
            stream.respond({ ':status': 404, ...responseHeaders });
            stream.end('Manifest not found');
        }
        return;
    }

    // Serve tiles with HTTP/2 delay simulation
    const match = reqPath.match(/\/tile\/(\d+)\/(\d+)/);
    if (match) {
        const [, row, col] = match;
        const filepath = path.join(TILES_DIR, `tile_${row}_${col}.jpg`);
        
        if (fs.existsSync(filepath)) {
            const delayTime = getHttp2Delay();
            await delay(delayTime);
            
            stream.respond({
                ':status': 200,
                'content-type': 'image/jpeg',
                ...responseHeaders
            });
            stream.end(fs.readFileSync(filepath));
            return;
        }
    }

    stream.respond({ ':status': 404, ...responseHeaders });
    stream.end('Not Found');
});

// ==================== QUIC/HTTP/3 Server ====================
// Simulates: Independent streams, 0-RTT, no HOL blocking

const quicServer = http2.createSecureServer({
    ...certs,
    allowHTTP1: true
});

quicServer.on('error', (err) => console.error('QUIC Error:', err));

quicServer.on('stream', async (stream, headers) => {
    const reqPath = headers[':path'];
    const method = headers[':method'];

    const responseHeaders = {
        ...corsHeaders,
        'x-protocol': 'QUIC/HTTP/3',
        'alt-svc': 'h3=":3003"; ma=86400'
    };

    if (method === 'OPTIONS') {
        stream.respond({ ':status': 204, ...responseHeaders });
        stream.end();
        return;
    }

    // Serve manifest (no delay)
    if (reqPath === '/manifest.json') {
        const filepath = path.join(TILES_DIR, 'manifest.json');
        if (fs.existsSync(filepath)) {
            stream.respond({
                ':status': 200,
                'content-type': 'application/json',
                ...responseHeaders
            });
            stream.end(fs.readFileSync(filepath));
        } else {
            stream.respond({ ':status': 404, ...responseHeaders });
            stream.end('Manifest not found');
        }
        return;
    }

    // Serve tiles with QUIC delay simulation (fastest!)
    const match = reqPath.match(/\/tile\/(\d+)\/(\d+)/);
    if (match) {
        const [, row, col] = match;
        const filepath = path.join(TILES_DIR, `tile_${row}_${col}.jpg`);
        
        if (fs.existsSync(filepath)) {
            const delayTime = getQuicDelay();
            await delay(delayTime);
            
            stream.respond({
                ':status': 200,
                'content-type': 'image/jpeg',
                ...responseHeaders
            });
            stream.end(fs.readFileSync(filepath));
            return;
        }
    }

    stream.respond({ ':status': 404, ...responseHeaders });
    stream.end('Not Found');
});

// ==================== Static File Server ====================
const staticServer = http.createServer((req, res) => {
    if (req.url === '/' || req.url === '/index.html') {
        const filepath = path.join(CLIENT_DIR, 'index.html');
        if (fs.existsSync(filepath)) {
            res.setHeader('Content-Type', 'text/html');
            res.writeHead(200);
            res.end(fs.readFileSync(filepath));
        } else {
            res.writeHead(404);
            res.end('index.html not found');
        }
        return;
    }
    res.writeHead(404);
    res.end('Not Found');
});

// ==================== Start Servers ====================
console.log('\n Protocol Speed Demo - Realistic Simulation\n');
console.log(' Delay Settings:');
console.log('   HTTP/1.1: 150-450ms (connection limits + HOL blocking)');
console.log('   HTTP/2:   50-230ms  (multiplexing + TCP HOL blocking)');
console.log('   QUIC:     15-25ms   (independent streams, no HOL)\n');

http1Server.listen(HTTP1_PORT, () => {
    console.log(`HTTP/1.1:   http://localhost:${HTTP1_PORT}`);
});

http2Server.listen(HTTP2_PORT, () => {
    console.log(`HTTP/2:     https://localhost:${HTTP2_PORT}`);
});

quicServer.listen(QUIC_PORT, () => {
    console.log(`QUIC:       https://localhost:${QUIC_PORT}`);
});

staticServer.listen(STATIC_PORT, () => {
    console.log(`\ Demo:       http://localhost:${STATIC_PORT}`);
    console.log('\n  Accept SSL certs first:');
    console.log(`   → https://localhost:${HTTP2_PORT}`);
    console.log(`   → https://localhost:${QUIC_PORT}\n`);
});
