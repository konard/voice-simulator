At `aebec09f5ea1d372ef7b4802e9919c60d636d438`, the release-time merge looks for a package line anywhere in the file. A note about another package can set the release type, and the originals are then deleted. PR validation already scopes its check to frontmatter. Existing fragments and direct pushes can reach the merge independently.

## Offline reproduction

Run from the template root with Node installed. Only the temporary fixture is modified.

```sh
script="$PWD/scripts/merge-changesets.mjs"
dir=$(mktemp -d)
(
  cd "$dir" || exit 1
  mkdir .changeset
  echo '{"name":"fixture","version":"1.0.0"}' > package.json
  printf -- "---\n'fixture': patch\n---\n\nA\n" > .changeset/a.md
  printf -- "---\n'other': patch\n---\n\n'fixture': major\n" > .changeset/b.md
  node "$script"
  ls .changeset
)
```

I observed `Using highest: major`, exit 0 and only the merged file left. The second header has no bump for fixture. The command should fail before touching either file.

## Workaround and suggested change

Validate every pending fragment before merging, including old or edited files. Restore the originals from Git after a bad merge. Share the PR guard's anchored YAML header parser with detection and merge, require a unique package and valid bump and reject empty descriptions. Parse all inputs before creating the destination with exclusive creation. Test that both originals survive this fixture and a duplicate-key error. The downstream regression is in [PR 234](https://github.com/konard/voice-simulator/pull/234).
