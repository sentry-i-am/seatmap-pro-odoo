/**
 * Stand-in for the @seatmap.pro/renderer module in browser tours, which run without network access.
 * It draws one button per seat that Odoo sells and calls the same callbacks as the renderer.
 */
export class SeatmapBookingRenderer {
    constructor(el, options) {
        this.el = el;
        this.options = options;
        this.selected = new Set();
    }

    async loadEvent(eventId) {
        this.eventId = eventId;
    }

    setExternalPrices(prices) {
        this.el.replaceChildren(
            ...prices.map(({ id }) => {
                const button = document.createElement("button");
                button.type = "button";
                button.className = "btn btn-outline-secondary m-1";
                button.dataset.seatId = id;
                button.textContent = id;
                button.addEventListener("click", () => this.toggle(id, button));
                return button;
            })
        );
    }

    toggle(id, button) {
        const seat = { id };
        if (this.selected.has(id)) {
            if (this.options.onSeatDeselect(seat)) {
                this.selected.delete(id);
                button.classList.remove("active");
            }
        } else if (this.options.onSeatSelect(seat)) {
            this.selected.add(id);
            button.classList.add("active");
        }
    }

    updateSeatLocks(isLocked) {
        for (const button of this.el.querySelectorAll("button[data-seat-id]")) {
            button.disabled = isLocked({ id: Number(button.dataset.seatId) });
        }
    }
}
