
const Product = require("../models/Product")

const allowedProductConditions = [
    "brand_new",
    "factory_seconds",
    "refurbished",
    "pre_owned"
]

const allowedFields = [
    "name",
    "price",
    "originalPrice",
    "description",
    "category",
    "condition",
    "image",
    "stock"
]

const validateProductData = (data, existingProduct = null) => {
    const price = data.price !== undefined
        ? data.price
        : existingProduct?.price

    const originalPrice = data.originalPrice !== undefined
        ? data.originalPrice
        : existingProduct?.originalPrice


    if (
        typeof price !== "number" ||
        !Number.isFinite(price) ||
        price <= 0
    ) {
        return "Selling price must be a valid number greater than zero"
    }

    if (
        originalPrice != null &&
        (
            typeof originalPrice !== "number" ||
            !Number.isFinite(originalPrice) ||
            originalPrice <= price
        )
    ) {
        return "Original price must be greater than selling price"
    }

    if (
        data.condition !== undefined &&
        !allowedProductConditions.includes(data.condition)
    ) {
        return "Invalid product condition"
    }

    return null
}

const getAllowedData = (body) => {
    const data = {}

    for (const field of allowedFields) {
        if (Object.prototype.hasOwnProperty.call(body, field)) {
            data[field] = body[field]
        }
    }

    return data
}

const hasUnsupportedFields = (body) => {
    return Object.keys(body).some(
        (field) => !allowedFields.includes(field)
    )
}

// Create a product owned by the authenticated seller
const createSellerProduct = async (req, res, next) => {
    try {
        if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
            return res.status(400).json({
                success: false,
                message: "Invalid product data"
            })
        }

        if (hasUnsupportedFields(req.body)) {
            return res.status(400).json({
                success: false,
                message: "Unsupported product fields provided"
            })
        }

        const data = getAllowedData(req.body)

        if (Object.keys(data).length === 0) {
            return res.status(400).json({
                success: false,
                message: "Product details are required"
            })
        }

        const validationError = validateProductData({
            ...data,
            condition: data.condition ?? "brand_new"
        })

        if (validationError) {
            return res.status(400).json({
                success: false,
                message: validationError
            })
        }

        const product = await Product.create({
            ...data,
            condition: data.condition ?? "brand_new",
            seller: req.seller._id
        })

        return res.status(201).json({
            success: true,
            message: "Product created successfully",
            product
        })
    } catch (error) {
        next(error)
    }
}

// List only products belonging to the authenticated seller
const getMySellerProducts = async (req, res, next) => {
    try {
        const products = await Product.find({
            seller: req.seller._id
        }).sort({ createdAt: -1 })

        return res.status(200).json({
            success:true,
            count: products.length,
            products
        })
    } catch (error) {
        next(error)
    }
}

// Update only a product owned by the authenticated seller
const updateSellerProduct = async (req, res, next) => {
    try {
        if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
            return res.status(400).json({
                success: false,
                message: "Invalid product data"
            })
        }

        if (hasUnsupportedFields(req.body)) {
            return res.status(400).json({
                success: false,
                message: "Unsupported product fields provided"
            })
        }

        const data = getAllowedData(req.body)

        if (Object.keys(data).length === 0) {
            return res.status(400).json({
                success: false,
                message: "At least one valid product field is required"
            })
        }

        const product = await Product.findOne({
            _id: req.params.productId,
            seller: req.seller._id
        })

        if (!product) {
            return res.status(404).json({
                success: false,
                message: "Product not found"
            })
        }

        const validationError = validateProductData(data, product)

        if (validationError) {
            return res.status(400).json({
                success: false,
                message: validationError
            })
        }

        Object.assign(product, data)

        const updatedProduct = await product.save()

        return res.status(200).json({
            success: true,
            message: "Product updated successfully",
            product: updatedProduct
        })
    } catch (error) {
        next(error)
    }
}

// Delete only a product owned by the authenticated seller
const deleteSellerProduct = async (req, res, next) => {
    try {
        const product = await Product.findOneAndDelete({
            _id: req.params.productId,
            seller: req.seller._id
        })

        if (!product) {
            return res.status(404).json({
                success: false,
                message: "Product not found"
            })
        }

        return res.status(200).json({
            success: true,
            message: "Product deleted successfully"
        })
    } catch (error) {
        next(error)
    }
}

module.exports = {
    createSellerProduct,
    getMySellerProducts,
    updateSellerProduct,
    deleteSellerProduct
}