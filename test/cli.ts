import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Runs the built command (npm test builds first).
const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
const tee = fileURLToPath(new URL('./fixtures/tee.opf.json', import.meta.url));
const run = (...args: string[]) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', maxBuffer: 1e8 });

describe('opf2svg command', () => {
  it('writes the drawing to standard output', () => {
    const { status, stdout, stderr } = run(tee, '--base');
    expect([status, stderr]).toEqual([0, '']);
    expect(stdout).toContain('</svg>');
  });

  it('exits with 2 for wrong usage and 1 for a file it cannot read', () => {
    for (const args of [[], [tee, '--nope'], [tee, '--size'], [tee, '-s', 'XXL']]) {
      expect([args, run(...args).status]).toEqual([args, 2]);
    }
    expect(run(tee, '--nope').stderr).toContain('Usage:');
    expect(run('missing.opf.json').status).toBe(1);
  });
});
