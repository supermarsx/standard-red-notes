FROM node:26.13.1-alpine

RUN apk add --no-cache curl

ENV NODE_ENV production

RUN npm install -g corepack@0.36.0 && corepack enable

COPY ./ /workspace

WORKDIR /workspace

RUN yarn install --immutable

RUN yarn build

WORKDIR /workspace/packages/syncing-server

ENTRYPOINT [ "/workspace/packages/syncing-server/docker/entrypoint.sh" ]

CMD [ "start-web" ]
