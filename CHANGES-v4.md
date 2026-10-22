# KaamSetu v4 — worker phone UX + document verification

## Worker phone header and menu (frontend/src/components/Navbar)
- Hamburger replaced by the worker's avatar. Bell sits next to it.
- Worker's city shown under the KaamSetu logo (phone only).
- Avatar menu: Profile, Settings, Verify documents, Help, Change password, Logout.
  Removed: duplicate Dashboard entries, My Jobs, Earnings, Reviews, About, How it works,
  Blog, Contact, and the Hindi toggle (it only changed its own label, no translations).

## Bottom tab bar (components/dashboard/WorkerBottomNav.jsx)
- Overview and Earnings only. Jobs opens from the "New requests" card on Overview.
- The old pill bar is hidden on phones (AdminPanelLayout `mobileTabs={false}`). Desktop sidebar unchanged.

## Document verification
- Worker: /worker/verification — Aadhaar (required), PAN and skill certificate (optional).
  JPEG/PNG/WEBP/PDF up to 5MB; re-upload replaces the file.
- Admin: "Documents" button on each worker in Worker Management. Files open through a
  5-minute signed link. Admins only see workers in their managed cities.
- Backend: models/WorkerDocument.js (separate collection, never returned by public
  worker APIs), middleware uploadSingleDocument, GET/POST /workers/me/documents,
  GET /workers/:id/documents. Cloudinary assets are type "private".

## Tests
- Backend: 436 unit tests pass (7 new in controllers/__tests__/workerDocuments.unit.test.js).
- Frontend: 54 tests pass; production build passes; no new lint warnings.

## Needs confirming
- Document list (Aadhaar required; PAN and certificate optional).
- Privacy wording on the verification page.
- Cloudinary must be configured in the target environment; otherwise uploads return 503.
