# Livocal — Moderation & Support SLA

**Updated:** 2026-12-13

## 1. Where reports live

- In-app report: `reports/{autoId}` with `reporterId`, `reportedUserId`, `reason`, optional `recentMessages`, `status: pending_review`.
- Admin queue: `https://livocal.app/admin/support#reports`.
- Evidence is server-only; clients cannot read the reports collection.
- Reports are not public and are never included in the reported user's profile.

## 2. Triage targets

| Severity | Examples | First response | Resolution target |
|---|---|---|---|
| P0 — imminent harm / illegal | threats, CSAM, extortion, doxxing with address | 4 hours | 24 hours |
| P1 — harassment / scams | repeated abuse, fraud, impersonation | 24 hours | 72 hours |
| P2 — spam / profile abuse | fake profile, misleading portfolio, spam | 3 business days | 7 days |
| P3 — general support | billing question, bug, feature request | 2 business days | 10 days |

Times are Asia/Dhaka business hours; P0 is 24/7 best effort.

## 3. Actions

1. **Review:** open the report, read reason + recent message sample, check account age and prior reports.
2. **Decide:** `reviewed` (no action yet), `actioned` (warning/removal/block), `dismissed` (no violation).
3. **Act:** block/remove content via admin tools; preserve the report and audit trail.
4. **Record:** `reviewedAt`, action, admin note. Never delete the report during an open appeal.
5. **Notify:** tell the reporter the outcome category (not private details).

## 4. Appeals

- The reported user can appeal to `support@livocal.app` within 14 days.
- A second reviewer checks the appeal; do not let the original reviewer decide alone.
- Restore content/account if the appeal succeeds; keep the audit record.

## 5. Data retention

- Reports: 180 days after resolution, then delete unless legal hold.
- Recent message sample: only what the reporter attached; never fetch the whole chat.
- Support threads/feedback: 180 days after resolution.
- Account deletion removes the user's reports where they are the reporter; reports about the user may be retained for safety/legal reasons with identifiers minimised.

## 6. Metrics

- Open P0/P1 count and age.
- Median first response and resolution time.
- Reports per 1,000 active users.
- Action rate vs dismissal rate.
- Repeat reports against the same account.

## 7. Escalation

If a P0 report is received:

1. Preserve evidence (do not delete).
2. Suspend the reported account if immediate risk.
3. Escalate to the owner with the report id, timestamps and action taken.
4. Document the decision; legal/child-safety reports may require external reporting.
