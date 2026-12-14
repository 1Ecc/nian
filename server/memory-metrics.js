import { z } from 'zod';
import { UserError, wrongDirection } from './follow.js';
import { daysBetween, shiftDay } from './util.js';

const querySchema = z.strictObject({
  from: z.iso.date().optional(), to: z.iso.date().optional(), userId: z.string().trim().min(1).max(200).optional(),
});

function dailyBucket(day) {
  return { day, portrait: [0, 0], light: [0, 0], heavy: [0, 0], main: [0, 0],
    firstWeek: [0, 0], gaps: [], firstMeet: [0, 0], questions: [] };
}

function fraction([numerator, denominator]) {
  return { numerator, denominator, rate: denominator ? numerator / denominator : null };
}

function tally(counter, success) {
  if (!counter) return;
  counter[0] += Number(success);
  counter[1] += 1;
}

function median(values) {
  if (!values.length) return null;
  const sorted = values.toSorted((a, b) => a - b);
  return (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2;
}

export function memoryMetrics(db, query, today, tz) {
  const parsed = querySchema.safeParse(query);
  if (!parsed.success) throw new UserError('请检查日期范围或用户 ID');
  const { to = today, from = shiftDay(to, -29), userId = null } = parsed.data;
  const span = daysBetween(from, to);
  if (span < 0 || span > 365 || to > today) throw new UserError('日期范围须在今天及以前，最多 366 天');
  const buckets = new Map(Array.from({ length: span + 1 }, (_, i) => {
    const day = shiftDay(from, i);
    return [day, dailyBucket(day)];
  }));
  const formatter = new Intl.DateTimeFormat('sv-SE', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
  const date = time => formatter.format(new Date(time));
  const bound = [shiftDay(from, -1), shiftDay(to, 2)];
  const ownerFilter = [userId, userId];

  for (const row of db.all(`SELECT d.decided_at,d.verdict,d.reason FROM decisions d
    JOIN cards c ON c.id=d.card_id AND c.user_id=d.user_id
    WHERE (? IS NULL OR d.user_id=?) AND d.decided_at>=? AND d.decided_at<?
    AND COALESCE(json_extract(c.body,'$.slot'),'main')='main'`, ...ownerFilter, ...bound)) {
    tally(buckets.get(date(row.decided_at))?.main, row.verdict === 'pass' && wrongDirection(row.reason));
  }
  for (const row of db.all(`SELECT r.created_at,r.undone_by,f.state,
    json_extract(r.evidence_json,'$[0].day') AS day
    FROM me_revisions r LEFT JOIN me_facts f ON f.user_id=r.user_id AND f.id=r.object_id
    WHERE (? IS NULL OR r.user_id=?) AND r.object_type='fact' AND r.op='add'
    AND json_type(r.evidence_json,'$[0].lightInference')='text'
    AND ((r.created_at>=? AND r.created_at<?) OR json_extract(r.evidence_json,'$[0].day') BETWEEN ? AND ?)`, ...ownerFilter, ...bound, from, to)) {
    tally(buckets.get(row.day ?? date(row.created_at))?.light, Boolean(row.undone_by) || row.state === 'retired');
  }
  for (const row of db.all(`SELECT created_at,status FROM learned_proposals
    WHERE (? IS NULL OR user_id=?) AND change_json IS NOT NULL AND created_at>=? AND created_at<?`, ...ownerFilter, ...bound)) {
    tally(buckets.get(date(row.created_at))?.heavy, row.status === 'dismissed');
  }

  const daysWithCards = new Set(db.all('SELECT DISTINCT user_id,day FROM cards WHERE (? IS NULL OR user_id=?) AND day BETWEEN ? AND ?',
    ...ownerFilter, from, to).map(row => JSON.stringify([row.user_id, row.day])));
  for (const row of db.all('SELECT id,created_at FROM users WHERE (? IS NULL OR id=?) AND created_at>=? AND created_at<?',
    ...ownerFilter, shiftDay(from, -7), bound[1])) {
    const signup = date(row.created_at);
    for (let offset = 0; offset < 7; offset += 1) {
      const day = shiftDay(signup, offset);
      tally(buckets.get(day)?.firstWeek, daysWithCards.has(JSON.stringify([row.id, day])));
    }
  }

  const events = db.all(`SELECT user_id,event_type,entity_id,payload_json FROM feedback_events WHERE (? IS NULL OR user_id=?)
    AND entity_type='memory' AND event_type IN ('memory_portrait_written','memory_portrait_incorrect',
      'memory_gap_filled','memory_first_started','memory_first_completed')`, ...ownerFilter);
  const corrected = new Map();
  const firstCompleted = new Map();
  for (const event of events) {
    if (event.event_type === 'memory_portrait_incorrect') {
      const portrait = JSON.stringify([event.user_id, event.entity_id.split(':')[0]]);
      if (!corrected.has(portrait)) corrected.set(portrait, new Set());
      corrected.get(portrait).add(event.entity_id);
    }
    if (event.event_type === 'memory_first_completed') firstCompleted.set(event.user_id, JSON.parse(event.payload_json));
  }
  for (const { user_id, event_type, entity_id, payload_json } of events) {
    const payload = JSON.parse(payload_json);
    const bucket = buckets.get(payload.day);
    if (!bucket) continue;
    if (event_type === 'memory_portrait_written') {
      const count = corrected.get(JSON.stringify([user_id, entity_id]))?.size ?? 0;
      bucket.portrait[0] += count;
      bucket.portrait[1] += payload.lines;
    }
    if (event_type === 'memory_gap_filled') bucket.gaps.push(payload.days);
    if (event_type === 'memory_first_started') {
      const completed = firstCompleted.get(user_id);
      tally(bucket.firstMeet, Boolean(completed));
      if (completed) bucket.questions.push(completed.questions);
    }
  }

  return { userId, from, to, timezone: tz, days: [...buckets.values()].map(row => ({
    day: row.day,
    portraitIncorrect: fraction(row.portrait),
    lightWithdrawn: fraction(row.light),
    heavyRejected: fraction(row.heavy),
    mainWrongDirection: fraction(row.main),
    firstWeekNonempty: fraction(row.firstWeek),
    gapFillDays: { count: row.gaps.length, median: median(row.gaps) },
    firstMeetCompletion: fraction(row.firstMeet),
    firstMeetFollowups: { count: row.questions.length, average: row.questions.length
      ? row.questions.reduce((sum, n) => sum + n, 0) / row.questions.length : null },
  })) };
}
