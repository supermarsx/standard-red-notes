export type ProductivityNote = { uuid:string;title:string;text:string;noteType:string;data:Record<string,unknown> };
export const productivityTools: { name:string;description:string;mutating:boolean }[];
export function productivityNote(note:unknown):ProductivityNote;
export function runProductivityTool(name:string,note:ProductivityNote,args:Record<string,unknown>,scopedTemplate?:ProductivityNote):{rows?:Record<string,unknown>[];text?:string;data?:Record<string,unknown>};
