import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const root = process.cwd();
const errors = [];

const requiredFiles = [
  'index.html',
  'products.html',
  'cart.html',
  'reviews.html',
  'contact.html',
  'login.html',
  'admin.html',
  'styles.css',
  'auth-guard.js',
  'products-data.js',
  'pillow-renderer.js',
  'pillow-3d.js',
  'script.js'
];

for (const file of requiredFiles) {
  if (!fs.existsSync(path.join(root, file))) {
    errors.push(`Missing required file: ${file}`);
  }
}

const htmlFiles = requiredFiles.filter((f) => f.endsWith('.html') && fs.existsSync(path.join(root, f)));

for (const file of htmlFiles) {
  const html = fs.readFileSync(path.join(root, file), 'utf8');

  // 1) ตรวจสอบ local src / href ว่าชี้ไปยังไฟล์ที่มีอยู่จริง
  const refMatches = html.matchAll(/(?:src|href)=['"]([^'"]+)['"]/g);
  for (const m of refMatches) {
    const raw = m[1];
    if (/^(https?:|mailto:|tel:|#|data:|javascript:|\$\{)/.test(raw)) continue;
    const clean = raw.split(/[?#]/)[0];
    if (!clean) continue;
    if (!fs.existsSync(path.join(root, clean))) {
      errors.push(`[${file}] Broken local asset/link reference: ${raw}`);
    }
  }

  // 2) ตรวจสอบ syntax ของ inline <script> ที่ไม่มี src
  const scriptMatches = html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi);
  let idx = 0;
  for (const m of scriptMatches) {
    idx += 1;
    const code = m[1].trim();
    if (!code) continue;
    try {
      new vm.Script(code, { filename: `${file}#script-${idx}` });
    } catch (err) {
      errors.push(`[${file}] Inline script #${idx} syntax error: ${err.message}`);
    }
  }

  // 3) ตรวจสอบ static getElementById('...') ว่ามี id จริงในหน้าเดียวกัน
  const idMatches = html.matchAll(/getElementById\(['"]([^'"]+)['"]\)/g);
  const checkedIds = new Set();
  for (const m of idMatches) {
    const id = m[1];
    if (checkedIds.has(id)) continue;
    checkedIds.add(id);
    const idPattern = new RegExp(`id=["']${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["']`);
    if (!idPattern.test(html)) {
      errors.push(`[${file}] Missing DOM element for getElementById('${id}')`);
    }
  }
}

// 4) ตรวจสอบความครบถ้วนของแค็ตตาล็อกและรูปสินค้าใน products-data.js
if (fs.existsSync(path.join(root, 'products-data.js'))) {
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  const pdCode = fs.readFileSync(path.join(root, 'products-data.js'), 'utf8');
  vm.runInContext(pdCode, sandbox, { filename: 'products-data.js' });

  const categories = sandbox.window.CLOUDY_CATEGORIES || {};
  const existingPics = sandbox.window.CLOUDY_EXISTING_PICS || new Set();

  const catKeys = Object.keys(categories);
  if (catKeys.length < 6) {
    errors.push(`Expected at least 6 product categories, found ${catKeys.length}`);
  }

  let totalItems = 0;
  for (const key of catKeys) {
    const items = categories[key]?.items || [];
    for (const item of items) {
      totalItems += 1;
      if (!item.image) {
        errors.push(`Product ${item.id} has an empty image path`);
      } else {
        if (!fs.existsSync(path.join(root, item.image))) {
          errors.push(`Product ${item.id} image missing on disk: ${item.image}`);
        }
        if (!existingPics.has(item.image)) {
          errors.push(`Product ${item.id} image missing from CLOUDY_EXISTING_PICS: ${item.image}`);
        }
      }
    }
  }

  console.log(`Catalog check: ${catKeys.length} categories, ${totalItems} products verified.`);
}

// 5) ตรวจสอบคลาสหลักใน styles.css
if (fs.existsSync(path.join(root, 'styles.css'))) {
  const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
  for (const selector of ['.luxury-card', '.falling-snowflake-item', '.cursor-snow-flake']) {
    if (!css.includes(selector)) {
      errors.push(`Missing expected style rule in styles.css: ${selector}`);
    }
  }
}

if (errors.length > 0) {
  console.error('CI verification failed with errors:');
  for (const e of errors) console.error(' - ' + e);
  process.exit(1);
}

console.log(`CI verification passed across ${htmlFiles.length} HTML pages and all assets!`);
