import { sql } from 'drizzle-orm';
import { sqliteTable, text, integer, primaryKey, index, uniqueIndex, check } from 'drizzle-orm/sqlite-core';

export const statusNotes = sqliteTable('status_notes', {
  id: text('id').primaryKey(),
  authorId: text('author_id').notNull(),
  areaId: text('area_id').notNull(),
  buildingId: text('building_id'),
  visibility: text('visibility').notNull().default('private'),
  status: text('status').notNull(),
  note: text('note').notNull().default(''),
  createdAt: integer('created_at').notNull(),
  expiresAt: integer('expires_at').notNull(),
}, t => [
  index('status_notes_expiry_idx').on(t.expiresAt),
  index('status_notes_author_expiry_idx').on(t.authorId, t.expiresAt),
  check('status_notes_area_check', sql`${t.areaId} IN ('station','avenue','hwarang','museum','west_park','naksaeng')`),
  check('status_notes_status_check', sql`${t.status} IN ('walk','rest','coffee','explore')`),
]);
export const statusReactions = sqliteTable('status_reactions', {
  noteId: text('note_id').notNull().references(() => statusNotes.id, { onDelete: 'cascade' }),
  viewerId: text('viewer_id').notNull(),
  reaction: text('reaction').notNull(),
  createdAt: integer('created_at').notNull(),
}, t => [
  primaryKey({ columns: [t.noteId, t.viewerId] }),
  check('status_reactions_kind_check', sql`${t.reaction} IN ('wave','leaf','coffee')`),
]);
export const statusReports = sqliteTable('status_reports', {
  noteId: text('note_id').notNull().references(() => statusNotes.id, { onDelete: 'cascade' }),
  viewerId: text('viewer_id').notNull(),
  reason: text('reason').notNull(),
  createdAt: integer('created_at').notNull(),
}, t => [
  primaryKey({ columns: [t.noteId, t.viewerId] }),
  check('status_reports_reason_check', sql`${t.reason} IN ('privacy','harassment','spam','unsafe')`),
]);
export const statusBlocks = sqliteTable('status_blocks', {
  viewerId: text('viewer_id').notNull(),
  blockedId: text('blocked_id').notNull(),
  createdAt: integer('created_at').notNull(),
  expiresAt: integer('expires_at').notNull(),
}, t => [primaryKey({ columns: [t.viewerId, t.blockedId] }), index('status_blocks_expiry_idx').on(t.expiresAt)]);
export const statusRateEvents = sqliteTable('status_rate_events', {
  id: text('id').primaryKey(),
  viewerId: text('viewer_id').notNull(),
  kind: text('kind').notNull(),
  createdAt: integer('created_at').notNull(),
}, t => [
  index('status_rate_viewer_time_idx').on(t.viewerId, t.createdAt),
  index('status_rate_time_idx').on(t.createdAt),
  check('status_rate_kind_check', sql`${t.kind} IN ('post','mutation')`),
]);

// Explicitly shared cafe schedules, independent from status memos/local plans.
export const sharedPlans = sqliteTable('shared_plans', {
  id: text('id').primaryKey(),
  authorId: text('author_id').notNull(),
  cafeId: text('cafe_id').notNull(),
  startsAt: integer('starts_at').notNull(),
  minutes: integer('minutes').notNull(),
  endsAt: integer('ends_at').notNull(),
  createdAt: integer('created_at').notNull(),
}, t => [
  uniqueIndex('shared_plans_duplicate_idx').on(t.authorId,t.cafeId,t.startsAt,t.minutes),
  index('shared_plans_expiry_idx').on(t.endsAt),
  index('shared_plans_author_expiry_idx').on(t.authorId,t.endsAt),
  check('shared_plans_minutes_check',sql`${t.minutes} IN (30,60,90)`),
  check('shared_plans_end_check',sql`${t.endsAt} = ${t.startsAt} + ${t.minutes} * 60000`),
]);
export const sharedPlanReports = sqliteTable('shared_plan_reports', {
  planId: text('plan_id').notNull().references(() => sharedPlans.id,{onDelete:'cascade'}),
  viewerId: text('viewer_id').notNull(),
  reason: text('reason').notNull(),
  createdAt: integer('created_at').notNull(),
}, t => [primaryKey({columns:[t.planId,t.viewerId]}),check('shared_plan_report_reason_check',sql`${t.reason} IN ('privacy','harassment','spam','unsafe')`)]);
export const sharedPlanRates = sqliteTable('shared_plan_rates', {
  id:text('id').primaryKey(),viewerId:text('viewer_id').notNull(),kind:text('kind').notNull(),createdAt:integer('created_at').notNull(),
},t=>[index('shared_plan_rates_viewer_time_idx').on(t.viewerId,t.createdAt),index('shared_plan_rates_time_idx').on(t.createdAt),check('shared_plan_rates_kind_check',sql`${t.kind} IN ('post','mutation')`)]);

