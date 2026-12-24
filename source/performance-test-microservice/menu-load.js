import { options as config, run, menu } from './common.js';
export const options = config(2, 10);
options.thresholds['http_req_duration{name:menu}'] = ['p(95)<500'];
export function setup() { return Math.max(1, menu().totalPages); }
export default function (pages) { run(() => menu(1 + __ITER % pages)); }
