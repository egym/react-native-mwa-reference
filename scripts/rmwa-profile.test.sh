#!/usr/bin/env bash
# Tests scripts/rmwa-profile.sh with keys generated here; it never touches the real ext-1 or production key.
set -euo pipefail
unset EGYM_MEMBER_ID_KEY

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

# Checks the token of a profile file against a public key, by default the one of $TMP/key.pem.
verifies() {
  local token header payload public="${2:-$TMP/public.pem}"
  token="$(token_of "$1")"
  header="$(cut -d . -f 1 <<<"$token")"
  payload="$(cut -d . -f 2 <<<"$token")"
  cut -d . -f 3 <<<"$token" | b64url_decode >"$TMP/signature"
  printf '%s.%s' "$header" "$payload" | openssl dgst -sha256 -verify "$public" -signature "$TMP/signature" >/dev/null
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
grep -q '"environment": "ext-1",' "$file" || fail "ext-1 is the default environment"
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
rejects "an unknown environment" --key "$TMP/key.pem" --profile p "${valid[@]}" --environment staging
rejects "production without a channel" --key "$TMP/key.pem" --profile p "${valid[@]}" --environment production

# Without --key, each environment signs with its own key file, where egym/mwa-api's setup script saves it.
home="$TMP/home"
mkdir -p "$home/.egym/member-id-jwt"
for environment in ext-1 prod; do
  openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out "$home/.egym/member-id-jwt/egym-member-id-${environment}.key" 2>/dev/null
  openssl pkey -in "$home/.egym/member-id-jwt/egym-member-id-${environment}.key" -pubout -out "$TMP/${environment}-public.pem"
done
in_home() {
  HOME="$home" "$SCRIPT" --out "$TMP/env" "$@"
}

in_home --profile ext-1-default "${valid[@]}" >/dev/null 2>"$TMP/ext-1.err"
ext1_file="$TMP/env/ext-1-default.rmwa-profile.json"
verifies "$ext1_file" "$TMP/ext-1-public.pem" || fail "ext-1 signs with the ext-1 key file"
[[ ! -s "$TMP/ext-1.err" ]] || fail "ext-1 prints no warning"

in_home --profile production-test --environment production --channel testproduction "${valid[@]}" >/dev/null 2>"$TMP/production.err"
production_file="$TMP/env/production-test.rmwa-profile.json"
grep -q '"environment": "production",' "$production_file" || fail "writes the production environment"
grep -q '"channel": "testproduction",' "$production_file" || fail "keeps the production channel"
verifies "$production_file" "$TMP/prod-public.pem" || fail "production signs with the production key file"
if verifies "$production_file" "$TMP/ext-1-public.pem" 2>/dev/null; then fail "production never signs with the ext-1 key"; fi
[[ "$(wc -l <"$TMP/production.err" | tr -d ' ')" == "1" ]] && grep -q "real production services" "$TMP/production.err" ||
  fail "production prints one warning line"

ext1_before="$(token_of "$ext1_file")"
production_before="$(token_of "$production_file")"
sleep 1
in_home --refresh >/dev/null 2>"$TMP/refresh.err" || fail "--refresh signs profiles of both environments"
[[ "$(token_of "$ext1_file")" != "$ext1_before" && "$(token_of "$production_file")" != "$production_before" ]] ||
  fail "--refresh signs new tokens in both environments"
verifies "$ext1_file" "$TMP/ext-1-public.pem" || fail "--refresh signs an ext-1 profile with the ext-1 key"
verifies "$production_file" "$TMP/prod-public.pem" || fail "--refresh signs a production profile with the production key"
grep -q '"environment": "production",' "$production_file" || fail "--refresh keeps the environment"
[[ "$(wc -l <"$TMP/refresh.err" | tr -d ' ')" == "1" ]] || fail "--refresh prints the production warning once"

EGYM_MEMBER_ID_KEY="$TMP/key.pem" in_home --profile override --environment production --channel testproduction "${valid[@]}" >/dev/null 2>&1
verifies "$TMP/env/override.rmwa-profile.json" || fail "\$EGYM_MEMBER_ID_KEY overrides the production key file"

if HOME="$TMP/no-keys" "$SCRIPT" --out "$TMP/rejected" --profile p --environment production --channel testproduction \
  "${valid[@]}" >/dev/null 2>"$TMP/missing.err"; then
  fail "rejects a missing production key"
fi
grep -q -- "setup-member-id-test-key.sh --production" "$TMP/missing.err" || fail "names the production setup command"
[[ ! -e "$TMP/rejected" ]] || fail "writes nothing without the production key"

if (( failures )); then
  echo "$failures check(s) failed"
  exit 1
fi
echo "All rmwa-profile.sh checks passed"
