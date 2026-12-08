/** Respuestas de `/api/stats/operations/**`. Son operativas: no traen importes, precios ni costos. */

export type StatsPeriodType =
  | 'LAST_7_DAYS' | 'LAST_30_DAYS' | 'LAST_90_DAYS' | 'CURRENT_MONTH' | 'CURRENT_YEAR' | 'PREVIOUS_YEAR' | 'CUSTOM';

export interface StatsQuery {
  period: StatsPeriodType;
  from?: string;
  to?: string;
}

export interface PeriodInfo {
  type: StatsPeriodType;
  from: string;
  to: string;
  days: number;
  comparisonFrom: string;
  comparisonTo: string;
}

export interface DateQuality {
  sales: number;
  approximateSales: number;
  containsApproximateDates: boolean;
  note: string | null;
}

export interface OrderCounts {
  total: number;
  paid: number;
  pendingPayment: number;
  cancelled: number;
}

export interface Totals {
  sales: number;
  units: number;
  buyers: number;
  orders: OrderCounts;
}

export interface StatsSummary {
  period: PeriodInfo;
  current: Totals;
  previous: Totals;
  changePercent: { sales: number | null; units: number | null; buyers: number | null; orders: number | null };
  dateQuality: DateQuality;
  comparisonDateQuality: DateQuality;
}

export type Granularity = 'DAY' | 'WEEK' | 'MONTH';

export interface SalesPoint {
  from: string;
  to: string;
  sales: number;
  units: number;
  approximateSales: number;
}

export interface SalesHistory {
  period: PeriodInfo;
  granularity: Granularity;
  points: SalesPoint[];
  dateQuality: DateQuality;
}

export type RankingBy = 'PRODUCT' | 'CATEGORY' | 'BRAND';

export interface Ranking {
  totalUnits: number;
  unclassifiedUnits: number;
  rows: { id: string | null; name: string; units: number; sales: number }[];
  dateQuality: DateQuality;
}

export interface Customers {
  buyers: number;
  repeatBuyers: number;
  rows: { customerId: string; name: string; lastName: string | null; purchases: number }[];
  dateQuality: DateQuality;
}

export interface Promotions {
  totalUnits: number;
  promotionUnits: number;
  unknownPromotionUnits: number;
  rows: { name: string; campaignName: string | null; sales: number; units: number }[];
  dateQuality: DateQuality;
}

export interface PageInfo {
  size: number;
  number: number;
  totalElements: number;
  totalPages: number;
}

export interface LowStockRow {
  variantId: string;
  productName: string;
  attribute: string;
  stock: number;
}

export interface LowStock {
  lowStockThreshold: number;
  count: number;
  content: LowStockRow[];
  page: PageInfo;
}

export interface IdleRow {
  variantId: string;
  productName: string;
  attribute: string;
  stock: number;
  lastSaleDate: string | null;
  lastSaleDateApproximate: boolean;
  ageKnown: boolean;
}

export interface IdleStockPage {
  idleDays: number;
  count: number;
  content: IdleRow[];
  page: PageInfo;
}

/** Todas las variantes inmovilizadas, con sus unidades sumadas. */
export interface IdleStock {
  idleDays: number;
  count: number;
  units: number;
  rows: IdleRow[];
}

export interface StockPoint {
  date: string;
  activeUnits: number;
  timing: 'ON_TIME' | 'LATE';
}

export interface StockHistory {
  period: PeriodInfo;
  coverage: {
    requestedDays: number;
    capturedDays: number;
    missingDays: number;
    complete: boolean;
    message: string | null;
  };
  points: StockPoint[];
}
