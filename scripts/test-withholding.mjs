// Withholding Checkup engine: paychecks this year, adjustments, Social Security and retirement withholding, age 65+,
// and the W-4V / W-4R rates. Run with: node scripts/test-withholding.mjs   (or npm run test:engine)
import { computeWithholding as c, w4vRate, distributionRate } from '../src/lib/withholding.js'
import { ordinaryTax } from '../src/lib/tax.js'

let pass = 0, fail = 0
const ok = (cond, msg, extra) => { if (cond) pass++; else { fail++; console.log('FAIL:', msg, extra ?? '') } }
const near = (a, b, tol = 0.01) => Math.abs(a - b) <= tol

const base = {
  mode: 'paystub', filing: 'married', frequency: '26', periodsPaid: '20', ytdWages: '80000', ytdWithholding: '8000',
  spouseYtdWages: '', spouseYtdWithholding: '', bonus: '0', otherIncome: '0', deductionType: 'standard', itemized: '',
  credits: '0', estimatedPayments: '0',
}

// ---------- 1. Paychecks this year
let r = c(base)
ok(r.periodsTotal === 26 && r.remaining === 6 && !r.paychecksOverridden, 'blank: biweekly means 26 paychecks')
r = c({ ...base, paychecksThisYear: '27' })
ok(r.periodsTotal === 27 && r.remaining === 7 && r.paychecksOverridden, '27 biweekly paychecks: 7 remain after 20')
ok(near(r.projWages, 80000 + 4000 * 7), '27 paychecks: wages projected over the extra paycheck', r.projWages)
ok(near(r.projWithholding, 8000 + 400 * 7), '27 paychecks: withholding projected over the extra paycheck', r.projWithholding)
r = c({ ...base, frequency: '52', periodsPaid: '50', paychecksThisYear: '53' })
ok(r.periodsTotal === 53 && r.remaining === 3, '53 weekly paychecks')
r = c({ ...base, paychecksThisYear: '26' })
ok(!r.paychecksOverridden, 'entering the usual count is not an override')

// ---------- 2. Adjustments to income
const plain = c(base)
r = c({ ...base, adjustments: '4300' })
ok(near(r.agi, plain.agi - 4300) && near(r.taxable, plain.taxable - 4300), 'adjustments reduce AGI and taxable income dollar for dollar')
ok(near(plain.projTax - r.projTax, 4300 * plain.marginal), 'at one marginal rate, the tax saved is the adjustment times the rate', [plain.projTax - r.projTax])
r = c({ ...base, adjustments: '4300', deductionType: 'itemized', itemized: '40000' })
ok(near(r.taxable, Math.max(0, r.agi - 40000)), 'adjustments apply on top of itemized deductions too')

// ---------- 3. Itemized below the standard deduction uses the standard deduction
r = c({ ...base, deductionType: 'itemized', itemized: '10000' })
ok(r.usingStandardAnyway && r.deduction === 32200, 'itemized below standard: standard deduction used', r.deduction)
r = c({ ...base, deductionType: 'itemized', itemized: '40000' })
ok(!r.usingStandardAnyway && r.deduction === 40000, 'itemized above standard: itemized used')

// ---------- 4. Social Security: provisional income, 0 / 50 / 85%
const retiree = { ...base, periodsPaid: '26', ytdWages: '0', ytdWithholding: '0' }
r = c({ ...retiree, ssBenefits: '30000' })
ok(r.ssTaxable === 0, 'MFJ, Social Security only, $30k: nothing taxable (provisional $15k < $32k)')
r = c({ ...retiree, ssBenefits: '30000', retirementDist: '25000' })
// provisional = 25,000 + 15,000 = 40,000: 50% × (40,000 − 32,000) = 4,000
ok(near(r.ssTaxable, 4000), 'MFJ, $25k IRA + $30k SS: $4,000 taxable', r.ssTaxable)
r = c({ ...base, ssBenefits: '30000' })
ok(near(r.ssTaxable, 25500), 'MFJ with $104k of wages: 85% of benefits taxable', r.ssTaxable)
r = c({ ...retiree, ssBenefits: '30000', retirementDist: '25000', adjustments: '4000' })
ok(near(r.ssTaxable, 2000), 'adjustments lower provisional income before the Social Security test', r.ssTaxable)
r = c({ ...retiree, filing: 'single', ssBenefits: '24000', retirementDist: '20000' })
// provisional 32,000: tier1 = min(4,500, 12,000) = 4,500; 0.85 × (32,000 − 34,000) < 0 → 50% × (32,000 − 25,000) = 3,500
ok(near(r.ssTaxable, 3500), 'single, $20k IRA + $24k SS: $3,500 taxable', r.ssTaxable)
ok(near(r.projIncome, 20000 + 3500), 'only the taxable share of Social Security is income')

