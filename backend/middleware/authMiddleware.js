
const mongoose = require("mongoose")
const jwt = require("jsonwebtoken")
const User = require("../models/User")


const authMiddleware = async (req, res, next) =>{
    try {
        const authHeader = req.headers.authorization

        if (!process.env.JWT_SECRET) {
            console.error("JWT_SECRET is not configured")

            return res.status(500).json({
                success: false,
                message: "Internal server error"
            })
        }

        if (
            typeof authHeader !== "string" ||
            !authHeader.startsWith("Bearer ") ||
            !authHeader.slice(7).trim()
        ){
            return res.status(401).json({
                success: false,
                message: "Authorization header missing"
            })
        }

        const token = authHeader.slice(7).trim()

        if(!token){
            return res.status(401).json({
                success: false,
                message: "Token missing"
            })
        }

        const decoded = jwt.verify(token, process.env.JWT_SECRET)

        if (!decoded.id || !mongoose.isValidObjectId(decoded.id)) {
            return res.status(401).json({
                success: false,
                message: "Invalid token payload"
            })
        }

        const user = await User.findById(decoded.id).select("-password +passwordChangedAt")

        if (!user) {
            return res.status(401).json({
                success: false,
                message: "User account not found"
            })
        }

        // Reject tokens issued before the user's password was changed.
        if (
            user.passwordChangedAt &&
            decoded.iat < Math.floor(user.passwordChangedAt.getTime() / 1000)
        ) {
            return res.status(401).json({
                success: false,
                message: "Password changed. Please log in again."
            })
        }

        req.user = {
            id: user._id.toString(),
            role: user.role
        }

        next()

    } catch (error) {
        if(
            error.name === "JsonWebTokenError" ||
            error.name === "TokenExpiredError" ||
            error.name === "NotBeforeError"
        ) {
        return res.status(401).json({
            success: false,
            message: "Invalid or expired token"
        })

    }
    console.error("Authentication error:", error.message)
    return res.status(500).json({
        success: false,
        message: "Authentication failed"
    })
}
}
module.exports = authMiddleware