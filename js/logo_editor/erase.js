function leSetupCanvasEvents() {
  const cvs = window.leState.canvas;
  if (!cvs || cvs._eventsSetup) return;
  cvs._eventsSetup = true;
  const svg = document.getElementById('leSelectionSvg');
  const getCoords = e => {
    const rect = cvs.getBoundingClientRect();
    const scale = leTotalScale();
    const cx = e.touches ? e.touches[0].clientX : e.clientX;
    const cy = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: (cx - rect.left) / scale,
      y: (cy - rect.top) / scale
    };
  };
  const startSel = e => {
    if (!window.leState.baseImage) return;
    if (window.leState.cropMode) return leStartCropDraw(e);
    if (window.leState.drawMode) return leStartDraw(e, getCoords(e));
    if (window.leState.currentTab === 'replace' && window.leState.mode === 'brush') {
      if (window.leCanErase === false) return;
      e.preventDefault();
      leSaveHistory();
      window.leState.isBrushing = true;
      leBrushErase(getCoords(e));
      return;
    }
    if (window.leState.currentTab !== 'replace') return;
    if (window.leCanErase === false) return;
    e.preventDefault();
    const p = getCoords(e);
    window.leState.isDrawingSelection = true;
    window.leState.selStart = p;
    window.leState.lassoPoints = [ p ];
    svg.classList.remove('hidden');
    leDrawSelectionShape(p, p);
  };
  const moveSel = e => {
    if (window.leState.cropMode) return leMoveCropDraw(e);
    if (window.leState.drawMode) return leMoveDraw(e, getCoords(e));
    if (window.leState.isBrushing) {
      e.preventDefault();
      leBrushErase(getCoords(e));
      return;
    }
    if (!window.leState.isDrawingSelection) return;
    e.preventDefault();
    const p = getCoords(e);
    if (window.leState.shape === 'lasso') {
      window.leState.lassoPoints.push(p);
      leDrawLassoPath(window.leState.lassoPoints);
    } else {
      leDrawSelectionShape(window.leState.selStart, p);
    }
  };
  const endSel = async e => {
    if (window.leState.cropMode) return leEndCropDraw(e);
    if (window.leState.drawMode) return leEndDraw(e);
    if (window.leState.isBrushing) {
      window.leState.isBrushing = false;
      return;
    }
    if (!window.leState.isDrawingSelection) return;
    window.leState.isDrawingSelection = false;
    const sel = window.leState.selBox;
    const hasValid = sel && (sel.type === 'rect' && sel.w >= 4 && sel.h >= 4 || sel.type === 'ellipse' && sel.rx >= 2 && sel.ry >= 2 || sel.type === 'lasso' && sel.points && sel.points.length >= 5);
    if (hasValid) {
      const bbox = leGetBBox(sel);
      await leApplyErase();
      if (window.leState.mode === 'magic' && window.leState.pendingLogo) {
        leAutoPlaceLogo(bbox);
      }
    }
    svg.classList.add('hidden');
    svg.innerHTML = '';
    window.leState.selBox = null;
    window.leState.lassoPoints = [];
  };
  cvs.addEventListener('mousedown', startSel);
  cvs.addEventListener('mousemove', moveSel);
  window._leWinOn('canvas', window, 'mouseup', endSel);
  cvs.addEventListener('touchstart', startSel, {
    passive: false
  });
  cvs.addEventListener('touchmove', moveSel, {
    passive: false
  });
  window._leWinOn('canvas', window, 'touchend', endSel);
  window._leWinOn('canvas', document, 'input', (e => {
    if (e.target.id === 'leBrushSize') {
      document.getElementById('leBrushSizeLabel').innerText = e.target.value + 'px';
    }
    if (e.target.id === 'leDrawSize') {
      document.getElementById('leDrawSizeLabel').innerText = e.target.value + 'px';
      window.leState.drawSize = parseInt(e.target.value);
    }
    if (e.target.id === 'leResizePercent') {
      leUpdateResizePreview();
    }
    if (e.target.id === 'leDrawColor') {
      window.leState.drawColor = e.target.value;
    }
  }));
}

function leBrushErase(p) {
  const s = window.leState;
  if (!s.baseImage) return;
  const size = parseInt(document.getElementById('leBrushSize')?.value || 40);
  const radius = size / 2;
  const sel = {
    type: 'ellipse',
    cx: p.x,
    cy: p.y,
    rx: radius,
    ry: radius
  };
  const bbox = leGetBBox(sel);
  leContentAwareFill(sel, bbox);
}

