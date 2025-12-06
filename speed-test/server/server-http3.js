// Note: HTTP/3 in Node.js requires experimental features
// For production, consider using Caddy, nginx with quic, or cloudflare
// This is a simplified simulation using WebTransport concepts

import http2 from 'http2';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = 3003;
const TILES_DIR = path.join(__dirname, 'tiles');
const ARTIFICIAL_DELAY = 30; // Lower delay to simulate QUIC's efficiency

// For true HTTP/3, you'd use a library like @fails-components/webtransport
// or run a separate server (Caddy, etc.)
// This simulates the behavior with HTTP/2

const server = http2.createSecureServer({
    key: fs.readFileSync(path.join(__dirname, 'certs', 'key.pem')),
    cert: fs.readFileSync(path.join(__dirname, 'certs', 'cert.pem')),
    allowHTTP1: true
});

server.on('stream', (stream, headers) => {
    const reqPath = headers[':path'];

    if (reqPath === '/manifest.json') {
        const manifest = fs.readFileSync(path.join(TILES_DIR, 'manifest.json'));
        stream.respond({
            'content-type': 'application/json',
            'access-control-allow-origin': '*',
            'x-protocol': 'HTTP/3-simulated',
            ':status': 200
        });
        stream.end(manifest);
        return;
    }

    if (reqPath.startsWith('/tile/')) {
        const filename = reqPath.replace('/tile/', '');
        const filepath = path.join(TILES_DIR, filename);
        
        if (fs.existsSync(filepath)) {
            // Simulate QUIC's reduced latency (no HOL blocking)
            setTimeout(() => {
                const tile = fs.readFileSync(filepath);
                stream.respond({
                    'content-type': 'image/jpeg',
                    'access-control-allow-origin': '*',
                    'x-protocol': 'HTTP/3-simulated',
                    'x-tile': filename,
                    ':status': 200
                });
                stream.end(tile);
            }, ARTIFICIAL_DELAY);
            return;
        }
    }

    stream.respond({ ':status': 404 });
    stream.end('Not Found');
});

server.listen(PORT, () => {
    console.log(`HTTP/3 (simulated) server running on https://localhost:${PORT}`);
});