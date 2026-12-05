{
    'name': 'Seatmap Pro Seating for Point of Sale',
    'version': '19.0.0.1.0',
    'category': 'Sales/Point of Sale',
    'summary': 'Cashiers sell seats from the Seatmap Pro venue map in the Point of Sale',
    'author': 'Seatmap Pro',
    'website': 'https://seatmap.pro',
    'license': 'Other OSI approved licence',
    'depends': ['seatmap_pro_event', 'pos_event'],
    'auto_install': True,
    'assets': {
        'point_of_sale._assets_pos': [
            'seatmap_pro_pos/static/src/**/*',
        ],
        'web.assets_tests': [
            'seatmap_pro_pos/static/tests/tours/**/*',
        ],
    },
    'installable': True,
}
