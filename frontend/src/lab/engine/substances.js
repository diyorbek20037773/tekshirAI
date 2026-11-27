// Reaktivlar ombori — virtual laboratoriyadagi barcha moddalar.
// Konsentratsiyalar (mol/L) maktab laboratoriyasidagi odatiy eritmalarga yaqin.
// ions: 1 litr eritmadagi ionlar (mol). Faqat reaksiya beradigan ionlar yoziladi.

export const REAGENT_GROUPS = [
  { id: 'acid', title: 'Kislotalar' },
  { id: 'base', title: 'Asoslar' },
  { id: 'salt', title: 'Tuzlar' },
  { id: 'metal', title: 'Metallar' },
  { id: 'indicator', title: 'Indikatorlar' },
  { id: 'other', title: 'Boshqalar' },
]

export const REAGENTS = {
  HCl:      { id: 'HCl', formula: 'HCl', name: 'Xlorid kislota', group: 'acid', conc: '1M', kind: 'liquid', color: '#eef6ff', ions: { H: 1, Cl: 1 } },
  H2SO4:    { id: 'H2SO4', formula: 'H₂SO₄', name: 'Sulfat kislota', group: 'acid', conc: '0.5M', kind: 'liquid', color: '#f2f7ff', ions: { H: 1 } },
  CH3COOH:  { id: 'CH3COOH', formula: 'CH₃COOH', name: 'Sirka kislota', group: 'acid', conc: '1M', kind: 'liquid', color: '#f7f6ef', ions: { HA: 1 } },
  NaOH:     { id: 'NaOH', formula: 'NaOH', name: 'Natriy gidroksid', group: 'base', conc: '1M', kind: 'liquid', color: '#f4f8fb', ions: { OH: 1 } },
  CaOH2:    { id: 'CaOH2', formula: 'Ca(OH)₂', name: 'Ohak suvi', group: 'base', conc: '0.02M', kind: 'liquid', color: '#f6f7f7', ions: { OH: 0.04 } },
  CuSO4:    { id: 'CuSO4', formula: 'CuSO₄', name: 'Mis(II) sulfat', group: 'salt', conc: '0.5M', kind: 'liquid', color: '#2f8fe0', ions: { Cu: 0.5 } },
  FeCl3:    { id: 'FeCl3', formula: 'FeCl₃', name: 'Temir(III) xlorid', group: 'salt', conc: '0.3M', kind: 'liquid', color: '#d99a2b', ions: { Fe: 0.3, Cl: 0.9 } },
  AgNO3:    { id: 'AgNO3', formula: 'AgNO₃', name: 'Kumush nitrat', group: 'salt', conc: '0.1M', kind: 'liquid', color: '#f5f5f2', ions: { Ag: 0.1 } },
  NaCl:     { id: 'NaCl', formula: 'NaCl', name: 'Natriy xlorid (osh tuzi)', group: 'salt', conc: '1M', kind: 'liquid', color: '#f3f7fa', ions: { Cl: 1 } },
  Na2CO3:   { id: 'Na2CO3', formula: 'Na₂CO₃', name: 'Natriy karbonat', group: 'salt', conc: '0.5M', kind: 'liquid', color: '#f5f7f9', ions: { CO3: 0.5 } },
  Zn:       { id: 'Zn', formula: 'Zn', name: 'Rux donachalari', group: 'metal', kind: 'solid', color: '#9aa4ad', metal: { reacts: true, rate: 0.6, molar: 65.4 } },
  Mg:       { id: 'Mg', formula: 'Mg', name: 'Magniy lentasi', group: 'metal', kind: 'solid', color: '#c9ced2', metal: { reacts: true, rate: 1.6, molar: 24.3 } },
  Cu:       { id: 'Cu', formula: 'Cu', name: 'Mis bo\'lakchalari', group: 'metal', kind: 'solid', color: '#c56b3c', metal: { reacts: false, molar: 63.5 } },
  PHTH:     { id: 'PHTH', formula: 'Fenolftalein', name: 'Indikator (tomchi)', group: 'indicator', conc: '1%', kind: 'drops', color: '#fbfbfb', indicator: 'phenolphthalein' },
  MO:       { id: 'MO', formula: 'Metiloranj', name: 'Indikator (tomchi)', group: 'indicator', conc: '0.1%', kind: 'drops', color: '#f08a24', indicator: 'methylorange' },
  H2O:      { id: 'H2O', formula: 'H₂O', name: 'Distillangan suv', group: 'other', conc: '', kind: 'liquid', color: '#eef6ff', ions: {} },
}

export const reagentList = () => Object.values(REAGENTS)
