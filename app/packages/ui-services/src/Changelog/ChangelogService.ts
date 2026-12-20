import { Environment } from '@standardrednotes/models'
import { StorageServiceInterface, StorageKey } from '@standardrednotes/services'
import { Changelog, ChangelogVersion } from './Changelog'
import { ChangelogLastReadVersionListener, ChangelogServiceInterface } from './ChangelogServiceInterface'
import { LegacyWebToDesktopVersionMapping } from './LegacyDesktopMapping'
import { LegacyWebToMobileVersionMapping } from './LegacyMobileMapping'

// Package release notes with the client so offline users see the notes for their build.
const releaseNotes: Changelog = {
  title: 'Standard Red Notes',
  description: 'Release notes',
  versions: [
    {
      version: '1.26.1',
      title: 'Standard Red Notes 1.26.1',
      date: null,
      body: '',
      parsed: {
        Features: [
          'Find Moments photo journal in General settings.',
          'See the app and server versions and their commit hashes in Updates.',
        ],
      },
    },
  ],
}

export class ChangelogService implements ChangelogServiceInterface {
  private changeLog?: Changelog
  private lastReadChangeListeners: ChangelogLastReadVersionListener[] = []

  constructor(
    private environment: Environment,
    private diskService: StorageServiceInterface,
  ) {}

  public addLastReadChangeListener(listener: ChangelogLastReadVersionListener) {
    this.lastReadChangeListeners.push(listener)

    return () => {
      this.lastReadChangeListeners = this.lastReadChangeListeners.filter((l) => l !== listener)
    }
  }

  public async getChangelog(): Promise<Changelog> {
    if (this.changeLog) {
      return this.changeLog
    }

    this.changeLog = { ...releaseNotes }

    if (this.environment !== Environment.Web) {
      const legacyMapping = this.getLegacyMapping()

      this.changeLog.versions = this.changeLog.versions.map((versionRecord) => {
        const versionString = versionRecord.version || ''
        return {
          ...versionRecord,
          version: legacyMapping[versionString] || versionRecord.version,
        }
      })
    }

    return this.changeLog
  }

  public markAsRead(): void {
    if (!this.changeLog) {
      return
    }

    const version = this.changeLog.versions[0].version
    this.diskService.setValue(StorageKey.LastReadChangelogVersion, version)
    if (version) {
      this.lastReadChangeListeners.forEach((listener) => listener(version))
    }
  }

  public getLastReadVersion(): string | undefined {
    return this.diskService.getValue(StorageKey.LastReadChangelogVersion)
  }

  public async getVersions(): Promise<ChangelogVersion[]> {
    const changelog = await this.getChangelog()

    return changelog.versions
  }

  private getLegacyMapping(): Record<string, string> {
    return this.environment === Environment.Desktop
      ? LegacyWebToDesktopVersionMapping
      : this.environment === Environment.Mobile
        ? LegacyWebToMobileVersionMapping
        : {}
  }

  public getDesktopDownloadsUrl(_version: string): string {
    return 'https://github.com/supermarsx/standard-red-notes/releases?q=srn-desktop-v'
  }

  public getDesktopVersionForWebVersion(webVersion: string): string {
    return LegacyWebToDesktopVersionMapping[webVersion] ?? webVersion
  }
}
