import { act, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { NoteType, type SNNote } from '@standardrednotes/snjs'
import { addLocalizedToast } from '@/Utils/addLocalizedToast'
import type { WebApplication } from '@/Application/WebApplication'
import { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { PUBLISH_ENDPOINT } from '@/Integrations/GitHubPublish'
import PublishToGitHubModal from './PublishToGitHubModal'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

jest.mock('../Modal/ModalOverlay', () => ({
  __esModule: true,
  default: ({ children, isOpen }: { children: ReactNode; isOpen: boolean }) => (isOpen ? children : null),
}))
jest.mock('../Modal/Modal', () => ({
  __esModule: true,
  default: ({
    title,
    children,
    actions,
  }: {
    title: string
    children: ReactNode
    actions: { label: string; onClick: () => void; disabled?: boolean }[]
  }) => (
    <section>
      <h1>{title}</h1>
      {children}
      {actions.map((action) => (
        <button key={action.label} onClick={action.onClick} disabled={action.disabled}>
          {action.label}
        </button>
      ))}
    </section>
  ),
}))
jest.mock('@/Components/SuperEditor/Tools/HeadlessSuperConverter', () => ({ HeadlessSuperConverter: jest.fn() }))
jest.mock('@/Utils/NoteStats', () => ({ extractPlaintextFromNoteText: (text: string) => text }))
jest.mock('@standardrednotes/toast', () => ({
  ToastType: { Error: 'error', Success: 'success' },
}))
jest.mock('@/Utils/addLocalizedToast', () => ({ addLocalizedToast: jest.fn() }))

it('relocalizes a draft and in-flight submission while preserving the original GitHub request', async () => {
  initializeI18n()
  await changeLanguage('en-US')
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const note = { noteType: NoteType.Plain, text: '# Author markdown', title: 'Author title' } as SNNote
  const path = 'docs/Author-title.md'
  const contentUrl = `https://github.com/owner/example/blob/main/${path}`
  const commitUrl = 'https://github.com/owner/example/commit/abc'
  let finishRequest!: (response: object) => void
  const request = new Promise((resolve) => {
    finishRequest = resolve
  })
  const serverJsonRequest = jest
    .fn()
    .mockReturnValueOnce(request)
    .mockRejectedValueOnce(new Error('Untranslated transport exception'))
    .mockResolvedValueOnce({ status: 200, ok: true, data: { created: true, path, contentUrl, commitUrl } })
  const application = { serverJsonRequest } as unknown as WebApplication
  const field = (name: string) => container.querySelector<HTMLInputElement>(`input[id$="-${name}"]`)!
  const button = (label: string) =>
    [...container.querySelectorAll('button')].find((item) => item.textContent === label)!
  const fill = (name: string, value: string) => {
    const input = field(name)
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }

  try {
    await act(async () => {
      root.render(<PublishToGitHubModal application={application} note={note} isOpen close={jest.fn()} />)
    })
    act(() => fill('repo', 'invalid'))
    expect(container.querySelector('[role="alert"]')?.textContent).toBe('Enter the repository as owner/repo.')
    act(() => {
      fill('repo', 'owner/example')
      fill('folder', 'docs')
      fill('message', 'Author commit message')
      fill('token', 'ghp_fake_token')
    })
    expect(container.querySelector('strong')?.textContent).toBe(path)
    const message = field('message')
    await act(async () => {
      button('Publish').click()
      message.focus()
    })
    await act(() => changeLanguage('pt-PT'))

    expect(button('A publicar…').disabled).toBe(true)
    expect(container.querySelector('h1')?.textContent).toBe('Publicar no GitHub')
    expect(container.textContent).toContain('A cópia publicada perde a encriptação de ponta a ponta')
    expect(field('token').labels?.[0].textContent).toBe('Token de acesso pessoal')
    expect(field('token').value).toBe('ghp_fake_token')
    expect(field('message')).toBe(message)
    expect(message.value).toBe('Author commit message')
    expect(document.activeElement).toBe(message)
    expect(serverJsonRequest).toHaveBeenCalledTimes(1)
    expect(serverJsonRequest).toHaveBeenCalledWith(
      PUBLISH_ENDPOINT,
      {
        token: 'ghp_fake_token',
        owner: 'owner',
        repo: 'example',
        branch: 'main',
        path,
        message: 'Author commit message',
        content: '# Author markdown',
      },
      undefined,
    )

    await act(async () => {
      finishRequest({ status: 401, ok: false, data: { error: { tag: 'bad-token', message: 'Rejected' } } })
    })
    const failure = 'O GitHub rejeitou o token de acesso pessoal. Verifica as permissões e tenta novamente.'
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(failure)
    expect(jest.mocked(addLocalizedToast).mock.calls.at(-1)?.[1]()).toEqual({ message: failure })

    await act(async () => button('Publicar').click())
    const unconfirmed =
      'Não foi possível confirmar a publicação da nota no GitHub. Verifica o repositório antes de tentares novamente.'
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(unconfirmed)
    const getToastCopy = jest.mocked(addLocalizedToast).mock.calls.at(-1)![1]
    expect(getToastCopy()).toEqual({ message: unconfirmed })
    await act(() => changeLanguage('ru'))
    const russian =
      'Не удалось подтвердить публикацию заметки на GitHub. Проверьте репозиторий перед повторной попыткой.'
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(russian)
    expect(getToastCopy()).toEqual({ message: russian })
    await act(() => changeLanguage('pt-PT'))

    await act(async () => button('Publicar').click())
    const result = container.querySelector('[role="status"]')!
    expect(result.textContent).toContain(`Nota publicada em ${path}.`)
    expect(result.querySelector(`a[href="${contentUrl}"]`)?.textContent).toBe(path)
    expect(result.querySelector(`a[href="${commitUrl}"]`)?.textContent).toBe('Ver commit')
  } finally {
    act(() => root.unmount())
    container.remove()
    await changeLanguage('en-US')
    localStorage.clear()
  }
})

it('publishes an untitled note with the draft filename and a commit message in the active language', async () => {
  initializeI18n()
  await changeLanguage('ja')
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const note = { noteType: NoteType.Plain, text: '# Author markdown', title: '' } as SNNote
  const serverJsonRequest = jest.fn().mockResolvedValue({ status: 200, ok: true, data: { created: true } })
  const application = { serverJsonRequest } as unknown as WebApplication
  const path = 'docs/無題.md'
  const field = (name: string) => container.querySelector<HTMLInputElement>(`input[id$="-${name}"]`)!
  const fill = (name: string, value: string) => {
    const input = field(name)
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }

  try {
    await act(() =>
      root.render(<PublishToGitHubModal application={application} note={note} isOpen close={jest.fn()} />),
    )
    act(() => {
      fill('repo', 'owner/example')
      fill('folder', 'docs')
      fill('token', 'ghp_fake_token')
    })
    expect(field('filename').value).toBe('無題.md')

    await act(() => changeLanguage('pt-PT'))
    expect(field('filename').value).toBe('無題.md')
    expect(container.querySelector('strong')?.textContent).toBe(path)
    expect(field('message').value).toBe('')
    expect(field('message').placeholder).toBe(`Publicar \u2068${path}\u2069 a partir do Standard Red Notes`)

    const publish = [...container.querySelectorAll('button')].find((item) => item.textContent === 'Publicar')!
    await act(() => publish.click())
    expect(serverJsonRequest).toHaveBeenCalledWith(
      PUBLISH_ENDPOINT,
      expect.objectContaining({ path, message: `Publicar ${path} a partir do Standard Red Notes` }),
      undefined,
    )
  } finally {
    act(() => root.unmount())
    container.remove()
    await changeLanguage('en-US')
    localStorage.clear()
  }
})
