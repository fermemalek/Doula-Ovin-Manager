import type { Reminder } from '../reminderEngine';
export interface OVPreferences {enabled?:boolean;notificationPermission?:boolean;exactPermission?:boolean;silent?:boolean;allowUrgent?:boolean}
export interface OVCommonRow {appId:'OV';key:string;id:number;revision:number;dueAt:string;title:string;silent:boolean;urgent:boolean;requestedUrgent:boolean;visibility:'private';lockscreenTitle:string;mode:'exact'|'approximate';state:string;status:string;approved:boolean;actualMode?:'exact'|'approximate'}
export interface OVCommonPlan {appId:'OV';now:string;desired:OVCommonRow[];ignored:OVCommonRow[];restoreMode:boolean;warning:string|null}
export interface OVOptions {now:string;preferences?:OVPreferences;previous?:OVCommonRow[];restoreMode?:boolean;maxCount?:number}
export function createOVPlan(options:OVOptions&{rows:Reminder[]}):OVCommonPlan;
export function readOVNotificationPlan(options:OVOptions):Promise<OVCommonPlan>;
export function reconcileOV(options:OVOptions&{adapter:{schedule(row:OVCommonRow):Promise<{mode:'exact'|'approximate'}>;cancel(row:{appId:'OV';key:string;id:number}):Promise<void>}}):Promise<unknown>;
