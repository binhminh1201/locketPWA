import { PRO_FILTERS } from '../data/locketPresets.js';

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function canvasToWebpBlob(canvas, quality = 0.88) {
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
      quality
    );
  });
}

export async function renderSquareMomentBlob({
  source,
  mirror = false,
  zoom = 1,
  panX = 0, // -1 .. +1 (positive = user dragged image right -> crop shifts left)
  panY = 0, // -1 .. +1 (positive = user dragged image down -> crop shifts up)
  fitMode = 'fill', // 'fill' | 'fit'
  filterId = 'none',
  caption = '',
  overlayIcon = '',
  overlayColors = [],
  overlayTextColor = '#FFFFFF',
  bakeOverlay = false,
  size = 1020,
}) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const srcW = source.videoWidth || source.naturalWidth || source.width;
  const srcH = source.videoHeight || source.naturalHeight || source.height;
  const filterDef = PRO_FILTERS.find((f) => f.id === filterId) || PRO_FILTERS[0];
  const baseFilter = filterDef.css === 'none' ? '' : filterDef.css;

  const z = Math.max(1, Math.min(3, Number(zoom) || 1));
  const px = Math.max(-1, Math.min(1, Number(panX) || 0));
  const py = Math.max(-1, Math.min(1, Number(panY) || 0));

  ctx.save();
  if (mirror) {
    ctx.translate(size, 0);
    ctx.scale(-1, 1);
  }

  if (fitMode === 'fit') {
    // 1. Draw blurred fill backdrop
    const bgSide = Math.min(srcW, srcH);
    const bgSx = (srcW - bgSide) / 2;
    const bgSy = (srcH - bgSide) / 2;
    ctx.save();
    ctx.filter = `${baseFilter} blur(28px) brightness(0.7)`.trim();
    ctx.drawImage(source, bgSx, bgSy, bgSide, bgSide, -36, -36, size + 72, size + 72);
    ctx.restore();

    // 2. Draw full aspect-preserved foreground centered (with optional zoom/pan)
    ctx.filter = baseFilter || 'none';
    const scale = Math.min(size / srcW, size / srcH) * z;
    const dw = srcW * scale;
    const dh = srcH * scale;
    const maxShiftX = Math.max(0, (dw - size) / 2);
    const maxShiftY = Math.max(0, (dh - size) / 2);
    const dx = (size - dw) / 2 + px * maxShiftX;
    const dy = (size - dh) / 2 + py * maxShiftY;
    ctx.drawImage(source, 0, 0, srcW, srcH, dx, dy, dw, dh);
  } else {
    // Fill 1:1 with exact user panX/panY/zoom
    ctx.filter = baseFilter || 'none';
    const side = Math.min(srcW, srcH) / z;
    const maxOffsetX = Math.max(0, srcW - side);
    const maxOffsetY = Math.max(0, srcH - side);
    const sx = maxOffsetX * ((1 - px) / 2);
    const sy = maxOffsetY * ((1 - py) / 2);
    ctx.drawImage(source, sx, sy, side, side, 0, 0, size, size);
  }
  ctx.restore();

  if (bakeOverlay && (caption.trim() || overlayIcon)) {
    ctx.save();
    ctx.font = '700 38px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    const label = overlayIcon ? `${overlayIcon} ${caption.trim()}`.trim() : caption.trim();
    const tw = ctx.measureText(label).width;
    const padX = 34;
    const pillW = Math.min(size - 84, tw + padX * 2);
    const pillH = 74;
    const pxPos = (size - pillW) / 2;
    const pyPos = size - pillH - 44;

    drawRoundedRect(ctx, pxPos, pyPos, pillW, pillH, 37);
    if (Array.isArray(overlayColors) && overlayColors.length >= 2) {
      const g = ctx.createLinearGradient(pxPos, pyPos, pxPos + pillW, pyPos + pillH);
      g.addColorStop(0, overlayColors[0]);
      g.addColorStop(1, overlayColors[1]);
      ctx.fillStyle = g;
    } else if (Array.isArray(overlayColors) && overlayColors.length === 1) {
      ctx.fillStyle = overlayColors[0];
    } else {
      ctx.fillStyle = 'rgba(18, 18, 22, 0.74)';
    }
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.stroke();

    ctx.fillStyle = overlayTextColor || '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, size / 2, pyPos + pillH / 2 + 1, pillW - 40);
    ctx.restore();
  }

  return canvasToWebpBlob(canvas, 0.88);
}

export async function extractVideoThumbnailBlob(videoFile, size = 1020) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(videoFile);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.src = url;

    const cleanup = () => URL.revokeObjectURL(url);
    const fallbackTimer = setTimeout(() => {
      cleanup();
      resolve(null);
    }, 4500);

    video.onloadeddata = () => {
      video.currentTime = Math.min(0.4, (video.duration || 1) / 3);
    };
    video.onseeked = async () => {
      clearTimeout(fallbackTimer);
      try {
        const blob = await renderSquareMomentBlob({
          source: video,
          size,
          bakeOverlay: false,
        });
        cleanup();
        resolve(blob);
      } catch {
        cleanup();
        resolve(null);
      }
    };
    video.onerror = () => {
      clearTimeout(fallbackTimer);
      cleanup();
      resolve(null);
    };
  });
}
