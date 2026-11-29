

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import "./App.css"

const API_URL = "http://localhost:5000/api/products"

function PriceDisplay({ product }) {
  const price = Number(product.price)
  const originalPrice = Number(product.originalPrice)

  const hasDiscount =
    Number.isFinite(originalPrice) &&
    originalPrice > price &&
    price > 0

  const discount = hasDiscount
    ? Math.round(((originalPrice - price) / originalPrice) * 100)
    : 0

  return (
    <div className="product-price-display">
      <strong className="selling-price">
        ₹{price.toLocaleString("en-IN")}
      </strong>

      {hasDiscount ? (
        <>
          <span className="original-price">
            ₹{originalPrice.toLocaleString("en-IN")}
          </span>

          <span className="discount-label">
            {discount}% OFF
          </span>
        </>
      ) : (
        <span className="best-price-label">
          ✦ Best Price
        </span>
      )}
    </div>
  )
}

function getStockLabel(stock) {
  const quantity = Number(stock)

  if (!Number.isFinite(quantity) || quantity <= 0 ) {
    return "Out of Stock"
  }

  if (quantity <= 10) {
    return `Low Stock. Only ${quantity} left`
  }

  return "In Stock"
}

function App() {
  const [mode, setMode] = useState("brand-new")
  const [products, setProducts] = useState([])
  const [cart, setCart] = useState([])
  const [cartLoading, setCartLoading] = useState(false)
  const [cartError, setCartError] = useState("")
  const [checkoutLoading, setCheckoutLoading] = useState(false)
  const [checkoutError, setCheckoutError] = useState("")
  const [placedOrder, setPlacedOrder] = useState(null)
  const [myOrders, setMyOrders] = useState([])
  const [ordersLoading, setOrdersLoading] = useState(false)
  const [ordersError, setOrdersError] = useState("")
  const [cancelLoadingId, setCancelLoadingId] = useState("")
  const [search, setSearch] = useState("")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [language, setLanguage] = useState("en")
  const [isAddressOpen, setIsAddressOpen] = useState(false)
  const [showAddressForm, setShowAddressForm] = useState(false)
  const [savedAddresses, setSavedAddresses] = useState([])
  const [selectedAddressId, setSelectedAddressId] = useState("")
  const [editingAddressId, setEditingAddressId] = useState(null)

  const [addressForm, setAddressForm] = useState({
    fullName: "",
    phone: "",
    addressLine1: "",
    addressLine2: "",
    city: "",
    state: "",
    pinCode: "",
    addressType: "Home",
  })

  const emptyAddressForm = {
    fullName: "",
    phone: "",
    addressLine1: "",
    addressLine2: "",
    city: "",
    state: "",
    pinCode: "",
    addressType: "Home",
  }

  const [addressFormInitial, setAddressFormInitial] = useState(emptyAddressForm)
  const [showAddressExitConfirm, setShowAddressExitConfirm] = useState(false)
  const [addressExitAction, setAddressExitAction] = useState("")
  const addressFormRef = useRef(null)

  const [retryCount, setRetryCount] = useState(0)

  const [currentPage, setCurrentPage] = useState("home")
  const [loginForm, setLoginForm] = useState({
    email: "",
    password: "",
  })
  const [loginLoading, setLoginLoading] = useState(false)
  const [loginError, setLoginError] = useState("")
  const [loginMessage, setLoginMessage] = useState("")
  const [isLoggedIn, setIsLoggedIn] = useState(
    Boolean(sessionStorage.getItem("dealhubToken"))
  )

  const [loggedInUser, setLoggedInUser] = useState(null)
  const [showPassword, setShowPassword] = useState(false)
  const [selectedProduct, setSelectedProduct] = useState(null)
  const [productDetailsLoading, setProductDetailsLoading] = useState(false)
  const [productDetailsError, setProductDetailsError] = useState("")
  const [accountMenuOpen, setAccountMenuOpen] = useState(false)

  useEffect(() => {
    const controller = new AbortController()

    async function loadProducts() {
      setLoading(true)
      setError("")

      try {
        const response = await fetch(`${API_URL}?mode=${mode}`, {
          signal: controller.signal,
        })

        const result = await response.json()

        if (!response.ok) {
          throw new Error(result.message || "Unable to load products.")
        }

        const productList = Array.isArray(result)
          ? result
          : Array.isArray(result.data)
            ? result.data
            : Array.isArray(result.data?.products)
              ? result.data.products
              : []

        setProducts(productList)
      } catch (err) {
        if (err.name !== "AbortError") {
          setError(err.message || "Something went wrong.")
          setProducts([])
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    loadProducts()

    return () => controller.abort()
  }, [mode, retryCount])

  const filteredProducts = useMemo(() => {
    const term = search.trim().toLowerCase()

    if (!term) return products

    return products.filter((product) =>
      [product.name, product.category, product.description, product.condition]
        .filter(Boolean)
        .some((value) => value.toLowerCase().includes(term))
    )
  }, [products, search])

  function conditionLabel(condition) {
    const labels = {
      brand_new: "Brand New",
      factory_seconds: "Factory Seconds",
      refurbished: "Refurbished",
      pre_owned: "Pre-owned",
    }

    return labels[condition] || condition
  }

  const loadCart = useCallback(async () => {
    const token = sessionStorage.getItem("dealhubToken")

    if (!token) {
      setCart([])
      return
    }

    setCartLoading(true)
    setCartError("")

    try {
      const response = await fetch("http://localhost:5000/api/cart", {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      })

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Unable to load cart")
      }

      setCart(result.items || [])
    } catch (error) {
      setCartError(error.message)
    } finally {
      setCartLoading(false)
    }
  }, [])

  async function handleAddToCart(productId) {
    const token = sessionStorage.getItem("dealhubToken")

    if (!token) {
      setCurrentPage("login")
      return
    }

    setCartError("")

    try {
      const response = await fetch("http://localhost:5000/api/cart/add", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          productId,
          quantity: 1,
        }),
      })

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Unable to add product")
      }

      await loadCart()
      setSelectedProduct(null)
      alert("Product added to cart successfully!")
    } catch (error) {
      setCartError(error.message)
      alert(error.message)
    }
  }

  async function handleUpdateCartQuantity(productId, quantity) {
    if (quantity < 1) return

    try {
      const response = await fetch(
        `http://localhost:5000/api/cart/${productId}`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${sessionStorage.getItem("dealhubToken")}`,
          },
          body: JSON.stringify({ quantity }),
        }
      )

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Unable to update quantity")
      }

      await loadCart()
    } catch (error) {
      alert(error.message)
    }
  }

  async function handleRemoveFromCart(productId) {
    try {
      const response = await fetch(
        `http://localhost:5000/api/cart/${productId}`,
        {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${sessionStorage.getItem("dealhubToken")}`,
          },
        }
      )

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Unable to remove product")
      }

      await loadCart()
    } catch (error) {
      alert(error.message)
    }
  }

  async function handlePlaceCodOrder() {
  const token = sessionStorage.getItem("dealhubToken")

  if (!token) {
    setCurrentPage("login")
    return
  }

  if (!selectedAddress) {
    setCheckoutError("Please select a delivery address.")
    setIsAddressOpen(true)
    setShowAddressForm(false)
    return
  }

  setCheckoutLoading(true)
  setCheckoutError("")

  try {
    const response = await fetch("http://localhost:5000/api/orders", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        shippingAddress: {
          fullName: selectedAddress.fullName,
          phone: selectedAddress.phone,
          addressLine1: selectedAddress.addressLine1,
          addressLine2: selectedAddress.addressLine2 || "",
          city: selectedAddress.city,
          state: selectedAddress.state,
          postalCode: selectedAddress.pinCode,
          country: selectedAddress.country || "India",
        },
        paymentMethod: "COD",
      }),
    })

    const result = await response.json()

    if (!response.ok || !result.success) {
      throw new Error(result.message || "Unable to place your order.")
    }

    setPlacedOrder(result.order)
    setCart([])
    setCurrentPage("order-success")
  } catch (error) {
    setCheckoutError(error.message)
  } finally {
    setCheckoutLoading(false)
  }
  }

  async function loadMyOrders() {
  const token = sessionStorage.getItem("dealhubToken")

  if (!token) {
    setCurrentPage("login")
    return
  }

  setOrdersLoading(true)
  setOrdersError("")

  try {
    const response = await fetch("http://localhost:5000/api/orders/my-orders", {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    })

    const result = await response.json()

    if (!response.ok || !result.success) {
      throw new Error(result.message || "Unable to load your orders")
    }

    setMyOrders(result.orders || [])
  } catch (error) {
    setOrdersError(error.message)
  } finally {
    setOrdersLoading(false)
  }
  }

  async function handleCancelOrder(orderId) {
  if (!window.confirm("Are you sure you want to cancel this order?")) {
    return
  }

  setCancelLoadingId(orderId)
  setOrdersError("")

  try {
    const response = await fetch(
      `http://localhost:5000/api/orders/${orderId}/cancel`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${sessionStorage.getItem("dealhubToken")}`,
        },
      }
    )

    const result = await response.json()

    if (!response.ok || !result.success) {
      throw new Error(result.message || "Unable to cancel order")
    }

    await loadMyOrders()
    alert("Order cancelled successfully.")
  } catch (error) {
    setOrdersError(error.message)
  } finally {
    setCancelLoadingId("")
  }
  }

  async function handleViewProduct(productId) {
    setSelectedProduct(null)
    setProductDetailsError("")
    setProductDetailsLoading(true)

    try {
      const response = await fetch(`${API_URL}/${productId}`)
      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Unable to load product details")
      }

      setSelectedProduct(result.data)
    } catch (error) {
      setProductDetailsError(error.message)
    } finally {
      setProductDetailsLoading(false)
    }
  }

  async function handleLogin(event) {
    event.preventDefault()

    setLoginLoading(true)
    setLoginError("")
    setLoginMessage("")

    try {
      const response = await fetch("http://localhost:5000/api/users/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: loginForm.email.trim(),
          password: loginForm.password,
        }),
      })

      const result = await response.json()

      if (!response.ok || !result.success || !result.token) {
        throw new Error(result.message || "Login failed")
      }

      sessionStorage.setItem("dealhubToken", result.token)

      setIsLoggedIn(true)
      await loadUserProfile()
      setLoginForm({ email: "", password: "" })
      setLoginMessage("Login successful!")
      setCurrentPage("home")
    } catch (error) {
      setLoginError(error.message || "Unable to log in")
    } finally {
      setLoginLoading(false)
    }
  }


  const loadSavedAddresses = useCallback(async () => {
    const token = sessionStorage.getItem("dealhubToken")

    if (!token) {
      setSavedAddresses([])
      setSelectedAddressId("")
      return
    }

    try {
      const response = await fetch(
        "http://localhost:5000/api/users/addresses",
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      )

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Failed to load addresses")
      }

      const addresses = (result.addresses || []).map((address) => ({
        ...address,
        id: address._id,
      }))

      setSavedAddresses(addresses)

      const defaultAddress = addresses.find(
        (address) => address.isDefault
      )

      setSelectedAddressId(defaultAddress?.id || "")
    } catch (error) {
      console.error("Load addresses error:", error.message)
      setSavedAddresses([])
      setSelectedAddressId("")
    }
  }, [])

  const loadUserProfile = useCallback(async () => {
  const token = sessionStorage.getItem("dealhubToken")

    if (!token) {
      setIsLoggedIn(false)
      setLoggedInUser(null)
      setCart([])
      return
    }

    try {
      const response = await fetch(
        "http://localhost:5000/api/users/profile",
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      )

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error("Session expired")
      }

      setLoggedInUser(result.user)
      setIsLoggedIn(true)
      await loadSavedAddresses()
      await loadCart()
    } catch {
      sessionStorage.removeItem("dealhubToken")
      setLoggedInUser(null)
      setIsLoggedIn(false)
    }
  }, [loadSavedAddresses, loadCart])

    useEffect(() => {
    loadUserProfile()
  }, [loadUserProfile])

  function handleLogout() {
    sessionStorage.removeItem("dealhubToken")
    setLoggedInUser(null)
    setIsLoggedIn(false)
    setAccountMenuOpen(false)
    setCurrentPage("home")
    setSavedAddresses([])
    setSelectedAddressId("")
    setShowAddressForm(false)
    setIsAddressOpen(false)
    setCart([])
    setCartError("")
  }

  function handleAddressChange(event) {
    const { name, value } = event.target

    setAddressForm((previous) => ({
      ...previous,
      [name]: value,
    }))
  }

  function handleEditAddress(address) {
    const formData = {
      fullName: address.fullName,
      phone: address.phone,
      addressLine1: address.addressLine1,
      addressLine2: address.addressLine2 || "",
      city: address.city,
      state: address.state,
      pinCode: address.pinCode,
      addressType: address.addressType,
    }

    setEditingAddressId(address.id)
    setAddressForm(formData)
    setAddressFormInitial(formData)
    setShowAddressForm(true)
  }

  async function handleDeleteAddress(id) {
    const confirmed = window.confirm("Are you sure you want to delete this address?")

    if (!confirmed) return

    try {
      const token = sessionStorage.getItem("dealhubToken")

      const response = await fetch(
        `http://localhost:5000/api/users/addresses/${id}`,
        {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      )

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Failed to delete address")
      }

      await loadSavedAddresses()

      if (editingAddressId === id) {
        setEditingAddressId(null)
        setShowAddressForm(false)
        setAddressForm(emptyAddressForm)
        setAddressFormInitial(emptyAddressForm)
      }
    } catch (error) {
      alert(error.message)
    }
  }

  async function saveAddress(shouldSelect = false) {
    try {
      const token = sessionStorage.getItem("dealhubToken")

      if (!token) {
        throw new Error("Please log in to save your address")
      }

      const addressData = {
        ...addressForm,
        ...(shouldSelect ? { isDefault: true } : {}),
      }

      const isEditing = Boolean(editingAddressId)

      const response = await fetch(
        isEditing
          ? `http://localhost:5000/api/users/addresses/${editingAddressId}`
          : "http://localhost:5000/api/users/addresses",
        {
          method: isEditing ? "PUT" : "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(addressData),
        }
      )

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Failed to save address")
      }

      await loadSavedAddresses()

      setEditingAddressId(null)
      setShowAddressForm(false)
      setAddressForm(emptyAddressForm)
      setAddressFormInitial(emptyAddressForm)
    } catch (error) {
      alert(error.message)
      throw error
    }
  }

  async function handleSelectAddress(id) {
    try {
      const token = sessionStorage.getItem("dealhubToken")

      const response = await fetch(
        `http://localhost:5000/api/users/addresses/${id}/default`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      )

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Failed to select address")
      }

      await loadSavedAddresses()
    } catch (error) {
      alert(error.message)
    }
  }

  async function handleSaveAddress(event) {
    event.preventDefault()

    const shouldSelect =
      event.nativeEvent.submitter?.value === "select"

    await saveAddress(shouldSelect)
  }

  function finishAddressExit(action) {
    setShowAddressExitConfirm(false)
    setAddressExitAction("")
    setShowAddressForm(false)
    setEditingAddressId(null)
    setAddressForm(emptyAddressForm)
    setAddressFormInitial(emptyAddressForm)

    if (action === "close") {
      setIsAddressOpen(false)
    }
  }

  function requestAddressExit(action) {
    const hasUnsavedChanges =
      JSON.stringify(addressForm) !== JSON.stringify(addressFormInitial)

    if (showAddressForm && hasUnsavedChanges) {
      setAddressExitAction(action)
      setShowAddressExitConfirm(true)
      return
    }

    finishAddressExit(action)
  }

  async function confirmSaveAndExit() {
    if (!addressFormRef.current?.reportValidity()) {
      return
    }

    const action = addressExitAction

    try {
      await saveAddress(false)

      setShowAddressExitConfirm(false)
      setAddressExitAction("")

      if (action === "close") {
        setIsAddressOpen(false)
      }
    } catch {
      // Keep the form open when saving fails.
    }
  }

  const selectedAddress = savedAddresses.find(
    (address) => address.id === selectedAddressId
  )

  return (
    <div className="app">
      <header className="top-bar">
        <div className="top-bar-inner">
          <a className="brand" href="/">
            DealHub<span>99</span>
          </a>

          <div className="location-box">
            <span className="location-label">DELIVER TO</span>
            <button
              className="location-trigger"
              type="button"
              onClick={() => {
                setIsAddressOpen(true)
                setShowAddressForm(false)
              }}
              aria-haspopup="dialog"
              aria-expanded={isAddressOpen}
            >
              <svg
                viewBox="0 0 24 24"
                width="20"
                height="20"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" />
                <circle cx="12" cy="10" r="2.5" />
              </svg>

              <span>
                {selectedAddress
                  ? `${selectedAddress.city} - ${selectedAddress.pinCode}`
                  : "Select your location"}
              </span>

              <span className="location-chevron" aria-hidden="true"></span>
            </button>
          </div>

          <div className="search-box">
            <input
              type="search"
              placeholder="Discover something great..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              aria-label="Search products"
            />
            <button type="button" aria-label="Search">
              Search
            </button>
          </div>

          <select
            className="language-select"
            value={language}
            onChange={(event) => setLanguage(event.target.value)}
            aria-label="Select language"
          >
            <option value="en">EN</option>
            <option value="te">తెలుగు</option>
            <option value="hi">हिन्दी</option>
          </select>

          <nav className="header-links" aria-label="Main navigation">

            <a href="#wishlist">♡ Wishlist</a>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!isLoggedIn) {
                        setCurrentPage("login")
                        return
                        }

                        setCurrentPage("my-orders")
                        await loadMyOrders()
                      }}
                    >
                      Orders
                    </button>
            <button
              type="button"
              onClick={() => {
                if (!isLoggedIn) {
                  setCurrentPage("login")
                } else {
                  loadCart()
                  setCurrentPage("cart")
                }
              }}
            >
              🛒 Cart ({cart.reduce((total, item) => total + item.quantity, 0)})
            </button>

            <div className="account-container">
              <button
                type="button"
                className="account-link"
                onClick={() => {
                  if (isLoggedIn) {
                    setAccountMenuOpen((previous) => !previous)
                  } else {
                    setCurrentPage("login")
                  }
                }}
              >
                {isLoggedIn ? "✓ Logged in" : "Login"}
              </button>

              {isLoggedIn && accountMenuOpen && (
                <div className="account-dropdown">
                  <strong>{loggedInUser?.name || "Account"}</strong>
                  <span>{loggedInUser?.email}</span>
                  <span>Role: {loggedInUser?.role}</span>

                  <button
                    type="button"
                    onClick={() => {
                      setAccountMenuOpen(false)
                      setCurrentPage("home")
                    }}
                  >
                    Back to shopping
                  </button>

                  <button type="button" onClick={handleLogout}>
                    Logout
                  </button>
                </div>
              )}
            </div>
          </nav>
        </div>

        <nav className="secondary-nav" aria-label="Shopping navigation">
          <a href="#categories">☰ All Categories</a>
          <a href="#deals">Today's Deals</a>
          <a href="#offers">Special Offers</a>
        </nav>
      </header>

      {isAddressOpen && (
        <div
          className="address-overlay"
          onClick={() => requestAddressExit("close")}
        >
          <section
            className="address-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="address-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="address-modal-header">
              <div className="address-heading">
                {showAddressForm && (
                  <button
                    type="button"
                    className="address-back"
                    onClick={() => requestAddressExit("back")}
                    aria-label="Back to saved addresses"
                  >
                    ←
                  </button>
                )}

                <h2 id="address-title">
                  {showAddressForm
                    ? editingAddressId
                      ? "Edit address"
                      : "Add a new address"
                    : "Choose your location"}
                </h2>
              </div>

              <button
                type="button"
                className="address-close"
                onClick={() => requestAddressExit("close")}
                aria-label="Close address popup"
              >
                x
              </button>
            </div>

            {!showAddressForm ? (
              <div className="address-content">
                <p>Select a saved delivery address.</p>

                {savedAddresses.length === 0 ? (
                  <p className="empty-address">
                    You haven't added any addresses yet.
                  </p>
                ) : (
                  <div className="saved-address-list">
                    {savedAddresses.map((address) => (
                      <div className="saved-address" key={address.id}>
                        <input
                          type="radio"
                          name="selectedAddress"
                          checked={selectedAddressId === address.id}
                          onChange={() => handleSelectAddress(address.id)}
                        />

                        <span>
                          <strong>
                            {address.addressType} - {address.fullName}
                          </strong>
                          <span>{address.addressLine1}</span>

                          {address.addressLine2 && (
                            <span>{address.addressLine2}</span>
                          )}

                          <span>
                            {address.city}, {address.state} - {address.pinCode}
                          </span>

                          <span>Phone: {address.phone}</span>
                        </span>

                        <div className="address-actions">
                          <button
                            type="button"
                            onClick={() => handleEditAddress(address)}
                          >
                            Edit
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteAddress(address.id)}
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  className="add-address-button"
                  onClick={() => {
                    setEditingAddressId(null)
                    setAddressForm(emptyAddressForm)
                    setAddressFormInitial(emptyAddressForm)
                    setShowAddressForm(true)
                  }}
                >
                  + Add a new address
                </button>

                {savedAddresses.length > 0 && (
                  <button
                    type="button"
                    className="deliver-address-button"
                    disabled={!selectedAddressId}
                    onClick={() => setIsAddressOpen(false)}
                  >
                    Deliver to this address
                  </button>
                )}
              </div>
            ) : (
              <form
                ref={addressFormRef}
                className="address-form"
                onSubmit={handleSaveAddress}
              >
                <label>
                  Full name
                  <input
                    name="fullName"
                    value={addressForm.fullName}
                    onChange={handleAddressChange}
                    required
                    maxLength={80}
                  />
                </label>

                <label>
                  Phone number
                  <input
                    name="phone"
                    type="tel"
                    value={addressForm.phone}
                    onChange={handleAddressChange}
                    required
                    pattern="[6-9][0-9]{9}"
                    title="Enter a valid 10-digit Indian mobile number"
                    maxLength={10}
                  />
                </label>

                <label>
                  Address Line 1
                  <input
                    name="addressLine1"
                    placeholder="House/flat number, building, street"
                    value={addressForm.addressLine1}
                    onChange={handleAddressChange}
                    required
                    maxLength={150}
                  />
                </label>

                <label>
                  Address Line 2 (Optional)
                  <input
                    name="addressLine2"
                    placeholder="Area, landmark, apartment"
                    value={addressForm.addressLine2}
                    onChange={handleAddressChange}
                    maxLength={150}
                  />
                </label>

                <div className="address-form-row">
                  <label>
                    City
                    <input
                      name="city"
                      value={addressForm.city}
                      onChange={handleAddressChange}
                      required
                      maxLength={60}
                    />
                  </label>

                  <label>
                    State
                    <input
                      name="state"
                      value={addressForm.state}
                      onChange={handleAddressChange}
                      required
                      maxLength={60}
                    />
                  </label>
                </div>

                <div className="address-form-row">
                  <label>
                    PIN code
                    <input
                      name="pinCode"
                      value={addressForm.pinCode}
                      onChange={handleAddressChange}
                      required
                      inputMode="numeric"
                      pattern="[0-9]{6}"
                      maxLength={6}
                    />
                  </label>

                  <label>
                    Address type
                    <select
                      name="addressType"
                      value={addressForm.addressType}
                      onChange={handleAddressChange}
                    >
                      <option value="Home">Home</option>
                      <option value="Work">Work</option>
                      <option value="Other">Other</option>
                    </select>
                  </label>
                </div>

                <div className="address-save-actions">
                  <button
                    type="submit"
                    className="add-address-button"
                    value="save"
                  >
                    Save address
                  </button>

                  <button
                    type="submit"
                    className="deliver-address-button"
                    value="select"
                  >
                    Save & select address
                  </button>
                </div>
              </form>
            )}

            {showAddressExitConfirm && (
              <div className="address-confirm-overlay">
                <div
                  className="address-confirm-box"
                  role="alertdialog"
                  aria-modal="true"
                  aria-labelledby="address-confirm-title"
                >
                  <h3 id="address-confirm-title">
                    Unsaved address changes
                  </h3>

                  <p>
                    Do you want to save your address changes before leaving?
                  </p>

                  <button
                    type="button"
                    className="deliver-address-button"
                    onClick={confirmSaveAndExit}
                  >
                    Save changes
                  </button>

                  <button
                    type="button"
                    className="cancel-address-button"
                    onClick={() => finishAddressExit(addressExitAction)}
                  >
                    Discard changes
                  </button>

                  <button
                    type="button"
                    className="cancel-address-button"
                    onClick={() => {
                      setShowAddressExitConfirm(false)
                      setAddressExitAction("")
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {(productDetailsLoading || productDetailsError || selectedProduct) && (
        <div className="address-overlay">
          <section className="address-modal" role="dialog" aria-modal="true">
            <button
              type="button"
              className="address-close"
              onClick={() => {
                setSelectedProduct(null)
                setProductDetailsError("")
              }}
            >
              ×
            </button>

            {productDetailsLoading && <p>Loading product details...</p>}

            {productDetailsError && (
              <p className="error-message">{productDetailsError}</p>
            )}

            {selectedProduct && (
              <div className="product-details">
                {selectedProduct.image && (
                  <img
                    src={selectedProduct.image}
                    alt={selectedProduct.name}
                  />
                )}

                <h2>{selectedProduct.name}</h2>
                <p>{selectedProduct.description}</p>
                <p>Condition: {conditionLabel(selectedProduct.condition)}</p>
                <p>Category: {selectedProduct.category}</p>

                <PriceDisplay product={selectedProduct} />

                <p>
                  {selectedProduct.stock > 0
                    ? `${selectedProduct.stock} available`
                    : "Out of stock"}
                </p>

                <button
                  type="button"
                  className="add-to-cart-button"
                  disabled={selectedProduct.stock < 1}
                  onClick={() => handleAddToCart(selectedProduct._id)}
                >
                  {selectedProduct.stock < 1 ? "Out of Stock" : "Add to Cart"}
                </button>
              </div>
            )}
          </section>
        </div>
      )}

      <main>
        {currentPage === "login" ? (
          <section className="login-section">
            <form className="login-form" onSubmit={handleLogin}>
              <h1>Welcome Back</h1>
              <p>Log in to your DealHub99 account.</p>

              {loginError && (
                <p className="login-error">{loginError}</p>
              )}

              {loginMessage && (
                <p className="login-success">{loginMessage}</p>
              )}

              <label htmlFor="login-email">Email address</label>
              <input
                id="login-email"
                type="email"
                value={loginForm.email}
                onChange={(event) =>
                  setLoginForm((previous) => ({
                    ...previous,
                    email: event.target.value,
                  }))
                }
                required
                autoComplete="email"
              />

              <label htmlFor="login-password">Password</label>
              <div className="password-input-wrapper">
                <input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  value={loginForm.password}
                  onChange={(event) =>
                    setLoginForm({
                      ...loginForm,
                      password: event.target.value,
                    })
                  }
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  required
                />

                <button
                  type="button"
                  className="password-toggle-button"
                  onClick={() => setShowPassword((previous) => !previous)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? "🙈" : "👁"}
                </button>
              </div>

              <button
                type="submit"
                className="login-submit-button"
                disabled={loginLoading}
              >
                {loginLoading ? "Logging in..." : "Login"}
              </button>

              <button
                type="button"
                className="back-home-button"
                onClick={() => setCurrentPage("home")}
              >
                Back to shopping
              </button>
            </form>
          </section>
        ) : currentPage === "cart" ? (
          <section className="cart-section">
            <h2>My Shopping Cart</h2>

            {cartLoading ? (
              <p>Loading cart...</p>
            ) : cartError ? (
              <p className="error-message">{cartError}</p>
            ) : cart.length === 0 ? (
              <div>
                <p>Your cart is empty.</p>
                <button
                  type="button"
                  onClick={() => {
                    setCurrentPage("home")
                    setRetryCount((count) => count + 1)
                  }}
                >
                  Continue Shopping
                </button>
              </div>
            ) : (
              <>
                {cart.map((item) => (
                  <div className="cart-item" key={item.product._id}>
                    <img
                      src={item.product.image}
                      alt={item.product.name}
                      width="100"
                    />

                    <div>
                      <h3>{item.product.name}</h3>
                      <p>Price: ₹{item.product.price}</p>
                      <p>Subtotal: ₹{item.subtotal}</p>

                      <button
                        type="button"
                        disabled={item.quantity <= 1}
                        onClick={() =>
                          handleUpdateCartQuantity(
                            item.product._id,
                            item.quantity - 1
                          )
                        }
                      >
                        −
                      </button>

                      <span> {item.quantity} </span>

                      <button
                        type="button"
                        disabled={item.quantity >= item.product.stock}
                        onClick={() =>
                          handleUpdateCartQuantity(
                            item.product._id,
                            item.quantity + 1
                          )
                        }
                      >
                        +
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          handleRemoveFromCart(item.product._id)
                        }
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ))}

                <h3>
                  Cart Total: ₹
                  {cart.reduce(
                    (total, item) => total + Number(item.subtotal),
                    0
                  )}
                </h3>

                <div className="cart-actions">
                  <button
                    type="button"
                    className="checkout-button"
                    disabled={cart.length === 0}
                    onClick={() => {
                      setCheckoutError("")
                      setCurrentPage("checkout")

                      if (!selectedAddress) {
                        setIsAddressOpen(true)
                        setShowAddressForm(false)
                      }
                    }}
                  >
                    Proceed to Checkout
                  </button>

                  <button
                    type="button"
                    className="continue-shopping-button"
                  onClick={() => {
                    setCurrentPage("home")
                    setRetryCount((count) => count + 1)
                  }}
                  >
                    Continue Shopping
                  </button>
                </div>
              </>
            )}
          </section>
        ) : currentPage === "checkout" ? (
          <section className="cart-section">
            <h2>Checkout</h2>

            {checkoutError && (
              <p className="error-message">{checkoutError}</p>
            )}

            <div className="checkout-address">
              <h3>Delivery Address</h3>

              {selectedAddress ? (
                <>
                  <p>
                    <strong>{selectedAddress.fullName}</strong>
                  </p>
                  <p>{selectedAddress.addressLine1}</p>
                  {selectedAddress.addressLine2 && (
                    <p>{selectedAddress.addressLine2}</p>
                  )}
                  <p>
                    {selectedAddress.city}, {selectedAddress.state} -{" "}
                    {selectedAddress.pinCode}
                  </p>
                  <p>Phone: {selectedAddress.phone}</p>
                </>
              ) : (
                <p>Please select a delivery address.</p>
              )}

              <button
                type="button"
                onClick={() => {
                  setIsAddressOpen(true)
                  setShowAddressForm(false)
                }}
              >
                {selectedAddress ? "Change Address" : "Select Address"}
              </button>
            </div>

            <div className="checkout-summary">
              <h3>Order Summary</h3>

              {cart.map((item) => (
                <p key={item.product._id}>
                  {item.product.name} × {item.quantity}
                  {" — "}₹{Number(item.subtotal).toLocaleString("en-IN")}
                </p>
              ))}

              <h3>
                Total: ₹
                {cart
                  .reduce(
                    (total, item) => total + Number(item.subtotal),
                    0
                  )
                  .toLocaleString("en-IN")}
              </h3>
            </div>

            <div className="checkout-actions">
              <button
                type="button"
                disabled={checkoutLoading || cart.length === 0}
                onClick={handlePlaceCodOrder}
              >
                {checkoutLoading
                  ? "Placing Order..."
                  : "Place Order (Cash on Delivery)"}
              </button>

              <button
                type="button"
                onClick={() => setCurrentPage("cart")}
              >
                Back to Cart
              </button>
            </div>
          </section>
        ) : currentPage === "order-success" ? (
          <section className="cart-section">
            <h2>Order Placed Successfully!</h2>

            <p>Thank you for shopping with DealHub99.</p>

            {placedOrder && (
              <>
                <p>
                  <strong>Order ID:</strong> {placedOrder._id}
                </p>

                <p>
                  <strong>Order Total:</strong> ₹
                  {Number(placedOrder.totalAmount).toLocaleString("en-IN")}
                </p>

                <p>
                  <strong>Payment Method:</strong>{" "}
                  {placedOrder.paymentMethod}
                </p>

                <p>
                  <strong>Payment Status:</strong>{" "}
                  {placedOrder.paymentStatus}
                </p>

                <p>
                  <strong>Order Status:</strong>{" "}
                  {placedOrder.orderStatus}
                </p>
              </>
            )}

            <p>Cash on Delivery payment is due when your order is delivered.</p>

            <button
              type="button"
              onClick={() => {
                setPlacedOrder(null)
                setCurrentPage("home")
                setRetryCount((count) => count + 1)
              }}
            >
              Continue Shopping
            </button>

                    </section>
        ) : currentPage === "my-orders" ? (
          <section className="cart-section orders-page">
            <h2>My Orders</h2>

            {ordersLoading && <p>Loading your orders...</p>}

            {ordersError && (
              <p className="error-message">{ordersError}</p>
            )}

            {!ordersLoading && !ordersError && myOrders.length === 0 && (
              <div>
                <p>You haven't placed any orders yet.</p>
                <button
                  type="button"
                  onClick={() => setCurrentPage("home")}
                >
                  Start Shopping
                </button>
              </div>
            )}

            {!ordersLoading && myOrders.map((order) => {
              const canCancel =
                order.paymentMethod === "COD" &&
                order.paymentStatus === "PENDING" &&
                ["PLACED", "CONFIRMED", "PROCESSING"].includes(
                  order.orderStatus
                )

              return (
                <article className="order-card" key={order._id}>
                  <div className="order-card-header">
                    <div>
                      <strong>Order ID</strong>
                      <p>{order._id}</p>
                    </div>

                    <div>
                      <strong>Order Date</strong>
                      <p>
                        {new Date(order.createdAt).toLocaleDateString("en-IN")}
                      </p>
                    </div>
                  </div>

                  <div className="order-status-details">
                    <p>
                      <strong>Order Status:</strong> {order.orderStatus}
                    </p>
                    <p>
                      <strong>Payment:</strong> {order.paymentMethod}
                    </p>
                    <p>
                      <strong>Payment Status:</strong> {order.paymentStatus}
                    </p>
                  </div>

                  <div className="order-items">
                    <h3>Items</h3>

                    {order.items.map((item, index) => (
                      <div
                        className="order-item"
                        key={`${order._id}-${index}`}
                      >
                        <span>{item.name} × {item.quantity}</span>
                        <span>
                          ₹{(item.price * item.quantity).toLocaleString("en-IN")}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="order-total">
                    <strong>
                      Total: ₹{Number(order.totalAmount).toLocaleString("en-IN")}
                    </strong>
                  </div>

                  {order.shippingAddress && (
                    <div className="order-delivery-address">
                      <strong>Delivery Address</strong>
                      <p>
                        {order.shippingAddress.fullName},{" "}
                        {order.shippingAddress.addressLine1},{" "}
                        {order.shippingAddress.city},{" "}
                        {order.shippingAddress.state} -{" "}
                        {order.shippingAddress.postalCode}
                      </p>
                    </div>
                  )}

                  {canCancel && (
                    <button
                      type="button"
                      className="cancel-order-button"
                      disabled={cancelLoadingId === order._id}
                      onClick={() => handleCancelOrder(order._id)}
                    >
                      {cancelLoadingId === order._id
                        ? "Cancelling..."
                        : "Cancel Order"}
                    </button>
                  )}
                </article>
              )
            })}

            <button
              type="button"
              onClick={() =>{
                setCurrentPage("home")
                setRetryCount((count) => count + 1)
              }}
            >
              Continue Shopping
            </button>
          </section>
        ) : (
          <>
            <section className="hero">
              <p className="eyebrow">WELCOME TO DEALHUB99</p>
              <h1>Find what you need. Get the deal you deserve.</h1>
              <p>
                Explore products from different sellers, compare options and
                shop with confidence.
              </p>
            </section>

            <section className="shopping-section" id="products">
              <div className="mode-switch" aria-label="Shopping mode">
                <button
                  className={mode === "brand-new" ? "active" : ""}
                  onClick={() => setMode("brand-new")}
                  type="button"
                  aria-pressed={mode === "brand-new"}
                >
                  BRAND NEW
                </button>

                <button
                  className={mode === "pre-owned" ? "active" : ""}
                  onClick={() => setMode("pre-owned")}
                  type="button"
                  aria-pressed={mode === "pre-owned"}
                >
                  PRE-OWNED
                </button>
              </div>

              <div className="section-heading">
                <div>
                  <h2>
                    {mode === "brand-new"
                      ? "Brand New Products"
                      : "Pre-Owned Products"}
                  </h2>
                  <p>
                    {mode === "brand-new"
                      ? "Shop brand-new products and clearly labelled factory seconds."
                      : "Explore refurbished and pre-owned products."}
                  </p>
                </div>

                <span className="product-count">
                  {filteredProducts.length} products
                </span>
              </div>

              {loading && (
                <p className="status-message">Loading products...</p>
              )}

              {!loading && error && (
                <div className="error-message">
                  <p>{error}</p>
                  <button
                    onClick={() => setRetryCount((count) => count + 1)}
                    type="button"
                  >
                    Retry
                  </button>
                </div>
              )}

              {!loading && !error && filteredProducts.length === 0 && (
                <p className="status-message">
                  {search
                    ? "No products match your search."
                    : "No products are available in this shopping mode yet."}
                </p>
              )}

              {!loading && !error && filteredProducts.length > 0 && (
                <div className="product-grid">
                  {filteredProducts.map((product) => (
                    <article className="product-card" key={product._id}>
                      <div className="product-image">
                        {product.image ? (
                          <img src={product.image} alt={product.name} />
                        ) : (
                          <span>No image available</span>
                        )}
                      </div>

                      <div className="product-info">
                        <span className="condition-label">
                          {conditionLabel(product.condition)}
                        </span>

                        <h3>{product.name}</h3>
                        <p className="category">{product.category}</p>

                        <PriceDisplay product={product} />

                        <p className="stock">
                          {product.stock > 0
                            ? `${product.stock} available`
                            : "Out of stock"}
                        </p>

                        <button
                          className="view-button"
                          type="button"
                          onClick={() => handleViewProduct(product._id)}
                        >
                          View Product
                        </button>

                        <button
                          type="button"
                          className="add-to-cart-button"
                          disabled={product.stock < 1}
                          onClick={() => handleAddToCart(product._id)}
                        >
                          {product.stock < 1 ? "Out of Stock" : "Add to Cart"}
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </main>

      <footer className="footer">
        <p>© {new Date().getFullYear()} DealHub99. All rights reserved.</p>
      </footer>
    </div>
  )
}

export default App
