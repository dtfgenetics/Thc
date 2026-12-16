import { createHash } from 'node:crypto';
import {isCategory} from '../public/categories.mjs';

export const VERSION = 1;
export const timestamp = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) return NaN;
  const ms = Date.parse(value);
  return Number.isFinite(ms) && new Date(ms).toISOString() === value ? ms : NaN;
};
export const id = value => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value);
const text = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 500;
const fields = ['schemaVersion','id','merchantId','sourceId','title','terms','kind','code','destination','startsAt','endsAt'];

// Fixed field order makes a candidate revision independent of incoming JSON key order.
export function candidateRevision(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== fields.length + Number(Object.hasOwn(value,'category')) || !fields.every(k => Object.hasOwn(value,k))) throw new TypeError('invalid-candidate-fields');
  if (value.schemaVersion !== VERSION || ![value.id,value.merchantId,value.sourceId].every(id) || ![value.title,value.terms].every(text) || !['public','exclusive'].includes(value.kind) || !(value.code === null || text(value.code)) || typeof value.destination !== 'string' || value.destination.length > 2048) throw new TypeError('invalid-candidate-values');
  if (Object.hasOwn(value,'category') && !isCategory(value.category)) throw new TypeError('invalid-category');
  const start = timestamp(value.startsAt), end = value.endsAt === null ? Infinity : timestamp(value.endsAt);
  if (!Number.isFinite(start) || !(end > start)) throw new TypeError('invalid-candidate-dates');
  const canonical = Object.fromEntries(fields.map(k => [k,value[k]]));
  if (Object.hasOwn(value,'category')) canonical.category=value.category;
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}
