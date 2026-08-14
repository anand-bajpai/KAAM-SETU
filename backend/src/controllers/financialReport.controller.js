import {
  getFinancialOverview,
  getRevenueTrend,
  getRevenueByCity,
  getRevenueByCategory,
  getWorkerFinancialSummary,
  getPaymentMethodSummary,
  FinancialReportError,
} from "../services/financialReport.service.js";

/**
 * ============================================================
 * FINANCIAL REPORT CONTROLLER — PHASE 5B-4
 * ============================================================
 *
 * Thin HTTP layer only (spec section 8/37) — every handler parses
 * query params, delegates to services/financialReport.service.js, and
 * shapes the response using the project's existing convention
 * ({ success, data } / { success: false, message }) — spec section 30.
 *
 * Role/permission are enforced entirely at the route level (protect +
 * authorize("admin") + requirePermission("view_financial_reports"),
 * with super_admin always passing both) — see routes/financialReport.routes.js.
 * City scope is enforced inside the service layer, since it needs
 * req.user's managedCities, which is already on req.user by the time
 * these handlers run.
 * ============================================================
 */

function handleError(error, res, next) {
  if (error instanceof FinancialReportError) {
    return res.status(error.statusCode || 400).json({ success: false, message: error.message });
  }
  next(error);
}

// GET /api/v1/admin/financial/overview?from=&to=
export async function getOverview(req, res, next) {
  try {
    const { from, to } = req.query;
    const data = await getFinancialOverview(req.user, { from, to });
    res.status(200).json({ success: true, data });
  } catch (error) {
    handleError(error, res, next);
  }
}

// GET /api/v1/admin/financial/revenue-trend?groupBy=&from=&to=
export async function getRevenueTrendReport(req, res, next) {
  try {
    const { groupBy, from, to } = req.query;
    const data = await getRevenueTrend(req.user, { groupBy, from, to });
    res.status(200).json({ success: true, data });
  } catch (error) {
    handleError(error, res, next);
  }
}

// GET /api/v1/admin/financial/by-city?from=&to=
export async function getRevenueByCityReport(req, res, next) {
  try {
    const { from, to } = req.query;
    const data = await getRevenueByCity(req.user, { from, to });
    res.status(200).json({ success: true, data });
  } catch (error) {
    handleError(error, res, next);
  }
}

// GET /api/v1/admin/financial/by-category?from=&to=
export async function getRevenueByCategoryReport(req, res, next) {
  try {
    const { from, to } = req.query;
    const data = await getRevenueByCategory(req.user, { from, to });
    res.status(200).json({ success: true, data });
  } catch (error) {
    handleError(error, res, next);
  }
}

// GET /api/v1/admin/financial/workers?page=&limit=&search=&city=&category=
export async function getWorkerSummary(req, res, next) {
  try {
    const { page, limit, search, city, category } = req.query;
    const { workers, pagination } = await getWorkerFinancialSummary(req.user, {
      page,
      limit,
      search,
      city,
      category,
    });
    res.status(200).json({ success: true, data: { workers, pagination } });
  } catch (error) {
    handleError(error, res, next);
  }
}

// GET /api/v1/admin/financial/payment-methods?from=&to=
export async function getPaymentMethodSummaryReport(req, res, next) {
  try {
    const { from, to } = req.query;
    const data = await getPaymentMethodSummary(req.user, { from, to });
    res.status(200).json({ success: true, data });
  } catch (error) {
    handleError(error, res, next);
  }
}
