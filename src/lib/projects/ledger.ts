/**
 * Tipovi i šifre knjige troškova, drugih strana i zemljišta koje smeju
 * i klijent i server. Servisi ostaju `server-only`; ekrani uvoze samo
 * odavde, inače Next build povuče `server-only` u klijentski graf.
 */

export const PROJECT_EXPENSE_CATEGORIES = [
  "LAND",
  "CONSTRUCTION",
  "PERMIT",
  "UTILITY",
  "MARKETING",
  "PROFESSIONAL",
  "TAX",
  "OTHER",
] as const;

export type ProjectExpenseCategory = (typeof PROJECT_EXPENSE_CATEGORIES)[number];

export const PROJECT_PARTY_KINDS = [
  "SELLER",
  "CONTRACTOR",
  "CONSULTANT",
  "VENDOR",
  "GOVERNMENT",
  "BANK",
  "OTHER",
] as const;

export type ProjectPartyKind = (typeof PROJECT_PARTY_KINDS)[number];

export const PARCEL_MORTGAGE_STATUSES = ["NONE", "ACTIVE", "RELEASED"] as const;
export type ParcelMortgageStatus = (typeof PARCEL_MORTGAGE_STATUSES)[number];

export const LAND_DEAL_TYPES = ["CASH", "SWAP", "MIXED"] as const;
export type LandDealType = (typeof LAND_DEAL_TYPES)[number];

export interface ExpensePaymentDto {
  id: string;
  paidAt: string;
  amount: string;
  currency: string;
  method: string | null;
  reference: string | null;
  notes: string | null;
  createdByUserId: string | null;
  createdAt: Date;
}

export interface ExpenseDto {
  id: string;
  projectId: string;
  stepId: string | null;
  partyId: string | null;
  partyName: string | null;
  category: ProjectExpenseCategory;
  description: string;
  invoiceNumber: string | null;
  invoiceDate: string | null;
  dueDate: string | null;
  grossAmount: string;
  currency: string;
  paidAmount: string;
  remaining: string;
  isFullyPaid: boolean;
  isOverdue: boolean;
  notes: string | null;
  payments: ExpensePaymentDto[];
  createdAt: Date;
}

export interface ExpenseCategorySummary {
  category: ProjectExpenseCategory;
  currency: string;
  grossTotal: string;
  paidTotal: string;
  remainingTotal: string;
  count: number;
}

export interface ProjectExpensesSummary {
  byCategory: ExpenseCategorySummary[];
  grandTotals: Array<{
    currency: string;
    grossTotal: string;
    paidTotal: string;
    remainingTotal: string;
  }>;
}

export interface ProjectPartyDto {
  id: string;
  name: string;
  kind: ProjectPartyKind;
  taxId: string | null;
  address: string | null;
  email: string | null;
  phone: string | null;
  iban: string | null;
  notes: string | null;
  archivedAt: Date | null;
  createdAt: Date;
}

export interface ParcelDto {
  id: string;
  cadastreNumber: string;
  cadastralMunicipality: string | null;
  area: string | null;
  address: string | null;
  mortgageStatus: ParcelMortgageStatus;
  mortgageHolder: string | null;
  mortgageAmount: string | null;
  mortgageCurrency: string;
  notes: string | null;
  archivedAt: Date | null;
  createdAt: Date;
}

export interface LandDealSwapDto {
  id: string;
  unitId: string;
  unitCode: string;
  agreedValue: string;
  currency: string;
  handedOverAt: string | null;
  notes: string | null;
}

export interface LandDealDto {
  id: string;
  projectId: string;
  parcelId: string | null;
  parcelLabel: string | null;
  sellerPartyId: string;
  sellerPartyName: string;
  dealType: LandDealType;
  cashAmount: string | null;
  cashCurrency: string;
  signedAt: string | null;
  notes: string | null;
  swaps: LandDealSwapDto[];
  swapTotal: string;
  handedOverCount: number;
  cashPaid: string;
  cashRemaining: string;
  fullyPaidCashPart: boolean;
  fullyHandedOverSwapPart: boolean;
}
