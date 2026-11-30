# Open spec-audit findings (HIGH)

- [ ] (opened 2026-11-29, reports/spec-audit-20261129-2028.md) §Fee prose says 5% fee; settlement credits the full amount, no fee exists (internal/settlement/workflow.go:151,192-193)
- [ ] (opened 2026-11-29, reports/spec-audit-20261129-2028.md) §Bid/§Listing status prose omits PENDING/LOST/FAILED/SETTLEMENT_FAILED, which reach the wire (domain/listing/bid.go:28-39; listing.go:24)
- [ ] (opened 2026-11-29, reports/spec-audit-20261129-2028.md) "BidPlaced saga orchestration" + Core Flows describe an event saga; code is a synchronous TCC, saga events don't exist (usecase/place_bid_usecase.go:134-162)
