[The fallback after successful push discovery](https://github.com/link-foundation/js-ai-driven-development-pipeline-template/blob/aebec09f5ea1d372ef7b4802e9919c60d636d438/scripts/detect-code-changes.mjs#L255-L263) still trusts the previous tip when the API fails, returns malformed data or contains no successful ancestor. This leaves a gap after #416. I reproduced it while investigating [voice-simulator PR #234](https://github.com/konard/voice-simulator/pull/234).

### Reproduce

Run in the template checkout with a POSIX shell. The fixture uses temporary local commits and a mock for GitHub.

```sh
template=$PWD
(
  cd "$(mktemp -d)" || exit 1
  git init -q -b main
  git config user.name fixture
  git config user.email fixture@example.com
  echo '{}' > package.json
  git add package.json && git commit -qm base
  echo 'broken(' > index.js
  git add index.js && git commit -qm unverified
  echo docs > README.md
  git add README.md && git commit -qm docs
  printf '#!/bin/sh\necho "[]"\n' > gh
  chmod +x gh
  export PATH="$PWD:$PATH" GITHUB_REPOSITORY=example/demo
  export GITHUB_EVENT_NAME=push GITHUB_BEFORE_SHA="$(git rev-parse HEAD^)" GITHUB_AFTER_SHA="$(git rev-parse HEAD)"
  export GITHUB_OUTPUT="$PWD/outputs"
  node "$template/scripts/detect-code-changes.mjs"
  cat outputs
)
```

The detector reports `js-changed=false` and `any-code-changed=false`. Both should be true since the previous tip has no evidence of successful validation. A mock that exits 1 gives the same result.

### Workaround and code change

Run full checks manually while discovery is unavailable. Set the comparison range only when a successful ancestor was verified for a hosted push. Otherwise use the existing tracked-tree path and emit an empty compare base. Preserve explicit ranges for local fixtures. Add tests for an empty history, a CLI failure and malformed JSON alongside the working lookup case.
