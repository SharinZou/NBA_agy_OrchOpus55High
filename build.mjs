import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const srcDir = path.join(root, 'src');
const jsDir = path.join(srcDir, 'js');
const buildDir = path.join(root, '.build');

const head = fs.readFileSync(path.join(srcDir, 'head.html'), 'utf8');
const css = fs.readFileSync(path.join(srcDir, 'style.css'), 'utf8');
const body = fs.readFileSync(path.join(srcDir, 'body.html'), 'utf8');

const jsFiles = fs
  .readdirSync(jsDir)
  .filter((f) => f.endsWith('.js'))
  .sort();

const jsParts = jsFiles.map((file) => {
  const content = fs.readFileSync(path.join(jsDir, file), 'utf8');
  return `// === ${file} ===\n${content}`;
});
const js = jsParts.join('\n\n');

const html = `<!DOCTYPE html><html lang="zh"><head>${head}<style>${css}</style></head><body>${body}<script type="module">${js}</script></body></html>`;

fs.writeFileSync(path.join(root, 'index.html'), html, 'utf8');
fs.mkdirSync(buildDir, { recursive: true });
fs.writeFileSync(path.join(buildDir, '_check.mjs'), js, 'utf8');

console.log(
  `Built index.html (${(Buffer.byteLength(html, 'utf8') / 1024).toFixed(1)} KB) from ${jsFiles.length} JS modules.`
);
