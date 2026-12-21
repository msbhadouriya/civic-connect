# Development completion notifications

At the end of every assigned Civic Connect development task, run the Windows PowerShell notification script from the repository root before sending the final response. Use the current development step number and the name of the task actually performed. If the assignment has no numbered step, use `Unnumbered` as the step value.

```powershell
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File ".\scripts\Notify-DevelopmentCompletion.ps1" -Step "03.1" -Task "Backend Foundation" -Status Success
```

- Use `Success` only after all required implementation and testing steps pass.
- Use `Failure` when implementation fails or a required test fails and the failure is unresolved.
- Use `Partial` when required implementation or checks are blocked or deferred and there is no unresolved implementation or test failure.

Base the status on the work actually completed. Run the notification once for the final outcome. If playback fails, report the notification error alongside the actual development outcome.
