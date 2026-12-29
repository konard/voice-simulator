#!/bin/bash
# Rebuild the CLI examples after decoding both Common Voice inputs.
set -eu
data=dev/log/issues/230/pulls/231/data
out=experiments/out/230
mkdir -p "$out"
copy_take() {
  local id="$1" file="$2" transcript="$3"
  shift 3
  local cli=(node --max-old-space-size=160 bin/voice-simulator.js copy --engine js)
  "${cli[@]}" "$file" --tier wideband --match-paths --voice examples/issue-230/reader.json \
    --languages en --transcript "$transcript" --verbose --json \
    --score "$out/$id-paths.json" -o "$out/$id-paths.wav" "$@"
  "${cli[@]}" --from-score "$out/$id-paths.json" -o "$out/$id-replay.wav"
  cmp "$out/$id-paths.wav" "$out/$id-replay.wav"
}
copy_take LJ001-0009 "$data/LJ001-0009.wav" "$(jq -r '.[0].text' "$data/bookbot-fresh.json")"
copy_take yellow "$out/yellow.wav" "$(cat "$data/yellow.txt")"
copy_take yellow-cleaner "$out/yellow.wav" "$(cat "$data/yellow.txt")" --noise-prefix-ms 400
cp "$out/yellow-cleaner-paths.wav" "$out/yellow-cleaner.wav"
node --max-old-space-size=160 experiments/issue-230-paths.mjs > "$out/paths.log"
node --max-old-space-size=160 experiments/issue-230-background.mjs --compare > "$out/background.log"
