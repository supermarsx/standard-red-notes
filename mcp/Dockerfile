# syntax=docker/dockerfile:1.25.0

FROM node:26.14.0-alpine3.23 AS build

WORKDIR /opt/standard-red-notes

RUN npm install -g corepack@0.36.0 && corepack enable

COPY package.json yarn.lock .yarnrc.yml ./
COPY .yarn/patches/ ./.yarn/patches/
COPY mcp/package.json ./mcp/
COPY openclaw/package.json ./openclaw/

# esbuild needs its native binary (enableScripts is set in .yarnrc.yml).
RUN yarn install --immutable

COPY mcp/tsconfig.json mcp/esbuild.config.mjs ./mcp/
COPY mcp/src ./mcp/src
COPY app/packages/web/src/javascripts/Services/Mcp*Tools.ts app/packages/web/src/javascripts/Services/McpProductivity*.ts ./app/packages/web/src/javascripts/Services/
COPY app/packages/web/src/javascripts/Components/SuperEditor/Layout/layoutSettings.ts app/packages/web/src/javascripts/Components/SuperEditor/Layout/sectionLayout.ts ./app/packages/web/src/javascripts/Components/SuperEditor/Layout/
COPY app/packages/web/src/javascripts/Components/SuperEditor/Form/formField.ts ./app/packages/web/src/javascripts/Components/SuperEditor/Form/formField.ts
COPY app/packages/web/src/javascripts/Components/SuperEditor/Lexical/Nodes/WorkbookFormatting.ts app/packages/web/src/javascripts/Components/SuperEditor/Lexical/Nodes/DocumentFormatting.ts app/packages/web/src/javascripts/Components/SuperEditor/Lexical/Nodes/SpreadsheetTools.ts app/packages/web/src/javascripts/Components/SuperEditor/Lexical/Nodes/MermaidTableSource.ts app/packages/web/src/javascripts/Components/SuperEditor/Lexical/Nodes/DataTableSankey.ts app/packages/web/src/javascripts/Components/SuperEditor/Lexical/Nodes/DataTableCellTypes.ts app/packages/web/src/javascripts/Components/SuperEditor/Lexical/Nodes/DataTableFormulas.ts ./app/packages/web/src/javascripts/Components/SuperEditor/Lexical/Nodes/

# Bundle to a single self-contained CJS file (snjs + crypto inlined, browser
# globals shimmed via the esbuild banner / libsodium sumo alias).
RUN yarn workspace @standard-red-notes/mcp build

FROM node:26.14.0-alpine3.23

WORKDIR /opt/standard-red-notes

ENV NODE_ENV=production \
    STANDARD_RED_NOTES_SERVER_URL=http://server:3000 \
    STANDARD_RED_NOTES_DATA_DIR=/var/lib/standard-red-notes-mcp \
    MCP_TRANSPORT=stdio \
    MCP_HTTP_PORT=3010

# The build output is fully bundled — no node_modules needed at runtime.
COPY --from=build /opt/standard-red-notes/mcp/dist/index.cjs ./mcp/dist/index.cjs

# Hardening: run as the image's built-in unprivileged `node` user (uid 1000),
# not root. The data dir (and bundle dir) must be owned by it.
RUN mkdir -p /var/lib/standard-red-notes-mcp \
  && chown -R node:node /var/lib/standard-red-notes-mcp /opt/standard-red-notes
VOLUME ["/var/lib/standard-red-notes-mcp"]

# Autonomous network mode (MCP_TRANSPORT=http) listens here. Harmless in the
# default stdio mode. The single image runs either transport based on env:
#   MCP_TRANSPORT=stdio (default)  -> stdio MCP for a single co-located client
#   MCP_TRANSPORT=http             -> bearer-authenticated Streamable HTTP service
#                                     on MCP_HTTP_PORT (requires MCP_HTTP_TOKEN)
EXPOSE 3010

USER node:node

# Liveness: in http mode probe the listening TCP port (the /mcp endpoint itself
# is bearer-authenticated, so we only check the socket is accepting). In the
# default stdio mode there is no port, so the check is a no-op (always healthy).
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=5 \
  CMD ["sh", "-c", "[ \"$MCP_TRANSPORT\" = http ] && node -e \"require('net').connect(Number(process.env.MCP_HTTP_PORT||3010),'127.0.0.1').on('connect',c=>{c.end();process.exit(0)}).on('error',()=>process.exit(1))\" || exit 0"]

# The same entrypoint handles both transports; it reads MCP_TRANSPORT at startup.
ENTRYPOINT ["node", "mcp/dist/index.cjs"]
