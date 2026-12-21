# Admin architecture and handoff

Step 06.1 is a development-only frontend preview within the existing React and Vite application. `App.tsx` lazily loads the preview only when the Vite development flag and the dedicated hash prefix both match. The preview mounts outside the Citizen authentication provider. The production build does not include preview code, navigation or fixtures. The planned protected `/admin` routes are reserved for Step 06.2.

| File | Responsibility |
| --- | --- |
| `src/admin/AdminPreview.tsx` | Route matching, shell, header, sidebar, breadcrumbs, search and local UI state |
| `src/admin/components.tsx` | Shared headers, cards, fields, table, pagination, status and priority indicators, dialogs, error/empty/loading states and timeline |
| `src/admin/operations.tsx` | Overview, analytics, complaint list and details, verification, departments and resolution queue |
| `src/admin/management.tsx` | Citizen directory, audit log, notifications and Settings |
| `src/admin/IssueMap.tsx` | Interactive Leaflet schematic, filter and selection state |
| `src/admin/contracts.ts` and `demo.ts` | Typed view contracts and isolated synthetic fixtures |
| `src/admin/admin.css` | Styles scoped to the preview shell |

Demo views issue no Admin API, Supabase, Storage or Gemini requests. The map uses schematic coordinates and local vector layers with attribution. The sample image is a local synthetic fixture. The sidebar mode is the only persistent preview preference. Read states and draft remarks live in memory. The existing Citizen session remains independent.

Step 06.2 requires a separately verified Admin identity, server-side role and account checks, route authorization, narrowly scoped data contracts and existing RLS boundaries. Authorization must be tested before wiring protected reads or mutations. Required future services include complaint and evidence review, departments, resolutions, Citizen management, analytics, notifications and audit. Actual role provisioning, hosted administrative operations and privileged evidence access remain outside this milestone.
