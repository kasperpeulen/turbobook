// The report `fn()` writes and the Actions panel reads: one entry per call.
import { defineReport, type Json } from './contracts.ts';

export type ActionCall = { name: string; args: Json[]; at: number };
export const actionCalls = defineReport<ActionCall>('actions/calls', { mode: 'stream' });
