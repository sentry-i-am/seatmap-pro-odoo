import re

from odoo import _, api, models
from odoo.exceptions import AccessError, ValidationError

# Holds set from the register belong to one POS order: the owner key is this prefix and the order UUID.
POS_OWNER_PREFIX = 'pos-'
ORDER_UUID_RE = re.compile(r'^[0-9a-f-]{8,64}$')


class EventEvent(models.Model):
    _inherit = 'event.event'

    @api.model
    def _load_pos_data_fields(self, config):
        return super()._load_pos_data_fields(config) + ['seatmap_enabled']

    @api.model
    def _seatmap_pos_owner(self, order_uuid):
        if not self.env.user.has_group('point_of_sale.group_pos_user'):
            raise AccessError(_('Only Point of Sale users can hold seats from the register.'))
        if not isinstance(order_uuid, str) or not ORDER_UUID_RE.match(order_uuid):
            raise ValidationError(_('This Point of Sale order is not valid.'))
        return POS_OWNER_PREFIX + order_uuid

    def seatmap_pos_config(self, order_uuid):
        """Seat map configuration for the register. Like the website, it holds only public values."""
        self.ensure_one()
        owner = self._seatmap_pos_owner(order_uuid)
        event = self.sudo()
        if not event.seatmap_enabled or not event.event_registrations_open:
            return False
        config = event._seatmap_frontend_config(False, owner)
        for key in ('lockUrl', 'registrationUrl', 'slotId'):
            config.pop(key, None)
        return config

    def seatmap_pos_lock(self, seat_ids, order_uuid, release=False):
        """Hold or release seats for a POS order while the cashier clicks on the map."""
        self.ensure_one()
        owner = self._seatmap_pos_owner(order_uuid)
        event = self.sudo()
        seat_ids = [seat_id for seat_id in seat_ids or [] if isinstance(seat_id, int)]
        if not event.seatmap_enabled or not event.event_registrations_open:
            return {'held': [], 'taken': seat_ids}
        seats = self.env['seatmap.seat'].sudo().search([('event_id', '=', event.id), ('seat_id', 'in', seat_ids)])
        Lock = self.env['seatmap.seat.lock'].sudo()
        if release:
            Lock._release_owned(event, False, seats, owner)
            return {'held': [], 'taken': []}
        open_holds = Lock.search_count([
            ('event_id', '=', event.id), ('owner', '=', owner), ('seat_id', 'not in', seats.ids),
        ])
        if open_holds + len(seats) > event.EVENT_MAX_TICKETS:
            return {'held': [], 'taken': seats.mapped('seat_id'), 'error': 'too_many'}
        available = event._seatmap_available_seats(False, owner)
        held, taken = Lock._acquire(event, False, seats & available, owner)
        return {
            'held': held.seat_id.mapped('seat_id'),
            'taken': (taken | (seats - available)).mapped('seat_id'),
        }
