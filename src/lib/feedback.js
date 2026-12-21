// CPA roadmap poll — shared between the form, the Worker, the dev API, and the
// tally in Client results, so the questions can never drift apart.
//
// Version 2 (2026-09-16). Stage one is the CPA tools: each tool is a sentence and
// a screenshot of its report; the CPA gives a quick assessment or checks "works as
// is", plus one open box. No grading, no ranking: tool assignments are made by
// email. The other sections are reviewed later, one a month; sectionNotes stays
// in the schema for that.
import { TOOLS, GROUPS, GROUP_ORDER } from './tools.js'
import { isValidEmail } from './knowYourNumbers.js'

export const FEEDBACK_LIMITS = {
  body: 32 * 1024,
  name: 80,
  email: 120,
  firm: 80,
  text: 1500,
  otherIdea: 200,
}

export const CPA_GROUP = 'cpa'
export const OTHER_GROUPS = GROUP_ORDER.filter((g) => g !== CPA_GROUP)

// What each CPA tool does, what it takes, and what it gives back. Written from
// the tool code; keep in step when a tool changes.
export const CPA_TOOL_SPECS = {
  'estimated-tax': {
    quick: "Projects this year’s tax, tests the safe harbor, and sizes the remaining quarterly payments.",
    model:
      'Projects the year’s federal tax (and a simplified state tax) from expected income, tests both safe-harbor bases (90% of this year’s tax, or 100%/110% of last year’s), nets the withholding and estimated payments already in, and spreads what remains over the quarters left.',
    inputs: ['Expected total income this year', 'Withholding expected this year', 'Estimated payments already made', 'Filing status', 'Quarters remaining', 'Prior-year total tax (for the safe harbor)', 'State'],
    outputs: ['Projected federal and state tax', 'Safe-harbor amount under each basis', 'Already covered vs. remaining required', 'Suggested payment per remaining quarter', 'Projected balance due at filing', 'Every step of the math'],
  },
  'multi-year-projection': {
    quick: "Roth conversions and RMDs to the end of the plan, this year's cost up front, and the benefit to the client alone and with heirs, at the end and in today's dollars — do nothing vs. act. A second view prices one Q4 conversion for this year only.",
    model:
      'Projects year by year to a chosen end age. RMDs start at 73 or 75 by year of birth on the Uniform Lifetime table; Social Security is taxed by the provisional-income test; brackets and the deduction can be indexed. Conversions either fill a chosen bracket each year through a chosen age, or run at a set amount for a set number of years. IRMAA is applied from 65 on MAGI two years back. Whatever is still pre-tax at the end is valued two ways: after tax at the client’s own rate (the client alone, no heirs, the baseline) and at the heirs’ bracket (10-year rule, with heirs), giving after-tax wealth for the plan and for doing nothing. Each benefit is also shown in today’s dollars (2.5% discount rate by default). The first year is also shown on its own: tax on the conversion, effective rate, net to Roth, IRMAA triggered. A separate one-year view (This year only) prices a Q4 conversion against the client’s projected income for the year, with Social Security taxation, the senior deduction, gains, net investment income tax, state tax, and IRMAA.',
    inputs: ['Year of birth, filing status, end age', 'Pre-tax, Roth, and taxable balances', 'Wages and retirement age; Social Security and claiming age; pension; other income', 'Conversion mode: none, fill to the top of the 12/22/24% bracket through an age, or a set amount for N years', 'Heirs’ tax bracket', 'Return, inflation indexing, state', 'Discount rate for today’s dollars (2.5%) and the client’s own tax rate on what is left (derived by default)'],
    outputs: ['Benefit to the client alone (no heirs), plan vs. do nothing, at the end age and in today’s dollars', 'What the heirs add on top, and the family total', 'Lifetime tax and lifetime IRMAA both ways, also in today’s dollars', 'Ending pre-tax, Roth, and taxable balances; heirs’ tax', 'This year’s conversion: tax, effective rate, net to Roth, IRMAA in two years', 'Year-by-year line chart, bracket-fill columns, and table', 'One-year view: tax added by a conversion at each amount, room left in the bracket and before the IRMAA line, and the cost of the next $10,000'],
  },
  'exchange-1031': {
    quick: "A full or partial like-kind exchange: the gain deferred, the boot taxed now against an outright sale, the new basis, and the deadlines.",
    model:
      'A full or partial like-kind exchange: realized gain on the relinquished property, cash and mortgage boot, gain recognized, §1250 recapture at 25% with the balance at capital-gains rates plus NIIT, deferred gain, and carryover basis in the replacement property. Full exchange, partial exchange, and outright sale side by side, with the 45- and 180-day deadlines.',
    inputs: ['Relinquished property: sale price, selling costs, cost, improvements, depreciation, mortgage payoff', 'Replacement property: price, closing costs, new mortgage, cash added or taken', 'Filing status, other income, state', 'Sale closing date'],
    outputs: ['Realized gain and boot', 'Gain recognized, recapture, and tax due', 'Gain deferred and replacement-property basis', 'Full vs. partial vs. taxable sale', 'Identification and closing deadlines'],
  },
  'retirement-tax-map': {
    quick: "Each retirement income source traced to AGI, taxable Social Security, tax, IRMAA, and after-tax cash flow, for two scenarios.",
    model:
      'Maps each retirement income source into the return: gross income, how much Social Security becomes taxable, AGI, taxable income, federal and state tax, effective rate, IRMAA exposure, and after-tax cash flow. A second scenario can be run alongside for comparison.',
    inputs: ['Filing status and state', 'Income by source: wages, Social Security, pension, IRA withdrawals, Roth withdrawals, capital gains, interest and dividends, other', 'The same for a second scenario, optionally'],
    outputs: ['Gross income, taxable Social Security, AGI, taxable income', 'Federal, state, and total tax; effective rate', 'IRMAA tier and annual surcharge', 'After-tax cash flow', 'Scenario A vs. B side by side'],
  },
  'withholding-checkup': {
    quick: "From a mid-year pay stub to the W-4 adjustment that avoids an April surprise.",
    model:
      'Annualizes year-to-date pay stubs by pay frequency, projects the full-year tax with Social Security (taxable share by the provisional-income test), retirement distributions, adjustments, deductions, credits, other income, and any bonus still coming, compares it with withholding on its current pace plus what is withheld from Social Security and distributions and any estimated payments, and turns the gap into a W-4 Step 4(c) amount per remaining paycheck. Also shows the minimum to clear the 90% safe harbor.',
    inputs: ['Filing status, pay frequency, and paychecks this year (27 or 53 in some years)', 'Pay periods paid so far', 'YTD wages and federal withholding, for each spouse', 'Social Security and IRA, pension and annuity distributions, with what is withheld from each', 'Age 65 or older', 'Bonus or other wages still expected', 'Other income, adjustments to income (HSA, IRA), deductions (standard or itemized), credits, estimated payments'],
    outputs: ['Projected full-year tax and marginal rate', 'Projected withholding at the current pace', 'Balance due or refund at filing', 'Extra withholding per paycheck to close the gap, or how much to reduce it', 'Minimum per paycheck to avoid a penalty', 'When the client owes: the W-4V rate on Social Security and the W-4R / W-4P rate on distributions that would cover the gap instead'],
  },
  'capital-gains-harvesting': {
    quick: "Room left in the 0% and 15% brackets, and what harvesting losses against planned gains saves.",
    model:
      'How much long-term gain fits in the 0% and 15% brackets given ordinary income, the tax on planned long- and short-term realizations, and the offset from harvesting losses, including the $3,000 ordinary-income offset, the carryforward, and the 3.8% net investment income tax.',
    inputs: ['Filing status', 'Ordinary taxable income before gains', 'Long-term and short-term gains planned', 'Unrealized losses available', 'Loss carryforward from prior years', 'Other investment income'],
    outputs: ['Headroom left in the 0% and 15% brackets', 'Gains after losses, long and short', 'Long-term tax, short-term tax, NIIT, ordinary-income offset', 'Federal tax with vs. without harvesting, and the amount saved', 'Carryforward to next year'],
  },
  'charitable-giving-optimizer': {
    quick: "Give annually, bunch into a donor-advised fund, or give from the IRA as a QCD — which saves the most.",
    model:
      'Same gifts, three routes: give every year, bunch two or three years into one (usually a donor-advised fund), or give from an IRA as a qualified charitable distribution at 70½ or older. Applies the 2026 rules: SALT cap and phase-down, the 0.5%-of-AGI floor on itemized gifts, the §68 cap for top-bracket filers, the non-itemizer deduction, and the senior deduction.',
    inputs: ['Filing status and AGI', 'Charitable giving per year', 'Age and annual IRA required distribution', 'State and local taxes paid, mortgage interest, other itemized deductions', 'Bunching window (2 or 3 years)'],
    outputs: ['Tax saved under each route over the window', 'Deduction actually captured each year', 'Best route for this client', 'Donor-advised fund vs. QCD comparison table'],
  },
}

