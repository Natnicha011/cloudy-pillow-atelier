// Cloudy Pillow Atelier — Flagship 360° 3D Pillow Engine (WebGL / Three.js)
// - Distance-Field Silhouette Relief Sculpting: ปั้นทรง 3D ตรงตามโครงร่างรูปถ่ายจริงระดับพิกเซล (สำหรับหมอนอิง + หมอนตุ๊กตาทั้งหมด)
// - Sculpted 3D Ergonomic Meshes: ทรงหมอนหนุนโรงแรม ทรงตัวยูรองคอ ทรงกระบอกหมอนข้าง และหมอนผ้าห่มมีซิปดาวทอง + ผ้าห่มพับ
// - PBR MeshPhysicalMaterial (Velvet/Minky Fabric Sheen + Bump Map + Procedural Studio Softbox Environment)

(function () {
  const THREE_CDN = 'https://cdn.jsdelivr.net/npm/three@0.146.0/build/three.min.js';

  let threeLoadPromise = null;
  let renderer = null;
  let scene = null;
  let camera = null;
  let envMapTex = null;
  let pillowPivot = null;
  let floorShadow = null;
  let lightsRef = {};
  let animFrameId = null;
  let viewportObserver = null;

  let currentProduct = null;
  let currentQty = 1;
  let viewMode = '3d';
  let autoSpin = true;
  let lightMood = 'studio'; // 'studio' | 'warm' | 'evening'
  let userInteracted = false;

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
  const activePointers = new Map();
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

  function drawFabricPattern(ctx, x, y, w, h, prod) {
    const base = prod.baseColor || '#EDE4D7';
    const isVelvet = prod.pattern === 'velvet' || prod.pattern === 'fluffy';
    const grad = ctx.createRadialGradient(x + w * 0.45, y + h * 0.42, w * 0.08, x + w * 0.5, y + h * 0.5, w * 0.72);
    grad.addColorStop(0, shiftHex(base, 14));
    grad.addColorStop(0.65, base);
    grad.addColorStop(1, shiftHex(base, -18));
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, w, h);

    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();

    if (isVelvet) {
      for (let i = 0; i < 480; i++) {
        const px = x + ((i * 73) % w);
        const py = y + ((i * 137) % h);
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.09)' : 'rgba(27,17,40,0.05)';
        ctx.fillRect(px, py, 3, 2);
      }
    } else {
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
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

    drawBackSeamOverlay(ctx, x, y, w, h, prod);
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
        const shade = isPlush ? 92 + Math.round(frac * 80) : 112 + Math.round(frac * 34);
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

  // ลบฉากหลังสีขาวรอบรูปหมอนจริงด้วย Border Flood Fill เพื่อนำไปขึ้นรูปและคำนวณ Silhouette 3 มิติ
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
        return r > 245 && g > 245 && b > 245 && (maxC - minC) < 12;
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
          const avg = (data[idx4] + data[idx4 + 1] + data[idx4 + 2]) / 3;
          const sat = Math.max(data[idx4], data[idx4 + 1], data[idx4 + 2]) - Math.min(data[idx4], data[idx4 + 1], data[idx4 + 2]);
          if (avg < 228 || sat > 12 || py < ch * 0.85) {
            if (px < minX) minX = px;
            if (px > maxX) maxX = px;
            if (py < minY) minY = py;
            if (py > maxY) maxY = py;
            count++;
          } else {
            data[idx4 + 3] = 0;
          }
        }
      }

      ctx.putImageData(imgData, 0, 0);

      if (count < cw * ch * 0.04) {
        return { canvas: work, minX: 0, minY: 0, cropW: cw, cropH: ch, cw, ch, cleanOk: false };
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

  function buildDualAtlasTexture(THREE, prod, cutoutInfo, imgEl) {
    const atlas = document.createElement('canvas');
    atlas.width = 1536;
    atlas.height = 768;
    const ctx = atlas.getContext('2d');

    const halfW = 768;
    const fullH = 768;

    drawFabricPattern(ctx, 0, 0, halfW, fullH, prod);
    drawFabricPattern(ctx, halfW, 0, halfW, fullH, prod);

    if (imgEl && cutoutInfo) {
      const isSwatchedWrap =
        prod.shape === 'neck' ||
        prod.shape === 'pillow' ||
        prod.shape === 'blanket' ||
        prod.shape === 'bolster';

      if (isSwatchedWrap) {
        const sx = Math.round(cutoutInfo.minX + cutoutInfo.cropW * 0.22);
        const sy = Math.round(cutoutInfo.minY + cutoutInfo.cropH * 0.16);
        const sw = Math.max(20, Math.round(cutoutInfo.cropW * 0.56));
        const sh = Math.max(20, Math.round(cutoutInfo.cropH * 0.42));

        const tile = document.createElement('canvas');
        tile.width = 512;
        tile.height = 512;
        const tctx = tile.getContext('2d');
        tctx.drawImage(cutoutInfo.canvas, sx, sy, sw, sh, 0, 0, 256, 256);
        tctx.save();
        tctx.translate(512, 0);
        tctx.scale(-1, 1);
        tctx.drawImage(cutoutInfo.canvas, sx, sy, sw, sh, 0, 0, 256, 256);
        tctx.restore();
        tctx.save();
        tctx.translate(0, 512);
        tctx.scale(1, -1);
        tctx.drawImage(tile, 0, 0, 512, 256, 0, 0, 512, 256);
        tctx.restore();

        ctx.save();
        ctx.globalAlpha = 0.96;
        ctx.drawImage(tile, 0, 0, halfW, fullH);
        ctx.globalAlpha = 0.86;
        ctx.drawImage(tile, halfW, 0, halfW, fullH);
        ctx.restore();

        drawBackSeamOverlay(ctx, halfW, 0, halfW, fullH, prod);
      } else {
        // ด้านหน้า: วาดหมอนที่ตัดพื้นหลังแล้วลงเต็มกรอบ UV (พิกเซลขอบนอกใช้สีผ้าพื้นเพื่อปิดรอยต่อขอบโค้ง)
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, halfW, fullH);
        ctx.clip();
        ctx.fillStyle = prod.baseColor || '#EDE4D7';
        ctx.fillRect(0, 0, halfW, fullH);
        ctx.drawImage(
          cutoutInfo.canvas,
          cutoutInfo.minX,
          cutoutInfo.minY,
          cutoutInfo.cropW,
          cutoutInfo.cropH,
          12,
          12,
          halfW - 24,
          fullH - 24
        );
        ctx.restore();
      }
    }

    const texture = new THREE.CanvasTexture(atlas);
    texture.encoding = THREE.sRGBEncoding;
    texture.anisotropy = 8;
    return texture;
  }

  // ปั้น Geometry 3 มิติตรงตาม Silhouette จริงของภาพถ่าย (Distance Transform Relief + Seam Rim Bridging)
  function buildSilhouetteReliefGeo(THREE, cutoutInfo, depthHalf) {
    const G = 104;
    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = G;
    maskCanvas.height = G;
    const mctx = maskCanvas.getContext('2d');
    mctx.clearRect(0, 0, G, G);
    mctx.drawImage(
      cutoutInfo.canvas,
      cutoutInfo.minX,
      cutoutInfo.minY,
      cutoutInfo.cropW,
      cutoutInfo.cropH,
      2,
      2,
      G - 4,
      G - 4
    );

    const data = mctx.getImageData(0, 0, G, G).data;
    const mask = new Uint8Array(G * G);
    let insideCount = 0;
    for (let i = 0; i < G * G; i++) {
      if (data[i * 4 + 3] > 80) {
        mask[i] = 1;
        insideCount++;
      }
    }
    if (insideCount < G * G * 0.08) return null;

    // 2-Pass Chamfer Distance Transform จากขอบเข้าไปด้านในตัวหมอน
    const dist = new Float32Array(G * G);
    for (let i = 0; i < G * G; i++) dist[i] = mask[i] ? 9999 : 0;

    for (let y = 1; y < G - 1; y++) {
      for (let x = 1; x < G - 1; x++) {
        const idx = y * G + x;
        if (!mask[idx]) continue;
        let d = dist[idx];
        d = Math.min(d, dist[idx - 1] + 1);
        d = Math.min(d, dist[idx - G] + 1);
        d = Math.min(d, dist[idx - G - 1] + 1.414);
        d = Math.min(d, dist[idx - G + 1] + 1.414);
        dist[idx] = d;
      }
    }
    for (let y = G - 2; y >= 1; y--) {
      for (let x = G - 2; x >= 1; x--) {
        const idx = y * G + x;
        if (!mask[idx]) continue;
        let d = dist[idx];
        d = Math.min(d, dist[idx + 1] + 1);
        d = Math.min(d, dist[idx + G] + 1);
        d = Math.min(d, dist[idx + G + 1] + 1.414);
        d = Math.min(d, dist[idx + G - 1] + 1.414);
        dist[idx] = d;
      }
    }

    // เกลี่ยผิวความหนาให้นุ่มนวลเหมือนยัดใยไมโครเจลฟูแน่น (2 รอบ)
    let smooth = new Float32Array(dist);
    for (let pass = 0; pass < 2; pass++) {
      const next = new Float32Array(smooth);
      for (let y = 1; y < G - 1; y++) {
        for (let x = 1; x < G - 1; x++) {
          const idx = y * G + x;
          if (!mask[idx]) continue;
          const sum =
            smooth[idx - G - 1] + smooth[idx - G] + smooth[idx - G + 1] +
            smooth[idx - 1] + smooth[idx] * 2 + smooth[idx + 1] +
            smooth[idx + G - 1] + smooth[idx + G] + smooth[idx + G + 1];
          next[idx] = sum / 10;
        }
      }
      smooth = next;
    }

    let maxD = 1;
    for (let i = 0; i < G * G; i++) {
      if (smooth[i] > maxD && smooth[i] < 9000) maxD = smooth[i];
    }

    const aspect = cutoutInfo.cropW / cutoutInfo.cropH;
    const scaleBase = 2.15;
    const meshW = aspect >= 1 ? scaleBase : scaleBase * aspect;
    const meshH = aspect >= 1 ? scaleBase / aspect : scaleBase;
    const halfD = depthHalf || 0.42;

    const zVal = new Float32Array(G * G);
    for (let i = 0; i < G * G; i++) {
      if (!mask[i]) continue;
      const dn = Math.max(0, Math.min(1, smooth[i] / maxD));
      zVal[i] = halfD * (0.14 + 0.86 * Math.pow(Math.sin(dn * Math.PI * 0.5), 0.72));
    }

    const gxToX = (gx) => ((gx - 2) / (G - 4) - 0.5) * meshW;
    const gyToY = (gy) => (0.5 - (gy - 2) / (G - 4)) * meshH;
    const gxToFrontU = (gx) => 0.015 + ((gx - 2) / (G - 4)) * 0.47;
    const gxToBackU = (gx) => 0.515 + (1 - (gx - 2) / (G - 4)) * 0.47;
    const gyToV = (gy) => 0.02 + (1 - (gy - 2) / (G - 4)) * 0.96;

    const positions = [];
    const uvs = [];
    const edgeSet = new Set();
    const edgePairs = [];

    function pushFrontTri(a, b, c) {
      const pts = [a, b, c];
      for (let i = 0; i < 3; i++) {
        const gx = pts[i] % G;
        const gy = (pts[i] - gx) / G;
        positions.push(gxToX(gx), gyToY(gy), zVal[pts[i]]);
        uvs.push(gxToFrontU(gx), gyToV(gy));
      }
      const edges = [[a, b], [b, c], [c, a]];
      edges.forEach(([e0, e1]) => {
        edgeSet.add(`${e0}_${e1}`);
        edgePairs.push([e0, e1]);
      });
    }

    function pushBackTri(a, b, c) {
      const pts = [a, c, b];
      for (let i = 0; i < 3; i++) {
        const gx = pts[i] % G;
        const gy = (pts[i] - gx) / G;
        positions.push(gxToX(gx), gyToY(gy), -zVal[pts[i]]);
        uvs.push(gxToBackU(gx), gyToV(gy));
      }
    }

    for (let y = 0; y < G - 1; y++) {
      for (let x = 0; x < G - 1; x++) {
        const p00 = y * G + x;
        const p10 = p00 + 1;
        const p01 = p00 + G;
        const p11 = p01 + 1;

        if (mask[p00] && mask[p01] && mask[p11]) {
          pushFrontTri(p00, p01, p11);
          pushBackTri(p00, p01, p11);
        }
        if (mask[p00] && mask[p11] && mask[p10]) {
          pushFrontTri(p00, p11, p10);
          pushBackTri(p00, p11, p10);
        }
      }
    }

    // เย็บผนังขอบข้างเชื่อมระหว่าง Front กับ Back ให้ปิดสนิท 360° ไม่มีช่องโหว่
    for (let i = 0; i < edgePairs.length; i++) {
      const [e0, e1] = edgePairs[i];
      if (!edgeSet.has(`${e1}_${e0}`)) {
        const x0 = gxToX(e0 % G);
        const y0 = gyToY((e0 - (e0 % G)) / G);
        const z0 = zVal[e0];
        const x1 = gxToX(e1 % G);
        const y1 = gyToY((e1 - (e1 % G)) / G);
        const z1 = zVal[e1];

        positions.push(x0, y0, z0, x0, y0, -z0, x1, y1, -z1);
        uvs.push(0.56, 0.5, 0.56, 0.5, 0.56, 0.5);

        positions.push(x0, y0, z0, x1, y1, -z1, x1, y1, z1);
        uvs.push(0.56, 0.5, 0.56, 0.5, 0.56, 0.5);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.computeVertexNormals();
    return geo;
  }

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

      const edgeCorner = Math.pow(Math.abs(nx), 4) * Math.pow(Math.abs(ny), 4);
      x *= 1 + cornerPull * edgeCorner;
      y *= 1 + cornerPull * edgeCorner;
      z = nz * halfD * belly;

      pos.setXYZ(i, x, y, z);
    }
    return geo;
  }

  function buildPillow3DGroup(THREE, prod, atlasTex, cutoutInfo) {
    const group = new THREE.Group();
    const isPlush = prod.pattern === 'fluffy' || prod.pattern === 'velvet';
    const bumpTex = createMicroBumpTexture(THREE, isPlush);

    const mainMat = new THREE.MeshPhysicalMaterial({
      map: atlasTex,
      bumpMap: bumpTex,
      bumpScale: isPlush ? 0.025 : 0.012,
      roughness: isPlush ? 0.86 : 0.74,
      metalness: 0.02,
      sheen: isPlush ? 0.95 : 0.45,
      sheenRoughness: isPlush ? 0.58 : 0.72,
      sheenColor: new THREE.Color('#FFF6EC'),
      envMapIntensity: 0.55
    });

    const pipingMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(prod.pipingColor || '#D9CBB6'),
      roughness: 0.58,
      metalness: 0.06
    });

    const goldMetalMat = new THREE.MeshStandardMaterial({
      color: 0xd4af37,
      roughness: 0.22,
      metalness: 0.85
    });

    const shape = prod.shape || 'square';

    if (shape === 'pillow') {
      const pilGeo = applyDualPlanarUVs(THREE, createPillowBoxMesh(THREE, 2.38, 1.48, 0.70, 0.95, 0.07), 0);
      group.add(new THREE.Mesh(pilGeo, mainMat));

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
      group.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 96, 0.028, 10, true), pipingMat));
      targetRotX = 0.42;
      currRotX = 0.42;
    } else if (shape === 'bolster') {
      const cylGeo = new THREE.CylinderGeometry(0.47, 0.47, 2.28, 52, 24, false);
      cylGeo.rotateZ(Math.PI / 2);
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
      group.add(new THREE.Mesh(applyDualPlanarUVs(THREE, cylGeo, 0), mainMat));

      const ringL = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.028, 12, 48), pipingMat);
      ringL.rotation.y = Math.PI / 2;
      ringL.position.x = -0.98;
      const ringR = ringL.clone();
      ringR.position.x = 0.98;
      group.add(ringL, ringR);
    } else if (shape === 'neck') {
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

      group.add(new THREE.Mesh(applyDualPlanarUVs(THREE, uTube, 0), mainMat));
      group.add(new THREE.Mesh(applyDualPlanarUVs(THREE, capL, 0), mainMat));
      group.add(new THREE.Mesh(applyDualPlanarUVs(THREE, capR, 0), mainMat));

      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 0.08), pipingMat);
      strap.position.set(0, -0.76, 0.14);
      const snap = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.09, 16), goldMetalMat);
      snap.rotation.x = Math.PI / 2;
      snap.position.set(0, -0.76, 0.15);
      group.add(strap, snap);

      targetRotX = 0.55;
      currRotX = 0.55;
    } else if (shape === 'blanket') {
      const cushGeo = applyDualPlanarUVs(THREE, createPillowBoxMesh(THREE, 1.92, 1.82, 0.64, 1.0, 0.05), 0);
      const cushMesh = new THREE.Mesh(cushGeo, mainMat);
      cushMesh.position.y = 0.18;
      group.add(cushMesh);

      const zipTrack = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.045, 0.08), goldMetalMat);
      zipTrack.position.set(0, -0.58, 0.24);
      const zipPull = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.03, 5), goldMetalMat);
      zipPull.rotation.x = Math.PI / 2;
      zipPull.position.set(-0.34, -0.68, 0.30);
      group.add(zipTrack, zipPull);

      const blanketFoldGeo = applyDualPlanarUVs(THREE, createPillowBoxMesh(THREE, 1.56, 0.48, 0.82, 0.65, 0.04), 0);
      const blanketFold = new THREE.Mesh(blanketFoldGeo, mainMat);
      blanketFold.position.set(0.08, -0.72, 0.22);
      group.add(blanketFold);

      targetRotX = 0.38;
      currRotX = 0.38;
    } else {
      const depthVal = shape.startsWith('plush') ? 0.46 : 0.38;
      const reliefGeo = cutoutInfo && cutoutInfo.cleanOk ? buildSilhouetteReliefGeo(THREE, cutoutInfo, depthVal) : null;
      if (reliefGeo) {
        group.add(new THREE.Mesh(reliefGeo, mainMat));
      } else {
        const fallbackGeo =
          shape === 'round'
            ? applyDualPlanarUVs(THREE, new THREE.SphereGeometry(1.04, 48, 36).scale(1, 1, 0.42), 0)
            : applyDualPlanarUVs(THREE, createPillowBoxMesh(THREE, 2.02, 2.02, 0.72, 1.05, 0.06), 0);
        group.add(new THREE.Mesh(fallbackGeo, mainMat));
      }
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

  function buildStudioEnvironment(THREE, ren) {
    if (envMapTex) return envMapTex;
    try {
      const pmrem = new THREE.PMREMGenerator(ren);
      const envScene = new THREE.Scene();
      envScene.background = new THREE.Color(0xf6effa);

      const box1 = new THREE.Mesh(
        new THREE.PlaneGeometry(8, 6),
        new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide })
      );
      box1.position.set(0, 5, 2);
      box1.rotation.x = Math.PI / 2;

      const box2 = new THREE.Mesh(
        new THREE.PlaneGeometry(8, 6),
        new THREE.MeshBasicMaterial({ color: 0xffe8c8, side: THREE.DoubleSide })
      );
      box2.position.set(5, 1, -2);
      box2.rotation.y = -Math.PI / 2;

      envScene.add(box1, box2);
      envMapTex = pmrem.fromScene(envScene, 0.04).texture;
      pmrem.dispose();
    } catch (e) {
      envMapTex = null;
    }
    return envMapTex;
  }

  function applyLightingMood(mood) {
    lightMood = mood;
    const viewport = document.getElementById('qv-3d-viewport-wrap');
    if (viewport) {
      if (mood === 'warm') {
        viewport.style.background = 'radial-gradient(circle at 50% 42%, #FFFDF8 0%, #FBF0E1 58%, #EFE0CE 100%)';
      } else if (mood === 'evening') {
        viewport.style.background = 'radial-gradient(circle at 50% 42%, #3A2554 0%, #241636 58%, #160D22 100%)';
      } else {
        viewport.style.background = 'radial-gradient(circle at 50% 42%, #ffffff 0%, #f6eff9 58%, #ece2f4 100%)';
      }
    }

    if (lightsRef.hemi && lightsRef.key && lightsRef.rim) {
      if (mood === 'warm') {
        lightsRef.hemi.color.setHex(0xfff5e4);
        lightsRef.hemi.groundColor.setHex(0xdcbba0);
        lightsRef.hemi.intensity = 0.85;
        lightsRef.key.color.setHex(0xffdfba);
        lightsRef.key.intensity = 1.05;
        lightsRef.rim.color.setHex(0xf3d1dc);
      } else if (mood === 'evening') {
        lightsRef.hemi.color.setHex(0xd8c8ff);
        lightsRef.hemi.groundColor.setHex(0x2e1e44);
        lightsRef.hemi.intensity = 0.72;
        lightsRef.key.color.setHex(0xfff3dd);
        lightsRef.key.intensity = 0.95;
        lightsRef.rim.color.setHex(0xc084fc);
      } else {
        lightsRef.hemi.color.setHex(0xfffcf8);
        lightsRef.hemi.groundColor.setHex(0xd8c8e8);
        lightsRef.hemi.intensity = 0.88;
        lightsRef.key.color.setHex(0xffffff);
        lightsRef.key.intensity = 1.02;
        lightsRef.rim.color.setHex(0xe9d8fd);
      }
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
      const envTex = buildStudioEnvironment(THREE, renderer);
      if (envTex) scene.environment = envTex;

      camera = new THREE.PerspectiveCamera(36, 1, 0.1, 50);
      camera.position.set(0, 0.15, currCamZ);

      const hemi = new THREE.HemisphereLight(0xfffcf8, 0xd8c8e8, 0.88);
      const keyLight = new THREE.DirectionalLight(0xffffff, 1.02);
      keyLight.position.set(2.8, 3.6, 4.2);
      const rimLight = new THREE.DirectionalLight(0xe9d8fd, 0.6);
      rimLight.position.set(-3.4, 2.2, -2.8);
      const warmBounce = new THREE.DirectionalLight(0xf6e2b3, 0.42);
      warmBounce.position.set(1.5, -2.5, 2.2);

      scene.add(hemi, keyLight, rimLight, warmBounce);
      lightsRef = { hemi, key: keyLight, rim: rimLight, bounce: warmBounce };

      pillowPivot = new THREE.Group();
      scene.add(pillowPivot);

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
    applyLightingMood(lightMood);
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

      const degBadge = document.getElementById('c3d-deg-badge');
      if (degBadge) {
        const deg = (((Math.round((currRotY * 180) / Math.PI) % 360) + 360) % 360);
        degBadge.textContent = `${deg}°`;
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

    if (window.ResizeObserver && !viewportObserver) {
      viewportObserver = new ResizeObserver(() => resizeRenderer());
      viewportObserver.observe(viewportEl);
    } else {
      window.addEventListener('resize', resizeRenderer);
    }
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

  const normalized2DStudioCache = new Map();

  function normalize2DStudioWhiteDataUrl(img) {
    if (!img || !img.naturalWidth || !img.naturalHeight) return null;
    if (normalized2DStudioCache.has(img.src)) {
      return normalized2DStudioCache.get(img.src);
    }

    try {
      const w = img.naturalWidth;
      const h = img.naturalHeight;
      const scale = Math.min(1, 760 / Math.max(w, h));
      const cw = Math.max(32, Math.round(w * scale));
      const ch = Math.max(32, Math.round(h * scale));

      const c = document.createElement('canvas');
      c.width = cw;
      c.height = ch;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, cw, ch);

      const imgData = ctx.getImageData(0, 0, cw, ch);
      const d = imgData.data;

      const samplePx = (px, py) => {
        const idx = (Math.min(ch - 1, Math.max(0, py)) * cw + Math.min(cw - 1, Math.max(0, px))) * 4;
        return [d[idx], d[idx + 1], d[idx + 2]];
      };

      const corners = [
        samplePx(2, 2),
        samplePx(cw - 3, 2),
        samplePx(2, ch - 3),
        samplePx(cw - 3, ch - 3),
      ];
      const minCornerCh = Math.min(...corners.map(([r, g, b]) => Math.min(r, g, b)));

      // ถ้ารูปพื้นหลังเป็นสีขาวบริสุทธิ์ (#FFFFFF) อยู่แล้ว ไม่ต้องแปลงซ้ำ
      if (minCornerCh >= 253) {
        normalized2DStudioCache.set(img.src, null);
        return null;
      }

      // ปรับสมดุลจุดขาวสตูดิโอ (Smooth White-Point) + เฟดขอบภาพให้เป็นสีขาว #FFFFFF อย่างกลมกลืน
      // ไม่ใช้ flood-fill แบบแข็ง เพื่อไม่ให้กัดขอบหมอนสีขาว (เช่น หมอนหนุนขาว / หมอนผ้าห่มขาว)
      const cornerMins = corners.map(([r, g, b]) => Math.min(r, g, b));
      const whitePt = Math.max(234, Math.min(251, Math.min(...cornerMins) - 1));
      const lowKnee = Math.max(198, whitePt - 34);
      const marginX = Math.max(12, Math.round(cw * 0.14));
      const marginY = Math.max(12, Math.round(ch * 0.14));

      for (let y = 0; y < ch; y++) {
        const dy = Math.min(y, ch - 1 - y);
        const ty = dy < marginY ? dy / marginY : 1;
        for (let x = 0; x < cw; x++) {
          const dx = Math.min(x, cw - 1 - x);
          const tx = dx < marginX ? dx / marginX : 1;
          const idx = (y * cw + x) * 4;
          const r = d[idx];
          const g = d[idx + 1];
          const b = d[idx + 2];
          const minCh = Math.min(r, g, b);
          const maxCh = Math.max(r, g, b);
          const sat = maxCh - minCh;
          if (sat > 22) continue;

          const neutralW = 1 - Math.min(1, sat / 22);
          let fade = 0;

          if (minCh > lowKnee) {
            const tLum = Math.min(1, (minCh - lowKnee) / Math.max(1, whitePt - lowKnee));
            const smoothLum = tLum * tLum * (3 - 2 * tLum);
            fade = smoothLum * neutralW;
          }

          if ((tx < 1 || ty < 1) && minCh >= 182) {
            const edgeT = Math.min(tx, ty);
            const edgeFade = (1 - edgeT * edgeT * (3 - 2 * edgeT)) * neutralW;
            if (edgeFade > fade) fade = edgeFade;
          }

          if (fade > 0.001) {
            d[idx] = Math.round(r + (255 - r) * fade);
            d[idx + 1] = Math.round(g + (255 - g) * fade);
            d[idx + 2] = Math.round(b + (255 - b) * fade);
          }
        }
      }

      ctx.putImageData(imgData, 0, 0);
      const outUrl = c.toDataURL('image/png');
      normalized2DStudioCache.set(img.src, outUrl);
      return outUrl;
    } catch (e) {
      normalized2DStudioCache.set(img.src, null);
      return null;
    }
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
      <div class="luxury-card bg-white rounded-[1.75rem] sm:rounded-[2rem] max-w-4xl w-full max-h-[92vh] overflow-y-auto shadow-2xl border border-amber-200/80 animate-fade-up my-auto">
        <div class="grid grid-cols-1 md:grid-cols-12">
          <!-- ซ้าย: เวทีหมุน 3 มิติ 360° + เลือกแสง + สลับดูรูป 2D -->
          <div id="qv-3d-viewport-wrap" class="md:col-span-7 relative flex flex-col justify-between min-h-[320px] sm:min-h-[420px] md:min-h-[480px] overflow-hidden md:rounded-l-[2rem] rounded-t-[1.75rem] md:rounded-tr-none border-b md:border-b-0 md:border-r border-amber-200/60 transition-colors duration-500">

            <!-- แถบหัวเวที 2D / 3D -->
            <div class="relative z-20 flex flex-wrap items-center justify-between gap-2 p-3.5 sm:p-4 pointer-events-none">
              <div class="flex items-center gap-1.5 pointer-events-auto">
                <span id="c3d-discount" class="px-3 py-1 rounded-full bg-[#1B1128] text-amber-200 border border-amber-300/50 text-[11px] font-bold shadow-sm"></span>
                <span id="c3d-view-pill" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/95 border border-amber-200/80 text-[#3D225C] text-[11px] font-bold shadow-2xs">
                  <span id="c3d-view-mode-label">2D</span>
                  <span id="c3d-deg-badge" class="hidden font-num-luxury text-[#7A2946]">0°</span>
                </span>
              </div>

              <div class="flex items-center gap-1.5 pointer-events-auto">
                <select id="c3d-light-mood" aria-label="เลือกโทนแสง" class="hidden px-2.5 py-1.5 rounded-full bg-white/95 border border-amber-300/70 text-[#1B1424] text-[11px] font-semibold shadow-sm cursor-pointer">
                  <option value="studio">แสงสตูดิโอ</option>
                  <option value="warm">แสงห้องนอนอุ่น</option>
                  <option value="evening">แสงโทนค่ำ</option>
                </select>
                <button
                  type="button"
                  id="c3d-mode-toggle"
                  class="px-3.5 py-1.5 rounded-full bg-[#1B1128] hover:bg-[#2F1D45] border border-amber-300/70 text-amber-100 text-[11px] font-semibold shadow-sm transition cursor-pointer"
                >
                  🔄 เปลี่ยนเป็น 3D 360°
                </button>
              </div>
            </div>

            <!-- พื้นที่แคนวาส WebGL + รูป 2D เริ่มต้น -->
            <div id="qv-3d-viewport" class="relative flex-1 w-full min-h-[240px] sm:min-h-[320px] cursor-grab active:cursor-grabbing touch-none select-none">
              <div id="qv-3d-canvas-host" class="w-full h-full"></div>

              <div id="qv-2d-fallback" class="absolute inset-0 flex flex-col items-center justify-center p-6 sm:p-8 bg-white">
                <img id="c3d-img-2d" src="" alt="" class="w-full h-56 sm:h-72 object-contain bg-white" />
                <button
                  type="button"
                  id="qv-switch-to-3d-cta"
                  class="mt-3 inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#1B1128] hover:bg-[#2F1D45] text-amber-100 border border-amber-300/60 text-xs font-semibold shadow-md transition cursor-pointer"
                >
                  <span>🔄 เปลี่ยนเป็นโมเดล 3D หมุนดู 360°</span>
                </button>
              </div>

              <div id="qv-3d-loading" class="hidden absolute inset-0 flex flex-col items-center justify-center gap-2 bg-white/75 backdrop-blur-xs pointer-events-none">
                <span class="w-8 h-8 rounded-full border-3 border-amber-300 border-t-[#1B1128] animate-spin"></span>
                <span class="text-xs font-semibold text-[#3D225C]">กำลังปั้นโมเดลหมอน 3 มิติ...</span>
              </div>

              <div id="qv-3d-hint" class="hidden pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-[#1B1128]/80 text-amber-50 text-[10px] sm:text-[11px] font-medium whitespace-nowrap backdrop-blur-xs transition-opacity">
                ลากเมาส์ / ปัดนิ้วหมุน 360° • เลื่อนลูกกลิ้งเพื่อซูม
              </div>
            </div>

            <!-- แถบแจ้งสถานะเมื่ออยู่ในโหมดรูป 2D -->
            <div id="qv-2d-footer" class="relative z-20 flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-white border-t border-slate-100 text-[11px] text-[#3D225C]">
              <span class="font-medium">📸 กำลังแสดงภาพสินค้าจริง (2D)</span>
              <button type="button" id="qv-2d-footer-3d-btn" class="font-semibold text-[#7A2946] hover:underline cursor-pointer">
                ดูโมเดลหมุน 3D 360° →
              </button>
            </div>

            <!-- แถบปุ่มมุมมองและซูมด้านล่าง (แสดงเมื่อสลับเป็นโหมด 3D) -->
            <div id="qv-3d-controls" class="hidden relative z-20 flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-white/85 backdrop-blur-md border-t border-amber-200/50 text-[11px]">
              <div class="flex flex-wrap items-center gap-1">
                <button type="button" data-c3d-angle="front" class="px-2.5 py-1 rounded-lg bg-[#1B1128] text-amber-100 font-semibold cursor-pointer">หน้า 0°</button>
                <button type="button" data-c3d-angle="angle45" class="px-2.5 py-1 rounded-lg bg-white hover:bg-[#FAF6EF] border border-amber-200/80 text-[#1B1424] font-semibold cursor-pointer">45°</button>
                <button type="button" data-c3d-angle="side90" class="px-2.5 py-1 rounded-lg bg-white hover:bg-[#FAF6EF] border border-amber-200/80 text-[#1B1424] font-semibold cursor-pointer">ข้าง 90°</button>
                <button type="button" data-c3d-angle="back" class="px-2.5 py-1 rounded-lg bg-white hover:bg-[#FAF6EF] border border-amber-200/80 text-[#1B1424] font-semibold cursor-pointer">หลัง 180°</button>
                <button type="button" id="c3d-autospin-btn" class="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-300/70 text-[#8B6420] font-semibold cursor-pointer">หมุน: เปิด</button>
              </div>

              <div class="flex items-center gap-1">
                <button type="button" id="c3d-zoom-out" aria-label="ซูมออก" class="w-7 h-7 rounded-lg bg-white hover:bg-[#FAF6EF] border border-amber-200/80 text-[#1B1424] font-bold cursor-pointer">−</button>
                <button type="button" id="c3d-zoom-in" aria-label="ซูมเข้า" class="w-7 h-7 rounded-lg bg-white hover:bg-[#FAF6EF] border border-amber-200/80 text-[#1B1424] font-bold cursor-pointer">+</button>
                <button type="button" id="c3d-reset-btn" class="px-2.5 h-7 rounded-lg bg-white hover:bg-[#FAF6EF] border border-amber-200/80 text-[#3D225C] font-semibold cursor-pointer">รีเซ็ต</button>
              </div>
            </div>
          </div>

          <!-- ขวา: รายละเอียดสินค้า -->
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
                <span class="px-2.5 py-1 rounded-full bg-[#FAF6EF] border border-amber-200/70">ภาพ 2D &amp; โมเดล 3D 360°</span>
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

    const sw3d = document.getElementById('qv-switch-to-3d-cta');
    if (sw3d) {
      sw3d.addEventListener('click', () => setViewMode('3d'));
    }

    const ft3d = document.getElementById('qv-2d-footer-3d-btn');
    if (ft3d) {
      ft3d.addEventListener('click', () => setViewMode('3d'));
    }

    document.getElementById('c3d-light-mood').addEventListener('change', (e) => {
      applyLightingMood(e.target.value);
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
        } else if (ang === 'angle45') {
          targetRotX = 0.22;
          targetRotY = Math.PI * 0.25;
        } else if (ang === 'side90') {
          targetRotX = 0.14;
          targetRotY = Math.PI * 0.5;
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

  let built3DProductId = null;

  async function ensure3DModelBuilt() {
    if (!currentProduct || built3DProductId === currentProduct.id) return true;
    const prod = currentProduct;
    const thumb = window.getPillowThumbnailUrl ? window.getPillowThumbnailUrl(prod) : prod.image;
    const modal = document.getElementById('cloudy-3d-modal');
    const loadingEl = document.getElementById('qv-3d-loading');
    if (loadingEl) loadingEl.classList.remove('hidden');

    try {
      const [THREE, loadedImg] = await Promise.all([loadThreeLibrary(), loadProductImage(thumb)]);
      if (!currentProduct || currentProduct.id !== prod.id || !modal || modal.classList.contains('hidden')) {
        return false;
      }

      const ok = initWebGLScene(THREE);
      if (!ok) throw new Error('WebGL init failed');

      clearCurrentPillowModel();
      const cutoutInfo = loadedImg ? extractCleanPillowCutout(loadedImg) : null;
      const atlasTex = buildDualAtlasTexture(THREE, prod, cutoutInfo, loadedImg);
      const modelGroup = buildPillow3DGroup(THREE, prod, atlasTex, cutoutInfo);
      pillowPivot.add(modelGroup);
      built3DProductId = prod.id;

      if (loadingEl) loadingEl.classList.add('hidden');
      return true;
    } catch (err) {
      if (loadingEl) loadingEl.classList.add('hidden');
      return false;
    }
  }

  async function setViewMode(mode) {
    viewMode = mode;
    const viewportWrap = document.getElementById('qv-3d-viewport-wrap');
    const fallbackEl = document.getElementById('qv-2d-fallback');
    const toggleBtn = document.getElementById('c3d-mode-toggle');
    const controlsEl = document.getElementById('qv-3d-controls');
    const footer2dEl = document.getElementById('qv-2d-footer');
    const hintEl = document.getElementById('qv-3d-hint');
    const lightSelect = document.getElementById('c3d-light-mood');
    const degBadge = document.getElementById('c3d-deg-badge');
    const modeLabel = document.getElementById('c3d-view-mode-label');

    if (mode === '2d') {
      stopRenderLoop();
      if (viewportWrap) viewportWrap.style.background = '#ffffff';
      if (fallbackEl) fallbackEl.classList.remove('hidden');
      if (controlsEl) controlsEl.classList.add('hidden');
      if (footer2dEl) footer2dEl.classList.remove('hidden');
      if (hintEl) hintEl.classList.add('hidden');
      if (lightSelect) lightSelect.classList.add('hidden');
      if (degBadge) degBadge.classList.add('hidden');
      if (modeLabel) modeLabel.textContent = 'รูปภาพ 2D';
      if (toggleBtn) {
        toggleBtn.textContent = '🔄 เปลี่ยนเป็น 3D 360°';
        toggleBtn.className = 'px-3.5 py-1.5 rounded-full bg-[#1B1128] hover:bg-[#2F1D45] border border-amber-300/70 text-amber-100 text-[11px] font-semibold shadow-sm transition cursor-pointer';
      }
      return;
    }

    // สลับเป็นมุมมอง 3D 360° เมื่อผู้ใช้กดปุ่มเปลี่ยน
    applyLightingMood(lightSelect ? lightSelect.value : lightMood);
    if (fallbackEl) fallbackEl.classList.add('hidden');
    if (footer2dEl) footer2dEl.classList.add('hidden');
    if (controlsEl) controlsEl.classList.remove('hidden', 'opacity-40', 'pointer-events-none');
    if (hintEl) hintEl.classList.remove('hidden');
    if (lightSelect) lightSelect.classList.remove('hidden');
    if (degBadge) degBadge.classList.remove('hidden');
    if (modeLabel) modeLabel.textContent = '360°';
    if (toggleBtn) {
      toggleBtn.textContent = '🖼️ กลับไปดูรูป 2D';
      toggleBtn.className = 'px-3 py-1.5 rounded-full bg-white/95 hover:bg-white border border-amber-300/70 text-[#1B1424] text-[11px] font-semibold shadow-sm transition cursor-pointer';
    }

    const builtOk = await ensure3DModelBuilt();
    if (!builtOk || viewMode !== '3d') {
      if (!builtOk && viewMode === '3d') setViewMode('2d');
      return;
    }
    resizeRenderer();
    startRenderLoop();
  }

  window.openQuickView = async function (productId) {
    const prod = window.findCloudyProduct ? window.findCloudyProduct(productId) : null;
    if (!prod) return;

    currentProduct = prod;
    built3DProductId = null;
    currentQty = 1;
    autoSpin = true;
    ensureModalExists();

    const discountPct = Math.round(((prod.oldPrice - prod.price) / prod.oldPrice) * 100);
    const stock = window.CloudyApp ? CloudyApp.getAvailableStock(prod.id, prod.stock) : prod.stock;
    const thumb = window.getPillowThumbnailUrl ? window.getPillowThumbnailUrl(prod) : prod.image;

    const img2dEl = document.getElementById('c3d-img-2d');
    img2dEl.src = thumb;
    img2dEl.alt = prod.name;
    loadProductImage(thumb).then((loadedImg) => {
      if (!loadedImg || !currentProduct || currentProduct.id !== prod.id) return;
      const whiteUrl = normalize2DStudioWhiteDataUrl(loadedImg);
      if (whiteUrl) {
        img2dEl.src = whiteUrl;
      }
    });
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
    if (loadingEl) loadingEl.classList.add('hidden');

    resetCameraToDefault();
    currRotX = targetRotX;
    currRotY = targetRotY;
    currCamZ = targetCamZ;

    // เปิดหน้าต่างดูหมอนเป็นรูปภาพ 2D ตั้งแต่แรกเสมอ และให้ผู้ใช้กดเปลี่ยนเป็น 3D เมื่อต้องการ
    setViewMode('2d');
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
