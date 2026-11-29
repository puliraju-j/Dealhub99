

const  Product = require("../models/Product");

// Allowed fields that can be submitted when creating or updating a product.
const allowedProductFields = [
    "name",
    "price",
    "originalPrice",
    "description",
    "category",
    "condition",
    "image",
    "stock",
    "rating"
]

// Reusable condition list
const allowedProductConditions = [
    "brand_new",
    "factory_seconds",
    "refurbished",
    "pre_owned"
]

// Validate the request body and reject unsupported fields.
const validateProductBody = (body) => {
    if (
        !body ||
        typeof body !== "object" ||
        Array.isArray(body)
    ) {
        return {
            valid: false,
            message: "Request body must be a JSON object"
        }
    }

    const fields = Object.keys(body)

    if (fields.length === 0) {
        return {
            valid: false,
            message: "At least one product field is required"
        }
    }

    const invalidFields = fields.filter(
        field => !allowedProductFields.includes(field)
    )

    if (invalidFields.length > 0) {
        return {
            valid: false,
            message: "Request contains unsupported fields",
            errors: invalidFields
        }
    }

    return { valid: true }
}

// Validate selling price and optional discount price.
const validateProductPricing = (body, existingProduct = null) => {
    const price = Object.prototype.hasOwnProperty.call(body, "price")
        ? body.price
        : existingProduct?.price

        const originalPrice = Object.prototype.hasOwnProperty.call(body, "originalPrice")
            ? body.originalPrice
            : existingProduct?.originalPrice

        if (
            typeof price !== "number" ||
            !Number.isFinite(price) ||
            price <= 0
        ) {
            return {
                valid: false,
                message: "Selling price must be a valid positive number."
            }
        }

        // null is allowed to remove an existing discount.
        if (originalPrice == null) {
            return { valid: true }
        }

        if (
            typeof originalPrice !== "number" ||
            !Number.isFinite(originalPrice) ||
            originalPrice <= price
        ) {
            return {
                valid: false,
                message: "Original price must be a valid number greater than the selling price."
            }
        }

        return { valid: true };
}

// GET /api/products
// Public: Get all products.
const getProducts = async (req, res, next) => {
    try{

        const { mode } = req.query

        const filter = {}


        // Filter products according to the selected shopping mode.
        if (mode === "brand-new") {
            filter.condition = {
                $in: ["brand_new", "factory_seconds"]
            }
        }else if (mode === "pre-owned") {
            filter.condition = {
                $in: ["refurbished", "pre_owned"]
            }
        } else if (mode !== undefined) {
            return res.status(400).json({
                success: false,
                message: "Invalid shopping mode. Use brand-new or pre-owned."
            })
        }

        const products = await Product.find(filter)

        return res.status(200).json({
            success: true,
            count: products.length,
            data: products
        });

       } catch (error) {
        return next(error)
        };
    }

// GET /api/products/:id
// Public: Get one product by ID
const getProductById = async (req, res, next) => {
    try {
        const { id } = req.params

        //Validate the MongoDB objectId.
        if (!/^[0-9a-fA-F]{24}$/.test(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid request data"
            })
        }

        const product = await Product.findById(id);

        if (!product) {
            return res.status(404).json({
                success: false,
                message: "Product not found"
            });
        }

        return res.status(200).json({
            success: true,
            data: product
        });

    } catch (error) {
       return next(error)
    }
};

//POST /api/products
// Admin and superadmin: Create a product.
const createProduct = async (req, res, next) => {
    try{
        const validation = validateProductBody(req.body)
        if (!validation.valid) {
            return res.status(400).json({
                success: false,
                message: validation.message,
                ...(validation.errors && {
                    errors: validation.errors
                })
            })
        }


        if (!allowedProductConditions.includes(req.body.condition)) {
            return res.status(400).json({
                success: false,
                message: "A valid product condition is required."
            })
        }

        const pricingValidation = validateProductPricing(req.body)

        if (!pricingValidation.valid) {
            return res.status(400).json({
                success: false,
                message: pricingValidation.message
            })
        }

     // Create the product only after checking the submitted fields.

        const product = await Product.create(req.body);

        return res.status(201).json({
            success:true,
            message: "Product created successfully",
            data: product
        });

    } catch (error) {
        return next(error)
    }
}

// PUT /api/products/:id
// Admin and superadmin: Update a product.
const updateProduct = async (req, res, next) =>{
    try {
        const { id } = req.params

        // Validate the MongoDB ObjectId.
        if (!/^[0-9a-fA-F]{24}$/.test(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid request data"
            })
        }

        const validation = validateProductBody(req.body)

        if (!validation.valid) {
            return res.status(400).json({
                success: false,
                message: validation.message,
                ...(validation.errors && {
                    errors: validation.errors
                })
            })
        }

        // Find the existing product before updating it.
        const existingProduct = await Product.findById(id)

        if (!existingProduct) {
            return res.status(404).json({
                success: false,
                message: "Product not found"
            })
        }

        const pricingValidation = validateProductPricing(
            req.body,
            existingProduct
        )

        if (!pricingValidation.valid) {
            return res.status(400).json({
                success: false,
                message: pricingValidation.message
            })
        }

        // Use the submitted condition if provided.
        // Otherwise, retain the existing product condition.
        const resultingCondition = Object.prototype.hasOwnProperty.call(
            req.body,
            "condition"
        )
            ? req.body.condition
            : existingProduct.condition

        // Do not allow products to remain without a valid condition.
        if (!allowedProductConditions.includes(resultingCondition)) {
            return res.status(400).json({
                success: false,
                message: "A valid product condition is required before updating this product."
            })
        }

        const product = await Product.findByIdAndUpdate(
            id,
            { $set: req.body },
            {
                new: true,
                runValidators: true,
                strict: "throw"

            }
        )

        return res.status(200).json({
            success: true,
            message: "Product updated successfully",
            data: product
        });
    }catch(error){
        return next(error)
    }
};

// DELETE /api/products/:id
// Admin and superadmin: Delete a product.
const deleteProduct = async (req, res, next) => {
    try {
        const { id } = req.params

        //Validate the MongoDB ObjectId.
        if (!/^[0-9a-fA-F]{24}$/.test(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid request data"
            })
        }

        const product = await Product.findByIdAndDelete(id);
        if(!product){
            return res.status(404).json({
                success: false,
                message: "Product not found"
            })
        }

        return res.status(200).json({
            success: true,
            message: "Product deleted successfully"
        });

    } catch (error) {
        return next(error)
    }
}

module.exports = {
    getProducts,
    getProductById,
    createProduct,
    updateProduct,
    deleteProduct
};