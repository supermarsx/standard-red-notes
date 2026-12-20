import { AbstractEnv } from '@standardrednotes/domain-core'
import { config, DotenvParseOutput } from 'dotenv'

export class Env extends AbstractEnv {
  load(): void {
    const output = config()
    this.env = output.parsed as DotenvParseOutput
  }
}
