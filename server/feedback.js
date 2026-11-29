import { randomUUID } from 'node:crypto';
import { nowIso } from './util.js';

export function feedback(db, type, entity, id, payload = {}) {
  db.run('INSERT INTO feedback_events (user_id, id,event_type,entity_type,entity_id,payload_json,created_at) VALUES ($user,?,?,?,?,?,?)',
    randomUUID(), type, entity, id, JSON.stringify(payload), nowIso());
}
