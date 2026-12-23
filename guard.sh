#!/bin/sh
# Stops personal files from reaching GitHub. Looks at everything git tracks or would add.
set -eu
cd "$(dirname "$0")"
bad=0
no() {
  echo "guard: $*"
  bad=1
}
files=$(git ls-files -co --exclude-standard)

[ -z "$(git ls-files -- private)" ] || no "private/ is tracked"
git check-ignore -q private/x || no "private/ is not ignored"
[ -z "$(git log --all --format=%h -- private | head -1)" ] || no "private/ is in the git history"

notes=$(echo "$files" | grep -iE '\.(md|txt)$|(^|/)(skill|notes|\.claude)/' |
  grep -vxE 'README.md|AGENTS.md|\.github/pull_request_template.md' || true)
[ -z "$notes" ] || no "notes belong in private/: $notes"

media=$(echo "$files" | grep -iE '\.(mp3|wav|m4a|flac|ogg|opus|aac|aiff?|mp4|mov|webm|mkv)$' |
  grep -vxE 'docs/auto/(paris|thinkaboutit|doyouright)\.mp3|docs/demo\.mp4' || true)
[ -z "$media" ] || no "sound or video that may not ship: $media"

song_ids() { sed -n 's/^ *id: "\([^"]*\)".*/\1/p' "$1"; }
ids=$(song_ids game/songs.blood | sort | tr '\n' ' ')
[ "$ids" = "doyouright-cc paris-cc thinkaboutit-cc " ] || no "game/songs.blood may only hold the three free songs, not: $ids"

# With the personal list at hand, also look for its file names, and for its song ids inside builds and recordings.
if [ -f private/songs.blood ]; then
  named=$(sed -n 's/.*file: "[a-z]*\/\([^"]*\)".*/\1/p' private/songs.blood |
    while read -r song; do echo "$files" | grep -E "(^|/)$song\.[A-Za-z0-9]+$" || true; done)
  [ -z "$named" ] || no "named after a personal song: $named"

  song_ids private/songs.blood >private/.ids
  holding=$(echo "$files" | while IFS= read -r f; do
    [ -f "$f" ] || continue
    case $f in (*.tape) gzip -dc "$f" ;; (*) cat "$f" ;; esac | grep -aqFf private/.ids && echo "$f" || true
  done)
  [ -z "$holding" ] || no "a personal song id is inside: $holding"
fi

[ $bad = 0 ] || exit 1
echo "guard: nothing personal in $(echo "$files" | wc -l | tr -d ' ') files"
