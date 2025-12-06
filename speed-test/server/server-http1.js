import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = 3001;
const TILES_DIR = path.join(__dirname, 'tiles');
const ARTIFICIAL_DELAY = 50; // ms delay to simulate network latency

const server = http.createServer((req, res) => {
    // CORS headers
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET');
    
    const url = new URL(req.url, `http://localhost:${PORT}`);
    
    if (url.pathname === '/manifest.json') {
        const manifest = fs.readFileSync(path.join(TILES_DIR, 'manifest.json'));
        res.setHeader('Content-Type', 'application/json');
        res.end(manifest);
        return;
    }

    if (url.pathname.startsWith('/tile/')) {
        const filename = url.pathname.replace('/tile/', '');
        const filepath = path.join(TILES_DIR, filename);
        
        if (fs.existsSync(filepath)) {
            // Add artificial delay to make differences visible
            setTimeout(() => {
                const tile = fs.readFileSync(filepath);
                res.setHeader('Content-Type', 'image/jpeg');
                res.setHeader('X-Protocol', 'HTTP/1.1');
                res.setHeader('X-Tile', filename);
                res.end(tile);
            }, ARTIFICIAL_DELAY);
            return;
        }
    }

    res.statusCode = 404;
    res.end('Not Found');
});

server.listen(PORT, () => {
    console.log(`HTTP/1.1 server running on http://localhost:${PORT}`);
});