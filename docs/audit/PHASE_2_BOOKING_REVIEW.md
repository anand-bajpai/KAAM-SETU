# Phase 2 (booking workflow) review

Verified with the code and the backend integration suite (131 tests, run against a MongoDB replica
set and Redis).

## Status transitions

| Transition | Guard | Race protection |
|---|---|---|
| create → pending | customer only; duplicate open booking returns the existing one | duplicate check on open statuses |
| pending → accepted | assigned worker only, worker must be approved | atomic update: `status: "pending", worker: <assigned>` |
| pending → rejected | assigned worker or admin | atomic conditional update |
| accepted → in_progress | assigned worker or admin | atomic update on `accepted` + worker |
| in_progress → completed | assigned worker or admin; final price required | atomic update on `in_progress` + worker |
| pending or accepted → cancelled | customer only | atomic update restricted to pending or accepted |

A booking always has a worker (`required: true` in the schema), so cancel notifications always have a
recipient.

## Race and reassignment tests (integration)

Covered by `bookingStateRaces.integration.test.js`: the old worker cannot accept, reject, start or
complete a booking after it was reassigned; the current worker still can; an admin cancel cannot
overwrite a booking completed after the admin loaded it; an admin assign cannot reassign a booking
whose state changed.

## Notifications

| Event | Recipient |
|---|---|
| New booking | assigned worker, plus admins for the city |
| Accepted, rejected, started, completed | customer |
| Cancelled by customer | assigned worker |

## Changed in this pass

- `cancelBooking` and `rejectBooking`: reasons are trimmed and capped at 500 characters, and non-text
  input is dropped (`cleanStatusReason`, tested).
- `sendNotification`: returns `null` and logs a warning when neither a recipient nor a room is given,
  instead of throwing (tested). The first draft of this change had a missing `logger` import; the test
  caught it before packaging.

## Open items

- Booking price changes after a payment order exists are not reconciled. A payment can only start for
  a completed booking, so this is a narrow window, but it is worth a note in the admin runbook.
- Refunds are manual (no refund endpoint). Cancellation never touches money, because payment only
  starts after completion.
- End-to-end booking tests in a real browser have not been run.
