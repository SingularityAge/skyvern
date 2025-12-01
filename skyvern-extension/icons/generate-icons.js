/**
 * Generate Skyvern extension icons
 * Run: node generate-icons.js
 * Requires: npm install canvas
 */

const { createCanvas } = require('canvas');
const fs = require('fs');
const path = require('path');

function drawIcon(canvas, size) {
  const ctx = canvas.getContext('2d');
  const scale = size / 128;

  // Background with rounded corners (approximated as circle for small sizes)
  ctx.fillStyle = '#1a1a2e';
  if (size <= 32) {
    ctx.fillRect(0, 0, size, size);
  } else {
    const radius = size * 0.15;
    ctx.beginPath();
    ctx.moveTo(radius, 0);
    ctx.lineTo(size - radius, 0);
    ctx.quadraticCurveTo(size, 0, size, radius);
    ctx.lineTo(size, size - radius);
    ctx.quadraticCurveTo(size, size, size - radius, size);
    ctx.lineTo(radius, size);
    ctx.quadraticCurveTo(0, size, 0, size - radius);
    ctx.lineTo(0, radius);
    ctx.quadraticCurveTo(0, 0, radius, 0);
    ctx.closePath();
    ctx.fill();
  }

  // Draw layered diamond/skyvern logo
  ctx.save();
  ctx.translate(size / 2, size / 2);

  ctx.strokeStyle = '#D97706';
  ctx.lineWidth = Math.max(1, 2 * scale);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const layerOffset = 8 * scale;
  const halfWidth = 28 * scale;
  const halfHeight = 20 * scale;

  // Layer 3 (bottom)
  ctx.beginPath();
  ctx.moveTo(-halfWidth, layerOffset);
  ctx.lineTo(0, halfHeight + layerOffset);
  ctx.lineTo(halfWidth, layerOffset);
  ctx.stroke();

  // Layer 2 (middle)
  ctx.beginPath();
  ctx.moveTo(-halfWidth, 0);
  ctx.lineTo(0, halfHeight);
  ctx.lineTo(halfWidth, 0);
  ctx.stroke();

  // Layer 1 (top) - filled
  ctx.fillStyle = '#D97706';
  ctx.beginPath();
  ctx.moveTo(0, -halfHeight - layerOffset);
  ctx.lineTo(-halfWidth, -layerOffset);
  ctx.lineTo(0, halfHeight - layerOffset);
  ctx.lineTo(halfWidth, -layerOffset);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

const sizes = [16, 32, 48, 128];

sizes.forEach(size => {
  const canvas = createCanvas(size, size);
  drawIcon(canvas, size);
  
  const buffer = canvas.toBuffer('image/png');
  const filename = path.join(__dirname, `icon${size}.png`);
  fs.writeFileSync(filename, buffer);
  console.log(`Generated: ${filename}`);
});

console.log('All icons generated!');
