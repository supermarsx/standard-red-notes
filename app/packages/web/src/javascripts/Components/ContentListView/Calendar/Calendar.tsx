import { FunctionComponent, useMemo } from 'react'
import { CalendarActivity } from './CalendarActivity'
import type { createCalendarFormatters } from '@/Components/NoteView/CalendarEditor/calendarPresentation'
import { calendarLeadingDays } from '@/Components/NoteView/CalendarEditor/CalendarDocument'
import CalendarDay from './CalendarDay'
import { CalendarDays, CalendarDaysLeap } from './Constants'
import { createActivityRecord, dateToDateOnlyString, isLeapYear } from './CalendarUtilts'
import { areDatesInSameDay } from '@/Utils/DateUtils'

type Props = {
  activities: CalendarActivity[]
  format: ReturnType<typeof createCalendarFormatters>
  onDateSelect: (date: Date) => void
  startDate: Date
  className?: string
  selectedDay?: Date
}

const Calendar: FunctionComponent<Props> = ({
  activities,
  format,
  startDate,
  onDateSelect,
  selectedDay,
  className,
}) => {
  const activityMap = useMemo(() => createActivityRecord(activities), [activities])

  const today = new Date()
  const date = startDate || today
  const month = date.getMonth()
  const year = date.getFullYear()
  const leadingDays = calendarLeadingDays(year, month, format.firstWeekday)
  const dayBundle = isLeapYear(year) ? CalendarDaysLeap : CalendarDays
  const days = Array(dayBundle[month] + leadingDays).fill(null)

  return (
    <div className={`w-300 ${className} min-h-[210px]`}>
      <div className="mr-auto ml-auto w-70">
        <div className="flex w-full flex-wrap">
          {format.weekdays.map(({ day, short, full }) => (
            <div className={'flex h-8 w-[14.2%] items-center justify-center'} key={day} title={full}>
              {short}
            </div>
          ))}
        </div>
        <div className="flex w-full flex-wrap">
          {days.map((_, index) => {
            const dayIndex = index - leadingDays + 1
            const date = new Date(year, month, dayIndex)
            const day = date.getDate()
            const activities = activityMap[dateToDateOnlyString(date)] || []
            const isTemplate = selectedDay && areDatesInSameDay(selectedDay, date)
            const type = activities.length > 0 ? 'item' : isTemplate ? 'template' : 'empty'
            return (
              <CalendarDay
                isLastMonth={dayIndex <= 0}
                key={dayIndex}
                day={format.dayNumber(day)}
                isToday={areDatesInSameDay(date, today)}
                onClick={() => onDateSelect(date)}
                type={type}
              />
            )
          })}
        </div>
      </div>
    </div>
  )
}

export default Calendar
