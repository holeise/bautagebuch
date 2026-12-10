type Option = { [name: string]: string }

export function ContactExportForm({ filters, id }: { filters?: Option; id?: string }) {
  return <form id="contact-export" method="get" action="/admin/kontakte/export" className="section-stack">
    {id ? <input type="hidden" name="kontakt" value={id} /> : <>
      {Object.entries(filters ?? {}).map(([name, value]) => <input type="hidden" key={name} name={name} value={value} />)}
      <label className="field">Kontaktauswahl<select name="auswahl" defaultValue="gefiltert">
        <option value="alle">Alle Kontakte</option>
        <option value="gefiltert">Aktuell gefilterte Kontakte</option>
        <option value="markiert">Markierte Karteikarten auf dieser Seite</option>
      </select></label>
    </>}
    <label className="field">Dateiformat<select name="format" defaultValue="karte">
      <option value="karte">PDF-Karteikarten</option>
      <option value="liste">Kompakte PDF-Kontaktliste</option>
      <option value="xlsx">Excel (.xlsx)</option>
      <option value="vcf">vCard (.vcf)</option>
    </select></label>
    <div className="flex flex-wrap gap-x-4">
      <label className="check-field"><input type="checkbox" name="notizen" /><span>Kontakthistorie aufnehmen</span></label>
      <label className="check-field"><input type="checkbox" name="dateien" defaultChecked /><span>Anhangsliste aufnehmen</span></label>
    </div>
    <button className="button" type="submit">Export herunterladen</button>
  </form>
}
