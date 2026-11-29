#!/usr/bin/env bash
# Tests scripts/rmwa-profile.sh with keys generated here; it never touches the real ext-1 key.
set -euo pipefail

SCRIPT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/rmwa-profile.sh"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
failures=0

fail() {
  echo "FAIL: $*"
  failures=$(( failures + 1 ))
}

b64url_decode() {
  local text
  text="$(tr -- '-_' '+/')"
  while (( ${#text} % 4 )); do text="${text}="; done
  printf '%s' "$text" | openssl base64 -d -A
}

token_of() {
  sed -n 's/^ *"memberId": "\([^"]*\)"$/\1/p' "$1"
}

payload_of() {
  token_of "$1" | cut -d . -f 2 | b64url_decode
}

claim() {
  sed -n "s/.*\"$1\":\"\{0,1\}\([^\",}]*\).*/\1/p"
}

verifies() {
  local token header payload
  token="$(token_of "$1")"
  header="$(cut -d . -f 1 <<<"$token")"
  payload="$(cut -d . -f 2 <<<"$token")"
  cut -d . -f 3 <<<"$token" | b64url_decode >"$TMP/signature"
  printf '%s.%s' "$header" "$payload" | openssl dgst -sha256 -verify "$TMP/public.pem" -signature "$TMP/signature" >/dev/null
}

run() {
  "$SCRIPT" --key "$TMP/key.pem" --out "$TMP/out" "$@"
}

openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out "$TMP/key.pem" 2>/dev/null
openssl pkey -in "$TMP/key.pem" -pubout -out "$TMP/public.pem"
openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out "$TMP/ec.pem" 2>/dev/null

file="$TMP/out/ext-1-test.rmwa-profile.json"
output="$(run --profile ext-1-test --client-id rmwabrand --gym-location 999 --member-id 12345 --email member@example.com --channel rmwadevelop)"

[[ -f "$file" ]] || fail "writes <out>/<profile>.rmwa-profile.json"
[[ "$(ls -l "$file" | cut -c 1-10)" == "-rw-------" ]] || fail "the profile file is readable by its owner only"
[[ "$output" != *eyJ* ]] || fail "never prints the token"
sed 's/^\( *"memberId": "\)[^"]*"$/\1TOKEN"/' "$file" >"$TMP/shape.json"
cat >"$TMP/expected.json" <<'EOF'
{
  "version": 1,
  "profileId": "ext-1-test",
  "environment": "ext-1",
  "channel": "rmwadevelop",
  "context": {
    "clientId": "rmwabrand",
    "gymLocation": "999",
    "email": "member@example.com",
    "memberId": "TOKEN"
  }
}
EOF
diff -u "$TMP/expected.json" "$TMP/shape.json" || fail "the file follows the shared profile format"
verifies "$file" || fail "the token is an RS256 signature of the key"
[[ "$(token_of "$file" | cut -d . -f 1 | b64url_decode)" == '{"alg":"RS256","typ":"JWT"}' ]] || fail "the header names RS256"
payload="$(payload_of "$file")"
[[ "$(claim sub <<<"$payload")" == "12345" ]] || fail "sub is the member id"
iat="$(claim iat <<<"$payload")"
exp="$(claim exp <<<"$payload")"
(( exp - iat == 3600 )) || fail "the token is valid for 1 hour by default (got $(( exp - iat ))s)"
(( iat <= $(date +%s) && iat >= $(date +%s) - 60 )) || fail "iat is now"

run --profile ext-1-test --client-id rmwabrand --gym-location 999 --member-id 12345 --email member@example.com --ttl 30m >/dev/null
payload="$(payload_of "$file")"
(( $(claim exp <<<"$payload") - $(claim iat <<<"$payload") == 1800 )) || fail "--ttl 30m gives 30 minutes"
grep -q '"channel": "reference",' "$file" || fail "the channel is reference by default"

run --profile ext-1-other --client-id basicfit --gym-location 999 --member-id 67890 --email other@example.com --channel basicfitdevelop >/dev/null
before="$(token_of "$TMP/out/ext-1-other.rmwa-profile.json")"
sleep 1
run --refresh >/dev/null || fail "--refresh succeeds"
[[ "$(token_of "$TMP/out/ext-1-other.rmwa-profile.json")" != "$before" ]] || fail "--refresh signs a new token"
[[ "$(payload_of "$TMP/out/ext-1-other.rmwa-profile.json" | claim sub)" == "67890" ]] || fail "--refresh keeps the member id"
grep -q '"channel": "basicfitdevelop",' "$TMP/out/ext-1-other.rmwa-profile.json" || fail "--refresh keeps the channel"
grep -q '"email": "other@example.com",' "$TMP/out/ext-1-other.rmwa-profile.json" || fail "--refresh keeps the email"
verifies "$TMP/out/ext-1-other.rmwa-profile.json" || fail "--refresh signs with the key"

rejects() {
  local description="$1"
  shift
  if "$SCRIPT" --out "$TMP/rejected" "$@" >/dev/null 2>&1; then
    fail "rejects $description"
  fi
  [[ ! -e "$TMP/rejected" ]] || fail "writes nothing when it rejects $description"
  rm -rf "$TMP/rejected"
}

valid=(--client-id rmwabrand --gym-location 999 --member-id 12345 --email member@example.com)
rejects "a missing key" --key "$TMP/missing.pem" --profile p "${valid[@]}"
rejects "a non-RSA key" --key "$TMP/ec.pem" --profile p "${valid[@]}"
rejects "a profile id with a path" --key "$TMP/key.pem" --profile ../p "${valid[@]}"
rejects "a quote in a value" --key "$TMP/key.pem" --profile p --client-id 'a"b' --gym-location 999 --member-id 12345 --email member@example.com
rejects "a missing email" --key "$TMP/key.pem" --profile p --client-id rmwabrand --gym-location 999 --member-id 12345
rejects "an email without @" --key "$TMP/key.pem" --profile p --client-id rmwabrand --gym-location 999 --member-id 12345 --email member
rejects "a missing member id" --key "$TMP/key.pem" --profile p --client-id rmwabrand --gym-location 999 --email member@example.com
rejects "a lifetime over 24h" --key "$TMP/key.pem" --profile p "${valid[@]}" --ttl 25h
rejects "an unknown option" --key "$TMP/key.pem" --profile p "${valid[@]}" --sub 1
rejects "--refresh without profile files" --key "$TMP/key.pem" --refresh

if (( failures )); then
  echo "$failures check(s) failed"
  exit 1
fi
echo "All rmwa-profile.sh checks passed"
