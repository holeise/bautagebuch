export const assistantModes = {
  day: 'Bautagesbericht aus Stichpunkten',
  improve: 'Text sprachlich verbessern',
  contribution: 'Besucherbeiträge zusammenfassen',
  week: 'Wochenbericht',
  month: 'Monatsbericht',
  meeting: 'Besprechungsprotokoll',
  tasks: 'Aufgaben aus Notizen vorschlagen',
  open: 'Offene Punkte zusammenfassen',
  book: 'Entwurf für das Baubuch',
} as const

export type AssistantMode = keyof typeof assistantModes
