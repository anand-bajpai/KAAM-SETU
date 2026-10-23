# KaamSetu v7 — welcome hero responsive; bottom bar without Services

- Welcome hero is a two-column layout (text | worker photo), not an overlay. The photo
  never covers the text at any phone width.
- Photo width scales with the screen (96px on 320px phones, up to 168px).
- Trust points wrap instead of truncating on narrow screens.
- A "Verified" tag sits on the photo.
- Bottom bar: Home, Bookings, Payments. Services is still reachable from Home ("All services" / categories).

Checked at 320, 360, 390 and 430px: no overlap of photo and text, no horizontal scroll.
Frontend: 55 tests pass, build passes, lint warnings unchanged (19, all pre-existing).
