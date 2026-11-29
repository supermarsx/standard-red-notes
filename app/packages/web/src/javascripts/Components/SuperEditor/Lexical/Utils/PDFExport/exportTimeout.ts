export async function withExportTimeout<T>(
  operation: Promise<T>,
  milliseconds: number,
  label: string,
  onTimeout?: () => void,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          onTimeout?.()
          reject(new Error(`${label} took too long. Please try again.`))
        }, milliseconds)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}
