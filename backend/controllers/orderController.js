

const mongoose = require("mongoose")
const crypto = require("crypto")
const Razorpay = require("razorpay")

const Order = require("../models/Order")
const Cart = require("../models/Cart")
const Product = require("../models/Product")
const SecurityEvent = require("../models/SecurityEvent")
const Seller = require("../models/Seller")

// Create Razorpay client only when a payment operation is requested.
const getRazorpayClient = () => {
    const keyId = process.env.RAZORPAY_KEY_ID
    const keySecret = process.env.RAZORPAY_KEY_SECRET

    if (!keyId || !keySecret) {
        const error = new Error("Razorpay configuration is missing")
        error.statusCode = 503
        throw error
    }

    return new Razorpay({
        key_id: keyId,
        key_secret: keySecret
    })
}


// Build trusted seller snapshots and seller-specific order records.
const buildSellerOrderRecords = async ({
    cartItems,
    productMap,
    userId,
    session
}) => {
    const sellerIds = [
        ...new Set(
            cartItems
                .map(item => {
                    const product = productMap.get(item.product.toString())
                    return product?.seller ? product.seller.toString() : null
                })
                .filter(Boolean)
        )
    ]

    const sellers = sellerIds.length
        ? await Seller.find({
            _id: { $in: sellerIds },
            status: "APPROVED"
        })
            .populate("user", "email")
            .session(session)
        : []

    const sellerMap = new Map(
        sellers.map(seller => [seller._id.toString(), seller])
    )

    const items = []
    const fulfilmentMap = new Map()
    const sellerNotifications = []

    for (const cartItem of cartItems) {
        const product = productMap.get(cartItem.product.toString())

        if (!product) {
            const error = new Error("One or more products are no longer available")
            error.statusCode = 404
            throw error
        }

        const sellerId = product.seller
            ? product.seller.toString()
            : null

        const seller = sellerId ? sellerMap.get(sellerId) : null

        if (sellerId && !seller) {
            const error = new Error(
                `Seller for ${product.name} is not currently approved`
            )
            error.statusCode = 409
            throw error
        }

        if (seller && !seller.user) {
            const error = new Error(
                `Seller account for ${product.name} is unavailable`
            )
            error.statusCode = 409
            throw error
        }

        const itemIndex = items.length

        items.push({
            product: product._id,
            name: product.name,
            price: product.price,
            originalPrice: product.originalPrice ?? null,
            condition: product.condition || "brand_new",
            seller: seller ? seller._id : null,
            sellerStoreName: seller ? seller.storeName : "",
            quantity: cartItem.quantity
        })

        // Platform-owned products have no seller fulfilment.
        if (!seller) continue

        const sellerKey = seller._id.toString()

        if (!fulfilmentMap.has(sellerKey)) {
            fulfilmentMap.set(sellerKey, {
                seller: seller._id,
                sellerStoreName: seller.storeName,
                itemIndexes: [],
                status: "PENDING_SELLER_RESPONSE",
                events: [{
                    eventType: "SELLER_ORDER_ASSIGNED",
                    status: "PENDING_SELLER_RESPONSE",
                    actorRole: "system",
                    note: "Seller items assigned. Notification is pending."
                }]
            })

            sellerNotifications.push({
                seller: seller._id,
                recipientUser: seller.user._id,
                recipientEmail: seller.user.email || "",
                channel: "IN_APP",
                status: "PENDING"
            })
        }

        fulfilmentMap.get(sellerKey).itemIndexes.push(itemIndex)
    }

    return {
        items,
        fulfilments: Array.from(fulfilmentMap.values()),
        sellerNotifications,
        evidenceHistory: [{
            eventType: "ORDER_PLACED",
            actor: userId,
            actorRole: "user",
            message: "Order placed and seller fulfilment records created."
        }]
    }
}


