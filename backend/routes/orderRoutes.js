

const express = require ("express")
const router = express.Router()

const {
    placeOrder,
    getMyOrders,
    cancelMyOrder,
    getAllOrders,
    updateOrderStatus,
    confirmCodPaymentCollection,
    createRazorPayOrder,
    verifyRazorpayPayment
} = require("../controllers/orderController")

const authMiddleware = require("../middleware/authMiddleware")
const roleMiddleware = require("../middleware/roleMiddleware")

// Customer routes.
router.post("/", authMiddleware, placeOrder)
router.get("/my-orders", authMiddleware, getMyOrders)
router.patch(
    "/:orderId/cancel",
    authMiddleware,
    cancelMyOrder
)

// Razorpay payment routes.
router.post(
    "/razorpay/create",
    authMiddleware,
    createRazorPayOrder
)

router.post(
    "/razorpay/verify",
    authMiddleware,
    verifyRazorpayPayment
)

// Admin and superadmin routes.
router.get(
    "/",
    authMiddleware,
    roleMiddleware("admin", "superadmin"),
    getAllOrders
)

router.put(
    "/:orderId/status",
    authMiddleware,
    roleMiddleware("admin", "superadmin"),
    updateOrderStatus
)

// Admin and superadmin: confirm actual COD cash collection.
router.put(
    "/:orderId/collect-cod",
    authMiddleware,
    roleMiddleware("admin", "superadmin"),
    confirmCodPaymentCollection
)

module.exports = router