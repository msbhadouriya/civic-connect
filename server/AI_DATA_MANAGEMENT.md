# AI data management

Pre-submission results are transient. The private `store_ai_receipt` operation supports a future complaint-associated write for an active verified owner and approved category. It stores only model, prompt and schema versions, category, advisory severity and duration. The operation UUID provides stable replay for equivalent inputs. The SQL boundary has no user or generic service-role grant. Runtime writes and Citizen log retrieval are deferred. A future trusted writer needs separate authorization, verified result association and an approved retention schedule.
