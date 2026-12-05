import { registry } from "@web/core/registry";
import * as wsTourUtils from "@website_sale/js/tours/tour_utils";

registry.category("web_tour.tours").add("seatmap_pro_event_buy_seats", {
    steps: () => [
        {
            content: "Open the seat map",
            trigger: 'a:contains("Choose seats")',
            run: "click",
            expectUnloadPage: true,
        },
        {
            content: "Choose a Standard seat",
            trigger: ".o_seatmap_pro_map button[data-seat-id='1000']:enabled",
            run: "click",
        },
        {
            content: "Choose a Premium seat",
            trigger: ".o_seatmap_pro_map button[data-seat-id='1002']:enabled",
            run: "click",
        },
        {
            content: "A seat held by someone else cannot be chosen",
            trigger: ".o_seatmap_pro_map:not(:has(button[data-seat-id='1001']:enabled))",
        },
        {
            content: "Continue to the attendee form",
            trigger: ".o_seatmap_pro_submit:enabled",
            run: "click",
        },
        {
            content: "The attendee form lists the seats",
            trigger: ".modal.show form#attendee_registration .o_seatmap_pro_seats:contains('Stalls, Row B, Seat 1')",
        },
        {
            trigger: ".modal.show input[name*='1-name']",
            run: "edit Seat Buyer One",
        },
        {
            trigger: ".modal.show input[name*='1-email']",
            run: "edit one@example.com",
        },
        {
            trigger: ".modal.show input[name*='2-name']",
            run: "edit Seat Buyer Two",
        },
        {
            trigger: ".modal.show input[name*='2-email']",
            run: "edit two@example.com",
        },
        {
            content: "Validate the attendees",
            trigger: ".modal.show button[type=submit]",
            run: "click",
            expectUnloadPage: true,
        },
        wsTourUtils.goToCart({ quantity: 2 }),
        {
            content: "Each seat has its own cart line",
            trigger: "#cart_products:contains('Stalls, Row A, Seat 1'):contains('Stalls, Row B, Seat 1')",
        },
    ],
});
