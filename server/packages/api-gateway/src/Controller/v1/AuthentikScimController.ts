import { timingSafeEqual } from 'node:crypto'
import type { Request, Response } from 'express'
import { controller, httpGet, httpPost, httpPut, httpPatch, httpDelete } from 'inversify-express-utils'
import {
  Collection,
  DirectoryGroup,
  DirectoryUser,
  maxPatchOperations,
  provision,
  readProvisioningDirectory,
  ScimError,
} from '../../Service/Authentik/Directory'

const base = '/v1/authentik/scim/v2'
const core = 'urn:ietf:params:scim:schemas:core:2.0:'
const message = 'urn:ietf:params:scim:api:messages:2.0:'
const maxResults = 1000
const config = {
  schemas: [core + 'ServiceProviderConfig'],
  patch: { supported: true },
  // Authentik also uses the advertised bulk limit to chunk group PATCH requests.
  bulk: { supported: false, maxOperations: maxPatchOperations, maxPayloadSize: 0 },
  filter: { supported: true, maxResults },
  changePassword: { supported: false },
  sort: { supported: false },
  etag: { supported: false },
  authenticationSchemes: [
    { type: 'oauthbearertoken', name: 'Bearer', description: 'SCIM provisioning bearer token', primary: true },
  ],
}

function authorize(req: Request) {
  const token = process.env.AUTHENTIK_SCIM_TOKEN
  if (
    !token ||
    Buffer.byteLength(token) < 32 ||
    /\s/.test(token) ||
    token === process.env.AUTHENTIK_CLIENT_SECRET?.trim() ||
    !process.env.SERVER_SETTINGS_PATH?.trim()
  ) {
    throw new ScimError(503)
  }
  const supplied = /^Bearer +(\S+)$/i.exec(req.headers.authorization ?? '')?.[1]
  if (
    !supplied ||
    Buffer.byteLength(supplied) !== Buffer.byteLength(token) ||
    !timingSafeEqual(Buffer.from(token), Buffer.from(supplied))
  ) {
    throw new ScimError(401)
  }
}

type Entry = DirectoryUser | DirectoryGroup
function resource(entry: Entry) {
  const type = 'userName' in entry ? 'User' : 'Group'
  return {
    schemas: [core + type],
    id: entry.id,
    externalId: entry.externalId,
    meta: { resourceType: type, location: base + '/' + type + 's/' + entry.id },
    ...('userName' in entry
      ? { userName: entry.userName, active: entry.active, emails: [{ value: entry.email, primary: true }] }
      : { displayName: entry.displayName, members: entry.members.map((value) => ({ value })) }),
  }
}

function filtered(entries: Entry[], collection: Collection, filter: unknown) {
  if (filter === undefined) {
    return entries
  }
  const match =
    typeof filter === 'string' && /^\s*(userName|displayName|externalId)\s+eq\s+("(?:[^"\\]|\\.)*")\s*$/i.exec(filter)
  if (!match) {
    throw new ScimError(400, 'invalidFilter')
  }
  const field = match[1].toLowerCase()
  let target: string
  try {
    target = JSON.parse(match[2])
  } catch {
    throw new ScimError(400, 'invalidFilter')
  }
  if (field === 'externalid') {
    return entries.filter((item) => item.externalId === target)
  }
  if (field !== (collection === 'Users' ? 'username' : 'displayname')) {
    throw new ScimError(400, 'invalidFilter')
  }
  const expected = target.toLowerCase()
  return entries.filter((item) => ('userName' in item ? item.userName : item.displayName).toLowerCase() === expected)
}

function pageNumber(value: unknown, fallback: number) {
  if (value === undefined) {
    return fallback
  }
  if (typeof value !== 'string' || !/^-?\d+$/.test(value) || !Number.isSafeInteger(Number(value))) {
    throw new ScimError(400, 'invalidValue')
  }
  return Math.max(0, Number(value))
}

async function retrieve(req: Request, res: Response, collection: Collection, id?: string) {
  const data = await readProvisioningDirectory()
  const entries = collection === 'Users' ? data.users : data.groups
  if (id) {
    const entry = entries.find((item) => item.id === id)
    if (!entry) {
      throw new ScimError(404)
    }
    res.json(resource(entry))
    return
  }
  const matches = filtered(entries, collection, req.query.filter)
  const startIndex = Math.max(1, pageNumber(req.query.startIndex, 1))
  const count = Math.min(maxResults, pageNumber(req.query.count, 100))
  const Resources = matches.slice(startIndex - 1, startIndex - 1 + count).map(resource)
  res.json({
    schemas: [message + 'ListResponse'],
    totalResults: matches.length,
    startIndex,
    itemsPerPage: Resources.length,
    Resources,
  })
}

@controller('/v1/authentik/scim/v2')
export class AuthentikScimController {
  @httpGet('/:collection')
  list(req: Request, res: Response) {
    return this.handle(req, res)
  }

  @httpGet('/:collection/:id')
  get(req: Request, res: Response) {
    return this.handle(req, res)
  }

  @httpPost('/:collection')
  create(req: Request, res: Response) {
    return this.handle(req, res)
  }

  @httpPut('/:collection/:id')
  replace(req: Request, res: Response) {
    return this.handle(req, res)
  }

  @httpPatch('/:collection/:id')
  patch(req: Request, res: Response) {
    return this.handle(req, res)
  }

  @httpDelete('/:collection/:id')
  remove(req: Request, res: Response) {
    return this.handle(req, res)
  }

  private async handle(req: Request, res: Response) {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Content-Type', 'application/scim+json')
    try {
      authorize(req)
      const { collection, id } = req.params
      const read = req.method === 'GET' || req.method === 'HEAD'
      if (read && collection === 'ServiceProviderConfig' && !id) {
        res.json(config)
        return
      }
      if ((collection !== 'Users' && collection !== 'Groups') || Array.isArray(id)) {
        throw new ScimError(404)
      }
      if (read) {
        await retrieve(req, res, collection, id)
        return
      }
      const maxBytes = 2 * 1024 * 1024
      if (
        Number(req.headers['content-length']) > maxBytes ||
        (req.body !== undefined && Buffer.byteLength(JSON.stringify(req.body)) > maxBytes)
      ) {
        throw new ScimError(413, 'tooLarge')
      }
      const entry = await provision(collection, req.method, id, req.body)
      if (req.method === 'DELETE') {
        res.status(204).end()
        return
      }
      const result = resource(entry)
      res.setHeader('Location', result.meta.location)
      res.status(req.method === 'POST' ? 201 : 200).json(result)
    } catch (error) {
      const { status, scimType } = error instanceof ScimError ? error : new ScimError(503)
      if (status === 401) {
        res.setHeader('WWW-Authenticate', 'Bearer')
      }
      res.status(status).json({
        schemas: [message + 'Error'],
        status: String(status),
        scimType,
        detail:
          status === 503
            ? 'Directory unavailable'
            : status === 401
              ? 'Bearer authentication required'
              : (scimType ?? 'Resource not found'),
      })
    }
  }
}
