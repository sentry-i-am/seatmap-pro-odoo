import datetime
from unittest.mock import patch

from odoo import Command
from odoo.exceptions import AccessError, ValidationError
from odoo.tests import tagged
from odoo.tools import mute_logger

from odoo.addons.point_of_sale.tests.test_frontend import TestPointOfSaleHttpCommon
from odoo.addons.seatmap_pro_event.tests.common import (
    PUBLIC_KEY, SEATMAP_EVENT_ID, TOKEN, FakeSession, fake_booking_api,
)

FAKE_RENDERER = '/seatmap_pro_event/static/tests/fake_renderer.js'
ORDER_UUID = '0b8f8a52-6a0e-4c43-9f5e-6d5b8f0d7a11'
OTHER_UUID = '7c1d2e3f-0000-4000-8000-00000000abcd'


@tagged('post_install', '-at_install')
class TestPosSeats(TestPointOfSaleHttpCommon):

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.env.user.group_ids += cls.env.ref('event.group_event_manager')
        cls.pos_user.group_ids += cls.env.ref('event.group_event_user')
        cls.event_category = cls.env['pos.category'].create({'name': 'Events'})
        cls.product_ticket = cls.env['product.product'].create({
            'name': 'Seat Ticket',
            'type': 'service',
            'list_price': 50,
            'taxes_id': False,
            'available_in_pos': True,
            'service_tracking': 'event',
            'pos_categ_ids': [Command.link(cls.event_category.id)],
        })
        cls.env.company.write({'seatmap_organization_token': TOKEN, 'seatmap_public_key': PUBLIC_KEY})
        cls.event = cls.env['event.event'].create({
            'name': 'Seat Concert',
            'user_id': cls.pos_admin.id,
            'date_begin': datetime.datetime.now() + datetime.timedelta(days=1),
            'date_end': datetime.datetime.now() + datetime.timedelta(days=2),
            'seatmap_event_id': SEATMAP_EVENT_ID,
            'company_id': cls.env.company.id,
            'website_published': True,
            'event_ticket_ids': [
                Command.create({'name': 'Standard', 'product_id': cls.product_ticket.id, 'price': 50}),
                Command.create({'name': 'Premium', 'product_id': cls.product_ticket.id, 'price': 150}),
            ],
        })
        cls.event.question_ids = [Command.clear()]
        cls.standard, cls.premium = cls.event.event_ticket_ids
        with fake_booking_api(FakeSession()):
            cls.event.action_seatmap_import()
        zones = {zone.zone_id: zone for zone in cls.event.seatmap_zone_ids}
        zones[1].ticket_id = cls.standard
        zones[2].ticket_id = cls.premium
        zones[3].ticket_id = cls.standard
        cls.seats = {seat.seat_id: seat for seat in cls.event.seatmap_seat_ids}
        cls.main_pos_config.write({
            'limit_categories': True,
            'iface_available_categ_ids': [Command.set(cls.event_category.ids)],
        })

    def pos_event(self):
        return self.event.with_user(self.pos_user)

    def create_pos_order(self, seat_ids, uuid=ORDER_UUID):
        """A POS order as the register syncs it: one line per ticket, one registration per seat."""
        self.main_pos_config.with_user(self.pos_user).open_ui()
        session = self.main_pos_config.current_session_id
        lines = []
        total = 0
        for ticket in (self.standard, self.premium):
            ticket_seats = [seat_id for seat_id in seat_ids if self.seats[seat_id].ticket_id == ticket]
            if not ticket_seats:
                continue
            amount = ticket.price * len(ticket_seats)
            total += amount
            lines.append(Command.create({
                'product_id': self.product_ticket.id,
                'qty': len(ticket_seats),
                'price_unit': ticket.price,
                'price_subtotal': amount,
                'price_subtotal_incl': amount,
                'event_ticket_id': ticket.id,
                'event_registration_ids': [Command.create({
                    'event_id': self.event.id,
                    'event_ticket_id': ticket.id,
                    'name': f'Seat {seat_id}',
                    'seatmap_pos_seat': seat_id,
                }) for seat_id in ticket_seats],
            }))
        return self.env['pos.order'].with_user(self.pos_user).create({
            'session_id': session.id,
            'uuid': uuid,
            'amount_tax': 0,
            'amount_total': total,
            'amount_paid': 0,
            'amount_return': 0,
            'lines': lines,
        })

    def test_config_has_public_values_only(self):
        config = self.pos_event().seatmap_pos_config(ORDER_UUID)
        self.assertNotIn(TOKEN, str(config))
        self.assertEqual(config['publicKey'], PUBLIC_KEY)
        self.assertEqual(config['eventId'], SEATMAP_EVENT_ID)
        self.assertEqual(sorted(config['seats']), ['1000', '1001', '1002', '1003'])
        self.assertNotIn('lockUrl', config)

    def test_only_pos_users_hold_seats(self):
        employee = self.env['res.users'].create({
            'name': 'No register', 'login': 'no_register',
            'group_ids': [Command.set((self.env.ref('base.group_user') | self.env.ref('event.group_event_user')).ids)],
        })
        with self.assertRaises(AccessError):
            self.event.with_user(employee).seatmap_pos_lock([1000], ORDER_UUID)
        with self.assertRaises(ValidationError):
            self.pos_event().seatmap_pos_lock([1000], "x'; drop")

    def test_register_holds_and_releases_a_seat(self):
        self.assertEqual(self.pos_event().seatmap_pos_lock([1000, 1002], ORDER_UUID),
                         {'held': [1000, 1002], 'taken': []})
        other = self.pos_event().seatmap_pos_lock([1000], OTHER_UUID)
        self.assertEqual(other['taken'], [1000], 'Another order cannot hold the same seat')
        website_seats = self.event._seatmap_available_seats(False, 'website-buyer')
        self.assertNotIn(self.seats[1000], website_seats, 'The website does not offer a seat held at the register')
        self.pos_event().seatmap_pos_lock([1000], ORDER_UUID, release=True)
        self.assertIn(self.seats[1000], self.event._seatmap_available_seats(False, 'website-buyer'))

    def test_synced_order_books_the_seats(self):
        self.pos_event().seatmap_pos_lock([1000, 1002], ORDER_UUID)
        order = self.create_pos_order([1000, 1002])
        registrations = order.lines.event_registration_ids
        self.assertEqual(registrations.seatmap_seat_id, self.seats[1000] | self.seats[1002])
        self.assertNotIn('cancel', registrations.mapped('state'))
        self.assertFalse(self.env['seatmap.seat.lock'].search([('event_id', '=', self.event.id)]),
                         'The holds of the order are released once the seats are booked')
        available = self.event._seatmap_available_seats(False, 'website-buyer')
        self.assertNotIn(self.seats[1000], available, 'The website shows a seat sold at the register as taken')
        self.assertNotIn(self.seats[1002], available)
        self.assertIn(self.seats[1001], available)

    def test_seat_held_on_the_website_is_refused(self):
        self.env['seatmap.seat.lock']._acquire(self.event, False, self.seats[1000], 'website-buyer')
        with self.assertRaises(ValidationError), mute_logger('odoo.sql_db'):
            self.create_pos_order([1000])

    def test_seat_sold_twice_is_refused(self):
        self.create_pos_order([1000])
        with self.assertRaises(ValidationError), mute_logger('odoo.sql_db'):
            self.create_pos_order([1000], uuid=OTHER_UUID)

    def test_seat_must_match_its_ticket(self):
        self.main_pos_config.with_user(self.pos_user).open_ui()
        order = self.create_pos_order([1001])
        with self.assertRaises(ValidationError):
            self.env['event.registration'].create({
                'event_id': self.event.id,
                'event_ticket_id': self.standard.id,
                'pos_order_line_id': order.lines.id,
                'seatmap_pos_seat': 1002,
            })

    def test_refund_frees_the_seat(self):
        order = self.create_pos_order([1000])
        order.lines.event_registration_ids.write({'state': 'cancel'})
        self.assertIn(self.seats[1000], self.event._seatmap_available_seats(False, 'website-buyer'))

    def test_cashier_sells_a_seat_on_the_map(self):
        self.main_pos_config.with_user(self.pos_user).open_ui()
        with patch.object(type(self.env['event.event']), '_seatmap_renderer_url', lambda event: FAKE_RENDERER):
            self.start_pos_tour('seatmap_pro_pos_sell_seat')
        order = self.main_pos_config.current_session_id.order_ids
        self.assertEqual(len(order), 1)
        self.assertEqual(order.state, 'paid')
        registration = order.lines.event_registration_ids
        self.assertEqual(registration.seatmap_seat_id, self.seats[1002])
        self.assertEqual(order.lines.customer_note, 'Stalls, Row B, Seat 1')
        self.assertNotIn(self.seats[1002], self.event._seatmap_available_seats(False, 'website-buyer'))
