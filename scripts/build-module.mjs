import { build } from 'esbuild';
import { cp, mkdir, rm } from 'node:fs/promises';

const out = 'dist/pantry-scanner';
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await cp('module', out, { recursive: true });
await cp('LICENSE', out + '/LICENSE');
await build({
  entryPoints: ['src/client/index.js'], outfile: out + '/index.js',
  bundle: true, minify: true, format: 'esm', platform: 'browser', target: ['es2022'],
  external: ['/api.js', '/i18n.js', '/utils/html.js'], legalComments: 'eof',
});
await mkdir(out + '/licenses', { recursive: true });
for (const name of ['@zxing/browser', '@zxing/library', '@zxing/text-encoding', 'ts-custom-error']) {
  await cp('node_modules/' + name + (name === '@zxing/text-encoding' ? '/LICENSE.md' : '/LICENSE'), out + '/licenses/' + name.replace(/[@/]/g, '-') + '.txt');
}
