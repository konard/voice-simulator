#!/usr/bin/env bash
# Stream only the English index. Save matches and byte offsets, no contributor IDs.
set -euo pipefail
url=https://huggingface.co/datasets/fsicoli/common_voice_22_0/resolve/ae911de250fe9375d08e2daa2105b671d659d446/transcript/en/validated.tsv
offset=${1:-0}
end=${2:-591824526}
# Resume 4096 bytes before a reported offset and sort -u to cover split rows.
curl -fsSL --range "$offset-$end" --max-filesize "$((end-offset+1))" "$url?range=$offset-$end" |
  LC_ALL=C awk -v offset="$offset" -v last="$end" -F'\t' '
    {offset+=length($0)+1}
    NR%25000==0 {print offset > "/dev/stderr"; fflush("/dev/stderr")}
    tolower($4) ~ /boilerplate apollo|yellow fish swam across/ {
      print $2,$3,$4; fflush()
    }
    END {print (offset > last ? last+1 : offset) > "/dev/stderr"}'
