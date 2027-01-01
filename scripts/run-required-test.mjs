// Node treats a selector matching zero tests as a successful file run.
// Require the named measurement itself, even if its suite or file passed.
import process from 'node:process';
import { run } from 'node:test';
import { spec } from 'node:test/reporters';

// Nested fixture runs must not inherit the parent test runner protocol.
delete process.env.NODE_TEST_CONTEXT;
const [name, file] = process.argv.slice(2);
if (!name || !file) {
  throw new Error('Usage: node scripts/run-required-test.mjs <name> <file>');
}
let measured = false;
const events = run({ files: [file], testNamePatterns: [name], timeout: 30000 });
events.on('test:pass', (event) => {
  if (
    event.name === name &&
    event.details?.type !== 'suite' &&
    event.skip === undefined &&
    event.todo === undefined
  ) {
    measured = true;
  }
});
events.on('test:fail', () => {
  process.exitCode = 1;
});
events.compose(spec).pipe(process.stdout);
events.on('end', () => {
  if (!measured) {
    console.error(`Required test "${name}" did not pass in ${file}`);
    process.exitCode = 1;
  }
});
