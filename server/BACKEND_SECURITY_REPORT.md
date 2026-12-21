# Backend security verification

The linked project retained RLS on all 11 public application tables. The four Storage buckets, `avatars`, `complaint-evidence`, `additional-evidence` and `resolution-evidence`, are private. The evidence adapter completed its read-only connectivity probe for `complaint-evidence` and `additional-evidence`. Live authenticated evidence upload and download are pending.

The routing and lifecycle procedures are private and have no execute grant for browser roles or the generic service role. Hosted automatic routing remains disabled. The existing evidence credential stays in the dedicated adapter. No trusted routing or lifecycle login is configured.

Citizen services enforce verified identity, least-privilege projections, no-store responses and strict inputs. Lifecycle, feedback and reopening use database locks and transactional writes. Notification payloads contain controlled text and remain owner-scoped. Support aggregates cover eligible published cases and omit supporter identities. Forbidden and unexpected errors expose safe codes and request IDs.

The backend dependency audit reported zero known vulnerabilities at verification time. Source and build scans checked for secret-key patterns, and the compiled startup probe checked captured logs. The existing migration checksums matched their baseline. Git tracking status could not be checked because the workspace lacks repository metadata.

Independent concurrency, real verified-user isolation, approved reference data, and representative query performance remain part of [final integration](../supabase/FINAL_INTEGRATION_CHECKLIST.md).
