/**
 * After a download, where the file is and what to do with it, in the words of the device the person holds: a
 * phone hides its downloads in an app whose name changes from one system to the other.
 */

export type Device = 'android' | 'iphone' | 'computer';

export function deviceOf(userAgent: string): Device {
  if (/Android/i.test(userAgent)) return 'android';
  if (/iPhone|iPad|iPod/i.test(userAgent)) return 'iphone';
  return 'computer';
}

/** Where the file went. `picked`: the person chose the place in the browser's own dialog. */
export function savedWhere(device: Device, picked: boolean): string {
  if (picked) return 'Está na pasta que você escolheu.';
  if (device === 'android') return 'Está na pasta Download do celular: abra o app Arquivos (ou Meus arquivos) e toque em Downloads.';
  if (device === 'iphone') return 'Está no app Arquivos, em Downloads. Se você tocou em Salvar imagem, está no app Fotos.';
  return 'Está na pasta Downloads do computador.';
}

/** How to print the sheet so the copies come out at their real size. */
export const PRINT_SHEET = 'Para imprimir, leve o arquivo à farmácia ou gráfica e peça uma foto 10x15 em tamanho real, sem ampliar nem cortar. Depois é só recortar nas marcas.';
