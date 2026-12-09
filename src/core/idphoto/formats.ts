/**
 * The formats of a document photo, as numbers: size on paper, how tall the head is, how much room is left above
 * it and the color behind it. Plain data, so the geometry that uses it can be tested.
 *
 * The head is measured the way the rules measure it: from the bottom of the chin to the top of the head, hair
 * included. Every number is a share of the height of the photo, and each one says where it comes from.
 */

export type IdFormatId = '3x4' | '5x7' | '2x2' | '35x45';

/** A range with the value the automatic framing aims at. Shares of the height of the photo. */
export interface Span {
  min: number;
  max: number;
  target: number;
}

export interface IdFormat {
  id: IdFormatId;
  /** As the person says it. */
  label: string;
  /** What it is for, in a few words. */
  use: string;
  widthMm: number;
  heightMm: number;
  /** Chin to the top of the head. */
  head: Span;
  /** From the top of the head to the top edge. */
  top: Span;
  /** Height of the line of the eyes, measured from the bottom edge, when the rule gives one. */
  eyes?: { min: number; max: number };
  background: string;
  /** Said in the screen: "Fundo branco". */
  backgroundName: string;
  /** What to do with the files, shown under the photo when the format asks for something particular. */
  note?: string;
  /** The rule takes no glasses at all, not even clear ones. */
  noGlasses?: boolean;
  /** The office may refuse a photo that was edited, as one with the clothes drawn on. */
  noEdits?: boolean;
}

const MM_PER_INCH = 25.4;

/**
 * 3x4 cm, the Brazilian size for the identity card, the driving license and most cards.
 * - Size: Decreto 10.977/2022, art. 11, VII (the Carteira de Identidade Nacional), "fotografia, em proporção que
 *   observe o formato 3x4 cm", following the ICAO standard (planalto.gov.br).
 * - White background and the face taking about 2/3 of the photo: cartilha of the Polícia Civil do Paraná, the
 *   institute of identification of the state (policiacivil.pr.gov.br, 2022), "O fundo da FOTO deve ser
 *   totalmente branco", and its drawing of "2/3 rosto".
 * - No Brazilian rule gives the head in millimeters nor the room above it. The target, 2/3, comes from that
 *   drawing; the room above is common practice, checked against the other formats.
 */
const F3X4: IdFormat = {
  id: '3x4',
  label: '3x4 cm',
  use: 'RG, CNH e carteirinhas',
  widthMm: 30,
  heightMm: 40,
  head: { min: 0.6, max: 0.74, target: 0.66 },
  top: { min: 0.05, max: 0.14, target: 0.09 },
  background: '#ffffff',
  backgroundName: 'branco',
};

/**
 * 5x7 cm, for the passport of a child under 5 and the diplomatic and official passports.
 * - Polícia Federal (gov.br/pf, passaporte, dúvidas): "Somente as crianças menores de 5 anos deverão levar
 *   fotografia 5x7". Everyone else is photographed at the office.
 * - gov.br, obter passaporte diplomático ou oficial (Itamaraty): "Foto 5x7, recente, colorida e de fundo branco."
 * - No official share of the head: the PF only points to ICAO. The target is common practice for a 5x7, where a
 *   head of 70% would leave no shoulders.
 */
const F5X7: IdFormat = {
  id: '5x7',
  label: '5x7 cm',
  use: 'Passaporte de criança e passaporte oficial',
  widthMm: 50,
  heightMm: 70,
  head: { min: 0.55, max: 0.72, target: 0.62 },
  top: { min: 0.05, max: 0.14, target: 0.09 },
  background: '#ffffff',
  backgroundName: 'branco',
};

/**
 * 2 x 2 inches, the United States visa and passport.
 * - travel.state.gov, visa photos and the photo composition template: "2 x 2 inches (51 x 51 mm)"; head from the
 *   top of the head, including the hair, to the bottom of the chin "between 50% and 69%" of the height; eye
 *   height "between 56% and 69%" of the height, from the bottom.
 * - travel.state.gov, passport photos: the background "must be white or off-white, free of shadows".
 * - travel.state.gov, digital image requirements: the visa form (DS-160) takes the photo as a file, JPEG, square,
 *   600 x 600 to 1200 x 1200 pixels, at most 240 kB. The single photo here is 600 x 600, about 40 kB.
 * - travel.state.gov, photo requirements: no eyeglasses, since 2016, and the photo must not be "digitally
 *   enhanced or altered".
 */
const F2X2: IdFormat = {
  id: '2x2',
  label: '2x2 pol.',
  use: 'Visto e passaporte dos EUA',
  widthMm: 2 * MM_PER_INCH,
  heightMm: 2 * MM_PER_INCH,
  head: { min: 0.5, max: 0.69, target: 0.6 },
  top: { min: 0.05, max: 0.16, target: 0.1 },
  eyes: { min: 0.56, max: 0.69 },
  background: '#ffffff',
  backgroundName: 'branco',
  note: 'Para o visto, o formulário DS-160 pede o arquivo: envie a foto baixada aqui. A folha é para o passaporte em papel.',
  noGlasses: true,
  noEdits: true,
};

/**
 * 35 x 45 mm, the Schengen visa, as the German missions spell out the ICAO standard.
 * - Auswärtiges Amt, FAQ Passbildanforderungen (diplo.de): "35 mm breit und 45 mm hoch"; the face "70 bis 80 %
 *   des Fotos", 32 to 36 mm, chin to the crown; background "einfarbig hell ohne Muster (idealerweise neutral grau)".
 * - Some states refuse white (France asks for a light color other than white), so the background is a light
 *   neutral grey, which all of them take.
 * - The German board measures to the top of the skull and its checklist to the hairline. Aiming at 34 mm with the
 *   hair keeps the head inside 32 to 36 mm both ways.
 */
const F35X45: IdFormat = {
  id: '35x45',
  label: '35x45 mm',
  use: 'Visto Schengen (Europa)',
  widthMm: 35,
  heightMm: 45,
  head: { min: 32 / 45, max: 36 / 45, target: 34 / 45 },
  top: { min: 0.04, max: 0.12, target: 0.07 },
  background: '#e4e4e2',
  backgroundName: 'cinza claro',
};

export const ID_FORMATS: readonly IdFormat[] = [F3X4, F5X7, F2X2, F35X45];

export const idFormat = (id: IdFormatId): IdFormat => ID_FORMATS.find((f) => f.id === id) ?? F3X4;

/** Dots per inch of every file this tool writes. */
export const DPI = 300;

/** Millimeters on paper to pixels of the file. */
export const mmToPx = (mm: number, dpi = DPI) => Math.round((mm / MM_PER_INCH) * dpi);

/** Width over height. */
export const aspectOf = (f: IdFormat) => f.widthMm / f.heightMm;
