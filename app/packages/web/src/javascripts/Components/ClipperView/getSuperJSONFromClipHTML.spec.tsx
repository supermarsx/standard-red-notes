import i18n, { changeLanguage, initializeI18n } from '@/Internationalization/i18n'
import { getSuperJSONFromClipPayload } from './getSuperJSONFromClipHTML'

it('writes the selected language and retains the source and page links in the clipped note', async () => {
  initializeI18n()
  await changeLanguage('fr')

  try {
    const url = 'https://example.test/article?a=1&b=2'
    const state = await getSuperJSONFromClipPayload(
      { url, title: 'Article', content: '<p><a href="/references">References</a></p>' },
      i18n.t('notes:clipperSourceLabel'),
    )
    const { root } = JSON.parse(state)

    expect(root.children[0]).toMatchObject({
      type: 'paragraph-styled',
      children: [
        { type: 'text', text: 'Source de l’extrait : ' },
        { type: 'link', url, children: [{ type: 'text', text: url }] },
      ],
    })
    expect(state).toContain('https://example.test/references')
  } finally {
    await changeLanguage('en-US')
  }
})
