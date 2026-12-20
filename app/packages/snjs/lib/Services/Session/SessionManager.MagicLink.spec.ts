import { ErrorTag } from '@standardrednotes/responses'
import { AlertService } from '@standardrednotes/services'

import { SessionManager } from './SessionManager'

describe('SessionManager magic-link delivery', () => {
  let apiService: {
    setInvalidSessionObserver: jest.Mock
    getAccountKeyParams: jest.Mock
    createErrorResponse: jest.Mock
  }
  let alertService: Pick<AlertService, 'notifyMagicLinkDeliveryFailed' | 'notifyIncorrectMfa'> & { alert: jest.Mock }
  let challengeService: { promptForChallengeResponse: jest.Mock }
  let httpService: { post: jest.Mock }

  const magicLinkRequiredResponse = {
    status: 400,
    data: {
      error: {
        tag: ErrorTag.MfaRequired,
        message: 'Please enter the verification code sent to your email.',
      },
    },
  }

  const createSessionManager = () =>
    new SessionManager(
      {} as never,
      apiService as never,
      {} as never,
      alertService as never,
      {} as never,
      {} as never,
      challengeService as never,
      {} as never,
      httpService as never,
      {} as never,
      {} as never,
      '',
      {} as never,
      {} as never,
      {} as never,
    )

  const retrieveKeyParams = (manager: SessionManager, mfaCode?: string) =>
    (
      manager as unknown as {
        retrieveKeyParams(dto: { email: string; mfaCode?: string }): Promise<{ response: unknown }>
      }
    ).retrieveKeyParams({ email: 'test@test.te', mfaCode })

  beforeEach(() => {
    apiService = {
      setInvalidSessionObserver: jest.fn(),
      getAccountKeyParams: jest.fn().mockResolvedValue(magicLinkRequiredResponse),
      createErrorResponse: jest.fn((message: string, _status: unknown, tag: ErrorTag) => ({
        status: 400,
        data: { error: { message, tag } },
      })),
    }
    alertService = {
      alert: jest.fn().mockResolvedValue(undefined),
      notifyMagicLinkDeliveryFailed: jest.fn(AlertService.prototype.notifyMagicLinkDeliveryFailed),
      notifyIncorrectMfa: jest.fn(AlertService.prototype.notifyIncorrectMfa),
    }
    challengeService = {
      promptForChallengeResponse: jest.fn().mockResolvedValue(undefined),
    }
    httpService = {
      post: jest.fn(),
    }
  })

  it('reports delivery failure and aborts instead of opening a code prompt', async () => {
    httpService.post.mockResolvedValue({
      status: 500,
      data: {
        error: {
          message: 'Email delivery is not configured. Magic-link sign-in is unavailable.',
        },
      },
    })

    const result = await retrieveKeyParams(createSessionManager())

    expect(alertService.notifyMagicLinkDeliveryFailed).toHaveBeenCalledWith(
      'Email delivery is not configured. Magic-link sign-in is unavailable.',
    )
    expect(alertService.alert).toHaveBeenCalledWith(
      'Email delivery is not configured. Magic-link sign-in is unavailable.',
    )
    expect(challengeService.promptForChallengeResponse).not.toHaveBeenCalled()
    expect(result.response).toEqual({
      status: 400,
      data: {
        error: {
          message: 'Email delivery is not configured. Magic-link sign-in is unavailable.',
          tag: ErrorTag.ClientCanceledMfa,
        },
      },
    })
  })

  it('rejects an unsafe legacy on-screen-code response without displaying the code', async () => {
    httpService.post.mockResolvedValue({
      status: 200,
      data: {
        emailed: false,
        code: '123456',
      },
    })

    await retrieveKeyParams(createSessionManager())

    expect(alertService.alert).toHaveBeenCalledWith(
      'The verification code could not be delivered by email. Please contact your server administrator or try again later.',
    )
    expect(challengeService.promptForChallengeResponse).not.toHaveBeenCalled()
    expect(alertService.alert.mock.calls.flat().join(' ')).not.toContain('123456')
  })

  it('uses the incorrect-code notice when a submitted code is rejected', async () => {
    await retrieveKeyParams(createSessionManager(), '000000')

    expect(alertService.notifyIncorrectMfa).toHaveBeenCalledTimes(1)
    expect(alertService.alert).toHaveBeenCalledWith('Incorrect two-factor authentication code. Please try again.')
    expect(httpService.post).not.toHaveBeenCalled()
  })
})
