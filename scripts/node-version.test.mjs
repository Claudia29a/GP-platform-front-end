// [unit] Extra feature nr 1, teacher's feedback ("what happens if your tools update?"): Node is set in the Dockerfile
// (the image that builds the release) and in every workflow that runs setup-node. Front-end #14 changed only the
// Dockerfile, so a Node upgrade changes all of them in one pull request.
// Run: node --test "scripts/*.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
// The Node version CareBridge builds with: the newest long-term-support release (Node 26, LTS since October 2026).
const NODE = 26;

const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const workflows = readdirSync(join(ROOT, '.github', 'workflows')).filter((name) => name.endsWith('.yml'));

/** Every Node version written in the repository, by where it is written. */
function versions() {
  const found = { Dockerfile: [...read('Dockerfile').matchAll(/FROM node:(\d+)-/g)].map((m) => Number(m[1])) };
  for (const name of workflows) {
    const inWorkflow = [...read(join('.github', 'workflows', name)).matchAll(/node-version: '(\d+)'/g)];
    if (inWorkflow.length) found[name] = inWorkflow.map((m) => Number(m[1]));
  }
  return found;
}

test('[unit] the Dockerfile and the pipeline both name a Node version', () => {
  const places = Object.keys(versions());
  assert.ok(places.includes('Dockerfile'), 'no Node version found in the Dockerfile');
  assert.ok(places.includes('frontend.yml'), 'no Node version found in frontend.yml');
});

test('[unit] every place uses the same Node version', () => {
  for (const [place, found] of Object.entries(versions())) {
    assert.deepEqual([...new Set(found)], [NODE], `${place} uses Node ${found}, not ${NODE}`);
  }
});

test('[unit] the installed tools support that Node version', () => {
  // Angular, Vite and Vitest say which Node versions they support; a Node they do not list may break the build.
  for (const tool of ['@angular/core', '@angular/build', 'vite', 'vitest']) {
    const range = JSON.parse(read(join('node_modules', tool, 'package.json'))).engines.node;
    const supported = range.split('||').some((part) => {
      const [, sign, major] = part.trim().match(/^(\^|>=)?(\d+)/) ?? [];
      return sign === '>=' ? NODE >= Number(major) : NODE === Number(major);
    });
    assert.ok(supported, `${tool} supports Node ${range}, not ${NODE}`);
  }
});
