# AI cost controls

Each backend process admits up to two concurrent image requests, three attempts per Citizen per minute, 20 per Citizen per UTC day and 100 per UTC day overall. A retry consumes the same quota counters. Rejected uploads may consume a reservation. The API limits output to 2,048 tokens by default. The limits reset across restarts and do not implement distributed quotas. Configure account budgets and quota protection before a multi-instance or paid deployment.
