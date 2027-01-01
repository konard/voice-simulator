In [the template at aebec09](https://github.com/link-foundation/js-ai-driven-development-pipeline-template/blob/aebec09f5ea1d372ef7b4802e9919c60d636d438/scripts/artifact-transport.mjs#L93-L104), a successful listing with no match escapes the retry loop. Upload finalization and same-run listing visibility can differ. The SDK can also fail to locate an ID it just listed. Both give a red consumer job despite successful production.

### Reproduce

From that checkout, run this network-free fixture with Node.

```sh
node --input-type=module <<'JS'
import {downloadArtifactsWithRetry} from './scripts/artifact-transport.mjs'
let calls = 0
const client = {
  listArtifacts: async () => ({artifacts: ++calls === 1 ? [] : [{id:42,name:'bundle'}]}),
  downloadArtifact: async id => console.log('Downloaded', id)
}
try {
  await downloadArtifactsWithRetry(client, 'bundle', '.', {sleep:async()=>{}})
} finally { console.log('Listings', calls) }
JS
```

Observed one listing and “Required artifacts not found”. Expected two listings and download of ID 42. This was reproduced during [the voice-simulator investigation](https://github.com/konard/voice-simulator/pull/234).

### Workaround and proposed change

Re-run the affected download job after the upload becomes visible. Move selection inside the bounded retry callback and make absence of a required name a temporary listing error. After selection retry only an SDK lookup miss for that exact ID with the same expected hash. Keep permanent absence after the last attempt, unrelated IDs, access failures and integrity errors fatal. See the downstream [implementation](https://github.com/konard/voice-simulator/blob/a9fec76f/scripts/artifact-transport.mjs) and [fixtures](https://github.com/konard/voice-simulator/blob/a9fec76f/tests/artifact-transport.test.js).
