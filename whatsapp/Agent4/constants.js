/**
 * Agent 4: Haq & Shikayat (Rights Advocate) — Constants
 *
 * Complaint categories, labour rights database, union contacts,
 * scheme quick-reference, and legal templates.
 */

// ── Complaint Categories ─────────────────────────────────────────────
const COMPLAINT_TYPES = {
  underpayment: {
    key: 'underpayment',
    nameHi: 'Kam paisa diya (Under-payment)',
    nameEn: 'Under-payment / Wage Theft',
    icon: '💰',
    description: 'Contractor ne promised se kam paisa diya ya overtime ka paisa nahi diya',
    legalBasis: 'Payment of Wages Act 1936, Section 5 — wages within 7 days of due period',
    penalty: 'Rs 20,000 fine or 3 months jail or both',
    escalation: 'Labour Inspector → Assistant Labour Commissioner → Labour Court'
  },
  nonPayment: {
    key: 'nonPayment',
    nameHi: 'Paisa hi nahi diya (Non-payment)',
    nameEn: 'Non-payment of Wages',
    icon: '🚫',
    description: 'Kaam kiya lekin paisa bilkul nahi mila',
    legalBasis: 'Payment of Wages Act 1936, Section 15 — claim before authority',
    penalty: 'Rs 50,000 fine or 6 months jail or both',
    escalation: 'Labour Inspector → Assistant Labour Commissioner → Labour Court'
  },
  unsafe: {
    key: 'unsafe',
    nameHi: 'Khatre wali jagah pe kaam (Unsafe site)',
    nameEn: 'Unsafe Working Conditions',
    icon: '⚠️',
    description: 'Site pe safety ka koi intezaam nahi — no helmet, no harness, dangerous conditions',
    legalBasis: 'BOCW Act 1996, Section 35-44 — employer must provide safety equipment',
    penalty: 'Rs 2 lakh fine or 3 months jail',
    escalation: 'Safety Officer → Labour Inspector → BOCW Board → District Magistrate'
  },
  harassment: {
    key: 'harassment',
    nameHi: 'Maarbaat / Gaali-galoch (Harassment)',
    nameEn: 'Workplace Harassment / Abuse',
    icon: '🛑',
    description: 'Contractor ya supervisor ne gaali di, maara, ya badtameezi ki',
    legalBasis: 'IPC Section 354/506/509, PoSH Act 2013',
    penalty: 'Criminal prosecution + compensation',
    escalation: 'Police FIR + Labour Commissioner + Women\'s Commission (if applicable)'
  },
  childLabour: {
    key: 'childLabour',
    nameHi: 'Bachhe se kaam karwana (Child Labour)',
    nameEn: 'Child Labour',
    icon: '👶',
    description: '14 saal se kam umr ke bachche se kaam karwaya ja raha hai',
    legalBasis: 'Child Labour Act 1986, Section 3 — prohibition of child labour',
    penalty: 'Rs 50,000 fine or 2 years jail or both',
    escalation: 'Labour Inspector → NCPCR → Police'
  },
  discrimination: {
    key: 'discrimination',
    nameHi: 'Bhed-bhaav (Discrimination)',
    nameEn: 'Caste / Gender / Religion Discrimination',
    icon: '⚖️',
    description: 'Jaati, dharm, ya gender ke basis pe kam paisa ya bura bartaav',
    legalBasis: 'Equal Remuneration Act 1976 + SC/ST Prevention of Atrocities Act 1989',
    penalty: 'Rs 10,000 fine or 6 months jail; Atrocities Act: 5 years jail',
    escalation: 'Labour Commissioner → SC/ST Commission → Police'
  },
  noContract: {
    key: 'noContract',
    nameHi: 'Koi agreement nahi diya (No contract)',
    nameEn: 'No Written Contract / Agreement',
    icon: '📝',
    description: 'Kaam karwaya lekin koi likhi agreement ya appointment letter nahi diya',
    legalBasis: 'Contract Labour Act 1970, Section 30',
    penalty: 'Rs 1 lakh fine + deemed permanent employment',
    escalation: 'Labour Inspector → Assistant Labour Commissioner'
  },
  overtime: {
    key: 'overtime',
    nameHi: 'Overtime ka paisa nahi (No overtime pay)',
    nameEn: 'Overtime Not Paid',
    icon: '⏰',
    description: '8 ghante se zyada kaam karwaya lekin extra paisa nahi diya',
    legalBasis: 'Minimum Wages Act 1948 — overtime at double the rate',
    penalty: 'Rs 10,000 fine per violation',
    escalation: 'Labour Inspector → Labour Court'
  },
  wrongTermination: {
    key: 'wrongTermination',
    nameHi: 'Bina wajah nikala (Wrong termination)',
    nameEn: 'Wrongful Termination',
    icon: '🚪',
    description: 'Achanak kaam se nikaal diya bina notice ya compensation ke',
    legalBasis: 'Industrial Disputes Act 1947, Section 25F — 1 month notice or pay',
    penalty: 'Reinstatement + back wages',
    escalation: 'Labour Commissioner → Labour Court → High Court'
  },
  other: {
    key: 'other',
    nameHi: 'Koi aur shikayat',
    nameEn: 'Other Complaint',
    icon: '📋',
    description: 'Upar di gayi categories mein nahi aata',
    legalBasis: 'Labour codes applicable as per case',
    penalty: 'Depends on violation',
    escalation: 'Labour Inspector → Labour Commissioner'
  }
};

