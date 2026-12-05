import { ProductScreen } from "@point_of_sale/app/screens/product_screen/product_screen";
import { makeAwaitable } from "@point_of_sale/app/utils/make_awaitable_dialog";
import { patch } from "@web/core/utils/patch";
import { _t } from "@web/core/l10n/translation";
import { EventConfiguratorPopup } from "@pos_event/app/components/popup/event_configurator_popup/event_configurator_popup";
import { SeatmapSeatPopup } from "./seat_popup/seat_popup";

/**
 * For an event with a Seatmap Pro map, the seat map replaces the ticket quantity popup of
 * pos_event. The rest of the pos_event flow is unchanged: attendee questions, one line per
 * ticket, one registration per attendee. Each registration then gets the seat it was sold for.
 */
patch(ProductScreen.prototype, {
    async addProductToOrder(product) {
        const event = product.event_id;
        if (!event?.seatmap_enabled) {
            return await super.addProductToOrder(...arguments);
        }
        if (event.is_multi_slots) {
            this.notification.add(_t("Seats for events with time slots are sold on the website."), {
                type: "danger",
            });
            return;
        }
        const order = this.pos.getOrder();
        const seats = await makeAwaitable(this.dialog, SeatmapSeatPopup, {
            event,
            orderUuid: order.uuid,
        });
        if (!seats?.length) {
            return;
        }
        const seatsByTicket = new Map();
        for (const seat of seats) {
            if (!seatsByTicket.has(seat.ticketId)) {
                seatsByTicket.set(seat.ticketId, []);
            }
            seatsByTicket.get(seat.ticketId).push(seat);
        }
        const known = new Set(order.lines.flatMap((line) => line.event_registration_ids));
        this.pos.seatmapTicketSelection = [...seatsByTicket.entries()].map(([ticketId, ticketSeats]) => {
            const ticket = this.pos.models["event.event.ticket"].get(ticketId);
            return { product_id: ticket.product_id, ticket_id: ticket, qty: ticketSeats.length };
        });
        try {
            await super.addProductToOrder(...arguments);
        } finally {
            this.pos.seatmapTicketSelection = null;
        }
        const added = order.lines
            .flatMap((line) => line.event_registration_ids)
            .filter((registration) => !known.has(registration));
        if (!added.length) {
            await this.pos.data.call("event.event", "seatmap_pos_lock", [
                [event.id],
                seats.map((seat) => seat.seatId),
                order.uuid,
                true,
            ]);
            return;
        }
        const labelsByLine = new Map();
        for (const registration of added) {
            const seat = seatsByTicket.get(registration.event_ticket_id?.id)?.shift();
            if (!seat) {
                continue;
            }
            registration.update({ seatmap_pos_seat: seat.seatId, seatmap_seat_label: seat.label });
            const line = registration.pos_order_line_id;
            labelsByLine.set(line, [...(labelsByLine.get(line) || []), seat.label]);
        }
        for (const [line, labels] of labelsByLine) {
            line.setCustomerNote(labels.join("; "));
        }
    },
});

/**
 * The seat map already decided the tickets and their quantities: the quantity popup passes
 * them on without showing.
 */
patch(EventConfiguratorPopup.prototype, {
    setup() {
        super.setup();
        const selection = this.pos.seatmapTicketSelection;
        if (selection) {
            this.props.getPayload(selection);
            this.props.close();
        }
    },
});
