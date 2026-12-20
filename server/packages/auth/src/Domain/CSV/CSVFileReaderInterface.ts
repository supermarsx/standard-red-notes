import { Result } from '@standardrednotes/domain-core'

export interface CSVFileReaderInterface {
  getValues(fileName: string): Promise<Result<string[]>>
}
