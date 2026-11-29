
const express = require("express")
const router = express.Router()

const authMiddleware = require("../middleware/authMiddleware")
const roleMiddleware = require("../middleware/roleMiddleware")
const sellerAuthMiddleware = require("../middleware/sellerAuthMiddleware")

const {
    applyForSeller,
    getMySellerApplication,
    getSellerApplications,
    reviewSellerApplication,
    getSellerDashboard
} = require("../controllers/sellerController")

const {
    createSellerProduct,
    getMySellerProducts,
    updateSellerProduct,
    deleteSellerProduct
} = require("../controllers/sellerProductController")

// Customer: submit seller application
router.post("/apply", authMiddleware, applyForSeller)

// Customer: check own application
router.get("/me", authMiddleware, getMySellerApplication)

// Admin/superadmin: view pending applications
router.get(
    "/applications",
    authMiddleware,
    roleMiddleware("admin", "superadmin"),
    getSellerApplications
)

// Admin/superadmin: approve or reject application
router.patch(
    "/:sellerId/review",
    authMiddleware,
    roleMiddleware("admin", "superadmin"),
    reviewSellerApplication
)

// Approved seller: view own dashboard
router.get(
    "/dashboard",
    authMiddleware,
    sellerAuthMiddleware,
    getSellerDashboard
)

// Approved seller: manage own products
router.post("/products", authMiddleware, sellerAuthMiddleware, createSellerProduct)
router.get("/products", authMiddleware, sellerAuthMiddleware, getMySellerProducts)
router.put("/products/:productId", authMiddleware, sellerAuthMiddleware, updateSellerProduct)
router.delete("/products/:productId", authMiddleware, sellerAuthMiddleware, deleteSellerProduct)

module.exports = router
