import { useEffect, useState } from "react";
import {
  LayoutDashboard, ShoppingCart, Package, Wallet, Landmark,
  Users, Receipt, ChartNoAxesCombined, Settings, Plus, Trash2,
  RefreshCw, Printer, Eye, X, CreditCard, CheckCircle, ArrowLeftRight
} from "lucide-react";

import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  PieChart,
  Pie
} from "recharts";

import { db, deleteWithSync, deleteProductAndStockWithSync } from "./db";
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

const today = () => new Date().toISOString().slice(0, 10);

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


function getDisplayProductName(product) {
  if (!product) return "";
  return String(product.name || "");
}

function App() {
  const [showReportGraphs, setShowReportGraphs] = useState(false);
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
      .catch((sessionError) => {
        console.error("SmartBiz session check failed:", sessionError);
      })
      .finally(() => {
        if (active) setAuthChecked(true);
      });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (session) loadData();
  }, [session]);
  const [activePage, setActivePage] = useState("Dashboard");
  const [hasEntered, setHasEntered] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [reportPeriod, setReportPeriod] = useState('month');
  const [cloudStatus, setCloudStatus] = useState("checking");

  useEffect(() => {
    let active = true;

    const checkCloudConnection = async () => {
      if (!navigator.onLine) {
        if (active) setCloudStatus("offline");
        return;
      }

      try {
        const response = await fetch(`${supabaseUrl}/auth/v1/health`, {
          method: "GET",
          headers: { apikey: supabaseKey }
        });

        if (!response.ok) throw new Error("Cloud health check failed");
        if (active) setCloudStatus("online");
      } catch {
        if (active) setCloudStatus("offline");
      }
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
  const [salesHistoryView, setSalesHistoryView] = useState("today");
  const [salesHistoryDate, setSalesHistoryDate] = useState(today());
  const [salesHistoryMonth, setSalesHistoryMonth] = useState(today().slice(0, 7));
  const [salesHistorySearch, setSalesHistorySearch] = useState("");
  const [salesHistoryPage, setSalesHistoryPage] = useState(1);
  const [customers, setCustomers] = useState([]);
  const [payments, setPayments] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [bankTransactions, setBankTransactions] = useState([]);
  const [stockPurchases, setStockPurchases] = useState([]);
  const [stockBatches, setStockBatches] = useState([]);
  const [productVariants, setProductVariants] = useState([]);
  const [variantRows, setVariantRows] = useState([{ name: "", quantity: "" }]);
  const [stockTransfers, setStockTransfers] = useState([]);
  const [stockReportMode, setStockReportMode] = useState("daily");
  const [stockReportDate, setStockReportDate] = useState(today());
  const [stockReportMonth, setStockReportMonth] = useState(today().slice(0, 7));
  const [stockReportProduct, setStockReportProduct] = useState("all");
  const [stockReportLocation, setStockReportLocation] = useState("Main Shop");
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
  const [pendingRestoreId, setPendingRestoreId] = useState(null);
  const [pendingPermanentDeleteId, setPendingPermanentDeleteId] = useState(null);
  const [pendingDeleteExpenseId, setPendingDeleteExpenseId] = useState(null);
  const [deleteEmail, setDeleteEmail] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [form, setForm] = useState({
    name: "", category: "", sku: "",
    buyingPrice: "", sellingPrice: "", quantity: ""
  });

  const [saleForm, setSaleForm] = useState(emptySale);
  const [saleProductSearch, setSaleProductSearch] = useState("");
  const [expenseForm, setExpenseForm] = useState(emptyExpense);
  const [bankForm, setBankForm] = useState(emptyBank);

  const [accountForm, setAccountForm] = useState({
    name: "",
    type: "Cash",
    provider: "",
    openingBalance: "0"
  });
  const [purchaseForm, setPurchaseForm] = useState(emptyPurchase);
  const [purchaseItems, setPurchaseItems] = useState([{ productId: "", productName: "", variantId: "", quantity: "", buyingPrice: "", sellingPrice: "" }]);

  const [paymentForm, setPaymentForm] = useState({
    saleId: "", amount: "", paymentMethod: "Cash", financialAccountId: ""
  });
  const [transferForm, setTransferForm] = useState(() => ({
    productId: "",
    quantity: "",
    fromLocation: "Main Shop",
    toLocation: "Second Shop",
    transferDate: new Date().toISOString().slice(0, 10)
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

  // FIFO: create opening batches only for products without batches.
  async function migrateExistingStock() {
    await db.transaction(
      "rw", db.products, db.stockPurchases, db.stockBatches, db.productVariants,
      async () => {
        const allProducts = await db.products.toArray();

        for (const product of allProducts) {
          const existing = await db.stockBatches
            .where("productId").equals(product.id).toArray();

          if (existing.length > 0) continue;

          const purchases = await db.stockPurchases
            .where("productId").equals(product.id).toArray();

          const purchasedQuantity = purchases.reduce(
            (sum, p) => sum + Number(p.quantity || 0), 0
          );

          const openingQuantity = Math.max(
            0, Number(product.quantity || 0) - purchasedQuantity
          );

          if (openingQuantity > 0) {
            const openingCost = Number(product.buyingPrice || 0);
            const variants = await db.productVariants
              .where("productId").equals(product.id).toArray();

            if (variants.length > 0) {
              // Preserve each registered size separately; never create a generic
              // batch that could be mistaken for any mattress size.
              for (const variant of variants) {
                const variantPurchases = purchases
                  .filter(purchase => String(purchase.variantId) === String(variant.id))
                  .reduce((sum, purchase) => sum + Number(purchase.quantity || 0), 0);
                const variantQuantity = Math.max(0, Number(variant.quantity || 0) - variantPurchases);
                if (variantQuantity <= 0) continue;
                await db.stockBatches.add({
                  productId: product.id,
                  variantId: variant.id,
                  productSize: variant.name || "",
                  purchaseId: null,
                  supplierName: "Opening stock",
                  quantityReceived: variantQuantity,
                  quantityRemaining: variantQuantity,
                  unitCost: openingCost,
                  purchaseDate: "2000-01-01",
                  createdAt: new Date().toISOString(),
                  receivedAt: "2000-01-01T00:00:00.000Z",
                  location: "Main Shop",
                  batchType: "Opening stock"
                });
              }
            } else {
              await db.stockBatches.add({
                productId: product.id,
                purchaseId: null,
                supplierName: "Opening stock",
                quantityReceived: openingQuantity,
                quantityRemaining: openingQuantity,
                unitCost: openingCost,
                purchaseDate: "2000-01-01",
                createdAt: new Date().toISOString(),
                receivedAt: "2000-01-01T00:00:00.000Z",
                location: "Main Shop",
                batchType: "Opening stock"
              });
            }
          }

          for (const purchase of purchases) {
            await db.stockBatches.add({
              productId: product.id,
              variantId: purchase.variantId || null,
              productSize: purchase.productSize || "",
              purchaseId: purchase.id,
              supplierName: purchase.supplierName || "Supplier",
              quantityReceived: Number(purchase.quantity || 0),
              quantityRemaining: Number(purchase.quantity || 0),
              unitCost: Number(purchase.buyingPrice || 0),
              purchaseDate: purchase.purchaseDate || today(),
              createdAt: purchase.createdAt || new Date().toISOString(),
              receivedAt: purchase.createdAt || (purchase.purchaseDate ? `${purchase.purchaseDate}T00:00:00.000Z` : "2000-01-01T00:00:00.000Z"),
              location: purchase.location || "Main Shop",
              batchType: "Stock purchase"
            });
          }
        }
      }
    );
  }

  // LOAD DATA - TWO-WAY SYNC WITH THE CLOUD, THEN SHOW LOCAL RECORDS
  async function loadData(options) {
    const silent = options?.silent === true;

    if (!silent) setLoading(true);
    if (!silent) setError("");

    let syncProblem = "";

    try {
      if (navigator.onLine) {
        // A sync problem must never stop the app from showing local records.
        try {
          const result = await syncLocalToCloud();
          console.log("SmartBiz sync completed:", result);

          if (result.warnings?.length) {
            syncProblem = result.warnings[0];
          }
        } catch (syncErr) {
          console.error("SmartBiz sync error:", syncErr);
          syncProblem = "Cloud sync problem: " + (syncErr?.message || syncErr);
        }
      } else {
        console.warn("Device is offline. Loading locally saved records.");
      }

      // Run stock migration only after cloud records have been restored.
      await migrateExistingStock();

      const [p, s, c, pay, ex, bank, purchases, batches, variants, accounts, transactions, transfers, daily] =
        await Promise.all([
          db.products.toArray(),
          db.sales.orderBy("createdAt").reverse().toArray(),
          db.customers.toArray(),
          db.payments.orderBy("createdAt").reverse().toArray(),
          db.expenses.orderBy("createdAt").reverse().toArray(),
          db.bankTransactions.orderBy("createdAt").reverse().toArray(),
          db.stockPurchases.orderBy("createdAt").reverse().toArray(),
          db.stockBatches.toArray(),
          db.productVariants.toArray(),
          db.financialAccounts.orderBy("createdAt").toArray(),
          db.financialTransactions.orderBy("createdAt").reverse().toArray(),
          db.stockTransfers.orderBy("createdAt").reverse().toArray(),
          db.dailyBalances.orderBy("balanceDate").reverse().toArray()
        ]);

      setProducts(p.filter(product => !product.deletedAt));
      setTrashedProducts(p.filter(product => Boolean(product.deletedAt)));
      setSales(s);
      setCustomers(c);
      setPayments(pay);
      setExpenses(ex);
      setBankTransactions(bank);
      setStockPurchases(purchases);
      setStockBatches(batches);
      setProductVariants(variants);
      setStockTransfers(transfers);
      setFinancialAccounts(accounts);
      setFinancialTransactions(transactions);
      setDailyBalances(daily);

      if (syncProblem) setError(syncProblem);
      else if (silent) setError("");

      console.log("SmartBiz dashboard records loaded:", {
        products: p.length,
        sales: s.length,
        customers: c.length,
        expenses: ex.length,
        payments: pay.length,
        bankTransactions: bank.length,
        stockPurchases: purchases.length
      });
    } catch (err) {
      console.error("SmartBiz loading error:", err);
      setError("Could not load business records: " + (err?.message || err));
    } finally {
      if (!silent) setLoading(false);
    }
  }

  // KEEP PHONE AND COMPUTER IN STEP: sync when the app is opened, when it
  // comes back to the screen, when the internet returns, and every minute.
  useEffect(() => {
    if (!session) return undefined;

    const refresh = () => {
      if (document.visibilityState === "visible" && navigator.onLine) {
        loadData({ silent: true });
      }
    };

    const interval = window.setInterval(refresh, 60000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("online", refresh);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("online", refresh);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  // FINANCIAL ACCOUNT SETUP
  async function addFinancialAccount(e) {
    e.preventDefault();
    setError("");
    setSuccess("");

    const name = accountForm.name.trim();
    const openingBalance = Number(accountForm.openingBalance);

    if (!name || !Number.isFinite(openingBalance) || openingBalance < 0) {
      return setError("Enter a valid account name and opening balance.");
    }

    if (financialAccounts.some(a =>
      a.name.trim().toLowerCase() === name.toLowerCase()
    )) {
      return setError("An account with this name already exists.");
    }

    try {
      const now = new Date().toISOString();

      await db.transaction(
        "rw",
        db.financialAccounts,
        db.financialTransactions,
        async () => {
          const accountId = await db.financialAccounts.add({
            name,
            type: accountForm.type,
            provider: accountForm.provider.trim(),
            createdAt: now
          });

          if (openingBalance > 0) {
            await db.financialTransactions.add({
              accountId,
              transactionType: "Opening Balance",
              category: "Opening balance",
              amount: openingBalance,
              description: "Initial account balance",
              transactionDate: today(),
              createdAt: now
            });
          }
        }
      );

      setAccountForm({
        name: "",
        type: "Cash",
        provider: "",
        openingBalance: "0"
      });

      setSuccess("Financial account created successfully.");
      await loadData();
    } catch (err) {
      setError("Could not create account: " + err.message);
    }
  }

  // QUICK CASH ACCOUNT CREATION FROM PAYMENTS
  async function createCashAccountFromPayments() {
    setError("");
    setSuccess("");

    try {
      const existing = financialAccounts.find(
        account => account.type === "Cash" &&
          account.name.trim().toLowerCase() === "cash in hand"
      );

      if (existing) {
        setPaymentForm(current => ({
          ...current,
          paymentMethod: "Cash",
          financialAccountId: String(existing.id)
        }));
        return;
      }

      const now = new Date().toISOString();

      const accountId = await db.financialAccounts.add({
        name: "Cash in Hand",
        type: "Cash",
        provider: "",
        createdAt: now
      });

      await loadData();

      setPaymentForm(current => ({
        ...current,
        paymentMethod: "Cash",
        financialAccountId: String(accountId)
      }));

      setSuccess("Cash in Hand account created and selected successfully.");
    } catch (err) {
      setError("Could not create Cash in Hand account: " + err.message);
    }
  }
  // PRODUCTS
  function updateField(e) {
    setForm({ ...form, [e.target.name]: e.target.value });
    setError("");
  }

    async function addProduct(e) {
    e.preventDefault();
    setError("");
    setSuccess("");

    const buying = parseFloat(form.buyingPrice);
    const selling = parseFloat(form.sellingPrice);

    const enteredVariants = variantRows.map(row => ({
      name: String(row.name || "").trim(),
      quantity: row.quantity === "" ? NaN : Number(row.quantity)
    }));

    const hasPartialVariant = enteredVariants.some(row =>
      (row.name && (!Number.isInteger(row.quantity) || row.quantity < 0)) ||
      (!row.name && row.quantity !== "" && !Number.isNaN(row.quantity))
    );

    const variants = enteredVariants.filter(row => row.name);
    const hasVariants = variants.length > 0;

    const quantity = hasVariants
      ? variants.reduce((sum, row) => sum + row.quantity, 0)
      : Number.parseInt(form.quantity, 10);

    if (!form.name.trim() || !Number.isFinite(buying) || buying <= 0 ||
        !Number.isFinite(selling) || selling <= 0 ||
        hasPartialVariant ||
        (hasVariants && variants.some(row =>
          !Number.isInteger(row.quantity) || row.quantity < 0
        )) ||
        (!hasVariants && (!Number.isInteger(quantity) || quantity < 0))) {
      setError("Enter a product name, valid buying price, selling price, and valid stock quantities for every size.");
      return;
    }

    try {
      if (editingProductId !== null) {
        await db.transaction("rw", db.products, db.productVariants, db.stockBatches, async () => {
          const now = new Date().toISOString();
          const product = await db.products.get(editingProductId);
          if (!product) throw new Error("Product not found. Refresh and try again.");

          const existingVariants = await db.productVariants
            .where("productId").equals(product.id).toArray();
          const existingNames = new Set(existingVariants.map(v => String(v.name || "").trim().toLowerCase()));
          const seenNewNames = new Set();

          for (const variant of variants) {
            const key = variant.name.toLowerCase();
            if (existingNames.has(key) || seenNewNames.has(key)) {
              throw new Error("The size / measurement '" + variant.name + "' is already registered for this product.");
            }
            seenNewNames.add(key);
          }

          // Reclassify existing un-sized stock into the sizes the owner enters.
          // This preserves total stock: only quantities beyond un-sized stock are added as new stock.
          const unassignedBatches = (await db.stockBatches
            .where("productId").equals(product.id).toArray())
            .filter(batch => !batch.variantId && !String(batch.productSize || batch.size || "").trim() && Number(batch.quantityRemaining || 0) > 0)
            .sort((a, b) => String(a.purchaseDate || "").localeCompare(String(b.purchaseDate || "")) || Number(a.id) - Number(b.id));

          let additionalStock = 0;
          await db.products.update(product.id, {
            name: form.name.trim(),
            category: form.category.trim(),
            sku: form.sku.trim(),
            buyingPrice: buying,
            sellingPrice: selling,
            updatedAt: now
          });

          for (const variant of variants) {
            const variantId = await db.productVariants.add({
              productId: product.id,
              name: variant.name,
              quantity: variant.quantity,
              createdAt: now,
              updatedAt: now
            });

            let quantityToAssign = variant.quantity;
            for (const sourceBatch of unassignedBatches) {
              if (quantityToAssign <= 0) break;
              const sourceRemaining = Number(sourceBatch.quantityRemaining || 0);
              if (sourceRemaining <= 0) continue;
              const assigned = Math.min(quantityToAssign, sourceRemaining);

              await db.stockBatches.update(sourceBatch.id, {
                quantityRemaining: sourceRemaining - assigned
              });
              sourceBatch.quantityRemaining = sourceRemaining - assigned;

              await db.stockBatches.add({
                ...sourceBatch,
                id: undefined,
                variantId,
                productSize: variant.name,
                quantityReceived: assigned,
                quantityRemaining: assigned,
                reclassifiedFromBatchId: sourceBatch.id,
                batchType: "Reclassified stock"
              });
              quantityToAssign -= assigned;
            }

            if (quantityToAssign > 0) {
              additionalStock += quantityToAssign;
              await db.stockBatches.add({
                productId: product.id,
                variantId,
                productSize: variant.name,
                purchaseId: null,
                supplierName: "New opening stock",
                quantityReceived: quantityToAssign,
                quantityRemaining: quantityToAssign,
                unitCost: buying,
                purchaseDate: today(),
                createdAt: now,
                receivedAt: now,
                location: "Main Shop",
                batchType: "Opening stock"
              });
            }
          }

          if (additionalStock > 0) {
            await db.products.update(product.id, {
              quantity: Number(product.quantity || 0) + additionalStock
            });
          }
        });

        setEditingProductId(null);
        setSuccess(variants.length
          ? "Product updated and new size / measurement stock added. Existing stock and sales history preserved."
          : "Product details updated. Existing sizes, stock and sales history preserved.");
      } else {
        await db.transaction("rw", db.products, db.stockBatches, db.productVariants, async () => {
          const now = new Date().toISOString();

          const productId = await db.products.add({
            name: form.name.trim(),
            category: form.category.trim(),
            sku: form.sku.trim(),
            buyingPrice: buying,
            sellingPrice: selling,
            quantity,
            createdAt: now,
            updatedAt: now
          });

          if (hasVariants) {
            for (const variant of variants) {
              const variantId = await db.productVariants.add({
                productId,
                name: variant.name,
                quantity: variant.quantity,
                createdAt: now,
                updatedAt: now
              });

              if (variant.quantity > 0) {
                await db.stockBatches.add({
                  productId,
                  variantId,
                  purchaseId: null,
                  supplierName: "Opening stock",
                  quantityReceived: variant.quantity,
                  quantityRemaining: variant.quantity,
                  unitCost: buying,
                  purchaseDate: today(),
                  createdAt: now,
                  receivedAt: now,
                  location: "Main Shop",
                  batchType: "Opening stock"
                });
              }
            }
          } else if (quantity > 0) {
            await db.stockBatches.add({
              productId,
              purchaseId: null,
              supplierName: "Opening stock",
              quantityReceived: quantity,
              quantityRemaining: quantity,
              unitCost: buying,
              purchaseDate: today(),
              createdAt: now,
              receivedAt: "2000-01-01T00:00:00.000Z",
              location: "Main Shop",
              batchType: "Opening stock"
            });
          }
        });

        setSuccess("Product and size-specific opening stock saved successfully.");
      }

      setForm({
        name: "",
        category: "",
        sku: "",
        buyingPrice: "",
        sellingPrice: "",
        quantity: ""
      });

      setVariantRows([{ name: "", quantity: "" }]);
      setShowForm(false);
      await loadData();
    } catch (err) {
      setError("Could not save product: " + err.message);
    }
  }
function startEditProduct(product) {
    setEditingProductId(product.id);
    setVariantRows([{ name: "", quantity: "" }]);
    setForm({
      name: product.name || "",
      category: product.category || "",
      sku: product.sku || "",
      buyingPrice: String(product.buyingPrice || ""),
      sellingPrice: String(product.sellingPrice || ""),
      quantity: String(product.quantity || 0)
    });
    setShowForm(true);
    setError("");
    setSuccess("");
  }
  function deleteProduct(id) {
    if (!navigator.onLine || cloudStatus !== "online") {
      setError("Connect to the internet before deleting a product.");
      return;
    }

    setPendingDeleteId(id);
    setDeleteEmail("");
    setDeletePassword("");
    setError("");
    setSuccess("");
  }

  async function confirmDeleteProduct(event) {
    event.preventDefault();

    if (pendingDeleteId === null || deleteBusy) return;

    if (!navigator.onLine || cloudStatus !== "online") {
      setError("Internet connection is required for owner verification.");
      return;
    }

    setDeleteBusy(true);
    setError("");

    try {
      const { data: authData, error: authError } =
        await supabase.auth.signInWithPassword({
          email: deleteEmail.trim(),
          password: deletePassword
        });

      if (authError) {
        throw new Error("Owner email or password is incorrect.");
      }

      if (
        authData.user?.email?.toLowerCase() !== "friendnew@gmail.com"
      ) {
        await supabase.auth.signOut();
        throw new Error("Only the registered business owner can delete products.");
      }

      await db.products.update(pendingDeleteId, {
        deletedAt: new Date().toISOString()
      });

      setPendingDeleteId(null);
      setDeleteEmail("");
      setDeletePassword("");
      setSuccess("Product moved to Trash. Stock and sales history preserved.");
      await loadData();
    } catch (err) {
      setError(err.message || "Could not move product to Trash.");
    } finally {
      setDeleteBusy(false);
    }
  }

  function cancelDeleteProduct() {
    if (deleteBusy) return;
    setPendingDeleteId(null);
    setDeleteEmail("");
    setDeletePassword("");
  }
  function openRestoreProduct(id) {
    setPendingRestoreId(id);
    setDeleteEmail("");
    setDeletePassword("");
    setError("");
    setSuccess("");
  }

  function openPermanentDeleteProduct(id) {
    setPendingPermanentDeleteId(id);
    setDeleteEmail("");
    setDeletePassword("");
    setError("");
    setSuccess("");
  }

  function cancelTrashAction() {
    if (deleteBusy) return;
    setPendingRestoreId(null);
    setPendingPermanentDeleteId(null);
    setDeleteEmail("");
    setDeletePassword("");
  }

  async function confirmTrashAction(event) {
    event.preventDefault();

    if ((pendingRestoreId === null && pendingPermanentDeleteId === null) || deleteBusy) return;

    if (!navigator.onLine || cloudStatus !== "online") {
      setError("Internet connection is required for owner verification.");
      return;
    }

    setDeleteBusy(true);
    setError("");

    try {
      const { data: authData, error: authError } =
        await supabase.auth.signInWithPassword({
          email: deleteEmail.trim(),
          password: deletePassword
        });

      if (authError) throw new Error("Owner email or password is incorrect.");

      if (authData.user?.email?.toLowerCase() !== "friendnew@gmail.com") {
        throw new Error("Only the registered business owner can perform this action.");
      }

      if (pendingRestoreId !== null) {
        await db.products.update(pendingRestoreId, { deletedAt: null });
        setSuccess("Product restored successfully. Its stock and sales history are preserved.");
      } else {
        await deleteProductAndStockWithSync(pendingPermanentDeleteId);
        setSuccess("Product and its associated stock were permanently deleted. Sales and financial history were preserved.");
      }

      setPendingRestoreId(null);
      setPendingPermanentDeleteId(null);
      setDeleteEmail("");
      setDeletePassword("");
      await loadData();
    } catch (err) {
      setError(err.message || "The Trash action could not be completed.");
    } finally {
      setDeleteBusy(false);
    }
  }
  // CUSTOMERS
  async function findOrCreateCustomer(name, phone) {
    const records = await db.customers.toArray();
    const normalizedPhone = phone.trim();

    let customer = records.find(item =>
      normalizedPhone
        ? item.phone === normalizedPhone
        : item.name.toLowerCase() === name.trim().toLowerCase()
    );

    if (!customer) {
      const id = await db.customers.add({
        name: name.trim(),
        phone: normalizedPhone,
        createdAt: new Date().toISOString()
      });
      customer = await db.customers.get(id);
    } else {
      await db.customers.update(customer.id, {
        name: name.trim(),
        phone: normalizedPhone || customer.phone
      });
    }

    return customer;
  }

  // Shop locations are discovered from stock batches and transfer history.
  // The product quantity remains the business-wide total; batches hold each shop's quantity.
  const normalizeLocation = location => String(location || "").trim().toLowerCase();

  const shopLocations = [...new Map([
    "Main Shop",
    "Second Shop",
    ...stockBatches.map(batch => batch.location || "Main Shop"),
    ...stockTransfers.flatMap(transfer => [transfer.fromLocation, transfer.toLocation])
  ]
    .map(location => String(location || "").trim())
    .filter(Boolean)
    .map(location => [normalizeLocation(location), location])
  ).values()];

  function getShopStock(productId, location) {
    return stockBatches
      .filter(batch =>
        String(batch.productId) === String(productId) &&
        normalizeLocation(batch.location || "Main Shop") === normalizeLocation(location)
      )
      .reduce((sum, batch) => sum + Number(batch.quantityRemaining || 0), 0);
  }
  // Live available quantity from remaining FIFO stock batches.
  function getProductAvailableUnits(productId) {
    return stockBatches
      .filter(batch => String(batch.productId) === String(productId))
      .reduce((sum, batch) =>
        sum + Math.max(0, Number(batch.quantityRemaining) || 0), 0
      );
  }

  // A batch can be linked by variantId (new records) or by its saved size
  // (older records). Never count an unlabelled batch as a particular size.

  function getBatchPurchase(batch, purchases = stockPurchases) {
    return purchases.find(p => String(p.id) === String(batch.purchaseId));
  }
  function getBatchVariantId(batch, purchases = stockPurchases) {
    const purchase = getBatchPurchase(batch, purchases);
    return batch.variantId || purchase?.variantId || null;
  }
  function batchMatchesVariant(batch, variant, purchases = stockPurchases) {
    if (!variant || String(batch.productId) !== String(variant.productId)) return false;
    const purchase = getBatchPurchase(batch, purchases);
    const savedVariantId = batch.variantId || purchase?.variantId || null;
    const savedSize = batch.productSize || batch.size || purchase?.productSize || purchase?.size || "";
    const variantsForProduct = productVariants.filter(
      v => String(v.productId) === String(variant.productId)
    );
    if (savedVariantId && String(savedVariantId) === String(variant.id)) return true;
    if (normalizeProductSize(savedSize)) {
      return normalizeProductSize(savedSize) === normalizeProductSize(variant.name);
    }
    const idStillExists = savedVariantId &&
      variantsForProduct.some(v => String(v.id) === String(savedVariantId));
    if (idStillExists) return false;
    return variantsForProduct.length === 1;
  }
  function getVariantStock(variantId, location = null) {
    const variant = productVariants.find(v => String(v.id) === String(variantId));
    if (!variant) return 0;
    return stockBatches
      .filter(batch =>
        batchMatchesVariant(batch, variant) &&
        Number(batch.quantityRemaining || 0) > 0 &&
        (location === null ||
          normalizeLocation(batch.location || 'Main Shop') === normalizeLocation(location))
      )
      .reduce((sum, batch) => sum + Number(batch.quantityRemaining || 0), 0);
  }

  // Display-only helper: show registered sizes consistently without changing stock data.
  function getProductSizeLabel(productId) {
    const sizes = productVariants
      .filter(variant => String(variant.productId) === String(productId))
      .map(variant => String(variant.name || "").trim())
      .filter(Boolean);
    return sizes.length ? sizes.join(", ") : "Size not specified";
  }

  function getSaleAvailableStock() {
    if (!selectedProduct) return 0;
    return selectedSaleVariant
      ? getVariantStock(selectedSaleVariant.id, saleForm.location || "Main Shop")
      : getShopStock(selectedProduct.id, saleForm.location || "Main Shop");
  }

  // SALES
  const selectedProduct = products.find(
    p => String(p.id) === saleForm.productId
  );

  const saleQuantity = Number(saleForm.quantity) || 0;
  const selectedProductVariants = selectedProduct
    ? productVariants.filter(v => String(v.productId) === String(selectedProduct.id))
    : [];
  const normalizeProductSize = value =>
    String(value || "").toLowerCase().replace(/[\u00d7*/]/g, "x").replace(/\s+/g, "");
  const normalizedSaleSize = normalizeProductSize(saleForm.productSize);
  const selectedSaleVariant = selectedProductVariants.find(
    variant => normalizeProductSize(variant.name) === normalizedSaleSize
  );

  const saleTotal = selectedProduct ? Number(saleForm.sellingPrice) * saleQuantity : 0;

  // Cash sales are paid in full. Credit and layaway sales may be paid partially.
  const amountPaid = saleForm.saleType === "Cash Sale"
    ? saleTotal
    : Math.max(0, Number(saleForm.amountPaid) || 0);
  const remainingBalance = Math.max(0, saleTotal - amountPaid);

  function calculateFifoPreview(productId, quantity) {
    const batches = stockBatches
      .filter(b =>
        String(b.productId) === String(productId) &&
        normalizeLocation(b.location || "Main Shop") === normalizeLocation(saleForm.location || "Main Shop") &&
        (selectedProductVariants.length ? Boolean(selectedSaleVariant && batchMatchesVariant(b, selectedSaleVariant)) : !getBatchVariantId(b)) &&
        Number(b.quantityRemaining || 0) > 0
      )
      .sort((a, b) =>
        String(a.purchaseDate).localeCompare(String(b.purchaseDate)) ||
        a.id - b.id
      );

    let remaining = quantity;
    let cost = 0;
    let costKnown = true;

    for (const batch of batches) {
      if (remaining <= 0) break;

      const taken = Math.min(
        remaining,
        Number(batch.quantityRemaining || 0)
      );

      const unitCost = Number(batch.unitCost);
      if (!Number.isFinite(unitCost) || unitCost <= 0) {
        costKnown = false;
      } else {
        cost += taken * unitCost;
      }

      remaining -= taken;
    }

    return {
      cost,
      available: remaining === 0,
      costKnown: remaining === 0 && costKnown
    };
  }

  const fifoPreview = selectedProduct
    ? calculateFifoPreview(selectedProduct.id, saleQuantity)
    : { cost: 0, available: false };

  const previewBuyingCost = fifoPreview.costKnown && fifoPreview.available
    ? fifoPreview.cost
    : Number(selectedProduct?.buyingPrice || 0) * saleQuantity;
  const saleProfit = saleTotal - previewBuyingCost;

  async function recordSale(e) {
    e.preventDefault();
    setError("");
    setSuccess("");

    if (!selectedProduct) return setError("This item is not registered in available stock. Select a product from the suggestions.");
if (selectedProductVariants.length && !selectedSaleVariant)
      return setError("This product has registered size-specific stock. Enter one of its exact registered sizes so the correct stock is deducted.");
    if (!Number.isInteger(saleQuantity) || saleQuantity <= 0)
      return setError("Enter a valid quantity.");
    if (!Number.isFinite(Number(saleForm.sellingPrice)) || Number(saleForm.sellingPrice) <= 0)
      return setError("Enter a valid selling price.");
    if (!fifoPreview.available)
      return setError("There is not enough stock in " + (saleForm.location || "Main Shop") + ".");
    if (!fifoPreview.costKnown)
      return setError("Sale blocked: stock has no recorded buying cost. Enter its actual buying cost before selling.");
    if (!["Cash Sale", "Credit Sale", "Layaway"].includes(saleForm.saleType))
      return setError("Choose a valid sale type.");
    if (saleForm.saleType !== "Cash Sale" && !saleForm.customerName.trim())
      return setError("Enter the customer's name for a credit or installment transaction.");
    if (amountPaid > saleTotal)
      return setError("The initial payment cannot exceed the sale total.");

    const receivingAccount = amountPaid > 0
      ? financialAccounts.find(account =>
          String(account.id) === String(saleForm.financialAccountId)
        )
      : null;

  if (amountPaid > 0 && saleForm.paymentMethod !== "Cash" && !receivingAccount)
      return setError("Choose the account receiving the customer's payment.");
    if (receivingAccount && !(saleForm.paymentMethod === "Cash" ? receivingAccount.type === "Cash" : saleForm.paymentMethod === "MTN Mobile Money" ? receivingAccount.type === "Mobile Money" && String(receivingAccount.provider || "").toLowerCase().includes("mtn") : saleForm.paymentMethod === "Airtel Money" ? receivingAccount.type === "Mobile Money" && String(receivingAccount.provider || "").toLowerCase().includes("airtel") : false))
      return setError("The selected account does not match the payment method.");

    try {
      const receiptNumber = "SB-" + Date.now();
      const now = new Date().toISOString();

      await db.transaction(
        "rw",
        db.products, db.sales, db.customers,
        db.payments, db.stockBatches, db.productVariants,
        db.financialAccounts, db.financialTransactions,
        async () => {
          const product = await db.products.get(selectedProduct.id);

          if (!product || Number(product.quantity || 0) < saleQuantity)
            throw new Error("Business-wide stock changed. Refresh and try again.");

          const batches = await db.stockBatches
            .where("productId").equals(product.id).toArray();

          const availableBatches = batches
            .filter(b =>
              normalizeLocation(b.location || "Main Shop") === normalizeLocation(saleForm.location || "Main Shop") &&
              (selectedProductVariants.length ? Boolean(selectedSaleVariant && batchMatchesVariant(b, selectedSaleVariant)) : !getBatchVariantId(b)) &&
              Number(b.quantityRemaining || 0) > 0
            )
            .sort((a, b) =>
              String(a.purchaseDate).localeCompare(String(b.purchaseDate)) ||
              a.id - b.id
            );

          let quantityToPlan = saleQuantity;
          const fifoPlan = [];

          // Validate every FIFO batch before changing any stock quantity.
          for (const batch of availableBatches) {
            if (quantityToPlan <= 0) break;

            const batchQuantity = Number(batch.quantityRemaining || 0);
            const quantityTaken = Math.min(quantityToPlan, batchQuantity);

            if (quantityTaken <= 0) continue;

            const unitCost = Number(batch.unitCost);
            if (!Number.isFinite(unitCost) || unitCost <= 0) {
              throw new Error("Sale blocked: stock batch has no recorded buying cost. Enter its actual buying cost before selling.");
            }

            fifoPlan.push({ batch, quantityTaken, unitCost });
            quantityToPlan -= quantityTaken;
          }

          if (quantityToPlan > 0) {
            throw new Error("FIFO batches do not contain enough stock.");
          }

          // Deduct stock only after the complete FIFO plan passes validation.
          let costOfGoods = 0;
          const stockAllocations = [];

          for (const allocation of fifoPlan) {
            const { batch, quantityTaken, unitCost } = allocation;
            const batchQuantity = Number(batch.quantityRemaining || 0);

            costOfGoods += quantityTaken * unitCost;

            await db.stockBatches.update(batch.id, {
              quantityRemaining: batchQuantity - quantityTaken
            });

            stockAllocations.push({
              batchId: batch.id,
              quantity: quantityTaken,
              unitCost
            });
          }

          const customer = await findOrCreateCustomer(
            saleForm.customerName,
            saleForm.customerPhone
          );

          const total = Number(saleForm.sellingPrice) * saleQuantity;
          const balance = total - amountPaid;

          await db.products.update(product.id, {
            quantity: Number(product.quantity) - saleQuantity
          });

          const saleId = await db.sales.add({
            receiptNumber,
            customerId: customer.id,
            customerName: saleForm.customerName.trim() || "Walk-in Customer",
            customerPhone: saleForm.customerPhone.trim(),
            productId: product.id,
            productName: product.name,
            productSize: String(saleForm.productSize || "").trim(),
            variantId: selectedSaleVariant?.id || null,
            location: String(saleForm.location || "Main Shop").trim(),
            quantity: saleQuantity,
            buyingPrice: costOfGoods / saleQuantity,
            sellingPrice: Number(saleForm.sellingPrice),
            total,
            costOfGoods,
            grossProfit: total - costOfGoods,
            stockAllocations,
            amountPaid,
            balance,
            saleType: saleForm.saleType,
            dueDate: saleForm.dueDate || null,
            fulfillmentStatus: saleForm.saleType === "Layaway"
              ? (remainingBalance <= 0 ? "Ready for collection" : "Awaiting full payment")
              : "Collected",
            paymentStatus: remainingBalance <= 0 ? "Paid" : "Partially Paid",
            paymentMethod: saleForm.paymentMethod,
            createdAt: now
          });

          // Deduct stock when the customer receives goods on credit; do not wait for installments.
          if (amountPaid > 0) {
            await db.payments.add({
              customerId: customer.id,
              saleId,
              receiptNumber,
              customerName: saleForm.customerName.trim() || "Walk-in Customer",
              amount: amountPaid,
              paymentMethod: saleForm.paymentMethod,
              paymentType: "Sale payment",
              createdAt: now
            });

            if (receivingAccount) await db.financialTransactions.add({
              accountId: receivingAccount.id,
              transactionType: "Income",
              category: "Customer Payment",
              referenceId: saleId,
              amount: amountPaid,
              description: "Sale payment - " + receiptNumber,
              transactionDate: today(),
              createdAt: now
            });
          }
        }
      );

      setSaleForm(emptySale);
      setSaleFormOpen(false);
      setSuccess("Sale saved using FIFO costing. Receipt: " + receiptNumber);
      await loadData();
    } catch (err) {
      setError("Sale failed: " + err.message);
    }
  }

  // INSTALLMENT PAYMENTS
  const outstandingSales = sales.filter(
    s => Number(s.balance || 0) > 0
  );

  const selectedPaymentSale = sales.find(
    s => String(s.id) === paymentForm.saleId
  );

  async function recordPayment(e) {
    e.preventDefault();
    setError("");
    setSuccess("");

    if (!selectedPaymentSale)
      return setError("Choose a customer transaction.");

    const amount = Number(paymentForm.amount);

    if (!Number.isFinite(amount) || amount <= 0 ||
        amount > Number(selectedPaymentSale.balance || 0))
      return setError("Enter a valid payment not exceeding the balance.");

    const receivingAccount = financialAccounts.find(
      account => String(account.id) === String(paymentForm.financialAccountId)
    );

    if (!receivingAccount)
      return setError("Choose the account receiving this payment.");

    if (!(paymentForm.paymentMethod === "Cash" ? receivingAccount.type === "Cash" : paymentForm.paymentMethod === "MTN Mobile Money" ? receivingAccount.type === "Mobile Money" && String(receivingAccount.provider || "").toLowerCase().includes("mtn") : paymentForm.paymentMethod === "Airtel Money" ? receivingAccount.type === "Mobile Money" && String(receivingAccount.provider || "").toLowerCase().includes("airtel") : false))
      return setError("The selected account does not match the payment method.");

    try {
      const now = new Date().toISOString();

      await db.transaction(
        "rw",
        db.sales, db.payments,
        db.financialAccounts, db.financialTransactions,
        async () => {
        const sale = await db.sales.get(selectedPaymentSale.id);

        if (!sale || Number(sale.balance || 0) < amount)
          throw new Error("Balance changed. Refresh and try again.");

        const newPaid = Number(sale.amountPaid || 0) + amount;
        const newBalance = Number(sale.total || 0) - newPaid;
        const fullyPaid = newBalance <= 0;

        await db.sales.update(sale.id, {
          amountPaid: newPaid,
          balance: Math.max(0, newBalance),
          paymentStatus: fullyPaid ? "Paid" : "Partially Paid",
          fulfillmentStatus:
            sale.saleType === "Layaway" && fullyPaid
              ? "Ready for collection"
              : sale.fulfillmentStatus || "Collected"
        });

        await db.payments.add({
          customerId: sale.customerId,
          saleId: sale.id,
          receiptNumber: sale.receiptNumber,
          customerName: sale.customerName,
          amount,
          paymentMethod: paymentForm.paymentMethod,
          paymentType: "Installment payment",
          createdAt: now
        });

        await db.financialTransactions.add({
          accountId: receivingAccount.id,
          transactionType: "Income",
          category: "Customer Payment",
          referenceId: sale.id,
          amount,
          description: "Installment payment - " + sale.receiptNumber,
          transactionDate: today(),
          createdAt: now
        });
      });

      setPaymentForm({
        saleId: "", amount: "", paymentMethod: "Cash", financialAccountId: ""
      });
      setSuccess("Customer payment recorded.");
      await loadData();
    } catch (err) {
      setError("Payment failed: " + err.message);
    }
  }

  async function markCollected(sale) {
    if (Number(sale.balance || 0) > 0)
      return setError("Complete payment before collection.");
    if (sale.saleType !== "Layaway")
      return setError("This is not a layaway transaction.");

    try {
      await db.sales.update(sale.id, {
        fulfillmentStatus: "Collected",
        collectedAt: new Date().toISOString()
      });
      setSuccess("Product collection confirmed.");
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  // EXPENSES
  async function recordExpense(e) {
    e.preventDefault();
    setError("");
    setSuccess("");

    const amount = Number(expenseForm.amount);

    if (!expenseForm.description.trim() ||
        !Number.isFinite(amount) || amount <= 0 || !expenseForm.date)
      return setError("Enter a description, valid amount and date.");

    try {
      await db.expenses.add({
        category: expenseForm.category,
        description: expenseForm.description.trim(),
        amount,
        paymentMethod: expenseForm.paymentMethod,
        expenseDate: expenseForm.date,
        createdAt: new Date().toISOString()
      });

      setExpenseForm(emptyExpense);
      setSuccess("Expense recorded.");
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  function requestDeleteExpense(id) {
    if (!navigator.onLine || cloudStatus !== "online") {
      setError("Connect to the internet before deleting an expense.");
      return;
    }

    setPendingDeleteExpenseId(id);
    setDeleteEmail("");
    setDeletePassword("");
    setError("");
    setSuccess("");
  }

  async function confirmDeleteExpense(event) {
    event.preventDefault();

    if (pendingDeleteExpenseId === null || deleteBusy) return;

    if (!navigator.onLine || cloudStatus !== "online") {
      setError("Internet connection is required for owner verification.");
      return;
    }

    setDeleteBusy(true);
    setError("");

    try {
      const { data: authData, error: authError } =
        await supabase.auth.signInWithPassword({
          email: deleteEmail.trim(),
          password: deletePassword
        });

      if (authError) {
        throw new Error("Owner email or password is incorrect.");
      }

      if (
        authData.user?.email?.toLowerCase() !== "friendnew@gmail.com"
      ) {
        await supabase.auth.signOut();
        throw new Error("Only the registered business owner can delete expenses.");
      }

      await deleteWithSync("expenses", pendingDeleteExpenseId);

      setPendingDeleteExpenseId(null);
      setDeleteEmail("");
      setDeletePassword("");
      setSuccess("Expense deleted successfully.");
      await loadData();

    } catch (err) {
      setError(err.message || "Could not delete expense.");
    } finally {
      setDeleteBusy(false);
    }
  }

  function cancelDeleteExpense() {
    if (deleteBusy) return;

    setPendingDeleteExpenseId(null);
    setDeleteEmail("");
    setDeletePassword("");
  }

  // BANKING
  async function recordBankTransaction(e) {
    e.preventDefault();
    setError("");
    setSuccess("");

    const amount = Number(bankForm.amount);
    const accountName = bankForm.accountName.trim();

    if (!accountName || !Number.isFinite(amount) ||
        amount <= 0 || !bankForm.transactionDate)
      return setError("Enter the account, valid amount and date.");

    const financialAccount = financialAccounts.find(
      account =>
        account.type === "Bank" &&
        account.name.trim().toLowerCase() === accountName.toLowerCase()
    );

    if (!financialAccount)
      return setError("Create this Bank account in Financial Management first, using the same account name.");

    try {
      await db.transaction(
        "rw",
        db.bankTransactions,
        db.financialAccounts,
        db.financialTransactions,
        async () => {
          const now = new Date().toISOString();

          const bankTransactionId = await db.bankTransactions.add({
            ...bankForm,
            accountName,
            amount,
            description: bankForm.description.trim(),
            createdAt: now
          });

          await db.financialTransactions.add({
            accountId: financialAccount.id,
            transactionType: bankForm.transactionType,
            category: "Bank " + bankForm.transactionType,
            referenceId: bankTransactionId,
            amount,
            description: bankForm.description.trim() || "Bank " + bankForm.transactionType,
            transactionDate: bankForm.transactionDate,
            createdAt: now
          });
        }
      );

      setBankForm(emptyBank);
      setSuccess("Bank transaction recorded and Financial Management updated.");
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  async function deleteBankTransaction(id) {
    if (!window.confirm("Delete this bank transaction?")) return;
    await deleteWithSync("bankTransactions", id);
    setSuccess("Bank transaction deleted.");
    await loadData();
  }

  const totalDeposits = bankTransactions
    .filter(t => t.transactionType === "Deposit")
    .reduce((sum, t) => sum + Number(t.amount || 0), 0);

  const totalWithdrawals = bankTransactions
    .filter(t => t.transactionType === "Withdrawal")
    .reduce((sum, t) => sum + Number(t.amount || 0), 0);

  const totalBankBalance = totalDeposits - totalWithdrawals;

  const bankAccountNames = [...new Set(
    bankTransactions.map(t => t.accountName)
  )];

  const bankAccountBalances = bankAccountNames.map(accountName => {
    const records = bankTransactions.filter(
      t => t.accountName === accountName
    );

    const deposits = records
      .filter(t => t.transactionType === "Deposit")
      .reduce((sum, t) => sum + Number(t.amount || 0), 0);

    const withdrawals = records
      .filter(t => t.transactionType === "Withdrawal")
      .reduce((sum, t) => sum + Number(t.amount || 0), 0);

    return {
      accountName, deposits, withdrawals,
      balance: deposits - withdrawals
    };
  });

  // STOCK PURCHASES - MULTI-ITEM DELIVERY
  const purchaseTotal = purchaseItems.reduce(
    (sum, item) => sum + Number(item.quantity || 0) * Number(item.buyingPrice || 0),
    0
  );

  function updatePurchaseItem(index, field, value) {
    setPurchaseItems(items => items.map((item, i) => {
      if (i !== index) return item;
      const updated = { ...item, [field]: value };

      if (field === "productName") {
        const matchedProduct = products.find(
          product => product.name.trim().toLowerCase() === value.trim().toLowerCase()
        );
        updated.productId = matchedProduct ? String(matchedProduct.id) : "";
        updated.variantId = "";
        if (matchedProduct) {
          updated.buyingPrice = String(matchedProduct.buyingPrice || "");
          updated.sellingPrice = String(matchedProduct.sellingPrice || "");
          
        } else if (item.productId) {
          updated.buyingPrice = "";
          updated.sellingPrice = "";
        }
      }

      return updated;
    }));
  }

  function addPurchaseItem() {
    setPurchaseItems(items => [...items, {
      productId: "", productName: "", variantId: "", quantity: "", buyingPrice: "", sellingPrice: ""
    }]);
  }

  function removePurchaseItem(index) {
    setPurchaseItems(items => items.filter((_, i) => i !== index));
  }

  async function recordStockPurchase(e) {
    e.preventDefault();
    setError("");
    setSuccess("");

    if (!purchaseForm.supplierName.trim()) return setError("Enter supplier name.");
    if (!purchaseForm.purchaseDate) return setError("Choose a purchase date.");
    if (!String(purchaseForm.location || "").trim()) return setError("Enter the shop receiving this stock.");
    if (!purchaseItems.length) return setError("Add at least one product.");

    const seenProducts = new Set();
    for (let i = 0; i < purchaseItems.length; i++) {
      const item = purchaseItems[i];
      const productName = String(item.productName || "").trim();
      if (!productName) return setError("Enter a product name on item " + (i + 1) + ".");
      const matchedProduct = products.find(product => String(product.name || "").trim().toLowerCase() === productName.toLowerCase());
      const variantsForProduct = matchedProduct ? productVariants.filter(variant => String(variant.productId) === String(matchedProduct.id)) : [];
      if (variantsForProduct.length && !variantsForProduct.some(variant => String(variant.id) === String(item.variantId)))
        return setError("Choose the exact size / measurement for " + productName + " on item " + (i + 1) + ".");
      const productKey = (matchedProduct ? String(matchedProduct.id) : productName.toLowerCase()) + ":" + (item.variantId || "no-size");
      if (seenProducts.has(productKey)) return setError("This product size appears more than once. Combine its quantity on item " + (i + 1) + ".");
      seenProducts.add(productKey);
      if (!Number.isInteger(Number(item.quantity)) || Number(item.quantity) <= 0)
        return setError("Enter a valid whole-number quantity for item " + (i + 1) + ".");
      if (!Number.isFinite(Number(item.buyingPrice)) || Number(item.buyingPrice) <= 0)
        return setError("Enter a valid buying price for item " + (i + 1) + ".");
      if (!Number.isFinite(Number(item.sellingPrice)) || Number(item.sellingPrice) <= 0)
        return setError("Enter a valid selling price for item " + (i + 1) + ".");
    }

    const payingAccount = purchaseForm.paymentMethod === "Credit"
      ? null
      : financialAccounts.find(account => String(account.id) === String(purchaseForm.financialAccountId));

    if (purchaseForm.paymentMethod !== "Credit" && purchaseForm.paymentMethod !== "Cash" && !payingAccount)
      return setError("Choose the account paying for this stock.");
    if (payingAccount && !(purchaseForm.paymentMethod === "Cash" ? payingAccount.type === "Cash" : purchaseForm.paymentMethod === "MTN Mobile Money" ? payingAccount.type === "Mobile Money" && String(payingAccount.provider || "").toLowerCase().includes("mtn") : purchaseForm.paymentMethod === "Airtel Money" ? payingAccount.type === "Mobile Money" && String(payingAccount.provider || "").toLowerCase().includes("airtel") : false))
      return setError("The selected account does not match the payment method.");

    try {
      await db.transaction(
        "rw",
        db.products, db.productVariants, db.stockPurchases, db.stockBatches,
        db.financialAccounts, db.financialTransactions,
        async () => {
          const now = new Date().toISOString();
          for (const item of purchaseItems) {
            const productName = String(item.productName || "").trim();
            let product = item.productId
              ? await db.products.get(Number(item.productId))
              : null;

            if (product?.deletedAt) product = null;

            if (!product) {
              const allProducts = await db.products.toArray();
              product = allProducts.find(existing =>
                !existing.deletedAt &&
                String(existing.name || "").trim().toLowerCase() === productName.toLowerCase()
              ) || null;
            }

            const quantity = Number(item.quantity);
            const buyingPrice = Number(item.buyingPrice);
            const sellingPrice = Number(item.sellingPrice);
            

            if (!product) {
              const newProductId = await db.products.add({
                name: productName,
                category: "",
                sku: "",
                buyingPrice,
                sellingPrice: Number(item.sellingPrice),
                quantity: 0,
                createdAt: now
              });
              product = await db.products.get(newProductId);
            }

            if (!product) throw new Error("Could not create or find product: " + productName);

            const productVariantsForPurchase = await db.productVariants.where("productId").equals(product.id).toArray();
            const selectedPurchaseVariant = item.variantId
              ? await db.productVariants.get(Number(item.variantId))
              : null;
            if (productVariantsForPurchase.length && (!selectedPurchaseVariant || String(selectedPurchaseVariant.productId) !== String(product.id))) {
              throw new Error("Choose a valid size / measurement for " + product.name + " before receiving stock.");
            }

            const lineTotal = quantity * buyingPrice;

            const purchaseId = await db.stockPurchases.add({
              productId: product.id,
              variantId: selectedPurchaseVariant?.id || null,
              productSize: selectedPurchaseVariant?.name || "",
              productName: product.name,
              supplierName: purchaseForm.supplierName.trim(),
              quantity,
              buyingPrice,
              total: lineTotal,
              purchaseDate: purchaseForm.purchaseDate,
              paymentMethod: purchaseForm.paymentMethod,
              location: String(purchaseForm.location || "Main Shop").trim(),
              financialAccountId: payingAccount?.id || null,
              paymentStatus: purchaseForm.paymentMethod === "Credit" ? "Unpaid" : "Paid",
              createdAt: now
            });

            await db.stockBatches.add({
              productId: product.id,
              variantId: selectedPurchaseVariant?.id || null,
              productSize: selectedPurchaseVariant?.name || "",
              purchaseId,
              supplierName: purchaseForm.supplierName.trim(),
              quantityReceived: quantity,
              quantityRemaining: quantity,
              unitCost: buyingPrice,
              purchaseDate: purchaseForm.purchaseDate,
              createdAt: now,
              receivedAt: now,
              location: String(purchaseForm.location || "Main Shop").trim(),
              batchType: "Stock purchase"
            });

            await db.products.update(product.id, {
              quantity: Number(product.quantity || 0) + quantity,
              buyingPrice,
              sellingPrice
            });
            if (selectedPurchaseVariant) {
              await db.productVariants.update(selectedPurchaseVariant.id, {
                quantity: Number(selectedPurchaseVariant.quantity || 0) + quantity,
                updatedAt: now
              });
            }

            if (payingAccount) {
              await db.financialTransactions.add({
                accountId: payingAccount.id,
                transactionType: "Stock Purchase",
                category: "Stock Purchase",
                referenceId: purchaseId,
                amount: lineTotal,
                description: "Stock purchased from " + purchaseForm.supplierName.trim() + " - " + product.name,
                transactionDate: purchaseForm.purchaseDate,
                createdAt: now
              });
            }
          }
        }
      );

      setPurchaseForm(emptyPurchase);
      setPurchaseItems([{
        productId: "", productName: "", variantId: "", quantity: "", buyingPrice: "", sellingPrice: ""
      }]);
      setSuccess("All stock items saved successfully. Each item has its own FIFO batch and purchase record.");
      await loadData();
    } catch (err) {
      setError("Purchase failed: " + err.message);
    }
  }

  async function recordStockTransfer(e) {
    e.preventDefault();
    setError("");
    setSuccess("");

    const productId = Number(transferForm.productId);
    const quantity = Number(transferForm.quantity);
    const fromLocation = String(transferForm.fromLocation || "").trim();
    const toLocation = String(transferForm.toLocation || "").trim();

    const product = products.find(p => p.id === productId);

    if (!product) return setError("Select a product.");
    if (!Number.isInteger(quantity) || quantity <= 0)
      return setError("Enter a valid whole-number quantity.");
    if (!fromLocation || !toLocation)
      return setError("Enter both the sending shop and receiving shop.");
    if (fromLocation.toLowerCase() === toLocation.toLowerCase())
      return setError("The sending shop and receiving shop must be different.");
    if (!transferForm.transferDate)
      return setError("Choose a transfer date.");

    try {
      await db.transaction(
        "rw",
        db.stockBatches,
        db.stockTransfers,
        async () => {
          const batches = await db.stockBatches
            .where("productId")
            .equals(productId)
            .toArray();

          const availableBatches = batches
            .filter(b =>
              normalizeLocation(b.location || "Main Shop") === normalizeLocation(fromLocation) &&
              Number(b.quantityRemaining || 0) > 0
            )
            .sort((a, b) =>
              String(a.purchaseDate).localeCompare(String(b.purchaseDate)) ||
              a.id - b.id
            );

          const available = availableBatches.reduce(
            (sum, batch) => sum + Number(batch.quantityRemaining || 0),
            0
          );

          if (available < quantity) {
            throw new Error(
              "Only " + available + " units are available in " + fromLocation + "."
            );
          }

          const now = new Date().toISOString();

          const transferId = await db.stockTransfers.add({
            productId,
            productName: product.name,
            quantity,
            fromLocation,
            toLocation,
            transferDate: transferForm.transferDate,
            createdAt: now
          });

          let remaining = quantity;

          for (const batch of availableBatches) {
            if (remaining <= 0) break;

            const batchQuantity = Number(batch.quantityRemaining || 0);
            const moved = Math.min(remaining, batchQuantity);

            await db.stockBatches.update(batch.id, {
              quantityRemaining: batchQuantity - moved
            });

            await db.stockBatches.add({
              productId,
              variantId: batch.variantId || null,
              productSize: batch.productSize || batch.size || productVariants.find(v => String(v.id) === String(batch.variantId))?.name || "",
              purchaseId: batch.purchaseId || null,
              supplierName: batch.supplierName || "Transferred stock",
              quantityReceived: moved,
              quantityRemaining: moved,
              unitCost: Number(batch.unitCost || 0),
              purchaseDate: batch.purchaseDate || transferForm.transferDate,
              createdAt: now,
              receivedAt: batch.receivedAt || batch.createdAt || now,
              batchType: "Stock transfer",
              location: toLocation,
              transferId
            });

            remaining -= moved;
          }
        }
      );

      setTransferForm({
        productId: "",
        quantity: "",
        fromLocation: "Main Shop",
        toLocation: "Second Shop",
        transferDate: new Date().toISOString().slice(0, 10)
      });

      setSuccess(quantity + " units of " + product.name + " transferred from " + fromLocation + " to " + toLocation + ". Both shop stock balances have been updated.");
      await loadData();
    } catch (err) {
      setError("Stock transfer failed: " + err.message);
    }
  }
  async function deleteStockPurchase(id) {
    if (!window.confirm(
      "Delete this purchase record? This will NOT reverse stock or remove its FIFO batch."
    )) return;

    try {
      await deleteWithSync("stockPurchases", id);
      setSuccess("Purchase history record deleted. Stock was not changed.");
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  // DAILY CASHBOOK: sales, expenses, manual bank movements and carried-forward cash.
  function shiftDate(dateText, days) {
    const date = new Date(String(dateText) + "T12:00:00");
    date.setDate(date.getDate() + days);
    return [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, "0"),
      String(date.getDate()).padStart(2, "0")
    ].join("-");
  }

  const savedDailyBalance = dailyBalances.find(
    item => item.balanceDate === dailyBalanceDate
  );

  const previousDayBalance = dailyBalances.find(
    item => item.balanceDate === shiftDate(dailyBalanceDate, -1)
  );

  const dailyOpeningCash = Number(dailyOpeningCashInput || 0);
  const dailySalesRows = sales.filter(
    sale => String(sale.createdAt || "").slice(0, 10) === dailyBalanceDate
  );
  const dailyPaymentRows = payments.filter(
    payment => String(payment.createdAt || "").slice(0, 10) === dailyBalanceDate
  );
  const dailyExpenseRows = expenses.filter(
    expense => String(expense.expenseDate || expense.date || expense.createdAt || "").slice(0, 10) === dailyBalanceDate
  );
  const dailyBankRows = bankTransactions.filter(
    transaction => String(transaction.transactionDate || transaction.createdAt || "").slice(0, 10) === dailyBalanceDate
  );

  const dailySalesValue = dailySalesRows.reduce(
    (sum, sale) => sum + Number(sale.total || 0), 0
  );
  const dailyGrossProfit = dailySalesRows.reduce((sum, sale) => {
    const profit = getSaleGrossProfit(sale);
    return sum + (profit === null ? 0 : profit);
  }, 0);
  const dailyMoneyReceived = dailyPaymentRows.reduce(
    (sum, payment) => sum + Number(payment.amount || 0), 0
  );
  const dailyCashReceived = dailyPaymentRows
    .filter(payment => String(payment.paymentMethod || "").toLowerCase() === "cash")
    .reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
  const dailyExpenseTotal = dailyExpenseRows.reduce(
    (sum, expense) => sum + Number(expense.amount || 0), 0
  );
  const dailyCashExpenses = dailyExpenseRows
    .filter(expense => String(expense.paymentMethod || "Cash").toLowerCase() === "cash")
    .reduce((sum, expense) => sum + Number(expense.amount || 0), 0);
  const dailyDeposits = dailyBankRows
    .filter(transaction => transaction.transactionType === "Deposit")
    .reduce((sum, transaction) => sum + Number(transaction.amount || 0), 0);
  const dailyWithdrawals = dailyBankRows
    .filter(transaction => transaction.transactionType === "Withdrawal")
    .reduce((sum, transaction) => sum + Number(transaction.amount || 0), 0);
  const dailyNetProfit = dailyGrossProfit - dailyExpenseTotal;
  const dailyClosingCash = dailyOpeningCash + dailyCashReceived -
    dailyCashExpenses - dailyDeposits + dailyWithdrawals;

  useEffect(() => {
    if (savedDailyBalance) {
      setDailyOpeningCashInput(String(Number(savedDailyBalance.openingCash || 0)));
    } else {
      setDailyOpeningCashInput(String(Number(previousDayBalance?.closingCash || 0)));
    }
  }, [dailyBalanceDate, dailyBalances]);

  async function saveDailyCashbook() {
    const openingCash = Number(dailyOpeningCashInput);
    if (!Number.isFinite(openingCash) || openingCash < 0) {
      setError("Enter a valid opening cash amount.");
      return;
    }

    try {
      const existing = await db.dailyBalances.where("balanceDate").equals(dailyBalanceDate).first();
      const now = new Date().toISOString();
      const record = {
        ...(existing || {}),
        balanceDate: dailyBalanceDate,
        openingCash,
        salesValue: dailySalesValue,
        moneyReceived: dailyMoneyReceived,
        cashReceived: dailyCashReceived,
        expenses: dailyExpenseTotal,
        cashExpenses: dailyCashExpenses,
        deposits: dailyDeposits,
        withdrawals: dailyWithdrawals,
        grossProfit: dailyGrossProfit,
        netProfit: dailyNetProfit,
        closingCash: dailyClosingCash,
        status: "saved",
        updatedAt: now,
        createdAt: existing?.createdAt || now
      };

      if (existing) await db.dailyBalances.update(existing.id, record);
      else await db.dailyBalances.add(record);

      setSuccess("Daily cashbook saved. Closing cash is ready to carry forward.");
      await loadData({ silent: true });
    } catch (err) {
      setError("Could not save daily cashbook: " + (err?.message || err));
    }
  }

  // TOTALS
  const totalProducts = products.length;

  const totalUnits = products.reduce(
    (sum, product) => sum + getProductAvailableUnits(product.id), 0
  );

  const inStockProducts = products.filter(
    product => getProductAvailableUnits(product.id) > 5
  );

  const lowStockProducts = products.filter(product => {
    const quantity = getProductAvailableUnits(product.id);
    return quantity > 0 && quantity <= 5;
  });

  const outOfStockProducts = products.filter(
    product => getProductAvailableUnits(product.id) <= 0
  );

  const filteredStockProducts = products.filter(p => {
    const quantity = getProductAvailableUnits(p.id);
    const search = stockSearch.trim().toLowerCase();

    const matchesSearch =
      String(p.name || "").toLowerCase().includes(search) ||
      String(p.category || "").toLowerCase().includes(search) ||
      String(p.sku || "").toLowerCase().includes(search);

    const matchesFilter =
      stockFilter === "All" ||
      (stockFilter === "In Stock" && quantity > 5) ||
      (stockFilter === "Low Stock" && quantity > 0 && quantity <= 5) ||
      (stockFilter === "Out of Stock" && quantity <= 0);

    return matchesSearch && matchesFilter;
  });

  // Total value of actual available stock, calculated using FIFO purchase costs.
  const totalStockCost = products.reduce(
    (sum, product) => sum + getProductStockValue(product.id),
    0
  );

  const totalSales = sales.reduce(
    (sum, s) => sum + Number(s.total || 0), 0
  );

  const totalProfit = sales.reduce((sum, sale) => {
    const profit = getSaleGrossProfit(sale);
    return sum + (profit === null ? 0 : profit);
  }, 0);
  const salesMissingCost = sales.filter(sale => getSaleGrossProfit(sale) === null).length;

  const totalOutstanding = sales.reduce(
    (sum, s) => sum + Number(s.balance || 0), 0
  );
  const salesHistoryFiltered = sales
    .filter(sale => {
      const date = String(sale.createdAt || "").slice(0, 10);
      if (salesHistoryView === "today" && date !== today()) return false;
      if (salesHistoryView === "daily" && date !== salesHistoryDate) return false;
      if (salesHistoryView === "monthly" && !date.startsWith(salesHistoryMonth)) return false;

      const term = salesHistorySearch.trim().toLowerCase();
      if (!term) return true;
      return [sale.receiptNumber, sale.productName, sale.customerName]
        .some(value => String(value || "").toLowerCase().includes(term));
    })
    .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));

  const salesHistoryPageSize = 20;
  const salesHistoryPageCount = Math.max(1, Math.ceil(salesHistoryFiltered.length / salesHistoryPageSize));
  const salesHistoryPageRows = salesHistoryFiltered.slice(
    (salesHistoryPage - 1) * salesHistoryPageSize,
    salesHistoryPage * salesHistoryPageSize
  );

  const totalReceived = sales.reduce(
    (sum, s) => sum + Number(s.amountPaid || 0), 0
  );

  const totalExpenses = expenses.reduce(
    (sum, e) => sum + Number(e.amount || 0), 0
  );

  const netProfit = totalProfit - totalExpenses;

  const totalLayaway = sales
    .filter(s => s.saleType === "Layaway")
    .reduce((sum, s) => sum + Number(s.balance || 0), 0);

  const totalCredit = sales
    .filter(s => s.saleType === "Credit Sale")
    .reduce((sum, s) => sum + Number(s.balance || 0), 0);

  const totalStockPurchases = stockPurchases.reduce(
    (sum, p) => sum + Number(p.total || 0), 0
  );

  // REPORTS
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
      const startText = [
        start.getFullYear(),
        String(start.getMonth() + 1).padStart(2, "0"),
        String(start.getDate()).padStart(2, "0")
      ].join("-");
      return date >= startText && date <= reportToday;
    }

    return true;
  }

  const reportSales = sales.filter(s => reportDateIsIncluded(s.createdAt));
  const reportPayments = payments.filter(p => reportDateIsIncluded(p.createdAt));
  const reportExpenses = expenses.filter(e =>
    reportDateIsIncluded(e.date || e.expenseDate || e.createdAt)
  );
  const reportPurchases = stockPurchases.filter(p =>
    reportDateIsIncluded(p.purchaseDate || p.createdAt)
  );

  const reportSalesTotal = reportSales.reduce(
    (sum, s) => sum + Number(s.total || 0), 0
  );
  const reportReceived = reportPayments.reduce(
    (sum, p) => sum + Number(p.amount || 0), 0
  );
  const reportGrossProfit = reportSales.reduce((sum, sale) => {
    const profit = getSaleGrossProfit(sale);
    return sum + (profit === null ? 0 : profit);
  }, 0);
  const reportSalesMissingCost = reportSales.filter(sale => getSaleGrossProfit(sale) === null).length;
  const reportExpenseTotal = reportExpenses.reduce(
    (sum, e) => sum + Number(e.amount || 0), 0
  );
  const reportPurchaseTotal = reportPurchases.reduce(
    (sum, p) => sum + Number(p.total || 0), 0
  );
  const reportStockInUnits = reportPurchases.reduce((sum, p) => sum + Number(p.quantity || 0), 0);
  const reportStockSoldUnits = reportSales.reduce((sum, sale) => sum + Number(sale.quantity || 0), 0);
  const reportNetProfit = reportGrossProfit - reportExpenseTotal;

  // Current outstanding debts, regardless of report date.
  const reportOutstanding = sales.reduce(
    (sum, s) => sum + Math.max(
      0,
      Number(s.total || 0) - Number(s.amountPaid || 0)
    ),
    0
  );

  const reportPaymentMethods = Object.values(
    reportPayments.reduce((groups, payment) => {
      const method = payment.paymentMethod || "Other";
      if (!groups[method]) groups[method] = { method, amount: 0 };
      groups[method].amount += Number(payment.amount || 0);
      return groups;
    }, {})
  );

  const reportBestSellers = Object.values(
    reportSales.reduce((groups, sale) => {
      const name = sale.productName || "Unknown product";
      if (!groups[name]) groups[name] = { name, quantity: 0, total: 0 };
      groups[name].quantity += Number(sale.quantity || 0);
      groups[name].total += Number(sale.total || 0);
      return groups;
    }, {})
  ).sort((a, b) => b.quantity - a.quantity);
  // REPORT GRAPH DATA: calculated from existing business records.
  const reportSalesTrend = Object.values(
    reportSales.reduce((groups, sale) => {
      const date = String(sale.createdAt || "").slice(0, 10) || "Unknown";
      if (!groups[date]) groups[date] = { date, sales: 0, profit: 0 };

      groups[date].sales += Number(sale.total || 0);

      const profit = getSaleGrossProfit(sale);
      if (profit !== null) groups[date].profit += profit;

      return groups;
    }, {})
  ).sort((a, b) => a.date.localeCompare(b.date));

  const reportFinancialChart = [
    { name: "Sales", amount: reportSalesTotal },
    { name: "Received", amount: reportReceived },
    { name: "Expenses", amount: reportExpenseTotal },
    { name: "Gross profit", amount: reportGrossProfit },
    { name: "Net profit", amount: reportNetProfit }
  ];

  const reportPaymentChart = reportPaymentMethods.map(item => ({
    name: item.method,
    value: item.amount
  }));

  const reportProductChart = reportBestSellers.slice(0, 8).map(item => ({
    name: item.name,
    units: item.quantity,
    sales: item.total
  }));

  const reportStockChart = [
    { name: "Stock purchased", units: reportStockInUnits },
    { name: "Stock sold", units: reportStockSoldUnits }
  ];
  function navigate(page) {
    setActivePage(page);

    setError("");
    setSuccess("");
    setSelectedReceipt(null);
  }

  function printReceipt() {
    if (selectedReceipt) window.print();
  }

  const selectedReceiptPayments = selectedReceipt
    ? payments.filter(p => p.saleId === selectedReceipt.id)
    : [];

  // Stock age is measured from the time stock was received, not the purchase date.
  // Transfers preserve receivedAt, so moving stock does not make old stock new again.
  function getStockAgeStatus(batch) {
    const received = Date.parse(batch.receivedAt || batch.createdAt || batch.purchaseDate || "");
    if (!Number.isFinite(received) || received <= 0) return "Old Stock";
    return Date.now() - received < 24 * 60 * 60 * 1000 ? "New Stock" : "Old Stock";
  }

  // Value only the quantity recorded as currently available for this product.
  function getProductStockValue(productId) {
    return stockBatches
      .filter(batch =>
        String(batch.productId) === String(productId) &&
        Number(batch.quantityRemaining || 0) > 0
      )
      .reduce((total, batch) =>
        total + Number(batch.quantityRemaining || 0) * Number(batch.unitCost || 0), 0
      );
  }

  // Prefer the actual cost saved on each sale. Do not invent profit for
  // historical sales that have no recorded buying cost.
  function getSaleGrossProfit(sale) {
    if (sale.grossProfit !== undefined && sale.grossProfit !== null && Number.isFinite(Number(sale.grossProfit))) {
      return Number(sale.grossProfit);
    }
    if (sale.costOfGoods !== undefined && sale.costOfGoods !== null && Number.isFinite(Number(sale.costOfGoods))) {
      return Number(sale.total || 0) - Number(sale.costOfGoods);
    }
    if (Array.isArray(sale.stockAllocations) && sale.stockAllocations.length) {
      const cost = sale.stockAllocations.reduce((sum, allocation) =>
        sum + Number(allocation.quantity || 0) * Number(allocation.unitCost || 0), 0
      );
      return Number(sale.total || 0) - cost;
    }
    if (sale.buyingPrice !== undefined && sale.buyingPrice !== null && Number.isFinite(Number(sale.buyingPrice)) && Number(sale.buyingPrice) > 0) {
      return Number(sale.total || 0) - Number(sale.buyingPrice) * Number(sale.quantity || 0);
    }
    return null;
  }
  const stockReportStart = stockReportMode === "monthly"
    ? `${stockReportMonth}-01`
    : stockReportDate;

  const stockReportEnd = (() => {
    if (stockReportMode !== "monthly") return stockReportDate;
    const [year, month] = stockReportMonth.split("-").map(Number);
    const lastDay = new Date(year, month, 0).getDate();
    return `${stockReportMonth}-${String(lastDay).padStart(2, "0")}`;
  })();

  const stockReportDateOf = (record, field) =>
    String(record?.[field] || record?.createdAt || "").slice(0, 10);

  const stockReportRows = products
    .filter(product =>
      stockReportProduct === "all" ||
      String(product.id) === String(stockReportProduct)
    )
    .map(product => {
      const sameProduct = record =>
        String(record?.productId ?? record?.product?.id ?? "") === String(product.id);

      const sameLocation = value =>
        String(value || "Main Shop").trim().toLowerCase() ===
        String(stockReportLocation || "Main Shop").trim().toLowerCase();

      const purchases = stockPurchases.filter(record =>
        sameProduct(record) && sameLocation(record.location)
      );

      const productSales = sales.filter(record =>
        sameProduct(record) && sameLocation(record.location)
      );

      const transfers = stockTransfers.filter(sameProduct);

      // Count only genuine opening-stock additions.
      // Transfers and reclassified batches are excluded.
      const openingStockBatches = stockBatches.filter(batch =>
        sameProduct(batch) &&
        sameLocation(batch.location) &&
        String(batch.batchType || "").toLowerCase() === "opening stock"
      );

      const transferDateOf = record =>
        String(record.transferDate || record.createdAt || "").slice(0, 10);

      const openingStockDateOf = batch =>
        String(batch.createdAt || "").slice(0, 10);

      const inPeriod = date =>
        Boolean(date) && date >= stockReportStart && date <= stockReportEnd;

      const onOrAfterStart = date =>
        Boolean(date) && date >= stockReportStart;

      const sumQuantity = records =>
        records.reduce((sum, record) =>
          sum + Math.max(0, Number(record.quantity) || 0), 0
        );

      const sumOpeningStock = batches =>
        batches.reduce((sum, batch) =>
          sum + Math.max(0, Number(batch.quantityReceived) || 0), 0
        );

      const purchasesAfterStart = sumQuantity(
        purchases.filter(record =>
          onOrAfterStart(stockReportDateOf(record, "purchaseDate"))
        )
      );

      const openingStockAfterStart = sumOpeningStock(
        openingStockBatches.filter(batch =>
          onOrAfterStart(openingStockDateOf(batch))
        )
      );

      const salesAfterStart = sumQuantity(
        productSales.filter(record =>
          onOrAfterStart(stockReportDateOf(record, "createdAt"))
        )
      );

      const transfersInAfterStart = sumQuantity(
        transfers.filter(record =>
          sameLocation(record.toLocation) &&
          onOrAfterStart(transferDateOf(record))
        )
      );

      const transfersOutAfterStart = sumQuantity(
        transfers.filter(record =>
          sameLocation(record.fromLocation) &&
          onOrAfterStart(transferDateOf(record))
        )
      );

      const openingStockReceived = sumOpeningStock(
        openingStockBatches.filter(batch =>
          inPeriod(openingStockDateOf(batch))
        )
      );

      const purchased = sumQuantity(
        purchases.filter(record =>
          inPeriod(stockReportDateOf(record, "purchaseDate"))
        )
      );

      const received = purchased + openingStockReceived;

      const sold = sumQuantity(
        productSales.filter(record =>
          inPeriod(stockReportDateOf(record, "createdAt"))
        )
      );

      const transferIn = sumQuantity(
        transfers.filter(record =>
          sameLocation(record.toLocation) &&
          inPeriod(transferDateOf(record))
        )
      );

      const transferOut = sumQuantity(
        transfers.filter(record =>
          sameLocation(record.fromLocation) &&
          inPeriod(transferDateOf(record))
        )
      );

      const current = getShopStock(product.id, stockReportLocation);

      const opening = current
        - purchasesAfterStart
        - openingStockAfterStart
        + salesAfterStart
        - transfersInAfterStart
        + transfersOutAfterStart;

      const closing = opening
        + received
        - sold
        + transferIn
        - transferOut;

      return {
        ...product,
        opening,
        received,
        sold,
        transferIn,
        transferOut,
        closing,
        current
      };
    });
  if (!authChecked) {
    return <div className="welcome-screen"><p>Checking sign-in...</p></div>;
  }

  if (!hasEntered) {
    return (
      <div className="welcome-screen">
        <div className="welcome-content">
          <div className="welcome-logo"><img src="/favicon.svg" alt="SmartBiz logo" /></div>
          <p className="welcome-label">YOUR BUSINESS PARTNER</p>
          <h1>SmartBiz Manager</h1>
          <h2>Manage your business smarter.</h2>
          <p className="welcome-description">
            Manage your sales, stock, customers, expenses and finances in one place.
          </p>
          <div className="welcome-features">
            <div>Sales and receipts</div>
            <div>Stock and inventory</div>
            <div>Expenses and banking</div>
            <div>Business reports</div>
          </div>
          <button
            className="welcome-start-button"
            onClick={() => {
              localStorage.setItem("smartbiz-welcome-complete", "true");
              setHasEntered(true);
            }}
          >
            Get Started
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
          <p className="welcome-description">
            Use the same email and password as your computer.
          </p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setAuthBusy(true);
              setError("");
              const { error } = await supabase.auth.signInWithPassword({
                email: authEmail.trim(),
                password: authPassword,
              });
              setAuthBusy(false);
              if (error) setError("Sign-in failed: " + error.message);
            }}
            style={{ display: "grid", gap: "12px", maxWidth: 360, margin: "0 auto" }}
          >
            <input type="email" placeholder="Email" required
              value={authEmail} onChange={e => setAuthEmail(e.target.value)} />
            <input type="password" placeholder="Password" required
              value={authPassword} onChange={e => setAuthPassword(e.target.value)} />
            <button className="welcome-start-button" disabled={authBusy}>
              {authBusy ? "Signing in..." : "Sign In"}
            </button>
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
              <button
                key={item.name}
                className={`nav-item ${activePage === item.name ? "active" : ""}`}
                onClick={() => navigate(item.name)}
              >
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
            <button
              key={item.name}
              className={`mobile-nav-item ${activePage === item.name ? "active" : ""}`}
              onClick={() => {
                navigate(item.name);
                setShowMoreMenu(false);
              }}
            >
              <Icon size={21} />
              <span>{item.name}</span>
            </button>
          );
        })}
        <button
          className={`mobile-nav-item ${showMoreMenu ? "active" : ""}`}
          onClick={() => setShowMoreMenu(!showMoreMenu)}
        >
          <span className="more-symbol">ΓÇóΓÇóΓÇó</span>
          <span>More</span>
        </button>
      </nav>

      {showMoreMenu && (
        <div className="mobile-more-menu">
          {menu.slice(4).map(item => {
            const Icon = item.icon;
            return (
              <button
                key={item.name}
                className={`mobile-more-item ${activePage === item.name ? "active" : ""}`}
                onClick={() => {
                  navigate(item.name);
                  setShowMoreMenu(false);
                }}
              >
                <Icon size={19} />
                <span>{item.name}</span>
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
            <span
              className="online-dot"
              style={{
                backgroundColor: cloudStatus === "online" ? "#16a34a" :
                  cloudStatus === "offline" ? "#dc2626" : "#d97706"
              }}
            ></span>
            {cloudStatus === "online" ? "ONLINE" :
              cloudStatus === "offline" ? "OFFLINE" : "CHECKING..."}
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
                <button className="primary-button" onClick={() => navigate("Sales")}>
                  <ShoppingCart size={17} /> Record a Sale
                </button>
              </div>
            </>
          )}

          {/* PRODUCTS */}
          {activePage === "Products" && (
            <>
              <div className="page-heading">
                <div>
                  <h2>Product Management</h2>
                  <p className="muted">Register and manage products.</p>
                </div>
                <button className="primary-button" onClick={() => {
                  setEditingProductId(null);
                  setVariantRows([{ name: "", quantity: "" }]);
                  setForm({ name: "", category: "", sku: "", buyingPrice: "", sellingPrice: "", quantity: "" });
                  setShowForm(!showForm);
                  setError("");
                  setSuccess("");
                }}>
                  <Plus size={18} /> Add Product
                </button>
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
                    {!variantRows.some(row => String(row.name || "").trim()) && (
                      <label>Opening stock quantity *<input type="number" min="0" step="1" name="quantity" value={form.quantity} onChange={updateField} required /></label>
                    )}
                  </div>

                  <div className="variant-section">
    <h4>Product sizes / measurements</h4>
    <p className="muted">Enter the real sizes for this product. When editing an existing product, quantities entered here are assigned from its existing un-sized stock first; only any extra quantity is added as new stock. Existing sales history is preserved.</p>
    {editingProductId !== null && (() => {
      const currentVariants = productVariants.filter(v => String(v.productId) === String(editingProductId));
      return (
        <div style={{ marginBottom: 12 }}>
          <strong>Already registered sizes:</strong>
          {currentVariants.length ? currentVariants.map(v => (
            <span key={v.id} style={{ display: "inline-flex", gap: 6, alignItems: "center", margin: "4px 6px 4px 0", padding: "5px 9px", borderRadius: 16, background: "#eef2ff", color: "#243b83", fontSize: 12, fontWeight: 600 }}>
              {v.name} <span style={{ color: "#475569", fontWeight: 500 }}>({getVariantStock(v.id)} in stock)</span>
            </span>
          )) : <span className="muted"> No sizes registered yet.</span>}
        </div>
      );
    })()}
    <strong>{editingProductId !== null ? "Add more sizes / measurements" : "Enter sizes / measurements"}</strong>
    {variantRows.map((row, index) => (
      <div className="form-grid" key={index}>
        <label>Size or measurement
          <input value={row.name} placeholder="e.g. 4x6" onChange={e => setVariantRows(rows => rows.map((item, i) => i === index ? { ...item, name: e.target.value } : item))} />
        </label>
        <label>{editingProductId !== null ? "Quantity to assign to this size" : "Opening stock quantity"}
          <input type="number" min="0" step="1" value={row.quantity} onChange={e => setVariantRows(rows => rows.map((item, i) => i === index ? { ...item, quantity: e.target.value } : item))} />
        </label>
        {variantRows.length > 1 && (
          <button type="button" className="secondary-button" onClick={() => setVariantRows(rows => rows.filter((_, i) => i !== index))}>Remove size</button>
        )}
      </div>
    ))}
    <button type="button" className="secondary-button" onClick={() => setVariantRows(rows => [...rows, { name: "", quantity: "" }])}>+ Add another size</button>
  </div>
<div className="form-actions">
                    <button type="button" className="secondary-button" onClick={() => setShowForm(false)}>Cancel</button>
                    <button className="primary-button">{editingProductId !== null ? "Update Product" : "Save Product"}</button>
                  </div>
                </form>
              )}

              <div className="table-card">
                <div className="table-heading">
                  <h3>Registered Products</h3>
                  <button className="refresh-button" onClick={loadData}><RefreshCw size={16} /> Refresh</button>
                </div>

                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>No.</th>
                        <th>Product</th>
                        <th>Sizes / measurements</th>
                        
                        <th>Available Stock</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {products.map((p, index) => (
                        <tr key={p.id}>
                          <td>{index + 1}</td>
                          <td><strong>{p.name}</strong><small>{p.category || "Uncategorized"}</small><small style={{ display: "block" }}>Size: {getProductSizeLabel(p.id)}</small></td>
                          <td>
                            {productVariants.filter(v => String(v.productId) === String(p.id)).length > 0
                              ? productVariants.filter(v => String(v.productId) === String(p.id)).map(v => (
                                  <span key={v.id} style={{ display: "inline-flex", gap: 6, alignItems: "center", margin: "2px 6px 2px 0", padding: "5px 9px", borderRadius: 16, background: "#eef2ff", color: "#243b83", fontSize: 12, fontWeight: 600 }}>
                                    {v.name}
                                  </span>
                                ))
                              : <span className="muted">No sizes configured</span>}
                          </td>
                          
                          <td>
                            {(() => {
                              const variants = productVariants.filter(
                                v => String(v.productId) === String(p.id)
                              );
                              const available = variants.length
                                ? getShopStock(p.id, "Main Shop")
                                : Number(p.quantity || 0);
                              return <strong>{available.toLocaleString()}</strong>;
                            })()}
                          </td>
                          <td>
                            <button className="secondary-button" onClick={() => startEditProduct(p)}>
                              Edit
                            </button>
                            <button className="delete-button" onClick={() => deleteProduct(p.id)}>
                              <Trash2 size={17} />
                            </button>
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
                          <td><strong>{p.name}</strong><small>{p.category || "Uncategorized"}</small><small style={{ display: "block" }}>Size: {getProductSizeLabel(p.id)}</small></td>
                          <td>{String(p.deletedAt || "").slice(0, 10)}</td>
                          <td>{p.quantity}</td>
                          <td><button className="secondary-button" onClick={() => openRestoreProduct(p.id)}>Restore</button> <button className="delete-button" onClick={() => openPermanentDeleteProduct(p.id)}>Permanently Delete</button></td>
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
                      <select
                        value={saleForm.location || "Main Shop"}
                        onChange={e => {
                          setSaleForm({ ...saleForm, location: e.target.value, productId: "", productSize: "" });
                          setSaleProductSearch("");
                        }}
                        required
                      >
                        {shopLocations.map(location => <option key={location} value={location}>{location}</option>)}
                      </select>
                    </label>

                    <label>Product *
                      <input
                        type="text"
                        value={saleProductSearch}
                        onChange={e => setSaleProductSearch(e.target.value)}
                        placeholder="Search product by name or size..."
                        style={{ marginBottom: "8px" }}
                      />

                      <select
                        value={saleForm.productId ? (() => {
                          const selectedVariant = selectedProductVariants.find(
                            variant => String(variant.name || "").trim().toLowerCase() ===
                              String(saleForm.productSize || "").trim().toLowerCase()
                          );
                          return selectedVariant
                            ? `variant:${saleForm.productId}:${selectedVariant.id}`
                            : `product:${saleForm.productId}`;
                        })() : ""}
                        onChange={e => {
                          const selectedValue = e.target.value;

                          if (!selectedValue) {
                            setSaleForm(current => ({
                              ...current,
                              productId: "",
                              productSize: "",
                              quantity: "1"
                            }));
                          } else {
                            const [kind, productId, variantId] = selectedValue.split(":");
                            const variant = kind === "variant"
                              ? productVariants.find(v => String(v.id) === String(variantId))
                              : null;

                            setSaleForm(current => ({
                              ...current,
                              productId,
                              productSize: variant ? String(variant.name || "").trim() : "",
                              quantity: "1"
                            }));
                          }

                          setSaleProductSearch("");
                          setError("");
                        }}
                        required
                      >
                        <option value="">Choose a product and size</option>
                        {products
                          .filter(product => {
                            const search = saleProductSearch.trim().toLowerCase();
                            if (!search) return true;

                            const productMatches =
                              String(getDisplayProductName(product) || "")
                                .toLowerCase().includes(search);

                            const sizeMatches = productVariants.some(variant =>
                              String(variant.productId) === String(product.id) &&
                              String(variant.name || "").toLowerCase().includes(search)
                            );

                            return productMatches || sizeMatches;
                          })
                          .map(product => {
                            const location = saleForm.location || "Main Shop";
                            const sizes = productVariants.filter(
                              variant => String(variant.productId) === String(product.id)
                            );

                            if (sizes.length > 0) {
                              return (
                                <optgroup
                                  key={`product-group-${product.id}`}
                                  label={getDisplayProductName(product)}
                                >
                                  {sizes.map(variant => {
                                    const available = getVariantStock(variant.id, location);
                                    return (
                                      <option
                                        key={`variant-${variant.id}`}
                                        value={`variant:${product.id}:${variant.id}`}
                                        disabled={available <= 0}
                                      >
                                        {variant.name} — {available > 0 ? `${available} available` : "No available — Product not available"}
                                      </option>
                                    );
                                  })}
                                </optgroup>
                              );
                            }

                            const available = getShopStock(product.id, location);

                            return (
                              <option
                                key={`product-${product.id}`}
                                value={`product:${product.id}`}
                                disabled={available <= 0}
                              >
                                {getDisplayProductName(product)} — {available > 0 ? `${available} available` : "No available — Product not available"}
                              </option>
                            );
                          })}
                      </select>

                      {products.length === 0 && (
                        <small className="muted" style={{ display: "block", marginTop: "8px" }}>
                          No registered products found. Add a product first.
                        </small>
                      )}

                      {products.length > 0 && !products.some(product => {
                        const location = saleForm.location || "Main Shop";
                        const variants = productVariants.filter(
                          variant => String(variant.productId) === String(product.id)
                        );
                        return variants.length > 0
                          ? variants.some(variant => getVariantStock(variant.id, location) > 0)
                          : getShopStock(product.id, location) > 0;
                      }) && (
                        <small className="muted" style={{ display: "block", marginTop: "8px" }}>
                          Products are registered, but no stock is currently available at this shop.
                        </small>
                      )}

                      {saleProductSearch.trim() && !products.some(product => {
                        const search = saleProductSearch.trim().toLowerCase();
                        return String(getDisplayProductName(product) || "").toLowerCase().includes(search) ||
                          productVariants.some(variant =>
                            String(variant.productId) === String(product.id) &&
                            String(variant.name || "").toLowerCase().includes(search)
                          );
                      }) && (
                        <small className="muted" style={{ display: "block", marginTop: "8px" }}>
                          No matching product found.
                        </small>
                      )}

                      {selectedProduct && (
                        <small className="muted" style={{ display: "block", marginTop: "5px" }}>
                          {selectedProduct.name}
                          {selectedSaleVariant ? ` — Size: ${selectedSaleVariant.name}` : selectedProductVariants.length ? " — Choose a size" : ""}
                          {" | "}
                          {selectedProductVariants.length > 0 && !selectedSaleVariant
                            ? "Choose a size to see its remaining stock"
                            : getSaleAvailableStock() > 0
                              ? `${getSaleAvailableStock()} remaining at ${saleForm.location || "Main Shop"}`
                              : "No available — Product not available"}
                        </small>
                      )}
                    </label>


                    <label>Quantity *
                      <input type="number" min="1" step="1" value={saleForm.quantity}
                        onChange={e => setSaleForm({ ...saleForm, quantity: e.target.value })} required />
                    </label>

                    <label>Unit selling price (UGX)
                      <input
  onMouseDown={() => {
    const active = document.activeElement;
    if (active && active.tagName === "SELECT") {
      active.blur();
    }
  }}
  type="number"
  min="1"
  step="1"
  value={saleForm.sellingPrice}
  onChange={e => setSaleForm(current => ({
    ...current,
    sellingPrice: e.target.value
  }))}
  placeholder="Enter selling price"
  required
/>
                      <small className="muted">Enter your selling price. Selecting a product will not change it.</small>
                    </label>

                    <label>Customer name (optional)
                      <input value={saleForm.customerName}
                        onChange={e => setSaleForm({ ...saleForm, customerName: e.target.value })} />
                    </label>

                    <label>Customer phone (optional)
                      <input value={saleForm.customerPhone}
                        onChange={e => setSaleForm({ ...saleForm, customerPhone: e.target.value })} />
                    </label>

                    <label>Sale type *
                      <select value={saleForm.saleType}
                        onChange={e => setSaleForm({
                          ...saleForm,
                          saleType: e.target.value,
                          amountPaid: e.target.value === "Cash Sale" ? "" : saleForm.amountPaid,
                          financialAccountId: ""
                        })} required>
                        <option value="Cash Sale">Cash</option>
                        <option value="Credit Sale">Credit</option>
                        <option value="Layaway">Layaway</option>
                      </select>
                    </label>

                    {saleForm.saleType !== "Cash Sale" && (
                      <>
                        <label>Initial amount paid (UGX)
                          <input type="number" min="0" step="1" max={saleTotal || undefined}
                            value={saleForm.amountPaid}
                            onChange={e => setSaleForm({ ...saleForm, amountPaid: e.target.value })} />
                        </label>
                        <label>Payment due date
                          <input type="date" value={saleForm.dueDate}
                            onChange={e => setSaleForm({ ...saleForm, dueDate: e.target.value })} />
                        </label>
                      </>
                    )}

                    {amountPaid > 0 && (
                      <>
                        <label>Payment method *
                          <select value={saleForm.paymentMethod}
                            onChange={e => setSaleForm({ ...saleForm, paymentMethod: e.target.value, financialAccountId: "" })} required>
                            <option>Cash</option>
                            <option>MTN Mobile Money</option>
                            <option>Airtel Money</option>
                          </select>
                        </label>
                        <label>Receive payment into account {saleForm.paymentMethod !== "Cash" ? "*" : ""}
                          <select value={saleForm.financialAccountId}
                            onChange={e => setSaleForm({ ...saleForm, financialAccountId: e.target.value })}
                            required={saleForm.paymentMethod !== "Cash"}>
                            <option value="">Choose receiving account</option>
                            {financialAccounts.filter(account =>
                              saleForm.paymentMethod === "Cash"
                                ? account.type === "Cash"
                                : saleForm.paymentMethod === "MTN Mobile Money"
                                  ? account.type === "Mobile Money" && String(account.provider || "").toLowerCase().includes("mtn")
                                  : account.type === "Mobile Money" && String(account.provider || "").toLowerCase().includes("airtel")
                            ).map(account => (
                              <option key={account.id} value={account.id}>{account.name}</option>
                            ))}
                          </select>
                        </label>
                      </>
                    )}
                  </div>

                  <div className="sale-summary">
                    <div><span>Quantity x unit price</span><strong>{saleQuantity} x {money(Number(saleForm.sellingPrice) || 0)}</strong></div>
                    <div><span>Total sale (calculated)</span><strong>{money(saleTotal)}</strong></div>
                    <div><span>{fifoPreview.costKnown && fifoPreview.available ? "Actual FIFO buying cost" : "Buying cost (not verified)"}</span><strong>{money(previewBuyingCost)}</strong></div>
                    <div><span>Expected gross profit / loss {fifoPreview.costKnown && fifoPreview.available ? "" : "(estimate only)"}</span><strong className={saleProfit < 0 ? "debt" : "profit"}>{money(saleProfit)}</strong></div>
                    <div><span>Amount paid</span><strong>{money(amountPaid)}</strong></div>
                    <div><span>Customer balance</span><strong>{money(remainingBalance)}</strong></div>
                  </div>

                  

                  <div className="form-actions">
                    <button type="button" className="secondary-button"
                      onClick={() => { setSaleForm(emptySale); setSaleProductSearch(""); setError(""); }}>
                      Clear Form
                    </button>
                    <button type="submit" className="primary-button" disabled={!selectedProduct}>
                      <ShoppingCart size={18} /> Save Transaction
                    </button>
                  </div>
                </form>
              ) : (
                <div className="welcome-card sale-success-card">
                  <div style={{ fontSize: "42px", marginBottom: "12px" }}>✓</div>
                  <h3>Sale saved successfully</h3>
                  <p>{success || "Your transaction has been recorded."}</p>
                  <p className="muted">Your stock and sales records have been updated.</p>
                  <button type="button" className="primary-button"
                    onClick={() => { setSaleForm(emptySale); setSaleProductSearch(""); setSaleFormOpen(true); setError(""); setSuccess(""); }}>
                    <Plus size={18} /> New Sale
                  </button>
                </div>
              )}

              <div className="cards">
                <div className="card"><p>Recorded transactions</p><h2>{sales.length}</h2></div>
                <div className="card"><p>Total sales revenue</p><h2>{money(totalSales)}</h2></div>
                <div className="card"><p>Gross profit</p><h2 className="profit">{money(totalProfit)}</h2></div>
                <div className="card"><p>Customer balances</p><h2 className="debt">{money(totalOutstanding)}</h2></div>
              </div>

              <div className="table-card">
                <h3>Sales History</h3>                <p className="muted">Review your transactions by date or month.</p>
                <div className="form-actions" style={{ flexWrap: "wrap", gap: "8px", marginBottom: "14px" }}>
                  <button type="button" className={salesHistoryView === "today" ? "primary-button" : "secondary-button"} onClick={() => { setSalesHistoryView("today"); setSalesHistoryPage(1); }}>Today</button>
                  <button type="button" className={salesHistoryView === "daily" ? "primary-button" : "secondary-button"} onClick={() => { setSalesHistoryView("daily"); setSalesHistoryPage(1); }}>Daily</button>
                  <button type="button" className={salesHistoryView === "monthly" ? "primary-button" : "secondary-button"} onClick={() => { setSalesHistoryView("monthly"); setSalesHistoryPage(1); }}>Monthly</button>
                  <button type="button" className={salesHistoryView === "all" ? "primary-button" : "secondary-button"} onClick={() => { setSalesHistoryView("all"); setSalesHistoryPage(1); }}>All History</button>
                </div>
                <div className="form-grid" style={{ marginBottom: "12px" }}>
                  {salesHistoryView === "daily" && <label>Choose date<input type="date" value={salesHistoryDate} onChange={e => { setSalesHistoryDate(e.target.value); setSalesHistoryPage(1); }} /></label>}
                  {salesHistoryView === "monthly" && <label>Choose month<input type="month" value={salesHistoryMonth} onChange={e => { setSalesHistoryMonth(e.target.value); setSalesHistoryPage(1); }} /></label>}
                  <label>Search receipt, product or customer<input type="search" value={salesHistorySearch} placeholder="Search sales history..." onChange={e => { setSalesHistorySearch(e.target.value); setSalesHistoryPage(1); }} /></label>
                </div>
                <p className="muted">Showing {salesHistoryFiltered.length === 0 ? 0 : (salesHistoryPage - 1) * salesHistoryPageSize + 1}–{Math.min(salesHistoryPage * salesHistoryPageSize, salesHistoryFiltered.length)} of {salesHistoryFiltered.length} transactions</p>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr><th>Date</th><th>Receipt</th><th>Product</th><th>Size / Measurement</th><th>Customer</th><th>Shop</th><th>Qty</th><th>Unit price</th><th>Total</th><th>Paid</th><th>Balance</th></tr>
                    </thead>
                    <tbody>
                      {salesHistoryPageRows.map(sale => (
                        <tr key={sale.id}>
                          <td>{String(sale.createdAt || "").slice(0, 10)}</td>
                          <td>{sale.receiptNumber || "ΓÇö"}</td>
                          <td>{sale.productName || "ΓÇö"}</td>
                          <td>{sale.productSize || "ΓÇö"}</td>
                          <td>{sale.customerName || "Walk-in customer"}</td>
                          <td>{sale.location || "Main Shop"}</td>
                          <td>{sale.quantity}</td>
                          <td>{money(sale.sellingPrice)}</td>
                          <td>{money(sale.total)}</td>
                          <td>{money(sale.amountPaid)}</td>
                          <td>{money(sale.balance)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {salesHistoryFiltered.length === 0 && <p>No sales found for this selection.</p>}
                </div>
                              <div className="form-actions" style={{ justifyContent: "space-between", marginTop: "14px" }}>
                  <span className="muted">Page {salesHistoryPage} of {salesHistoryPageCount}</span>
                  <div className="form-actions">
                    <button type="button" className="secondary-button" disabled={salesHistoryPage <= 1} onClick={() => setSalesHistoryPage(p => Math.max(1, p - 1))}>Previous</button>
                    <button type="button" className="primary-button" disabled={salesHistoryPage >= salesHistoryPageCount} onClick={() => setSalesHistoryPage(p => Math.min(salesHistoryPageCount, p + 1))}>Next</button>
                  </div>
                </div></div>
            </>
          )}

          {/* EXPENSES */}
          {activePage === "Expenses" && (
            <>
              <div className="page-heading">
                <div>
                  <h2>Expense Management</h2>
                  <p className="muted">Record and manage business expenses.</p>
                </div>
              </div>

              <div className="cards">
                <div className="card">
                  <p>Total Expenses</p>
                  <h2 className="debt">
                    {money(expenses.reduce((sum, item) => sum + Number(item.amount || 0), 0))}
                  </h2>
                </div>
                <div className="card">
                  <p>Expense Records</p>
                  <h2>{expenses.length}</h2>
                </div>
              </div>

              <div className="table-card" style={{ marginTop: "20px" }}>
                <h3>Record New Expense</h3>
                <form onSubmit={recordExpense}>
                  <div className="form-grid">
                    <label>
                      Description
                      <input
                        type="text"
                        value={expenseForm.description}
                        onChange={e => setExpenseForm(current => ({ ...current, description: e.target.value }))}
                        placeholder="e.g. Transport"
                        required
                      />
                    </label>

                    <label>
                      Category
                      <input
                        type="text"
                        value={expenseForm.category}
                        onChange={e => setExpenseForm(current => ({ ...current, category: e.target.value }))}
                        placeholder="e.g. Rent, Transport, Utilities"
                      />
                    </label>

                    <label>
                      Amount (UGX)
                      <input
                        type="number"
                        min="1"
                        step="1"
                        value={expenseForm.amount}
                        onChange={e => setExpenseForm(current => ({ ...current, amount: e.target.value }))}
                        required
                      />
                    </label>

                    <label>
                      Payment Method
                      <select
                        value={expenseForm.paymentMethod}
                        onChange={e => setExpenseForm(current => ({ ...current, paymentMethod: e.target.value }))}
                      >
                        <option value="Cash">Cash</option>
                        <option value="Mobile Money">Mobile Money</option>
                        <option value="Bank">Bank</option>
                      </select>
                    </label>

                    <label>
                      Expense Date
                      <input
                        type="date"
                        value={expenseForm.date}
                        onChange={e => setExpenseForm(current => ({ ...current, date: e.target.value }))}
                        required
                      />
                    </label>
                  </div>

                  <button type="submit" className="primary-button">
                    Record Expense
                  </button>
                </form>
              </div>

              <div className="table-card" style={{ marginTop: "20px" }}>
                <h3>Expense Records</h3>
                {expenses.length === 0 ? (
                  <p>No expenses have been recorded yet.</p>
                ) : (
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Description</th>
                          <th>Category</th>
                          <th>Payment Method</th>
                          <th>Amount (UGX)</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {expenses.map(expense => (
                          <tr key={expense.id}>
                            <td>{expense.expenseDate || expense.date || "ΓÇö"}</td>
                            <td>{expense.description || "ΓÇö"}</td>
                            <td>{expense.category || "ΓÇö"}</td>
                            <td>{expense.paymentMethod || "Cash"}</td>
                            <td>{money(Number(expense.amount || 0))}</td>
                            <td>
                              <button
                                type="button"
                                onClick={() => requestDeleteExpense(expense.id)}
                                disabled={!navigator.onLine || cloudStatus !== "online"}
                              >
                                Delete
                              </button>
                            </td>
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
                    <label>
                      Owner Email
                      <input
                        type="email"
                        value={deleteEmail}
                        onChange={e => setDeleteEmail(e.target.value)}
                        required
                      />
                    </label>
                    <label>
                      Owner Password
                      <input
                        type="password"
                        value={deletePassword}
                        onChange={e => setDeletePassword(e.target.value)}
                        required
                      />
                    </label>
                    <button type="submit" className="primary-button" disabled={deleteBusy}>
                      {deleteBusy ? "Verifying..." : "Confirm Deletion"}
                    </button>
                    <button type="button" onClick={cancelDeleteExpense} disabled={deleteBusy}>
                      Cancel
                    </button>
                  </form>
                </div>
              )}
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
                      {(() => {
                        const matched = products.find(product => String(product.id) === String(item.productId));
                        const sizeOptions = matched ? productVariants.filter(variant => String(variant.productId) === String(matched.id)) : [];
                        return sizeOptions.length > 0 ? (
                          <label>Size / Measurement *
                            <select value={item.variantId || ""} onChange={e => updatePurchaseItem(index, "variantId", e.target.value)} required>
                              <option value="">Choose size</option>
                              {sizeOptions.map(variant => <option key={variant.id} value={variant.id}>{variant.name}</option>)}
                            </select>
                          </label>
                        ) : null;
                      })()}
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
                    <thead><tr><th>Date</th><th>Supplier</th><th>Product</th><th>Size / Measurement</th><th>Shop</th><th>Qty</th><th>Buying Price</th><th>Total Cost</th><th>Action</th></tr></thead>
                    <tbody>
                      {stockPurchases.map(p => (
                        <tr key={p.id}>
                          <td>{p.purchaseDate}</td><td>{p.supplierName}</td><td>{p.productName}</td><td>{p.productSize || "—"}</td><td>{p.location || "Main Shop"}</td><td>{p.quantity}</td><td><strong>{money(p.total)}</strong></td>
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

          {/* STOCK SOLD */}

          {activePage === "Stock Sold" && (
            <>
              <h2>Stock Sold</h2>
              <p className="muted">A separate record of every completed sale and the stock quantity sold.</p>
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
                          <td>{String(sale.createdAt || "").slice(0, 10)}</td><td>{sale.receiptNumber}</td><td>{sale.customerName}</td><td>{sale.productName}</td><td>{sale.productSize || "ΓÇö"}</td><td>{sale.location || "Main Shop"}</td><td>{sale.quantity}</td><td>{money(sale.sellingPrice)}</td><td>{money(sale.total)}</td><td>{money(sale.costOfGoods)}</td><td className="profit">{money(sale.grossProfit)}</td><td>{money(sale.amountPaid)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {sales.length === 0 && <p>No stock sold yet.</p>}
                </div>
              </div>
            </>
          )}

          {/* INVENTORY */}
          {activePage === "Inventory" && (
            <>
              <h2>Inventory Overview</h2>
              <p className="muted">See the stock held at each shop. Transfers reduce the sending shop and increase the receiving shop automatically.</p>





              <div className="cards">
                <div className="card">
                  <p>Total Stock Across All Shops</p>
                  <h2>{totalUnits}</h2>
                  <small>Combined business inventory</small>
                </div>
                <div className="card">
                  <p>Products In Stock</p>
                  <h2 style={{ color: "#16a34a" }}>{inStockProducts.length}</h2>
                  <small>More than 5 units remaining</small>
                </div>
                <div className="card">
                  <p>Low Stock</p>
                  <h2 style={{ color: "#d97706" }}>{lowStockProducts.length}</h2>
                  <small>Products with 1 to 5 units available</small>
                </div>
                <div className="card">
                  <p>Out of Stock</p>
                  <h2 style={{ color: "#dc2626" }}>{outOfStockProducts.length}</h2>
                  <small>Products with zero remaining</small>
                </div>
              </div>

              <div className="table-card" style={{ marginTop: "20px", padding: "20px" }}>
  <div className="table-heading">
    <div>
      <h3>Available Stock</h3>
      <p className="muted">Open the full stock list to check quantities and stock value at each shop.</p>
    </div>
    <button
      onClick={() => navigate("Available Stock")}
      style={{
        background: "linear-gradient(135deg, #1d4ed8, #2563eb)",
        color: "#ffffff",
        border: "none",
        borderRadius: "10px",
        padding: "13px 22px",
        fontWeight: 700,
        fontSize: "14px",
        cursor: "pointer",
        boxShadow: "0 4px 12px rgba(37, 99, 235, 0.22)",
        transition: "transform 0.2s ease, box-shadow 0.2s ease"
      }}
    >
      View Available Stock →
    </button>
  </div>
</div><div className="table-card" style={{ marginTop: "20px" }}>
                <div className="table-card inventory-report-card" style={{ marginTop: "20px", padding: "20px" }}>
                  <h3>Stock Movement Report</h3>
                  <p className="muted">
                    Review opening stock, stock received, sales, transfers and closing stock for a selected period.
                  </p>

                  <div style={{ display: "flex", gap: "12px", flexWrap: "wrap", margin: "16px 0" }}>
                    <select
                      value={stockReportMode}
                      onChange={e => setStockReportMode(e.target.value)}
                      style={{ padding: "10px", border: "1px solid #d1d5db", borderRadius: "8px" }}
                    >
                      <option value="daily">Daily report</option>
                      <option value="monthly">Monthly report</option>
                    </select>

                    {stockReportMode === "daily" ? (
                      <input
                        type="date"
                        value={stockReportDate}
                        onChange={e => setStockReportDate(e.target.value)}
                        style={{ padding: "10px", border: "1px solid #d1d5db", borderRadius: "8px" }}
                      />
                    ) : (
                      <input
                        type="month"
                        value={stockReportMonth}
                        onChange={e => setStockReportMonth(e.target.value)}
                        style={{ padding: "10px", border: "1px solid #d1d5db", borderRadius: "8px" }}
                      />
                    )}

                    <select
                      value={stockReportProduct}
                      onChange={e => setStockReportProduct(e.target.value)}
                      style={{ padding: "10px", border: "1px solid #d1d5db", borderRadius: "8px" }}
                    >
                      <option value="all">All products</option>
                      {products.map(product => (
                        <option key={product.id} value={String(product.id)}>{product.name}</option>
                      ))}
                    </select>

                    <select
                      value={stockReportLocation}
                      onChange={e => setStockReportLocation(e.target.value)}
                      style={{ padding: "10px", border: "1px solid #d1d5db", borderRadius: "8px" }}
                    >
                      {shopLocations.map(location => (
                        <option key={location} value={location}>{location}</option>
                      ))}
                    </select>
                  </div>

                  <div style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
                    gap: "14px",
                    margin: "16px 0"
                  }}>
                    {[
                      {
                        label: "Total Stock Value",
                        value: money(stockBatches
                          .filter(batch =>
                            stockReportRows.some(row => String(row.id) === String(batch.productId)) &&
                            normalizeLocation(batch.location || "Main Shop") === normalizeLocation(stockReportLocation) &&
                            Number(batch.quantityRemaining || 0) > 0
                          )
                          .reduce((sum, batch) =>
                            sum + Number(batch.quantityRemaining || 0) * Number(batch.unitCost || 0), 0
                          )),
                        note: "Current remaining stock at FIFO cost"
                      },
                      {
                        label: "Opening Stock",
                        value: stockReportRows.reduce((sum, row) => sum + Number(row.opening || 0), 0).toLocaleString(),
                        note: "Reconstructed from recorded movements"
                      },
                      {
                        label: "Stock Received",
                        value: stockReportRows.reduce((sum, row) => sum + Number(row.received || 0), 0).toLocaleString(),
                        note: "Purchases in the selected period"
                      },
                      {
                        label: "Stock Sold",
                        value: stockReportRows.reduce((sum, row) => sum + Number(row.sold || 0), 0).toLocaleString(),
                        note: "Recorded sales in the selected period"
                      },
                      {
                        label: "Stock Adjustments",
                        value: "Not tracked",
                        note: "No separate adjustment records are available"
                      },
                      {
                        label: "Closing Stock",
                        value: stockReportRows.reduce((sum, row) => sum + Number(row.closing || 0), 0).toLocaleString(),
                        note: "Reconstructed from recorded movements"
                      }
                    ].map(card => (
                      <div key={card.label} style={{
                        padding: "16px",
                        border: "1px solid #e2e8f0",
                        borderRadius: "12px",
                        background: "#ffffff",
                        minHeight: "112px",
                        boxShadow: "0 1px 3px rgba(15, 23, 42, 0.05)"
                      }}>
                        <small style={{
                          color: "#64748b",
                          fontWeight: 600,
                          display: "block",
                          marginBottom: "10px"
                        }}>{card.label}</small>
                        <div style={{
                          fontSize: "21px",
                          fontWeight: 750,
                          color: "#0f172a",
                          overflowWrap: "anywhere"
                        }}>{card.value}</div>
                        <small style={{
                          color: "#94a3b8",
                          display: "block",
                          marginTop: "8px",
                          fontSize: "11px"
                        }}>{card.note}</small>
                      </div>
                    ))}
                  </div>

                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Product</th>
                          <th>Sizes</th>
                          <th>Opening</th>
                          <th>Received</th>
                          <th>Sold / Reduced</th>
                          <th>Transfer In</th>
                          <th>Transfer Out</th>
                          <th>Closing</th>
                          <th>Current Stock</th>
                        </tr>
                      </thead>
                      <tbody>
                        {stockReportRows.map(row => (
                          <tr key={row.id}>
                            <td><strong>{row.name}</strong></td>
                            <td>
                              {productVariants
                                .filter(variant => String(variant.productId) === String(row.id))
                                .map(variant => variant.name)
                                .filter(Boolean)
                                .join(", ") || "Unassigned"}
                            </td>
                            <td>{Number(row.opening).toLocaleString()}</td>
                            <td>{Number(row.received).toLocaleString()}</td>
                            <td>{Number(row.sold).toLocaleString()}</td>
                            <td>{Number(row.transferIn).toLocaleString()}</td>
                            <td>{Number(row.transferOut).toLocaleString()}</td>
                            <td><strong>{Number(row.closing).toLocaleString()}</strong></td>
                            <td><strong>{Number(row.current).toLocaleString()}</strong></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {stockReportRows.length === 0 && (
                      <p style={{ padding: "16px", textAlign: "center" }}>No products found.</p>
                    )}
                  </div>

                  <p className="muted" style={{ marginTop: "12px", fontSize: "12px" }}>
                    Opening and closing figures are reconstructed from recorded purchases, sales and transfers.
                    Older movements that were never recorded may cause differences. Size-level current quantities
                    are shown in the table below.
                  </p>
                </div>
                <h3 className="inventory-size-heading">Inventory by Product Size / Measurement</h3>
                <p className="muted">Each size is listed separately with its actual remaining quantity at each shop.</p>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Product</th><th>Size / Measurement</th><th>Total Remaining</th>
                        {shopLocations.map(location => <th key={location}>{location}</th>)}
                        <th>Remaining Stock Value (FIFO)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {productVariants.map(variant => {
                        const product = products.find(item => String(item.id) === String(variant.productId));
                        if (!product) return null;
                        const totalRemaining = getVariantStock(variant.id);
                        const sizeValue = stockBatches
                          .filter(batch => {
                            const sameVariant = String(batch.variantId) === String(variant.id);
                            const sameLegacySize = !batch.variantId &&
                              String(batch.productId) === String(variant.productId) &&
                              normalizeProductSize(batch.productSize || batch.size) === normalizeProductSize(variant.name);
                            return (sameVariant || sameLegacySize) && Number(batch.quantityRemaining || 0) > 0;
                          })
                          .reduce((sum, batch) => sum + Number(batch.quantityRemaining || 0) * Number(batch.unitCost || 0), 0);
                        return (
                          <tr key={variant.id}>
                            <td><strong>{product.name}</strong></td>
                            <td>{variant.name || "—"}</td>
                            <td><strong>{totalRemaining}</strong></td>
                            {shopLocations.map(location => (
                              <td key={location}>{getVariantStock(variant.id, location)}</td>
                            ))}
                            <td>{money(sizeValue)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {productVariants.length === 0 && <p>No product sizes / measurements have been registered yet.</p>}
                </div>
              </div>

              <div className="table-card">
                <h3>FIFO Stock Batches</h3>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Purchase date</th><th>Product</th><th>Size / Measurement</th><th>Supplier</th>
                        <th>Shop</th><th>Stock age</th><th>Original quantity</th><th>Remaining quantity</th>
                        <th>Unit cost</th><th>Remaining value</th>
                      </tr>
                    </thead>
                    <tbody>
                      {stockBatches
                        .slice()
                        .sort((a, b) =>
                          String(a.purchaseDate).localeCompare(String(b.purchaseDate)) ||
                          a.id - b.id
                        )
                        .map(b => (
                          <tr key={b.id}>
                            <td>{b.purchaseDate}</td>
                            <td>{products.find(p => String(p.id) === String(b.productId))?.name || "Product"}</td>
                            <td>{productVariants.find(v => String(v.id) === String(b.variantId))?.name || b.productSize || b.size || stockPurchases.find(p => String(p.id) === String(b.purchaseId))?.productSize || (productVariants.filter(v => String(v.productId) === String(b.productId)).length === 1 ? productVariants.find(v => String(v.productId) === String(b.productId))?.name : null) || "—"}</td>
                            <td>{b.supplierName}</td>
                            <td>{b.location || "Main Shop"}</td>
                            <td><span className={getStockAgeStatus(b) === "New Stock" ? "profit" : "muted"}>{getStockAgeStatus(b)}</span></td>
                            <td>{b.quantityReceived}</td>
                            <td>{b.quantityRemaining}</td>
                            <td>{money(b.unitCost)}</td>
                            <td>{money(Number(b.quantityRemaining || 0) * Number(b.unitCost || 0))}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                  {stockBatches.length === 0 && <p>No stock batches found.</p>}
                </div>
              </div>


            
              <div className="table-card" style={{ marginTop: "24px" }}>
                <h3>Stock Movement History</h3>
                <p className="muted">This shows exactly why stock is reducing. Look at the "Type" column.</p>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Product</th>
                        <th>Type</th>
                        <th>Quantity Change</th>
                        <th>Shop</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[
                        ...stockPurchases.map(p => ({
                          date: p.purchaseDate || p.createdAt,
                          product: `${p.productName}${p.productSize ? ` (${p.productSize})` : ""}`,
                          type: "Stock In (Purchase)",
                          qty: "+" + p.quantity,
                          shop: p.location || "Main Shop"
                        })),
                        ...sales.map(s => ({
                          date: s.createdAt,
                          product: `${s.productName}${s.productSize ? ` (${s.productSize})` : ""}`,
                          type: "Sale (Sold)",
                          qty: "-" + s.quantity,
                          shop: s.location || "Main Shop"
                        })),
                        ...stockTransfers.map(t => ({
                          date: t.transferDate,
                          product: t.productName,
                          type: "Transfer Out",
                          qty: "-" + t.quantity,
                          shop: t.fromLocation
                        })),
                        ...stockTransfers.map(t => ({
                          date: t.transferDate,
                          product: t.productName,
                          type: "Transfer In",
                          qty: "+" + t.quantity,
                          shop: t.toLocation
                        }))
                      ]
                      .sort((a, b) => new Date(b.date) - new Date(a.date))
                      .slice(0, 50)
                      .map((log, index) => (
                        <tr key={index}>
                          <td>{new Date(log.date).toLocaleDateString()}</td>
                          <td>{log.product}</td>
                          <td style={{ color: log.qty.startsWith("-") ? "#dc2626" : "#16a34a", fontWeight: "bold" }}>
                            {log.type}
                          </td>
                          <td style={{ color: log.qty.startsWith("-") ? "#dc2626" : "#16a34a", fontWeight: "bold" }}>
                            {log.qty}
                          </td>
                          <td>{log.shop}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
</>
          )}

          {/* AVAILABLE STOCK PAGE */}
{activePage === "Available Stock" && (
  <>
    <div className="page-heading">
      <div>
        <h2>Available Stock by Shop</h2>
        <p className="muted">Check product quantities, stock status and actual FIFO stock value.</p>
      </div>
      <button className="refresh-button" onClick={() => navigate("Inventory")}>
        Back to Inventory
      </button>
    </div>
<div className="table-card">
                <div className="table-heading">
                  <div>
                    <h3>Stock by Shop</h3>
                    <p className="muted">
                      Each shop has its own quantity. The total is the combined stock across all locations.
                    </p>
                  </div>
                  <button className="refresh-button" onClick={loadData}>
                    <RefreshCw size={16} /> Refresh
                  </button>
                </div>

                <div style={{
                  display: "flex",
                  gap: "12px",
                  flexWrap: "wrap",
                  margin: "16px 0"
                }}>
                  <input
                    type="search"
                    placeholder="Search product, category or code..."
                    value={stockSearch}
                    onChange={e => setStockSearch(e.target.value)}
                    style={{
                      flex: "1 1 240px",
                      minWidth: 0,
                      padding: "12px",
                      border: "1px solid #d1d5db",
                      borderRadius: "8px"
                    }}
                  />

                  <select
                    value={stockFilter}
                    onChange={e => setStockFilter(e.target.value)}
                    style={{
                      flex: "0 1 190px",
                      padding: "12px",
                      border: "1px solid #d1d5db",
                      borderRadius: "8px"
                    }}
                  >
                    <option value="All">All stock</option>
                    <option value="In Stock">In stock</option>
                    <option value="Low Stock">Low stock</option>
                    <option value="Out of Stock">Out of stock</option>
                  </select>
                </div>

                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Product</th>
                        <th>Category</th>
                        <th>Total Stock</th>
                        {shopLocations.map(location => <th key={location}>{location}</th>)}
                        <th>Stock Status</th>
                        <th>Actual FIFO Stock Value</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredStockProducts.map(p => {
                        const quantity = getProductAvailableUnits(p.id);
                        const status = quantity <= 0
                          ? "Out of Stock"
                          : quantity <= 5
                            ? "Low Stock"
                            : "In Stock";

                        const statusStyle = status === "Out of Stock"
                          ? { background: "#fee2e2", color: "#b91c1c" }
                          : status === "Low Stock"
                            ? { background: "#fef3c7", color: "#92400e" }
                            : { background: "#dcfce7", color: "#166534" };

                        return (
                          <tr key={p.id}>
                            <td>
                              <strong>{p.name}</strong>
                              <small>{p.sku || "No product code"}</small>
                              <small style={{ display: "block", marginTop: "4px", whiteSpace: "normal" }}>
                                Sizes: {productVariants.some(v => String(v.productId) === String(p.id))
                                  ? productVariants
                                      .filter(v => String(v.productId) === String(p.id))
                                      .map(v => v.name)
                                      .join(", ")
                                  : "Not configured"}
                              </small>
                            </td>
                            <td>{p.category || "Uncategorized"}</td>
                            <td>
                              <strong style={{
                                fontSize: "16px",
                                color: quantity <= 0 ? "#dc2626" : "inherit"
                              }}>
                                {quantity}
                              </strong>
                            </td>
                            {shopLocations.map(location => {
                              const shopQuantity = getShopStock(p.id, location);
                              return (
                                <td key={location}>
                                  <strong style={{ color: shopQuantity <= 0 ? "#9ca3af" : "inherit" }}>
                                    {shopQuantity}
                                  </strong>
                                </td>
                              );
                            })}
                            <td>
                              <span style={{
                                ...statusStyle,
                                display: "inline-block",
                                padding: "5px 10px",
                                borderRadius: "20px",
                                fontSize: "11px",
                                fontWeight: 700,
                                whiteSpace: "nowrap"
                              }}>
                                {status}
                              </span>
                            </td>
                            <td>{money(getProductStockValue(p.id))}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>

                  {filteredStockProducts.length === 0 && (
                    <p style={{ padding: "20px", textAlign: "center" }}>
                      No products match your search or stock filter.
                    </p>
                  )}
                </div>
              </div>
                </>
)}
{/* MOVE STOCK */}
          {activePage === "Move Stock" && (
            <>
              <div className="page-heading">
                <div>
                  <h2>Stock Transfers</h2>
                  <p className="muted">
                    Move goods between your business locations. Stock decreases at the sending shop and increases at the receiving shop automatically.
                  </p>
                </div>
              </div>

              <div className="form-card">
                <h3>Record a Stock Transfer</h3>
                <p className="muted">Choose the product, sending shop, receiving shop and quantity. The system updates both shop balances and keeps a transfer record.</p>

                <form onSubmit={recordStockTransfer}>
                  <div className="form-grid">
                    <label>
                      Select Product
                      <select
                        required
                        value={transferForm.productId}
                        onChange={e => setTransferForm({
                          ...transferForm,
                          productId: e.target.value
                        })}
                      >
                        <option value="">Choose a product</option>
                        {products.map(product => (
                          <option key={product.id} value={product.id}>
                            {product.name} — Size: {getProductSizeLabel(product.id)}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label>
                      Sending shop
                      <input
                        list="transfer-shop-locations"
                        value={transferForm.fromLocation}
                        onChange={e => setTransferForm({ ...transferForm, fromLocation: e.target.value })}
                        placeholder="e.g. Main Shop"
                        required
                      />
                    </label>

                    <label>
                      Receiving shop
                      <input
                        list="transfer-shop-locations"
                        value={transferForm.toLocation}
                        onChange={e => setTransferForm({ ...transferForm, toLocation: e.target.value })}
                        placeholder="e.g. Second Shop"
                        required
                      />
                    </label>

                    <label>
                      Quantity
                      <input
                        type="number"
                        min="1"
                        step="1"
                        required
                        value={transferForm.quantity}
                        onChange={e => setTransferForm({
                          ...transferForm,
                          quantity: e.target.value
                        })}
                        placeholder="Enter quantity"
                      />
                    </label>

                    <label>
                      Available at sending shop
                      <input
                        value={transferForm.productId
                          ? getShopStock(Number(transferForm.productId), transferForm.fromLocation || "Main Shop")
                          : "Select a product"}
                        readOnly
                      />
                    </label>

                    <label>
                      Transfer Date
                      <input
                        type="date"
                        required
                        value={transferForm.transferDate}
                        onChange={e => setTransferForm({
                          ...transferForm,
                          transferDate: e.target.value
                        })}
                      />
                    </label>
                  </div>
                  <datalist id="transfer-shop-locations">
                    {shopLocations.map(location => <option key={location} value={location} />)}
                  </datalist>

                  <button type="submit" className="primary-button">
                    <ArrowLeftRight size={17} />
                    Transfer Stock
                  </button>
                </form>
              </div>

              <div className="table-card">
                <h3>Stock Transfer History</h3>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Product</th>
                        <th>Sending shop</th>
                        <th>Receiving shop</th>
                        <th>Quantity</th>
                      </tr>
                    </thead>
                    <tbody>
                      {stockTransfers.map(transfer => (
                        <tr key={transfer.id}>
                          <td>{transfer.transferDate}</td>
                          <td>{transfer.productName} {transfer.productSize ? `(${transfer.productSize})` : ""}</td>
                          <td>{transfer.fromLocation}</td>
                          <td>{transfer.toLocation}</td>
                          <td>{transfer.quantity}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  {stockTransfers.length === 0 && (
                    <p>No stock transfers recorded yet.</p>
                  )}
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
              <div className="page-heading no-print">
                <div>
                  <h2>Customer Receipts</h2>
                  <p className="muted">View and print previous sales receipts.</p>
                </div>

                <select className="receipt-select" value={receiptWidth} onChange={e => setReceiptWidth(e.target.value)}>
                  <option value="thermal-58">58mm Thermal</option>
                  <option value="thermal-80">80mm Thermal</option>
                  <option value="a4">A4 Paper</option>
                </select>
              </div>

              <div className="table-card no-print">
                <h3>Sales Receipts</h3>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr><th>Receipt</th><th>Customer</th><th>Shop</th><th>Type</th><th>Total</th><th>Paid</th><th>Balance</th><th>Action</th></tr>
                    </thead>
                    <tbody>
                      {sales.map(s => (
                        <tr key={s.id}>
                          <td>{s.receiptNumber}</td><td>{s.customerName}</td>
                          <td>{s.location || "Main Shop"}</td><td>{s.saleType}</td><td>{money(s.total)}</td>
                          <td>{money(s.amountPaid)}</td><td>{money(s.balance)}</td>
                          <td>
                            <button className="primary-button" onClick={() => setSelectedReceipt(s)}>
                              <Eye size={16} /> View
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {selectedReceipt && (
                <div className="receipt-paper-container">
                  <div className={`receipt-paper ${receiptWidth}`}>
                    <div className="receipt-business">
                      <h2>SMARTBIZ BUSINESS</h2>
                      <p>CUSTOMER SALES RECEIPT</p>
                      <p>Uganda</p>
                    </div>

                    <hr />
                    <p><strong>Receipt:</strong> {selectedReceipt.receiptNumber}</p>
                    <p><strong>Date:</strong> {new Date(selectedReceipt.createdAt).toLocaleString()}</p>
                    <p><strong>Customer:</strong> {selectedReceipt.customerName}</p>
                    <p><strong>Shop:</strong> {selectedReceipt.location || "Main Shop"}</p>
                    <p><strong>Phone:</strong> {selectedReceipt.customerPhone || "Not provided"}</p>
                    <p><strong>Transaction:</strong> {selectedReceipt.saleType}</p>
                    <hr />

                    <table>
                      <thead><tr><th>Product</th><th>Size / Measurement</th><th>Qty</th><th>Price</th></tr></thead>
                      <tbody>
                        <tr>
                          <td>{selectedReceipt.productName}</td>
                          <td>{selectedReceipt.productSize || "—"}</td>
                          <td>{selectedReceipt.quantity}</td>
                          <td>{money(selectedReceipt.sellingPrice)}</td>
                        </tr>
                      </tbody>
                    </table>

                    <hr />

                    <div className="receipt-total">
                      <p>Total: <strong>{money(selectedReceipt.total)}</strong></p>
                      <p>Paid: <strong>{money(selectedReceipt.amountPaid)}</strong></p>
                      <p>Balance: <strong>{money(selectedReceipt.balance)}</strong></p>
                      <p>Payment method: <strong>{selectedReceipt.paymentMethod}</strong></p>
                      <p>Collection: <strong>{selectedReceipt.fulfillmentStatus}</strong></p>
                      <h3>{(selectedReceipt.paymentStatus || "Paid").toUpperCase()}</h3>
                    </div>

                    {selectedReceiptPayments.length > 0 && (
                      <>
                        <hr />
                        <h4>Payment history</h4>
                        {selectedReceiptPayments.map(p => (
                          <p key={p.id}>
                            {new Date(p.createdAt).toLocaleDateString()} ΓÇö {p.paymentType} ΓÇö {money(p.amount)}
                          </p>
                        ))}
                      </>
                    )}

                    <hr />
                    <p className="receipt-footer">Thank you for shopping with us!</p>
                  </div>

                  <div className="form-actions no-print">
                    <button className="secondary-button" onClick={() => setSelectedReceipt(null)}>
                      <X size={17} /> Close
                    </button>
                    <button className="primary-button" onClick={printReceipt}>
                      <Printer size={18} /> Print Receipt
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          {activePage === "Daily Sales" && (
            <div className="welcome-card report-print-area">
              <div className="page-heading">
                <div>
                  <h2>Daily Sales & Cashbook</h2>
                  <p className="muted">Record each day's cash position and carry the closing balance into the next day.</p>
                </div>
                <button type="button" className="secondary-button" onClick={() => window.print()}>
                  <Printer size={17} /> Print
                </button>
              </div>

              <div className="form-grid" style={{ margin: "18px 0" }}>
                <label>Business date
                  <input type="date" value={dailyBalanceDate} onChange={e => setDailyBalanceDate(e.target.value)} />
                </label>
                <label>Opening cash (UGX)
                  <input type="number" min="0" step="1" value={dailyOpeningCashInput}
                    onChange={e => setDailyOpeningCashInput(e.target.value)}
                    placeholder="Cash carried from the previous day" />
                </label>
              </div>

              <div className="cards">
                <div className="card"><p>Daily sales value</p><h2>{money(dailySalesValue)}</h2></div>
                <div className="card"><p>Money received (all methods)</p><h2>{money(dailyMoneyReceived)}</h2></div>
                <div className="card"><p>Daily expenses</p><h2>{money(dailyExpenseTotal)}</h2></div>
                <div className="card"><p>Money deposited</p><h2>{money(dailyDeposits)}</h2></div>
                <div className="card"><p>Net profit</p><h2 className={dailyNetProfit >= 0 ? "profit" : "loss"}>{money(dailyNetProfit)}</h2></div>
                <div className="card"><p>Cash remaining</p><h2 className="profit">{money(dailyClosingCash)}</h2></div>
              </div>

              <div className="table-card" style={{ marginTop: "20px" }}>
                <h3>Daily cash calculation</h3>
                <div className="table-scroll">
                  <table>
                    <tbody>
                      <tr><td>Opening cash carried forward</td><td>{money(dailyOpeningCash)}</td></tr>
                      <tr><td>Cash payments received today</td><td>{money(dailyCashReceived)}</td></tr>
                      <tr><td>Less: cash expenses today</td><td>ΓêÆ {money(dailyCashExpenses)}</td></tr>
                      <tr><td>Less: bank deposits entered in Banking</td><td>ΓêÆ {money(dailyDeposits)}</td></tr>
                      <tr><td>Add: bank withdrawals entered in Banking</td><td>+ {money(dailyWithdrawals)}</td></tr>
                      <tr><th>Closing cash to carry forward</th><th>{money(dailyClosingCash)}</th></tr>
                    </tbody>
                  </table>
                </div>
                <p className="muted">
                  Save this day's cashbook. The closing cash will become the next calendar day's opening cash.
                  Bank deposits are entered manually in Banking; they are not expenses and do not reduce net profit.
                </p>
                <button type="button" className="primary-button" onClick={saveDailyCashbook}>
                  <CheckCircle size={17} /> Save Daily Balance
                </button>
                {savedDailyBalance && <p className="muted">A saved cashbook exists for this date.</p>}
              </div>

              <div className="table-card" style={{ marginTop: "20px" }}>
                <h3>Sales recorded on {dailyBalanceDate}</h3>
                {dailySalesRows.length === 0 ? <p>No sales recorded on this date.</p> : (
                  <div className="table-scroll"><table>
                    <thead><tr><th>Receipt</th><th>Product</th><th>Qty</th><th>Sale value</th><th>Paid at sale</th><th>Profit</th></tr></thead>
                    <tbody>{dailySalesRows.map(sale => (
                      <tr key={sale.id}>
                        <td>{sale.receiptNumber || "ΓÇö"}</td><td>{sale.productName || "ΓÇö"}</td>
                        <td>{sale.quantity || 0}</td><td>{money(sale.total)}</td>
                        <td>{money(sale.amountPaid)}</td><td>{money(sale.grossProfit)}</td>
                      </tr>
                    ))}</tbody>
                  </table></div>
                )}
              </div>

              <div className="table-card" style={{ marginTop: "20px" }}>
                <h3>Expenses recorded on {dailyBalanceDate}</h3>
                {dailyExpenseRows.length === 0 ? <p>No expenses recorded on this date.</p> : (
                  <div className="table-scroll"><table>
                    <thead><tr><th>Expense</th><th>Category</th><th>Payment method</th><th>Amount</th></tr></thead>
                    <tbody>{dailyExpenseRows.map(expense => (
                      <tr key={expense.id}>
                        <td>{expense.description || "ΓÇö"}</td><td>{expense.category || "ΓÇö"}</td>
                        <td>{expense.paymentMethod || "Cash"}</td><td>{money(expense.amount)}</td>
                      </tr>
                    ))}</tbody>
                  </table></div>
                )}
              </div>

              <div className="table-card" style={{ marginTop: "20px" }}>
                <h3>Bank deposits and withdrawals on {dailyBalanceDate}</h3>
                {dailyBankRows.length === 0 ? <p>No bank transactions recorded on this date. Enter deposits manually in Banking.</p> : (
                  <div className="table-scroll"><table>
                    <thead><tr><th>Type</th><th>Bank account</th><th>Description</th><th>Amount</th></tr></thead>
                    <tbody>{dailyBankRows.map(transaction => (
                      <tr key={transaction.id}>
                        <td>{transaction.transactionType}</td><td>{transaction.accountName}</td>
                        <td>{transaction.description || "ΓÇö"}</td><td>{money(transaction.amount)}</td>
                      </tr>
                    ))}</tbody>
                  </table></div>
                )}
              </div>
            </div>
          )}

          {activePage === "Reports" && (
            <div className="welcome-card report-print-area">
              <h2>Business Reports</h2>
              <p>Review sales, money received, profit, expenses and stock movement by day, month or year.</p>
              <button
                type="button"
                className="report-print-button"
                onClick={() => window.print()}
                style={{ padding: "11px 18px", margin: "12px 0", cursor: "pointer" }}
              >
                <Printer size={18} /> Print Business Report
              </button>

              <button
                type="button"
                onClick={() => setShowReportGraphs(value => !value)}
                style={{
                  padding: "11px 18px",
                  margin: "12px 8px",
                  background: "#2563eb",
                  color: "#fff",
                  border: "none",
                  borderRadius: "8px",
                  cursor: "pointer",
                  fontWeight: "600"
                }}
              >
                <ChartNoAxesCombined size={18} />
                {showReportGraphs ? "Hide Performance Graphs" : "View Performance Graphs"}
              </button>
              <div style={{ margin: "20px 0" }}>
                <label>Report period: </label>
                <select
                  value={reportPeriod}
                  onChange={e => setReportPeriod(e.target.value)}
                  style={{ padding: "10px", borderRadius: "8px" }}
                >
                  <option value="today">Today</option>
                  <option value="week">Last 7 days</option>
                  <option value="month">This month</option>
                  <option value="year">This year</option>
                  <option value="all">All time</option>
                </select>
              </div>

              <div style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
                gap: "14px",
                marginBottom: "25px"
              }}>
                {[
                  ["Sales value", reportSalesTotal],
                  ["Money received", reportReceived],
                  ["FIFO gross profit", reportGrossProfit],
                  ["Business expenses", reportExpenseTotal],
                  ["Net profit", reportNetProfit],
                  ["Stock purchases value", reportPurchaseTotal],
                  ["Stock in units", reportStockInUnits],
                  ["Stock sold units", reportStockSoldUnits],
                  ["Outstanding debts", reportOutstanding]
                ].map(([label, value]) => (
                  <div key={label} style={{
                    background: "var(--card-bg, #ffffff)",
                    border: "1px solid var(--border-color, #e5e7eb)",
                    borderRadius: "12px",
                    padding: "18px"
                  }}>
                    <p style={{ margin: "0 0 8px", opacity: 0.7 }}>{label}</p>
                    <h3 style={{ margin: 0 }}>{money(value)}</h3>
                  </div>
                ))}
              </div>

              {showReportGraphs && (
                <div style={{
                  margin: "25px 0",
                  padding: "20px",
                  background: "var(--card-bg, #fff)",
                  border: "1px solid var(--border-color, #e5e7eb)",
                  borderRadius: "14px"
                }}>
                  <h2>Business Performance Dashboard</h2>
                  <p style={{ opacity: 0.7 }}>
                    Actual business performance for the selected report period.
                  </p>

                  <div style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
                    gap: "22px"
                  }}>

                    <div className="table-card">
                      <h3>Sales Performance</h3>
                      {reportSalesTrend.length === 0 ? (
                        <p>No sales data available.</p>
                      ) : (
                        <ResponsiveContainer width="100%" height={300}>
                          <BarChart data={reportSalesTrend}>
                            <CartesianGrid strokeDasharray="3 3" />
                            <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                            <YAxis />
                            <Tooltip formatter={value => money(value)} />
                            <Legend />
                            <Bar dataKey="sales" name="Sales value" fill="#2563eb" />
                          </BarChart>
                        </ResponsiveContainer>
                      )}
                    </div>

                    <div className="table-card">
                      <h3>Profit and Expenses</h3>
                      <ResponsiveContainer width="100%" height={300}>
                        <BarChart data={reportFinancialChart}>
                          <CartesianGrid strokeDasharray="3 3" />
                          <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                          <YAxis />
                          <Tooltip formatter={value => money(value)} />
                          <Bar dataKey="amount" name="Amount (UGX)" fill="#16a34a" />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>

                    <div className="table-card">
                      <h3>Customer Payment Methods</h3>
                      {reportPaymentChart.length === 0 ? (
                        <p>No payment records available.</p>
                      ) : (
                        <ResponsiveContainer width="100%" height={300}>
                          <PieChart>
                            <Pie
                              data={reportPaymentChart}
                              dataKey="value"
                              nameKey="name"
                              cx="50%"
                              cy="50%"
                              outerRadius={95}
                              label
                            />
                            <Tooltip formatter={value => money(value)} />
                            <Legend />
                          </PieChart>
                        </ResponsiveContainer>
                      )}
                    </div>

                    <div className="table-card">
                      <h3>Best-selling Products</h3>
                      {reportProductChart.length === 0 ? (
                        <p>No products sold in this period.</p>
                      ) : (
                        <ResponsiveContainer width="100%" height={300}>
                          <BarChart data={reportProductChart} layout="vertical">
                            <CartesianGrid strokeDasharray="3 3" />
                            <XAxis type="number" />
                            <YAxis
                              type="category"
                              dataKey="name"
                              width={100}
                              tick={{ fontSize: 10 }}
                            />
                            <Tooltip />
                            <Bar dataKey="units" name="Units sold" fill="#f59e0b" />
                          </BarChart>
                        </ResponsiveContainer>
                      )}
                    </div>

                    <div className="table-card">
                      <h3>Stock Performance</h3>
                      <ResponsiveContainer width="100%" height={280}>
                        <BarChart data={reportStockChart}>
                          <CartesianGrid strokeDasharray="3 3" />
                          <XAxis dataKey="name" />
                          <YAxis />
                          <Tooltip />
                          <Bar dataKey="units" name="Units" fill="#0891b2" />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>

                  </div>

                  <button
                    type="button"
                    onClick={() => setShowReportGraphs(false)}
                    style={{
                      marginTop: "20px",
                      padding: "10px 18px",
                      borderRadius: "8px",
                      cursor: "pointer"
                    }}
                  >
                    Back to Business Reports
                  </button>
                </div>
              )}
              <h3>Customer payments by method</h3>
              {reportPaymentMethods.length === 0 ? (
                <p>No customer payments recorded in this period.</p>
              ) : (
                <div style={{ overflowX: "auto" }}>
                  <table>
                    <thead>
                      <tr><th>Payment method</th><th>Amount received</th></tr>
                    </thead>
                    <tbody>
                      {reportPaymentMethods.map(item => (
                        <tr key={item.method}>
                          <td>{item.method}</td>
                          <td>{money(item.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <h3 style={{ marginTop: "28px" }}>Best-selling products</h3>
              {reportBestSellers.length === 0 ? (
                <p>No sales recorded in this period.</p>
              ) : (
                <div style={{ overflowX: "auto" }}>
                  <table>
                    <thead>
                      <tr>
                        <th>Product</th>
                        <th>Units sold</th>
                        <th>Sales value</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reportBestSellers.map(item => (
                        <tr key={item.name}>
                          <td>{item.name}</td>
                          <td>{item.quantity}</td>
                          <td>{money(item.total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <h3 style={{ marginTop: "28px" }}>Profit summary</h3>
              <p>Gross profit: <strong>{money(reportGrossProfit)}</strong></p>
              <p>Less business expenses: <strong>{money(reportExpenseTotal)}</strong></p>
              <p>Net profit: <strong>{money(reportNetProfit)}</strong></p>
              {reportSalesMissingCost > 0 && (
                <p className="error-message">
                  Cost information is missing for {reportSalesMissingCost} sale(s) in this period. Their profit is not guessed, so reported profit is incomplete until their actual historical buying costs are recorded.
                </p>
              )}

              <p style={{ opacity: 0.7, fontSize: "13px" }}>
                Stock purchases are shown separately and are not subtracted again
                from net profit because FIFO cost is already included in gross profit.
                Outstanding debts show the current balance across all sales.
              </p>
            </div>
          )}

          {activePage === "Banking" && (
            <>
              <div className="page-heading">
                <div>
                  <h2>Banking</h2>
                  <p className="muted">Record and review deposits and withdrawals for your business bank accounts.</p>
                </div>
              </div>

              <div className="cards">
                <div className="card"><p>Bank Balance</p><h2 className="profit">{money(totalBankBalance)}</h2></div>
                <div className="card"><p>Total Deposits</p><h2>{money(totalDeposits)}</h2></div>
                <div className="card"><p>Total Withdrawals</p><h2>{money(totalWithdrawals)}</h2></div>
                <div className="card"><p>Bank Accounts Used</p><h2>{bankAccountNames.length}</h2></div>
              </div>

              <form className="product-form" onSubmit={recordBankTransaction}>
                <h3>Record Bank Transaction</h3>
                <div className="form-grid">
                  <label>Transaction type *
                    <select value={bankForm.transactionType} onChange={e => setBankForm({ ...bankForm, transactionType: e.target.value })} required>
                      <option>Deposit</option>
                      <option>Withdrawal</option>
                    </select>
                  </label>
                  <label>Bank account name *
                    <input list="smartbiz-bank-accounts" value={bankForm.accountName} onChange={e => setBankForm({ ...bankForm, accountName: e.target.value })} placeholder="Enter registered bank account" required />
                    <datalist id="smartbiz-bank-accounts">
                      {financialAccounts.filter(account => account.type === "Bank").map(account => <option key={account.id} value={account.name} />)}
                    </datalist>
                  </label>
                  <label>Amount (UGX) *
                    <input type="number" min="1" step="1" value={bankForm.amount} onChange={e => setBankForm({ ...bankForm, amount: e.target.value })} required />
                  </label>
                  <label>Transaction date *
                    <input type="date" value={bankForm.transactionDate} onChange={e => setBankForm({ ...bankForm, transactionDate: e.target.value })} required />
                  </label>
                  <label>Description
                    <input value={bankForm.description} onChange={e => setBankForm({ ...bankForm, description: e.target.value })} placeholder="Transaction details" />
                  </label>
                </div>
                <div className="form-actions">
                  <button type="submit" className="primary-button"><Plus size={18} /> Save Bank Transaction</button>
                </div>
                <p className="muted">Create the bank account first under Financial Management, using the same account name.</p>
              </form>

              <div className="table-card">
                <h3>Bank Account Balances</h3>
                <div className="table-scroll">
                  <table>
                    <thead><tr><th>Bank Account</th><th>Deposits</th><th>Withdrawals</th><th>Balance</th></tr></thead>
                    <tbody>
                      {bankAccountBalances.map(account => (
                        <tr key={account.accountName}>
                          <td>{account.accountName}</td>
                          <td>{money(account.deposits)}</td>
                          <td>{money(account.withdrawals)}</td>
                          <td className={account.balance >= 0 ? "profit" : "debt"}>{money(account.balance)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {bankAccountBalances.length === 0 && <p>No bank transactions recorded yet.</p>}
                </div>
              </div>

              <div className="table-card">
                <h3>Bank Transaction History</h3>
                <div className="table-scroll">
                  <table>
                    <thead><tr><th>Date</th><th>Account</th><th>Type</th><th>Description</th><th>Amount</th><th>Action</th></tr></thead>
                    <tbody>
                      {bankTransactions.map(transaction => (
                        <tr key={transaction.id}>
                          <td>{transaction.transactionDate}</td>
                          <td>{transaction.accountName}</td>
                          <td>{transaction.transactionType}</td>
                          <td>{transaction.description || "ΓÇö"}</td>
                          <td className={transaction.transactionType === "Deposit" ? "profit" : "debt"}>{money(transaction.amount)}</td>
                          <td><button type="button" className="delete-button" onClick={() => deleteBankTransaction(transaction.id)}>Delete</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {bankTransactions.length === 0 && <p>No bank transactions recorded yet.</p>}
                </div>
              </div>
            </>
          )}

          {activePage === "Financial Management" && (
            <>
              <h2>Financial Management</h2>
              <p className="muted">
                Manage your cash, bank accounts and mobile money balances.
              </p>

              <div className="cards">
                <div className="card">
                  <p>Total Available Business Money</p>
                  <h2 className="profit">
                    {money(financialAccounts.reduce((total, account) => {
                      const balance = financialTransactions
                        .filter(t => t.accountId === account.id)
                        .reduce((sum, t) => {
                          const amount = Number(t.amount || 0);
                          if (["Opening Balance", "Deposit", "Income", "Transfer In"].includes(t.transactionType)) {
                            return sum + amount;
                          }
                          if (["Withdrawal", "Expense", "Stock Purchase", "Transfer Out"].includes(t.transactionType)) {
                            return sum - amount;
                          }
                          return sum;
                        }, 0);
                      return total + balance;
                    }, 0))}
                  </h2>
                </div>

                <div className="card">
                  <p>Financial Accounts</p>
                  <h2>{financialAccounts.length}</h2>
                </div>

                <div className="card">
                  <p>Recorded Financial Transactions</p>
                  <h2>{financialTransactions.length}</h2>
                </div>
              </div>

              <form className="product-form" onSubmit={addFinancialAccount}>
                <h3>Create Financial Account</h3>

                <div className="form-grid">
                  <label>Account name *
                    <input
                      value={accountForm.name}
                      onChange={e => setAccountForm({ ...accountForm, name: e.target.value })}
                      required
                    />
                  </label>

                  <label>Account type *
                    <select
                      value={accountForm.type}
                      onChange={e => setAccountForm({ ...accountForm, type: e.target.value })}
                    >
                      <option>Cash</option>
                      <option>Bank</option>
                      <option>Mobile Money</option>
                      <option>Other</option>
                    </select>
                  </label>

                  <label>Provider (e.g. Stanbic, MTN)
                    <input
                      value={accountForm.provider}
                      onChange={e => setAccountForm({ ...accountForm, provider: e.target.value })}
                    />
                  </label>

                  <label>Opening Balance (UGX)
                    <input
                      type="number"
                      min="0"
                      value={accountForm.openingBalance}
                      onChange={e => setAccountForm({ ...accountForm, openingBalance: e.target.value })}
                    />
                  </label>
                </div>

                <div className="form-actions">
                  <button className="primary-button"><Plus size={18} /> Create Account</button>
                </div>
              </form>

              <div className="table-card">
                <h3>Financial Accounts and Balances</h3>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr><th>Account Name</th><th>Type</th><th>Provider</th><th>Balance</th></tr>
                    </thead>
                    <tbody>
                      {financialAccounts.map(account => {
                        const balance = financialTransactions
                          .filter(t => t.accountId === account.id)
                          .reduce((sum, t) => {
                            const amount = Number(t.amount || 0);
                            if (["Opening Balance", "Deposit", "Income", "Transfer In"].includes(t.transactionType)) {
                              return sum + amount;
                            }
                            if (["Withdrawal", "Expense", "Stock Purchase", "Transfer Out"].includes(t.transactionType)) {
                              return sum - amount;
                            }
                            return sum;
                          }, 0);

                        return (
                          <tr key={account.id}>
                            <td>{account.name}</td>
                            <td>{account.type}</td>
                            <td>{account.provider || "ΓÇö"}</td>
                            <td className={balance >= 0 ? "profit" : "debt"}>{money(balance)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {financialAccounts.length === 0 && <p>No financial accounts created yet.</p>}
                </div>
              </div>

              <div className="table-card">
                <h3>Financial Transaction History</h3>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr><th>Date</th><th>Account</th><th>Type</th><th>Category</th><th>Description</th><th>Amount</th></tr>
                    </thead>
                    <tbody>
                      {financialTransactions.map(t => {
                        const account = financialAccounts.find(a => a.id === t.accountId);
                        const isIncome = ["Opening Balance", "Deposit", "Income", "Transfer In"].includes(t.transactionType);
                        return (
                          <tr key={t.id}>
                            <td>{t.transactionDate}</td>
                            <td>{account?.name || "Unknown"}</td>
                            <td>{t.transactionType}</td>
                            <td>{t.category}</td>
                            <td>{t.description}</td>
                            <td className={isIncome ? "profit" : "debt"}>
                              {isIncome ? "+" : "-"}{money(t.amount)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {financialTransactions.length === 0 && <p>No financial transactions recorded yet.</p>}
                </div>
              </div>
            </>
          )}

          {activePage === "Settings" && (
            <div>
              <h2>Settings</h2>
              <p>Application settings and configurations.</p>
              <ProtectedCleanup />
            </div>
          )}

        </section>
      {/* TRASH RESTORE / PERMANENT DELETE OWNER VERIFICATION */}
      {(pendingRestoreId !== null || pendingPermanentDeleteId !== null) && (
        <div className="modal-overlay" style={{
          position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.5)",
          display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1100
        }}>
          <div className="modal-content" style={{
            background: "#fff", padding: "24px", borderRadius: "12px",
            width: "100%", maxWidth: "400px"
          }}>
            <h3>{pendingRestoreId !== null ? "Confirm Product Restore" : "Confirm Permanent Deletion"}</h3>
            <p>
              {pendingRestoreId !== null
                ? "Enter the owner's email and password to restore this product."
                : "This permanently removes this product and its associated stock. Sales, payments and financial history will remain."}
            </p>
            <form onSubmit={confirmTrashAction}>
              <label style={{ display: "block", marginBottom: "12px" }}>
                Owner Email
                <input type="email" value={deleteEmail}
                  onChange={e => setDeleteEmail(e.target.value)}
                  required disabled={deleteBusy} style={{ display: "block", width: "100%", padding: "10px" }} />
              </label>
              <label style={{ display: "block", marginBottom: "16px" }}>
                Owner Password
                <input type="password" value={deletePassword}
                  onChange={e => setDeletePassword(e.target.value)}
                  required disabled={deleteBusy} style={{ display: "block", width: "100%", padding: "10px" }} />
              </label>
              <button type="button" className="secondary-button"
                onClick={cancelTrashAction} disabled={deleteBusy}>Cancel</button>
              <button type="submit" className="primary-button"
                disabled={deleteBusy} style={{ marginLeft: "8px" }}>
                {deleteBusy ? "Verifying..." : pendingRestoreId !== null ? "Confirm Restore" : "Permanently Delete"}
              </button>
            </form>
          </div>
        </div>
      )}
      {/* DELETE CONFIRMATION MODAL */}
      {pendingDeleteId !== null && (
        <div className="modal-overlay" style={{
          position: "fixed", top: 0, left: 0, right: 0, bottom: 0,
          backgroundColor: "rgba(0,0,0,0.5)", display: "flex",
          alignItems: "center", justifyContent: "center", zIndex: 1000
        }}>
          <div className="modal-content" style={{
            background: "#fff", padding: "24px", borderRadius: "12px",
            width: "100%", maxWidth: "400px", boxShadow: "0 10px 25px rgba(0,0,0,0.1)"
          }}>
            <h3 style={{ marginTop: 0 }}>Confirm Deletion</h3>
            <p style={{ fontSize: "14px", color: "#555", marginBottom: "20px" }}>
              To move this product to Trash, please verify your owner account.
            </p>
            
            <form onSubmit={confirmDeleteProduct}>
              <label style={{ display: "block", marginBottom: "12px", fontSize: "14px", fontWeight: "bold" }}>
                Owner Email
                <input 
                  type="email" 
                  value={deleteEmail} 
                  onChange={e => setDeleteEmail(e.target.value)} 
                  required 
                  style={{ width: "100%", padding: "10px", marginTop: "4px", borderRadius: "6px", border: "1px solid #ccc" }}
                />
              </label>

              <label style={{ display: "block", marginBottom: "20px", fontSize: "14px", fontWeight: "bold" }}>
                Password
                <input 
                  type="password" 
                  value={deletePassword} 
                  onChange={e => setDeletePassword(e.target.value)} 
                  required 
                  style={{ width: "100%", padding: "10px", marginTop: "4px", borderRadius: "6px", border: "1px solid #ccc" }}
                />
              </label>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
                <button 
                  type="button" 
                  className="secondary-button" 
                  onClick={cancelDeleteProduct}
                  disabled={deleteBusy}
                >
                  Cancel
                </button>
                <button 
                  type="submit" 
                  className="delete-button" 
                  style={{ backgroundColor: "#dc2626", color: "white", padding: "8px 16px", borderRadius: "6px", border: "none", cursor: "pointer" }}
                  disabled={deleteBusy}
                >
                  {deleteBusy ? "Verifying..." : "Delete Product"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EXPENSE DELETE PASSWORD CONFIRMATION */}
      {pendingDeleteExpenseId !== null && (
        <div className="modal-overlay" style={{
          position: "fixed", top: 0, left: 0, right: 0, bottom: 0,
          backgroundColor: "rgba(0,0,0,0.5)", display: "flex",
          alignItems: "center", justifyContent: "center", zIndex: 1100
        }}>
          <div className="modal-content" style={{
            background: "#fff", padding: "24px", borderRadius: "12px",
            width: "100%", maxWidth: "400px",
            boxShadow: "0 10px 25px rgba(0,0,0,0.1)"
          }}>
            <h3 style={{ marginTop: 0 }}>Verify Owner to Delete Expense</h3>
            <p style={{ fontSize: "14px", color: "#555", marginBottom: "20px" }}>
              Enter the registered business owner's email and password to confirm this deletion.
            </p>

            <form onSubmit={confirmDeleteExpense}>
              <label style={{
                display: "block", marginBottom: "12px",
                fontSize: "14px", fontWeight: "bold"
              }}>
                Owner Email
                <input
                  type="email"
                  value={deleteEmail}
                  onChange={e => setDeleteEmail(e.target.value)}
                  required
                  disabled={deleteBusy}
                  style={{
                    width: "100%", padding: "10px", marginTop: "4px",
                    borderRadius: "6px", border: "1px solid #ccc"
                  }}
                />
              </label>

              <label style={{
                display: "block", marginBottom: "20px",
                fontSize: "14px", fontWeight: "bold"
              }}>
                Password
                <input
                  type="password"
                  value={deletePassword}
                  onChange={e => setDeletePassword(e.target.value)}
                  required
                  disabled={deleteBusy}
                  style={{
                    width: "100%", padding: "10px", marginTop: "4px",
                    borderRadius: "6px", border: "1px solid #ccc"
                  }}
                />
              </label>

              <div style={{
                display: "flex", justifyContent: "flex-end", gap: "10px"
              }}>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={cancelDeleteExpense}
                  disabled={deleteBusy}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="delete-button"
                  style={{
                    backgroundColor: "#dc2626", color: "white",
                    padding: "8px 16px", borderRadius: "6px",
                    border: "none", cursor: "pointer"
                  }}
                  disabled={deleteBusy}
                >
                  {deleteBusy ? "Verifying..." : "Delete Expense"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      </main>
    </div>
  );
}

export default App;















































