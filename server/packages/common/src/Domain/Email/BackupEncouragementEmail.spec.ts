import { renderBackupEncouragementEmail } from './BackupEncouragementEmail'

describe('renderBackupEncouragementEmail', () => {
  it('renders the optional help link with translated text and escaped attribute values', () => {
    const { body } = renderBackupEncouragementEmail('ar', 'https://help.example.com/?topic=backup&source="email"')
    expect(body).toContain('lang="ar" dir="rtl"')
    expect(body).toContain('href="https://help.example.com/?topic=backup&amp;source=&quot;email&quot;"')
    expect(body).toContain('مزيد من المعلومات')
  })

  it('uses English for unknown locales and omits unavailable help links', () => {
    const english = renderBackupEncouragementEmail('en-US')
    expect(english.body).toContain('lang="en-US" dir="ltr"')
    expect(english.body).not.toContain('href=')
    expect(renderBackupEncouragementEmail('unknown', 'file:///local.html')).toEqual(english)
  })
})
