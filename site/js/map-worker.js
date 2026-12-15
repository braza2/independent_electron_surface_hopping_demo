import { computeMap } from './potential-view.js';

self.onmessage = event => self.postMessage(computeMap(...event.data));
