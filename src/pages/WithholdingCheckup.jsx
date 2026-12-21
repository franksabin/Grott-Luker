import { useState, useMemo } from 'react'
import ToolShell from '../components/ToolShell.jsx'
import {
  Panel,
  MoneyField,
  NumberField,
  SegmentedField,
  PillField,
  RefinePanel,
  StatTiles,
  ResultRow,
  Assumptions,
  Note,
  ReportHeader,
  FeatureBlock,
  Narrative,
  Callout,
} from '../components/ui.jsx'
import { StackedBar, BarCompare, TONE } from '../components/charts.jsx'
import { PrintDoc, PrintPage, PrintBand, PrintPageHead, PrintSection, PrintFeature, PrintTiles, PrintRows, PrintProse, PrintNote, PrintInputs, PrintAssumptions, PrintFooter, PrintCols } from '../components/PrintReport.jsx'
import { money, toNumber, percent } from '../lib/format.js'
import { TAX_YEAR, ADDITIONAL_STANDARD } from '../lib/tax.js'
import { computeWithholding as compute } from '../lib/withholding.js'

const FILING = [
  { value: 'married', label: 'Married filing jointly' },
  { value: 'single', label: 'Single' },
]

const FREQ = [
  { value: '52', label: 'Weekly (52)' },
  { value: '26', label: 'Biweekly (26)' },
  { value: '24', label: 'Semimonthly (24)' },
  { value: '12', label: 'Monthly (12)' },
]

const MODE = [
  { value: 'paystub', label: 'A recent pay stub' },
  { value: 'plug', label: 'Known tax — just the plug' },
]

const AGE65 = [
  { value: '0', label: 'None' },
  { value: '1', label: 'One' },
  { value: '2', label: 'Both' },
]

const DEDUCTION = [
  { value: 'standard', label: 'Standard deduction' },
  { value: 'itemized', label: 'Itemized' },
]

const BLANK = {
  mode: 'paystub',
  knownTax: '',
  withheldToDate: '',
  perCheckNow: '0',
  remainingChecks: '0',
  filing: 'married',
  frequency: '26',
  periodsPaid: '',
  ytdWages: '',
  ytdWithholding: '',
  spouseYtdWages: '',
  spouseYtdWithholding: '',
  bonus: '0',
  otherIncome: '0',
  deductionType: 'standard',
  itemized: '0',
  credits: '0',
  estimatedPayments: '0',
  paychecksThisYear: '',
  age65: '0',
  adjustments: '0',
  ssBenefits: '0',
  ssWithholding: '0',
  retirementDist: '0',
  retirementWithholding: '0',
}

// A working retiree: still drawing a biweekly paycheck in a 27-paycheck year, both spouses on Social Security
// with nothing withheld from it, IRA withdrawals with 5% withheld, and an HSA funded outside payroll.
const SAMPLE = {
  mode: 'paystub',
  knownTax: '',
  withheldToDate: '',
  perCheckNow: '0',
  remainingChecks: '0',
  filing: 'married',
  frequency: '26',
  paychecksThisYear: '27',
  age65: '2',
  periodsPaid: '18',
  ytdWages: '72000',
  ytdWithholding: '6200',
  spouseYtdWages: '',
  spouseYtdWithholding: '',
  bonus: '0',
  otherIncome: '2500',
  adjustments: '4300',
  deductionType: 'standard',
  itemized: '',
  credits: '0',
  estimatedPayments: '0',
  ssBenefits: '31200',
  ssWithholding: '0',
  retirementDist: '24000',
  retirementWithholding: '1200',
}

// Standalone plug: the preparer already knows the year's tax and just needs the
// one number that lands the return at $0.
const SAMPLE_PLUG = {
  ...BLANK,
  mode: 'plug',
  filing: 'married',
  knownTax: '41300',
  withheldToDate: '22600',
  perCheckNow: '1150',
  remainingChecks: '6',
  estimatedPayments: '0',
}

