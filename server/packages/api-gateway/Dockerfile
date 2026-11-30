FROM node:26.13.1-alpine

RUN apk add --no-cache curl

ENV NODE_ENV production

RUN npm install -g corepack@0.36.0 && corepack enable

COPY ./ /workspace

WORKDIR /workspace

RUN yarn install --immutable

RUN yarn build

WORKDIR /workspace/packages/api-gateway

ENTRYPOINT [ "/workspace/packages/api-gateway/docker/entrypoint.sh" ]

CMD [ "start-web" ]
