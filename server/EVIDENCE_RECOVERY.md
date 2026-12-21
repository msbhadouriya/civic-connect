# Evidence recovery

Upload reserves a key and deterministic object path, puts one derivative without overwrite, then finalizes metadata. The key is scoped to actor and complaint. Original file hash plus evidence type identifies equivalent retries. A changed upload with the same key returns conflict. Completed retries return the existing media UUID after eligibility is checked. Pending or recovery results do not authorize another upload. The reservation retains its slot until an authorized recovery workflow establishes the operation outcome.

| Crash window | Outcome and action |
| --- | --- |
| Validation fails | No operation or object was written. |
| Reservation response lost or worker exits after reservation | No second upload is authorized. Inspect the durable operation after the grace period. |
| Object upload response is lost | The object may exist. Flag recovery where the database is reachable. Preserve the path and inspect real Storage state. |
| Finalization rejects account or lifecycle, or the write response is lost | A denied write leaves no media. A lost response can hide a successful commit. Recovery flagging never demotes completed operations. |
| Database unavailable during recovery marking | Existing pending rows are eligible for inspection after the grace period. No automatic file deletion occurs. |
| Completed object fails a later download check | Return a generic Storage-unavailable error and investigate separately. |

An authorized Windows operator on the linked project can run this read-only inspection after confirming the target:

```powershell
npx.cmd --no-install supabase db query --remote --read-only "select * from public.civic_inspect_evidence_recovery(25)"
```

Once the [approved adapter](EVIDENCE_ADAPTER.md) is configured, the supported maintenance command is `npm.cmd --prefix server run evidence:reconcile -- --dry-run`. Use `--probe` to verify only the two evidence bucket settings. Both modes are read-only.

The report returns at most 100 pending/recovery operations older than one hour. It reports operation ID, state, managed object existence and completed metadata reference status. It neither lists arbitrary objects nor deletes files. Reconcile again after any delay. A concurrently completed operation is preserved.

There is no cleanup claim or fencing mechanism in the existing database contract. The maintenance command therefore stops after inspection and disposition. During normal upload, a lost write response can be resolved by verifying the exact reserved object's bytes before finalization. Operators must recheck the latest operation and approved authorization before corrective work. Preserve potentially completed or referenced objects. There is no cleanup scheduler, destructive command, or generic bucket walk.
