
const express = require("express");

const router = express.Router();

const{
     getProducts,
     createProduct,
     updateProduct,
     deleteProduct,
     getProductById
    } = require ("../controllers/productController");

const authMiddleware = require("../middleware/authMiddleware")
const roleMiddleware = require("../middleware/roleMiddleware")

//Public routes - customers can browse products

router.get("/",getProducts);
router.get("/:id", getProductById)

//Admin and super-admin only
router.post("/", authMiddleware,
                 roleMiddleware("admin", "superadmin"),
                 createProduct);

router.put("/:id", authMiddleware,
                   roleMiddleware("admin", "superadmin"),
                   updateProduct);

router.delete("/:id", authMiddleware,
                      roleMiddleware("admin", "superadmin"),
                      deleteProduct)


module.exports = router;