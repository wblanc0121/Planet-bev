#!/bin/bash
# Gets the iPhone browser engine (WebKit) for Playwright. Run it in a folder that has @playwright/test installed.
# Each part takes half a minute at most, but on GitHub's machines the system packages have hung for eight minutes and
# then came in 18 seconds on the next try. That says nothing about the site, so each part gets three tries of 2.5 minutes.
# A note tells which part was slow.
get() { timeout --kill-after=10 "${LIMIT:-150}" npx playwright "$1" webkit; }
for part in install-deps install; do   # its system packages, then the engine itself
  SECONDS=0
  for try in 1 2 3; do
    get "$part" && break
    if [ $try = 3 ]; then echo "::error::playwright $part webkit failed three times."; exit 1; fi
    echo "::warning::playwright $part webkit stopped after $SECONDS seconds. Trying again."
    sudo pkill -x apt-get || true      # one that is still running would keep the package lock
    sleep "${PAUSE:-10}"
  done
  if (( SECONDS > ${SLOW:-60} )); then echo "::notice::playwright $part webkit took $SECONDS seconds."; fi
done