// Room identity stays server-side. Public IDs are regenerated on every new join.
export const roomPresence = sqliteTable('room_presence', {
  viewerId:text('viewer_id').primaryKey(), cafeId:text('cafe_id').notNull(), id:text('id').notNull(), label:text('label').notNull(),
  avatar:text('avatar').notNull(), pose:text('pose').notNull(), seq:integer('seq').notNull().default(0),
  createdAt:integer('created_at').notNull(), updatedAt:integer('updated_at').notNull(), expiresAt:integer('expires_at').notNull(),
},t=>[uniqueIndex('room_presence_id_idx').on(t.id),index('room_presence_cafe_expiry_idx').on(t.cafeId,t.expiresAt),index('room_presence_expiry_idx').on(t.expiresAt),check('room_presence_seq_check',sql`${t.seq} >= 0`)]);
export const roomMessages = sqliteTable('room_messages', {
  id:text('id').primaryKey(), cafeId:text('cafe_id').notNull(), authorId:text('author_id').notNull(),
  presenceId:text('presence_id').notNull(), label:text('label').notNull(), text:text('text').notNull(),
  createdAt:integer('created_at').notNull(), expiresAt:integer('expires_at').notNull(),
},t=>[index('room_messages_cafe_time_idx').on(t.cafeId,t.createdAt,t.id),index('room_messages_expiry_idx').on(t.expiresAt)]);
export const roomReports = sqliteTable('room_reports', {
  messageId:text('message_id').notNull().references(()=>roomMessages.id,{onDelete:'cascade'}), viewerId:text('viewer_id').notNull(),
  reason:text('reason').notNull(), createdAt:integer('created_at').notNull(),
},t=>[primaryKey({columns:[t.messageId,t.viewerId]}),check('room_reports_reason_check',sql`${t.reason} IN ('privacy','harassment','spam','unsafe')`)]);
export const roomBlocks = sqliteTable('room_blocks', {
  viewerId:text('viewer_id').notNull(), cafeId:text('cafe_id').notNull(), blockedId:text('blocked_id').notNull(), createdAt:integer('created_at').notNull(),expiresAt:integer('expires_at').notNull(),
},t=>[primaryKey({columns:[t.viewerId,t.cafeId,t.blockedId]}),index('room_blocks_expiry_idx').on(t.expiresAt)]);
export const roomReceipts = sqliteTable('room_receipts', {
  viewerId:text('viewer_id').notNull(), requestId:text('request_id').notNull(), cafeId:text('cafe_id').notNull(), kind:text('kind').notNull(),
  resultId:text('result_id').notNull(), fingerprint:text('fingerprint').notNull(), createdAt:integer('created_at').notNull(),
},t=>[primaryKey({columns:[t.viewerId,t.requestId]}),index('room_receipts_rate_idx').on(t.viewerId,t.kind,t.createdAt),index('room_receipts_expiry_idx').on(t.createdAt),index('room_receipts_cafe_rate_idx').on(t.cafeId,t.kind,t.createdAt),index('room_receipts_kind_expiry_idx').on(t.kind,t.createdAt),check('room_receipts_kind_check',sql`${t.kind} IN ('join','message','mutation')`)]);
export const roomMaintenance = sqliteTable('room_maintenance', {
  id:integer('id').primaryKey(), nextAt:integer('next_at').notNull(), token:text('token').notNull(),
},t=>[check('room_maintenance_singleton_check',sql`${t.id}=1`)]);

