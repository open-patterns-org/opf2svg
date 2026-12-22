// Validates the test fixtures against the OPF JSON Schema, so tests run on conformant documents.
// The schema is a copy of https://open-patterns.org/schema/opf-0.5.0.json.
import { readdirSync, readFileSync } from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';

const dir = new URL('../test/fixtures/', import.meta.url);
const schema = JSON.parse(readFileSync(new URL('opf-0.5.0.schema.json', dir), 'utf8'));
const validate = new Ajv2020({ allErrors: true, strictRequired: false }).compile(schema);

let failed = 0;
for (const file of readdirSync(dir).filter((f) => f.endsWith('.opf.json'))) {
  const ok = validate(JSON.parse(readFileSync(new URL(file, dir), 'utf8')));
  console.log(`${ok ? '✓' : '✗'} ${file}`);
  if (!ok) {
    failed++;
    for (const e of validate.errors) console.log(`    ${e.instancePath} ${e.message}`);
  }
}
process.exitCode = failed ? 1 : 0;
