import sharp from 'sharp';
import fs from 'fs';
import path from 'path';

const GRID_SIZE = 8; // 8x8 = 64 tiles
const INPUT_IMAGE = './source.jpg';
const OUTPUT_DIR = './server/tiles';

async function splitImage() {
    // Check if source image exists
    if (!fs.existsSync(INPUT_IMAGE)) {
        console.error('❌ Source image not found!');
        console.error(`Please add an image named "source.jpg" in the project root.`);
        console.error('Recommended size: 800x800 pixels or larger.');
        process.exit(1);
    }

    // Create/clean output directory
    if (fs.existsSync(OUTPUT_DIR)) {
        fs.rmSync(OUTPUT_DIR, { recursive: true });
    }
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });

    console.log('🖼️  Splitting image into tiles...\n');

    const image = sharp(INPUT_IMAGE);
    const metadata = await image.metadata();

    const tileWidth = Math.floor(metadata.width / GRID_SIZE);
    const tileHeight = Math.floor(metadata.height / GRID_SIZE);

    console.log(`📐 Source image: ${metadata.width}x${metadata.height}`);
    console.log(`📊 Grid size: ${GRID_SIZE}x${GRID_SIZE} = ${GRID_SIZE * GRID_SIZE} tiles`);
    console.log(`📏 Tile size: ${tileWidth}x${tileHeight}\n`);

    // Create manifest
    const manifest = {
        gridSize: GRID_SIZE,
        tileWidth,
        tileHeight,
        totalWidth: tileWidth * GRID_SIZE,
        totalHeight: tileHeight * GRID_SIZE,
        totalTiles: GRID_SIZE * GRID_SIZE
    };

    // Split image into tiles
    let count = 0;
    for (let row = 0; row < GRID_SIZE; row++) {
        for (let col = 0; col < GRID_SIZE; col++) {
            const filename = `tile_${row}_${col}.jpg`;

            await sharp(INPUT_IMAGE)
                .extract({
                    left: col * tileWidth,
                    top: row * tileHeight,
                    width: tileWidth,
                    height: tileHeight
                })
                .jpeg({ quality: 85 })
                .toFile(path.join(OUTPUT_DIR, filename));

            count++;
            process.stdout.write(`\r✂️  Created ${count}/${GRID_SIZE * GRID_SIZE} tiles`);
        }
    }

    // Save manifest
    fs.writeFileSync(
        path.join(OUTPUT_DIR, 'manifest.json'),
        JSON.stringify(manifest, null, 2)
    );

    console.log('\n\n✅ Image splitting complete!');
    console.log(`📁 Tiles saved to: ${OUTPUT_DIR}`);
    console.log('\n🚀 Next steps:');
    console.log('   1. Generate SSL certs: npm run generate-certs');
    console.log('   2. Start servers: npm start');
    console.log('   3. Open in browser: http://localhost:8080\n');
}

splitImage().catch(err => {
    console.error('❌ Error splitting image:', err.message);
    process.exit(1);
});