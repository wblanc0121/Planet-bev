#!/bin/bash
# Gets the iPhone browser engine (WebKit) for Playwright. Run it in a folder that has @playwright/test installed.
# It takes half a minute, but GitHub's machines have needed seven. A slow or failed download says nothing about
# the site, so each part gets eight minutes and a second try. A note tells which part was slow.
get() { timeout --kill-after=10 "${LIMIT:-480}" npx playwright "$1" webkit; }
for part in install-deps install; do   # its system packages, then the engine itself
  SECONDS=0
  if ! get "$part"; then
    echo "::warning::playwright $part webkit stopped after $SECONDS seconds. Trying once more."
    sudo pkill -x apt-get || true      # one that is still running would keep the package lock
    sleep "${PAUSE:-20}"
    get "$part" || exit 1
  fi
  if (( SECONDS > ${SLOW:-60} )); then echo "::notice::playwright $part webkit took $SECONDS seconds."; fi
done