function leDrawSelectionShape(start, end) {
  const svg = document.getElementById('leSelectionSvg');
  if (!svg) return;
  const x1 = Math.min(start.x, end.x);
  const y1 = Math.min(start.y, end.y);
  const w = Math.abs(end.x - start.x);
  const h = Math.abs(end.y - start.y);
  const shape = window.leState.shape;
  if (shape === 'rect') {
    svg.innerHTML = `<rect x="${x1}" y="${y1}" width="${w}" height="${h}"/>`;
    window.leState.selBox = {
      type: 'rect',
      x: x1,
      y: y1,
      w: w,
      h: h
    };
  } else if (shape === 'ellipse') {
    svg.innerHTML = `<ellipse cx="${x1 + w / 2}" cy="${y1 + h / 2}" rx="${w / 2}" ry="${h / 2}"/>`;
    window.leState.selBox = {
      type: 'ellipse',
      cx: x1 + w / 2,
      cy: y1 + h / 2,
      rx: w / 2,
      ry: h / 2
    };
  } else if (shape === 'circle') {
    const r = Math.sqrt(Math.pow(end.x - start.x, 2) + Math.pow(end.y - start.y, 2));
    svg.innerHTML = `<ellipse cx="${start.x}" cy="${start.y}" rx="${r}" ry="${r}"/>`;
    window.leState.selBox = {
      type: 'ellipse',
      cx: start.x,
      cy: start.y,
      rx: r,
      ry: r
    };
  }
}

function leDrawLassoPath(points) {
  const svg = document.getElementById('leSelectionSvg');
  if (!svg || points.length < 2) return;
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length; i++) d += ` L ${points[i].x} ${points[i].y}`;
  d += ' Z';
  svg.innerHTML = `<path d="${d}"/>`;
  window.leState.selBox = {
    type: 'lasso',
    points: [ ...points ]
  };
}

window.leApplyErase = async function() {
  if (window.leCanErase === false) return;
  const s = window.leState;
  const sel = s.selBox;
  if (!sel) return;
  if (sel.type === 'rect' && (sel.w < 4 || sel.h < 4)) return;
  if (sel.type === 'ellipse' && (sel.rx < 2 || sel.ry < 2)) return;
  if (sel.type === 'lasso' && sel.points.length < 5) return;
  leSaveHistory();
  const mode = document.getElementById('leFillMode').value;
  const color = document.getElementById('leFillColor').value;
  const bbox = leGetBBox(sel);
  if (mode === 'solid') {
    s.ctx.save();
    leClipToShape(s.ctx, sel);
    s.ctx.fillStyle = color;
    s.ctx.fillRect(bbox.x, bbox.y, bbox.w, bbox.h);
    s.ctx.restore();
  } else if (mode === 'blur') {
    leContentAwareFill(sel, bbox);
    try {
      const imgData = s.ctx.getImageData(bbox.x, bbox.y, bbox.w, bbox.h);
      const blurred = leBoxBlur(imgData, 3);
      s.ctx.putImageData(blurred, bbox.x, bbox.y);
    } catch (e) {}
  } else {
    leContentAwareFill(sel, bbox);
  }
};

