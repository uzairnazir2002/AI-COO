/** One forecast month, with the amounts as numbers. */
export type ForecastPoint = {
  month: string;
  revenue: number;
  expense: number;
  /** The likely range of the money coming in. */
  range: [number, number];
  /** Cash at the end of the month when every month goes as forecast. */
  cash: number;
  revenue_calculated: string;
  expense_calculated: string;
  revenue_override: string | null;
  expense_override: string | null;
};