export default function WithholdingCheckup() {
  const [form, setForm] = useState(BLANK)
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }))
  const r = useMemo(() => compute(form), [form])
  const steps = useMemo(() => [
    ...(r.plugMode ? [
      { label: 'Federal tax for the year', formula: 'as entered (from the projection or the preparer’s software)', result: money(r.projTax, 2) },
      { label: 'Withholding through year-end', formula: `${money(r.ytdWH, 2)} to date + ${r.remaining} × ${money(r.perWH, 2)} per remaining paycheck${r.estPayments > 0 ? ` + estimated payments ${money(r.estPayments, 2)}` : ''}`, result: money(r.projPaid, 2) },
    ] : [
    { label: 'Pay periods', formula: `${r.periodsTotal} this year${r.paychecksOverridden ? ` (entered; ${r.periodsDefault} in a usual year)` : ''} − ${r.periodsPaid} paid`, result: `${r.remaining} remaining` },
    { label: 'Per-period pace', formula: `wages ${money(r.ytdWages, 2)} ÷ ${r.periodsPaid} · withholding ${money(r.ytdWH, 2)} ÷ ${r.periodsPaid}`, result: `${money(r.perWages, 2)} · ${money(r.perWH, 2)}` },
    { label: 'Projected wages (primary)', formula: `${money(r.ytdWages, 2)} + ${r.remaining} × ${money(r.perWages, 2)} + bonus ${money(r.bonus, 2)}`, result: money(r.projWages, 2) },
    ...(r.spWages > 0 ? [{ label: 'Projected wages (spouse)', formula: `${money(r.spWages, 2)} + ${r.remaining} × ${money(r.spWages / Math.max(1, r.periodsPaid), 2)}`, result: money(r.projSpouseWages, 2) }] : []),
    ...(r.ssBenefits > 0 ? [{ label: 'Taxable Social Security', formula: `provisional income ${money(Math.max(0, r.projWages + r.projSpouseWages + r.other + r.retDist - r.adjustments) + r.ssBenefits / 2, 2)} (income before Social Security, less adjustments, + half of ${money(r.ssBenefits, 2)} in benefits) against the ${r.filing === 'single' ? '$25,000 / $34,000' : '$32,000 / $44,000'} thresholds`, result: `${money(r.ssTaxable, 2)} (${percent((r.ssTaxable / r.ssBenefits) * 100, 0)} of benefits)` }] : []),
    { label: 'Total income', formula: `${money(r.projWages, 2)}${r.spWages > 0 ? ` + ${money(r.projSpouseWages, 2)}` : ''} + other ${money(r.other, 2)}${r.retDist > 0 ? ` + retirement distributions ${money(r.retDist, 2)}` : ''}${r.ssBenefits > 0 ? ` + taxable Social Security ${money(r.ssTaxable, 2)}` : ''}`, result: money(r.projIncome, 2) },
    ...(r.adjustments > 0 ? [{ label: 'Adjusted gross income', formula: `${money(r.projIncome, 2)} − adjustments to income ${money(r.adjustments, 2)}`, result: money(r.agi, 2) }] : []),
    { label: 'Taxable income', formula: `${money(r.agi, 2)} − deduction ${money(r.deduction, 2)}${r.age65 > 0 && !(form.deductionType === 'itemized' && !r.usingStandardAnyway) ? ` (standard, including ${r.age65} × ${money(ADDITIONAL_STANDARD[r.filing], 2)} for age 65 or older)` : ''}${r.age65 > 0 ? ` − senior deduction ${money(r.senior, 2)}` : ''}`, result: money(r.taxable, 2), note: r.usingStandardAnyway ? 'Itemized total was below the standard deduction, so the standard deduction is used.' : undefined },
    { label: 'Federal tax by bracket', formula: `${TAX_YEAR} ${r.filing === 'single' ? 'single' : 'MFJ'} brackets applied to ${money(r.taxable, 2)} (marginal ${percent(r.marginal * 100, 0)})`, result: money(r.grossTax, 2) },
    { label: 'Less credits', formula: `${money(r.grossTax, 2)} − ${money(r.credits, 2)}`, result: money(r.projTax, 2) },
    { label: 'Projected withholding', formula: `${money(r.ytdWH + r.spWH, 2)} to date + ${r.remaining} × ${money(r.perWH + r.spWH / Math.max(1, r.periodsPaid), 2)}${r.ssWH > 0 ? ` + Social Security ${money(r.ssWH, 2)}` : ''}${r.retWH > 0 ? ` + retirement distributions ${money(r.retWH, 2)}` : ''}${r.estPayments > 0 ? ` + estimated payments ${money(r.estPayments, 2)}` : ''}`, result: money(r.projPaid, 2) },
    ]),
    { label: r.gap > 0 ? 'Shortfall' : 'Overpayment', formula: `${money(r.projTax, 2)} − ${money(r.projPaid, 2)}`, result: money(Math.abs(r.gap), 2) },
    ...(r.gap > 0 ? [{ label: 'Plug withholding to land at $0', formula: 'the shortfall, withheld once before December 31 (bonus, RSU vest, or a retirement distribution with federal tax withheld); withholding is deemed paid evenly through the year, so the timing does not matter for the penalty', result: money(r.plug) }] : []),
    ...(r.remaining > 0 ? [{ label: 'Withholding per paycheck to land at $0', formula: `(${money(r.projTax, 2)} − estimates ${money(r.estPayments, 2)} − withheld so far ${money(r.ytdWH + r.spWH, 2)}${r.spWages > 0 ? ` − spouse on pace ${money(r.spWH / Math.max(1, r.periodsPaid) * r.remaining, 2)}` : ''}${r.retirementWH > 0 ? ` − Social Security & retirement ${money(r.retirementWH, 2)}` : ''}) ÷ ${r.remaining} = ${money(r.neededFromPrimary / r.remaining, 2)}`, result: money(r.targetPerCheck), note: `Whole dollars: current ${money(r.perWH, 2)} per paycheck ${r.gap > 0 ? `+ ${money(r.extraPerCheck)} extra` : `− ${money(r.reducePerCheck)} reduction${r.reduceCapped ? ' (capped at current withholding)' : ''}`}.` }] : []),
    ...(r.remaining > 0 && r.gap > 0 ? [
      { label: 'Extra per paycheck to close the gap', formula: `${money(r.gap, 2)} ÷ ${r.remaining}, rounded up to the next dollar`, result: money(r.extraPerCheck) },
      { label: 'Minimum for the 90% test', formula: r.penaltyDeMinimis ? `tax after withholding ${money(r.projTax - r.projWithholding, 2)} < $1,000 → no penalty` : `max(0, 90% × ${money(r.projTax, 2)} − ${money(r.projPaid, 2)}) ÷ ${r.remaining}, rounded up`, result: money(r.extraToSafeHarbor) },
    ] : []),
    ...(r.ssOption ? [{ label: 'Social Security withholding rate (Form W-4V)', formula: `(${money(r.ssWH, 2)} withheld now + ${money(r.gap, 2)} gap) ÷ ${money(r.ssBenefits, 2)} = ${percent(((r.ssWH + r.gap) / r.ssBenefits) * 100, 1)} → next W-4V rate (7, 10, 12 or 22%)${r.ssOption.leftover > 0 ? `; ${money(r.ssOption.leftover, 2)} above 22% ÷ ${r.periodsTotal} paychecks` : ''}`, result: `${percent(r.ssOption.rate * 100, 0)}${r.ssOption.leftover > 0 ? ` + ${money(r.ssOption.leftoverPerCheck)} per paycheck` : ''}`, note: 'A full year at this rate; a rate set now changes only the benefits still to come.' }] : []),
    ...(r.retOption ? [{ label: 'Retirement distribution withholding rate (Form W-4R / W-4P)', formula: `(${money(r.retWH, 2)} withheld now + ${money(r.gap, 2)} gap) ÷ ${money(r.retDist, 2)}, rounded up to a whole percent${r.retOption.leftover > 0 ? `, capped at 100%; ${money(r.retOption.leftover, 2)} left ÷ ${r.periodsTotal} paychecks` : ''}`, result: `${percent(r.retOption.rate * 100, 0)}${r.retOption.leftover > 0 ? ` + ${money(r.retOption.leftoverPerCheck)} per paycheck` : ''}`, note: 'A full year at this rate; a rate set now changes only the distributions still to come.' }] : []),
    ...(r.remaining > 0 && r.gap < 0 ? [
      { label: 'Reduction per paycheck', formula: `${money(Math.abs(r.gap), 2)} ÷ ${r.remaining} = ${money(Math.abs(r.gap) / r.remaining, 2)}, rounded down${r.reduceCapped ? `, capped at the ${money(r.perWHRounded)} being withheld` : ''}`, result: money(r.reducePerCheck), note: r.reduceCapped ? `${money(r.refundLocked, 2)} of the refund is locked in even at $0 withholding.` : undefined },
    ] : []),
  ], [r])
  // Plug mode has no spouse split: the figures are the household's totals.
  const married = form.filing === 'married' && !r.plugMode
  const owes = r.gap > 0

  // Refund with nothing withheld on this paycheck: the money came from the spouse's withholding or
  // from estimated payments, so no W-4 change on this paycheck can shrink it.
  const refundNoPrimary = !r.plugMode && !owes && r.gap < 0 && r.remaining > 0 && r.reducePerCheck === 0
  const refundSource = r.spWH > 0 && r.estPayments > 0 ? 'spouse withholding and estimated payments' : r.spWH > 0 ? 'spouse withholding' : 'estimated payments'
  // The third tile is the action figure: what changes on the W-4, or what an estimated payment must cover.
  const actionTile = owes
    ? r.remaining > 0
      ? { label: 'Extra per paycheck', value: money(r.extraPerCheck), note: `W-4 Step 4(c) · ${r.remaining} paychecks left` }
      : { label: 'Plug withholding or estimated payment', value: money(r.plug), tone: 'bad', note: 'one-time, before December 31 — no paychecks remain' }
    : r.remaining > 0 && r.reducePerCheck > 0
      ? {
          label: 'Could reduce per paycheck',
          value: money(r.reducePerCheck),
          tone: 'good',
          note: r.reduceCapped ? `all of current withholding · ${money(r.refundLocked)} refund locked in` : `${r.remaining} paychecks left`,
        }
      : r.remaining === 0
        ? { label: r.gap < 0 ? 'Refund expected at filing' : 'Nothing due at filing', value: money(Math.abs(r.gap)), tone: r.gap < 0 ? 'good' : undefined, note: 'no paychecks remain' }
        : refundNoPrimary
          ? { label: 'Change per paycheck', value: '$0', tone: 'good', note: `nothing withheld here · refund comes from ${refundSource}` }
          : r.plugMode
            ? { label: 'Plug needed', value: '$0', tone: 'good', note: r.gap < 0 ? `withholding already covers the tax, with ${money(Math.abs(r.gap))} to spare` : 'withholding exactly covers the tax' }
            : { label: 'Change per paycheck', value: '$0', note: 'withholding is on target' }

  // The same rates as a result line on screen: first one on the left, second on the right.
  const sourceCallouts = [
    ...(r.ssOption ? [{ label: `Or, for a full year like this one: Social Security withholding (W\u20114V)${r.ssOption.leftover > 0 ? ` + ${money(r.ssOption.leftoverPerCheck)} per paycheck` : ''}`, value: percent(r.ssOption.rate * 100, 0) }] : []),
    ...(r.retOption ? [{ label: `${r.ssOption ? 'Or' : 'Or, for a full year like this one:'} IRA / pension withholding (W\u20114R or W\u20114P)${r.retOption.leftover > 0 ? ` + ${money(r.retOption.leftoverPerCheck)} per paycheck` : ''}`, value: percent(r.retOption.rate * 100, 0) }] : []),
  ]

  // Shared copy — the screen Narrative / Note and the print prose / note render the same JSX.
  const narrative = (
    <>
      {r.plugMode
        ? `Against ${money(r.projTax)} of federal tax for the year, withholding comes to ${money(r.projWithholding)} (${money(r.ytdWH)} to date${r.remaining > 0 ? ` plus ${money(r.perWH)} on each of the ${r.remaining} remaining paychecks` : ''})`
        : `On the current pace, ${married ? 'the household' : 'the client'} ends the year with about ${money(r.projIncome)} of income and ${money(r.projTax)} of federal tax${r.credits > 0 ? ` after ${money(r.credits)} in credits` : ''}. Withholding is running at ${money(r.projWithholding)} for the year`}
      {r.estPayments > 0 ? ` plus ${money(r.estPayments)} in estimated payments` : ''}, which{' '}
      {owes ? `leaves a shortfall of ${money(r.gap)}` : r.gap < 0 ? `produces a refund of ${money(Math.abs(r.gap))}` : 'lands the return at $0'}.
      {owes ? ` The plug is ${money(r.plug)}: withhold that much once before December 31 — from a bonus, an RSU vest, or a retirement distribution — and the return lands at $0.` : ''}
      {owes && r.remaining > 0
        ? ` Adding ${money(r.extraPerCheck)} of extra withholding on each of the remaining ${r.remaining} paychecks closes the gap${
            r.penaltyShortfall > 0
              ? `; ${money(r.extraToSafeHarbor)} per paycheck is the minimum to reach the 90% safe harbor and avoid an underpayment penalty.`
              : r.penaltyDeMinimis
                ? '; because the tax after withholding is under $1,000, no underpayment penalty applies either way.'
                : '; the 90% safe harbor is already met, so the extra avoids the April bill rather than a penalty.'
          }`
        : ''}
      {owes && r.remaining === 0 ? ' No paychecks remain — the balance should be covered with an estimated payment.' : ''}
      {!owes && r.remaining > 0 && r.reducePerCheck > 0
        ? ` Withholding could come down by ${money(r.reducePerCheck)} on each of the remaining ${r.remaining} paychecks${
            r.reduceCapped ? ` — that is all of the current withholding, so ${money(r.refundLocked)} of the refund is locked in whatever the W-4 says` : ''
          }.`
        : ''}
      {refundNoPrimary ? ` The refund comes from ${refundSource}, not from this paycheck — nothing is being withheld here to reduce.` : ''}
    </>
  )
  const howToNote = owes && r.remaining > 0
    ? (
        <>
          Two ways to close the gap. <strong>The plug:</strong> have {money(r.plug)} of federal tax withheld once before December 31 — ask payroll to take it from a bonus or the final paychecks, or take a retirement distribution with that much withheld{r.retDist > 0 ? ' (an IRA distribution can have up to 100% withheld)' : ''}. Withholding counts as paid evenly across the year, so even a December plug avoids the underpayment penalty. <strong>Per paycheck:</strong> on a new Form W-4, enter {money(r.extraPerCheck)} on <strong>Step 4(c)</strong>; it takes effect with the next payroll cycle. With only a few paychecks left, the plug or an estimated payment is the surer route — see the Estimated Tax &amp; Safe Harbor Planner for the prior-year safe harbor.
        </>
      )
    : !owes && r.remaining > 0 && r.reducePerCheck > 0
      ? (
          <>
            Step 4(c) only adds withholding. To take less out, file a new Form W-4 with an amount in <strong>Step 3</strong> — payroll spreads a Step 3 entry across the year’s {r.periodsTotal} pay periods, so about {money(r.reducePerCheck * r.periodsTotal)} there trims roughly {money(r.reducePerCheck)} from each paycheck — or raise the Step 4(b) deductions entry. It takes effect with the next payroll cycle{r.reduceCapped ? `; ${money(r.refundLocked)} of the refund is already locked in and arrives at filing` : ''}. File a fresh W-4 in January so the reduction does not carry into next year.
          </>
        )
      : r.remaining === 0
        ? (
            <>
              No paychecks remain, so a W-4 change cannot help this tax year.{' '}
              {owes
                ? `Cover the ${money(r.gap)} with an estimated payment (Form 1040-ES) by January 15, and file a new W-4 for next year so the shortfall does not repeat — see the Estimated Tax & Safe Harbor Planner for the prior-year safe harbor.`
                : `The ${money(Math.abs(r.gap))} refund arrives when the return is filed; file a new W-4 in January if the over-withholding should not repeat next year.`}
            </>
          )
        : r.plugMode && !owes
          ? (
              <>
                No plug is needed: withholding to date plus what is still coming out already covers the year’s tax{r.gap < 0 ? `, with ${money(Math.abs(r.gap))} to spare` : ''}. The excess comes back as a refund at filing; if that is more than the client wants to lend the IRS, reduce the remaining per-paycheck withholding.
              </>
            )
        : refundNoPrimary
          ? (
              <>
                This paycheck already has no federal withholding, so a W-4 change here cannot shrink the refund.{' '}
                {r.spWH > 0 ? <>To take less out during the year, adjust the spouse’s Form W-4 (<strong>Step 3</strong> or Step 4(b)){r.estPayments > 0 ? ' or trim the remaining estimated payments' : ''}</> : 'To take less out during the year, reduce the remaining estimated payments'}, or let the {money(Math.abs(r.gap))} arrive as a refund at filing.
              </>
            )
          : (
              <>
                Withholding is on target — no W-4 change is needed. Re-run this check after a raise, a bonus, or any change in other income.
              </>
            )

  const today = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
  const filingLabel = married ? 'Married filing jointly' : 'Single'
  const freqLabel = (FREQ.find((f) => f.value === form.frequency) || FREQ[1]).label
  const inputs = r.plugMode ? [
    ['Start from', 'Known tax — just the plug'],
    ['Federal tax for the year', money(r.projTax)],
    ['Federal withholding to date', money(r.ytdWH)],
    ['Withholding per remaining paycheck', money(r.perWH)],
    ['Paychecks remaining', `${r.remaining}`],
    ['Estimated payments made', money(r.estPayments)],
  ] : [
    ['Filing status', filingLabel],
    ['Pay frequency', r.paychecksOverridden ? `${freqLabel.replace(/ \(\d+\)$/, '')} (${r.periodsTotal} this year)` : freqLabel],
    ['Pay periods paid so far', `${r.periodsPaid} of ${r.periodsTotal}`],
    ['YTD taxable wages', money(r.ytdWages)],
    ['YTD federal withholding', money(r.ytdWH)],
    ...(married
      ? [
          ['Spouse YTD taxable wages', money(r.spWages)],
          ['Spouse YTD federal withholding', money(r.spWH)],
        ]
      : []),
    ['Bonus or other wages still expected', money(r.bonus)],
    ['Other income (not from wages)', money(r.other)],
    ...(r.adjustments > 0 ? [['Adjustments to income', money(r.adjustments)]] : []),
    ...(r.ssBenefits > 0 || r.ssWH > 0 ? [['Social Security / withheld', `${money(r.ssBenefits)} / ${money(r.ssWH)}`]] : []),
    ...(r.retDist > 0 || r.retWH > 0 ? [['Distributions / withheld', `${money(r.retDist)} / ${money(r.retWH)}`]] : []),
    [
      'Deductions',
      form.deductionType === 'itemized'
        ? `Itemized · ${money(toNumber(form.itemized))}${r.usingStandardAnyway ? ' (standard used)' : ''}`
        : `Standard · ${money(r.stdDed)}`,
    ],
    ...(r.age65 > 0 ? [['Age 65 or older', r.filing === 'single' ? 'Yes' : r.age65 === 2 ? 'Both spouses' : 'One spouse']] : []),
    ['Tax credits expected', money(r.credits)],
    ['Estimated payments made', money(r.estPayments)],
  ]
  const assumptions = [
    `Uses ${TAX_YEAR} federal brackets. Capital gains, QBI, AMT, the additional Medicare tax, phaseouts, and itemized limits such as the SALT cap are not modeled.`,
    'Adjustments reduce income before the deduction. Payroll HSA contributions are already out of the pay stub’s taxable wages; do not enter them again.',
    'Social Security and distributions are full-year amounts; distributions are fully taxable. Taxable Social Security uses the provisional-income test.',
    'W-4V and W-4R / W-4P rates assume a full year like this one. W-4V allows only 7, 10, 12 or 22%, so the next rate up is shown.',
    'Age 65 or older adds $1,650 each ($2,050 single) to the standard deduction and the $6,000 senior deduction, phased out over $75,000 / $150,000.',
    'Wages and withholding follow the year-to-date pace over this year’s paychecks. A bonus has no assumed withholding; add it to YTD once paid.',
    'The plug is one-time withholding that lands the return at $0. Withholding counts as paid evenly (§6654(g)), so a December plug covers all four quarters.',
    'Per-paycheck figures are whole dollars. The 90% safe harbor uses this year’s tax, with no penalty under $1,000 owed. Prior-year test: Estimated Tax tool.',
    'State withholding is not modeled. New Hampshire has no wage tax; for MA/ME clients a separate state check applies.',
    'This is a planning estimate from a single pay stub, not a substitute for a completed Form W-4 worksheet.',
  ]

  // Page-1 action rows mirror the on-screen Callouts, branch for branch.
  const adjustRows = r.remaining > 0
    ? [
        {
          label: married
            ? `Primary earner’s federal withholding per paycheck to land at $0 (${r.remaining} left${r.spWages > 0 ? ', spouse on pace' : ''})`
            : `Federal withholding per paycheck to land at $0 (${r.remaining} paychecks left)`,
          value: r.targetPerCheck > 0 ? money(r.targetPerCheck) : '$0 — already covered',
        },
        { label: `Current federal withholding per paycheck${married ? ' (primary)' : ''}`, value: money(r.perWHRounded), sub: true },
        ...(owes
          ? [
              { label: 'Plug — one-time federal withholding before December 31 to land at $0', value: money(r.plug), total: true },
              { label: 'Or extra withholding per paycheck — Form W-4, Step 4(c)', value: money(r.extraPerCheck) },
              { label: 'Minimum extra per paycheck to avoid an underpayment penalty (90% test)', value: r.penaltyDeMinimis ? 'None — under $1,000' : money(r.extraToSafeHarbor), sub: true },
              ...(sourceCallouts.length ? [{ label: `Or, for a full year like this one: ${[r.ssOption ? 'W-4V on Social Security' : '', r.retOption ? 'W-4R / W-4P on distributions' : ''].filter(Boolean).join(' / ')}${[r.ssOption, r.retOption].some((o) => o && o.leftover > 0) ? ' (+ paycheck)' : ''}`, value: [r.ssOption, r.retOption].filter(Boolean).map((o) => percent(o.rate * 100, 0)).join(' / ') }] : []),
            ]
          : r.reducePerCheck > 0
            ? [
                { label: r.reduceCapped ? 'Over-withheld — could reduce per paycheck by (all of current withholding)' : 'Over-withheld — could reduce per paycheck by', value: money(r.reducePerCheck), total: true },
                ...(r.reduceCapped ? [{ label: 'Refund locked in even at $0 withholding on the remaining paychecks', value: money(r.refundLocked), sub: true }] : []),
                { label: 'Projected refund if nothing changes', value: money(Math.abs(r.gap)), sub: true },
              ]
            : refundNoPrimary
              ? [
                  { label: `Projected refund — comes from ${refundSource}; nothing withheld on this paycheck to reduce`, value: money(Math.abs(r.gap)), total: true },
                ]
              : []),
      ]
    : [
        { label: owes ? 'Plug — one-time withholding (bonus or retirement distribution) or estimated payment; no paychecks remain' : 'No paychecks remain — refund expected at filing', value: money(Math.abs(r.gap)), total: true },
        ...(owes ? [{ label: 'Shortfall against the 90% safe harbor', value: money(r.penaltyShortfall), sub: true }] : []),
      ]
  const compareGroups = [
    { label: 'Projected tax', bars: [{ label: 'Projected tax', value: r.projTax, color: TONE.navy }] },
    { label: 'Withholding on pace', bars: [{ label: 'Withholding', value: r.projWithholding, color: TONE.accent }] },
    ...(r.estPayments > 0 ? [{ label: 'Estimated payments', bars: [{ label: 'Estimated payments', value: r.estPayments, color: TONE.debt }] }] : []),
    { label: owes ? 'Plug (balance due)' : 'Refund', bars: [{ label: owes ? 'Plug (balance due)' : 'Refund', value: Math.abs(r.gap), color: owes ? TONE.tax : TONE.net }] },
  ]
  const coverageData = [
    { label: 'Withheld to date', value: r.ytdWH + r.spWH, color: TONE.navy },
    { label: 'Remaining paychecks (current pace)', value: r.wageWithholding - r.ytdWH - r.spWH, color: TONE.accent },
    ...(r.retirementWH > 0 ? [{ label: 'Social Security & retirement withholding', value: r.retirementWH, color: TONE.net }] : []),
    ...(r.estPayments > 0 ? [{ label: 'Estimated payments', value: r.estPayments, color: TONE.debt }] : []),
    ...(owes ? [{ label: 'Shortfall', value: r.gap, color: TONE.tax }] : []),
  ]
  const coverageTotal = coverageData.reduce((s, d) => s + Math.max(0, d.value), 0)

  const printReport = (
    <PrintDoc>
      {/* Page 1 is always compact: the longest branch (capped refund = 5 action rows, or owes with
          credits + estimated payments = 4–5 prose lines) otherwise runs the footer to the page edge. */}
      <PrintPage compact>
        <PrintBand
          title="Withholding Checkup"
          subtitle={r.plugMode ? 'The year’s federal tax against withholding to date — the one-time plug, or the per-paycheck change, that lands the return at $0.' : 'Full-year federal tax projected from a recent pay stub, compared with withholding on the current pace, and the W-4 change that closes the gap.'}
          meta={r.plugMode ? `Tax year ${TAX_YEAR} · plug from known tax · ${r.remaining} paychecks remaining` : `Tax year ${TAX_YEAR} projection · ${filingLabel} · ${r.remaining} of ${r.periodsTotal} paychecks remaining`}
          metaRight={today}
        />
        <PrintFeature
          label={owes ? 'Plug withholding to land at $0' : 'Projected refund at filing'}
          value={money(Math.abs(r.gap))}
          note={owes
            ? `= projected balance due · ${money(r.projTax)} tax · ${money(r.projPaid)} withholding & payments on pace · withhold once before December 31${r.remaining > 0 ? `, or ${money(r.extraPerCheck)} on each of the ${r.remaining} remaining paychecks` : ''}`
            : `${money(r.projTax)} projected tax · ${money(r.projPaid)} projected withholding & payments · ${percent(r.coverage * 100, 0)} covered`}
        />
        <PrintTiles
          items={[
            { label: r.plugMode ? 'Federal tax for the year' : 'Projected tax', value: money(r.projTax), note: r.plugMode ? 'as entered' : `marginal ${percent(r.marginal * 100, 0)}` },
            { label: 'Withholding & payments on pace', value: money(r.projPaid), note: `${percent(r.coverage * 100, 0)} of tax covered` },
            { label: actionTile.label, value: actionTile.value, note: actionTile.note, best: !owes && r.reducePerCheck > 0 },
          ]}
        />
        <PrintSection title={r.remaining > 0 ? 'The W-4 adjustment' : 'No paychecks remain'} note={r.remaining > 0 ? 'per remaining paycheck' : undefined}>
          <PrintRows rows={adjustRows} />
        </PrintSection>
        <PrintSection title="What this means">
          <PrintProse>{narrative}</PrintProse>
        </PrintSection>
        <PrintSection title="Projected tax vs. what is being paid" className="pr-chart">
          {r.projTax > 0 || r.projPaid > 0 ? (
            <BarCompare height={190} legend={false} groups={compareGroups} />
          ) : (
            <PrintProse>Enter the pay-stub figures — pay periods paid, year-to-date wages and withholding — to compare the projected tax with what is being paid.</PrintProse>
          )}
        </PrintSection>
        <PrintFooter page={1} pages={2} />
      </PrintPage>
      {/* Page 2: the coverage bar full width, then the income→balance ladder beside the two short row
          lists. The ladder's worst case (married, bonus, other income, credits, estimated payments) is
          13 rows, which the side-by-side layout absorbs without compact. */}
      <PrintPage last compact={(r.retDist > 0 || r.ssBenefits > 0) && (married && r.projSpouseWages > 0 || r.bonus > 0 || r.credits > 0 || r.estPayments > 0)}>
        <PrintPageHead title="Withholding Checkup" right={today} />
        <PrintSection title="Covering the projected tax" note={owes ? `${money(r.projTax)} of tax · ${percent(r.coverage * 100, 0)} covered on pace` : `${money(r.projPaid)} paid against ${money(r.projTax)} of tax`} className="pr-chart">
          {/* The legend is the "Where the money comes from" rows below (they add $ and % share). */}
          {coverageTotal > 0 ? (
            <StackedBar height={36} data={coverageData} legend={false} />
          ) : (
            <PrintProse>Enter year-to-date wages and withholding from the pay stub to see how the projected tax is being covered.</PrintProse>
          )}
        </PrintSection>
        <PrintCols>
          <PrintSection title={r.plugMode ? 'From the known tax to the balance' : 'From income to the balance'} note={r.plugMode ? 'tax as entered' : 'full-year projection'}>
            <PrintRows
              rows={r.plugMode ? [
                { label: 'Federal tax for the year (as entered)', value: money(r.projTax), total: true },
                { label: 'Federal withholding to date', value: money(r.ytdWH) },
                ...(r.remaining > 0 ? [{ label: `Remaining paychecks — ${r.remaining} × ${money(r.perWH)}`, value: money(r.perWH * r.remaining) }] : []),
                ...(r.estPayments > 0 ? [{ label: 'Estimated payments', value: money(r.estPayments), sub: true }] : []),
                { label: owes ? 'Balance due — the plug' : 'Refund', value: money(Math.abs(r.gap)), total: true },
              ] : [
                { label: r.bonus > 0 ? 'Projected wages at the current pace (primary)' : 'Projected wages (primary)', value: money(r.projWages - r.bonus) },
                ...(r.bonus > 0 ? [{ label: 'Bonus or other wages still expected', value: money(r.bonus) }] : []),
                ...(married && r.projSpouseWages > 0 ? [{ label: 'Projected wages (spouse)', value: money(r.projSpouseWages) }] : []),
                ...(r.other > 0 ? [{ label: 'Other income', value: money(r.other) }] : []),
                ...(r.retDist > 0 ? [{ label: 'IRA, pension & annuity distributions', value: money(r.retDist) }] : []),
                ...(r.ssBenefits > 0 ? [{ label: `Taxable Social Security (${percent((r.ssTaxable / r.ssBenefits) * 100, 0)} of ${money(r.ssBenefits)})`, value: money(r.ssTaxable) }] : []),
                { label: r.adjustments > 0 ? `Adjustments and ${r.senior > 0 ? 'deductions incl. senior' : 'deduction'}` : r.senior > 0 ? 'Deductions, including the senior deduction' : 'Deduction', value: `−${money(r.adjustments + r.deduction + r.senior)}`, sub: true },
                { label: 'Taxable income', value: money(r.taxable) },
                { label: `Federal tax (marginal ${percent(r.marginal * 100, 0)})`, value: money(r.grossTax) },
                ...(r.credits > 0 ? [{ label: 'Credits', value: `−${money(r.credits)}`, sub: true }] : []),
                { label: 'Projected tax', value: money(r.projTax), total: true },
                { label: r.retirementWH > 0 ? 'Withholding, all sources' : 'Projected withholding (current pace)', value: money(r.projWithholding) },
                ...(r.estPayments > 0 ? [{ label: 'Estimated payments', value: money(r.estPayments), sub: true }] : []),
                { label: owes ? 'Balance due' : 'Refund', value: money(Math.abs(r.gap)), total: true },
              ]}
            />
          </PrintSection>
          <div>
            <PrintSection title="Where the money comes from" note={owes ? 'share of projected tax' : 'share of total paid'}>
              {coverageTotal > 0 ? null : <PrintProse>Nothing to show yet — no wages, withholding, or payments entered.</PrintProse>}
              <PrintRows
                rows={coverageData.filter((d) => d.value > 0).map((d) => ({
                  label: (
                    <>
                      <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: d.color, marginRight: 6, verticalAlign: 'baseline', WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }} />
                      {d.label}
                    </>
                  ),
                  value: `${money(d.value)} · ${percent((d.value / Math.max(1, coverageTotal)) * 100, 0)}`,
                  sub: d.label === 'Shortfall',
                }))}
              />
            </PrintSection>
            <PrintSection title="Pace and safe harbor" note={r.plugMode ? `${r.remaining} paychecks remaining` : `${r.periodsPaid} of ${r.periodsTotal} paychecks in`}>
              <PrintRows
                rows={[
                  ...(r.plugMode ? [] : [{ label: 'Wages per paycheck (primary)', value: money(r.perWages) }]),
                  { label: 'Federal withholding per paycheck (primary)', value: money(r.perWHRounded) },
                  ...(married && r.spWH > 0 ? [{ label: 'Federal withholding per paycheck (spouse)', value: money(r.spWH / Math.max(1, r.periodsPaid)) }] : []),
                  { label: '90% of projected tax (safe-harbor floor)', value: money(r.ninety) },
                  { label: 'Tax after withholding ($1,000 penalty threshold)', value: money(Math.max(0, r.projTax - r.projWithholding)), sub: true },
                  { label: 'Shortfall against the 90% test', value: owes && r.penaltyDeMinimis ? 'None — under $1,000' : money(r.penaltyShortfall), sub: true },
                ]}
              />
            </PrintSection>
          </div>
        </PrintCols>
        <PrintNote title="Reading the result">{howToNote}</PrintNote>
        <PrintSection title="Inputs used in this estimate">
          <PrintInputs items={inputs} />
        </PrintSection>
        <PrintSection title="Assumptions">
          <PrintAssumptions items={assumptions} />
        </PrintSection>
        <PrintFooter page={2} pages={2} />
      </PrintPage>
    </PrintDoc>
  )

  return (
    <ToolShell
      title="Withholding Checkup (W-4)"
      subtitle="Will this client owe in April? Project full-year tax from a recent pay stub, compare it to withholding on the current pace, and get the W-4 adjustment that closes the gap over the remaining paychecks."
      onReset={() => setForm(BLANK)}
      onSample={() => setForm(form.mode === 'plug' ? SAMPLE_PLUG : SAMPLE)}
      steps={steps}
      printReport={printReport}
    >
      <div className="tool-grid">
        <div>
          <Panel title="Start from">
            <SegmentedField label="" value={form.mode} onChange={set('mode')} options={MODE} />
          </Panel>
          {r.plugMode ? (
            <Panel title="The plug">
              <MoneyField label="Federal tax for the year" value={form.knownTax} onChange={set('knownTax')} info="The year’s total federal tax from the projection or the preparer’s software — the number the withholding has to cover." />
              <MoneyField label="Federal withholding to date" value={form.withheldToDate} onChange={set('withheldToDate')} info="Everything withheld so far this year across all W-2s, 1099-Rs, and Social Security." />
              <div className="field-row">
                <MoneyField label="Withholding per remaining paycheck" value={form.perCheckNow} onChange={set('perCheckNow')} hint="Leave 0 to size the plug on its own." />
                <NumberField label="Paychecks remaining" value={form.remainingChecks} onChange={set('remainingChecks')} />
              </div>
              <MoneyField label="Estimated payments made" value={form.estimatedPayments} onChange={set('estimatedPayments')} />
            </Panel>
          ) : null}
          {r.plugMode ? null : (
          <>
          <Panel title="From the most recent pay stub">
            <SegmentedField label="Filing status" value={form.filing} onChange={set('filing')} options={FILING} />
            <PillField label="Pay frequency" value={form.frequency} onChange={(v) => setForm((f) => ({ ...f, frequency: v, paychecksThisYear: '' }))} options={FREQ} />
            <div className="field-row">
              <NumberField
                label="Paychecks this year"
                value={form.paychecksThisYear}
                onChange={set('paychecksThisYear')}
                placeholder={String(r.periodsDefault)}
                info="Leave blank for the usual count. Depending on where paydays fall, some years have 27 biweekly or 53 weekly paychecks; check the payroll calendar."
                hint={r.paychecksOverridden ? `Usually ${r.periodsDefault}` : undefined}
              />
              <NumberField
                label="Pay periods paid so far"
                value={form.periodsPaid}
                onChange={set('periodsPaid')}
                info="Count the paychecks received to date. The tool assumes the same pay and withholding continue for the remaining periods."
                hint={r.periodsPaid > 0 ? `${r.remaining} paychecks remain of ${r.periodsTotal}` : undefined}
              />
            </div>
            <div className="field-row">
              <MoneyField label="YTD taxable wages" value={form.ytdWages} onChange={set('ytdWages')} info="Federal taxable wages year-to-date (after pre-tax 401(k), health premiums, etc.)." />
              <MoneyField label="YTD federal withholding" value={form.ytdWithholding} onChange={set('ytdWithholding')} />
            </div>
            {married ? (
              <div className="field-row">
                <MoneyField label="Spouse YTD taxable wages" value={form.spouseYtdWages} onChange={set('spouseYtdWages')} hint="Leave blank if none." />
                <MoneyField label="Spouse YTD federal withholding" value={form.spouseYtdWithholding} onChange={set('spouseYtdWithholding')} />
              </div>
            ) : null}
          </Panel>

          <RefinePanel title="Social Security & retirement income" summary="benefits, IRA and pension distributions, and what is withheld from them">
            <div className="field-row">
              <MoneyField label="Social Security for the year" value={form.ssBenefits} onChange={set('ssBenefits')} info="Gross benefits for the full year, both spouses combined (Form SSA-1099, box 5): the monthly benefit before Medicare premiums, times 12." />
              <MoneyField label="Federal tax withheld from it" value={form.ssWithholding} onChange={set('ssWithholding')} info="Full year. Set on Form W-4V at 7, 10, 12 or 22% of each benefit (SSA-1099, box 6)." />
            </div>
            <div className="field-row">
              <MoneyField label="IRA, pension & annuity distributions" value={form.retirementDist} onChange={set('retirementDist')} info="Taxable amount for the full year, received so far plus still expected (Form 1099-R, box 2a). Leave out Roth and rolled-over amounts." />
              <MoneyField label="Federal tax withheld from them" value={form.retirementWithholding} onChange={set('retirementWithholding')} info="Full year (Form 1099-R, box 4)." />
            </div>
            <SegmentedField label="Age 65 or older" value={married ? form.age65 : form.age65 === '0' ? '0' : '1'} onChange={set('age65')} options={married ? AGE65 : [{ value: '0', label: 'No' }, { value: '1', label: 'Yes' }]} />
          </RefinePanel>

          <RefinePanel summary="bonus, other income, adjustments, deductions, credits, estimated payments">
            <div className="field-row">
              <MoneyField label="Bonus or other wages still expected" value={form.bonus} onChange={set('bonus')} info="Wages beyond the regular pace — a year-end bonus, RSU vest, commission." />
              <MoneyField label="Other income (not from wages)" value={form.otherIncome} onChange={set('otherIncome')} info="Interest, dividends, side income — anything with little or no withholding. Social Security and retirement distributions have their own lines above." />
            </div>
            <MoneyField
              label="Adjustments to income"
              value={form.adjustments}
              onChange={set('adjustments')}
              info="Deductions taken whether or not the client itemizes: HSA contributions made outside payroll, deductible traditional IRA contributions, half of self-employment tax, student loan interest."
              hint="Do not include HSA or 401(k) money taken out of the paycheck — it is already left out of the taxable wages on the pay stub."
            />
            <div className="field-row">
              <SegmentedField label="Deductions" value={form.deductionType} onChange={set('deductionType')} options={DEDUCTION} />
              {form.deductionType === 'itemized' ? (
                <MoneyField label="Itemized total" value={form.itemized} onChange={set('itemized')} hint={r.usingStandardAnyway ? `Below the ${money(r.stdDed)} standard deduction — standard used.` : undefined} />
              ) : (
                <div />
              )}
            </div>
            <div className="field-row">
              <MoneyField label="Tax credits expected" value={form.credits} onChange={set('credits')} info="Child tax credit, dependent care, education credits — reduce tax dollar for dollar." />
              <MoneyField label="Estimated payments made" value={form.estimatedPayments} onChange={set('estimatedPayments')} />
            </div>
          </RefinePanel>
          </>
          )}
        </div>

        <div>
          <section className="report">
            <ReportHeader
              sectionTitle="Withholding Checkup"
              meta={`Tax year ${TAX_YEAR} projection · ${r.remaining} paychecks remaining`}
              metaRight={new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}
            />
            <FeatureBlock
              label={owes ? 'Plug withholding to land at $0' : 'Projected refund at filing'}
              value={money(Math.abs(r.gap))}
              note={owes
                ? `= projected balance due · ${money(r.projTax)} tax · ${money(r.projPaid)} withholding & payments on pace · withhold once before December 31${r.remaining > 0 ? `, or ${money(r.extraPerCheck)} on each of the ${r.remaining} remaining paychecks` : ''}`
                : `${money(r.projTax)} projected tax · ${money(r.projPaid)} projected withholding & payments · ${percent(r.coverage * 100, 0)} covered`}
            />
            <StatTiles
              items={[
                { label: r.plugMode ? 'Federal tax for the year' : 'Projected tax', value: money(r.projTax), note: r.plugMode ? 'as entered' : `marginal ${percent(r.marginal * 100, 0)}` },
                { label: 'Withholding & payments on pace', value: money(r.projPaid), note: `${percent(r.coverage * 100, 0)} of tax covered` },
                actionTile,
              ]}
            />

            {r.remaining > 0 ? (
              <Callout
                label={married
                  ? `Set the primary earner’s federal withholding to this per paycheck (${r.remaining} left${r.spWages > 0 ? ', spouse on pace' : ''}) to land at $0`
                  : `Set federal withholding to this per paycheck (${r.remaining} left) to land at $0`}
                value={money(r.targetPerCheck)}
                rightLabel={married ? 'Current per paycheck (primary)' : 'Current per paycheck'}
                rightValue={money(r.perWHRounded)}
                tone={r.targetPerCheck > r.perWHRounded ? 'warn' : 'good'}
              />
            ) : null}
            {r.remaining > 0 && owes ? (
              <Callout
                label="W-4 adjustment — Step 4(c), extra withholding per paycheck"
                value={money(r.extraPerCheck)}
                rightLabel="Minimum to avoid an underpayment penalty (90% test)"
                rightValue={r.penaltyDeMinimis ? 'None — under $1,000' : money(r.extraToSafeHarbor)}
                tone={r.penaltyShortfall > 0 ? 'warn' : 'good'}
              />
            ) : null}
            {sourceCallouts.length ? (
              <Callout
                label={sourceCallouts[0].label}
                value={sourceCallouts[0].value}
                rightLabel={sourceCallouts[1]?.label}
                rightValue={sourceCallouts[1]?.value}
                tone="good"
              />
            ) : null}
            {r.remaining > 0 && !owes && r.reducePerCheck > 0 ? (
              <Callout
                label={r.reduceCapped ? 'Over-withheld — could reduce per paycheck by (all of current withholding)' : 'Over-withheld — could reduce per paycheck by'}
                value={money(r.reducePerCheck)}
                rightLabel={r.reduceCapped ? 'Refund locked in regardless' : 'Projected refund'}
                rightValue={money(r.reduceCapped ? r.refundLocked : Math.abs(r.gap))}
                tone="good"
              />
            ) : null}

            <div className="result-list">
              {r.plugMode ? (
                <>
                  <ResultRow label="Federal tax for the year (as entered)" value={r.projTax} total />
                  <ResultRow label="Federal withholding to date" value={r.ytdWH} />
                  {r.remaining > 0 ? <ResultRow label={`Remaining paychecks — ${r.remaining} × ${money(r.perWH)}`} value={r.perWH * r.remaining} /> : null}
                </>
              ) : (
                <>
                  <ResultRow label={r.bonus > 0 ? 'Projected wages at the current pace (primary)' : 'Projected wages (primary)'} value={r.projWages - r.bonus} />
                  {r.bonus > 0 ? <ResultRow label="Bonus or other wages still expected" value={r.bonus} /> : null}
                  {married && r.projSpouseWages > 0 ? <ResultRow label="Projected wages (spouse)" value={r.projSpouseWages} /> : null}
                  {r.other > 0 ? <ResultRow label="Other income" value={r.other} /> : null}
                  {r.retDist > 0 ? <ResultRow label="IRA, pension & annuity distributions" value={r.retDist} /> : null}
                  {r.ssBenefits > 0 ? <ResultRow label={`Taxable Social Security (${percent((r.ssTaxable / r.ssBenefits) * 100, 0)} of ${money(r.ssBenefits)})`} value={r.ssTaxable} /> : null}
                  {r.adjustments > 0 ? <ResultRow label="Adjustments to income" value={-r.adjustments} sub /> : null}
                  <ResultRow label={r.senior > 0 ? 'Deductions, including the senior deduction' : 'Deduction'} value={-(r.deduction + r.senior)} sub />
                  <ResultRow label="Taxable income" value={r.taxable} />
                  <ResultRow label={`Federal tax (marginal ${percent(r.marginal * 100, 0)})`} value={r.grossTax} />
                  {r.credits > 0 ? <ResultRow label="Credits" value={-r.credits} sub /> : null}
                  <ResultRow label="Projected tax" value={r.projTax} total />
                  <ResultRow label="Projected withholding (current pace)" value={r.wageWithholding} />
                  {r.ssWH > 0 ? <ResultRow label="Withheld from Social Security" value={r.ssWH} /> : null}
                  {r.retWH > 0 ? <ResultRow label="Withheld from retirement distributions" value={r.retWH} /> : null}
                </>
              )}
              {r.estPayments > 0 ? <ResultRow label="Estimated payments" value={r.estPayments} sub /> : null}
              <ResultRow label={owes ? 'Balance due — the plug' : 'Refund'} value={Math.abs(r.gap)} total negative={owes} positive={!owes} />
            </div>

            <Narrative>{narrative}</Narrative>

            <div className="chart-block" style={{ marginTop: 22 }}>
              <div className="panel-title" style={{ border: 'none', paddingBottom: 6, marginBottom: 12 }}>
                Covering the projected tax
              </div>
              <StackedBar data={coverageData} />
            </div>
            <div className="report-footer">Prepared for discussion with Grott Luker &amp; Co.</div>
          </section>
        </div>
      </div>

      <Note title="How to apply the adjustment">{howToNote}</Note>

      <Assumptions items={assumptions} />
    </ToolShell>
  )
}
