# N8N Production Signoff Template (Hetzner)

Date: `YYYY-MM-DD`  
Operator: `name`  
Branch/Commit: `cursor/n8n-readiness-evaluation-8e01 @ <sha>`

## 1) Drill Artifact Links

- Drill summary (`SUMMARY.md`):  
- Drill log (`drill.log`):  
- Step timing file (`steps.tsv`):  
- Backup artifact path:  

## 2) Automated Step Outcomes

| Step | Status | Duration (s) | Evidence |
|---|---|---:|---|
| Deploy precheck |  |  |  |
| Next.js health |  |  |  |
| n8n health |  |  |  |
| MCP verify |  |  |  |
| n8n backup snapshot |  |  |  |
| n8n restore dry-run (if run) |  |  |  |

## 3) Manual UAT Outcomes

| Scenario | Result | Evidence |
|---|---|---|
| ZeroClaw routes to expected n8n tools |  |  |
| Orchestrator excluded from MCP tools |  |  |
| Proactive Gmail event processed once |  |  |
| Proactive Calendar event processed once |  |  |
| Structured rate-limit error payload verified |  |  |
| Structured not-connected error payload verified |  |  |

## 4) Rollback Drill

- Rollback drill executed: `YES/NO`  
- Start time:  
- End time:  
- Total rollback drill duration:  
- Outcome: `PASS/FAIL`  
- Notes:

## 5) Risk Review

- Open critical risks:  
- Mitigations in place:  
- Follow-up owners + due dates:

## 6) Launch Decision

- Decision: `GO / NO-GO`  
- Approver:  
- Timestamp:

## 7) Post-Launch Watch Window

- Watch window start/end:  
- Error budget threshold:  
- Escalation contact:
# N8N Production Go-Live Signoff Template

Date:
Operator:
Environment:
Git commit:
Branch:

## 1) Drill Artifact References

- Drill output directory:
- SUMMARY.md link/path:
- drill.log link/path:
- Backup artifact path:
- Rollback dry-run executed (yes/no):

## 2) Automated Step Results

| Step | PASS/FAIL | Duration (s) | Evidence |
|---|---|---:|---|
| Deploy precheck |  |  |  |
| Next.js health check |  |  |  |
| n8n health check |  |  |  |
| Workflow MCP verification |  |  |  |
| n8n backup snapshot |  |  |  |
| n8n restore dry-run (if run) |  |  |  |

## 3) Manual UAT Results

| Scenario | PASS/FAIL | Evidence | Notes |
|---|---|---|---|
| ZeroClaw tool routing in live chat |  |  |  |
| Curated MCP set excludes orchestrator |  |  |  |
| Proactive Gmail event processing (single fire) |  |  |  |
| Proactive Calendar event processing (single fire) |  |  |  |
| Structured error contract sample captured |  |  |  |
| Rate-limit response includes reset metadata |  |  |  |

## 4) Rollback Readiness

- Latest known-good backup ID/path:
- Restore dry-run command and output:
- Estimated rollback completion time (minutes):
- On-call approver:

## 5) Final Decision

- [ ] APPROVED for go-live
- [ ] BLOCKED (rollback required)

Blocking reasons (if any):

Approval signature:
