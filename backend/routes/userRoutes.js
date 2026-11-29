const express = require("express");

const router = express.Router();

const {
    createUser,
    getUsers,
    getUserById,
    updateUser,
    deleteUser,
    loginUser,
    changePassword,
    adminResetPassword,
    getProfile,
    adminController,
    updateUserRole,
    forgotPassword,
    resetPassword,
    getAddresses,
    addAddress,
    updateAddress,
    deleteAddress,
    setDefaultAddress
 } = require("../controllers/userController");
const authMiddleware = require("../middleware/authMiddleware")
const roleMiddleware = require("../middleware/roleMiddleware")

router.post("/register", createUser);
router.post("/login", loginUser)

router.post("/forgot-password", forgotPassword)
router.post("/reset-password", resetPassword)

router.post("/change-password", authMiddleware, changePassword)

router.post("/:id/admin-reset-password", authMiddleware, roleMiddleware("admin", "superadmin"), adminResetPassword)

router.get("/get", authMiddleware, roleMiddleware("admin","superadmin"), getUsers)
router.get("/profile", authMiddleware, getProfile)
router.get("/admin", authMiddleware, roleMiddleware("admin","superadmin"), adminController)

// Customer address management
router.get("/addresses", authMiddleware, getAddresses)
router.post("/addresses", authMiddleware, addAddress)
router.put("/addresses/:addressId", authMiddleware, updateAddress)
router.delete("/addresses/:addressId", authMiddleware, deleteAddress)
router.patch("/addresses/:addressId/default", authMiddleware, setDefaultAddress)

router.put("/:id/role", authMiddleware,roleMiddleware("superadmin"),updateUserRole)
router.get("/:id", authMiddleware, getUserById);
router.put("/:id", authMiddleware, updateUser)
router.delete("/:id", authMiddleware, deleteUser)


module.exports = router;