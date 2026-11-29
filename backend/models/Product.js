const mongoose = require("mongoose");

const productSchema = new mongoose.Schema({

    name: {
        type: String,
        required:[true, "Product name is required"],
        trim: true,
        minlength: [2, "Product name must be at least 2 characters"],
        maxlength: [100, "Product name cannot exceed 100 characters"]
    },

    price: {
        type: Number,
        required: [true, "Product price is required"],
        min: [0.01, "Product price cannot be negative"]
    },

    originalPrice: {
        type: Number,
        min: [0.01, "Original price must be greater than zero"],
        validate: {
            validator: function (value) {
                return value == null || value > this.price;
            },
            message: "Original price must be greater than selling price"
        }
    },

    description: {
        type: String,
        trim: true,
        maxlength: [1000, "Description cannot exceed 1000 characters"]
    },

    category: {
        type: String,
        required: [true, "Product category is required"],
        trim: true,
        minlength: [2, "Category must be at least 2 characters"],
        maxlength: [50, "Category cannot exceed 50 characters"]
    },

    condition: {
        type: String,
        required: [true, "Product condition is required"],
        enum: {
            values: [
                "brand_new",
                "factory_seconds",
                "refurbished",
                "pre_owned"
            ],
            message: "Invalid product condition"
        }
    },

    image:{
        type: String,
        trim: true,
        maxlength: [500, "Image path cannot exceed 500 characters"]
    },

    stock: {
        type: Number,
        default: 0 ,
        min: [0, "Stock cannot be negative"],
        max: [1000000, "Stock cannot exceed 1000000"],
        validate: {
            validator: Number.isInteger,
            message: "Stock must be a whole number"
        }
    },

    rating: {
        type: Number,
        default: 0,
        min: [0, "Rating cannot be below 0"],
        max: [5, "Rating cannot exceed 5"]
    },

    seller: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Seller",
        default: null,
        index: true
    },
},
{
    timestamps: true,
    versionKey: false
}
);

module.exports = mongoose.model("Product", productSchema);