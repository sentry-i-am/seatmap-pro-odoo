import { Component, onMounted, useRef, useState } from "@odoo/owl";
import { Dialog } from "@web/core/dialog/dialog";
import { _t } from "@web/core/l10n/translation";
import { usePos } from "@point_of_sale/app/hooks/pos_hook";

/**
 * The Seatmap Pro venue map in the register. Only seats that Odoo lists as free can be
 * selected, and each click holds the seat on the server for the current POS order, so the
 * website cannot sell it meanwhile. The map needs the network: without it the dialog shows
 * an error and sells nothing.
 */
export class SeatmapSeatPopup extends Component {
    static template = "seatmap_pro_pos.SeatmapSeatPopup";
    static components = { Dialog };
    static props = ["event", "orderUuid", "getPayload", "close"];

    setup() {
        this.pos = usePos();
        this.mapRef = useRef("map");
        this.selected = new Map();
        this.state = useState({ loading: true, error: "", message: "", count: 0, total: 0 });
        onMounted(() => this.loadMap());
    }

    get title() {
        return _t("Choose seats for %s", this.props.event.name);
    }

    get summary() {
        if (!this.state.count) {
            return "";
        }
        return _t("Selected seats: %(count)s, total %(total)s", {
            count: this.state.count,
            total: this.env.utils.formatCurrency(this.state.total),
        });
    }

    lock(seatIds, release = false) {
        return this.pos.data.call("event.event", "seatmap_pos_lock", [
            [this.props.event.id],
            seatIds,
            this.props.orderUuid,
            release,
        ]);
    }

    async loadMap() {
        try {
            this.config = await this.pos.data.call("event.event", "seatmap_pos_config", [
                [this.props.event.id],
                this.props.orderUuid,
            ]);
            if (!this.config) {
                this.state.error = _t("Seat sales for this event are closed.");
                return;
            }
            this.seats = new Map(
                Object.entries(this.config.seats).map(([id, seat]) => [Number(id), seat])
            );
            const { SeatmapBookingRenderer } = await import(this.config.rendererUrl);
            this.renderer = new SeatmapBookingRenderer(this.mapRef.el, {
                publicKey: this.config.publicKey,
                baseUrl: this.config.apiUrl,
                lockedSeatsFilter: (seat) => !this.seats.has(seat.id),
                onSeatSelect: (seat) => this.onSeatSelect(seat),
                onSeatDeselect: (seat) => this.onSeatDeselect(seat),
            });
            await this.renderer.loadEvent(this.config.eventId);
            this.renderer.setExternalPrices(
                [...this.seats.entries()].map(([id, seat]) => ({
                    id,
                    seatKey: "",
                    price: seat.price,
                    priceId: seat.ticketId,
                }))
            );
            this.renderer.updateSeatLocks((seat) => !this.seats.has(seat.id));
        } catch {
            this.state.error = _t(
                "The seat map could not be loaded. Check the connection and try again."
            );
        } finally {
            this.state.loading = false;
        }
    }

    updateSelection() {
        const seats = [...this.selected.values()];
        this.state.count = seats.length;
        this.state.total = seats.reduce((sum, seat) => sum + seat.price, 0);
    }

    markTaken(seatIds) {
        const labels = seatIds.map((id) => this.seats.get(id)?.label || String(id)).join(", ");
        for (const id of seatIds) {
            this.seats.delete(id);
            this.selected.delete(id);
        }
        this.renderer.updateSeatLocks((seat) => !this.seats.has(seat.id));
        this.state.message = _t("Someone else has just taken these seats: %s.", labels);
        this.updateSelection();
    }

    onSeatSelect(seat) {
        const seatData = this.seats.get(seat.id);
        if (!seatData) {
            return false;
        }
        if (this.selected.size >= this.config.maxSeats) {
            this.state.message = _t("You can choose up to %s seats at once.", this.config.maxSeats);
            return false;
        }
        this.selected.set(seat.id, seatData);
        this.state.message = "";
        this.updateSelection();
        this.lock([seat.id]).then((result) => {
            if (result.taken.length) {
                this.markTaken(result.taken);
            }
        });
        return true;
    }

    onSeatDeselect(seat) {
        this.selected.delete(seat.id);
        this.updateSelection();
        this.lock([seat.id], true);
        return true;
    }

    confirm() {
        this.props.getPayload(
            [...this.selected.entries()].map(([seatId, seat]) => ({
                seatId,
                ticketId: seat.ticketId,
                label: seat.label,
            }))
        );
        this.props.close();
    }

    cancel() {
        if (this.selected.size) {
            this.lock([...this.selected.keys()], true);
        }
        this.props.close();
    }
}