// 1. Place an order using COD.
const placeOrder = async (req, res, next) => {
    const session = await mongoose.startSession()

    try{
        const { shippingAddress, paymentMethod } = req.body

        // Validate payment method.
        if (paymentMethod !== "COD") {
            const error = new Error(
             "Currently, only Cash on Delivery is available"
            )
            error.statusCode = 400
            throw error
        }

        // Validate shipping address.
        const requiredFields = [
            "fullName",
            "phone",
            "addressLine1",
            "city",
            "state",
            "postalCode"
        ]

        if (
            !shippingAddress ||
            typeof shippingAddress !== "object" ||
            Array.isArray(shippingAddress) ||
            requiredFields.some(field =>
                typeof shippingAddress[field] !== "string" ||
                !shippingAddress[field].trim()
            )
        ) {
            const error = new Error("Please provide a valid shipping address")
            error.statusCode = 400
            throw error
        }

        let createdOrder
        await session.withTransaction(async () => {
            // Find the logged-in user's cart.
            const cart = await Cart.findOne({
                user: req.user.id
            }).session(session)

            if (!cart || cart.items.length === 0) {
                const error = new Error("Your cart is empty")
                error.statusCode = 400
                throw error
            }

            // Fetch current product details from the database.
            const productIds = cart.items.map(item => item.product)

            const products = await Product.find({
                _id: { $in: productIds}
            }).session(session)

            const productMap = new Map(
                products.map(product => [
                    product._id.toString(),
                    product
                ])
            )

            let subtotal = 0


            // Validate products and calculate prices.
            for (const cartItem of cart.items) {

                const product = productMap.get(
                    cartItem.product.toString()
                )

                if (!product) {
                    const error = new Error(
                        "One or more products are no longer available"
                    )
                    error.statusCode = 404
                    throw error
                }

                if (product.stock < cartItem.quantity) {
                    const error = new Error(
                        `Insufficient stock for ${product.name}`
                    )
                    error.statusCode = 409
                    throw error
                }

                subtotal += product.price * cartItem.quantity
            }

            const marketplaceRecords = await buildSellerOrderRecords({
                cartItems: cart.items,
                productMap,
                userId: req.user.id,
                session
            })

            const orderItems = marketplaceRecords.items

            // Shipping is currently free.
            const shippingFee = 0
            const totalAmount = subtotal + shippingFee

            // Create the order.
            const order = new Order({
                user: req.user.id,
                ...marketplaceRecords,
                items: orderItems,
                shippingAddress,
                subtotal,
                shippingFee,
                totalAmount,
                paymentMethod: "COD",
                paymentStatus: "PENDING",
                orderStatus: "PLACED"
            })

            await order.save({ session })

            // Deduct stock safely.
            for (const item of orderItems) {

                const stockUpdate = await Product.updateOne(
                    {
                        _id: item.product,
                        stock: { $gte: item.quantity }
                    },
                    {
                        $inc: { stock: -item.quantity }
                    },
                    { session }
                )

                if (stockUpdate.modifiedCount !== 1) {
                    const error = new Error(
                        `Stock changed while placing the order for ${item.name}. Please try again.`
                    )
                    error.statusCode = 409
                    throw error
                }
            }

            // Clear the cart only after successful order creation.
            cart.items = []
            await cart.save({ session })

            createdOrder = order
        })

        res.status(201).json({
            success: true,
            message: "Order placed successfully",
            order: createdOrder
        })
    } catch (error) {
        next(error)
    } finally {
        await session.endSession()
    }
}

// 2. Get orders belonging to the logged-in user.
const getMyOrders = async (req, res, next) => {
    try {
        const orders = await Order.find({
            user: req.user.id
        }).sort({ createdAt: -1 })

        res.status(200).json({
            success: true,
            count: orders.length,
            orders
        })
    } catch (error) {
        next(error)
    }
}

