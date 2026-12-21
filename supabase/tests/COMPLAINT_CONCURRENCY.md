# Isolated complaint concurrency procedure

Run only on a disposable local or separately authorized isolated Supabase database with the six migrations applied. Use two independent `psql` connections as the local database owner. The statements below deliberately hold locks across terminal commands and commit fixtures. Discard the isolated database after testing.

In session A, create and commit the fixtures once:

```sql
insert into auth.users(id,email_confirmed_at)
values ('00000000-0000-4000-8000-000000000331',now());
insert into public.complaint_categories(id,name,slug)
values ('00000000-0000-4000-8000-000000000332','Isolated test','isolated-test');
```

For each case, start the following block in session A and leave its transaction open. Use a different first key for each case. Start the same block in session B in a separate terminal so its RPC waits. Commit A promptly, then verify and commit B. Use a fresh key for each case to avoid the rolling quota.

```sql
begin;
set local lock_timeout = '8s';
set local statement_timeout = '12s';
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000331',true);
select * from public.civic_create_complaint('concurrency-fixture-01','Test road','Synthetic isolated case',
 '00000000-0000-4000-8000-000000000332');
-- Run COMMIT only after the other session starts its conflicting call.
```

- Same key and payload. A returns a new receipt. B returns the same ID as a replay. One complaint and one initial history row exist.
- Different keys. Use a different key in B. Both return new receipts with different IDs. Each has one initial history row.
- Same key and different title. Use the same key and a different title in B. B fails with CC409. Roll back B and verify one complaint/history pair.
- Account suspension. In A, as the local owner, replace the RPC with an UPDATE of the fixture profile to suspended and hold the lock. B uses a fresh key, waits, then fails with CC403 after A commits. Roll back B and restore the profile between scenarios.
- Category deactivation. In A, as the local owner, replace the RPC with an UPDATE of the fixture category to inactive and hold the lock. B uses a fresh key, waits, then fails with CC422 after A commits. Roll back B and restore the category.
- Initial history failure. Add a check constraint to history that rejects this fixture actor, then call the RPC with a fresh key from an authenticated session. Roll back the failed request and verify there is no complaint, idempotency metadata or history for that key. Remove the isolated test constraint.

As the database owner, check the committed outcomes after each case:

```sql
select c.id, c.complaint_number, c.title, c.created_at, count(h.id) as history_count
from public.complaints c
left join public.complaint_status_history h
  on h.complaint_id=c.id and h.previous_status is null and h.new_status='submitted'
where c.citizen_id='00000000-0000-4000-8000-000000000331'
group by c.id
order by c.created_at,c.id;
```