// ---------- 5. Withholding from Social Security and distributions counts toward the year
r = c({ ...base, ssBenefits: '30000', ssWithholding: '3000', retirementDist: '12000', retirementWithholding: '1200' })
ok(near(r.projWithholding, plain.projWithholding + 4200), 'source withholding is added to paycheck withholding')
ok(near(r.retirementWH, 4200) && near(r.wageWithholding, plain.projWithholding), 'and reported separately from the paychecks')
ok(near(r.neededFromPrimary, Math.max(0, r.projTax - r.ytdWH - 4200)), 'the per-paycheck target nets out source withholding')

// ---------- 6. W-4V and W-4R rates
ok(w4vRate(2000, 30000).rate === 0.07, '$2,000 on $30,000 of benefits: 7% (6.7% needed)')
ok(w4vRate(2200, 30000).rate === 0.1, '$2,200: 10% (7.3% needed)')
ok(w4vRate(2100, 30000).rate === 0.07, 'exactly 7% needed: 7%')
const top = w4vRate(9000, 30000)
ok(top.rate === 0.22 && near(top.leftover, 2400), 'above 22%: 22% with the rest left over', top)
ok(distributionRate(2300, 10000).rate === 0.23, 'distributions: rounded up to a whole percent')
ok(distributionRate(2200, 10000).rate === 0.22, 'distributions: an exact percent is not rounded up')
const all = distributionRate(15000, 10000)
ok(all.rate === 1 && near(all.leftover, 5000), 'distributions: capped at 100%', all)

r = c({ ...retiree, ssBenefits: '30000', retirementDist: '40000', retirementWithholding: '2000', paychecksThisYear: '26' })
ok(r.gap > 0 && r.ssOption && r.retOption, 'a retiree who owes gets both source options')
ok(r.ssOption.rate * 30000 >= r.gap - 0.01, 'the W-4V rate covers the gap', [r.ssOption, r.gap])
ok(r.retOption.rate * 40000 >= 2000 + r.gap - 0.01 && (r.retOption.rate - 0.01) * 40000 < 2000 + r.gap, 'the distribution rate is the smallest whole percent that covers the gap', [r.retOption, r.gap])
r = c({ ...base, ssBenefits: '30000', ssWithholding: '6600' })
ok(r.gap <= 0 ? r.ssOption === null : true, 'no source option when nothing is owed')
r = c({ ...base, ssBenefits: '0', retirementDist: '0' })
ok(r.ssOption === null && r.retOption === null, 'no source option without the income')

// ---------- 7. Age 65 or older
r = c({ ...base, age65: '2' })
ok(r.stdDed === 32200 + 2 * 1650, 'two seniors, MFJ: standard deduction + 2 × $1,650', r.stdDed)
ok(r.senior === 12000, 'two seniors under $150k: senior deduction $12,000', r.senior)
ok(near(r.taxable, Math.max(0, r.agi - 35500 - 12000)), 'both reduce taxable income')
r = c({ ...base, filing: 'single', age65: '2' })
ok(r.age65 === 1 && r.stdDed === 16100 + 2050, 'single: at most one senior, $2,050 additional')
r = c({ ...base, age65: '1', ytdWages: '200000', ytdWithholding: '30000' })
// AGI 260,000: 6,000 − 6% × 110,000 < 0
ok(r.senior === 0, 'senior deduction fully phased out at high income', r.senior)
r = c({ ...base, age65: '2', deductionType: 'itemized', itemized: '40000' })
ok(r.deduction === 40000 && r.senior === 12000, 'itemizing: the additional standard amount is lost, the senior deduction is not')

// ---------- 8. Plug mode ignores all of it
r = c({ ...base, mode: 'plug', knownTax: '20000', withheldToDate: '15000', perCheckNow: '500', remainingChecks: '4', ssBenefits: '30000', retirementWithholding: '5000', age65: '2', adjustments: '9000' })
ok(near(r.gap, 20000 - 15000 - 2000) && r.ssOption === null, 'plug mode: only the known tax and the withholding fields count', r.gap)

// ---------- 9. The tax ladder adds up
r = c({ ...base, paychecksThisYear: '27', adjustments: '4300', ssBenefits: '31200', retirementDist: '18000', retirementWithholding: '1800', age65: '2', otherIncome: '2500', credits: '500' })
ok(near(r.projTax, Math.max(0, ordinaryTax(Math.max(0, r.projWages + r.other + r.retDist + r.ssTaxable - r.adjustments - r.deduction - r.senior), 'married') - 500)), 'projected tax = brackets on (income − adjustments − deductions) − credits')
ok(near(r.gap, r.projTax - r.projPaid), 'gap = tax − withholding and payments')

console.log(`${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
