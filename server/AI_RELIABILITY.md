# AI reliability

One overall provider deadline is bounded by 20 seconds. A transient upstream error may get one jittered retry, subject to the original deadline and remaining budget. Auth failures, quota denial, safety refusal and invalid output receive no retry. Three consecutive failed operations, or a permanent or quota failure, trigger a 60-second cooldown. The local abort limits the API wait. Provider work already received may continue and consume quota. The general health endpoints and manual reporting remain independent.
