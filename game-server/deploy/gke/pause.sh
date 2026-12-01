#!/usr/bin/env bash
# Pause or resume the whole barrowspire GKE environment: every workload scaled to
# zero, then the Cloud SQL instance stopped; and back again in the right order.
# How and why: README.md in this folder.
#
#   ./pause.sh status                     what is running now, and whether it is paused
#   ./pause.sh pause  [--keep-monitoring] [--dry-run]
#   ./pause.sh resume [--dry-run]
#
# The replica counts in force before a pause are saved in the cluster itself, in the
# ConfigMap `pause-state` in the barrowspire namespace, and resume reads them back. The
# cluster, not a file in git, says whether the environment is paused.
#
# Written for the bash 3.2 macOS ships: no associative arrays.

set -euo pipefail

CONTEXT="gke_barrowspire-512613_asia-east1_barrowspire-dev"
PROJECT="barrowspire-512613"
SQL_INSTANCE="barrowspire-db"
APP_NS="barrowspire"
MON_NS="monitoring"
STATE_CM="pause-state"
# The Prometheus Operator puts its Prometheus and Alertmanager StatefulSets back to the
# replicas their custom resources ask for, so it is stopped first and started first.
MON_OPERATOR="deployment/kube-prometheus-stack-operator"

# The app's start order, a tier per line; a pause runs it backwards. Everything a tier
# lists is started before the next tier starts. A workload in the namespace that no tier
# names starts with the "rest" tier.
APP_TIERS="deployment/redis deployment/rabbitmq
deployment/auth
deployment/items deployment/wallet deployment/ledger deployment/character
deployment/marketplace deployment/notification deployment/payment deployment/stats rest
statefulset/game
deployment/gateway"

WAIT_ROLLOUT="300s"
SQL_WAIT_SECONDS=900

DRY_RUN=0
KEEP_MON=0

say() { printf '==> %s\n' "$*"; }
die() { printf 'error: %s\n' "$*" >&2; exit 1; }

# Runs a command that changes something; under --dry-run only prints it.
run() {
  printf '  + %s\n' "$*"
  if [ "$DRY_RUN" -eq 0 ]; then "$@"; fi
}

k() { kubectl --context "$CONTEXT" "$@"; }

preflight() {
  command -v kubectl >/dev/null || die "kubectl not found"
  command -v gcloud >/dev/null || die "gcloud not found"
  k get namespace "$APP_NS" >/dev/null || die "cannot reach namespace $APP_NS in context $CONTEXT"
}

# "deployment/auth=1" lines for every Deployment and StatefulSet in a namespace.
workloads() {
  k -n "$1" get deployment,statefulset \
    -o jsonpath='{range .items[*]}{.kind}/{.metadata.name}={.spec.replicas}{"\n"}{end}' |
    sed -e 's#^Deployment/#deployment/#' -e 's#^StatefulSet/#statefulset/#'
}

paused() { k -n "$APP_NS" get configmap "$STATE_CM" >/dev/null 2>&1; }

sql_state() {
  gcloud sql instances describe "$SQL_INSTANCE" --project "$PROJECT" \
    --format='value(state,settings.activationPolicy)' 2>/dev/null | tr '\t' ' '
}

# The saved state as "ns workload replicas" lines. Under --dry-run with nothing saved,
# what a pause would save now.
saved_state() {
  if paused; then
    k -n "$APP_NS" get configmap "$STATE_CM" -o jsonpath='{.data.workloads}'
  elif [ "$DRY_RUN" -eq 1 ]; then
    for ns in "$APP_NS" "$MON_NS"; do
      workloads "$ns" | sed -e "s#^#$ns #" -e 's#=# #'
    done
  fi
}

saved_replicas() { # ns workload -> replicas, empty when not saved
  printf '%s\n' "$STATE" | awk -v ns="$1" -v w="$2" '$1 == ns && $2 == w { print $3 }'
}

