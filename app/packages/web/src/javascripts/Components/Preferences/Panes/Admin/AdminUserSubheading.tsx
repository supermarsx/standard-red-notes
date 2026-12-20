// SettingsSections reads the translated text from the heading itself, never from adjacent controls.
export default function AdminUserSubheading({ children }: { children: string }) {
  return (
    <h3 data-settings-section="" className="m-0 mb-1 text-base font-medium lg:text-sm">
      {children}
    </h3>
  )
}
