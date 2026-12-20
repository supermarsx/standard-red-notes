import Desktop from '../../desktop/package.json' with { type: 'json' }
import Mobile from '../../mobile/package.json' with { type: 'json' }
import Web from '../../web/package.json' with { type: 'json' }
import { writeJson, ensureDirExists } from '../../../scripts/ScriptUtils.mjs'

// Desktop artifacts are published under independent rolling tags. Link to the
// platform release list instead of guessing asset names from the web version.
const Releases = 'https://github.com/supermarsx/standard-red-notes/releases'

const Versions = {
  [Desktop.name]: Web.version,
  [Mobile.name]: Web.version,
  [Web.name]: Web.version,
}

const Downloads = {
  LinuxAmd64Snap: Releases + '?q=srn-desktop-v',
  LinuxAmd64Deb: Releases + '?q=srn-desktop-v',
  LinuxArm64AppImage: Releases + '?q=srn-desktop-v',
  LinuxArm64Deb: Releases + '?q=srn-desktop-v',
  LinuxI386AppImage: Releases + '?q=srn-desktop-v',
  LinuxI386Deb: Releases + '?q=srn-desktop-v',
  LinuxX86_64AppImage: Releases + '?q=srn-desktop-v',
  MacArm64Dmg: Releases + '?q=srn-desktop-v',
  MacArm64Zip: Releases + '?q=srn-desktop-v',
  MacX64Dmg: Releases + '?q=srn-desktop-v',
  MacX64Zip: Releases + '?q=srn-desktop-v',
  WinIa32Exe: Releases + '?q=srn-desktop-v',
  WinX64Exe: Releases + '?q=srn-desktop-v',
  WinExe: Releases + '?q=srn-desktop-v',
  AppStoreiOS: Releases + '?q=mobile',
  GooglePlay: Releases + '?q=mobile',
  WebApp: 'https://supermarsx.github.io/standard-red-notes/self-hosting.html',
}

ensureDirExists('dist')
writeJson({ Versions, Downloads }, 'dist/releases.json')