// CPA tools in dashboard order, each with its spec (planned tools fall back to their plan).
export const CPA_TOOLS = TOOLS.filter((t) => t.group === CPA_GROUP).map((t) => {
  const spec = CPA_TOOL_SPECS[t.id] || {}
  return {
    id: t.id,
    label: t.title,
    status: t.status,
    path: t.path,
    planned: !CPA_TOOL_SPECS[t.id] && !!t.plan,
    quick: spec.quick || t.description,
    shot: CPA_TOOL_SPECS[t.id] ? `/poll/${t.id}.jpg` : null,
    model: spec.model || t.plan || t.description,
    inputs: spec.inputs || t.planInputs || [],
    outputs: spec.outputs || [],
  }
})

// The BlueLine sections, each with the titles of the tools it holds.
export const SECTIONS = OTHER_GROUPS.map((gid) => ({
  id: gid,
  title: GROUPS[gid].title,
  description: GROUPS[gid].description,
  tools: TOOLS.filter((t) => t.group === gid).map((t) => ({ id: t.id, label: t.title, status: t.status })),
}))

export const TOOL_COUNT = TOOLS.length
export const CPA_COUNT = CPA_TOOLS.length

// Legacy (poll v1) scale, kept so older answers still read in Client results.
export const RATINGS = [
  { id: 0, label: 'Not useful', short: 'No' },
  { id: 1, label: 'Marginal', short: 'Low' },
  { id: 2, label: 'Useful', short: 'Useful' },
  { id: 3, label: 'Very useful', short: 'Very' },
  { id: 4, label: 'Must have', short: 'Must' },
]
export const RATING_MAX = RATINGS.length - 1
export const RATED_TOOLS = GROUP_ORDER.flatMap((gid) =>
  TOOLS.filter((t) => t.group === gid).map((t) => ({ id: t.id, label: t.title, group: gid, groupTitle: GROUPS[gid].title, status: t.status })),
)