// ── Labour Rights Quick Reference ────────────────────────────────────
const LABOUR_RIGHTS = [
  {
    right: 'Minimum Wages',
    rightHi: 'Nyuntam Vetan (Minimum Wages)',
    detail: 'Maharashtra mein unskilled workers ke liye minimum wage Rs 573/day (2024). Skilled workers ke liye Rs 627/day.',
    law: 'Minimum Wages Act 1948',
    helpline: '14434'
  },
  {
    right: 'Equal Pay',
    rightHi: 'Barabar Paisa (Equal Pay)',
    detail: 'Ek hi kaam ke liye mard aur aurat ko barabar paisa milna chahiye.',
    law: 'Equal Remuneration Act 1976',
    helpline: '14434'
  },
  {
    right: 'Weekly Off',
    rightHi: 'Haftewar Chutti',
    detail: 'Har hafte mein 1 din ki paid chutti milni chahiye.',
    law: 'Factories Act 1948',
    helpline: '14434'
  },
  {
    right: 'Overtime Pay',
    rightHi: 'Overtime ka Paisa',
    detail: '8 ghante se zyada kaam karne par double rate se paisa milna chahiye.',
    law: 'Minimum Wages Act 1948',
    helpline: '14434'
  },
  {
    right: 'Safety Equipment',
    rightHi: 'Suraksha Saamaan',
    detail: 'Helmet, harness, gloves, shoes — sab employer ko free mein dena zaroori hai.',
    law: 'BOCW Act 1996, Section 35',
    helpline: '1800-345-6789'
  },
  {
    right: 'Accident Compensation',
    rightHi: 'Hadse ka Muavza',
    detail: 'Kaam ke dauraan chot lagne par muavza milta hai. Maut hone par Rs 15 lakh tak.',
    law: 'Employees Compensation Act 1923',
    helpline: '14434'
  },
  {
    right: 'No Child Labour',
    rightHi: 'Bachhon se Kaam Nahi',
    detail: '14 saal se kam umr ke bachhon se kaam karwana illegal hai.',
    law: 'Child Labour (Prohibition) Act 1986',
    helpline: '1098 (Childline)'
  },
  {
    right: 'Maternity Benefit',
    rightHi: 'Maternity ka Haq',
    detail: 'Pregnant mahila ko 26 weeks ki paid leave milni chahiye.',
    law: 'Maternity Benefit Act 1961',
    helpline: '14434'
  },
  {
    right: 'Social Security',
    rightHi: 'Samajik Suraksha',
    detail: 'e-Shram card se Rs 2 lakh ka accident insurance + pension eligible.',
    law: 'SS Code 2020',
    helpline: '14434'
  },
  {
    right: 'Clean Drinking Water & Toilets',
    rightHi: 'Saaf Paani aur Toilet',
    detail: 'Har site par clean paani aur toilet hona zaroori hai.',
    law: 'BOCW Act 1996, Section 36',
    helpline: '1800-345-6789'
  }
];

// ── Labour Union & Helpline Contacts ─────────────────────────────────
const UNION_CONTACTS = {
  national: {
    name: 'Labour Commissioner (National)',
    phone: '14434',
    tollFree: '1800-11-4434',
    portal: 'https://labour.gov.in'
  },
  eshram: {
    name: 'e-Shram Helpline',
    phone: '14434',
    tollFree: '1800-11-4434',
    portal: 'https://eshram.gov.in'
  },
  maharashtra: {
    name: 'Maharashtra Labour Commissioner',
    phone: '022-24932010',
    email: 'lc.maharashtra@gov.in',
    portal: 'https://mahakamgar.maharashtra.gov.in'
  },
  bocw: {
    name: 'BOCW Board Maharashtra',
    phone: '1800-345-6789',
    portal: 'https://mahabocw.in',
    description: 'Construction workers welfare board'
  },
  childline: {
    name: 'Childline India',
    phone: '1098',
    description: 'Report child labour'
  },
  women: {
    name: 'Women Helpline',
    phone: '181',
    description: 'Sexual harassment, abuse at workplace'
  },
  nhrc: {
    name: 'National Human Rights Commission',
    phone: '1800-345-4545',
    portal: 'https://nhrc.nic.in'
  },
  police: {
    name: 'Police Emergency',
    phone: '100',
    description: 'For physical abuse, threats'
  }
};

// ── Complaint Status Labels ──────────────────────────────────────────
const COMPLAINT_STATUSES = {
  filed: { label: 'Filed', labelHi: 'Darj', icon: '📋' },
  acknowledged: { label: 'Acknowledged', labelHi: 'Sweekaar', icon: '✅' },
  investigating: { label: 'Under Investigation', labelHi: 'Jaanch Mein', icon: '🔍' },
  escalated: { label: 'Escalated', labelHi: 'Aage Bheja', icon: '📤' },
  resolved: { label: 'Resolved', labelHi: 'Hal Hua', icon: '✅' },
  closed: { label: 'Closed', labelHi: 'Band', icon: '🔒' }
};

module.exports = {
  COMPLAINT_TYPES,
  LABOUR_RIGHTS,
  UNION_CONTACTS,
  COMPLAINT_STATUSES
};
