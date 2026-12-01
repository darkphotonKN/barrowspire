# GKE: the barrowspire-dev environment

Manifests for the GKE Autopilot cluster `barrowspire-dev` (project `barrowspire-512613`,
`asia-east1`), kubectl context `gke_barrowspire-512613_asia-east1_barrowspire-dev`. Workloads run
in the namespace `barrowspire`, monitoring in `monitoring`. Every service's database is the
Cloud SQL instance `barrowspire-db`. The web client is on Vercel, not here.

## The environment may be paused. Check before you touch it

To save money, the whole environment can be paused: every workload scaled to zero and the
Cloud SQL instance stopped. **Check first:**

```bash
./pause.sh status
```

It prints `PAUSED: <when> by <who>` or `not paused`, the Cloud SQL state, and every workload's
replicas. The cluster is the record: a pause saves the replica counts it found in the ConfigMap
`pause-state` in the `barrowspire` namespace, and nothing in git says whether it is paused.

## Pause and resume

```bash
./pause.sh pause --dry-run            # print what it would do, change nothing
./pause.sh pause                      # app, then monitoring, then Cloud SQL
./pause.sh pause --keep-monitoring    # leave the monitoring stack running
./pause.sh resume --dry-run
./pause.sh resume                     # Cloud SQL, then monitoring, then the app, a tier at a time
```

**Pause** saves the replicas, scales `barrowspire` down from the edge inwards (gateway, game,
marketplace and the replicas-0 services, items/wallet/ledger/character, auth, then redis and
rabbitmq), waits for those pods to go, scales `monitoring` down (the Prometheus Operator first,
or it would bring Prometheus and Alertmanager back), and stops Cloud SQL
(`--activation-policy=NEVER`).

**Resume** starts Cloud SQL (`ALWAYS`) and waits until it is `RUNNABLE`, then restores
monitoring, then restores the app in the reverse order. It waits for each tier's rollout
before starting the next, then deletes `pause-state`. Cloud SQL must come first: items and
the other services migrate on boot and crash-loop without their database.

A run that stops halfway can be run again. Pause refuses while `pause-state` exists. Resume
reads `pause-state` and puts each workload back to its saved count, so running it twice is
harmless until the last step has deleted the ConfigMap.

## What a pause keeps and what it loses

- **Kept:** all data. It lives in Cloud SQL, whose disk outlives a stop, with the same private IP
  and the same users. The monitoring PVCs (Prometheus, Loki, Grafana) stay too.
- **Lost:** what redis and rabbitmq hold in memory: presence, chat channels, queued messages.
  Events are written to each service's outbox table first, so they are published again after a
  resume. Logins survive: auth keeps no state in redis.
- **Delayed:** Temporal Cloud workflows (auction expiry and the like) wait for their workers and
  run late after a resume.
- **Cut off:** a run in progress ends when game stops, and its loot is lost. Gear checked out into
  it stays `IN_RUN` until that player's next delve takes it back (items-service
  `CheckOutRunGearTx`, FS-18Z5F R9), so pause with nobody in a run. Players on the Vercel client
  see the server as unreachable.

## What still costs money while paused

Pod resources are what Autopilot bills, and they drop to zero. These still bill:

- the ingress load balancer;
- Cloud SQL storage and its IP (no CPU or memory while stopped);
- the monitoring PVC disks;
- Artifact Registry storage;
- the cluster fee, which the free tier normally covers for one Autopilot cluster.

## Do not

- **`kubectl apply` a manifest here while paused.** Each one carries its replicas, so it starts
  the workload against a stopped database. Resume first.
- **Expect a pause to stop bare pods.** A pod made with `kubectl run`, which no Deployment or
  StatefulSet owns (`pg-relay` at the time of writing), is not scaled and keeps running.
  `status` lists such pods. Delete one by hand if it should go.
- **`helm upgrade` the monitoring stack while paused.** It sets the replicas back and starts it.
