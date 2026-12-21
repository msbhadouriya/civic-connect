# Gemini provider

The backend uses Google Gen AI SDK version 3.7.0. Its Node engine requires Node 22 or newer and the repository uses Node 24. The adapter sends one inline WebP and a structured response schema through the configured Gemini Developer API model. The model is required explicitly to avoid assuming project, account or tier availability. Type checking and injected-provider tests passed. Live model capability, project quota and latency require a configured account.

See [structured output](https://ai.google.dev/gemini-api/docs/structured-output), [image understanding](https://ai.google.dev/gemini-api/docs/image-understanding) and [project rate limits](https://ai.google.dev/gemini-api/docs/rate-limits).
