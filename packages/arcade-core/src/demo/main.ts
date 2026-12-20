import { Engine } from '../index.js';
import { PatternMatch } from './PatternMatch.js';
const host = document.querySelector<HTMLElement>('#arcade');
if (host) new Engine(host, new PatternMatch());