function leContentAwareFill(sel, bbox) {
  const s = window.leState;
  const ctx = s.ctx;
  const W = s.canvas.width;
  const H = s.canvas.height;
  const x0 = Math.max(0, Math.floor(bbox.x));
  const y0 = Math.max(0, Math.floor(bbox.y));
  const x1 = Math.min(W, Math.ceil(bbox.x + bbox.w));
  const y1 = Math.min(H, Math.ceil(bbox.y + bbox.h));
  const bw = x1 - x0;
  const bh = y1 - y0;
  if (bw < 2 || bh < 2) return;
  const sampleDepth = 8;
  const tDepth = Math.min(sampleDepth, y0);
  const bDepth = Math.min(sampleDepth, H - y1);
  const lDepth = Math.min(sampleDepth, x0);
  const rDepth = Math.min(sampleDepth, W - x1);
  if (tDepth === 0 && bDepth === 0 && lDepth === 0 && rDepth === 0) return;
  const srcX = Math.max(0, x0 - lDepth);
  const srcY = Math.max(0, y0 - tDepth);
  const srcW = Math.min(W - srcX, bw + lDepth + rDepth);
  const srcH = Math.min(H - srcY, bh + tDepth + bDepth);
  let srcData;
  try {
    srcData = ctx.getImageData(srcX, srcY, srcW, srcH);
  } catch (e) {
    return;
  }
  const src = srcData.data;
  const getSrc = (sx, sy) => {
    if (sx < 0 || sx >= srcW || sy < 0 || sy >= srcH) return null;
    const i = (sy * srcW + sx) * 4;
    return {
      r: src[i],
      g: src[i + 1],
      b: src[i + 2]
    };
  };
  const outImg = ctx.createImageData(bw, bh);
  const out = outImg.data;
  function median(arr) {
    const sorted = [ ...arr ].sort(((a, b) => a - b));
    return sorted[Math.floor(sorted.length / 2)];
  }
  const topColors = new Array(bw);
  const bottomColors = new Array(bw);
  const leftColors = new Array(bh);
  const rightColors = new Array(bh);
  for (let px = 0; px < bw; px++) {
    const sx = px + lDepth;
    if (sx >= srcW) {
      topColors[px] = null;
      continue;
    }
    if (tDepth > 0) {
      const rs = [], gs = [], bs = [];
      for (let d = 0; d < tDepth; d++) {
        const sy = d;
        const p = getSrc(sx, sy);
        if (p) {
          rs.push(p.r);
          gs.push(p.g);
          bs.push(p.b);
        }
      }
      topColors[px] = rs.length ? {
        r: median(rs),
        g: median(gs),
        b: median(bs)
      } : null;
    } else topColors[px] = null;
  }
  for (let px = 0; px < bw; px++) {
    const sx = px + lDepth;
    if (sx >= srcW) {
      bottomColors[px] = null;
      continue;
    }
    if (bDepth > 0) {
      const rs = [], gs = [], bs = [];
      for (let d = 0; d < bDepth; d++) {
        const sy = tDepth + bh + d;
        const p = getSrc(sx, sy);
        if (p) {
          rs.push(p.r);
          gs.push(p.g);
          bs.push(p.b);
        }
      }
      bottomColors[px] = rs.length ? {
        r: median(rs),
        g: median(gs),
        b: median(bs)
      } : null;
    } else bottomColors[px] = null;
  }
  for (let py = 0; py < bh; py++) {
    const sy = py + tDepth;
    if (sy >= srcH) {
      leftColors[py] = null;
      continue;
    }
    if (lDepth > 0) {
      const rs = [], gs = [], bs = [];
      for (let d = 0; d < lDepth; d++) {
        const sx = d;
        const p = getSrc(sx, sy);
        if (p) {
          rs.push(p.r);
          gs.push(p.g);
          bs.push(p.b);
        }
      }
      leftColors[py] = rs.length ? {
        r: median(rs),
        g: median(gs),
        b: median(bs)
      } : null;
    } else leftColors[py] = null;
  }
  for (let py = 0; py < bh; py++) {
    const sy = py + tDepth;
    if (sy >= srcH) {
      rightColors[py] = null;
      continue;
    }
    if (rDepth > 0) {
      const rs = [], gs = [], bs = [];
      for (let d = 0; d < rDepth; d++) {
        const sx = lDepth + bw + d;
        const p = getSrc(sx, sy);
        if (p) {
          rs.push(p.r);
          gs.push(p.g);
          bs.push(p.b);
        }
      }
      rightColors[py] = rs.length ? {
        r: median(rs),
        g: median(gs),
        b: median(bs)
      } : null;
    } else rightColors[py] = null;
  }
  for (let py = 0; py < bh; py++) {
    for (let px = 0; px < bw; px++) {
      const tx = px / (bw - 1 || 1);
      const ty = py / (bh - 1 || 1);
      const t = topColors[px];
      const b = bottomColors[px];
      const l = leftColors[py];
      const r = rightColors[py];
      let vR, vG, vB;
      if (t && b) {
        vR = t.r * (1 - ty) + b.r * ty;
        vG = t.g * (1 - ty) + b.g * ty;
        vB = t.b * (1 - ty) + b.b * ty;
      } else if (t) {
        vR = t.r;
        vG = t.g;
        vB = t.b;
      } else if (b) {
        vR = b.r;
        vG = b.g;
        vB = b.b;
      } else {
        vR = vG = vB = null;
      }
      let hR, hG, hB;
      if (l && r) {
        hR = l.r * (1 - tx) + r.r * tx;
        hG = l.g * (1 - tx) + r.g * tx;
        hB = l.b * (1 - tx) + r.b * tx;
      } else if (l) {
        hR = l.r;
        hG = l.g;
        hB = l.b;
      } else if (r) {
        hR = r.r;
        hG = r.g;
        hB = r.b;
      } else {
        hR = hG = hB = null;
      }
      const i = (py * bw + px) * 4;
      let finalR, finalG, finalB;
      if (vR !== null && hR !== null) {
        finalR = (vR + hR) / 2;
        finalG = (vG + hG) / 2;
        finalB = (vB + hB) / 2;
      } else if (vR !== null) {
        finalR = vR;
        finalG = vG;
        finalB = vB;
      } else if (hR !== null) {
        finalR = hR;
        finalG = hG;
        finalB = hB;
      } else {
        finalR = finalG = finalB = 128;
      }
      out[i] = Math.round(finalR);
      out[i + 1] = Math.round(finalG);
      out[i + 2] = Math.round(finalB);
      out[i + 3] = 255;
    }
  }
  for (let i = 0; i < out.length; i += 4) {
    const n = (Math.random() - .5) * 8;
    out[i] = Math.max(0, Math.min(255, out[i] + n));
    out[i + 1] = Math.max(0, Math.min(255, out[i + 1] + n));
    out[i + 2] = Math.max(0, Math.min(255, out[i + 2] + n));
  }
  const off = document.createElement('canvas');
  off.width = bw;
  off.height = bh;
  off.getContext('2d').putImageData(outImg, 0, 0);
  ctx.save();
  leClipToShape(ctx, sel);
  ctx.drawImage(off, x0, y0);
  ctx.restore();
}

