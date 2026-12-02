/** An amount in US dollars: in cents, or to three figures when it is under ten cents, as what a run costs often is. */
export const dollars = (value: number) =>
  new Intl.NumberFormat(
    "en-US",
    value > 0 && value < 0.1
      ? { style: "currency", currency: "USD", maximumSignificantDigits: 3 }
      : { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 }
  ).format(value)
