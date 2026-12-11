/** Sin tildes y en minúsculas: "psicologia" tiene que encontrar "Psicología". */
export function foldText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}