function leGetBBox(sel) {
  if (sel.type === 'rect') return {
    x: sel.x,
    y: sel.y,
    w: sel.w,
    h: sel.h
  };
  if (sel.type === 'ellipse') return {
    x: sel.cx - sel.rx,
    y: sel.cy - sel.ry,
    w: sel.rx * 2,
    h: sel.ry * 2
  };
  if (sel.type === 'lasso') {
    let xs = sel.points.map((p => p.x)), ys = sel.points.map((p => p.y));
    return {
      x: Math.min(...xs),
      y: Math.min(...ys),
      w: Math.max(...xs) - Math.min(...xs),
      h: Math.max(...ys) - Math.min(...ys)
    };
  }
}

function leClipToShape(ctx, sel) {
  ctx.beginPath();
  if (sel.type === 'rect') ctx.rect(sel.x, sel.y, sel.w, sel.h); else if (sel.type === 'ellipse') ctx.ellipse(sel.cx, sel.cy, sel.rx, sel.ry, 0, 0, Math.PI * 2); else if (sel.type === 'lasso') {
    ctx.moveTo(sel.points[0].x, sel.points[0].y);
    for (let i = 1; i < sel.points.length; i++) ctx.lineTo(sel.points[i].x, sel.points[i].y);
    ctx.closePath();
  }
  ctx.clip();
}

function leBoxBlur(imgData, radius) {
  const w = imgData.width, h = imgData.height;
  const src = imgData.data;
  const out = new Uint8ClampedArray(src.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let cr = 0, cg = 0, cb = 0, ca = 0, count = 0;
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
          const idx = (ny * w + nx) * 4;
          cr += src[idx];
          cg += src[idx + 1];
          cb += src[idx + 2];
          ca += src[idx + 3];
          count++;
        }
      }
      const idx = (y * w + x) * 4;
      out[idx] = cr / count;
      out[idx + 1] = cg / count;
      out[idx + 2] = cb / count;
      out[idx + 3] = ca / count;
    }
  }
  return new ImageData(out, w, h);
}

function leAutoPlaceLogo(bbox) {
  const s = window.leState;
  const logo = s.pendingLogo;
  if (!logo || !bbox) return;
  s.newLogo = logo;
  s.originalLogo = logo;
  const logoRatio = logo.height / logo.width;
  const bboxRatio = bbox.h / bbox.w;
  let w, h;
  if (logoRatio > bboxRatio) {
    h = bbox.h;
    w = h / logoRatio;
  } else {
    w = bbox.w;
    h = w * logoRatio;
  }
  s.logoOverlay = {
    x: bbox.x + (bbox.w - w) / 2,
    y: bbox.y + (bbox.h - h) / 2,
    w: w,
    h: h,
    opacity: 1
  };
  s.logoBaseW = w;   // ขนาดที่วางพอดีกรอบ = 100% ของตัวเลื่อนขนาด
  document.getElementById('leLogoImg').src = logo.src;
  document.getElementById('leLogoOverlay').classList.remove('hidden');
  document.getElementById('leLogoControls').classList.remove('hidden');
  leSyncLogoSliders();
  leUpdateLogoOverlayPosition();
  leReapplyRecolor();
  leShowTip('⚡ วางโลโก้ใหม่เรียบร้อย! ใช้ "เปลี่ยนสี" ได้ในแผงควบคุม', 3e3);
}