// Actual-cafe presence is separate from virtual rooms, plans and status memos.
export const cafeCheckinProfiles = sqliteTable('cafe_checkin_profiles', {
  viewerId:text('viewer_id').primaryKey(), keywords:text('keywords').notNull(), updatedAt:integer('updated_at').notNull(), expiresAt:integer('expires_at').notNull(),
},t=>[index('cafe_checkin_profiles_expiry_idx').on(t.expiresAt),check('cafe_checkin_profiles_keywords_check',sql`json_valid(${t.keywords}) AND json_type(${t.keywords})='array' AND json_array_length(${t.keywords})<=5`)]);
export const cafeCheckinState = sqliteTable('cafe_checkin_state', {
  viewerId:text('viewer_id').primaryKey(), checkinRequestAt:integer('checkin_request_at').notNull().default(0), profileRequestAt:integer('profile_request_at').notNull().default(0), expiresAt:integer('expires_at').notNull(),
},t=>[index('cafe_checkin_state_expiry_idx').on(t.expiresAt)]);
export const cafeCheckins = sqliteTable('cafe_checkins', {
  viewerId:text('viewer_id').primaryKey(), id:text('id').notNull(), cafeId:text('cafe_id').notNull(), nickname:text('nickname').notNull(), keywords:text('keywords').notNull(), createdAt:integer('created_at').notNull(), expiresAt:integer('expires_at').notNull(),
},t=>[uniqueIndex('cafe_checkins_id_idx').on(t.id),index('cafe_checkins_cafe_expiry_idx').on(t.cafeId,t.expiresAt),index('cafe_checkins_expiry_idx').on(t.expiresAt),check('cafe_checkins_ttl_check',sql`${t.expiresAt}=${t.createdAt}+7200000`),check('cafe_checkins_keywords_check',sql`json_valid(${t.keywords}) AND json_type(${t.keywords})='array' AND json_array_length(${t.keywords})<=5`)]);
export const cafeCheckinProposals = sqliteTable('cafe_checkin_proposals', {
  id:text('id').primaryKey(), checkinId:text('checkin_id').notNull().references(()=>cafeCheckins.id,{onDelete:'cascade'}),
  senderId:text('sender_id').notNull(), recipientId:text('recipient_id').notNull(), requestId:text('request_id').notNull(), cafeId:text('cafe_id').notNull(), senderNickname:text('sender_nickname').notNull(), recipientNickname:text('recipient_nickname').notNull(), text:text('text').notNull(), status:text('status').notNull().default('pending'), createdAt:integer('created_at').notNull(), expiresAt:integer('expires_at').notNull(),
},t=>[uniqueIndex('cafe_checkin_proposal_once_idx').on(t.senderId,t.checkinId),index('cafe_checkin_proposals_sender_idx').on(t.senderId,t.expiresAt),index('cafe_checkin_proposals_recipient_idx').on(t.recipientId,t.expiresAt),index('cafe_checkin_proposals_expiry_idx').on(t.expiresAt),check('cafe_checkin_proposals_status_check',sql`${t.status} IN ('pending','declined','deleted','reported','blocked','withdrawn')`),check('cafe_checkin_proposals_not_self_check',sql`${t.senderId}<>${t.recipientId}`),check('cafe_checkin_proposals_text_check',sql`length(${t.text})<=140`),check('cafe_checkin_proposals_ttl_check',sql`${t.expiresAt}<=${t.createdAt}+86400000`)]);
export const cafeCheckinBlocks = sqliteTable('cafe_checkin_blocks', {
  viewerId:text('viewer_id').notNull(), blockedId:text('blocked_id').notNull(), createdAt:integer('created_at').notNull(), expiresAt:integer('expires_at').notNull(),
},t=>[primaryKey({columns:[t.viewerId,t.blockedId]}),index('cafe_checkin_blocks_reverse_idx').on(t.blockedId,t.viewerId,t.expiresAt),index('cafe_checkin_blocks_expiry_idx').on(t.expiresAt),check('cafe_checkin_blocks_self_check',sql`${t.viewerId}<>${t.blockedId}`)]);
export const cafeCheckinReports = sqliteTable('cafe_checkin_reports', {
  proposalId:text('proposal_id').notNull().references(()=>cafeCheckinProposals.id,{onDelete:'cascade'}), viewerId:text('viewer_id').notNull(), reason:text('reason').notNull(), createdAt:integer('created_at').notNull(),
},t=>[primaryKey({columns:[t.proposalId,t.viewerId]}),check('cafe_checkin_reports_reason_check',sql`${t.reason} IN ('privacy','harassment','spam','unsafe')`)]);
export const cafeCheckinReceipts = sqliteTable('cafe_checkin_receipts', {
  viewerId:text('viewer_id').notNull(), requestId:text('request_id').notNull(), kind:text('kind').notNull(), resultId:text('result_id').notNull(), fingerprint:text('fingerprint').notNull(), createdAt:integer('created_at').notNull(),
},t=>[primaryKey({columns:[t.viewerId,t.requestId]}),index('cafe_checkin_receipts_rate_idx').on(t.viewerId,t.kind,t.createdAt),index('cafe_checkin_receipts_expiry_idx').on(t.createdAt),check('cafe_checkin_receipts_kind_check',sql`${t.kind} IN ('checkin','proposal','profile','mutation')`)]);
export const cafeCheckinMaintenance = sqliteTable('cafe_checkin_maintenance', {
  id:integer('id').primaryKey(), nextAt:integer('next_at').notNull(), token:text('token').notNull(),
},t=>[check('cafe_checkin_maintenance_singleton_check',sql`${t.id}=1`)]);
