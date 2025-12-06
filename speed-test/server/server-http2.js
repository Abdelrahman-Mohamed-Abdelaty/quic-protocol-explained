import http2 from 'http2';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = 3002;
const TILES_DIR = path.join(__dirname, 'tiles');
const ARTIFICIAL_DELAY = 50;

const server = http2.createSecureServer({
    key: fs.readFileSync(path.join(__dirname, 'certs', 'key.pem')),
    cert: fs.readFileSync(path.join(__dirname, 'certs', 'cert.pem')),
    allowHTTP1: true
});

server.on('stream', (stream, headers) => {
    const reqPath = headers[':path'];
    
    // CORS
    stream.respond({
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET'
    });

    if (reqPath === '/manifest.json') {
        const manifest = fs.readFileSync(path.join(TILES_DIR, 'manifest.json'));
        stream.respond({
            'content-type': 'application/json',
            ':status': 200
        });
        stream.end(manifest);
        return;
    }

    if (reqPath.startsWith('/tile/')) {
        const filename = reqPath.replace('/tile/', '');
        const filepath = path.join(TILES_DIR, filename);
        
        if (fs.existsSync(filepath)) {
            setTimeout(() => {
                const tile = fs.readFileSync(filepath);
                stream.respond({
                    'content-type': 'image/jpeg',
                    'x-protocol': 'HTTP/2',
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
    console.log(`HTTP/2 server running on https://localhost:${PORT}`);
});