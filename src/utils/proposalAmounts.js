const decimalFormatter = new Intl.NumberFormat('en-US', {
  useGrouping: false,
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export const roundProposalAmount = (value) => {
  const number = Number(value ?? 0);
  if (!Number.isFinite(number)) throw new TypeError('Invalid proposal amount');
  return Number(decimalFormatter.format(number));
};

export const formatProposalAmount = (value) =>
  roundProposalAmount(value).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

export const sumProposalAmounts = (values) =>
  values.reduce((sum, value) => sum + Math.round(roundProposalAmount(value) * 100), 0) / 100;

export function computeProposalAmounts({
  materialBase,
  laborPercentage = 0,
  laborCostOverride = 0,
  vatPercentage = 0,
}) {
  const material = roundProposalAmount(Math.max(0, Number(materialBase) || 0));
  const pct = Number(laborPercentage) || 0;
  const labor = pct > 0
    ? roundProposalAmount((material * pct) / 100)
    : roundProposalAmount(laborCostOverride);
  const subtotal = roundProposalAmount(material + labor);
  const vat = roundProposalAmount(subtotal * (Number(vatPercentage) || 0) / 100);
  const totalAmount = roundProposalAmount(subtotal + vat);

  return { materialCost: material, laborCost: labor, vat, totalAmount };
}
