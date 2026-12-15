// Tipologie cliente: chiavi uguali all'enum public.tipologia_cliente
export const TIPOLOGIE = {
  persona_fisica: 'Persona fisica',
  ditta_individuale: 'Ditta individuale',
  libero_professionista: 'Libero professionista',
  societa_di_persone: 'Società di persone',
  societa_di_capitali: 'Società di capitali',
};

export const OPZIONI_TIPOLOGIA = Object.entries(TIPOLOGIE).map(([valore, etichetta]) => ({ valore, etichetta }));

// Tavolozza colori utente: chiavi uguali al vincolo su public.profili.colore
// testo = colore della scritta sui badge (default bianco)
export const PALETTE = [
  { valore: 'rosso', etichetta: 'Rosso', hex: '#e03131' },
  { valore: 'arancione', etichetta: 'Arancione', hex: '#f76707' },
  { valore: 'giallo', etichetta: 'Giallo', hex: '#f59f00', testo: '#1f2328' },
  { valore: 'lime', etichetta: 'Lime', hex: '#74b816', testo: '#1f2328' },
  { valore: 'verde', etichetta: 'Verde', hex: '#2f9e44' },
  { valore: 'verde_acqua', etichetta: 'Verde acqua', hex: '#0ca678' },
  { valore: 'ciano', etichetta: 'Ciano', hex: '#1098ad' },
  { valore: 'blu', etichetta: 'Blu', hex: '#1c7ed6' },
  { valore: 'indaco', etichetta: 'Indaco', hex: '#4263eb' },
  { valore: 'viola', etichetta: 'Viola', hex: '#7048e8' },
  { valore: 'magenta', etichetta: 'Magenta', hex: '#ae3ec9' },
  { valore: 'rosa', etichetta: 'Rosa', hex: '#d6336c' },
  { valore: 'grigio', etichetta: 'Grigio', hex: '#868e96' },
];

export function colore(valore) {
  return PALETTE.find((p) => p.valore === valore) ?? null;
}
