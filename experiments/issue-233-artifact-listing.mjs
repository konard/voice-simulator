// Supply a checkout of the JS pipeline template to compare with local CI.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const { downloadArtifactsWithRetry } = await import(
  pathToFileURL(
    resolve(process.argv[2] || '.', 'scripts/artifact-transport.mjs')
  )
);
let listings = 0;
const client = {
  listArtifacts: async () => ({
    artifacts: ++listings === 1 ? [] : [{ id: 42, name: 'bundle' }],
  }),
  downloadArtifact: async (id) => console.log('Downloaded', id),
};
try {
  await downloadArtifactsWithRetry(client, 'bundle', '.', {
    sleep: async () => {},
  });
} finally {
  console.log('Listings', listings);
}
