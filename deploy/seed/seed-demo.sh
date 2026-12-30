#!/usr/bin/env bash
# Demo data for local development: registers requests through the real API and walks them to different
# statuses, so every screen has something to show. Needs the backend on :8080 and the fake services on :8089
# (see CLAUDE.md "Build and run"), and the agency/rejection-reason seed in deploy/oracle/seed_agency.sql.
#
#   bash deploy/seed/seed-demo.sh            # adds a fresh set every time it runs
#   BASE=http://localhost:4200/api bash ...  # through the UI dev proxy instead
#
# Uses the fake services' synthetic personas only (CLAUDE.md "Tests"); no real data.
set -u
BASE="${BASE:-http://localhost:8080/api}"
JSON='Content-Type: application/json'

field() { sed -n "s/.*\"$1\":\"\([^\"]*\)\".*/\1/p" | head -1; }
post() { curl -s -w '\n%{http_code}' -X POST "$BASE$1" -H "$JSON" ${2:+-H "Authorization: Bearer $2"} ${3:+-d "$3"}; }
body() { sed '$d'; }
code() { tail -n1; }

login() { # kind user -> access token
  curl -s -X POST "$BASE/auth/$1/login" -H "$JSON" -d "{\"username\":\"$2\",\"password\":\"x\",\"arcaptchaToken\":\"000000000000000000000000000000\"}" | field accessToken
}

customer_token() { # national code -> access token
  local challenge
  challenge=$(curl -s -X POST "$BASE/auth/customer/login" -H "$JSON" \
    -d "{\"nationalCode\":\"$1\",\"arcaptchaToken\":\"000000000000000000000000000000\"}" | field challengeId)
  curl -s -X POST "$BASE/auth/customer/otp/verify" -H "$JSON" -d "{\"challengeId\":\"$challenge\",\"code\":\"1234\"}" | field accessToken
}

AGENCY=$(login agency seed-agency)
BRANCH_0123=$(login bank seed-branch)
BRANCH_0456=$(login bank seed-branch-0456)   # the fake personnel service puts "0456" accounts in branch 0456
[ -n "$AGENCY" ] && [ -n "$BRANCH_0123" ] && [ -n "$BRANCH_0456" ] || { echo "login failed - are the backend and the fake services running?"; exit 1; }
REASON=$(curl -s -H "Authorization: Bearer $BRANCH_0123" "$BASE/branch/rejection-reasons" | field id)

register() { # national branch amount dueDate [companions-json] -> request id
  local companions=""
  [ -n "${5:-}" ] && companions=",\"companions\":$5"
  local r
  r=$(post /agency/requests "$AGENCY" "{\"nationalCode\":\"$1\",\"branchCode\":\"$2\",\"amount\":$3,\"dueDate\":\"$4\"$companions}")
  if [ "$(echo "$r" | code)" != 201 ]; then echo "  ! register $1 failed: $(echo "$r" | body | cut -c1-140)" >&2; return 1; fi
  echo "$r" | body | field id
}

customer_flow() { # national requestId -> inquiries, collateral, submit
  local token run
  token=$(customer_token "$1")
  run=$(post "/customer/requests/$2/inquiries" "$token" | body | field runId)
  for _ in 1 2 3 4 5 6 7 8; do
    sleep 2
    curl -s -H "Authorization: Bearer $token" "$BASE/customer/requests/$2/inquiries/$run" | grep -q '"status":"FINISHED"' && break
  done
  local c s
  c=$(post "/customer/requests/$2/collateral" "$token" '{"cashPercent":20,"cashDeposits":["D-100"],"pledgeDeposits":["D-300"]}' | code)
  s=$(post "/customer/requests/$2/submit" "$token" | code)
  echo "  customer flow: collateral=$c submit=$s"
}

# branch <branchCode> <requestId> <action> [json]: act as a user of that branch
branch() { local t=$BRANCH_0123; [ "$1" = 0456 ] && t=$BRANCH_0456; post "/branch/requests/$2/$3" "$t" "${4:-}" | code; }

# A valid national code from nine digits: the check digit of D30.
mk() { local s=0 i; for i in 0 1 2 3 4 5 6 7 8; do s=$((s + ${1:$i:1} * (10 - i))); done; local r=$((s % 11)); echo "$1$(( r < 2 ? r : 11 - r ))"; }

COMPANION='[{"fullName":"Sara Rezaei","nationalCode":"1000000028","birthDate":"1380/01/01","passportNumber":"P1234567"}]'

