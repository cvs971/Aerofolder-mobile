/**
 * Version web : un vrai champ date du navigateur, invisible, posé sur le bouton de date.
 * Sur iPhone, Safari ouvre alors son sélecteur de date natif.
 */
export function WebDateInput({ value, onChange, label, required }: { value: string; onChange: (value: string) => void; label: string; required?: boolean }) {
  return (
    <input
      type="date"
      aria-label={label}
      value={value}
      required={required}
      onChange={(e) => {
        const v = e.currentTarget.value;
        if (v || !required) onChange(v);
      }}
      style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0, border: 0, padding: 0, margin: 0, cursor: "pointer", fontSize: 16 }}
    />
  );
}