// Customer: cancel an eligible order.
const cancelMyOrder = async (req, res, next) => {
    const session = await mongoose.startSession()

    try {
        const { orderId } = req.params

        if (!mongoose.Types.ObjectId.isValid(orderId)) {
            const error = new Error("Invalid order ID")
            error.statusCode = 400
            throw error
        }

        let cancelledOrder

        await session.withTransaction(async () => {
            const order = await Order.findOne({
                _id: orderId,
                user: req.user.id
            }).session(session)

            if (!order) {
                const error = new Error("Order not found")
                error.statusCode = 404
                throw error
            }

            if (
                order.paymentMethod !== "COD" ||
                order.paymentStatus !== "PENDING"
            ) {
                const error = new Error(
                    "This order cannot be cancelled through this option"
                )
                error.statusCode = 409
                throw error
            }

            if (!["PLACED", "CONFIRMED", "PROCESSING"].includes(order.orderStatus)) {
                const error = new Error(
                    "Only orders that have not been shipped can be cancelled"
                )
                error.statusCode = 409
                throw error
            }

            // Restore stock before marking the order as cancelled.
            for (const item of order.items) {
                const stockUpdate = await Product.updateOne(
                    { _id: item.product },
                    { $inc: { stock: item.quantity } },
                    { session }
                )

                if (stockUpdate.modifiedCount !== 1) {
                    const error = new Error(
                        `Unable to restore stock for ${item.name}`
                    )
                    error.statusCode = 409
                    throw error
                }
            }

            order.orderStatus = "CANCELLED"
            await order.save({ session })

            cancelledOrder = order
        })

        res.status(200).json({
            success: true,
            message: "Order cancelled successfully",
            order: cancelledOrder
        })
    } catch (error) {
        next(error)
    } finally {
        await session.endSession()
    }
}

// 3. Get all orders (admin/superadmin).
const getAllOrders = async (req, res, next) => {
    try {
        const page = Math.max(1, Number(req.query.page) || 1)
        const limit = Math.min(
            50,
            Math.max(1, Number(req.query.limit) || 10)
        )

        const skip = (page - 1) * limit
        const [orders, totalOrders] = await Promise.all([
            Order.find()
                .populate("user", "name email")
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limit),

            Order.countDocuments()
        ])

        res.status(200).json({
            success: true,
            totalOrders,
            currentPage: page,
            totalPages: Math.ceil(totalOrders / limit),
            orders
        })
    } catch (error) {
        next(error)
    }
}

// 4. Update order status (admin/superadmin).
const updateOrderStatus = async (req, res, next) => {
    const session = await mongoose.startSession()

    try {
        const { orderId } = req.params
        const { orderStatus } = req.body

        if (!mongoose.Types.ObjectId.isValid(orderId)) {
            const error = new Error("Invalid order ID")
            error.statusCode = 400
            throw error
        }

        const allowedTransitions = {
            PLACED: ["CONFIRMED", "CANCELLED"],
            CONFIRMED: ["PROCESSING", "CANCELLED"],
            PROCESSING: ["SHIPPED", "CANCELLED"],
            SHIPPED: ["DELIVERED"],
            DELIVERED: [],
            CANCELLED: []
        }

        let updatedOrder

        await session.withTransaction(async () => {
            const order = await Order.findById(orderId).session(session)

            if (!order) {
                const error = new Error("Order not found")
                error.statusCode = 404
                throw error
            }

            if (
                !allowedTransitions[order.orderStatus] ||
                !allowedTransitions[order.orderStatus].includes(orderStatus)
            ) {
                const error = new Error(
                    `Cannot change order status from ${order.orderStatus} to ${orderStatus}`
                )
                error.statusCode = 400
                throw error
            }

            // Prevent unsafe candellation of paid or Razorpay orders.
            if (
                orderStatus === "CANCELLED" &&
                (
                    order.paymentStatus === "PAID" ||
                    order.paymentMethod === "RAZORPAY"
                )
            ) {
                const error = new Error(
                    "Paid orders and Razorpay orders cannot be cancelled until payment cancellation and refund handling are implemented"
                )
                error.statusCode = 409
                throw error
            }

            // Restore stock if the order is cancelled.
            if (orderStatus === "CANCELLED") {

                for (const item of order.items) {
                    await Product.updateOne(
                    { _id: item.product },
                    { $inc: { stock: item.quantity }},
                    { session }
                    )
                }
            }

            order.orderStatus = orderStatus
            await order.save({ session})
            updatedOrder = order
        })

        res.status(200).json({
            success: true,
            message: "Order status updated successfully",
            order: updatedOrder
        })
    } catch (error) {
        next(error)
    } finally {
        await session.endSession()
    }
}

