// Compiles the compendium's source (packs/_source/taverns, written by tools/build-adventure.mjs)
// into the LevelDB pack Foundry v13 reads (packs/taverns), with Foundry's own tooling:
//   npm ci && node tools/pack.mjs [--out <dir>]
// The release workflow runs it; packs/taverns is not committed.
import { compilePack } from '@foundryvtt/foundryvtt-cli';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rmSync } from 'node:fs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const i = process.argv.indexOf('--out');
const out = i > 0 ? process.argv[i + 1] : join(ROOT, 'packs/taverns');
rmSync(out, { recursive: true, force: true });
await compilePack(join(ROOT, 'packs/_source/taverns'), out, { log: true });
console.log(`packed ${out}`);