# The app's workloads in one tier, each once; "rest" is every one no tier names.
tier_members() {
  local tier="$1" w
  for w in $tier; do
    if [ "$w" = "rest" ]; then
      printf '%s\n' "$STATE" | awk -v ns="$APP_NS" '$1 == ns { print $2 }' | while read -r x; do
        case " $(printf '%s ' $APP_TIERS) " in *" $x "*) ;; *) echo "$x" ;; esac
      done
    else
      echo "$w"
    fi
  done
}

# Pod names in a namespace, split by whether a workload owns them. A bare pod (one made
# with `kubectl run`, such as a relay someone left up) has no owner: scaling never stops
# it, so a pause leaves it running and lists it.
owned_pods() {
  k -n "$1" get pods -o jsonpath='{range .items[*]}{.metadata.name} {.metadata.ownerReferences[0].kind}{"\n"}{end}' |
    awk 'NF == 2 { print $1 }'
}
bare_pods() {
  k -n "$1" get pods -o jsonpath='{range .items[*]}{.metadata.name} {.metadata.ownerReferences[0].kind}{"\n"}{end}' |
    awk 'NF == 1 { print $1 }'
}

wait_no_pods() { # ns: until no workload-owned pod is left
  [ "$DRY_RUN" -eq 1 ] && return 0
  local i
  for i in $(seq 1 60); do
    if [ -z "$(owned_pods "$1")" ]; then return 0; fi
    sleep 5
  done
  say "pods still terminating in $1 after 5 minutes; carrying on"
}

cmd_status() {
  preflight
  say "context $CONTEXT"
  if paused; then
    say "PAUSED: $(k -n "$APP_NS" get configmap "$STATE_CM" -o jsonpath='{.data.paused-at} by {.data.paused-by}')"
  else
    say "not paused (no ConfigMap $STATE_CM in $APP_NS)"
  fi
  say "Cloud SQL $SQL_INSTANCE: $(sql_state)"
  for ns in "$APP_NS" "$MON_NS"; do
    say "$ns (workload=replicas)"
    workloads "$ns" | sed 's#^#  #'
    printf '  workload pods running: %s\n' "$(owned_pods "$ns" | grep -c . || true)"
    local bare
    bare="$(bare_pods "$ns" | tr '\n' ' ')"
    [ -z "$bare" ] || printf '  bare pods (not paused by this script): %s\n' "$bare"
  done
}

cmd_pause() {
  preflight
  paused && die "already paused (ConfigMap $STATE_CM exists); run '$0 status'"

  local namespaces="$APP_NS"
  [ "$KEEP_MON" -eq 1 ] || namespaces="$APP_NS $MON_NS"

  say "saving the replica counts in ConfigMap $APP_NS/$STATE_CM"
  local lines="" ns
  for ns in $namespaces; do
    lines="$lines$(workloads "$ns" | sed -e "s#^#$ns #" -e 's#=# #')
"
  done
  STATE="$lines"
  printf '%s' "$STATE" | sed 's#^#    #'
  run k -n "$APP_NS" create configmap "$STATE_CM" \
    --from-literal=workloads="$STATE" \
    --from-literal=paused-at="$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
    --from-literal=paused-by="$(git config user.name 2>/dev/null || whoami)" \
    --from-literal=monitoring="$([ "$KEEP_MON" -eq 1 ] && echo kept-running || echo paused)"

  say "scaling $APP_NS down, last tier first"
  local tier w
  printf '%s\n' "$APP_TIERS" | awk '{ l[NR] = $0 } END { for (i = NR; i > 0; i--) print l[i] }' | while read -r tier; do
    for w in $(tier_members "$tier"); do
      [ -n "$(saved_replicas "$APP_NS" "$w")" ] || continue
      run k -n "$APP_NS" scale "$w" --replicas=0
    done
  done
  wait_no_pods "$APP_NS"

  if [ "$KEEP_MON" -eq 0 ]; then
    say "scaling $MON_NS down, the operator first"
    run k -n "$MON_NS" scale "$MON_OPERATOR" --replicas=0
    for w in $(printf '%s\n' "$STATE" | awk -v ns="$MON_NS" '$1 == ns { print $2 }'); do
      [ "$w" = "$MON_OPERATOR" ] && continue
      run k -n "$MON_NS" scale "$w" --replicas=0
    done
    wait_no_pods "$MON_NS"
  fi

  say "stopping Cloud SQL $SQL_INSTANCE (activation policy NEVER)"
  run gcloud sql instances patch "$SQL_INSTANCE" --project "$PROJECT" --activation-policy=NEVER --quiet

  local bare
  bare="$(bare_pods "$APP_NS" | tr '\n' ' ')"
  [ -z "$bare" ] || say "left running (bare pods, no workload owns them): $bare"
  say "paused. Resume with: $0 resume"
}

