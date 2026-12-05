from unittest.mock import patch

from odoo.tests import HttpCase, tagged

from .common import SeatmapEventCommon

FAKE_RENDERER = '/seatmap_pro_event/static/tests/fake_renderer.js'


@tagged('post_install', '-at_install')
class TestSeatmapTour(HttpCase, SeatmapEventCommon):

    def test_buy_seats_on_the_map(self):
        self.env.ref('base.partner_admin').write({
            'street': '215 Vine St', 'city': 'Scranton', 'zip': '18503',
            'country_id': self.env.ref('base.us').id, 'state_id': self.env.ref('base.state_us_39').id,
            'phone': '+1 555-555-5555', 'email': 'admin@yourcompany.example.com',
        })
        # Seat 1001 is held by another buyer, so the map shows it as not available.
        self.Lock._acquire(self.event, False, self.seats[1001], 'another-buyer')
        with patch.object(type(self.env['event.event']), '_seatmap_renderer_url', lambda event: FAKE_RENDERER):
            self.start_tour(f'/event/{self.event.id}/register', 'seatmap_pro_event_buy_seats', login='admin')

        registrations = self.env['event.registration'].search([('event_id', '=', self.event.id)])
        self.assertEqual(registrations.seatmap_seat_id, self.seats[1000] | self.seats[1002])
        self.assertEqual(sorted(registrations.mapped('name')), ['Seat Buyer One', 'Seat Buyer Two'])
        lines = registrations.sale_order_line_id
        self.assertEqual(len(lines), 2, 'One order line per seat')
        self.assertEqual(lines.seatmap_seat_id, registrations.seatmap_seat_id)
