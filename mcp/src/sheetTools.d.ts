export const chartKinds: string[];
export const sheetTools: {
  name: string;
  description: string;
  mutating: boolean;
  required: string[];
  optional: string[];
}[];
export function runSheetTool(
  name: string,
  text: string,
  args: Record<string, unknown>,
  revision: string,
): { result: Record<string, unknown>; nextText?: string };