# Personas that pass every inquiry: 1000000011, 1000000079, 1000000125 (after one retry), and valid codes 1000000ddd that
# the fake Yaghut knows as customers (it answers only for that range).
C1=$(mk 100000060) C2=$(mk 100000061) C3=$(mk 100000062) C4=$(mk 100000066) C5=$(mk 100000064) C6=$(mk 100000065)
C7=$(mk 100000067)
STAMP=$(date +%s)   # guarantee numbers must be unique

# ONLY="F H" runs just those scenarios; with no ONLY, all of them run.
want() { [ -z "${ONLY:-}" ] || [[ " $ONLY " == *" $1 "* ]]; }

if want A; then echo "A  ISSUED                       (0123)"
  id=$(register 1000000011 0123 120000000 1405/11/15 "$COMPANION") && customer_flow 1000000011 "$id" \
    && branch 0123 "$id" lock && branch 0123 "$id" issue "{\"guaranteeNumber\":\"G-$STAMP-1\"}"; echo
fi
if want B; then echo "B  UNDER_ACTION                 (0456)"
  id=$(register 1000000079 0456 80000000 1405/12/01) && customer_flow 1000000079 "$id" \
    && branch 0456 "$id" lock; echo
fi
if want C; then echo "C  REVOCATION_UNDER_ACTION: issued, revocation asked for and taken by the branch (0123, D73)"
  id=$(register "$C1" 0123 45000000 1405/10/20) && customer_flow "$C1" "$id" \
    && branch 0123 "$id" lock && branch 0123 "$id" issue "{\"guaranteeNumber\":\"G-$STAMP-3\"}" \
    && post "/agency/requests/$id/cancel" "$AGENCY" '{"action":"REVOKE"}' | code && branch 0123 "$id" lock; echo
fi
if want D; then echo "D  PENDING_BRANCH_REVIEW        (0456)"
  id=$(register "$C2" 0456 60000000 1405/11/05) && customer_flow "$C2" "$id"
fi
if want E; then echo "E  REGISTERED_AT_AGENCY         (0123)"
  register "$C3" 0123 30000000 1405/10/10 >/dev/null
fi
if want F; then echo "F  REJECTED                     (0456)"
  id=$(register "$C4" 0456 25000000 1405/10/25) && customer_flow "$C4" "$id" && branch 0456 "$id" lock \
    && branch 0456 "$id" reject "{\"reasonId\":\"$REASON\",\"comment\":\"Documents are incomplete\"}"; echo
fi
if want G; then echo "G  CANCELLED                    (0123)"
  id=$(register "$C5" 0123 200000000 1405/12/15) && post "/agency/requests/$id/cancel" "$AGENCY" '{"action":"CANCEL"}' | code; echo
fi
if want H; then echo "H  REVOCATION_PENDING: issued, revocation asked for (0456, D73)"
  id=$(register "$C6" 0456 90000000 1405/11/30) && customer_flow "$C6" "$id" \
    && branch 0456 "$id" lock && branch 0456 "$id" issue "{\"guaranteeNumber\":\"G-$STAMP-2\"}" \
    && post "/agency/requests/$id/cancel" "$AGENCY" '{"action":"REVOKE"}' | code; echo
fi
if want K; then echo "K  REVOKED                      (0123)"
  id=$(register "$C7" 0123 70000000 1405/12/10) && customer_flow "$C7" "$id" \
    && branch 0123 "$id" lock && branch 0123 "$id" issue "{\"guaranteeNumber\":\"G-$STAMP-4\"}" \
    && post "/agency/requests/$id/cancel" "$AGENCY" '{"action":"REVOKE"}' | code && branch 0123 "$id" lock && branch 0123 "$id" complete-revocation; echo
fi
if want I; then echo "I  inquiry retried: Sepad times out once, then passes (0123)"
  id=$(register 1000000125 0123 55000000 1405/11/20) && customer_flow 1000000125 "$id"
fi
if want J; then echo "J  blocked by an inquiry: blacklisted customer (0123), bounced cheque (0456)"
  id=$(register 1000000214 0123 35000000 1405/12/05) && customer_flow 1000000214 "$id"
  id=$(register 1000000281 0456 40000000 1405/12/08) && customer_flow 1000000281 "$id"
fi

echo "done: $(curl -s -H "Authorization: Bearer $AGENCY" "$BASE/agency/requests?page=0&size=1" | sed -n 's/.*"total":\([0-9]*\).*/\1/p') requests for the agency"
