import * as Chrome from "@point_of_sale/../tests/pos/tours/utils/chrome_util";
import * as PaymentScreen from "@point_of_sale/../tests/pos/tours/utils/payment_screen_util";
import * as ProductScreen from "@point_of_sale/../tests/pos/tours/utils/product_screen_util";
import * as ReceiptScreen from "@point_of_sale/../tests/pos/tours/utils/receipt_screen_util";
import * as Dialog from "@point_of_sale/../tests/generic_helpers/dialog_util";
import { registry } from "@web/core/registry";

registry.category("web_tour.tours").add("seatmap_pro_pos_sell_seat", {
    steps: () =>
        [
            Chrome.startPoS(),
            Dialog.confirm("Open Register"),
            ProductScreen.clickDisplayedProduct("Seat Concert"),
            {
                content: "Choose a Premium seat on the map",
                trigger: ".modal .o_seatmap_pro_pos_map button[data-seat-id='1002']:enabled",
                run: "click",
            },
            {
                content: "The total shows the ticket price",
                trigger: ".modal .o_seatmap_pro_pos_summary:contains('1')",
            },
            {
                content: "Add the seat to the order",
                trigger: ".modal .o_seatmap_pro_pos_confirm:enabled",
                run: "click",
            },
            ProductScreen.totalAmountIs("150.00"),
            ProductScreen.clickPayButton(),
            PaymentScreen.clickPaymentMethod("Bank", true, { remaining: "0.00" }),
            PaymentScreen.clickValidate(),
            ReceiptScreen.isShown(),
        ].flat(),
});