// 5. Confirm actual COD cash collection (admin/superadmin).
const confirmCodPaymentCollection = async(req, res, next) => {
    const session = await mongoose.startSession()

    try {
        const { orderId } = req.params

        if (!mongoose.Types.ObjectId.isValid(orderId)) {
            const error = new Error("Invalid order ID")
            error.statusCode = 400
            throw error
        }

        let updatedOrder

        await session.withTransaction(async () => {
            const order = await Order.findById(orderId).session(session)

            if (!order) {
                const error = new Error("Order not found")
                error.statusCode = 404
                throw error
            }

            if (order.paymentMethod !== "COD") {
                const error = new Error(
                    "This order is not a Cash on Delivery order"
                )
                error.statusCode = 400
                throw error
            }

            if (order.orderStatus === "CANCELLED") {
                const error = new Error(
                    "Cannot collect payment for a cancelled order"
                )
                error.statusCode = 400
                throw error
            }

            if (order.paymentStatus !== "PENDING") {
                const error = new Error(
                    "Payment is not pending or has already been processed"
                )
                error.statusCode = 409
                throw error
            }

            // Confirm payment only after actual cash collection.
            order.paymentStatus = "PAID"
            await order.save({ session })

            // Record the successful payment collection in the same transaction.
            await SecurityEvent.create([{
                actorId: req.user.id,
                targetUserId: order.user,
                eventType: "COD_PAYMENT_COLLECTION_SUCCEEDED",
                message: `COD payment collected for order ${order._id}; amount ${order.totalAmount}`,
                requestId: req.requestId
            }], { session })

            updatedOrder = order
        })
        res.status(200).json({
            success: true,
            message: "COD payment collection confirmed successfully",
            order: updatedOrder
        })
    } catch (error) {
        next(error)
    } finally {
        await session.endSession()
    }
}

