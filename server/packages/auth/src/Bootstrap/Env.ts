import { AbstractEnv } from '@standardrednotes/domain-core'
import { config, DotenvParseOutput } from 'dotenv'

export class Env extends AbstractEnv {
  // AbstractEnv normally skips blank placeholders. For directory enforcement,
  // an explicit blank must fail closed even if a lower priority value exists.
  getDirectorySetting(key: 'AUTHENTIK_SCIM_ENFORCE' | 'SERVER_SETTINGS_PATH'): string | undefined {
    return this.overrides[key] ?? process.env[key] ?? this.get(key, true) ?? this.getAll()?.[key]
  }

  load(): void {
    const output = config()
    this.env = output.parsed as DotenvParseOutput
  }
}
