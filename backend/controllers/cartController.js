

const mongoose = require("mongoose")
const Cart = require("../models/Cart")
const Product = require("../models/Product")

// Get the user's cart
const getCart = async (req, res, next) => {
    try {
        let cart = await Cart.findOne({ user: req.user.id })
            .populate("items.product", "name price image stock")

        if (!cart) {
            cart = await Cart.create({ user: req.user.id, items: [] })
        }

        const items = cart.items
            .filter(item => item.product)
            .map(item => {
                const product = item.product
                const stock = product.stock || 0

                let availabilityStatus
                let availabilityMessage

                if (stock <= 0) {
                    availabilityStatus = "OUT_OF_STOCK"
                    availabilityMessage = "out of Stock"
                } else if (stock <= 10) {
                    availabilityStatus = "LOW_STOCK"
                    availabilityMessage = `Low Stock. only ${stock} left`
                } else {
                    availabilityStatus = "IN_STOCK"
                    availabilityMessage = "In Stock"
                }

                const cartIssue = item.quantity > stock

                return {
                    product: {
                        _id: product._id,
                        name: product.name,
                        price: product.price,
                        image: product.image,
                        availabilityStatus,
                        availabilityMessage
                    },
                    quantity: item.quantity,
                    subtotal: product.price * item.quantity,
                    cartIssue,
                    cartIssueMessage: cartIssue
                        ? "Your cart quantity exceeds current available stock"
                        : ""
                }
            })

        const total = items.reduce(
            (sum, item) => sum + item.subtotal, 0
        )

        res.status(200).json({
            success: true,
            items,
            total
        })

    } catch (error) {
        next(error)
    }
}

// Add a product to the cart
const addToCart = async (req, res, next) => {
    try {
        const { productId, quantity = 1 } = req.body

        if (!mongoose.isValidObjectId(productId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid product ID"
            })
        }

        if (!Number.isInteger(quantity) || quantity < 1) {
            return res.status(400).json({
                success: false,
                message: "Quantity must be a positive whole number"
            })
        }

        const product = await Product.findById(productId)

        if (!product) {
            return res.status(404).json({
                success: false,
                message: "Product not found"
            })
        }

        if (product.stock < 1) {
            return res.status(400).json({
                success: false,
                message: "Product is out of stock"
            })
        }

        let cart = await Cart.findOne({ user: req.user.id })

        if (!cart) {
            cart = new Cart({ user: req.user.id, items: [] })
        }

        const existingItem = cart.items.find(
            item => item.product.toString() === productId
        )

        const newQuantity = existingItem
            ? existingItem.quantity + quantity
            : quantity

        if (newQuantity > product.stock) {
            return res.status(400).json({
                success: false,
                message: "Requested quantity exceeds available stock"
            })
        }

        if (existingItem) {
            existingItem.quantity = newQuantity
        } else {
            cart.items.push({ product: productId, quantity })
        }

        await cart.save()

        res.status(200).json({
            success: true,
            message: "Product added to cart"
        })
    } catch (error) {
        next(error)
    }
}

// Update product quantity
const updateCartItem = async (req, res, next) => {
    try {
        const { productId } = req.params
        const { quantity } = req.body

        if (!mongoose.isValidObjectId(productId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid product ID"
            })
        }

        if (!Number.isInteger(quantity) || quantity <1) {
            return res.status(400).json({
                success: false,
                message: "Quantity must be a positive whole number"
            })
        }

        const product = await Product.findById(productId)

        if (!product) {
            return res.status(404).json({
                success: false,
                message: "Product not found"
            })
        }

        if (quantity > product.stock) {
            return res.status(400).json({
                success: false,
                message: "Requested quantity exceeds available stock"
            })
        }

        const cart = await Cart.findOne({ user: req.user.id })

        if (!cart) {
            return res.status(404).json({
                success: false,
                message: "Cart not found"
            })
        }

        const item = cart.items.find(
            item => item.product.toString() === productId
        )

        if (!item) {
            return res.status(404).json({
                success: false,
                message: "Product not found in cart"
            })
        }

        item.quantity = quantity
        await cart.save()

        res.status(200).json({
            success: true,
            message: "Cart quantity updated"
        })
    } catch (error) {
        next(error)
    }
}

// Remove a product from the cart
const removeFromCart = async (req, res, next) => {
    try {
        const { productId } = req.params

        if (!mongoose.isValidObjectId(productId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid product ID"
            })
        }

        const cart = await Cart.findOne({ user: req.user.id })

        if (!cart) {
            return res.status(404).json({
                success: false,
                message: "Cart not found"
            })
        }

        const originalLength = cart.items.length

        cart.items = cart.items.filter(
            item => item.product.toString() !== productId
        )

        if (cart.items.length === originalLength) {
            return res.status(404).json({
                success: false,
                message: "Product not found in cart"
            })
        }

        await cart.save()

        res.status(200).json({
            success: true,
            message: "Product removed from cart"
        })
    } catch (error) {
        next(error)
    }
}

// Clear the cart
const clearCart = async (req, res, next) => {
    try {
        const cart = await Cart.findOne({ user: req.user.id })

        if (!cart) {
            return res.status(200).json({
                success: true,
                message: "Cart is already empty"
            })
        }

        cart.items = []
        await cart.save()

        res.status(200).json({
            success: true,
            message: "Cart cleared"
        })
    } catch (error) {
        next(error)
    }
}

module.exports = {
    getCart,
    addToCart,
    updateCartItem,
    removeFromCart,
    clearCart
}