// 6. Create a Razorpay order.
const createRazorPayOrder = async (req, res, next) => {
    const session = await mongoose.startSession()

    try {
        const { shippingAddress } = req.body

        const requiredFields = [
            "fullName",
            "phone",
            "addressLine1",
            "city",
            "state",
            "postalCode"
        ]

        if (
            !shippingAddress ||
            typeof shippingAddress !== "object" ||
            Array.isArray(shippingAddress) ||
            requiredFields.some(field =>
                typeof shippingAddress[field] !== "string" ||
                !shippingAddress[field].trim()
            )
        ) {
            const error = new Error("Please provide a valid shipping address")
            error.statusCode = 400
            throw error
        }
        // Read the cart and calculated the amount using database prices.
        const cart = await Cart.findOne({ user: req.user.id })

        if (!cart || cart.items.length === 0) {
            const error = new Error("Your cart is empty")
            error.statusCode = 400
            throw error
        }

        const productIds = cart.items.map(item => item.product)

        const products =await Product.find({
            _id: { $in: productIds }
        })

        const productMap = new Map(
            products.map(product => [
                product._id.toString(),
                product
            ])
        )

        let subtotal = 0

        for (const cartItem of cart.items) {
            const product = productMap.get(
                cartItem.product.toString()
            )

            if (!product) {
                const error = new Error(
                    "One or more products are no longer available"
                )
                error.statusCode = 404
                throw error
            }

            if (
                !Number.isInteger(cartItem.quantity) ||
                cartItem.quantity <= 0
            ) {
                const error = new Error("Invalid product quantity in cart")
                error.statusCode = 400
                throw error
            }

            if (product.stock < cartItem.quantity) {
                const error = new Error(
                    `Insufficient stock for ${product.name}`
                )
                error.statusCode = 409
                throw error
            }

            subtotal += product.price * cartItem.quantity
        }

        const shippingFee = 0
        const totalAmount = subtotal + shippingFee
        const amountInPaise = Math.round(totalAmount * 100)

        if (
            !Number.isSafeInteger(amountInPaise) ||
            amountInPaise <= 0
        ) {
            const error = new Error("Invalid order amount")
            error.statusCode = 400
            throw error
        }

        // Create the payment order through Razorpay.
        const razorpay = getRazorpayClient()

        const razorpayOrder = await razorpay.orders.create({
            amount: amountInPaise,
            currency: "INR",
            receipt: `dh99_${Date.now()}_${crypto.randomBytes(6).toString("hex")}`,
            notes: {
                shopzoneUserId: req.user.id
            }
        })

        let createdOrder

        // Recheck the cart and reserve stock in a database transaction.
        await session.withTransaction(async () => {
            const currentCart = await Cart.findOne({
                user: req.user.id
            }).session(session)

            if (!currentCart || currentCart.items.length === 0) {
                const error = new Error(
                    "Your cart changed. Please try checkout again."
                )
                error.statusCode = 409
                throw error
            }

            // Ensure the cart has not changed during Razorpay order creation.
            const getCartSnapshot = items =>
                items.map(item => ({
                    product: item.product.toString(),
                    quantity: item.quantity
                })).sort((a,b) =>
                    a.product.localeCompare(b.product)
                )

            if (
                JSON.stringify(getCartSnapshot(currentCart.items)) !==
                JSON.stringify(getCartSnapshot(cart.items))
            ) {
                const error = new Error(
                    "Your cart changed. Please try checkout again."
                )
                error.statusCode = 409
                throw error
            }

            const currentProducts = await Product.find({
                _id: { $in: currentCart.items.map(item => item.product)}
            }).session(session)

            const currentProductMap = new Map(
                currentProducts.map(product => [
                    product._id.toString(),
                    product
                ])
            )

            let currentSubtotal = 0


            for (const cartItem of currentCart.items) {
                const product = currentProductMap.get(
                    cartItem.product.toString()
                )

                if (!product) {
                    const error = new Error(
                        "One or more products are no longer available"
                    )
                    error.statusCode = 404
                    throw error
                }

                if (product.stock < cartItem.quantity) {
                    const error = new Error(
                        `Insufficient stock for ${product.name}`
                    )
                    error.statusCode = 409
                    throw error
                }

                currentSubtotal += product.price * cartItem.quantity


            }

            const marketplaceRecords = await buildSellerOrderRecords({
                cartItems: currentCart.items,
                productMap: currentProductMap,
                userId: req.user.id,
                session
            })

            const orderItems = marketplaceRecords.items

            const currentTotal = currentSubtotal + shippingFee

            if (Math.round(currentTotal * 100) !== razorpayOrder.amount) {
                const error = new Error(
                    "Product prices changed. Please try checkout again."
                )
                error.statusCode = 409
                throw error
            }

            const order = new Order({
                user: req.user.id,
                ...marketplaceRecords,
                items: orderItems,
                shippingAddress,
                subtotal: currentSubtotal,
                shippingFee,
                totalAmount: currentTotal,
                paymentMethod: "RAZORPAY",
                paymentStatus: "PENDING",
                orderStatus: "PLACED",
                razorpayOrderId: razorpayOrder.id
            })

            await order.save({ session })

            // Reserve stock safely.
            for (const item of orderItems) {
                const stockUpdate = await Product.updateOne(
                    {
                        _id: item.product,
                        stock: { $gte: item.quantity }
                    },
                    {
                        $inc: { stock: -item.quantity }
                    },
                    { session }
                )

                if (stockUpdate.modifiedCount !== 1) {
                    const error = new Error(
                        `Stock changed while placing the order for ${item.name}. Please try again.`
                    )
                    error.statusCode = 409
                    throw error
                }
            }

            // Clear cart only after the DealHub99 order is saved.
            currentCart.items = []
            await currentCart.save({ session })

            createdOrder = order
        })

        res.status(201).json({
            success: true,
            message: "Razorpay order created successfully",
            order: createdOrder,
            razorpay: {
                keyId: process.env.RAZORPAY_KEY_ID,
                orderId: razorpayOrder.id,
                amount: razorpayOrder.amount,
                currency: razorpayOrder.currency
            }
        })
    } catch (error) {
        next(error)
    } finally {
        await session.endSession()
    }
}

