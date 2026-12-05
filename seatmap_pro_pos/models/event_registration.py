from odoo import _, api, fields, models
from odoo.exceptions import ValidationError

from .event_event import POS_OWNER_PREFIX


class EventRegistration(models.Model):
    _inherit = 'event.registration'

    # The register cannot send a link to a seat record it never loaded, so it sends the Seatmap Pro seat ID.
    seatmap_pos_seat = fields.Integer(
        string='Seatmap Pro seat ID from the register', copy=False,
        help='Seat chosen on the map in the Point of Sale. Odoo links the attendee to that seat on creation.',
    )

    @api.model
    def _load_pos_data_fields(self, config):
        return super()._load_pos_data_fields(config) + ['seatmap_pos_seat', 'seatmap_seat_label']

    @api.model_create_multi
    def create(self, vals_list):
        for vals in vals_list:
            if vals.get('seatmap_pos_seat') and vals.get('pos_order_line_id') and not vals.get('seatmap_seat_id'):
                vals['seatmap_seat_id'] = self._seatmap_pos_take_seat(vals)
        registrations = super().create(vals_list)
        registrations._seatmap_pos_release_holds()
        return registrations

    @api.model
    def _seatmap_pos_take_seat(self, vals):
        """Return the seat record for a registration from the register, held for its order."""
        event = self.env['event.event'].sudo().browse(vals.get('event_id'))
        line = self.env['pos.order.line'].sudo().browse(vals['pos_order_line_id'])
        seat = self.env['seatmap.seat'].sudo().search([
            ('event_id', '=', event.id), ('seat_id', '=', vals['seatmap_pos_seat']),
        ], limit=1)
        if not seat:
            raise ValidationError(_('Seat %s is not on the map of this event.', vals['seatmap_pos_seat']))
        if seat.ticket_id.id != vals.get('event_ticket_id'):
            raise ValidationError(_('The seat %(seat)s is sold with the ticket %(ticket)s.',
                                    seat=seat.display_name, ticket=seat.ticket_id.name or '-'))
        slot = self.env['event.slot'].sudo().browse(vals.get('event_slot_id'))
        _held, taken = self.env['seatmap.seat.lock'].sudo()._acquire(
            event, slot, seat, POS_OWNER_PREFIX + line.order_id.uuid,
        )
        if taken:
            raise ValidationError(_('The seat %s is no longer available. Choose another seat.', seat.display_name))
        return seat.id

    def _seatmap_pos_release_holds(self):
        """A booked seat is protected by the unique index, so the hold of the POS order is no longer needed."""
        Lock = self.env['seatmap.seat.lock'].sudo()
        for registration in self.filtered(lambda r: r.seatmap_seat_id and r.pos_order_line_id):
            Lock.search([
                ('event_id', '=', registration.event_id.id),
                ('seat_id', '=', registration.seatmap_seat_id.id),
                ('owner', '=', POS_OWNER_PREFIX + registration.pos_order_line_id.order_id.uuid),
            ]).unlink()
