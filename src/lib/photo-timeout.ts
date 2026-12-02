/** A timeout also releases the upload queue when a browser decoder stops responding. */
export async function photoTimeout<T>(work: Promise<T>, ms: number, code: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([work, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(code)), ms);
    })]);
  } finally { clearTimeout(timer); }
}
