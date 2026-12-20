/* eslint-disable no-undef */
const { ipcRenderer } = require('electron')
import { MessageToMainProcess } from '../Shared/IpcMessages'
import { getLocaleDescriptor } from '@web/Internationalization/Locales'
import catalogs from './linuxPasswordAccessCatalogs.json'

document.addEventListener('DOMContentLoaded', () => {
  const params = new URL(document.URL).searchParams
  const requestedLocale = params.get('locale') ?? undefined
  if (params.has('snap')) {
    document.getElementById('snap-name').textContent = params.get('snap')
  }
  const { code, dir } = getLocaleDescriptor(requestedLocale)
  document.documentElement.lang = code
  document.documentElement.dir = dir

  const copy = catalogs[code]
  if (copy) {
    for (const element of document.querySelectorAll('[data-copy]')) {
      const translation = copy[element.getAttribute('data-copy')]
      if (translation) {
        element.textContent = translation
      }
    }
  }

  document.getElementById('use-storage-button').addEventListener('click', () => {
    ipcRenderer.send(MessageToMainProcess.UseLocalstorageForKeychain)
  })

  document.getElementById('quit-button').addEventListener('click', () => {
    ipcRenderer.send(MessageToMainProcess.Quit)
  })

  const learnMoreButton = document.getElementById('learn-more')
  learnMoreButton.addEventListener('click', (event) => {
    ipcRenderer.send(MessageToMainProcess.LearnMoreAboutKeychainAccess)
    event.preventDefault()
    const moreInfo = document.getElementById('more-info')
    moreInfo.style.display = 'block'
    learnMoreButton.style.display = 'none'
  })
})
