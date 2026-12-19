/** Shared captioned groups for the Insert and AI ribbons. Callers supply localized commands. */
import { Fragment, ReactElement, ReactNode } from 'react'

export type InsertSectionsBarSection = {
  fullHeight?: boolean
  /** Stable React key (the section id). */
  key: string
  /** Localized caption shown beneath the segment. */
  caption: string
  /** Pre-rendered button rows (top-heavy packed), mirroring a normal group's rows. */
  rows: ReactNode[][]
}

export type InsertSectionsBarProps = {
  sections: InsertSectionsBarSection[]
}

/**
 * Render each Insert section as a sibling `super-toolbar-group` segment. Wrapped
 * in a Fragment so the segments render as direct siblings inside the Insert tab's
 * `<Toolbar>`, matching the layout of the Home tab's groups.
 */
const InsertSectionsBar = ({ sections }: InsertSectionsBarProps): ReactElement => (
  <Fragment>
    {sections.map((section) => (
      <div
        key={section.key}
        role="group"
        aria-label={section.caption}
        className="super-toolbar-group bg-contrast flex flex-shrink-0 flex-col rounded-lg px-1 py-0.5"
      >
        <div className="super-ribbon-commands">
          {section.rows.map((rowButtons, rowIndex) => (
            <div
              key={rowIndex}
              className={`flex flex-shrink-0 flex-nowrap items-center justify-start gap-0.5 ${section.fullHeight ? 'row-span-3 self-stretch' : ''}`}
            >
              {rowButtons.map((button, buttonIndex) => (
                <Fragment key={buttonIndex}>{button}</Fragment>
              ))}
            </div>
          ))}
        </div>
        <span
          aria-hidden
          className="text-passive-1 mt-px hidden px-1 text-center text-[10px] leading-none font-medium tracking-wide whitespace-nowrap uppercase select-none md:block"
        >
          {section.caption}
        </span>
      </div>
    ))}
  </Fragment>
)

export default InsertSectionsBar
