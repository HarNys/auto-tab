#!/usr/bin/env bash
# Uploads a zip to the Chrome Web Store and submits it for review.
# https://developer.chrome.com/docs/webstore/using-api
set -euo pipefail

zip=$1
: "${CWS_TOKEN:?}" "${CWS_PUBLISHER_ID:?}" "${CWS_ITEM_ID:?}"

api=https://chromewebstore.googleapis.com
item=v2/publishers/$CWS_PUBLISHER_ID/items/$CWS_ITEM_ID

request() {
  curl --silent --show-error --fail-with-body \
    --header "Authorization: Bearer $CWS_TOKEN" "$@"
}

response=$(request --request POST --upload-file "$zip" "$api/upload/$item:upload") || {
  echo "$response" >&2
  exit 1
}
echo "$response"
state=$(jq -r .uploadState <<<"$response")

# Large uploads are processed asynchronously. The docs use both spellings.
for _ in {1..30}; do
  [[ $state == IN_PROGRESS || $state == UPLOAD_IN_PROGRESS ]] || break
  sleep "${POLL_SECONDS:-10}"
  response=$(request "$api/$item:fetchStatus")
  state=$(jq -r .lastAsyncUploadState <<<"$response")
done

if [[ $state != SUCCEEDED ]]; then
  echo "Upload did not succeed: $state" >&2
  echo "$response" >&2
  exit 1
fi

# An empty JSON body, since POST requests without a body can be refused.
request --json '{}' "$api/$item:publish"
