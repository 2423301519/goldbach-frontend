// Only set off trailing prose. Keep mathematical notation such as S(4,5,21) intact.
const annotation = /(?:（\p{L}[^（）]+）|【\p{L}[^【】]+】| \(\p{L}[^()]+\)| \[\p{L}[^[\]]+\])$/u

export function DeskTitle({ title }) {
  const note = annotation.exec(title)
  if (!note?.index) return title

  return (
    <>
      {title.slice(0, note.index)}
      <span className="desk-title-note">{note[0]}</span>
    </>
  )
}
