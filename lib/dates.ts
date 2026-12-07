// grise: true → la date reste affichée dans le formulaire mais grisée (non sélectionnable).
export const DATES: { id: string; label: string; sub: string; grise?: boolean }[] = [
  { id: '2027-01-07', label: 'Jeudi 7 janvier 2027',   sub: '19h' },
  { id: '2027-02-11', label: 'Jeudi 11 février 2027',  sub: '19h30' },
  { id: '2027-03-11', label: 'Jeudi 11 mars 2027',     sub: '19h30' },
  { id: '2027-04-08', label: 'Jeudi 8 avril 2027',     sub: '20h' },
]

// Pas de limite d'inscriptions : c'est une pré-sélection, l'organisation
// choisit ensuite les 7 membres retenus pour chaque table.
