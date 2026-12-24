# Admin Preview

Open [Admin Preview](http://127.0.0.1:5173/#/admin-preview) with the Vite development server. Overview and All Complaints read live data through an admin-only Supabase function. An existing active administrator account is required. The remaining design routes use sample data.

The navy sidebar groups the workspace, operations and management sections. Collapse it on desktop or open the navigation drawer on tablet and mobile. Search the sample complaints, open a detail, and enlarge synthetic evidence. The notification inbox supports temporary read state. Analytics can export a file explicitly named as sample data.

| Section | Development hash |
| --- | --- |
| Overview | `#/admin-preview` |
| All Complaints | `#/admin-preview/complaints` |
| Complaint Details | `#/admin-preview/complaints/DEMO-1042` |
| Verification Centre | `#/admin-preview/verification` |
| Departments | `#/admin-preview/departments` |
| Resolution Management | `#/admin-preview/resolution` |
| Issue Map | `#/admin-preview/map` |
| Citizen Management | `#/admin-preview/citizens` |
| Analytics & Reports | `#/admin-preview/analytics` |
| Notifications | `#/admin-preview/notifications` |
| Audit Logs | `#/admin-preview/audit-logs` |
| Settings | `#/admin-preview/settings` |

See the [architecture and handoff](ADMIN_ARCHITECTURE.md), [design system](ADMIN_DESIGN_SYSTEM.md) and [verification report](ADMIN_FRONTEND_TEST_REPORT.md).
