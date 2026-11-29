const Seller = require("../models/Seller")

const sellerAuthMiddleware = async (req, res, next) => {
    try {
        if (!req.user) {
            return res.status(401).json({
                success: false,
                message: "Authentication required"
            })
        }

        const userId = req.user._id || req.user.id

        if (!userId) {
            return res.status(401).json({
                success: false,
                message: "Invalid user authentication"
            })
        }

        const seller = await Seller.findOne({
            user: userId,
            status: "APPROVED"
        })

        if (!seller) {
            return res.status(403).json({
                success: false,
                message: "Approved seller access required"
            })
        }

        req.seller = seller

        next()
    } catch (error) {
        next(error)
    }
}

module.exports = sellerAuthMiddleware