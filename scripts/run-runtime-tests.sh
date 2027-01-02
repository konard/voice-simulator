#!/usr/bin/env bash
# Schedule expensive fitting files before the ordinary file queue.
# The caller owns the suite deadline and process-group cleanup.
# Usage: bash scripts/run-runtime-tests.sh node|deno|bun [--bulk|--fitting] [COMMAND ARG...]
# An optional command replaces the runtime for runner regression fixtures.
set -uo pipefail

runtime=${1:-}
if [ "$#" -gt 0 ]; then shift; fi
group=all
if [ "$runtime" = node ]; then
  case "${1:-}" in
    --bulk|--fitting) group=${1#--}; shift ;;
  esac
fi
if [ "$#" -eq 0 ]; then set -- "${runtime}"; fi
case "${runtime}" in
  node) set -- "$@" --test --test-timeout=30000 ;;
  deno) set -- "$@" test -A --parallel ;;
  bun) set -- "$@" test --timeout 30000 ;;
  *) echo 'Expected runtime: node, deno or bun' >&2; exit 2 ;;
esac

priority=(tests/voice-match.test.js)
device_benchmark=tests/device-benchmark.test.js
remaining=()
for file in tests/*.test.js; do
  if [ "${file}" != tests/voice-match.test.js ] &&
    { [ "${runtime}" != node ] || { [ "${file}" != tests/voice-fit.test.js ] &&
      [ "${file}" != "${device_benchmark}" ]; }; } &&
    { [ "${runtime}" = deno ] || [ "${file}" != tests/recognition-modes.test.js ]; }; then
    remaining+=("${file}")
  fi
done

status=0
# In CI the fitting processes have their own runner. Keep the device
# benchmark isolated, even when the ordinary tests fail.
if [ "$group" = bulk ]; then
  "$@" "${remaining[@]}" || status=$?
  "$@" "${device_benchmark}" || status=$?
  exit "$status"
fi
if [ "${runtime}" = bun ]; then
  # Bun's sequential DSP tests exceed their individual 30s limit when
  # competing with ordinary files on macOS/Windows. Run matching alone
  # first. Keep ordinary processes: Bun's native parallel workers can lose
  # subprocess exit notifications on macOS (oven-sh/bun#45483).
  # Two workers (three on Ubuntu CI) then pull work from a queue: mode recognition first (64-76s
  # alone, 215s on a slow macOS runner), then eight --shard chunks of the
  # remaining files. A fixed split into two shards depended on the file
  # list: adding one file moved the slow files into shard 2/2, which ran
  # past the 600s budget on macOS while shard 1/2 and modes ended 80s
  # earlier (issue 63). With eight chunks the workers end within about one
  # chunk of each other. mkdir is atomic, so each item runs exactly once.
  claim_parent=$(mktemp -d "${TMPDIR:-/tmp}/runtime-queue.XXXXXX") || exit 2
  trap 'rm -rf "${claim_parent}"' EXIT
  if [ "${BUN_QUEUE_WORKERS:-2}" = 3 ]; then
    # Split the long matching phase on Ubuntu. Keep both halves isolated
    # from the bulk queue and reap both even when one group fails.
    "$@" --test-name-pattern='matches a' "${priority[@]}" &
    match_pid=$!
    "$@" --test-name-pattern='^(?!.*matches a)' "${priority[@]}" || status=$?
    wait "${match_pid}" || status=$?
  else
    "$@" "${priority[@]}" || status=$?
  fi
  chunks=8
  runner=("$@")
  queue_worker() {
    local worker_status=0 chunk
    if mkdir "${claim_parent}/modes" 2>/dev/null; then
      "${runner[@]}" tests/recognition-modes.test.js || worker_status=$?
    fi
    for ((chunk = 1; chunk <= chunks; chunk++)); do
      if mkdir "${claim_parent}/chunk-${chunk}" 2>/dev/null; then
        "${runner[@]}" --shard="${chunk}/${chunks}" "${remaining[@]}" ||
          worker_status=$?
      fi
    done
    return "${worker_status}"
  }
  queue_worker &
  first_pid=$!
  queue_worker &
  second_pid=$!
  if [ "${BUN_QUEUE_WORKERS:-2}" = 3 ]; then
    queue_worker &
    third_pid=$!
  fi
elif [ "${runtime}" = node ]; then
  # Each of the six 40-render matchVoice tests takes 25-40s on Node
  # (spec item 10), and Node runs one file's tests sequentially. In one
  # process with voice-fit the fitting files needed 283s of a 300s budget
  # on macOS and did not finish on Windows, where recognition-modes started
  # after 180s of ordinary files. Start four processes at once instead:
  # the voice-match tests named by the pattern, the voice-match tests it
  # skips (so together they keep every test of the file), voice-fit then
  # recognition-modes, and the ordinary files.
  split='matches a'
  "$@" --test-name-pattern="${split}" "${priority[@]}" &
  first_pid=$!
  "$@" --test-skip-pattern="${split}" "${priority[@]}" &
  rest_pid=$!
  "$@" --test-concurrency=1 tests/voice-fit.test.js \
    tests/recognition-modes.test.js &
  fitting_pid=$!
  if [ "$group" = fitting ]; then
    for pid in "$first_pid" "$rest_pid" "$fitting_pid"; do
      wait "$pid" || status=$?
    done
    exit "$status"
  fi
  "$@" "${remaining[@]}" &
  second_pid=$!
else
  # Deno runs tests within one module serially. In the macOS timeout
  # (44320811713), each of the three "matches a" tests took over two minutes
  # and breathiness, profiling and CLI matching still followed them in that
  # lane. Split on the first character to keep the filters complementary.
  # Git Bash on Windows otherwise converts slash-delimited regex arguments
  # to filesystem paths before launching the native Deno executable.
  filter_exclusions=${MSYS2_ARG_CONV_EXCL:-}
  if [ "${filter_exclusions}" != '*' ]; then
    filter_exclusions="${filter_exclusions:+${filter_exclusions};}--filter="
  fi
  MSYS2_ARG_CONV_EXCL="${filter_exclusions}" "$@" --filter='/^m/' "${priority[@]}" &
  first_pid=$!
  MSYS2_ARG_CONV_EXCL="${filter_exclusions}" "$@" --filter='/^([^m]|$)/' "${priority[@]}" &
  rest_pid=$!
  # Leave capacity for both voice-match processes on the three- and
  # four-core hosted runners. A caller can override the bulk worker count.
  DENO_JOBS="${DENO_JOBS:-2}" "$@" "${remaining[@]}" &
  second_pid=$!
fi
# Reap every child even when a preceding phase has failed.
wait "${first_pid}" || status=$?
wait "${second_pid}" || status=$?
if [ "${runtime}" = bun ] && [ "${BUN_QUEUE_WORKERS:-2}" = 3 ]; then
  wait "${third_pid}" || status=$?
fi
if [ "${runtime}" != bun ]; then
  wait "${rest_pid}" || status=$?
fi
if [ "${runtime}" = node ]; then
  wait "${fitting_pid}" || status=$?
  # This test measures real elapsed rendering time, so run it after all
  # synthesis-heavy test processes have exited.
  "$@" "${device_benchmark}" || status=$?
fi
exit "${status}"
