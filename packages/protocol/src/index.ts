import { z } from 'zod';
import type { GameState, Seat, Variant } from '../../engine/src/index';

export const variantSchema=z.enum(['double','four-team','four-free']);
export const seatSchema=z.enum(['north','east','south','west']);
const nickname=z.string().trim().min(1).max(16);
const token=z.string().min(20).max(128);
export const createSchema=z.object({variant:variantSchema,nickname,stepSeconds:z.union([z.literal(0),z.literal(60)]).default(0)});
export const joinSchema=z.object({code:z.string().regex(/^[A-Z2-9]{6}$/),nickname,token:token.optional(),spectate:z.boolean().optional()});
export const seatRequestSchema=z.object({seat:seatSchema});
export const kickSchema=z.object({seat:seatSchema});
export const moveSchema=z.object({version:z.number().int().min(0),from:z.object({x:z.number().int(),y:z.number().int()}),to:z.object({x:z.number().int(),y:z.number().int()})});
export const drawResponseSchema=z.object({accept:z.boolean()});
export interface RoomPlayer { seat: Seat; nickname: string; online: boolean }
export interface RoomSnapshot { code:string; variant:Variant; players:RoomPlayer[]; mySeat:Seat|null; host:boolean; started:boolean; game:GameState|null; drawVotes:Seat[]; drawOffered:boolean; stepSeconds:0|60; deadlineAt:number|null; serverTime:number }
export type Ack = {ok:true; token?:string; code?:string}|{ok:false; error:string};
