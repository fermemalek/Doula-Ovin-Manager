import type {OVCommonPlan,OVCommonRow} from './ov-notification-adapter.mjs';
import type {OVNativeAdapter} from './fm-native-adapter.mjs';
export function reconcileNotifications(arg:{plan:OVCommonPlan;previous?:OVCommonRow[];adapter:Pick<OVNativeAdapter,'schedule'|'cancel'>}):Promise<{appId:'OV';actual:OVCommonRow[];journal:Array<{key:string;result:string;mode?:string;message?:string}>;ignored:OVCommonRow[];complete:boolean;degraded:boolean}>;