cmd_resume() {
  preflight
  if ! paused && [ "$DRY_RUN" -eq 0 ]; then
    die "not paused (no ConfigMap $STATE_CM in $APP_NS); nothing to resume"
  fi
  STATE="$(saved_state)"

  say "starting Cloud SQL $SQL_INSTANCE (activation policy ALWAYS)"
  run gcloud sql instances patch "$SQL_INSTANCE" --project "$PROJECT" --activation-policy=ALWAYS --quiet
  if [ "$DRY_RUN" -eq 0 ]; then
    local waited=0
    until [ "$(sql_state | cut -d' ' -f1)" = "RUNNABLE" ]; do
      [ "$waited" -ge "$SQL_WAIT_SECONDS" ] && die "Cloud SQL not RUNNABLE after ${SQL_WAIT_SECONDS}s; resume again once it is"
      sleep 10; waited=$((waited + 10))
    done
  fi
  say "Cloud SQL: $(sql_state)"

  local w r
  if printf '%s\n' "$STATE" | awk -v ns="$MON_NS" '$1 == ns { found = 1 } END { exit !found }'; then
    say "scaling $MON_NS back up, the operator first"
    r="$(saved_replicas "$MON_NS" "$MON_OPERATOR")"
    [ -n "$r" ] && run k -n "$MON_NS" scale "$MON_OPERATOR" --replicas="$r"
    for w in $(printf '%s\n' "$STATE" | awk -v ns="$MON_NS" '$1 == ns { print $2 }'); do
      [ "$w" = "$MON_OPERATOR" ] && continue
      run k -n "$MON_NS" scale "$w" --replicas="$(saved_replicas "$MON_NS" "$w")"
    done
  fi

  say "scaling $APP_NS back up, a tier at a time"
  local tier started
  printf '%s\n' "$APP_TIERS" | while read -r tier; do
    started=""
    for w in $(tier_members "$tier"); do
      r="$(saved_replicas "$APP_NS" "$w")"
      [ -n "$r" ] || continue
      run k -n "$APP_NS" scale "$w" --replicas="$r"
      [ "$r" -gt 0 ] && started="$started $w"
    done
    for w in $started; do
      run k -n "$APP_NS" rollout status "$w" --timeout="$WAIT_ROLLOUT"
    done
  done

  say "clearing the saved state"
  run k -n "$APP_NS" delete configmap "$STATE_CM"
  say "resumed."
}

main() {
  local cmd="${1:-}"
  [ $# -gt 0 ] && shift
  while [ $# -gt 0 ]; do
    case "$1" in
      --dry-run) DRY_RUN=1 ;;
      --keep-monitoring) KEEP_MON=1 ;;
      *) die "unknown option $1" ;;
    esac
    shift
  done
  STATE=""
  case "$cmd" in
    status) cmd_status ;;
    pause) cmd_pause ;;
    resume) cmd_resume ;;
    *) sed -n '2,10p' "$0" | sed 's/^# \{0,1\}//'; exit 1 ;;
  esac
}

main "$@"
