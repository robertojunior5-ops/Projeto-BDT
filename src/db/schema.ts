import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  name: text('name').notNull().default(''),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  role: text('role').notNull().default('motorista'),
  active: boolean('active').notNull().default(true),
  recoveryEmail: text('recovery_email').notNull().default(''),
  mustChangePassword: boolean('must_change_password').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow(),
});

export const passwordResetRequests = pgTable(
  'password_reset_requests',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    status: text('status').notNull().default('pendente'),
    createdAt: text('created_at').notNull(),
    resolvedAt: text('resolved_at').notNull().default(''),
    resolvedByUserId: integer('resolved_by_user_id'),
  },
  (table) => [
    index('idx_password_reset_requests_status').on(table.status, table.createdAt),
    index('idx_password_reset_requests_user').on(table.userId, table.status),
  ]
);

export const passwordResetTokens = pgTable(
  'password_reset_tokens',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: text('expires_at').notNull(),
    usedAt: text('used_at').notNull().default(''),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_password_reset_tokens_user').on(table.userId, table.usedAt)]
);

export const bulletins = pgTable(
  'bulletins',
  {
    id: text('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    bulletinNumber: text('bulletin_number').notNull(),
    date: text('date').notNull(),
    status: text('status').notNull().default('rascunho'),
    plate: text('plate').notNull().default(''),
    model: text('model').notNull().default(''),
    color: text('color').notNull().default(''),
    year: text('year').notNull().default(''),
    currentKm: doublePrecision('current_km').notNull().default(0),
    driverName: text('driver_name').notNull().default(''),
    sector: text('sector').notNull().default(''),
    fuelInitial: doublePrecision('fuel_initial').notNull().default(50),
    fuelFinal: doublePrecision('fuel_final').notNull().default(50),
    refueled: boolean('refueled').notNull().default(false),
    refueledLiters: doublePrecision('refueled_liters').notNull().default(0),
    tiresJson: text('tires_json').notNull().default('{}'),
    checklistJson: text('checklist_json').notNull().default('{}'),
    vehiclePhotosJson: text('vehicle_photos_json').notNull().default('{}'),
    observations: text('observations').notNull().default(''),
    fleetManagerSignature: text('fleet_manager_signature').notNull().default(''),
    fleetReleased: text('fleet_released').notNull().default('pendente'),
    inspectionDone: boolean('inspection_done').notNull().default(false),
    notReleasedReason: text('not_released_reason').notNull().default(''),
    residenceAddress: text('residence_address').notNull().default(''),
    residenceDepartureTime: text('residence_departure_time').notNull().default(''),
    residenceDepartureKm: doublePrecision('residence_departure_km').notNull().default(0),
    companyArrivalTime: text('company_arrival_time').notNull().default(''),
    companyArrivalKm: doublePrecision('company_arrival_km').notNull().default(0),
    team: text('team').notNull().default(''),
    driverSignature: text('driver_signature').notNull().default(''),
    additionalObservations: text('additional_observations').notNull().default(''),
    createdByName: text('created_by_name').notNull().default(''),
    createdByEmail: text('created_by_email').notNull().default(''),
    updatedByName: text('updated_by_name').notNull().default(''),
    updatedByEmail: text('updated_by_email').notNull().default(''),
    updatedByRole: text('updated_by_role').notNull().default(''),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('idx_bulletins_user_date').on(table.userId, table.date),
    index('idx_bulletins_plate').on(table.plate),
    index('idx_bulletins_date').on(table.date),
    index('idx_bulletins_driver_name').on(table.driverName),
  ]
);

export const trips = pgTable(
  'trips',
  {
    id: text('id').primaryKey(),
    bulletinId: text('bulletin_id')
      .references(() => bulletins.id, { onDelete: 'cascade' })
      .notNull(),
    orderIndex: integer('order_index').notNull().default(1),
    destination: text('destination').notNull(),
    serviceOrderNumber: text('service_order_number').notNull().default(''),
    mechanic: text('mechanic').notNull().default(''),
    departureTime: text('departure_time').notNull().default(''),
    departureKm: doublePrecision('departure_km').notNull().default(0),
    arrivalTime: text('arrival_time').notNull().default(''),
    arrivalKm: doublePrecision('arrival_km').notNull().default(0),
    serviceExecuted: text('service_executed').notNull().default(''),
    nextDepartureTime: text('next_departure_time').notNull().default(''),
    roadConditionSummary: text('road_condition_summary').notNull().default(''),
    roadConditionSeverity: text('road_condition_severity').notNull().default('desconhecido'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('idx_trips_bulletin_order').on(table.bulletinId, table.orderIndex)]
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    bulletinId: text('bulletin_id').notNull().default(''),
    action: text('action').notNull(),
    actorUserId: integer('actor_user_id').notNull(),
    actorName: text('actor_name').notNull().default(''),
    actorEmail: text('actor_email').notNull(),
    actorRole: text('actor_role').notNull(),
    details: text('details').notNull().default(''),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('idx_audit_bulletin_created').on(table.bulletinId, table.createdAt),
    index('idx_audit_actor_created').on(table.actorUserId, table.createdAt),
  ]
);

/**
 * Backups automáticos gerados pelo servidor (snapshot completo criptografado
 * com AES-256-GCM; a chave nunca fica no banco). O payload é um envelope JSON
 * com salt/IV/tag/dados em base64 — nunca o snapshot em texto puro.
 */
export const systemBackups = pgTable(
  'system_backups',
  {
    id: serial('id').primaryKey(),
    createdAt: text('created_at').notNull(),
    sizeBytes: integer('size_bytes').notNull().default(0),
    checksum: text('checksum').notNull().default(''),
    payload: text('payload').notNull(),
  },
  (table) => [index('idx_system_backups_created').on(table.createdAt)]
);

export const usersRelations = relations(users, ({ many }) => ({
  bulletins: many(bulletins),
}));

export const bulletinsRelations = relations(bulletins, ({ one, many }) => ({
  owner: one(users, {
    fields: [bulletins.userId],
    references: [users.id],
  }),
  trips: many(trips),
}));

export const tripsRelations = relations(trips, ({ one }) => ({
  bulletin: one(bulletins, {
    fields: [trips.bulletinId],
    references: [bulletins.id],
  }),
}));

export type UserRow = typeof users.$inferSelect;
export type PasswordResetRequestRow = typeof passwordResetRequests.$inferSelect;
export type PasswordResetTokenRow = typeof passwordResetTokens.$inferSelect;
export type BulletinRow = typeof bulletins.$inferSelect;
export type TripRow = typeof trips.$inferSelect;
export type AuditLogRow = typeof auditLogs.$inferSelect;
export type SystemBackupRow = typeof systemBackups.$inferSelect;
