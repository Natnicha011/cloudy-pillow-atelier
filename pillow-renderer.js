// ระบบวาดภาพหมอนสตูดิโอความละเอียดสูงสำหรับสินค้าที่ยังไม่มีไฟล์รูปถ่ายจริง
(function () {
  const thumbCache = {};

  function adjustHexColor(hex, amount) {
    const clean = (hex || '#F5F5F5').replace('#', '');
    const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
    const num = parseInt(full, 16);
    const r = Math.min(255, Math.max(0, ((num >> 16) & 255) + amount));
    const g = Math.min(255, Math.max(0, ((num >> 8) & 255) + amount));
    const b = Math.min(255, Math.max(0, (num & 255) + amount));
    return `rgb(${r}, ${g}, ${b})`;
  }

  function traceNormalPillowPath(ctx, shape, w, h) {
    const cx = w * 0.5;
    const cy = h * 0.5;
    ctx.beginPath();

    if (shape === 'neck') {
      ctx.moveTo(418, 108);
      ctx.bezierCurveTo(585, 108, 725, 175, 736, 268);
      ctx.bezierCurveTo(744, 345, 652, 424, 520, 424);
      ctx.bezierCurveTo(426, 424, 376, 384, 384, 336);
      ctx.bezierCurveTo(392, 294, 466, 262, 514, 240);
      ctx.bezierCurveTo(465, 222, 376, 226, 334, 268);
      ctx.bezierCurveTo(304, 298, 282, 358, 206, 358);
      ctx.bezierCurveTo(132, 358, 96, 314, 106, 256);
      ctx.bezierCurveTo(122, 164, 256, 108, 418, 108);
      ctx.closePath();
    } else if (shape === 'square') {
      const hw = 158;
      const hh = 152;
      ctx.moveTo(cx - hw + 18, cy - hh);
      ctx.quadraticCurveTo(cx, cy - hh + 24, cx + hw - 18, cy - hh);
      ctx.quadraticCurveTo(cx + hw + 8, cy - hh, cx + hw + 2, cy - hh + 24);
      ctx.quadraticCurveTo(cx + hw - 14, cy, cx + hw + 6, cy + hh - 20);
      ctx.quadraticCurveTo(cx + hw + 10, cy + hh, cx + hw - 22, cy + hh);
      ctx.quadraticCurveTo(cx, cy + hh - 6, cx - hw + 22, cy + hh);
      ctx.quadraticCurveTo(cx - hw - 10, cy + hh, cx - hw - 6, cy + hh - 20);
      ctx.quadraticCurveTo(cx - hw + 14, cy, cx - hw - 2, cy - hh + 24);
      ctx.quadraticCurveTo(cx - hw - 8, cy - hh, cx - hw + 18, cy - hh);
      ctx.closePath();
    } else if (shape === 'blanket') {
      ctx.moveTo(148, 224);
      ctx.bezierCurveTo(215, 145, 345, 118, 435, 128);
      ctx.bezierCurveTo(515, 148, 575, 185, 610, 218);
      ctx.bezierCurveTo(585, 255, 515, 305, 395, 336);
      ctx.bezierCurveTo(295, 355, 215, 315, 148, 224);
      ctx.closePath();
    } else if (shape === 'round') {
      ctx.arc(cx, cy, 152, 0, Math.PI * 2);
    } else if (shape === 'heart') {
      ctx.moveTo(cx, cy + 145);
      ctx.bezierCurveTo(cx - 195, cy + 25, cx - 185, cy - 135, cx - 75, cy - 135);
      ctx.bezierCurveTo(cx - 25, cy - 135, cx, cy - 95, cx, cy - 75);
      ctx.bezierCurveTo(cx, cy - 95, cx + 25, cy - 135, cx + 75, cy - 135);
      ctx.bezierCurveTo(cx + 185, cy - 135, cx + 195, cy + 25, cx, cy + 145);
      ctx.closePath();
    } else if (shape === 'plush-cloud') {
      ctx.moveTo(260, 355);
      ctx.bezierCurveTo(185, 355, 165, 275, 225, 240);
      ctx.bezierCurveTo(220, 175, 295, 150, 340, 185);
      ctx.bezierCurveTo(375, 120, 465, 120, 500, 185);
      ctx.bezierCurveTo(545, 150, 620, 175, 615, 240);
      ctx.bezierCurveTo(675, 275, 655, 355, 580, 355);
      ctx.closePath();
    } else if (shape === 'plush-bunny') {
      ctx.moveTo(420, 118);
      ctx.bezierCurveTo(465, 118, 525, 168, 535, 265);
      ctx.bezierCurveTo(542, 338, 495, 392, 420, 392);
      ctx.bezierCurveTo(345, 392, 298, 338, 305, 265);
      ctx.bezierCurveTo(315, 168, 375, 118, 420, 118);
      ctx.closePath();
    } else if (shape === 'plush-bear') {
      ctx.ellipse(420, 268, 122, 126, 0, 0, Math.PI * 2);
    } else if (shape === 'plush-cat') {
      ctx.moveTo(325, 170);
      ctx.lineTo(342, 108);
      ctx.lineTo(388, 145);
      ctx.quadraticCurveTo(420, 140, 452, 145);
      ctx.lineTo(498, 108);
      ctx.lineTo(515, 170);
      ctx.bezierCurveTo(535, 205, 525, 245, 492, 262);
      ctx.bezierCurveTo(515, 295, 515, 355, 495, 388);
      ctx.lineTo(345, 388);
      ctx.bezierCurveTo(325, 355, 325, 295, 348, 262);
      ctx.bezierCurveTo(315, 245, 305, 205, 325, 170);
      ctx.closePath();
    } else if (shape === 'plush-star') {
      const outerR = 165;
      const innerR = 82;
      const pts = 5;
      for (let i = 0; i < pts * 2; i++) {
        const r = i % 2 === 0 ? outerR : innerR;
        const angle = (i * Math.PI) / pts - Math.PI / 2;
        const x = cx + Math.cos(angle) * r;
        const y = cy + 12 + Math.sin(angle) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
    } else if (shape === 'plush-moon') {
      ctx.moveTo(485, 118);
      ctx.bezierCurveTo(345, 105, 268, 215, 298, 318);
      ctx.bezierCurveTo(324, 405, 435, 425, 528, 362);
      ctx.bezierCurveTo(542, 352, 535, 336, 518, 340);
      ctx.bezierCurveTo(445, 356, 385, 315, 385, 250);
      ctx.bezierCurveTo(385, 185, 442, 148, 502, 154);
      ctx.bezierCurveTo(518, 155, 512, 122, 485, 118);
      ctx.closePath();
    } else if (shape === 'bolster') {
      ctx.roundRect(cx - 285, cy - 88, 570, 176, 82);
    } else {
      const hw = 278;
      const hh = 132;
      ctx.moveTo(cx - hw + 52, cy - hh);
      ctx.quadraticCurveTo(cx, cy - hh - 14, cx + hw - 52, cy - hh);
      ctx.quadraticCurveTo(cx + hw + 12, cy - hh, cx + hw + 8, cy - hh + 48);
      ctx.quadraticCurveTo(cx + hw + 22, cy + 8, cx + hw + 14, cy + hh - 34);
      ctx.quadraticCurveTo(cx + hw + 10, cy + hh, cx + hw - 56, cy + hh);
      ctx.quadraticCurveTo(cx, cy + hh + 12, cx - hw + 56, cy + hh);
      ctx.quadraticCurveTo(cx - hw - 10, cy + hh, cx - hw - 14, cy + hh - 34);
      ctx.quadraticCurveTo(cx - hw - 22, cy + 8, cx - hw - 8, cy - hh + 48);
      ctx.quadraticCurveTo(cx - hw - 12, cy - hh, cx - hw + 52, cy - hh);
      ctx.closePath();
    }
  }

  function drawStar(ctx, x, y, rOuter, rInner) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? rOuter : rInner;
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      if (i === 0) ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
      else ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
  }

  function drawHeart(ctx, x, y, size) {
    ctx.beginPath();
    ctx.moveTo(x, y + size * 0.45);
    ctx.bezierCurveTo(x - size * 0.7, y - size * 0.1, x - size * 0.58, y - size * 0.8, x, y - size * 0.32);
    ctx.bezierCurveTo(x + size * 0.58, y - size * 0.8, x + size * 0.7, y - size * 0.1, x, y + size * 0.45);
    ctx.fill();
  }

  function drawNormalFabricPattern(ctx, item, w, h) {
    const pat = item.pattern || 'woven';
    ctx.save();

    if (pat === 'rainbow-hearts') {
      const rbGrad = ctx.createLinearGradient(135, 0, w - 135, 0);
      rbGrad.addColorStop(0, '#B5D8CF');
      rbGrad.addColorStop(0.48, '#C8B9DF');
      rbGrad.addColorStop(1, '#DDA4B3');
      ctx.fillStyle = rbGrad;
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
      for (let row = 0; row < 8; row++) {
        const y = 165 + row * 26;
        const offsetX = (row % 2) * 14;
        for (let col = 0; col < 22; col++) {
          drawHeart(ctx, 140 + col * 28 + offsetX, y, 8.5);
        }
      }
    } else if (pat === 'starry-gold' || pat === 'blanket-galaxy') {
      for (let row = 0; row < 8; row++) {
        const y = 145 + row * 30;
        const offsetX = (row % 2) * 16;
        for (let col = 0; col < 22; col++) {
          const x = 135 + col * 30 + offsetX;
          ctx.fillStyle = (row + col) % 3 === 0 ? '#E2E8F0' : '#F3D27A';
          drawStar(ctx, x, y, 4.8, 2.1);
        }
      }
      if (pat === 'blanket-galaxy') {
        ctx.fillStyle = '#FDE68A';
        ctx.beginPath();
        ctx.arc(385, 240, 26, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = item.baseColor || '#43276E';
        ctx.beginPath();
        ctx.arc(397, 232, 22, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (pat === 'soft-clouds' || pat === 'blanket-cloud-3d' || pat === 'blanket-sky-cloud') {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
      for (let row = 0; row < 8; row++) {
        const y = 145 + row * 28;
        const offsetX = (row % 2) * 18;
        for (let col = 0; col < 18; col++) {
          const x = 135 + col * 38 + offsetX;
          ctx.beginPath();
          ctx.arc(x - 6, y + 2, 5, 0, Math.PI * 2);
          ctx.arc(x, y - 2, 6.5, 0, Math.PI * 2);
          ctx.arc(x + 6, y + 2, 5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (pat === 'blanket-hearts') {
      ctx.fillStyle = '#FFF5F7';
      for (let row = 0; row < 6; row++) {
        const y = 145 + row * 36;
        const offsetX = (row % 2) * 20;
        for (let col = 0; col < 14; col++) {
          drawHeart(ctx, 160 + col * 40 + offsetX, y, 12);
        }
      }
    } else if (pat === 'ditsy-floral' || pat === 'blanket-meadow') {
      const pCanvas = document.createElement('canvas');
      pCanvas.width = 96;
      pCanvas.height = 96;
      const pCtx = pCanvas.getContext('2d');

      const drawMiniFlower = (fx, fy, petalColor) => {
        pCtx.strokeStyle = '#7E917B';
        pCtx.lineWidth = 1.2;
        pCtx.beginPath();
        pCtx.moveTo(fx, fy + 16);
        pCtx.quadraticCurveTo(fx - 2, fy + 8, fx, fy);
        pCtx.moveTo(fx, fy + 10);
        pCtx.lineTo(fx - 5, fy + 6);
        pCtx.moveTo(fx, fy + 7);
        pCtx.lineTo(fx + 5, fy + 3);
        pCtx.stroke();

        pCtx.fillStyle = petalColor;
        for (let a = 0; a < 5; a++) {
          const ang = (a * Math.PI * 2) / 5;
          pCtx.beginPath();
          pCtx.arc(fx + Math.cos(ang) * 3.5, fy + Math.sin(ang) * 3.5, 2.3, 0, Math.PI * 2);
          pCtx.fill();
        }
        pCtx.fillStyle = '#E5C675';
        pCtx.beginPath();
        pCtx.arc(fx, fy, 1.4, 0, Math.PI * 2);
        pCtx.fill();
      };

      drawMiniFlower(24, 24, '#DFA6AE');
      drawMiniFlower(72, 28, '#9FBBD8');
      drawMiniFlower(46, 56, '#E4B5BC');
      drawMiniFlower(20, 74, '#9FBBD8');
      drawMiniFlower(76, 76, '#DFA6AE');

      const pattern = ctx.createPattern(pCanvas, 'repeat');
      if (pattern) {
        ctx.fillStyle = pattern;
        ctx.fillRect(0, 0, w, h);
      }
    } else if (pat === 'vintage-bouquet' || pat === 'floral-bouquet') {
      const cx = w * 0.5;
      const cy = h * 0.5 + 8;
      ctx.strokeStyle = '#899E86';
      ctx.lineWidth = 2;
      [[-55, -45], [55, -40], [-65, 35], [60, 40], [0, -68]].forEach(([dx, dy]) => {
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.quadraticCurveTo(cx + dx * 0.5, cy + dy * 0.8, cx + dx, cy + dy);
        ctx.stroke();
      });
      const roses = [
        [cx - 34, cy - 8, 22, '#D8A3A8'],
        [cx + 6, cy + 16, 24, '#D5C7AE'],
        [cx + 42, cy + 28, 21, '#D5989C'],
        [cx - 8, cy - 42, 16, '#E8DFCF']
      ];
      roses.forEach(([rx, ry, r, col]) => {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(rx, ry, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(110, 82, 85, 0.35)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(rx, ry, r * 0.55, 0, Math.PI * 1.6);
        ctx.stroke();
      });
    } else if (pat === 'pastel-bows' || pat === 'ribbon-bows') {
      const bowColors = ['#DFA8B2', '#B7D4BE', '#C6B6E0', '#E8D296'];
      let idx = 0;
      for (let row = 0; row < 6; row++) {
        for (let col = 0; col < 6; col++) {
          const bx = 290 + col * 52 + (row % 2) * 14;
          const by = 135 + row * 48;
          ctx.fillStyle = bowColors[idx % bowColors.length];
          idx++;
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.lineTo(bx - 13, by - 7);
          ctx.lineTo(bx - 13, by + 7);
          ctx.closePath();
          ctx.moveTo(bx, by);
          ctx.lineTo(bx + 13, by - 7);
          ctx.lineTo(bx + 13, by + 7);
          ctx.closePath();
          ctx.fill();
        }
      }
    } else if (pat === 'gingham') {
      ctx.fillStyle = 'rgba(138, 155, 174, 0.24)';
      for (let x = 120; x < w - 120; x += 28) {
        ctx.fillRect(x, 110, 14, 300);
      }
      for (let y = 110; y < h - 110; y += 28) {
        ctx.fillRect(120, y, 600, 14);
      }
    } else if (pat === 'sage-leaves') {
      const sprigDark = '#3D4E3B';
      const dotCream = '#F4EFE0';
      const dotYellow = '#E5D59E';

      const pCanvas = document.createElement('canvas');
      pCanvas.width = 160;
      pCanvas.height = 160;
      const pCtx = pCanvas.getContext('2d');

      const drawSprig = (x, y, rot, scale) => {
        pCtx.save();
        pCtx.translate(x, y);
        pCtx.rotate(rot);
        pCtx.scale(scale, scale);
        pCtx.strokeStyle = sprigDark;
        pCtx.lineWidth = 1.25;
        pCtx.lineCap = 'round';
        pCtx.beginPath();
        pCtx.moveTo(-14, 2);
        pCtx.quadraticCurveTo(0, -1, 14, 1);
        pCtx.stroke();

        [-9, -3, 3, 9].forEach((lx) => {
          pCtx.beginPath();
          pCtx.ellipse(lx + 2, -4.5, 4.2, 1.8, -0.55, 0, Math.PI * 2);
          pCtx.stroke();
          pCtx.beginPath();
          pCtx.ellipse(lx + 2, 4.5, 4.2, 1.8, 0.55, 0, Math.PI * 2);
          pCtx.stroke();
        });
        pCtx.beginPath();
        pCtx.ellipse(16, 1, 4.2, 1.7, 0.05, 0, Math.PI * 2);
        pCtx.stroke();
        pCtx.restore();
      };

      drawSprig(34, 30, -0.45, 0.95);
      drawSprig(116, 42, 0.65, 0.9);
      drawSprig(76, 92, -0.15, 1.0);
      drawSprig(28, 128, 0.52, 0.88);
      drawSprig(128, 126, -0.72, 0.92);

      const drawDotCluster = (x, y, color) => {
        pCtx.fillStyle = color;
        pCtx.beginPath();
        pCtx.arc(x, y, 2.0, 0, Math.PI * 2);
        pCtx.arc(x + 5, y + 2, 1.7, 0, Math.PI * 2);
        pCtx.arc(x + 2, y + 5.5, 1.6, 0, Math.PI * 2);
        pCtx.fill();
      };

      drawDotCluster(74, 26, dotCream);
      drawDotCluster(142, 78, dotYellow);
      drawDotCluster(22, 78, dotCream);
      drawDotCluster(84, 138, dotCream);
      drawDotCluster(112, 86, dotYellow);

      const pattern = ctx.createPattern(pCanvas, 'repeat');
      if (pattern) {
        ctx.fillStyle = pattern;
        ctx.fillRect(0, 0, w, h);
      }
    }
    ctx.restore();
  }

  function drawPlushCharacterDetails(ctx, shape, baseColor, pipingColor, w, h) {
    ctx.save();
    const darkStroke = '#262228';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const drawCuteFace = (fx, fy, eyeGap, eyeR, mouthW, noseColor) => {
      ctx.fillStyle = darkStroke;
      ctx.beginPath();
      ctx.arc(fx - eyeGap, fy, eyeR, 0, Math.PI * 2);
      ctx.arc(fx + eyeGap, fy, eyeR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(fx - eyeGap - eyeR * 0.3, fy - eyeR * 0.3, eyeR * 0.32, 0, Math.PI * 2);
      ctx.arc(fx + eyeGap - eyeR * 0.3, fy - eyeR * 0.3, eyeR * 0.32, 0, Math.PI * 2);
      ctx.fill();

      if (noseColor) {
        ctx.fillStyle = noseColor;
        ctx.beginPath();
        ctx.ellipse(fx, fy + 10, 7, 4.5, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.strokeStyle = darkStroke;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      if (noseColor) {
        ctx.moveTo(fx, fy + 14);
        ctx.lineTo(fx, fy + 21);
        ctx.moveTo(fx - mouthW, fy + 19);
        ctx.quadraticCurveTo(fx - mouthW * 0.5, fy + 27, fx, fy + 21);
        ctx.quadraticCurveTo(fx + mouthW * 0.5, fy + 27, fx + mouthW, fy + 19);
      } else {
        ctx.moveTo(fx - mouthW, fy + 10);
        ctx.quadraticCurveTo(fx, fy + 22, fx + mouthW, fy + 10);
      }
      ctx.stroke();
    };

    if (shape === 'plush-cloud') {
      drawCuteFace(w * 0.5, 255, 32, 6.5, 16, null);
    } else if (shape === 'plush-bunny') {
      ctx.fillStyle = baseColor;
      ctx.strokeStyle = pipingColor;
      ctx.lineWidth = 1.6;

      ctx.beginPath();
      ctx.moveTo(378, 128);
      ctx.bezierCurveTo(325, 102, 285, 185, 296, 252);
      ctx.bezierCurveTo(306, 268, 336, 242, 354, 182);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#F3D2D6';
      ctx.beginPath();
      ctx.ellipse(322, 198, 12, 34, 0.32, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = baseColor;
      ctx.beginPath();
      ctx.moveTo(462, 128);
      ctx.bezierCurveTo(515, 102, 555, 185, 544, 252);
      ctx.bezierCurveTo(534, 268, 504, 242, 486, 182);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#F3D2D6';
      ctx.beginPath();
      ctx.ellipse(518, 198, 12, 34, -0.32, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = baseColor;
      ctx.beginPath();
      ctx.ellipse(298, 282, 16, 28, 0.35, 0, Math.PI * 2);
      ctx.ellipse(542, 282, 16, 28, -0.35, 0, Math.PI * 2);
      ctx.ellipse(374, 388, 24, 12, 0, 0, Math.PI * 2);
      ctx.ellipse(466, 388, 24, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      drawCuteFace(420, 238, 36, 7, 17, '#D48292');
    } else if (shape === 'plush-bear') {
      ctx.fillStyle = baseColor;
      ctx.strokeStyle = pipingColor;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(335, 162, 32, 0, Math.PI * 2);
      ctx.arc(505, 162, 32, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#F4EFE4';
      ctx.beginPath();
      ctx.arc(337, 164, 17, 0, Math.PI * 2);
      ctx.arc(503, 164, 17, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#F7F4EC';
      ctx.beginPath();
      ctx.ellipse(420, 248, 36, 26, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = baseColor;
      ctx.beginPath();
      ctx.roundRect(306, 282, 112, 42, 21);
      ctx.roundRect(422, 282, 112, 42, 21);
      ctx.ellipse(368, 388, 26, 12, 0, 0, Math.PI * 2);
      ctx.ellipse(472, 388, 26, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      drawCuteFace(420, 232, 42, 6.8, 16, '#A38873');
    } else if (shape === 'plush-cat') {
      ctx.strokeStyle = baseColor;
      ctx.lineWidth = 24;
      ctx.beginPath();
      ctx.moveTo(495, 365);
      ctx.bezierCurveTo(548, 365, 558, 315, 542, 290);
      ctx.stroke();

      ctx.fillStyle = '#C7B0E3';
      ctx.beginPath();
      ctx.ellipse(420, 215, 30, 21, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = darkStroke;
      ctx.lineWidth = 2.2;
      [-1, 1].forEach((dir) => {
        [198, 208, 218].forEach((wy, idx) => {
          ctx.beginPath();
          ctx.moveTo(420 + dir * 44, wy);
          ctx.lineTo(420 + dir * 68, wy + (idx - 1) * 4);
          ctx.stroke();
        });
      });

      drawCuteFace(420, 196, 36, 6.5, 14, darkStroke);
    } else if (shape === 'plush-star') {
      drawCuteFace(420, 255, 36, 7.2, 15, null);
    } else if (shape === 'plush-moon') {
      drawCuteFace(342, 258, 22, 6.2, 12, null);
    }
    ctx.restore();
  }

  let fabricPatternCache = {};

  function getFabricTexturePattern(ctx, kind) {
    if (fabricPatternCache[kind]) return ctx.createPattern(fabricPatternCache[kind], 'repeat');
    const c = document.createElement('canvas');
    c.width = 48;
    c.height = 48;
    const t = c.getContext('2d');
    if (kind === 'fluffy') {
      for (let i = 0; i < 180; i++) {
        const x = (i * 19) % 48;
        const y = (i * 31) % 48;
        t.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(40,30,50,0.04)';
        t.beginPath();
        t.arc(x, y, 1.4, 0, Math.PI * 2);
        t.fill();
      }
    } else if (kind === 'velvet') {
      for (let i = 0; i < 160; i++) {
        const x = (i * 13) % 48;
        const y = (i * 23) % 48;
        t.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(30,20,40,0.045)';
        t.fillRect(x, y, 2, 1);
      }
    } else {
      t.strokeStyle = 'rgba(0,0,0,0.028)';
      t.lineWidth = 1;
      for (let x = 0; x < 48; x += 4) {
        t.beginPath();
        t.moveTo(x, 0);
        t.lineTo(x, 48);
        t.stroke();
      }
      t.strokeStyle = 'rgba(255,255,255,0.08)';
      for (let y = 0; y < 48; y += 4) {
        t.beginPath();
        t.moveTo(0, y);
        t.lineTo(48, y);
        t.stroke();
      }
    }
    fabricPatternCache[kind] = c;
    return ctx.createPattern(c, 'repeat');
  }

  function drawRealisticCreases(ctx, shape, w, h) {
    ctx.save();
    ctx.lineCap = 'round';
    if (shape === 'square' || shape === 'heart') {
      const cx = w * 0.5;
      const cy = h * 0.5;
      ctx.strokeStyle = 'rgba(30, 20, 45, 0.08)';
      ctx.lineWidth = 4;
      [
        [cx - 120, cy - 110, cx - 72, cy - 66],
        [cx + 118, cy - 108, cx + 68, cy - 64],
        [cx - 115, cy + 110, cx - 64, cy + 66],
        [cx + 115, cy + 110, cx + 66, cy + 68]
      ].forEach(([x1, y1, x2, y2]) => {
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.quadraticCurveTo((x1 + x2) * 0.5 + 4, (y1 + y2) * 0.5 + 8, x2, y2);
        ctx.stroke();
      });
    } else if (shape === 'bolster') {
      ctx.strokeStyle = 'rgba(30, 20, 45, 0.08)';
      ctx.lineWidth = 3;
      [175, 188, 650, 665].forEach((sx) => {
        ctx.beginPath();
        ctx.moveTo(sx, h * 0.5 - 66);
        ctx.quadraticCurveTo(sx + (sx < 400 ? 12 : -12), h * 0.5, sx, h * 0.5 + 66);
        ctx.stroke();
      });
    }
    ctx.restore();
  }

  function drawBlanketFoldAndZipper(ctx, item, baseColor, pipingColor) {
    // ผ้าห่มพับนุ่มที่กางออกจากซิปด้านหน้า + หัวซิปรูปดาวสีทอง
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(355, 250);
    ctx.bezierCurveTo(385, 315, 435, 395, 470, 435);
    ctx.lineTo(665, 365);
    ctx.bezierCurveTo(630, 315, 575, 255, 530, 222);
    ctx.closePath();

    ctx.fillStyle = adjustHexColor(baseColor, 6);
    ctx.fill();
    ctx.save();
    ctx.clip();
    drawNormalFabricPattern(ctx, item, 840, 520);
    const foldGrad = ctx.createLinearGradient(370, 260, 640, 380);
    foldGrad.addColorStop(0, 'rgba(0,0,0,0.12)');
    foldGrad.addColorStop(0.35, 'rgba(255,255,255,0.28)');
    foldGrad.addColorStop(0.65, 'rgba(0,0,0,0.08)');
    foldGrad.addColorStop(1, 'rgba(255,255,255,0.2)');
    ctx.fillStyle = foldGrad;
    ctx.fillRect(340, 210, 340, 240);
    ctx.restore();
    ctx.strokeStyle = adjustHexColor(pipingColor, -12);
    ctx.lineWidth = 2;
    ctx.stroke();

    // เส้นซิป + หัวซิปดาวสีทอง
    ctx.strokeStyle = '#C8B282';
    ctx.lineWidth = 3;
    ctx.setLineDash([5, 3]);
    ctx.beginPath();
    ctx.moveTo(195, 232);
    ctx.quadraticCurveTo(360, 255, 540, 224);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#EAB308';
    ctx.strokeStyle = '#A16207';
    ctx.lineWidth = 1.5;
    drawStar(ctx, 355, 268, 12, 5.5);
    ctx.restore();
  }

  window.renderPhotorealisticPillow = function (canvas, itemOverride) {
    let item = itemOverride || {};
    if (!itemOverride && canvas && canvas.dataset && canvas.dataset.item) {
      try {
        item = JSON.parse(canvas.dataset.item || '{}');
      } catch (e) {
        item = {};
      }
    }

    const w = 840;
    const h = 520;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    const baseColor = item.baseColor || '#F7F7F8';
    const pipingColor = item.pipingColor || adjustHexColor(baseColor, -24);
    const shape = item.shape || 'pillow';

    // พื้นหลังสตูดิโอสีขาวบริสุทธิ์กลมกลืนกับภาพถ่ายจริง
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    const shadowY = shape === 'neck' ? 408 : shape.startsWith('plush-') ? 404 : h * 0.5 + 140;
    const shadowGrad = ctx.createRadialGradient(w * 0.5, shadowY, 15, w * 0.5, shadowY, 270);
    shadowGrad.addColorStop(0, 'rgba(30, 25, 38, 0.24)');
    shadowGrad.addColorStop(0.6, 'rgba(30, 25, 38, 0.07)');
    shadowGrad.addColorStop(1, 'rgba(30, 25, 38, 0)');
    ctx.fillStyle = shadowGrad;
    ctx.beginPath();
    ctx.ellipse(w * 0.5, shadowY, 270, 26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    traceNormalPillowPath(ctx, shape, w, h);
    ctx.fillStyle = baseColor;
    ctx.fill();

    ctx.save();
    ctx.clip();
    drawNormalFabricPattern(ctx, item, w, h);

    const texKind = shape.startsWith('plush-') ? 'fluffy' : item.pattern === 'velvet' ? 'velvet' : 'woven';
    const texPat = getFabricTexturePattern(ctx, texKind);
    if (texPat) {
      ctx.fillStyle = texPat;
      ctx.fillRect(0, 0, w, h);
    }

    drawRealisticCreases(ctx, shape, w, h);

    const lightGrad = ctx.createRadialGradient(w * 0.4, h * 0.32, 24, w * 0.5, h * 0.52, 380);
    lightGrad.addColorStop(0, 'rgba(255, 255, 255, 0.42)');
    lightGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.05)');
    lightGrad.addColorStop(1, 'rgba(22, 18, 28, 0.24)');
    ctx.fillStyle = lightGrad;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();

    traceNormalPillowPath(ctx, shape, w, h);
    ctx.strokeStyle = adjustHexColor(pipingColor, -14);
    ctx.lineWidth = shape === 'square' || shape === 'round' || shape === 'heart' ? 4.2 : 2;
    ctx.stroke();
    ctx.restore();

    if (shape === 'blanket') {
      drawBlanketFoldAndZipper(ctx, item, baseColor, pipingColor);
    }

    if (shape.startsWith('plush-')) {
      drawPlushCharacterDetails(ctx, shape, baseColor, pipingColor, w, h);
    }
  };

  window.getPillowThumbnailUrl = function (item) {
    if (!item) return 'Pic/หมอนหนุนขาว.jpg';
    if (item.image && (!window.CLOUDY_EXISTING_PICS || window.CLOUDY_EXISTING_PICS.has(item.image))) {
      return item.image;
    }
    const cacheKey = item.id || `${item.shape}-${item.pattern}-${item.baseColor}`;
    if (thumbCache[cacheKey]) return thumbCache[cacheKey];

    try {
      const canvas = document.createElement('canvas');
      window.renderPhotorealisticPillow(canvas, item);
      const url = canvas.toDataURL('image/png');
      thumbCache[cacheKey] = url;
      return url;
    } catch (e) {
      return 'Pic/หมอนหนุนขาว.jpg';
    }
  };
})();
