// Validates the test fixtures with @open-patterns/opf (schema and semantic rules), so the tests
// run on conformant documents.
import { readdirSync, readFileSync } from 'node:fs';
import { validate } from '@open-patterns/opf/validate';

const dir = new URL('../test/fixtures/', import.meta.url);
let failed = 0;
for (const file of readdirSync(dir).filter((f) => f.endsWith('.opf.json'))) {
  const { valid, errors, warnings } = validate(JSON.parse(readFileSync(new URL(file, dir), 'utf8')));
  console.log(`${valid ? '✓' : '✗'} ${file}`);
  for (const e of errors) console.log(`    ${e}`);
  for (const w of warnings) console.log(`    ! ${w}`);
  if (!valid) failed++;
}
process.exitCode = failed ? 1 : 0;
