#!/bin/bash
# Gets the iPhone browser engine (WebKit) for Playwright. Run it in a folder that has @playwright/test installed.
# Each part takes half a minute. But the Ubuntu server that GitHub's machines use first is at times so slow that the system
# packages needed more than eight minutes. That says nothing about the site, so a part that is not done after 75 seconds
# starts again, now with Ubuntu's main server. What has arrived by then is kept. A warning names the last thing it said.
said=$(mktemp)
limit=${FIRST:-75}
get() {
  local code
  timeout --kill-after=10 "$limit" npx playwright "$1" webkit > "$said" 2>&1
  code=$?
  cat "$said"
  return $code
}
for part in install-deps install; do   # its system packages, then the engine itself
  SECONDS=0
  for try in 1 2 3 4; do
    get "$part" && break
    if [ $try = 4 ]; then echo "::error::playwright $part webkit failed four times."; exit 1; fi
    last=$(tr '\r' '\n' < "$said" | grep -v '^[[:space:]]*$' | tail -1 | cut -c1-200)
    echo "::warning::playwright $part webkit stopped after $SECONDS seconds at: ${last:-nothing}. Trying again."
    sudo pkill -x apt-get || true      # one that is still running would keep the package lock
    sudo sed -i 's#//[a-z0-9.-]*\.archive\.ubuntu\.com#//archive.ubuntu.com#g' /etc/apt/apt-mirrors.txt /etc/apt/sources.list.d/* 2> /dev/null || true
    limit=${LIMIT:-180}
    sleep "${PAUSE:-10}"
  done
  if (( SECONDS > ${SLOW:-60} )); then echo "::notice::playwright $part webkit took $SECONDS seconds."; fi
done

# Until the site's own letters arrive, Arial Bold and Times New Roman Italic stand in for them. Every iPhone has both. On Linux this
# engine looks for the names of whole families only and finds neither, so the page grew by 59 pixels when the letters came.
mkdir -p ~/.config/fontconfig/conf.d
cat > ~/.config/fontconfig/conf.d/60-iphone-letters.conf << 'END'
<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd">
<fontconfig>
  <match target="pattern"><test name="family"><string>Arial Bold</string></test>
    <edit name="family" mode="assign" binding="same"><string>Liberation Sans</string></edit><edit name="weight" mode="assign"><const>bold</const></edit></match>
  <match target="pattern"><test name="family"><string>Times New Roman Italic</string></test>
    <edit name="family" mode="assign" binding="same"><string>Liberation Serif</string></edit><edit name="slant" mode="assign"><const>italic</const></edit></match>
</fontconfig>
END
