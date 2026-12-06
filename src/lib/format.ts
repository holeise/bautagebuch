const dateFormatter = new Intl.DateTimeFormat('de-DE', {
  dateStyle: 'medium',
  timeZone: 'Europe/Berlin',
})

export function formatDate(value: string) {
  return dateFormatter.format(new Date(value))
}
