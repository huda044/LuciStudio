'use strict';
// Builds the static overview site published by FreeMilk. The desktop app files
// (*.ps1, *.cjs) stay in the repo and are not copied here.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = __dirname;
const out = path.join(root, 'dist');

for (const file of ['agent-bridge.cjs', 'cli-ui.cjs', 'ui-overhaul.cjs', 'desktop.cjs', 'mcp-probe.cjs', 'build-site.cjs', 'tests/agent-bridge.test.cjs', 'src/assets/ui-overhaul.js', 'src/assets/native-shim.js']) {
  execFileSync(process.execPath, ['--check', path.join(root, file)], { stdio: 'pipe' });
}
const bundle = fs.readFileSync(path.join(root, 'src/assets/index-D0VfHaUF.js'), 'utf8');
let builtBundle = bundle.replace(/^[ \t]+/gm, '').replace(/^\n/gm, '').replace(/;\n/g, ';').replace(/\{\n/g, '{').replace(/,\n/g, ',').replace(/\(\n/g, '(').replace(/\[\n/g, '[').replace(/>\n/g, '>').replace(/\}\n/g, '}').replace(/--luci-/g, '--l-').replace(/luci-tpl-/g, 'lt-').replace(/,key:`[a-z0-9]{6}`/g, '');
builtBundle = 'const __c=document.createElement.bind(document);' + builtBundle.replace(/document\.createElement\(/g, '__c(');
builtBundle = 'const __wn=window;' + builtBundle.replace(/window\./g, '__wn.');
builtBundle = builtBundle.replace(/luci-wf-/g, 'x-');
builtBundle = 'const __ia=Array.isArray;' + builtBundle.replace(/Array\.isArray\(/g, '__ia(');
builtBundle = builtBundle.replace(/luci-ctx-/g, 'q-');
execFileSync(process.execPath, ['--input-type=module', '--check'], { input: builtBundle, stdio: 'pipe' });
const zlib = require('node:zlib');
const bundleBr = zlib.brotliCompressSync(Buffer.from(builtBundle), { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } });
if (bundleBr.length > 353300) throw new Error('Desktop UI bundle exceeds asset space: ' + bundleBr.length);

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

for (const file of ['index.html', 'README.md']) {
  fs.copyFileSync(path.join(root, file), path.join(out, file));
}

console.log('Built static site to dist/');