window.leLoadNewLogo = function(event) {
  if (window.leCanAddLogo === false) {
    if (event.target) event.target.value = '';
    return Swal.fire('ไม่มีสิทธิ์', 'คุณไม่มีสิทธิ์ใส่โลโก้ใหม่', 'warning');
  }
  const file = event.target ? event.target.files[0] : event;
  if (!file) return;
  const reader = new FileReader;
  reader.onload = e => {
    const img = new Image;
    img.onload = async () => {
      const removeBg = document.getElementById('leAutoRemoveBg');
      const shouldRemove = !removeBg || removeBg.checked;
      let finalImg = img;
      if (shouldRemove) {
        try {
          finalImg = await leRemoveBgFromLogo(img);
        } catch (e) {
          finalImg = img;
        }
      }
      if (window.leState.mode === 'magic') {
        window.leState.pendingLogo = finalImg;
        window.leState.originalLogo = finalImg;
        const preview = document.getElementById('leLogoPreview');
        const previewImg = document.getElementById('leLogoPreviewImg');
        const badge = document.getElementById('leLogoReadyBadge');
        if (previewImg) previewImg.src = finalImg.src;
        if (preview) preview.classList.remove('hidden');
        if (badge) badge.classList.remove('hidden');
        leShowTip(window.leState.baseImage ? '⚡ พร้อมแล้ว! ลากคลุมโลโก้เก่าได้เลย' : '💡 เลือกรูปต้นฉบับก่อน', 3500);
      } else {
        if (!window.leState.baseImage) {
          Swal.fire('!', 'กรุณาเลือกรูปต้นฉบับก่อน', 'warning');
          if (event.target) event.target.value = '';
          return;
        }
        window.leState.newLogo = finalImg;
        window.leState.originalLogo = finalImg;
        const baseW = window.leState.canvas.width;   // ขนาดรูปตอนนี้ (หลังครอบ/ปรับขนาด) ไม่ใช่รูปต้นฉบับ
        const w0 = baseW * .15;
        const ratio = finalImg.height / finalImg.width;
        window.leState.logoOverlay = {
          x: baseW * .05,
          y: window.leState.canvas.height * .05,
          w: w0,
          h: w0 * ratio,
          opacity: 1
        };
        window.leState.logoBaseW = w0;
        document.getElementById('leLogoImg').src = finalImg.src;
        document.getElementById('leLogoOverlay').classList.remove('hidden');
        document.getElementById('leLogoControls').classList.remove('hidden');
        leSyncLogoSliders();
        leUpdateLogoOverlayPosition();
        leReapplyRecolor();
      }
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
  if (event.target) event.target.value = '';
};

window.leClearPendingLogo = function() {
  window.leState.pendingLogo = null;
  document.getElementById('leLogoPreview')?.classList.add('hidden');
  document.getElementById('leLogoReadyBadge')?.classList.add('hidden');
};

function leUpdateLogoOverlayPosition() {
  const s = window.leState;
  const overlay = document.getElementById('leLogoOverlay');
  const img = document.getElementById('leLogoImg');
  if (!overlay || !img) return;
  const scale = leTotalScale();
  overlay.style.left = s.logoOverlay.x * scale + 'px';
  overlay.style.top = s.logoOverlay.y * scale + 'px';
  img.style.width = s.logoOverlay.w * scale + 'px';
  img.style.height = s.logoOverlay.h * scale + 'px';
  img.style.opacity = s.logoOverlay.opacity;
}

window.leUpdateLogoSize = function() {
  const val = parseInt(document.getElementById('leLogoSize').value);
  document.getElementById('leLogoSizeLabel').innerText = val + '%';
  const s = window.leState;
  if (!s.newLogo) return;
  // 100% = ขนาดตอนวาง (เดิมคิดจาก 15% ของรูป → โลโก้ที่วางพอดีกรอบกระโดดทันทีที่แตะ)
  const base = s.logoBaseW || s.canvas.width * .15;
  const ratio = s.newLogo.height / s.newLogo.width;
  const lo = s.logoOverlay, cx = lo.x + lo.w / 2, cy = lo.y + lo.h / 2;
  lo.w = base * (val / 100);
  lo.h = lo.w * ratio;
  lo.x = cx - lo.w / 2;   // ขยายจากกึ่งกลาง ไม่ใช่มุมซ้ายบน
  lo.y = cy - lo.h / 2;
  leUpdateLogoOverlayPosition();
};

window.leUpdateLogoOpacity = function() {
  const val = parseInt(document.getElementById('leLogoOpacity').value);
  document.getElementById('leLogoOpacityLabel').innerText = val + '%';
  window.leState.logoOverlay.opacity = val / 100;
  leUpdateLogoOverlayPosition();
};

window.leRemoveLogo = function() {
  window.leState.newLogo = null;
  window.leState.originalLogo = null;
  window.leState.logoBaseW = 0;
  window.leState.logoRecolor.pickMode = false;
  document.getElementById('leLogoOverlay')?.classList.add('hidden');
  document.getElementById('leLogoControls')?.classList.add('hidden');
  const img = document.getElementById('leLogoImg');
  if (img) img.src = '';
  const recolorCb = document.getElementById('leLogoRecolor');
  if (recolorCb) recolorCb.checked = false;
  document.getElementById('leLogoRecolorControls')?.classList.add('hidden');
};

function leSetupLogoOverlayEvents() {
  const overlay = document.getElementById('leLogoOverlay');
  const handle = document.getElementById('leLogoHandle');
  if (!overlay || overlay._eventsSetup) return;
  overlay._eventsSetup = true;
  let isDragging = false, isResizing = false;
  let dragStart = null;
  const onDown = e => {
    // โหมดดูดสี: คลิกบนโลโก้ = เลือกสีที่จะถูกเปลี่ยน
    if (window.leState.logoRecolor.pickMode && e.target !== handle) {
      e.preventDefault();
      e.stopPropagation();
      lePickLogoColorAt(e);
      return;
    }
    if (e.target === handle) isResizing = true; else isDragging = true;
    const cx = e.touches ? e.touches[0].clientX : e.clientX;
    const cy = e.touches ? e.touches[0].clientY : e.clientY;
    dragStart = {
      x: cx,
      y: cy,
      lo: {
        ...window.leState.logoOverlay
      }
    };
    e.preventDefault();
    e.stopPropagation();
  };
  const onMove = e => {
    if (!isDragging && !isResizing) return;
    const cx = e.touches ? e.touches[0].clientX : e.clientX;
    const cy = e.touches ? e.touches[0].clientY : e.clientY;
    const dx = cx - dragStart.x, dy = cy - dragStart.y;
    const scale = leTotalScale();
    if (isDragging) {
      window.leState.logoOverlay.x = dragStart.lo.x + dx / scale;
      window.leState.logoOverlay.y = dragStart.lo.y + dy / scale;
    } else if (isResizing) {
      const ratio = window.leState.newLogo ? window.leState.newLogo.height / window.leState.newLogo.width : 1;
      const newW = Math.max(10, dragStart.lo.w + dx / scale);
      window.leState.logoOverlay.w = newW;
      window.leState.logoOverlay.h = newW * ratio;
      const base = window.leState.logoBaseW || window.leState.canvas.width * .15;
      const pct = Math.min(300, Math.max(10, Math.round(newW / base * 100)));
      document.getElementById('leLogoSize').value = pct;
      document.getElementById('leLogoSizeLabel').innerText = pct + '%';
    }
    leUpdateLogoOverlayPosition();
    e.preventDefault();
  };
  const onUp = () => {
    isDragging = false;
    isResizing = false;
  };
  overlay.addEventListener('mousedown', onDown);
  window._leWinOn('overlay', window, 'mousemove', onMove);
  window._leWinOn('overlay', window, 'mouseup', onUp);
  overlay.addEventListener('touchstart', onDown, {
    passive: false
  });
  window._leWinOn('overlay', window, 'touchmove', onMove, {
    passive: false
  });
  window._leWinOn('overlay', window, 'touchend', onUp);
}

function leSyncLogoSliders() {
  const sz = document.getElementById('leLogoSize'), op = document.getElementById('leLogoOpacity');
  if (sz) sz.value = 100;
  if (op) op.value = 100;
  const sl = document.getElementById('leLogoSizeLabel'), ol = document.getElementById('leLogoOpacityLabel');
  if (sl) sl.innerText = '100%';
  if (ol) ol.innerText = '100%';
}

const leLoadImg = src => new Promise(((res, rej) => { const im = new Image; im.onload = () => res(im); im.onerror = rej; im.src = src; }));

// ── ลบพื้นหลังโลโก้อัตโนมัติ (พื้นสีเดียว เช่น ขาว/ดำ) ──
// ดูสีที่มุมทั้ง 4 → ถ้ามุมส่วนใหญ่สีใกล้กัน = สีพื้น · ไล่ลบจากขอบเข้าไปเฉพาะที่ต่อกัน (สีเดียวกันที่อยู่ในตัวโลโก้ไม่โดน)
// พื้นโปร่งใสอยู่แล้ว / มุมสีไม่เหมือนกัน (ไม่ใช่พื้นสีเดียว) → คืนรูปเดิม
window.leRemoveBgFromLogo = async function(img) {
  const W = img.naturalWidth || img.width, H = img.naturalHeight || img.height;
  if (!W || !H || W * H > 16e6) return img;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0);
  let d;
  try { d = x.getImageData(0, 0, W, H); } catch (e) { return img; }
  const px = d.data;
  const at = (i, j) => (j * W + i) * 4;
  const corners = [ at(0, 0), at(W - 1, 0), at(0, H - 1), at(W - 1, H - 1) ];
  if (corners.filter((k => px[k + 3] < 200)).length >= 2) return img;
  const dist = (k, r, g, b) => Math.abs(px[k] - r) + Math.abs(px[k + 1] - g) + Math.abs(px[k + 2] - b);
  let bg = null;
  for (const k of corners) {
    const same = corners.filter((k2 => dist(k2, px[k], px[k + 1], px[k + 2]) <= 60)).length;
    if (same >= 3) { bg = [ px[k], px[k + 1], px[k + 2] ]; break; }
  }
  if (!bg) return img;
  const TOL = 70;
  const seen = new Uint8Array(W * H);
  const stack = [];
  const push = (i, j) => { const n = j * W + i; if (seen[n]) return; seen[n] = 1; if (px[n * 4 + 3] === 0 || dist(n * 4, bg[0], bg[1], bg[2]) <= TOL) stack.push(n); };
  for (let i = 0; i < W; i++) { push(i, 0); push(i, H - 1); }
  for (let j = 0; j < H; j++) { push(0, j); push(W - 1, j); }
  let removed = 0;
  while (stack.length) {
    const n = stack.pop();
    const k = n * 4;
    // ใกล้สีพื้นมาก = โปร่งใสหมด · ขอบที่ผสม = โปร่งบางส่วน (ขอบไม่เป็นหยัก)
    const dd = dist(k, bg[0], bg[1], bg[2]);
    px[k + 3] = dd <= TOL * .5 ? 0 : Math.min(px[k + 3], Math.round(255 * (dd - TOL * .5) / (TOL * .5)));
    removed++;
    const i = n % W, j = (n - i) / W;
    if (i > 0) push(i - 1, j);
    if (i < W - 1) push(i + 1, j);
    if (j > 0) push(i, j - 1);
    if (j < H - 1) push(i, j + 1);
  }
  if (!removed || removed > W * H * .97) return img;   // ลบเกือบหมด = น่าจะไม่ใช่พื้น → ไม่เอา
  x.putImageData(d, 0, 0);
  return leLoadImg(c.toDataURL('image/png'));
};

// ── เปลี่ยนสีโลโก้ ── ทำจาก originalLogo (สีเดิม) ทุกครั้ง ปิดติ๊ก = กลับสีเดิม
function leRecolorOpts() {
  const v = id => document.getElementById(id);
  return {
    on: !!(v('leLogoRecolor') && v('leLogoRecolor').checked),
    mode: v('leRecolorMode') ? v('leRecolorMode').value : 'all',
    src: v('leSourceColor') ? v('leSourceColor').value : '#ffffff',
    tol: parseInt(v('leRecolorTolerance') ? v('leRecolorTolerance').value : 50) || 50,
    color: v('leLogoNewColor') ? v('leLogoNewColor').value : '#ec4899'
  };
}
const leHex = h => { const m = /^#?([0-9a-f]{6})$/i.exec(String(h || '')); const n = m ? parseInt(m[1], 16) : 0; return [ n >> 16 & 255, n >> 8 & 255, n & 255 ]; };

let _leRecolorSeq = 0;
window.leReapplyRecolor = async function() {
  const s = window.leState;
  const o = leRecolorOpts();
  s.logoRecolor.enabled = o.on;
  const base = s.originalLogo;
  if (!base || !s.newLogo) return;
  const seq = ++_leRecolorSeq;
  let out = base;
  if (o.on) {
    const W = base.naturalWidth || base.width, H = base.naturalHeight || base.height;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(base, 0, 0);
    let d;
    try { d = x.getImageData(0, 0, W, H); } catch (e) { return; }
    const px = d.data, nc = leHex(o.color), sc = leHex(o.src);
    for (let k = 0; k < px.length; k += 4) {
      if (px[k + 3] === 0) continue;
      if (o.mode === 'selective') {
        const dd = Math.abs(px[k] - sc[0]) + Math.abs(px[k + 1] - sc[1]) + Math.abs(px[k + 2] - sc[2]);
        if (dd > o.tol * 3) continue;
      }
      px[k] = nc[0]; px[k + 1] = nc[1]; px[k + 2] = nc[2];
    }
    x.putImageData(d, 0, 0);
    try { out = await leLoadImg(c.toDataURL('image/png')); } catch (e) { return; }
  }
  if (seq !== _leRecolorSeq || s.originalLogo !== base) return;   // มีการเปลี่ยนใหม่กว่า / เปลี่ยนโลโก้ไปแล้ว
  s.newLogo = out;
  const img = document.getElementById('leLogoImg');
  if (img) img.src = out.src;
};

window.leSetRecolorColor = function(col) {
  const inp = document.getElementById('leLogoNewColor');
  if (inp) inp.value = col;
  const cb = document.getElementById('leLogoRecolor');
  if (cb && !cb.checked) { cb.checked = true; leRecolorUi(); }
  leReapplyRecolor();
};

window.leStartPickColor = function() {
  const s = window.leState;
  if (!s.newLogo) return Swal.fire('!', 'ยังไม่มีโลโก้ใหม่บนรูป', 'info');
  s.logoRecolor.pickMode = true;
  const o = document.getElementById('leLogoOverlay');
  if (o) o.style.cursor = 'crosshair';
  leShowTip('🎯 คลิกบนโลโก้ใหม่ ตรงสีที่อยากเปลี่ยน', 3500);
};

function lePickLogoColorAt(e) {
  const s = window.leState;
  s.logoRecolor.pickMode = false;
  const ov = document.getElementById('leLogoOverlay');
  if (ov) ov.style.cursor = '';
  const img = document.getElementById('leLogoImg');
  const base = s.originalLogo;
  if (!img || !base) return;
  const r = img.getBoundingClientRect();
  const cx = e.touches ? e.touches[0].clientX : e.clientX, cy = e.touches ? e.touches[0].clientY : e.clientY;
  const W = base.naturalWidth || base.width, H = base.naturalHeight || base.height;
  const ix = Math.max(0, Math.min(W - 1, Math.floor((cx - r.left) / r.width * W)));
  const iy = Math.max(0, Math.min(H - 1, Math.floor((cy - r.top) / r.height * H)));
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d');
  x.drawImage(base, 0, 0);
  let p;
  try { p = x.getImageData(ix, iy, 1, 1).data; } catch (err) { return; }
  const hex = '#' + [ p[0], p[1], p[2] ].map((v => v.toString(16).padStart(2, '0'))).join('');
  const sc = document.getElementById('leSourceColor');
  if (sc) sc.value = hex;
  leReapplyRecolor();
}

function leRecolorUi() {
  const on = !!document.getElementById('leLogoRecolor')?.checked;
  document.getElementById('leLogoRecolorControls')?.classList.toggle('hidden', !on);
  const sel = document.getElementById('leRecolorMode')?.value === 'selective';
  document.getElementById('leSelectiveControls')?.classList.toggle('hidden', !sel);
  const tl = document.getElementById('leTolLabel'), tv = document.getElementById('leRecolorTolerance');
  if (tl && tv) tl.innerText = tv.value;
}

function leSetupRecolorControls() {
  const ids = [ 'leLogoRecolor', 'leRecolorMode', 'leSourceColor', 'leRecolorTolerance', 'leLogoNewColor' ];
  let t = null;
  ids.forEach((id => {
    const el = document.getElementById(id);
    if (!el || el._leRc) return;
    el._leRc = true;
    const fire = () => { leRecolorUi(); clearTimeout(t); t = setTimeout(leReapplyRecolor, 60); };
    el.addEventListener('input', fire);
    el.addEventListener('change', fire);
  }));
  leRecolorUi();
}
