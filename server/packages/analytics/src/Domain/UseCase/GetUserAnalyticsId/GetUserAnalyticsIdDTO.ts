import { Either } from '@standardrednotes/common'

export type GetUserAnalyticsIdDTO = Either<
  {
    userUuid: string
  },
  {
    userEmail: string
  }
>
