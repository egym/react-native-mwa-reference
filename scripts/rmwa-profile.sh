#!/usr/bin/env bash
# Signs a short-lived ext-1 member id token and writes it into a local, git-ignored RMWA profile file.
# The private key stays where it is: it never goes into the repo, the profile file or the app.
# The iOS, Android and React Native reference apps carry the same script; only DEFAULT_OUT_DIR differs.
set -euo pipefail

DEFAULT_OUT_DIR="rmwa-profiles"
DEFAULT_KEY="${HOME}/.egym/member-id-jwt/egym-member-id-ext-1.key"
MAX_TTL_SECONDS=86400
SUFFIX=".rmwa-profile.json"

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

usage() {
  cat <<EOF
Usage:
  scripts/rmwa-profile.sh --profile <id> --client-id <id> --gym-location <id> --member-id <id> --email <address> [options]
  scripts/rmwa-profile.sh --refresh [options]

Signs a fresh ext-1 member id token and writes <out>/<profile>${SUFFIX}.
--email is the member's email, which the MWAs show and sign in with next to the token.
--refresh signs a fresh token for every profile file in <out>.

Options:
  --channel <name>   Live update channel of the MWAs (default: reference)
  --ttl <n>m|<n>h    Token lifetime, at most 24h (default: 1h)
  --key <path>       ext-1 private key (default: \$EGYM_MEMBER_ID_KEY or ~/.egym/member-id-jwt/egym-member-id-ext-1.key)
  --out <dir>        Folder of the profile files (default: ${DEFAULT_OUT_DIR})
EOF
}

die() {
  echo "rmwa-profile: $*" >&2
  exit 1
}

b64url() {
  openssl base64 -A | tr '+/' '-_' | tr -d '='
}

b64url_decode() {
  local text
  text="$(tr -- '-_' '+/')"
  while (( ${#text} % 4 )); do text="${text}="; done
  printf '%s' "$text" | openssl base64 -d -A
}

# Plain identifiers only: the values go into JSON and file names without escaping.
check_value() {
  [[ "$2" =~ ^[A-Za-z0-9._:@+-]+$ ]] || die "$1 must use only letters, digits and . _ : @ + - (got '$2')"
}

parse_ttl() {
  [[ "$1" =~ ^([1-9][0-9]{0,4})([mh])$ ]] || die "--ttl must look like 30m or 1h (got '$1')"
  local seconds=$(( BASH_REMATCH[1] * 60 ))
  [[ "${BASH_REMATCH[2]}" == "h" ]] && seconds=$(( seconds * 60 ))
  (( seconds <= MAX_TTL_SECONDS )) || die "--ttl must be at most 24h: the backend rejects longer tokens"
  echo "$seconds"
}

sign_token() {
  local member_id="$1" now exp header payload signature
  now="$(date +%s)"
  exp=$(( now + ttl_seconds ))
  header="$(printf '%s' '{"alg":"RS256","typ":"JWT"}' | b64url)"
  payload="$(printf '{"sub":"%s","iat":%d,"exp":%d}' "$member_id" "$now" "$exp" | b64url)"
  signature="$(printf '%s.%s' "$header" "$payload" | openssl dgst -sha256 -sign "$key" -binary | b64url)"
  [[ -n "$signature" ]] || die "signing with ${key} failed"
  printf '%s.%s.%s' "$header" "$payload" "$signature"
}

write_profile() {
  local profile="$1" channel="$2" client_id="$3" gym_location="$4" email="$5" member_id="$6" token tmp
  token="$(sign_token "$member_id")"
  tmp="$(mktemp "${out}/.rmwa-profile.XXXXXX")"
  cat >"$tmp" <<EOF
{
  "version": 1,
  "profileId": "${profile}",
  "environment": "ext-1",
  "channel": "${channel}",
  "context": {
    "clientId": "${client_id}",
    "gymLocation": "${gym_location}",
    "email": "${email}",
    "memberId": "${token}"
  }
}
EOF
  mv "$tmp" "${out}/${profile}${SUFFIX}"
  echo "Wrote ${out}/${profile}${SUFFIX}; the token is valid for $(( ttl_seconds / 60 )) minutes"
}

# Reads a field of a file this script wrote: one "key": "value" pair per line.
field() {
  sed -n "s/^ *\"$1\": \"\([^\"]*\)\",\{0,1\}\$/\1/p" "$2" | head -n 1
}

refresh_all() {
  local file found=0 profile channel client_id gym_location email token member_id value
  for file in "${out}"/*"${SUFFIX}"; do
    [[ -e "$file" ]] || continue
    found=1
    profile="$(field profileId "$file")"
    channel="$(field channel "$file")"
    client_id="$(field clientId "$file")"
    gym_location="$(field gymLocation "$file")"
    email="$(field email "$file")"
    token="$(field memberId "$file")"
    member_id="$(printf '%s' "$token" | cut -d . -f 2 | b64url_decode | sed -n 's/.*"sub":"\([^"]*\)".*/\1/p')"
    for value in "$profile" "$channel" "$client_id" "$gym_location" "$email" "$member_id"; do
      [[ -n "$value" ]] || die "cannot read ${file}; write it again with --profile and the other options"
    done
    write_profile "$profile" "$channel" "$client_id" "$gym_location" "$email" "$member_id"
  done
  (( found )) || die "no *${SUFFIX} file in ${out}; write one with --profile first"
}

profile="" client_id="" gym_location="" member_id="" email="" channel="reference" ttl="1h" refresh=0
key="${EGYM_MEMBER_ID_KEY:-$DEFAULT_KEY}"
out="${ROOT}/${DEFAULT_OUT_DIR}"

while (( $# )); do
  case "$1" in
    --profile | --client-id | --gym-location | --member-id | --email | --channel | --ttl | --key | --out)
      (( $# >= 2 )) || die "$1 needs a value"
      case "$1" in
        --profile) profile="$2" ;;
        --client-id) client_id="$2" ;;
        --gym-location) gym_location="$2" ;;
        --member-id) member_id="$2" ;;
        --email) email="$2" ;;
        --channel) channel="$2" ;;
        --ttl) ttl="$2" ;;
        --key) key="$2" ;;
        --out) out="$2" ;;
      esac
      shift 2
      ;;
    --refresh) refresh=1; shift ;;
    -h | --help) usage; exit 0 ;;
    *) usage >&2; die "unknown option '$1'" ;;
  esac
done

ttl_seconds="$(parse_ttl "$ttl")"
[[ -f "$key" ]] || die "no private key at ${key}. Get the ext-1 key with ./scripts/setup-member-id-test-key.sh in egym/mwa-api"
openssl rsa -in "$key" -passin pass: -check -noout >/dev/null 2>&1 </dev/null ||
  die "${key} is not an unencrypted RSA private key"

if (( ! refresh )); then
  [[ "$profile" =~ ^[A-Za-z0-9][A-Za-z0-9._-]*$ ]] ||
    die "--profile must start with a letter or digit and use only letters, digits and . _ -"
  [[ -n "$client_id" && -n "$gym_location" && -n "$member_id" && -n "$email" ]] ||
    die "--client-id, --gym-location, --member-id and --email are required"
  check_value --client-id "$client_id"
  check_value --gym-location "$gym_location"
  check_value --member-id "$member_id"
  [[ "$email" =~ ^[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+$ ]] || die "--email must be an email address (got '$email')"
  check_value --channel "$channel"
fi

umask 077

if (( refresh )); then
  refresh_all
else
  mkdir -p "$out"
  write_profile "$profile" "$channel" "$client_id" "$gym_location" "$email" "$member_id"
fi
