
const mongoose = require("mongoose")
const Seller = require("../models/Seller")

const getUserId = (req) => {
    return req.user?._id || req.user?.id
}

// Apply to become a seller
const applyForSeller = async (req, res, next) => {
    try {
        const userId = getUserId(req)

        if (!userId) {
            return res.status(401).json({
                success: false,
                message: "Authentication required"
            })
        }

        const {
            storeName,
            businessDescription,
            contactPhone,
            businessAddress
        } = req.body

        if (
            typeof storeName !== "string" ||
            !storeName.trim() ||
            typeof contactPhone !== "string" ||
            !contactPhone.trim() ||
            typeof businessAddress !== "string" ||
            !businessAddress.trim()
        ) {
            return res.status(400).json({
                success: false,
                message: "Store name, contact phone and business address are required"
            })
        }

        const existingApplication = await Seller.findOne({
            user: userId
        })

        if (existingApplication) {
            return res.status(409).json({
                success: false,
                message: "You have already submitted a seller application",
                status: existingApplication.status
            })
        }

        const seller = await Seller.create({
            user: userId,
            storeName: storeName.trim(),
            businessDescription:
                typeof businessDescription === "string"
                    ? businessDescription.trim()
                    : "",
            contactPhone: contactPhone.trim(),
            businessAddress: businessAddress.trim()
        })

        return res.status(201).json({
            success: true,
            message: "Seller application submitted successfully",
            data: seller
        })
    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: "A seller application already exists for this account"
            })
        }

        next(error)
    }
}

// Get the logged-in user's seller application
const getMySellerApplication = async (req, res, next) => {
    try {
        const userId = getUserId(req)

        if (!userId) {
            return res.status(401).json({
                success: false,
                message: "Authentication required"
            })
        }

        const seller = await Seller.findOne({
            user: userId
        })
            .select("-__v")
            .populate("reviewedBy", "name email")

        if (!seller) {
            return res.status(404).json({
                success: false,
                message: "No seller application found"
            })
        }

        return res.status(200).json({
            success: true,
            data: seller
        })
    } catch (error) {
        next(error)
    }
}

// Admin/superadmin: view pending applications
const getSellerApplications = async (req, res, next) => {
    try {
        const sellers = await Seller.find({
            status: "PENDING"
        })
            .populate("user", "name email")
            .sort({ createdAt: 1 })

        return res.status(200).json({
            success: true,
            count: sellers.length,
            data: sellers
        })
    } catch (error) {
        next(error)
    }
}

// Admin/superadmin: approve or reject an application
const reviewSellerApplication = async (req, res, next) => {
    try {
        const reviewerId = getUserId(req)
        const { status, rejectionReason } = req.body

        if (!reviewerId) {
            return res.status(401).json({
                success: false,
                message: "Authentication required"
            })
        }

        if (!mongoose.Types.ObjectId.isValid(req.params.sellerId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid seller application ID"
            })
        }

        if (!["APPROVED", "REJECTED"].includes(status)) {
            return res.status(400).json({
                success: false,
                message: "Status must be APPROVED or REJECTED"
            })
        }

        if (
            status === "REJECTED" &&
            (
                typeof rejectionReason !== "string" ||
                !rejectionReason.trim()
            )
        ) {
            return res.status(400).json({
                success: false,
                message: "A rejection reason is required"
            })
        }

        const existingSeller = await Seller.findById(
            req.params.sellerId
        )

        if (!existingSeller) {
            return res.status(404).json({
                success: false,
                message: "Seller application not found"
            })
        }

        if (
            existingSeller.user.toString() ===
            reviewerId.toString()
        ) {
            return res.status(403).json({
                success: false,
                message: "You cannot review your own seller application"
            })
        }

        // Update only if the application is still pending.
        // This prevents two admins from reviewing it simultaneously.
        const seller = await Seller.findOneAndUpdate(
            {
                _id: req.params.sellerId,
                status: "PENDING"
            },
            {
                $set: {
                    status,
                    reviewedBy: reviewerId,
                    reviewedAt: new Date(),
                    rejectionReason:
                        status === "REJECTED"
                            ? rejectionReason.trim()
                            : ""
                }
            },
            {
                new: true,
                runValidators: true
            }
        )

        if (!seller) {
            return res.status(409).json({
                success: false,
                message: "This application has already been reviewed"
            })
        }

        return res.status(200).json({
            success: true,
            message: `Seller application ${status.toLowerCase()} successfully`,
            data: seller
        })
    } catch (error) {
        next(error)
    }
}

// Get the approved seller's dashboard
const getSellerDashboard = async (req, res, next) => {
    try {
        if (!req.seller) {
            return res.status(403).json({
                success: false,
                message: "Approved seller access required"
            })
        }

        return res.status(200).json({
            success: true,
            message: "Seller dashboard retrieved successfully",
            data: {
                seller: {
                    id: req.seller._id,
                    storeName: req.seller.storeName,
                    businessDescription: req.seller.businessDescription,
                    contactPhone: req.seller.contactPhone,
                    businessAddress: req.seller.businessAddress,
                    status: req.seller.status,
                    approvedAt: req.seller.reviewedAt
                }
            }
        })
    } catch (error) {
        next(error)
    }
}

module.exports = {
    applyForSeller,
    getMySellerApplication,
    getSellerApplications,
    reviewSellerApplication,
    getSellerDashboard
}
