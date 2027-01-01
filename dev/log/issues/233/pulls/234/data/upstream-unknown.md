At `aebec09f5ea1d372ef7b4802e9919c60d636d438`, an unavailable GitHub release lookup produces the same successful decision as a confirmed complete release. The script correctly avoids writes when status is unknown, but a missing release can go undetected.

## Offline reproduction

At the template root, with Node 24 and no real credentials or network calls, run

```sh
HAS_CHANGESETS=false GITHUB_REPOSITORY=fixture/repo node -e "
  globalThis.fetch = async url => String(url).includes('/releases/')
    ? new Response('', {status:403})
    : Response.json(JSON.parse(require('fs').readFileSync('package.json')));
  import('./scripts/check-release-needed.mjs')"
echo "$?"
```

I observed `GitHub release state unknown for v0.11.31: GitHub answered HTTP 403`, `should_release=false` and exit 0. An unverifiable state should fail the release check without starting any write.

## Workaround and suggested change

Verify the exact public tag with a separate read, restore API access and rerun the workflow. In check-release-needed.mjs handle the null result from githubReleaseExists explicitly by throwing an actionable error. Only retry transient reads with a bounded budget. Test that 403, a malformed response and persistent 5xx fail without publishing, a definitive 404 requests recovery without bumping and a valid public release produces a successful no-op. See the downstream regression in [PR 234](https://github.com/konard/voice-simulator/pull/234).
