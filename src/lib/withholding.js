// Withholding Checkup engine: projects the year's federal tax from a pay stub (plus any Social Security and
// retirement distributions), compares it with withholding on pace, and sizes the W-4 change, the plug, and
// the withholding rate each retirement source would need. Used by src/pages/WithholdingCheckup.jsx and
// scripts/test-withholding.mjs.
import { toNumber } from './format.js'
import { ordinaryTax, marginalOrdinaryRate, taxableSocialSecurity, seniorDeduction, STANDARD_DEDUCTION, ADDITIONAL_STANDARD } from './tax.js'

// Paychecks in a normal year for each pay frequency. Some years have one more: 27 biweekly or 53 weekly.
export const DEFAULT_PAYCHECKS = { 52: 52, 26: 26, 24: 24, 12: 12 }

// Form W-4V allows only these flat rates on Social Security benefits.
export const W4V_RATES = [0.07, 0.1, 0.12, 0.22]

// The smallest W-4V rate that withholds at least `needed` from `benefits`, or the top rate with what is left over.
export function w4vRate(needed, benefits) {
  if (benefits <= 0 || needed <= 0) return { rate: 0, withheld: 0, leftover: Math.max(0, needed) }
  const rate = W4V_RATES.find((r) => r * benefits >= needed - 0.005) ?? W4V_RATES.at(-1)
  const withheld = rate * benefits
  return { rate, withheld, leftover: Math.max(0, needed - withheld) }
}

// The whole-percent withholding rate on retirement distributions that withholds at least `needed`, capped at 100%.
export function distributionRate(needed, distributions) {
  if (distributions <= 0 || needed <= 0) return { rate: 0, withheld: 0, leftover: Math.max(0, needed) }
  const pct = Math.min(100, Math.ceil((needed / distributions) * 100 - 1e-9))
  const withheld = (pct / 100) * distributions
  return { rate: pct / 100, withheld, leftover: Math.max(0, needed - withheld) }
}

