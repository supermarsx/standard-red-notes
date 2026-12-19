import { describe, expect, it } from "vitest";
import { mcpLocalSchema } from "../src/config/schema.js";
import { scopeFor } from "../src/mcp/session.js";

describe("local MCP defaults", () => {
  it("targets the CommonJS artifact emitted by the MCP build", () => {
    expect(mcpLocalSchema.parse({}).args).toEqual(["mcp/dist/index.cjs"]);
  });
});

describe("MCP tool scopes", () => {
  it.each([
    ["workbook.inspect", "read"],
    ["workbook.format", "write"],
    ["format.inspect", "read"],
    ["format.apply", "write"],
    ["format.insert", "write"],
    ["format.move", "write"],
    ["format.delete", "write"],
    ["spreadsheet.inspect", "read"],
    ["spreadsheet.evaluate", "read"],
    ["spreadsheet.readRange", "read"],
    ["charts.inspect", "read"],
    ["charts.validate", "read"],
    ["spreadsheet.create", "write"],
    ["spreadsheet.updateRange", "write"],
    ["spreadsheet.setFormula", "write"],
    ["charts.create", "write"],
    ["charts.linkData", "write"],
    ["charts.update", "write"],
    ["charts.unlink", "write"],
    ["notes.pin", "write"],
    ["notes.archive", "write"],
    ["notes.rename", "write"],
    ["standard_red_notes_status", "read"],
    ["notes.search", "read"],
    ["notes.create", "write"],
    ["tags.list", "read"],
    ["tags.apply", "write"],
    ["tags.add", "write"],
    ["tags.remove", "write"],
    ["account.status", "read"],
    ["vaults.list", "read"],
    ["vaults.create", "write"],
    ["vaults.delete", "admin"],
    ["toString", "admin"],
    ["unrecognized.tool", "admin"],
  ] as const)("classifies %s as %s", (tool, scope) => {
    expect(scopeFor(tool)).toBe(scope);
  });
});
