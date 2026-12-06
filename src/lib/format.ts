const dateFormatter = new Intl.DateTimeFormat('de-DE', {
  day: '2-digit', month: '2-digit', year: 'numeric',
  timeZone: 'Europe/Berlin',
})

export function formatDate(value: string) {
  return dateFormatter.format(new Date(value))
}
