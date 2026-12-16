// Cloudy Pillow Atelier — Interactive 360° 3D Pillow Viewer & Quick View Modal
// รองรับครบทั้ง 36 รุ่น 13 รูปทรง (Three.js WebGL + สัมผัสลาก/ปัดหมุน 360° + ซูม + Fallback 2D)

(function () {
  const THREE_CDN = 'https://cdn.jsdelivr.net/npm/three@0.146.0/build/three.min.js';

  let threeLoadPromise = null;
  let renderer = null;
  let scene = null;
  let camera = null;
  let pillowPivot = null;
  let floorShadow = null;
  let animFrameId = null;

  let currentProduct = null;
  let currentQty = 1;
  let viewMode = '3d'; // '3d' | '2d'
  let autoSpin = true;
  let userInteracted = false;

  // พิกัดมุมกล้องและแรงเฉื่อยสำหรับการหมุน 360°
  let targetRotX = 0.14;
  let targetRotY = -0.32;
  let currRotX = 0.14;
  let currRotY = -0.32;
  let velX = 0;
  let velY = 0;
  let targetCamZ = 3.35;
  let currCamZ = 3.35;

  let isDragging = false;
  let prevPtrX = 0;
  let prevPtrY = 0;
  let activePointers = new Map();
  let lastPinchDist = null;

  function loadThreeLibrary() {
    if (window.THREE) return Promise.resolve(window.THREE);
    if (threeLoadPromise) return threeLoadPromise;

    threeLoadPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = THREE_CDN;
      script.async = true;
      script.onload = () => {
        if (window.THREE) resolve(window.THREE);
        else reject(new Error('Three.js loaded without THREE global'));
      };
      script.onerror = () => reject(new Error('Failed to load Three.js CDN'));
      document.head.appendChild(script);
    });
    return threeLoadPromise;
  }

  function hexToRgb(hex) {
    const clean = String(hex || '#EFE7DA').replace('#', '');
    const full = clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean;
    const num = parseInt(full, 16);
    if (Number.isNaN(num)) return { r: 239, g: 231, b: 218 };
    return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
  }

  function shiftHex(hex, amount) {
    const { r, g, b } = hexToRgb(hex);
    const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
    return `rgb(${clamp(r + amount)}, ${clamp(g + amount)}, ${clamp(b + amount)})`;
  }

  // สร้างลวดลายเส้นใยผ้าบน Canvas สำหรับด้านหลัง/ด้านข้างและ Bump Map
  function drawFabricPattern(ctx, x, y, w, h, prod) {
    const base = prod.baseColor || '#EDE4D7';
    const isVelvet = prod.pattern === 'velvet' || prod.pattern === 'fluffy';
    const grad = ctx.createRadialGradient(x + w * 0.45, y + h * 0.42, w * 0.08, x + w * 0.5, y + h * 0.5, w * 0.72);
    grad.addColorStop(0, shiftHex(base, 14));
    grad.addColorStop(0.65, base);
    grad.addColorStop(1, shiftHex(base, -18));
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, w, h);

    // เส้นใยทอหรือขนนุ่มฟูละเอียด
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();

    if (isVelvet) {
      for (let i = 0; i < 420; i++) {
        const px = x + ((i * 73) % w);
        const py = y + ((i * 137) % h);
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(27,17,40,0.05)';
        ctx.fillRect(px, py, 3, 2);
      }
    } else {
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 1;
      for (let gx = x; gx < x + w; gx += 6) {
        ctx.beginPath();
        ctx.moveTo(gx, y);
        ctx.lineTo(gx, y + h);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(27,17,40,0.04)';
      for (let gy = y; gy < y + h; gy += 6) {
        ctx.beginPath();
        ctx.moveTo(x, gy);
        ctx.lineTo(x + w, gy);
        ctx.stroke();
      }
    }

    // ตะเข็บเย็บตรงกลางด้านหลังหมอน + ป้ายผ้าเล็กๆ ด้านล่างเพิ่มความสมจริงตอนหมุนครบ 360°
    ctx.strokeStyle = shiftHex(base, -26);
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.moveTo(x + w * 0.14, y + h * 0.5);
    ctx.lineTo(x + w * 0.86, y + h * 0.5);
    ctx.stroke();
    ctx.setLineDash([]);

    // ป้ายทอ Cloudy Pillow ด้านหลัง
    const tagW = Math.round(w * 0.22);
    const tagH = Math.round(h * 0.085);
    const tagX = Math.round(x + w * 0.5 - tagW / 2);
    const tagY = Math.round(y + h * 0.78);
    ctx.fillStyle = '#FAF6EF';
    ctx.fillRect(tagX, tagY, tagW, tagH);
    ctx.strokeStyle = '#B88B3A';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(tagX, tagY, tagW, tagH);
    ctx.fillStyle = '#1B1424';
    ctx.font = `bold ${Math.max(10, Math.round(w * 0.024))}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('CLOUDY ATELIER', tagX + tagW / 2, tagY + tagH / 2);

    ctx.restore();
  }

  function createMicroBumpTexture(THREE, isPlush) {
    const size = 256;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, size, size);

    const step = isPlush ? 3 : 4;
    for (let y = 0; y < size; y += step) {
      for (let x = 0; x < size; x += step) {
        const hash = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
        const frac = hash - Math.floor(hash);
        const shade = isPlush ? 95 + Math.round(frac * 75) : 114 + Math.round(frac * 32);
        ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
        ctx.fillRect(x, y, step, step);
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4, 4);
    return tex;
  }

  // ลบฉากหลังสตูดิโอสีขาวจากขอบภาพด้วย Flood Fill เพื่อหาขอบเขตหมอนจริง
  function extractCleanPillowCutout(img) {
    const w = img.naturalWidth || img.width || 512;
    const h = img.naturalHeight || img.height || 512;
    const work = document.createElement('canvas');
    const maxDim = 640;
    const scale = Math.min(1, maxDim / Math.max(w, h));
    const cw = Math.max(64, Math.round(w * scale));
    const ch = Math.max(64, Math.round(h * scale));
    work.width = cw;
    work.height = ch;

    const ctx = work.getContext('2d');
    ctx.drawImage(img, 0, 0, cw, ch);

    try {
      const imgData = ctx.getImageData(0, 0, cw, ch);
      const data = imgData.data;
      const visited = new Uint8Array(cw * ch);
      const queue = new Int32Array(cw * ch);
      let qHead = 0;
      let qTail = 0;

      const isStudioBg = (idx4) => {
        const r = data[idx4];
        const g = data[idx4 + 1];
        const b = data[idx4 + 2];
        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        const sat = maxC - minC;
        return r > 234 && g > 234 && b > 234 && sat < 20;
      };

      const pushIdx = (pIdx) => {
        if (pIdx < 0 || pIdx >= cw * ch || visited[pIdx]) return;
        if (!isStudioBg(pIdx * 4)) return;
        visited[pIdx] = 1;
        queue[qTail++] = pIdx;
      };

      for (let x = 0; x < cw; x++) {
        pushIdx(x);
        pushIdx((ch - 1) * cw + x);
      }
      for (let y = 0; y < ch; y++) {
        pushIdx(y * cw);
        pushIdx(y * cw + (cw - 1));
      }

      while (qHead < qTail) {
        const p = queue[qHead++];
        const px = p % cw;
        const py = (p - px) / cw;
        if (px > 0) pushIdx(p - 1);
        if (px < cw - 1) pushIdx(p + 1);
        if (py > 0) pushIdx(p - cw);
        if (py < ch - 1) pushIdx(p + cw);
      }

      let minX = cw;
      let maxX = 0;
      let minY = ch;
      let maxY = 0;
      let count = 0;

      for (let i = 0; i < cw * ch; i++) {
        const idx4 = i * 4;
        if (visited[i]) {
          data[idx4 + 3] = 0;
        } else {
          const px = i % cw;
          const py = (i - px) / cw;
          // ตัดเงาพื้นเทาอ่อนจางๆ บริเวณใต้ฐานออกเพื่อหา bounding box จริงของหมอน
          const avg = (data[idx4] + data[idx4 + 1] + data[idx4 + 2]) / 3;
          const sat = Math.max(data[idx4], data[idx4 + 1], data[idx4 + 2]) - Math.min(data[idx4], data[idx4 + 1], data[idx4 + 2]);
          if (avg < 228 || sat > 12 || py < ch * 0.85) {
            if (px < minX) minX = px;
            if (px > maxX) maxX = px;
            if (py < minY) minY = py;
            if (py > maxY) maxY = py;
            count++;
          }
        }
      }

      ctx.putImageData(imgData, 0, 0);

      if (count < cw * ch * 0.04) {
        return { canvas: work, minX: 0, minY: 0, cropW: cw, cropH: ch, cw, ch, cleanOk: true };
      }

      const pad = 2;
      minX = Math.max(0, minX - pad);
      minY = Math.max(0, minY - pad);
      maxX = Math.min(cw - 1, maxX + pad);
      maxY = Math.min(ch - 1, maxY + pad);

      return {
        canvas: work,
        minX,
        minY,
        cropW: Math.max(16, maxX - minX + 1),
        cropH: Math.max(16, maxY - minY + 1),
        cw,
        ch,
        cleanOk: true
      };
    } catch (e) {
      return { canvas: work, minX: 0, minY: 0, cropW: cw, cropH: ch, cw, ch, cleanOk: false };
    }
  }

  // สร้างไฟล์ Texture Atlas 2048x1024 (ด้านซ้าย = รูปสินค้าหน้าตรงคลุมเต็มเนื้อผ้า, ด้านขวา = ผ้าด้านหลังตามรหัสสี)
  function buildDualAtlasTexture(THREE, prod, imgEl) {
    const atlas = document.createElement('canvas');
    atlas.width = 1536;
    atlas.height = 768;
    const ctx = atlas.getContext('2d');

    const halfW = 768;
    const fullH = 768;

    // 1) พื้นผิวผ้าด้านซ้าย (Front Base) & ด้านขวา (Back)
    drawFabricPattern(ctx, 0, 0, halfW, fullH, prod);
    drawFabricPattern(ctx, halfW, 0, halfW, fullH, prod);

    if (imgEl) {
      const isSwatchedWrap =
        prod.shape === 'neck' ||
        prod.shape === 'pillow' ||
        prod.shape === 'blanket' ||
        prod.shape === 'bolster';

      if (isSwatchedWrap) {
        // สำหรับหมอนหนุน/รองคอ/หมอนข้าง/หมอนผ้าห่มที่ถ่ายมุมเอียง: ดึงลายผ้าจริงจากกลางรูปมาปูให้เนียนรอบตัว
        const info = extractCleanPillowCutout(imgEl);
        const sx = Math.round(info.minX + info.cropW * 0.24);
        const sy = Math.round(info.minY + info.cropH * 0.16);
        const sw = Math.max(20, Math.round(info.cropW * 0.52));
        const sh = Math.max(20, Math.round(info.cropH * 0.42));

        // สร้างแผ่นลาย 2x2 แบบสะท้อน (seamless mirror tile) จากลายผ้ารูปจริง
        const tile = document.createElement('canvas');
        tile.width = 512;
        tile.height = 512;
        const tctx = tile.getContext('2d');
        tctx.drawImage(info.canvas, sx, sy, sw, sh, 0, 0, 256, 256);
        tctx.save();
        tctx.translate(512, 0);
        tctx.scale(-1, 1);
        tctx.drawImage(info.canvas, sx, sy, sw, sh, 0, 0, 256, 256);
        tctx.restore();
        tctx.save();
        tctx.translate(0, 512);
        tctx.scale(1, -1);
        tctx.drawImage(tile, 0, 0, 512, 256, 0, 0, 512, 256);
        tctx.restore();

        // ปูลายผ้าจริงทั้งด้านหน้าและด้านหลัง (ด้านหน้าสว่างสด, ด้านหลังกลมกลืนเงาเล็กน้อย)
        ctx.save();
        ctx.globalAlpha = 0.94;
        ctx.drawImage(tile, 0, 0, halfW, fullH);
        ctx.globalAlpha = 0.84;
        ctx.drawImage(tile, halfW, 0, halfW, fullH);
        ctx.restore();

        // วาดป้ายทอและตะเข็บด้านหลังทับอีกชั้นให้คม
        drawBackSeamOverlay(ctx, halfW, 0, halfW, fullH, prod);
      } else {
        // สำหรับหมอนอิงทรงสี่เหลี่ยม/กลม/หัวใจ และหมอนตุ๊กตาทั้งหมด: แปะรูปถ่ายหน้าตรงที่ตัดขอบฉากหลังแล้วลงด้านหน้าเป๊ะๆ
        const info = extractCleanPillowCutout(imgEl);
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, halfW, fullH);
        ctx.clip();
        // วาดยืดหยุ่นแบบพอดีขอบด้านหน้าบนพื้นผ้าสีตรงรุ่น
        ctx.drawImage(info.canvas, info.minX, info.minY, info.cropW, info.cropH, 12, 12, halfW - 24, fullH - 24);
        ctx.restore();
      }
    }

    const texture = new THREE.CanvasTexture(atlas);
    texture.encoding = THREE.sRGBEncoding;
    texture.anisotropy = 8;
    return texture;
  }

  function drawBackSeamOverlay(ctx, x, y, w, h, prod) {
    ctx.save();
    ctx.strokeStyle = 'rgba(27,17,40,0.16)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(x + w * 0.14, y + h * 0.5);
    ctx.lineTo(x + w * 0.86, y + h * 0.5);
    ctx.stroke();
    ctx.setLineDash([]);

    const tagW = Math.round(w * 0.22);
    const tagH = Math.round(h * 0.08);
    const tagX = Math.round(x + w * 0.5 - tagW / 2);
    const tagY = Math.round(y + h * 0.78);
    ctx.fillStyle = '#FAF6EF';
    ctx.fillRect(tagX, tagY, tagW, tagH);
    ctx.strokeStyle = prod.pipingColor || '#B88B3A';
    ctx.lineWidth = 2;
    ctx.strokeRect(tagX, tagY, tagW, tagH);
    ctx.fillStyle = '#1B1424';
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('CLOUDY ATELIER', tagX + tagW / 2, tagY + tagH / 2);
    ctx.restore();
  }

  // แปลง Geometry ใดๆ ให้มี UV แบบ Dual Atlas (สามเหลี่ยมด้านหน้า -> Atlas ซ้าย, ด้านหลัง -> Atlas ขวา)
  function applyDualPlanarUVs(THREE, sourceGeo, forceBackOffset) {
    const geo = sourceGeo.index ? sourceGeo.toNonIndexed() : sourceGeo.clone();
    geo.computeBoundingBox();
    const box = geo.boundingBox;
    const minX = box.min.x;
    const spanX = Math.max(0.001, box.max.x - box.min.x);
    const minY = box.min.y;
    const spanY = Math.max(0.001, box.max.y - box.min.y);

    const posAttr = geo.attributes.position;
    const uvArray = new Float32Array(posAttr.count * 2);
    const zThreshold = typeof forceBackOffset === 'number' ? forceBackOffset : 0;

    for (let i = 0; i < posAttr.count; i += 3) {
      const z0 = posAttr.getZ(i);
      const z1 = posAttr.getZ(i + 1);
      const z2 = posAttr.getZ(i + 2);
      const isFront = (z0 + z1 + z2) / 3 >= zThreshold;

      for (let k = 0; k < 3; k++) {
        const vi = i + k;
        const nx = (posAttr.getX(vi) - minX) / spanX;
        const ny = (posAttr.getY(vi) - minY) / spanY;

        if (isFront) {
          uvArray[vi * 2] = 0.015 + nx * 0.47;
          uvArray[vi * 2 + 1] = 0.02 + ny * 0.96;
        } else {
          uvArray[vi * 2] = 0.515 + (1 - nx) * 0.47;
          uvArray[vi * 2 + 1] = 0.02 + ny * 0.96;
        }
      }
    }

    geo.setAttribute('uv', new THREE.BufferAttribute(uvArray, 2));
    geo.computeVertexNormals();
    return geo;
  }

  // ฟังก์ชันปั้นรูปทรง 3 มิติของหมอนแต่ละประเภทให้ตรงตามรูปทรงจริง
  function createPillowBoxMesh(THREE, width, height, depth, bulgePower, cornerPull) {
    const geo = new THREE.BoxGeometry(width, height, depth, 44, 44, 12);
    const pos = geo.attributes.position;
    const halfW = width / 2;
    const halfH = height / 2;
    const halfD = depth / 2;

    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);

      const nx = x / halfW;
      const ny = y / halfH;
      const nz = z / halfD;

      const puffX = Math.cos(nx * Math.PI * 0.46);
      const puffY = Math.cos(ny * Math.PI * 0.46);
      const belly = Math.max(0.06, Math.pow(puffX * puffY, bulgePower));

      // โค้งมุมหมอนเล็กน้อยให้ดูฟูเหมือนหมอนอิง/หมอนหนุนจริง
      const edgeCorner = Math.pow(Math.abs(nx), 4) * Math.pow(Math.abs(ny), 4);
      x *= 1 + cornerPull * edgeCorner;
      y *= 1 + cornerPull * edgeCorner;
      z = nz * halfD * belly;

      pos.setXYZ(i, x, y, z);
    }
    return geo;
  }

  function createExtrudedSoftShape(THREE, shape2D, depthScale, cornerScale) {
    const geo = new THREE.ExtrudeGeometry(shape2D, {
      depth: 0.16,
      bevelEnabled: true,
      bevelThickness: 0.28,
      bevelSize: 0.16,
      bevelSegments: 10,
      curveSegments: 32
    });
    geo.center();
    geo.computeBoundingBox();
    const box = geo.boundingBox;
    const maxDim = Math.max(box.max.x - box.min.x, box.max.y - box.min.y);
    const normScale = (cornerScale || 2.1) / Math.max(0.01, maxDim);
    geo.scale(normScale, normScale, 1);

    // เพิ่มความนูนกลางตัวให้พองนุ่มเหมือนหมอนตุ๊กตา/หมอนหัวใจ
    const pos = geo.attributes.position;
    geo.computeBoundingBox();
    const b2 = geo.boundingBox;
    const rx = Math.max(0.1, (b2.max.x - b2.min.x) / 2);
    const ry = Math.max(0.1, (b2.max.y - b2.min.y) / 2);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const r2 = Math.min(1, (x * x) / (rx * rx) + (y * y) / (ry * ry));
      const dome = Math.cos(Math.sqrt(r2) * Math.PI * 0.46);
      pos.setZ(i, z * (depthScale || 1) + Math.sign(z || 1) * dome * 0.14);
    }
    return geo;
  }

  function buildPlushContourShape(THREE, shapeKey) {
    const s = new THREE.Shape();

    if (shapeKey === 'heart') {
      s.moveTo(0, -0.78);
      s.bezierCurveTo(0.85, -0.35, 1.05, 0.45, 0.55, 0.78);
      s.bezierCurveTo(0.24, 0.96, 0.04, 0.68, 0, 0.46);
      s.bezierCurveTo(-0.04, 0.68, -0.24, 0.96, -0.55, 0.78);
      s.bezierCurveTo(-1.05, 0.45, -0.85, -0.35, 0, -0.78);
      return s;
    }

    if (shapeKey === 'plush-star') {
      const points = [];
      const outer = 1.0;
      const inner = 0.54;
      for (let i = 0; i < 10; i++) {
        const ang = (i * Math.PI) / 5 + Math.PI / 2;
        const r = i % 2 === 0 ? outer : inner;
        points.push(new THREE.Vector2(Math.cos(ang) * r, Math.sin(ang) * r));
      }
      const n = points.length;
      s.moveTo((points[n - 1].x + points[0].x) / 2, (points[n - 1].y + points[0].y) / 2);
      for (let i = 0; i < n; i++) {
        const p1 = points[i];
        const p2 = points[(i + 1) % n];
        s.quadraticCurveTo(p1.x, p1.y, (p1.x + p2.x) / 2, (p1.y + p2.y) / 2);
      }
      return s;
    }

    if (shapeKey === 'plush-moon') {
      s.absarc(0.05, 0, 0.95, Math.PI * 0.34, Math.PI * 1.66, false);
      s.quadraticCurveTo(0.05, -0.45, 0.05, 0);
      s.quadraticCurveTo(0.05, 0.45, 0.05 + Math.cos(Math.PI * 0.34) * 0.95, Math.sin(Math.PI * 0.34) * 0.95);
      return s;
    }

    if (shapeKey === 'plush-cloud') {
      s.moveTo(-0.68, -0.55);
      s.quadraticCurveTo(-1.08, -0.52, -1.04, -0.08);
      s.quadraticCurveTo(-1.02, 0.36, -0.62, 0.42);
      s.quadraticCurveTo(-0.5, 0.9, 0.02, 0.88);
      s.quadraticCurveTo(0.54, 0.9, 0.64, 0.4);
      s.quadraticCurveTo(1.06, 0.35, 1.04, -0.1);
      s.quadraticCurveTo(1.04, -0.54, 0.64, -0.55);
      s.quadraticCurveTo(0, -0.66, -0.68, -0.55);
      return s;
    }

    if (shapeKey === 'plush-bunny') {
      s.moveTo(-0.74, -0.1);
      s.bezierCurveTo(-0.82, -0.78, -0.4, -0.92, 0, -0.92);
      s.bezierCurveTo(0.4, -0.92, 0.82, -0.78, 0.74, -0.1);
      s.bezierCurveTo(0.7, 0.25, 0.46, 0.42, 0.42, 0.55);
      s.bezierCurveTo(0.54, 1.15, 0.22, 1.25, 0.14, 0.65);
      s.quadraticCurveTo(0, 0.68, -0.14, 0.65);
      s.bezierCurveTo(-0.22, 1.25, -0.54, 1.15, -0.42, 0.55);
      s.bezierCurveTo(-0.46, 0.42, -0.7, 0.25, -0.74, -0.1);
      return s;
    }

    if (shapeKey === 'plush-bear') {
      s.moveTo(-0.82, -0.12);
      s.bezierCurveTo(-0.88, -0.78, -0.45, -0.88, 0, -0.88);
      s.bezierCurveTo(0.45, -0.88, 0.88, -0.78, 0.82, -0.12);
      s.bezierCurveTo(0.92, 0.24, 0.74, 0.66, 0.42, 0.58);
      s.quadraticCurveTo(0, 0.72, -0.42, 0.58);
      s.bezierCurveTo(-0.74, 0.66, -0.92, 0.24, -0.82, -0.12);
      return s;
    }

    if (shapeKey === 'plush-cat') {
      s.moveTo(-0.82, -0.12);
      s.bezierCurveTo(-0.88, -0.76, -0.42, -0.86, 0, -0.86);
      s.bezierCurveTo(0.42, -0.86, 0.88, -0.76, 0.82, -0.12);
      s.lineTo(0.76, 0.54);
      s.quadraticCurveTo(0.72, 0.74, 0.48, 0.62);
      s.lineTo(0.26, 0.48);
      s.quadraticCurveTo(0, 0.54, -0.26, 0.48);
      s.lineTo(-0.48, 0.62);
      s.quadraticCurveTo(-0.72, 0.74, -0.76, 0.54);
      s.closePath();
      return s;
    }

    return null;
  }

  // สร้าง Group 3D ของหมอนตามหมวดหมู่และรูปทรงจริง
  function buildPillow3DGroup(THREE, prod, atlasTex) {
    const group = new THREE.Group();
    const isPlush = prod.pattern === 'fluffy' || prod.pattern === 'velvet';
    const bumpTex = createMicroBumpTexture(THREE, isPlush);

    const mainMat = new THREE.MeshStandardMaterial({
      map: atlasTex,
      bumpMap: bumpTex,
      bumpScale: isPlush ? 0.022 : 0.012,
      roughness: isPlush ? 0.88 : 0.78,
      metalness: 0.02
    });

    const pipingMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(prod.pipingColor || '#D9CBB6'),
      roughness: 0.62,
      metalness: 0.06
    });

    const goldMetalMat = new THREE.MeshStandardMaterial({
      color: 0xd4af37,
      roughness: 0.25,
      metalness: 0.82
    });

    const shape = prod.shape || 'square';

    if (shape === 'square') {
      const boxGeo = applyDualPlanarUVs(THREE, createPillowBoxMesh(THREE, 2.05, 2.05, 0.72, 1.05, 0.06), 0);
      group.add(new THREE.Mesh(boxGeo, mainMat));

      // ขอบกุ๊น 3 มิติรอบหมอนอิง
      const pts = [
        new THREE.Vector3(-1.04, 1.04, 0),
        new THREE.Vector3(0, 0.99, 0),
        new THREE.Vector3(1.04, 1.04, 0),
        new THREE.Vector3(0.99, 0, 0),
        new THREE.Vector3(1.04, -1.04, 0),
        new THREE.Vector3(0, -0.99, 0),
        new THREE.Vector3(-1.04, -1.04, 0),
        new THREE.Vector3(-0.99, 0, 0)
      ];
      const curve = new THREE.CatmullRomCurve3(pts, true);
      const pipeGeo = new THREE.TubeGeometry(curve, 96, 0.032, 10, true);
      group.add(new THREE.Mesh(pipeGeo, pipingMat));
    } else if (shape === 'round') {
      const sphGeo = new THREE.SphereGeometry(1.04, 56, 40);
      const pos = sphGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        const r = Math.sqrt(x * x + y * y);
        const tuft = 1 - 0.22 * Math.exp(-r * r * 14);
        const discZ = z * 0.42 * tuft;
        pos.setXYZ(i, x, y, discZ);
      }
      const mapped = applyDualPlanarUVs(THREE, sphGeo, 0);
      group.add(new THREE.Mesh(mapped, mainMat));

      const rim = new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.032, 14, 72), pipingMat);
      group.add(rim);

      // กระดุมบุ๋มกลางหมอนทรงกลมทั้งด้านหน้าและหลัง
      const btnGeo = new THREE.SphereGeometry(0.085, 20, 14);
      btnGeo.scale(1, 1, 0.45);
      const btnF = new THREE.Mesh(btnGeo, pipingMat);
      btnF.position.z = 0.34;
      const btnB = new THREE.Mesh(btnGeo, pipingMat);
      btnB.position.z = -0.34;
      group.add(btnF, btnB);
    } else if (shape === 'pillow') {
      const pilGeo = applyDualPlanarUVs(THREE, createPillowBoxMesh(THREE, 2.38, 1.48, 0.68, 0.95, 0.07), 0);
      const mesh = new THREE.Mesh(pilGeo, mainMat);
      group.add(mesh);

      const pts = [
        new THREE.Vector3(-1.22, 0.76, 0),
        new THREE.Vector3(0, 0.72, 0),
        new THREE.Vector3(1.22, 0.76, 0),
        new THREE.Vector3(1.16, 0, 0),
        new THREE.Vector3(1.22, -0.76, 0),
        new THREE.Vector3(0, -0.72, 0),
        new THREE.Vector3(-1.22, -0.76, 0),
        new THREE.Vector3(-1.16, 0, 0)
      ];
      const curve = new THREE.CatmullRomCurve3(pts, true);
      group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 96, 0.028, 10, true), pipingMat));
      targetRotX = 0.42;
      currRotX = 0.42;
    } else if (shape === 'bolster') {
      // ทรงกระบอกแนวนอนเหมือนรูปจริง (ยาว 2.32 รัศมี 0.48)
      const cylGeo = new THREE.CylinderGeometry(0.47, 0.47, 2.28, 52, 24, false);
      cylGeo.rotateZ(Math.PI / 2);
      // ทำให้ปลายหมอนข้างโค้งมนพองตัว
      const pos = cylGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        const ax = Math.abs(x) / 1.14;
        if (ax > 0.85) {
          const edge = (ax - 0.85) / 0.15;
          const taper = Math.sqrt(Math.max(0.15, 1 - edge * edge * 0.42));
          pos.setXYZ(i, x, y * taper, z * taper);
        }
      }
      const mapped = applyDualPlanarUVs(THREE, cylGeo, 0);
      group.add(new THREE.Mesh(mapped, mainMat));

      // ขอบกุ๊นวงกลมซ้าย-ขวา
      const ringL = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.028, 12, 48), pipingMat);
      ringL.rotation.y = Math.PI / 2;
      ringL.position.x = -0.98;
      const ringR = ringL.clone();
      ringR.position.x = 0.98;
      group.add(ringL, ringR);
    } else if (shape === 'neck') {
      // ทรงตัวยูโค้งรับต้นคอ 3 มิติพร้อมปลายโค้งกลม
      const uPts = [
        new THREE.Vector3(-0.62, -0.78, 0),
        new THREE.Vector3(-0.92, -0.18, 0),
        new THREE.Vector3(-0.74, 0.56, 0),
        new THREE.Vector3(0, 0.88, 0),
        new THREE.Vector3(0.74, 0.56, 0),
        new THREE.Vector3(0.92, -0.18, 0),
        new THREE.Vector3(0.62, -0.78, 0)
      ];
      const uCurve = new THREE.CatmullRomCurve3(uPts);
      const uTube = new THREE.TubeGeometry(uCurve, 84, 0.36, 28, false);
      const capL = new THREE.SphereGeometry(0.36, 24, 18);
      capL.translate(-0.62, -0.78, 0);
      const capR = new THREE.SphereGeometry(0.36, 24, 18);
      capR.translate(0.62, -0.78, 0);

      const uMapped = applyDualPlanarUVs(THREE, uTube, 0);
      const capLMapped = applyDualPlanarUVs(THREE, capL, 0);
      const capRMapped = applyDualPlanarUVs(THREE, capR, 0);
      group.add(new THREE.Mesh(uMapped, mainMat));
      group.add(new THREE.Mesh(capLMapped, mainMat));
      group.add(new THREE.Mesh(capRMapped, mainMat));

      // กระดุมสายคล้องด้านหน้าของหมอนรองคอ
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 0.08), pipingMat);
      strap.position.set(0, -0.76, 0.14);
      const snap = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.09, 16), goldMetalMat);
      snap.rotation.x = Math.PI / 2;
      snap.position.set(0, -0.76, 0.15);
      group.add(strap, snap);

      targetRotX = 0.55;
      currRotX = 0.55;
    } else if (shape === 'blanket') {
      // 1) ตัวหมอนทรงสี่เหลี่ยมมีซิปด้านหน้า
      const cushGeo = applyDualPlanarUVs(THREE, createPillowBoxMesh(THREE, 1.92, 1.82, 0.64, 1.0, 0.05), 0);
      const cushMesh = new THREE.Mesh(cushGeo, mainMat);
      cushMesh.position.y = 0.18;
      group.add(cushMesh);

      // 2) แนวซิปสีทอง + หัวซิปดาวทอง
      const zipTrack = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.045, 0.08), goldMetalMat);
      zipTrack.position.set(0, -0.58, 0.24);
      const zipPull = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.03, 5), goldMetalMat);
      zipPull.rotation.x = Math.PI / 2;
      zipPull.position.set(-0.34, -0.68, 0.30);
      group.add(zipTrack, zipPull);

      // 3) ผ้าห่มนุ่มพับซ้อนด้านใต้หมอน (ใช้ลายผ้าเดียวกับหมอน)
      const blanketFoldGeo = applyDualPlanarUVs(THREE, createPillowBoxMesh(THREE, 1.56, 0.48, 0.82, 0.65, 0.04), 0);
      const blanketFold = new THREE.Mesh(blanketFoldGeo, mainMat);
      blanketFold.position.set(0.08, -0.72, 0.22);
      group.add(blanketFold);

      targetRotX = 0.38;
      currRotX = 0.38;
    } else {
      // plush-cloud, plush-bunny, plush-bear, plush-cat, plush-star, plush-moon, heart
      const contour = buildPlushContourShape(THREE, shape);
      const extGeo = createExtrudedSoftShape(THREE, contour, 0.92, shape === 'heart' ? 1.95 : 2.1);
      const mapped = applyDualPlanarUVs(THREE, extGeo, 0);
      group.add(new THREE.Mesh(mapped, mainMat));
    }

    return group;
  }

  function clearCurrentPillowModel() {
    if (!pillowPivot) return;
    while (pillowPivot.children.length > 0) {
      const obj = pillowPivot.children[0];
      pillowPivot.remove(obj);
      obj.traverse((child) => {
        if (child.geometry) child.geometry.dispose();
        if (child.material) {
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          mats.forEach((m) => {
            if (m.map) m.map.dispose();
            if (m.bumpMap) m.bumpMap.dispose();
            m.dispose();
          });
        }
      });
    }
  }

  function initWebGLScene(THREE) {
    const host = document.getElementById('qv-3d-canvas-host');
    if (!host) return false;

    if (!renderer) {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.outputEncoding = THREE.sRGBEncoding;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;

      scene = new THREE.Scene();

      camera = new THREE.PerspectiveCamera(36, 1, 0.1, 50);
      camera.position.set(0, 0.15, currCamZ);

      // 3-Point Luxury Studio Lighting
      const hemi = new THREE.HemisphereLight(0xfffcf8, 0xd8c8e8, 0.85);
      scene.add(hemi);

      const keyLight = new THREE.DirectionalLight(0xffffff, 1.05);
      keyLight.position.set(2.8, 3.6, 4.2);
      scene.add(keyLight);

      const rimLight = new THREE.DirectionalLight(0xe9d8fd, 0.55);
      rimLight.position.set(-3.4, 2.2, -2.8);
      scene.add(rimLight);

      const warmBounce = new THREE.DirectionalLight(0xf6e2b3, 0.42);
      warmBounce.position.set(1.5, -2.5, 2.2);
      scene.add(warmBounce);

      pillowPivot = new THREE.Group();
      scene.add(pillowPivot);

      // เงาฟุ้งนุ่มใต้หมอนในสตูดิโอ
      const shadowCanvas = document.createElement('canvas');
      shadowCanvas.width = 256;
      shadowCanvas.height = 256;
      const sctx = shadowCanvas.getContext('2d');
      const sgrad = sctx.createRadialGradient(128, 128, 12, 128, 128, 120);
      sgrad.addColorStop(0, 'rgba(36, 22, 54, 0.24)');
      sgrad.addColorStop(0.55, 'rgba(36, 22, 54, 0.08)');
      sgrad.addColorStop(1, 'rgba(36, 22, 54, 0)');
      sctx.fillStyle = sgrad;
      sctx.fillRect(0, 0, 256, 256);

      const shadowTex = new THREE.CanvasTexture(shadowCanvas);
      floorShadow = new THREE.Mesh(
        new THREE.PlaneGeometry(3.2, 1.8),
        new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
      );
      floorShadow.rotation.x = -Math.PI / 2;
      floorShadow.position.y = -1.32;
      scene.add(floorShadow);
    }

    host.innerHTML = '';
    host.appendChild(renderer.domElement);
    resizeRenderer();
    return true;
  }

  function resizeRenderer() {
    const host = document.getElementById('qv-3d-canvas-host');
    if (!host || !renderer || !camera) return;
    const rect = host.getBoundingClientRect();
    const w = Math.max(200, Math.round(rect.width));
    const h = Math.max(220, Math.round(rect.height));
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function startRenderLoop() {
    stopRenderLoop();
    const clockStart = performance.now();

    function frame(now) {
      const modal = document.getElementById('cloudy-3d-modal');
      if (!modal || modal.classList.contains('hidden') || viewMode !== '3d') {
        animFrameId = null;
        return;
      }

      if (!isDragging) {
        if (autoSpin) {
          targetRotY += 0.0055;
        }
        targetRotY += velY;
        targetRotX += velX;
        velX *= 0.92;
        velY *= 0.92;
      }

      targetRotX = Math.max(-Math.PI * 0.48, Math.min(Math.PI * 0.48, targetRotX));
      currRotX += (targetRotX - currRotX) * 0.14;
      currRotY += (targetRotY - currRotY) * 0.14;
      currCamZ += (targetCamZ - currCamZ) * 0.14;

      if (pillowPivot) {
        pillowPivot.rotation.order = 'YXZ';
        pillowPivot.rotation.y = currRotY;
        pillowPivot.rotation.x = currRotX;
        pillowPivot.position.y = Math.sin((now - clockStart) * 0.002) * 0.035;
      }

      if (camera) {
        camera.position.z = currCamZ;
      }

      if (renderer && scene && camera) {
        renderer.render(scene, camera);
      }

      animFrameId = requestAnimationFrame(frame);
    }

    animFrameId = requestAnimationFrame(frame);
  }

  function stopRenderLoop() {
    if (animFrameId !== null) {
      cancelAnimationFrame(animFrameId);
      animFrameId = null;
    }
  }

  function bindViewportInteractions(viewportEl) {
    if (!viewportEl || viewportEl.dataset.bound === '1') return;
    viewportEl.dataset.bound = '1';

    viewportEl.addEventListener('pointerdown', (e) => {
      if (viewMode !== '3d') return;
      viewportEl.setPointerCapture(e.pointerId);
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (activePointers.size === 1) {
        isDragging = true;
        prevPtrX = e.clientX;
        prevPtrY = e.clientY;
        velX = 0;
        velY = 0;
      }
      if (!userInteracted) {
        userInteracted = true;
        const hint = document.getElementById('qv-3d-hint');
        if (hint) hint.classList.add('opacity-70');
      }
    });

    viewportEl.addEventListener('pointermove', (e) => {
      if (viewMode !== '3d' || !activePointers.has(e.pointerId)) return;
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (activePointers.size === 2) {
        const pts = Array.from(activePointers.values());
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (lastPinchDist !== null) {
          const delta = (lastPinchDist - dist) * 0.01;
          targetCamZ = Math.max(1.85, Math.min(5.2, targetCamZ + delta));
        }
        lastPinchDist = dist;
        return;
      }

      if (!isDragging) return;
      const dx = e.clientX - prevPtrX;
      const dy = e.clientY - prevPtrY;
      prevPtrX = e.clientX;
      prevPtrY = e.clientY;

      velY = dx * 0.0085;
      velX = dy * 0.0065;
      targetRotY += velY;
      targetRotX += velX;
    });

    const releasePointer = (e) => {
      activePointers.delete(e.pointerId);
      if (activePointers.size < 2) lastPinchDist = null;
      if (activePointers.size === 0) isDragging = false;
    };

    viewportEl.addEventListener('pointerup', releasePointer);
    viewportEl.addEventListener('pointercancel', releasePointer);

    viewportEl.addEventListener(
      'wheel',
      (e) => {
        if (viewMode !== '3d') return;
        e.preventDefault();
        targetCamZ = Math.max(1.85, Math.min(5.2, targetCamZ + e.deltaY * 0.0022));
      },
      { passive: false }
    );

    window.addEventListener('resize', resizeRenderer);
  }

  function loadProductImage(src) {
    return new Promise((resolve) => {
      if (!src) {
        resolve(null);
        return;
      }
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  function ensureModalExists() {
    let modal = document.getElementById('cloudy-3d-modal');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'cloudy-3d-modal';
    modal.className =
      'fixed inset-0 z-50 hidden bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'c3d-name');

    modal.innerHTML = `
      <div class="luxury-card bg-white/95 rounded-[1.75rem] sm:rounded-[2rem] max-w-4xl w-full max-h-[92vh] overflow-y-auto shadow-2xl border border-amber-200/80 animate-fade-up my-auto">
        <div class="grid grid-cols-1 md:grid-cols-12">
          <!-- ซ้าย: เวทีหมุน 3 มิติ 360° + สลับดูรูปสตูดิโอ 2D -->
          <div class="md:col-span-7 relative flex flex-col justify-between min-h-[310px] sm:min-h-[410px] md:min-h-[470px] overflow-hidden md:rounded-l-[2rem] rounded-t-[1.75rem] md:rounded-tr-none border-b md:border-b-0 md:border-r border-amber-200/60"
            style="background: radial-gradient(circle at 50% 42%, #ffffff 0%, #f6eff9 58%, #ece2f4 100%);">

            <!-- แถบปุ่มด้านบนซ้าย-ขวาของเวที 3D -->
            <div class="relative z-20 flex flex-wrap items-center justify-between gap-2 p-3.5 sm:p-4 pointer-events-none">
              <div class="flex items-center gap-1.5 pointer-events-auto">
                <span id="c3d-discount" class="px-3 py-1 rounded-full bg-[#1B1128] text-amber-200 border border-amber-300/50 text-[11px] font-bold shadow-sm"></span>
                <span class="px-2.5 py-1 rounded-full bg-white/90 border border-amber-200/80 text-[#3D225C] text-[11px] font-bold shadow-2xs">360° View</span>
              </div>

              <button
                type="button"
                id="c3d-mode-toggle"
                class="pointer-events-auto px-3 py-1.5 rounded-full bg-white/92 hover:bg-white border border-amber-300/70 text-[#1B1424] text-[11px] font-semibold shadow-sm transition cursor-pointer"
              >
                สลับดูรูปภาพ 2D
              </button>
            </div>

            <!-- พื้นที่แคนวาส 3D WebGL (ลากหมุนได้ 360° และกางนิ้ว/Scroll เพื่อซูม) -->
            <div id="qv-3d-viewport" class="relative flex-1 w-full min-h-[220px] sm:min-h-[300px] cursor-grab active:cursor-grabbing touch-none select-none">
              <div id="qv-3d-canvas-host" class="w-full h-full"></div>

              <!-- รูปภาพสตูดิโอ 2D สำหรับสลับดูหรือ fallback -->
              <div id="qv-2d-fallback" class="hidden absolute inset-0 flex items-center justify-center p-6 bg-white/90">
                <img id="c3d-img-2d" src="" alt="" class="w-full h-56 sm:h-72 object-contain rounded-xl" />
              </div>

              <!-- แจ้งเตือนกำลังเตรียมโมเดล 3D -->
              <div id="qv-3d-loading" class="hidden absolute inset-0 flex flex-col items-center justify-center gap-2 bg-white/60 backdrop-blur-xs pointer-events-none">
                <span class="w-8 h-8 rounded-full border-3 border-amber-300 border-t-[#1B1128] animate-spin"></span>
                <span class="text-xs font-semibold text-[#3D225C]">กำลังขึ้นรูปโมเดลหมอน 3 มิติ...</span>
              </div>

              <!-- คำแนะนำการลาก -->
              <div id="qv-3d-hint" class="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-[#1B1128]/78 text-amber-50 text-[10px] sm:text-[11px] font-medium whitespace-nowrap backdrop-blur-xs transition-opacity">
                ลากเมาส์ / ปัดนิ้วหมุน 360° • เลื่อนลูกกลิ้งเพื่อซูม
              </div>
            </div>

            <!-- แถบควบคุมมุมมอง 360° และซูมด้านล่าง -->
            <div id="qv-3d-controls" class="relative z-20 flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-white/80 backdrop-blur-md border-t border-amber-200/50 text-[11px]">
              <div class="flex flex-wrap items-center gap-1">
                <button type="button" data-c3d-angle="front" class="px-2.5 py-1 rounded-lg bg-[#1B1128] text-amber-100 font-semibold cursor-pointer">ด้านหน้า</button>
                <button type="button" data-c3d-angle="side" class="px-2.5 py-1 rounded-lg bg-white hover:bg-[#FAF6EF] border border-amber-200/80 text-[#1B1424] font-semibold cursor-pointer">45°</button>
                <button type="button" data-c3d-angle="back" class="px-2.5 py-1 rounded-lg bg-white hover:bg-[#FAF6EF] border border-amber-200/80 text-[#1B1424] font-semibold cursor-pointer">ด้านหลัง 180°</button>
                <button type="button" id="c3d-autospin-btn" class="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-300/70 text-[#8B6420] font-semibold cursor-pointer">หมุน: เปิด</button>
              </div>

              <div class="flex items-center gap-1">
                <button type="button" id="c3d-zoom-out" aria-label="ซูมออก" class="w-7 h-7 rounded-lg bg-white hover:bg-[#FAF6EF] border border-amber-200/80 text-[#1B1424] font-bold cursor-pointer">−</button>
                <button type="button" id="c3d-zoom-in" aria-label="ซูมเข้า" class="w-7 h-7 rounded-lg bg-white hover:bg-[#FAF6EF] border border-amber-200/80 text-[#1B1424] font-bold cursor-pointer">+</button>
                <button type="button" id="c3d-reset-btn" class="px-2.5 h-7 rounded-lg bg-white hover:bg-[#FAF6EF] border border-amber-200/80 text-[#3D225C] font-semibold cursor-pointer">รีเซ็ต</button>
              </div>
            </div>
          </div>

          <!-- ขวา: รายละเอียดสินค้า ราคา สต็อก และปุ่มเพิ่มลงตะกร้า -->
          <div class="md:col-span-5 p-5 sm:p-6 flex flex-col justify-between space-y-4">
            <div>
              <div class="flex items-start justify-between gap-2">
                <span id="c3d-cat" class="px-3 py-1 rounded-full bg-[#FAF6EF] border border-amber-200/80 text-[#3D225C] text-xs font-semibold"></span>
                <button type="button" onclick="closeQuickView()" aria-label="ปิดหน้าต่าง" class="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold flex items-center justify-center cursor-pointer">✕</button>
              </div>
              <h2 id="c3d-name" class="text-xl font-bold text-[#1B1424] mt-3 leading-snug"></h2>
              <p id="c3d-color" class="text-xs text-[#7A2946] font-medium mt-1"></p>
              <p id="c3d-rating" class="text-xs text-amber-500 font-semibold mt-1"></p>
              <p id="c3d-desc" class="text-xs sm:text-sm text-slate-600 mt-3 leading-relaxed"></p>

              <div class="mt-4 flex flex-wrap gap-1.5 text-[11px] font-medium text-[#3D225C]">
                <span class="px-2.5 py-1 rounded-full bg-[#FAF6EF] border border-amber-200/70">หมุนชม 360° ได้จริง</span>
                <span class="px-2.5 py-1 rounded-full bg-[#FAF6EF] border border-amber-200/70">กันไรฝุ่น 100%</span>
                <span class="px-2.5 py-1 rounded-full bg-[#FAF6EF] border border-amber-200/70">รับประกัน 14 วัน</span>
              </div>
            </div>

            <div class="pt-4 border-t border-amber-100 space-y-3">
              <div class="flex items-baseline justify-between">
                <div>
                  <span id="c3d-oldprice" class="text-xs text-slate-400 line-through mr-1.5"></span>
                  <span id="c3d-price" class="font-num-luxury text-2xl font-extrabold text-[#241636]"></span>
                </div>
                <span id="c3d-stock" class="text-xs font-semibold text-emerald-600"></span>
              </div>

              <div class="flex items-center gap-2.5">
                <div class="flex items-center gap-2 bg-[#FAF6EF] px-3 py-2 rounded-2xl border border-amber-200/70">
                  <button type="button" onclick="changeModalQty(-1)" class="w-6 h-6 rounded-lg bg-white text-[#1B1424] font-bold cursor-pointer">-</button>
                  <span id="c3d-qty" class="font-num-luxury w-6 text-center text-sm font-bold">1</span>
                  <button type="button" onclick="changeModalQty(1)" class="w-6 h-6 rounded-lg bg-white text-[#1B1424] font-bold cursor-pointer">+</button>
                </div>
                <button
                  type="button"
                  id="c3d-add-btn"
                  class="luxury-btn-primary flex-grow py-3 rounded-2xl text-white font-semibold text-sm transition cursor-pointer"
                >
                  เพิ่มลงตะกร้า ✨
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    modal.addEventListener('click', (e) => {
      if (e.target === modal) window.closeQuickView();
    });

    document.getElementById('c3d-mode-toggle').addEventListener('click', () => {
      setViewMode(viewMode === '3d' ? '2d' : '3d');
    });

    document.getElementById('c3d-autospin-btn').addEventListener('click', () => {
      autoSpin = !autoSpin;
      document.getElementById('c3d-autospin-btn').textContent = autoSpin ? 'หมุน: เปิด' : 'หมุน: ปิด';
    });

    document.getElementById('c3d-zoom-in').addEventListener('click', () => {
      targetCamZ = Math.max(1.85, targetCamZ - 0.35);
    });

    document.getElementById('c3d-zoom-out').addEventListener('click', () => {
      targetCamZ = Math.min(5.2, targetCamZ + 0.35);
    });

    document.getElementById('c3d-reset-btn').addEventListener('click', () => {
      resetCameraToDefault();
    });

    modal.querySelectorAll('[data-c3d-angle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        autoSpin = false;
        document.getElementById('c3d-autospin-btn').textContent = 'หมุน: ปิด';
        const ang = btn.getAttribute('data-c3d-angle');
        if (ang === 'front') {
          targetRotX = 0.08;
          targetRotY = 0;
        } else if (ang === 'side') {
          targetRotX = 0.22;
          targetRotY = Math.PI * 0.28;
        } else if (ang === 'back') {
          targetRotX = 0.1;
          targetRotY = Math.PI;
        }
      });
    });

    bindViewportInteractions(document.getElementById('qv-3d-viewport'));
    return modal;
  }

  function resetCameraToDefault() {
    if (!currentProduct) return;
    const s = currentProduct.shape;
    if (s === 'neck') targetRotX = 0.55;
    else if (s === 'pillow' || s === 'blanket') targetRotX = 0.38;
    else targetRotX = 0.14;
    targetRotY = -0.32;
    targetCamZ = 3.35;
    velX = 0;
    velY = 0;
  }

  function setViewMode(mode) {
    viewMode = mode;
    const fallbackEl = document.getElementById('qv-2d-fallback');
    const toggleBtn = document.getElementById('c3d-mode-toggle');
    const controlsEl = document.getElementById('qv-3d-controls');
    const hintEl = document.getElementById('qv-3d-hint');

    if (mode === '2d') {
      stopRenderLoop();
      if (fallbackEl) fallbackEl.classList.remove('hidden');
      if (controlsEl) controlsEl.classList.add('opacity-40', 'pointer-events-none');
      if (hintEl) hintEl.classList.add('hidden');
      if (toggleBtn) toggleBtn.textContent = 'กลับสู่โหมด 3D 360°';
    } else {
      if (fallbackEl) fallbackEl.classList.add('hidden');
      if (controlsEl) controlsEl.classList.remove('opacity-40', 'pointer-events-none');
      if (hintEl) hintEl.classList.remove('hidden');
      if (toggleBtn) toggleBtn.textContent = 'สลับดูรูปภาพ 2D';
      resizeRenderer();
      startRenderLoop();
    }
  }

  window.openQuickView = async function (productId) {
    const prod = window.findCloudyProduct ? window.findCloudyProduct(productId) : null;
    if (!prod) return;

    currentProduct = prod;
    currentQty = 1;
    autoSpin = true;
    ensureModalExists();

    const discountPct = Math.round(((prod.oldPrice - prod.price) / prod.oldPrice) * 100);
    const stock = window.CloudyApp ? CloudyApp.getAvailableStock(prod.id, prod.stock) : prod.stock;
    const thumb = window.getPillowThumbnailUrl ? window.getPillowThumbnailUrl(prod) : prod.image;

    document.getElementById('c3d-img-2d').src = thumb;
    document.getElementById('c3d-img-2d').alt = prod.name;
    document.getElementById('c3d-discount').textContent = `ประหยัด ${discountPct}%`;
    document.getElementById('c3d-cat').textContent = prod.categoryTitle;
    document.getElementById('c3d-name').textContent = prod.name;
    document.getElementById('c3d-color').textContent = prod.colorName;
    document.getElementById('c3d-rating').textContent = `★ ${prod.rating}`;
    document.getElementById('c3d-desc').textContent = prod.desc;
    document.getElementById('c3d-oldprice').textContent = `฿${prod.oldPrice.toLocaleString()}`;
    document.getElementById('c3d-price').textContent = `฿${prod.price.toLocaleString()}`;
    document.getElementById('c3d-stock').textContent = stock > 0 ? `📦 คงเหลือ ${stock} ชิ้น` : '❌ สินค้าหมด';
    document.getElementById('c3d-qty').textContent = '1';
    document.getElementById('c3d-autospin-btn').textContent = 'หมุน: เปิด';

    const addBtn = document.getElementById('c3d-add-btn');
    addBtn.disabled = stock <= 0;
    addBtn.textContent = stock <= 0 ? 'สินค้าหมดชั่วคราว' : 'เพิ่มลงตะกร้า ✨';
    addBtn.onclick = function () {
      if (window.addToCart && window.addToCart(prod.id, currentQty)) {
        window.closeQuickView();
      }
    };

    const modal = document.getElementById('cloudy-3d-modal');
    modal.classList.remove('hidden');

    const loadingEl = document.getElementById('qv-3d-loading');
    if (loadingEl) loadingEl.classList.remove('hidden');
    setViewMode('3d');
    resetCameraToDefault();
    currRotX = targetRotX;
    currRotY = targetRotY;
    currCamZ = targetCamZ;

    try {
      const [THREE, loadedImg] = await Promise.all([loadThreeLibrary(), loadProductImage(thumb)]);
      // ป้องกันกรณีผู้ใช้ปิด modal หรือคลิกรุ่นอื่นไปแล้วระหว่างโหลด
      if (!currentProduct || currentProduct.id !== prod.id || modal.classList.contains('hidden')) return;

      const ok = initWebGLScene(THREE);
      if (!ok) throw new Error('WebGL init failed');

      clearCurrentPillowModel();
      const atlasTex = buildDualAtlasTexture(THREE, prod, loadedImg);
      const modelGroup = buildPillow3DGroup(THREE, prod, atlasTex);
      pillowPivot.add(modelGroup);

      if (loadingEl) loadingEl.classList.add('hidden');
      resizeRenderer();
      startRenderLoop();
    } catch (err) {
      if (loadingEl) loadingEl.classList.add('hidden');
      setViewMode('2d');
    }
  };

  window.closeQuickView = function () {
    const modal = document.getElementById('cloudy-3d-modal');
    if (modal) modal.classList.add('hidden');
    stopRenderLoop();
  };

  window.changeModalQty = function (delta) {
    currentQty = Math.max(1, Math.min(20, currentQty + delta));
    const qtyEl = document.getElementById('c3d-qty');
    if (qtyEl) qtyEl.textContent = String(currentQty);
  };

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const modal = document.getElementById('cloudy-3d-modal');
      if (modal && !modal.classList.contains('hidden')) {
        window.closeQuickView();
      }
    }
  });
})();
