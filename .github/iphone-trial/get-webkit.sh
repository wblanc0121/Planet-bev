#!/bin/bash
# Gets the iPhone browser engine (WebKit) for Playwright. Run it in a folder that has @playwright/test installed.
# Each part takes half a minute at most, but on GitHub's machines the system packages have hung for eight minutes and
# then came in 18 seconds on the next try. That says nothing about the site, so each part gets four tries of 2.5 minutes.
# A note tells which part was slow, and a warning the last thing it said before it hung.
said=$(mktemp)
get() {
  local code
  timeout --kill-after=10 "${LIMIT:-150}" npx playwright "$1" webkit > "$said" 2>&1
  code=$?
  cat "$said"
  return $code
}
# A connection that brings nothing for 20 seconds is dropped and tried again, instead of waiting two minutes each time.
echo 'Acquire::Retries "3"; Acquire::http::Timeout "20"; Acquire::https::Timeout "20";' | sudo tee /etc/apt/apt.conf.d/99-no-long-waits > /dev/null || true
for part in install-deps install; do   # its system packages, then the engine itself
  SECONDS=0
  for try in 1 2 3 4; do
    get "$part" && break
    if [ $try = 4 ]; then echo "::error::playwright $part webkit failed four times."; exit 1; fi
    last=$(tr '\r' '\n' < "$said" | grep -v '^[[:space:]]*$' | tail -1 | cut -c1-200)
    echo "::warning::playwright $part webkit stopped after $SECONDS seconds at: ${last:-nothing}. Trying again."
    sudo pkill -x apt-get || true      # one that is still running would keep the package lock
    sleep "${PAUSE:-10}"
  done
  if (( SECONDS > ${SLOW:-60} )); then echo "::notice::playwright $part webkit took $SECONDS seconds."; fi
done
