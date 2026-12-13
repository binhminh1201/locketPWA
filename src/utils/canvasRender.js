export const FILTERS = [
  { id: 'none', label: 'Gốc', css: 'none' },
  { id: 'gold', label: 'Gold', css: 'contrast(1.08) saturate(1.22) sepia(0.18) brightness(1.04)' },
  { id: 'bw', label: 'Film B&W', css: 'grayscale(1) contrast(1.2) brightness(1.02)' },
  { id: 'vintage', label: 'Vintage', css: 'sepia(0.38) contrast(1.05) saturate(0.88)' },
  { id: 'cyber', label: 'Cyber', css: 'contrast(1.18) saturate(1.45) hue-rotate(-14deg)' },
  { id: 'soft', label: 'Soft', css: 'brightness(1.08) contrast(0.94) saturate(1.1)' },
];

export const CAPTION_STYLES = [
  { id: 'glass', label: 'Glass', bg: 'rgba(18, 18, 22, 0.72)', fg: '#FFFFFF', border: 'rgba(255,255,255,0.22)' },
  { id: 'gold', label: 'Gold', bg: 'linear-gradient(135deg, #FFE066, #FFB800)', fg: '#141108', border: '#FFE066' },
  { id: 'sunset', label: 'Sunset', bg: 'linear-gradient(135deg, #FF6B6B, #FFB800)', fg: '#FFFFFF', border: 'rgba(255,255,255,0.28)' },
  { id: 'neon', label: 'Neon', bg: 'linear-gradient(135deg, #7C3AED, #EC4899)', fg: '#FFFFFF', border: 'rgba(255,255,255,0.28)' },
  { id: 'polaroid', label: 'White', bg: 'rgba(255,255,255,0.94)', fg: '#111111', border: '#FFFFFF' },
  { id: 'minimal', label: 'Dark', bg: 'rgba(0,0,0,0.86)', fg: '#FFD166', border: 'rgba(255,209,102,0.4)' },
];

export const BADGE_PRESETS = [
  { id: 'none', label: 'Không', prefix: '' },
  { id: 'time', label: 'Giờ', prefix: '🕒 ' },
  { id: 'music', label: 'Nhạc', prefix: '🎵 ' },
  { id: 'location', label: 'Vị trí', prefix: '📍 ' },
  { id: 'mood', label: 'Mood', prefix: '✨ ' },
  { id: 'crown', label: 'Gold', prefix: '👑 ' },
];

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export async function renderSquareMomentBlob({
  source,
  mirror = false,
  zoom = 1,
  filterId = 'none',
  caption = '',
  captionStyleId = 'gold',
  badgeText = '',
  bakeOverlays = true,
  size = 1080,
}) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const srcW = source.videoWidth || source.naturalWidth || source.width;
  const srcH = source.videoHeight || source.naturalHeight || source.height;
  const side = Math.min(srcW, srcH) / Math.max(1, zoom);
  const sx = (srcW - side) / 2;
  const sy = (srcH - side) / 2;

  const filterDef = FILTERS.find((f) => f.id === filterId) || FILTERS[0];
  ctx.save();
  ctx.filter = filterDef.css;
  if (mirror) {
    ctx.translate(size, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(source, sx, sy, side, side, 0, 0, size, size);
  ctx.restore();

  if (bakeOverlays) {
    // Top badge pill
    if (badgeText.trim()) {
      ctx.save();
      ctx.font = '700 34px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      const text = badgeText.trim();
      const tw = ctx.measureText(text).width;
      const padX = 28;
      const pillW = Math.min(size - 96, tw + padX * 2);
      const pillH = 64;
      const px = (size - pillW) / 2;
      const py = 46;

      drawRoundedRect(ctx, px, py, pillW, pillH, 32);
      ctx.fillStyle = 'rgba(12, 12, 16, 0.72)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(255, 209, 102, 0.55)';
      ctx.stroke();

      ctx.fillStyle = '#FFE066';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, size / 2, py + pillH / 2 + 1, pillW - 32);
      ctx.restore();
    }

    // Bottom caption pill
    if (caption.trim()) {
      ctx.save();
      ctx.font = '700 38px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      const text = caption.trim();
      const tw = ctx.measureText(text).width;
      const padX = 34;
      const pillW = Math.min(size - 84, tw + padX * 2);
      const pillH = 74;
      const px = (size - pillW) / 2;
      const py = size - pillH - 48;

      const style = CAPTION_STYLES.find((s) => s.id === captionStyleId) || CAPTION_STYLES[0];
      drawRoundedRect(ctx, px, py, pillW, pillH, 37);

      if (style.id === 'gold') {
        const g = ctx.createLinearGradient(px, py, px + pillW, py + pillH);
        g.addColorStop(0, '#FFE066');
        g.addColorStop(1, '#FFB800');
        ctx.fillStyle = g;
      } else if (style.id === 'sunset') {
        const g = ctx.createLinearGradient(px, py, px + pillW, py + pillH);
        g.addColorStop(0, '#FF6B6B');
        g.addColorStop(1, '#FFB800');
        ctx.fillStyle = g;
      } else if (style.id === 'neon') {
        const g = ctx.createLinearGradient(px, py, px + pillW, py + pillH);
        g.addColorStop(0, '#7C3AED');
        g.addColorStop(1, '#EC4899');
        ctx.fillStyle = g;
      } else {
        ctx.fillStyle = style.bg;
      }
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = style.border;
      ctx.stroke();

      ctx.fillStyle = style.fg;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, size / 2, py + pillH / 2 + 1, pillW - 40);
      ctx.restore();
    }
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (webpBlob) => {
        if (webpBlob && webpBlob.type === 'image/webp') {
          resolve(webpBlob);
          return;
        }
        canvas.toBlob(
          (jpgBlob) => {
            if (jpgBlob) resolve(jpgBlob);
            else reject(new Error('Không thể xuất ảnh từ canvas.'));
          },
          'image/jpeg',
          0.9
        );
      },
      'image/webp',
      0.9
    );
  });
}
