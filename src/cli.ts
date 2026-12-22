#!/usr/bin/env node
/**
 * opf2svg: render an OPF document as SVG.
 *
 *   opf2svg pattern.opf.json [-o pattern.svg] [--size M] [--base] [--hide labels] [--compact]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { generateSVG, SUPPORTED_VERSIONS, type LayerName, type OpfDocument } from './index.js';

const usage = `Usage: opf2svg <file.opf.json> [options]

Options:
  -o, --output <file>   Write the SVG to a file instead of standard output
  -s, --size <size>     Render only this size (repeatable)
  -b, --base            Render only the base size
      --hide <layers>   Comma-separated layers to leave out, e.g. labels,turnPoints,curvePoints
      --background <c>  Fill the drawing with a colour, e.g. white
      --compact         Do not indent the output
  -h, --help            Show this help
`;

class UsageError extends Error {}

function readArguments() {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        output: { type: 'string', short: 'o' },
        size: { type: 'string', short: 's', multiple: true },
        base: { type: 'boolean', short: 'b' },
        hide: { type: 'string' },
        compact: { type: 'boolean' },
        background: { type: 'string' },
        help: { type: 'boolean', short: 'h' },
      },
    });
  } catch (error) {
    throw new UsageError((error as Error).message);
  }
}

function main(): number {
  const { values, positionals } = readArguments();
  if (values.help || positionals.length !== 1) {
    (values.help ? process.stdout : process.stderr).write(usage);
    return values.help ? 0 : 2;
  }

  const doc = JSON.parse(readFileSync(positionals[0], 'utf8')) as OpfDocument;
  if (!(SUPPORTED_VERSIONS as readonly string[]).includes(doc.version)) {
    process.stderr.write(
      `warning: OPF version ${doc.version} is not one of ${SUPPORTED_VERSIONS.join(', ')}; rendering anyway\n`,
    );
  }
  const sizes = values.base ? [doc.style.baseSize] : (values.size ?? []);
  const unknown = sizes.filter((s) => !doc.sizes.includes(s));
  if (unknown.length > 0) {
    process.stderr.write(`error: unknown size ${unknown.join(', ')}; available: ${doc.sizes.join(', ')}\n`);
    return 2;
  }
  const layers = Object.fromEntries(
    (values.hide ?? '')
      .split(',')
      .filter(Boolean)
      .map((l) => [l.trim() as LayerName, false]),
  );

  const svg = generateSVG(doc, { sizes, layers, prettyPrint: !values.compact, background: values.background });
  if (values.output) writeFileSync(values.output, svg);
  else process.stdout.write(svg);
  return 0;
}

try {
  process.exitCode = main();
} catch (error) {
  process.stderr.write(`error: ${(error as Error).message}\n`);
  if (error instanceof UsageError) process.stderr.write(`\n${usage}`);
  process.exitCode = error instanceof UsageError ? 2 : 1;
}