// 7. Verify Razorpay payment.
const verifyRazorpayPayment = async (req, res, next) => {
    const session = await mongoose.startSession()

    try {
        const {
            razorpay_order_id,
            razorpay_payment_id,
            razorpay_signature
        } = req.body

        if (
            typeof razorpay_order_id !== "string" ||
            typeof razorpay_payment_id !== "string" ||
            typeof razorpay_signature !== "string" ||
            !/^[a-f0-9]{64}$/i.test(razorpay_signature)
        ) {
            const error = new Error("Invalid payment verification details")
            error.statusCode = 400
            throw error
        }

        const order = await Order.findOne({
            razorpayOrderId: razorpay_order_id,
            user: req.user.id,
            paymentMethod: "RAZORPAY"
        })

        if (!order) {
            const error = new Error("Razorpay order not found")
            error.statusCode = 404
            throw error
        }

        // Verify the signature on the backend.
        const expectedSignature = crypto
            .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
            .update(`${razorpay_order_id}|${razorpay_payment_id}`)
            .digest("hex")

        const expectedBuffer = Buffer.from(expectedSignature, "hex")
        const receivedBuffer = Buffer.from(razorpay_signature, "hex")

        const signatureIsValid =
            expectedBuffer.length === receivedBuffer.length &&
            crypto.timingSafeEqual(expectedBuffer, receivedBuffer)

        if (!signatureIsValid) {
            await SecurityEvent.create({
                actorId: req.user.id,
                targetUserId: order.user,
                eventType: "RAZORPAY_PAYMENT_VERIFICATION_FAILED",
                message: `Razorpay signature verification failed for order ${order._id}`,
                requestId: req.requestId
            })

            const error = new Error("Payment signature verification failed")
            error.statusCode = 400
            throw error
        }

        // Confirm payment details directly with Razorpay.
        const razorpay = getRazorpayClient()
        const payment = await razorpay.payments.fetch(razorpay_payment_id)

        if (
            payment.order_id !== razorpay_order_id ||
            payment.amount !== Math.round(order.totalAmount * 100) ||
            payment.currency !== "INR"
        ) {
            await SecurityEvent.create({
                actorId: req.user.id,
                targetUserId: order.user,
                eventType: "RAZORPAY_PAYMENT_VERIFICATION_FAILED",
                message: `Razorpay payment details did not match order ${order._id}`,
                requestId: req.requestId
            })

            const error = new Error("Payment details do not match this order")
            error.statusCode = 400
            throw error
        }

        if (payment.status !== "captured") {
            const error = new Error(
                "Payment has not been captured yet. Please wait for confirmation."
            )
            error.statusCode = 409
            throw error
        }

        let updatedOrder
        let alreadyPaid = false

        await session.withTransaction(async () => {
            const currentOrder = await Order.findOne({
                _id: order._id,
                user: req.user.id
            }).session(session)

            if (!currentOrder) {
                const error = new Error("Order not found")
                error.statusCode = 404
                throw error
            }

            // Repeated verification of the same successful payment is safe.
            if (currentOrder.paymentStatus === "PAID") {
                if (
                    currentOrder.razorpayPaymentId === razorpay_payment_id
                ) {
                    alreadyPaid = true
                    updatedOrder = currentOrder
                    return
                }

                const error = new Error(
                    "A different payment has already been recorded for this order"
                )
                error.statusCode = 409
                throw error
            }

            if (
                currentOrder.paymentMethod !== "RAZORPAY" ||
                currentOrder.razorpayOrderId !== razorpay_order_id ||
                currentOrder.paymentStatus !== "PENDING" ||
                currentOrder.orderStatus === "CANCELLED"
            ) {
                const error = new Error(
                    "This order is not eligible for payment confirmation"
                )
                error.statusCode = 409
                throw error
            }

            currentOrder.paymentStatus = "PAID"
            currentOrder.razorpayPaymentId = razorpay_payment_id

            await currentOrder.save({ session })

            await SecurityEvent.create([{
                actorId: req.user.id,
                targetUserId: currentOrder.user,
                eventType: "RAZORPAY_PAYMENT_SUCCEEDED",
                message: `Razorpay payment confirmed for order ${currentOrder._id}; amount ${currentOrder.totalAmount}`,
                requestId: req.requestId
            }], { session })

            updatedOrder = currentOrder
        })

        res.status(200).json({
            success: true,
            message: alreadyPaid
                ? "Payment was already verified successfully"
                : "Razorpay payment verified successfully",
            order: updatedOrder
        })
    } catch (error) {
        next(error)
    } finally {
        await session.endSession()
    }
}

module.exports = {
    placeOrder,
    getMyOrders,
    cancelMyOrder,
    getAllOrders,
    updateOrderStatus,
    confirmCodPaymentCollection,
    createRazorPayOrder,
    verifyRazorpayPayment
}