const trimmed = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

export function blankAnswers() {
  return {
    version: 2,
    toolNotes: {}, // { toolId: text } — what to add, change, or include
    toolAsIs: [], // toolIds marked "works as is"
    sectionNotes: {}, // { groupId: text } — add, remove, thoughts
    anythingElse: '',
    name: '',
    email: '',
    firm: '',
  }
}

// Validate + clean a poll submission. Returns { value } or { error }.
export function normalizeFeedback(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'Invalid request body.' }
  const out = blankAnswers()
  const cpaIds = new Set(CPA_TOOLS.map((t) => t.id))
  const sectionIds = new Set(SECTIONS.map((s) => s.id))

  const notes = body.toolNotes && typeof body.toolNotes === 'object' && !Array.isArray(body.toolNotes) ? body.toolNotes : {}
  for (const id of cpaIds) {
    const v = trimmed(notes[id], FEEDBACK_LIMITS.text)
    if (v) out.toolNotes[id] = v
  }
  const idList = (v) => (Array.isArray(v) ? [...new Set(v.filter((x) => cpaIds.has(x)))] : [])
  out.toolAsIs = idList(body.toolAsIs)

  const sec = body.sectionNotes && typeof body.sectionNotes === 'object' && !Array.isArray(body.sectionNotes) ? body.sectionNotes : {}
  for (const id of sectionIds) {
    const v = trimmed(sec[id], FEEDBACK_LIMITS.text)
    if (v) out.sectionNotes[id] = v
  }
  out.anythingElse = trimmed(body.anythingElse, FEEDBACK_LIMITS.text)

  out.name = trimmed(body.name, FEEDBACK_LIMITS.name)
  out.email = trimmed(body.email, FEEDBACK_LIMITS.email)
  out.firm = trimmed(body.firm, FEEDBACK_LIMITS.firm)
  if (out.email && !isValidEmail(out.email)) return { error: 'That email address does not look right.' }

  const answered =
    Object.keys(out.toolNotes).length || out.toolAsIs.length ||
    Object.keys(out.sectionNotes).length || out.anythingElse
  if (!answered) return { error: 'Answer at least one question before sending.' }
  return { value: out }
}

const isV2 = (r) => r && (r.version === 2 || r.toolNotes || r.sectionNotes)

// Tally submissions for the results view.
export function tally(rows) {
  const v2 = rows.filter(isV2)
  const legacy = rows.filter((r) => !isV2(r) && r.toolInterest && Object.keys(r.toolInterest).length)
  const who = (r) => ({ id: r.id, created_at: r.created_at, name: r.name || '', firm: r.firm || '' })

  const cpaTools = CPA_TOOLS.map((t) => ({
    ...t,
    asIs: v2.filter((r) => (r.toolAsIs || []).includes(t.id)).length,
    notes: v2.filter((r) => r.toolNotes?.[t.id]).map((r) => ({ ...who(r), text: r.toolNotes[t.id] })),
  }))
  const sections = SECTIONS.map((s) => ({
    ...s,
    notes: v2.filter((r) => r.sectionNotes?.[s.id]).map((r) => ({ ...who(r), text: r.sectionNotes[s.id] })),
  }))
  const anythingElse = v2.filter((r) => r.anythingElse).map((r) => ({ ...who(r), text: r.anythingElse }))

  // Legacy ratings, only if any v1 answers exist.
  let legacyTools = null
  if (legacy.length) {
    legacyTools = RATED_TOOLS.map((t) => {
      const votes = legacy.map((r) => r.toolInterest?.[t.id]).filter((v) => Number.isInteger(v))
      const avg = votes.length ? votes.reduce((x, y) => x + y, 0) / votes.length : null
      return { ...t, n: votes.length, score: avg === null ? null : Math.round((avg / RATING_MAX) * 100) }
    }).filter((t) => t.n > 0).sort((a, b) => b.score - a.score)
  }
  return { n: rows.length, n2: v2.length, nLegacy: legacy.length, cpaTools, sections, anythingElse, legacyTools }
}
