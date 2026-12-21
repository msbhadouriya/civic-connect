# Six-minute presentation walkthrough

The hosted category selector is ready. The owner can sign in, review the [synthetic road image](civic-connect-demo-test-road.png), approve a test location and submit one private record titled **DEMO TEST — Road Surface Damage** under **Roads & Potholes**. Use a description that identifies it as a college verification record. Once submitted, open the case from My Complaints, verify its initial status timeline and download the private evidence through the app. Leave genuine screenshots out of presentation materials until that verification is complete.

| Time | Demonstration |
| --- | --- |
| 0:00–0:45 | Introduce SIH25031, show the homepage, then use How It Works to explain reporting and tracking. |
| 0:45–1:30 | Sign in directly as a verified Citizen when authorized. Explain email verification and the backend identity check. |
| 1:30–2:45 | Show the existing report interface. Select an authorized photo, enter a title and description, and confirm location. Explain optional AI consent and the manual fallback. |
| 2:45–3:45 | Explain public duplicate screening, deferred official jurisdiction and pending routing. With an approved category and test authorization, submit and show the Civic Connect reference and evidence state. |
| 3:45–4:45 | Open My Complaints, show the status timeline, private evidence and Notifications. Explain how evidence retry keeps the same complaint. |
| 4:45–6:00 | Show the architecture and access boundaries. Explain the synthetic Gemini test and limits of its conclusions, then show the [integration checklist](../supabase/FINAL_INTEGRATION_CHECKLIST.md). |

If hosted prerequisites are missing, walk through the screenshots with the `simulated-` prefix. These were captured in an isolated browser with intercepted authentication and API responses. Homepage and login captures use the normal local app. The simulated sequence illustrates the UI and failure recovery. Hosted submission, Storage finalization and government forwarding should only be described according to actual verification.

[Homepage](screenshots/homepage-1440.jpg) · [Login](screenshots/login-1440.jpg) · [Simulated dashboard](screenshots/simulated-dashboard.jpg) · [Simulated evidence recovery result](screenshots/simulated-confirmation.jpg) · [Simulated details](screenshots/simulated-complaint-details.jpg)
