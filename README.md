# Seatmap Pro seating for Odoo Events

This Odoo module lets buyers pick seats on a [Seatmap Pro](https://seatmap.pro) venue map when they register
for an event on your Odoo website. Tickets, prices, the cart, payment, and attendees stay in Odoo. Seatmap Pro
supplies the venue drawing and the map the buyer clicks on.

The technical name of the module is `seatmap_pro_event`. It depends on `website_event_sale`.

**Status:** early version for Odoo 18.0, ported from the `19.0` branch. The module's 39 tests pass on Odoo
18.0 Community (commit `5794ead`). With the module installed, the tests of `event_sale` and
`website_event_sale` also pass; their browser tours were skipped on the test machine. A scripted purchase of
three seats on a local server, paid with the Odoo demo payment provider, confirmed the order and gave each
attendee its seat. On 05.12.2026 the same purchase passed in a browser on Odoo 18.0: the seat page loaded the
renderer, three seats went to the cart, the demo payment confirmed the order, and the seats were taken for a new
visitor. That test server had no Seatmap Pro account, so the venue map itself has not been drawn on 18.0 yet.

## What you need

- You have a Seatmap Pro account. Its settings give you an organization token and a public key.
- The venue is drawn in the Seatmap Pro editor, and an event on that venue is published.
- You run Odoo 18.0 on your own server or on Odoo.sh, with the **Events** and **eCommerce** apps.
  Odoo Online cannot load modules that contain Python code, so this module does not work there.

## Install

1. Put the `seatmap_pro_event` folder into a directory on your Odoo `addons_path`.
2. Restart Odoo.
3. In **Apps**, select **Update Apps List**, search for **Seatmap Pro**, and select **Activate**.

The module needs only the Python packages that Odoo already installs.

On Odoo.sh, add this repository to your project as a Git submodule, or copy the folder into your project
repository. Odoo.sh builds the branch, and you activate the module in **Apps**.

## Connect Seatmap Pro

1. Go to **Events** > **Configuration** > **Settings**. You need the **Administration / Settings** access right.
2. In the **Seatmap Pro** block, paste the organization token and the public key.
3. Select **Save**.

The token field is write-only: Odoo stores the token and never sends it back to a browser, including the
administrator's. To replace the token, paste a new one.

## Set up an event

1. Open the event and go to the **Seatmap Pro** tab.
2. Enter the ID of the Seatmap Pro event and select **Load venue**. Odoo stores one record per seat, with its
   sector, row, and number.
3. Each Seatmap Pro pricing zone appears in the list below. Choose the Odoo ticket sold for each zone. Seats in
   a zone without a ticket are not for sale.

A seat keeps its record when you edit the venue in Seatmap Pro and load it again. If the new venue removes a
seat that is already booked, Odoo refuses the import and keeps the old seats.

On the same tab, **Seat hold (minutes)** sets how long a seat stays reserved for a buyer. The default is 15.

## What the buyer sees

On the event page, the **Register** button becomes **Choose seats** and opens the seat map. Only seats that are free in Odoo can be selected, and they
show the price of the mapped ticket.

When the buyer continues, Odoo shows its usual attendee form with one attendee per seat. The seats go to the
cart as one order line per seat, and each attendee record keeps its seat. The seat appears on the order line,
in the attendee list, and on the attendee form in the back end.

Free tickets skip the cart, as they do in standard Odoo, and the attendees are confirmed at once.

## How seats are held

Standard Odoo keeps cart attendees in draft and does not count them against capacity. This module adds three
safeguards so that two buyers cannot get the same seat:

- A click on the map holds the seat on the server for the hold time. Another buyer cannot select it meanwhile.
- A scheduled action runs every minute. When a hold expires and the order is not being paid, it removes the
  seat's line and attendee from the cart and frees the seat.
- Before payment, Odoo checks every seat in the cart again. An expired hold is renewed if the seat is still
  free. If the seat is taken, the buyer cannot pay and is asked to choose another seat.

The database also refuses a second attendee for the same seat, unless the first one is cancelled.

## Privacy and security notes

- The renderer is the published npm package `@seatmap.pro/renderer`, version 1.75.0. The seat page loads it
  from `cdn.jsdelivr.net`.
- The renderer reads the venue from the Seatmap Pro public API with the public key and the event ID.
- The organization token stays on your server. Only users with the **Administration / Settings** access right
  can change it, and no page or settings form sends it to a browser.
- The server sends the organization token only to `booking.seatmap.pro` over HTTPS and does not follow
  redirects. If you run Seatmap Pro on premise, the server administrator lists its Booking API host in the
  `SEATMAP_PRO_ALLOWED_API_HOSTS` environment variable, for example
  `SEATMAP_PRO_ALLOWED_API_HOSTS=seatmap.example.com`. The **Booking API** setting accepts only these hosts.
- Odoo 18.0 does not send a Content Security Policy for website pages. If your reverse proxy adds one, allow
  scripts from `https://cdn.jsdelivr.net`, connections to that host and to your Booking API host, and images
  over `https:` for the venue background.

## Limitations

- The module covers the website. Seat selection in Point of Sale and in back-end sales orders is not
  supported yet.
- The price on the map is the ticket's price. Pricelists and discounts apply in the cart.
- Standing areas from Seatmap Pro are not imported.
- A buyer can hold up to 30 seats at once, the Odoo 19.0 limit for one registration.
- The module's own texts are in English.

## Other Odoo versions

The `19.0` and `20.0` branches of this repository carry the module for Odoo 19.0 and 20.0. This branch differs
from `19.0` in these points:

- Odoo 18.0 has no event time slots, so a seat is held and booked once per event.
- The seat map is a legacy public widget, because Odoo 18.0 has no website interactions.
- The cart calls use `_cart_update`, because Odoo 18.0 has no `_cart_add`.
- The database rule for one attendee per seat is an exclusion constraint, because the Odoo 18.0 ORM has no
  partial unique index.

## Security

Report security issues to hello@seatmap.pro and do not open a public issue for them.

## Development

Run the tests with Odoo's test runner on a database that has `website_event_sale` installed:

```bash
odoo-bin -d <database> -i seatmap_pro_event --test-enable --test-tags /seatmap_pro_event --stop-after-init
```

The tests replace the Booking API with a local fake, so they make no network calls.

## License

The module is licensed under the Apache License 2.0. Its manifest says `Other OSI approved licence`, because
the Odoo license list has no Apache-2.0 entry. The Seatmap Pro renderer and services are covered by the
[Seatmap Pro terms of service](https://seatmap.pro/tos/).
