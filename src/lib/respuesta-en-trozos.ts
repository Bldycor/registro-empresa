// Vercel limita a 4,5 MB las respuestas de una función, salvo las que se transmiten en trozos
// (https://vercel.com/docs/functions/limitations, consultado el 14 dic 2026). SEPA acepta PDF de
// hasta 10 MB, así que todo archivo que pase por una ruta de SEPA (el PDF del visor de anotaciones,
// la copia sellada, el Excel de Reportes) sale con esto: los mismos bytes, en trozos de 256 kB.
const TROZO = 256 * 1024;

export function cuerpoEnTrozos(bytes: ArrayBuffer | Uint8Array): ReadableStream<Uint8Array> {
  const datos = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let inicio = 0;
  return new ReadableStream<Uint8Array>({
    pull(control) {
      if (inicio >= datos.byteLength) {
        control.close();
        return;
      }
      control.enqueue(datos.subarray(inicio, inicio + TROZO));
      inicio += TROZO;
    },
  });
}
