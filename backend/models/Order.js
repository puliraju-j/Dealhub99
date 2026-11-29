

const mongoose = require("mongoose")

// Product details are snapshots: later product edits must not change old orders.
const orderItemSchema = new mongoose.Schema({
    product: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Product",
        required: true,
        immutable: true
    },

    name: {
        type: String,
        required: true,
        trim: true,
        immutable: true
    },

    price: {
        type: Number,
        required: true,
        min: 0,
        immutable: true
    },

    originalPrice: {
        type: Number,
        min: 0,
        default: null,
        immutable: true
    },

    condition: {
        type: String,
        enum: ["brand_new", "factory_seconds", "refurbished", "pre_owned"],
        default: "brand_new",
        immutable: true
    },

    seller: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Seller",
        default: null,
        immutable: true
    },

    sellerStoreName: {
        type: String,
        trim: true,
        default: "",
        immutable: true
    },

    quantity: {
        type: Number,
        required: true,
        min: 1,
        validate: {
            validator: Number.isInteger,
            message: "Quantity must be a whole number"
        },
        immutable: true
    }

},{ _id: false })

const shippingAddressSchema = new mongoose.Schema({
    fullName: {
        type: String,
        required: true,
        trim: true
    },

    phone: {
        type: String,
        required: true,
        trim: true
    },

    addressLine1: {
        type: String,
        required: true,
        trim: true
    },

    addressLine2: {
        type: String,
        trim: true,
        default: ""
    },

    city: {
        type: String,
        required: true,
        trim: true
    },

    state: {
        type: String,
        required: true,
        trim: true
    },

    postalCode: {
        type: String,
        required: true,
        trim: true
    },

    country: {
        type: String,
        required: true,
        trim: true,
        default: "India"
    }
}, { _id: false })

// One fulfilment record per seller in a multi-seller order.
const fulfilmentEventSchema = new mongoose.Schema({
    eventType: {
        type: String,
        required: true,
        trim: true
    },

    status: {
        type: String,
        trim: true,
        default: ""
    },

    actor: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        default: null
    },

    actorRole: {
        type: String,
        trim: true,
        default: "system"
    },

    note: {
        type: String,
        trim: true,
        maxlength: 1000,
        default: ""
    },

    createdAt: {
        type: Date,
        default: Date.now,
        immutable: true
    }
})

const fulfilmentSchema = new mongoose.Schema ({
    seller: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Seller",
        required: true,
        immutable: true
    },

    sellerStoreName: {
        type: String,
        trim: true,
        default: "",
        immutable: true
    },

    // These indexes identify this seller's items in the order.items array.
    itemIndexes: {
        type: [Number],
        required: true
    },

    status: {
        type: String,
        enum: [
            "PENDING_SELLER_RESPONSE",
            "ACCEPTED",
            "REJECTED",
            "PROCESSING",
            "PACKED",
            "SHIPPED",
            "DELIVERED",
            "CANCELLED"
        ],
        default: "PENDING_SELLER_RESPONSE"
    },
    acceptedAt: { type: Date, default: null },
    rejectedAt: { type: Date, default: null },
    shippedAt: { type: Date, default: null },
    deliveredAt: { type: Date, default: null },
    tracking: {
        carrier: { type: String, trim: true, default: "" },
        trackingNumber: { type: String, trim: true, default: "" },
        trackingUrl: { type: String, trim: true, default: "" }
    },
    events: {
        type: [fulfilmentEventSchema],
        default: []
    }
}, {timestamps: true })

// Records notidication attempts. Creating a PENDING record does not itself send a notification.
const sellerNotificationSchema = new mongoose.Schema({
    seller: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Seller",
        required: true
    },

    recipientUser: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true
    },

    recipientEmail: {
        type: String,
        trim: true,
        lowercase: true,
        default: ""
    },

    channel: {
        type: String,
        enum: ["IN_APP", "EMAIL", "SMS"],
        default: "IN_APP"
    },

    status: {
        type: String,
        enum: ["PENDING", "SENT", "FAILED", "READ"],
        default: "PENDING"
    },

    attempts: {
        type: Number,
        min: 0,
        default: 0
    },

    sentAt: { type: Date, default: null },
    lastAttemptAt: { type: Date, default: null },
    failureReason: {
        type: String,
        trim: true,
        maxlength: 1000,
        default: ""
    }
}, { timestamps: true })

// Invoice references and issue status; actual invoice generation is a separate step.
const invoiceSchema = new mongoose.Schema({
    seller: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Seller",
        default: null
    },

    invoiceNumber: {
        type: String,
        trim: true,
        default: ""
    },

    status: {
        type: String,
        enum: ["PENDING", "DRAFT", "ISSUED", "VOID"],
        default: "PENDING"
    },

    issuedAt: { type: Date, default: null },
    documentUrl: {
        type: String,
        trim: true,
        default: ""
    }
}, { timestamps: true })

// Order evidence history. Application code should append events, never edit or delete them.
const evidenceEventSchema = new mongoose.Schema({
    eventType: {
        type: String,
        required: true,
        trim: true
    },
    actor: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        default: null
    },
    actorRole: {
        type: String,
        trim: true,
        default: "system"
    },
    message: {
        type: String,
        trim: true,
        maxlength: 1000,
        default: ""
    },
    metadata: {
        type: mongoose.Schema.Types.Mixed,
        default: {}
    },
    createdAt: {
        type: Date,
        default: Date.now,
        immutable: true
    }
})


const orderSchema = new mongoose.Schema({

    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true
    },

    items: {
        type: [orderItemSchema],
        required: true,
        validate: {
            validator: items => items.length > 0,
            message: "An order must contain at least one item"
        }
    },

    shippingAddress: {
        type: shippingAddressSchema,
        required: true
    },

    subtotal: {
        type: Number,
        required: true,
        min: 0
    },

    shippingFee: {
        type: Number,
        required: true,
        min: 0,
        default: 0
    },

    totalAmount: {
        type: Number,
        required: true,
        min: 0
    },

    paymentMethod: {
        type: String,
        enum: ["COD", "RAZORPAY"],
        required: true
    },

    paymentStatus: {
        type: String,
        enum: ["PENDING", "PAID", "FAILED", "REFUNDED"],
        default: "PENDING"
    },

    orderStatus: {
        type: String,
        enum: [
            "PLACED",
            "CONFIRMED",
            "PROCESSING",
            "SHIPPED",
            "DELIVERED",
            "CANCELLED"
        ],
        default: "PLACED"
    },

    razorpayOrderId: {
        type: String,
        default: null
    },

    razorpayPaymentId: {
        type: String,
        default: null
    },
// Seller-specific fulfilment and notification records.
    fulfilments: {
        type: [fulfilmentSchema],
        default: []
    },
    sellerNotifications: {
        type: [sellerNotificationSchema],
        default: []
    },

    // Invoice records can be order-wide or seller-specific.
    invoices: {
        type: [invoiceSchema],
        default: []
    },

    // Append-only evidence timeline maintained by application logic.
    evidenceHistory: {
        type: [evidenceEventSchema],
        default: []
    }
}, {
    timestamps: true,
    versionKey: false
})


orderSchema.index({ user: 1, createdAt: -1 })
orderSchema.index({ orderStatus: 1, createdAt: -1})
orderSchema.index({ "fulfillments.seller": 1, createdAt: -1 })

module.exports = mongoose.model("Order", orderSchema)