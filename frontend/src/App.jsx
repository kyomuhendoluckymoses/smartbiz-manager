import { useEffect, useState } from "react";
import {
  LayoutDashboard, ShoppingCart, Package, Wallet, Landmark,
  Users, Receipt, ChartNoAxesCombined, Settings, Plus, Trash2,
  RefreshCw, Printer, Eye, X, CreditCard, CheckCircle, ArrowLeftRight, Lock
} from "lucide-react";

import Dexie from "dexie";
import { db, deleteWithSync } from "./db";
import { syncLocalToCloud } from "./lib/sync";
import { supabase, supabaseUrl, supabaseKey } from "./lib/supabase";
import ProtectedCleanup from "./ProtectedCleanup";
import "./App.css";

const money = (amount) =>
  new Intl.NumberFormat("en-UG", {
    style: "currency",
    currency: "UGX",
    maximumFractionDigits: 0
  }).format(Number(amount) || 0);

// Local date (Uganda is UTC+3), not UTC
const localDate = (d = new Date()) =>
  [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
const today = () => localDate();

const emptySale = {
  productId: "", productSize: "", quantity: "1", sellingPrice: "", location: "Main Shop", customerName: "",
  customerPhone: "", saleType: "Cash Sale",
  amountPaid: "", paymentMethod: "Cash", financialAccountId: "", dueDate: ""
};

const emptyExpense = {
  category: "Rent", description: "", amount: "",
  paymentMethod: "Cash", financialAccountId: "", date: today()
};

const emptyBank = {
  transactionType: "Deposit", accountName: "",
  amount: "", description: "", transactionDate: today()
};

const emptyPurchase = {
  productId: "", supplierName: "", quantity: "", location: "Main Shop",
  buyingPrice: "", purchaseDate: today(), paymentMethod: "Cash", financialAccountId: ""
};

function App() {
  const [session, setSession] = useState(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);

  useEffect(() => {
    let active = true;
    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (active) setSession(nextSession || null);
    });
    supabase.auth.getSession()
      .then(({ data, error: sessionError }) => {
        if (sessionError) throw sessionError;
        if (active) setSession(data.session || null);
      })
      .catch((sessionError) => console.error("SmartBiz session check failed:", sessionError))
      .finally(() => { if (active) setAuthChecked(true); });
    return () => { active = false; sub.subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    if (session) loadData();
  }, [session]);

  const [activePage, setActivePage] = useState("Dashboard");
  const [hasEntered, setHasEntered] = useState(() => localStorage.getItem("smartbiz-welcome-complete") === "true");
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [reportPeriod, setReportPeriod] = useState('month');
  const [cloudStatus, setCloudStatus] = useState("checking");

  useEffect(() => {
    let active = true;
    const checkCloudConnection = async () => {
      if (!navigator.onLine) { if (active) setCloudStatus("offline"); return; }
      try {
        const response = await fetch(`${supabaseUrl}/auth/v1/health`, { method: "GET", headers: { apikey: supabaseKey } });
        if (!response.ok) throw new Error("Cloud health check failed");
        if (active) setCloudStatus("online");
      } catch { if (active) setCloudStatus("offline"); }
    };
    const handleOnline = () => checkCloudConnection();
    const handleOffline = () => setCloudStatus("offline");
    checkCloudConnection();
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    const interval = window.setInterval(checkCloudConnection, 15000);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  const [products, setProducts] = useState([]);
  const [trashedProducts, setTrashedProducts] = useState([]);
  const [stockSearch, setStockSearch] = useState("");
  const [stockFilter, setStockFilter] = useState("All");
  const [sales, setSales] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [payments, setPayments] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [bankTransactions, setBankTransactions] = useState([]);
  const [stockPurchases, setStockPurchases] = useState([]);
  const [stockBatches, setStockBatches] = useState([]);
  const [productVariants, setProductVariants] = useState([]);
  const [variantRows, setVariantRows] = useState([{ name: "", quantity: "" }]);
  const [stockTransfers, setStockTransfers] = useState([]);
  const [financialAccounts, setFinancialAccounts] = useState([]);
  const [financialTransactions, setFinancialTransactions] = useState([]);
  const [dailyBalances, setDailyBalances] = useState([]);
  const [dailyBalanceDate, setDailyBalanceDate] = useState(today());
  const [dailyOpeningCashInput, setDailyOpeningCashInput] = useState("0");

  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [saleFormOpen, setSaleFormOpen] = useState(true);
  const [selectedReceipt, setSelectedReceipt] = useState(null);
  const [receiptWidth, setReceiptWidth] = useState("thermal-80");

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [editingProductId, setEditingProductId] = useState(null);
  const [pendingDeleteId, setPendingDeleteId] = useState(null);
  const [pendingDeleteExpenseId, setPendingDeleteExpenseId] = useState(null);

  const [deleteEmail, setDeleteEmail] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteBusy, setDeleteBusy] = useState(false);

  const [pendingReset, setPendingReset] = useState(false);
  const [resetEmail, setResetEmail] = useState("");
  const [resetPassword, setResetPassword] = useState("");
  const [resetBusy, setResetBusy] = useState(false);

  const [form, setForm] = useState({
    name: "", category: "", sku: "", buyingPrice: "", sellingPrice: "", quantity: ""
  });

  const [saleForm, setSaleForm] = useState(emptySale);
  const [expenseForm, setExpenseForm] = useState(emptyExpense);
  const [bankForm, setBankForm] = useState(emptyBank);

  const [accountForm, setAccountForm] = useState({
    name: "", type: "Cash", provider: "", openingBalance: "0"
  });
  const [purchaseForm, setPurchaseForm] = useState(emptyPurchase);
  const [purchaseItems, setPurchaseItems] = useState([{ productId: "", productName: "", quantity: "", buyingPrice: "", sellingPrice: "" }]);

  const [paymentForm, setPaymentForm] = useState({
    saleId: "", amount: "", paymentMethod: "Cash", financialAccountId: ""
  });
  const [transferForm, setTransferForm] = useState(() => ({
    productId: "", quantity: "", fromLocation: "Main Shop", toLocation: "Second Shop",
    transferDate: today()
  }));

  const menu = [
    { name: "Dashboard", icon: LayoutDashboard },
    { name: "Sales", icon: ShoppingCart },
    { name: "Products", icon: Package },
    { name: "Trash", icon: Trash2 },
    { name: "Inventory", icon: Package },
    { name: "Stock In", icon: Plus },
    { name: "Stock Sold", icon: ShoppingCart },
    { name: "Move Stock", icon: ArrowLeftRight },
    { name: "Customers", icon: Users },
    { name: "Creditors", icon: Users },
    { name: "Payments", icon: CreditCard },
    { name: "Receipts", icon: Receipt },
    { name: "Expenses", icon: Wallet },
    { name: "Banking", icon: Landmark },
    { name: "Financial Management", icon: Wallet },
    { name: "Daily Sales", icon: ChartNoAxesCombined },
    { name: "Reports", icon: ChartNoAxesCombined },
    { name: "Settings", icon: Settings }
  ];

  async function migrateExistingStock() {
    await db.transaction("rw", db.products, db.stockPurchases, db.stockBatches, db.productVariants, async () => {
        const allProducts = await db.products.toArray();
        for (const product of allProducts) {
          const existing = await db.stockBatches.where("productId").equals(product.id).toArray();
          if (existing.length > 0) continue;
          const purchases = await db.stockPurchases.where("productId").equals(product.id).toArray();
          const purchasedQuantity = purchases.reduce((sum, p) => sum + Number(p.quantity || 0), 0);
          const openingQuantity = Math.max(0, Number(product.quantity || 0) - purchasedQuantity);
          if (openingQuantity > 0) {
            const openingCost = Number(product.buyingPrice || 0);
            await db.stockBatches.add({
              productId: product.id, purchaseId: null, supplierName: "Opening stock",
              quantityReceived: openingQuantity, quantityRemaining: openingQuantity,
              unitCost: openingCost, purchaseDate: "2000-01-01",
              createdAt: new Date().toISOString(), receivedAt: "2000-01-01T00:00:00.000Z",
              location: "Main Shop", batchType: "Opening stock"
            });
          }
          for (const purchase of purchases) {
            await db.stockBatches.add({
              productId: product.id, purchaseId: purchase.id, supplierName: purchase.supplierName || "Supplier",
              quantityReceived: Number(purchase.quantity || 0), quantityRemaining: Number(purchase.quantity || 0),
              unitCost: Number(purchase.buyingPrice || 0), purchaseDate: purchase.purchaseDate || today(),
              createdAt: purchase.createdAt || new Date().toISOString(),
              receivedAt: purchase.createdAt || (purchase.purchaseDate ? `${purchase.purchaseDate}T00:00:00.000Z` : "2000-01-01T00:00:00.000Z"),
              location: "Main Shop", batchType: "Stock purchase"
            });
          }
        }
      }
    );
  }

  // Run outside any ambient Dexie transaction so reads and the stock migration
  // can never be caught inside another transaction's table scope.
  function loadData(options) {
    return Dexie.ignoreTransaction(() => loadDataInner(options));
  }

  async function loadDataInner(options) {
    const silent = options?.silent === true;
    if (!silent) setLoading(true);
    if (!silent) setError("");
    let syncProblem = "";
    try {
      if (navigator.onLine) {
        try {
          const result = await syncLocalToCloud();
          console.log("SmartBiz sync completed:", result);
          if (result.warnings?.length) syncProblem = result.warnings[0];
        } catch (syncErr) {
          console.error("SmartBiz sync error:", syncErr);
          syncProblem = "Cloud sync problem: " + (syncErr?.message || syncErr);
        }
      } else {
        console.warn("Device is offline. Loading locally saved records.");
      }
      await migrateExistingStock();
      const [p, s, c, pay, ex, bank, purchases, batches, variants, accounts, transactions, transfers, daily] =
        await Promise.all([
          db.products.toArray(), db.sales.orderBy("createdAt").reverse().toArray(), db.customers.toArray(),
          db.payments.orderBy("createdAt").reverse().toArray(), db.expenses.orderBy("createdAt").reverse().toArray(),
          db.bankTransactions.orderBy("createdAt").reverse().toArray(), db.stockPurchases.orderBy("createdAt").reverse().toArray(),
          db.stockBatches.toArray(), db.productVariants.toArray(), db.financialAccounts.orderBy("createdAt").toArray(),
          db.financialTransactions.orderBy("createdAt").reverse().toArray(), db.stockTransfers.orderBy("createdAt").reverse().toArray(),
          db.dailyBalances.orderBy("balanceDate").reverse().toArray()
        ]);
      setProducts(p.filter(product => !product.deletedAt));
      setTrashedProducts(p.filter(product => Boolean(product.deletedAt)));
      setSales(s); setCustomers(c); setPayments(pay); setExpenses(ex); setBankTransactions(bank);
      setStockPurchases(purchases); setStockBatches(batches); setProductVariants(variants); setStockTransfers(transfers);
      setFinancialAccounts(accounts); setFinancialTransactions(transactions); setDailyBalances(daily);
      if (syncProblem) setError(syncProblem);
      else if (silent) setError("");
    } catch (err) {
      console.error("SmartBiz loading error:", err);
      setError("Could not load business records: " + (err?.message || err));
    } finally {
      if (!silent) setLoading(false);
    }
  }

  useEffect(() => {
    if (!session) return undefined;
    const refresh = () => {
      if (document.visibilityState === "visible" && navigator.onLine) loadData({ silent: true });
    };
    const interval = window.setInterval(refresh, 60000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("online", refresh);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("online", refresh);
    };
  }, [session]);

  async function addFinancialAccount(e) {
    e.preventDefault(); setError(""); setSuccess("");
    const name = accountForm.name.trim();
    const openingBalance = Number(accountForm.openingBalance);
    if (!name || !Number.isFinite(openingBalance) || openingBalance < 0) return setError("Enter a valid account name and opening balance.");
    if (financialAccounts.some(a => a.name.trim().toLowerCase() === name.toLowerCase())) return setError("An account with this name already exists.");
    try {
      const now = new Date().toISOString();
      await db.transaction("rw", db.productVariants, db.financialAccounts, db.financialTransactions, async () => {
          const accountId = await db.financialAccounts.add({ name, type: accountForm.type, provider: accountForm.provider.trim(), createdAt: now });
          if (openingBalance > 0) {
            await db.financialTransactions.add({
              accountId, transactionType: "Opening Balance", category: "Opening balance",
              amount: openingBalance, description: "Initial account balance", transactionDate: today(), createdAt: now
            });
          }
        }
      );
      setAccountForm({ name: "", type: "Cash", provider: "", openingBalance: "0" });
      setSuccess("Financial account created successfully."); await loadData();
    } catch (err) { setError("Could not create account: " + err.message); }
  }

  async function createCashAccountFromPayments() {
    setError(""); setSuccess("");
    try {
      const existing = financialAccounts.find(account => account.type === "Cash" && account.name.trim().toLowerCase() === "cash in hand");
      if (existing) { setPaymentForm(current => ({ ...current, paymentMethod: "Cash", financialAccountId: String(existing.id) })); return; }
      const now = new Date().toISOString();
      const accountId = await db.financialAccounts.add({ name: "Cash in Hand", type: "Cash", provider: "", createdAt: now });
      await loadData();
      setPaymentForm(current => ({ ...current, paymentMethod: "Cash", financialAccountId: String(accountId) }));
      setSuccess("Cash in Hand account created and selected successfully.");
    } catch (err) { setError("Could not create Cash in Hand account: " + err.message); }
  }

  function updateField(e) { setForm({ ...form, [e.target.name]: e.target.value }); setError(""); }

  async function addProduct(e) {
    e.preventDefault(); setError(""); setSuccess("");
    const buying = parseFloat(form.buyingPrice);
    const selling = parseFloat(form.sellingPrice);
    const enteredVariants = variantRows.map(row => ({ name: String(row.name || "").trim(), quantity: row.quantity === "" ? NaN : Number(row.quantity) }));
    const hasPartialVariant = enteredVariants.some(row => (row.name && (!Number.isInteger(row.quantity) || row.quantity < 0)) || (!row.name && row.quantity !== "" && !Number.isNaN(row.quantity)));
    const variants = enteredVariants.filter(row => row.name);
    const hasVariants = variants.length > 0;
    const quantity = hasVariants ? variants.reduce((sum, row) => sum + row.quantity, 0) : Number.parseInt(form.quantity, 10);
    if (!form.name.trim() || !Number.isFinite(buying) || buying <= 0 || !Number.isFinite(selling) || selling <= 0 || hasPartialVariant || (hasVariants && variants.some(row => !Number.isInteger(row.quantity) || row.quantity < 0)) || (!hasVariants && (!Number.isInteger(quantity) || quantity < 0))) {
      setError("Enter a product name, valid buying price, selling price, and valid stock quantities for every size."); return;
    }
    try {
      if (editingProductId !== null) {
        await db.products.update(editingProductId, { name: form.name.trim(), category: form.category.trim(), sku: form.sku.trim(), buyingPrice: buying, sellingPrice: selling });
        setEditingProductId(null); setSuccess("Product details updated. Stock history preserved.");
      } else {
        await db.transaction("rw", db.products, db.stockBatches, db.productVariants, async () => {
          const now = new Date().toISOString();
          const productId = await db.products.add({ name: form.name.trim(), category: form.category.trim(), sku: form.sku.trim(), buyingPrice: buying, sellingPrice: selling, quantity, createdAt: now, updatedAt: now });
          if (hasVariants) {
            for (const variant of variants) {
              const variantId = await db.productVariants.add({ productId, name: variant.name, quantity: variant.quantity, createdAt: now, updatedAt: now });
              if (variant.quantity > 0) {
                await db.stockBatches.add({ productId, variantId, purchaseId: null, supplierName: "Opening stock", quantityReceived: variant.quantity, quantityRemaining: variant.quantity, unitCost: buying, purchaseDate: today(), createdAt: now, receivedAt: now, location: "Main Shop", batchType: "Opening stock" });
              }
            }
          } else if (quantity > 0) {
            await db.stockBatches.add({ productId, purchaseId: null, supplierName: "Opening stock", quantityReceived: quantity, quantityRemaining: quantity, unitCost: buying, purchaseDate: today(), createdAt: now, receivedAt: "2000-01-01T00:00:00.000Z", location: "Main Shop", batchType: "Opening stock" });
          }
        });
        setSuccess("Product and size-specific opening stock saved successfully.");
      }
      setForm({ name: "", category: "", sku: "", buyingPrice: "", sellingPrice: "", quantity: "" });
      setVariantRows([{ name: "", quantity: "" }]); setShowForm(false); await loadData();
    } catch (err) { setError("Could not save product: " + err.message); }
  }

  function startEditProduct(product) {
    setEditingProductId(product.id);
    setForm({ name: product.name || "", category: product.category || "", sku: product.sku || "", buyingPrice: String(product.buyingPrice || ""), sellingPrice: String(product.sellingPrice || ""), quantity: String(product.quantity || 0) });
    setShowForm(true); setError(""); setSuccess("");
  }

  function deleteProduct(id) {
    if (!navigator.onLine || cloudStatus !== "online") return setError("Connect to the internet before deleting a product.");
    setPendingDeleteId(id); setDeleteEmail(""); setDeletePassword(""); setError(""); setSuccess("");
  }

  async function confirmDeleteProduct(event) {
    event.preventDefault(); if (pendingDeleteId === null || deleteBusy) return;
    if (!navigator.onLine || cloudStatus !== "online") return setError("Internet connection is required for owner verification.");
    setDeleteBusy(true); setError("");
    try {
      const { data: authData, error: authError } = await supabase.auth.signInWithPassword({ email: deleteEmail.trim(), password: deletePassword });
      if (authError) throw new Error("Owner email or password is incorrect.");
      if (authData.user?.email?.toLowerCase() !== "friendnew@gmail.com") { await supabase.auth.signOut(); throw new Error("Only the registered business owner can delete products."); }
      await db.products.update(pendingDeleteId, { deletedAt: new Date().toISOString() });
      setPendingDeleteId(null); setDeleteEmail(""); setDeletePassword(""); setSuccess("Product moved to Trash. Stock and sales history preserved."); await loadData();
    } catch (err) { setError(err.message || "Could not move product to Trash."); }
    finally { setDeleteBusy(false); }
  }

  function cancelDeleteProduct() { if (deleteBusy) return; setPendingDeleteId(null); setDeleteEmail(""); setDeletePassword(""); }

  async function restoreProduct(id) {
    try {
      await db.products.update(id, { deletedAt: null });
      setSuccess("Product restored successfully. Stock and sales history preserved."); setError(""); await loadData();
    } catch (err) { setError("Could not restore product: " + err.message); }
  }

  async function findOrCreateCustomer(name, phone) {
    const records = await db.customers.toArray();
    const normalizedPhone = phone.trim();
    let customer = records.find(item => normalizedPhone ? item.phone === normalizedPhone : item.name.toLowerCase() === name.trim().toLowerCase());
    if (!customer) {
      const id = await db.customers.add({ name: name.trim(), phone: normalizedPhone, createdAt: new Date().toISOString() });
      customer = await db.customers.get(id);
    } else {
      await db.customers.update(customer.id, { name: name.trim(), phone: normalizedPhone || customer.phone });
    }
    return customer;
  }

  const normalizeLocation = location => String(location || "").trim().toLowerCase();
  const shopLocations = [...new Map(["Main Shop", "Second Shop", ...stockBatches.map(b => b.location || "Main Shop"), ...stockTransfers.flatMap(t => [t.fromLocation, t.toLocation])]
    .map(location => String(location || "").trim()).filter(Boolean).map(location => [normalizeLocation(location), location])).values()];

  const inflowTypes = ["Opening Balance", "Income", "Deposit"];
  const getAccountBalance = (accountId) =>
    financialTransactions
      .filter(t => t.accountId === accountId)
      .reduce((sum, t) => sum + (inflowTypes.includes(t.transactionType) ? 1 : -1) * Number(t.amount || 0), 0);

  function getShopStock(productId, location) {
    return stockBatches.filter(batch => String(batch.productId) === String(productId) && normalizeLocation(batch.location || "Main Shop") === normalizeLocation(location))
      .reduce((sum, batch) => sum + Number(batch.quantityRemaining || 0), 0);
  }

  function getVariantStock(variantId, location = null) {
    return stockBatches.filter(batch => String(batch.variantId) === String(variantId) && Number(batch.quantityRemaining || 0) > 0 && (location === null || normalizeLocation(batch.location || "Main Shop") === normalizeLocation(location)))
      .reduce((sum, batch) => sum + Number(batch.quantityRemaining || 0), 0);
  }

  const selectedProduct = products.find(p => String(p.id) === saleForm.productId);
  const saleQuantity = Number(saleForm.quantity) || 0;
  const selectedProductVariants = selectedProduct ? productVariants.filter(v => String(v.productId) === String(selectedProduct.id)) : [];
  const normalizedSaleSize = String(saleForm.productSize || "").trim().toLowerCase();
  const selectedSaleVariant = selectedProductVariants.find(variant => String(variant.name || "").trim().toLowerCase() === normalizedSaleSize);
  const saleTotal = selectedProduct ? Number(saleForm.sellingPrice) * saleQuantity : 0;
  const amountPaid = saleForm.saleType === "Cash Sale" ? saleTotal : Math.max(0, Number(saleForm.amountPaid) || 0);
  const remainingBalance = Math.max(0, saleTotal - amountPaid);

  function calculateFifoPreview(productId, quantity) {
    const batches = stockBatches.filter(b => String(b.productId) === String(productId) && (selectedProductVariants.length ? selectedSaleVariant && String(b.variantId) === String(selectedSaleVariant.id) : !b.variantId) && normalizeLocation(b.location || "Main Shop") === normalizeLocation(saleForm.location || "Main Shop") && Number(b.quantityRemaining || 0) > 0)
      .sort((a, b) => String(a.purchaseDate).localeCompare(String(b.purchaseDate)) || a.id - b.id);
    let remaining = quantity; let cost = 0; let costKnown = true;
    for (const batch of batches) {
      if (remaining <= 0) break;
      const taken = Math.min(remaining, Number(batch.quantityRemaining || 0));
      const batchCost = Number(batch.unitCost);
      const fallbackCost = Number(products.find(p => String(p.id) === String(productId))?.buyingPrice);
      const unitCost = Number.isFinite(batchCost) && batchCost > 0 ? batchCost : fallbackCost;
      if (!Number.isFinite(unitCost) || unitCost <= 0) costKnown = false;
      else cost += taken * unitCost;
      remaining -= taken;
    }
    return { cost, available: remaining === 0, costKnown: remaining === 0 && costKnown };
  }

  const fifoPreview = selectedProduct ? calculateFifoPreview(selectedProduct.id, saleQuantity) : { cost: 0, available: false };
  const fallbackBuyingPrice = Number(selectedProduct?.buyingPrice || 0);
  const profitCost = fifoPreview.available && fifoPreview.costKnown && fifoPreview.cost > 0
    ? fifoPreview.cost
    : fallbackBuyingPrice * saleQuantity;
  const saleProfit = saleTotal - profitCost;

  async function recordSale(e) {
    e.preventDefault(); setError(""); setSuccess("");
    if (!selectedProduct) return setError("This item is not registered in available stock. Select a product from the suggestions.");
    if (!String(saleForm.productSize || "").trim()) return setError("Enter the actual size or measurement for this sale.");
    if (selectedProductVariants.length && !selectedSaleVariant) return setError("This product has registered size-specific stock. Enter one of its exact registered sizes so the correct stock is deducted.");
    if (!Number.isInteger(saleQuantity) || saleQuantity <= 0) return setError("Enter a valid quantity.");
    if (!Number.isFinite(Number(saleForm.sellingPrice)) || Number(saleForm.sellingPrice) <= 0) return setError("Enter a valid selling price.");
    if (!fifoPreview.available) return setError("There is not enough stock in " + (saleForm.location || "Main Shop") + ".");
    if (!fifoPreview.costKnown) return setError("Sale blocked: stock has no recorded buying cost. Enter its actual buying cost before selling.");
    if (!["Cash Sale", "Credit Sale", "Layaway"].includes(saleForm.saleType)) return setError("Choose a valid sale type.");
    if (saleForm.saleType !== "Cash Sale" && !saleForm.customerName.trim()) return setError("Enter the customer's name for a credit or installment transaction.");
    if (amountPaid > saleTotal) return setError("The initial payment cannot exceed the sale total.");
    const receivingAccount = amountPaid > 0 ? financialAccounts.find(account => String(account.id) === String(saleForm.financialAccountId)) : null;
    if (amountPaid > 0 && !receivingAccount) return setError("Choose the account receiving the customer's payment.");
    if (receivingAccount && !(saleForm.paymentMethod === "Cash" ? receivingAccount.type === "Cash" : saleForm.paymentMethod === "MTN Mobile Money" ? receivingAccount.type === "Mobile Money" && String(receivingAccount.provider || "").toLowerCase().includes("mtn") : saleForm.paymentMethod === "Airtel Money" ? receivingAccount.type === "Mobile Money" && String(receivingAccount.provider || "").toLowerCase().includes("airtel") : false)) return setError("The selected account does not match the payment method.");
    try {
      const receiptNumber = "SB-" + Date.now(); const now = new Date().toISOString();
      await db.transaction("rw", db.products, db.sales, db.customers, db.payments, db.stockBatches, db.productVariants, db.financialAccounts, db.financialTransactions, async () => {
          const product = await db.products.get(selectedProduct.id);
          if (!product || Number(product.quantity || 0) < saleQuantity) throw new Error("Business-wide stock changed. Refresh and try again.");
          const batches = await db.stockBatches.toArray();
          const availableBatches = batches.filter(b => String(b.productId) === String(product.id) && (selectedProductVariants.length ? selectedSaleVariant && String(b.variantId) === String(selectedSaleVariant.id) : !b.variantId) && normalizeLocation(b.location || "Main Shop") === normalizeLocation(saleForm.location || "Main Shop") && Number(b.quantityRemaining || 0) > 0).sort((a, b) => String(a.purchaseDate).localeCompare(String(b.purchaseDate)) || a.id - b.id);
          let quantityToPlan = saleQuantity; const fifoPlan = [];
          for (const batch of availableBatches) {
            if (quantityToPlan <= 0) break;
            const batchQuantity = Number(batch.quantityRemaining || 0);
            const quantityTaken = Math.min(quantityToPlan, batchQuantity);
            if (quantityTaken <= 0) continue;
            const batchCost = Number(batch.unitCost);
            const fallbackCost = Number(selectedProduct?.buyingPrice);
            const unitCost = Number.isFinite(batchCost) && batchCost > 0 ? batchCost : fallbackCost;
            if (!Number.isFinite(unitCost) || unitCost <= 0) throw new Error("Sale blocked: enter the correct product buying price before selling.");
            fifoPlan.push({ batch, quantityTaken, unitCost }); quantityToPlan -= quantityTaken;
          }
          if (quantityToPlan > 0) throw new Error("FIFO batches do not contain enough stock.");
          let costOfGoods = 0; const stockAllocations = [];
          for (const allocation of fifoPlan) {
            const { batch, quantityTaken, unitCost } = allocation;
            const batchQuantity = Number(batch.quantityRemaining || 0);
            costOfGoods += quantityTaken * unitCost;
            await db.stockBatches.update(batch.id, { quantityRemaining: batchQuantity - quantityTaken });
            stockAllocations.push({ batchId: batch.id, quantity: quantityTaken, unitCost });
          }
          const customer = await findOrCreateCustomer(saleForm.customerName, saleForm.customerPhone);
          const total = Number(saleForm.sellingPrice) * saleQuantity;
          const balance = total - amountPaid;
          await db.products.update(product.id, { quantity: Number(product.quantity) - saleQuantity });
          if (selectedSaleVariant) {
            const variant = await db.productVariants.get(selectedSaleVariant.id);
            if (variant) await db.productVariants.update(variant.id, { quantity: Math.max(0, Number(variant.quantity || 0) - saleQuantity) });
          }
          const saleId = await db.sales.add({
            receiptNumber, customerId: customer.id, customerName: saleForm.customerName.trim() || "Walk-in Customer", customerPhone: saleForm.customerPhone.trim(),
            productId: product.id, productName: product.name, productSize: String(saleForm.productSize || "").trim(), variantId: selectedSaleVariant?.id || null,
            location: String(saleForm.location || "Main Shop").trim(), quantity: saleQuantity, buyingPrice: costOfGoods / saleQuantity, sellingPrice: Number(saleForm.sellingPrice),
            total, costOfGoods, grossProfit: total - costOfGoods, stockAllocations, amountPaid, balance, saleType: saleForm.saleType, dueDate: saleForm.dueDate || null,
            fulfillmentStatus: saleForm.saleType === "Layaway" ? (remainingBalance <= 0 ? "Ready for collection" : "Awaiting full payment") : "Collected",
            paymentStatus: remainingBalance <= 0 ? "Paid" : amountPaid > 0 ? "Partially Paid" : "Unpaid", paymentMethod: saleForm.paymentMethod, createdAt: now
          });
          if (amountPaid > 0) {
            await db.payments.add({ customerId: customer.id, saleId, receiptNumber, customerName: saleForm.customerName.trim() || "Walk-in Customer", amount: amountPaid, paymentMethod: saleForm.paymentMethod, paymentType: "Sale payment", createdAt: now });
            if (receivingAccount) await db.financialTransactions.add({ accountId: receivingAccount.id, transactionType: "Income", category: "Customer Payment", referenceId: saleId, amount: amountPaid, description: "Sale payment - " + receiptNumber, transactionDate: today(), createdAt: now });
          }
        }
      );
      setSaleForm(emptySale); setSaleFormOpen(false); setSuccess("Sale saved using FIFO costing. Receipt: " + receiptNumber); await loadData();
    } catch (err) { setError("Sale failed: " + err.message); }
  }

  const outstandingSales = sales.filter(s => Number(s.balance || 0) > 0);
  const selectedPaymentSale = sales.find(s => String(s.id) === paymentForm.saleId);

  async function recordPayment(e) {
    e.preventDefault(); setError(""); setSuccess("");
    if (!selectedPaymentSale) return setError("Choose a customer transaction.");
    const amount = Number(paymentForm.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > Number(selectedPaymentSale.balance || 0)) return setError("Enter a valid payment not exceeding the balance.");
    const receivingAccount = financialAccounts.find(account => String(account.id) === String(paymentForm.financialAccountId));
    if (!receivingAccount) return setError("Choose the account receiving this payment.");
    if (!(paymentForm.paymentMethod === "Cash" ? receivingAccount.type === "Cash" : paymentForm.paymentMethod === "MTN Mobile Money" ? receivingAccount.type === "Mobile Money" && String(receivingAccount.provider || "").toLowerCase().includes("mtn") : paymentForm.paymentMethod === "Airtel Money" ? receivingAccount.type === "Mobile Money" && String(receivingAccount.provider || "").toLowerCase().includes("airtel") : false)) return setError("The selected account does not match the payment method.");
    try {
      const now = new Date().toISOString();
      await db.transaction("rw", db.productVariants, db.sales, db.payments, db.financialAccounts, db.financialTransactions, async () => {
        const sale = await db.sales.get(selectedPaymentSale.id);
        if (!sale || Number(sale.balance || 0) < amount) throw new Error("Balance changed. Refresh and try again.");
        const newPaid = Number(sale.amountPaid || 0) + amount;
        const newBalance = Number(sale.total || 0) - newPaid;
        const fullyPaid = newBalance <= 0;
        await db.sales.update(sale.id, { amountPaid: newPaid, balance: Math.max(0, newBalance), paymentStatus: fullyPaid ? "Paid" : "Partially Paid", fulfillmentStatus: sale.saleType === "Layaway" && fullyPaid ? "Ready for collection" : sale.fulfillmentStatus || "Collected" });
        await db.payments.add({ customerId: sale.customerId, saleId: sale.id, receiptNumber: sale.receiptNumber, customerName: sale.customerName, amount, paymentMethod: paymentForm.paymentMethod, paymentType: "Installment payment", createdAt: now });
        await db.financialTransactions.add({ accountId: receivingAccount.id, transactionType: "Income", category: "Customer Payment", referenceId: sale.id, amount, description: "Installment payment - " + sale.receiptNumber, transactionDate: today(), createdAt: now });
      });
      setPaymentForm({ saleId: "", amount: "", paymentMethod: "Cash", financialAccountId: "" }); setSuccess("Customer payment recorded."); await loadData();
    } catch (err) { setError("Payment failed: " + err.message); }
  }

  async function markCollected(sale) {
    if (Number(sale.balance || 0) > 0) return setError("Complete payment before collection.");
    if (sale.saleType !== "Layaway") return setError("This is not a layaway transaction.");
    try {
      await db.sales.update(sale.id, { fulfillmentStatus: "Collected", collectedAt: new Date().toISOString() });
      setSuccess("Product collection confirmed."); await loadData();
    } catch (err) { setError(err.message); }
  }

  async function recordExpense(e) {
    e.preventDefault(); setError(""); setSuccess("");
    const amount = Number(expenseForm.amount);
    if (!expenseForm.description.trim() || !Number.isFinite(amount) || amount <= 0 || !expenseForm.date) return setError("Enter a description, valid amount and date.");
    const account = financialAccounts.find(a => String(a.id) === String(expenseForm.financialAccountId));
    if (!account) return setError("Choose the account this expense was paid from.");
    if (account.type !== expenseForm.paymentMethod) return setError("The selected account does not match the payment method.");
    if (getAccountBalance(account.id) < amount) return setError("This account does not have enough balance for this expense.");
    try {
      const now = new Date().toISOString();
      await db.transaction("rw", db.productVariants, db.expenses, db.financialTransactions, async () => {
        const expenseId = await db.expenses.add({
          category: expenseForm.category, description: expenseForm.description.trim(), amount,
          paymentMethod: expenseForm.paymentMethod, financialAccountId: account.id,
          expenseDate: expenseForm.date, createdAt: now
        });
        await db.financialTransactions.add({
          accountId: account.id, transactionType: "Expense", category: expenseForm.category || "Expense",
          referenceId: expenseId, amount, description: expenseForm.description.trim(),
          transactionDate: expenseForm.date, createdAt: now
        });
      });
      setExpenseForm(emptyExpense); setSuccess("Expense recorded."); await loadData();
    } catch (err) { setError(err.message); }
  }

  function requestDeleteExpense(id) {
    if (!navigator.onLine || cloudStatus !== "online") return setError("Connect to the internet before deleting an expense.");
    setPendingDeleteExpenseId(id); setDeleteEmail(""); setDeletePassword(""); setError(""); setSuccess("");
  }

  async function confirmDeleteExpense(event) {
    event.preventDefault(); if (pendingDeleteExpenseId === null || deleteBusy) return;
    if (!navigator.onLine || cloudStatus !== "online") return setError("Internet connection is required for owner verification.");
    setDeleteBusy(true); setError("");
    try {
      const { data: authData, error: authError } = await supabase.auth.signInWithPassword({ email: deleteEmail.trim(), password: deletePassword });
      if (authError) throw new Error("Owner email or password is incorrect.");
      if (authData.user?.email?.toLowerCase() !== "friendnew@gmail.com") { await supabase.auth.signOut(); throw new Error("Only the registered business owner can delete expenses."); }
      await deleteWithSync("expenses", pendingDeleteExpenseId);
      setPendingDeleteExpenseId(null); setDeleteEmail(""); setDeletePassword(""); setSuccess("Expense deleted successfully."); await loadData();
    } catch (err) { setError(err.message || "Could not delete expense."); }
    finally { setDeleteBusy(false); }
  }

  function cancelDeleteExpense() { if (deleteBusy) return; setPendingDeleteExpenseId(null); setDeleteEmail(""); setDeletePassword(""); }

  async function syncNow() {
    setError(""); setSuccess("");
    if (!navigator.onLine) return setError("You are offline. Connect to the internet to sync.");
    await loadData();
    setSuccess("Sync finished.");
  }

  async function confirmResetApp(event) {
    event.preventDefault();
    if (resetBusy) return;
    setError(""); setSuccess("");
    if (!navigator.onLine || cloudStatus !== "online") return setError("Internet connection is required to verify the owner before resetting.");
    const email = resetEmail.trim().toLowerCase();
    if (email !== "friendnew@gmail.com") return setError("Only the registered business owner email can reset the app.");
    if ((session?.user?.email || "").toLowerCase() !== email) return setError("You are signed in as " + (session?.user?.email || "another account") + ". Sign in with the owner account first, then reset.");
    if (!window.confirm("This will erase ALL data stored on this device. Cloud backups are kept. Continue?")) return;
    setResetBusy(true);
    try {
      const { error: authError } = await supabase.auth.signInWithPassword({ email, password: resetPassword });
      if (authError) throw new Error("Owner password is incorrect.");
      await Promise.all(db.tables.map(table => table.clear()));
      setPendingReset(false); setResetEmail(""); setResetPassword("");
      await loadData();
      setSuccess("Local data cleared on this device.");
    } catch (err) {
      setError(err.message || "Could not reset the app.");
    } finally {
      setResetBusy(false);
    }
  }

  async function recordBankTransaction(e) {
    e.preventDefault(); setError(""); setSuccess("");
    const amount = Number(bankForm.amount);
    const accountName = bankForm.accountName.trim();
    if (!accountName || !Number.isFinite(amount) || amount <= 0 || !bankForm.transactionDate) return setError("Enter the account, valid amount and date.");
    const financialAccount = financialAccounts.find(account => account.type === "Bank" && account.name.trim().toLowerCase() === accountName.toLowerCase());
    if (!financialAccount) return setError("Create this Bank account in Financial Management first, using the same account name.");
    try {
      await db.transaction("rw", db.productVariants, db.bankTransactions, db.financialAccounts, db.financialTransactions, async () => {
          const now = new Date().toISOString();
          const bankTransactionId = await db.bankTransactions.add({ ...bankForm, accountName, amount, description: bankForm.description.trim(), createdAt: now });
          await db.financialTransactions.add({ accountId: financialAccount.id, transactionType: bankForm.transactionType, category: "Bank " + bankForm.transactionType, referenceId: bankTransactionId, amount, description: bankForm.description.trim() || "Bank " + bankForm.transactionType, transactionDate: bankForm.transactionDate, createdAt: now });
        }
      );
      setBankForm(emptyBank); setSuccess("Bank transaction recorded and Financial Management updated."); await loadData();
    } catch (err) { setError(err.message); }
  }

  async function deleteBankTransaction(id) { if (!window.confirm("Delete this bank transaction?")) return; await deleteWithSync("bankTransactions", id); setSuccess("Bank transaction deleted."); await loadData(); }

  const totalDeposits = bankTransactions.filter(t => t.transactionType === "Deposit").reduce((sum, t) => sum + Number(t.amount || 0), 0);
  const totalWithdrawals = bankTransactions.filter(t => t.transactionType === "Withdrawal").reduce((sum, t) => sum + Number(t.amount || 0), 0);
  const totalBankBalance = totalDeposits - totalWithdrawals;
  const bankAccountNames = [...new Set(bankTransactions.map(t => t.accountName))];
  const bankAccountBalances = bankAccountNames.map(accountName => {
    const records = bankTransactions.filter(t => t.accountName === accountName);
    const deposits = records.filter(t => t.transactionType === "Deposit").reduce((sum, t) => sum + Number(t.amount || 0), 0);
    const withdrawals = records.filter(t => t.transactionType === "Withdrawal").reduce((sum, t) => sum + Number(t.amount || 0), 0);
    return { accountName, deposits, withdrawals, balance: deposits - withdrawals };
  });

  const purchaseTotal = purchaseItems.reduce((sum, item) => sum + Number(item.quantity || 0) * Number(item.buyingPrice || 0), 0);

  function updatePurchaseItem(index, field, value) {
    setPurchaseItems(items => items.map((item, i) => {
      if (i !== index) return item;
      const updated = { ...item, [field]: value };
      if (field === "productName") {
        const matchedProduct = products.find(product => product.name.trim().toLowerCase() === value.trim().toLowerCase());
        updated.productId = matchedProduct ? String(matchedProduct.id) : "";
        if (matchedProduct) { updated.buyingPrice = String(matchedProduct.buyingPrice || ""); updated.sellingPrice = String(matchedProduct.sellingPrice || ""); }
        else if (item.productId) { updated.buyingPrice = ""; updated.sellingPrice = ""; }
      }
      return updated;
    }));
  }

  function addPurchaseItem() { setPurchaseItems(items => [...items, { productId: "", productName: "", quantity: "", buyingPrice: "", sellingPrice: "" }]); }
  function removePurchaseItem(index) { setPurchaseItems(items => items.filter((_, i) => i !== index)); }

  async function recordStockPurchase(e) {
    e.preventDefault(); setError(""); setSuccess("");
    if (!purchaseForm.supplierName.trim()) return setError("Enter supplier name.");
    if (!purchaseForm.purchaseDate) return setError("Choose a purchase date.");
    if (!String(purchaseForm.location || "").trim()) return setError("Enter the shop receiving this stock.");
    if (!purchaseItems.length) return setError("Add at least one product.");
    const seenProducts = new Set();
    for (let i = 0; i < purchaseItems.length; i++) {
      const item = purchaseItems[i];
      const productName = String(item.productName || "").trim();
      const productKey = productName.toLowerCase();
      if (!productName) return setError("Enter a product name on item " + (i + 1) + ".");
      if (seenProducts.has(productKey)) return setError("Each product should appear only once. Combine its quantity on item " + (i + 1) + ".");
      seenProducts.add(productKey);
      if (!Number.isInteger(Number(item.quantity)) || Number(item.quantity) <= 0) return setError("Enter a valid whole-number quantity for item " + (i + 1) + ".");
      if (!Number.isFinite(Number(item.buyingPrice)) || Number(item.buyingPrice) <= 0) return setError("Enter a valid buying price for item " + (i + 1) + ".");
      if (!Number.isFinite(Number(item.sellingPrice)) || Number(item.sellingPrice) <= 0) return setError("Enter a valid selling price for item " + (i + 1) + ".");
    }
    const payingAccount = purchaseForm.paymentMethod === "Credit" ? null : financialAccounts.find(account => String(account.id) === String(purchaseForm.financialAccountId));
    if (purchaseForm.paymentMethod !== "Credit" && !payingAccount) return setError("Choose the account paying for this stock.");
    if (payingAccount && !(
      purchaseForm.paymentMethod === "Cash" ? payingAccount.type === "Cash" :
      purchaseForm.paymentMethod === "Bank" ? payingAccount.type === "Bank" :
      purchaseForm.paymentMethod === "MTN Mobile Money" ? payingAccount.type === "Mobile Money" && String(payingAccount.provider || "").toLowerCase().includes("mtn") :
      purchaseForm.paymentMethod === "Airtel Money" ? payingAccount.type === "Mobile Money" && String(payingAccount.provider || "").toLowerCase().includes("airtel") : false
    )) return setError("The selected account does not match the payment method.");
    try {
      await db.transaction("rw", db.productVariants, db.products, db.stockPurchases, db.stockBatches, db.financialAccounts, db.financialTransactions, async () => {
          const now = new Date().toISOString();
          for (const item of purchaseItems) {
            const productName = String(item.productName || "").trim();
            let product = item.productId ? await db.products.get(Number(item.productId)) : null;
            if (product?.deletedAt) product = null;
            if (!product) {
              const allProducts = await db.products.toArray();
              product = allProducts.find(existing => !existing.deletedAt && String(existing.name || "").trim().toLowerCase() === productName.toLowerCase()) || null;
            }
            const quantity = Number(item.quantity); const buyingPrice = Number(item.buyingPrice); const sellingPrice = Number(item.sellingPrice);
            if (!product) {
              const newProductId = await db.products.add({ name: productName, category: "", sku: "", buyingPrice, sellingPrice: Number(item.sellingPrice), quantity: 0, createdAt: now });
              product = await db.products.get(newProductId);
            }
            if (!product) throw new Error("Could not create or find product: " + productName);
            const lineTotal = quantity * buyingPrice;
            const purchaseId = await db.stockPurchases.add({ productId: product.id, productName: product.name, supplierName: purchaseForm.supplierName.trim(), quantity, buyingPrice, total: lineTotal, purchaseDate: purchaseForm.purchaseDate, paymentMethod: purchaseForm.paymentMethod, location: String(purchaseForm.location || "Main Shop").trim(), financialAccountId: payingAccount?.id || null, paymentStatus: purchaseForm.paymentMethod === "Credit" ? "Unpaid" : "Paid", createdAt: now });
            await db.stockBatches.add({ productId: product.id, purchaseId, supplierName: purchaseForm.supplierName.trim(), quantityReceived: quantity, quantityRemaining: quantity, unitCost: buyingPrice, purchaseDate: purchaseForm.purchaseDate, createdAt: now, receivedAt: now, location: String(purchaseForm.location || "Main Shop").trim(), batchType: "Stock purchase" });
            await db.products.update(product.id, { quantity: Number(product.quantity || 0) + quantity, buyingPrice, sellingPrice });
            if (payingAccount) await db.financialTransactions.add({ accountId: payingAccount.id, transactionType: "Stock Purchase", category: "Stock Purchase", referenceId: purchaseId, amount: lineTotal, description: "Stock purchased from " + purchaseForm.supplierName.trim() + " - " + product.name, transactionDate: purchaseForm.purchaseDate, createdAt: now });
          }
        }
      );
      setPurchaseForm(emptyPurchase); setPurchaseItems([{ productId: "", productName: "", quantity: "", buyingPrice: "", sellingPrice: "" }]); setSuccess("All stock items saved successfully. Each item has its own FIFO batch and purchase record."); await loadData();
    } catch (err) { setError("Purchase failed: " + err.message); }
  }

  async function recordStockTransfer(e) {
    e.preventDefault(); setError(""); setSuccess("");
    const productId = Number(transferForm.productId); const quantity = Number(transferForm.quantity);
    const fromLocation = String(transferForm.fromLocation || "").trim(); const toLocation = String(transferForm.toLocation || "").trim();
    const product = products.find(p => p.id === productId);
    if (!product) return setError("Select a product.");
    if (!Number.isInteger(quantity) || quantity <= 0) return setError("Enter a valid whole-number quantity.");
    if (!fromLocation || !toLocation) return setError("Enter both the sending shop and receiving shop.");
    if (fromLocation.toLowerCase() === toLocation.toLowerCase()) return setError("The sending shop and receiving shop must be different.");
    if (!transferForm.transferDate) return setError("Choose a transfer date.");
    try {
      await db.transaction("rw", db.productVariants, db.stockBatches, db.stockTransfers, async () => {
          const batches = await db.stockBatches.where("productId").equals(productId).toArray();
          const availableBatches = batches.filter(b => normalizeLocation(b.location || "Main Shop") === normalizeLocation(fromLocation) && Number(b.quantityRemaining || 0) > 0).sort((a, b) => String(a.purchaseDate).localeCompare(String(b.purchaseDate)) || a.id - b.id);
          const available = availableBatches.reduce((sum, batch) => sum + Number(batch.quantityRemaining || 0), 0);
          if (available < quantity) throw new Error("Only " + available + " units are available in " + fromLocation + ".");
          const now = new Date().toISOString();
          const transferId = await db.stockTransfers.add({ productId, productName: product.name, quantity, fromLocation, toLocation, transferDate: transferForm.transferDate, createdAt: now });
          let remaining = quantity;
          for (const batch of availableBatches) {
            if (remaining <= 0) break;
            const batchQuantity = Number(batch.quantityRemaining || 0);
            const moved = Math.min(remaining, batchQuantity);
            await db.stockBatches.update(batch.id, { quantityRemaining: batchQuantity - moved });
            await db.stockBatches.add({ productId, variantId: batch.variantId || null, purchaseId: batch.purchaseId || null, supplierName: batch.supplierName || "Transferred stock", quantityReceived: moved, quantityRemaining: moved, unitCost: Number(batch.unitCost || 0), purchaseDate: batch.purchaseDate || transferForm.transferDate, createdAt: now, receivedAt: batch.receivedAt || batch.createdAt || now, batchType: "Stock transfer", location: toLocation, transferId });
            remaining -= moved;
          }
        }
      );
      setTransferForm({ productId: "", quantity: "", fromLocation: "Main Shop", toLocation: "Second Shop", transferDate: today() });
      setSuccess(quantity + " units of " + product.name + " transferred from " + fromLocation + " to " + toLocation + ". Both shop stock balances have been updated."); await loadData();
    } catch (err) { setError("Stock transfer failed: " + err.message); }
  }

  async function deleteStockPurchase(id) {
    if (!window.confirm("Delete this purchase record? This will NOT reverse stock or remove its FIFO batch.")) return;
    try {
      await deleteWithSync("stockPurchases", id); setSuccess("Purchase history record deleted. Stock was not changed."); await loadData();
    } catch (err) { setError(err.message); }
  }

  function shiftDate(dateText, days) {
    const date = new Date(String(dateText) + "T12:00:00");
    date.setDate(date.getDate() + days);
    return localDate(date);
  }

  const savedDailyBalance = dailyBalances.find(item => item.balanceDate === dailyBalanceDate);
  const previousDayBalance = dailyBalances.find(item => item.balanceDate === shiftDate(dailyBalanceDate, -1));
  const dailyOpeningCash = Number(dailyOpeningCashInput || 0);
  const dailySalesRows = sales.filter(sale => String(sale.createdAt || "").slice(0, 10) === dailyBalanceDate);
  const dailyPaymentRows = payments.filter(payment => String(payment.createdAt || "").slice(0, 10) === dailyBalanceDate);
  const dailyExpenseRows = expenses.filter(expense => String(expense.expenseDate || expense.date || expense.createdAt || "").slice(0, 10) === dailyBalanceDate);
  const dailyBankRows = bankTransactions.filter(transaction => String(transaction.transactionDate || transaction.createdAt || "").slice(0, 10) === dailyBalanceDate);
  const dailySalesValue = dailySalesRows.reduce((sum, sale) => sum + Number(sale.total || 0), 0);
  const dailyGrossProfit = dailySalesRows.reduce((sum, sale) => sum + Number(sale.grossProfit || 0), 0);
  const dailyMoneyReceived = dailyPaymentRows.reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
  const dailyCashReceived = dailyPaymentRows.filter(payment => String(payment.paymentMethod || "").toLowerCase() === "cash").reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
  const dailyExpenseTotal = dailyExpenseRows.reduce((sum, expense) => sum + Number(expense.amount || 0), 0);
  const dailyCashExpenses = dailyExpenseRows.filter(expense => String(expense.paymentMethod || "Cash").toLowerCase() === "cash").reduce((sum, expense) => sum + Number(expense.amount || 0), 0);
  const dailyCashPurchases = stockPurchases
    .filter(p => String(p.purchaseDate || p.createdAt || "").slice(0, 10) === dailyBalanceDate && p.paymentMethod === "Cash")
    .reduce((sum, p) => sum + Number(p.total || 0), 0);
  const dailyDeposits = dailyBankRows.filter(transaction => transaction.transactionType === "Deposit").reduce((sum, transaction) => sum + Number(transaction.amount || 0), 0);
  const dailyWithdrawals = dailyBankRows.filter(transaction => transaction.transactionType === "Withdrawal").reduce((sum, transaction) => sum + Number(transaction.amount || 0), 0);
  const dailyNetProfit = dailyGrossProfit - dailyExpenseTotal;
  const dailyClosingCash = dailyOpeningCash + dailyCashReceived - dailyCashExpenses - dailyCashPurchases - dailyDeposits + dailyWithdrawals;

  useEffect(() => {
    if (savedDailyBalance) setDailyOpeningCashInput(String(Number(savedDailyBalance.openingCash || 0)));
    else setDailyOpeningCashInput(String(Number(previousDayBalance?.closingCash || 0)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dailyBalanceDate, dailyBalances.length]);

  async function saveDailyCashbook() {
    const openingCash = Number(dailyOpeningCashInput);
    if (!Number.isFinite(openingCash) || openingCash < 0) return setError("Enter a valid opening cash amount.");
    try {
      const existing = await db.dailyBalances.where("balanceDate").equals(dailyBalanceDate).first();
      const now = new Date().toISOString();
      const record = { ...(existing || {}), balanceDate: dailyBalanceDate, openingCash, salesValue: dailySalesValue, moneyReceived: dailyMoneyReceived, cashReceived: dailyCashReceived, expenses: dailyExpenseTotal, cashExpenses: dailyCashExpenses, cashPurchases: dailyCashPurchases, deposits: dailyDeposits, withdrawals: dailyWithdrawals, grossProfit: dailyGrossProfit, netProfit: dailyNetProfit, closingCash: dailyClosingCash, status: "saved", updatedAt: now, createdAt: existing?.createdAt || now };
      if (existing) await db.dailyBalances.update(existing.id, record);
      else await db.dailyBalances.add(record);
      setSuccess("Daily cashbook saved. Closing cash is ready to carry forward."); await loadData({ silent: true });
    } catch (err) { setError("Could not save daily cashbook: " + (err?.message || err)); }
  }

  const totalProducts = products.length;
  const totalUnits = products.reduce((sum, p) => sum + Number(p.quantity || 0), 0);
  const inStockProducts = products.filter(p => Number(p.quantity || 0) > 5);
  const lowStockProducts = products.filter(p => Number(p.quantity || 0) > 0 && Number(p.quantity || 0) <= 5);
  const outOfStockProducts = products.filter(p => Number(p.quantity || 0) <= 0);

  const filteredStockProducts = products.filter(p => {
    const quantity = Number(p.quantity || 0);
    const search = stockSearch.trim().toLowerCase();
    const matchesSearch = String(p.name || "").toLowerCase().includes(search) || String(p.category || "").toLowerCase().includes(search) || String(p.sku || "").toLowerCase().includes(search);
    const matchesFilter = stockFilter === "All" || (stockFilter === "In Stock" && quantity > 5) || (stockFilter === "Low Stock" && quantity > 0 && quantity <= 5) || (stockFilter === "Out of Stock" && quantity <= 0);
    return matchesSearch && matchesFilter;
  });

  const totalStockCost = products.reduce((sum, product) => sum + getProductStockValue(product.id), 0);
  const totalSales = sales.reduce((sum, s) => sum + Number(s.total || 0), 0);
  const totalProfit = sales.reduce((sum, s) => sum + Number(s.grossProfit || 0), 0);
  const totalOutstanding = sales.reduce((sum, s) => sum + Number(s.balance || 0), 0);
  const totalReceived = sales.reduce((sum, s) => sum + Number(s.amountPaid || 0), 0);
  const totalExpenses = expenses.reduce((sum, e) => sum + Number(e.amount || 0), 0);
  const netProfit = totalProfit - totalExpenses;
  const totalLayaway = sales.filter(s => s.saleType === "Layaway").reduce((sum, s) => sum + Number(s.balance || 0), 0);
  const totalCredit = sales.filter(s => s.saleType === "Credit Sale").reduce((sum, s) => sum + Number(s.balance || 0), 0);
  const totalStockPurchases = stockPurchases.reduce((sum, p) => sum + Number(p.total || 0), 0);

  const reportToday = today();
  function reportDateIsIncluded(value) {
    if (!value) return false;
    const date = String(value).slice(0, 10);
    if (reportPeriod === "today") return date === reportToday;
    if (reportPeriod === "month") return date.startsWith(reportToday.slice(0, 7));
    if (reportPeriod === "year") return date.startsWith(reportToday.slice(0, 4));
    if (reportPeriod === "week") {
      const start = new Date(reportToday + "T00:00:00");
      start.setDate(start.getDate() - 6);
      return date >= localDate(start) && date <= reportToday;
    }
    return true;
  }

  const reportSales = sales.filter(s => reportDateIsIncluded(s.createdAt));
  const reportPayments = payments.filter(p => reportDateIsIncluded(p.createdAt));
  const reportExpenses = expenses.filter(e => reportDateIsIncluded(e.expenseDate || e.date || e.createdAt));
  const reportPurchases = stockPurchases.filter(p => reportDateIsIncluded(p.purchaseDate || p.createdAt));
  const reportSalesTotal = reportSales.reduce((sum, s) => sum + Number(s.total || 0), 0);
  const reportReceived = reportPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const reportGrossProfit = reportSales.reduce((sum, s) => sum + Number(s.grossProfit || 0), 0);
  const reportExpenseTotal = reportExpenses.reduce((sum, e) => sum + Number(e.amount || 0), 0);
  const reportPurchaseTotal = reportPurchases.reduce((sum, p) => sum + Number(p.total || 0), 0);
  const reportStockInUnits = reportPurchases.reduce((sum, p) => sum + Number(p.quantity || 0), 0);
  const reportStockSoldUnits = reportSales.reduce((sum, sale) => sum + Number(sale.quantity || 0), 0);
  const reportNetProfit = reportGrossProfit - reportExpenseTotal;
  const reportOutstanding = totalOutstanding;
  const reportPaymentMethods = Object.values(reportPayments.reduce((groups, payment) => {
      const method = payment.paymentMethod || "Other";
      if (!groups[method]) groups[method] = { method, amount: 0 };
      groups[method].amount += Number(payment.amount || 0);
      return groups;
    }, {})
  );
  const reportBestSellers = Object.values(reportSales.reduce((groups, sale) => {
      const name = sale.productName || "Unknown product";
      if (!groups[name]) groups[name] = { name, quantity: 0, total: 0 };
      groups[name].quantity += Number(sale.quantity || 0);
      groups[name].total += Number(sale.total || 0);
      return groups;
    }, {})
  ).sort((a, b) => b.quantity - a.quantity);

  function navigate(page) {
    setActivePage(page);
    if (page === "Sales") setSaleFormOpen(true);
    setError(""); setSuccess(""); setSelectedReceipt(null);
  }

  function printReceipt() { if (selectedReceipt) window.print(); }

  const selectedReceiptPayments = selectedReceipt ? payments.filter(p => p.saleId === selectedReceipt.id) : [];

  function getStockAgeStatus(batch) {
    const received = Date.parse(batch.receivedAt || batch.createdAt || batch.purchaseDate || "");
    if (!Number.isFinite(received) || received <= 0) return "Old Stock";
    return Date.now() - received < 24 * 60 * 60 * 1000 ? "New Stock" : "Old Stock";
  }

  function getProductStockValue(productId) {
    const product = products.find(p => p.id === productId);
    if (!product) return 0;
    let quantityToValue = Math.max(0, Number(product.quantity || 0));
    let value = 0;
    const batches = stockBatches.filter(b => String(b.productId) === String(productId) && Number(b.quantityRemaining || 0) > 0)
      .slice()
      .sort((a, b) => String(a.purchaseDate || "").localeCompare(String(b.purchaseDate || "")) || Number(a.id || 0) - Number(b.id || 0));
    for (const batch of batches) {
      if (quantityToValue <= 0) break;
      const quantity = Math.min(quantityToValue, Number(batch.quantityRemaining || 0));
      value += quantity * Number(batch.unitCost || 0);
      quantityToValue -= quantity;
    }
    return value;
  }

  if (!authChecked) return <div className="welcome-screen"><p>Checking sign-in…</p></div>;
  if (!hasEntered) {
    return (
      <div className="welcome-screen">
        <div className="welcome-content">
          <div className="welcome-logo"><img src="/favicon.svg" alt="SmartBiz logo" /></div>
          <p className="welcome-label">YOUR BUSINESS PARTNER</p>
          <h1>SmartBiz Manager</h1>
          <h2>Manage your business smarter.</h2>
          <p className="welcome-description">Manage your sales, stock, customers, expenses and finances in one place.</p>
          <div className="welcome-features">
            <div>✓ Sales and receipts</div>
            <div>✓ Stock and inventory</div>
            <div>✓ Expenses and banking</div>
            <div>✓ Business reports</div>
          </div>
          <button className="welcome-start-button" onClick={() => { localStorage.setItem("smartbiz-welcome-complete", "true"); setHasEntered(true); }}>
            Get Started →
          </button>
          <p className="welcome-footer">Your business. Your control.</p>
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="welcome-screen">
        <div className="welcome-content">
          <h1>SmartBiz Manager</h1>
          <h2>Sign in to your business</h2>
          <p className="welcome-description">Use the same email and password as your computer.</p>
          <form onSubmit={async (e) => {
              e.preventDefault(); setAuthBusy(true); setError("");
              const { error } = await supabase.auth.signInWithPassword({ email: authEmail.trim(), password: authPassword });
              setAuthBusy(false);
              if (error) setError("Sign-in failed: " + error.message);
            }} style={{ display: "grid", gap: "12px", maxWidth: 360, margin: "0 auto" }}>
            <input type="email" placeholder="Email" required value={authEmail} onChange={e => setAuthEmail(e.target.value)} />
            <input type="password" placeholder="Password" required value={authPassword} onChange={e => setAuthPassword(e.target.value)} />
            <button className="welcome-start-button" disabled={authBusy}>{authBusy ? "Signing in…" : "Sign In →"}</button>
            {error && <p className="error-message">{error}</p>}
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <img src="/favicon.svg" alt="SmartBiz logo" />
          <h2>SmartBiz</h2>
          <p className="subtitle">Business Manager</p>
        </div>
        <nav>
          {menu.map(item => {
            const Icon = item.icon;
            return (
              <button key={item.name} className={`nav-item ${activePage === item.name ? "active" : ""}`} onClick={() => navigate(item.name)}>
                <Icon size={19} /> {item.name}
              </button>
            );
          })}
        </nav>
      </aside>

      <nav className="mobile-bottom-nav">
        {menu.slice(0, 4).map(item => {
          const Icon = item.icon;
          return (
            <button key={item.name} className={`mobile-nav-item ${activePage === item.name ? "active" : ""}`} onClick={() => { navigate(item.name); setShowMoreMenu(false); }}>
              <Icon size={21} /><span>{item.name}</span>
            </button>
          );
        })}
        <button className={`mobile-nav-item ${showMoreMenu ? "active" : ""}`} onClick={() => setShowMoreMenu(!showMoreMenu)}>
          <span className="more-symbol">•••</span><span>More</span>
        </button>
      </nav>

      {showMoreMenu && (
        <div className="mobile-more-menu">
          {menu.slice(4).map(item => {
            const Icon = item.icon;
            return (
              <button key={item.name} className={`mobile-more-item ${activePage === item.name ? "active" : ""}`} onClick={() => { navigate(item.name); setShowMoreMenu(false); }}>
                <Icon size={19} /><span>{item.name}</span>
              </button>
            );
          })}
        </div>
      )}

      <main className="main">
        <header className="topbar">
          <div>
            <h2>{activePage}</h2>
            <p>SmartBiz Business Management System</p>
          </div>
          <div className="connection">
            <span className="online-dot" style={{ backgroundColor: cloudStatus === "online" ? "#16a34a" : cloudStatus === "offline" ? "#dc2626" : "#d97706" }}></span>
            {cloudStatus === "online" ? "ONLINE" : cloudStatus === "offline" ? "OFFLINE" : "CHECKING..."}
          </div>
        </header>

        <section className="content">
          {error && <div className="error-message">{error}</div>}
          {success && <div className="success-message">{success}</div>}
          {loading && <p>Loading business records...</p>}

          {/* DASHBOARD */}
          {activePage === "Dashboard" && !loading && (
            <>
              <h2>Business Overview</h2>
              <p className="muted">Your business performance.</p>
              <div className="cards">
                <div className="card"><p>Total Sales</p><h2>{money(totalSales)}</h2></div>
                <div className="card"><p>Money Received</p><h2 className="profit">{money(totalReceived)}</h2></div>
                <div className="card"><p>Gross Profit</p><h2 className="profit">{money(totalProfit)}</h2></div>
                <div className="card"><p>Customer Debts</p><h2 className="debt">{money(totalOutstanding)}</h2></div>
              </div>
              <div className="cards">
                <div className="card"><p>Total Expenses</p><h2 className="debt">{money(totalExpenses)}</h2></div>
                <div className="card"><p>Net Profit After Expenses</p><h2 className={netProfit >= 0 ? "profit" : "debt"}>{money(netProfit)}</h2></div>
                <div className="card"><p>Credit Balances</p><h2>{money(totalCredit)}</h2></div>
                <div className="card"><p>Layaway Balances</p><h2>{money(totalLayaway)}</h2></div>
              </div>
              <div className="cards">
                <div className="card"><p>Bank Balance</p><h2 className="profit">{money(totalBankBalance)}</h2></div>
                <div className="card"><p>Bank Deposits</p><h2>{money(totalDeposits)}</h2></div>
                <div className="card"><p>Bank Withdrawals</p><h2>{money(totalWithdrawals)}</h2></div>
                <div className="card"><p>Stock Purchases</p><h2>{money(totalStockPurchases)}</h2></div>
              </div>
              <div className="welcome-card">
                <h2>SmartBiz Manager</h2>
                <p>Registered products: {totalProducts}</p>
                <p>Available stock units: {totalUnits}</p>
                <p>Recorded sales: {sales.length}</p>
                <p>Registered customers: {customers.length}</p>
                <p>Recorded expenses: {expenses.length}</p>
                <p>Banking transactions: {bankTransactions.length}</p>
                <p>Stock value: {money(totalStockCost)}</p>
                <button className="primary-button" onClick={() => navigate("Sales")}><ShoppingCart size={17} /> Record a Sale</button>
              </div>
            </>
          )}

          {/* PRODUCTS */}
          {activePage === "Products" && (
            <>
              <div className="page-heading">
                <div><h2>Product Management</h2><p className="muted">Register and manage products.</p></div>
                <button className="primary-button" onClick={() => setShowForm(!showForm)}><Plus size={18} /> Add Product</button>
              </div>
              {showForm && (
                <form className="product-form" onSubmit={addProduct}>
                  <h3>{editingProductId !== null ? "Edit Product" : "Register New Product"}</h3>
                  <div className="form-grid">
                    <label>Product name *<input name="name" value={form.name} onChange={updateField} required /></label>
                    <label>Category<input name="category" value={form.category} onChange={updateField} /></label>
                    <label>Product code<input name="sku" value={form.sku} onChange={updateField} /></label>
                    <label>Buying price (UGX) *<input type="number" min="1" name="buyingPrice" value={form.buyingPrice} onChange={updateField} required /></label>
                    <label>Selling price (UGX) *<input type="number" min="1" name="sellingPrice" value={form.sellingPrice} onChange={updateField} required /></label>
                    {editingProductId === null && !variantRows.some(row => String(row.name || "").trim()) && (
                      <label>Opening stock quantity *<input type="number" min="0" step="1" name="quantity" value={form.quantity} onChange={updateField} required /></label>
                    )}
                  </div>
                  {editingProductId === null && (
                    <div className="variant-section">
                      <h4>Product sizes / measurements</h4>
                      <p className="muted">Add every size customers can choose. Stock is recorded separately for each size.</p>
                      {variantRows.map((row, index) => (
                        <div className="form-grid" key={index}>
                          <label>Size or measurement
                            <input value={row.name} placeholder="e.g. 4x6" onChange={e => setVariantRows(rows => rows.map((item, i) => i === index ? { ...item, name: e.target.value } : item))} />
                          </label>
                          <label>Opening stock quantity
                            <input type="number" min="0" step="1" value={row.quantity} onChange={e => setVariantRows(rows => rows.map((item, i) => i === index ? { ...item, quantity: e.target.value } : item))} />
                          </label>
                          {variantRows.length > 1 && (
                            <button type="button" className="secondary-button" onClick={() => setVariantRows(rows => rows.filter((_, i) => i !== index))}>Remove size</button>
                          )}
                        </div>
                      ))}
                      <button type="button" className="secondary-button" onClick={() => setVariantRows(rows => [...rows, { name: "", quantity: "" }])}>+ Add another size</button>
                    </div>
                  )}
                  <div className="form-actions">
                    <button type="button" className="secondary-button" onClick={() => { setShowForm(false); setEditingProductId(null); }}>Cancel</button>
                    <button className="primary-button">{editingProductId !== null ? "Update Product" : "Save Product"}</button>
                  </div>
                </form>
              )}

              {pendingDeleteId !== null && (
                <div className="table-card" style={{ marginTop: "20px" }}>
                  <h3>Verify Business Owner</h3>
                  <p>Enter the registered owner's credentials to move this product to Trash.</p>
                  <form onSubmit={confirmDeleteProduct}>
                    <label>Owner Email<input type="email" value={deleteEmail} onChange={e => setDeleteEmail(e.target.value)} required /></label>
                    <label>Owner Password<input type="password" value={deletePassword} onChange={e => setDeletePassword(e.target.value)} required /></label>
                    <button type="submit" className="primary-button" disabled={deleteBusy}>{deleteBusy ? "Verifying..." : "Move to Trash"}</button>
                    <button type="button" className="secondary-button" onClick={cancelDeleteProduct} disabled={deleteBusy}>Cancel</button>
                  </form>
                </div>
              )}

              <div className="table-card">
                <div className="table-heading">
                  <h3>Registered Products</h3>
                  <button className="refresh-button" onClick={() => loadData()}><RefreshCw size={16} /> Refresh</button>
                </div>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr><th>Product</th><th>Sizes / measurements</th><th>Buying price</th><th>Quantity</th><th>Action</th></tr>
                    </thead>
                    <tbody>
                      {products.map(p => (
                        <tr key={p.id}>
                          <td><strong>{p.name}</strong><small>{p.category}</small></td>
                          <td>
                            {productVariants.filter(v => String(v.productId) === String(p.id)).length > 0
                              ? productVariants.filter(v => String(v.productId) === String(p.id)).map(v => (
                                  <span key={v.id} style={{ display: "inline-flex", gap: 6, alignItems: "center", margin: "2px 6px 2px 0", padding: "5px 9px", borderRadius: 16, background: "#eef2ff", color: "#243b83", fontSize: 12, fontWeight: 600 }}>
                                    {v.name} <span style={{ color: "#475569", fontWeight: 500 }}>({getVariantStock(v.id)} in stock)</span>
                                  </span>
                                ))
                              : <span className="muted">No sizes configured</span>}
                          </td>
                          <td>{money(p.buyingPrice)}</td>
                          <td>{p.quantity}</td>
                          <td>
                            <button className="secondary-button" onClick={() => startEditProduct(p)}>Edit</button>
                            <button className="delete-button" onClick={() => deleteProduct(p.id)}><Trash2 size={17} /></button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {products.length === 0 && <p>No products registered.</p>}
                </div>
              </div>
            </>
          )}

          {/* TRASH */}
          {activePage === "Trash" && (
            <>
              <h2>Trash</h2>
              <p className="muted">Deleted products. Restoring brings back the product with its stock and sales history.</p>
              <div className="table-card">
                <div className="table-scroll">
                  <table>
                    <thead><tr><th>Product</th><th>Deleted on</th><th>Quantity</th><th>Action</th></tr></thead>
                    <tbody>
                      {trashedProducts.map(p => (
                        <tr key={p.id}>
                          <td><strong>{p.name}</strong><small>{p.category}</small></td>
                          <td>{String(p.deletedAt || "").slice(0, 10)}</td>
                          <td>{p.quantity}</td>
                          <td><button className="secondary-button" onClick={() => restoreProduct(p.id)}>Restore</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {trashedProducts.length === 0 && <p>Trash is empty.</p>}
                </div>
              </div>
            </>
          )}

          {/* SALES */}
          {activePage === "Sales" && (
            <>
              <h2>Sales Management</h2>
              <p className="muted">Cash sales, credit sales and layaway transactions.</p>
              {saleFormOpen ? (
                <form className="product-form" onSubmit={recordSale}>
                  <h3>New Sales Transaction</h3>
                  <div className="form-grid">
                    <label>Shop serving this customer *
                      <select value={saleForm.location || "Main Shop"} onChange={e => { setSaleForm({ ...saleForm, location: e.target.value, productId: "", productSize: "" }); }} required>
                        {shopLocations.map(location => <option key={location} value={location}>{location}</option>)}
                      </select>
                    </label>
                    <label>Product *
                      <select value={saleForm.productId} onChange={e => {
                          const productId = e.target.value;
                          const product = products.find(p => String(p.id) === String(productId));
                          setSaleForm(current => ({ ...current, productId, productSize: "", sellingPrice: product ? String(product.sellingPrice || "") : "" }));
                          setError("");
                        }} required>
                        <option value="">Choose a product</option>
                        {products.filter(p => getShopStock(p.id, saleForm.location || "Main Shop") > 0).map(product => {
                            const location = saleForm.location || "Main Shop";
                            const totalAvailable = getShopStock(product.id, location);
                            const sizes = productVariants.filter(v => String(v.productId) === String(product.id)).map(v => `${v.name} (${getVariantStock(v.id, location)})`);
                            const sizeLabel = sizes.length ? ` | Sizes: ${sizes.join(", ")}` : "";
                            return (
                              <option key={product.id} value={String(product.id)}>
                                {product.name} — {totalAvailable} remaining{sizeLabel}
                              </option>
                            );
                          })}
                      </select>
                      <small className="muted">Each product shows its sizes and stock.</small>
                    </label>
                    <label>Size / Measurement {selectedProductVariants.length > 0 ? "*" : "(optional)"}
                      {selectedProductVariants.length > 0 ? (
                        <select value={saleForm.productSize} onChange={e => setSaleForm(current => ({ ...current, productSize: e.target.value }))} required>
                          <option value="">Choose product size</option>
                          {selectedProductVariants.map(variant => {
                            const available = getVariantStock(variant.id, saleForm.location || "Main Shop");
                            return (
                              <option key={variant.id} value={variant.name} disabled={available <= 0}>
                                {variant.name} — {available} available{available <= 0 ? " (Out of Stock)" : ""}
                              </option>
                            );
                          })}
                        </select>
                      ) : (
                        <input type="text" value={saleForm.productSize} onChange={e => setSaleForm(current => ({ ...current, productSize: e.target.value }))} placeholder="e.g. 4x6, 5x6, 6x6" autoComplete="off" />
                      )}
                      {selectedProductVariants.length > 0 && <small className="muted">Choose the exact size. Only stock for that size will be deducted.</small>}
                    </label>
                    <label>Quantity *<input type="number" min="1" step="1" value={saleForm.quantity} onChange={e => setSaleForm({ ...saleForm, quantity: e.target.value })} required /></label>
                    <label>Unit selling price (UGX)<input type="number" min="1" step="1" value={saleForm.sellingPrice} onChange={e => setSaleForm(current => ({ ...current, sellingPrice: e.target.value }))} placeholder="Enter selling price" required /><small className="muted">Enter your selling price.</small></label>
                    <label>Customer name<input value={saleForm.customerName} onChange={e => setSaleForm({ ...saleForm, customerName: e.target.value })} /></label>
                    <label>Customer phone<input value={saleForm.customerPhone} onChange={e => setSaleForm({ ...saleForm, customerPhone: e.target.value })} /></label>
                    <label>Sale type *
                      <select value={saleForm.saleType} onChange={e => setSaleForm({ ...saleForm, saleType: e.target.value, amountPaid: e.target.value === "Cash Sale" ? "" : saleForm.amountPaid, financialAccountId: "" })} required>
                        <option value="Cash Sale">Cash Sale — paid in full</option>
                        <option value="Credit Sale">Credit Sale — pay later</option>
                        <option value="Layaway">Layaway — reserve until fully paid</option>
                      </select>
                    </label>
                    {saleForm.saleType !== "Cash Sale" && (
                      <>
                        <label>Initial amount paid (UGX)<input type="number" min="0" step="1" max={saleTotal || undefined} value={saleForm.amountPaid} onChange={e => setSaleForm({ ...saleForm, amountPaid: e.target.value })} /></label>
                        <label>Payment due date<input type="date" value={saleForm.dueDate} onChange={e => setSaleForm({ ...saleForm, dueDate: e.target.value })} /></label>
                      </>
                    )}
                    {amountPaid > 0 && (
                      <>
                        <label>Payment method *
                          <select value={saleForm.paymentMethod} onChange={e => setSaleForm({ ...saleForm, paymentMethod: e.target.value, financialAccountId: "" })} required>
                            <option>Cash</option><option>MTN Mobile Money</option><option>Airtel Money</option>
                          </select>
                        </label>
                        <label>Receive payment into account *
                          <select value={saleForm.financialAccountId} onChange={e => setSaleForm({ ...saleForm, financialAccountId: e.target.value })} required>
                            <option value="">Choose receiving account</option>
                            {financialAccounts.filter(account => saleForm.paymentMethod === "Cash" ? account.type === "Cash" : saleForm.paymentMethod === "MTN Mobile Money" ? account.type === "Mobile Money" && String(account.provider || "").toLowerCase().includes("mtn") : account.type === "Mobile Money" && String(account.provider || "").toLowerCase().includes("airtel")).map(account => (
                              <option key={account.id} value={account.id}>{account.name}</option>
                            ))}
                          </select>
                        </label>
                      </>
                    )}
                  </div>
                  <div className="sale-summary">
                    <div><span>Quantity × unit price</span><strong>{saleQuantity} × {money(Number(saleForm.sellingPrice) || 0)}</strong></div>
                    <div><span>Total sale (calculated)</span><strong>{money(saleTotal)}</strong></div>
                    <div><span>Buying cost</span><strong>{money(profitCost)}</strong></div>
                    <div><span>Expected gross profit</span><strong>{money(saleProfit)}</strong></div>
                    <div><span>Amount paid</span><strong>{money(amountPaid)}</strong></div>
                    <div><span>Customer balance</span><strong>{money(remainingBalance)}</strong></div>
                  </div>
                  {selectedProduct && !fifoPreview.available && <p className="error-message">There is not enough stock in the selected shop for this sale.</p>}
                  <div className="form-actions">
                    <button type="button" className="secondary-button" onClick={() => { setSaleForm(emptySale); setError(""); }}>Clear Form</button>
                    <button className="primary-button" disabled={!selectedProduct || !fifoPreview.available}><ShoppingCart size={18} /> Save Transaction</button>
                  </div>
                </form>
              ) : (
                <div className="welcome-card">
                  <h3>Sale recorded successfully</h3>
                  <p>Your transaction has been saved. Start a fresh form for the next customer.</p>
                  <button type="button" className="primary-button" onClick={() => { setSaleForm(emptySale); setSaleFormOpen(true); setError(""); setSuccess(""); }}><Plus size={18} /> New Sale</button>
                </div>
              )}
              <div className="cards">
                <div className="card"><p>Recorded transactions</p><h2>{sales.length}</h2></div>
                <div className="card"><p>Total sales revenue</p><h2>{money(totalSales)}</h2></div>
                <div className="card"><p>Gross profit</p><h2 className="profit">{money(totalProfit)}</h2></div>
                <div className="card"><p>Customer balances</p><h2 className="debt">{money(totalOutstanding)}</h2></div>
              </div>
              <div className="table-card">
                <h3>Sales History</h3>
                <div className="table-scroll">
                  <table>
                    <thead><tr><th>Date</th><th>Receipt</th><th>Product</th><th>Size / Measurement</th><th>Customer</th><th>Shop</th><th>Qty</th><th>Unit price</th><th>Total</th><th>Paid</th><th>Balance</th></tr></thead>
                    <tbody>
                      {sales.map(sale => (
                        <tr key={sale.id}>
                          <td>{String(sale.createdAt || "").slice(0, 10)}</td><td>{sale.receiptNumber || "—"}</td><td>{sale.productName || "—"}</td><td>{sale.productSize || "—"}</td><td>{sale.customerName || "Walk-in customer"}</td><td>{sale.location || "Main Shop"}</td><td>{sale.quantity}</td><td>{money(sale.sellingPrice)}</td><td>{money(sale.total)}</td><td>{money(sale.amountPaid)}</td><td>{money(sale.balance)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {sales.length === 0 && <p>No sales have been recorded yet.</p>}
                </div>
              </div>
            </>
          )}

          {/* EXPENSES */}
          {activePage === "Expenses" && (
            <>
              <div className="page-heading"><div><h2>Expense Management</h2><p className="muted">Record and manage business expenses.</p></div></div>
              <div className="cards">
                <div className="card"><p>Total Expenses</p><h2 className="debt">{money(totalExpenses)}</h2></div>
                <div className="card"><p>Expense Records</p><h2>{expenses.length}</h2></div>
              </div>
              <div className="table-card" style={{ marginTop: "20px" }}>
                <h3>Record New Expense</h3>
                <form onSubmit={recordExpense}>
                  <div className="form-grid">
                    <label>Description<input type="text" value={expenseForm.description} onChange={e => setExpenseForm(current => ({ ...current, description: e.target.value }))} placeholder="e.g. Transport" required /></label>
                    <label>Category<input type="text" value={expenseForm.category} onChange={e => setExpenseForm(current => ({ ...current, category: e.target.value }))} placeholder="e.g. Rent, Transport, Utilities" /></label>
                    <label>Amount (UGX)<input type="number" min="1" step="1" value={expenseForm.amount} onChange={e => setExpenseForm(current => ({ ...current, amount: e.target.value }))} required /></label>
                    <label>Payment Method
                      <select value={expenseForm.paymentMethod} onChange={e => setExpenseForm(c => ({ ...c, paymentMethod: e.target.value, financialAccountId: "" }))}>
                        <option value="Cash">Cash</option><option value="Mobile Money">Mobile Money</option><option value="Bank">Bank</option>
                      </select>
                    </label>
                    <label>Paid from account *
                      <select value={expenseForm.financialAccountId} onChange={e => setExpenseForm(c => ({ ...c, financialAccountId: e.target.value }))} required>
                        <option value="">Choose account</option>
                        {financialAccounts.filter(a => a.type === expenseForm.paymentMethod).map(a => (
                          <option key={a.id} value={a.id}>{a.name} ({money(getAccountBalance(a.id))})</option>
                        ))}
                      </select>
                    </label>
                    <label>Expense Date<input type="date" value={expenseForm.date} onChange={e => setExpenseForm(current => ({ ...current, date: e.target.value }))} required /></label>
                  </div>
                  <button type="submit" className="primary-button">Record Expense</button>
                </form>
              </div>
              <div className="table-card" style={{ marginTop: "20px" }}>
                <h3>Expense Records</h3>
                {expenses.length === 0 ? <p>No expenses have been recorded yet.</p> : (
                  <div className="table-scroll">
                    <table>
                      <thead><tr><th>Date</th><th>Description</th><th>Category</th><th>Payment Method</th><th>Amount (UGX)</th><th>Action</th></tr></thead>
                      <tbody>
                        {expenses.map(expense => (
                          <tr key={expense.id}>
                            <td>{expense.expenseDate || expense.date || "—"}</td><td>{expense.description || "—"}</td><td>{expense.category || "—"}</td><td>{expense.paymentMethod || "Cash"}</td><td>{money(Number(expense.amount || 0))}</td>
                            <td><button type="button" onClick={() => requestDeleteExpense(expense.id)} disabled={!navigator.onLine || cloudStatus !== "online"}>Delete</button></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
              {pendingDeleteExpenseId !== null && (
                <div className="table-card" style={{ marginTop: "20px" }}>
                  <h3>Verify Business Owner</h3>
                  <p>Enter the registered owner's credentials to confirm expense deletion.</p>
                  <form onSubmit={confirmDeleteExpense}>
                    <label>Owner Email<input type="email" value={deleteEmail} onChange={e => setDeleteEmail(e.target.value)} required /></label>
                    <label>Owner Password<input type="password" value={deletePassword} onChange={e => setDeletePassword(e.target.value)} required /></label>
                    <button type="submit" className="primary-button" disabled={deleteBusy}>{deleteBusy ? "Verifying..." : "Confirm Deletion"}</button>
                    <button type="button" onClick={cancelDeleteExpense} disabled={deleteBusy}>Cancel</button>
                  </form>
                </div>
              )}
            </>
          )}

          {/* STOCK SOLD */}
          {activePage === "Stock Sold" && (
            <>
              <h2>Stock Sold</h2><p className="muted">A separate record of every completed sale and the stock quantity sold.</p>
              <div className="cards">
                <div className="card"><p>Transactions</p><h2>{sales.length}</h2></div>
                <div className="card"><p>Units sold</p><h2>{sales.reduce((sum, sale) => sum + Number(sale.quantity || 0), 0)}</h2></div>
                <div className="card"><p>Sales value</p><h2>{money(totalSales)}</h2></div>
                <div className="card"><p>Gross profit</p><h2 className="profit">{money(totalProfit)}</h2></div>
              </div>
              <div className="table-card">
                <h3>Stock Sold History</h3>
                <div className="table-scroll">
                  <table>
                    <thead><tr><th>Date</th><th>Receipt</th><th>Customer</th><th>Product</th><th>Size / Measurement</th><th>Shop</th><th>Quantity</th><th>Unit price</th><th>Total</th><th>Cost</th><th>Profit</th><th>Paid</th></tr></thead>
                    <tbody>
                      {sales.map(sale => (
                        <tr key={sale.id}>
                          <td>{String(sale.createdAt || "").slice(0, 10)}</td><td>{sale.receiptNumber}</td><td>{sale.customerName}</td><td>{sale.productName}</td><td>{sale.productSize || "—"}</td><td>{sale.location || "Main Shop"}</td><td>{sale.quantity}</td><td>{money(sale.sellingPrice)}</td><td>{money(sale.total)}</td><td>{money(sale.costOfGoods)}</td><td className="profit">{money(sale.grossProfit)}</td><td>{money(sale.amountPaid)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {sales.length === 0 && <p>No stock sold yet.</p>}
                </div>
              </div>
            </>
          )}

          {/* STOCK IN */}
          {activePage === "Stock In" && (
            <>
              <div className="page-heading">
                <div><h2>Stock In / Purchases</h2><p className="muted">Record new stock arriving from suppliers.</p></div>
              </div>
              <div className="form-card">
                <h3>Record Stock Purchase</h3>
                <form onSubmit={recordStockPurchase}>
                  <div className="form-grid">
                    <label>Supplier Name *<input type="text" value={purchaseForm.supplierName} onChange={e => setPurchaseForm({ ...purchaseForm, supplierName: e.target.value })} placeholder="e.g. Kampala Suppliers" required /></label>
                    <label>Purchase Date *<input type="date" value={purchaseForm.purchaseDate} onChange={e => setPurchaseForm({ ...purchaseForm, purchaseDate: e.target.value })} required /></label>
                    <label>Receiving Shop *<input list="purchase-shop-locations" value={purchaseForm.location} onChange={e => setPurchaseForm({ ...purchaseForm, location: e.target.value })} required /></label>
                    <label>Payment Method
                      <select value={purchaseForm.paymentMethod} onChange={e => setPurchaseForm({ ...purchaseForm, paymentMethod: e.target.value, financialAccountId: "" })}>
                        <option value="Cash">Cash</option><option value="Bank">Bank</option><option value="MTN Mobile Money">MTN Mobile Money</option><option value="Airtel Money">Airtel Money</option><option value="Credit">Credit (Pay Later)</option>
                      </select>
                    </label>
                    {purchaseForm.paymentMethod !== "Credit" && (
                      <label>Paying Account *
                        <select value={purchaseForm.financialAccountId} onChange={e => setPurchaseForm({ ...purchaseForm, financialAccountId: e.target.value })} required>
                          <option value="">Choose account</option>
                          {financialAccounts.filter(account => purchaseForm.paymentMethod === "Cash" ? account.type === "Cash" : purchaseForm.paymentMethod === "Bank" ? account.type === "Bank" : purchaseForm.paymentMethod === "MTN Mobile Money" ? account.type === "Mobile Money" && String(account.provider || "").toLowerCase().includes("mtn") : purchaseForm.paymentMethod === "Airtel Money" ? account.type === "Mobile Money" && String(account.provider || "").toLowerCase().includes("airtel") : false).map(account => (
                            <option key={account.id} value={account.id}>{account.name}</option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>
                  <datalist id="purchase-shop-locations">
                    {shopLocations.map(location => <option key={location} value={location} />)}
                  </datalist>

                  <h4 style={{ marginTop: "24px", marginBottom: "12px" }}>Products Received</h4>
                  {purchaseItems.map((item, index) => (
                    <div key={index} className="form-grid" style={{ alignItems: "end", background: "#f8fafc", padding: "12px", borderRadius: "8px", marginBottom: "12px" }}>
                      <label>Product Name *
                        <input list="purchase-product-list" value={item.productName} onChange={e => updatePurchaseItem(index, "productName", e.target.value)} placeholder="Type or select a product" required />
                      </label>
                      <label>Quantity *<input type="number" min="1" step="1" value={item.quantity} onChange={e => updatePurchaseItem(index, "quantity", e.target.value)} required /></label>
                      <label>Buying Price (UGX) *<input type="number" min="1" step="1" value={item.buyingPrice} onChange={e => updatePurchaseItem(index, "buyingPrice", e.target.value)} required /></label>
                      <label>Selling Price (UGX) *<input type="number" min="1" step="1" value={item.sellingPrice} onChange={e => updatePurchaseItem(index, "sellingPrice", e.target.value)} required /></label>
                      <button type="button" className="delete-button" onClick={() => removePurchaseItem(index)}><Trash2 size={18} /></button>
                    </div>
                  ))}
                  <datalist id="purchase-product-list">
                    {products.map(p => <option key={p.id} value={p.name} />)}
                  </datalist>
                  <button type="button" className="secondary-button" onClick={addPurchaseItem} style={{ marginBottom: "16px" }}><Plus size={16} /> Add Another Product</button>

                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "16px", paddingTop: "16px", borderTop: "1px solid #e2e8f0" }}>
                    <h4>Total Purchase Cost: {money(purchaseTotal)}</h4>
                    <button type="submit" className="primary-button"><Package size={18} /> Save Stock Delivery</button>
                  </div>
                </form>
              </div>
              <div className="table-card" style={{ marginTop: "24px" }}>
                <h3>Stock Purchase History</h3>
                <div className="table-scroll">
                  <table>
                    <thead><tr><th>Date</th><th>Supplier</th><th>Product</th><th>Shop</th><th>Qty</th><th>Buying Price</th><th>Total Cost</th><th>Action</th></tr></thead>
                    <tbody>
                      {stockPurchases.map(p => (
                        <tr key={p.id}>
                          <td>{p.purchaseDate}</td><td>{p.supplierName}</td><td>{p.productName}</td><td>{p.location || "Main Shop"}</td><td>{p.quantity}</td><td>{money(p.buyingPrice)}</td><td><strong>{money(p.total)}</strong></td>
                          <td><button className="delete-button" onClick={() => deleteStockPurchase(p.id)}><Trash2 size={17} /></button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {stockPurchases.length === 0 && <p>No stock deliveries recorded yet.</p>}
                </div>
              </div>
            </>
          )}

          {/* INVENTORY */}
          {activePage === "Inventory" && (
            <>
              <h2>Inventory Overview</h2><p className="muted">See the stock held at each shop. Transfers reduce the sending shop and increase the receiving shop automatically.</p>
              <div className="cards">
                <div className="card"><p>Total Stock Across All Shops</p><h2>{totalUnits}</h2><small>Combined business inventory</small></div>
                <div className="card"><p>Products In Stock</p><h2 style={{ color: "#16a34a" }}>{inStockProducts.length}</h2><small>More than 5 units remaining</small></div>
                <div className="card"><p>Low Stock</p><h2 style={{ color: "#d97706" }}>{lowStockProducts.length}</h2><small>Only 1–5 units remaining</small></div>
                <div className="card"><p>Out of Stock</p><h2 style={{ color: "#dc2626" }}>{outOfStockProducts.length}</h2><small>Products with zero remaining</small></div>
              </div>
              <div className="table-card">
                <div className="table-heading">
                  <div><h3>Stock by Shop</h3><p className="muted">Each shop has its own quantity. The total is the combined stock across all locations.</p></div>
                  <button className="refresh-button" onClick={() => loadData()}><RefreshCw size={16} /> Refresh</button>
                </div>
                <div style={{ display: "flex", gap: "12px", flexWrap: "wrap", margin: "16px 0" }}>
                  <input type="search" placeholder="Search product, category or code..." value={stockSearch} onChange={e => setStockSearch(e.target.value)} style={{ flex: "1 1 240px", minWidth: 0, padding: "12px", border: "1px solid #d1d5db", borderRadius: "8px" }} />
                  <select value={stockFilter} onChange={e => setStockFilter(e.target.value)} style={{ flex: "0 1 190px", padding: "12px", border: "1px solid #d1d5db", borderRadius: "8px" }}>
                    <option value="All">All stock</option><option value="In Stock">In stock</option><option value="Low Stock">Low stock</option><option value="Out of Stock">Out of stock</option>
                  </select>
                </div>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Product</th>
                        <th>Size / Measurement</th>
                        <th>Category</th>
                        <th>Total Stock</th>
                        <th>Main Shop</th>
                        <th>Stock Status</th>
                        <th>Actual FIFO Stock Value</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredStockProducts.map(p => {
                        const quantity = Number(p.quantity || 0);
                        const status = quantity <= 0 ? "Out of Stock" : quantity <= 5 ? "Low Stock" : "In Stock";
                        const statusStyle = status === "Out of Stock" ? { background: "#fee2e2", color: "#b91c1c" } : status === "Low Stock" ? { background: "#fef3c7", color: "#92400e" } : { background: "#dcfce7", color: "#166534" };
                        return (
                          <tr key={p.id}>
                            <td><strong>{p.name}</strong><small>{p.sku || "No product code"}</small>
                              {productVariants.filter(v => String(v.productId) === String(p.id)).map(v => (
                                <span key={v.id} style={{ display: "inline-block", margin: "4px 4px 0 0", padding: "3px 8px", borderRadius: 12, background: "#eef2ff", color: "#243b83", fontSize: 11, fontWeight: 600 }}>{v.name}: {getVariantStock(v.id)}</span>
                              ))}
                            </td>
                            <td>
                              {productVariants.filter(v => String(v.productId) === String(p.id)).length > 0
                                ? productVariants
                                    .filter(v => String(v.productId) === String(p.id))
                                    .map(v => (
                                      <div
                                        key={v.id}
                                        style={{
                                          display: "inline-block",
                                          margin: "3px 5px 3px 0",
                                          padding: "5px 9px",
                                          borderRadius: "8px",
                                          background: "#eef2ff",
                                          color: "#243b83",
                                          fontSize: "12px",
                                          fontWeight: 600
                                        }}
                                      >
                                        {v.name} — {getVariantStock(v.id)} units
                                      </div>
                                    ))
                                : <span className="muted">No sizes registered</span>
                              }
                            </td>
                            <td>{p.category || "Uncategorized"}</td>
                            <td><strong style={{ fontSize: "16px", color: quantity <= 0 ? "#dc2626" : "inherit" }}>{quantity}</strong></td>
                            <td><strong>{getShopStock(p.id, "Main Shop")}</strong></td>
                            <td><span style={{ ...statusStyle, display: "inline-block", padding: "5px 10px", borderRadius: "20px", fontSize: "11px", fontWeight: 700, whiteSpace: "nowrap" }}>{status}</span></td>
                            <td>{money(getProductStockValue(p.id))}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {filteredStockProducts.length === 0 && <p style={{ padding: "20px", textAlign: "center" }}>No products match your search or stock filter.</p>}
                </div>
              </div>
              <div className="table-card">
                <h3>Stock by Size</h3>
                <p className="muted">Stock for every size of every product, per shop.</p>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr><th>Product</th><th>Size / Measurement</th><th>Total</th><th>Main Shop</th><th>Stock Value</th></tr>
                    </thead>
                    <tbody>
                      {filteredStockProducts.flatMap(p => {
                        const sizes = productVariants.filter(v => String(v.productId) === String(p.id));
                        if (sizes.length === 0) return [];
                        return sizes.map(v => {
                          const total = getVariantStock(v.id);
                          const value = stockBatches.filter(b => String(b.variantId) === String(v.id)).reduce((sum, b) => sum + Number(b.quantityRemaining || 0) * Number(b.unitCost || 0), 0);
                          return (
                            <tr key={p.id + "-" + v.id}>
                              <td><strong>{p.name}</strong></td>
                              <td>{v.name}</td>
                              <td><strong style={{ color: total <= 0 ? "#dc2626" : "inherit" }}>{total}</strong></td>
                              <td><strong>{getVariantStock(v.id, "Main Shop")}</strong></td>
                              <td>{money(value)}</td>
                            </tr>
                          );
                        });
                      })}
                    </tbody>
                  </table>
                  {productVariants.length === 0 && <p>No product sizes registered yet. Add sizes when registering a product.</p>}
                </div>
              </div>
              <div className="table-card">
                <h3>FIFO Stock Batches</h3>
                <div className="table-scroll">
                  <table>
                    <thead><tr><th>Purchase date</th><th>Product</th><th>Size</th><th>Supplier</th><th>Shop</th><th>Stock age</th><th>Original quantity</th><th>Remaining quantity</th><th>Unit cost</th><th>Remaining value</th></tr></thead>
                    <tbody>
                      {stockBatches.slice().sort((a, b) => String(a.purchaseDate).localeCompare(String(b.purchaseDate)) || a.id - b.id).map(b => (
                        <tr key={b.id}>
                          <td>{b.purchaseDate}</td><td>{products.find(p => p.id === b.productId)?.name || "Product"}</td><td>{productVariants.find(v => String(v.id) === String(b.variantId))?.name || "—"}</td><td>{b.supplierName}</td><td>{b.location || "Main Shop"}</td><td><span className={getStockAgeStatus(b) === "New Stock" ? "profit" : "muted"}>{getStockAgeStatus(b)}</span></td><td>{b.quantityReceived}</td><td>{b.quantityRemaining}</td><td>{money(b.unitCost)}</td><td>{money(Number(b.quantityRemaining || 0) * Number(b.unitCost || 0))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {stockBatches.length === 0 && <p>No stock batches found.</p>}
                </div>
              </div>
              <div className="table-card" style={{ marginTop: "24px" }}>
                <h3>Stock Movement History</h3><p className="muted">This shows exactly why stock is reducing. Look at the "Type" column.</p>
                <div className="table-scroll">
                  <table>
                    <thead><tr><th>Date</th><th>Product</th><th>Type</th><th>Quantity Change</th><th>Shop</th></tr></thead>
                    <tbody>
                      {[...stockPurchases.map(p => ({ date: p.purchaseDate || p.createdAt, product: p.productName, type: "Stock In (Purchase)", qty: "+" + p.quantity, shop: p.location || "Main Shop" })),
                        ...sales.map(s => ({ date: s.createdAt, product: s.productName, type: "Sale (Sold)", qty: "-" + s.quantity, shop: s.location || "Main Shop" })),
                        ...stockTransfers.map(t => ({ date: t.transferDate, product: t.productName, type: "Transfer Out", qty: "-" + t.quantity, shop: t.fromLocation })),
                        ...stockTransfers.map(t => ({ date: t.transferDate, product: t.productName, type: "Transfer In", qty: "+" + t.quantity, shop: t.toLocation }))
                      ].sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 50).map((log, index) => (
                        <tr key={index}>
                          <td>{new Date(log.date).toLocaleDateString()}</td><td>{log.product}</td><td style={{ color: log.qty.startsWith("-") ? "#dc2626" : "#16a34a", fontWeight: "bold" }}>{log.type}</td><td style={{ color: log.qty.startsWith("-") ? "#dc2626" : "#16a34a", fontWeight: "bold" }}>{log.qty}</td><td>{log.shop}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {/* MOVE STOCK */}
          {activePage === "Move Stock" && (
            <>
              <div className="page-heading"><div><h2>Stock Transfers</h2><p className="muted">Move goods between your business locations. Stock decreases at the sending shop and increases at the receiving shop automatically.</p></div></div>
              <div className="form-card">
                <h3>Record a Stock Transfer</h3><p className="muted">Choose the product, sending shop, receiving shop and quantity. The system updates both shop balances and keeps a transfer record.</p>
                <form onSubmit={recordStockTransfer}>
                  <div className="form-grid">
                    <label>Select Product
                      <select required value={transferForm.productId} onChange={e => setTransferForm({ ...transferForm, productId: e.target.value })}>
                        <option value="">Choose a product</option>
                        {products.map(product => <option key={product.id} value={product.id}>{product.name}</option>)}
                      </select>
                    </label>
                    <label>Sending shop<input list="transfer-shop-locations" value={transferForm.fromLocation} onChange={e => setTransferForm({ ...transferForm, fromLocation: e.target.value })} placeholder="e.g. Main Shop" required /></label>
                    <label>Receiving shop<input list="transfer-shop-locations" value={transferForm.toLocation} onChange={e => setTransferForm({ ...transferForm, toLocation: e.target.value })} placeholder="e.g. Second Shop" required /></label>
                    <label>Quantity<input type="number" min="1" step="1" required value={transferForm.quantity} onChange={e => setTransferForm({ ...transferForm, quantity: e.target.value })} placeholder="Enter quantity" /></label>
                    <label>Available at sending shop<input value={transferForm.productId ? getShopStock(Number(transferForm.productId), transferForm.fromLocation || "Main Shop") : "Select a product"} readOnly /></label>
                    <label>Transfer Date<input type="date" required value={transferForm.transferDate} onChange={e => setTransferForm({ ...transferForm, transferDate: e.target.value })} /></label>
                  </div>
                  <datalist id="transfer-shop-locations">
                    {shopLocations.map(location => <option key={location} value={location} />)}
                  </datalist>
                  <button type="submit" className="primary-button"><ArrowLeftRight size={17} /> Transfer Stock</button>
                </form>
              </div>
              <div className="table-card">
                <h3>Stock Transfer History</h3>
                <div className="table-scroll">
                  <table>
                    <thead><tr><th>Date</th><th>Product</th><th>Sending shop</th><th>Receiving shop</th><th>Quantity</th></tr></thead>
                    <tbody>
                      {stockTransfers.map(transfer => (
                        <tr key={transfer.id}>
                          <td>{transfer.transferDate}</td><td>{transfer.productName}</td><td>{transfer.fromLocation}</td><td>{transfer.toLocation}</td><td>{transfer.quantity}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {stockTransfers.length === 0 && <p>No stock transfers recorded yet.</p>}
                </div>
              </div>
            </>
          )}

          {/* CUSTOMERS */}
          {activePage === "Customers" && (
            <>
              <h2>Customers</h2>
              <p className="muted">Your registered customers and their contact details.</p>
              <div className="table-card">
                <h3>Customer List</h3>
                <div className="table-scroll">
                  <table>
                    <thead><tr><th>Name</th><th>Phone</th><th>Date Registered</th></tr></thead>
                    <tbody>
                      {customers.map(customer => (
                        <tr key={customer.id}>
                          <td>{customer.name}</td>
                          <td>{customer.phone || "—"}</td>
                          <td>{String(customer.createdAt || "").slice(0, 10)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {customers.length === 0 && <p>No customers registered yet.</p>}
                </div>
              </div>
            </>
          )}

          {/* CREDITORS */}
          {activePage === "Creditors" && (
            <>
              <h2>Creditors</h2>
              <p className="muted">Customers who owe money on Credit Sales or Layaways.</p>
              <div className="cards">
                <div className="card"><p>Total Owed to You</p><h2 className="debt">{money(totalOutstanding)}</h2></div>
                <div className="card"><p>Outstanding Transactions</p><h2>{outstandingSales.length}</h2></div>
              </div>
              <div className="table-card">
                <h3>Outstanding Balances</h3>
                <div className="table-scroll">
                  <table>
                    <thead><tr><th>Date</th><th>Customer</th><th>Product</th><th>Total</th><th>Paid</th><th>Balance Due</th><th>Status</th></tr></thead>
                    <tbody>
                      {outstandingSales.map(sale => (
                        <tr key={sale.id}>
                          <td>{String(sale.createdAt || "").slice(0, 10)}</td>
                          <td>{sale.customerName}</td>
                          <td>{sale.productName} {sale.productSize ? `(${sale.productSize})` : ""}</td>
                          <td>{money(sale.total)}</td>
                          <td className="profit">{money(sale.amountPaid)}</td>
                          <td className="debt"><strong>{money(sale.balance)}</strong></td>
                          <td>{sale.paymentStatus}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {outstandingSales.length === 0 && <p>No outstanding debts. Great job!</p>}
                </div>
              </div>
            </>
          )}

          {/* PAYMENTS */}
          {activePage === "Payments" && (
            <>
              <h2>Customer Payments</h2>
              <p className="muted">Record installments and clear customer balances.</p>

              <div className="form-card">
                <h3>Record a Payment</h3>
                <form onSubmit={recordPayment}>
                  <div className="form-grid">
                    <label>Select Customer Transaction *
                      <select value={paymentForm.saleId} onChange={e => setPaymentForm({ ...paymentForm, saleId: e.target.value })} required>
                        <option value="">Choose an unpaid transaction</option>
                        {outstandingSales.map(sale => (
                          <option key={sale.id} value={sale.id}>
                            {sale.customerName} — {sale.productName} (Bal: {money(sale.balance)})
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>Amount Paying (UGX) *
                      <input type="number" min="1" step="1" max={selectedPaymentSale?.balance || ""} value={paymentForm.amount} onChange={e => setPaymentForm({ ...paymentForm, amount: e.target.value })} required />
                    </label>
                    <label>Payment Method *
                      <select value={paymentForm.paymentMethod} onChange={e => setPaymentForm({ ...paymentForm, paymentMethod: e.target.value, financialAccountId: "" })} required>
                        <option>Cash</option>
                        <option>MTN Mobile Money</option>
                        <option>Airtel Money</option>
                      </select>
                    </label>
                    <label>Receive into Account *
                      <select value={paymentForm.financialAccountId} onChange={e => setPaymentForm({ ...paymentForm, financialAccountId: e.target.value })} required>
                        <option value="">Choose account</option>
                        {financialAccounts.filter(account =>
                          paymentForm.paymentMethod === "Cash" ? account.type === "Cash" : paymentForm.paymentMethod === "MTN Mobile Money" ? account.type === "Mobile Money" && String(account.provider || "").toLowerCase().includes("mtn") : account.type === "Mobile Money" && String(account.provider || "").toLowerCase().includes("airtel")
                        ).map(account => (
                          <option key={account.id} value={account.id}>{account.name}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <button type="submit" className="primary-button" disabled={!selectedPaymentSale}>Save Payment</button>
                </form>
              </div>

              <div className="table-card" style={{ marginTop: "24px" }}>
                <h3>Payment History</h3>
                <div className="table-scroll">
                  <table>
                    <thead><tr><th>Date</th><th>Receipt</th><th>Customer</th><th>Amount</th><th>Method</th><th>Type</th></tr></thead>
                    <tbody>
                      {payments.map(payment => (
                        <tr key={payment.id}>
                          <td>{String(payment.createdAt || "").slice(0, 10)}</td>
                          <td>{payment.receiptNumber}</td>
                          <td>{payment.customerName}</td>
                          <td className="profit">{money(payment.amount)}</td>
                          <td>{payment.paymentMethod}</td>
                          <td>{payment.paymentType}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {payments.length === 0 && <p>No payments recorded yet.</p>}
                </div>
              </div>
            </>
          )}

          {/* RECEIPTS */}
          {activePage === "Receipts" && (
            <>
              <h2>Receipts</h2>
              <p className="muted">View, print and confirm collection for past sales.</p>

              {selectedReceipt && (
                <div className="table-card">
                  <div style={{ display: "flex", gap: 12, marginBottom: 12, flexWrap: "wrap" }}>
                    <select value={receiptWidth} onChange={e => setReceiptWidth(e.target.value)}>
                      <option value="thermal-80">80mm thermal</option>
                      <option value="thermal-58">58mm thermal</option>
                      <option value="a4">A4</option>
                    </select>
                    <button className="primary-button" onClick={printReceipt}><Printer size={17} /> Print</button>
                    <button className="secondary-button" onClick={() => setSelectedReceipt(null)}><X size={17} /> Close</button>
                  </div>
                  <div id="receipt-print" className={`receipt ${receiptWidth}`} style={{ maxWidth: receiptWidth === "a4" ? 700 : receiptWidth === "thermal-58" ? 220 : 300, margin: "0 auto", fontFamily: "monospace", fontSize: 13 }}>
                    <h3 style={{ textAlign: "center" }}>SmartBiz</h3>
                    <p style={{ textAlign: "center" }}>{selectedReceipt.location || "Main Shop"}</p>
                    <p>Receipt: {selectedReceipt.receiptNumber}</p>
                    <p>Date: {String(selectedReceipt.createdAt || "").slice(0, 10)}</p>
                    <p>Customer: {selectedReceipt.customerName || "Walk-in Customer"}</p>
                    <hr />
                    <p>{selectedReceipt.productName}{selectedReceipt.productSize ? ` (${selectedReceipt.productSize})` : ""}</p>
                    <p>{selectedReceipt.quantity} × {money(selectedReceipt.sellingPrice)}</p>
                    <p><strong>Total: {money(selectedReceipt.total)}</strong></p>
                    <p>Paid: {money(selectedReceipt.amountPaid)}</p>
                    <p>Balance: {money(selectedReceipt.balance)}</p>
                    {selectedReceiptPayments.length > 0 && (
                      <>
                        <hr />
                        {selectedReceiptPayments.map(p => (
                          <p key={p.id}>{String(p.createdAt).slice(0, 10)} — {money(p.amount)} ({p.paymentMethod})</p>
                        ))}
                      </>
                    )}
                    <hr />
                    <p style={{ textAlign: "center" }}>Thank you for your business!</p>
                  </div>
                </div>
              )}

              <div className="table-card" style={{ marginTop: 24 }}>
                <div className="table-scroll">
                  <table>
                    <thead><tr><th>Date</th><th>Receipt</th><th>Customer</th><th>Total</th><th>Balance</th><th>Status</th><th>Action</th></tr></thead>
                    <tbody>
                      {sales.map(sale => (
                        <tr key={sale.id}>
                          <td>{String(sale.createdAt || "").slice(0, 10)}</td>
                          <td>{sale.receiptNumber}</td>
                          <td>{sale.customerName}</td>
                          <td>{money(sale.total)}</td>
                          <td>{money(sale.balance)}</td>
                          <td>{sale.fulfillmentStatus || sale.paymentStatus}</td>
                          <td>
                            <button className="secondary-button" onClick={() => setSelectedReceipt(sale)}><Eye size={16} /> View</button>
                            {sale.saleType === "Layaway" && sale.fulfillmentStatus === "Ready for collection" && (
                              <button className="primary-button" onClick={() => markCollected(sale)}><CheckCircle size={16} /> Mark collected</button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {sales.length === 0 && <p>No receipts yet.</p>}
                </div>
              </div>
            </>
          )}

          {/* BANKING */}
          {activePage === "Banking" && (
            <>
              <h2>Banking</h2>
              <p className="muted">Record money moving in and out of your bank accounts.</p>

              <div className="form-card">
                <h3>Record Bank Transaction</h3>
                <form onSubmit={recordBankTransaction}>
                  <div className="form-grid">
                    <label>Transaction Type *
                      <select value={bankForm.transactionType} onChange={e => setBankForm({ ...bankForm, transactionType: e.target.value })}>
                        <option value="Deposit">Deposit (Money In)</option>
                        <option value="Withdrawal">Withdrawal (Money Out)</option>
                      </select>
                    </label>
                    <label>Bank Account Name *
                      <input list="bank-accounts" value={bankForm.accountName} onChange={e => setBankForm({ ...bankForm, accountName: e.target.value })} required />
                    </label>
                    <datalist id="bank-accounts">
                      {financialAccounts.filter(a => a.type === "Bank").map(a => <option key={a.id} value={a.name} />)}
                    </datalist>
                    <label>Amount (UGX) *
                      <input type="number" min="1" step="1" value={bankForm.amount} onChange={e => setBankForm({ ...bankForm, amount: e.target.value })} required />
                    </label>
                    <label>Date *
                      <input type="date" value={bankForm.transactionDate} onChange={e => setBankForm({ ...bankForm, transactionDate: e.target.value })} required />
                    </label>
                    <label>Description<input value={bankForm.description} onChange={e => setBankForm({ ...bankForm, description: e.target.value })} placeholder="e.g. Supplier payment" /></label>
                  </div>
                  <button type="submit" className="primary-button">Save Bank Transaction</button>
                </form>
              </div>

              <div className="cards" style={{ marginTop: "24px" }}>
                <div className="card"><p>Total Deposits</p><h2 className="profit">{money(totalDeposits)}</h2></div>
                <div className="card"><p>Total Withdrawals</p><h2 className="debt">{money(totalWithdrawals)}</h2></div>
                <div className="card"><p>Bank Balance</p><h2>{money(totalBankBalance)}</h2></div>
              </div>

              <div className="table-card" style={{ marginTop: "24px" }}>
                <h3>Bank Transaction History</h3>
                <div className="table-scroll">
                  <table>
                    <thead><tr><th>Date</th><th>Account</th><th>Type</th><th>Description</th><th>Amount</th><th>Action</th></tr></thead>
                    <tbody>
                      {bankTransactions.map(t => (
                        <tr key={t.id}>
                          <td>{t.transactionDate}</td><td>{t.accountName}</td><td>{t.transactionType}</td><td>{t.description || "—"}</td>
                          <td className={t.transactionType === "Deposit" ? "profit" : "debt"}><strong>{money(t.amount)}</strong></td>
                          <td><button className="delete-button" onClick={() => deleteBankTransaction(t.id)}><Trash2 size={17} /></button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {bankTransactions.length === 0 && <p>No bank transactions recorded yet.</p>}
                </div>
              </div>
            </>
          )}

          {/* FINANCIAL MANAGEMENT */}
          {activePage === "Financial Management" && (
            <>
              <h2>Financial Management</h2>
              <p className="muted">Create and manage your Cash, Bank, and Mobile Money accounts.</p>

              <div className="form-card">
                <h3>Create Financial Account</h3>
                <form onSubmit={addFinancialAccount}>
                  <div className="form-grid">
                    <label>Account Name *<input value={accountForm.name} onChange={e => setAccountForm({ ...accountForm, name: e.target.value })} placeholder="e.g. Stanbic Bank or MTN MoMo" required /></label>
                    <label>Account Type *
                      <select value={accountForm.type} onChange={e => setAccountForm({ ...accountForm, type: e.target.value })}>
                        <option value="Cash">Cash</option>
                        <option value="Bank">Bank</option>
                        <option value="Mobile Money">Mobile Money</option>
                      </select>
                    </label>
                    {accountForm.type === "Mobile Money" && (
                      <label>Provider
                        <select value={accountForm.provider} onChange={e => setAccountForm({ ...accountForm, provider: e.target.value })}>
                          <option value="">Select provider</option>
                          <option value="MTN">MTN</option>
                          <option value="Airtel">Airtel</option>
                        </select>
                      </label>
                    )}
                    <label>Opening Balance (UGX)<input type="number" min="0" step="1" value={accountForm.openingBalance} onChange={e => setAccountForm({ ...accountForm, openingBalance: e.target.value })} required /></label>
                  </div>
                  <button type="submit" className="primary-button">Create Account</button>
                </form>
              </div>

              <div className="table-card" style={{ marginTop: "24px" }}>
                <h3>Your Accounts</h3>
                <div className="table-scroll">
                  <table>
                    <thead><tr><th>Name</th><th>Type</th><th>Provider</th><th>Balance</th></tr></thead>
                    <tbody>
                      {financialAccounts.map(a => (
                        <tr key={a.id}>
                          <td><strong>{a.name}</strong></td><td>{a.type}</td><td>{a.provider || "—"}</td><td><strong>{money(getAccountBalance(a.id))}</strong></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {financialAccounts.length === 0 && <p>No accounts created yet.</p>}
                </div>
              </div>
            </>
          )}

          {/* DAILY SALES */}
          {activePage === "Daily Sales" && (
            <>
              <h2>Daily Cashbook</h2>
              <p className="muted">Reconcile your cash at the end of every day.</p>

              <div className="form-card">
                <div className="form-grid">
                  <label>Date
                    <input type="date" value={dailyBalanceDate} onChange={e => setDailyBalanceDate(e.target.value)} />
                  </label>
                  <label>Opening Cash (UGX)
                    <input type="number" min="0" value={dailyOpeningCashInput} onChange={e => setDailyOpeningCashInput(e.target.value)} />
                  </label>
                </div>

                <div className="sale-summary" style={{ marginTop: "20px", background: "#f8fafc", padding: "20px", borderRadius: "8px" }}>
                  <div><span>Sales Value (Total)</span><strong>{money(dailySalesValue)}</strong></div>
                  <div><span>Cash Received</span><strong>{money(dailyCashReceived)}</strong></div>
                  <div><span>Cash Expenses</span><strong className="debt">{money(dailyCashExpenses)}</strong></div>
                  <div><span>Cash Stock Purchases</span><strong className="debt">{money(dailyCashPurchases)}</strong></div>
                  <div><span>Bank Deposits</span><strong>{money(dailyDeposits)}</strong></div>
                  <div><span>Bank Withdrawals</span><strong>{money(dailyWithdrawals)}</strong></div>
                  <hr style={{ margin: "10px 0", border: "0", borderTop: "1px solid #cbd5e1" }} />
                  <div style={{ fontSize: "1.2em" }}><span><strong>Closing Cash in Hand</strong></span><strong>{money(dailyClosingCash)}</strong></div>
                </div>

                <button type="button" className="primary-button" onClick={saveDailyCashbook} style={{ marginTop: "20px" }}>
                  <CheckCircle size={18} /> Save Daily Cashbook
                </button>
              </div>

              <div className="table-card" style={{ marginTop: "24px" }}>
                <h3>Saved Daily Balances</h3>
                <div className="table-scroll">
                  <table>
                    <thead><tr><th>Date</th><th>Opening Cash</th><th>Sales</th><th>Cash Received</th><th>Expenses</th><th>Closing Cash</th></tr></thead>
                    <tbody>
                      {dailyBalances.map(b => (
                        <tr key={b.id}>
                          <td>{b.balanceDate}</td><td>{money(b.openingCash)}</td><td>{money(b.salesValue)}</td><td>{money(b.cashReceived)}</td><td>{money(b.cashExpenses)}</td><td><strong className="profit">{money(b.closingCash)}</strong></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {/* REPORTS */}
          {activePage === "Reports" && (
            <>
              <div className="page-heading">
                <div><h2>Business Reports</h2><p className="muted">Analyze your business performance.</p></div>
                <select value={reportPeriod} onChange={e => setReportPeriod(e.target.value)} style={{ padding: "10px", borderRadius: "8px", border: "1px solid #ccc" }}>
                  <option value="today">Today</option>
                  <option value="week">This Week</option>
                  <option value="month">This Month</option>
                  <option value="year">This Year</option>
                  <option value="all">All Time</option>
                </select>
              </div>

              <div className="cards">
                <div className="card"><p>Total Sales</p><h2>{money(reportSalesTotal)}</h2></div>
                <div className="card"><p>Money Received</p><h2 className="profit">{money(reportReceived)}</h2></div>
                <div className="card"><p>Gross Profit</p><h2 className="profit">{money(reportGrossProfit)}</h2></div>
                <div className="card"><p>Expenses</p><h2 className="debt">{money(reportExpenseTotal)}</h2></div>
                <div className="card"><p>Net Profit</p><h2 className={reportNetProfit >= 0 ? "profit" : "debt"}>{money(reportNetProfit)}</h2></div>
                <div className="card"><p>Stock Purchased</p><h2>{money(reportPurchaseTotal)}</h2></div>
              </div>

              <div className="cards">
                <div className="card"><p>Stock In (Units)</p><h2>{reportStockInUnits}</h2></div>
                <div className="card"><p>Stock Sold (Units)</p><h2>{reportStockSoldUnits}</h2></div>
                <div className="card"><p>Total Outstanding Debt</p><h2 className="debt">{money(reportOutstanding)}</h2></div>
              </div>

              <div className="table-card" style={{ marginTop: "24px" }}>
                <h3>Best Selling Products</h3>
                <div className="table-scroll">
                  <table>
                    <thead><tr><th>Product Name</th><th>Quantity Sold</th><th>Total Revenue</th></tr></thead>
                    <tbody>
                      {reportBestSellers.map((p, i) => (
                        <tr key={i}>
                          <td><strong>{p.name}</strong></td><td>{p.quantity}</td><td>{money(p.total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {reportBestSellers.length === 0 && <p>No sales in this period.</p>}
                </div>
              </div>

              <div className="table-card" style={{ marginTop: "24px" }}>
                <h3>Payment Methods Breakdown</h3>
                <div className="table-scroll">
                  <table>
                    <thead><tr><th>Method</th><th>Amount Received</th></tr></thead>
                    <tbody>
                      {reportPaymentMethods.map((m, i) => (
                        <tr key={i}>
                          <td>{m.method}</td><td className="profit">{money(m.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {reportPaymentMethods.length === 0 && <p>No payments received in this period.</p>}
                </div>
              </div>
            </>
          )}

          {/* SETTINGS */}
          {activePage === "Settings" && (
            <>
              <h2>Settings</h2>
              <p className="muted">Manage your system preferences and data.</p>

              <div className="table-card">
                <h3>System Information</h3>
                <p><strong>App Version:</strong> 1.0.0</p>
                <p><strong>Cloud Sync Status:</strong> {cloudStatus === "online" ? "Connected" : cloudStatus === "offline" ? "Offline" : "Checking..."}</p>
                <p><strong>Signed in as:</strong> {session?.user?.email || "—"}</p>
                <p><strong>Products:</strong> {products.length} &nbsp;|&nbsp; <strong>Sales:</strong> {sales.length} &nbsp;|&nbsp; <strong>Customers:</strong> {customers.length}</p>
                <div style={{ display: "flex", gap: "12px", marginTop: "16px", flexWrap: "wrap" }}>
                  <button type="button" className="primary-button" onClick={syncNow}><RefreshCw size={17} /> Sync Now</button>
                  <button type="button" className="secondary-button" onClick={() => supabase.auth.signOut()}>Sign Out</button>
                </div>
              </div>

              <div className="table-card" style={{ marginTop: "24px", borderColor: "#fca5a5" }}>
                <h3 style={{ color: "#dc2626" }}>Danger Zone</h3>
                <p className="muted">Actions here are permanent and cannot be undone.</p>
                {cloudStatus !== "online" && (
                  <p className="error-message">You are offline. Resetting needs an internet connection to verify the owner.</p>
                )}

                <div style={{ display: "flex", gap: "12px", marginTop: "16px", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="primary-button"
                    style={{ background: "#dc2626", borderColor: "#dc2626" }}
                    onClick={() => {
                      setPendingReset(true);
                      setResetEmail(session?.user?.email || "");
                      setResetPassword("");
                      setError("");
                      setSuccess("");
                    }}
                  >
                    <RefreshCw size={18} /> Reset App (Clear Local Data)
                  </button>
                </div>

                {pendingReset && (
                  <div style={{ marginTop: "24px", padding: "20px", background: "#fef2f2", borderRadius: "8px", border: "1px solid #fecaca" }}>
                    <h4 style={{ color: "#b91c1c", marginBottom: "12px" }}>Verify Owner to Reset</h4>
                    <p className="muted" style={{ marginBottom: "16px" }}>Enter the owner password to confirm. You will stay signed in.</p>
                    <form onSubmit={confirmResetApp}>
                      <div className="form-grid">
                        <label>
                          Owner Email
                          <input type="email" value={resetEmail} onChange={e => setResetEmail(e.target.value)} required />
                        </label>
                        <label>
                          Owner Password
                          <input type="password" value={resetPassword} onChange={e => setResetPassword(e.target.value)} required />
                        </label>
                      </div>
                      <div className="form-actions" style={{ marginTop: "16px" }}>
                        <button type="button" className="secondary-button" onClick={() => setPendingReset(false)} disabled={resetBusy}>Cancel</button>
                        <button type="submit" className="primary-button" style={{ background: "#dc2626", borderColor: "#dc2626" }} disabled={resetBusy}>
                          {resetBusy ? "Verifying & Resetting..." : "Confirm Reset"}
                        </button>
                      </div>
                    </form>
                  </div>
                )}

                <p className="muted" style={{ marginTop: "12px", fontSize: "13px" }}>
                  <strong>Note:</strong> This only clears data on this device. It does not delete your cloud backups.
                </p>
              </div>
            </>
          )}
        </section>
      </main>
    </div>
  );
}

export default App;