export function computeWithholding(form) {
  const filing = form.filing === 'single' ? 'single' : 'married'
  const plugMode = form.mode === 'plug'
  const estPayments = toNumber(form.estimatedPayments)
  // Taxpayers 65 or older (0, 1, or 2 when married): the additional standard deduction and the senior deduction.
  const age65 = plugMode ? 0 : Math.min(filing === 'married' ? 2 : 1, Math.max(0, Math.round(toNumber(form.age65))))
  const stdDed = STANDARD_DEDUCTION[filing] + age65 * ADDITIONAL_STANDARD[filing]

  let periodsTotal, periodsDefault, paychecksOverridden, periodsPaid, remaining
  let ytdWages, ytdWH, spWages, spWH, bonus, other, credits, adjustments
  let ssBenefits, ssTaxable, ssWH, retDist, retWH
  let perWages, perWH, spPerWages, spPerWH
  let projWages, projSpouseWages, projIncome, agi
  let senior = 0
  let effectiveDeduction, usingStandardAnyway, taxable, grossTax, projTax, marginal

  if (plugMode) {
    // Standalone plug: the year's federal tax is known; only the withholding side is projected.
    remaining = Math.max(0, Math.round(toNumber(form.remainingChecks)))
    periodsTotal = remaining
    periodsDefault = remaining
    paychecksOverridden = false
    periodsPaid = 0
    ytdWages = 0
    ytdWH = toNumber(form.withheldToDate)
    spWages = 0
    spWH = 0
    bonus = 0
    other = 0
    credits = 0
    adjustments = 0
    ssBenefits = 0
    ssTaxable = 0
    ssWH = 0
    retDist = 0
    retWH = 0
    perWages = 0
    perWH = toNumber(form.perCheckNow)
    spPerWages = 0
    spPerWH = 0
    projWages = 0
    projSpouseWages = 0
    projIncome = 0
    agi = 0
    effectiveDeduction = 0
    usingStandardAnyway = false
    taxable = 0
    grossTax = Math.max(0, toNumber(form.knownTax))
    projTax = grossTax
    marginal = 0
  } else {
    periodsDefault = DEFAULT_PAYCHECKS[form.frequency] || Math.max(1, Math.round(toNumber(form.frequency) || 26))
    // Paychecks this year: blank means the usual count for the frequency; a pay calendar can give 27 biweekly or 53 weekly.
    const override = Math.round(toNumber(form.paychecksThisYear))
    periodsTotal = override > 0 ? Math.min(override, 60) : periodsDefault
    paychecksOverridden = override > 0 && periodsTotal !== periodsDefault
    periodsPaid = Math.min(periodsTotal, Math.max(0, Math.round(toNumber(form.periodsPaid))))
    remaining = Math.max(0, periodsTotal - periodsPaid)

    ytdWages = toNumber(form.ytdWages)
    ytdWH = toNumber(form.ytdWithholding)
    spWages = filing === 'married' ? toNumber(form.spouseYtdWages) : 0
    spWH = filing === 'married' ? toNumber(form.spouseYtdWithholding) : 0
    bonus = toNumber(form.bonus)
    other = toNumber(form.otherIncome)
    credits = toNumber(form.credits)
    adjustments = Math.max(0, toNumber(form.adjustments))
    // Social Security and retirement distributions are entered for the full year, with the federal tax withheld from them.
    ssBenefits = Math.max(0, toNumber(form.ssBenefits))
    ssWH = Math.max(0, toNumber(form.ssWithholding))
    retDist = Math.max(0, toNumber(form.retirementDist))
    retWH = Math.max(0, toNumber(form.retirementWithholding))

    const pace = (ytd) => (periodsPaid > 0 ? ytd / periodsPaid : 0)
    perWages = pace(ytdWages)
    perWH = pace(ytdWH)
    spPerWages = pace(spWages)
    spPerWH = pace(spWH)

    projWages = ytdWages + perWages * remaining + bonus
    projSpouseWages = spWages + spPerWages * remaining
    // Income before Social Security, less the adjustments to income: the base for the provisional-income test.
    const agiBeforeSS = Math.max(0, projWages + projSpouseWages + other + retDist - adjustments)
    ssTaxable = taxableSocialSecurity(ssBenefits, agiBeforeSS, 0, filing)
    projIncome = projWages + projSpouseWages + other + retDist + ssTaxable
    agi = Math.max(0, projIncome - adjustments)

    const itemized = toNumber(form.itemized)
    // Itemized only when it beats the standard deduction; the page says so when it does not.
    usingStandardAnyway = form.deductionType === 'itemized' && itemized < stdDed
    effectiveDeduction = form.deductionType === 'itemized' ? Math.max(itemized, stdDed) : stdDed
    // The senior deduction is allowed whether or not the client itemizes, reduced by 6% of MAGI over the threshold.
    senior = seniorDeduction(agi, filing, age65)

    taxable = Math.max(0, agi - effectiveDeduction - senior)
    grossTax = ordinaryTax(taxable, filing)
    projTax = Math.max(0, grossTax - credits)
    marginal = marginalOrdinaryRate(taxable, filing)
  }

  const retirementWH = ssWH + retWH
  const wageWithholding = ytdWH + perWH * remaining + spWH + spPerWH * remaining
  const projWithholding = wageWithholding + retirementWH
  const projPaid = projWithholding + estPayments
  const gap = projTax - projPaid // + = balance due, - = refund

  // The plug: one-time extra federal withholding (bonus, RSU vest, retirement
  // distribution) before year-end that lands the return at $0 with everything
  // else on pace. Withholding is deemed paid evenly through the year (§6654(g)),
  // so a December plug counts for all four quarters.
  const plug = Math.max(0, gap)

  // One number for the W-4: total federal withholding per remaining primary
  // paycheck that lands the return at $0, given everything else on pace.
  const neededFromPrimary = Math.max(0, projTax - estPayments - ytdWH - spWH - spPerWH * remaining - retirementWH)
  const perWHRounded = Math.round(perWH)
  const extraPerCheck = remaining > 0 && gap > 0 ? Math.ceil(gap / remaining) : 0
  // A reduction cannot exceed what is actually being withheld from each
  // paycheck; whatever is left of the refund is locked in whatever the W-4 says.
  const reduceUncapped = remaining > 0 && gap < 0 ? Math.abs(gap) / remaining : 0
  const reduceCapped = reduceUncapped > perWHRounded
  const reducePerCheck = reduceCapped ? perWHRounded : Math.floor(reduceUncapped)
  const refundLocked = gap < 0 ? Math.max(0, Math.abs(gap) - reducePerCheck * remaining) : 0
  const targetPerCheck = remaining > 0 ? (gap > 0 ? perWHRounded + extraPerCheck : Math.max(0, perWHRounded - reducePerCheck)) : 0

  // Penalty exposure under the 90% current-year test (prior-year test lives in
  // the Estimated Tax tool). §6654(e)(1): no underpayment penalty at all when
  // the tax after withholding is under $1,000 — estimated payments do not count
  // toward that $1,000 test (Form 2210, Part I).
  const ninety = 0.9 * projTax
  const penaltyDeMinimis = projTax - projWithholding < 1000
  const penaltyShortfall = penaltyDeMinimis ? 0 : Math.max(0, ninety - projPaid)
  const extraToSafeHarbor = remaining > 0 ? Math.ceil(penaltyShortfall / remaining) : 0

  const coverage = projTax > 0 ? projPaid / projTax : 1

  // Setting the withholding at the source, for a full year that looks like this one (a rate set now changes only the
  // payments still to come, so for this year the plug or the paycheck change does the work): the W-4V rate on Social
  // Security (7, 10, 12 or 22%, anything beyond 22% left for the paychecks), and the percentage on IRA, pension and
  // annuity distributions (Form W-4R or W-4P). Each covers the whole gap on its own; they are alternatives, not additions.
  const ssOption = !plugMode && gap > 0 && ssBenefits > 0
    ? { currentRate: ssWH / ssBenefits, ...w4vRate(ssWH + gap, ssBenefits) }
    : null
  const retOption = !plugMode && gap > 0 && retDist > 0
    ? { currentRate: retWH / retDist, ...distributionRate(retWH + gap, retDist) }
    : null
  for (const o of [ssOption, retOption]) if (o) o.leftoverPerCheck = periodsTotal > 0 ? Math.ceil(o.leftover / periodsTotal) : 0

  return {
    plugMode, plug,
    filing, periodsTotal, periodsDefault, paychecksOverridden, periodsPaid, remaining,
    ytdWages, ytdWH, spWages, spWH, bonus, other, credits, estPayments, adjustments,
    ssBenefits, ssTaxable, ssWH, retDist, retWH, retirementWH, wageWithholding,
    perWages, perWH, perWHRounded, projWages, projSpouseWages, projIncome, agi,
    deduction: effectiveDeduction, usingStandardAnyway, stdDed, age65, senior,
    taxable, grossTax, projTax, marginal,
    projWithholding, projPaid, gap, extraPerCheck, reducePerCheck, reduceCapped, refundLocked, targetPerCheck, neededFromPrimary,
    ninety, penaltyDeMinimis, penaltyShortfall, extraToSafeHarbor, coverage,
    ssOption, retOption,
  }
}
