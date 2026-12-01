import publicWidget from "@web/legacy/js/public/public_widget";
import { _t } from "@web/core/l10n/translation";
import { rpc } from "@web/core/network/rpc";
import { session } from "@web/session";
import { ReCaptcha } from "@google_recaptcha/js/recaptcha";

/**
 * Shows the Seatmap Pro venue map and sends the chosen seats into the standard Odoo
 * registration flow. Only seats that Odoo lists as free can be selected. Each click
 * holds the seat on the server, so two buyers cannot take the same seat.
 *
 * Odoo 18.0 opens the attendee form from the ticket form widget of website_event. This
 * widget opens the same form the same way: reCAPTCHA token, optional Turnstile, and a
 * Bootstrap modal.
 */
publicWidget.registry.SeatmapSeatPicker = publicWidget.Widget.extend({
    selector: ".o_seatmap_pro_picker",
    events: {
        "click .o_seatmap_pro_submit": "_onSubmitClick",
    },

    init() {
        this._super(...arguments);
        this._recaptcha = new ReCaptcha();
        this.notification = this.bindService("notification");
        // website_cf_turnstile is optional, as in website_event.
        if (session.turnstile_site_key) {
            const { turnStile } = odoo.loader.modules.get("@website_cf_turnstile/js/turnstile");
            this._turnstile = turnStile;
        }
    },

    async willStart() {
        await this._super(...arguments);
        this._recaptcha.loadLibs();
        this.config = JSON.parse(this.el.dataset.seatmapConfig);
        this.seats = new Map(Object.entries(this.config.seats).map(([id, seat]) => [Number(id), seat]));
        this.selected = new Map();
        this.busy = false;
        this.format = new Intl.NumberFormat(document.documentElement.lang || undefined, {
            style: "currency",
            currency: this.config.currency,
        });
        const { SeatmapBookingRenderer } = await import(this.config.rendererUrl);
        this.renderer = new SeatmapBookingRenderer(this.el.querySelector(".o_seatmap_pro_map"), {
            publicKey: this.config.publicKey,
            baseUrl: this.config.apiUrl,
            lockedSeatsFilter: (seat) => !this.seats.has(seat.id),
            onSeatSelect: (seat) => this._onSeatSelect(seat),
            onSeatDeselect: (seat) => this._onSeatDeselect(seat),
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
    },

    start() {
        this._render();
        return this._super(...arguments);
    },

    //--------------------------------------------------------------------------
    // Private
    //--------------------------------------------------------------------------

    _render() {
        const submitEl = this.el.querySelector(".o_seatmap_pro_submit");
        submitEl.disabled = this.selected.size === 0 || this.busy;
        this.el.querySelector(".o_seatmap_pro_summary").textContent = this._summary();
    },

    _summary() {
        if (!this.selected.size) {
            return "";
        }
        const total = [...this.selected.values()].reduce((sum, seat) => sum + seat.price, 0);
        return this.config.labels.selected
            .replace("{count}", this.selected.size)
            .replace("{total}", this.format.format(total));
    },

    _showMessage(text) {
        const messageEl = this.el.querySelector(".o_seatmap_pro_message");
        messageEl.textContent = text;
        messageEl.classList.toggle("d-none", !text);
    },

    _lock(seatIds, release = false) {
        return rpc(this.config.lockUrl, { seat_ids: seatIds, release });
    },

    /**
     * Seats that the server refused are removed from the map's free seats.
     */
    _markTaken(seatIds) {
        const labels = seatIds.map((id) => this.seats.get(id)?.label || String(id)).join(", ");
        for (const id of seatIds) {
            this.seats.delete(id);
            this.selected.delete(id);
        }
        this.renderer.updateSeatLocks((seat) => !this.seats.has(seat.id));
        this._showMessage(this.config.labels.taken.replace("{seats}", labels));
        this._render();
    },

    _onSeatSelect(seat) {
        const seatData = this.seats.get(seat.id);
        if (!seatData) {
            return false;
        }
        if (this.selected.size >= this.config.maxSeats) {
            this._showMessage(this.config.labels.tooMany.replace("{max}", this.config.maxSeats));
            return false;
        }
        this.selected.set(seat.id, seatData);
        this._showMessage("");
        this._render();
        this._lock([seat.id]).then((result) => {
            if (result.taken.length) {
                this._markTaken(result.taken);
            }
        });
        return true;
    },

    _onSeatDeselect(seat) {
        this.selected.delete(seat.id);
        this._render();
        this._lock([seat.id], true);
        return true;
    },

    /**
     * Opens the attendee form like website_event's EventRegistrationForm does in Odoo 18.0.
     */
    _openAttendeeModal(html) {
        const modalEl = new DOMParser().parseFromString(html, "text/html").body.firstChild;
        const formEl = modalEl.querySelector("form#attendee_registration");
        const onClose = () => modalEl.remove();
        modalEl.querySelector(".js_goto_event")?.addEventListener("click", onClose);
        modalEl.querySelector(".btn-close")?.addEventListener("click", onClose);
        formEl.addEventListener("submit", async (ev) => {
            ev.preventDefault();
            const recaptchaToken = await this._recaptcha.getToken("website_event_registration");
            if (recaptchaToken.error) {
                this.notification.add(recaptchaToken.error, {
                    type: "danger",
                    title: _t("Error"),
                    sticky: true,
                });
                return false;
            }
            const tokenInput = document.createElement("input");
            tokenInput.setAttribute("name", "recaptcha_token_response");
            tokenInput.setAttribute("type", "hidden");
            tokenInput.setAttribute("value", recaptchaToken.token);
            formEl.appendChild(tokenInput);
            formEl.submit();
        });
        if (this._turnstile) {
            // The Turnstile container must be in the document before it renders.
            modalEl.addEventListener("shown.bs.modal", () => {
                const turnstileNodes = this._turnstile.addTurnstile("website_event_registration");
                this._turnstile.addSpinnerNoMangle(formEl.querySelector("button[type=submit]"));
                turnstileNodes.prependTo(formEl.querySelector("div.modal-footer"));
                this._turnstile.renderTurnstile(turnstileNodes);
            });
        }
        Modal.getOrCreateInstance(modalEl, { backdrop: "static", keyboard: false }).show();
    },

    //--------------------------------------------------------------------------
    // Handlers
    //--------------------------------------------------------------------------

    async _onSubmitClick(ev) {
        ev.preventDefault();
        ev.stopPropagation();
        this.busy = true;
        this._render();
        try {
            const params = { seatmap_seat_ids: [...this.selected.keys()].join(",") };
            const result = await rpc(this.config.registrationUrl, params);
            if (typeof result === "string") {
                this._openAttendeeModal(result);
            } else if (result && result.taken) {
                this._markTaken(result.taken);
            }
        } finally {
            this.busy = false;
            this._render();
        }
    },
});

export default publicWidget.registry.SeatmapSeatPicker;
