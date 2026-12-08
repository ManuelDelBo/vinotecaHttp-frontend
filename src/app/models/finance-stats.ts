/** Respuestas de `/api/stats/finance/**` (solo con `PROFITABILITY_READ`). Importes con IVA. */
import { DateQuality, PeriodInfo } from './stats';

export type CostBasis = 'INFORMED' | 'ESTIMATED' | 'UNVERIFIABLE' | 'MISSING';

/** En `MISSING` no hay costo, ganancia ni margen. `salesSharePercent` es la cobertura sobre la venta. */
export interface CostGroup {
  basis: CostBasis;
  lines: number;
  units: number;
  netSales: number;
  cost: number | null;
  grossProfit: number | null;
  marginPercent: number | null;
  salesSharePercent: number | null;
}

export interface FinanceTotals {
  sales: number;
  revenue: number;
  averageTicket: number | null;
  discounts: number;
  linesWithoutDiscountData: number;
  byCostBasis: CostGroup[];
}

export interface FinanceSummary {
  period: PeriodInfo;
  current: FinanceTotals;
  previous: FinanceTotals;
  revenueChangePercent: number | null;
  averageTicketChangePercent: number | null;
  dateQuality: DateQuality;
  comparisonDateQuality: DateQuality;
}

export type ProfitabilityBy = 'PRODUCT' | 'CATEGORY' | 'SUPPLIER';

export interface ProfitabilityRow {
  id: string | null;
  name: string;
  units: number;
  netSales: number;
  byCostBasis: CostGroup[];
}

export interface Profitability {
  period: PeriodInfo;
  by: ProfitabilityBy;
  criterion: string;
  totalNetSales: number;
  rows: ProfitabilityRow[];
  unclassified: ProfitabilityRow | null;
  dateQuality: DateQuality;
}

export interface FinancePromotionRow {
  name: string;
  campaignName: string | null;
  units: number;
  netSales: number;
  discount: number;
  byCostBasis: CostGroup[];
}

export interface FinancePromotions {
  period: PeriodInfo;
  promotionNetSales: number;
  promotionDiscount: number;
  unknownPromotionNetSales: number;
  rows: FinancePromotionRow[];
  dateQuality: DateQuality;
}

export interface InventoryGroup {
  basis: CostBasis;
  variants: number;
  units: number;
  costValue: number | null;
  saleValue: number;
}

export interface InventoryValue {
  asOf: string;
  activeVariants: InventoryGroup[];
  inactiveVariants: InventoryGroup[];
}

export interface InventoryHistory {
  period: PeriodInfo;
  coverage: {
    requestedDays: number;
    capturedDays: number;
    missingDays: number;
    firstAvailableDate: string | null;
    complete: boolean;
    message: string | null;
  };
  points: { date: string; capturedAt: string; timing: 'ON_TIME' | 'LATE'; byCostBasis: InventoryGroup[] }[];
}

export type CostSource = 'ESTIMATED_INITIAL_COST' | 'DECLARED' | 'PURCHASE' | 'MIXED';

export interface CostPoint {
  date: string;
  type: 'ENTRY' | 'SALE' | 'CANCELLATION' | 'ADJUSTMENT';
  purchase: boolean;
  receivedOn: string | null;
  quantity: number;
  unitCost: number | null;
  averageCostAfter: number;
  supplierName: string | null;
}

export interface CostEvolution {
  period: PeriodInfo;
  variantId: string;
  productName: string;
  attribute: string;
  initialCost: number | null;
  initialCostSource: CostSource | null;
  currentAverageCost: number | null;
  currentCostBasis: CostBasis;
  periodPurchases: { purchases: number; units: number; amount: number; averageUnitCost: number | null };
  points: CostPoint[];
  note: string | null;
}
